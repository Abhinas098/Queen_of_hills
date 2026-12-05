import axios from '../utils/axios';

export async function fetchBusinessDate() {
  const response = await axios.get('/api/v1/business-date');
  return response?.data?.data || { date: '', advancedBy: null, advancedAt: null, lockedThrough: '' };
}

export async function advanceBusinessDate(date) {
  const response = await axios.patch('/api/v1/business-date', { date });
  return response?.data?.data;
}

export async function lockDayEnd(date) {
  const response = await axios.post('/api/v1/business-date/day-end-lock', { date });
  return response?.data?.data;
}

// Unlock (2026-10-31, agent.md) — SUPER_ADMIN only (server-enforced route guard).
export async function unlockDayEnd(date) {
  const response = await axios.post('/api/v1/business-date/day-end-unlock', { date });
  return { ...response?.data?.data, message: response?.data?.message };
}
