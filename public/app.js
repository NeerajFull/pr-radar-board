import { buildBoard } from './status.mjs';

const REPOS_KEY = 'pr-tracker-repos';
const FILTER_KEY = 'pr-tracker-filter';
const REVIEW_LABEL = {
  APPROVED: 'approved', CHANGES_REQUESTED: 'changes requested', COMMENTED: 'commented',
  REQUESTED: 'review requested', RE_REQUESTED: 're-review requested',
};
const CI = {
  SUCCESS: ['var(--success)', 'CI passed'], FAILURE: ['var(--danger)', 'CI failed'], ERROR: ['var(--danger)', 'CI error'],
  PENDING: ['var(--action)', 'CI running'], EXPECTED: ['var(--action)', 'CI waiting'],
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
};

const storage = {
  get: (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set: (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  },
};

const config = await fetch('/config.json').then((r) => r.json());
let session = null;
let repos = storage.get(REPOS_KEY, []);
let filter = storage.get(FILTER_KEY, null);
let data = null;
let fetchedAt = null;
let error = null;
let previous = new Map();
let changed = new Set();
let timer = null;
let inFlight = null;

const api = async (path) => {
  const res = await fetch(path, { headers: { Accept: 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showSignIn();
    throw new Error('Signed out.');
  }
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status}).`);
  return body;
};

const boards = () => {
  if (!data) return { mine: [], reviewing: [] };
  return {
    mine: buildBoard(data.prs, { repos, releasedAt: data.releasedAt, jiraBaseUrl: config.jiraBaseUrl }),
    reviewing: buildBoard(data.reviewing, { repos, jiraBaseUrl: config.jiraBaseUrl, reviewerAs: data.me }),
  };
};

const reviewersText = (reviewers) => reviewers
  .map((r) => `${esc(r.name === data.me ? 'you' : r.name)} · ${REVIEW_LABEL[r.state] ?? r.state.toLowerCase()}`)
  .join(', ');

const renderRow = (row, index) => {
  const ci = CI[row.ci];
  const meta = [
    `<a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.repo)} #${row.number}</a>`,
    row.author && row.author !== data.me ? `<span>by ${esc(row.author)}</span>` : '',
    row.unresolved ? `<span>${row.unresolved} open comment${row.unresolved > 1 ? 's' : ''}</span>` : '',
    row.reviewers.length ? `<span>${reviewersText(row.reviewers)}</span>` : '',
    row.lowerInChain.length ? `<span title="Lower PRs in the chain: #${row.lowerInChain.join(', #')}">+${row.lowerInChain.length} lower in chain</span>` : '',
    ci ? `<span class="ci"><i style="background:${ci[0]}"></i>${ci[1]}</span>` : '',
  ].filter(Boolean).join('');
  return `
    <div class="row ${changed.has(row.url) ? 'changed' : ''}">
      <span class="num">${index + 1}</span>
      <span class="repo">${esc(row.repoLabel)}</span>
      <div>
        <a class="pr-title" href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.title)}</a>
        <div class="meta">${meta}</div>
      </div>
      <div class="state">
        <span class="pill t-${row.status.tone}">${esc(row.status.label)}</span>
        ${row.status.next ? `<div class="next">${esc(row.status.next)}</div>` : ''}
      </div>
      <span class="when" title="${esc(row.mergedAt ?? row.updatedAt)}">${row.mergedAt ? `merged ${ago(row.mergedAt)}` : `updated ${ago(row.updatedAt)}`}</span>
    </div>`;
};

const renderGroups = (groups) => groups.map((g) => `
  <section class="group">
    <div class="group-head">
      ${g.jiraUrl ? `<a class="key" href="${esc(g.jiraUrl)}" target="_blank" rel="noreferrer">${esc(g.key)}</a>` : `<span class="key">${esc(g.key)}</span>`}
      <span class="group-title">${esc(g.title)}</span>
    </div>
    ${g.rows.map(renderRow).join('')}
  </section>`).join('');

const renderChips = (rows) => {
  const counts = new Map();
  for (const r of rows) {
    const entry = counts.get(r.status.key) ?? { ...r.status, n: 0 };
    entry.n += 1;
    counts.set(r.status.key, entry);
  }
  if (filter && !counts.has(filter)) filter = null;
  $('chips').innerHTML = [
    `<button class="chip t-neutral" data-key="" aria-pressed="${!filter}">All <b>${rows.length}</b></button>`,
    ...[...counts.values()].sort((a, b) => a.rank - b.rank)
      .map((c) => `<button class="chip t-${c.tone}" data-key="${c.key}" aria-pressed="${filter === c.key}">${esc(c.label)} <b>${c.n}</b></button>`),
  ].join('');
};

