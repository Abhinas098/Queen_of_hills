const mongoose = require("mongoose");

// Bill Section (2026-11-28) — a named group of menu categories (e.g. "Drinks" = bar, bar-beer)
// used only by the Section-wise Bill print (Tenant.sectionBillEnabled). Each section prints its
// own items, gross, discount, tax and total. A category belongs to at most one section; any
// category not listed in a section prints under "Others". Nothing else reads this model, and a
// bill stores no reference to it, so editing a section changes how bills print from then on.
const billSectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // Print order on the bill, lowest first.
    sortOrder: { type: Number, default: 0 },
    // MenuItem.category values (lowercase slugs).
    categories: { type: [String], default: [] },
  },
  { timestamps: true }
);

billSectionSchema.index({ sortOrder: 1, name: 1 });

const _BillSection = mongoose.model("BillSections", billSectionSchema);
module.exports = require("../utils/autoModel")("BillSections", _BillSection);
