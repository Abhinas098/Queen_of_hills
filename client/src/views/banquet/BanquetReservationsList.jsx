import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArticleRoundedIcon from '@mui/icons-material/ArticleRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import HowToRegRoundedIcon from '@mui/icons-material/HowToRegRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import PendingActionsRoundedIcon from '@mui/icons-material/PendingActionsRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { DataGrid } from '@mui/x-data-grid';

import { useDispatch, useSelector } from '../../store';
import EditLogDialog from '../../ui-component/EditLogDialog';
import {
  fetchBanquetReservationsData,
  patchBanquetReservationStatus
} from '../../store/slices/banquet';
import BanquetMakeBillDialog from './BanquetMakeBillDialog';
import useAuth from '../../hooks/useAuth';

const STATUS_OPTIONS = [
  {
    value: 'pending',
    label: 'Pending',
    color: '#b45309',
    background: 'rgba(180,83,9,0.10)',
    border: 'rgba(180,83,9,0.25)',
    icon: PendingActionsRoundedIcon
  },
  {
    value: 'arrived',
    label: 'Arrived',
    color: '#2563eb',
    background: 'rgba(37,99,235,0.10)',
    border: 'rgba(37,99,235,0.25)',
    icon: HowToRegRoundedIcon
  },
  {
    value: 'cancelled',
    label: 'Cancelled',
    color: '#d9485f',
    background: 'rgba(217,72,95,0.10)',
    border: 'rgba(217,72,95,0.25)',
    icon: RemoveCircleOutlineRoundedIcon
  }
];

const CONFIRMED_STYLE = {
  color: '#16a34a',
  background: 'rgba(22,163,74,0.10)',
  border: 'rgba(22,163,74,0.28)'
};

