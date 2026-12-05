const mongoose = require("mongoose");

// One audit record per checkout's Item Check step (replaces the old separate
// Issuance + Inspection models — the two-step issue-then-reconcile flow was
// collapsed into a single step done at checkout, see agent.md session notes).
const usageItemSchema = new mongoose.Schema({
  inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: "HotelInventoryItems", required: true },
  itemName:      { type: String, trim: true },
  qty:           { type: Number, required: true, min: 1 },
  consumed:      { type: Boolean, default: true },
  unitPrice:     { type: Number, default: 0 },
  chargeAmount:  { type: Number, default: 0 },
}, { _id: false });

const hotelInventoryUsageSchema = new mongoose.Schema({
  booking:    { type: mongoose.Schema.Types.ObjectId, ref: "HotelBooking" },
  room:       { type: mongoose.Schema.Types.ObjectId, ref: "HotelRoom", required: true },
  roomNumber: { type: String, trim: true },
  guestName:  { type: String, trim: true },
  checkedBy:  { type: String, trim: true, required: true },
  items:      { type: [usageItemSchema], default: [] },
  checkedAt:  { type: Date, default: Date.now },
}, { timestamps: true });

hotelInventoryUsageSchema.index({ room: 1, checkedAt: -1 });
hotelInventoryUsageSchema.index({ checkedAt: -1 });

const _HotelInventoryUsage = mongoose.model("HotelInventoryUsage", hotelInventoryUsageSchema);
module.exports = require("../../utils/autoModel")("HotelInventoryUsage", _HotelInventoryUsage);
