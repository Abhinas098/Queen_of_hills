// What this browser knows about the Print Agent, kept in plain JS so the print functions (which are
// not React) can decide at the moment of the click. PrintAgentStatus.jsx fills and refreshes it.
import { fetchPrintOverview } from '../../../api/printing';

const EMPTY = { enabled: false, ownerKey: '', overview: null };
let state = { ...EMPTY };
let notices = [];
let nextNoticeId = 1;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());

export const subscribePrintAgent = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getPrintState = () => state;
export const getNotices = () => notices;

// ownerKey = the company on screen; empty turns the agent off (logged out, or the switch is off).
export function setPrintOwner(ownerKey) {
  if (ownerKey === state.ownerKey) return;
  state = ownerKey ? { enabled: true, ownerKey, overview: null } : { ...EMPTY };
  notices = [];
  emit();
}

export function setPrintOverview(overview) {
  if (!state.enabled) return;
  state = { ...state, overview };
  emit();
}

export async function refreshPrintOverview() {
  if (!state.enabled) return null;
  const owner = state.ownerKey;
  const overview = await fetchPrintOverview();
  if (owner === state.ownerKey) setPrintOverview(overview);
  return overview;
}

const choiceKey = () => `print-counter-${state.ownerKey}`;

export function chooseCounter(counterId) {
  localStorage.setItem(choiceKey(), counterId);
  state = { ...state };
  emit();
}

const connected = () => (state.overview?.counters || []).filter((counter) => counter.paired);

// This device's counter: the only one, or the one chosen here. Undefined when a choice is needed.
export function deviceCounter() {
  if (!state.enabled) return undefined;
  const list = connected();
  if (list.length === 1) return list[0];
  const chosen = localStorage.getItem(choiceKey());
  return list.find((counter) => counter.id === chosen);
}

export const needsCounterChoice = () => state.enabled && connected().length > 1 && !deviceCounter();
export const connectedCounters = connected;

// ── Messages shown to the cashier (PrintAgentStatus.jsx) ──
export function addNotice(notice) {
  const id = nextNoticeId++;
  notices = [...notices, { ...notice, id }].slice(-6);
  emit();
  return id;
}

export function updateNotice(id, change) {
  notices = notices.map((notice) => (notice.id === id ? { ...notice, ...change } : notice));
  emit();
}

export function removeNotice(id) {
  notices = notices.filter((notice) => notice.id !== id);
  emit();
}
