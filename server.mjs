import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { buildBoard, STATUS } from './status.mjs';

const run = promisify(execFile);
const root = new URL('.', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', root), 'utf8'));
const port = Number(process.env.PORT ?? config.port ?? 4777);
const SETTINGS_FILE = new URL('settings.json', root);

const readSettings = async () => {
  try {
    const saved = JSON.parse(await readFile(SETTINGS_FILE, 'utf8'));
    return { repos: Array.isArray(saved.repos) ? saved.repos : [] };
  } catch {
    return { repos: [] };
  }
};

let settings = await readSettings();

const saveSettings = async (next) => {
  settings = next;
  await writeFile(SETTINGS_FILE, `${JSON.stringify(settings, null, 2)}\n`);
};

const OPEN_FIELDS = `
fragment Open on PullRequest {
  number title url isDraft state updatedAt mergedAt headRefName baseRefName
  author { login }
  repository { name nameWithOwner defaultBranchRef { name } }
  reviewDecision
  reviewRequests(first: 10) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { name } ... on Bot { login } } } }
  reviews(last: 20) { nodes { state submittedAt author { __typename login } } }
  reviewThreads(first: 50) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
}
fragment Merged on PullRequest {
  number title url isDraft state updatedAt mergedAt headRefName baseRefName
  author { login }
  mergeCommit { oid }
  repository { name nameWithOwner defaultBranchRef { name } }
  reviews(last: 10) { nodes { state submittedAt author { __typename login } } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
}`;

const QUERY = `${OPEN_FIELDS}
query($openAuthor: String!, $openAssignee: String!, $mergedAuthor: String!, $mergedAssignee: String!) {
  viewer { login }
  openAuthor: search(query: $openAuthor, type: ISSUE, first: 25) { nodes { ...Open } }
  openAssignee: search(query: $openAssignee, type: ISSUE, first: 25) { nodes { ...Open } }
  mergedAuthor: search(query: $mergedAuthor, type: ISSUE, first: 40) { nodes { ...Merged } }
  mergedAssignee: search(query: $mergedAssignee, type: ISSUE, first: 40) { nodes { ...Merged } }
  rateLimit { cost remaining resetAt }
}`;

const gh = async (args) => {
  const { stdout } = await run('gh', args, { maxBuffer: 32 * 1024 * 1024 });
  return stdout;
};

const fetchPullRequests = async (repos) => {
  const scope = repos.map((r) => `repo:${r.name}`).join(' ');
  const since = new Date(Date.now() - config.mergedDays * 86_400_000).toISOString().slice(0, 10);
  const out = await gh([
    'api', 'graphql',
    '-f', `query=${QUERY}`,
    '-f', `openAuthor=is:pr is:open author:@me ${scope}`,
    '-f', `openAssignee=is:pr is:open assignee:@me ${scope}`,
    '-f', `mergedAuthor=is:pr is:merged merged:>=${since} author:@me ${scope}`,
    '-f', `mergedAssignee=is:pr is:merged merged:>=${since} assignee:@me ${scope}`,
  ]);
  const { data, errors } = JSON.parse(out);
  if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
  const unique = new Map();
  for (const pr of [data.openAuthor, data.openAssignee, data.mergedAuthor, data.mergedAssignee].flatMap((s) => s.nodes)) {
    if (pr?.number && !pr.headRefName.startsWith('release/')) unique.set(pr.url, pr);
  }
  return { me: data.viewer.login, prs: [...unique.values()], rateLimit: data.rateLimit };
};

const inDefaultBranch = new Set();
const lastDefaultCheck = new Map();
const DEFAULT_CHECK_MS = 5 * 60_000;

const refreshDefaultBranchMembership = async (prs) => {
  const candidates = prs.filter((pr) => {
    const defaultBranch = pr.repository.defaultBranchRef?.name;
    return pr.state === 'MERGED'
      && pr.mergeCommit?.oid
      && defaultBranch
      && pr.baseRefName !== defaultBranch
      && !inDefaultBranch.has(pr.url)
      && Date.now() - (lastDefaultCheck.get(pr.url) ?? 0) > DEFAULT_CHECK_MS;
  });
  await Promise.all(candidates.map(async (pr) => {
    lastDefaultCheck.set(pr.url, Date.now());
    try {
      const status = (await gh([
        'api', `repos/${pr.repository.nameWithOwner}/compare/${pr.repository.defaultBranchRef.name}...${pr.mergeCommit.oid}`,
        '--jq', '.status',
      ])).trim();
      if (status === 'behind' || status === 'identical') inDefaultBranch.add(pr.url);
    } catch {
      lastDefaultCheck.delete(pr.url);
    }
  }));
};

let snapshot = { me: null, groups: [], repos: settings.repos, fetchedAt: null, error: null, rateLimit: null, statuses: Object.values(STATUS) };
const clients = new Set();
let timer = null;
let polling = null;

const broadcast = () => {
  const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
  for (const res of clients) res.write(payload);
};

const pollOnce = async () => {
  try {
    if (settings.repos.length === 0) {
      snapshot = { ...snapshot, groups: [], repos: [], fetchedAt: new Date().toISOString(), error: null };
      return;
    }
    const { me, prs, rateLimit } = await fetchPullRequests(settings.repos);
    await refreshDefaultBranchMembership(prs);
    const groups = buildBoard(prs, { repos: settings.repos, inDefaultBranch, jiraBaseUrl: config.jiraBaseUrl });
    snapshot = { ...snapshot, me, groups, repos: settings.repos, fetchedAt: new Date().toISOString(), error: null, rateLimit };
  } catch (error) {
    snapshot = { ...snapshot, repos: settings.repos, error: error.stderr?.trim() || error.message };
  } finally {
    broadcast();
  }
};

const poll = () => {
  polling ??= pollOnce().finally(() => { polling = null; });
  return polling;
};

const startPolling = () => {
  if (timer) return;
  poll();
  timer = setInterval(poll, config.pollSeconds * 1000);
};

const stopPolling = () => {
  clearInterval(timer);
  timer = null;
};

const REPO_INPUT = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

const resolveRepo = async (input) => {
  const match = String(input ?? '').trim().match(REPO_INPUT);
  if (!match) throw new Error('Enter the repository as owner/name or its GitHub link.');
  try {
    return (await gh(['api', `repos/${match[1]}/${match[2]}`, '--jq', '.full_name'])).trim();
  } catch {
    throw new Error(`Cannot open ${match[1]}/${match[2]} with your GitHub login.`);
  }
};

const readBody = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 64_000) throw new Error('Request too large.');
  }
  return JSON.parse(body || '{}');
};

