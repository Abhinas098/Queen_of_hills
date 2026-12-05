const mongoose = require("mongoose");

// Company Master (2026-08-15, agent.md) — a reusable, searchable directory of corporate/company
// clients, so staff don't have to retype the same company's billing details on every reservation.
// Field names deliberately mirror HotelBooking's existing companyName/gstin/companyAddress/
// companyState/companyStateCode/companyPincode (agent.md §3 — same shape as the GST auto-lookup
// already fills into a booking, so a selected company can be spread straight into booking form
// state with no field-name translation).
const hotelCompanySchema = new mongoose.Schema(
  {
    name:        { type: String, required: true, trim: true, maxlength: 150 },
    gstin:       { type: String, trim: true, default: "" },
    address:     { type: String, trim: true, default: "" },
    state:       { type: String, trim: true, default: "" },
    stateCode:   { type: String, trim: true, default: "" },
    pincode:     { type: String, trim: true, default: "" },
    // Other required information (agent.md, user's own wording) — a company's own contact point,
    // separate from any individual guest's phone/email captured per-booking.
    contactPerson: { type: String, trim: true, default: "" },
    phone:         { type: String, trim: true, default: "" },
    email:         { type: String, trim: true, default: "" },
    active:      { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

hotelCompanySchema.index({ active: 1, name: 1 });
// Search-as-you-type lookup (Reservation's Company field) filters/sorts by name — same indexed
// shape every sibling master (HotelBookingType, HotelBookedVia, HotelBillingInstruction) uses.
hotelCompanySchema.index({ name: "text" });

const _HotelCompany = mongoose.model("HotelCompanies", hotelCompanySchema);
module.exports = require("../../utils/autoModel")("HotelCompanies", _HotelCompany);
