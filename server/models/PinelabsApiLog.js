const mongoose = require("mongoose");

const pinelabsApiLogSchema = new mongoose.Schema(
  {
    path:              { type: String, required: true },
    request:           { type: mongoose.Schema.Types.Mixed },
    response:          { type: mongoose.Schema.Types.Mixed },
    httpStatus:        { type: Number, default: null },
    success:           { type: Boolean, index: true },
    errorMessage:      { type: String, default: null },
    durationMs:        { type: Number },
    transactionNumber: { type: String, index: true },
    ptrid:             { type: String, index: true },
    storeId:           { type: String },
    merchantId:        { type: String },
    tenantId:          { type: String, index: true },
  },
  { timestamps: true }
);

pinelabsApiLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("PinelabsApiLog", pinelabsApiLogSchema);
