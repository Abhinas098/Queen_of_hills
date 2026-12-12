import axios from '../utils/axios';

function buildPrepTimeLabel(item = {}) {
  if (item.prepTimeLabel) return item.prepTimeLabel;
  if (Number.isFinite(Number(item.prepTimeMinutes)) && Number(item.prepTimeMinutes) > 0) {
    return `${Number(item.prepTimeMinutes)} min`;
  }
  return '';
}

function resolveMenuImage(item = {}) {
  if (item.primaryImageUrl) return item.primaryImageUrl;
  if (item.imageUrl) return item.imageUrl;
  if (item.image) return item.image;

  const primaryImage = Array.isArray(item.images)
    ? item.images.find((entry) => entry?.isPrimary && (entry?.url || entry?.asset?.source?.secureUrl || entry?.asset?.source?.url))
    : null;

  if (primaryImage?.url) return primaryImage.url;
  if (primaryImage?.asset?.source?.secureUrl) return primaryImage.asset.source.secureUrl;
  if (primaryImage?.asset?.source?.url) return primaryImage.asset.source.url;

  const firstImage = Array.isArray(item.images)
    ? item.images.find((entry) => entry?.url || entry?.asset?.source?.secureUrl || entry?.asset?.source?.url)
    : null;
  if (firstImage?.url) return firstImage.url;
  if (firstImage?.asset?.source?.secureUrl) return firstImage.asset.source.secureUrl;
  if (firstImage?.asset?.source?.url) return firstImage.asset.source.url;

  return '';
}

export function normalizeMenuItem(item = {}) {
  return {
    ...item,
    id: item._id || item.id,
    image: resolveMenuImage(item),
    prepTime: buildPrepTimeLabel(item),
    prepTimeLabel: buildPrepTimeLabel(item)
  };
}

export function normalizeStaffMember(item = {}) {
  return {
    ...item,
    id: item._id || item.id
  };
}

export function normalizeTable(item = {}) {
  // Prefer the reservations array; fall back to legacy single `reservation` field
  let reservations = Array.isArray(item.reservations) ? item.reservations : [];
  if (reservations.length === 0 && item.reservation?.name) {
    reservations = [item.reservation];
  }
  return {
    ...item,
    id: item._id || item.id,
    guests: Number(item.guestsCurrent ?? item.guests ?? 0) || 0,
    guestsCurrent: Number(item.guestsCurrent ?? item.guests ?? 0) || 0,
    mergedWith: (item.mergedWith || []).map((entry) => entry?._id || entry?.id || entry),
    mergedTableNames: (item.mergedWith || []).map((entry) => entry?.name || '').filter(Boolean),
    // A list read gives names and status; some write answers give only the ids.
    assignedWaiters: (item.assignedWaiters || []).map((entry) =>
      typeof entry === 'string' ? { id: entry, name: '' } : { id: entry._id || entry.id, name: entry.name || '', status: entry.status }
    ),
    reservations
  };
}

export function normalizeOrderItem(item = {}) {
  return {
    ...item,
    id: item._id || item.id,
    itemId: item.itemId || item.menuItem?._id || item.menuItem || item._id,
    prepTime: item.prepTimeLabel || '',
    prepTimeLabel: item.prepTimeLabel || ''
  };
}

export function normalizeOrder(item = {}) {
  return {
    ...item,
    id: item._id || item.id,
    tableId: item.table?._id || item.table || null,
    waiter: item.waiter?._id || item.waiter || '',
    items: (item.items || []).map(normalizeOrderItem)
  };
}

export function normalizeKitchenTicket(item = {}) {
  return {
    ...item,
    id: item._id || item.id,
    tableId: item.table?._id || item.table || item.tableId || null,
    items: (item.items || []).map((entry) => ({
      ...entry,
      id: entry._id || entry.id,
      itemId: entry.itemId || entry.menuItem?._id || entry.menuItem || entry._id,
      prepTime: entry.prepTimeLabel || '',
      prepTimeLabel: entry.prepTimeLabel || ''
    }))
  };
}

// A refusal such as 403 (no permission, or the module is off) means there is nothing to show. No
// answer, a timeout, the rate limit or a server error is temporary, so the old data must be kept.
const isTemporaryFailure = (result) => {
  if (result.status === 'fulfilled') return false;
  const status = Number(result.reason?.status);
  return !status || status === 408 || status === 429 || status >= 500;
};

// undefined = failed for now; the store keeps what it has.
const readList = (result, normalize) => {
  if (isTemporaryFailure(result)) return undefined;
  const rows = result.status === 'fulfilled' ? result.value?.data?.data || [] : [];
  return rows.map(normalize);
};

const withId = (entry) => ({ ...entry, id: entry._id || entry.id });

// The menu and its masters. Only menu screens change these, so order, table and bill actions do
// not need to download them again.
// The server answers the menu with an ETag that changes only when the menu or its masters do. When it
// is the one already in the store, the menu is not read through again (parsing and normalising a large
// menu on every refresh was a cost of its own).
let lastMenuEtag = '';

// haveMenu: the store already holds a menu, so an unchanged one need not be read through again.
export async function fetchRestaurantCatalog({ haveMenu = false } = {}) {
  const [menuRes, stationsRes, rateCategoriesRes, stockGroupsRes] = await Promise.allSettled([
    axios.get('/api/v1/menu'),
    axios.get('/api/v1/menu/stations'),
    axios.get('/api/v1/menu/rate-categories'),
    axios.get('/api/v1/menu/stock-groups')
  ]);

  const etag = menuRes.status === 'fulfilled' ? menuRes.value?.headers?.etag || '' : '';
  const menuUnchanged = haveMenu && Boolean(etag) && etag === lastMenuEtag;
  if (menuRes.status === 'fulfilled') lastMenuEtag = etag;
  else if (!isTemporaryFailure(menuRes)) lastMenuEtag = '';

  return {
    menuItems: menuUnchanged ? undefined : readList(menuRes, normalizeMenuItem),
    menuUnchanged,
    printStations: readList(stationsRes, withId),
    rateCategories: readList(rateCategoriesRes, withId),
    stockGroups: readList(stockGroupsRes, withId),
    catalogFailed: [menuRes, stationsRes, rateCategoriesRes, stockGroupsRes].some(isTemporaryFailure)
  };
}

