const crypto = require("crypto");
const zlib = require("zlib");
const { promisify } = require("util");
const cacheStore = require("./cacheStore");

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const hash = (text) => crypto.createHash("sha1").update(text).digest("hex").slice(0, 20);

// What the menu answer is built from, cheaply: for each collection its size and its newest change.
// Any create, edit, delete or restore moves one of the two (the schemas keep timestamps), so the
// answer cached under the old value is simply never asked for again.
async function stampOf(Model) {
  const [count, last] = await Promise.all([
    Model.estimatedDocumentCount(),
    Model.find({}).sort({ updatedAt: -1 }).limit(1).select("updatedAt").lean(),
  ]);
  return `${count}.${last[0]?.updatedAt ? new Date(last[0].updatedAt).getTime() : 0}`;
}

async function menuVersion(models) {
  return (await Promise.all(models.map(stampOf))).join("-");
}

// Sends the menu JSON for a version: 304 when the browser already holds that version (nothing is read
// or built), else the cached gzip copy, else one shared build that is cached for the next request.
async function cachedMenuJson(req, res, { version, scope, query, build, ttlSeconds = 900 }) {
  const queryKey = JSON.stringify(Object.keys(query || {}).sort().map((k) => [k, String(query[k])]));
  const id = hash(`${scope}|${version}|${queryKey}`);
  const etag = `W/"menu-${id}"`;

  res.set({ ETag: etag, "Cache-Control": "private, no-cache", Vary: "Accept-Encoding, X-Tenant-ID, Authorization" });
  if (req.headers["if-none-match"] === etag) {
    res.status(304).end();
    return;
  }

  const key = `menu:${scope}:${id}`;
  let packed = await cacheStore.get(key);
  if (!packed) {
    packed = await cacheStore.once(key, async () => {
      const buffer = await gzip(Buffer.from(await build()));
      await cacheStore.set(key, buffer, ttlSeconds);
      return buffer;
    });
  }

  res.status(200).type("application/json");
  if (/\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    res.set("Content-Encoding", "gzip").end(packed);
  } else {
    res.end(await gunzip(packed));
  }
}

module.exports = { menuVersion, cachedMenuJson };
