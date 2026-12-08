// One live connection for the whole tab (/api/v1/live/stream). The server only says that something
// changed; every screen that cares then reads its own data again through the normal API. fetch is
// used because EventSource cannot send the sign-in headers.
import axios from './axios';

const GATHER_MS = 250;
const MIN_GAP_MS = 1000;
const MAX_RETRY_MS = 30 * 1000;
// Sign-in refused: the token may be renewed meanwhile, so it is tried again later.
const REFUSED_RETRY_MS = 60 * 1000;

const listeners = new Set();
let controller = null;
let retryTimer = null;
let failures = 0;
let connectedBefore = false;

const headers = () => {
  const token = localStorage.getItem('serviceToken');
  const tenantId = localStorage.getItem('selectedTenantId');
  return { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-ID': tenantId }) };
};

// A hidden tab keeps the connection only for those that must ring while hidden (order alerts).
const wanted = () => listeners.size > 0 && (!document.hidden || [...listeners].some((entry) => entry.background));

const tell = (topic) => listeners.forEach((entry) => entry.topics.includes(topic) && (entry.background || !document.hidden) && entry.notify());

function close() {
  window.clearTimeout(retryTimer);
  retryTimer = null;
  controller?.abort();
  controller = null;
}

async function connect() {
  close();
  if (!wanted()) return;
  const own = new AbortController();
  controller = own;
  let wait = null;
  try {
    const response = await fetch(`${axios.defaults.baseURL || ''}/api/v1/live/stream`, { headers: headers(), credentials: 'include', signal: own.signal });
    // A server without this route: the screens' own timed reads carry on.
    if (response.status === 404) return;
    if ([401, 403].includes(response.status)) wait = REFUSED_RETRY_MS;
    else if (!response.ok || !response.body) throw new Error('No live stream');
    else {
      failures = 0;
      // Whatever changed while there was no connection.
      if (connectedBefore) tell('change');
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
        const topics = new Set(messages.map((message) => /^event: (\w+)/.exec(message)?.[1]).filter(Boolean));
        topics.forEach(tell);
      }
    }
  } catch {
    failures += 1;
  }
  if (own.signal.aborted || controller !== own) return;
  retryTimer = window.setTimeout(connect, wait ?? Math.min(MAX_RETRY_MS, 1000 * 2 ** Math.min(failures, 5)));
}

function onVisibility() {
  if (!wanted()) {
    close();
    return;
  }
  if (!document.hidden) {
    failures = 0;
    // A connection that went quiet while the device slept is replaced, and the screens read again.
    connect();
  }
}

/** One read at a time: a signal during a read asks for exactly one more after it. */
function gathered(read) {
  let timer = null;
  let reading = false;
  let again = false;
  let last = 0;
  let stopped = false;
  const notify = () => {
    again = true;
    if (reading || timer || stopped) return;
    timer = window.setTimeout(
      async () => {
        timer = null;
        again = false;
        reading = true;
        last = Date.now();
        try {
          await read();
        } catch {
          // the next signal or timed read tries again
        }
        reading = false;
        if (again) notify();
      },
      Math.max(GATHER_MS, MIN_GAP_MS - (Date.now() - last))
    );
  };
  const stop = () => {
    stopped = true;
    window.clearTimeout(timer);
  };
  return { notify, stop };
}

/** Calls `read` after changes on any device. Returns { notify, stop }. */
export function onLiveChange(read, { background = false, topics = ['change'] } = {}) {
  const reader = gathered(read);
  const entry = { notify: reader.notify, background, topics };
  const first = !listeners.size;
  listeners.add(entry);
  if (first) {
    connectedBefore = false;
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (!controller) connect();
  return {
    notify: reader.notify,
    stop: () => {
      reader.stop();
      listeners.delete(entry);
      if (!listeners.size) {
        document.removeEventListener('visibilitychange', onVisibility);
        close();
      }
    }
  };
}

/** After a sign-in or company change the connection is made again with the new headers. */
export const resetLiveSignals = () => listeners.size && connect();
