import axios from '../utils/axios';

export async function fetchDashboardWeather(city) {
  const response = await axios.get('/api/v1/dashboard-weather', { params: { city } });
  return response?.data?.data || null;
}
