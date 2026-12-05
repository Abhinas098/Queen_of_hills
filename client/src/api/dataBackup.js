import axios from '../utils/axios';

export async function restoreDataBackup({ from, to, file }) {
  const formData = new FormData();
  formData.append('backup', file);
  if (from) formData.append('from', from);
  if (to) formData.append('to', to);

  const response = await axios.post('/api/v1/data-backup/restore', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response?.data?.data;
}

export async function fetchDataBackupHistory() {
  const response = await axios.get('/api/v1/data-backup/history');
  return response?.data?.data || [];
}

export async function deleteDataBackupHistoryEntry(id) {
  await axios.delete(`/api/v1/data-backup/history/${id}`);
}

export async function downloadDataBackup({ from, to }) {
  const response = await axios.get('/api/v1/data-backup', {
    params: { from: from || undefined, to: to || undefined },
    responseType: 'blob',
  });

  const disposition = response.headers?.['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const fileName = match ? match[1] : 'backup.sobak';

  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
