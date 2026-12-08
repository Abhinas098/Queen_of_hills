import { computeRestaurantTax } from '../restaurantTax';
import { halfRateSuffix, vatRowLabel } from '../restaurantTax';
import { useCallback, useEffect, useRef, useState } from 'react';

import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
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
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { cancelOrder, cancelOrderItem, checkoutOrder, fetchRoomServicePending, fetchNextBillNo, updateOrder } from '../../../../api/restaurant';
import { fetchBookingById } from '../../../../api/hotel';
import BillReceiptDialog from './BillReceiptDialog';
import KotItemsEditor from '../tablesoperation/KotItemsEditor';
import CancelItemDialog from '../tablesoperation/CancelItemDialog';
import { formatCurrency, printReceiptInBrowser, printCancelledItemNotice, withAbsoluteLogo, isHappyHourLine, orderLineKey, happyHourFields } from '../utils';
import { serializeOrderItems } from '../useRestaurantFloor';
import useAuth from '../../../../hooks/useAuth';
import { hasPermission } from '../../../../utils/accessControl';
import { fetchRestaurantData } from '../../../../store/slices/restaurant';
import { useDispatch, useSelector } from 'store';

const PAYMENT_METHODS = [
  { value: 'room', label: 'Post to Room' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi',  label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'banktransfer', label: 'Bank Transfer' },
  { value: 'btc',  label: 'BTC (Due)' },
  { value: 'hoadvance', label: 'HO Advance' },
];

// Payment App quick-pick list (2026-07-17) — mirrors the small local const already duplicated
// per-file elsewhere (HotelWalkInServicesDialog/ProcessPaymentDialog), not a shared import.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

// Cancelled items are not billed, so they are not taxed.
function taxLines(order, menuItemsCatalog) {
  return (order?.items || [])
    .filter((it) => it.status !== 'cancelled')
    .map((it) => ({
      itemId: it.itemId,
      category: it.category || menuItemsCatalog.find((m) => m.id === it.itemId)?.category,
      amount: (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1)
    }));
}

// Overall bill discount — percent or flat, applied to the order subtotal before GST (2026-07-27).
// Mirrors ProcessPaymentDialog.jsx's overall-discount math (subtotal-only, tax recomputed after).
function computeDiscountAmount(rawSubtotal, discount) {
  if (!discount) return 0;
  if (discount.type === 'percent') {
    return Math.round(rawSubtotal * Math.min(Number(discount.value) || 0, 100) / 100 * 100) / 100;
  }
  return Math.min(Number(discount.value) || 0, rawSubtotal);
}

// Split-payment leg methods — no Bank Transfer as a leg (PosTransaction.splitPayments has no
// bankName/utrId sub-fields, same pre-existing limitation noted in ProcessPaymentDialog.jsx).
// BTC and HO Advance added 2026-08-10 (agent.md) — simple tag-only legs, no extra sub-fields
// needed, same as a whole-bill BTC/HO Advance payment via PAYMENT_METHODS above.
// No room picker needed per leg here (unlike ProcessPaymentDialog) — every order in this panel
// already carries its own hotelBookingId/hotelRoomNumber/hotelGuestName from the KOT tag.
const SPLIT_LEG_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi',  label: 'UPI' },
  { value: 'btc',  label: 'BTC' },
  { value: 'hoadvance', label: 'HO Advance' },
  { value: 'room', label: 'Room' },
];

const HEAD_SX = {
  fontWeight: 700,
  fontSize: 12,
  color: '#fff',
  py: 1.25,
  px: 1.5,
  whiteSpace: 'nowrap',
  borderBottom: 'none',
};

const CELL_SX = {
  fontSize: 12,
  py: 1.1,
  px: 1.5,
  borderBottom: '1px solid rgba(0,0,0,0.06)',
};

