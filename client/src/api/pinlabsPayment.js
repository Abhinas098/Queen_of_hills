import axios from '../utils/axios';

const BASE = '/api/v1/pinelabs';

// Returns { configured, terminals: [{ terminalId, name }] } — multi-terminal (2026-11-19).
export const checkPinelabsConfig = () =>
  axios.get(`${BASE}/config`);

export const initiatePinelabs = ({ amountRupees, mode, payment, terminalId }) =>
  axios.post(`${BASE}/initiate`, { amountRupees, mode, payment, terminalId });

export const pollPinelabsStatus = (transactionNumber) =>
  axios.get(`${BASE}/status/${transactionNumber}`);

export const cancelPinelabs = (transactionNumber) =>
  axios.post(`${BASE}/cancel/${transactionNumber}`);
