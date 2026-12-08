// A small cache for read-heavy answers (the menu). Redis when REDIS_URL is set, else memory in this
// process. It is only ever a shortcut: any Redis error is swallowed and the caller builds the answer
// as it always did, so a missing or broken Redis can never fail a request.
//
// Keys carry a version of the data they were built from (see utils/menuCache.js), so nothing has to
// be deleted when the data changes; old keys just expire.

const MAX_MEMORY_BYTES = Number(process.env.CACHE_MEMORY_MB || 64) * 1024 * 1024;

const memory = new Map(); // key -> { value: Buffer, expires: ms }
let memoryBytes = 0;

function memoryGet(key) {
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    memory.delete(key);
    memoryBytes -= hit.value.length;
    return null;
  }
  // Re-insert so the oldest-used entry is the first one in the Map.
  memory.delete(key);
  memory.set(key, hit);
  return hit.value;
}

function memorySet(key, value, ttlSeconds) {
  const old = memory.get(key);
  if (old) memoryBytes -= old.value.length;
  memory.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  memoryBytes += value.length;
  for (const [oldest, entry] of memory) {
    if (memoryBytes <= MAX_MEMORY_BYTES || memory.size <= 1) break;
    memory.delete(oldest);
    memoryBytes -= entry.value.length;
  }
}

let redis = null;
let redisDown = false;
if (process.env.REDIS_URL) {
  try {
    const Redis = require("ioredis");
    redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
    redis.on("ready", () => {
      redisDown = false;
      console.log("[cache] Redis connected");
    });
    redis.on("error", (err) => {
      if (!redisDown) console.warn("[cache] Redis unavailable, using memory:", err.message);
      redisDown = true;
    });
  } catch (err) {
    console.warn("[cache] Redis disabled:", err.message);
    redis = null;
  }
}

const useRedis = () => redis && !redisDown && redis.status === "ready";

async function get(key) {
  if (useRedis()) {
    try {
      const value = await redis.getBuffer(key);
      if (value) return value;
    } catch {
      /* fall through to memory */
    }
  }
  return memoryGet(key);
}

async function set(key, value, ttlSeconds = 600) {
  memorySet(key, value, ttlSeconds);
  if (useRedis()) {
    try {
      await redis.set(key, value, "EX", ttlSeconds);
    } catch {
      /* memory copy is enough */
    }
  }
}

// One build per key at a time: 100 users asking for the same menu right after a change share a single
// database read instead of starting 100.
const inflight = new Map();
function once(key, build) {
  if (inflight.has(key)) return inflight.get(key);
  const promise = Promise.resolve()
    .then(build)
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

module.exports = { get, set, once, isRedisActive: useRedis };
