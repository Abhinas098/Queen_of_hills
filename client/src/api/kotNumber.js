import axios from '../utils/axios';

// Day-wise KOT number. `keys` are the order numbers on the ticket; `fresh` draws a new number (new items
// going to the kitchen); `peek` only reads the number a reprint already has.
export async function fetchKotNumber({ keys, fresh = false, peek = false }) {
  const response = await axios.post('/api/v1/kitchen/kot-number', { keys, fresh, peek });
  return response?.data?.data?.no || '';
}
