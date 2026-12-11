const jwt = require("jsonwebtoken");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getSuperAdminModel, getTenantModel, getGroupModel, getGroupAdminModel, getPlatformSettingsModel } = require("../config/adminDb");
const { provisionClient, PLAN_MODULES } = require("./provisionClient");
const { invalidateTenantCache } = require("../middlewares/tenantResolver");
const { getTenantDB } = require("../config/tenantDb");
const User = require("../models/User");

// ─── Auth ─────────────────────────────────────────────────────────────────────

const login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(new ErrorHandler("Email and password are required", 400));
  }

  const SuperAdmin = getSuperAdminModel();
  const admin = await SuperAdmin.findOne({ email: email.toLowerCase().trim(), active: true }).select("+password");

  if (!admin || !(await admin.matchPassword(password))) {
    return next(new ErrorHandler("Invalid credentials", 401));
  }

  const token = jwt.sign(
    { id: admin._id, isSuperAdmin: true },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || "30d" }
  );

  res.status(200).json({
    success: true,
    status: 200,
    message: `Welcome, ${admin.name}`,
    token,
    data: {
      _id: admin._id,
      name: admin.name,
      email: admin.email,
      isSuperAdmin: true,
    },
  });
});

const getMe = catchAsync(async (req, res, next) => {
  const SuperAdmin = getSuperAdminModel();
  const admin = await SuperAdmin.findById(req.superAdmin.id);
  if (!admin || !admin.active) return next(new ErrorHandler("Not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Super admin profile",
    data: {
      _id: admin._id,
      name: admin.name,
      email: admin.email,
      isSuperAdmin: true,
      printConfig: null,
    },
  });
});

// ─── Companies (tenants) ──────────────────────────────────────────────────────

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// gstLookupConfig.apiSecret is a paid third-party API credential — never sent to the browser in
// full. Sentinel string (not blank) so the edit form can visibly show "a secret is set" without
// revealing it; updateCompany (below) recognizes this exact value and leaves the real secret
// untouched instead of overwriting it with the sentinel itself.
const GST_SECRET_MASK = "••••••••";
function maskGstSecret(company) {
  if (company?.gstLookupConfig?.apiSecret) {
    company.gstLookupConfig.apiSecret = GST_SECRET_MASK;
  }
  // einvoiceConfig now carries TWO independent credential sets (sandbox/production, 2026-09-07) —
  // each has its own password + clientSecret, masked independently so the Sandbox block being
  // resubmitted unchanged never touches Production's real secret and vice versa.
  ["sandbox", "production"].forEach((envKey) => {
    const env = company?.einvoiceConfig?.[envKey];
    if (env?.password) env.password = GST_SECRET_MASK;
    if (env?.clientSecret) env.clientSecret = GST_SECRET_MASK;
  });
  // bookingChannels[].apiKey (2026-09-20) — same convention as every other third-party credential
  // on this doc: masked on every GET, only overwritten by updateCompany when a genuinely new value
  // is submitted (see updateCompany's bookingChannels handling below).
  (company?.bookingChannels || []).forEach((c) => {
    if (c?.apiKey) c.apiKey = GST_SECRET_MASK;
  });
  if (company?.pinelabsConfig?.securityToken) {
    company.pinelabsConfig.securityToken = GST_SECRET_MASK;
  }
  // pinelabsTerminals[] (2026-11-19 multi-terminal) — each terminal has its own individual
  // securityToken, masked independently so editing/removing one terminal never touches another's.
  (company?.pinelabsTerminals || []).forEach((t) => {
    if (t?.securityToken) t.securityToken = GST_SECRET_MASK;
  });
  return company;
}

const listCompanies = catchAsync(async (req, res) => {
  const Tenant = getTenantModel();
  const { search = "", page = 1 } = req.query;
  const limit = Math.min(Number(req.query.limit) || 20, 100); // hard cap at 100

  const filter = search
    ? { $or: [{ name: { $regex: escapeRegex(search), $options: "i" } }, { tenantId: { $regex: escapeRegex(search), $options: "i" } }] }
    : {};

  const skip = (Number(page) - 1) * limit;
  const [companies, total] = await Promise.all([
    Tenant.find(filter).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).lean(),
    Tenant.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Companies fetched",
    data: companies.map(maskGstSecret),
    meta: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) },
  });
});

const getCompany = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const company = await Tenant.findOne({ tenantId: req.params.tenantId }).lean();
  if (!company) return next(new ErrorHandler("Company not found", 404));

  res.status(200).json({ success: true, status: 200, data: maskGstSecret(company) });
});

