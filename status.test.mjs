import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard, deriveReviewerStatus, deriveStatus, jiraKeyOf, REVIEWER_STATUS, STATUS } from './lib/status.mjs';

const repo = (name, owner = 'Org') => ({ name, nameWithOwner: `${owner}/${name}`, defaultBranchRef: { name: 'master' } });
const review = (login, state, submittedAt) => ({ state, submittedAt, author: { __typename: 'User', login } });
const request = (login) => ({ requestedReviewer: { __typename: 'User', login } });

const pr = (overrides = {}) => ({
  number: 1,
  title: 'FC-1: Change',
  url: `https://github.com/Org/app/pull/${overrides.number ?? 1}`,
  isDraft: false,
  state: 'OPEN',
  updatedAt: '2026-11-20T10:00:00Z',
  mergedAt: null,
  headRefName: 'FC-1/bug/change',
  baseRefName: 'release/staging',
  author: { login: 'me' },
  repository: repo('app'),
  reviewDecision: null,
  reviewRequests: { nodes: [] },
  reviews: { nodes: [] },
  reviewThreads: { nodes: [] },
  commits: { nodes: [{ commit: { committedDate: '2026-11-20T09:00:00Z', statusCheckRollup: { state: 'SUCCESS' } } }] },
  ...overrides,
});

test('open PR with no reviewer needs a reviewer', () => {
  // given
  const pull = pr();

  // when
  const { status } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.needsReviewer);
});

test('review requested and not yet reviewed is in review', () => {
  // given
  const pull = pr({ reviewRequests: { nodes: [request('ana')] } });

  // when
  const { status, reviewers } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.inReview);
  assert.deepEqual(reviewers, [{ name: 'ana', state: 'REQUESTED' }]);
});

test('unresolved comments with no new commits are comments to fix', () => {
  // given
  const pull = pr({
    reviews: { nodes: [review('ana', 'COMMENTED', '2026-11-20T11:00:00Z')] },
    reviewThreads: { nodes: [{ isResolved: false }, { isResolved: false }, { isResolved: true }] },
  });

  // when
  const { status, unresolved } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.commentsToFix);
  assert.equal(unresolved, 2);
});

test('commits pushed after the review with comments still open are fixes pushed', () => {
  // given
  const pull = pr({
    reviews: { nodes: [review('ana', 'COMMENTED', '2026-11-20T11:00:00Z')] },
    reviewThreads: { nodes: [{ isResolved: false }] },
    commits: { nodes: [{ commit: { committedDate: '2026-11-20T12:00:00Z', statusCheckRollup: null } }] },
  });

  // when
  const { status } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.fixesPushed);
});

test('review requested again from a past reviewer is re-review in progress', () => {
  // given
  const pull = pr({
    reviews: { nodes: [review('ana', 'CHANGES_REQUESTED', '2026-11-20T11:00:00Z')] },
    reviewRequests: { nodes: [request('ana')] },
    reviewThreads: { nodes: [{ isResolved: false }] },
    reviewDecision: 'CHANGES_REQUESTED',
  });

  // when
  const { status, reviewers } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.reReview);
  assert.deepEqual(reviewers, [{ name: 'ana', state: 'RE_REQUESTED' }]);
});

test('approved review decision is approved', () => {
  // given
  const pull = pr({ reviewDecision: 'APPROVED', reviews: { nodes: [review('ana', 'APPROVED', '2026-11-20T11:00:00Z')] } });

  // when
  const { status } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.approved);
});

test('reviews by the author and by bots are ignored', () => {
  // given
  const pull = pr({
    reviews: {
      nodes: [
        review('me', 'COMMENTED', '2026-11-20T11:00:00Z'),
        { state: 'COMMENTED', submittedAt: '2026-11-20T11:00:00Z', author: { __typename: 'Bot', login: 'copilot' } },
      ],
    },
  });

  // when
  const { status, reviewers } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.needsReviewer);
  assert.deepEqual(reviewers, []);
});

test('merged into release/staging stays in staging until a later release merge to master', () => {
  // given
  const pull = pr({ state: 'MERGED', mergedAt: '2026-11-21T10:00:00Z' });

  // when
  const noRelease = deriveStatus(pull).status;
  const olderRelease = deriveStatus(pull, { releasedAt: { 'Org/app': '2026-11-20T10:00:00Z' } }).status;
  const laterRelease = deriveStatus(pull, { releasedAt: { 'Org/app': '2026-11-22T10:00:00Z' } }).status;

  // then
  assert.equal(noRelease, STATUS.inStaging);
  assert.equal(olderRelease, STATUS.inStaging);
  assert.equal(laterRelease, STATUS.inMaster);
});

test('merged straight into the default branch is merged to master', () => {
  // given
  const pull = pr({ state: 'MERGED', baseRefName: 'master', mergedAt: '2026-11-21T10:00:00Z' });

  // when
  const { status } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.inMaster);
});

test('draft stays draft even with a reviewer requested', () => {
  // given
  const pull = pr({ isDraft: true, reviewRequests: { nodes: [request('ana')] } });

  // when
  const { status } = deriveStatus(pull);

  // then
  assert.equal(status, STATUS.draft);
});

test('jira key comes from the branch first, then the title', () => {
  // given
  const fromBranch = { headRefName: 'FC-1682/bug/x', title: 'BC-9: other' };
  const fromTitle = { headRefName: 'fix-typo', title: 'BC-18302: Saturday on-call' };
  const none = { headRefName: 'main-fix', title: 'Update readme' };

  // when
  const keys = [fromBranch, fromTitle, none].map(jiraKeyOf);

  // then
  assert.deepEqual(keys, ['FC-1682', 'BC-18302', null]);
});

