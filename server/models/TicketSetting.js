const mongoose = require("mongoose");

// One document per restaurant: which menu categories are drinks, i.e. go to the BOT.
const ticketSettingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "tickets" },
    beverageCategories: { type: [String], default: () => ["bar", "beverage", "beverages", "drinks"] },
  },
  { timestamps: true }
);

const _TicketSetting = mongoose.model("TicketSettings", ticketSettingSchema);
module.exports = require("../utils/autoModel")("TicketSettings", _TicketSetting);
