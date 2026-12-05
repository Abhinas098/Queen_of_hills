import axios from '../utils/axios';

const BASE = '/api/v1/notifications';

// Tenant notification preferences — one document per property, edited on /notification-settings.
export async function fetchNotificationConfig() {
  const response = await axios.get(`${BASE}/config`);
  return response?.data?.data || {};
}

export async function saveNotificationConfig(payload) {
  const response = await axios.put(`${BASE}/config`, payload);
  return response?.data?.data || {};
}

// { items, unreadCount, readCount } — the bell polls this endpoint. `status` is 'unread' or 'read'.
export async function fetchNotifications({ status, limit = 50 } = {}) {
  const response = await axios.get(BASE, { params: { status, limit } });
  return {
    items: response?.data?.data || [],
    unreadCount: Number(response?.data?.unreadCount) || 0,
    readCount: Number(response?.data?.readCount) || 0
  };
}

export async function markNotificationRead(id) {
  await axios.patch(`${BASE}/${id}/read`);
}

export async function markAllNotificationsRead() {
  await axios.patch(`${BASE}/read-all`);
}
