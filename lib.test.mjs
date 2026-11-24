import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardVariables, parseDays, parseRepoInput, parseRepos, shapeBoardData } from './lib/github.mjs';
import { readCookie, seal, unseal } from './lib/session.mjs';
import { onRequestGet as login } from './functions/api/auth/login.js';
import { onRequestGet as callback } from './functions/api/auth/callback.js';
import { onRequestGet as prs } from './functions/api/prs.js';

const SECRET = 'x'.repeat(40);
const env = { GITHUB_CLIENT_ID: 'client', GITHUB_CLIENT_SECRET: 'secret', SESSION_SECRET: SECRET };

test('repo input accepts owner/name and GitHub links only', () => {
  // given
  const inputs = ['Org/app', 'https://github.com/Org/app', 'https://github.com/Org/app.git', 'not a repo', 'a/b/c'];

  // when
  const parsed = inputs.map(parseRepoInput);

  // then
  assert.deepEqual(parsed, ['Org/app', 'Org/app', 'Org/app', null, null]);
});

test('repo list drops invalid and duplicate names and days are clamped', () => {
  // given
  const values = ['Org/app', 'Org/app', 'bad', 'Org/api repo:evil/x'];

  // when
  const repos = parseRepos(values);

  // then
  assert.deepEqual(repos, ['Org/app']);
  assert.deepEqual([parseDays('0'), parseDays('500'), parseDays('x')], [1, 60, 14]);
});

test('search queries are scoped to the chosen repos and to the viewer', () => {
  // given
  const now = Date.parse('2026-11-24T00:00:00Z');

  // when
  const vars = boardVariables(['Org/app', 'Org/api'], 14, now);

  // then
  assert.equal(vars.openAuthor, 'is:pr is:open author:@me repo:Org/app repo:Org/api');
  assert.equal(vars.mergedAssignee, 'is:pr is:merged merged:>=2026-11-10 assignee:@me repo:Org/app repo:Org/api');
  assert.equal(vars.reviewRequested, 'is:pr is:open user-review-requested:@me -author:@me repo:Org/app repo:Org/api');
});

test('board data dedupes my PRs, hides release PRs, and keeps reviewing PRs separate', () => {
  // given
  const mine = { number: 1, url: 'u1', headRefName: 'FC-1/x' };
  const release = { number: 2, url: 'u2', headRefName: 'release/staging' };
  const theirs = { number: 3, url: 'u3', headRefName: 'FC-2/y' };
  const data = {
    viewer: { login: 'me' },
    openAuthor: { nodes: [mine, release] },
    openAssignee: { nodes: [mine] },
    mergedAuthor: { nodes: [] },
    mergedAssignee: { nodes: [] },
    reviewRequested: { nodes: [theirs, mine] },
    reviewedBy: { nodes: [theirs] },
    releases: { nodes: [
      { mergedAt: '2026-11-20T00:00:00Z', baseRefName: 'master', repository: { nameWithOwner: 'Org/app', defaultBranchRef: { name: 'master' } } },
      { mergedAt: '2026-11-22T00:00:00Z', baseRefName: 'master', repository: { nameWithOwner: 'Org/app', defaultBranchRef: { name: 'master' } } },
      { mergedAt: '2026-11-23T00:00:00Z', baseRefName: 'other', repository: { nameWithOwner: 'Org/app', defaultBranchRef: { name: 'master' } } },
    ] },
    rateLimit: { remaining: 1 },
  };

  // when
  const shaped = shapeBoardData(data);

  // then
  assert.deepEqual(shaped.prs.map((p) => p.number), [1]);
  assert.deepEqual(shaped.reviewing.map((p) => p.number), [3]);
  assert.deepEqual(shaped.releasedAt, { 'Org/app': '2026-11-22T00:00:00Z' });
});

test('sealed session opens with the right secret and not after tampering', async () => {
  // given
  const sealed = await seal({ token: 't', login: 'me' }, SECRET);

  // when
  const opened = await unseal(sealed, SECRET);
  const wrongSecret = await unseal(sealed, 'y'.repeat(40));
  const tampered = await unseal(`${sealed.slice(0, -2)}AA`, SECRET);

  // then
  assert.deepEqual(opened, { token: 't', login: 'me' });
  assert.equal(wrongSecret, null);
  assert.equal(tampered, null);
});

