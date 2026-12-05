const mongoose = require("mongoose");

// Atomic multi-document writes across a tenant's own connection (2026-08-14) — several hotel
// flows mutate a HotelBooking AND one or more HotelRoom documents TOGETHER as separate, sequential
// writes (Check-In, No Show, Cancel Reservation, Room Transfer/Shift, and every checkout-completion
// path). Without a transaction, a failure between them leaves the two silently desynced with no
// reconciliation afterward — confirmed production incident: a guest's booking.status showed
// "checkedIn" while their room's status stayed "vacant" (the booking save succeeded, but the
// following HotelRoom write never landed), leaving the room falsely available for a second guest
// to be walked into while it was already occupied. A second live instance of the identical gap was
// found the same session in checkout: a linked room stayed stuck "occupied" after its booking had
// already completed checkedOut, because the linked-room HotelRoom.updateMany() after the primary
// room's own update never completed.
//
// Sessions come from the CURRENT TENANT'S connection (req.tenantDB, set by tenantResolver.js) —
// NOT the default mongoose connection — since every hotel model (HotelBooking/HotelRoom/etc.) is
// autoModel-proxied (see utils/autoModel.js) to whichever tenant is active for this request; a
// session from the wrong connection would silently protect nothing. Falls back to the default
// connection only in the (non-multi-tenant) case where req.tenantDB was never set.
async function withTenantTransaction(req, fn) {
  const session = await (req.tenantDB || mongoose).startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { withTenantTransaction };
