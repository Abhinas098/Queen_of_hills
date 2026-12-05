import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { checkInBookingEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';

import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';

// ── Assign Room Dialog ────────────────────────────────────────────────────────
// Case A: reservation had a specific room pre-assigned → show room(s), confirm check-in
// Case B: category-only reservation → show vacant rooms per category, multi-select up to roomCount
// Shared by FutureBookingReport (Assign) and NoShowReport (Reassign after a late arrival) —
// callers that want to force Case B (e.g. a No Show whose original room may no longer be free)
// pass `rawBooking` with `room: null`.
export default function AssignRoomDialog({ booking, rawBooking, open, allRooms, onClose, onCheckedIn }) {
  const dispatch  = useDispatch();
  const mutating  = useSelector((s) => s.hotel.mutating);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => { if (open) setSelectedIds([]); }, [open]);

  // All derived values — unconditional (before any early return) per Rules of Hooks
  const preRoom       = rawBooking?.room ?? null;
  const preLinked     = rawBooking?.linkedRooms ?? [];
  const isPreAssigned = !!preRoom;
  const neededRooms   = Number(booking?.rooms) || 1;

  const singleCatName = preRoom?.roomCategory?.name || rawBooking?.roomCategory?.name || '—';

  // A reservation cannot be checked in before its scheduled arrival date (server enforces this too —
  // see checkIn() in hotelMasterController.js). No Show reassignment is exempt: its arrival date is
  // always already in the past by the time a booking can be marked No Show.
  const today           = new Date().toISOString().slice(0, 10);
  const isFutureArrival = rawBooking?.status !== 'noShow' && !!booking?.arrival && booking.arrival > today;

  // categorySelections populated by server with name; may be empty for single-room bookings
  const catSelections = rawBooking?.categorySelections ?? [];

  // Group vacant rooms by category (works for single and multi-cat)
  const vacantByCat = useMemo(() => {
    const cs  = rawBooking?.categorySelections ?? [];
    const ids = cs.length > 0
      ? cs.map((s) => String(s.roomCategory?._id || s.roomCategory))
      : [String(rawBooking?.roomCategory?._id || rawBooking?.roomCategory || '')].filter(Boolean);

    return ids.map((id) => {
      const sel    = cs.find((s) => String(s.roomCategory?._id || s.roomCategory) === id);
      const name   = sel?.roomCategory?.name ?? singleCatName;
      const needed = sel?.count ?? neededRooms;
      const rooms  = (allRooms || []).filter(
        (r) => r.status === 'vacant' && String(r.roomCategory?._id || r.roomCategory) === id
      );
      return { id, name, needed, rooms };
    });
  }, [allRooms, rawBooking, neededRooms, singleCatName]);

  if (!booking || !rawBooking) return null;

  const fmtD = (d) => {
    if (!d) return '—';
    const s = String(d).slice(0, 10);
    const [y, m, dy] = s.split('-');
    return `${dy}-${m}-${y.slice(2)}`;
  };

  // Display names: join all category names for multi-cat
  const categoryNames = catSelections.length > 1
    ? catSelections.map((cs) => cs.roomCategory?.name || '—').join(' + ')
    : singleCatName;

  function toggleRoom(id) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= neededRooms) return [...prev.slice(1), id];
      return [...prev, id];
    });
  }

  const canProceed = (isPreAssigned || selectedIds.length > 0) && !isFutureArrival;

  async function handleCheckIn() {
    if (!canProceed || mutating) return;
    const payload = isPreAssigned
      ? {}
      : { roomId: selectedIds[0], linkedRoomIds: selectedIds.slice(1) };

    const result = await dispatch(checkInBookingEntry({ bookingId: rawBooking._id, payload }));
    if (checkInBookingEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Check-in failed', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: `${booking.guest} checked in successfully`, severity: 'success' }));
    onCheckedIn?.();
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md"
      PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <AssignmentTurnedInRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  {isPreAssigned ? 'Confirm Check-In' : 'Assign Room & Check In'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {booking.guest} · {categoryNames}
                </Typography>
              </Box>
            </Stack>
            <Box component="span" onClick={onClose}
              sx={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 2, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.26)' } }}>
              <CloseRoundedIcon sx={{ fontSize: 18, color: '#fff' }} />
            </Box>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: 0, bgcolor: '#f8fafc' }}>

        {/* ── Booking summary bar ── */}
        <Box sx={{ px: 3, py: 2, bgcolor: alpha('#2e7d32', 0.05), borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={3} flexWrap="wrap" gap={1.5}>
            {[
              { label: 'Room Type',    value: categoryNames },
              { label: 'Arrival',      value: fmtD(booking.arrival) },
              { label: 'Departure',    value: fmtD(booking.departure) },
              { label: 'No. of Rooms', value: booking.rooms },
              { label: 'Pax',          value: booking.pax || '—' },
              { label: 'Advance',      value: booking.advance > 0 ? `₹${booking.advance.toLocaleString('en-IN')}` : '—' },
            ].map(({ label, value }) => (
              <Box key={label}>
                <Typography sx={{ fontSize: 10, fontWeight: 700, color: 'text.disabled', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.25 }}>{label}</Typography>
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary' }}>{value}</Typography>
              </Box>
            ))}
          </Stack>
        </Box>

        {isFutureArrival && (
          <Box sx={{ mx: 3, mt: 2.5, p: 1.5, borderRadius: 2, bgcolor: alpha('#e65100', 0.08), border: `1px solid ${alpha('#e65100', 0.25)}` }}>
            <Typography sx={{ fontSize: 12.5, color: '#e65100', fontWeight: 700 }}>
              This reservation's arrival date is {fmtD(booking.arrival)} — it cannot be checked in before then.
            </Typography>
          </Box>
        )}

        <Box sx={{ px: 3, py: 2.5 }}>
          {isPreAssigned ? (
            /* ── Case A: show pre-assigned rooms ── */
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <HotelRoundedIcon sx={{ fontSize: 18, color: '#2e7d32' }} />
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary' }}>
                  Pre-Assigned Room{preLinked.length > 0 ? 's' : ''}
                </Typography>
                <Chip label="Reserved" size="small"
                  sx={{ fontWeight: 700, fontSize: 10.5, height: 22, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0' }} />
              </Stack>

              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 2.5 }}>
                {[preRoom, ...preLinked].filter(Boolean).map((r, i) => (
                  <Box key={r?._id || i} sx={{
                    width: 90, height: 80, borderRadius: 2.5,
                    border: '2px solid #2e7d32',
                    bgcolor: alpha('#2e7d32', 0.07),
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.5,
                  }}>
                    <HotelRoundedIcon sx={{ fontSize: 20, color: '#2e7d32' }} />
                    <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#2e7d32', lineHeight: 1 }}>
                      {r?.roomNumber || '—'}
                    </Typography>
                    <Typography sx={{ fontSize: 9, fontWeight: 700, color: alpha('#2e7d32', 0.7), lineHeight: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {i === 0 ? 'Primary' : 'Linked'}
                    </Typography>
                    {r?.floor?.floorName && (
                      <Typography sx={{ fontSize: 8.5, color: 'text.disabled', lineHeight: 1 }}>{r.floor.floorName}</Typography>
                    )}
                  </Box>
                ))}
              </Box>

              <Box sx={{ p: 2, borderRadius: 2, bgcolor: alpha('#2e7d32', 0.06), border: `1px solid ${alpha('#2e7d32', 0.22)}` }}>
                <Typography sx={{ fontSize: 12.5, color: '#2e7d32', fontWeight: 600, lineHeight: 1.65 }}>
                  The above room{preLinked.length > 0 ? 's are' : ' is'} reserved for this booking.
                  Clicking <strong>Confirm Check-In</strong> will mark {preLinked.length > 0 ? 'them' : 'it'} as Occupied
                  and check the guest in.
                </Typography>
              </Box>
            </Box>
          ) : (
            /* ── Case B: pick vacant room(s) from the category(ies) ── */
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                <MeetingRoomRoundedIcon sx={{ fontSize: 18, color: '#2e7d32' }} />
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary' }}>
                  Select Room{neededRooms > 1 ? 's' : ''} — {categoryNames}
                </Typography>
                <Chip
                  label={`${selectedIds.length} / ${neededRooms} room${neededRooms > 1 ? 's' : ''}`}
                  size="small"
                  sx={{
                    fontWeight: 700, fontSize: 10.5, height: 22,
                    bgcolor: selectedIds.length >= neededRooms ? alpha('#2e7d32', 0.12) : alpha('#e65100', 0.1),
                    color:   selectedIds.length >= neededRooms ? '#2e7d32' : '#e65100',
                  }}
                />
              </Stack>
              <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mb: 2 }}>
                {neededRooms > 1
                  ? `Select ${neededRooms} rooms total — first becomes primary, rest are linked.`
                  : 'Tap a room tile to select it.'}
              </Typography>

              <Stack spacing={2.5}>
                {vacantByCat.map(({ id, name, needed, rooms: catRooms }) => {
                  const selInCat = selectedIds.filter((sid) => catRooms.some((r) => r._id === sid)).length;
                  return (
                    <Box key={id}>
                      {/* Category header — only shown for multi-category reservations */}
                      {vacantByCat.length > 1 && (
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                          <Box sx={{ width: 3, height: 14, borderRadius: 4, bgcolor: '#2e7d32', flexShrink: 0 }} />
                          <Typography sx={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 1, color: '#2e7d32', textTransform: 'uppercase' }}>
                            {name}
                          </Typography>
                          <Chip
                            label={`${selInCat} / ${needed}`}
                            size="small"
                            sx={{
                              fontWeight: 700, fontSize: 10, height: 20,
                              bgcolor: selInCat >= needed ? alpha('#2e7d32', 0.12) : alpha('#e65100', 0.08),
                              color:   selInCat >= needed ? '#2e7d32' : '#e65100',
                            }}
                          />
                          <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                        </Stack>
                      )}

                      {catRooms.length === 0 ? (
                        <Box sx={{ py: 3, textAlign: 'center' }}>
                          <MeetingRoomRoundedIcon sx={{ fontSize: 32, color: 'text.disabled', mb: 0.5 }} />
                          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, fontSize: 12 }}>
                            No vacant rooms in {name}
                          </Typography>
                        </Box>
                      ) : (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                          {catRooms.map((room) => {
                            const isSel  = selectedIds.includes(room._id);
                            const selIdx = selectedIds.indexOf(room._id);
                            return (
                              <Tooltip key={room._id} arrow placement="top"
                                title={`${room.roomCategory?.name || '—'} · ${room.bedType?.name || '—'} · ₹${Number(room.rate || 0).toLocaleString('en-IN')}/night${room.floor?.floorName ? ` · ${room.floor.floorName}` : ''}`}>
                                <ButtonBase onClick={() => toggleRoom(room._id)}
                                  sx={{
                                    flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                    width: 76, height: 72, borderRadius: 2, gap: 0.4,
                                    border: '2px solid',
                                    bgcolor:     isSel ? alpha('#2e7d32', 0.9) : '#fff',
                                    borderColor: isSel ? '#2e7d32' : alpha('#2e7d32', 0.22),
                                    boxShadow:   isSel ? `0 4px 16px ${alpha('#2e7d32', 0.35)}` : 'none',
                                    transition: 'all 0.14s',
                                    '&:hover': {
                                      bgcolor: isSel ? alpha('#2e7d32', 0.92) : alpha('#2e7d32', 0.07),
                                      borderColor: '#2e7d32',
                                      transform: 'translateY(-2px)',
                                      boxShadow: `0 6px 16px ${alpha('#2e7d32', 0.22)}`,
                                    },
                                  }}>
                                  <MeetingRoomRoundedIcon sx={{ fontSize: 20, color: isSel ? '#fff' : '#2e7d32' }} />
                                  <Typography sx={{ fontSize: 13, fontWeight: 800, color: isSel ? '#fff' : 'text.primary', lineHeight: 1 }}>
                                    {room.roomNumber}
                                  </Typography>
                                  <Typography sx={{ fontSize: 9.5, fontWeight: 700, color: isSel ? 'rgba(255,255,255,0.82)' : 'text.disabled', lineHeight: 1 }}>
                                    {isSel && neededRooms > 1
                                      ? (selIdx === 0 ? 'Primary' : `#${selIdx + 1}`)
                                      : (room.floor?.floorName
                                          ? room.floor.floorName.slice(0, 4)
                                          : String(room.roomCategory?.name || '').slice(0, 3).toUpperCase())}
                                  </Typography>
                                </ButtonBase>
                              </Tooltip>
                            );
                          })}
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Stack>

              {selectedIds.length > 0 && (
                <Stack direction="row" spacing={0.75} sx={{ mt: 2, flexWrap: 'wrap', gap: 0.5 }}>
                  {selectedIds.map((id, i) => {
                    const r = allRooms.find((x) => x._id === id);
                    return (
                      <Chip key={id} size="small"
                        label={`Room ${r?.roomNumber || id}${i === 0 ? ' (Primary)' : ''}`}
                        onDelete={() => setSelectedIds((prev) => prev.filter((x) => x !== id))}
                        sx={{ fontWeight: 700, fontSize: 10.5, height: 22,
                          bgcolor: alpha('#2e7d32', 0.1), color: '#2e7d32',
                          '& .MuiChip-deleteIcon': { color: '#2e7d32' } }} />
                    );
                  })}
                </Stack>
              )}
            </Box>
          )}
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider', gap: 1 }}>
        <Button onClick={onClose} color="secondary" sx={{ borderRadius: 2, minWidth: 80 }}>Cancel</Button>
        <Button variant="contained" disabled={!canProceed || mutating} onClick={handleCheckIn}
          startIcon={mutating
            ? <CircularProgress size={16} color="inherit" />
            : <AssignmentTurnedInRoundedIcon />}
          sx={{
            borderRadius: 2, px: 3, minWidth: 160,
            background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
          }}>
          {mutating ? 'Checking In…' : isPreAssigned ? 'Confirm Check-In' : 'Assign & Check In'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
