// One-time data fix (2026-09-04) — run once:
//   node server/scripts/fixStuckCheckoutSinclairsSep2026.js
//
// Live production incident: Sinclairs Hotels (sinclairs-hotels-lld-slg), tables T3 and T8,
// 2026-09-03 evening. checkoutOrder created the PosTransaction (payment genuinely collected —
// SLGRES/26/3471 ₹4562.46 card, SLGRES/26/3470 ₹1453.10 cash) but crashed before completing the
// orders and resetting the table, because that multi-document sequence ran as separate,
// unprotected writes (see posController.js's own comment on the fix, agent.md 2026-09-04). Net
// effect: two guests were charged and a real bill exists, but T3/T8 stayed stuck "Occupied" with
// billPrinted:true and their orders stuck "cooking" forever, as if checkout never happened.
//
// This script finishes exactly what checkoutOrder should have done for those two specific bills —
// nothing else. It does NOT touch any other table/tenant, and does not create any new payment
// record (the money is already correctly recorded in the two PosTransaction docs above).
//
// Safe to re-run: each bill's orders are re-verified as not-yet-completed before writing; if this
// has already run successfully, the second run finds nothing left to do and reports 0 fixed.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0,
  billNo: "", savedAt: null,
};

const TARGET_BILLS = ["SLGRES/26/3471", "SLGRES/26/3470"];

async function fixBill(conn, billNo) {
  const PosTransaction = conn.model("PosTransactions");
  const Order = conn.model("Orders");
  const RestaurantTable = conn.model("RestaurantTables");
  const KitchenTicket = conn.model("KitchenTickets");

  const tx = await PosTransaction.findOne({ billNo }).lean();
  if (!tx) return { billNo, skipped: "no PosTransaction found" };
  if (tx.status !== "paid") return { billNo, skipped: `tx status is "${tx.status}", not "paid" — not touching` };

  const orders = await Order.find({ _id: { $in: tx.orders || [] } });
  const pending = orders.filter((o) => !["completed", "cancelled"].includes(o.status));
  if (pending.length === 0) return { billNo, skipped: "orders already completed — already fixed or nothing to do" };

  const session = await conn.startSession();
  try {
    await session.withTransaction(async () => {
      for (const o of pending) {
        o.status = "completed";
        o.closedAt = tx.paidAt || new Date();
        await o.save({ session });
      }
      if (tx.table) {
        await RestaurantTable.findByIdAndUpdate(tx.table, {
          status: "Cleaning",
          guestsCurrent: 0,
          runningBill: 0,
          startedAt: null,
          mergedWith: [],
          billPrinted: false,
          reservedBillNo: "",
          billDraft: EMPTY_BILL_DRAFT,
          splitBillSession: null,
        }, { session });
      }
      await KitchenTicket.deleteMany({ order: { $in: pending.map((o) => o._id) } }, { session });
    });
  } finally {
    await session.endSession();
  }

  return { billNo, fixed: pending.map((o) => o.orderNo) };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error('Sinclairs tenant not found');

  const conn = await getTenantDB(tenant);

  for (const billNo of TARGET_BILLS) {
    const result = await fixBill(conn, billNo);
    console.log(JSON.stringify(result));
  }

  process.exit(0);
}

main().catch((err) => {
  console.error("[FixStuckCheckoutSinclairs] FAILED:", err);
  process.exit(1);
});
