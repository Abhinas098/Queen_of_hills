const BarReceiptNote = require("../models/BarReceiptNote");
const InventoryTransferRequest = require("../models/InventoryTransferRequest");

// Bottles that came into Bar Inventory: active Bar receipt notes (bought from a supplier, the way it
// worked before Inventory Transfer) and confirmed transfers from Main Inventory. A transfer is shaped
// like a receipt note, so the stock, report, history and physical count read both the same way. A
// transfer counts from the moment Main confirmed it; a cancelled one stops counting.
async function loadActiveBarReceipts(select) {
  const [notes, transfers] = await Promise.all([
    BarReceiptNote.find({ status: "active" }).select(select).lean(),
    InventoryTransferRequest.find({ toInventory: "bar", status: "confirmed" }).select("voucherNo date confirmedAt items").lean(),
  ]);
  const fromMain = transfers.map((transfer) => {
    const arrived = transfer.confirmedAt || transfer.date;
    return {
      _id: transfer._id,
      voucherNumber: transfer.voucherNo,
      supplierName: "Main Inventory",
      invoiceDate: arrived,
      createdAt: arrived,
      items: (transfer.items || [])
        .filter((line) => line.barItem && Number(line.approvedQty) > 0)
        .map((line) => ({ barItem: line.barItem, bottles: Number(line.approvedQty) })),
    };
  });
  return [...notes, ...fromMain];
}

module.exports = { loadActiveBarReceipts };
