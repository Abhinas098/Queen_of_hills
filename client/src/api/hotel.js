import axios from '../utils/axios';

// ─── FLOORS ──────────────────────────────────────────────────────────────────

export async function fetchFloors() {
  const res = await axios.get('/api/v1/hotel/floors');
  return res?.data?.floors || [];
}

export async function createFloor(payload) {
  const res = await axios.post('/api/v1/hotel/floors', payload);
  return res?.data?.floor || {};
}

export async function updateFloor(id, payload) {
  const res = await axios.put(`/api/v1/hotel/floors/${id}`, payload);
  return res?.data?.floor || {};
}

export async function deleteFloor(id) {
  await axios.delete(`/api/v1/hotel/floors/${id}`);
  return id;
}

// ─── ROOM CATEGORIES ─────────────────────────────────────────────────────────

export async function fetchRoomCategories() {
  const res = await axios.get('/api/v1/hotel/room-categories');
  return res?.data?.roomCategories || [];
}

export async function createRoomCategory(payload) {
  const res = await axios.post('/api/v1/hotel/room-categories', payload);
  return res?.data?.roomCategory || {};
}

export async function updateRoomCategory(id, payload) {
  const res = await axios.put(`/api/v1/hotel/room-categories/${id}`, payload);
  return res?.data?.roomCategory || {};
}

export async function deleteRoomCategory(id) {
  await axios.delete(`/api/v1/hotel/room-categories/${id}`);
  return id;
}

// ─── BED TYPES ───────────────────────────────────────────────────────────────

export async function fetchBedTypes() {
  const res = await axios.get('/api/v1/hotel/bed-types');
  return res?.data?.bedTypes || [];
}

export async function createBedType(payload) {
  const res = await axios.post('/api/v1/hotel/bed-types', payload);
  return res?.data?.bedType || {};
}

export async function updateBedType(id, payload) {
  const res = await axios.put(`/api/v1/hotel/bed-types/${id}`, payload);
  return res?.data?.bedType || {};
}

export async function deleteBedType(id) {
  await axios.delete(`/api/v1/hotel/bed-types/${id}`);
  return id;
}

// ─── BOOKING TYPES ───────────────────────────────────────────────────────────

export async function fetchBookingTypes() {
  const res = await axios.get('/api/v1/hotel/booking-types');
  return res?.data?.bookingTypes || [];
}

export async function createBookingType(payload) {
  const res = await axios.post('/api/v1/hotel/booking-types', payload);
  return res?.data?.bookingType || {};
}

export async function updateBookingType(id, payload) {
  const res = await axios.put(`/api/v1/hotel/booking-types/${id}`, payload);
  return res?.data?.bookingType || {};
}

export async function deleteBookingType(id) {
  await axios.delete(`/api/v1/hotel/booking-types/${id}`);
  return id;
}

// ─── FOOD PLANS ──────────────────────────────────────────────────────────────

export async function fetchFoodPlans() {
  const res = await axios.get('/api/v1/hotel/food-plans');
  return res?.data?.foodPlans || [];
}

export async function createFoodPlan(payload) {
  const res = await axios.post('/api/v1/hotel/food-plans', payload);
  return res?.data?.foodPlan || {};
}

export async function updateFoodPlan(id, payload) {
  const res = await axios.put(`/api/v1/hotel/food-plans/${id}`, payload);
  return res?.data?.foodPlan || {};
}

export async function deleteFoodPlan(id) {
  await axios.delete(`/api/v1/hotel/food-plans/${id}`);
  return id;
}

// ─── SERVICE TYPES ────────────────────────────────────────────────────────────

export async function fetchServiceTypes() {
  const res = await axios.get('/api/v1/hotel/service-types');
  return res?.data?.serviceTypes || [];
}

export async function createServiceType(payload) {
  const res = await axios.post('/api/v1/hotel/service-types', payload);
  return res?.data?.serviceType || {};
}

export async function updateServiceType(id, payload) {
  const res = await axios.put(`/api/v1/hotel/service-types/${id}`, payload);
  return res?.data?.serviceType || {};
}

export async function deleteServiceType(id) {
  await axios.delete(`/api/v1/hotel/service-types/${id}`);
  return id;
}

// ─── BILLING INSTRUCTIONS ────────────────────────────────────────────────────

