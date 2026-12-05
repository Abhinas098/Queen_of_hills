import { useEffect, useRef, useState } from 'react';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloudDownloadRoundedIcon from '@mui/icons-material/CloudDownloadRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import RestorePageRoundedIcon from '@mui/icons-material/RestorePageRounded';
import SecurityRoundedIcon from '@mui/icons-material/SecurityRounded';
import StorageRoundedIcon from '@mui/icons-material/StorageRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import { useSnackbar } from 'notistack';

import useAuth from '../../hooks/useAuth';
import {
  deleteDataBackupHistoryEntry,
  downloadDataBackup,
  fetchDataBackupHistory,
  restoreDataBackup,
} from '../../api/dataBackup';

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toDateInputValue(iso) {
  if (!iso) return '';
  return new Date(iso).toISOString().slice(0, 10);
}

// ── Hero banner ───────────────────────────────────────────────────────────
function HeroBanner() {
  return (
    <Paper
      elevation={0}
      sx={{
        borderRadius: 4,
        p: { xs: 2.5, sm: 3.5 },
        mb: 3,
        background: 'linear-gradient(135deg, #FFE8D6 0%, #FFF3E8 60%, #FFFFFF 100%)',
        border: '1px solid',
        borderColor: 'rgba(249,115,22,0.15)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <Stack direction="row" spacing={2} alignItems="center" sx={{ position: 'relative', zIndex: 1 }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: 3,
            flexShrink: 0,
            background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)',
            display: 'grid',
            placeItems: 'center',
            boxShadow: '0 8px 20px rgba(234,88,12,0.35)',
          }}
        >
          <StorageRoundedIcon sx={{ color: '#fff', fontSize: 28 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 800, color: '#7C2D12' }}>
            Data Backup
          </Typography>
          <Typography variant="body2" sx={{ color: '#9A3412', opacity: 0.85 }}>
            Keep your data safe and secure — download encrypted backups for your records.
          </Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

// ── Create Backup panel ──────────────────────────────────────────────────
function BackupPanel({ onBackupComplete }) {
  const { enqueueSnackbar } = useSnackbar();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [downloading, setDownloading] = useState(false);

  const invalidRange = from && to && from > to;

  const handleReset = () => {
    setFrom('');
    setTo('');
  };

  const handleDownload = async () => {
    if (invalidRange) return;
    setDownloading(true);
    try {
      await downloadDataBackup({ from, to });
      enqueueSnackbar('Backup downloaded', { variant: 'success' });
      onBackupComplete?.();
    } catch {
      enqueueSnackbar('Backup failed. Please try again.', { variant: 'error' });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 } }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
        <Box sx={{ width: 4, height: 20, bgcolor: '#F97316', borderRadius: 1 }} />
        <Typography variant="h5" fontWeight={800}>Create Backup</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Download an encrypted backup of your company's own data for a chosen date range.
      </Typography>

      <Alert severity="info" icon={<InfoRoundedIcon />} sx={{ mb: 3, borderRadius: 2, bgcolor: '#FFF4E5', color: '#7C2D12' }}>
        Select the date range and click Download Backup. Leave both dates blank to back up everything.
      </Alert>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              From Date
            </Typography>
            <TextField
              fullWidth
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              To Date
            </Typography>
            <TextField
              fullWidth
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              error={Boolean(invalidRange)}
              helperText={invalidRange ? "'To' date must be after 'From' date" : ' '}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        </Grid>
      </Grid>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1.5} justifyContent="flex-end" sx={{ mt: 1 }}>
        <Button
          variant="outlined"
          color="inherit"
          startIcon={<RestartAltRoundedIcon />}
          onClick={handleReset}
          sx={{ borderRadius: 2, textTransform: 'none' }}
        >
          Reset
        </Button>
        <Button
          variant="contained"
          disabled={downloading || Boolean(invalidRange)}
          startIcon={downloading ? <CircularProgress size={16} color="inherit" /> : <CloudDownloadRoundedIcon />}
          onClick={handleDownload}
          sx={{
            borderRadius: 2,
            textTransform: 'none',
            px: 3,
            background: 'linear-gradient(135deg, #F97316 0%, #EA580C 100%)',
          }}
        >
          {downloading ? 'Preparing...' : 'Download Backup'}
        </Button>
      </Stack>
    </Paper>
  );
}

