import { callbackUrl, cookie, missingEnv, randomToken, STATE_COOKIE } from '../../../lib/session.mjs';

export const onRequestGet = ({ request, env }) => {
  const missing = missingEnv(env);
  if (missing.length > 0) {
    return new Response(`PR Tracker is not set up yet. Missing Cloudflare secrets: ${missing.join(', ')}.`, {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const state = randomToken();
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authorize.searchParams.set('redirect_uri', callbackUrl(request, env));
  authorize.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: { Location: authorize.href, 'Set-Cookie': cookie(STATE_COOKIE, state, { maxAge: 600, path: '/api/auth' }) },
  });
};
