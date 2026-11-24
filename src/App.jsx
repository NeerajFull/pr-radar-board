import { memo, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Board from '@/components/Board';
import SignIn from '@/components/SignIn';
import { fetchSession, signOut } from '@/lib/api';

const DEFAULT_CONFIG = { pollSeconds: 30, mergedDays: 14, jiraBaseUrl: '' };

const App = () => {
  const [session, setSession] = useState(undefined);
  const [config, setConfig] = useState(DEFAULT_CONFIG);

  useEffect(() => {
    fetch('/config.json').then((r) => r.json()).then((c) => setConfig({ ...DEFAULT_CONFIG, ...c })).catch(() => setConfig(DEFAULT_CONFIG));
    fetchSession().then(setSession).catch(() => setSession(null));
  }, []);

  const handleSignedOut = useCallback(() => setSession(null), []);
  const handleSignOut = useCallback(async () => {
    await signOut();
    setSession(null);
  }, []);

  if (session === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (!session?.signedIn) {
    return <SignIn failed={new URLSearchParams(globalThis.location.search).get('signin') === 'failed'} />;
  }
  return <Board session={session} config={config} onSignedOut={handleSignedOut} onSignOut={handleSignOut} />;
};

export default memo(App);