const createCompany = catchAsync(async (req, res, next) => {
  const {
    tenantId, name, domain, plan,
    contact, branding, printConfig, defaultUser, gstRegistered, vatRegistered, advanceGstAdjustEnabled, itemUomEnabled, restaurantInventoryEnabled, barInventoryEnabled, kitchenInventoryEnabled, puffInventoryEnabled, inventoryTransferEnabled, portionControlEnabled, restaurantInventoryLedgerEnabled, kitchenEnabled, whiteBillEnabled, additionalGuestNamesOnBillEnabled, ncEnabled, kotShortNameEnabled, eventEnabled, onAccountEnabled, hideHsnOnBillEnabled, wbtdclBillFormatEnabled, paymentQrEnabled, paymentUpiId, reviewQrEnabled, reviewQrLinkEnabled, reviewQrLink,
    staffDiscountEnabled, staffDiscountPercent, discountReasonMandatory, modifiedBillsReportEnabled, billRemarkPopupEnabled, discountReportEnabled, comboEnabled, printAgentEnabled, onlineOrdersEnabled, billDiscountEditEnabled, barItemsHiddenFromKdsEnabled, sectionBillEnabled, billCopyMarkEnabled, barSubCategoryEnabled, menuExcelImportEnabled, compactBillHeaderEnabled, allItemSalesReportEnabled, compactKotEnabled, compactKotDaySerialEnabled, botEnabled, qrOrderingEnabled, billVerifyEnabled, separateBarBillEnabled, plainBarBillEnabled, birthdayOfferEnabled, happyHourEnabled, happyHourGraceEnabled, happyHourGraceMinutes, happyHourRuleOrderTimeEnabled, happyHourRuleOpenTableEnabled, happyHourRuleBillTimeEnabled, modifiedKotReportEnabled, kotRemarkPopupEnabled, enforceCompanyMaster, cardUpiDetailsMandatory, paxMandatoryOnKotEnabled, copyKotEnabled, cancelKotPrintEnabled, dineInBarMenuEnabled, barDineInMenuEnabled, takeawayBarMenuEnabled, guestDeclarationEnabled, itemCodeEnabled, serviceChargeEnabled, serviceChargePercent, numberingConfig, gstLookupConfig, einvoiceConfig, groupId,
  } = req.body;

  if (!tenantId || !name || !plan || !defaultUser?.password) {
    return next(new ErrorHandler("tenantId, name, plan, and defaultUser.password are required", 400));
  }

  // Optional Group assignment at creation time — must reference an existing, active Group.
  // Same validation the Group-assignment path in updateCompany uses (see below), applied here
  // too so a brand-new company can be provisioned straight into a group in one step.
  let resolvedGroupId = null;
  if (groupId) {
    const Group = getGroupModel();
    const group = await Group.findOne({ groupId: String(groupId).toLowerCase().trim(), active: true });
    if (!group) return next(new ErrorHandler("Selected group not found or inactive", 400));
    resolvedGroupId = group.groupId;
  }

  const company = await provisionClient({
    tenantId: tenantId.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
    name,
    domain: domain || `${tenantId}.restrohub.tallyaddons.in`,
    plan,
    contact: contact || {},
    branding: branding || {},
    printConfig: printConfig || {},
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
    // Inverted polarity (2026-09-10) — defaults true unless explicitly set false, unlike every
    // other flag here (which default false unless explicitly set true). See tenantModel.js.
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
    cancelKotPrintEnabled: cancelKotPrintEnabled !== false,
    dineInBarMenuEnabled: dineInBarMenuEnabled === true,
    barDineInMenuEnabled: barDineInMenuEnabled === true,
    takeawayBarMenuEnabled: takeawayBarMenuEnabled === true,
    guestDeclarationEnabled: guestDeclarationEnabled !== false,
    itemCodeEnabled: itemCodeEnabled === true,
    serviceChargeEnabled: serviceChargeEnabled === true,
    serviceChargePercent: Math.min(100, Math.max(0, Number(serviceChargePercent) || 0)),
    ...(numberingConfig && {
      numberingConfig: {
        restaurantBillPrefix: String(numberingConfig.restaurantBillPrefix || "").trim() || "SO",
        hotelBillPrefix: String(numberingConfig.hotelBillPrefix || "").trim() || "HTL",
        otherServicesPrefix: String(numberingConfig.otherServicesPrefix || "").trim() || "SVC",
        bookingPrefix: String(numberingConfig.bookingPrefix || "").trim() || "BK",
        // Added 2026-07-31, brain.md §28.6
        banquetPrefix: String(numberingConfig.banquetPrefix || "").trim() || "BQT",
        fyFormat: numberingConfig.fyFormat === "short" ? "short" : numberingConfig.fyFormat === "none" ? "none" : "full",
        // Added 2026-08-01, brain.md §28.12
        separateBarBillSequence: numberingConfig.separateBarBillSequence === true,
        barBillPrefix: String(numberingConfig.barBillPrefix || "").trim() || "BAR",
      },
    }),
    ...(gstLookupConfig && { gstLookupConfig }),
    ...(einvoiceConfig && { einvoiceConfig }),
    groupId: resolvedGroupId,
    defaultUser,
  });

  res.status(201).json({
    success: true,
    status: 201,
    message: `Company "${name}" created successfully`,
    data: maskGstSecret(company?.toObject ? company.toObject() : company),
  });
});

