const mongoose = require("mongoose");

const menuItemImageSchema = new mongoose.Schema(
  {
    assetId: { type: mongoose.Schema.Types.ObjectId, ref: "ImageAsset", required: true },
    altText: { type: String, trim: true, default: "" },
    sortOrder: { type: Number, default: 0 },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false }
);

// One ingredient line within a Menu Item's "Portion Control" recipe (see PortionControlSection in
// client/src/views/restaurant/Menu.jsx). `purchaseRate` is user-editable but auto-suggested from
// the average historical Receipt Note rate for a matching item name (GET
// /api/v1/receipt-notes/ingredient-rates) — it is NOT re-derived here, so it can drift from the
// live average over time; that's intentional; a recipe should not silently reprice itself.
// Gross Qty Required / Ingredient Cost / Total Recipe Cost / Food Cost % / Gross Profit % are all
// pure derived values computed on the client from these inputs + the item's own `price` — not
// persisted, so they can never go stale relative to the inputs they're computed from.
const portionControlIngredientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    unit: { type: String, trim: true, default: "" }, // e.g. GM, ML, KG, L, PCS
    netQty: { type: Number, min: 0, default: 0 }, // per portion
    wastagePercent: { type: Number, min: 0, max: 100, default: 0 },
    purchaseRate: { type: Number, min: 0, default: 0 }, // per unit
  },
  { _id: false }
);

// enabled=false is the inert default — an item with Portion Control off carries no recipe data
// anywhere in the UI (agent.md §8: absent, not zeroed).
const portionControlSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    recipeCode: { type: String, trim: true, default: "" },
    servingSizeGm: { type: Number, min: 0, default: 0 },
    yieldPercent: { type: Number, min: 0, max: 100, default: 100 },
    applicableFor: { type: [String], default: [] }, // order types this recipe applies to, e.g. "dine-in"/"take-away"
    ingredients: { type: [portionControlIngredientSchema], default: [] },
  },
  { _id: false }
);

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    shortName: { type: String, trim: true, default: '' },
    // Tenant-gated (Tenant.itemCodeEnabled) short lookup code (e.g. "101") staff can type into
    // the KOT/order search box instead of the item name. Blank = feature untouched for this item.
    itemCode: { type: String, trim: true, uppercase: true, default: '' },
    // Liquor Item (2026-11-23, Bar Module) — tenant-gated (Tenant.barModuleEnabled) toggle on the
    // actual sellable item, not Stock Item Master — Bar Stock Report/Excise Report need to know
    // what was SOLD (from real POS sales), not a raw-material purchase ledger. Default false:
    // every existing item on every tenant stays untagged/invisible to those reports until
    // explicitly marked, same opt-in pattern as itemCode above.
    isLiquor: { type: Boolean, default: false },
    // Menu items offered as add-ons of this one on the customer ordering site. Each is ordered as its
    // own line, so its price, tax, stock and ticket routing are its own.
    addOnItems: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "MenuItems" }], default: undefined },
    // Free choices a customer makes when ordering from the table ("Spice level": mild or hot).
    // None set: the usual ones for food or drinks are offered (utils/qrModifiers.js).
    qrModifiers: {
      type: [new mongoose.Schema({ name: String, options: [String], multi: Boolean, required: Boolean }, { _id: false })],
      default: undefined,
    },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    category: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
    categoryLabel: { type: String, required: true, trim: true, maxlength: 80 },
    subCategory: { type: String, required: true, trim: true, maxlength: 80 },
    dietaryType: { type: String, enum: ["veg", "non-veg"], default: "veg" },
    price: { type: Number, required: true, min: 0 },
    prepTimeMinutes: { type: Number, min: 0, default: 0 },
    prepTimeLabel: { type: String, trim: true, default: "" },
    images: { type: [menuItemImageSchema], default: [] },
    status: { type: String, enum: ["available", "out-of-stock"], default: "available" },
    isActive: { type: Boolean, default: true },
    // Set on delete; the item is listed in Trash for 30 days from this time.
    deletedAt: { type: Date, default: null },
    description: { type: String, trim: true, default: "" },
    hsn:  { type: String, trim: true, default: "" },
    // Optional — see server/models/StockGroup.js. null/unassigned (the default for every
    // existing item) keeps that item on the legacy flat isBar?VAT:GST rate untouched (agent.md
    // §8 — a feature that doesn't apply yet must be absent, not a zeroed/guessed ref).
    stockGroup: { type: mongoose.Schema.Types.ObjectId, ref: "StockGroups", default: null },
    unit:             { type: String, trim: true, default: "Nos" },
    uom:              { type: String, trim: true, default: "" },
    allowDecimalQty:  { type: Boolean, default: false },
    uomConversions:   [{
      _id: false,
      label:  { type: String, trim: true },
      factor: { type: Number, min: 0 }
    }],
    sortOrder: { type: Number, default: 0 },
    // Kitchen station this item belongs to (see server/models/PrintStation.js) — used for
    // grouping (e.g. autoPortionConsumption's station names). null = not assigned. Since
    // 2026-12-01 it no longer picks a printer: KOTs print through the browser print dialog.
    kotStation: { type: mongoose.Schema.Types.ObjectId, ref: "PrintStations", default: null },
    // Alternate named prices for this item (e.g. "Student" @ ₹70) alongside its normal `price`
    // above — see server/models/RateCategory.js. Empty by default: an item with no rateOptions
    // behaves exactly as before (single price, no picker shown at order time). The category
    // name lives on the shared RateCategories master so it's typed once, not per item.
    rateOptions: [{
      _id: false,
      category: { type: mongoose.Schema.Types.ObjectId, ref: "RateCategories", required: true },
      price:    { type: Number, required: true, min: 0 },
      // Stock deduction link (2026-11-23, Bar Module) — optional. When set, selling this rate
      // tier (e.g. "330 ML" of Budweiser) auto-deducts `consumeQty` of `stockItem` from the
      // Restaurant Inventory ledger (autoPortionConsumption.js), same engine as a food item's
      // whole-item portionControl recipe above, just scoped to ONE tier instead of the whole item
      // — covers both a poured spirit (one bottle, 30 ML/60 ML pegs consuming different amounts of
      // the SAME stock item) and a packaged drink (330 ML/650 ML Budweiser, each its OWN stock
      // item consumed 1-for-1). null/0 = not linked, no auto-deduction for this tier.
      stockItem:  { type: mongoose.Schema.Types.ObjectId, ref: "StockItemMasters", default: null },
      consumeQty: { type: Number, default: 0, min: 0 },
    }],
    portionControl: { type: portionControlSchema, default: () => ({}) },
    // Combo (Tenant.comboEnabled) — both absent on a normal item. `price` above is the combo price;
    // rateLabel picks one rate option (size) of a part.
    isCombo: { type: Boolean, default: undefined },
    comboItems: {
      type: [
        {
          _id: false,
          menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", required: true },
          rateLabel: { type: String, trim: true },
          quantity: { type: Number, required: true, min: 1 },
        },
      ],
      default: undefined,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users" },
  },
  { timestamps: true }
);

