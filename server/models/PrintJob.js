const mongoose = require("mongoose");

// One thing sent to one printer: queued → claimed → sent | failed, or unknown / expired.
// The printer is copied in, so a job stays printable even if the counter's settings change.
const printJobSchema = new mongoose.Schema(
  {
    counter: { type: mongoose.Schema.Types.ObjectId, ref: "PrintCounters", required: true },
    printer: { type: mongoose.Schema.Types.Mixed, required: true },
    use: { type: String, enum: ["receipt", "kot", "slip", "test"], required: true },
    title: { type: String, default: "", maxlength: 160 },
    blocks: { type: [mongoose.Schema.Types.Mixed], required: true },
    status: { type: String, enum: ["queued", "claimed", "sent", "failed", "unknown", "expired"], default: "queued" },
    error: { type: String, default: "", maxlength: 300 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    createdByName: { type: String, default: "", maxlength: 80 },
    // Given by a client that may send the same job again (the phone app after a lost answer). No default:
    // jobs without one must stay out of the unique index below.
    requestId: { type: String, maxlength: 64 },
    claimedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

printJobSchema.index({ counter: 1, status: 1, createdAt: 1 });
// One requestId is queued once, so a repeated send cannot print twice.
printJobSchema.index({ counter: 1, requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: "string" } } });
// Print history is kept for 30 days.
printJobSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const _PrintJob = mongoose.model("PrintJobs", printJobSchema);
module.exports = require("../utils/autoModel")("PrintJobs", _PrintJob);
