const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");
const os = require("os");
const errorMiddleware = require("./middlewares/errorMiddleware");
const requireTenantFlag = require("./middlewares/requireTenantFlag");
const { redactHookUrl } = require("./integrations/dyno/dynoLog");
const cors = require("cors");
const compression = require("compression");
require("dotenv").config();

const app = express();
app.set('case sensitive routing', true);
mongoose.set("strictPopulate", false);
// UPLOADS_DIR override (set by the offline Electron app to a writable per-user folder, since a
// per-machine install lives under Program Files where the server process has no write access —
// see electron/main.js in ServeOps-Offline). Falls back to the old __dirname-relative path for
// every other deployment (main repo's own server, dev).
const uploadsPath = process.env.UPLOADS_DIR || path.join(__dirname, "uploads");

if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}

// -----------------------------
// Middleware
// -----------------------------
app.set("trust proxy", 1);

// gzip responses — the menu and table lists, and the SPA bundle, are large plain text.
app.use(compression());
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: false }));
// The Dyno webhook URL carries its secret in the path, so it is masked before any request is logged.
morgan.token("url", (req) => redactHookUrl(req.originalUrl || req.url));
app.use(morgan("dev"));
app.use(cookieParser());
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false,
  })
);
app.use("/uploads", express.static(uploadsPath));

// Offline desktop app auto-update feed (2026-09-22, ServeOps-Offline's electron-updater config
// points at /offline-updates/) — a plain static folder of installer files, NOT wired to any
// tenant/database data. Deliberately git-ignored (see .gitignore) since each installer is
// 100MB+ and gets replaced on every release; files are uploaded here directly (scp/sftp), never
// via git. Auto-created (like uploadsPath above) so a fresh deploy doesn't 404 before the first
// upload.
const offlineUpdatesPath = path.join(__dirname, "offline-updates");
if (!fs.existsSync(offlineUpdatesPath)) {
  fs.mkdirSync(offlineUpdatesPath, { recursive: true });
}
app.use("/offline-updates", express.static(offlineUpdatesPath));

// Mobile app (APK) update files + release.json manifest (2026-12-01). Same rules as
// offline-updates: git-ignored, uploaded directly to the server at release time.
const mobileUpdatesPath = path.join(__dirname, "mobile-updates");
if (!fs.existsSync(mobileUpdatesPath)) {
  fs.mkdirSync(mobileUpdatesPath, { recursive: true });
}
app.use(
  "/mobile-updates",
  express.static(mobileUpdatesPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".apk")) {
        // Correct type + attachment so Android's browser downloads and offers to install it.
        res.setHeader("Content-Type", "application/vnd.android.package-archive");
        res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
      }
      if (filePath.endsWith(".json")) res.setHeader("Cache-Control", "no-store");
    },
  })
);

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:5000",
  "http://localhost:5006",
  "http://localhost:5173",
  "https://res.tallyaddons.in",
  "http://res.tallyaddons.in",
  "https://errorpub.tallyaddons.in",
  "http://errorpub.tallyaddons.in",
  // Extra exact origins for this machine (comma-separated), e.g. a LAN address for testing.
  ...(process.env.EXTRA_ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean),
];

// The app opened from this very machine, by localhost or by any of its own IP addresses, on one of
// the app's own ports. Read on every call, so a new Wi-Fi address works without a config change.
const APP_PORTS = new Set(["3000", "5173", String(process.env.PORT || 5000)]);
function isThisMachine(origin) {
  try {
    const { hostname, port } = new URL(origin);
    if (!APP_PORTS.has(port)) return false;
    if (hostname === "localhost") return true;
    return Object.values(os.networkInterfaces()).some((list) => list?.some((entry) => entry.address === hostname));
  } catch {
    return false;
  }
}

// In multi-tenant mode, dynamically allow any subdomain of ALLOWED_DOMAINS (comma-separated).
// e.g. ALLOWED_DOMAINS=serveops.in  →  sunrise.serveops.in, dhaba.serveops.in, etc.
function isOriginAllowed(origin) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (isThisMachine(origin)) return true;

  if (process.env.MULTI_TENANT === "true") {
    const domains = (process.env.ALLOWED_DOMAINS || "").split(",").map((d) => d.trim()).filter(Boolean);
    return domains.some((domain) => {
      try {
        const url = new URL(origin);
        return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
      } catch {
        return false;
      }
    });
  }

  return false;
}

app.use(
  cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Tenant-ID", "X-Device-Key"],
    exposedHeaders: ["ETag"],
    credentials: true,
  }),
);

