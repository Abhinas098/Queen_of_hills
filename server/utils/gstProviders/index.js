// Provider-agnostic dispatcher (2026-07-30) — the controller/cache/rate-limiting/client code never
// talks to a specific provider's API shape directly, only to this. Adding a second provider later
// (e.g. if a different client's credentials are for AppyFlow/ClearTax instead of Surepass) means
// writing one more file here with the same `lookup(gstin, credentials) -> normalized shape`
// contract and adding one line below — nothing else in the app changes.
const surepass = require("./surepass");
const whitebooks = require("./whitebooks");

const PROVIDERS = {
  surepass,
  whitebooks,
};

async function lookupGstin(provider, gstin, credentials) {
  const adapter = PROVIDERS[provider];
  if (!adapter) throw new Error(`Unknown GST provider "${provider}"`);
  return adapter.lookup(gstin, credentials);
}

module.exports = { lookupGstin };
