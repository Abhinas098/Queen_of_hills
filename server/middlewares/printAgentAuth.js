// The Print Agent has no user login: `Authorization: Agent <token>` names its company and counter.
// A 401 makes the agent erase its token (INTEGRATION.md), so it is sent only for a token that is truly
// dead. A suspended company, a switched-off feature or a database problem must not disconnect anyone.
const { resolveTenantByIdentifier } = require("./tenantResolver");
const { getTenantDB } = require("../config/tenantDb");
const { runWithTenantDB } = require("../utils/tenantContext");
const PrintCounter = require("../models/PrintCounter");
const { sha256, tenantIdOfToken } = require("../utils/printAgent");

const SEEN_EVERY = 5 * 1000;

const notConnected = (res) => res.status(401).json({ message: "This device is not connected" });

module.exports = async function printAgentAuth(req, res, next) {
  try {
    const header = String(req.headers.authorization || "");
    const token = header.startsWith("Agent ") ? header.slice(6).trim() : "";
    const tenantId = tenantIdOfToken(token);
    if (!tenantId) return notConnected(res);

    const tenant = await resolveTenantByIdentifier(tenantId);
    if (!tenant?.active || tenant.printAgentEnabled !== true) {
      return res.status(403).json({ message: "Printing is not enabled for this company" });
    }

    const db = await getTenantDB(tenant);
    return runWithTenantDB(db, async () => {
      try {
        const counter = await PrintCounter.findOne({ active: true, tokenHash: sha256(token) }).lean();
        if (!counter) {
          console.warn(`[print-agent] 401 on ${req.method} ${req.path}: no counter has this token (removed, or connected again)`);
          return notConnected(res);
        }
        if (!counter.lastSeenAt || Date.now() - new Date(counter.lastSeenAt).getTime() > SEEN_EVERY) {
          await PrintCounter.updateOne({ _id: counter._id }, { $set: { lastSeenAt: new Date() } }, { timestamps: false });
        }
        req.tenant = tenant;
        req.tenantDB = db;
        req.printCounter = counter;
        return next();
      } catch (err) {
        console.error("[print-agent] auth failed:", err.message);
        return res.status(503).json({ message: "Temporarily unavailable" });
      }
    });
  } catch (err) {
    console.error("[print-agent] auth failed:", err.message);
    return res.status(503).json({ message: "Temporarily unavailable" });
  }
};
