const mongoose = require("mongoose");

// Designation Master (2026-11-03) — replaces the hardcoded staff designation list
// (Manager/Cashier/Waiter/Chef) with an admin-managed one, same recipe as UnitMaster.js.
// Super Admin is NOT a Designation row — it stays hardcoded in server/utils/roles.js.
const designationMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

designationMasterSchema.index({ active: 1, name: 1 });

const _DesignationMaster = mongoose.model("DesignationMasters", designationMasterSchema);
module.exports = require("../utils/autoModel")("DesignationMasters", _DesignationMaster);
