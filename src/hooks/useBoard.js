import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildBoard } from '@lib/status.mjs';
import { fetchBoardData, SignedOutError } from '@/lib/api';

const FLASH_MS = 2500;

export const useBoard = ({ repos, config, onSignedOut }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(null);
  const [loading, setLoading] = useState(false);
  const [changed, setChanged] = useState(() => new Set());
  const previous = useRef(new Map());
  const inFlight = useRef(null);
  const repoKey = repos.map((r) => r.name).toSorted().join(',');
  const reposRef = useRef(repos);
  reposRef.current = repos;

  const boards = useMemo(() => {
    if (!data) return { mine: [], reviewing: [] };
    return {
      mine: buildBoard(data.prs, { repos, releasedAt: data.releasedAt, jiraBaseUrl: config.jiraBaseUrl }),
      reviewing: buildBoard(data.reviewing, { repos, jiraBaseUrl: config.jiraBaseUrl, reviewerAs: data.me }),
    };
  }, [data, repos, config.jiraBaseUrl]);

  useEffect(() => {
    const next = new Map([...boards.mine, ...boards.reviewing].flatMap((g) => g.rows).map((r) => [r.url, r.status.key]));
    const moved = previous.current.size ? [...next].filter(([url, key]) => previous.current.get(url) !== key).map(([url]) => url) : [];
    previous.current = next;
    if (moved.length === 0) return undefined;
    setChanged(new Set(moved));
    const timer = setTimeout(() => setChanged(new Set()), FLASH_MS);
    return () => clearTimeout(timer);
  }, [boards]);

  const load = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    setLoading(true);
    inFlight.current = fetchBoardData(reposRef.current, config.mergedDays)
      .then((next) => {
        setData(next);
        setError(null);
        setFetchedAt(new Date().toISOString());
      })
      .catch((e) => {
        if (e instanceof SignedOutError) onSignedOut();
        else setError(e.message);
      })
      .finally(() => {
        inFlight.current = null;
        setLoading(false);
      });
    return inFlight.current;
  }, [config.mergedDays, onSignedOut]);

  useEffect(() => {
    previous.current = new Map();
    if (repoKey === '') {
      setData(null);
      return undefined;
    }
    let timer;
    const tick = async () => {
      clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;
      if (inFlight.current) await inFlight.current;
      await load();
      timer = setTimeout(tick, config.pollSeconds * 1000);
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [repoKey, config.pollSeconds, load]);

  return { ...boards, me: data?.me ?? null, rateLimit: data?.rateLimit ?? null, hasData: Boolean(data), error, fetchedAt, loading, changed, refresh: load };
};
