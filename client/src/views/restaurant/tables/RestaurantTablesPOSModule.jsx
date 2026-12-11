

import { computeRestaurantTax } from './restaurantTax';
import PropTypes from 'prop-types';
import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PhotoSizeSelectActualRoundedIcon from '@mui/icons-material/PhotoSizeSelectActualRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import Backdrop from '@mui/material/Backdrop';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import TextField from '@mui/material/TextField';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Checkbox from '@mui/material/Checkbox';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MoveUpRoundedIcon from '@mui/icons-material/MoveUpRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import CallMergeRoundedIcon from '@mui/icons-material/CallMergeRounded';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import MenuList from './components/MenuList';
import MyTablesBar from './components/MyTablesBar';
import useTableWaiters from '../../../hooks/useTableWaiters';
import OrderPanel from './components/OrderPanel';
import BillReceiptDialog from './components/BillReceiptDialog';
import ProcessPaymentDialog from './components/ProcessPaymentDialog';
import BillPartDialog from './components/BillPartDialog';
import StatusChip from './components/StatusChip';
import TableGrid from './components/TableGrid';
import FloorOperationsHeader from './components/FloorOperationsHeader';
import useTableZoom from './useTableZoom';
import FloatingTableFilterBadge from './components/FloatingTableFilterBadge';
import useLiveRestaurantUpdates from '../../../hooks/useLiveRestaurantUpdates';
import FreezeWhenClosed from '../../../ui-component/FreezeWhenClosed';
import { useGetMenuMaster } from '../../../api/menu';
import CancelKotDialog from './tablesoperation/CancelKotDialog';
import CreateOrderDialog from './tablesoperation/CreateOrderDialog';
import CreateTableDialog from './tablesoperation/CreateTableDialog';
import DeleteAreaDialog from './tablesoperation/DeleteAreaDialog';
import DeleteTableDialog from './tablesoperation/DeleteTableDialog';
import EditKotDialog from './tablesoperation/EditKotDialog';
import KotRemarkDialog from './tablesoperation/KotRemarkDialog';
import TransferKotDialog from './tablesoperation/TransferKotDialog';
import TransferTableDialog from './tablesoperation/TransferTableDialog';
import MergeTableDialog from './tablesoperation/MergeTableDialog';
import EditTableDialog from './tablesoperation/EditTableDialog';
import OpenItemDialog from './tablesoperation/OpenItemDialog';
import PrintKotDialog from './tablesoperation/PrintKotDialog';
import { cancelDraftTickets } from '../../../api/tickets';
import { isSavedId, newDraftKey } from './ticketPrint';
import { billGuest } from './qrGuest';
import ReservationDrawer from './tablesoperation/ReservationDrawer';
import SplitBillDialog from './tablesoperation/SplitBillDialog';
import PrintAllSplitBillsDialog from './components/PrintAllSplitBillsDialog';
import TableOperationsMenuDialog from './tablesoperation/TableOperationsMenuDialog';
import useRestaurantFloor, { deriveOrderItemsView, serializeOrderItems } from './useRestaurantFloor';
import { formatCurrency, buildThermalReceiptHtml, printReceiptInBrowser, printReceiptsInBrowser, printA4ReceiptsInBrowser, printCancelledItemNotice, printTransferredItemNotice, isBarArea, tableIsBar, resolveTableZoneKey, withAbsoluteLogo, happyHourFields, isHappyHourLine, normalUnitPrice, orderLineKey } from './utils';
import { applyHappyHourBillPrices, quoteHappyHourPrices, setTableHappyHour } from '../../../api/happyHour';
import HappyHourBar from './components/HappyHourBar';
import RatePrice from './components/RatePrice';
import happyHourPreview from './happyHourPreview';
import useHappyHourOnScreen from './useHappyHourOnScreen';
import freeUnitHints, { addFreeUnit } from './freeUnitHints';
import { updateOrderItemNotes, fetchNextBillNo, createOrder as createOrderApi, fetchTableWithOrders, sendBillEmailById, markTransactionBillCopyPrinted, markOrdersBillCopyPrinted, saveTableDiscountDraft, fetchSplitTaxRate, separateTableBills } from '../../../api/restaurant';
import { fetchCheckedInBookings } from '../../../api/hotel';
import useAuth from '../../../hooks/useAuth';
import { hasPermission } from '../../../utils/accessControl';
import { shallowEqual } from 'react-redux';
import { useDispatch, useSelector } from 'store';
import { refreshRestaurantOperations, createRestaurantTable, updateRestaurantTable, deleteRestaurantTable, syncRestaurantKitchenTicket, splitCheckoutRestaurantOrder, standaloneCheckoutRestaurantOrder, checkoutRestaurantOrder, updateRestaurantOrder, markTableBillPrinted, reserveTableBillNo, saveSplitBillSession, cancelOrderItemThunk, createRestaurantOrder, deleteRestaurantOrder, cancelRestaurantOrder, updateRestaurantTableStatus, fetchChannelMastersData, fetchSaleTypeMastersData, refreshTableStatus, replaceOrders, fetchRestaurantLiveData, flushOrderSaves, hasUnsavedOrders } from '../../../store/slices/restaurant';
import { normalizeOrder } from '../../../api/restaurant';
import { defaultSplitLegs, splitLegsError, usedSplitLegs } from './splitLegs';
import { openSnackbar } from '../../../store/slices/snackbar';

function getFloorZone(area) {
  if (area === 'Patio') return 'Garden';
  if (area === 'Indoor') return 'Indoor';
  return area;
}

// isBarArea/tableIsBar moved to ./utils.js (2026-08-01) so ProcessPaymentDialog.jsx can share the
// exact same "what counts as a bar table" definition — see brain.md §28.12.

function getUniqueAreas(tables = [], { includeBarAreas } = {}) {
  const areaMap = new Map();

  (tables || []).forEach((table) => {
    const area = String(table?.area || '').trim();
    if (!area) return;
    if (tableIsBar(table) !== Boolean(includeBarAreas)) return;

    const key = area.toUpperCase();
    if (!areaMap.has(key)) {
      areaMap.set(key, area);
    }
  });

  return Array.from(areaMap.values()).sort((left, right) => left.localeCompare(right));
}

// Menu item/category "Bar" classification — same substring rule used on both sides of the
// Dine-in/Bar menu-visibility toggles below (§10.1b in brain.md).
function isBarCategoryValue(value) {
  return String(value || '').toLowerCase().includes('bar');
}

// Room Service Bar/Dine auto-classification (2026-09-21, agent.md, client request) — replaces the
// old manual toggle (client-reported real bug: staff added "Tuborg", a menu item tagged
// category:"bar" in Menu Master, without separately clicking the Bar toggle, so the order saved
// roomServiceBillMode:"dine" and the bill showed under Restaurant (Food) in Guest Account).
// Mirrors RoomServicePendingPanel.jsx's own isBarItem() exactly: an order item's OWN `.category`
// is always blank for a catalog item (orderController.js deliberately blanks it server-side,
// trusting only the MenuItem — see that file's own isBarItem comment), so category must be
// resolved live off the menu catalog by itemId, falling back to item.category only for Open Items.
// A room-service order can genuinely mix Dine and Bar items — this treats the WHOLE order as Bar
// the moment ANY item on it is a bar item (roomServiceBillMode is a single whole-order flag, same
// as before), never silently downgrading back to Dine while a bar item is still on the order.
function isRoomServiceBarItem(item, menuItemsCatalog) {
  const menuItem = (menuItemsCatalog || []).find((entry) => entry.id === item.itemId);
  const category = item.category || menuItem?.category || '';
  return isBarCategoryValue(category);
}
function deriveRoomServiceBillMode(items, menuItemsCatalog) {
  return (items || []).some((item) => isRoomServiceBarItem(item, menuItemsCatalog)) ? 'bar' : 'dine';
}

function getSplitItemKey(item, index) {
  return `${item.itemId || item.name || 'item'}-${index}`;
}

