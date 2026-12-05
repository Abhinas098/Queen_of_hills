// WBTDCL Booking Sync Feed adapter (2026-09-20) — see Hotel_Module_Booking_Sync_API_Guide.pdf
// (internal SOP) for the full contract. Implements the generic
// `poll(credentials, cursor) -> { bookings, nextCursor, caughtUp, raw }` contract expected by
// server/utils/bookingChannelSync.js / bookingChannelProviders/index.js.
//
// Field-shape confirmed against a real WBTDCL response payload shared 2026-09-20 (BookingHeader/
// PropertyDetails/BookerDetails/BookedByDetails/GuestDetails[]/Payment[]/PaymentDetails[]/
// BookingKey) — that sample did NOT include `syncAction`, `pageInfo`, or `CancellationStatus`,
// unlike the SOP's own worked example, so those are all read defensively (optional) here rather
// than assumed present. NOT yet confirmed against a live poll of the actual paginated feed (base
// host is explicitly unconfirmed per the SOP) — normalizeRow() below is validated by
// server/scripts/testWbtdclSync.js against that real sample as a fixture.

const FEED_PATH = "/api/v1/sync/booking-feed";

// WBTDCL dates are "DD/MM/YYYY" strings (confirmed both in the SOP and the real sample) — never
// pass these straight to `new Date(...)`, which parses ambiguous D/M/Y strings as M/D/Y in Node.
// Built with Date.UTC (NOT the local-timezone Date constructor) so the stored value round-trips
// correctly through `.toISOString().slice(0,10)` regardless of server timezone — that's the read
// convention this codebase already relies on elsewhere (e.g. hotelMasterController.js's arrival-
// date check message reads `booking.arrivalDate.toISOString().slice(0,10)` directly). Using the
// local constructor here silently shifted every date back a day when the server runs in IST
// (UTC+5:30) — confirmed against the real WBTDCL sample during testing (2026-09-20).
function parseDDMMYYYY(str) {
  if (!str || typeof str !== "string") return null;
  const m = str.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  return Number.isNaN(date.getTime()) ? null : date;
}

function nightsBetween(arrival, departure) {
  if (!arrival || !departure) return 1;
  const ms = departure.getTime() - arrival.getTime();
  const n = Math.round(ms / (24 * 60 * 60 * 1000));
  return n > 0 ? n : 1;
}

// WBTDCL has two booking reference fields:
//   BookingKey  → "BK26106477"   (8-digit suffix) — used as dedup key in externalRef.id
//   BookingNo   → "LG260106477"  (9-digit, "LG" prefix) — what their portal shows
// Replacing "LG" → "BK" gives "BK260106477" which is what staff see in the WBTDCL portal.
// We use this as resId (the user-visible reference) while keeping BookingKey as the dedup key.
function bookingDisplayRef(bookingKey, bookingNo) {
  if (bookingNo && /^LG/i.test(bookingNo)) return "BK" + bookingNo.slice(2);
  if (bookingNo && /^BK/i.test(bookingNo)) return bookingNo;
  return bookingKey || bookingNo || "";
}

// WBTDCL sends gender as lowercase ("male"/"female"). Our form Select expects "Male"/"Female"/"Other".
function normalizeGender(raw) {
  const s = (raw || "").trim().toLowerCase();
  if (s === "male") return "Male";
  if (s === "female") return "Female";
  if (s === "other") return "Other";
  return "";
}

// WBTDCL sends free-text ID type strings (e.g. "Voter ID Card", "Driving License"). Normalize to
// the exact values the form Select uses: ['Aadhaar', 'PAN', 'Passport', 'Driving License', 'Voter ID'].
// Unknown values are kept verbatim (still better than a blank that forces staff to re-enter).
function normalizeIdType(raw) {
  if (!raw) return "";
  const s = raw.trim().toLowerCase();
  if (s.includes("aadhaar") || s.includes("aadhar")) return "Aadhaar";
  if (s.includes("pan")) return "PAN";
  if (s.includes("passport")) return "Passport";
  if (s.includes("driving") || s.includes("driver")) return "Driving License";
  if (s.includes("voter")) return "Voter ID";
  return raw.trim();
}

