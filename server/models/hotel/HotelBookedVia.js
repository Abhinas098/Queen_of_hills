const mongoose = require("mongoose");

const hotelBookedViaSchema = new mongoose.Schema(
  {
    code:        { type: String, trim: true, maxlength: 20, uppercase: true, default: "" },
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    gstin:       { type: String, trim: true, default: "" },
    // Default charge this third party's bookings carry (e.g. a typical no-show/cancellation
    // penalty) — auto-fills the Charges field wherever a Booked Via is picked (currently: Mark No
    // Show), instead of staff having to remember/compute each party's own policy. Still a plain
    // manually-editable textfield at the point of use — this only supplies the starting value.
    defaultCharge: { type: Number, default: 0, min: 0 },
    // Is OTA (2026-10-14) — tags this channel (Booking.com, MakeMyTrip, Agoda, etc.) as an
    // Online Travel Agent so downstream consumers (Tally sync) can tell OTA bookings apart from
    // direct/walk-in/corporate ones without guessing from the free-text name. Default false so
    // every existing Booked Via stays "not OTA" until a staff member explicitly ticks it.
    isOta:       { type: Boolean, default: false },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelBookedViaSchema.index({ active: 1, name: 1 });

const _HotelBookedVia = mongoose.model("HotelBookedVias", hotelBookedViaSchema);
module.exports = require("../../utils/autoModel")("HotelBookedVias", _HotelBookedVia);