const updateCompany = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const allowed = ["name", "domain", "plan", "contact", "branding", "printConfig", "billing", "gstRegistered", "vatRegistered", "advanceGstAdjustEnabled", "itemUomEnabled", "restaurantInventoryEnabled", "kitchenInventoryEnabled", "puffInventoryEnabled", "inventoryTransferEnabled", "portionControlEnabled", "restaurantInventoryLedgerEnabled", "dataBackupEnabled", "dataRestoreEnabled", "kitchenEnabled", "whiteBillEnabled", "additionalGuestNamesOnBillEnabled", "ncEnabled", "kotShortNameEnabled", "eventEnabled", "onAccountEnabled", "hideHsnOnBillEnabled", "wbtdclBillFormatEnabled", "paymentQrEnabled", "paymentUpiId", "reviewQrEnabled", "reviewQrImage", "reviewQrLinkEnabled", "reviewQrLink", "staffDiscountEnabled", "staffDiscountPercent", "discountReasonMandatory", "modifiedBillsReportEnabled", "billRemarkPopupEnabled", "discountReportEnabled", "comboEnabled", "printAgentEnabled", "onlineOrdersEnabled", "billDiscountEditEnabled", "barItemsHiddenFromKdsEnabled", "sectionBillEnabled", "billCopyMarkEnabled", "barSubCategoryEnabled", "menuExcelImportEnabled", "compactBillHeaderEnabled", "allItemSalesReportEnabled", "compactKotEnabled", "compactKotDaySerialEnabled", "botEnabled", "qrOrderingEnabled", "billVerifyEnabled", "separateBarBillEnabled", "plainBarBillEnabled", "birthdayOfferEnabled", "happyHourEnabled", "happyHourGraceEnabled", "happyHourGraceMinutes", "happyHourRuleOrderTimeEnabled", "happyHourRuleOpenTableEnabled", "happyHourRuleBillTimeEnabled", "modifiedKotReportEnabled", "kotRemarkPopupEnabled", "enforceCompanyMaster", "cardUpiDetailsMandatory", "paxMandatoryOnKotEnabled", "copyKotEnabled", "cancelKotPrintEnabled", "dineInBarMenuEnabled", "barDineInMenuEnabled", "takeawayBarMenuEnabled", "guestDeclarationEnabled", "rateOptionsEnabled", "hideNormalPriceWithRateOptionsEnabled", "itemCodeEnabled", "barModuleEnabled", "barInventoryEnabled", "serviceChargeEnabled", "serviceChargePercent", "lockPaymentDate", "whatsappReportEnabled", "emailReportEnabled", "whatsappBillEnabled", "emailInventoryReportEnabled", "numberingConfig", "gstLookupConfig", "einvoiceConfig", "groupId", "bookingChannels", "pinelabsTerminals"];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  // Group assignment — "" / null clears it (unlink from group, tenant data untouched, see
  // docs/FUTURE-PLAN-multi-property.md §8). A non-empty value must reference a real, active Group.
  if (Object.prototype.hasOwnProperty.call(updates, "groupId")) {
    if (!updates.groupId) {
      updates.groupId = null;
    } else {
      const Group = getGroupModel();
      const group = await Group.findOne({ groupId: String(updates.groupId).toLowerCase().trim(), active: true });
      if (!group) return next(new ErrorHandler("Selected group not found or inactive", 400));
      updates.groupId = group.groupId;
    }
  }

  // Blank prefixes would produce a bill number missing its prefix entirely (e.g. "/26-27/028")
  // — fall back to the original hardcoded defaults per field, same as a brand-new tenant gets.
  if (updates.numberingConfig) {
    const nc = updates.numberingConfig;
    updates.numberingConfig = {
      restaurantBillPrefix: String(nc.restaurantBillPrefix || "").trim() || "SO",
      hotelBillPrefix: String(nc.hotelBillPrefix || "").trim() || "HTL",
      otherServicesPrefix: String(nc.otherServicesPrefix || "").trim() || "SVC",
      bookingPrefix: String(nc.bookingPrefix || "").trim() || "BK",
      // Added 2026-07-31, brain.md §28.6 — same blank-falls-back-to-default treatment as the 4
      // prefixes above.
      banquetPrefix: String(nc.banquetPrefix || "").trim() || "BQT",
      fyFormat: nc.fyFormat === "short" ? "short" : nc.fyFormat === "none" ? "none" : "full",
      // Added 2026-08-01, brain.md §28.12
      separateBarBillSequence: nc.separateBarBillSequence === true,
      barBillPrefix: String(nc.barBillPrefix || "").trim() || "BAR",
    };
  }

  // gstLookupConfig.apiSecret is masked on every GET (see maskGstSecret below) — if the Super
  // Admin submits the edit form without touching that field, the mask sentinel would come back
  // here and silently overwrite the real secret with garbage. Keep the existing stored secret
  // whenever the incoming value is still the mask; only overwrite when a genuinely new value
  // was typed. apiKey is shown in full (less sensitive, useful to eyeball) so no masking there.
  if (updates.gstLookupConfig) {
    const glc = updates.gstLookupConfig;
    const existing = await Tenant.findOne({ tenantId: req.params.tenantId }).select("gstLookupConfig.apiSecret").lean();
    const incomingSecret = String(glc.apiSecret || "").trim();
    updates.gstLookupConfig = {
      enabled:  glc.enabled === true,
      provider: ["none", "surepass", "whitebooks"].includes(glc.provider) ? glc.provider : "none",
      apiKey:   String(glc.apiKey || "").trim(),
      apiSecret: incomingSecret === GST_SECRET_MASK ? (existing?.gstLookupConfig?.apiSecret || "") : incomingSecret,
      whitelistedIpNote: String(glc.whitelistedIpNote || "").trim(),
    };
  }

  // einvoiceConfig now carries TWO independent credential sets (sandbox/production, 2026-09-07),
  // each with its own masked password + clientSecret — mask-preserving treatment applied
  // per-field, per-environment, so resubmitting Sandbox unchanged never clobbers Production's
  // real secret (and switching Environment never has to re-enter the other set at all).
  if (updates.einvoiceConfig) {
    const eic = updates.einvoiceConfig;
    const existing = await Tenant.findOne({ tenantId: req.params.tenantId })
      .select("einvoiceConfig.sandbox.password einvoiceConfig.sandbox.clientSecret einvoiceConfig.production.password einvoiceConfig.production.clientSecret")
      .lean();
    const mergeEnv = (incoming, existingEnv) => {
      const e = incoming || {};
      const incomingPassword = String(e.password || "").trim();
      const incomingClientSecret = String(e.clientSecret || "").trim();
      return {
        gstin: String(e.gstin || "").trim().toUpperCase(),
        username: String(e.username || "").trim(),
        password: incomingPassword === GST_SECRET_MASK ? (existingEnv?.password || "") : incomingPassword,
        clientId: String(e.clientId || "").trim(),
        clientSecret: incomingClientSecret === GST_SECRET_MASK ? (existingEnv?.clientSecret || "") : incomingClientSecret,
        email: String(e.email || "").trim().toLowerCase(),
        ipAddress: String(e.ipAddress || "").trim(),
      };
    };
    updates.einvoiceConfig = {
      enabled: eic.enabled === true,
      environment: eic.environment === "production" ? "production" : "sandbox",
      provider: ["none", "whitebooks"].includes(eic.provider) ? eic.provider : "none",
      sandbox: mergeEnv(eic.sandbox, existing?.einvoiceConfig?.sandbox),
      production: mergeEnv(eic.production, existing?.einvoiceConfig?.production),
      banquetSacCode: String(eic.banquetSacCode || "").trim(),
      openItemHsnCode: String(eic.openItemHsnCode || "").trim(),
    };
  }

  // bookingChannels[].apiKey is masked on every GET (maskGstSecret above) — same mask-preserving
  // treatment as gstLookupConfig.apiSecret/einvoiceConfig's passwords: if the Super Admin resubmits
  // an entry without touching its apiKey, the mask sentinel would otherwise overwrite the real key.
  // Matched by `channel` (not array index) since entries can be added/removed/reordered.
  if (updates.bookingChannels) {
    const existing = await Tenant.findOne({ tenantId: req.params.tenantId }).select("bookingChannels").lean();
    const existingByChannel = new Map((existing?.bookingChannels || []).map((c) => [c.channel, c]));
    updates.bookingChannels = (updates.bookingChannels || [])
      .filter((c) => ["wbtdcl", "staah"].includes(c?.channel))
      .map((c) => {
        const incomingKey = String(c.apiKey || "").trim();
        const prior = existingByChannel.get(c.channel);
        return {
          channel: c.channel,
          enabled: c.enabled === true,
          propertyId: String(c.propertyId || "").trim(),
          baseUrl: String(c.baseUrl || "").trim(),
          apiKey: incomingKey === GST_SECRET_MASK ? (prior?.apiKey || "") : incomingKey,
        };
      });
  }

  // pinelabsTerminals[] (2026-11-19 multi-terminal) — each terminal has its own individual
  // securityToken, masked on every GET. Matched by _id (string) so editing/removing/reordering
  // terminals never clobbers another terminal's real token with the mask sentinel. A terminal
  // submitted without an _id (newly added in the dialog) just keeps whatever token was typed.
  if (updates.pinelabsTerminals) {
    const existing = await Tenant.findOne({ tenantId: req.params.tenantId }).select("pinelabsTerminals").lean();
    const existingById = new Map((existing?.pinelabsTerminals || []).map((t) => [String(t._id), t]));
    updates.pinelabsTerminals = (updates.pinelabsTerminals || []).map((t) => {
      const incomingToken = String(t.securityToken || "").trim();
      const prior = t._id ? existingById.get(String(t._id)) : null;
      const entry = {
        name:          String(t.name || "").trim(),
        enabled:       t.enabled === true,
        environment:   ["uat", "production"].includes(t.environment) ? t.environment : "uat",
        merchantId:    String(t.merchantId || "").trim(),
        securityToken: incomingToken === GST_SECRET_MASK || incomingToken === "" ? (prior?.securityToken || "") : incomingToken,
        storeId:       String(t.storeId || "").trim(),
        clientId:      String(t.clientId || "").trim(),
      };
      // Keep the existing _id when editing a known terminal so masking/merge keeps matching it on
      // the next save; a genuinely new terminal gets Mongoose's auto-generated _id.
      if (t._id) entry._id = t._id;
      return entry;
    });
  }

  // Re-derive modules when plan changes
  if (updates.plan) {
    updates.modules = PLAN_MODULES[updates.plan] || PLAN_MODULES.restaurant;
  }

  // Sync the top-level `active` boolean with billing.status so the company list chip stays correct
  if (updates.billing?.status !== undefined) {
    updates.active = updates.billing.status === 'active';
  }

  const company = await Tenant.findOneAndUpdate(
    { tenantId: req.params.tenantId },
    { $set: updates },
    { new: true, runValidators: true }
  ).lean();

  if (!company) return next(new ErrorHandler("Company not found", 404));

  // Flush cached tenant so next request reads fresh printConfig from DB
  invalidateTenantCache(company.tenantId);
  invalidateTenantCache(company.domain);

  res.status(200).json({ success: true, status: 200, message: "Company updated", data: maskGstSecret(company) });
});

