// const app = require("./app");
// const http = require("http");

// const PORT = process.env.PORT || 5000;
// const HOST = "0.0.0.0";

// const server = http.createServer(app);

// (async () => {
//   server.listen(PORT, HOST, () => {
//     console.log(`Server Running on http://${HOST}:${PORT}`);
//   });
// })();


require("dotenv").config();
const app = require("./app");
const http = require("http");
const connectDB = require("./config/db");
const { ensureDefaultUser } = require("./utils/defaultUser");

const PORT = process.env.PORT || 5000;
const HOST = "0.0.0.0";
const MULTI_TENANT = process.env.MULTI_TENANT === "true";

const server = http.createServer(app);

function startBackgroundJobs() {
  // Booking Channel Sync (WBTDCL etc.) — sweeps every tenant with an enabled channel, regardless
  // of MULTI_TENANT mode; it no-ops entirely when no tenant has one configured.
  require("./utils/bookingChannelSync").startScheduler();

  // WhatsApp auto-send cron — runs every minute, fires for tenants whose autoSendTime matches IST now.
  require("./jobs/whatsappCron").startWhatsappCron();
  // Birthday and anniversary greetings, for properties with that feature turned on.
  require("./jobs/specialGreetingCron").startSpecialGreetingCron();
  // In-app notification sweep: new KOTs, low-stock reorder alerts and upcoming table bookings.
  // Reads existing collections only; writes solely to the tenant's notification collections.
  require("./jobs/notificationCron").startNotificationCron();
}

// PM2 restart / stop: finish the requests in hand, then close the database. Open live-update
// streams never end by themselves, so the exit is forced after a few seconds.
let stopping = false;
function shutdown(signal, code = 0) {
  if (stopping) return;
  stopping = true;
  console.log(`[server] ${signal}: shutting down`);
  setTimeout(() => process.exit(code), 5000).unref();
  server.close(async () => {
    await require("mongoose").disconnect().catch(() => {});
    process.exit(code);
  });
  server.closeIdleConnections();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
// A forgotten .catch() is logged and the server keeps serving. A thrown error nothing caught leaves
// the process in an unknown state, so it restarts.
process.on("unhandledRejection", (reason) => console.error("[server] Unhandled rejection:", reason));
process.on("uncaughtException", (err) => {
  console.error("[server] Uncaught exception:", err);
  shutdown("uncaughtException", 1);
});

async function startServer() {
  try {
    const { connectAdminDB } = require("./config/adminDb");
    const { ensureSuperAdmin } = require("./admin/seedSuperAdmin");

    // Admin DB is always needed — powers the super admin panel regardless of tenant mode
    await connectAdminDB();
    ensureSuperAdmin().catch((err) => console.error("[SuperAdmin] Seed failed:", err));

    await connectDB();
    if (!MULTI_TENANT) {
      ensureDefaultUser().catch((err) => console.error("Default user seed failed:", err));
      require("./utils/cloudSync").startScheduler();
    }

    // BACKGROUND_JOBS=false: for a second server on the same database, so that reports, greetings
    // and channel polls are not sent twice.
    if (process.env.BACKGROUND_JOBS === "false") console.log("[jobs] Background jobs are off (BACKGROUND_JOBS=false)");
    else startBackgroundJobs();

    server.listen(PORT, HOST, () => {
      console.log(`Server Running on http://${HOST}:${PORT}`);
      // One-line status of the online-order extras, so a missing setting is obvious in the logs.
      const { isPushConfigured } = require("./utils/pushNotifier");
      const { MAIN_DOMAIN_URL } = require("./utils/publicUrl");
      console.log(`[push] ${isPushConfigured() ? "Firebase ready" : "FCM_PROJECT_ID / FCM_CLIENT_EMAIL / FCM_PRIVATE_KEY not set: push notifications are off"}`);
      console.log(`[online-orders] Dyno link address: ${process.env.PUBLIC_API_URL || (process.env.NODE_ENV === "production" ? MAIN_DOMAIN_URL : "this server (development)")}`);
    });

  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
}

startServer();
