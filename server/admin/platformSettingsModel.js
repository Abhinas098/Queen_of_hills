const mongoose = require("mongoose");

// Platform-wide settings (2026-11-13, agent.md) — a SINGLE document covering every company on
// the platform, deliberately NOT a per-tenant field on tenantModel.js: the Sidebar's "Need Help?
// Contact Support" widget must show the SAME support contact to every company, set once by a
// platform Super Admin, not configured per-tenant. Singleton pattern: always read/write the one
// document with _id "global" (see getPlatformSettings/updatePlatformSettings in
// superAdminController.js, which upsert it into existence on first use).
const platformSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "global" },
    supportContact: {
      enabled: { type: Boolean, default: false },
      phone: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, default: "" },
      // WhatsApp number only, digits with country code, no "+" or spaces (e.g. "919000000000") —
      // used to build a wa.me link client-side.
      whatsapp: { type: String, trim: true, default: "" },
    },
  },
  { timestamps: true }
);

// Exported as schema only — model is registered on the adminDb connection, same pattern as tenantModel.js
module.exports = platformSettingsSchema;