test('board shows the top PR of a chain, puts urgent tickets first, and orders rows by repo list', () => {
  // given
  const prs = [
    pr({ number: 10, url: 'u10', repository: repo('backend') }),
    pr({ number: 1, url: 'u1' }),
    pr({ number: 3, url: 'u3' }),
    pr({ number: 2, url: 'u2', state: 'MERGED', mergedAt: '2026-11-21T10:00:00Z' }),
    pr({ number: 7, url: 'u7', title: 'FC-2: Other', headRefName: 'FC-2/bug/y', reviewThreads: { nodes: [{ isResolved: false }] } }),
  ];
  const repos = [{ name: 'Org/app', label: 'Frontend' }, { name: 'Org/backend', label: 'Backend' }];

  // when
  const board = buildBoard(prs, { repos, jiraBaseUrl: 'https://jira/browse/' });

  // then
  assert.deepEqual(board.map((g) => g.key), ['FC-2', 'FC-1']);
  const fc1 = board[1];
  assert.deepEqual(fc1.rows.map((r) => [r.repoLabel, r.number, r.lowerInChain]), [['Frontend', 3, [1]], ['Backend', 10, []]]);
  assert.equal(fc1.jiraUrl, 'https://jira/browse/FC-1');
  assert.equal(fc1.title, 'Change');
});

test('PRs merged to master are left off the board', () => {
  // given
  const prs = [
    pr({ number: 4, url: 'u4', title: 'FC-3: Done', headRefName: 'FC-3/bug/z', state: 'MERGED', baseRefName: 'master', mergedAt: '2026-11-21T10:00:00Z' }),
    pr({ number: 5, url: 'u5', title: 'FC-4: Released', headRefName: 'FC-4/bug/r', state: 'MERGED', mergedAt: '2026-11-20T10:00:00Z' }),
    pr({ number: 6, url: 'u6', title: 'FC-5: Staging', headRefName: 'FC-5/bug/s', state: 'MERGED', mergedAt: '2026-11-23T10:00:00Z' }),
  ];

  // when
  const board = buildBoard(prs, { releasedAt: { 'Org/app': '2026-11-22T10:00:00Z' } });

  // then
  assert.deepEqual(board.map((g) => [g.key, g.rows[0].status]), [['FC-5', STATUS.inStaging]]);
});

test('PRs without a jira key form their own group with no jira link', () => {
  // given
  const prs = [pr({ number: 5, url: 'u5', title: 'Update readme', headRefName: 'readme' })];

  // when
  const [group] = buildBoard(prs, { jiraBaseUrl: 'https://jira/browse/' });

  // then
  assert.equal(group.key, 'app#5');
  assert.equal(group.jiraUrl, null);
});

const othersPr = (overrides = {}) => pr({ author: { login: 'ana' }, ...overrides });

test('reviewer asked and not yet reviewed sees your review needed', () => {
  // given
  const pull = othersPr({ reviewRequests: { nodes: [request('me')] } });

  // when
  const { status } = deriveReviewerStatus(pull, { me: 'me' });

  // then
  assert.equal(status, REVIEWER_STATUS.yourReview);
});

test('reviewer asked again after reviewing sees your re-review needed', () => {
  // given
  const pull = othersPr({
    reviews: { nodes: [review('me', 'COMMENTED', '2026-11-20T11:00:00Z')] },
    reviewRequests: { nodes: [request('me')] },
  });

  // when
  const { status } = deriveReviewerStatus(pull, { me: 'me' });

  // then
  assert.equal(status, REVIEWER_STATUS.yourReReview);
});

test('reviewer whose comments are not yet addressed is waiting on author', () => {
  // given
  const pull = othersPr({
    reviews: { nodes: [review('me', 'CHANGES_REQUESTED', '2026-11-20T11:00:00Z')] },
    reviewThreads: { nodes: [{ isResolved: false }] },
  });

  // when
  const { status } = deriveReviewerStatus(pull, { me: 'me' });

  // then
  assert.equal(status, REVIEWER_STATUS.waitingOnAuthor);
});

test('reviewer sees author pushed changes when commits land after their review', () => {
  // given
  const pull = othersPr({
    reviews: { nodes: [review('me', 'COMMENTED', '2026-11-20T11:00:00Z')] },
    commits: { nodes: [{ commit: { committedDate: '2026-11-20T12:00:00Z', statusCheckRollup: null } }] },
  });

  // when
  const { status } = deriveReviewerStatus(pull, { me: 'me' });

  // then
  assert.equal(status, REVIEWER_STATUS.authorPushed);
});

test('reviewer who approved sees you approved even if others commented later', () => {
  // given
  const pull = othersPr({
    reviews: { nodes: [review('me', 'APPROVED', '2026-11-20T11:00:00Z'), review('me', 'COMMENTED', '2026-11-20T11:30:00Z'), review('bo', 'COMMENTED', '2026-11-20T12:00:00Z')] },
  });

  // when
  const { status } = deriveReviewerStatus(pull, { me: 'me' });

  // then
  assert.equal(status, REVIEWER_STATUS.youApproved);
});

test('reviewer board keeps chains of different authors apart', () => {
  // given
  const prs = [
    othersPr({ number: 4, url: 'u4', reviewRequests: { nodes: [request('me')] } }),
    pr({ number: 5, url: 'u5', author: { login: 'bo' }, reviewRequests: { nodes: [request('me')] } }),
  ];

  // when
  const [group] = buildBoard(prs, { reviewerAs: 'me' });

  // then
  assert.deepEqual(group.rows.map((r) => [r.number, r.author, r.status.key]), [[5, 'bo', 'your-review'], [4, 'ana', 'your-review']]);
});
