import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import {
  fetchRooms, updateRoomStatusEntry, fetchCurrentBooking, clearCurrentBooking,
  fetchInventoryItems, fetchInventoryStock, recordInventoryCheckoutUsageEntry, fetchBookingInventoryUsageEntry,
  fetchBookings, markHotelBillPrintedEntry, clearHotelBillPrintedEntry,
} from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole } from '../../../utils/accessControl';
import { categoryColor } from '../inventoryCategoryColor';

import HotelRoomBookingDialog from './HotelRoomBookingDialog';
import HotelBillingDialog from './HotelBillingDialog';
import HotelEditBookingDialog from './HotelEditBookingDialog';
import HotelAddRoomDialog from './HotelAddRoomDialog';
import HotelCancelRoomDialog from './HotelCancelRoomDialog';
import HotelChangeGuestDialog from './HotelChangeGuestDialog';
import HotelDocumentDialog from './HotelDocumentDialog';
import HotelPrintReceiptDialog from './HotelPrintReceiptDialog';
import HotelTransferRoomDialog from './HotelTransferRoomDialog';
import HotelOtherServicesDialog from './HotelOtherServicesDialog';
import HotelQuickReservationDialog from './HotelQuickReservationDialog';
import HotelWalkInServicesDialog from './HotelWalkInServicesDialog';
import HotelGuestAccountDialog from './HotelGuestAccountDialog';
import HotelSplitDialog from './HotelSplitDialog';
import HotelMergeBillDialog from './HotelMergeBillDialog';
import HotelEarlyCheckoutDialog from './HotelEarlyCheckoutDialog';
// PNR / Res. ID search (2026-09-28, agent.md) — reuses the SAME Assign Room dialog
// FutureBookingReport.jsx/NoShowReport.jsx/ForecastReport.jsx already use for check-in, instead
// of building a second one (agent.md §3 — use established patterns).
import AssignRoomDialog from '../reports/AssignRoomDialog';

import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import AddHomeWorkRoundedIcon from '@mui/icons-material/AddHomeWorkRounded';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import BedRoundedIcon from '@mui/icons-material/BedRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import BuildRoundedIcon from '@mui/icons-material/BuildRounded';
import CallMergeRoundedIcon from '@mui/icons-material/CallMergeRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CleaningServicesRoundedIcon from '@mui/icons-material/CleaningServicesRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import DateRangeRoundedIcon from '@mui/icons-material/DateRangeRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import MiscellaneousServicesRoundedIcon from '@mui/icons-material/MiscellaneousServicesRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import PersonPinCircleRoundedIcon from '@mui/icons-material/PersonPinCircleRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';

// ─── Room statuses ────────────────────────────────────────────────────────────
const STATUS = {
  vacant:      { code: 'VC',   label: 'Vacant Clean',  color: '#2e7d32', Icon: MeetingRoomRoundedIcon },
  // Was #2e7d32 — identical to Vacant Clean above, making the two indistinguishable on the room
  // grid and in the legend. Blue reads as "upcoming/scheduled" and doesn't collide with any other
  // status swatch (2026-09-01).
  reserved:    { code: 'FBK',  label: 'Future Booking', color: '#1565c0', Icon: EventAvailableRoundedIcon },
  occupied:    { code: 'OC',   label: 'Occupied',      color: '#c62828', Icon: HotelRoundedIcon },
  // Not a real HotelRoom.status value — a display-only override for an Occupied room whose Final
  // Bill has been printed (room.billPrinted, see HotelBillingDialog + brain.md §27). Yellow
  // (2026-07-29, was indigo #3730a3) so a printed-but-unsettled bill stands out at a glance —
  // `status` itself stays "occupied" so every other status==='occupied' check is unaffected.
  billPrinted: { code: 'BP',   label: 'Bill Printed',  color: '#f9a825', Icon: ReceiptLongRoundedIcon },
  // Split Bill in progress (2026-08-13, agent.md) — same display-only-override convention as
  // billPrinted above, mirrors Restaurant's "Split Bill" StatusChip. Backed by the denormalized
  // HotelRoom.splitBillPending flag (see that field's comment for why a separate flag was needed
  // here, unlike Restaurant where the table document itself already carries splitBillSession).
  // Takes priority over billPrinted in getStatusKey() below, since a pending split is the more
  // actionable state to surface. Was #c2410c (a dark red-orange) — too close to Occupied's #c62828
  // red on a small room tile, reported as visually indistinguishable at a glance (2026-08-14);
  // switched to a clear yellow, distinct from both Occupied's red and Bill Printed's amber above.
  splitPending: { code: 'SPL', label: 'Split Bill',    color: '#3730a3', Icon: CallSplitRoundedIcon },
  dirty:       { code: 'VD',   label: 'Vacant Dirty',  color: '#6a1b9a', Icon: CleaningServicesRoundedIcon },
  // Was #e65100 — sat in the same warm orange/amber family as Bill Printed (#f9a825) and Split
  // Bill (#eab308), hard to tell apart at a glance on a small room tile. Magenta is unused
  // elsewhere in this palette, incl. CompanyInHouseReport.jsx's teal Adults/Children KPI tile
  // (2026-09-01). CompanyInHouseReport.jsx's DUE_OUT_COLOR mirrors this — kept in sync below.
  checkout:    { code: 'DC',   label: 'Due Checkout',  color: '#ad1457', Icon: LogoutRoundedIcon },
  // Split into two DISPLAY colors by `maintenanceCategory` (2026-07-12) — category "Maintenance"
  // (literal repair work) reads blue-grey; every other block reason (Renovation/VIP Hold/
  // Inspection/Security/Other) reads brown "Blocked", so the two are distinguishable at a glance
  // on the room grid. Both still share the same underlying DB status ("maintenance") and the same
  // "OOO" room code — unchanged since 2026-07-06, renaming would mean migrating every room
  // document and every booking-path status check in the app. See getStatusKey() below, which is
  // what actually derives which of these two entries a room maps to.
  maintenance: { code: 'OOO',  label: 'Maintenance', color: '#546e7a', Icon: BuildRoundedIcon },
  blocked:     { code: 'BLK',  label: 'Blocked',     color: '#8d6e63', Icon: BlockRoundedIcon },
};

// A room's DB `status` stays "maintenance" for every block reason — this derives the two-way
// display split ("maintenance" vs "blocked") used for tile color, status counts, and the status
// filter, without ever touching the DB status value itself. See STATUS.maintenance/STATUS.blocked.
function getStatusKey(room) {
  if (!room) return 'vacant';
  if (room.status === 'occupied' && room.splitBillPending) return 'splitPending';
  if (room.status === 'occupied' && room.billPrinted) return 'billPrinted';
  if (room.status !== 'maintenance') return room.status;
  return room.maintenanceCategory && room.maintenanceCategory !== 'Maintenance' ? 'blocked' : 'maintenance';
}

const FLOOR_ORDER = ['Ground', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor', '6th Floor', '7th Floor', 'Penthouse'];

const CAT_ABBR = { Standard: 'STD', Deluxe: 'DLX', Suite: 'STE', Cottage: 'COT', Special: 'SPL' };
function getCatAbbr(type) {
  if (!type) return '';
  if (CAT_ABBR[type]) return CAT_ABBR[type];
  const parts = String(type).trim().split(/\s+/);
  return parts.length > 1
    ? parts.map((w) => w[0]?.toUpperCase() || '').join('').slice(0, 3)
    : String(type).slice(0, 3).toUpperCase();
}

// ─── Guest List view — colors match CompanyInHouseReport.jsx's in-house/due-out convention.
// DUE_OUT_COLOR mirrors STATUS.checkout's teal above (2026-09-01) — kept in sync manually, no
// shared constants module exists between hotel components in this codebase ───
const IN_HOUSE_COLOR = '#2e7d32';
const DUE_OUT_COLOR  = '#ad1457';

function fmtGuestDate(dateStr) {
  if (!dateStr) return '—';
  const s = String(dateStr).slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

// TODO: GET /api/v1/hotel/bookings/today-checkouts
const TODAY_CHECKOUTS = [];
// TODO: GET /api/v1/hotel/bookings/today-arrivals
const TODAY_ARRIVALS = [];

// ─── Room tile ────────────────────────────────────────────────────────────────
// Block Room can only be toggled ON from a room with no guest and nothing pending (vacant/
// dirty) — occupied/reserved rooms have a guest or upcoming booking, and "due checkout" may
// still be physically occupied, so those don't get the toggle.
const MAINTENANCE_TOGGLE_STATUSES = ['vacant', 'dirty'];

// Mirrors MAINTENANCE_CATEGORIES in hotelMasterController.js — keep in sync.
const BLOCK_CATEGORIES = ['Maintenance', 'Renovation', 'VIP Hold', 'Inspection', 'Security', 'Other'];

function RoomTile({ room, selected, onRoomClick, onToggleMaintenance }) {
  const cfg     = STATUS[getStatusKey(room)] || STATUS.vacant;
  const isWide  = isNaN(Number(room.roomNumber));
  const catAbbr = getCatAbbr(room.roomCategory?.name);
  const canToggleMaintenance = MAINTENANCE_TOGGLE_STATUSES.includes(room.status);

  return (
    <Tooltip arrow placement="top"
      title={
        <Box sx={{ p: 0.25 }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>Room {room.roomNumber}</Typography>
          <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.78)' }}>
            {room.floor?.floorName || '—'} · {room.roomCategory?.name || '—'}
          </Typography>
          <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.78)' }}>{cfg.label} ({cfg.code})</Typography>
          {canToggleMaintenance && (
            <Typography sx={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', mt: 0.3 }}>Click wrench to block this room</Typography>
          )}
        </Box>
      }
    >
      <Box sx={{ position: 'relative', flexShrink: 0 }}>
        <Box
          onClick={() => onRoomClick(room)}
          sx={{
            width: isWide ? 92 : 64, height: 60,
            borderRadius: 1.5,
            bgcolor: cfg.color,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', flexShrink: 0,
            outline: selected ? '2.5px solid #fff' : 'none',
            outlineOffset: selected ? '-3px' : '0px',
            boxShadow: selected ? `0 0 0 3px ${alpha(cfg.color, 0.5)}, 0 4px 14px ${alpha(cfg.color, 0.5)}` : 'none',
            transition: 'transform 0.12s ease, box-shadow 0.12s ease',
            '&:hover': { transform: 'scale(1.15)', zIndex: 10, boxShadow: `0 8px 22px ${alpha(cfg.color, 0.6)}` },
          }}
        >
          <Typography sx={{ fontSize: isWide ? 8.5 : 12, fontWeight: 800, color: '#fff', lineHeight: 1, textAlign: 'center', px: 0.4, letterSpacing: isWide ? -0.4 : 0 }}>
            {room.roomNumber}
          </Typography>
          <Typography sx={{ fontSize: 7.5, fontWeight: 700, color: 'rgba(255,255,255,0.68)', lineHeight: 1, mt: 0.45, letterSpacing: 0.6 }}>
            {catAbbr}
          </Typography>
          <Typography sx={{ fontSize: 7.5, color: 'rgba(255,255,255,0.78)', mt: 0.3, letterSpacing: 0.5 }}>
            {cfg.code}
          </Typography>
        </Box>
        {canToggleMaintenance && (
          <Box
            onClick={(e) => { e.stopPropagation(); onToggleMaintenance(room); }}
            sx={{
              position: 'absolute', top: -5, right: -5, width: 18, height: 18, borderRadius: '50%',
              bgcolor: '#546e7a', display: 'grid', placeItems: 'center', cursor: 'pointer',
              border: '1.5px solid #fff', boxShadow: '0 1px 4px rgba(0,0,0,0.35)', zIndex: 11,
              '&:hover': { bgcolor: '#455a64' },
            }}
          >
            <BuildRoundedIcon sx={{ fontSize: 10, color: '#fff' }} />
          </Box>
        )}
      </Box>
    </Tooltip>
  );
}

// ─── Floor / Category section ─────────────────────────────────────────────────
function RoomSection({ title, rooms, selectedId, onRoomClick, onToggleMaintenance }) {
  return (
    <Box>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 0.875 }}>
        <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: 'text.secondary', letterSpacing: 1, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
          {title}
        </Typography>
        <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
        <Typography sx={{ fontSize: 10, color: 'text.disabled', whiteSpace: 'nowrap' }}>{rooms.length} rooms</Typography>
      </Stack>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {rooms.map((room) => (
          <RoomTile key={room._id} room={room} selected={room._id === selectedId} onRoomClick={onRoomClick} onToggleMaintenance={onToggleMaintenance} />
        ))}
      </Box>
    </Box>
  );
}

