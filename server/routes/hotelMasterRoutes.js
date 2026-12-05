const express = require("express");
const router = express.Router();
const {
  getFloors, createFloor, updateFloor, deleteFloor,
  getRoomCategories, createRoomCategory, updateRoomCategory, deleteRoomCategory,
  getBedTypes, createBedType, updateBedType, deleteBedType,
  getBookingTypes, createBookingType, updateBookingType, deleteBookingType,
  getFoodPlans, createFoodPlan, updateFoodPlan, deleteFoodPlan,
  getServiceTypes, createServiceType, updateServiceType, deleteServiceType,
  getBillingInstructions, createBillingInstruction, updateBillingInstruction, deleteBillingInstruction,
  getBookedVias, createBookedVia, updateBookedVia, deleteBookedVia,
  getCompanies, createCompany, updateCompany, deleteCompany,
  getInventoryItems, createInventoryItem, updateInventoryItem, deleteInventoryItem,
  getInventoryCategories, createInventoryCategory, updateInventoryCategory, deleteInventoryCategory,
  getRooms, createRoom, updateRoom, deleteRoom, updateRoomStatus,
  getBookings, getBookingByRoom, createBooking, bulkCreateBookings, updateBooking, addLinkedRoom, cancelBookingRooms, getRoomCancellations, cancelReservation, transferRoom, getGuestProfile, checkIn, markNoShow, markEarlyCheckout, updateOtherServices,
  getCheckedInBookings,
} = require("../controller/hotelMasterController");
const { getNextHotelBillNo, markHotelBillPrinted, markHotelMergeBillPrinted, clearHotelBillPrinted, markItemCheckSubmitted, saveHotelSplitBillSession, saveHotelMergeBillSession, settleHotelBill, splitSettle, getHotelTransactions, settleHotelTransaction, settleOtherServices, uploadGuestDoc, settleWalkInBill, getWalkInTransactions, updateTransactionGuestInfo, updateTransactionFullBill, updateWalkInGuestInfo, updateWalkInFullBill, getRestaurantBillsByBooking, getBanquetBillsByBooking, mergeBills, isolateRooms, getOtherServiceBillsByBooking, settleOtherServiceBill, collectOtherServicePartialPayment, collectBanquetPartialPayment, searchDueBillsForReceiptCollection, retagWalkInRoom, voidHotelTransaction, voidWalkInTransaction, generateEinvoice, cancelEinvoice, generateWalkInEinvoice, cancelWalkInEinvoice, markFinalBillPrinted, markWalkInFinalBillPrinted, getPaymentReceipt } = require("../controller/hotelBillingController");
const { getStock, addStock, recordCheckoutUsage, getInventoryReport, getBookingUsage } = require("../controller/hotelInventoryController");
const { getGstReportSummary, getGstReportDetails, getGstReportExport, getMissingHsnCsv } = require("../controller/gstReportController");
const uploadGuestDocMiddleware = require("../middlewares/uploadGuestDoc");
const { isAuth } = require("../middlewares/auth");
const { addTrashRoutes } = require("../controller/masterTrashController");
const requireTenantFlag = require("../middlewares/requireTenantFlag");
const { importHotelCompanies } = require("../controller/companyImportController");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