// Only what another device changes during service, for the live updates.
export async function fetchRestaurantLive() {
  const [tablesRes, ordersRes, kitchenRes] = await Promise.allSettled([
    axios.get('/api/v1/tables'),
    axios.get('/api/v1/orders', { params: { active: 'true' } }),
    axios.get('/api/v1/kitchen')
  ]);

  return {
    tables: readList(tablesRes, normalizeTable),
    orders: readList(ordersRes, normalizeOrder),
    kitchenTickets: readList(kitchenRes, normalizeKitchenTicket),
    operationsFailed: [tablesRes, ordersRes, kitchenRes].some(isTemporaryFailure)
  };
}

// What changes during service.
export async function fetchRestaurantOperations() {
  // /pos/summary is not read here: no web screen shows it (state.restaurant.posSummary keeps its
  // default), and it adds up every paid bill the restaurant ever made.
  const [tablesRes, staffRes, ordersRes, kitchenRes] = await Promise.allSettled([
    axios.get('/api/v1/tables'),
    axios.get('/api/v1/staff'),
    axios.get('/api/v1/orders', { params: { active: 'true' } }),
    axios.get('/api/v1/kitchen')
  ]);

  return {
    tables: readList(tablesRes, normalizeTable),
    staffMembers: readList(staffRes, normalizeStaffMember),
    orders: readList(ordersRes, normalizeOrder),
    kitchenTickets: readList(kitchenRes, normalizeKitchenTicket),
    operationsFailed: [tablesRes, staffRes, ordersRes, kitchenRes].some(isTemporaryFailure)
  };
}

export async function fetchRestaurantSnapshot({ onOperations, ...options } = {}) {
  const operationsRequest = fetchRestaurantOperations().then((operations) => {
    onOperations?.(operations);
    return operations;
  });
  const [catalog, operations] = await Promise.all([fetchRestaurantCatalog(options), operationsRequest]);
  return { ...catalog, ...operations };
}

// Targeted resume fetch (2026-08-14) — Split Bill's resumeOrStartSplitBill needs a FRESH read of
// just one table's splitBillSession plus its own current orders before deciding resume-vs-fresh
// (brain.md §65 follow-up #3). It was reusing fetchRestaurantSnapshot() above for this — 8 parallel
// endpoints covering the ENTIRE tenant's menu/staff/kitchen/pos-summary/etc., including
// GET /api/v1/orders completely unfiltered (every order ever placed, no date bound, no limit,
// sorted + double-populated). That's fine as the one-time full page-load fetch it was designed
// for, but firing it again just to check one table took 5-6+ seconds on a tenant with real order
// history — reported live (2026-08-14) as the "Resuming Split Bill…" overlay (added same session)
// sitting on screen far too long. Both endpoints here already exist and already support exactly
// this narrower query (GET /api/v1/tables/:id, GET /api/v1/orders?table=<id>) — no server changes
// needed, just stop going through the everything-at-once snapshot for a single-table read.
export async function fetchTableWithOrders(tableId) {
  const [tableRes, ordersRes] = await Promise.allSettled([
    axios.get(`/api/v1/tables/${tableId}`),
    axios.get('/api/v1/orders', { params: { table: tableId, active: 'true' } })
  ]);
  const table = tableRes.status === 'fulfilled' ? normalizeTable(tableRes.value?.data?.data || {}) : null;
  const orders = ordersRes.status === 'fulfilled' ? (ordersRes.value?.data?.data || []).map(normalizeOrder) : [];
  return { table, orders };
}

// Single-table refresh (2026-09-16, agent.md) — createRestaurantOrder/updateRestaurantOrder used
// to always follow up with a full fetchRestaurantData() snapshot refresh, which bc076f3 removed
// (0ms optimistic UI rework) without replacing it with anything that keeps state.tables current.
// Server-side, every order create/update already runs recalculateTableTotals(order.table)
// (orderController.js), which can flip that table's status (e.g. a Reserved table's first empty
// order silently recalculates it to "Available") — with nothing refreshing state.tables, the
// client kept showing the table's PRE-order status forever, so a Reserved table's card never
// transitioned and every tap re-entered the same "start a fresh order" branch instead of
// continuing the one just created. This is the cheap, single-table equivalent of the old
// fetchRestaurantData() call — only the one affected table, not the whole snapshot.
export async function fetchTableById(tableId) {
  const response = await axios.get(`/api/v1/tables/${tableId}`);
  return normalizeTable(response?.data?.data || {});
}

// All-tables-only fetch (2026-09-26, Point 22 Option B — BillingRegister.jsx's "Payment Pending"
// section needs to read billPrinted/billDraft/mergedWith/splitBillSession off every table). Same
// lesson as fetchTableWithOrders' own comment above (2026-08-14) — reusing the full
// fetchRestaurantSnapshot() (8 parallel endpoints, unfiltered full order history) just to read
// table flags on a page that has nothing else to do with menu/staff/kitchen/pos-summary data would
// be the same wasteful full-snapshot-for-a-narrow-need mistake that fix corrected.
export async function fetchTablesList() {
  const response = await axios.get('/api/v1/tables');
  return (response?.data?.data || []).map(normalizeTable);
}