// ─── Guest List view — flat list of every currently checked-in guest, with in-house status ───
function GuestListTable({ rows, loading }) {
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 1.2,
    bgcolor: '#1565c0', color: '#fff !important', lineHeight: 1.25,
  };
  const DC = { py: 0.75, px: 1.2, fontSize: '0.78rem', verticalAlign: 'top' };

  return (
    <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
      <Table size="small" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell sx={HDR}>Room No.</TableCell>
            <TableCell sx={HDR}>Guest Name</TableCell>
            <TableCell sx={HDR} align="center">Arrival</TableCell>
            <TableCell sx={HDR} align="center">Departure</TableCell>
            <TableCell sx={HDR} align="center">Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5}>
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <HotelRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                  <Typography variant="h5" color="text.secondary">
                    {loading ? 'Loading in-house guests…' : 'No guests currently in-house'}
                  </Typography>
                </Box>
              </TableCell>
            </TableRow>
          ) : rows.map((r, i) => (
            <TableRow key={r.id} sx={{ bgcolor: r.isDueOut ? alpha(DUE_OUT_COLOR, 0.05) : i % 2 === 0 ? '#fff' : 'grey.50' }}>
              <TableCell sx={{ ...DC, fontWeight: 700 }}>{r.roomNumbers}</TableCell>
              <TableCell sx={{ ...DC, fontWeight: 600 }}>{r.guest}</TableCell>
              <TableCell align="center" sx={DC}>{fmtGuestDate(r.arrival)}</TableCell>
              <TableCell align="center" sx={{ ...DC, fontWeight: r.isDueOut ? 700 : 'inherit', color: r.isDueOut ? DUE_OUT_COLOR : 'inherit' }}>
                {fmtGuestDate(r.departure)}
              </TableCell>
              <TableCell align="center" sx={DC}>
                <Chip
                  size="small"
                  label={r.isDueOut ? 'Due Out Today' : 'In House'}
                  sx={{
                    fontWeight: 700, fontSize: 10, height: 22,
                    bgcolor: alpha(r.isDueOut ? DUE_OUT_COLOR : IN_HOUSE_COLOR, 0.1),
                    color: r.isDueOut ? DUE_OUT_COLOR : IN_HOUSE_COLOR,
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

// ─── Today's Arrivals view — reservations & already-arrived guests whose arrival is today ───
const EXPECTED_COLOR = '#1565c0';

function TodayArrivalsTable({ rows, loading }) {
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 1.2,
    bgcolor: '#1565c0', color: '#fff !important', lineHeight: 1.25,
  };
  const DC = { py: 0.75, px: 1.2, fontSize: '0.78rem', verticalAlign: 'top' };

  return (
    <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
      <Table size="small" sx={{ minWidth: 680 }}>
        <TableHead>
          <TableRow>
            <TableCell sx={HDR}>Res. ID</TableCell>
            <TableCell sx={HDR}>Guest Name</TableCell>
            <TableCell sx={HDR}>Room Type</TableCell>
            <TableCell sx={HDR} align="center">Rooms</TableCell>
            <TableCell sx={HDR} align="center">Arrival Time</TableCell>
            <TableCell sx={HDR} align="right">Advance</TableCell>
            <TableCell sx={HDR} align="center">Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7}>
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <EventAvailableRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                  <Typography variant="h5" color="text.secondary">
                    {loading ? 'Loading today’s arrivals…' : 'No arrivals scheduled for today'}
                  </Typography>
                </Box>
              </TableCell>
            </TableRow>
          ) : rows.map((r, i) => (
            <TableRow key={r.id} sx={{ bgcolor: i % 2 === 0 ? '#fff' : 'grey.50' }}>
              <TableCell sx={{ ...DC, fontWeight: 700 }}>{r.resId}</TableCell>
              <TableCell sx={{ ...DC, fontWeight: 600 }}>{r.guest}</TableCell>
              <TableCell sx={DC}>{r.roomType}</TableCell>
              <TableCell align="center" sx={DC}>{r.rooms}</TableCell>
              <TableCell align="center" sx={DC}>{r.arrivalTime || '—'}</TableCell>
              <TableCell align="right" sx={{ ...DC, fontWeight: 600, color: r.advance > 0 ? IN_HOUSE_COLOR : 'text.disabled' }}>
                {r.advance > 0 ? (
                  <Tooltip title={r.advancePaymentMethod ? `Paid via ${r.advancePaymentMethod.toUpperCase()}` : ''} placement="bottom" arrow disableInteractive>
                    <span>₹{r.advance.toLocaleString('en-IN')}</span>
                  </Tooltip>
                ) : '—'}
              </TableCell>
              <TableCell align="center" sx={DC}>
                <Chip
                  size="small"
                  label={r.arrived ? 'Arrived' : 'Expected'}
                  sx={{
                    fontWeight: 700, fontSize: 10, height: 22,
                    bgcolor: alpha(r.arrived ? IN_HOUSE_COLOR : EXPECTED_COLOR, 0.1),
                    color: r.arrived ? IN_HOUSE_COLOR : EXPECTED_COLOR,
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

// ─── Today's Departures view — checked-in guests due out today, plus already-checked-out today ───
const CHECKED_OUT_COLOR = '#546e7a';

function TodayDeparturesTable({ rows, loading }) {
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 1.2,
    bgcolor: '#1565c0', color: '#fff !important', lineHeight: 1.25,
  };
  const DC = { py: 0.75, px: 1.2, fontSize: '0.78rem', verticalAlign: 'top' };

  return (
    <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
      <Table size="small" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell sx={HDR}>Room No.</TableCell>
            <TableCell sx={HDR}>Guest Name</TableCell>
            <TableCell sx={HDR} align="center">Arrival</TableCell>
            <TableCell sx={HDR} align="center">Departure</TableCell>
            <TableCell sx={HDR} align="center">Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5}>
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <LogoutRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                  <Typography variant="h5" color="text.secondary">
                    {loading ? 'Loading today’s departures…' : 'No departures scheduled for today'}
                  </Typography>
                </Box>
              </TableCell>
            </TableRow>
          ) : rows.map((r, i) => (
            <TableRow key={r.id} sx={{ bgcolor: r.checkedOut ? 'transparent' : alpha(DUE_OUT_COLOR, 0.05) }}>
              <TableCell sx={{ ...DC, fontWeight: 700 }}>{r.roomNumbers}</TableCell>
              <TableCell sx={{ ...DC, fontWeight: 600 }}>{r.guest}</TableCell>
              <TableCell align="center" sx={DC}>{fmtGuestDate(r.arrival)}</TableCell>
              <TableCell align="center" sx={DC}>{fmtGuestDate(r.departure)}</TableCell>
              <TableCell align="center" sx={DC}>
                <Chip
                  size="small"
                  label={r.checkedOut ? 'Checked Out' : 'Due Out'}
                  sx={{
                    fontWeight: 700, fontSize: 10, height: 22,
                    bgcolor: alpha(r.checkedOut ? CHECKED_OUT_COLOR : DUE_OUT_COLOR, 0.1),
                    color: r.checkedOut ? CHECKED_OUT_COLOR : DUE_OUT_COLOR,
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

// ─── PNR / Res. ID Search view (2026-09-28, agent.md) — find a booking by its reservation
// reference (WBTDCL calls this a "PNR"; this app already stores the same concept as resId,
// falling back to bookingNo, agent.md §8) and jump straight to assigning/re-assigning it a room,
// without going through Future Booking Report first. ────────────────────────────────────────
const PNR_STATUS_COLOR = {
  reservation: EXPECTED_COLOR, checkedIn: IN_HOUSE_COLOR, checkedOut: CHECKED_OUT_COLOR, noShow: '#c62828',
};
const PNR_STATUS_LABEL = {
  reservation: 'Reservation', checkedIn: 'Checked In', checkedOut: 'Checked Out', noShow: 'No Show',
};

function PnrSearchPanel({ query, onQueryChange, results, loading, onAssignRoom }) {
  return (
    <Box>
      <TextField
        fullWidth
        autoFocus
        placeholder="Enter PNR / Reservation ID (e.g. BK/26-27/001)…"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        InputProps={{
          startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ color: 'text.disabled' }} /></InputAdornment>,
        }}
        sx={{ mb: 2, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
      />

      {!query.trim() ? (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <PersonPinCircleRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
          <Typography variant="h5" color="text.secondary">Type a PNR / Reservation ID to search</Typography>
        </Box>
      ) : results.length === 0 ? (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <SearchRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
          <Typography variant="h5" color="text.secondary">
            {loading ? 'Searching…' : `No booking found for "${query}"`}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1.25}>
          {results.map((b) => {
            const pnr = b.resId || b.bookingNo || '—';
            // A real hex color, not the 'text.disabled' theme token — alpha() needs an actual
            // CSS color value, not an MUI sx color path (crashed here on any booking whose status
            // isn't one of the four mapped above, e.g. mid-typing a query that matched something
            // unexpected).
            const statusColor = PNR_STATUS_COLOR[b.status] || '#9e9e9e';
            const canAssign = b.status === 'reservation' || b.status === 'noShow';
            const roomType = b.room?.roomCategory?.name
              || (b.categorySelections || []).map((c) => c.roomCategory?.name).filter(Boolean).join(', ')
              || '—';
            return (
              <Box key={b._id || b.id}
                sx={{ p: 1.75, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                <Box sx={{ minWidth: 140 }}>
                  <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', letterSpacing: 0.4 }}>PNR</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 800 }}>{pnr}</Typography>
                </Box>
                <Box sx={{ minWidth: 140 }}>
                  <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', letterSpacing: 0.4 }}>GUEST</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{b.guestName || '—'}</Typography>
                </Box>
                <Box sx={{ minWidth: 140 }}>
                  <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', letterSpacing: 0.4 }}>ROOM TYPE</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{roomType}</Typography>
                </Box>
                <Box sx={{ minWidth: 160 }}>
                  <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.secondary', letterSpacing: 0.4 }}>ARRIVAL → DEPARTURE</Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{fmtGuestDate(b.arrivalDate)} → {fmtGuestDate(b.departureDate)}</Typography>
                </Box>
                <Chip size="small" label={PNR_STATUS_LABEL[b.status] || b.status}
                  sx={{ fontWeight: 700, fontSize: 10, height: 22, bgcolor: alpha(statusColor, 0.1), color: statusColor }} />
                <Box sx={{ flex: 1 }} />
                {canAssign && (
                  <Tooltip title="Assign / Check In Room" placement="top" arrow>
                    <IconButton size="small" onClick={() => onAssignRoom(b)}
                      sx={{ color: '#4a148c', bgcolor: alpha('#4a148c', 0.08), '&:hover': { bgcolor: alpha('#4a148c', 0.16) } }}>
                      <AssignmentTurnedInRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}

// ─── Info panel helpers ───────────────────────────────────────────────────────
function InfoRow({ label, value, bold, valueColor }) {
  return (
    <Stack direction="row" sx={{ borderBottom: '1px solid', borderColor: 'divider', minHeight: 30 }}>
      <Box sx={{ width: '44%', px: 1.5, py: 0.7, bgcolor: 'grey.50', borderRight: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
        <Typography sx={{ fontSize: 11, fontWeight: 600, color: 'text.secondary' }}>{label}</Typography>
      </Box>
      <Box sx={{ flex: 1, px: 1.5, py: 0.7 }}>
        <Typography sx={{ fontSize: 11.5, fontWeight: bold ? 700 : 500, color: valueColor || 'text.primary' }}>
          {value ?? '—'}
        </Typography>
      </Box>
    </Stack>
  );
}

function PanelHeader({ label, icon: Icon, color = '#1565c0', onClose }) {
  const grad = `linear-gradient(135deg, ${color} 0%, ${alpha(color, 0.78)} 100%)`;
  return (
    <Box sx={{ background: grad, px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
      {Icon && <Icon sx={{ fontSize: 15, color: '#fff', flexShrink: 0 }} />}
      <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#fff', letterSpacing: 0.4, flex: 1 }}>{label}</Typography>
      {onClose && (
        <Box component="span" onClick={onClose}
          sx={{ display: 'grid', placeItems: 'center', width: 22, height: 22, borderRadius: 1, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.15)', '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' } }}>
          <CloseRoundedIcon sx={{ fontSize: 14, color: '#fff' }} />
        </Box>
      )}
    </Box>
  );
}

function MiniTable({ headers, rows, widths }) {
  return (
    <Box>
      <Stack direction="row" sx={{ bgcolor: alpha('#1565c0', 0.06), borderBottom: '1px solid', borderColor: 'divider' }}>
        {headers.map((h, i) => (
          <Box key={h} sx={{ flex: widths[i] === 1 ? 1 : 'none', width: widths[i] !== 1 ? widths[i] : undefined, px: 1, py: 0.6, borderRight: i < headers.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: '#1565c0' }}>{h}</Typography>
          </Box>
        ))}
      </Stack>
      {rows.length === 0 ? (
        <Box sx={{ py: 1.5, textAlign: 'center' }}>
          <Typography variant="caption" color="text.disabled">No records</Typography>
        </Box>
      ) : rows.map((cells, ri) => (
        <Stack key={ri} direction="row" sx={{ bgcolor: ri % 2 === 0 ? '#fff' : 'grey.50', borderBottom: '1px solid', borderColor: 'divider' }}>
          {cells.map((c, ci) => (
            <Box key={ci} sx={{ flex: widths[ci] === 1 ? 1 : 'none', width: widths[ci] !== 1 ? widths[ci] : undefined, px: 1, py: 0.65, borderRight: ci < cells.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
              <Typography sx={{ fontSize: 10.5, fontWeight: ci === 0 ? 500 : 600, color: 'text.primary' }}>{c}</Typography>
            </Box>
          ))}
        </Stack>
      ))}
    </Box>
  );
}

// ─── Occupied room operation groups ──────────────────────────────────────────
// Post-Print Bill Lockdown (2026-09-11, agent.md) — `lockPostPrint: true` marks an operation that
// disappears for a non-Company-Admin the moment `headerRoom.billPrinted` is true (Final Bill was
// printed for this room), same "hidden not disabled" convention `superAdminOnly` already uses
// below. Only "Print Receipt" (Reprint) and "Make Bill" (the actual payment step) are exempt —
// everything else here edits/changes something about the room, guest, or bill.
const ROOM_OPERATIONS = [
  {
    group: 'Room',
    color: '#1565c0',
    items: [
      { label: 'Edit Room',        Icon: EditRoundedIcon,        hint: 'Update room details', lockPostPrint: true },
      { label: 'Add / Link Room',  Icon: AddHomeWorkRoundedIcon, hint: 'Link another room to this stay', lockPostPrint: true },
      { label: 'Other Services',   Icon: RoomServiceRoundedIcon, hint: 'Add laundry, transfers & other charges', lockPostPrint: true },
      { label: 'Add Inventory Item', Icon: Inventory2RoundedIcon, hint: 'Guest needs something extra — soap, towel, etc.', lockPostPrint: true },
      { label: 'Cancel Room',      Icon: CancelRoundedIcon,      hint: 'Cancel this booking', danger: true, lockPostPrint: true },
    ]
  },
  {
    group: 'Guest',
    color: '#7b1fa2',
    items: [
      { label: 'Change Guest Info', Icon: ManageAccountsRoundedIcon,      hint: 'Update guest details', lockPostPrint: true },
      { label: 'Guest Accounts',    Icon: AccountBalanceWalletRoundedIcon, hint: 'View guest ledger', lockPostPrint: true },
      { label: 'Document Info',     Icon: DescriptionRoundedIcon,          hint: 'ID & document records', lockPostPrint: true },
    ]
  },
  {
    group: 'Billing',
    color: '#2e7d32',
    items: [
      // Print Receipt = Registration Card, unrelated to the tax invoice/bill — not useful once
      // billing has moved on to Final Bill/Payment, so it's lockPostPrint too (2026-09-11).
      { label: 'Print Receipt', Icon: PrintRoundedIcon,       hint: 'Print current receipt', lockPostPrint: true },
      // hideWhileMerging (2026-09-26 fix) — unlike lockPostPrint (role-gated, print-gated), this
      // blocks for EVERY role, print or no print: a room that's a member of an active merge (as
      // primary or as a merged-in secondary) must only be billed through Merge Bill, never through
      // its own independent Make Bill, which drew a second, duplicate bill number for the same
      // stay (confirmed live, Sofynex demo 601+602 — see mergeInProgress above).
      { label: 'Make Bill',     Icon: ReceiptLongRoundedIcon, hint: 'Generate checkout bill', hideWhileMerging: true },
      // Reprint Final Bill (2026-09-11, agent.md) — only appears once billPrinted, opens the same
      // resume flow as Make Bill but lands on the Final Bill/print step (index 2) instead of
      // straight on Payment (index 3), so the actual Print button is one click away, not buried
      // behind a Back navigation inside the Payment step.
      { label: 'Reprint Final Bill', Icon: DescriptionRoundedIcon, hint: 'Reopens the Final Bill screen with everything you already set — print from there', onlyWhenPrinted: true },
      { label: 'Merge Bill',    Icon: CallMergeRoundedIcon,   hint: 'Merge with another bill', lockPostPrint: true },
      { label: 'Split Bill',    Icon: CallSplitRoundedIcon,   hint: 'Split billing or split charges by room', lockPostPrint: true },
      { label: 'Early Checkout', Icon: LogoutRoundedIcon,     hint: 'Check out before the scheduled departure date', lockPostPrint: true },
      // Super Admin only, and only shown once billPrinted is actually true (2026-09-04, agent.md)
      // — filtered out of `grp.items` in RoomOpsDialog below, not just hidden by CSS, so it never
      // even renders for a role/room combo that shouldn't see it. Corrects an accidental Print
      // Final Bill click; see clearHotelBillPrintedEntry's own comment for why only the room-tile
      // flag is touched, not the booking's billDraft.
      { label: 'Undo Bill Printed', Icon: ReplayRoundedIcon,  hint: 'Revert an accidental Print Final Bill click', danger: true, superAdminOnly: true, requiresBillPrinted: true },
    ]
  },
  {
    group: 'Transfer',
    color: '#e65100',
    items: [
      // Split into two tiles (2026-09-12, agent.md) — was one "Transfer Room" tile opening a
      // dialog with an internal Shift/Transfer toggle; staff found that one extra step confusing.
      // Same dialog/functionality underneath (HotelTransferRoomDialog, toggle still there so a
      // wrong pick is still correctable) — each tile just opens it pre-set to its own mode.
      { label: 'Shift Room',    Icon: SwapHorizRoundedIcon,    hint: 'Move guest to another room of the same category mid-stay', lockPostPrint: true },
      { label: 'Transfer Room', Icon: CompareArrowsRoundedIcon, hint: 'Move guest to a room of any category (upgrade / downgrade)', lockPostPrint: true },
    ]
  },
];

// ─── Right info panel ─────────────────────────────────────────────────────────
function RoomInfoPanel({ room, booking, bookingError, onRetryBooking, counts, onClose, onBookNow, onManageReservation }) {
  const cfg      = room ? (STATUS[getStatusKey(room)] || STATUS.vacant) : null;
  const hasGuest = room && ['occupied', 'reserved', 'checkout'].includes(room.status);

  const fmtDate = (d) => {
    if (!d) return '—';
    const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
    return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  };
  const fmtAmt = (n) => (n != null && n !== '' && !isNaN(Number(n))) ? `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—';

  // Detect if the currently-selected room is a linked room (not the primary room on the booking)
  const primaryRoomId = booking?.room?._id || booking?.room;
  const isLinkedRoom  = hasGuest && booking && String(primaryRoomId) !== String(room._id);

  return (
    <Box sx={{
      width: 310, flexShrink: 0,
      position: 'sticky', top: 88, alignSelf: 'flex-start',
      borderLeft: '1.5px solid', borderColor: 'divider',
      display: 'flex', flexDirection: 'column',
      bgcolor: '#fff',
      maxHeight: 'calc(100vh - 108px)',
    }}>
      {/* ── Fixed header ── */}
      <PanelHeader label={`ROOM ${room.roomNumber} — INFO`} icon={HotelRoundedIcon} onClose={onClose} />

      {/* ── Scrollable content ── */}
      <Box sx={{ flex: 1, overflowY: 'auto' }}>

        {/* ── Room Info body ── */}
        {!hasGuest ? (
          <Box sx={{ px: 2, py: 2.5 }}>
            <Stack alignItems="center" spacing={1.25}>
              <Box sx={{ width: 52, height: 52, borderRadius: 3, bgcolor: alpha(cfg.color, 0.1), display: 'grid', placeItems: 'center' }}>
                <cfg.Icon sx={{ fontSize: 28, color: cfg.color }} />
              </Box>
              <Typography sx={{ fontSize: 16, fontWeight: 800, color: cfg.color }}>Room {room.roomNumber}</Typography>
              <Stack direction="row" spacing={0.75}>
                <Chip size="small" label={cfg.label} sx={{ fontWeight: 700, fontSize: 10.5, bgcolor: alpha(cfg.color, 0.12), color: cfg.color, height: 22 }} />
                <Chip size="small" label={room.roomCategory?.name || '—'} sx={{ fontWeight: 600, fontSize: 10.5, height: 22 }} />
              </Stack>
              <Typography variant="caption" color="text.disabled" sx={{ textAlign: 'center', lineHeight: 1.6, pt: 0.5 }}>
                {room.status === 'dirty'
                  ? 'Room is pending housekeeping before the next check-in.'
                  : 'Room is currently out of service.'}
              </Typography>
            </Stack>
          </Box>
        ) : (
          <Box>
            {/* Status banner */}
            <Box sx={{ px: 1.5, py: 0.7, bgcolor: alpha(cfg.color, 0.08), borderBottom: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: cfg.color, flexShrink: 0 }} />
                <Typography sx={{ fontSize: 11, fontWeight: 700, color: cfg.color }}>{cfg.label}</Typography>
                <Box sx={{ flex: 1 }} />
                <Typography sx={{ fontSize: 10.5, color: 'text.disabled' }}>
                  {room.floor?.floorName || '—'} · {room.roomCategory?.name || '—'}
                </Typography>
              </Stack>
            </Box>

            {/* Future Booking banner — shown for reserved rooms */}
            {room.status === 'reserved' && (
              <Box sx={{ px: 1.5, py: 1, bgcolor: alpha('#2e7d32', 0.06), borderBottom: '1px solid', borderColor: alpha('#2e7d32', 0.2) }}>
                <Typography sx={{ fontSize: 10, fontWeight: 800, color: '#2e7d32', letterSpacing: 0.5, textTransform: 'uppercase', mb: 0.75 }}>
                  Future Booking
                </Typography>
                <Stack direction="row" spacing={0.75}>
                  {onBookNow && (
                    <Button
                      size="small" variant="contained" onClick={onBookNow}
                      sx={{ flex: 1, fontSize: 11, fontWeight: 700, borderRadius: 1.5, textTransform: 'none', py: 0.5,
                        background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)', boxShadow: 'none',
                        '&:hover': { filter: 'brightness(1.08)', boxShadow: 'none' } }}>
                      Book Now
                    </Button>
                  )}
                  {onManageReservation && (
                    <Button
                      size="small" variant="outlined" onClick={onManageReservation}
                      sx={{ flex: 1, fontSize: 11, fontWeight: 700, borderRadius: 1.5, textTransform: 'none', py: 0.5,
                        color: '#1565c0', borderColor: '#1565c0' }}>
                      Manage
                    </Button>
                  )}
                </Stack>
              </Box>
            )}

            {/* Linked-room banner — shown when viewing a room that is linked (not primary) */}
            {isLinkedRoom && (
              <Box sx={{ px: 1.5, py: 0.8, bgcolor: alpha('#1565c0', 0.07), borderBottom: '1px solid', borderColor: alpha('#1565c0', 0.2) }}>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <AddHomeWorkRoundedIcon sx={{ fontSize: 13, color: '#1565c0', flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: '#1565c0' }}>
                    Linked Room — Primary: Room {booking?.room?.roomNumber || '—'}
                  </Typography>
                </Stack>
              </Box>
            )}

            <InfoRow label="Room No."     value={room.roomNumber}                  bold />
            <InfoRow label="Guest Name"   value={booking?.guestName}               bold />
            <InfoRow label="Mobile No."   value={booking?.phone} />
            <InfoRow label="Arr Date"     value={fmtDate(booking?.arrivalDate)} />
            <InfoRow label="Dep Date"     value={fmtDate(booking?.departureDate)} />
            <InfoRow label="Nights"       value={booking?.nights} />
            <InfoRow label="Pax"          value={booking?.pax} />
            {/* Plan Rate overrides (2026-07-16) are saved per-period in booking.ratePeriods, not
                on the Food Plan master — reading booking.foodPlan.extraCharge directly ignored
                any override, showing the master price even when a different plan rate was
                actually entered and billed. Mirrors the "Room Tariff" row's own ratePeriods-first
                logic just above, scoped to just this room's own periods. */}
            {booking?.foodPlan && (
              <InfoRow
                label="Food Plan"
                value={(() => {
                  const rate = (() => {
                    const periods = booking?.ratePeriods || [];
                    if (!periods.length) return Number(booking.foodPlan.extraCharge) || 0;
                    const isPrimary  = String(booking?.room?._id || booking?.room) === String(room._id);
                    const ownPeriods = periods.filter((p) => p.room ? String(p.room?._id || p.room) === String(room._id) : isPrimary);
                    if (!ownPeriods.length) return Number(booking.foodPlan.extraCharge) || 0;
                    const totalNights = ownPeriods.reduce((s, p) => s + (Number(p.nights) || 0), 0);
                    if (totalNights <= 0) return Number(ownPeriods[0].planCharge) || 0;
                    return ownPeriods.reduce((s, p) => s + (Number(p.planCharge) || 0) * (Number(p.nights) || 0), 0) / totalNights;
                  })();
                  return booking.foodPlan.code +
                    (booking.foodPlan.name ? ` — ${booking.foodPlan.name}` : '') +
                    (rate > 0 ? ` (₹${rate.toLocaleString('en-IN')}/night)` : '');
                })()}
                valueColor="#2e7d32"
              />
            )}
            {!booking ? (
              bookingError ? (
                <Box sx={{ px: 2, py: 2.5, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: 11, color: '#c62828', mb: 1 }}>{bookingError}</Typography>
                  <Button size="small" variant="outlined" onClick={onRetryBooking}
                    sx={{ fontSize: 11, fontWeight: 700, borderRadius: 1.5, textTransform: 'none' }}>
                    Retry
                  </Button>
                </Box>
              ) : (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 2.5 }}>
                  <CircularProgress size={22} sx={{ color: cfg?.color }} />
                </Box>
              )
            ) : (
              <>
                {/* Only show THIS room's own tariff — not all linked rooms. Manual rate
                    overrides (GST-inclusive/exclusive rate entry, 2026-07-16) are saved
                    per-period in booking.ratePeriods, not on the room master — reading room.rate
                    directly ignored any override, showing the master price even when a
                    different rate was actually entered and billed. Mirrors the Total Tariff
                    row's own ratePeriods-first logic (agent.md §20.12), scoped to just this
                    room's own periods. */}
                <InfoRow
                  label={`Room ${room.roomNumber} Tariff`}
                  value={fmtAmt((() => {
                    const periods = booking?.ratePeriods || [];
                    if (!periods.length) return room?.rate;
                    const isPrimary  = String(booking?.room?._id || booking?.room) === String(room._id);
                    const ownPeriods = periods.filter((p) => p.room ? String(p.room?._id || p.room) === String(room._id) : isPrimary);
                    if (!ownPeriods.length) return room?.rate;
                    const totalNights = ownPeriods.reduce((s, p) => s + (Number(p.nights) || 0), 0);
                    if (totalNights <= 0) return ownPeriods[0].roomRate;
                    return ownPeriods.reduce((s, p) => s + (Number(p.roomRate) || 0) * (Number(p.nights) || 0), 0) / totalNights;
                  })())}
                />
                {/* Total combines ratePeriods + otherServices when applicable */}
                <InfoRow
                  label={`Total Tariff${booking.nights ? ` (${booking.nights}N)` : ''}`}
                  value={(() => {
                    if (!booking.nights) return '—';
                    const hasLinked    = booking.linkedRooms?.length > 0 && booking.room?.roomNumber;
                    // ratePeriods sums every period tagged to a room CURRENTLY on this booking
                    // (agent.md §20.12) — a room shifted OUT (e.g. 319→318) can leave its old
                    // period behind uncleaned, which unconditionally summing would silently
                    // inflate this total by that stale room's amount (2026-08-14 production
                    // incident, same root cause as HotelBillingDialog's hasShiftHistory fix).
                    const currentRoomIds = new Set([booking.room?._id, ...(booking.linkedRooms || []).map((r) => r?._id)].filter(Boolean).map(String));
                    const relevantRatePeriods = (booking.ratePeriods || []).filter(
                      (p) => !p.room || currentRoomIds.has(String(p.room?._id || p.room))
                    );
                    const hasRP        = relevantRatePeriods.length > 0;
                    const rpTotal      = hasRP ? relevantRatePeriods.reduce((s, p) => s + (Number(p.amount) || 0), 0) : null;
                    const otherSvc     = (booking.otherServices || []).reduce((s, sv) => s + (Number(sv.amount) || 0), 0);
                    const shiftHistory = !hasLinked && !hasRP
                      ? (booking.roomTransferHistory || []).filter((h) => h.type === 'shift')
                      : [];
                    const daysBetween  = (d1, d2) =>
                      Math.max(0, Math.round((new Date(String(d2).slice(0, 10)) - new Date(String(d1).slice(0, 10))) / 86400000));
                    let accom;
                    if (rpTotal !== null) {
                      accom = rpTotal;
                    } else if (shiftHistory.length > 0) {
                      const sorted = [...shiftHistory].sort((a, b) => new Date(a.date) - new Date(b.date));
                      let start = booking.arrivalDate;
                      let total = 0;
                      for (const entry of sorted) {
                        total += (Number(entry.prevRoomRate) || 0) * daysBetween(start, entry.date);
                        start = entry.date;
                      }
                      // Current room always runs to the LIVE booking.departureDate, not the
                      // shiftDepartureDate snapshot taken at shift time (agent.md §12).
                      total += (Number(room?.rate) || 0) * daysBetween(start, booking.departureDate);
                      accom = total;
                    } else {
                      accom = (hasLinked
                        ? [booking.room, ...booking.linkedRooms].reduce((s, r) => s + (Number(r?.rate) || 0), 0)
                        : Number(room?.rate) || 0
                      ) * Number(booking.nights);
                    }
                    return fmtAmt(accom + otherSvc);
                  })()}
                  bold
                />
              </>
            )}
            <InfoRow
              label={`Advance Paid${booking?.advancePaymentMethod ? ` (${booking.advancePaymentMethod.toUpperCase()})` : ''}`}
              value={fmtAmt(booking?.advanceAmount)}   bold />
            {booking?.bookedVia && <InfoRow label="Booked Via" value={booking.bookedVia} />}

            {/* Additional Guests */}
            {booking?.additionalGuests?.length > 0 && (
              <Box sx={{ mx: 1.5, my: 1, p: 1.25, bgcolor: alpha('#7b1fa2', 0.04), borderRadius: 1.5, border: `1px solid ${alpha('#7b1fa2', 0.18)}` }}>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.85 }}>
                  <GroupRoundedIcon sx={{ fontSize: 13, color: '#7b1fa2', flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#7b1fa2', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                    Additional Guests ({booking.additionalGuests.length})
                  </Typography>
                </Stack>
                <Stack spacing={0.55}>
                  {booking.additionalGuests.map((g, i) => (
                    <Stack key={i} direction="row" spacing={1} alignItems="center">
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.primary', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {g.name || `Guest ${i + 2}`}
                      </Typography>
                      <Chip size="small" label={g.type || 'Adult'}
                        sx={{ height: 18, fontSize: 9, fontWeight: 700, bgcolor: alpha('#7b1fa2', 0.1), color: '#7b1fa2', flexShrink: 0 }} />
                      {g.isForeigner && (
                        <Chip size="small" label="FGN"
                          sx={{ height: 18, fontSize: 9, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100', flexShrink: 0 }} />
                      )}
                    </Stack>
                  ))}
                </Stack>
              </Box>
            )}

            {/* Linked Rooms */}
            {booking?.linkedRooms?.length > 0 && (
              <Box sx={{ mx: 1.5, my: 1, p: 1.25, bgcolor: alpha('#1565c0', 0.05), borderRadius: 1.5, border: `1px solid ${alpha('#1565c0', 0.2)}` }}>
                <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#1565c0', letterSpacing: 0.6, textTransform: 'uppercase', mb: 0.6 }}>
                  Linked Rooms
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {booking.linkedRooms.map((lr) => (
                    <Chip key={lr._id || lr} size="small"
                      label={`Room ${lr.roomNumber || lr}`}
                      sx={{ height: 22, fontWeight: 700, fontSize: 10.5,
                        bgcolor: String(lr._id || lr) === String(room._id) ? '#1565c0' : alpha('#1565c0', 0.1),
                        color:   String(lr._id || lr) === String(room._id) ? '#fff'    : '#1565c0',
                      }} />
                  ))}
                </Stack>
              </Box>
            )}

            {booking?.specialInstructions ? (
              <Box sx={{ mx: 1.5, my: 1.25, p: 1.25, bgcolor: alpha('#e65100', 0.07), borderRadius: 1.5, border: `1px solid ${alpha('#e65100', 0.28)}` }}>
                <Stack direction="row" spacing={0.85} alignItems="flex-start">
                  <AssignmentRoundedIcon sx={{ fontSize: 14, color: '#e65100', mt: 0.2, flexShrink: 0 }} />
                  <Box>
                    <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#e65100', letterSpacing: 0.6, textTransform: 'uppercase', mb: 0.4 }}>Special Instructions</Typography>
                    <Typography sx={{ fontSize: 11, color: 'text.primary', lineHeight: 1.6 }}>{booking.specialInstructions}</Typography>
                  </Box>
                </Stack>
              </Box>
            ) : (
              <Box sx={{ mx: 1.5, my: 1, p: 1, bgcolor: 'grey.50', borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 10.5, color: 'text.disabled', fontStyle: 'italic' }}>No special instructions</Typography>
              </Box>
            )}

            {/* Transfer history — shown if any transfers/shifts were done */}
            {booking?.roomTransferHistory?.length > 0 && (
              <Box sx={{ mx: 1.5, my: 1, p: 1.25, bgcolor: alpha('#bf360c', 0.05), borderRadius: 1.5, border: `1px solid ${alpha('#bf360c', 0.22)}` }}>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.85 }}>
                  <SwapHorizRoundedIcon sx={{ fontSize: 13, color: '#bf360c', flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#bf360c', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                    Transfer History ({booking.roomTransferHistory.length})
                  </Typography>
                </Stack>
                <Stack spacing={0.75}>
                  {[...booking.roomTransferHistory].reverse().map((h, i) => (
                    <Box key={i} sx={{ p: 0.85, bgcolor: '#fff', borderRadius: 1, border: '1px solid', borderColor: alpha('#bf360c', 0.18) }}>
                      <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.3 }}>
                        <Chip
                          label={h.type === 'shift' ? 'Shift' : 'Transfer'}
                          size="small"
                          sx={{ height: 16, fontSize: 9, fontWeight: 800, textTransform: 'uppercase',
                            bgcolor: h.type === 'shift' ? alpha('#1565c0', 0.1) : alpha('#bf360c', 0.1),
                            color:   h.type === 'shift' ? '#1565c0' : '#bf360c' }} />
                        <Typography sx={{ fontSize: 10.5, fontWeight: 700, color: 'text.primary' }}>
                          {h.fromRoom?.roomNumber ? `Room ${h.fromRoom.roomNumber}` : '—'}
                          {' → '}
                          {h.toRoom?.roomNumber   ? `Room ${h.toRoom.roomNumber}`   : '—'}
                        </Typography>
                      </Stack>
                      {h.remark && (
                        <Typography sx={{ fontSize: 10, color: 'text.secondary', fontStyle: 'italic', lineHeight: 1.45 }}>
                          "{h.remark}"
                        </Typography>
                      )}
                      <Typography sx={{ fontSize: 9.5, color: 'text.disabled', mt: 0.25 }}>
                        {h.date ? new Date(h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Box>
            )}
          </Box>
        )}

        <Divider />

        {/* ── Today Check Out Info ── */}
        <PanelHeader label="Today Check Out Info" icon={LogoutRoundedIcon} color="#c62828" />
        <MiniTable
          headers={['S.No', 'Room No.', 'Party Name']}
          widths={[34, 70, 1]}
          rows={TODAY_CHECKOUTS.map((r) => [r.sno, r.roomNo, r.partyName])}
        />

        <Divider />

        {/* ── Today Arrival Info ── */}
        <PanelHeader label="Today Arrival Info" icon={EventAvailableRoundedIcon} color="#2e7d32" />
        <MiniTable
          headers={['S.No', 'Rooms', 'Party Name', 'Advance']}
          widths={[34, 44, 1, 68]}
          rows={TODAY_ARRIVALS.map((r) => [
            r.sno,
            r.roomCount,
            r.partyName,
            r.advance > 0 ? `₹${r.advance.toLocaleString('en-IN')}` : '—',
          ])}
        />

      </Box>{/* end scrollable */}

      {/* ── Fixed footer ── */}
      <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 2, py: 1.25, flexShrink: 0 }}>
        <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#fff', textAlign: 'center', letterSpacing: 0.3 }}>
          AVAILABLE ROOMS — {counts.vacant ?? 0}
        </Typography>
      </Box>
    </Box>
  );
}

// ─── Centered operations dialog ──────────────────────────────────────────────
function RoomOpsDialog({ room, displayRoom, open, onClose, onMakeBill, onReprintFinalBill, onEditRoom, onAddRoom, onOtherServices, onAddInventoryItem, onCancelRoom, onChangeGuest, onGuestAccounts, onDocInfo, onPrintReceipt, onShiftRoom, onTransferRoom, onSplitBill, onMergeBill, onEarlyCheckout, onUndoBillPrinted, isSuperAdmin, mergeInProgress = false }) {
  if (!room) return null;
  // displayRoom = the room tile the user actually clicked (may be a linked room).
  // room = the primary booking room (used for all billing/op payloads).
  const headerRoom = displayRoom || room;
  const cfg = STATUS[getStatusKey(headerRoom)] || STATUS.vacant;
  // Undo Bill Printed only ever appears for a Super Admin, and only once there is actually
  // something to undo — filtered out of the operations list entirely rather than shown disabled.
  const visibleGroups = ROOM_OPERATIONS.map((grp) => ({
    ...grp,
    items: grp.items.filter((op) => {
      if (op.superAdminOnly && !isSuperAdmin) return false;
      if (op.requiresBillPrinted && !headerRoom.billPrinted) return false;
      // Post-Print Bill Lockdown (2026-09-11, agent.md) — once Final Bill is printed for this
      // room, every op marked lockPostPrint disappears for a non-Company-Admin; only Print
      // Receipt (Reprint) and Make Bill (the actual payment step) stay unmarked/always visible.
      // Merge Bill stays visible while a merge is mid-flight (its Final Bill was printed, payment
      // still pending) — otherwise the printed merge could never be completed by a Manager.
      if (op.lockPostPrint && headerRoom.billPrinted && !isSuperAdmin && !(op.label === 'Merge Bill' && mergeInProgress)) return false;
      // Blocks for every role, print or no print (see hideWhileMerging's own comment above) —
      // deliberately NOT gated by isSuperAdmin/billPrinted the way lockPostPrint is, since this
      // prevents a real duplicate-bill-number bug, not a permission/workflow-order concern.
      if (op.hideWhileMerging && mergeInProgress) return false;
      // Reprint Final Bill (2026-09-11, agent.md) — only makes sense once there's something to
      // reprint; absent entirely beforehand rather than shown disabled (agent.md §8).
      if (op.onlyWhenPrinted && !headerRoom.billPrinted) return false;
      // ...and a merged bill is reprinted from Merge Bill (resumes its saved session), not from the
      // single-room Final Bill screen, which has no draft for it.
      if (op.onlyWhenPrinted && mergeInProgress) return false;
      return true;
    }),
  })).filter((grp) => grp.items.length > 0);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 3, py: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <HotelRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Room {headerRoom.roomNumber} — Operations
                </Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.3 }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: cfg.color }} />
                  <Typography sx={{ fontSize: 11.5, color: 'rgba(255,255,255,0.78)' }}>
                    {cfg.label} · {headerRoom.roomCategory?.name}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
            <Box component="span" onClick={onClose}
              sx={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 2, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.26)' } }}>
              <CloseRoundedIcon sx={{ fontSize: 17, color: '#fff' }} />
            </Box>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: 2.5, bgcolor: '#f8fafc' }}>
        <Stack spacing={2}>
          {visibleGroups.map((grp) => (
            <Box key={grp.group}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <Box sx={{ width: 3, height: 14, borderRadius: 4, bgcolor: grp.color, flexShrink: 0 }} />
                <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.2, color: grp.color, textTransform: 'uppercase' }}>
                  {grp.group}
                </Typography>
              </Stack>

              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
                {grp.items.map((op) => {
                  // Post-Print Bill Lockdown (2026-09-11, agent.md) — "Make Bill" resumes straight
                  // to the Payment step once billPrinted (see HotelDashboard's initialStep prop on
                  // HotelBillingDialog), so it's relabeled "Payment" at that point — "Reprint Final
                  // Bill" (a separate, dedicated tile above) is what lands on the actual print
                  // screen. "Print Receipt" always keeps its normal label (Registration Card,
                  // unrelated to the bill, hidden entirely once printed via lockPostPrint instead).
                  const isPaymentStep = op.label === 'Make Bill' && headerRoom.billPrinted && !mergeInProgress;
                  const displayLabel = isPaymentStep ? 'Payment' : op.label;
                  const displayHint  = isPaymentStep ? 'Collect payment for this already-printed bill' : op.hint;
                  return (
                  <Tooltip key={op.label} title={displayHint} placement="top" arrow disableInteractive>
                    <ButtonBase
                      onClick={
                        op.label === 'Make Bill'         ? onMakeBill      :
                        op.label === 'Reprint Final Bill' ? onReprintFinalBill :
                        op.label === 'Edit Room'         ? onEditRoom      :
                        op.label === 'Add / Link Room'   ? onAddRoom       :
                        op.label === 'Other Services'    ? onOtherServices :
                        op.label === 'Add Inventory Item' ? onAddInventoryItem :
                        op.label === 'Cancel Room'       ? onCancelRoom    :
                        op.label === 'Change Guest Info' ? onChangeGuest   :
                        op.label === 'Guest Accounts'    ? onGuestAccounts :
                        op.label === 'Document Info'     ? onDocInfo       :
                        op.label === 'Print Receipt'     ? onPrintReceipt  :
                        op.label === 'Shift Room'        ? onShiftRoom     :
                        op.label === 'Transfer Room'     ? onTransferRoom  :
                        op.label === 'Split Bill'        ? onSplitBill     :
                        op.label === 'Merge Bill'        ? onMergeBill     :
                        op.label === 'Early Checkout'    ? onEarlyCheckout :
                        op.label === 'Undo Bill Printed' ? onUndoBillPrinted :
                        onClose
                      }
                      sx={{
                        flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        gap: 0.75, p: 1.5, borderRadius: 2.5,
                        bgcolor: '#fff',
                        border: '1.5px solid',
                        borderColor: op.danger ? alpha('#c62828', 0.2) : alpha(grp.color, 0.18),
                        transition: 'all 0.15s',
                        '&:hover': {
                          bgcolor: op.danger ? alpha('#c62828', 0.06) : alpha(grp.color, 0.08),
                          borderColor: op.danger ? '#c62828' : grp.color,
                          transform: 'translateY(-2px)',
                          boxShadow: `0 6px 18px ${alpha(op.danger ? '#c62828' : grp.color, 0.18)}`,
                        },
                      }}
                    >
                      <Box sx={{ width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: alpha(op.danger ? '#c62828' : grp.color, 0.1) }}>
                        <op.Icon sx={{ fontSize: 22, color: op.danger ? '#c62828' : grp.color }} />
                      </Box>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 700, textAlign: 'center', lineHeight: 1.3, color: op.danger ? '#c62828' : 'text.primary' }}>
                        {displayLabel}
                      </Typography>
                    </ButtonBase>
                  </Tooltip>
                  );
                })}
              </Box>
            </Box>
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

// ─── Housekeeping confirm dialog ──────────────────────────────────────────────
// Item Assignment (restock) — before a dirty room is marked vacant, housekeeping assigns fresh
// items into the room for the next guest. This decrements stock but never bills anyone (the
// previous guest already checked out and paid) — separate from the checkout-time Item Check
// step in HotelBillingDialog, which does bill the leaving guest for not-consumed items.
function HousekeepingDialog({ room, open, onClose, onConfirm, loading }) {
  const dispatch = useDispatch();
  const { user } = useAuth();
  const inventoryItems = useSelector((s) => s.hotel.inventoryItems);
  const inventoryStock = useSelector((s) => s.hotel.inventoryStock);

  const [qtys,       setQtys]       = useState({});
  const [restocking, setRestocking] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQtys({});
    dispatch(fetchInventoryItems());
    dispatch(fetchInventoryStock());
  }, [open, dispatch]);

  useEffect(() => {
    if (inventoryItems.length > 0) {
      setQtys((prev) => {
        const next = { ...prev };
        inventoryItems.forEach((item) => {
          if (next[String(item._id)] === undefined) next[String(item._id)] = String(item.defaultQtyPerRoom ?? 1);
        });
        return next;
      });
    }
  }, [inventoryItems]);

  if (!room) return null;

  const stockMap = {};
  inventoryStock.forEach((row) => { stockMap[String(row.inventoryItem._id || row.inventoryItem)] = row.currentStock; });

  const grouped = inventoryItems.reduce((acc, item) => {
    const cat = item.category || 'Other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const busy = loading || restocking;

  const handleConfirm = async () => {
    const itemsToRestock = inventoryItems
      .map((item) => ({
        inventoryItemId: String(item._id),
        itemName:        item.name,
        qty:              Number(qtys[String(item._id)]) || 0,
        consumed:         true, // restocking is never billed — the previous guest already left
      }))
      .filter((it) => it.qty > 0);

    if (itemsToRestock.length > 0) {
      setRestocking(true);
      try {
        await dispatch(recordInventoryCheckoutUsageEntry({
          bookingId:  null,
          roomId:     room._id,
          roomNumber: room.roomNumber || '',
          guestName:  '',
          checkedBy:  user?.name || user?.username || 'Housekeeping',
          items:      itemsToRestock,
        })).unwrap();
      } catch (e) {
        dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to record item assignment', severity: 'error' }));
        setRestocking(false);
        return;
      }
      setRestocking(false);
    }
    onConfirm();
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #6a1b9a 0%, #ab47bc 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <CleaningServicesRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Housekeeping Done?</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Room {room.roomNumber} — Vacant Dirty</Typography>
              </Box>
            </Stack>
            {!busy && (
              <Box component="span" onClick={onClose}
                sx={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 2, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.26)' } }}>
                <CloseRoundedIcon sx={{ fontSize: 17, color: '#fff' }} />
              </Box>
            )}
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Box sx={{ p: 1.5, bgcolor: alpha('#6a1b9a', 0.06), borderRadius: 2, border: `1px solid ${alpha('#6a1b9a', 0.18)}` }}>
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#6a1b9a' }}>
              Item Assignment — restock Room {room.roomNumber} for the next guest
            </Typography>
            <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.3 }}>
              Set what's being placed in the room. This deducts from stock — no guest is billed
              here since the previous guest already checked out.
            </Typography>
          </Box>

          {inventoryItems.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 3 }}>
              <Inventory2RoundedIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 1 }} />
              <Typography variant="body2" color="text.secondary">No inventory items configured.</Typography>
            </Box>
          ) : (
            <Stack spacing={2}>
              {Object.entries(grouped).map(([cat, items]) => {
                const color = categoryColor(cat);
                return (
                  <Box key={cat}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                      <Box sx={{ width: 4, height: 14, borderRadius: 4, bgcolor: color }} />
                      <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, color, textTransform: 'uppercase' }}>{cat}</Typography>
                      <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                    </Stack>
                    <Stack spacing={0.75}>
                      {items.map((item) => {
                        const itemId  = String(item._id);
                        const qty     = Number(qtys[itemId]) || 0;
                        const inStock = stockMap[itemId] ?? 0;
                        return (
                          <Box key={itemId} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: qty > 0 ? alpha(color, 0.3) : 'divider' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{item.name}</Typography>
                              <Typography sx={{ fontSize: 10.5, color: inStock < 5 ? '#c62828' : 'text.secondary', fontWeight: 600 }}>
                                {item.unit} · Stock: {inStock}
                              </Typography>
                            </Box>
                            <Stack direction="row" alignItems="center" spacing={0.5}>
                              <IconButton size="small" onClick={() => setQtys((p) => ({ ...p, [itemId]: String(Math.max(0, qty - 1)) }))}
                                sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                                <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(-90deg)' }} />
                              </IconButton>
                              <TextField type="number" size="small" value={qtys[itemId] ?? '0'}
                                onChange={(e) => setQtys((p) => ({ ...p, [itemId]: e.target.value }))}
                                inputProps={{ min: 0, style: { fontSize: 13, fontWeight: 700, textAlign: 'center', padding: '4px 0', width: 32 } }}
                                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }} />
                              <IconButton size="small" onClick={() => setQtys((p) => ({ ...p, [itemId]: String(qty + 1) }))}
                                sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                                <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(90deg)' }} />
                              </IconButton>
                            </Stack>
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        {!busy && <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>}
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={busy}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <MeetingRoomRoundedIcon />}
          sx={{
            borderRadius: 2, px: 3,
            background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
          }}
        >
          {restocking ? 'Saving…' : 'Mark as Vacant'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Add Inventory Item (mid-stay guest request) dialog ───────────────────────
// Added per user request (2026-11-18): the two existing inventory touchpoints — checkout's
// Item Check (§21.7) and dirty→vacant's Item Assignment (HousekeepingDialog above) — leave no
// way to record an ad-hoc in-stay request (e.g. guest asks for an extra soap/towel) against an
// OCCUPIED room's active booking. This is a third, separate touchpoint, deliberately left out of
// those two flows rather than folded into either:
//   - Unlike Item Check, it isn't tied to checkout and never produces a bill charge — it's a
//     normal complimentary top-up, always `consumed: true` (same "never billed" convention as
//     Item Assignment).
//   - Unlike Item Assignment, it's tied to the CURRENT booking (bookingId set, guestName filled)
//     since there's a guest in the room right now, not a restock for the next guest.
// Reuses the exact same shared endpoint/thunk as both (`POST /inventory/checkout-usage` /
// recordInventoryCheckoutUsageEntry) — it already decrements stock and writes a HotelInventoryUsage
// audit row for any bookingId (including null), so it shows up in the Inventory Report exactly
// like the other two paths with zero server changes needed.
function GuestItemRequestDialog({ room, booking, open, onClose, onSaved }) {
  const dispatch = useDispatch();
  const { user } = useAuth();
  const inventoryItems = useSelector((s) => s.hotel.inventoryItems);
  const inventoryStock = useSelector((s) => s.hotel.inventoryStock);
  const bookingUsage   = useSelector((s) => s.hotel.bookingInventoryUsage);

  const [qtys, setQtys] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !room?._id) return;
    setQtys({});
    dispatch(fetchInventoryItems());
    dispatch(fetchInventoryStock());
    dispatch(fetchBookingInventoryUsageEntry({ bookingId: booking?._id || null, roomId: room._id }));
  }, [open, booking?._id, room?._id, dispatch]);

  if (!room) return null;

  const stockMap = {};
  inventoryStock.forEach((row) => { stockMap[String(row.inventoryItem._id || row.inventoryItem)] = row.currentStock; });

  const grouped = inventoryItems.reduce((acc, item) => {
    const cat = item.category || 'Other';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const totalQty = Object.values(qtys).reduce((sum, v) => sum + (Number(v) || 0), 0);

  const handleConfirm = async () => {
    const itemsToAdd = inventoryItems
      .map((item) => ({
        inventoryItemId: String(item._id),
        itemName:        item.name,
        qty:              Number(qtys[String(item._id)]) || 0,
        consumed:         true, // mid-stay top-up is always complimentary, never billed
      }))
      .filter((it) => it.qty > 0);

    if (itemsToAdd.length === 0) { onClose(); return; }

    setSaving(true);
    try {
      await dispatch(recordInventoryCheckoutUsageEntry({
        bookingId:  booking?._id || null,
        roomId:     room._id,
        roomNumber: room.roomNumber || '',
        guestName:  booking?.guestName || '',
        checkedBy:  user?.name || user?.username || 'Staff',
        items:      itemsToAdd,
      })).unwrap();
      await dispatch(fetchBookingInventoryUsageEntry({ bookingId: booking?._id || null, roomId: room._id })).unwrap();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to add item', severity: 'error' }));
      setSaving(false);
      return;
    }
    setSaving(false);
    onSaved?.();
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #42a5f5 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <Inventory2RoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Add Inventory Item</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Room {room.roomNumber}{booking?.guestName ? ` — ${booking.guestName}` : ''}
                </Typography>
              </Box>
            </Stack>
            {!saving && (
              <Box component="span" onClick={onClose}
                sx={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 2, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.26)' } }}>
                <CloseRoundedIcon sx={{ fontSize: 17, color: '#fff' }} />
              </Box>
            )}
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Box sx={{ p: 1.5, bgcolor: alpha('#1565c0', 0.06), borderRadius: 2, border: `1px solid ${alpha('#1565c0', 0.18)}` }}>
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#1565c0' }}>
              Guest needs something extra — add it here
            </Typography>
            <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.3 }}>
              e.g. guest asks for more soap/towels mid-stay. This deducts from stock and is never
              billed to the guest.
            </Typography>
          </Box>

          {inventoryItems.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 3 }}>
              <Inventory2RoundedIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 1 }} />
              <Typography variant="body2" color="text.secondary">No inventory items configured.</Typography>
            </Box>
          ) : (
            <Stack spacing={2}>
              {Object.entries(grouped).map(([cat, items]) => {
                const color = categoryColor(cat);
                return (
                  <Box key={cat}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                      <Box sx={{ width: 4, height: 14, borderRadius: 4, bgcolor: color }} />
                      <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, color, textTransform: 'uppercase' }}>{cat}</Typography>
                      <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                    </Stack>
                    <Stack spacing={0.75}>
                      {items.map((item) => {
                        const itemId        = String(item._id);
                        const qty           = Number(qtys[itemId]) || 0;
                        const inStock       = stockMap[itemId] ?? 0;
                        const givenThisStay = Number(bookingUsage?.totals?.[itemId]) || 0;
                        return (
                          <Box key={itemId} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: qty > 0 ? alpha(color, 0.3) : 'divider' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{item.name}</Typography>
                              <Typography sx={{ fontSize: 10.5, color: inStock < 5 ? '#c62828' : 'text.secondary', fontWeight: 600 }}>
                                {item.unit} · Stock: {inStock}
                              </Typography>
                              {givenThisStay > 0 && (
                                <Typography sx={{ fontSize: 10, color: '#1565c0', fontWeight: 700, mt: 0.2 }}>
                                  Already given this stay: {givenThisStay}
                                </Typography>
                              )}
                            </Box>
                            <Stack direction="row" alignItems="center" spacing={0.5}>
                              <IconButton size="small" onClick={() => setQtys((p) => ({ ...p, [itemId]: String(Math.max(0, qty - 1)) }))}
                                sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                                <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(-90deg)' }} />
                              </IconButton>
                              <TextField type="number" size="small" value={qtys[itemId] ?? '0'}
                                onChange={(e) => setQtys((p) => ({ ...p, [itemId]: e.target.value }))}
                                inputProps={{ min: 0, style: { fontSize: 13, fontWeight: 700, textAlign: 'center', padding: '4px 0', width: 32 } }}
                                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }} />
                              <IconButton size="small" onClick={() => setQtys((p) => ({ ...p, [itemId]: String(qty + 1) }))}
                                sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                                <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(90deg)' }} />
                              </IconButton>
                            </Stack>
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}

          {/* History log — who added what, and when, for this room's current stay (2026-11-18
              per user request: "who add it also in history log should be show"). Combines the
              housekeeping restock entry with every mid-stay add, oldest first. */}
          {bookingUsage?.history?.length > 0 && (
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <Box sx={{ width: 4, height: 14, borderRadius: 4, bgcolor: '#455a64' }} />
                <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, color: '#455a64', textTransform: 'uppercase' }}>History</Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
              </Stack>
              <Stack spacing={0.5}>
                {bookingUsage.history.map((h, idx) => (
                  <Box key={idx} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, p: 1, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 12, fontWeight: 600 }}>
                        {h.itemName} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}>× {h.qty}</Box>
                      </Typography>
                      <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>
                        by {h.checkedBy || 'Staff'} · {h.checkedAt ? new Date(h.checkedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </Typography>
                    </Box>
                    <Box sx={{
                      px: 1, py: 0.25, borderRadius: 1.5, flexShrink: 0,
                      bgcolor: h.source === 'restock' ? alpha('#6a1b9a', 0.1) : alpha('#1565c0', 0.1),
                      color: h.source === 'restock' ? '#6a1b9a' : '#1565c0',
                    }}>
                      <Typography sx={{ fontSize: 9.5, fontWeight: 700 }}>
                        {h.source === 'restock' ? 'Housekeeping' : 'Added mid-stay'}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        {!saving && <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>}
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={saving || totalQty === 0}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Inventory2RoundedIcon />}
          sx={{
            borderRadius: 2, px: 3,
            background: 'linear-gradient(135deg, #1565c0 0%, #42a5f5 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
          }}
        >
          {saving ? 'Saving…' : 'Add Item(s)'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Block / unblock room dialog ───────────────────────────────────────────────
// "Block Room" (2026-07-09, relabeled from "Maintenance") is the general concept — a room
// deliberately taken off saleable inventory for ANY reason, not just literal maintenance. The
// underlying status value stays "maintenance" in the DB (unchanged since 2026-07-06 — renaming
// it would mean migrating every room document and every booking-path status check in the app for
// a label-only change); maintenanceCategory is what actually distinguishes why. Blocking requires
// a mandatory reason (same convention as Cancel KOT / Banquet cancellation elsewhere in this
// app) — server-enforced too, not just a disabled button. Unblocking does not, since the reason
// was already captured when the room was blocked.
function RoomMaintenanceDialog({ room, open, onClose }) {
  const dispatch = useDispatch();
  const [category, setCategory]   = useState('Maintenance');
  const [remark, setRemark]       = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate]     = useState('');
  const [busy, setBusy]           = useState(false);

  // Start defaults to today (the moment the room is actually being blocked) — End Date is left
  // blank by default, meaning an open-ended block that only a manual "Unblock Room" ends.
  // Setting an End Date opts a room into auto-reverting to Dirty (not Vacant, 2026-08-15,
  // agent.md — needs a housekeeping inspection first) once that date has passed (see
  // getRooms()/autoRevertExpiredMaintenance() server-side).
  useEffect(() => {
    if (open) {
      setCategory('Maintenance');
      setRemark('');
      setStartDate(new Date().toISOString().slice(0, 10));
      setEndDate('');
    }
  }, [open]);

  if (!room) return null;
  const isMarking = room.status !== 'maintenance';
  const dateRangeInvalid = isMarking && startDate && endDate && endDate < startDate;

  const handleConfirm = async () => {
    const trimmedRemark = remark.trim();
    if (isMarking && (!trimmedRemark || dateRangeInvalid)) return;
    setBusy(true);
    try {
      await dispatch(updateRoomStatusEntry({
        id: room._id,
        // Unblocking lands on "dirty", not "vacant" (2026-08-15, agent.md) — a room that was
        // blocked (maintenance/renovation/security/etc.) needs a housekeeping inspection before
        // it's marketed as clean/bookable again, same as any other room leaving a non-guest-ready
        // state. Goes through the existing dirty-room inspection flow to become vacant, same as
        // every other dirty room.
        status: isMarking ? 'maintenance' : 'dirty',
        remark: isMarking ? trimmedRemark : undefined,
        category: isMarking ? category : undefined,
        startDate: isMarking ? startDate : undefined,
        endDate: isMarking ? (endDate || undefined) : undefined,
      })).unwrap();
      dispatch(openSnackbar({
        open: true,
        message: isMarking
          ? `Room ${room.roomNumber} blocked (${category})`
          : `Room ${room.roomNumber} unblocked — now Dirty (needs housekeeping inspection)`,
        severity: 'success',
      }));
      onClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to update room status', severity: 'error' }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #546e7a 0%, #78909c 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <BuildRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
                  {isMarking ? 'Block Room' : 'Unblock Room'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Room {room.roomNumber}</Typography>
              </Box>
            </Stack>
            {!busy && (
              <Box component="span" onClick={onClose}
                sx={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 2, cursor: 'pointer', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.26)' } }}>
                <CloseRoundedIcon sx={{ fontSize: 17, color: '#fff' }} />
              </Box>
            )}
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        {isMarking ? (
          <Stack spacing={1.5}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Block Reason Category *</Typography>
              <TextField
                fullWidth
                select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              >
                {BLOCK_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
              </TextField>
            </Stack>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Details *</Typography>
              <TextField
                fullWidth
                multiline
                minRows={2}
                autoFocus
                placeholder="e.g. AC not working, plumbing repair, guest VIP hold until Friday…"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
            <Stack direction="row" spacing={1.5}>
              <Stack spacing={0.75} sx={{ flex: 1 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Start Date</Typography>
                <TextField
                  fullWidth
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
              <Stack spacing={0.75} sx={{ flex: 1 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>End Date</Typography>
                <TextField
                  fullWidth
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  error={dateRangeInvalid}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: startDate || undefined }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Stack>
            {dateRangeInvalid && (
              <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600 }}>
                End Date cannot be before Start Date.
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary">
              {endDate
                ? 'The room will automatically turn Dirty (pending housekeeping inspection) once the End Date has passed.'
                : 'Leave End Date blank for an open-ended block — the room stays blocked until unblocked manually.'}
              {' '}This room will not be available for new bookings or check-ins until it is unblocked.
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={1.25}>
            <Box sx={{ p: 1.5, bgcolor: alpha(STATUS[getStatusKey(room)].color, 0.06), borderRadius: 2, border: `1px solid ${alpha(STATUS[getStatusKey(room)].color, 0.18)}` }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason on file</Typography>
                {room.maintenanceCategory && (
                  <Chip size="small" label={room.maintenanceCategory}
                    sx={{ fontWeight: 700, fontSize: 10.5, height: 20, bgcolor: STATUS[getStatusKey(room)].color, color: '#fff' }} />
                )}
              </Stack>
              <Typography sx={{ fontSize: 13, mt: 0.3 }}>{room.maintenanceRemark || '—'}</Typography>
            </Box>

            {/* Always shown (not just when dates exist) — a room blocked before this feature
                was added genuinely has no window on file, and saying so explicitly reads better
                than the section silently not appearing (2026-07-09). */}
            <Box sx={{ p: 1.5, bgcolor: alpha('#7c3aed', 0.06), borderRadius: 2, border: `1px solid ${alpha('#7c3aed', 0.18)}` }}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <DateRangeRoundedIcon sx={{ fontSize: 16, color: '#7c3aed' }} />
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Block Window</Typography>
              </Stack>
              {room.maintenanceStartDate || room.maintenanceEndDate ? (
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75 }}>
                  <Chip
                    size="small"
                    label={room.maintenanceStartDate ? new Date(room.maintenanceStartDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                    sx={{ fontWeight: 700, fontSize: 11.5, bgcolor: '#fff', border: `1px solid ${alpha('#7c3aed', 0.3)}`, color: '#5b21b6' }}
                  />
                  <Typography sx={{ color: 'text.disabled', fontSize: 13 }}>→</Typography>
                  <Chip
                    size="small"
                    label={room.maintenanceEndDate ? new Date(room.maintenanceEndDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Open-ended'}
                    sx={{
                      fontWeight: 700, fontSize: 11.5, color: room.maintenanceEndDate ? '#5b21b6' : '#92400e',
                      bgcolor: room.maintenanceEndDate ? '#fff' : alpha('#f59e0b', 0.12),
                      border: `1px solid ${room.maintenanceEndDate ? alpha('#7c3aed', 0.3) : alpha('#f59e0b', 0.35)}`,
                    }}
                  />
                  {room.maintenanceEndDate && (() => {
                    const daysLeft = Math.ceil((new Date(room.maintenanceEndDate) - new Date()) / 86400000);
                    return daysLeft >= 0 ? (
                      <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 600 }}>
                        ({daysLeft === 0 ? 'ends today' : `${daysLeft}d left`})
                      </Typography>
                    ) : null;
                  })()}
                </Stack>
              ) : (
                <Typography sx={{ fontSize: 12, color: 'text.disabled', mt: 0.5 }}>
                  Not recorded — this room was blocked before dates were tracked.
                </Typography>
              )}
            </Box>

            <Typography variant="body2" color="text.secondary">
              This will set Room {room.roomNumber} to Dirty, pending a housekeeping inspection
              before it's available again.
            </Typography>
          </Stack>
        )}
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 2.5 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button onClick={onClose} color="secondary" sx={{ borderRadius: 2 }} disabled={busy}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={busy || (isMarking && (!remark.trim() || dateRangeInvalid))}
          startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <BuildRoundedIcon />}
          sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #546e7a 0%, #78909c 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
        >
          {busy ? 'Saving…' : isMarking ? 'Block Room' : 'Unblock Room'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ─── Main dashboard ───────────────────────────────────────────────────────────
export default function HotelDashboard() {
  const dispatch = useDispatch();
  const { user } = useAuth();
  // Undo Bill Printed (2026-09-04, agent.md) — server-enforced Super Admin only
  // (hotelMasterRoutes.js); this client-side check only controls whether the menu item renders.
  const isSuperAdmin = ['super admin', 'super-admin', 'admin'].includes(normalizeRole(user?.role));
  const rooms          = useSelector((s) => s.hotel.rooms);
  const mutating       = useSelector((s) => s.hotel.mutating);
  const currentBooking = useSelector((s) => s.hotel.currentBooking);
  const bookings       = useSelector((s) => s.hotel.bookings);
  const bookingsLoading = useSelector((s) => s.hotel.loading);

  // mergeInProgress (2026-09-26 fix) — was `!!currentBooking?.mergeBillSession?.billNo`, only ever
  // true for the PRIMARY booking of a merge (mergeBillSession is only ever saved onto the primary's
  // own booking doc, saveHotelMergeBillSession). A SECONDARY room merged into another booking (e.g.
  // 602 merged into 601) never carries that field on its own booking, so its dashboard view had no
  // way to know it was mid-merge — its own independent "Make Bill" stayed fully open and could draw
  // a second, duplicate bill number for the same stay (confirmed live, Sofynex demo 601+602).
  // Now also true when ANY other checked-in booking's mergeBillSession lists this one in its
  // selectedIds — same live-derived approach as accrualEntries elsewhere in this module, no new
  // schema field/dual-write to keep in sync.
  const mergeInProgress = useMemo(() => {
    if (!currentBooking?._id) return false;
    if (currentBooking?.mergeBillSession?.billNo) return true;
    const selfId = String(currentBooking._id);
    return bookings.some((b) =>
      String(b._id) !== selfId
      && b.mergeBillSession?.billNo
      && Array.isArray(b.mergeBillSession?.selectedIds)
      && b.mergeBillSession.selectedIds.some((id) => String(id) === selfId)
    );
  }, [currentBooking, bookings]);

  const [filterFloor,  setFilterFloor]  = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType,   setFilterType]   = useState('All');
  const [sortMode,     setSortMode]     = useState('serial');
  // PNR / Res. ID search (2026-09-28, agent.md) — WBTDCL's own term for a reservation's booking
  // reference; matches this app's existing resId (falls back to bookingNo for a booking that
  // predates resId, agent.md §8) rather than introducing a second, WBTDCL-only field for the
  // same concept.
  const [pnrQuery,      setPnrQuery]      = useState('');
  const [assignOpen,    setAssignOpen]    = useState(false);
  const [assignBooking, setAssignBooking] = useState(null);
  const [assignRawBooking, setAssignRawBooking] = useState(null);
  const [filtersOpen,  setFiltersOpen]  = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [bookingError, setBookingError] = useState(null);
  const [roomsError,   setRoomsError]   = useState(null);
  const [bookingOpen,  setBookingOpen]  = useState(false);
  const [opsOpen,      setOpsOpen]      = useState(false);
  const [opsRoom,      setOpsRoom]      = useState(null);
  const [houseOpen,    setHouseOpen]    = useState(false);
  const [houseRoom,    setHouseRoom]    = useState(null);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceRoom, setMaintenanceRoom] = useState(null);
  const [billOpen,     setBillOpen]     = useState(false);
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — "Reprint Final Bill" opens the SAME resume
  // flow as "Make Bill"/"Payment" but lands on the Final Bill/print step (index 2) instead of
  // straight on Payment (index 3), since that's the step with the actual Print button. null means
  // "use the normal resume-to-Payment default" — only set right before opening for a reprint.
  const [billResumeStepOverride, setBillResumeStepOverride] = useState(null);
  const [editOpen,     setEditOpen]     = useState(false);
  const [addRoomOpen,  setAddRoomOpen]  = useState(false);
  const [cancelOpen,      setCancelOpen]      = useState(false);
  const [changeGuestOpen, setChangeGuestOpen] = useState(false);
  const [docOpen,         setDocOpen]         = useState(false);
  const [printOpen,       setPrintOpen]       = useState(false);
  const [transferOpen,        setTransferOpen]        = useState(false);
  // Which mode the Transfer Room dialog opens into — set by whichever of the two Operations tiles
  // (Shift Room / Transfer Room) was actually clicked; see the dialog's own initialMode prop.
  const [transferMode,        setTransferMode]        = useState('shift');
  const [otherServicesOpen,   setOtherServicesOpen]   = useState(false);
  const [itemRequestOpen,     setItemRequestOpen]     = useState(false);
  const [quickResOpen,        setQuickResOpen]        = useState(false);
  const [walkInServicesOpen,  setWalkInServicesOpen]  = useState(false);
  const [guestAccOpen,        setGuestAccOpen]        = useState(false);
  const [splitOpen,           setSplitOpen]           = useState(false);
  const [mergeOpen,           setMergeOpen]           = useState(false);
  const [earlyCheckoutOpen,   setEarlyCheckoutOpen]   = useState(false);

  // Tenant DB connections are opened lazily per-process (server/config/tenantDb.js) and get
  // wiped on every deploy/restart — so the first request right after a deploy can hit a
  // transient reconnect failure. Without .catch() here that failure was silently swallowed:
  // `rooms` stayed `[]` forever with no error shown and no way to recover short of a hard
  // refresh. Track it locally so the empty-grid state can distinguish "no rooms" from "failed
  // to load" and offer a retry instead of looking permanently broken.
  const loadRooms = () => {
    setRoomsError(null);
    dispatch(fetchRooms()).unwrap().catch((e) => setRoomsError(e?.message || 'Failed to load rooms'));
  };
  useEffect(() => { loadRooms(); }, [dispatch]);

  // List-style views (Guest List / Today's Arrivals / Today's Departures) only need booking data
  // while actually selected — the room grid views never touch `bookings`. Arrivals/Departures each
  // span two statuses (reservation+checkedIn, checkedIn+checkedOut) and the server's getBookings
  // only accepts a single status filter, so — same as FutureBookingReport — fetch everything active
  // and filter by date/status client-side below.
  useEffect(() => {
    if (sortMode === 'guest') dispatch(fetchBookings({ status: 'checkedIn' }));
    else if (sortMode === 'arrivals' || sortMode === 'departures' || sortMode === 'pnr') dispatch(fetchBookings({}));
  }, [sortMode, dispatch]);

  // Wraps fetchCurrentBooking with error handling that was previously missing entirely: a
  // failed fetch (e.g. transient tenant-DB reconnect right after a deploy — see tenantDb.js
  // pool comment) used to leave `currentBooking` null forever with the info panel stuck on
  // its spinner, since RoomInfoPanel had no way to distinguish "still loading" from "failed".
  // Always resolves (never throws) so every call site stays a plain unhandled-rejection-free
  // fire-and-forget or await.
  async function loadCurrentBooking(roomId) {
    setBookingError(null);
    try {
      return await dispatch(fetchCurrentBooking(roomId)).unwrap();
    } catch (e) {
      const message = e?.message || 'Failed to load booking';
      setBookingError(message);
      dispatch(openSnackbar({ open: true, message, severity: 'error' }));
      return null;
    }
  }

  function handleRetryBooking() {
    if (selectedRoom) loadCurrentBooking(selectedRoom._id);
  }

  async function handleRoomClick(room) {
    setSelectedRoom(room);
    if (room.status === 'vacant') {
      dispatch(clearCurrentBooking());
      setBookingOpen(true);
    } else if (room.status === 'dirty') {
      // Item Check (consumed/charged inventory) now happens at checkout, before the room
      // ever goes dirty — so a dirty room just needs a plain housekeeping confirmation.
      dispatch(clearCurrentBooking());
      setHouseRoom(room);
      setHouseOpen(true);
    } else if (room.status === 'reserved') {
      loadCurrentBooking(room._id);
    } else if (room.status === 'maintenance') {
      // No booking to fetch — a maintenance room has no active guest/reservation. Clicking it
      // opens the same dialog used to mark it, now in "remove maintenance" mode.
      setMaintenanceRoom(room);
      setMaintenanceOpen(true);
    } else if (['occupied', 'checkout'].includes(room.status)) {
      // Clear stale booking immediately so the info panel shows a spinner
      // instead of a previous room's data while the new fetch is in flight.
      dispatch(clearCurrentBooking());
      // Keep the CLICKED room in selectedRoom so the info panel always shows
      // Room 304 when Room 304 is clicked (not the primary Room 301).
      // The ops panel still uses the PRIMARY room for all billing/checkout actions.
      setSelectedRoom(room);
      const result = await loadCurrentBooking(room._id);
      if (result) {
        const primaryRoom = result?.room || room;
        setOpsRoom(primaryRoom);
        // Split Bill bypass fix (2026-08-13, agent.md) — mirrors the same fix in Restaurant's
        // RestaurantTablesPOSModule.jsx: a booking with a saved, not-yet-completed split session
        // must not be reachable via the Room Operations panel, where staff could pick "Make Bill"
        // and complete a normal checkout while the split session sits stale/incomplete, silently
        // orphaning drawn bill numbers and paid-portion state. Route straight into Split Bill
        // instead — it reads booking.splitBillSession itself via the `booking={currentBooking}`
        // prop, already fresh from the loadCurrentBooking() just above (no separate refetch
        // needed here, unlike Restaurant's equivalent, since this fetch already happened first).
        if (result?.splitBillSession) {
          setSplitOpen(true);
        } else {
          setOpsOpen(true);
        }
      }
    }
  }

  async function handleMarkVacant() {
    if (!houseRoom) return;
    try {
      await dispatch(updateRoomStatusEntry({ id: houseRoom._id, status: 'vacant' })).unwrap();
      dispatch(openSnackbar({ open: true, message: `Room ${houseRoom.roomNumber} marked as Vacant Clean`, severity: 'success' }));
      setHouseOpen(false);
      setHouseRoom(null);
      setSelectedRoom(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to update room status', severity: 'error' }));
    }
  }

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  const today10 = new Date().toISOString().slice(0, 10);

  // Guest List rows — same shape/logic as CompanyInHouseReport.jsx's ROWS (agent.md §3).
  const guestRows = useMemo(() => bookings.map((b) => {
    const bookingRooms = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
    const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : '';
    return {
      id: b._id,
      roomNumbers: bookingRooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—',
      guest: b.guestName || '—',
      arrival: b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : '',
      departure,
      isDueOut: departure === today10,
    };
  }), [bookings, today10]);

  // Today's Arrivals — reservations expected today, plus already-checked-in guests who arrived
  // today (so the report stays meaningful throughout the day rather than emptying out at check-in).
  // Cancelled/No Show bookings are excluded — they never arrived.
  const arrivalRows = useMemo(() => bookings
    .filter((b) => ['reservation', 'checkedIn'].includes(b.status))
    .filter((b) => b.arrivalDate && String(b.arrivalDate).slice(0, 10) === today10)
    .map((b) => ({
      id:          b._id,
      // External reference (bulk import) → internal standard-format booking number
      // (nextBookingNo(), e.g. "BK/25-26/001") → Mongo id as an absolute last resort. Same
      // priority chain as BookingRegisterReport.jsx's orderNo.
      resId:       b.resId || b.bookingNo || b._id,
      guest:       b.guestName || '—',
      roomType:    b.categorySelections?.length > 1
        ? b.categorySelections.map((cs) => `${cs.roomCategory?.name || '?'} ×${cs.count}`).join(', ')
        : b.room?.roomCategory?.name || b.roomCategory?.name || b.categorySelections?.[0]?.roomCategory?.name || '—',
      rooms:       b.roomCount || 1,
      arrivalTime: b.arrivalTime || '',
      advance:     b.advanceAmount || 0,
      advancePaymentMethod: b.advancePaymentMethod || '',
      arrived:     b.status === 'checkedIn',
    })), [bookings, today10]);

  // Today's Departures — checked-in guests due out today, plus already-checked-out guests whose
  // departure was today (so the report stays meaningful after checkout, not just before it).
  const departureRows = useMemo(() => bookings
    .filter((b) => ['checkedIn', 'checkedOut'].includes(b.status))
    .filter((b) => b.departureDate && String(b.departureDate).slice(0, 10) === today10)
    .map((b) => {
      const bookingRooms = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
      return {
        id:           b._id,
        roomNumbers:  bookingRooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—',
        guest:        b.guestName || '—',
        arrival:      b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '',
        departure:    b.departureDate ? String(b.departureDate).slice(0, 10) : '',
        checkedOut:   b.status === 'checkedOut',
      };
    }), [bookings, today10]);

  const floors = useMemo(() => ['All', ...new Set(rooms.map((r) => r.floor?.floorName || '—'))],         [rooms]);
  const types  = useMemo(() => ['All', ...new Set(rooms.map((r) => r.roomCategory?.name || '—'))], [rooms]);

  const activeFilterCount =
    (filterFloor  !== 'All' ? 1 : 0) +
    (filterStatus !== 'All' ? 1 : 0) +
    (filterType   !== 'All' ? 1 : 0);

  const counts = useMemo(() => {
    const c = { total: rooms.length };
    Object.keys(STATUS).forEach((k) => { c[k] = rooms.filter((r) => getStatusKey(r) === k).length; });
    return c;
  }, [rooms]);

  const filtered = useMemo(() => rooms.filter((r) => {
    if (filterFloor  !== 'All' && (r.floor?.floorName    || '—') !== filterFloor)  return false;
    if (filterStatus !== 'All' && getStatusKey(r)                 !== filterStatus) return false;
    if (filterType   !== 'All' && (r.roomCategory?.name  || '—') !== filterType)   return false;
    return true;
  }), [rooms, filterFloor, filterStatus, filterType]);

  const grouped = useMemo(() => {
    const map = {};
    filtered.forEach((r) => {
      const key = sortMode === 'serial'
        ? (r.floor?.floorName   || '—')
        : (r.roomCategory?.name || '—');
      if (!map[key]) map[key] = [];
      map[key].push(r);
    });
    Object.keys(map).forEach((k) => {
      map[k].sort((a, b) => {
        const na = parseInt(a.roomNumber, 10);
        const nb = parseInt(b.roomNumber, 10);
        if (isNaN(na) && isNaN(nb)) return a.roomNumber.localeCompare(b.roomNumber);
        if (isNaN(na)) return 1;
        if (isNaN(nb)) return -1;
        return na - nb;
      });
    });
    return map;
  }, [filtered, sortMode]);

  const sortedKeys = useMemo(() => {
    const keys = Object.keys(grouped);
    if (sortMode === 'serial') {
      return keys.sort((a, b) => {
        const ai = FLOOR_ORDER.indexOf(a);
        const bi = FLOOR_ORDER.indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b);
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      });
    }
    return keys.sort();
  }, [grouped, sortMode]);

  function clearFilters() {
    setFilterFloor('All');
    setFilterStatus('All');
    setFilterType('All');
  }

  // The room-grid-only toolbar (floor/category/status filters + colour legend) doesn't apply to
  // any of the flat list-style views.
  const isListView = sortMode === 'guest' || sortMode === 'arrivals' || sortMode === 'departures' || sortMode === 'pnr';

  // PNR / Res. ID search results — client-side filter over the already-loaded bookings (same
  // source the floor grid/other list views already read), only computed once a query is typed
  // so switching into this mode doesn't dump every booking on screen at once.
  const pnrResults = useMemo(() => {
    const q = pnrQuery.trim().toLowerCase();
    if (!q) return [];
    return (bookings || []).filter((b) =>
      String(b.resId || '').toLowerCase().includes(q) || String(b.bookingNo || '').toLowerCase().includes(q)
    );
  }, [pnrQuery, bookings]);

  return (
    <Box sx={{ borderRadius: 3, border: '1px solid', borderColor: 'divider', boxShadow: '0 2px 16px rgba(0,0,0,0.07)' }}>

      {/* ── Full-width gradient header ── */}
      <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 2.5, py: 2, borderRadius: '12px 12px 0 0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5}>
          <Box>
            <Typography sx={{ fontSize: 20, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Room Status Board</Typography>
            <Typography sx={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)', mt: 0.35 }}>{today}</Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'flex-start', sm: 'center' }}>
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.6 }}>
              <Chip label={`${counts.total} Total`}
                sx={{ bgcolor: 'rgba(255,255,255,0.18)', color: '#fff', fontWeight: 700, fontSize: 11, height: 26 }} />
              {Object.entries(STATUS).map(([key, s]) =>
                counts[key] > 0 && (
                  <Chip key={key} label={`${counts[key]} ${s.label}`}
                    sx={{ bgcolor: alpha(s.color, 0.85), color: '#fff', fontWeight: 700, fontSize: 10.5, height: 26 }} />
                )
              )}
            </Stack>
            <Button
              size="small"
              variant="contained"
              startIcon={<EventAvailableRoundedIcon />}
              onClick={() => setQuickResOpen(true)}
              sx={{
                fontWeight: 700, fontSize: 12, borderRadius: 2, textTransform: 'none',
                bgcolor: 'rgba(255,255,255,0.18)', color: '#fff',
                border: '1.5px solid rgba(255,255,255,0.35)',
                boxShadow: 'none',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.28)', boxShadow: 'none' },
                whiteSpace: 'nowrap',
              }}
            >
              Quick Reservation
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<MiscellaneousServicesRoundedIcon />}
              onClick={() => setWalkInServicesOpen(true)}
              sx={{
                fontWeight: 700, fontSize: 12, borderRadius: 2, textTransform: 'none',
                bgcolor: 'rgba(255,255,255,0.18)', color: '#fff',
                border: '1.5px solid rgba(255,255,255,0.35)',
                boxShadow: 'none',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.28)', boxShadow: 'none' },
                whiteSpace: 'nowrap',
              }}
            >
              Other Services
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* ── Content area: room grid (left) + info panel (right) ── */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start' }}>

        {/* ── LEFT: filter toolbar + legend + room grid ── */}
        <Box sx={{ flex: 1, minWidth: 0 }}>

          {/* Single-line compact filter toolbar */}
          <Box sx={{ px: 2.5, py: 1.1, display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap', borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'grey.50' }}>
            <ToggleButtonGroup value={sortMode} exclusive onChange={(_, v) => v && setSortMode(v)} size="small">
              <ToggleButton value="serial"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4 }}>
                By Floor
              </ToggleButton>
              <ToggleButton value="category"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4 }}>
                By Category
              </ToggleButton>
              <ToggleButton value="guest"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4 }}>
                Guest List
              </ToggleButton>
              <ToggleButton value="arrivals"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4 }}>
                Today's Arrivals
              </ToggleButton>
              <ToggleButton value="departures"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4 }}>
                Today's Departures
              </ToggleButton>
              {/* PNR / Res. ID Search (2026-09-28, agent.md) — find a future reservation by its
                  booking reference (WBTDCL's own term for it — this app's existing resId, falling
                  back to bookingNo) and assign/re-assign a room for it, without going through
                  Future Booking Report first. */}
              <ToggleButton value="pnr"
                sx={{ fontSize: 11, fontWeight: 600, py: 0.45, px: 1.5, textTransform: 'none', lineHeight: 1.4, gap: 0.5 }}>
                <SearchRoundedIcon sx={{ fontSize: 15 }} /> PNR / Res. ID
              </ToggleButton>
            </ToggleButtonGroup>

            {!isListView && (
              <>
                <Divider orientation="vertical" flexItem />

                {filterFloor !== 'All' && (
                  <Chip size="small" label={`Floor: ${filterFloor}`}
                    onDelete={() => setFilterFloor('All')} color="primary"
                    sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
                )}
                {filterType !== 'All' && (
                  <Chip size="small" label={`Category: ${filterType}`}
                    onDelete={() => setFilterType('All')} color="secondary"
                    sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
                )}
                {filterStatus !== 'All' && (
                  <Chip size="small" label={STATUS[filterStatus]?.label}
                    onDelete={() => setFilterStatus('All')}
                    sx={{
                      fontWeight: 600, fontSize: 11, height: 26,
                      bgcolor: STATUS[filterStatus]?.color, color: '#fff',
                      '& .MuiChip-deleteIcon': { color: 'rgba(255,255,255,0.7)', '&:hover': { color: '#fff' } }
                    }} />
                )}
                {activeFilterCount > 0 && (
                  <Button size="small" color="error" variant="text" onClick={clearFilters}
                    sx={{ fontSize: 11, fontWeight: 600, px: 0.75, py: 0, minWidth: 0 }}>
                    Clear all
                  </Button>
                )}

                <Box sx={{ flex: 1 }} />

                <Button
                  size="small"
                  startIcon={<TuneRoundedIcon sx={{ fontSize: '15px !important' }} />}
                  endIcon={filtersOpen ? <ExpandLessRoundedIcon sx={{ fontSize: '14px !important' }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: '14px !important' }} />}
                  onClick={() => setFiltersOpen((v) => !v)}
                  variant={filtersOpen ? 'contained' : 'outlined'}
                  color={activeFilterCount > 0 && !filtersOpen ? 'primary' : 'inherit'}
                  sx={{ fontSize: 11, fontWeight: 600, borderRadius: 2, textTransform: 'none', py: 0.45, px: 1.5 }}
                >
                  {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
                </Button>
              </>
            )}
          </Box>

          {/* Collapsible filter panel */}
          {!isListView && (
            <Collapse in={filtersOpen}>
              <Box sx={{ px: 2.5, pt: 1.5, pb: 1.75, borderBottom: '1px solid', borderColor: 'divider', bgcolor: '#f7f8ff' }}>
                <Stack spacing={1.25}>
                  {sortMode === 'serial' && (
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                      <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', minWidth: 64 }}>Floor</Typography>
                      {floors.map((f) => (
                        <Chip key={f} size="small" label={f}
                          variant={filterFloor === f ? 'filled' : 'outlined'}
                          color={filterFloor === f ? 'primary' : 'default'}
                          onClick={() => setFilterFloor(f)}
                          sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
                      ))}
                    </Stack>
                  )}
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', minWidth: 64 }}>Category</Typography>
                    {types.map((t) => (
                      <Chip key={t} size="small" label={t}
                        variant={filterType === t ? 'filled' : 'outlined'}
                        color={filterType === t ? 'secondary' : 'default'}
                        onClick={() => setFilterType(t)}
                        sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
                    ))}
                  </Stack>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', minWidth: 64 }}>Status</Typography>
                    <Chip size="small" label="All" onClick={() => setFilterStatus('All')}
                      sx={{ fontWeight: 600, fontSize: 11, height: 26, ...(filterStatus === 'All' && { bgcolor: '#455a64', color: '#fff' }) }} />
                    {Object.entries(STATUS).map(([key, s]) => (
                      <Chip key={key} size="small" label={`${s.label} (${counts[key]})`}
                        onClick={() => setFilterStatus(filterStatus === key ? 'All' : key)}
                        sx={{
                          fontWeight: 600, fontSize: 11, height: 26,
                          border: '1.5px solid', borderColor: s.color,
                          color: filterStatus === key ? '#fff' : s.color,
                          ...(filterStatus === key && { bgcolor: s.color }),
                          '&:hover': { bgcolor: alpha(s.color, 0.1) }
                        }} />
                    ))}
                  </Stack>
                </Stack>
              </Box>
            </Collapse>
          )}

          {/* Compact colour legend */}
          {!isListView && (
            <Box sx={{ px: 2.5, py: 0.8, display: 'flex', flexWrap: 'wrap', gap: 2, bgcolor: 'grey.50', borderBottom: '1px solid', borderColor: 'divider' }}>
              {Object.values(STATUS).map((s) => (
                <Stack key={s.code} direction="row" spacing={0.6} alignItems="center">
                  <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: s.color, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>
                    {s.code} — {s.label}
                  </Typography>
                </Stack>
              ))}
            </Box>
          )}

          {/* Room grid / Guest List */}
          <Box sx={{ p: 2.5 }}>
            {sortMode === 'guest' ? (
              <GuestListTable rows={guestRows} loading={bookingsLoading} />
            ) : sortMode === 'arrivals' ? (
              <TodayArrivalsTable rows={arrivalRows} loading={bookingsLoading} />
            ) : sortMode === 'departures' ? (
              <TodayDeparturesTable rows={departureRows} loading={bookingsLoading} />
            ) : sortMode === 'pnr' ? (
              <PnrSearchPanel
                query={pnrQuery}
                onQueryChange={setPnrQuery}
                results={pnrResults}
                loading={bookingsLoading}
                onAssignRoom={(raw) => {
                  setAssignBooking({
                    guest:    raw.guestName,
                    arrival:  raw.arrivalDate ? String(raw.arrivalDate).slice(0, 10) : '',
                    departure: raw.departureDate ? String(raw.departureDate).slice(0, 10) : '',
                    rooms:    raw.roomCount || 1,
                    pax:      raw.pax || 1,
                    advance:  Number(raw.advanceAmount) || 0,
                  });
                  setAssignRawBooking(raw);
                  setAssignOpen(true);
                }}
              />
            ) : sortedKeys.length === 0 && rooms.length === 0 && roomsError ? (
              // Distinct from the "filters matched nothing" case below — this means the initial
              // room fetch itself failed (e.g. transient tenant-DB reconnect after a deploy).
              // Previously this looked identical to "no rooms configured" with no way to recover
              // short of a hard refresh.
              <Box sx={{ py: 8, textAlign: 'center' }}>
                <BedRoundedIcon sx={{ fontSize: 52, color: '#c62828', mb: 1.5 }} />
                <Typography variant="h4" color="error">Failed to load rooms</Typography>
                <Typography variant="body2" color="text.disabled" sx={{ mt: 0.5, mb: 2 }}>{roomsError}</Typography>
                <Button variant="outlined" size="small" onClick={loadRooms}
                  sx={{ fontWeight: 700, borderRadius: 1.5, textTransform: 'none' }}>
                  Retry
                </Button>
              </Box>
            ) : sortedKeys.length === 0 ? (
              <Box sx={{ py: 8, textAlign: 'center' }}>
                <BedRoundedIcon sx={{ fontSize: 52, color: 'text.disabled', mb: 1.5 }} />
                <Typography variant="h4" color="text.secondary">No rooms match the selected filters</Typography>
                <Typography variant="body2" color="text.disabled" sx={{ mt: 0.5 }}>
                  Try changing the floor, category, or status filter.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={2.25}>
                {sortedKeys.map((key) => (
                  <RoomSection
                    key={key} title={key} rooms={grouped[key]}
                    selectedId={selectedRoom?._id}
                    onRoomClick={handleRoomClick}
                    onToggleMaintenance={(room) => { setMaintenanceRoom(room); setMaintenanceOpen(true); }}
                  />
                ))}
              </Stack>
            )}
          </Box>
        </Box>

        {/* ── RIGHT: info panel — shown for non-vacant rooms only; vacant rooms open booking dialog directly ── */}
        {selectedRoom && selectedRoom.status !== 'vacant' && (
          <RoomInfoPanel
            room={selectedRoom}
            booking={currentBooking}
            bookingError={bookingError}
            onRetryBooking={handleRetryBooking}
            counts={counts}
            onClose={() => { setSelectedRoom(null); setBookingError(null); dispatch(clearCurrentBooking()); }}
            onBookNow={selectedRoom?.status === 'reserved' ? () => { setBookingOpen(true); } : undefined}
            onManageReservation={selectedRoom?.status === 'reserved' ? () => { setOpsRoom(selectedRoom); setOpsOpen(true); } : undefined}
          />
        )}
      </Box>

      {/* ── Booking dialog (vacant rooms only) ── */}
      <HotelRoomBookingDialog
        open={bookingOpen}
        room={selectedRoom}
        onClose={() => { setBookingOpen(false); setSelectedRoom(null); }}
        onSave={() => { setBookingOpen(false); setSelectedRoom(null); }}
      />

      {/* ── Operations dialog (occupied / reserved / checkout) ── */}
      <RoomOpsDialog
        open={opsOpen}
        room={opsRoom}
        displayRoom={selectedRoom}
        onClose={() => setOpsOpen(false)}
        onMakeBill={() => { setOpsOpen(false); setBillResumeStepOverride(null); setBillOpen(true); }}
        onReprintFinalBill={() => { setOpsOpen(false); setBillResumeStepOverride(2); setBillOpen(true); }}
        onEditRoom={() => { setOpsOpen(false); setEditOpen(true); }}
        onAddRoom={() => { setOpsOpen(false); setAddRoomOpen(true); }}
        onCancelRoom={() => { setOpsOpen(false); setCancelOpen(true); }}
        onChangeGuest={() => { setOpsOpen(false); setChangeGuestOpen(true); }}
        onGuestAccounts={() => { setOpsOpen(false); setGuestAccOpen(true); }}
        onDocInfo={() => { setOpsOpen(false); setDocOpen(true); }}
        onPrintReceipt={() => { setOpsOpen(false); setPrintOpen(true); }}
        onOtherServices={() => { setOpsOpen(false); setOtherServicesOpen(true); }}
        onAddInventoryItem={() => { setOpsOpen(false); setItemRequestOpen(true); }}
        onShiftRoom={() => { setOpsOpen(false); setTransferMode('shift'); setTransferOpen(true); }}
        onTransferRoom={() => { setOpsOpen(false); setTransferMode('transfer'); setTransferOpen(true); }}
        onSplitBill={() => { setOpsOpen(false); setSplitOpen(true); }}
        onMergeBill={() => { setOpsOpen(false); setMergeOpen(true); }}
        onEarlyCheckout={() => { setOpsOpen(false); setEarlyCheckoutOpen(true); }}
        isSuperAdmin={isSuperAdmin}
        // Sinclairs point 35 — a Merge Bill print now marks rooms "Printed"; the merge must stay
        // resumable (to take payment) for a non-Company-Admin while its session is in progress.
        // (2026-09-26) Now derived live off the full bookings list — true for primary AND every
        // secondary room in the merge, see mergeInProgress's own comment above.
        mergeInProgress={mergeInProgress}
        onUndoBillPrinted={() => {
          setOpsOpen(false);
          if (currentBooking?._id) {
            dispatch(clearHotelBillPrintedEntry({ bookingId: currentBooking._id, roomId: opsRoom?._id }));
          }
        }}
      />

      {/* ── Early Checkout dialog ── */}
      <HotelEarlyCheckoutDialog
        open={earlyCheckoutOpen}
        booking={currentBooking}
        room={opsRoom}
        onClose={() => setEarlyCheckoutOpen(false)}
        onSaved={() => {
          setEarlyCheckoutOpen(false);
          if (opsRoom) dispatch(fetchCurrentBooking(opsRoom._id));
          // Straight into Make Bill (2026-07-12) — the guest is departing right now, so requiring
          // a second Room Operations → Make Bill click after confirming was pure friction.
          setBillOpen(true);
        }}
      />

      {/* ── PNR / Res. ID Search → Assign Room dialog (2026-09-28, agent.md) — same dialog
          FutureBookingReport.jsx/NoShowReport.jsx/ForecastReport.jsx already use. ── */}
      <AssignRoomDialog
        open={assignOpen}
        booking={assignBooking}
        rawBooking={assignRawBooking}
        allRooms={rooms}
        onClose={() => setAssignOpen(false)}
        onCheckedIn={() => {
          setAssignOpen(false);
          dispatch(fetchRooms());
          dispatch(fetchBookings({}));
        }}
      />

      {/* ── Split Bill dialog (Split Billing ↔ Order Split by Room toggle) ── */}
      <HotelSplitDialog
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
        onApply={() => { setSplitOpen(false); }}
        room={opsRoom}
        booking={currentBooking}
      />

      {/* ── Merge Bill dialog ── */}
      <HotelMergeBillDialog
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        room={opsRoom}
        booking={currentBooking}
        displayRoom={selectedRoom}
      />

      {/* ── Cancel Room dialog ── */}
      <HotelCancelRoomDialog
        open={cancelOpen}
        booking={currentBooking}
        onClose={() => setCancelOpen(false)}
        onCancelled={() => {
          setCancelOpen(false);
          setOpsOpen(false);
          setSelectedRoom(null);
          setOpsRoom(null);
          dispatch(clearCurrentBooking());
        }}
      />

      {/* ── Change Guest Info dialog ── */}
      <HotelChangeGuestDialog
        open={changeGuestOpen}
        booking={currentBooking}
        room={opsRoom}
        onClose={() => setChangeGuestOpen(false)}
        onSaved={() => {
          setChangeGuestOpen(false);
          if (opsRoom) dispatch(fetchCurrentBooking(opsRoom._id));
        }}
      />

      {/* ── Add Inventory Item dialog (mid-stay guest request, 2026-11-18) ── */}
      <GuestItemRequestDialog
        open={itemRequestOpen}
        room={opsRoom}
        booking={currentBooking}
        onClose={() => setItemRequestOpen(false)}
        onSaved={() => setItemRequestOpen(false)}
      />

      {/* ── Other Services dialog ── */}
      <HotelOtherServicesDialog
        open={otherServicesOpen}
        booking={currentBooking}
        displayRoom={selectedRoom}
        onClose={() => setOtherServicesOpen(false)}
        onSaved={() => { setOtherServicesOpen(false); if (opsRoom) dispatch(fetchCurrentBooking(opsRoom._id)); }}
      />

      {/* ── Transfer Room dialog ── */}
      <HotelTransferRoomDialog
        open={transferOpen}
        initialMode={transferMode}
        booking={currentBooking}
        room={opsRoom}
        displayRoom={selectedRoom}
        onClose={() => setTransferOpen(false)}
        onTransferred={() => {
          setTransferOpen(false);
          setOpsOpen(false);
          setSelectedRoom(null);
          setOpsRoom(null);
          dispatch(clearCurrentBooking());
        }}
      />

      {/* ── Quick Reservation dialog ── */}
      <HotelQuickReservationDialog
        open={quickResOpen}
        onClose={() => setQuickResOpen(false)}
        onSaved={() => setQuickResOpen(false)}
      />

      {/* ── Walk-in Services dialog ── */}
      <HotelWalkInServicesDialog
        open={walkInServicesOpen}
        onClose={() => setWalkInServicesOpen(false)}
        onSaved={() => setWalkInServicesOpen(false)}
      />

      {/* ── Document Info dialog ── */}
      <HotelDocumentDialog
        open={docOpen}
        booking={currentBooking}
        room={opsRoom}
        onClose={() => setDocOpen(false)}
        onSaved={() => {
          setDocOpen(false);
          if (opsRoom) dispatch(fetchCurrentBooking(opsRoom._id));
        }}
      />

      {/* ── Print Registration Card dialog ── */}
      <HotelPrintReceiptDialog
        open={printOpen}
        booking={currentBooking}
        room={opsRoom}
        onClose={() => setPrintOpen(false)}
      />

      {/* ── Add / Link Room dialog ── */}
      <HotelAddRoomDialog
        open={addRoomOpen}
        booking={currentBooking}
        sourceRoom={opsRoom}
        onClose={() => setAddRoomOpen(false)}
        onSaved={() => { setAddRoomOpen(false); setSelectedRoom(null); dispatch(clearCurrentBooking()); }}
      />

      {/* ── Edit booking dialog ── */}
      <HotelEditBookingDialog
        open={editOpen}
        room={opsRoom}
        displayRoom={selectedRoom}
        booking={currentBooking}
        onClose={() => setEditOpen(false)}
        onSaved={() => { setEditOpen(false); setSelectedRoom(null); dispatch(clearCurrentBooking()); }}
      />

      {/* ── Billing dialog ── */}
      <HotelBillingDialog
        open={billOpen}
        room={opsRoom}
        booking={currentBooking}
        onClose={() => { setBillOpen(false); setBillResumeStepOverride(null); }}
        // Resume support (brain.md §27, extended §65) — if this booking's Final Bill was already
        // printed (billDraft.savedAt set) before the dialog was closed with X, reopen it straight
        // on the Payment step (index 3). Otherwise, if only Item Check was completed
        // (billDraft.itemCheckSubmitted, no savedAt yet — a real, non-idempotent mutation already
        // happened but the bill wasn't printed), resume at step 2 (Bill Review) instead of step 0,
        // so Item Check is never silently re-run and double-deducts inventory/double-appends
        // Other Services. billResumeStepOverride (2026-09-11, agent.md) — set to 2 by "Reprint
        // Final Bill" so it lands on the print screen instead of Payment; null otherwise.
        initialStep={billResumeStepOverride ?? (currentBooking?.billDraft?.savedAt ? 3 : currentBooking?.billDraft?.itemCheckSubmitted ? 2 : 0)}
        initialBillDraft={(currentBooking?.billDraft?.savedAt || currentBooking?.billDraft?.itemCheckSubmitted) ? currentBooking.billDraft : null}
        onFinalBillPrinted={(snapshot) => {
          if (currentBooking?._id) {
            dispatch(markHotelBillPrintedEntry({ payload: { bookingId: currentBooking._id, ...snapshot }, roomId: opsRoom?._id }));
          }
        }}
      />

      {/* ── Guest Account dialog ── */}
      <HotelGuestAccountDialog
        open={guestAccOpen}
        booking={currentBooking}
        room={opsRoom}
        onClose={() => setGuestAccOpen(false)}
      />

      {/* ── Housekeeping confirm dialog (dirty rooms — Item Check already done at checkout) ── */}
      <HousekeepingDialog
        open={houseOpen}
        room={houseRoom}
        loading={mutating}
        onClose={() => { setHouseOpen(false); setHouseRoom(null); setSelectedRoom(null); }}
        onConfirm={handleMarkVacant}
      />

      {/* ── Mark / remove maintenance dialog ── */}
      <RoomMaintenanceDialog
        open={maintenanceOpen}
        room={maintenanceRoom}
        onClose={() => { setMaintenanceOpen(false); setMaintenanceRoom(null); setSelectedRoom(null); }}
      />
    </Box>
  );
}
