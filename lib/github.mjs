const FRAGMENTS = `
fragment Open on PullRequest {
  number title url isDraft state updatedAt mergedAt headRefName baseRefName
  author { login }
  repository { name nameWithOwner defaultBranchRef { name } }
  reviewDecision
  reviewRequests(first: 10) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { name } ... on Bot { login } } } }
  reviews(last: 20) { nodes { state submittedAt author { __typename login } } }
  reviewThreads(first: 50) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
}
fragment Merged on PullRequest {
  number title url isDraft state updatedAt mergedAt headRefName baseRefName
  author { login }
  repository { name nameWithOwner defaultBranchRef { name } }
  reviews(last: 10) { nodes { state submittedAt author { __typename login } } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
}
fragment Release on PullRequest {
  mergedAt headRefName baseRefName
  repository { nameWithOwner defaultBranchRef { name } }
}`;

export const BOARD_QUERY = `${FRAGMENTS}
query($openAuthor: String!, $openAssignee: String!, $mergedAuthor: String!, $mergedAssignee: String!, $releases: String!, $reviewRequested: String!, $reviewedBy: String!) {
  viewer { login }
  openAuthor: search(query: $openAuthor, type: ISSUE, first: 25) { nodes { ...Open } }
  openAssignee: search(query: $openAssignee, type: ISSUE, first: 25) { nodes { ...Open } }
  mergedAuthor: search(query: $mergedAuthor, type: ISSUE, first: 40) { nodes { ...Merged } }
  mergedAssignee: search(query: $mergedAssignee, type: ISSUE, first: 40) { nodes { ...Merged } }
  releases: search(query: $releases, type: ISSUE, first: 30) { nodes { ...Release } }
  reviewRequested: search(query: $reviewRequested, type: ISSUE, first: 25) { nodes { ...Open } }
  reviewedBy: search(query: $reviewedBy, type: ISSUE, first: 25) { nodes { ...Open } }
  rateLimit { cost remaining resetAt }
}`;

const REPO_NAME = /^[\w.-]+\/[\w.-]+$/;
const MAX_REPOS = 20;

export const parseRepos = (values) => [...new Set(values.map((v) => String(v).trim()).filter((v) => REPO_NAME.test(v)))].slice(0, MAX_REPOS);

export const parseDays = (value) => {
  const days = Number.parseInt(value, 10);
  return Number.isNaN(days) ? 14 : Math.min(Math.max(days, 1), 60);
};

const REPO_INPUT = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export const parseRepoInput = (input) => {
  const match = String(input ?? '').trim().match(REPO_INPUT);
  return match ? `${match[1]}/${match[2]}` : null;
};

export const boardVariables = (repos, mergedDays, now = Date.now()) => {
  const scope = repos.map((r) => `repo:${r}`).join(' ');
  const since = new Date(now - mergedDays * 86_400_000).toISOString().slice(0, 10);
  return {
    openAuthor: `is:pr is:open author:@me ${scope}`,
    openAssignee: `is:pr is:open assignee:@me ${scope}`,
    mergedAuthor: `is:pr is:merged merged:>=${since} author:@me ${scope}`,
    mergedAssignee: `is:pr is:merged merged:>=${since} assignee:@me ${scope}`,
    releases: `is:pr is:merged head:release/staging sort:updated-desc ${scope}`,
    reviewRequested: `is:pr is:open user-review-requested:@me -author:@me ${scope}`,
    reviewedBy: `is:pr is:open reviewed-by:@me -author:@me ${scope}`,
  };
};

export const releasedAtByRepo = (releases) => {
  const latest = {};
  for (const pr of releases) {
    const repo = pr?.repository;
    if (!pr?.mergedAt || pr.baseRefName !== repo?.defaultBranchRef?.name) continue;
    if (!latest[repo.nameWithOwner] || pr.mergedAt > latest[repo.nameWithOwner]) latest[repo.nameWithOwner] = pr.mergedAt;
  }
  return latest;
};

export const shapeBoardData = (data) => {
  const unique = new Map();
  for (const pr of [data.openAuthor, data.openAssignee, data.mergedAuthor, data.mergedAssignee].flatMap((s) => s.nodes)) {
    if (pr?.number && !pr.headRefName.startsWith('release/')) unique.set(pr.url, pr);
  }
  const reviewing = new Map();
  for (const pr of [data.reviewRequested, data.reviewedBy].flatMap((s) => s.nodes)) {
    if (pr?.number && !unique.has(pr.url) && !pr.headRefName.startsWith('release/')) reviewing.set(pr.url, pr);
  }
  return {
    me: data.viewer.login,
    prs: [...unique.values()],
    reviewing: [...reviewing.values()],
    releasedAt: releasedAtByRepo(data.releases.nodes),
    rateLimit: data.rateLimit,
  };
};

export const fetchBoardData = async (graphql, repos, mergedDays) => {
  if (repos.length === 0) return { me: null, prs: [], reviewing: [], releasedAt: {}, rateLimit: null };
  return shapeBoardData(await graphql(BOARD_QUERY, boardVariables(repos, mergedDays)));
};

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
