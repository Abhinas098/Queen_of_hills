// ─── Hotel Registration Card — A4 print renderer ─────────────────────────────
// Called after Save Reservation / Check In & Book.
// Opens a new browser window, writes styled HTML, and triggers window.print().

function getCompany() {
  // There is no "account" slice in the Redux store — printConfig lives in JWTContext's
  // React state (useAuth()). See utils/printConfigStore.js for the plain-JS mirror.
  const { getPrintConfig } = require('../../../utils/printConfigStore');
  return getPrintConfig() || {};
}

function fmt(d) {
  if (!d) return '';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtAmt(n) {
  if (n == null || n === '') return '';
  return '₹ ' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

function row(label, value) {
  if (!value && value !== 0) return '';
  return `
    <tr>
      <td class="lbl">${label}</td>
      <td class="col">:</td>
      <td class="val">${value}</td>
    </tr>`;
}

function fgField(label, value) {
  return `
    <div class="fg-field">
      <span class="fg-lbl">${label}</span>
      <span class="fg-sep">:</span>
      <span class="fg-val">${value || ''}</span>
    </div>`;
}

function buildHtml(booking, company) {
  const C  = company || {};
  const mode = booking.mode === 'direct' ? 'Direct Check-In' : 'Reservation';
  const reservationId = `BK${Date.now().toString().slice(-10)}`;

  const arrivalDisplay = booking.arrivalDate
    ? fmt(booking.arrivalDate) + (booking.arrivalTime ? `, ${booking.arrivalTime}` : '')
    : '';

  const showForeigner  = booking.isForeigner;
  const guestForeigners = (booking.additionalGuests || []).filter((g) => g.isForeigner);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Registration Card — ${booking.guestName || 'Guest'}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Georgia', 'Times New Roman', serif;
    font-size: 11pt;
    color: #111;
    background: #fff;
  }

  .page {
    width: 210mm;
    min-height: 297mm;
    margin: 0 auto;
    padding: 12mm 16mm 14mm;
    position: relative;
  }

  /* ── Header ── */
  .header {
    position: relative;
    display: flex;
    justify-content: ${C.headerAlignment === 'left' ? 'flex-start' : C.headerAlignment === 'right' ? 'flex-end' : 'center'};
    align-items: flex-start;
    border-bottom: 2.5pt solid #1a237e;
    padding-bottom: 5mm;
    margin-bottom: 5mm;
  }
  .header-logo { max-height: 80px; max-width: 220px; object-fit: contain; }
  .header-logo.pos-left  { position: absolute; left: 0; top: 0; }
  .header-logo.pos-right { position: absolute; right: 0; top: 0; }
  .header-logo.pos-center{ display: block; margin: 0 auto 6px; }
  .hotel-name {
    font-size: 18pt;
    font-weight: bold;
    color: #1a237e;
    letter-spacing: 0.5pt;
    text-transform: uppercase;
  }
  .hotel-sub {
    font-size: 9pt;
    font-style: italic;
    color: #444;
    margin-top: 1.5pt;
    margin-bottom: 5pt;
  }
  .hotel-info {
    font-size: 9.5pt;
    line-height: 1.6;
    color: #333;
  }
  .hotel-info b { color: #111; }

  /* ── Card title banner ── */
  .card-title {
    text-align: center;
    font-size: 13pt;
    font-weight: bold;
    letter-spacing: 2pt;
    text-transform: uppercase;
    border: 1.5pt solid #1a237e;
    color: #1a237e;
    padding: 3mm 0;
    margin-bottom: 4mm;
  }

  /* ── Reg / Resv row ── */
  .ref-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 9.5pt;
    margin-bottom: 4mm;
    border-bottom: 0.5pt solid #ccc;
    padding-bottom: 2mm;
  }
  .ref-item { display: flex; gap: 4pt; align-items: center; white-space: nowrap; }
  .ref-lbl  { color: #555; }
  .ref-val  { font-weight: bold; }

  /* ── Info table ── */
  table.info { width: 100%; border-collapse: collapse; margin-bottom: 5mm; }
  table.info tr:nth-child(even) td { background: #f7f8ff; }
  table.info td { padding: 2.5pt 5pt; vertical-align: top; font-size: 10.5pt; }
  td.lbl { width: 34%; color: #444; white-space: nowrap; }
  td.col { width: 2%;  text-align: center; color: #888; }
  td.val { font-weight: bold; color: #111; }

  /* ── Special instructions ── */
  .special-box {
    border: 1pt solid #e65100;
    border-radius: 2pt;
    padding: 2.5mm 4mm;
    margin-bottom: 5mm;
    font-size: 10pt;
    background: #fff8f5;
  }
  .special-box .sp-title { font-weight: bold; color: #e65100; font-size: 9pt; letter-spacing: 0.4pt; text-transform: uppercase; margin-bottom: 2pt; }

  /* ── Section divider ── */
  .sec-head {
    background: #1a237e;
    color: #fff;
    font-size: 10pt;
    font-weight: bold;
    padding: 2mm 4mm;
    margin: 5mm 0 4mm;
    letter-spacing: 0.3pt;
  }
  .sec-head.visa { background: #37474f; }

  /* ── Foreigner fields (2-col grid) ── */
  .fg-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm 8mm; margin-bottom: 2mm; }
  .fg-field { display: flex; align-items: flex-end; gap: 4pt; font-size: 10.5pt; border-bottom: 0.5pt solid #ccc; padding-bottom: 1.5pt; }
  .fg-lbl   { color: #555; white-space: nowrap; min-width: 90pt; }
  .fg-sep   { color: #888; }
  .fg-val   { font-weight: bold; flex: 1; min-width: 0; }

  /* ── Additional foreigner guest card ── */
  .fg-guest-card { border: 0.5pt solid #90a4ae; border-radius: 2pt; padding: 2.5mm 4mm; margin-bottom: 3mm; }
  .fg-guest-name { font-weight: bold; font-size: 10pt; color: #1a237e; border-bottom: 0.5pt solid #ccc; padding-bottom: 2pt; margin-bottom: 3mm; }

  /* ── Terms & Conditions ── */
  .terms-title { font-weight: bold; font-size: 10.5pt; margin-top: 5mm; margin-bottom: 1.5mm; }
  .terms-area  { min-height: 22mm; border-bottom: 0.5pt solid #ccc; }

  /* ── Signature section ── */
  .sig-section { margin-top: 14mm; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10mm; }
  .sig-item { text-align: center; }
  .sig-line { border-top: 1pt solid #111; margin-bottom: 3pt; }
  .sig-lbl  { font-size: 10pt; font-weight: bold; }

  /* ── Mode badge ── */
  .mode-badge {
    display: inline-block;
    border: 1pt solid #1a237e;
    color: #1a237e;
    font-size: 8.5pt;
    font-weight: bold;
    padding: 0.5mm 3mm;
    border-radius: 2pt;
    float: right;
    letter-spacing: 0.3pt;
  }

  /* ── Print ── */
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 10mm 14mm 12mm; }
  }
</style>
</head>
<body>
<div class="page">

  <!-- ══ Header ══ -->
  <div class="header">
    ${C.a4LogoEnabled && C.logo ? `<img src="${C.logo}" alt="logo" class="header-logo pos-${C.a4LogoPosition === 'right' ? 'right' : C.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div>
      <div class="hotel-name">${C.name || 'Hotel'}</div>
      ${C.tagline ? `<div class="hotel-sub">${C.tagline}</div>` : ''}
      <div class="hotel-info">
        ${[C.address, C.city].filter(Boolean).join(', ')}<br>
        ${C.gstin  ? `<b>GSTIN:</b> ${C.gstin}<br>` : ''}
        ${C.tel    ? `<b>Tel:</b> ${C.tel}` : ''}
      </div>
    </div>
  </div>

  <!-- ══ Title ══ -->
  <div class="card-title">
    <span class="mode-badge">${mode}</span>
    Registration Card
  </div>

  <!-- ══ Ref row ══ -->
  <div class="ref-row">
    <div class="ref-item"><span class="ref-lbl">Reg No.</span><span class="ref-sep">:</span><span class="ref-val"></span></div>
    <div class="ref-item"><span class="ref-lbl">Resv</span><span class="ref-sep">:</span><span class="ref-val">${reservationId}</span></div>
    <div class="ref-item"><span class="ref-lbl">Date</span><span class="ref-sep">:</span><span class="ref-val">${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>
  </div>

  <!-- ══ Guest Information ══ -->
  <table class="info">
    <tbody>
      ${row('Name',            booking.guestName)}
      ${row('Organisation',    booking.companyName || 'Tourist')}
      ${row('Address',         booking.address)}
      ${row('Phone',           booking.phone)}
      ${row('E-Mail',          booking.email)}
      ${row('ID Details',      [booking.idType, booking.idNumber].filter(Boolean).join(' : '))}
      ${row('Room Tariff',     fmtAmt(booking.room?.rate))}
      ${row('Purpose Of Visit',booking.purposeOfVisit)}
      ${row('Arrival Date',    arrivalDisplay)}
      ${row('Departure Date',  fmt(booking.departureDate))}
      ${row('Nights',          booking.nights ? `${booking.nights} Night${booking.nights > 1 ? 's' : ''}` : '')}
      ${row('Room Count',      booking.roomCount)}
      ${row('Room No.',        booking.room?.roomNumber)}
      ${row('Floor',           booking.room?.floor?.floorName)}
      ${row('Room Type',       booking.room?.roomCategory?.name)}
      ${row('Bed Type',        booking.bedTypeName)}
      ${row('Pax',             booking.pax)}
      ${row('Plan',            booking.foodPlanName)}
      ${row('Booking Type',    booking.bookingTypeName)}
      ${row('GSTIN / UIN',     booking.gstin)}
      ${booking.advanceAmount ? row('Advance Amount', fmtAmt(booking.advanceAmount)) : ''}
      ${booking.advanceAmount && booking.advancePaymentMethod ? row('Advance Paid Via', booking.advancePaymentMethod.toUpperCase()) : ''}
    </tbody>
  </table>

  <!-- ══ Special Instructions ══ -->
  ${booking.specialInstructions ? `
  <div class="special-box">
    <div class="sp-title">&#9888; Special Instructions</div>
    <div>${booking.specialInstructions}</div>
  </div>` : ''}

  <!-- ══ Primary Guest — Foreigner Details ══ -->
  ${showForeigner ? `
  <div class="sec-head">For Foreigners Only — Passport Details</div>
  <div class="fg-grid">
    ${fgField('India Arrival Date', fmt(booking.indiaArrivalDate))}
    ${fgField('Stay Duration',      booking.stayDuration)}
    ${fgField('Nationality',        booking.nationality)}
    ${fgField('')}
    ${fgField('Passport No.',       booking.passportNo)}
    ${fgField('Date Of Issue',      fmt(booking.passportIssueDate))}
    ${fgField('Issued At',          booking.passportIssuedAt)}
    ${fgField('')}
  </div>

  <div class="sec-head visa">Certificate Of Registration Of VISA Details</div>
  <div class="fg-grid">
    ${fgField('VISA No.',           booking.visaNo)}
    ${fgField('VISA Issue Date',    fmt(booking.visaIssueDate))}
    ${fgField('VISA Issued Place',  booking.visaIssuedAt)}
    ${fgField('VISA Expiry Date',   fmt(booking.visaExpiry))}
  </div>` : ''}

  <!-- ══ Additional Foreigner Guests ══ -->
  ${guestForeigners.length > 0 ? `
  <div class="sec-head">Additional Foreigner Guests</div>
  ${guestForeigners.map((g, i) => `
    <div class="fg-guest-card">
      <div class="fg-guest-name">Guest ${i + 2} — ${g.name || 'Unnamed'}</div>
      <div class="fg-grid">
        ${fgField('India Arrival Date', fmt(g.indiaArrivalDate))}
        ${fgField('Stay Duration',      g.stayDuration)}
        ${fgField('Nationality',        g.nationality)}
        ${fgField('')}
        ${fgField('Passport No.',       g.passportNo)}
        ${fgField('Date Of Issue',      fmt(g.passportIssueDate))}
        ${fgField('Issued At',          g.passportIssuedAt)}
        ${fgField('')}
        ${fgField('VISA No.',           g.visaNo)}
        ${fgField('VISA Issue Date',    fmt(g.visaIssueDate))}
        ${fgField('VISA Issued Place',  g.visaIssuedAt)}
        ${fgField('VISA Expiry Date',   fmt(g.visaExpiry))}
      </div>
    </div>`).join('')}` : ''}

  <!-- ══ Terms & Conditions ══ -->
  <div class="terms-title">Terms &amp; Conditions</div>
  <div class="terms-area"></div>

  <!-- ══ Signatures ══ -->
  <div class="sig-section">
    <div class="sig-item"><div class="sig-line"></div><div class="sig-lbl">Signature Of Receptionist</div></div>
    <div class="sig-item"><div class="sig-line"></div><div class="sig-lbl">Duty Manager</div></div>
    <div class="sig-item"><div class="sig-line"></div><div class="sig-lbl">Guest Signature</div></div>
  </div>

</div>
</body>
</html>`;
}

// ─── Printing via a hidden <iframe>, NOT window.open() (2026-07-31, second fix) ──────────────
// First attempt opened a real popup window synchronously (before the `await dispatch(...)` that
// saves the booking) to dodge the browser's "recent user gesture" popup-blocker window — but it
// was still just a popup, so any stricter popup policy (an extension, a corporate browser policy,
// "always block popups" with no exceptions) blocked it regardless of timing, and the user still
// got nothing. A hidden iframe is NOT a popup at all — it's just an element inserted into the
// current page — so no popup blocker of any kind can intercept it. This is the standard robust
// technique for "print arbitrary HTML without a real navigation," used in production by many
// print-from-web-app implementations for exactly this reason.
//
// The exported function NAMES are kept the same as the popup-window version on purpose — every
// call site (HotelQuickReservationDialog.jsx, HotelRoomBookingDialog.jsx, FutureBookingReport.jsx)
// keeps working unchanged; only what the "handle" IS changed (an <iframe> element instead of a
// Window reference).

function makeHiddenIframe() {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);
  return iframe;
}

// Create the (still blank) print surface — call this SYNCHRONOUSLY, inside the click handler, in
// principle before any `await`, though with the iframe technique the timing no longer actually
// matters (kept for symmetry with the call sites, and in case this ever moves back to a real
// window). Pass the returned handle to writeHtmlToPrintWindow() once the content is ready (e.g.
// after a save request resolves).
export function openPrintWindow() {
  try {
    return makeHiddenIframe();
  } catch {
    return null;
  }
}

// Discards a handle that will never be written to (e.g. the save request that would have
// supplied the content failed) — safe to call on any handle openPrintWindow() returned, or on
// null/undefined.
export function discardPrintWindow(handle) {
  handle?.remove?.();
}

// Writes an arbitrary, already-built HTML string into the print surface and triggers print.
// Content-agnostic — not tied to the Registration Card template, so any print builder in this app
// (the Registration Card below, or HotelQuickReservationDialog.jsx's
// buildFilledReservationFormHtml) can share this same iframe/print mechanism instead of each
// reimplementing it. Returns true if it actually printed, false if `handle` is missing (e.g.
// iframe creation itself failed) — lets callers show a visible warning instead of failing
// silently.
export function writeHtmlToPrintWindow(handle, html) {
  if (!handle || !handle.contentWindow) return false;
  const doc = handle.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    handle.contentWindow.focus();
    handle.contentWindow.print();
    // Give the browser's print dialog time to actually read the content before discarding the
    // iframe — removing it immediately can blank out an in-progress print preview.
    setTimeout(() => discardPrintWindow(handle), 2000);
  }, 450);
  return true;
}

// ─── Registration Card-specific wrappers (kept for any other future caller of THIS template) ──
export function openRegistrationCardWindow() {
  return openPrintWindow();
}

export function writeRegistrationCardToWindow(handle, booking) {
  return writeHtmlToPrintWindow(handle, buildHtml(booking, getCompany()));
}

export function discardRegistrationCardWindow(handle) {
  return discardPrintWindow(handle);
}

// Convenience one-shot for callers that already have the booking data ready at click time (e.g.
// reprinting from a report row) — open + write in one call.
export function printRegistrationCard(booking) {
  return writeRegistrationCardToWindow(openRegistrationCardWindow(), booking);
}