test('login redirects to GitHub with a state that is also set as a cookie', () => {
  // given
  const request = new Request('https://tracker.example/api/auth/login');

  // when
  const res = login({ request, env });

  // then
  const location = new URL(res.headers.get('Location'));
  assert.equal(res.status, 302);
  assert.equal(location.origin + location.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(location.searchParams.get('redirect_uri'), 'https://tracker.example/api/auth/callback');
  assert.match(res.headers.get('Set-Cookie'), new RegExp(`^prt_state=${location.searchParams.get('state')};.*HttpOnly; Secure; SameSite=Lax`));
});

test('callback with a state that does not match the cookie is rejected', async () => {
  // given
  const request = new Request('https://tracker.example/api/auth/callback?code=c&state=forged', { headers: { Cookie: 'prt_state=real' } });

  // when
  const res = await callback({ request, env });

  // then
  assert.equal(res.headers.get('Location'), '/?signin=failed');
});

test('callback with a matching state stores an encrypted session cookie', async (t) => {
  // given
  t.mock.method(globalThis, 'fetch', async (url) => (String(url).includes('access_token')
    ? Response.json({ access_token: 'ghu_abc', refresh_token: 'ghr_def', expires_in: 28800 })
    : Response.json({ login: 'me' })));
  const request = new Request('https://tracker.example/api/auth/callback?code=c&state=s1', { headers: { Cookie: 'prt_state=s1' } });

  // when
  const res = await callback({ request, env });

  // then
  const sessionCookie = res.headers.getSetCookie().find((c) => c.startsWith('prt_session='));
  const value = readCookie(new Request('https://x', { headers: { Cookie: sessionCookie.split(';')[0] } }), 'prt_session');
  assert.equal(res.headers.get('Location'), '/');
  assert.doesNotMatch(sessionCookie, /ghu_abc/);
  assert.equal((await unseal(value, SECRET)).login, 'me');
});

test('api calls without a session are refused', async () => {
  // given
  const request = new Request('https://tracker.example/api/prs?repo=Org/app');

  // when
  const res = await prs({ request, env });

  // then
  assert.equal(res.status, 401);
});

test('an expired session is refreshed and a new cookie is set', async (t) => {
  // given
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([String(url), init?.headers?.Authorization ?? JSON.parse(init?.body ?? '{}').grant_type]);
    if (String(url).includes('access_token')) return Response.json({ access_token: 'ghu_new', refresh_token: 'ghr_new', expires_in: 28800 });
    return Response.json({ data: { viewer: { login: 'me' }, openAuthor: { nodes: [] }, openAssignee: { nodes: [] }, mergedAuthor: { nodes: [] }, mergedAssignee: { nodes: [] }, reviewRequested: { nodes: [] }, reviewedBy: { nodes: [] }, releases: { nodes: [] }, rateLimit: null } });
  });
  const sealed = await seal({ token: 'ghu_old', refreshToken: 'ghr_old', expiresAt: Date.now() - 1000, login: 'me' }, SECRET);
  const request = new Request('https://tracker.example/api/prs?repo=Org/app', { headers: { Cookie: `prt_session=${sealed}` } });

  // when
  const res = await prs({ request, env });

  // then
  assert.equal(res.status, 200);
  assert.deepEqual(calls.map((c) => c[1]), ['refresh_token', 'Bearer ghu_new']);
  assert.match(res.headers.get('Set-Cookie'), /^prt_session=/);
});

test('login explains which secrets are missing instead of sending users to GitHub', async () => {
  // given
  const request = new Request('https://tracker.example/api/auth/login');

  // when
  const res = login({ request, env: { SESSION_SECRET: SECRET } });

  // then
  assert.equal(res.status, 500);
  assert.match(await res.text(), /GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET/);
});

test('login uses APP_URL for the callback when it is set', () => {
  // given
  const request = new Request('https://ef51368c.tracker.example/api/auth/login');

  // when
  const res = login({ request, env: { ...env, APP_URL: 'https://tracker.example' } });

  // then
  assert.equal(new URL(res.headers.get('Location')).searchParams.get('redirect_uri'), 'https://tracker.example/api/auth/callback');
});
