import { useState } from 'react';
import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { IconX } from '@tabler/icons-react';

import axios from '../../utils/axios';

const INITIAL = { groupName: '', groupId: '', ownerName: '', ownerEmail: '', ownerPhone: '' };

function slugify(str) {
  return str.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

function Field({ label, name, value, onChange, error, required, type = 'text' }) {
  return (
    <TextField
      fullWidth
      size="small"
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      error={Boolean(error)}
      helperText={error}
      required={required}
      type={type}
    />
  );
}

export default function CreateGroupDialog({ open, onClose, onCreated }) {
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => {
      const next = { ...f, [name]: value };
      if (name === 'groupName' && !f.groupId) {
        next.groupId = slugify(value);
      }
      return next;
    });
    setErrors((er) => ({ ...er, [name]: '' }));
    setApiError('');
  };

  const validate = () => {
    const e = {};
    if (!form.groupName.trim()) e.groupName = 'Group name is required';
    if (!form.groupId.trim()) e.groupId = 'Group ID is required';
    if (!/^[a-z0-9-]+$/.test(form.groupId)) e.groupId = 'Only lowercase letters, numbers, hyphens';
    return e;
  };

  const handleSubmit = async () => {
    const e = validate();
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }

    setLoading(true);
    setApiError('');
    try {
      await axios.post('/api/v1/super-admin/groups', {
        groupId: form.groupId.trim(),
        groupName: form.groupName.trim(),
        ownerContact: {
          name: form.ownerName || undefined,
          email: form.ownerEmail || undefined,
          phone: form.ownerPhone || undefined,
        },
      });

      setForm(INITIAL);
      setErrors({});
      onCreated();
      onClose();
    } catch (err) {
      setApiError(err?.message || 'Failed to create group. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setForm(INITIAL);
    setErrors({});
    setApiError('');
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h4" fontWeight={700}>New Group</Typography>
            <Typography variant="body2" color="text.secondary" mt={0.25}>
              A chain / multi-property owner — properties are linked to it afterward from each
              company's Edit screen.
            </Typography>
          </Box>
          <IconButton onClick={handleClose} size="small" disabled={loading}>
            <IconX size={18} />
          </IconButton>
        </Stack>
      </DialogTitle>

      <Divider />

      <DialogContent sx={{ pt: 3 }}>
        {apiError && (
          <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{apiError}</Alert>
        )}

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Field label="Group Name" name="groupName" value={form.groupName} onChange={handleChange} error={errors.groupName} required />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Field label="Group ID" name="groupId" value={form.groupId} onChange={handleChange} error={errors.groupId} required />
          </Grid>
        </Grid>

        <Divider sx={{ my: 2 }} />

        <Typography
          variant="subtitle2"
          fontWeight={700}
          color="text.secondary"
          mb={1.5}
          textTransform="uppercase"
          letterSpacing={0.8}
          fontSize={11}
        >
          Owner Contact (optional)
        </Typography>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Field label="Owner Name" name="ownerName" value={form.ownerName} onChange={handleChange} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Field label="Owner Email" name="ownerEmail" value={form.ownerEmail} onChange={handleChange} type="email" />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Field label="Owner Phone" name="ownerPhone" value={form.ownerPhone} onChange={handleChange} />
          </Grid>
        </Grid>
      </DialogContent>

      <Divider />

      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button onClick={handleClose} disabled={loading} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={loading}
          variant="contained"
          sx={{ borderRadius: 2, textTransform: 'none', minWidth: 140 }}
          startIcon={loading ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {loading ? 'Creating...' : 'Create Group'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CreateGroupDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};
