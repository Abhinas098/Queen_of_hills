const fs = require("fs");
const path = require("path");

// Mobile app update feed (2026-12-01). Until the ServeOps Restaurant app is on Google Play /
// the App Store, new builds are installed directly (APK). The app calls
//   GET /api/v1/mobile-app/release?platform=android&build=<its build number>
// on launch and from More → About & updates, and offers the update this returns.
//
// The release is described by ONE file on the server, edited/uploaded at release time (never via
// git — see devops/MOBILE_APP_UPDATES.md):
//   server/mobile-updates/release.json
//   {
//     "android": {
//       "version": "1.0.2",              // shown to the user
//       "build": 3,                      // pubspec build number (+3) — the app compares this
//       "minBuild": 2,                   // builds BELOW this must update before they can be used
//       "url": "/mobile-updates/serveops-restaurant-1.0.2.apk",   // relative = this server
//       "notes": ["What changed", "..."],
//       "sha256": "..."                  // optional: fingerprint of the APK, checked by the app
//     },
//     "ios": { ... same shape, url = TestFlight / App Store link ... },
//     "serverUrl": "https://new-server.example.com"   // optional: move every phone to a new server
//   }
// No tenant, no database, no auth: the app asks before sign-in too. Nothing here can change data.
const RELEASE_DIR = path.join(__dirname, "..", "mobile-updates");
const RELEASE_FILE = path.join(RELEASE_DIR, "release.json");

let cache = { mtimeMs: -1, data: null };

function readManifest() {
  let stat;
  try {
    stat = fs.statSync(RELEASE_FILE);
  } catch {
    return null; // no release published yet
  }
  if (stat.mtimeMs === cache.mtimeMs) return cache.data;
  try {
    const data = JSON.parse(fs.readFileSync(RELEASE_FILE, "utf8"));
    cache = { mtimeMs: stat.mtimeMs, data };
    return data;
  } catch (err) {
    // A half-uploaded / mistyped file must never take the app down: report "no update".
    console.error("[Mobile Release] release.json is not valid JSON:", err.message);
    return null;
  }
}

function isHttpsUrl(value) {
  try {
    return new URL(String(value)).protocol === "https:";
  } catch {
    return false;
  }
}

function absoluteUrl(req, value) {
  const s = String(value || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (!s.startsWith("/")) return "";
  return `${req.protocol}://${req.get("host")}${s}`;
}

function platformRelease(req, raw) {
  if (!raw || typeof raw !== "object") return null;
  const build = Number(raw.build);
  if (!Number.isInteger(build) || build <= 0) return null;
  const minBuild = Number(raw.minBuild);
  const url = absoluteUrl(req, raw.url);
  if (!url) return null;
  const sha256 = String(raw.sha256 || "").trim().toLowerCase();
  return {
    version: String(raw.version || "").trim() || String(build),
    build,
    minBuild: Number.isInteger(minBuild) && minBuild > 0 ? Math.min(minBuild, build) : 0,
    url,
    // The app checks its download against this before opening the installer.
    sha256: /^[a-f0-9]{64}$/.test(sha256) ? sha256 : "",
    notes: Array.isArray(raw.notes) ? raw.notes.map((n) => String(n)).filter(Boolean).slice(0, 20) : [],
    publishedAt: raw.publishedAt ? String(raw.publishedAt) : null,
  };
}

const getMobileRelease = (req, res) => {
  const platform = String(req.query.platform || "android").toLowerCase() === "ios" ? "ios" : "android";
  const currentBuild = Number(req.query.build);
  const manifest = readManifest() || {};
  const release = platformRelease(req, manifest[platform]);
  const serverUrl = isHttpsUrl(manifest.serverUrl) ? String(manifest.serverUrl).replace(/\/+$/, "") : null;

  const hasBuild = Number.isInteger(currentBuild) && currentBuild > 0;
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    success: true,
    status: 200,
    data: {
      platform,
      release,
      updateAvailable: Boolean(release && hasBuild && release.build > currentBuild),
      mandatory: Boolean(release && hasBuild && currentBuild < release.minBuild),
      serverUrl,
    },
  });
};

module.exports = { getMobileRelease, RELEASE_DIR };
