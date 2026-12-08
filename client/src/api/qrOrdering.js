// Staff side of customer ordering from table QR codes and NFC tags (Tenant.qrOrderingEnabled).
import axios from '../utils/axios';

const base = '/api/v1/qr-ordering';
const data = (response) => response?.data?.data;
const body = (response) => response?.data;
const origin = () => window.location.origin;

export const fetchPendingQrOrders = () => axios.get(`${base}/orders/pending`).then(data);
// A waiter is sent their own tables' requests; `all` asks for every table's (the QR Orders page).
export const fetchPendingServiceRequests = ({ all = false } = {}) => axios.get(`${base}/service/pending${all ? '?all=1' : ''}`).then(data);
export const markServiceRequestDone = (id) => axios.post(`${base}/service/${id}/done`).then(body);
export const fetchQrReviews = () => axios.get(`${base}/reviews`).then(data);
export const fetchQrPaymentNote = (orderIds) => axios.get(`${base}/payment-note`, { params: { orderIds } }).then(data);
export const fetchQrOrders = (params) => axios.get(`${base}/orders`, { params }).then(data);
export const acceptQrOrder = (id) => axios.post(`${base}/orders/${id}/accept`).then(body);
export const rejectQrOrder = (id, reason) => axios.post(`${base}/orders/${id}/reject`, { reason }).then(body);

export const fetchTableLinks = () => axios.get(`${base}/links`, { params: { origin: origin() } }).then(data);
export const createQrCodes = (tableIds) => axios.post(`${base}/links/qr`, { tableIds }).then(body);
export const createNfcTag = (payload) => axios.post(`${base}/links/nfc`, { ...payload, origin: origin() }).then(body);
export const updateTableLink = (id, payload) => axios.patch(`${base}/links/${id}`, { ...payload, origin: origin() }).then(body);
export const regenerateTableLink = (id) => axios.post(`${base}/links/${id}/regenerate`, { origin: origin() }).then(body);
export const deactivateTableLink = (id) => axios.post(`${base}/links/${id}/deactivate`).then(body);
export const fetchQrImages = (tableIds) =>
  axios.get(`${base}/qr-images`, { params: { origin: origin(), tableIds: (tableIds || []).join(',') } }).then(data);
export const fetchQrSettings = () => axios.get(`${base}/settings`, { params: { origin: origin() } }).then(data);
export const saveQrSettings = (payload) => axios.put(`${base}/settings`, { ...payload, origin: origin() }).then(body);
