const mongoose = require("mongoose");

// One line item within a Receipt Note (a supplier invoice can carry multiple items — see the
// "Add Multiple Item in one invoice" example in the source spreadsheet template).
const receiptNoteItemSchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true, trim: true },
    category: { type: String, trim: true, default: "" }, // e.g. Meat, Vegetable, Spice, Dairy — free text, same as itemName (no managed master, brain.md §23.1)
    subCategory: { type: String, trim: true }, // Bar purchase import only, e.g. Whisky, Beer
    location: { type: String, trim: true, default: "" }, // e.g. Main Store, Main Kitchen — which store/section received this item; free text, same convention as category
    unit: { type: String, trim: true, default: "" }, // e.g. KG, GM, ML, L, PCS — quantity's unit of measure; needed so a purchase can feed the Restaurant Inventory ledger (server/models/RestaurantStockMovement.js) with a well-defined quantity, not just a bare number
    quantity: { type: Number, required: true, min: 0 },
    rate: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    gstRate: { type: Number, default: 0 }, // 0/5/12/18/28 — GST slab applied to this line
    amount: { type: Number, required: true, min: 0 }, // (quantity * rate) - discount
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true }, // amount + cgst + sgst + igst
  },
  { _id: false }
);

// Receipt Note = a purchase/GRN entry recording one supplier invoice (header + line items).
// Purely a financial/purchase record — no linked stock-quantity ledger (deliberate, see
// project brain/brain.md "Restaurant Receipt Note / Purchase Entry" section).
const receiptNoteSchema = new mongoose.Schema(
  {
    voucherNumber: { type: String, required: true, unique: true }, // e.g. "001-26-27", auto-generated per FY
    supplierInvoiceNumber: { type: String, trim: true, default: "" },
    invoiceDate: { type: Date },
    partyName: { type: String, required: true, trim: true },
    gstNumber: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    stateCode: { type: String, trim: true, default: "" },
    pincode: { type: String, trim: true, default: "" },
    contactNumber: { type: String, trim: true, default: "" },
    interstate: { type: Boolean, default: false }, // true => IGST; false => CGST+SGST
    items: {
      type: [receiptNoteItemSchema],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: "At least one item is required",
      },
    },
    subTotal: { type: Number, default: 0 },
    totalDiscount: { type: Number, default: 0 },
    totalCgst: { type: Number, default: 0 },
    totalSgst: { type: Number, default: 0 },
    totalIgst: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    createdBy: { type: String, trim: true, default: "" },
    active: { type: Boolean, default: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    cancelledBy: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
    editLog: [
      {
        at:      { type: Date, default: Date.now },
        by:      { type: String, trim: true, default: "" },
        summary: { type: String, trim: true, default: "" },
        _id:     false,
      },
    ],
  },
  { timestamps: true }
);

receiptNoteSchema.index({ partyName: 1 });
receiptNoteSchema.index({ gstNumber: 1 });
receiptNoteSchema.index({ contactNumber: 1 });
receiptNoteSchema.index({ createdAt: -1 });

const _ReceiptNote = mongoose.model("ReceiptNote", receiptNoteSchema);
module.exports = require("../utils/autoModel")("ReceiptNote", _ReceiptNote);
