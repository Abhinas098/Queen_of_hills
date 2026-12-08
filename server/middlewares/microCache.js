// A few seconds of cache in front of a heavy read-only report, so a rush of identical requests (a whole
// shift opening the dashboard) is answered by ONE run of the report instead of one per person.
//
// Put it after isAuth / checkAccess in the route, so nobody reaches a cached answer without passing
// them. The key holds the restaurant (tenant database) and the full query string, so one
// restaurant never sees another's numbers. Only answers with status 200 are kept; any error goes
// through to every caller as it always did. The reports it is used on do not depend on who asks.
const cacheStore = require("../utils/cacheStore");

const running = new Map(); // key -> Promise<string|null>

function microCache(ttlSeconds = 10) {
  return async function microCacheMiddleware(req, res, next) {
    if (req.method !== "GET") return next();
    const query = Object.keys(req.query || {})
      .sort()
      .map((k) => `${k}=${req.query[k]}`)
      .join("&");
    const key = `mc:${req.tenant?.dbName || "default"}:${req.baseUrl}${req.path}?${query}`;

    try {
      const hit = await cacheStore.get(key);
      if (hit) {
        res.status(200).type("application/json").send(hit);
        return;
      }
    } catch {
      /* no cache, run the report */
    }

    // Someone is already running this exact report: wait for their answer instead of repeating it.
    if (running.has(key)) {
      const body = await running.get(key);
      if (body) {
        res.status(200).type("application/json").send(body);
        return;
      }
      return next();
    }

    let settle;
    const promise = new Promise((resolve) => {
      settle = resolve;
    });
    running.set(key, promise);
    const finish = (body) => {
      if (running.get(key) === promise) running.delete(key);
      settle(body);
    };

    const json = res.json.bind(res);
    res.json = (payload) => {
      if (res.statusCode !== 200) {
        finish(null);
        return json(payload);
      }
      const body = JSON.stringify(payload);
      cacheStore.set(key, Buffer.from(body), ttlSeconds).catch(() => {});
      finish(body);
      return res.type("application/json").send(body);
    };
    // The request ended without an answer (client left, error): let the waiting callers run it themselves.
    res.on("close", () => finish(null));
    next();
  };
}

module.exports = microCache;
