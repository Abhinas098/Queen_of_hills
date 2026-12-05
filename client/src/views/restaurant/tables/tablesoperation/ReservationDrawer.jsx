import PropTypes from 'prop-types';
import { useEffect, useMemo, useRef, useState } from 'react';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import EventSeatRoundedIcon from '@mui/icons-material/EventSeatRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import PeopleRoundedIcon from '@mui/icons-material/PeopleRounded';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

const ITEM_H = 38;
const VISIBLE = 3;
const PAD = 1;

const HOURS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
const MERIDIEMS = ['AM', 'PM'];

function WheelColumn({ items, selectedIdx, onSelect }) {
  const ref = useRef(null);
  const mounted = useRef(false);
  const settling = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    if (!ref.current) return;
    const target = selectedIdx * ITEM_H;
    if (!mounted.current) {
      ref.current.scrollTop = target;
      mounted.current = true;
      return;
    }
    if (Math.abs(ref.current.scrollTop - target) < 2) return;
    settling.current = true;
    ref.current.scrollTo({ top: target, behavior: 'smooth' });
    setTimeout(() => { settling.current = false; }, 350);
  }, [selectedIdx]);

  const handleScroll = () => {
    if (settling.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!ref.current) return;
      const idx = Math.round(ref.current.scrollTop / ITEM_H);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      settling.current = true;
      ref.current.scrollTo({ top: clamped * ITEM_H, behavior: 'smooth' });
      setTimeout(() => { settling.current = false; }, 350);
      onSelect(clamped);
    }, 120);
  };

  return (
    <Box sx={{ flex: 1, position: 'relative', height: ITEM_H * VISIBLE, overflow: 'hidden' }}>
      {/* Selection highlight */}
      <Box sx={{
        position: 'absolute', top: ITEM_H * PAD, height: ITEM_H,
        left: 5, right: 5, borderRadius: 2,
        bgcolor: 'rgba(255,107,53,0.09)',
        borderTop: '1.5px solid rgba(255,107,53,0.25)',
        borderBottom: '1.5px solid rgba(255,107,53,0.25)',
        pointerEvents: 'none', zIndex: 2,
      }} />
      {/* Top fade */}
      <Box sx={{
        position: 'absolute', top: 0, left: 0, right: 0, height: ITEM_H,
        background: 'linear-gradient(to bottom, rgba(255,255,255,0.97) 30%, rgba(255,255,255,0) 100%)',
        pointerEvents: 'none', zIndex: 3,
      }} />
      {/* Bottom fade */}
      <Box sx={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: ITEM_H,
        background: 'linear-gradient(to top, rgba(255,255,255,0.97) 30%, rgba(255,255,255,0) 100%)',
        pointerEvents: 'none', zIndex: 3,
      }} />
      <Box
        ref={ref}
        onScroll={handleScroll}
        sx={{ height: '100%', overflowY: 'scroll', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}
      >
        <Box sx={{ height: ITEM_H * PAD }} />
        {items.map((item, i) => (
          <Box
            key={item}
            onClick={() => {
              onSelect(i);
              settling.current = true;
              ref.current?.scrollTo({ top: i * ITEM_H, behavior: 'smooth' });
              setTimeout(() => { settling.current = false; }, 350);
            }}
            sx={{
              height: ITEM_H,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', userSelect: 'none',
              fontWeight: i === selectedIdx ? 800 : 400,
              color: i === selectedIdx ? '#FF6B35' : '#cbd5e1',
              fontSize: i === selectedIdx ? 18 : 13,
              transition: 'color 0.12s, font-size 0.1s',
            }}
          >
            {item}
          </Box>
        ))}
        <Box sx={{ height: ITEM_H * PAD }} />
      </Box>
    </Box>
  );
}