// -----------------------------
// Rate Limiters
// -----------------------------
const isLocalhost = (req) => {
  const ip = req.ip || req.connection?.remoteAddress || "";
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
};

// Keys the limiter by the login identifier being attempted (not by IP), so a brute-force
// attempt against one account only locks out that account — not everyone sharing the
// attacker's IP (e.g. an entire hotel/office behind one NAT'd public IP).
// Falls back to IP when the body has no identifier yet (malformed/missing-field requests).
const loginIdKeyGenerator = (field) => (req) => {
  const id = req.body && req.body[field] ? String(req.body[field]).trim().toLowerCase() : "";
  return id ? `id:${id}` : `ip:${req.ip}`;
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  skip: isLocalhost,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: loginIdKeyGenerator("contactValue"),
  message: { success: false, status: 429, message: "Too many login attempts, please try again after 15 minutes" },
});

// Stricter limiter for super admin login — platform-level target
const superAdminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  skip: isLocalhost,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: loginIdKeyGenerator("email"),
  message: { success: false, status: 429, message: "Too many super admin login attempts, please try again after 15 minutes" },
});

// Same shape as superAdminAuthLimiter — a second cross-tenant login surface, same brute-force risk profile.
const groupAdminAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  skip: isLocalhost,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: loginIdKeyGenerator("email"),
  message: { success: false, status: 429, message: "Too many login attempts, please try again after 15 minutes" },
});

// The general API budget is counted per signed-in person (like onlineOrdersLimiter below), not per address:
// a restaurant's staff all sit behind one router address, so 100 devices were sharing 300 requests a minute
// and the app answered "Too many requests" in the middle of service. A second, much larger cap per
// address still stops anyone who sends requests without a real login.
const apiUserLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const auth = String(req.headers.authorization || "");
    return auth.startsWith("Bearer ") ? `user:${auth.slice(-32)}` : `ip:${req.ip}`;
  },
  message: { success: false, status: 429, message: "Too many requests" },
});
const apiIpCeiling = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.API_IP_CEILING) || 6000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, status: 429, message: "Too many requests" },
});
const apiLimiter = [apiUserLimiter, apiIpCeiling];

// Online orders (2026-12-02) — its own request budget. The alert polls every few seconds on every signed-in device and
// the Online Orders page polls too, so on the shared 300-a-minute-per-address limit above a busy outlet (many devices
// behind one router address) could use up the budget of the whole app. Counted per signed-in person instead, and the
// website intake (no login) per address.
const onlineOrdersLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const auth = String(req.headers.authorization || "");
    return auth.startsWith("Bearer ") ? `user:${auth.slice(-32)}` : `ip:${req.ip}`;
  },
  message: { success: false, status: 429, message: "Too many requests" },
});

// GST lookup (2026-07-30) — every call costs the tenant real money against their own
// provider account, so this gets its own tighter cap on top of apiLimiter, independent of
// however busy the rest of the API is. 20/min is generous for genuine typing-driven lookups
// (cache absorbs repeats of the same GSTIN) but stops a runaway loop from draining a tenant's quota.
const gstLookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, status: 429, message: "Too many GST lookups, please slow down" },
});

// -----------------------------
// Multi-Tenant Middleware
// -----------------------------
// When MULTI_TENANT=true, every API request must identify its tenant via subdomain
// (e.g. sunrise.serveops.in) or the X-Tenant-ID header (for dev/testing).
// tenantResolver attaches req.tenant and req.tenantDB to the request.
// moduleGuard then protects individual route groups based on the tenant's enabled modules.
const MULTI_TENANT = process.env.MULTI_TENANT === "true";

let tenantResolver;
let requireModule;

if (MULTI_TENANT) {
  ({ tenantResolver } = require("./middlewares/tenantResolver"));
  ({ requireModule } = require("./middlewares/moduleGuard"));
} else {
  // No-op middleware — passes through unchanged in single-tenant mode
  tenantResolver = (req, res, next) => next();
  requireModule = () => (req, res, next) => next();
}

// -----------------------------
// Routes
// -----------------------------

// Live updates: a successful write on these routes tells the company's open screens to read again.
app.use(
  ["/api/v1/orders", "/api/v1/tickets", "/api/v1/kitchen", "/api/v1/tables", "/api/v1/pos", "/api/v1/online-orders", "/api/v1/qr-ordering/orders", "/api/v1/qr-ordering/service", "/api/v1/menu", "/api/v1/dyno", "/api/v1/staff"],
  require("./utils/liveEvents").liveChangeNotifier,
);