const updateCredentials = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const { email, phone, name, password } = req.body;

  if (!email && !phone) return next(new ErrorHandler("Email or phone is required", 400));

  const tenant = await Tenant.findOne({ tenantId: req.params.tenantId });
  if (!tenant) return next(new ErrorHandler("Company not found", 404));

  const tenantConn = await getTenantDB(tenant);

  let UserModel;
  try {
    UserModel = tenantConn.model("Users");
  } catch {
    UserModel = tenantConn.model("Users", User.schema);
  }

  // Find by the currently stored defaultUser credentials. These can drift out of sync with the
  // tenant DB (e.g. the admin changed their own email/password from inside the app itself, which
  // never mirrors back here) — so if the stored email/phone don't match anyone, fall back to
  // looking up by role instead of failing outright.
  const oldEmail = tenant.defaultUser?.email;
  const oldPhone = tenant.defaultUser?.phone;
  const orFilter = [];
  if (oldEmail) orFilter.push({ email: oldEmail });
  if (oldPhone) orFilter.push({ phone: oldPhone });

  let adminUser = orFilter.length > 0
    ? await UserModel.findOne({ $or: orFilter }).select("+password")
    : null;

  if (!adminUser) {
    adminUser = await UserModel.findOne({ role: { $in: ["super-admin", "super admin", "admin"] } })
      .sort({ createdAt: 1 })
      .select("+password");
  }

  if (!adminUser) return next(new ErrorHandler("Admin user not found in tenant database", 404));

  if (name)     adminUser.name  = name.trim();
  if (email)    adminUser.email = email.toLowerCase().trim();
  if (phone)    adminUser.phone = phone.trim();
  if (password) adminUser.password = password; // pre-save hook hashes it

  await adminUser.save();

  // Mirror updated fields back to the tenant record so the super admin list stays current
  const credUpdate = {
    "defaultUser.email": adminUser.email || "",
    "defaultUser.name":  adminUser.name  || "",
    "defaultUser.phone": adminUser.phone || "",
  };
  if (password) credUpdate["defaultUser.password"] = password; // keep plaintext in sync for display

  await Tenant.findOneAndUpdate({ tenantId: req.params.tenantId }, { $set: credUpdate });

  invalidateTenantCache(tenant.tenantId);
  invalidateTenantCache(tenant.domain);

  res.status(200).json({ success: true, status: 200, message: "Login credentials updated" });
});