export async function createMenuItem(payload) {
  const response = await axios.post('/api/v1/menu', payload);
  // The server answers success even when it saves nothing; the reason is in `skipped`.
  if (response?.data?.createdCount === 0) {
    const reason = response.data.skipped?.[0]?.reason || 'The menu item was not saved';
    // Same shape as other API errors, which reject with the response body.
    throw Object.assign(new Error(reason), {
      message: reason === 'Duplicate slug' ? 'A menu item with this name already exists' : reason
    });
  }
  const created = Array.isArray(response?.data?.data) ? response.data.data[0] || {} : response?.data?.data || {};
  return normalizeMenuItem(created);
}

export async function uploadMenuImageAsset(file) {
  const formData = new FormData();
  formData.append('images', file);
  formData.append('folder', 'menu');
  formData.append('category', 'menu');
  formData.append('isPublic', 'true');
  formData.append('name', file?.name || 'menu-image');

  const response = await axios.post('/api/v1/images/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data'
    }
  });

  const asset = response?.data?.data?.[0] || null;
  return {
    id: asset?._id || asset?.id || '',
    url: asset?.source?.secureUrl || asset?.source?.url || ''
  };
}

export async function updateMenuItemById(id, payload) {
  const response = await axios.put(`/api/v1/menu/${id}`, payload);
  return normalizeMenuItem(response?.data?.data || {});
}

export async function deleteMenuItem(id) {
  await axios.delete(`/api/v1/menu/${id}`);
  return id;
}

export async function toggleMenuStock(id) {
  const response = await axios.patch(`/api/v1/menu/${id}/toggle-stock`);
  return normalizeMenuItem(response?.data?.data || {});
}

export async function createPrintStation(payload) {
  const response = await axios.post('/api/v1/menu/stations', payload);
  const s = response?.data?.data || {};
  return { ...s, id: s._id || s.id };
}

export async function updatePrintStationById(id, payload) {
  const response = await axios.put(`/api/v1/menu/stations/${id}`, payload);
  const s = response?.data?.data || {};
  return { ...s, id: s._id || s.id };
}

export async function deletePrintStationById(id) {
  await axios.delete(`/api/v1/menu/stations/${id}`);
  return id;
}

export async function createRateCategory(payload) {
  const response = await axios.post('/api/v1/menu/rate-categories', payload);
  const c = response?.data?.data || {};
  return { ...c, id: c._id || c.id };
}

export async function updateRateCategoryById(id, payload) {
  const response = await axios.put(`/api/v1/menu/rate-categories/${id}`, payload);
  const c = response?.data?.data || {};
  return { ...c, id: c._id || c.id };
}

export async function deleteRateCategoryById(id) {
  await axios.delete(`/api/v1/menu/rate-categories/${id}`);
  return id;
}

export async function createStockGroup(payload) {
  const response = await axios.post('/api/v1/menu/stock-groups', payload);
  const g = response?.data?.data || {};
  return { ...g, id: g._id || g.id };
}

export async function updateStockGroupById(id, payload) {
  const response = await axios.put(`/api/v1/menu/stock-groups/${id}`, payload);
  const g = response?.data?.data || {};
  return { ...g, id: g._id || g.id };
}

export async function deleteStockGroupById(id) {
  await axios.delete(`/api/v1/menu/stock-groups/${id}`);
  return id;
}

export async function getNextEmpId() {
  const response = await axios.get('/api/v1/staff/next-emp-id');
  return response?.data?.empId || 'EMP001';
}

export async function createStaffMember(payload) {
  const response = await axios.post('/api/v1/staff', payload);
  return normalizeStaffMember(response?.data?.data || {});
}

export async function updateStaffMember(id, payload) {
  const response = await axios.put(`/api/v1/staff/${id}`, payload);
  return normalizeStaffMember(response?.data?.data || {});
}

export async function deleteStaffMember(id) {
  await axios.delete(`/api/v1/staff/${id}`);
  return id;
}