const guard = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "hotel" })];
// Delete Bill (2026-08-22, agent.md) — deliberately NO permissionKey here: checkAccess's roles
// array is only honored when no permissionKey(s) option is passed (see posRoutes.js's void route
// comment for the full explanation + where this was found). With a permissionKey, the "hotel"
// catalog's own defaultRoles (which include MANAGER) would silently override this to non-SA-only.
const superAdminOnly = [isAuth, checkAccess([ROLES.SUPER_ADMIN])];
// GST E-Invoice (2026-08-23) — Generate needs the same no-permissionKey treatment as Delete Bill
// above (a permissionKey would let the "hotel" catalog's defaultRoles silently widen this past
// SUPER_ADMIN+MANAGER); Cancel reuses superAdminOnly, matching posRoutes.js's Restaurant tiering.
const einvoiceGenerateAccess = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER])];
// Delete/Void Bill — Security Access points 3/5 (agent.md, 2026-08-28). Super Admin always has
// access (unconditional bypass); any other role needs "bill-cancel-access" explicitly granted via
// the Access Control admin page. Deliberately NOT applied to the einvoice/cancel routes below
// (those stay on superAdminOnly, untouched) — cancelling the bill and cancelling the government-
// filed IRN are different, differently-gated actions (see cancelEinvoice's own comment).
const billCancelAccess = [isAuth, checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "bill-cancel-access" })];
// Receipt Collection Register (2026-11-04, agent.md) — own permissionKey, not the blanket "hotel"
// guard above: this screen collects payment on any room-posted Restaurant/Other Services/Banquet
// bill, so a role without full Hotel access (e.g. a Restaurant-only Cashier) can still be granted
// this one permission independently from Access Control. See accessControlCatalog.js's matching
// "hotel-receipt-collection" entry.
const receiptCollectionAccess = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "hotel-receipt-collection" })];

// Floors
router.get("/floors",       ...guard, getFloors);
router.post("/floors",      ...guard, createFloor);
router.put("/floors/:id",   ...guard, updateFloor);
router.delete("/floors/:id",...guard, deleteFloor);

// Room Categories
router.get("/room-categories",       ...guard, getRoomCategories);
router.post("/room-categories",      ...guard, createRoomCategory);
router.put("/room-categories/:id",   ...guard, updateRoomCategory);
router.delete("/room-categories/:id",...guard, deleteRoomCategory);

// Bed Types
router.get("/bed-types",       ...guard, getBedTypes);
router.post("/bed-types",      ...guard, createBedType);
router.put("/bed-types/:id",   ...guard, updateBedType);
router.delete("/bed-types/:id",...guard, deleteBedType);

// Booking Types
router.get("/booking-types",       ...guard, getBookingTypes);
router.post("/booking-types",      ...guard, createBookingType);
router.put("/booking-types/:id",   ...guard, updateBookingType);
router.delete("/booking-types/:id",...guard, deleteBookingType);

// Food Plans
router.get("/food-plans",       ...guard, getFoodPlans);
router.post("/food-plans",      ...guard, createFoodPlan);
router.put("/food-plans/:id",   ...guard, updateFoodPlan);
router.delete("/food-plans/:id",...guard, deleteFoodPlan);

// Service Types
router.get("/service-types",       ...guard, getServiceTypes);
router.post("/service-types",      ...guard, createServiceType);
router.put("/service-types/:id",   ...guard, updateServiceType);
router.delete("/service-types/:id",...guard, deleteServiceType);

// Billing Instructions
router.get("/billing-instructions",       ...guard, getBillingInstructions);
router.post("/billing-instructions",      ...guard, createBillingInstruction);
router.put("/billing-instructions/:id",   ...guard, updateBillingInstruction);
router.delete("/billing-instructions/:id",...guard, deleteBillingInstruction);

// Booked Via (Third Party)
router.get("/booked-vias",       ...guard, getBookedVias);
router.post("/booked-vias",      ...guard, createBookedVia);
router.put("/booked-vias/:id",   ...guard, updateBookedVia);
router.delete("/booked-vias/:id",...guard, deleteBookedVia);

// Company Master
router.get("/companies",       ...guard, getCompanies);
router.post("/companies",      ...guard, createCompany);
router.post("/companies/import", ...guard, requireTenantFlag("menuExcelImportEnabled"), importHotelCompanies);
addTrashRoutes(router, "/companies", require("../models/hotel/HotelCompany"), [...guard, requireTenantFlag("menuExcelImportEnabled")]);
router.put("/companies/:id",   ...guard, updateCompany);
router.delete("/companies/:id",...guard, deleteCompany);

// Inventory Items
router.get("/inventory-items",        ...guard, getInventoryItems);
router.post("/inventory-items",       ...guard, createInventoryItem);
router.put("/inventory-items/:id",    ...guard, updateInventoryItem);
router.delete("/inventory-items/:id", ...guard, deleteInventoryItem);

