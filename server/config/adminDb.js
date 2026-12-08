const mongoose = require("mongoose");
const tenantSchema = require("../admin/tenantModel");
const superAdminSchema = require("../admin/superAdminModel");
const groupSchema = require("../admin/groupModel");
const groupAdminSchema = require("../admin/groupAdminModel");
const channelSyncCursorSchema = require("../admin/channelSyncCursorModel");
const platformSettingsSchema = require("../admin/platformSettingsModel");
const printPairCodeSchema = require("../admin/printPairCodeModel");
const adminAccountSchema = require("../admin/adminAccountModel");

let adminConn = null;
let TenantModel = null;
let SuperAdminModel = null;
let GroupModel = null;
let GroupAdminModel = null;
let ChannelSyncCursorModel = null;
let PlatformSettingsModel = null;
let PrintPairCodeModel = null;

async function connectAdminDB() {
  if (adminConn) return adminConn;

  const baseUri = process.env.MONGO_BASE_URI;
  const adminDbName = process.env.ADMIN_DB_NAME || "serveops_admin";

  if (!baseUri) {
    throw new Error("MONGO_BASE_URI is not set in .env");
  }

  adminConn = await mongoose
    .createConnection(`${baseUri}/${adminDbName}`, {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      // VPS Mongo (restro_admin user) needs these as connection options, not embedded in
      // MONGO_BASE_URI — the URI is kept path/query-free so it can be concatenated with any
      // db name (see tenantDb.js's getTenantDB, which does the same concatenation per tenant).
      ...(process.env.MONGO_AUTH_SOURCE && { authSource: process.env.MONGO_AUTH_SOURCE }),
      ...(process.env.MONGO_REPLICA_SET && { replicaSet: process.env.MONGO_REPLICA_SET }),
    })
    .asPromise();
  TenantModel = adminConn.model("Tenant", tenantSchema);
  SuperAdminModel = adminConn.model("SuperAdmin", superAdminSchema);
  GroupModel = adminConn.model("Group", groupSchema);
  GroupAdminModel = adminConn.model("GroupAdmin", groupAdminSchema);
  ChannelSyncCursorModel = adminConn.model("ChannelSyncCursor", channelSyncCursorSchema);
  PlatformSettingsModel = adminConn.model("PlatformSettings", platformSettingsSchema);
  PrintPairCodeModel = adminConn.model("PrintPairCode", printPairCodeSchema);

  console.log(`[AdminDB] Connected: ${adminDbName}`);
  return adminConn;
}

function getAdminDB() {
  if (!adminConn) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return adminConn;
}

function getTenantModel() {
  if (!TenantModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return TenantModel;
}

function getSuperAdminModel() {
  if (!SuperAdminModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return SuperAdminModel;
}

function getGroupModel() {
  if (!GroupModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return GroupModel;
}

function getGroupAdminModel() {
  if (!GroupAdminModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return GroupAdminModel;
}

function getChannelSyncCursorModel() {
  if (!ChannelSyncCursorModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return ChannelSyncCursorModel;
}

function getPlatformSettingsModel() {
  if (!PlatformSettingsModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return PlatformSettingsModel;
}

function getAdminAccountModel() {
  if (!adminConn) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return adminConn.models.AdminAccounts || adminConn.model("AdminAccounts", adminAccountSchema);
}

function getPrintPairCodeModel() {
  if (!PrintPairCodeModel) throw new Error("Admin DB not ready. Call connectAdminDB() first.");
  return PrintPairCodeModel;
}

module.exports = { getAdminAccountModel, getPrintPairCodeModel, connectAdminDB, getAdminDB, getTenantModel, getSuperAdminModel, getGroupModel, getGroupAdminModel, getChannelSyncCursorModel, getPlatformSettingsModel };
