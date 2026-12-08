const mongoose = require("mongoose");

// A game customers play together from the ordering page, at one table or across tables of the same
// restaurant. Temporary: a room nobody touches is removed.
const playerSchema = new mongoose.Schema(
  {
    // Empty for a computer player.
    deviceKey: { type: String, default: "" },
    name: { type: String, required: true, trim: true, maxlength: 20 },
    tableName: { type: String, trim: true, default: "" },
    bot: { type: Boolean, default: false },
    seenAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    game: { type: String, enum: ["ludo", "tictactoe", "dots"], required: true },
    status: { type: String, enum: ["waiting", "playing"], default: "waiting" },
    players: { type: [playerSchema], default: [] },
    // The rules' own state (utils/dineGameRules.js). Finished when state.winners is set.
    state: { type: mongoose.Schema.Types.Mixed, default: null },
    // Raised on every change; a change is saved only on the version it was made from.
    version: { type: Number, default: 1 },
    movedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

roomSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 3 * 3600 });
roomSchema.index({ status: 1, createdAt: -1 });
roomSchema.index({ "players.deviceKey": 1 });

const _QrGameRoom = mongoose.model("QrGameRooms", roomSchema);
module.exports = require("../utils/autoModel")("QrGameRooms", _QrGameRoom);
