import axios from '../utils/axios';

const BASE = '/api/v1/inventory-transfer';

export async function fetchMainStock() {
  const response = await axios.get(`${BASE}/main-stock`);
  return response?.data?.data || [];
}

// params: { inventory: 'bar' | 'kitchen' | 'puff', status }
export async function fetchTransferRequests(params) {
  const response = await axios.get(BASE, { params });
  return response?.data?.data || [];
}

export async function createTransferRequest(payload) {
  const response = await axios.post(BASE, payload);
  return response?.data?.data;
}

// items: [{ _id, approvedQty, fromLocation }]
export async function confirmTransferRequest(id, items) {
  const response = await axios.patch(`${BASE}/${id}/confirm`, { items });
  return response?.data?.data;
}

export async function rejectTransferRequest(id) {
  await axios.patch(`${BASE}/${id}/reject`);
}

export async function cancelTransferRequest(id) {
  await axios.patch(`${BASE}/${id}/cancel`);
}

// Main Inventory stock per Store location: [{ item, location, qty, unit }]
export async function fetchMainStoreRows() {
  const response = await axios.get('/api/v1/restaurant-inventory-ledger/store');
  return response?.data?.data || [];
}

// Stock now in the Kitchen or Puff Section: [{ item, unit, qty }]
export async function fetchSectionStock(inventory) {
  const response = await axios.get(`${BASE}/section-stock`, { params: { inventory } });
  return response?.data?.data || [];
}
