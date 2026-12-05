const mongoose = require("mongoose");

// Dated stock ledger — one row per "Add Stock" batch, not one cumulative doc per item.
// The row with the latest `date` for a given `inventoryItem` is the active batch that
// ongoing checkout usage (consumedQty/chargedQty) draws down from; older rows are frozen
// history. openingStock for a new batch = the active batch's currentStock (before this
// addition) + the qty just added, so batches chain: 100 -> issue 30 -> current 70 ->
// add 50 -> new opening 120.
const hotelInventoryStockSchema = new mongoose.Schema({
  inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: "HotelInventoryItems", required: true },
  date:          { type: Date, default: Date.now },
  openingStock:  { type: Number, default: 0, min: 0 },
  consumedQty:   { type: Number, default: 0, min: 0 },
  chargedQty:    { type: Number, default: 0, min: 0 },
  currentStock:  { type: Number, default: 0 },
  addedBy:       { type: String, trim: true, default: "" },
}, { timestamps: true });

hotelInventoryStockSchema.index({ inventoryItem: 1, date: -1 });

const _HotelInventoryStock = mongoose.model("HotelInventoryStock", hotelInventoryStockSchema);
module.exports = require("../../utils/autoModel")("HotelInventoryStock", _HotelInventoryStock);
