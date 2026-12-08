// The restaurants one admin may switch between (admin/adminAccountModel.js). Every restaurant is checked
// again each time: it has to be active, and the linked user there has to be an active company admin.
const { getAdminAccountModel, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { ROLES, normalizeRole } = require("./roles");

const isCompanyAdmin = (user) => Boolean(user && user.active !== false && normalizeRole(user.role) === ROLES.SUPER_ADMIN);

async function findGroup(tenantId, userId) {
  return getAdminAccountModel().findOne({ active: true, accounts: { $elemMatch: { tenantId, userId } } }).lean();
}

// { tenant, conn, user } for one linked account, or null when it cannot be used now.
async function openAccount(account) {
  const tenant = await getTenantModel().findOne({ tenantId: account.tenantId, active: true }).lean();
  if (!tenant) return null;
  const conn = await getTenantDB(tenant);
  const user = await conn.model("Users").findById(account.userId);
  return isCompanyAdmin(user) ? { tenant, conn, user } : null;
}

const businessName = (tenant) => tenant.printConfig?.name?.trim() || tenant.branding?.businessName?.trim() || tenant.name;

module.exports = { isCompanyAdmin, findGroup, openAccount, businessName };