function parseTimeToState(timeStr) {
  const def = { hourIdx: 7, minIdx: 0, merIdx: 0 }; // 8:00 AM
  if (!timeStr) return def;
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return def;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  const hourIdx = HOURS.indexOf(String(h));
  const minStr = String(min).padStart(2, '0');
  let minIdx = MINUTES.indexOf(minStr);
  if (minIdx < 0) {
    const rounded = Math.round(min / 5) * 5;
    minIdx = MINUTES.indexOf(String(Math.min(rounded, 55)).padStart(2, '0'));
  }
  const merIdx = MERIDIEMS.indexOf(period);
  return {
    hourIdx: hourIdx >= 0 ? hourIdx : 7,
    minIdx: minIdx >= 0 ? minIdx : 0,
    merIdx: merIdx >= 0 ? merIdx : 0,
  };
}

function TimeWheelPicker({ value, onChange, error }) {
  const state = useMemo(() => parseTimeToState(value), [value]);

  useEffect(() => {
    if (!value) onChange(`${HOURS[7]}:${MINUTES[0]} ${MERIDIEMS[0]}`);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (hIdx, mIdx, merIdx) => {
    onChange(`${HOURS[hIdx]}:${MINUTES[mIdx]} ${MERIDIEMS[merIdx]}`);
  };

  return (
    <Box sx={{
      border: `1.5px solid ${error ? '#dc2626' : 'rgba(148,163,184,0.28)'}`,
      borderRadius: 2.5, bgcolor: '#fff', overflow: 'hidden',
    }}>
      {/* Column labels */}
      <Stack direction="row" sx={{ borderBottom: '1px solid rgba(148,163,184,0.12)', bgcolor: 'rgba(248,250,252,0.8)' }}>
        {['HR', 'MIN', ''].map((lbl, i) => (
          <Box key={i} sx={{ flex: 1, textAlign: 'center', py: 0.4 }}>
            <Typography sx={{ fontSize: 9, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
              {lbl}
            </Typography>
          </Box>
        ))}
      </Stack>
      {/* Wheels */}
      <Stack direction="row" sx={{ position: 'relative' }}>
        <WheelColumn items={HOURS} selectedIdx={state.hourIdx} onSelect={(i) => update(i, state.minIdx, state.merIdx)} />
        {/* Colon divider */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', px: 0.25, mt: `${ITEM_H * PAD}px`, height: ITEM_H }}>
          <Typography sx={{ fontSize: 16, fontWeight: 900, color: '#FF6B35', lineHeight: 1, userSelect: 'none' }}>:</Typography>
        </Box>
        <WheelColumn items={MINUTES} selectedIdx={state.minIdx} onSelect={(i) => update(state.hourIdx, i, state.merIdx)} />
        <Box sx={{ width: '1px', bgcolor: 'rgba(148,163,184,0.15)', my: 0.75 }} />
        <WheelColumn items={MERIDIEMS} selectedIdx={state.merIdx} onSelect={(i) => update(state.hourIdx, state.minIdx, i)} />
      </Stack>
    </Box>
  );
}

function ReservationCard({ res, onSeatNow, onComplete, onCancel }) {
  return (
    <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(251,191,36,0.25)', bgcolor: 'rgba(254,243,199,0.5)', overflow: 'hidden' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1.75, py: 1.1, bgcolor: 'rgba(251,191,36,0.1)' }}>
        <CalendarMonthRoundedIcon sx={{ fontSize: 14, color: '#b45309' }} />
        <Typography variant="caption" fontWeight={800} sx={{ color: '#b45309', fontSize: 12 }}>
          {res.date ? new Date(res.date + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
        </Typography>
        <ScheduleRoundedIcon sx={{ fontSize: 14, color: '#b45309', ml: 0.5 }} />
        <Typography variant="caption" fontWeight={800} sx={{ color: '#b45309', fontSize: 12 }}>
          {res.time || '—'}
        </Typography>
        {res.guests > 0 && (
          <Chip label={`${res.guests} pax`} size="small" sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(180,83,9,0.12)', color: '#92400e', '& .MuiChip-label': { px: 0.75 } }} />
        )}
        {res.advance > 0 && (
          <Chip label={`₹${res.advance}`} size="small" sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(34,197,94,0.12)', color: '#166534', '& .MuiChip-label': { px: 0.75 } }} />
        )}
      </Stack>
      <Box sx={{ px: 1.75, py: 1.25 }}>
        <Typography variant="body2" fontWeight={700} sx={{ color: '#1e293b', lineHeight: 1.2 }}>
          {res.name || 'Guest'}
        </Typography>
        {res.phone && (
          <Typography variant="caption" sx={{ color: '#64748b', fontSize: 11 }}>{res.phone}</Typography>
        )}
        <Stack direction="row" spacing={0.75} sx={{ mt: 1.25 }}>
          <Button size="small" variant="contained" startIcon={<CheckCircleRoundedIcon sx={{ fontSize: '14px !important' }} />}
            onClick={() => onSeatNow(res._id, res.guests)}
            sx={{ flex: 1, borderRadius: 2, fontWeight: 700, textTransform: 'none', fontSize: 11, py: 0.5, bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' } }}
          >
            Open Order
          </Button>
          <Button size="small" variant="contained" startIcon={<TaskAltRoundedIcon sx={{ fontSize: '14px !important' }} />}
            onClick={() => onComplete(res._id)}
            sx={{ flex: 1, borderRadius: 2, fontWeight: 700, textTransform: 'none', fontSize: 11, py: 0.5, bgcolor: '#0891b2', '&:hover': { bgcolor: '#0e7490' } }}
          >
            Done
          </Button>
          <IconButton size="small" onClick={() => onCancel(res._id)}
            sx={{ width: 30, height: 30, borderRadius: 2, border: '1px solid rgba(239,68,68,0.3)', bgcolor: '#fff1f2', color: '#dc2626', '&:hover': { bgcolor: '#fee2e2' } }}
          >
            <CloseRoundedIcon sx={{ fontSize: 14 }} />
          </IconButton>
        </Stack>
      </Box>
    </Box>
  );
}

export default function ReservationDrawer({
  open,
  isCashierTableView,
  reservationTable,
  reservationForm,
  downMD,
  onClose,
  onUpdateField,
  onSeatNow,
  onSaveReservation,
  onCancelReservation,
  onCompleteReservation
}) {
  const [showForm, setShowForm] = useState(false);
  const [formTouched, setFormTouched] = useState(false);

  const reservations = reservationTable?.reservations || [];
  const hasReservations = reservations.length > 0;
  const tableName = reservationTable?.name || 'Table';
  const tableArea = reservationTable?.area || '';

  useEffect(() => {
    if (!open) {
      setShowForm(false);
      setFormTouched(false);
    }
  }, [open]);

  const timeConflict = useMemo(() => {
    if (!reservationForm.time || !reservationForm.date || !reservations.length) return null;
    const newMin = parseTimeToMinutes(reservationForm.time);
    if (newMin === null) return null;

    let minGap = Infinity;
    for (const res of reservations) {
      if (res.date && res.date !== reservationForm.date) continue; // different date — no conflict
      const resMin = parseTimeToMinutes(res.time);
      if (resMin !== null) minGap = Math.min(minGap, Math.abs(newMin - resMin));
    }
    if (minGap === Infinity) return null;

    const gapH = (minGap / 60).toFixed(1);
    if (minGap < 120) return { level: 'error', message: `Too close — only ${gapH}h gap. Minimum 2h required between reservations on the same date.` };
    if (minGap < 180) return { level: 'warning', message: `${gapH}h gap — consider a larger buffer between reservations.` };
    return null;
  }, [reservationForm.date, reservationForm.time, reservations]);

  const advanceVal = String(reservationForm.advance ?? '');
  const canSave =
    reservationForm.name?.trim() &&
    reservationForm.phone?.trim() &&
    reservationForm.date?.trim() &&
    reservationForm.time?.trim() &&
    advanceVal !== '' &&
    timeConflict?.level !== 'error';

  const err = (field) => {
    if (!formTouched) return false;
    if (field === 'name')    return !reservationForm.name?.trim();
    if (field === 'phone')   return !reservationForm.phone?.trim();
    if (field === 'date')    return !reservationForm.date?.trim();
    if (field === 'time')    return !reservationForm.time?.trim();
    if (field === 'advance') return advanceVal === '';
    return false;
  };

  const handleSave = () => {
    setFormTouched(true);
    if (!canSave) return;
    onSaveReservation();
    setShowForm(false);
    setFormTouched(false);
  };

  const formOpen = !hasReservations || showForm;

  return (
    <Drawer
      anchor={downMD ? 'bottom' : 'right'}
      open={!isCashierTableView && open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: downMD ? '100%' : { xs: 360, sm: 440 },
          maxHeight: downMD ? '92vh' : '100vh',
          borderTopLeftRadius: downMD ? 20 : 0,
          borderTopRightRadius: downMD ? 20 : 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }
      }}
    >
      {/* Header */}
      <Box
        sx={{
          background: hasReservations
            ? 'linear-gradient(135deg, #92400e 0%, #b45309 50%, #d97706 100%)'
            : 'linear-gradient(135deg, #1e293b 0%, #334155 60%, #475569 100%)',
          px: 3, pt: 3, pb: 2.5, flexShrink: 0,
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <TableRestaurantRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
            </Box>
            <Box>
              <Typography variant="h4" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }}>{tableName}</Typography>
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4 }}>
                {tableArea && (
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.65)', fontSize: 11 }}>{tableArea}</Typography>
                )}
                <Chip
                  label={hasReservations ? `${reservations.length} reservation${reservations.length > 1 ? 's' : ''}` : 'Available'}
                  size="small"
                  sx={{
                    height: 18, fontSize: 10, fontWeight: 800,
                    bgcolor: hasReservations ? 'rgba(251,191,36,0.25)' : 'rgba(34,197,94,0.25)',
                    color: hasReservations ? '#fbbf24' : '#4ade80',
                    border: `1px solid ${hasReservations ? 'rgba(251,191,36,0.4)' : 'rgba(34,197,94,0.4)'}`,
                  }}
                />
              </Stack>
            </Box>
          </Stack>
          <IconButton size="small" onClick={onClose}
            sx={{ color: 'rgba(255,255,255,0.7)', bgcolor: 'rgba(255,255,255,0.1)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.2)', color: '#fff' } }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Stack>
        <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.6)', mt: 1.5, fontSize: 12 }}>
          {hasReservations ? 'Manage upcoming reservations or add a new one' : 'Pre-book this table for a guest'}
        </Typography>
      </Box>

      {/* Body */}
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
        <Stack spacing={2}>

          {/* Existing reservations list */}
          {hasReservations && (
            <Stack spacing={1.5}>
              <Typography variant="caption" fontWeight={800} sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10 }}>
                Upcoming Reservations
              </Typography>
              {reservations.map((res, i) => (
                <ReservationCard
                  key={res._id || i}
                  res={res}
                  onSeatNow={onSeatNow}
                  onComplete={onCompleteReservation}
                  onCancel={onCancelReservation}
                />
              ))}
            </Stack>
          )}

          {/* Toggle divider */}
          {hasReservations && (
            <Divider>
              <Button
                size="small"
                startIcon={showForm ? null : <AddRoundedIcon sx={{ fontSize: 14 }} />}
                onClick={() => { setShowForm((v) => !v); setFormTouched(false); }}
                sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#64748b', px: 1.5, py: 0.25 }}
              >
                {showForm ? 'Hide Form' : 'Add Reservation'}
              </Button>
            </Divider>
          )}

          {/* Booking form */}
          <Collapse in={formOpen} unmountOnExit>
            <Stack spacing={2}>
              {hasReservations && (
                <Box>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10 }}>
                    New Reservation
                  </Typography>
                  <Divider sx={{ mt: 0.75 }} />
                </Box>
              )}

              {/* Guest info */}
              <Stack spacing={2}>
                <TextField
                  label="Customer Name *"
                  placeholder="e.g. Rahul Sharma"
                  value={reservationForm.name}
                  onChange={(e) => onUpdateField('name', e.target.value)}
                  fullWidth
                  error={err('name')}
                  helperText={err('name') ? 'Customer name is required' : ''}
                  InputProps={{ startAdornment: <InputAdornment position="start"><EventSeatRoundedIcon sx={{ fontSize: 18, color: err('name') ? '#dc2626' : '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
                <TextField
                  label="Phone Number *"
                  placeholder="+91 98765 43210"
                  value={reservationForm.phone}
                  onChange={(e) => onUpdateField('phone', e.target.value)}
                  fullWidth
                  error={err('phone')}
                  helperText={err('phone') ? 'Phone number is required' : ''}
                  InputProps={{ startAdornment: <InputAdornment position="start"><PhoneRoundedIcon sx={{ fontSize: 18, color: err('phone') ? '#dc2626' : '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
                <TextField
                  label="Number of Guests"
                  type="number"
                  inputProps={{ min: 1 }}
                  value={reservationForm.guests}
                  onChange={(e) => onUpdateField('guests', e.target.value)}
                  fullWidth
                  InputProps={{ startAdornment: <InputAdornment position="start"><PeopleRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
                <TextField
                  label="Reservation Date *"
                  type="date"
                  value={reservationForm.date}
                  onChange={(e) => onUpdateField('date', e.target.value)}
                  fullWidth
                  error={err('date')}
                  helperText={err('date') ? 'Reservation date is required' : ''}
                  inputProps={{ min: new Date().toISOString().slice(0, 10) }}
                  InputLabelProps={{ shrink: true }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: err('date') ? '#dc2626' : '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Stack>

              {/* Time wheel */}
              <Box>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                  <ScheduleRoundedIcon sx={{ fontSize: 16, color: err('time') ? '#dc2626' : '#64748b' }} />
                  <Typography variant="caption" fontWeight={700} sx={{ color: err('time') ? '#dc2626' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10 }}>
                    Reservation Time *
                  </Typography>
                </Stack>
                <TimeWheelPicker
                  value={reservationForm.time}
                  onChange={(val) => onUpdateField('time', val)}
                  error={err('time') || timeConflict?.level === 'error'}
                />
                {err('time') && (
                  <Typography variant="caption" sx={{ color: '#dc2626', mt: 0.5, display: 'block', fontSize: 12 }}>
                    Reservation time is required
                  </Typography>
                )}
                {timeConflict && (
                  <Alert severity={timeConflict.level} sx={{ borderRadius: 2, mt: 1.25, py: 0.5, '& .MuiAlert-message': { fontSize: 12 } }}>
                    {timeConflict.message}
                  </Alert>
                )}
              </Box>

              {/* Advance */}
              <Box>
                <Typography variant="caption" fontWeight={700} sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10 }}>
                  Advance Payment
                </Typography>
                <Divider sx={{ mt: 0.75, mb: 1.5 }} />
                <TextField
                  label="Advance Amount *"
                  type="number"
                  inputProps={{ min: 0 }}
                  value={reservationForm.advance}
                  onChange={(e) => onUpdateField('advance', e.target.value)}
                  fullWidth
                  placeholder="e.g. 500"
                  error={err('advance')}
                  helperText={err('advance') ? 'Enter advance amount (0 if none)' : ''}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <CurrencyRupeeRoundedIcon sx={{ fontSize: 18, color: err('advance') ? '#dc2626' : '#94a3b8' }} />
                      </InputAdornment>
                    )
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Box>

              <Button
                variant="contained"
                fullWidth
                size="large"
                onClick={handleSave}
                sx={{
                  borderRadius: 2.5, fontWeight: 700, textTransform: 'none', fontSize: 15, mt: 0.5,
                  background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
                  boxShadow: '0 4px 14px rgba(30,41,59,0.3)',
                  '&:hover': { background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', boxShadow: '0 6px 18px rgba(30,41,59,0.35)' },
                  '&.Mui-disabled': { background: 'rgba(148,163,184,0.15)', color: '#94a3b8' },
                }}
              >
                <span style={{ color: '#fff' }}>Confirm Reservation</span>
              </Button>
            </Stack>
          </Collapse>
        </Stack>
      </Box>
    </Drawer>
  );
}

ReservationDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  isCashierTableView: PropTypes.bool,
  reservationTable: PropTypes.object,
  reservationForm: PropTypes.object.isRequired,
  downMD: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onUpdateField: PropTypes.func.isRequired,
  onSeatNow: PropTypes.func.isRequired,
  onSaveReservation: PropTypes.func.isRequired,
  onCancelReservation: PropTypes.func.isRequired,
  onCompleteReservation: PropTypes.func.isRequired,
};
