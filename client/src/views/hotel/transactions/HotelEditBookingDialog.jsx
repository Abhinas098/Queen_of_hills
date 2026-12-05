import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchFoodPlans, fetchBookingTypes, fetchBillingInstructions, fetchBookedVias, fetchCompanies, updateBookingEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import * as hotelApi from '../../../api/hotel';
import { splitInclusiveAmount, inclusiveOf } from '../../../utils/hotelGst';
import { UPI_APPS } from './HotelWalkInServicesDialog';
import GstinField from '../../../ui-component/GstinField';
import CompanyAutocompleteField from '../../../ui-component/CompanyAutocompleteField';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded';
import AttachmentIcon from '@mui/icons-material/Attachment';
import BedRoundedIcon from '@mui/icons-material/BedRounded';
import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

// ─── Constants ────────────────────────────────────────────────────────────────
const GRADIENT   = 'linear-gradient(135deg, #00695c 0%, #26a69a 100%)';
const ACCENT     = '#00695c';
const FG_COLOR   = '#e65100';
const FIELD_SX   = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const SELECT_SX  = { bgcolor: '#fff', borderRadius: 2 };
const LOCKED_SX  = { '& .MuiOutlinedInput-root': { bgcolor: '#f1f5f9', borderRadius: 2 } };

// Guest Special Requests (2026-07-09) — categorized ad hoc requests, e.g. "arrange airport
// cab". Kept as a local constant per-dialog, matching this codebase's existing convention of
// duplicating small fixed enum lists per file rather than a shared constants module (see
// BLOCK_CATEGORIES in HotelDashboard.jsx / MAINTENANCE_CATEGORIES in hotelMasterController.js).
const REQUEST_TYPES = ['Cab / Transport', 'Wake-up Call', 'Housekeeping', 'Extra Bed / Amenities', 'Food / Dietary', 'Other'];

