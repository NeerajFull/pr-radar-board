import { fetchBoardData, parseDays, parseRepos } from '../../lib/github.mjs';
import { graphqlWith, json, withSession } from '../../lib/session.mjs';

export const onRequestGet = withSession(async ({ request, session }) => {
  const url = new URL(request.url);
  const data = await fetchBoardData(graphqlWith(session.token), parseRepos(url.searchParams.getAll('repo')), parseDays(url.searchParams.get('days')));
  return json(data);
});
