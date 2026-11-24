import { memo } from 'react';
import { GitPullRequestArrow, MessageSquare } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import StatusBadge from '@/components/StatusBadge';
import { cn } from '@/lib/utils';
import { CI_STATE, REVIEW_STATE_LABEL, timeAgo } from '@/lib/format';

const Reviewers = ({ reviewers, me }) => (
  <span>
    {reviewers.map((r, i) => (
      <span key={r.name}>
        {i > 0 && ', '}
        <span className="text-foreground/80">{r.name === me ? 'you' : r.name}</span>
        {' · '}
        {REVIEW_STATE_LABEL[r.state] ?? r.state.toLowerCase()}
      </span>
    ))}
  </span>
);

const PrRow = ({ row, index, me, highlighted }) => {
  const ci = CI_STATE[row.ci];
  const when = row.mergedAt ?? row.updatedAt;
  return (
    <div
      className={cn(
        'grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 transition-colors duration-700 sm:grid-cols-[1.25rem_6rem_minmax(0,1fr)_13rem_6.5rem] sm:items-start',
        highlighted && 'bg-blue-500/10',
      )}
    >
      <span className="pt-0.5 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
      <span className="col-start-2 justify-self-start rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground sm:col-start-auto">
        {row.repoLabel}
      </span>
      <div className="col-start-2 min-w-0 sm:col-start-auto">
        <a href={row.url} target="_blank" rel="noreferrer" className="font-medium break-words hover:underline">
          {row.title}
        </a>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <a href={row.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
            <GitPullRequestArrow className="size-3.5" />
            {row.repo} #{row.number}
          </a>
          {row.author && row.author !== me && <span>by {row.author}</span>}
          {row.unresolved > 0 && (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-3.5" />
              {row.unresolved} open comment{row.unresolved > 1 ? 's' : ''}
            </span>
          )}
          {row.reviewers.length > 0 && <Reviewers reviewers={row.reviewers} me={me} />}
          {row.lowerInChain.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-default underline decoration-dotted underline-offset-2">+{row.lowerInChain.length} lower in chain</span>
              </TooltipTrigger>
              <TooltipContent>Lower PRs: #{row.lowerInChain.join(', #')}</TooltipContent>
            </Tooltip>
          )}
          {ci && (
            <span className="inline-flex items-center gap-1.5">
              <span className={cn('size-1.5 rounded-full', ci.className)} />
              {ci.label}
            </span>
          )}
        </div>
      </div>
      <div className="col-start-2 sm:col-start-auto">
        <StatusBadge status={row.status} />
        {row.status.next && <p className="mt-1 text-xs text-muted-foreground">{row.status.next}</p>}
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="col-start-2 cursor-default pt-0.5 text-xs whitespace-nowrap text-muted-foreground sm:col-start-auto sm:text-right">
            {row.mergedAt ? 'merged' : 'updated'} {timeAgo(when)}
          </span>
        </TooltipTrigger>
        <TooltipContent>{new Date(when).toLocaleString()}</TooltipContent>
      </Tooltip>
    </div>
  );
};

export default memo(PrRow);
