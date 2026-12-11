import { halfRateSuffix, vatRowLabel } from './restaurantTax';
import mergeBillLines from './mergeBillLines';
import { logoHtml } from './receiptLogo';
import { billTotals, grossAmount, itemDiscountTotal, shownNote } from './itemDiscount';
import { endLine, headerLines, withoutCompany } from './receiptHeader';
import { formatINR, formatINRPlain, formatINRDecimal, formatINRPlainDecimal } from '../../../utils/currency';
import { planAgentPrint, runAgentPrint, sendSlip } from '../printing/agentPrint';

export function formatCurrency(amount) {
  return `Rs ${Number(amount || 0).toLocaleString('en-IN')}`;
}

// Payment method text for printed bills (2026-10-01) — a plain .toUpperCase() printed the two-word
// methods run together ("HOADVANCE", "BANKTRANSFER"). `fallback` is what an empty method means.
export function paymentMethodPrintLabel(method, fallback = '') {
  const m = String(method || fallback || '');
  if (m.toLowerCase() === 'banktransfer') return 'BANK TRANSFER';
  if (m.toLowerCase() === 'hoadvance') return 'HO ADVANCE';
  if (m.toLowerCase() === 'onaccount') return 'ON ACCOUNT';
  return m.toUpperCase();
}

// The name of the bill's discount line: why the customer got it. A typed reason is an internal note
// and is never printed. The server's discountTitle() (utils/specialOffer.js) gives the same names.
export function discountTitle({ occasion, discountType } = {}) {
  if (occasion === 'birthday') return 'Birthday Offer';
  if (occasion === 'anniversary') return 'Anniversary Offer';
  return discountType === 'staff' ? 'Staff Discount' : 'Discount';
}

// Happy Hour (2026-11-25) — a line that an offer applied to carries happyHourOffers and
// regularPrice (the normal price); its unitPrice is the offer price. Such a line keeps its own
// price, never merges with a normal line, and is copied as a whole.
export function isHappyHourLine(item) {
  return Boolean(item?.happyHourOffers?.length);
}

// The fields to carry when the SAME sale is rebuilt (save, split, transfer, print). Absent for a normal line.
export function happyHourFields(item) {
  if (!isHappyHourLine(item)) return {};
  const { happyHourOffers, regularPrice, happyHourBuyGet, happyHourBill } = item;
  return { happyHourOffers, regularPrice, ...(happyHourBuyGet && { happyHourBuyGet }), ...(happyHourBill && { happyHourBill }) };
}

// The price without any offer — used when a line is copied as a NEW sale.
export function normalUnitPrice(item) {
  return isHappyHourLine(item) ? item.regularPrice : item?.unitPrice;
}

// Bill text for an offer line; "" for a normal line.
export function happyHourNote(item) {
  if (!isHappyHourLine(item)) return '';
  const normal = Number(item.regularPrice) || 0;
  if (item.happyHourBuyGet?.free) return `Happy Hour FREE (normal Rs.${normal.toFixed(2)})`;
  // A paid Buy X Get Y unit with no other offer is at its normal price.
  return Number(item.unitPrice ?? item.price) < normal ? `Happy Hour (normal Rs.${normal.toFixed(2)})` : 'Happy Hour';
}

// What the offer lines saved against their normal price; 0 when there are none.
export function happyHourSavings(items = []) {
  const saved = items
    .filter((item) => isHappyHourLine(item) && item.status !== 'cancelled')
    .reduce((sum, item) => {
      const perUnit = (Number(item.regularPrice) || 0) - (Number(item.unitPrice ?? item.price) || 0);
      return sum + Math.max(0, perUnit) * (Number(item.quantity) || 0);
    }, 0);
  return Math.round(saved * 100) / 100;
}

// Identity of an order line in a cart. Normal lines keep the previous itemId[_uom][_rate] form.
export function orderLineKey(item) {
  const base = item.itemId + (item.selectedUom ? '_' + item.selectedUom : '') + (item.rateLabel ? '_' + item.rateLabel : '');
  if (!isHappyHourLine(item)) return base;
  return `${base}_hh_${item.happyHourOffers.map((o) => `${o.offerId}${o.grace ? 'g' : ''}`).join('-')}_${item.unitPrice ?? item.price}`;
}

// Unit price of an order line for KOT list/print screens (2026-10-01). A line sold with a Rate
// Option (rateLabel, e.g. "200 ml") or a UOM keeps ITS OWN price in item.unitPrice — the menu's
// plain base price is a different number, so it must not override it (same rule as
// useRestaurantFloor.js). Plain lines keep the existing catalog-first behaviour.
export function resolveItemUnitPrice(item, catalogItem) {
  if ((item?.selectedUom || item?.rateLabel || isHappyHourLine(item)) && item?.unitPrice != null) return Number(item.unitPrice) || 0;
  return catalogItem?.price || item?.unitPrice || item?.price || 0;
}

// Legacy text-based classification — kept ONLY as a fallback for tables fetched before this
// tenant's data has been touched by the new explicit `table.isBar` field (server always backfills
// it now, see tableController.js), but this stays as a defensive fallback in case a table object
// ever arrives without it. Never used to classify a NEW area a user is actively creating — that's
// decided by UI context (which section they're in), not text.
export function isBarArea(area) {
  const normalizedArea = String(area || '')
    .trim()
    .toUpperCase();
  return normalizedArea.includes('BAR');
}

// A table's real bar/dining membership: trust the explicit field, fall back to text-match only if
// it's ever missing (defensive — server should always supply it since 2026-07-05). Moved here
// (2026-08-01) from being RestaurantTablesPOSModule.jsx-local so ProcessPaymentDialog.jsx can
// reuse the exact same "what counts as a bar table" definition for the separate Bar bill sequence
// feature (brain.md §28.12) instead of a second, narrower ad-hoc check.
export function tableIsBar(table) {
  return table?.isBar ?? isBarArea(table?.area);
}

// Table Zone (2026-11-22) — which Channel Master entry a table belongs to (feeds the Dining
// Room/Bar Counter/... pill switcher in FloorOperationsHeader.jsx and the new Order's orderType).
// Trusts the explicit `zoneKey` field; falls back to the legacy isBar boolean for tables created
// before this field existed, so nothing already in the DB needs a migration.
export function resolveTableZoneKey(table) {
  return table?.zoneKey || (tableIsBar(table) ? 'bar' : 'dine-in');
}

export function generateBillNo() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = fyStart + 1;
  const fyLabel = `${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`;
  const key = `so_bill_seq_${fyStart}`;
  const seq = parseInt(localStorage.getItem(key) || '0', 10) + 1;
  localStorage.setItem(key, String(seq));
  return `SO/${fyLabel}/${String(seq).padStart(3, '0')}`;
}

