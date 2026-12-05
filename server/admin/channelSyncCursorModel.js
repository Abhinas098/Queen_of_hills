const mongoose = require("mongoose");

// Booking Channel Sync cursor (2026-09-20) — durable per-tenant-per-channel bookmark, required by
// the WBTDCL SOP's "we own the cursor" rule: a bare call always restarts the feed at page 0, so the
// last page token MUST be persisted in a DB row, never kept only in-memory. `cursor` is Mixed (not
// a fixed `pageHash` string field) because different channels paginate differently — WBTDCL uses an
// opaque page hash, a future STAAH adapter may use a timestamp/token instead. Exported as schema
// only — registered on the adminDB connection in server/config/adminDb.js, same pattern as
// tenantModel.js/groupModel.js.
const channelSyncCursorSchema = new mongoose.Schema(
  {
    tenantId: { type: String, required: true, trim: true, lowercase: true },
    channel:  { type: String, required: true, enum: ["wbtdcl", "staah"] },
    cursor:   { type: mongoose.Schema.Types.Mixed, default: null },
    lastPolledAt:   { type: Date, default: null },
    lastStatus:     { type: String, enum: ["never", "success", "error"], default: "never" },
    lastError:      { type: String, default: "" },
    lastBookingCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

channelSyncCursorSchema.index({ tenantId: 1, channel: 1 }, { unique: true });

module.exports = channelSyncCursorSchema;
