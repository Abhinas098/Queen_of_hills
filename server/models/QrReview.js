const mongoose = require("mongoose");

// What a guest said about a visit, given on the table ordering page after their bill was made.
const qrReviewSchema = new mongoose.Schema(
  {
    sitting: { type: mongoose.Schema.Types.ObjectId, ref: "QrSittings", required: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", required: true },
    tableName: { type: String, default: "" },
    deviceKey: { type: String, required: true },
    name: { type: String, default: "" },
    billNo: { type: String, default: "" },
    stars: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

// One review for each phone of a visit; sending again changes it.
qrReviewSchema.index({ sitting: 1, deviceKey: 1 }, { unique: true });
qrReviewSchema.index({ createdAt: -1 });

const _QrReview = mongoose.model("QrReviews", qrReviewSchema);
module.exports = require("../utils/autoModel")("QrReviews", _QrReview);
