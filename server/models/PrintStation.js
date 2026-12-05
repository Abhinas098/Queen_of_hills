const mongoose = require("mongoose");

const printStationSchema = new mongoose.Schema(
  {
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    // Legacy (2026-12-01): was the Windows printer name the local Print Agent sent this station's
    // KOTs to. The agent was removed and every print now goes through the browser/system print
    // dialog, so this is optional and unused by the web client. Kept so existing station
    // documents and older mobile builds (which still send it) keep validating.
    printerName: { type: String, default: "", trim: true, maxlength: 120 },
    active:      { type: Boolean, default: true },
    // Menu category slugs whose items belong here (see utils/stationCategories.js).
    categories:  { type: [String], default: [] },
  },
  { timestamps: true }
);

printStationSchema.index({ active: 1, name: 1 });

const _PrintStation = mongoose.model("PrintStations", printStationSchema);
module.exports = require("../utils/autoModel")("PrintStations", _PrintStation);
