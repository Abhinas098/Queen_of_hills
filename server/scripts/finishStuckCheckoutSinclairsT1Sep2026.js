// Fix script (2026-09-27) — permanent per agent.md §13.
// Incident: Sinclairs Siliguri, table T1, order ORD-T1/33487. A PosTransaction (SLGRES/26/3926,
// paid by card, totalPaid 1050) was already correctly created and settled for this order, but the
// order itself was left stuck in status "cooking" and the table stayed Occupied — the checkout's
// order-close + table-reset step never ran (same atomicity-gap bug class as
// fixStuckRestaurantTable.js, 2026-09-24). clearStaleBillLockSinclairsT1Sep2026.js (run earlier
// same day) already cleared the table's stale reservedBillNo/billPrinted/billDraft, but at that
// point the order was still active, so it left status/order alone.
//
// This finishes the job: marks the order completed, deletes its KitchenTicket, and resets the
// table to Cleaning — mirroring exactly what posController.js's normal checkout does, without
// touching the already-correct, already-paid PosTransaction at all.
//
// Safety: refuses to run unless it finds exactly one active order on the table AND a `paid`
// PosTransaction already linked to that exact order (i.e. the payment genuinely happened).
//
// Usage:
//   node server/scripts/finishStuckCheckoutSinclairsT1Sep2026.js --dry-run
//   node server/scripts/finishStuckCheckoutSinclairsT1Sep2026.js
require("dotenv").config();

const TENANT_ID = "sinclairs-hotels-lld-slg";
const TABLE_CODE = "T1";

const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0,
  billNo: "", savedAt: null,
};

async function run() {
  const isDryRun = process.argv.includes("--dry-run");
  if (isDryRun) console.log("DRY RUN — no writes will be made\n");

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: TENANT_ID }).lean();
  if (!tenant) { console.error(`Tenant "${TENANT_ID}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const RestaurantTable = conn.model("RestaurantTables");
  const PosTransaction  = conn.model("PosTransactions");
  const Order           = conn.model("Orders");
  const KitchenTicket   = conn.model("KitchenTickets");

  const table = await RestaurantTable.findOne({ code: TABLE_CODE });
  if (!table) { console.error(`Table "${TABLE_CODE}" not found`); process.exit(1); }

  const activeOrders = await Order.find({ table: table._id, status: { $nin: ["completed", "cancelled"] } });
  console.log(`Table ${table.name} (${table.code}) — status: ${table.status}`);
  console.log(`Active orders: ${activeOrders.length}`);
  activeOrders.forEach((o) => console.log(`  ${o.orderNo} — ${o.status} — subtotal: ${o.subtotal}`));

  if (activeOrders.length !== 1) {
    console.error(`\nRefusing — expected exactly 1 active order, found ${activeOrders.length}. Investigate manually.`);
    process.exit(1);
  }

  const order = activeOrders[0];
  const tx = await PosTransaction.findOne({ order: order._id }).select("billNo paymentMethod totalPaid status").lean();
  console.log(`\nLinked transaction:`, tx);

  if (!tx || tx.status !== "paid") {
    console.error(`\nRefusing — no confirmed "paid" PosTransaction linked to order ${order.orderNo}. Do not close this order.`);
    process.exit(1);
  }

  if (isDryRun) {
    console.log("\nDRY RUN complete — would mark order completed, delete its KitchenTicket, and reset the table to Cleaning.");
    process.exit(0);
  }

  order.status = "completed";
  order.closedAt = new Date();
  await order.save();

  await KitchenTicket.deleteMany({ order: order._id });

  const hasUpcomingReservation = (table.reservations || []).length > 0;
  await RestaurantTable.findByIdAndUpdate(table._id, {
    status: hasUpcomingReservation ? "Reserved" : "Cleaning",
    guestsCurrent: 0,
    runningBill: 0,
    startedAt: null,
    mergedWith: [],
    billPrinted: false,
    reservedBillNo: "",
    billDraft: EMPTY_BILL_DRAFT,
    splitBillSession: null,
  });

  console.log(`\n✔ Order ${order.orderNo} marked completed, KitchenTicket cleared.`);
  console.log(`✔ Table "${table.name}" reset to ${hasUpcomingReservation ? "Reserved" : "Cleaning"}.`);
  console.log("  PosTransaction SLGRES/26/3926 (paid, card, ₹1050) was not touched.");
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
