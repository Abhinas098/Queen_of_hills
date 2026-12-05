// Fix script (2026-09-24) — permanent per agent.md §13.
// Unblocks a restaurant table stuck in the "This bill has already been generated" 409 loop
// caused by the posController.js atomicity gap (PosTransaction committed as "cash" outside
// withTenantTransaction, which then failed, leaving the bill stuck and the table unresetable).
//
// What this does:
//   1. Finds the table by code/name
//   2. Finds the stuck PosTransaction (non-void, paymentMethod != "btc") for that billNo
//   3. Voids the stuck PosTransaction so the duplicate-check passes on retry
//   4. Clears reservedBillNo / billDraft.billNo / billPrinted on the table so staff get a
//      fresh bill number next time they open the payment dialog
//   Table status and orders are left as-is so staff can retry checkout normally.
//
// Usage:
//   node server/scripts/fixStuckRestaurantTable.js --tenant=softynex-demo --table="OU 6"
//   node server/scripts/fixStuckRestaurantTable.js --tenant=softynex-demo --table="OU 6" --dry-run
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
    console.error("Usage: node server/scripts/fixStuckRestaurantTable.js --tenant=<tenantId> --table=<tableCode>");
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

  // Find table by exact code, name, or case-insensitive match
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
    console.log("Available tables:");
    const all = await RestaurantTable.find({}).select("code name status reservedBillNo").lean();
    all.forEach((t) => console.log(`  ${t.code || ""} / ${t.name || ""} — ${t.status} reservedBillNo="${t.reservedBillNo || ""}"`));
    process.exit(1);
  }

  console.log(`Found table: ${table.name} (${table.code}) — status: ${table.status}`);
  console.log(`  reservedBillNo: "${table.reservedBillNo || ""}"`);
  console.log(`  billDraft.billNo: "${table.billDraft?.billNo || ""}"`);
  console.log(`  billPrinted: ${table.billPrinted}`);

  // Find stuck PosTransaction: same billNo as table's reservedBillNo, not void, not btc
  const billNo = table.reservedBillNo || table.billDraft?.billNo || "";
  let stuckTx = null;

  if (billNo) {
    stuckTx = await PosTransaction.findOne({
      billNo,
      status: { $ne: "void" },
      paymentMethod: { $ne: "btc" },
    });
  }

  if (stuckTx) {
    console.log(`\nStuck PosTransaction found:`);
    console.log(`  _id: ${stuckTx._id}`);
    console.log(`  billNo: ${stuckTx.billNo}`);
    console.log(`  paymentMethod: ${stuckTx.paymentMethod}`);
    console.log(`  totalPaid: ${stuckTx.totalPaid}`);
    console.log(`  table: ${stuckTx.table}`);
    console.log(`  status: ${stuckTx.status}`);
  } else {
    console.log(`\nNo stuck PosTransaction found for billNo "${billNo}"`);
    if (!billNo) {
      console.log("reservedBillNo is already empty — table may not be in the stuck state.");
    }
  }

  // Find active orders for this table
  const activeOrders = await Order.find({
    table: table._id,
    status: { $nin: ["completed", "cancelled"] },
  }).select("_id orderNo status");

  console.log(`\nActive orders for this table: ${activeOrders.length}`);
  activeOrders.forEach((o) => console.log(`  ${o._id} — ${o.orderNo} — ${o.status}`));

  if (isDryRun) {
    console.log("\nDRY RUN complete — run without --dry-run to apply fixes");
    process.exit(0);
  }

  // Apply fixes
  if (stuckTx) {
    stuckTx.status = "void";
    stuckTx.voidReason = "Voided by fixStuckRestaurantTable.js (2026-09-24) — atomicity gap left bill in cash state with table unreset";
    await stuckTx.save();
    console.log(`\n✔ Voided PosTransaction ${stuckTx._id} (billNo: ${stuckTx.billNo})`);
  }

  // Clear the stale bill draft / reserved bill number on the table so a fresh number is drawn next checkout
  await RestaurantTable.findByIdAndUpdate(table._id, {
    reservedBillNo: "",
    billPrinted: false,
    billDraft: EMPTY_BILL_DRAFT,
  });
  console.log(`✔ Cleared reservedBillNo / billPrinted / billDraft on table "${table.name}"`);
  console.log(`  Table status left as: ${table.status} (orders still open — staff can retry checkout)`);
  console.log("\nDone. Staff can now open the payment dialog, get a fresh bill number, and check out normally.");
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
