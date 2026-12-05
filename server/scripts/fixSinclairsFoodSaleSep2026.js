// One-time data correction (2026-09-11) — run once:
//   node server/scripts/fixSinclairsFoodSaleSep2026.js
//
// Sinclairs Hotels (sinclairs-hotels-lld-slg) sent a corrected paper Food Sale figure for the
// 3-Aug-2026 Day End Report's Month/Year columns (see
// .claude/session-notes/2026-09-09-sinclairs-aug3-dayend-manual-backfill.md for the original
// manual backfill this builds on). Old app figures vs. corrected target:
//   Month: 70,099.85 -> 71,281.95   (+1,182.10)
//   Year:  75,41,273.85 -> 76,30,620.15  (+89,346.30 = +1,182.10 via AUG1-2 period + 88,164.20 via APR-JUL period)
//
// Food Sale is live-computed by reportController.js from Order.items[category="Food"].unitPrice
// (qty 1, no discount on these backfill items, so netAmount === unitPrice) — see ~line 914/1050.
// taxAmount on these records = FoodNet * 5% (Bar/Liquor items carry no GST in this app's model);
// subtotal/totalAmount recomputed to stay internally consistent with the new Food net.
//
// APR-JUL PosTransaction.totalPaid is intentionally left untouched — the original backfill set it
// decoupled from subtotal to hit a UPI collections target directly; that target is unaffected by
// this Food-only correction.
//
// Safe to re-run: each record's Food unitPrice is checked against the expected target before
// writing: if already correct, that period is skipped and reported as "already applied".
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

function round2(n) {
  return Math.round(n * 100) / 100;
}

const PERIODS = [
  {
    label: "AUG1-2",
    orderId: "6aa14a40ffd135cda6fd4bc4",
    posId: "6aa14a40ffd135cda6fd4bc6",
    oldFoodNet: 58098.15,
    newFoodNet: 59280.25, // +1,182.10
    barNet: 13800,
    updatePosTotalPaid: true,
  },
  {
    label: "APR-JUL",
    orderId: "6aa14a41ffd135cda6fd4bce",
    posId: "6aa14a41ffd135cda6fd4bd0",
    oldFoodNet: 7471174.0,
    newFoodNet: 7559338.2, // +88,164.20
    barNet: 1311557,
    updatePosTotalPaid: false, // stays decoupled at its original UPI-collections-target value
  },
];

async function fixPeriod(conn, period) {
  const Order = conn.model("Orders");
  const PosTransaction = conn.model("PosTransactions");

  const order = await Order.findById(period.orderId).lean();
  if (!order) return { label: period.label, skipped: "order not found" };

  const currentFoodNet = order.items?.[0]?.unitPrice;
  if (currentFoodNet === period.newFoodNet) {
    return { label: period.label, skipped: "already applied" };
  }
  if (currentFoodNet !== period.oldFoodNet) {
    return {
      label: period.label,
      skipped: `unexpected current Food net ${currentFoodNet} (expected ${period.oldFoodNet}) — not touching, check manually`,
    };
  }

  const subtotal = round2(period.newFoodNet + period.barNet);
  const taxAmount = round2(period.newFoodNet * 0.05);
  const totalAmount = round2(subtotal + taxAmount);

  await Order.updateOne(
    { _id: period.orderId },
    { $set: { "items.0.unitPrice": period.newFoodNet, subtotal, taxAmount, totalAmount } }
  );

  const posSet = { subtotal, taxAmount };
  if (period.updatePosTotalPaid) posSet.totalPaid = totalAmount;
  await PosTransaction.updateOne({ _id: period.posId }, { $set: posSet });

  return { label: period.label, fixed: { newFoodNet: period.newFoodNet, subtotal, taxAmount, totalAmount } };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);

  for (const period of PERIODS) {
    const result = await fixPeriod(conn, period);
    console.log(JSON.stringify(result));
  }

  process.exit(0);
}

main().catch((err) => {
  console.error("[FixSinclairsFoodSale] FAILED:", err);
  process.exit(1);
});
