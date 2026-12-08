// The public address of this server, as an outside program (Dyno) must call it.
//
//  - PUBLIC_API_URL in server/.env wins (e.g. https://restrohub.tallyaddons.in).
//  - In production without it, the main domain is used.
//  - In development it is the address the request came to (http://localhost:5000), which is fine for testing
//    on one PC but is NOT something Dyno can use from another PC; `ready` says so.
const MAIN_DOMAIN_URL = "https://restrohub.tallyaddons.in";

const clean = (value) => String(value || "").trim().replace(/\/+$/, "");

function publicBaseUrl(req) {
  const fromEnv = clean(process.env.PUBLIC_API_URL);
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") return MAIN_DOMAIN_URL;
  return `${req.protocol}://${req.get("host")}`;
}

// Dyno needs a public https address with a real domain name (a dot in the host, not an IP address).
function isDynoReachable(baseUrl) {
  try {
    const url = new URL(baseUrl);
    return url.protocol === "https:" && url.hostname.includes(".") && !/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname);
  } catch {
    return false;
  }
}

module.exports = { publicBaseUrl, isDynoReachable, MAIN_DOMAIN_URL };
