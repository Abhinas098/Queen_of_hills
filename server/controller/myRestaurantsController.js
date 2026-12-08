const jwt = require("jsonwebtoken");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const handleToken = require("../utils/handleToken");
const { deriveEffectiveModules } = require("../middlewares/tenantResolver");
const { isCompanyAdmin, findGroup, openAccount, businessName } = require("../utils/linkedRestaurants");

const NOT_ASSIGNED = () => new ErrorHandler("This restaurant is not assigned to your account", 403);

const entry = (tenant, current) => ({
  tenantId: tenant.tenantId,
  name: businessName(tenant),
  city: tenant.printConfig?.city || "",
  logo: tenant.branding?.logo || null,
  current,
});

async function myGroup(req) {
  if (!req.tenant?.tenantId || !isCompanyAdmin(req.user)) return null;
  return findGroup(req.tenant.tenantId, req.user._id);
}

// Only names and ids go out: nothing from another restaurant's database is read for the list.
const listMyRestaurants = catchAsync(async (req, res) => {
  const group = await myGroup(req);
  let restaurants = [];
  if (group) {
    const opened = await Promise.all(group.accounts.map((account) => openAccount(account).catch(() => null)));
    restaurants = opened.filter(Boolean).map(({ tenant }) => entry(tenant, tenant.tenantId === req.tenant.tenantId));
    restaurants.sort((a, b) => a.name.localeCompare(b.name));
  }
  res.set("Cache-Control", "no-store");
  res.status(200).json({ success: true, status: 200, data: restaurants });
});

// Signs the same admin in to another of their restaurants. The new token belongs to that restaurant's
// own user account; the old one is retired.
const switchRestaurant = catchAsync(async (req, res, next) => {
  const target = String(req.body.tenantId || "").trim().toLowerCase();
  const group = await myGroup(req);
  const account = group?.accounts.find((item) => item.tenantId === target);
  if (!account || target === req.tenant.tenantId) return next(NOT_ASSIGNED());
  const opened = await openAccount(account);
  if (!opened) return next(NOT_ASSIGNED());

  const oldToken = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || req.cookies?.token;
  if (oldToken && jwt.decode(oldToken)) {
    await req.tenantDB.model("Blacklists").updateOne({ token: oldToken }, { $setOnInsert: { token: oldToken, createdAt: Date.now() } }, { upsert: true });
  }

  const tenant = { ...opened.tenant, modules: deriveEffectiveModules(opened.tenant) };
  console.log(`[restaurant switch] user ${req.user._id} ${req.tenant.tenantId} -> ${tenant.tenantId}`);
  return handleToken(opened.user, 200, `Switched to ${businessName(tenant)}`, req.body.isMobile, res, tenant.tenantId, tenant);
});

module.exports = { listMyRestaurants, switchRestaurant };
