const mongoose = require("mongoose");

// Restaurant Inventory REAL ledger (2026-08-29) — the backend behind the Store/Allotment/
// Consumption tabs once restaurantInventoryLedgerEnabled is on for a tenant (server/admin/
// tenantModel.js). Deliberately event-sourced (one immutable row per movement, `active:false` to
// void one) rather than a mutable running-balance field on some "current stock" document — the
// Hotel Inventory feature (brain.md §21.1) hit exactly that failure mode (a mutable currentStock
// field silently drifted from reality because two different code paths updated it inconsistently)
// and was redesigned into a dated ledger to fix it. Every balance is *computed* from these rows
// plus ReceiptNote purchases (see restaurantInventoryLedgerController.js), never stored.
//
// "Purchased" quantity is NOT a row in this collection — it's read directly from
// ReceiptNote.items[] wherever `location` is set (added same day). No separate Purchase entry
// screen, so there is exactly one place a purchase gets recorded (Receipt Note), not two.
const restaurantStockMovementSchema = new mongoose.Schema(
  {
    // "return" = sent back to supplier (e.g. defective/wrong item); "spoilage" = written off as
    // waste (expired/damaged) — both leave Store stock the same way (deduct from fromLocation,
    // never arrive anywhere), added 2026-09-03 so the Reports ledger's Closing Stock can account
    // for stock that physically left without being allotted to a kitchen section.
    type: { type: String, enum: ["transfer", "allotment", "inventory-transfer", "consumption", "return", "spoilage"], required: true },
    itemName: { type: String, required: true, trim: true },
    unit: { type: String, trim: true, default: "" },
    quantity: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true, default: "" }, // return/spoilage only — e.g. "Expired", "Damaged in transit", "Returned to supplier"
    // Allotment + Return/Spoilage (2026-09-03) — the per-unit rate the item left Store at,
    // auto-filled from the item's latest Store purchase rate but editable by the user. gstRate
    // lets those tabs (and the Spoilage Report) show both a Rate With GST and Rate Without GST
    // column without re-deriving it from ReceiptNote history every read.
    rate: { type: Number, default: 0, min: 0 },
    gstRate: { type: Number, default: 0, min: 0 },
    date: { type: Date, required: true, default: Date.now },
    // transfer: fromLocation/toLocation are both Store locations.
    // allotment: fromLocation = Store location stock leaves; toLocation = kitchen section it enters.
    // consumption: fromLocation = kitchen section stock is used from; toLocation unused.
    // return/spoilage: fromLocation = Store location stock leaves; toLocation unused (nowhere to arrive).
    fromLocation: { type: String, trim: true, default: "" },
    toLocation: { type: String, trim: true, default: "" },
    mealPeriod: { type: String, trim: true, default: "" }, // consumption only
    chef: { type: String, trim: true, default: "" }, // consumption only
    // Auto-consumption from Menu Item Portion Control recipes (added 2026-09-02, brain.md §142) —
    // set only on system-generated consumption rows created when a KOT is sent for a recipe-enabled
    // menu item (server/utils/autoPortionConsumption.js). sourceOrder/sourceItemId let a later
    // Single Item Cancel / order cancel void exactly the rows that order/item produced; auto:false
    // (default) is every manually-entered Consumption tab row, unchanged.
    sourceOrder: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: null },
    sourceItemId: { type: String, trim: true, default: "" },
    auto: { type: Boolean, default: false },
    // "inventory-transfer" only: the InventoryTransferRequests row that made this movement, so a
    // cancelled request voids exactly its own rows. fromLocation = Store location, toLocation = "bar"/"kitchen"/"puff".
    transferRequest: { type: mongoose.Schema.Types.ObjectId, ref: "InventoryTransferRequests", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    active: { type: Boolean, default: true }, // soft-delete/void a mis-entered movement
  },
  { timestamps: true }
);

restaurantStockMovementSchema.index({ type: 1, itemName: 1, active: 1, date: -1 });
restaurantStockMovementSchema.index({ fromLocation: 1, active: 1 });
restaurantStockMovementSchema.index({ toLocation: 1, active: 1 });
restaurantStockMovementSchema.index({ sourceOrder: 1, active: 1 });

const _RestaurantStockMovement = mongoose.model("RestaurantStockMovements", restaurantStockMovementSchema);
module.exports = require("../utils/autoModel")("RestaurantStockMovements", _RestaurantStockMovement);
