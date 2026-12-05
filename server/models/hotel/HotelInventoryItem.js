const mongoose = require("mongoose");

const hotelInventoryItemSchema = new mongoose.Schema(
  {
    name:              { type: String, required: true, trim: true, maxlength: 100 },
    // Free-text, matches a HotelInventoryCategory.name (stored as a string, not an ObjectId
    // ref, same pattern as HotelBooking.billingInstructions/bookedVia — see agent.md §22) so
    // existing items stay valid even if a category is later renamed or deactivated.
    category:          { type: String, trim: true, maxlength: 80, default: "Other" },
    unit:              { type: String, required: true, trim: true, maxlength: 40 },
    defaultQtyPerRoom: { type: Number, default: 1, min: 0 },
    // Charge applied per unit when a staff member marks this item "not consumed" at checkout
    // (e.g. taken/damaged linen or equipment). Leave at 0 for complimentary consumables
    // (soap, toothbrush, etc.) that should never be billed regardless of consumed status.
    price:             { type: Number, default: 0, min: 0 },
    gstRate:           { type: Number, enum: [5, 18], default: 18 },
    description:       { type: String, trim: true, maxlength: 200, default: "" },
    active:            { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelInventoryItemSchema.index({ active: 1, category: 1, name: 1 });

const _HotelInventoryItem = mongoose.model("HotelInventoryItems", hotelInventoryItemSchema);
module.exports = require("../../utils/autoModel")("HotelInventoryItems", _HotelInventoryItem);