// Super admin routes — no tenant context needed, uses its own JWT guard
// Login endpoint gets the strict limiter; all other routes get apiLimiter
app.use("/api/v1/super-admin/auth", superAdminAuthLimiter);
app.use("/api/v1/super-admin", apiLimiter, require("./admin/superAdminRoutes"));

// Group admin routes — third, parallel auth tier (docs/FUTURE-PLAN-multi-property.md §2/§5).
// No tenant context, no super-admin JWT — its own guard (requireGroupAdmin), read-only by
// construction (every route past /auth/login is a GET).
app.use("/api/v1/group-admin/auth", groupAdminAuthLimiter);
app.use("/api/v1/group-admin", apiLimiter, require("./admin/groupAdminRoutes"));

// Ping route
app.use("/ping", (req, res) => {
  res.status(200).json({
    status: 200,
    success: true,
    message: "WELCOME TO Restaurant Management Software",
  });
});

// Mobile app update feed (2026-12-01) — public, no tenant/DB: the Flutter app asks before sign-in
// whether a newer APK is published in server/mobile-updates/release.json. See
// controller/mobileReleaseController.js and devops/MOBILE_APP_UPDATES.md.
app.get("/api/v1/mobile-app/release", apiLimiter, require("./controller/mobileReleaseController").getMobileRelease);

// Auth routes — tenant resolver runs here so login knows which DB to check
app.use("/api/v1/auth",          authLimiter, tenantResolver, require("./routes/authRoutes"));
app.use("/api/v1/users",          apiLimiter,  tenantResolver, require("./routes/userRoutes"));
app.use("/api/v1/access-control", apiLimiter,  tenantResolver, require("./routes/accessControlRoutes"));
// Business Date (night-audit operating day) — no requireModule gate, shared across hotel,
// restaurant/pos, AND banquet billing alike.
app.use("/api/v1/business-date",  apiLimiter,  tenantResolver, require("./routes/businessDateRoutes"));
// Notification center (2026-12-01) — per-tenant preferences + in-app inbox. Tenant-scoped like every
// other restaurant route; the router applies "communication-settings" to config edits only.
app.use("/api/v1/notifications", apiLimiter, tenantResolver, requireModule("restaurant"), require("./routes/notificationRoutes"));
// Online orders (2026-12-02) — outside orders waiting for Accept/Reject (the on-screen alert), plus the
// key-authenticated intake endpoint an aggregator or website posts to. See controller/onlineOrderController.js.
app.use("/api/v1/online-orders", onlineOrdersLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), requireTenantFlag("onlineOrdersEnabled"), require("./routes/onlineOrderRoutes"));
// Zomato / Swiggy through Dyno APIs. Dyno has no login: it proves itself with the secret in its webhook URL
// (middlewares/dynoHookAuth.js), which also picks the tenant, so this needs multi-tenant mode. Its own rate
// limiter keeps Dyno's polling from eating the app's request budget.
if (MULTI_TENANT) {
  const dynoHookLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, status: 429, message: "Too many requests" },
  });
  app.use("/api/v1/dyno/:tenantKey/:secret", dynoHookLimiter, require("./routes/dynoHookRoutes"));
}
// Ordering by customers from a table QR code or NFC tag. The public part has no login: the link in the
// address names the restaurant and table, so it exists in multi-tenant mode only.
if (MULTI_TENANT) {
  // Mounted first: table games ask often and have their own request budget.
  app.use("/api/v1/public/qr/:tenantKey/:token/games", require("./routes/qrGameRoutes"));
  app.use("/api/v1/public/qr/:tenantKey/:token", require("./routes/qrPublicRoutes"));
}
app.use("/api/v1/qr-ordering", onlineOrdersLimiter, tenantResolver, requireModule("restaurant"), requireTenantFlag("qrOrderingEnabled"), require("./routes/qrRoutes"));
// Data Backup — self-serve ZIP export of a tenant's own DB (date-range filtered), for a client's
// own Super Admin to download locally without needing a developer to run a mongodump.
app.use("/api/v1/data-backup", apiLimiter, tenantResolver, requireModule(["data-backup", "data-restore"]), require("./routes/dataBackupRoutes"));
// Support Contact widget — platform-wide config (set once by a platform Super Admin), readable by
// any logged-in user of any company. tenantResolver here is only so isAuth can resolve req.user
// off the right tenant connection, same as every other tenant-scoped route.
app.use("/api/v1/support-contact", apiLimiter, tenantResolver, require("./routes/supportContactRoutes"));
// Dashboard Banner Photo — self-serve upload of a tenant's own custom photo for the Hospitality
// Dashboard's banner panel (gated by the "dashboard-branding" access-control key).
app.use("/api/v1/dashboard-banner", apiLimiter, tenantResolver, require("./routes/dashboardBannerRoutes"));
// Dashboard live weather (2026-11-10) — reads the tenant's configured printConfig.city, proxies
// Open-Meteo server-side (no third-party key/call from the browser), decorative/non-blocking.
app.use("/api/v1/dashboard-weather", apiLimiter, tenantResolver, require("./routes/dashboardWeatherRoutes"));