export async function fetchDesignations() {
  const response = await axios.get('/api/v1/staff/designations');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createDesignation(payload) {
  const response = await axios.post('/api/v1/staff/designations', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateDesignationById(id, payload) {
  const response = await axios.put(`/api/v1/staff/designations/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteDesignationById(id) {
  await axios.delete(`/api/v1/staff/designations/${id}`);
  return id;
}

export async function createOrder(payload) {
  const response = await axios.post('/api/v1/orders', payload);
  return normalizeOrder(response?.data?.data || {});
}

export async function updateOrder(id, payload) {
  const response = await axios.put(`/api/v1/orders/${id}`, payload);
  return normalizeOrder(response?.data?.data || {});
}

export async function updateOrderStatus(id, payload) {
  const response = await axios.patch(`/api/v1/orders/${id}/status`, payload);
  return normalizeOrder(response?.data?.data || {});
}

// Kitchen notes of an order's items ({ [itemId]: text }), saved so a KOT reprint shows them.
export async function updateOrderItemNotes(id, notes) {
  await axios.patch(`/api/v1/orders/${id}/item-notes`, { notes });
}

export async function cancelOrder(id, payload) {
  const response = await axios.patch(`/api/v1/orders/${id}/cancel`, payload);
  return normalizeOrder(response?.data?.data || {});
}

// Single Item Cancel (2026-08-10) — cancels ONE item on an already-confirmed order, not the
// whole order/KOT. Same response shape as cancelOrder above (the updated order document).
export async function cancelOrderItem(orderId, itemId, reason) {
  const response = await axios.patch(`/api/v1/orders/${orderId}/items/${itemId}/cancel`, { reason });
  return normalizeOrder(response?.data?.data || {});
}

export async function deleteOrder(id) {
  await axios.delete(`/api/v1/orders/${id}`);
  return id;
}

export async function reserveTable(id, payload) {
  const response = await axios.patch(`/api/v1/tables/${id}/reserve`, payload);
  return normalizeTable(response?.data?.data || {});
}

export async function removeReservation(tableId, reservationId, action) {
  const params = action ? `?action=${action}` : '';
  const response = await axios.delete(`/api/v1/tables/${tableId}/reservations/${reservationId}${params}`);
  return normalizeTable(response?.data?.data || {});
}

export async function fetchTableWaiters() {
  const response = await axios.get('/api/v1/tables/waiters');
  return response?.data?.data || { waiters: [], me: null };
}

// Food the kitchen has finished for the logged-in waiter's tables.
export async function fetchReadyForMe() {
  const response = await axios.get('/api/v1/tables/ready');
  return response?.data?.data || [];
}

export async function createTable(payload) {
  const response = await axios.post('/api/v1/tables', payload);
  return normalizeTable(response?.data?.data || {});
}

export async function updateTable(id, payload) {
  const response = await axios.put(`/api/v1/tables/${id}`, payload);
  return normalizeTable(response?.data?.data || {});
}

export async function deleteTable(id) {
  await axios.delete(`/api/v1/tables/${id}`);
  return id;
}

export async function clearTable(id) {
  const response = await axios.patch(`/api/v1/tables/${id}/clear`);
  return normalizeTable(response?.data?.data || {});
}

export async function updateTableStatus(id, payload) {
  const response = await axios.patch(`/api/v1/tables/${id}/status`, payload);
  return normalizeTable(response?.data?.data || {});
}

export async function markTableBillPrinted(id, payload) {
  const response = await axios.patch(`/api/v1/tables/${id}/bill-printed`, payload);
  return normalizeTable(response?.data?.data || {});
}

// Undo Bill Printed (2026-09-04) — Super Admin only, server-enforced (tableRoutes.js). Corrects an
// accidental Print Final Bill click by flipping the tile back to plain Occupied.
export async function clearTableBillPrinted(id) {
  const response = await axios.patch(`/api/v1/tables/${id}/clear-bill-printed`);
  return normalizeTable(response?.data?.data || {});
}

// Persists a just-drawn bill number onto the table immediately (well before Print Final Bill is
// ever clicked) so ProcessPaymentDialog can reuse it on reopen instead of drawing a new one off
// the shared sequence every time — see brain.md §26.7.
export async function saveTableDiscountDraft(id, draft) {
  await axios.patch(`/api/v1/tables/${id}/discount-draft`, { draft });
}

export async function reserveTableBillNo(id, billNo, billPart = '') {
  const response = await axios.patch(`/api/v1/tables/${id}/reserved-bill-no`, { billNo, billPart });
  return normalizeTable(response?.data?.data || {});
}

// Persists SplitBillDialog's whole in-progress session (mode, per-bill config, drawn bill
// numbers, printed/paid status) onto the table — brain.md §65 follow-up. Pass session: null to
// clear (done once the whole split completes, or when a stale session is detected on reopen).
export async function saveSplitBillSession(id, session) {
  const response = await axios.patch(`/api/v1/tables/${id}/split-bill-session`, { session });
  return normalizeTable(response?.data?.data || {});
}

export async function createKitchenTicket(payload) {
  const response = await axios.post('/api/v1/kitchen', payload);
  return normalizeKitchenTicket(response?.data?.data || {});
}

export async function updateKitchenTicket(id, payload) {
  const response = await axios.put(`/api/v1/kitchen/${id}`, payload);
  return normalizeKitchenTicket(response?.data?.data || {});
}

export async function updateKitchenTicketStatus(id, payload) {
  const response = await axios.patch(`/api/v1/kitchen/${id}/status`, payload);
  return normalizeKitchenTicket(response?.data?.data || {});
}

export async function deleteKitchenTicket(id) {
  await axios.delete(`/api/v1/kitchen/${id}`);
  return id;
}

// Separate food and bar bills: divides the table's orders and says what each bill covers.
export async function separateTableBills(tableId) {
  const response = await axios.post(`/api/v1/pos/tables/${tableId}/separate-bills`);
  return response?.data?.data;
}

export async function checkoutOrder(orderId, payload) {
  const response = await axios.post('/api/v1/pos/checkout', { orderId, ...payload });
  return response?.data?.data || {};
}

export async function splitCheckoutOrder(orderId, bills, provisional = false) {
  // provisional: true = Split Bill "Print All" — save the printed bills as pending rows only, the
  // order/table stay open (server: posController.splitCheckout).
  const response = await axios.post('/api/v1/pos/split-checkout', { orderId, bills, ...(provisional ? { provisional: true } : {}) });
  return response?.data?.data || [];
}

export async function standaloneCheckoutOrder(payload) {
  const response = await axios.post('/api/v1/pos/standalone-checkout', payload);
  return response?.data?.data || {};
}

export async function fetchRoomServicePending() {
  const response = await axios.get('/api/v1/orders/room-service-pending');
  return response?.data?.data || [];
}

export async function fetchNextBillNo({ isBar = false } = {}) {
  const response = await axios.get('/api/v1/pos/next-bill-no', { params: isBar ? { isBar: true } : undefined });
  return response?.data?.billNo || '';
}

export async function fetchCompanyLookup({ gstin = '', phone = '' } = {}) {
  const response = await axios.get('/api/v1/pos/company-lookup', { params: { gstin, phone } });
  return response?.data || { found: false };
}

// On Account balance lookup (2026-11-20, bar-shop) — ProcessPaymentDialog.jsx calls this as the
// guest phone / company name field is filled in, to show the running wallet balance before confirm.
export async function fetchCustomerAccountBalance({ phone = '', companyName = '' } = {}) {
  const response = await axios.get('/api/v1/pos/customer-account-lookup', { params: { phone, companyName } });
  return response?.data || { found: false, balance: 0 };
}

export async function fetchKotRegister(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  if (params.kinds) query.set('kinds', params.kinds);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/kot-register${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function settleBillingEntry(
  txId,
  paymentMethod,
  chequeDetails = null,
  upiDetails = null,
  cardDetails = null,
  bankTransferDetails = null,
  splitPayments = null,
  keepRoomTag = false,
  editRemark = ''
) {
  const body = { paymentMethod };
  // Settle remark (2026-11-25) — typed in the Billing Register popup; shown in Modified Bills Report.
  if (editRemark) body.editRemark = editRemark;
  if (paymentMethod === 'check' && chequeDetails) body.chequeDetails = chequeDetails;
  // Optional — mirrors chequeDetails' pattern above, added 2026-07-31 (brain.md §8.21/§8.33) so
  // UPI/Card reference details entered while settling a BTC/room-posted bill actually reach the
  // server instead of being silently dropped.
  if (paymentMethod === 'upi' && upiDetails) body.upiDetails = upiDetails;
  if (paymentMethod === 'card' && cardDetails) body.cardDetails = cardDetails;
  // Bank Transfer — required (server-enforced), same convention as Cheque above.
  if (paymentMethod === 'banktransfer' && bankTransferDetails) body.bankTransferDetails = bankTransferDetails;
  // Split Payment as a re-settlement option (2026-08-08) — multiple legs settling one pending bill.
  if (paymentMethod === 'split' && Array.isArray(splitPayments)) body.splitPayments = splitPayments;
  // Settle-from-Guest-Account (2026-10-31, agent.md) — settles a still-room-tagged bill WITHOUT
  // untagging it first; the room link stays for folio/reference, only postToRoom flips to false
  // server-side. See posController.settleTransaction's keepRoomTag handling.
  if (keepRoomTag) body.keepRoomTag = true;
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/settle`, body);
  return response?.data?.data || {};
}

// Billing Register "Edit" action (SUPER_ADMIN + MANAGER only, per server route guard) —
// corrects guest/company details and/or payment method on an already-settled bill.
export async function updateBillingRegisterEntry(txId, payload) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/edit-info`, payload);
  return response?.data?.data || {};
}

// "Change Room" correction (2026-07-10) — same permission gate as edit-info above. Only moves
// which room a bill is linked to; never touches paymentMethod/postToRoom/amounts.
export async function retagTransactionRoom(txId, { hotelBookingId, hotelRoomNumber, hotelGuestName, clearRoom }) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/retag-room`, {
    hotelBookingId,
    hotelRoomNumber,
    hotelGuestName,
    clearRoom
  });
  return response?.data?.data || {};
}

// Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, fire-and-forget from the Billing
// Register's Reprint action; callers should not await/block printing on this.
export async function markTransactionFinalPrinted(txId) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/mark-final-printed`);
  return response?.data?.data || {};
}

// Original/Duplicate Bill Watermark (2026-11-29, Tenant.billCopyMarkEnabled) — call AFTER a
// post-settlement print already fired, using whatever `tx.billCopyPrinted` the caller read BEFORE
// that print to decide ORIGINAL/DUPLICATE. Fire-and-forget, same convention as
// markTransactionFinalPrinted above.
export async function fetchSplitTaxRate(orderId) {
  const response = await axios.get('/api/v1/pos/split-tax-rate', { params: { orderId } });
  return Number(response?.data?.data?.rate) || 0;
}

export async function markOrdersBillCopyPrinted(orderIds) {
  await axios.patch('/api/v1/pos/orders/mark-bill-copy-printed', { orderIds });
}

export async function markTransactionBillCopyPrinted(txId) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/mark-bill-copy-printed`);
  return response?.data?.data || {};
}

