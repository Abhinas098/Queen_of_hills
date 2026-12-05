// Fix script (2026-09-27) — permanent per agent.md §13, sibling to fixStuckRestaurantTable.js.
// Same "table stuck holding a stale reservedBillNo" symptom, but for the case where the
// PosTransaction tied to that billNo is a GENUINELY, correctly settled payment (e.g. paid by
// card, shows correctly in Billing Register) — NOT a stuck/orphaned transaction that should be
// voided. fixStuckRestaurantTable.js always voids the transaction it finds; that would incorrectly
// wipe out a real, already-collected sale here. This script only clears the table's own stale
// snapshot (reservedBillNo/billPrinted/billDraft/splitBillSession, status -> Cleaning) and never
// touches PosTransaction/Order records. Requires zero active orders on the table (verified first,
// refuses to run otherwise) so it can never interrupt a live occupancy.
//
// Usage:
//   node server/scripts/fixStuckRestaurantTableNoVoid.js --tenant=<tenantId> --table="T1" --dry-run
//   node server/scripts/fixStuckRestaurantTableNoVoid.js --tenant=<tenantId> --table="T1"
require("dotenv").config();

const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0,
  billNo: "", savedAt: null,
};

async function run() {
  const tenantArg = process.argv.find((a) => a.startsWith("--tenant="));
  const tableArg  = process.argv.find((a) => a.startsWith("--table="));
  const isDryRun  = process.argv.includes("--dry-run");

  if (!tenantArg || !tableArg) {
    console.error("Usage: node server/scripts/fixStuckRestaurantTableNoVoid.js --tenant=<tenantId> --table=<tableCode> [--dry-run]");
    process.exit(1);
  }
  const tenantId  = tenantArg.split("=").slice(1).join("=").trim();
  const tableCode = tableArg.split("=").slice(1).join("=").trim();

  if (isDryRun) console.log("DRY RUN — no writes will be made\n");

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: tenantId.toLowerCase() }).lean();
  if (!tenant) { console.error(`Tenant "${tenantId}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const RestaurantTable = conn.model("RestaurantTables");
  const PosTransaction  = conn.model("PosTransactions");
  const Order           = conn.model("Orders");

  const table = await RestaurantTable.findOne({
    $or: [
      { code: tableCode },
      { name: tableCode },
      { code: { $regex: new RegExp(`^${tableCode.replace(/\s+/g, "\\s*")}$`, "i") } },
      { name: { $regex: new RegExp(`^${tableCode.replace(/\s+/g, "\\s*")}$`, "i") } },
    ],
  });

  if (!table) {
    console.error(`Table "${tableCode}" not found for tenant "${tenantId}"`);
    process.exit(1);
  }

  console.log(`Found table: ${table.name} (${table.code}) — status: ${table.status}`);
  console.log(`  reservedBillNo: "${table.reservedBillNo || ""}"`);
  console.log(`  billDraft.billNo: "${table.billDraft?.billNo || ""}"`);
  console.log(`  billPrinted: ${table.billPrinted}`);

  const billNo = table.reservedBillNo || table.billDraft?.billNo || "";
  if (billNo) {
    const tx = await PosTransaction.findOne({ billNo }).select("billNo paymentMethod totalPaid status").lean();
    if (tx) {
      console.log(`\nTransaction for this billNo (left untouched):`);
      console.log(`  _id: ${tx._id}, paymentMethod: ${tx.paymentMethod}, totalPaid: ${tx.totalPaid}, status: ${tx.status}`);
    } else {
      console.log(`\nNo PosTransaction found for billNo "${billNo}" (nothing to preserve either way)`);
    }
  }

  const activeOrders = await Order.find({
    table: table._id,
    status: { $nin: ["completed", "cancelled"] },
  }).select("_id orderNo status");

  console.log(`\nActive orders for this table: ${activeOrders.length}`);
  activeOrders.forEach((o) => console.log(`  ${o._id} — ${o.orderNo} — ${o.status}`));

  if (activeOrders.length > 0) {
    console.error("\nRefusing to run — this table has active orders. This script is only for a table stuck with NO active order.");
    process.exit(1);
  }

  if (isDryRun) {
    console.log("\nDRY RUN complete — run without --dry-run to apply the table-only reset (no transaction/order changes)");
    process.exit(0);
  }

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

  console.log(`\n✔ Reset table "${table.name}" — status: ${hasUpcomingReservation ? "Reserved" : "Cleaning"}, reservedBillNo/billPrinted/billDraft cleared.`);
  console.log("  No PosTransaction or Order was touched — the already-settled bill stays exactly as recorded.");
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
