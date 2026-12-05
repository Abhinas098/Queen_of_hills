const { AsyncLocalStorage } = require("async_hooks");

const storage = new AsyncLocalStorage();

function runWithTenantDB(db, fn) {
  storage.run(db ?? null, fn);
}

function getCurrentTenantDB() {
  return storage.getStore() ?? null;
}

module.exports = { runWithTenantDB, getCurrentTenantDB };
