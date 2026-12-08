// "Verify" on a restaurant bill (Tenant.billVerifyEnabled): permanent deletion, company admin only.
import axios from '../utils/axios';

export async function fetchVerifyPreview(billId) {
  const response = await axios.get(`/api/v1/pos/transactions/${billId}/verify-preview`);
  return response?.data?.data;
}

export async function verifyBill(billId, confirmBillNo) {
  const response = await axios.post(`/api/v1/pos/transactions/${billId}/verify`, { confirmBillNo });
  return response?.data;
}
