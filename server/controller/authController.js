const User = require("../models/User");

const BlackList = require("../models/BlackList");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const handleToken = require("../utils/handleToken");
const { getUserAccessSummary } = require("../utils/accessControl");
const { getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { deriveEffectiveModules } = require("../middlewares/tenantResolver");
const { DEFAULT_GUEST_DECLARATION_TEXT, DEFAULT_RESERVATION_TERMS_TEXT } = require("../utils/printConfigDefaults");
const { getTerminals } = require("../integrations/pinlabs/pinlabsService");

function isEmail(input) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(input);
}

const signIn = catchAsync(async (req, res, next) => {
  const { contactValue, password, isMobile } = req.body;

  let user;
  let finalContactValue = (contactValue || "").trim();
  if (!finalContactValue) {
    return next(new ErrorHandler("Contact value is required", 400));
  }
  if (isMobile && !isEmail(finalContactValue)) {
    if (finalContactValue.startsWith("+91")) {
      finalContactValue = finalContactValue.slice(3);
    }
  }

  const query = isEmail(finalContactValue)
    ? { email: (finalContactValue = finalContactValue.toLowerCase()), active: true }
    : { phone: finalContactValue, active: true };

  // 1. Check the explicitly resolved tenant DB (from X-Tenant-ID header / subdomain)
  if (req.tenantDB) {
    user = await req.tenantDB.model("Users").findOne(query);
  }

  // 2. Search all active tenant DBs so req.tenant is always set in the JWT.
  //    This runs before the default-DB check so company users are found in their
  //    own tenant DB even when no X-Tenant-ID header was sent (e.g. localhost).
  //    This is the very first request of a login (no JWT/X-Tenant-ID/subdomain yet), so
  //    tenantResolver's own identifier-based merge never ran — these tenant docs are raw.
  //    Apply the same virtual-module merge here or the login response's modules[] silently
  //    misses restaurant-inventory/portion-control/restaurant-inventory-ledger until the
  //    client's follow-up /auth/me call corrects it (fixed 2026-09-01, see brain.md).
  if (!user) {
    const tenants = await getTenantModel().find({ active: true }).lean();
    // Query every tenant DB concurrently instead of one-at-a-time — a sequential loop
    // means a cold connection (post-restart, or idled out past maxIdleTimeMS) on any
    // tenant ahead of the matching one in the list adds its connect+syncIndexes time to
    // every subsequent login, and enough of those in a row exceeds nginx's
    // proxy_read_timeout, producing an intermittent 504 on login (fixed 2026-11-14).
    const results = await Promise.all(
      tenants.map(async (tenant) => {
        try {
          const conn = await getTenantDB(tenant);
          const found = await conn.model("Users").findOne(query);
          return found ? { tenant, conn, user: found } : null;
        } catch (err) {
          console.error(`[signIn] Tenant lookup failed for ${tenant.dbName}:`, err.message);
          return null;
        }
      })
    );
    const match = results.find((r) => r);
    if (match) {
      user = match.user;
      req.tenantDB = match.conn;
      req.tenant = { ...match.tenant, modules: deriveEffectiveModules(match.tenant) };
    }
  }

  // 3. Fallback: search default DB (legacy single-tenant users with no tenant DB)
  if (!user) {
    user = await User.findOne(query);
  }

  if (!user) {
    return next(new ErrorHandler("Invalid email/phone or password", 401));
  }

  if (!(await user.matchPassword(password))) {
    return next(new ErrorHandler("Invalid email/phone or password", 401));
  }

  const tenantId = req.tenant?.tenantId || null;
  const message = `Logged in as ${user.name}`;
  await handleToken(user, 200, message, isMobile, res, tenantId, req.tenant || null);
});

const signOut = catchAsync(async (req, res, next) => {
  const BlackListModel = req.tenantDB ? req.tenantDB.model("Blacklists") : BlackList;
  const already = await BlackListModel.findOne({ token: req.user.token });

  if (!already) {
    await BlackListModel.create({ token: req.user.token, createdAt: Date.now() });
  }

  res.clearCookie("token");
  res
    .status(200)
    .json({ success: true, status: 200, message: "Signed out successfully" });
});

