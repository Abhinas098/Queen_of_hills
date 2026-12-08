const mongoose = require("mongoose");

// One person who runs several restaurants. Each restaurant keeps its own database and its own user
// account; this record only says which of those accounts belong to the same admin, so they can switch
// between them. Accounts are linked deliberately by the platform admin, by user id. They are never
// matched by e-mail or phone: two restaurants can hold different people with the same address.
const adminAccountSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    accounts: [
      {
        _id: false,
        tenantId: { type: String, required: true, trim: true, lowercase: true },
        userId: { type: mongoose.Schema.Types.ObjectId, required: true },
      },
    ],
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// A restaurant account belongs to at most one such person.
adminAccountSchema.index({ "accounts.tenantId": 1, "accounts.userId": 1 }, { unique: true });

module.exports = adminAccountSchema;
