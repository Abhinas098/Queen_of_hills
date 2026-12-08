import PropTypes from 'prop-types';
import { Fragment, useEffect, useState, useRef } from 'react';
import { useSelector } from 'react-redux';
import GstinField from '../../../../ui-component/GstinField';
import { useLocation } from 'react-router-dom';
import useAuth from '../../../../hooks/useAuth';
import { useTicketSplit } from '../useTicketSplit';

import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import StickyNote2RoundedIcon from '@mui/icons-material/StickyNote2Rounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import DeleteRoundedIcon from '@mui/icons-material/DeleteRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LocalDiningRoundedIcon from '@mui/icons-material/LocalDiningRounded';
import TakeoutDiningRoundedIcon from '@mui/icons-material/TakeoutDiningRounded';
import DeliveryDiningRoundedIcon from '@mui/icons-material/DeliveryDiningRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import PauseCircleRoundedIcon from '@mui/icons-material/PauseCircleRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import ClearAllRoundedIcon from '@mui/icons-material/ClearAllRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import { fetchCheckedInBookings } from '../../../../api/hotel';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Switch from '@mui/material/Switch';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonGroup from '@mui/material/ButtonGroup';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Snackbar from '@mui/material/Snackbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import StatusChip from './StatusChip';
import FreeUnitHint from './FreeUnitHint';
import MergeTableDialog from '../tablesoperation/MergeTableDialog';
import TransferTableDialog from '../tablesoperation/TransferTableDialog';
import TransferKotDialog from '../tablesoperation/TransferKotDialog';
import TransferItemDialog from '../tablesoperation/TransferItemDialog';
import CancelItemDialog from '../tablesoperation/CancelItemDialog';
import FreezeWhenClosed from '../../../../ui-component/FreezeWhenClosed';
import { formatCurrency, formatElapsed, resolveItemUnitPrice, happyHourNote, isHappyHourLine } from '../utils';
import { computeRestaurantTax } from '../restaurantTax';

