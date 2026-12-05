import axios from '../utils/axios';

export async function fetchSupportContact() {
  const response = await axios.get('/api/v1/support-contact');
  return response?.data?.data || { enabled: false, phone: '', email: '', whatsapp: '' };
}
