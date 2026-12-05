// Every report's "dateFrom"/"dateTo" query param is a plain "YYYY-MM-DD" calendar date picked
// from a client-side <input type="date"> — it means that day in IST (this app is India-only:
// GST, INR throughout), not UTC. Building $gte/$lte straight from `new Date(dateFrom)` /
// `new Date(dateTo + 'T23:59:59.999Z')` treats it as a UTC day, which starts 5.5h before the
// true IST day — any record timestamped 00:00-05:29 IST on that date silently falls into the
// *previous* UTC day and gets dropped from single-day reports (while still correctly showing up
// in wider Month/Year ranges, since only the range's own start/end boundary is affected). Mirrors
// the fix already applied client-side for HotelTransaction on 2026-07-13 (DayEndReport.jsx).
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istDayStart(dateStr) {
  return new Date(new Date(`${dateStr}T00:00:00.000Z`).getTime() - IST_OFFSET_MS);
}
function istDayEnd(dateStr) {
  return new Date(new Date(`${dateStr}T23:59:59.999Z`).getTime() - IST_OFFSET_MS);
}

module.exports = { istDayStart, istDayEnd };
