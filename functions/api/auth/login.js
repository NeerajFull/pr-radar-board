import { cookie, randomToken, STATE_COOKIE } from '../../../lib/session.mjs';

export const onRequestGet = ({ request, env }) => {
  const state = randomToken();
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authorize.searchParams.set('redirect_uri', new URL('/api/auth/callback', request.url).href);
  authorize.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: { Location: authorize.href, 'Set-Cookie': cookie(STATE_COOKIE, state, { maxAge: 600, path: '/api/auth' }) },
  });
};