const sendJson = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
};

const isSameOrigin = (req) => {
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}`;
};

const cleanLabel = (label) => String(label ?? '').trim().slice(0, 30);

const handleRepos = async (req, res) => {
  if (!isSameOrigin(req) || req.headers['content-type'] !== 'application/json') {
    sendJson(res, 403, { error: 'Forbidden.' });
    return;
  }
  const body = await readBody(req);
  if (req.method === 'POST') {
    const name = await resolveRepo(body.repo);
    if (settings.repos.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`${name} is already added.`);
    }
    await saveSettings({ ...settings, repos: [...settings.repos, { name, label: cleanLabel(body.label) || name.split('/')[1] }] });
  } else if (req.method === 'PUT') {
    const known = new Map(settings.repos.map((r) => [r.name, r]));
    const repos = (Array.isArray(body.repos) ? body.repos : [])
      .filter((r) => known.has(r?.name))
      .map((r) => ({ name: r.name, label: cleanLabel(r.label) || r.name.split('/')[1] }));
    await saveSettings({ ...settings, repos });
  } else {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  sendJson(res, 200, { repos: settings.repos });
  poll();
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.add(res);
      res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
      startPolling();
      req.on('close', () => {
        clients.delete(res);
        if (clients.size === 0) stopPolling();
      });
      return;
    }
    if (req.url === '/repos') {
      await handleRepos(req, res);
      return;
    }
    if (req.url === '/refresh' && req.method === 'POST' && isSameOrigin(req)) {
      await poll();
      res.writeHead(204).end();
      return;
    }
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(await readFile(new URL('public/index.html', root)));
      return;
    }
    res.writeHead(404).end();
  } catch (error) {
    sendJson(res, 400, { error: error.message });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`PR Tracker running at http://localhost:${port}`);
});
