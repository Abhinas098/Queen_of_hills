const mongoose = require("mongoose");

// Bar Inventory purchase entry, bought by the bottle. Name and size are copied onto each line so an
// old note still reads correctly after the item changes.
const barReceiptLineSchema = new mongoose.Schema(
  {
    barItem: { type: mongoose.Schema.Types.ObjectId, ref: "BarItems", required: true },
    itemName: { type: String, required: true, trim: true },
    bottleSizeMl: { type: Number, required: true, min: 1 },
    bottles: { type: Number, required: true, min: 1 },
    rate: { type: Number, required: true, min: 0 }, // per bottle, before tax
    discount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0, max: 100 }, // typed from the supplier's invoice
    amount: { type: Number, required: true, min: 0 }, // bottles * rate - discount
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const barReceiptNoteSchema = new mongoose.Schema(
  {
    voucherNumber: { type: String, required: true, unique: true },
    supplierName: { type: String, required: true, trim: true, maxlength: 150 },
    supplierInvoiceNumber: { type: String, trim: true, default: "" },
    invoiceDate: { type: Date, required: true },
    gstNumber: { type: String, trim: true, default: "" },
    items: {
      type: [barReceiptLineSchema],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: "At least one item is required" },
    },
    subTotal: { type: Number, default: 0 },
    totalDiscount: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    createdBy: { type: String, trim: true, default: "" },
    cancelledBy: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

barReceiptNoteSchema.index({ status: 1, invoiceDate: -1 });

const _BarReceiptNote = mongoose.model("BarReceiptNotes", barReceiptNoteSchema);
module.exports = require("../utils/autoModel")("BarReceiptNotes", _BarReceiptNote);
