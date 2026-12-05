const mongoose = require("mongoose");

const banquetPropertySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

const _BanquetProperty = mongoose.model("BanquetProperties", banquetPropertySchema);
module.exports = require("../../utils/autoModel")("BanquetProperties", _BanquetProperty);
