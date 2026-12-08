// One admin, several restaurants. Every restaurant keeps its own database and login; switching gets a
// new token for the other restaurant and reloads the app, so nothing of the previous one stays on screen.
import axios from '../utils/axios';
import { clearCachedEinvoiceCreds } from '../utils/einvoiceGate';

export async function fetchMyRestaurants() {
  const response = await axios.get('/api/v1/auth/restaurants');
  return response?.data?.data || [];
}

export async function switchRestaurant(tenantId) {
  const response = await axios.post('/api/v1/auth/switch-restaurant', { tenantId });
  const { token } = response.data;
  // Anything remembered in the browser for the restaurant being left.
  clearCachedEinvoiceCreds();
  localStorage.removeItem('selectedDateRange');
  localStorage.setItem('selectedTenantId', tenantId);
  localStorage.setItem('serviceToken', token);
  window.location.replace('/');
}
