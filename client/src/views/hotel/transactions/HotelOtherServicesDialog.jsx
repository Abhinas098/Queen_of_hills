import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchServiceTypes, fetchOtherServiceBillsByBooking, createOtherServiceBillEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme, alpha } from '@mui/material/styles';
import { PAYMENT_METHODS, UPI_APPS, buildReceiptHtml } from './HotelWalkInServicesDialog';
import { resolveGstRate } from '../../../utils/hotelGst';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

const GRADIENT = 'linear-gradient(135deg, #6a1b9a 0%, #8e24aa 100%)';
const ACCENT   = '#6a1b9a';
// 0% added 2026-08-15, agent.md — neutral grey so it doesn't visually read as "low"/"high" tax
// like the green/red used for 5%/18%, matching ServiceType.jsx master's own color choice.
const GST_RATE_COLOR = { 0: '#616161', 5: '#2e7d32', 18: '#c62828' };

function round2(n) { return Math.round(n * 100) / 100; }

function makeRow(defaultRoom = '') {
  return {
    serviceName: '',
    description: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    roomNumber: defaultRoom,
    gstRate: 18,
    sacCode: '',
  };
}

function fmtDate(d) {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

// Every Other Service line is billed the moment it's confirmed (2026-07-09) — each becomes its
// own HotelWalkInTransaction (billNo, Paid/Due status), same collection Master/Billing's "Other
// Services" tab already lists walk-in bills from. Settling a Due bill happens from that tab, not
// here, to keep settlement in one place.
export default function HotelOtherServicesDialog({ open, booking, displayRoom, onClose, onSaved }) {
  const dispatch     = useDispatch();
  const mutating     = useSelector((s) => s.hotel.mutating);
  const serviceTypes = useSelector((s) => s.hotel.serviceTypes);
  const bills        = useSelector((s) => s.hotel.otherServiceBillsByBooking);
  const theme        = useTheme();
  const isMobile     = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig } = useAuth();

  // All selectable rooms for this booking (primary + linked)
  const allRooms = (() => {
    const primary = booking?.room;
    const linked  = (booking?.linkedRooms || []).filter((r) => r?.roomNumber);
    if (!primary?.roomNumber) return [];
    return [primary, ...linked];
  })();
  const hasLinkedRooms = allRooms.length > 1;

  // Default room for new entries = the tile the staff clicked, falling back to primary
  const defaultRoom = displayRoom?.roomNumber || booking?.room?.roomNumber || '';

  const [adding,         setAdding]         = useState(false);
  const [newRow,         setNewRow]         = useState(makeRow(defaultRoom));
  const [method,         setMethod]         = useState('');
  // Tracks which service type was selected from the dropdown ('' = none / custom name)
  const [selectedTypeId, setSelectedTypeId] = useState('');
  // Bank Transfer / UPI / Card detail capture (2026-07-17) — mirrors HotelWalkInServicesDialog's
  // pattern exactly: Bank Transfer's Bank Name/UTR ID are required, UPI/Card fields are optional.
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId,    setBankTransferUtrId]    = useState('');
  const [upiTransactionId,     setUpiTransactionId]     = useState('');
  const [upiApp,               setUpiApp]               = useState('');
  const [cardNo,               setCardNo]               = useState('');
  const [cardUtrId,            setCardUtrId]            = useState('');

  const isBankTransfer = method === 'banktransfer';
  const isUpi           = method === 'upi';
  const isCard           = method === 'card';

  useEffect(() => {
    dispatch(fetchServiceTypes());
  }, [dispatch]);

  useEffect(() => {
    if (open && booking?._id) {
      dispatch(fetchOtherServiceBillsByBooking(booking._id));
      setAdding(false);
      setSelectedTypeId('');
      setMethod('');
      setNewRow(makeRow(displayRoom?.roomNumber || booking?.room?.roomNumber || ''));
      setBankTransferBankName(''); setBankTransferUtrId('');
      setUpiTransactionId('');     setUpiApp('');
      setCardNo('');               setCardUtrId('');
    }
  }, [open, booking?._id, displayRoom, dispatch]);

  // When a service type is chosen from the dropdown → fill name + GST; lock GST chips
  function handleTypeSelect(typeId) {
    setSelectedTypeId(typeId);
    if (!typeId) {
      setNewRow((p) => ({ ...p, serviceName: '', gstRate: 18, sacCode: '' }));
      return;
    }
    const st = serviceTypes.find((s) => s._id === typeId);
    if (!st) return;
    setNewRow((p) => ({ ...p, serviceName: st.name, gstRate: resolveGstRate(st.gstRate), sacCode: st.sacCode || '' }));
  }

  // When staff types a custom service name → deactivate the dropdown selection
  function handleServiceNameChange(val) {
    if (selectedTypeId) setSelectedTypeId(''); // unlock GST chips
    setNewRow((p) => ({ ...p, serviceName: val, sacCode: '' }));
  }

  function resetNewRow() {
    setNewRow(makeRow(defaultRoom));
    setSelectedTypeId('');
    setMethod('');
    setBankTransferBankName(''); setBankTransferUtrId('');
    setUpiTransactionId('');     setUpiApp('');
    setCardNo('');               setCardUtrId('');
  }

  function printReceipt(tx, isEstimate) {
    const html = buildReceiptHtml({
      invoiceNumber:  tx.billNo || tx.invoiceNumber,
      roomNumber:     tx.hotelRoomNumber || defaultRoom,
      guestName:      tx.guestName,
      phone:          tx.phone,
      isCompanyGuest: tx.isCompanyGuest,
      companyName:    tx.companyName,
      gstin:          tx.gstin,
      billingAddress: tx.billingAddress,
      billingState:     tx.billingState,
      billingStateCode: tx.billingStateCode,
      billingPincode:   tx.billingPincode,
      services:       tx.services,
      subtotal:       tx.subtotal,
      discountAmount: tx.discountAmount || 0,
      cgstAmount:     tx.cgstAmount,
      sgstAmount:     tx.sgstAmount,
      roundOff:       tx.roundOff || 0,
      totalAmount:    tx.totalAmount,
      // A settled postToRoom bill keeps paymentMethod === "room" forever as an origin marker —
      // the real method it was settled with lives in settledMethod (see settleOtherServiceBill
      // server-side / HotelBilling.jsx's effectivePaymentMethod, same fix, 2026-07-28).
      paymentMethod:  tx.settledMethod || tx.paymentMethod,
      splitPayments:  tx.splitPayments || [],
      bankTransferDetails: tx.bankTransferDetails || {},
      upiDetails:          tx.upiDetails          || {},
      cardDetails:         tx.cardDetails          || {},
      printConfig,
      isEstimate,
      einvoice: tx.einvoiceStatus === 'generated'
        ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
        : null,
    });
    try {
      const w = window.open('', '_blank', 'width=900,height=700');
      if (w) { w.document.write(html); w.document.close(); }
      else {
        const blob = new Blob([html], { type: 'text/html' });
        window.open(URL.createObjectURL(blob), '_blank');
      }
    } catch (_) { /* popup blocked */ }
  }

  const canConfirm = newRow.serviceName.trim() && Number(newRow.amount) > 0 && !!method
    && (!isBankTransfer || (bankTransferBankName.trim() && bankTransferUtrId.trim()))
    && (!printConfig?.cardUpiDetailsMandatory || !isCard || cardNo.trim() !== '')
    && (!printConfig?.cardUpiDetailsMandatory || !isUpi  || upiTransactionId.trim() !== '');

  async function handleConfirm() {
    if (!canConfirm || mutating || !booking?._id) return;

    const amount      = Number(newRow.amount);
    const gstRate     = resolveGstRate(newRow.gstRate);
    const cgstAmount  = round2(amount * (gstRate / 2 / 100));
    const sgstAmount  = cgstAmount;
    const taxAmount   = cgstAmount + sgstAmount;
    const isPostToRoom = method === 'post-to-room';
    const preRoundTotal = amount + taxAmount;
    // Round-off (2026-10-31, agent.md) — same whole-rupee rounding HotelWalkInServicesDialog
    // already applies (see its buildTotals), previously missing here entirely: this dialog sent
    // the raw fractional total as totalPaid with no roundOff, so every bill made through it stayed
    // fractional forever (Day End Collections showed paise that could never be reconciled away).
    const roundOff    = isPostToRoom ? 0 : round2(Math.round(preRoundTotal) - preRoundTotal);
    const totalAmount = isPostToRoom ? preRoundTotal : Math.round(preRoundTotal);
    const roomNumber  = newRow.roomNumber || defaultRoom;

    const result = await dispatch(createOtherServiceBillEntry({
      hotelBookingId:  booking._id,
      hotelRoomNumber: roomNumber,
      postToRoom:      isPostToRoom,
      paymentMethod:   isPostToRoom ? undefined : method,
      guestName:       booking.guestName || '',
      phone:           booking.phone || '',
      isCompanyGuest:  !!booking.companyName,
      companyName:     booking.companyName || '',
      gstin:           booking.gstin || '',
      services: [{
        serviceName: newRow.serviceName.trim(),
        description: newRow.description.trim(),
        amount,
        date: newRow.date || null,
        gstRate,
        sacCode: newRow.sacCode || '',
      }],
      subtotal: amount,
      cgstAmount, sgstAmount, taxAmount, totalAmount, roundOff,
      totalPaid: isPostToRoom ? 0 : totalAmount,
      bankTransferDetails: !isPostToRoom && isBankTransfer
        ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() }
        : {},
      upiDetails: !isPostToRoom && isUpi && (upiTransactionId.trim() || upiApp)
        ? { transactionId: upiTransactionId.trim(), app: upiApp }
        : {},
      cardDetails: !isPostToRoom && isCard && (cardNo.trim() || cardUtrId.trim())
        ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() }
        : {},
    }));

    if (createOtherServiceBillEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to save', severity: 'error' }));
      return;
    }

    const tx = result.payload;
    if (isPostToRoom) {
      dispatch(openSnackbar({ open: true, message: `Posted to Room ${roomNumber} — Bill ${tx.billNo}, due at checkout`, severity: 'success' }));
    } else {
      dispatch(openSnackbar({ open: true, message: `Service billed — ${tx.billNo}`, severity: 'success' }));
      printReceipt(tx, false);
    }
    resetNewRow();
    setAdding(false);
    onSaved?.();
  }

  const roomBills = bills; // already scoped server-side to this booking (all its rooms)
  const gstLocked = !!selectedTypeId; // GST chips are locked when a service type is selected

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <RoomServiceRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Other Services</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Room {displayRoom?.roomNumber || booking?.room?.roomNumber || '—'} · {booking?.guestName || '—'}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={1.5}>

          {/* Empty state */}
          {roomBills.length === 0 && !adding && (
            <Box sx={{ py: 4, textAlign: 'center' }}>
              <RoomServiceRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                No services billed yet
              </Typography>
              <Typography variant="caption" color="text.disabled">
                Click "Add Service" to bill laundry, transfers, minibar, etc.
              </Typography>
            </Box>
          )}

          {/* Already-billed services — each its own bill, Paid or Due */}
          {roomBills.map((tx) => {
            const svc     = tx.services?.[0] || {};
            // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68).
            const isDue   = (tx.postToRoom || tx.paymentMethod === 'btc') && !tx.settled;
            return (
              <Stack key={tx._id} direction="row" spacing={1} alignItems="flex-start"
                sx={{ p: 1.5, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                    <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary', lineHeight: 1.3 }}>
                      {svc.serviceName || 'Service'}
                    </Typography>
                    <Chip label={tx.billNo || tx.invoiceNumber} size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                    {tx.hotelRoomNumber && (
                      <Chip label={`Room ${tx.hotelRoomNumber}`} size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0' }} />
                    )}
                    <Chip
                      label={isDue ? 'Due' : 'Paid'}
                      size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700,
                        bgcolor: isDue ? alpha('#d97706', 0.12) : alpha('#2e7d32', 0.1),
                        color:   isDue ? '#d97706' : '#2e7d32' }}
                    />
                  </Stack>
                  {svc.description ? (
                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.25, lineHeight: 1.4 }}>
                      {svc.description}
                    </Typography>
                  ) : null}
                  <Typography sx={{ fontSize: 11, color: 'text.disabled', mt: 0.35 }}>
                    {fmtDate(svc.date)}
                  </Typography>
                </Box>
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: ACCENT, minWidth: 72, textAlign: 'right', pt: 0.25 }}>
                  ₹{Number(tx.totalAmount).toLocaleString('en-IN')}
                </Typography>
                <IconButton size="small" onClick={() => printReceipt(tx, false)}
                  sx={{ color: 'text.disabled', '&:hover': { color: ACCENT } }}>
                  <LocalPrintshopRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            );
          })}

          {/* Inline add panel */}
          {adding && (
            <Box sx={{ p: 2, bgcolor: alpha(ACCENT, 0.04), borderRadius: 2, border: `1.5px dashed ${alpha(ACCENT, 0.35)}` }}>
              <Stack spacing={1.5}>

                {/* Service Type — dropdown select */}
                <Box>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                    Service Type
                    <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                      (select to auto-fill name &amp; GST)
                    </Typography>
                  </Typography>
                  <Select
                    size="small"
                    fullWidth
                    displayEmpty
                    value={selectedTypeId}
                    onChange={(e) => handleTypeSelect(e.target.value)}
                    disabled={!selectedTypeId && !!newRow.serviceName}
                    sx={{ bgcolor: '#fff', borderRadius: 2, fontSize: 13 }}
                  >
                    <MenuItem value=""><em style={{ color: '#aaa' }}>— Select a service type —</em></MenuItem>
                    {serviceTypes.map((st) => (
                      <MenuItem key={st._id} value={st._id}>
                        {st.name}
                        <Chip
                          label={`${resolveGstRate(st.gstRate)}% GST`}
                          size="small"
                          sx={{ ml: 1, height: 17, fontSize: 10, fontWeight: 700,
                            bgcolor: alpha(GST_RATE_COLOR[resolveGstRate(st.gstRate)], 0.12),
                            color:   GST_RATE_COLOR[resolveGstRate(st.gstRate)] }}
                        />
                      </MenuItem>
                    ))}
                    {serviceTypes.length === 0 && (
                      <MenuItem disabled>
                        <Typography variant="caption" color="text.disabled" sx={{ fontStyle: 'italic' }}>
                          No service types — add them in Hotel Masters
                        </Typography>
                      </MenuItem>
                    )}
                  </Select>
                  {!selectedTypeId && !!newRow.serviceName && (
                    <Typography variant="caption" sx={{ color: 'text.disabled', mt: 0.5, display: 'block' }}>
                      Clear the service name below to use the dropdown
                    </Typography>
                  )}
                </Box>

                {/* Room picker — only when booking has linked rooms */}
                {hasLinkedRooms && (
                  <Box>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                      Room *
                    </Typography>
                    <Stack direction="row" flexWrap="wrap" gap={0.75}>
                      {allRooms.map((rm) => (
                        <Chip
                          key={rm._id || rm.roomNumber}
                          label={`Room ${rm.roomNumber}`}
                          size="small"
                          onClick={() => setNewRow((p) => ({ ...p, roomNumber: rm.roomNumber }))}
                          sx={{
                            fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
                            bgcolor: newRow.roomNumber === rm.roomNumber ? ACCENT : '#fff',
                            color:   newRow.roomNumber === rm.roomNumber ? '#fff' : 'text.primary',
                            border:  `1px solid ${newRow.roomNumber === rm.roomNumber ? ACCENT : 'rgba(0,0,0,0.18)'}`,
                            '&:hover': { bgcolor: newRow.roomNumber === rm.roomNumber ? ACCENT : alpha(ACCENT, 0.08) },
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                )}

                {/* GST rate selector — disabled when a service type is selected */}
                <Box>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                    GST Rate *
                    {gstLocked && (
                      <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                        (set by service type)
                      </Typography>
                    )}
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    {[0, 5, 18].map((rate) => (
                      <Chip
                        key={rate}
                        label={`${rate}% GST`}
                        size="small"
                        onClick={() => { if (!gstLocked) setNewRow((p) => ({ ...p, gstRate: rate })); }}
                        sx={{
                          fontSize: 11.5, fontWeight: 700,
                          cursor:   gstLocked ? 'default' : 'pointer',
                          opacity:  gstLocked && newRow.gstRate !== rate ? 0.38 : 1,
                          bgcolor:  newRow.gstRate === rate ? GST_RATE_COLOR[rate] : '#fff',
                          color:    newRow.gstRate === rate ? '#fff' : 'text.primary',
                          border:   `1px solid ${newRow.gstRate === rate ? GST_RATE_COLOR[rate] : 'rgba(0,0,0,0.18)'}`,
                          '&:hover': { opacity: gstLocked ? undefined : 0.88 },
                        }}
                      />
                    ))}
                  </Stack>
                </Box>

                <Divider sx={{ my: 0.25 }} />

                {/* Service name (free text — clears dropdown selection) + Date */}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Stack spacing={0.75} sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      Service Name *
                      {selectedTypeId && (
                        <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                          (type to use custom name)
                        </Typography>
                      )}
                    </Typography>
                    <TextField
                      autoFocus size="small" placeholder="e.g. Car / Transfer"
                      value={newRow.serviceName}
                      onChange={(e) => handleServiceNameChange(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  </Stack>
                  <Stack spacing={0.75}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date *</Typography>
                    <TextField
                      size="small" type="date"
                      value={newRow.date}
                      onChange={(e) => setNewRow((p) => ({ ...p, date: e.target.value }))}
                      InputLabelProps={{ shrink: true }}
                      sx={{ width: { xs: '100%', sm: 150 }, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  </Stack>
                </Stack>

                {/* Description + Amount */}
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <Stack spacing={0.75} sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description / Notes</Typography>
                    <TextField
                      size="small" placeholder="e.g. Airport pickup 08:00"
                      value={newRow.description}
                      onChange={(e) => setNewRow((p) => ({ ...p, description: e.target.value }))}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  </Stack>
                  <Stack spacing={0.75} sx={{ minWidth: 130 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount *</Typography>
                    <TextField
                      size="small" placeholder="0" type="number"
                      value={newRow.amount}
                      onChange={(e) => setNewRow((p) => ({ ...p, amount: e.target.value }))}
                      InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  </Stack>
                </Stack>

                <Divider sx={{ my: 0.25 }} />

                {/* Payment — decides Paid (bill printed now) vs Due (posted to room, settled later) */}
                <Box>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                    Payment *
                  </Typography>
                  <Grid container spacing={1}>
                    {PAYMENT_METHODS.filter((pm) => pm.id !== 'btc').map((pm) => {
                      const Icon = pm.icon;
                      const sel  = method === pm.id;
                      return (
                        <Grid key={pm.id} size={{ xs: 6, sm: 3 }}>
                          <Box onClick={() => setMethod(pm.id)} sx={{
                            p: 1.1, borderRadius: 2.5, cursor: 'pointer',
                            border: `2px solid ${sel ? pm.color : 'rgba(148,163,184,0.22)'}`,
                            bgcolor: sel ? `${pm.color}12` : 'transparent',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5,
                            transition: 'all 0.15s',
                            '&:hover': { borderColor: pm.color, bgcolor: `${pm.color}08` },
                          }}>
                            <Icon sx={{ color: sel ? pm.color : '#94a3b8', fontSize: 19 }} />
                            <Typography variant="caption" fontWeight={700} sx={{ color: sel ? pm.color : '#475569', textAlign: 'center', fontSize: 10, lineHeight: 1.3 }}>
                              {pm.label}
                            </Typography>
                            {sel && <CheckCircleRoundedIcon sx={{ fontSize: 12, color: pm.color }} />}
                          </Box>
                        </Grid>
                      );
                    })}
                  </Grid>

                  {/* Bank Transfer extra fields — required */}
                  {isBankTransfer && (
                    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                      <TextField size="small" fullWidth label="Bank Name *" value={bankTransferBankName}
                        onChange={(e) => setBankTransferBankName(e.target.value)} error={!bankTransferBankName.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth label="UTR ID *" value={bankTransferUtrId}
                        onChange={(e) => setBankTransferUtrId(e.target.value)} error={!bankTransferUtrId.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  )}

                  {/* UPI extra fields — Transaction ID mandatory only when tenant has Card/UPI Details Mandatory on */}
                  {isUpi && (
                    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={upiTransactionId}
                        onChange={(e) => setUpiTransactionId(e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim()}
                        helperText={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim() ? 'Required' : ''}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth select label="Payment App (optional)" value={upiApp}
                        onChange={(e) => setUpiApp(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                        <MenuItem value="">—</MenuItem>
                        {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                      </TextField>
                    </Stack>
                  )}

                  {/* Card extra fields — Card No. mandatory only when tenant has Card/UPI Details Mandatory on */}
                  {isCard && (
                    <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={cardNo}
                        onChange={(e) => setCardNo(e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !cardNo.trim()}
                        helperText={printConfig?.cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth label="UTR ID (optional)" value={cardUtrId}
                        onChange={(e) => setCardUtrId(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  )}
                </Box>

                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button onClick={() => { setAdding(false); resetNewRow(); }}
                    sx={{ color: 'text.disabled', borderRadius: 2, textTransform: 'none' }}>
                    Cancel
                  </Button>
                  <Button
                    variant="contained"
                    onClick={handleConfirm}
                    disabled={!canConfirm || mutating}
                    startIcon={mutating ? <CircularProgress size={14} color="inherit" /> : <CheckRoundedIcon />}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, background: GRADIENT,
                      '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
                    {mutating ? 'Billing…' : 'Add & Bill'}
                  </Button>
                </Stack>

              </Stack>
            </Box>
          )}

          {!adding && (
            <Button
              startIcon={<AddRoundedIcon />}
              onClick={() => { setAdding(true); resetNewRow(); }}
              sx={{ alignSelf: 'flex-start', borderRadius: 2, textTransform: 'none', fontWeight: 700,
                color: ACCENT, '&:hover': { bgcolor: alpha(ACCENT, 0.07) } }}>
              Add Service
            </Button>
          )}

        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onClose} variant="contained" color="secondary" sx={{ borderRadius: 2, ml: 'auto' }}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
