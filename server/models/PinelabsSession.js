const mongoose = require("mongoose");

// Replaces Redis. TTL index auto-deletes docs after 300 s (matches Pine Labs auto-cancel window).
const pinelabsSessionSchema = new mongoose.Schema(
  {
    transactionNumber: { type: String, required: true, unique: true },
    status:  { type: String, enum: ["PENDING", "APPROVED", "DECLINED"], default: "PENDING" },
    ptrid:   { type: String },
    amount:  { type: Number },
    mode:    { type: String },
    // Which Pine Labs terminal this transaction ran on (2026-11-19 multi-terminal) — "legacy"/"env"
    // for the deprecated single-config/.env fallback paths. Needed so status/cancel polling re-
    // resolves the SAME terminal's credentials, not just whichever one happens to be configured.
    terminalId: { type: String, default: "" },
    // approval fields (set on APPROVED)
    rrn:              String,
    approvalCode:     String,
    cardType:         String,
    cardNumberMasked: String,
    acquirerName:     String,
    tid:              String,
    batchNumber:      String,
    // decline
    reason: String,
    expiresAt: { type: Date, default: () => new Date(Date.now() + 300_000) },
  },
  { timestamps: true }
);

pinelabsSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("PinelabsSession", pinelabsSessionSchema);