menuItemSchema.pre("validate", function normalizeMenuImages() {
  if (!Array.isArray(this.images)) {
    this.images = [];
    return;
  }

  this.images = this.images
    .filter((image) => image && image.assetId)
    .map((image, index) => ({
      assetId: image.assetId,
      altText: String(image.altText || "").trim(),
      sortOrder: Number.isFinite(Number(image.sortOrder)) ? Number(image.sortOrder) : index,
      isPrimary: Boolean(image.isPrimary),
    }))
    .sort((left, right) => left.sortOrder - right.sortOrder);

  if (this.images.length && !this.images.some((image) => image.isPrimary)) {
    this.images[0].isPrimary = true;
  }

  if (this.images.filter((image) => image.isPrimary).length > 1) {
    let seenPrimary = false;
    this.images = this.images.map((image) => {
      if (!image.isPrimary) return image;
      if (!seenPrimary) {
        seenPrimary = true;
        return image;
      }
      return { ...image, isPrimary: false };
    });
  }

});

menuItemSchema.index({ status: 1, category: 1, subCategory: 1, sortOrder: 1, createdAt: -1 });
menuItemSchema.index({ name: "text", categoryLabel: "text", subCategory: "text" });
// Partial unique index — only enforces uniqueness for non-blank codes. A plain `unique: true`
// (or `sparse: true`) would still collide on every item left at the schema default `""`, since
// sparse only skips documents missing the key entirely, not ones holding an empty string.
menuItemSchema.index(
  { itemCode: 1 },
  { unique: true, partialFilterExpression: { itemCode: { $type: "string", $gt: "" } } }
);

const _MenuItem = mongoose.model("MenuItems", menuItemSchema);
module.exports = require("../utils/autoModel")("MenuItems", _MenuItem);