export function formatElapsed(startedAt, currentTime) {
  if (!startedAt) return '--';

  const diffMs = Math.max(new Date(currentTime).getTime() - new Date(startedAt).getTime(), 0);
  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Thermal receipt printing  (80mm paper, Courier monospace, black-only)
// ─────────────────────────────────────────────────────────────────────────────

// Neutral fallback — all empty so no hardcoded business data leaks into any company's receipts.
const RESTAURANT_INFO_FALLBACK = {
  name: '',
  address: '',
  city: '',
  tel: '',
  gstin: '',
  fssai: '',
  tagline: '',
};

// Absolutizes a relative logo path (2026-08-17). A print popup opened with window.open('', ...) has
// no real base URL, so a bare "/uploads/logos/x.png" <img src> in its document would not resolve;
// prefixing this browser's own origin makes it load. (Originally added for the local Print Agent,
// removed 2026-12-01.) Harmless for the on-screen preview — an absolute URL renders the same there.
//
// EVERY call site that builds a print payload's `restaurant` field directly from a `printConfig`
// object (useAuth()'s React Context value) — not just this file's own getRestaurantInfo() below —
// must run it through this first. Grepped for `restaurant:\s*printConfig` across the whole client
// (agent.md §2) and found 9 call sites doing this across 7 files: BillReceiptDialog.jsx,
// RestaurantTablesPOSModule.jsx (×3), ProcessPaymentDialog.jsx, RoomServicePendingPanel.jsx,
// BillingRegister.jsx (×2), DailySalesReport.jsx, and HotelBillingDialog.jsx (hotel bookings'
// in-house restaurant orders print through this same pipeline) — all updated to wrap printConfig
// with this before use, exactly like getRestaurantInfo() already did for its own callers.
// Also absolutizes reviewQrImage (2026-09-02) — same relative-path-inside-a-popup problem as logo.
export function withAbsoluteLogo(printConfig) {
  if (!printConfig || typeof window === 'undefined') return printConfig;
  const next = { ...printConfig };
  if (next.logo && next.logo.startsWith('/')) next.logo = window.location.origin + next.logo;
  if (next.reviewQrImage && next.reviewQrImage.startsWith('/')) next.reviewQrImage = window.location.origin + next.reviewQrImage;
  return next;
}

// Read tenant's printConfig from the plain-JS singleton kept in sync by JWTContext.
// There is no "account" slice in the Redux store (see store/reducer.js) — printConfig
// lives in React Context (useAuth()), so this reads a mirror instead. See printConfigStore.js.
function getRestaurantInfo() {
  const { getPrintConfig } = require('../../../utils/printConfigStore');
  return withAbsoluteLogo(getPrintConfig() || RESTAURANT_INFO_FALLBACK);
}

// Keep exporting RESTAURANT_INFO so existing imports in BillReceiptDialog don't break.
// Components should migrate to getRestaurantInfo() or useSelector for live updates.
export const RESTAURANT_INFO = RESTAURANT_INFO_FALLBACK;

// Guest/Stay Details date formatting for a room-service A4 bill's hotel-style header (see
// buildA4PageHtml's `stayDetails` handling below) — deliberately duplicated from
// HotelBillingDialog.jsx's own fmtDate/fmtTime/fmtDateTime rather than imported, matching this
// codebase's established per-file small-helper convention (agent.md §3) instead of pulling a
// heavy hotel-transactions component file into the restaurant print bundle for 3 pure functions.
function fmtStayDate(d) {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
function fmtStayTime(t) {
  if (!t) return '';
  const [h, m] = String(t).split(':');
  const hr = parseInt(h, 10);
  if (Number.isNaN(hr)) return '';
  const suffix = hr >= 12 ? 'PM' : 'AM';
  const hr12 = hr % 12 || 12;
  return `${String(hr12).padStart(2, '0')}:${m} ${suffix}`;
}
function fmtStayDateTime(d, t) {
  const date = fmtStayDate(d);
  const time = fmtStayTime(t);
  return time ? `${date}, ${time}` : date;
}

export const THERMAL_CSS = `
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Courier New', Courier, monospace;
    font-size: 9pt;
    font-weight: 900;
    -webkit-font-smoothing: none;
    color: #000;
    background: #fff;
    width: 80mm;
    padding: 2mm;
  }
  .c  { text-align: center; }
  .r  { text-align: right; }
  .b  { font-weight: 700; }
  .sm { font-size: 8pt; color: #000; }
  .lg { font-size: 12pt; }
  .xl { font-size: 14pt; }
  .dash  { border-top: 1px dashed #000; margin: 4px 0; }
  .solid { border-top: 2px solid  #000; margin: 4px 0; }
  .mt4  { margin-top: 4px; }
  .mt8  { margin-top: 8px; }
  .row  { display: flex; width: 100%; line-height: 1.5; }
  .row .name { flex: 1; padding-right: 4px; word-break: break-word; }
  .row .qty  { width: 28px; text-align: center; flex-shrink: 0; }
  .row .rate { width: 68px; text-align: right; white-space: nowrap; font-size: 8pt; flex-shrink: 0; }
  .row .amt  { width: 76px; text-align: right; white-space: nowrap; font-size: 8pt; flex-shrink: 0; }
  .note { font-style: italic; font-size: 8pt; color: #000; padding-left: 8px; }
  .sum-row { display: flex; align-items: baseline; line-height: 1.7; }
  .sum-row .lbl { width: 68px; flex-shrink: 0; }
  .sum-row .sep { width: 10px; flex-shrink: 0; text-align: center; }
  .sum-row .val { flex: 1; text-align: right; word-break: break-word; }
  /* paired two-column row (xs-6 / xs-6) */
  .sum-pair { display: flex; width: 100%; line-height: 1.7; }
  .sum-pair .h { flex: 1; display: flex; align-items: baseline; min-width: 0; }
  .sum-pair .h + .h { margin-left: 4px; }
  .sum-pair .h .lbl { width: 30px; flex-shrink: 0; font-size: 8pt; }
  .sum-pair .h .sep { width: 8px; flex-shrink: 0; text-align: center; font-size: 8pt; }
  .sum-pair .h .val { flex: 1; text-align: right; font-weight: 700; font-size: 8pt; overflow: hidden; white-space: nowrap; }
  .stamp {
    display: inline-block;
    border: 2px dashed #000;
    border-radius: 4px;
    padding: 3px 14px;
    font-weight: 900;
    letter-spacing: 4px;
    font-size: 11pt;
  }
  .paid-stamp {
    display: inline-block;
    border: 3px solid #000;
    border-radius: 4px;
    padding: 4px 22px;
    font-weight: 900;
    letter-spacing: 7px;
    font-size: 16pt;
  }
  .watermark {
    position: fixed;
    top: 40%;
    left: 0;
    width: 100%;
    text-align: center;
    transform: rotate(-40deg);
    font-size: 20pt;
    font-weight: 900;
    color: rgba(0,0,0,0.18);
    white-space: nowrap;
    pointer-events: none;
    z-index: 9999;
    letter-spacing: 3px;
  }
  @media screen {
    html {
      display: flex;
      justify-content: center;
      background: #d0d0d0;
      min-height: 100vh;
      width: 100%;
    }
    body { box-shadow: 0 0 8px rgba(0,0,0,0.25); }
  }
  @media print {
    body { width: 80mm; padding: 2mm; margin: 0; }
  }
`;

// Single Item Cancel (2026-08-10) — a compact standalone notice for the kitchen when an
// already-sent item is cancelled, printed via the browser (window.open) like every other receipt.
// The Kitchen Display (Kitchen.jsx) is the primary, always-live notification channel; this print
// is a supplementary physical copy for kitchens that work off paper tickets.
function buildCancelledItemSlipHtml(config) {
  const {
    tableName = '', orderNoLabel = '', itemName = '', quantity = 1,
    reason = '', cancelledBy = '', dateStr = '', timeStr = '',
  } = config;
  const R = config.restaurant || getRestaurantInfo();

  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Item Cancelled</title><style>${THERMAL_CSS}</style></head><body>
    ${R.name ? `<div class="c b lg mt4">${R.name.toUpperCase()}</div>` : ''}
    <div class="c mt8"><span class="stamp">ITEM CANCELLED</span></div>
    <div class="dash"></div>
    <div class="c b xl mt8">${itemName}</div>
    <div class="c b lg">Qty: ${quantity}</div>
    <div class="dash"></div>
    ${tableName ? `<div class="sum-row"><span class="lbl">Table</span><span class="sep">:</span><span class="val b">${tableName}</span></div>` : ''}
    ${orderNoLabel ? `<div class="sum-row"><span class="lbl">Order</span><span class="sep">:</span><span class="val b">${orderNoLabel}</span></div>` : ''}
    ${(dateStr || timeStr) ? `<div class="sum-row"><span class="lbl">Time</span><span class="sep">:</span><span class="val b">${[dateStr, timeStr].filter(Boolean).join(' ')}</span></div>` : ''}
    <div class="dash"></div>
    <div class="sm">Reason: ${reason}</div>
    ${cancelledBy ? `<div class="sm mt4">Cancelled by: ${cancelledBy}</div>` : ''}
  </body></html>`;
}

function openSlipWindow(html) {
  const win = window.open('', '_blank', 'width=360,height=500');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  return true;
}

// A slip goes to the printer of the item's Print Station (config.kotStation) when a Print Agent is set
// up; otherwise it opens in a small print-preview popup, same browser-window.open convention
// printReceiptsInBrowser uses. Returns true/false so the caller can decide
// whether to warn staff (popup blockers can return null from window.open).
function printSlip(title, config, html) {
  const taken = sendSlip({ stationId: config.kotStation, title, html, printInBrowser: () => openSlipWindow(html) });
  return taken || openSlipWindow(html);
}

export function printCancelledItemNotice(config) {
  return printSlip(`Cancel slip · ${config.itemName || ''}`, config, buildCancelledItemSlipHtml(config));
}

// Single Item Transfer (2026-08-12) — same rationale/pipeline as buildCancelledItemSlipHtml
// above (browser popup): a supplementary physical
// slip for kitchens/runners that work off paper, clearly stating which table the item left and
// which table it now belongs to, so staff don't have to guess from two separate KOTs.
function buildTransferredItemSlipHtml(config) {
  const {
    fromTable = '', toTable = '', orderNoLabel = '', itemName = '', quantity = 1,
    transferredBy = '', dateStr = '', timeStr = '',
  } = config;
  const R = config.restaurant || getRestaurantInfo();

  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Item Transferred</title><style>${THERMAL_CSS}</style></head><body>
    ${R.name ? `<div class="c b lg mt4">${R.name.toUpperCase()}</div>` : ''}
    <div class="c mt8"><span class="stamp">ITEM TRANSFERRED</span></div>
    <div class="dash"></div>
    <div class="c b xl mt8">${itemName}</div>
    <div class="c b lg">Qty: ${quantity}</div>
    <div class="dash"></div>
    <div class="sum-row"><span class="lbl">From Table</span><span class="sep">:</span><span class="val b">${fromTable}</span></div>
    <div class="sum-row"><span class="lbl">To Table</span><span class="sep">:</span><span class="val b">${toTable}</span></div>
    ${orderNoLabel ? `<div class="sum-row"><span class="lbl">New Order</span><span class="sep">:</span><span class="val b">${orderNoLabel}</span></div>` : ''}
    ${(dateStr || timeStr) ? `<div class="sum-row"><span class="lbl">Time</span><span class="sep">:</span><span class="val b">${[dateStr, timeStr].filter(Boolean).join(' ')}</span></div>` : ''}
    ${transferredBy ? `<div class="dash"></div><div class="sm">Transferred by: ${transferredBy}</div>` : ''}
  </body></html>`;
}

export function printTransferredItemNotice(config) {
  return printSlip(`Transfer slip · ${config.itemName || ''}`, config, buildTransferredItemSlipHtml(config));
}

// Thermal receipt printing (browser only, 2026-12-01). The local Print Agent, RawBT and the server
// ESC/POS print paths were removed, so every thermal bill/KOT/estimate is printed through the
// browser's own print dialog, to whatever printer the device has set as default. Nothing has to
// be installed or configured on a till PC, tablet or phone.

const RECEIPT_SCRIPT_RE = /<script>[\s\S]*?<\/script>/;

// Joins several full receipt documents into one, one receipt per printed page, so a batch (split
// bills, a reprint set, two copies) is ONE print job. A second window.open() in the same click is
// blocked by browsers, so separate popups per receipt would lose every receipt after the first.
// Each builder's document has the same <head> (THERMAL_CSS) and ends its <body> with the same
// auto-print <script>; that script is kept once, at the end.
function mergeReceiptDocs(htmls) {
  if (htmls.length === 1) return htmls[0];
  const bodyStart = (h) => h.indexOf('>', h.indexOf('<body')) + 1;
  const bodyOf = (h) => h.slice(bodyStart(h), h.lastIndexOf('</body>')).replace(RECEIPT_SCRIPT_RE, '');
  const first = htmls[0];
  const script = (first.match(RECEIPT_SCRIPT_RE) || [''])[0];
  const pageBreak = '<div style="break-after:page;page-break-after:always"></div>';
  return `${first.slice(0, bodyStart(first))}${htmls.map(bodyOf).join(pageBreak)}${script}</body></html>`;
}

export async function buildReceiptDoc(config) {
  // Section-wise Bill (Tenant.sectionBillEnabled) — adds `sectionBill` only when that switch is on
  // and the bill fits (see sectionBill.js); otherwise the config comes back unchanged. config.restaurant
  // takes priority when set; checked explicitly because some callers pass `restaurant: undefined`.
  const { attachSectionBill } = await import('./sectionBill');
  const enriched = applyNicGstPrintSplit({ ...(await attachSectionBill(config)), restaurant: config.restaurant || getRestaurantInfo() });
  return enriched.sectionBill
    ? (await import('./sectionReceiptHtml')).buildSectionReceiptHtml(enriched)
    : buildThermalReceiptHtml(enriched);
}

/**
 * Prints one or more thermal receipts. With a Print Agent set up for this device (views/restaurant/
 * printing) they go to its printers, a KOT split by Print Station; anything without a printer, and
 * every device without an agent, uses the browser:
 *
 * Prints one or more thermal receipts through the browser print dialog as a single job.
 * `existingWindow` — a window the caller opened synchronously in its click handler, for callers that
 * await something (a bill number draw, an API call) before they have the configs; window.open()
 * after an await is blocked as a popup. Same convention as printA4ReceiptsInBrowser.
 * Returns true when the receipt was handed to the print dialog or the Print Agent.
 */
export async function printReceiptsInBrowser(configs, existingWindow = null) {
  const list = (configs || []).filter(Boolean);
  if (!list.length) {
    existingWindow?.close();
    return false;
  }
  // Decided now, while this is still the click: a popup opened after an await is blocked.
  const plan = planAgentPrint(list);
  if (!plan) return openBrowserPrint(list, existingWindow);
  const browserPart = plan.browser.length ? openBrowserPrint(plan.browser, existingWindow) : existingWindow?.close();
  runAgentPrint(plan, { buildDoc: buildReceiptDoc, printInBrowser: (retry) => openBrowserPrint(retry) });
  await browserPart;
  return true;
}

// Each receipt is its own print job: shown alone and printed, then the next. window.print() waits until
// its dialog is closed, so the jobs follow one another from the one window the click was allowed to open.
function separateJobsDoc(htmls) {
  const bodyStart = (h) => h.indexOf('>', h.indexOf('<body')) + 1;
  const bodyOf = (h) => h.slice(bodyStart(h), h.lastIndexOf('</body>')).replace(RECEIPT_SCRIPT_RE, '');
  const first = htmls[0];
  const slips = htmls.map((h) => `<div class="job" style="display:none">${bodyOf(h)}</div>`).join('');
  const script = `<script>
    window.onload = function () {
      var jobs = Array.prototype.slice.call(document.querySelectorAll('.job'));
      var i = 0;
      (function next() {
        if (i >= jobs.length) { window.close(); return; }
        jobs.forEach(function (job, j) { job.style.display = j === i ? 'block' : 'none'; });
        i += 1;
        setTimeout(function () { window.focus(); window.print(); next(); }, 30);
      })();
    };
  </script>`;
  return `${first.slice(0, bodyStart(first))}${slips}${script}</body></html>`;
}

async function openBrowserPrint(list, existingWindow = null) {
  // Opened before the awaits below so the click that started the print still allows the popup.
  const win = existingWindow || window.open('', '_blank', 'width=360,height=700');
  if (!win) {
    window.alert('The print window was blocked. Allow pop-ups for this site in the browser, then print again.');
    return false;
  }
  try {
    const htmls = [];
    for (const config of list) htmls.push(await buildReceiptDoc(config));
    // Replaces the "Preparing" text that callers may have put in the window while the numbers were fetched.
    win.document.open();
    // A KOT and a BOT are separate print jobs (each goes to its own printer, or its own paper); anything else stays one job.
    win.document.write(list.length > 1 && list.every((c) => c.ticketKind) ? separateJobsDoc(htmls) : mergeReceiptDocs(htmls));
    win.document.close();
    return true;
  } catch (err) {
    console.error('[Print] Could not build the receipt:', err);
    win.close();
    return false;
  }
}

/** Jobs whose printer is already chosen (online orders): [{ use, printerId, title, config, requestId? }]. */
export function printJobsDirect(counterId, jobs) {
  return runAgentPrint({ counterId, jobs, browser: [], skipped: [] }, { buildDoc: buildReceiptDoc, printInBrowser: (retry) => openBrowserPrint(retry) });
}

/** The browser print dialog even where a Print Agent is set up. Call it from a click. */
export function printAsBrowser(configs) {
  return openBrowserPrint(configs);
}

/** Prints one thermal receipt (`copies` times, in the same print job) through the browser print dialog. */
export function printReceiptInBrowser(config, { copies = 1 } = {}) {
  return printReceiptsInBrowser(Array.from({ length: Math.max(1, copies) }, () => config));
}

// Safe inside an HTML attribute or element.
const qrAttr = (value) => String(value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Builds a complete thermal receipt HTML string (used for in-app preview).
 *
 * @param {object} config
 *   tableName, orderNoLabel, orderTypeLabel, dateStr, timeStr,
 *   items          – [{ name, quantity, price, lineTotal, note? }]
 *   subtotal, taxAmount, taxLabel,
 *   discountAmount, serviceChargeAmt, scPct,
 *   grandTotal, grandTotalRounded, roundOff,
 *   isPaid, receiptType ('kot'|'latest-kot'|'bill'|'paid'|'estimate'),
 *   companyBillDetails, customerPhone, waiterName,
 *   paymentMethod, receiptLabel, mergedTableNames
 */
export function buildThermalReceiptHtml(rawConfig) {
  const split = applyNicGstPrintSplit(rawConfig);
  const config = withoutCompany(split, split.restaurant || getRestaurantInfo());
  const {
    tableName       = '',
    orderNoLabel    = '',
    orderTypeLabel  = 'DINE-IN',
    dateStr         = '',
    timeStr         = '',
    items           = [],
    subtotal        = 0,
    taxAmount       = 0,
    taxLabel        = 'GST',
    cgstAmount      = undefined,
    sgstAmount      = undefined,
    // Defaults to false, not true (agent.md §8) — a caller that forgets to pass this must not
    // have GST rows fabricated onto a non-GST-registered tenant's bill (2026-08-01 fix).
    gstRegistered   = false,
    discountAmount  = 0,
    discountLabel   = 'Discount',
    vatAmount       = 0,
    serviceChargeAmt = 0,
    scPct           = 0,
    grandTotal      = 0,
    grandTotalRounded = 0,
    // Split Bill (2026-10-02) — true => the final Net Payable / Grand Total print with 2 decimals
    // ("315.00") instead of a bare whole rupee ("315"). Default false: every other bill unchanged.
    finalAmountDecimals = false,
    roundOff        = 0,
    isPaid          = false,
    receiptType     = 'bill',
    companyBillDetails = null,
    customerName    = '',
    customerPhone   = '',
    waiterName      = '',
    pax             = 0,
    paymentMethod   = '',
    splitPayments   = [],
    bankTransferDetails = null,
    upiDetails      = null,
    cardDetails     = null,
    receiptLabel    = '',
    mergedTableNames = [],
    roomNumber      = '',
    whiteBill       = false,
    // White Bill shows each item's rate with a 0.00 amount when true (Sinclairs point 54). Opt-in so
    // NC bills (same whiteBill flag) and any other caller keep the existing price-less layout.
    whiteBillShowRate = false,
    kotShortNameEnabled = false,
    hideHsnOnBillEnabled = false,
    enteredByName    = '',
    // Payment QR (2026-09-02) — paymentQrDataUri is a data: URI generated client-side (see
    // BillReceiptDialog.jsx) since this whole function runs in a bare popup document with no
    // server round-trip; encodes a live upi://pay intent for the exact amount on THIS bill, so it
    // must be regenerated per print, never cached/stored. reviewQrImage is the opposite — a
    // static, manually-uploaded image (see withAbsoluteLogo above), printed as-is.
    paymentQrEnabled = false,
    paymentQrDataUri = '',
    reviewQrEnabled  = false,
    reviewQrImage    = '',
    reviewQrLinkEnabled  = false,
    reviewQrLinkDataUri  = '',
    billCopyLabel = '',
    // KOT split by Print Station for a Print Agent (printing/printPlan.js): the station this ticket is for.
    stationName = '',
    // Tenant.botEnabled: this ticket is a numbered KOT (food) or BOT (drinks) document.
    ticketKind = '',
    ticketNo = '',
    // The text inside the QR images above, so a Print Agent can draw the same QR itself.
    paymentQrData = '',
    reviewQrLinkData = '',
  } = config;

  const isKot      = receiptType === 'kot' || receiptType === 'latest-kot';
  // "Error Compact KOT Format" (Tenant.compactKotEnabled): a separate layout; the default KOT below
  // is not touched.
  if (isKot && config.compactKot) return buildCompactKotHtml(config);
  if (receiptType === 'order-copy') return buildOrderCopyHtml(config);
  // 'latest-kot' is always a REPRINT of items already sent to the kitchen once before — set by
  // both the live "Print KOT" button (when there are no new pending items left to send, see
  // RestaurantTablesPOSModule.jsx's handlePrintKot) and PrintKotDialog.jsx's per-row reprint
  // action. Marked clearly at both the top and bottom of the ticket (not just one) so kitchen
  // staff scanning top-down don't start prepping a duplicate before reaching a bottom-only stamp.
  const isKotReprint = receiptType === 'latest-kot';
  const isEstimate = receiptType === 'estimate';
  const isDue      = receiptType === 'due';
  // White Bill: items + qty only, no prices, no totals — for guest to verify before billing
  const isWhite    = whiteBill === true;
  const R          = config.restaurant || getRestaurantInfo();

  /* ── header ── */
  const header = `
    ${R.printLogoEnabled && R.logo ? logoHtml(R) : ''}
    ${config.plainBill
      ? receiptLabel ? `<div class="c b lg mt4">Bill No: ${receiptLabel}</div>` : ''
      : `<div class="c b lg mt4">${R.name.toUpperCase()}</div>`}
    ${headerLines(R).map((line) => `<div class="c sm">${line}</div>`).join('')}
    ${orderTypeLabel === 'ROOM SERVICE' ? `
      <div class="c b mt4" style="font-size:13pt;letter-spacing:1.5px;border-top:1px dashed #999;border-bottom:1px dashed #999;padding:4px 0;">ROOM SERVICE</div>
      ${roomNumber ? `<div class="c sm" style="font-weight:700;">Room No: ${roomNumber}</div>` : ''}
    ` : ''}
    ${isDue || isKot || isWhite ? `<div class="c sm mt4">${isDue ? 'SETTLEMENT DUE' : isKot ? (ticketKind === 'BOT' ? 'BAR ORDER TICKET' : 'KITCHEN ORDER TICKET') : 'WHITE BILL'}</div>` : ''}
    ${isKot && ticketNo ? `<div class="c b lg">${qrAttr(ticketNo)}</div>` : ''}
    ${isKot && stationName ? `<div class="c b xl mt4">${qrAttr(stationName.toUpperCase())}</div>` : ''}
    ${isKotReprint ? '<div class="c b lg mt4" style="letter-spacing:2px;">*** REPRINT ***</div>' : ''}
    ${billCopyLabel ? `<div class="c b lg mt4" style="letter-spacing:2px;">*** ${billCopyLabel} ***</div>` : ''}
  `;

  /* ── meta rows ── (order: Date/Time · Table · Name · Phone · Company · GSTIN · Address · Bill No) ──
     The Order No row is commented out below (2026-12-08, client requirement): a bill shows its
     Bill No, a KOT/BOT its ticket number — never an order number alongside. */
  const R2 = (lbl, val) =>
    `<div class="sum-row"><span class="lbl">${lbl}</span><span class="sep">:</span><span class="val b">${val}</span></div>`;

  const half = (lbl, val) =>
    `<div class="h"><span class="lbl">${lbl}</span><span class="sep">:</span><span class="val">${val}</span></div>`;

  const tableDisplay = mergedTableNames.length > 0
    ? `${tableName} + ${mergedTableNames.join(', ')}`
    : tableName;

  const metaRows = [
    /* Date + Time — two equal columns */
    (dateStr && timeStr)
      ? `<div class="sum-pair">${half('Time', timeStr)}${half('Date', dateStr)}</div>`
      : timeStr  ? R2('Time',  timeStr)
      : dateStr  ? R2('Date',  dateStr)
      : null,

    tableDisplay && R2('Table', tableDisplay),
    roomNumber   && R2('Room No', `<strong>${roomNumber}</strong>`),

    /* Name + Phone — two equal columns */
    (customerName && customerPhone)
      ? `<div class="sum-pair">${half('Name', customerName)}${half('Ph', customerPhone)}</div>`
      : customerName  ? R2('Name',  customerName)
      : customerPhone ? R2('Phone', customerPhone)
      : null,

    companyBillDetails?.enabled        && R2('Company', companyBillDetails.companyName || ''),
    companyBillDetails?.gstin          && R2('GSTIN',   companyBillDetails.gstin),
    companyBillDetails?.billingAddress && R2('Address', companyBillDetails.billingAddress),
    companyBillDetails?.billingState   && R2('State',   `${companyBillDetails.billingState}${companyBillDetails.billingStateCode ? ` (${companyBillDetails.billingStateCode})` : ''}`),
    companyBillDetails?.billingPincode && R2('PIN',     companyBillDetails.billingPincode),
    receiptLabel && !config.plainBill && R2('Bill No',  `<strong style="letter-spacing:1px">${receiptLabel}</strong>`),
    // Order No row commented out (2026-12-08, client requirement): documents show only their
    // own number — Bill No on a bill, KOT/BOT number on a ticket slip.
    // orderNoLabel && R2('Order No', orderNoLabel),
    waiterName   && R2('Waiter',   waiterName),
    // Pax (2026-09-22 fix) — same unconditional both-KOT-and-bill treatment as Waiter above.
    Number(pax) > 0 && R2('Pax', String(pax)),
    // Entered By (2026-09-02) — who actually sent/reprinted this KOT, KOT tickets only (never on
    // the customer bill). Sourced from the currently logged-in user at print time, not from the
    // order's assigned Waiter above (a different person may be sending the KOT).
    isKot && enteredByName && R2('Entered By', enteredByName),
  ].filter(Boolean).join('');

  /* ── item rows ── */
  // Show HSN column on any non-KOT, non-white bill whenever at least one item carries an HSN code.
  const hasHsn = !isKot && !isWhite && !hideHsnOnBillEnabled && items.some((item) => item.hsn);

  const whiteShowRate = isWhite && whiteBillShowRate === true;
  const itemTableHeader = (isKot || (isWhite && !whiteShowRate))
    ? `<div class="row b"><span class="name">ITEM</span><span class="qty">QTY</span></div>`
    : hasHsn
      ? `<div class="row b"><span class="name" style="display:flex;justify-content:space-between"><span>ITEM</span><span style="font-size:8pt">HSN</span></span><span class="qty">QTY</span><span class="rate">RATE</span><span class="amt">TOTAL</span></div>`
      : `<div class="row b"><span class="name">ITEM</span><span class="qty">QTY</span><span class="rate">RATE</span><span class="amt">TOTAL</span></div>`;

  const itemRows = (isKot ? items : mergeBillLines(items)).map((item) => {
    const noteText = isKot || isWhite ? item.note : shownNote(item);
    const isDiscNote = !isKot && !isWhite && Number(item.itemDiscAmt) > 0;
    const note = noteText ? `<div class="note${isDiscNote ? ' b disc-note' : ''}">${noteText}</div>` : '';
    const qtyDisplay = item.selectedUom ? `${item.quantity}&nbsp;${item.selectedUom}` : String(item.quantity || '');
    if (isKot || isWhite) {
      // Short name only applies to KOT tickets, and only when the tenant has the feature
      // enabled — White Bill always shows the full item name.
      const displayName = (isKot && kotShortNameEnabled && item.shortName) ? item.shortName : item.name;
      // Rate Option label (2026-09-23 fix) — e.g. "300ml" tea, sold via a named Rate Option
      // (item.rateLabel), NOT the UOM/peg-size picker (item.selectedUom, already shown in
      // qtyDisplay above). The bill print already showed this as a note below the item name;
      // the KOT branch returned before ever checking rateLabel, so kitchen/bar staff had no way
      // to see which size was ordered for anything sold this way.
      const kotRateNote = item.rateLabel ? `<div class="note">${item.rateLabel}</div>` : '';
      if (whiteShowRate) {
        return `<div class="row"><span class="name">${displayName}</span><span class="qty">${qtyDisplay}</span><span class="rate">${(Number(item.price) || 0).toFixed(2)}</span><span class="amt b">0.00</span></div>${kotRateNote}${note}`;
      }
      return `<div class="row"><span class="name">${displayName}</span><span class="qty b">${qtyDisplay}</span></div>${kotRateNote}${note}`;
    }
    const price = (Number(item.price) || 0).toFixed(2);
    const total = grossAmount(item).toFixed(2);
    const hsnCode = item.hsn || '';
    const nameCell = hasHsn
      ? `<span class="name" style="display:flex;justify-content:space-between;align-items:flex-start"><span style="flex:1;word-break:break-word;padding-right:3px">${item.name}</span><span style="font-size:8pt;color:#000;white-space:nowrap">${hsnCode || '—'}</span></span>`
      : `<span class="name">${item.name}</span>`;
    // Rate Option label shown as-is (e.g. "300 ml") — the trailing word "rate" was removed at the
    // client's request (Sinclairs point 52).
    const rateNote =
      (item.rateLabel ? `<div class="note">${item.rateLabel}</div>` : '') +
      (isHappyHourLine(item) ? `<div class="note">${happyHourNote(item)}</div>` : '');
    return `<div class="row"${isDiscNote ? ` data-disc="${noteText}"` : ''}>${nameCell}<span class="qty">${qtyDisplay}</span><span class="rate">${price}</span><span class="amt b">${total}</span></div>${rateNote}${note}`;
  }).join('');

  /* ── summary ── */
  const S  = (lbl, val, cls = '') =>
    `<div class="sum-row ${cls}"><span class="lbl">${lbl}</span><span class="sep"> </span><span class="val">${val}</span></div>`;
  const Sb = (lbl, val, cls = '') =>
    `<div class="sum-row ${cls}"><span class="lbl b">${lbl}</span><span class="sep"> </span><span class="val b">${val}</span></div>`;

  // Subtotal/Discount/Service Charge (2026-09-11, agent.md bug fix) — used to round to a whole
  // rupee (formatINRPlain) while CGST/SGST/Round Off right below keep 2 decimals, so the printed
  // numbers didn't actually add up (e.g. a ₹235.10 discount showed as "Rs.235", making Subtotal −
  // Discount look wrong by 10 paise). Now consistent 2-decimal precision across every money line
  // on the bill except the final rounded Grand Total/Net Payable, which is intentionally a whole
  // rupee (that's what round-off exists for).
  const hhSaved = rawConfig.hideHappyHourSavings ? 0 : happyHourSavings(items);

  const itemDisc = itemDiscountTotal(items);
  const totals = billTotals(items, subtotal, discountAmount);

  const summaryHtml = (!isKot && !isWhite) ? `
    <div class="dash"></div>
    ${S('Subtotal', `Rs.${formatINRPlainDecimal(totals.gross)}`)}
    ${itemDisc > 0 ? `<div class="sum-row xl"><span class="lbl b" style="width:auto;flex:1">Item Discount</span><span class="val b" style="flex:0 0 auto">-Rs.${formatINRPlainDecimal(itemDisc)}</span></div>` : ''}
    ${discountAmount > 0 ? `<div class="sum-row xl"><span class="lbl b" style="width:auto;flex:1">${discountLabel}</span><span class="val b" style="flex:0 0 auto">-Rs.${formatINRPlainDecimal(Number(discountAmount))}</span></div>` : ''}
    ${totals.discounted ? Sb('Total', `Rs.${formatINRPlainDecimal(totals.total)}`, 'lg') : ''}
    ${scPct > 0 ? S(`Svc Chg(${scPct}%)`, `Rs.${formatINRPlainDecimal(Number(serviceChargeAmt))}`) : ''}
    ${vatAmount > 0 ? S(vatRowLabel(taxLabel), `Rs.${formatINRPlainDecimal(Number(vatAmount))}`) : ''}
    ${!gstRegistered || vatAmount > 0 || !(taxAmount > 0) ? ''
      : cgstAmount !== undefined
        ? S(`CGST${halfRateSuffix(taxLabel)}`, `Rs.${formatINRPlainDecimal(Number(cgstAmount))}`) + S(`SGST${halfRateSuffix(taxLabel)}`, `Rs.${formatINRPlainDecimal(Number(sgstAmount))}`)
        : S(`CGST${halfRateSuffix(taxLabel)}`, `Rs.${formatINRPlainDecimal((taxAmount / 2))}`) + S(`SGST${halfRateSuffix(taxLabel)}`, `Rs.${formatINRPlainDecimal((taxAmount / 2))}`)
    }
    <div class="solid"></div>
    ${Math.abs(roundOff) >= 0.005
      ? Sb('GRAND TOTAL', `Rs.${formatINRPlainDecimal(Number(grandTotal))}`, 'xl') +
        S('Round Off', `${roundOff > 0 ? '+' : ''}${formatINRPlainDecimal(roundOff)}`, 'sm mt4') +
        '<div class="solid"></div>' +
        Sb('Net Payable', `Rs.${finalAmountDecimals ? formatINRPlainDecimal(Number(grandTotalRounded)) : grandTotalRounded}`, 'xl')
      : Sb('GRAND TOTAL', `Rs.${finalAmountDecimals ? formatINRPlainDecimal(Number(grandTotalRounded)) : grandTotalRounded}`, 'xl')
    }
    ${hhSaved > 0 ? `<div class="c b mt4">You saved Rs.${hhSaved.toFixed(2)} (Happy Hour)</div>` : ''}
    <div class="dash"></div>
  ` : '<div class="dash"></div>';

  /* ── Payment QR / Review QR ── */
  // Payment QR: only where money is genuinely still owed (due / not-yet-paid bill copy) — never
  // on an already-paid receipt (nothing left to scan-and-pay), KOT, White Bill (no real total to
  // encode) or Estimate (not a real bill to pay against).
  const paymentQrHtml = (paymentQrEnabled && paymentQrDataUri && !isPaid && !isKot && !isWhite && !isEstimate)
    ? `<div class="c mt4"><img src="${paymentQrDataUri}" data-qr="${qrAttr(paymentQrData)}" style="width:120px;height:120px;" alt="Payment QR" /><div class="c sm mt4">Scan to Pay via UPI</div></div>`
    : '';
  // Review QR: shown once the guest has actually paid — the natural moment to ask for a review.
  const reviewQrHtml = (reviewQrEnabled && reviewQrImage && isPaid)
    ? `<div class="c mt4"><img src="${reviewQrImage}" style="width:100px;height:100px;" alt="Review QR" /><div class="c sm mt4">Scan to Leave a Review</div></div>`
    : '';
  // Review QR — link method: independent of reviewQrHtml's uploaded-image method above; both can
  // render together when both switches are on (agent.md §8 only requires an OFF feature be
  // absent, not that two simultaneously-ON methods collapse into one).
  const reviewQrLinkHtml = (reviewQrLinkEnabled && reviewQrLinkDataUri && isPaid)
    ? `<div class="c mt4"><img src="${reviewQrLinkDataUri}" data-qr="${qrAttr(reviewQrLinkData)}" style="width:100px;height:100px;" alt="Review QR" /><div class="c sm mt4">Scan to Leave a Review</div></div>`
    : '';

  /* ── footer stamp ── */
  const footerHtml = isDue
    ? `
      <div class="c b mt4">PAYMENT: BTC — SETTLEMENT PENDING</div>
      <div class="c mt4"><div class="paid-stamp" style="letter-spacing:5px">DUE</div></div>
      <div class="c sm mt8">Please settle the amount at earliest convenience.</div>
      ${paymentQrHtml}
      ${config.plainBill ? '' : '<div class="c sm mt4" style="opacity:0.45">POWERED BY SOFTYNEX</div>'}
    `
    : isPaid
    ? `
      <div class="c b mt4">PAYMENT: ${paymentMethodPrintLabel(paymentMethod, 'CASH')}</div>
      ${paymentMethod === 'split' && splitPayments?.length > 0
        ? splitPayments.map((p) => `<div class="sum-row sm"><span class="lbl">${paymentMethodPrintLabel(p.method)}</span><span class="sep"> </span><span class="val">Rs.${formatINRPlainDecimal(parseFloat(p.amount || 0))}</span></div>`).join('')
        : ''}
      ${paymentMethod === 'banktransfer' && bankTransferDetails?.bankName
        ? `<div class="c sm mt4">Bank: ${bankTransferDetails.bankName}${bankTransferDetails.utrId ? ` · UTR: ${bankTransferDetails.utrId}` : ''}</div>`
        : ''}
      ${paymentMethod === 'upi' && (upiDetails?.app || upiDetails?.transactionId)
        ? `<div class="c sm mt4">${upiDetails.app ? upiDetails.app : ''}${upiDetails.app && upiDetails.transactionId ? ' · ' : ''}${upiDetails.transactionId ? `Txn: ${upiDetails.transactionId}` : ''}</div>`
        : ''}
      ${paymentMethod === 'card' && (cardDetails?.cardNo || cardDetails?.utrId)
        ? `<div class="c sm mt4">${cardDetails.cardNo ? `Card: ${cardDetails.cardNo}` : ''}${cardDetails.cardNo && cardDetails.utrId ? ' · ' : ''}${cardDetails.utrId ? `UTR: ${cardDetails.utrId}` : ''}</div>`
        : ''}
      <div class="c mt4"><div class="paid-stamp">PAID</div></div>
      <div class="c sm mt8">Thank you for visiting!</div>
      ${reviewQrHtml}
      ${reviewQrLinkHtml}
      ${config.plainBill ? '' : '<div class="c sm mt4" style="opacity:0.45">POWERED BY SOFTYNEX</div>'}
    `
    : isWhite
    ? `<div class="c mt4"><div class="stamp">WHITE BILL</div></div>
       <div class="c sm mt4" style="opacity:0.55">Prices not shown — for verification only</div>`
    : isKot
    ? (isKotReprint
        ? `<div class="c mt4"><div class="stamp">REPRINT</div></div>`
        : `<div class="c mt4"><div class="stamp">${ticketKind || 'KOT'} COPY</div></div>`)
    : isEstimate
    ? `<div class="c mt4"><div class="stamp">ESTIMATE</div></div>`
    : `<div class="c mt4"><div class="stamp">BILL COPY</div></div>${paymentQrHtml}`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>${isPaid ? 'Receipt' : isKot ? 'KOT' : isEstimate ? 'Estimate' : 'Bill'} — ${tableName}</title>
  <style>${THERMAL_CSS}</style>
</head>
<body>
  ${isEstimate ? '<div class="watermark">NOT FOR PAYMENT</div>' : ''}
  ${header}
  <div class="dash"></div>
  ${metaRows}
  <div class="dash"></div>
  ${itemTableHeader}
  <div class="dash"></div>
  ${itemRows}
  ${summaryHtml}
  ${footerHtml}
  ${!isPaid && !isDue && !isKot && !isWhite ? '<div class="c b mt4">Thank You, Visit Again</div>' : ''}
  ${endLine(R) ? `<div class="c b mt4" style="font-size:11pt">${endLine(R)}</div>` : ''}
  <div class="c sm mt8" style="opacity:0.35">— end of receipt —</div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
      window.addEventListener('afterprint', function () { window.close(); });
    };
  <\/script>
</body>
</html>`;
}

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Online order copy: laid out like the bill a restaurant puts in a Swiggy / Zomato bag. Printed at accept,
// so it has no bill number. The phone draws the same (agent_blocks.dart): change both.
function buildOrderCopyHtml(config) {
  const {
    items = [], whiteBill = false, dateStr = '', timeStr = '', orderTypeLabel = '', orderNoLabel = '',
    customerName = '', customerPhone = '', subtotal = 0, taxAmount = 0, vatAmount = 0, gstRegistered = false,
    taxLabel = 'GST', roundOff = 0, grandTotalRounded = 0, platformName = '', platformOrderId = '', outletName = '',
    cashierName = '', customerNote = '', taxByPlatform = false, orderCopyPayment = ''
  } = config;
  const R = config.restaurant || getRestaurantInfo();
  const money = (value) => `Rs.${formatINRPlainDecimal(Number(value))}`;
  const small = (value) => (value ? `<div class="c sm">${value}</div>` : '');
  const meta = (label, value) =>
    value ? `<div class="sum-row"><span class="lbl">${label}</span><span class="sep">:</span><span class="val b">${escapeHtml(value)}</span></div>` : '';
  const sum = (label, value, cls = '') =>
    `<div class="sum-row ${cls}"><span class="lbl">${label}</span><span class="sep"> </span><span class="val">${value}</span></div>`;
  const priced = !whiteBill;
  const totalQty = items.reduce((total, item) => total + (Number(item.quantity) || 0), 0);

  const rows = items.map((item) => {
    const cells = priced
      ? `<span class="qty">${item.quantity}</span><span class="rate">${(Number(item.price) || 0).toFixed(2)}</span><span class="amt b">${(Number(item.lineTotal) || 0).toFixed(2)}</span>`
      : `<span class="qty b">${item.quantity}</span>`;
    const note = item.note ? `<div class="note">${escapeHtml(item.note)}</div>` : '';
    return `<div class="row"><span class="name">${escapeHtml(item.name)}</span>${cells}</div>${note}`;
  }).join('');

  const tax = !priced ? ''
    : Number(vatAmount) > 0 ? sum(vatRowLabel(taxLabel), money(vatAmount))
    : gstRegistered && taxAmount > 0 ? sum('CGST', money(taxAmount / 2)) + sum('SGST', money(taxAmount / 2))
    : '';
  const totals = priced
    ? sum('Sub Total', money(subtotal)) + tax
      + (Math.abs(roundOff) >= 0.005 ? sum('Round Off', `${roundOff > 0 ? '+' : ''}${formatINRPlainDecimal(roundOff)}`) : '')
      + '<div class="solid"></div>'
      + sum('Grand Total', `Rs.${grandTotalRounded}`, 'b xl')
    : '';
  // A barcode of the platform's order id. A Print Agent draws it; the browser print shows the number only.
  const barcode = /^[A-Za-z0-9-]{4,30}$/.test(platformOrderId)
    ? `<div class="c mt8" data-barcode="${platformOrderId}"></div><div class="c sm">${platformOrderId}</div>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Order copy — ${escapeHtml(orderNoLabel)}</title>
  <style>${THERMAL_CSS}</style>
</head>
<body>
  ${R.printLogoEnabled && R.logo ? logoHtml(R) : ''}
  <div class="c b lg mt4">${R.name.toUpperCase()}</div>
  ${small(R.address)}${small(R.city)}${small(R.pin && `PIN: ${R.pin}`)}${small(R.stateName && `State: ${R.stateName}`)}
  ${small(R.tel && `Tel: ${R.tel}`)}${small(R.gstin && `GSTIN: ${R.gstin}`)}${small(R.fssai && `FSSAI: ${R.fssai}`)}
  <div class="dash"></div>
  <div class="c b lg">From ${escapeHtml(platformName)}${platformOrderId ? ` [${escapeHtml(platformOrderId)}]` : ''}</div>
  ${small(escapeHtml(outletName))}
  <div class="c sm">ORDER COPY</div>
  <div class="dash"></div>
  ${meta('Name', customerName)}${meta('Phone', customerPhone)}
  ${meta('Date', [dateStr, timeStr].filter(Boolean).join(' '))}
  <div class="c b lg mt4">${orderTypeLabel}</div>
  ${meta('Cashier', cashierName)}${meta('Order No', orderNoLabel)}
  <div class="dash"></div>
  <div class="row b"><span class="name">ITEM</span><span class="qty">QTY</span>${priced ? '<span class="rate">PRICE</span><span class="amt">AMOUNT</span>' : ''}</div>
  <div class="dash"></div>
  ${rows}
  <div class="dash"></div>
  ${sum('Total Qty', totalQty)}
  ${totals}
  <div class="solid"></div>
  ${orderCopyPayment ? `<div class="c b mt4">${escapeHtml(orderCopyPayment)}</div>` : ''}
  ${customerNote ? `<div class="b mt4">Customer Notes: ${escapeHtml(customerNote)}</div>` : ''}
  <div class="dash"></div>
  ${taxByPlatform ? '<div class="c sm">Tax to be paid under section 9(5) by ECO</div>' : ''}
  ${barcode}
  <div class="c sm mt4">Not a tax invoice</div>
  <div class="c b mt4">Thanks</div>
  <div class="c sm mt8" style="opacity:0.35">— end of receipt —</div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
      window.addEventListener('afterprint', function () { window.close(); });
    };
  <\/script>
</body>
</html>`;
}

// Compact KOT ("Error Compact KOT Format"): centred head, who sent it, then Item / Special Note / Qty.
// `compactKotNo` is the table-wise KOT number or the order number; `kotRunning` is true from the second
// KOT of a table on; 'latest-kot' is a reprint.
function buildCompactKotHtml(config) {
  const {
    receiptType, tableName = '', mergedTableNames = [], orderTypeLabel = '', roomNumber = '', items = [],
    enteredByName = '', kotShortNameEnabled = false, compactKotNo = '', kotRunning = false, billCopyLabel = '', stationName = '',
    ticketKind = '', ticketNo = '',
  } = config;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${pad(now.getFullYear() % 100)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const orderType = String(orderTypeLabel).toLowerCase().replace(/(^|[\s-])[a-z]/g, (m) => m.toUpperCase()).replace(/-/g, ' ');
  const tables = mergedTableNames.length ? `${tableName} + ${mergedTableNames.join(', ')}` : tableName;
  const isReprint = receiptType === 'latest-kot';

  const rows = items.map((item) => {
    const name = (kotShortNameEnabled && item.shortName) ? item.shortName : item.name;
    const qty = item.selectedUom ? `${item.quantity} ${item.selectedUom}` : String(item.quantity || '');
    return `<tr><td class="ck-item">${escapeHtml(String(name || '').toUpperCase())}</td>`
      + `<td class="ck-note">${item.note || item.notes ? `[Note]<br/>${escapeHtml(item.note || item.notes)}` : ''}</td>`
      + `<td class="ck-qty">${escapeHtml(qty)}</td></tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>${ticketKind || 'KOT'} — ${escapeHtml(tableName)}</title>
  <style>${THERMAL_CSS}
  /* Only the order type and table are bold on this ticket. */
  body { font-weight: 400; }
  .b { font-weight: 900; }
  .ck-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .ck-table th { text-align: left; font-weight: 400; vertical-align: top; padding: 2px 0; }
  .ck-table td { vertical-align: top; padding: 3px 3px 3px 0; word-break: break-word; }
  .ck-table { font-size: 9pt; line-height: 1.5; }
  .ck-note { font-style: italic; font-size: 8pt; }
  .ck-table .ck-qty { text-align: right; padding-right: 0; }
  </style>
</head>
<body>
  ${kotRunning ? '<div class="c">Running Table</div>' : ''}
  <div class="c">${stamp}</div>
  <div class="c">${ticketNo ? escapeHtml(ticketNo) : `${ticketKind || 'KOT'} - ${escapeHtml(compactKotNo)}`}</div>
  <div class="c b">${escapeHtml(orderType)}</div>
  ${stationName ? `<div class="c b">${escapeHtml(stationName)}</div>` : ''}
  ${roomNumber ? `<div class="c b">Room No: ${escapeHtml(roomNumber)}</div>` : `<div class="c b">Table No: ${escapeHtml(tables)}</div>`}
  ${billCopyLabel ? `<div class="c b mt4">*** ${escapeHtml(billCopyLabel)} ***</div>` : ''}
  <div class="dash"></div>
  <div>Entry By: ${escapeHtml(enteredByName)}</div>
  <div class="dash"></div>
  <table class="ck-table">
    <colgroup><col style="width:52%"/><col style="width:34%"/><col style="width:14%"/></colgroup>
    <thead><tr><th>Item</th><th style="white-space:nowrap">Special Note</th><th class="ck-qty">Qty.</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="dash"></div>
  <div class="c" style="margin-top:16px;"><div class="stamp">${isReprint ? 'REPRINT' : `${ticketKind || 'KOT'} COPY`}</div></div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
      window.addEventListener('afterprint', function () { window.close(); });
    };
  <\/script>
</body>
</html>`;
}

// Daily Sales Report — thermal print (2026-08-11). Browser print: click Print, the popup opens and
// the print dialog fires automatically via the onload script below, same as
// buildThermalReceiptHtml's bills.
function buildDailySalesReportHtml(config) {
  const { dateRangeLabel = '', rows = [], totals = null, mtd = 0, apd = 0 } = config;
  const R = config.restaurant || getRestaurantInfo();
  const rupee = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

  const sumRow = (lbl, val) =>
    `<div class="sum-row"><span class="lbl">${lbl}</span><span class="sep">:</span><span class="val b">${val}</span></div>`;

  // Cash/Card/UPI/BTC + APC (2026-09-02, client requirements batch — brain.md §144).
  const dayBlock = (row, isTotal = false) => `
    <div class="dash"></div>
    <div class="${isTotal ? 'c b' : 'b'} mt4">${isTotal ? 'TOTAL' : row.dateLabel}</div>
    ${sumRow('Food Sale', rupee(row.foodSale))}
    ${sumRow('Beverage Sale', rupee(row.beverageSale))}
    ${sumRow('Liquor Sale', rupee(row.liquorSale))}
    ${sumRow('Net Sale', rupee(row.netSale))}
    ${sumRow('Tax', rupee(row.tax))}
    ${sumRow('Gross Sale', rupee(row.grossSale))}
    ${sumRow('Cash', rupee(row.cash))}
    ${sumRow('Card', rupee(row.card))}
    ${sumRow('UPI', rupee(row.upi))}
    ${sumRow('BTC', rupee(row.btc))}
    ${sumRow('APC', rupee(row.apc))}
    ${sumRow('Pax', row.pax || 0)}
  `;

  const header = `
    <div class="c b lg mt4">${R.name.toUpperCase()}</div>
    ${R.address ? `<div class="c sm">${R.address}</div>` : ''}
    ${R.city    ? `<div class="c sm">${R.city}</div>`    : ''}
    ${R.tel     ? `<div class="c sm">Tel: ${R.tel}</div>` : ''}
    ${R.gstin   ? `<div class="c sm">GSTIN: ${R.gstin}</div>` : ''}
    <div class="c sm mt4">DAILY SALES REPORT</div>
    ${dateRangeLabel ? `<div class="c sm">${dateRangeLabel}</div>` : ''}
  `;

  // MTD/APD (2026-09-02) — range-independent summary figures (see reportController.js's
  // getDailySalesReport), so they're printed once at the end, not per day.
  const summaryBlock = `
    <div class="dash"></div>
    ${sumRow('MTD (This Month)', rupee(mtd))}
    ${sumRow('APD (Avg / Day)', rupee(apd))}
  `;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Daily Sales Report</title>
  <style>${THERMAL_CSS}</style>
</head>
<body>
  ${header}
  ${rows.length === 0
    ? '<div class="dash"></div><div class="c sm mt4">No sales in this period</div>'
    : rows.map((r) => dayBlock(r)).join('')}
  ${rows.length > 1 && totals ? dayBlock(totals, true) : ''}
  ${summaryBlock}
  <div class="dash"></div>
  <div class="c sm mt8" style="opacity:0.35">— end of report —</div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
      window.addEventListener('afterprint', function () { window.close(); });
    };
  <\/script>
</body>
</html>`;
}

