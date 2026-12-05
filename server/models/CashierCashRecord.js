const mongoose = require("mongoose");

// One record per (cashier, businessDate) — backs the Cashier Report's cash-reconciliation
// section (Opening Cash / Cash Paid Out / Actual Cash / Cash Short-Excess). This did not exist
// anywhere in the app before (no shift/till model at all, grepped and confirmed zero hits) —
// added instead of zero-filling those fields per agent.md §8 (absent, not fabricated). Deliberately
// NOT a shift-lifecycle state machine (no open/close status) — just an editable daily entry per
// cashier, since no shift concept exists elsewhere in this codebase to hang that off of.
const cashierCashRecordSchema = new mongoose.Schema(
  {
    cashier: { type: mongoose.Schema.Types.ObjectId, ref: "Users", required: true },
    businessDate: { type: String, required: true, trim: true },
    shiftLabel: { type: String, trim: true, default: "" },
    openingCash: { type: Number, default: 0, min: 0 },
    cashPaidOutEntries: [
      {
        amount: { type: Number, required: true, min: 0 },
        reason: { type: String, trim: true, default: "" },
        at: { type: Date, default: Date.now },
        enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
      },
    ],
    // null = not yet counted/closed for this cashier+day — distinct from 0, which would claim the
    // drawer was actually counted and found empty. The report reads this as absent, not ₹0.00,
    // until a real count is saved (matches agent.md §8's "absent, not zeroed out").
    actualCash: { type: Number, default: null },
    closedAt: { type: Date, default: null },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    remarks: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

cashierCashRecordSchema.index({ cashier: 1, businessDate: 1 }, { unique: true });

const _CashierCashRecord = mongoose.model("CashierCashRecords", cashierCashRecordSchema);
module.exports = require("../utils/autoModel")("CashierCashRecords", _CashierCashRecord);
