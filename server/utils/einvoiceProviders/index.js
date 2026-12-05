// Provider-agnostic dispatcher (2026-08-23) — mirrors server/utils/gstProviders/index.js exactly.
// The controller/EinvoiceRecord/client code never talks to a specific GSP's API shape directly,
// only to this. Adding a second GSP later means writing one more file here with the same
// `authenticate/generateIRN/cancelIRN/getEinvoiceByIrn(credentials, ...) -> normalized shape`
// contract and adding one line below — nothing else in the app changes.
const whitebooks = require("./whitebooks");

const PROVIDERS = {
  whitebooks,
};

function getProvider(provider) {
  const adapter = PROVIDERS[provider];
  if (!adapter) throw new Error(`Unknown e-invoice provider "${provider}"`);
  return adapter;
}

module.exports = { getProvider };
