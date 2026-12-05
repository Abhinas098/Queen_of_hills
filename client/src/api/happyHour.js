import axios from '../utils/axios';

const BASE = '/api/v1/happy-hour/offers';

export async function fetchHappyHourMenuItems() {
  const response = await axios.get('/api/v1/menu');
  return response?.data?.data || [];
}

export async function fetchHappyHourOffers() {
  const response = await axios.get(BASE);
  return response?.data?.data || [];
}

export async function createHappyHourOffer(payload) {
  const response = await axios.post(BASE, payload);
  return response?.data?.data;
}

export async function updateHappyHourOffer(id, payload) {
  const response = await axios.put(`${BASE}/${id}`, payload);
  return response?.data?.data;
}

export async function setHappyHourOfferActive(id, active) {
  const response = await axios.patch(`${BASE}/${id}/active`, { active });
  return response?.data?.data;
}

export async function deleteHappyHourOffer(id) {
  await axios.delete(`${BASE}/${id}`);
}

export async function quoteHappyHourPrices(payload) {
  const response = await axios.post('/api/v1/orders/happy-hour/quote', payload);
  return response?.data?.data || [];
}

export async function fetchHappyHourReport(params) {
  const response = await axios.get('/api/v1/reports/happy-hour-report', { params });
  return response?.data?.data;
}

export async function applyHappyHourBillPrices(payload) {
  const response = await axios.post('/api/v1/orders/happy-hour/bill', payload);
  return response?.data?.data;
}

export async function fetchRunningHappyHour() {
  const response = await axios.get('/api/v1/orders/happy-hour/running');
  return response?.data?.data || [];
}

export async function setTableHappyHour(payload) {
  const response = await axios.post('/api/v1/orders/happy-hour/switch', payload);
  return response?.data?.data;
}
