import { useEffect, useMemo, useState } from 'react';
import { searcher } from '../../lib/search/rank.ts';
import type { Entry, Hit } from '../../lib/search/types.ts';

let loading: Promise<Entry[]> | undefined;

async function fetchEntries(): Promise<Entry[]> {
  const response = await fetch('/search.json');
  if (!response.ok) throw new Error(`search.json answered ${response.status}`);
  return response.json();
}

/** The answers to `question`. The texts are fetched once for the page, and searched here. */
export function useHits(question: string): { hits: Hit[]; state: 'loading' | 'ready' | 'failed' } {
  const [entries, setEntries] = useState<Entry[] | 'failed'>();

  useEffect(() => {
    loading ??= fetchEntries();
    loading.then(setEntries, () => {
      loading = undefined;
      setEntries('failed');
    });
  }, []);

  const search = useMemo(() => (Array.isArray(entries) ? searcher(entries) : undefined), [entries]);
  const hits = useMemo(() => search?.(question) ?? [], [search, question]);
  return { hits, state: entries === 'failed' ? 'failed' : entries ? 'ready' : 'loading' };
}
