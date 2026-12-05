import axios from '../utils/axios';

// `type` is "food" or "bar". With dryRun the rows are only checked and nothing is saved.
export async function importMenuRows(type, rows, dryRun, updateExisting = false) {
  const response = await axios.post(`/api/v1/menu-import/${type}`, { rows, dryRun, updateExisting });
  return response?.data?.data;
}

// mode "delete" gives the items on the menu, "trash" the deleted ones.
export async function fetchMenuItemList(mode) {
  const response = await axios.get(`/api/v1/menu-import/${mode === 'trash' ? 'trash' : 'items'}`);
  return response?.data?.data || [];
}

// `action` is "delete" or "restore".
export async function changeMenuItems(action, ids) {
  const response = await axios.post(`/api/v1/menu-import/${action}`, { ids });
  return response?.data?.data;
}

// Delete Items and Trash of a master. `base` is its API path.
export const masterManager = (base) => ({
  list: async (mode) => (await axios.get(`${base}/manage/${mode === 'trash' ? 'trash' : 'items'}`))?.data?.data || [],
  change: async (action, ids) => (await axios.post(`${base}/manage/${action}`, { ids }))?.data?.data
});

// Recipe import into Portion Control. With dryRun the sheets are only checked.
export async function importRecipeSheets(sheets, dryRun, updateExisting) {
  const response = await axios.post('/api/v1/menu-import/recipes', { sheets, dryRun, updateExisting });
  return response?.data?.data;
}
