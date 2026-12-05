import { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';

import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';

import {
  createConnection,
  fetchConnections,
  reconcileConnection,
  rotateConnectionSecret,
  toWebhookUrl,
  updateConnection
} from '../../../api/onlineOrders';
import copyText from '../../../utils/copyText';
import { GRADIENT, HEALTH } from './constants';

const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function Label({ children }) {
  return (
    <Typography variant="caption" display="block" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75 }}>
      {children}
    </Typography>
  );
}

Label.propTypes = { children: PropTypes.node.isRequired };

const when = (date) => (date ? new Date(date).toLocaleString('en-IN') : 'never');

function ConnectionEditor({ connection, run }) {
  const [form, setForm] = useState(connection);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const setOutlet = (index, patch) => set({ outlets: form.outlets.map((o, i) => (i === index ? { ...o, ...patch } : o)) });
  const health = HEALTH[connection.health];

  const save = () =>
    run(
      () =>
        updateConnection(connection.id, {
          name: form.name,
          active: form.active,
          autoReady: form.autoReady,
          defaultPrepTime: Number(form.defaultPrepTime),
          outlets: form.outlets.map(({ vendor, resId, label }) => ({ vendor, resId, label }))
        }),
      'Saved'
    );

  const rotate = () => {
    if (window.confirm('The current link stops working immediately. Give Dyno the new link. Continue?')) {
      run(() => rotateConnectionSecret(connection.id), 'New link created');
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 3 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Chip size="small" color={health.color} label={health.label} />
          <Typography variant="caption" color="text.secondary">
            Last contact: {when(connection.lastSeenAt)} · URL ends …{connection.secretHint}
          </Typography>
        </Stack>
        {connection.lastError && (
          <Alert severity="warning">
            Last problem: {connection.lastError} ({when(connection.lastErrorAt)})
          </Alert>
        )}
        <Grid container spacing={1.5}>
          <Grid size={{ xs: 12, sm: 8 }}>
            <Label>Name (for this restaurant PC) *</Label>
            <TextField fullWidth size="small" value={form.name} onChange={(e) => set({ name: e.target.value })} sx={fieldSx} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Label>Default prep time (min)</Label>
            <TextField
              fullWidth
              size="small"
              type="number"
              value={form.defaultPrepTime}
              onChange={(e) => set({ defaultPrepTime: e.target.value })}
              sx={fieldSx}
            />
          </Grid>
        </Grid>
        <Stack direction="row" flexWrap="wrap" useFlexGap columnGap={2}>
          <FormControlLabel control={<Switch checked={form.active} onChange={(e) => set({ active: e.target.checked })} />} label="Active" />
          <FormControlLabel
            control={<Switch checked={form.autoReady} onChange={(e) => set({ autoReady: e.target.checked })} />}
            label="Tell Zomato / Swiggy when the kitchen marks it ready"
          />
        </Stack>

        <Label>Restaurant IDs (the same ones entered in Dyno)</Label>
        {form.outlets.map((outlet, index) => {
          const saved = connection.outlets.find((o) => o.vendor === outlet.vendor && o.resId === outlet.resId);
          return (
            <Grid container spacing={1} key={outlet.id || index} alignItems="center">
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField
                  select
                  fullWidth
                  size="small"
                  value={outlet.vendor}
                  onChange={(e) => setOutlet(index, { vendor: e.target.value })}
                  inputProps={{ 'aria-label': 'Platform' }}
                  sx={fieldSx}
                >
                  <MenuItem value="zomato">Zomato</MenuItem>
                  <MenuItem value="swiggy">Swiggy</MenuItem>
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Restaurant ID"
                  value={outlet.resId}
                  onChange={(e) => setOutlet(index, { resId: e.target.value.trim() })}
                  sx={fieldSx}
                />
              </Grid>
              <Grid size={{ xs: 10, sm: 5 }}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Outlet name"
                  value={outlet.label}
                  onChange={(e) => setOutlet(index, { label: e.target.value })}
                  sx={fieldSx}
                />
              </Grid>
              <Grid size={{ xs: 2, sm: 1 }}>
                <IconButton aria-label="Remove restaurant ID" onClick={() => set({ outlets: form.outlets.filter((_, i) => i !== index) })}>
                  <DeleteOutlineRoundedIcon fontSize="small" />
                </IconButton>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Typography variant="caption" color="text.secondary">
                  {saved ? `Last checked: ${when(saved.lastPollAt)} · last order: ${when(saved.lastOrderAt)}` : 'Not saved yet'}
                </Typography>
              </Grid>
            </Grid>
          );
        })}
        <Box>
          <Button
            size="small"
            startIcon={<AddRoundedIcon />}
            onClick={() => set({ outlets: [...form.outlets, { vendor: 'zomato', resId: '', label: '' }] })}
          >
            Add restaurant ID
          </Button>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="flex-end">
          <Button size="small" color="warning" onClick={rotate}>
            New link for Dyno
          </Button>
          <Button size="small" onClick={() => run(() => reconcileConnection(connection.id), 'Order history will be checked shortly')}>
            Check order history
          </Button>
          <Button size="small" variant="contained" onClick={save}>
            Save
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}

ConnectionEditor.propTypes = { connection: PropTypes.object.isRequired, run: PropTypes.func.isRequired };

export default function ConnectionsDialog({ onClose, notify }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [connections, setConnections] = useState([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookReady, setWebhookReady] = useState(true);
  // Bumped after every change so each editor restarts from the saved values.
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      setConnections(await fetchConnections());
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e?.message || 'Could not load the connections');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (task, message) => {
    setError('');
    try {
      const result = await task();
      if (result?.webhookPath) {
        setWebhookUrl(result.webhookUrl || toWebhookUrl(result.webhookPath));
        setWebhookReady(result.webhookReady !== false);
      }
      notify(typeof result === 'string' ? result : message, 'success');
      await load();
    } catch (e) {
      setError(e?.message || 'That did not work');
    }
  };

  const add = () =>
    run(async () => {
      const result = await createConnection(name);
      setName('');
      return result;
    }, 'Connection created');

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="md"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Box>
              <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Dyno connections</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', mt: 0.3 }}>
                One connection per restaurant PC running Dyno APIs
              </Typography>
            </Box>
            <IconButton size="small" onClick={onClose} sx={{ color: '#fff' }} aria-label="Close">
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2} sx={{ pt: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {webhookUrl && (
            <Alert severity="success">
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                Copy this now. It is shown only once and works like a password.
              </Typography>
              <Typography variant="body2" sx={{ wordBreak: 'break-all', fontFamily: 'monospace', my: 1 }}>
                {webhookUrl}
              </Typography>
              <Button
                size="small"
                startIcon={<ContentCopyRoundedIcon />}
                onClick={() => copyText(webhookUrl).catch((err) => setError(err.message))}
              >
                Copy
              </Button>
              <Typography variant="caption" display="block">
                On the restaurant PC, open Dyno APIs, go to Webhook Docs, paste it as the Cloud Webhook Host Url and save.
              </Typography>
            </Alert>
          )}
          {webhookUrl && !webhookReady && (
            <Alert severity="warning">
              This link only works on this computer. Dyno needs a public https address, so create the link again from the live website.
            </Alert>
          )}
          <Alert severity="info">
            The Dyno access token stays inside Dyno on the restaurant PC and is not needed here. Never paste it into this system.
          </Alert>

          {connections.map((connection) => (
            <ConnectionEditor key={`${connection.id}-${version}`} connection={connection} run={run} />
          ))}

          <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
            <Label>Add a connection</Label>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                fullWidth
                size="small"
                placeholder="e.g. Main branch billing PC"
                value={name}
                onChange={(e) => setName(e.target.value)}
                sx={fieldSx}
              />
              <Button variant="contained" disabled={!name.trim()} onClick={add} sx={{ borderRadius: 2, whiteSpace: 'nowrap' }}>
                Create link
              </Button>
            </Stack>
          </Paper>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

ConnectionsDialog.propTypes = { onClose: PropTypes.func.isRequired, notify: PropTypes.func.isRequired };
