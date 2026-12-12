import { useCallback, useEffect, useRef, useState } from 'react';

const PAGE_SIZE = 50;
const MAX_RELOAD = 500;

// Loads a master list one block at a time. `fetchPage({ limit, skip, ...filters })` returns { rows, meta }.
export default function usePagedList(fetchPage, filters) {
  const [state, setState] = useState({ rows: [], meta: {}, loading: true, error: '' });
  const request = useRef(0);
  const busy = useRef(false);
  const loaded = useRef(0);
  const key = JSON.stringify(filters);
  const latestKey = useRef(key);
  latestKey.current = key;

  const load = useCallback(
    async (skip, limit) => {
      request.current += 1;
      const id = request.current;
      busy.current = true;
      setState((prev) => ({ ...prev, rows: skip ? prev.rows : prev.rows.slice(0, limit), loading: true, error: '' }));
      try {
        const { rows, meta } = await fetchPage({ ...JSON.parse(latestKey.current), skip, limit });
        if (id !== request.current) return; // a newer search replaced this one
        setState((prev) => {
          const next = skip ? [...prev.rows, ...rows] : rows;
          loaded.current = next.length;
          return { rows: next, meta, loading: false, error: '' };
        });
      } catch (error) {
        if (id !== request.current) return;
        setState((prev) => ({ ...prev, loading: false, error: error?.message || 'Failed to load' }));
      }
      busy.current = false;
    },
    [fetchPage]
  );

  // First block on open, and again (after a short pause in typing) when the search or filter changes.
  const first = useRef(true);
  useEffect(() => {
    const timer = setTimeout(() => load(0, PAGE_SIZE), first.current ? 0 : 300);
    first.current = false;
    return () => clearTimeout(timer);
  }, [key, load]);

  const loadMore = useCallback(() => {
    if (!busy.current) load(loaded.current, PAGE_SIZE);
  }, [load]);

  // After add / edit / delete / import: read again as many rows as are on screen.
  const reload = useCallback(() => load(0, Math.min(Math.max(loaded.current, PAGE_SIZE), MAX_RELOAD)), [load]);

  return { ...state, hasMore: state.rows.length < (state.meta.matched || 0), loadMore, reload };
}
