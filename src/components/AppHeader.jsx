import { memo, useEffect, useState } from 'react';
import { FolderGit2, LogOut, RefreshCw } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { timeAgo } from '@/lib/format';

const useNow = (intervalMs) => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};

const LiveIndicator = ({ fetchedAt, error, loading }) => {
  const now = useNow(5000);
  let text = 'Loading…';
  if (error) text = 'Refresh failed, retrying';
  else if (fetchedAt) text = `Live · updated ${timeAgo(fetchedAt, now)}`;
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
      <span className={cn('size-2 rounded-full', error ? 'bg-red-500' : 'bg-emerald-500', loading && 'animate-pulse')} />
      {text}
    </span>
  );
};

const AppHeader = ({ session, fetchedAt, error, loading, onRefresh, onOpenRepos, onSignOut, children }) => (
  <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 pt-3.5 pb-2.5">
      <h1 className="text-lg font-semibold tracking-tight">PR Tracker</h1>
      <LiveIndicator fetchedAt={fetchedAt} error={error} loading={loading} />
      <div className="ml-auto flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onOpenRepos}>
          <FolderGit2 />
          Repositories
        </Button>
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading} aria-label="Refresh now">
          <RefreshCw className={cn(loading && 'animate-spin')} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full" aria-label="Account">
              <Avatar className="size-8">
                <AvatarImage src={`https://github.com/${session.login}.png?size=64`} alt="" />
                <AvatarFallback>{session.login.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Signed in as {session.login}</DropdownMenuLabel>
            {session.mode === 'hosted' && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onSignOut}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
    <div className="mx-auto max-w-6xl px-4 pb-3">{children}</div>
  </header>
);

export default memo(AppHeader);
