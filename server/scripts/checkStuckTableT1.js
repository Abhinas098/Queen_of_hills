// One-off check (2026-11-23) — find table T1's stuck Occupied/billPrinted state and its
// active order/bill in Sinclairs Siliguri, to prepare the BTC + Cleaning fix. Read-only.
// Delete after use per agent.md §13.
require("dotenv").config();
const mongoose = require("mongoose");
const RestaurantTable = require("../models/RestaurantTable");
const Order = require("../models/Order");
const PosTransaction = require("../models/PosTransaction");

const DB_NAME = "serveops_sinclairs_hotels_lld_slg";

async function main() {
  await mongoose.connect(`${process.env.MONGO_BASE_URI}/${DB_NAME}`, {
    authSource: process.env.MONGO_AUTH_SOURCE || "admin",
  });

  const table = await RestaurantTable.findOne({ code: "T1" }).lean();
  console.log("TABLE:", JSON.stringify(table, null, 2));

  if (table) {
    const orders = await Order.find({ table: table._id, status: { $ne: "completed" } }).lean();
    console.log("ACTIVE ORDERS:", JSON.stringify(orders.map(o => ({ _id: o._id, status: o.status, table: o.table, tableCode: o.tableCode })), null, 2));

    if (table.reservedBillNo) {
      const bill = await PosTransaction.findOne({ billNo: table.reservedBillNo }).lean();
      console.log("BILL:", JSON.stringify(bill, null, 2));
    }
  }

  await mongoose.disconnect();
}

main();