export async function fetchBillingInstructions() {
  const res = await axios.get('/api/v1/hotel/billing-instructions');
  return res?.data?.billingInstructions || [];
}

export async function createBillingInstruction(payload) {
  const res = await axios.post('/api/v1/hotel/billing-instructions', payload);
  return res?.data?.billingInstruction || {};
}

export async function updateBillingInstruction(id, payload) {
  const res = await axios.put(`/api/v1/hotel/billing-instructions/${id}`, payload);
  return res?.data?.billingInstruction || {};
}

export async function deleteBillingInstruction(id) {
  await axios.delete(`/api/v1/hotel/billing-instructions/${id}`);
  return id;
}

// ─── BOOKED VIA (THIRD PARTY) ─────────────────────────────────────────────────

export async function fetchBookedVias() {
  const res = await axios.get('/api/v1/hotel/booked-vias');
  return res?.data?.bookedVias || [];
}

export async function createBookedVia(payload) {
  const res = await axios.post('/api/v1/hotel/booked-vias', payload);
  return res?.data?.bookedVia || {};
}

export async function updateBookedVia(id, payload) {
  const res = await axios.put(`/api/v1/hotel/booked-vias/${id}`, payload);
  return res?.data?.bookedVia || {};
}

export async function deleteBookedVia(id) {
  await axios.delete(`/api/v1/hotel/booked-vias/${id}`);
  return id;
}

// ─── COMPANY MASTER ───────────────────────────────────────────────────────────

export async function fetchCompanies() {
  const res = await axios.get('/api/v1/hotel/companies');
  return res?.data?.companies || [];
}

export async function createCompany(payload) {
  const res = await axios.post('/api/v1/hotel/companies', payload);
  return res?.data?.company || {};
}

export async function updateCompany(id, payload) {
  const res = await axios.put(`/api/v1/hotel/companies/${id}`, payload);
  return res?.data?.company || {};
}

export async function deleteCompany(id) {
  await axios.delete(`/api/v1/hotel/companies/${id}`);
  return id;
}

// ─── ROOMS ───────────────────────────────────────────────────────────────────

export async function fetchRooms(params = {}) {
  const res = await axios.get('/api/v1/hotel/rooms', { params });
  return res?.data?.rooms || [];
}

export async function createRoom(payload) {
  const res = await axios.post('/api/v1/hotel/rooms', payload);
  return res?.data?.room || {};
}

export async function updateRoom(id, payload) {
  const res = await axios.put(`/api/v1/hotel/rooms/${id}`, payload);
  return res?.data?.room || {};
}

export async function deleteRoom(id) {
  await axios.delete(`/api/v1/hotel/rooms/${id}`);
  return id;
}

export async function updateRoomStatus(id, status, remark, startDate, endDate, category) {
  const res = await axios.patch(`/api/v1/hotel/rooms/${id}/status`, { status, remark, startDate, endDate, category });
  return res?.data?.room || {};
}

// ─── BOOKINGS ─────────────────────────────────────────────────────────────────

export async function fetchGuestProfile(phone) {
  const res = await axios.get('/api/v1/hotel/bookings/guest-profile', { params: { phone } });
  return res?.data || { found: false };
}

export async function fetchBookings(params = {}) {
  const res = await axios.get('/api/v1/hotel/bookings', { params });
  return res?.data?.bookings || [];
}

export async function fetchBookingByRoom(roomId) {
  const res = await axios.get(`/api/v1/hotel/bookings/room/${roomId}`);
  return res?.data?.booking || null;
}

export async function createBooking(payload) {
  const res = await axios.post('/api/v1/hotel/bookings', payload);
  return res?.data?.booking || {};
}

export async function updateBooking(id, payload) {
  const res = await axios.put(`/api/v1/hotel/bookings/${id}`, payload);
  return res?.data?.booking || {};
}

export async function addLinkedRoom(bookingId, roomId, foodPlanId = null) {
  const body = { roomId };
  if (foodPlanId) body.foodPlanId = foodPlanId;
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/add-room`, body);
  return res?.data?.booking || {};
}

export async function cancelBookingRooms(bookingId, roomIds, reason) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/cancel-rooms`, { roomIds, reason });
  return res?.data || {};
}

// Room Cancellation Register (2026-09-19, agent.md, explicit request).
export async function fetchRoomCancellations(params) {
  const res = await axios.get('/api/v1/hotel/room-cancellations', { params });
  return res?.data?.cancellations || [];
}

