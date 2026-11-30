import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FolderGit2, Inbox } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import AppHeader from '@/components/AppHeader';
import ReposDialog from '@/components/ReposDialog';
import StatusFilter from '@/components/StatusFilter';
import TicketCard from '@/components/TicketCard';
import { useBoard } from '@/hooks/useBoard';
import { useStoredState } from '@/hooks/useStoredState';
import { needsAction } from '@/lib/format';

const Section = ({ title, groups, me, changed, emptyText }) => (
  <section className="grid gap-3">
    <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h2>
    {groups.length === 0 && emptyText && <p className="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
    {groups.map((group) => <TicketCard key={group.key} group={group} me={me} changed={changed} />)}
  </section>
);

const LoadingCards = () => (
  <div className="grid gap-3">
    {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
  </div>
);

const Board = ({ session, config, onSignedOut, onSignOut }) => {
  const [repos, setRepos] = useStoredState('pr-tracker-repos', []);
  const [filter, setFilter] = useStoredState('pr-tracker-filter', null);
  const [reposOpen, setReposOpen] = useState(false);
  const board = useBoard({ repos, config, onSignedOut });
  const openRepos = useCallback(() => setReposOpen(true), []);

  const allRows = useMemo(() => [...board.mine, ...board.reviewing].flatMap((g) => g.rows), [board.mine, board.reviewing]);
  const activeFilter = filter && allRows.some((r) => r.status.key === filter) ? filter : null;
  const visible = (groups) => (activeFilter ? groups.filter((g) => g.rows.some((r) => r.status.key === activeFilter)) : groups);
  const myGroups = visible(board.mine);
  const reviewGroups = visible(board.reviewing);
  const actionCount = allRows.filter(needsAction).length;

  useEffect(() => {
    document.title = actionCount ? `(${actionCount}) PR Tracker` : 'PR Tracker';
  }, [actionCount]);

  let content;
  if (repos.length === 0) {
    content = (
      <Empty className="border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FolderGit2 /></EmptyMedia>
          <EmptyTitle>Add your repositories</EmptyTitle>
          <EmptyDescription>Pick the repositories you work in. Your PRs and the PRs you review there will show up here.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button onClick={openRepos}>Add repositories</Button></EmptyContent>
      </Empty>
    );
  } else if (!board.hasData) {
    content = <LoadingCards />;
  } else if (allRows.length === 0) {
    content = (
      <Empty className="border py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon"><Inbox /></EmptyMedia>
          <EmptyTitle>Nothing here right now</EmptyTitle>
          <EmptyDescription>No open PRs of yours, nothing in staging from the last {config.mergedDays} days, and nothing waiting on your review.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else {
    content = (
      <>
        <Section title="My PRs" groups={myGroups} me={board.me} changed={board.changed} emptyText={activeFilter ? null : 'No PRs of yours right now.'} />
        {(reviewGroups.length > 0 || !activeFilter) && (
          <Section title="PRs you review" groups={reviewGroups} me={board.me} changed={board.changed} emptyText="Nothing waiting on you as a reviewer." />
        )}
      </>
    );
  }

  return (
    <>
      <AppHeader
        session={session}
        fetchedAt={board.fetchedAt}
        error={board.error}
        loading={board.loading}
        onRefresh={board.refresh}
        onOpenRepos={openRepos}
        onSignOut={onSignOut}
      >
        {allRows.length > 0 && <StatusFilter rows={allRows} value={activeFilter} onChange={setFilter} />}
      </AppHeader>
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-5">
        {board.error && (
          <Alert variant="destructive">
            <AlertTitle>Could not refresh from GitHub</AlertTitle>
            <AlertDescription>{board.error}</AlertDescription>
          </Alert>
        )}
        {content}
        {board.rateLimit && <p className="text-xs text-muted-foreground">GitHub API budget left this hour: {board.rateLimit.remaining}</p>}
      </main>
      <ReposDialog open={reposOpen} onOpenChange={setReposOpen} repos={repos} onChange={setRepos} />
    </>
  );
};

export default memo(Board);
