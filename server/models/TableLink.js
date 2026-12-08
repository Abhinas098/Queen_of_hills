const mongoose = require("mongoose");

// A printed QR code or a programmed NFC tag that opens the customer ordering page for one table.
// Only the random token is in the link, so a table cannot be guessed and a link can be switched off.
const tableLinkSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["qr", "nfc"], required: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", required: true },
    token: { type: String, required: true, unique: true },
    label: { type: String, trim: true, default: "", maxlength: 60 },
    // NFC only: the tag's own serial number, when the phone that wrote it could read it.
    tagSerial: { type: String, trim: true, default: "", maxlength: 60 },
    writtenAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: String, trim: true, default: "" },
    createdBy: { type: String, trim: true, default: "" },
    lastOpenedAt: { type: Date, default: null },
    openCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// A table has one working QR code at a time. It may have any number of NFC tags.
tableLinkSchema.index({ table: 1, kind: 1 }, { unique: true, partialFilterExpression: { kind: "qr", active: true } });

const _TableLink = mongoose.model("TableLinks", tableLinkSchema);
module.exports = require("../utils/autoModel")("TableLinks", _TableLink);
