// Platform admin: give one restaurant admin several restaurants. Each restaurant is linked to its own
// company-admin user, chosen here; nothing is matched by e-mail automatically.
import PropTypes from 'prop-types';
import { useCallback, useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import axios from '../../utils/axios';

const BASE = '/api/v1/super-admin';
const errorText = (error, fallback) => error?.message || fallback;
const labelSx = { fontWeight: 700, color: 'text.secondary' };

function AccountRow({ row, onChange, onRemove }) {
  const [options, setOptions] = useState([]);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const tenantId = row.tenantId;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      axios
        .get(`${BASE}/companies`, { params: { search: query, limit: 50 } })
        .then((res) => !cancelled && setOptions((res.data.data || []).map((c) => ({ tenantId: c.tenantId, name: c.name }))))
        .catch(() => {});
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    setUsers([]);
    if (!tenantId) return undefined;
    let cancelled = false;
    axios
      .get(`${BASE}/companies/${tenantId}/admins`)
      .then((res) => !cancelled && setUsers(res.data.data || []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const company = tenantId ? { tenantId, name: row.company || tenantId } : null;
  const userValue = users.some((u) => u.userId === row.userId) ? row.userId : '';

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'stretch', sm: 'center' }}>
      <Autocomplete
        sx={{ flex: 1, minWidth: 0 }}
        options={options}
        value={company}
        getOptionLabel={(option) => `${option.name} (${option.tenantId})`}
        isOptionEqualToValue={(option, value) => option.tenantId === value.tenantId}
        filterOptions={(list) => list}
        onInputChange={(_, value, reason) => reason === 'input' && setQuery(value)}
        onChange={(_, value) => onChange({ tenantId: value?.tenantId || '', company: value?.name || '', userId: '' })}
        renderInput={(params) => <TextField {...params} placeholder="Restaurant" />}
      />
      <TextField
        select
        sx={{ flex: 1, minWidth: 0 }}
        value={userValue}
        disabled={!tenantId}
        onChange={(e) => onChange({ userId: e.target.value })}
        SelectProps={{ displayEmpty: true }}
      >
        <MenuItem value="" disabled>
          Admin user there
        </MenuItem>
        {users.map((u) => (
          <MenuItem key={u.userId} value={u.userId}>
            {u.name} · {u.email || u.phone}
          </MenuItem>
        ))}
      </TextField>
      <IconButton onClick={onRemove} aria-label="Remove restaurant">
        <DeleteOutlineRoundedIcon />
      </IconButton>
    </Stack>
  );
}
AccountRow.propTypes = { row: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired, onRemove: PropTypes.func.isRequired };

const blankRow = () => ({ key: Math.random().toString(36).slice(2), tenantId: '', company: '', userId: '' });

function EditDialog({ group, onClose, onSaved }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [name, setName] = useState(group?.name || '');
  const [rows, setRows] = useState(() => (group ? group.accounts.map((a) => ({ ...blankRow(), ...a })) : [blankRow(), blankRow()]));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const change = (key, patch) => setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const complete = rows.filter((row) => row.tenantId && row.userId);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = { name, accounts: complete.map(({ tenantId, userId }) => ({ tenantId, userId })) };
      if (group) await axios.patch(`${BASE}/admin-accounts/${group._id}`, payload);
      else await axios.post(`${BASE}/admin-accounts`, payload);
      onSaved();
    } catch (err) {
      setError(errorText(err, 'Could not save.'));
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="md" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: { xs: 2, sm: 3 } }}>
        <Typography variant="h4" component="span">
          {group ? 'Edit restaurant admin' : 'New restaurant admin'}
        </Typography>
        <IconButton size="small" onClick={onClose} disabled={saving} aria-label="Close">
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={labelSx}>
              Admin name *
            </Typography>
            <TextField fullWidth value={name} onChange={(e) => setName(e.target.value)} />
          </Stack>
          <Typography variant="caption" sx={labelSx}>
            Restaurants (at least two)
          </Typography>
          {rows.map((row) => (
            <AccountRow
              key={row.key}
              row={row}
              onChange={(patch) => change(row.key, patch)}
              onRemove={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
            />
          ))}
          <Box>
            <Button startIcon={<AddRoundedIcon />} onClick={() => setRows((prev) => [...prev, blankRow()])}>
              Add restaurant
            </Button>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, flexWrap: 'wrap' }}>
        <Button color="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={saving || !name.trim() || complete.length < 2}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
EditDialog.propTypes = { group: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

export default function AdminAccountsPage() {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(undefined);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${BASE}/admin-accounts`);
      setGroups(res.data.data || []);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Could not load.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (group) => {
    if (!window.confirm(`Stop ${group.name} switching between these restaurants? No restaurant or user is deleted.`)) return;
    try {
      await axios.delete(`${BASE}/admin-accounts/${group._id}`);
      load();
    } catch (err) {
      setError(errorText(err, 'Could not remove.'));
    }
  };

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1.5}>
        <Box>
          <Typography variant="h3">Restaurant Admins</Typography>
          <Typography variant="body2" color="text.secondary">
            Admins who run several restaurants and switch between them from their profile menu.
          </Typography>
        </Box>
        <Box>
          <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setEditing(null)}>
            New
          </Button>
        </Box>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {loading && <LinearProgress />}
      {!loading && !groups.length && !error && (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography color="text.secondary">No admin has more than one restaurant yet.</Typography>
        </Paper>
      )}
      {groups.map((group) => (
        <Paper key={group._id} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h5">{group.name}</Typography>
            <Box>
              <IconButton onClick={() => setEditing(group)} aria-label="Edit">
                <EditRoundedIcon fontSize="small" />
              </IconButton>
              <IconButton onClick={() => remove(group)} aria-label="Remove">
                <DeleteOutlineRoundedIcon fontSize="small" />
              </IconButton>
            </Box>
          </Stack>
          <Stack spacing={1} sx={{ mt: 1 }}>
            {group.accounts.map((account) => (
              <Stack key={account.tenantId} direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {account.company}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {account.userName} {account.email && `· ${account.email}`}
                </Typography>
                {!account.usable && <Chip size="small" color="warning" label="Not usable: inactive or not an admin" />}
              </Stack>
            ))}
          </Stack>
        </Paper>
      ))}
      {editing !== undefined && (
        <EditDialog
          group={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            load();
          }}
        />
      )}
    </Stack>
  );
}
