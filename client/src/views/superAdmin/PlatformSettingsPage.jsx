import { useEffect, useState } from 'react';

import HeadsetMicRoundedIcon from '@mui/icons-material/HeadsetMicRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import axios from '../../utils/axios';

export default function PlatformSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ enabled: false, phone: '', email: '', whatsapp: '' });
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  const showToast = (message, severity = 'success') => setToast({ open: true, message, severity });

  useEffect(() => {
    (async () => {
      try {
        const res = await axios.get('/api/v1/super-admin/platform-settings');
        const sc = res.data?.data?.supportContact || {};
        setForm({
          enabled: sc.enabled ?? false,
          phone: sc.phone || '',
          email: sc.email || '',
          whatsapp: sc.whatsapp || '',
        });
      } catch {
        showToast('Failed to load platform settings', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleChange = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await axios.patch('/api/v1/super-admin/platform-settings', { supportContact: form });
      showToast('Platform settings saved');
    } catch {
      showToast('Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Typography variant="h3" fontWeight={700} sx={{ mb: 0.5 }}>Platform Settings</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Applies to every company on the platform.
      </Typography>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Paper variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 } }}>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
              <Box
                sx={{
                  width: 44, height: 44, borderRadius: 2.5, flexShrink: 0,
                  background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)',
                  display: 'grid', placeItems: 'center',
                }}
              >
                <HeadsetMicRoundedIcon sx={{ color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" fontWeight={800}>Need Help? Contact Support</Typography>
                <Typography variant="caption" color="text.secondary">
                  Sidebar widget shown to every company's users
                </Typography>
              </Box>
            </Stack>

            <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 3 }}>
              <Switch checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))} />
              <Typography variant="body2">
                {form.enabled ? 'Widget is visible to all companies' : 'Widget is hidden for all companies'}
              </Typography>
            </Stack>

            {form.enabled && !form.phone && !form.email && !form.whatsapp && (
              <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                Enabled, but no contact method filled in yet — fill at least one below.
              </Alert>
            )}

            <Stack spacing={2}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone</Typography>
                <TextField fullWidth placeholder="+91 90000 00000" value={form.phone} onChange={handleChange('phone')}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Email</Typography>
                <TextField fullWidth placeholder="support@yourcompany.com" value={form.email} onChange={handleChange('email')}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>WhatsApp Number</Typography>
                <TextField fullWidth placeholder="919000000000 (country code, no +)" value={form.whatsapp} onChange={handleChange('whatsapp')}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Stack>

            <Stack direction="row" justifyContent="flex-end" sx={{ mt: 3 }}>
              <Button
                variant="contained"
                disabled={saving}
                onClick={handleSave}
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                sx={{ borderRadius: 2, textTransform: 'none', px: 3, background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)' }}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} variant="filled" sx={{ borderRadius: 2 }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
