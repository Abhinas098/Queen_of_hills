import axios from 'axios';

// const axiosServices = axios.create({
//   baseURL: import.meta.env.VITE_APP_API_URL || '',
//   withCredentials: true
// });
// Dev: when the app is opened from another device on the LAN (e.g. http://192.168.x.x:3000),
// "localhost" would point at that device, so swap in the host the page was loaded from.
function resolveLocalApiUrl() {
  const configured = import.meta.env.VITE_APP_LOCAL_API_URL || 'http://localhost:5000';
  try {
    const url = new URL(configured);
    const pageHost = window.location.hostname;
    const isLoopback = (h) => h === 'localhost' || h === '127.0.0.1';
    if (isLoopback(url.hostname) && pageHost && !isLoopback(pageHost)) {
      url.hostname = pageHost;
    }
    return url.origin;
  } catch {
    return configured;
  }
}

const axiosServices = axios.create({
  baseURL: import.meta.env.MODE === 'production'
    ? (import.meta.env.VITE_APP_API_URL || '')
    : resolveLocalApiUrl(),
  withCredentials: true,
});

axiosServices.interceptors.request.use(
  async (config) => {
    const accessToken = localStorage.getItem('serviceToken');
    if (accessToken) {
      config.headers['Authorization'] = `Bearer ${accessToken}`;
    }

    // When super admin has selected a company, route API calls to that tenant's DB
    const selectedTenantId = localStorage.getItem('selectedTenantId');
    if (selectedTenantId) {
      config.headers['X-Tenant-ID'] = selectedTenantId;
    }

    // Prevent 304 "Not Modified" stale cache for the /auth/me endpoint.
    // Without this, printConfig (company header) stays empty because the browser
    // serves a cached response that had printConfig:null from before company setup.
    if (config.url && config.url.includes('/auth/me')) {
      config.params = { ...(config.params || {}), _t: Date.now() };
    }

    return config;
  },
  (error) => Promise.reject(error)
);

axiosServices.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && !window.location.href.includes('/login')) {
      window.location.pathname = '/login';
    }
    return Promise.reject(error?.response?.data || error?.message || 'Wrong Services');
  }
);

export default axiosServices;

export async function fetcher(args) {
  const [url, config] = Array.isArray(args) ? args : [args];
  const res = await axiosServices.get(url, { ...config });
  return res.data;
}