const getMe = catchAsync(async (req, res, next) => {
  // Last-resort: if tenantResolver + isAuth both failed to set req.tenant
  // (old JWT with tenantId:null, or subdomain not matching any tenant),
  // search all active tenant DBs by the user's email or phone.
  // _id cannot be used here because each DB generates its own ObjectIds.
  let resolvedUserId = req.user._id;
  if (!req.tenant) {
    try {
      const email = req.user?.email ? req.user.email.toLowerCase() : null;
      const phone = req.user?.phone || null;
      if (email || phone) {
        const query = email ? { email } : { phone };
        const tenants = await getTenantModel().find({ active: true }).lean();
        for (const tenant of tenants) {
          const conn = await getTenantDB(tenant);
          const found = await conn.model("Users").findOne(query).select("_id").lean();
          if (found) {
            req.tenant   = { ...tenant, modules: deriveEffectiveModules(tenant) };
            req.tenantDB = conn;
            // The user's _id differs between default DB and tenant DB — use the tenant DB _id
            resolvedUserId = found._id;
            break;
          }
        }
      }
    } catch (_) {}
  }

  const UserModel = req.tenantDB ? req.tenantDB.model("Users") : User;
  const user = await UserModel.findById(resolvedUserId).select(
    "-password -__v -updatedAt -token -passwordChangedHistory"
  );

  if (!user) return next(new ErrorHandler("User not found", 404));

  const [todayVisits, overallVisits] = [0, 0];
  const [todayDSRs, overallDSRs] = [0, 0];
  const accessControl = await getUserAccessSummary(user.role);

  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    message: "User found successfully",
    success: true,
    status: 200,
    data: {
      ...user.toObject(),
      accessControl,
      tenantId: req.tenant?.tenantId || null,
      printConfig: (() => {
        const stored = req.tenant?.printConfig ?? null;
        if (!req.tenant) return stored;
        // For tenant users, always derive name from company record so receipts
        // show the actual business name regardless of what is stored in printConfig.
        // branding.businessName takes priority (custom trade name), then tenant.name.
        return {
          logo:    req.tenant.branding?.logo || null,
          // Priority: explicit "Business Name on Bills" > branding.businessName > company system name
          name:    (stored?.name?.trim() || req.tenant.branding?.businessName?.trim() || req.tenant.name?.trim() || ''),
          address: stored?.address?.trim() || req.tenant.contact?.address?.trim() || '',
          city:    stored?.city?.trim() || '',
          pin:     stored?.pin?.trim() || '',
          tel:     stored?.tel?.trim() || req.tenant.contact?.phone?.trim() || '',
          gstin:   stored?.gstin?.trim() || '',
          fssai:   stored?.fssai?.trim() || '',
          tagline: stored?.tagline?.trim() || '',
          stateName: stored?.stateName?.trim() || '',
          stateCode: stored?.stateCode?.trim() || '',
          email:   stored?.email?.trim() || '',
          headerAlignment: stored?.headerAlignment || 'center',
          guestDeclarationEnabled: req.tenant?.guestDeclarationEnabled ?? true,
          guestDeclarationText: stored?.guestDeclarationText?.trim() || DEFAULT_GUEST_DECLARATION_TEXT,
          reservationTermsEnabled: stored?.reservationTermsEnabled ?? true,
          reservationTermsText: stored?.reservationTermsText?.trim() || DEFAULT_RESERVATION_TERMS_TEXT,
          gstRegistered: req.tenant?.gstRegistered ?? false,
          vatRegistered: req.tenant?.vatRegistered ?? false,
          whiteBillEnabled: req.tenant?.whiteBillEnabled ?? false,
          eventEnabled: req.tenant?.eventEnabled ?? false,
          onAccountEnabled: req.tenant?.onAccountEnabled ?? false,
          additionalGuestNamesOnBillEnabled: req.tenant?.additionalGuestNamesOnBillEnabled ?? false,
          ncEnabled: req.tenant?.ncEnabled ?? false,
          kotShortNameEnabled: req.tenant?.kotShortNameEnabled ?? false,
          hideHsnOnBillEnabled: req.tenant?.hideHsnOnBillEnabled ?? false,
          wbtdclBillFormatEnabled: req.tenant?.wbtdclBillFormatEnabled ?? false,
          lockPaymentDate: req.tenant?.lockPaymentDate ?? false,
          paymentQrEnabled: req.tenant?.paymentQrEnabled ?? false,
          paymentUpiId: req.tenant?.paymentUpiId?.trim() || '',
          reviewQrEnabled: req.tenant?.reviewQrEnabled ?? false,
          reviewQrImage: req.tenant?.reviewQrImage?.trim() || '',
          reviewQrLinkEnabled: req.tenant?.reviewQrLinkEnabled ?? false,
          reviewQrLink: req.tenant?.reviewQrLink?.trim() || '',
          dashboardBannerImage: stored?.dashboardBannerImage?.trim() || '',
          dashboardBannerPosition: stored?.dashboardBannerPosition?.trim() || '50% 50%',
          staffDiscountEnabled: req.tenant?.staffDiscountEnabled ?? false,
          staffDiscountPercent: req.tenant?.staffDiscountPercent ?? 0,
          modifiedBillsReportEnabled: req.tenant?.modifiedBillsReportEnabled ?? false,
          billRemarkPopupEnabled: req.tenant?.billRemarkPopupEnabled ?? false,
          discountReportEnabled: req.tenant?.discountReportEnabled ?? false,
          happyHourEnabled: req.tenant?.happyHourEnabled ?? false,
          happyHourRuleOrderTimeEnabled: req.tenant?.happyHourRuleOrderTimeEnabled ?? true,
          happyHourRuleOpenTableEnabled: req.tenant?.happyHourRuleOpenTableEnabled ?? true,
          happyHourRuleBillTimeEnabled: req.tenant?.happyHourRuleBillTimeEnabled ?? true,
          modifiedKotReportEnabled: req.tenant?.modifiedKotReportEnabled ?? false,
          kotRemarkPopupEnabled: req.tenant?.kotRemarkPopupEnabled ?? false,
          discountReasonMandatory: req.tenant?.discountReasonMandatory ?? false,
          enforceCompanyMaster: req.tenant?.enforceCompanyMaster ?? false,
          cardUpiDetailsMandatory: req.tenant?.cardUpiDetailsMandatory ?? false,
          paxMandatoryOnKotEnabled: req.tenant?.paxMandatoryOnKotEnabled ?? false,
          // Defaults to true, not false — Service Charge already existed unconditionally on
          // every restaurant bill before this flag existed, and req.tenant is read via .lean()
          // (tenantResolver.js), so pre-existing tenant docs lack this field entirely and must
          // not lose the feature.
          serviceChargeEnabled: req.tenant?.serviceChargeEnabled ?? true,
          serviceChargePercent: req.tenant?.serviceChargePercent ?? 0,
          // Defaults to true, not false, unlike the other toggles above — Copy KOT already
          // existed unconditionally before this flag, and req.tenant is read via .lean()
          // (server/middlewares/tenantResolver.js), so pre-existing tenant docs literally lack
          // this field and would otherwise silently lose the feature the moment this shipped.
          copyKotEnabled: req.tenant?.copyKotEnabled ?? true,
          cancelKotPrintEnabled: req.tenant?.cancelKotPrintEnabled ?? true,
          dineInBarMenuEnabled: req.tenant?.dineInBarMenuEnabled ?? false,
          // Defaults to true, not false — Bar has always shown Dining items unconditionally
          // before this flag existed, and req.tenant is read via .lean() (tenantResolver.js),
          // so pre-existing tenant docs lack this field entirely and must not lose the feature.
          barDineInMenuEnabled: req.tenant?.barDineInMenuEnabled ?? true,
          takeawayBarMenuEnabled: req.tenant?.takeawayBarMenuEnabled ?? false,
          rateOptionsEnabled: req.tenant?.rateOptionsEnabled ?? false,
          comboEnabled: req.tenant?.comboEnabled ?? false,
          printAgentEnabled: req.tenant?.printAgentEnabled ?? false,
          onlineOrdersEnabled: req.tenant?.onlineOrdersEnabled ?? false,
          billDiscountEditEnabled: req.tenant?.billDiscountEditEnabled ?? false,
          barItemsHiddenFromKdsEnabled: req.tenant?.barItemsHiddenFromKdsEnabled ?? false,
          sectionBillEnabled: req.tenant?.sectionBillEnabled ?? false,
          billCopyMarkEnabled: req.tenant?.billCopyMarkEnabled ?? false,
          barSubCategoryEnabled: req.tenant?.barSubCategoryEnabled ?? false,
          menuExcelImportEnabled: req.tenant?.menuExcelImportEnabled ?? false,
          compactBillHeaderEnabled: req.tenant?.compactBillHeaderEnabled ?? false,
          allItemSalesReportEnabled: req.tenant?.allItemSalesReportEnabled ?? false,
          compactKotEnabled: req.tenant?.compactKotEnabled ?? false,
          compactKotDaySerialEnabled: req.tenant?.compactKotDaySerialEnabled ?? false,
          botEnabled: req.tenant?.botEnabled ?? false,
          qrOrderingEnabled: req.tenant?.qrOrderingEnabled ?? false,
          billVerifyEnabled: req.tenant?.billVerifyEnabled ?? false,
          separateBarBillEnabled: req.tenant?.separateBarBillEnabled ?? false,
          plainBarBillEnabled: req.tenant?.plainBarBillEnabled ?? false,
          birthdayOfferEnabled: req.tenant?.birthdayOfferEnabled ?? false,
          hideNormalPriceWithRateOptionsEnabled: req.tenant?.hideNormalPriceWithRateOptionsEnabled ?? false,
          itemCodeEnabled: req.tenant?.itemCodeEnabled ?? false,
          // Item UOM (2026-08-19) — needed client-side so Menu.jsx/RestaurantTablesPOSModule.jsx
          // can gate the UOM admin fields/order-time picker for a non-sweet-shop tenant too
          // (brain.md §91). Defaults false, same opt-in pattern as every toggle above.
          itemUomEnabled: req.tenant?.itemUomEnabled ?? false,
          // Needed client-side only for banquet (BanquetMakeBillDialog.jsx's buildBanquetInvoiceNo,
          // brain.md §28.6) — every other document number is generated server-side and the client
          // never needs to know its own prefix/fyFormat. Defaults match Tenant schema defaults.
          banquetPrefix: String(req.tenant?.numberingConfig?.banquetPrefix || '').trim() || 'BQT',
          fyFormat: req.tenant?.numberingConfig?.fyFormat === 'short' ? 'short' : req.tenant?.numberingConfig?.fyFormat === 'none' ? 'none' : 'full',
          // Room Service Dine/Bar bill-sequence toggle (2026-08-10) — needed client-side to decide
          // whether to even show the manual Dine/Bar choice at room-service billing time (a
          // physical Dine-in/Bar table already derives this from RestaurantTable.isBar; room
          // service has no table, so staff pick manually — but only worth showing at all when the
          // tenant has this feature turned on, same as every other tenant-gated UI element).
          separateBarBillSequence: req.tenant?.numberingConfig?.separateBarBillSequence ?? false,
          // GST E-Invoice (2026-08-23) — client only ever needs to know whether the "Generate
          // E-Invoice" button should render at all. NEVER send the rest of einvoiceConfig here —
          // clientId/clientSecret/password are paid third-party credentials and must stay
          // server-side only (same rule as gstLookupConfig's secrets, masked even in Super Admin).
          einvoiceEnabled: req.tenant?.einvoiceConfig?.enabled ?? false,
          // Multi-terminal (2026-11-19) — true if the tenant has at least one usable Pine Labs
          // terminal (new array, legacy single-config, or global .env fallback — see getTerminals).
          pinelabsEnabled: getTerminals(req.tenant).length > 0,
          whatsappReportEnabled: req.tenant?.whatsappReportEnabled ?? false,
          emailReportEnabled:    req.tenant?.emailReportEnabled    ?? false,
          whatsappBillEnabled:   req.tenant?.whatsappBillEnabled   ?? false,
          printLogoEnabled: stored?.printLogoEnabled ?? false,
          logoSize: stored?.logoSize || "medium",
          a4LogoEnabled: stored?.a4LogoEnabled ?? false,
          a4LogoPosition: stored?.a4LogoPosition || 'left',
        };
      })(),
      modules: req.tenant?.modules ?? null,
      offlineMode: process.env.MULTI_TENANT !== "true",
    },
    visits: {
      todayVisits,
      overallVisits,
    },
    dsrs: {
      todayDSRs,
      overallDSRs,
    },
  });
});

module.exports = {
  signIn,
  signOut,
  getMe,
};
