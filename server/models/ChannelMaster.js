const mongoose = require("mongoose");

// Channel Master (2026-11-22) — tenant-managed list of EXTRA order channels on top of the 5
// built-in ones (dine-in/bar/take-away/delivery/room-service, still hardcoded in Order.orderType's
// validation and in RestaurantTablesPOSModule.jsx's per-type behavior branches — left untouched,
// agent.md §2 blast-radius call: rewriting 100+ literal comparisons there for a hypothetical future
// channel is not worth the regression risk). A channel created here gets its own POS page at
// /channel/:key (Channel.jsx, same lockOrderType+forcePosMode recipe as TakeAway.jsx) — no table
// assignment, just a label, same as Take Away/Delivery.
const channelTypeSchema = new mongoose.Schema(
  { name: { type: String, required: true, trim: true, maxlength: 60 }, active: { type: Boolean, default: true } },
  { _id: true }
);

const channelMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    // Slug used as the Order.orderType value and the /channel/:key route param — derived from name
    // at create time, stable afterwards even if name is edited.
    key: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
    active: { type: Boolean, default: true },
    // "Has individual tables?" (2026-11-22) — false (default): works like Dine In/Bar, the floor
    // pill filters to only the tables assigned to this channel's zoneKey. true: works like Event —
    // no table restriction, selectable on any table, since the channel isn't about a physical
    // section of the restaurant (an overlay-style channel).
    anyTable: { type: Boolean, default: false },
    // Generic per-channel Types (2026-11-22) — NOT special to Event. Any channel can define its own
    // list (e.g. "Event" -> Birthday/Wedding, or a custom channel "A" -> "B"/"C"), surfaced as an
    // optional type picker on the order screen whenever this channel's types list is non-empty.
    types: { type: [channelTypeSchema], default: [] },
  },
  { timestamps: true }
);

channelMasterSchema.index({ active: 1, name: 1 });
channelMasterSchema.index({ key: 1 }, { unique: true });

const _ChannelMaster = mongoose.model("ChannelMasters", channelMasterSchema);
module.exports = require("../utils/autoModel")("ChannelMasters", _ChannelMaster);
