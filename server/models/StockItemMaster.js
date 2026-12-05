const mongoose = require("mongoose");

// Stock Item Master (Portion Control Master data, 2026-08-29) — a managed list of raw-material
// items (e.g. "Chicken Breast", "Butter"), so Menu Item Portion Control's ingredient rows and
// Receipt Note purchases can eventually reference a real master instead of free text. Deliberately
// simple, same {name, category, unit, active} shape as the recipe in brain.md §22.
const stockItemMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    category: { type: String, trim: true, default: "" }, // e.g. Meat, Vegetable, Spice, Dairy
    unit: { type: String, trim: true, default: "" }, // e.g. GM, KG, ML, L, PCS
    // Reorder threshold for the Restaurant Inventory REAL ledger's Store status chip (2026-08-29)
    // — 0 (default) means "no threshold set", displayed as no status rather than a fabricated one
    // (agent.md §8: absent, not zeroed/guessed). Same unit as `unit` above.
    reorderLevel: { type: Number, default: 0, min: 0 },
    // Liquor Item (2026-11-23, Bar Module) — marks a bottle/can as alcoholic stock, so Bar Stock
    // Report/Excise Report can filter to ONLY liquor (not every raw material ever purchased).
    // Default false, same opt-in pattern as every other boolean flag (agent.md §8).
    isLiquor: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

stockItemMasterSchema.index({ active: 1, name: 1 });
stockItemMasterSchema.index({ name: "text", category: "text" });

const _StockItemMaster = mongoose.model("StockItemMasters", stockItemMasterSchema);
module.exports = require("../utils/autoModel")("StockItemMasters", _StockItemMaster);
