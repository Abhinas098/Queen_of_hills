const { getCurrentTenantDB } = require("./tenantContext");

// Returns a Proxy that transparently routes every model call to the current
// tenant's DB when inside a runWithTenantDB() context, otherwise uses the
// default connection model.  Controllers need zero changes.
function autoModel(modelName, defaultModel) {
  return new Proxy(defaultModel, {
    get(target, prop) {
      try {
        const db = getCurrentTenantDB();
        const model = (db && db.model(modelName)) || target;
        const val = model[prop];
        return typeof val === "function" ? val.bind(model) : val;
      } catch {
        const val = target[prop];
        return typeof val === "function" ? val.bind(target) : val;
      }
    },
    construct(target, args) {
      try {
        const db = getCurrentTenantDB();
        const Model = (db && db.model(modelName)) || target;
        return new Model(...args);
      } catch {
        return new target(...args);
      }
    },
  });
}

module.exports = autoModel;
