const JIRA_KEY = /\b([A-Z][A-Z0-9]+-\d+)\b/;

export const STATUS = {
  commentsToFix: { key: 'comments-to-fix', label: 'Comments to fix', tone: 'danger', rank: 0, next: 'Fix the review comments' },
  needsReviewer: { key: 'needs-reviewer', label: 'Needs reviewer', tone: 'action', rank: 1, next: 'Give it for review' },
  fixesPushed: { key: 'fixes-pushed', label: 'Fixes pushed', tone: 'action', rank: 2, next: 'Ask for a re-review' },
  reviewed: { key: 'reviewed', label: 'Reviewed, no open comments', tone: 'action', rank: 2, next: 'Ask for approval' },
  reReview: { key: 're-review', label: 'Re-review in progress', tone: 'info', rank: 3, next: 'Waiting on reviewer' },
  inReview: { key: 'in-review', label: 'Review in progress', tone: 'info', rank: 4, next: 'Waiting on reviewer' },
  approved: { key: 'approved', label: 'Approved', tone: 'success', rank: 5, next: 'Ready to merge' },
  draft: { key: 'draft', label: 'Draft', tone: 'neutral', rank: 6, next: 'Mark ready for review' },
  inStaging: { key: 'in-staging', label: 'Deployed to staging', tone: 'done', rank: 7, next: 'Waiting for release to master' },
  inMaster: { key: 'in-master', label: 'Merged to master', tone: 'done', rank: 8, next: '' },
  merged: { key: 'merged', label: 'Merged', tone: 'done', rank: 8, next: '' },
};

export const REVIEWER_STATUS = {
  yourReview: { key: 'your-review', label: 'Your review needed', tone: 'danger', rank: 0, next: 'Review this PR' },
  yourReReview: { key: 'your-re-review', label: 'Your re-review needed', tone: 'danger', rank: 0, next: 'Check the fixes and review again' },
  authorPushed: { key: 'author-pushed', label: 'Author pushed changes', tone: 'action', rank: 1, next: 'Check the fixes' },
  waitingOnAuthor: { key: 'waiting-on-author', label: 'Waiting on author', tone: 'info', rank: 3, next: 'Author is fixing your comments' },
  youApproved: { key: 'you-approved', label: 'You approved', tone: 'success', rank: 5, next: 'Waiting for merge' },
  reviewDraft: { key: 'review-draft', label: 'Draft', tone: 'neutral', rank: 6, next: 'Not ready for review yet' },
};

export const jiraKeyOf = (pr) => pr.headRefName?.match(JIRA_KEY)?.[1] ?? pr.title?.match(JIRA_KEY)?.[1] ?? null;

const time = (iso) => (iso ? new Date(iso).getTime() : 0);

const isHuman = (actor, author) => actor?.login && actor.login !== author && actor.__typename !== 'Bot';

const reviewerName = (node) => node?.requestedReviewer?.login ?? node?.requestedReviewer?.name ?? null;

const latestStateByReviewer = (reviews) => {
  const states = new Map();
  for (const review of [...reviews].sort((a, b) => time(a.submittedAt) - time(b.submittedAt))) {
    const previous = states.get(review.author.login);
    if (review.state !== 'COMMENTED' || !previous || previous === 'COMMENTED') {
      states.set(review.author.login, review.state);
    }
  }
  return states;
};

const mergedStatus = (pr, releasedAt) => {
  const defaultBranch = pr.repository?.defaultBranchRef?.name;
  if (pr.baseRefName === defaultBranch) return STATUS.inMaster;
  if (pr.baseRefName === 'release/staging') {
    const release = releasedAt[pr.repository?.nameWithOwner];
    return release && time(pr.mergedAt) <= time(release) ? STATUS.inMaster : STATUS.inStaging;
  }
  return { ...STATUS.merged, label: `Merged into ${pr.baseRefName}` };
};

export const deriveStatus = (pr, { releasedAt = {} } = {}) => {
  const author = pr.author?.login;
  const reviews = (pr.reviews?.nodes ?? []).filter((r) => isHuman(r.author, author) && r.state !== 'PENDING' && r.state !== 'DISMISSED');
  const reviewStates = latestStateByReviewer(reviews);
  const pending = (pr.reviewRequests?.nodes ?? [])
    .filter((n) => n.requestedReviewer?.__typename !== 'Bot')
    .map(reviewerName)
    .filter(Boolean);
  const unresolved = (pr.reviewThreads?.nodes ?? []).filter((t) => !t.isResolved).length;
  const lastReviewAt = Math.max(0, ...reviews.map((r) => time(r.submittedAt)));
  const lastCommitAt = time(pr.commits?.nodes?.[0]?.commit?.committedDate);
  const pushedAfterReview = lastReviewAt > 0 && lastCommitAt > lastReviewAt;
  const reRequested = pending.some((name) => reviewStates.has(name));

  const reviewers = [
    ...[...reviewStates].map(([name, state]) => ({ name, state: pending.includes(name) ? 'RE_REQUESTED' : state })),
    ...pending.filter((name) => !reviewStates.has(name)).map((name) => ({ name, state: 'REQUESTED' })),
  ];
  const facts = { unresolved, reviewers, lastCommitAt, ci: pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null };

  if (pr.state === 'MERGED') return { ...facts, status: mergedStatus(pr, releasedAt) };
  if (pr.isDraft) return { ...facts, status: STATUS.draft };
  if (pr.reviewDecision === 'APPROVED' && !reRequested) return { ...facts, status: STATUS.approved };
  if (reRequested) return { ...facts, status: STATUS.reReview };
  if (unresolved > 0 || pr.reviewDecision === 'CHANGES_REQUESTED') {
    return { ...facts, status: pushedAfterReview ? STATUS.fixesPushed : STATUS.commentsToFix };
  }
  if (pending.length > 0) return { ...facts, status: STATUS.inReview };
  if (reviews.length > 0) return { ...facts, status: STATUS.reviewed };
  return { ...facts, status: STATUS.needsReviewer };
};

