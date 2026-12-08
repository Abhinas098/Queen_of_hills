// Restaurant Day End Report: restaurant and bar bills only, for a business date, its month to date
// and its financial year to date. Sales and taxes follow the bill's business date (as the Billing
// Register does); collections follow the day the money was received (as the hotel's Day End does).
// A bill posted to a room is a restaurant sale, but its money is the hotel's receipt, not this one's.
const { billAmount } = require("../utils/billAmount");
const PosTransaction = require("../models/PosTransaction");
const MenuItem = require("../models/MenuItem");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");
const { batchMenuData, buildTaxedItems, getTxItems } = require("../utils/restaurantBillItems");
const { withoutPosHeldBills } = require("../utils/posHeldBill");
const { collectionLegs } = require("../utils/restaurantCollections");

// The same words the hotel's Day End Report uses, so the two agree on what is a bar sale.
const BAR_KEYWORDS = ["bar", "liquor", "alcohol", "wine", "beer"];
const BUCKETS = ["day", "month", "year"];
const METHODS = [
  ["cash", "Cash"],
  ["card", "Credit / Debit Card"],
  ["upi", "UPI"],
  ["banktransfer", "Bank Transfer"],
  ["wallet", "Wallet"],
  ["cheque", "Cheque"],
  ["btc", "Company (BTC)"],
  ["advance", "HO Advance"],
];
// Shown even when zero; the rest appear only when money actually came in that way.
const ALWAYS = new Set(["cash", "card", "upi"]);
const BILL_FIELDS =
  "billNo invoiceNumber businessDate createdAt paidAt subtotal taxAmount discountAmount serviceCharge totalPaid roundOff paymentMethod splitPayments status isProvisional provisionalSplit items order orders btcSettledAt roomSettledAt settledViaHotel taxPaidByPlatform billPart";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const istDate = (at) => new Date(new Date(at).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
const emptyCells = () => Object.fromEntries(BUCKETS.map((b) => [b, { amount: 0, allowance: 0, net: 0 }]));
const add = (cells, buckets, net, allowance = 0) => {
  buckets.forEach((b) => {
    cells[b].amount += net + allowance;
    cells[b].allowance += allowance;
    cells[b].net += net;
  });
};
const rounded = (cells) =>
  Object.fromEntries(BUCKETS.map((b) => [b, { amount: r2(cells[b].amount), allowance: r2(cells[b].allowance), net: r2(cells[b].net) }]));
const total = (rows) => {
  const cells = emptyCells();
  rows.forEach((row) => BUCKETS.forEach((b) => ["amount", "allowance", "net"].forEach((k) => (cells[b][k] += row.cells[b][k]))));
  return rounded(cells);
};
const used = (cells) => BUCKETS.some((b) => Math.abs(cells[b].amount) >= 0.005 || Math.abs(cells[b].net) >= 0.005);

function periodOf(date) {
  const [year, month] = date.split("-").map(Number);
  const fyYear = month >= 4 ? year : year - 1;
  return { date, monthStart: `${date.slice(0, 7)}-01`, yearStart: `${fyYear}-04-01`, fyYear };
}

// Which of day / month / year a date falls in.
const bucketsOf = (value, period) => {
  if (!value || value > period.date || value < period.yearStart) return [];
  return BUCKETS.filter((b) => (b === "day" ? value === period.date : b === "month" ? value >= period.monthStart : true));
};

async function categoriesFor(bills) {
  const ids = new Set();
  bills.forEach((tx) =>
    getTxItems(tx).forEach((i) => {
      const id = String(i.menuItem?._id || i.menuItem || i.itemId || "");
      if (!i.isOpenItem && /^[0-9a-fA-F]{24}$/.test(id)) ids.add(id);
    })
  );
  const items = ids.size ? await MenuItem.find({ _id: { $in: [...ids] } }).select("category categoryLabel").lean() : [];
  return new Map(items.map((m) => [String(m._id), `${m.category || ""} ${m.categoryLabel || ""}`.toLowerCase()]));
}

const isBar = (item, categories) => {
  const id = String(item.menuItem?._id || item.menuItem || item.itemId || "");
  const text = categories.get(id) || String(item.category || "").toLowerCase();
  return BAR_KEYWORDS.some((word) => text.includes(word));
};

// A bill's figures. The tax is what was charged on the bill; only its split into GST and VAT is worked out.
function billFigures(tx, { categories, menuData, gstRegistered, vatRegistered }) {
  const items = getTxItems(tx).filter((i) => i.status !== "cancelled");
  const lineTotal = (i) => (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1);
  const raw = items.reduce((sum, i) => sum + lineTotal(i), 0);
  const discount = Number(tx.discountAmount) || 0;
  const subtotal = Number(tx.subtotal) || 0;
  const net = subtotal > 0 ? subtotal : discount > 0 ? 0 : raw;

  let food = raw > 0 ? 0 : 1;
  let bar = 0;
  items.forEach((i) => {
    const share = raw > 0 ? lineTotal(i) / raw : 0;
    if (isBar(i, categories)) bar += share;
    else food += share;
  });

  const billed = tx.taxPaidByPlatform ? 0 : Number(tx.taxAmount) || 0;
  let vat = 0;
  if (billed > 0 && vatRegistered) {
    const worked = buildTaxedItems({ items, subtotal: net, businessDate: tx.businessDate, createdAt: tx.createdAt }, menuData, { gstRegistered, vatRegistered })
      .reduce((sum, it) => sum + (Number(it.vatAmount) || 0), 0);
    vat = gstRegistered ? Math.min(worked, billed) : billed;
  }
  const gst = gstRegistered ? billed - vat : 0;
  const serviceCharge = Number(tx.serviceCharge) || 0;
  const billTotal = billAmount(tx);
  return { food, bar, net, discount, vat, gst, serviceCharge, billTotal, roundOff: billTotal - (net + billed + serviceCharge) };
}

const getRestaurantDayEnd = catchAsync(async (req, res, next) => {
  const date = String(req.query.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return next(new ErrorHandler("date (YYYY-MM-DD) is required", 400));
  const period = periodOf(date);
  const gstRegistered = !!req.tenant?.gstRegistered || !req.tenant;
  const vatRegistered = !!req.tenant?.vatRegistered;

  const [found, legs] = await Promise.all([
    PosTransaction.find({ businessDate: { $gte: period.yearStart, $lte: date } }).select(BILL_FIELDS).lean(),
    collectionLegs({ $gte: istDayStart(period.yearStart), $lte: istDayEnd(date) }),
  ]);
  // Only a bill from before the item snapshot needs its orders read.
  const bare = found.filter((tx) => !tx.items?.length);
  if (bare.length) {
    await PosTransaction.populate(bare, [{ path: "order", select: "items orderType" }, { path: "orders", select: "items orderType" }]);
  }
  const bills = await withoutPosHeldBills(found.filter((tx) => tx.status !== "void"));
  const categories = await categoriesFor(bills);
  const menuData = vatRegistered ? await batchMenuData(bills) : {};

  const sale = { food: emptyCells(), bar: emptyCells() };
  const other = { serviceCharge: emptyCells(), roundOff: emptyCells() };
  const tax = { cgst: emptyCells(), sgst: emptyCells(), vat: emptyCells() };
  const collected = Object.fromEntries(METHODS.map(([key]) => [key, emptyCells()]));
  const pending = { btc: emptyCells(), room: emptyCells(), onaccount: emptyCells() };
  const counts = { day: 0, month: 0, year: 0 };
  const voids = { day: { count: 0, amount: 0 }, month: { count: 0, amount: 0 }, year: { count: 0, amount: 0 } };

  found.filter((tx) => tx.status === "void").forEach((tx) => {
    bucketsOf(tx.businessDate, period).forEach((b) => {
      voids[b].count += 1;
      voids[b].amount = r2(voids[b].amount + (Number(tx.totalPaid) || 0));
    });
  });

  for (const tx of bills) {
    const buckets = bucketsOf(tx.businessDate, period);
    const f = billFigures(tx, { categories, menuData, gstRegistered, vatRegistered });
    buckets.forEach((b) => (counts[b] += 1));
    add(sale.food, buckets, f.net * f.food, f.discount * f.food);
    add(sale.bar, buckets, f.net * f.bar, f.discount * f.bar);
    add(other.serviceCharge, buckets, f.serviceCharge);
    add(other.roundOff, buckets, f.roundOff);
    add(tax.cgst, buckets, f.gst / 2);
    add(tax.sgst, buckets, f.gst / 2);
    add(tax.vat, buckets, f.vat);
    if (tx.paymentMethod === "btc" && !tx.btcSettledAt) add(pending.btc, buckets, f.billTotal);
    else if (tx.paymentMethod === "room" && !tx.roomSettledAt) add(pending.room, buckets, f.billTotal);
    else if (tx.paymentMethod === "onaccount") add(pending.onaccount, buckets, f.billTotal);
  }

  const receipts = [];
  for (const leg of legs) {
    const on = istDate(leg.at);
    if (!collected[leg.method]) continue;
    add(collected[leg.method], bucketsOf(on, period), leg.amount);
    if (on === date) receipts.push({ billNo: leg.billNo, method: leg.method, amount: r2(leg.amount), at: leg.at });
  }

  const row = (label, cells, extra = {}) => ({ label, cells: rounded(cells), ...extra });
  const section = (key, title, rows, totalLabel) => ({ key, title, rows, totalLabel, total: total(rows) });
  const sales = section("sales", "Food & Beverage", [row("Food Sale", sale.food), row("Bar Sale", sale.bar)].filter((r, i) => i === 0 || used(r.cells)), "Total (A)");
  const charges = section("charges", "Other Charges", [row("Service Charge", other.serviceCharge), row("Round Off", other.roundOff)].filter((r) => used(r.cells)), "Total (B)");
  const taxRows = [
    ...(gstRegistered ? [row("Central GST", tax.cgst), row("State GST", tax.sgst)] : []),
    ...(vatRegistered ? [row("VAT", tax.vat)] : []),
  ];
  const taxes = section("taxes", "Taxes", taxRows, "Total (C)");
  const collections = section(
    "collections",
    "Collections",
    METHODS.map(([key, label]) => row(label, collected[key], { method: key })).filter((r) => ALWAYS.has(r.method) || used(r.cells)),
    "Total Collection (E)"
  );
  const unpaid = [
    row("Company (BTC) pending", pending.btc),
    row("Posted to Room", pending.room),
    row("On Account", pending.onaccount),
  ].filter((r) => used(r.cells));

  const summaryRows = [
    row("Food & Beverage (A)", sales.total),
    ...(charges.rows.length ? [row("Other Charges (B)", charges.total)] : []),
    ...(taxRows.length ? [row("Taxes (C)", taxes.total)] : []),
  ];

  res.status(200).json({
    success: true,
    status: 200,
    data: {
      ...period,
      billCount: counts,
      voids,
      sections: [
        sales,
        ...(charges.rows.length ? [charges] : []),
        ...(taxRows.length ? [taxes] : []),
        section("summary", "Summary", summaryRows, "Total Billed (D)"),
        collections,
        ...(unpaid.length ? [section("unpaid", "Billed, not collected here", unpaid, "Total not collected")] : []),
      ],
      receipts: receipts.sort((a, b) => new Date(a.at) - new Date(b.at)),
    },
  });
});

module.exports = { getRestaurantDayEnd, periodOf, billFigures };
