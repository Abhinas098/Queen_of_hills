import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { useNavigate, useParams } from 'react-router-dom';
import GstinField from '../../ui-component/GstinField';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import ListAltRoundedIcon from '@mui/icons-material/ListAltRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Fab from '@mui/material/Fab';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';

import useAuth from '../../hooks/useAuth';
import { useDispatch, useSelector } from '../../store';
import {
  createBanquetReservationEntry,
  fetchBanquetMetaData,
  fetchBanquetReservationById,
  updateBanquetReservationEntry
} from '../../store/slices/banquet';
import { openSnackbar } from '../../store/slices/snackbar';

dayjs.extend(customParseFormat);

const CHARGE_SUGGESTIONS = [
  'Box Charge',
  'Decoration',
  'Sound System',
  'Photography',
  'Floral Arrangements',
  'Special Lighting',
  'Welcome Drink',
  'Stage Setup',
  'AC Charges',
  'DJ Services',
  'Valet Parking',
  'Security'
];

const PAYMENT_METHODS = [
  {
    key: 'card',
    label: 'Card',
    refs: [
      { key: 'cardNo',    label: 'Card No.' },
      { key: 'cardUtrId', label: 'UTR ID' }
    ]
  },
  {
    key: 'upi',
    label: 'UPI',
    refs: [
      { key: 'upiTransactionId', label: 'Transaction ID' },
      { key: 'upiApp',           label: 'Payment App' }
    ]
  },
  { key: 'cash',   label: 'Cash',   refs: [] },
  {
    key: 'cheque',
    label: 'Cheque',
    refs: [
      { key: 'chequeNo',   label: 'Cheque No.' },
      { key: 'chequeDate', label: 'Cheque Date', type: 'date' },
      { key: 'bankName',   label: 'Bank Name' }
    ]
  },
  {
    key: 'banktransfer',
    label: 'Bank Transfer',
    refs: [
      { key: 'bankTransferBankName', label: 'Bank Name' },
      { key: 'bankTransferUtrId',    label: 'UTR ID' }
    ]
  }
];

const FALLBACK_META = {
  reservationId: `BQ/${dayjs().year()}/0001`,
  eventTypes: ['Conference', 'Wedding', 'Party', 'Reception'],
  properties: ['SILIGURI'],
  // Function rooms are now a real, tenant-managed master (added 2026-07-05) — no fabricated
  // fallback list. If the /meta call fails, the dropdown is empty rather than showing stale
  // hardcoded hall names that may not even exist for this tenant.
  functionRooms: [],
  handledByOptions: ['AAJAY', 'FRONT DESK'],
  serviceManagerOptions: ['AJAY PASWAN', 'OPERATIONS DESK'],
  serviceItemOptions: ['Packed Food', 'Buffet', 'High Tea', 'Snacks Counter'],
  companyOptions: []
};

function buildInitialForm(reservationId = FALLBACK_META.reservationId) {
  return {
    id: '',
    reservationId,
    guestName: '',
    email: '',
    mobileNumber: '',
    handledBy: '',
    property: '',
    eventType: '',
    serviceManager: '',
    fromDate: dayjs(),
    toDate: dayjs(),
    fromTime: null,
    toTime: null,
    expectedGuests: '',
    guaranteedGuests: '',
    serviceItems: [],
    status: 'pending',
    billStatus: '',
    functionRoom: '',
    hallCharges: '',
    ratePerPax: '',
    additionalCharges: [],
    companyName: '',
    gstinUin: '',
    address: '',
    state: '',
    stateCode: '',
    pincode: '',
    companyEmail: '',
    companyMobile: '',
    advanceAmount: ''
  };
}

function buildInitialPayment() {
  return {
    receiptDate: dayjs(),
    method: 'cash',
    cardNo: '',
    chequeNo: '',
    chequeDate: null,
    bankName: ''
  };
}

function currencyFormatter(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(Number(value) || 0);
}

function toApiPayload(form) {
  return {
    reservationId: form.reservationId,
    guestName: form.guestName,
    email: form.email,
    mobileNumber: form.mobileNumber,
    handledBy: form.handledBy,
    property: form.property,
    eventType: form.eventType,
    serviceManager: form.serviceManager,
    fromDate: form.fromDate?.format('YYYY-MM-DD'),
    toDate: form.toDate?.format('YYYY-MM-DD'),
    fromTime: form.fromTime?.format('HH:mm'),
    toTime: form.toTime?.format('HH:mm'),
    expectedGuests: Number(form.expectedGuests) || 0,
    guaranteedGuests: Number(form.guaranteedGuests) || 0,
    serviceItems: form.serviceItems,
    status: form.status,
    functionRoom: form.functionRoom,
    hallCharges: Number(form.hallCharges) || 0,
    ratePerPax: Number(form.ratePerPax) || 0,
    additionalCharges: form.additionalCharges.map((c) => ({ name: c.name, amount: Number(c.amount) || 0 })),
    companyName: form.companyName,
    gstinUin: form.gstinUin,
    address: form.address,
    state: form.state,
    stateCode: form.stateCode,
    pincode: form.pincode,
    companyEmail: form.companyEmail,
    companyMobile: form.companyMobile,
    advanceAmount: Number(form.advanceAmount) || 0
  };
}

