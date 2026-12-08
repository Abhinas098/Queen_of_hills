const mongoose = require("mongoose");

// An order placed by a customer from the ordering page. It stays here until staff accept it (or it is
// accepted automatically); only then does an Order, with its kitchen and bar tickets, exist.
const lineSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", required: true },
    name: { type: String, required: true, trim: true },
    rateLabel: { type: String, trim: true, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    regularPrice: { type: Number, min: 0 },
    notes: { type: String, trim: true, default: "", maxlength: 200 },
  },
  { _id: false }
);

const qrOrderSchema = new mongoose.Schema(
  {
    requestNo: { type: String, required: true, unique: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", required: true },
    tableCode: { type: String, default: "" },
    tableName: { type: String, default: "" },
    link: { type: mongoose.Schema.Types.ObjectId, ref: "TableLinks", required: true },
    via: { type: String, enum: ["qr", "nfc"], default: "qr" },
    // The visit it was ordered in (QrSitting).
    sitting: { type: mongoose.Schema.Types.ObjectId, ref: "QrSittings", default: null },
    // A random id the customer's browser keeps, so each phone knows its own orders.
    deviceKey: { type: String, required: true },
    // Sent with the order; the same value again (a retry or double tap) returns the first order.
    clientRef: { type: String, required: true },
    customerName: { type: String, trim: true, default: "", maxlength: 60 },
    customerPhone: { type: String, trim: true, default: "", maxlength: 20 },
    notes: { type: String, trim: true, default: "", maxlength: 300 },
    items: { type: [lineSchema], required: true },
    // As shown to the customer when ordering. The bill is calculated by the POS.
    estimate: {
      subtotal: { type: Number, default: 0 },
      discount: { type: Number, default: 0 },
      tax: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    payment: {
      method: { type: String, enum: ["counter", "upi"], default: "counter" },
      upiRef: { type: String, trim: true, default: "", maxlength: 40 },
      claimedAt: { type: Date, default: null },
    },
    status: { type: String, enum: ["new", "accepted", "rejected", "cancelled", "expired"], default: "new" },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: null },
    // The table order's own number, kept so every screen can show both numbers together.
    orderNo: { type: String, trim: true, default: "" },
    respondedAt: { type: Date, default: null },
    respondedBy: { type: String, trim: true, default: "" },
    rejectReason: { type: String, trim: true, default: "", maxlength: 200 },
  },
  { timestamps: true }
);

qrOrderSchema.index({ deviceKey: 1, clientRef: 1 }, { unique: true });
qrOrderSchema.index({ status: 1, createdAt: -1 });
qrOrderSchema.index({ table: 1, createdAt: -1 });
qrOrderSchema.index({ order: 1 });
qrOrderSchema.index({ sitting: 1 });

const _QrOrder = mongoose.model("QrOrders", qrOrderSchema);
module.exports = require("../utils/autoModel")("QrOrders", _QrOrder);
