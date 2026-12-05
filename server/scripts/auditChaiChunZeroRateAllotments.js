// READ-ONLY audit (2026-09-05) — makes NO changes, only reports.
//   node server/scripts/auditChaiChunZeroRateAllotments.js
//
// Chai Chun's Allotment tab (client/src/views/restaurant/inventory/AllotmentTab.jsx) shows several
// rows at rate=0 / GST=0% (kitchen roll, mixberries, strawberries, tissue paper, straw 10mm, net
// cap) which drags the report's per-row totals to ₹0.00. The rate is auto-filled client-side
// (AllotmentTab.jsx:307-317) from the item's latest Store purchase rate, matched by
// itemName+fromLocation against `storeStock` (server-derived from ReceiptNote.items[] with a
// `location` set — restaurantInventoryLedgerController.js:57-88). If that lookup finds no match at
// entry time, rate silently defaults to 0 (AllotmentTab.jsx:331) instead of blocking the save.
//
// This script checks: for every rate=0 RestaurantStockMovement row (type in
// transfer/allotment/return/spoilage) at Chai Chun, does a ReceiptNote purchase for that same item
// (case-insensitive, any location, any date) actually exist with a non-zero rate? If yes, the 0 was
// a real matching failure, not "this item has never been priced" — flagged. If no matching purchase
// exists anywhere, 0 is the accurate reflection of "no purchase rate on record for this item" and is
// NOT flagged as a bug.
//
// Reports findings only. Nothing is written.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel: getAdminTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const CHAI_CHUN_TENANT_ID = "chai-chun-private-limited";

function normName(name) {
  return String(name || "").trim().toLowerCase();
}

async function main() {
  await connectAdminDB();
  const Tenant = getAdminTenantModel();
  const tenant = await Tenant.findOne({ tenantId: CHAI_CHUN_TENANT_ID }).select("tenantId name dbName");
  if (!tenant) {
    console.error(`[AuditChaiChunZeroRateAllotments] Tenant "${CHAI_CHUN_TENANT_ID}" not found.`);
    process.exit(1);
  }

  const conn = await getTenantDB(tenant);
  const RestaurantStockMovement = conn.model("RestaurantStockMovements");
  const ReceiptNote = conn.model("ReceiptNote");

  const zeroRateRows = await RestaurantStockMovement.find({
    active: true,
    type: { $in: ["transfer", "allotment", "return", "spoilage"] },
    rate: 0,
  })
    .select("type itemName unit quantity fromLocation toLocation date")
    .sort({ date: -1 })
    .lean();

  console.log(`[AuditChaiChunZeroRateAllotments] ${zeroRateRows.length} rate=0 movement row(s) found. Cross-checking ReceiptNote purchase history...\n`);

  const receiptNotes = await ReceiptNote.find({ active: true }).select("items invoiceDate createdAt partyName").lean();
  const purchasesByName = new Map(); // normName -> [{ rate, gstRate, unit, location, date, partyName }]
  for (const rn of receiptNotes) {
    const date = rn.invoiceDate || rn.createdAt;
    for (const item of rn.items || []) {
      const key = normName(item.itemName);
      if (!key) continue;
      if (!purchasesByName.has(key)) purchasesByName.set(key, []);
      purchasesByName.get(key).push({
        rate: Number(item.rate) || 0,
        gstRate: Number(item.gstRate) || 0,
        unit: item.unit,
        location: item.location,
        date,
        partyName: rn.partyName,
      });
    }
  }

  const flagged = [];
  const genuinelyUnpriced = new Set();

  for (const row of zeroRateRows) {
    const key = normName(row.itemName);
    const matches = (purchasesByName.get(key) || []).filter((p) => p.rate > 0);
    if (matches.length > 0) {
      matches.sort((a, b) => new Date(b.date) - new Date(a.date));
      flagged.push({ row, latestMatch: matches[0], matchCount: matches.length });
    } else {
      genuinelyUnpriced.add(row.itemName);
    }
  }

  if (flagged.length) {
    console.log(`=== FLAGGED — real non-zero purchase rate exists but row is stored at 0 (${flagged.length}) ===`);
    flagged.forEach(({ row, latestMatch, matchCount }) => {
      console.log(
        `  - [${row.type}] ${row.itemName} | ${row.quantity} ${row.unit} | ${row.fromLocation}${row.toLocation ? ' -> ' + row.toLocation : ''} | ${row.date?.toISOString?.().slice(0, 10)}` +
        `  =>  found ${matchCount} purchase(s), latest: rate=${latestMatch.rate} gst=${latestMatch.gstRate}% from "${latestMatch.partyName}" on ${new Date(latestMatch.date).toISOString().slice(0, 10)} (unit ${latestMatch.unit}, location "${latestMatch.location}")`
      );
    });
  } else {
    console.log("=== FLAGGED — none ===");
  }

  console.log(`\n=== NOT flagged — no purchase rate on record anywhere for this item (${genuinelyUnpriced.size} distinct item(s)) ===`);
  Array.from(genuinelyUnpriced).sort().forEach((n) => console.log(`  - ${n}`));

  await mongoose.disconnect();
  console.log(`\n[AuditChaiChunZeroRateAllotments] TOTAL rows: ${zeroRateRows.length}, flagged: ${flagged.length}, unpriced: ${zeroRateRows.length - flagged.length}. Nothing was changed (read-only).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[AuditChaiChunZeroRateAllotments] Fatal error:", err);
  process.exit(1);
});
