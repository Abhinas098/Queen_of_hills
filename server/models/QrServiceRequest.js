const mongoose = require("mongoose");

// A customer at a table asking for something from their phone: a waiter, the bill, or a short message.
// It is not an order and changes nothing on the table; staff see it and mark it done.
const qrServiceRequestSchema = new mongoose.Schema(
  {
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", required: true },
    tableName: { type: String, default: "" },
    type: { type: String, enum: ["waiter", "bill", "message"], required: true },
    message: { type: String, trim: true, default: "", maxlength: 300 },
    customerName: { type: String, trim: true, default: "", maxlength: 60 },
    // On a bill call: how the guest means to pay, so staff bring the right thing. "" = not said.
    payBy: { type: String, enum: ["", "cash", "card", "upi"], default: "" },
    deviceKey: { type: String, required: true },
    status: { type: String, enum: ["new", "done", "expired"], default: "new" },
    // Present only while a waiter or bill call is open, so a table has at most one of each.
    openKey: { type: String },
    respondedAt: { type: Date, default: null },
    respondedBy: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

qrServiceRequestSchema.index({ openKey: 1 }, { unique: true, partialFilterExpression: { openKey: { $type: "string" } } });
qrServiceRequestSchema.index({ status: 1, createdAt: 1 });
qrServiceRequestSchema.index({ table: 1, deviceKey: 1, createdAt: -1 });

const _QrServiceRequest = mongoose.model("QrServiceRequests", qrServiceRequestSchema);
module.exports = require("../utils/autoModel")("QrServiceRequests", _QrServiceRequest);