function getStatusOption(value) {
  return STATUS_OPTIONS.find((s) => s.value === value) || STATUS_OPTIONS[0];
}

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function generateBookingPrintHTML(row, printConfig) {
  const h = printConfig || {};
  const fmt = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);
  const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Banquet Booking Confirmation &mdash; ${row.reservationId}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,sans-serif; font-size:12px; color:#222; }
    .page { padding:15mm 20mm; }
    .header { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #102a63; padding-bottom:12px; margin-bottom:16px; }
    .header-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .header-logo.pos-left  { position:absolute; left:0; top:0; }
    .header-logo.pos-right { position:absolute; right:0; top:0; }
    .header-logo.pos-center{ display:block; margin:0 auto 6px; }
    .header h1 { font-size:20px; font-weight:bold; letter-spacing:1px; }
    .header h2 { font-size:13px; color:#102a63; margin-top:4px; font-weight:normal; letter-spacing:0.5px; }
    .header p { font-size:11px; color:#666; margin-top:4px; }
    .sec-hdr { background:#102a63; color:#fff; padding:5px 10px; font-weight:bold; font-size:11px; margin-top:12px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
    .dc { padding:5px 10px; border-bottom:1px solid #eee; font-size:11px; display:flex; gap:6px; }
    .dc:nth-child(odd) { border-right:1px solid #eee; }
    .dc:last-child:nth-child(odd) { grid-column:span 2; }
    .lbl { font-weight:bold; min-width:120px; color:#555; }
    .totals { border:1px solid #ccc; border-top:none; }
    .tr { display:flex; justify-content:space-between; padding:5px 12px; border-bottom:1px solid #eee; font-size:11px; }
    .tr:last-child { border-bottom:none; font-weight:bold; font-size:12px; background:#f0f4ff; padding:7px 12px; }
    .footer { margin-top:48px; display:flex; justify-content:space-between; }
    .sig { text-align:center; width:150px; }
    .sig-line { border-top:1px solid #444; padding-top:5px; font-size:10px; color:#555; }
    @media print {
      body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .page { padding:10mm 15mm; }
      @page { size:A4 portrait; margin:5mm; }
    }
  </style>
</head>
<body>
<div class="page">
  <div class="header">
    ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="header-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <h1>${(h.name || row.property || 'BANQUET').toUpperCase()}</h1>
    ${h.address || h.city ? `<p>${[h.address, h.city, h.pin].filter(Boolean).join(', ')}</p>` : ''}
    ${h.gstin ? `<p>GSTIN: ${h.gstin}</p>` : ''}
    ${h.stateName ? `<p>State Name : ${h.stateName}</p>` : ''}
    ${h.tel ? `<p>Tel: ${h.tel}</p>` : ''}
    ${h.email ? `<p>E-Mail : ${h.email}</p>` : ''}
    <h2>BANQUET BOOKING CONFIRMATION</h2>
    <p>Reservation No: <strong>${row.reservationId}</strong> &nbsp;|&nbsp; Printed: ${today}</p>
  </div>

  <div class="sec-hdr">GUEST DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${row.guestName || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Mobile :</span><span>${row.mobileNumber || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Email :</span><span>${row.email || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Handled By :</span><span>${row.handledBy || '&mdash;'}</span></div>
  </div>

  <div class="sec-hdr">EVENT DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Event Type :</span><span>${row.eventType || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Function Room :</span><span>${row.functionRoom || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">From Date :</span><span>${formatDate(row.fromDate)}</span></div>
    <div class="dc"><span class="lbl">To Date :</span><span>${formatDate(row.toDate)}</span></div>
    <div class="dc"><span class="lbl">From Time :</span><span>${row.fromTime || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">To Time :</span><span>${row.toTime || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Expected Guests :</span><span>${row.expectedGuests || 0} Pax</span></div>
    <div class="dc"><span class="lbl">Guaranteed Guests :</span><span>${row.guaranteedGuests || 0} Pax</span></div>
    <div class="dc"><span class="lbl">Service Manager :</span><span>${row.serviceManager || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Service Items :</span><span>${(row.serviceItems || []).join(', ') || '&mdash;'}</span></div>
  </div>

  <div class="sec-hdr">BILLING SUMMARY</div>
  <div class="totals">
    ${row.hallCharges > 0 ? `<div class="tr"><span>Hall Hire Charges</span><span>${fmt(row.hallCharges)}</span></div>` : ''}
    ${row.guaranteedGuests > 0 && row.ratePerPax > 0
      ? `<div class="tr"><span>${row.guaranteedGuests} Pax &times; ${fmt(row.ratePerPax)} / Pax</span><span>${fmt((row.guaranteedGuests || 0) * (row.ratePerPax || 0))}</span></div>`
      : ''}
    ${(row.additionalCharges || []).filter(c => c.amount > 0).map(c =>
      `<div class="tr"><span>${c.name}</span><span>${fmt(c.amount)}</span></div>`
    ).join('')}
    <div class="tr"><span>Total Estimated Amount</span><span>${fmt(
      (row.estimatedRevenue || (row.hallCharges || 0) + (row.guaranteedGuests || 0) * (row.ratePerPax || 0)) +
      (row.additionalCharges || []).filter(c => c.amount > 0).reduce((sum, c) => sum + (Number(c.amount) || 0), 0)
    )}</span></div>
  </div>

  <div class="footer">
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
    <div class="sig"><div class="sig-line">Authorized Signatory</div></div>
  </div>
</div>
</body>
</html>`;
}


export default function BanquetReservationsList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { reservations, loading } = useSelector((state) => state.banquet);
  const { printConfig } = useAuth();

  const [search, setSearch] = useState('');

  // Status change menu
  const [statusAnchor, setStatusAnchor] = useState(null); // { el, row }
  const [changingStatusId, setChangingStatusId] = useState(null);

  // Make Bill dialog
  const [billTarget, setBillTarget] = useState(null);

  // Edit Log dialog
  const [logTarget, setLogTarget] = useState(null);

  // Cancel dialog — remark is mandatory (added 2026-07-05)
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelRemark, setCancelRemark] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  useEffect(() => {
    dispatch(fetchBanquetReservationsData());
  }, [dispatch]);

  const filteredReservations = useMemo(() => {
    const query = search.trim().toLowerCase();
    // Once a bill is raised via BTC (settlement_pending), it moves to Invoice List — that page
    // already has its own "Settle Now" action for it (BanquetInvoice.jsx), so nothing is lost by
    // removing it from here. Confirmed with user 2026-07-31 after the "View Invoice" link
    // approach (brain.md §28.8) wasn't what they wanted — they want the row gone from
    // Reservations, not just linked from it. Only settlement_pending is filtered — a fully "paid"
    // reservation stays visible here (its Arrived/event-day status is still relevant on this
    // page).
    const active = reservations.filter((item) => item.status !== 'confirmed' && item.billStatus !== 'settlement_pending');
    if (!query) return active;
    return active.filter((item) =>
      [item.reservationId, item.guestName, item.companyName, item.functionRoom, item.eventType]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }, [reservations, search]);

  const handleStatusMenuOpen = (event, row) => {
    event.stopPropagation();
    setStatusAnchor({ el: event.currentTarget, row });
  };

  const handleStatusMenuClose = () => setStatusAnchor(null);

  const handleStatusChange = async (newStatus) => {
    const { row } = statusAnchor;
    handleStatusMenuClose();
    if (row.status === newStatus || row.status === 'confirmed') return;
    // "Cancelled" always routes through the dedicated Cancel dialog below — a remark is
    // mandatory to cancel (added 2026-07-05), so this quick-status menu can't bypass it.
    if (newStatus === 'cancelled') {
      setCancelTarget(row);
      return;
    }
    setChangingStatusId(row.id);
    try {
      await dispatch(patchBanquetReservationStatus({ id: row.id, status: newStatus })).unwrap();
    } finally {
      setChangingStatusId(null);
    }
  };

  const handleCancelReservation = async () => {
    if (!cancelTarget?.id) return;
    const remark = cancelRemark.trim();
    if (!remark) return;
    setCancelling(true);
    setCancelError('');
    try {
      await dispatch(patchBanquetReservationStatus({ id: cancelTarget.id, status: 'cancelled', cancelRemark: remark })).unwrap();
      setCancelTarget(null);
      setCancelRemark('');
    } catch (err) {
      setCancelError(err?.message || 'Unable to cancel reservation. Please try again.');
    } finally {
      setCancelling(false);
    }
  };

  const handlePrintBooking = (row) => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(generateBookingPrintHTML(row, printConfig));
    w.document.close();
    w.focus();
    w.print();
  };

  const columns = useMemo(
    () => [
      { field: 'reservationId', headerName: 'Reservation ID', minWidth: 160, flex: 0.9 },
      { field: 'guestName', headerName: 'Guest Name', minWidth: 190, flex: 1.2 },
      {
        field: 'eventType',
        headerName: 'Event Type',
        minWidth: 140,
        flex: 0.9,
        valueGetter: (_, row) => row.eventType || '—'
      },
      {
        field: 'functionRoom',
        headerName: 'Function Room',
        minWidth: 160,
        flex: 1,
        valueGetter: (_, row) => row.functionRoom || '—'
      },
      {
        field: 'dateWindow',
        headerName: 'Date',
        minWidth: 200,
        flex: 1,
        valueGetter: (_, row) => `${formatDate(row.fromDate)} — ${formatDate(row.toDate)}`
      },
      {
        field: 'expectedGuests',
        headerName: 'Guests',
        minWidth: 90,
        flex: 0.6,
        valueGetter: (_, row) => `${row.expectedGuests || 0} Pax`
      },
      {
        field: 'status',
        headerName: 'Status',
        minWidth: 145,
        flex: 0.8,
        sortable: false,
        renderCell: ({ row }) => {
          const isChanging = changingStatusId === row.id;
          const isConfirmed = row.status === 'confirmed';
          const opt = isConfirmed ? null : getStatusOption(row.status);

          if (isChanging) {
            return (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
                <CircularProgress size={18} thickness={4} sx={{ color: '#16a34a' }} />
              </Box>
            );
          }

          // Confirmed = locked chip, no dropdown, no click
          if (isConfirmed) {
            return (
              <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%' }}>
                <Tooltip title="Auto-confirmed after payment" placement="top" arrow>
                  <Chip
                    label="Confirmed"
                    size="small"
                    icon={<CheckCircleRoundedIcon sx={{ fontSize: '14px !important', color: `${CONFIRMED_STYLE.color} !important` }} />}
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.72rem',
                      color: CONFIRMED_STYLE.color,
                      backgroundColor: CONFIRMED_STYLE.background,
                      border: `1px solid ${CONFIRMED_STYLE.border}`,
                      cursor: 'default',
                      '& .MuiChip-icon': { ml: 0.75 }
                    }}
                  />
                </Tooltip>
              </Box>
            );
          }

          return (
            <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%' }}>
              <Chip
                label={opt.label}
                size="small"
                deleteIcon={<KeyboardArrowDownRoundedIcon sx={{ fontSize: '14px !important', color: `${opt.color} !important` }} />}
                onDelete={(e) => handleStatusMenuOpen(e, row)}
                onClick={(e) => handleStatusMenuOpen(e, row)}
                sx={{
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.72rem',
                  textTransform: 'capitalize',
                  color: opt.color,
                  backgroundColor: opt.background,
                  border: `1px solid ${opt.border}`,
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    backgroundColor: opt.background,
                    filter: 'brightness(0.92)',
                    transform: 'translateY(-1px)',
                    boxShadow: `0 3px 10px ${opt.border}`
                  },
                  '& .MuiChip-label': { pr: 0.25 }
                }}
              />
            </Box>
          );
        }
      },
      {
        field: 'estimatedRevenue',
        headerName: 'Revenue',
        minWidth: 130,
        flex: 0.8,
        valueGetter: (_, row) => formatCurrency(row.estimatedRevenue)
      },
      {
        field: 'billStatus',
        headerName: 'Payment',
        minWidth: 130,
        flex: 0.75,
        sortable: false,
        renderCell: ({ row }) => {
          const bs = row.billStatus || 'unbilled';
          // A function billed "Post to Room" reads billStatus:"paid" at the Banquet module's own
          // level regardless of whether the hotel checkout actually collected it (agent.md,
          // 2026-07-08) — billSettledViaHotel is the only field that distinguishes "genuinely
          // collected via the room" from "hotel excluded this, still needs collecting". Without
          // this check both looked identical ("Completed"), which is why an excluded function's
          // bill was invisible.
          const roomPending = bs === 'paid' && row.billPostToRoom && !row.billSettledViaHotel;
          // Print was clicked in Make Bill but nothing committed yet (row.billPrinted, see
          // markBanquetBillPrinted / brain.md §27) — distinct indigo, same convention as the
          // restaurant floor grid's 'Bill Printed' StatusChip override. Only meaningful while
          // still unbilled — billPrinted always resets to false the moment Confirm/BTC commits.
          const cfg = roomPending
            ? { label: 'Room — Pending', color: '#7c3aed', bg: 'rgba(124,58,237,0.10)', border: 'rgba(124,58,237,0.30)' }
            : bs === 'paid'
            ? { label: 'Completed', color: '#16a34a', bg: 'rgba(22,163,74,0.10)', border: 'rgba(22,163,74,0.28)' }
            : bs === 'settlement_pending'
            ? { label: 'BTC', color: '#f7931a', bg: 'rgba(247,147,26,0.10)', border: 'rgba(247,147,26,0.30)' }
            : bs === 'unbilled' && row.billPrinted
            ? { label: 'Bill Printed', color: '#3730a3', bg: 'rgba(55,48,163,0.10)', border: 'rgba(55,48,163,0.30)' }
            : { label: 'Unpaid', color: '#64748b', bg: 'rgba(148,163,184,0.10)', border: 'rgba(148,163,184,0.28)' };
          return (
            <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
              <Chip label={cfg.label} size="small"
                sx={{ fontWeight: 700, fontSize: '0.72rem', color: cfg.color, backgroundColor: cfg.bg, border: `1px solid ${cfg.border}` }} />
            </Box>
          );
        }
      },
      {
        field: 'actions',
        headerName: 'Actions',
        minWidth: 220,
        flex: 1,
        align: 'center',
        headerAlign: 'center',
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => {
          const isCancelled = row.status === 'cancelled';
          // Same "posted to room but hotel checkout excluded it" check as the Payment column
          // above — this function's bill still needs collecting even though billStatus:"paid".
          const roomPending = row.billStatus === 'paid' && row.billPostToRoom && !row.billSettledViaHotel;
          const billTooltip = isCancelled
            ? 'Reservation Cancelled'
            : roomPending
            ? 'Room bill excluded from hotel checkout — collect payment'
            : row.billStatus === 'paid' ? 'Already Billed' : row.billStatus === 'settlement_pending' ? 'Settle Payment' : 'Make Bill';
          const billColor = isCancelled ? undefined : roomPending ? '#7c3aed' : row.billStatus === 'paid' ? '#94a3b8' : row.billStatus === 'settlement_pending' ? '#f7931a' : '#6366f1';
          return (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
              <Stack direction="row" spacing={0.25}>

                <Tooltip title="Edit" placement="top" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); navigate(`/banquet/edit/${row.id}`); }}
                    sx={{ color: '#2563eb', '&:hover': { backgroundColor: 'rgba(37,99,235,0.10)' } }}
                  >
                    <EditRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>

                <Tooltip title="Edit Log" placement="top" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); setLogTarget(row); }}
                    sx={{ color: '#6a1b9a', '&:hover': { backgroundColor: 'rgba(106,27,154,0.10)' } }}
                  >
                    <HistoryRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>

                <Tooltip title={billTooltip} placement="top" arrow>
                  <span>
                    <IconButton
                      size="small"
                      disabled={isCancelled}
                      onClick={(e) => { e.stopPropagation(); setBillTarget(row); }}
                      sx={{
                        color: billColor,
                        '&:hover': { backgroundColor: roomPending || row.billStatus === 'settlement_pending' ? 'rgba(247,147,26,0.10)' : 'rgba(99,102,241,0.10)' }
                      }}
                    >
                      <ReceiptLongRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>

                {/* Only for a fully paid reservation — settlement_pending (BTC) rows are filtered
                    out of this whole list now (see filteredReservations above, brain.md §28.8),
                    so this condition can never see 'settlement_pending' here; a plain unbilled
                    reservation has no invoice to view either (agent.md §8). */}
                {row.billStatus === 'paid' && (
                  <Tooltip title="View in Invoice List" placement="top" arrow>
                    <IconButton
                      size="small"
                      onClick={(e) => { e.stopPropagation(); navigate(`/banquet/invoice?reservation=${row.id}`); }}
                      sx={{ color: '#0f2b5b', '&:hover': { backgroundColor: 'rgba(15,43,91,0.10)' } }}
                    >
                      <ArticleRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )}

                <Tooltip title="Print Booking" placement="top" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); handlePrintBooking(row); }}
                    sx={{ color: '#0f9f6e', '&:hover': { backgroundColor: 'rgba(16,185,129,0.10)' } }}
                  >
                    <PrintRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>

                <Tooltip title={isCancelled ? 'Already Cancelled' : 'Cancel Booking'} placement="top" arrow>
                  <span>
                    <IconButton
                      size="small"
                      disabled={isCancelled}
                      onClick={(e) => { e.stopPropagation(); setCancelTarget(row); setCancelError(''); }}
                      sx={{
                        color: isCancelled ? 'text.disabled' : '#d9485f',
                        '&:hover': { backgroundColor: 'rgba(217,72,95,0.10)' }
                      }}
                    >
                      <CancelRoundedIcon fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>

              </Stack>
            </Box>
          );
        }
      }
    ],
    [navigate, changingStatusId]
  );

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, minHeight: '100%', background: 'linear-gradient(180deg, #f4f7fb 0%, #eef3f9 100%)' }}>
      <Stack spacing={3}>
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', lg: 'center' }}
          spacing={2}
        >
          <Box>
            <Typography variant="h2" sx={{ fontWeight: 800, color: '#0f2b5b' }}>
              Banquet Overview
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Reservation list — click any status chip to update it instantly.
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => navigate('/banquet/create')}
            sx={{ alignSelf: { xs: 'flex-start', lg: 'center' } }}
          >
            New Reservation
          </Button>
        </Stack>

        <Card sx={{ borderRadius: 4, boxShadow: '0 16px 42px rgba(15,23,42,0.06)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <CardContent sx={{ p: { xs: 2, md: 3 } }}>
            <Stack spacing={3}>
              <TextField
                fullWidth
                placeholder="Search reservation ID, guest, company, room, or event type…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon />
                    </InputAdornment>
                  )
                }}
              />

              {loading ? (
                <Stack alignItems="center" justifyContent="center" sx={{ py: 10 }}>
                  <CircularProgress />
                </Stack>
              ) : (
                <Box sx={{ width: '100%' }}>
                  <DataGrid
                    autoHeight
                    rows={filteredReservations}
                    columns={columns}
                    checkboxSelection
                    disableRowSelectionOnClick
                    pageSizeOptions={[10, 25, 50]}
                    initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
                    sx={{
                      border: 0,
                      '& .MuiDataGrid-columnHeaders': {
                        backgroundColor: 'rgba(15,43,91,0.04)',
                        borderBottom: '1px solid rgba(148,163,184,0.16)'
                      },
                      '& .MuiDataGrid-cell': {
                        borderBottom: '1px solid rgba(148,163,184,0.08)',
                        alignItems: 'center'
                      },
                      '& .MuiDataGrid-checkboxInput': { color: '#0f2b5b' },
                      '& .MuiDataGrid-footerContainer': { borderTop: '1px solid rgba(148,163,184,0.16)' }
                    }}
                  />
                </Box>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Stack>

      {/* ── Make Bill / Settle Dialog ── */}
      <BanquetMakeBillDialog
        open={Boolean(billTarget)}
        onClose={() => setBillTarget(null)}
        reservation={billTarget}
        settlementMode={billTarget?.billStatus === 'settlement_pending'}
        resettleMode={billTarget?.billStatus === 'paid'}
      />

      {/* ── Status Change Menu ── */}
      <Menu
        anchorEl={statusAnchor?.el}
        open={Boolean(statusAnchor)}
        onClose={handleStatusMenuClose}
        transformOrigin={{ horizontal: 'left', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        slotProps={{
          paper: {
            elevation: 4,
            sx: {
              mt: 0.5,
              minWidth: 190,
              borderRadius: 3,
              border: '1px solid rgba(148,163,184,0.18)',
              overflow: 'hidden'
            }
          }
        }}
      >
        <Box sx={{ px: 2, py: 1.25 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6 }}>
            Change Status
          </Typography>
        </Box>
        <Divider />
        {STATUS_OPTIONS.map((opt) => {
          const IconComp = opt.icon;
          const isCurrent = statusAnchor?.row?.status === opt.value;
          return (
            <MenuItem
              key={opt.value}
              selected={isCurrent}
              onClick={() => handleStatusChange(opt.value)}
              sx={{
                py: 1.25,
                px: 2,
                gap: 1.5,
                '&.Mui-selected': { backgroundColor: opt.background },
                '&:hover': { backgroundColor: opt.background }
              }}
            >
              <ListItemIcon sx={{ minWidth: 'unset !important' }}>
                <IconComp sx={{ fontSize: 18, color: opt.color }} />
              </ListItemIcon>
              <ListItemText
                primary={opt.label}
                primaryTypographyProps={{ fontSize: '0.85rem', fontWeight: isCurrent ? 700 : 500, color: opt.color }}
              />
              {isCurrent && (
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: opt.color, ml: 1, flexShrink: 0 }} />
              )}
            </MenuItem>
          );
        })}
      </Menu>

      {/* ── Cancel Confirmation Dialog ── */}
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => { if (!cancelling) { setCancelTarget(null); setCancelRemark(''); setCancelError(''); } }}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
      >
        <Box
          sx={{
            background: 'linear-gradient(135deg, #d9485f 0%, #b83050 100%)',
            px: 3,
            py: 2.25,
            display: 'flex',
            alignItems: 'center',
            gap: 1.5
          }}
        >
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              backgroundColor: 'rgba(255,255,255,0.18)'
            }}
          >
            <WarningAmberRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
          </Box>
          <Typography variant="h3" sx={{ color: '#fff', fontWeight: 700 }}>
            Cancel Reservation
          </Typography>
        </Box>

        <DialogContent sx={{ pt: 3, pb: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Are you sure you want to cancel the following reservation? This will mark it as cancelled and cannot be undone.
          </Typography>

          <Box
            sx={{
              p: 2,
              borderRadius: 2.5,
              border: '1px solid rgba(217,72,95,0.22)',
              background: 'rgba(217,72,95,0.05)'
            }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#b83050', mb: 0.5 }}>
              {cancelTarget?.reservationId}
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, color: '#222' }}>
              {cancelTarget?.guestName}
            </Typography>
            {cancelTarget?.eventType && (
              <Typography variant="caption" color="text.secondary">
                {cancelTarget.eventType}
                {cancelTarget.functionRoom ? ` · ${cancelTarget.functionRoom}` : ''}
              </Typography>
            )}
            {cancelTarget?.fromDate && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {formatDate(cancelTarget.fromDate)}
                {cancelTarget.toDate && cancelTarget.fromDate !== cancelTarget.toDate
                  ? ` — ${formatDate(cancelTarget.toDate)}`
                  : ''}
              </Typography>
            )}
          </Box>

          <Stack spacing={0.75} sx={{ mt: 2 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Reason for cancellation *
            </Typography>
            <TextField
              fullWidth
              multiline
              minRows={2}
              placeholder="Required — e.g. guest requested, double booking, event postponed…"
              value={cancelRemark}
              onChange={(e) => setCancelRemark(e.target.value)}
              disabled={cancelling}
            />
          </Stack>

          {cancelError && (
            <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1.5 }}>
              {cancelError}
            </Typography>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            variant="outlined"
            color="secondary"
            disabled={cancelling}
            onClick={() => { setCancelTarget(null); setCancelRemark(''); setCancelError(''); }}
            sx={{ flex: 1 }}
          >
            Keep Reservation
          </Button>
          <Button
            variant="contained"
            disabled={cancelling || !cancelRemark.trim()}
            onClick={handleCancelReservation}
            sx={{
              flex: 1,
              background: 'linear-gradient(135deg, #d9485f 0%, #b83050 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #c43050 0%, #a02040 100%)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {cancelling ? 'Cancelling…' : 'Yes, Cancel Booking'}
          </Button>
        </DialogActions>
      </Dialog>

      <EditLogDialog open={Boolean(logTarget)} entries={logTarget?.editLog} subtitle={logTarget?.guestName} onClose={() => setLogTarget(null)} />
    </Box>
  );
}
