const mongoose = require("mongoose");
const { DEFAULT_GUEST_DECLARATION_TEXT, DEFAULT_RESERVATION_TERMS_TEXT } = require("../utils/printConfigDefaults");

// Shared shape for einvoiceConfig.sandbox/production below — a factory (not one shared object
// literal) so Mongoose builds two independent sub-paths, never two references to the same object.
function einvoiceCredentialFields() {
  return {
    gstin: { type: String, trim: true, uppercase: true, default: "" },
    username: { type: String, trim: true, default: "" },
    password: { type: String, trim: true, default: "" },
    clientId: { type: String, trim: true, default: "" },
    clientSecret: { type: String, trim: true, default: "" },
    // Whitebooks requires a "?email=" query param (the account owner's registered email) on every
    // single call, separate from `username` — per the API docs the client shared.
    email: { type: String, trim: true, lowercase: true, default: "" },
    // Whitebooks/NIC requires the caller's IP in every request header. Fallback ONLY (2026-09-08)
    // — every generate/cancel e-invoice controller now captures this live from req.ip (whichever
    // PC/browser is actually clicking the button), since a hotel's different front-desk PCs each
    // have their own IP and a single typed-in value can't represent that. This field is only ever
    // read if req.ip is somehow empty. Some providers also require an IP whitelisted on their own
    // dashboard (same caveat as gstLookupConfig's whitelistedIpNote below) — that's a separate,
    // unrelated concern from this field.
    ipAddress: { type: String, trim: true, default: "" },
  };
}

const tenantSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: { type: String, required: true, trim: true },
    domain: { type: String, required: true, trim: true, lowercase: true },
    dbName: { type: String, required: true, trim: true },
    plan: {
      type: String,
      required: true,
      enum: ["full", "restaurant", "takeaway", "hotel-restaurant", "hotel-restaurant-banquet", "hotel-banquet", "restaurant-takeaway", "sweet-shop", "bar-shop", "restaurant-bar-shop"],
      default: "restaurant",
    },
    modules: [{ type: String, trim: true }],
    branding: {
      logo:          { type: String, default: null },
      primaryColor:  { type: String, default: "#FF6B35" },
      businessName:  { type: String, default: "" },
    },
    contact: {
      person:  { type: String, trim: true },
      email:   { type: String, lowercase: true, trim: true },
      phone:   { type: String, trim: true },
      website: { type: String, trim: true },
      address: { type: String, trim: true },
    },
    billing: {
      status:   { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active' },
      maxUsers: { type: Number, default: null },
      expiresAt: { type: Date, default: null },
    },
    // Printed on every KOT, estimate bill, customer bill, payment receipt
    printConfig: {
      name:    { type: String, default: "" },
      // GST-registered legal name (2026-08-23, agent.md) — distinct from `name` (the trade/brand
      // name shown on receipts), needed for e-invoice SellerDtls.LglNm. Falls back to `name` at
      // every read site (posController.js etc.) when blank, so no tenant needs to fill this in
      // before the field existed unless they actually use e-invoicing.
      legalName: { type: String, default: "" },
      address: { type: String, default: "" },
      city:    { type: String, default: "" },
      pin:     { type: String, default: "" },
      tel:     { type: String, default: "" },
      gstin:   { type: String, default: "" },
      fssai:   { type: String, default: "" },
      // CIN (Corporate Identification Number) — shown on WBTDCL Bill Format's header (Government
      // of West Bengal properties are required to display it). Optional/blank for every other
      // tenant, same convention as fssai above.
      cin:     { type: String, default: "" },
      tagline: { type: String, default: "" },
      stateName: { type: String, default: "" },
      stateCode: { type: String, default: "" },
      email:       { type: String, default: "" },
      // Alignment of the company name/address/GSTIN block on hotel & banquet printed
      // documents (room bills, banquet invoices, registration card, folio, reservation
      // forms). Default 'center' matches the hardcoded behavior every tenant had before
      // this field existed, so existing tenants see no change until they pick left/right.
      headerAlignment: { type: String, enum: ['left', 'center', 'right'], default: 'center' },
      // Guest Registration Card declaration paragraph — already printed unconditionally
      // for every tenant before these fields existed, so guestDeclarationEnabled defaults
      // TRUE (same already-existing-feature convention as serviceChargeEnabled/
      // copyKotEnabled, not the opt-in-false convention used for brand-new features) and
      // guestDeclarationText defaults to the exact wording that was previously hardcoded,
      // so nothing changes for any tenant until they edit it from Super Admin.
      guestDeclarationEnabled: { type: Boolean, default: true },
      guestDeclarationText: { type: String, default: DEFAULT_GUEST_DECLARATION_TEXT },
      // Reservation Confirmation Slip "Reservation Terms & Conditions" (2026-08-17) — same
      // already-existing-feature convention as guestDeclarationEnabled above: the terms already
      // printed unconditionally (hardcoded) before this field existed, so it defaults TRUE, and
      // reservationTermsText defaults to that exact previously-hardcoded wording so nothing
      // changes for any tenant until a Super Admin edits it. Kept BOTH fields nested here under
      // printConfig (unlike guestDeclarationEnabled, which is written/read as a top-level tenant
      // field everywhere else despite being declared here — a pre-existing mismatch that leaves
      // that one toggle a no-op; deliberately not copied for this new field).
      reservationTermsEnabled: { type: Boolean, default: true },
      reservationTermsText: { type: String, default: DEFAULT_RESERVATION_TERMS_TEXT },
      // Dashboard banner photo (2026-11-07) — a tenant's own custom image for the decorative
      // panel at the top of the Hospitality Dashboard (ClassicDashboard.jsx), replacing its
      // abstract gradient-sky placeholder once set. Same disk-storage/relative-path convention as
      // reviewQrImage (uploaded via dashboardBannerRoutes.js, gated by the "dashboard-branding"
      // access-control key so only roles explicitly granted it — not every staff login — can
      // change it). Blank (default) means "no custom photo yet," so every existing tenant keeps
      // today's placeholder exactly as-is until someone with access uploads one.
      dashboardBannerImage: { type: String, default: "" },
      // Reposition offset for the banner photo above (2026-11-07) — a CSS background-position
      // value (e.g. "50% 30%") set by dragging the photo in the dashboard panel, since a
      // fixed center-cover crop can hide the part of the photo someone actually wants shown.
      // Default "50% 50%" (dead-center) matches the fixed crop every photo had before this
      // existed, so a tenant who never adjusts it sees no change.
      dashboardBannerPosition: { type: String, default: "50% 50%" },
      // Print Logo (2026-08-12) — brand-new capability (thermal/ESC-POS printers never had any
      // image-printing support before this), so opt-in-by-default-false like whiteBillEnabled/
      // ncEnabled above, not the already-existing-feature true-default pattern. When on, KOT and
      // bill prints render branding.logo (Super Admin → Edit Company's logo upload) above the
      // company name in the browser print (buildThermalReceiptHtml). Printing is browser-only
      // since 2026-12-01 (Print Agent, RawBT and server ESC/POS were removed).
      printLogoEnabled: { type: Boolean, default: false },
      // Size of that logo on the thermal bill; "medium" is the size it always had.
      logoSize: { type: String, enum: ["small", "medium", "large"], default: "medium" },
      // A4 PDF Logo (2026-08-20) — independent of printLogoEnabled above. First built sharing that
      // toggle, but reverted the same day per explicit user ask: a tenant may want the logo on the
      // full-page A4 letterhead (formal bill/invoice/registration card etc.) but NOT on the quick
      // thermal receipt, or vice versa (e.g. thermal paper too narrow/low-res for a logo to render
      // cleanly) — so A4 gets its OWN on/off switch. Opt-in-by-default-false, same convention as
      // printLogoEnabled. a4LogoPosition controls WHERE on the A4 page it appears once shown
      // (default 'left', standard letterhead corner placement — independent of headerAlignment,
      // which only moves the text block, not the logo).
      a4LogoEnabled: { type: Boolean, default: false },
      a4LogoPosition: { type: String, enum: ['left', 'center', 'right'], default: 'left' },
    },
    defaultUser: {
      name:     { type: String },
      email:    { type: String, lowercase: true },
      phone:    { type: String },
      password: { type: String },
      role:     { type: String, default: "super-admin" },
    },
    gstRegistered: { type: Boolean, default: false },
    vatRegistered: { type: Boolean, default: false },
    // Tally sync (2026-08-18) — when on, an advance payment is treated as GST-inclusive and the
    // Hotel Tally endpoints back-calculate its taxable value + CGST/SGST (using the room's own
    // GST slab rate from its quoted rate, not a fixed rate) instead of showing the raw advance
    // figure with no GST breakdown. Opt-in-by-default-false like whiteBillEnabled/ncEnabled above
    // — no tenant had this adjustment applied before this feature existed.
    advanceGstAdjustEnabled: { type: Boolean, default: false },
    // Item UOM (2026-08-19) — extends the sweet-shop-only "sell by GM/KG" unit-conversion engine
    // (MenuItem.uom/uomConversions/allowDecimalQty, brain.md §16) to restaurant/bar menu items too
    // — e.g. a bottle priced normally, sold by 30 ML / 60 ML peg. Same schema, same order-time
    // picker, same print paths — this toggle only controls whether the sweet-shop-only UI gate
    // (Menu.jsx's Add/Edit Item dialog, RestaurantTablesPOSModule.jsx's add-item handler) also
    // opens for a tenant that isn't in the sweet-shop plan. Opt-in-by-default-false, same pattern
    // as every other feature toggle here — a restaurant tenant that never turns this on sees zero
    // change (per-item `uom` still has to be set on an item for anything to happen either way).
    itemUomEnabled: { type: Boolean, default: false },
    // Restaurant Inventory — Store/Allotment/Consumption (2026-08-27) — independent per-tenant
    // switch, separate from the `restaurant` plan module: a company can be on the restaurant plan
    // without this being turned on. Opt-in-by-default-false like every other toggle here. Not
    // stored inside `modules[]` directly (that array gets fully recomputed from `plan` whenever a
    // Super Admin changes plan — see superAdminController.updateCompany — which would silently
    // wipe a manually-added module string). Instead, tenantResolver.js merges a virtual
    // "restaurant-inventory" entry into the effective `modules[]` it hands to every request based
    // on this flag, so the existing moduleKey/requireModule machinery (agent.md-documented,
    // brain.md §6.5) needs zero changes to honor it.
    restaurantInventoryEnabled: { type: Boolean, default: false },
    // Menu Item Portion Control (recipe & ingredient costing, added 2026-08-29) + its supporting
    // "Master" data (Company/Supplier Master, Stock Item Master, Location Master) — same
    // independent-per-tenant-switch pattern as restaurantInventoryEnabled just above (this one
    // isn't part of the `restaurant` plan module either). tenantResolver.js merges a virtual
    // "portion-control" entry into the effective `modules[]` based on this flag — one switch gates
    // both the Menu Item dialog's Portion Control section AND the "Master" sidebar menu/routes,
    // per the user's explicit request that they share a single toggle.
    portionControlEnabled: { type: Boolean, default: false },
    // Additional Guest Names on Final Bill (2026-09-01) — HotelBooking.additionalGuests[] (double/
    // multi-occupancy guests) already existed but was never printed anywhere on the Final Bill;
    // this gates a new "Other Guest(s):" row in generateHotelBillHTML's GUEST DETAILS section.
    // Opt-in-by-default-false like every other toggle here — no tenant's printed bill layout
    // should change until a Super Admin explicitly turns this on.
    additionalGuestNamesOnBillEnabled: { type: Boolean, default: false },
    // Restaurant Inventory REAL ledger (2026-08-29) — a separate, narrower switch from
    // restaurantInventoryEnabled above. restaurantInventoryEnabled just gates whether the
    // Store/Allotment/Consumption/Reports tabs exist at all; this one decides whether those tabs
    // run on the real, persisted RestaurantStockMovement ledger or fall back to their original
    // static DUMMY_* sample data. Deliberately off by default and enabled for exactly one tenant
    // via server/scripts/enableRestaurantInventoryLedgerForDemo.js — every tenant that already had
    // restaurantInventoryEnabled on (there are others in production) must see ZERO behavior change
    // until this is explicitly turned on for them too.
    restaurantInventoryLedgerEnabled: { type: Boolean, default: false },
    // Bar Module (2026-11-23) — gates Bar Stock Report and Excise Report as a distinct module from
    // plain "restaurant", since these are bar-license-specific reports a non-bar restaurant tenant
    // has no use for. Merged into effective modules[] as "bar-module" by tenantResolver.js's
    // deriveEffectiveModules (same recipe as restaurantInventoryLedgerEnabled above) rather than
    // stored directly in modules[], so every existing moduleKey check stays unaffected. Independent
    // of restaurantInventoryLedgerEnabled — a tenant needs BOTH flags on to see live data on these
    // reports (bar-module for visibility, the ledger flag for there to be real ledger data at all).
    barModuleEnabled: { type: Boolean, default: false },
    // Bar Inventory — a separate bar stock workspace, merged into effective modules[] as
    // "bar-inventory" (tenantResolver.js). Independent of the restaurant inventory switches.
    barInventoryEnabled: { type: Boolean, default: false },
    // Kitchen Inventory and Puff Inventory — two more stock workspaces, each merged into modules[]
    // (tenantResolver.js) as "kitchen-inventory" / "puff-inventory". They are filled only by
    // transfers from Main Inventory, so they need inventoryTransferEnabled on too.
    kitchenInventoryEnabled: { type: Boolean, default: false },
    puffInventoryEnabled: { type: Boolean, default: false },
    // Inventory Transfer: Bar/Kitchen/Puff request stock, Main Inventory allocates it. When on, Bar's
    // own Receipt Note is closed and Bar stock comes from confirmed transfers. Off = nothing changes.
    inventoryTransferEnabled: { type: Boolean, default: false },
    // Bar Sub Category: the KOT screen lists the sub categories under the Bar category, and a Bar Item
    // takes its Selling Price and Prep Time on its own.
    barSubCategoryEnabled: { type: Boolean, default: false },
    // Excel Import: the Menu Item page can add food and bar items from an Excel sheet, and both Company
    // Masters (restaurant and hotel) and the Stock Item Master can add rows from one. One switch for all.
    menuExcelImportEnabled: { type: Boolean, default: false },
    // "Error Compact KOT Format": the web KOT prints in the compact kitchen layout instead of the
    // default one. Sub switch: number the KOT 1, 2, 3 for the day (all tables) instead of showing the order no.
    compactBillHeaderEnabled: { type: Boolean, default: false },
    // Restaurant report "All Item Sales".
    allItemSalesReportEnabled: { type: Boolean, default: false },
    compactKotEnabled: { type: Boolean, default: false },
    compactKotDaySerialEnabled: { type: Boolean, default: false },
    // BOT: drinks get their own numbered Bar Order Ticket, kept apart from the KOT. Off = KOT as before.
    botEnabled: { type: Boolean, default: false },
    // Customer ordering website opened from a table's QR code or NFC tag.
    qrOrderingEnabled: { type: Boolean, default: false },
    // "Verify" button on the Billing Register: the company admin permanently erases a bill.
    billVerifyEnabled: { type: Boolean, default: false },
    separateBarBillEnabled: { type: Boolean, default: false },
// A bar-only bill prints its Bill No in place of the company heading.
    plainBarBillEnabled: { type: Boolean, default: false },
    // Kitchen/Order functions disable switch (2026-09-10, agent.md) — INVERTED polarity from
    // every other flag on this schema: Kitchen/KOT and the standalone Order screen already exist
    // and work for every tenant today, so this defaults to `true` (unchanged behavior) and a
    // Super Admin explicitly flips it to `false` to hide those two screens for a tenant that has
    // no kitchen-prep workflow (e.g. bar-only/quick-service outlets). Existing per-role
    // permissionKey ('kitchen'/'order') checks can't achieve this — admin/super-admin roles
    // bypass permission checks entirely (accessControl.js hasPermission), so only a tenant-level
    // flag actually hides these for everyone. Merged into effective modules[] as "kitchen" by
    // tenantResolver.js's deriveEffectiveModules, same virtual-module pattern as
    // restaurantInventoryEnabled above, gated on the tenant already having "restaurant".
    kitchenEnabled: { type: Boolean, default: true },
    whiteBillEnabled: { type: Boolean, default: false },
    // Gates the NC (Non-Chargeable) checkout feature (2026-07-10) — same opt-in-by-default
    // pattern as whiteBillEnabled, which its price-less-bill mechanism mirrors.
    ncEnabled: { type: Boolean, default: false },
    kotShortNameEnabled: { type: Boolean, default: false },
    // Event Billing (2026-11-19) — gates the "Event" switch on ProcessPaymentDialog.jsx's Customer
    // Details step that flags a restaurant bill as catering a party/function. Opt-in-by-default
    // pattern as whiteBillEnabled/ncEnabled above — existing tenants don't see this switch at all
    // until a super admin turns it on for them (agent.md §8: absent, not just hidden-but-computed).
    eventEnabled: { type: Boolean, default: false },
    // On Account / wallet ledger payment method (2026-11-20, bar-shop) — gates the "On Account"
    // tile in ProcessPaymentDialog.jsx and the CustomerAccount balance mechanism in posController
    // (checkoutOrder/standaloneCheckout). Opt-in-by-default-false like every other toggle here —
    // existing tenants see no new payment method until a Super Admin turns this on for them.
    onAccountEnabled: { type: Boolean, default: false },
    // Hide HSN Code column/field on the restaurant bill print (2026-09-02) — HSN still flows
    // everywhere it's legally required (GST e-invoice payload, Tally sync) untouched; this only
    // gates the customer-facing printed/preview bill. Default false = unchanged existing behavior
    // (HSN keeps showing) for every tenant unless a Super Admin explicitly opts them out.
    hideHsnOnBillEnabled: { type: Boolean, default: false },
    // WBTDCL Bill Format (2026-09-28) — West Bengal Tourism Development Corp. Ltd properties
    // (Shantobitan/Balutot etc.) use their own government ledger-style bill (Date/Ref No./
    // Description/SAC No./Debit/Credit/Disc/Balance running ledger, per-day Day Total, Bill
    // Summary Details, Advance Receipt, Net Total, Declaration) instead of this app's standard
    // TAX INVOICE layout. Default false = every existing tenant (Sinclairs etc.) keeps today's
    // bill exactly as-is; only a Super Admin opting a WBTDCL-run property into this switches BOTH
    // the live checkout print AND every reprint of that tenant's hotel bills (single integration
    // point inside generateHotelBillHTML, HotelBillingDialog.jsx) to the ledger format.
    wbtdclBillFormatEnabled: { type: Boolean, default: false },
    lockPaymentDate: { type: Boolean, default: false },
    // Payment QR + Review QR on the restaurant bill (2026-09-02) — two INDEPENDENT switches, each
    // default off (unchanged bill for every tenant until a Super Admin opts in). paymentUpiId
    // drives a LIVE UPI-intent QR (upi://pay, encodes the exact bill amount, generated fresh at
    // print time — never stored) so it's always correct even if the UPI ID changes later.
    // reviewQrImage is the opposite: a Super Admin manually uploads a ready-made QR image (e.g.
    // Google's own generated review QR) — printed as-is, no re-encoding, same "manual per-tenant
    // image, like the logo" pattern as branding.logo/uploadLogo.js. reviewQrEnabled is its own
    // switch (2026-09-02 fix) — previously Review QR displayed whenever an image was uploaded,
    // with no way to turn it off short of deleting the image; now both sections are separately
    // toggleable, matching the "Payment QR" / "Review QR" two-switch UI in the Super Admin dialogs.
    paymentQrEnabled: { type: Boolean, default: false },
    paymentUpiId: { type: String, trim: true, default: '' },
    reviewQrEnabled: { type: Boolean, default: false },
    reviewQrImage: { type: String, trim: true, default: '' },
    // Review QR — second, independent method (2026-09-02): a Super Admin can ALSO put a plain
    // link (e.g. a Google review page URL) and a LIVE QR is generated from it at print time —
    // same "generated fresh, never stored as an image" pattern as paymentUpiId's UPI-intent QR,
    // just encoding a URL instead of a upi:// string. This is independent of reviewQrEnabled/
    // reviewQrImage above (the uploaded-image method) — both switches can be on together, and
    // when both are on BOTH QR codes print (agent.md §8 only says an OFF feature must be absent,
    // not that two simultaneously-ON features must collapse into one).
    reviewQrLinkEnabled: { type: Boolean, default: false },
    reviewQrLink: { type: String, trim: true, default: '' },
    staffDiscountEnabled: { type: Boolean, default: false },
    staffDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    // Discount Reason Mandatory (2026-08-06) — when a client wants every restaurant discount
    // accounted for, this forces Customer Name + Phone + a typed Reason before a discounted bill
    // can be checked out (ProcessPaymentDialog.jsx / RoomServicePendingPanel.jsx). Same opt-in-by-
    // default-false pattern as whiteBillEnabled/ncEnabled/staffDiscountEnabled — existing tenants
    // keep today's behavior (no mandatory fields) until a super admin turns this on.
    // Restaurant audit reports (2026-11-25) — per-tenant switches, off by default. Off means the
    // report is absent (menu, page, API); for Modified Bills the remark popups are absent too.
    modifiedBillsReportEnabled: { type: Boolean, default: false },
    // Sub-switch of modifiedBillsReportEnabled — remark popup on Edit Bill Details and Settle.
    billRemarkPopupEnabled: { type: Boolean, default: false },
    discountReportEnabled: { type: Boolean, default: false },
    // Happy Hour (2026-11-25) — per-tenant switch for the Happy Hour menu/page, off by default.
    happyHourEnabled: { type: Boolean, default: false },
    // Sub-switch of happyHourEnabled — an offer keeps applying for a few minutes after its time ends,
    // for orders delayed by a network or device problem. Off by default.
    happyHourGraceEnabled: { type: Boolean, default: false },
    happyHourGraceMinutes: { type: Number, default: 10, min: 1, max: 30 },
    // The Time Rules a Happy Hour offer may use (2026-11-27). All on unless switched off.
    happyHourRuleOrderTimeEnabled: { type: Boolean, default: true },
    happyHourRuleOpenTableEnabled: { type: Boolean, default: true },
    happyHourRuleBillTimeEnabled: { type: Boolean, default: true },
    modifiedKotReportEnabled: { type: Boolean, default: false },
    // Sub-switch of modifiedKotReportEnabled — remark popup when an already-sent KOT is edited.
    kotRemarkPopupEnabled: { type: Boolean, default: false },
    discountReasonMandatory: { type: Boolean, default: false },
    // Enforce Company Master (2026-10-22, agent.md) — Company Name fields (CompanyAutocompleteField,
    // used in Hotel Room Booking/Quick Reservation/Edit Booking) default to freeSolo: staff can type
    // a brand-new company name on the fly instead of picking an existing Company Master record. That
    // free typing is exactly how Sinclairs ended up with 251+ inconsistent companyName spellings for
    // the same real companies (typos/casing variants), each becoming its own duplicate Tally ledger.
    // When on, those fields become select-only — search + pick from Company Master, no free text
    // committed as companyName. Default false = unchanged existing behavior for every tenant until a
    // Super Admin explicitly opts in, same opt-in-by-default-false pattern as discountReasonMandatory.
    enforceCompanyMaster: { type: Boolean, default: false },
    // Card/UPI Details Mandatory (2026-11-13) — Bank Transfer has always required Bank Name + UTR
    // ID before a bill can be checked out/settled, but Card/UPI's own identifying fields (Card No.,
    // UPI Transaction ID) have always stayed optional across every checkout/resettlement dialog in
    // the app (Restaurant ProcessPaymentDialog/RoomServicePendingPanel/BillingRegister, Hotel
    // HotelBillingDialog/HotelBilling/HotelOtherServicesDialog/HotelWalkInServicesDialog/
    // HotelSplitDialog/HotelMergeBillDialog/SettlementPending/AllBillingRegister/
    // ConsolidatedBillingReport, Banquet BanquetMakeBillDialog). When on, Card No. becomes required
    // whenever Card is the chosen method and UPI Transaction ID becomes required whenever UPI is
    // chosen — same opt-in-by-default-false pattern as discountReasonMandatory above.
    cardUpiDetailsMandatory: { type: Boolean, default: false },
    // Pax Mandatory on KOT (2026-09-22) — when on, staff must explicitly enter the dine-in Pax
    // count before "Okay, Send KOT" is allowed to fire (OrderPanel.jsx's KOT-confirm dialog).
    // Default false = unchanged existing behavior (Pax silently defaults to 1, never enforced)
    // for every tenant until a Super Admin explicitly opts in — same opt-in-by-default-false
    // pattern as discountReasonMandatory above, which this mirrors exactly.
    paxMandatoryOnKotEnabled: { type: Boolean, default: false },
    // Restaurant Service Charge (2026-07-27) — unlike the toggles above, this field was already
    // shown unconditionally on every restaurant bill for every tenant before this flag existed
    // (a free-typed %, blank by default). Defaults to true, not false, same reasoning as
    // copyKotEnabled/barDineInMenuEnabled below: a pre-existing tenant doc read via .lean()
    // (tenantResolver.js) literally lacks this field, and defaulting to false would silently
    // remove a feature every tenant already had the moment this shipped. serviceChargePercent is
    // just the pre-fill default shown on the bill's Service Charge field — staff can still edit
    // it per bill (never locked, unlike Staff Discount's optional locked mode); 0 (blank) matches
    // today's exact behavior for any tenant that hasn't configured a default.
    serviceChargeEnabled: { type: Boolean, default: true },
    serviceChargePercent: { type: Number, default: 0, min: 0, max: 100 },
    whatsappReportEnabled:        { type: Boolean, default: false },
    emailReportEnabled:           { type: Boolean, default: false },
    whatsappBillEnabled:          { type: Boolean, default: false },
    emailInventoryReportEnabled:  { type: Boolean, default: false },
    // Unlike the other feature toggles above, Copy KOT already existed unconditionally for every
    // tenant before this flag was introduced — defaults to true so existing tenants keep it
    // (this only matters for brand-new tenant docs; reads of pre-existing docs go through
    // authController.js's own `?? true` fallback below, since .lean() reads don't apply this
    // schema default to documents saved before the field existed).
    copyKotEnabled: { type: Boolean, default: true },
    // Cancel KOT Notice Print (2026-10-30) — whether cancelling a whole KOT or individual KOT
    // item(s) prints a kitchen cancellation notice. Defaults true: a single-item cancel already
    // printed this notice unconditionally (CancelItemDialog.jsx's checkbox) before this field
    // existed, so existing tenants see no change until a Super Admin turns it off. A whole-KOT
    // cancel never printed anything before this — this flag now also gates that new print.
    cancelKotPrintEnabled: { type: Boolean, default: true },
    // Some clients want Bar-category menu items orderable from regular Dine-in tables too
    // (not just tables/orders explicitly flagged as Bar) — others keep the two strictly
    // separate. Defaults to false: same as every other new opt-in feature toggle, existing
    // dine-in behavior (bar items hidden) is unchanged until a super admin turns this on.
    dineInBarMenuEnabled: { type: Boolean, default: false },
    // Reverse direction: whether a Bar table/order can also see Dining-category items. Unlike
    // the flag above, this defaults to TRUE — Bar has always shown both dining and bar items
    // unconditionally before this flag existed, so "on" preserves current behavior for every
    // existing tenant; a super admin can consciously restrict a specific client to bar-only.
    barDineInMenuEnabled: { type: Boolean, default: true },
    // Take Away / Delivery orders hide Bar-category menu items by default (same
    // isBarCategoryValue filter as the two flags above, applied to the non-dine-in,
    // non-bar-table branch). Defaults to false: existing tenants see no change (bar items
    // stay hidden from the takeaway/delivery counter) until a super admin opts a tenant in.
    takeawayBarMenuEnabled: { type: Boolean, default: false },
    // Gates Rate Options (2026-07-23) — named per-customer-type pricing tiers (e.g. "Student")
    // on menu items, brain.md §16.9. Default false, same opt-in pattern as every other feature
    // toggle above: existing tenants see zero change (no "Rate Categories" button, no "Rate
    // Options" editor on menu items, the POS add-item flow never opens the rate picker) until a
    // Super Admin explicitly turns this on for a specific tenant.
    rateOptionsEnabled: { type: Boolean, default: false },
    // Combo menu items (2026-11-26) — one item with one price made of other items. Off by default.
    comboEnabled: { type: Boolean, default: false },
    // Print Agent (INTEGRATION.md): bills and KOTs go to the printers of a connected counter instead of the
    // browser print dialog. Off by default.
    printAgentEnabled: { type: Boolean, default: false },
    // Online orders (Zomato / Swiggy / website): the ringing alert, the Online Orders page, its API and the
    // Dyno webhook exist only for a tenant that has this on. Off by default.
    onlineOrdersEnabled: { type: Boolean, default: false },
    // Billing Register discount edit (2026-11-27) — change the discount of a saved restaurant bill.
    billDiscountEditEnabled: { type: Boolean, default: false },
    // Bar items off the Kitchen Display (2026-11-27) — the Kitchen screen leaves out bar-category items.
    barItemsHiddenFromKdsEnabled: { type: Boolean, default: false },
    // Section-wise Bill (2026-11-28) — the restaurant bill prints items grouped into Bill Sections
    // (e.g. Drinks, Food), each with its own gross, discount, tax and total. Off by default: the
    // normal bill format is used unchanged.
    sectionBillEnabled: { type: Boolean, default: false },
    // Original/Duplicate Bill Watermark (2026-11-29, user request) — the FIRST time a restaurant
    // bill is physically printed it's stamped "ORIGINAL"; every print after that (same bill, same
    // bill number) is stamped "DUPLICATE". Off by default: the bill prints exactly as before, no stamp.
    billCopyMarkEnabled: { type: Boolean, default: false },
    // Birthday & Anniversary Offers (2026-11-27) — Special Customers page and offers on the bill.
    birthdayOfferEnabled: { type: Boolean, default: false },
    // Hide Normal Price with Rate Options (2026-11-23) — when an item has Rate Options (e.g. RUM
    // with 30 ML/60 ML pegs), the order-time rate picker always offered a "Normal" choice at the
    // item's base price alongside the named rate tiers. For a bar item sold ONLY by peg, that base
    // price should never be selectable at all (agent.md §8 — a feature that doesn't apply must be
    // absent, not just discouraged). Default false: existing tenants keep seeing "Normal" exactly
    // as before until a Super Admin explicitly turns this on.
    hideNormalPriceWithRateOptionsEnabled: { type: Boolean, default: false },
    // Gates Item Code search (2026-07-26) — a short code (e.g. "101") set on a Menu Item that
    // staff can type into the KOT/order search box to find it, instead of typing the name. Same
    // opt-in pattern as every other feature toggle above: existing tenants see zero change (no
    // "Item Code" field on the Menu Item form, search behaves exactly as before) until a Super
    // Admin explicitly turns this on for a specific tenant.
    itemCodeEnabled: { type: Boolean, default: false },
    // Per-tenant document number prefixes (2026-07-27) — every restaurant/hotel bill, hotel
    // booking, and Other Services bill was previously stamped with a hardcoded prefix
    // (SO/HTL/BK/SVC) shared by every tenant on the platform. Defaults below match those exact
    // pre-existing hardcoded values, so a tenant doc without this field (pre-dates the feature,
    // `.lean()` reads return it as `undefined`) or with it present but blank produces byte-for-
    // byte the same bill number format as before — see the `?.trim() || "SO"` etc. fallback at
    // every read site (posController/hotelBillingController/hotelMasterController), not just the
    // schema default here (schema defaults only apply to brand-new documents). Prefix only — the
    // {FY}/{seq} structure and the underlying BillSequence counter (already tenant-isolated via
    // the database-per-tenant architecture) are intentionally NOT configurable, see brain.md §28.
    numberingConfig: {
      restaurantBillPrefix: { type: String, trim: true, default: "SO" },
      hotelBillPrefix: { type: String, trim: true, default: "HTL" },
      otherServicesPrefix: { type: String, trim: true, default: "SVC" },
      bookingPrefix: { type: String, trim: true, default: "BK" },
      // Banquet prefix (2026-07-31) — banquet's invoice number previously had no configurable
      // prefix at all (always hardcoded "BQT", see banquetController/BanquetMakeBillDialog.jsx).
      // Default "BQT" matches that pre-existing hardcoded value exactly, same convention as the
      // 4 prefixes above.
      banquetPrefix: { type: String, trim: true, default: "BQT" },
      // Financial-year label style (2026-07-31) — "full" prints "26-27", "short" prints just "26".
      // ONE setting shared by all 5 document types above (not configurable per type), so a
      // company's own paperwork stays internally consistent. Defaults to "full": that is the
      // pre-existing behavior for restaurant/hotel/other-services/booking (all 4 always printed
      // "26-27"). NOTE this default is a deliberate behavior CHANGE for banquet specifically —
      // banquet's invoice number was always short-format only ("SILBQT/26/BQ-...", no "-27")
      // before this field existed, so an existing tenant's banquet invoices will start showing
      // "-27" the moment this ships unless a Super Admin explicitly switches that company to
      // "short". This tradeoff (vs. defaulting to "short" and instead changing the other 4
      // types' appearance for everyone) was confirmed with the user — see brain.md §28.6.
      // "none" (added 2026-12-08) prints no year segment at all ({prefix}/{seq}, e.g. "SO/001")
      // off a timeless counter with no year suffix — see utils/documentNumbering.js.
      fyFormat: { type: String, enum: ["full", "short", "none"], default: "full" },
      // Separate Bar bill sequence (added 2026-08-01) — some clients run Bar as a functionally
      // separate outlet and want its bill numbers on their own running sequence, not interleaved
      // with regular Dine-in/Takeaway bills under restaurantBillPrefix. Opt-in, default false —
      // every existing tenant keeps exactly today's single shared restaurant sequence until a
      // Super Admin explicitly turns this on for that company. "Bar" here means a bill checked
      // out from a table with RestaurantTable.isBar true — not "any bill containing a bar item"
      // (confirmed with user; matches how this app already treats Bar as a table-level concept
      // everywhere else — menu visibility toggles, the "B"-prefixed table code). See brain.md §28.12.
      separateBarBillSequence: { type: Boolean, default: false },
      // Only meaningful when separateBarBillSequence is true. Default "BAR" is arbitrary (unlike
      // the other prefixes above, there was no pre-existing hardcoded value to match — Bar bills
      // never had their own prefix before this feature existed).
      barBillPrefix: { type: String, trim: true, default: "BAR" },
    },
    // GST auto-lookup (2026-07-30) — "type a GSTIN, auto-fill Name/Address/State/State Code/PIN"
    // across Hotel/Restaurant/Banquet. Per-tenant, NOT a shared platform key: each client obtains
    // their own account/API key with the chosen provider and a Super Admin enters it here. Secrets
    // are stored server-side only — never returned to the client bundle (superAdminController.js
    // masks apiKey/apiSecret in every GET response, same convention as a password field). Disabled
    // (enabled: false) by default so no tenant calls out to a third party until explicitly turned
    // on with real credentials in hand.
    gstLookupConfig: {
      enabled:  { type: Boolean, default: false },
      // "surepass" needs its own apiKey/apiSecret below (unverified — see gstProviders/surepass.js).
      // "whitebooks" (2026-09-16) instead reuses the tenant's own einvoiceConfig credentials — its
      // GSTNDETAILS endpoint is already CONFIRMED working (einvoiceProviders/whitebooks.js) since
      // the same account is used for e-invoicing; apiKey/apiSecret are ignored for this provider.
      // Kept as an enum (not a free string) so a typo can't silently no-op the feature.
      provider: { type: String, enum: ["none", "surepass", "whitebooks"], default: "none" },
      apiKey:    { type: String, trim: true, default: "" },
      apiSecret: { type: String, trim: true, default: "" },
      // Some providers (not Surepass) require the CALLER's outbound IP to be whitelisted on the
      // provider's own dashboard — that's a config step on the CLIENT's provider account, not
      // something stored here, but this note records which static IP we told them to whitelist.
      whitelistedIpNote: { type: String, trim: true, default: "" },
    },
    // GST e-invoice / IRN generation (2026-08-23, agent.md) — per-tenant GSP (Whitebooks) account
    // for reporting B2B tax invoices to the govt Invoice Registration Portal and printing the
    // resulting IRN + signed QR on the invoice. Same convention as gstLookupConfig above: disabled
    // by default, per-tenant credentials, secrets masked on every GET (superAdminController.js).
    // Feature is manually triggered per bill (a "Generate E-Invoice" button), never automatic at
    // checkout — see brain.md.
    // Whitebooks issues a COMPLETELY SEPARATE Base URL + Client ID/Secret pair per environment
    // (confirmed 2026-09-07 against the client's real Whitebooks "API Keys" dashboard — Sandbox
    // and Production are two independent products there, not one account with a toggle), and the
    // seller GSTIN differs too (sandbox uses NIC's shared fake test GSTIN with a fixed dummy
    // address, production uses the tenant's real registered GSTIN — see
    // einvoiceBuilder.js's sandbox-GSTIN comment). So `sandbox`/`production` below are two fully
    // independent credential sets, not one flat set with an environment toggle on top of it — a
    // Super Admin can configure and test Sandbox, then separately fill in Production, without
    // either one ever overwriting the other. `environment` just selects which set is ACTIVE (which
    // one every generateEinvoice/cancelEinvoice call actually uses).
    einvoiceConfig: {
      enabled: { type: Boolean, default: false },
      environment: { type: String, enum: ["sandbox", "production"], default: "sandbox" },
      // "whitebooks" is the only GSP adapter implemented today (server/utils/einvoiceProviders/).
      // Kept as an enum, not a free string, so a typo can't silently no-op the feature.
      provider: { type: String, enum: ["none", "whitebooks"], default: "none" },
      sandbox: einvoiceCredentialFields(),
      production: einvoiceCredentialFields(),
      // Banquet SAC code (2026-08-23) — unlike Restaurant (MenuItem.hsn) and Hotel (fixed 996311
      // for rooms + HotelServiceType.sacCode for services), Banquet has never had ANY SAC code
      // field anywhere — a banquet bill is one flat taxable-value line (hall + food/pax + extras
      // combined, BanquetReservation.billTaxableValue). Rather than the app silently picking a SAC
      // code for a compliance-critical government filing, this is left blank by default and
      // banquetController.generateEinvoice refuses to proceed without it — the client's own
      // accountant should confirm the correct code for their banquet operations (commonly 996334
      // for event/contract catering, but this varies by exactly what's billed and must not be
      // guessed into production). Deliberately shared across both environments, NOT nested inside
      // sandbox/production — it's a classification of what's being billed, not a GSP credential.
      banquetSacCode: { type: String, trim: true, default: "" },
      // Open Item HSN code (2026-09-21, agent.md, client request) — same reasoning as
      // banquetSacCode above: a restaurant Open Item (staff-typed name+rate, no MenuItem catalog
      // entry) has no HSN anywhere, and generateEinvoice (posController.js/einvoiceBuilder.js)
      // refuses to build the IRN payload for a bill with ANY blank-HSN line — so one Open Item on
      // an otherwise-normal 10-item bill blocked e-invoicing for the WHOLE bill. Blank by default,
      // never guessed — the client's own accountant confirms the code before it's used. Catalog
      // items are completely unaffected; they keep deriving HSN from their own MenuItem.hsn.
      openItemHsnCode: { type: String, trim: true, default: "" },
    },
    // Booking Channel Sync (2026-09-20) — generic per-tenant config for external booking-feed
    // integrations that create/update HotelBooking reservations automatically (WBTDCL government
    // feed first; STAAH channel-manager expected next). Deliberately ONE array keyed by `channel`,
    // NOT a fixed `wbtdclConfig`-shaped block — adding a second/third channel later is "push one
    // more array entry", never a schema migration. Same per-tenant/secret-masked/Super-Admin-only
    // convention as einvoiceConfig/gstLookupConfig above (superAdminController.js masks apiKey on
    // every GET). Disabled by default — no tenant polls any external feed until a Super Admin
    // explicitly configures and enables one.
    bookingChannels: [{
      channel:    { type: String, enum: ["wbtdcl", "staah"], required: true },
      enabled:    { type: Boolean, default: false },
      // The channel's own identifier for this physical property (WBTDCL's numeric PropertyId,
      // a future STAAH hotel code, etc.) — opaque per channel.
      propertyId: { type: String, trim: true, default: "" },
      apiKey:     { type: String, trim: true, default: "" },
      // Per the WBTDCL SOP, the base host is unconfirmed pre-go-live and may need to change
      // per tenant/environment — kept configurable here rather than hardcoded in the adapter.
      baseUrl:    { type: String, trim: true, default: "" },
      _id: false,
    }],
    // Optional link to a Group (docs/FUTURE-PLAN-multi-property.md) — a property/chain owner
    // dashboard that aggregates read-only data across every tenant sharing this groupId. Default
    // null means every existing tenant is completely unaffected until a Super Admin explicitly
    // assigns it to a group. Single-valued: a tenant belongs to at most one group.
    groupId: { type: String, default: null, index: true, trim: true, lowercase: true },
    // Business Date (2026-08-11) — the shared, tenant-wide night-audit "operating day" (see
    // server/utils/businessDate.js). Deliberately stored HERE, on the Tenant doc in adminDB, NOT
    // as its own per-tenant collection: the original design (a dedicated per-tenant "BusinessDate"
    // singleton collection) hit "cannot create a new collection -- already using 500 collections
    // of 500" on 8 of 11 real tenant databases the moment it shipped — this MongoDB deployment's
    // shared-tier cluster is at its collection-count cap. adminDB's Tenant document already exists
    // for every tenant, so adding fields here costs zero new collections. advancedBy intentionally
    // has NO `ref` — it points to a Users document living in the TENANT's own separate database,
    // which Mongoose .populate() cannot span; controllers resolve it manually via req.tenantDB.
    businessDate: {
      date: { type: String, default: "" },
      advancedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
      advancedAt: { type: Date, default: null },
      // asOfDate (2026-08-22) — the real IST calendar date `date` was last confirmed/set on. Lets
      // getCurrentBusinessDate (server/utils/businessDate.js) tell a same-day value (still valid,
      // whether auto or manually set) apart from a stale one left over from a previous day, which
      // must be auto-rolled forward to today regardless of what it was — see that file for why.
      asOfDate: { type: String, default: "" },
      // Day End lock (2026-10-30, agent.md — Sinclairs Bill Date drift). lockedThrough is a single
      // cutoff date: every date ON OR BEFORE it is closed, cascading backward automatically — real
      // night-audit doesn't let you close day 29 without days 1-28 already being implicitly done,
      // so locking 29 Oct must also cover every earlier date without being clicked individually
      // (2026-10-30, explicit user correction — a per-date array let 21 Oct still be lockable/
      // editable even after 29 Oct was already closed, which made no real-world sense). lockedDates
      // stays as the audit trail of each individual Day End click, but gating logic reads
      // lockedThrough, not array membership — see server/utils/businessDate.js.
      lockedThrough: { type: String, default: "" },
      lockedDates: [{
        date:     { type: String, required: true },
        lockedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        lockedAt: { type: Date, default: Date.now },
      }],
      // Unlock (2026-10-31, agent.md, explicit user request) — SUPER_ADMIN-only reversal of a Day
      // End lock. The cascading single-cutoff model (lockedThrough) has no per-date lock records to
      // toggle individually, so "unlocking" a date moves lockedThrough back to the day BEFORE it —
      // which also reopens every later date that was locked (unavoidable with this model; the UI
      // must make that consequence explicit). unlockedDates is a pure audit trail, same shape as
      // lockedDates, never read by any gating logic.
      unlockedDates: [{
        date:       { type: String, required: true },
        unlockedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        unlockedAt: { type: Date, default: Date.now },
      }],
    },
    // Pine Labs POS terminal integration (2026-10-08) — per-tenant card/UPI payment terminal.
    // Disabled by default. securityToken is masked on every GET (superAdminController maskGstSecret).
    // credentials resolve from this block; falls back to global PINLABS_* env vars when not set.
    // Data Backup self-serve download (2026-11-13) — same independent-per-tenant-switch pattern as
    // restaurantInventoryEnabled/portionControlEnabled above: merged into effective modules[] by
    // tenantResolver.js's deriveEffectiveModules as the virtual "data-backup" module, which both
    // gates the /api/v1/data-backup route (requireModule) and the client's "Data Backup" menu item/
    // route. Default false — no tenant sees this menu item or can hit the endpoint until a Super
    // Admin explicitly turns it on for that company.
    dataBackupEnabled: { type: Boolean, default: false },
    // Data Restore (2026-11-13) — DELIBERATELY SEPARATE from dataBackupEnabled above, not reused:
    // restore deletes+reinserts live data for a date range, so it must not be visible to a
    // company's own Super Admin by default even when that company's Data Backup download is
    // already enabled. A platform Super Admin turns this on only for the duration of an actual
    // recovery operation, then switches it back off — see agent.md "restrict the switch, don't
    // show it all the time" (explicit user instruction, 2026-11-13). Merged as its own virtual
    // "data-restore" module by tenantResolver.js, independent of "data-backup".
    dataRestoreEnabled: { type: Boolean, default: false },
    // DEPRECATED (2026-11-19) — superseded by pinelabsTerminals[] below, which supports more than
    // one physical terminal per tenant. No migration script — a Super Admin re-enters any existing
    // terminal's credentials once in the new Edit Company "Pine Labs POS Terminals" card. Left in
    // the schema (not removed) so old data isn't silently dropped; no code path writes to this
    // anymore. pinlabsService.js reads it only as a last-resort fallback when pinelabsTerminals is
    // empty, so an un-migrated tenant's terminal keeps working until that re-entry happens.
    pinelabsConfig: {
      enabled:       { type: Boolean, default: false },
      environment:   { type: String, enum: ["uat", "production"], default: "uat" },
      merchantId:    { type: String, trim: true, default: "" },
      securityToken: { type: String, trim: true, default: "" },
      storeId:       { type: String, trim: true, default: "" },
      clientId:      { type: String, trim: true, default: "" },
    },
    // Pine Labs multi-terminal (2026-11-19) — a tenant can run more than one physical Pine Labs
    // terminal (e.g. separate counters), each with its own individual credentials (MerchantID/
    // StoreID/SecurityToken are per-terminal, issued individually by Pine Labs — never shared
    // across terminals). Array entries are keyed by Mongoose's own subdocument `_id`. securityToken
    // masked on every GET (maskGstSecret) and preserved on update by _id, same convention as
    // bookingChannels[].apiKey (see superAdminController.js). Empty array + no legacy
    // pinelabsConfig = Pine Labs fully absent for that tenant, per agent.md §8.
    pinelabsTerminals: [{
      name:          { type: String, trim: true, default: "" },
      enabled:       { type: Boolean, default: false },
      environment:   { type: String, enum: ["uat", "production"], default: "uat" },
      merchantId:    { type: String, trim: true, default: "" },
      securityToken: { type: String, trim: true, default: "" },
      storeId:       { type: String, trim: true, default: "" },
      clientId:      { type: String, trim: true, default: "" },
    }],
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Exported as schema only — model is registered on the adminDb connection
module.exports = tenantSchema;