// ── Backup Benefits sidebar card ─────────────────────────────────────────
function BenefitsCard({ lastBackup }) {
  const benefits = [
    'Keep your data safe & secure',
    'Restore anytime you need',
    'Protect against data loss',
  ];
  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 2.5 }, bgcolor: '#F8FAFC' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <CheckCircleRoundedIcon sx={{ color: '#16A34A' }} fontSize="small" />
        <Typography variant="subtitle1" fontWeight={800}>Backup Benefits</Typography>
      </Stack>
      <Stack spacing={1.2} sx={{ mb: 2 }}>
        {benefits.map((b) => (
          <Stack key={b} direction="row" spacing={1} alignItems="flex-start">
            <CheckCircleRoundedIcon sx={{ color: '#16A34A', fontSize: 18, mt: 0.2 }} />
            <Typography variant="body2" color="text.secondary">{b}</Typography>
          </Stack>
        ))}
      </Stack>

      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#DCFCE7', border: '1px solid', borderColor: '#BBF7D0' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <CheckCircleRoundedIcon sx={{ color: '#16A34A' }} fontSize="small" />
          <Typography variant="body2" fontWeight={700} sx={{ color: '#166534' }}>
            Your data is safe!
          </Typography>
        </Stack>
        <Typography variant="caption" sx={{ color: '#166534', opacity: 0.85 }}>
          {lastBackup ? `Last backup: ${formatDate(lastBackup)}` : 'No backups taken yet'}
        </Typography>
      </Box>

      <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mt: 2 }}>
        <SecurityRoundedIcon sx={{ color: 'text.secondary', fontSize: 18, mt: 0.2 }} />
        <Typography variant="caption" color="text.secondary">
          Every backup is encrypted and can only be opened on this system — never readable on
          another machine.
        </Typography>
      </Stack>
    </Paper>
  );
}