export async function sendBillWhatsappById(txId) {
  const response = await axios.post(`/api/v1/pos/transactions/${txId}/send-whatsapp`);
  return response?.data;
}

export async function sendBillEmailById(txId, email) {
  const response = await axios.post(`/api/v1/pos/transactions/${txId}/send-email`, { email });
  return response?.data;
}

// Cancel/Void Bill (2026-08-09) — same permission gate as edit-info/retag-room above. Reason is
// mandatory server-side (posController.voidTransaction rejects a blank one).
export async function voidTransaction(txId, reason) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/void`, { reason });
  return response?.data?.data || {};
}

// GST E-Invoice (2026-08-23) — manual, per-bill action (never automatic at checkout). Only ever
// callable on a bill that already has a customer GSTIN (server rejects otherwise).
export async function generateEinvoice(txId, einvoiceUserId, einvoicePassword) {
  const response = await axios.post(`/api/v1/pos/transactions/${txId}/einvoice`, { einvoiceUserId, einvoicePassword });
  return response?.data?.data || {};
}

// Reason is mandatory server-side (posController.cancelEinvoice rejects a blank one); server also
// enforces NIC's 24-hour cancellation window.
export async function cancelEinvoice(txId, reason, einvoiceUserId, einvoicePassword) {
  const response = await axios.patch(`/api/v1/pos/transactions/${txId}/einvoice/cancel`, { reason, einvoiceUserId, einvoicePassword });
  return response?.data?.data || {};
}

export async function uploadChequeImage(file) {
  const form = new FormData();
  form.append('cheque', file);
  const response = await axios.post('/api/v1/pos/upload-cheque', form, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return response?.data?.url || '';
}

export async function fetchBillingRegister(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  if (params.paymentMethod) query.set('paymentMethod', params.paymentMethod);
  if (params.gstOnly) query.set('gstOnly', 'true');
  if (params.orderType) query.set('orderType', params.orderType);
  if (params.hasDiscount) query.set('hasDiscount', 'true');
  if (params.discountType) query.set('discountType', params.discountType);
  if (params.guestType) query.set('guestType', params.guestType);
  if (params.dateMode) query.set('dateMode', params.dateMode);
  // Event Report (2026-11-19, agent.md) — pinned isEvent=true filter, see BillingRegister.jsx's
  // fixedIsEvent prop.
  if (params.isEvent) query.set('isEvent', params.isEvent);
  if (params.billKind) query.set('billKind', params.billKind);
  if (params.pending) query.set('pending', 'true');
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/billing-register${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Receipt Register (2026-10-15) — cross-module (Hotel + Restaurant + Banquet + Other Services),
// so this lives alongside the other report fetchers here rather than a module-specific api file.
export async function fetchReceiptRegister(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/receipt-register${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Advance Receipt Report (2026-11-03) — Hotel booking advances only, see getAdvanceReceiptReport.
export async function fetchAdvanceReceiptReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/advance-receipt-register${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Cashier Summary Report (2026-11-05) — Hotel-only shift reconciliation, see getCashierSummaryReport.
// Returns one object { advanceRows, settlementRows, cashierSummary, currencySummary }, not a list.
export async function fetchCashierSummaryReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/cashier-summary-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || { advanceRows: [], settlementRows: [], cashierSummary: [], currencySummary: {} };
}

// Party Ledger (2026-10-23) — Tally-style debit/credit statement for one party, cross-module like
// the Receipt Register above. Unlike the list fetchers here it returns one object (opening/closing
// + rows), not an array.
export async function fetchPartyLedger(params = {}) {
  const query = new URLSearchParams();
  query.set('party', params.party || '');
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const response = await axios.get(`/api/v1/reports/party-ledger?${query.toString()}`);
  return response?.data?.data || null;
}

// Distinct company names billed across all modules — Party Ledger's dropdown.
export async function fetchPartyLedgerParties() {
  const response = await axios.get('/api/v1/reports/party-ledger/parties');
  return response?.data?.data || [];
}

// Group Summary — all parties for a date range (Tally-style Sundry Debtors view).
export async function fetchPartyLedgerSummary(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const response = await axios.get(`/api/v1/reports/party-ledger/summary?${query.toString()}`);
  return response?.data?.data || [];
}

// Third Party Ledger (2026-11-05) — OTA/booking-channel version of Party Ledger, Hotel-only.
export async function fetchThirdPartyLedgerSummary(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const response = await axios.get(`/api/v1/reports/third-party-ledger/summary?${query.toString()}`);
  return response?.data?.data || [];
}
export async function fetchThirdPartyLedger(params = {}) {
  const query = new URLSearchParams();
  query.set('channel', params.channel || '');
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const response = await axios.get(`/api/v1/reports/third-party-ledger?${query.toString()}`);
  return response?.data?.data || null;
}

export async function fetchCategorySale(params = {}) {
  const query = new URLSearchParams();
  if (params.category) query.set('category', params.category);
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  if (params.paymentMethod) query.set('paymentMethod', params.paymentMethod);
  if (params.itemName) query.set('itemName', params.itemName);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/category-sale${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function fetchNcReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  // Opt-in: only the NC Report screen lists White Bills; the Dashboard's NC count/loss must not.
  if (params.includeWhiteBill) query.set('includeWhiteBill', 'true');
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/nc-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Discount Report (2026-11-24) — bills with a discount, who settled them, and the remark.
export async function fetchDiscountReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.discountType && params.discountType !== 'all') query.set('discountType', params.discountType);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/discount-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Modified Bills Report (2026-11-24) — manual edits made to restaurant bills, with user + change.
export async function fetchModifiedBillsReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.user) query.set('user', params.user);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/modified-bills-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Modified Orders Report (2026-11-24) — order / KOT / BOT edits and cancels with user + remark.
export async function fetchModifiedKotReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/modified-kot-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function fetchVoidBillReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/void-bill-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Deleted Bills Report (2026-08-22, agent.md) — cross-module (Restaurant/Hotel/Banquet), unlike
// every other fetcher in this file which is Restaurant-only; co-located here anyway since this is
// where every other report fetcher already lives and the URL is under the same /reports/* namespace.
export async function fetchDeletedBillsReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.module) query.set('module', params.module);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/deleted-bills-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function fetchRestaurantDayEnd(date) {
  const response = await axios.get('/api/v1/reports/day-end', { params: { date } });
  return response?.data?.data || null;
}

export async function fetchDashboardSummary(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.withPaidAtCollections) query.set('withPaidAtCollections', 'true');
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/dashboard-summary${qs ? `?${qs}` : ''}`);
  return response?.data?.data || {};
}