// ─── Document Numbering — "Set Next Number" (2026-07-31, brain.md §28.5) ──────────────────
// One-time manual override so a client migrating from another system can continue their own
// running number (e.g. their old system already issued up to #150 for this year) instead of
// ServeOps restarting at 001. Deliberately NOT a persistent tenant field — see brain.md §28.5
// for why a one-time write-and-forget action was chosen over a saved config value.
//
// docType -> BillSequence _id prefix. MUST exactly match the prefix each generator uses, or this
// action would silently write to a counter document nothing ever reads:
//   restaurantBill    -> posController.getNextBillNo            ("bill_{fy}")
//   hotelBill         -> hotelBillingController.nextHotelBillNo ("htl_{fy}")
//   otherServicesBill -> hotelBillingController.settleWalkInBill ("htlsvc_{fy}")
//   booking           -> hotelMasterController.nextBookingNo    ("bkg_{fy}")
//   banquet           -> banquetController.getNextReservationId ("bq_{fy}")
//   banquetBill       -> banquetController.nextBanquetBillNo    ("bqbill_{fy}")
//   barBill           -> posController.getNextBillNo (?isBar=true branch) ("barbill_{fy}")
const NUMBERING_DOC_TYPES = {
  restaurantBill:    { seqPrefix: "bill",    label: "Restaurant Bill" },
  hotelBill:         { seqPrefix: "htl",     label: "Hotel Bill" },
  otherServicesBill: { seqPrefix: "htlsvc",  label: "Other Services Bill" },
  booking:           { seqPrefix: "bkg",     label: "Booking No." },
  banquet:           { seqPrefix: "bq",      label: "Banquet Reservation" },
  // Added 2026-09-09 — the actual banquet INVOICE number (assigned once at bill time), distinct
  // from "banquet" above which is the reservation/quotation ID counter (assigned at creation).
  banquetBill:       { seqPrefix: "bqbill",  label: "Banquet Bill" },
  // Added 2026-08-01, brain.md §28.12 — only meaningful for a tenant with
  // numberingConfig.separateBarBillSequence on, but harmless to always list here (the preview
  // endpoint just shows "next up: #1" for a tenant that's never used it, same as any other
  // never-yet-used counter).
  barBill:           { seqPrefix: "barbill", label: "Bar Bill" },
};

