const mongoose = require("mongoose");

// What one sale of a menu item takes from the bar stock. A link is never edited: a change closes it
// (effectiveTo) and adds a new one, so earlier sales keep the quantity they were sold with.
const barMenuLinkSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", required: true },
    menuItemName: { type: String, required: true, trim: true },
    // The rate option's name as saved on order lines, e.g. "30 ML". "" = a sale without a rate.
    rateLabel: { type: String, trim: true, default: "" },
    barItem: { type: mongoose.Schema.Types.ObjectId, ref: "BarItems", required: true },
    use: { type: String, enum: ["ml", "bottle"], required: true },
    qty: { type: Number, required: true, min: 0 }, // ML, or sealed bottles
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
  },
  { timestamps: true }
);

barMenuLinkSchema.index({ effectiveTo: 1, menuItem: 1 });

const _BarMenuLink = mongoose.model("BarMenuLinks", barMenuLinkSchema);
module.exports = require("../utils/autoModel")("BarMenuLinks", _BarMenuLink);
