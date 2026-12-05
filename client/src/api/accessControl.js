import axios from '../utils/axios';

export async function fetchAccessControlMatrix() {
  const response = await axios.get('/api/v1/access-control');
  return response?.data?.data || { roles: [], permissions: [] };
}

export async function updateAccessControlMatrix(permissions) {
  const response = await axios.put('/api/v1/access-control', { permissions });
  return response?.data?.data || { roles: [], permissions: [] };
}
