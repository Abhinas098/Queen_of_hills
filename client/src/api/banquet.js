import axios from '../utils/axios';

export function normalizeBanquetReservation(item = {}) {
  return {
    ...item,
    id: item._id || item.id
  };
}

export async function fetchBanquetMeta() {
  const response = await axios.get('/api/v1/banquet/meta');
  return response?.data?.data || {};
}

// Mirrors hotelApi.getNextHotelBillNo (2026-09-09) — bare draw, no persistence. Used by
// BanquetMakeBillDialog's ensureBillNo() so "Print Final Bill" gets a real, final invoice number
// immediately instead of the old reservationId-digit preview.
export async function getNextBanquetBillNo() {
  const response = await axios.get('/api/v1/banquet/next-bill-no');
  return response?.data?.data?.billNo || '';
}

export async function fetchBanquetReservations(params = {}) {
  const response = await axios.get('/api/v1/banquet', { params });
  return response?.data?.data?.map(normalizeBanquetReservation) || [];
}

export async function createBanquetReservation(payload) {
  const response = await axios.post('/api/v1/banquet', payload);
  return normalizeBanquetReservation(response?.data?.data || {});
}

export async function updateBanquetReservation(id, payload) {
  const response = await axios.put(`/api/v1/banquet/${id}`, payload);
  return normalizeBanquetReservation(response?.data?.data || {});
}

export async function deleteBanquetReservation(id) {
  await axios.delete(`/api/v1/banquet/${id}`);
  return id;
}

export async function fetchBanquetReservation(id) {
  const response = await axios.get(`/api/v1/banquet/${id}`);
  return normalizeBanquetReservation(response?.data?.data || {});
}

// remark is required by the server when status === 'cancelled' (2026-07-05) — optional here
// since other status transitions (pending/arrived) don't need one.
export async function patchBanquetReservationStatus(id, status, cancelRemark) {
  const response = await axios.patch(`/api/v1/banquet/${id}/status`, { status, cancelRemark });
  return normalizeBanquetReservation(response?.data?.data || {});
}

export async function patchBanquetBill(id, payload) {
  const response = await axios.patch(`/api/v1/banquet/${id}/bill`, payload);
  return normalizeBanquetReservation(response?.data?.data || {});
}

export async function markBanquetBillPrinted(id, payload) {
  const response = await axios.patch(`/api/v1/banquet/${id}/bill-printed`, payload);
  return normalizeBanquetReservation(response?.data?.data || {});
}

export async function patchBanquetCustomer(id, payload) {
  const response = await axios.patch(`/api/v1/banquet/${id}/customer`, payload);
  return normalizeBanquetReservation(response?.data?.data || {});
}

// Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, fire-and-forget from the Invoice
// register's Print/Reprint action; callers should not await/block printing on this.
export async function markBanquetFinalPrinted(id) {
  const response = await axios.patch(`/api/v1/banquet/${id}/mark-final-printed`);
  return normalizeBanquetReservation(response?.data?.data || {});
}

// Delete Bill (2026-08-22, agent.md) — Super Admin only, enforced server-side. Deliberately a new,
// distinctly-named function — NOT the pre-existing deleteBanquetReservation above, which is dead
// code (never dispatched anywhere, targets a DELETE route that doesn't exist server-side).
export async function deleteBanquetBill(id, reason) {
  const response = await axios.patch(`/api/v1/banquet/${id}/delete-bill`, { reason });
  return normalizeBanquetReservation(response?.data?.data || {});
}

// GST E-Invoice (2026-08-23) — manual, per-bill action (never automatic at checkout). Server
// requires a Banquet SAC code configured in Super Admin first, plus a customer GSTIN on the
// reservation. Returns the raw EinvoiceRecord (not a reservation), so no normalizeBanquetReservation.
export async function generateBanquetEinvoice(id, einvoiceUserId, einvoicePassword) {
  const response = await axios.post(`/api/v1/banquet/${id}/einvoice`, { einvoiceUserId, einvoicePassword });
  return response?.data?.data || {};
}

// Reason is mandatory server-side; server also enforces NIC's 24-hour cancellation window.
export async function cancelBanquetEinvoice(id, reason, einvoiceUserId, einvoicePassword) {
  const response = await axios.patch(`/api/v1/banquet/${id}/einvoice/cancel`, { reason, einvoiceUserId, einvoicePassword });
  return response?.data?.data || {};
}

// ── Service Category master ────────────────────────────────────────────────────

export async function fetchServiceCategories() {
  const response = await axios.get('/api/v1/banquet/service-categories');
  return (response?.data?.data || []).map((c) => ({ ...c, id: c._id || c.id }));
}

export async function createServiceCategory(payload) {
  const response = await axios.post('/api/v1/banquet/service-categories', payload);
  const c = response?.data?.data || {};
  return { ...c, id: c._id || c.id };
}

export async function updateServiceCategory(id, payload) {
  const response = await axios.put(`/api/v1/banquet/service-categories/${id}`, payload);
  const c = response?.data?.data || {};
  return { ...c, id: c._id || c.id };
}

export async function deleteServiceCategory(id) {
  await axios.delete(`/api/v1/banquet/service-categories/${id}`);
  return id;
}

// ── Function Room master ────────────────────────────────────────────────────────

export async function fetchFunctionRooms() {
  const response = await axios.get('/api/v1/banquet/function-rooms');
  return (response?.data?.data || []).map((r) => ({ ...r, id: r._id || r.id }));
}

export async function createFunctionRoom(payload) {
  const response = await axios.post('/api/v1/banquet/function-rooms', payload);
  const r = response?.data?.data || {};
  return { ...r, id: r._id || r.id };
}

export async function updateFunctionRoom(id, payload) {
  const response = await axios.put(`/api/v1/banquet/function-rooms/${id}`, payload);
  const r = response?.data?.data || {};
  return { ...r, id: r._id || r.id };
}

export async function deleteFunctionRoom(id) {
  await axios.delete(`/api/v1/banquet/function-rooms/${id}`);
  return id;
}

// ── Property master (2026-09-10, agent.md) ──────────────────────────────────────

export async function fetchProperties() {
  const response = await axios.get('/api/v1/banquet/properties');
  return (response?.data?.data || []).map((p) => ({ ...p, id: p._id || p.id }));
}

export async function createProperty(payload) {
  const response = await axios.post('/api/v1/banquet/properties', payload);
  const p = response?.data?.data || {};
  return { ...p, id: p._id || p.id };
}

export async function updateProperty(id, payload) {
  const response = await axios.put(`/api/v1/banquet/properties/${id}`, payload);
  const p = response?.data?.data || {};
  return { ...p, id: p._id || p.id };
}

export async function deleteProperty(id) {
  await axios.delete(`/api/v1/banquet/properties/${id}`);
  return id;
}

// ── Event Type master (2026-09-10, agent.md) ────────────────────────────────────

export async function fetchEventTypes() {
  const response = await axios.get('/api/v1/banquet/event-types');
  return (response?.data?.data || []).map((e) => ({ ...e, id: e._id || e.id }));
}

export async function createEventType(payload) {
  const response = await axios.post('/api/v1/banquet/event-types', payload);
  const e = response?.data?.data || {};
  return { ...e, id: e._id || e.id };
}

export async function updateEventType(id, payload) {
  const response = await axios.put(`/api/v1/banquet/event-types/${id}`, payload);
  const e = response?.data?.data || {};
  return { ...e, id: e._id || e.id };
}

export async function deleteEventType(id) {
  await axios.delete(`/api/v1/banquet/event-types/${id}`);
  return id;
}
