// One-time data correction (2026-10-12) — run once:
//   node server/scripts/fixSinclairsRoomPlanSalesOct2026.js
//
// Sinclairs Hotels (sinclairs-hotels-lld-slg) sent corrected "For The Year" Day End Report
// figures (builds on the original manual backfill — see
// .claude/session-notes/2026-09-09-sinclairs-aug3-dayend-manual-backfill.md):
//   Year Room Sales: 1,61,25,225.10 -> 1,61,31,825.10  (+6,600.00)
//   Year Plan Sale:  16,30,050.00   -> 16,31,250.00     (+1,200.00)
// Day and Month columns were confirmed correct (not touched) — the shortfall is attributed to
// the APR-JUL catch-up period (businessDate 2026-04-15, before the current month), so it's the
// only record adjusted here, same pattern as the 2026-09-11 Food Sale fix
// (fixSinclairsFoodSaleSep2026.js).
//
// Room Sales (A) is computed client-side as tx.roomCharges - tx.planCharges (DayEndReport.jsx
// aggregateHotelTx). To get +6,600 Room Sales and +1,200 Plan Sale simultaneously:
//   planCharges += 1,200
//   roomCharges += 7,800   (= 6,600 + 1,200, so roomCharges - planCharges nets +6,600)
//
// GST fields intentionally left untouched — not part of this correction request.
// Safe to re-run: current values are checked against the expected "before" state before writing;
// if already applied, skipped and reported as such.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

function round2(n) {
  return Math.round(n * 100) / 100;
}

const TX_ID = "6aa14a41ffd135cda6fd4bcc"; // APR-JUL period HotelTransaction
const OLD_ROOM_CHARGES = 12716102.42;
const OLD_PLAN_CHARGES = 1175700;
const NEW_ROOM_CHARGES = round2(OLD_ROOM_CHARGES + 7800);
const NEW_PLAN_CHARGES = round2(OLD_PLAN_CHARGES + 1200);

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findById(TX_ID).lean();
  if (!tx) {
    console.log(JSON.stringify({ skipped: "transaction not found" }));
    process.exit(0);
  }

  if (tx.roomCharges === NEW_ROOM_CHARGES && tx.planCharges === NEW_PLAN_CHARGES) {
    console.log(JSON.stringify({ skipped: "already applied", roomCharges: tx.roomCharges, planCharges: tx.planCharges }));
    process.exit(0);
  }

  if (tx.roomCharges !== OLD_ROOM_CHARGES || tx.planCharges !== OLD_PLAN_CHARGES) {
    console.log(JSON.stringify({
      skipped: "unexpected current values — not touching, check manually",
      currentRoomCharges: tx.roomCharges, expectedOldRoomCharges: OLD_ROOM_CHARGES,
      currentPlanCharges: tx.planCharges, expectedOldPlanCharges: OLD_PLAN_CHARGES,
    }));
    process.exit(0);
  }

  await HotelTransaction.updateOne(
    { _id: TX_ID },
    { $set: { roomCharges: NEW_ROOM_CHARGES, planCharges: NEW_PLAN_CHARGES } }
  );

  console.log(JSON.stringify({
    fixed: true,
    roomCharges: { old: OLD_ROOM_CHARGES, new: NEW_ROOM_CHARGES },
    planCharges: { old: OLD_PLAN_CHARGES, new: NEW_PLAN_CHARGES },
  }));

  process.exit(0);
}

main().catch((err) => {
  console.error("[FixSinclairsRoomPlanSales] FAILED:", err);
  process.exit(1);
});
