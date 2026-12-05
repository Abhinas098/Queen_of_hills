import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from '../../../store';
import { fetchRooms, fetchBookings, fetchBookedVias, markNoShowEntry, cancelReservationEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import CircularProgress from '@mui/material/CircularProgress';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import BookOnlineRoundedIcon from '@mui/icons-material/BookOnlineRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import EventBusyRoundedIcon from '@mui/icons-material/EventBusyRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import HotelRoomBookingDialog from '../transactions/HotelRoomBookingDialog';
import { openPrintWindow, writeHtmlToPrintWindow } from '../transactions/printRegistrationCard';
import { buildFilledReservationFormHtml } from '../transactions/HotelQuickReservationDialog';
import { printReservationConfirmationSlip, inclusiveNightlyRoomRate } from '../transactions/printReservationConfirmationSlip';
import AssignRoomDialog from './AssignRoomDialog';

// Export column config — shared shape for both PDF (array-of-arrays) and Excel (keyed rows) so
// the two formats can never drift apart. Deliberately excludes the on-screen checkbox/action
// columns, which aren't printable output, and adds a Status column in their place.
const EXPORT_COLUMNS = [
  { key: 'sno',         header: '#',            align: 'center', width: 6  },
  { key: 'resId',       header: 'Res. ID',      align: 'left',   width: 16 },
  { key: 'roomType',    header: 'Room Type',    align: 'left',   width: 20 },
  { key: 'roomNumber',  header: 'Room',         align: 'left',   width: 12 },
  { key: 'bookingDate', header: 'Booking Date', align: 'center', width: 13 },
  { key: 'arrival',     header: 'Arrival',      align: 'center', width: 12 },
  { key: 'departure',   header: 'Departure',    align: 'center', width: 12 },
  { key: 'time',        header: 'Time',         align: 'center', width: 9  },
  { key: 'guest',       header: 'Guest Name',   align: 'left',   width: 20 },
  { key: 'company',     header: 'Company',      align: 'left',   width: 18 },
  { key: 'type',        header: 'Type',         align: 'left',   width: 12 },
  { key: 'rooms',       header: 'Rooms',        align: 'center', width: 8  },
  { key: 'advance',     header: 'Advance (₹)',  align: 'right',  width: 14 },
  { key: 'mktSgmt',     header: 'MKT Sgmt',     align: 'center', width: 11 },
  { key: 'pax',         header: 'Pax',          align: 'center', width: 7  },
  { key: 'status',      header: 'Status',       align: 'center', width: 12 },
];

const NO_SHOW_GRADIENT = 'linear-gradient(135deg, #e65100 0%, #f57c00 100%)';

// ── Mark No Show Dialog ──────────────────────────────────────────────────────
// Captures a mandatory remark and TWO separate charges — Room Charges (retained from the guest's
// own advance) and Third Party Charges (owed to/by the booking's channel, unrelated money from an
// unrelated party) — plus lets staff record/confirm the booking's third-party source, before
// marking the reservation No Show and freeing its room. Both charges are always editable
// (2026-07-09 / 2026-07-12) — even with no advance collected, staff may still want to record a
// no-show charge to be collected separately (see brain.md).
function MarkNoShowDialog({ booking, open, onClose, onMarked }) {
  const dispatch    = useDispatch();
  const mutating    = useSelector((s) => s.hotel.mutating);
  const bookedVias  = useSelector((s) => s.hotel.bookedVias);
  const [remark, setRemark]     = useState('');
  const [charges, setCharges]   = useState('');
  const [thirdPartyCharges, setThirdPartyCharges] = useState('');
  const [bookedVia, setBookedVia] = useState('');

  // A third party's own configured no-show/cancellation charge (BookedVia.defaultCharge, set in
  // Booked Via Master) auto-fills Third Party Charges when that party has one on file — staff can
  // still edit the field afterward either way. This is separate money from Room Charges (below),
  // never combined into one figure.
  function partyChargeFor(name) {
    const match = bookedVias.find((bv) => bv.name === name);
    return match && Number(match.defaultCharge) > 0 ? Number(match.defaultCharge) : 0;
  }

  function handleBookedViaChange(name) {
    setBookedVia(name);
    setThirdPartyCharges(String(partyChargeFor(name)));
  }

  // Room Charges default to the full advance paid — staff can lower it (partial forfeiture) or
  // raise it (e.g. a night's rate exceeding the advance) before confirming. Third Party Charges
  // default to the selected party's own configured charge, if any.
  useEffect(() => {
    if (open) {
      setRemark('');
      setCharges(String(booking?.advance || 0));
      const initialParty = booking?.bookedVia || '';
      setBookedVia(initialParty);
      setThirdPartyCharges(String(partyChargeFor(initialParty)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, booking]);

  if (!booking) return null;

  const hasAdvance  = Number(booking.advance) > 0;
  const remarkValid = remark.trim().length > 0;

  async function handleConfirm() {
    if (mutating || !remarkValid) return;
    const result = await dispatch(markNoShowEntry({
      bookingId: booking.id,
      remark,
      charges: Number(charges) || 0,
      thirdPartyCharges: Number(thirdPartyCharges) || 0,
      bookedVia,
    }));
    if (markNoShowEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to mark No Show', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: `${booking.guest} marked as No Show`, severity: 'success' }));
    onMarked?.();
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs"
      PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: NO_SHOW_GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <EventBusyRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Mark No Show</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>{booking.guest}</Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', lineHeight: 1.6 }}>
            The guest did not arrive for this reservation. The held room will be released back to
            vacant. This will move the booking out of Future Booking Report and into No Show Report.
          </Typography>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              {hasAdvance
                ? `Room Charges — amount to retain from the ₹${Number(booking.advance).toLocaleString('en-IN')} advance paid`
                : 'Room Charges — no-show penalty to record (no advance was collected, so this is a separate amount owed)'}
            </Typography>
            <TextField fullWidth type="number" value={charges}
              onChange={(e) => setCharges(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
          {!hasAdvance && (
            <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: alpha('#e65100', 0.06), border: `1px solid ${alpha('#e65100', 0.2)}` }}>
              <Typography sx={{ fontSize: 12, color: '#e65100', fontWeight: 600 }}>
                No advance was collected for this reservation — any room charge entered here is
                owed separately, not retained from a payment already made.
              </Typography>
            </Box>
          )}

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Booked Via (Third Party){booking.bookedVia ? ' — already set at booking time' : ''}
            </Typography>
            <Select fullWidth displayEmpty value={bookedVia} onChange={(e) => handleBookedViaChange(e.target.value)}
              sx={{ bgcolor: '#fff', borderRadius: 2 }}>
              <MenuItem value=""><em style={{ color: '#aaa' }}>— Not recorded —</em></MenuItem>
              {bookedVias.map((bv) => (
                <MenuItem key={bv._id} value={bv.name}>
                  {bv.name}{bv.defaultCharge > 0 ? ` (₹${Number(bv.defaultCharge).toLocaleString('en-IN')} default charge)` : ''}
                </MenuItem>
              ))}
            </Select>
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Third Party Charges{bookedVia ? ` — ${bookedVia}'s own no-show/cancellation charge` : ''}
            </Typography>
            <TextField fullWidth type="number" value={thirdPartyCharges}
              onChange={(e) => setThirdPartyCharges(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
              helperText="Separate from Room Charges — owed to/by the booking channel, not the guest's advance"
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason / Remark *</Typography>
            <TextField fullWidth multiline minRows={2} required
              placeholder="e.g. Guest called, did not confirm delay…"
              value={remark} onChange={(e) => setRemark(e.target.value)}
              error={!remarkValid} helperText={!remarkValid ? 'A remark is required' : ' '}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" disabled={mutating || !remarkValid} onClick={handleConfirm}
          startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : <EventBusyRoundedIcon />}
          sx={{ borderRadius: 2, px: 3, background: NO_SHOW_GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {mutating ? 'Marking…' : 'Mark No Show'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const CANCEL_GRADIENT = 'linear-gradient(135deg, #b71c1c 0%, #c62828 100%)';

// ── Cancel Reservation Dialog ────────────────────────────────────────────────
// Cancels a pending reservation before the guest arrives (e.g. the guest called and backed out).
// Captures a mandatory remark (same convention as Mark No Show), releases any held room(s) back
// to vacant, and marks the booking cancelled — it stays visible in this report as a greyed-out
// row with a "Cancelled" chip instead of disappearing.
function CancelReservationDialog({ booking, open, onClose, onCancelled }) {
  const dispatch = useDispatch();
  const mutating = useSelector((s) => s.hotel.mutating);
  const [remark, setRemark] = useState('');

  useEffect(() => { if (open) setRemark(''); }, [open, booking]);

  if (!booking) return null;

  const remarkValid = remark.trim().length > 0;

  async function handleConfirm() {
    if (mutating || !remarkValid) return;
    const result = await dispatch(cancelReservationEntry({ bookingId: booking.id, remark }));
    if (cancelReservationEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to cancel reservation', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: `Reservation for ${booking.guest} cancelled`, severity: 'success' }));
    onCancelled?.();
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs"
      PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: CANCEL_GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <CancelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Cancel Reservation</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>{booking.guest}</Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', lineHeight: 1.6 }}>
            This reservation will be cancelled and any held room(s) released back to vacant. The
            booking will stay listed here, marked as Cancelled, for your records.
          </Typography>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason / Remark *</Typography>
            <TextField fullWidth multiline minRows={2} required
              placeholder="e.g. Guest called, cancelled the trip…"
              value={remark} onChange={(e) => setRemark(e.target.value)}
              error={!remarkValid} helperText={!remarkValid ? 'A remark is required' : ' '}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Back</Button>
        <Button variant="contained" disabled={mutating || !remarkValid} onClick={handleConfirm}
          startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : <CancelRoundedIcon />}
          sx={{ borderRadius: 2, px: 3, background: CANCEL_GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {mutating ? 'Cancelling…' : 'Cancel Reservation'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function fmt(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}

const PAGE_OPTIONS = [10, 50, 100, 200, 'ALL'];

// ── Column config ────────────────────────────────────────────────────────────
// Fixed PIXEL widths, not percentages — with horizontal scroll enabled, columns each just need
// to be wide enough for their own header text and the Action column's 5 icon buttons; the
// container scrolls for the rest (agent.md §10, same lesson learned fixing BillingRegister.jsx's
// header-clipping bug 2026-07-08 and reused in NoShowReport.jsx). Percent widths under
// tableLayout:fixed shrink with the container and silently truncate headers ("Bkg D…", "M…",
// "P…") and clip the Action icon Stack — that's the bug this replaces.
const COLS = [
  { key: 'chk',     label: '',              w: 40,  align: 'center' },
  { key: 'sno',     label: '#',             w: 34,  align: 'center' },
  { key: 'id',      label: 'Res. ID',       w: 90,  align: 'left'   },
  { key: 'rt',      label: 'Room Type',     w: 120, align: 'left'   },
  { key: 'room',    label: 'Room',          w: 64,  align: 'left'   },
  { key: 'bkg',     label: 'Bkg Date',      w: 72,  align: 'center' },
  { key: 'arr',     label: 'Arrival',       w: 68,  align: 'center' },
  { key: 'dep',     label: 'Depart.',       w: 68,  align: 'center' },
  { key: 'time',    label: 'Time',          w: 56,  align: 'center' },
  { key: 'guest',   label: 'Guest Name',    w: 130, align: 'left'   },
  { key: 'company', label: 'Company',       w: 100, align: 'left'   },
  { key: 'type',    label: 'Type',          w: 60,  align: 'left'   },
  { key: 'rooms',   label: 'Rms',           w: 42,  align: 'center' },
  { key: 'adv',     label: 'Advance',       w: 80,  align: 'right'  },
  { key: 'mkt',     label: 'MKT Sgmt',      w: 68,  align: 'center' },
  { key: 'pax',     label: 'Pax',           w: 42,  align: 'center' },
  { key: 'action',  label: 'Action',        w: 150, align: 'center' },
];
// Floor, not a fixed size — used as minWidth alongside width:'100%' on the <Table> below, so it
// stretches to fill wide containers but won't shrink narrower than this on small screens (same
// convention as NoShowReport.jsx's TABLE_WIDTH).
const TABLE_WIDTH = COLS.reduce((s, c) => s + c.w, 0);

export default function FutureBookingReport() {
  const dispatch    = useDispatch();
  const navigate    = useNavigate();
  const { printConfig } = useAuth();
  const allRooms    = useSelector((s) => s.hotel.rooms);
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const [exporting, setExporting] = useState(false);
  // Print menu (2026-08-17) — the print icon now offers a choice between the Guest Reservation
  // Form ("Registration Card Print", the print already wired here) and the new Reservation
  // Confirmation Slip, instead of always printing the same document. printMenuBookingId tracks
  // which row's menu is open so the same anchor state works for every row.
  const [printMenuAnchor, setPrintMenuAnchor] = useState(null);
  const [printMenuBookingId, setPrintMenuBookingId] = useState(null);

  useEffect(() => {
    dispatch(fetchRooms());
    // No status filter — this report shows pending reservations AND cancelled ones (greyed out,
    // for record-keeping) side by side, so filtering happens client-side below instead.
    dispatch(fetchBookings({}));
    dispatch(fetchBookedVias());
  }, [dispatch]);

  const BOOKINGS = useMemo(() => rawBookings
    .filter((b) => b.status === 'reservation' || b.status === 'cancelled')
    .map((b) => ({
    id:          b._id,
    // External reference (bulk import) → internal standard-format booking number (auto-generated
    // server-side, nextBookingNo() in hotelMasterController.js, e.g. "BK/25-26/001") → Mongo id
    // as an absolute last resort. Same priority chain as BookingRegisterReport.jsx's orderNo —
    // keep both in sync. The "Res. ID" column below must show this, not the raw Mongo id, which
    // is what `id` above is for (row identity/selection only).
    resId:       b.resId || b.bookingNo || b._id,
    // Multi-category: join all names; single-category: use the one name
    roomType:    b.categorySelections?.length > 1
      ? b.categorySelections.map((cs) => `${cs.roomCategory?.name || '?'} ×${cs.count}`).join(', ')
      : b.room?.roomCategory?.name || b.roomCategory?.name || b.categorySelections?.[0]?.roomCategory?.name || '—',
    // Room (2026-08-18, agent.md) — blank (not "—") when no room is assigned yet, since a
    // reservation with only a room CATEGORY selected genuinely has no room number to show. Joins
    // primary + linked rooms for multi-room bookings, same convention as BookingRegisterReport.jsx's
    // allRoomNumbers.
    roomNumber:  [b.room, ...(b.linkedRooms || [])].filter(Boolean).map((r) => r.roomNumber).filter(Boolean).join(', '),
    bookingDate: b.bookingDate   ? b.bookingDate.slice(0, 10)   : '',
    arrival:     b.arrivalDate   ? b.arrivalDate.slice(0, 10)   : '',
    departure:   b.departureDate ? b.departureDate.slice(0, 10) : '',
    time:        b.arrivalTime  || '',
    guest:       b.guestName    || '',
    company:     b.companyName  || '',
    type:        b.bookingType?.name || '',
    rooms:       b.roomCount    || 1,
    advance:     b.advanceAmount || 0,
    advancePaymentMethod: b.advancePaymentMethod || '',
    bookedVia:   b.bookedVia    || '',
    mktSgmt:     b.mktSegment   || '',
    pax:         b.pax          || 0,
    cancelled:   b.status === 'cancelled',
    cancelRemark: b.cancelRemark || '',
  })), [rawBookings]);

  const today        = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  const [fromDate, setFromDate]       = useState(firstOfMonth);
  const [toDate, setToDate]           = useState(today);
  const [arrivalDate, setArrivalDate] = useState('');
  const [guestSearch, setGuestSearch] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [selected, setSelected]       = useState(new Set());
  const [page, setPage]               = useState(0);
  const [rpp, setRpp]                 = useState(10);
  const [assignOpen, setAssignOpen]             = useState(false);
  const [assignBooking, setAssignBooking]       = useState(null);
  const [assignRawBooking, setAssignRawBooking] = useState(null);
  const [editOpen, setEditOpen]                 = useState(false);
  const [editBookingRaw, setEditBookingRaw]     = useState(null);
  const [noShowOpen, setNoShowOpen]             = useState(false);
  const [noShowBooking, setNoShowBooking]       = useState(null);
  const [cancelOpen, setCancelOpen]             = useState(false);
  const [cancelBooking, setCancelBooking]       = useState(null);

  const filtered = useMemo(() => BOOKINGS.filter((b) => {
    if (fromDate    && b.bookingDate < fromDate)  return false;
    if (toDate      && b.bookingDate > toDate)    return false;
    if (arrivalDate && b.arrival !== arrivalDate) return false;
    if (guestSearch && !b.guest.toLowerCase().includes(guestSearch.toLowerCase()))   return false;
    if (partySearch && !b.company.toLowerCase().includes(partySearch.toLowerCase())) return false;
    return true;
  }), [BOOKINGS, fromDate, toDate, arrivalDate, guestSearch, partySearch]);

  useMemo(() => { setPage(0); setSelected(new Set()); },
    [fromDate, toDate, arrivalDate, guestSearch, partySearch]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  // KPI sums cover only live (non-cancelled) reservations — a cancelled booking's rooms/advance
  // are no longer actually held/outstanding, even though the row itself stays visible for record-keeping.
  const activeFiltered = useMemo(() => filtered.filter((b) => !b.cancelled), [filtered]);
  const totalRooms   = activeFiltered.reduce((s, b) => s + b.rooms,   0);
  const totalAdvance = activeFiltered.reduce((s, b) => s + b.advance, 0);
  const totalPax     = activeFiltered.reduce((s, b) => s + b.pax,     0);

  const allPageSel  = pageRows.length > 0 && pageRows.every((b) => selected.has(b.id));
  const somePageSel = pageRows.some((b) => selected.has(b.id));

  function toggleAll()   { setSelected(allPageSel ? new Set() : new Set(pageRows.map((b) => b.id))); }
  function toggleOne(id) { setSelected((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }); }

  function clearFilters() {
    setFromDate(firstOfMonth); setToDate(today);
    setArrivalDate(''); setGuestSearch(''); setPartySearch('');
  }

  const filtersActive = arrivalDate || guestSearch || partySearch || fromDate !== firstOfMonth || toDate !== today;
  const exportCount   = selected.size > 0 ? selected.size : filtered.length;

  // Same source rows the on-screen "Export (N selected)"/"Export All" label already promises —
  // selected rows if any are checked, else every filtered row (not just the current page).
  function exportSourceRows() {
    return selected.size > 0 ? filtered.filter((b) => selected.has(b.id)) : filtered;
  }

  function buildExportRows() {
    return exportSourceRows().map((b, i) => ({
      sno: i + 1,
      resId: b.resId,
      roomType: b.roomType,
      roomNumber: b.roomNumber || '—',
      bookingDate: fmt(b.bookingDate),
      arrival: fmt(b.arrival),
      departure: fmt(b.departure),
      time: b.time || '—',
      guest: b.guest,
      company: b.company || '—',
      type: b.type || '—',
      rooms: b.rooms,
      advance: b.advance > 0 ? `₹${b.advance.toLocaleString('en-IN')}` : '—',
      mktSgmt: b.mktSgmt || '—',
      pax: b.pax > 0 ? b.pax : '—',
      status: b.cancelled ? 'Cancelled' : 'Reservation',
    }));
  }

  function buildExportTotals() {
    const source = exportSourceRows().filter((b) => !b.cancelled);
    return {
      sno: '', resId: '', roomType: '', roomNumber: '', bookingDate: '', arrival: '', departure: '', time: '',
      guest: '', company: '', type: 'Total',
      rooms: source.reduce((s, b) => s + b.rooms, 0),
      advance: `₹${source.reduce((s, b) => s + b.advance, 0).toLocaleString('en-IN')}`,
      mktSgmt: '',
      pax: source.reduce((s, b) => s + b.pax, 0) || '—',
      status: '',
    };
  }

  function exportSubtitle() {
    const rangeLabel = `Booking Date: ${fromDate || '—'} to ${toDate || '—'}${arrivalDate ? ` · Arrival: ${fmt(arrivalDate)}` : ''}`;
    const countLabel = selected.size > 0 ? `${selected.size} selected booking${selected.size !== 1 ? 's' : ''}` : `${filtered.length} booking${filtered.length !== 1 ? 's' : ''}`;
    return `${rangeLabel} · ${countLabel}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Future Booking Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `future-booking-report-${today}.xlsx`,
        sheetName: 'Future Bookings',
        title: 'Future Booking Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const HDR = {
    fontWeight: 700, fontSize: '0.69rem', py: 0.9, px: 0.8,
    bgcolor: '#1565c0', color: '#fff', lineHeight: 1.3,
    whiteSpace: 'normal', wordBreak: 'break-word'
  };
  const DW = { py: 0.55, px: 0.8, fontSize: '0.71rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.55, px: 0.8, fontSize: '0.71rem', verticalAlign: 'top', whiteSpace: 'nowrap' };

  return (
    <Grid container spacing={2}>
      <Grid size={12}>
        <MainCard
          border boxShadow
          title="Future Booking Report"
          secondary={
            <Stack direction="row" spacing={1} alignItems="center">
              {selected.size > 0 && (
                <Chip label={`${selected.size} selected`} size="small" color="warning" variant="outlined"
                  sx={{ fontWeight: 700 }} onDelete={() => setSelected(new Set())} />
              )}
              <Chip label={`${filtered.length} booking${filtered.length !== 1 ? 's' : ''}`}
                size="small" color="primary" variant="outlined" sx={{ fontWeight: 700 }} />
              <ReportExportMenu
                label={selected.size > 0 ? `Export (${selected.size})` : 'Export All'}
                disabled={exportCount === 0}
                exporting={exporting}
                onExportPdf={handleExportPdf}
                onExportExcel={handleExportExcel}
              />
            </Stack>
          }
        >
          <Stack spacing={2}>

            {/* ── Filters ── */}
            <Grid container spacing={1.5} alignItems="flex-end">
              {[
                { label: 'From Date',    value: fromDate,    set: setFromDate,    type: 'date' },
                { label: 'To Date',      value: toDate,      set: setToDate,      type: 'date' },
                { label: 'Arrival Date', value: arrivalDate, set: setArrivalDate, type: 'date' },
              ].map(({ label, value, set, type }) => (
                <Grid key={label} size={{ xs: 12, sm: 6, md: 2.4 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
                    <TextField fullWidth size="small" type={type} value={value}
                      onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
              ))}
              {[
                { label: 'Guest Name',      value: guestSearch, set: setGuestSearch, ph: 'Search guest…' },
                { label: 'Party / Company', value: partySearch, set: setPartySearch, ph: 'Search company…' },
              ].map(({ label, value, set, ph }) => (
                <Grid key={label} size={{ xs: 12, sm: 6, md: 2.4 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
                    <TextField fullWidth size="small" placeholder={ph} value={value}
                      onChange={(e) => set(e.target.value)}
                      InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
              ))}
            </Grid>

            {filtersActive && (
              <Box><Button size="small" onClick={clearFilters} sx={{ borderRadius: 2 }}>Clear all filters</Button></Box>
            )}

            {/* ── Table ── */}
            <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
              <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: TABLE_WIDTH }}>
                <colgroup>
                  {COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                </colgroup>

                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox"
                      sx={{ bgcolor: '#1565c0', py: 0.5, px: 0.75, width: COLS[0].w }}>
                      <Checkbox size="small" checked={allPageSel} indeterminate={somePageSel && !allPageSel}
                        onChange={toggleAll}
                        sx={{ color: 'rgba(255,255,255,0.7)', p: 0.5,
                          '&.Mui-checked': { color: '#fff' },
                          '&.MuiCheckbox-indeterminate': { color: '#fff' } }} />
                    </TableCell>
                    {COLS.slice(1).map((c) => (
                      <TableCell key={c.key} align={c.align} sx={{ ...HDR, width: c.w }}>
                        {c.label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>

                <TableBody>
                  {pageRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={17}>
                        <Box sx={{ py: 7, textAlign: 'center' }}>
                          <BookOnlineRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                          <Typography variant="h5" color="text.secondary">No bookings found</Typography>
                          <Typography variant="body2" color="text.disabled">Bookings will appear here once the booking module is connected.</Typography>
                        </Box>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {pageRows.map((b, i) => {
                        const isSel  = selected.has(b.id);
                        const isCncl = b.cancelled;
                        const tc     = isCncl ? '#c62828' : 'inherit';
                        const fw     = isCncl ? 700 : 'inherit';
                        const rowBg  = isSel
                          ? alpha('#1565c0', 0.09)
                          : isCncl
                            ? alpha('#c62828', 0.05)
                            : i % 2 === 0 ? '#fff' : alpha('#1565c0', 0.025);
                        const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;

                        return (
                          <TableRow key={b.id} onClick={() => toggleOne(b.id)}
                            sx={{ bgcolor: rowBg, cursor: 'pointer', '&:hover': { bgcolor: alpha('#1565c0', 0.07) } }}>

                            <TableCell padding="checkbox" sx={{ px: 0.5, verticalAlign: 'top', pt: 0.4 }}
                              onClick={(e) => e.stopPropagation()}>
                              <Checkbox size="small" checked={isSel} onChange={() => toggleOne(b.id)} sx={{ p: 0.5 }} />
                            </TableCell>

                            <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                            <TableCell sx={{ ...DW, color: tc, fontWeight: 700 }}>{b.resId}</TableCell>
                            <TableCell sx={{ ...DW, color: tc, fontWeight: fw }}>{b.roomType}</TableCell>
                            <TableCell sx={{ ...DW, color: tc, fontWeight: fw }}>{b.roomNumber}</TableCell>
                            <TableCell align="center" sx={{ ...DN, color: tc, fontWeight: fw }}>{fmt(b.bookingDate)}</TableCell>
                            <TableCell align="center" sx={{ ...DN, color: tc, fontWeight: fw }}>{fmt(b.arrival)}</TableCell>
                            <TableCell align="center" sx={{ ...DN, color: tc, fontWeight: fw }}>{fmt(b.departure)}</TableCell>
                            <TableCell align="center" sx={{ ...DN, color: isCncl ? '#c62828' : 'text.secondary' }}>{b.time}</TableCell>
                            <TableCell sx={{ ...DW, color: tc, fontWeight: isCncl ? 700 : 500 }}>{b.guest}</TableCell>
                            <TableCell sx={{ ...DW, color: isCncl ? '#c62828' : 'text.secondary' }}>{b.company || '—'}</TableCell>
                            <TableCell sx={{ ...DN, color: isCncl ? '#c62828' : 'text.secondary' }}>{b.type}</TableCell>
                            <TableCell align="center" sx={{ ...DN, fontWeight: 700, color: tc }}>{b.rooms}</TableCell>
                            <TableCell align="right" sx={{ ...DN, fontWeight: 600, color: b.advance > 0 ? '#2e7d32' : '#aaa' }}>
                              {b.advance > 0 ? (
                                <Tooltip title={b.advancePaymentMethod ? `Paid via ${b.advancePaymentMethod.toUpperCase()}` : ''} placement="bottom" arrow disableInteractive>
                                  <span>₹{b.advance.toLocaleString('en-IN')}</span>
                                </Tooltip>
                              ) : '—'}
                            </TableCell>
                            <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{b.mktSgmt || '—'}</TableCell>
                            <TableCell align="center" sx={{ ...DN, color: tc }}>{b.pax > 0 ? b.pax : '—'}</TableCell>

                            {/* ── Action cell ── */}
                            <TableCell align="center" sx={{ ...DN }} onClick={(e) => e.stopPropagation()}>
                              {isCncl ? (
                                <Tooltip title={b.cancelRemark || 'Cancelled'} placement="top" arrow>
                                  <Chip label="Cancelled" size="small"
                                    sx={{ bgcolor: alpha('#c62828', 0.1), color: '#c62828', fontWeight: 700, fontSize: 10, height: 22, cursor: 'default' }} />
                                </Tooltip>
                              ) : (
                                <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                                  <Tooltip title="Print reservation" placement="top" arrow>
                                    <IconButton size="small"
                                      onClick={(e) => { setPrintMenuAnchor(e.currentTarget); setPrintMenuBookingId(b.id); }}
                                      sx={{ color: '#00695c', p: 0.5, '&:hover': { bgcolor: alpha('#00695c', 0.1) } }}>
                                      <PrintRoundedIcon sx={{ fontSize: 15 }} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Edit booking" placement="top" arrow>
                                    <IconButton size="small"
                                      onClick={() => {
                                        const raw = rawBookings.find((rb) => rb._id === b.id);
                                        setEditBookingRaw(raw || null);
                                        setEditOpen(true);
                                      }}
                                      sx={{ color: '#1565c0', p: 0.5, '&:hover': { bgcolor: alpha('#1565c0', 0.1) } }}>
                                      <EditRoundedIcon sx={{ fontSize: 15 }} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Assign room" placement="top" arrow>
                                    <IconButton size="small"
                                      onClick={() => {
                                        const raw = rawBookings.find((rb) => rb._id === b.id);
                                        setAssignBooking(b);
                                        setAssignRawBooking(raw || null);
                                        setAssignOpen(true);
                                      }}
                                      sx={{ color: '#4a148c', p: 0.5, '&:hover': { bgcolor: alpha('#4a148c', 0.1) } }}>
                                      <AssignmentTurnedInRoundedIcon sx={{ fontSize: 15 }} />
                                    </IconButton>
                                  </Tooltip>
                                  {b.arrival && b.arrival <= today && (
                                    <Tooltip title="Guest has not arrived — mark this reservation No Show" placement="top" arrow>
                                      <IconButton size="small"
                                        onClick={() => { setNoShowBooking(b); setNoShowOpen(true); }}
                                        sx={{ color: '#e65100', p: 0.5, '&:hover': { bgcolor: alpha('#e65100', 0.1) } }}>
                                        <EventBusyRoundedIcon sx={{ fontSize: 16 }} />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                  <Tooltip title="Cancel reservation" placement="top" arrow>
                                    <IconButton size="small"
                                      onClick={() => { setCancelBooking(b); setCancelOpen(true); }}
                                      sx={{ color: '#c62828', p: 0.5, '&:hover': { bgcolor: alpha('#c62828', 0.1) } }}>
                                      <CancelRoundedIcon sx={{ fontSize: 15 }} />
                                    </IconButton>
                                  </Tooltip>
                                </Stack>
                              )}
                            </TableCell>

                          </TableRow>
                        );
                      })}

                      {/* Totals row */}
                      <TableRow sx={{ bgcolor: alpha('#1565c0', 0.09) }}>
                        <TableCell colSpan={12} sx={{ py: 0.9, px: 0.8 }}>
                          <Typography sx={{ fontSize: '0.73rem', fontWeight: 700 }}>
                            Total — {filtered.length} booking{filtered.length !== 1 ? 's' : ''}
                            {selected.size > 0 && (
                              <Box component="span" sx={{ fontSize: '0.68rem', fontWeight: 400, color: 'text.secondary', ml: 1 }}>
                                ({selected.size} selected)
                              </Box>
                            )}
                          </Typography>
                        </TableCell>
                        <TableCell align="center" sx={{ py: 0.9, px: 0.8 }}>
                          <Typography sx={{ fontSize: '0.73rem', fontWeight: 700 }}>{totalRooms}</Typography>
                        </TableCell>
                        <TableCell align="right" sx={{ py: 0.9, px: 0.8 }}>
                          <Typography sx={{ fontSize: '0.73rem', fontWeight: 700, color: 'success.dark', whiteSpace: 'nowrap' }}>
                            ₹{totalAdvance.toLocaleString('en-IN')}
                          </Typography>
                        </TableCell>
                        <TableCell />
                        <TableCell align="center" sx={{ py: 0.9, px: 0.8 }}>
                          <Typography sx={{ fontSize: '0.73rem', fontWeight: 700 }}>{totalPax > 0 ? totalPax : '—'}</Typography>
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {/* ── Pagination ── */}
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Rows per page:</Typography>
                {PAGE_OPTIONS.map((opt) => {
                  const val    = opt === 'ALL' ? -1 : opt;
                  const active = rpp === val;
                  return (
                    <Button key={opt} size="small" variant={active ? 'contained' : 'outlined'}
                      onClick={() => { setRpp(val); setPage(0); }}
                      sx={{
                        minWidth: 44, borderRadius: 2, py: 0.3, px: 1.2, fontSize: '0.72rem', fontWeight: 700,
                        ...(active
                          ? { background: 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)' }
                          : { borderColor: 'divider', color: 'text.secondary' })
                      }}>
                      {opt}
                    </Button>
                  );
                })}
              </Stack>

              {rpp !== -1 && totalPages > 1 && (
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <Button size="small" variant="outlined" disabled={page === 0}
                    onClick={() => setPage(0)}
                    sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>
                    «
                  </Button>
                  <Button size="small" variant="outlined" disabled={page === 0}
                    onClick={() => setPage((p) => p - 1)}
                    sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>
                    ‹
                  </Button>

                  {Array.from({ length: totalPages }, (_, idx) => idx)
                    .filter((idx) => idx === 0 || idx === totalPages - 1 || Math.abs(idx - page) <= 1)
                    .reduce((acc, idx, i, arr) => {
                      if (i > 0 && idx - arr[i - 1] > 1) acc.push('…');
                      acc.push(idx);
                      return acc;
                    }, [])
                    .map((item, i) =>
                      item === '…' ? (
                        <Typography key={`ellipsis-${i}`} sx={{ fontSize: '0.72rem', color: 'text.disabled', px: 0.5 }}>…</Typography>
                      ) : (
                        <Button key={item} size="small"
                          variant={item === page ? 'contained' : 'outlined'}
                          onClick={() => setPage(item)}
                          sx={{
                            minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', fontWeight: 700,
                            ...(item === page
                              ? { background: 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)' }
                              : { borderColor: 'divider', color: 'text.secondary' })
                          }}>
                          {item + 1}
                        </Button>
                      )
                    )
                  }

                  <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                    onClick={() => setPage((p) => p + 1)}
                    sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>
                    ›
                  </Button>
                  <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                    onClick={() => setPage(totalPages - 1)}
                    sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>
                    »
                  </Button>

                  <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                    {page * rpp + 1}–{Math.min((page + 1) * rpp, filtered.length)} of {filtered.length}
                  </Typography>
                </Stack>
              )}

              {rpp === -1 && (
                <Typography variant="caption" color="text.secondary">
                  Showing all {filtered.length} records
                </Typography>
              )}
            </Stack>

          </Stack>
        </MainCard>
      </Grid>

      {/* ── Print menu — Registration Card Print (existing Guest Reservation Form print) vs the
          new Reservation Confirmation Slip (2026-08-17) ── */}
      <Menu
        anchorEl={printMenuAnchor}
        open={Boolean(printMenuAnchor)}
        onClose={() => { setPrintMenuAnchor(null); setPrintMenuBookingId(null); }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={() => {
          const bookingId = printMenuBookingId;
          setPrintMenuAnchor(null); setPrintMenuBookingId(null);
          const raw = rawBookings.find((rb) => rb._id === bookingId);
          if (!raw) {
            dispatch(openSnackbar({ open: true, message: 'Could not find this booking to print', severity: 'error' }));
            return;
          }
          // Same filled Guest Reservation Form the Quick Reservation dialog prints
          // after Save (2026-07-31, brain.md §15.19c) — raw is the server's
          // already-populated booking (room/bedType/foodPlan/bookingType), just
          // remapped to the plain *Name string fields the template reads.
          const nights = raw.arrivalDate && raw.departureDate
            ? Math.max(1, Math.round((new Date(raw.departureDate) - new Date(raw.arrivalDate)) / 86400000))
            : 0;
          const html = buildFilledReservationFormHtml({
            ...raw,
            mode: 'reservation',
            nights,
            bedTypeName:     raw.bedType?.name || '',
            foodPlanName:    raw.foodPlan ? `${raw.foodPlan.code} — ${raw.foodPlan.name}` : '',
            bookingTypeName: raw.bookingType?.name || '',
          }, printConfig);
          const printed = writeHtmlToPrintWindow(openPrintWindow(), html);
          if (!printed) {
            dispatch(openSnackbar({ open: true, message: 'The print preview could not be opened — please try again', severity: 'warning' }));
          }
        }}>
          <ListItemIcon><BadgeRoundedIcon fontSize="small" sx={{ color: '#00695c' }} /></ListItemIcon>
          <ListItemText>Registration Card Print</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => {
          const bookingId = printMenuBookingId;
          setPrintMenuAnchor(null); setPrintMenuBookingId(null);
          const raw = rawBookings.find((rb) => rb._id === bookingId);
          if (!raw) {
            dispatch(openSnackbar({ open: true, message: 'Could not find this booking to print', severity: 'error' }));
            return;
          }
          // Room Rate shown on the slip is GST-INCLUSIVE — raw.ratePeriods[].roomRate is always the
          // exclusive base (HotelBooking.js schema comment); inclusiveNightlyRoomRate converts it.
          const printed = printReservationConfirmationSlip({
            guestName:       raw.guestName,
            companyName:     raw.companyName,
            confirmationNo:  raw.bookingNo || raw.resId || '',
            bookingRefNo:    raw.bookingNo ? (raw.resId || '') : '',
            arrivalDate:     raw.arrivalDate,
            arrivalTime:     raw.arrivalTime,
            departureDate:   raw.departureDate,
            departureTime:   raw.departureTime,
            roomTypeName:    raw.room?.roomCategory?.name || '',
            mealPlanName:    raw.foodPlan?.name || '',
            roomRate:        inclusiveNightlyRoomRate(raw.ratePeriods, raw.room?._id),
            nights:          raw.nights,
            ratePeriods:     raw.ratePeriods,
            roomId:          raw.room?._id,
            noOfRooms:       raw.roomCount,
            totalPax:        raw.pax,
            bookingDate:     raw.bookingDate,
            advanceAmount:   Number(raw.advanceAmount) || 0,
            mktSegment:      raw.mktSegment,
            paymentMode:     raw.advancePaymentMethod ? raw.advancePaymentMethod.toUpperCase() : '',
            billingInstructions: raw.billingInstructions,
            specialInstructions: raw.specialInstructions,
          }, printConfig);
          if (!printed) {
            dispatch(openSnackbar({ open: true, message: 'The print preview could not be opened — please try again', severity: 'warning' }));
          }
        }}>
          <ListItemIcon><ReceiptLongRoundedIcon fontSize="small" sx={{ color: '#1565c0' }} /></ListItemIcon>
          <ListItemText>Reservation Confirmation Slip</ListItemText>
        </MenuItem>
      </Menu>

      {/* ── Assign Room Dialog ── */}
      <AssignRoomDialog
        open={assignOpen}
        booking={assignBooking}
        rawBooking={assignRawBooking}
        allRooms={allRooms}
        onClose={() => setAssignOpen(false)}
        onCheckedIn={() => {
          setAssignOpen(false);
          dispatch(fetchRooms());
          dispatch(fetchBookings({}));
        }}
      />

      {/* ── Edit Booking Dialog ── */}
      <HotelRoomBookingDialog
        open={editOpen}
        booking={editBookingRaw}
        room={editBookingRaw?.room || null}
        onClose={() => setEditOpen(false)}
        onSave={() => {
          setEditOpen(false);
          dispatch(fetchBookings({}));
        }}
      />

      {/* ── Mark No Show Dialog ── */}
      <MarkNoShowDialog
        open={noShowOpen}
        booking={noShowBooking}
        onClose={() => setNoShowOpen(false)}
        onMarked={() => {
          setNoShowOpen(false);
          dispatch(fetchRooms());
          dispatch(fetchBookings({ status: 'reservation' }));
          navigate('/hotel/report/no-show');
        }}
      />

      {/* ── Cancel Reservation Dialog ── */}
      <CancelReservationDialog
        open={cancelOpen}
        booking={cancelBooking}
        onClose={() => setCancelOpen(false)}
        onCancelled={() => {
          setCancelOpen(false);
          setSelected(new Set());
        }}
      />
    </Grid>
  );
}
