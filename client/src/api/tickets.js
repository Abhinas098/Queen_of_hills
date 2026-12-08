// KOT and BOT documents (Tenant.botEnabled): printing, registers and drink categories.
import axios from '../utils/axios';

const BASE = '/api/v1/tickets';

export async function fetchTickets(kind, { dateFrom, dateTo, status, search } = {}) {
  const response = await axios.get(BASE, { params: { kind, dateFrom, dateTo, status, search } });
  return response?.data?.data || [];
}

// body: { orderId, mode } for a saved order, or { draftKey, items, orderType, tableName, roomNumber, waiterName, mode }
// for a cart that is not saved yet. mode 'new' | 'reprint'.
export async function requestTicketPrint(body) {
  const response = await axios.post(`${BASE}/print`, body);
  return response?.data?.data?.tickets || [];
}

export async function previewTickets(items) {
  const response = await axios.post(`${BASE}/preview`, { items });
  return response?.data?.data || {};
}

export async function cancelDraftTickets(draftKey) {
  await axios.post(`${BASE}/cancel-draft`, { draftKey });
}

// The numbered documents of some orders, oldest first, each with its value.
export async function fetchTicketsForOrders(orderIds) {
  const response = await axios.get(`${BASE}/for-orders`, { params: { orderIds } });
  return response?.data?.data || [];
}

export async function fetchBotRegister({ dateFrom, dateTo, search } = {}) {
  const response = await axios.get(`${BASE}/bot-register`, { params: { dateFrom, dateTo, search } });
  return response?.data?.data || [];
}

export async function recordTicketReprint(id) {
  const response = await axios.post(`${BASE}/${id}/reprint`);
  return response?.data?.data;
}

export async function updateTicketStatus(id, status) {
  const response = await axios.patch(`${BASE}/${id}/status`, { status });
  return response?.data?.data;
}

export async function fetchTicketSettings() {
  const response = await axios.get(`${BASE}/settings`);
  return response?.data?.data || {};
}

export async function saveTicketSettings(payload) {
  const response = await axios.put(`${BASE}/settings`, payload);
  return response?.data?.data || {};
}
