/**
 * Provision a new client (tenant) for ServeOps.
 *
 * Usage:
 *   node server/admin/provisionClient.js chaichun
 *   node server/admin/provisionClient.js sunrise
 *
 * Reads client config from: server/admin/clients/<name>.json
 * This script:
 *   1. Reads the JSON config from clients/<name>.json
 *   2. Inserts a record into serveops_admin.tenants
 *   3. Opens a connection to the new tenant database
 *   4. Seeds the default admin user into that database
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const path    = require("path");
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { ensureTenantDefaultUser } = require("./seedTenantData");
const { createTenantDatabase } = require("./provisionerApi");

// Trims/normalizes one einvoiceConfig.sandbox or .production credential set — same shape as
// tenantModel.js's einvoiceCredentialFields(), used by both provisioning here and Edit Company
// (superAdminController.js) so a hand-written client JSON config and the live admin UI agree.
function sanitizeEinvoiceEnv(env) {
  const e = env || {};
  return {
    gstin: String(e.gstin || "").trim().toUpperCase(),
    username: String(e.username || "").trim(),
    password: String(e.password || "").trim(),
    clientId: String(e.clientId || "").trim(),
    clientSecret: String(e.clientSecret || "").trim(),
    email: String(e.email || "").trim().toLowerCase(),
    ipAddress: String(e.ipAddress || "").trim(),
  };
}

// ─── Plan → Modules mapping ──────────────────────────────────────────────────
const PLAN_MODULES = {
  full:                  ["hotel", "restaurant", "takeaway", "banquet", "pos", "staff", "reports"],
  restaurant:            ["restaurant", "pos", "staff", "reports"],
  takeaway:              ["takeaway", "pos", "reports"],
  "hotel-restaurant":         ["hotel", "restaurant", "pos", "staff", "reports"],
  "hotel-restaurant-banquet": ["hotel", "restaurant", "banquet", "pos", "staff", "reports"],
  "hotel-banquet":            ["hotel", "restaurant", "banquet", "pos", "staff", "reports"],
  "restaurant-takeaway":      ["restaurant", "takeaway", "pos", "staff", "reports"],
  "sweet-shop":               ["sweet-shop", "takeaway", "pos", "reports"],
  "bar-shop":                 ["bar-shop", "takeaway", "pos", "reports"],
  "restaurant-bar-shop":      ["restaurant", "bar-shop", "takeaway", "pos", "staff", "reports"],
};

async function provisionClient(config) {
  const { tenantId, name, domain, plan, contact, branding, printConfig, defaultUser, gstRegistered, vatRegistered, advanceGstAdjustEnabled, itemUomEnabled, restaurantInventoryEnabled, barInventoryEnabled, kitchenInventoryEnabled, puffInventoryEnabled, inventoryTransferEnabled, portionControlEnabled, restaurantInventoryLedgerEnabled, kitchenEnabled, whiteBillEnabled, additionalGuestNamesOnBillEnabled, ncEnabled, kotShortNameEnabled, eventEnabled, onAccountEnabled, hideHsnOnBillEnabled, wbtdclBillFormatEnabled, paymentQrEnabled, paymentUpiId, reviewQrEnabled, reviewQrLinkEnabled, reviewQrLink, staffDiscountEnabled, staffDiscountPercent, discountReasonMandatory, modifiedBillsReportEnabled, billRemarkPopupEnabled, discountReportEnabled, comboEnabled, printAgentEnabled, onlineOrdersEnabled, billDiscountEditEnabled, barItemsHiddenFromKdsEnabled, sectionBillEnabled, billCopyMarkEnabled, barSubCategoryEnabled, menuExcelImportEnabled, compactBillHeaderEnabled, allItemSalesReportEnabled, compactKotEnabled, compactKotDaySerialEnabled, botEnabled, qrOrderingEnabled, billVerifyEnabled, separateBarBillEnabled, plainBarBillEnabled, birthdayOfferEnabled, happyHourEnabled, happyHourGraceEnabled, happyHourGraceMinutes, happyHourRuleOrderTimeEnabled, happyHourRuleOpenTableEnabled, happyHourRuleBillTimeEnabled, modifiedKotReportEnabled, kotRemarkPopupEnabled, enforceCompanyMaster, cardUpiDetailsMandatory, paxMandatoryOnKotEnabled, copyKotEnabled, dineInBarMenuEnabled, barDineInMenuEnabled, takeawayBarMenuEnabled, guestDeclarationEnabled, itemCodeEnabled, serviceChargeEnabled, serviceChargePercent, numberingConfig, gstLookupConfig, einvoiceConfig, groupId } = config;

  // A deployment that shares its Mongo host with another one needs its own prefix, or the same
  // tenant ID on both would open the same database.
  const dbName  = `${process.env.TENANT_DB_PREFIX || "serveops_"}${tenantId.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
  const modules = PLAN_MODULES[plan] || PLAN_MODULES.restaurant;

  await connectAdminDB();
  const Tenant = getTenantModel();

  const existing = await Tenant.findOne({ $or: [{ tenantId }, { domain }] });
  if (existing) {
    throw new Error(`Tenant already exists: tenantId="${existing.tenantId}", domain="${existing.domain}"`);
  }

  // Step 1 — create the tenant database on the VPS Mongo host via the provisioning API. This
  // app's own Mongo user does not have create-DB rights there (see
  // project_db_migration_atlas_to_vps memory), so the DB must exist before we can write to it.
  // Nothing has been written to the admin DB yet, so a failure here needs no rollback.
  await createTenantDatabase(dbName);
  console.log(`[Provision] ✓ Tenant database "${dbName}" created via provisioner API`);

  // Step 2 — admin DB operations (Tenant record + seeded user). If either of these fails now,
  // the tenant database from Step 1 is already provisioned on the VPS and will be left ORPHANED
  // (no rollback/delete endpoint exists on the provisioner API) — logged clearly below so it can
  // be cleaned up manually.
  let tenant;
  try {
    tenant = await Tenant.create({
    tenantId,
    name,
    domain,
    dbName,
    plan,
    modules,
    contact,
    branding,
    printConfig,
    gstRegistered: gstRegistered === true,
    vatRegistered: vatRegistered === true,
    advanceGstAdjustEnabled: advanceGstAdjustEnabled === true,
    itemUomEnabled: itemUomEnabled === true,
    restaurantInventoryEnabled: restaurantInventoryEnabled === true,
    barInventoryEnabled: barInventoryEnabled === true,
    kitchenInventoryEnabled: kitchenInventoryEnabled === true,
    puffInventoryEnabled: puffInventoryEnabled === true,
    inventoryTransferEnabled: inventoryTransferEnabled === true,
    portionControlEnabled: portionControlEnabled === true,
    restaurantInventoryLedgerEnabled: restaurantInventoryLedgerEnabled === true,
    // Inverted polarity (2026-09-10) — defaults true unless explicitly set false. See
    // tenantModel.js's kitchenEnabled comment.
    kitchenEnabled: kitchenEnabled !== false,
    whiteBillEnabled: whiteBillEnabled === true,
    eventEnabled: eventEnabled === true,
    onAccountEnabled: onAccountEnabled === true,
    additionalGuestNamesOnBillEnabled: additionalGuestNamesOnBillEnabled === true,
    ncEnabled: ncEnabled === true,
    kotShortNameEnabled: kotShortNameEnabled === true,
    hideHsnOnBillEnabled: hideHsnOnBillEnabled === true,
    wbtdclBillFormatEnabled: wbtdclBillFormatEnabled === true,
    paymentQrEnabled: paymentQrEnabled === true,
    paymentUpiId: String(paymentUpiId || "").trim(),
    reviewQrEnabled: reviewQrEnabled === true,
    reviewQrLinkEnabled: reviewQrLinkEnabled === true,
    reviewQrLink: String(reviewQrLink || "").trim(),
    staffDiscountEnabled: staffDiscountEnabled === true,
    staffDiscountPercent: Math.min(100, Math.max(0, Number(staffDiscountPercent) || 0)),
    modifiedBillsReportEnabled: modifiedBillsReportEnabled === true,
    billRemarkPopupEnabled: billRemarkPopupEnabled === true,
    discountReportEnabled: discountReportEnabled === true,
    comboEnabled: comboEnabled === true,
    printAgentEnabled: printAgentEnabled === true,
    onlineOrdersEnabled: onlineOrdersEnabled === true,
    billDiscountEditEnabled: billDiscountEditEnabled === true,
    barItemsHiddenFromKdsEnabled: barItemsHiddenFromKdsEnabled === true,
    sectionBillEnabled: sectionBillEnabled === true,
    billCopyMarkEnabled: billCopyMarkEnabled === true,
    barSubCategoryEnabled: barSubCategoryEnabled === true,
    menuExcelImportEnabled: menuExcelImportEnabled === true,
    compactBillHeaderEnabled: compactBillHeaderEnabled === true,
    allItemSalesReportEnabled: allItemSalesReportEnabled === true,
    compactKotEnabled: compactKotEnabled === true,
    compactKotDaySerialEnabled: compactKotDaySerialEnabled === true,
    botEnabled: botEnabled === true,
    qrOrderingEnabled: qrOrderingEnabled === true,
    billVerifyEnabled: billVerifyEnabled === true,
    separateBarBillEnabled: separateBarBillEnabled === true,
    plainBarBillEnabled: plainBarBillEnabled === true,
    birthdayOfferEnabled: birthdayOfferEnabled === true,
    happyHourEnabled: happyHourEnabled === true,
    happyHourGraceEnabled: happyHourGraceEnabled === true,
    happyHourRuleOrderTimeEnabled: happyHourRuleOrderTimeEnabled !== false,
    happyHourRuleOpenTableEnabled: happyHourRuleOpenTableEnabled !== false,
    happyHourRuleBillTimeEnabled: happyHourRuleBillTimeEnabled !== false,
    happyHourGraceMinutes: Math.min(30, Math.max(1, Math.round(Number(happyHourGraceMinutes) || 10))),
    modifiedKotReportEnabled: modifiedKotReportEnabled === true,
    kotRemarkPopupEnabled: kotRemarkPopupEnabled === true,
    discountReasonMandatory: discountReasonMandatory === true,
    enforceCompanyMaster: enforceCompanyMaster === true,
    cardUpiDetailsMandatory: cardUpiDetailsMandatory === true,
    paxMandatoryOnKotEnabled: paxMandatoryOnKotEnabled === true,
    copyKotEnabled: copyKotEnabled === true,
    dineInBarMenuEnabled: dineInBarMenuEnabled === true,
    barDineInMenuEnabled: barDineInMenuEnabled === true,
    takeawayBarMenuEnabled: takeawayBarMenuEnabled === true,
    guestDeclarationEnabled: guestDeclarationEnabled !== false,
    itemCodeEnabled: itemCodeEnabled === true,
    serviceChargeEnabled: serviceChargeEnabled === true,
    serviceChargePercent: Math.min(100, Math.max(0, Number(serviceChargePercent) || 0)),
    ...(numberingConfig && { numberingConfig }),
    ...(gstLookupConfig && {
      gstLookupConfig: {
        enabled:  gstLookupConfig.enabled === true,
        provider: ["none", "surepass", "whitebooks"].includes(gstLookupConfig.provider) ? gstLookupConfig.provider : "none",
        apiKey:    String(gstLookupConfig.apiKey    || "").trim(),
        apiSecret: String(gstLookupConfig.apiSecret || "").trim(),
        whitelistedIpNote: String(gstLookupConfig.whitelistedIpNote || "").trim(),
      },
    }),
    ...(einvoiceConfig && {
      // sandbox/production are two fully independent credential sets (2026-09-07) — see
      // tenantModel.js's einvoiceConfig comment for why. sanitizeEinvoiceEnv() below applies the
      // same per-field trimming to whichever of the two sub-objects the caller sent.
      einvoiceConfig: {
        enabled: einvoiceConfig.enabled === true,
        environment: einvoiceConfig.environment === "production" ? "production" : "sandbox",
        provider: ["none", "whitebooks"].includes(einvoiceConfig.provider) ? einvoiceConfig.provider : "none",
        sandbox: sanitizeEinvoiceEnv(einvoiceConfig.sandbox),
        production: sanitizeEinvoiceEnv(einvoiceConfig.production),
        banquetSacCode: String(einvoiceConfig.banquetSacCode || "").trim(),
      },
    }),
    groupId: groupId || null,
    defaultUser,
    active: true,
    });
  } catch (err) {
    console.error(`[Provision] ✗ Failed to create Tenant record — tenant database "${dbName}" was already provisioned on the VPS and is now ORPHANED (no admin record points to it). Manual cleanup needed on the VPS Mongo host.`, err.message);
    throw err;
  }

  console.log(`\n[Provision] ✓ Tenant record created`);
  console.log(`[Provision]   tenantId : ${tenantId}`);
  console.log(`[Provision]   database : ${dbName}`);

  // Seeding the admin user lives in the tenant's own database — a separate connection from the
  // Tenant record above, so it can't share a transaction with it. If this fails, roll back the
  // Tenant record instead of leaving a "ghost" company with no login (see
  // .claude/session-notes/2026-07-21-provisioning-atomicity-fix.md for the incident this fixes).
  // NOTE: the tenant database itself (Step 1, via the provisioner API) is NOT rolled back here —
  // there is no delete endpoint on that API — so it remains an orphaned-but-harmless empty DB.
  try {
    const tenantConn = await getTenantDB(tenant);
    await ensureTenantDefaultUser(tenantConn, defaultUser);
  } catch (err) {
    await Tenant.findByIdAndDelete(tenant._id);
    console.error(`[Provision] ✗ Failed to seed admin user — rolled back Tenant record for "${tenantId}". Tenant database "${dbName}" remains provisioned on the VPS (ORPHANED) — manual cleanup needed.`, err.message);
    throw err;
  }

  console.log(`\n[Provision] ─────────────────────────────`);
  console.log(`[Provision]  Client "${name}" is LIVE`);
  console.log(`[Provision]  URL      : https://${domain}`);
  console.log(`[Provision]  Database : ${dbName}`);
  console.log(`[Provision]  Plan     : ${plan}`);
  console.log(`[Provision]  Modules  : ${modules.join(", ")}`);
  console.log(`[Provision]  Login    : ${defaultUser.email || defaultUser.phone}`);
  console.log(`[Provision] ─────────────────────────────\n`);

  return tenant;
}

// Companies are now provisioned through the super admin web panel.
// See: server/admin/superAdminController.js → createCompany()

module.exports = { provisionClient, PLAN_MODULES };
