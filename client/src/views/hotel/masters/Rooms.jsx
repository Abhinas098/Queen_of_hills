import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BedRoundedIcon from '@mui/icons-material/BedRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import {
  fetchFloors, fetchRoomCategories, fetchBedTypes, fetchRooms,
  createRoomEntry, updateRoomEntry, deleteRoomEntry,
} from '../../../store/slices/hotel';

// DB status value stays "maintenance" for every block reason — unchanged since 2026-07-06,
// renaming would mean migrating every room document. Split into two DISPLAY colors by
// `maintenanceCategory` (2026-07-12, mirrors HotelDashboard.jsx's getStatusKey()): category
// "Maintenance" (literal repair work) reads blue-grey; every other reason (Renovation/VIP Hold/
// Inspection/Security/Other) reads brown "Blocked" — see getRoomStatusCfg() below.
const STATUS_CONFIG = {
  vacant:      { label: 'Vacant',      hex: '#2e7d32' },
  occupied:    { label: 'Occupied',    hex: '#c62828' },
  reserved:    { label: 'Reserved',    hex: '#f57c00' },
  maintenance: { label: 'Maintenance', hex: '#546e7a' },
  blocked:     { label: 'Blocked',     hex: '#8d6e63' },
};

// Mirrors HotelDashboard.jsx's getStatusKey() — same split, different file (no shared constants
// module exists between hotel components in this codebase; keep both in sync manually).
function getRoomStatusCfg(room) {
  if (room.status === 'maintenance' && room.maintenanceCategory && room.maintenanceCategory !== 'Maintenance') {
    return STATUS_CONFIG.blocked;
  }
  return STATUS_CONFIG[room.status] || STATUS_CONFIG.vacant;
}

const FILTER_TABS = [
  { label: 'All',         status: null },
  { label: 'Vacant',      status: 'vacant' },
  { label: 'Occupied',    status: 'occupied' },
  { label: 'Blocked',     status: 'maintenance' },
];

function getInitialForm() {
  return {
    roomNumber:   '',
    roomName:     '',
    floor:        '',
    roomCategory: '',
    bedType:      '',
    rate:         '',
    capacity:     '',
    description:  '',
  };
}

function getNextRoomNumber(floorId, allRooms, floors) {
  const floor = floors.find((f) => f._id === floorId);
  if (!floor) return '';
  const floorNo = parseInt(floor.floorNo, 10);
  if (isNaN(floorNo)) return '';
  const prefix = floorNo * 100;
  const nums = allRooms
    .map((r) => parseInt(r.roomNumber, 10))
    .filter((n) => !isNaN(n) && n > prefix && n <= prefix + 99);
  const next = nums.length === 0 ? prefix + 1 : Math.max(...nums) + 1;
  return next <= prefix + 99 ? String(next) : '';
}

