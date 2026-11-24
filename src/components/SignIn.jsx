import { memo } from 'react';
import { GitPullRequest } from 'lucide-react';
import { Button } from '@/components/ui/button';

const GitHubMark = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 fill-current">
    <path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
  </svg>
);

const SignIn = ({ failed }) => (
  <main className="mx-auto flex min-h-svh max-w-sm flex-col items-center justify-center gap-5 px-4 text-center">
    <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
      <GitPullRequest className="size-6" />
    </div>
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">PR Tracker</h1>
      <p className="text-sm text-muted-foreground">Your pull requests and the ones you review, grouped by Jira ticket, with live review status.</p>
    </div>
    {failed && <p className="text-sm text-destructive">Sign-in did not finish. Please try again.</p>}
    <Button asChild size="lg" className="w-full">
      <a href="/api/auth/login">
        <GitHubMark />
        Sign in with GitHub
      </a>
    </Button>
    <p className="text-xs text-muted-foreground">Read-only access. You only ever see your own PRs and the PRs you review.</p>
  </main>
);

export default memo(SignIn);