function currentFyStart() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  return month >= 4 ? year : year - 1;
}

// GET /companies/:tenantId/numbering/next — the number that WOULD be assigned to the next
// document of each type if no override happens, so Super Admin isn't guessing blind before
// setting an override.
const getNextNumberPreview = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: req.params.tenantId });
  if (!tenant) return next(new ErrorHandler("Company not found", 404));

  const tenantConn = await getTenantDB(tenant);
  const BillSequenceModel = tenantConn.model("BillSequence");
  const fySuffix = String(currentFyStart()).slice(-2);
  // fyFormat "none" draws from the timeless bare counter id (utils/documentNumbering.js).
  const docIdFor = (prefix) => (tenant.numberingConfig?.fyFormat === "none" ? prefix : `${prefix}_${fySuffix}`);

  const docIds = Object.values(NUMBERING_DOC_TYPES).map((t) => docIdFor(t.seqPrefix));
  const docs = await BillSequenceModel.find({ _id: { $in: docIds } }).lean();
  const seqById = Object.fromEntries(docs.map((d) => [d._id, d.seq]));

  const preview = {};
  for (const [docType, { seqPrefix }] of Object.entries(NUMBERING_DOC_TYPES)) {
    preview[docType] = (seqById[docIdFor(seqPrefix)] || 0) + 1;
  }

  res.status(200).json({ success: true, status: 200, data: preview });
});

// PATCH /companies/:tenantId/numbering/set-next — one-time override, applies to the CURRENT
// financial year's counter only (matches every generator, which is always FY-scoped).
const setNextNumber = catchAsync(async (req, res, next) => {
  const { docType, nextNumber } = req.body;
  const docTypeInfo = NUMBERING_DOC_TYPES[docType];
  if (!docTypeInfo) return next(new ErrorHandler("Unknown document type", 400));

  const n = Number(nextNumber);
  if (!Number.isFinite(n) || n < 1) return next(new ErrorHandler("Next number must be a positive whole number", 400));

  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: req.params.tenantId });
  if (!tenant) return next(new ErrorHandler("Company not found", 404));

  const tenantConn = await getTenantDB(tenant);
  const BillSequenceModel = tenantConn.model("BillSequence");
  const docId =
    tenant.numberingConfig?.fyFormat === "none"
      ? docTypeInfo.seqPrefix
      : `${docTypeInfo.seqPrefix}_${String(currentFyStart()).slice(-2)}`;

  // $inc adds 1 on the NEXT read (findOneAndUpdate with $inc in the generator), so store (n - 1)
  // now — a direct $set, not $inc, since this is an absolute override, not a running increment.
  await BillSequenceModel.findOneAndUpdate(
    { _id: docId },
    { $set: { seq: n - 1 } },
    { upsert: true }
  );

  res.status(200).json({
    success: true,
    status: 200,
    message: `Next ${docTypeInfo.label} number set to ${n}`,
    data: { docType, nextNumber: n },
  });
});

