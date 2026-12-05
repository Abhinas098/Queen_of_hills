const mongoose = require("mongoose");

// GST e-invoice (IRN) ledger (2026-08-23, agent.md) — one cross-module record per generated
// e-invoice, covering Restaurant/Hotel/Banquet bills alike. Deliberately its own collection rather
// than an embedded subdocument on PosTransaction/HotelTransaction/BanquetReservation: the client
// wants one unified "E-Invoice Register" across all three modules, and NIC's IRN needs to be
// uniquely indexable tenant-wide regardless of which module produced it. See project brain.md and
// .claude/session-notes for the full design.
//
// `module`/`sourceId` point back at the originating bill; `billNo` is denormalized purely for
// display in the register without a join. The bill document itself also carries a lightweight
// `einvoiceStatus`/`irn` pair (written here at generate/cancel time) so list views can show a
// status badge per row without querying this collection at all.
const einvoiceRecordSchema = new mongoose.Schema(
  {
    // "hotelOtherServices" (2026-08-23) — kept distinct from "hotel" (accommodation) so a future
    // unified E-Invoice Register can tell the two Hotel bill types apart without a join.
    module: { type: String, enum: ["restaurant", "hotel", "hotelOtherServices", "banquet"], required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    billNo: { type: String, trim: true, default: "" },
    status: { type: String, enum: ["generated", "cancelled", "failed"], required: true },
    environment: { type: String, enum: ["sandbox", "production"], required: true },
    // No default (2026-08-23 fix) — a "failed" record must leave this genuinely ABSENT, not an
    // empty string. `default: ""` used to defeat the unique index's `sparse` option below (sparse
    // only skips a truly-missing field, not a present-but-empty one), so after the FIRST ever
    // failed attempt on a tenant, every subsequent failed attempt (any bill, any module) threw a
    // duplicate-key error on irn:"" instead of recording its own real error — confirmed live.
    irn: { type: String, trim: true },
    ackNo: { type: String, trim: true, default: "" },
    ackDate: { type: String, trim: true, default: "" },
    signedInvoice: { type: String, default: "" },
    signedQrCode: { type: String, default: "" },
    // Populated only when status is "failed" — the GSP/NIC error message, kept for a staff-facing
    // retry/support view rather than the bill silently looking un-attempted.
    errorMessage: { type: String, trim: true, default: "" },
    cancelReason: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// IRN is globally unique once issued. Partial (not just sparse) — sparse alone only excludes a
// truly-absent field, and an empty string is a present value it would still enforce uniqueness
// on; the partial filter excludes any falsy/blank value explicitly, which is the real intent.
einvoiceRecordSchema.index({ irn: 1 }, { unique: true, partialFilterExpression: { irn: { $type: "string", $gt: "" } } });
einvoiceRecordSchema.index({ module: 1, sourceId: 1 });
einvoiceRecordSchema.index({ status: 1, generatedAt: -1 });

const _EinvoiceRecord = mongoose.model("EinvoiceRecords", einvoiceRecordSchema);
module.exports = require("../utils/autoModel")("EinvoiceRecords", _EinvoiceRecord);
