import axios from '../utils/axios';

// Bill Sections (Tenant.sectionBillEnabled) — the setup list behind the Section-wise Bill print.
const BASE = '/api/v1/bill-sections';

export async function fetchBillSections() {
  const response = await axios.get(BASE);
  return response?.data?.data || [];
}

export async function saveBillSection(id, payload) {
  const response = id ? await axios.put(`${BASE}/${id}`, payload) : await axios.post(BASE, payload);
  return response?.data?.data;
}

export async function deleteBillSection(id) {
  await axios.delete(`${BASE}/${id}`);
}

// { sections: [{ name, itemIndexes, quantity, gross, discount, taxable, taxes, tax, total }], gross, discount, tax, total }
export async function computeSectionBill(payload) {
  const response = await axios.post(`${BASE}/compute`, payload, { timeout: 5000 });
  return response?.data?.data || null;
}
