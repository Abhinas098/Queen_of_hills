import axios from '../utils/axios';

const BASE = '/api/v1/special-customers';

// { data, total, page, pages, pageSize, summary, soon } — one page, or every match with all: true.
export async function fetchSpecialCustomers(params) {
  const response = await axios.get(BASE, { params });
  return response?.data || {};
}

export async function saveSpecialCustomer(id, payload) {
  const response = id ? await axios.put(`${BASE}/${id}`, payload) : await axios.post(BASE, payload);
  return response?.data?.data;
}

export async function deleteSpecialCustomer(id) {
  await axios.delete(`${BASE}/${id}`);
}

export async function saveSpecialOfferSettings(payload) {
  const response = await axios.put(`${BASE}/settings`, payload);
  return response?.data?.data;
}

export async function sendTestGreeting(payload) {
  await axios.post(`${BASE}/settings/test`, payload);
}

export async function fetchSpecialOfferSetup() {
  const response = await axios.get(`${BASE}/settings`);
  return { settings: response?.data?.data || {}, hasWhatsappKey: Boolean(response?.data?.hasWhatsappKey) };
}

export async function fetchSpecialOfferReport(params) {
  const response = await axios.get(`${BASE}/report`, { params });
  return response?.data?.data || [];
}

// For the payment screen: { customerId, name, offers } or null when the phone is not listed.
export async function lookupSpecialOffer(phone) {
  const response = await axios.get(`${BASE}/lookup`, { params: { phone } });
  return response?.data?.data || null;
}
