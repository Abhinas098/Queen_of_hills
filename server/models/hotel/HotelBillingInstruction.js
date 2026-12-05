const mongoose = require("mongoose");

const hotelBillingInstructionSchema = new mongoose.Schema(
  {
    code:        { type: String, trim: true, maxlength: 20, uppercase: true, default: "" },
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelBillingInstructionSchema.index({ active: 1, name: 1 });

const _HotelBillingInstruction = mongoose.model("HotelBillingInstructions", hotelBillingInstructionSchema);
module.exports = require("../../utils/autoModel")("HotelBillingInstructions", _HotelBillingInstruction);
