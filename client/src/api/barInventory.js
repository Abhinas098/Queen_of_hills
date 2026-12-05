import axios from '../utils/axios';

const BASE = '/api/v1/bar-inventory';

const list = async (path) => {
  const response = await axios.get(`${BASE}/${path}`);
  return response?.data?.data || [];
};

export const fetchBarItems = () => list('items');
export const fetchBarStock = () => list('stock');
export const fetchBarReceiptNotes = () => list('receipt-notes');
export const fetchBarLinks = () => list('links');
export const fetchBarEntries = () => list('entries');
export const fetchBarCounts = () => list('counts');

export async function createBarCounts(payload) {
  await axios.post(`${BASE}/counts`, payload);
}

export async function cancelBarCount(id) {
  await axios.patch(`${BASE}/counts/${id}/cancel`);
}

export async function fetchBarHistory(params) {
  const response = await axios.get(`${BASE}/history`, { params });
  return response?.data?.data;
}

export async function fetchBarReport(params) {
  const response = await axios.get(`${BASE}/report`, { params });
  return response?.data?.data || [];
}

export async function createBarEntry(payload) {
  const response = await axios.post(`${BASE}/entries`, payload);
  return response?.data?.data;
}

export async function cancelBarEntry(id) {
  await axios.patch(`${BASE}/entries/${id}/cancel`);
}

export async function createBarLink(payload) {
  const response = await axios.post(`${BASE}/links`, payload);
  return response?.data?.data;
}

export async function removeBarLink(id) {
  await axios.delete(`${BASE}/links/${id}`);
}

export async function saveBarItem(id, payload) {
  const response = id ? await axios.put(`${BASE}/items/${id}`, payload) : await axios.post(`${BASE}/items`, payload);
  return response?.data?.data;
}

export async function createBarReceiptNote(payload) {
  const response = await axios.post(`${BASE}/receipt-notes`, payload);
  return response?.data?.data;
}

export async function cancelBarReceiptNote(id) {
  const response = await axios.patch(`${BASE}/receipt-notes/${id}/cancel`);
  return response?.data?.data;
}
