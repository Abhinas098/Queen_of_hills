const mongoose = require("mongoose");

// Recorded whenever a sync finds the same document changed on both sides since the
// last successful sync — last-write-wins still applies, but the losing side is kept
// here so nothing is silently lost without a trace.
const syncConflictLogSchema = new mongoose.Schema(
  {
    collectionName: { type: String, required: true },
    docId: { type: String, required: true },
    localUpdatedAt: { type: Date },
    cloudUpdatedAt: { type: Date },
    winner: { type: String, enum: ["local", "cloud"], required: true },
    losingSnapshot: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SyncConflictLog", syncConflictLogSchema);