router.get("/inventory-categories",        ...guard, getInventoryCategories);
router.post("/inventory-categories",       ...guard, createInventoryCategory);
router.put("/inventory-categories/:id",    ...guard, updateInventoryCategory);
router.delete("/inventory-categories/:id", ...guard, deleteInventoryCategory);

// Rooms
router.get("/rooms",              ...guard, getRooms);
router.post("/rooms",             ...guard, createRoom);
router.put("/rooms/:id",          ...guard, updateRoom);
router.patch("/rooms/:id/status", ...guard, updateRoomStatus);
router.delete("/rooms/:id",       ...guard, deleteRoom);

// Bookings
router.get("/bookings/guest-profile",    ...guard, getGuestProfile);
router.get("/bookings/checked-in",       ...guard, getCheckedInBookings);
router.get("/bookings/room/:roomId",     ...guard, getBookingByRoom);
router.get("/bookings",                  ...guard, getBookings);
router.post("/bookings",                 ...guard, createBooking);
router.post("/bookings/bulk",            ...guard, bulkCreateBookings);
router.put("/bookings/:id",              ...guard, updateBooking);
router.patch("/bookings/:id/add-room",      ...guard, addLinkedRoom);
router.patch("/bookings/:id/cancel-rooms",  ...guard, cancelBookingRooms);
// Room Cancellation Register (2026-09-19, agent.md, explicit request).
router.get("/room-cancellations",           ...guard, getRoomCancellations);
router.patch("/bookings/:id/transfer-room", ...guard, transferRoom);
router.patch("/bookings/:id/check-in",         ...guard, checkIn);
router.patch("/bookings/:id/no-show",          ...guard, markNoShow);
router.patch("/bookings/:id/cancel",           ...guard, cancelReservation);
router.patch("/bookings/:id/early-checkout",   ...guard, markEarlyCheckout);
router.patch("/bookings/:id/other-services",   ...guard, updateOtherServices);
router.get("/bookings/:id/restaurant-bills",   ...guard, getRestaurantBillsByBooking);
router.get("/bookings/:id/banquet-bills",      ...guard, getBanquetBillsByBooking);
// Receipt Collection Register — Partial Payment, Banquet (2026-11-03, agent.md) — standalone
// bypass, no Day End lock check by design (see collectBanquetPartialPayment's own comment).
router.patch("/banquet-bills/:id/collect-partial-payment", ...receiptCollectionAccess, collectBanquetPartialPayment);
// Receipt Collection Register — Search (2026-11-03, agent.md)
router.get("/billing/receipt-collection/search", ...receiptCollectionAccess, searchDueBillsForReceiptCollection);

// Billing
router.post("/upload/guest-doc",                 ...guard, uploadGuestDocMiddleware.single("file"), uploadGuestDoc);
router.get("/billing/next-bill-no",              ...guard, getNextHotelBillNo);
router.post("/billing/bill-printed",             ...guard, markHotelBillPrinted);
router.post("/billing/merge-bill-printed",       ...guard, markHotelMergeBillPrinted);
// Undo Bill Printed (2026-09-04, agent.md) — superAdminOnly, same "corrects a staff mistake, not
// grantable via Access Control" reasoning as tableRoutes.js's clear-bill-printed.
router.patch("/billing/bill-printed/clear",      ...superAdminOnly, clearHotelBillPrinted);
router.post("/billing/item-check-submitted",     ...guard, markItemCheckSubmitted);
router.patch("/billing/bookings/:id/split-bill-session", ...guard, saveHotelSplitBillSession);
router.patch("/billing/bookings/:id/merge-bill-session",  ...guard, saveHotelMergeBillSession);
router.post("/billing/settle",                   ...guard, settleHotelBill);
router.get("/billing/transactions",              ...guard, getHotelTransactions);
router.patch("/billing/transactions/:id/settle", ...guard, settleHotelTransaction);
router.patch("/billing/transactions/:id/settle-other-services", ...guard, settleOtherServices);
router.patch("/billing/transactions/:id/void",   ...billCancelAccess, voidHotelTransaction);
router.post("/billing/transactions/:id/einvoice",         ...einvoiceGenerateAccess, generateEinvoice);
router.patch("/billing/transactions/:id/einvoice/cancel", ...superAdminOnly, cancelEinvoice);
router.post("/billing/merge-settle",             ...guard, mergeBills);
router.post("/billing/split-settle",             ...guard, splitSettle);
router.post("/billing/isolate-rooms",            ...guard, isolateRooms);

