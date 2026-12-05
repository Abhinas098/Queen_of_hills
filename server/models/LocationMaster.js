const mongoose = require("mongoose");

// Location Master (Portion Control Master data, 2026-08-29) — a managed list of store/kitchen
// locations (e.g. "Main Store", "Main Kitchen", "Cold Kitchen"). Same flat list the Inventory
// Store/Allotment tabs currently seed from a static DUMMY_LOCATIONS array (client/src/views/
// restaurant/inventory/inventoryDummyData.js) — this master is not yet wired to replace that
// dummy data (out of scope for this pass); it exists as its own managed list for now.
const locationMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

locationMasterSchema.index({ active: 1, name: 1 });

const _LocationMaster = mongoose.model("LocationMasters", locationMasterSchema);
module.exports = require("../utils/autoModel")("LocationMasters", _LocationMaster);