// Maps one WBTDCL data[] row to the common intermediate shape every channel adapter produces.
// Deliberately does NOT attempt to map WBTDCL's free-text RoomType to a ServeOps Room/RoomCategory
// master (there is no reference between the two systems for that), and does NOT copy WBTDCL's own
// CGST/SGST figures into ServeOps's rate/tax engine (that engine derives GST from the tenant's own
// slab configuration, per agent.md §8 — never fabricate a figure our system didn't itself compute).
// Room assignment and rate entry are left for staff to complete normally before check-in; the
// sync's job is only to guarantee the reservation exists and is visible on Future Booking Report.
function normalizeRow(row) {
  const header = row.BookingHeader || {};
  const booker = row.BookerDetails || {};
  const guestList = row.GuestDetails || [];
  const guest = guestList[0] || {};
  const paymentLines = row.Payment || [];
  const roomLines = row.PaymentDetails || [];

  const isCancellation = header.TransactionType === "Cancellation" || Boolean(row.CancellationStatus);

  const arrivalDate = parseDDMMYYYY(header.CheckIn) || parseDDMMYYYY(roomLines[0]?.CheckIn);
  const departureDate = parseDDMMYYYY(header.CheckOut) || parseDDMMYYYY(roomLines[0]?.CheckOut);

  const totalPaid = paymentLines.reduce((sum, p) => sum + (parseFloat(p.TranAmt) || 0), 0);

  // Room count: PaymentDetails has one row per room per night (same room repeated across nights).
  // Family field in PaymentDetails is a 1-indexed room slot number, not a guest count.
  // Unique Family values = unique room slots = actual number of rooms booked.
  const roomCount = new Set(roomLines.map((r) => String(r.Family))).size || 1;

  // Pax: number of named guests in GuestDetails. Family in GuestDetails is a group/room index
  // (1 = family 1, 2 = family 2, …), NOT a count of people — use list length instead.
  const pax = guestList.length || 1;

  // Room type summary from first night's rows only, grouped by type+tariff to avoid repetition.
  const firstCheckIn = roomLines[0]?.CheckIn;
  const firstNightRooms = firstCheckIn
    ? roomLines.filter((r) => r.CheckIn === firstCheckIn)
    : roomLines.slice(0, roomCount);
  const roomTypeGroups = {};
  for (const r of firstNightRooms) {
    const key = `${r.RoomType || "Room"}|${r.Tariff || "0"}`;
    roomTypeGroups[key] = (roomTypeGroups[key] || 0) + 1;
  }
  const roomTypeSummary = Object.entries(roomTypeGroups)
    .map(([k, count]) => { const [type, tariff] = k.split("|"); return `${type} x${count} (₹${tariff}/night)`; })
    .join(", ");

  // Billing instructions: room info + payment + company (if any).
  const payLine = paymentLines[0];
  const paymentNote = payLine
    ? [
        payLine.PayMode,
        payLine.PayAgent ? `via ${payLine.PayAgent}` : "",
        payLine.TransactionId ? `(Txn: ${payLine.TransactionId})` : "",
        payLine.TranAmt ? `₹${payLine.TranAmt}` : "",
      ].filter(Boolean).join(" ")
    : "";
  const companyNote = payLine?.CompanyName
    ? `Bill to: ${payLine.CompanyName}${payLine.GSTNo ? ` | GST: ${payLine.GSTNo}` : ""}`
    : "";
  const billingInstructionsNote = [
    roomTypeSummary ? `WBTDCL rooms: ${roomTypeSummary}` : "",
    companyNote,
    paymentNote ? `Advance: ${paymentNote}` : "",
  ].filter(Boolean).join(" | ");

  const displayRef = bookingDisplayRef(row.BookingKey, header.BookingNo);

  return {
    channel: "wbtdcl",
    externalId: row.BookingKey,
    displayRef,
    syncAction: row.syncAction || (isCancellation ? "UPDATE" : "CREATE"),
    isCancellation,

    guestName: (guest.GuestName || booker.BookedBy || "").trim() || "Guest",
    phone: (booker.MobileNo || "").trim(),
    email: (booker.Email || "").trim(),
    address: (booker.Address || "").trim(),
    gender: normalizeGender(guest.Sex),
    idType: normalizeIdType(guest.IDType),
    idNumber: (guest.IDNo || "").trim(),
    pax,
    roomCount,

    // Additional guests from GuestDetails[1+] — mapped to name/gender/idNumber only (WBTDCL
    // does not provide mobile/foreigner details for additional guests).
    additionalGuests: guestList.slice(1).map((g) => ({
      name: (g.GuestName || "").trim(),
      type: "Adult",
      gender: normalizeGender(g.Sex),
      mobile: "",
      idNumber: (g.IDNo || "").trim(),
    })),

    arrivalDate,
    departureDate,
    nights: nightsBetween(arrivalDate, departureDate),

    bookingNo: header.BookingNo || "",
    bookingDate: header.BookingDate ? parseDDMMYYYY(header.BookingDate) : null,

    advanceAmount: totalPaid,
    billingInstructionsNote,

    raw: row,
  };
}

