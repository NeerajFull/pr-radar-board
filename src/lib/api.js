export class SignedOutError extends Error {}

export const api = async (path, init) => {
  const res = await fetch(path, { headers: { Accept: 'application/json' }, ...init });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) throw new SignedOutError('Signed out.');
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body;
};

export const fetchSession = () => api('/api/session');

export const fetchBoardData = (repos, days) => {
  const params = new URLSearchParams({ days });
  for (const repo of repos) params.append('repo', repo.name);
  return api(`/api/prs?${params}`);
};

export const resolveRepo = (input) => api(`/api/repo?${new URLSearchParams({ name: input })}`);

export const signOut = () => fetch('/api/auth/logout', { method: 'POST' });
