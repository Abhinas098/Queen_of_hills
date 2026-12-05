// One line per event, with identifiers only. Never pass a payload, a secret, a Dyno response or
// customer details in here.
function dynoLog(level, event, fields = {}) {
  const pairs = Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}=${String(value).replace(/\s+/g, " ").slice(0, 160)}`);
  const line = `[Dyno] ${event}${pairs.length ? ` ${pairs.join(" ")}` : ""}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

// The webhook secret is part of the URL, so every place that prints a URL must run it through this.
function redactHookUrl(url) {
  return String(url || "").replace(/(\/api\/v1\/dyno\/[^/?]+\/)[^/?]+/i, "$1[redacted]");
}

module.exports = { dynoLog, redactHookUrl };
