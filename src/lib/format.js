export const timeAgo = (iso, now = Date.now()) => {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
};

export const TONE_CLASSES = {
  danger: 'bg-red-500/12 text-red-700 dark:bg-red-400/15 dark:text-red-300',
  action: 'bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
  info: 'bg-blue-500/12 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300',
  success: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  done: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  neutral: 'bg-muted text-muted-foreground',
};

export const REVIEW_STATE_LABEL = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes requested',
  COMMENTED: 'commented',
  REQUESTED: 'review requested',
  RE_REQUESTED: 're-review requested',
};

export const CI_STATE = {
  SUCCESS: { label: 'CI passed', className: 'bg-emerald-500' },
  FAILURE: { label: 'CI failed', className: 'bg-red-500' },
  ERROR: { label: 'CI error', className: 'bg-red-500' },
  PENDING: { label: 'CI running', className: 'bg-amber-500' },
  EXPECTED: { label: 'CI waiting', className: 'bg-amber-500' },
};

export const needsAction = (row) => row.status.tone === 'danger' || row.status.tone === 'action';
