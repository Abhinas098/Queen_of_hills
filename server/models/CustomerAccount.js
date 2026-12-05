const mongoose = require("mongoose");

// On Account / wallet ledger (2026-11-20) — a running credit balance per guest or company,
// independent of any single bill. A guest who tenders more than their bill (On Account payment
// method, ProcessPaymentDialog.jsx) leaves the excess here as credit; a later bill at this same
// tenant can draw down that balance instead of collecting fresh cash. Keyed by phone (guest) or
// companyName (company) — whichever the staff filled in — never both, see accountKey below.
// One doc per tenant DB per guest/company, same per-tenant-DB isolation every other model here
// already has (autoModel/tenantContext) — balances never leak across tenants.
const customerAccountSchema = new mongoose.Schema(
  {
    // Normalized lookup key — lowercased/trimmed phone, or lowercased/trimmed company name when
    // no phone was given. Unique per tenant DB so the same guest/company always resolves to the
    // same running balance, no matter which bill they're paying.
    accountKey: { type: String, required: true, trim: true, lowercase: true, unique: true },
    name: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    companyName: { type: String, trim: true, default: "" },
    balance: { type: Number, default: 0 },
    // Append-only history — one entry per On Account bill that touched this account, whether it
    // added credit (amountTendered > billAmount) or drew it down (amountTendered < billAmount).
    transactions: [{
      date:             { type: Date, default: Date.now },
      amountTendered:   { type: Number, default: 0 },
      billAmount:       { type: Number, default: 0 },
      balanceAfter:     { type: Number, default: 0 },
      posTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: "PosTransactions", default: null },
      billNo:           { type: String, trim: true, default: "" },
      by:               { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    }],
  },
  { timestamps: true }
);

customerAccountSchema.index({ phone: 1 });
customerAccountSchema.index({ companyName: 1 });

const _CustomerAccount = mongoose.model("CustomerAccounts", customerAccountSchema);
module.exports = require("../utils/autoModel")("CustomerAccounts", _CustomerAccount);
