import { useEffect } from 'react';

import axios from '../utils/axios';
import { useDispatch } from 'store';
import { fetchRestaurantLiveData } from '../store/slices/restaurant';

// Signals that arrive close together are read once.
const GATHER_MS = 300;
const MIN_GAP_MS = 1000;
// Read now and then anyway, in case a signal was lost.
const FALLBACK_MS = 60 * 1000;
const MAX_RETRY_MS = 30 * 1000;

const streamHeaders = () => {
  const token = localStorage.getItem('serviceToken');
  const tenantId = localStorage.getItem('selectedTenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-ID': tenantId }) };
};

// Keeps the tables, orders and KOTs on screen up to date with what other devices do: the server
// signals every change (/api/v1/live/stream) and they are read again. fetch is used because
// EventSource cannot send the sign-in headers. A hidden tab holds no connection.
export default function useLiveRestaurantUpdates() {
  const dispatch = useDispatch();

  useEffect(() => {
    let stopped = false;
    let controller = null;
    let retryTimer = null;
    let readTimer = null;
    let reading = false;
    let changed = false;
    let failures = 0;
    let lastRead = 0;
    let connectedBefore = false;

    // One read at a time: a signal during a read asks for another one after it.
    const read = () => {
      changed = true;
      if (reading || readTimer || stopped) return;
      readTimer = window.setTimeout(
        async () => {
          readTimer = null;
          changed = false;
          reading = true;
          lastRead = Date.now();
          await dispatch(fetchRestaurantLiveData());
          reading = false;
          if (changed) read();
        },
        Math.max(GATHER_MS, MIN_GAP_MS - (Date.now() - lastRead))
      );
    };

    const connect = async () => {
      window.clearTimeout(retryTimer);
      controller?.abort();
      if (stopped || document.hidden) return;
      const own = new AbortController();
      controller = own;
      try {
        const base = axios.defaults.baseURL || '';
        const response = await fetch(`${base}/api/v1/live/stream`, { headers: streamHeaders(), credentials: 'include', signal: own.signal });
        // Signed out, not allowed, or a server without this route: leave it to the fallback read.
        if ([401, 403, 404].includes(response.status)) return;
        if (!response.ok || !response.body) throw new Error('No live stream');
        failures = 0;
        // Whatever changed while there was no connection.
        if (connectedBefore) read();
        connectedBefore = true;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const messages = buffer.split('\n\n');
          buffer = messages.pop();
          if (messages.some((message) => message.startsWith('event: change'))) read();
        }
      } catch {
        failures += 1;
      }
      if (stopped || own.signal.aborted) return;
      retryTimer = window.setTimeout(connect, Math.min(MAX_RETRY_MS, 1000 * 2 ** Math.min(failures, 5)));
    };

    const onVisibility = () => {
      if (document.hidden) {
        window.clearTimeout(retryTimer);
        controller?.abort();
      } else {
        failures = 0;
        connect();
      }
    };

    connect();
    const fallback = window.setInterval(() => !document.hidden && read(), FALLBACK_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearTimeout(retryTimer);
      window.clearTimeout(readTimer);
      window.clearInterval(fallback);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [dispatch]);
}
