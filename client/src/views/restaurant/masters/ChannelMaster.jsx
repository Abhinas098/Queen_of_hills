import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useNavigate } from 'react-router-dom';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LaunchRoundedIcon from '@mui/icons-material/LaunchRounded';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';

import { openSnackbar } from '../../../store/slices/snackbar';
import {
  fetchChannelMastersData,
  createChannelMasterEntry,
  updateChannelMasterEntry,
  deleteChannelMasterEntry
} from '../../../store/slices/restaurant';

// Channel Master (2026-11-22) — tenant-managed EXTRA order channels beyond the 5 built-ins
// (Dine In / Bar / Take Away / Delivery / Room Service), which stay as-is. Each channel added
// here gets its own order-taking page at /channel/:key (same no-table-required flow as Take Away).
const GRADIENT = 'linear-gradient(135deg, #0F766E 0%, #0B5A54 100%)';
const BRAND = '#0F766E';

export default function ChannelMaster() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const channels = useSelector((s) => s.restaurant.channelMasters || []);
  const mutating = useSelector((s) => s.restaurant.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [name, setName] = useState('');
  // "Has individual tables?" + generic per-channel Types (2026-11-22) — any channel can define its
  // own Types list (e.g. "Event" -> Birthday/Wedding), shown as an optional picker at order time.
  const [anyTable, setAnyTable] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    dispatch(fetchChannelMastersData());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setName('');
    setAnyTable(false);
    setDialogOpen(true);
  };

  const handleOpenEdit = (channel) => {
    setEditTarget(channel);
    setName(channel.name || '');
    setAnyTable(!!channel.anyTable);
    setDialogOpen(true);
  };

  // Quick inline toggle (2026-11-22) — flips "Any Table" directly from the list row without
  // opening the Edit dialog, same way a status switch works elsewhere in this project.
  const handleToggleAnyTable = async (channel) => {
    try {
      await dispatch(updateChannelMasterEntry({
        id: channel.id || channel._id,
        payload: { name: channel.name, anyTable: !channel.anyTable }
      })).unwrap();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Update failed', severity: 'error' }));
    }
  };

  // Hide/Show (2026-11-29) — unlike Delete (blocked for Dine In/Bar since tables are already
  // assigned to them), this just drops the channel's pill from the floor view switcher; the channel,
  // its past orders and its tables are untouched, and it stays listed here (dimmed) to be un-hidden.
  const handleToggleActive = async (channel) => {
    try {
      await dispatch(updateChannelMasterEntry({
        id: channel.id || channel._id,
        payload: { name: channel.name, active: channel.active === false }
      })).unwrap();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Update failed', severity: 'error' }));
    }
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    const payload = { name: name.trim(), anyTable };
    try {
      if (editTarget) {
        await dispatch(updateChannelMasterEntry({ id: editTarget.id || editTarget._id, payload })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Channel updated successfully', severity: 'success' }));
      } else {
        await dispatch(createChannelMasterEntry(payload)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Channel added successfully', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteChannelMasterEntry(deleteTarget.id || deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filteredChannels = useMemo(() => {
    if (!searchTerm.trim()) return channels;
    return channels.filter((c) =>
      (c.name || '').toLowerCase().includes(searchTerm.toLowerCase().trim())
    );
  }, [channels, searchTerm]);

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2, sm: 2.25 },
          borderRadius: '18px',
          background: GRADIENT,
          color: '#FFFFFF',
          boxShadow: '0 6px 20px -4px rgba(15,118,110,0.25)'
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
        >
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '12px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <RouteRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center" sx={{ flexWrap: 'wrap' }}>
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Channel Master
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.2,
                    borderRadius: '10px',
                    bgcolor: 'rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}
                >
                  ORDER CHANNELS
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.9)', mt: 0.25, fontWeight: 500 }}>
                Manage order channels and which tables belong to them. Sale Types live in their own master now.
              </Typography>
            </Box>
          </Stack>

          <Button
            variant="contained"
            startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
            onClick={handleOpenAdd}
            sx={{
              bgcolor: '#FFFFFF',
              color: BRAND,
              fontWeight: 700,
              fontSize: '0.8rem',
              borderRadius: '12px',
              px: 2,
              height: 38,
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
              '&:hover': { bgcolor: '#F8FAFC', transform: 'translateY(-1px)' },
              transition: 'all 0.15s ease'
            }}
          >
            Add Channel
          </Button>
        </Stack>
      </Box>

      {/* ── Search and Filter Controls ────────────────────────────────────── */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #E5F2F0',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
          <TextField
            size="small"
            placeholder="Search channel by name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ color: '#94A3B8', fontSize: 20 }} />
                </InputAdornment>
              ),
              sx: { borderRadius: '12px', bgcolor: '#FAFAF9', fontSize: '0.86rem' }
            }}
            sx={{ width: { xs: '100%', sm: 360 } }}
          />
          <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>
            Showing {filteredChannels.length} of {channels.length} channels
          </Typography>
        </Stack>
      </Box>

      {/* ── Main Data Table ──────────────────────────────────────────────── */}
      <Box
        sx={{
          borderRadius: '20px',
          border: '1.5px solid #E5F2F0',
          bgcolor: '#FFFFFF',
          overflow: 'hidden',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)'
        }}
      >
        {filteredChannels.length === 0 ? (
          <Box sx={{ py: 8, px: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
            <Box
              sx={{
                width: 64, height: 64, borderRadius: '20px', bgcolor: '#E5F2F0', color: BRAND,
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              <RouteRoundedIcon sx={{ fontSize: 32 }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>
              {searchTerm ? 'No matching channels found' : 'No Extra Channels Added Yet'}
            </Typography>
            <Typography sx={{ fontSize: '0.84rem', color: '#64748B', textAlign: 'center', maxWidth: 440 }}>
              {searchTerm
                ? 'Try searching with different keywords.'
                : 'Dine In and Bar are always available. Add a channel here for anything else (e.g. Event, Online Order).'}
            </Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pl: 3 }}>
                    Channel Name
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Individual Table
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Order Page
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pr: 3 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredChannels.map((channel) => {
                  const isHidden = channel.active === false;
                  return (
                  <TableRow key={channel.id || channel._id} hover sx={{ opacity: isHidden ? 0.55 : 1, '&:hover': { bgcolor: '#F7FDFC' } }}>
                    <TableCell sx={{ py: 2, pl: 3 }}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box
                          sx={{
                            width: 38, height: 38, borderRadius: '12px', bgcolor: '#E5F2F0', color: BRAND,
                            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                          }}
                        >
                          <RouteRoundedIcon sx={{ fontSize: 20 }} />
                        </Box>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A' }}>
                          {channel.name}
                        </Typography>
                        {isHidden && (
                          <Box sx={{ px: 1, py: 0.2, borderRadius: '8px', bgcolor: '#F1F5F9', color: '#64748B', fontSize: '0.66rem', fontWeight: 800, letterSpacing: '0.03em' }}>
                            HIDDEN
                          </Box>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ py: 2 }}>
                      {/* Displayed inverted from the stored anyTable flag (2026-11-22 fix) — ON here
                          reads as "has its own individual tables" (Dine In/Bar), which is the
                          opposite of anyTable:true (works on any table, like Event/Test). */}
                      <Tooltip title={channel.anyTable ? 'Works on any table (no table assignment)' : 'Filters to this channel’s own assigned tables'}>
                        <Switch
                          size="small"
                          checked={!channel.anyTable}
                          onChange={() => handleToggleAnyTable(channel)}
                          disabled={mutating}
                        />
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ py: 2 }}>
                      <Button
                        size="small"
                        startIcon={<LaunchRoundedIcon sx={{ fontSize: 15 }} />}
                        onClick={() => navigate(`/channel/${channel.key}`)}
                        sx={{ textTransform: 'none', fontWeight: 700, color: BRAND, borderRadius: '10px' }}
                      >
                        Open POS
                      </Button>
                    </TableCell>
                    <TableCell align="right" sx={{ py: 2, pr: 3 }}>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Tooltip title="Edit Channel">
                          <IconButton size="small" onClick={() => handleOpenEdit(channel)}
                            sx={{ width: 32, height: 32, borderRadius: '10px', bgcolor: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0', '&:hover': { bgcolor: '#E5F2F0', color: BRAND } }}>
                            <EditRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                        {/* Hide/Show (2026-11-29) — available on every channel, including Dine In/Bar:
                            drops the pill from the floor view switcher without touching the channel,
                            its tables or its past orders. Reversible from this same row. */}
                        <Tooltip title={isHidden ? 'Show on floor view' : 'Hide from floor view'}>
                          <IconButton size="small" onClick={() => handleToggleActive(channel)} disabled={mutating}
                            sx={{ width: 32, height: 32, borderRadius: '10px', bgcolor: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0', '&:hover': { bgcolor: '#E5F2F0', color: BRAND } }}>
                            {isHidden ? <VisibilityOffRoundedIcon sx={{ fontSize: 16 }} /> : <VisibilityRoundedIcon sx={{ fontSize: 16 }} />}
                          </IconButton>
                        </Tooltip>
                        {/* Dine In/Bar can be renamed but never removed — every tenant's tables are
                            already assigned to one of the two (hidden entirely, not shown-disabled).
                            Event unlocked (2026-11-23) — no longer protected, since Sale Type Master
                            now covers tagging any bill as a birthday/event/etc. sale type. */}
                        {!['dine-in', 'bar'].includes(channel.key) && (
                          <Tooltip title="Delete Channel">
                            <IconButton size="small" onClick={() => setDeleteTarget(channel)}
                              sx={{ width: 32, height: 32, borderRadius: '10px', bgcolor: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0', '&:hover': { bgcolor: '#FEF2F2', color: '#EF4444' } }}>
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </Stack>
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>

      {/* ── Add / Edit Dialog Modal ───────────────────────────────────────── */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : '24px', overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 44, height: 44, borderRadius: '14px', bgcolor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <RouteRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Channel' : 'Add Channel'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    {editTarget ? 'Rename this order channel' : 'Define a new order channel'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDialogOpen(false)}
                sx={{ color: '#FFFFFF', bgcolor: 'rgba(255,255,255,0.15)', borderRadius: '10px' }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: '#F7FDFC' }}>
          <Stack spacing={0.75} sx={{ mt: 1 }}>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              Channel Name *
            </Typography>
            <TextField
              fullWidth
              placeholder="e.g. Online Order, Corporate Catering"
              value={name}
              onChange={(e) => setName(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#FFFFFF', borderRadius: '14px', fontSize: '0.88rem', fontWeight: 600 } }}
            />
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2.5 }}>
            <Box>
              <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>Individual Table</Typography>
              <Typography sx={{ fontSize: '0.74rem', color: '#64748B' }}>On: filters to this channel's own assigned tables (like Dine In/Bar). Off: works on any table (like Event)</Typography>
            </Box>
            {/* anyTable state stays stored/true-for-Event as before; this switch just displays and
                sets its inverse (2026-11-22 fix) so ON reads naturally as "has individual tables". */}
            <Switch checked={!anyTable} onChange={(e) => setAnyTable(!e.target.checked)} />
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, py: 2.25, bgcolor: '#FFFFFF', borderTop: '1px solid #E5F2F0' }}>
          <Button onClick={() => setDialogOpen(false)} sx={{ borderRadius: '12px', px: 2.5, color: '#64748B', fontWeight: 700, textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: '12px', px: 3.5, py: 1, fontWeight: 800, textTransform: 'none', background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
          >
            {editTarget ? 'Update Channel' : 'Add Channel'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirmation Dialog ────────────────────────────────────── */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: '24px', p: 1 } }}>
        <DialogTitle sx={{ pb: 1 }}>
          <Typography sx={{ fontSize: '1.2rem', fontWeight: 900, color: '#0F172A' }}>Delete Channel?</Typography>
          <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>
            Are you sure you want to remove <strong>"{deleteTarget?.name}"</strong>? Past orders on this channel are unaffected.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button onClick={() => setDeleteTarget(null)} sx={{ borderRadius: '12px', fontWeight: 700, color: '#64748B', textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating} sx={{ borderRadius: '12px', fontWeight: 800, textTransform: 'none', px: 3 }}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