// ─── BILLING ─────────────────────────────────────────────────────────────────

export async function getNextHotelBillNo() {
  const res = await axios.get('/api/v1/hotel/billing/next-bill-no');
  return res?.data?.billNo || '';
}

export async function settleHotelBill(payload) {
  const res = await axios.post('/api/v1/hotel/billing/settle', payload);
  return res?.data?.transaction || {};
}

export async function markHotelBillPrinted(payload) {
  const res = await axios.post('/api/v1/hotel/billing/bill-printed', payload);
  return res?.data?.booking || {};
}

// Merge Bill's Final Bill print (Sinclairs point 35) — marks every room of every involved booking
// as "Bill Printed" on the dashboard. Room-tile flag only; no bill data is sent or stored.
export async function markHotelMergeBillPrinted(bookingIds) {
  const res = await axios.post('/api/v1/hotel/billing/merge-bill-printed', { bookingIds });
  return res?.data || {};
}

// Undo Bill Printed (2026-09-04) — Super Admin only, server-enforced (hotelMasterRoutes.js).
// Corrects an accidental Print Final Bill click by flipping the room tile(s) back to plain Occupied.
export async function clearHotelBillPrinted(bookingId) {
  const res = await axios.patch('/api/v1/hotel/billing/bill-printed/clear', { bookingId });
  return res?.data?.booking || {};
}

// Item Check performs a real, non-idempotent server mutation the moment it succeeds (inventory
// deduction + Other Services append) — this persists that fact immediately, separately from
// markHotelBillPrinted above, so closing/refreshing between Item Check and Print Final Bill can't
// cause it to be silently redone on reopen (2026-08-12, brain.md §65 follow-up).
export async function markItemCheckSubmitted(bookingId) {
  const res = await axios.post('/api/v1/hotel/billing/item-check-submitted', { bookingId });
  return res?.data?.booking || {};
}

// Persists HotelSplitDialog's "Split Billing Within Room" in-progress session (payers, drawn
// bill numbers, printed/paid status) so closing before finishing every payer no longer loses
// already-printed bill numbers (2026-08-12, brain.md §65 follow-up). Pass session: null to clear.
export async function saveHotelSplitBillSession(bookingId, session) {
  const res = await axios.patch(`/api/v1/hotel/billing/bookings/${bookingId}/split-bill-session`, { session });
  return res?.data?.booking || {};
}

// Same idea as saveHotelSplitBillSession above, for HotelMergeBillDialog (selected rooms/
// bookings, payment config, drawn bill number). Pass session: null to clear.
export async function saveHotelMergeBillSession(bookingId, session) {
  const res = await axios.patch(`/api/v1/hotel/billing/bookings/${bookingId}/merge-bill-session`, { session });
  return res?.data?.booking || {};
}

export async function fetchHotelTransactions(params = {}) {
  const res = await axios.get('/api/v1/hotel/billing/transactions', { params });
  return res?.data?.transactions || [];
}

export async function settleHotelTransaction(id, paymentMethod, details = {}) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/settle`, { paymentMethod, ...details });
  return res?.data?.transaction || {};
}

// Delete Bill (2026-08-22, agent.md) — Super Admin only, enforced server-side.
export async function voidHotelTransaction(id, reason) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/void`, { reason });
  return res?.data?.transaction || {};
}

// GST E-Invoice (2026-08-23) — manual, per-bill action (never automatic at checkout). Only ever
// callable on a bill that already has a customer GSTIN AND zero Other Services (server rejects
// otherwise — see hotelBillingController.generateEinvoice's comment on the Other-Services gap).
export async function generateHotelEinvoice(id, einvoiceUserId, einvoicePassword) {
  const res = await axios.post(`/api/v1/hotel/billing/transactions/${id}/einvoice`, { einvoiceUserId, einvoicePassword });
  return res?.data?.transaction || {};
}

// Reason is mandatory server-side; server also enforces NIC's 24-hour cancellation window.
export async function cancelHotelEinvoice(id, reason, einvoiceUserId, einvoicePassword) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/einvoice/cancel`, { reason, einvoiceUserId, einvoicePassword });
  return res?.data?.transaction || {};
}

export async function voidWalkInTransaction(id, reason) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/void`, { reason });
  return res?.data?.transaction || {};
}

