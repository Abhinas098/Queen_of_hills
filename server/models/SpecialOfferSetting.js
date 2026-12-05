const mongoose = require("mongoose");
const { DEFAULT_MESSAGES } = require("../utils/greetingRules");

// The common birthday and anniversary offers of a property. One document.
const ruleSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    type: { type: String, enum: ["percent", "flat"], default: "percent" },
    value: { type: Number, default: 0, min: 0 },
    // "same-day": only on the day. "range": also daysBefore before and daysAfter after it.
    window: { type: String, enum: ["same-day", "range"], default: "same-day" },
    daysBefore: { type: Number, default: 0, min: 0 },
    daysAfter: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

// WhatsApp greetings. Off until the property turns them on.
const whatsappSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    // HH:MM, India time.
    time: { type: String, default: "10:00" },
    // 0 sends on the day itself.
    daysBefore: { type: Number, default: 0, min: 0 },
    birthdayMessage: { type: String, trim: true, default: DEFAULT_MESSAGES.birthday },
    anniversaryMessage: { type: String, trim: true, default: DEFAULT_MESSAGES.anniversary },
  },
  { _id: false }
);

const specialOfferSettingSchema = new mongoose.Schema(
  {
    birthday: { type: ruleSchema, default: () => ({}) },
    anniversary: { type: ruleSchema, default: () => ({}) },
    whatsapp: { type: whatsappSchema, default: () => ({}) },
  },
  { timestamps: true }
);

const _SpecialOfferSetting = mongoose.model("SpecialOfferSettings", specialOfferSettingSchema);
module.exports = require("../utils/autoModel")("SpecialOfferSettings", _SpecialOfferSetting);
