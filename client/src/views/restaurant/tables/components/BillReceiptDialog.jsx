import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'store';
import { openSnackbar } from 'store/slices/snackbar';
import { fetchTicketSlips } from '../ticketPrint';
import { splitSlips, useTicketSplit } from '../useTicketSplit';
import TicketPreviews from './TicketPreviews';
import { expandCombosForKot, mergeKotLines } from '../comboKot';
import mergeBillLines from '../mergeBillLines';
import { billTotals, grossAmount, itemDiscountTotal, shownNote } from '../itemDiscount';
import { endLine, headerLines } from '../receiptHeader';
import { LOGO_SIZES, logoSizeOf } from '../receiptLogo';

import { formatINRPlainDecimal } from '../../../../utils/currency';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import Tooltip from '@mui/material/Tooltip';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import useAuth from '../../../../hooks/useAuth';
import { computeRestaurantTax, halfRateSuffix, vatRowLabel } from '../restaurantTax';
import { attachSectionBill, sectionBillEnabled } from '../sectionBill';
import SectionBillPreview from './SectionBillPreview';
import { fetchKotNumber } from '../../../../api/kotNumber';
import { needsBrowserPrint } from '../../printing/agentPrint';
import { buildThermalReceiptHtml, printReceiptsInBrowser, printReceiptInBrowser, printA4ReceiptInBrowser, printA4ReceiptsInBrowser, paymentMethodPrintLabel, RESTAURANT_INFO, withAbsoluteLogo, happyHourNote, happyHourSavings } from '../utils';

function DashedDivider() {
  return <Box sx={{ borderTop: '1px dashed rgba(0,0,0,0.25)', my: 1.5 }} />;
}