const deleteCompany = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const company = await Tenant.findOneAndDelete({ tenantId: req.params.tenantId });
  if (!company) return next(new ErrorHandler("Company not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: `Company "${company.name}" deleted`,
  });
});

const toggleCompanyStatus = catchAsync(async (req, res, next) => {
  const Tenant = getTenantModel();
  const company = await Tenant.findOne({ tenantId: req.params.tenantId });
  if (!company) return next(new ErrorHandler("Company not found", 404));

  company.active = !company.active;
  await company.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: `Company ${company.active ? "activated" : "deactivated"}`,
    data: { tenantId: company.tenantId, active: company.active },
  });
});

const uploadCompanyLogo = catchAsync(async (req, res, next) => {
  if (!req.file) return next(new ErrorHandler("No file uploaded", 400));

  const Tenant = getTenantModel();
  const logoUrl = `/uploads/logos/${req.file.filename}`;

  const company = await Tenant.findOneAndUpdate(
    { tenantId: req.params.tenantId },
    { $set: { "branding.logo": logoUrl } },
    { new: true }
  ).lean();

  if (!company) return next(new ErrorHandler("Company not found", 404));

  invalidateTenantCache(company.tenantId);
  invalidateTenantCache(company.domain);

  res.status(200).json({ success: true, status: 200, message: "Logo updated", logoUrl });
});

// Review QR image upload (2026-09-02) — mirrors uploadCompanyLogo exactly, just a different
// stored field (reviewQrImage, not branding.logo).
const uploadCompanyReviewQr = catchAsync(async (req, res, next) => {
  if (!req.file) return next(new ErrorHandler("No file uploaded", 400));

  const Tenant = getTenantModel();
  const reviewQrImage = `/uploads/review-qr/${req.file.filename}`;

  const company = await Tenant.findOneAndUpdate(
    { tenantId: req.params.tenantId },
    { $set: { reviewQrImage } },
    { new: true }
  ).lean();

  if (!company) return next(new ErrorHandler("Company not found", 404));

  invalidateTenantCache(company.tenantId);
  invalidateTenantCache(company.domain);

  res.status(200).json({ success: true, status: 200, message: "Review QR updated", reviewQrImage });
});

// ─── Groups (multi-property) ───────────────────────────────────────────────────
// See docs/FUTURE-PLAN-multi-property.md — Super Admin manages Group metadata and Group Admin
// credentials here. Nothing in this section ever touches a tenant's own database; it only reads
// and writes adminDB.Group / adminDB.GroupAdmin, plus the single Tenant.groupId link field.

const listGroups = catchAsync(async (req, res) => {
  const Group = getGroupModel();
  const Tenant = getTenantModel();

  const groups = await Group.find().sort({ createdAt: -1 }).lean();

  // Property count per group — cheap aggregate against adminDB only, no tenant DB connections opened.
  const counts = await Tenant.aggregate([
    { $match: { groupId: { $ne: null } } },
    { $group: { _id: "$groupId", count: { $sum: 1 } } },
  ]);
  const countByGroupId = Object.fromEntries(counts.map((c) => [c._id, c.count]));

  const GroupAdmin = getGroupAdminModel();
  const admins = await GroupAdmin.find().select("groupId email name active").lean();
  const adminByGroupId = Object.fromEntries(admins.map((a) => [a.groupId, a]));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Groups fetched",
    data: groups.map((g) => ({
      ...g,
      propertyCount: countByGroupId[g.groupId] || 0,
      groupAdmin: adminByGroupId[g.groupId] || null,
    })),
  });
});

const createGroup = catchAsync(async (req, res, next) => {
  const { groupId, groupName, ownerContact } = req.body;

  if (!groupId || !groupName) {
    return next(new ErrorHandler("groupId and groupName are required", 400));
  }

  const Group = getGroupModel();
  const normalizedGroupId = String(groupId).toLowerCase().replace(/[^a-z0-9-]/g, "-");

  const existing = await Group.findOne({ groupId: normalizedGroupId });
  if (existing) return next(new ErrorHandler(`Group already exists: "${normalizedGroupId}"`, 409));

  const group = await Group.create({
    groupId: normalizedGroupId,
    groupName,
    ownerContact: ownerContact || {},
  });

  res.status(201).json({ success: true, status: 201, message: `Group "${groupName}" created`, data: group });
});

const getGroup = catchAsync(async (req, res, next) => {
  const Group = getGroupModel();
  const Tenant = getTenantModel();
  const GroupAdmin = getGroupAdminModel();

  const group = await Group.findOne({ groupId: req.params.groupId }).lean();
  if (!group) return next(new ErrorHandler("Group not found", 404));

  const [properties, groupAdmin] = await Promise.all([
    Tenant.find({ groupId: group.groupId }).select("tenantId name domain plan active printConfig.city").lean(),
    GroupAdmin.findOne({ groupId: group.groupId }).select("name email active").lean(),
  ]);

  res.status(200).json({ success: true, status: 200, data: { ...group, properties, groupAdmin } });
});

