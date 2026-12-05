const mongoose = require("mongoose");

// Singleton settings doc (offline installs only) — one document total, holding the
// cloud tenant to push to and a per-collection sync watermark.
const cloudSyncConfigSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    cloudDbName: { type: String, trim: true, default: "" },
    // Set only via a verified pick from the live cloud tenant list (server/utils/cloudSync.js
    // verifyCloudTenant) — never hand-typed. Kept alongside cloudDbName purely for display,
    // so the settings screen can show "syncing to: <name>" instead of a raw db name.
    cloudTenantId: { type: String, trim: true, default: "" },
    cloudTenantName: { type: String, trim: true, default: "" },
    intervalMinutes: { type: Number, default: 5, min: 1 },
    lastSyncedAt: { type: Map, of: Date, default: {} },
    lastRunAt: { type: Date, default: null },
    lastRunStatus: { type: String, enum: ["never", "success", "error"], default: "never" },
    lastRunError: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CloudSyncConfig", cloudSyncConfigSchema);