// Opens the Daily Sales Report in a print-preview popup and auto-fires the browser print dialog
// — same window.open convention every other thermal print helper here uses. Returns true/false so
// the caller can warn staff if the popup was blocked.
export function printDailySalesReport(config) {
  const enriched = { ...config, restaurant: config.restaurant || getRestaurantInfo() };
  const html = buildDailySalesReportHtml(enriched);
  const win = window.open('', '_blank', 'width=360,height=700');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// A4 receipt printing (2026-07-13) — an alternative to the 80mm thermal receipt
// above for tenants who want a formal, full-page bill instead of (or alongside)
// fast thermal printing. Takes the SAME config shape as buildThermalReceiptHtml
// (both are built from buildReceiptConfig()-style objects) so callers only need
// to pick which builder to use, not build a second payload. Ported from the
// hotel module's A4 template (HotelBillingDialog.jsx's generateHotelBillHTML) —
// same page/section/grid CSS conventions. All A4 bills (restaurant/hotel/banquet) now share the
// same green accent (#16A34A, 2026-08-08 — previously each module had its own color) so every
// printed A4 bill looks visually consistent regardless of which module produced it.
// Always printed via a plain browser popup (window.print()).
// ─────────────────────────────────────────────────────────────────────────────

// Was a static module-level string until 2026-08-20 — now a function of headerAlignment so
// `.hdr`'s text-align can follow the tenant's Super Admin setting (previously hardcoded 'center'
// for restaurant, unlike hotel/banquet's A4 templates which already read it). Callers pass the
// resolved printConfig's headerAlignment; every other rule stays identical for every caller.
const buildA4Css = (headerAlignment) => `
  @page { size: A4 portrait; margin: 5mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #222; background: #fff; }
  .page { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 12mm 14mm 14mm; }

  .hdr { position: relative; text-align: ${headerAlignment || 'center'}; border-bottom: 2px solid #16A34A; padding-bottom: 8px; margin-bottom: 8px; }
  .hdr-name { font-size: 18px; font-weight: 700; letter-spacing: 1px; color: #16A34A; }
  .hdr-logo { max-height: 80px; max-width: 220px; object-fit: contain; }
  .hdr-logo.pos-left  { position: absolute; left: 0; top: 0; }
  .hdr-logo.pos-right { position: absolute; right: 0; top: 0; }
  .hdr-logo.pos-center{ display: block; margin: 0 auto 6px; }
  .hdr-sub  { font-size: 10px; color: #555; margin-top: 2px; line-height: 1.6; }
  .hdr-gstin{ font-size: 10px; font-weight: 600; color: #333; margin-top: 3px; }

  .inv-bar { background: #16A34A; color: #fff; text-align: center; font-weight: 700;
             font-size: 13px; padding: 5px 0; letter-spacing: 1.5px; margin: 8px 0; }

  .sec { background: #16A34A; color: #fff; padding: 3.5px 10px; font-weight: 700; font-size: 10.5px;
         margin-top: 8px; letter-spacing: 0.3px; }

  .grid { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #ccc; border-top: none; }
  .dc   { padding: 4px 10px; border-bottom: 1px solid #eee; font-size: 10.5px; display: flex; gap: 5px; }
  .dc:nth-child(odd) { border-right: 1px solid #eee; }
  .dc.full { grid-column: 1 / -1; }
  .lbl { font-weight: 600; min-width: 90px; color: #555; flex-shrink: 0; }

  table.items { width: 100%; border-collapse: collapse; border: 1px solid #ccc; border-top: none; }
  table.items thead th { background: #ffece3; padding: 5px 8px; text-align: left; border-bottom: 1px solid #ffd0b8; font-size: 10.5px; }
  table.items th.cr, table.items td.cr { text-align: right; }
  table.items th.cn, table.items td.cn { text-align: center; }
  table.items td { padding: 4px 8px; border-bottom: 1px solid #f0f0f0; font-size: 11px; }
  table.items .note { font-style: italic; font-size: 9.5px; color: #777; }

  .totals { border: 1px solid #ccc; border-top: none; }
  .tr     { display: flex; justify-content: space-between; padding: 4.5px 12px; border-bottom: 1px solid #eee; font-size: 11px; }
  .tr.disc  { color: #16a34a; }
  .tr.grand { font-weight: 700; font-size: 12px; background: #ffece3; padding: 6px 12px; }

  .net-band { display: flex; justify-content: space-between; align-items: center;
    background: #16A34A; color: #fff; padding: 7px 12px; font-weight: 700; font-size: 13px; margin-top: 8px; }

  .badge { display: inline-block; padding: 3px 10px; border-radius: 4px; font-size: 11px; font-weight: 700; margin-top: 6px; }
  .badge.paid     { background: #dcfce7; color: #16a34a; border: 1px solid #bbf7d0; }
  .badge.due      { background: #fff3e0; color: #f7931a; border: 1px solid #fed7aa; }
  .badge.estimate { background: #fef9c3; color: #854d0e; border: 1px solid #fde047; }
  .badge.white    { background: #e0f7fa; color: #0891b2; border: 1px solid #80deea; }

  .est-watermark { position: fixed; top: 38%; left: 50%; transform: translate(-50%,-50%) rotate(-35deg);
    font-size: 80px; font-weight: 900; color: rgba(0,0,0,0.055); white-space: nowrap; pointer-events: none; z-index: 0; letter-spacing: 6px; }

  .footer { margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; }
  .sig { text-align: center; }
  .sig-line { border-top: 1px solid #555; padding-top: 5px; font-size: 10px; color: #666; margin-top: 24px; }

  /* GST E-Invoice (2026-08-23) — IRN + Ack details + scannable QR, standard placement on an
     Indian e-invoice's printed copy (bottom of the tax invoice, above the signature block). */
  .einv-block { display: flex; align-items: center; gap: 10px; border: 1px solid #ccc; padding: 8px 10px; margin-top: 10px; }
  .einv-qr { width: 70px; height: 70px; flex-shrink: 0; }
  .einv-details { font-size: 9.5px; color: #333; line-height: 1.6; word-break: break-all; }
  .einv-details .lbl { font-weight: 700; min-width: 0; }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 8mm 10mm 10mm; }
    /* Split Bill "Print All"/"Reprint" (2026-08-14) — multiple bills merged into one document
       (buildA4ReceiptHtmlMulti) each get their own .page div; this starts every page after the
       first on a fresh sheet, whether printed directly or saved as a multi-page PDF. No-op for
       every other A4 caller (single .page per document, nothing to break before). */
    .page + .page { page-break-before: always; }
  }
`;

/**
 * Builds a full-page A4 receipt HTML string — same config shape as
 * buildThermalReceiptHtml (see that function's doc comment for every field).
 * Not used for KOT — this is a customer-facing bill/receipt template only.
 */
// `existingWindow` (2026-08-13, agent.md) — optional, for a caller printing MULTIPLE A4 receipts
// in one action (e.g. Split Bill's "Print All"). Pass an already-open window (opened synchronously,
// before any `await`, so it's still inside the original click's user-activation) instead of letting
// this function open its own — window.open() calls made AFTER an await are no longer considered
// part of the triggering click by most browsers and get silently popup-blocked, so a loop that
// awaits a bill number then calls this function per bill would only ever get the first bill's
// window through; every one after it silently vanishes with no error. Defaults to the previous
// behavior (opens its own window) for every other call site.
export function printA4ReceiptInBrowser(config, existingWindow = null) {
  const enriched = { ...config, restaurant: config.restaurant || getRestaurantInfo() };
  const html = buildA4ReceiptHtml(enriched);
  const win  = existingWindow || window.open('', '_blank', 'width=900,height=700');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}

// Renders just the `<div class="page">…</div>` block for one bill — extracted (2026-08-14) from
// buildA4ReceiptHtml so a caller printing several bills as one merged document
// (buildA4ReceiptHtmlMulti, Split Bill's Print All/Reprint) can emit N page divs into a single
// <html> instead of N separate documents/windows. All the actual per-bill rendering logic
// (badges, item rows, totals, payment reference line) lives here unchanged; buildA4ReceiptHtml
// below is now a thin single-page wrapper kept for every other existing A4 caller.
function buildA4PageHtml(rawConfig) {
  const split = applyNicGstPrintSplit(rawConfig);
  const config = withoutCompany(split, split.restaurant || getRestaurantInfo());
  const {
    tableName       = '',
    orderNoLabel    = '',
    orderTypeLabel  = 'DINE-IN',
    dateStr         = '',
    timeStr         = '',
    items           = [],
    subtotal        = 0,
    taxAmount       = 0,
    taxLabel        = 'GST',
    cgstAmount      = undefined,
    sgstAmount      = undefined,
    // Defaults to false, not true (agent.md §8) — a caller that forgets to pass this must not
    // have GST rows fabricated onto a non-GST-registered tenant's bill (2026-08-01 fix).
    gstRegistered   = false,
    discountAmount  = 0,
    discountLabel   = 'Discount',
    vatAmount       = 0,
    serviceChargeAmt = 0,
    scPct           = 0,
    grandTotal      = 0,
    grandTotalRounded = 0,
    roundOff        = 0,
    isPaid          = false,
    receiptType     = 'bill',
    companyBillDetails = null,
    customerName    = '',
    customerPhone   = '',
    waiterName      = '',
    pax             = 0,
    paymentMethod   = '',
    splitPayments   = [],
    bankTransferDetails = null,
    upiDetails      = null,
    cardDetails     = null,
    receiptLabel    = '',
    mergedTableNames = [],
    roomNumber      = '',
    // Guest/Stay Details (2026-09-03, agent.md) — set only when this bill is tied to a hotel
    // booking (Room Service / Post to Room), fetched from the booking itself since the Order only
    // ever denormalizes hotelGuestName/hotelRoomNumber. { phone, address, companyName, gstin,
    // arrivalDate, arrivalTime, departureDate, departureTime, nights, pax } | null. When present,
    // BILL DETAILS below is replaced with the same GUEST DETAILS / STAY DETAILS section pair (same
    // labels/order) the Hotel's own generateHotelBillHTML prints, so a hotel guest's restaurant
    // bill reads like part of the same stay, not a disconnected pure-restaurant receipt. Every
    // other bill (dine-in/takeaway/delivery, no booking) leaves this null and renders exactly as
    // before.
    stayDetails     = null,
    whiteBill       = false,
    whiteBillShowRate = false,
    // GST E-Invoice (2026-08-23) — { irn, ackNo, ackDate, qrImage } or null/absent. See
    // buildReceiptConfig() in BillingRegister.jsx for how this gets populated.
    einvoice        = null,
    hideHsnOnBillEnabled = false,
    paymentQrEnabled = false,
    paymentQrDataUri = '',
    reviewQrEnabled  = false,
    reviewQrImage    = '',
    reviewQrLinkEnabled  = false,
    reviewQrLinkDataUri  = '',
    billCopyLabel = '',
  } = config;

  const isEstimate = receiptType === 'estimate';
  const isDue      = receiptType === 'due';
  const isWhite    = whiteBill === true;
  // KOT printed on A4 (2026-10-01): only the banner and bottom badge differ from a bill, same
  // wording the thermal KOT stamp uses ('latest-kot' = reprint). Everything else is unchanged.
  const isA4Kot        = receiptType === 'kot' || receiptType === 'latest-kot';
  const isA4KotReprint = receiptType === 'latest-kot';
  const R          = config.restaurant || getRestaurantInfo();
  const today      = dateStr || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const tableDisplay = mergedTableNames.length > 0
    ? `${tableName} + ${mergedTableNames.join(', ')}`
    : tableName;

  const badgeClass = isDue ? 'due' : isWhite ? 'white' : isEstimate ? 'estimate' : 'paid';
  const badgeText  = isDue
    ? 'BTC — SETTLEMENT PENDING'
    : isWhite
      ? 'WHITE BILL — NO CHARGE'
      : isEstimate
        ? 'ESTIMATE — NOT A FINAL BILL'
        : isPaid
          ? 'PAID — ' + paymentMethodPrintLabel(paymentMethod, 'CASH')
          : isA4Kot
            ? (isA4KotReprint ? 'REPRINT' : 'KOT COPY')
            : 'BILL';

  const hasHsn = !isWhite && !isA4Kot && !hideHsnOnBillEnabled && items.some((item) => item.hsn);

  const itemRows = (isA4Kot ? items : mergeBillLines(items)).map((item) => {
    const qtyDisplay = item.selectedUom ? `${item.quantity} ${item.selectedUom}` : String(item.quantity || '');
    // A4 KOT shows no prices (same as the thermal KOT): item, Rate Option label, note and qty only.
    if (isA4Kot && !isWhite) {
      const kRateNote = item.rateLabel ? `<div class="note" style="color:#0891b2">${item.rateLabel}</div>` : '';
      const kNote = item.note ? `<div class="note">${item.note}</div>` : '';
      return `<tr><td>${item.name}${kRateNote}${kNote}</td><td class="cn">${qtyDisplay}</td></tr>`;
    }
    if (isWhite) {
      // Rate Option label (e.g. "300 ml") was dropped here entirely, so a White Bill sold by a named
      // Rate Option showed no size at all (Sinclairs point 53).
      const wRateNote = item.rateLabel ? `<div class="note" style="color:#0891b2">${item.rateLabel}</div>` : '';
      if (whiteBillShowRate === true) {
        return `<tr><td>${item.name}${wRateNote}</td><td class="cn">${qtyDisplay}</td><td class="cr">₹${(Number(item.price) || 0).toFixed(2)}</td><td class="cr">₹0.00</td></tr>`;
      }
      return `<tr><td>${item.name}${wRateNote}</td><td class="cn">${qtyDisplay}</td></tr>`;
    }
    const price = (Number(item.price) || 0).toFixed(2);
    const total = (Number(item.lineTotal) || 0).toFixed(2);
    const note = item.note ? `<div class="note">${item.note}</div>` : '';
    const rateNote =
      (item.rateLabel ? `<div class="note" style="color:#0891b2">${item.rateLabel}</div>` : '') +
      (isHappyHourLine(item) ? `<div class="note">${happyHourNote(item)}</div>` : '');
    return `
    <tr>
      <td>${item.name}${rateNote}${note}</td>
      ${hasHsn ? `<td class="cn">${item.hsn || '—'}</td>` : ''}
      <td class="cn">${qtyDisplay}</td>
      <td class="cr">₹${price}</td>
      <td class="cr">₹${total}</td>
    </tr>`;
  }).join('');

  const itemTableHeader = ((isWhite && whiteBillShowRate !== true) || (isA4Kot && !isWhite))
    ? `<tr><th>Item</th><th class="cn">Qty</th></tr>`
    : `<tr><th>Item</th>${hasHsn ? '<th class="cn">HSN</th>' : ''}<th class="cn">Qty</th><th class="cr">Rate</th><th class="cr">Amount</th></tr>`;

  // Subtotal/Discount/Service Charge (2026-09-11, agent.md bug fix) — see the identical fix/
  // comment on the thermal print builder above in this same file (formatINR rounded these to a
  // whole rupee while CGST/SGST kept 2 decimals, so the printed figures didn't reconcile).
  const a4HhSaved = rawConfig.hideHappyHourSavings ? 0 : happyHourSavings(config.items || []);

  const totalsBlock = (isWhite || isA4Kot) ? '' : `
  <div class="totals">
    <div class="tr"><span>Subtotal</span><span>${formatINRDecimal(Number(subtotal))}</span></div>
    ${discountAmount > 0 ? `<div class="tr disc"><span>${discountLabel}</span><span>−${formatINRDecimal(Number(discountAmount))}</span></div>` : ''}
    ${scPct > 0 ? `<div class="tr"><span>Service Charge (${scPct}%)</span><span>${formatINRDecimal(Number(serviceChargeAmt))}</span></div>` : ''}
    ${vatAmount > 0 ? `<div class="tr"><span>${vatRowLabel(taxLabel)}</span><span>${formatINRDecimal(Number(vatAmount))}</span></div>` : ''}
    ${!gstRegistered || vatAmount > 0 || !(taxAmount > 0) ? ''
      : cgstAmount !== undefined
        ? `<div class="tr"><span>CGST${halfRateSuffix(taxLabel)}</span><span>${formatINRDecimal(Number(cgstAmount))}</span></div><div class="tr"><span>SGST${halfRateSuffix(taxLabel)}</span><span>${formatINRDecimal(Number(sgstAmount))}</span></div>`
        : `<div class="tr"><span>CGST${halfRateSuffix(taxLabel)}</span><span>${formatINRDecimal((taxAmount / 2))}</span></div><div class="tr"><span>SGST${halfRateSuffix(taxLabel)}</span><span>${formatINRDecimal((taxAmount / 2))}</span></div>`
    }
    ${Math.abs(roundOff) >= 0.005 ? `<div class="tr"><span>Round Off</span><span>${roundOff > 0 ? '+' : ''}${formatINRPlainDecimal(roundOff)}</span></div>` : ''}
    <div class="tr grand"><span>Grand Total</span><span>${formatINRDecimal(Number(grandTotalRounded || grandTotal))}</span></div>
  </div>
  <div class="net-band"><span>Net Payable</span><span>${formatINRDecimal(Number(grandTotalRounded || grandTotal))}</span></div>
  ${a4HhSaved > 0 ? `<div style="text-align:center;font-weight:700;margin-top:6px">You saved ${formatINRDecimal(a4HhSaved)} (Happy Hour)</div>` : ''}`;

  const paymentDetailLine = isPaid && paymentMethod === 'split' && splitPayments?.length > 0
    ? splitPayments.map((p) => `${paymentMethodPrintLabel(p.method)}: ${formatINRDecimal(parseFloat(p.amount || 0))}`).join(' · ')
    : isPaid && paymentMethod === 'banktransfer' && bankTransferDetails?.bankName
      ? `Bank: ${bankTransferDetails.bankName}${bankTransferDetails.utrId ? ` · UTR: ${bankTransferDetails.utrId}` : ''}`
      : isPaid && paymentMethod === 'upi' && (upiDetails?.app || upiDetails?.transactionId)
        ? `${upiDetails.app ? upiDetails.app : ''}${upiDetails.app && upiDetails.transactionId ? ' · ' : ''}${upiDetails.transactionId ? `Txn: ${upiDetails.transactionId}` : ''}`
        : isPaid && paymentMethod === 'card' && (cardDetails?.cardNo || cardDetails?.utrId)
          ? `${cardDetails.cardNo ? `Card: ${cardDetails.cardNo}` : ''}${cardDetails.cardNo && cardDetails.utrId ? ' · ' : ''}${cardDetails.utrId ? `UTR: ${cardDetails.utrId}` : ''}`
          : '';

  return `
<div class="page">
  ${isEstimate ? '<div class="est-watermark">ESTIMATE</div>' : ''}

  <div class="hdr">
    ${R.a4LogoEnabled && R.logo ? `<img src="${R.logo}" alt="logo" class="hdr-logo pos-${R.a4LogoPosition === 'right' ? 'right' : R.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div class="hdr-name">${config.plainBill ? `Bill No: ${receiptLabel || '—'}` : (R.name || 'RESTAURANT').toUpperCase()}</div>
    ${R.address || R.city || R.pin ? `<div class="hdr-sub">${[R.address, R.city, R.pin].filter(Boolean).join(', ')}</div>` : ''}
    ${R.stateName ? `<div class="hdr-sub">State: ${R.stateName}</div>` : ''}
    ${R.tel   ? `<div class="hdr-sub">Tel: ${R.tel}</div>` : ''}
    ${R.email ? `<div class="hdr-sub">Email: ${R.email}</div>` : ''}
    ${R.gstin ? `<div class="hdr-gstin">GSTIN: ${R.gstin}</div>` : ''}
    ${R.fssai ? `<div class="hdr-sub">FSSAI: ${R.fssai}</div>` : ''}
  </div>

  <div class="inv-bar">${isEstimate ? 'ESTIMATED BILL (DRAFT)' : isWhite ? 'WHITE BILL' : isA4Kot ? (isA4KotReprint ? 'KOT REPRINT' : 'KOT') : 'TAX INVOICE'}</div>
  ${billCopyLabel ? `<div style="text-align:center;font-weight:700;letter-spacing:2px;margin-top:4px;">*** ${billCopyLabel} ***</div>` : ''}

  ${stayDetails ? `
  <div class="sec">GUEST DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${customerName || '—'}</span></div>
    ${config.plainBill ? '' : `<div class="dc"><span class="lbl">Bill No. :</span><span>${receiptLabel || '—'}</span></div>`}
    <div class="dc"><span class="lbl">Phone :</span><span>${stayDetails.phone || customerPhone || '—'}</span></div>
    <div class="dc"><span class="lbl">Bill Date :</span><span>${today}${timeStr ? ` ${timeStr}` : ''}</span></div>
    ${stayDetails.address ? `<div class="dc full"><span class="lbl">Guest Address :</span><span>${stayDetails.address}</span></div>` : ''}
    ${stayDetails.companyName || companyBillDetails?.enabled ? `<div class="dc full"><span class="lbl">Company :</span><span>${stayDetails.companyName || companyBillDetails?.companyName || ''}</span></div>` : ''}
    ${stayDetails.gstin || companyBillDetails?.gstin ? `<div class="dc full"><span class="lbl">Company GSTIN :</span><span>${stayDetails.gstin || companyBillDetails?.gstin}</span></div>` : ''}
  </div>

  <div class="sec">STAY DETAILS</div>
  <div class="grid">
    ${roomNumber ? `<div class="dc"><span class="lbl">Room No. :</span><span>${roomNumber}</span></div>` : ''}
    <div class="dc"><span class="lbl">Check-in :</span><span>${fmtStayDateTime(stayDetails.arrivalDate, stayDetails.arrivalTime)}</span></div>
    <div class="dc"><span class="lbl">Check-out :</span><span>${fmtStayDateTime(stayDetails.departureDate, stayDetails.departureTime)}</span></div>
    ${stayDetails.nights ? `<div class="dc"><span class="lbl">Nights :</span><span>${stayDetails.nights}</span></div>` : ''}
    ${stayDetails.pax ? `<div class="dc"><span class="lbl">Pax :</span><span>${stayDetails.pax}</span></div>` : ''}
    ${/* Order No. row commented out (2026-12-08, client requirement) */ false && orderNoLabel ? `<div class="dc"><span class="lbl">Order No. :</span><span>${orderNoLabel}</span></div>` : ''}
    ${waiterName ? `<div class="dc"><span class="lbl">Waiter :</span><span>${waiterName}</span></div>` : ''}
  </div>` : `
  <div class="sec">BILL DETAILS</div>
  <div class="grid">
    ${config.plainBill ? '' : `<div class="dc"><span class="lbl">Bill No. :</span><span>${receiptLabel || '—'}</span></div>`}
    <div class="dc"><span class="lbl">Date :</span><span>${today}${timeStr ? ` ${timeStr}` : ''}</span></div>
    ${tableDisplay ? `<div class="dc"><span class="lbl">Table :</span><span>${tableDisplay}</span></div>` : ''}
    ${roomNumber ? `<div class="dc"><span class="lbl">Room No. :</span><span>${roomNumber}</span></div>` : ''}
    ${/* Order No. row commented out (2026-12-08, client requirement) */ false && orderNoLabel ? `<div class="dc"><span class="lbl">Order No. :</span><span>${orderNoLabel}</span></div>` : ''}
    ${waiterName ? `<div class="dc"><span class="lbl">Waiter :</span><span>${waiterName}</span></div>` : ''}
    ${Number(pax) > 0 ? `<div class="dc"><span class="lbl">Pax :</span><span>${pax}</span></div>` : ''}
    ${customerName ? `<div class="dc"><span class="lbl">Guest Name :</span><span>${customerName}</span></div>` : ''}
    ${customerPhone ? `<div class="dc"><span class="lbl">Phone :</span><span>${customerPhone}</span></div>` : ''}
    ${companyBillDetails?.enabled ? `<div class="dc full"><span class="lbl">Company :</span><span>${companyBillDetails.companyName || ''}</span></div>` : ''}
    ${companyBillDetails?.gstin ? `<div class="dc full"><span class="lbl">Company GSTIN :</span><span>${companyBillDetails.gstin}</span></div>` : ''}
    ${companyBillDetails?.billingAddress ? `<div class="dc full"><span class="lbl">Billing Address :</span><span>${companyBillDetails.billingAddress}</span></div>` : ''}
    ${companyBillDetails?.billingState ? `<div class="dc full"><span class="lbl">State :</span><span>${companyBillDetails.billingState}${companyBillDetails.billingStateCode ? ` (${companyBillDetails.billingStateCode})` : ''}</span></div>` : ''}
    ${companyBillDetails?.billingPincode ? `<div class="dc full"><span class="lbl">PIN Code :</span><span>${companyBillDetails.billingPincode}</span></div>` : ''}
  </div>`}

  <div class="sec">${isWhite || isA4Kot ? 'ITEMS' : 'CHARGES'}</div>
  <table class="items">
    <thead>${itemTableHeader}</thead>
    <tbody>${itemRows}</tbody>
  </table>

  ${totalsBlock}

  <div style="text-align:center;margin-top:10px;">
    <span class="badge ${badgeClass}">${badgeText}</span>
  </div>
  ${paymentDetailLine ? `<div style="text-align:center;font-size:10.5px;color:#555;margin-top:4px;">${paymentDetailLine}</div>` : ''}

  ${(paymentQrEnabled && paymentQrDataUri && !isPaid && !isWhite && !isEstimate && !isA4Kot) ? `
  <div style="text-align:center;margin-top:10px;">
    <img src="${paymentQrDataUri}" alt="Payment QR" style="width:110px;height:110px;" />
    <div style="font-size:10px;color:#555;">Scan to Pay via UPI</div>
  </div>` : ''}
  ${(reviewQrEnabled && reviewQrImage && isPaid) ? `
  <div style="text-align:center;margin-top:10px;">
    <img src="${reviewQrImage}" alt="Review QR" style="width:90px;height:90px;" />
    <div style="font-size:10px;color:#555;">Scan to Leave a Review</div>
  </div>` : ''}
  ${(reviewQrLinkEnabled && reviewQrLinkDataUri && isPaid) ? `
  <div style="text-align:center;margin-top:10px;">
    <img src="${reviewQrLinkDataUri}" alt="Review QR" style="width:90px;height:90px;" />
    <div style="font-size:10px;color:#555;">Scan to Leave a Review</div>
  </div>` : ''}

  ${einvoice ? `
  <div class="einv-block">
    <img src="${einvoice.qrImage}" alt="e-invoice QR" class="einv-qr" />
    <div class="einv-details">
      <div><span class="lbl">IRN:</span> ${einvoice.irn}</div>
      <div><span class="lbl">Ack No:</span> ${einvoice.ackNo} &nbsp; <span class="lbl">Ack Date:</span> ${einvoice.ackDate}</div>
    </div>
  </div>` : ''}

  <div class="footer">
    <div class="sig"><div class="sig-line">Cashier Signature</div></div>
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
  </div>
</div>`;
}

/**
 * Full single-bill A4 document — same config shape as buildThermalReceiptHtml. Used by every
 * existing A4 print caller (Hotel/Banquet/single-bill restaurant checkout, etc.) — unchanged
 * behavior from before the 2026-08-14 refactor above, just now delegates its page markup to
 * buildA4PageHtml instead of building it inline.
 */
export function buildA4ReceiptHtml(config) {
  const isEstimate = config.receiptType === 'estimate';
  const title = `${config.isPaid ? 'Receipt' : isEstimate ? 'Estimate' : 'Bill'} — ${config.tableName || ''}`;
  const R = config.restaurant || getRestaurantInfo();
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"/>
<title>${title}</title>
<style>${buildA4Css(R.headerAlignment)}</style>
</head>
<body>
${buildA4PageHtml(config)}
<script>
  window.onload = function () {
    window.focus();
    window.print();
  };
<\/script>
</body>
</html>`;
}

/**
 * Multiple bills merged into ONE A4 document (2026-08-14) — Split Bill's "Print All"/"Reprint"
 * used to open one browser window/PDF PER bill; this instead emits one .page div per config into
 * a single document, so "Save as PDF" from the browser's print dialog produces one multi-page PDF
 * covering every bill at once. Each page still prints its own full header/items/totals (a genuine
 * standalone bill per guest) — only the surrounding document/window is shared. buildA4Css's
 * `.page + .page { page-break-before: always }` (added alongside this) keeps each bill on its own
 * sheet.
 */
export function buildA4ReceiptHtmlMulti(configs) {
  const first = configs[0] || {};
  const R = first.restaurant || getRestaurantInfo();
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8"/>
<title>Split Bills — ${first.tableName || ''}</title>
<style>${buildA4Css(R.headerAlignment)}</style>
</head>
<body>
${configs.map(buildA4PageHtml).join('\n')}
<script>
  window.onload = function () {
    window.focus();
    window.print();
  };
<\/script>
</body>
</html>`;
}

// `existingWindow` — optional, for a caller printing MULTIPLE A4 receipts in one action (Split
// Bill's Print All/Reprint) that pre-opened a window synchronously to survive popup blocking (see
// printA4ReceiptInBrowser's own comment on this — same reasoning, one shared window here instead
// of one per bill since buildA4ReceiptHtmlMulti already merges every bill into one document).
export function printA4ReceiptsInBrowser(configs, existingWindow = null) {
  if (!configs.length) return;
  const enriched = configs.map((c) => ({ ...c, restaurant: c.restaurant || getRestaurantInfo() }));
  const html = buildA4ReceiptHtmlMulti(enriched);
  const win  = existingWindow || window.open('', '_blank', 'width=900,height=700');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}

// Print-only CGST/SGST split matching NIC e-invoice / Tally (server/utils/restaurantBillItems.js
// buildTaxedItems): each item's taxable value = its raw lineTotal pro-rated to the bill's
// post-discount amount, CGST = SGST = taxable × 2.5%, rounded per item and summed. Net Payable
// (grandTotalRounded) is never changed — only how the paisa splits between the tax lines and
// Round Off, so the printed lines add up. Stored totalPaid/roundOff/taxAmount are untouched.
// Skipped (config returned as-is) for anything that isn't a plain 5% GST bill: VAT, service
// charge, non-GST tenants, or when the per-item total drifts beyond rounding from taxAmount.
export function applyNicGstPrintSplit(config) {
  if (!config || config._nicGstSplit) return config;
  const taxAmount = Number(config.taxAmount) || 0;
  if (config.gstRegistered !== true || Number(config.vatAmount) > 0 || Number(config.serviceChargeAmt) > 0 || !(taxAmount > 0)) return config;

  const lines = (config.items || []).map((i) => +(Number(i.lineTotal) || 0).toFixed(2)).filter((v) => v > 0);
  const rawTotal = lines.reduce((s, v) => s + v, 0);
  const netBasis = +((Number(config.grandTotal) || 0) - taxAmount).toFixed(2);
  if (!(rawTotal > 0) || !(netBasis > 0)) return config;

  const cgst = +lines
    .reduce((s, line) => s + +((+(line / rawTotal * netBasis).toFixed(2)) * 0.025).toFixed(2), 0)
    .toFixed(2);
  if (Math.abs(cgst * 2 - taxAmount) > 0.02 + lines.length * 0.01) return config;

  const finalAmount = Number(config.grandTotalRounded) || Math.round(Number(config.grandTotal) || 0);
  const grandTotal = +(netBasis + cgst * 2).toFixed(2);
  return {
    ...config,
    cgstAmount: cgst,
    sgstAmount: cgst,
    grandTotal,
    grandTotalRounded: finalAmount,
    roundOff: +(finalAmount - grandTotal).toFixed(2),
    _nicGstSplit: true,
  };
}
