import { useEffect, useRef } from 'react';

import { onLiveChange } from '../utils/liveSignals';

/**
 * Keeps a screen's data current: `read` runs at once, after every change signalled by the server, and
 * every `fallbackMs` in case a signal was lost. `read` should be stable (useCallback): a new one is
 * read straight away.
 */
export default function useLiveRefresh(read, fallbackMs = 60000, { enabled = true, background = false, immediate = true, topics } = {}) {
  const latest = useRef(read);
  latest.current = read;
  const topicKey = (topics || ['change']).join(',');
  const started = useRef(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const live = onLiveChange(() => latest.current(), { background, topics: topicKey.split(',') });
    const timer = window.setInterval(() => (background || !document.hidden) && live.notify(), fallbackMs);
    return () => {
      window.clearInterval(timer);
      live.stop();
      started.current = false;
    };
  }, [enabled, background, fallbackMs, topicKey]);

  useEffect(() => {
    if (!enabled) return;
    if (immediate || started.current) latest.current();
    started.current = true;
  }, [read, enabled, immediate]);
}
