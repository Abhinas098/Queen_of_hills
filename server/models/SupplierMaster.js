const mongoose = require("mongoose");

// Supplier / Company Master (Portion Control Master data, 2026-08-29) — a reusable, searchable
// directory of suppliers so staff don't have to retype the same supplier's details on every
// Receipt Note. Field shape deliberately mirrors server/models/hotel/HotelCompany.js (same
// "Company Master" concept, same fields — name/gstin/address/state/stateCode/pincode/
// contactPerson/phone/email) but kept as its own model, not shared with HotelCompany: that one is
// a corporate client this property BILLS (hotel bookings), this one is a supplier this property
// BUYS FROM (restaurant purchases) — same shape, different domain, per agent.md §6 module
// isolation (don't let a hotel-billing concept and a restaurant-purchasing concept collide just
// because their fields happen to match).
const supplierMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    gstin: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    stateCode: { type: String, trim: true, default: "" },
    pincode: { type: String, trim: true, default: "" },
    contactPerson: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

supplierMasterSchema.index({ active: 1, name: 1 });
supplierMasterSchema.index({ name: "text" });

const _SupplierMaster = mongoose.model("SupplierMasters", supplierMasterSchema);
module.exports = require("../utils/autoModel")("SupplierMasters", _SupplierMaster);