// Returns { rows, mtd, apd } (2026-09-02: added mtd/apd alongside the existing per-day rows,
// see reportController.js's getDailySalesReport) — was a bare array before; DailySalesReport.jsx
// is this function's only caller, so widening the shape here is safe.
export async function fetchDailySalesReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/daily-sales${qs ? `?${qs}` : ''}`);
  return {
    rows: response?.data?.data || [],
    mtd: Number(response?.data?.mtd) || 0,
    mtdPrevMonth: Number(response?.data?.mtdPrevMonth) || 0,
    apd: Number(response?.data?.apd) || 0
  };
}

export async function fetchWaiterReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.waiter) query.set('waiter', params.waiter);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/waiter-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function fetchCashierReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.cashier) query.set('cashier', params.cashier);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/cashier-report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

export async function fetchCashierCashRecord({ businessDate, cashier } = {}) {
  const query = new URLSearchParams();
  if (businessDate) query.set('businessDate', businessDate);
  if (cashier) query.set('cashier', cashier);
  const response = await axios.get(`/api/v1/reports/cashier-cash-record?${query.toString()}`);
  return response?.data?.data || null;
}

export async function saveCashierCashRecord(payload = {}) {
  const response = await axios.patch('/api/v1/reports/cashier-cash-record', payload);
  return response?.data?.data || null;
}

export async function addCashierPaidOut(payload = {}) {
  const response = await axios.post('/api/v1/reports/cashier-cash-record/paid-out', payload);
  return response?.data?.data || null;
}

export async function fetchRepeatCustomerReport(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/reports/repeat-customer-report${qs ? `?${qs}` : ''}`);
  return { rows: response?.data?.data || [], summary: response?.data?.summary || {} };
}

// ── Receipt Note (Restaurant Inventory — Purchase Entry) ────────────────────