async function poll(credentials, cursor) {
  const baseUrl = String(credentials?.baseUrl || "").replace(/\/+$/, "");
  if (!baseUrl) throw new Error("WBTDCL sync: baseUrl is not configured for this tenant's wbtdcl channel");
  if (!credentials?.apiKey) throw new Error("WBTDCL sync: apiKey is not configured for this tenant's wbtdcl channel");

  const url = new URL(`${baseUrl}${FEED_PATH}`);
  if (cursor && cursor.pageHash) {
    // Continuing a walk — per the SOP, NEVER also send pageSize/propertyId once a hash is in play.
    url.searchParams.set("afterPage", cursor.pageHash);
  } else if (credentials.propertyId) {
    // First call / deliberate resync — scope the whole walk to this property from page 0.
    url.searchParams.set("propertyId", credentials.propertyId);
  }

  const res = await fetch(url, { headers: { "x-api-key": credentials.apiKey } });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON body — json stays null */ }

  if (res.status === 404) {
    if (json && json.pageInfo) {
      // "Caught up" / "no earlier data" — normal per the SOP, not an error. Keep polling from the
      // same position (the hash is echoed back unchanged).
      const echoedHash = json.pageInfo.pageHash;
      return {
        bookings: [],
        nextCursor: echoedHash ? { pageHash: echoedHash } : cursor,
        caughtUp: true,
        raw: json,
      };
    }
    // Unknown/expired hash (no pageInfo at all) or a bare call matching nothing — a real problem.
    // Deliberately does NOT auto-restart at page 0: per the SOP, a bare call always discards
    // progress, so silently doing that here on an error could skip data. Needs manual review.
    throw new Error(`WBTDCL sync: ${json?.message || "booking feed returned 404 with no pageInfo — cursor may be invalid, needs manual review before resyncing"}`);
  }

  if (res.status === 400) {
    throw new Error(`WBTDCL sync: ${json?.message || "bad request (400) — check pageSize/filter params against the stored cursor"}`);
  }

  if (!res.ok) {
    throw new Error(`WBTDCL sync: booking feed request failed (${res.status})${json?.message ? `: ${json.message}` : ""}`);
  }

  if (!json || json.success !== true) {
    throw new Error(`WBTDCL sync: unexpected response shape: ${JSON.stringify(json).slice(0, 300)}`);
  }

  const bookings = (json.data || []).map(normalizeRow);
  const nextHash = json.pageInfo?.pageHash;

  return {
    bookings,
    nextCursor: nextHash ? { pageHash: nextHash } : cursor,
    caughtUp: json.pageInfo ? json.pageInfo.isNextPage === false : bookings.length === 0,
    raw: json,
  };
}

module.exports = { poll, normalizeRow, parseDDMMYYYY, bookingDisplayRef, normalizeGender, normalizeIdType };
