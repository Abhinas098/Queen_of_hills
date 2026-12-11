const jwt = require("jsonwebtoken");
const { DEFAULT_GUEST_DECLARATION_TEXT, DEFAULT_RESERVATION_TERMS_TEXT } = require("./printConfigDefaults");

const handleToken = async (user, statusCode, message, isMobile, res, tenantId = null, tenant = null) => {
  const token = jwt.sign({ id: user._id, tenantId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "Lax",
    expires: new Date(
      Date.now() + process.env.COOKIE_EXPIRE * 60 * 60 * 1000
    ),
  };

  user.token = token;
  await user.save();

  // Build printConfig from tenant record so the client can render receipt headers
  // immediately after login without needing a separate /auth/me call.
  const printConfig = tenant ? (() => {
    const stored = tenant.printConfig || {};
    return {
      logo:    tenant.branding?.logo || null,
      // Priority: explicit "Business Name on Bills" > branding.businessName > company system name
      name:    (stored.name?.trim() || tenant.branding?.businessName?.trim() || tenant.name?.trim() || ''),
      address: (stored.address || tenant.contact?.address || '').trim(),
      city:    (stored.city || '').trim(),
      pin:     (stored.pin || '').trim(),
      tel:     (stored.tel || tenant.contact?.phone || '').trim(),
      email:   (stored.email || tenant.contact?.email || '').trim(),
      gstin:   (stored.gstin || '').trim(),
      fssai:   (stored.fssai || '').trim(),
      tagline:     (stored.tagline || '').trim(),
      headerAlignment: stored.headerAlignment || 'center',
      guestDeclarationEnabled: tenant.guestDeclarationEnabled ?? true,
      guestDeclarationText: (stored.guestDeclarationText || '').trim() || DEFAULT_GUEST_DECLARATION_TEXT,
      reservationTermsEnabled: stored.reservationTermsEnabled ?? true,
      reservationTermsText: (stored.reservationTermsText || '').trim() || DEFAULT_RESERVATION_TERMS_TEXT,
      printLogoEnabled: stored.printLogoEnabled ?? false,
      logoSize: stored.logoSize || 'medium',
      a4LogoEnabled: stored.a4LogoEnabled ?? false,
      a4LogoPosition: stored.a4LogoPosition || 'left',
      modifiedBillsReportEnabled: tenant.modifiedBillsReportEnabled === true,
      billRemarkPopupEnabled: tenant.billRemarkPopupEnabled === true,
      discountReportEnabled: tenant.discountReportEnabled === true,
      happyHourEnabled: tenant.happyHourEnabled === true,
      happyHourRuleOrderTimeEnabled: tenant.happyHourRuleOrderTimeEnabled !== false,
      happyHourRuleOpenTableEnabled: tenant.happyHourRuleOpenTableEnabled !== false,
      happyHourRuleBillTimeEnabled: tenant.happyHourRuleBillTimeEnabled !== false,
      comboEnabled: tenant.comboEnabled === true,
      printAgentEnabled: tenant.printAgentEnabled === true,
      onlineOrdersEnabled: tenant.onlineOrdersEnabled === true,
      billDiscountEditEnabled: tenant.billDiscountEditEnabled === true,
      barItemsHiddenFromKdsEnabled: tenant.barItemsHiddenFromKdsEnabled === true,
      sectionBillEnabled: tenant.sectionBillEnabled === true,
      billCopyMarkEnabled: tenant.billCopyMarkEnabled === true,
      barSubCategoryEnabled: tenant.barSubCategoryEnabled === true,
      menuExcelImportEnabled: tenant.menuExcelImportEnabled === true,
      compactBillHeaderEnabled: tenant.compactBillHeaderEnabled === true,
      allItemSalesReportEnabled: tenant.allItemSalesReportEnabled === true,
      compactKotEnabled: tenant.compactKotEnabled === true,
      compactKotDaySerialEnabled: tenant.compactKotDaySerialEnabled === true,
      botEnabled: tenant.botEnabled === true,
      qrOrderingEnabled: tenant.qrOrderingEnabled === true,
      billVerifyEnabled: tenant.billVerifyEnabled === true,
      separateBarBillEnabled: tenant.separateBarBillEnabled === true,
      plainBarBillEnabled: tenant.plainBarBillEnabled === true,
      birthdayOfferEnabled: tenant.birthdayOfferEnabled === true,
      modifiedKotReportEnabled: tenant.modifiedKotReportEnabled === true,
      kotRemarkPopupEnabled: tenant.kotRemarkPopupEnabled === true,
    };
  })() : null;

  const data = {
    empId: user?.empId,
    tz: user?.tz,
    active: user?.active,
    isTrack: user?.isTrack,
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    tenantId,
    printConfig,
    modules: tenant?.modules || null,
    offlineMode: process.env.MULTI_TENANT !== "true",
  };



  const responsePayload = {
    success: true,
    status: statusCode,
    message: message,
    token: token,
    data,
  };

  if (isMobile) {
    res.status(statusCode).json(responsePayload);
  } else {
    res.status(statusCode).cookie("token", token, cookieOptions).json(responsePayload);
  }
};

module.exports = handleToken;
