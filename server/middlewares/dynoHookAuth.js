// Dyno sends no headers or tokens of its own, so the property and the install are both identified
// by the Cloud Webhook URL: /api/v1/dyno/<tenantId>/<secret>. Every refusal looks the same.
const { resolveTenantByIdentifier } = require("./tenantResolver");
const { getTenantDB } = require("../config/tenantDb");
const { runWithTenantDB } = require("../utils/tenantContext");
const AggregatorConnection = require("../models/AggregatorConnection");
const { hashSecret } = require("../integrations/dyno/dynoSecret");
const { dynoLog } = require("../integrations/dyno/dynoLog");

const SEEN_EVERY = 15 * 1000;

const refuse = (res) => res.status(404).json({ status: 404, message: "Not found" });

module.exports = async function dynoHookAuth(req, res, next) {
  try {
    const { tenantKey, secret } = req.params;
    // Tenant IDs have no fixed format; it is only ever used as an exact-match string.
    if (!tenantKey || tenantKey.length > 100 || !/^[A-Za-z0-9_-]{40,100}$/.test(secret || "")) return refuse(res);

    const tenant = await resolveTenantByIdentifier(tenantKey);
    if (!tenant?.active || tenant.onlineOrdersEnabled !== true || !tenant.modules?.includes("restaurant")) return refuse(res);

    const db = await getTenantDB(tenant);
    return runWithTenantDB(db, async () => {
      try {
        const connection = await AggregatorConnection.findOne({ secretHash: hashSecret(secret), active: true });
        if (!connection) {
          dynoLog("warn", "hook-refused", { tenant: tenant.tenantId, reason: "unknown or inactive secret" });
          return refuse(res);
        }
        if (!connection.lastSeenAt || Date.now() - connection.lastSeenAt > SEEN_EVERY) {
          await AggregatorConnection.updateOne({ _id: connection._id }, { $set: { lastSeenAt: new Date() } });
        }
        req.tenant = tenant;
        req.tenantDB = db;
        req.dynoConnection = connection;
        return next();
      } catch (err) {
        dynoLog("error", "hook-auth-failed", { tenant: tenant.tenantId, reason: err.message });
        return res.status(503).json({ status: 503, message: "Temporarily unavailable" });
      }
    });
  } catch (err) {
    dynoLog("error", "hook-auth-failed", { reason: err.message });
    return res.status(503).json({ status: 503, message: "Temporarily unavailable" });
  }
};
