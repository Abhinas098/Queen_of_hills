const mongoose = require("mongoose");

const banquetEventTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

const _BanquetEventType = mongoose.model("BanquetEventTypes", banquetEventTypeSchema);
module.exports = require("../../utils/autoModel")("BanquetEventTypes", _BanquetEventType);
