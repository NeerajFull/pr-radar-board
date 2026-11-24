import { GitHubError } from './github.mjs';

export const SESSION_COOKIE = 'prt_session';
export const STATE_COOKIE = 'prt_state';
const SESSION_MAX_AGE = 180 * 86_400;
const USER_AGENT = 'pr-tracker';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const toBase64Url = (bytes) => btoa(String.fromCodePoint(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

const fromBase64Url = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.codePointAt(0));

export const REQUIRED_ENV = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'SESSION_SECRET'];

export const missingEnv = (env) => REQUIRED_ENV.filter((name) => !env[name]);

export const callbackUrl = (request, env) => new URL('/api/auth/callback', env.APP_URL || request.url).href;

export const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(24)));

const keyFor = async (secret) => {
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
};

export const seal = async (value, secret) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(secret), encoder.encode(JSON.stringify(value)));
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`;
};

export const unseal = async (token, secret) => {
  try {
    const [iv, data] = token.split('.');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(iv) }, await keyFor(secret), fromBase64Url(data));
    return JSON.parse(decoder.decode(plain));
  } catch {
    return null;
  }
};

export const readCookie = (request, name) => {
  const pair = (request.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
};

export const cookie = (name, value, { maxAge = SESSION_MAX_AGE, path = '/' } = {}) =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export const clearSessionCookie = () => cookie(SESSION_COOKIE, '', { maxAge: 0 });

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

export const exchangeToken = async (env, params) => {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, ...params }),
  });
  const body = await res.json();
  if (!body.access_token) return null;
  return {
    token: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: body.expires_in ? Date.now() + body.expires_in * 1000 : null,
  };
};

export const githubFetch = async (token, path, init = {}) => {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT, ...init.headers },
  });
  if (res.status === 401) throw new GitHubError('Signed out.', 401);
  return res;
};

export const graphqlWith = (token) => async (query, variables) => {
  const res = await githubFetch(token, '/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) });
  if (!res.ok) throw new GitHubError(`GitHub returned ${res.status}.`, 502);
  const body = await res.json();
  if (body.errors?.length) throw new GitHubError(body.errors.map((e) => e.message).join('; '), 502);
  return body.data;
};

const REFRESH_MARGIN_MS = 60_000;

export const getSession = async (request, env) => {
  const raw = readCookie(request, SESSION_COOKIE);
  const session = raw ? await unseal(raw, env.SESSION_SECRET) : null;
  if (!session?.token) return { session: null, setCookie: raw ? clearSessionCookie() : null };
  if (!session.expiresAt || session.expiresAt - REFRESH_MARGIN_MS > Date.now()) return { session, setCookie: null };
  const refreshed = session.refreshToken ? await exchangeToken(env, { grant_type: 'refresh_token', refresh_token: session.refreshToken }) : null;
  if (!refreshed) return { session: null, setCookie: clearSessionCookie() };
  const next = { ...session, ...refreshed };
  return { session: next, setCookie: cookie(SESSION_COOKIE, await seal(next, env.SESSION_SECRET)) };
};

export const isSameOrigin = (request) => {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
};

export const withSession = (handler) => async ({ request, env }) => {
  const { session, setCookie } = await getSession(request, env);
  if (!session) return json({ error: 'Signed out.' }, 401, setCookie ? { 'Set-Cookie': setCookie } : {});
  try {
    const res = await handler({ request, env, session });
    if (setCookie) res.headers.append('Set-Cookie', setCookie);
    return res;
  } catch (error) {
    if (error.status === 401) return json({ error: 'Signed out.' }, 401, { 'Set-Cookie': clearSessionCookie() });
    return json({ error: error.message }, error.status ?? 500);
  }
};