// GST E-Invoice for Other Services (2026-08-23) — same manual, per-bill convention as
// generateHotelEinvoice above, but unlike accommodation's Other Services this bill type already
// carries a SAC code per service, so it isn't blocked.
export async function generateWalkInEinvoice(id, einvoiceUserId, einvoicePassword) {
  const res = await axios.post(`/api/v1/hotel/billing/walk-in/${id}/einvoice`, { einvoiceUserId, einvoicePassword });
  return res?.data?.transaction || {};
}

export async function cancelWalkInEinvoice(id, reason, einvoiceUserId, einvoicePassword) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/einvoice/cancel`, { reason, einvoiceUserId, einvoicePassword });
  return res?.data?.transaction || {};
}

export async function settleOtherServices(id, paymentMethod, details = {}) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/settle-other-services`, { paymentMethod, ...details });
  return res?.data?.transaction || {};
}

export async function updateOtherServices(bookingId, services) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/other-services`, { services });
  return res?.data?.booking || {};
}

export async function appendOtherServices(bookingId, services) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/other-services`, { services, append: true });
  return res?.data?.booking || {};
}

export async function settleWalkInBill(payload) {
  const res = await axios.post('/api/v1/hotel/billing/walk-in', payload);
  return res?.data?.transaction || {};
}

export async function fetchWalkInTransactions(params = {}) {
  const res = await axios.get('/api/v1/hotel/billing/walk-in', { params });
  return res?.data?.transactions || [];
}

export async function checkInBooking(bookingId, payload = {}) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/check-in`, payload);
  return res?.data?.booking || {};
}

export async function markNoShowBooking(bookingId, remark = '', charges = 0, bookedVia = undefined, thirdPartyCharges = 0) {
  const body = { remark, charges, thirdPartyCharges };
  if (bookedVia !== undefined) body.bookedVia = bookedVia;
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/no-show`, body);
  return res?.data?.booking || {};
}

export async function markEarlyCheckoutBooking(bookingId, newDepartureDate, remark = '', charges = 0) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/early-checkout`, { newDepartureDate, remark, charges });
  return res?.data?.booking || {};
}

export async function cancelReservation(bookingId, remark = '') {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/cancel`, { remark });
  return res?.data?.booking || {};
}

export async function transferRoom(bookingId, { newRoomId, fromRoomId, type, remark, shiftDate, shiftDepartureDate }) {
  const res = await axios.patch(`/api/v1/hotel/bookings/${bookingId}/transfer-room`, {
    newRoomId,
    fromRoomId,
    type,
    remark,
    shiftDate,
    shiftDepartureDate
  });
  return res?.data || {};
}

export async function uploadGuestDoc(file) {
  const form = new FormData();
  form.append('file', file);
  const res = await axios.post('/api/v1/hotel/upload/guest-doc', form, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return res?.data || {};
}

export async function patchTransactionGuestInfo(id, payload) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/guest-info`, payload);
  return res?.data?.transaction || {};
}

// Full Edit (2026-09-11, agent.md) — Room Rate/Discount/Nights/Dates/Food Plan/Extra Bed/Pax and
// derived GST/total figures on an already-settled bill.
export async function patchTransactionFullBill(id, payload) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/full-edit`, payload);
  return res?.data?.transaction || {};
}

export async function patchWalkInGuestInfo(id, payload) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/guest-info`, payload);
  return res?.data?.transaction || {};
}

// Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, fire-and-forget from the Billing
// Register's Reprint action; callers should not await/block printing on this.
export async function markTransactionFinalPrinted(id) {
  const res = await axios.patch(`/api/v1/hotel/billing/transactions/${id}/mark-final-printed`);
  return res?.data?.transaction || {};
}
export async function markWalkInTransactionFinalPrinted(id) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/mark-final-printed`);
  return res?.data?.transaction || {};
}
export async function getPaymentReceipt(transactionId) {
  const res = await axios.get(`/api/v1/hotel/billing/transactions/${transactionId}/payment-receipt`);
  return res?.data?.receipt || null;
}

export async function fetchOtherServiceBillsByBooking(bookingId) {
  const res = await axios.get(`/api/v1/hotel/billing/other-services/by-booking/${bookingId}`);
  return res?.data?.transactions || [];
}

