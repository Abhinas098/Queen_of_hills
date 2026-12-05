const mongoose = require("mongoose");

const accessControlSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    allowedRoles: [{ type: String, trim: true }],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
  },
  { timestamps: true }
);

const _AccessControl = mongoose.model("AccessControl", accessControlSchema);
module.exports = require("../utils/autoModel")("AccessControl", _AccessControl);