// ─── Time helpers ─────────────────────────────────────────────────────────────
const to24h = (hr, min, ampm) => {
  if (!hr) return '';
  let h = parseInt(hr, 10);
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min || '00'}`;
};
const parse12h = (time24) => {
  if (!time24) return { hr: '', min: '00', ampm: 'AM' };
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10) || 0;
  return { hr: String(h === 0 ? 12 : h > 12 ? h - 12 : h), min: mStr || '00', ampm: h >= 12 ? 'PM' : 'AM' };
};
// Current system time as { hr, min, ampm } — min rounded to the nearest 5-minute step since
// TimePicker12 only offers 5-min increments. Used to default Actual Arrival Time to now whenever
// a booking has no arrivalTime saved yet (2026-07-28) — still fully editable afterward.
const nowAsTime12 = () => {
  const now = new Date();
  let h = now.getHours();
  let min = Math.round(now.getMinutes() / 5) * 5;
  if (min === 60) { min = 0; h = (h + 1) % 24; }
  const ampm = h >= 12 ? 'PM' : 'AM';
  return { hr: String(h % 12 || 12), min: String(min).padStart(2, '0'), ampm };
};
const fmtShortDate = (iso) => {
  if (!iso) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES  = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

function TimePicker12({ hr, min, ampm, onHr, onMin, onAmPm }) {
  return (
    <Stack direction="row" spacing={0.5} alignItems="stretch">
      <Select value={hr} displayEmpty sx={{ ...SELECT_SX, flex: 1, minWidth: 0 }} onChange={(e) => onHr(e.target.value)}>
        <MenuItem value=""><em style={{ color: '#aaa' }}>Hr</em></MenuItem>
        {HOURS_12.map((h) => <MenuItem key={h} value={h}>{h}</MenuItem>)}
      </Select>
      <Select value={min} sx={{ ...SELECT_SX, flex: 1, minWidth: 0 }} onChange={(e) => onMin(e.target.value)}>
        {MINUTES.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
      </Select>
      <Stack direction="row" sx={{ border: '1px solid #e0e0e0', borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}>
        {['AM', 'PM'].map((ap) => (
          <Box key={ap} onClick={() => onAmPm(ap)} sx={{
            px: 1, display: 'flex', alignItems: 'center', cursor: 'pointer', userSelect: 'none',
            fontSize: 11, fontWeight: 700, minWidth: 34, justifyContent: 'center',
            bgcolor: ampm === ap ? ACCENT : '#fff',
            color:   ampm === ap ? '#fff' : 'text.secondary',
            transition: 'background 0.15s',
          }}>
            {ap}
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const toDateStr = (v) => {
  if (!v) return '';
  try { return new Date(v).toISOString().split('T')[0]; } catch { return ''; }
};

function Field({ label, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
      {children}
    </Stack>
  );
}

function LockedField({ label, value }) {
  return (
    <Stack spacing={0.75}>
      <Stack direction="row" spacing={0.5} alignItems="center">
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.disabled' }}>{label}</Typography>
        <LockRoundedIcon sx={{ fontSize: 11, color: 'text.disabled' }} />
      </Stack>
      <TextField fullWidth disabled value={value || '—'} sx={LOCKED_SX} />
    </Stack>
  );
}

function SectionHead({ label, color }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
      <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: color, flexShrink: 0 }} />
      <Typography sx={{ fontSize: 10.5, fontWeight: 800, color, letterSpacing: 1, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(color, 0.2) }} />
    </Stack>
  );
}

function makeGuest() {
  return {
    id: Date.now() + Math.random(),
    name: '', type: 'Adult', gender: '', mobile: '', idNumber: '',
    isForeigner: false, documents: [],
    indiaArrivalDate: '', stayDuration: '', nationality: '',
    passportNo: '', passportIssueDate: '', passportIssuedAt: '',
    visaNo: '', visaIssueDate: '', visaIssuedAt: '', visaExpiry: '',
  };
}

function makeRequest() {
  return { id: Date.now() + Math.random(), requestType: '', details: '' };
}

// All dates D where from < D < to — used for the boundary selector
const datesBetweenLocal = (from, to) => {
  const toLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const result = [];
  const cur = new Date(from + 'T00:00:00');
  const end = new Date(to  + 'T00:00:00');
  cur.setDate(cur.getDate() + 1);
  while (cur < end) { result.push(toLocal(cur)); cur.setDate(cur.getDate() + 1); }
  return result;
};

// ─── Rate / Night entry — GST Exclusive/Inclusive toggle (2026-07-16) ────────
// `p.roomRate` is ALWAYS the exclusive base, regardless of which mode is active (see
// HotelBooking.js's ratePeriods.rateInputMode comment) — this component is the only place that
// distinction is surfaced; every downstream consumer (billing, reports, print) only ever reads
// the already-exclusive roomRate and needs no awareness of how it was entered.
function RateEntryField({ p, idx, onUpdate }) {
  const mode = p.rateInputMode || 'exclusive';
  const isInclusive = mode === 'inclusive';
  const displayValue = isInclusive ? (p.rateInclusiveAmount || '') : p.roomRate;

  function handleModeChange(_, newMode) {
    if (!newMode || newMode === mode) return;
    onUpdate(idx, 'rateInputMode', newMode);
  }
  function handleValueChange(e) {
    const val = Number(e.target.value);
    onUpdate(idx, isInclusive ? 'rateInclusiveAmount' : 'roomRate', val);
  }

  const caption = isInclusive
    ? (Number(p.roomRate) > 0 ? `≈ ₹${Number(p.roomRate).toLocaleString('en-IN')} excl. GST` : ' ')
    : (Number(p.roomRate) > 0 ? `≈ ₹${inclusiveOf(p.roomRate).toLocaleString('en-IN')} incl. GST` : ' ');

  return (
    <Stack spacing={0.4}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Rate / Night</Typography>
        <ToggleButtonGroup size="small" exclusive value={mode} onChange={handleModeChange}
          sx={{ height: 18, '& .MuiToggleButton-root': {
            px: 0.6, py: 0, fontSize: 8.5, fontWeight: 800, lineHeight: 1, border: 'none', color: 'text.disabled',
            '&.Mui-selected': { bgcolor: alpha(ACCENT, 0.14), color: ACCENT, '&:hover': { bgcolor: alpha(ACCENT, 0.2) } },
          } }}>
          <ToggleButton value="exclusive">Excl</ToggleButton>
          <ToggleButton value="inclusive">Incl</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <TextField size="small" fullWidth type="number" value={displayValue}
        onChange={handleValueChange}
        InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
        sx={FIELD_SX} />
      <Typography sx={{ fontSize: 9, color: 'text.disabled', lineHeight: 1.2, minHeight: 11 }}>{caption}</Typography>
    </Stack>
  );
}

// ─── Date-wise Rate Plan block — one instance per room when a booking spans linked rooms ──
function RatePeriodBlock({ roomLabel, periods, foodPlans, onUpdate, onUpdateBoundary, onAdd, onDelete }) {
  const blockNights = periods.reduce((s, p) => s + (Number(p.nights) || 0), 0);
  const blockTotal  = periods.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  return (
    <Box sx={{ mt: 2.5 }}>
      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
        <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: ACCENT, flexShrink: 0 }} />
        <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: ACCENT, letterSpacing: 1, textTransform: 'uppercase' }}>
          Date-wise Rate Plan{roomLabel ? ` — Room ${roomLabel}` : ''}
        </Typography>
        <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(ACCENT, 0.2) }} />
        <Typography variant="caption" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
          {periods.length === 1 ? 'Single period — click Add to split by date' : `${periods.length} periods`}
        </Typography>
      </Stack>
      <Stack spacing={1}>
        {periods.map((p, idx) => {
          const isLast    = idx === periods.length - 1;
          const canDelete = periods.length > 1;
          const boundaryDates = !isLast ? datesBetweenLocal(p.fromDate, periods[idx + 1].toDate) : [];
          return (
            <Box key={idx} sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid', borderColor: 'divider', position: 'relative' }}>
              {canDelete && (
                <IconButton size="small" onClick={() => onDelete(idx)}
                  sx={{ position: 'absolute', top: 6, right: 6, color: 'error.main', bgcolor: 'rgba(211,47,47,0.06)', borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(211,47,47,0.12)' } }}>
                  <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              )}
              <Grid container spacing={1.25} alignItems="flex-end" sx={{ pr: canDelete ? 4 : 0 }}>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <Field label={`Period ${idx + 1} — ${p.nights} night${p.nights !== 1 ? 's' : ''}`}>
                    <Stack direction="row" alignItems="center" spacing={0.5}>
                      <Chip label={fmtShortDate(p.fromDate)} size="small"
                        sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT, fontSize: 11 }} />
                      <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>→</Typography>
                      {isLast ? (
                        <Chip label={fmtShortDate(p.toDate)} size="small"
                          sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT, fontSize: 11 }} />
                      ) : (
                        <Select size="small" value={p.toDate}
                          onChange={(e) => onUpdateBoundary(idx, e.target.value)}
                          sx={{ ...SELECT_SX, minWidth: 88, fontSize: 11, fontWeight: 700, color: ACCENT,
                            '& .MuiSelect-select': { py: 0.5, px: 1 } }}>
                          {boundaryDates.map((d) => (
                            <MenuItem key={d} value={d} sx={{ fontSize: 12 }}>{fmtShortDate(d)}</MenuItem>
                          ))}
                        </Select>
                      )}
                    </Stack>
                  </Field>
                </Grid>
                <Grid size={{ xs: 6, sm: 2 }}>
                  <RateEntryField p={p} idx={idx} onUpdate={onUpdate} />
                </Grid>
                <Grid size={{ xs: 6, sm: 2 }}>
                  <Field label="Discount %">
                    <TextField size="small" fullWidth type="number" inputProps={{ min: 0, max: 100 }}
                      value={p.discount || ''} placeholder="0"
                      onChange={(e) => onUpdate(idx, 'discount', Number(e.target.value))}
                      InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                      sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 6, sm: 2 }}>
                  <Field label="Food Plan">
                    <Stack spacing={0.4}>
                      <Select size="small" fullWidth value={p.foodPlan || ''}
                        onChange={(e) => onUpdate(idx, 'foodPlan', e.target.value)}
                        displayEmpty sx={SELECT_SX}>
                        <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                        {foodPlans.map((fp) => (
                          <MenuItem key={fp._id} value={fp._id}>{fp.code}</MenuItem>
                        ))}
                      </Select>
                      {/* Plan Rate override (2026-07-16) — auto-filled from the Food Plan
                          master (extraCharge × pax) but editable, e.g. a negotiated rate for a
                          guest. See updatePeriod's pax-recalc guard: a Pax change only rescales
                          this if it still equals the last auto-filled value. */}
                      {p.foodPlan && (
                        <TextField size="small" fullWidth type="number" placeholder="Plan Rate"
                          value={p.planCharge || ''}
                          onChange={(e) => onUpdate(idx, 'planCharge', Number(e.target.value))}
                          InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                          sx={FIELD_SX} />
                      )}
                      {/* Plan Discount % (2026-09-27, agent.md) — separate from the Room Tariff's
                          own Discount % field; lets Food Plan be discounted independently. */}
                      {p.foodPlan && (
                        <TextField size="small" fullWidth type="number" inputProps={{ min: 0, max: 100 }}
                          placeholder="Plan Discount"
                          value={p.planDiscount || ''}
                          onChange={(e) => onUpdate(idx, 'planDiscount', Number(e.target.value))}
                          InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                          sx={FIELD_SX} />
                      )}
                    </Stack>
                  </Field>
                </Grid>
                <Grid size={{ xs: 6, sm: 1 }}>
                  <Field label="Pax">
                    <TextField size="small" fullWidth type="number" inputProps={{ min: 1 }}
                      value={p.pax || ''} placeholder="1"
                      onChange={(e) => onUpdate(idx, 'pax', Number(e.target.value))}
                      sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 2 }}>
                  <Field label="Amount">
                    <Box sx={{ px: 1, py: 1, borderRadius: 1.5, bgcolor: '#f0fdf4', border: '1px solid #a5d6a7', textAlign: 'right' }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#2e7d32' }}>
                        ₹{Number(p.amount).toLocaleString('en-IN')}
                      </Typography>
                    </Box>
                  </Field>
                </Grid>
              </Grid>

              {/* Extra Bed (2026-09-10, agent.md) — folded into `amount` above AND the GST-slab
                  decision, not taxed as a separate flat-rate add-on. */}
              <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1px dashed', borderColor: 'divider' }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <Switch size="small" checked={!!p.extraBedEnabled}
                    onChange={(e) => onUpdate(idx, 'extraBedEnabled', e.target.checked)} />
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'text.secondary' }}>Extra Bed</Typography>
                </Stack>
                {p.extraBedEnabled && (
                  <Grid container spacing={1.25} alignItems="flex-end" sx={{ mt: 0.5 }}>
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <Field label="No. of Beds">
                        <TextField size="small" fullWidth type="number" inputProps={{ min: 0 }}
                          value={p.extraBedQty || ''} placeholder="0"
                          onChange={(e) => onUpdate(idx, 'extraBedQty', Number(e.target.value))}
                          sx={FIELD_SX} />
                      </Field>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <Field label="Bed Rate / Night">
                        <TextField size="small" fullWidth type="number" inputProps={{ min: 0 }}
                          value={p.extraBedRate || ''} placeholder="0"
                          onChange={(e) => onUpdate(idx, 'extraBedRate', Number(e.target.value))}
                          InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                          sx={FIELD_SX} />
                      </Field>
                    </Grid>
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <Field label="Discount %">
                        <TextField size="small" fullWidth type="number" inputProps={{ min: 0, max: 100 }}
                          value={p.extraBedDiscount || ''} placeholder="0"
                          onChange={(e) => onUpdate(idx, 'extraBedDiscount', Number(e.target.value))}
                          InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                          sx={FIELD_SX} />
                      </Field>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 2 }}>
                      <Field label="Extra Bed Amount">
                        <Box sx={{ px: 1, py: 1, borderRadius: 1.5, bgcolor: '#fff8e1', border: '1px solid #ffe082', textAlign: 'right' }}>
                          <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#f57f17' }}>
                            ₹{Number(p.extraBedAmount || 0).toLocaleString('en-IN')}
                          </Typography>
                        </Box>
                      </Field>
                    </Grid>
                  </Grid>
                )}
              </Box>
            </Box>
          );
        })}
      </Stack>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1.25, flexWrap: 'wrap', gap: 1 }}>
        <Button size="small" startIcon={<AddRoundedIcon />} onClick={onAdd}
          disabled={periods.length === 0 || (periods[periods.length - 1]?.nights <= 1)}
          sx={{ borderRadius: 2, color: ACCENT, borderColor: alpha(ACCENT, 0.4), border: '1px solid', px: 1.5 }}>
          Add Period
        </Button>
        <Box sx={{ px: 2, py: 1, borderRadius: 2, bgcolor: '#e8f5e9', border: '1px solid #a5d6a7' }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#2e7d32' }}>
              Total — {blockNights} night{blockNights !== 1 ? 's' : ''}
            </Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#2e7d32' }}>
              ₹{blockTotal.toLocaleString('en-IN')}
            </Typography>
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────
export default function HotelEditBookingDialog({ open, room, displayRoom, booking, onClose, onSaved }) {
  const srcRoom  = displayRoom || room;
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const complimentaryEnabled = !!(printConfig?.whiteBillEnabled);
  const foodPlans           = useSelector((s) => s.hotel.foodPlans);
  const bookingTypes        = useSelector((s) => s.hotel.bookingTypes);
  const billingInstructions = useSelector((s) => s.hotel.billingInstructions);
  const bookedVias          = useSelector((s) => s.hotel.bookedVias);
  const companies           = useSelector((s) => s.hotel.companies);
  const theme        = useTheme();
  const isMobile     = useMediaQuery(theme.breakpoints.down('sm'));

  const [form,        setForm]        = useState(null);
  const [saving,      setSaving]      = useState(false);
  const [uploading,   setUploading]   = useState({});
  const [ratePeriods, setRatePeriods] = useState([]);
  const [arrHr,  setArrHr]   = useState('');
  const [arrMin, setArrMin]  = useState('00');
  const [arrAmPm, setArrAmPm] = useState('AM');
  const [depHr,  setDepHr]   = useState('');
  const [depMin, setDepMin]  = useState('00');
  const [depAmPm, setDepAmPm] = useState('PM');
  const idDocRef       = useRef();
  const passportDocRef = useRef();
  // Baseline for the top-level "Pax (Adults)" → per-period Pax sync (see updatePeriod section).
  const lastTopPaxRef = useRef(1);

  // Build form and time/period state from booking whenever dialog opens
  useEffect(() => {
    if (open && booking) {
      dispatch(fetchFoodPlans());
      dispatch(fetchBookingTypes());
      dispatch(fetchBillingInstructions());
      dispatch(fetchBookedVias());
      dispatch(fetchCompanies());
      // Load arrival time into 12h state — falls back to the current system time when this
      // booking has never had one saved (e.g. a reservation made without it), rather than
      // leaving it blank; still fully editable either way.
      const arrP = booking.arrivalTime ? parse12h(booking.arrivalTime) : nowAsTime12();
      setArrHr(arrP.hr); setArrMin(arrP.min); setArrAmPm(arrP.ampm);
      // Load departure time into 12h state
      const depP = parse12h(booking.departureTime || '');
      setDepHr(depP.hr); setDepMin(depP.min); setDepAmPm(depP.ampm);
      // Load ratePeriods — convert stored dates to ISO strings
      if (Array.isArray(booking.ratePeriods) && booking.ratePeriods.length) {
        setRatePeriods(booking.ratePeriods.map((p) => ({
          ...(p.room ? { room: String(p.room?._id || p.room) } : {}),
          fromDate:   String(p.fromDate || '').slice(0, 10),
          toDate:     String(p.toDate   || '').slice(0, 10),
          roomRate:   Number(p.roomRate)   || 0,
          planCharge: Number(p.planCharge) || Number(p.foodPlan?.extraCharge) || 0,
          discount:   Number(p.discount)   || 0,
          // Plan Discount % (2026-09-27, agent.md) — independent of the room's own discount above.
          planDiscount: Number(p.planDiscount) || 0,
          pax:        Number(p.pax)        || 1,
          foodPlan:   p.foodPlan?._id || p.foodPlan || '',
          nights:     Number(p.nights)     || 1,
          amount:     Number(p.amount)     || 0,
          // Extra Bed (2026-09-10, agent.md) — was missing from this explicit field list, so
          // reopening Edit Booking silently reset the toggle/qty/rate to off every time even
          // though the booking had it saved. Fixed.
          extraBedEnabled:  !!p.extraBedEnabled,
          extraBedQty:      Number(p.extraBedQty)      || 0,
          extraBedRate:     Number(p.extraBedRate)     || 0,
          extraBedDiscount: Number(p.extraBedDiscount) || 0,
          extraBedAmount:   Number(p.extraBedAmount)   || 0,
        })));
      } else {
        setRatePeriods([]);
      }
      setForm({
        guestName:         booking.guestName    || '',
        phone:             booking.phone        || '',
        dob:               toDateStr(booking.dob),
        gender:            booking.gender       || '',
        email:             booking.email        || '',
        country:           booking.country      || 'India',
        isForeigner:       booking.isForeigner  ?? false,
        arrivedFrom:       booking.arrivedFrom  || '',
        purposeOfVisit:    booking.purposeOfVisit || '',
        address:           booking.address      || '',
        idType:            booking.idType       || '',
        idNumber:          booking.idNumber     || '',
        arrivalTime:       booking.arrivalTime  || '',
        arrivalDate:       toDateStr(booking.arrivalDate),
        departureDate:     toDateStr(booking.departureDate),
        pax:               booking.pax          ?? 1,
        roomCount:         booking.roomCount    ?? 1,
        foodPlan:          booking.foodPlan?._id  || booking.foodPlan  || '',
        bookingType:       booking.bookingType?._id || booking.bookingType || '',
        companyName:       booking.companyName  || '',
        gstin:             booking.gstin        || '',
        companyAddress:    booking.companyAddress || '',
        companyState:      booking.companyState     || '',
        companyStateCode:  booking.companyStateCode || '',
        companyPincode:    booking.companyPincode   || '',
        companyBookingId:  booking.companyBookingId || '',
        billingInstructions: booking.billingInstructions || '',
        advanceAmount:     booking.advanceAmount ?? '',
        // Advance payment reference (2026-07-19) — kept flat here (matching this form's own
        // convention) and assembled into the nested advance*Details shape the server expects
        // only at submit time.
        advancePaymentMethod: booking.advancePaymentMethod || '',
        advanceBankName:   booking.advanceBankTransferDetails?.bankName || '',
        advanceBankUtrId:  booking.advanceBankTransferDetails?.utrId    || '',
        advanceUpiApp:     booking.advanceUpiDetails?.app               || '',
        advanceUpiTxnId:   booking.advanceUpiDetails?.transactionId     || '',
        advanceCardNo:     booking.advanceCardDetails?.cardNo           || '',
        advanceCardUtrId:  booking.advanceCardDetails?.utrId            || '',
        mktSegment:        booking.mktSegment   || '',
        bookedVia:         booking.bookedVia    || '',
        specialInstructions: booking.specialInstructions || '',
        indiaArrivalDate:  toDateStr(booking.indiaArrivalDate),
        stayDuration:      booking.stayDuration || '',
        nationality:       booking.nationality  || '',
        passportNo:        booking.passportNo   || '',
        passportIssueDate: toDateStr(booking.passportIssueDate),
        passportIssuedAt:  booking.passportIssuedAt || '',
        visaNo:            booking.visaNo       || '',
        visaIssueDate:     toDateStr(booking.visaIssueDate),
        visaIssuedAt:      booking.visaIssuedAt || '',
        visaExpiry:        toDateStr(booking.visaExpiry),
        documents:         booking.documents    || [],
        isComplimentary:     booking.isComplimentary     ?? false,
        complimentaryRemark: booking.complimentaryRemark || '',
        specialRequests:   (booking.specialRequests || []).map((r) => ({
          id: Date.now() + Math.random(),
          requestType: r.requestType || '',
          details:     r.details     || '',
        })),
        additionalGuests:  (booking.additionalGuests || []).map((g) => ({
          ...makeGuest(),
          ...g,
          id: g._id || Date.now() + Math.random(),
          passportIssueDate: toDateStr(g.passportIssueDate),
          visaIssueDate:     toDateStr(g.visaIssueDate),
          visaExpiry:        toDateStr(g.visaExpiry),
          indiaArrivalDate:  toDateStr(g.indiaArrivalDate),
          documents:         g.documents || [],
        })),
      });
      // Keep the top-level Pax sync baseline in step with the just-loaded booking so it doesn't
      // mistake the freshly-populated per-room pax values for a pending top-level Pax change.
      lastTopPaxRef.current = Number(booking.pax) || 1;
    }
    if (!open) { setForm(null); lastTopPaxRef.current = 1; }
  }, [open, booking, dispatch]);

  function set(key, val) { setForm((p) => ({ ...p, [key]: val })); }
  function addGuest()         { setForm((p) => ({ ...p, additionalGuests: [...p.additionalGuests, makeGuest()] })); }
  function removeGuest(id)    { setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.filter((g) => g.id !== id) })); }
  function setGuest(id, k, v) { setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.map((g) => g.id === id ? { ...g, [k]: v } : g) })); }

  function addRequest()         { setForm((p) => ({ ...p, specialRequests: [...p.specialRequests, makeRequest()] })); }
  function removeRequest(id)    { setForm((p) => ({ ...p, specialRequests: p.specialRequests.filter((r) => r.id !== id) })); }
  function setRequest(id, k, v) { setForm((p) => ({ ...p, specialRequests: p.specialRequests.map((r) => r.id === id ? { ...r, [k]: v } : r) })); }

  const nights = useMemo(() => {
    if (!form?.arrivalDate || !form?.departureDate) return 0;
    const diff = Math.round((new Date(form.departureDate) - new Date(form.arrivalDate)) / 86400000);
    return diff > 0 ? diff : (diff === 0 ? 1 : 0);
  }, [form?.arrivalDate, form?.departureDate]);

  const age = useMemo(() => {
    if (!form?.dob) return '';
    return Math.floor((Date.now() - new Date(form.dob)) / (365.25 * 86400000));
  }, [form?.dob]);

  // ─── Rate-period helpers ────────────────────────────────────────────────────
  const daysBetween = (from, to) =>
    Math.round((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 86400000);

  const toLocalDateStr = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // Extra Bed (2026-09-10, agent.md) — per bed, per night, same convention as roomRate; added on
  // top of the discounted room+plan amount (a bed charge is a flat add-on, not itself discounted
  // BY THE ROOM'S discount %). It has its own, separate extraBedDiscount % (2026-09-27, agent.md)
  // so a bed can be discounted independently of the room rate.
  const extraBedAmountFor = (p) =>
    p.extraBedEnabled
      ? Math.round((Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) * (Number(p.nights) || 0)
          * (1 - (Number(p.extraBedDiscount) || 0) / 100) * 100) / 100
      : 0;

  // Plan Discount % (2026-09-27, agent.md) — split from the room's own `discount`, so Room Tariff
  // and Food Plan can each be discounted independently instead of one % applying to both combined.
  const calcAmount = (p) => {
    const roomAmt = (Number(p.roomRate) || 0) * p.nights * (1 - (Number(p.discount) || 0) / 100);
    const planAmt = (Number(p.planCharge) || 0) * p.nights * (1 - (Number(p.planDiscount) || 0) / 100);
    return Math.round((roomAmt + planAmt) * 100) / 100 + extraBedAmountFor(p);
  };

  // Arrival/Departure Date edit (2026-09-01 bugfix) — used to just `setRatePeriods([])` on any
  // date change, which forced the reconcile useEffect below into its "fresh init" branch and
  // rebuilt every period from the ROOM MASTER rate (targetRooms[].rate), silently discarding
  // whatever custom nightly rate staff had actually set/loaded from the booking. Real production
  // case: a guest allocated at ₹3000 (room master ₹3500) had the ₹3000 replaced by ₹3500 the
  // moment staff extended the stay by pushing Departure Date out. Fixed by adjusting only the
  // boundary (first/last) period's date per room in place — every other field, including roomRate/
  // planCharge/discount, is preserved untouched. A period whose range falls entirely outside the
  // new boundary is dropped (never left as a stale 0/negative-night row), same outcome as staff
  // manually deleting it via deletePeriod above; at least one period per room is always kept.
  function reconcileBoundaryDate(periods, field, newValue) {
    if (!periods.length) return periods; // nothing to reconcile yet — fresh-init effect handles it
    const rooms = [...new Set(periods.map((p) => p.room || '__single__'))];
    let next = [];
    rooms.forEach((roomKey) => {
      let roomPeriods = periods.filter((p) => (p.room || '__single__') === roomKey);
      if (field === 'arrivalDate') {
        roomPeriods = roomPeriods.filter((p, i) => i === roomPeriods.length - 1 || daysBetween(newValue, p.toDate) >= 1);
        const n = daysBetween(newValue, roomPeriods[0].toDate);
        if (n >= 1) {
          roomPeriods[0] = { ...roomPeriods[0], fromDate: newValue, nights: n };
          roomPeriods[0].extraBedAmount = extraBedAmountFor(roomPeriods[0]);
          roomPeriods[0].amount = calcAmount(roomPeriods[0]);
        }
      } else {
        roomPeriods = roomPeriods.filter((p, i) => i === 0 || daysBetween(p.fromDate, newValue) >= 1);
        const lastI = roomPeriods.length - 1;
        const n = daysBetween(roomPeriods[lastI].fromDate, newValue);
        if (n >= 1) {
          roomPeriods[lastI] = { ...roomPeriods[lastI], toDate: newValue, nights: n };
          roomPeriods[lastI].extraBedAmount = extraBedAmountFor(roomPeriods[lastI]);
          roomPeriods[lastI].amount = calcAmount(roomPeriods[lastI]);
        }
      }
      next = next.concat(roomPeriods);
    });
    return next;
  }

  // Shared by direct per-period Pax edits and the top-level "Pax (Adults)" sync below: rescale
  // Plan Rate for a pax change unless it was manually overridden (same guard as the Food Plan
  // auto-fill in updatePeriod), then recompute Amount.
  const applyPax = (p, newPax) => {
    const next = { ...p, pax: newPax };
    if (p.foodPlan) {
      const fp = foodPlans.find((f) => f._id === p.foodPlan);
      const prevAutoCharge = (Number(fp?.extraCharge) || 0) * (Number(p.pax) || 1);
      if (Math.abs((Number(p.planCharge) || 0) - prevAutoCharge) < 0.01) {
        next.planCharge = (Number(fp?.extraCharge) || 0) * (Number(newPax) || 1);
      }
    }
    next.amount = calcAmount(next);
    return next;
  };

  // Rooms this booking's rate periods must cover — fixed by the booking's room assignment
  // (this dialog doesn't offer room reassignment, unlike HotelRoomBookingDialog's edit mode).
  const targetRooms = useMemo(
    () => [booking?.room, ...(booking?.linkedRooms || [])].filter((r) => r?._id),
    [booking?.room, booking?.linkedRooms]
  );
  const targetRoomIds    = useMemo(() => targetRooms.map((r) => String(r._id)), [targetRooms]);
  const targetRoomIdsKey = targetRoomIds.join(',');

  // A period without a `room` tag belongs to the (only) primary room — kept for backward compat
  // and for the common single-room case where the Room field never needs to be shown (agent.md §8).
  const matchRoom         = (pRoom, roomId) => (!roomId ? !pRoom : String(pRoom) === String(roomId));
  const absIndicesForRoom = (roomId) => ratePeriods.reduce((acc, p, i) => { if (matchRoom(p.room, roomId)) acc.push(i); return acc; }, []);
  const periodsForRoom    = (roomId) => ratePeriods.filter((p) => matchRoom(p.room, roomId));

  // Initialize / reconcile periods whenever dates or the (fixed) target room set change.
  useEffect(() => {
    if (!form?.arrivalDate || !form?.departureDate || nights < 1) return;
    if (!targetRooms.length) return;

    setRatePeriods((prev) => {
      if (prev.length > 0) {
        // Loaded from booking (or already initialized) — just reconcile room coverage,
        // never overwrite periods the staff already set up.
        if (targetRooms.length <= 1) {
          return prev.some((p) => p.room) ? prev.map((p) => ({ ...p, room: undefined })) : prev;
        }
        let next = prev;
        const covered = new Set(next.filter((p) => p.room).map((p) => String(p.room)));
        if (next.some((p) => !p.room)) {
          next = next.map((p) => (!p.room ? { ...p, room: targetRoomIds[0] } : p));
          covered.add(targetRoomIds[0]);
        }
        targetRooms.forEach((r) => {
          const rid = String(r._id);
          if (covered.has(rid)) return;
          const baseRate = Number(r.rate) || 0;
          next = [...next, { room: rid, fromDate: form.arrivalDate, toDate: form.departureDate,
            roomRate: baseRate, planCharge: 0, discount: 0, pax: Number(form?.pax) || 1, foodPlan: '', nights, amount: baseRate * nights }];
        });
        return next;
      }
      // Fresh init — one period per target room (room tag only needed once there's more than one).
      // Keep the top-level Pax sync baseline aligned with what's being seeded here.
      lastTopPaxRef.current = Number(form?.pax) || 1;
      return targetRooms.map((r) => {
        const baseRate = Number(r.rate) || 0;
        return {
          ...(targetRooms.length > 1 ? { room: String(r._id) } : {}),
          fromDate: form.arrivalDate, toDate: form.departureDate,
          roomRate: baseRate, planCharge: 0, discount: 0,
          pax: Number(form?.pax) || 1, foodPlan: '', nights, amount: baseRate * nights,
        };
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form?.arrivalDate, form?.departureDate, nights, targetRoomIdsKey]);

  const updatePeriod = (roomId, relIdx, key, val) => {
    const idx = absIndicesForRoom(roomId)[relIdx];
    if (idx == null) return;
    setRatePeriods((prev) => prev.map((p, i) => {
      if (i !== idx) return p;
      if (key === 'pax') return applyPax(p, val);
      const next = { ...p, [key]: val };
      if (key === 'foodPlan') {
        const fp = foodPlans.find((f) => f._id === val);
        next.planCharge = (Number(fp?.extraCharge) || 0) * (Number(next.pax) || 1);
        if (!val) next.planDiscount = 0;
      }
      // GST-inclusive entry (2026-07-16) — staff typed the all-in nightly amount; back-compute
      // the exclusive base to store in roomRate (see RateEntryField / HotelBooking.js comment —
      // roomRate is always exclusive regardless of entry mode).
      if (key === 'rateInclusiveAmount') {
        const { exclusiveAmount } = splitInclusiveAmount(val);
        next.roomRate = exclusiveAmount;
      }
      if (key === 'roomRate' || key === 'rateInclusiveAmount' || key === 'discount' || key === 'foodPlan' || key === 'planCharge' || key === 'planDiscount'
        || key === 'extraBedEnabled' || key === 'extraBedQty' || key === 'extraBedRate' || key === 'extraBedDiscount') {
        if (key === 'extraBedEnabled' && !val) { next.extraBedQty = 0; next.extraBedRate = 0; next.extraBedDiscount = 0; }
        next.extraBedAmount = extraBedAmountFor(next);
        next.amount = calcAmount(next);
      }
      return next;
    }));
  };

  // Top-level "Pax (Adults)" sync (2026-07-17 bugfix) — the RatePeriodBlock's own per-period Pax
  // field is what actually drives Plan Rate/Amount math; the top-level Pax field above was purely
  // cosmetic and never reached the calculation, so bumping guest count there silently left the
  // Amount unchanged. Cascades the new value into every period whose pax still matches the
  // previous top-level value (i.e. not individually overridden per room/period), reusing the same
  // override-guard as a direct per-period Pax edit.
  useEffect(() => {
    const newPax = Number(form?.pax) || 1;
    const oldPax = lastTopPaxRef.current;
    if (newPax !== oldPax) {
      setRatePeriods((prev) => prev.map((p) => (Number(p.pax) === oldPax ? applyPax(p, newPax) : p)));
    }
    lastTopPaxRef.current = newPax;
  }, [form?.pax]);

  const updateBoundary = (roomId, relIdx, newToDate) => {
    const idxs = absIndicesForRoom(roomId);
    const idx = idxs[relIdx], nextIdx = idxs[relIdx + 1];
    if (idx == null || nextIdx == null) return;
    setRatePeriods((prev) => {
      const updated = [...prev];
      const thisN = daysBetween(updated[idx].fromDate, newToDate);
      const nextN = daysBetween(newToDate, updated[nextIdx].toDate);
      if (thisN < 1 || nextN < 1) return prev;
      const a = { ...updated[idx],     toDate: newToDate, nights: thisN };
      a.extraBedAmount = extraBedAmountFor(a); a.amount = calcAmount(a);
      const b = { ...updated[nextIdx], fromDate: newToDate, nights: nextN };
      b.extraBedAmount = extraBedAmountFor(b); b.amount = calcAmount(b);
      updated[idx] = a; updated[nextIdx] = b;
      return updated;
    });
  };

  const addPeriod = (roomId) => {
    const idxs = absIndicesForRoom(roomId);
    const lastIdx = idxs[idxs.length - 1];
    if (lastIdx == null) return;
    setRatePeriods((prev) => {
      const last = prev[lastIdx];
      if (last.nights <= 1) return prev;
      const splitN = Math.floor(last.nights / 2);
      const d = new Date(last.fromDate + 'T00:00:00');
      d.setDate(d.getDate() + splitN);
      const splitDate = toLocalDateStr(d);
      const a = { ...last, toDate: splitDate, nights: splitN };
      a.extraBedAmount = extraBedAmountFor(a); a.amount = calcAmount(a);
      const b = { ...last, fromDate: splitDate, nights: last.nights - splitN };
      b.extraBedAmount = extraBedAmountFor(b); b.amount = calcAmount(b);
      return [...prev.slice(0, lastIdx), a, b, ...prev.slice(lastIdx + 1)];
    });
  };

  const deletePeriod = (roomId, relIdx) => {
    const idxs = absIndicesForRoom(roomId);
    if (idxs.length <= 1) return;
    const idx = idxs[relIdx];
    if (idx == null) return;
    setRatePeriods((prev) => {
      const updated = [...prev];
      if (relIdx === idxs.length - 1) {
        const prevIdx = idxs[relIdx - 1];
        const newN = updated[prevIdx].nights + updated[idx].nights;
        const p = { ...updated[prevIdx], toDate: updated[idx].toDate, nights: newN };
        p.extraBedAmount = extraBedAmountFor(p); p.amount = calcAmount(p);
        updated[prevIdx] = p;
      } else {
        const nextIdx = idxs[relIdx + 1];
        const newN = updated[idx].nights + updated[nextIdx].nights;
        const p = { ...updated[nextIdx], fromDate: updated[idx].fromDate, nights: newN };
        p.extraBedAmount = extraBedAmountFor(p); p.amount = calcAmount(p);
        updated[nextIdx] = p;
      }
      return updated.filter((_, i) => i !== idx);
    });
  };

  async function handleDocUpload(file, label) {
    if (!file) return;
    setUploading((p) => ({ ...p, [label]: true }));
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) {
        setForm((p) => ({
          ...p,
          documents: [...p.documents.filter((d) => d.label !== label), { label, url: data.url }],
        }));
      }
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [label]: false }));
    }
  }

  async function handleGuestDocUpload(guestId, file) {
    if (!file) return;
    const key = `guest-${guestId}`;
    setUploading((p) => ({ ...p, [key]: true }));
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) setGuest(guestId, 'documents', [{ label: 'ID Document', url: data.url }]);
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [key]: false }));
    }
  }

  async function handleSave() {
    if (!form || saving) return;
    if (form.isComplimentary && !form.complimentaryRemark.trim()) return;
    setSaving(true);
    // Advance payment reference (2026-07-19) — same required/optional convention as every other
    // payment-detail capture in this app; assembled into the nested shape the server expects.
    const advPm = Number(form.advanceAmount) > 0 ? form.advancePaymentMethod : '';
    const advanceDetailFields =
      advPm === 'banktransfer' ? { advanceBankTransferDetails: { bankName: form.advanceBankName.trim(), utrId: form.advanceBankUtrId.trim() } }
      : advPm === 'upi'  ? { advanceUpiDetails:  { transactionId: form.advanceUpiTxnId.trim(), app: form.advanceUpiApp } }
      : advPm === 'card' ? { advanceCardDetails: { cardNo: form.advanceCardNo.trim(), utrId: form.advanceCardUtrId.trim() } }
      : {};
    const result = await dispatch(updateBookingEntry({
      id: booking._id,
      payload: {
        ...form,
        // Round-off (2026-10-31, agent.md) — same fix as HotelRoomBookingDialog/
        // HotelQuickReservationDialog: advanceAmount was free-typed with no rounding.
        advanceAmount: Number(form.advanceAmount) > 0 ? Math.round(Number(form.advanceAmount)) : form.advanceAmount,
        arrivalTime:   to24h(arrHr, arrMin, arrAmPm),
        departureTime: to24h(depHr, depMin, depAmPm),
        nights,
        ratePeriods: ratePeriods.map((p) => ({ ...p, foodPlan: p.foodPlan || undefined, pax: Number(p.pax) || 1 })),
        advancePaymentMethod: advPm,
        ...advanceDetailFields,
      },
    }));
    setSaving(false);
    if (updateBookingEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update booking', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Booking updated successfully', severity: 'success' }));
    onSaved?.();
    onClose();
  }

  if (!open || !form) return null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <EditRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Edit Booking — Room {srcRoom?.roomNumber}
                </Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, flexWrap: 'wrap', gap: 0.5 }}>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>
                    {srcRoom?.floor?.floorName || '—'}
                  </Typography>
                  <Box sx={{ width: 3, height: 3, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.45)' }} />
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.82)' }}>
                    {srcRoom?.roomCategory?.name || '—'}
                  </Typography>
                  <Box sx={{ width: 3, height: 3, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.45)' }} />
                  <Chip label="Front Office Edit" size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }} />
                </Stack>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Form ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* ── Locked room info banner ── */}
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: '#f1f5f9', border: '1px dashed #cbd5e1', display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <LockRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
            <Typography sx={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, flex: 1 }}>
              Room details are locked — front office cannot change room number, category, bed type, or room rate.
            </Typography>
            {/* Reservation ID (2026-09-27, agent.md) — same resId-or-bookingNo convention used
                everywhere else (Room Bill printout, Booking Register, Dashboard's "Res. ID" column
                etc.), just surfaced here too so front office can see it while editing. */}
            {(booking?.resId || booking?.bookingNo) && (
              <Chip label={`Res. ID: ${booking.resId || booking.bookingNo}`} size="small"
                sx={{ height: 22, fontSize: 11, fontWeight: 700, bgcolor: '#fff', color: '#334155', border: '1px solid #cbd5e1', flexShrink: 0 }} />
            )}
          </Box>

          {/* ── Complimentary Room — top of form (2026-07-13), see HotelRoomBookingDialog.jsx
              for the same pattern/rationale. ── */}
          {complimentaryEnabled && (
            <Box sx={{
              borderRadius: 2.5, p: 2, border: '1.5px solid',
              borderColor: form.isComplimentary ? '#6a1b9a' : alpha('#6a1b9a', 0.25),
              bgcolor: form.isComplimentary ? alpha('#6a1b9a', 0.08) : '#fff',
              transition: 'background-color 0.15s, border-color 0.15s',
            }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: alpha('#6a1b9a', 0.14), display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <CardGiftcardRoundedIcon sx={{ fontSize: 20, color: '#6a1b9a' }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontWeight: 800, fontSize: 14, color: form.isComplimentary ? '#6a1b9a' : 'text.primary' }}>
                      Complimentary Room
                    </Typography>
                    <Typography variant="caption" color="text.secondary">No charge will be collected for this stay</Typography>
                  </Box>
                </Stack>
                <Switch checked={form.isComplimentary}
                  onChange={(e) => set('isComplimentary', e.target.checked)} color="secondary" />
              </Stack>
              <Collapse in={form.isComplimentary} unmountOnExit>
                <Box sx={{ mt: 1.5 }}>
                  <Field label="Reason for Complimentary Room *">
                    <TextField fullWidth multiline minRows={2} required
                      placeholder="e.g. VIP guest, management courtesy, service recovery…"
                      value={form.complimentaryRemark}
                      onChange={(e) => set('complimentaryRemark', e.target.value)}
                      error={form.isComplimentary && !form.complimentaryRemark.trim()}
                      helperText={form.isComplimentary && !form.complimentaryRemark.trim() ? 'A remark is required' : ' '}
                      sx={FIELD_SX} />
                  </Field>
                </Box>
              </Collapse>
            </Box>
          )}

          {/* ── Locked room details ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Room Details (Locked)" color="#94a3b8" />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 6, sm: 3 }}>
                <LockedField label="Room No." value={srcRoom?.roomNumber} />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <LockedField label="Category" value={srcRoom?.roomCategory?.name} />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <LockedField label="Bed Type" value={srcRoom?.bedType?.name} />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <LockedField label="Room Rate (₹/night)" value={srcRoom?.rate ? `₹${Number(srcRoom.rate).toLocaleString('en-IN')}` : '—'} />
              </Grid>
            </Grid>
          </Box>

          {/* ── Room Transfer / Shift History ── */}
          {booking?.roomTransferHistory?.length > 0 && (
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
              <SectionHead label={`Room History (${booking.roomTransferHistory.length} event${booking.roomTransferHistory.length !== 1 ? 's' : ''})`} color="#6a1b9a" />
              <Stack spacing={1.25}>
                {booking.roomTransferHistory.map((h, i) => {
                  const isShift    = h.type === 'shift';
                  const accentClr  = isShift ? '#1565c0' : '#e65100';
                  const bgClr      = isShift ? '#e3f2fd' : '#fff3e0';
                  const prevFrom   = i === 0 ? booking.arrivalDate : booking.roomTransferHistory[i - 1].date;
                  // The room this entry moved INTO stayed occupied until the NEXT recorded event
                  // (if any), otherwise until the live booking.departureDate — never the
                  // shiftDepartureDate snapshot taken at shift time, which goes stale the moment
                  // departureDate is later changed by any other path (agent.md §12 production
                  // incident, Sinclairs booking 2026-08-14: a stay extended after a shift kept
                  // showing/billing the old, shorter departure date).
                  const newTo      = i < booking.roomTransferHistory.length - 1
                    ? booking.roomTransferHistory[i + 1].date
                    : booking.departureDate;
                  return (
                    <Box key={i} sx={{ p: 1.5, borderRadius: 2, bgcolor: isShift ? '#f3f8ff' : '#fffaf3', border: `1px solid ${isShift ? '#bbdefb' : '#ffe0b2'}` }}>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1, flexWrap: 'wrap', gap: 0.5 }}>
                        <Chip label={isShift ? 'Shift' : 'Transfer'} size="small"
                          sx={{ height: 20, fontSize: 10, fontWeight: 800, bgcolor: bgClr, color: accentClr }} />
                        <Typography sx={{ fontSize: 13, fontWeight: 800 }}>
                          Room {h.fromRoom?.roomNumber ?? '—'} → Room {h.toRoom?.roomNumber ?? '—'}
                        </Typography>
                        <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                          on {fmtShortDate(h.date)}
                        </Typography>
                      </Stack>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                        <Box sx={{ flex: 1, p: 1, borderRadius: 1.5, bgcolor: 'rgba(198,40,40,0.04)', border: '1px solid rgba(198,40,40,0.18)' }}>
                          <Typography sx={{ fontSize: 9, fontWeight: 800, color: '#c62828', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.4 }}>Previous Room</Typography>
                          <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Room {h.fromRoom?.roomNumber ?? '—'}</Typography>
                          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>{fmtShortDate(prevFrom)} → {fmtShortDate(h.date)}</Typography>
                          {Number(h.prevRoomRate) > 0 && (
                            <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>₹{Number(h.prevRoomRate).toLocaleString('en-IN')}/night</Typography>
                          )}
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Typography sx={{ fontSize: 18, color: 'text.disabled', lineHeight: 1 }}>→</Typography>
                        </Box>
                        <Box sx={{ flex: 1, p: 1, borderRadius: 1.5, bgcolor: 'rgba(46,125,50,0.04)', border: '1px solid rgba(46,125,50,0.18)' }}>
                          <Typography sx={{ fontSize: 9, fontWeight: 800, color: '#2e7d32', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.4 }}>New Room</Typography>
                          <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Room {h.toRoom?.roomNumber ?? '—'}</Typography>
                          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>{fmtShortDate(h.date)} → {fmtShortDate(newTo)}</Typography>
                        </Box>
                      </Stack>
                      {h.remark && (
                        <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.75, fontStyle: 'italic' }}>
                          "{h.remark}"
                        </Typography>
                      )}
                    </Box>
                  );
                })}
              </Stack>
            </Box>
          )}

          {/* ── Section 1: Guest Information ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Guest Information" color={ACCENT} />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Guest Name *">
                  <TextField fullWidth value={form.guestName}
                    onChange={(e) => set('guestName', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Phone No. *">
                  <TextField fullWidth value={form.phone}
                    onChange={(e) => set('phone', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Date of Birth">
                  <TextField fullWidth type="date" value={form.dob}
                    onChange={(e) => set('dob', e.target.value)}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Gender">
                  <Select fullWidth value={form.gender} onChange={(e) => set('gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    <MenuItem value="Male">Male</MenuItem>
                    <MenuItem value="Female">Female</MenuItem>
                    <MenuItem value="Other">Other</MenuItem>
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Age">
                  <TextField fullWidth disabled value={age !== '' ? `${age} yrs` : '—'} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Email">
                  <TextField fullWidth type="email" value={form.email}
                    onChange={(e) => set('email', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Country">
                  <TextField fullWidth value={form.country}
                    onChange={(e) => set('country', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Arrived From">
                  <TextField fullWidth value={form.arrivedFrom}
                    onChange={(e) => set('arrivedFrom', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Purpose of Visit">
                  <TextField fullWidth value={form.purposeOfVisit}
                    onChange={(e) => set('purposeOfVisit', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field label="Address">
                  <TextField fullWidth multiline rows={2} value={form.address}
                    onChange={(e) => set('address', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* ID + upload */}
              <Grid size={{ xs: 5, sm: 4 }}>
                <Field label="ID Type">
                  <Select fullWidth value={form.idType} onChange={(e) => set('idType', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {['Aadhaar','PAN','Passport','Driving License','Voter ID'].map((t) => (
                      <MenuItem key={t} value={t}>{t}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 7, sm: 5 }}>
                <Field label="ID Number">
                  <TextField fullWidth value={form.idNumber}
                    onChange={(e) => set('idNumber', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end', pb: 0.5 }}>
                <input ref={idDocRef} type="file" accept="image/*,application/pdf" hidden
                  onChange={(e) => { handleDocUpload(e.target.files[0], 'ID Document'); e.target.value = ''; }} />
                {form.documents.find((d) => d.label === 'ID Document') ? (
                  <Stack direction="row" spacing={0.75} alignItems="center"
                    sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: '100%' }}>
                    <AttachFileRoundedIcon sx={{ fontSize: 15, color: '#16a34a', flexShrink: 0 }} />
                    <Typography sx={{ fontSize: 11, color: '#15803d', fontWeight: 600, flex: 1 }}>Uploaded</Typography>
                    <IconButton size="small" onClick={() => setForm((p) => ({ ...p, documents: p.documents.filter((d) => d.label !== 'ID Document') }))} sx={{ p: 0.2, color: '#ef4444' }}>
                      <CloseRoundedIcon sx={{ fontSize: 13 }} />
                    </IconButton>
                  </Stack>
                ) : (
                  <Button fullWidth size="small" variant="outlined" onClick={() => idDocRef.current?.click()}
                    disabled={uploading['ID Document']}
                    startIcon={<AttachmentIcon sx={{ fontSize: 16 }} />}
                    sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12, fontWeight: 700, color: ACCENT, borderColor: ACCENT }}>
                    {uploading['ID Document'] ? 'Uploading…' : 'Upload ID'}
                  </Button>
                )}
              </Grid>

              <Grid size={{ xs: 12, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end' }}>
                <FormControlLabel
                  control={<Switch checked={form.isForeigner} onChange={(e) => set('isForeigner', e.target.checked)} color="warning" />}
                  label={<Typography variant="caption" sx={{ fontWeight: 700, color: form.isForeigner ? FG_COLOR : 'text.secondary' }}>Is Foreigner</Typography>}
                  sx={{ mb: 0.5, ml: 0 }}
                />
              </Grid>
            </Grid>
          </Box>

          {/* ── Foreigner Details ── */}
          <Collapse in={form.isForeigner} unmountOnExit>
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: `1.5px solid ${alpha(FG_COLOR, 0.32)}`, background: `linear-gradient(135deg, #fff 82%, ${alpha(FG_COLOR, 0.04)} 100%)` }}>
              <SectionHead label="Foreigner Details" color={FG_COLOR} />
              <Grid container spacing={2.25}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="India Arrival Date">
                    <TextField fullWidth type="date" value={form.indiaArrivalDate}
                      onChange={(e) => set('indiaArrivalDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Stay Duration">
                    <TextField fullWidth value={form.stayDuration}
                      onChange={(e) => set('stayDuration', e.target.value)} placeholder="e.g. 7 days" sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Nationality">
                    <TextField fullWidth value={form.nationality}
                      onChange={(e) => set('nationality', e.target.value)} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Passport No.">
                    <TextField fullWidth value={form.passportNo}
                      onChange={(e) => set('passportNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Date of Issue">
                    <TextField fullWidth type="date" value={form.passportIssueDate}
                      onChange={(e) => set('passportIssueDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Issued At">
                    <TextField fullWidth value={form.passportIssuedAt}
                      onChange={(e) => set('passportIssuedAt', e.target.value)} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <input ref={passportDocRef} type="file" accept="image/*,application/pdf" hidden
                    onChange={(e) => { handleDocUpload(e.target.files[0], 'Passport / Visa Document'); e.target.value = ''; }} />
                  {form.documents.find((d) => d.label === 'Passport / Visa Document') ? (
                    <Stack direction="row" spacing={1} alignItems="center"
                      sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)' }}>
                      <AttachFileRoundedIcon sx={{ fontSize: 16, color: '#16a34a' }} />
                      <Typography sx={{ fontSize: 12, color: '#15803d', fontWeight: 600, flex: 1 }}>Passport / Visa Document Uploaded</Typography>
                      <IconButton size="small" onClick={() => setForm((p) => ({ ...p, documents: p.documents.filter((d) => d.label !== 'Passport / Visa Document') }))} sx={{ p: 0.3, color: '#ef4444' }}>
                        <CloseRoundedIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Stack>
                  ) : (
                    <Button size="small" variant="outlined" onClick={() => passportDocRef.current?.click()}
                      disabled={uploading['Passport / Visa Document']}
                      startIcon={<AttachmentIcon sx={{ fontSize: 16 }} />}
                      sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12, fontWeight: 700, color: FG_COLOR, borderColor: FG_COLOR }}>
                      {uploading['Passport / Visa Document'] ? 'Uploading…' : 'Upload Passport / Visa Scan'}
                    </Button>
                  )}
                </Grid>
              </Grid>
              <Box sx={{ mt: 2.5, pt: 2, borderTop: `1px dashed ${alpha(FG_COLOR, 0.3)}` }}>
                <SectionHead label="Visa Details" color={FG_COLOR} />
                <Grid container spacing={2.25}>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="VISA No.">
                      <TextField fullWidth value={form.visaNo}
                        onChange={(e) => set('visaNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="Issue Date">
                      <TextField fullWidth type="date" value={form.visaIssueDate}
                        onChange={(e) => set('visaIssueDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="VISA Issued At">
                      <TextField fullWidth value={form.visaIssuedAt}
                        onChange={(e) => set('visaIssuedAt', e.target.value)} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="Expiry of VISA">
                      <TextField fullWidth type="date" value={form.visaExpiry}
                        onChange={(e) => set('visaExpiry', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                </Grid>
              </Box>
            </Box>
          </Collapse>

          {/* ── Section 2: Stay Details ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Stay Details" color={ACCENT} />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Arrival Date *">
                  <TextField fullWidth type="date" value={form.arrivalDate}
                    onChange={(e) => { const v = e.target.value; set('arrivalDate', v); setRatePeriods((prev) => reconcileBoundaryDate(prev, 'arrivalDate', v)); }}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Departure Date *">
                  <TextField fullWidth type="date" value={form.departureDate}
                    onChange={(e) => { const v = e.target.value; set('departureDate', v); setRatePeriods((prev) => reconcileBoundaryDate(prev, 'departureDate', v)); }}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Nights">
                  <TextField fullWidth disabled value={nights > 0 ? nights : '—'}
                    InputProps={{ endAdornment: nights > 0 && <InputAdornment position="end"><Typography variant="caption" color="text.secondary">nights</Typography></InputAdornment> }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Actual Arrival Time">
                  <TimePicker12 hr={arrHr} min={arrMin} ampm={arrAmPm}
                    onHr={setArrHr} onMin={setArrMin} onAmPm={setArrAmPm} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Departure Time">
                  <TimePicker12 hr={depHr} min={depMin} ampm={depAmPm}
                    onHr={setDepHr} onMin={setDepMin} onAmPm={setDepAmPm} />
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Pax (Adults)">
                  <TextField fullWidth type="number" inputProps={{ min: 1 }} value={form.pax}
                    onChange={(e) => set('pax', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Room Count">
                  <TextField fullWidth type="number" inputProps={{ min: 1 }} value={form.roomCount}
                    onChange={(e) => set('roomCount', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Booking Type">
                  <Select fullWidth value={form.bookingType}
                    onChange={(e) => {
                      const val = e.target.value;
                      set('bookingType', val);
                      if (val) {
                        const bt = bookingTypes.find((b) => b._id === val);
                        if (bt?.defaultBillingInstruction?.name) set('billingInstructions', bt.defaultBillingInstruction.name);
                      }
                    }} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {bookingTypes.map((bt) => <MenuItem key={bt._id} value={bt._id}>{bt.name}</MenuItem>)}
                  </Select>
                </Field>
              </Grid>
            </Grid>

            {/* ── Date-wise Rate Plan — one block per room once the booking spans linked rooms ── */}
            {ratePeriods.length > 0 && (
              targetRooms.length > 1 ? (
                targetRooms.map((r) => (
                  <RatePeriodBlock key={r._id}
                    roomLabel={r.roomNumber}
                    periods={periodsForRoom(String(r._id))}
                    foodPlans={foodPlans}
                    onUpdate={(idx, key, val) => updatePeriod(String(r._id), idx, key, val)}
                    onUpdateBoundary={(idx, d) => updateBoundary(String(r._id), idx, d)}
                    onAdd={() => addPeriod(String(r._id))}
                    onDelete={(idx) => deletePeriod(String(r._id), idx)}
                  />
                ))
              ) : (
                <RatePeriodBlock
                  roomLabel={null}
                  periods={ratePeriods}
                  foodPlans={foodPlans}
                  onUpdate={(idx, key, val) => updatePeriod(null, idx, key, val)}
                  onUpdateBoundary={(idx, d) => updateBoundary(null, idx, d)}
                  onAdd={() => addPeriod(null)}
                  onDelete={(idx) => deletePeriod(null, idx)}
                />
              )
            )}
          </Box>

          {/* ── Section 3: Billing Information ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Billing Information" color={ACCENT} />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Company Name">
                  <CompanyAutocompleteField fullWidth value={form.companyName} companies={companies}
                    restrictToMaster={!!printConfig?.enforceCompanyMaster}
                    onChange={(e) => set('companyName', e.target.value)}
                    onSelectCompany={(c) => {
                      setForm((p) => ({
                        ...p,
                        companyName: c.name || p.companyName,
                        gstin: c.gstin || p.gstin,
                        companyAddress: c.address || p.companyAddress,
                        companyState: c.state || p.companyState,
                        companyStateCode: c.stateCode || p.companyStateCode,
                        companyPincode: c.pincode || p.companyPincode,
                      }));
                    }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="GSTIN / UIN No.">
                  <GstinField fullWidth value={form.gstin}
                    onChange={(e) => set('gstin', e.target.value)}
                    onAutoFill={(data) => {
                      setForm((p) => ({
                        ...p,
                        companyName: data.tradeName || data.legalName || p.companyName,
                        companyAddress: data.address || p.companyAddress,
                        companyState: data.state || p.companyState,
                        companyStateCode: data.stateCode || p.companyStateCode,
                        companyPincode: data.pincode || p.companyPincode,
                      }));
                    }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field label="Company Address">
                  <TextField fullWidth multiline rows={2} value={form.companyAddress}
                    onChange={(e) => set('companyAddress', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="State">
                  <TextField fullWidth value={form.companyState}
                    onChange={(e) => set('companyState', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="State Code">
                  <TextField fullWidth value={form.companyStateCode}
                    onChange={(e) => set('companyStateCode', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="PIN Code">
                  <TextField fullWidth value={form.companyPincode}
                    onChange={(e) => set('companyPincode', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Company Booking ID">
                  <TextField fullWidth value={form.companyBookingId}
                    onChange={(e) => set('companyBookingId', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="MKT Segment">
                  <TextField fullWidth value={form.mktSegment}
                    onChange={(e) => set('mktSegment', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Booked Via (Third Party)">
                  <Select fullWidth value={form.bookedVia}
                    onChange={(e) => set('bookedVia', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {bookedVias.map((bv) => (
                      <MenuItem key={bv._id} value={bv.name}>{bv.name}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <Field label="Billing Instructions">
                  <Select fullWidth value={form.billingInstructions}
                    onChange={(e) => set('billingInstructions', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {billingInstructions.map((bi) => (
                      <MenuItem key={bi._id} value={bi.name}>{bi.name}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Advance Amount">
                  <TextField fullWidth type="number" value={form.advanceAmount}
                    onChange={(e) => set('advanceAmount', e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              {/* Advance payment method + reference (2026-07-19) — only relevant once an
                  advance amount is entered; same Bank Transfer required / UPI+Card optional
                  convention used everywhere else in this app. */}
              {Number(form.advanceAmount) > 0 && (
                <Grid size={12}>
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Advance Paid Via">
                          <Select fullWidth value={form.advancePaymentMethod}
                            onChange={(e) => set('advancePaymentMethod', e.target.value)} displayEmpty sx={SELECT_SX}>
                            <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                            <MenuItem value="cash">Cash</MenuItem>
                            <MenuItem value="card">Card</MenuItem>
                            <MenuItem value="upi">UPI</MenuItem>
                            <MenuItem value="banktransfer">Bank Transfer</MenuItem>
                            <MenuItem value="btc">BTC</MenuItem>
                            <MenuItem value="hoadvance">HO Advance</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      {form.advancePaymentMethod === 'banktransfer' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="Bank Name *">
                              <TextField fullWidth value={form.advanceBankName}
                                onChange={(e) => set('advanceBankName', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="UTR ID *">
                              <TextField fullWidth value={form.advanceBankUtrId}
                                onChange={(e) => set('advanceBankUtrId', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                      {form.advancePaymentMethod === 'upi' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="Payment App">
                              <Select fullWidth value={form.advanceUpiApp}
                                onChange={(e) => set('advanceUpiApp', e.target.value)} displayEmpty sx={SELECT_SX}>
                                <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                                {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                              </Select>
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}>
                              <TextField fullWidth value={form.advanceUpiTxnId}
                                onChange={(e) => set('advanceUpiTxnId', e.target.value)}
                                error={printConfig?.cardUpiDetailsMandatory && !form.advanceUpiTxnId.trim()} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                      {form.advancePaymentMethod === 'card' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label={printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4) *' : 'Card No. (last 4)'}>
                              <TextField fullWidth value={form.advanceCardNo}
                                onChange={(e) => set('advanceCardNo', e.target.value)}
                                error={printConfig?.cardUpiDetailsMandatory && !form.advanceCardNo.trim()} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="UTR ID">
                              <TextField fullWidth value={form.advanceCardUtrId}
                                onChange={(e) => set('advanceCardUtrId', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                    </Grid>
                  </Collapse>
                </Grid>
              )}
            </Grid>
          </Box>

          {/* ── Section 4: Additional Guests ── */}
          <Accordion disableGutters elevation={0}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
              sx={{ bgcolor: '#fff', minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 0 } }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <GroupRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 12.5, color: ACCENT }}>Additional Guests</Typography>
                {form.additionalGuests.length > 0 && (
                  <Chip label={form.additionalGuests.length} size="small"
                    sx={{ fontWeight: 700, height: 22, fontSize: 11, bgcolor: ACCENT, color: '#fff' }} />
                )}
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pb: 2.5, bgcolor: 'grey.50' }}>
              <Stack spacing={1.5}>
                {form.additionalGuests.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ py: 1, textAlign: 'center' }}>No additional guests.</Typography>
                ) : form.additionalGuests.map((g, i) => (
                  <Box key={g.id} sx={{ p: 2, borderRadius: 2, bgcolor: '#fff', border: '1.5px solid', borderColor: g.isForeigner ? alpha(FG_COLOR, 0.35) : 'divider' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest {i + 2}</Typography>
                        {g.isForeigner && <Chip label="Foreigner" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(FG_COLOR, 0.1), color: FG_COLOR, border: `1px solid ${alpha(FG_COLOR, 0.3)}` }} />}
                      </Stack>
                      <IconButton size="small" color="error" onClick={() => removeGuest(g.id)} sx={{ borderRadius: 1.5 }}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Name">
                          <TextField size="small" fullWidth value={g.name} onChange={(e) => setGuest(g.id, 'name', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Type">
                          <Select size="small" fullWidth value={g.type} onChange={(e) => setGuest(g.id, 'type', e.target.value)} sx={SELECT_SX}>
                            <MenuItem value="Adult">Adult</MenuItem>
                            <MenuItem value="Child">Child</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Gender">
                          <Select size="small" fullWidth value={g.gender} onChange={(e) => setGuest(g.id, 'gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                            <MenuItem value="">—</MenuItem>
                            <MenuItem value="Male">Male</MenuItem>
                            <MenuItem value="Female">Female</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Mobile">
                          <TextField size="small" fullWidth value={g.mobile} onChange={(e) => setGuest(g.id, 'mobile', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="ID No.">
                          <TextField size="small" fullWidth value={g.idNumber} onChange={(e) => setGuest(g.id, 'idNumber', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      {/* Per-guest doc upload */}
                      <Grid size={{ xs: 12 }}>
                        <input type="file" id={`edit-guest-doc-${g.id}`} accept="image/*,application/pdf" hidden
                          onChange={(e) => { handleGuestDocUpload(g.id, e.target.files[0]); e.target.value = ''; }} />
                        {(g.documents || []).length > 0 ? (
                          <Stack direction="row" spacing={0.75} alignItems="center"
                            sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: 'fit-content' }}>
                            <AttachFileRoundedIcon sx={{ fontSize: 14, color: '#16a34a' }} />
                            <Typography sx={{ fontSize: 11, color: '#15803d', fontWeight: 600 }}>ID Document Uploaded</Typography>
                            <IconButton size="small" onClick={() => setGuest(g.id, 'documents', [])} sx={{ p: 0.2, color: '#ef4444' }}>
                              <CloseRoundedIcon sx={{ fontSize: 12 }} />
                            </IconButton>
                          </Stack>
                        ) : (
                          <Button size="small" variant="outlined"
                            disabled={uploading[`guest-${g.id}`]}
                            onClick={() => document.getElementById(`edit-guest-doc-${g.id}`)?.click()}
                            startIcon={<AttachmentIcon sx={{ fontSize: 14 }} />}
                            sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 11, fontWeight: 700, color: ACCENT, borderColor: ACCENT, py: 0.5 }}>
                            {uploading[`guest-${g.id}`] ? 'Uploading…' : 'Upload ID Doc'}
                          </Button>
                        )}
                      </Grid>
                    </Grid>
                    <Stack direction="row" alignItems="center" sx={{ mt: 1.25 }}>
                      <FormControlLabel
                        control={<Switch size="small" checked={g.isForeigner} onChange={(e) => setGuest(g.id, 'isForeigner', e.target.checked)} color="warning" />}
                        label={<Typography sx={{ fontSize: 11, fontWeight: 700, color: g.isForeigner ? FG_COLOR : 'text.secondary' }}>Is Foreigner</Typography>}
                        sx={{ ml: 0 }}
                      />
                    </Stack>
                    <Collapse in={g.isForeigner} unmountOnExit>
                      <Box sx={{ mt: 1.5, pt: 1.75, borderTop: `1px dashed ${alpha(FG_COLOR, 0.3)}`, bgcolor: alpha(FG_COLOR, 0.03), borderRadius: 1.5, px: 1.5, pb: 1.5 }}>
                        <Typography sx={{ fontSize: 10, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase', mb: 1.25 }}>Foreigner / Visa Details</Typography>
                        <Grid container spacing={1.5}>
                          {[
                            { label: 'India Arrival Date', key: 'indiaArrivalDate', type: 'date' },
                            { label: 'Nationality',        key: 'nationality',       type: 'text' },
                            { label: 'Passport No.',       key: 'passportNo',        type: 'text' },
                            { label: 'Passport Issue Date',key: 'passportIssueDate', type: 'date' },
                            { label: 'VISA No.',           key: 'visaNo',            type: 'text' },
                            { label: 'VISA Expiry',        key: 'visaExpiry',        type: 'date' },
                          ].map(({ label, key, type }) => (
                            <Grid key={key} size={{ xs: 6, sm: 4 }}>
                              <Field label={label}>
                                <TextField size="small" fullWidth type={type} value={g[key] || ''}
                                  onChange={(e) => setGuest(g.id, key, type === 'text' ? e.target.value : e.target.value)}
                                  InputLabelProps={type === 'date' ? { shrink: true } : undefined} sx={FIELD_SX} />
                              </Field>
                            </Grid>
                          ))}
                        </Grid>
                      </Box>
                    </Collapse>
                  </Box>
                ))}
                <Box>
                  <Button size="small" startIcon={<AddRoundedIcon />} onClick={addGuest}
                    variant="outlined" sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none' }}>
                    Add Guest
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>

          {/* ── Section 5: Special Request by Guest ── */}
          <Accordion disableGutters elevation={0}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
              sx={{ bgcolor: '#fff', minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 0 } }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <RoomServiceRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 12.5, color: ACCENT }}>Special Request by Guest</Typography>
                {form.specialRequests.length > 0 && (
                  <Chip label={form.specialRequests.length} size="small"
                    sx={{ fontWeight: 700, height: 22, fontSize: 11, bgcolor: ACCENT, color: '#fff' }} />
                )}
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pb: 2.5, bgcolor: 'grey.50' }}>
              <Stack spacing={1.5}>
                {form.specialRequests.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ py: 1, textAlign: 'center' }}>
                    No special requests recorded. e.g. "Send a cab for airport pickup".
                  </Typography>
                ) : form.specialRequests.map((r) => (
                  <Stack key={r.id} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-end' }}>
                    <Box sx={{ minWidth: { sm: 200 } }}>
                      <Field label="Request Type">
                        <Select fullWidth size="small" displayEmpty value={r.requestType}
                          onChange={(e) => setRequest(r.id, 'requestType', e.target.value)} sx={SELECT_SX}>
                          <MenuItem value=""><em style={{ color: '#aaa' }}>— Select —</em></MenuItem>
                          {REQUEST_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                        </Select>
                      </Field>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Field label="Details">
                        <TextField fullWidth size="small" value={r.details}
                          onChange={(e) => setRequest(r.id, 'details', e.target.value)}
                          placeholder="e.g. Airport cab pickup at 6:00 AM, flight AI202" sx={FIELD_SX} />
                      </Field>
                    </Box>
                    <IconButton size="small" color="error" onClick={() => removeRequest(r.id)}
                      sx={{ flexShrink: 0, mb: { sm: 0.25 } }}>
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ))}
                <Box>
                  <Button size="small" startIcon={<AddRoundedIcon />} onClick={addRequest}
                    variant="outlined" sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none' }}>
                    Add Request
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>

          {/* ── Section 6: Special Instructions ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Special Instructions" color={ACCENT} />
            <Field label="Applied across all hotel services, restaurant orders, and billing">
              <TextField fullWidth multiline rows={3} value={form.specialInstructions}
                onChange={(e) => set('specialInstructions', e.target.value)}
                placeholder="e.g. 10% discount on all items, Vegan meals only…"
                sx={FIELD_SX} />
            </Field>
          </Box>

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1.25} sx={{ width: '100%' }}>
          {(nights > 0 || Number(form.advanceAmount) > 0 || form.isForeigner) && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {nights > 0 && (
                <Chip size="small" variant="outlined" color="primary"
                  label={`${nights} ${nights === 1 ? 'night' : 'nights'}`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
              {Number(form.advanceAmount) > 0 && (
                <Chip size="small" variant="outlined" color="success"
                  label={`Advance ₹${Number(form.advanceAmount).toLocaleString('en-IN')}`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
              {form.isForeigner && (
                <Chip size="small" label="Foreigner"
                  sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha(FG_COLOR, 0.1), color: FG_COLOR, border: `1px solid ${alpha(FG_COLOR, 0.3)}` }} />
              )}
            </Stack>
          )}
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" alignItems="center" flexWrap="wrap">
            <Tooltip title="Room rate and category cannot be edited from here">
              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: '#94a3b8' }}>
                <LockRoundedIcon sx={{ fontSize: 14 }} />
                <Typography sx={{ fontSize: 11, fontWeight: 600 }}>Rate locked</Typography>
              </Stack>
            </Tooltip>
            <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button variant="contained" onClick={handleSave}
              disabled={saving || (form.isComplimentary && !form.complimentaryRemark.trim())
                || (Number(form.advanceAmount) > 0 && form.advancePaymentMethod === 'banktransfer'
                  && (!form.advanceBankName.trim() || !form.advanceBankUtrId.trim()))
                || (Number(form.advanceAmount) > 0 && form.advancePaymentMethod === 'card' && printConfig?.cardUpiDetailsMandatory && !form.advanceCardNo.trim())
                || (Number(form.advanceAmount) > 0 && form.advancePaymentMethod === 'upi' && printConfig?.cardUpiDetailsMandatory && !form.advanceUpiTxnId.trim())}
              startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <SaveRoundedIcon />}
              sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' }, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
