// One-time bulk import (2026-09-02) — Chai Chun's real September 2026 opening stock, from a
// spreadsheet the user provided (D:\data\OPENING SEP26.xlsx, extracted into
// server/scripts/data/chaiChunOpeningStockSep2026.json — see that extraction step's own
// commentary for the two data-quality fixes applied and confirmed with the user before this ran:
// 19 items whose unit was "gms" with a small decimal, relabelled KG — those are certainly kg, not
// literal grams; one "blt" unit typo normalized to "btl"). Kept permanently as historical record
// (agent.md §13's "one-time migration/audit script" category — same convention as
// backfillBusinessDate.js), not deleted after running.
//
//   node server/scripts/importChaiChunOpeningStockSep2026.js
//
// What this does, in order:
//   1. Creates the "Main Store" Location Master entry (if it doesn't already exist) — confirmed
//      with the user to use a single location for now, not one per file category.
//   2. Creates one Stock Item Master entry per unique item name (223 total) — name/category/unit,
//      no reorderLevel set (agent.md §8: absent, not a fabricated threshold).
//   3. Creates exactly ONE Receipt Note dated 2026-09-01, partyName "Opening Balance",
//      supplierInvoiceNumber "OPENING-STOCK-SEP-2026" (the idempotency marker below), one line
//      item per stock item at the file's quantity/unit, rate/amount/GST all zero (no purchase cost
//      is known for an opening balance — the schema allows 0, agent.md §8: don't fabricate a cost).
//      This is what makes the Store balance show these quantities — Store balance is computed as
//      "purchased into location" (restaurantInventoryLedgerController.js's computeStoreBalances),
//      and a Receipt Note item with a `location` set IS a purchase event by that formula (§138.3 —
//      there is deliberately no separate "opening balance" ledger concept; this reuses the existing
//      "Receipt Note IS the purchase ledger" design rather than inventing a new one).
//
// Idempotent by refusal, not by silent re-apply: if a Receipt Note with
// supplierInvoiceNumber "OPENING-STOCK-SEP-2026" already exists, this exits without changing
// anything — re-running must never double the opening stock.
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const CHAI_CHUN_TENANT_ID = "chai-chun-private-limited";
const LOCATION_NAME = "Main Store";
const OPENING_INVOICE_MARKER = "OPENING-STOCK-SEP-2026";
const OPENING_INVOICE_DATE = new Date("2026-09-01T00:00:00.000Z");
const OPENING_PARTY_NAME = "Opening Balance";

// Same FY-sequence voucher numbering as receiptNoteController.js's getNextVoucherNumber — reused
// verbatim (not re-derived differently) so this opening entry's voucher number is a real, correctly
// -sequenced one indistinguishable from any other Receipt Note this tenant will ever create.
async function getNextVoucherNumber(BillSequence) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = fyStart + 1;
  const fyLabel = `${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`;
  const docId = `rcpt_${String(fyStart).slice(-2)}`;

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${String(doc.seq).padStart(3, "0")}-${fyLabel}`;
}

async function main() {
  const dataPath = path.join(__dirname, "data", "chaiChunOpeningStockSep2026.json");
  const { items } = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  console.log(`[ImportChaiChunOpeningStock] Loaded ${items.length} items from ${dataPath}`);

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: CHAI_CHUN_TENANT_ID }).lean();
  if (!tenant) {
    console.error(`[ImportChaiChunOpeningStock] Tenant "${CHAI_CHUN_TENANT_ID}" not found — aborting, nothing changed.`);
    await mongoose.disconnect();
    process.exit(1);
  }
  if (!tenant.restaurantInventoryLedgerEnabled) {
    console.error(`[ImportChaiChunOpeningStock] "${CHAI_CHUN_TENANT_ID}" does not have restaurantInventoryLedgerEnabled — run enableRestaurantInventoryLedgerForChaiChun.js first. Aborting, nothing changed.`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const db = await getTenantDB(tenant);
  const LocationMaster = db.model("LocationMasters");
  const StockItemMaster = db.model("StockItemMasters");
  const ReceiptNote = db.model("ReceiptNote");
  const BillSequence = db.model("BillSequence");

  const existing = await ReceiptNote.findOne({ supplierInvoiceNumber: OPENING_INVOICE_MARKER }).lean();
  if (existing) {
    console.log(`[ImportChaiChunOpeningStock] Already imported — Receipt Note "${existing.voucherNumber}" already carries marker "${OPENING_INVOICE_MARKER}". Aborting, nothing changed. Delete/deactivate that Receipt Note first if you genuinely need to re-import.`);
    await mongoose.disconnect();
    process.exit(0);
  }

  // 1. Location
  let location = await LocationMaster.findOne({ name: LOCATION_NAME });
  if (!location) {
    location = await LocationMaster.create({ name: LOCATION_NAME, active: true });
    console.log(`[ImportChaiChunOpeningStock] Created Location Master "${LOCATION_NAME}".`);
  } else {
    console.log(`[ImportChaiChunOpeningStock] Location Master "${LOCATION_NAME}" already exists — reusing.`);
  }

  // 2. Stock Item Master — one per unique item, upserted so a partial prior run never duplicates.
  let stockItemsCreated = 0;
  for (const item of items) {
    const res = await StockItemMaster.findOneAndUpdate(
      { name: item.name },
      { $setOnInsert: { name: item.name, category: item.category, unit: item.unit, active: true } },
      { upsert: true, new: true, rawResult: true }
    );
    if (!res.lastErrorObject?.updatedExisting) stockItemsCreated += 1;
  }
  console.log(`[ImportChaiChunOpeningStock] Stock Item Master: ${stockItemsCreated} created, ${items.length - stockItemsCreated} already existed.`);

  // 3. The one opening-balance Receipt Note
  const receiptItems = items.map((item) => ({
    itemName: item.name,
    category: item.category,
    location: LOCATION_NAME,
    unit: item.unit,
    quantity: item.qty,
    rate: 0,
    discount: 0,
    gstRate: 0,
    amount: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    totalAmount: 0,
  }));

  const voucherNumber = await getNextVoucherNumber(BillSequence);

  const receiptNote = await ReceiptNote.create({
    voucherNumber,
    supplierInvoiceNumber: OPENING_INVOICE_MARKER,
    invoiceDate: OPENING_INVOICE_DATE,
    partyName: OPENING_PARTY_NAME,
    interstate: false,
    items: receiptItems,
    subTotal: 0,
    totalDiscount: 0,
    totalCgst: 0,
    totalSgst: 0,
    totalIgst: 0,
    grandTotal: 0,
    createdBy: "Opening Stock Import (server/scripts/importChaiChunOpeningStockSep2026.js)",
    active: true,
  });

  console.log(`[ImportChaiChunOpeningStock] Created Receipt Note "${receiptNote.voucherNumber}" (${receiptItems.length} line items, location "${LOCATION_NAME}", dated ${OPENING_INVOICE_DATE.toISOString().slice(0, 10)}).`);
  console.log("[ImportChaiChunOpeningStock] Done. Check Inventory -> Store report for Chai Chun to verify quantities.");

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("[ImportChaiChunOpeningStock] Fatal error:", err);
  process.exit(1);
});
