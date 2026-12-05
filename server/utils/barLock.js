// Runs bar stock writes of one company one at a time, so two requests cannot both pass a stock check
// or both add a link before either is saved. In-process only: the server runs as one process
// (ecosystem.config.js, instances 1). A second process would need a database lock instead.
const chains = new Map();

function withBarLock(key, task) {
  const previous = chains.get(key) || Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => {});
  chains.set(key, tail);
  tail.then(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return run;
}

// Wraps an async (req, res, next) handler. Use inside catchAsync.
const lockedForTenant = (handler) => (req, res, next) =>
  withBarLock(`bar:${req.tenant?.tenantId || "default"}`, () => handler(req, res, next));

module.exports = { withBarLock, lockedForTenant };