// Cheque/Split Payment (2026-09-05, agent.md) — `details` also accepts `chequeDetails` and
// `splitPayments` now, matching HotelWalkInTransaction's schema; this function already forwards
// whatever's in `details` as-is, so no signature change needed here.
export async function settleOtherServiceBill(id, paymentMethod, details = {}) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/settle`, { paymentMethod, ...details });
  return res?.data?.transaction || {};
}

// "Change Room" correction (2026-07-10) — mirrors retagTransactionRoom (api/restaurant.js). Only
// moves which room a bill is linked to; never touches paymentMethod/postToRoom/amounts.
export async function retagWalkInRoom(id, { hotelBookingId, hotelRoomNumber, guestName, clearRoom }) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/retag-room`, {
    hotelBookingId,
    hotelRoomNumber,
    guestName,
    clearRoom
  });
  return res?.data?.transaction || {};
}

// Full Edit — Services (2026-09-19, agent.md) — corrects an Other Services bill's actual line
// items after creation. Super Admin only (server-enforced route guard).
export async function updateWalkInFullBill(id, payload) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${id}/full-edit`, payload);
  return res?.data?.transaction || {};
}

// ─── INVENTORY ITEMS ─────────────────────────────────────────────────────────

export async function fetchInventoryItems() {
  const res = await axios.get('/api/v1/hotel/inventory-items');
  return res?.data?.inventoryItems || [];
}

export async function createInventoryItem(payload) {
  const res = await axios.post('/api/v1/hotel/inventory-items', payload);
  return res?.data?.inventoryItem || {};
}

export async function updateInventoryItem(id, payload) {
  const res = await axios.put(`/api/v1/hotel/inventory-items/${id}`, payload);
  return res?.data?.inventoryItem || {};
}

export async function deleteInventoryItem(id) {
  await axios.delete(`/api/v1/hotel/inventory-items/${id}`);
  return id;
}

// ─── INVENTORY CATEGORIES ────────────────────────────────────────────────────

export async function fetchInventoryCategories() {
  const res = await axios.get('/api/v1/hotel/inventory-categories');
  return res?.data?.inventoryCategories || [];
}

export async function createInventoryCategory(payload) {
  const res = await axios.post('/api/v1/hotel/inventory-categories', payload);
  return res?.data?.inventoryCategory || {};
}

export async function updateInventoryCategory(id, payload) {
  const res = await axios.put(`/api/v1/hotel/inventory-categories/${id}`, payload);
  return res?.data?.inventoryCategory || {};
}

export async function deleteInventoryCategory(id) {
  await axios.delete(`/api/v1/hotel/inventory-categories/${id}`);
  return id;
}

// ─── INVENTORY STOCK LEDGER / CHECKOUT USAGE ─────────────────────────────────

export async function fetchInventoryStock() {
  const res = await axios.get('/api/v1/hotel/inventory/stock');
  return res?.data?.stock || [];
}

export async function addInventoryStock(payload) {
  const res = await axios.post('/api/v1/hotel/inventory/stock/add', payload);
  return res?.data?.batch || {};
}

// Records the single Item Check step done at checkout — decrements stock for every
// item (consumed or not) and returns `charges` (not-consumed items with a price > 0)
// for the caller to append as Other Services on the same bill.
export async function recordInventoryCheckoutUsage(payload) {
  const res = await axios.post('/api/v1/hotel/inventory/checkout-usage', payload);
  return res?.data || { usage: null, charges: [] };
}

export async function fetchInventoryReport(params = {}) {
  const res = await axios.get('/api/v1/hotel/inventory/report', { params });
  return res?.data || { stockSummary: [], chargedRows: [] };
}

// Per-stay running total — how much of each item is already in the room for this guest,
// combining housekeeping's pre-checkin restock + this booking's own mid-stay additions
// (2026-11-18). Returns { totals, history } — history entries are tagged restock/guest-request.
export async function fetchBookingInventoryUsage({ bookingId, roomId } = {}) {
  const res = await axios.get('/api/v1/hotel/inventory/booking-usage', { params: { bookingId, roomId } });
  return res?.data || { totals: {}, history: [] };
}

// ─── HOTEL + RESTAURANT INTEGRATION ─────────────────────────────────────────

export async function fetchCheckedInBookings() {
  const res = await axios.get('/api/v1/hotel/bookings/checked-in');
  return res?.data?.bookings || [];
}

export async function fetchRestaurantBillsByBooking(bookingId, folio = false) {
  const url = folio
    ? `/api/v1/hotel/bookings/${bookingId}/restaurant-bills?folio=true`
    : `/api/v1/hotel/bookings/${bookingId}/restaurant-bills`;
  const res = await axios.get(url);
  return res?.data?.transactions || [];
}

export async function fetchBanquetBillsByBooking(bookingId, folio = false) {
  const url = folio ? `/api/v1/hotel/bookings/${bookingId}/banquet-bills?folio=true` : `/api/v1/hotel/bookings/${bookingId}/banquet-bills`;
  const res = await axios.get(url);
  return res?.data?.bills || [];
}

export async function fetchCheckedInBookingsFull(params = {}) {
  const res = await axios.get('/api/v1/hotel/bookings', { params: { status: 'checkedIn', ...params } });
  return res?.data?.bookings || [];
}

// Reprint's per-room breakdown (2026-08-23, agent.md) — the ORIGINAL booking, regardless of
// current status (checked out or not), fully populated with linkedRooms/ratePeriods/foodPlan.
// getBookingByRoom can't be reused here — it deliberately only matches a CURRENT (reservation/
// checkedIn) booking, so a checked-out booking returns null there.
export async function fetchBookingById(bookingId) {
  const res = await axios.get('/api/v1/hotel/bookings', { params: { id: bookingId } });
  return res?.data?.bookings?.[0] || null;
}

export async function mergeSettleHotelBills(payload) {
  const res = await axios.post('/api/v1/hotel/billing/merge-settle', payload);
  return res?.data?.transaction || {};
}

export async function splitSettleHotelBill(payload) {
  const res = await axios.post('/api/v1/hotel/billing/split-settle', payload);
  return res?.data?.transactions || [];
}

export async function isolateRooms(payload) {
  const res = await axios.post('/api/v1/hotel/billing/isolate-rooms', payload);
  return res?.data || {};
}

// ─── GST REPORTS (2026-10-04) ────────────────────────────────────────────────
// Aggregated server-side (gstReportController.js). params: { dateFrom, dateTo, party?, vchType?, fresh? }
export async function fetchGstReportSummary(params) {
  const res = await axios.get('/api/v1/hotel/gst-reports/summary', { params });
  return res?.data || {};
}

// One page of B2C / Nil Rated drill-down vouchers. params also: { kind, key, page, limit } (limit 0 = all)
export async function fetchGstReportDetails(params) {
  const res = await axios.get('/api/v1/hotel/gst-reports/details', { params });
  return res?.data || {};
}

// Every drill-down row, for the Excel workbook only.
export async function fetchGstReportExport(params) {
  const res = await axios.get('/api/v1/hotel/gst-reports/export', { params });
  return res?.data || {};
}

export async function fetchMissingHsnCsv() {
  const res = await axios.get('/api/v1/hotel/gst-reports/missing-hsn-csv', { responseType: 'blob' });
  return res.data;
}

// ─── RECEIPT COLLECTION REGISTER (2026-11-03, agent.md) ──────────────────────
// Standalone screen: search any postToRoom bill (Restaurant/Other Services/Banquet) across every
// booking and collect a partial or full receipt against it, independent of its folio/Day End lock.
export async function searchReceiptCollectionBills(q) {
  const res = await axios.get('/api/v1/hotel/billing/receipt-collection/search', { params: { q } });
  return res?.data?.bills || [];
}

export async function collectRestaurantPartialPayment(txId, payload) {
  const res = await axios.patch(`/api/v1/pos/transactions/${txId}/collect-partial-payment`, payload);
  return res?.data;
}

export async function collectOtherServicePartialPayment(txId, payload) {
  const res = await axios.patch(`/api/v1/hotel/billing/walk-in/${txId}/collect-partial-payment`, payload);
  return res?.data;
}

export async function collectBanquetPartialPayment(billId, payload) {
  const res = await axios.patch(`/api/v1/hotel/banquet-bills/${billId}/collect-partial-payment`, payload);
  return res?.data;
}

// Company Master Excel Import (Super Admin switch menuExcelImportEnabled). `rows` come from the sheet.
export async function importHotelCompanyRows(rows, updateExisting = false) {
  const response = await axios.post('/api/v1/hotel/companies/import', { rows, updateExisting });
  return response?.data?.data;
}
