const mongoose = require("mongoose");

// A counter is one device running the Softynex Print Agent (INTEGRATION.md), with its printers.
// The agent knows only its printers; what each one prints (assignments) is ours.
const printCounterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // SHA-256 of the agent's token. Empty until the agent connects, and again after removal.
    tokenHash: { type: String, default: "" },
    pairedAt: { type: Date, default: null },
    platform: { type: String, default: "", maxlength: 20 },
    device: { type: String, default: "", maxlength: 80 },
    agentVersion: { type: String, default: "", maxlength: 20 },
    // Stored as the agent sends them; printerId is made by the agent and never changes.
    printers: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // receipt: printerId, or "" = browser print.
    // kot: printerId, "off" = do not print, "" = browser print. Used for items whose station has no printer.
    // stations: { <PrintStation id>: printerId | "off" }. A station left out follows `kot`.
    assignments: {
      receipt: { type: String, default: "" },
      kot: { type: String, default: "" },
      // bot: the bar's ticket (Tenant.botEnabled). Same values as kot; "" follows kot.
      bot: { type: String, default: "" },
      stations: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    },
    // Raised on every settings change, so the agent is told to refresh them.
    rev: { type: Number, default: 1 },
    lastSeenAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, minimize: false }
);

printCounterSchema.index({ active: 1, tokenHash: 1 });

const _PrintCounter = mongoose.model("PrintCounters", printCounterSchema);
module.exports = require("../utils/autoModel")("PrintCounters", _PrintCounter);