function RoomCard({ room, onEdit, onDelete }) {
  const cfg = getRoomStatusCfg(room);
  const floorLabel    = room.floor?.floorName    || '—';
  const categoryLabel = room.roomCategory?.name  || '—';
  const bedLabel      = room.bedType?.name       || '—';

  return (
    <Box
      sx={{
        p: 2,
        borderRadius: 3,
        border: '1.5px solid',
        borderColor: alpha(cfg.hex, 0.28),
        bgcolor: alpha(cfg.hex, 0.04),
        position: 'relative',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 10px 24px ${alpha(cfg.hex, 0.15)}` }
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Stack spacing={0.5}>
          <Typography variant="h3" sx={{ fontWeight: 800, color: cfg.hex, fontSize: 22, lineHeight: 1 }}>
            {room.roomNumber}
          </Typography>
          <Typography variant="caption" color="text.secondary">{floorLabel}</Typography>
        </Stack>
        <Chip label={cfg.label} size="small"
          sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha(cfg.hex, 0.12), color: cfg.hex }} />
      </Stack>

      <Divider sx={{ my: 1.25 }} />

      <Stack spacing={0.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">Room Type</Typography>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{categoryLabel}</Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={0.5} alignItems="center">
            <BedRoundedIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
            <Typography variant="caption" color="text.secondary">Bed Type</Typography>
          </Stack>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{bedLabel}</Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">Rate / Night</Typography>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {room.rate ? `₹${Number(room.rate).toLocaleString('en-IN')}` : '—'}
          </Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">Pax Capacity</Typography>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{room.capacity || '—'}</Typography>
        </Stack>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ mt: 1.75 }}>
        <Button size="small" variant="outlined" startIcon={<EditRoundedIcon />} onClick={() => onEdit(room)}
          sx={{ flex: 1, borderRadius: 2, fontSize: 12 }}>
          Edit
        </Button>
        <IconButton size="small" onClick={() => onDelete(room)}
          sx={{ border: '1px solid', borderColor: alpha('#c62828', 0.25), color: 'error.main', borderRadius: 2 }}>
          <DeleteOutlineRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>
    </Box>
  );
}

export default function Rooms() {
  const dispatch        = useDispatch();
  const rooms           = useSelector((s) => s.hotel.rooms);
  const floors          = useSelector((s) => s.hotel.floors);
  const roomCategories  = useSelector((s) => s.hotel.roomCategories);
  const bedTypes        = useSelector((s) => s.hotel.bedTypes);
  const mutating        = useSelector((s) => s.hotel.mutating);

  const [filter, setFilter]             = useState(null);
  const [typeFilter, setTypeFilter]     = useState('');
  const [dialogOpen, setDialogOpen]     = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [form, setForm]                 = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchFloors());
    dispatch(fetchRoomCategories());
    dispatch(fetchBedTypes());
  }, [dispatch]);

  const filtered = rooms
    .filter((r) => (filter ? r.status === filter : true))
    .filter((r) => (typeFilter ? String(r.roomCategory?._id || r.roomCategory) === typeFilter : true));

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (room) => {
    setEditTarget(room);
    setForm({
      roomNumber:   room.roomNumber,
      roomName:     room.roomName || '',
      floor:        room.floor?._id || room.floor || '',
      roomCategory: room.roomCategory?._id || room.roomCategory || '',
      bedType:      room.bedType?._id || room.bedType || '',
      rate:         room.rate,
      capacity:     room.capacity,
      description:  room.description || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.roomNumber.trim() || !form.floor) return;
    try {
      if (editTarget) {
        await dispatch(updateRoomEntry({ id: editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Room updated successfully', severity: 'success' }));
      } else {
        await dispatch(createRoomEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Room added successfully', severity: 'success' }));
      }
      setDialogOpen(false);
      setForm(getInitialForm());
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await dispatch(deleteRoomEntry(deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `Room ${deleteTarget.roomNumber} deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const counts = {
    null:        rooms.length,
    vacant:      rooms.filter((r) => r.status === 'vacant').length,
    occupied:    rooms.filter((r) => r.status === 'occupied').length,
    maintenance: rooms.filter((r) => r.status === 'maintenance').length,
  };

  const isDuplicateRoomNo = form.roomNumber.trim() !== '' &&
    rooms.some((r) => r.roomNumber === form.roomNumber.trim() && r._id !== editTarget?._id);

  const isValid = form.roomNumber.trim() && form.floor && !isDuplicateRoomNo;

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Room Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}>
              Add Room
            </Button>
          }
        >
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              {FILTER_TABS.map((tab) => (
                <Chip
                  key={tab.label}
                  label={`${tab.label} (${counts[tab.status]})`}
                  color={tab.status === null ? 'primary' : tab.status === 'vacant' ? 'success' : tab.status === 'occupied' ? 'error' : 'default'}
                  variant={filter === tab.status ? 'filled' : 'outlined'}
                  onClick={() => setFilter(tab.status)}
                  sx={{ fontWeight: 600 }}
                />
              ))}
            </Stack>

            <Box sx={{ maxWidth: 260 }}>
              <Stack spacing={0.5}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Type</Typography>
                <TextField select fullWidth size="small" value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                  <MenuItem value="">All Types</MenuItem>
                  {roomCategories.map((c) => (
                    <MenuItem key={c._id} value={c._id}>{c.name}</MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Box>
          </Stack>

          <Stack spacing={3} sx={{ mt: 3 }}>
            {filtered.length === 0 ? (
              <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
                <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'primary.light', display: 'grid', placeItems: 'center' }}>
                  <HotelRoundedIcon sx={{ fontSize: 28, color: 'primary.main' }} />
                </Box>
                <Typography variant="h4" color="text.secondary">No Rooms Found</Typography>
                <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 300 }}>
                  {filter === null && !typeFilter
                    ? 'Add your hotel rooms to get started. Each room can be tracked for availability and billing.'
                    : `No ${filter || ''} rooms${typeFilter ? ` in ${roomCategories.find((c) => c._id === typeFilter)?.name || 'this type'}` : ''} at the moment.`}
                </Typography>
                {filter === null && !typeFilter && (
                  <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd} sx={{ mt: 0.5 }}>
                    Add First Room
                  </Button>
                )}
              </Box>
            ) : (
              <Grid container spacing={2}>
                {filtered.map((room) => (
                  <Grid key={room._id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
                    <RoomCard room={room} onEdit={handleOpenEdit} onDelete={setDeleteTarget} />
                  </Grid>
                ))}
              </Grid>
            )}
          </Stack>
        </MainCard>
      </Grid>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <HotelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Room' : 'Add Room'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update room details' : 'Register a new room to the floor plan'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDialogOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room No. *</Typography>
                <TextField
                  fullWidth
                  value={form.roomNumber}
                  onChange={(e) => setForm((p) => ({ ...p, roomNumber: e.target.value }))}
                  error={isDuplicateRoomNo}
                  helperText={isDuplicateRoomNo ? `Room ${form.roomNumber} already exists` : ''}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Name</Typography>
                <TextField fullWidth placeholder="e.g. The Presidential Suite" value={form.roomName} onChange={(e) => setForm((p) => ({ ...p, roomName: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Floor *</Typography>
                <TextField select fullWidth value={form.floor}
                  onChange={(e) => {
                    const floorId = e.target.value;
                    setForm((p) => ({
                      ...p,
                      floor: floorId,
                      // auto-suggest next number only when adding a new room
                      ...(!editTarget && { roomNumber: getNextRoomNumber(floorId, rooms, floors) }),
                    }));
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                  <MenuItem value=""><em>— Select Floor —</em></MenuItem>
                  {floors.map((f) => (
                    <MenuItem key={f._id} value={f._id}>{f.floorName}</MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Category</Typography>
                <TextField select fullWidth value={form.roomCategory}
                  onChange={(e) => {
                    const catId = e.target.value;
                    const cat   = roomCategories.find((c) => c._id === catId);
                    setForm((p) => ({
                      ...p,
                      roomCategory: catId,
                      rate:         cat?.baseRate     != null ? String(cat.baseRate)     : p.rate,
                      capacity:     cat?.maxOccupancy != null ? String(cat.maxOccupancy) : p.capacity,
                    }));
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                  <MenuItem value=""><em>— Select Category —</em></MenuItem>
                  {roomCategories.map((c) => (
                    <MenuItem key={c._id} value={c._id}>{c.name}</MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bed Type</Typography>
                <TextField select fullWidth value={form.bedType} onChange={(e) => setForm((p) => ({ ...p, bedType: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                  <MenuItem value=""><em>— Select Bed Type —</em></MenuItem>
                  {bedTypes.map((b) => (
                    <MenuItem key={b._id} value={b._id}>{b.name}</MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Rate / Night</Typography>
                <TextField
                  fullWidth type="number"
                  value={form.rate}
                  onChange={(e) => setForm((p) => ({ ...p, rate: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Pax Capacity</Typography>
                <TextField fullWidth type="number" value={form.capacity} onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description</Typography>
                <TextField fullWidth value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={mutating || !isValid}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', '&:hover': { background: 'linear-gradient(135deg, #0d47a1 0%, #1565c0 100%)' }, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {editTarget ? 'Update Room' : 'Add Room'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle>
          <Typography variant="h3">Delete Room {deleteTarget?.roomNumber}?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>This action cannot be undone.</Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" startIcon={<DeleteOutlineRoundedIcon />} onClick={handleDelete} disabled={mutating}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
