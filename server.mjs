import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBoardData, parseDays, parseRepoInput, parseRepos } from './lib/github.mjs';

const run = promisify(execFile);
const port = Number(process.env.PORT ?? 4777);
const ALLOWED_HOSTS = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);

const DIST = fileURLToPath(new URL('dist/', import.meta.url));
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const staticFile = (pathname) => {
  const file = resolve(DIST, `.${pathname === '/' ? '/index.html' : pathname}`);
  return file.startsWith(DIST) ? file : null;
};

const gh = async (args) => (await run('gh', args, { maxBuffer: 32 * 1024 * 1024 })).stdout;

const graphql = async (query, variables) => {
  const args = ['api', 'graphql', '-f', `query=${query}`, ...Object.entries(variables).flatMap(([k, v]) => ['-f', `${k}=${v}`])];
  const { data, errors } = JSON.parse(await gh(args));
  if (errors?.length) throw new Error(errors.map((e) => e.message).join('; '));
  return data;
};

let login = null;
const currentLogin = async () => {
  login ??= (await gh(['api', 'user', '--jq', '.login'])).trim();
  return login;
};

const sendJson = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

const routes = {
  '/api/session': async () => [200, { signedIn: true, login: await currentLogin(), mode: 'local' }],
  '/api/prs': async (url) => [200, await fetchBoardData(graphql, parseRepos(url.searchParams.getAll('repo')), parseDays(url.searchParams.get('days')))],
  '/api/repo': async (url) => {
    const name = parseRepoInput(url.searchParams.get('name'));
    if (!name) return [400, { error: 'Enter the repository as owner/name or its GitHub link.' }];
    try {
      return [200, { name: (await gh(['api', `repos/${name}`, '--jq', '.full_name'])).trim() }];
    } catch {
      return [404, { error: `Cannot open ${name} with your GitHub login.` }];
    }
  },
};

const server = http.createServer(async (req, res) => {
  if (!ALLOWED_HOSTS.has(req.headers.host)) {
    res.writeHead(403).end();
    return;
  }
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    const route = req.method === 'GET' && routes[url.pathname];
    if (route) {
      const [status, body] = await route(url);
      sendJson(res, status, body);
      return;
    }
    const file = req.method === 'GET' ? staticFile(url.pathname) : null;
    const body = file ? await readFile(file).catch(() => null) : null;
    if (!body) {
      res.writeHead(404).end();
      return;
    }
    const immutable = url.pathname.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
  } catch (error) {
    sendJson(res, 502, { error: error.stderr?.trim() || error.message });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`PR Tracker running at http://localhost:${port}`);
});
