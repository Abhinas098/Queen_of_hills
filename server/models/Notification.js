const mongoose = require("mongoose");
const autoModel = require("../utils/autoModel");

// Tenant-scoped in-app notification. One row per event; `key` makes the event idempotent so a
// retried cron run (or a server restart) can never create duplicates. Read state is per user via
// `readBy`, so one shared row can serve every staff member of the tenant.
const notificationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    type: {
      type: String,
      required: true,
      enum: ["item-reorder", "kds", "table-reservation", "online-order"],
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, default: "" },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    readBy: { type: [String], default: [] },
  },
  { timestamps: true }
);

notificationSchema.index({ key: 1 }, { unique: true });
// Inbox rows are short-lived alerts: MongoDB's TTL monitor removes them 30 days after creation so
// the collection (and the per-user unread count, which scans it) stays small. Sorting by
// createdAt (either direction) uses this same index.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const _Notification = mongoose.model("Notifications", notificationSchema);
module.exports = autoModel("Notifications", _Notification);