function generatePaymentPrintHTML({ form, payment, totalBillValue, printConfig }) {
  const h = printConfig || {};
  const receiptDate = payment.receiptDate ? payment.receiptDate.format('DD/MM/YYYY') : dayjs().format('DD/MM/YYYY');
  const fmt = (v) => (Number(v) > 0 ? `&#8377;${Math.round(Number(v)).toLocaleString('en-IN')}` : '&mdash;');
  const advanceAmt = Number(form.advanceAmount) || 0;
  const balanceDue = Math.max(0, totalBillValue - advanceAmt);
  const methodLabel = { card: 'Card', upi: 'UPI', cash: 'Cash', cheque: 'Cheque', banktransfer: 'Bank Transfer' }[payment.method] || payment.method;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Banquet Payment Receipt &mdash; ${form.reservationId}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,sans-serif; font-size:12px; color:#222; }
    .page { padding:15mm 20mm; }
    .header { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #4a5e40; padding-bottom:12px; margin-bottom:14px; }
    .header-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .header-logo.pos-left  { position:absolute; left:0; top:0; }
    .header-logo.pos-right { position:absolute; right:0; top:0; }
    .header-logo.pos-center{ display:block; margin:0 auto 6px; }
    .header h1 { font-size:20px; font-weight:bold; letter-spacing:1px; }
    .header h2 { font-size:13px; color:#4a5e40; margin-top:4px; font-weight:normal; }
    .header p { font-size:11px; color:#666; margin-top:4px; }
    .sec-hdr { background:#4a5e40; color:#fff; padding:5px 10px; font-weight:bold; font-size:11px; margin-top:12px; }
    .details { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
    .dc { padding:5px 10px; border-bottom:1px solid #eee; font-size:11px; display:flex; gap:6px; }
    .dc:nth-child(odd) { border-right:1px solid #eee; }
    .lbl { font-weight:bold; min-width:110px; color:#555; }
    .bill-bar { display:flex; gap:40px; padding:7px 10px; border:1px solid #ccc; border-top:none; }
    .bi { display:flex; gap:8px; align-items:center; font-size:12px; }
    table { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
    th { background:#f0f0f0; padding:6px 10px; text-align:left; border-bottom:1px solid #ccc; border-right:1px solid #eee; font-size:11px; font-weight:bold; }
    th:last-child { border-right:none; }
    td { padding:5px 10px; border-bottom:1px solid #eee; border-right:1px solid #eee; font-size:11px; }
    td:last-child { border-right:none; }
    .totals { margin-top:10px; border:1px solid #ccc; }
    .tr { display:flex; justify-content:space-between; padding:5px 12px; border-bottom:1px solid #eee; font-size:11px; }
    .tr:last-child { border-bottom:none; font-weight:bold; background:#f5f5f5; padding:7px 12px; font-size:12px; }
    .signatures { margin-top:48px; display:flex; justify-content:space-between; }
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
    <h1>${(h.name || form.property || 'BANQUET').toUpperCase()}</h1>
    ${h.address || h.city ? `<p>${[h.address, h.city, h.pin].filter(Boolean).join(', ')}</p>` : ''}
    ${h.gstin ? `<p>GSTIN: ${h.gstin}</p>` : ''}
    ${h.stateName ? `<p>State Name : ${h.stateName}</p>` : ''}
    ${h.tel ? `<p>Tel: ${h.tel}</p>` : ''}
    ${h.email ? `<p>E-Mail : ${h.email}</p>` : ''}
    <h2>BANQUET PAYMENT RECEIPT</h2>
    <p>Reservation No: <strong>${form.reservationId}</strong> &nbsp;|&nbsp; Date: ${receiptDate}</p>
  </div>

  <div class="sec-hdr">RESERVATION DETAILS</div>
  <div class="details">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${form.guestName || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Mobile :</span><span>${form.mobileNumber || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Event Type :</span><span>${form.eventType || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">Function Room :</span><span>${form.functionRoom || '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">From Date :</span><span>${form.fromDate ? form.fromDate.format('DD MMM YYYY') : '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">To Date :</span><span>${form.toDate ? form.toDate.format('DD MMM YYYY') : '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">From Time :</span><span>${form.fromTime ? form.fromTime.format('hh:mm A') : '&mdash;'}</span></div>
    <div class="dc"><span class="lbl">To Time :</span><span>${form.toTime ? form.toTime.format('hh:mm A') : '&mdash;'}</span></div>
  </div>

  <div class="sec-hdr">PAYMENT DETAILS</div>
  <div class="bill-bar">
    <div class="bi"><span class="lbl">Bill Value :</span><strong>${fmt(totalBillValue)}</strong></div>
    <div class="bi"><span class="lbl">Receipt Date :</span><span>${receiptDate}</span></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:160px">Payment Mode</th>
        <th style="width:140px">Amount</th>
        <th style="width:160px">Reference</th>
        <th>Details</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${methodLabel}</strong></td>
        <td>${fmt(advanceAmt)}</td>
        ${payment.method === 'card' ? `<td>Card No.</td><td>${payment.cardNo || '&mdash;'}</td>` : ''}
        ${payment.method === 'cheque' ? `<td>Cheque No.</td><td>${payment.chequeNo || '&mdash;'}</td>` : ''}
        ${payment.method === 'banktransfer' ? `<td>Bank Name</td><td>${payment.bankTransferBankName || '&mdash;'}</td>` : ''}
        ${payment.method === 'upi' ? `<td>Payment App</td><td>${payment.upiApp || '&mdash;'}</td>` : ''}
        ${payment.method === 'cash' ? `<td></td><td></td>` : ''}
      </tr>
      ${payment.method === 'cheque' ? `
      <tr><td></td><td></td><td>Cheque Date</td><td>${payment.chequeDate ? payment.chequeDate.format('DD/MM/YYYY') : '&mdash;'}</td></tr>
      <tr><td></td><td></td><td>Bank Name</td><td>${payment.bankName || '&mdash;'}</td></tr>` : ''}
      ${payment.method === 'banktransfer' ? `
      <tr><td></td><td></td><td>UTR ID</td><td>${payment.bankTransferUtrId || '&mdash;'}</td></tr>` : ''}
      ${payment.method === 'card' && payment.cardUtrId ? `
      <tr><td></td><td></td><td>UTR ID</td><td>${payment.cardUtrId}</td></tr>` : ''}
      ${payment.method === 'upi' && payment.upiTransactionId ? `
      <tr><td></td><td></td><td>Transaction ID</td><td>${payment.upiTransactionId}</td></tr>` : ''}
    </tbody>
  </table>

  <div class="totals">
    <div class="tr"><span>Bill Value</span><span>${fmt(totalBillValue)}</span></div>
    <div class="tr"><span>Advance Paid</span><span>${fmt(advanceAmt)}</span></div>
    <div class="tr"><span>Balance Due</span><span>${fmt(balanceDue)}</span></div>
  </div>

  <div class="signatures">
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
    <div class="sig"><div class="sig-line">Cashier</div></div>
    <div class="sig"><div class="sig-line">Authorized Signatory</div></div>
  </div>
</div>
</body>
</html>`;
}

function SectionCard({ icon, title, subtitle, children }) {
  return (
    <Card
      sx={{
        borderRadius: 4,
        boxShadow: '0 16px 42px rgba(15, 23, 42, 0.06)',
        border: '1px solid rgba(148, 163, 184, 0.16)',
        overflow: 'visible'
      }}
    >
      <CardContent sx={{ p: { xs: 2, md: 3 } }}>
        <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 3 }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              color: '#fff',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              boxShadow: '0 10px 20px rgba(37, 99, 235, 0.25)'
            }}
          >
            {icon}
          </Box>
          <Box>
            <Typography variant="h3" sx={{ color: '#102a63', fontWeight: 700 }}>
              {title}
            </Typography>
            {subtitle ? (
              <Typography variant="body2" color="text.secondary">
                {subtitle}
              </Typography>
            ) : null}
          </Box>
        </Stack>
        {children}
      </CardContent>
    </Card>
  );
}

export default function BanquetReservation() {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const { id } = useParams();
  const { meta: liveMeta, mutating } = useSelector((state) => state.banquet);
  const [meta, setMeta] = useState(FALLBACK_META);
  const [form, setForm] = useState(buildInitialForm(FALLBACK_META.reservationId));
  const [loading, setLoading] = useState(true);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Payment dialog
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payment, setPayment] = useState(buildInitialPayment());
  const [pendingNavId, setPendingNavId] = useState(null);
  // Advance amount as it exists on the server right now — 0 for a brand-new reservation, or the
  // stored value when editing an existing one (set below wherever `reservation` loads). Compared
  // against form.advanceAmount on Save so the "Advance Amount Received" receipt dialog only opens
  // when a genuinely NEW/increased advance was just entered — not on every edit save regardless
  // of whether advance changed, and not when there's no advance at all (2026-07-31 fix).
  const [savedAdvanceAmount, setSavedAdvanceAmount] = useState(0);

  // Service items modal
  const [serviceItemsOpen, setServiceItemsOpen] = useState(false);

  // Additional charges dialog
  const [additionalChargesOpen, setAdditionalChargesOpen] = useState(false);
  const [draftCharges, setDraftCharges] = useState([]);

  useEffect(() => {
    let mounted = true;

    async function loadMeta() {
      try {
        const [response, reservation] = await Promise.all([
          dispatch(fetchBanquetMetaData()).unwrap(),
          id ? dispatch(fetchBanquetReservationById(id)).unwrap() : Promise.resolve(null)
        ]);
        if (!mounted) return;
        const nextMeta = { ...FALLBACK_META, ...response };
        setMeta(nextMeta);

        if (reservation) {
          setForm({
            id: reservation.id,
            reservationId: reservation.reservationId || nextMeta.reservationId,
            guestName: reservation.guestName || '',
            email: reservation.email || '',
            mobileNumber: reservation.mobileNumber || '',
            handledBy: reservation.handledBy || '',
            property: reservation.property || '',
            eventType: reservation.eventType || '',
            serviceManager: reservation.serviceManager || '',
            fromDate: reservation.fromDate ? dayjs(reservation.fromDate) : dayjs(),
            toDate: reservation.toDate ? dayjs(reservation.toDate) : dayjs(),
            fromTime: reservation.fromTime ? dayjs(reservation.fromTime, 'HH:mm') : dayjs('15:00', 'HH:mm'),
            toTime: reservation.toTime ? dayjs(reservation.toTime, 'HH:mm') : dayjs('18:45', 'HH:mm'),
            expectedGuests: reservation.expectedGuests || '',
            guaranteedGuests: reservation.guaranteedGuests || '',
            serviceItems: reservation.serviceItems || [],
            status: reservation.status || 'pending',
            billStatus: reservation.billStatus || '',
            functionRoom: reservation.functionRoom || '',
            hallCharges: reservation.hallCharges || '',
            ratePerPax: reservation.ratePerPax || '',
            additionalCharges: reservation.additionalCharges || [],
            companyName: reservation.companyName || '',
            gstinUin: reservation.gstinUin || '',
            address: reservation.address || '',
            state: reservation.state || '',
            stateCode: reservation.stateCode || '',
            pincode: reservation.pincode || '',
            companyEmail: reservation.companyEmail || '',
            companyMobile: reservation.companyMobile || '',
            advanceAmount: reservation.advanceAmount || ''
          });
          setSavedAdvanceAmount(Number(reservation.advanceAmount) || 0);
        } else {
          setForm((current) => ({
            ...current,
            reservationId: current.id ? current.reservationId : nextMeta.reservationId || current.reservationId,
            handledBy: current.handledBy || nextMeta.handledByOptions?.[0] || '',
            property: current.property || nextMeta.properties?.[0] || '',
            serviceManager: current.serviceManager || nextMeta.serviceManagerOptions?.[0] || '',
            functionRoom: current.functionRoom || nextMeta.functionRooms?.[0]?.label || ''
          }));
        }
      } catch (error) {
        if (!mounted) return;
        setFeedback({ type: 'warning', message: error?.message || 'Live banquet metadata could not be loaded. Showing fallback options.' });
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadMeta();
    return () => {
      mounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (Object.keys(liveMeta || {}).length) {
      setMeta((current) => ({ ...current, ...liveMeta }));
    }
  }, [liveMeta]);

  // Fixed 2026-07-05 — this used to fall back to meta.functionRooms[0] when nothing was
  // selected yet, which silently showed the FIRST room's capacity/floor as if it were chosen.
  const selectedRoom = useMemo(
    () => meta.functionRooms.find((room) => room.label === form.functionRoom) || null,
    [form.functionRoom, meta.functionRooms]
  );

  const estimatedRevenue = useMemo(
    () => (Number(form.hallCharges) || 0) + (Number(form.guaranteedGuests) || 0) * (Number(form.ratePerPax) || 0),
    [form.guaranteedGuests, form.hallCharges, form.ratePerPax]
  );

  const additionalChargesTotal = useMemo(
    () => form.additionalCharges.reduce((sum, c) => sum + (Number(c.amount) || 0), 0),
    [form.additionalCharges]
  );

  const totalBillValue = estimatedRevenue + additionalChargesTotal;
  const balanceAmount = Math.max(0, totalBillValue - (Number(form.advanceAmount) || 0));

  const balanceDue = Math.max(0, totalBillValue - (Number(form.advanceAmount) || 0));

  const guestCapacityError =
    selectedRoom && form.expectedGuests !== '' && Number(form.expectedGuests) > Number(selectedRoom.capacity)
      ? `Expected guests exceed ${selectedRoom.label} capacity of ${selectedRoom.capacity}.`
      : '';

  const requiredError =
    !form.guestName.trim() ||
    !form.mobileNumber.trim() ||
    !form.handledBy.trim() ||
    !form.property.trim() ||
    !form.eventType.trim() ||
    !form.serviceManager.trim() ||
    !form.functionRoom.trim() ||
    !form.fromDate ||
    !form.toDate ||
    !form.fromTime ||
    !form.toTime;

  const isSaveDisabled = mutating || requiredError;

  const setFieldValue = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleNumericField = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value === '' ? '' : value }));
  };

  const handleCompanyChange = (_, option) => {
    if (!option) {
      setFieldValue('companyName', '');
      return;
    }
    setForm((current) => ({
      ...current,
      companyName: typeof option === 'string' ? option : (option.companyName || ''),
      gstinUin: option.gstinUin || current.gstinUin,
      address: option.address || current.address,
      state: option.state || current.state,
      stateCode: option.stateCode || current.stateCode,
      pincode: option.pincode || current.pincode,
      companyEmail: option.companyEmail || current.companyEmail,
      companyMobile: option.companyMobile || current.companyMobile
    }));
  };

  // GST auto-lookup (2026-07-30) — a checksum-valid GSTIN typed directly (not picked from the
  // companyOptions autocomplete above) fetches Name/Address/State/State Code/PIN the same way
  // Hotel's booking dialogs do. Only fills fields the user hasn't already typed into.
  const handleGstinAutoFill = (data) => {
    setForm((current) => ({
      ...current,
      companyName: data.tradeName || data.legalName || current.companyName,
      address: data.address || current.address,
      state: data.state || current.state,
      stateCode: data.stateCode || current.stateCode,
      pincode: data.pincode || current.pincode,
    }));
  };

  const handleReset = () => {
    setForm(buildInitialForm(meta.reservationId || FALLBACK_META.reservationId));
    setFeedback({ type: '', message: '' });
  };

  const handleSave = async () => {
    if (isSaveDisabled) return;
    setFeedback({ type: '', message: '' });
    try {
      const payload = toApiPayload(form);
      const saved = form.id
        ? await dispatch(updateBanquetReservationEntry({ id: form.id, payload })).unwrap()
        : await dispatch(createBanquetReservationEntry(payload)).unwrap();
      const isNew = !form.id;
      setForm((current) => ({ ...current, id: saved.id, reservationId: saved.reservationId || current.reservationId }));

      // The "Advance Amount Received" dialog only makes sense when an advance is actually being
      // collected right now — a genuinely new or increased amount, not the same figure an edit
      // left untouched, and never a ₹0.00 advance (2026-07-31 fix).
      const newAdvance = Number(form.advanceAmount) || 0;
      const hasNewAdvance = newAdvance > savedAdvanceAmount;

      if (hasNewAdvance) {
        setSavedAdvanceAmount(newAdvance);
        setPayment(buildInitialPayment());
        if (isNew && saved.id) setPendingNavId(saved.id);
        setPaymentOpen(true);
      } else {
        // Land back on the Reservation List (2026-09-09, explicit request) — matches
        // handlePrintA4's own post-advance-receipt destination below; staying on/returning to the
        // single-reservation edit form after a successful Save was the actual complaint (it read
        // as "nothing happened"), not a deliberate stop-and-review step.
        dispatch(openSnackbar({ open: true, message: isNew ? 'Reservation created' : 'Reservation updated', severity: 'success' }));
        if (isNew && saved.id) navigate('/banquet');
      }
    } catch (error) {
      setFeedback({ type: 'error', message: error?.message || 'Unable to save banquet reservation.' });
    }
  };

  const handleClosePayment = () => {
    setPaymentOpen(false);
    if (pendingNavId) {
      // Same Reservation List destination as the Save path above and handlePrintA4 below —
      // closing the Advance Amount dialog without printing must not strand staff on the edit form
      // either.
      navigate('/banquet');
      setPendingNavId(null);
    }
  };

  const handlePrintA4 = async () => {
    // Persist the advance's payment method/reference (2026-07-19) — this "Received Via" step is
    // the only place it's actually chosen (not the create form; the method isn't known until the
    // receipt is printed), so this is the only place it can be saved. Best-effort: a save failure
    // here shouldn't block printing the receipt the guest is standing there waiting for.
    if (Number(form.advanceAmount) > 0 && form.id) {
      const m = payment.method;
      const detailFields =
        m === 'card'         ? { advanceCardDetails: { cardNo: payment.cardNo || '', utrId: payment.cardUtrId || '' } }
        : m === 'upi'         ? { advanceUpiDetails: { transactionId: payment.upiTransactionId || '', app: payment.upiApp || '' } }
        : m === 'banktransfer' ? { advanceBankTransferDetails: { bankName: payment.bankTransferBankName || '', utrId: payment.bankTransferUtrId || '' } }
        : m === 'cheque'      ? { advanceChequeDetails: { chequeNo: payment.chequeNo || '', chequeDate: payment.chequeDate?.format ? payment.chequeDate.format('YYYY-MM-DD') : '', bankName: payment.bankName || '' } }
        : {};
      try {
        await dispatch(updateBanquetReservationEntry({ id: form.id, payload: { advancePaymentMethod: m, ...detailFields } })).unwrap();
      } catch (error) {
        setFeedback({ type: 'error', message: error?.message || 'Receipt will print, but the payment reference could not be saved.' });
      }
    }
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) return;
    printWindow.document.write(
      generatePaymentPrintHTML({ form, payment, totalBillValue, printConfig })
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    setPaymentOpen(false);
    setPendingNavId(null);
    navigate('/banquet');
  };

  // Additional charges dialog handlers
  const handleOpenAdditionalCharges = () => {
    setDraftCharges(form.additionalCharges.map((c) => ({ ...c, key: c.key ?? Date.now() + Math.random() })));
    setAdditionalChargesOpen(true);
  };

  const handleAddDraftCharge = () => {
    setDraftCharges((prev) => [...prev, { key: Date.now(), name: '', amount: '' }]);
  };

  const handleDeleteDraftCharge = (key) => {
    setDraftCharges((prev) => prev.filter((c) => c.key !== key));
  };

  const handleDraftChargeChange = (key, field, value) => {
    setDraftCharges((prev) => prev.map((c) => (c.key === key ? { ...c, [field]: value } : c)));
  };

  const handleApplyCharges = () => {
    setFieldValue(
      'additionalCharges',
      draftCharges.filter((c) => c.name.trim())
    );
    setAdditionalChargesOpen(false);
  };

  const secondaryActionButtons = (
    <>
      <Button variant="outlined" color="secondary" onClick={handleReset}>
        Cancel
      </Button>
      <Button variant="contained" startIcon={<SaveRoundedIcon />} disabled={isSaveDisabled} onClick={handleSave}>
        {mutating ? 'Saving...' : 'Save / Confirm Booking'}
      </Button>
    </>
  );

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Box
        sx={{
          p: { xs: 2, md: 3 },
          minHeight: '100%',
          background: 'linear-gradient(180deg, #f4f7fb 0%, #eef3f9 100%)'
        }}
      >
        <Stack spacing={3}>
          <Box>
            <Typography variant="h2" sx={{ fontWeight: 800, color: '#0f2b5b' }}>
              Banquet Reservation
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Reserve halls, track billing, and keep banquet operations aligned from one workspace.
            </Typography>
          </Box>

          {(form.billStatus === 'paid' || form.status === 'confirmed') && (
            <Alert
              severity="success"
              icon={<PaymentRoundedIcon />}
              sx={{
                borderRadius: 2.5,
                border: '1px solid rgba(22,163,74,0.3)',
                '& .MuiAlert-message': { fontWeight: 600 }
              }}
            >
              Payment Confirmed — This reservation is confirmed and billing is complete. Status cannot be changed.
            </Alert>
          )}

          {feedback.message ? <Alert severity={feedback.type || 'info'}>{feedback.message}</Alert> : null}
          {guestCapacityError ? <Alert severity="warning">{guestCapacityError}</Alert> : null}

          {loading ? (
            <Stack alignItems="center" justifyContent="center" sx={{ py: 12 }}>
              <CircularProgress />
            </Stack>
          ) : (
            <Grid container spacing={3}>
              <Grid size={12}>
                <Stack spacing={3}>
                  {/* ── Guest / Party Details ── */}
                  <SectionCard icon={<PersonRoundedIcon />} title="Guest / Party Details" subtitle="Primary reservation contacts">
                    <Grid container spacing={2.5}>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField fullWidth label="Reservation ID" value={form.reservationId} InputProps={{ readOnly: true }} />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Guest Name"
                          value={form.guestName}
                          onChange={(e) => setFieldValue('guestName', e.target.value)}
                          required
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Email"
                          value={form.email}
                          onChange={(e) => setFieldValue('email', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Mobile Number"
                          value={form.mobileNumber}
                          onChange={(e) => setFieldValue('mobileNumber', e.target.value)}
                          required
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <Autocomplete
                          options={meta.handledByOptions || []}
                          value={form.handledBy}
                          onChange={(_, value) => setFieldValue('handledBy', value || '')}
                          freeSolo
                          renderInput={(params) => <TextField {...params} label="Handled By" required />}
                        />
                      </Grid>
                    </Grid>
                  </SectionCard>

                  {/* ── Event / Function Details ── */}
                  <SectionCard
                    icon={<EventRoundedIcon />}
                    title="Event / Function Details"
                    subtitle="Operational planning, timing, and room allocation"
                  >
                    <Grid container spacing={2.5}>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <Autocomplete
                          options={meta.properties || []}
                          value={form.property}
                          onChange={(_, value) => setFieldValue('property', value || '')}
                          renderInput={(params) => <TextField {...params} label="Property" required />}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <Autocomplete
                          options={meta.eventTypes || []}
                          value={form.eventType}
                          onChange={(_, value) => setFieldValue('eventType', value || '')}
                          renderInput={(params) => <TextField {...params} label="Event Type" required />}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <Autocomplete
                          options={meta.serviceManagerOptions || []}
                          value={form.serviceManager}
                          onChange={(_, value) => setFieldValue('serviceManager', value || '')}
                          freeSolo
                          renderInput={(params) => <TextField {...params} label="Service Manager" required />}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <DatePicker
                          label="From Date"
                          value={form.fromDate}
                          onChange={(value) => setFieldValue('fromDate', value)}
                          minDate={dayjs().subtract(1, 'day')}
                          slotProps={{ textField: { fullWidth: true, required: true } }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <DatePicker
                          label="To Date"
                          value={form.toDate}
                          onChange={(value) => setFieldValue('toDate', value)}
                          minDate={form.fromDate || dayjs().subtract(1, 'day')}
                          slotProps={{ textField: { fullWidth: true, required: true } }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TimePicker
                          label="From Time"
                          value={form.fromTime}
                          onChange={(value) => setFieldValue('fromTime', value)}
                          slotProps={{ textField: { fullWidth: true, required: true } }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TimePicker
                          label="To Time"
                          value={form.toTime}
                          onChange={(value) => setFieldValue('toTime', value)}
                          slotProps={{ textField: { fullWidth: true, required: true } }}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Expected Guests"
                          type="number"
                          value={form.expectedGuests}
                          onChange={handleNumericField('expectedGuests')}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Guaranteed Guests"
                          type="number"
                          value={form.guaranteedGuests}
                          onChange={handleNumericField('guaranteedGuests')}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                            Service Items
                          </Typography>
                          <Badge
                            badgeContent={form.serviceItems.length || null}
                            color="success"
                            sx={{ width: '100%', '& .MuiBadge-badge': { top: 8, right: 8 } }}
                          >
                            <Button
                              variant="outlined"
                              fullWidth
                              startIcon={<ListAltRoundedIcon />}
                              onClick={() => setServiceItemsOpen(true)}
                              sx={{
                                height: 42,
                                borderRadius: 2,
                                justifyContent: 'flex-start',
                                pl: 1.5,
                                color: form.serviceItems.length ? '#2e7d32' : 'text.secondary',
                                borderColor: form.serviceItems.length ? 'rgba(46,125,50,0.45)' : undefined
                              }}
                            >
                              {form.serviceItems.length
                                ? `${form.serviceItems.length} item${form.serviceItems.length > 1 ? 's' : ''} selected`
                                : 'Select service items'}
                            </Button>
                          </Badge>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <Autocomplete
                          options={meta.functionRooms?.map((room) => room.label) || []}
                          value={form.functionRoom}
                          onChange={(_, value) => setFieldValue('functionRoom', value || '')}
                          renderOption={(props, option) => {
                            const room = meta.functionRooms?.find((r) => r.label === option);
                            return (
                              <Box component="li" {...props} key={option}>
                                <Stack>
                                  <Typography variant="body2">{option}</Typography>
                                  {room?.floor && (
                                    <Typography variant="caption" color="text.secondary">
                                      {room.floor} · Capacity: {room.capacity} guests
                                    </Typography>
                                  )}
                                </Stack>
                              </Box>
                            );
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              label="Function Room"
                              required
                              helperText={selectedRoom ? `Floor: ${selectedRoom.floor} · Capacity: ${selectedRoom.capacity} guests` : ''}
                            />
                          )}
                        />
                      </Grid>

                      {/* Selected service items chips */}
                      {form.serviceItems.length > 0 && (
                        <Grid size={12}>
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                            {form.serviceItems.map((item) => (
                              <Chip
                                key={item}
                                label={item}
                                size="small"
                                onDelete={() => setFieldValue('serviceItems', form.serviceItems.filter((i) => i !== item))}
                                sx={{
                                  bgcolor: 'rgba(46,125,50,0.08)',
                                  color: '#2e7d32',
                                  border: '1px solid rgba(46,125,50,0.28)',
                                  fontWeight: 600,
                                  '& .MuiChip-deleteIcon': { color: 'rgba(46,125,50,0.55)' }
                                }}
                              />
                            ))}
                          </Box>
                        </Grid>
                      )}

                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Hall Hire Charges (₹)"
                          type="number"
                          value={form.hallCharges}
                          onChange={handleNumericField('hallCharges')}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Rate per Pax (₹)"
                          type="number"
                          value={form.ratePerPax}
                          onChange={handleNumericField('ratePerPax')}
                        />
                      </Grid>

                      {/* Live billing breakdown */}
                      {estimatedRevenue > 0 && (
                        <Grid size={12}>
                          <Box
                            sx={{
                              px: 2,
                              py: 1.25,
                              borderRadius: 2.5,
                              border: '1px solid rgba(37,99,235,0.18)',
                              background: 'linear-gradient(135deg, rgba(37,99,235,0.05) 0%, rgba(16,185,129,0.05) 100%)',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 1.5,
                              alignItems: 'center'
                            }}
                          >
                            <Typography variant="caption" sx={{ fontWeight: 700, color: '#163b74' }}>
                              Billing Breakdown:
                            </Typography>
                            {Number(form.hallCharges) > 0 && (
                              <Typography variant="caption" color="text.secondary">
                                Hall ₹{Number(form.hallCharges).toLocaleString('en-IN')}
                              </Typography>
                            )}
                            {Number(form.hallCharges) > 0 && Number(form.guaranteedGuests) > 0 && Number(form.ratePerPax) > 0 && (
                              <Typography variant="caption" sx={{ color: '#94a3b8' }}>+</Typography>
                            )}
                            {Number(form.guaranteedGuests) > 0 && Number(form.ratePerPax) > 0 && (
                              <Typography variant="caption" color="text.secondary">
                                {form.guaranteedGuests} pax × ₹{Number(form.ratePerPax).toLocaleString('en-IN')}
                              </Typography>
                            )}
                            <Typography variant="caption" sx={{ color: '#94a3b8' }}>=</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#2563eb' }}>
                              {currencyFormatter(estimatedRevenue)}
                            </Typography>
                          </Box>
                        </Grid>
                      )}

                      {/* Additional Charges button */}
                      <Grid size={{ xs: 12, md: 3 }}>
                        <Badge
                          badgeContent={form.additionalCharges.length}
                          color="primary"
                          sx={{ width: '100%', '& .MuiBadge-badge': { top: 10, right: 10 } }}
                        >
                          <Button
                            variant="outlined"
                            fullWidth
                            startIcon={<ListAltRoundedIcon />}
                            onClick={handleOpenAdditionalCharges}
                            sx={{ height: 56, borderRadius: 2, justifyContent: 'flex-start', pl: 2 }}
                          >
                            Additional Charges
                            {additionalChargesTotal > 0 && (
                              <Typography
                                component="span"
                                variant="caption"
                                sx={{ ml: 0.75, color: 'primary.main', fontWeight: 700 }}
                              >
                                ({currencyFormatter(additionalChargesTotal)})
                              </Typography>
                            )}
                          </Button>
                        </Badge>
                      </Grid>
                    </Grid>
                  </SectionCard>

                  {/* ── Company / Billing Details ── */}
                  <SectionCard
                    icon={<BusinessRoundedIcon />}
                    title="Company / Billing Details"
                    subtitle="Corporate billing and payment tracking"
                  >
                    <Grid container spacing={2.5}>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <Autocomplete
                          options={meta.companyOptions || []}
                          getOptionLabel={(option) => (typeof option === 'string' ? option : option?.companyName || '')}
                          value={(meta.companyOptions || []).find((option) => option.companyName === form.companyName) || null}
                          inputValue={form.companyName}
                          onChange={handleCompanyChange}
                          onInputChange={(_, value) => setFieldValue('companyName', value)}
                          freeSolo
                          renderInput={(params) => <TextField {...params} label="Company Name" />}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <GstinField
                          fullWidth
                          label="GSTIN/UIN No."
                          value={form.gstinUin}
                          onChange={(e) => setFieldValue('gstinUin', e.target.value)}
                          onAutoFill={handleGstinAutoFill}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 5 }}>
                        <TextField
                          fullWidth
                          multiline
                          minRows={3}
                          label="Address"
                          value={form.address}
                          onChange={(e) => setFieldValue('address', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <TextField
                          fullWidth
                          label="State"
                          value={form.state}
                          onChange={(e) => setFieldValue('state', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <TextField
                          fullWidth
                          label="State Code"
                          value={form.stateCode}
                          onChange={(e) => setFieldValue('stateCode', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <TextField
                          fullWidth
                          label="PIN Code"
                          value={form.pincode}
                          onChange={(e) => setFieldValue('pincode', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 4 }}>
                        <TextField
                          fullWidth
                          label="Email"
                          value={form.companyEmail}
                          onChange={(e) => setFieldValue('companyEmail', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 3 }}>
                        <TextField
                          fullWidth
                          label="Mobile"
                          value={form.companyMobile}
                          onChange={(e) => setFieldValue('companyMobile', e.target.value)}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, md: 5 }}>
                        <Box
                          sx={{
                            height: '100%',
                            minHeight: 76,
                            px: 2.25,
                            py: 1.5,
                            borderRadius: 3,
                            background: 'linear-gradient(135deg, rgba(37,99,235,0.10) 0%, rgba(16,185,129,0.12) 100%)',
                            border: '1px solid rgba(37,99,235,0.18)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 2
                          }}
                        >
                          <Box>
                            <Typography variant="subtitle1" sx={{ color: '#163b74', fontWeight: 700 }}>
                              Advance Amount (₹)
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Deposit / pre-payment received
                            </Typography>
                          </Box>
                          <TextField
                            sx={{ maxWidth: 180, bgcolor: '#fff', borderRadius: 2 }}
                            value={form.advanceAmount}
                            onChange={handleNumericField('advanceAmount')}
                            type="number"
                            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                          />
                        </Box>
                      </Grid>
                    </Grid>
                  </SectionCard>
                </Stack>
              </Grid>
            </Grid>
          )}

          {/* ── Action bar ── */}
          {isMobile ? (
            <Box
              sx={{
                position: 'fixed',
                left: '50%',
                transform: 'translateX(-50%)',
                bottom: 16,
                zIndex: 1200,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1.5
              }}
            >
              <Collapse in={mobileActionsOpen} timeout="auto" unmountOnExit sx={{ width: 'min(320px, calc(100vw - 32px))' }}>
                <Card
                  sx={{
                    borderRadius: 4,
                    boxShadow: '0 20px 38px rgba(15, 23, 42, 0.14)',
                    border: '1px solid rgba(148,163,184,0.18)',
                    backgroundColor: 'rgba(255,255,255,0.96)',
                    backdropFilter: 'blur(18px)'
                  }}
                >
                  <CardContent sx={{ p: 1.5 }}>
                    <Stack spacing={1.25}>{secondaryActionButtons}</Stack>
                  </CardContent>
                </Card>
              </Collapse>
              <Fab
                color="primary"
                onClick={() => setMobileActionsOpen((open) => !open)}
                sx={{ boxShadow: '0 16px 30px rgba(37, 99, 235, 0.28)' }}
              >
                {mobileActionsOpen ? <CloseRoundedIcon /> : <MenuRoundedIcon />}
              </Fab>
            </Box>
          ) : (
            <Card
              sx={{
                position: 'sticky',
                bottom: 12,
                zIndex: 11,
                borderRadius: 4,
                boxShadow: '0 20px 38px rgba(15, 23, 42, 0.14)',
                border: '1px solid rgba(148,163,184,0.18)',
                backgroundColor: 'rgba(255,255,255,0.94)',
                backdropFilter: 'blur(18px)'
              }}
            >
              <CardContent sx={{ px: { xs: 2, md: 3 }, py: 2 }}>
                <Stack direction="row" justifyContent="space-between" spacing={2} alignItems="center">
                  <Button variant="outlined" color="secondary" onClick={handleReset}>
                    Cancel
                  </Button>
                  <Button variant="contained" startIcon={<SaveRoundedIcon />} disabled={isSaveDisabled} onClick={handleSave}>
                    {mutating ? 'Saving...' : 'Save / Confirm Booking'}
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          )}

          {/* ── Service Items Selection Dialog ── */}
          <Dialog
            open={serviceItemsOpen}
            onClose={() => setServiceItemsOpen(false)}
            maxWidth="sm"
            fullWidth
            fullScreen={isMobile}
            PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
          >
            <DialogTitle sx={{ p: 0 }}>
              <Box sx={{ background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)', px: 3, py: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Box
                      sx={{
                        width: 44,
                        height: 44,
                        borderRadius: 2.5,
                        bgcolor: 'rgba(255,255,255,0.15)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <ListAltRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>Service Items</Typography>
                      <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', mt: 0.3 }}>
                        Tap to select or deselect
                      </Typography>
                    </Box>
                  </Stack>
                  <IconButton
                    size="small"
                    onClick={() => setServiceItemsOpen(false)}
                    sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
                  >
                    <CloseRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Box>
            </DialogTitle>

            <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
              {meta.serviceCategories?.length ? (
                <Stack spacing={2.5}>
                  {meta.serviceCategories.map((cat) => (
                    <Box key={cat.name}>
                      <Typography
                        variant="overline"
                        sx={{ fontWeight: 800, color: '#2e7d32', letterSpacing: 1.5, lineHeight: 1.2 }}
                      >
                        {cat.name}
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.875, mt: 0.75 }}>
                        {(cat.items || []).map((item) => {
                          const selected = form.serviceItems.includes(item);
                          return (
                            <Chip
                              key={item}
                              label={item}
                              clickable
                              onClick={() =>
                                setFieldValue(
                                  'serviceItems',
                                  selected
                                    ? form.serviceItems.filter((i) => i !== item)
                                    : [...form.serviceItems, item]
                                )
                              }
                              sx={
                                selected
                                  ? { bgcolor: '#2e7d32', color: '#fff', fontWeight: 700, border: '1px solid #2e7d32' }
                                  : {
                                      bgcolor: '#fff',
                                      color: '#2e7d32',
                                      fontWeight: 600,
                                      border: '1px solid rgba(46,125,50,0.35)',
                                      '&:hover': { bgcolor: 'rgba(46,125,50,0.06)' }
                                    }
                              }
                            />
                          );
                        })}
                      </Box>
                    </Box>
                  ))}
                </Stack>
              ) : (meta.serviceItemOptions || []).length ? (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.875 }}>
                  {(meta.serviceItemOptions || []).map((item) => {
                    const selected = form.serviceItems.includes(item);
                    return (
                      <Chip
                        key={item}
                        label={item}
                        clickable
                        onClick={() =>
                          setFieldValue(
                            'serviceItems',
                            selected ? form.serviceItems.filter((i) => i !== item) : [...form.serviceItems, item]
                          )
                        }
                        sx={
                          selected
                            ? { bgcolor: '#2e7d32', color: '#fff', fontWeight: 700, border: '1px solid #2e7d32' }
                            : { bgcolor: '#fff', color: '#2e7d32', fontWeight: 600, border: '1px solid rgba(46,125,50,0.35)' }
                        }
                      />
                    );
                  })}
                </Box>
              ) : (
                <Box sx={{ textAlign: 'center', py: 5, color: 'text.secondary' }}>
                  <ListAltRoundedIcon sx={{ fontSize: 42, mb: 1.5, opacity: 0.35 }} />
                  <Typography variant="body2" fontWeight={600}>No service categories configured yet.</Typography>
                  <Typography variant="caption">
                    Go to Banquet → Masters → Service Items to set them up.
                  </Typography>
                </Box>
              )}
            </DialogContent>

            <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
              <Button
                color="secondary"
                sx={{ borderRadius: 2 }}
                onClick={() => setFieldValue('serviceItems', [])}
                disabled={form.serviceItems.length === 0}
              >
                Clear All
              </Button>
              <Button
                variant="contained"
                onClick={() => setServiceItemsOpen(false)}
                sx={{
                  borderRadius: 2,
                  px: 3,
                  background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)',
                  '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
                }}
              >
                Done {form.serviceItems.length > 0 ? `(${form.serviceItems.length} selected)` : ''}
              </Button>
            </DialogActions>
          </Dialog>

          {/* ── Additional Charges Dialog ── */}
          <Dialog open={additionalChargesOpen} onClose={() => setAdditionalChargesOpen(false)} maxWidth="sm" fullWidth>
            <DialogTitle sx={{ pb: 1 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: 2.5,
                      display: 'grid',
                      placeItems: 'center',
                      color: '#2563eb',
                      backgroundColor: 'rgba(37,99,235,0.10)'
                    }}
                  >
                    <ListAltRoundedIcon />
                  </Box>
                  <Box>
                    <Typography variant="h3" sx={{ fontWeight: 700, color: '#102a63' }}>
                      Additional Charges
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Add extra items like box charge, decoration, sound system, etc.
                    </Typography>
                  </Box>
                </Stack>
                <IconButton onClick={() => setAdditionalChargesOpen(false)} size="small">
                  <CloseRoundedIcon />
                </IconButton>
              </Stack>
            </DialogTitle>
            <DialogContent sx={{ pt: 1 }}>
              <Stack spacing={1.5}>
                {draftCharges.length === 0 ? (
                  <Box
                    sx={{
                      py: 4,
                      textAlign: 'center',
                      borderRadius: 2,
                      border: '1px dashed rgba(148,163,184,0.4)',
                      color: 'text.secondary'
                    }}
                  >
                    <ListAltRoundedIcon sx={{ fontSize: 36, mb: 1, opacity: 0.4 }} />
                    <Typography variant="body2">No additional charges yet. Click below to add items.</Typography>
                  </Box>
                ) : (
                  draftCharges.map((charge, index) => (
                    <Stack key={charge.key} direction="row" spacing={1.25} alignItems="center">
                      <Typography
                        variant="caption"
                        sx={{ minWidth: 22, textAlign: 'center', color: 'text.secondary', fontWeight: 600 }}
                      >
                        {index + 1}.
                      </Typography>
                      <Autocomplete
                        sx={{ flex: 1 }}
                        options={CHARGE_SUGGESTIONS}
                        value={charge.name}
                        inputValue={charge.name}
                        onChange={(_, v) => handleDraftChargeChange(charge.key, 'name', v || '')}
                        onInputChange={(_, v) => handleDraftChargeChange(charge.key, 'name', v)}
                        freeSolo
                        renderInput={(params) => <TextField {...params} placeholder="Charge Name" size="small" />}
                      />
                      <TextField
                        sx={{ width: 148 }}
                        size="small"
                        placeholder="Amount"
                        type="number"
                        value={charge.amount}
                        onChange={(e) => handleDraftChargeChange(charge.key, 'amount', e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                      />
                      <IconButton size="small" color="error" onClick={() => handleDeleteDraftCharge(charge.key)}>
                        <DeleteOutlineRoundedIcon />
                      </IconButton>
                    </Stack>
                  ))
                )}

                <Button
                  variant="outlined"
                  startIcon={<AddRoundedIcon />}
                  onClick={handleAddDraftCharge}
                  sx={{ alignSelf: 'flex-start', mt: 0.5 }}
                >
                  Add Charge
                </Button>

                {draftCharges.some((c) => Number(c.amount) > 0) && (
                  <Box
                    sx={{
                      mt: 1,
                      px: 2,
                      py: 1.25,
                      borderRadius: 2,
                      bgcolor: 'rgba(37,99,235,0.06)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      Total Additional Charges
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#2563eb' }}>
                      {currencyFormatter(draftCharges.reduce((s, c) => s + (Number(c.amount) || 0), 0))}
                    </Typography>
                  </Box>
                )}
              </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
              <Button variant="outlined" color="secondary" onClick={() => setAdditionalChargesOpen(false)}>
                Cancel
              </Button>
              <Button variant="contained" onClick={handleApplyCharges}>
                Apply Charges
              </Button>
            </DialogActions>
          </Dialog>

          {/* ── Payment Details Dialog ── */}
          <Dialog open={paymentOpen} onClose={handleClosePayment} maxWidth="md" fullWidth>
            <DialogTitle sx={{ p: 0 }}>
              <Box
                sx={{
                  background: 'linear-gradient(135deg, #4a5e40 0%, #3a4d31 100%)',
                  px: 3,
                  py: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box
                    sx={{
                      width: 38,
                      height: 38,
                      borderRadius: 2,
                      display: 'grid',
                      placeItems: 'center',
                      backgroundColor: 'rgba(255,255,255,0.18)'
                    }}
                  >
                    <PaymentRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
                  </Box>
                  <Typography variant="h3" sx={{ color: '#fff', fontWeight: 700, letterSpacing: 0.5 }}>
                    PAYMENT DETAILS
                  </Typography>
                </Stack>
                <IconButton onClick={handleClosePayment} sx={{ color: 'rgba(255,255,255,0.8)' }}>
                  <CloseRoundedIcon />
                </IconButton>
              </Box>
            </DialogTitle>

            <DialogContent sx={{ p: 0 }}>
              {/* Bill Value & Receipt Date bar */}
              <Box
                sx={{
                  px: 3,
                  py: 1.75,
                  bgcolor: '#f8faf6',
                  borderBottom: '1px solid rgba(74,94,64,0.15)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 3,
                  alignItems: 'center'
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <Typography variant="body2" sx={{ fontWeight: 600, color: '#4a5e40' }}>
                    Bill Value :
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 800, color: '#1a3a1a', letterSpacing: 0.3 }}>
                    {currencyFormatter(totalBillValue)}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <Typography variant="body2" sx={{ fontWeight: 600, color: '#4a5e40', whiteSpace: 'nowrap' }}>
                    Receipt Date :
                  </Typography>
                  <DatePicker
                    value={payment.receiptDate}
                    onChange={(v) => setPayment((p) => ({ ...p, receiptDate: v }))}
                    slotProps={{ textField: { size: 'small', sx: { width: 160 } } }}
                  />
                </Stack>
              </Box>

              {/* Advance amount display */}
              <Box sx={{ px: 3, pt: 2.5, pb: 0 }}>
                <Box
                  sx={{
                    px: 2.5,
                    py: 1.5,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(16,185,129,0.08)',
                    border: '1px solid rgba(16,185,129,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <Typography variant="subtitle2" sx={{ color: '#0f9f6e', fontWeight: 700 }}>
                    Advance Amount Received
                  </Typography>
                  <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f9f6e' }}>
                    {currencyFormatter(form.advanceAmount)}
                  </Typography>
                </Box>
              </Box>

              {/* Payment method selector */}
              <Box sx={{ px: 3, pt: 2.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#333', mb: 1.25 }}>
                  Received Via
                </Typography>
                <ToggleButtonGroup
                  value={payment.method}
                  exclusive
                  onChange={(_, val) => { if (val) setPayment((p) => ({ ...p, method: val })); }}
                  size="small"
                  sx={{ flexWrap: 'wrap', gap: 0.75 }}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <ToggleButton
                      key={m.key}
                      value={m.key}
                      sx={{ px: 3, fontWeight: 600, borderRadius: '8px !important', border: '1px solid rgba(0,0,0,0.12) !important' }}
                    >
                      {m.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>

              {/* Reference fields for selected method */}
              {(() => {
                const selected = PAYMENT_METHODS.find((m) => m.key === payment.method);
                if (!selected || selected.refs.length === 0) return null;
                return (
                  <Box sx={{ px: 3, pt: 2 }}>
                    <Grid container spacing={1.5}>
                      {selected.refs.map((ref) => (
                        <Grid key={ref.key} size={{ xs: 12, sm: 4 }}>
                          {ref.type === 'date' ? (
                            <DatePicker
                              value={payment[ref.key]}
                              onChange={(v) => setPayment((p) => ({ ...p, [ref.key]: v }))}
                              slotProps={{ textField: { size: 'small', fullWidth: true, label: ref.label } }}
                            />
                          ) : (
                            <TextField
                              fullWidth
                              size="small"
                              label={ref.label}
                              value={payment[ref.key] || ''}
                              onChange={(e) => setPayment((p) => ({ ...p, [ref.key]: e.target.value }))}
                            />
                          )}
                        </Grid>
                      ))}
                    </Grid>
                  </Box>
                );
              })()}

              <Divider sx={{ mx: 3, my: 2.5 }} />

              {/* Summary cards */}
              <Box sx={{ px: 3, pb: 3 }}>
                <Grid container spacing={1.5}>
                  {[
                    { label: 'Bill Value', value: totalBillValue, color: '#2563eb', bg: 'rgba(37,99,235,0.08)' },
                    { label: 'Advance Paid', value: form.advanceAmount, color: '#0f9f6e', bg: 'rgba(16,185,129,0.08)' },
                    { label: 'Balance Due', value: balanceDue, color: balanceDue > 0 ? '#dd6b20' : '#0f9f6e', bg: balanceDue > 0 ? 'rgba(249,115,22,0.08)' : 'rgba(16,185,129,0.08)' }
                  ].map((item) => (
                    <Grid key={item.label} size={{ xs: 12, sm: 4 }}>
                      <Box
                        sx={{
                          p: 1.75,
                          borderRadius: 2.5,
                          bgcolor: item.bg,
                          textAlign: 'center',
                          border: `1px solid ${item.color}22`
                        }}
                      >
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                          {item.label}
                        </Typography>
                        <Typography variant="subtitle1" sx={{ fontWeight: 800, color: item.color, lineHeight: 1.2 }}>
                          {currencyFormatter(item.value)}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </Box>
            </DialogContent>

            <DialogActions
              sx={{
                px: 3,
                pb: 2.5,
                gap: 1,
                borderTop: '1px solid rgba(0,0,0,0.08)',
                bgcolor: '#fafafa'
              }}
            >
              <Button variant="outlined" color="secondary" onClick={handleClosePayment}>
                Close
              </Button>
              <Button
                variant="contained"
                startIcon={<PrintRoundedIcon />}
                onClick={handlePrintA4}
                sx={{
                  background: 'linear-gradient(135deg, #4a5e40 0%, #3a4d31 100%)',
                  '&:hover': { background: 'linear-gradient(135deg, #3a4d31 0%, #2d3d25 100%)' }
                }}
              >
                Print Receipt
              </Button>
            </DialogActions>
          </Dialog>
        </Stack>
      </Box>
    </LocalizationProvider>
  );
}
