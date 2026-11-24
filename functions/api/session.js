import { getSession, json } from '../../lib/session.mjs';

export const onRequestGet = async ({ request, env }) => {
  const { session, setCookie } = await getSession(request, env);
  return json(
    { signedIn: Boolean(session), login: session?.login ?? null, mode: 'hosted' },
    200,
    setCookie ? { 'Set-Cookie': setCookie } : {},
  );
};