export const deriveReviewerStatus = (pr, { me }) => {
  const { lastCommitAt, ...facts } = deriveStatus(pr);
  const mine = facts.reviewers.find((r) => r.name === me);
  const myLastReviewAt = Math.max(0, ...(pr.reviews?.nodes ?? []).filter((r) => r.author?.login === me).map((r) => time(r.submittedAt)));

  if (pr.isDraft) return { ...facts, status: REVIEWER_STATUS.reviewDraft };
  if (mine?.state === 'RE_REQUESTED') return { ...facts, status: REVIEWER_STATUS.yourReReview };
  if (!mine || mine.state === 'REQUESTED') return { ...facts, status: REVIEWER_STATUS.yourReview };
  if (mine.state === 'APPROVED') return { ...facts, status: REVIEWER_STATUS.youApproved };
  if (lastCommitAt > myLastReviewAt) return { ...facts, status: REVIEWER_STATUS.authorPushed };
  return { ...facts, status: REVIEWER_STATUS.waitingOnAuthor };
};

const CONVENTIONAL_PREFIX = /^\s*(?:feat|fix|chore|refactor|docs|test|perf|build|ci|style)(?:\([^)]*\))?!?:\s*/i;

export const cleanTitle = (title, key) => {
  const withoutPrefix = title.replace(CONVENTIONAL_PREFIX, '');
  return key ? withoutPrefix.replace(new RegExp(String.raw`^\s*\[?${key}\]?\s*[:\-–]?\s*`), '') : withoutPrefix;
};

const repoOrder = (repos, name) => {
  const index = repos.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());
  return index === -1 ? repos.length : index;
};

export const buildBoard = (prs, { repos = [], releasedAt = {}, jiraBaseUrl = '', reviewerAs = null } = {}) => {
  const visible = reviewerAs ? prs : prs.filter((pr) => deriveStatus(pr, { releasedAt }).status !== STATUS.inMaster);
  const chains = new Map();
  for (const pr of visible) {
    const jira = jiraKeyOf(pr);
    const chainKey = `${jira ?? `#${pr.number}`}::${pr.repository.nameWithOwner}::${pr.author?.login}`;
    chains.set(chainKey, [...(chains.get(chainKey) ?? []), { pr, jira }]);
  }

  const groups = new Map();
  for (const members of chains.values()) {
    const isOpen = (m) => Number(m.pr.state === 'OPEN');
    const sorted = members.toSorted((a, b) => isOpen(b) - isOpen(a) || b.pr.number - a.pr.number);
    const { pr, jira } = sorted[0];
    const lower = sorted.slice(1).filter((m) => m.pr.state === pr.state).map((m) => m.pr.number);
    const groupKey = jira ?? `${pr.repository.name}#${pr.number}`;
    const repoConfig = repos.find((r) => r.name.toLowerCase() === pr.repository.nameWithOwner.toLowerCase());
    const row = {
      url: pr.url,
      number: pr.number,
      title: pr.title,
      repo: pr.repository.name,
      repoLabel: repoConfig?.label ?? pr.repository.name,
      repoRank: repoOrder(repos, pr.repository.nameWithOwner),
      updatedAt: pr.updatedAt,
      mergedAt: pr.mergedAt,
      lowerInChain: lower,
      author: pr.author?.login ?? null,
      ...(reviewerAs ? deriveReviewerStatus(pr, { me: reviewerAs }) : deriveStatus(pr, { releasedAt })),
    };
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), row]);
  }

  return [...groups]
    .map(([key, rows]) => {
      const ordered = rows.toSorted((a, b) => a.repoRank - b.repoRank || a.repo.localeCompare(b.repo) || b.number - a.number);
      const isJira = !key.includes('#');
      return {
        key,
        jiraUrl: isJira && jiraBaseUrl ? `${jiraBaseUrl}${key}` : null,
        title: cleanTitle(ordered[0].title, isJira ? key : null),
        rank: Math.min(...ordered.map((r) => r.status.rank)),
        updatedAt: Math.max(...ordered.map((r) => time(r.updatedAt))),
        rows: ordered,
      };
    })
    .sort((a, b) => a.rank - b.rank || b.updatedAt - a.updatedAt);
};
