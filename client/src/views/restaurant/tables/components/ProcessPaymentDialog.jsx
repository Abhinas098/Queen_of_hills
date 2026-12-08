import PropTypes from 'prop-types';
import { useState, useMemo, useEffect, useRef } from 'react';

import useAuth from '../../../../hooks/useAuth';
import { fetchCheckedInBookings } from '../../../../api/hotel';
import { useDispatch, useSelector } from '../../../../store';
import { fetchCompanies } from '../../../../store/slices/hotel';
import CompanyAutocompleteField from '../../../../ui-component/CompanyAutocompleteField';

import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PhoneAndroidRoundedIcon from '@mui/icons-material/PhoneAndroidRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import ReceiptRoundedIcon from '@mui/icons-material/ReceiptRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import DialogActions from '@mui/material/DialogActions';
import DialogTitle from '@mui/material/DialogTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import FormControl from '@mui/material/FormControl';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { IconCashEdit, IconWallet } from '@tabler/icons-react';
import { formatCurrency, printReceiptInBrowser, tableIsBar, withAbsoluteLogo, happyHourFields, discountTitle } from '../utils';
import { fetchNextBillNo, fetchCompanyLookup, fetchCustomerAccountBalance } from '../../../../api/restaurant';
import { checkPinelabsConfig, initiatePinelabs, pollPinelabsStatus, cancelPinelabs } from '../../../../api/pinlabsPayment';
import BillReceiptDialog from './BillReceiptDialog';
import QrPaymentNote, { useQrPaymentNote } from './QrPaymentNote';
import { ticketCount, TicketChip, TicketList, ticketsOfLine, useOrderTickets } from './TicketHistory';
import { itemDiscountKeys, restoredItemDiscounts, savedItemDiscounts } from '../itemDiscountDraft';
import { formatInput, formatName, formatPhone, formatSentences } from '../customerInput';
import { computeRestaurantTax } from '../restaurantTax';
import { computeSectionBill } from '../../../../api/billSections';
import { sectionBillEnabled, sectionRounding } from '../sectionBill';
import SpecialOfferBanner from './SpecialOfferBanner';
import GstinField from '../../../../ui-component/GstinField';
import { isValidGstin } from '../../../../utils/gstin';

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — free-text "Other" is
// covered by leaving the field blank/typing into Transaction ID; this is just a quick-pick list.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

// Discount and service charge boxes are typed only: no up and down arrows, and the mouse wheel does
// not change the figure.
const TYPE_ONLY = {
  '& input[type=number]': { MozAppearance: 'textfield' },
  '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': { WebkitAppearance: 'none', margin: 0 }
};
const keepOnWheel = (event) => event.target.blur();

// A soft pulse on the button to press next; still for people who ask for less motion.
const NUDGE = {
  animation: 'makeBillNudge 1.3s ease-in-out infinite',
  '@keyframes makeBillNudge': {
    '0%, 100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,104,44,0.65)' },
    '50%': { transform: 'scale(1.04)', boxShadow: '0 0 0 8px rgba(255,104,44,0)' }
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
};

const PAYMENT_METHODS = [
  { id: 'cash',          label: 'Cash',            icon: LocalAtmRoundedIcon,      color: '#16A34A' },
  { id: 'card',          label: 'Card',            icon: CreditCardRoundedIcon,    color: '#2563EB' },
  { id: 'upi',           label: 'UPI',             icon: QrCodeRoundedIcon,        color: '#7C3AED' },
  { id: 'banktransfer',  label: 'Bank Transfer',   icon: AccountBalanceRoundedIcon, color: '#0EA5E9' },
  { id: 'btc',           label: 'BTC — Pay Later', icon: IconCashEdit,             color: '#F7931A' },
  { id: 'hoadvance',     label: 'HO Advance',      icon: AccountBalanceWalletRoundedIcon, color: '#9333EA' },
  // On Account (2026-11-20, bar-shop) — guest/company wallet; overpayment becomes credit,
  // redeemable against a later bill. Tenant-gated (printConfig.onAccountEnabled), filtered below
  // the same way Post to Room is filtered by hasHotelModule.
  { id: 'onaccount',     label: 'On Account',      icon: IconWallet,               color: '#B45309' },
  { id: 'post-to-room',  label: 'Post to Room',    icon: HotelRoundedIcon,         color: '#1565c0' },
];

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as the Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function BillRow({ label, value, isDiscount = false }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body1" color="text.secondary">{label}</Typography>
      <Typography variant="body1" fontWeight={600} sx={{ color: isDiscount ? '#16A34A' : 'text.primary' }}>
        {value}
      </Typography>
    </Stack>
  );
}