const updateGroup = catchAsync(async (req, res, next) => {
  const Group = getGroupModel();
  const allowed = ["groupName", "ownerContact", "active"];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  const group = await Group.findOneAndUpdate(
    { groupId: req.params.groupId },
    { $set: updates },
    { new: true, runValidators: true }
  ).lean();

  if (!group) return next(new ErrorHandler("Group not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Group updated", data: group });
});

const deleteGroup = catchAsync(async (req, res, next) => {
  const Group = getGroupModel();
  const Tenant = getTenantModel();
  const GroupAdmin = getGroupAdminModel();

  const group = await Group.findOneAndDelete({ groupId: req.params.groupId });
  if (!group) return next(new ErrorHandler("Group not found", 404));

  // Unlink every tenant that was in this group — their own data, logins, and operation are
  // completely untouched, they just stop belonging to a group. Never a cascading tenant delete.
  await Tenant.updateMany({ groupId: group.groupId }, { $set: { groupId: null } });
  // The login credentials for this group's dashboard are meaningless without the group — remove them.
  await GroupAdmin.deleteMany({ groupId: group.groupId });

  res.status(200).json({
    success: true,
    status: 200,
    message: `Group "${group.groupName}" deleted — its properties were unlinked, not removed`,
  });
});

// Create or update the single Group Admin login for a group (upsert-by-groupId). The schema
// technically allows more than one GroupAdmin per groupId (see groupAdminModel.js) for future
// flexibility, but this endpoint only ever manages one — matching the current requirement of a
// single group-owner login per group.
const setGroupAdminCredentials = catchAsync(async (req, res, next) => {
  const { name, email, password } = req.body;

  if (!email) return next(new ErrorHandler("email is required", 400));

  const Group = getGroupModel();
  const group = await Group.findOne({ groupId: req.params.groupId });
  if (!group) return next(new ErrorHandler("Group not found", 404));

  const GroupAdmin = getGroupAdminModel();
  let admin = await GroupAdmin.findOne({ groupId: group.groupId });

  if (admin) {
    // Password optional on update — same "leave blank to keep current" convention as the
    // tenant-login updateCredentials endpoint above.
    admin.name = name?.trim() || admin.name;
    admin.email = email.toLowerCase().trim();
    if (password) admin.password = password; // pre-save hook hashes it
    await admin.save();
  } else {
    if (!password) return next(new ErrorHandler("password is required to create a new login", 400));
    admin = await GroupAdmin.create({
      name: name?.trim() || group.groupName,
      email: email.toLowerCase().trim(),
      password,
      groupId: group.groupId,
    });
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Group Admin login saved",
    data: { name: admin.name, email: admin.email, groupId: admin.groupId, active: admin.active },
  });
});

// ─── Platform Settings (support contact widget, 2026-11-13) ────────────────────
// ONE document covering every company — see platformSettingsModel.js. Upserted into existence on
// first GET/PATCH rather than requiring a migration/seed step.

const getPlatformSettings = catchAsync(async (req, res) => {
  const PlatformSettings = getPlatformSettingsModel();
  const settings = await PlatformSettings.findOneAndUpdate(
    { _id: "global" },
    { $setOnInsert: { _id: "global" } },
    { new: true, upsert: true }
  ).lean();

  res.status(200).json({ success: true, status: 200, data: settings });
});

const updatePlatformSettings = catchAsync(async (req, res, next) => {
  const { supportContact } = req.body;
  if (!supportContact || typeof supportContact !== "object") {
    return next(new ErrorHandler("supportContact is required", 400));
  }

  const PlatformSettings = getPlatformSettingsModel();
  const settings = await PlatformSettings.findOneAndUpdate(
    { _id: "global" },
    {
      $set: {
        "supportContact.enabled": supportContact.enabled === true,
        "supportContact.phone": String(supportContact.phone || "").trim(),
        "supportContact.email": String(supportContact.email || "").trim(),
        "supportContact.whatsapp": String(supportContact.whatsapp || "").trim().replace(/[^0-9]/g, ""),
      },
    },
    { new: true, upsert: true }
  ).lean();

  res.status(200).json({ success: true, status: 200, message: "Platform settings updated", data: settings });
});

module.exports = {
  login, getMe, listCompanies, getCompany, createCompany, updateCompany, updateCredentials, uploadCompanyLogo, uploadCompanyReviewQr, toggleCompanyStatus, deleteCompany,
  getNextNumberPreview, setNextNumber,
  listGroups, createGroup, getGroup, updateGroup, deleteGroup, setGroupAdminCredentials,
  getPlatformSettings, updatePlatformSettings,
};
