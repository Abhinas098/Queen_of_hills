const mongoose = require("mongoose");

const hotelRoomSchema = new mongoose.Schema(
  {
    roomNumber:   { type: String, required: true, trim: true, maxlength: 20 },
    roomName:     { type: String, trim: true, maxlength: 80, default: "" },
    floor:        { type: mongoose.Schema.Types.ObjectId, ref: "HotelFloors", required: true },
    roomCategory: { type: mongoose.Schema.Types.ObjectId, ref: "HotelRoomCategories", required: true },
    bedType:      { type: mongoose.Schema.Types.ObjectId, ref: "HotelBedTypes", required: true },
    capacity:     { type: Number, default: 2, min: 1 },
    rate:         { type: Number, default: 0, min: 0 },
    // "maintenance" is the internal DB value (unchanged since 2026-07-06 — renaming it would mean
    // migrating every room document plus every booking-path status check across the codebase for
    // a label-only change). User-facing UI calls this "Block Room" as of 2026-07-09 — Maintenance
    // is now just one category of block (see maintenanceCategory below), not the whole concept.
    status:       { type: String, enum: ["vacant", "occupied", "reserved", "dirty", "checkout", "maintenance"], default: "vacant" },
    // Set when staff prints the Final Bill from HotelBillingDialog's Final Bill step, before the
    // Payment step/actual settle — mirrors RestaurantTable.billPrinted (see brain.md §27). Purely
    // a display override for the room tile ("Bill Printed" instead of "Occupied"); `status` itself
    // stays "occupied". The resume snapshot (discount/notes/payment method/etc.) lives on
    // HotelBooking.billDraft instead, since one booking's bill can cover multiple linked rooms.
    // Reset to false by markHotelBillPrinted's counterpart at actual settle, and defensively by
    // every other status-changing update in hotelMasterController/hotelBillingController so a
    // stale flag can never bleed into an unrelated later booking on the same room.
    billPrinted:  { type: Boolean, default: false },
    // Split Bill in-progress indicator (2026-08-13, agent.md) — mirrors billPrinted's own
    // denormalization: HotelBooking.splitBillSession is where the actual session data lives, but
    // the room grid (HotelDashboard.jsx's RoomTile) only has HotelRoom documents to render from,
    // not the active booking. Set true whenever saveHotelSplitBillSession persists a real
    // (non-null) session; false when that same endpoint clears one (explicit stale-session clear
    // on reopen) AND at every checkout-completion site that already resets billPrinted:false
    // (settleHotelBill/mergeBills/splitSettle) — same reset-site discipline billPrinted's own
    // comment prescribes, so a stale flag can never bleed into an unrelated later booking.
    splitBillPending: { type: Boolean, default: false },
    // Set when status is put into "maintenance" (see hotelMasterController.updateRoomStatus);
    // cleared whenever the room leaves maintenance for any other status.
    maintenanceRemark: { type: String, trim: true, default: "" },
    // Why the room is blocked (2026-07-09) — "Block Room" is the general concept, this is the
    // specific reason category. Defaults to "Maintenance" so pre-existing blocked rooms (created
    // before this field existed) read the same as they always have.
    maintenanceCategory: {
      type: String,
      enum: ["Maintenance", "Renovation", "VIP Hold", "Inspection", "Security", "Other"],
      default: "Maintenance",
    },
    maintenanceAt:     { type: Date, default: null },
    maintenanceBy:     { type: String, trim: true, default: "" },
    // Optional planned window (2026-07-09) — staff may leave End Date blank for open-ended
    // maintenance (never auto-reverts, same as before this feature existed). When End Date IS
    // set, getRooms() lazily flips the room back to "vacant" once it's in the past — see
    // autoRevertExpiredMaintenance() in hotelMasterController.js. Cleared on any exit from
    // maintenance (manual or automatic), same as the fields above.
    maintenanceStartDate: { type: Date, default: null },
    maintenanceEndDate:   { type: Date, default: null },
    description:  { type: String, trim: true, maxlength: 200, default: "" },
    active:       { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelRoomSchema.index({ active: 1, status: 1 });
hotelRoomSchema.index({ roomNumber: 1 });

const _HotelRoom = mongoose.model("HotelRooms", hotelRoomSchema);
module.exports = require("../../utils/autoModel")("HotelRooms", _HotelRoom);
