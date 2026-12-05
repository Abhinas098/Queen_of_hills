const mongoose = require("mongoose");

// Stock request from Bar / Kitchen / Puff Inventory to Main Inventory. Nothing moves while it is
// "pending". "confirmed" takes the approved quantity out of Main and puts it into the requesting
// inventory. A confirmed request is not edited: it is cancelled and entered again.

const TRANSFER_TARGETS = ["bar", "kitchen", "puff"];
const TRANSFER_STATUSES = ["pending", "confirmed", "rejected", "cancelled"];

const itemSchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    requestedQty: { type: Number, required: true, min: 0.0001 },
    approvedQty: { type: Number, default: 0, min: 0 }, // set when confirmed
    // Bar only: the Bar Item that receives the sealed bottles.
    barItem: { type: mongoose.Schema.Types.ObjectId, ref: "BarItems" },
    bottleSizeMl: { type: Number, min: 1 },
  },
  { _id: true }
);

const inventoryTransferRequestSchema = new mongoose.Schema(
  {
    voucherNo: { type: String, trim: true, default: "" },
    toInventory: { type: String, enum: TRANSFER_TARGETS, required: true },
    date: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    items: { type: [itemSchema], validate: (v) => Array.isArray(v) && v.length > 0 },
    status: { type: String, enum: TRANSFER_STATUSES, default: "pending" },
    requestedBy: { type: String, trim: true, default: "" },
    confirmedBy: { type: String, trim: true, default: "" },
    confirmedAt: { type: Date },
    rejectedBy: { type: String, trim: true, default: "" },
    rejectedAt: { type: Date },
    cancelledBy: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

inventoryTransferRequestSchema.index({ toInventory: 1, status: 1, date: -1 });

const _InventoryTransferRequest = mongoose.model("InventoryTransferRequests", inventoryTransferRequestSchema);
module.exports = require("../utils/autoModel")("InventoryTransferRequests", _InventoryTransferRequest);
module.exports.TRANSFER_TARGETS = TRANSFER_TARGETS;
module.exports.TRANSFER_STATUSES = TRANSFER_STATUSES;
