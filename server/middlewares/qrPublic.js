const { resolveTenantByIdentifier } = require("./tenantResolver");
const { getTenantDB } = require("../config/tenantDb");
const { runWithTenantDB } = require("../utils/tenantContext");

const refuse = (res, status, message) => res.status(status).json({ success: false, status, message });
const GONE = "This table link is not working. Please ask our staff.";

// The customer has no login. The address names the restaurant and carries the table link's secret;
// both are checked here, and everything after runs against that restaurant's database only.
module.exports = async function qrPublic(req, res, next) {
  const { tenantKey, token } = req.params;
  // A table's page shows who is sitting there now, so no phone or proxy may keep an earlier answer.
  res.set("Cache-Control", "no-store");
  if (!/^[a-z0-9._-]{1,80}$/i.test(tenantKey) || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return refuse(res, 404, GONE);
  try {
    const tenant = await resolveTenantByIdentifier(String(tenantKey).toLowerCase());
    if (!tenant || !tenant.active || tenant.qrOrderingEnabled !== true || !(tenant.modules || []).includes("restaurant")) {
      return refuse(res, 404, GONE);
    }
    req.tenant = tenant;
    req.tenantDB = await getTenantDB(tenant);
  } catch (error) {
    console.error("[qr] restaurant could not be reached:", error.message);
    return refuse(res, 503, "We cannot take orders right now. Please ask our staff.");
  }

  runWithTenantDB(req.tenantDB, async () => {
    try {
      const TableLink = require("../models/TableLink");
      const RestaurantTable = require("../models/RestaurantTable");
      const link = await TableLink.findOne({ token, active: true }).lean();
      const table = link && (await RestaurantTable.findById(link.table));
      if (!table || table.isActive === false) return refuse(res, 404, GONE);
      req.tableLink = link;
      req.table = table;
      return next();
    } catch (error) {
      return next(error);
    }
  });
};

module.exports.GONE = GONE;
