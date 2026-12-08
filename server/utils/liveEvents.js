// Tells the open web screens of a company that its tables, orders or KOTs changed, over
// Server-Sent Events. The signal carries no data: each screen reads it again through the normal API.
// The listeners live in this process's memory, so this needs a single server instance.
const listeners = new Map();

const keyOf = (req) => req.tenant?.tenantId || "single";

function subscribe(key, res) {
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(res);
  return () => {
    const set = listeners.get(key);
    if (!set) return;
    set.delete(res);
    if (!set.size) listeners.delete(key);
  };
}

function publish(key, topic = "change") {
  for (const res of listeners.get(key) || []) {
    res.write(`event: ${topic}\ndata: {}\n\n`);
    // compression() buffers what is not flushed.
    res.flush?.();
  }
}

// Requests that use a write method but change nothing on the floor.
const IGNORED = /\/(quote|send-whatsapp|send-email|upload-cheque|connections|test)\b/;

// Signals after every successful write on the routes it is mounted on. req.tenant is read once the
// response has gone, by when tenantResolver / isAuth have set it.
function liveChangeNotifier(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || IGNORED.test(req.originalUrl)) return next();
  const topic = req.originalUrl.startsWith("/api/v1/menu") ? "menu" : "change";
  res.on("finish", () => {
    if (res.statusCode < 400) publish(keyOf(req), topic);
  });
  next();
}

module.exports = { keyOf, subscribe, publish, liveChangeNotifier };