export default function OrderPanel({
  currentOrder = null,
  currentTime,
  onAssignGuests,
  // Event switch (2026-11-19) — persists Order.isEvent, set from the Enter Pax dialog below.
  onSetEvent = () => {},
  // Pax Mandatory on KOT (2026-09-22 fix) — true once Pax has been explicitly confirmed for this
  // table via CreateOrderDialog's own required "Pax" field (the "Guest Details" dialog), a
  // separate entry point from this component's own inline Pax TextField below. Without this, the
  // mandatory-KOT gate only recognized its OWN field being touched (guestStr), so Pax set via the
  // other dialog was invisible to it and kept blocking "Okay, Send KOT" incorrectly.
  paxConfirmed = false,
  // Fires once Pax is confirmed via THIS component's own Pax Entry dialog (confirmPaxEntry below),
  // so the parent can flip its table-keyed paxConfirmedTableIds flag the same way CreateOrderDialog's
  // onConfirm already does. Without this, guestStr (local state) resets to null on every OrderPanel
  // remount (switching tables and back, navigating away/back) and paxConfirmed stayed false forever,
  // so the Pax Entry dialog kept reappearing on every KOT instead of just the first one (2026-09-27 fix).
  onPaxConfirmed = () => {},
  onBack,
  onClearItems,
  onOpenBill = () => {},
  onGenerateBill,
  // Billing & Settlement permission (2026-11-05, agent.md) — defaults true so a parent that
  // doesn't pass it keeps today's behaviour; RestaurantTablesPOSModule.jsx always passes the
  // real hasPermission(user, 'restaurant-billing-settlement') result. Gates the "Process
  // Payment" button only — KOT Print/Confirmation/Transfer stay untouched, so a KOT-only role
  // can still take orders and send KOT, just not generate/settle the bill.
  canBillSettle = true,
  onMergeTable,
  onTransferKot,
  onCancelItem = () => {},
  onTransferItem = () => {},
  onOpenSplit,
  onConfirmItems,
  onPrintKot,
  onBeforeSendKot,
  onQuantityChange,
  onUpdateNotes,
  onOpenPos,
  onAddItem,
  onOpenItemClick = () => {},
  orderItems = [],
  orderTotal = 0,
  selectedTable = null,
  splitPreview,
  tables = [],
  activeMenuCategory = 'All',
  showWaiterSection = true,
  hideTableSection = false,
  hideOrderTypeSelector = false,
  isKOTEnabled = false,
  showPaymentSection = true,
  showBillingSummary = true,
  cashierTableView = false,
  openPosLabel = 'Open POS',
  openPosTooltip = 'Open the full POS screen',
  showOpenPosAction = true,
  showTransferAction = false,
  isWaiterRole = false,
  kitchenStatus = 'pending',
  onStatusChange = () => {},
  orderType = 'dine-in',
  onOrderTypeChange = () => {},
  posDineInTables = [],
  onSelectPosTable = () => {},
  onUpdateWaiter = () => {},
  waiterView = false,
  waiters = [],
  waiterDisplayFallback = null,
  menuItemsCatalog = [],
  quickAddItems = [],
  showBackAction = true,
  lockWaiterSelection = false,
  mergeableTables = [],
  transferableTables = [],
  openedFromTableFlow = false,
  canTransferKot = false,
  requestedAction = '',
  onRequestedActionHandled = () => {},
  existingOrders = [],
  cancelledOrders = [],
  onCopyKot = () => {},
  onGuestDetailsChange = null,
  initialGuestDetails = null,
  onPostToRoom = null,
  postedRoom = null,
  onClearRoomTag = null,
  roomServicePax = 1,
  onRoomServicePaxChange = null,
  roomServiceBillMode = 'dine',
  ncTag = null,
  onTagNc = null,
  onClearNcTag = null,
  onToggleStaffDiscount = null,
  staffDiscountApplied = false,
  onAddItemToOrder = () => {},
  onQuantityChangeForOrder = () => {},
  onTransferSingleItem = () => {},
  // Buy X Get Y free units not yet added, by cartKey (freeUnitHints.js).
  freeHints = {},
  onAddFree = () => {},
}) {
  const theme = useTheme();
  const downSM = useMediaQuery(theme.breakpoints.down('sm'));
  const location = useLocation();
  const isPosRoute = location.pathname.includes('/pos') || location.pathname.includes('/takeaway') || location.pathname.includes('/delivery');
  const { modules, printConfig } = useAuth();
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  // Bar Shop (2026-11-19, agent.md) — Confirmation records the order as usual but skips KOT
  // print entirely and goes straight to Process Payment instead of "Okay, Send KOT".
  // Scoped to non-dine-in orders only (2026-11-21) — a tenant that combines 'restaurant' +
  // 'bar-shop' modules keeps the normal dine-in/Table KOT flow for sit-down service; only
  // Take Away/Delivery counter orders get the bar-shop no-KOT quick-confirm-to-payment flow,
  // same as how 'restaurant-takeaway' already lets Table and Take Away coexist with their own
  // behaviors under one tenant. For bar-shop-only tenants (no 'restaurant' module, no Table
  // page) this is unaffected — they never place dine-in orders in the first place.
  const isBarShop = Array.isArray(modules) && modules.includes('bar-shop') && orderType !== 'dine-in';
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  const staffDiscountEnabled = !!(printConfig?.staffDiscountEnabled);
  // With separate KOT / BOT one order can make both, so the screen speaks of the order, not the KOT.
  const botEnabled = !!printConfig?.botEnabled;
  const ticketWord = botEnabled ? 'Order' : 'KOT';
  const ticketPrintLabel = botEnabled ? 'Print Order' : 'KOT Print';
  const paxMandatoryOnKotEnabled = !!(printConfig?.paxMandatoryOnKotEnabled);
  const copyKotEnabled = !!(printConfig?.copyKotEnabled);
  const ncEnabled = !!(printConfig?.ncEnabled);
  // Sale Type Master (2026-11-23) — a flat, channel-independent list (Birthday Sale/Event Sale/
  // Corporate Sale) managed at /master/sale-type, NOT nested inside any one channel's edit dialog.
  // Shown on every non-Event channel's order screen (Dine In, Bar, any custom channel) without ever
  // needing to create or edit a channel just to add a sale type — feeds the same currentOrder.
  // channelType field Event's own picker uses, which the dashboard groups by.
  const saleTypeMasters = useSelector((s) => s.restaurant.saleTypeMasters || []);

  // ── Post to Room state ──────────────────────────────────────────────────
  const [postToRoomOpen,    setPostToRoomOpen]    = useState(false);
  const [checkedInRooms,    setCheckedInRooms]    = useState([]);
  const [roomSearch,        setRoomSearch]        = useState('');
  const [selectedPostRoom,  setSelectedPostRoom]  = useState(null);
  const [fetchingRooms,     setFetchingRooms]     = useState(false);
  // Which button opened the shared room picker (2026-07-11) — 'post-to-room' (bill charged to
  // the room, collected at hotel checkout) or 'in-house-guest' (guest is a hotel guest but pays
  // now at the restaurant counter — tagged for records/guest-account history only, see
  // ProcessPaymentDialog.jsx's chargeToRoom handling). Determines the chargeToRoom flag sent
  // back on confirm; same picker UI serves both.
  const [postToRoomMode, setPostToRoomMode] = useState('post-to-room');
  const autoOpenedRef = useRef(false);

  // Pre-fetch checked-in rooms as soon as hotel module is available so opening dialog is instant
  useEffect(() => {
    if (!hasHotelModule) return;
    fetchCheckedInBookings()
      .then((data) => setCheckedInRooms(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [hasHotelModule]);

  const handleOpenPostToRoom = async (mode = 'post-to-room') => {
    setPostToRoomMode(mode);
    setPostToRoomOpen(true);
    setSelectedPostRoom(null);
    setRoomSearch('');
    // If we don't have rooms yet, show loader and fetch; if we already have cached rooms, refresh in background
    if (checkedInRooms.length === 0) {
      setFetchingRooms(true);
    }
    try {
      const data = await fetchCheckedInBookings();
      setCheckedInRooms(Array.isArray(data) ? data : []);
    } catch (_) {
      if (checkedInRooms.length === 0) setCheckedInRooms([]);
    } finally {
      setFetchingRooms(false);
    }
  };

  const handleConfirmPostToRoom = () => {
    if (!selectedPostRoom || !onPostToRoom) return;
    // Tag the order with the room — no checkout, no bill generated here.
    // Checkout happens when staff clicks "Make Bill" → ProcessPaymentDialog.
    onPostToRoom({ booking: selectedPostRoom, chargeToRoom: postToRoomMode === 'post-to-room' });
    setPostToRoomOpen(false);
    setSelectedPostRoom(null);
  };

  const filteredRooms = checkedInRooms.filter((b) => {
    const q = roomSearch.toLowerCase();
    return (
      (b.room?.roomNumber || '').toLowerCase().includes(q) ||
      (b.guestName        || '').toLowerCase().includes(q)
    );
  });
  const isWaiterPos = isPosRoute && isWaiterRole;
  const fullWidthPosAction = isPosRoute && openedFromTableFlow && !isWaiterPos;
  const hasTransferTargets = transferableTables.length > 0;
  const isCashierTableView = cashierTableView && !isPosRoute;
  const canEditWaiter = !lockWaiterSelection && !isWaiterRole && !isCashierTableView;
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [itemNotes, setItemNotes] = useState({});
  const [openNoteId, setOpenNoteId] = useState(null);
  const autocompleteRef = useRef(null);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferTableDialogOpen, setTransferTableDialogOpen] = useState(false);
  const [transferKotDialogOpen, setTransferKotDialogOpen] = useState(false);
  // Single Item Cancel (2026-08-10) — cancels ONE already-confirmed item without touching the
  // rest of the order/KOT. Separate from onQuantityChange's delete button above, which is
  // disabled the moment an item is part of a confirmed KOT (item._draftQuantity check).
  const [cancelItemTarget, setCancelItemTarget] = useState(null);
  // Single Item Transfer (2026-08-10) — moves ONE already-confirmed item to a different table.
  const [transferItemTarget, setTransferItemTarget] = useState(null);
  const [editingWaiter, setEditingWaiter] = useState(false);
  // Local string state for guests — avoids the "snaps to 1" issue
  const [guestStr, setGuestStr] = useState(null);
  useEffect(() => { setGuestStr(null); }, [selectedTable?.id]);
  // Pax Mandatory on KOT (2026-09-22) — guestStr === null means staff never touched the Pax
  // field for THIS table session (it resets to null on table change above); this flag surfaces
  // that as a visible field error only after a blocked Send KOT attempt, not on every render.
  const [paxMandatoryError, setPaxMandatoryError] = useState(false);
  useEffect(() => { setPaxMandatoryError(false); }, [selectedTable?.id]);
  // Same pattern for Room Service Pax (2026-07-10) — the field was fully controlled by the
  // committed value, so backspacing to empty never visually cleared (parseInt('') is NaN, so
  // nothing gets committed, and the input snaps back to the last valid number).
  const [roomServicePaxStr, setRoomServicePaxStr] = useState(null);
  useEffect(() => { setRoomServicePaxStr(null); }, [postedRoom?.bookingId, postedRoom?._id]);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountType, setDiscountType] = useState('percent'); // 'percent' | 'flat'
  const [discountValue, setDiscountValue] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null); // { type, value, amount }
  const [isHeld, setIsHeld] = useState(false);
  const [kotConfirmOpen, setKotConfirmOpen] = useState(false);
  // Separate KOT / BOT: the confirmation lists the kitchen's lines and the bar's lines apart.
  const confirmSplit = useTicketSplit(kotConfirmOpen && botEnabled, orderItems);
  const barOnly = new Set((confirmSplit?.BOT || []).map((line) => line.itemId));
  (confirmSplit?.KOT || []).forEach((line) => barOnly.delete(line.itemId));
  const goesToBar = (item) => barOnly.has(String(item.itemId || ''));
  const confirmItems = confirmSplit ? [...orderItems].sort((a, b) => goesToBar(a) - goesToBar(b)) : orderItems;
  const sectionTitle = (item, index) => {
    if (!confirmSplit || (index > 0 && goesToBar(confirmItems[index - 1]) === goesToBar(item))) return '';
    return goesToBar(item) ? 'BOT · Bar' : 'KOT · Kitchen';
  };
  // Clear a stale Pax-mandatory block banner every time this dialog opens/closes so it never
  // lingers into a later, unrelated attempt (placed after kotConfirmOpen's own declaration above
  // — agent.md rule 11, a useEffect can't reference a const/state declared further down the file).
  useEffect(() => { setPaxMandatoryError(false); }, [kotConfirmOpen]);
  const [copyKotOpen, setCopyKotOpen] = useState(false);
  const [ncDialogOpen, setNcDialogOpen] = useState(false);
  const [ncReason, setNcReason] = useState('');
  const [copyKotSelected, setCopyKotSelected] = useState(null);
  const [snack, setSnack] = useState({ open: false, msg: '', severity: 'success' });
  const [editingQtyKey, setEditingQtyKey] = useState(null);
  const [editingQtyVal, setEditingQtyVal] = useState('');
  const showSnack = (msg, severity = 'success') => setSnack({ open: true, msg, severity });

  const commitQtyEdit = (cartKey, currentQty) => {
    const typedQty = Math.max(0, parseFloat(editingQtyVal) || 0);
    // Safety net (2026-08-11): a confirmed (already sent to kitchen) item's quantity must never
    // drop below what's been sent via this free-form edit — that would silently shrink the order
    // with no reason and no Cancel Item audit record. Reducing a confirmed item must go through
    // Cancel Item instead. Typing a HIGHER value is still allowed (adds new draft units).
    const item = orderItems.find((i) => (i.cartKey || i.itemId) === cartKey);
    const sentQty = Number(item?.sentQuantity) || 0;
    const isConfirmed = isDineInOrder && item && !item._draftQuantity;
    if (isConfirmed && typedQty < sentQty) {
      showSnack('Use Cancel Item to remove already-sent quantity', 'info');
      setEditingQtyKey(null);
      setEditingQtyVal('');
      return;
    }
    const delta = typedQty - currentQty;
    if (delta !== 0) {
      if (typedQty === 0) showSnack('Item removed', 'info');
      onQuantityChange(cartKey, delta);
    }
    setEditingQtyKey(null);
    setEditingQtyVal('');
  };

  const [guestDetailsOpen, setGuestDetailsOpen] = useState(false);
  const [guestDetails, setGuestDetails] = useState({ name: '', phone: '', address: '', isCompany: false, companyName: '', gstin: '', state: '', stateCode: '', pincode: '' });
  const [guestDetailsForm, setGuestDetailsForm] = useState({ name: '', phone: '', address: '', isCompany: false, companyName: '', gstin: '', state: '', stateCode: '', pincode: '' });

  const empty = { name: '', phone: '', address: '', isCompany: false, companyName: '', gstin: '', state: '', stateCode: '', pincode: '' };
  useEffect(() => {
    const init = { ...empty, ...(initialGuestDetails || {}) };
    setGuestDetails(init);
    setGuestDetailsForm(init);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable?.id]);

  const hasGuestDetails = guestDetails.name || guestDetails.phone || guestDetails.address;

  const openGuestDetails = () => {
    setGuestDetailsForm({ ...guestDetails });
    setGuestDetailsOpen(true);
  };

  const saveGuestDetails = () => {
    setGuestDetails({ ...guestDetailsForm });
    onGuestDetailsChange?.({ ...guestDetailsForm });
    const lines = [];
    if (guestDetailsForm.name) lines.push(`Name: ${guestDetailsForm.name}`);
    if (guestDetailsForm.phone) lines.push(`Ph: ${guestDetailsForm.phone}`);
    if (guestDetailsForm.address) lines.push(`${isRoomService ? 'Room' : 'Addr'}: ${guestDetailsForm.address}`);
    if (guestDetailsForm.isCompany) {
      if (guestDetailsForm.companyName) lines.push(`Company: ${guestDetailsForm.companyName}`);
      if (guestDetailsForm.gstin) lines.push(`GSTIN: ${guestDetailsForm.gstin}`);
      if (guestDetailsForm.state) lines.push(`State: ${guestDetailsForm.state}${guestDetailsForm.stateCode ? ` (${guestDetailsForm.stateCode})` : ''}`);
      if (guestDetailsForm.pincode) lines.push(`PIN: ${guestDetailsForm.pincode}`);
    }
    onUpdateNotes(lines.join(' | '));
    setGuestDetailsOpen(false);
    showSnack('Guest details saved', 'success');
  };

  const isDineInOrder = orderType === 'dine-in';
  const isRoomService = orderType === 'room-service';
  const showTableSection = !isPosRoute || (isDineInOrder && Boolean(selectedTable?.id));

  // Pax Mandatory on KOT (Sinclairs point 56) — for the FIRST KOT of a table session, show a Pax
  // entry screen up front instead of letting staff reach the KOT preview and only then hit an
  // error. Same condition the in-preview guard below already uses (dine-in only, Pax never typed
  // this session AND never confirmed via Guest Details/CreateOrderDialog); once satisfied, every
  // later KOT goes straight to the preview exactly as before. Declared after isDineInOrder (rule 11).
  const paxEntryRequired = paxMandatoryOnKotEnabled && isDineInOrder && guestStr === null && !paxConfirmed;
  const [paxEntryOpen, setPaxEntryOpen] = useState(false);
  const [paxEntryValue, setPaxEntryValue] = useState('');
  // Event switch (2026-11-19) — initialized from the order's own persisted flag each time the
  // dialog opens, so it doesn't lose a value already set earlier this session (e.g. via Payment).
  // Sale Type (2026-11-23, unified) — picked from the standalone Sale Type Master; isEvent itself
  // is no longer manually toggled here, only ever set automatically via the Event floor pill.
  const [paxEntryEventType, setPaxEntryEventType] = useState('');
  // Extracted (2026-11-20, agent.md) from the "Okay, Send KOT"/"Okay, Confirm Order" dialog
  // button so Bar Shop can skip the review dialog entirely and run this straight off the
  // Confirmation button tap — see requestKotConfirm below.
  const confirmOrderAndSend = () => {
    // Pax Mandatory on KOT (2026-09-22, tenant toggle) — dine-in only, matches where the Pax
    // field is actually shown (showTableSection && isDineInOrder above). Blocks only on the
    // FIRST send for this table session (guestStr still null AND Pax was never confirmed via
    // the other "Guest Details"/CreateOrderDialog entry point either — paxConfirmed prop); once
    // either path has set it, never blocked again.
    if (paxMandatoryOnKotEnabled && isDineInOrder && guestStr === null && !paxConfirmed) {
      setPaxMandatoryError(true);
      return;
    }
    setKotConfirmOpen(false);
    // Edit KOT remark (2026-11-25) — nothing below (confirm, print, leave) may happen until the
    // held changes are saved with a remark.
    if (onBeforeSendKot?.(runConfirmAndSend)) return;
    runConfirmAndSend();
  };

  const runConfirmAndSend = () => {
    onConfirmItems(itemNotes);
    // Pax race fix (2026-09-22) — assignGuests (triggered by the Pax field's onChange) dispatches
    // an ASYNC order update; if staff types Pax and immediately confirms, that PATCH may not have
    // resolved yet, so reading currentOrder?.guests here would print the stale pre-edit value.
    // Pass the just-typed value straight through synchronously instead of depending on the Redux
    // round-trip finishing in time.
    const resolvedPax = guestStr !== null
      ? (parseInt(guestStr, 10) || currentOrder?.guests || selectedTable?.guests || 1)
      : null;
    onPrintKot(itemNotes, resolvedPax);
    // Bar Shop (2026-11-19, agent.md) — order is recorded exactly as above (onConfirmItems +
    // onPrintKot's state updates); onPrintKot itself skips opening the KOT print dialog for
    // bar-shop tenants (see handlePrintKot). Go straight to Process Payment instead of closing
    // back to the floor.
    if (isBarShop) {
      showSnack('Order confirmed', 'success');
      // Respect the same bill-settle permission the Process Payment button itself is gated on
      // elsewhere (canBillSettle) — a staff member without that permission still gets the order
      // confirmed/recorded, just not auto-dropped into payment.
      if (canBillSettle) onGenerateBill();
    } else {
      showSnack(botEnabled ? 'Order sent' : 'KOT sent to kitchen', 'success');
      if (typeof onBack === 'function') {
        onBack({ isConfirmed: true });
      }
    }
  };
  const requestKotConfirm = () => {
    if (paxEntryRequired) {
      setPaxEntryValue('');
      setPaxEntryEventType(currentOrder?.channelType || '');
      setPaxEntryOpen(true);
      return;
    }
    // Bar Shop (2026-11-19, agent.md) — no KOT to review, so Confirmation skips the "Order
    // Confirmation" preview dialog entirely and goes straight to Process Payment.
    if (isBarShop) {
      confirmOrderAndSend();
      return;
    }
    setKotConfirmOpen(true);
  };
  const paxEntryParsed = parseInt(paxEntryValue, 10);
  // Pax is NOT capped by the table's seat capacity (2026-10-01) — a table can seat more guests
  // than its nominal seats (joined chairs, standing guests); only Pax >= 1 is required.
  const paxEntryValid = !isNaN(paxEntryParsed) && paxEntryParsed >= 1;
  const confirmPaxEntry = () => {
    if (!paxEntryValid) return;
    setGuestStr(String(paxEntryParsed));
    setPaxMandatoryError(false);
    onAssignGuests(paxEntryParsed);
    onSetEvent(!!currentOrder?.isEvent, paxEntryEventType);
    onPaxConfirmed();
    setPaxEntryOpen(false);
    setKotConfirmOpen(true);
  };

  // Auto-open room picker when entering POS in room-service mode (before any items are added).
  useEffect(() => {
    if (isRoomService && isPosRoute && hasHotelModule && onPostToRoom && !postedRoom && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      handleOpenPostToRoom();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRoomService, isPosRoute]);

  // Handle requested actions triggered from parent (e.g. Header Ribbon icons)
  useEffect(() => {
    if (!requestedAction) return;

    if (requestedAction === 'post-to-room') {
      handleOpenPostToRoom('post-to-room');
      onRequestedActionHandled?.();
    } else if (requestedAction === 'in-house-guest') {
      handleOpenPostToRoom('in-house-guest');
      onRequestedActionHandled?.();
    } else if (requestedAction === 'guest-details') {
      openGuestDetails();
      onRequestedActionHandled?.();
    } else if (requestedAction === 'transfer-kot') {
      setTransferKotDialogOpen(true);
      onRequestedActionHandled?.();
    } else if (requestedAction === 'merge-table') {
      setTransferDialogOpen(true);
      onRequestedActionHandled?.();
    } else if (requestedAction === 'transfer-table-dialog') {
      setTransferTableDialogOpen(true);
      onRequestedActionHandled?.();
    }
  }, [requestedAction, onRequestedActionHandled]);

  const canManageOrder = isPosRoute ? true : isDineInOrder ? Boolean(selectedTable) : true;
  const orderTypeLabel =
    orderType === 'dine-in' ? 'Dine-in' : orderType === 'bar' ? 'BAR' : orderType === 'take-away' ? 'Take Away' : orderType === 'room-service' ? 'Room Service' : orderType === 'delivery' ? 'Delivery'
    // Channel Master (2026-11-22) — a custom channel key falls through here; show it readably
    // instead of defaulting to the literal 'Delivery' label.
    : String(orderType || '').split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Order';

  const subtotal = orderTotal;
  const itemTaxes = computeRestaurantTax(
    orderItems.map((i) => ({ itemId: i.itemId, category: i.category, amount: i.lineTotal ?? i.price * i.quantity })),
    subtotal,
    menuItemsCatalog,
    gstRegistered,
    vatRegistered
  );
  const taxLabel = itemTaxes.label;
  const gstAmount = Math.round(itemTaxes.tax);
  const baseTotal = subtotal + gstAmount;
  const discountAmount = appliedDiscount
    ? appliedDiscount.type === 'percent'
      ? Math.round(baseTotal * (appliedDiscount.value / 100))
      : Math.min(appliedDiscount.value, baseTotal)
    : 0;
  const grandTotal = baseTotal - discountAmount;

  const handleApplyDiscount = () => {
    const val = parseFloat(discountValue);
    if (!val || val <= 0) return;
    if (discountType === 'percent' && val > 100) return;
    setAppliedDiscount({ type: discountType, value: val, amount: 0 });
    setDiscountOpen(false);
    setDiscountValue('');
    showSnack(`Discount applied: ${discountType === 'percent' ? `${val}%` : `₹${val} flat`}`, 'success');
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setDiscountValue('');
    showSnack('Discount removed', 'info');
  };

  const handleKitchenStatusChange = (newStatus) => {
    onStatusChange(newStatus, orderType);
  };

  const openTransferKotDialog = () => {
    setTransferKotDialogOpen(true);
  };

  // Close the "Add Item" collapsible whenever the active order changes
  const currentOrderId = currentOrder?.id || currentOrder?._id;
  useEffect(() => {
    setSearchOpen(false);
    setMenuSearch('');
  }, [currentOrderId]);

  useEffect(() => {
    if (!requestedAction) return;

    if (requestedAction === 'merge-table') {
      setTransferDialogOpen(true);
    }

    if (requestedAction === 'transfer-table-dialog') {
      setTransferTableDialogOpen(true);
    }

    if (requestedAction === 'transfer-kot') {
      openTransferKotDialog();
    }

    onRequestedActionHandled();
  }, [onRequestedActionHandled, requestedAction]);

  if (!canManageOrder) {
    return (
      <Stack
        spacing={1.5}
        sx={{
          minHeight: { xs: 320, sm: 620 },
          borderRadius: 4,
          bgcolor: '#FFFFFF',
          p: { xs: 2, sm: 3 },
          border: '1px dashed rgba(148,163,184,0.3)',
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center'
        }}
      >
        {isPosRoute && (
          <FormControl size="small" fullWidth sx={{ maxWidth: 320, mb: 1 }}>
            <InputLabel>Select Dine-in Table</InputLabel>
            <Select value={selectedTable?.id || ''} label="Select Dine-in Table" onChange={(event) => onSelectPosTable(event.target.value)}>
              {posDineInTables.map((table) => (
                <MenuItem key={table.id} value={table.id}>
                  {table.name} · {table.area}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <Avatar sx={{ width: 56, height: 56, bgcolor: 'rgba(255,107,53,0.12)', color: '#FF6B35' }}>
          <ReceiptLongRoundedIcon />
        </Avatar>
        <Typography variant="h4">{isPosRoute ? 'Select a dine-in table order' : 'Select a table to start service'}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>
          {isPosRoute
            ? 'Choose a table from the dropdown to manage its dine-in order.'
            : 'Open an occupied table, seat a reservation, or start a new order from the floor view.'}
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack
      spacing={1.5}
      sx={{
        height: '100%',
        maxHeight: '100%',
        minHeight: 0,
        borderRadius: 4,
        bgcolor: '#FFFFFF',
        p: { xs: 1.5, md: 2 },
        boxShadow: '0 18px 44px rgba(15,23,42,0.08)',
        border: '1px solid rgba(148,163,184,0.18)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxSizing: 'border-box'
      }}
    >
      {/* Sale Type picker (2026-11-23) — moved up into RestaurantTablesPOSModule.jsx's header row,
          inline next to the channel badge, per user request. Not duplicated here anymore. */}

      {/* -- Order Type Selector -- */}
      {!waiterView && !hideOrderTypeSelector && isRoomService && (
        <Stack direction="row" alignItems="center" spacing={1}
          sx={{ px: 1.5, py: 1, borderRadius: 2.5, bgcolor: 'rgba(21,101,192,0.07)', border: '1px solid rgba(21,101,192,0.2)' }}>
          <MeetingRoomRoundedIcon sx={{ fontSize: 18, color: '#1565c0' }} />
          <Typography variant="body2" sx={{ fontWeight: 700, color: '#1565c0' }}>Room Service</Typography>
        </Stack>
      )}
      {!waiterView && !hideOrderTypeSelector && !isRoomService && (
        <ToggleButtonGroup
          exclusive
          value={orderType}
          onChange={(_, val) => {
            if (val) onOrderTypeChange(val);
          }}
          size="small"
          fullWidth
          orientation={downSM ? 'vertical' : 'horizontal'}
          sx={{
            '& .MuiToggleButton-root': {
              textTransform: 'none',
              borderRadius: '10px !important',
              border: '1px solid rgba(148,163,184,0.28) !important',
              fontWeight: 600,
              fontSize: 13,
              py: 1,
              gap: 0.75,
              width: downSM ? '100%' : 'auto',
              color: 'text.secondary',
              '&.Mui-selected': {
                color: '#FF6B35',
                bgcolor: 'rgba(255,107,53,0.08)',
                borderColor: 'rgba(255,107,53,0.3) !important'
              }
            }
          }}
        >
          <ToggleButton value="dine-in">
            <LocalDiningRoundedIcon sx={{ fontSize: 18 }} /> Dine-in
          </ToggleButton>
          {isPosRoute && (
            <ToggleButton value="take-away">
              <TakeoutDiningRoundedIcon sx={{ fontSize: 18 }} /> Take Away
            </ToggleButton>
          )}
          {isPosRoute && (
            <ToggleButton value="delivery">
              <DeliveryDiningRoundedIcon sx={{ fontSize: 18 }} /> Delivery
            </ToggleButton>
          )}
        </ToggleButtonGroup>
      )}

      {!hideTableSection && (
        <>
          {/* -- Table Header -- */}
      <Stack spacing={1.5}>
        {isPosRoute && isDineInOrder && (
          <FormControl size="small" fullWidth>
            <InputLabel>Select Dine-in Table</InputLabel>
            <Select value={selectedTable?.id || ''} label="Select Dine-in Table" onChange={(event) => onSelectPosTable(event.target.value)}>
              {posDineInTables.map((table) => (
                <MenuItem key={table.id} value={table.id}>
                  {table.name} · {table.area} · {table.status}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          sx={{ justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' } }}
          spacing={1.25}
        >
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            {showBackAction && (
              <IconButton onClick={onBack} sx={{ border: '1px solid rgba(148,163,184,0.24)' }}>
                <ArrowBackRoundedIcon fontSize="small" />
              </IconButton>
            )}
            <Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="h3">{showTableSection ? selectedTable.name : orderTypeLabel}</Typography>
                <Chip
                  size="small"
                  label={orderTypeLabel}
                  sx={{ fontSize: 11, height: 20, bgcolor: 'rgba(255,107,53,0.1)', color: '#FF6B35', fontWeight: 700 }}
                />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {showTableSection
                  ? `${selectedTable.area} · Live since ${formatElapsed(currentOrder?.startedAt || selectedTable.startedAt, currentTime)}`
                  : `${orderTypeLabel} order · Live since ${formatElapsed(currentOrder?.startedAt || selectedTable.startedAt, currentTime)}`}
              </Typography>
            </Box>
          </Stack>
          {(showTableSection && isDineInOrder) ? (
            <StatusChip status={selectedTable.status} billPrinted={selectedTable.billPrinted} size="medium" />
          ) : (
            <Chip size="small" label="Active Order" color="warning" variant="outlined" />
          )}
        </Stack>

        {/* -- Waiter Row — editable -- */}
        {showWaiterSection && (
          <Box sx={{ p: 1.25, borderRadius: 2.5, bgcolor: 'rgba(255,107,53,0.04)', border: '1px solid rgba(255,107,53,0.14)' }}>
            {editingWaiter && canEditWaiter ? (
              /* Waiter Selector */
              <Stack spacing={0.75}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={0.75}
                >
                  <Typography variant="caption" fontWeight={700} color="text.secondary">
                    Select Waiter
                  </Typography>
                  <IconButton size="small" onClick={() => setEditingWaiter(false)} sx={{ p: 0.25 }}>
                    <CheckRoundedIcon sx={{ fontSize: 15, color: '#16A34A' }} />
                  </IconButton>
                </Stack>
                {waiters.map((w) => {
                  const sel = currentOrder?.waiter === w.id;
                  const avail = w.status === 'available';
                  return (
                    <Stack
                      key={w.id}
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      onClick={() => {
                        if (avail) {
                          onUpdateWaiter(w.id);
                          setEditingWaiter(false);
                        }
                      }}
                      sx={{
                        p: 0.75,
                        borderRadius: 2,
                        cursor: avail ? 'pointer' : 'not-allowed',
                        opacity: avail ? 1 : 0.5,
                        border: '1.5px solid',
                        borderColor: sel ? '#FF6B35' : 'transparent',
                        bgcolor: sel ? 'rgba(255,107,53,0.07)' : 'transparent',
                        '&:hover': avail ? { bgcolor: 'rgba(255,107,53,0.06)' } : {}
                      }}
                    >
                      <Box
                        sx={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          bgcolor: sel ? '#FF6B35' : 'rgba(255,107,53,0.12)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        <Typography variant="caption" sx={{ fontWeight: 800, color: sel ? '#fff' : '#FF6B35', fontSize: 9 }}>
                          {w.avatar}
                        </Typography>
                      </Box>
                      <Typography variant="caption" fontWeight={600} sx={{ flexGrow: 1 }}>
                        {w.name}
                      </Typography>
                      <Chip
                        size="small"
                        label={avail ? 'Available' : 'Busy'}
                        sx={{
                          height: 16,
                          fontSize: 9,
                          fontWeight: 700,
                          bgcolor: avail ? 'rgba(22,163,74,0.1)' : 'rgba(217,119,6,0.1)',
                          color: avail ? '#16A34A' : '#D97706'
                        }}
                      />
                    </Stack>
                  );
                })}
              </Stack>
            ) : (
              (() => {
                const w =
                  waiters.find((x) => x.id === currentOrder?.waiter) ||
                  (currentOrder?.waiterName
                    ? {
                        id: currentOrder?.waiter || '',
                        name: currentOrder.waiterName,
                        role: 'Waiter',
                        avatar: String(currentOrder.waiterName)
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part.charAt(0).toUpperCase())
                          .join('')
                      }
                    : currentOrder?.waiter
                      ? null
                      : waiterDisplayFallback);
                return (
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <Box
                      sx={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        bgcolor: w ? 'rgba(255,107,53,0.12)' : 'rgba(148,163,184,0.14)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 800, color: w ? '#FF6B35' : 'text.disabled', fontSize: 10 }}>
                        {w ? w.avatar : '?'}
                      </Typography>
                    </Box>
                    <Box sx={{ flexGrow: 1 }}>
                      <Typography variant="caption" color={w ? 'text.primary' : 'text.secondary'} fontWeight={w ? 600 : 400}>
                        {w ? w.name : 'No waiter assigned'}
                      </Typography>
                      {w && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: 10 }}>
                          {w.role}
                        </Typography>
                      )}
                    </Box>
                    {canEditWaiter && (
                      <Tooltip title="Change waiter">
                        <IconButton
                          size="small"
                          onClick={() => setEditingWaiter(true)}
                          sx={{ p: 0.5, color: 'text.secondary', '&:hover': { color: '#FF6B35' } }}
                        >
                          <EditRoundedIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                );
              })()
            )}
          </Box>
        )}

        {showTableSection && isDineInOrder && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems="flex-start">
            <TextField
              type="number"
              label="Pax"
              // Pax Mandatory on KOT (2026-09-22 UX fix) — when the toggle is on, this table
              // hasn't had Pax explicitly typed here yet (guestStr still null), AND it also
              // wasn't already confirmed via CreateOrderDialog's own Pax field (paxConfirmed),
              // show the field BLANK instead of a misleading pre-filled "1" — a staff member who
              // sees a number already sitting there has no reason to touch it. If Pax WAS already
              // confirmed via that other dialog, show the real saved value instead (nothing to
              // fix here, it's just this field's own display catching up).
              value={guestStr !== null ? guestStr : ((paxMandatoryOnKotEnabled && !paxConfirmed) ? '' : (currentOrder?.guests ?? selectedTable.guests ?? 1))}
              placeholder={paxMandatoryOnKotEnabled && guestStr === null && !paxConfirmed ? 'Enter Pax *' : undefined}
              onChange={(e) => {
                const raw = e.target.value;
                setGuestStr(raw);
                setPaxMandatoryError(false);
                const parsed = parseInt(raw, 10);
                if (!isNaN(parsed) && parsed >= 1) onAssignGuests(parsed);
              }}
              error={paxMandatoryError || (paxMandatoryOnKotEnabled && guestStr === null && !paxConfirmed)}
              helperText={paxMandatoryError ? `Pax is required before sending ${ticketWord}` : (() => {
                if (paxMandatoryOnKotEnabled && guestStr === null && !paxConfirmed) return `Required before Send ${ticketWord}`;
                return '';
              })()}
              size="small"
              sx={{ width: { xs: '100%', sm: 110 } }}
              inputProps={{ min: 1 }}
              InputProps={{ startAdornment: <GroupsRoundedIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 18 }} /> }}
            />

            <Tooltip title={hasGuestDetails ? 'Edit Details' : 'Guest Details'} arrow>
              <IconButton
                onClick={openGuestDetails}
                size="small"
                sx={{
                  position: 'relative', width: 36, height: 36, borderRadius: 2.5,
                  border: '1.5px solid', borderColor: hasGuestDetails ? '#6366f1' : 'rgba(148,163,184,0.35)',
                  color: hasGuestDetails ? '#6366f1' : 'text.secondary',
                  bgcolor: hasGuestDetails ? 'rgba(99,102,241,0.06)' : 'transparent',
                  '&:hover': { borderColor: '#6366f1', bgcolor: 'rgba(99,102,241,0.08)', color: '#6366f1' }
                }}
              >
                <PersonRoundedIcon sx={{ fontSize: 18 }} />
                {hasGuestDetails && (
                  <Box sx={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', bgcolor: '#22c55e' }} />
                )}
              </IconButton>
            </Tooltip>
            {ncEnabled && onTagNc && !isWaiterRole && (
              <Tooltip title={ncTag ? `NC Tagged ✓ — ${ncTag.reason || 'Non-Chargeable'}` : 'NC — Non-Chargeable'} arrow>
                <IconButton
                  onClick={() => { if (ncTag) { onClearNcTag?.(); return; } setNcReason(''); setNcDialogOpen(true); }}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(ncTag
                      ? { bgcolor: '#f59e0b', color: '#fff', borderColor: '#f59e0b', '&:hover': { bgcolor: '#d97706', borderColor: '#d97706' } }
                      : { borderColor: '#f59e0b', color: '#d97706', '&:hover': { bgcolor: 'rgba(245,158,11,0.08)', borderColor: '#f59e0b' } }
                    ),
                  }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: -0.5 }}>NC</Typography>
                </IconButton>
              </Tooltip>
            )}
            {hasHotelModule && onPostToRoom && (
              <Tooltip title={postedRoom && postedRoom.chargeToRoom !== false ? 'Change Room' : 'Post to Room'} arrow>
                <IconButton
                  onClick={() => handleOpenPostToRoom('post-to-room')}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(postedRoom && postedRoom.chargeToRoom !== false
                      ? { bgcolor: '#1565c0', color: '#fff', borderColor: '#1565c0', '&:hover': { bgcolor: '#0d47a1', borderColor: '#0d47a1' } }
                      : { borderColor: '#1565c0', color: '#1565c0', '&:hover': { bgcolor: 'rgba(21,101,192,0.06)', borderColor: '#1565c0' } }
                    ),
                  }}
                >
                  <HotelRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {hasHotelModule && onPostToRoom && (
              <Tooltip title={postedRoom && postedRoom.chargeToRoom === false ? 'In-House Guest ✓' : 'In-House Guest'} arrow>
                <IconButton
                  onClick={() => handleOpenPostToRoom('in-house-guest')}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(postedRoom && postedRoom.chargeToRoom === false
                      ? { bgcolor: '#0d9488', color: '#fff', borderColor: '#0d9488', '&:hover': { bgcolor: '#0f766e', borderColor: '#0f766e' } }
                      : { borderColor: '#0d9488', color: '#0d9488', '&:hover': { bgcolor: 'rgba(13,148,136,0.06)', borderColor: '#0d9488' } }
                    ),
                  }}
                >
                  <BadgeRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {staffDiscountEnabled && onToggleStaffDiscount && (
              <Tooltip title={staffDiscountApplied ? 'Staff Discount ✓' : 'Staff Discount'} arrow>
                <IconButton
                  onClick={onToggleStaffDiscount}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(staffDiscountApplied
                      ? { bgcolor: '#6366f1', color: '#fff', borderColor: '#6366f1', '&:hover': { bgcolor: '#4f46e5', borderColor: '#4f46e5' } }
                      : { borderColor: '#6366f1', color: '#6366f1', '&:hover': { bgcolor: 'rgba(99,102,241,0.06)', borderColor: '#6366f1' } }
                    ),
                  }}
                >
                  <DiscountRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        )}

        {!showTableSection && showPaymentSection && !waiterView && (
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }} alignItems="flex-start">
            {isRoomService && onRoomServicePaxChange && (
              <TextField
                type="number"
                label="Pax"
                value={roomServicePaxStr !== null ? roomServicePaxStr : roomServicePax}
                onChange={(e) => {
                  const raw = e.target.value;
                  setRoomServicePaxStr(raw);
                  const parsed = parseInt(raw, 10);
                  if (!isNaN(parsed) && parsed >= 1) onRoomServicePaxChange(parsed);
                }}
                size="small"
                sx={{ width: 110 }}
                inputProps={{ min: 1, max: 99 }}
                InputProps={{ startAdornment: <GroupsRoundedIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 18 }} /> }}
              />
            )}
            {isRoomService && (
              // Dine/Bar (2026-08-10, auto-classified since 2026-09-21 — agent.md, client
              // request) — used to be a manual toggle here, but a real bug surfaced: staff added
              // a bar-categorized item ("Tuborg") without separately clicking it to "Bar" first,
              // so the order still saved as "Dine" and showed under Restaurant (Food) in Guest
              // Account. Now purely a read-only indicator — RestaurantTablesPOSModule.jsx derives
              // and persists this live from whatever's actually on the order (any bar-categorized
              // item present ⇒ "Bar"), so there's nothing left here to forget to click.
              <Chip
                size="small"
                label={roomServiceBillMode === 'bar' ? 'Bar' : 'Dine'}
                sx={{
                  fontWeight: 700, fontSize: 12, height: 32, borderRadius: '8px',
                  bgcolor: roomServiceBillMode === 'bar' ? 'rgba(124,58,237,0.1)' : 'rgba(148,163,184,0.12)',
                  color: roomServiceBillMode === 'bar' ? '#7C3AED' : 'text.secondary',
                }}
              />
            )}
            <Tooltip title={hasGuestDetails ? 'Edit Details' : 'Guest Details'} arrow>
              <IconButton
                onClick={openGuestDetails}
                size="small"
                sx={{
                  position: 'relative', width: 36, height: 36, borderRadius: 2.5,
                  border: '1.5px solid', borderColor: hasGuestDetails ? '#6366f1' : 'rgba(148,163,184,0.35)',
                  color: hasGuestDetails ? '#6366f1' : 'text.secondary',
                  bgcolor: hasGuestDetails ? 'rgba(99,102,241,0.06)' : 'transparent',
                  '&:hover': { borderColor: '#6366f1', bgcolor: 'rgba(99,102,241,0.08)', color: '#6366f1' }
                }}
              >
                <PersonRoundedIcon sx={{ fontSize: 18 }} />
                {hasGuestDetails && (
                  <Box sx={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', bgcolor: '#22c55e' }} />
                )}
              </IconButton>
            </Tooltip>
            {ncEnabled && onTagNc && !isWaiterRole && (
              <Tooltip title={ncTag ? `NC Tagged ✓ — ${ncTag.reason || 'Non-Chargeable'}` : 'NC — Non-Chargeable'} arrow>
                <IconButton
                  onClick={() => { if (ncTag) { onClearNcTag?.(); return; } setNcReason(''); setNcDialogOpen(true); }}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(ncTag
                      ? { bgcolor: '#f59e0b', color: '#fff', borderColor: '#f59e0b', '&:hover': { bgcolor: '#d97706', borderColor: '#d97706' } }
                      : { borderColor: '#f59e0b', color: '#d97706', '&:hover': { bgcolor: 'rgba(245,158,11,0.08)', borderColor: '#f59e0b' } }
                    ),
                  }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: -0.5 }}>NC</Typography>
                </IconButton>
              </Tooltip>
            )}
            {hasHotelModule && onPostToRoom && (
              <Tooltip title={postedRoom && postedRoom.chargeToRoom !== false ? 'Change Room' : 'Post to Room'} arrow>
                <IconButton
                  onClick={() => handleOpenPostToRoom('post-to-room')}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(postedRoom && postedRoom.chargeToRoom !== false
                      ? { bgcolor: '#1565c0', color: '#fff', borderColor: '#1565c0', '&:hover': { bgcolor: '#0d47a1', borderColor: '#0d47a1' } }
                      : { borderColor: '#1565c0', color: '#1565c0', '&:hover': { bgcolor: 'rgba(21,101,192,0.06)', borderColor: '#1565c0' } }
                    ),
                  }}
                >
                  <HotelRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {hasHotelModule && onPostToRoom && (
              <Tooltip title={postedRoom && postedRoom.chargeToRoom === false ? 'In-House Guest ✓' : 'In-House Guest'} arrow>
                <IconButton
                  onClick={() => handleOpenPostToRoom('in-house-guest')}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(postedRoom && postedRoom.chargeToRoom === false
                      ? { bgcolor: '#0d9488', color: '#fff', borderColor: '#0d9488', '&:hover': { bgcolor: '#0f766e', borderColor: '#0f766e' } }
                      : { borderColor: '#0d9488', color: '#0d9488', '&:hover': { bgcolor: 'rgba(13,148,136,0.06)', borderColor: '#0d9488' } }
                    ),
                  }}
                >
                  <BadgeRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
            {staffDiscountEnabled && onToggleStaffDiscount && (
              <Tooltip title={staffDiscountApplied ? 'Staff Discount ✓' : 'Staff Discount'} arrow>
                <IconButton
                  onClick={onToggleStaffDiscount}
                  size="small"
                  sx={{
                    width: 36, height: 36, borderRadius: 2.5, border: '1.5px solid',
                    ...(staffDiscountApplied
                      ? { bgcolor: '#6366f1', color: '#fff', borderColor: '#6366f1', '&:hover': { bgcolor: '#4f46e5', borderColor: '#4f46e5' } }
                      : { borderColor: '#6366f1', color: '#6366f1', '&:hover': { bgcolor: 'rgba(99,102,241,0.06)', borderColor: '#6366f1' } }
                    ),
                  }}
                >
                  <DiscountRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        )}
      </Stack>

      <Divider />
        </>
      )}

      {/* ── Room-tagged indicator — shown when order is pre-tagged to a hotel room ── */}
      {postedRoom && (
        <Stack spacing={0}>
          <Box sx={{
            px: 1.75, py: 1,
            borderRadius: postedRoom.specialInstructions ? '8px 8px 0 0' : 2,
            bgcolor: postedRoom.chargeToRoom === false ? 'rgba(13,148,136,0.07)' : 'rgba(21,101,192,0.07)',
            border: `1px solid ${postedRoom.chargeToRoom === false ? 'rgba(13,148,136,0.25)' : 'rgba(21,101,192,0.22)'}`,
            borderBottom: postedRoom.specialInstructions ? 'none' : undefined,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <Stack direction="row" spacing={1} alignItems="center">
              {postedRoom.chargeToRoom === false
                ? <BadgeRoundedIcon sx={{ fontSize: 16, color: '#0d9488', flexShrink: 0 }} />
                : <HotelRoundedIcon sx={{ fontSize: 16, color: '#1565c0', flexShrink: 0 }} />}
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: postedRoom.chargeToRoom === false ? '#0d9488' : '#1565c0' }}>
                Room {postedRoom.room?.roomNumber} · {postedRoom.guestName}
                {postedRoom.chargeToRoom === false ? ' — paying now' : ''}
              </Typography>
            </Stack>
            {onClearRoomTag && (
              <IconButton size="small" onClick={onClearRoomTag}
                sx={{ color: postedRoom.chargeToRoom === false ? '#0d9488' : '#1565c0', p: 0.4, '&:hover': { bgcolor: postedRoom.chargeToRoom === false ? 'rgba(13,148,136,0.12)' : 'rgba(21,101,192,0.12)' } }}>
                <CloseRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            )}
          </Box>
          {postedRoom.specialInstructions && (
            <Box sx={{
              px: 1.75, py: 0.9,
              borderRadius: '0 0 8px 8px',
              bgcolor: 'rgba(245,158,11,0.09)',
              border: '1px solid rgba(245,158,11,0.35)',
            }}>
              <Typography sx={{ fontSize: 10, fontWeight: 800, color: '#d97706', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.25 }}>
                Special Instruction
              </Typography>
              <Typography sx={{ fontSize: 12, color: '#92400e', fontWeight: 500, lineHeight: 1.5 }}>
                {postedRoom.specialInstructions}
              </Typography>
            </Box>
          )}
        </Stack>
      )}

      {/* -- Menu Items -- */}
      <Stack spacing={1} sx={{ flex: '1 1 0px', minHeight: 0, overflow: 'hidden' }}>
        {/* Compact header row */}
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 0.25, flexWrap: 'wrap', gap: 1, flexShrink: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="h4">Order Items</Typography>
            {orderItems.length > 0 && (
              <Box sx={{ px: 1, py: 0.25, borderRadius: 999, bgcolor: 'rgba(255,107,53,0.1)', border: '1px solid rgba(255,107,53,0.22)' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#FF6B35' }}>
                  {orderItems.length}
                </Typography>
              </Box>
            )}
          </Stack>
        </Stack>

        {/* Collapsible menu item picker */}
        {!hideTableSection && (
          <Collapse in={searchOpen} timeout={220} unmountOnExit sx={{ flexShrink: 0 }}>
            <Box
              sx={{
                borderRadius: 3,
                border: '1px solid rgba(255,107,53,0.22)',
                bgcolor: 'rgba(255,107,53,0.03)',
                overflow: 'hidden',
                mb: 0.5
              }}
            >
              {/* Search filter */}
              <Box sx={{ p: 1.25, borderBottom: '1px solid rgba(148,163,184,0.14)' }}>
                <TextField
                  size="small"
                  fullWidth
                  placeholder="Search menu..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  sx={{ bgcolor: '#fff', borderRadius: 2 }}
                  InputProps={{
                    startAdornment: <AddRoundedIcon sx={{ mr: 1, fontSize: 18, color: 'text.secondary' }} />
                  }}
                />
              </Box>
              {/* Scrollable item list */}
              <Box sx={{ maxHeight: 220, overflowY: 'auto' }}>
                {((quickAddItems ?? menuItemsCatalog).filter((i) => activeMenuCategory === 'All' || i.category === activeMenuCategory))
                  .filter((i) => {
                    const term = menuSearch.toLowerCase();
                    // Item Code is an exact-lookup code, not a fuzzy keyword — see useRestaurantFloor.js.
                    return i.name.toLowerCase().includes(term) || (!!term && (i.itemCode || '').toLowerCase() === term);
                  })
                  .map((item) => (
                    <Stack
                      key={item.id}
                      direction="row"
                      alignItems="center"
                      onClick={() => {
                        onAddItem(item.id);
                        setMenuSearch('');
                      }}
                      sx={{
                        px: 1.5,
                        py: 1,
                        cursor: 'pointer',
                        gap: 1.25,
                        borderBottom: '1px solid rgba(148,163,184,0.1)',
                        transition: 'background 0.15s',
                        '&:hover': { bgcolor: 'rgba(255,107,53,0.07)' },
                        '&:last-child': { borderBottom: 'none' }
                      }}
                    >
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {item.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Ready in {item.prepTime}
                        </Typography>
                      </Box>
                      <Typography variant="subtitle2" sx={{ color: '#FF6B35', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {formatCurrency(item.price)}
                      </Typography>
                      <Box
                        sx={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          bgcolor: 'rgba(255,107,53,0.12)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}
                      >
                        <AddRoundedIcon sx={{ fontSize: 14, color: '#FF6B35' }} />
                      </Box>
                    </Stack>
                  ))}
              </Box>
            </Box>
          </Collapse>
        )}

        {/* Items list - scrollable inside OrderPanel */}
        <Box
          sx={{
            flex: '1 1 0px',
            overflowY: 'auto',
            minHeight: 0,
            pr: 0.5,
            '&::-webkit-scrollbar': { width: 5 },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(148,163,184,0.35)', borderRadius: 4 }
          }}
        >
          {orderItems.length > 0 ? (
            <Stack spacing={0.75}>
              {orderItems.map((item) => {
                const cartKey = item.cartKey || item.itemId;
                // Single Item Cancel (2026-08-10) — a cancelled line stays visible here (struck
                // through) for in-service audit/visibility, but its quantity/note controls are
                // replaced with a read-only "Cancelled" state — it can't be un-cancelled from here.
                const isCancelled = item.status === 'cancelled';
                // A free Buy X Get Y line cannot be raised by hand: more units come from the paid line
                // or the menu, and the server decides which of them are free.
                const isFreeLine = Boolean(item.happyHourBuyGet?.free);
                // Only offered for an already-confirmed dine-in item (item._draftQuantity is unset
                // once its quantity is part of a sent KOT — same signal the delete button above
                // uses, inverted) — matches the KOT-transfer/KOT-cancel family of actions, which are
                // all dine-in/table concepts in this codebase.
                const canCancelItem = isDineInOrder && !item._draftQuantity && !isCancelled && !!onCancelItem;
                // Single Item Transfer (2026-08-10) — same "already confirmed" gate as Cancel Item,
                // plus needs somewhere to transfer TO.
                const canTransferItem = isDineInOrder && !item._draftQuantity && !isCancelled && !!onTransferItem && hasTransferTargets;
                return (
                <Box
                  key={cartKey}
                  sx={{
                    borderRadius: 2.5,
                    bgcolor: isCancelled ? 'rgba(148,163,184,0.08)' : '#F8FAFC',
                    border: '1px solid',
                    borderColor: isCancelled ? 'rgba(148,163,184,0.25)' : 'rgba(148,163,184,0.14)',
                    overflow: 'hidden'
                  }}
                >
                  {/* Main item row */}
                  <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} sx={{ alignItems: 'center', p: 1.25 }}>
                    {/* In a narrow panel the controls drop below the name rather than breaking words apart. */}
                    <Box sx={{ flex: '1 1 130px', minWidth: 0 }}>
                      <Stack direction="row" alignItems="center" spacing={0.75}>
                        {/* Veg / Non-Veg badge indicator */}
                        {(() => {
                          const catalogItem = (menuItemsCatalog || []).find((c) => c.id === item.itemId || c._id === item.itemId || c.name === item.name);
                          const dietary = item.dietaryType || catalogItem?.dietaryType;
                          const isVeg = dietary
                            ? dietary === 'veg'
                            : (item.isVeg != null ? item.isVeg : (catalogItem?.isVeg != null ? catalogItem.isVeg : (item.type === 'veg' || catalogItem?.type === 'veg' || String(item.foodType || catalogItem?.foodType || '').toLowerCase() === 'veg')));
                          return (
                            <Box
                              sx={{
                                width: 13,
                                height: 13,
                                borderRadius: '3px',
                                bgcolor: '#FFFFFF',
                                border: `1.2px solid ${isVeg ? '#16A34A' : '#DC2626'}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              <Box
                                sx={{
                                  width: 5,
                                  height: 5,
                                  borderRadius: '50%',
                                  bgcolor: isVeg ? '#16A34A' : '#DC2626'
                                }}
                              />
                            </Box>
                          );
                        })()}

                        {/* The name has its own row and may take two lines; the chips sit below it. */}
                        <Typography variant="subtitle1" title={item.name}
                          sx={{
                            minWidth: 0,
                            lineHeight: 1.3,
                            wordBreak: 'break-word',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            ...(isCancelled && { textDecoration: 'line-through', color: 'text.disabled' })
                          }}>
                          {item.name}
                        </Typography>
                      </Stack>
                      {(isCancelled || item.selectedUom || item.rateLabel || isHappyHourLine(item) || item.isOpenItem) && (
                      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ my: 0.4 }}>
                        {isCancelled && (
                          <Tooltip title={item.cancelReason ? `Reason: ${item.cancelReason}` : ''} arrow>
                            <Chip
                              label="Cancelled"
                              size="small"
                              sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(220,38,38,0.1)', color: '#DC2626', '& .MuiChip-label': { px: 0.75 } }}
                            />
                          </Tooltip>
                        )}
                        {item.selectedUom && (
                          <Chip
                            label={`${item.quantity} ${item.selectedUom}`}
                            size="small"
                            sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(99,102,241,0.1)', color: '#6366f1', '& .MuiChip-label': { px: 0.75 } }}
                          />
                        )}
                        {item.rateLabel && (
                          <Chip
                            label={item.rateLabel}
                            size="small"
                            sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(8,145,178,0.1)', color: '#0891B2', '& .MuiChip-label': { px: 0.75 } }}
                          />
                        )}
                        {isHappyHourLine(item) && (
                          <Chip
                            label="Happy Hour"
                            title={happyHourNote(item)}
                            size="small"
                            sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(109,40,217,0.1)', color: '#5B21B6', '& .MuiChip-label': { px: 0.75 } }}
                          />
                        )}
                        {item.isOpenItem && (
                          <Chip
                            label="Open Item"
                            size="small"
                            sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(249,115,22,0.1)', color: '#C2410C', '& .MuiChip-label': { px: 0.75 } }}
                          />
                        )}
                      </Stack>
                      )}
                      {itemNotes[item.itemId] ? (
                        <Typography variant="caption" sx={{ color: '#D97706', fontStyle: 'italic' }} noWrap>
                          ?? {itemNotes[item.itemId]}
                        </Typography>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          {formatCurrency(item.price)} each{item.selectedUom ? ` / ${item.selectedUom}` : ''}
                        </Typography>
                      )}
                    </Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', ml: 'auto' }}>
                    {!isCancelled && (
                      <Tooltip title={openNoteId === item.itemId ? 'Close note' : 'Add note for kitchen'}>
                        <IconButton
                          size="small"
                          onClick={() => setOpenNoteId(openNoteId === item.itemId ? null : item.itemId)}
                          sx={{ color: itemNotes[item.itemId] ? '#D97706' : 'text.secondary', '&:hover': { color: '#D97706' } }}
                        >
                          <StickyNote2RoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                    {!isCancelled && !canTransferItem && !canCancelItem && (
                    <ButtonGroup size="small" variant="outlined">
                      <Tooltip title={item.quantity === 1 ? 'Remove item' : 'Decrease quantity'}>
                        <IconButton
                          size="small"
                          disabled={isDineInOrder && !item._draftQuantity}
                          onClick={() => {
                            if (item.quantity === 1) showSnack(`"${item.name}" removed`, 'info');
                            onQuantityChange(cartKey, -1);
                          }}
                          sx={item.quantity === 1 ? { color: '#DC2626', '&:hover': { bgcolor: 'rgba(220,38,38,0.08)' } } : {}}
                        >
                          {item.quantity === 1
                            ? <DeleteRoundedIcon fontSize="small" />
                            : <RemoveRoundedIcon fontSize="small" />
                          }
                        </IconButton>
                      </Tooltip>
                      {editingQtyKey === cartKey ? (
                        <InputBase
                          autoFocus
                          value={editingQtyVal}
                          onChange={(e) => setEditingQtyVal(e.target.value)}
                          onBlur={() => commitQtyEdit(cartKey, item.quantity)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitQtyEdit(cartKey, item.quantity);
                            if (e.key === 'Escape') { setEditingQtyKey(null); setEditingQtyVal(''); }
                          }}
                          inputProps={{ style: { textAlign: 'center', width: 40, fontSize: 13, fontWeight: 700, padding: '2px 0' } }}
                          sx={{ border: '1.5px solid', borderColor: 'primary.main', borderRadius: 1, px: 0.5, bgcolor: '#fff' }}
                        />
                      ) : (
                        <Button
                          disableRipple
                          onClick={() => { if (!isFreeLine) { setEditingQtyKey(cartKey); setEditingQtyVal(String(item.quantity)); } }}
                          title={isFreeLine ? 'Free quantity' : 'Click to edit quantity'}
                          sx={{ minWidth: 32, cursor: isFreeLine ? 'default' : 'text', fontWeight: 700 }}
                        >
                          {item.quantity}
                        </Button>
                      )}
                      {!isFreeLine && (
                        <IconButton size="small" onClick={() => onQuantityChange(cartKey, 1)}>
                          <AddRoundedIcon fontSize="small" />
                        </IconButton>
                      )}
                    </ButtonGroup>
                    )}
                    {canTransferItem && (
                      <Tooltip title="Transfer this item to another table">
                        <IconButton
                          size="small"
                          onClick={() => setTransferItemTarget(item)}
                          sx={{ color: '#8b5cf6', '&:hover': { bgcolor: 'rgba(139,92,246,0.08)' } }}
                        >
                          <SwapHorizRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    {canCancelItem && (
                      <Tooltip title="Cancel this item">
                        <IconButton
                          size="small"
                          onClick={() => setCancelItemTarget(item)}
                          sx={{ color: '#DC2626', '&:hover': { bgcolor: 'rgba(220,38,38,0.08)' } }}
                        >
                          <CancelRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Typography variant="subtitle1" sx={{ minWidth: 54, textAlign: 'right', fontWeight: 700,
                      textDecoration: isCancelled ? 'line-through' : 'none', color: isCancelled ? 'text.disabled' : undefined }}>
                      {formatCurrency(isCancelled ? item.price * item.quantity : item.lineTotal)}
                    </Typography>
                    </Stack>
                  </Stack>
                  {freeHints[cartKey] && (
                    <FreeUnitHint {...freeHints[cartKey]} name={item.name} onAdd={() => onAddFree(cartKey)} />
                  )}
                  {/* Inline note input */}
                  <Collapse in={openNoteId === item.itemId} timeout={180}>
                    <Box sx={{ px: 1.25, pb: 1.25 }}>
                      <TextField
                        size="small"
                        fullWidth
                        autoFocus
                        placeholder="e.g. Extra spicy, no onion, less oil..."
                        value={itemNotes[item.itemId] || ''}
                        onChange={(e) => setItemNotes((prev) => ({ ...prev, [item.itemId]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setOpenNoteId(null);
                        }}
                        InputProps={{
                          startAdornment: <StickyNote2RoundedIcon sx={{ mr: 1, fontSize: 16, color: '#D97706' }} />,
                          endAdornment: (
                            <Stack direction="row" spacing={0.25}>
                              <Tooltip title="Delete note">
                                <IconButton
                                  size="small"
                                  onClick={() => {
                                    setItemNotes((prev) => {
                                      const n = { ...prev };
                                      delete n[item.itemId];
                                      return n;
                                    });
                                    setOpenNoteId(null);
                                  }}
                                  sx={{ color: '#DC2626', '&:hover': { bgcolor: 'rgba(220,38,38,0.1)' } }}
                                >
                                  <DeleteRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Save note">
                                <IconButton
                                  size="small"
                                  onClick={() => setOpenNoteId(null)}
                                  sx={{ color: '#16A34A', '&:hover': { bgcolor: 'rgba(22,163,74,0.1)' } }}
                                >
                                  <CheckRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          )
                        }}
                        sx={{
                          bgcolor: '#fff',
                          '& .MuiOutlinedInput-root': { borderRadius: 2, '&.Mui-focused fieldset': { borderColor: '#D97706' } }
                        }}
                      />
                    </Box>
                  </Collapse>
                </Box>
              );
              })}
            </Stack>
          ) : (
            <Box sx={{
              p: 2.5,
              borderRadius: 3,
              bgcolor: '#F8FAFC',
              textAlign: 'center',
              border: '1px dashed rgba(148,163,184,0.28)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 140,
              flexGrow: 1,
              py: { xs: 4, md: 6 }
            }}>
              <Typography variant="body2" color="text.secondary">
                {hideTableSection
                  ? <>No items added yet — tap any item on the menu to add.</>
                  : <>No items yet — tap <strong>Add Item</strong> below.</>}
              </Typography>
            </Box>
          )}
        </Box>

        {/* -- Prominent Add Item / Open Item Buttons -- */}
        {!hideTableSection && (
          <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
            <Button
              fullWidth
              variant="outlined"
              size="medium"
              startIcon={<AddRoundedIcon />}
              disabled={!canManageOrder || (isDineInOrder && !selectedTable?.id)}
              onClick={() => setSearchOpen((prev) => !prev)}
              sx={{
                borderRadius: 2.5,
                borderStyle: 'dashed',
                borderWidth: '2px',
                borderColor: searchOpen ? '#FF6B35' : 'rgba(255,107,53,0.45)',
                color: searchOpen ? '#FF6B35' : 'rgba(255,107,53,0.8)',
                fontWeight: 700,
                fontSize: 13,
                py: 1,
                bgcolor: searchOpen ? 'rgba(255,107,53,0.06)' : 'transparent',
                transition: 'all 0.2s ease',
                '&:hover': {
                  borderColor: '#FF6B35',
                  bgcolor: 'rgba(255,107,53,0.06)',
                  color: '#FF6B35',
                  borderStyle: 'dashed'
                }
              }}
            >
              {searchOpen ? 'Close Search' : 'Add Item'}
            </Button>
            {onOpenItemClick && (
              <Button
                fullWidth
                variant="outlined"
                size="medium"
                startIcon={<EditNoteRoundedIcon />}
                disabled={!canManageOrder || (isDineInOrder && !selectedTable?.id)}
                onClick={onOpenItemClick}
                sx={{
                  borderRadius: 2.5,
                  borderStyle: 'dashed',
                  borderWidth: '2px',
                  borderColor: 'rgba(249,115,22,0.45)',
                  color: '#C2410C',
                  fontWeight: 700,
                  fontSize: 13,
                  py: 1,
                  '&:hover': {
                    borderColor: '#F97316',
                    bgcolor: 'rgba(249,115,22,0.06)',
                    color: '#C2410C',
                    borderStyle: 'dashed'
                  }
                }}
              >
                Open Item
              </Button>
            )}
          </Stack>
        )}

        {copyKotEnabled && (existingOrders.filter((o) => (o.items || []).length > 0).length > 0 || cancelledOrders.length > 0) && (
          <Button
            fullWidth
            variant="outlined"
            size="medium"
            startIcon={<ContentCopyRoundedIcon />}
            onClick={() => { setCopyKotSelected(null); setCopyKotOpen(true); }}
            sx={{
              borderRadius: 2.5,
              borderStyle: 'dashed',
              borderWidth: '2px',
              borderColor: 'rgba(13,148,136,0.45)',
              color: 'rgba(13,148,136,0.85)',
              fontWeight: 700,
              fontSize: 13,
              py: 1,
              transition: 'all 0.2s ease',
              '&:hover': { borderColor: '#0d9488', bgcolor: 'rgba(13,148,136,0.06)', color: '#0d9488', borderStyle: 'dashed' }
            }}
          >
            Copy {ticketWord}
          </Button>
        )}

      </Stack>

      {showBillingSummary && orderItems.length > 0 && (
        <Box sx={{ flexShrink: 0 }}>
          <Divider />

          {/* -- Billing Summary -- */}
          <Stack spacing={1.5} sx={{ mt: 1.5 }}>
            <Typography variant="h4">Billing Summary</Typography>

            <Box sx={{ p: 2, borderRadius: 3, bgcolor: '#F8FAFC', border: '1px solid rgba(148,163,184,0.14)' }}>
              <Stack spacing={1}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Subtotal
                  </Typography>
                  <Typography variant="body2">{formatCurrency(subtotal)}</Typography>
                </Stack>
                {gstAmount > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      {taxLabel}
                    </Typography>
                    <Typography variant="body2">{formatCurrency(gstAmount)}</Typography>
                  </Stack>
                )}
                {appliedDiscount && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Typography variant="body2" sx={{ color: '#16A34A' }}>
                        Discount
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ bgcolor: 'rgba(22,163,74,0.1)', color: '#16A34A', px: 0.75, py: 0.15, borderRadius: 1, fontWeight: 700 }}
                      >
                        {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}%` : `₹${appliedDiscount.value}`}
                      </Typography>
                      <Tooltip title="Remove discount">
                        <IconButton size="small" onClick={handleRemoveDiscount} sx={{ p: 0.25, color: '#DC2626' }}>
                          <DeleteRoundedIcon sx={{ fontSize: 13 }} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                    <Typography variant="body2" sx={{ color: '#16A34A', fontWeight: 600 }}>
                      - {formatCurrency(discountAmount)}
                    </Typography>
                  </Stack>
                )}
                {isHeld && (
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={0.75}
                    sx={{ bgcolor: 'rgba(217,119,6,0.08)', borderRadius: 1.5, px: 1, py: 0.5 }}
                  >
                    <PauseCircleRoundedIcon sx={{ fontSize: 15, color: '#D97706' }} />
                    <Typography variant="caption" sx={{ color: '#D97706', fontWeight: 700 }}>
                      Order is ON HOLD
                    </Typography>
                  </Stack>
                )}
                <Divider sx={{ my: 0.5 }} />
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle1" fontWeight={700}>
                    Grand Total
                  </Typography>
                  <Stack direction="row" spacing={0.4} alignItems="baseline">
                    <CurrencyRupeeRoundedIcon sx={{ color: '#FF6B35', fontSize: 17 }} />
                    <Typography variant="h3" sx={{ color: '#FF6B35', fontWeight: 800 }}>
                      {formatCurrency(grandTotal)}
                    </Typography>
                  </Stack>
                </Stack>
              </Stack>
            </Box>
          </Stack>
        </Box>
      )}

      {/* -- TABLE route buttons -- */}
      {!isPosRoute || isWaiterPos ? (
        <Grid container spacing={1} sx={{ flexShrink: 0 }}>
          {isCashierTableView ? (
            <>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Tooltip
                  title={
                    appliedDiscount
                      ? `Discount applied: ${appliedDiscount.type === 'percent' ? `${appliedDiscount.value}%` : formatCurrency(appliedDiscount.value)}`
                      : 'Apply a discount to this order'
                  }
                >
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<DiscountRoundedIcon />}
                    onClick={() => setDiscountOpen(true)}
                    sx={{
                      borderRadius: 2.5,
                      fontWeight: 600,
                      ...(appliedDiscount && { borderColor: '#16A34A', color: '#16A34A', bgcolor: 'rgba(22,163,74,0.06)' })
                    }}
                  >
                    Disc
                  </Button>
                </Tooltip>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Tooltip title={canBillSettle ? 'Split the bill by people or per item' : 'You do not have permission to generate/settle bills'}>
                  <span>
                    <Button
                      fullWidth
                      variant="outlined"
                      color="secondary"
                      startIcon={<CallSplitRoundedIcon />}
                      onClick={onOpenSplit}
                      disabled={!canBillSettle}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      Split
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Tooltip title="Preview the bill before payment">
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<ReceiptLongRoundedIcon />}
                    onClick={onOpenBill}
                    sx={{ borderRadius: 2.5, fontWeight: 600 }}
                  >
                    Bill
                  </Button>
                </Tooltip>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Tooltip title={canBillSettle ? '' : 'You do not have permission to generate/settle bills'}>
                  <span>
                    <Button
                      fullWidth
                      variant="contained"
                      startIcon={<PaymentRoundedIcon />}
                      onClick={onGenerateBill}
                      disabled={!canBillSettle}
                      sx={{
                        borderRadius: 2.5,
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                        boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                        '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                      }}
                    >
                      {isDineInOrder && selectedTable?.billPrinted ? 'Settle Bill' : 'Process Payment'}
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
            </>
          ) : isDineInOrder ? (
            /* Dine-in TABLE mode: Confirmation → KOT Print → Open POS */
            <>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<CheckCircleOutlineRoundedIcon />}
                  onClick={requestKotConfirm}
                  disabled={orderItems.length === 0}
                  sx={{
                    borderRadius: 2.5,
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                    boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                    '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                  }}
                >
                  Confirmation
                </Button>
              </Grid>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Tooltip title="Print Kitchen Order Ticket (KOT)">
                  <span>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PrintRoundedIcon />}
                      disabled={!isKOTEnabled}
                      onClick={() => onPrintKot(itemNotes)}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      {ticketPrintLabel}
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
              {!isWaiterPos && showOpenPosAction && (
                <Grid size={{ xs: 12, sm: 12 }}>
                  <Tooltip title={openPosTooltip}>
                    <Button
                      fullWidth
                      variant="outlined"
                      color="warning"
                      startIcon={<OpenInNewRoundedIcon />}
                      onClick={onOpenPos}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      {openPosLabel}
                    </Button>
                  </Tooltip>
                </Grid>
              )}
            </>
          ) : canTransferKot ? (
            /* Take-away / delivery TABLE mode — after KOT: KOT Re-print + Process Payment */
            <>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Tooltip title="Re-print Kitchen Order Ticket">
                  <span>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PrintRoundedIcon />}
                      onClick={() => onPrintKot(itemNotes)}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      {ticketPrintLabel}
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Tooltip title={canBillSettle ? '' : 'You do not have permission to generate/settle bills'}>
                  <span>
                    <Button
                      fullWidth
                      variant="contained"
                      startIcon={<PaymentRoundedIcon />}
                      onClick={onGenerateBill}
                      disabled={!canBillSettle}
                      sx={{
                        borderRadius: 2.5,
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                        boxShadow: '0 8px 24px rgba(22,163,74,0.28)',
                        '&:hover': { background: 'linear-gradient(135deg, #15803D 0%, #166534 100%)' }
                      }}
                    >
                      Process Payment
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
            </>
          ) : (
            /* Take-away / delivery TABLE mode — before KOT: Confirmation + KOT Print (same as dine-in) */
            <>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Button
                  fullWidth
                  variant="contained"
                  startIcon={<CheckCircleOutlineRoundedIcon />}
                  onClick={requestKotConfirm}
                  disabled={orderItems.length === 0}
                  sx={{
                    borderRadius: 2.5,
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                    boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                    '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                  }}
                >
                  Confirmation
                </Button>
              </Grid>
              <Grid size={{ xs: 6, sm: 6 }}>
                <Tooltip title="Print Kitchen Order Ticket (KOT)">
                  <span>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PrintRoundedIcon />}
                      disabled={!isKOTEnabled}
                      onClick={() => onPrintKot(itemNotes)}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      {ticketPrintLabel}
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
            </>
          )}
        </Grid>
      ) : showPaymentSection ? (
        <Stack spacing={1.5} sx={{ flexShrink: 0 }}>
          <Grid container spacing={1} sx={{ flexShrink: 0 }}>
            {isDineInOrder ? (
              /* Dine-in: Confirmation → KOT Print (two-step) */
              <>
                <Grid size={{ xs: 6, sm: 6 }}>
                  <Button
                    fullWidth
                    variant="contained"
                    startIcon={<CheckCircleOutlineRoundedIcon />}
                    onClick={requestKotConfirm}
                    disabled={orderItems.length === 0}
                    sx={{
                      borderRadius: 2.5,
                      fontWeight: 700,
                      background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                      boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                      '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                    }}
                  >
                    Confirmation
                  </Button>
                </Grid>
                <Grid size={{ xs: 6, sm: 6 }}>
                  <Tooltip title="Print Kitchen Order Ticket (KOT)">
                    <span>
                      <Button
                        fullWidth
                        variant="outlined"
                        startIcon={<PrintRoundedIcon />}
                        disabled={!isKOTEnabled}
                        onClick={() => onPrintKot(itemNotes)}
                        sx={{ borderRadius: 2.5, fontWeight: 600 }}
                      >
                        {ticketPrintLabel}
                      </Button>
                    </span>
                  </Tooltip>
                </Grid>
              </>
            ) : canTransferKot ? (
              /* Take-away/delivery after KOT printed: KOT Re-print + Process Payment —
                 Bar Shop (2026-11-19, agent.md) never printed a KOT, so it only gets
                 Process Payment, full width. */
              <>
                {!isBarShop && (
                  <Grid size={{ xs: 6, sm: 6 }}>
                    <Tooltip title="Re-print Kitchen Order Ticket">
                      <span>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<PrintRoundedIcon />}
                          onClick={() => onPrintKot(itemNotes)}
                          sx={{ borderRadius: 2.5, fontWeight: 600 }}
                        >
                          {ticketPrintLabel}
                        </Button>
                      </span>
                    </Tooltip>
                  </Grid>
                )}
                <Grid size={isBarShop ? { xs: 12, sm: 12 } : { xs: 6, sm: 6 }}>
                  <Tooltip title={canBillSettle ? '' : 'You do not have permission to generate/settle bills'}>
                    <span>
                      <Button
                        fullWidth
                        variant="contained"
                        startIcon={<PaymentRoundedIcon />}
                        onClick={onGenerateBill}
                        disabled={!canBillSettle}
                        sx={{
                          borderRadius: 2.5,
                          fontWeight: 700,
                          background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                          boxShadow: '0 8px 24px rgba(22,163,74,0.28)',
                          '&:hover': { background: 'linear-gradient(135deg, #15803D 0%, #166534 100%)' }
                        }}
                      >
                        Process Payment
                      </Button>
                    </span>
                  </Tooltip>
                </Grid>
              </>
            ) : (
              /* Take-away/delivery before KOT: Confirmation + KOT Print (same as dine-in) —
                 Bar Shop (2026-11-19, agent.md) has no KOT to print, so it gets a single
                 full-width Confirmation button instead of the two-button split. */
              <>
                <Grid size={isBarShop ? { xs: 12, sm: 12 } : { xs: 6, sm: 6 }}>
                  <Button
                    fullWidth
                    variant="contained"
                    startIcon={<CheckCircleOutlineRoundedIcon />}
                    onClick={requestKotConfirm}
                    disabled={orderItems.length === 0}
                    sx={{
                      borderRadius: 2.5,
                      fontWeight: 700,
                      background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                      boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                      '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                    }}
                  >
                    Confirmation
                  </Button>
                </Grid>
                {!isBarShop && (
                  <Grid size={{ xs: 6, sm: 6 }}>
                    <Tooltip title="Print Kitchen Order Ticket (KOT)">
                      <span>
                        <Button
                          fullWidth
                          variant="outlined"
                          startIcon={<PrintRoundedIcon />}
                          disabled={!isKOTEnabled}
                          onClick={() => onPrintKot(itemNotes)}
                          sx={{ borderRadius: 2.5, fontWeight: 600 }}
                        >
                          {ticketPrintLabel}
                        </Button>
                      </span>
                    </Tooltip>
                  </Grid>
                )}
              </>
            )}
          </Grid>
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Grid container spacing={1}>
            <Grid size={isBarShop ? { xs: 12, sm: 12 } : { xs: 6, sm: 6 }}>
              <Button
                fullWidth
                variant="contained"
                startIcon={<CheckCircleOutlineRoundedIcon />}
                onClick={requestKotConfirm}
                disabled={orderItems.length === 0}
                sx={{
                  borderRadius: 2.5,
                  fontWeight: 700,
                  background: 'linear-gradient(135deg, #FF6B35 0%, #f7931e 100%)',
                  boxShadow: '0 8px 24px rgba(255,107,53,0.28)',
                  '&:hover': { background: 'linear-gradient(135deg, #e85c28 0%, #e8820f 100%)' }
                }}
              >
                Confirmation
              </Button>
            </Grid>
            {/* Bar Shop (2026-11-19, agent.md) has no KOT to print — Confirmation alone takes the
                order straight to Process Payment (see "Okay, Send KOT" dialog handler above). */}
            {!isBarShop && (
              <Grid size={{ xs: 6, sm: 6 }}>
                <Tooltip title="Print Kitchen Order Ticket (KOT)">
                  <span>
                    <Button
                      fullWidth
                      variant="outlined"
                      startIcon={<PrintRoundedIcon />}
                      disabled={!isKOTEnabled}
                      onClick={() => onPrintKot(itemNotes)}
                      sx={{ borderRadius: 2.5, fontWeight: 600 }}
                    >
                      {ticketPrintLabel}
                    </Button>
                  </span>
                </Tooltip>
              </Grid>
            )}
          </Grid>
        </Stack>
      )}


      {/* ── NC Reason Dialog ── */}
      <FreezeWhenClosed open={ncDialogOpen}>
        <Dialog open={ncDialogOpen} onClose={() => setNcDialogOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
          <DialogTitle component="div" sx={{ pb: 1 }}>
            <Typography variant="h4" component="div">Mark as Non-Chargeable</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Continue the order as normal — print KOT, then complete billing. A price-less bill
              (no amount shown) will be generated and recorded in the NC Report.
            </Typography>
          </DialogTitle>
          <DialogContent>
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>
              Reason <Typography component="span" variant="caption" sx={{ color: '#94a3b8', textTransform: 'none', fontWeight: 500 }}>(optional)</Typography>
            </Typography>
            <TextField
              fullWidth multiline minRows={2} autoFocus
              placeholder="e.g. Staff meal, Complimentary, Spoilage…"
              value={ncReason} onChange={(e) => setNcReason(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
            />
          </DialogContent>
          <DialogActions sx={{ px: 2.5, pb: 2.5 }}>
            <Button color="secondary" onClick={() => setNcDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button
              variant="contained"
              color="warning"
              onClick={() => { onTagNc(ncReason); setNcDialogOpen(false); }}
              sx={{ borderRadius: 2, px: 3 }}
            >
              Confirm NC
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* ── Copy KOT Dialog ── */}
      <FreezeWhenClosed open={copyKotOpen}>
        <Dialog
          open={copyKotOpen}
          onClose={() => setCopyKotOpen(false)}
          fullWidth
          maxWidth="sm"
          scroll="paper"
          PaperProps={{ sx: { borderRadius: 3 } }}
        >
          <Box
            sx={{
              px: 3, py: 2.5,
              background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 100%)',
              position: 'relative',
              borderRadius: '12px 12px 0 0'
            }}
          >
            <IconButton
              onClick={() => setCopyKotOpen(false)}
              size="small"
              sx={{ position: 'absolute', top: 10, right: 10, color: 'rgba(255,255,255,0.6)', '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.12)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 40, height: 40, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ContentCopyRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
              </Box>
              <Box>
                <Typography variant="overline" sx={{ display: 'block', color: 'rgba(255,255,255,0.6)', fontSize: 10, letterSpacing: 1.5, lineHeight: 1.2 }}>
                  SELECT TO COPY
                </Typography>
                <Typography variant="h4" sx={{ fontWeight: 800, color: '#fff' }}>Copy {ticketWord}</Typography>
              </Box>
            </Stack>
          </Box>

          <Box sx={{ px: 3, py: 1.25, bgcolor: '#f0fdfa', borderBottom: '1px solid rgba(13,148,136,0.15)' }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#0f766e', letterSpacing: 0.3 }}>
              Select {botEnabled ? 'an order' : 'a KOT'} to copy its items into the new order
            </Typography>
          </Box>

          <DialogContent sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.25, '& > *': { flexShrink: 0 } }}>

            {/* ── Active KOTs ── */}
            {existingOrders.filter((o) => (o.items || []).length > 0).length > 0 && (
              <>
                <Typography variant="caption" sx={{ fontWeight: 800, color: '#0f766e', letterSpacing: 0.8, px: 0.5 }}>
                  ACTIVE KOTs
                </Typography>
                {existingOrders.filter((o) => (o.items || []).length > 0).map((order) => {
                  const orderId = order.id || order._id;
                  const isSelected = (copyKotSelected?.id || copyKotSelected?._id) === orderId;
                  const orderDate = new Date(order.startedAt || order.createdAt || Date.now());
                  const total = (order.items || []).reduce((s, item) => {
                    const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                    return s + (resolveItemUnitPrice(item, cat)) * (item.quantity || 1);
                  }, 0);
                  return (
                    <Box
                      key={orderId}
                      onClick={() => setCopyKotSelected(isSelected ? null : order)}
                      sx={{
                        borderRadius: 2.5, border: '2px solid',
                        borderColor: isSelected ? '#0d9488' : 'rgba(148,163,184,0.2)',
                        bgcolor: isSelected ? 'rgba(13,148,136,0.05)' : '#fafafa',
                        cursor: 'pointer', overflow: 'hidden', transition: 'all 0.15s ease',
                        '&:hover': { borderColor: '#0d9488', bgcolor: 'rgba(13,148,136,0.04)' }
                      }}
                    >
                      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.75, py: 1, bgcolor: isSelected ? 'rgba(13,148,136,0.1)' : 'rgba(148,163,184,0.07)', borderBottom: '1px solid', borderBottomColor: isSelected ? 'rgba(13,148,136,0.2)' : 'rgba(148,163,184,0.15)' }}>
                        <Typography variant="body2" fontWeight={800} sx={{ flex: 1, color: isSelected ? '#0f766e' : '#1e293b' }}>
                          {order.orderNo || `KOT/${String(orderId).slice(-4).toUpperCase()}`}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {orderDate.toLocaleDateString('en-GB').replace(/\//g, '-')}
                        </Typography>
                        <Typography variant="body2" fontWeight={700} sx={{ color: '#0d9488', ml: 0.5 }}>
                          {formatCurrency(total)}
                        </Typography>
                        {isSelected ? <CheckRoundedIcon sx={{ color: '#0d9488', fontSize: 17, flexShrink: 0 }} /> : <Box sx={{ width: 17, flexShrink: 0 }} />}
                      </Stack>
                      <Stack spacing={0} sx={{ px: 1.75, py: 1 }}>
                        {(order.items || []).map((item, i) => {
                          const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                          const price = resolveItemUnitPrice(item, cat);
                          return (
                            <Stack key={i} direction="row" alignItems="center" spacing={1} sx={{ py: 0.5, borderBottom: i < (order.items || []).length - 1 ? '1px dashed rgba(148,163,184,0.18)' : 'none' }}>
                              <Box sx={{ minWidth: 26, height: 26, borderRadius: 1.5, bgcolor: isSelected ? 'rgba(13,148,136,0.14)' : 'rgba(148,163,184,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <Typography variant="caption" sx={{ fontWeight: 900, fontSize: 11, color: isSelected ? '#0f766e' : '#64748b' }}>{item.quantity || 1}</Typography>
                              </Box>
                              <Typography variant="body2" fontWeight={600} sx={{ flex: 1, color: '#1e293b' }} noWrap>
                                {cat?.name || item.name || 'Item'}
                              </Typography>
                              <Typography variant="caption" sx={{ color: '#64748b', flexShrink: 0 }}>
                                {formatCurrency(price * (item.quantity || 1))}
                              </Typography>
                            </Stack>
                          );
                        })}
                      </Stack>
                    </Box>
                  );
                })}
              </>
            )}

            {/* ── Cancelled KOTs ── */}
            {cancelledOrders.length > 0 && (
              <>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.5, mt: existingOrders.length > 0 ? 0.5 : 0 }}>
                  <Typography variant="caption" sx={{ fontWeight: 800, color: '#b91c1c', letterSpacing: 0.8 }}>
                    CANCELLED KOTs
                  </Typography>
                  <Box sx={{ flex: 1, height: '1px', bgcolor: 'rgba(185,28,28,0.18)' }} />
                </Box>
                {cancelledOrders.map((order) => {
                  const orderId = order.id || order._id;
                  const isSelected = (copyKotSelected?.id || copyKotSelected?._id) === orderId;
                  const orderDate = new Date(order.startedAt || order.createdAt || Date.now());
                  const total = (order.items || []).reduce((s, item) => {
                    const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                    return s + (resolveItemUnitPrice(item, cat)) * (item.quantity || 1);
                  }, 0);
                  return (
                    <Box
                      key={orderId}
                      onClick={() => setCopyKotSelected(isSelected ? null : order)}
                      sx={{
                        borderRadius: 2.5, border: '2px solid',
                        borderColor: isSelected ? '#0d9488' : 'rgba(185,28,28,0.2)',
                        bgcolor: isSelected ? 'rgba(13,148,136,0.05)' : 'rgba(254,242,242,0.7)',
                        cursor: 'pointer', overflow: 'hidden', transition: 'all 0.15s ease',
                        '&:hover': { borderColor: isSelected ? '#0d9488' : 'rgba(185,28,28,0.4)', bgcolor: isSelected ? 'rgba(13,148,136,0.04)' : 'rgba(254,226,226,0.6)' }
                      }}
                    >
                      {/* Cancelled KOT header — compact */}
                      <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 0.75, bgcolor: isSelected ? 'rgba(13,148,136,0.1)' : 'rgba(185,28,28,0.06)', borderBottom: '1px solid', borderBottomColor: isSelected ? 'rgba(13,148,136,0.2)' : 'rgba(185,28,28,0.12)' }}>
                        <Typography variant="caption" fontWeight={800} sx={{ flex: 1, color: isSelected ? '#0f766e' : '#7f1d1d' }}>
                          {order.orderNo || `KOT/${String(orderId).slice(-4).toUpperCase()}`}
                        </Typography>
                        <Chip size="small" label="Cancelled" sx={{ height: 16, fontSize: 9, fontWeight: 800, bgcolor: 'rgba(185,28,28,0.1)', color: '#b91c1c', px: 0.25 }} />
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>
                          {orderDate.toLocaleDateString('en-GB').replace(/\//g, '-')}
                        </Typography>
                        <Typography variant="caption" fontWeight={700} sx={{ color: isSelected ? '#0d9488' : '#9f1239' }}>
                          {formatCurrency(total)}
                        </Typography>
                        {isSelected ? <CheckRoundedIcon sx={{ color: '#0d9488', fontSize: 15, flexShrink: 0 }} /> : <Box sx={{ width: 15, flexShrink: 0 }} />}
                      </Stack>

                      {/* Cancelled item list — compact height */}
                      <Stack spacing={0} sx={{ px: 1.5, py: 0.75 }}>
                        {(order.items || []).map((item, i) => {
                          const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                          return (
                            <Stack key={i} direction="row" alignItems="center" spacing={0.75} sx={{ py: 0.35, borderBottom: i < (order.items || []).length - 1 ? '1px dashed rgba(185,28,28,0.1)' : 'none' }}>
                              <Box sx={{ minWidth: 22, height: 22, borderRadius: 1.25, bgcolor: isSelected ? 'rgba(13,148,136,0.14)' : 'rgba(185,28,28,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <Typography variant="caption" sx={{ fontWeight: 900, fontSize: 10, color: isSelected ? '#0f766e' : '#b91c1c' }}>{item.quantity || 1}</Typography>
                              </Box>
                              <Typography variant="caption" fontWeight={600} sx={{ flex: 1, color: '#374151', textDecoration: 'line-through', textDecorationColor: 'rgba(185,28,28,0.35)' }} noWrap>
                                {cat?.name || item.name || 'Item'}
                              </Typography>
                            </Stack>
                          );
                        })}
                      </Stack>
                    </Box>
                  );
                })}
              </>
            )}

          </DialogContent>

          <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5, gap: 1 }}>
            <Button onClick={() => setCopyKotOpen(false)} color="secondary" sx={{ borderRadius: 2.5, fontWeight: 600 }}>
              Cancel
            </Button>
            <Button
              variant="contained"
              disabled={!copyKotSelected}
              startIcon={<ContentCopyRoundedIcon />}
              onClick={() => {
                if (copyKotSelected) {
                  onCopyKot(copyKotSelected.items || []);
                  setCopyKotOpen(false);
                  const label = copyKotSelected.orderNo || `KOT/${String(copyKotSelected.id || copyKotSelected._id).slice(-4).toUpperCase()}`;
                  showSnack(`Items copied from ${label}`, 'success');
                  setCopyKotSelected(null);
                }
              }}
              sx={{ borderRadius: 2.5, fontWeight: 700, px: 2.5, bgcolor: '#0d9488', '&:hover': { bgcolor: '#0f766e' } }}
            >
              Copy Items to New Order
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* ── Pax entry (first KOT, Pax Mandatory on KOT) — Sinclairs point 56 ── */}
      <FreezeWhenClosed open={paxEntryOpen}>
        <Dialog
          open={paxEntryOpen}
          onClose={() => setPaxEntryOpen(false)}
          fullWidth
          maxWidth="xs"
          fullScreen={downSM}
          PaperProps={{ sx: { borderRadius: downSM ? 0 : 4, overflow: 'hidden' } }}
        >
          <DialogTitle sx={{ p: 0 }}>
            <Box sx={{ background: 'linear-gradient(135deg, #DE5A3D 0%, #C8482D 100%)', px: 3, py: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                    <GroupsRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Enter Pax</Typography>
                    <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                      {selectedTable?.name ? `${selectedTable.name} — ` : ''}number of guests before the first KOT
                    </Typography>
                  </Box>
                </Stack>
                <IconButton size="small" onClick={() => setPaxEntryOpen(false)}
                  sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Box>
          </DialogTitle>
          <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
            <Stack spacing={0.75} sx={{ mt: 1 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Pax *</Typography>
              <TextField
                fullWidth
                autoFocus
                type="number"
                value={paxEntryValue}
                onChange={(e) => setPaxEntryValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirmPaxEntry(); } }}
                inputProps={{ min: 1 }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>

            {/* Sale Type (2026-11-23, unified) — the old separate "Event" on/off switch is gone;
                isEvent is only ever set automatically via the Event floor pill, never toggled here.
                Sourced from the standalone Sale Type Master (/master/sale-type), same list the
                top-of-screen banner uses — shown here too since the Pax dialog can appear first. */}
            {saleTypeMasters.length > 0 && (
            <Stack spacing={0.75} sx={{ mt: 2 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Sale Type</Typography>
              <FormControl fullWidth size="small">
                <Select
                  displayEmpty
                  value={paxEntryEventType}
                  onChange={(e) => setPaxEntryEventType(e.target.value)}
                  sx={{ bgcolor: '#fff', borderRadius: 2 }}
                >
                  <MenuItem value=""><em>Select sale type</em></MenuItem>
                  {saleTypeMasters.map((t) => (
                    <MenuItem key={t._id || t.id || t.name} value={t.name}>{t.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>
            )}
          </DialogContent>
          <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
            <Button color="secondary" onClick={() => setPaxEntryOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button variant="contained" disabled={!paxEntryValid} onClick={confirmPaxEntry}
              sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #DE5A3D 0%, #C8482D 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              Continue to {ticketWord}
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* ── KOT Confirmation Preview Dialog ── */}
      <FreezeWhenClosed open={kotConfirmOpen}>
        <Dialog
          open={kotConfirmOpen}
          onClose={() => setKotConfirmOpen(false)}
          fullWidth
          maxWidth="xs"
          PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
        >
          {/* Header */}
          <Box
            sx={{
              px: 3,
              py: 2.5,
              background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
              position: 'relative'
            }}
          >
            <IconButton
              onClick={() => setKotConfirmOpen(false)}
              size="small"
              sx={{ position: 'absolute', top: 10, right: 10, color: 'rgba(255,255,255,0.5)', '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 42, height: 42, borderRadius: 3,
                  background: 'linear-gradient(135deg, #FF6B35, #f7931e)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 8px 20px rgba(255,107,53,0.35)'
                }}
              >
                <StickyNote2RoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
              </Box>
              <Box>
                <Typography variant="overline" sx={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 10, letterSpacing: 1.5, lineHeight: 1.2 }}>
                  {isBarShop ? 'REVIEW BEFORE CONFIRMING' : 'REVIEW BEFORE SENDING'}
                </Typography>
                <Typography variant="h4" sx={{ fontWeight: 800, color: '#fff', letterSpacing: -0.3 }}>
                  {isBarShop || botEnabled ? 'Order Confirmation' : 'KOT Confirmation'}
                </Typography>
              </Box>
            </Stack>
          </Box>

          {/* Sub-header */}
          <Box sx={{ px: 3, py: 1.25, bgcolor: '#fff7ed', borderBottom: '1px solid rgba(255,107,53,0.12)' }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#c2410c', letterSpacing: 0.3 }}>
              {isBarShop ? 'The following order will be confirmed' : `The following ${botEnabled ? 'order' : 'KOT'} will be saved`}
            </Typography>
          </Box>

          {/* Pax Mandatory block banner (2026-09-22 fix) — rendered INSIDE this Dialog's own
              content instead of a page-level Snackbar. The Snackbar sat in the same visual layer as
              the Dialog's globally-themed blurred backdrop (compStyleOverride.jsx's MuiBackdrop
              backdrop-filter) and read as illegible no matter how high its z-index was pushed —
              anything inside the Dialog's own Paper is guaranteed sharp since it's never behind
              that backdrop. */}
          {paxMandatoryError && (
            <Box sx={{ px: 3, py: 1.25, bgcolor: '#fef2f2', borderBottom: '1px solid rgba(220,38,38,0.25)' }}>
              <Typography variant="body2" sx={{ fontWeight: 800, color: '#b91c1c' }}>
                Pax is required before sending {ticketWord} — enter it above and try again.
              </Typography>
            </Box>
          )}

          <DialogContent sx={{ px: 2, py: 1.5 }}>
            <Stack spacing={0.75}>
              {confirmItems.map((item, idx) => {
                const note = itemNotes[item.itemId] || '';
                const title = sectionTitle(item, idx);
                return (
                  <Fragment key={item.cartKey || `${item.itemId}-${idx}`}>
                  {title && (
                    <Typography variant="caption" sx={{ fontWeight: 800, letterSpacing: 0.6, pt: idx ? 1 : 0, color: goesToBar(item) ? '#7c3aed' : '#c2410c' }}>
                      {title}
                    </Typography>
                  )}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      px: 1.5,
                      py: 1,
                      borderRadius: 2.5,
                      bgcolor: idx % 2 === 0 ? '#f8fafc' : '#fff',
                      border: '1px solid rgba(148,163,184,0.1)'
                    }}
                  >
                    {/* Qty badge */}
                    <Box
                      sx={{
                        minWidth: 32, height: 32, borderRadius: 2,
                        bgcolor: 'rgba(255,107,53,0.1)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 900, color: '#FF6B35', fontSize: 13 }}>
                        {item.quantity}
                      </Typography>
                    </Box>

                    {/* Name + note */}
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a', lineHeight: 1.3 }} noWrap>
                        {item.name}
                      </Typography>
                      {note && (
                        <Typography variant="caption" sx={{ color: '#64748b', fontStyle: 'italic' }} noWrap>
                          {note}
                        </Typography>
                      )}
                    </Box>

                    {/* Price */}
                    <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', flexShrink: 0 }}>
                      {formatCurrency(item.lineTotal ?? (item.price * item.quantity))}
                    </Typography>
                  </Box>
                  </Fragment>
                );
              })}
            </Stack>

            {/* Total row */}
            <Box
              sx={{
                mt: 1.5,
                px: 1.5, py: 1,
                borderRadius: 2.5,
                bgcolor: 'rgba(255,107,53,0.06)',
                border: '1px solid rgba(255,107,53,0.18)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#7c2d12' }}>
                {orderItems.length} item{orderItems.length !== 1 ? 's' : ''}
              </Typography>
              <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#FF6B35' }}>
                {formatCurrency(orderItems.reduce((s, i) => s + (i.lineTotal ?? i.price * i.quantity), 0))}
              </Typography>
            </Box>
          </DialogContent>

          <DialogActions sx={{ px: 3, pb: 2.5, pt: 1, gap: 1 }}>
            <Button
              onClick={() => setKotConfirmOpen(false)}
              color="secondary"
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 600 }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              startIcon={<CheckCircleOutlineRoundedIcon />}
              onClick={confirmOrderAndSend}
              sx={{
                borderRadius: 2.5,
                textTransform: 'none',
                fontWeight: 800,
                px: 3,
                background: 'linear-gradient(135deg, #FF6B35, #f7931e)',
                boxShadow: '0 6px 18px rgba(255,107,53,0.35)',
                '&:hover': { background: 'linear-gradient(135deg, #e85c28, #e8820f)', boxShadow: '0 8px 22px rgba(255,107,53,0.4)' }
              }}
            >
              {isBarShop ? 'Okay, Confirm Order' : `Okay, Send ${ticketWord}`}
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* -- Discount Dialog -- */}
      <FreezeWhenClosed open={discountOpen}>
        <Dialog open={discountOpen} onClose={() => setDiscountOpen(false)} fullWidth maxWidth="xs" fullScreen={downSM}>
          <DialogTitle>
            <Stack direction="row" spacing={1} alignItems="center">
              <DiscountRoundedIcon sx={{ color: '#16A34A' }} />
              <span>Apply Discount</span>
            </Stack>
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ pt: 1 }}>
              {appliedDiscount && (
                <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.2)' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" sx={{ color: '#16A34A', fontWeight: 600 }}>
                      Active: {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}% off` : `?${appliedDiscount.value} flat off`}
                    </Typography>
                    <Button
                      size="small"
                      color="error"
                      onClick={() => {
                        handleRemoveDiscount();
                        setDiscountOpen(false);
                      }}
                    >
                      Remove
                    </Button>
                  </Stack>
                </Box>
              )}
              <Stack direction="row" spacing={1}>
                <Button
                  fullWidth
                  variant={discountType === 'percent' ? 'contained' : 'outlined'}
                  onClick={() => setDiscountType('percent')}
                  sx={{ borderRadius: 2, fontWeight: 600 }}
                >
                  % Percent
                </Button>
                <Button
                  fullWidth
                  variant={discountType === 'flat' ? 'contained' : 'outlined'}
                  onClick={() => setDiscountType('flat')}
                  sx={{ borderRadius: 2, fontWeight: 600 }}
                >
                  ? Flat
                </Button>
              </Stack>
              <TextField
                autoFocus
                fullWidth
                size="small"
                type="number"
                label={discountType === 'percent' ? 'Discount %' : 'Discount Amount (?)'}
                placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 50'}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                inputProps={{ min: 0, max: discountType === 'percent' ? 100 : undefined }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleApplyDiscount();
                }}
                helperText={
                  discountValue && discountType === 'percent'
                    ? `Saves ?${Math.round((subtotal + gstAmount) * (parseFloat(discountValue) / 100))} on this order`
                    : discountValue && discountType === 'flat'
                      ? `New total: ${formatCurrency(Math.max(0, baseTotal - parseFloat(discountValue)))}`
                      : ''
                }
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDiscountOpen(false)} color="secondary">
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleApplyDiscount}
              disabled={!discountValue || parseFloat(discountValue) <= 0}
              sx={{ bgcolor: '#16A34A', '&:hover': { bgcolor: '#15803D' } }}
            >
              Apply Discount
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* -- Merge Dialog -- */}
      <FreezeWhenClosed open={transferDialogOpen}>
        <MergeTableDialog
          open={transferDialogOpen}
          onClose={() => { setTransferDialogOpen(false); onBack(); }}
          selectedTable={selectedTable}
          mergeableTables={mergeableTables}
          onMerge={onMergeTable}
        />
      </FreezeWhenClosed>

      {/* -- Transfer Table Dialog -- */}
      <FreezeWhenClosed open={transferTableDialogOpen}>
        <TransferTableDialog
          open={transferTableDialogOpen}
          onClose={() => { setTransferTableDialogOpen(false); onBack(); }}
          selectedTable={selectedTable}
          transferableTables={transferableTables}
          onTransfer={async (targetId) => {
            await onTransferKot(targetId, null);
            setTransferTableDialogOpen(false);
            onBack();
          }}
        />
      </FreezeWhenClosed>

      {/* -- Transfer KOT Dialog -- */}
      <FreezeWhenClosed open={transferKotDialogOpen}>
        <TransferKotDialog
          open={transferKotDialogOpen}
          onClose={() => { setTransferKotDialogOpen(false); onBack(); }}
          selectedTable={selectedTable}
          existingOrders={existingOrders}
          transferableTables={transferableTables}
          menuItemsCatalog={menuItemsCatalog}
          onAddItemToOrder={onAddItemToOrder}
          onQuantityChangeForOrder={onQuantityChangeForOrder}
          onTransferSingleItem={onTransferSingleItem}
          onTransfer={async (targetId, oid) => {
            await onTransferKot(targetId, oid || null);
            setTransferKotDialogOpen(false);
            onBack();
          }}
        />
      </FreezeWhenClosed>

      {/* ── Transfer Item Dialog (Single Item Transfer, 2026-08-10) — no reason required, same
          convention as Transfer Table/KOT above (relocating revenue, not writing it off) ── */}
      <FreezeWhenClosed open={Boolean(transferItemTarget)}>
        <TransferItemDialog
          open={Boolean(transferItemTarget)}
          onClose={() => setTransferItemTarget(null)}
          item={transferItemTarget}
          selectedTable={selectedTable}
          transferableTables={transferableTables}
          onTransfer={async (targetTableId, printSlip) => {
            try {
              await onTransferItem(transferItemTarget.id || transferItemTarget._id, targetTableId, { print: printSlip });
              showSnack(`"${transferItemTarget.name}" transferred`, 'info');
            } catch (err) {
              showSnack(err?.message || 'Failed to transfer item', 'error');
              // Re-thrown so TransferItemDialog's own handleConfirm (try/finally, no catch) skips
              // its close-on-success step and the dialog stays open for another attempt — same
              // "don't close on failure" intent as the Cancel Item dialog above.
              throw err;
            }
          }}
        />
      </FreezeWhenClosed>

      {/* ── Cancel Item Dialog (Single Item Cancel, 2026-08-10) — mandatory reason ── */}
      <FreezeWhenClosed open={Boolean(cancelItemTarget)}>
        <CancelItemDialog
          open={Boolean(cancelItemTarget)}
          onClose={() => setCancelItemTarget(null)}
          item={cancelItemTarget}
          onConfirm={async (reason, printNotice) => {
            try {
              await onCancelItem(cancelItemTarget.id || cancelItemTarget._id, reason, { print: printNotice });
              showSnack(`"${cancelItemTarget.name}" cancelled`, 'info');
            } catch (err) {
              showSnack(err?.message || 'Failed to cancel item', 'error');
              // Re-thrown so CancelItemDialog's own handleConfirm (try/finally, no catch) skips its
              // close-on-success step — same "don't close on failure" intent as Transfer Item above.
              throw err;
            }
          }}
        />
      </FreezeWhenClosed>

      {/* ── Snackbar ── */}
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        // Above the KOT Confirmation dialog (2026-09-22 fix) — the mandatory-Pax block fires
        // while that Dialog is still open. MuiBackdrop is globally themed with
        // backdrop-filter: blur(8px) (compStyleOverride.jsx) for every dialog in the app; a
        // z-index only just above the modal risked sitting inside/near that blurred layer on some
        // browsers. Forced well clear of both the modal AND MUI's own default snackbar z-index
        // (1400), with filter/backdropFilter explicitly reset to none so nothing can inherit blur.
        sx={{ zIndex: (theme) => theme.zIndex.modal + 500, mt: 2, filter: 'none', backdropFilter: 'none' }}
      >
        <Alert
          onClose={() => setSnack((s) => ({ ...s, open: false }))}
          severity={snack.severity}
          variant="filled"
          sx={{
            borderRadius: 2.5,
            fontWeight: 700,
            fontSize: 14,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            filter: 'none',
            backdropFilter: 'none'
          }}
        >
          {snack.msg}
        </Alert>
      </Snackbar>

      {/* ── Post to Room — Room Picker Dialog ── */}
      <FreezeWhenClosed open={postToRoomOpen}>
        <Dialog
          open={postToRoomOpen}
          onClose={() => setPostToRoomOpen(false)}
          fullWidth
          maxWidth="xs"
          PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
        >
          <DialogTitle sx={{ p: 0 }}>
            <Box sx={{ background: postToRoomMode === 'in-house-guest' ? 'linear-gradient(135deg, #0d9488 0%, #14b8a6 100%)' : 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 3, py: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box sx={{ width: 42, height: 42, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                    {postToRoomMode === 'in-house-guest'
                      ? <BadgeRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
                      : <HotelRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />}
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>
                      {postToRoomMode === 'in-house-guest' ? 'In-House Guest' : 'Post to Room'}
                    </Typography>
                    <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>
                      {postToRoomMode === 'in-house-guest'
                        ? 'Select the room — guest pays now, tagged for records'
                        : 'Select the hotel room to charge'}
                    </Typography>
                  </Box>
                </Stack>
                <IconButton size="small" onClick={() => setPostToRoomOpen(false)}
                  sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Box>
          </DialogTitle>

          <DialogContent sx={{ p: 2.5, bgcolor: 'grey.50' }}>
            <TextField
              size="small" fullWidth
              placeholder="Search by room no. or guest name…"
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
            {fetchingRooms ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                <CircularProgress size={28} sx={{ color: '#1565c0' }} />
              </Box>
            ) : filteredRooms.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                {checkedInRooms.length === 0 ? 'No checked-in rooms found.' : 'No rooms match your search.'}
              </Typography>
            ) : (
              <Stack spacing={1}>
                {filteredRooms.map((b) => {
                  const sel = selectedPostRoom?._id === b._id;
                  return (
                    <Box
                      key={b._id}
                      onClick={() => setSelectedPostRoom(b)}
                      sx={{
                        p: 1.5, borderRadius: 2.5, cursor: 'pointer',
                        border: `2px solid ${sel ? '#1565c0' : 'rgba(148,163,184,0.22)'}`,
                        bgcolor: sel ? 'rgba(21,101,192,0.06)' : '#fff',
                        transition: 'all 0.13s',
                        '&:hover': { borderColor: '#1565c0', bgcolor: 'rgba(21,101,192,0.04)' }
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography variant="body2" fontWeight={700}>{b.guestName || '—'}</Typography>
                            {b.isLinkedRoom && (
                              <Chip label={`Linked · ${b.primaryRoomNumber}`} size="small"
                                sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(21,101,192,0.1)', color: '#1565c0' }} />
                            )}
                          </Stack>
                          <Typography variant="caption" color="text.secondary">
                            {b.room?.roomNumber ? `Room ${b.room.roomNumber}` : '—'}
                            {b.room?.roomCategory?.name ? ` · ${b.room.roomCategory.name}` : ''}
                          </Typography>
                        </Box>
                        {sel && <CheckCircleOutlineRoundedIcon sx={{ fontSize: 20, color: '#1565c0' }} />}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </DialogContent>

          <DialogActions sx={{ px: 2.5, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
            <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setPostToRoomOpen(false)}>Cancel</Button>
            <Button
              variant="contained"
              disabled={!selectedPostRoom}
              onClick={handleConfirmPostToRoom}
              sx={{
                borderRadius: 2, px: 3,
                background: postToRoomMode === 'in-house-guest' ? 'linear-gradient(135deg, #0d9488 0%, #14b8a6 100%)' : 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
              }}
            >
              {postToRoomMode === 'in-house-guest' ? 'Tag Guest' : 'Post to Room'}
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      {/* ── Guest Details Dialog ── */}
      <FreezeWhenClosed open={guestDetailsOpen}>
        <Dialog
          open={guestDetailsOpen}
          onClose={() => setGuestDetailsOpen(false)}
          fullWidth
          maxWidth="xs"
          PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
        >
          {/* Header */}
          <Box
            sx={{
              px: 3,
              py: 2.5,
              background: 'linear-gradient(135deg, #312e81 0%, #4f46e5 100%)',
              color: '#fff',
              position: 'relative'
            }}
          >
            <IconButton
              onClick={() => setGuestDetailsOpen(false)}
              size="small"
              sx={{ position: 'absolute', top: 10, right: 10, color: 'rgba(255,255,255,0.6)', '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.12)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 40, height: 40, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <PersonRoundedIcon />
              </Box>
              <Box>
                <Typography variant="overline" sx={{ display: 'block', color: 'rgba(255,255,255,0.6)', lineHeight: 1.2, fontSize: 10, letterSpacing: 1.5 }}>ORDER</Typography>
                <Typography variant="h4" sx={{ fontWeight: 800, color: '#fff' }}>Customer Details</Typography>
              </Box>
            </Stack>
          </Box>

          <DialogContent sx={{ px: 3, pt: 3, pb: 1 }}>
            <Stack spacing={2}>
              {/* Name */}
              <TextField
                size="small"
                fullWidth
                label="Customer Name"
                placeholder="Enter customer name"
                value={guestDetailsForm.name}
                onChange={(e) => setGuestDetailsForm(p => ({ ...p, name: e.target.value }))}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonRoundedIcon sx={{ fontSize: 18, color: '#6366f1' }} />
                    </InputAdornment>
                  )
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#6366f1' } }, '& label.Mui-focused': { color: '#6366f1' } }}
              />

              {/* Phone */}
              <TextField
                size="small"
                fullWidth
                label="Phone Number"
                placeholder="+91 XXXXX XXXXX"
                value={guestDetailsForm.phone}
                onChange={(e) => setGuestDetailsForm(p => ({ ...p, phone: e.target.value }))}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PhoneRoundedIcon sx={{ fontSize: 18, color: '#0ea5e9' }} />
                    </InputAdornment>
                  )
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#0ea5e9' } }, '& label.Mui-focused': { color: '#0ea5e9' } }}
              />

              {/* Address / Room No. */}
              <TextField
                size="small"
                fullWidth
                multiline={!isRoomService}
                minRows={isRoomService ? undefined : 2}
                label={isRoomService ? 'Room No.' : 'Address'}
                placeholder={isRoomService ? 'e.g. 101' : 'Delivery / billing address'}
                value={guestDetailsForm.address}
                onChange={(e) => setGuestDetailsForm(p => ({ ...p, address: e.target.value }))}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start" sx={isRoomService ? undefined : { alignSelf: 'flex-start', mt: 1 }}>
                      {isRoomService
                        ? <HotelRoundedIcon sx={{ fontSize: 18, color: '#1565c0' }} />
                        : <LocationOnRoundedIcon sx={{ fontSize: 18, color: '#f59e0b' }} />}
                    </InputAdornment>
                  )
                }}
                sx={isRoomService
                  ? { '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#1565c0' } }, '& label.Mui-focused': { color: '#1565c0' } }
                  : { '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#f59e0b' } }, '& label.Mui-focused': { color: '#f59e0b' } }}
              />

              {/* Company toggle */}
              <Box
                sx={{
                  px: 1.75,
                  py: 1.25,
                  borderRadius: 3,
                  border: '1.5px solid',
                  borderColor: guestDetailsForm.isCompany ? 'rgba(99,102,241,0.4)' : 'rgba(148,163,184,0.2)',
                  bgcolor: guestDetailsForm.isCompany ? 'rgba(99,102,241,0.04)' : '#fafafa',
                  transition: 'all 0.2s ease'
                }}
              >
                <FormControlLabel
                  control={
                    <Switch
                      checked={guestDetailsForm.isCompany}
                      onChange={(e) => setGuestDetailsForm(p => ({ ...p, isCompany: e.target.checked }))}
                      size="small"
                      sx={{
                        '& .MuiSwitch-switchBase.Mui-checked': { color: '#6366f1' },
                        '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#6366f1' }
                      }}
                    />
                  }
                  label={
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <BusinessRoundedIcon sx={{ fontSize: 16, color: guestDetailsForm.isCompany ? '#6366f1' : 'text.secondary' }} />
                      <Typography variant="body2" fontWeight={700} color={guestDetailsForm.isCompany ? '#4338ca' : 'text.secondary'}>
                        Company / GST
                      </Typography>
                    </Stack>
                  }
                  sx={{ m: 0 }}
                />
              </Box>

              {/* Company fields — shown only when toggled on */}
              <Collapse in={guestDetailsForm.isCompany}>
                <Stack spacing={2}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Company Name"
                    placeholder="Legal entity name"
                    value={guestDetailsForm.companyName}
                    onChange={(e) => setGuestDetailsForm(p => ({ ...p, companyName: e.target.value }))}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <BusinessRoundedIcon sx={{ fontSize: 18, color: '#6366f1' }} />
                        </InputAdornment>
                      )
                    }}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#6366f1' } }, '& label.Mui-focused': { color: '#6366f1' } }}
                  />
                  <GstinField
                    fullWidth
                    label="GSTIN"
                    placeholder="22AAAAA0000A1Z5"
                    value={guestDetailsForm.gstin}
                    onChange={(e) => setGuestDetailsForm(p => ({ ...p, gstin: e.target.value }))}
                    onAutoFill={(data) => setGuestDetailsForm(p => ({
                      ...p,
                      companyName: data.tradeName || data.legalName || p.companyName,
                      state: data.state || p.state,
                      stateCode: data.stateCode || p.stateCode,
                      pincode: data.pincode || p.pincode
                    }))}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, '&.Mui-focused fieldset': { borderColor: '#10b981' } }, '& label.Mui-focused': { color: '#10b981' } }}
                  />
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 5 }}>
                      <TextField
                        size="small"
                        fullWidth
                        label="State"
                        value={guestDetailsForm.state}
                        onChange={(e) => setGuestDetailsForm(p => ({ ...p, state: e.target.value }))}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 3 }}>
                      <TextField
                        size="small"
                        fullWidth
                        label="State Code"
                        value={guestDetailsForm.stateCode}
                        onChange={(e) => setGuestDetailsForm(p => ({ ...p, stateCode: e.target.value }))}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                      />
                    </Grid>
                    <Grid size={{ xs: 6, sm: 4 }}>
                      <TextField
                        size="small"
                        fullWidth
                        label="PIN Code"
                        value={guestDetailsForm.pincode}
                        onChange={(e) => setGuestDetailsForm(p => ({ ...p, pincode: e.target.value }))}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                      />
                    </Grid>
                  </Grid>
                </Stack>
              </Collapse>
            </Stack>
          </DialogContent>

          <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5, gap: 1 }}>
            <Button
              onClick={() => setGuestDetailsOpen(false)}
              color="secondary"
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 600 }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={saveGuestDetails}
              startIcon={<CheckRoundedIcon />}
              sx={{
                borderRadius: 2.5,
                textTransform: 'none',
                fontWeight: 700,
                px: 3,
                background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                boxShadow: '0 4px 14px rgba(99,102,241,0.35)',
                '&:hover': { background: 'linear-gradient(135deg, #4338ca, #4f46e5)', boxShadow: '0 6px 18px rgba(99,102,241,0.4)' }
              }}
            >
              Save Details
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

    </Stack>
  );
}

OrderPanel.propTypes = {
  currentOrder: PropTypes.object,
  currentTime: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  onAssignGuests: PropTypes.func.isRequired,
  onSetEvent: PropTypes.func,
  paxConfirmed: PropTypes.bool,
  onPaxConfirmed: PropTypes.func,
  onBack: PropTypes.func.isRequired,
  onClearItems: PropTypes.func.isRequired,
  onOpenBill: PropTypes.func,
  onGenerateBill: PropTypes.func.isRequired,
  canBillSettle: PropTypes.bool,
  onMergeTable: PropTypes.func.isRequired,
  onTransferKot: PropTypes.func.isRequired,
  onCancelItem: PropTypes.func,
  onTransferItem: PropTypes.func,
  onOpenSplit: PropTypes.func.isRequired,
  onConfirmItems: PropTypes.func.isRequired,
  onPrintKot: PropTypes.func.isRequired,
  onBeforeSendKot: PropTypes.func,
  onQuantityChange: PropTypes.func.isRequired,
  onUpdateNotes: PropTypes.func.isRequired,
  onOpenPos: PropTypes.func.isRequired,
  onAddItem: PropTypes.func.isRequired,
  onOpenItemClick: PropTypes.func,
  onUpdateWaiter: PropTypes.func,
  orderItems: PropTypes.arrayOf(PropTypes.object).isRequired,
  orderTotal: PropTypes.number.isRequired,
  selectedTable: PropTypes.object,
  splitPreview: PropTypes.object.isRequired,
  tables: PropTypes.arrayOf(PropTypes.object).isRequired,
  activeMenuCategory: PropTypes.string,
  showWaiterSection: PropTypes.bool,
  hideOrderTypeSelector: PropTypes.bool,
  isKOTEnabled: PropTypes.bool,
  showPaymentSection: PropTypes.bool,
  showBillingSummary: PropTypes.bool,
  cashierTableView: PropTypes.bool,
  openPosLabel: PropTypes.string,
  openPosTooltip: PropTypes.string,
  showOpenPosAction: PropTypes.bool,
  showTransferAction: PropTypes.bool,
  isWaiterRole: PropTypes.bool,
  kitchenStatus: PropTypes.string,
  onStatusChange: PropTypes.func,
  orderType: PropTypes.string,
  onOrderTypeChange: PropTypes.func,
  posDineInTables: PropTypes.arrayOf(PropTypes.object),
  onSelectPosTable: PropTypes.func,
  waiterView: PropTypes.bool,
  waiters: PropTypes.arrayOf(PropTypes.object),
  waiterDisplayFallback: PropTypes.object,
  menuItemsCatalog: PropTypes.arrayOf(PropTypes.object),
  quickAddItems: PropTypes.arrayOf(PropTypes.object),
  showBackAction: PropTypes.bool,
  lockWaiterSelection: PropTypes.bool,
  mergeableTables: PropTypes.arrayOf(PropTypes.object),
  transferableTables: PropTypes.arrayOf(PropTypes.object),
  openedFromTableFlow: PropTypes.bool,
  canTransferKot: PropTypes.bool,
  requestedAction: PropTypes.string,
  onRequestedActionHandled: PropTypes.func,
  existingOrders: PropTypes.arrayOf(PropTypes.object),
  cancelledOrders: PropTypes.arrayOf(PropTypes.object),
  onCopyKot: PropTypes.func,
  initialGuestDetails: PropTypes.shape({
    name: PropTypes.string,
    phone: PropTypes.string,
    address: PropTypes.string,
    isCompany: PropTypes.bool,
    companyName: PropTypes.string,
    gstin: PropTypes.string,
    state: PropTypes.string,
    stateCode: PropTypes.string,
    pincode: PropTypes.string,
  }),
  onGuestDetailsChange: PropTypes.func,
  onPostToRoom: PropTypes.func,
  postedRoom: PropTypes.object,
  onClearRoomTag: PropTypes.func,
  roomServicePax: PropTypes.number,
  onRoomServicePaxChange: PropTypes.func,
  roomServiceBillMode: PropTypes.oneOf(['dine', 'bar']),
  ncTag: PropTypes.shape({ reason: PropTypes.string }),
  onTagNc: PropTypes.func,
  onClearNcTag: PropTypes.func,
  onToggleStaffDiscount: PropTypes.func,
  staffDiscountApplied: PropTypes.bool,
  onAddItemToOrder: PropTypes.func,
  onQuantityChangeForOrder: PropTypes.func,
  freeHints: PropTypes.object,
  onAddFree: PropTypes.func,
  onTransferSingleItem: PropTypes.func,
};
