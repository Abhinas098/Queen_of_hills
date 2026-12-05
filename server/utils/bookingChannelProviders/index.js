// Provider-agnostic dispatcher (2026-09-20) — mirrors server/utils/einvoiceProviders/index.js
// exactly. The sync engine never talks to a specific channel's API/pagination shape directly, only
// to this. Adding a second channel (e.g. STAAH) later means writing one more file here with the
// same `poll(credentials, cursor) -> { bookings, nextCursor, caughtUp, raw }` contract and adding
// one line below — nothing else in the app changes.
const wbtdcl = require("./wbtdcl");

const PROVIDERS = {
  wbtdcl,
};

function getProvider(channel) {
  const adapter = PROVIDERS[channel];
  if (!adapter) throw new Error(`Unknown booking channel "${channel}"`);
  return adapter;
}

module.exports = { getProvider };