// Fallback prefix for a BRAND-NEW area that has zero existing tables yet — deterministic,
// derived from the area name so different areas don't all collapse to the same "T"/"B" prefix
// (2026-07-08). Single-word area -> first 2 letters ("Indoor" -> "IN"); multi-word area ->
// initials of each word, max 3 ("VIP Garden" -> "VG"). Once the area has at least one real
// table, this is never consulted again — getNextTableIdentity() below reuses that table's own
// prefix instead, so an area's numbering style stays whatever its first table established.
function deriveAreaPrefix(area, isBar) {
  const words = String(area || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return isBar ? 'B' : 'T';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words.map((word) => word[0]).join('').toUpperCase().slice(0, 3);
}

// Splits a table code/name like "OD12" into { prefix: "OD", number: 12 }. Returns null if the
// value has no trailing digits to anchor a sequence on.
function extractTableIdentity(value) {
  const match = String(value || '').trim().toUpperCase().match(/^(.*?)(\d+)$/);
  if (!match) return null;
  return { prefix: match[1].trim(), number: Number(match[2]) };
}

// Table code/name auto-suggestion — SCOPED PER AREA (2026-07-08 fix), not just per Dining/Bar
// bucket. Previously this computed "next number" as the max trailing digit across ALL tables in
// the same Dining/Bar bucket, ignoring which specific area (Indoor/Outdoor/Cabin/etc) the table
// was being created in — so alternating between creating tables in different areas produced
// jumps/collisions instead of each area keeping its own clean 1, 2, 3... sequence.
//
// Prefix continuity: reuses the EXACT prefix of whichever existing table in that same area has
// the highest number (so "OD1".."OD5" keeps suggesting "OD6", never switching to a generic
// "T"/"B"). Only a brand-new area with zero existing tables falls back to deriveAreaPrefix().
function getNextTableIdentity(tables, area, isBar) {
  const normalizedArea = String(area || '').trim().toUpperCase();

  let maxNumber = 0;
  let prefix = '';

  (tables || []).forEach((table) => {
    if (tableIsBar(table) !== isBar) return;
    if (String(table?.area || '').trim().toUpperCase() !== normalizedArea) return;

    const identity = extractTableIdentity(table?.code) || extractTableIdentity(table?.name);
    if (identity && identity.number > maxNumber) {
      maxNumber = identity.number;
      prefix = identity.prefix;
    }
  });

  if (!prefix) prefix = deriveAreaPrefix(area, isBar);

  const nextNumber = maxNumber + 1;
  return { prefix, code: `${prefix}${nextNumber}`, name: `${prefix} ${nextNumber}` };
}

function isTableSequenceTicketNo(value) {
  return /^[A-Z0-9]+\/\d{4}$/i.test(String(value || '').trim());
}

function resolveTicketDisplayNo(ticket, allTickets = []) {
  const rawTicketNo = String(ticket?.ticketNo || '').trim();
  if (isTableSequenceTicketNo(rawTicketNo)) return rawTicketNo.toUpperCase();

  const tableCode =
    String(ticket?.tableCode || ticket?.tableName || ticket?.tableId || 'POS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'POS';

  const sameTableTickets = [...(allTickets || [])]
    .filter((entry) => {
      const entryTableCode = String(entry?.tableCode || entry?.tableName || entry?.tableId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      return entryTableCode === tableCode;
    })
    .sort((left, right) => {
      const leftTime = new Date(left?.sentAt || left?.createdAt || 0).getTime();
      const rightTime = new Date(right?.sentAt || right?.createdAt || 0).getTime();
      return leftTime - rightTime;
    });

  const sequence = Math.max(
    1,
    sameTableTickets.findIndex((entry) => String(entry?.id || entry?._id || '') === String(ticket?.id || ticket?._id || '')) + 1
  );

  return `${tableCode}/${String(sequence).padStart(4, '0')}`;
}

export default function RestaurantTablesPOSModule({
  autoSelectOccupied = false,
  initialOrderType = 'dine-in',
  lockOrderType = false,
  cashierView = false,
  forcePosMode = false,
  backRoute = '/table'
}) {
  const theme = useTheme();
  const dispatch = useDispatch();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const location = useLocation();
  const { user, modules, printConfig } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  const isSweetShop = modules?.includes('sweet-shop');
  // Bar Shop (2026-11-19, agent.md) — same base mechanism as Sweet Shop; the only behavioral
  // difference is no KOT print on Confirmation (see handlePrintKot below).
  const isBarShop = modules?.includes('bar-shop');
  // Item UOM (2026-08-19) — same combined flag as Menu.jsx; see that file's comment for why.
  const uomFeatureEnabled = isSweetShop || !!(printConfig?.itemUomEnabled);
  const hasHotelModule = !!modules?.includes('hotel');
  const rateOptionsEnabled = !!(printConfig?.rateOptionsEnabled);
  // Hide Normal Price with Rate Options (2026-11-23) — when on, the rate picker below never offers
  // the item's plain base price as a choice, only its named Rate Options (e.g. RUM: 30 ML/60 ML,
  // no selectable ₹100 "Normal"). agent.md §8: a price that shouldn't apply must be absent.
  const hideNormalPriceWithRateOptions = !!(printConfig?.hideNormalPriceWithRateOptionsEnabled);
  const { kitchenTickets, rateCategories, channelMasters, saleTypeMasters } = useSelector(
    ({ restaurant: r }) => ({ kitchenTickets: r.kitchenTickets, rateCategories: r.rateCategories, channelMasters: r.channelMasters, saleTypeMasters: r.saleTypeMasters }),
    shallowEqual
  );
  useEffect(() => {
    dispatch(fetchChannelMastersData());
    dispatch(fetchSaleTypeMastersData());
  }, [dispatch]);
  const isPosRoute = location.pathname.includes('/pos') || Boolean(forcePosMode);
  const normalizedRole = String(user?.role || '')
    .trim()
    .toLowerCase();
  const canCreateTables =
    normalizedRole.includes('manager') ||
    normalizedRole.includes('super admin') ||
    normalizedRole.includes('super-admin') ||
    normalizedRole === 'admin';
  const isWaiterRole = normalizedRole.includes('waiter');
  const canEditKot = hasPermission(user, 'restaurant-edit-kot');
  // Billing & Settlement permission (2026-11-05, agent.md) — gates OrderPanel's "Process
  // Payment" button. A role/designation without this can still take orders, send/print KOT,
  // but cannot generate or settle a bill from the table screen.
  const canBillSettle = hasPermission(user, 'restaurant-billing-settlement');
  // isSuperAdmin itself comes from useRestaurantFloor() below (same "Company Admin" tier as
  // BillingRegister.jsx's, excludes Manager) — reused here for the Table Operations Lockdown
  // (2026-09-13, agent.md) to collapse a bill-printed table's menu down to just Make Bill.
  const isBillerRole =
    normalizedRole.includes('biller') ||
    normalizedRole.includes('billing') ||
    normalizedRole.includes('cashier') ||
    normalizedRole.includes('cahier');
  const isCashierTableView = cashierView && !isPosRoute;
  const openedFromTableFlow = isPosRoute && Boolean(location.state?.selectedTableId);
  const showPaymentSection = isBillerRole || !isWaiterRole;
  const showBillingSummary = false;
  const routeOrderType = ['dine-in', 'bar', 'take-away', 'delivery', 'room-service'].includes(location.state?.orderType)
    ? location.state.orderType
    : 'dine-in';
  const initialPosOrderType = lockOrderType ? initialOrderType : routeOrderType;
  // Channel Master (2026-11-22) — values are now Channel Master keys ('dine-in'/'bar'/a custom
  // channel's key), plus the 'event' sentinel, instead of the old hardcoded 'Dining'/'Bar' strings.
  const [selectedTableView, setSelectedTableView] = useState('dine-in');
  const [selectedZone, setSelectedZone] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [layoutMode, setLayoutMode] = useState('ribbon');
  const { menuMaster } = useGetMenuMaster();
  const isSidebarOpen = menuMaster?.isDashboardDrawerOpened;
  const [panelMenuCategory, setPanelMenuCategory] = useState('All');
  const [posOrderType, setPosOrderType] = useState(initialPosOrderType);
  const [billOpen, setBillOpen] = useState(false);
  const [billReceiptType, setBillReceiptType] = useState('kot');
  useLiveRestaurantUpdates();
  const [tableZoom, setTableZoom] = useTableZoom();
  const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);
  const [splitReceiptPayload, setSplitReceiptPayload] = useState(null);
  const [pendingKotRedirectTableId, setPendingKotRedirectTableId] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  // Separate food and bar bills: which part of which table is being billed. null until looked up.
  const [billGate, setBillGate] = useState(null);
  const [paymentResult, setPaymentResult] = useState(null); // { paymentMethod, customerPhone, grandTotal }
  // Guards handlePaidReceiptComplete against firing twice for the same bill. BillReceiptDialog
  // wires BOTH onClose (fires immediately if staff closes/dismisses the receipt) and onAfterPrint
  // (fires 500ms after Print is clicked) to this same completion handler — if staff clicks Print
  // then closes the dialog before that 500ms timer elapses, both fire and generateBill() gets
  // dispatched twice, creating two PosTransaction records under the same cached billNo. Reset
  // whenever a fresh paymentResult is set (new bill about to be shown), consumed on first fire.
  const paidReceiptHandledRef = useRef(false);
  const paidReceiptPrintedRef = useRef(false);
  // Manual WhatsApp/Email send-on-print (2026-11-16) — set by the Bill Preview dialog's own Print
  // click (BillReceiptDialog's onBillSendPreferenceChange, isBillPreview-gated there so the LATER
  // paid-receipt dialog instance can never clobber it), read once checkout actually runs in
  // handlePaidReceiptComplete below — the bill doesn't exist yet at preview time, so this is the
  // only way the checkbox choice survives into the real checkout call.
  const billSendPrefRef = useRef({ sendWhatsapp: false, sendEmail: false, email: '' });
  const [postedRoom, setPostedRoom] = useState(null); // hotel booking tagged to this table order
  // Guest/Stay Details for the printed A4 bill (2026-09-03, agent.md — "res bill posted to a
  // hotel room should print with the hotel's own Guest/Stay Details header"). postedRoom already
  // comes from OrderPanel.jsx's fetchCheckedInBookings() call, which now selects arrival/
  // departure/pax/address server-side (hotelMasterController.js getCheckedInBookings) alongside
  // the guest/company fields it already had — this is a plain read, no extra fetch. null when no
  // room is tagged, same convention as ProcessPaymentDialog.jsx's own resolvedStayDetails.
  const postedRoomStayDetails = postedRoom
    ? (() => {
        const arrival = postedRoom.arrivalDate ? new Date(postedRoom.arrivalDate) : null;
        const departure = postedRoom.departureDate ? new Date(postedRoom.departureDate) : null;
        const nights = arrival && departure ? Math.max(1, Math.round((departure - arrival) / 86400000)) : null;
        return {
          phone: postedRoom.phone || '',
          address: postedRoom.address || '',
          companyName: postedRoom.companyName || '',
          gstin: postedRoom.gstin || '',
          arrivalDate: postedRoom.arrivalDate || '',
          arrivalTime: postedRoom.arrivalTime || '',
          departureDate: postedRoom.departureDate || '',
          departureTime: postedRoom.departureTime || '',
          nights,
          pax: postedRoom.pax || null,
        };
      })()
    : null;
  // NC (Non-Chargeable) tag (2026-07-10) — { reason } once staff marks this order NC via
  // OrderPanel; the actual price-less bill only gets generated later from the Payment step
  // (mirrors postedRoom's "tag now, act later" lifecycle exactly, including its known limitation:
  // only usable within the same session, before a room-service KOT print navigates away — see
  // handleWhiteBillComplete's identical scope for the pre-existing White Bill feature).
  const [ncTag, setNcTag] = useState(null);
  const [ncDialogOpen, setNcDialogOpen] = useState(false);
  const [ncReason, setNcReason] = useState('');
  const [staffDiscountApplied, setStaffDiscountApplied] = useState(false); // locked staff discount toggled for this order
  // True only while resumeOrStartSplitBill's own fetch is in flight (2026-08-14) — see that
  // function's comment for why this exists.
  const [resumingSplitBill, setResumingSplitBill] = useState(false);
  const [splitPaidBills, setSplitPaidBills] = useState(new Set());
  const [splitPrintedBills, setSplitPrintedBills] = useState(new Set());
  const [splitBillNos, setSplitBillNos] = useState({});
  const previousLocationKeyRef = useRef(location.key);
  // Frozen at the moment the payment dialog opens — by the time onConfirm fires,
  // fetchRestaurantData has already run and cleared mergedWith from state.
  const frozenMergedTableNamesRef = useRef([]);
  // Merged-table Pax total frozen at the same moment, for the same reason (the paid receipt prints
  // after checkout has reset the table's guestsCurrent). 0 = table is not merged -> no override.
  const frozenMergedPaxRef = useRef(0);
  const [cashierOrderCardOpen, setCashierOrderCardOpen] = useState(false);
  const [tableActionMenuTarget, setTableActionMenuTarget] = useState(null);
  const [guestDetailsByTable, setGuestDetailsByTable] = useState({});
  const [requestedOrderPanelAction, setRequestedOrderPanelAction] = useState('');
  const [addKotModalOpen, setAddKotModalOpen] = useState(false);
  const [menuViewMode, setMenuViewMode] = useState('visual');
  const [cancelKotOpen, setCancelKotOpen] = useState(false);
  const [cancelKotTableId, setCancelKotTableId] = useState(null);
  const [cancelledKotsHistory, setCancelledKotsHistory] = useState({});
  const [editKotDialogOpen, setEditKotDialogOpen] = useState(false);
  const [editKotTableId, setEditKotTableId] = useState(null);
  const [transferKotOpen, setTransferKotOpen] = useState(false);
  const [transferKotTableId, setTransferKotTableId] = useState(null);
  const [transferTableOpen, setTransferTableOpen] = useState(false);
  const [transferTableId, setTransferTableId] = useState(null);
  const [mergeTableOpen, setMergeTableOpen] = useState(false);
  const [mergeTableId, setMergeTableId] = useState(null);
  const [printKotOpen, setPrintKotOpen] = useState(false);
  const [printKotTableId, setPrintKotTableId] = useState(null);
  const [makeBillPrintMode, setMakeBillPrintMode] = useState(false);
  const [createTableOpen, setCreateTableOpen] = useState(false);
  const [deleteTableTarget, setDeleteTableTarget] = useState(null);
  const [editTableTarget, setEditTableTarget] = useState(null);
  const [editTableForm, setEditTableForm] = useState({ code: '', name: '', area: '', isBar: false, seats: 2, notes: '' });
  const [deleteAreaTarget, setDeleteAreaTarget] = useState(null);
  const [createTableForm, setCreateTableForm] = useState({
    code: '',
    name: '',
    area: '',
    isBar: false,
    seats: 2,
    notes: ''
  });
  const [newQuickArea, setNewQuickArea] = useState('');
  const [lastSuggestedTableIdentity, setLastSuggestedTableIdentity] = useState({ code: '', name: '' });
  const [customQuickAreas, setCustomQuickAreas] = useState([]);
  // Per-table kitchen status: { T1: 'pending', T2: 'cooking', ... }
  const [tableStatuses, setTableStatuses] = useState({});
  const [confirmedOrders, setConfirmedOrders] = useState({});
  const [kotEnabledKeys, setKotEnabledKeys] = useState({});
  const [printedKotKeys, setPrintedKotKeys] = useState({});
  const [printedKotSnapshots, setPrintedKotSnapshots] = useState({});
  // Which order each snapshot was captured against. Confirming a new round creates a brand
  // new, independent order (not a growing edit of the previous one) — so a snapshot from a
  // DIFFERENT order must never be diffed against the current order's items; that comparison
  // is meaningless and was producing wrong/empty quantities on round 2+.
  const [printedKotSnapshotOrderIds, setPrintedKotSnapshotOrderIds] = useState({});
  // Frozen at the moment a KOT print is opened — the dialog reads from this, not the live
  // delta, so updating printedKotSnapshots right after can never zero out what's on screen.
  const [frozenKotPrintItems, setFrozenKotPrintItems] = useState(null);
  // Pax race fix (2026-09-22) — see handlePrintKot/OrderPanel.jsx's "Okay, Send KOT" comments.
  const [kotPrintPaxOverride, setKotPrintPaxOverride] = useState(null);
  const [standaloneOrders, setStandaloneOrders] = useState({
    bar: { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' },
    'take-away': { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' },
    delivery: { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' },
    'room-service': { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' }
  });
  // Tracks the DB Order._id created when KOT is printed for a room-service order
  const [roomServiceOrderId, setRoomServiceOrderId] = useState(null);
  const [uomDialog, setUomDialog] = useState({ open: false, item: null, selectedUom: '', qty: '1' });
  // Rate Options picker (e.g. "Student" vs normal price) — same interaction shape as uomDialog
  // above but generic to any restaurant type (not gated behind isSweetShop), since it's driven
  // by whether the clicked MenuItem itself has rateOptions, not a tenant plan flag.
  const [rateDialog, setRateDialog] = useState({ open: false, item: null, categoryId: '' });
  // Open Item — manual name+rate entry for something not in the Menu catalog (agent.md session
  // notes 2026-08-07). No target item, just an open/close flag; category is auto-derived from
  // the table at add time, never picked here.
  const [openItemDialogOpen, setOpenItemDialogOpen] = useState(false);

  useEffect(() => {
    const newStatuses = {};
    (kitchenTickets || []).forEach((ticket) => {
      if (ticket.tableId) newStatuses[ticket.tableId] = ticket.status;
    });
    setTableStatuses(newStatuses);
  }, [kitchenTickets]);

  useEffect(() => {
    if (!isPosRoute || lockOrderType) return;
    const nextType = ['dine-in', 'bar', 'take-away', 'delivery', 'room-service'].includes(location.state?.orderType) ? location.state.orderType : 'dine-in';
    setPosOrderType(nextType);
  }, [isPosRoute, location.state, lockOrderType]);

  useEffect(() => {
    if (isPosRoute) return;
    if (!location.state?.selectedTableId) return;
    navigate(location.pathname, { replace: true, state: {} });
  }, [isPosRoute, location.pathname, location.state, navigate]);

  useEffect(() => {
    if (isPosRoute) {
      const originalBodyOverflow = document.body.style.overflow;
      const originalHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalBodyOverflow || '';
        document.documentElement.style.overflow = originalHtmlOverflow || '';
      };
    }
  }, [isPosRoute]);

  const [kotItemNotes, setKotItemNotes] = useState({});
  const {
    activeCategory,
    addFreeItemToOrder,
    addItemToOrder,
    addOpenItemToOrder,
    cancelReservation,
    completeReservation,
    copyKotItemsToOrder,
    assignGuests,
    setOrderEvent,
    createOrder,
    createOrderGuests,
    createOrderTarget,
    createOrderWaiter,
    createReservation,
    currentOrder,
    currentTime,
    filteredMenuItems,
    generateBill,
    generateWhiteBillCheckout,
    generateNcCheckout,
    loading: floorDataLoading,
    markTableAvailable,
    isSuperAdmin,
    clearBillPrinted,
    menuCategories,
    menuItemsCatalog,
    printStationsCatalog,
    menuSearch,
    categorySearch,
    setCategorySearch,
    mergeSelectedTableWith,
    transferSelectedTableTo,
    openTable,
    orderTotal,
    tableOrders,
    cancelOrderById,
    cancelKotWithRemark,
    addKotForTable,
    clearOrderItems,
    printKot,
    reservationForm,
    reservationTarget,
    seatReservedTable,
    selectedOrderItems,
    selectedTable,
    selectedTableId,
    setSelectedTableId,
    setSelectedOrderId,
    setActiveCategory,
    setCreateOrderGuests,
    setCreateOrderTarget,
    setCreateOrderWaiter,
    setMenuSearch,
    setReservationTarget,
    setSplitConfig,
    splitConfig,
    splitPreview,
    tables,
    updateItemQuantity,
    updateOrderNotes,
    updateOrderWaiter,
    updateReservationField,
    waiters,
    directEditOrderId,
    setDirectEditOrderId,
    kotSaveRequest,
    requestKotSave,
    confirmKotSave,
    rejectKotSave,
    closeKotSaveRequest
  } = useRestaurantFloor({ autoSelectOccupied, autoSelectTableId: location.state?.selectedTableId });

  useEffect(() => {
    if (!isPosRoute) return;
    const routedTableId = location.state?.selectedTableId || null;
    if (!routedTableId) return;
    if (selectedTableId === routedTableId) return;
    setSelectedTableId(routedTableId);
  }, [isPosRoute, location.state, selectedTableId, setSelectedTableId]);

  useEffect(() => {
    const navigatedWithinTableView = previousLocationKeyRef.current !== location.key;
    previousLocationKeyRef.current = location.key;

    if (!navigatedWithinTableView) return;
    if (isPosRoute) return;
    if (location.state?.selectedTableId) return;
    if (!selectedTableId) return;

    setSelectedTableId(null);
  }, [isPosRoute, location.key, location.state, selectedTableId, setSelectedTableId]);

  const loggedInWaiter = useMemo(() => {
    if (!isWaiterRole) return null;

    const normalizedUserName = String(user?.name || '')
      .trim()
      .toLowerCase();
    const normalizedUserPhone = String(user?.phone || '').trim();
    const normalizedEmpId = String(user?.empId || '')
      .trim()
      .toUpperCase();

    return (
      waiters.find((waiter) => {
        const waiterName = String(waiter?.name || '')
          .trim()
          .toLowerCase();
        const waiterPhone = String(waiter?.phoneNumber || '').trim();
        const waiterCode = String(waiter?.employeeCode || '')
          .trim()
          .toUpperCase();

        return (
          (normalizedUserPhone && waiterPhone === normalizedUserPhone) ||
          (normalizedEmpId && waiterCode === normalizedEmpId) ||
          (normalizedUserName && waiterName === normalizedUserName)
        );
      }) || null
    );
  }, [isWaiterRole, user?.empId, user?.name, user?.phone, waiters]);
  const waiterDisplayFallback = useMemo(() => {
    if (!isWaiterRole || !user?.name) return null;
    return {
      name: user.name,
      role: user.role || 'Waiter',
      avatar: String(user.name)
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('')
    };
  }, [isWaiterRole, user?.name, user?.role]);

  useEffect(() => {
    if (!isWaiterRole || !loggedInWaiter?.id) return;
    if (createOrderWaiter === loggedInWaiter.id) return;
    setCreateOrderWaiter(loggedInWaiter.id);
  }, [createOrderWaiter, isWaiterRole, loggedInWaiter?.id, setCreateOrderWaiter]);

  // Local string state for guest input — prevents the "always snaps to 1" issue
  const [guestInputValue, setGuestInputValue] = useState('2');
  const handleGuestInputChange = (e) => {
    const raw = e.target.value;
    setGuestInputValue(raw);
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed) && parsed >= 1) setCreateOrderGuests(parsed);
  };
  const isCreateOrderValid = guestInputValue !== '' && parseInt(guestInputValue, 10) >= 1;
  // Pax Mandatory on KOT (2026-09-22 fix) — Pax can ALSO be set via CreateOrderDialog's own
  // required "Pax" field (the "Guest Details" dialog, reused both to open a table and to edit
  // Pax on an already-Occupied one — createOrder() in useRestaurantFloor.js), a completely
  // separate entry point from OrderPanel's own inline Pax TextField. OrderPanel's mandatory-KOT
  // gate only knew about its OWN field's local guestStr state, so Pax set here (a valid, real
  // value — isCreateOrderValid already requires it) was invisible to that gate and kept blocking
  // "Okay, Send KOT" even though Pax genuinely had been entered. Tracked per-table so it survives
  // navigating away from the dialog and back into OrderPanel.
  const [paxConfirmedTableIds, setPaxConfirmedTableIds] = useState({});

  const suggestedTableIdentity = useMemo(() => {
    const normalizedArea = String(createTableForm.area || '').trim();
    if (!normalizedArea) return { code: '', name: '' };

    const identity = getNextTableIdentity(tables, normalizedArea, createTableForm.isBar);
    return { code: identity.code, name: identity.name };
  }, [createTableForm.area, createTableForm.isBar, tables]);

  const normalizedCreateTableCode = String(createTableForm.code || '')
    .trim()
    .toUpperCase();
  const normalizedCreateTableName = String(createTableForm.name || '').trim();
  const normalizedCreateTableNameKey = normalizedCreateTableName.toUpperCase();
  const normalizedCreateTableArea = String(createTableForm.area || '').trim();

  const createTableConflict = useMemo(() => {
    if (!normalizedCreateTableCode && !normalizedCreateTableName) return null;

    const duplicateByCode = (tables || []).find(
      (table) =>
        String(table?.code || '')
          .trim()
          .toUpperCase() === normalizedCreateTableCode
    );
    if (normalizedCreateTableCode && duplicateByCode) {
      return `Table code ${normalizedCreateTableCode} already exists`;
    }

    const duplicateByName = (tables || []).find(
      (table) =>
        String(table?.name || '')
          .trim()
          .toUpperCase() === normalizedCreateTableNameKey
    );
    if (normalizedCreateTableName && duplicateByName) {
      return `Display name ${normalizedCreateTableName} already exists`;
    }

    return null;
  }, [normalizedCreateTableCode, normalizedCreateTableName, normalizedCreateTableNameKey, tables]);

  // Seats no longer required to create a table (2026-09-22, agent.md point 7) — every consumer of
  // table.seats already falls back safely (TableCard.jsx/OrderPanel.jsx etc. all use `|| 1`/`|| 2`/
  // `|| 4`), and the create payload itself already defaults blank/0 seats to 1 on save (see
  // `seats: Number(createTableForm.seats) || 1` below), so relaxing this validation is safe.
  const isCreateTableValid = Boolean(
    normalizedCreateTableCode &&
    normalizedCreateTableName &&
    normalizedCreateTableArea &&
    !createTableConflict
  );

  useEffect(() => {
    if (!suggestedTableIdentity.code) return;

    setCreateTableForm((prev) => {
      const shouldUpdateCode = !String(prev.code || '').trim() || prev.code === lastSuggestedTableIdentity.code;
      const shouldUpdateName = !String(prev.name || '').trim() || prev.name === lastSuggestedTableIdentity.name;

      if (!shouldUpdateCode && !shouldUpdateName) return prev;

      return {
        ...prev,
        code: shouldUpdateCode ? suggestedTableIdentity.code : prev.code,
        name: shouldUpdateName ? suggestedTableIdentity.name : prev.name
      };
    });

    setLastSuggestedTableIdentity(suggestedTableIdentity);
  }, [lastSuggestedTableIdentity.code, lastSuggestedTableIdentity.name, suggestedTableIdentity]);

  const handleCreateTableFieldChange = (field) => (event) => {
    const nextValue = event.target.value;

    setCreateTableForm((prev) => ({
      ...prev,
      [field]: field === 'code' ? nextValue.toUpperCase() : nextValue
    }));
  };

  // isBar comes from which chip list (Dining/Bar) the area was clicked in — CreateTableDialog
  // passes it explicitly now, not re-derived from the area name's text.
  const handleCreateTableAreaSelect = (nextArea, isBar) => {
    setCreateTableForm((prev) => ({
      ...prev,
      area: nextArea,
      isBar
    }));
  };

  // customQuickAreas is now { name, isBar }[] (was string[]) — added 2026-07-05 so a new area
  // typed under "Bar Areas" is tagged Bar explicitly by which input box it came from, not by
  // whether its name happens to contain the word "bar". This is the actual fix for point 4:
  // previously an area like "Indoor" typed while creating a bar table always landed under
  // Dining, since classification only ever looked at the text.
  const handleAddQuickArea = (isBar) => {
    const normalizedArea = String(newQuickArea || '').trim();
    if (!normalizedArea) return;

    const existingAreas = isBar ? barAreaOptions : diningAreaOptions;
    const existingCustom = customQuickAreas.filter((a) => a.isBar === isBar).map((a) => a.name);
    const areaExists = [...existingAreas, ...existingCustom].some(
      (area) =>
        String(area || '')
          .trim()
          .toUpperCase() === normalizedArea.toUpperCase()
    );

    if (!areaExists) {
      setCustomQuickAreas((prev) => [...prev, { name: normalizedArea, isBar }]);
    }

    setCreateTableForm((prev) => ({
      ...prev,
      area: normalizedArea,
      isBar
    }));
    setNewQuickArea('');
  };

  const handleRemoveQuickArea = (areaToRemove, isBar) => {
    const normalizedArea = String(areaToRemove || '').trim();
    if (!normalizedArea) return;

    setCustomQuickAreas((prev) =>
      prev.filter(
        (a) =>
          !(a.isBar === isBar && String(a.name || '').trim().toUpperCase() === normalizedArea.toUpperCase())
      )
    );

    setCreateTableForm((prev) => {
      if (
        prev.isBar !== isBar ||
        String(prev.area || '')
          .trim()
          .toUpperCase() !== normalizedArea.toUpperCase()
      ) {
        return prev;
      }

      return {
        ...prev,
        area: ''
      };
    });
  };

  const handleRequestDeleteArea = (areaName, isBar) => {
    const normalizedArea = String(areaName || '').trim();
    if (!normalizedArea) return;

    const matchingTables = getTablesForArea(normalizedArea, isBar);
    setDeleteAreaTarget({
      area: normalizedArea,
      isBar,
      tableCount: matchingTables.length,
      isCustomOnly: matchingTables.length === 0
    });
  };

  const handleConfirmDeleteArea = async () => {
    if (!deleteAreaTarget?.area) return;

    const areaName = deleteAreaTarget.area;
    const areaIsBar = deleteAreaTarget.isBar;
    const areaTables = getTablesForArea(areaName, areaIsBar);

    try {
      if (areaTables.length) {
        for (const table of areaTables) {
          await dispatch(deleteRestaurantTable(table.id)).unwrap();
          if (selectedTableId === table.id) {
            setSelectedTableId(null);
          }
        }
      }

      setCustomQuickAreas((prev) =>
        prev.filter(
          (a) =>
            !(a.isBar === areaIsBar && String(a.name || '').trim().toUpperCase() === areaName.toUpperCase())
        )
      );
      setCreateTableForm((prev) =>
        prev.isBar === areaIsBar &&
        String(prev.area || '')
          .trim()
          .toUpperCase() === areaName.toUpperCase()
          ? {
            ...prev,
            area: ''
          }
          : prev
      );

      dispatch(
        openSnackbar({
          open: true,
          message: areaTables.length
            ? `${areaName} removed with ${areaTables.length} table${areaTables.length > 1 ? 's' : ''}`
            : `${areaName} removed from Quick Area`,
          variant: 'alert',
          alert: { color: 'success' },
          severity: 'success',
          close: true
        })
      );
      setDeleteAreaTarget(null);
    } catch (error) {
      dispatch(
        openSnackbar({
          open: true,
          message: error?.message || 'Failed to delete area',
          variant: 'alert',
          alert: { color: 'error' },
          severity: 'error',
          close: true
        })
      );
    }
  };

  const handleOpenCreateTable = () => {
    // Default to whichever section (Dining/Bar) is currently active on the Floor Management
    // tab, so opening "Create Table" from the Bar view defaults into Bar context — fixed
    // 2026-07-05, this used to always prefer Dining areas first regardless of which tab you
    // were viewing.
    const preferBar = selectedTableView === 'bar';
    const primaryAreas = preferBar ? quickBarAreas : quickDiningAreas;
    const secondaryAreas = preferBar ? quickDiningAreas : quickBarAreas;
    const usePrimary = primaryAreas.length > 0;
    const defaultArea = usePrimary ? primaryAreas[0] : (secondaryAreas[0] || '');
    const defaultIsBar = usePrimary ? preferBar : (secondaryAreas[0] ? !preferBar : preferBar);
    const identity = defaultArea ? getNextTableIdentity(tables, defaultArea, defaultIsBar) : null;

    setCreateTableForm({
      code: identity ? identity.code : '',
      name: identity ? identity.name : '',
      area: defaultArea,
      isBar: defaultIsBar,
      seats: 2,
      notes: ''
    });
    setLastSuggestedTableIdentity({
      code: identity ? identity.code : '',
      name: identity ? identity.name : ''
    });
    setNewQuickArea('');
    setCreateTableOpen(true);
  };

  const handleCreateTable = async () => {
    if (!isCreateTableValid) return;

    if (createTableConflict) {
      dispatch(
        openSnackbar({
          open: true,
          message: createTableConflict,
          variant: 'alert',
          alert: { color: 'warning' },
          severity: 'warning',
          close: true
        })
      );
      return;
    }

    try {
      await dispatch(
        createRestaurantTable({
          code: normalizedCreateTableCode,
          name: normalizedCreateTableName,
          area: normalizedCreateTableArea,
          isBar: Boolean(createTableForm.isBar),
          seats: Number(createTableForm.seats) || 1,
          notes: String(createTableForm.notes || '').trim(),
          assignedWaiters: createTableForm.assignedWaiters || []
        })
      ).unwrap();

      dispatch(
        openSnackbar({
          open: true,
          message: `${normalizedCreateTableName || 'Table'} created successfully`,
          variant: 'alert',
          alert: { color: 'success' },
          severity: 'success',
          close: true
        })
      );

      setCreateTableOpen(false);
      setCreateTableForm({ code: '', name: '', area: '', isBar: false, seats: 2, notes: '' });
      setLastSuggestedTableIdentity({ code: '', name: '' });
      setNewQuickArea('');
    } catch (error) {
      dispatch(
        openSnackbar({
          open: true,
          message: error?.message || 'Failed to create table',
          variant: 'alert',
          alert: { color: 'error' },
          severity: 'error',
          close: true
        })
      );
    }
  };

  const handleEditTable = (table) => {
    if (!table?.id) return;
    setEditTableForm({
      code: table.code || '',
      name: table.name || '',
      area: table.area || '',
      isBar: Boolean(table.isBar),
      seats: table.seats || 1,
      notes: table.notes || '',
      assignedWaiters: (table.assignedWaiters || []).map((waiter) => waiter.id)
    });
    setEditTableTarget(table);
  };

  const handleEditTableFieldChange = (field) => (event) => {
    const nextValue = event.target.value;
    setEditTableForm((prev) => ({
      ...prev,
      [field]: field === 'code' ? nextValue.toUpperCase() : nextValue
    }));
  };

  const normalizedEditTableCode = String(editTableForm.code || '').trim().toUpperCase();
  const normalizedEditTableName = String(editTableForm.name || '').trim();

  // Mirrors createTableConflict, but excludes the table being edited from the duplicate check —
  // otherwise a no-op save (or any edit that keeps the same code/name) would always "conflict"
  // with itself.
  const editTableConflict = useMemo(() => {
    if (!editTableTarget?.id) return null;
    if (!normalizedEditTableCode && !normalizedEditTableName) return null;

    const duplicateByCode = (tables || []).find(
      (table) =>
        table.id !== editTableTarget.id &&
        String(table?.code || '').trim().toUpperCase() === normalizedEditTableCode
    );
    if (normalizedEditTableCode && duplicateByCode) {
      return `Table code ${normalizedEditTableCode} already exists`;
    }

    const duplicateByName = (tables || []).find(
      (table) =>
        table.id !== editTableTarget.id &&
        String(table?.name || '').trim().toUpperCase() === normalizedEditTableName.toUpperCase()
    );
    if (normalizedEditTableName && duplicateByName) {
      return `Display name ${normalizedEditTableName} already exists`;
    }

    return null;
  }, [editTableTarget, normalizedEditTableCode, normalizedEditTableName, tables]);

  const isEditTableValid = Boolean(
    normalizedEditTableCode &&
    normalizedEditTableName &&
    !editTableConflict
  );

  const handleConfirmEditTable = async () => {
    if (!editTableTarget?.id || !isEditTableValid) return;

    try {
      await dispatch(
        updateRestaurantTable({
          id: editTableTarget.id,
          payload: {
            code: normalizedEditTableCode,
            name: normalizedEditTableName,
            // Seats optional on Edit too (Sinclairs point 55) — blank keeps the table's existing
            // value; server model still requires seats >= 1, so never send 0/blank.
            seats: Number(editTableForm.seats) || Number(editTableTarget.seats) || 1,
            notes: String(editTableForm.notes || '').trim(),
            assignedWaiters: editTableForm.assignedWaiters || []
          }
        })
      ).unwrap();

      dispatch(
        openSnackbar({
          open: true,
          message: `${normalizedEditTableName || 'Table'} updated successfully`,
          variant: 'alert',
          alert: { color: 'success' },
          severity: 'success',
          close: true
        })
      );
      setEditTableTarget(null);
    } catch (error) {
      dispatch(
        openSnackbar({
          open: true,
          message: error?.message || 'Failed to update table',
          variant: 'alert',
          alert: { color: 'error' },
          severity: 'error',
          close: true
        })
      );
    }
  };

  const handleDeleteTable = async (table) => {
    if (!table?.id) return;
    setDeleteTableTarget(table);
  };

  const handleConfirmDeleteTable = async () => {
    if (!deleteTableTarget?.id) return;

    try {
      await dispatch(deleteRestaurantTable(deleteTableTarget.id)).unwrap();

      if (selectedTableId === deleteTableTarget.id) {
        setSelectedTableId(null);
      }

      dispatch(
        openSnackbar({
          open: true,
          message: `${deleteTableTarget.name || 'Table'} deleted successfully`,
          variant: 'alert',
          alert: { color: 'success' },
          severity: 'success',
          close: true
        })
      );
      setDeleteTableTarget(null);
    } catch (error) {
      dispatch(
        openSnackbar({
          open: true,
          message: error?.message || 'Failed to delete table',
          variant: 'alert',
          alert: { color: 'error' },
          severity: 'error',
          close: true
        })
      );
    }
  };

  const availableTables = tables.filter((table) => table.status === 'Available').length;
  const occupiedTables = tables.filter((table) => table.status === 'Occupied').length;
  const reservedTables = tables.filter((table) => table.status === 'Reserved').length;
  const cleaningTables = tables.filter((table) => table.status === 'Cleaning').length;
  const liveRevenue = tables.reduce((sum, table) => sum + table.runningBill, 0);
  const reservationTable = tables.find((table) => table.id === reservationTarget) || null;
  const diningTables = useMemo(() => tables.filter((table) => !tableIsBar(table)), [tables]);
  const barTables = useMemo(() => tables.filter((table) => tableIsBar(table)), [tables]);
  // A waiter starts on their own tables, plus any table where the open order is theirs. With none
  // assigned they see every table. The cards and every count on the floor come from floorTables.
  const { me: myStaffId } = useTableWaiters(isWaiterRole);
  const [onlyMyTables, setOnlyMyTables] = useState(true);
  const myTableIds = useMemo(
    () => new Set(myStaffId ? tables.filter((table) => table.assignedWaiters?.some((waiter) => waiter.id === myStaffId)).map((table) => table.id) : []),
    [tables, myStaffId]
  );
  const myTables = useMemo(
    () =>
      myTableIds.size
        ? tables.filter((table) => myTableIds.has(table.id) || (tableOrders[table.id] || []).some((order) => order.waiter === myStaffId))
        : [],
    [tables, myTableIds, myStaffId, tableOrders]
  );
  const showingMyTables = onlyMyTables && myTableIds.size > 0;
  const floorTables = showingMyTables ? myTables : tables;

  // Channel Master (2026-11-22) — tables bucketed by their actual zone key (dine-in/bar/a custom
  // Channel Master zone) instead of just the old binary dining/bar split, so a custom zone pill
  // only shows tables assigned to it.
  const tablesByZoneKey = useMemo(() => {
    const map = {};
    floorTables.forEach((table) => {
      const zoneKey = resolveTableZoneKey(table);
      (map[zoneKey] || (map[zoneKey] = [])).push(table);
    });
    return map;
  }, [floorTables]);
  // Floor pill switcher (2026-11-22, fully generalized) — "Dine In"/"Bar" are seeded Channel Master
  // rows (see restaurantMasterController.js's getChannels auto-seed); "Event" is now JUST a third
  // seeded row with anyTable:true, not a hardcoded sentinel — any channel with anyTable:true behaves
  // the same way (selectable on any table, no zone filtering), generic for whatever channel that is.
  const floorViewPills = useMemo(() => {
    const source = channelMasters?.length ? channelMasters : [{ key: 'dine-in', name: 'Dine In', anyTable: false }, { key: 'bar', name: 'Bar', anyTable: false }];
    // Hidden channels (active:false, 2026-11-29) drop out of the pill switcher entirely — Channel
    // Master's own list still shows them (so they can be un-hidden), this is POS-side only.
    return source.filter((c) => c.active !== false).map((c) => ({
      key: c.key,
      label: c.name,
      anyTable: !!c.anyTable,
      emoji: c.key === 'dine-in' ? '🍽️' : c.key === 'bar' ? '🍸' : c.key === 'event' ? '🎉' : '🧾',
      color: c.key === 'dine-in' ? '#DE5A3D' : c.key === 'bar' ? '#0F766E' : c.key === 'event' ? '#D97706' : '#6366F1'
    }));
  }, [channelMasters]);
  // Hidden-channel fallback (2026-11-29) — selectedTableView defaults to 'dine-in' and otherwise only
  // changes when staff click a pill, so hiding the channel that's currently selected (or hiding
  // Dine In itself, the hardcoded default, before this ever ran) left the floor view silently stuck
  // filtering by a channel with no pill to show it was selected. Falls back to the first visible pill.
  useEffect(() => {
    if (floorViewPills.length && !floorViewPills.some((p) => p.key === selectedTableView)) {
      setSelectedTableView(floorViewPills[0].key);
    }
  }, [floorViewPills, selectedTableView]);
  // Sale Type label lookup (2026-11-23) — the order-header badge used to hardcode 'DINE-IN' as its
  // fallback for any orderType it didn't recognize, which showed 'DINE-IN' for custom Channel Master
  // sale types (e.g. a tenant-added "test" channel). Now it looks the real name up from Channel
  // Master first; take-away/delivery/room-service stay hardcoded since they're the 3 built-in order
  // types that are NOT Channel Master rows (see ChannelMaster.js's comment on the 5 built-ins).
  const channelNameByKey = useMemo(
    () => Object.fromEntries(channelMasters.map((c) => [c.key, c.name])),
    [channelMasters]
  );
  const getOrderTypeLabel = useCallback(
    (type) => {
      if (type === 'take-away') return 'TAKE-AWAY';
      if (type === 'delivery') return 'DELIVERY';
      if (type === 'room-service') return 'ROOM SERVICE';
      return (channelNameByKey[type] || 'Dine In').toUpperCase();
    },
    [channelNameByKey]
  );
  const activeChannelMeta = floorViewPills.find((p) => p.key === selectedTableView);
  const activeTableCollection = activeChannelMeta?.anyTable ? floorTables : (tablesByZoneKey[selectedTableView] || []);

  const statusCounts = useMemo(() => ({
    all: activeTableCollection.length,
    available: activeTableCollection.filter((t) => t.status === 'Available').length,
    occupied: activeTableCollection.filter((t) => t.status === 'Occupied').length,
    cleaning: activeTableCollection.filter((t) => t.status === 'Cleaning').length,
    reserved: activeTableCollection.filter((t) => t.status === 'Reserved').length
  }), [activeTableCollection]);

  const floorZones = useMemo(
    () => ['All', ...Array.from(new Set(activeTableCollection.map((table) => getFloorZone(table.area))))],
    [activeTableCollection]
  );

  const zoneCounts = useMemo(() => {
    const counts = { All: activeTableCollection.length };
    activeTableCollection.forEach((t) => {
      const z = getFloorZone(t.area);
      counts[z] = (counts[z] || 0) + 1;
    });
    return counts;
  }, [activeTableCollection]);
  const extractTableNumber = (table) =>
    extractTableIdentity(table?.code)?.number ?? extractTableIdentity(table?.name)?.number ?? 0;

  const visibleTables = useMemo(() => {
    return activeTableCollection
      .filter((table) => {
        const zoneMatch = selectedZone === 'All' ? true : getFloorZone(table.area) === selectedZone;
        const statusMatch = selectedStatus === 'All' ? true : table.status === selectedStatus;
        return zoneMatch && statusMatch;
      })
      .sort((a, b) => {
        const aBar = tableIsBar(a);
        const bBar = tableIsBar(b);
        if (aBar !== bBar) return aBar ? 1 : -1;

        // Group same-area tables together (2026-07-08 fix) — this used to compare only the
        // trailing number within the whole Dining/Bar bucket, so alternating which area you
        // created tables in (Indoor, Outdoor, Indoor, Outdoor, ...) interleaved them on the
        // floor grid (T1, OU1, T2, OU2) instead of clustering each area's own sequence together.
        const aArea = String(a?.area || '').trim().toUpperCase();
        const bArea = String(b?.area || '').trim().toUpperCase();
        if (aArea !== bArea) return aArea.localeCompare(bArea);

        return extractTableNumber(a) - extractTableNumber(b);
      });
  }, [activeTableCollection, selectedZone, selectedStatus]);
  const diningAreaOptions = useMemo(() => getUniqueAreas(tables, { includeBarAreas: false }), [tables]);
  const barAreaOptions = useMemo(() => getUniqueAreas(tables, { includeBarAreas: true }), [tables]);
  // customQuickAreas is { name, isBar }[] — filter by the explicit flag, not the area's text.
  const quickDiningAreas = useMemo(
    () => Array.from(new Set([...diningAreaOptions, ...customQuickAreas.filter((a) => !a.isBar).map((a) => a.name)])),
    [customQuickAreas, diningAreaOptions]
  );
  const quickBarAreas = useMemo(
    () => Array.from(new Set([...barAreaOptions, ...customQuickAreas.filter((a) => a.isBar).map((a) => a.name)])),
    [barAreaOptions, customQuickAreas]
  );
  // isBar scopes the match — "Indoor" under Dining and "Indoor" under Bar are two distinct
  // areas now, so deleting one must never touch tables belonging to the other.
  const getTablesForArea = useCallback(
    (areaName, isBar) =>
      tables.filter(
        (table) =>
          tableIsBar(table) === isBar &&
          String(table?.area || '')
            .trim()
            .toUpperCase() ===
          String(areaName || '')
            .trim()
            .toUpperCase()
      ),
    [tables]
  );
  const posDineInTables = useMemo(() => tables.filter((table) => tableOrders[table.id]?.length), [tableOrders, tables]);
  const activeOrderType = isPosRoute ? posOrderType : 'dine-in';
  const activeStandaloneOrder = activeOrderType === 'dine-in' ? null : standaloneOrders[activeOrderType];
  const activeSelectedTable =
    activeOrderType === 'dine-in'
      ? selectedTable || {
        id: '',
        name: 'Select Table',
        area: 'POS',
        status: 'Available',
        seats: 99,
        guests: 1,
        startedAt: new Date().toISOString()
      }
      : {
        id: `POS-${activeOrderType}`,
        name: activeOrderType === 'bar' ? 'BAR' : activeOrderType === 'take-away' ? 'Take Away' : 'Delivery',
        area: 'POS',
        status: 'Occupied',
        seats: 99,
        guests: activeStandaloneOrder?.guests || 1,
        startedAt: activeStandaloneOrder?.startedAt
      };
  const activeDineInTableId =
    activeOrderType === 'dine-in'
      ? selectedTableId || location.state?.selectedTableId || activeSelectedTable?.id || currentOrder?.tableId || null
      : null;
  const activeCurrentOrder = activeOrderType === 'dine-in' ? currentOrder : activeStandaloneOrder;
  const activeAssignedWaiter = useMemo(() => {
    if (!activeCurrentOrder) return waiterDisplayFallback;

    const matchedWaiter = waiters.find((entry) => entry.id === activeCurrentOrder?.waiter);
    if (matchedWaiter) return matchedWaiter;

    if (activeCurrentOrder?.waiterName) {
      return {
        id: activeCurrentOrder?.waiter || '',
        name: activeCurrentOrder.waiterName,
        role: 'Waiter',
        avatar: String(activeCurrentOrder.waiterName)
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0).toUpperCase())
          .join('')
      };
    }

    return waiterDisplayFallback;
  }, [activeCurrentOrder, waiters, waiterDisplayFallback]);
  const activeOrderItems = useMemo(() => {
    if (activeOrderType === 'dine-in') return selectedOrderItems;
    const orderItems = activeStandaloneOrder?.items || [];
    return orderItems.map((item) => {
      const menuItem = menuItemsCatalog.find((entry) => entry.id === item.itemId);
      const cartKey = orderLineKey(item);
      // Live master price on reprint (2026-09-02) — same reasoning/guard as
      // useRestaurantFloor.js's deriveOrderItemsView (the dine-in equivalent of this branch):
      // an unsettled standalone order (take-away/delivery/room-service/bar) should reflect the
      // menu's CURRENT price for a plain line, but a selectedUom/rateLabel line's unitPrice is a
      // deliberately different, already-correct derived amount that must not be overridden by the
      // catalog's plain base price.
      const unitPrice = (!item.selectedUom && !item.rateLabel && !isHappyHourLine(item) && menuItem?.price != null)
        ? menuItem.price
        : (item.unitPrice ?? menuItem?.price ?? 0);
      // Single Item Cancel (2026-08-10) — a cancelled line contributes 0 to activeOrderTotal
      // below, same convention as useRestaurantFloor.js's selectedOrderItems (dine-in) memo.
      const isCancelled = item.status === 'cancelled';
      return {
        ...item,
        cartKey,
        name: item.name || menuItem?.name || 'Unknown Item',
        shortName: item.shortName || menuItem?.shortName || '',
        price: unitPrice,
        lineTotal: isCancelled ? 0 : unitPrice * item.quantity,
        hsn: menuItem?.hsn || '',
        category: item.category || menuItem?.category || '',
        dietaryType: item.dietaryType || menuItem?.dietaryType || '',
        isVeg: item.isVeg != null ? item.isVeg : (menuItem?.isVeg != null ? menuItem.isVeg : (menuItem?.dietaryType === 'veg' || menuItem?.type === 'veg' || String(menuItem?.foodType || '').toLowerCase() === 'veg')),
        type: item.type || menuItem?.type || '',
        foodType: item.foodType || menuItem?.foodType || '',
        // item.kotStation (Open Item lines only) is a raw PrintStation id — resolve it against
        // the catalog, same pattern useRestaurantFloor.js's selectedOrderItems memo uses. A
        // catalog item's station always comes live from its MenuItem join instead.
        kotStation: item.isOpenItem
          ? (printStationsCatalog.find((s) => (s.id || s._id) === item.kotStation) || null)
          : (menuItem?.kotStation || null)
      };
    });
  }, [activeOrderType, activeStandaloneOrder, menuItemsCatalog, printStationsCatalog, selectedOrderItems]);
  // Only orders that have a kitchen ticket are truly "confirmed" KOTs.
  // Draft orders (items added but not yet sent to kitchen) must not appear
  // in Edit / Cancel / Print KOT dialogs or on the bill.
  const separateBarBill = printConfig?.separateBarBillEnabled === true;
  const gateNeeded = separateBarBill && activeOrderType === 'dine-in';
  // What was already printed or numbered for each bill of this table (server: billDraft.parts).
  const partDrafts = activeSelectedTable?.billDraft?.parts || {};
  const partDraft = billGate?.part ? partDrafts[billGate.part] || null : null;
  // Before payment opens, a table with both food and liquor is divided and staff pick the bill to take.
  useEffect(() => {
    if (!paymentOpen) {
      // The paid receipt still needs the part that was billed.
      if (billGate && !paymentResult) setBillGate(null);
      return;
    }
    if (!gateNeeded || !activeDineInTableId || billGate?.tableId === activeDineInTableId) return;
    const tableId = activeDineInTableId;
    setBillGate({ tableId, ready: false });
    separateTableBills(tableId)
      .then(async (parts) => {
        await dispatch(refreshRestaurantOperations()).unwrap();
        const both = parts.food.orderIds.length > 0 && parts.bar.orderIds.length > 0;
        // One part is left: if its bill was already printed, it carries on under that bill's number.
        // A lone BAR part always keeps part='bar' even when never printed — dropping to the whole
        // bill would draw it off the restaurant series instead of the bar series (dining table's
        // drinks after the food bill is paid). A lone food part needs no part: the whole-bill
        // flow already numbers it from the restaurant series.
        const lone = parts.food.orderIds.length ? 'food' : parts.bar.orderIds.length ? 'bar' : '';
        if (!both) setBillGate({ tableId, ready: true, ...(lone && (lone === 'bar' || partDrafts[lone]?.billNo) ? { parts, part: lone } : {}) });
        else setBillGate({ tableId, parts, choosing: true });
      })
      .catch((error) => {
        setPaymentOpen(false);
        dispatch(openSnackbar({ open: true, message: error?.message || 'Could not prepare the bill', variant: 'alert', alert: { color: 'error' }, close: true }));
      });
  }, [paymentOpen, paymentResult, gateNeeded, activeDineInTableId, billGate, dispatch]);

  const confirmedOrderIdSet = useMemo(
    () =>
      new Set(
        (kitchenTickets || [])
          .map((t) => (t.order && typeof t.order === 'object' ? t.order._id || t.order.id : t.order))
          .filter(Boolean)
      ),
    [kitchenTickets]
  );

  // Compact KOT: whether this is the table's second KOT or later ("Running Table"). Each KOT round of a
  // table is its own order. `orderNo` may list several (a merged reprint).
  const resolveKotRound = (tableId, orderNo) => {
    const rounds = (tableOrders[tableId] || [])
      .filter((o) => o.items?.length)
      .sort((a, b) => new Date(a.createdAt || a.startedAt || 0) - new Date(b.createdAt || b.startedAt || 0));
    const wanted = String(orderNo || '').split(', ');
    let places = rounds.map((o, i) => (wanted.includes(o.orderNo) ? i + 1 : 0)).filter(Boolean);
    // An order that is not in the list yet is the next round.
    if (!places.length) places = [Math.max(rounds.length, 1)];
    return { running: Math.max(...places) > 1 };
  };

  const confirmedTableOrders = useMemo(() => {
    const result = {};
    Object.entries(tableOrders).forEach(([tid, orders]) => {
      const confirmed = orders.filter((o) => confirmedOrderIdSet.has(o.id || o._id));
      if (confirmed.length) result[tid] = confirmed;
    });
    return result;
  }, [tableOrders, confirmedOrderIdSet]);

  const ordersOnBill = useCallback(
    (tableId) => {
      const all = tableId ? confirmedTableOrders[tableId] || [] : [];
      if (!billGate?.part || billGate.tableId !== tableId) return all;
      const wanted = new Set(billGate.parts[billGate.part].orderIds.map(String));
      return all.filter((order) => wanted.has(String(order.id || order._id)));
    },
    [confirmedTableOrders, billGate]
  );

  const activeBillingItems = useMemo(() => {
    // Single Item Cancel (2026-08-10) — a cancelled item was never collected and must be ABSENT
    // from the bill entirely (agent.md §8 — absent, not a zeroed-out line), not just excluded
    // from the total. Applies to both branches below.
    if (activeOrderType !== 'dine-in') return activeOrderItems.filter((item) => item.status !== 'cancelled');

    // Only include items from confirmed KOTs (orders with a kitchen ticket).
    // Draft items that haven't been sent to kitchen must not appear on the bill.
    const billingOrders = ordersOnBill(activeDineInTableId);
    return billingOrders.flatMap((order) =>
      (order.items || [])
        .filter((item) => item.status !== 'cancelled')
        .map((item) => {
        const menuItem = menuItemsCatalog.find((entry) => entry.id === item.itemId);
        // Live master price on reprint (2026-09-02) — this feeds the actual dine-in bill print
        // payload (billReceiptType 'bill'), for orders confirmed via KOT but not yet checked out/
        // paid — same guard as deriveOrderItemsView/activeOrderItems above (plain lines only; a
        // selectedUom/rateLabel line keeps its own already-correct derived price).
        const price = (!item.selectedUom && !item.rateLabel && !isHappyHourLine(item) && menuItem?.price != null)
          ? menuItem.price
          : Number(item.unitPrice ?? item.price ?? menuItem?.price ?? 0) || 0;
        const quantity = Number(item.quantity) || 0;

        return {
          ...item,
          name: item.name || menuItem?.name || 'Unknown Item',
          price,
          quantity,
          lineTotal: price * quantity,
          hsn: item.hsn || menuItem?.hsn || '',
          category: menuItem?.category || item.category || '',
          // item.kotStation (Open Item lines only) is the raw PrintStation id straight off the
          // saved order — resolve it, same as selectedOrderItems/activeOrderItems above. A
          // catalog item's station always comes live from its MenuItem join instead.
          kotStation: item.isOpenItem
            ? (printStationsCatalog.find((s) => (s.id || s._id) === item.kotStation) || null)
            : (menuItem?.kotStation || null),
          sourceOrderNo: order.orderNo || '',
          sourceTableName: order.mergedFromTableName || order.tableName || activeSelectedTable?.name || ''
        };
      })
    );
  }, [activeDineInTableId, activeOrderItems, activeOrderType, activeSelectedTable?.name, menuItemsCatalog, printStationsCatalog, ordersOnBill]);
  const activeOrderTotal = useMemo(() => activeOrderItems.reduce((sum, item) => sum + item.lineTotal, 0), [activeOrderItems]);
  // Split Bill "By People" total (2026-10-02) — activeOrderTotal above is ONE order only (the latest
  // KOT: currentOrder), so with 2+ KOTs on a table the Table subtotal / equal split missed the other
  // KOTs. The bill itself and Split Bill's By Items mode already cover every confirmed KOT of the
  // table via activeBillingItems, so the By People total must come from the same list.
  const activeSplitTotal = useMemo(
    () => activeBillingItems.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0),
    [activeBillingItems]
  );
  const activeSplitPreview = useMemo(
    () => ({
      people: Math.ceil(activeOrderTotal / Math.max(activeCurrentOrder?.guests || 1, 1)),
      items: activeOrderItems.map((item) => ({ ...item, splitValue: item.lineTotal }))
    }),
    [activeCurrentOrder, activeOrderItems, activeOrderTotal]
  );
  // isBarShop tenants have no table context (no `tableIsBar` match) and never use the `'bar'`
  // orderType — their whole catalog is bar-category items, so without this they'd be stripped
  // from the tenant's own Take Away page by the filter below. Scoped to non-dine-in only, same
  // as the KOT-skip fix in brain.md §17.0.1, so a combined restaurant+bar-shop tenant's dine-in
  // tables keep the normal strict split.
  const isActiveBarContext = activeOrderType === 'bar' || tableIsBar(activeSelectedTable) || (isBarShop && activeOrderType !== 'dine-in');
  // Tenant-controlled: some clients want Bar-category items orderable from regular Dine-in
  // tables too (not just tables/orders explicitly flagged as Bar). Off by default so existing
  // tenants keep today's strict dining/bar separation until a super admin opts them in.
  const dineInBarMenuEnabled = !!(printConfig?.dineInBarMenuEnabled);
  // Transfer targets (2026-10-01) — when "Bar Menu in Dine-in" is OFF the Bar and Restaurant sides
  // are kept separate (menus, tax, bill sequence), so item/KOT/table transfer must only offer
  // tables of the SAME kind as the source. Unchanged (all tables) when the switch is on, or when the
  // source table is unknown.
  const sameKindTransferTargets = (sourceTable, list) => (
    dineInBarMenuEnabled || !sourceTable
      ? list
      : list.filter((t) => tableIsBar(t) === tableIsBar(sourceTable))
  );
  // Tenant-controlled: the reverse direction — whether a Bar table/order can also see the
  // regular Dining-category items. Defaults to TRUE (unlike the flag above) because Bar has
  // always shown both dining and bar items unconditionally; this only lets a super admin
  // restrict a Bar table down to bar-only items for clients who want a strict split both ways.
  const barDineInMenuEnabled = printConfig?.barDineInMenuEnabled ?? true;
  // Tenant-controlled: whether Take Away/Delivery orders can also see Bar-category items. Off
  // by default, same opt-in reasoning as dineInBarMenuEnabled above — existing tenants keep
  // today's strict split (bar items hidden from the takeaway counter) until opted in.
  const takeawayBarMenuEnabled = !!(printConfig?.takeawayBarMenuEnabled);
  const displayMenuItems = useMemo(() => {
    if (isActiveBarContext) {
      return barDineInMenuEnabled ? filteredMenuItems : filteredMenuItems.filter((item) => isBarCategoryValue(item.category));
    }
    // Room Service: a guest can order anything to their room, bar included — never filtered
    // (agent.md §8: this was previously silently dropping bar items from room-service orders).
    if (activeOrderType === 'room-service') return filteredMenuItems;
    return ((activeOrderType === 'dine-in' && dineInBarMenuEnabled) || takeawayBarMenuEnabled)
      ? filteredMenuItems
      : filteredMenuItems.filter((item) => !isBarCategoryValue(item.category));
  }, [filteredMenuItems, isActiveBarContext, barDineInMenuEnabled, activeOrderType, dineInBarMenuEnabled, takeawayBarMenuEnabled]);
  const displayMenuCategories = useMemo(() => {
    if (isActiveBarContext) {
      return barDineInMenuEnabled ? menuCategories : menuCategories.filter((cat) => isBarCategoryValue(cat.label));
    }
    if (activeOrderType === 'room-service') return menuCategories;
    return ((activeOrderType === 'dine-in' && dineInBarMenuEnabled) || takeawayBarMenuEnabled)
      ? menuCategories
      : menuCategories.filter((cat) => !isBarCategoryValue(cat.label));
  }, [menuCategories, isActiveBarContext, barDineInMenuEnabled, activeOrderType, dineInBarMenuEnabled, takeawayBarMenuEnabled]);

  const splitBillCount = Math.max(1, Number(splitConfig.billCount) || 1);
  const splitTaxes = computeRestaurantTax(
    activeBillingItems.map((i) => ({ itemId: i.itemId, category: i.category, amount: i.lineTotal })),
    undefined,
    menuItemsCatalog,
    gstRegistered,
    vatRegistered
  );
  const splitRawTotal = activeBillingItems.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0);
  const itemTaxRate = splitRawTotal > 0 ? splitTaxes.tax / splitRawTotal : 0;
  const activeSplitGst = splitTaxes.splitGst;
  // Split Bill uses the table's real tax rate from the server (items can have their own Stock Group
  // rate), so the printed and the saved tax are the same. null while loading or after a failure.
  const [serverSplitRate, setServerSplitRate] = useState(null);
  const splitRateOrderId = splitConfig.open ? activeCurrentOrder?.id : null;
  const splitRateItemsKey = splitConfig.open ? activeBillingItems.map((i) => `${i.itemId}:${i.lineTotal}`).join('|') : '';
  useEffect(() => {
    setServerSplitRate(null);
    if (!splitRateOrderId) return undefined;
    let cancelled = false;
    fetchSplitTaxRate(splitRateOrderId)
      .then((rate) => { if (!cancelled) setServerSplitRate(rate); })
      .catch(() => {
        if (!cancelled) dispatch(openSnackbar({ open: true, message: 'Could not load the tax rate. Close Split Bill and open it again.', variant: 'alert', alert: { color: 'error' } }));
      });
    return () => { cancelled = true; };
  }, [splitRateOrderId, splitRateItemsKey, dispatch]);
  const activeTaxRate = serverSplitRate ?? itemTaxRate;
  const activeTaxLabel = activeTaxRate > 0 ? `${activeSplitGst ? 'GST' : splitTaxes.vat > 0 && !splitTaxes.gst ? 'VAT' : 'Tax'} (${+(activeTaxRate * 100).toFixed(2)}%)` : '';

  // Post to Room in Split Bill (2026-08-16) — same checked-in-guest room picker
  // ProcessPaymentDialog.jsx already uses for its own Post to Room/split-leg-room flow. Fetched
  // here (the dialog is presentational, no direct API calls) whenever the Split Bill dialog is
  // open on a hotel-module tenant, not gated behind a specific leg being set to 'room' first —
  // this dialog can have several bills, any of which might pick Post to Room, so the list needs
  // to be ready before the first one does.
  const [splitHotelBookings, setSplitHotelBookings] = useState([]);
  const [loadingSplitHotelBookings, setLoadingSplitHotelBookings] = useState(false);
  useEffect(() => {
    if (!splitConfig.open || !hasHotelModule) return;
    setLoadingSplitHotelBookings(true);
    fetchCheckedInBookings()
      .then(setSplitHotelBookings)
      .catch(() => setSplitHotelBookings([]))
      .finally(() => setLoadingSplitHotelBookings(false));
  }, [splitConfig.open, hasHotelModule]);
  const normalizedSplitBills = useMemo(
    () =>
      Array.from({ length: splitBillCount }, (_, index) => {
        const savedBill = splitConfig.splitBills?.[index] || {};
        const type = savedBill.type === 'company' ? 'company' : 'individual';
        return {
          type,
          customLabel: savedBill.customLabel || '',
          custName: savedBill.custName || '',
          customerPhone: savedBill.customerPhone || '',
          includeTax: savedBill.includeTax !== false,
          subtotal: savedBill.subtotal ?? '',
          companyName: savedBill.companyName || '',
          gstin: savedBill.gstin || '',
          billingAddress: savedBill.billingAddress || '',
          billingState: savedBill.billingState || '',
          billingStateCode: savedBill.billingStateCode || '',
          billingPincode: savedBill.billingPincode || '',
          paymentMethod: savedBill.paymentMethod || 'cash',
          discountPercent: Number(savedBill.discountPercent) || 0,
          discountReason: savedBill.discountReason || '',
          splitPayments: savedBill.splitPayments?.length ? savedBill.splitPayments : defaultSplitLegs(),
          // Per-bill payment reference details (2026-08-11) — only the fields matching
          // paymentMethod are meaningful/sent; mirrors HotelBillingDialog's per-method field set.
          chequeNo: savedBill.chequeNo || '',
          chequeDate: savedBill.chequeDate || '',
          chequeBankName: savedBill.chequeBankName || '',
          bankTransferBankName: savedBill.bankTransferBankName || '',
          bankTransferUtrId: savedBill.bankTransferUtrId || '',
          upiTransactionId: savedBill.upiTransactionId || '',
          upiApp: savedBill.upiApp || '',
          cardNo: savedBill.cardNo || '',
          cardUtrId: savedBill.cardUtrId || '',
          // Post to Room (2026-08-16) — mirrors the Bank Transfer/UPI/Card per-method field
          // convention above; hotelRoomNumber/hotelGuestName are display-only, denormalized from
          // the picked booking at selection time so the on-screen chip/receipt don't need to
          // re-look-up the booking.
          hotelBookingId: savedBill.hotelBookingId || '',
          hotelRoomNumber: savedBill.hotelRoomNumber || '',
          hotelGuestName: savedBill.hotelGuestName || '',
        };
      }),
    [splitBillCount, splitConfig.splitBills]
  );
  const normalizedItemAssignments = useMemo(
    () =>
      activeBillingItems.reduce((acc, item, index) => {
        const key = getSplitItemKey(item, index);
        const savedAssignment = Number(splitConfig.itemAssignments?.[key]);
        acc[key] = Number.isInteger(savedAssignment) && savedAssignment >= 0 && savedAssignment < splitBillCount ? savedAssignment : 0;
        return acc;
      }, {}),
    [activeBillingItems, splitBillCount, splitConfig.itemAssignments]
  );
  const activePeopleSplitBills = useMemo(
    () =>
      normalizedSplitBills.map((bill, index) => {
        const subtotal = Math.max(0, Number(bill.subtotal) || 0);
        const discountAmt = bill.discountPercent > 0
          ? Math.round(subtotal * Math.min(bill.discountPercent, 100) / 100 * 100) / 100
          : 0;
        const postDiscount = Math.max(0, subtotal - discountAmt);
        const tax = bill.includeTax ? Math.round(postDiscount * activeTaxRate * 100) / 100 : 0;
        const grandTotal = postDiscount + tax;
        const grandTotalRounded = Math.round(grandTotal);
        const baseLabel = `${bill.type === 'company' ? 'Company' : 'Individual'} Bill ${index + 1}`;

        return {
          id: `bill-${index + 1}`,
          ...bill,
          label: bill.customLabel.trim() || baseLabel,
          subtotal,
          discountAmt,
          postDiscount,
          tax,
          grandTotal,
          grandTotalRounded,
          roundOff: +(grandTotalRounded - grandTotal).toFixed(2)
        };
      }),
    [activeTaxRate, normalizedSplitBills]
  );
  const activeItemSplitBills = useMemo(
    () =>
      normalizedSplitBills.map((bill, index) => {
        const items = activeBillingItems.filter((item, itemIndex) => normalizedItemAssignments[getSplitItemKey(item, itemIndex)] === index);
        const subtotal = items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);
        const discountAmt = bill.discountPercent > 0
          ? Math.round(subtotal * Math.min(bill.discountPercent, 100) / 100 * 100) / 100
          : 0;
        const postDiscount = Math.max(0, subtotal - discountAmt);
        const tax = bill.includeTax ? Math.round(postDiscount * activeTaxRate * 100) / 100 : 0;
        const grandTotal = postDiscount + tax;
        const grandTotalRounded = Math.round(grandTotal);
        const baseLabel = `${bill.type === 'company' ? 'Company' : 'Individual'} Bill ${index + 1}`;

        return {
          id: `bill-${index + 1}`,
          ...bill,
          label: bill.customLabel.trim() || baseLabel,
          items,
          subtotal,
          discountAmt,
          postDiscount,
          tax,
          grandTotal,
          grandTotalRounded,
          roundOff: +(grandTotalRounded - grandTotal).toFixed(2)
        };
      }),
    [activeBillingItems, activeTaxRate, normalizedItemAssignments, normalizedSplitBills]
  );
  const peopleSplitRemaining = useMemo(
    () => Math.round((activeSplitTotal - activePeopleSplitBills.reduce((sum, bill) => sum + bill.subtotal, 0)) * 100) / 100,
    [activeSplitTotal, activePeopleSplitBills]
  );
  // Why the split cannot be printed, paid or completed yet; '' when it can.
  const splitProblem = (() => {
    if (serverSplitRate === null) return 'The tax rate is not loaded yet. Try again in a moment.';
    const bills = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;
    if (splitConfig.mode !== 'items' && Math.abs(peopleSplitRemaining) >= 0.005) {
      return peopleSplitRemaining > 0
        ? `Rs ${peopleSplitRemaining.toFixed(2)} is not in any bill. Split the full amount first.`
        : `The bills are Rs ${Math.abs(peopleSplitRemaining).toFixed(2)} more than the table total.`;
    }
    const emptyIndex = bills.findIndex((bill) => !(bill.subtotal > 0));
    if (emptyIndex >= 0) return `Bill ${emptyIndex + 1} is empty. Give it an amount or an item, or reduce the number of bills.`;
    if (printConfig?.discountReasonMandatory) {
      const noReason = bills.findIndex((bill) => bill.discountAmt > 0 && !bill.discountReason.trim());
      if (noReason >= 0) return `Enter the discount reason for Bill ${noReason + 1}.`;
    }
    return '';
  })();
  const showSplitWarning = (message) => dispatch(openSnackbar({ open: true, message, variant: 'alert', alert: { color: 'warning' } }));
  // Bug 7: a printed or paid bill must keep the amount on the guest's copy.
  const isSplitBillFixed = (index) => splitPrintedBills.has(index) || splitPaidBills.has(index);
  const hasFixedSplitBill = splitPrintedBills.size > 0 || splitPaidBills.size > 0;
  const activeCompanyBillDetails = useMemo(() => {
    const companyBill = normalizedSplitBills.find(
      (bill) => bill.type === 'company' && (bill.companyName.trim() || bill.gstin.trim() || bill.billingAddress.trim())
    );

    if (!companyBill) return null;

    return {
      enabled: true,
      companyName: companyBill.companyName.trim(),
      gstin: companyBill.gstin.trim(),
      billingAddress: companyBill.billingAddress.trim(),
      billingState: companyBill.billingState.trim(),
      billingStateCode: companyBill.billingStateCode.trim(),
      billingPincode: companyBill.billingPincode.trim()
    };
  }, [normalizedSplitBills]);
  const updateSplitConfigState = useCallback(
    (patch) => {
      setSplitConfig((prev) => ({
        ...prev,
        ...patch
      }));
    },
    [setSplitConfig]
  );
  // Closing no longer blocks mid-progress (2026-08-12, brain.md §65 follow-up) — the split
  // session (printed bills, drawn bill numbers, paid status) is now saved to the table as it
  // happens (see the splitBillSession save effect below), so staff can safely close and come
  // back later; reopening Split Bill on this table resumes exactly where they left off instead
  // of losing already-printed bill numbers, which is what the old warning was guarding against.
  //
  // Redirect back to the Table Dashboard on close (2026-08-13, agent.md) — Split Bill sets
  // selectedTableId when it opens (both the action menu's 'split-bill' action and the direct-
  // click bypass fix in handleTableSelect above go through resumeOrStartSplitBill, which does
  // this), and a non-null selectedTableId is what flips this page into its single-table "Order
  // Panel" layout (showOrderFlow, further down). Previously only the SUCCESSFUL "Complete Order
  // & Checkout" path (handleCompleteSplitOrder) cleared selectedTableId and navigated back
  // afterward — closing mid-progress via this X/backdrop handler left staff staring at the Order
  // Panel underneath with no dialog open, which reads as a dead end rather than the "safely
  // closed, come back later" behavior the comment above promises. Skipped on the POS route
  // (isPosRoute) — there the order panel is always shown alongside the grid regardless of
  // selectedTableId, so there's no "stuck on the wrong page" state to escape.
  const closeSplitDialog = useCallback(() => {
    updateSplitConfigState({ open: false });
    if (!isPosRoute) {
      setSelectedTableId(null);
      navigate(backRoute, { replace: true, state: {} });
    }
  }, [updateSplitConfigState, isPosRoute, navigate, backRoute]);
  const updateSplitBill = useCallback(
    (billIndex, patch) => {
      let nextBills = normalizedSplitBills.map((bill, index) => (index === billIndex ? { ...bill, ...patch } : bill));
      if ('subtotal' in patch && nextBills.length > 1 && billIndex < nextBills.length - 1 && !isSplitBillFixed(nextBills.length - 1)) {
        const allocatedExceptLast = nextBills.slice(0, nextBills.length - 1).reduce((sum, bill) => sum + Math.max(0, Number(bill.subtotal) || 0), 0);
        const remaining = Math.max(0, +(activeSplitTotal - allocatedExceptLast).toFixed(2));
        nextBills = nextBills.map((bill, index) => (index === nextBills.length - 1 ? { ...bill, subtotal: remaining } : bill));
      }
      updateSplitConfigState({ splitBills: nextBills });
    },
    [normalizedSplitBills, updateSplitConfigState, activeSplitTotal, splitPrintedBills, splitPaidBills] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const updateSplitItemAssignment = useCallback(
    (itemKey, billIndex) => {
      if (isSplitBillFixed(billIndex) || isSplitBillFixed(normalizedItemAssignments[itemKey])) {
        showSplitWarning('Items of a printed or paid bill cannot be moved.');
        return;
      }
      updateSplitConfigState({
        itemAssignments: {
          ...normalizedItemAssignments,
          [itemKey]: billIndex
        }
      });
    },
    [normalizedItemAssignments, updateSplitConfigState, splitPrintedBills, splitPaidBills] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const handleSplitBillCountChange = useCallback(
    (event) => {
      const nextValue = event.target.value;

      if (hasFixedSplitBill) {
        showSplitWarning('The number of bills cannot change after a bill is printed or paid.');
        return;
      }

      if (nextValue === '') {
        updateSplitConfigState({ billCount: '' });
        return;
      }

      const parsedValue = Number(nextValue);
      if (!Number.isFinite(parsedValue)) return;

      const newCount = Math.max(1, Math.min(20, parsedValue));
      const equalShare = newCount > 0 ? +(activeSplitTotal / newCount).toFixed(2) : 0;
      const updatedSplitBills = Array.from({ length: newCount }, (_, i) => {
        const existing = splitConfig.splitBills?.[i] || {};
        const lastShare = +(activeSplitTotal - equalShare * (newCount - 1)).toFixed(2);
        return { ...existing, subtotal: i === newCount - 1 ? lastShare : equalShare };
      });
      updateSplitConfigState({ billCount: newCount, splitBills: updatedSplitBills });
    },
    [updateSplitConfigState, activeSplitTotal, splitConfig.splitBills, hasFixedSplitBill] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const handleSplitBillCountBlur = useCallback(() => {
    updateSplitConfigState({ billCount: splitBillCount });
  }, [splitBillCount, updateSplitConfigState]);
  const activeKitchenKey = activeOrderType === 'dine-in' ? activeDineInTableId || activeSelectedTable?.id : `POS-${activeOrderType}`;
  const activeKitchenKeys = useMemo(
    () =>
      activeOrderType === 'dine-in'
        ? [activeDineInTableId, selectedTableId, activeSelectedTable?.id, activeCurrentOrder?.tableId].filter(Boolean)
        : [activeKitchenKey],
    [activeCurrentOrder?.tableId, activeDineInTableId, activeKitchenKey, activeOrderType, activeSelectedTable?.id, selectedTableId]
  );
  const activeKitchenKeySet = useMemo(() => Array.from(new Set([activeKitchenKey, ...activeKitchenKeys].filter(Boolean))), [activeKitchenKey, activeKitchenKeys]);
  // Pax Mandatory on KOT (2026-10-02) — "Enter Pax" is for the FIRST KOT of an occupancy only. The
  // in-memory paxConfirmedTableIds flag is lost when this screen unmounts (Send KOT navigates back
  // to /table), so the 2nd KOT re-asked. A table that already has an open order with a kitchen
  // ticket has had its KOT sent, so Pax was already captured. tableOrders drops completed/cancelled
  // orders, so after checkout the next guest on the same table is asked again.
  const hasKotSentForActiveTable = activeOrderType === 'dine-in'
    && activeKitchenKeys.some((key) => (confirmedTableOrders[key]?.length || 0) > 0);
  const latestActiveTicket = useMemo(() => {
    if (activeOrderType !== 'dine-in') return null;

    return (
      (kitchenTickets || [])
        .filter((ticket) => activeKitchenKeys.includes(ticket.tableId))
        .sort((left, right) => new Date(right.sentAt || 0).getTime() - new Date(left.sentAt || 0).getTime())[0] || null
    );
  }, [activeKitchenKeys, activeOrderType, kitchenTickets]);
  const hasActiveKitchenTicket = useMemo(
    () =>
      activeOrderType === 'dine-in'
        ? Boolean(latestActiveTicket)
        : ['cooking', 'ready', 'served'].includes(tableStatuses[activeKitchenKey] || ''),
    [activeKitchenKey, activeOrderType, latestActiveTicket, tableStatuses]
  );
  const hasExplicitKotReset = useMemo(
    () => activeKitchenKeySet.some((key) => confirmedOrders[key] === false || kotEnabledKeys[key] === false),
    [activeKitchenKeySet, confirmedOrders, kotEnabledKeys]
  );
  const isCurrentKotConfirmed =
    activeKitchenKeySet.some((key) => Boolean(kotEnabledKeys[key]) || Boolean(confirmedOrders[key])) ||
    (hasActiveKitchenTicket && !hasExplicitKotReset);
  const hasPrintedKotForActiveOrder =
    activeKitchenKeys.some((key) => Boolean(printedKotKeys[key])) || hasActiveKitchenTicket;
  const activeKotPrintItems = useMemo(() => {
    if (activeOrderType !== 'dine-in') {
      return activeOrderItems;
    }

    const currentOrderId = activeCurrentOrder?.id || activeCurrentOrder?._id || null;
    const snapshotOrderId = printedKotSnapshotOrderIds[activeKitchenKey];
    // Only trust the snapshot if it was captured against THIS SAME order (e.g. direct-edit
    // mode adding more items to an already-ticketed order). A fresh new round is a fresh
    // order — nothing to diff against, so its own items ARE what's new.
    const previousItems = (snapshotOrderId && snapshotOrderId === currentOrderId)
      ? (printedKotSnapshots[activeKitchenKey] || [])
      : [];
    if (!previousItems.length) {
      return activeOrderItems;
    }

    // By line, not by itemId: one item can be on two lines (rate option, Happy Hour price).
    const byLine = (list) =>
      list.reduce((acc, item) => {
        const key = item.cartKey || item.itemId;
        acc[key] = acc[key] ? { ...item, quantity: (Number(acc[key].quantity) || 0) + (Number(item.quantity) || 0) } : item;
        return acc;
      }, {});
    const previousById = byLine(previousItems);
    const currentById = byLine(activeOrderItems);

    return Array.from(new Set([...Object.keys(previousById), ...Object.keys(currentById)]))
      .map((itemId) => {
        const previousItem = previousById[itemId];
        const currentItem = currentById[itemId];
        const previousQty = Number(previousItem?.quantity) || 0;
        const currentQty = Number(currentItem?.quantity) || 0;
        const quantityDelta = currentQty - previousQty;

        if (!quantityDelta) return null;

        const sourceItem = currentItem || previousItem;
        if (!sourceItem) return null;

        const price = Number(sourceItem.price ?? sourceItem.unitPrice ?? previousItem?.price ?? previousItem?.unitPrice ?? 0) || 0;

        return {
          ...sourceItem,
          quantity: quantityDelta,
          lineTotal: price * quantityDelta
        };
      })
      .filter(Boolean);
  }, [activeCurrentOrder, activeKitchenKey, activeOrderItems, activeOrderType, printedKotSnapshots, printedKotSnapshotOrderIds]);
  const hasPendingKotPrintItems = activeKotPrintItems.length > 0;
  const latestActiveTicketNo = useMemo(() => {
    if (!latestActiveTicket) return '';
    return resolveTicketDisplayNo(latestActiveTicket, kitchenTickets || []);
  }, [kitchenTickets, latestActiveTicket]);
  const activeMergedTableNames = useMemo(() => {
    if (activeOrderType !== 'dine-in' || !activeDineInTableId) return [];

    // Primary: normalizeTable builds mergedTableNames from the populated mergedWith objects
    const fromTable = (selectedTable?.mergedTableNames || []).filter(
      (name) => name && name !== activeSelectedTable?.name
    );
    if (fromTable.length > 0) return fromTable;

    // Fallback: derive merged table names from orderNo encoding (e.g. "ORD-T4/010" → code "T4")
    // This covers cases where mergedWith was cleared before the data re-fetched.
    const primaryCode = (selectedTable?.code || '').trim().toUpperCase();
    const billingOrders = tableOrders[activeDineInTableId] || [];
    const tableByCode = new Map((tables || []).map((t) => [String(t.code || '').trim().toUpperCase(), t]));
    const mergedNames = new Set();
    billingOrders.forEach((order) => {
      const match = String(order.orderNo || '').match(/^ORD-([^/]+)\//);
      if (match) {
        const orderCode = String(match[1] || '').trim().toUpperCase();
        if (orderCode && orderCode !== primaryCode) {
          const mergedTable = tableByCode.get(orderCode);
          if (mergedTable?.name && mergedTable.name !== activeSelectedTable?.name) {
            mergedNames.add(mergedTable.name);
          }
        }
      }
    });
    return Array.from(mergedNames);
  }, [activeDineInTableId, activeOrderType, activeSelectedTable?.name, selectedTable, tableOrders, tables]);
  // Merged tables (2026-10-02): the combined Pax is saved only on the table (guestsCurrent — see
  // mergeSelectedTableWith); each order keeps its own original guests, so bill prints that read
  // activeCurrentOrder.guests showed just one order's Pax. liveMergedPax is 0 unless this table is
  // merged, in which case resolveBillPax prefers the larger (merged) figure. Not merged => identical
  // to the old `order.guests || table.guestsCurrent || 1`.
  const liveMergedPax = activeMergedTableNames.length > 0 ? (Number(activeSelectedTable?.guestsCurrent) || 0) : 0;
  const resolveBillPax = (mergedPax) =>
    Math.max(Number(mergedPax) || 0, Number(activeCurrentOrder?.guests) || 0) || activeSelectedTable?.guestsCurrent || 1;
  const activeBillingOrderNo = useMemo(() => {
    if (activeOrderType !== 'dine-in') {
      return latestActiveTicketNo || activeCurrentOrder?.orderNo || `${activeSelectedTable?.id || 'POS'}${String(Date.now()).slice(-4)}`;
    }

    const billingOrders = ordersOnBill(activeDineInTableId);
    const joinedOrderNos = billingOrders.map((order) => order.orderNo).filter(Boolean).join(', ');
    return joinedOrderNos || latestActiveTicketNo || activeCurrentOrder?.orderNo || `${activeSelectedTable?.id || 'POS'}${String(Date.now()).slice(-4)}`;
  }, [activeCurrentOrder?.orderNo, activeDineInTableId, activeOrderType, activeSelectedTable?.id, latestActiveTicketNo, ordersOnBill]);

  // Persist SplitBillDialog's session to the table as it progresses (2026-08-12, brain.md §65
  // follow-up). Split into TWO effects, not one:
  //
  // Effect A (immediate, no debounce) fires whenever a bill number is drawn or printed/paid
  // status changes. This MUST NOT be debounced: a debounce timer that's still pending when
  // splitConfig.open flips to false (dialog closed) gets silently cancelled by this effect's own
  // cleanup before it ever fires — so a staff member who prints bill after bill in quick
  // succession and then closes the dialog right away (a completely normal fast workflow) could
  // close before the LAST print's debounce timer ever ran, losing exactly the bill number that
  // most needed saving. Confirmed in production 2026-08-12 (brain.md §65 follow-up #2).
  //
  // Effect B (debounced) handles per-bill config edits (custName, payment reference fields) typed
  // after a bill is already printed — those genuinely benefit from debouncing since they change
  // on every keystroke, and losing the last keystroke's debounce to a quick close is an
  // acceptable, minor loss (unlike losing a printed bill number).
  useEffect(() => {
    if (!splitConfig.open) return;
    if (splitPrintedBills.size === 0 && splitPaidBills.size === 0) return;
    const tableId = activeSelectedTable?.id;
    if (!tableId) return;
    dispatch(saveSplitBillSession({
      tableId,
      session: {
        orderKey: activeBillingOrderNo,
        mode: splitConfig.mode,
        billCount: splitConfig.billCount,
        splitBills: splitConfig.splitBills,
        itemAssignments: splitConfig.itemAssignments,
        billNos: splitBillNos,
        printedIndices: Array.from(splitPrintedBills),
        paidIndices: Array.from(splitPaidBills),
      },
    }));
  }, [dispatch, activeSelectedTable?.id, activeBillingOrderNo, splitBillNos, splitPrintedBills, splitPaidBills]);

  useEffect(() => {
    if (!splitConfig.open) return;
    if (splitPrintedBills.size === 0 && splitPaidBills.size === 0) return;
    const tableId = activeSelectedTable?.id;
    if (!tableId) return;
    const timer = setTimeout(() => {
      dispatch(saveSplitBillSession({
        tableId,
        session: {
          orderKey: activeBillingOrderNo,
          mode: splitConfig.mode,
          billCount: splitConfig.billCount,
          splitBills: splitConfig.splitBills,
          itemAssignments: splitConfig.itemAssignments,
          billNos: splitBillNos,
          printedIndices: Array.from(splitPrintedBills),
          paidIndices: Array.from(splitPaidBills),
        },
      }));
    }, 600);
    return () => clearTimeout(timer);
  }, [dispatch, activeSelectedTable?.id, activeBillingOrderNo, splitConfig.splitBills, splitConfig.itemAssignments]);

  const showFloorFlow = !isPosRoute;
  const showOrderFlow = isPosRoute;
  const showCashierOpenPrompt = false && isCashierTableView && Boolean(selectedTableId) && !cashierOrderCardOpen;
  const cashierPromptWaiter = null;
  const mergeableTables = useMemo(
    () =>
      tables.filter((table) => {
        if (table.id === activeDineInTableId) return false;
        if (table.splitBillSession || table.billPrinted) return false; // bill no. already generated — cannot be a merge target
        return table.status === 'Occupied' || Boolean(tableOrders[table.id]?.length);
      }),
    [activeDineInTableId, tableOrders, tables]
  );
  const transferableTables = useMemo(
    () =>
      sameKindTransferTargets(
        tables.find((table) => table.id === activeDineInTableId),
        tables.filter((table) => {
          if (table.id === activeDineInTableId) return false;
          if (table.splitBillSession || table.billPrinted) return false; // bill no. already generated — cannot be a transfer target
          return ['Available', 'Reserved', 'Occupied'].includes(table.status);
        })
      ),
    [activeDineInTableId, tables, dineInBarMenuEnabled] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const canMergeTables = useMemo(() => {
    if (activeOrderType !== 'dine-in' || !activeDineInTableId || isWaiterRole) return false;
    return mergeableTables.length > 0;
  }, [activeDineInTableId, activeOrderType, isWaiterRole, mergeableTables.length]);

  useEffect(() => {
    if (!floorZones.includes(selectedZone)) {
      setSelectedZone('All');
    }
  }, [floorZones, selectedZone]);

  const updateStandaloneOrder = useCallback((type, updater) => {
    setStandaloneOrders((prev) => {
      const current = prev[type] || { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' };
      return { ...prev, [type]: updater(current) };
    });
  }, []);

  // Happy Hour for carts that stay in the browser until payment (Take Away, Delivery, ...). The
  // server prices what was added since the last answer; an answer for an outdated cart is dropped.
  const quotedCartsRef = useRef({});
  const quoteCartItems = activeOrderType === 'dine-in' || activeOrderType === 'room-service' ? null : activeStandaloneOrder?.items;

  const quoteCartOff = Boolean(activeStandaloneOrder?.happyHourOff);

  useEffect(() => {
    if (!printConfig?.happyHourEnabled || !quoteCartItems) return;

    const type = activeOrderType;
    const previous = quotedCartsRef.current[type] || [];
    if (quoteCartItems === previous) return;
    if (!quoteCartItems.length) {
      quotedCartsRef.current[type] = quoteCartItems;
      return;
    }

    quoteHappyHourPrices({
      orderType: type,
      happyHourOff: quoteCartOff,
      happyHourGrace: new Date(activeStandaloneOrder?.happyHourGraceUntil || 0).getTime() > Date.now(),
      previousItems: serializeOrderItems(previous, menuItemsCatalog),
      items: serializeOrderItems(quoteCartItems, menuItemsCatalog)
    })
      .then((priced) => {
        const changed = [...priced, ...quoteCartItems].some(isHappyHourLine);
        setStandaloneOrders((prev) => {
          if (prev[type]?.items !== quoteCartItems) return prev;
          const items = changed ? priced : quoteCartItems;
          quotedCartsRef.current[type] = items;
          return changed ? { ...prev, [type]: { ...prev[type], items } } : prev;
        });
      })
      .catch((e) => {
        dispatch(openSnackbar({ open: true, message: e?.message || 'Could not check Happy Hour prices', severity: 'warning' }));
      });
  }, [printConfig?.happyHourEnabled, quoteCartItems, quoteCartOff, activeOrderType, menuItemsCatalog, dispatch]);

  // The "Happy Hour is running" bar, item badges and the order's on/off switch.
  const happyHourChannel =
    activeOrderType === 'room-service'
      ? null
      : activeOrderType !== 'dine-in'
        ? activeOrderType
        : activeCurrentOrder?.isEvent
          ? 'event'
          : // A table just opened has no order until the server creates it; its zone is already known.
            activeCurrentOrder?.orderType || (activeDineInTableId ? resolveTableZoneKey(activeSelectedTable) : null);
  const openTableOrders = activeOrderType === 'dine-in' ? tableOrders[activeDineInTableId] || [] : [];
  const happyHourOff =
    activeOrderType === 'dine-in' ? openTableOrders.some((order) => order.happyHourOff) : Boolean(activeStandaloneOrder?.happyHourOff);
  const happyHourGraceUntil =
    activeOrderType === 'dine-in'
      ? openTableOrders.find((order) => order.happyHourGraceUntil)?.happyHourGraceUntil
      : activeStandaloneOrder?.happyHourGraceUntil;
  const happyHourGraceOn = Boolean(happyHourGraceUntil) && new Date(happyHourGraceUntil).getTime() > Date.now();
  const happyHourScreen = useHappyHourOnScreen({
    graceOn: happyHourGraceOn,
    enabled: Boolean(printConfig?.happyHourEnabled),
    channel: happyHourChannel,
    menuItems: menuItemsCatalog,
    off: happyHourOff
  });
  const freeHints = freeUnitHints(activeOrderItems, happyHourScreen.offers);
  // null when idle; while a change is being saved, the "off" value it is changing to.
  const [happyHourPending, setHappyHourPending] = useState(null);
  // Set from the Access Control page; the server checks the same permission for a table.
  const canSwitchHappyHour = hasPermission(user, 'happy-hour-switch') && (activeOrderType !== 'dine-in' || openTableOrders.length > 0);

  const handleHappyHourSwitch = async (on) => {
    // Unsaved KOT edits must be saved or dropped before prices change.
    if (requestKotSave('leave', () => {})) return;
    const inGrace = happyHourScreen.grace;
    setHappyHourPending(!on);
    try {
      if (activeOrderType === 'dine-in') {
        const tableId = activeDineInTableId;
        const result = await setTableHappyHour(inGrace ? { tableId, grace: on } : { tableId, off: !on });
        dispatch(replaceOrders((result?.orders || []).map(normalizeOrder)));
        // The table's running total changed too; nothing on this screen waits for it.
        dispatch(refreshTableStatus(tableId));
      } else {
        // The cart lives in the browser: remember how it was priced, so turning it on can give that back.
        const type = activeOrderType;
        const cart = activeStandaloneOrder?.items || [];
        const wasOff = Boolean(activeStandaloneOrder?.happyHourOff);
        // In grace time the switch gives or takes back only what grace gives; otherwise the whole offer.
        const offAfter = inGrace ? wasOff && !on : !on;
        const graceUntil = inGrace && on ? happyHourScreen.endsAt : undefined;
        let items = cart;
        if (cart.length) {
          const lines = serializeOrderItems(cart, menuItemsCatalog);
          const snapshot = activeStandaloneOrder?.happyHourSnapshot || [];
          items = await quoteHappyHourPrices({
            orderType: type,
            happyHourOff: offAfter,
            happyHourGrace: Boolean(graceUntil),
            removeGrace: inGrace && !on,
            previousItems: wasOff && !offAfter ? serializeOrderItems(snapshot, menuItemsCatalog) : lines,
            items: lines
          });
        }
        quotedCartsRef.current[type] = items;
        updateStandaloneOrder(type, (order) => ({
          ...order,
          items,
          happyHourOff: offAfter,
          happyHourSnapshot: offAfter ? order.happyHourSnapshot || cart : undefined,
          happyHourGraceUntil: graceUntil
        }));
      }
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Could not change Happy Hour', severity: 'error' }));
    } finally {
      setHappyHourPending(null);
    }
  };

  const happyHourBar = (
    <HappyHourBar
      running={happyHourScreen.running}
      endsAt={happyHourScreen.endsAt}
      grace={happyHourScreen.grace}
      graceSeconds={happyHourScreen.graceSeconds}
      // The switch moves as soon as it is pressed, and goes back if saving fails.
      off={happyHourPending ?? (happyHourScreen.grace ? happyHourOff || !happyHourGraceOn : happyHourOff)}
      busy={happyHourPending !== null}
      onSwitch={canSwitchHappyHour ? handleHappyHourSwitch : undefined}
    />
  );

  useEffect(() => {
    if (!isWaiterRole || !loggedInWaiter?.id || !activeCurrentOrder) return;
    if (activeCurrentOrder?.waiter) return;

    if (activeOrderType === 'dine-in') {
      updateOrderWaiter(loggedInWaiter.id);
      return;
    }

    updateStandaloneOrder(activeOrderType, (order) => ({ ...order, waiter: loggedInWaiter.id }));
  }, [
    activeCurrentOrder,
    activeCurrentOrder?.id,
    activeCurrentOrder?.waiter,
    activeOrderType,
    isWaiterRole,
    loggedInWaiter?.id,
    updateOrderWaiter,
    updateStandaloneOrder
  ]);

  const handleOrderTypeChange = (nextType) => {
    if (lockOrderType) return;
    setPosOrderType(nextType);
  };

  const handlePosTableSelect = (tableId) => {
    if (!tableId) return;
    openTable(tableId, { isEvent: selectedTableView === 'event' && !!activeChannelMeta?.anyTable });
  };

  const handleTableSelect = async (tableId) => {
    const table = tables.find((entry) => entry.id === tableId);
    const hasActiveOrder = Boolean(tableOrders[tableId]?.some((o) => o.items?.length > 0));
    if (table && (table.status === 'Occupied' || hasActiveOrder)) {
      // Split Bill bypass fix (2026-08-13, agent.md) — a table with a saved, not-yet-completed
      // split session must not be reachable via the normal action menu: staff could pick "Make
      // Bill" there and complete an ordinary non-split checkout while the split session sits
      // stale/incomplete, silently orphaning drawn bill numbers and paid-portion state (real
      // production risk, not hypothetical — nothing previously stopped this). Route straight into
      // Split Bill's own resume/fresh-start logic instead of the action menu — same function the
      // menu's own 'split-bill' action calls, so the staleness guard (savedSession.orderKey vs the
      // table's CURRENT order) still applies here too, and a truly stale/abandoned session still
      // correctly falls through to a fresh split rather than resurrecting onto a new order.
      if (table.splitBillSession) {
        await resumeOrStartSplitBill(table);
        return;
      }
      setTableActionMenuTarget(table);
      return;
    }
    // Clear stale KOT snapshot so new orders at this table start fresh
    setPrintedKotSnapshots((prev) => { const next = { ...prev }; delete next[tableId]; return next; });
    setPrintedKotKeys((prev) => { const next = { ...prev }; delete next[tableId]; return next; });
    setConfirmedOrders((prev) => { const next = { ...prev }; delete next[tableId]; return next; });
    openTable(tableId, { isEvent: selectedTableView === 'event' && !!activeChannelMeta?.anyTable });
  };

  const handleOrderPanelActionHandled = useCallback(() => {
    setRequestedOrderPanelAction('');
  }, []);

  const handleTableMenuClose = useCallback(() => {
    setTableActionMenuTarget(null);
  }, []);

  // Split Bill resume/fresh-start (2026-08-12, brain.md §65 follow-up #3, extracted 2026-08-13,
  // agent.md so both the action menu's 'split-bill' action AND a direct table click — see
  // handleTableSelect's bypass fix below — can reach the exact same resume-vs-fresh decision).
  const resumeOrStartSplitBill = useCallback(
    async (targetTable) => {
      const tableId = targetTable.id;
      // Loading overlay — keep selectedTableId on null/current floor view during the async fetch
      // so the Order Panel (old add kot / order view) does not flash underneath in the background!
      setResumingSplitBill(true);

      try {
      // Force a fresh fetch before deciding resume-vs-fresh (2026-08-12, brain.md §65 follow-up
      // #3) — targetTable is whatever `tables` held at the moment this was triggered, which can
      // easily be BEFORE the save effect's own fetchRestaurantData() (fired after printing) has
      // round-tripped: the PATCH that saves splitBillSession succeeds well before that refetch
      // lands, and closing + immediately reopening Split Bill (a completely normal fast workflow,
      // and exactly what production testing showed) can beat it every time — resuming off the
      // stale table object then finds no splitBillSession yet even though the save already
      // succeeded, and silently falls back to "start fresh, draw a new number." Reading the
      // just-awaited fetch's OWN resolved payload directly (not the component's `tables`/
      // `confirmedTableOrders`, which only update on next render) guarantees this decision is
      // made off current data.
      let freshTable = targetTable;
      let currentOrderKey = '';
      try {
        const { table, orders } = await fetchTableWithOrders(tableId);
        freshTable = table || targetTable;
        currentOrderKey = orders
          .filter((o) => (o.tableId || o.table?._id || o.table) === tableId)
          .filter((o) => o.status !== 'completed' && o.status !== 'cancelled')
          .map((o) => o.orderNo)
          .filter(Boolean)
          .join(', ');
      } catch (_) {
        // Fetch failed — fall back to whatever this render already had, same as before this fix.
        const currentOrders = confirmedTableOrders[tableId] || [];
        currentOrderKey = currentOrders.map((o) => o.orderNo).filter(Boolean).join(', ');
      }

      // Resume only if the saved session belongs to the SAME order still active on this table;
      // a session left over from an already-completed or abandoned order must never be silently
      // resurrected onto a new one (same staleness guard billDraft's own
      // reset-at-every-clear-site convention exists for).
      setSelectedTableId(tableId);
      const savedSession = freshTable.splitBillSession;
      if (savedSession && savedSession.orderKey && savedSession.orderKey === currentOrderKey) {
        setSplitPaidBills(new Set(savedSession.paidIndices || []));
        setSplitPrintedBills(new Set(savedSession.printedIndices || []));
        setSplitBillNos(savedSession.billNos || {});
        setSplitConfig((prev) => ({
          ...prev,
          open: true,
          mode: savedSession.mode || 'people',
          billCount: savedSession.billCount || 1,
          splitBills: savedSession.splitBills || [],
          itemAssignments: savedSession.itemAssignments || {}
        }));
        return;
      }

      setSplitPaidBills(new Set());
      setSplitPrintedBills(new Set());
      setSplitBillNos({});
      setSplitConfig((prev) => ({
        ...prev,
        open: true,
        mode: 'people',
        billCount: 1,
        splitBills: [],
        itemAssignments: {}
      }));
      } finally {
        setResumingSplitBill(false);
      }
    },
    [confirmedTableOrders, setSplitConfig]
  );

  // handleTableMenuAction is memoized, so it reaches the latest bill pricing function through this ref.
  const billPricingRef = useRef(null);

  const handleTableMenuAction = useCallback(
    async (actionKey) => {
      const targetTable = tableActionMenuTarget;
      if (!targetTable?.id) return;

      setTableActionMenuTarget(null);

      if (actionKey === 'add-kot') {
        setSelectedTableId(targetTable.id);
        const existing = tableOrders[targetTable.id] || [];
        const reusable = existing.find((o) => o.status === 'ordering' && !confirmedOrderIdSet.has(o.id || o._id));
        setSelectedOrderId(reusable ? (reusable.id || reusable._id) : '__pending_new__');
        setAddKotModalOpen(true);
        addKotForTable(targetTable.id).catch(() => {});
        return;
      }

      if (actionKey === 'edit-kot') {
        setEditKotTableId(targetTable.id);
        setEditKotDialogOpen(true);
        return;
      }
      if (actionKey === 'print-receipt') {
        setPrintKotTableId(targetTable.id);
        setPrintKotOpen(true);
        return;
      }

      if (actionKey === 'cancel-kot') {
        setCancelKotTableId(targetTable.id);
        setCancelKotOpen(true);
        return;
      }

      if (actionKey === 'transfer-kot') {
        setTransferKotTableId(targetTable.id);
        setTransferKotOpen(true);
        return;
      }

      if (actionKey === 'transfer-table') {
        setTransferTableId(targetTable.id);
        setTransferTableOpen(true);
        return;
      }

      if (actionKey === 'make-bill') {
        setSelectedTableId(targetTable.id);
        setSplitReceiptPayload(null);
        setPendingKotRedirectTableId(null);
        // Compute directly from targetTable to avoid stale selectedTableId useMemo
        const targetMergedNames = (targetTable.mergedTableNames || []).filter(
          (name) => name && name !== targetTable.name
        );
        frozenMergedTableNamesRef.current = targetMergedNames.length > 0 ? targetMergedNames : activeMergedTableNames;
        frozenMergedPaxRef.current = targetMergedNames.length > 0 ? (Number(targetTable.guestsCurrent) || 0) : liveMergedPax;
        billPricingRef.current('open', targetTable.id, () => setPaymentOpen(true));
        return;
      }

      if (actionKey === 'merge-bill') {
        setMergeTableId(targetTable.id);
        setMergeTableOpen(true);
        return;
      }

      if (actionKey === 'split-bill') {
        await resumeOrStartSplitBill(targetTable);
        return;
      }
    },
    [addKotForTable, isPosRoute, menuItemsCatalog, navigate, openTable, resumeOrStartSplitBill, tableActionMenuTarget]
  );

  const resetActiveKotState = () => {
    setConfirmedOrders((prev) => {
      const next = { ...prev };
      activeKitchenKeySet.forEach((key) => {
        next[key] = false;
      });
      return next;
    });
    setKotEnabledKeys((prev) => {
      const next = { ...prev };
      activeKitchenKeySet.forEach((key) => {
        next[key] = false;
      });
      return next;
    });
  };

  const confirmActiveKotState = () => {
    setConfirmedOrders((prev) => {
      const next = { ...prev };
      activeKitchenKeySet.forEach((key) => {
        next[key] = true;
      });
      return next;
    });
    setKotEnabledKeys((prev) => {
      const next = { ...prev };
      activeKitchenKeySet.forEach((key) => {
        next[key] = true;
      });
      return next;
    });
  };

  const handleActiveCopyKot = async (kotItems) => {
    if (!kotItems?.length) return;
    if (activeOrderType === 'dine-in') {
      resetActiveKotState();
      await copyKotItemsToOrder(kotItems);
      setPrintedKotSnapshots((prev) => {
        const next = { ...prev };
        activeKitchenKeySet.forEach((key) => { delete next[key]; });
        return next;
      });
    } else {
      updateStandaloneOrder(activeOrderType, (order) => {
        const next = [...order.items];
        kotItems.forEach((kotItem) => {
          const cartKey = orderLineKey({ ...kotItem, happyHourOffers: undefined });
          const existing = next.find((i) => orderLineKey(i) === cartKey);
          if (existing) {
            existing.quantity += kotItem.quantity || 1;
          } else {
            const menuItem = menuItemsCatalog.find((entry) => entry.id === kotItem.itemId);
            next.push({
              itemId: kotItem.itemId,
              name: kotItem.name || menuItem?.name || '',
              quantity: kotItem.quantity || 1,
              unitPrice: normalUnitPrice(kotItem) ?? menuItem?.price ?? 0,
              ...(kotItem.selectedUom ? { selectedUom: kotItem.selectedUom, uomFactor: kotItem.uomFactor || 1 } : {}),
              ...(kotItem.rateLabel ? { rateLabel: kotItem.rateLabel } : {}),
              // Open Items have no catalog entry to re-derive category/station from — carry the
              // original flags forward, or a copied line silently reverts to Dine/GST and loses
              // its assigned print station.
              ...(kotItem.isOpenItem ? { isOpenItem: true, category: kotItem.category || '', kotStation: kotItem.kotStation?._id || kotItem.kotStation?.id || kotItem.kotStation || null } : {})
            });
          }
        });
        return { ...order, items: next, startedAt: order.startedAt || new Date().toISOString() };
      });
      resetActiveKotState();
    }
  };

  const handleActiveAddItem = (itemId) => {
    if (uomFeatureEnabled) {
      const menuItem = menuItemsCatalog.find((entry) => entry.id === itemId);
      if (menuItem?.uom) {
        // Default to first alternate UOM (e.g. GM, or a peg size like "30 ML") for faster billing
        // — user changes to the base unit if needed
        const firstAlt = (menuItem.uomConversions || []).find((c) => c.label);
        setUomDialog({ open: true, item: menuItem, selectedUom: firstAlt?.label || menuItem.uom, qty: '1' });
        return;
      }
    }

    // Generic (not tenant-plan-gated) — any item with named rate tiers (e.g. "Student") opens
    // a quick picker instead of adding straight at the base price, same interaction shape as
    // the sweet-shop UOM dialog above. "Normal" is always the first choice in that picker.
    const rateableItem = menuItemsCatalog.find((entry) => entry.id === itemId);
    if (rateOptionsEnabled && rateableItem?.rateOptions?.length > 0) {
      // With "Normal" hidden, a single rate leaves nothing to choose, so it is added directly.
      if (hideNormalPriceWithRateOptions && rateableItem.rateOptions.length === 1) {
        const [only] = rateableItem.rateOptions;
        addItemAtRate(rateableItem, String(only.category?._id || only.category));
        return;
      }
      setRateDialog({ open: true, item: rateableItem, categoryId: '' });
      return;
    }

    if (activeOrderType === 'dine-in') {
      resetActiveKotState();
      addItemToOrder(itemId);
      return;
    }

    updateStandaloneOrder(activeOrderType, (order) => {
      const existingItem = order.items.find((item) => item.itemId === itemId && !item.selectedUom && !item.rateLabel && !isHappyHourLine(item));
      const items = existingItem
        ? order.items.map((item) => (item.itemId === itemId && !item.selectedUom && !item.rateLabel && !isHappyHourLine(item) ? { ...item, quantity: item.quantity + 1 } : item))
        : [...order.items, { itemId, quantity: 1 }];

      return { ...order, items, startedAt: order.startedAt || new Date().toISOString() };
    });
    resetActiveKotState();
  };

  // Open Item — name/unitPrice are staff-typed; category defaults to isActiveBarContext but can be
  // overridden by an explicit staff choice from OpenItemDialog's Bar/Dine-in selector (2026-08-08 —
  // previously category was never staff-editable). Mirrors handleActiveAddItem's dine-in/standalone
  // split above.
  const handleAddOpenItem = (name, unitPrice, quantity, type, kotStation) => {
    if (activeOrderType === 'dine-in') {
      resetActiveKotState();
      addOpenItemToOrder(name, unitPrice, quantity, type, kotStation);
      return;
    }

    const isBar = type ? type === 'bar' : isActiveBarContext;
    updateStandaloneOrder(activeOrderType, (order) => ({
      ...order,
      items: [
        ...order.items,
        {
          itemId: 'open-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
          name: String(name || '').trim(),
          quantity: Math.max(1, Number(quantity) || 1),
          unitPrice: Math.max(0, Number(unitPrice) || 0),
          isOpenItem: true,
          category: isBar ? 'Bar' : '',
          // Print Station (2026-08-10) — staff's optional pick from OpenItemDialog; null (default
          // printer) same as an unassigned MenuItem.kotStation.
          kotStation: kotStation || null
        }
      ],
      startedAt: order.startedAt || new Date().toISOString()
    }));
    resetActiveKotState();
  };

  // Single Item Cancel (2026-08-10) — cancels ONE already-confirmed item without touching the
  // rest of the order/KOT. Throws on failure so OrderPanel.jsx's CancelItemDialog can surface the
  // error and keep the dialog open (mirrors how other await-then-throw handlers in this file work).
  //
  // orderId override (2026-08-11, Cancel KOT item editing) — same rationale/pattern as
  // handleTransferOrderItem's own override below: lets this same function cancel an item on an
  // arbitrary already-confirmed order (picked inside CancelKotDialog's item editor), not just
  // whatever order is "active" in OrderPanel.
  const handleCancelOrderItem = async (itemId, reason, { orderId: overrideOrderId, print = true } = {}) => {
    let sourceOrder = activeCurrentOrder;
    let sourceItems = activeOrderItems;
    let sourceTable = activeSelectedTable;

    if (overrideOrderId) {
      sourceOrder = Object.values(tableOrders).flat().find((o) => (o.id || o._id) === overrideOrderId);
      if (!sourceOrder) throw new Error('Order not found');
      sourceItems = deriveOrderItemsView(sourceOrder, menuItemsCatalog, printStationsCatalog);
      sourceTable = tables.find((t) => t.id === sourceOrder.tableId);
    }

    const orderId = sourceOrder?.id || sourceOrder?._id;
    if (!orderId) throw new Error('No active order to cancel this item from');
    const item = sourceItems.find((i) => (i.id || i._id) === itemId);
    const result = await dispatch(cancelOrderItemThunk({ orderId, itemId, reason }));
    if (cancelOrderItemThunk.rejected.match(result)) {
      throw new Error(result.payload?.message || 'Failed to cancel item');
    }
    // Supplementary physical notice for the kitchen (browser print, see printCancelledItemNotice).
    // The Kitchen Display (Kitchen.jsx) is the primary, always-live channel.
    // Now an explicit opt-out (CancelItemDialog's "Print cancellation notice" checkbox, defaults
    // on) instead of unconditional. Tenant-level master switch (agent.md, 2026-10-30) — when a
    // Super Admin turns printConfig.cancelKotPrintEnabled off, no cancel notice prints for this
    // tenant regardless of the per-click checkbox.
    const cancelKotPrintEnabled = printConfig?.cancelKotPrintEnabled ?? true;
    if (print && cancelKotPrintEnabled) {
      const now = new Date();
      printCancelledItemNotice({
        tableName: sourceTable?.name || '',
        orderNoLabel: sourceOrder?.orderNo || '',
        kotStation: item?.kotStation,
        itemName: item?.name || '',
        quantity: item?.quantity || 1,
        reason,
        cancelledBy: user?.name || '',
        dateStr: now.toLocaleDateString('en-IN'),
        timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        restaurant: withAbsoluteLogo(printConfig) || undefined,
      });
    }
  };

  // Single Item Transfer (2026-08-10) — moves ONE already-confirmed item to a different table.
  // The item becomes a NEW, separate order on the destination table — never merges into an
  // existing order there, same as the whole-order transferSelectedTableTo (useRestaurantFloor.js)
  // already behaves. No reason required (relocating revenue, not writing it off, unlike Cancel
  // Item above). Throws on failure so OrderPanel.jsx's TransferItemDialog keeps the dialog open.
  //
  // orderId override (2026-08-10, Transfer KOT item editing) — lets this same function move an
  // item out of an arbitrary already-confirmed order (picked inside TransferKotDialog's item
  // editor), not just whatever order is "active" in OrderPanel. Same rationale/pattern as
  // useRestaurantFloor.js's addItemToOrder/updateItemQuantity orderId override.
  const handleTransferOrderItem = async (itemId, targetTableId, { orderId: overrideOrderId, print = true } = {}) => {
    let sourceOrder = activeCurrentOrder;
    let sourceItems = activeOrderItems;
    let sourceTableId = activeSelectedTable?.id;

    if (overrideOrderId) {
      sourceOrder = Object.values(tableOrders).flat().find((o) => (o.id || o._id) === overrideOrderId);
      if (!sourceOrder) throw new Error('Order not found');
      sourceItems = deriveOrderItemsView(sourceOrder, menuItemsCatalog, printStationsCatalog);
      sourceTableId = sourceOrder.tableId;
    }

    const orderId = sourceOrder?.id || sourceOrder?._id;
    if (!orderId) throw new Error('No active order to transfer this item from');
    if (targetTableId === sourceTableId) throw new Error('Choose a different table');
    const targetTable = tables.find((t) => t.id === targetTableId);
    if (!targetTable) throw new Error('Target table not found');
    const sourceTable = tables.find((t) => t.id === sourceTableId);
    const item = sourceItems.find((i) => (i.id || i._id) === itemId);
    if (!item) throw new Error('Item not found');

    const itemPayload = {
      // Catalog items must carry the real MenuItem ref so category resolves live server-side
      // (never trusted from the client) — see serializeOrderItems in useRestaurantFloor.js, the
      // shared pattern this manual payload must mirror. Omitting this leaves the item permanently
      // categoryless (falls into Food Sale by default even if it's a bar item) since nothing
      // later re-sends this order's items to backfill it — found via a live Day End Report GST
      // mismatch, 2026-08-20.
      menuItem: item.isOpenItem ? null : (item.itemId || null),
      itemId: item.itemId,
      name: item.name,
      shortName: item.shortName || '',
      quantity: item.quantity,
      unitPrice: item.price,
      prepTimeLabel: item.prepTimeLabel || '',
      ...(item.selectedUom ? { selectedUom: item.selectedUom, uomFactor: item.uomFactor || 1 } : {}),
      ...(item.rateLabel ? { rateLabel: item.rateLabel } : {}),
      ...happyHourFields(item),
      ...(item.isOpenItem ? {
        isOpenItem: true,
        category: item.category || '',
        kotStation: item.kotStation?._id || item.kotStation?.id || null,
      } : {}),
    };

    // 1. Create on the target table FIRST — fail-toward-duplication, not loss, if step 3 fails.
    const targetOrderType = resolveTableZoneKey(targetTable);
    const createdOrder = await dispatch(createRestaurantOrder({
      table: targetTableId,
      tableCode: targetTable.code || targetTable.name,
      tableName: targetTable.name,
      guests: 1,
      orderType: targetOrderType,
      status: 'ordering',
      // Waiter (2026-09-19, agent.md — real gap: this never sent a waiter at all, so a
      // transferred item's new order always defaulted to "Unassigned" server-side, corrupting
      // Waiter Report attribution for revenue that actually belongs to the transferring waiter).
      // Carries over the SOURCE order's waiter, since the item is still that waiter's sale —
      // moving tables doesn't change who served it.
      ...(sourceOrder?.waiter ? { waiter: sourceOrder.waiter, waiterName: sourceOrder.waiterName || '' } : {}),
      // Single Item Transfer numbering (2026-09-23, explicit requirement) — the transferred
      // item's new order takes the SOURCE order's number with a "/N" suffix (e.g. "ORD-TE4/004"
      // → "ORD-TE4/004/1") instead of a fresh independent number off the destination table's own
      // sequence. See generateTransferOrderNo in orderController.js.
      ...(sourceOrder?.orderNo ? { transferFromOrderNo: sourceOrder.orderNo } : {}),
      carriedItems: true,
      items: [itemPayload],
    })).unwrap();

    // 2. Sync a matching KitchenTicket, item pre-marked done — it's already prepared elsewhere,
    // the kitchen must not be told to make it again.
    await dispatch(syncRestaurantKitchenTicket({
      order: createdOrder,
      status: 'cooking',
      items: [{ ...itemPayload, done: true }],
      table: targetTable,
      orderType: targetOrderType,
    }));

    // 2.5 Supplementary physical slip for kitchens/runners that work off paper — explicit choice
    // (TransferItemDialog's "Print transfer slip" checkbox, defaults on), same pattern/pipeline as
    // handleCancelOrderItem's printCancelledItemNotice below. Clearly states From/To table so
    // staff don't have to cross-reference two separate KOTs.
    if (print) {
      const now = new Date();
      printTransferredItemNotice({
        kotStation: item.kotStation,
        fromTable: sourceTable?.name || '',
        toTable: targetTable.name || '',
        orderNoLabel: createdOrder?.orderNo || '',
        itemName: item.name || '',
        quantity: item.quantity || 1,
        transferredBy: user?.name || '',
        dateStr: now.toLocaleDateString('en-IN'),
        timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        restaurant: withAbsoluteLogo(printConfig) || undefined,
      });
    }

    // 3. Remove it from the source order — raw items array (already server-shape, straight off
    // Redux), same convention every other item-array mutation already uses.
    const remainingItems = (sourceOrder.items || []).filter((i) => (i.id || i._id) !== itemId);

    // Transferring the last item leaves the source order empty — delete it (and free the table if
    // it was the last order there) instead of leaving an empty ghost order behind, same cleanup
    // useRestaurantFloor.js's updateItemQuantity already does for the equivalent qty-to-zero case.
    if (remainingItems.length === 0) {
      // Deleted -> Cancelled (2026-09-02, brain.md §145): a real order (KOT already sent) must be
      // soft-cancelled, never hard-deleted — matches useRestaurantFloor.js's cancelOrderById and
      // orderController.js's own deleteOrder guard, which refuses a kotPrinted order outright.
      if (sourceOrder?.kotPrinted) {
        await dispatch(cancelRestaurantOrder({ id: orderId, remark: 'Last item transferred to another table', cancelledBy: user?.name || '' }));
      } else {
        await dispatch(deleteRestaurantOrder(orderId));
      }
      const remainingOrders = (tableOrders[sourceTableId] || []).filter(
        (o) => (o.id || o._id) !== orderId && (o.items || []).length > 0
      );
      if (!remainingOrders.length) {
        await dispatch(
          updateRestaurantTableStatus({
            id: sourceTableId,
            payload: { status: 'Available', guestsCurrent: 0, runningBill: 0, startedAt: null }
          })
        );
      }
      return;
    }

    await dispatch(updateRestaurantOrder({ id: orderId, payload: { items: remainingItems } }));
  };

  const handleUomConfirm = () => {
    const { item, qty } = uomDialog;
    if (!item || !uomDialog.selectedUom) return;

    // Smart auto-convert: base UOM selected + decimal qty → switch to first alternate
    // e.g. KG selected, user typed 0.250 → becomes 250 GM
    let selectedUom = uomDialog.selectedUom;
    let quantity = parseFloat(qty) || 1;
    if (quantity > 0 && quantity < 1 && selectedUom === item.uom) {
      const firstAlt = (item.uomConversions || []).find((c) => c.label && c.factor > 0);
      if (firstAlt) {
        selectedUom = firstAlt.label;
        quantity = parseFloat((quantity / firstAlt.factor).toFixed(6));
      }
    }

    const factor = selectedUom === item.uom
      ? 1
      : (item.uomConversions || []).find((c) => c.label === selectedUom)?.factor || 1;
    const unitPrice = Number(item.price) * factor;
    const uomData = { selectedUom, uomFactor: factor, unitPrice, quantity };

    if (activeOrderType === 'dine-in') {
      resetActiveKotState();
      addItemToOrder(item.id, uomData);
    } else {
      updateStandaloneOrder(activeOrderType, (order) => ({
        ...order,
        items: [...order.items, { itemId: item.id, quantity, unitPrice, selectedUom, uomFactor: factor }],
        startedAt: order.startedAt || new Date().toISOString()
      }));
      resetActiveKotState();
    }
    setUomDialog({ open: false, item: null, selectedUom: '', qty: '1' });
  };

  const handleRateConfirm = () => addItemAtRate(rateDialog.item, rateDialog.categoryId);

  const addItemAtRate = (item, categoryId) => {
    if (!item) return;

    // Blank categoryId = "Normal" was picked — same as a plain add, no rate label at all.
    if (!categoryId) {
      if (activeOrderType === 'dine-in') {
        resetActiveKotState();
        addItemToOrder(item.id);
      } else {
        updateStandaloneOrder(activeOrderType, (order) => {
          const existingItem = order.items.find((i) => i.itemId === item.id && !i.selectedUom && !i.rateLabel && !isHappyHourLine(i));
          const items = existingItem
            ? order.items.map((i) => (i.itemId === item.id && !i.selectedUom && !i.rateLabel && !isHappyHourLine(i) ? { ...i, quantity: i.quantity + 1 } : i))
            : [...order.items, { itemId: item.id, quantity: 1 }];
          return { ...order, items, startedAt: order.startedAt || new Date().toISOString() };
        });
        resetActiveKotState();
      }
      setRateDialog({ open: false, item: null, categoryId: '' });
      return;
    }

    const opt = (item.rateOptions || []).find((r) => String(r.category?._id || r.category) === categoryId);
    if (!opt) return;
    const category = (rateCategories || []).find((c) => String(c.id || c._id) === categoryId);
    const rateData = { unitPrice: Number(opt.price) || 0, rateLabel: category?.name || '' };

    if (activeOrderType === 'dine-in') {
      resetActiveKotState();
      addItemToOrder(item.id, null, rateData);
    } else {
      updateStandaloneOrder(activeOrderType, (order) => {
        const isSameLine = (i) =>
          i.itemId === item.id && !i.selectedUom && i.rateLabel === rateData.rateLabel && i.unitPrice === rateData.unitPrice && !isHappyHourLine(i);
        const existingItem = order.items.find(isSameLine);
        const items = existingItem
          ? order.items.map((i) => (i === existingItem ? { ...i, quantity: i.quantity + 1 } : i))
          : [...order.items, { itemId: item.id, quantity: 1, unitPrice: rateData.unitPrice, rateLabel: rateData.rateLabel }];
        return { ...order, items, startedAt: order.startedAt || new Date().toISOString() };
      });
      resetActiveKotState();
    }
    setRateDialog({ open: false, item: null, categoryId: '' });
  };

  const handleActiveQuantityChange = (cartKey, delta) => {
    if (activeOrderType === 'dine-in') {
      if (!directEditOrderId) resetActiveKotState();
      updateItemQuantity(cartKey, delta);
      return;
    }

    resetActiveKotState();
    updateStandaloneOrder(activeOrderType, (order) => ({
      ...order,
      items: order.items
        .map((item) => {
          const key = orderLineKey(item);
          return key === cartKey ? { ...item, quantity: item.quantity + delta } : item;
        })
        .filter((item) => item.quantity > 0)
    }));
  };

  const handleActiveAddFree = (cartKey) => {
    if (activeOrderType === 'dine-in') {
      if (!directEditOrderId) resetActiveKotState();
      addFreeItemToOrder(cartKey);
      return;
    }

    resetActiveKotState();
    updateStandaloneOrder(activeOrderType, (order) => ({ ...order, items: addFreeUnit(order.items, cartKey, orderLineKey) }));
  };

  // Cancel/Transfer KOT item editing (2026-08-10) — lets staff add/remove items or change
  // quantities on an already-confirmed KOT round directly from inside CancelKotDialog/
  // TransferKotDialog, via the orderId-override path on addItemToOrder/updateItemQuantity (see
  // useRestaurantFloor.js). Deliberately bypasses activeOrderType/directEditOrderId/
  // resetActiveKotState entirely — those dialogs act on a table that isn't necessarily "selected".
  const handleKotOrderAddItem = useCallback(
    (orderId, itemId) => addItemToOrder(itemId, null, null, { orderId }),
    [addItemToOrder]
  );
  const handleKotOrderQuantityChange = useCallback(
    (orderId, cartKey, delta) => updateItemQuantity(cartKey, delta, { orderId }),
    [updateItemQuantity]
  );
  // Reachable from Transfer KOT's item editor (2026-08-10) — moves a single item out of whichever
  // KOT round is being viewed there to a different table, reusing the same handleTransferOrderItem
  // the OrderPanel per-item purple icon already calls, via its orderId override.
  const handleTransferSingleItemFromOrder = useCallback(
    (orderId, itemId, targetTableId) => handleTransferOrderItem(itemId, targetTableId, { orderId }),
    [handleTransferOrderItem]
  );
  // Reachable from Cancel KOT's item editor (2026-08-11) — cancels a single item on whichever KOT
  // round is being viewed there, reusing the same handleCancelOrderItem the OrderPanel per-item
  // red icon already calls, via its orderId override. Mandatory reason, same as OrderPanel's.
  const handleCancelSingleItemFromOrder = useCallback(
    (orderId, itemId, reason, options) => handleCancelOrderItem(itemId, reason, { orderId, ...(options || {}) }),
    [handleCancelOrderItem]
  );

  const handleActiveNotesUpdate = (notes) => {
    if (activeOrderType === 'dine-in') {
      updateOrderNotes(notes);
      return;
    }

    updateStandaloneOrder(activeOrderType, (order) => ({ ...order, notes }));
  };

  const handleActiveWaiterUpdate = (waiterId) => {
    if (activeOrderType === 'dine-in') {
      updateOrderWaiter(waiterId);
      return;
    }

    updateStandaloneOrder(activeOrderType, (order) => ({ ...order, waiter: waiterId }));
    // Room Service order already persisted (after its first KOT print) — keep the saved order in
    // step, same convention as handleRoomServiceGuestsChange (Sinclairs point 38).
    if (activeOrderType === 'room-service' && roomServiceOrderId) {
      const waiterName = waiters.find((w) => w.id === waiterId)?.name || '';
      dispatch(updateRestaurantOrder({ id: roomServiceOrderId, payload: { waiter: waiterId || null, waiterName } }));
    }
  };

  // A printed cart that is emptied by hand: its KOT / BOT are marked cancelled in the registers.
  const discardDraftTickets = (type) => {
    const key = standaloneOrders[type]?.ticketDraftKey;
    if (!key || !printConfig?.botEnabled) return;
    cancelDraftTickets(key).catch(() => {
      dispatch(openSnackbar({ open: true, message: 'The printed KOT / BOT could not be marked cancelled.', severity: 'warning' }));
    });
  };

  const handleStandaloneReset = (type) => {
    setDiscountDrafts((prev) => ({ ...prev, [`POS-${type}`]: undefined }));
    setPrintedBillKeys((prev) => new Set([...prev].filter((key) => key !== `POS-${type}`)));
    setConfirmedOrders((prev) => ({ ...prev, [`POS-${type}`]: false }));
    setKotEnabledKeys((prev) => ({ ...prev, [`POS-${type}`]: false }));
    setPrintedKotKeys((prev) => ({ ...prev, [`POS-${type}`]: false }));
    setPrintedKotSnapshots((prev) => ({ ...prev, [`POS-${type}`]: [] }));
    setTableStatuses((prev) => ({ ...prev, [`POS-${type}`]: '' }));
    setStandaloneOrders((prev) => ({
      ...prev,
      [type]: { startedAt: new Date().toISOString(), guests: 1, waiter: '', items: [], notes: '' }
    }));
    if (type === 'room-service') setRoomServiceOrderId(null);
  };

  const handleConfirmItems = (notes) => {
    confirmActiveKotState();
    const sendKot = () => handleTableStatusChange(activeKitchenKey, 'cooking', activeOrderItems, activeOrderType, activeCurrentOrder);
    setKotItemNotes(notes || {});
    const orderId = activeCurrentOrder?.id || activeCurrentOrder?._id;
    if (printConfig?.compactKotEnabled && activeOrderType === 'dine-in' && orderId && Object.keys(notes || {}).length) {
      // Compact KOT: keep the kitchen notes on the order for reprints. Saved before the ticket is
      // sent, because sending rewrites the order's items. A failure never holds up the KOT.
      flushOrderSaves()
        .then(() => updateOrderItemNotes(orderId, notes))
        .catch((err) => console.error('[KOT] Item notes not saved:', err))
        .finally(sendKot);
    } else {
      sendKot();
    }
  };

  const closeAddKotModal = useCallback(
    (options = {}) => {
      const isConfirmed = options?.isConfirmed === true;
      const wasDirectEditing = Boolean(directEditOrderId);
      setDirectEditOrderId(null);
      const currentOrderId = activeCurrentOrder?.id || activeCurrentOrder?._id;
      const tableIdToClear = activeDineInTableId;
      const isUnconfirmedDraft =
        !isConfirmed &&
        !wasDirectEditing &&
        activeOrderType === 'dine-in' &&
        Boolean(currentOrderId) &&
        activeCurrentOrder?.status === 'ordering' &&
        !confirmedOrderIdSet.has(currentOrderId);

      // 1. Instant 0ms UI dismiss
      setAddKotModalOpen(false);
      // Don't clear selectedTableId when isConfirmed (2026-09-16, agent.md) — "Okay, Send KOT"
      // calls onConfirmItems + onPrintKot (which opens BillReceiptDialog via setBillOpen(true),
      // reading activeSelectedTable/activeBillingOrderNo — both derived from selectedTableId) and
      // THEN onBack({isConfirmed:true}) → this function, all synchronously in one click handler.
      // Nulling selectedTableId here unconditionally used to land in the SAME React batch as
      // setBillOpen(true), so BillReceiptDialog's very first render already saw a null
      // selectedTableId — activeSelectedTable fell back to its `{ id: '', name: 'Select Table' }`
      // placeholder and the printed KOT showed "Table: -" / a fabricated order number, even for a
      // real, already-selected table. onAfterPrint (once the user actually finishes printing)
      // already does its own setSelectedTableId(null)/navigate for the dine-in case, so this reset
      // isn't needed here for a confirmed KOT — only for a genuine cancel/back-out.
      if (!isConfirmed) {
        setSelectedTableId(null);
      }

      // 2. Background cleanup ONLY if truly an unconfirmed draft
      if (isUnconfirmedDraft && currentOrderId && tableIdToClear) {
        cancelOrderById(currentOrderId, tableIdToClear).catch(() => {});
        setGuestDetailsByTable((prev) => {
          const next = { ...prev };
          delete next[tableIdToClear];
          return next;
        });
      }
    },
    [activeCurrentOrder, activeDineInTableId, activeOrderType, cancelOrderById, confirmedOrderIdSet, directEditOrderId, setGuestDetailsByTable, setSelectedTableId]
  );

  // Edit KOT remark (2026-11-25) — anything that would use or leave unsaved KOT changes asks first.
  // Happy Hour bill-time offers are priced just before a bill is opened. `stage` is "print" for a
  // bill print and "open" for the payment and split screens. tableId is for a dine-in table; other
  // order types price the cart held in the browser. With the tenant switch off the action just runs.
  const billPricingBusyRef = useRef(false);
  const runAfterBillPricing = async (stage, tableId, action) => {
    // The bill is priced from the server's copy, so the last taps have to be there first.
    if (hasUnsavedOrders() && !(await flushOrderSaves())) return;
    if (!printConfig?.happyHourEnabled) {
      action();
      return;
    }
    if (billPricingBusyRef.current) return;
    billPricingBusyRef.current = true;

    try {
      if (tableId) {
        const result = await applyHappyHourBillPrices({ tableId, stage });
        if (result?.changed) await dispatch(refreshRestaurantOperations()).unwrap();
      } else if (activeOrderType !== 'room-service' && activeStandaloneOrder?.items?.length) {
        const type = activeOrderType;
        const cart = activeStandaloneOrder.items;
        const lines = serializeOrderItems(cart, menuItemsCatalog);
        const priced = await quoteHappyHourPrices({
          orderType: type,
          happyHourOff: Boolean(activeStandaloneOrder.happyHourOff),
          happyHourGrace: new Date(activeStandaloneOrder.happyHourGraceUntil || 0).getTime() > Date.now(),
          previousItems: lines,
          items: lines,
          billStage: stage
        });
        if ([...priced, ...cart].some(isHappyHourLine)) {
          quotedCartsRef.current[type] = priced;
          updateStandaloneOrder(type, (order) => ({ ...order, items: priced }));
        }
      }
      action();
    } catch (e) {
      // Opening the bill with unchecked prices could charge the wrong amount, so it stays closed.
      dispatch(openSnackbar({ open: true, message: e?.message || 'Could not check Happy Hour prices. Please try again.', severity: 'error' }));
    } finally {
      billPricingBusyRef.current = false;
    }
  };
  billPricingRef.current = runAfterBillPricing;
  const dineInBillTableId = () => (activeOrderType === 'dine-in' ? activeSelectedTable?.id : null);

  // "Make Bill" on a customer's bill request (QR alert / QR Orders page) opens that table's bill here.
  const makeBillRequest = location.state?.makeBillTableId || null;
  const handledBillRequestRef = useRef('');
  const [billRequestTableId, setBillRequestTableId] = useState(null);

  useEffect(() => {
    if (isPosRoute || !makeBillRequest || handledBillRequestRef.current === location.key) return;
    handledBillRequestRef.current = location.key;
    // A page reload must not open the bill again.
    window.history.replaceState({ ...window.history.state, usr: {} }, '');
    // The order may have been accepted on another page a moment ago, so read the floor first.
    dispatch(fetchRestaurantLiveData()).finally(() => setBillRequestTableId(makeBillRequest));
  }, [dispatch, isPosRoute, location.key, makeBillRequest]);

  useEffect(() => {
    if (!billRequestTableId || floorDataLoading || !tables.length) return;
    setBillRequestTableId(null);
    const warn = (message) => dispatch(openSnackbar({ open: true, message, variant: 'alert', alert: { color: 'warning' }, close: true }));
    const table = tables.find((entry) => entry.id === billRequestTableId);
    if (!table || !canBillSettle) {
      warn(table ? 'You do not have permission to make bills.' : 'This table was not found.');
      return;
    }
    if (table.splitBillSession) {
      resumeOrStartSplitBill(table);
      return;
    }
    if (!(confirmedTableOrders[table.id] || []).length) {
      warn(`Table ${table.name} has no order to bill. Accept its waiting order first.`);
      return;
    }
    const mergedNames = (table.mergedTableNames || []).filter((name) => name && name !== table.name);
    setSelectedTableId(table.id);
    setSplitReceiptPayload(null);
    setPendingKotRedirectTableId(null);
    frozenMergedTableNamesRef.current = mergedNames;
    frozenMergedPaxRef.current = mergedNames.length ? Number(table.guestsCurrent) || 0 : 0;
    billPricingRef.current('open', table.id, () => setPaymentOpen(true));
  }, [billRequestTableId, floorDataLoading, tables, confirmedTableOrders, canBillSettle, resumeOrStartSplitBill, setSelectedTableId, dispatch]);

  const withKotSaved = (action) => (...args) => {
    if (!requestKotSave('send', () => action(...args))) action(...args);
  };

  // Leaving: "No" discards and leaves; "Yes" saves with a remark and then sends the KOT, the same
  // as Send KOT. `leaveTakesConfirm` marks handlers that understand { isConfirmed: true }.
  const leaveWithKotCheck = (leave, leaveTakesConfirm = false) => (options) => {
    if (options?.isConfirmed) return leave(options);
    const sendAfterSave = () => {
      handleConfirmItems(kotItemNotes);
      handlePrintKot(kotItemNotes);
      if (leaveTakesConfirm) leave({ isConfirmed: true });
    };
    if (requestKotSave('back', sendAfterSave, () => leave(options))) return undefined;
    return leave(options);
  };

  const handlePrintKot = async (notes, paxOverride = null) => {
    // Allow re-print when order is already confirmed (no pending items) using all items
    if (!hasPendingKotPrintItems && !isCurrentKotConfirmed) return;

    // Pax race fix (2026-09-22) — see OrderPanel.jsx's "Okay, Send KOT" handler comment. Only the
    // first-send confirm flow passes a real value here; every other onPrintKot caller (plain
    // re-print buttons) passes nothing, so this stays null and the existing Redux-derived pax
    // (activeCurrentOrder?.guests) is used, unchanged.
    if (paxOverride != null) setKotPrintPaxOverride(paxOverride);

    // Guard against printing a placeholder table/order number (2026-09-16, agent.md) — a dine-in
    // KOT print used to fire off activeSelectedTable/activeBillingOrderNo's memoized values even
    // when the just-opened table/order hadn't finished round-tripping to Redux yet (optimistic
    // setSelectedTableId happens instantly, but `tables`/`orders` only update once the create
    // request resolves). That race let both fall back to fabricated placeholders —
    // activeSelectedTable to `{ name: 'Select Table', id: '' }` and activeBillingOrderNo to
    // `${activeSelectedTable?.id || 'POS'}${Date.now() suffix}` — which then printed on the actual
    // kitchen ticket as "Table: Select Table" / "Order No: #ORD-SelectTable/xxxx", handing the
    // kitchen a ticket with no real table reference. Block the print and ask staff to wait a beat
    // instead of ever printing that fabricated data.
    if (activeOrderType === 'dine-in' && !activeSelectedTable?.id) {
      dispatch(
        openSnackbar({
          open: true,
          message: 'Please select a table before printing this KOT.',
          variant: 'alert',
          alert: { color: 'warning' },
          severity: 'warning',
          close: true
        })
      );
      return;
    }

    // A table just opened is still getting its order number, which the ticket prints.
    if (activeOrderType === 'dine-in' && hasUnsavedOrders() && !(await flushOrderSaves())) return;

    if (activeOrderType !== 'dine-in') {
      confirmActiveKotState();
    }

    // Separate KOT / BOT: a cart that is not saved yet is known to the server by this reference.
    let draftKey = activeStandaloneOrder?.ticketDraftKey || '';
    if (printConfig?.botEnabled && activeOrderType !== 'dine-in' && !draftKey) {
      draftKey = newDraftKey();
      const key = draftKey;
      updateStandaloneOrder(activeOrderType, (order) => ({ ...order, ticketDraftKey: key }));
    }

    // Room-service: persist the order to DB on first KOT print so it appears in the pending panel
    if (activeOrderType === 'room-service' && postedRoom && !roomServiceOrderId) {
      try {
        const waiterObj = activeStandaloneOrder?.waiter
          ? { waiter: activeStandaloneOrder.waiter, waiterName: waiters.find((w) => w.id === activeStandaloneOrder.waiter)?.name || '' }
          : {};
        const created = await createOrderApi({
          orderType: 'room-service',
          // Bar/Dine auto-classification (2026-09-21, agent.md — real bug, live: staff added
          // "Tuborg", a menu item tagged category:"bar" in Menu Master, without separately
          // clicking a manual Bar toggle first — order saved roomServiceBillMode:"dine" and the
          // bill showed under Restaurant (Food) in Guest Account). Derived live from
          // activeOrderItems here (the exact items being sent), not a manually-set toggle that's
          // easy to forget — see deriveRoomServiceBillMode's own comment above.
          roomServiceBillMode: deriveRoomServiceBillMode(activeOrderItems, menuItemsCatalog),
          items: activeOrderItems.map((item) => ({
            // Catalog items must carry the real MenuItem ref so category resolves live
            // server-side (never trusted from the client) — see serializeOrderItems in
            // useRestaurantFloor.js, the shared pattern this manual payload must mirror.
            // Omitting this leaves the item permanently categoryless (falls into Food Sale by
            // default even if it's a bar item) since this is the order's first-ever save and
            // nothing later re-sends its items to backfill it — found via a live Day End Report
            // GST mismatch, 2026-08-20.
            menuItem: item.isOpenItem ? null : (item.itemId || null),
            itemId: item.itemId,
            name: item.name,
            shortName: item.shortName || '',
            quantity: item.quantity,
            unitPrice: item.price,
            prepTimeLabel: item.prepTimeLabel || '',
            notes: item.notes || '',
            ...happyHourFields(item),
            // item.kotStation here is the resolved display object (activeOrderItems already
            // joined it against the catalog) — send just its id back to the server, matching
            // Order.js orderItemSchema's ObjectId field.
            ...(item.isOpenItem ? { isOpenItem: true, category: item.category || '', kotStation: item.kotStation?._id || item.kotStation?.id || null } : {})
          })),
          kotPrinted: true,
          status: 'pending',
          ...(draftKey ? { ticketDraftKey: draftKey } : {}),
          hotelRoomNumber: postedRoom?.room?.roomNumber || '',
          hotelGuestName: postedRoom?.guestName || '',
          hotelBookingId: postedRoom?.bookingId || postedRoom?._id || null,
          // Pax for this Room Service order (record-keeping only — stored on Order.guests, the
          // same field dine-in's Pax field already writes to).
          guests: activeStandaloneOrder?.guests || 1,
          startedAt: activeStandaloneOrder?.startedAt || new Date().toISOString(),
          ...waiterObj,
        });
        setRoomServiceOrderId(created?.id || created?._id || null);
      } catch (err) {
        // non-fatal — KOT still prints; panel will show on next poll
        console.error('RS order create failed', err);
      }
    }

    // No pending new items → re-print uses all current order items (latest-kot)
    const receiptType = hasPendingKotPrintItems ? 'kot' : 'latest-kot';
    setBillReceiptType(receiptType);
    setKotItemNotes(notes || {});
    setPrintedKotKeys((prev) => ({ ...prev, [activeKitchenKey]: true }));
    if (activeOrderType === 'dine-in') {
      // Freeze what to print now, from the current (pre-update) delta — then update the
      // "already sent" baseline right after. Updating the baseline first (or relying only
      // on onAfterPrint) let a later render recompute the delta against its own just-updated
      // baseline, zeroing out the item list on screen even though the KOT was correctly sent.
      setFrozenKotPrintItems(receiptType === 'kot' ? activeKotPrintItems : activeOrderItems);
      setPrintedKotSnapshots((prev) => ({
        ...prev,
        [activeKitchenKey]: activeOrderItems.map((item) => ({
          cartKey: item.cartKey,
          itemId: item.itemId,
          name: item.name,
          quantity: Number(item.quantity) || 0,
          price: Number(item.price ?? item.unitPrice ?? 0) || 0
        }))
      }));
      setPrintedKotSnapshotOrderIds((prev) => ({
        ...prev,
        [activeKitchenKey]: activeCurrentOrder?.id || activeCurrentOrder?._id || null
      }));
    }
    if (activeOrderType === 'dine-in' && activeSelectedTable?.id) {
      setPendingKotRedirectTableId(activeSelectedTable.id);
    }
    // Bar Shop (2026-11-19, agent.md) — order is confirmed/recorded above exactly as usual
    // (printedKotKeys flag already set), but no KOT ticket is printed; skip opening the
    // KOT-mode BillReceiptDialog so the panel goes straight to Process Payment.
    // Scoped to non-dine-in orders only (2026-11-21) — a tenant combining 'restaurant' +
    // 'bar-shop' modules keeps the normal dine-in/Table KOT flow for sit-down service; only
    // Take Away/Delivery counter orders skip the KOT dialog, matching OrderPanel.jsx's own
    // `isBarShop` scoping. Bar-shop-only tenants have no Table page, so unaffected.
    if (!(isBarShop && activeOrderType !== 'dine-in')) setBillOpen(true);
  };

  // Original/Duplicate mark: has the bill now on screen been printed before? Saved on its orders;
  // `printedBillKeys` covers the moment before a refetch, and unsaved take-away/delivery bills.
  const [printedBillKeys, setPrintedBillKeys] = useState(() => new Set());
  const activeBillOrders = activeOrderType === 'dine-in'
    ? confirmedTableOrders[activeDineInTableId] || []
    : [activeStandaloneOrder].filter(Boolean);
  const activeBillOrderIds = [
    ...activeBillOrders.map((o) => o.id || o._id),
    activeOrderType === 'room-service' ? roomServiceOrderId : null
  ].filter(Boolean);
  const activeBillPrinted =
    (activeOrderType === 'dine-in' && !!activeSelectedTable?.billPrinted) ||
    activeBillOrders.some((o) => o.billCopyPrinted) ||
    activeBillOrderIds.some((id) => printedBillKeys.has(id)) ||
    (activeOrderType !== 'dine-in' && printedBillKeys.has(activeKitchenKey));

  const markActiveBillPrinted = () => {
    const keys = activeOrderType === 'dine-in' ? activeBillOrderIds : [...activeBillOrderIds, activeKitchenKey];
    setPrintedBillKeys((prev) => new Set([...prev, ...keys]));
    const savedIds = activeBillOrderIds.filter((id) => /^[0-9a-fA-F]{24}$/.test(id));
    if (savedIds.length) markOrdersBillCopyPrinted(savedIds).catch(() => {});
  };

  // Make Bill discount kept across back/reopen. Dine-in is saved on the table and counts only while
  // one of the orders it was given on is still open; other order types keep it on this screen.
  const [discountDrafts, setDiscountDrafts] = useState({});
  const savedDiscountDraft = (() => {
    const local = discountDrafts[activeKitchenKey];
    const stored = activeOrderType === 'dine-in' ? activeSelectedTable?.discountDraft : null;
    const draft = (stored?.savedAt || 0) > (local?.savedAt || 0) ? stored : local;
    if (!draft) return null;
    if (activeOrderType !== 'dine-in') return draft;
    return draft.orderIds?.some((id) => activeBillOrderIds.includes(id)) ? draft : null;
  })();

  const saveDiscountDraft = (change) => {
    const draft = { ...change, orderIds: activeBillOrderIds, savedAt: Date.now() };
    setDiscountDrafts((prev) => ({ ...prev, [activeKitchenKey]: draft }));
    const tableId = activeOrderType === 'dine-in' ? activeDineInTableId || activeSelectedTable?.id : null;
    if (!tableId) return;
    // Read the tables again so the card shows the discounted amount.
    saveTableDiscountDraft(tableId, draft).then(() => dispatch(refreshRestaurantOperations())).catch(() => {
      dispatch(openSnackbar({
        open: true,
        message: 'The discount could not be saved. It may be lost if the page is reloaded.',
        variant: 'alert',
        alert: { color: 'warning' }
      }));
    });
  };

  // What the server turns into numbered KOT / BOT documents when the open KOT preview is printed.
  const kotTicketSource = () => {
    if (!printConfig?.botEnabled || (billReceiptType !== 'kot' && billReceiptType !== 'latest-kot')) return null;
    if (splitReceiptPayload?.orderIds) return { orderIds: splitReceiptPayload.orderIds.filter(isSavedId), ticketIds: splitReceiptPayload.ticketIds };
    if (activeOrderType === 'dine-in') {
      const current = activeCurrentOrder?.id || activeCurrentOrder?._id;
      const ids = billReceiptType === 'kot' ? [current] : [...activeBillOrders.map((o) => o.id || o._id), current];
      const orderIds = [...new Set(ids.filter(isSavedId))];
      return orderIds.length ? { orderIds } : null;
    }
    if (!activeStandaloneOrder?.ticketDraftKey) return null;
    return {
      draftKey: activeStandaloneOrder.ticketDraftKey,
      items: serializeOrderItems(activeOrderItems, menuItemsCatalog),
      orderType: activeOrderType,
      roomNumber: postedRoom?.room?.roomNumber || '',
      waiterName: waiters.find((w) => w.id === activeStandaloneOrder.waiter)?.name || ''
    };
  };

  const handlePrintBill = () => {
    // Same placeholder-table guard as handlePrintKot above (2026-09-16, agent.md) — this entry
    // point had no guard at all, so a dine-in bill printed before a real table was selected leaked
    // the exact same "Table: Select Table" / "Order No: #ORD-SelectTable/xxxx" fabricated data
    // onto the printed bill, reported again after the KOT-side fix went in.
    if (activeOrderType === 'dine-in' && !activeSelectedTable?.id) {
      dispatch(
        openSnackbar({
          open: true,
          message: 'Please select a table before printing this bill.',
          variant: 'alert',
          alert: { color: 'warning' },
          severity: 'warning',
          close: true
        })
      );
      return;
    }
    runAfterBillPricing('print', dineInBillTableId(), async () => {
      if (separateBarBill && activeOrderType === 'dine-in') {
        try {
          const parts = await separateTableBills(dineInBillTableId());
          if (parts.food.orderIds.length && parts.bar.orderIds.length) {
            setPaymentOpen(true);
            return;
          }
        } catch (error) {
          dispatch(openSnackbar({ open: true, message: error?.message || 'Could not prepare the bill', variant: 'alert', alert: { color: 'error' }, close: true }));
          return;
        }
      }
      setSplitReceiptPayload(null);
      setBillReceiptType('bill');
      setPendingKotRedirectTableId(null);
      setBillOpen(true);
    });
  };
  const buildSplitBillReceiptConfig = useCallback(
    (billIndex, { isPaid = false, billNo = '', alreadyPrinted = false } = {}) => {
      const summaryBill = splitConfig.mode === 'items' ? activeItemSplitBills[billIndex] : activePeopleSplitBills[billIndex];
      const configuredBill = normalizedSplitBills[billIndex];
      if (!summaryBill || !configuredBill) return null;

      const companyDetails =
        configuredBill.type === 'company'
          ? {
            enabled: true,
            companyName: configuredBill.companyName.trim(),
            gstin: configuredBill.gstin.trim(),
            billingAddress: configuredBill.billingAddress.trim(),
            billingState: configuredBill.billingState.trim(),
            billingStateCode: configuredBill.billingStateCode.trim(),
            billingPincode: configuredBill.billingPincode.trim()
          }
          : null;

      // 'people' mode splits by a manually-entered amount per bill, not by which dishes belong to
      // whom — there's no real per-dish assignment to print. Printing the table's FULL item list
      // on every split copy AT FULL PRICE (the original, pre-§63 behaviour) was wrong: item lines
      // summed to the whole table's value while the printed subtotal below was only this bill's
      // own share — visibly inconsistent on a GST document with HSN codes (fixed 2026-08-12,
      // brain.md §63, by collapsing to one generic summary line instead).
      //
      // 2026-08-13, agent.md, explicit request — user wants real item names back even in People
      // mode. Reconciled with §63's original concern by PROPORTIONALLY SCALING every item's
      // price/amount to this bill's share of the table's total (splitRatio below), instead of
      // printing them at full table price — so the item lines still correctly SUM to the subtotal
      // printed underneath (Rate × Qty = Amount still holds per line, just at this bill's
      // effective rate), rather than reintroducing the exact mismatch §63 fixed. Quantity is left
      // as the real ordered quantity — only price/lineTotal are scaled.
      const tableItemsSubtotal = activeBillingItems.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);
      const splitRatio = tableItemsSubtotal > 0 ? (summaryBill.subtotal || 0) / tableItemsSubtotal : 0;
      // 2026-10-02 (tester/client request) — the scaled-down item rates above made the bill show a rate
      // (e.g. 50) the guest never ordered at. By People now prints every item at its REAL rate/amount,
      // the printed Subtotal is the table's full item total, and the rest of the table (the other
      // guests' share) appears as the Discount line — so Subtotal - Discount is still exactly this
      // bill's own share and tax / Grand Total / Net Payable are unchanged (they come from summaryBill).
      // Print-only: nothing saved (checkout payload, register totals) reads these printed values. If the
      // bill's amount is MORE than the table total (over-allocated) there is no remainder to show, so
      // that edge keeps the previous scaled-item behaviour.
      const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
      const peopleFullPriceStyle = splitConfig.mode !== 'items' && tableItemsSubtotal > 0
        && (summaryBill.subtotal || 0) <= tableItemsSubtotal + 0.005;
      const splitShareDiscount = peopleFullPriceStyle ? round2(tableItemsSubtotal - (summaryBill.subtotal || 0)) : 0;
      const receiptItems =
        splitConfig.mode === 'items'
          ? summaryBill.items
          : peopleFullPriceStyle
            ? activeBillingItems
            : activeBillingItems.map((item) => ({
              ...item,
              price: (Number(item.price) || 0) * splitRatio,
              lineTotal: (Number(item.lineTotal) || 0) * splitRatio,
            }));
      const printedSubtotal = peopleFullPriceStyle ? round2(tableItemsSubtotal) : summaryBill.subtotal;
      const printedDiscountAmount = round2((summaryBill.discountAmt || 0) + splitShareDiscount);
      const printedDiscountLabel = configuredBill.discountPercent > 0
        ? (splitShareDiscount > 0 ? `Discount (incl. ${configuredBill.discountPercent}%)` : `Discount (${configuredBill.discountPercent}%)`)
        : 'Discount';

      const now = new Date();
      const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

      // Settle Later (2026-08-10, HO Advance added 2026-08-11, Post to Room added 2026-08-16) — a
      // BTC/HO-Advance/Post-to-Room split bill's "confirm" print must read as a due notice, not a
      // paid receipt (same isDue/receiptType convention every other BTC/HO Advance/Post to Room
      // bill in this app already uses) — the whole point of choosing any of the three is that
      // nothing was actually collected yet, only deferred (to the guest, HO, or the room).
      // HO Advance is no longer deferred in Restaurant (2026-10-01) — plain collected tag, prints PAID.
      const isDeferred = configuredBill.paymentMethod === 'btc' || configuredBill.paymentMethod === 'room';

      return {
        ...(printConfig?.billCopyMarkEnabled ? { billCopyLabel: alreadyPrinted ? 'DUPLICATE' : 'ORIGINAL' } : {}),
        tableName: activeSelectedTable?.name || '',
        orderNoLabel: `${activeBillingOrderNo}-B${billIndex + 1}`,
        receiptLabel: billNo,
        dateStr,
        timeStr,
        items: receiptItems,
        subtotal: printedSubtotal,
        discountAmount: printedDiscountAmount,
        discountLabel: printedDiscountLabel,
        taxAmount: summaryBill.tax,
        taxLabel: activeTaxLabel,
        ...(activeSplitGst && { cgstAmount: Math.round((summaryBill.tax || 0) / 2 * 100) / 100, sgstAmount: Math.round((summaryBill.tax || 0) / 2 * 100) / 100 }),
        gstRegistered: !!(printConfig?.gstRegistered),
        grandTotal: summaryBill.grandTotal,
        grandTotalRounded: Math.round(summaryBill.grandTotal),
        // Split Bill prints the final Net Payable / Grand Total as "315.00" (2026-10-02, tester request).
        finalAmountDecimals: true,
        // By People copies list the whole table's items, so a per-copy saving would be wrong there.
        hideHappyHourSavings: splitConfig.mode !== 'items',
        roundOff: +(Math.round(summaryBill.grandTotal) - (summaryBill.grandTotal || 0)).toFixed(2),
        isPaid: isDeferred ? false : isPaid,
        receiptType: isDeferred && isPaid ? 'due' : 'bill',
        companyBillDetails: companyDetails,
        customerName: configuredBill.custName || '',
        paymentMethod: isPaid ? (configuredBill.paymentMethod || 'cash') : '',
        ...(isPaid && configuredBill.paymentMethod === 'split' && { splitPayments: usedSplitLegs(configuredBill.splitPayments) }),
        // Payment reference details (2026-08-14) — buildThermalReceiptHtml/buildA4ReceiptHtml
        // already know how to render these per paymentMethod (bank transfer/UPI/card), but this
        // config never passed them, so a paid split bill's printed/reprinted copy silently never
        // showed the reference the guest actually paid with, for ANY method — only the on-screen
        // dialog captured it. Harmless to always send all three; each template only reads the one
        // matching the active paymentMethod.
        bankTransferDetails: { bankName: configuredBill.bankTransferBankName || '', utrId: configuredBill.bankTransferUtrId || '' },
        upiDetails: { transactionId: configuredBill.upiTransactionId || '', app: configuredBill.upiApp || '' },
        cardDetails: { cardNo: configuredBill.cardNo || '', utrId: configuredBill.cardUtrId || '' },
        restaurant: withAbsoluteLogo(printConfig) || undefined,
      };
    },
    [
      activeBillingItems,
      activeBillingOrderNo,
      activeItemSplitBills,
      activePeopleSplitBills,
      activeSelectedTable,
      activeTaxLabel,
      normalizedSplitBills,
      splitConfig.mode,
      printConfig,
    ]
  );

  // Print All (2026-08-10) — prints every not-yet-printed split bill in one action, instead of
  // staff having to print each one individually. Fires each job directly through
  // printReceiptInBrowser/printA4ReceiptsInBrowser (no per-bill dialog interaction needed) rather
  // than routing through the shared BillReceiptDialog, which expects one bill and one manual
  // click at a time. Bill numbers are drawn sequentially (awaited one at a time in a for-of
  // loop) — never in parallel, so two bills
  // can never race for the same number off the shared counter.
  //
  // `format` (2026-08-13, agent.md) — 'thermal' (default) or 'a4', chosen via the confirm dialog
  // (PrintAllSplitBillsDialog) that now sits in front of this call — see openPrintAllConfirm below.
  //
  // A4 → ONE merged PDF (2026-08-14) — previously opened one popup window per bill (2 bills = 2
  // separate PDFs to save/print). User asked for a single combined document instead: every
  // pending bill's config is collected into one array and handed to printA4ReceiptsInBrowser once,
  // which renders them as separate `.page` divs (page-break between each) inside ONE window/PDF.
  // Thermal (2026-12-01) does the same through printReceiptsInBrowser: one browser print job,
  // one bill per page, since the local Print Agent that took one job per bill was removed.
  const handlePrintAllSplitBills = useCallback(async (format = 'thermal') => {
    const pendingIndices = normalizedSplitBills
      .map((_, index) => index)
      .filter((index) => !splitPrintedBills.has(index) && !splitPaidBills.has(index));
    if (!pendingIndices.length) return;

    // A4 popup-blocking fix (2026-08-13, agent.md) — the window MUST be opened here,
    // synchronously, before the loop below's `await fetchNextBillNo(...)` ever runs. Calling
    // window.open() AFTER an await is no longer treated as directly triggered by the click that
    // started this function, so most browsers silently block it. Only ONE window is needed now
    // (2026-08-14) since every bill merges into that same document — opened once, filled in after
    // the loop below finishes collecting every bill's config.
    // Thermal (2026-12-01) uses the same pre-opened window: every bill prints as one browser job.
    const preOpenedWindow = window.open('', '_blank', format === 'a4' ? 'width=900,height=700' : 'width=360,height=700');

    const failed = [];
    const drawnBillNos = {};
    const newlyPrinted = new Set(splitPrintedBills);
    const printConfigs = [];
    // Bills printed in THIS batch, saved to the Billing Register as pending (provisional) rows below —
    // see posController.splitCheckout (provisional:true). Same totals source as handleCompleteSplitOrder.
    const splitSummaryBills = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;
    const provisionalBills = [];

    for (const index of pendingIndices) {
      const configuredBill = normalizedSplitBills[index];
      if (configuredBill?.type === 'company' && (!configuredBill.companyName.trim() || !configuredBill.gstin.trim())) {
        failed.push(`Bill ${index + 1} (missing company name/GSTIN)`);
        continue;
      }
      // Reuse a number already drawn for this index instead of burning a fresh one (2026-08-12
      // fix, same convention as every other bill-number draw in this flow).
      const billNo = splitBillNos[index] || await fetchNextBillNo({ isBar: isActiveBarContext });
      if (!splitBillNos[index]) drawnBillNos[index] = billNo;
      const config = buildSplitBillReceiptConfig(index, { isPaid: false, billNo });
      if (!config) { failed.push(`Bill ${index + 1}`); continue; }
      printConfigs.push(config);
      newlyPrinted.add(index);
      const summaryBill = splitSummaryBills[index];
      if (summaryBill) {
        provisionalBills.push({
          billIndex: index,
          billNo,
          custName: configuredBill?.custName || '',
          customerPhone: '',
          companyName: configuredBill?.companyName || '',
          gstin: configuredBill?.gstin || '',
          billingAddress: configuredBill?.billingAddress || '',
          billingState: configuredBill?.billingState || '',
          billingStateCode: configuredBill?.billingStateCode || '',
          billingPincode: configuredBill?.billingPincode || '',
          subtotal: summaryBill.subtotal || 0,
          taxAmount: summaryBill.tax || 0,
          discountAmount: summaryBill.discountAmt || 0,
          includeTax: summaryBill.includeTax !== false,
          discountReason: summaryBill.discountReason || '',
          // Item snapshot (2026-11-12, agent.md bug fix) — only a "by items" split has a real
          // per-leg item assignment to send (see posController.splitCheckout's own comment on why
          // "by people" legs stay without one).
          items: splitConfig.mode === 'items' ? (summaryBill.items || []).map((item) => ({
            itemId: item.itemId || '',
            name: item.name || '',
            quantity: Number(item.quantity) || 1,
            unitPrice: Number(item.price ?? item.unitPrice) || 0,
            selectedUom: item.selectedUom || '',
            rateLabel: item.rateLabel || '',
            ...happyHourFields(item),
            isOpenItem: !!item.isOpenItem,
            category: item.category || '',
            status: item.status || '',
          })) : [],
        });
      }
    }

    if (!printConfigs.length) preOpenedWindow?.close();
    else if (format === 'a4') printA4ReceiptsInBrowser(printConfigs, preOpenedWindow);
    else printReceiptsInBrowser(printConfigs, preOpenedWindow);

    if (Object.keys(drawnBillNos).length) {
      setSplitBillNos((prev) => ({ ...prev, ...drawnBillNos }));
    }
    setSplitPrintedBills(newlyPrinted);

    const activeTableId = activeSelectedTable?.id;
    if (activeTableId && newlyPrinted.size > 0) {
      dispatch(markTableBillPrinted({ tableId: activeTableId, billPrinted: true }));
    }

    // Print All must make the printed split bills show in the Billing Register right away (same
    // "finalize now, collect later" idea as Print Final Bill's provisional row). Best-effort, like
    // that one: if it fails the bills were still printed, and the real Complete Order & Checkout
    // below is the backstop that creates/updates them. The order/table are NOT touched here.
    if (provisionalBills.length && activeCurrentOrder?.id) {
      try {
        await dispatch(splitCheckoutRestaurantOrder({ orderId: activeCurrentOrder.id, bills: provisionalBills, provisional: true })).unwrap();
      } catch (err) {
        console.error('Provisional split bills (Print All) failed to save:', err);
      }
    }

    dispatch(openSnackbar(failed.length
      ? { open: true, message: `Could not print: ${failed.join(', ')}. Fill required details and print individually.`, variant: 'alert', alert: { color: 'error' }, close: false }
      : { open: true, message: 'All split bills printed', variant: 'alert', alert: { color: 'success' }, close: false }));
  }, [normalizedSplitBills, splitPrintedBills, splitPaidBills, splitBillNos, isActiveBarContext, buildSplitBillReceiptConfig, dispatch, activeSelectedTable?.id, splitConfig.mode, activeItemSplitBills, activePeopleSplitBills, activeCurrentOrder?.id]);

  // Print All confirm dialog (2026-08-13, agent.md) — a format choice (Thermal/A4) + a review list
  // of exactly which bills are about to print, shown once before handlePrintAllSplitBills actually
  // fires the whole batch. Deliberately NOT a full BillReceiptDialog-style visual mock-up per bill
  // (that dialog "expects one bill and one manual click at a time", per the comment above) — a
  // batch action gets a batch-appropriate confirm screen instead, same tradeoff BillReceiptDialog
  // itself made for KOT-station printing.
  const [printAllConfirmOpen, setPrintAllConfirmOpen] = useState(false);
  const printAllPendingBills = useMemo(() => {
    const summaryBills = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;
    return normalizedSplitBills
      .map((configuredBill, index) => ({ configuredBill, summaryBill: summaryBills[index], index }))
      .filter(({ index }) => !splitPrintedBills.has(index) && !splitPaidBills.has(index))
      .map(({ configuredBill, summaryBill, index }) => ({
        index,
        label: configuredBill?.custName?.trim() || summaryBill?.label || `Bill ${index + 1}`,
        amount: summaryBill?.grandTotal || 0,
      }));
  }, [normalizedSplitBills, activeItemSplitBills, activePeopleSplitBills, splitConfig.mode, splitPrintedBills, splitPaidBills]);
  const [printAllPrinting, setPrintAllPrinting] = useState(false);
  const openPrintAllConfirm = useCallback(() => setPrintAllConfirmOpen(true), []);
  const handleConfirmPrintAll = useCallback(async (format) => {
    setPrintAllPrinting(true);
    try {
      await handlePrintAllSplitBills(format);
    } finally {
      setPrintAllPrinting(false);
      setPrintAllConfirmOpen(false);
    }
  }, [handlePrintAllSplitBills]);

  // Reprint (2026-08-14) — once every bill is printed (or paid), Print All's own button
  // disappears (nothing left "pending") and the individual per-bill print button no longer exists
  // either (removed in favor of Print All), leaving no way to redo the bill(s) as a PDF/print job.
  // Same confirm-dialog pattern as Print All above, just scoped to already-printed/paid bills
  // instead of pending ones, and never draws a new bill number — reuses whatever's already in
  // splitBillNos for that index (a reprint must never change the number on a bill already handed
  // to a guest).
  const [reprintConfirmOpen, setReprintConfirmOpen] = useState(false);
  const reprintPendingBills = useMemo(() => {
    const summaryBills = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;
    return normalizedSplitBills
      .map((configuredBill, index) => ({ configuredBill, summaryBill: summaryBills[index], index }))
      .filter(({ index }) => splitPrintedBills.has(index) || splitPaidBills.has(index))
      .map(({ configuredBill, summaryBill, index }) => ({
        index,
        label: configuredBill?.custName?.trim() || summaryBill?.label || `Bill ${index + 1}`,
        amount: summaryBill?.grandTotal || 0,
      }));
  }, [normalizedSplitBills, activeItemSplitBills, activePeopleSplitBills, splitConfig.mode, splitPrintedBills, splitPaidBills]);
  const [reprintPrinting, setReprintPrinting] = useState(false);
  const openReprintConfirm = useCallback(() => setReprintConfirmOpen(true), []);
  const handleReprintSplitBills = useCallback(async (format = 'a4') => {
    const indices = normalizedSplitBills
      .map((_, index) => index)
      .filter((index) => splitPrintedBills.has(index) || splitPaidBills.has(index));
    if (!indices.length) return;

    const preOpenedWindow = window.open('', '_blank', format === 'a4' ? 'width=900,height=700' : 'width=360,height=700');
    const printConfigs = [];

    for (const index of indices) {
      const billNo = splitBillNos[index];
      if (!billNo) continue; // shouldn't happen — a printed/paid bill always drew a number
      const config = buildSplitBillReceiptConfig(index, { isPaid: splitPaidBills.has(index), billNo, alreadyPrinted: true });
      if (!config) continue;
      printConfigs.push(config);
    }

    if (!printConfigs.length) preOpenedWindow?.close();
    else if (format === 'a4') printA4ReceiptsInBrowser(printConfigs, preOpenedWindow);
    else printReceiptsInBrowser(printConfigs, preOpenedWindow);
  }, [normalizedSplitBills, splitPrintedBills, splitPaidBills, splitBillNos, buildSplitBillReceiptConfig]);
  const handleConfirmReprint = useCallback(async (format) => {
    setReprintPrinting(true);
    try {
      await handleReprintSplitBills(format);
    } finally {
      setReprintPrinting(false);
      setReprintConfirmOpen(false);
    }
  }, [handleReprintSplitBills]);

  const handleMarkSplitBillPaid = useCallback(
    (billIndex) => {
      const billNo = splitBillNos[billIndex] || '';
      const alreadyPrinted = splitPrintedBills.has(billIndex) || splitPaidBills.has(billIndex);
      const config = buildSplitBillReceiptConfig(billIndex, { isPaid: true, billNo, alreadyPrinted });
      if (config) printReceiptInBrowser(config);
      setSplitPaidBills((prev) => new Set([...prev, billIndex]));

      const activeTableId = activeSelectedTable?.id;
      if (activeTableId) {
        dispatch(markTableBillPrinted({ tableId: activeTableId, billPrinted: true }));
      }
    },
    [buildSplitBillReceiptConfig, splitBillNos, splitPrintedBills, splitPaidBills, activeSelectedTable?.id, dispatch]
  );

  const handleCompleteSplitOrder = useCallback(async () => {
    const summaryBills = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;

    const bills = summaryBills.map((summaryBill, index) => {
      const configuredBill = normalizedSplitBills[index] || {};
      return {
        billNo: splitBillNos[index] || '',
        custName: configuredBill.custName || '',
        customerPhone: configuredBill.customerPhone || '',
        companyName: configuredBill.companyName || '',
        gstin: configuredBill.gstin || '',
        billingAddress: configuredBill.billingAddress || '',
        billingState: configuredBill.billingState || '',
        billingStateCode: configuredBill.billingStateCode || '',
        billingPincode: configuredBill.billingPincode || '',
        paymentMethod: configuredBill.paymentMethod || 'cash',
        splitPayments: configuredBill.paymentMethod === 'split' ? usedSplitLegs(configuredBill.splitPayments) : [],
        billCopyPrinted: splitPrintedBills.has(index) || splitPaidBills.has(index),
        subtotal: summaryBill.subtotal || 0,
        taxAmount: summaryBill.tax || 0,
        discountAmount: summaryBill.discountAmt || 0,
        includeTax: summaryBill.includeTax !== false,
        discountReason: summaryBill.discountReason || '',
        // Item snapshot (2026-11-12, agent.md bug fix) — same reasoning as the provisional
        // (Print All) payload above; only a "by items" split has a real per-leg item assignment.
        items: splitConfig.mode === 'items' ? (summaryBill.items || []).map((item) => ({
          itemId: item.itemId || '',
          name: item.name || '',
          quantity: Number(item.quantity) || 1,
          unitPrice: Number(item.price ?? item.unitPrice) || 0,
          selectedUom: item.selectedUom || '',
          rateLabel: item.rateLabel || '',
          ...happyHourFields(item),
          isOpenItem: !!item.isOpenItem,
          category: item.category || '',
          status: item.status || '',
        })) : [],
        // Payment reference details (2026-08-11) — server only persists the block matching
        // paymentMethod; harmless to always send all four.
        chequeDetails: { chequeNo: configuredBill.chequeNo || '', chequeDate: configuredBill.chequeDate || '', bankName: configuredBill.chequeBankName || '' },
        bankTransferDetails: { bankName: configuredBill.bankTransferBankName || '', utrId: configuredBill.bankTransferUtrId || '' },
        upiDetails: { transactionId: configuredBill.upiTransactionId || '', app: configuredBill.upiApp || '' },
        cardDetails: { cardNo: configuredBill.cardNo || '', utrId: configuredBill.cardUtrId || '' },
        // Post to Room (2026-08-16) — same hotel-integration fields checkoutOrder/splitCheckout
        // already save on a normal (non-split-bill) room-posted PosTransaction; this whole
        // split-bill entry defers its full amount to the room (server computes roomPostAmount).
        postToRoom: configuredBill.paymentMethod === 'room',
        hotelBookingId: configuredBill.paymentMethod === 'room' ? (configuredBill.hotelBookingId || '') : '',
        hotelRoomNumber: configuredBill.paymentMethod === 'room' ? (configuredBill.hotelRoomNumber || '') : '',
        hotelGuestName: configuredBill.paymentMethod === 'room' ? (configuredBill.hotelGuestName || '') : '',
      };
    });

    try {
      await dispatch(splitCheckoutRestaurantOrder({ orderId: activeCurrentOrder?.id, bills })).unwrap();
    } catch (error) {
      // Split bills were already printed (handlePrintAllSplitBills/handleMarkSplitBillPaid)
      // before this final save runs — on failure, keep all split state intact (don't clear the
      // split dialog/printed-bills tracking, don't navigate away) so staff can retry the save
      // instead of the bills silently vanishing from Billing Register.
      dispatch(openSnackbar({
        open: true,
        message: `Split bills were printed but NOT saved (${error?.message || 'checkout failed'}). Please retry.`,
        variant: 'alert',
        alert: { color: 'error' },
        close: false
      }));
      return;
    }

    updateSplitConfigState({ open: false });
    setSplitPaidBills(new Set());
    setSplitPrintedBills(new Set());
    setSplitBillNos({});
    setSelectedTableId(null);
    navigate(backRoute, { replace: true, state: {} });
  }, [
    splitPrintedBills,
    splitPaidBills,
    activeCurrentOrder,
    activeItemSplitBills,
    activePeopleSplitBills,
    dispatch,
    navigate,
    normalizedSplitBills,
    splitBillNos,
    splitConfig.mode,
    updateSplitConfigState,
  ]);

  const handlePaidReceiptComplete = async () => {
    if (paidReceiptHandledRef.current) return; // already processed this bill — see ref comment above
    paidReceiptHandledRef.current = true;
    const paymentPayload = paymentResult;
    const completedTableKey = activeDineInTableId || activeSelectedTable?.id;
    setPaymentResult(null);
    setPostedRoom(null);
    setStaffDiscountApplied(false);
    setNcTag(null);
    setPaymentOpen(false);
    setBillOpen(false);

    if (activeOrderType === 'dine-in') {
      // Consumed once per bill, then reset — a later bill on this same table must not inherit a
      // stale checked box from this one.
      const sendPref = billSendPrefRef.current;
      billSendPrefRef.current = { sendWhatsapp: false, sendEmail: false, email: '' };
      let tableStillOpen = false;
      const saving = generateBill({
        ...paymentPayload,
        sendWhatsapp: sendPref.sendWhatsapp,
        billCopyPrinted: paidReceiptPrintedRef.current
      });
      setSelectedTableId(null);
      navigate('/table', { replace: true, state: {} });
      try {
        const tx = await saving;
        tableStillOpen = tx?.tableStillOpen === true;
        if (sendPref.sendEmail && sendPref.email && tx?._id) {
          sendBillEmailById(tx._id, sendPref.email).catch(() => {
            dispatch(openSnackbar({
              open: true,
              message: 'Bill saved, but sending it via Email failed.',
              variant: 'alert',
              alert: { color: 'warning' },
            }));
          });
        }
      } catch (error) {
        // The receipt was already printed and handed to the guest (BillReceiptDialog's
        // onAfterPrint fired before this ran) but the checkout save failed, so no PosTransaction
        // exists — this bill will NOT show in Billing Register. Leave the table/order exactly as
        // they were (don't clear guest details, keep table open) so staff notice the table is
        // still open and can retry checkout instead of losing the bill silently.
        dispatch(openSnackbar({
          open: true,
          message: `Bill was printed but NOT saved (${error?.message || 'checkout failed'}). The table has been kept open — please retry checkout.`,
          variant: 'alert',
          severity: 'error',
          alert: { color: 'error' },
          close: false
        }));
        return;
      }
      if (tableStillOpen) {
        // The other part of this table's bill is still waiting, so its guest details stay.
        const [paid, waiting] = paymentPayload?.billPart === 'bar' ? ['Bar', 'food'] : ['Food', 'bar'];
        dispatch(openSnackbar({ open: true, message: `${paid} bill saved. The table stays open for the ${waiting} bill.`, variant: 'alert', alert: { color: 'success' }, close: true }));
      } else if (completedTableKey) {
        setGuestDetailsByTable((prev) => {
          const next = { ...prev };
          delete next[completedTableKey];
          return next;
        });
        setPaxConfirmedTableIds((prev) => {
          const next = { ...prev };
          delete next[completedTableKey];
          return next;
        });
      }
      return;
    }

    handleStandaloneReset(activeOrderType);
    setSelectedTableId(null);
    navigate(backRoute, { replace: true, state: {} });
  };

  // White Bill and NC close a table the same way: leave at once, and say so if it was refused.
  const closeDineInTable = async (checkout, billName) => {
    const completedTableKey = activeDineInTableId || activeSelectedTable?.id;
    const saving = checkout();
    setSelectedTableId(null);
    navigate('/table', { replace: true, state: {} });
    try {
      await saving;
    } catch (error) {
      dispatch(openSnackbar({
        open: true,
        message: `${billName} was printed but NOT saved (${error?.message || 'checkout failed'}). The table has been kept open.`,
        variant: 'alert',
        severity: 'error',
        alert: { color: 'error' },
        close: false
      }));
      return;
    }
    if (!completedTableKey) return;
    setGuestDetailsByTable((prev) => {
      const next = { ...prev };
      delete next[completedTableKey];
      return next;
    });
    setPaxConfirmedTableIds((prev) => {
      const next = { ...prev };
      delete next[completedTableKey];
      return next;
    });
  };

  // Fires after a White Bill (price-less verification receipt) is printed from
  // ProcessPaymentDialog — no payment is collected, so instead of the normal paid
  // checkout this just closes the order/KOT and frees the table for cleaning ("dirty").
  const handleWhiteBillComplete = async (billNo = '', whiteBillRemark = '') => {
    setPaymentOpen(false);
    setPostedRoom(null);
    setStaffDiscountApplied(false);
    setNcTag(null);

    if (activeOrderType === 'dine-in') {
      await closeDineInTable(() => generateWhiteBillCheckout(billNo, whiteBillRemark), 'The White Bill');
      return;
    }

    if (activeOrderType === 'room-service' && roomServiceOrderId) {
      await dispatch(checkoutRestaurantOrder({
        orderId: roomServiceOrderId,
        payload: { isWhiteBillCheckout: true, billNo, whiteBillRemark },
      }));
    }

    handleStandaloneReset(activeOrderType);
    setSelectedTableId(null);
    navigate(backRoute, { replace: true, state: {} });
  };

  // Toggles the tenant-configured, locked Staff Discount for the active order — the actual
  // percentage lives in printConfig.staffDiscountPercent and is applied by ProcessPaymentDialog.
  const handleToggleStaffDiscount = () => setStaffDiscountApplied((prev) => !prev);

  // Handle per-table status changes; write KOT to localStorage when status = 'cooking'
  const handleTableStatusChange = async (tableId, newStatus, orderItems, orderType, sourceOrder = null) => {
    setTableStatuses((prev) => ({ ...prev, [tableId]: newStatus }));
    if (orderType !== 'dine-in') return;
    const order = sourceOrder || currentOrder || (tableOrders[tableId] || [])[0];
    const table = tables.find((entry) => entry.id === tableId);
    if (!order || !orderItems?.length) return;

    await dispatch(
      syncRestaurantKitchenTicket({
        order,
        status: newStatus,
        items: orderItems,
        table,
        orderType
      })
    );
  };

  // Tag this table's order to a hotel room — no checkout yet. Staff adds items normally;
  // payment happens in ProcessPaymentDialog. chargeToRoom (2026-07-11) distinguishes the two
  // tag intents sharing this same picker: true (default, "Post to Room" button) means the room
  // folio is charged at hotel checkout; false ("In-House Guest" button) means the guest is
  // paying now at the restaurant counter, and the room is tagged only so the bill still shows
  // in the guest's folio history (ProcessPaymentDialog defaults the payment method accordingly).
  const handleTablePostToRoom = ({ booking, chargeToRoom }) => {
    setPostedRoom({ ...booking, chargeToRoom: chargeToRoom !== false });
  };

  // Pax for a Room Service order (2026-07-10) — record-keeping only, doesn't affect pricing.
  // A guest whose room booking has pax=2 might order for 4 people; this is tracked the same way
  // dine-in already tracks pax, via Order.guests (already read by KOT Register/Billing
  // Register/NC Report/Tally exports — see brain.md). Reuses the standaloneOrders['room-service']
  // state bucket, which already had a `guests` field (defaulting to 1) that was simply never
  // exposed in the UI or sent when the order is first created.
  const handleRoomServiceGuestsChange = (guests) => {
    const g = Math.max(1, Number(guests) || 1);
    updateStandaloneOrder('room-service', (order) => ({ ...order, guests: g }));
    // Order already persisted (post first KOT print) — update it immediately, same convention
    // as dine-in's assignGuests.
    if (roomServiceOrderId) {
      dispatch(updateRestaurantOrder({ id: roomServiceOrderId, payload: { guests: g } }));
    }
  };

  // Room Service Dine/Bar (2026-08-10, auto-classified since 2026-09-21 — agent.md, client
  // request). Was a manual toggle staff had to remember to click separately from adding items;
  // real bug found live: a bar-categorized item ("Tuborg") was added without flipping it, so the
  // order saved roomServiceBillMode:"dine" and showed under Restaurant (Food) in Guest Account
  // even though the only item on it was a beer. Now purely derived from the order's own items
  // (deriveRoomServiceBillMode) by the effect below — this setter is what actually persists it
  // (local + server, if the order already exists), same optimistic-then-persist-if-exists pattern
  // as handleRoomServiceGuestsChange above. Still affects Open Item's default category and
  // pre-fills the checkout-time bill-sequence toggle (ProcessPaymentDialog reads it via
  // initialRoomServiceBillMode), same as before.
  const handleRoomServiceBillModeChange = (mode) => {
    const m = mode === 'bar' ? 'bar' : 'dine';
    updateStandaloneOrder('room-service', (order) => ({ ...order, roomServiceBillMode: m }));
    if (roomServiceOrderId) {
      dispatch(updateRestaurantOrder({ id: roomServiceOrderId, payload: { roomServiceBillMode: m } }));
    }
  };

  // Auto-classify Room Service Bar/Dine from the cart's actual items (2026-09-21, agent.md) —
  // runs whenever the room-service cart's items change (add/remove/qty), so a bar item added
  // AFTER the order was already created (roomServiceOrderId set) still correctly escalates the
  // order to "bar" and persists it, not just the very first KOT print. Only escalates dine→bar,
  // never silently downgrades bar→dine while items are still settling (deriveRoomServiceBillMode
  // itself is order-independent — it re-evaluates the full current item list every time, so
  // removing the last bar item does correctly revert to "dine", it just never happens mid-add).
  useEffect(() => {
    if (activeOrderType !== 'room-service') return;
    const items = standaloneOrders['room-service']?.items;
    if (!items?.length) return;
    const derived = deriveRoomServiceBillMode(items, menuItemsCatalog);
    if (derived !== (standaloneOrders['room-service']?.roomServiceBillMode || 'dine')) {
      handleRoomServiceBillModeChange(derived);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrderType, standaloneOrders['room-service']?.items, menuItemsCatalog]);

  // Tag this order NC — no checkout yet. Staff continues as normal (KOT still prints, kitchen
  // still prepares it); the price-less bill is generated later from the Payment step.
  const handleTagNc = (reason) => setNcTag({ reason: String(reason || '').trim() });
  const handleClearNcTag = () => setNcTag(null);

  // Fires after an NC (Non-Chargeable) price-less bill is printed from ProcessPaymentDialog —
  // mirrors handleWhiteBillComplete exactly (see its comment for the full rationale): no payment
  // is collected, so instead of the normal paid checkout this just closes the order/KOT and frees
  // the table for cleaning.
  const handleNcBillComplete = async (billNo = '', ncReason = '') => {
    setPaymentOpen(false);
    setPostedRoom(null);
    setStaffDiscountApplied(false);
    setNcTag(null);

    if (activeOrderType === 'dine-in') {
      await closeDineInTable(() => generateNcCheckout(billNo, ncReason), 'The NC bill');
      return;
    }

    if (activeOrderType === 'room-service' && roomServiceOrderId) {
      await dispatch(checkoutRestaurantOrder({
        orderId: roomServiceOrderId,
        payload: { isNonChargeable: true, ncReason, billNo },
      }));
    }

    handleStandaloneReset(activeOrderType);
    setSelectedTableId(null);
    navigate(backRoute, { replace: true, state: {} });
  };

  return (
    <>
      {/* Split Bill resume loading overlay (2026-08-14) — see resumeOrStartSplitBill's comment.
          Blocks the Order Panel underneath instead of leaving it bare/interactive during the
          fetch that decides whether to resume the saved split session. unmountOnExit: a hidden spinner left on
          the page keeps animating and kept the whole screen busy. */}
      <Backdrop open={resumingSplitBill} unmountOnExit sx={{ zIndex: (theme) => theme.zIndex.modal + 1, color: '#fff' }}>
        <Stack spacing={1.5} alignItems="center">
          <CircularProgress color="inherit" />
          <Typography sx={{ color: '#fff', fontWeight: 600 }}>Resuming Split Bill…</Typography>
        </Stack>
      </Backdrop>

      {/* POS Mode Wrapper that locks background scroll */}
      <Box
        sx={isPosRoute ? {
          height: { xs: 'auto', lg: 'calc(100vh - 105px)' },
          maxHeight: { lg: 'calc(100vh - 105px)' },
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          overscrollBehavior: 'none',
          boxSizing: 'border-box'
        } : {}}
      >
        {/* Top Header Ribbon in POS Mode matching Screenshot 2 */}
        {isPosRoute && (
        <Box
          sx={{
            mb: 2,
            p: { xs: 1.5, md: 2 },
            bgcolor: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid rgba(148,163,184,0.18)',
            boxShadow: '0 4px 20px rgba(15,23,42,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: { xs: 'wrap', md: 'nowrap' },
            gap: 1.5,
            flexShrink: 0
          }}
        >
          {/* Left: Back Arrow + Table Title + DINE-IN tag + Zone tag + Subtitle */}
          <Stack direction="row" spacing={1.5} alignItems="center">
            <IconButton
              onClick={leaveWithKotCheck(async () => {
                const wasDirectEditing = Boolean(directEditOrderId);
                setDirectEditOrderId(null);
                const currentOrderId = activeCurrentOrder?.id || activeCurrentOrder?._id;
                const isUnconfirmedDraft =
                  !wasDirectEditing &&
                  activeOrderType === 'dine-in' &&
                  Boolean(currentOrderId) &&
                  activeCurrentOrder?.status === 'ordering' &&
                  !confirmedOrderIdSet.has(currentOrderId);

                if (isUnconfirmedDraft) {
                  await cancelOrderById(currentOrderId, activeDineInTableId);
                  setGuestDetailsByTable((prev) => {
                    const next = { ...prev };
                    delete next[activeDineInTableId];
                    return next;
                  });
                }
                navigate(backRoute, { replace: true, state: {} });
              })}
              sx={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                bgcolor: '#F8FAFC',
                border: '1.2px solid #E2E8F0',
                color: '#131E2C',
                '&:hover': { bgcolor: '#F1F5F9' }
              }}
            >
              <ArrowBackRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>

            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                <Typography variant="h3" sx={{ fontWeight: 900, color: '#131E2C', fontSize: { xs: '1.1rem', md: '1.35rem' } }}>
                  {activeSelectedTable?.name || (activeOrderType === 'take-away' ? 'Take Away' : activeOrderType === 'delivery' ? 'Delivery' : 'Table Order')}
                </Typography>

                <Box
                  sx={{
                    px: 1.1,
                    py: 0.25,
                    borderRadius: '12px',
                    bgcolor: '#FFF3EE',
                    border: '1px solid #FFD5C8',
                    color: '#DE5A3D',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    textTransform: 'uppercase'
                  }}
                >
                  🍽️ {getOrderTypeLabel(activeOrderType)}
                </Box>

                {activeOrderType === 'dine-in' && activeSelectedTable?.area && (
                  <Box
                    sx={{
                      px: 1.1,
                      py: 0.25,
                      borderRadius: '12px',
                      bgcolor: '#E6F4EA',
                      border: '1px solid #A7F3D0',
                      color: '#059669',
                      fontSize: '0.72rem',
                      fontWeight: 800
                    }}
                  >
                    {activeSelectedTable.area}
                  </Box>
                )}

                {/* Sale Type inline picker (2026-11-23) — moved up next to the channel badge, out of
                    OrderPanel's own separate banner row, per user request. Writes currentOrder.
                    channelType, same field the dashboard's Sales by Channels groups by. */}
                {saleTypeMasters.length > 0 && (
                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <Select
                      displayEmpty
                      value={activeCurrentOrder?.channelType || ''}
                      onChange={(e) => setOrderEvent(!!activeCurrentOrder?.isEvent, e.target.value)}
                      sx={{
                        bgcolor: 'rgba(99,102,241,0.1)',
                        borderRadius: '12px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        color: '#6366F1',
                        '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(99,102,241,0.3)' },
                        '& .MuiSelect-select': { py: 0.5 }
                      }}
                    >
                      <MenuItem value=""><em>Sale Type</em></MenuItem>
                      {saleTypeMasters.map((t) => (
                        <MenuItem key={t._id || t.id || t.name} value={t.name}>{t.name}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
              </Stack>
              <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600, display: 'block', mt: 0.2 }}>
                {activeOrderType === 'take-away'
                  ? 'Take Away Order · Quick Counter Billing'
                  : activeOrderType === 'delivery'
                  ? 'Home Delivery Order · Doorstep Dispatch'
                  : 'Live Table Order · Active Waiter Assigned'}
              </Typography>
            </Box>
          </Stack>

          {happyHourBar}

          {/* Right: StatusChip + Action Icons + PAX Stepper + View Switcher + Close Button */}
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            {/* Quick Action Icons & Status Chip (StatusChip First on Left, then Buttons) */}
            {activeOrderType === 'dine-in' && (
              <Stack direction="row" spacing={1} alignItems="center">
                {/* Status Chip (1st position) */}
                <StatusChip status={activeSelectedTable?.status || 'Occupied'} billPrinted={activeSelectedTable?.billPrinted} size="small" />

                {/* Guest Details Icon */}
                <Tooltip title={guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? 'Edit Details' : 'Guest Details'} arrow>
                  <IconButton
                    onClick={() => {
                      const currentKey = activeDineInTableId || activeSelectedTable?.id;
                      if (currentKey) {
                        const existingPax = activeCurrentOrder?.guests || activeSelectedTable?.guestsCurrent;
                        setGuestInputValue(existingPax ? String(existingPax) : '2');
                        setCreateOrderGuests(existingPax || 2);
                        setCreateOrderTarget(currentKey);
                      }
                    }}
                    size="small"
                    sx={{
                      position: 'relative',
                      width: 36,
                      height: 36,
                      borderRadius: 2.5,
                      border: '1.5px solid',
                      borderColor: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? '#6366f1' : 'rgba(148,163,184,0.35)',
                      color: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? '#6366f1' : 'text.secondary',
                      bgcolor: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? 'rgba(99,102,241,0.06)' : 'transparent',
                      '&:hover': { borderColor: '#6366f1', bgcolor: 'rgba(99,102,241,0.08)', color: '#6366f1' }
                    }}
                  >
                    <PersonRoundedIcon sx={{ fontSize: 18 }} />
                    {guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name && (
                      <Box sx={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', bgcolor: '#22c55e' }} />
                    )}
                  </IconButton>
                </Tooltip>

                {/* NC (Non-Chargeable) */}
                {!!printConfig?.ncEnabled && !isWaiterRole && (
                  <Tooltip title={ncTag ? `NC Tagged ✓ — ${ncTag.reason || 'Non-Chargeable'}` : 'NC — Non-Chargeable'} arrow>
                    <IconButton
                      onClick={() => {
                        if (ncTag) {
                          handleClearNcTag();
                          return;
                        }
                        setNcReason('');
                        setNcDialogOpen(true);
                      }}
                      size="small"
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 2.5,
                        border: '1.5px solid',
                        ...(ncTag
                          ? { bgcolor: '#f59e0b', color: '#fff', borderColor: '#f59e0b', '&:hover': { bgcolor: '#d97706', borderColor: '#d97706' } }
                          : { borderColor: '#f59e0b', color: '#d97706', '&:hover': { bgcolor: 'rgba(245,158,11,0.08)', borderColor: '#f59e0b' } }
                        )
                      }}
                    >
                      <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: -0.5 }}>NC</Typography>
                    </IconButton>
                  </Tooltip>
                )}

                {/* Hotel Post to Room */}
                {hasHotelModule && (
                  <Tooltip title={postedRoom && postedRoom.chargeToRoom !== false ? 'Change Room' : 'Post to Room'} arrow>
                    <IconButton
                      onClick={() => setRequestedOrderPanelAction('post-to-room')}
                      size="small"
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 2.5,
                        border: '1.5px solid',
                        ...(postedRoom && postedRoom.chargeToRoom !== false
                          ? { bgcolor: '#4f46e5', color: '#fff', borderColor: '#4f46e5', '&:hover': { bgcolor: '#4338ca', borderColor: '#4338ca' } }
                          : { borderColor: '#4f46e5', color: '#4f46e5', '&:hover': { bgcolor: 'rgba(79,70,229,0.06)', borderColor: '#4f46e5' } }
                        )
                      }}
                    >
                      <HotelRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                )}

                {/* Hotel In-House Guest Lookup */}
                {hasHotelModule && (
                  <Tooltip title="Lookup In-House Hotel Guest" arrow>
                    <IconButton
                      onClick={() => setRequestedOrderPanelAction('in-house-guest')}
                      size="small"
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 2.5,
                        border: '1.5px solid',
                        ...(postedRoom && postedRoom.chargeToRoom === false
                          ? { bgcolor: '#0d9488', color: '#fff', borderColor: '#0d9488', '&:hover': { bgcolor: '#0f766e', borderColor: '#0f766e' } }
                          : { borderColor: '#0d9488', color: '#0d9488', '&:hover': { bgcolor: 'rgba(13,148,136,0.06)', borderColor: '#0d9488' } }
                        )
                      }}
                    >
                      <BadgeRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                )}

                {/* Staff Discount */}
                {!!printConfig?.staffDiscountEnabled && (
                  <Tooltip title={staffDiscountApplied ? 'Staff Discount ✓' : 'Staff Discount'} arrow>
                    <IconButton
                      onClick={handleToggleStaffDiscount}
                      size="small"
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: 2.5,
                        border: '1.5px solid',
                        ...(staffDiscountApplied
                          ? { bgcolor: '#6366f1', color: '#fff', borderColor: '#6366f1', '&:hover': { bgcolor: '#4f46e5', borderColor: '#4f46e5' } }
                          : { borderColor: '#6366f1', color: '#6366f1', '&:hover': { bgcolor: 'rgba(99,102,241,0.06)', borderColor: '#6366f1' } }
                        )
                      }}
                    >
                      <DiscountRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
            )}

            {/* View Switcher Toggle (Cards vs Visual Photo) */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                p: 0.4,
                borderRadius: '24px',
                bgcolor: '#F8FAFC',
                border: '1px solid #E2E8F0'
              }}
            >
              <Button
                size="small"
                variant={menuViewMode === 'cards' ? 'contained' : 'text'}
                onClick={() => setMenuViewMode('cards')}
                startIcon={<GridViewRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{
                  borderRadius: '20px',
                  px: 1.5,
                  py: 0.4,
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  bgcolor: menuViewMode === 'cards' ? '#DE5A3D' : 'transparent',
                  color: menuViewMode === 'cards' ? '#FFFFFF' : '#64748B',
                  minWidth: 'auto',
                  boxShadow: menuViewMode === 'cards' ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
                  '&:hover': { bgcolor: menuViewMode === 'cards' ? '#C8482D' : 'rgba(0,0,0,0.04)' }
                }}
              >
                Cards
              </Button>
              <Button
                size="small"
                variant={menuViewMode === 'visual' ? 'contained' : 'text'}
                onClick={() => setMenuViewMode('visual')}
                startIcon={<PhotoSizeSelectActualRoundedIcon sx={{ fontSize: 16 }} />}
                endIcon={menuViewMode === 'visual' ? <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#FEF08A' }} /> : null}
                sx={{
                  borderRadius: '20px',
                  px: 1.5,
                  py: 0.4,
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  textTransform: 'none',
                  bgcolor: menuViewMode === 'visual' ? '#DE5A3D' : 'transparent',
                  color: menuViewMode === 'visual' ? '#FFFFFF' : '#64748B',
                  minWidth: 'auto',
                  boxShadow: menuViewMode === 'visual' ? '0 2px 8px rgba(222,90,61,0.3)' : 'none',
                  '&:hover': { bgcolor: menuViewMode === 'visual' ? '#C8482D' : 'rgba(0,0,0,0.04)' }
                }}
              >
                Visual Photo
              </Button>
            </Box>

            {/* Circular Close Button */}
            <IconButton
              onClick={leaveWithKotCheck(async () => {
                const wasDirectEditing = Boolean(directEditOrderId);
                setDirectEditOrderId(null);
                const currentOrderId = activeCurrentOrder?.id || activeCurrentOrder?._id;
                const isUnconfirmedDraft =
                  !wasDirectEditing &&
                  activeOrderType === 'dine-in' &&
                  Boolean(currentOrderId) &&
                  activeCurrentOrder?.status === 'ordering' &&
                  !confirmedOrderIdSet.has(currentOrderId);

                if (isUnconfirmedDraft) {
                  await cancelOrderById(currentOrderId, activeDineInTableId);
                  setGuestDetailsByTable((prev) => {
                    const next = { ...prev };
                    delete next[activeDineInTableId];
                    return next;
                  });
                }
                navigate(backRoute, { replace: true, state: {} });
              })}
              sx={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                bgcolor: '#F8FAFC',
                border: '1.2px solid #E2E8F0',
                color: '#64748B',
                '&:hover': { bgcolor: '#F1F5F9', color: '#131E2C' }
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>
        </Box>
      )}

      <Grid
        container
        spacing={isPosRoute ? 2.5 : 0}
        sx={isPosRoute ? {
          height: { xs: 'auto', lg: 'calc(100vh - 240px)' },
          maxHeight: { lg: 'calc(100vh - 240px)' },
          minHeight: 0,
          flexGrow: 1
        } : {}}
      >
        {isPosRoute ? (
          <Grid size={{ xs: 12, lg: 8, xl: 8.2 }} sx={{ order: { xs: 2, lg: 1 }, height: { xs: '70vh', lg: '100%' }, maxHeight: { lg: '100%' }, minHeight: { xs: 480, lg: 0 } }}>
            <Box
              sx={{
                height: '100%',
                maxHeight: { lg: '100%' },
                minHeight: 0,
                bgcolor: '#FFFFFF',
                borderRadius: 4,
                border: '1px solid rgba(148,163,184,0.18)',
                boxShadow: '0 10px 30px rgba(15,23,42,0.04)',
                p: { xs: 2, md: 3 },
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
              }}
            >
              <MenuList
                barSubCategories={!!printConfig?.barSubCategoryEnabled}
                happyHourLabels={happyHourScreen.labels}
                categories={displayMenuCategories}
                activeCategory={activeCategory}
                onCategoryChange={setActiveCategory}
                menuSearch={menuSearch}
                onSearchChange={setMenuSearch}
                categorySearch={categorySearch}
                onCategorySearchChange={setCategorySearch}
                items={displayMenuItems}
                onAddItem={handleActiveAddItem}
                onQuantityChange={handleActiveQuantityChange}
                orderItems={activeOrderItems}
                onOpenItemClick={() => setOpenItemDialogOpen(true)}
                disabled={activeOrderType === 'dine-in' ? !selectedTable : false}
                viewMode={menuViewMode}
              />
            </Box>
          </Grid>
        ) : showFloorFlow ? (
          <Grid size={12} sx={{ order: 1 }}>
            <Box sx={{ width: '100%', position: 'relative' }}>
              {/* Floating Table Filter Badge pinned to top-[82px] right-0 */}
              <FloatingTableFilterBadge
              isHeaderCollapsed={isHeaderCollapsed}
              onToggleCollapse={() => {
                if (isHeaderCollapsed) {
                  setIsHeaderCollapsed(false);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  setIsHeaderCollapsed(true);
                }
              }}
              selectedStatus={selectedStatus}
              onStatusChange={setSelectedStatus}
              statusCounts={statusCounts}
            />

            {/* Collapsible Floor Operations Header */}
            <Collapse in={!isHeaderCollapsed} timeout={450} easing="cubic-bezier(0.4, 0, 0.2, 1)">
              <Box
                sx={{
                  opacity: isHeaderCollapsed ? 0 : 1,
                  transform: isHeaderCollapsed ? 'translateY(-10px)' : 'translateY(0)',
                  transition: 'opacity 0.35s ease, transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
              >
                <FloorOperationsHeader
                  tableZoom={tableZoom}
                  onTableZoomChange={setTableZoom}
                  pills={floorViewPills}
                  selectedTableView={selectedTableView}
                  onTableViewChange={setSelectedTableView}
                  selectedStatus={selectedStatus}
                  onStatusChange={setSelectedStatus}
                  selectedZone={selectedZone}
                  onZoneChange={setSelectedZone}
                  layoutMode={layoutMode}
                  onLayoutModeChange={setLayoutMode}
                  floorZones={floorZones}
                  zoneCounts={zoneCounts}
                  statusCounts={statusCounts}
                  canCreateTables={canCreateTables}
                  onCreateTable={handleOpenCreateTable}
                  isCashierTableView={isCashierTableView}
                />
              </Box>
            </Collapse>

            {/* Responsive Table Card Matrix (Compact 6x4 / 5x4 Grid) */}
            <Box
              sx={{
                pt: isHeaderCollapsed ? 0.75 : 0,
                transition: 'padding-top 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
              }}
            >
              {isWaiterRole && myStaffId ? (
                <MyTablesBar mine={myTables.length} total={tables.length} onlyMine={showingMyTables} onChange={setOnlyMyTables} />
              ) : null}
              <TableGrid
                zoom={tableZoom}
                getAreaName={getFloorZone}
                frozen={addKotModalOpen}
                tables={visibleTables}
                isLoading={floorDataLoading}
                tableOrders={tableOrders}
                confirmedTableOrders={confirmedTableOrders}
                currentTime={currentTime}
                selectedTableId={selectedTableId}
                onOpenTable={handleTableSelect}
                onReserve={setReservationTarget}
                onMarkAvailable={markTableAvailable}
                onDeleteTable={handleDeleteTable}
                onEditTable={handleEditTable}
                onClearBillPrinted={clearBillPrinted}
                showClearBillPrintedAction={isSuperAdmin}
                onQuickKot={(tableId) => {
                  setSelectedTableId(tableId);
                  const existing = tableOrders[tableId] || [];
                  const reusable = existing.find((o) => o.status === 'ordering' && !confirmedOrderIdSet.has(o.id || o._id));
                  setSelectedOrderId(reusable ? (reusable.id || reusable._id) : '__pending_new__');
                  setAddKotModalOpen(true);
                  addKotForTable(tableId).catch(() => {});
                }}
                onQuickPay={(table) => {
                  setSelectedTableId(table.id);
                  runAfterBillPricing('open', table.id, () => setPaymentOpen(true));
                }}
                showDeleteAction={canCreateTables && !isCashierTableView}
                showEditAction={canCreateTables && !isCashierTableView}
                showReserveAction={!isCashierTableView}
                isSidebarOpen={Boolean(isSidebarOpen)}
              />
            </Box>
          </Box>
        </Grid>
        ) : null}

        <Grid
          size={{ xs: 12, md: !isPosRoute && showOrderFlow ? 10 : 12, lg: isPosRoute ? 4 : 6, xl: isPosRoute ? 3.8 : 6 }}
          sx={{
            order: { xs: 2, lg: 2 },
            display: isPosRoute || (showOrderFlow && !addKotModalOpen) ? 'flex' : 'none',
            flexDirection: 'column',
            width: '100%',
            mx: !isPosRoute && showOrderFlow ? 'auto' : 0,
            // Stacked below lg, both panels scroll inside, so each needs a height of its own there.
            ...(isPosRoute && {
              height: { xs: '75vh', lg: '100%' },
              maxHeight: { lg: '100%' },
              minHeight: { xs: 520, lg: 0 }
            })
          }}
        >
          <Box
            sx={{
              height: isPosRoute ? '100%' : 'auto',
              maxHeight: isPosRoute ? '100%' : 'auto',
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              minHeight: 0
            }}
          >
              {showCashierOpenPrompt ? (
                <MainCard border boxShadow sx={{ bgcolor: '#FFFFFF' }}>
                  <Stack spacing={2.25}>
                    <Box>
                      <Typography variant="h3">{activeSelectedTable?.name || 'Selected Table'}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {`${activeSelectedTable?.area || 'Dining'} - ${activeCurrentOrder?.guests || activeSelectedTable?.guestsCurrent || 1} guests`}
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <StatusChip status={activeSelectedTable?.status || 'Available'} billPrinted={activeSelectedTable?.billPrinted} />
                      <Typography variant="body2" color="text.secondary">
                        {activeSelectedTable?.area || 'Dining'} · {activeCurrentOrder?.guests || activeSelectedTable?.guestsCurrent || 1} guests
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <Chip
                        size="small"
                        label={`${activeOrderItems.length} items`}
                        sx={{ fontWeight: 700, bgcolor: 'rgba(255,107,53,0.1)', color: '#FF6B35' }}
                      />
                      <Chip
                        size="small"
                        label={isCurrentKotConfirmed ? 'KOT Confirmed' : 'KOT Pending'}
                        sx={{
                          fontWeight: 700,
                          bgcolor: isCurrentKotConfirmed ? 'rgba(22,163,74,0.1)' : 'rgba(217,119,6,0.1)',
                          color: isCurrentKotConfirmed ? '#16A34A' : '#D97706'
                        }}
                      />
                    </Stack>
                    <Box sx={{ p: 1.5, borderRadius: 3, bgcolor: '#F8FAFC', border: '1px solid rgba(148,163,184,0.14)' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                        Assigned Waiter
                      </Typography>
                      <Typography variant="subtitle1" fontWeight={700}>
                        {cashierPromptWaiter?.name || activeCurrentOrder?.waiterName || 'No waiter assigned'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {cashierPromptWaiter?.role || 'Waiter'}
                      </Typography>
                    </Box>
                    <Button
                      variant="contained"
                      color="warning"
                      onClick={() => setCashierOrderCardOpen(true)}
                      sx={{ alignSelf: 'flex-start', borderRadius: 2.5, fontWeight: 700 }}
                    >
                      Open POS
                    </Button>
                  </Stack>
                </MainCard>
              ) : isPosRoute && !addKotModalOpen ? (
                // The table view never shows this column, so don't mount a hidden OrderPanel there.
                <OrderPanel
                  selectedTable={activeSelectedTable}
                  canBillSettle={canBillSettle}
                  currentOrder={activeCurrentOrder}
                  currentTime={currentTime}
                  orderItems={activeOrderItems}
                  freeHints={freeHints}
                  onAddFree={handleActiveAddFree}
                  orderTotal={activeOrderTotal}
                  onQuantityChange={handleActiveQuantityChange}
                  onAddItemToOrder={handleKotOrderAddItem}
                  onQuantityChangeForOrder={handleKotOrderQuantityChange}
                  onTransferSingleItem={handleTransferSingleItemFromOrder}
                  onAssignGuests={assignGuests}
                  onSetEvent={setOrderEvent}
                  paxConfirmed={Boolean(activeSelectedTable?.id && paxConfirmedTableIds[activeSelectedTable.id]) || hasKotSentForActiveTable}
                  onPaxConfirmed={() => {
                    if (activeSelectedTable?.id) {
                      setPaxConfirmedTableIds((prev) => ({ ...prev, [activeSelectedTable.id]: true }));
                    }
                  }}
                  onBack={leaveWithKotCheck(async (options) => {
                    const wasDirectEditing = Boolean(directEditOrderId);
                    setDirectEditOrderId(null);

                    const isConfirmed = options?.isConfirmed === true;
                    // If the current order is still a draft (status 'ordering') and no KOT has
                    // been sent to the kitchen for it, delete it so the table reverts to Available.
                    // This covers both: (a) zero items added, and (b) items added but back pressed
                    // before Confirmation — in both cases the table must not stay Occupied.
                    const currentOrderId = activeCurrentOrder?.id || activeCurrentOrder?._id;
                    const isUnconfirmedDraft =
                      !isConfirmed &&
                      !wasDirectEditing &&
                      activeOrderType === 'dine-in' &&
                      Boolean(currentOrderId) &&
                      activeCurrentOrder?.status === 'ordering' &&
                      !confirmedOrderIdSet.has(currentOrderId);

                    if (isUnconfirmedDraft) {
                      await cancelOrderById(currentOrderId, activeDineInTableId);
                      setGuestDetailsByTable((prev) => {
                        const next = { ...prev };
                        delete next[activeDineInTableId];
                        return next;
                      });
                      if (isPosRoute || openedFromTableFlow) {
                        navigate(backRoute, { replace: true, state: {} });
                      } else {
                        setSelectedTableId(null);
                      }
                      return;
                    }

                    if (openedFromTableFlow && activeOrderType === 'dine-in') {
                      navigate('/table', { state: { selectedTableId: activeSelectedTable?.id } });
                      return;
                    }
                    if (isPosRoute && isWaiterRole) {
                      navigate('/table', { state: { selectedTableId: activeSelectedTable?.id } });
                      return;
                    }
                    if (isPosRoute && activeOrderType !== 'dine-in') {
                      // Block back if order is confirmed (KOT sent) but payment not yet completed.
                      // User must process payment before leaving the order panel.
                      //
                      // `isConfirmed` (2026-09-16 fix, agent.md) — OrderPanel.jsx's "Okay, Send
                      // KOT" button calls onConfirmItems + onPrintKot (async, un-awaited) and THEN
                      // onBack({ isConfirmed: true }) in the same synchronous tick, all before
                      // isCurrentKotConfirmed's own state update has landed — so the stale,
                      // pre-confirm `isCurrentKotConfirmed` read here was still false on this very
                      // first Send KOT, this guard didn't block, and `navigate(backRoute)` fired
                      // immediately — unmounting the whole POS route (and the KOT print dialog
                      // handlePrintKot was about to open) before the user ever got a chance to
                      // click Print. Room-service/bar/take-away/delivery all share this onBack, so
                      // all four were silently skipping the physical KOT print on first send.
                      // `isConfirmed` is the fresh, non-stale signal from THIS SAME click.
                      if ((isCurrentKotConfirmed || isConfirmed) && activeOrderItems.length > 0) return;
                      navigate(backRoute);
                      return;
                    }
                    if (isCashierTableView) {
                      // Same isConfirmed guard as the other branches here (2026-09-16, agent.md) —
                      // don't clear the table out from under a KOT print dialog that just opened.
                      if (!isConfirmed) {
                        setSelectedTableId(null);
                      }
                      return;
                    }
                    if (!isPosRoute && location.state?.selectedTableId) {
                      navigate('/table', { replace: true, state: {} });
                    }
                    // Same isConfirmed guard as closeAddKotModal above (2026-09-16, agent.md) — this
                    // fallthrough used to clear selectedTableId unconditionally too, which for a
                    // plain dine-in "Okay, Send KOT" click landed in the SAME React batch as
                    // handlePrintKot's setBillOpen(true) (onPrintKot below), nulling out the table
                    // BillReceiptDialog was about to read on its first render. onAfterPrint already
                    // clears selectedTableId once printing actually finishes, so skip it here.
                    if (!isConfirmed) {
                      setSelectedTableId(null);
                    }
                  }, true)}
                  onClearItems={async () => {
                    setConfirmedOrders((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setKotEnabledKeys((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setPrintedKotKeys((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setPrintedKotSnapshots((prev) => ({ ...prev, [activeKitchenKey]: [] }));
                    if (activeOrderType === 'dine-in') clearOrderItems();
                    else {
                      // Cancel the DB order for room service if KOT was already persisted, so the
                      // old KOT orderNo is voided and a fresh checkout creates a new consistent orderNo.
                      if (activeOrderType === 'room-service' && roomServiceOrderId) {
                        try { await dispatch(cancelRestaurantOrder({ id: roomServiceOrderId, remark: 'Room service items cleared' })).unwrap(); } catch (_) {}
                      }
                      discardDraftTickets(activeOrderType);
                      handleStandaloneReset(activeOrderType);
                    }
                  }}
                  onMergeTable={(...args) => {
                    // Lock Merge once the Final Bill is printed (agent.md 2026-09-10) — same
                    // "already handed to the guest" reasoning as the Split lock just below.
                    if (activeSelectedTable?.billPrinted) {
                      dispatch(openSnackbar({ open: true, message: 'Bill already printed — Merge is locked for this table. Settle or clear the bill first.', severity: 'warning' }));
                      return;
                    }
                    return mergeSelectedTableWith(...args);
                  }}
                  onTransferKot={transferSelectedTableTo}
                  onCancelItem={handleCancelOrderItem}
                  onTransferItem={handleTransferOrderItem}
                  onPrintKot={withKotSaved(handlePrintKot)}
                  onBeforeSendKot={(proceed) => requestKotSave('send', proceed, () => {})}
                  onConfirmItems={handleConfirmItems}
                  isKOTEnabled={activeOrderItems.length > 0 && isCurrentKotConfirmed}
                  canTransferKot={hasPrintedKotForActiveOrder}
                  onAddItem={handleActiveAddItem}
                  onOpenItemClick={() => setOpenItemDialogOpen(true)}
                  onOpenSplit={() => runAfterBillPricing('open', dineInBillTableId(), withKotSaved(() => {
                    // Lock Split once the Final Bill is printed (agent.md 2026-09-10) — the
                    // printed bill has already been handed to the guest, so its item/payment
                    // split must not silently change underneath it.
                    if (activeSelectedTable?.billPrinted) {
                      dispatch(openSnackbar({ open: true, message: 'Bill already printed — Split is locked for this table. Settle or clear the bill first.', severity: 'warning' }));
                      return;
                    }
                    updateSplitConfigState({
                      open: true,
                      mode: 'people',
                      billCount: 1,
                      splitBills: [],
                      itemAssignments: {}
                    });
                  }))}
                  onOpenBill={withKotSaved(handlePrintBill)}
                  onGenerateBill={withKotSaved(() => {
                    frozenMergedTableNamesRef.current = activeMergedTableNames;
                    frozenMergedPaxRef.current = liveMergedPax;
                    runAfterBillPricing('open', dineInBillTableId(), () => setPaymentOpen(true));
                  })}
                  onUpdateNotes={handleActiveNotesUpdate}
                  initialGuestDetails={guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id] || null}
                  onGuestDetailsChange={(details) => {
                    const key = activeDineInTableId || activeSelectedTable?.id;
                    if (key) setGuestDetailsByTable((prev) => ({ ...prev, [key]: details }));
                  }}
                  onOpenPos={() => navigate('/pos', { state: { selectedTableId: activeDineInTableId } })}
                  openPosLabel="Open POS"
                  openPosTooltip="Open the POS workspace"
                  showOpenPosAction={!isCashierTableView}
                  showTransferAction={activeOrderType === 'dine-in' && !isWaiterRole && Boolean(activeDineInTableId)}
                  showBackAction={!isPosRoute || isWaiterRole || activeOrderType !== 'dine-in' || openedFromTableFlow}
                  isWaiterRole={isWaiterRole}
                  splitPreview={activeSplitPreview}
                  tables={tables}
                  activeMenuCategory={panelMenuCategory}
                  kitchenStatus={tableStatuses[activeKitchenKey] || 'pending'}
                  onUpdateWaiter={handleActiveWaiterUpdate}
                  showPaymentSection={showPaymentSection && (
                    activeOrderType === 'room-service'
                      ? true
                      : activeOrderType !== 'dine-in'
                        ? activeOrderItems.length > 0
                        : Boolean(confirmedTableOrders[activeDineInTableId]?.length)
                  )}
                  cashierTableView={isCashierTableView && activeOrderType === 'dine-in' && Boolean(confirmedTableOrders[activeDineInTableId]?.length)}
                  onStatusChange={(newStatus, orderType) =>
                    handleTableStatusChange(activeKitchenKey, newStatus, activeOrderItems, orderType, activeCurrentOrder)
                  }
                  orderType={activeOrderType}
                  onOrderTypeChange={handleOrderTypeChange}
                  hideOrderTypeSelector={lockOrderType && isPosRoute}
                  showBillingSummary={showBillingSummary}
                  posDineInTables={posDineInTables}
                  onSelectPosTable={handlePosTableSelect}
                  hideTableSection={isPosRoute}
                  // Waiter picker for standalone orders (Room Service / Take Away / Delivery / Bar)
                  // on the POS route (Sinclairs point 38) — dine-in picks its waiter when the table is
                  // opened (Guest Details), but a standalone order has no table to open, so there was
                  // nowhere to choose one. Selection writes to standaloneOrders[type].waiter via
                  // handleActiveWaiterUpdate, which handleCreate/print already sends as waiter/waiterName.
                  showWaiterSection={(!isPosRoute && isCashierTableView && activeOrderType === 'dine-in') || (isPosRoute && activeOrderType !== 'dine-in')}
                  waiterView={!isPosRoute && isWaiterRole}
                  waiters={waiters}
                  waiterDisplayFallback={activeAssignedWaiter}
                  lockWaiterSelection={openedFromTableFlow && activeOrderType === 'dine-in' && !isWaiterRole}
                  menuItemsCatalog={menuItemsCatalog}
                  quickAddItems={displayMenuItems}
                  mergeableTables={mergeableTables}
                  transferableTables={transferableTables}
                  openedFromTableFlow={openedFromTableFlow}
                  requestedAction={requestedOrderPanelAction}
                  onRequestedActionHandled={handleOrderPanelActionHandled}
                  existingOrders={activeDineInTableId ? confirmedTableOrders[activeDineInTableId] || [] : []}
                  cancelledOrders={activeDineInTableId ? cancelledKotsHistory[activeDineInTableId] || [] : []}
                  onCopyKot={handleActiveCopyKot}
                  onPostToRoom={Array.isArray(modules) && modules.includes('hotel') ? handleTablePostToRoom : null}
                  postedRoom={postedRoom}
                  onClearRoomTag={() => setPostedRoom(null)}
                  roomServicePax={activeStandaloneOrder?.guests || 1}
                  onRoomServicePaxChange={handleRoomServiceGuestsChange}
                  roomServiceBillMode={activeStandaloneOrder?.roomServiceBillMode || 'dine'}
                  ncTag={ncTag}
                  onTagNc={!isWaiterRole ? handleTagNc : null}
                  onClearNcTag={handleClearNcTag}
                  onToggleStaffDiscount={handleToggleStaffDiscount}
                  staffDiscountApplied={staffDiscountApplied}
                />
              ) : null}
          </Box>
        </Grid>
      </Grid>
      </Box>

      <FreezeWhenClosed open={Boolean(createOrderTarget)}>
        <CreateOrderDialog
          open={Boolean(createOrderTarget)}
          createOrderTarget={createOrderTarget}
          createOrderTargetName={tables.find((t) => t.id === createOrderTarget)?.name || tables.find((t) => t.id === createOrderTarget)?.code || ''}
          isEditingExisting={Boolean(tableOrders[createOrderTarget]?.length)}
          guestInputValue={guestInputValue}
          waiters={waiters}
          createOrderWaiter={createOrderWaiter}
          isCreateOrderValid={isCreateOrderValid}
          onClose={() => {
            setGuestDetailsByTable((prev) => {
              const next = { ...prev };
              delete next[createOrderTarget];
              return next;
            });
            setCreateOrderTarget(null);
          }}
          onGuestDetailsChange={(details) => {
            if (createOrderTarget) {
              setGuestDetailsByTable((prev) => ({ ...prev, [createOrderTarget]: details }));
            }
          }}
          onGuestInputChange={handleGuestInputChange}
          onWaiterChange={setCreateOrderWaiter}
          onConfirm={() => {
            if (isCreateOrderValid) {
              // Clear stale KOT snapshot only when this is genuinely a NEW order — reusing this
              // dialog to edit Guest Details/Pax on an already-Occupied table (isEditingExisting)
              // must never wipe that table's already-confirmed/printed KOT tracking state.
              const isNewOrder = !tableOrders[createOrderTarget]?.length;
              if (createOrderTarget && isNewOrder) {
                setPrintedKotSnapshots((prev) => { const next = { ...prev }; delete next[createOrderTarget]; return next; });
                setPrintedKotKeys((prev) => { const next = { ...prev }; delete next[createOrderTarget]; return next; });
                setConfirmedOrders((prev) => { const next = { ...prev }; delete next[createOrderTarget]; return next; });
              }
              createOrder();
              setGuestInputValue('2');
              if (createOrderTarget) {
                setPaxConfirmedTableIds((prev) => ({ ...prev, [createOrderTarget]: true }));
              }
            }
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={createTableOpen}>
        <CreateTableDialog
          open={createTableOpen}
          createTableForm={createTableForm}
          createTableConflict={createTableConflict}
          newQuickAreaValue={newQuickArea}
          quickDiningAreas={quickDiningAreas}
          quickBarAreas={quickBarAreas}
          suggestedTableIdentity={suggestedTableIdentity}
          isCreateTableValid={isCreateTableValid}
          isCashierTableView={isCashierTableView}
          onClose={() => setCreateTableOpen(false)}
          onFieldChange={handleCreateTableFieldChange}
          onAreaSelect={handleCreateTableAreaSelect}
          onAddQuickArea={handleAddQuickArea}
          onRequestDeleteArea={handleRequestDeleteArea}
          onCreateTable={handleCreateTable}
          onNewQuickAreaChange={(val) => setNewQuickArea(val)}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={Boolean(deleteTableTarget)}>
        <DeleteTableDialog
          target={deleteTableTarget}
          onClose={() => setDeleteTableTarget(null)}
          onConfirm={handleConfirmDeleteTable}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={Boolean(editTableTarget)}>
        <EditTableDialog
          open={Boolean(editTableTarget)}
          form={editTableForm}
          conflict={editTableConflict}
          isValid={Boolean(isEditTableValid)}
          onClose={() => setEditTableTarget(null)}
          onFieldChange={handleEditTableFieldChange}
          onSave={handleConfirmEditTable}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={Boolean(deleteAreaTarget)}>
        <DeleteAreaDialog
          target={deleteAreaTarget}
          onClose={() => setDeleteAreaTarget(null)}
          onConfirm={handleConfirmDeleteArea}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={Boolean(reservationTarget)}>
        <ReservationDrawer
          open={Boolean(reservationTarget)}
          isCashierTableView={isCashierTableView}
          reservationTable={reservationTable}
          reservationForm={reservationForm}
          downMD={downMD}
          onClose={() => setReservationTarget(null)}
          onUpdateField={updateReservationField}
          onSeatNow={(reservationId, guestCount) => { seatReservedTable(reservationId, guestCount); setReservationTarget(null); }}
          onSaveReservation={() => { if (reservationTarget) createReservation(reservationTarget); }}
          onCancelReservation={(reservationId) => { if (reservationTarget) cancelReservation(reservationTarget, reservationId); }}
          onCompleteReservation={(reservationId) => { if (reservationTarget) completeReservation(reservationTarget, reservationId); }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={splitConfig.open}>
        <SplitBillDialog
          open={splitConfig.open}
          tableName={activeSelectedTable?.name || activeSelectedTable?.code || ''}
          mode={splitConfig.mode}
          billCount={splitConfig.billCount}
          splitBills={splitConfig.bills}
          itemAssignments={splitConfig.itemAssignments}
          normalizedSplitBills={normalizedSplitBills}
          activePeopleSplitBills={activePeopleSplitBills}
          activeItemSplitBills={activeItemSplitBills}
          normalizedItemAssignments={normalizedItemAssignments}
          peopleSplitRemaining={peopleSplitRemaining}
          activeOrderTotal={activeSplitTotal}
          activeBillingItems={activeBillingItems}
          activeTaxLabel={activeTaxLabel}
          activeSplitGst={activeSplitGst}
          hasHotelModule={hasHotelModule}
          hotelBookings={splitHotelBookings}
          loadingHotelBookings={loadingSplitHotelBookings}
          onClose={closeSplitDialog}
          onModeChange={(mode) => {
            if (hasFixedSplitBill && mode !== splitConfig.mode) showSplitWarning('The split type cannot change after a bill is printed or paid.');
            else updateSplitConfigState({ mode });
          }}
          discountReasonMandatory={!!printConfig?.discountReasonMandatory}
          cardUpiDetailsMandatory={!!printConfig?.cardUpiDetailsMandatory}
          onBillCountChange={handleSplitBillCountChange}
          onBillCountBlur={handleSplitBillCountBlur}
          onUpdateSplitBill={(index, patch) => updateSplitBill(index, patch)}
          onUpdateItemAssignment={(key, billIndex) => updateSplitItemAssignment(key, billIndex)}
          onPrintAllSplitBills={() => (splitProblem ? showSplitWarning(splitProblem) : openPrintAllConfirm())}
          onReprintSplitBills={openReprintConfirm}
          onMarkSplitBillPaid={(index) => (splitProblem ? showSplitWarning(splitProblem) : handleMarkSplitBillPaid(index))}
          paidBillIndices={splitPaidBills}
          printedBillIndices={splitPrintedBills}
          onCompleteOrder={() => {
            // A bill's amount can change after it was marked paid, so the payment rows are checked again.
            const totals = splitConfig.mode === 'items' ? activeItemSplitBills : activePeopleSplitBills;
            const paymentProblem = totals
              .map((bill, index) => {
                if (printConfig?.cardUpiDetailsMandatory && bill.paymentMethod === 'card' && !bill.cardNo?.trim()) return `Bill ${index + 1}: Enter the Card No.`;
                if (printConfig?.cardUpiDetailsMandatory && bill.paymentMethod === 'upi' && !bill.upiTransactionId?.trim()) return `Bill ${index + 1}: Enter the UPI Transaction ID.`;
                if (bill.paymentMethod !== 'split') return '';
                const error = splitLegsError(bill.splitPayments, bill.grandTotalRounded, !!printConfig?.cardUpiDetailsMandatory);
                return error && `Bill ${index + 1}: ${error}`;
              })
              .find(Boolean);
            if (splitProblem || paymentProblem) showSplitWarning(splitProblem || paymentProblem);
            else handleCompleteSplitOrder();
          }}
          getSplitItemKey={getSplitItemKey}
          formatCurrency={formatCurrency}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={printAllConfirmOpen}>
        <PrintAllSplitBillsDialog
          open={printAllConfirmOpen}
          onClose={() => setPrintAllConfirmOpen(false)}
          pendingBills={printAllPendingBills}
          onConfirm={handleConfirmPrintAll}
          printing={printAllPrinting}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={reprintConfirmOpen}>
        <PrintAllSplitBillsDialog
          mode="reprint"
          open={reprintConfirmOpen}
          onClose={() => setReprintConfirmOpen(false)}
          pendingBills={reprintPendingBills}
          onConfirm={handleConfirmReprint}
          printing={reprintPrinting}
        />
      </FreezeWhenClosed>

      {/* ── Table Operations Menu Dialog ── */}
      <FreezeWhenClosed open={Boolean(tableActionMenuTarget)}>
        <TableOperationsMenuDialog
          // The table as it is now, so a bill printed on another device shows here at once.
          tableActionMenuTarget={tableActionMenuTarget ? tables.find((entry) => entry.id === tableActionMenuTarget.id) || tableActionMenuTarget : null}
          tableOrders={tableActionMenuTarget ? (confirmedTableOrders[tableActionMenuTarget.id] || tableOrders[tableActionMenuTarget.id] || []) : []}
          onClose={handleTableMenuClose}
          onAction={handleTableMenuAction}
          canEditKot={canEditKot}
          canBillSettle={canBillSettle}
          // Table Operations Lockdown (2026-09-13, agent.md) — once this table's Final Bill has
          // been printed, only Super Admin keeps the full menu; everyone else sees Make Bill only.
          isBillLocked={!!(tables.find((entry) => entry.id === tableActionMenuTarget?.id) || tableActionMenuTarget)?.billPrinted && !isSuperAdmin}
        />
      </FreezeWhenClosed>

      {/* ── Add KOT Modal Dialog (Matching Screenshot 2) ── */}
      <FreezeWhenClosed open={addKotModalOpen}>
        <Dialog
          open={addKotModalOpen}
          onClose={() => leaveWithKotCheck(closeAddKotModal, true)({ isConfirmed: false })}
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
            sx: {
              borderRadius: isMobile ? 0 : '24px',
              bgcolor: '#F8FAFC',
              p: { xs: 1.5, md: 2.5 },
              height: isMobile ? '100vh' : '90vh',
              maxHeight: isMobile ? '100vh' : '90vh',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(19, 30, 44, 0.18)',
              border: '1.5px solid #E2E8F0'
            }
          }}
        >
          {/* Modal Header */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: { xs: 'wrap', md: 'nowrap' },
              gap: 1.5
            }}
          >
            {/* Left: Back / Table Title / Dine-in badge / Zone / Subtitle */}
            <Stack direction="row" spacing={1.5} alignItems="center">
              <IconButton
                onClick={() => leaveWithKotCheck(closeAddKotModal, true)({ isConfirmed: false })}
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  bgcolor: '#F8FAFC',
                  border: '1.2px solid #E2E8F0',
                  color: '#131E2C',
                  '&:hover': { bgcolor: '#F1F5F9' }
                }}
              >
                <ArrowBackRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>

              <Box>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  <Typography variant="h3" sx={{ fontWeight: 900, color: '#131E2C', fontSize: { xs: '1.1rem', md: '1.3rem' } }}>
                    {activeSelectedTable?.name || 'Table Order'}
                  </Typography>

                  <Box
                    sx={{
                      px: 1.1,
                      py: 0.2,
                      borderRadius: '12px',
                      bgcolor: '#FFF3EE',
                      border: '1px solid #FFD5C8',
                      color: '#DE5A3D',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      textTransform: 'uppercase'
                    }}
                  >
                    🍽️ {getOrderTypeLabel(activeOrderType)}
                  </Box>

                  {activeSelectedTable?.area && (
                    <Box
                      sx={{
                        px: 1.1,
                        py: 0.2,
                        borderRadius: '12px',
                        bgcolor: '#E6F4EA',
                        border: '1px solid #A7F3D0',
                        color: '#059669',
                        fontSize: '0.7rem',
                        fontWeight: 800
                      }}
                    >
                      {activeSelectedTable.area}
                    </Box>
                  )}

                  {/* Sale Type inline picker (2026-11-23) — moved up next to the channel badge, out of
                      OrderPanel's own separate banner row, per user request. Writes currentOrder.
                      channelType, same field the dashboard's Sales by Channels groups by. */}
                  {saleTypeMasters.length > 0 && (
                    <FormControl size="small" sx={{ minWidth: 150 }}>
                      <Select
                        displayEmpty
                        value={activeCurrentOrder?.channelType || ''}
                        onChange={(e) => setOrderEvent(!!activeCurrentOrder?.isEvent, e.target.value)}
                        sx={{
                          bgcolor: 'rgba(99,102,241,0.1)',
                          borderRadius: '12px',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          color: '#6366F1',
                          '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(99,102,241,0.3)' },
                          '& .MuiSelect-select': { py: 0.4 }
                        }}
                      >
                        <MenuItem value=""><em>Sale Type</em></MenuItem>
                        {saleTypeMasters.map((t) => (
                          <MenuItem key={t._id || t.id || t.name} value={t.name}>{t.name}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                </Stack>
                <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600, display: 'block', mt: 0.2 }}>
                  {activeOrderType === 'take-away'
                    ? 'Take Away Order · Quick Counter Billing'
                    : activeOrderType === 'delivery'
                    ? 'Home Delivery Order · Doorstep Dispatch'
                    : 'Live Table Order · Active Waiter Assigned'}
                </Typography>
              </Box>
            </Stack>

            {happyHourBar}

            {/* Right: StatusChip + Action Icons + View Switcher + PAX Stepper + Close Button */}
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
              {/* Quick Action Icons & Status Chip (StatusChip First on Left, then Buttons) */}
              {activeOrderType === 'dine-in' && (
                <Stack direction="row" spacing={1} alignItems="center">
                  {/* Status Chip (1st position) */}
                  <StatusChip status={activeSelectedTable?.status || 'Occupied'} billPrinted={activeSelectedTable?.billPrinted} size="small" />

                  {/* Guest Details Icon */}
                  <Tooltip title={guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? 'Edit Details' : 'Guest Details'} arrow>
                    <IconButton
                      onClick={() => {
                        const currentKey = activeDineInTableId || activeSelectedTable?.id;
                        if (currentKey) {
                          const existingPax = activeCurrentOrder?.guests || activeSelectedTable?.guestsCurrent;
                          setGuestInputValue(existingPax ? String(existingPax) : '2');
                          setCreateOrderGuests(existingPax || 2);
                          setCreateOrderTarget(currentKey);
                        }
                      }}
                      size="small"
                      sx={{
                        position: 'relative',
                        width: 36,
                        height: 36,
                        borderRadius: 2.5,
                        border: '1.5px solid',
                        borderColor: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? '#6366f1' : 'rgba(148,163,184,0.35)',
                        color: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? '#6366f1' : 'text.secondary',
                        bgcolor: guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name ? 'rgba(99,102,241,0.06)' : 'transparent',
                        '&:hover': { borderColor: '#6366f1', bgcolor: 'rgba(99,102,241,0.08)', color: '#6366f1' }
                      }}
                    >
                      <PersonRoundedIcon sx={{ fontSize: 18 }} />
                      {guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id]?.name && (
                        <Box sx={{ position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: '50%', bgcolor: '#22c55e' }} />
                      )}
                    </IconButton>
                  </Tooltip>

                  {/* NC (Non-Chargeable) */}
                  {!!printConfig?.ncEnabled && !isWaiterRole && (
                    <Tooltip title={ncTag ? `NC Tagged ✓ — ${ncTag.reason || 'Non-Chargeable'}` : 'NC — Non-Chargeable'} arrow>
                      <IconButton
                        onClick={() => {
                          if (ncTag) {
                            handleClearNcTag();
                            return;
                          }
                          setNcReason('');
                          setNcDialogOpen(true);
                        }}
                        size="small"
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 2.5,
                          border: '1.5px solid',
                          ...(ncTag
                            ? { bgcolor: '#f59e0b', color: '#fff', borderColor: '#f59e0b', '&:hover': { bgcolor: '#d97706', borderColor: '#d97706' } }
                            : { borderColor: '#f59e0b', color: '#d97706', '&:hover': { bgcolor: 'rgba(245,158,11,0.08)', borderColor: '#f59e0b' } }
                          )
                        }}
                      >
                        <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: -0.5 }}>NC</Typography>
                      </IconButton>
                    </Tooltip>
                  )}

                  {/* Hotel Post to Room */}
                  {hasHotelModule && (
                    <Tooltip title={postedRoom && postedRoom.chargeToRoom !== false ? 'Change Room' : 'Post to Room'} arrow>
                      <IconButton
                        onClick={() => setRequestedOrderPanelAction('post-to-room')}
                        size="small"
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 2.5,
                          border: '1.5px solid',
                          ...(postedRoom && postedRoom.chargeToRoom !== false
                            ? { bgcolor: '#1565c0', color: '#fff', borderColor: '#1565c0', '&:hover': { bgcolor: '#0d47a1', borderColor: '#0d47a1' } }
                            : { borderColor: '#1565c0', color: '#1565c0', '&:hover': { bgcolor: 'rgba(21,101,192,0.06)', borderColor: '#1565c0' } }
                          )
                        }}
                      >
                        <HotelRoundedIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  )}

                  {/* In-House Guest */}
                  {hasHotelModule && (
                    <Tooltip title={postedRoom && postedRoom.chargeToRoom === false ? 'In-House Guest ✓' : 'In-House Guest'} arrow>
                      <IconButton
                        onClick={() => setRequestedOrderPanelAction('in-house-guest')}
                        size="small"
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 2.5,
                          border: '1.5px solid',
                          ...(postedRoom && postedRoom.chargeToRoom === false
                            ? { bgcolor: '#0d9488', color: '#fff', borderColor: '#0d9488', '&:hover': { bgcolor: '#0f766e', borderColor: '#0f766e' } }
                            : { borderColor: '#0d9488', color: '#0d9488', '&:hover': { bgcolor: 'rgba(13,148,136,0.06)', borderColor: '#0d9488' } }
                          )
                        }}
                      >
                        <BadgeRoundedIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  )}

                  {/* Staff Discount */}
                  {!!printConfig?.staffDiscountEnabled && (
                    <Tooltip title={staffDiscountApplied ? 'Staff Discount ✓' : 'Staff Discount'} arrow>
                      <IconButton
                        onClick={handleToggleStaffDiscount}
                        size="small"
                        sx={{
                          width: 36,
                          height: 36,
                          borderRadius: 2.5,
                          border: '1.5px solid',
                          ...(staffDiscountApplied
                            ? { bgcolor: '#6366f1', color: '#fff', borderColor: '#6366f1', '&:hover': { bgcolor: '#4f46e5', borderColor: '#4f46e5' } }
                            : { borderColor: '#6366f1', color: '#6366f1', '&:hover': { bgcolor: 'rgba(99,102,241,0.06)', borderColor: '#6366f1' } }
                          )
                        }}
                      >
                        <DiscountRoundedIcon sx={{ fontSize: 18 }} />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
              )}

              {/* View Switcher Toggle (Cards vs Visual Photo) */}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  p: 0.4,
                  borderRadius: '24px',
                  bgcolor: '#F8FAFC',
                  border: '1px solid #E2E8F0'
                }}
              >
                <Button
                  size="small"
                  variant={menuViewMode === 'cards' ? 'contained' : 'text'}
                  onClick={() => setMenuViewMode('cards')}
                  startIcon={<GridViewRoundedIcon sx={{ fontSize: 16 }} />}
                  sx={{
                    borderRadius: '20px',
                    px: 1.5,
                    py: 0.4,
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    textTransform: 'none',
                    bgcolor: menuViewMode === 'cards' ? '#DE5A3D' : 'transparent',
                    color: menuViewMode === 'cards' ? '#FFFFFF' : '#64748B',
                    minWidth: 'auto',
                    boxShadow: menuViewMode === 'cards' ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
                    '&:hover': { bgcolor: menuViewMode === 'cards' ? '#C8482D' : 'rgba(0,0,0,0.04)' }
                  }}
                >
                  Cards
                </Button>
                <Button
                  size="small"
                  variant={menuViewMode === 'visual' ? 'contained' : 'text'}
                  onClick={() => setMenuViewMode('visual')}
                  startIcon={<PhotoSizeSelectActualRoundedIcon sx={{ fontSize: 16 }} />}
                  sx={{
                    borderRadius: '20px',
                    px: 1.5,
                    py: 0.4,
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    textTransform: 'none',
                    bgcolor: menuViewMode === 'visual' ? '#DE5A3D' : 'transparent',
                    color: menuViewMode === 'visual' ? '#FFFFFF' : '#64748B',
                    minWidth: 'auto',
                    boxShadow: menuViewMode === 'visual' ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
                    '&:hover': { bgcolor: menuViewMode === 'visual' ? '#C8482D' : 'rgba(0,0,0,0.04)' }
                  }}
                >
                  Visual Photo
                </Button>
              </Box>

              {/* Circular Close Button */}
              <IconButton
                onClick={() => leaveWithKotCheck(closeAddKotModal, true)({ isConfirmed: false })}
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  bgcolor: '#F8FAFC',
                  border: '1.2px solid #E2E8F0',
                  color: '#64748B',
                  '&:hover': { bgcolor: '#F1F5F9', color: '#131E2C' }
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Stack>
          </Box>

          {/* Modal Body: Left Menu List + Right Order Panel */}
          {/* Below lg the order panel sits under the menu and the body scrolls to reach it. */}
          <Box sx={{ flexGrow: 1, minHeight: 0, height: '100%', overflow: { xs: 'auto', lg: 'hidden' } }}>
            <Grid container spacing={2.5} sx={{ height: { lg: '100%' } }}>
              {/* Left Menu Catalog */}
              <Grid size={{ xs: 12, lg: 8, xl: 8.2 }} sx={{ height: { xs: '60vh', lg: '100%' }, minHeight: { xs: 380, lg: 0 } }}>
                <Box
                  sx={{
                    height: '100%',
                    bgcolor: '#FFFFFF',
                    borderRadius: '20px',
                    border: '1px solid rgba(148,163,184,0.18)',
                    boxShadow: '0 4px 18px rgba(15,23,42,0.03)',
                    p: { xs: 2, md: 2.5 },
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden'
                  }}
                >
                  <MenuList
                    barSubCategories={!!printConfig?.barSubCategoryEnabled}
                    happyHourLabels={happyHourScreen.labels}
                    categories={displayMenuCategories}
                    activeCategory={activeCategory}
                    onCategoryChange={setActiveCategory}
                    menuSearch={menuSearch}
                    onSearchChange={setMenuSearch}
                    categorySearch={categorySearch}
                    onCategorySearchChange={setCategorySearch}
                    items={displayMenuItems}
                    onAddItem={handleActiveAddItem}
                    onQuantityChange={handleActiveQuantityChange}
                    orderItems={activeOrderItems}
                    onOpenItemClick={() => setOpenItemDialogOpen(true)}
                    disabled={!selectedTable}
                    viewMode={menuViewMode}
                  />
                </Box>
              </Grid>

              {/* Right Order Panel */}
              <Grid size={{ xs: 12, lg: 4, xl: 3.8 }} sx={{ height: { xs: '75vh', lg: '100%' }, minHeight: { xs: 480, lg: 0 } }}>
                <OrderPanel
                  hideTableSection={true}
                  selectedTable={activeSelectedTable}
                  canBillSettle={canBillSettle}
                  currentOrder={activeCurrentOrder}
                  currentTime={currentTime}
                  orderItems={activeOrderItems}
                  freeHints={freeHints}
                  onAddFree={handleActiveAddFree}
                  orderTotal={activeOrderTotal}
                  onQuantityChange={handleActiveQuantityChange}
                  onAddItemToOrder={handleKotOrderAddItem}
                  onQuantityChangeForOrder={handleKotOrderQuantityChange}
                  onTransferSingleItem={handleTransferSingleItemFromOrder}
                  onAssignGuests={assignGuests}
                  onSetEvent={setOrderEvent}
                  paxConfirmed={Boolean(activeSelectedTable?.id && paxConfirmedTableIds[activeSelectedTable.id]) || hasKotSentForActiveTable}
                  onPaxConfirmed={() => {
                    if (activeSelectedTable?.id) {
                      setPaxConfirmedTableIds((prev) => ({ ...prev, [activeSelectedTable.id]: true }));
                    }
                  }}
                  onClearItems={() => {
                    setConfirmedOrders((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setKotEnabledKeys((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setPrintedKotKeys((prev) => ({ ...prev, [activeKitchenKey]: false }));
                    setPrintedKotSnapshots((prev) => ({ ...prev, [activeKitchenKey]: [] }));
                    if (activeOrderType === 'dine-in') clearOrderItems();
                    else {
                      discardDraftTickets(activeOrderType);
                      handleStandaloneReset(activeOrderType);
                    }
                  }}
                  onOpenPos={() => navigate('/pos', { state: { selectedTableId: activeDineInTableId } })}
                  onBack={(opts) => leaveWithKotCheck(closeAddKotModal, true)(opts)}
                  onCancelItem={handleCancelOrderItem}
                  onCancelSingleItem={handleCancelSingleItemFromOrder}
                  onTransferItem={handleTransferOrderItem}
                  onMergeTable={mergeSelectedTableWith}
                  onTransferKot={transferSelectedTableTo}
                  onPrintKot={withKotSaved(handlePrintKot)}
                    onBeforeSendKot={(proceed) => requestKotSave('send', proceed, () => {})}
                  onConfirmItems={async (...args) => {
                    await handleConfirmItems(...args);
                  }}
                  isKOTEnabled={activeOrderItems.length > 0 && isCurrentKotConfirmed}
                  canTransferKot={hasPrintedKotForActiveOrder}
                  onAddItem={handleActiveAddItem}
                  onOpenItemClick={() => setOpenItemDialogOpen(true)}
                  onOpenSplit={() => runAfterBillPricing('open', dineInBillTableId(), withKotSaved(() =>
                    updateSplitConfigState({
                      open: true,
                      mode: 'people',
                      billCount: 1,
                      splitBills: [],
                      itemAssignments: {}
                    })
                  ))}
                  onOpenBill={withKotSaved(handlePrintBill)}
                  onGenerateBill={withKotSaved(() => {
                    frozenMergedTableNamesRef.current = activeMergedTableNames;
                    frozenMergedPaxRef.current = liveMergedPax;
                    runAfterBillPricing('open', dineInBillTableId(), () => setPaymentOpen(true));
                  })}
                  onUpdateNotes={handleActiveNotesUpdate}
                  initialGuestDetails={guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id] || null}
                  onGuestDetailsChange={(details) => {
                    const key = activeDineInTableId || activeSelectedTable?.id;
                    if (key) setGuestDetailsByTable((prev) => ({ ...prev, [key]: details }));
                  }}
                  showOpenPosAction={false}
                  showTransferAction={activeOrderType === 'dine-in' && !isWaiterRole && Boolean(activeDineInTableId)}
                  showBackAction={false}
                  isWaiterRole={isWaiterRole}
                  splitPreview={activeSplitPreview}
                  tables={tables}
                  activeMenuCategory={panelMenuCategory}
                  kitchenStatus={tableStatuses[activeKitchenKey] || 'pending'}
                  onUpdateWaiter={handleActiveWaiterUpdate}
                  showPaymentSection={showPaymentSection && Boolean(confirmedTableOrders[activeDineInTableId]?.length)}
                  cashierTableView={false}
                  onStatusChange={(newStatus, orderType) =>
                    handleTableStatusChange(activeKitchenKey, newStatus, activeOrderItems, orderType, activeCurrentOrder)
                  }
                  orderType={activeOrderType}
                  onOrderTypeChange={handleOrderTypeChange}
                  hideOrderTypeSelector={true}
                  showBillingSummary={showBillingSummary}
                  posDineInTables={posDineInTables}
                  onSelectPosTable={handlePosTableSelect}
                  showWaiterSection={false}
                  waiterView={false}
                  waiters={waiters}
                  waiterDisplayFallback={activeAssignedWaiter}
                  lockWaiterSelection={false}
                  menuItemsCatalog={menuItemsCatalog}
                  quickAddItems={displayMenuItems}
                  mergeableTables={mergeableTables}
                  transferableTables={transferableTables}
                  openedFromTableFlow={true}
                  requestedAction={requestedOrderPanelAction}
                  onRequestedActionHandled={handleOrderPanelActionHandled}
                  existingOrders={activeDineInTableId ? confirmedTableOrders[activeDineInTableId] || [] : []}
                  cancelledOrders={activeDineInTableId ? cancelledKotsHistory[activeDineInTableId] || [] : []}
                  onCopyKot={handleActiveCopyKot}
                  onPostToRoom={Array.isArray(modules) && modules.includes('hotel') ? handleTablePostToRoom : null}
                  postedRoom={postedRoom}
                  onClearRoomTag={() => setPostedRoom(null)}
                  roomServicePax={1}
                  ncTag={ncTag}
                  onTagNc={!isWaiterRole ? handleTagNc : null}
                  onClearNcTag={handleClearNcTag}
                  onToggleStaffDiscount={handleToggleStaffDiscount}
                  staffDiscountApplied={staffDiscountApplied}
                />
              </Grid>
            </Grid>
          </Box>
        </Dialog>
      </FreezeWhenClosed>



      <FreezeWhenClosed open={Boolean(kotSaveRequest?.mode)}>
        <KotRemarkDialog mode={kotSaveRequest?.mode || null} onSave={confirmKotSave} onDiscard={rejectKotSave} onClose={closeKotSaveRequest} />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={editKotDialogOpen}>
        <EditKotDialog
          open={editKotDialogOpen}
          tableId={editKotTableId}
          tables={tables}
          tableOrders={confirmedTableOrders}
          menuItemsCatalog={menuItemsCatalog}
          onClose={() => {
            setEditKotDialogOpen(false);
            setEditKotTableId(null);
          }}
          onSelectOrder={(orderId) => {
            setSelectedOrderId(orderId);
            setDirectEditOrderId(orderId);
            setSelectedTableId(editKotTableId);
            setEditKotDialogOpen(false);
            setAddKotModalOpen(true);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={transferKotOpen}>
        <TransferKotDialog
          open={transferKotOpen}
          onClose={() => {
            setTransferKotOpen(false);
            setTransferKotTableId(null);
          }}
          selectedTable={tables.find((t) => (t.id || t._id) === transferKotTableId) || null}
          existingOrders={confirmedTableOrders[transferKotTableId] || []}
          transferableTables={sameKindTransferTargets(
            tables.find((t) => (t.id || t._id) === transferKotTableId),
            tables.filter((t) => (t.id || t._id) !== transferKotTableId)
          )}
          menuItemsCatalog={menuItemsCatalog}
          onAddItemToOrder={handleKotOrderAddItem}
          onQuantityChangeForOrder={handleKotOrderQuantityChange}
          // Wiring bug fix (2026-09-23) — this was bound to handleCancelSingleItemFromOrder, whose
          // real signature is (orderId, itemId, reason, options). TransferKotDialog.jsx calls this
          // prop as onTransferSingleItem(orderId, itemId, targetTableId) — the target table's raw
          // ObjectId was silently landing in the `reason` param, so every "transfer" actually
          // cancelled the item (with the destination table's ID printed as the cancellation
          // reason) and never created anything on the destination table.
          onTransferSingleItem={handleTransferSingleItemFromOrder}
          onTransfer={async (targetId, oid) => {
            await transferSelectedTableTo(targetId, oid || null, transferKotTableId);
            setTransferKotOpen(false);
            setTransferKotTableId(null);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={transferTableOpen}>
        <TransferTableDialog
          open={transferTableOpen}
          onClose={() => {
            setTransferTableOpen(false);
            setTransferTableId(null);
          }}
          selectedTable={tables.find((t) => (t.id || t._id) === transferTableId) || null}
          transferableTables={sameKindTransferTargets(
            tables.find((t) => (t.id || t._id) === transferTableId),
            tables.filter((t) => (t.id || t._id) !== transferTableId)
          )}
          onTransfer={async (targetId) => {
            await transferSelectedTableTo(targetId, null, transferTableId);
            setTransferTableOpen(false);
            setTransferTableId(null);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={mergeTableOpen}>
        <MergeTableDialog
          open={mergeTableOpen}
          onClose={() => {
            setMergeTableOpen(false);
            setMergeTableId(null);
          }}
          selectedTable={tables.find((t) => (t.id || t._id) === mergeTableId) || null}
          mergeableTables={tables.filter(
            (t) => (t.id || t._id) !== mergeTableId && !t.splitBillSession && !t.billPrinted && (t.status === 'Occupied' || Boolean(tableOrders[t.id || t._id]?.length))
          )}
          onMerge={async (targetId) => {
            await mergeSelectedTableWith(targetId, mergeTableId);
            setMergeTableOpen(false);
            setMergeTableId(null);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={printKotOpen}>
        <PrintKotDialog
          open={printKotOpen}
          tableId={printKotTableId}
          tableOrders={confirmedTableOrders}
          menuItemsCatalog={menuItemsCatalog}
          printStationsCatalog={printStationsCatalog}
          tables={tables}
          onClose={() => { setPrintKotOpen(false); setPrintKotTableId(null); }}
          onPrintSingle={(order) => {
            // Same placeholder guard family as handlePrintKot/handlePrintBill (2026-09-16, agent.md)
            // — PrintKotDialog.jsx's getOrderTable() can legitimately come back without a table
            // (order-number regex didn't match any known table code/name AND its own currentTable
            // lookup missed), and without this check the dialog below would silently fall back to
            // activeSelectedTable (via `table={splitReceiptPayload?.table || activeSelectedTable}`),
            // which is semantically wrong here — that fallback means "no table chosen in the main
            // panel," not "this specific reprint's table."
            if (!order.tableObj?.id) {
              dispatch(
                openSnackbar({
                  open: true,
                  message: 'Could not resolve this order\'s table — try again from the floor view.',
                  variant: 'alert',
                  alert: { color: 'warning' },
                  severity: 'warning',
                  close: true
                })
              );
              return;
            }
            setSplitReceiptPayload({ orderItems: order.formattedItems, table: order.tableObj, orderNo: order.orderNo, orderIds: order.orderIds, ticketIds: order.ticketIds });
            setBillReceiptType('latest-kot');
            setBillOpen(true);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={cancelKotOpen}>
        <CancelKotDialog
          open={cancelKotOpen}
          tableId={cancelKotTableId}
          tableOrders={confirmedTableOrders}
          menuItemsCatalog={menuItemsCatalog}
          tables={tables}
          onAddItemToOrder={handleKotOrderAddItem}
          onQuantityChangeForOrder={handleKotOrderQuantityChange}
          onCancelSingleItem={handleCancelSingleItemFromOrder}
          onClose={() => { setCancelKotOpen(false); setCancelKotTableId(null); }}
          onConfirmCancel={async (orderId, tid, remark) => {
            if (orderId && tid) {
              const cancelledOrder = (tableOrders[tid] || []).find((o) => (o.id || o._id) === orderId);
              if (cancelledOrder && (cancelledOrder.items || []).length > 0) {
                setCancelledKotsHistory((prev) => ({
                  ...prev,
                  [tid]: [...(prev[tid] || []), { ...cancelledOrder, _cancelledAt: Date.now() }]
                }));
              }
              await cancelKotWithRemark(orderId, tid, remark);
              // Whole-KOT cancel notice (agent.md, 2026-10-30) — gated by the same tenant-level
              // printConfig.cancelKotPrintEnabled master switch as the single-item cancel path
              // above (handleCancelOrderItem). Previously this never printed anything at all.
              // One notice per still-active item, reusing the same slip builder as item-level
              // cancel instead of a new KOT-level template.
              if ((printConfig?.cancelKotPrintEnabled ?? true) && cancelledOrder) {
                const cancelledTable = tables.find((t) => String(t.id || t._id) === String(tid));
                const now = new Date();
                deriveOrderItemsView(cancelledOrder, menuItemsCatalog, printStationsCatalog)
                  .filter((it) => it.status !== 'cancelled')
                  .forEach((it) => {
                    printCancelledItemNotice({
                      kotStation: it.kotStation,
                      tableName: cancelledTable?.name || '',
                      orderNoLabel: cancelledOrder?.orderNo || '',
                      itemName: it?.name || '',
                      quantity: it?.quantity || 1,
                      reason: remark,
                      cancelledBy: user?.name || '',
                      dateStr: now.toLocaleDateString('en-IN'),
                      timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
                      restaurant: withAbsoluteLogo(printConfig) || undefined,
                    });
                  });
              }
            } else {
              setRequestedOrderPanelAction('');
              clearOrderItems();
            }
            setCancelKotTableId(null);
            setCancelKotOpen(false);
          }}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={billOpen}>
        <BillReceiptDialog
          ticketSource={kotTicketSource()}
          open={billOpen}
          onBillSendPreferenceChange={(pref) => { billSendPrefRef.current = pref; }}
          onClose={() => {
            setBillOpen(false);
            setFrozenKotPrintItems(null);
            setKotPrintPaxOverride(null);
            // Do NOT navigate away on Cancel/X — user stays on order panel so they
            // can still choose to print the KOT or continue with the order.
            setMakeBillPrintMode(false);
            setSplitReceiptPayload(null);
            setPendingKotRedirectTableId(null);
            setBillReceiptType('kot');
          }}
          onAfterPrint={() => {
            setBillOpen(false);
            setFrozenKotPrintItems(null);
            setKotPrintPaxOverride(null);
            if (makeBillPrintMode) {
              setSplitReceiptPayload(null);
              setBillReceiptType('kot');
              setMakeBillPrintMode(false);
              frozenMergedTableNamesRef.current = activeMergedTableNames;
              frozenMergedPaxRef.current = liveMergedPax;
              runAfterBillPricing('open', dineInBillTableId(), () => setPaymentOpen(true));
              return;
            }
            if (billReceiptType === 'kot' || billReceiptType === 'latest-kot') {
              setPrintedKotSnapshots((prev) => ({
                ...prev,
                [activeKitchenKey]: activeOrderItems.map((item) => ({
                  cartKey: item.cartKey,
                  itemId: item.itemId,
                  name: item.name,
                  quantity: Number(item.quantity) || 0,
                  price: Number(item.price ?? item.unitPrice ?? 0) || 0
                }))
              }));
              setPrintedKotSnapshotOrderIds((prev) => ({
                ...prev,
                [activeKitchenKey]: activeCurrentOrder?.id || activeCurrentOrder?._id || null
              }));

              if (activeOrderType === 'dine-in' || billReceiptType === 'latest-kot') {
                // Redirect to table view after dine-in KOT print
                setPendingKotRedirectTableId(null);
                setSelectedTableId(null);
                navigate('/table', { replace: true, state: {} });
              } else if (activeOrderType === 'room-service' && roomServiceOrderId) {
                // KOT saved to pending panel — reset local RS order and go back. Note: billing
                // that pending order later happens via RoomServicePendingPanel.jsx, which doesn't
                // support NC/White Bill — so ncTag/postedRoom are reset here same as White Bill's
                // identical limitation. Use "Make Bill" instead of plain "Print KOT" to keep NC/
                // Post to Room in effect within the same session.
                handleStandaloneReset('room-service');
                setPostedRoom(null);
                setStaffDiscountApplied(false);
                setNcTag(null);
                setSelectedTableId(null);
                navigate(backRoute, { replace: true, state: {} });
              }
              // For take-away/delivery, stay on order panel so user can process payment
            }
            setSplitReceiptPayload(null);
            setBillReceiptType('kot');
          }}
          table={splitReceiptPayload?.table || activeSelectedTable}
          orderItems={
            billReceiptType === 'bill' || billReceiptType === 'latest-kot'
              ? splitReceiptPayload?.orderItems || activeBillingItems
              : (frozenKotPrintItems || activeKotPrintItems).map((item) => ({
                ...item,
                note: kotItemNotes[item.itemId] || ''
              }))
          }
          orderNo={
            splitReceiptPayload?.orderNo
            // KOT/reprint (2026-09-22 fix): activeBillingOrderNo joins EVERY confirmed order for
            // this table's whole dining session (each "Add KOT" round creates its own Order/
            // orderNo — see addKotForTable in useRestaurantFloor.js), which is correct for the
            // final BILL (a merged bill genuinely covers every round) but wrong on a KOT ticket —
            // a fresh KOT print should show only the round it's actually for, not every prior
            // round's order number stacked onto it.
            || ((billReceiptType === 'kot' || billReceiptType === 'latest-kot')
              ? (activeCurrentOrder?.orderNo || activeBillingOrderNo)
              : activeBillingOrderNo)
          }
          orderType={activeOrderType}
          isPaid={splitReceiptPayload?.isPaid || false}
          paymentMethod={splitReceiptPayload?.paymentMethod || ''}
          receiptType={billReceiptType}
          kotRound={
            (billReceiptType === 'kot' || billReceiptType === 'latest-kot') && (splitReceiptPayload?.table || activeOrderType === 'dine-in')
              ? resolveKotRound(
                  (splitReceiptPayload?.table || activeSelectedTable)?.id,
                  splitReceiptPayload?.orderNo || activeCurrentOrder?.orderNo
                )
              : null
          }
          // Original/Duplicate Bill Watermark (2026-11-29) — only meaningful for the 'bill' case (the
          // "Print Bill" shortcut button, same table-level flag ProcessPaymentDialog.jsx's own Bill
          // Preview reads); KOT/latest-kot ignore this prop entirely (BillReceiptDialog's own
          // showPricing gate), so there's nothing to compute for them.
          billAlreadyPrinted={billReceiptType === 'bill' && activeBillPrinted}
          onPrinted={() => { if (billReceiptType === 'bill') markActiveBillPrinted(); }}
          waiterName={waiters.find((w) => w.id === activeCurrentOrder?.waiter)?.name || ''}
          pax={kotPrintPaxOverride ?? (billReceiptType === 'bill' ? resolveBillPax(liveMergedPax) : (activeCurrentOrder?.guests || activeSelectedTable?.guestsCurrent || 1))}
          mergedTableNames={billReceiptType === 'latest-kot' ? [] : activeMergedTableNames}
          companyBillDetails={splitReceiptPayload?.companyBillDetails || activeCompanyBillDetails}
          receiptLabel={splitReceiptPayload?.receiptLabel || ''}
          subtotalOverride={splitReceiptPayload?.subtotal}
          discountAmount={splitReceiptPayload?.discountAmount || 0}
          discountLabel={splitReceiptPayload?.discountLabel || 'Discount'}
          customerName={splitReceiptPayload?.customerName || ''}
          taxOverride={splitReceiptPayload?.tax}
          grandTotalOverride={splitReceiptPayload?.grandTotal}
          roomNumber={activeOrderType === 'room-service' ? postedRoom?.room?.roomNumber || '' : ''}
          stayDetails={activeOrderType === 'room-service' ? postedRoomStayDetails : null}
        />
      </FreezeWhenClosed>

      <FreezeWhenClosed open={paymentOpen && Boolean(billGate?.choosing)}>
        <BillPartDialog
          parts={paymentOpen && billGate?.choosing ? billGate.parts : null}
          printed={Object.fromEntries(Object.entries(partDrafts).filter(([, draft]) => draft?.billNo).map(([key, draft]) => [key, draft.billNo]))}
          tableName={activeSelectedTable?.name}
          onPick={(part) => setBillGate((gate) => ({ ...gate, part, choosing: false, ready: true }))}
          onClose={() => setPaymentOpen(false)}
        />
      </FreezeWhenClosed>

      {/* ── Process Payment Dialog ── */}
      <FreezeWhenClosed open={paymentOpen && (!gateNeeded || Boolean(billGate?.ready && billGate.tableId === activeDineInTableId))}>
        <ProcessPaymentDialog
          key={billGate?.part || 'whole'}
          billPart={billGate?.part || ''}
          open={paymentOpen && (!gateNeeded || Boolean(billGate?.ready && billGate.tableId === activeDineInTableId))}
          onClose={() => {
            setPaymentOpen(false);
            // Only reset table and redirect if we ARE NOT showing a payment receipt
            // If paymentResult is truthy, it means we're about to show the receipt dialog,
            // so we should keep the table selected so items don't disappear.
            // For take-away/delivery, never navigate away on cancel — the standalone order
            // lives in local state and would be lost if the component unmounts.
            if (!paymentResult && activeOrderType === 'dine-in') {
              setSelectedTableId(null);
              navigate('/table', { replace: true, state: {} });
            }
          }}
          table={activeSelectedTable}
          mergedTableNames={frozenMergedTableNamesRef.current}
          orderItems={activeBillingItems}
          orderType={activeOrderType}
          // Waiter/Pax on the Print Bill preview (2026-09-23 fix) — this dialog's own BillReceiptDialog
          // instance never received these at all (a third, separate call site from the two already
          // fixed), so "Print Bill" always showed neither regardless of what was actually set.
          waiterName={waiters.find((w) => w.id === activeCurrentOrder?.waiter)?.name || ''}
          pax={resolveBillPax(liveMergedPax)}
          companyBillDetails={activeCompanyBillDetails}
          // Event switch (2026-11-19) — reflects whatever was set in the Pax dialog (OrderPanel) so
          // reopening Payment for the same order shows it already ON; staff can still toggle it here
          // if it was never set at Pax time.
          initialIsEvent={!!activeCurrentOrder?.isEvent}
          initialChannelType={activeCurrentOrder?.channelType || ''}
          tableOrders={ordersOnBill(activeDineInTableId)}
          // If this table's Final Bill was already printed (billPrinted, see brain.md §26), resume
          // straight at the Payment step with the Customer Details snapshot taken at print time —
          // otherwise fall back to the existing in-session draft cache, same as before.
          initialStep={activeOrderType === 'dine-in' && activeSelectedTable?.billPrinted ? 2 : 0}
          // Table Operations Lockdown (2026-09-13, agent.md) — same isBillLocked condition passed
          // to TableOperationsMenuDialog: once printed, non-Super-Admin staff resuming this dialog
          // can't go Back into Bill Review/Customer Details (would defeat the lock) — they get a
          // Reprint Final Bill action on the Payment step instead.
          billLocked={activeOrderType === 'dine-in' && !!activeSelectedTable?.billPrinted && !isSuperAdmin}
          // Manager exception (2026-09-21, agent.md, client request): the Manager role alone still
          // gets Back into Customer Details (guest details + discount reason only, never Bill
          // Review/items) once billLocked, since staff sometimes hit Print Final Bill by mistake
          // before filling those in and had no way back once the lock hid Back entirely.
          canEditLockedGuestDiscount={normalizedRole.includes('manager') && !isSuperAdmin}
          initialCustomerDetails={
            activeOrderType === 'dine-in' && activeSelectedTable?.billPrinted && activeSelectedTable?.billDraft
              ? {
                  name: activeSelectedTable.billDraft.customerName || '',
                  phone: activeSelectedTable.billDraft.customerPhone || '',
                  address: activeSelectedTable.billDraft.customerAddress || '',
                  isCompany: activeSelectedTable.billDraft.isCompany || false,
                  companyName: activeSelectedTable.billDraft.companyName || '',
                  gstin: activeSelectedTable.billDraft.gstin || '',
                  // State / State Code / Pincode (2026-10-02) — now saved with the resume snapshot.
                  state: activeSelectedTable.billDraft.billingState || '',
                  stateCode: activeSelectedTable.billDraft.billingStateCode || '',
                  pincode: activeSelectedTable.billDraft.billingPincode || '',
                  discountReason: activeSelectedTable.billDraft.discountReason || ''
                }
              : billGuest(
                  guestDetailsByTable[activeDineInTableId || activeSelectedTable?.id],
                  activeOrderType === 'dine-in' ? ordersOnBill(activeDineInTableId) : []
                )
          }
          // Discount resume (2026-08-10) — same billPrinted/billDraft resume snapshot as
          // initialCustomerDetails above. Without this, reopening a printed bill after navigating
          // away silently dropped the discount from the checkout total even though the guest's
          // printed bill already showed it applied (agent.md session note).
          onDiscountChange={saveDiscountDraft}
          initialDiscount={
            savedDiscountDraft
              ? savedDiscountDraft
              : activeOrderType === 'dine-in' && activeSelectedTable?.billPrinted && (partDraft || !billGate?.part) && (partDraft || activeSelectedTable?.billDraft)?.discountValue > 0
              ? {
                  type: (partDraft || activeSelectedTable.billDraft).discountType || 'flat',
                  value: (partDraft || activeSelectedTable.billDraft).discountValue,
                  specialOffer: (partDraft || activeSelectedTable.billDraft).specialOffer
                }
              : null
          }
          // reservedBillNo (brain.md §26.7) is set the moment the dialog first draws a number —
          // well before Print Final Bill / billPrinted exist — so this reuses it on ANY reopen of
          // an occupied table, not just a resume after printing. billDraft.billNo is kept as a
          // fallback for a table already mid-flow at deploy time (bill printed under the old code
          // before reservedBillNo existed to capture it).
          initialBillNo={
            activeOrderType === 'dine-in'
              // A number drawn for the food bill is never reused on the bar bill, or the reverse.
              ? (partDraft && (partDraft.billNo || partDraft.reservedNo)) ||
                ((activeSelectedTable?.reservedBillPart || '') === (billGate?.part || '') && activeSelectedTable?.reservedBillNo) ||
                ((activeSelectedTable?.billDraft?.billPart || '') === (billGate?.part || '') && activeSelectedTable?.billDraft?.billNo) ||
                ''
              : ''
          }
          initialRoomServiceBillMode={activeOrderType === 'room-service' ? (activeStandaloneOrder?.roomServiceBillMode || 'dine') : 'dine'}
          initialPostToRoom={postedRoom}
          onWhiteBillComplete={handleWhiteBillComplete}
          initialNc={ncTag}
          onNcComplete={handleNcBillComplete}
          staffDiscountApplied={staffDiscountApplied}
          onBillNoReserved={(billNo) => {
            const billTableId = activeDineInTableId || activeSelectedTable?.id;
            if (activeOrderType === 'dine-in' && billTableId) {
              dispatch(reserveTableBillNo({ tableId: billTableId, billNo, billPart: billGate?.part || '' }));
            }
          }}
          billPrintedBefore={billGate?.part ? Boolean(partDraft?.billNo) : activeBillPrinted}
          onBillCopyPrinted={markActiveBillPrinted}
          onFinalBillPrinted={(snapshot) => {
            const billTableId = activeDineInTableId || activeSelectedTable?.id;
            if (activeOrderType === 'dine-in' && billTableId) {
              dispatch(markTableBillPrinted({ tableId: billTableId, payload: { ...snapshot, billPart: billGate?.part || '' } }));
              // Provisional bill (2026-09-13, agent.md) — Print Final Bill should show up in the
              // Billing Register immediately, same "finalize now, collect later" pattern Banquet/
              // Hotel already use for BTC bills, instead of waiting for the later Payment step to
              // actually create the PosTransaction. paymentMethod "btc"/provisional:true tells
              // checkoutOrder to only create/update the transaction — it deliberately does NOT close
              // the order or reset the table (payment hasn't happened yet). Best-effort: if this
              // fails (e.g. discount-reason validation edge case), the real Confirm call later is
              // still the backstop that actually commits the bill.
              if (snapshot?.billNo) {
                dispatch(checkoutRestaurantOrder({
                  payload: {
                    tableId: billTableId,
                    provisional: true,
                    ...(billGate?.part ? { billPart: billGate.part } : {}),
                    billNo: snapshot.billNo,
                    paymentMethod: 'btc',
                    subtotal: snapshot.subtotal || 0,
                    taxAmount: snapshot.taxAmount || 0,
                    discountAmount: snapshot.discountAmount || 0,
                    discountType: snapshot.discountCategory || 'general',
                    specialOffer: snapshot.specialOffer,
                    serviceCharge: snapshot.serviceCharge || 0,
                    roundOff: snapshot.roundOff || 0,
                    sectionRoundOff: snapshot.sectionRoundOff === true,
                    custName: snapshot.customerName || '',
                    customerPhone: snapshot.customerPhone || '',
                    companyName: snapshot.companyName || '',
                    gstin: snapshot.gstin || '',
                    // Manual send-on-print (2026-11-16) — the Final Bill preview's own WhatsApp
                    // checkbox; this provisional call is the ONLY point WhatsApp can actually send at
                    // print time (see posController.checkoutOrder's provisional-stage send block).
                    sendWhatsapp: snapshot.sendWhatsapp === true,
                  },
                })).unwrap().then((tx) => {
                  if (snapshot.sendEmail && snapshot.email && tx?._id) {
                    sendBillEmailById(tx._id, snapshot.email).catch(() => {
                      dispatch(openSnackbar({
                        open: true,
                        message: 'Bill saved, but sending it via Email failed.',
                        variant: 'alert',
                        alert: { color: 'warning' },
                      }));
                    });
                  }
                }).catch((err) => {
                  console.error('Provisional bill (Print Final Bill) failed to save:', err);
                });
              }
            }
          }}
          onConfirm={async (result) => {
            // Use the ref frozen at dialog-open time — by here, fetchRestaurantData has
            // already re-run (inside checkoutRestaurantOrder) and cleared mergedWith.
            const resultWithMerged = { ...result, mergedTableNames: frozenMergedTableNamesRef.current, mergedPax: frozenMergedPaxRef.current, ...(billGate?.part ? { billPart: billGate.part } : {}) };
            // Set only for the order types that save the bill before the receipt prints.
            let savedTx = null;

            if (activeOrderType !== 'dine-in') {
              // .unwrap() + try/catch (fix, 2026-08-06): these dispatches used to fire without being
              // awaited or checked, so a rejected checkout (validation error, duplicate bill number,
              // network failure) was silently ignored — the code fell through to setPaymentResult
              // below regardless, printing a receipt for a bill that was never saved as a
              // PosTransaction (never shows in Billing Register). Now a failure shows an error and
              // keeps this dialog open (no print, no navigation) so staff can retry.
              try {
                if (activeOrderType === 'room-service' && roomServiceOrderId) {
                  // KOT was already persisted — settle via normal checkout with the existing orderId
                  savedTx = await dispatch(checkoutRestaurantOrder({
                    orderId: roomServiceOrderId,
                    payload: {
                      subtotal:       result.subtotal        || 0,
                      taxAmount:      result.tax              || 0,
                      discountAmount: result.discountAmount   || 0,
                      discountType:   result.discountType     || 'general',
                      discountReason: result.discountReason   || '',
                      specialOffer:   result.specialOffer,
                      serviceCharge:  result.serviceCharge    || 0,
                      roundOff:       result.roundOff         || 0,
                      sectionRoundOff: result.sectionRoundOff === true,
                      billNo:         result.billNo           || '',
                      paymentMethod:  result.paymentMethod    || 'cash',
                      splitPayments:  result.splitPayments    || [],
                      custName:       result.custName         || '',
                      customerPhone:  result.customerPhone    || '',
                      companyName:    result.companyBillDetails?.companyName || '',
                      gstin:          result.companyBillDetails?.gstin       || '',
                      isEvent:        !!result.isEvent,
                      channelType:    result.channelType     || '',
                      // 2026-07-10: prefer the room the payment dialog itself resolved (result.*) —
                      // covers a split leg posted to a room chosen inside that dialog, not just a
                      // table pre-tagged to a room beforehand (postedRoom, kept as a fallback).
                      postToRoom:     result.paymentMethod === 'room' || !!result.postToRoom,
                      hotelBookingId:  result.hotelBookingId  || postedRoom?.bookingId || postedRoom?._id || null,
                      hotelRoomNumber: result.hotelRoomNumber || postedRoom?.room?.roomNumber || '',
                      hotelGuestName:  result.hotelGuestName  || postedRoom?.guestName || '',
                      roomPostAmount:  result.roomPostAmount  || 0,
                      bankTransferDetails: result.bankTransferDetails || {},
                      upiDetails:  result.upiDetails  || {},
                      cardDetails: result.cardDetails || {},
                      // On Account (2026-11-20, bar-shop) — undefined for every other payment method.
                      onAccountTendered: result.onAccountTendered,
                      // Payment Date (agent.md, 2026-10-22) — undefined when ProcessPaymentDialog
                      // didn't send one (whole-bill Post to Room/BTC/HO Advance).
                      paymentDate: result.paymentDate || undefined,
                    },
                  })).unwrap();
                } else {
                  // Save Take Away / Delivery (or room-service without a KOT DB record) → standalone
                  savedTx = await dispatch(standaloneCheckoutRestaurantOrder({
                    orderType: activeOrderType,
                    ...(activeStandaloneOrder?.ticketDraftKey ? { ticketDraftKey: activeStandaloneOrder.ticketDraftKey } : {}),
                    items: activeOrderItems.map((item) => ({
                      itemId:    item.itemId,
                      name:      item.name,
                      shortName: item.shortName || '',
                      quantity:  item.quantity,
                      price:     item.price,
                      unitPrice: item.price,
                      ...(item.selectedUom ? { selectedUom: item.selectedUom, uomFactor: item.uomFactor || 1 } : {}),
                      ...(item.rateLabel ? { rateLabel: item.rateLabel } : {}),
                      ...happyHourFields(item)
                    })),
                    subtotal:      result.subtotal       || 0,
                    taxAmount:     result.tax             || 0,
                    discountAmount: result.discountAmount || 0,
                    discountType:  result.discountType    || 'general',
                    discountReason: result.discountReason || '',
                    specialOffer:  result.specialOffer,
                    serviceCharge: result.serviceCharge   || 0,
                    roundOff:      result.roundOff        || 0,
                    sectionRoundOff: result.sectionRoundOff === true,
                    billNo:        result.billNo          || '',
                    paymentMethod: result.paymentMethod   || 'cash',
                    splitPayments: result.splitPayments   || [],
                    custName:      result.custName        || '',
                    customerPhone: result.customerPhone   || '',
                    companyName:   result.companyBillDetails?.companyName || '',
                    gstin:         result.companyBillDetails?.gstin       || '',
                    isEvent:       !!result.isEvent,
                    channelType:   result.channelType     || '',
                    billCopyPrinted: activeBillPrinted,
                    // 2026-07-10: postToRoom was missing here entirely — a standalone (Take Away/
                    // Delivery/room-service-without-KOT) order paid via Post to Room, or a split leg
                    // posted to a room, would never actually get flagged postToRoom:true, so it would
                    // never show as collectable at hotel checkout or in the Billing Register. Also
                    // prefer the room the payment dialog itself resolved (result.*) over postedRoom
                    // (a pre-tag from before the dialog opened), same reasoning as the room-service
                    // branch above.
                    postToRoom:      result.paymentMethod === 'room' || !!result.postToRoom,
                    hotelRoomNumber: result.hotelRoomNumber || postedRoom?.room?.roomNumber || '',
                    hotelGuestName:  result.hotelGuestName  || postedRoom?.guestName        || '',
                    hotelBookingId:  result.hotelBookingId  || postedRoom?.bookingId || postedRoom?._id || null,
                    roomPostAmount:  result.roomPostAmount  || 0,
                    bankTransferDetails: result.bankTransferDetails || {},
                    upiDetails:  result.upiDetails  || {},
                    cardDetails: result.cardDetails || {},
                    // On Account (2026-11-20, bar-shop) — undefined for every other payment method.
                    onAccountTendered: result.onAccountTendered,
                    // Payment Date (agent.md, 2026-10-22) — undefined when ProcessPaymentDialog
                    // didn't send one (whole-bill Post to Room/BTC/HO Advance).
                    paymentDate: result.paymentDate || undefined,
                  })).unwrap();
                }
              } catch (error) {
                dispatch(openSnackbar({
                  open: true,
                  message: `Checkout failed — bill was NOT saved (${error?.message || 'unknown error'}). Please try again.`,
                  variant: 'alert',
                  alert: { color: 'error' },
                  close: false
                }));
                return; // keep the payment dialog open, unchanged, so staff can retry
              }
            }

            paidReceiptHandledRef.current = false; // new bill about to be shown — arm the guard again
            paidReceiptPrintedRef.current = false;
            setPaymentResult({ ...resultWithMerged, savedTxId: savedTx?._id || null });
            setPaymentOpen(false);
            setBillOpen(false);
          }}
        />
      </FreezeWhenClosed>

      {/* ── Paid Receipt Dialog (after payment confirmed) ──
          roomNumber below is shown whenever this bill was actually posted to a room — not just
          for the room-service order type. Previously gated to room-service only, so a Bar/Dine-in
          order posted to a room via "Post to Room" never showed which room it went to. */}
      {paymentResult && (
        <BillReceiptDialog
          open={Boolean(paymentResult)}
          onClose={handlePaidReceiptComplete}
          onAfterPrint={handlePaidReceiptComplete}
          onBillSendPreferenceChange={(pref) => { billSendPrefRef.current = pref; }}
          table={activeSelectedTable}
          orderItems={paymentResult.orderItems || activeBillingItems}
          orderNo={activeBillingOrderNo}
          orderType={activeOrderType}
          // HO Advance (2026-10-01) — in Restaurant it is a plain payment-method tag (brain.md §45.4),
          // counted as collected by the Billing Register, so its receipt reads PAID — HO ADVANCE, not
          // a BTC-style "DUE / settlement pending" notice. Only BTC and Post to Room stay deferred.
          isPaid={paymentResult.paymentMethod !== 'btc' && paymentResult.paymentMethod !== 'room'}
          receiptType={paymentResult.paymentMethod === 'btc' ? 'due' : paymentResult.paymentMethod === 'room' ? 'posted' : 'paid'}
          // Original/Duplicate Bill Watermark (2026-11-29) — dine-in prints BEFORE the checkout
          // save, so the print is remembered in a ref and sent with generateBill. Other order types
          // are already saved (savedTxId), so the saved bill is marked directly.
          billAlreadyPrinted={activeBillPrinted}
          onPrinted={() => {
            paidReceiptPrintedRef.current = true;
            if (paymentResult.savedTxId) markTransactionBillCopyPrinted(paymentResult.savedTxId).catch(() => {});
          }}
          paymentMethod={paymentResult.paymentMethod}
          splitPayments={paymentResult.splitPayments || []}
          bankTransferDetails={paymentResult.bankTransferDetails || null}
          upiDetails={paymentResult.upiDetails || null}
          cardDetails={paymentResult.cardDetails || null}
          customerName={paymentResult.custName || ''}
          customerPhone={paymentResult.customerPhone}
          waiterName={waiters.find((w) => w.id === activeCurrentOrder?.waiter)?.name || ''}
          pax={resolveBillPax(paymentResult.mergedPax)}
          mergedTableNames={paymentResult.mergedTableNames || []}
          companyBillDetails={paymentResult.companyBillDetails}
          discountAmount={paymentResult.discountAmount || 0}
          discountLabel={paymentResult.discountLabel}
          taxOverride={paymentResult.tax}
          vatAmount={paymentResult.vatAmount || 0}
          cgstAmount={paymentResult.cgstAmount}
          sgstAmount={paymentResult.sgstAmount}
          grandTotalOverride={paymentResult.grandTotalExact}
          payableOverride={paymentResult.sectionRoundOff ? paymentResult.grandTotal : undefined}
          sectionRoundOff={paymentResult.sectionRoundOff === true}
          receiptLabel={paymentResult.billNo || ''}
          roomNumber={(activeOrderType === 'room-service' || paymentResult.paymentMethod === 'room') ? postedRoom?.room?.roomNumber || '' : ''}
          stayDetails={(activeOrderType === 'room-service' || paymentResult.paymentMethod === 'room') ? postedRoomStayDetails : null}
        />
      )}

      {/* UOM Selection Dialog — sweet-shop only */}
      <FreezeWhenClosed open={uomDialog.open}>
        <Dialog
          open={uomDialog.open}
          onClose={() => setUomDialog({ open: false, item: null, selectedUom: '', qty: '1' })}
          maxWidth="xs"
          fullWidth
          PaperProps={{ sx: { borderRadius: 3.5, overflow: 'visible' } }}
        >
          <DialogTitle component="div" sx={{ pb: 0.5 }}>
            <Typography variant="h5" component="div" fontWeight={800}>{uomDialog.item?.name}</Typography>
          </DialogTitle>
          <DialogContent sx={{ pt: 2, overflow: 'visible' }}>
            {uomDialog.item && (() => {
              const uomOptions = [{ label: uomDialog.item.uom, factor: 1 }, ...(uomDialog.item.uomConversions || [])].filter((u) => u.label);
              const selectedOpt = uomOptions.find((u) => u.label === uomDialog.selectedUom);
              const factor = selectedOpt ? selectedOpt.factor : 1;
              const amount = Number(uomDialog.item.price) * factor * (Number(uomDialog.qty) || 0);
              return (
                <Stack spacing={2}>
                  <TextField
                    autoFocus
                    fullWidth
                    type="number"
                    label="Quantity"
                    value={uomDialog.qty}
                    onChange={(e) => {
                      const val = e.target.value;
                      const numVal = parseFloat(val);
                      // Real-time auto-switch: if base UOM selected and decimal typed → switch to first alternate + convert qty
                      if (numVal > 0 && numVal < 1 && uomDialog.selectedUom === uomDialog.item?.uom) {
                        const firstAlt = (uomDialog.item?.uomConversions || []).find((c) => c.label && c.factor > 0);
                        if (firstAlt) {
                          const convertedQty = parseFloat((numVal / firstAlt.factor).toFixed(3));
                          setUomDialog((prev) => ({ ...prev, qty: String(convertedQty), selectedUom: firstAlt.label }));
                          return;
                        }
                      }
                      setUomDialog((prev) => ({ ...prev, qty: val }));
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && uomDialog.selectedUom && Number(uomDialog.qty) > 0) handleUomConfirm(); }}
                    inputProps={{ min: 0.001, step: uomDialog.item.allowDecimalQty ? 0.001 : 1 }}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <Select
                            value={uomDialog.selectedUom}
                            onChange={(e) => setUomDialog((prev) => ({ ...prev, selectedUom: e.target.value }))}
                            variant="standard"
                            disableUnderline
                            sx={{
                              fontSize: '0.9rem',
                              fontWeight: 700,
                              color: '#6366f1',
                              minWidth: 64,
                              '& .MuiSelect-select': { pr: '24px !important', pl: 0.5 },
                              '& .MuiSelect-icon': { color: '#6366f1' }
                            }}
                          >
                            {uomOptions.map((opt) => (
                              <MenuItem key={opt.label} value={opt.label}>{opt.label}</MenuItem>
                            ))}
                          </Select>
                        </InputAdornment>
                      )
                    }}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                  />
                  <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.2)' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" sx={{ color: '#64748b' }}>Amount</Typography>
                      <Typography variant="h5" fontWeight={800} sx={{ color: '#6366f1' }}>
                        ₹{amount.toFixed(2)}
                      </Typography>
                    </Stack>
                  </Box>
                </Stack>
              );
            })()}
          </DialogContent>
          <DialogActions sx={{ px: 2.5, pb: 2 }}>
            <Button
              color="secondary"
              onClick={() => setUomDialog({ open: false, item: null, selectedUom: '', qty: '1' })}
              sx={{ borderRadius: 2.5, textTransform: 'none' }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleUomConfirm}
              disabled={!uomDialog.selectedUom || !(Number(uomDialog.qty) > 0)}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700 }}
            >
              Add to Order
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

      <FreezeWhenClosed open={openItemDialogOpen}>
        <OpenItemDialog
          open={openItemDialogOpen}
          isBar={activeOrderType === 'room-service' ? activeStandaloneOrder?.roomServiceBillMode === 'bar' : isActiveBarContext}
          onClose={() => setOpenItemDialogOpen(false)}
          onAdd={handleAddOpenItem}
          printStations={printStationsCatalog}
        />
      </FreezeWhenClosed>

      {/* Rate Options picker — any item with named pricing tiers (e.g. "Student") */}
      <FreezeWhenClosed open={rateDialog.open}>
        <Dialog
          open={rateDialog.open}
          onClose={() => setRateDialog({ open: false, item: null, categoryId: '' })}
          maxWidth="xs"
          fullWidth
          PaperProps={{ sx: { borderRadius: 3.5 } }}
        >
          <DialogTitle component="div" sx={{ pb: 0.5 }}>
            <Typography variant="h5" component="div" fontWeight={800}>{rateDialog.item?.name}</Typography>
            <Typography variant="caption" color="text.secondary">Choose the rate for this order</Typography>
          </DialogTitle>
          <DialogContent sx={{ pt: 2 }}>
            {rateDialog.item && (
              <Stack spacing={1}>
                {!hideNormalPriceWithRateOptions && (
                <Box
                  onClick={() => setRateDialog((prev) => ({ ...prev, categoryId: '' }))}
                  sx={{
                    p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: '1px solid', borderColor: rateDialog.categoryId === '' ? '#6366f1' : 'rgba(148,163,184,0.3)',
                    bgcolor: rateDialog.categoryId === '' ? 'rgba(99,102,241,0.08)' : 'transparent'
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography fontWeight={700}>Normal</Typography>
                    <RatePrice
                      price={rateDialog.item.price}
                      offer={happyHourPreview(happyHourScreen.offers, { item: rateDialog.item, price: rateDialog.item.price })}
                    />
                  </Stack>
                </Box>
                )}
                {(rateDialog.item.rateOptions || []).map((opt) => {
                  const catId = String(opt.category?._id || opt.category);
                  const catName = opt.category?.name || (rateCategories || []).find((c) => String(c.id || c._id) === catId)?.name || 'Rate';
                  return (
                    <Box
                      key={catId}
                      onClick={() => setRateDialog((prev) => ({ ...prev, categoryId: catId }))}
                      sx={{
                        p: 1.5, borderRadius: 2, cursor: 'pointer',
                        border: '1px solid', borderColor: rateDialog.categoryId === catId ? '#6366f1' : 'rgba(148,163,184,0.3)',
                        bgcolor: rateDialog.categoryId === catId ? 'rgba(99,102,241,0.08)' : 'transparent'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography fontWeight={700}>{catName}</Typography>
                        <RatePrice
                          price={opt.price}
                          offer={happyHourPreview(happyHourScreen.offers, { item: rateDialog.item, rateLabel: catName, price: opt.price })}
                        />
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 2.5, pb: 2 }}>
            <Button
              color="secondary"
              onClick={() => setRateDialog({ open: false, item: null, categoryId: '' })}
              sx={{ borderRadius: 2.5, textTransform: 'none' }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleRateConfirm}
              disabled={hideNormalPriceWithRateOptions && !rateDialog.categoryId}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700 }}
            >
              Add to Order
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>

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
              onClick={() => { handleTagNc(ncReason); setNcDialogOpen(false); }}
              sx={{ borderRadius: 2, px: 3 }}
            >
              Confirm NC
            </Button>
          </DialogActions>
        </Dialog>
      </FreezeWhenClosed>
    </>
  );
}

RestaurantTablesPOSModule.propTypes = {
  autoSelectOccupied: PropTypes.bool,
  cashierView: PropTypes.bool,
  // Channel Master (2026-11-22) — initialOrderType can also be a custom Channel Master key now,
  // not just the 5 built-ins (see ChannelMaster.js / Channel.jsx).
  initialOrderType: PropTypes.string,
  lockOrderType: PropTypes.bool,
  forcePosMode: PropTypes.bool,
  backRoute: PropTypes.string
};
