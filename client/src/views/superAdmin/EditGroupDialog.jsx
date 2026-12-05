import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { IconX } from '@tabler/icons-react';

import axios from '../../utils/axios';

function Field({ label, name, value, onChange, type = 'text', helperText }) {
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      type={type}
      helperText={helperText}
    />
  );
}

export default function EditGroupDialog({ group, open, onClose, onSaved }) {
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [form, setForm] = useState({});
  const [adminForm, setAdminForm] = useState({ name: '', email: '', password: '' });

  const [savingDetails, setSavingDetails] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [error, setError] = useState('');
  const [adminError, setAdminError] = useState('');

  useEffect(() => {
    if (!group || !open) return;
    setError('');
    setAdminError('');
    setAdminForm({ name: '', email: '', password: '' });
    setDetailLoading(true);
    axios
      .get(`/api/v1/super-admin/groups/${group.groupId}`)
      .then((res) => {
        const data = res.data.data;
        setDetail(data);
        setForm({
          groupName: data.groupName || '',
          ownerName: data.ownerContact?.name || '',
          ownerEmail: data.ownerContact?.email || '',
          ownerPhone: data.ownerContact?.phone || '',
          active: data.active ?? true,
        });
        setAdminForm((f) => ({ ...f, name: data.groupAdmin?.name || '', email: data.groupAdmin?.email || '' }));
      })
      .catch(() => setError('Failed to load group details'))
      .finally(() => setDetailLoading(false));
  }, [group, open]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }));
    setError('');
  };

  const handleAdminChange = (e) => {
    const { name, value } = e.target;
    setAdminForm((f) => ({ ...f, [name]: value }));
    setAdminError('');
  };

  const handleClose = () => {
    if (savingDetails || savingAdmin) return;
    onClose();
  };

  const handleSaveDetails = async () => {
    if (!form.groupName?.trim()) { setError('Group name is required'); return; }
    setSavingDetails(true);
    setError('');
    try {
      await axios.patch(`/api/v1/super-admin/groups/${group.groupId}`, {
        groupName: form.groupName.trim(),
        ownerContact: {
          name: form.ownerName || undefined,
          email: form.ownerEmail || undefined,
          phone: form.ownerPhone || undefined,
        },
        active: form.active,
      });
      onSaved('Group updated');
    } catch (err) {
      setError(err?.message || 'Failed to update group');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleSaveAdmin = async () => {
    if (!adminForm.email?.trim()) { setAdminError('Email is required'); return; }
    if (!detail?.groupAdmin && !adminForm.password) { setAdminError('Password is required to create the login'); return; }
    setSavingAdmin(true);
    setAdminError('');
    try {
      await axios.patch(`/api/v1/super-admin/groups/${group.groupId}/admin`, {
        name: adminForm.name || undefined,
        email: adminForm.email.trim(),
        password: adminForm.password,
      });
      setAdminForm((f) => ({ ...f, password: '' }));
      onSaved('Group Admin login saved');
    } catch (err) {
      setAdminError(err?.message || 'Failed to save Group Admin login');
    } finally {
      setSavingAdmin(false);
    }
  };

  if (!group) return null;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1.5 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h4" fontWeight={700}>Manage Group</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
              /{group.groupId}
            </Typography>
          </Box>
          <IconButton size="small" onClick={handleClose} disabled={savingDetails || savingAdmin}>
            <IconX size={18} />
          </IconButton>
        </Stack>
      </DialogTitle>

      <Divider />

      {detailLoading ? (
        <DialogContent sx={{ py: 6 }}>
          <Stack alignItems="center"><CircularProgress size={28} /></Stack>
        </DialogContent>
      ) : (
        <DialogContent sx={{ pt: 2.5 }}>
          {error && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>}

          {/* Group details */}
          <Grid container spacing={2} mb={2}>
            <Grid size={12}>
              <Field label="Group Name *" name="groupName" value={form.groupName || ''} onChange={handleChange} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Field label="Owner Name" name="ownerName" value={form.ownerName || ''} onChange={handleChange} />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Field label="Owner Email" name="ownerEmail" value={form.ownerEmail || ''} onChange={handleChange} type="email" />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Field label="Owner Phone" name="ownerPhone" value={form.ownerPhone || ''} onChange={handleChange} />
            </Grid>
            <Grid size={12}>
              <FormControlLabel
                control={<Switch name="active" checked={form.active ?? true} onChange={handleChange} size="small" />}
                label={<Typography variant="caption" fontWeight={600}>Group Active (suspending only disables the Group Admin login — properties are unaffected)</Typography>}
              />
            </Grid>
          </Grid>

          <Stack direction="row" justifyContent="flex-end" mb={3}>
            <Button
              onClick={handleSaveDetails}
              disabled={savingDetails}
              variant="contained"
              size="small"
              sx={{ borderRadius: 2, textTransform: 'none' }}
              startIcon={savingDetails ? <CircularProgress size={14} color="inherit" /> : null}
            >
              {savingDetails ? 'Saving...' : 'Save Details'}
            </Button>
          </Stack>

          {/* Linked properties — read-only; assignment happens from each company's Edit screen */}
          <Box sx={{ bgcolor: 'grey.50', borderRadius: 2, p: 2, border: '1px solid', borderColor: 'divider', mb: 2.5 }}>
            <Typography variant="subtitle2" fontWeight={700} color="text.primary" mb={1}>
              Linked Properties ({detail?.properties?.length || 0})
            </Typography>
            {!detail?.properties?.length ? (
              <Typography variant="caption" color="text.secondary">
                None yet — assign a company to this group from its Edit screen on the Companies page.
              </Typography>
            ) : (
              <List dense disablePadding>
                {detail.properties.map((p) => (
                  <ListItem key={p.tenantId} disableGutters sx={{ py: 0.5 }}>
                    <ListItemText
                      primary={<Typography variant="body2" fontWeight={600}>{p.name}</Typography>}
                      secondary={`/${p.tenantId} · ${p.plan}`}
                    />
                    <Chip label={p.active ? 'Active' : 'Inactive'} size="small" color={p.active ? 'success' : 'default'} sx={{ fontSize: 10 }} />
                  </ListItem>
                ))}
              </List>
            )}
          </Box>

          {/* Group Admin login */}
          <Box sx={{ bgcolor: 'grey.50', borderRadius: 2, p: 2, border: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" alignItems="center" spacing={1} mb={1.5}>
              <Typography variant="subtitle2" fontWeight={700} color="text.primary">
                Group Admin Login
              </Typography>
              <Typography variant="caption" sx={{ bgcolor: 'rgba(0,0,0,0.06)', borderRadius: 1, px: 0.75, py: 0.25, color: 'text.secondary', fontWeight: 600 }}>
                Read-only dashboard — not built yet
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
              This login lets the group owner see a consolidated, read-only view across their
              properties. Credentials are saved here now; the login page and dashboard itself are
              future work (see docs/FUTURE-PLAN-multi-property.md).
            </Typography>

            {adminError && <Alert severity="error" sx={{ mb: 1.5, borderRadius: 2 }}>{adminError}</Alert>}

            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Name" name="name" value={adminForm.name} onChange={handleAdminChange} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Login Email" name="email" value={adminForm.email} onChange={handleAdminChange} type="email" />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field
                  label={detail?.groupAdmin ? 'New Password' : 'Password'}
                  name="password"
                  value={adminForm.password}
                  onChange={handleAdminChange}
                  type="password"
                  helperText={detail?.groupAdmin ? 'Leave blank to keep current password' : undefined}
                />
              </Grid>
            </Grid>

            <Stack direction="row" justifyContent="flex-end" mt={1.5}>
              <Button
                onClick={handleSaveAdmin}
                disabled={savingAdmin}
                variant="contained"
                size="small"
                sx={{ borderRadius: 2, textTransform: 'none' }}
                startIcon={savingAdmin ? <CircularProgress size={14} color="inherit" /> : null}
              >
                {savingAdmin ? 'Saving...' : detail?.groupAdmin ? 'Update Login' : 'Create Login'}
              </Button>
            </Stack>
          </Box>
        </DialogContent>
      )}
    </Dialog>
  );
}

EditGroupDialog.propTypes = {
  group: PropTypes.object,
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};