const render = () => {
  const { mine, reviewing } = boards();
  const allRows = [...mine, ...reviewing].flatMap((g) => g.rows);
  renderChips(allRows);
  const visible = (groups) => groups.filter((g) => !filter || g.rows.some((r) => r.status.key === filter));
  const actions = allRows.filter((r) => r.status.tone === 'danger' || r.status.tone === 'action').length;
  document.title = actions ? `(${actions}) PR Tracker` : 'PR Tracker';

  let body;
  if (repos.length === 0) body = '<div class="empty">No repositories yet. Click <b>Repositories</b> to add one.</div>';
  else if (!data) body = '<div class="empty">Loading pull requests…</div>';
  else {
    const myGroups = visible(mine);
    const reviewGroups = visible(reviewing);
    body = [
      '<h2 class="section">My PRs</h2>',
      myGroups.length ? renderGroups(myGroups) : '<div class="empty">No pull requests here.</div>',
      reviewGroups.length || !filter ? '<h2 class="section">PRs you review</h2>' : '',
      reviewGroups.length ? renderGroups(reviewGroups) : (filter ? '' : '<div class="empty">No PRs waiting on you as a reviewer.</div>'),
    ].join('');
  }
  $('board').innerHTML = (error ? `<div class="error">Could not refresh from GitHub: ${esc(error)}</div>` : '') + body;
  $('updated').textContent = fetchedAt ? `Live · updated ${ago(fetchedAt)}` : 'Loading…';
  $('footer').textContent = data?.rateLimit ? `GitHub API budget left this hour: ${data.rateLimit.remaining}` : '';
};

const trackChanges = () => {
  const { mine, reviewing } = boards();
  const next = new Map([...mine, ...reviewing].flatMap((g) => g.rows).map((r) => [r.url, r.status.key]));
  changed = new Set([...next].filter(([url, key]) => previous.size && previous.get(url) !== key).map(([url]) => url));
  previous = next;
};

const loadOnce = async () => {
  try {
    const params = new URLSearchParams({ days: config.mergedDays });
    for (const r of repos) params.append('repo', r.name);
    data = await api(`/api/prs?${params}`);
    fetchedAt = new Date().toISOString();
    error = null;
    $('dot').classList.remove('off');
    trackChanges();
  } catch (e) {
    error = e.message;
    $('dot').classList.add('off');
  }
  render();
};

const load = () => {
  inFlight ??= loadOnce().finally(() => { inFlight = null; });
  return inFlight;
};

const schedule = () => {
  clearTimeout(timer);
  if (document.visibilityState !== 'visible' || !session?.signedIn) return;
  timer = setTimeout(async () => {
    await load();
    schedule();
  }, config.pollSeconds * 1000);
};

const showSignIn = () => {
  session = null;
  clearTimeout(timer);
  $('app').hidden = true;
  $('signin').hidden = false;
  if (new URLSearchParams(location.search).get('signin') === 'failed') {
    $('signin-error').textContent = 'Sign-in did not finish. Please try again.';
  }
};

const saveRepos = (next) => {
  repos = next;
  storage.set(REPOS_KEY, repos);
  renderRepoList();
  previous = new Map();
  load();
};

const renderRepoList = () => {
  $('repo-list').innerHTML = repos.length
    ? repos.map((r, i) => `
      <div class="repo-item" data-index="${i}">
        <code title="${esc(r.name)}">${i + 1}. ${esc(r.name)}</code>
        <input value="${esc(r.label)}" data-action="label" aria-label="Label for ${esc(r.name)}">
        <span class="icon-btns">
          <button type="button" data-action="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button type="button" data-action="down" ${i === repos.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button type="button" data-action="remove" aria-label="Remove">Remove</button>
        </span>
      </div>`).join('')
    : '<p class="hint">No repositories added yet.</p>';
};

$('chips').addEventListener('click', (event) => {
  const chip = event.target.closest('.chip');
  if (!chip) return;
  filter = chip.dataset.key || null;
  storage.set(FILTER_KEY, filter);
  changed = new Set();
  render();
});

$('refresh').addEventListener('click', async () => {
  $('refresh').disabled = true;
  try { await load(); } finally { $('refresh').disabled = false; }
});

$('signout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  showSignIn();
});

$('open-repos').addEventListener('click', () => {
  $('form-error').textContent = '';
  renderRepoList();
  $('repos-dialog').showModal();
});

$('close-repos').addEventListener('click', () => $('repos-dialog').close());

$('repo-list').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const i = Number(button.closest('.repo-item').dataset.index);
  const next = [...repos];
  const { action } = button.dataset;
  if (action === 'remove') next.splice(i, 1);
  if (action === 'up') [next[i - 1], next[i]] = [next[i], next[i - 1]];
  if (action === 'down') [next[i + 1], next[i]] = [next[i], next[i + 1]];
  saveRepos(next);
});

$('repo-list').addEventListener('change', (event) => {
  if (event.target.dataset.action !== 'label') return;
  const i = Number(event.target.closest('.repo-item').dataset.index);
  saveRepos(repos.map((r, index) => (index === i ? { ...r, label: event.target.value.trim().slice(0, 30) || r.name.split('/')[1] } : r)));
});

$('add-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button');
  submit.disabled = true;
  $('form-error').textContent = '';
  try {
    const { name } = await api(`/api/repo?${new URLSearchParams({ name: form.repo.value })}`);
    if (repos.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already added.`);
    saveRepos([...repos, { name, label: form.label.value.trim().slice(0, 30) || name.split('/')[1] }]);
    form.reset();
  } catch (e) {
    $('form-error').textContent = e.message;
  } finally {
    submit.disabled = false;
  }
});

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !session?.signedIn) return;
  await load();
  schedule();
});

setInterval(() => {
  if (fetchedAt) $('updated').textContent = `Live · updated ${ago(fetchedAt)}`;
}, 5000);

session = await api('/api/session').catch(() => null);
if (session?.signedIn) {
  $('signin').hidden = true;
  $('app').hidden = false;
  $('who').textContent = `Signed in as ${session.login}`;
  $('signout').hidden = session.mode !== 'hosted';
  render();
  if (repos.length) await load();
  schedule();
} else {
  showSignIn();
}
