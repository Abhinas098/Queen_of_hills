// Lets the browser offer "Install app". It deliberately caches nothing: every request goes straight to
// the network, so a new deploy is always what people see and billing data is never served stale.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