// Walk-in Services (also serves room-tied Other Services bills — see HotelWalkInTransaction.js)
router.post("/billing/walk-in",                       ...guard, settleWalkInBill);
router.get("/billing/walk-in",                        ...guard, getWalkInTransactions);
router.patch("/billing/walk-in/:id/guest-info",       ...guard, updateWalkInGuestInfo);
router.patch("/billing/walk-in/:id/settle",           ...guard, settleOtherServiceBill);
// Receipt Collection Register — Partial Payment (2026-11-03, agent.md) — standalone bypass, no
// Day End lock check by design (see collectOtherServicePartialPayment's own comment).
router.patch("/billing/walk-in/:id/collect-partial-payment", ...receiptCollectionAccess, collectOtherServicePartialPayment);
router.patch("/billing/walk-in/:id/retag-room",       ...guard, retagWalkInRoom);

// Full Edit — Services (2026-09-19, agent.md, explicit request) — corrects an Other Services
// bill's actual line items after creation. Super Admin only, unconditionally (stricter than Room
// Bill's Full Edit, which allows Manager too) — deliberate choice, not the default `guard` tier.
router.patch("/billing/walk-in/:id/full-edit",        ...superAdminOnly, updateWalkInFullBill);
router.patch("/billing/walk-in/:id/void",             ...billCancelAccess, voidWalkInTransaction);
router.post("/billing/walk-in/:id/einvoice",          ...einvoiceGenerateAccess, generateWalkInEinvoice);
router.patch("/billing/walk-in/:id/einvoice/cancel",  ...superAdminOnly, cancelWalkInEinvoice);
router.get("/billing/other-services/by-booking/:bookingId", ...guard, getOtherServiceBillsByBooking);

// Guest / company info correction (non-financial fields only)
router.patch("/billing/transactions/:id/guest-info",  ...guard, updateTransactionGuestInfo);

// Full Edit (2026-09-11, agent.md) — Room Rate/Discount/Nights/Dates/Food Plan/Extra Bed/Pax/GST
// totals on an already-settled bill. Same guard tier as guest-info correction above.
router.patch("/billing/transactions/:id/full-edit",  ...guard, updateTransactionFullBill);

// Post-Print Bill Lockdown (2026-09-11, agent.md) — fired from the Billing Register's own Reprint
// action; same `guard` as viewing/reprinting itself (printing isn't the restricted action, editing
// is — the actual lockdown is enforced inside guest-info/full-edit/void/einvoice above).
router.patch("/billing/transactions/:id/mark-final-printed", ...guard, markFinalBillPrinted);
router.get("/billing/transactions/:id/payment-receipt",      ...guard, getPaymentReceipt);
router.patch("/billing/walk-in/:id/mark-final-printed",      ...guard, markWalkInFinalBillPrinted);

// Inventory Stock & Issuance
router.get("/inventory/stock",               ...guard, getStock);
router.post("/inventory/stock/add",          ...guard, addStock);
router.post("/inventory/checkout-usage",     ...guard, recordCheckoutUsage);
router.get("/inventory/report",              ...guard, getInventoryReport);
router.get("/inventory/booking-usage",       ...guard, getBookingUsage);

// GST Reports (2026-10-04) — company-wide GSTR-1 style reports, aggregated server-side
// (gstReportController.js): summary = all 5 reports, details = one drill-down page, export = all detail rows
router.get("/gst-reports/summary",           ...guard, getGstReportSummary);
router.get("/gst-reports/details",           ...guard, getGstReportDetails);
router.get("/gst-reports/export",            ...guard, getGstReportExport);
router.get("/gst-reports/missing-hsn-csv",  ...guard, getMissingHsnCsv);

module.exports = router;
