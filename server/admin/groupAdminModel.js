const mongoose = require("mongoose");
const bcrypt = require("../utils/passwordHash");

// Deliberately its own collection — not a role on SuperAdmin or a tenant User — mirrors how
// SuperAdmin is already its own small bcrypt-backed collection separate from tenant Users.
// See docs/FUTURE-PLAN-multi-property.md §2 for why this stays a distinct actor.
const groupAdminSchema = new mongoose.Schema(
  {
    name:  { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    // Which Group this login is scoped to. Not unique on this field — the schema allows more
    // than one named login per group later (e.g. owner + accountant), even though the current
    // Super Admin UI only ever creates/updates a single one per group for now.
    groupId: { type: String, required: true, trim: true, lowercase: true, index: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

groupAdminSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 12);
});

groupAdminSchema.methods.matchPassword = async function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = groupAdminSchema;