// ── Recent Backups table ─────────────────────────────────────────────────
function RecentBackupsCard({ history, loading, onRedownload, onDelete }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 }, mt: 3 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <HistoryRoundedIcon sx={{ color: 'text.secondary' }} fontSize="small" />
        <Typography variant="h6" fontWeight={800}>Recent Backups</Typography>
      </Stack>

      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: 'grey.50' }}>
              <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>Backup Date</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>File Name</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>File Size</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>Status</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }} align="right">Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={22} />
                </TableCell>
              </TableRow>
            ) : history.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                  <Typography color="text.secondary" variant="body2">No backups yet</Typography>
                </TableCell>
              </TableRow>
            ) : (
              history.map((row) => (
                <TableRow key={row._id} hover>
                  <TableCell>
                    <Typography variant="body2">{formatDate(row.createdAt)}</Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <InsertDriveFileOutlinedIcon fontSize="small" sx={{ color: 'text.disabled' }} />
                      <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>{row.fileName}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{formatSize(row.sizeBytes)}</Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label="Completed"
                      size="small"
                      color="success"
                      icon={<CheckCircleRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{ fontWeight: 600, fontSize: 11 }}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Download again">
                      <IconButton size="small" onClick={() => onRedownload(row)}>
                        <DownloadRoundedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Remove from history">
                      <IconButton size="small" color="error" onClick={() => onDelete(row)}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
}

// ── Restore panel (unchanged logic, restyled) ────────────────────────────
function RestorePanel() {
  const { enqueueSnackbar } = useSnackbar();
  const fileInputRef = useRef(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [file, setFile] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const invalidRange = !from || !to || from > to;
  const canSubmit = !invalidRange && Boolean(file);

  const handleRestore = async () => {
    setConfirmOpen(false);
    setRestoring(true);
    try {
      const result = await restoreDataBackup({ from, to, file });
      const totalInserted = (result?.summary || []).reduce((s, c) => s + c.inserted, 0);
      enqueueSnackbar(`Restore complete — ${totalInserted} records replaced for ${from} to ${to}`, { variant: 'success' });
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.message || 'Restore failed. Please try again.', { variant: 'error' });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, p: { xs: 2, sm: 3 } }}>
      <Alert severity="warning" icon={<WarningAmberRoundedIcon />} sx={{ mb: 3, borderRadius: 2 }}>
        This replaces data only for the exact From/To range below — every other date is left
        untouched. The dates must match the backup file's own range exactly.
      </Alert>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              From Date *
            </Typography>
            <TextField
              fullWidth
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              To Date *
            </Typography>
            <TextField
              fullWidth
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        </Grid>
        <Grid size={{ xs: 12 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Backup File *
            </Typography>
            <Button
              variant="outlined"
              component="label"
              startIcon={<UploadFileRoundedIcon />}
              sx={{ borderRadius: 2, textTransform: 'none', justifyContent: 'flex-start', py: 1.2 }}
            >
              {file ? file.name : 'Choose .sobak backup file'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".sobak"
                hidden
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </Button>
          </Stack>
        </Grid>
      </Grid>

      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
        <Button
          variant="contained"
          color="warning"
          disabled={restoring || !canSubmit}
          startIcon={restoring ? <CircularProgress size={16} color="inherit" /> : <RestorePageRoundedIcon />}
          onClick={() => setConfirmOpen(true)}
          sx={{ borderRadius: 2, textTransform: 'none', px: 3 }}
        >
          {restoring ? 'Restoring...' : 'Restore'}
        </Button>
      </Stack>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ pb: 1 }}>
          <Typography variant="h5" fontWeight={700}>Confirm Restore</Typography>
        </DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            This will delete and replace data from <strong>{from}</strong> to <strong>{to}</strong>{' '}
            with the uploaded backup. Data outside this range is not affected. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setConfirmOpen(false)} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
            Cancel
          </Button>
          <Button onClick={handleRestore} variant="contained" color="warning" sx={{ borderRadius: 2, textTransform: 'none' }}>
            Yes, Restore
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

export default function DataBackup() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { modules } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const canRestore = Array.isArray(modules) && modules.includes('data-restore');
  const [tab, setTab] = useState('backup');

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      setHistory(await fetchDataBackupHistory());
    } catch {
      // Non-fatal — Create Backup still works without history.
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => { loadHistory(); }, []);

  const handleRedownload = async (row) => {
    try {
      await downloadDataBackup({ from: toDateInputValue(row.from), to: toDateInputValue(row.to) });
      enqueueSnackbar('Backup downloaded', { variant: 'success' });
      loadHistory();
    } catch {
      enqueueSnackbar('Download failed. Please try again.', { variant: 'error' });
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDataBackupHistoryEntry(deleteTarget._id);
      setHistory((h) => h.filter((r) => r._id !== deleteTarget._id));
    } catch {
      enqueueSnackbar('Could not remove this entry', { variant: 'error' });
    } finally {
      setDeleteTarget(null);
    }
  };

  const lastBackup = history[0]?.createdAt;

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <HeroBanner />

      {canRestore && (
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3 }}>
          <Tab value="backup" label="Backup" />
          <Tab value="restore" label="Restore" />
        </Tabs>
      )}

      {tab === 'backup' || !canRestore ? (
        <>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 8 }}>
              <BackupPanel onBackupComplete={loadHistory} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <BenefitsCard lastBackup={lastBackup} />
            </Grid>
          </Grid>

          <RecentBackupsCard
            history={history}
            loading={historyLoading}
            onRedownload={handleRedownload}
            onDelete={(row) => setDeleteTarget(row)}
          />
        </>
      ) : (
        <RestorePanel />
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 3 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Typography variant="h5" fontWeight={700}>Remove from History</Typography>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography color="text.secondary">
            Remove <strong>{deleteTarget?.fileName}</strong> from Recent Backups? This only clears
            the history entry — it does not affect any copy you've already downloaded.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setDeleteTarget(null)} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
            Cancel
          </Button>
          <Button onClick={handleDeleteConfirmed} variant="contained" color="error" sx={{ borderRadius: 2, textTransform: 'none' }}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
