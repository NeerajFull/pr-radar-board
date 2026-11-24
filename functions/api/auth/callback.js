import { cookie, exchangeToken, githubFetch, readCookie, seal, SESSION_COOKIE, STATE_COOKIE } from '../../../lib/session.mjs';

const redirect = (location, cookies = []) => {
  const headers = new Headers({ Location: location });
  for (const value of [...cookies, cookie(STATE_COOKIE, '', { maxAge: 0, path: '/api/auth' })]) headers.append('Set-Cookie', value);
  return new Response(null, { status: 302, headers });
};

export const onRequestGet = async ({ request, env }) => {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = readCookie(request, STATE_COOKIE);
  if (!code || !state || !expected || state !== expected) return redirect('/?signin=failed');

  const tokens = await exchangeToken(env, { code, redirect_uri: new URL('/api/auth/callback', request.url).href });
  if (!tokens) return redirect('/?signin=failed');

  try {
    const user = await (await githubFetch(tokens.token, '/user')).json();
    const session = await seal({ ...tokens, login: user.login }, env.SESSION_SECRET);
    return redirect('/', [cookie(SESSION_COOKIE, session)]);
  } catch {
    return redirect('/?signin=failed');
  }
};