// Single-page redesign (2026-11-19, UI only) — wraps each of the old wizard steps' content
// (unchanged render functions) in a collapsible panel instead of showing exactly one at a time.
function CollapsiblePanel({ panelRef, icon: Icon, iconColor, title, subtitle, open, active = false, tinted = false, onToggle, children }) {
  const accent = iconColor || '#475569';
  return (
    <Box
      ref={panelRef}
      sx={{
        width: '100%',
        minWidth: 0,
        borderRadius: 3,
        border: active ? `1.5px solid ${accent}` : '1px solid rgba(148,163,184,0.2)',
        bgcolor: '#fff',
        overflow: 'hidden',
        transition: 'border-color 0.15s ease'
      }}
    >
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        onClick={onToggle}
        sx={{
          px: 1.5, py: 0.5,
          minWidth: 0,
          cursor: 'pointer',
          bgcolor: active || tinted ? `${accent}14` : 'rgba(248,250,252,0.9)',
          borderBottom: open ? '1px solid rgba(148,163,184,0.15)' : 'none',
          '&:hover': { bgcolor: active || tinted ? `${accent}1F` : 'rgba(241,245,249,1)' }
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
          {Icon && <Icon sx={{ color: iconColor || '#475569', fontSize: 20, flexShrink: 0 }} />}
          <Stack direction="row" spacing={1} alignItems="baseline" sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" fontWeight={800} noWrap sx={{ flexShrink: 0, ...(tinted && { color: accent }) }}>{title}</Typography>
            {subtitle && (
              <Typography variant="caption" color="text.secondary" noWrap sx={{ minWidth: 0 }}>
                {subtitle}
              </Typography>
            )}
          </Stack>
        </Stack>
        <IconButton size="small" sx={{ flexShrink: 0 }}>
          {open ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
        </IconButton>
      </Stack>
      <Collapse in={open}>
        <Box sx={{ p: 2 }}>{children}</Box>
      </Collapse>
    </Box>
  );
}

export default function ProcessPaymentDialog({
  open,
  onClose,
  onConfirm,
  table = null,
  mergedTableNames = [],
  orderItems = [],
  orderType = 'dine-in',
  waiterName = '',
  pax = 0,
  companyBillDetails = null,
  // Event switch (2026-11-19) — the live order's current isEvent flag (set via the Pax dialog),
  // so reopening Payment for the same order shows the switch already ON. Overridden by a Print
  // Final Bill resume snapshot's own isEvent, if present (see the reset effect below).
  initialIsEvent = false,
  // Channel Type (2026-11-22, generalized) — mirrors initialIsEvent, the live order's current channelType.
  initialChannelType = '',
  tableOrders = [],
  initialCustomerDetails = null,
  initialDiscount = null,
  initialPostToRoom = null,
  onWhiteBillComplete = null,
  initialNc = null,
  onNcComplete = null,
  staffDiscountApplied = false,
  // Resume support (brain.md §26): when the active order already had its Final Bill printed
  // (order.billPrinted) before this dialog was closed with X, the parent re-opens it straight on
  // the Payment step instead of Bill Review, so staff don't redo steps already completed.
  initialStep = 0,
  // Bill number captured in the same resume-snapshot as initialCustomerDetails (brain.md §26) —
  // when the Final Bill was already printed for this table before it was closed with X, reusing
  // it here stops the reopened dialog from burning a fresh number off the shared sequence for a
  // bill that was already handed to the guest.
  initialBillNo = '',
  billPart = '',
  onDiscountChange = null,
  // Room Service order-time Dine/Bar hint (2026-08-10) — pre-fills rsBarBillChoice below from
  // whatever the staff picked in OrderPanel while adding items, so they don't have to re-pick the
  // same thing again here. Still just a starting point, not locked — staff can change it before
  // confirming, same as rsBarBillChoice always could.
  initialRoomServiceBillMode = 'dine',
  // Fires the moment a genuinely new bill number is drawn off the shared sequence (not on every
  // render — only when initialBillNo was empty and fetchNextBillNo actually ran), so the parent
  // can persist it onto the table right away, before Print Final Bill is ever clicked.
  onBillNoReserved = null,
  // Fires once the Final Bill actually prints (not merely on button click — see the plain-mode
  // branch of the BillReceiptDialog below), so the parent can call markOrderBillPrinted with a
  // resume-snapshot of this step's fields.
  onFinalBillPrinted = null,
  billPrintedBefore = false,
  onBillCopyPrinted = null,
  // Table Operations Lockdown (2026-09-13, agent.md) — true when this table's Final Bill has
  // already been printed and the current user isn't Super Admin. Hides the Back button on the
  // Customer Details/Payment steps (going back would re-open Bill Review's editable items/
  // discount, defeating the lock) and swaps in a "Reprint Final Bill" action on the Payment step
  // so staff still have a way to get another copy without touching anything.
  billLocked = false,
  // Manager exception to the lock above (2026-09-21, agent.md) — Manager role only, per explicit
  // client ask: staff sometimes hit Print Final Bill by mistake before filling in guest details or
  // applying a discount, and once billLocked hid the Back button entirely there was no way back in.
  // This ONLY reopens Customer Details (guest name/phone/address/company + discount reason) from
  // the Payment step; Bill Review (items, step 0) stays unreachable — its own Back button below is
  // still gated on plain `billLocked` with no exception, so items/bill number can never change.
  canEditLockedGuestDiscount = false,
}) {
  const tableDisplay =
    mergedTableNames && mergedTableNames.length > 0
      ? [table?.name, ...mergedTableNames].filter(Boolean).join('+')
      : table?.name || '';
  const { printConfig, modules, refreshUser } = useAuth();
  const dispatch = useDispatch();
  // Company Master (2026-10-22, agent.md) — same tenant-wide HotelCompanies list every other
  // CompanyAutocompleteField consumer reads; this is the first Restaurant consumer, so this
  // component now needs its own fetch (every hotel-side consumer already had this dispatched by a
  // sibling dialog/parent). Fetched once per dialog open below, not on every render.
  const companies = useSelector((s) => s.hotel.companies);
  useEffect(() => { if (open) dispatch(fetchCompanies()); }, [open, dispatch]);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock.
  const businessDateToday = useSelector((s) => s.businessDate.date);
  const botEnabled = !!printConfig?.botEnabled;
  // Separate KOT / BOT: food and drinks carry their own numbers, shown in place of the order number.
  const tickets = useOrderTickets(open && botEnabled, tableOrders, orderItems.map((item) => `${item.itemId}:${item.quantity}`).join(','));
  const ticketed = tickets.length > 0;
  const qrNote = useQrPaymentNote(open && !!printConfig?.qrOrderingEnabled, tableOrders);
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  const whiteBillEnabled = !!(printConfig?.whiteBillEnabled);
  // Sale Type Master (2026-11-23, unified) — flat, channel-independent list (/master/sale-type),
  // replacing the old per-channel nested Types list Channel Master used to keep on its "event" row.
  const saleTypeMasters = useSelector((s) => s.restaurant.saleTypeMasters || []);
  const menuItemsCatalog = useSelector((s) => s.restaurant.menuItems);
  // On Account (2026-11-20, bar-shop) — gates the "On Account" payment tile below, same
  // opt-in-by-default-false pattern as eventEnabled/whiteBillEnabled.
  const onAccountEnabled = !!(printConfig?.onAccountEnabled);
  const ncEnabled = !!(printConfig?.ncEnabled);
  const staffDiscountEnabled = !!(printConfig?.staffDiscountEnabled);
  const staffDiscountPercent = Number(printConfig?.staffDiscountPercent) || 0;
  const discountReasonMandatory = !!(printConfig?.discountReasonMandatory);
  const cardUpiDetailsMandatory = !!(printConfig?.cardUpiDetailsMandatory);
  // Defaults to true — Service Charge already existed unconditionally on every restaurant bill
  // before this tenant flag existed (see authController.js's own true-default fallback).
  // defaultServiceChargePercent is just the bill field's pre-fill value, not a same-named
  // shadow of the local editable `serviceChargePercent` state below.
  const serviceChargeEnabled = printConfig?.serviceChargeEnabled ?? true;
  const defaultServiceChargePercent = Number(printConfig?.serviceChargePercent) || 0;
  const pinelabsEnabled = !!(printConfig?.pinelabsEnabled);
  // Single-page redesign (2026-11-19) — same permission matrix billLocked/canEditLockedGuestDiscount
  // already had (agent.md 2026-09-21): previously a non-Manager simply had no Back button to reach
  // Customer Details once locked; Customer Details is now always visible on one page, so the
  // equivalent is disabling its fields instead of hiding the step. Manager (canEditLockedGuestDiscount)
  // is unaffected either way. Never applies to Bill Review/Payment — those were never gated by this.
  const customerFieldsLocked = billLocked && !canEditLockedGuestDiscount;
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  const contentRef = useRef(null);
  const autoFilledRef = useRef(new Set());
  const [configLoading, setConfigLoading] = useState(false);

  // Single-page redesign (2026-11-19, UI only — no logic change) — the 3-step wizard's content is
  // now shown as 3 always-mounted collapsible panels instead of exclusively one at a time. Footer
  // nav buttons expand + scroll to a panel; each panel's own chevron just collapses it. initialStep
  // (brain.md §26 resume support) now only decides which panel to scroll to on open, below.
  // Collapsed by default (2026-11-19, UI only) — most bills are walk-ins that never need these
  // fields (name/phone/address/Company Bill), so this panel now only opens when staff explicitly
  // click the "Customer Details" nav button, instead of always taking up scroll space.
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [paymentMethodOpen, setPaymentMethodOpen] = useState(true);
  // Which footer nav button shows the orange "active" state — purely a focus indicator, independent
  // of the open/collapsed booleans above (all 3 panels can be expanded at once).
  const [activeSection, setActiveSection] = useState('summary');
  const billSummaryRef = useRef(null);
  const customerDetailsRef = useRef(null);
  const paymentMethodRef = useRef(null);
  const scrollToPanel = (ref) => {
    setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  // Accordion behavior (2026-11-19, UI only) — only one section is open at a time now; opening one
  // via the footer nav closes the others instead of leaving them open underneath. Discount is a
  // special case: it's nested inside Bill Summary's own content, so opening it keeps Bill Summary
  // open too (otherwise there'd be nothing to show it inside).
  const openOnlySection = (key) => {
    setActiveSection(key);
    if (key === 'discount') {
      setDiscountSectionOpen(true);
      setDiscountFolded(false);
    }
    if (key === 'customer') setCustomerDetailsOpen(true);
    if (key === 'payment') setPaymentMethodOpen(true);
  };
  const [billNo, setBillNo] = useState('');
  // Room Service Dine/Bar bill-sequence choice (2026-08-10) — room-service has no
  // RestaurantTable, so tableIsBar(table) below can never be true for it; a room-service bill can
  // also genuinely mix Dine and Bar items in one order, unlike a physical Dine-in/Bar table. Staff
  // pick manually before a bill number is drawn (confirmed with user, mirrors
  // RoomServicePendingPanel.jsx's identical toggle). Irrelevant/unused for every other orderType.
  const [rsBarBillChoice, setRsBarBillChoice] = useState(false);
  const [serviceChargePercent, setServiceChargePercent] = useState('');
  const [discountTab, setDiscountTab] = useState(0);
  // Collapsible Discount card (2026-11-19, UI only) — same chevron-toggle pattern already used for
  // KOT History/Discount-in-Payment elsewhere in this file, so staff can collapse it when unused
  // instead of it always taking up scroll space.
  // Collapsed by default too (2026-11-19, UI only) — reachable via its own "Discount" nav button
  // in the footer now, so it doesn't need to stay open and take up scroll space by default.
  const [discountSectionOpen, setDiscountSectionOpen] = useState(false);
  // The header's chevron folds the card to its title; the footer's Discount button shows or removes it.
  const [discountFolded, setDiscountFolded] = useState(false);
  const discountRef = useRef(null);
  const [overallDiscType, setOverallDiscType] = useState('percent');
  const [discountType, setDiscountType] = useState('general');
  const [overallDiscValue, setOverallDiscValue] = useState('');
  const [appliedOverallDisc, setAppliedOverallDisc] = useState(null);
  const [itemDiscounts, setItemDiscounts] = useState({});
  const [kotHistoryOpen, setKotHistoryOpen] = useState(false);
  const [expandedKots, setExpandedKots] = useState(new Set());

  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [custAddress, setCustAddress] = useState('');
  // State/State Code/PIN Code (2026-07-30) — auto-filled from either the internal past-bill
  // lookup below or the external GST-portal lookup (GstinField's onAutoFill), always editable.
  const [custState, setCustState] = useState('');
  const [custStateCode, setCustStateCode] = useState('');
  const [custPincode, setCustPincode] = useState('');
  const [isCompany, setIsCompany] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  // Event switch (2026-11-19) — same persisted-flag pattern as isCompany, but no sub-fields; lets
  // staff flag this bill as catering a restaurant event here too, in case it wasn't set at Pax
  // entry (OrderPanel.jsx's Enter Pax dialog).
  const [isEvent, setIsEvent] = useState(false);
  // Channel Type (2026-11-22, generalized) — paired with isEvent above, picked from the "Event"
  // channel's own Types list.
  const [channelType, setChannelType] = useState('');
  // Auto-fill from a past bill (2026-07-28) — matches HotelRoomBookingDialog's phone-based
  // guest-profile auto-fill; here it searches PosTransaction's own bill history by GSTIN
  // (preferred, tried first server-side) or phone, filling companyName/billingAddress only.
  const [companyMatched, setCompanyMatched] = useState(false);
  const companyLookupRef = useRef();

  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [selectedMethod, setSelectedMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — same field/reasoning as Hotel/Banquet's identical
  // addition. Hidden for whole-bill Post to Room/BTC/HO Advance — nothing collected now.
  const [paymentDate, setPaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [cashReceived, setCashReceived] = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId, setBankTransferUtrId] = useState('');
  // UPI / Card detail capture (2026-07-16) — unlike Bank Transfer these are OPTIONAL (no `*`,
  // no validation gating canConfirm): cashiers can note them when convenient but a bill isn't
  // blocked on it.
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp, setUpiApp] = useState('');
  const [cardNo, setCardNo] = useState('');
  const [cardUtrId, setCardUtrId] = useState('');
  const [isSplit, setIsSplit] = useState(false);
  const [splitPayments, setSplitPayments] = useState([
    { method: 'cash', amount: '' },
    { method: 'card', amount: '' }
  ]);
  const [btcConfirmOpen, setBtcConfirmOpen] = useState(false);
  // On Account (2026-11-20, bar-shop) — amount staff actually tendered now (can be less than the
  // bill, drawing the shortfall from onAccountBalance below, or more, depositing the excess as
  // credit). onAccountBalance/onAccountName are the live lookup result for whatever guest
  // phone/company is currently filled in — refetched by the effect further below.
  const [onAccountTendered, setOnAccountTendered] = useState('');
  const [onAccountBalance, setOnAccountBalance] = useState(0);
  const [onAccountName, setOnAccountName] = useState('');
  const [onAccountLoading, setOnAccountLoading] = useState(false);
  const [billPreviewOpen, setBillPreviewOpen] = useState(false);
  // Pine Labs terminal state
  const [terminalTxn, setTerminalTxn] = useState(null); // { transactionNumber, ptrid, status }
  const [terminalError, setTerminalError] = useState('');
  const terminalPollRef = useRef(null);
  // Multi-terminal (2026-11-19) — list fetched once Pine Labs is enabled; picker only rendered
  // when there's more than one, so a tenant with a single terminal sees no UI change at all.
  const [pinelabsTerminals, setPinelabsTerminals] = useState([]);
  const [selectedTerminalId, setSelectedTerminalId] = useState('');
  const [billPreviewWhiteMode, setBillPreviewWhiteMode] = useState(false);
  const [whiteBillRemarkOpen, setWhiteBillRemarkOpen] = useState(false);
  const [whiteBillRemark, setWhiteBillRemark] = useState('');
  // NC (Non-Chargeable) bill preview (2026-07-10) — mirrors White Bill's price-less preview
  // exactly, but the reason was already captured earlier (OrderPanel's NC tag, initialNc), so
  // there's no remark dialog here — clicking the button opens the preview directly.
  const [billPreviewNcMode, setBillPreviewNcMode] = useState(false);
  // Manual WhatsApp/Email send-on-print (2026-11-16) — set by the Final Bill preview's own Print
  // click, read once below when reporting onFinalBillPrinted's snapshot upward.
  const billSendPrefRef = useRef({ sendWhatsapp: false, sendEmail: false, email: '' });
  const [done, setDone] = useState(false);

  // Post to Room state
  const [hotelBookings, setHotelBookings] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);

  // Set only by a staff action on the discount, so restoring it on open never saves it again.
  const discountTouchedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    discountTouchedRef.current = false;
    setConfigLoading(true);
    refreshUser().catch(() => {}).finally(() => setConfigLoading(false));
    setCustomerDetailsOpen(true);
    setPaymentMethodOpen(true);
    // Resume support (brain.md §26) — a reopened locked bill (initialStep===2, Print Final Bill
    // already clicked) used to land straight on the Payment step; now it scrolls straight to the
    // Payment Method panel instead, same destination.
    if (initialStep === 2) {
      setActiveSection('payment');
      scrollToPanel(paymentMethodRef);
    } else {
      setActiveSection('summary');
    }
    // Resume a number already drawn for this table's occupancy (Print Final Bill/White/NC Bill
    // was clicked at least once already, or a reopen after that) — otherwise leave `billNo` empty.
    // Deliberately does NOT draw a new one here: drawing on dialog-open would number bills in the
    // order staff happened to open this dialog / add items, not the order tables actually finish
    // and print — see ensureBillNo below, which is the only place a fresh number is ever drawn
    // (brain.md §26.7).
    setBillNo(initialBillNo || '');
    setRsBarBillChoice(initialRoomServiceBillMode === 'bar');
    // Pre-fills from the tenant's configured default (still editable per bill) — blank when the
    // tenant hasn't set one, matching today's exact behavior for every tenant that hasn't.
    setServiceChargePercent(serviceChargeEnabled && defaultServiceChargePercent > 0 ? String(defaultServiceChargePercent) : '');
    setDiscountTab(0);
    setDiscountSectionOpen(false);
    setDiscountFolded(false);
    setOverallDiscType('percent');
    setOverallDiscValue('');
    // Staff Discount toggled on in OrderPanel + tenant has it configured → auto-apply the
    // admin-defined % as a locked discount (no manual entry, no removing/changing the type).
    if (staffDiscountApplied && staffDiscountEnabled && staffDiscountPercent > 0) {
      setDiscountType('staff');
      setAppliedOverallDisc({ type: 'percent', value: staffDiscountPercent, locked: true });
    } else if (initialDiscount && Number(initialDiscount.value) > 0) {
      // Resume a discount already applied + printed for this table (see initialDiscount prop
      // comment) — restored as an ordinary, still-editable general discount, same as if staff had
      // just entered it fresh.
      const special = initialDiscount.specialOffer?.customerId ? initialDiscount.specialOffer : null;
      setDiscountType(special ? 'promotional' : initialDiscount.category || 'general');
      setAppliedOverallDisc({
        type: initialDiscount.type === 'percent' ? 'percent' : 'flat',
        value: Number(initialDiscount.value),
        ...(special && { special })
      });
    } else {
      setAppliedOverallDisc(null);
      setDiscountType(initialDiscount?.itemDiscounts?.length ? initialDiscount.category || 'general' : 'general');
    }
    // Item discounts saved with this bill; the Item tab then shows their percentages.
    setItemDiscounts(restoredItemDiscounts(initialDiscount?.itemDiscounts));
    if (initialDiscount?.itemDiscounts?.length) setDiscountTab(1);
    setKotHistoryOpen(false);
    setExpandedKots(new Set());
    // Pre-fill guest name from room tag if no explicit customer details
    setCustName(initialPostToRoom?.guestName || initialCustomerDetails?.name || '');
    setCustPhone(formatPhone(initialPostToRoom?.phone || initialCustomerDetails?.phone));
    // Restored from the Print Final Bill resume snapshot (2026-10-01) — empty for a fresh bill.
    setDiscountReason(initialDiscount?.reason ?? initialCustomerDetails?.discountReason ?? '');
    setCustAddress(initialCustomerDetails?.address || companyBillDetails?.billingAddress || '');
    // State/State Code/Pincode restored from the Print Final Bill resume snapshot too (2026-10-02) —
    // they used to come only from companyBillDetails (empty on a resume), so the second print of the
    // same bill lost them. Falls back to companyBillDetails exactly as before when there's no snapshot.
    setCustState(initialCustomerDetails?.state || companyBillDetails?.billingState || '');
    setCustStateCode(initialCustomerDetails?.stateCode || companyBillDetails?.billingStateCode || '');
    setCustPincode(initialCustomerDetails?.pincode || companyBillDetails?.billingPincode || '');
    setIsCompany(initialCustomerDetails?.isCompany ?? Boolean(companyBillDetails?.enabled));
    setCompanyName(initialCustomerDetails?.companyName || companyBillDetails?.companyName || '');
    setGstin(initialCustomerDetails?.gstin || companyBillDetails?.gstin || '');
    // Event switch (2026-11-19) — resume snapshot (Print Final Bill reopened) wins, otherwise the
    // live order's own flag (initialIsEvent, set via the Pax dialog) carries over.
    setIsEvent(initialCustomerDetails?.isEvent ?? !!initialIsEvent);
    setChannelType(initialCustomerDetails?.channelType ?? initialChannelType ?? '');
    setCompanyMatched(false);
    clearTimeout(companyLookupRef.current);
    // Pre-select "Post to Room" payment method if order is already tagged to a room — that's a
    // real contextual default (the order IS tagged to a room). Otherwise no method is pre-picked
    // (2026-09-26 fix, was 'cash' — staff must explicitly choose, including for an "In-House
    // Guest" paying now at the counter, chargeToRoom: false, 2026-07-11). The room/guest identity
    // is still carried through either way (see the result-building block below).
    setSelectedMethod(initialPostToRoom && initialPostToRoom.chargeToRoom !== false ? 'post-to-room' : '');
    setCashReceived('');
    setBankTransferBankName('');
    setBankTransferUtrId('');
    setUpiTransactionId('');
    setUpiApp('');
    setCardNo('');
    setCardUtrId('');
    setIsSplit(false);
    setSplitPayments([{ method: 'cash', amount: '' }, { method: 'card', amount: '' }]);
    autoFilledRef.current = new Set();
    setBtcConfirmOpen(false);
    setDone(false);
    setSelectedRoom(initialPostToRoom || null);
    // Seed the room list so the autocomplete shows the pre-tagged room immediately;
    // the selectedMethod effect will fetch the full list once selectedMethod changes.
    setHotelBookings(initialPostToRoom ? [initialPostToRoom] : []);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps


  // Auto-fetch company details from a past bill once a valid GSTIN or a 10-digit phone is typed
  // — neither field is required for the fetch itself, it just opportunistically fills in
  // companyName/billingAddress when a match exists (2026-07-28). Debounced like the hotel
  // module's phone-based guest-profile fetch. Only fills companyName/billingAddress — never
  // overwrites the GSTIN/phone the cashier is actively typing, so there's no feedback loop.
  useEffect(() => {
    if (!isCompany) { setCompanyMatched(false); return; }
    const phoneDigits = custPhone.replace(/\D/g, '');
    const gstinValid  = isValidGstin(gstin);
    if (!gstinValid && phoneDigits.length < 10) { setCompanyMatched(false); return; }
    clearTimeout(companyLookupRef.current);
    companyLookupRef.current = setTimeout(async () => {
      try {
        const data = await fetchCompanyLookup({
          gstin: gstinValid ? gstin.trim().toUpperCase() : '',
          phone: phoneDigits.length >= 10 ? phoneDigits : '',
        });
        if (data?.found) {
          if (data.companyName)    setCompanyName(data.companyName);
          if (data.billingAddress) setCustAddress(data.billingAddress);
          if (data.billingState)     setCustState(data.billingState);
          if (data.billingStateCode) setCustStateCode(data.billingStateCode);
          if (data.billingPincode)   setCustPincode(data.billingPincode);
          setCompanyMatched(true);
        } else {
          setCompanyMatched(false);
        }
      } catch { setCompanyMatched(false); }
    }, 500);
    return () => clearTimeout(companyLookupRef.current);
  }, [isCompany, gstin, custPhone]);

  // External GST-portal lookup (2026-07-30, GstinField's onAutoFill) — complements the past-bill
  // lookup above: that one only finds a match if THIS tenant has billed the same GSTIN before,
  // this one works for a brand-new company never seen before. Only fills fields still blank, so
  // it never clobbers what the cashier already typed or what the past-bill match already filled.
  const handleGstinAutoFill = (data) => {
    if (data.legalName || data.tradeName) setCompanyName((p) => data.tradeName || data.legalName || p);
    if (data.address)   setCustAddress((p) => data.address || p);
    if (data.state)     setCustState((p) => data.state || p);
    if (data.stateCode) setCustStateCode((p) => data.stateCode || p);
    if (data.pincode)   setCustPincode((p) => data.pincode || p);
  };

  // One split leg can be posted to a room instead of collected now (2026-07-10) — e.g. part cash,
  // part settled at hotel checkout. At most one leg may be 'room' (enforced in updateSplit).
  // Declared here (ahead of the billing-calculations block below) so the room-fetch effect right
  // after it can reference hasSplitRoomLeg without a temporal-dead-zone error (agent.md §11).
  const splitRoomLeg    = isSplit ? splitPayments.find((p) => p.method === 'room') : null;
  const hasSplitRoomLeg = !!splitRoomLeg;
  // A split leg can also be BTC (2026-08-10) — part collected now, part billed to a company
  // account. Requires the same customer/company + phone (btcCustomerValid below) as a whole-bill
  // BTC payment, since we still need to know who to bill for that leg.
  const hasSplitBtcLeg  = isSplit && splitPayments.some((p) => p.method === 'btc');

  // Fetch checked-in hotel rooms when Post to Room is selected — also when a split leg is set
  // to 'room', same room-search state reused either way (only one room per bill). Keyed on
  // hasSplitRoomLeg (not the raw splitPayments array) so typing a split amount doesn't re-fetch
  // on every keystroke.
  const needsRoomPicker = selectedMethod === 'post-to-room' || hasSplitRoomLeg;
  useEffect(() => {
    if (!needsRoomPicker) { setSelectedRoom(null); return; }
    setLoadingRooms(true);
    fetchCheckedInBookings()
      .then(setHotelBookings)
      .catch(() => setHotelBookings([]))
      .finally(() => setLoadingRooms(false));
  }, [needsRoomPicker]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear Pine Labs polling on unmount
  useEffect(() => () => clearInterval(terminalPollRef.current), []);

  // Multi-terminal (2026-11-19) — fetch the enabled-terminal list once Pine Labs is on, so the
  // picker below can decide whether to render (>1 terminal) or stay invisible (0 or 1, same as
  // today's behavior). pinelabsEnabled is a derived const declared above, safe to depend on here.
  useEffect(() => {
    if (!pinelabsEnabled) { setPinelabsTerminals([]); setSelectedTerminalId(''); return; }
    checkPinelabsConfig()
      .then((res) => {
        const terminals = res.data?.data?.terminals || [];
        setPinelabsTerminals(terminals);
        setSelectedTerminalId(terminals.length ? terminals[0].terminalId : '');
      })
      .catch(() => setPinelabsTerminals([]));
  }, [pinelabsEnabled]);

  // ── Billing calculations ──
  const adjustedRows = useMemo(() => {
    const keys = itemDiscountKeys(orderItems);
    return orderItems.map((item, idx) => {
      const disc = itemDiscounts[keys[idx]];
      const discAmt = disc?.value > 0
        ? Math.round(item.lineTotal * Math.min(Number(disc.value), 100) / 100 * 100) / 100
        : 0;
      return { ...item, _idx: idx, _discKey: keys[idx], discAmt, adjustedAmount: item.lineTotal - discAmt };
    });
  }, [orderItems, itemDiscounts]);

  const subtotalAdj = useMemo(
    () => adjustedRows.reduce((s, r) => s + r.adjustedAmount, 0),
    [adjustedRows]
  );

  const overallDiscAmt = useMemo(() => {
    if (!appliedOverallDisc) return 0;
    if (appliedOverallDisc.type === 'percent')
      return Math.round(subtotalAdj * Math.min(appliedOverallDisc.value, 100) / 100 * 100) / 100;
    return Math.min(Number(appliedOverallDisc.value), subtotalAdj);
  }, [appliedOverallDisc, subtotalAdj]);

  const postDiscSubtotal = Math.max(0, subtotalAdj - overallDiscAmt);
  // Discount Reason Mandatory (2026-08-06, agent.md) — covers both the Overall discount
  // (appliedOverallDisc/overallDiscAmt) and any per-item discounts (itemDiscounts/adjustedRows'
  // own discAmt), since either one lowers the bill and the server computes its own
  // `discountAmount` from the combined net effect (posController.js checkoutOrder).
  const totalItemDiscAmt = adjustedRows.reduce((s, r) => s + (r.discAmt || 0), 0);
  const hasAnyDiscount = overallDiscAmt > 0 || totalItemDiscAmt > 0;
  const discountMandatoryActive = discountReasonMandatory && hasAnyDiscount;
  // Sent with the bill only while the offer is its one discount.
  const specialOffer = overallDiscAmt > 0 && totalItemDiscAmt === 0 ? appliedOverallDisc?.special : undefined;
  const discountName = discountTitle({ occasion: specialOffer?.occasion, discountType });
  // "(Flat)" only says something about a plain discount.
  const discountLabel = appliedOverallDisc
    ? appliedOverallDisc.type === 'percent'
      ? `${discountName} (${appliedOverallDisc.value}%)`
      : discountName === 'Discount'
        ? 'Discount (Flat)'
        : discountName
    : 'Discount';
  const scPct = serviceChargeEnabled ? Math.max(0, parseFloat(serviceChargePercent) || 0) : 0;
  const serviceChargeAmt = Math.round(postDiscSubtotal * scPct / 100 * 100) / 100;
  const taxBase = postDiscSubtotal + serviceChargeAmt;
  // Held at nothing while the fresh config is loading.
  const billTax = computeRestaurantTax(
    adjustedRows.map((r) => ({ itemId: r.itemId, category: r.category, amount: r.adjustedAmount })),
    taxBase,
    menuItemsCatalog,
    gstRegistered,
    vatRegistered && !configLoading
  );
  const { cgst: cgstAmount, sgst: sgstAmount, gst: gstBaseAmt, vat: vatAmount, tax: taxAmount, label: taxLabel, splitGst, halfRateLabel } = billTax;
  const grandTotalExact = postDiscSubtotal + serviceChargeAmt + taxAmount;
  // Section-wise Bill: with two or more sections, each is rounded on its own and added. The server
  // works the sections out; until it answers, payment waits. A per-item discount, room service or a
  // failed request keeps the one round off, and sectionRoundOff tells checkout which one was shown.
  const sectionLines = adjustedRows.map((row) => ({
    itemId: row.itemId,
    isOpenItem: row.isOpenItem === true,
    category: row.category || '',
    quantity: Number(row.quantity) || 0,
    unitPrice: (Number(row.adjustedAmount) || 0) / (Number(row.quantity) || 1)
  }));
  const sectionKey =
    open && sectionBillEnabled() && orderType !== 'room-service' && totalItemDiscAmt === 0 && sectionLines.length > 0
      ? JSON.stringify([sectionLines, overallDiscAmt])
      : '';
  const [sectionData, setSectionData] = useState({ key: '', sections: null });
  useEffect(() => {
    if (!sectionKey) return undefined;
    let cancelled = false;
    const [items, discountAmount] = JSON.parse(sectionKey);
    computeSectionBill({ items, discountAmount })
      .then((data) => { if (!cancelled) setSectionData({ key: sectionKey, sections: data?.sections || null }); })
      .catch(() => { if (!cancelled) setSectionData({ key: sectionKey, sections: null }); });
    return () => { cancelled = true; };
  }, [sectionKey]);
  const sectionPending = Boolean(sectionKey) && sectionData.key !== sectionKey;
  const sectionTotals = sectionKey && !sectionPending ? sectionRounding(sectionData.sections, serviceChargeAmt) : null;
  const sectionRoundOff = Boolean(sectionTotals);
  const grandTotalRounded = sectionTotals ? sectionTotals.payable : Math.round(grandTotalExact);
  const roundOff = +(grandTotalRounded - grandTotalExact).toFixed(2);

  const cashChange = (parseFloat(cashReceived) || 0) - grandTotalRounded;
  const splitTotal = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const splitRemaining = grandTotalRounded - splitTotal;

  const isBtcMode      = selectedMethod === 'btc' && !isSplit;
  const isPostToRoom   = selectedMethod === 'post-to-room' && !isSplit;
  const isBankTransferMode = selectedMethod === 'banktransfer' && !isSplit;
  const isUpiMode  = selectedMethod === 'upi' && !isSplit;
  const isCardMode = selectedMethod === 'card' && !isSplit;
  const isOnAccountMode = selectedMethod === 'onaccount' && !isSplit;
  const btcCustomerValid =
    (custName.trim() !== '' || (isCompany && companyName.trim() !== '')) &&
    custPhone.trim() !== '';
  // On Account (2026-11-20) — "mandatory fill guest details OR company details" per the client
  // ask: either a Guest Name + Phone, or (with Is Company toggled) Company Bill's own
  // name/companyName/GSTIN fields — the latter is already enforced by companyDetailsValid below
  // (ANDed into canConfirm for every payment method), so isCompany alone is enough to satisfy the
  // "company details" half here.
  const onAccountCustomerValid =
    (custName.trim() !== '' && custPhone.trim() !== '') || isCompany;
  // Phone is only mandatory on the guest path — the company path's own required fields are
  // companyDetailsValid's job, not this field's.
  const onAccountPhoneRequired = isOnAccountMode && !isCompany;
  const onAccountAvailable = onAccountBalance + (parseFloat(onAccountTendered) || 0);
  const onAccountSufficient = onAccountAvailable >= grandTotalRounded - 0.01;
  // What the balance will actually become after this bill — existing balance plus the net change
  // (tendered minus bill), not "available minus bill" (that double-counted the existing balance).
  const onAccountBalanceAfterPreview = onAccountBalance + (parseFloat(onAccountTendered) || 0) - grandTotalRounded;
  const bankTransferValid = bankTransferBankName.trim() !== '' && bankTransferUtrId.trim() !== '';
  // Card/UPI Details Mandatory (2026-11-13) — same opt-in tenant switch as Bank Transfer's
  // always-required Bank Name/UTR ID above, gated off by default so existing tenants keep
  // today's "optional" behavior.
  const cardValid = !cardUpiDetailsMandatory || !isCardMode || cardNo.trim() !== '';
  const upiValid  = !cardUpiDetailsMandatory || !isUpiMode  || upiTransactionId.trim() !== '';
  // The same rule for each card / UPI part of a split payment.
  const splitDetailsValid = !cardUpiDetailsMandatory || !isSplit || splitPayments.every((p) => !(parseFloat(p.amount) > 0)
    || (p.method === 'card' ? !!p.cardNo?.trim() : p.method === 'upi' ? !!p.upiTransactionId?.trim() : true));
  // Discount Reason Mandatory (2026-08-06) — Customer Name, Phone and a typed Reason are required
  // once a discount has been applied and the tenant has this feature turned on.
  const discountMandatoryValid = !discountMandatoryActive
    || (custName.trim() !== '' && custPhone.trim() !== '' && discountReason.trim() !== '');

  // Company Bill validation (2026-11-19) — same rule the old step1 "Next" button used to gate
  // reaching the Payment step with (isCompany && (!custName.trim() || !companyName.trim() ||
  // !isValidGstin(gstin))) disabling it; folded into canConfirm now that there's no separate step
  // to block, per explicit instruction to keep validation identical, just moved to the final button.
  const companyDetailsValid = !isCompany || (!!custName.trim() && !!companyName.trim() && isValidGstin(gstin));

  // A phone number that was started must have all 10 digits.
  const phoneIncomplete = !customerFieldsLocked && custPhone !== '' && custPhone.length !== 10;

  const canConfirm = (isPostToRoom
    ? !!selectedRoom
    : isBtcMode
      ? btcCustomerValid
      : isOnAccountMode
        ? (onAccountCustomerValid && onAccountSufficient)
      : isBankTransferMode
        ? bankTransferValid
        : isCardMode
          ? cardValid
          : isUpiMode
            ? upiValid
            : !isSplit
              ? selectedMethod === 'cash'
                ? (parseFloat(cashReceived) || 0) >= grandTotalRounded
                : !!selectedMethod
              : Math.abs(splitRemaining) < 1 && splitDetailsValid && (!hasSplitRoomLeg || !!selectedRoom) && (!hasSplitBtcLeg || btcCustomerValid)
  ) && discountMandatoryValid
    && companyDetailsValid
    && !phoneIncomplete
    && !sectionPending
    && !(terminalTxn && terminalTxn.status === 'PENDING');

  // On Account balance lookup (2026-11-20) — refetches whenever the guest phone/company name
  // changes while this payment method is selected, so staff see the real available balance before
  // confirming. Placed after isOnAccountMode/custPhone/companyName/isCompany (all declared above)
  // per agent.md §11 — a useEffect must come after every derived const it reads.
  useEffect(() => {
    if (!isOnAccountMode) return;
    const phone = custPhone.trim();
    const company = isCompany ? companyName.trim() : '';
    if (!phone && !company) { setOnAccountBalance(0); setOnAccountName(''); return; }
    let cancelled = false;
    setOnAccountLoading(true);
    fetchCustomerAccountBalance({ phone, companyName: company })
      .then((res) => {
        if (cancelled) return;
        setOnAccountBalance(Number(res?.balance) || 0);
        setOnAccountName(res?.name || '');
      })
      .catch(() => { if (!cancelled) { setOnAccountBalance(0); setOnAccountName(''); } })
      .finally(() => { if (!cancelled) setOnAccountLoading(false); });
    return () => { cancelled = true; };
  }, [isOnAccountMode, custPhone, companyName, isCompany]);

  // On Account tendered amount defaults to the bill's own total (full cash settlement, nothing
  // drawn from balance) the moment this method is picked, same convenience default — isSplit
  // excluded from the dep list on purpose, mirroring the pattern below.
  useEffect(() => {
    if (isOnAccountMode) setOnAccountTendered(String(grandTotalRounded));
  }, [isOnAccountMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── KOT groups for table rendering ──
  const kotGroups = useMemo(() => {
    const seen = new Map();
    adjustedRows.forEach((row) => {
      const key = row.sourceOrderNo || 'KOT';
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(row);
    });
    let sl = 0;
    return Array.from(seen.entries()).map(([kotNo, items]) => ({
      kotNo,
      items: items.map((row) => ({ ...row, _sl: ++sl }))
    }));
  }, [adjustedRows]);

  // Match KOT group to its order for date info
  const kotOrderMap = useMemo(() => {
    const map = {};
    (tableOrders || []).forEach((order) => {
      const key = order.orderNo || order.id || order._id;
      map[key] = order;
    });
    return map;
  }, [tableOrders]);

  // Print Final Bill's Order No (2026-09-23 fix) — this dialog's own BillReceiptDialog instance
  // never received an orderNo prop at all, so it silently fell back to buildPrintPayload's default
  // ('0001'), then got dressed up into a fabricated "#ORD-{tableCode}/0001" — wrong for a table
  // with 2-3 KOT rounds, which each have their OWN real orderNo (addKotForTable in
  // useRestaurantFloor.js). Joins every confirmed order's real orderNo, same convention
  // activeBillingOrderNo already uses in RestaurantTablesPOSModule.jsx for the Paid Receipt
  // dialog — which is why THAT reprint already showed the correct number after settlement.
  const billPreviewOrderNo = (tableOrders || []).map((order) => order.orderNo).filter(Boolean).join(', ');

  // Post to Room + the booking has GST/company details on file (2026-09-01, agent.md) — same
  // "booking wins" precedent custName already follows (see handleConfirm below). Resolved once
  // and reused by both the Print Final Bill preview (BillReceiptDialog further down) and the
  // actual confirm payload, so what staff prints and hands to the guest matches what actually
  // gets saved — without this, only the confirm payload would carry the booking's GSTIN while the
  // bill staff actually prints/hands over first still showed nothing unless "Is Company" was
  // toggled manually.
  const resolvedCompanyBillDetails = (isPostToRoom && selectedRoom?.gstin)
    ? {
        enabled: true,
        companyName: selectedRoom.companyName || companyName,
        gstin: selectedRoom.gstin,
        billingAddress: selectedRoom.companyAddress || custAddress,
        billingState: selectedRoom.companyState || custState,
        billingStateCode: selectedRoom.companyStateCode || custStateCode,
        billingPincode: selectedRoom.companyPincode || custPincode,
      }
    : isCompany
      ? { enabled: true, companyName, gstin, billingAddress: custAddress, billingState: custState, billingStateCode: custStateCode, billingPincode: custPincode }
      : null;

  // Guest/Stay Details for the printed A4 bill (2026-09-03, agent.md — "res bill posted to a
  // hotel room should print with the hotel's own Guest/Stay Details header, not a bare Room No.
  // line"). getCheckedInBookings (hotelMasterController.js) now selects arrival/departure/pax/
  // address alongside the guest/company fields it already had, so this is a plain read off
  // selectedRoom — no extra fetch needed (unlike Room Service, which has no equivalent picker and
  // has to fetch the booking directly — see RoomServicePendingPanel.jsx). null for every non-
  // Post-to-Room bill, same as resolvedCompanyBillDetails above.
  const resolvedStayDetails = (isPostToRoom && selectedRoom)
    ? (() => {
        const arrival = selectedRoom.arrivalDate ? new Date(selectedRoom.arrivalDate) : null;
        const departure = selectedRoom.departureDate ? new Date(selectedRoom.departureDate) : null;
        const nights = arrival && departure ? Math.max(1, Math.round((departure - arrival) / 86400000)) : null;
        return {
          phone: selectedRoom.phone || '',
          address: selectedRoom.address || '',
          companyName: selectedRoom.companyName || '',
          gstin: selectedRoom.gstin || '',
          arrivalDate: selectedRoom.arrivalDate || '',
          arrivalTime: selectedRoom.arrivalTime || '',
          departureDate: selectedRoom.departureDate || '',
          departureTime: selectedRoom.departureTime || '',
          nights,
          pax: selectedRoom.pax || null,
        };
      })()
    : null;

  // Keeps the discount when staff go back without printing or paying. A removed one is saved as 0,
  // so it does not come back from an older printed snapshot. The short delay groups typing.
  const discountSaveTimerRef = useRef(null);
  useEffect(() => {
    if (!discountTouchedRef.current) return;
    clearTimeout(discountSaveTimerRef.current);
    // A locked Staff Discount is never saved here; what was saved before it stays.
    const overall = appliedOverallDisc?.locked ? initialDiscount : appliedOverallDisc;
    const draft = {
      type: overall?.type || 'flat',
      value: Number(overall?.value) || 0,
      itemDiscounts: savedItemDiscounts(itemDiscounts),
      category: discountType,
      reason: discountReason,
      ...(appliedOverallDisc?.special && { specialOffer: appliedOverallDisc.special })
    };
    discountSaveTimerRef.current = setTimeout(() => onDiscountChange?.(draft), 400);
  }, [appliedOverallDisc, itemDiscounts, discountType, discountReason]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Handlers ──
  const handleApplyOverallDisc = () => {
    const val = parseFloat(overallDiscValue);
    if (!val || val <= 0) return;
    if (overallDiscType === 'percent' && val > 100) return;
    discountTouchedRef.current = true;
    setAppliedOverallDisc({ type: overallDiscType, value: val });
    setOverallDiscValue('');
    // A reason left by a removed birthday or anniversary offer does not describe this discount.
    setDiscountReason((reason) => (/^(Birthday|Anniversary) Offer$/.test(reason) ? '' : reason));
  };

  // Birthday & anniversary offer. A bill has one discount, so it replaces any other.
  const handleApplySpecialOffer = (offer, customer) => {
    discountTouchedRef.current = true;
    setItemDiscounts({});
    setAppliedOverallDisc({
      type: offer.type,
      value: offer.value,
      special: { customerId: customer.customerId, occasion: offer.occasion, label: offer.label }
    });
    setDiscountType('promotional');
    setDiscountReason(offer.label);
    if (!custName.trim()) setCustName(customer.name);
  };
  const handleRemoveSpecialOffer = () => {
    discountTouchedRef.current = true;
    setAppliedOverallDisc(null);
    setDiscountType('general');
    setDiscountReason('');
  };

  const startTerminalPayment = async () => {
    setTerminalError('');
    const mode = selectedMethod === 'upi' ? 'UPI' : 'DEBIT CARD';
    const payment = { debitCardAmount: grandTotalRounded, upiAmount: 0 };
    if (selectedMethod === 'upi') { payment.upiAmount = grandTotalRounded; payment.debitCardAmount = 0; }
    try {
      const res = await initiatePinelabs({ amountRupees: grandTotalRounded, mode, payment, terminalId: selectedTerminalId || undefined });
      setTerminalTxn({ ...res.data.data, status: 'PENDING' });
      terminalPollRef.current = setInterval(async () => {
        try {
          const s = await pollPinelabsStatus(res.data.data.transactionNumber);
          const sess = s.data.data;
          setTerminalTxn(sess);
          if (sess.status === 'APPROVED') {
            clearInterval(terminalPollRef.current);
            setCardNo(sess.cardNumberMasked || '');
            setCardUtrId(sess.approvalCode || '');
          } else if (sess.status === 'DECLINED') {
            clearInterval(terminalPollRef.current);
            setTerminalError(sess.reason || 'Payment declined on terminal');
            setTerminalTxn(null);
          }
        } catch { /* keep polling */ }
      }, 3000);
    } catch (err) {
      setTerminalError(err?.response?.data?.message || err?.message || 'Failed to reach terminal');
    }
  };

  const cancelTerminalPayment = async () => {
    if (!terminalTxn?.transactionNumber) { setTerminalTxn(null); return; }
    try { await cancelPinelabs(terminalTxn.transactionNumber); } catch { /* ignore */ }
    clearInterval(terminalPollRef.current);
    setTerminalTxn(null);
  };

  const handleConfirm = async () => {
    // Staff can pay directly from the Payment step without ever clicking Print Final Bill (e.g.
    // straight-to-UPI) — ensureBillNo() only draws a fresh number if one wasn't already assigned,
    // so this guarantees the settled bill always carries a real number without double-drawing
    // when Print Final Bill *was* clicked earlier (brain.md §26.7).
    const confirmedBillNo = await ensureBillNo();
    setDone(true);
    setTimeout(() => {
      onConfirm({
        billNo: confirmedBillNo,
        custName: isPostToRoom ? (selectedRoom?.guestName || custName) : custName,
        customerPhone: custPhone,
        custAddress,
        companyBillDetails: resolvedCompanyBillDetails,
        isEvent,
        channelType,
        paymentMethod: isPostToRoom ? 'room' : isSplit ? 'split' : selectedMethod,
        // Payment Date (agent.md, 2026-10-22) — omitted for whole-bill Post to Room/BTC/HO Advance,
        // same gate the field's own visibility above uses.
        ...(isPostToRoom || (!isSplit && ['btc', 'hoadvance'].includes(selectedMethod)) ? {} : { paymentDate }),
        splitPayments: isSplit ? splitPayments.filter((p) => parseFloat(p.amount) > 0) : undefined,
        bankTransferDetails: isBankTransferMode
          ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() }
          : undefined,
        upiDetails: isUpiMode && (upiTransactionId.trim() || upiApp)
          ? { transactionId: upiTransactionId.trim(), app: upiApp }
          : undefined,
        cardDetails: isCardMode && (cardNo.trim() || cardUtrId.trim())
          ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() }
          : undefined,
        // On Account (2026-11-20) — amount actually tendered now; the server nets this against
        // the existing balance and the bill total (checkoutOrder/standaloneCheckout).
        onAccountTendered: isOnAccountMode ? (parseFloat(onAccountTendered) || 0) : undefined,
        // Hotel room association — always record when a room was tagged, even if paid directly.
        // isPostToRoom: whole bill goes to room folio (collected at checkout).
        // hasSplitRoomLeg (2026-07-10): only one split leg is posted to the room — the rest
        // (cash/card/upi legs) is collected right now at the restaurant counter.
        // initialPostToRoom set but different method: bill is paid now, but history shows in guest account.
        postToRoom:      isPostToRoom || hasSplitRoomLeg,
        hotelBookingId:  (isPostToRoom || hasSplitRoomLeg)
          ? (selectedRoom?.bookingId || selectedRoom?._id || '')
          : (initialPostToRoom?.bookingId || initialPostToRoom?._id || ''),
        hotelRoomNumber: (isPostToRoom || hasSplitRoomLeg)
          ? (selectedRoom?.room?.roomNumber || '')
          : (initialPostToRoom?.room?.roomNumber || ''),
        hotelGuestName:  (isPostToRoom || hasSplitRoomLeg)
          ? (selectedRoom?.guestName || '')
          : (initialPostToRoom?.guestName || ''),
        // Amount actually deferred to the room — the rest of a split bill was already collected.
        // Whole-bill Post to Room defers the full total; a split room leg only defers its own amount.
        roomPostAmount: hasSplitRoomLeg ? (parseFloat(splitRoomLeg.amount) || 0) : (isPostToRoom ? grandTotalRounded : 0),
        grandTotal: grandTotalRounded,
        grandTotalExact,
        roundOff,
        sectionRoundOff,
        subtotal: postDiscSubtotal,
        orderItems: buildPrintItems(),
        tax: taxAmount,
        vatAmount:    vatAmount   > 0 ? vatAmount   : undefined,
        cgstAmount:   cgstAmount  > 0 ? cgstAmount  : undefined,
        sgstAmount:   sgstAmount  > 0 ? sgstAmount  : undefined,
        serviceCharge: serviceChargeAmt,
        discountAmount: overallDiscAmt,
        discountLabel,
        discountType: overallDiscAmt > 0 ? discountType : 'general',
        discountReason: hasAnyDiscount ? discountReason.trim() : '',
        specialOffer,
        cashChange: selectedMethod === 'cash' && !isSplit ? Math.max(0, cashChange) : 0
      });
      setDone(false);
    }, 1200);
  };

  // Room search + special instructions — shared by the whole-bill Post to Room mode (original
  // position, above Discount) and a split leg set to 'room' (2026-07-10, rendered inline within
  // the split rows instead, so the picker sits next to the row that needs it).
  const renderRoomPicker = (confirmMessage) => (
    <Box sx={{ p: 2, borderRadius: 2.5, border: '1.5px solid #1565c0', bgcolor: 'rgba(21,101,192,0.04)' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <MeetingRoomRoundedIcon sx={{ color: '#1565c0', fontSize: 20 }} />
        <Typography variant="subtitle2" fontWeight={700} color="#1565c0">
          Select Hotel Room
        </Typography>
        {loadingRooms && <CircularProgress size={14} sx={{ color: '#1565c0' }} />}
      </Stack>
      <Autocomplete
        options={hotelBookings}
        getOptionLabel={(b) => `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`}
        isOptionEqualToValue={(opt, val) => opt._id === val._id}
        value={selectedRoom}
        onChange={(_, val) => setSelectedRoom(val)}
        loading={loadingRooms}
        noOptionsText="No checked-in guests found"
        renderInput={(params) => (
          <TextField
            {...params}
            size="small"
            placeholder="Search by room number or guest name…"
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          />
        )}
        renderOption={(props, b) => (
          <Box component="li" {...props} key={b._id}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 36, height: 36, borderRadius: 1.5, bgcolor: 'rgba(21,101,192,0.1)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <Typography sx={{ fontSize: 12, fontWeight: 800, color: '#1565c0' }}>
                  {b.room?.roomNumber || '?'}
                </Typography>
              </Box>
              <Box>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{b.guestName}</Typography>
                  {b.isLinkedRoom && (
                    <Chip label={`Linked · ${b.primaryRoomNumber}`} size="small"
                      sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(21,101,192,0.1)', color: '#1565c0' }} />
                  )}
                </Stack>
                {b.phone && (
                  <Typography sx={{ fontSize: 11, color: '#64748b' }}>{b.phone}</Typography>
                )}
              </Box>
            </Stack>
          </Box>
        )}
        sx={{ mb: selectedRoom?.specialInstructions ? 1.5 : 0 }}
      />
      {/* Special instructions banner */}
      {selectedRoom?.specialInstructions && (
        <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'rgba(245,158,11,0.08)', border: '1.5px solid rgba(245,158,11,0.4)' }}>
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <InfoOutlinedIcon sx={{ fontSize: 18, color: '#d97706', mt: 0.1, flexShrink: 0 }} />
            <Box>
              <Typography sx={{ fontSize: 11, fontWeight: 800, color: '#d97706', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.25 }}>
                Hotel Special Instruction
              </Typography>
              <Typography sx={{ fontSize: 12.5, color: '#92400e', fontWeight: 500 }}>
                {selectedRoom.specialInstructions}
              </Typography>
            </Box>
          </Stack>
        </Box>
      )}
      {/* Confirmation info once room is selected */}
      {selectedRoom && (
        <Alert severity="info" icon={<HotelRoundedIcon />} sx={{ borderRadius: 2, mt: 1.5, fontSize: 12 }}>
          {confirmMessage}
        </Alert>
      )}
    </Box>
  );

  const buildPrintItems = () =>
    adjustedRows.map((row) => ({
      name: row.name,
      hsn: row.hsn || '',
      quantity: row.quantity,
      price: row.price || 0,
      lineTotal: row.adjustedAmount,
      ...(row.selectedUom ? { selectedUom: row.selectedUom } : {}),
      ...(row.rateLabel ? { rateLabel: row.rateLabel } : {}),
      ...happyHourFields(row),
      note: row.discAmt > 0 ? `Disc applied: -Rs.${row.discAmt.toFixed(2)}` : undefined,
      // The thermal bill and its preview show these instead of the note (itemDiscount.js).
      ...(row.discAmt > 0 ? { itemDiscAmt: row.discAmt, itemDiscPct: Math.min(Number(itemDiscounts[row._discKey]?.value) || 0, 100) } : {}),
      // Section-wise Bill (Tenant.sectionBillEnabled) finds each line's category and tax by these.
      // The normal bill print does not read them.
      itemId: row.itemId,
      ...(row.isOpenItem ? { isOpenItem: true, category: row.category || '' } : {})
    }));

  const buildPrintConfig = (no, isPaid = false, payMeth = '') => {
    const now = new Date();
    return {
      tableName: tableDisplay || '',
      receiptLabel: no,
      dateStr: now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }),
      timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      items: buildPrintItems(),
      subtotal: postDiscSubtotal,
      taxAmount,
      taxLabel,
      ...(vatAmount > 0  && { vatAmount }),
      ...(gstBaseAmt > 0 && { cgstAmount, sgstAmount }),
      discountAmount: overallDiscAmt,
      discountLabel,
      serviceChargeAmt,
      scPct,
      grandTotal: grandTotalExact,
      grandTotalRounded,
      roundOff,
      sectionRoundOff,
      isPaid,
      paymentMethod: payMeth,
      customerName: isPostToRoom ? (selectedRoom?.guestName || custName) : custName,
      customerPhone: custPhone,
      roomNumber: isPostToRoom ? (selectedRoom?.room?.roomNumber || '') : '',
      companyBillDetails: resolvedCompanyBillDetails,
      stayDetails: resolvedStayDetails,
      gstRegistered,
      restaurant: withAbsoluteLogo(printConfig) || undefined,
    };
  };

  const handlePrintEstimate = () => {
    printReceiptInBrowser({ ...buildPrintConfig(billNo), receiptType: 'estimate' });
  };

  // Draws a bill number off the shared sequence the FIRST time a real bill (Final/White/NC) is
  // about to be generated for this table's occupancy — i.e. only from the three handlers below,
  // never from the dialog-open effect. This is deliberate: drawing on open would number bills in
  // whatever order staff happened to open this dialog / add items, not the order tables actually
  // finish and bill (a table opened last but billed first must still get the lower number).
  // Reuses `billNo` state if a number was already drawn this occupancy (resumed via
  // initialBillNo, or drawn earlier in this same session) instead of drawing again. Reports
  // upward via onBillNoReserved so the parent persists it immediately — a reopen after clicking
  // Print Final Bill but before actually completing the print must still resume on this same
  // number (brain.md §26.7).
  const ensureBillNo = async () => {
    if (billNo) return billNo;
    try {
      // A part bill takes its series from what it covers: the bar bill from the bar series.
      const isBar = billPart ? billPart === 'bar' : orderType === 'bar' || tableIsBar(table) || (orderType === 'room-service' && rsBarBillChoice);
      const no = await fetchNextBillNo({ isBar });
      setBillNo(no);
      onBillNoReserved?.(no);
      return no;
    } catch {
      return '';
    }
  };

  const handlePrintFinalBill = async () => {
    await ensureBillNo();
    setBillPreviewWhiteMode(false);
    setBillPreviewOpen(true);
  };

  // White Bill requires a mandatory reason before the price-less preview even opens — collected
  // here, then carried through checkout (onWhiteBillComplete) so it's stored on the order.
  const handleWhiteBill = () => {
    setWhiteBillRemark('');
    setWhiteBillRemarkOpen(true);
  };

  // Opens the same bill preview dialog in White Bill mode (price-less, items + qty only) —
  // draws the bill number here (via ensureBillNo) if one wasn't already assigned, no Payment step
  // required. Printing from that preview sends the staff straight back to the table view instead
  // of continuing the stepper.
  const handleConfirmWhiteBillRemark = async () => {
    if (!whiteBillRemark.trim()) return;
    await ensureBillNo();
    setWhiteBillRemarkOpen(false);
    setBillPreviewWhiteMode(true);
    setBillPreviewOpen(true);
  };

  // Opens the bill preview in NC mode (price-less, same as White Bill) using the reason already
  // captured when the order was tagged NC in OrderPanel — no remark dialog needed here.
  const handleNcBill = async () => {
    await ensureBillNo();
    setBillPreviewNcMode(true);
    setBillPreviewOpen(true);
  };

  const toggleKot = (kotNo) => {
    setExpandedKots((prev) => {
      const next = new Set(prev);
      next.has(kotNo) ? next.delete(kotNo) : next.add(kotNo);
      return next;
    });
  };

  const quickFill = (amt) => setCashReceived(String(amt));

  const updateSplit = (idx, field, value) =>
    setSplitPayments((prev) => {
      let base = prev;
      if (field === 'method' && value === 'room') {
        // Only one split leg can be tied to a room at a time — demote any other room leg to cash.
        base = base.map((p, i) => (i !== idx && p.method === 'room' ? { ...p, method: 'cash' } : p));
      }
      if (field === 'amount') {
        // Clear any previously auto-filled slots (other than the one being edited)
        // so the user can freely re-enter a different amount
        const af = autoFilledRef.current;
        if (af.size > 0) {
          base = prev.map((p, i) => (af.has(i) && i !== idx ? { ...p, amount: '' } : p));
          autoFilledRef.current = new Set();
        }
      }
      const updated = base.map((p, i) => (i === idx ? { ...p, [field]: value } : p));
      if (field === 'amount') {
        const emptyIdx = updated.reduce((acc, p, i) => (p.amount === '' ? [...acc, i] : acc), []);
        if (emptyIdx.length === 1) {
          const filledSum = updated.reduce((s, p, i) => (i !== emptyIdx[0] ? s + (parseFloat(p.amount) || 0) : s), 0);
          const remaining = +(grandTotalRounded - filledSum).toFixed(2);
          if (remaining > 0) {
            autoFilledRef.current = new Set([emptyIdx[0]]);
            return updated.map((p, i) => (i === emptyIdx[0] ? { ...p, amount: String(remaining) } : p));
          }
        }
      }
      return updated;
    });

  const updateItemDiscount = (lineKey, value) => {
    discountTouchedRef.current = true;
    if (appliedOverallDisc?.special && parseFloat(value) > 0) handleRemoveSpecialOffer();
    setItemDiscounts((prev) => ({ ...prev, [lineKey]: { type: 'percent', value: parseFloat(value) || 0 } }));
  };

  const nextStep = (() => {
    if (phoneIncomplete) return { target: 'customer', text: 'enter a 10 digit phone number.' };
    if (!billLocked && discountMandatoryActive && !discountMandatoryValid) {
      const missing = [!custName.trim() && 'Customer Name', !custPhone.trim() && 'Phone Number', !discountReason.trim() && 'Reason for Discount'];
      return { target: 'customer', text: `fill ${missing.filter(Boolean).join(', ')} to open the payment methods.` };
    }
    if (!companyDetailsValid) return { target: 'customer', text: 'fill Customer Name, Company Name and a valid GSTIN for the company bill.' };
    if (!selectedMethod && !isSplit) {
      return { target: 'payment', text: billLocked ? 'choose a payment method.' : 'choose a payment method, or press Print Final Bill.' };
    }
    if (!canConfirm) {
      if (isSplit) return { target: 'payment', text: 'complete the split so that it matches the bill amount.' };
      if (isPostToRoom) return { target: 'payment', text: 'choose a checked-in room.' };
      if (isBtcMode) return { target: 'customer', text: 'fill the customer or company name and phone number for Pay Later.' };
      if (selectedMethod === 'cash') return { target: 'payment', text: 'enter the cash received.' };
      return { target: 'payment', text: 'fill the payment details.' };
    }
    return { ready: true, text: isPostToRoom ? 'press Post to Room.' : isBtcMode ? 'press BTC — Pay Later.' : 'press Pay Now.' };
  })();

  // Make Bill layout (2026-12-05): bill and estimate, then discount and customer, then payment.
  const renderEstimate = () => (
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(255,107,53,0.04)', border: '1px solid rgba(255,107,53,0.2)' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <ReceiptRoundedIcon sx={{ color: '#FF6B35', fontSize: 18 }} />
              <Typography variant="subtitle2" fontWeight={700} color="#FF6B35">
                Estimated Bill
              </Typography>
              {billNo && (
                <Chip
                  label={billNo}
                  size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,107,53,0.12)', color: '#FF6B35' }}
                />
              )}
            </Stack>
            <Button
              size="small"
              variant="outlined"
              startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handlePrintEstimate}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 12, py: 0.5, borderColor: 'rgba(255,107,53,0.4)', color: '#FF6B35' }}
            >
              Print
            </Button>
          </Stack>
          <Stack spacing={0.75}>
            <BillRow label="Subtotal" value={`₹${subtotalAdj.toFixed(2)}`} />
            {overallDiscAmt > 0 && (
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="body2" sx={{ color: '#16A34A' }}>{discountLabel}</Typography>
                <Typography variant="body2" fontWeight={600} sx={{ color: '#16A34A' }}>
                  -₹{overallDiscAmt.toFixed(2)}
                </Typography>
              </Stack>
            )}
            {scPct > 0 && (
              <BillRow label={`Service Charge (${scPct}%)`} value={`+₹${serviceChargeAmt.toFixed(2)}`} />
            )}
            {vatRegistered && !gstRegistered && taxAmount > 0 && (
              <BillRow label={taxLabel} value={`+₹${taxAmount.toFixed(2)}`} />
            )}
            {gstRegistered && taxAmount > 0 && (splitGst ? (
              <>
                <BillRow label={`CGST${halfRateLabel}`} value={`+₹${(taxAmount / 2).toFixed(2)}`} />
                <BillRow label={`SGST${halfRateLabel}`} value={`+₹${(taxAmount / 2).toFixed(2)}`} />
              </>
            ) : (
              <BillRow label={taxLabel} value={`+₹${taxAmount.toFixed(2)}`} />
            ))}
            <Divider sx={{ my: 0.5 }} />
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle1" fontWeight={800} color="#1e293b">Grand Total</Typography>
              <Typography variant="h4" fontWeight={900} sx={{ color: '#FF6B35' }}>
                ₹{Math.abs(roundOff) >= 0.005 ? grandTotalExact.toFixed(2) : grandTotalRounded}
              </Typography>
            </Stack>
            {Math.abs(roundOff) >= 0.005 && (
              <>
                <BillRow label="Round Off" value={`${roundOff > 0 ? '+' : ''}₹${roundOff.toFixed(2)}`} />
                <Divider sx={{ my: 0.5 }} />
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle1" fontWeight={800} color="#1e293b">Net Payable</Typography>
                  <Typography variant="h4" fontWeight={900} sx={{ color: '#FF6B35' }}>₹{grandTotalRounded.toFixed(2)}</Typography>
                </Stack>
              </>
            )}
          </Stack>
        </Box>
  );

  const renderDiscount = () => (
    <>
      {/* ── Discount — fully hidden until the "Discount" footer nav button is clicked (2026-11-19,
          UI only), not just a collapsed header strip, so it takes zero space when unused. The
          header's own chevron still closes it (hides the whole thing again), same discountTab/
          appliedOverallDisc state as before. ── */}
      {discountSectionOpen && (
      <Box ref={discountRef} sx={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 2.5, overflow: 'hidden' }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          onClick={() => setDiscountFolded((value) => !value)}
          sx={{
            px: 1.5, py: 0.5,
            bgcolor: 'rgba(22,163,74,0.05)',
            cursor: 'pointer',
            '&:hover': { bgcolor: 'rgba(22,163,74,0.08)' }
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <DiscountRoundedIcon sx={{ color: '#16A34A', fontSize: 18 }} />
            <Typography variant="subtitle2" fontWeight={700}>Discount</Typography>
            {appliedOverallDisc && (
              <Chip
                size="small"
                label={`−₹${overallDiscAmt.toFixed(2)}`}
                sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(22,163,74,0.12)', color: '#16A34A' }}
              />
            )}
          </Stack>
          <IconButton size="small" sx={{ p: 0.25 }}>
            {!discountFolded
              ? <ExpandLessRoundedIcon sx={{ fontSize: 18 }} />
              : <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
          </IconButton>
        </Stack>
        <Collapse in={!discountFolded}>
        <Box sx={{ px: 1.25, pt: 1.25 }}>
          <ToggleButtonGroup exclusive fullWidth size="small" value={discountTab} onChange={(_, value) => value !== null && setDiscountTab(value)} sx={{ '& .MuiToggleButton-root': { height: 34, py: 0, textTransform: 'none', fontWeight: 700, fontSize: 12.5, color: '#FF682C', borderColor: 'rgba(255,104,44,0.4)' }, '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': { bgcolor: '#FF682C', color: '#1e293b' } }}>
            <ToggleButton value={0}>Overall Discount</ToggleButton>
            <ToggleButton value={1}>Per Item</ToggleButton>
          </ToggleButtonGroup>
        </Box>
        <Box sx={{ p: 1.25 }}>
          {discountTab === 0 ? (
            appliedOverallDisc ? (
              appliedOverallDisc.locked ? (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ px: 1.25, py: 0.5, borderRadius: 2, bgcolor: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.25)' }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <LockRoundedIcon sx={{ fontSize: 16, color: '#6366f1' }} />
                    <Typography variant="body2" sx={{ color: '#6366f1', fontWeight: 700 }}>
                      Staff Discount — {appliedOverallDisc.value}% (−₹{overallDiscAmt.toFixed(2)})
                    </Typography>
                  </Stack>
                  <Chip label="Locked" size="small" sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(99,102,241,0.12)', color: '#6366f1' }} />
                </Stack>
              ) : (
              <Stack
                direction="row"
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
                spacing={1}
                sx={{ px: 1.25, py: 0.5, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.07)', border: '1px solid rgba(22,163,74,0.2)' }}
              >
                <Typography variant="body2" sx={{ color: '#16A34A', fontWeight: 700, flex: 1, minWidth: 0 }}>
                  {appliedOverallDisc.type === 'percent' ? `${appliedOverallDisc.value}% off` : `₹${appliedOverallDisc.value} flat off`} (−₹
                  {overallDiscAmt.toFixed(2)})
                </Typography>
                <Select
                  size="small"
                  value={discountType}
                  onChange={(e) => { discountTouchedRef.current = true; setDiscountType(e.target.value); }}
                  inputProps={{ 'aria-label': 'Discount type' }}
                  sx={{
                    width: 128, flexShrink: 0, height: 30, borderRadius: 5, bgcolor: '#fff', fontSize: 12.5, fontWeight: 700, color: '#166534',
                    '& .MuiSelect-select': { py: 0, pl: 1.5 },
                    '& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(22,163,74,0.4)' },
                    '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#16A34A', borderWidth: 1 }
                  }}
                  MenuProps={{ PaperProps: { sx: { mt: 0.5, borderRadius: 2, minWidth: 128, '& .MuiMenuItem-root': { fontSize: 12.5, minHeight: 32, py: 0.5 } } } }}
                >
                  <MenuItem value="general">General</MenuItem>
                  <MenuItem value="staff">Staff</MenuItem>
                  <MenuItem value="promotional">Promotional</MenuItem>
                </Select>
                <Button size="small" color="error" sx={{ minHeight: 28, minWidth: 0, py: 0, flexShrink: 0 }} onClick={() => { discountTouchedRef.current = true; setAppliedOverallDisc(null); }}>
                  Remove
                </Button>
              </Stack>
              )
            ) : (
              <Stack direction="row" spacing={1} alignItems="center">
                  <ToggleButtonGroup exclusive size="small" value={overallDiscType} onChange={(_, value) => value && setOverallDiscType(value)} sx={{ flexShrink: 0, '& .MuiToggleButton-root': { height: 34, py: 0, textTransform: 'none', fontWeight: 700, fontSize: 12.5, color: '#FF682C', borderColor: 'rgba(255,104,44,0.4)' }, '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': { bgcolor: '#FF682C', color: '#1e293b' }, '& .MuiToggleButton-root.MuiToggleButton-root': { px: 1.75, fontSize: 14 } }}>
                    <ToggleButton value="percent" aria-label="Percent">%</ToggleButton>
                    <ToggleButton value="flat" aria-label="Flat amount">₹</ToggleButton>
                  </ToggleButtonGroup>
                  <TextField
                    size="small"
                    type="number"
                    fullWidth
                    placeholder={overallDiscType === 'percent' ? 'e.g. 10' : 'e.g. 50'}
                    value={overallDiscValue}
                    onWheel={keepOnWheel}
                    onChange={(e) => setOverallDiscValue(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleApplyOverallDisc()}
                    sx={{ ...TYPE_ONLY, '& .MuiOutlinedInput-root': { borderRadius: 2, height: 36 }, '& input': { py: 0 } }}
                  />
                  <Button
                    variant="contained"
                    color="success"
                    onClick={handleApplyOverallDisc}
                    disabled={!overallDiscValue || parseFloat(overallDiscValue) <= 0}
                    sx={{ height: 36, minHeight: 36, py: 0, px: 2.5, fontSize: 12.5, borderRadius: 2, textTransform: 'none', flexShrink: 0 }}
                  >
                    Apply
                  </Button>
              </Stack>
            )
          ) : (
            <Typography variant="caption" color="text.secondary">
              Enter a discount % per item directly in the table above.
            </Typography>
          )}
        </Box>
        </Collapse>
      </Box>
      )}
    </>
  );

  // ── Step 0: Bill Review ──
  // Per Item adds a column, so HSN gives up its room; with no HSN on the bill there is no column at all.
  const showHsn = discountTab !== 1 && adjustedRows.some((row) => row.hsn);

  const renderBillReview = () => (
    <Stack spacing={1.5}>
      {/* ── KOT History ── */}
      <Box sx={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 2.5, overflow: 'hidden' }}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          onClick={() => setKotHistoryOpen((v) => !v)}
          sx={{
            px: 2, py: 1.25,
            bgcolor: 'rgba(99,102,241,0.06)',
            borderBottom: kotHistoryOpen ? '1px solid rgba(148,163,184,0.15)' : 'none',
            cursor: 'pointer',
            '&:hover': { bgcolor: 'rgba(99,102,241,0.1)' }
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <HistoryRoundedIcon sx={{ color: '#6366f1', fontSize: 18 }} />
            <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#1e293b' }}>
              {botEnabled ? 'KOT / BOT History' : 'KOT History'}
            </Typography>
            <Chip
              label={ticketed ? ticketCount(tickets) : `${kotGroups.length} KOT${kotGroups.length !== 1 ? 's' : ''}`}
              size="small"
              sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(99,102,241,0.12)', color: '#6366f1' }}
            />
          </Stack>
          <IconButton size="small" sx={{ p: 0.25 }}>
            {kotHistoryOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#6366f1' }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#6366f1' }} />}
          </IconButton>
        </Stack>

        <Collapse in={kotHistoryOpen}>
          {ticketed && <TicketList tickets={tickets} />}
          <Stack spacing={0} divider={<Divider />} sx={ticketed ? { display: 'none' } : undefined}>
            {kotGroups.map(({ kotNo, items }) => {
              const order = kotOrderMap[kotNo];
              const orderDate = order?.sentAt || order?.startedAt || order?.createdAt;
              const dateLabel = orderDate
                ? new Date(orderDate).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                : null;
              const kotTotal = items.reduce((s, r) => s + r.adjustedAmount, 0);
              const isExpanded = expandedKots.has(kotNo);

              return (
                <Box key={kotNo}>
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    onClick={() => toggleKot(kotNo)}
                    sx={{ px: 2, py: 1, cursor: 'pointer', '&:hover': { bgcolor: 'rgba(99,102,241,0.04)' } }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Chip
                        label={kotNo}
                        size="small"
                        sx={{ height: 22, fontSize: 11, fontWeight: 700, bgcolor: 'rgba(99,102,241,0.1)', color: '#6366f1' }}
                      />
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        {items.length} item{items.length !== 1 ? 's' : ''}
                      </Typography>
                      {dateLabel && (
                        <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                          · {dateLabel}
                        </Typography>
                      )}
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="caption" fontWeight={700} sx={{ color: '#1e293b' }}>
                        ₹{kotTotal.toFixed(2)}
                      </Typography>
                      {isExpanded ? (
                        <ExpandLessRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                      ) : (
                        <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                      )}
                    </Stack>
                  </Stack>
                  <Collapse in={isExpanded}>
                    <Box sx={{ px: 2, pb: 1.5, bgcolor: 'rgba(248,250,252,0.8)' }}>
                      <Stack spacing={0.5}>
                        {items.map((row) => (
                          <Stack key={row._idx} direction="row" justifyContent="space-between" alignItems="center">
                            <Typography variant="caption" sx={{ color: '#475569', flex: 1 }}>
                              {row.name}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#94a3b8', mx: 1.5 }}>
                              ×{row.quantity}
                            </Typography>
                            <Typography variant="caption" fontWeight={600} sx={{ color: '#1e293b' }}>
                              ₹{row.adjustedAmount.toFixed(2)}
                            </Typography>
                          </Stack>
                        ))}
                      </Stack>
                    </Box>
                  </Collapse>
                </Box>
              );
            })}
          </Stack>
        </Collapse>
      </Box>

      {/* ── Bill History ── */}
      <Box>
        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1, color: '#1e293b' }}>
          Bill History
        </Typography>
        <TableContainer sx={{ maxHeight: 300, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
          {/* Narrow cells and the number under the item, so every column fits without scrolling sideways. */}
          <Table size="small" stickyHeader sx={{ '& .MuiTableCell-root': { px: 0.75 }, '& .MuiTableCell-root:first-of-type': { pl: 1.25 }, '& .MuiTableCell-root:last-of-type': { pr: 1.25 } }}>
            <TableHead>
              <TableRow>
                {[
                  { label: '#',      width: 32,  align: 'left'   },
                  { label: botEnabled ? 'Item · KOT / BOT No' : 'Item · KOT No', width: null, align: 'left' },
                  ...(showHsn ? [{ label: 'HSN', width: 64, align: 'left' }] : []),
                  { label: 'Qty',    width: 40,  align: 'center' },
                  { label: 'Rate',   width: 72,  align: 'right'  },
                  { label: 'Amount', width: 82,  align: 'right'  },
                  ...(discountTab === 1 ? [{ label: 'Disc %', width: 76, align: 'center' }] : [])
                ].map(({ label, width, align }) => (
                  <TableCell
                    key={label}
                    align={align}
                    style={{ backgroundColor: '#1e293b', color: '#fff', fontWeight: 700, paddingTop: 8, paddingBottom: 8, ...(width ? { width } : {}) }}
                  >
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {kotGroups.map(({ kotNo, items }, gIdx) =>
                items.map((row, iIdx) => (
                  <TableRow
                    key={`${kotNo}-${row._idx}`}
                    sx={{
                      bgcolor: gIdx % 2 === 0 ? '#fff' : 'rgba(248,250,252,0.9)',
                      ...(iIdx === 0 && gIdx > 0 && { '& td': { borderTop: '2px solid rgba(148,163,184,0.25)' } })
                    }}
                  >
                    <TableCell sx={{ py: 0.75, color: '#94a3b8', fontSize: 12 }}>{row._sl}</TableCell>
                    <TableCell sx={{ py: 0.75, fontWeight: 600, color: '#1e293b', overflowWrap: 'anywhere' }}>
                      {row.name}
                      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ mt: 0.25 }}>
                        {ticketed
                          ? ticketsOfLine(tickets, kotOrderMap[kotNo], row).map((ticket) => <TicketChip key={ticket.id} ticket={ticket} />)
                          : iIdx === 0 && <TicketChip ticket={{ ticketNo: kotNo }} />}
                      </Stack>
                    </TableCell>
                    {showHsn && <TableCell sx={{ py: 0.75 }} style={{ color: '#475569', fontSize: 11 }}>{row.hsn || '—'}</TableCell>}
                    <TableCell align="center" sx={{ py: 0.75, color: '#000', fontWeight: 600 }}>{row.quantity}</TableCell>
                    <TableCell align="right" sx={{ py: 0.75 }} style={{ color: '#000', fontSize: 12, fontWeight: 600 }}>
                      ₹{(row.price || 0).toFixed(2)}
                    </TableCell>
                    <TableCell align="right" sx={{ py: 0.75, fontWeight: 700 }}>
                      {row.discAmt > 0 ? (
                        <Stack alignItems="flex-end" spacing={0}>
                          <Typography sx={{ fontSize: 11, textDecoration: 'line-through', color: '#94a3b8', lineHeight: 1.2 }}>
                            ₹{row.lineTotal.toFixed(2)}
                          </Typography>
                          <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#16A34A', lineHeight: 1.2 }}>
                            ₹{row.adjustedAmount.toFixed(2)}
                          </Typography>
                        </Stack>
                      ) : (
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                          ₹{row.adjustedAmount.toFixed(2)}
                        </Typography>
                      )}
                    </TableCell>
                    {discountTab === 1 && (
                      <TableCell align="center" sx={{ py: 0.5 }}>
                        <TextField
                          size="small"
                          type="number"
                          value={itemDiscounts[row._discKey]?.value || ''}
                          onWheel={keepOnWheel}
                          onChange={(e) => updateItemDiscount(row._discKey, e.target.value)}
                          inputProps={{ min: 0, max: 100, style: { textAlign: 'center', padding: '4px 6px', fontSize: 12 } }}
                          InputProps={{
                            endAdornment: (
                              <InputAdornment position="end">
                                <Typography sx={{ fontSize: 11, color: '#94a3b8' }}>%</Typography>
                              </InputAdornment>
                            )
                          }}
                          sx={{ ...TYPE_ONLY, width: 68, '& .MuiOutlinedInput-root': { borderRadius: 1.5, pr: 0.75 }, '& .MuiInputAdornment-root': { ml: 0 } }}
                          placeholder="0"
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
              <TableRow sx={{ bgcolor: 'rgba(30,41,59,0.04)' }}>
                <TableCell
                  colSpan={showHsn ? 5 : 4}
                  align="right"
                  sx={{ py: 1, fontWeight: 700, color: '#000', fontSize: 12, borderTop: '2px solid rgba(148,163,184,0.2)' }}
                >
                  Subtotal
                </TableCell>
                <TableCell
                  align="right"
                  sx={{ py: 1, fontWeight: 800, color: '#000', borderTop: '2px solid rgba(148,163,184,0.2)' }}
                >
                  ₹{subtotalAdj.toFixed(2)}
                </TableCell>
                {discountTab === 1 && <TableCell sx={{ borderTop: '2px solid rgba(148,163,184,0.2)' }} />}
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      {/* ── Service Charge — absent entirely when the tenant has it off, not just zeroed (agent.md #8) ── */}
      {serviceChargeEnabled && (
        <Stack direction="row" spacing={2} alignItems="center">
          <Typography variant="subtitle2" fontWeight={700} sx={{ minWidth: 130, flexShrink: 0 }}>
            Service Charge
          </Typography>
          <TextField
            size="small"
            type="number"
            value={serviceChargePercent}
            onWheel={keepOnWheel}
            onChange={(e) => setServiceChargePercent(e.target.value)}
            placeholder="0"
            inputProps={{ min: 0, max: 100 }}
            InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
            sx={{ ...TYPE_ONLY, width: 110, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
          />
          {scPct > 0 && (
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              +{formatCurrency(serviceChargeAmt)}
            </Typography>
          )}
        </Stack>
      )}

      {/* ── In-House Guest banner (2026-07-11) — the room-search picker (renderRoomPicker) only
          renders when selectedMethod is 'post-to-room' or a split leg is set to 'room', so a
          guest tagged via "In-House Guest" (chargeToRoom: false, defaults to Cash) would
          otherwise show no visible sign the room is still tagged. This banner fills that gap —
          shown whenever a room is tagged but the cashier isn't on the Post to Room method. ── */}
      {initialPostToRoom && selectedMethod !== 'post-to-room' && (
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(13,148,136,0.06)', border: '1.5px solid rgba(13,148,136,0.3)' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <BadgeRoundedIcon sx={{ fontSize: 18, color: '#0d9488', flexShrink: 0 }} />
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#0d9488' }}>
              In-House Guest — Room {initialPostToRoom.room?.roomNumber} ({initialPostToRoom.guestName}) · paying now
            </Typography>
          </Stack>
        </Box>
      )}

      {/* ── Hotel special instruction — visible in Bill Review so cashier can apply discount ── */}
      {initialPostToRoom?.specialInstructions && (
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(245,158,11,0.08)', border: '1.5px solid rgba(245,158,11,0.4)' }}>
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <InfoOutlinedIcon sx={{ fontSize: 18, color: '#d97706', mt: 0.1, flexShrink: 0 }} />
            <Box>
              <Typography sx={{ fontSize: 11, fontWeight: 800, color: '#d97706', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.25 }}>
                Special Instruction — Room {initialPostToRoom.room?.roomNumber} ({initialPostToRoom.guestName})
              </Typography>
              <Typography sx={{ fontSize: 12.5, color: '#92400e', fontWeight: 500 }}>
                {initialPostToRoom.specialInstructions}
              </Typography>
            </Box>
          </Stack>
        </Box>
      )}

    </Stack>
  );

  // ── Step 1: Customer Details ──
  const renderCustomerDetails = () => (
    <Stack spacing={1}>
      {/* One line: whether the details are needed, and the bill number once one has been drawn. */}
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Chip
          size="small"
          label={
            isBtcMode || hasSplitBtcLeg
              ? 'Required for BTC'
              : isOnAccountMode
                ? 'Required for On Account'
                : discountMandatoryActive
                  ? 'Required: discount applied'
                  : 'Optional: blank means walk-in'
          }
          sx={{
            height: 22, fontSize: 11, fontWeight: 700,
            ...(isBtcMode || hasSplitBtcLeg || isOnAccountMode || discountMandatoryActive
              ? { bgcolor: 'rgba(247,147,26,0.15)', color: '#b45309' }
              : { bgcolor: 'rgba(148,163,184,0.15)', color: '#475569' })
          }}
        />
        {billNo && (
          <Chip label={`Bill No: ${billNo}`} size="small" sx={{ ml: 'auto', height: 22, fontWeight: 700, bgcolor: 'rgba(37,99,235,0.08)', color: '#2563EB' }} />
        )}
      </Stack>

      <Grid container spacing={1}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            size="small"
            fullWidth
            label={isBtcMode || hasSplitBtcLeg || isOnAccountMode || isCompany || discountMandatoryActive ? 'Customer Name *' : 'Customer Name'}
            value={custName}
            onChange={(e) => setCustName(formatInput(e, formatName))}
            disabled={customerFieldsLocked}
            error={(isBtcMode || hasSplitBtcLeg || isOnAccountMode || isCompany || discountMandatoryActive) && !custName.trim()}
            helperText={(isBtcMode || hasSplitBtcLeg || isOnAccountMode || isCompany || discountMandatoryActive) && !custName.trim() ? 'Required' : ''}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <PersonRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                </InputAdornment>
              )
            }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField
            size="small"
            fullWidth
            label={isBtcMode || hasSplitBtcLeg || onAccountPhoneRequired || discountMandatoryActive ? 'Phone Number *' : 'Phone Number'}
            value={custPhone}
            onChange={(e) => {
              // The offer belongs to the number it was applied for.
              if (appliedOverallDisc?.special) handleRemoveSpecialOffer();
              setCustPhone(formatInput(e, formatPhone));
            }}
            disabled={customerFieldsLocked}
            inputProps={{ inputMode: 'numeric' }}
            error={phoneIncomplete || ((isBtcMode || hasSplitBtcLeg || onAccountPhoneRequired || discountMandatoryActive) && !custPhone.trim())}
            helperText={phoneIncomplete ? 'Enter 10 digit phone number' : (isBtcMode || hasSplitBtcLeg || onAccountPhoneRequired || discountMandatoryActive) && !custPhone.trim() ? (isBtcMode || hasSplitBtcLeg ? 'Required for BTC' : onAccountPhoneRequired ? 'Required for On Account' : 'Required') : ''}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <PhoneAndroidRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                </InputAdornment>
              )
            }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
        </Grid>
      </Grid>

      {printConfig?.birthdayOfferEnabled && (
        <SpecialOfferBanner
          phone={custPhone}
          applied={appliedOverallDisc?.special}
          disabled={customerFieldsLocked}
          onApply={handleApplySpecialOffer}
          onRemove={handleRemoveSpecialOffer}
        />
      )}

      {discountMandatoryActive && (
        <Box sx={{ p: 1, borderRadius: 2, bgcolor: 'rgba(220,38,38,0.04)', border: '1px solid rgba(220,38,38,0.18)' }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Discount *</Typography>
          <TextField
            size="small"
            fullWidth
            multiline
            minRows={1}
            placeholder="e.g. Regular guest, loyalty offer, complaint waiver…"
            value={discountReason}
            onChange={(e) => { discountTouchedRef.current = true; setDiscountReason(formatInput(e, formatSentences)); }}
            disabled={customerFieldsLocked}
            error={!discountReason.trim()}
            sx={{ mt: 0.75, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          />
        </Box>
      )}

      <TextField
        size="small"
        fullWidth
        label="Address"
        value={custAddress}
        onChange={(e) => setCustAddress(e.target.value)}
        disabled={customerFieldsLocked}
        multiline
        rows={1}
        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
      />


      {/* Sale Type. Company Bill is switched on by its own button under Give Discount (footer);
          its fields open below. */}
      {saleTypeMasters.length > 0 && (
      <Grid container spacing={1}>
        <Grid size={{ xs: 12 }}>
          {/* Sale Type (2026-11-23, unified) — sourced from the standalone Sale Type Master
              (/master/sale-type), same list every other channel's picker uses. */}
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.5 }}>Sale Type</Typography>
          <FormControl fullWidth size="small">
            <Select
              displayEmpty
              value={channelType}
              onChange={(e) => setChannelType(e.target.value)}
              disabled={customerFieldsLocked}
            >
              <MenuItem value=""><em>Select sale type</em></MenuItem>
              {saleTypeMasters.map((t) => (
                <MenuItem key={t._id || t.id || t.name} value={t.name}>{t.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
      </Grid>
      )}

      <Collapse in={isCompany}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1.25, py: 0.75, mb: 1.25, borderRadius: 2, bgcolor: 'rgba(37,99,235,0.08)', border: '1px solid rgba(37,99,235,0.2)' }}>
          <BusinessRoundedIcon sx={{ fontSize: 18, color: '#2563EB' }} />
          <Typography variant="subtitle2" fontWeight={800} sx={{ color: '#2563EB' }}>
            Company Bill (GST)
          </Typography>
        </Stack>
        <Grid container spacing={1}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <CompanyAutocompleteField
              size="small"
              fullWidth
              label="Company Name *"
              value={companyName}
              companies={companies}
              disabled={customerFieldsLocked}
              restrictToMaster={!!printConfig?.enforceCompanyMaster}
              onChange={(e) => { setCompanyName(e.target.value); setCompanyMatched(false); }}
              onSelectCompany={(c) => {
                setCompanyName(c.name || '');
                setCompanyMatched(false);
                if (c.gstin) setGstin(c.gstin);
                if (c.state) setCustState(c.state);
                if (c.stateCode) setCustStateCode(c.stateCode);
                if (c.pincode) setCustPincode(c.pincode);
              }}
              error={isCompany && !companyName.trim()}
              helperText={
                isCompany && !companyName.trim()
                  ? 'Required'
                  : companyMatched ? 'Auto-filled from a previous bill' : ''
              }
              FormHelperTextProps={companyMatched ? { sx: { color: '#16a34a' } } : undefined}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <GstinField
              fullWidth
              label="GSTIN"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              onAutoFill={handleGstinAutoFill}
              disabled={customerFieldsLocked}
              required={isCompany}
              placeholder="e.g. 22AAAAA0000A1Z5"
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField size="small" fullWidth label="State" value={custState}
              onChange={(e) => setCustState(e.target.value)}
              disabled={customerFieldsLocked}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField size="small" fullWidth label="State Code" value={custStateCode}
              onChange={(e) => setCustStateCode(e.target.value)}
              disabled={customerFieldsLocked}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField size="small" fullWidth label="PIN Code" value={custPincode}
              onChange={(e) => setCustPincode(e.target.value)}
              disabled={customerFieldsLocked}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Grid>
        </Grid>
      </Collapse>


      {/* ── Final Bill info — hidden once billLocked (2026-09-21, agent.md): the Manager exception
          above only reopens guest details/discount for editing, never re-triggers Print Final
          Bill/White Bill/NC. The actual White Bill/Print Final Bill buttons now live in the footer
          action bar (2026-11-19, single-page redesign) — this box keeps only the bill-number
          display, the Room Service Dine/Bar sequence choice, and the discount-mandatory warning,
          all unchanged. */}
      {!billLocked && orderType === 'room-service' && !billNo && !!printConfig?.separateBarBillSequence && (
      <Box
        sx={{
          display: 'inline-flex',
          flexDirection: 'column',
          width: 'fit-content',
          maxWidth: '100%'
        }}
      >
        <Stack spacing={0.5}>
          {/* The "Final Bill"/Bill No pill moved to the footer nav row, right side (2026-11-19,
              UI only — see renderActions below). Only the Room Service toggle and the
              discount-mandatory warning stay here. */}
          {/* Room Service Dine/Bar bill-sequence choice (2026-08-10) — room-service has no
              RestaurantTable, so tableIsBar(table) can never decide this; a room-service bill
              can also mix Dine and Bar items in one order. Manual pick, must be set BEFORE
              ensureBillNo() first draws a number (billNo is then reused/cached, not re-drawn —
              brain.md §26.7) — same toggle as RoomServicePendingPanel.jsx's identical feature.
              Only shown when the tenant has Separate Bar Bill Sequence turned on at all. */}
          {orderType === 'room-service' && !billNo && !!printConfig?.separateBarBillSequence && (
            <Stack direction="row" alignItems="center" spacing={1} sx={{ pt: 0.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Bill Sequence
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={rsBarBillChoice ? 'bar' : 'dine'}
                onChange={(_, val) => { if (val) setRsBarBillChoice(val === 'bar'); }}
                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                  border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}
              >
                <ToggleButton value="dine">Dine</ToggleButton>
                <ToggleButton value="bar">Bar</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          )}
        </Stack>
      </Box>
      )}
    </Stack>
  );

  // ── Step 2: Payment ──
  const renderPayment = () => (
    <Stack spacing={1.5}>
      {/* Bill Summary recap removed (2026-11-19, UI only) — moved into the header bar above
          (same Subtotal/tax/Grand Total numbers), so this panel no longer repeats it. */}

      <QrPaymentNote
        note={qrNote}
        selected={isSplit ? '' : selectedMethod}
        onChoose={(method) => {
          setSelectedMethod(method);
          setIsSplit(false);
        }}
        onUseRef={(ref) => {
          setSelectedMethod('upi');
          setIsSplit(false);
          setUpiTransactionId(ref);
        }}
      />

      {/* BTC validation warning */}
      {isBtcMode && !btcCustomerValid && (
        <Alert
          severity="warning"
          icon={<ScheduleRoundedIcon fontSize="small" />}
          action={
            <Button size="small" color="warning" sx={{ whiteSpace: 'nowrap', minHeight: 28, py: 0 }} onClick={() => { openOnlySection('customer'); scrollToPanel(customerDetailsRef); }}>
              Add Details
            </Button>
          }
          sx={{ borderRadius: 2, py: 0, px: 1.25, alignItems: 'center', fontSize: 12.5, '& .MuiAlert-action': { pt: 0, alignItems: 'center', mr: 0 } }}
        >
          BTC needs a customer or company name and phone.
        </Alert>
      )}

      {/* BTC info when valid */}
      {isBtcMode && btcCustomerValid && (
        <Alert severity="info" icon={<ScheduleRoundedIcon fontSize="small" />} sx={{ borderRadius: 2, py: 0, px: 1.25, fontSize: 12.5 }}>
          This bill will be marked as <strong>Settlement Pending</strong>. The table will be cleared now and payment collected later.
        </Alert>
      )}

      {/* ── Post to Room — room search + special instructions ── */}
      {isPostToRoom && renderRoomPicker(
        <>Bill will be posted to <strong>Room {selectedRoom?.room?.roomNumber}</strong> ({selectedRoom?.guestName}). Table clears now — amount collected at hotel checkout.</>
      )}

      {/* Discount applied here for the first time, after Customer Details was already passed —
          canConfirm blocks the actual submit, but staff need to know why and where to fix it. */}
      {discountMandatoryActive && !discountMandatoryValid && (
        <Alert severity="warning" sx={{ borderRadius: 2.5 }}>
          Guest Name, Phone Number and a Reason are required for this discount.{' '}
          Fill them in under <strong>Customer Details</strong>.
        </Alert>
      )}

      {/* Payment Method — bigger tiles that auto-pack as many per row as the panel width allows
          (2026-11-19, visual parity with the mockup: wider/taller tiles, fewer rows, so this
          doesn't need its own extra scroll just to show all methods — the 4 core methods sit in
          one row on a normal-width screen; BTC/HO Advance/Post to Room wrap onto the next row
          since they're real tenant features that can't be dropped just to fit a 4-tile mockup).
          Same selectedMethod/isSplit state and click handler as before — tile size/layout only. */}
      <Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: 1 }}>
          {PAYMENT_METHODS.filter((m) => (m.id !== 'post-to-room' || hasHotelModule) && (m.id !== 'onaccount' || onAccountEnabled)).map((method) => {
            const Icon = method.icon;
            const isSelected = selectedMethod === method.id && !isSplit;
            return (
              <Box
                key={method.id}
                onClick={() => { setSelectedMethod(method.id); setIsSplit(false); }}
                sx={{
                  position: 'relative',
                  minHeight: 50,
                  px: 1, py: 0.75, borderRadius: 2, cursor: 'pointer',
                  border: `2px solid ${isSelected ? method.color : 'rgba(148,163,184,0.22)'}`,
                  bgcolor: isSelected ? `${method.color}14` : '#fff',
                  display: 'flex', alignItems: 'center', gap: 1,
                  transition: 'all 0.15s ease',
                  '&:hover': { borderColor: method.color, bgcolor: `${method.color}0A` }
                }}
              >
                <Box
                  sx={{
                    width: 30, height: 30, borderRadius: 1.5, flexShrink: 0,
                    bgcolor: `${method.color}1F`,
                    display: 'grid', placeItems: 'center'
                  }}
                >
                  <Icon sx={{ color: method.color, fontSize: 18 }} />
                </Box>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ color: isSelected ? method.color : '#334155', textAlign: 'left', lineHeight: 1.2, fontSize: 12.5, minWidth: 0 }}
                >
                  {method.label}
                  {qrNote?.payBy === method.id && (
                    <Box component="span" sx={{ display: 'block', fontSize: 10.5, fontWeight: 800, color: method.color }}>
                      Guest&apos;s choice
                    </Box>
                  )}
                </Typography>
                {isSelected && (
                  <Box
                    sx={{
                      position: 'absolute', top: -6, right: -6,
                      width: 16, height: 16, borderRadius: '50%',
                      bgcolor: '#fff', display: 'grid', placeItems: 'center',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.18)'
                    }}
                  >
                    <CheckCircleRoundedIcon sx={{ fontSize: 14, color: method.color }} />
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
      </Box>

      {/* Payment Date — hidden for whole-bill Post to Room/BTC/HO Advance, nothing collected now */}
      {!(!isSplit && ['btc', 'hoadvance', 'post-to-room'].includes(selectedMethod)) && (
        <TextField size="small" fullWidth type="date" label="Payment Date" value={paymentDate}
          onChange={(e) => setPaymentDate(e.target.value)}
          InputLabelProps={{ shrink: true }}
          sx={{ mt: 0.5, '& .MuiOutlinedInput-root': { borderRadius: 2, height: 36 }, '& input': { py: 0, fontSize: 13 } }} />
      )}

      {/* Pine Labs Terminal — shown for card/UPI when tenant has Pine Labs enabled */}
      {pinelabsEnabled && (selectedMethod === 'card' || selectedMethod === 'upi') && !isSplit && !terminalTxn && (
        <Box>
          {/* Terminal picker — only rendered when the tenant has more than one enabled terminal
              (2026-11-19 multi-terminal); a single-terminal tenant sees no extra UI at all. */}
          {pinelabsTerminals.length > 1 && (
            <Stack spacing={0.75} sx={{ mb: 1.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Pine Labs Terminal</Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={selectedTerminalId}
                onChange={(e) => setSelectedTerminalId(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              >
                {pinelabsTerminals.map((t, i) => (
                  <MenuItem key={t.terminalId} value={t.terminalId}>{t.name || `Terminal ${i + 1}`}</MenuItem>
                ))}
              </TextField>
            </Stack>
          )}
          <Button
            fullWidth
            variant="outlined"
            startIcon={<PaymentRoundedIcon />}
            onClick={startTerminalPayment}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, borderColor: '#7c3aed', color: '#7c3aed', '&:hover': { bgcolor: 'rgba(124,58,237,0.06)', borderColor: '#7c3aed' } }}
          >
            Charge via Pine Labs Terminal
          </Button>
          {terminalError && <Alert severity="error" sx={{ mt: 1, borderRadius: 2 }}>{terminalError}</Alert>}
        </Box>
      )}

      {/* Pine Labs terminal — waiting for customer */}
      {terminalTxn && terminalTxn.status === 'PENDING' && (
        <Box sx={{ p: 2, border: '2px solid #7c3aed', borderRadius: 2.5, bgcolor: 'rgba(124,58,237,0.04)', textAlign: 'center' }}>
          <CircularProgress size={32} sx={{ color: '#7c3aed', mb: 1 }} />
          <Typography fontWeight={700} color="#7c3aed">Waiting for customer to tap / swipe...</Typography>
          <Typography variant="caption" color="text.secondary">Transaction: {terminalTxn.transactionNumber}</Typography>
          <Box sx={{ mt: 1.5 }}>
            <Button size="small" color="error" variant="outlined" sx={{ borderRadius: 2 }} onClick={cancelTerminalPayment}>
              Cancel
            </Button>
          </Box>
        </Box>
      )}

      {/* Pine Labs terminal — approved */}
      {terminalTxn && terminalTxn.status === 'APPROVED' && (
        <Alert severity="success" icon={<CheckCircleRoundedIcon />} sx={{ borderRadius: 2.5 }}>
          Terminal approved ✓ — Approval code: <strong>{terminalTxn.approvalCode}</strong>
          {terminalTxn.cardType && ` · ${terminalTxn.cardType}`}
          {terminalTxn.cardNumberMasked && ` · ${terminalTxn.cardNumberMasked}`}
        </Alert>
      )}

      {/* Cash received — field + quick-fill chips in one row now (2026-11-19, UI only) */}
      {selectedMethod === 'cash' && !isSplit && (
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
          <TextField
            size="small"
            label="Cash Received"
            type="number"
            value={cashReceived}
            onChange={(e) => setCashReceived(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <CurrencyRupeeRoundedIcon sx={{ fontSize: 18 }} />
                </InputAdornment>
              )
            }}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {[
              grandTotalRounded,
              Math.ceil(grandTotalRounded / 100) * 100,
              Math.ceil(grandTotalRounded / 500) * 500,
              Math.ceil(grandTotalRounded / 1000) * 1000
            ]
              .filter((v, i, a) => a.indexOf(v) === i)
              .map((amt) => (
                <Chip
                  key={amt}
                  size="small"
                  label={`₹${amt}`}
                  onClick={() => quickFill(amt)}
                  clickable
                  sx={{
                    fontWeight: 600,
                    bgcolor: parseFloat(cashReceived) === amt
                      ? 'rgba(255,107,53,0.12)'
                      : 'rgba(148,163,184,0.1)',
                    color: parseFloat(cashReceived) === amt ? '#FF6B35' : '#475569'
                  }}
                />
              ))}
          </Stack>
          </Stack>
          {cashReceived && (
            <Box
              sx={{
                p: 1.75, borderRadius: 2.5,
                bgcolor: cashChange >= 0 ? 'rgba(22,163,74,0.07)' : 'rgba(220,38,38,0.07)',
                border: `1px solid ${cashChange >= 0 ? 'rgba(22,163,74,0.22)' : 'rgba(220,38,38,0.22)'}`
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" sx={{ color: cashChange >= 0 ? '#16A34A' : '#ef4444' }}>
                  {cashChange >= 0 ? 'Change to Return' : 'Remaining'}
                </Typography>
                <Typography variant="h4" fontWeight={800} sx={{ color: cashChange >= 0 ? '#16A34A' : '#ef4444' }}>
                  ₹{Math.abs(cashChange).toFixed(2)}
                </Typography>
              </Stack>
            </Box>
          )}
        </Stack>
      )}

      {/* Bank Transfer details — Bank Name/UTR ID in one row (2026-11-19, UI only), same as Card
          No./UTR ID above. */}
      {isBankTransferMode && (
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          <TextField
            size="small"
            label="Bank Name *"
            value={bankTransferBankName}
            onChange={(e) => setBankTransferBankName(e.target.value)}
            error={!bankTransferBankName.trim()}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
          <TextField
            size="small"
            label="UTR ID *"
            value={bankTransferUtrId}
            onChange={(e) => setBankTransferUtrId(e.target.value)}
            error={!bankTransferUtrId.trim()}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
        </Stack>
      )}

      {/* UPI details — Transaction ID mandatory only when tenant has Card/UPI Details Mandatory on.
          Both fields in one row now (2026-11-19, UI only), same as above. */}
      {isUpiMode && (
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          <TextField
            size="small"
            label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}
            value={upiTransactionId}
            onChange={(e) => setUpiTransactionId(e.target.value)}
            error={cardUpiDetailsMandatory && !upiTransactionId.trim()}
            helperText={cardUpiDetailsMandatory && !upiTransactionId.trim() ? 'Required' : ''}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
          <TextField
            size="small"
            select
            label="Payment App (optional)"
            value={upiApp}
            onChange={(e) => setUpiApp(e.target.value)}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          >
            <MenuItem value="">—</MenuItem>
            {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
          </TextField>
        </Stack>
      )}

      {/* Card details — Card No. mandatory only when tenant has Card/UPI Details Mandatory on.
          Both fields in one row now (2026-11-19, UI only), same as the split-leg version below. */}
      {isCardMode && (
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
          <TextField
            size="small"
            label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}
            value={cardNo}
            onChange={(e) => setCardNo(e.target.value)}
            error={cardUpiDetailsMandatory && !cardNo.trim()}
            helperText={cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
          <TextField
            size="small"
            label="UTR ID (optional)"
            value={cardUtrId}
            onChange={(e) => setCardUtrId(e.target.value)}
            sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
          />
        </Stack>
      )}

      {/* On Account validation warning (2026-11-20, bar-shop) — moved here (2026-11-20, user
          request) to sit in the same spot Card/UPI/Bank Transfer's own detail fields appear,
          right after Payment Method is picked, instead of up near Discount. */}
      {isOnAccountMode && !onAccountCustomerValid && (
        <Alert
          severity="warning"
          icon={<IconWallet size={20} />}
          action={
            <Button size="small" color="warning" onClick={() => { openOnlySection('customer'); scrollToPanel(customerDetailsRef); }}>
              Add Details
            </Button>
          }
          sx={{ borderRadius: 2.5 }}
        >
          Guest Name + Phone, or a Company name, is required for On Account billing.
        </Alert>
      )}

      {/* On Account balance + amount tendered (2026-11-20, bar-shop) */}
      {isOnAccountMode && onAccountCustomerValid && (
        <Box sx={{ p: 2, borderRadius: 2.5, border: '1.5px solid #B45309', bgcolor: 'rgba(180,83,9,0.04)' }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <IconWallet size={20} color="#B45309" />
            <Typography variant="subtitle2" fontWeight={700} color="#B45309">
              On Account {onAccountName ? `— ${onAccountName}` : ''}
            </Typography>
            {onAccountLoading && <CircularProgress size={14} sx={{ color: '#B45309' }} />}
          </Stack>
          <Stack direction="row" justifyContent="space-between" sx={{ mb: 1.5 }}>
            <Typography variant="body2" color="text.secondary">Current Balance</Typography>
            <Typography variant="body2" fontWeight={700}>{formatCurrency(onAccountBalance)}</Typography>
          </Stack>
          <TextField
            size="small"
            fullWidth
            type="number"
            label="Amount Tendered Now"
            value={onAccountTendered}
            onChange={(e) => setOnAccountTendered(e.target.value)}
            // Mouse-scroll-changes-number-input bug (2026-11-20, user-reported) — a focused
            // type="number" field changes value on page scroll by default; blurring it on wheel
            // lets the page scroll normally instead of silently altering the typed amount.
            onWheel={(e) => e.target.blur()}
            helperText="Less than the bill draws the rest from the balance above; more than the bill deposits the extra as new credit."
            InputProps={{
              startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment>
            }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, bgcolor: '#fff' } }}
          />
          <Divider sx={{ my: 1.5 }} />
          {(() => {
            // Fixed (2026-11-20, user-reported bug) — this used to compare the FULL available
            // amount (existing balance + tendered) against the bill, which double-counted the
            // already-existing balance as if it were brand-new credit (e.g. balance ₹420, tender
            // ₹150 == the bill exactly, yet it said "₹420 will be added as new credit" — that
            // ₹420 was just the untouched old balance, nothing new). The real net change to the
            // account is `tendered - billTotal`, independent of whatever the balance already was.
            const delta = (parseFloat(onAccountTendered) || 0) - grandTotalRounded;
            if (!onAccountSufficient) {
              return (
                <Typography variant="body2" fontWeight={600} color="#DC2626">
                  Short by ₹{(grandTotalRounded - onAccountAvailable).toFixed(2)} — increase amount tendered or the guest/company's balance is insufficient.
                </Typography>
              );
            }
            if (delta > 0.01) {
              return (
                <Typography variant="body2" fontWeight={600} color="#16A34A">
                  ₹{delta.toFixed(2)} will be added to the account as new credit (new balance ₹{onAccountBalanceAfterPreview.toFixed(2)}).
                </Typography>
              );
            }
            if (delta < -0.01) {
              return (
                <Typography variant="body2" fontWeight={600} color="text.secondary">
                  ₹{Math.abs(delta).toFixed(2)} will be drawn from the existing balance (new balance ₹{onAccountBalanceAfterPreview.toFixed(2)}).
                </Typography>
              );
            }
            return (
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Bill fully settled from amount tendered — balance stays at ₹{onAccountBalanceAfterPreview.toFixed(2)}.
              </Typography>
            );
          })()}
        </Box>
      )}

      {/* Split Payment — icon added for consistency with Company Bill/Event rows (2026-11-19, UI
          only), same switch/state. */}
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{ px: 1.25, py: 0.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <CallSplitRoundedIcon sx={{ color: '#F7931A', fontSize: 20 }} />
          <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
        </Stack>
        <Switch checked={isSplit} onChange={(e) => setIsSplit(e.target.checked)} color="warning" />
      </Stack>

      {isSplit && (
        <Stack spacing={0.75}>
          {splitPayments.map((sp, idx) => {
            // Each split leg's color follows the same PAYMENT_METHODS palette as the main
            // Payment Method tiles (2026-11-19, UI only), for visual consistency. 'room' isn't in
            // that list (it's "post-to-room" there), so it gets its own fixed color to match
            // renderRoomPicker's blue elsewhere in this file.
            const legColor = PAYMENT_METHODS.find((m) => m.id === sp.method)?.color || '#1565c0';
            return (
            <Box key={idx} sx={{
              p: 0.75, borderRadius: 2, border: `1px solid ${legColor}33`, bgcolor: `${legColor}08`,
              '& .MuiOutlinedInput-root': { height: 34, fontSize: 12.5 },
              '& .MuiInputLabel-root': { fontSize: 12.5 },
              '& .MuiInputLabel-root:not(.MuiInputLabel-shrink)': { transform: 'translate(14px, 8px) scale(1)' }
            }}>
              <Stack spacing={0.75}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Chip
                    label={`Split ${idx + 1}`}
                    size="small"
                    sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: `${legColor}1F`, color: legColor, flexShrink: 0 }}
                  />
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={sp.method}
                    onChange={(_, val) => { if (val) updateSplit(idx, 'method', val); }}
                    sx={{
                      '& .MuiToggleButton-root': {
                        textTransform: 'none',
                        borderRadius: '8px !important',
                        border: '1px solid rgba(148,163,184,0.28) !important',
                        px: 0.9, height: 28, py: 0, fontWeight: 700, fontSize: 11.5, color: '#475569',
                        '&.Mui-selected': {
                          bgcolor: `${legColor}1F !important`,
                          color: `${legColor} !important`,
                          borderColor: `${legColor}66 !important`
                        }
                      }
                    }}
                  >
                    <ToggleButton value="cash">Cash</ToggleButton>
                    <ToggleButton value="card">Card</ToggleButton>
                    <ToggleButton value="upi">UPI</ToggleButton>
                    <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                    <ToggleButton value="btc">BTC</ToggleButton>
                    {hasHotelModule && <ToggleButton value="room">Room</ToggleButton>}
                  </ToggleButtonGroup>
                  <TextField
                    size="small"
                    type="number"
                    label={`Amount ${idx + 1}`}
                    value={sp.amount}
                    onChange={(e) => updateSplit(idx, 'amount', e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <CurrencyRupeeRoundedIcon sx={{ fontSize: 16 }} />
                        </InputAdornment>
                      )
                    }}
                    sx={{ flex: 1, minWidth: 120, mt: 0.25, bgcolor: '#fff', '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />
                </Stack>

                {/* UPI extra fields — optional, per split leg */}
                {sp.method === 'upi' && (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <TextField
                      size="small"
                      label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}
                      error={cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()}
                      value={sp.upiTransactionId || ''}
                      onChange={(e) => updateSplit(idx, 'upiTransactionId', e.target.value)}
                      sx={{ flex: 1, minWidth: 120, bgcolor: '#fff', '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    <TextField
                      size="small"
                      select
                      label="Payment App (optional)"
                      value={sp.upiApp || ''}
                      onChange={(e) => updateSplit(idx, 'upiApp', e.target.value)}
                      sx={{ flex: 1, minWidth: 120, bgcolor: '#fff', '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    >
                      <MenuItem value="">—</MenuItem>
                      {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                    </TextField>
                  </Stack>
                )}

                {/* Card extra fields — optional, per split leg */}
                {sp.method === 'card' && (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <TextField
                      size="small"
                      label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}
                      error={cardUpiDetailsMandatory && !sp.cardNo?.trim()}
                      value={sp.cardNo || ''}
                      onChange={(e) => updateSplit(idx, 'cardNo', e.target.value)}
                      sx={{ flex: 1, minWidth: 120, bgcolor: '#fff', '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    <TextField
                      size="small"
                      label="UTR ID (optional)"
                      value={sp.cardUtrId || ''}
                      onChange={(e) => updateSplit(idx, 'cardUtrId', e.target.value)}
                      sx={{ flex: 1, minWidth: 120, bgcolor: '#fff', '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                  </Stack>
                )}
              </Stack>
            </Box>
            );
          })}
          {/* One split leg can be posted to a room instead of collected now (2026-07-10) — room
              picker shown inline, next to the rows, rather than back up near the whole-bill
              Post to Room tile (which doesn't apply once Split is on). */}
          {hasSplitRoomLeg && renderRoomPicker(
            <>₹{Number(splitRoomLeg.amount) || 0} will be posted to <strong>Room {selectedRoom?.room?.roomNumber}</strong> ({selectedRoom?.guestName}) — collected at hotel checkout. The rest of this split is collected now.</>
          )}
          {hasSplitBtcLeg && (
            <Alert severity={btcCustomerValid ? 'info' : 'warning'} sx={{ borderRadius: 2, py: 0, px: 1.25, fontSize: 12 }}>
              The BTC leg will be billed to the customer/company above, not collected now.
              {!btcCustomerValid && ' Fill in Customer Name/Company and Phone to continue.'}
            </Alert>
          )}
          <Button
            size="small"
            variant="outlined"
            startIcon={<CallSplitRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => setSplitPayments((prev) => [...prev, { method: 'cash', amount: '' }])}
            sx={{
              borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 12, height: 30, minHeight: 30, py: 0, alignSelf: 'flex-start',
              borderColor: '#FF682C', color: '#FF682C',
              '&:hover': { bgcolor: 'rgba(255,104,44,0.06)', borderColor: '#FF682C' }
            }}
          >
            Add Split
          </Button>
          <Box
            sx={{
              px: 1.25, py: 0.5, borderRadius: 2,
              bgcolor: Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.07)' : 'rgba(255,107,53,0.07)',
              border: `1px solid ${Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.22)' : 'rgba(255,107,53,0.22)'}`
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle2">
                {Math.abs(splitRemaining) < 1 ? 'Balanced ✓' : 'Remaining'}
              </Typography>
              <Typography
                variant="subtitle1"
                fontWeight={800}
                sx={{ color: Math.abs(splitRemaining) < 1 ? '#16A34A' : '#FF6B35' }}
              >
                {Math.abs(splitRemaining) < 1 ? '₹0.00' : `₹${splitRemaining.toFixed(2)}`}
              </Typography>
            </Stack>
          </Box>
        </Stack>
      )}
    </Stack>
  );

  // ── Sticky footer — single page (2026-11-19, UI only): nav tabs expand + scroll to a panel
  // instead of advancing a step; Pay Now replaces Process/Next/Confirm Payment with one
  // always-visible action, gated by the same canConfirm (now also carrying the old step1
  // company-details validation — see companyDetailsValid above). No logic removed: the old
  // Manager-exception "Back to Customer Details" doesn't apply anymore since that panel is
  // always reachable — it's gated instead by disabling its fields (customerFieldsLocked above).
  const renderActions = () => {
    // Only one action button sits on the right of the Print row at a time: billLocked shows
    // Reprint Final Bill (same as before); otherwise White Bill/NC/Print Final Bill (same handlers,
    // same disabled/visibility gates as the old Customer Details box — just relocated here).
    const payNowLabel = isPostToRoom
      ? `Post to Room ${selectedRoom ? selectedRoom.room?.roomNumber : ''} · ₹${grandTotalRounded}`
      : isBtcMode
        ? `BTC — Pay Later · ₹${grandTotalRounded}`
        : `Pay Now · ₹${grandTotalRounded}`;
    const payNowIcon = isPostToRoom ? <HotelRoundedIcon /> : isBtcMode ? <ScheduleRoundedIcon /> : <PaymentRoundedIcon />;
    const payNowBg = isPostToRoom
      ? 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)'
      : isBtcMode
        ? 'linear-gradient(135deg, #F7931A 0%, #e07b10 100%)'
        : 'linear-gradient(135deg, #FF682C 0%, #ff8a50 100%)';
    const payNowShadow = isPostToRoom
      ? '0 6px 20px rgba(21,101,192,0.35)'
      : isBtcMode
        ? '0 6px 20px rgba(247,147,26,0.35)'
        : '0 6px 20px rgba(255,104,44,0.35)';
    const payNowOnClick = isPostToRoom || isBtcMode ? () => setBtcConfirmOpen(true) : handleConfirm;

    return (
      <Stack
        direction="row"
        spacing={1}
        flexWrap="wrap"
        useFlexGap
        alignItems="center"
        sx={{ '& .MuiButton-root': { height: 44, minHeight: 44, py: 0, fontSize: 13.5, whiteSpace: 'nowrap' } }}
      >
          <Button
            variant="outlined"
            size="small"
            onClick={onClose}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 13, height: 40, borderColor: 'rgba(148,163,184,0.4)', color: '#202D42' }}
          >
            Back
          </Button>
        {/* ── Nav row — jump to a section; only the focused one shows the orange active state ──
            Icons added per button (2026-11-19, UI only) for a clearer look, same click handlers. */}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {/* Discount nav button — accordion opens it exclusively (openOnlySection keeps Bill
              Summary open too, since Discount is nested inside its content — see definition). */}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Button
            size="small"
            variant={activeSection === 'discount' ? 'contained' : 'outlined'}
            startIcon={<DiscountRoundedIcon sx={{ fontSize: 20 }} />}
            onClick={() => {
              if (discountSectionOpen) { setDiscountSectionOpen(false); setActiveSection('summary'); return; }
              openOnlySection('discount');
              scrollToPanel(discountRef);
            }}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 700,
              fontSize: 13,
              height: 40,
              px: 2,
              ...(activeSection === 'discount'
                ? { background: 'linear-gradient(135deg, #FF682C 0%, #ff8a50 100%)' }
                : { borderColor: '#FF682C', color: '#FF682C', bgcolor: 'rgba(255,104,44,0.06)' }),
              // Green once a discount is really on the bill.
              ...(hasAnyDiscount && { background: '#15803D', color: '#fff', borderColor: '#15803D', '&:hover': { background: '#166534', borderColor: '#166534' } })
            }}
          >
            {discountSectionOpen ? 'Close Discount' : 'Give Discount'}
          </Button>
          <Button
            size="small"
            variant={isCompany ? 'contained' : 'outlined'}
            startIcon={<BusinessRoundedIcon sx={{ fontSize: 20 }} />}
            aria-pressed={isCompany}
            disabled={customerFieldsLocked}
            onClick={() => {
              const next = !isCompany;
              setIsCompany(next);
              if (next) {
                openOnlySection('customer');
                scrollToPanel(customerDetailsRef);
              }
            }}
            sx={{
              borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 13, height: 40, px: 2,
              // Green once the company bill's name and GSTIN are complete.
              ...(isCompany && companyDetailsValid && { background: '#15803D', color: '#fff', borderColor: '#15803D', '&:hover': { background: '#166534', borderColor: '#166534' } })
            }}
          >
            {isCompany ? 'Remove Company Bill' : 'Company Bill (GST)'}
          </Button>
          </Stack>
        </Stack>

        {/* ── Action row — Back/Estimate Bill on the left, print + Pay Now on the right ── */}
        <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap alignItems="center" sx={{ flex: 1, minWidth: { xs: '100%', md: 0 } }}>

          <Box sx={{ flex: 1 }} />

          {billLocked ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handlePrintFinalBill}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 12.5 }}
            >
              Reprint Final Bill
            </Button>
          ) : (
            <>
              {whiteBillEnabled && (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={handleWhiteBill}
                  sx={{
                    borderRadius: 2.5,
                    textTransform: 'none',
                    fontWeight: 700,
                    height: 40,
                    fontSize: 13,
                    borderColor: '#0891B2',
                    color: '#0891B2',
                    '&:hover': { bgcolor: 'rgba(8,145,178,0.06)', borderColor: '#0891B2' }
                  }}
                >
                  White Bill
                </Button>
              )}
              {ncEnabled && initialNc && (
                <Button
                  variant="outlined"
                  size="small"
                  color="warning"
                  startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={handleNcBill}
                  sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 12.5 }}
                >
                  NC — Non-Chargeable
                </Button>
              )}
              <Button
                variant="outlined"
                size="small"
                startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={handlePrintFinalBill}
                disabled={phoneIncomplete || (discountMandatoryActive && !discountMandatoryValid)}
                sx={{
                  borderRadius: 2.5,
                  textTransform: 'none',
                  fontWeight: 700,
                  height: 40,
                  fontSize: 13,
                  borderColor: '#FF682C',
                  color: '#FF682C',
                  '&:hover': { bgcolor: 'rgba(255,104,44,0.06)', borderColor: '#FF682C' }
                }}
              >
                Print Final Bill
              </Button>
            </>
          )}

          {done ? (
            <Alert
              severity="success"
              icon={<CheckCircleRoundedIcon />}
              sx={{ borderRadius: 2.5, flex: '1 1 260px' }}
            >
              {isPostToRoom
                ? `Posted to Room ${selectedRoom?.room?.roomNumber}!`
                : isBtcMode
                  ? 'BTC bill saved! Settlement pending.'
                  : 'Payment confirmed! Generating receipt...'}
            </Alert>
          ) : (
            <Button
              variant="contained"
              disabled={!canConfirm}
              onClick={payNowOnClick}
              startIcon={payNowIcon}
              endIcon={<ArrowForwardRoundedIcon />}
              sx={{
                borderRadius: 2.5,
                py: 1.25,
                px: 3,
                fontWeight: 800,
                fontSize: 14.5,
                textTransform: 'none',
                flex: { xs: '1 1 100%', sm: '0 1 360px' },
                ...(canConfirm && NUDGE),
                background: canConfirm ? payNowBg : undefined,
                boxShadow: canConfirm ? payNowShadow : 'none'
              }}
            >
              {payNowLabel}
            </Button>
          )}
        </Stack>
      </Stack>
    );
  };

  return (
    <>
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xl"
      fullWidth
      fullScreen={isMobile}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: 'blur(8px)',
            bgcolor: 'rgba(15, 23, 42, 0.45)',
            transition: 'all 0.3s ease-in-out'
          }
        }
      }}
      PaperProps={{
        sx: { p: 0, borderRadius: isMobile ? 0 : 4, height: isMobile ? '100vh' : '96vh', maxHeight: isMobile ? '100vh' : '96vh', width: isMobile ? '100%' : '98vw', maxWidth: isMobile ? '100%' : '98vw', m: isMobile ? 0 : 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }
      }}
    >
      {/* ── Header ── */}
      <Box sx={{ width: '100%', bgcolor: '#202D42', flexShrink: 0 }}>
        <Box sx={{ px: 3, py: 1.5, display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            sx={{
              width: 44, height: 44, borderRadius: 3, flexShrink: 0,
              bgcolor: 'rgba(255,104,44,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
          >
            <ReceiptLongRoundedIcon sx={{ color: '#FF682C' }} />
          </Box>
          <Box sx={{ flex: 1 }}>
            <Typography variant="h4" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }}>
              {tableDisplay || 'Table'} — Process Payment
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.25, flexWrap: 'wrap', rowGap: 0.5 }}>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)' }}>
                {orderItems.length} item{orderItems.length !== 1 ? 's' : ''}
                {' · '}
                {ticketed ? ticketCount(tickets) : `${tableOrders?.length || 0} KOT${(tableOrders?.length || 0) !== 1 ? 's' : ''}`}
              </Typography>
              {billNo && (
                <Chip
                  label={`Bill: ${billNo}`}
                  size="small"
                  sx={{ height: 18, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(255,107,53,0.25)', color: '#ffa07a' }}
                />
              )}
            </Stack>
          </Box>
          {/* Full bill breakdown — back in the header (2026-11-19, UI only), equation style
              (Subtotal + CGST + SGST [+ Round Off] = Net Payable/Grand Total), amounts brighter/
              bigger than labels, final total biggest and orange. */}
          <Stack direction="row" spacing={0.5} alignItems="baseline" sx={{ flexWrap: 'wrap', rowGap: 0.25, justifyContent: 'flex-end' }}>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>Subtotal</Typography>
            <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{postDiscSubtotal.toFixed(2)}</Typography>
            {scPct > 0 && (
              <>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ SC</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{serviceChargeAmt.toFixed(2)}</Typography>
              </>
            )}
            {vatRegistered && !gstRegistered && taxAmount > 0 && (
              <>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ VAT</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{taxAmount.toFixed(2)}</Typography>
              </>
            )}
            {gstRegistered && taxAmount > 0 && (splitGst ? (
              <>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ CGST</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{(taxAmount / 2).toFixed(2)}</Typography>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ SGST</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{(taxAmount / 2).toFixed(2)}</Typography>
              </>
            ) : (
              <>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ {taxLabel}</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>₹{taxAmount.toFixed(2)}</Typography>
              </>
            ))}
            {Math.abs(roundOff) >= 0.005 && (
              <>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>+ Round Off</Typography>
                <Typography variant="body2" fontWeight={700} sx={{ color: '#fff' }}>
                  {roundOff > 0 ? '+' : ''}₹{roundOff.toFixed(2)}
                </Typography>
              </>
            )}
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>=</Typography>
            <Typography variant="caption" fontWeight={700} sx={{ color: 'rgba(255,255,255,0.75)' }}>
              {Math.abs(roundOff) >= 0.005 ? 'Net Payable' : 'Grand Total'}
            </Typography>
            <Typography variant="h6" fontWeight={900} sx={{ color: '#FF682C', lineHeight: 1 }}>₹{grandTotalRounded}</Typography>
          </Stack>
          <IconButton
            onClick={onClose}
            size="small"
            sx={{ color: 'rgba(255,255,255,0.6)', '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' } }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>

      {/* ── What to do next, worked out from what is still missing. ── */}
      {!done && (
        <Box sx={{ px: { xs: 1.5, sm: 2 }, pt: 1.5, bgcolor: '#f8fafc', flexShrink: 0 }}>
          <Alert
            severity={nextStep.ready ? 'success' : 'info'}
            sx={{ borderRadius: 2, py: 0.25, fontSize: 15, alignItems: 'center', '& .MuiAlert-action': { pt: 0, alignItems: 'center', mr: 0 } }}
            action={
              nextStep.target ? (
                <Button
                  size="small"
                  variant="contained"
                  endIcon={<ArrowForwardRoundedIcon />}
                  onClick={() => {
                    openOnlySection(nextStep.target);
                    scrollToPanel(nextStep.target === 'customer' ? customerDetailsRef : paymentMethodRef);
                  }}
                  sx={{ ...NUDGE, whiteSpace: 'nowrap', textTransform: 'none', fontWeight: 800, borderRadius: 5 }}
                >
                  {nextStep.target === 'customer' ? 'Fill details' : 'Go to payment'}
                </Button>
              ) : null
            }
          >
            <strong>Next:</strong> {nextStep.text}
          </Alert>
        </Box>
      )}

      {/* ── Content — bill and estimate | discount and customer | payment. Columns scroll on their own
          on a wide screen and stack on a narrow one. ── */}
      <DialogContent ref={contentRef} sx={{ flex: 1, minHeight: 0, overflowY: { xs: 'auto', lg: 'hidden' }, p: { xs: 1.5, sm: 2 }, bgcolor: '#f8fafc' }}>
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            height: { lg: '100%' },
            alignItems: { xs: 'start', lg: 'stretch' },
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', lg: 'minmax(0, 1.6fr) minmax(0, 0.9fr) minmax(0, 1.2fr)' },
            gridTemplateRows: { lg: 'minmax(0, 1fr)' },
            '& > *': { minWidth: 0, minHeight: 0, overflowY: { lg: 'auto' } },
            // Thin scrollbars, so a column that scrolls loses little width.
            '& > *::-webkit-scrollbar': { width: 4, height: 4 },
            '& > *::-webkit-scrollbar-thumb': { backgroundColor: 'rgba(100,116,139,0.45)', borderRadius: 4 },
            '& > *::-webkit-scrollbar-track': { background: 'transparent' },
            '@supports not selector(::-webkit-scrollbar)': { '& > *': { scrollbarWidth: 'thin' } }
          }}
        >
          <Stack spacing={1.5} ref={billSummaryRef}>
            <Box sx={{ flexShrink: 0 }}>{renderBillReview()}</Box>
            <Box sx={{ flexShrink: 0 }}>{renderEstimate()}</Box>
          </Stack>
          <Stack spacing={1.5}>
            {discountSectionOpen && <Box sx={{ flexShrink: 0 }}>{renderDiscount()}</Box>}
            <Box sx={{ flexShrink: 0 }}>
              <CollapsiblePanel
                panelRef={customerDetailsRef}
                icon={PersonRoundedIcon}
                iconColor="#2563EB"
                title="Customer Details"
                tinted
                subtitle={custName || custPhone ? [custName, custPhone].filter(Boolean).join(' · ') : 'Walk-in'}
                open={customerDetailsOpen}
                active={activeSection === 'customer'}
                onToggle={() => setCustomerDetailsOpen((value) => !value)}
              >
                {renderCustomerDetails()}
              </CollapsiblePanel>
            </Box>
          </Stack>
          <Box sx={{ gridColumn: { md: '1 / -1', lg: 'auto' } }}>
            {!billLocked && discountMandatoryActive && !discountMandatoryValid ? (
              <Alert severity="warning" sx={{ borderRadius: 2 }}>
                A discount is applied. Fill Customer Name, Phone Number and Reason to open the payment methods.
              </Alert>
            ) : (
              <CollapsiblePanel
                panelRef={paymentMethodRef}
                icon={PaymentRoundedIcon}
                iconColor="#16A34A"
                title="Payment Method"
                subtitle={selectedMethod ? PAYMENT_METHODS.find((m) => m.id === selectedMethod)?.label : 'Not selected'}
                open={paymentMethodOpen}
                active={activeSection === 'payment'}
                onToggle={() => setPaymentMethodOpen((value) => !value)}
              >
                {renderPayment()}
              </CollapsiblePanel>
            )}
          </Box>
        </Box>
      </DialogContent>

      {/* ── Sticky Action Bar ── */}
      <Box
        sx={{
          px: 2, py: 1,
          bgcolor: '#fff',
          borderTop: '1px solid rgba(148,163,184,0.15)',
          flexShrink: 0
        }}
      >
        {renderActions()}
      </Box>

      {/* ── BTC / Post to Room Confirmation Dialog ── */}
      <Dialog
        open={btcConfirmOpen}
        onClose={() => setBtcConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{
              width: 40, height: 40, borderRadius: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center',
              bgcolor: isPostToRoom ? 'rgba(21,101,192,0.12)' : 'rgba(247,147,26,0.12)',
            }}>
              {isPostToRoom
                ? <HotelRoundedIcon sx={{ color: '#1565c0' }} />
                : <ScheduleRoundedIcon sx={{ color: '#F7931A' }} />}
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>
                {isPostToRoom ? 'Post to Room Folio' : 'Confirm BTC Payment'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {isPostToRoom ? 'Bill added to hotel guest account' : 'This bill will be settled in future'}
              </Typography>
            </Box>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 0 }}>
          <Box sx={{
            p: 2, borderRadius: 2.5, mb: 1.5,
            bgcolor: isPostToRoom ? 'rgba(21,101,192,0.06)' : 'rgba(247,147,26,0.06)',
            border: `1px solid ${isPostToRoom ? 'rgba(21,101,192,0.2)' : 'rgba(247,147,26,0.2)'}`,
          }}>
            <Stack spacing={0.5}>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Amount</Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: isPostToRoom ? '#1565c0' : '#F7931A' }}>
                  ₹{grandTotalRounded}
                </Typography>
              </Stack>
              {isPostToRoom && selectedRoom && (
                <>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Room</Typography>
                    <Typography variant="body2" fontWeight={700}>Room {selectedRoom.room?.roomNumber}</Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Guest</Typography>
                    <Typography variant="body2" fontWeight={600}>{selectedRoom.guestName}</Typography>
                  </Stack>
                </>
              )}
              {!isPostToRoom && custName && (
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Customer</Typography>
                  <Typography variant="body2" fontWeight={600}>{custName}</Typography>
                </Stack>
              )}
              {!isPostToRoom && isCompany && companyName && (
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Company</Typography>
                  <Typography variant="body2" fontWeight={600}>{companyName}</Typography>
                </Stack>
              )}
            </Stack>
          </Box>
          <Alert severity={isPostToRoom ? 'info' : 'warning'} sx={{ borderRadius: 2 }}>
            {isPostToRoom
              ? 'Table will be cleared now. This bill appears in the guest\'s hotel folio and is collected at checkout.'
              : 'The table will be cleared now. This amount must be collected later.'}
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button
            variant="outlined"
            onClick={() => setBtcConfirmOpen(false)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => { setBtcConfirmOpen(false); handleConfirm(); }}
            sx={{
              borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1,
              bgcolor: isPostToRoom ? '#1565c0' : '#F7931A',
              '&:hover': { bgcolor: isPostToRoom ? '#1976d2' : '#e07b10' },
            }}
          >
            {isPostToRoom ? `Post to Room ${selectedRoom?.room?.roomNumber}` : 'Confirm — Pay Later'}
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>

    {/* ── White Bill — mandatory reason before the price-less preview opens ── */}
    <Dialog open={whiteBillRemarkOpen} onClose={() => setWhiteBillRemarkOpen(false)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #0891B2 0%, #22b8cf 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <LocalPrintshopRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>White Bill</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Reason required — no payment will be collected</Typography>
              </Box>
            </Stack>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for White Bill *</Typography>
        <TextField
          fullWidth
          multiline
          minRows={2}
          autoFocus
          placeholder="e.g. Staff meal, guest complaint waiver…"
          value={whiteBillRemark}
          onChange={(e) => setWhiteBillRemark(e.target.value)}
          sx={{ mt: 0.75, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
        />
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 2.5 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={() => setWhiteBillRemarkOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleConfirmWhiteBillRemark}
          disabled={!whiteBillRemark.trim()}
          sx={{ borderRadius: 2, px: 3, bgcolor: '#0891B2', '&:hover': { bgcolor: '#0e7490' }, '&.Mui-disabled': { bgcolor: 'rgba(0,0,0,0.12)' } }}
        >
          Continue to White Bill
        </Button>
      </DialogActions>
    </Dialog>

    <BillReceiptDialog
      open={billPreviewOpen}
      onClose={() => setBillPreviewOpen(false)}
      onBillSendPreferenceChange={(pref) => { billSendPrefRef.current = pref; }}
      onAfterPrint={
        billPreviewWhiteMode ? () => { setBillPreviewOpen(false); onWhiteBillComplete?.(billNo, whiteBillRemark); }
        : billPreviewNcMode  ? () => { setBillPreviewOpen(false); onNcComplete?.(billNo, initialNc?.reason || ''); }
        // Plain Final Bill print (brain.md §26) — deliberately does NOT close the preview or the
        // wizard; staff may still want to review it before closing with X (which is what actually
        // leaves the table in "awaiting payment"). Only reports the resume-snapshot upward.
        : () => onFinalBillPrinted?.({
            customerName: custName,
            customerPhone: custPhone,
            customerAddress: custAddress,
            isCompany,
            companyName,
            gstin,
            isEvent,
            channelType,
            billingState: custState,
            billingStateCode: custStateCode,
            billingPincode: custPincode,
            discountAmount: overallDiscAmt,
            discountLabel,
            // Raw type/value (2026-08-10) — discountAmount/discountLabel alone are a computed
            // result, not enough to losslessly restore appliedOverallDisc on resume (see
            // initialDiscount prop comment). Omitted (both blank/0) for a locked Staff Discount —
            // that's driven fresh by staffDiscountApplied every time, never resumed from here.
            discountType: appliedOverallDisc && !appliedOverallDisc.locked ? appliedOverallDisc.type : '',
            discountValue: appliedOverallDisc && !appliedOverallDisc.locked ? Number(appliedOverallDisc.value) || 0 : 0,
            // Discount Reason (2026-10-01) — saved with the resume snapshot so reopening the
            // Payment step doesn't wipe it. Absent (empty) when no discount applies.
            discountReason: hasAnyDiscount ? discountReason.trim() : '',
            specialOffer,
            billNo,
            // Provisional-checkout fields (2026-09-13, agent.md) — the printed bill already shows
            // this total, so the parent can immediately create the register row from these same
            // numbers rather than waiting for the later Payment step. discountCategory (not
            // discountType — that field above is the flat/percentage input mode, a different
            // meaning) is the general/staff/promotional reason category checkoutOrder expects.
            // discountAmount is already set above (overallDiscAmt) — not repeated here.
            subtotal: postDiscSubtotal,
            taxAmount,
            discountCategory: overallDiscAmt > 0 ? discountType : 'general',
            serviceCharge: serviceChargeAmt,
            roundOff,
            sectionRoundOff,
            // Manual send-on-print (2026-11-16) — the checkbox choice on this same preview, read
            // from the ref billSendPreferenceChange just set (BillReceiptDialog's handlePrint runs
            // synchronously before this onAfterPrint fires).
            sendWhatsapp: billSendPrefRef.current.sendWhatsapp,
            sendEmail: billSendPrefRef.current.sendEmail,
            email: billSendPrefRef.current.email,
          })
      }
      whiteBillMode={billPreviewWhiteMode}
      ncMode={billPreviewNcMode}
      table={table}
      mergedTableNames={mergedTableNames}
      orderItems={buildPrintItems()}
      orderType={orderType}
      orderNo={billPreviewOrderNo}
      isPaid={false}
      receiptType="bill"
      // Original/Duplicate Bill Watermark (2026-11-29) — table.billPrinted is the existing transient
      // flag (reset when the table clears) already used to fix Bill Generated Date on first print;
      // reused here as "has Print Final Bill already been clicked once for this occupancy".
      billAlreadyPrinted={billPrintedBefore || (!billPart && !!table?.billPrinted)}
      onPrinted={() => { if (!billPreviewWhiteMode && !billPreviewNcMode) onBillCopyPrinted?.(); }}
      receiptLabel={billNo}
      discountAmount={overallDiscAmt}
      discountLabel={discountLabel}
      subtotalOverride={postDiscSubtotal}
      taxOverride={taxAmount}
      vatAmount={vatAmount}
      cgstAmount={cgstAmount > 0 ? cgstAmount : undefined}
      sgstAmount={sgstAmount > 0 ? sgstAmount : undefined}
      grandTotalOverride={grandTotalExact}
      payableOverride={grandTotalRounded}
      sectionRoundOff={sectionRoundOff}
      customerName={isPostToRoom ? (selectedRoom?.guestName || custName) : custName}
      customerPhone={custPhone}
      waiterName={waiterName}
      pax={pax}
      companyBillDetails={resolvedCompanyBillDetails}
      // Was never passed here (2026-09-01, agent.md) — the Print Final Bill preview for a
      // dine-in table Posted to Room never showed Room No./the Posted to Room badge, unlike
      // orderType==='room-service' bills, which get it from a separate BillReceiptDialog instance
      // elsewhere (RestaurantTablesPOSModule.jsx).
      roomNumber={isPostToRoom ? (selectedRoom?.room?.roomNumber || '') : ''}
      stayDetails={resolvedStayDetails}
      // Was never passed here either — BillReceiptDialog's isPosted check (paymentMethod==='room')
      // is what shows "Posted to Room" instead of a misleading green "PAID" stamp; without it this
      // preview always fell through to the plain "BILL COPY" stamp even for a room-posted bill.
      paymentMethod={isPostToRoom ? 'room' : undefined}
    />
    </>
  );
}

ProcessPaymentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  table: PropTypes.object,
  mergedTableNames: PropTypes.arrayOf(PropTypes.string),
  orderItems: PropTypes.arrayOf(PropTypes.object),
  orderType: PropTypes.string,
  companyBillDetails: PropTypes.shape({
    enabled: PropTypes.bool,
    companyName: PropTypes.string,
    gstin: PropTypes.string,
    billingAddress: PropTypes.string,
    billingState: PropTypes.string,
    billingStateCode: PropTypes.string,
    billingPincode: PropTypes.string
  }),
  initialIsEvent: PropTypes.bool,
  initialChannelType: PropTypes.string,
  tableOrders: PropTypes.array,
  onWhiteBillComplete: PropTypes.func,
  initialNc: PropTypes.shape({ reason: PropTypes.string }),
  onNcComplete: PropTypes.func,
  initialDiscount: PropTypes.shape({
    type: PropTypes.string,
    value: PropTypes.number,
    specialOffer: PropTypes.object,
    itemDiscounts: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, value: PropTypes.number }))
  }),
  staffDiscountApplied: PropTypes.bool,
  initialStep: PropTypes.number,
  initialBillNo: PropTypes.string,
  onDiscountChange: PropTypes.func,
  onBillNoReserved: PropTypes.func,
  onFinalBillPrinted: PropTypes.func,
  billPrintedBefore: PropTypes.bool,
  onBillCopyPrinted: PropTypes.func,
  billLocked: PropTypes.bool,
  canEditLockedGuestDiscount: PropTypes.bool
};
