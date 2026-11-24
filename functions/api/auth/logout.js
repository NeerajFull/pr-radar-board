import { clearSessionCookie, isSameOrigin, json } from '../../../lib/session.mjs';

export const onRequestPost = ({ request }) => {
  if (!isSameOrigin(request)) return json({ error: 'Forbidden.' }, 403);
  return new Response(null, { status: 204, headers: { 'Set-Cookie': clearSessionCookie() } });
};