export default function RoomServicePendingPanel() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { printConfig, modules, user } = useAuth();
  // Billing & Settlement permission (2026-11-05, agent.md) — same gate as OrderPanel's "Process
  // Payment" button; this panel has its own separate "Make Bill" trigger for room-service orders.
  const canBillSettle = hasPermission(user, 'restaurant-billing-settlement');
  // Add Item (2026-08-10) — this panel doesn't use useRestaurantFloor (it manages its own pending-
  // orders fetch independently), so the menu catalog isn't guaranteed to already be loaded in
  // redux the way it is on the table floor page. Fetch it directly on mount; harmless/idempotent
  // if the floor page already populated it.
  const menuItemsCatalog = useSelector((state) => state.restaurant.menuItems) || [];
  useEffect(() => { dispatch(fetchRestaurantData()); }, [dispatch]);
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  const discountReasonMandatory = !!(printConfig?.discountReasonMandatory);
  const cardUpiDetailsMandatory = !!(printConfig?.cardUpiDetailsMandatory);
  // Tax was previously applied unconditionally regardless of tenant registration (agent.md §8 —
  // charged, not absent) — gate every use on this, matching ProcessPaymentDialog/BillReceiptDialog.
  const gstRegistered = !!(printConfig?.gstRegistered);
  // Bar/Dine tax split (2026-08-10) — VAT (bar items) requires this on, same gate
  // ProcessPaymentDialog.jsx already uses.
  const vatRegistered = !!(printConfig?.vatRegistered);
  // Room Service Dine/Bar bill-sequence toggle (2026-08-10) — only worth showing when the tenant
  // has actually turned this feature on (Super Admin's numberingConfig.separateBarBillSequence);
  // otherwise choosing "Bar" would have no visible effect (server-side gating already no-ops it,
  // but showing a pointless toggle is bad UX).
  const separateBarBillSequenceEnabled = !!(printConfig?.separateBarBillSequence);

  const [orders, setOrders]         = useState([]);
  const [loading, setLoading]       = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Payment dialog — defaults to "Post to Room" since every order here came from a room-service
  // KOT tied to an active hotel booking; staff can still switch to another method before confirming.
  const [billingOrder, setBillingOrder]   = useState(null);
  // Guest/Stay Details for the printed bill (2026-09-03, agent.md — "res[taurant] bill posted to
  // a hotel room should print with the hotel's own Guest/Stay Details header format, not just a
  // bare Room No. line"). The Order only ever denormalizes hotelGuestName/hotelRoomNumber, never
  // arrival/departure/pax/phone/address/company — those live on the HotelBooking itself, so this
  // is a real fetch (fetchBookingById, already used by Hotel's own reprint flow), not a prop drill.
  const [stayDetails, setStayDetails] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState(hasHotelModule ? 'room' : 'cash');
  const [billingLoading, setBillingLoading] = useState(false);
  // Bill number — fetched once when the payment dialog opens (mirrors ProcessPaymentDialog.jsx's
  // own-effect fetch-on-open) so the Estimate/Final Bill previews and the actual checkout all
  // show/use the same provisional sequential number, instead of only assigning one at confirm time.
  const [billNo, setBillNo] = useState('');
  // Room Service Dine/Bar bill-sequence toggle (2026-08-10) — a room-service bill can mix Dine and
  // Bar items in one order (unlike a physical table, which is inherently one or the other), so
  // which sequence/prefix to draw the bill number from is a manual staff choice at billing time,
  // not auto-detected from item mix (confirmed with user). Defaults to 'dine' — picking 'bar' is a
  // deliberate action, matching how a Bar table itself requires being explicitly set up as one.
  const [billSequenceType, setBillSequenceType] = useState('dine');
  // Final Bill preview (2026-07-27 fix) — was a bespoke window.open()+raw-HTML print, bypassing
  // the project's established print pipeline (BillReceiptDialog's on-screen preview + Thermal/A4
  // toggle + printReceiptInBrowser) that every other "Print Bill"
  // button in the app (ProcessPaymentDialog.jsx's handlePrintFinalBill) already goes through.
  const [previewOpen, setPreviewOpen] = useState(false);
  // Bank Transfer / UPI / Card detail capture (2026-07-17) — this panel previously had zero
  // detail-capture for any non-cash method, unlike ProcessPaymentDialog.jsx's equivalent picker.
  // Same optional-except-Bank-Transfer rule as everywhere else this feature exists.
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId,    setBankTransferUtrId]    = useState('');
  const [upiTransactionId,     setUpiTransactionId]     = useState('');
  const [upiApp,               setUpiApp]               = useState('');
  const [cardNo,               setCardNo]               = useState('');
  const [cardUtrId,            setCardUtrId]            = useState('');
  // Overall Discount (2026-07-27) — percent or flat off the order subtotal, before GST.
  const [discountType, setDiscountType]   = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null); // { type, value } | null
  // Discount Reason Mandatory (2026-08-06, agent.md) — guest name is already known here
  // (billingOrder.hotelGuestName, the in-house guest), but phone isn't captured anywhere in this
  // panel, so it needs its own field alongside the reason.
  const [guestPhone, setGuestPhone] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  // Split Payment (2026-07-27) — collect this bill across multiple methods instead of one.
  // At most one leg may be 'room' (enforced in updateSplit), deferred to the room folio same
  // as the whole-bill "Post to Room" method; the rest is collected now.
  const [isSplit, setIsSplit] = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ method: 'room', amount: '' }, { method: 'cash', amount: '' }]);
  const autoFilledRef = useRef(new Set());

  const isBankTransferMode = paymentMethod === 'banktransfer' && !isSplit;
  const isUpiMode          = paymentMethod === 'upi' && !isSplit;
  const isCardMode         = paymentMethod === 'card' && !isSplit;
  const bankTransferValid  = bankTransferBankName.trim() !== '' && bankTransferUtrId.trim() !== '';
  const cardValid = !cardUpiDetailsMandatory || !isCardMode || cardNo.trim() !== '';
  const upiValid  = !cardUpiDetailsMandatory || !isUpiMode  || upiTransactionId.trim() !== '';

  // Current bill totals — recomputed from billingOrder + appliedDiscount on every render so
  // handlers below (updateSplit, handleConfirmPayment) always see the live numbers without
  // needing values threaded in from the dialog's render scope.
  const billRawSubtotal = Number(billingOrder?.totalAmount) || 0;
  const billDiscAmt     = computeDiscountAmount(billRawSubtotal, appliedDiscount);
  const billSubtotal    = Math.max(0, billRawSubtotal - billDiscAmt);
  const billTaxes = computeRestaurantTax(taxLines(billingOrder, menuItemsCatalog), billSubtotal, menuItemsCatalog, gstRegistered, vatRegistered);
  const { vat: billVatAmount, gst: billGstBaseAmt, cgst: billCgstAmount, sgst: billSgstAmount, tax: billTax } = billTaxes;
  // A discount (e.g. 50% off ₹699 = ₹349.50 subtotal) can leave the grand total on a paise
  // fraction — round to the nearest rupee for what's actually collected/split, same
  // exact/round-off/net-payable convention ProcessPaymentDialog.jsx already uses, so staff are
  // never asked to collect or split a fractional-rupee amount (2026-07-27 fix).
  const billGrandExact  = billSubtotal + billTax;
  const billGrand        = Math.round(billGrandExact);
  const billRoundOff     = +(billGrand - billGrandExact).toFixed(2);
  const hasRoundOff      = Math.abs(billRoundOff) >= 0.005;
  const discountLabel   = appliedDiscount
    ? (appliedDiscount.type === 'percent' ? `Discount (${appliedDiscount.value}%)` : 'Discount (Flat)')
    : 'Discount';
  const discountMandatoryActive = discountReasonMandatory && billDiscAmt > 0;
  const discountMandatoryValid = !discountMandatoryActive
    || (guestPhone.trim() !== '' && discountReason.trim() !== '');

  const splitRoomLeg    = isSplit ? splitPayments.find((p) => p.method === 'room') : null;
  const hasSplitRoomLeg = !!splitRoomLeg;
  const splitTotal      = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  // "Card/UPI Details Mandatory" covers each card / UPI part of a split payment too.
  const splitDetailsValid = !cardUpiDetailsMandatory || splitPayments.every((p) => !(parseFloat(p.amount) > 0)
    || (p.method === 'card' ? !!p.cardNo?.trim() : p.method === 'upi' ? !!p.upiTransactionId?.trim() : true));
  const splitRemaining  = +(billGrand - splitTotal).toFixed(2);

  // Receipt
  const [receiptPayload, setReceiptPayload] = useState(null);

  // Cancel KOT — mandatory remark
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelRemark, setCancelRemark] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadPending = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchRoomServicePending();
      setOrders(Array.isArray(data) ? data : []);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadPending(); }, [loadPending]);

  const handleOpenBilling = (order) => {
    setBillingOrder(order);
    setPaymentMethod(hasHotelModule ? 'room' : 'cash');
    setBankTransferBankName(''); setBankTransferUtrId('');
    setUpiTransactionId('');     setUpiApp('');
    setCardNo('');               setCardUtrId('');
    setDiscountType('percent');  setDiscountValue(''); setAppliedDiscount(null);
    setGuestPhone('');           setDiscountReason('');
    setIsSplit(false);
    setSplitPayments(hasHotelModule
      ? [{ method: 'room', amount: '' }, { method: 'cash', amount: '' }]
      : [{ method: 'cash', amount: '' }, { method: 'card', amount: '' }]);
    autoFilledRef.current = new Set();
    // Bill number (fixed 2026-08-12, brain.md §62) — no longer drawn here on dialog-open. Drawing
    // eagerly burned a real number off the shared sequence every time this panel was opened, even
    // if billing was never completed (staff closes the dialog, or just browsing pending orders),
    // producing permanent gaps in the Billing Register (e.g. SLGRES/26/3065-3069 skipped entirely
    // — confirmed via direct DB check: no PosTransaction, void or otherwise, ever existed for those
    // numbers). Now mirrors ProcessPaymentDialog.jsx's ensureBillNo() — only drawn lazily, the
    // first time a preview/print/confirm actually needs one.
    setBillNo('');
    // Pre-fill from whatever staff picked in OrderPanel while adding items (Order.roomServiceBillMode,
    // 2026-08-10) — still just a starting point, changeable via the toggle below before confirming.
    const initialMode = order?.roomServiceBillMode === 'bar' ? 'bar' : 'dine';
    setBillSequenceType(initialMode);
    setPreviewOpen(false);
  };
  const handleCloseBilling = () => setBillingOrder(null);

  // Draws a bill number off the shared sequence the FIRST time a real bill is about to be
  // generated for this order (Estimate/Final Bill preview, or Confirm & Print) — never on dialog
  // open or on the Bar/Dine toggle by itself. Reuses `billNo` state if one was already drawn this
  // billing session instead of drawing again, so re-opening the preview doesn't burn a second
  // number. Mirrors ProcessPaymentDialog.jsx's ensureBillNo() exactly (agent.md §3 — reuse the
  // established pattern rather than inventing a new one).
  const ensureBillNo = async () => {
    if (billNo) return billNo;
    try {
      const no = await fetchNextBillNo({ isBar: billSequenceType === 'bar' });
      setBillNo(no);
      return no;
    } catch {
      return '';
    }
  };

  // Add Item (2026-08-10) — lets staff add/remove items on this room-service order right from the
  // billing panel, instead of only being able to bill whatever was already ordered earlier. Reuses
  // KotItemsEditor (built earlier today for Cancel/Transfer KOT's own item editor) and the same
  // updateOrder(id, {items}) REST call useRestaurantFloor.js's addItemToOrder/updateItemQuantity
  // ultimately dispatch — this panel doesn't use that hook (it manages orders independently), so
  // it calls the plain API function directly instead. Tax/VAT split (billVatAmount/billGstBaseAmt
  // above) and the bill-sequence toggle both already derive from billingOrder.items on every
  // render, so a newly-added item is correctly taxed/reflected automatically — no separate
  // Dine/Bar tagging needed here, that's already per-item via each menu item's own category
  // (isBarItem above), same as every existing item on the order.
  const syncBillingOrder = (updated) => {
    setBillingOrder(updated);
    setOrders((prev) => prev.map((o) => ((o._id || o.id) === (updated._id || updated.id) ? updated : o)));
  };

  const handleAddItemToBillingOrder = async (itemId) => {
    if (!billingOrder) return;
    const nextItems = (billingOrder.items || []).map((it) => ({ ...it }));
    const found = nextItems.find((it) => it.itemId === itemId && !it.selectedUom && !it.rateLabel && !isHappyHourLine(it));
    if (found) found.quantity += 1;
    else {
      const menuItem = menuItemsCatalog.find((entry) => entry.id === itemId);
      nextItems.push({
        itemId,
        name: menuItem?.name || 'Item',
        quantity: 1,
        unitPrice: menuItem?.price || 0,
        prepTimeLabel: menuItem?.prepTimeLabel || menuItem?.prepTime || '',
        status: 'pending'
      });
    }
    const updated = await updateOrder(billingOrder._id || billingOrder.id, { items: serializeOrderItems(nextItems, menuItemsCatalog) });
    syncBillingOrder(updated);
  };

  const handleQuantityChangeForBillingOrder = async (cartKey, delta) => {
    if (!billingOrder) return;
    const nextItems = (billingOrder.items || [])
      .map((it) => {
        const key = orderLineKey(it);
        return key === cartKey ? { ...it, quantity: it.quantity + delta } : it;
      })
      .filter((it) => it.quantity > 0);
    const updated = await updateOrder(billingOrder._id || billingOrder.id, { items: serializeOrderItems(nextItems, menuItemsCatalog) });
    syncBillingOrder(updated);
  };

  // Switches which counter (dine vs bar) the next ensureBillNo() draw will use. If no number has
  // been drawn yet for this billing session, that's all this does — no fetch, no burned number,
  // just changing which sequence the eventual lazy draw reads from. If a number WAS already drawn
  // under the old sequence (staff already opened Estimate/Final Bill preview before toggling), that
  // number is already shown/printed under the wrong sequence and must be replaced — this is the one
  // case where a fetch here is unavoidable, same as before 2026-08-12's fix.
  const handleBillSequenceTypeChange = (newType) => {
    if (!newType || newType === billSequenceType) return;
    setBillSequenceType(newType);
    if (billNo) {
      fetchNextBillNo({ isBar: newType === 'bar' }).then(setBillNo).catch(() => {});
    }
  };

  const handleApplyDiscount = () => {
    const val = parseFloat(discountValue);
    if (!val || val <= 0) return;
    if (discountType === 'percent' && val > 100) return;
    setAppliedDiscount({ type: discountType, value: val });
    setDiscountValue('');
  };

  // Mirrors ProcessPaymentDialog.jsx's updateSplit: auto-fills the single remaining empty leg
  // with whatever's left of the grand total, so staff don't have to do the subtraction by hand.
  const updateSplit = (idx, field, value) =>
    setSplitPayments((prev) => {
      let base = prev;
      if (field === 'method' && value === 'room') {
        base = base.map((p, i) => (i !== idx && p.method === 'room' ? { ...p, method: 'cash' } : p));
      }
      if (field === 'amount') {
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
          const remaining = +(billGrand - filledSum).toFixed(2);
          if (remaining > 0) {
            autoFilledRef.current = new Set([emptyIdx[0]]);
            return updated.map((p, i) => (i === emptyIdx[0] ? { ...p, amount: String(remaining) } : p));
          }
        }
      }
      return updated;
    });

  // Fetch the linked booking's Guest/Stay Details whenever the order being billed changes — needed
  // for the printed bill's hotel-style header (see stayDetails state comment above). Cleared when
  // there's no hotelBookingId (shouldn't happen in this room-service-only panel, but defensive) or
  // when the fetch fails, so the print falls back to the plain Room No. line instead of stale data.
  useEffect(() => {
    const bookingId = billingOrder?.hotelBookingId;
    if (!bookingId) { setStayDetails(null); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const booking = await fetchBookingById(bookingId);
        if (cancelled || !booking) return;
        const arrival = booking.arrivalDate ? new Date(booking.arrivalDate) : null;
        const departure = booking.departureDate ? new Date(booking.departureDate) : null;
        const nights = arrival && departure ? Math.max(1, Math.round((departure - arrival) / 86400000)) : null;
        setStayDetails({
          phone: booking.phone || '',
          address: booking.address || '',
          companyName: booking.companyName || '',
          gstin: booking.gstin || '',
          arrivalDate: booking.arrivalDate || '',
          arrivalTime: booking.arrivalTime || '',
          departureDate: booking.departureDate || '',
          departureTime: booking.departureTime || '',
          nights,
          pax: booking.pax || null,
        });
      } catch {
        if (!cancelled) setStayDetails(null);
      }
    })();
    return () => { cancelled = true; };
  }, [billingOrder?.hotelBookingId]);

  // Print items in the shared shape every builder in this codebase expects (name/quantity/price/lineTotal).
  // Excludes cancelled items (2026-09-16 fix, agent.md) — a per-item cancel (Edit KOT's individual
  // cancel, or any other path) must never still appear on the printed bill/estimate; matches the
  // established convention every other billing-items derivation in the app already follows (see
  // RestaurantTablesPOSModule.jsx's activeBillingItems: `.filter(item => item.status !== 'cancelled')`).
  const buildRsPrintItems = () =>
    (billingOrder?.items || [])
      .filter((it) => it.status !== 'cancelled')
      .map((it) => ({
        name: it.name,
        quantity: it.quantity,
        price: it.unitPrice || 0,
        lineTotal: (it.unitPrice || 0) * (it.quantity || 1),
        ...happyHourFields(it),
      }));

  // Shared print config for both Estimate and Final Bill — mirrors ProcessPaymentDialog.jsx's
  // buildPrintConfig() exactly (same field names/shape consumed by buildThermalReceiptHtml /
  // printReceiptInBrowser), so this order's receipt looks and prints the same way as every other
  // bill in the app instead of the previous bespoke A4-only HTML popup.
  const buildRsPrintConfig = () => ({
    tableName: `Room ${billingOrder?.hotelRoomNumber || '—'}`,
    orderNoLabel: billingOrder?.orderNo || '',
    orderTypeLabel: 'ROOM SERVICE',
    receiptLabel: billNo,
    dateStr: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    timeStr: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    items: buildRsPrintItems(),
    subtotal: billSubtotal,
    taxAmount: billTax,
    taxLabel: billTaxes.label,
    // Bar/Dine tax split (2026-08-10) — undefined-when-zero mirrors ProcessPaymentDialog.jsx's own
    // convention (agent.md §8) so buildThermalReceiptHtml never prints a phantom ₹0.00 VAT/CGST/
    // SGST line for a bill that doesn't actually have that component.
    cgstAmount: billCgstAmount > 0 ? billCgstAmount : undefined,
    sgstAmount: billSgstAmount > 0 ? billSgstAmount : undefined,
    vatAmount: billVatAmount > 0 ? billVatAmount : undefined,
    discountAmount: billDiscAmt,
    discountLabel,
    grandTotal: billGrandExact,
    grandTotalRounded: billGrand,
    roundOff: billRoundOff,
    isPaid: false,
    customerName: billingOrder?.hotelGuestName || '',
    gstRegistered: !!(printConfig?.gstRegistered),
    restaurant: withAbsoluteLogo(printConfig) || undefined,
    roomNumber: billingOrder?.hotelRoomNumber || '',
    stayDetails,
  });

  // Reprint KOT (2026-09-16, agent.md, new feature) — lets staff reprint a pending room service
  // order's kitchen ticket straight from this list, without opening the Make Bill dialog. Opens
  // the shared BillReceiptDialog preview (Thermal/A4 toggle + real Print button routed through
  // printReceiptInBrowser) instead of firing straight through the print
  // pipeline — same on-screen-preview-first UX as the established Final Bill preview below
  // (handlePrintFinalBill/previewOpen), just for receiptType 'latest-kot'. Takes the row's own
  // `order` directly (not the Make Bill dialog's `billingOrder` state) since this is a per-row
  // list action.
  const [reprintKotOrder, setReprintKotOrder] = useState(null);
  const handleReprintKot = (order) => setReprintKotOrder(order);

  // Edit KOT (2026-09-16, agent.md, new feature) — lets staff fix a pending room-service order's
  // items/quantities directly from this list, without needing to open Make Bill first (that dialog
  // already got its own inline editor on 2026-08-10 — see handleAddItemToBillingOrder/
  // handleQuantityChangeForBillingOrder above — this is the exact same mechanism, just exposed as
  // its own row action + dialog so an edit doesn't require starting the billing flow at all).
  // Mirrors those two functions 1:1, operating on `editKotOrder` instead of `billingOrder`.
  const [editKotOrder, setEditKotOrder] = useState(null);
  const syncEditKotOrder = (updated) => {
    setEditKotOrder(updated);
    setOrders((prev) => prev.map((o) => ((o._id || o.id) === (updated._id || updated.id) ? updated : o)));
  };
  const handleAddItemToEditKotOrder = async (itemId) => {
    if (!editKotOrder) return;
    const nextItems = (editKotOrder.items || []).map((it) => ({ ...it }));
    const found = nextItems.find((it) => it.itemId === itemId && !it.selectedUom && !it.rateLabel && !isHappyHourLine(it));
    if (found) found.quantity += 1;
    else {
      const menuItem = menuItemsCatalog.find((entry) => entry.id === itemId);
      nextItems.push({
        itemId,
        name: menuItem?.name || 'Item',
        quantity: 1,
        unitPrice: menuItem?.price || 0,
        prepTimeLabel: menuItem?.prepTimeLabel || menuItem?.prepTime || '',
        status: 'pending'
      });
    }
    const updated = await updateOrder(editKotOrder._id || editKotOrder.id, { items: serializeOrderItems(nextItems, menuItemsCatalog) });
    syncEditKotOrder(updated);
  };
  // Individual item cancel (2026-09-16, agent.md — reverted the +/- quantity stepper per explicit
  // request: "don't do it +/-, we want individual cancel KOT") — mirrors OrderPanel.jsx's own
  // Single Item Cancel flow exactly: CancelItemDialog collects a mandatory reason (+ optional
  // print-notice), then the same server action (cancelOrderItem) every other cancel-one-item path
  // in the app uses. Passing onCancelItem to KotItemsEditor below replaces its qty +/- stepper
  // with a per-row cancel icon (KotItemsEditor's own behavior, see its "Stepper vs. action icon"
  // comment) — nothing else to change there.
  const [cancelItemTarget, setCancelItemTarget] = useState(null);
  const handleConfirmCancelItem = async (reason, printNotice) => {
    if (!editKotOrder || !cancelItemTarget) return;
    const itemId = cancelItemTarget.id || cancelItemTarget._id;
    let updated;
    try {
      updated = await cancelOrderItem(editKotOrder._id || editKotOrder.id, itemId, reason);
    } catch (err) {
      // Left uncaught on purpose (same convention as handleConfirmCancel above) — CancelItemDialog's
      // own try/finally skips its close-on-success step when onConfirm rejects, so the dialog stays
      // open for another attempt instead of silently closing on a failed cancel.
      console.error('RS item cancel failed', err);
      throw err;
    }
    syncEditKotOrder(updated);
    if (printNotice) {
      const now = new Date();
      printCancelledItemNotice({
        kotStation: cancelItemTarget.isOpenItem
          ? cancelItemTarget.kotStation
          : menuItemsCatalog.find((entry) => entry.id === (cancelItemTarget.itemId || cancelItemTarget.menuItem))?.kotStation,
        tableName: `Room ${editKotOrder.hotelRoomNumber || '—'}`,
        orderNoLabel: editKotOrder.orderNo || '',
        itemName: cancelItemTarget.name || '',
        quantity: cancelItemTarget.quantity || 1,
        reason,
        cancelledBy: user?.name || '',
        dateStr: now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        restaurant: withAbsoluteLogo(printConfig) || undefined,
      });
    }
  };

  // Estimate Bill — fires straight through the browser print (printReceiptInBrowser), exactly like ProcessPaymentDialog.jsx's own handlePrintEstimate. No on-screen preview, same
  // as that established convention.
  const handlePrintEstimate = () => {
    printReceiptInBrowser({ ...buildRsPrintConfig(), receiptType: 'estimate' });
  };

  // Final Bill — opens the shared BillReceiptDialog preview (Thermal/A4 toggle + real Print
  // button routed through printReceiptInBrowser), exactly like ProcessPaymentDialog.jsx's
  // handlePrintFinalBill (2026-07-27 fix — this used to be a bare window.open() of hand-built
  // HTML with no printer/format choice at all). Draws the bill number here (2026-08-12) via
  // ensureBillNo — the first point a real number is actually needed — instead of on dialog-open.
  const handlePrintFinalBill = async () => {
    await ensureBillNo();
    setPreviewOpen(true);
  };

  const handleConfirmPayment = async () => {
    if (!billingOrder) return;
    setBillingLoading(true);
    try {
      // billRawSubtotal/billDiscAmt/billSubtotal/billTax/billGrand(Exact) are derived from
      // billingOrder + appliedDiscount at component scope (see above) — always current for this
      // open dialog. billGrand is the rounded-to-rupee amount actually collected/split; the
      // receipt is given the exact figure so it prints its own matching Round Off line.
      const subtotal   = billSubtotal;
      const taxAmount  = billTax;
      const grandTotal = billGrand;
      const cleanSplitPayments = isSplit
        ? splitPayments.filter((p) => parseFloat(p.amount) > 0).map((p) => ({
            method: p.method,
            amount: parseFloat(p.amount) || 0,
            upiTransactionId: p.upiTransactionId || '',
            upiApp: p.upiApp || '',
            cardNo: p.cardNo || '',
            cardUtrId: p.cardUtrId || '',
          }))
        : [];
      const isWholeRoom = !isSplit && paymentMethod === 'room';

      // Reuses billNo if Estimate/Final Bill preview already drew one this session; otherwise
      // draws it now — this is often the very first draw, since 2026-08-12 no longer fetches
      // eagerly on dialog-open or on the Bar/Dine toggle (brain.md §62).
      const finalBillNo = await ensureBillNo();

      const result = await checkoutOrder(billingOrder._id || billingOrder.id, {
        paymentMethod: isSplit ? 'split' : paymentMethod,
        splitPayments: cleanSplitPayments,
        billNo: finalBillNo,
        subtotal,
        taxAmount,
        grandTotal,
        roundOff: billRoundOff,
        discountAmount: billDiscAmt,
        discountType: 'general',
        discountReason: billDiscAmt > 0 ? discountReason.trim() : '',
        postToRoom:      isSplit ? hasSplitRoomLeg : isWholeRoom,
        roomPostAmount:  isSplit
          ? (hasSplitRoomLeg ? (parseFloat(splitRoomLeg.amount) || 0) : 0)
          : (isWholeRoom ? grandTotal : 0),
        hotelBookingId:  billingOrder.hotelBookingId  || null,
        hotelRoomNumber: billingOrder.hotelRoomNumber || '',
        hotelGuestName:  billingOrder.hotelGuestName  || '',
        custName:        billingOrder.hotelGuestName  || '',
        customerPhone:   billDiscAmt > 0 ? guestPhone.trim() : '',
        bankTransferDetails: isBankTransferMode
          ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() }
          : {},
        upiDetails: isUpiMode && (upiTransactionId.trim() || upiApp)
          ? { transactionId: upiTransactionId.trim(), app: upiApp }
          : {},
        cardDetails: isCardMode && (cardNo.trim() || cardUtrId.trim())
          ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() }
          : {},
      });

      setReceiptPayload({
        order: billingOrder,
        // Snapshotted here (not read live off `stayDetails` state by the receipt dialog below) —
        // billingOrder/stayDetails both get cleared shortly after checkout completes, before this
        // "Receipt after payment" dialog even opens, so reading the live state there would always
        // see null.
        stayDetails,
        paymentMethod: isSplit ? 'split' : paymentMethod,
        splitPayments: cleanSplitPayments,
        subtotal,
        taxAmount,
        // Bar/Dine tax split (2026-08-10) — stored directly here instead of re-derived as
        // taxAmount/2 downstream (that halving assumed every bill's tax was pure GST, which is
        // exactly the bug this fix corrects).
        cgstAmount: billCgstAmount,
        sgstAmount: billSgstAmount,
        vatAmount: billVatAmount,
        grandTotal: billGrandExact,
        discountAmount: billDiscAmt,
        discountLabel,
        billNo: result?.billNo || result?.receiptNo || finalBillNo || '',
        bankTransferDetails: isBankTransferMode
          ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() }
          : null,
        upiDetails: isUpiMode
          ? { transactionId: upiTransactionId.trim(), app: upiApp }
          : null,
        cardDetails: isCardMode
          ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() }
          : null,
      });

      setBillingOrder(null);
      await loadPending();
    } catch (err) {
      console.error('RS checkout failed', err);
    } finally {
      setBillingLoading(false);
    }
  };

  const handleOpenCancel = (order) => { setCancelTarget(order); setCancelRemark(''); };
  const handleCloseCancel = () => { setCancelTarget(null); setCancelRemark(''); };

  const handleConfirmCancel = async () => {
    const remark = cancelRemark.trim();
    if (!cancelTarget || !remark) return;
    setCancelling(true);
    try {
      await cancelOrder(cancelTarget._id || cancelTarget.id, { remark });
      handleCloseCancel();
      await loadPending();
    } catch (err) {
      console.error('RS cancel failed', err);
    } finally {
      setCancelling(false);
    }
  };

  if (!loading && !orders.length && !receiptPayload) return null;

  // Bar/Dine tax split (2026-08-10) — same formula as the per-row table above, applied per order
  // for this trigger-card aggregate badge.
  const grandTotals = orders.reduce((sum, o) => {
    const s = Number(o.totalAmount) || 0;
    const { tax } = computeRestaurantTax(taxLines(o, menuItemsCatalog), s, menuItemsCatalog, gstRegistered, vatRegistered);
    return sum + s + Math.round(tax);
  }, 0);

  return (
    <>
      {/* ── Compact trigger card in drawer ── */}
      <Box
        onClick={() => { loadPending(); setReportOpen(true); }}
        sx={{
          mt: 2,
          borderRadius: 2.5,
          background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
          px: 2,
          py: 1.5,
          cursor: 'pointer',
          boxShadow: '0 4px 16px rgba(21,101,192,0.28)',
          transition: 'box-shadow 0.2s',
          '&:hover': { boxShadow: '0 6px 22px rgba(21,101,192,0.38)' }
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <HotelRoundedIcon sx={{ fontSize: 18, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                Room Service Bill Pending
              </Typography>
              <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', mt: 0.2 }}>
                {loading
                  ? 'Loading…'
                  : `${orders.length} order${orders.length !== 1 ? 's' : ''} awaiting settlement`}
              </Typography>
            </Box>
          </Stack>
          <ChevronRightRoundedIcon sx={{ color: 'rgba(255,255,255,0.7)', fontSize: 22 }} />
        </Stack>
      </Box>

      {/* ── Full Report Dialog ── */}
      <Dialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        fullWidth
        maxWidth="lg"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        {/* Header */}
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <HotelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                    Room Service Bill Pending Report
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {orders.length} order{orders.length !== 1 ? 's' : ''} awaiting settlement
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={1}>
                <IconButton
                  size="small"
                  onClick={() => loadPending()}
                  disabled={loading}
                  sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
                >
                  {loading ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <RefreshRoundedIcon fontSize="small" />}
                </IconButton>
                <IconButton
                  size="small"
                  onClick={() => setReportOpen(false)}
                  sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
                >
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: 0, bgcolor: '#f5f7fa' }}>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow sx={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #1565c0 100%)' }}>
                  <TableCell sx={{ ...HEAD_SX, width: 48 }}>S.No.</TableCell>
                  <TableCell sx={HEAD_SX}>Date</TableCell>
                  <TableCell sx={HEAD_SX}>KOT No.</TableCell>
                  <TableCell sx={HEAD_SX}>Waiter Name</TableCell>
                  <TableCell sx={HEAD_SX}>Guest Name</TableCell>
                  <TableCell sx={HEAD_SX}>Room No.</TableCell>
                  <TableCell align="right" sx={HEAD_SX}>Amount</TableCell>
                  <TableCell align="center" sx={HEAD_SX}>Status</TableCell>
                  <TableCell align="center" sx={HEAD_SX}>Action</TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {orders.length === 0 && !loading && (
                  <TableRow>
                    <TableCell colSpan={9} align="center" sx={{ py: 6, color: 'text.secondary', fontSize: 13 }}>
                      No pending room service orders
                    </TableCell>
                  </TableRow>
                )}
                {orders.map((order, idx) => {
                  const date = new Date(order.startedAt || order.createdAt);
                  const dateLabel = date.toLocaleDateString('en-IN', { day: '2-digit', month: 'numeric', year: 'numeric' });
                  const kotNo     = order.orderNo || `KOT/${String(order._id || '').slice(-6)}`;
                  const waiter    = order.waiter?.name || order.waiterName || '—';
                  const guest     = order.hotelGuestName || '—';
                  const roomNo    = order.hotelRoomNumber || '—';
                  const subtotal  = Number(order.totalAmount) || 0;
                  const tax       = Math.round(computeRestaurantTax(taxLines(order, menuItemsCatalog), subtotal, menuItemsCatalog, gstRegistered, vatRegistered).tax);
                  const grand     = subtotal + tax;
                  const isEven    = idx % 2 === 0;

                  return (
                    <TableRow
                      key={order._id || order.id}
                      sx={{
                        bgcolor: isEven ? '#fff' : 'rgba(21,101,192,0.03)',
                        '&:hover': { bgcolor: 'rgba(21,101,192,0.07)' },
                        transition: 'background 0.15s'
                      }}
                    >
                      <TableCell sx={{ ...CELL_SX, color: 'text.secondary', fontWeight: 600 }}>{idx + 1}</TableCell>
                      <TableCell sx={CELL_SX}>{dateLabel}</TableCell>
                      <TableCell sx={{ ...CELL_SX, fontWeight: 700, color: '#1565c0' }}>{kotNo}</TableCell>
                      <TableCell sx={CELL_SX}>{waiter}</TableCell>
                      <TableCell sx={{ ...CELL_SX, fontWeight: 600 }}>{guest}</TableCell>
                      <TableCell sx={{ ...CELL_SX, fontWeight: 700 }}>{roomNo}</TableCell>
                      <TableCell align="right" sx={{ ...CELL_SX, fontWeight: 700 }}>{formatCurrency(grand)}</TableCell>
                      <TableCell align="center" sx={CELL_SX}>
                        <Chip
                          label="Bill Pending"
                          size="small"
                          sx={{
                            bgcolor: 'rgba(245,158,11,0.12)',
                            color: '#d97706',
                            fontWeight: 700,
                            fontSize: 11,
                            border: '1px solid rgba(245,158,11,0.3)'
                          }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={CELL_SX}>
                        <Stack direction="row" spacing={0.75} justifyContent="center" alignItems="center">
                          <Tooltip title={canBillSettle ? '' : 'You do not have permission to generate/settle bills'}>
                            <span>
                              <Button
                                size="small"
                                variant="contained"
                                onClick={() => handleOpenBilling(order)}
                                disabled={!canBillSettle}
                                startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: '13px !important' }} />}
                                sx={{
                                  fontSize: 11, fontWeight: 700, py: 0.5, px: 1.5,
                                  borderRadius: 1.5, textTransform: 'none', whiteSpace: 'nowrap',
                                  background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
                                  '&:hover': { background: 'linear-gradient(135deg, #0d47a1 0%, #1565c0 100%)' }
                                }}
                              >
                                Make Bill
                              </Button>
                            </span>
                          </Tooltip>
                          <Tooltip title="Edit KOT">
                            <IconButton
                              size="small"
                              onClick={() => setEditKotOrder(order)}
                              sx={{ color: '#7c3aed', border: '1px solid rgba(124,58,237,0.3)', borderRadius: 1.5 }}
                            >
                              <EditRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Reprint KOT">
                            <IconButton
                              size="small"
                              onClick={() => handleReprintKot(order)}
                              sx={{ color: '#1565c0', border: '1px solid rgba(21,101,192,0.3)', borderRadius: 1.5 }}
                            >
                              <LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Cancel KOT">
                            <IconButton
                              size="small"
                              onClick={() => handleOpenCancel(order)}
                              sx={{ color: '#c62828', border: '1px solid rgba(198,40,40,0.3)', borderRadius: 1.5 }}
                            >
                              <CancelRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}

                {/* Totals row */}
                {orders.length > 0 && (
                  <TableRow sx={{ bgcolor: 'rgba(21,101,192,0.07)', borderTop: '2px solid rgba(21,101,192,0.25)' }}>
                    <TableCell colSpan={6} sx={{ ...CELL_SX, fontWeight: 800, fontSize: 13, color: '#1565c0', borderBottom: 'none' }}>
                      TOTALS
                    </TableCell>
                    <TableCell align="right" sx={{ ...CELL_SX, fontWeight: 800, fontSize: 13, color: '#1565c0', borderBottom: 'none' }}>
                      {formatCurrency(grandTotals)}
                    </TableCell>
                    <TableCell colSpan={2} sx={{ borderBottom: 'none' }} />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button onClick={() => setReportOpen(false)} color="secondary" sx={{ borderRadius: 2 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Payment Dialog ── */}
      {billingOrder && (() => {
        return (
          <Dialog
            open
            onClose={handleCloseBilling}
            fullWidth
            maxWidth="xs"
            fullScreen={isMobile}
            PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
          >
            <DialogTitle sx={{ p: 0 }}>
              <Box sx={{ background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)', px: 3, py: 2.5 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                      <ReceiptLongRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                    </Box>
                    <Box>
                      <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Process Payment</Typography>
                      <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', mt: 0.2 }}>
                        Room {billingOrder.hotelRoomNumber || '—'} · {billingOrder.hotelGuestName || ''}
                      </Typography>
                    </Box>
                  </Stack>
                  <IconButton size="small" onClick={handleCloseBilling} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                    <CloseRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Box>
            </DialogTitle>

            <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
              <Stack spacing={2}>
                {/* Print options */}
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="outlined"
                    size="small"
                    fullWidth
                    startIcon={<LocalPrintshopRoundedIcon />}
                    onClick={handlePrintEstimate}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, borderColor: 'rgba(21,101,192,0.45)', color: '#1565c0', '&:hover': { bgcolor: 'rgba(21,101,192,0.06)' } }}
                  >
                    Estimate Bill
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    fullWidth
                    startIcon={<LocalPrintshopRoundedIcon />}
                    onClick={handlePrintFinalBill}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, borderColor: 'rgba(21,101,192,0.45)', color: '#1565c0', '&:hover': { bgcolor: 'rgba(21,101,192,0.06)' } }}
                  >
                    Final Bill
                  </Button>
                </Stack>

                {/* Dine/Bar bill-sequence choice (2026-08-10) — only shown when the tenant has
                    Separate Bar Bill Sequence turned on (Super Admin); otherwise the choice would
                    have no visible effect. A room-service bill can mix Dine and Bar items in one
                    order, so this is a manual staff pick, not auto-detected from item mix
                    (confirmed with user) — tax itself (CGST/SGST/VAT above) always splits
                    correctly per item regardless of this choice. */}
                {separateBarBillSequenceEnabled && (
                  <Stack direction="row" alignItems="center" spacing={1.5} sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 1.5, border: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', flexShrink: 0 }}>
                      Bill Sequence
                    </Typography>
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      value={billSequenceType}
                      onChange={(_, val) => handleBillSequenceTypeChange(val)}
                      sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                        border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}
                    >
                      <ToggleButton value="dine">Dine</ToggleButton>
                      <ToggleButton value="bar">Bar</ToggleButton>
                    </ToggleButtonGroup>
                  </Stack>
                )}

                {/* Order summary — editable (2026-08-10): reuses KotItemsEditor so staff can add
                    items or adjust quantities right here before billing, not just view them. */}
                <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#1565c0', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' }}>
                    Order Summary
                  </Typography>
                  <Divider sx={{ my: 1 }} />
                  <KotItemsEditor
                    order={billingOrder}
                    menuItemsCatalog={menuItemsCatalog}
                    onAddItem={handleAddItemToBillingOrder}
                    onQuantityChange={handleQuantityChangeForBillingOrder}
                  />
                  <Divider sx={{ my: 1 }} />
                  <Stack spacing={0.4}>
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" color="text.secondary">Subtotal</Typography>
                      <Typography variant="caption" fontWeight={600}>{formatCurrency(billRawSubtotal)}</Typography>
                    </Stack>
                    {billDiscAmt > 0 && (
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption" sx={{ color: '#16A34A' }}>{discountLabel}</Typography>
                        <Typography variant="caption" fontWeight={600} sx={{ color: '#16A34A' }}>
                          -{formatCurrency(billDiscAmt)}
                        </Typography>
                      </Stack>
                    )}
                    {billGstBaseAmt > 0 && (
                      <>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography variant="caption" color="text.secondary">CGST{halfRateSuffix(billTaxes.label)}</Typography>
                          <Typography variant="caption" fontWeight={600}>{formatCurrency(billCgstAmount)}</Typography>
                        </Stack>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography variant="caption" color="text.secondary">SGST{halfRateSuffix(billTaxes.label)}</Typography>
                          <Typography variant="caption" fontWeight={600}>{formatCurrency(billSgstAmount)}</Typography>
                        </Stack>
                      </>
                    )}
                    {/* Bar/Dine tax split (2026-08-10) — VAT row, only when this bill actually has
                        a bar-item portion taxed at VAT. */}
                    {billVatAmount > 0 && (
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption" color="text.secondary">{vatRowLabel(billTaxes.label)}</Typography>
                        <Typography variant="caption" fontWeight={600}>{formatCurrency(billVatAmount)}</Typography>
                      </Stack>
                    )}
                    <Divider sx={{ my: 0.5 }} />
                    <Stack direction="row" justifyContent="space-between">
                      <Typography sx={{ fontWeight: 800, color: '#1565c0', fontSize: 14 }}>Grand Total</Typography>
                      <Typography sx={{ fontWeight: 800, color: '#1565c0', fontSize: 14 }}>
                        {hasRoundOff ? formatCurrency(billGrandExact) : formatCurrency(billGrand)}
                      </Typography>
                    </Stack>
                    {hasRoundOff && (
                      <>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography variant="caption" color="text.secondary">Round Off</Typography>
                          <Typography variant="caption" fontWeight={600}>
                            {billRoundOff > 0 ? '+' : ''}{formatCurrency(billRoundOff)}
                          </Typography>
                        </Stack>
                        <Divider sx={{ my: 0.5 }} />
                        <Stack direction="row" justifyContent="space-between">
                          <Typography sx={{ fontWeight: 800, color: '#1565c0', fontSize: 14 }}>Net Payable</Typography>
                          <Typography sx={{ fontWeight: 800, color: '#1565c0', fontSize: 14 }}>{formatCurrency(billGrand)}</Typography>
                        </Stack>
                      </>
                    )}
                  </Stack>
                </Box>

                {/* Discount */}
                <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#1565c0', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' }}>
                      Discount
                    </Typography>
                    {appliedDiscount && (
                      <Button size="small" color="error" onClick={() => setAppliedDiscount(null)} sx={{ minWidth: 0, py: 0, fontSize: 11, textTransform: 'none' }}>
                        Remove
                      </Button>
                    )}
                  </Stack>
                  {appliedDiscount ? (
                    <Typography variant="body2" sx={{ mt: 0.5, color: '#16A34A', fontWeight: 700 }}>
                      {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}% off` : `${formatCurrency(appliedDiscount.value)} flat off`}
                      {' '}(-{formatCurrency(billDiscAmt)})
                    </Typography>
                  ) : (
                    <Stack spacing={1} sx={{ mt: 1 }}>
                      <Stack direction="row" spacing={1}>
                        <Button size="small" variant={discountType === 'percent' ? 'contained' : 'outlined'}
                          onClick={() => setDiscountType('percent')} sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>
                          % Percent
                        </Button>
                        <Button size="small" variant={discountType === 'flat' ? 'contained' : 'outlined'}
                          onClick={() => setDiscountType('flat')} sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>
                          ₹ Flat
                        </Button>
                      </Stack>
                      <Stack direction="row" spacing={1}>
                        <TextField size="small" fullWidth type="number"
                          placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 50'}
                          value={discountValue} onChange={(e) => setDiscountValue(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleApplyDiscount()}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        <Button variant="contained" color="success" onClick={handleApplyDiscount}
                          disabled={!discountValue || parseFloat(discountValue) <= 0}
                          sx={{ px: 2, borderRadius: 2, textTransform: 'none', flexShrink: 0 }}>
                          Apply
                        </Button>
                      </Stack>
                    </Stack>
                  )}
                </Box>

                {/* Discount Reason Mandatory (2026-08-06, agent.md) — Phone + Reason required once
                    a discount has been applied and the tenant has this feature turned on. Guest
                    name isn't asked here since it's already known (billingOrder.hotelGuestName). */}
                {discountMandatoryActive && (
                  <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid rgba(220,38,38,0.18)' }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: '#dc2626', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' }}>
                      Required — Discount Applied
                    </Typography>
                    <Stack spacing={1.25} sx={{ mt: 1 }}>
                      <TextField
                        size="small"
                        fullWidth
                        placeholder="Guest Phone Number"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        error={!guestPhone.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      />
                      <TextField
                        size="small"
                        fullWidth
                        multiline
                        minRows={2}
                        placeholder="Reason for Discount"
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        error={!discountReason.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      />
                    </Stack>
                  </Box>
                )}

                {/* Split Payment toggle */}
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>Split Payment</Typography>
                    <Typography variant="caption" color="text.secondary">Collect from multiple sources</Typography>
                  </Box>
                  <Switch checked={isSplit} onChange={(e) => setIsSplit(e.target.checked)} color="warning" />
                </Stack>

                {!isSplit ? (
                  <>
                    {/* Payment method */}
                    <Box>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                        Payment Method
                      </Typography>
                      <FormControl fullWidth size="small">
                        <Select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          sx={{ bgcolor: '#fff', borderRadius: 2 }}
                        >
                          {PAYMENT_METHODS.filter((m) => m.value !== 'room' || hasHotelModule).map((m) => (
                            <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>

                    {/* Bank Transfer details — required */}
                    {isBankTransferMode && (
                      <Stack spacing={1.5}>
                        <TextField size="small" fullWidth label="Bank Name *" value={bankTransferBankName}
                          onChange={(e) => setBankTransferBankName(e.target.value)} error={!bankTransferBankName.trim()}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        <TextField size="small" fullWidth label="UTR ID *" value={bankTransferUtrId}
                          onChange={(e) => setBankTransferUtrId(e.target.value)} error={!bankTransferUtrId.trim()}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      </Stack>
                    )}

                    {/* UPI details — Transaction ID mandatory only when tenant has Card/UPI Details Mandatory on */}
                    {isUpiMode && (
                      <Stack spacing={1.5}>
                        <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={upiTransactionId}
                          onChange={(e) => setUpiTransactionId(e.target.value)}
                          error={cardUpiDetailsMandatory && !upiTransactionId.trim()}
                          helperText={cardUpiDetailsMandatory && !upiTransactionId.trim() ? 'Required' : ''}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        <TextField size="small" fullWidth select label="Payment App (optional)" value={upiApp}
                          onChange={(e) => setUpiApp(e.target.value)}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                          <MenuItem value="">—</MenuItem>
                          {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                        </TextField>
                      </Stack>
                    )}

                    {/* Card details — Card No. mandatory only when tenant has Card/UPI Details Mandatory on */}
                    {isCardMode && (
                      <Stack spacing={1.5}>
                        <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={cardNo}
                          onChange={(e) => setCardNo(e.target.value)}
                          error={cardUpiDetailsMandatory && !cardNo.trim()}
                          helperText={cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        <TextField size="small" fullWidth label="UTR ID (optional)" value={cardUtrId}
                          onChange={(e) => setCardUtrId(e.target.value)}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      </Stack>
                    )}
                  </>
                ) : (
                  <Stack spacing={1.5}>
                    {splitPayments.map((sp, idx) => (
                      <Stack key={idx} spacing={1} sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={sp.method}
                            onChange={(_, val) => { if (val) updateSplit(idx, 'method', val); }}
                            sx={{
                              flexWrap: 'wrap',
                              '& .MuiToggleButton-root': {
                                textTransform: 'none',
                                borderRadius: '8px !important',
                                border: '1px solid rgba(148,163,184,0.28) !important',
                                px: 1.2, fontWeight: 600, fontSize: 11
                              }
                            }}
                          >
                            {SPLIT_LEG_METHODS.filter((m) => m.value !== 'room' || hasHotelModule).map((m) => (
                              <ToggleButton key={m.value} value={m.value}>{m.label}</ToggleButton>
                            ))}
                          </ToggleButtonGroup>
                          {splitPayments.length > 2 && (
                            <IconButton size="small" onClick={() => setSplitPayments((prev) => prev.filter((_, i) => i !== idx))} sx={{ color: '#c62828' }}>
                              <CloseRoundedIcon sx={{ fontSize: 14 }} />
                            </IconButton>
                          )}
                        </Stack>
                        <TextField size="small" fullWidth type="number" label={`Amount ${idx + 1}`} value={sp.amount}
                          onChange={(e) => updateSplit(idx, 'amount', e.target.value)}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        {sp.method === 'upi' && (
                          <Stack spacing={1}>
                            <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} error={cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()} value={sp.upiTransactionId || ''}
                              onChange={(e) => updateSplit(idx, 'upiTransactionId', e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                            <TextField size="small" fullWidth select label="Payment App (optional)" value={sp.upiApp || ''}
                              onChange={(e) => updateSplit(idx, 'upiApp', e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                              <MenuItem value="">—</MenuItem>
                              {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                            </TextField>
                          </Stack>
                        )}
                        {sp.method === 'card' && (
                          <Stack spacing={1}>
                            <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} error={cardUpiDetailsMandatory && !sp.cardNo?.trim()} value={sp.cardNo || ''}
                              onChange={(e) => updateSplit(idx, 'cardNo', e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                            <TextField size="small" fullWidth label="UTR ID (optional)" value={sp.cardUtrId || ''}
                              onChange={(e) => updateSplit(idx, 'cardUtrId', e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                          </Stack>
                        )}
                      </Stack>
                    ))}
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => setSplitPayments((prev) => [...prev, { method: 'cash', amount: '' }])}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, alignSelf: 'flex-start' }}
                    >
                      + Add Split
                    </Button>
                    <Box sx={{
                      p: 1.5, borderRadius: 2.5,
                      bgcolor: Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.08)' : 'rgba(245,158,11,0.08)',
                      border: `1px solid ${Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.25)' : 'rgba(245,158,11,0.3)'}`
                    }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="body2" fontWeight={700}>
                          {Math.abs(splitRemaining) < 1 ? 'Balanced ✓' : 'Remaining'}
                        </Typography>
                        <Typography variant="body2" fontWeight={800} sx={{ color: Math.abs(splitRemaining) < 1 ? '#16A34A' : '#d97706' }}>
                          {Math.abs(splitRemaining) < 1 ? formatCurrency(0) : formatCurrency(splitRemaining)}
                        </Typography>
                      </Stack>
                    </Box>
                  </Stack>
                )}
              </Stack>
            </DialogContent>

            <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
              <Button color="secondary" onClick={handleCloseBilling} sx={{ borderRadius: 2 }} disabled={billingLoading}>
                Cancel
              </Button>
              <Button
                variant="contained"
                onClick={handleConfirmPayment}
                disabled={billingLoading || (isBankTransferMode && !bankTransferValid) || (isCardMode && !cardValid) || (isUpiMode && !upiValid) || (isSplit && (Math.abs(splitRemaining) >= 1 || !splitDetailsValid || !splitPayments.some((p) => parseFloat(p.amount) > 0))) || !discountMandatoryValid}
                startIcon={billingLoading ? <CircularProgress size={14} color="inherit" /> : <ReceiptLongRoundedIcon />}
                sx={{
                  borderRadius: 2,
                  px: 3,
                  background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
                  '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
                }}
              >
                {billingLoading ? 'Processing…' : 'Confirm & Print'}
              </Button>
            </DialogActions>
          </Dialog>
        );
      })()}

      {/* ── Final Bill preview — shared BillReceiptDialog (Thermal/A4 toggle + real print
          pipeline), same component/props ProcessPaymentDialog.jsx's handlePrintFinalBill uses.
          2026-07-27 fix: this used to be a bare window.open() with no printer/format choice. ── */}
      {billingOrder && (
        <BillReceiptDialog
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          orderItems={buildRsPrintItems()}
          orderType="room-service"
          orderNo={billingOrder.orderNo || ''}
          isPaid={false}
          receiptType="bill"
          receiptLabel={billNo}
          discountAmount={billDiscAmt}
          discountLabel={discountLabel}
          subtotalOverride={billSubtotal}
          taxOverride={billTax}
          cgstAmount={billCgstAmount > 0 ? billCgstAmount : undefined}
          sgstAmount={billSgstAmount > 0 ? billSgstAmount : undefined}
          vatAmount={billVatAmount}
          grandTotalOverride={billGrandExact}
          customerName={billingOrder.hotelGuestName || ''}
          roomNumber={billingOrder.hotelRoomNumber || ''}
          stayDetails={stayDetails}
        />
      )}

      {/* ── Reprint KOT preview — same shared BillReceiptDialog, receiptType 'latest-kot' so it
          renders as a Kitchen Order Ticket (no pricing) with the "*** REPRINT ***" stamp every
          other reprint path in the app uses. ── */}
      {reprintKotOrder && (
        <BillReceiptDialog
          open={Boolean(reprintKotOrder)}
          ticketSource={{ orderIds: [reprintKotOrder.id || reprintKotOrder._id] }}
          onClose={() => setReprintKotOrder(null)}
          onAfterPrint={() => setReprintKotOrder(null)}
          orderItems={(reprintKotOrder.items || [])
            .filter((it) => it.status !== 'cancelled')
            .map((it) => ({
              name: it.name,
              quantity: it.quantity,
              price: it.unitPrice || 0,
              lineTotal: (it.unitPrice || 0) * (it.quantity || 1),
              note: it.notes || '',
            }))}
          orderType="room-service"
          orderNo={reprintKotOrder.orderNo || ''}
          isPaid={false}
          receiptType="latest-kot"
          customerName={reprintKotOrder.hotelGuestName || ''}
          waiterName={reprintKotOrder.waiter?.name || reprintKotOrder.waiterName || ''}
          roomNumber={reprintKotOrder.hotelRoomNumber || ''}
        />
      )}

      {/* ── Edit KOT — reuses KotItemsEditor, same mechanism as the Make Bill dialog's inline
          editor above (handleAddItemToBillingOrder/handleQuantityChangeForBillingOrder), just
          exposed as its own row action so staff can fix items without starting the billing flow. ── */}
      {editKotOrder && (
        <Dialog
          open
          onClose={() => setEditKotOrder(null)}
          fullWidth
          maxWidth="sm"
          fullScreen={isMobile}
          PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
        >
          <DialogTitle sx={{ p: 0 }}>
            <Box sx={{ background: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)', px: 3, py: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                    <EditRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Edit KOT</Typography>
                    <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', mt: 0.2 }}>
                      {editKotOrder.orderNo || `KOT/${String(editKotOrder._id || '').slice(-6)}`} · Room {editKotOrder.hotelRoomNumber || '—'}
                    </Typography>
                  </Box>
                </Stack>
                <IconButton size="small" onClick={() => setEditKotOrder(null)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Box>
          </DialogTitle>

          <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
            <KotItemsEditor
              order={editKotOrder}
              menuItemsCatalog={menuItemsCatalog}
              onAddItem={handleAddItemToEditKotOrder}
              // No qty +/- here by design — onCancelItem below makes KotItemsEditor replace the
              // stepper with a per-row cancel icon instead (see its own "Stepper vs. action icon"
              // comment). onQuantityChange is still required by its PropTypes but never reachable
              // from this UI.
              onQuantityChange={() => {}}
              onCancelItem={(item) => setCancelItemTarget(item)}
            />
          </DialogContent>

          <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
            <Button onClick={() => setEditKotOrder(null)} variant="contained" sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)' }}>
              Done
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {/* ── Cancel Item Dialog (Single Item Cancel) — same shared component/mandatory-reason flow
          OrderPanel.jsx's own item list uses. ── */}
      <CancelItemDialog
        open={Boolean(cancelItemTarget)}
        onClose={() => setCancelItemTarget(null)}
        item={cancelItemTarget}
        onConfirm={handleConfirmCancelItem}
      />

      {/* ── Cancel KOT — mandatory remark ── */}
      {cancelTarget && (
        <Dialog
          open
          onClose={cancelling ? undefined : handleCloseCancel}
          fullWidth
          maxWidth="xs"
          fullScreen={isMobile}
          PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
        >
          <DialogTitle sx={{ p: 0 }}>
            <Box sx={{ background: 'linear-gradient(135deg, #b71c1c 0%, #e53935 100%)', px: 3, py: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                    <CancelRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Cancel KOT</Typography>
                    <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', mt: 0.2 }}>
                      {cancelTarget.orderNo || `KOT/${String(cancelTarget._id || '').slice(-6)}`} · Room {cancelTarget.hotelRoomNumber || '—'}
                    </Typography>
                  </Box>
                </Stack>
                <IconButton size="small" onClick={handleCloseCancel} disabled={cancelling} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Box>
          </DialogTitle>

          <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Cancellation *</Typography>
            <TextField
              fullWidth
              multiline
              minRows={2}
              autoFocus
              placeholder="Enter reason for cancelling this KOT…"
              value={cancelRemark}
              onChange={(e) => setCancelRemark(e.target.value)}
              sx={{ mt: 0.75, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </DialogContent>

          <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
            <Button color="secondary" onClick={handleCloseCancel} sx={{ borderRadius: 2 }} disabled={cancelling}>
              Close
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleConfirmCancel}
              disabled={cancelling || !cancelRemark.trim()}
              startIcon={cancelling ? <CircularProgress size={14} color="inherit" /> : <CancelRoundedIcon />}
              sx={{ borderRadius: 2, px: 3 }}
            >
              {cancelling ? 'Cancelling…' : 'Confirm Cancel'}
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {/* ── Receipt after payment ── */}
      {receiptPayload && (
        <BillReceiptDialog
          open={Boolean(receiptPayload)}
          onClose={() => setReceiptPayload(null)}
          onAfterPrint={() => setReceiptPayload(null)}
          orderItems={(receiptPayload.order?.items || [])
            .filter((item) => item.status !== 'cancelled')
            .map((item) => ({
              itemId: item.itemId,
              category: item.category,
              name: item.name,
              quantity: item.quantity,
              price: item.unitPrice || 0,
              lineTotal: (item.unitPrice || 0) * (item.quantity || 1),
            }))}
          orderType="room-service"
          orderNo={receiptPayload.order?.orderNo || ''}
          isPaid={receiptPayload.paymentMethod !== 'btc' && receiptPayload.paymentMethod !== 'room'}
          receiptType={
            receiptPayload.paymentMethod === 'btc'  ? 'due' :
            receiptPayload.paymentMethod === 'room' ? 'bill' : 'paid'
          }
          paymentMethod={receiptPayload.paymentMethod}
          splitPayments={receiptPayload.splitPayments}
          discountAmount={receiptPayload.discountAmount}
          discountLabel={receiptPayload.discountLabel}
          bankTransferDetails={receiptPayload.bankTransferDetails}
          upiDetails={receiptPayload.upiDetails}
          cardDetails={receiptPayload.cardDetails}
          customerName={receiptPayload.order?.hotelGuestName || ''}
          waiterName={receiptPayload.order?.waiter?.name || receiptPayload.order?.waiterName || ''}
          receiptLabel={receiptPayload.billNo}
          taxOverride={receiptPayload.taxAmount}
          cgstAmount={receiptPayload.cgstAmount > 0 ? receiptPayload.cgstAmount : undefined}
          sgstAmount={receiptPayload.sgstAmount > 0 ? receiptPayload.sgstAmount : undefined}
          vatAmount={receiptPayload.vatAmount}
          grandTotalOverride={receiptPayload.grandTotal}
          roomNumber={receiptPayload.order?.hotelRoomNumber || ''}
          stayDetails={receiptPayload.stayDetails}
        />
      )}
    </>
  );
}
