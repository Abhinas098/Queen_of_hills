const mongoose = require("mongoose");

const banquetFunctionRoomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    floor: { type: String, required: true, trim: true, maxlength: 60 },
    capacity: { type: Number, required: true, min: 1 },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

const _BanquetFunctionRoom = mongoose.model("BanquetFunctionRooms", banquetFunctionRoomSchema);
module.exports = require("../../utils/autoModel")("BanquetFunctionRooms", _BanquetFunctionRoom);
