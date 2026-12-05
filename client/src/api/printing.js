// Print Agent screens (INTEGRATION.md). The browser only ever talks to our own server.
import axios from '../utils/axios';

const BASE = '/api/v1/printing';
const data = (response) => response?.data?.data;

export const fetchPrintOverview = async () => data(await axios.get(`${BASE}/overview`));
export const createPrintCounter = async (name) => data(await axios.post(`${BASE}/counters`, { name }));
export const newCounterPairCode = async (id) => data(await axios.post(`${BASE}/counters/${id}/pair-code`));
export const saveCounterAssignments = async (id, assignments) => data(await axios.put(`${BASE}/counters/${id}/assignments`, assignments));
export const testCounterPrinter = async (id, printerId) => data(await axios.post(`${BASE}/counters/${id}/test`, { printerId }));
export const saveOnlinePrintRule = async (rule) => data(await axios.put(`${BASE}/online-rules`, rule));
export const removePrintCounter = async (id) => axios.post(`${BASE}/counters/${id}/remove`);
export const createPrintJobs = async (counterId, jobs) => data(await axios.post(`${BASE}/jobs`, { counterId, jobs }));
export const fetchPrintJobStatus = async (ids) => data(await axios.get(`${BASE}/jobs/status`, { params: { ids: ids.join(',') } }));
export const retryPrintJob = async (id) => data(await axios.post(`${BASE}/jobs/${id}/retry`));
export const fetchPrintHistory = async () => data(await axios.get(`${BASE}/jobs`, { params: { limit: 20 } }));

// The server this web app talks to: the Print Agent must be given that address, not the page's.
export const printServerOrigin = () => {
  const base = axios.defaults.baseURL;
  return base ? new URL(base, window.location.origin).origin : window.location.origin;
};