export function normalizeReceiptNote(item = {}) {
  return {
    ...item,
    id: item._id || item.id
  };
}

export async function fetchReceiptNotes(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.search) query.set('search', params.search);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/receipt-notes${qs ? `?${qs}` : ''}`);
  return (response?.data?.data || []).map(normalizeReceiptNote);
}

export async function fetchReceiptNoteById(id) {
  const response = await axios.get(`/api/v1/receipt-notes/${id}`);
  return normalizeReceiptNote(response?.data?.data || {});
}

export async function createReceiptNote(payload) {
  const response = await axios.post('/api/v1/receipt-notes', payload);
  return normalizeReceiptNote(response?.data?.data || {});
}

export async function updateReceiptNoteById(id, payload) {
  const response = await axios.put(`/api/v1/receipt-notes/${id}`, payload);
  return normalizeReceiptNote(response?.data?.data || {});
}

export async function cancelReceiptNoteById(id) {
  const response = await axios.patch(`/api/v1/receipt-notes/${id}/cancel`);
  return normalizeReceiptNote(response?.data?.data || {});
}

export async function fetchReceiptNoteParties() {
  const response = await axios.get('/api/v1/receipt-notes/parties');
  return response?.data?.data || [];
}

// Average historical purchase rate per ingredient name, from Receipt Note history — powers the
// Menu Item "Portion Control" ingredient row's Purchase Rate auto-fill. Lives under /menu (not
// /receipt-notes) so it follows the Menu module's own gate, not Receipt Note's "restaurant-
// inventory" gate — Portion Control doesn't require Restaurant Inventory to be enabled.
export async function fetchIngredientPurchaseRates() {
  const response = await axios.get('/api/v1/menu/ingredient-rates');
  return response?.data?.data || [];
}

// ── Portion Control Master data (Company/Supplier, Stock Item, Location) ────────────────────

function normalizeMasterEntry(item = {}) {
  return { ...item, id: item._id || item.id };
}

export async function fetchSuppliersPage(params) {
  const response = await axios.get('/api/v1/restaurant-masters/suppliers', { params });
  return { rows: (response?.data?.data || []).map(normalizeMasterEntry), meta: response?.data?.meta || {} };
}
export async function fetchSuppliers() {
  const response = await axios.get('/api/v1/restaurant-masters/suppliers');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createSupplier(payload) {
  const response = await axios.post('/api/v1/restaurant-masters/suppliers', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateSupplierById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-masters/suppliers/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteSupplierById(id) {
  await axios.delete(`/api/v1/restaurant-masters/suppliers/${id}`);
  return id;
}

export async function fetchStockItemsPage(params) {
  const response = await axios.get('/api/v1/restaurant-masters/stock-items', { params });
  return { rows: (response?.data?.data || []).map(normalizeMasterEntry), meta: response?.data?.meta || {} };
}
export async function fetchStockItems() {
  const response = await axios.get('/api/v1/restaurant-masters/stock-items');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createStockItem(payload) {
  const response = await axios.post('/api/v1/restaurant-masters/stock-items', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateStockItemById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-masters/stock-items/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteStockItemById(id) {
  await axios.delete(`/api/v1/restaurant-masters/stock-items/${id}`);
  return id;
}

export async function fetchLocationMasters() {
  const response = await axios.get('/api/v1/restaurant-masters/locations');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createLocationMaster(payload) {
  const response = await axios.post('/api/v1/restaurant-masters/locations', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateLocationMasterById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-masters/locations/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteLocationMasterById(id) {
  await axios.delete(`/api/v1/restaurant-masters/locations/${id}`);
  return id;
}

export async function fetchItemTypeMasters() {
  const response = await axios.get('/api/v1/restaurant-masters/item-types');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createItemTypeMaster(payload) {
  const response = await axios.post('/api/v1/restaurant-masters/item-types', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}

export async function sendDailySalesWhatsapp(payload) {
  const response = await axios.post('/api/v1/whatsapp/send-daily-sales', payload);
  return response?.data;
}

export async function fetchWhatsappRecipients() {
  const response = await axios.get('/api/v1/whatsapp/recipients');
  return response?.data?.data || [];
}

export async function addWhatsappRecipient({ name, phone, email }) {
  const response = await axios.post('/api/v1/whatsapp/recipients', { name, phone, email });
  return response?.data?.data || [];
}

export async function sendDailySalesEmail(payload) {
  const response = await axios.post('/api/v1/whatsapp/send-daily-sales-email', payload);
  return response?.data;
}

export async function toggleWhatsappRecipient(id, active) {
  const response = await axios.patch(`/api/v1/whatsapp/recipients/${id}`, { active });
  return response?.data?.data || [];
}

export async function deleteWhatsappRecipient(id) {
  const response = await axios.delete(`/api/v1/whatsapp/recipients/${id}`);
  return response?.data?.data || [];
}

export async function fetchWhatsappAutoConfig() {
  const response = await axios.get('/api/v1/whatsapp/auto-config');
  return (
    response?.data?.data || {
      autoSendPdf: { enabled: false, time: '22:00' },
      autoSendExcel: { enabled: false, time: '22:30' }
    }
  );
}

export async function updateWhatsappAutoConfig(payload) {
  const response = await axios.patch('/api/v1/whatsapp/auto-config', payload);
  return response?.data?.data;
}

// Generic "Export/Send" — every other restaurant report (2026-11-16). Reuses the same
// recipients/WhatsApp key/SMTP as Daily Sales Report; does not touch sendDailySalesWhatsapp/Email above.
export async function sendReportWhatsapp(payload) {
  const response = await axios.post('/api/v1/whatsapp/send-report', payload);
  return response?.data;
}

export async function sendReportEmail(payload) {
  const response = await axios.post('/api/v1/whatsapp/send-report-email', payload);
  return response?.data;
}
export async function updateItemTypeMasterById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-masters/item-types/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteItemTypeMasterById(id) {
  await axios.delete(`/api/v1/restaurant-masters/item-types/${id}`);
  return id;
}

export async function fetchUnitMasters() {
  const response = await axios.get('/api/v1/restaurant-masters/units');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createUnitMaster(payload) {
  const response = await axios.post('/api/v1/restaurant-masters/units', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateUnitMasterById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-masters/units/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteUnitMasterById(id) {
  await axios.delete(`/api/v1/restaurant-masters/units/${id}`);
  return id;
}

export async function fetchChannelMasters() {
  const response = await axios.get('/api/v1/restaurant-channel-masters/channels');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createChannelMaster(payload) {
  const response = await axios.post('/api/v1/restaurant-channel-masters/channels', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateChannelMasterById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-channel-masters/channels/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteChannelMasterById(id) {
  await axios.delete(`/api/v1/restaurant-channel-masters/channels/${id}`);
  return id;
}

export async function fetchSaleTypeMasters() {
  const response = await axios.get('/api/v1/restaurant-channel-masters/sale-types');
  return (response?.data?.data || []).map(normalizeMasterEntry);
}
export async function createSaleTypeMaster(payload) {
  const response = await axios.post('/api/v1/restaurant-channel-masters/sale-types', payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function updateSaleTypeMasterById(id, payload) {
  const response = await axios.put(`/api/v1/restaurant-channel-masters/sale-types/${id}`, payload);
  return normalizeMasterEntry(response?.data?.data || {});
}
export async function deleteSaleTypeMasterById(id) {
  await axios.delete(`/api/v1/restaurant-channel-masters/sale-types/${id}`);
  return id;
}

// ── Restaurant Inventory REAL ledger (only reachable for a tenant with restaurantInventoryLedgerEnabled) ──

function normalizeMovement(item = {}) {
  return { ...item, id: item._id || item.id };
}

export async function fetchStoreStock() {
  const response = await axios.get('/api/v1/restaurant-inventory-ledger/store');
  return (response?.data?.data || []).map(normalizeMovement);
}
export async function createStoreTransfer(payload) {
  const response = await axios.post('/api/v1/restaurant-inventory-ledger/store/transfer', payload);
  return normalizeMovement(response?.data?.data || {});
}

export async function fetchAllotments(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.item) query.set('item', params.item);
  if (params.section) query.set('section', params.section);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/restaurant-inventory-ledger/allotments${qs ? `?${qs}` : ''}`);
  return (response?.data?.data || []).map(normalizeMovement);
}
export async function createAllotment(payload) {
  const response = await axios.post('/api/v1/restaurant-inventory-ledger/allotments', payload);
  return normalizeMovement(response?.data?.data || {});
}
export async function updateAllotment(id, payload) {
  const response = await axios.patch(`/api/v1/restaurant-inventory-ledger/allotments/${id}`, payload);
  return normalizeMovement(response?.data?.data || {});
}

