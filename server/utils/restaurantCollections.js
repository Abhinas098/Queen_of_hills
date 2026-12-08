// Money received for restaurant bills in a period, one entry per payment: what the Day End Reports
// (hotel and restaurant) count as collections. A bill counts on the day it was collected: when a BTC
// bill was settled, when a room-posted bill was paid at the counter, else when it was paid. A bill
// collected through the Receipt Collection Register counts receipt by receipt. A bill settled inside
// a hotel checkout is the hotel's receipt and is not counted here.
const { billAmount } = require("./billAmount");
const PosTransaction = require("../models/PosTransaction");

const methodKey = (value) => {
  const key = String(value || "").toLowerCase();
  if (key === "check") return "cheque";
  if (key === "hoadvance") return "advance";
  return key;
};

/** range: { $gte, $lte } as Dates. Returns [{ at, method, amount, billNo }]. */
async function collectionLegs(range) {
  const noPartialLegs = { $or: [{ partialReceipts: { $exists: false } }, { partialReceipts: { $size: 0 } }] };
  const [paid, partly] = await Promise.all([
    PosTransaction.find({
      status: { $ne: "void" },
      ...noPartialLegs,
      $and: [{ $or: [
        { btcSettledAt: range },
        { btcSettledAt: null, roomSettledAt: range },
        { btcSettledAt: null, roomSettledAt: null, paymentMethod: { $nin: ["btc", "room"] }, paidAt: range },
      ] }],
    })
      .select("billNo invoiceNumber totalPaid roundOff paymentMethod splitPayments btcSettledAt roomSettledAt paidAt")
      .lean(),
    PosTransaction.find({ status: { $ne: "void" }, "partialReceipts.0": { $exists: true } })
      .select("billNo invoiceNumber partialReceipts")
      .lean(),
  ]);

  const legs = [];
  for (const tx of paid) {
    const at = tx.btcSettledAt || tx.roomSettledAt || tx.paidAt;
    const billNo = tx.billNo || tx.invoiceNumber || "";
    if (tx.splitPayments?.length) {
      tx.splitPayments
        .filter((part) => part.method !== "room")
        .forEach((part) => legs.push({ at, billNo, method: methodKey(part.method), amount: Number(part.amount) || 0 }));
    } else {
      legs.push({ at, billNo, method: methodKey(tx.paymentMethod), amount: billAmount(tx) });
    }
  }
  for (const tx of partly) {
    for (const leg of tx.partialReceipts || []) {
      if (!leg.amount || !leg.receiptDate) continue;
      const at = new Date(leg.receiptDate);
      if (at < range.$gte || at > range.$lte) continue;
      legs.push({ at, billNo: tx.billNo || tx.invoiceNumber || "", method: methodKey(leg.mode), amount: Number(leg.amount) || 0 });
    }
  }
  return legs;
}

module.exports = { collectionLegs, methodKey };
