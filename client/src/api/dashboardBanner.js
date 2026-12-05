import axios from '../utils/axios';

export async function uploadDashboardBanner(file) {
  const formData = new FormData();
  formData.append('bannerImage', file);
  const response = await axios.post('/api/v1/dashboard-banner', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return response?.data?.dashboardBannerImage || '';
}

export async function removeDashboardBanner() {
  await axios.delete('/api/v1/dashboard-banner');
}

export async function updateDashboardBannerPosition(x, y) {
  await axios.put('/api/v1/dashboard-banner/position', { x, y });
}
