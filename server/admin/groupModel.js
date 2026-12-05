const mongoose = require("mongoose");

const groupSchema = new mongoose.Schema(
  {
    groupId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    groupName: { type: String, required: true, trim: true },
    ownerContact: {
      name:  { type: String, trim: true },
      email: { type: String, lowercase: true, trim: true },
      phone: { type: String, trim: true },
    },
    // Suspending a group only disables its Group Admin login — the linked tenants keep
    // operating normally, exactly like Tenant.active vs a tenant's own users.
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Exported as schema only — model is registered on the adminDb connection, same pattern as tenantModel.js
module.exports = groupSchema;