export async function fetchConsumption(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.item) query.set('item', params.item);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/restaurant-inventory-ledger/consumption${qs ? `?${qs}` : ''}`);
  return (response?.data?.data || []).map(normalizeMovement);
}
export async function createConsumption(payload) {
  const response = await axios.post('/api/v1/restaurant-inventory-ledger/consumption', payload);
  return normalizeMovement(response?.data?.data || {});
}

export async function fetchReturnSpoilage(params = {}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.item) query.set('item', params.item);
  if (params.reasonType) query.set('reasonType', params.reasonType);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/restaurant-inventory-ledger/return-spoilage${qs ? `?${qs}` : ''}`);
  return (response?.data?.data || []).map(normalizeMovement);
}
export async function createReturnSpoilage(payload) {
  const response = await axios.post('/api/v1/restaurant-inventory-ledger/return-spoilage', payload);
  return normalizeMovement(response?.data?.data || {});
}

export async function fetchInventoryLedgerReport(params = {}) {
  const query = new URLSearchParams();
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  const qs = query.toString();
  const response = await axios.get(`/api/v1/restaurant-inventory-ledger/report${qs ? `?${qs}` : ''}`);
  return response?.data?.data || [];
}

// Bar Stock Report (2026-11-23) — Opening/Received(Allotted-in)/Sold(Consumed)/Closing for one
// kitchen section (e.g. "Bar"), reusing the generic per-section ledger endpoint.
export async function fetchInventorySectionReport(params = {}) {
  const query = new URLSearchParams();
  query.set('section', params.section || 'Bar');
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  const response = await axios.get(`/api/v1/restaurant-inventory-ledger/section-report?${query.toString()}`);
  return response?.data?.data || [];
}

// Company Master Excel Import (Super Admin switch menuExcelImportEnabled). `rows` come from the sheet.
export async function importSupplierRows(rows, updateExisting = false) {
  const response = await axios.post('/api/v1/restaurant-masters/suppliers/import', { rows, updateExisting });
  return response?.data?.data;
}

// Stock Item Master Excel Import (Super Admin switch menuExcelImportEnabled). `rows` come from the sheet.
export async function importStockItemRows(rows, updateExisting = false) {
  const response = await axios.post('/api/v1/restaurant-masters/stock-items/import', { rows, updateExisting });
  return response?.data?.data;
}

// Receipt Note (Purchase) Excel Import (Super Admin switch menuExcelImportEnabled). `rows` come from the sheet.
export async function importReceiptNoteRows(rows, preview = false) {
  const response = await axios.post('/api/v1/receipt-notes/import', { rows, preview });
  return response?.data?.data;
}

// Excel Import for the one-name masters (Super Admin switch menuExcelImportEnabled). `path` is
// "locations", "item-types" or "units"; `rows` come from the sheet.
export async function importSimpleMasterRows(path, rows, updateExisting = false) {
  const response = await axios.post(`/api/v1/restaurant-masters/${path}/import`, { rows, updateExisting });
  return response?.data?.data;
}
