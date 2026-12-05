const mongoose = require("mongoose");
const autoModel = require("../utils/autoModel");

// Per-tenant settings for online orders (2026-12-02) — one document per tenant, written with
// findOneAndUpdate + upsert. A dedicated collection, not a Tenant flag, so no Super Admin
// provisioning change is needed (same reasoning as NotificationSetting).
const onlineOrderSettingSchema = new mongoose.Schema(
  {
    // Who pays the GST on a Zomato / Swiggy order: "platform" (section 9(5) CGST: the bill carries no tax) or
    // "restaurant" (the restaurant bills GST as on any bill). Orders from other sources are always billed with GST.
    aggregatorGstMode: { type: String, enum: ["platform", "restaurant"], default: "platform" },
    // Preparation time (minutes) pre-selected on the Accept button.
    defaultPrepMinutes: { type: Number, default: 20, min: 5, max: 180 },
    // Online order printing through the Print Agent, per restaurant ID: { "zomato:<resId>" | "swiggy:<resId>" |
    // "other": { counter, kot, bill, autoKot, autoBill, billCopies } }. Absent = print as before. Edited on the
    // Print Stations page (controller/printingController.js).
    printRules: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true }
);

const _OnlineOrderSetting = mongoose.model("OnlineOrderSettings", onlineOrderSettingSchema);
module.exports = autoModel("OnlineOrderSettings", _OnlineOrderSetting);
