const mongoose = require("mongoose");
const autoModel = require("../utils/autoModel");

// Per-tenant notification preferences, editable from the tenant's own Notification Settings page.
// One document per tenant (the routes use findOneAndUpdate with upsert). Kept in a dedicated
// collection — deliberately NOT a new Tenant flag — so enabling/disabling alerts needs no Super
// Admin provisioning change and cannot alter any existing business logic.
const notificationSettingSchema = new mongoose.Schema(
  {
    // Low-stock / item reorder alerts, driven by StockItemMaster.reorderLevel.
    itemReorderEnabled: { type: Boolean, default: false },
    // A new kitchen ticket (KOT) has been sent to the Kitchen Display.
    kdsEnabled: { type: Boolean, default: false },
    // A table booking is due within reservationLeadMinutes.
    tableReservationEnabled: { type: Boolean, default: false },
    // A new online order (onlineOrderController.js) also adds a bell entry when this is on.
    newOnlineOrderEnabled: { type: Boolean, default: false },
    // Minutes BEFORE the reservation time to raise the reminder (0 = at the time).
    reservationLeadMinutes: { type: Number, default: 30, min: 0, max: 1440 },
    // How long an alert stays in the bell list: N days, 0 = only today's (IST). Rows are only
    // hidden, not deleted (the 30-day TTL on Notification still removes them), so the cron never
    // raises and pushes the same alert again.
    retentionDays: { type: Number, default: 1, min: 0, max: 30 },
  },
  { timestamps: true }
);

const _NotificationSetting = mongoose.model("NotificationSettings", notificationSettingSchema);
module.exports = autoModel("NotificationSettings", _NotificationSetting);