export default function BillReceiptDialog({
  open,
  onClose,
  onAfterPrint = null,
  onBillSendPreferenceChange = null,
  table = null,
  orderItems = [],
  orderType = 'dine-in',
  orderNo = '0001',
  isPaid = false,
  paymentMethod = 'Cash',
  splitPayments = [],
  bankTransferDetails = null,
  upiDetails = null,
  cardDetails = null,
  customerName = '',
  customerPhone = '',
  waiterName = '',
  pax = 0,
  receiptType = 'kot',
  mergedTableNames = [],
  companyBillDetails = null,
  receiptLabel = '',
  discountAmount = 0,
  discountLabel = 'Discount',
  subtotalOverride = undefined,
  taxOverride = undefined,
  vatAmount = 0,
  cgstAmount,
  sgstAmount,
  grandTotalOverride = undefined,
  payableOverride = undefined,
  sectionRoundOff = false,
  roomNumber = '',
  stayDetails,
  whiteBillMode = false,
  ncMode = false,
  // Original/Duplicate Bill Watermark (2026-11-29, Tenant.billCopyMarkEnabled) — whether THIS
  // bill's paper copy has already gone out once before, right now, as far as the caller knows:
  // the table's transient `billPrinted` flag for a pre-checkout Bill Preview, or the settled
  // PosTransaction's own `billCopyPrinted` for a post-checkout/reprint receipt. This dialog has no
  // way to know that on its own — every caller that wants the stamp must pass it in.
  billAlreadyPrinted = false,
  onPrinted = null,
  // Compact KOT: { running } from this table's second KOT; callers without tables leave it out.
  kotRound = null,
  // Separate KOT / BOT (Tenant.botEnabled): { orderIds } or an unsaved cart { draftKey, items, ... }.
  ticketSource = null
}) {
  const { refreshUser, printConfig, user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // Entered By (2026-09-02) — the logged-in staff member printing this KOT right now. Sourced
  // straight from this dialog's own useAuth() rather than threaded down as a prop, since every
  // caller of this dialog (fresh Send KOT, PrintKotDialog's reprint) already runs in an
  // authenticated session — no parent needs to know about this field at all.
  const enteredByName = user?.name || '';
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  const kotShortNameEnabled = !!(printConfig?.kotShortNameEnabled);
  const comboEnabled = !!(printConfig?.comboEnabled);
  const menuItems = useSelector((state) => state.restaurant.menuItems);
  const dispatch = useDispatch();
  const ticketed = !!(printConfig?.botEnabled && ticketSource);
  // A kitchen ticket lists what is inside each combo. Bills keep the combo as one line.
  const toKotLines = (lines, options) => {
    const merged = mergeKotLines(lines);
    return comboEnabled ? expandCombosForKot(merged, menuItems || [], options) : merged;
  };
  const hideHsnOnBillEnabled = !!(printConfig?.hideHsnOnBillEnabled);
  const R = withAbsoluteLogo(printConfig) || RESTAURANT_INFO;
  const [headerLoading, setHeaderLoading] = useState(false);
  // Print-time toggle (2026-07-13) — thermal (80mm) vs a full-page A4 tax-invoice-style bill.
  // Both print through a browser popup. Defaults to thermal so existing behavior is unchanged unless staff opts in.
  // Not offered for KOT copies — A4 is a customer-bill format, not a kitchen ticket.
  const [printMode, setPrintMode] = useState('thermal');
  // Print 2 copies (2026-08-08, extended to all bill types 2026-09-10) — not offered for KOT
  // tickets. Defaults off so existing behavior is unchanged.
  const [printTwoCopies, setPrintTwoCopies] = useState(false);
  // Guards the Print button against a double-click/double-tap firing handlePrint twice — each
  // call schedules its own onAfterPrint (checkout) 500ms later, so two clicks meant two checkout
  // requests for the same billNo, the second always rejected with a 409 by the server's duplicate
  // guard (posController.js checkoutOrder). The parent's paidReceiptHandledRef only catches
  // onClose+onAfterPrint racing each other for a SINGLE print; it never saw a second click at all
  // since printing/onAfterPrint isn't itself guarded here. Reset whenever the dialog (re)opens.
  const [printLocked, setPrintLocked] = useState(false);
  // Flips a beat after printLocked so the button reads "Printed" (checkmark, still disabled)
  // instead of spinning forever — printLocked itself stays true for the rest of this dialog's
  // life (see above), so an unconditional CircularProgress made an already-finished print look
  // like it was still stuck loading. Purely cosmetic; does not affect the printLocked guard.
  const [printCompleted, setPrintCompleted] = useState(false);
  // Manual WhatsApp/Email send-on-print (2026-11-16) — opt-in per bill, checked at the moment
  // Print is clicked, not auto-sent. Only offered on the real Bill Preview (not KOT/White/NC).
  const [sendWaOnPrint, setSendWaOnPrint] = useState(false);
  const [sendEmailOnPrint, setSendEmailOnPrint] = useState(false);
  const [emailOnPrint, setEmailOnPrint] = useState('');

  // Every time the dialog opens, refresh company details from the server.
  // This ensures the header is always up-to-date even if Redux has stale data.
  useEffect(() => {
    if (!open) return;
    setPrintLocked(false);
    setPrintCompleted(false);
    setPrintTwoCopies(false);
    setSendWaOnPrint(false);
    setSendEmailOnPrint(false);
    setEmailOnPrint('');
    setHeaderLoading(true);
    refreshUser()
      .catch(() => {})
      .finally(() => setHeaderLoading(false));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolvedReceiptType = receiptType || (isPaid ? 'paid' : 'kot');
  // Day-wise KOT number shown in the preview: a reprint's own number, or the next one for a new KOT.
  // Reading it draws nothing; the number is taken when Print is pressed.
  const kotKeys = String(orderNo || '').split(', ').filter(Boolean);
  const [dayKotNo, setDayKotNo] = useState('');
  useEffect(() => {
    setDayKotNo('');
    if (ticketed || !open || !['kot', 'latest-kot'].includes(resolvedReceiptType) || !printConfig?.compactKotDaySerialEnabled) return undefined;
    let cancelled = false;
    fetchKotNumber({ keys: kotKeys, fresh: resolvedReceiptType === 'kot', peek: true })
      .then((no) => {
        if (!cancelled) setDayKotNo(no);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, resolvedReceiptType, orderNo, printConfig?.compactKotDaySerialEnabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const ticketSplit = useTicketSplit(open && ticketed && ['kot', 'latest-kot'].includes(resolvedReceiptType), orderItems);
  const isKotOnly = resolvedReceiptType === 'kot';
  const isBillPreview = resolvedReceiptType === 'bill';
  const isDue = resolvedReceiptType === 'due';
  // Post to Room — money not collected yet (it's posted to the guest's room folio, collectable
  // at hotel checkout), so it must NOT read "PAID" like an actual cash/card/UPI settlement.
  // Distinct from `isDue` (BTC/company billing) since it's a different concept — guaranteed
  // collectable at checkout, not an open company-billing balance. Bug fixed 2026-07-05: this
  // used to be treated identically to a real payment (isPaid=true), so a Bar (or any) order
  // posted to a room showed a green "PAID" receipt before the guest had actually paid anything.
  const isPosted = resolvedReceiptType === 'posted' || paymentMethod === 'room';
  // Final dine-in receipt (2026-11-16) — the "Payment Receipt"/"BTC Due Bill"/"Posted to Room"
  // dialog shown after payment is confirmed. For dine-in orders this is where the actual checkout
  // (generateBill) fires, same as the Bill Preview above — so the manual WhatsApp/Email
  // send-on-print checkboxes belong here too. Not shown for other order types: their checkout
  // already ran earlier (RestaurantTablesPOSModule.jsx's onConfirm), before this dialog even
  // opens, so a checkbox here couldn't do anything.
  const isFinalDineInReceipt = orderType === 'dine-in' && (resolvedReceiptType === 'paid' || isDue || isPosted);
  const isWhite = whiteBillMode === true;
  // NC (Non-Chargeable) bill (2026-07-10) — same price-less mechanism as White Bill, recorded in
  // NC Report instead of Billing Register (see OrderPanel.jsx's NC tag / ProcessPaymentDialog.jsx).
  const isNc = ncMode === true;
  // Price/tax/HSN are hidden for KOT copies AND for the White Bill / NC preview. 'latest-kot'
  // (KOT Reprint) is excluded too (2026-10-01) — it isn't isKotOnly (that flag also controls A4/
  // toggle behaviour, which a reprint must keep), but its preview must still be price-less.
  const showPricing = !isKotOnly && resolvedReceiptType !== 'latest-kot' && !isWhite && !isNc;
  // Original/Duplicate Bill Watermark (2026-11-29, user request, Tenant.billCopyMarkEnabled) —
  // same gate as Payment QR etc. above: a genuine priced final bill only (bill/paid/due/posted),
  // never KOT, White or NC. Label is just text here; the caller still owns flipping its own
  // `billAlreadyPrinted` signal to true after this print (see each call site's own comment).
  const billCopyMarkEnabled = !!(printConfig?.billCopyMarkEnabled);
  const billCopyLabel = (billCopyMarkEnabled && showPricing) ? (billAlreadyPrinted ? 'DUPLICATE' : 'ORIGINAL') : '';
  // Never trust table?.name/code without a real table?.id (2026-09-16, agent.md) — this dialog has
  // been reached by three separate call sites this session (fresh KOT print, Make Bill, a KOT
  // reprint dialog) that could each pass RestaurantTablesPOSModule.jsx's placeholder table object
  // (`{ id: '', name: 'Select Table' }`, used when no real dine-in table is selected/resolved yet)
  // instead of catching it themselves — every caller-side guard added so far only closed one hole
  // at a time. Centralizing the check here means no FUTURE caller can leak it either: an id-less
  // table object is treated as "no table", not "a table named Select Table".
  const hasRealTable = Boolean(table?.id);
  const tableDisplay =
    mergedTableNames && mergedTableNames.length > 0
      ? [hasRealTable ? table?.name : null, ...mergedTableNames].filter(Boolean).join('+')
      : (hasRealTable ? table?.name : '') || '';
  const computedSubtotal = orderItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const subtotal = Number.isFinite(subtotalOverride) ? subtotalOverride : computedSubtotal;
  // Used when the caller passes no tax (the direct "Print Bill" button), and for the tax label.
  const itemTaxes = computeRestaurantTax(
    orderItems.map((i) => ({ itemId: i.itemId, category: i.category, amount: i.lineTotal })),
    subtotal,
    menuItems,
    gstRegistered,
    vatRegistered
  );
  const { label: taxLabel, splitGst } = itemTaxes;
  const computedTaxAmount = Math.round(itemTaxes.tax);
  const gstAmount = Number.isFinite(taxOverride) ? taxOverride : computedTaxAmount;
  const grandTotal = Number.isFinite(grandTotalOverride) ? grandTotalOverride : subtotal + gstAmount - (discountAmount || 0);
  // With each section rounded on its own, the payable is not the rounded total, so it is passed in.
  const grandTotalRounded = Number.isFinite(payableOverride) ? payableOverride : Math.round(grandTotal);
  const roundOff = grandTotalRounded - grandTotal;
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  // Build a short, clean order number for display.
  // New orders: already "ORD-T5/001" format — show as-is.
  // Old long format "ORD-1746488123456-742" — shorten to "ORD-T5/XXXX" using table code + last 4 chars.
  const orderNoLabel = (() => {
    const raw = orderNo || '0001';
    // If already in the new short format (contains "/"), display directly
    if (raw.includes('/')) return `#${raw}`;
    // If it's the old long timestamp format, build a short label — same hasRealTable guard as
    // tableDisplay above, so a fabricated fallback orderNo never gets dressed up with the
    // placeholder table's name/code either (was producing "#ORD-SelectTable/xxxx").
    const tablePrefix = String((hasRealTable ? table?.code || table?.name : '') || '').trim().replace(/\s+/g, '') || 'ORD';
    const suffix = raw.replace(/[^0-9]/g, '').slice(-4) || raw.slice(-4);
    return `#ORD-${tablePrefix}/${suffix}`;
  })();
  const orderTypeLabel =
    orderType === 'dine-in' ? 'DINE-IN' : orderType === 'bar' ? 'BAR' : orderType === 'take-away' ? 'TAKE AWAY' : orderType === 'room-service' ? 'ROOM SERVICE' : 'DELIVERY';
  const titleLabel = isDue ? 'BTC Due Bill' : isPosted ? 'Posted to Room' : isPaid ? 'Payment Receipt' : isWhite ? 'White Bill' : isNc ? 'Non-Chargeable Bill' : isBillPreview ? 'Print Bill' : ticketed ? 'KOT / BOT' : 'KOT';

  const buildPrintPayload = () => {
    const now = new Date();
    const pDateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const pTimeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    return {
      tableName: tableDisplay || orderTypeLabel,
      orderNoLabel,
      orderTypeLabel,
      dateStr: pDateStr,
      timeStr: pTimeStr,
      items: orderItems,
      subtotal,
      taxAmount: gstAmount,
      taxLabel,
      gstRegistered,
      ...(vatAmount > 0  && { vatAmount }),
      ...(gstRegistered
        ? cgstAmount > 0 ? { cgstAmount, sgstAmount: sgstAmount || cgstAmount } : splitGst && !vatAmount && gstAmount > 0 ? { cgstAmount: gstAmount / 2, sgstAmount: gstAmount / 2 } : {}
        : {}),
      discountAmount: discountAmount || 0,
      discountLabel: discountLabel || 'Discount',
      grandTotal,
      grandTotalRounded,
      roundOff,
      sectionRoundOff,
      isPaid,
      receiptType: resolvedReceiptType,
      companyBillDetails,
      customerName,
      customerPhone,
      waiterName,
      pax,
      paymentMethod,
      splitPayments,
      bankTransferDetails,
      upiDetails,
      cardDetails,
      receiptLabel,
      ...(roomNumber ? { roomNumber } : {}),
      // Guest/Stay Details (2026-09-03, agent.md) — only set by Room Service's hotel-booking-
      // linked bill; every other order type never passes this prop, so buildA4PageHtml falls back
      // to its original BILL DETAILS section unchanged. Not read by the A4-only path directly —
      // buildA4PageHtml itself decides what to render — it just needs to survive onto the payload.
      ...(stayDetails ? { stayDetails } : {}),
      kotShortNameEnabled,
      hideHsnOnBillEnabled,
      enteredByName,
      ...(printConfig?.compactKotEnabled
        ? {
            compactKot: true,
            compactKotNo: printConfig?.compactKotDaySerialEnabled && !ticketed ? dayKotNo || '…' : orderNoLabel,
            kotRunning: !!kotRound?.running
          }
        : {}),
      paymentQrEnabled,
      paymentQrDataUri,
      paymentQrData: paymentQrDataUri ? upiString : '',
      reviewQrEnabled,
      reviewQrImage,
      reviewQrLinkEnabled,
      reviewQrLinkDataUri,
      reviewQrLinkData: reviewQrLinkDataUri ? reviewQrLink : '',
      ...(billCopyLabel ? { billCopyLabel } : {}),
      restaurant: withAbsoluteLogo(printConfig) || undefined,
    };
  };

  // A4 is never used for KOT copies (isKotOnly), even if printMode was left on 'a4' from a
  // previous non-KOT use of this same dialog instance — the A4 template is a customer-bill
  // format only and the toggle itself is hidden whenever isKotOnly is true (see DialogActions).
  const useA4 = printMode === 'a4' && !isKotOnly;

  // Covers both a fresh KOT ('kot') and a KOT reprint ('latest-kot' — see PrintKotDialog.jsx) —
  // matches buildThermalReceiptHtml's own broader `isKot` definition in utils.js, since both
  // print a kitchen ticket through the same physical print-agent pipeline.
  const isKotPrint = resolvedReceiptType === 'kot' || resolvedReceiptType === 'latest-kot';

  // Payment QR (2026-09-02) — a live upi://pay intent QR encoding the exact bill amount, generated
  // client-side (QRCode.toDataURL, browser-compatible build of the same `qrcode` package the
  // server already uses for e-invoice QRs) since this dialog's browser/A4 print paths run with no
  // server round-trip at print time. Regenerated whenever the amount/config changes — never
  // cached/stored, so it's always correct even if the UPI ID or total changes mid-session. Only
  // where money is actually still owed — never on an already-paid receipt, KOT, White Bill, or
  // Estimate (agent.md §8: absent, not just visually hidden, when it doesn't apply).
  const paymentQrEnabled = !!(printConfig?.paymentQrEnabled);
  const paymentUpiId = (printConfig?.paymentUpiId || '').trim();
  const reviewQrEnabled = !!(printConfig?.reviewQrEnabled);
  const reviewQrImage = withAbsoluteLogo(printConfig)?.reviewQrImage || '';
  // Review QR — link method (2026-09-02): independent of the uploaded-image method above — both
  // switches can be on together, and when both are on BOTH QR codes show (agent.md §8 only
  // requires an OFF feature be absent, not that two simultaneously-ON methods collapse into one).
  const reviewQrLinkEnabled = !!(printConfig?.reviewQrLinkEnabled);
  const reviewQrLink = (printConfig?.reviewQrLink || '').trim();
  const [paymentQrDataUri, setPaymentQrDataUri] = useState('');
  const [reviewQrLinkDataUri, setReviewQrLinkDataUri] = useState('');
  const showPaymentQr = paymentQrEnabled && !!paymentUpiId && !isPaid && !isKotPrint && !isWhite && resolvedReceiptType !== 'estimate';
  const showReviewQr = reviewQrEnabled && !!reviewQrImage && isPaid;
  const showReviewQrLink = reviewQrLinkEnabled && !!reviewQrLink && isPaid;

  const payeeName = printConfig?.name || RESTAURANT_INFO.name || 'Restaurant';
  const upiString = `upi://pay?pa=${encodeURIComponent(paymentUpiId)}&pn=${encodeURIComponent(payeeName)}&am=${Number(grandTotalRounded || 0).toFixed(2)}&cu=INR`;

  useEffect(() => {
    if (!showPaymentQr) { setPaymentQrDataUri(''); return; }
    let cancelled = false;
    QRCode.toDataURL(upiString, { errorCorrectionLevel: 'M', margin: 1, width: 220 })
      .then((uri) => { if (!cancelled) setPaymentQrDataUri(uri); })
      .catch(() => { if (!cancelled) setPaymentQrDataUri(''); });
    return () => { cancelled = true; };
  }, [showPaymentQr, paymentUpiId, grandTotalRounded, printConfig?.name]);

  useEffect(() => {
    if (!showReviewQrLink) { setReviewQrLinkDataUri(''); return; }
    let cancelled = false;
    QRCode.toDataURL(reviewQrLink, { errorCorrectionLevel: 'M', margin: 1, width: 220 })
      .then((uri) => { if (!cancelled) setReviewQrLinkDataUri(uri); })
      .catch(() => { if (!cancelled) setReviewQrLinkDataUri(''); });
    return () => { cancelled = true; };
  }, [showReviewQrLink, reviewQrLink]);

  // Section-wise Bill (Tenant.sectionBillEnabled, 2026-11-28) — when the switch is on and the bill
  // fits (see ../sectionBill.js), the preview shows the section layout the print will use. Stays
  // null otherwise, and the normal preview below is shown unchanged. A4 keeps the normal layout.
  const [sectionPreview, setSectionPreview] = useState(null);
  const sectionPreviewKey = open && showPricing && sectionBillEnabled()
    ? JSON.stringify([resolvedReceiptType, subtotal, discountAmount, grandTotal, grandTotalRounded, sectionRoundOff, orderItems.map((i) => [i.itemId, i.quantity, i.lineTotal])])
    : '';
  useEffect(() => {
    if (!sectionPreviewKey) { setSectionPreview(null); return; }
    let cancelled = false;
    attachSectionBill(buildPrintPayload()).then((config) => { if (!cancelled) setSectionPreview(config?.sectionBill || null); });
    return () => { cancelled = true; };
  }, [sectionPreviewKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const showSectionPreview = Boolean(sectionPreview) && !useA4;

  // KOT print — through the browser this is one ticket with every item, each combo listed once. With a
  // Print Agent it is split by Print Station (printing/printPlan.js), using stationItems, where each
  // combo part sits under its own station.
  // Food prints as a KOT and drinks as a BOT, each a numbered document. If the numbers cannot be
  // fetched, one ordinary kitchen ticket prints instead: the kitchen is never held up.
  const printTicketed = (payload) => {
    // Opened now, inside the click, because the documents come from the server.
    const win = needsBrowserPrint(payload) ? window.open('', '_blank', 'width=360,height=700') : null;
    win?.document.write('<p style="font:14px sans-serif;text-align:center;margin-top:40px">Preparing KOT / BOT…</p>');
    const notes = Object.fromEntries((payload.items || []).filter((item) => item.note).map((item) => [item.itemId, item.note]));
    return fetchTicketSlips(payload, ticketSource, { reprint: resolvedReceiptType === 'latest-kot', notes })
      .then((slips) => {
        if (!slips.length) throw new Error('Nothing to print');
        return printReceiptsInBrowser(slips, win);
      })
      .catch((err) => {
        console.error('[Print] KOT / BOT not received:', err);
        dispatch(
          openSnackbar({
            open: true,
            message: ticketSplit
              ? 'KOT / BOT numbers could not be fetched. Printed without numbers.'
              : 'KOT / BOT numbers could not be fetched. Printed as one kitchen ticket.',
            variant: 'alert',
            alert: { color: 'warning' },
            severity: 'warning',
            close: true
          })
        );
        const unnumbered = splitSlips(payload, ticketSplit);
        return printReceiptsInBrowser(unnumbered.length ? unnumbered : [{ ...payload, items: toKotLines(payload.items || []) }], win);
      });
  };

  const printKot = (kotPayload) => {
    if (ticketed) return printTicketed({ ...kotPayload, restaurant: kotPayload.restaurant || R });
    const payload = {
      ...kotPayload,
      items: toKotLines(kotPayload.items || []),
      ...(comboEnabled && { stationItems: toKotLines(kotPayload.items || [], { splitByStation: true }) }),
      restaurant: kotPayload.restaurant || R
    };
    if (!payload.compactKot || !printConfig?.compactKotDaySerialEnabled) return printReceiptInBrowser(payload);
    // The window is opened now, inside the click, because the number comes from the server. If the
    // server cannot give one, the ticket still prints, with the order number: the kitchen is never held up.
    // No window when a Print Agent takes the whole ticket.
    const win = needsBrowserPrint(payload) ? window.open('', '_blank', 'width=360,height=700') : null;
    return fetchKotNumber({ keys: kotKeys, fresh: resolvedReceiptType === 'kot' })
      .catch((err) => {
        console.error('[Print] KOT number not received:', err);
        return '';
      })
      .then((no) => printReceiptsInBrowser([{ ...payload, compactKotNo: no || payload.orderNoLabel }], win));
  };

  // Guarantees the button always leaves its spinner state, even when the print call below throws
  // (bad printer config, a popup the OS/Electron refused to open, malformed payload data, etc.) —
  // without this, an uncaught throw here aborted the function before reaching the
  // onAfterPrint/setPrintCompleted lines, leaving printLocked=true forever with no recovery
  // (the button spins indefinitely — reported 2026-09-22, "bill print not printing, loading
  // continuously"). Logs to console so the actual cause is still visible in DevTools.
  const finishPrint = (fn) => {
    try {
      fn();
    } catch (err) {
      console.error('[Print] failed:', err);
    }
    if (onAfterPrint) window.setTimeout(onAfterPrint, 500);
    window.setTimeout(() => setPrintCompleted(true), 700);
  };

  const handlePrint = () => {
    if (printLocked) return;
    setPrintLocked(true);
    // Fires only for a real print, unlike onAfterPrint which some callers share with onClose.
    onPrinted?.();
    // Hand the manual send choice to the parent BEFORE the checkout fires (500ms later via
    // onAfterPrint) — the parent reads this synchronously-set value when it builds the checkout
    // payload, so it must land before that timer runs. Gated to the two receipt types that
    // actually render these checkboxes (isBillPreview / isFinalDineInReceipt) — every OTHER
    // receipt type (KOT, White Bill, NC, a non-dine-in Payment Receipt whose checkout already
    // ran) has no UI for this and must never silently overwrite the parent's ref with defaults.
    if (onBillSendPreferenceChange && (isBillPreview || isFinalDineInReceipt)) {
      onBillSendPreferenceChange({
        sendWhatsapp: sendWaOnPrint,
        sendEmail: sendEmailOnPrint,
        email: emailOnPrint.trim(),
      });
    }
    finishPrint(() => {
      // A4 + 2 copies (2026-09-10, agent.md, revised) — one PDF/print job with both copies as
      // separate pages, via the same multi-receipt builder Split Bill's "Print All" already uses
      // (printA4ReceiptsInBrowser), instead of two independent print jobs/PDF files.
      if (useA4 && printTwoCopies) {
        printA4ReceiptsInBrowser([buildPrintPayload(), buildPrintPayload()]);
      } else if (useA4) {
        printA4ReceiptInBrowser(buildPrintPayload());
      } else if (isKotPrint) {
        printKot(buildPrintPayload());
      } else {
        // Print 2 copies, thermal — both copies go into ONE browser print job (one receipt per
        // page): a second popup from the same click would be blocked. Never for KOT (isKotPrint),
        // which printTwoCopies can't even be set true for (checkbox is hidden then).
        printReceiptInBrowser(buildPrintPayload(), { copies: printTwoCopies ? 2 : 1 });
      }
    });
  };

  // Prints through the same browser thermal print as a normal bill, or the A4 layout when A4 mode
  // is selected.
  const handleWhiteBill = () => {
    if (printLocked) return;
    setPrintLocked(true);
    finishPrint(() => {
      // whiteBillShowRate — White Bill prints each item's rate with a 0.00 amount (Sinclairs point
      // 54). Deliberately NOT set on the NC print below, which shares the whiteBill flag.
      const payload = { ...buildPrintPayload(), whiteBill: true, whiteBillShowRate: true };
      if (useA4) printA4ReceiptInBrowser(payload);
      else printReceiptInBrowser(payload);
    });
  };

  // NC (Non-Chargeable) bill — reuses the exact same `whiteBill: true` price-less print flag as
  // White Bill (no separate print-template flag exists, and none is needed — the visual result
  // is identical; only this dialog's on-screen labeling and the checkout data it feeds
  // (isNonChargeable/ncReason vs isWhiteBill/whiteBillRemark) differ).
  const handleNcBillPrint = () => {
    if (printLocked) return;
    setPrintLocked(true);
    finishPrint(() => {
      const payload = { ...buildPrintPayload(), whiteBill: true };
      if (useA4) printA4ReceiptInBrowser(payload);
      else printReceiptInBrowser(payload);
    });
  };

  // In White Bill / NC preview mode, the main "Print" button prints the price-less variant.
  const handleMainPrint = isWhite ? handleWhiteBill : isNc ? handleNcBillPrint : handlePrint;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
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
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, maxHeight: isMobile ? '100vh' : '92vh' } }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 3, pt: 2, pb: 1 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Typography variant="h4">{titleLabel}</Typography>
          {isKotOnly && (
            <Chip size="small" label="Kitchen Copy" sx={{ bgcolor: 'rgba(37,99,235,0.1)', color: '#2563EB', fontWeight: 700, fontSize: 10 }} />
          )}
          {isWhite && (
            <Chip size="small" label="White Bill" sx={{ bgcolor: 'rgba(8,145,178,0.1)', color: '#0891B2', fontWeight: 700, fontSize: 10 }} />
          )}
          {isNc && (
            <Chip size="small" label="NC — Non-Chargeable" sx={{ bgcolor: 'rgba(245,158,11,0.12)', color: '#d97706', fontWeight: 700, fontSize: 10 }} />
          )}
          {isBillPreview && !isWhite && !isNc && (
            <Chip size="small" label="Bill Preview" sx={{ bgcolor: 'rgba(255,107,53,0.1)', color: '#FF6B35', fontWeight: 700, fontSize: 10 }} />
          )}
          {isDue && <Chip size="small" label="Due" sx={{ fontWeight: 700, bgcolor: 'rgba(247,147,26,0.12)', color: '#F7931A' }} />}
          {isPosted && !isDue && <Chip size="small" label="Posted to Room" sx={{ fontWeight: 700, bgcolor: 'rgba(37,99,235,0.12)', color: '#2563EB' }} />}
          {isPaid && !isDue && !isPosted && <Chip size="small" label="Paid" color="success" sx={{ fontWeight: 700 }} />}
        </Stack>
        <Stack direction="row" spacing={1}>
          <IconButton size="small" onClick={onClose} sx={{ border: '1px solid rgba(148,163,184,0.2)', borderRadius: 2 }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Box>

      {isKotOnly && !ticketed && (
        <Box sx={{ mx: 3, mb: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.18)' }}>
          <Typography variant="caption" color="primary" fontWeight={600}>
            Kitchen Order Ticket
          </Typography>
        </Box>
      )}
      {isWhite && (
        <Box sx={{ mx: 3, mb: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(8,145,178,0.06)', border: '1px solid rgba(8,145,178,0.18)' }}>
          <Typography variant="caption" sx={{ color: '#0891B2' }} fontWeight={600}>
            Price-less verification bill — for guest to check before final billing
          </Typography>
        </Box>
      )}
      {isNc && (
        <Box sx={{ mx: 3, mb: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)' }}>
          <Typography variant="caption" sx={{ color: '#d97706' }} fontWeight={600}>
            Non-Chargeable — no amount collected. Recorded in the NC Report.
          </Typography>
        </Box>
      )}
      {isBillPreview && !isWhite && (
        <Box sx={{ mx: 3, mb: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(255,107,53,0.06)', border: '1px solid rgba(255,107,53,0.18)' }}>
          <Typography variant="caption" sx={{ color: '#FF6B35' }} fontWeight={600}>
            Customer Bill Preview
          </Typography>
        </Box>
      )}

      <DialogContent sx={{ px: 3, pb: 3, pt: 0 }}>
        {/* Compact KOT: the preview is the very document that gets printed, without its print script. */}
        {isKotPrint && ticketed && <TicketPreviews slips={splitSlips({ ...buildPrintPayload(), restaurant: R }, ticketSplit)} ready={Boolean(ticketSplit)} />}
        {isKotPrint && !ticketed && printConfig?.compactKotEnabled && (
          <Box
            component="iframe"
            title="KOT preview"
            sandbox="allow-same-origin"
            srcDoc={(() => {
              const payload = buildPrintPayload();
              // On screen the receipt page has a grey surround and fills the window; neither belongs in
              // this preview. The printed document is not changed.
              const screenFix =
                '<style>@media screen{html{display:block;background:#fff;min-height:0}body{box-shadow:none;width:100%;padding:12px;margin:0}}</style>';
              return buildThermalReceiptHtml({ ...payload, items: toKotLines(payload.items || []), restaurant: payload.restaurant || R })
                .replace(/<script>[\s\S]*?<\/script>/, '')
                .replace('</head>', `${screenFix}</head>`);
            })()}
            onLoad={(e) => {
              const frame = e.currentTarget;
              frame.style.height = `${(frame.contentDocument?.body?.offsetHeight || 398) + 2}px`;
            }}
            sx={{ display: 'block', width: '100%', height: 400, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.18)', borderRadius: 3 }}
          />
        )}
        <Box
          id="bill-receipt-paper"
          // The preview matches the paper, which prints in English.
          translate="no"
          sx={{ display: isKotPrint && (ticketed || printConfig?.compactKotEnabled) ? 'none' : 'block', bgcolor: '#FFFFFF', border: '1px solid rgba(148,163,184,0.18)', borderRadius: 3, p: 3, fontFamily: '"Courier New", Courier, monospace' }}
        >
          <Stack alignItems="center" spacing={0.5} sx={{ mb: 2 }}>
            {headerLoading && !R?.name ? (
              <CircularProgress size={22} sx={{ color: '#FF6B35', my: 1 }} />
            ) : (
              <>
                {R?.printLogoEnabled && R?.logo ? (
                  <Box
                    component="img"
                    src={R.logo}
                    alt="logo"
                    sx={{ ...LOGO_SIZES[logoSizeOf(R)].preview, objectFit: 'contain', mb: 0.5 }}
                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                  />
                ) : R?.name ? (
                  <Box sx={{ width: 52, height: 52, borderRadius: '50%', bgcolor: 'rgba(255,107,53,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 0.5 }}>
                    <Typography variant="h3" sx={{ color: '#FF6B35', fontWeight: 900 }}>
                      {R.name[0].toUpperCase()}
                    </Typography>
                  </Box>
                ) : null}
                {R?.name ? (
                  <Typography variant="h3" sx={{ fontWeight: 900, letterSpacing: 1, fontFamily: 'monospace', fontSize: 17 }}>
                    {R.name.toUpperCase()}
                  </Typography>
                ) : null}
                {headerLines(R, { bareGstin: true }).map((line) => (
                  <Typography key={line} variant="caption" color="text.secondary" align="center" sx={{ wordBreak: 'break-word' }}>
                    {line}
                  </Typography>
                ))}
                {R?.tagline ? (
                  <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>{R.tagline}</Typography>
                ) : null}
              </>
            )}
          </Stack>

          <DashedDivider />

          {billCopyLabel && (
            <Typography align="center" sx={{ fontWeight: 900, fontSize: 13, letterSpacing: 2, fontFamily: 'monospace', mb: 0.75 }}>
              *** {billCopyLabel} ***
            </Typography>
          )}

          {orderType === 'room-service' && (
            <>
              <Stack alignItems="center" spacing={0.25} sx={{ py: 0.75 }}>
                <Typography sx={{ fontWeight: 900, fontSize: 13, letterSpacing: 2, fontFamily: 'monospace' }}>
                  ROOM SERVICE
                </Typography>
                {roomNumber && (
                  <Typography sx={{ fontSize: 11, fontWeight: 700, fontFamily: 'monospace' }}>
                    Room No: {roomNumber}
                  </Typography>
                )}
                {(isDue || isKotOnly) && (
                  <Typography sx={{ fontSize: 10, fontFamily: 'monospace', color: 'text.secondary', mt: 0.25 }}>
                    {isDue ? 'SETTLEMENT DUE' : 'KITCHEN ORDER TICKET'}
                  </Typography>
                )}
              </Stack>
              <DashedDivider />
            </>
          )}

          <Stack spacing={0.5} sx={{ mb: 0.5 }}>
            {/* Order No row commented out (2026-12-08, client requirement): the preview shows
                only the document's own number (Bill No / KOT/BOT number).
            {!receiptLabel && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Order No:
                </Typography>
                <Typography
                  variant="caption"
                  fontWeight={700}
                  sx={{ maxWidth: '62%', textAlign: 'right', fontSize: 11, lineHeight: 1.2, wordBreak: 'break-word' }}
                >
                  {orderNoLabel}
                </Typography>
              </Stack>
            )} */}
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                Table:
              </Typography>
              <Typography variant="caption" fontWeight={700}>
                {tableDisplay || '-'}
              </Typography>
            </Stack>
            {roomNumber && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Room No:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {roomNumber}
                </Typography>
              </Stack>
            )}
            {receiptLabel && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Bill No:
                </Typography>
                <Typography variant="caption" fontWeight={700} sx={{ letterSpacing: 0.5, color: '#FF6B35' }}>
                  {receiptLabel}
                </Typography>
              </Stack>
            )}
            {customerName && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Name:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {customerName}
                </Typography>
              </Stack>
            )}
            {customerPhone && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Phone:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {customerPhone}
                </Typography>
              </Stack>
            )}
            {!isKotOnly && companyBillDetails?.enabled && (
              <>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                  <Typography variant="caption" color="text.secondary">
                    Company:
                  </Typography>
                  <Typography variant="caption" fontWeight={700} sx={{ maxWidth: '65%', textAlign: 'right' }}>
                    {companyBillDetails.companyName || 'Company Bill'}
                  </Typography>
                </Stack>
                {companyBillDetails.gstin && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption" color="text.secondary">
                      GSTIN:
                    </Typography>
                    <Typography variant="caption" fontWeight={700}>
                      {companyBillDetails.gstin}
                    </Typography>
                  </Stack>
                )}
                {companyBillDetails.billingAddress && (
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography variant="caption" color="text.secondary">
                      Address:
                    </Typography>
                    <Typography variant="caption" fontWeight={700} sx={{ maxWidth: '65%', textAlign: 'right' }}>
                      {companyBillDetails.billingAddress}
                    </Typography>
                  </Stack>
                )}
                {companyBillDetails.billingState && (
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography variant="caption" color="text.secondary">
                      State:
                    </Typography>
                    <Typography variant="caption" fontWeight={700} sx={{ maxWidth: '65%', textAlign: 'right' }}>
                      {companyBillDetails.billingState}{companyBillDetails.billingStateCode ? ` (${companyBillDetails.billingStateCode})` : ''}
                    </Typography>
                  </Stack>
                )}
                {companyBillDetails.billingPincode && (
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography variant="caption" color="text.secondary">
                      PIN Code:
                    </Typography>
                    <Typography variant="caption" fontWeight={700} sx={{ maxWidth: '65%', textAlign: 'right' }}>
                      {companyBillDetails.billingPincode}
                    </Typography>
                  </Stack>
                )}
              </>
            )}
            {waiterName && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Waiter:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {waiterName}
                </Typography>
              </Stack>
            )}
            {Number(pax) > 0 && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Pax:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {pax}
                </Typography>
              </Stack>
            )}
            {isKotPrint && enteredByName && (
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Entered By:
                </Typography>
                <Typography variant="caption" fontWeight={700}>
                  {enteredByName}
                </Typography>
              </Stack>
            )}
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">
                Date:
              </Typography>
              <Typography variant="caption" fontWeight={700}>
                {dateStr}, {timeStr}
              </Typography>
            </Stack>
          </Stack>

          {showSectionPreview ? (
            <SectionBillPreview bill={sectionPreview} hideHsn={hideHsnOnBillEnabled} />
          ) : (<>
          <DashedDivider />

          <Stack direction="row" sx={{ mb: 1 }}>
            <Typography variant="caption" fontWeight={700} sx={{ flexGrow: 1 }}>
              ITEM
            </Typography>
            <Typography variant="caption" fontWeight={700} sx={{ width: 48, textAlign: 'center' }}>
              QTY
            </Typography>
            {(showPricing || isWhite) && (
              <Typography variant="caption" fontWeight={700} sx={{ width: 56, textAlign: 'right' }}>
                PRICE
              </Typography>
            )}
            {(showPricing || isWhite) && (
              <Typography variant="caption" fontWeight={700} sx={{ width: 60, textAlign: 'right' }}>
                TOTAL
              </Typography>
            )}
          </Stack>

          <DashedDivider />

          <Stack spacing={0.75} sx={{ mb: 0.5 }}>
            {(isKotPrint ? toKotLines(orderItems) : mergeBillLines(orderItems)).map((item, index) => {
              const itemSourceDetails = [
                item.sourceTableName && item.sourceTableName !== table?.name ? `From ${item.sourceTableName}` : null,
                item.sourceOrderNo ? `Order ${item.sourceOrderNo}` : null
              ]
                .filter(Boolean)
                .join(' • ');

              // KOT tickets show the abbreviated kitchen name when the tenant has the
              // feature enabled and the item has one set — never on bills/receipts/white bills.
              const displayName = (isKotOnly && kotShortNameEnabled && item.shortName) ? item.shortName : item.name;

              return (
              <Box key={`${item.itemId || item.name}-${index}`}>
                <Stack direction="row" alignItems="flex-start">
                  <Box sx={{ flexGrow: 1, pr: 1 }}>
                    <Typography variant="caption">{displayName}</Typography>
                    {showPricing && !hideHsnOnBillEnabled && (
                      <Typography variant="caption" display="block" sx={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.2 }}>
                        HSN: {item.hsn || '—'}
                      </Typography>
                    )}
                    {/* Rate Option label (2026-09-23 fix) — was gated behind showPricing (false
                        for KOT), so a KOT preview never showed which size/rate was ordered even
                        though the actual printed KOT ticket now does (utils.js buildThermalReceiptHtml).
                        Shown unconditionally here — it's item detail, not a price figure. */}
                    {item.rateLabel && (
                      <Typography variant="caption" display="block" sx={{ color: '#0891B2', fontSize: 9, lineHeight: 1.2 }}>
                        {item.rateLabel}
                      </Typography>
                    )}
                    {showPricing && happyHourNote(item) && (
                      <Typography variant="caption" display="block" sx={{ color: '#5B21B6', fontSize: 9, lineHeight: 1.2 }}>
                        {happyHourNote(item)}
                      </Typography>
                    )}
                  </Box>
                  <Typography variant="caption" sx={{ width: 48, textAlign: 'center' }}>
                    {item.selectedUom ? `${item.quantity} ${item.selectedUom}` : item.quantity}
                  </Typography>
                  {/* White Bill shows the rate with a 0.00 amount (Sinclairs point 54) */}
                  {(showPricing || isWhite) && (
                    <Typography variant="caption" sx={{ width: 56, textAlign: 'right' }}>
                      {formatINRPlainDecimal(item.price)}
                    </Typography>
                  )}
                  {(showPricing || isWhite) && (
                    <Typography variant="caption" fontWeight={600} sx={{ width: 60, textAlign: 'right' }}>
                      {isWhite ? formatINRPlainDecimal(0) : formatINRPlainDecimal(grossAmount(item))}
                    </Typography>
                  )}
                </Stack>
                {(showPricing ? shownNote(item) : item.note) && (
                  <Typography variant="caption" sx={{ color: '#92400E', fontStyle: 'italic', fontWeight: showPricing && Number(item.itemDiscAmt) > 0 ? 800 : 400, pl: 1 }}>
                    {showPricing ? shownNote(item) : item.note}
                  </Typography>
                )}
                {itemSourceDetails && (
                  <Typography variant="caption" sx={{ color: '#64748B', pl: 1 }}>
                    {itemSourceDetails}
                  </Typography>
                )}
              </Box>
            );
            })}
          </Stack>

          {showPricing && (
            <>
              <DashedDivider />

              <Stack spacing={0.5}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="caption">Subtotal</Typography>
                  <Typography variant="caption" fontWeight={600}>
                    Rs.{formatINRPlainDecimal(billTotals(orderItems, subtotal, discountAmount).gross)}
                  </Typography>
                </Stack>
                {itemDiscountTotal(orderItems) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="h4" fontWeight={800} sx={{ color: '#16A34A' }}>Item Discount</Typography>
                    <Typography variant="h4" fontWeight={800} sx={{ color: '#16A34A' }}>
                      -Rs.{formatINRPlainDecimal(itemDiscountTotal(orderItems))}
                    </Typography>
                  </Stack>
                )}
                {(discountAmount || 0) > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="h4" fontWeight={800} sx={{ color: '#16A34A' }}>{discountLabel || 'Discount'}</Typography>
                    <Typography variant="h4" fontWeight={800} sx={{ color: '#16A34A' }}>
                      -Rs.{formatINRPlainDecimal(discountAmount || 0)}
                    </Typography>
                  </Stack>
                )}
                {billTotals(orderItems, subtotal, discountAmount).discounted && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography fontWeight={800} fontSize={15}>Total</Typography>
                    <Typography fontWeight={800} fontSize={15}>
                      Rs.{formatINRPlainDecimal(billTotals(orderItems, subtotal, discountAmount).total)}
                    </Typography>
                  </Stack>
                )}
                {vatAmount > 0 && (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="caption">{vatRowLabel(taxLabel)}</Typography>
                    <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(vatAmount)}</Typography>
                  </Stack>
                )}
                {gstRegistered && (
                  cgstAmount > 0 ? (
                    <>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption">CGST{halfRateSuffix(taxLabel)}</Typography>
                        <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(cgstAmount)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption">SGST{halfRateSuffix(taxLabel)}</Typography>
                        <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(sgstAmount || cgstAmount)}</Typography>
                      </Stack>
                    </>
                  ) : splitGst && !vatAmount && gstAmount > 0 ? (
                    <>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption">CGST{halfRateSuffix(taxLabel)}</Typography>
                        <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(gstAmount / 2)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption">SGST{halfRateSuffix(taxLabel)}</Typography>
                        <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(gstAmount / 2)}</Typography>
                      </Stack>
                    </>
                  ) : vatAmount === 0 && gstAmount > 0 ? (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption">{taxLabel}</Typography>
                      <Typography variant="caption" fontWeight={600}>Rs.{formatINRPlainDecimal(gstAmount)}</Typography>
                    </Stack>
                  ) : null
                )}
              </Stack>

              <Divider sx={{ my: 1.5 }} />

              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="h4" fontWeight={900}>
                  Grand Total
                </Typography>
                <Typography variant="h3" fontWeight={900} sx={{ color: '#FF6B35' }}>
                  Rs.{Math.abs(roundOff) >= 0.005 ? formatINRPlainDecimal(grandTotal) : formatINRPlainDecimal(grandTotalRounded)}
                </Typography>
              </Stack>

              {Math.abs(roundOff) >= 0.005 && (
                <>
                  <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.75 }}>
                    <Typography variant="caption">Round Off</Typography>
                    <Typography variant="caption" fontWeight={600} sx={{ color: roundOff > 0 ? '#16A34A' : '#ef4444' }}>
                      {roundOff > 0 ? '+' : ''}{formatINRPlainDecimal(roundOff)}
                    </Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="h4" fontWeight={900}>Net Payable</Typography>
                    <Typography variant="h3" fontWeight={900} sx={{ color: '#FF6B35' }}>Rs.{formatINRPlainDecimal(grandTotalRounded)}</Typography>
                  </Stack>
                </>
              )}

              {happyHourSavings(orderItems) > 0 && (
                <Typography variant="caption" display="block" align="center" fontWeight={700} sx={{ color: '#5B21B6', mt: 1 }}>
                  You saved Rs.{happyHourSavings(orderItems).toFixed(2)} (Happy Hour)
                </Typography>
              )}
              <DashedDivider />
            </>
          )}
          </>)}

          <Stack alignItems="center" spacing={1.5} sx={{ mt: 1.5 }}>
            {isDue ? (
              <>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  PAYMENT: BTC — SETTLEMENT PENDING
                </Typography>
                <Box sx={{ border: '2.5px solid #F7931A', borderRadius: 2, px: 4, py: 0.5 }}>
                  <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: 4, color: '#F7931A' }}>
                    DUE
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  Please settle the amount at earliest convenience.
                </Typography>
                {showPaymentQr && paymentQrDataUri && (
                  <Stack alignItems="center" spacing={0.5}>
                    <Box component="img" src={paymentQrDataUri} alt="Payment QR" sx={{ width: 88, height: 88 }} />
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9 }}>
                      Scan to Pay via UPI
                    </Typography>
                  </Stack>
                )}
              </>
            ) : isPosted ? (
              <>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  {roomNumber ? `POSTED TO ROOM ${roomNumber}` : 'POSTED TO ROOM'}
                </Typography>
                <Box sx={{ border: '2.5px solid #2563EB', borderRadius: 2, px: 3, py: 0.5 }}>
                  <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: 2, color: '#2563EB' }}>
                    NOT PAID YET
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  Collectable at hotel checkout.
                </Typography>
              </>
            ) : isPaid ? (
              <>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  PAYMENT: {paymentMethodPrintLabel(paymentMethod, 'CASH')}
                </Typography>
                {paymentMethod === 'banktransfer' && bankTransferDetails?.bankName && (
                  <Typography variant="caption" color="text.secondary">
                    Bank: {bankTransferDetails.bankName}{bankTransferDetails.utrId ? ` · UTR: ${bankTransferDetails.utrId}` : ''}
                  </Typography>
                )}
                {paymentMethod === 'upi' && (upiDetails?.app || upiDetails?.transactionId) && (
                  <Typography variant="caption" color="text.secondary">
                    {upiDetails.app}{upiDetails.app && upiDetails.transactionId ? ' · ' : ''}{upiDetails.transactionId ? `Txn: ${upiDetails.transactionId}` : ''}
                  </Typography>
                )}
                {paymentMethod === 'card' && (cardDetails?.cardNo || cardDetails?.utrId) && (
                  <Typography variant="caption" color="text.secondary">
                    {cardDetails.cardNo ? `Card: ${cardDetails.cardNo}` : ''}{cardDetails.cardNo && cardDetails.utrId ? ' · ' : ''}{cardDetails.utrId ? `UTR: ${cardDetails.utrId}` : ''}
                  </Typography>
                )}
                {paymentMethod === 'split' && splitPayments?.length > 0 && (
                  <Stack spacing={0.25} sx={{ width: '100%', px: 1 }}>
                    {splitPayments.map((p, i) => (
                      <Stack key={i} direction="row" justifyContent="space-between">
                        <Typography variant="caption" color="text.secondary">
                          {paymentMethodPrintLabel(p.method)}
                        </Typography>
                        <Typography variant="caption" fontWeight={700}>
                          Rs.{formatINRPlainDecimal(parseFloat(p.amount || 0))}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
                <Box sx={{ border: '2.5px solid #16A34A', borderRadius: 2, px: 4, py: 0.5 }}>
                  <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: 4, color: '#16A34A' }}>
                    PAID
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  Thank you for visiting!
                </Typography>
                {showReviewQr && (
                  <Stack alignItems="center" spacing={0.5}>
                    <Box component="img" src={reviewQrImage} alt="Review QR" sx={{ width: 72, height: 72, objectFit: 'contain' }} />
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9 }}>
                      Scan to Leave a Review
                    </Typography>
                  </Stack>
                )}
                {showReviewQrLink && reviewQrLinkDataUri && (
                  <Stack alignItems="center" spacing={0.5}>
                    <Box component="img" src={reviewQrLinkDataUri} alt="Review QR" sx={{ width: 72, height: 72, objectFit: 'contain' }} />
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9 }}>
                      Scan to Leave a Review
                    </Typography>
                  </Stack>
                )}
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9, opacity: 0.6 }}>
                  POWERED BY SOFTYNEX
                </Typography>
              </>
            ) : isWhite ? (
              <>
                <Box sx={{ border: '2px dashed #0891B2', borderRadius: 2, px: 3, py: 0.75, textAlign: 'center' }}>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#0891B2', letterSpacing: 2 }}>
                    WHITE BILL
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9, opacity: 0.6 }}>
                  Prices not shown — for verification only
                </Typography>
              </>
            ) : isNc ? (
              <>
                <Box sx={{ border: '2px dashed #d97706', borderRadius: 2, px: 3, py: 0.75, textAlign: 'center' }}>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#d97706', letterSpacing: 2 }}>
                    NON-CHARGEABLE
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9, opacity: 0.6 }}>
                  No amount collected — recorded in NC Report
                </Typography>
              </>
            ) : isBillPreview ? (
              <>
                <Box sx={{ border: '2px dashed rgba(255,107,53,0.35)', borderRadius: 2, px: 3, py: 0.75, textAlign: 'center' }}>
                  <Typography variant="caption" fontWeight={700} sx={{ color: '#FF6B35', letterSpacing: 2 }}>
                    BILL COPY
                  </Typography>
                </Box>
                {showPaymentQr && paymentQrDataUri && (
                  <Stack alignItems="center" spacing={0.5}>
                    <Box component="img" src={paymentQrDataUri} alt="Payment QR" sx={{ width: 88, height: 88 }} />
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: 9 }}>
                      Scan to Pay via UPI
                    </Typography>
                  </Stack>
                )}
              </>
            ) : (
              <Box sx={{ border: '2px dashed rgba(37,99,235,0.4)', borderRadius: 2, px: 3, py: 0.75, textAlign: 'center' }}>
                <Typography variant="caption" fontWeight={700} sx={{ color: '#2563EB', letterSpacing: 2 }}>
                  KOT COPY
                </Typography>
              </Box>
            )}
          </Stack>
          {(isBillPreview || resolvedReceiptType === 'estimate') && (
            <Typography display="block" align="center" sx={{ mt: 1, fontSize: 12, fontWeight: 700 }}>
              Thank You, Visit Again
            </Typography>
          )}
          {endLine(R) ? (
            <Typography display="block" align="center" sx={{ mt: 1, fontSize: 14, fontWeight: 700 }}>
              {endLine(R)}
            </Typography>
          ) : null}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, pt: 0, flexDirection: 'column', alignItems: 'stretch', gap: 1 }}>
        {/* Email address input — only when the Email checkbox (in the row below, merged with
            Print 2 copies) is checked. Own row so it doesn't crowd that compact icon row. */}
        {(isBillPreview || isFinalDineInReceipt) && !isWhite && !isNc && sendEmailOnPrint && (
          <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={1} flexWrap="wrap">
            {!emailOnPrint.trim() && (
              <Stack direction="row" spacing={0.4} alignItems="center">
                <InfoRoundedIcon sx={{ fontSize: 13, color: '#DC2626' }} />
                <Typography variant="caption" sx={{ color: '#DC2626' }}>Email not provided</Typography>
              </Stack>
            )}
            <TextField
              size="small"
              placeholder="guest@example.com"
              value={emailOnPrint}
              onChange={(e) => setEmailOnPrint(e.target.value)}
              sx={{ width: 190, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }}
            />
          </Stack>
        )}
        {!isKotOnly && (
          <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={1} flexWrap="wrap">
            <Typography variant="caption" color="text.secondary" fontWeight={600}>Print as:</Typography>
            <ToggleButtonGroup size="small" exclusive value={printMode}
              onChange={(_, val) => { if (val) setPrintMode(val); }}
              sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}>
              <ToggleButton value="thermal">Thermal</ToggleButton>
              <ToggleButton value="a4">A4</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        )}
        {/* Print 2 copies (2026-09-10, agent.md) — extended from Room Service-only to every bill
            type printed through this dialog; still never offered for KOT tickets. Shares this row
            with the manual WhatsApp/Email send-on-print checkboxes (2026-11-16, icon-only — same
            compact style as this checkbox, no verbose label). */}
        {!isKotOnly && (
          <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={0.5}>
            {(isBillPreview || isFinalDineInReceipt) && !isWhite && !isNc && printConfig?.whatsappBillEnabled && (
              <Tooltip title={customerPhone ? 'Send bill via WhatsApp' : 'WhatsApp number not provided'}>
                <span>
                  <FormControlLabel
                    sx={{ m: 0, mr: 0 }}
                    disabled={!customerPhone}
                    control={
                      <Checkbox size="small" checked={sendWaOnPrint && !!customerPhone}
                        onChange={(e) => setSendWaOnPrint(e.target.checked)}
                        sx={{ color: '#25D366', '&.Mui-checked': { color: '#25D366' } }} />
                    }
                    label={<WhatsAppIcon sx={{ fontSize: 17, color: customerPhone ? '#25D366' : '#CBD5E1' }} />}
                  />
                </span>
              </Tooltip>
            )}
            {(isBillPreview || isFinalDineInReceipt) && !isWhite && !isNc && (
              <Tooltip title="Send bill via Email">
                <FormControlLabel
                  sx={{ m: 0, mr: 0 }}
                  control={
                    <Checkbox size="small" checked={sendEmailOnPrint}
                      onChange={(e) => setSendEmailOnPrint(e.target.checked)}
                      sx={{ color: '#7C3AED', '&.Mui-checked': { color: '#7C3AED' } }} />
                  }
                  label={<EmailRoundedIcon sx={{ fontSize: 17, color: '#7C3AED' }} />}
                />
              </Tooltip>
            )}
            <FormControlLabel
              sx={{ m: 0 }}
              control={
                <Checkbox size="small" checked={printTwoCopies}
                  onChange={(e) => setPrintTwoCopies(e.target.checked)} />
              }
              label={<Typography variant="caption" color="text.secondary" fontWeight={600}>Print 2 copies</Typography>}
            />
          </Stack>
        )}
        <Stack direction="row" justifyContent="flex-end" spacing={1} flexWrap="wrap" useFlexGap>
        <Button onClick={onClose} color="secondary" sx={{ borderRadius: 2 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          startIcon={
            printLocked
              ? (printCompleted ? <CheckCircleRoundedIcon fontSize="small" /> : <CircularProgress size={16} color="inherit" />)
              : <LocalPrintshopRoundedIcon />
          }
          onClick={handleMainPrint}
          disabled={printLocked}
          sx={{ borderRadius: 2, fontWeight: 700,
            ...(isWhite && { bgcolor: '#0891B2', '&:hover': { bgcolor: '#0e7490' } }),
            ...(isNc && { bgcolor: '#d97706', '&:hover': { bgcolor: '#b45309' } }) }}
        >
          {printLocked && printCompleted ? 'Printed' : isWhite ? 'Print White Bill' : isNc ? 'Print NC Bill' : 'Print'}
        </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

BillReceiptDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onAfterPrint: PropTypes.func,
  onBillSendPreferenceChange: PropTypes.func,
  table: PropTypes.object,
  orderItems: PropTypes.arrayOf(PropTypes.object),
  orderType: PropTypes.string,
  orderNo: PropTypes.string,
  ticketSource: PropTypes.object,
  isPaid: PropTypes.bool,
  paymentMethod: PropTypes.string,
  splitPayments: PropTypes.arrayOf(PropTypes.shape({ method: PropTypes.string, amount: PropTypes.oneOfType([PropTypes.string, PropTypes.number]) })),
  bankTransferDetails: PropTypes.shape({ bankName: PropTypes.string, utrId: PropTypes.string }),
  upiDetails: PropTypes.shape({ transactionId: PropTypes.string, app: PropTypes.string }),
  cardDetails: PropTypes.shape({ cardNo: PropTypes.string, utrId: PropTypes.string }),
  customerName: PropTypes.string,
  customerPhone: PropTypes.string,
  waiterName: PropTypes.string,
  receiptType: PropTypes.oneOf(['kot', 'bill', 'paid', 'latest-kot', 'due', 'posted']),
  billAlreadyPrinted: PropTypes.bool,
  onPrinted: PropTypes.func,
  kotRound: PropTypes.object,
  mergedTableNames: PropTypes.arrayOf(PropTypes.string),
  companyBillDetails: PropTypes.shape({
    enabled: PropTypes.bool,
    companyName: PropTypes.string,
    gstin: PropTypes.string,
    billingAddress: PropTypes.string,
    billingState: PropTypes.string,
    billingStateCode: PropTypes.string,
    billingPincode: PropTypes.string
  }),
  receiptLabel: PropTypes.string,
  discountAmount: PropTypes.number,
  discountLabel: PropTypes.string,
  subtotalOverride: PropTypes.number,
  taxOverride: PropTypes.number,
  grandTotalOverride: PropTypes.number,
  payableOverride: PropTypes.number,
  sectionRoundOff: PropTypes.bool,
  roomNumber: PropTypes.string,
  stayDetails: PropTypes.shape({
    phone: PropTypes.string,
    address: PropTypes.string,
    companyName: PropTypes.string,
    gstin: PropTypes.string,
    arrivalDate: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    arrivalTime: PropTypes.string,
    departureDate: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
    departureTime: PropTypes.string,
    nights: PropTypes.number,
    pax: PropTypes.number
  }),
  whiteBillMode: PropTypes.bool,
  ncMode: PropTypes.bool
};