// Restaurant routes — each group is guarded by its module key
app.use("/api/v1/menu",    apiLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), require("./routes/menuRoutes"));
app.use("/api/v1/tables",  apiLimiter, tenantResolver, requireModule("restaurant"),               require("./routes/tableRoutes"));
app.use("/api/v1/orders",  apiLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), require("./routes/orderRoutes"));
app.use("/api/v1/live",    apiLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), require("./routes/liveRoutes"));
app.use("/api/v1/kitchen", apiLimiter, tenantResolver, requireModule("restaurant"), require("./routes/kitchenRoutes"));
// KOT / BOT documents: registers, printing and routing settings.
app.use("/api/v1/tickets", apiLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), requireTenantFlag("botEnabled"), require("./routes/ticketRoutes"));
app.use("/api/v1/receipt-notes", apiLimiter, tenantResolver, requireModule("restaurant-inventory"), require("./routes/receiptNoteRoutes"));
app.use("/api/v1/restaurant-masters", apiLimiter, tenantResolver, requireModule("portion-control"), require("./routes/restaurantMasterRoutes"));
app.use("/api/v1/restaurant-channel-masters", apiLimiter, tenantResolver, requireModule("restaurant"), require("./routes/restaurantChannelMasterRoutes"));
app.use("/api/v1/menu-import", apiLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), requireTenantFlag("menuExcelImportEnabled"), require("./routes/menuImportRoutes"));
app.use("/api/v1/happy-hour", apiLimiter, tenantResolver, requireModule("restaurant"), requireTenantFlag("happyHourEnabled"), require("./routes/happyHourRoutes"));
app.use("/api/v1/special-customers", apiLimiter, tenantResolver, requireModule("restaurant"), requireTenantFlag("birthdayOfferEnabled"), require("./routes/specialCustomerRoutes"));
app.use("/api/v1/bill-sections", apiLimiter, tenantResolver, requireModule("restaurant"), requireTenantFlag("sectionBillEnabled"), require("./routes/billSectionRoutes"));
app.use("/api/v1/restaurant-inventory-ledger", apiLimiter, tenantResolver, requireModule("restaurant-inventory-ledger"), require("./routes/restaurantInventoryLedgerRoutes"));
app.use("/api/v1/bar-inventory", apiLimiter, tenantResolver, requireModule("bar-inventory"), require("./routes/barInventoryRoutes"));
app.use("/api/v1/inventory-transfer", apiLimiter, tenantResolver, requireModule("inventory-transfer"), require("./routes/inventoryTransferRoutes"));
app.use("/api/v1/pos",     apiLimiter, tenantResolver, requireModule("pos"),        require("./routes/posRoutes"));
app.use("/api/v1/pinelabs", apiLimiter, tenantResolver, require("./routes/pinlabsPaymentRoutes"));
app.use("/api/v1/staff",   apiLimiter, tenantResolver, requireModule("staff"),      require("./routes/staffRoutes"));
app.use("/api/v1/banquet", apiLimiter, tenantResolver, requireModule("banquet"),    require("./routes/banquetRoutes"));
app.use("/api/v1/reports",   apiLimiter, tenantResolver, requireModule("reports"),    require("./routes/reportRoutes"));
app.use("/api/v1/whatsapp", apiLimiter, tenantResolver, requireModule("reports"),    require("./routes/whatsappRoutes"));
app.use("/api/v1/images",  apiLimiter, tenantResolver, require("./routes/imageAssetRoutes"));
app.use("/api/v1/tally",   apiLimiter, tenantResolver, require("./routes/tallyRoutes"));
// All Billing Register combined receipts feed (2026-11-11) — new, separate endpoint; does not
// touch tallyRoutes.js above.
app.use("/api/v1/tally/all-billing-register", apiLimiter, tenantResolver, require("./routes/tallyAllBillingRegisterRoutes"));
// Sync to Tally Sales/Receipt Report export (2026-11-12) — normal session-auth endpoint for our
// own app's UI. Deliberately NOT mounted under "/api/v1/tally" — Express matches that prefix on
// ANY sub-path (e.g. "/api/v1/tally/sync-export/sales" too), so it would otherwise be swallowed
// by tallyRoutes.js's unconditional `router.use(tallyAuth)` above before ever reaching here,
// rejecting every request with tallyAuth's "Invalid or missing API key" regardless of a valid
// logged-in session (confirmed live, 2026-11-12 — this is the actual bug, not a data issue).
app.use("/api/v1/sync-tally-export", apiLimiter, tenantResolver, require("./routes/tallySyncExportRoutes"));
app.use("/api/v1/hotel",   apiLimiter, tenantResolver, requireModule("hotel"),    require("./routes/hotelMasterRoutes"));
// GST lookup — no requireModule gate (used from Hotel, Restaurant, AND Banquet dialogs alike);
// its own gstLookupLimiter (above) applies on top of the general apiLimiter.
app.use("/api/v1/gst",     apiLimiter, gstLookupLimiter, tenantResolver, require("./routes/gstRoutes"));

