const mongoose = require("mongoose");

// What the admin "Verify" action removed (utils/billVerify.js). Verify permanently deletes a bill, so
// this keeps only what is needed to answer "who removed which bill, and how much was it". No customer
// details and no copy of the bill.
const billVerificationLogSchema = new mongoose.Schema(
  {
    billId: { type: mongoose.Schema.Types.ObjectId, required: true },
    billNo: { type: String, trim: true, default: "" },
    invoiceNumber: { type: String, trim: true, default: "" },
    amount: { type: Number, default: 0 },
    businessDate: { type: String, default: "" },
    billStatus: { type: String, default: "" },
    orderNos: [{ type: String }],
    keptOrderNos: [{ type: String }],
    ticketNos: [{ type: String }],
    deleted: {
      orders: { type: Number, default: 0 },
      kitchenTickets: { type: Number, default: 0 },
      kots: { type: Number, default: 0 },
      bots: { type: Number, default: 0 },
    },
    by: { type: mongoose.Schema.Types.ObjectId, default: null },
    byName: { type: String, trim: true, default: "" },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

billVerificationLogSchema.index({ at: -1 });

const _BillVerificationLog = mongoose.model("BillVerificationLogs", billVerificationLogSchema);
module.exports = require("../utils/autoModel")("BillVerificationLogs", _BillVerificationLog);
