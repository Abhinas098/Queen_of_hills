import { useEffect, useState } from 'react';

import CloudSyncRoundedIcon from '@mui/icons-material/CloudSyncRounded';
import CloudDoneRoundedIcon from '@mui/icons-material/CloudDoneRounded';
import CloudOffRoundedIcon from '@mui/icons-material/CloudOffRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Grid from '@mui/system/Grid';
import { useSnackbar } from 'notistack';

import MainCard from '../../ui-component/cards/MainCard';
import axios from '../../utils/axios';

export default function CloudSyncSettings() {
  const { enqueueSnackbar } = useSnackbar();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [running, setRunning] = useState(false);
  const [reachable, setReachable] = useState(null);
  const [conflicts, setConflicts] = useState([]);

  const [tenantOptions, setTenantOptions] = useState([]);
  const [tenantsLoading, setTenantsLoading] = useState(false);
  const [tenantsError, setTenantsError] = useState('');

  const [enabled, setEnabled] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState(null); // { tenantId, name, dbName, domain }
  const [cloudTenantName, setCloudTenantName] = useState(''); // from saved config, for display before options load
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [lastRunAt, setLastRunAt] = useState(null);
  const [lastRunStatus, setLastRunStatus] = useState('never');
  const [lastRunError, setLastRunError] = useState('');

  const loadConfig = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get('/api/v1/sync/config');
      const config = data.data;
      setEnabled(Boolean(config.enabled));
      setCloudTenantName(config.cloudTenantName || '');
      if (config.cloudTenantId) {
        setSelectedTenant({
          tenantId: config.cloudTenantId,
          name: config.cloudTenantName || config.cloudTenantId,
          dbName: config.cloudDbName || '',
        });
      }
      setIntervalMinutes(config.intervalMinutes || 5);
      setLastRunAt(config.lastRunAt || null);
      setLastRunStatus(config.lastRunStatus || 'never');
      setLastRunError(config.lastRunError || '');
    } catch (err) {
      enqueueSnackbar(err?.message || 'Failed to load sync settings', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const loadConflicts = async () => {
    try {
      const { data } = await axios.get('/api/v1/sync/conflicts');
      setConflicts(data.data || []);
    } catch (_) {
      // non-fatal — conflicts list is secondary information
    }
  };

  // Populated only from the live cloud tenant registry — a company is picked from this
  // list, never typed, so a typo can no longer point sync at the wrong database.
  const loadCloudTenants = async () => {
    setTenantsLoading(true);
    setTenantsError('');
    try {
      const { data } = await axios.get('/api/v1/sync/cloud-tenants');
      setTenantOptions(data.data || []);
    } catch (err) {
      setTenantsError(err?.message || 'Could not reach the cloud tenant list — check your internet connection');
    } finally {
      setTenantsLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
    loadConflicts();
    loadCloudTenants();
  }, []);

  const handleSave = async () => {
    if (!selectedTenant) {
      enqueueSnackbar('Pick a company from the list first', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await axios.put('/api/v1/sync/config', {
        enabled,
        cloudTenantId: selectedTenant.tenantId,
        intervalMinutes: Number(intervalMinutes)
      });
      enqueueSnackbar('Cloud Sync settings saved', { variant: 'success' });
      await loadConfig();
    } catch (err) {
      enqueueSnackbar(err?.message || 'Failed to save settings', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!selectedTenant) return;
    setTesting(true);
    setReachable(null);
    try {
      const { data } = await axios.post('/api/v1/sync/test-connection', { cloudDbName: selectedTenant.dbName });
      setReachable(Boolean(data.data?.reachable && data.data?.verified));
    } catch (err) {
      setReachable(false);
      enqueueSnackbar(err?.message || 'Test failed', { variant: 'error' });
    } finally {
      setTesting(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      const { data } = await axios.post('/api/v1/sync/run');
      const result = data.data;
      if (result.skipped) {
        enqueueSnackbar(result.reason || 'Sync skipped', { variant: 'warning' });
      } else {
        enqueueSnackbar(
          `Sync complete — pushed ${result.pushed}, pulled ${result.pulled}, conflicts ${result.conflicts}`,
          { variant: 'success' }
        );
      }
      await loadConfig();
      await loadConflicts();
    } catch (err) {
      enqueueSnackbar(err?.message || 'Sync failed', { variant: 'error' });
    } finally {
      setRunning(false);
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
      <MainCard
        border
        boxShadow
        sx={{
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #92400E 0%, #D97706 58%, #F59E0B 100%)',
          color: '#fff',
          mb: 3
        }}
      >
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={3} justifyContent="space-between" alignItems={{ lg: 'center' }}>
          <Box sx={{ maxWidth: 680 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, flexWrap: 'wrap' }}>
              <CloudSyncRoundedIcon />
              <Typography variant="overline" sx={{ letterSpacing: 1.2, opacity: 0.8 }}>
                OFFLINE INSTALL
              </Typography>
            </Stack>
            <Typography variant="h2" sx={{ mb: 1.25 }}>
              Cloud Sync
            </Typography>
            <Typography variant="body1" sx={{ opacity: 0.86 }}>
              While offline, everything stays local. When this PC is back online, it pushes local changes to the cloud and pulls in
              anything changed there — so nothing entered offline gets lost.
            </Typography>
          </Box>

          <Stack spacing={1.25} sx={{ minWidth: { lg: 240 }, flexWrap: 'wrap' }}>
            {cloudTenantName && (
              <Chip
                icon={<CloudSyncRoundedIcon htmlColor="#fff" />}
                label={`Syncing to: ${cloudTenantName}`}
                sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', justifyContent: 'flex-start', fontWeight: 700 }}
              />
            )}
            <Chip
              icon={
                lastRunStatus === 'success' ? (
                  <CloudDoneRoundedIcon htmlColor="#fff" />
                ) : lastRunStatus === 'error' ? (
                  <WarningAmberRoundedIcon htmlColor="#fff" />
                ) : (
                  <CloudOffRoundedIcon htmlColor="#fff" />
                )
              }
              label={lastRunAt ? `Last synced: ${new Date(lastRunAt).toLocaleString()}` : 'Never synced yet'}
              sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', justifyContent: 'flex-start' }}
            />
          </Stack>
        </Stack>
      </MainCard>

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <MainCard border boxShadow sx={{ height: '100%' }}>
            <Typography variant="h4" sx={{ mb: 2 }}>
              Settings
            </Typography>

            <Stack spacing={2.5}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="subtitle1">Enable Cloud Sync</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Turns automatic background sync on/off
                  </Typography>
                </Box>
                <Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              </Stack>

              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Company (Cloud Tenant) *
                </Typography>
                <Autocomplete
                  fullWidth
                  loading={tenantsLoading}
                  options={tenantOptions}
                  value={selectedTenant}
                  isOptionEqualToValue={(option, value) => option.tenantId === value.tenantId}
                  getOptionLabel={(option) => option.name || option.dbName || ''}
                  onChange={(e, newValue) => {
                    setSelectedTenant(newValue);
                    setReachable(null);
                  }}
                  renderOption={(props, option) => (
                    <Box component="li" {...props} key={option.tenantId}>
                      <Stack>
                        <Typography variant="body2">{option.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {option.domain} · {option.dbName}
                        </Typography>
                      </Stack>
                    </Box>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={cloudTenantName ? `Currently: ${cloudTenantName}` : 'Select the company…'}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  )}
                />
                {tenantsError && (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="caption" color="error">
                      {tenantsError}
                    </Typography>
                    <Button size="small" onClick={loadCloudTenants} sx={{ minWidth: 0, p: 0 }}>
                      Retry
                    </Button>
                  </Stack>
                )}
                <Typography variant="caption" color="text.secondary">
                  Picked from your live tenant list, not typed — this can't point at the wrong company by mistake.
                </Typography>
              </Stack>

              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Auto-Sync Interval (minutes)
                </Typography>
                <TextField
                  fullWidth
                  type="number"
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>

              {reachable !== null && (
                <Chip
                  icon={reachable ? <CloudDoneRoundedIcon /> : <CloudOffRoundedIcon />}
                  color={reachable ? 'success' : 'error'}
                  label={reachable ? 'Cloud reachable' : 'Cloud not reachable'}
                  variant="outlined"
                  sx={{ alignSelf: 'flex-start' }}
                />
              )}

              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                <Button
                  variant="outlined"
                  onClick={handleTestConnection}
                  disabled={testing || !selectedTenant}
                  sx={{ borderRadius: 2 }}
                >
                  {testing ? 'Testing…' : 'Test Connection'}
                </Button>
                <Button
                  variant="contained"
                  onClick={handleSave}
                  disabled={saving || !selectedTenant}
                  sx={{ borderRadius: 2, background: 'linear-gradient(135deg, #92400E 0%, #F59E0B 100%)' }}
                >
                  {saving ? 'Saving…' : 'Save Settings'}
                </Button>
              </Stack>
            </Stack>
          </MainCard>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <MainCard border boxShadow sx={{ height: '100%' }}>
            <Typography variant="h4" sx={{ mb: 2 }}>
              Sync Now
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Runs an on-demand sync right now, instead of waiting for the next automatic interval. Requires an internet connection.
            </Typography>
            <Button
              variant="contained"
              onClick={handleRunNow}
              disabled={running || !selectedTenant}
              startIcon={running ? <CircularProgress size={16} color="inherit" /> : <CloudSyncRoundedIcon />}
              sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #92400E 0%, #F59E0B 100%)' }}
            >
              {running ? 'Syncing…' : 'Sync Now'}
            </Button>

            {lastRunStatus === 'error' && lastRunError && (
              <Typography variant="body2" color="error" sx={{ mt: 2 }}>
                Last run failed: {lastRunError}
              </Typography>
            )}
          </MainCard>
        </Grid>

        <Grid size={{ xs: 12 }}>
          <MainCard border boxShadow>
            <Typography variant="h4" sx={{ mb: 0.5 }}>
              Sync Conflicts
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Records changed both offline and online before they synced. The more recent edit was kept automatically — the other is
              logged here for reference.
            </Typography>
            <Divider sx={{ mb: 2 }} />
            {conflicts.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No conflicts recorded.
              </Typography>
            ) : (
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Collection</TableCell>
                      <TableCell>Document ID</TableCell>
                      <TableCell>Local Updated</TableCell>
                      <TableCell>Cloud Updated</TableCell>
                      <TableCell>Kept</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {conflicts.map((c) => (
                      <TableRow key={c._id}>
                        <TableCell>{c.collectionName}</TableCell>
                        <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{c.docId}</TableCell>
                        <TableCell>{c.localUpdatedAt ? new Date(c.localUpdatedAt).toLocaleString() : '-'}</TableCell>
                        <TableCell>{c.cloudUpdatedAt ? new Date(c.cloudUpdatedAt).toLocaleString() : '-'}</TableCell>
                        <TableCell>
                          <Chip size="small" label={c.winner} color={c.winner === 'local' ? 'primary' : 'secondary'} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
