// ─── Reservation Confirmation Slip — A4 print renderer (2026-08-17) ──────────────────────────
// Guest-facing confirmation printed at reservation time (Quick Reservation), reprintable from
// Future Booking Report, and available from the Room Operation "Print Receipt" dialog. Distinct
// from the Registration Card (printRegistrationCard.js) / Guest Reservation Form
// (HotelQuickReservationDialog.jsx) / Guest Registration Card C-Form (HotelPrintReceiptDialog.jsx)
// templates already in this app — this one is the short "here's what you booked" slip a guest
// keeps, not the longer front-office/C-Form paperwork.
//
// Reuses the same content-agnostic hidden-iframe print mechanism as every other print template in
// this app (brain.md §15.19b) instead of reimplementing window.open()/popup handling.
import { openPrintWindow, writeHtmlToPrintWindow, discardPrintWindow } from './printRegistrationCard';
import { inclusiveOf } from '../../../utils/hotelGst';

function fmt(d) {
  if (!d) return '';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtAmt(n) {
  if (n == null || n === '') return '';
  return '₹ ' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

// Fallback text if a tenant's printConfig.reservationTermsText is blank — same wording as
// server/utils/printConfigDefaults.js's DEFAULT_RESERVATION_TERMS_TEXT. Duplicated rather than
// shared across the client/server module boundary, matching this codebase's existing convention
// for DEFAULT_GUEST_DECLARATION_TEXT (see HotelPrintReceiptDialog.jsx's own hardcoded fallback).
const DEFAULT_RESERVATION_TERMS_TEXT = [
  'Hotel reserves the right of admission.',
  'Standard check-in and check-out times apply as per hotel policy. Early check-in / late check-out is subject to availability and may be chargeable.',
  'The room rate shown above is inclusive of applicable GST — this is the amount payable by the guest.',
  'This reservation is confirmed subject to guarantee, either by advance payment or credit arrangement as agreed with the hotel.',
  "Any cancellation or no-show may attract charges as per the hotel's cancellation policy.",
  "This confirmation is subject to the hotel's standard terms and conditions.",
].join('\n');

// Super-Admin-configurable (2026-08-17, Tenant.printConfig.reservationTermsEnabled/Text) — absent
// entirely when switched off (agent.md §8), not shown empty. One line per <li>, blank lines
// skipped, so a Super Admin typing paragraph breaks doesn't produce empty bullet points.
function buildTermsHtml(printConfig) {
  const pc = printConfig || {};
  if (pc.reservationTermsEnabled === false) return '';
  const text = (pc.reservationTermsText || '').trim() || DEFAULT_RESERVATION_TERMS_TEXT;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return '';
  return `
  <div class="rcs-terms-title">Reservation Terms &amp; Conditions</div>
  <ol class="rcs-terms-list">
    ${lines.map((l) => `<li>${l}</li>`).join('')}
  </ol>`;
}

// HotelBooking.ratePeriods[].roomRate is ALWAYS the GST-exclusive base regardless of how staff
// typed it (see HotelBooking.js schema comment / client/src/utils/hotelGst.js) — every call site
// in this app only ever needs to convert that stored exclusive figure to an inclusive one for
// guest-facing display, never branch on rateInputMode itself. Centralized here so the four print
// call sites (Quick Reservation save, Future Booking Report reprint, Room Ops Print Receipt) don't
// each reimplement the same "find this room's period, add GST" logic.
//
// ratePeriods[].room is OMITTED for a single-room (non-linked) booking's own periods — it only
// gets tagged with a room when a booking has linked rooms (HotelBooking.js schema comment:
// "omitted = primary room"). Fixed 2026-08-17: this used to search ONLY for a period whose
// `.room` matched the given roomId and return 0 if none matched, which meant every single-room
// booking (by far the common case) always printed a blank Room Rate — the room-tagged search
// must fall back to an untagged period when nothing tagged matches, same convention already used
// by HotelPrintReceiptDialog.jsx's roomNightlyRate().
export function inclusiveNightlyRoomRate(ratePeriods, roomId) {
  const periods = ratePeriods || [];
  if (!periods.length) return 0;
  const tagged = roomId ? periods.find((p) => String(p.room?._id || p.room) === String(roomId)) : null;
  const period = tagged || periods.find((p) => !p.room) || periods[0];
  return inclusiveOf(period.roomRate);
}

// Total Tariff for the whole stay (2026-08-17) — Room Rate × Nights, plus the Food Plan's own
// per-night charge when one is attached, GST-inclusive (this print always shows guest-payable
// figures). Mirrors HotelPrintReceiptDialog.jsx's own `_totalTariff` / roomNightlyRate /
// planNightlyRate pattern (project_hotel_tariff_fixes), but converts to inclusive PER PERIOD
// before summing across nights rather than after, so a rate change mid-stay that crosses the
// ₹7,500 GST slab (gstRateEachSide, based on roomRate+planCharge combined per
// client/src/utils/hotelGst.js and BookingRegisterReport.jsx's own usage) still taxes each part
// at its own correct rate instead of one blended rate for the whole total.
export function computeStayTariff({ ratePeriods, roomId, nights, nightlyRoomRate = 0, nightlyPlanCharge = 0 }) {
  const periods  = ratePeriods || [];
  const tagged   = roomId ? periods.filter((p) => String(p.room?._id || p.room) === String(roomId)) : [];
  const untagged = periods.filter((p) => !p.room);
  const own      = tagged.length ? tagged : untagged.length ? untagged : periods;

  if (own.length) {
    const totalNights    = own.reduce((s, p) => s + (Number(p.nights) || 0), 0);
    const totalInclusive = own.reduce((s, p) => {
      const nightlyExclusive = (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0);
      return s + inclusiveOf(nightlyExclusive) * (Number(p.nights) || 0);
    }, 0);
    return { nights: totalNights, totalInclusive: Math.round(totalInclusive * 100) / 100 };
  }

  // No ratePeriods yet — e.g. Quick Reservation's category-only path, which never builds a
  // per-room period since no specific room is picked. Fall back to the flat nightly figures the
  // caller already has in hand rather than showing nothing.
  const n = Number(nights) || 0;
  const nightlyExclusive = (Number(nightlyRoomRate) || 0) + (Number(nightlyPlanCharge) || 0);
  if (!n || !nightlyExclusive) return { nights: n, totalInclusive: 0 };
  return { nights: n, totalInclusive: Math.round(inclusiveOf(nightlyExclusive) * n * 100) / 100 };
}

function field(label, value) {
  if (!value && value !== 0) return '';
  return `
    <div class="rcs-fld">
      <span class="rcs-fld-lbl">${label}</span>
      <span class="rcs-fld-sep">:</span>
      <span class="rcs-fld-val">${value}</span>
    </div>`;
}

function buildHtml(slip, company) {
  const s = slip || {};
  const C = company || {};
  const termsHtml = buildTermsHtml(C);
  const tariff = computeStayTariff({
    ratePeriods:       s.ratePeriods,
    roomId:            s.roomId,
    nights:            s.nights,
    nightlyRoomRate:   s.nightlyRoomRate,
    nightlyPlanCharge: s.nightlyPlanCharge,
  });

  const arrivalDisplay = s.arrivalDate
    ? fmt(s.arrivalDate) + (s.arrivalTime ? `, ${s.arrivalTime}` : '')
    : '';
  const departureDisplay = s.departureDate
    ? fmt(s.departureDate) + (s.departureTime ? `, ${s.departureTime}` : '')
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Reservation Confirmation — ${s.guestName || 'Guest'}</title>
<style>
  /* Without this, the browser adds its OWN default print margin on top of .rcs-page's own
     297mm min-height + padding below — the two stack, pushing the page just past one physical
     A4 sheet and spilling a few mm onto a near-blank second page. Every other A4 print template
     in this app (HotelPrintReceiptDialog.jsx, HotelBillingDialog.jsx, etc.) sets this for the
     same reason. */
  @page { size: A4; margin: 0; }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Georgia', 'Times New Roman', serif;
    font-size: 11pt;
    color: #111;
    background: #fff;
  }

  /* Every class below is rcs-prefixed (2026-08-17) so this template's CSS is collision-safe when
     combineWithReservationFormHtml() merges it into the same <style> block as another print
     template's own (unprefixed) classes — e.g. both this file and HotelQuickReservationDialog.jsx's
     Guest Reservation Form independently use ".page" and ".sig-line" with DIFFERENT rules; without
     a namespace, concatenating the two <style> blocks would let whichever rule comes later in
     source order silently win for BOTH documents. font-family/size/color are re-asserted on
     .rcs-page itself (not just on the body selector) for the same reason — when combined, only
     one body rule can win, so this page's own subtree must not depend on it. */
  .rcs-page {
    width: 210mm;
    min-height: 297mm;
    margin: 0 auto;
    padding: 12mm 16mm 14mm;
    font-family: 'Georgia', 'Times New Roman', serif;
    font-size: 11pt;
    color: #111;
    background: #fff;
  }

  .rcs-header {
    position: relative;
    display: flex;
    justify-content: ${C.headerAlignment === 'left' ? 'flex-start' : C.headerAlignment === 'right' ? 'flex-end' : 'center'};
    align-items: flex-start;
    border-bottom: 2.5pt solid #0d47a1;
    padding-bottom: 5mm;
    margin-bottom: 5mm;
  }
  .rcs-header-logo { max-height: 80px; max-width: 220px; object-fit: contain; }
  .rcs-header-logo.pos-left  { position: absolute; left: 0; top: 0; }
  .rcs-header-logo.pos-right { position: absolute; right: 0; top: 0; }
  .rcs-header-logo.pos-center{ display: block; margin: 0 auto 6px; }
  .rcs-hotel-name { font-size: 18pt; font-weight: bold; color: #0d47a1; letter-spacing: 0.5pt; text-transform: uppercase; }
  .rcs-hotel-sub  { font-size: 9pt; font-style: italic; color: #444; margin-top: 1.5pt; margin-bottom: 5pt; }
  .rcs-hotel-info { font-size: 9.5pt; line-height: 1.6; color: #333; }
  .rcs-hotel-info b { color: #111; }

  .rcs-card-title {
    text-align: center;
    font-size: 13pt;
    font-weight: bold;
    letter-spacing: 2pt;
    text-transform: uppercase;
    border: 1.5pt solid #0d47a1;
    color: #0d47a1;
    padding: 3mm 0;
    margin-bottom: 4mm;
  }

  .rcs-greet { font-size: 10.5pt; line-height: 1.9; margin-bottom: 4mm; }
  .rcs-greet b { color: #0d47a1; }

  .rcs-fld-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2.5mm 8mm; margin-bottom: 5mm; }
  .rcs-fld { display: flex; align-items: flex-end; gap: 4pt; font-size: 10.5pt; border-bottom: 0.5pt solid #ccc; padding-bottom: 1.5pt; }
  .rcs-fld-lbl { color: #555; white-space: nowrap; min-width: 120pt; }
  .rcs-fld-sep { color: #888; }
  .rcs-fld-val { font-weight: bold; flex: 1; min-width: 0; }

  .rcs-note-box {
    border: 1pt solid #e65100;
    border-radius: 2pt;
    padding: 2.5mm 4mm;
    margin-bottom: 4mm;
    font-size: 10pt;
    background: #fff8f5;
  }
  .rcs-note-box .rcs-note-title { font-weight: bold; color: #e65100; font-size: 9pt; letter-spacing: 0.4pt; text-transform: uppercase; margin-bottom: 2pt; }

  .rcs-terms-title { font-weight: bold; font-size: 10.5pt; margin-top: 5mm; margin-bottom: 2mm; }
  .rcs-terms-list  { font-size: 9pt; line-height: 1.7; color: #333; padding-left: 4mm; }
  .rcs-terms-list li { margin-bottom: 1.5mm; }

  .rcs-sig-section { margin-top: 14mm; display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; }
  .rcs-sig-item { text-align: center; }
  .rcs-sig-line { border-top: 1pt solid #111; margin-bottom: 3pt; }
  .rcs-sig-lbl  { font-size: 10pt; font-weight: bold; }

  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .rcs-page { padding: 10mm 14mm 12mm; }
  }
</style>
</head>
<body>
<div class="rcs-page">

  <div class="rcs-header">
    ${C.a4LogoEnabled && C.logo ? `<img src="${C.logo}" alt="logo" class="rcs-header-logo pos-${C.a4LogoPosition === 'right' ? 'right' : C.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div>
      <div class="rcs-hotel-name">${C.name || 'Hotel'}</div>
      ${C.tagline ? `<div class="rcs-hotel-sub">${C.tagline}</div>` : ''}
      <div class="rcs-hotel-info">
        ${[C.address, C.city].filter(Boolean).join(', ')}<br>
        ${C.gstin ? `<b>GSTIN:</b> ${C.gstin}<br>` : ''}
        ${C.tel   ? `<b>Tel:</b> ${C.tel}` : ''}
      </div>
    </div>
  </div>

  <div class="rcs-card-title">Reservation Confirmation</div>

  <div class="rcs-greet">
    Dear Mr. / Ms. <b>${s.guestName || ''}</b>,<br>
    Greetings from <b>${C.name || 'Hotel'}</b>. Please find below the details of your reservation.
  </div>

  <div class="rcs-fld-grid">
    ${field('Guest Name', s.guestName)}
    ${field('Confirmation No#', s.confirmationNo)}
    ${field('Company Name', s.companyName)}
    ${field('Booking Ref No#', s.bookingRefNo)}
    ${field('Arrival Date &amp; Time', arrivalDisplay)}
    ${field('Departure Date &amp; Time', departureDisplay)}
    ${field('Room Type', s.roomTypeName)}
    ${field('Meal Plan', s.mealPlanName)}
    ${s.roomRate ? field('Room Rate (per night, incl. GST)', fmtAmt(s.roomRate)) : ''}
    ${tariff.totalInclusive > 0 ? field(`Total Tariff (${tariff.nights} night${tariff.nights === 1 ? '' : 's'}, incl. GST)`, fmtAmt(tariff.totalInclusive)) : ''}
    ${field('No of Rooms', s.noOfRooms)}
    ${field('Total Pax', s.totalPax)}
    ${field('Market Segment', s.mktSegment)}
    ${field('Payment Mode', s.paymentMode)}
    ${field('Booking Date', fmt(s.bookingDate))}
    ${s.advanceAmount ? field('Advance Deposit', fmtAmt(s.advanceAmount)) : ''}
  </div>

  ${s.billingInstructions ? `
  <div class="rcs-note-box">
    <div class="rcs-note-title">Billing Instructions</div>
    <div>${s.billingInstructions}</div>
  </div>` : ''}

  ${s.specialInstructions ? `
  <div class="rcs-note-box">
    <div class="rcs-note-title">Special Instructions</div>
    <div>${s.specialInstructions}</div>
  </div>` : ''}

  ${termsHtml}

  <div class="rcs-sig-section">
    <div class="rcs-sig-item"><div class="rcs-sig-line"></div><div class="rcs-sig-lbl">For ${C.name || 'Hotel'}</div></div>
    <div class="rcs-sig-item"><div class="rcs-sig-line"></div><div class="rcs-sig-lbl">Guest Signature</div></div>
  </div>

</div>
</body>
</html>`;
}

export function buildReservationConfirmationSlipHtml(slip, printConfig) {
  return buildHtml(slip, printConfig);
}

export function openConfirmationSlipWindow() {
  return openPrintWindow();
}

export function writeConfirmationSlipToWindow(handle, slip, printConfig) {
  return writeHtmlToPrintWindow(handle, buildReservationConfirmationSlipHtml(slip, printConfig));
}

export function discardConfirmationSlipWindow(handle) {
  return discardPrintWindow(handle);
}

// Convenience one-shot for callers that already have the slip data ready at click time (e.g.
// reprinting from a report row) — open + write in one call.
export function printReservationConfirmationSlip(slip, printConfig) {
  return writeConfirmationSlipToWindow(openConfirmationSlipWindow(), slip, printConfig);
}

function extractStyle(html) {
  const m = (html || '').match(/<style>([\s\S]*?)<\/style>/);
  return m ? m[1] : '';
}

function extractBodyContent(html) {
  const m = (html || '').match(/<body[^>]*>([\s\S]*?)<\/body>/);
  return m ? m[1] : '';
}

// Merges an already-built full HTML print document with this Confirmation Slip into ONE print
// job — page 1 = otherFullHtml, page 2 = this slip — instead of firing two separate print previews
// back-to-back (2026-08-17, Quick Reservation save: previously called printReservationConfirmationSlip()
// as a second, independent print call right after the Guest Reservation Form's own print, which
// opened two print dialogs one after another).
//
// otherFullHtml is expected to be a complete `<html>...<style>...</style>...<body>...</body></html>`
// document exactly like this file's own buildReservationConfirmationSlipHtml() output (i.e. any of
// this app's existing print builders, e.g. HotelQuickReservationDialog.jsx's own
// buildFilledReservationFormHtml()) — only its <style> and <body> contents are pulled out; any
// <script> it embeds (e.g. an onload auto-print trigger) is dropped, since the combined document is
// printed exactly once via this file's own writeHtmlToPrintWindow() mechanism, not by the source
// document's own trigger.
//
// This slip's own CSS is entirely `rcs-`-prefixed (see buildHtml above) specifically so this merge
// is collision-safe regardless of what the other document's class names happen to be. The combined
// doc's own @page rule is appended LAST in the merged <style> block so it always wins over either
// source document's own @page declaration — both pages get margin:0, so neither template's own
// print-margin assumptions can reintroduce a blank spillover page in the combined job.
export function combineWithReservationFormHtml(otherFullHtml, slip, printConfig) {
  const slipHtml = buildReservationConfirmationSlipHtml(slip, printConfig);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Reservation — ${(slip || {}).guestName || 'Guest'}</title>
<style>
${extractStyle(otherFullHtml)}
${extractStyle(slipHtml)}
.rcs-page-break { page-break-before: always; }
@page { size: A4; margin: 0; }
</style>
</head>
<body>
${extractBodyContent(otherFullHtml)}
<div class="rcs-page-break">
${extractBodyContent(slipHtml)}
</div>
</body>
</html>`;
}
