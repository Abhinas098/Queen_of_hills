// What a phone keeps between page loads. It belongs to one visit at a table: when that visit ends, or
// the table is on another one, the cart, name and phone number of the earlier visit are removed.
const PERSONAL = ['dineName', 'dinePhone'];

const cartKey = (token) => `dineCart:${token}`;
const visitKey = (token) => `dineLastVisit:${token}`;

export function readCart(token) {
  try {
    const saved = JSON.parse(localStorage.getItem(cartKey(token)));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export const saveCart = (token, cart) =>
  cart.length ? localStorage.setItem(cartKey(token), JSON.stringify(cart)) : localStorage.removeItem(cartKey(token));

function forget(token) {
  localStorage.removeItem(cartKey(token));
  PERSONAL.forEach((key) => localStorage.removeItem(key));
}

/** Call with each visit the server reports. Returns true when what was kept has just been removed. */
export function followVisit(token, visit) {
  const marker = visit.ended ? `${visit.id}:ended` : visit.id;
  const before = localStorage.getItem(visitKey(token));
  if (before === marker) return false;
  localStorage.setItem(visitKey(token), marker);
  // The first visit this phone has seen here keeps what was just typed.
  if (!before && !visit.ended) return false;
  forget(token);
  return true;
}
