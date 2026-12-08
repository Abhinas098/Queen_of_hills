// Calls of the customer ordering page. No login and no staff token: the table link in the page address
// is the only key, so these deliberately do not use the app's axios instance.
import axios from '../utils/axios';

const apiOrigin = () => axios.defaults.baseURL || '';

export const assetUrl = (path) => (path && path.startsWith('/') ? `${apiOrigin()}${path}` : path || '');

export const randomId = () => {
  const bytes = window.crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

// Lets each phone follow its own orders.
export function deviceKey() {
  let key = localStorage.getItem('dineDeviceKey');
  if (!key) {
    key = randomId();
    localStorage.setItem('dineDeviceKey', key);
  }
  return key;
}

export function dineApi(tenantKey, token) {
  const base = `${apiOrigin()}/api/v1/public/qr/${encodeURIComponent(tenantKey)}/${encodeURIComponent(token)}`;
  const call = async (path, body) => {
    let response;
    try {
      response = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        headers: { 'X-Device-Key': deviceKey(), ...(body && { 'Content-Type': 'application/json' }) },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch {
      throw Object.assign(new Error('No connection. Check your internet and try again.'), { status: 0 });
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw Object.assign(new Error(data?.message || 'Something went wrong. Please try again.'), { status: response.status });
    }
    return data.data;
  };
  return {
    menu: () => call('/menu'),
    quote: (items) => call('/quote', { items }),
    order: (body) => call('/orders', body),
    status: (visit) => call(visit ? `/status?visit=${encodeURIComponent(visit)}` : '/status'),
    hostStart: (pin) => call('/host', { pin }),
    hostUnlock: (pin) => call('/host/unlock', { pin }),
    cancel: (id) => call(`/orders/${id}/cancel`, {}),
    paid: (id, upiRef) => call(`/orders/${id}/payment`, { upiRef }),
    service: (body) => call('/service', body),
    review: (body) => call('/review', body),
    games: {
      rooms: () => call('/games/rooms'),
      room: (id, version) => call(`/games/rooms/${id}?version=${version || 0}`),
      create: (game, name) => call('/games/rooms', { game, name }),
      join: (id, name) => call(`/games/rooms/${id}/join`, { name }),
      start: (id, computer) => call(`/games/rooms/${id}/start`, { computer }),
      move: (id, action) => call(`/games/rooms/${id}/move`, { action }),
      leave: (id) => call(`/games/rooms/${id}/leave`, {})
    }
  };
}
