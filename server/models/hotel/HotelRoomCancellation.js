const mongoose = require("mongoose");

// Room Cancellation Register (2026-09-19, agent.md, explicit request: client feedback item #31 —
// "A Room Cancellation Register needs to be added. Also, while cancelling a room, the
// Cancellation Reason should be made mandatory.") — a standalone historical record, not derived
// from HotelBooking at read time, because a PARTIAL cancellation (one linked room out of several)
// leaves no trace at all on the booking afterward — cancelBookingRooms just splices the room out
// of booking.linkedRooms, so nothing would be left to list in a register without this. A whole-
// booking cancellation does leave booking.status:"cancelled" behind, but is recorded here too for
// one consistent register regardless of which kind of cancellation it was.
const hotelRoomCancellationSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "HotelBookings", required: true },
    room:    { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms", required: true },
    // Denormalized display fields (2026-09-19) — same convention as EinvoiceRecord.billNo: the
    // booking/room may later change or the room could be reassigned, but this register must keep
    // showing what was true at the moment of cancellation.
    roomNumber:  { type: String, trim: true, default: "" },
    guestName:   { type: String, trim: true, default: "" },
    phone:       { type: String, trim: true, default: "" },
    arrivalDate:   { type: Date, default: null },
    departureDate: { type: Date, default: null },
    // true when this cancellation took the ENTIRE booking down (primary room cancelled, releasing
    // every linked room too) — cancelBookingRooms creates one record per room in that case, all
    // sharing this flag, rather than a single ambiguous "booking-level" row.
    wasEntireBooking: { type: Boolean, default: false },
    reason:      { type: String, trim: true, required: true },
    cancelledBy:     { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    cancelledByName: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

hotelRoomCancellationSchema.index({ booking: 1 });
hotelRoomCancellationSchema.index({ cancelledAt: -1 });

const _HotelRoomCancellation = mongoose.model("HotelRoomCancellations", hotelRoomCancellationSchema);
module.exports = require("../../utils/autoModel")("HotelRoomCancellations", _HotelRoomCancellation);