// Cloud Sync — offline installs only. In multi-tenant (cloud) mode there is no
// "further cloud" to push to, so the route (and therefore the UI that calls it)
// must not exist there at all, not just be disabled.
if (!MULTI_TENANT) {
  app.use("/api/v1/sync", apiLimiter, tenantResolver, require("./routes/syncRoutes"));
}

// Print Agent (INTEGRATION.md). The staff screens use /api/v1/printing; the agent on the counter uses
// /api/v2/print-agent (path fixed in the agent). Its token names the company, so multi-tenant only.
// Own request budgets, so following print jobs never uses up the shared limit above.
const printingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const auth = String(req.headers.authorization || "");
    return auth.startsWith("Bearer ") ? `user:${auth.slice(-32)}` : `ip:${req.ip}`;
  },
  message: { success: false, status: 429, message: "Too many requests" },
});
app.use("/api/v1/printing", printingLimiter, tenantResolver, requireModule(["restaurant", "takeaway"]), requireTenantFlag("printAgentEnabled"), require("./routes/printingRoutes"));
if (MULTI_TENANT) {
  app.use("/api/v2/print-agent", require("./routes/printAgentRoutes"));
}

// -----------------------------
// Admin path guard — block any case-variant of /admin/* that isn't exactly /admin/login
// Without this, the SPA wildcard would serve index.html for /ADMIN/login and
// React Router (case-insensitive) would render the admin page anyway.
// -----------------------------
app.use((req, res, next) => {
  if (req.path.toLowerCase().startsWith('/admin') && req.path !== '/admin/login') {
    return res.status(404).end();
  }
  next();
});

// -----------------------------
// Static Frontend
// -----------------------------
const distPath = path.join(__dirname, "./dist");
const distIndexPath = path.join(distPath, "index.html");
const hasBuiltClient = fs.existsSync(distIndexPath);
const assetsPath = path.join(distPath, "assets") + path.sep;

if (hasBuiltClient) {
  app.use(
    express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".css")) {
          res.setHeader("Content-Type", "text/css");
        } else if (filePath.endsWith(".js") || filePath.endsWith(".jsx")) {
          res.setHeader("Content-Type", "application/javascript");
        } else if (filePath.endsWith(".svg")) {
          res.setHeader("Content-Type", "image/svg+xml");
        } else if (filePath.endsWith(".png")) {
          res.setHeader("Content-Type", "image/png");
        } else if (filePath.endsWith(".json")) {
          res.setHeader("Content-Type", "application/json");
        }
        // Everything under assets/ carries a hash of its content in its name, so a browser may keep it
        // for good. A new build is picked up through index.html, which is always checked.
        if (filePath.startsWith(assetsPath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    })
  );
  // A chunk from before the last deploy is gone: answer 404, not the app's HTML.
  app.use("/assets", (req, res) => res.status(404).end());

  app.get("*", (req, res, next) => {
    if (
      req.path.startsWith("/api") ||
      req.path.startsWith("/uploads") ||
      req.path.startsWith("/mobile-updates") ||
      req.path.startsWith("/offline-updates") ||
      req.path.startsWith("/ping")
    ) {
      return next();
    }
    res.sendFile(distIndexPath);
  });
} else {
  console.warn("Client build not found at server/dist. Serving API-only mode.");
  app.get("/", (req, res) => {
    res.status(200).json({
      status: 200,
      success: true,
      message: "API is running. Frontend build is not deployed.",
    });
  });
}

// -----------------------------
// Error Middleware
// -----------------------------
app.use(errorMiddleware);

module.exports = app;