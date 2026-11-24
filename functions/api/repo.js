import { parseRepoInput } from '../../lib/github.mjs';
import { githubFetch, json, withSession } from '../../lib/session.mjs';

export const onRequestGet = withSession(async ({ request, session }) => {
  const name = parseRepoInput(new URL(request.url).searchParams.get('name'));
  if (!name) return json({ error: 'Enter the repository as owner/name or its GitHub link.' }, 400);
  const res = await githubFetch(session.token, `/repos/${name}`);
  if (!res.ok) {
    return json({ error: `Cannot open ${name}. If it is an organisation repository, an org admin may need to install the PR Tracker app there.` }, 404);
  }
  return json({ name: (await res.json()).full_name });
});
