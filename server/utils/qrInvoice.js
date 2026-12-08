// The bill as a customer sees it on their phone, once staff have made it (printed or settled). It
// carries what the restaurant's own bill prints, shaped like a Billing Register row, so the page draws
// it with the same receipt template (client: views/dine/DineBill.jsx).
const PosTransaction = require("../models/PosTransaction");
const MenuItem = require("../models/MenuItem");
const BillSection = require("../models/BillSection");
// Registered here so the populate below always finds it.
require("../models/Order");
const { getTxItems } = require("./restaurantBillItems");
const { happyHourFields } = require("./happyHourLine");
const { buildSectionBill } = require("./sectionBill");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function hsnOf(items) {
  const ids = items.filter((i) => !i.menuItem?.hsn && /^[0-9a-fA-F]{24}$/.test(String(i.itemId || ""))).map((i) => i.itemId);
  if (!ids.length) return {};
  const found = await MenuItem.find({ _id: { $in: ids } }).select("hsn").lean();
  return Object.fromEntries(found.map((m) => [String(m._id), m.hsn || ""]));
}

// The company details the restaurant prints at the top of its bills. Same sources as /auth/me.
function billHeader(tenant) {
  const stored = tenant.printConfig || {};
  const value = (key, fallback = "") => String(stored[key] || fallback || "").trim();
  return {
    logo: tenant.branding?.logo || "",
    name: value("name", tenant.branding?.businessName || tenant.name),
    address: value("address", tenant.contact?.address),
    city: value("city"),
    pin: value("pin"),
    stateName: value("stateName"),
    tel: value("tel", tenant.contact?.phone),
    email: value("email"),
    gstin: value("gstin"),
    fssai: value("fssai"),
    headerAlignment: stored.headerAlignment || "center",
    printLogoEnabled: stored.printLogoEnabled === true,
    logoSize: stored.logoSize || "medium",
    compactBillHeaderEnabled: tenant.compactBillHeaderEnabled === true,
  };
}

async function rowOf(tx) {
  const order = tx.order || {};
  const items = getTxItems(tx).filter((i) => i.status !== "cancelled");
  const hsn = await hsnOf(items);
  const method = String(tx.paymentMethod || "").toLowerCase();
  const unpaid = !!(tx.isProvisional || tx.provisionalSplit);
  const total = Number(tx.totalPaid) || 0;
  const splits = (tx.splitPayments || []).map((p) => ({ method: p.method, amount: p.amount }));
  const onCredit = method === "btc" ? total : Number(splits.find((p) => String(p.method).toLowerCase() === "btc")?.amount) || 0;
  const toRoom = tx.postToRoom && !tx.settledViaHotel ? Number(tx.roomPostAmount) || total : 0;
  const settlementPending = unpaid ? total : onCredit || toRoom;
  return {
    date: tx.paidAt || tx.createdAt,
    departureTime: order.closedAt || tx.paidAt || tx.createdAt,
    businessDate: tx.businessDate || "",
    billNo: tx.billNo || tx.invoiceNumber,
    orderNo: tx.orderNo || "",
    tableCode: tx.tableCode || order.tableCode || "",
    tableName: order.tableName || tx.table?.name || tx.tableCode || "",
    mergedTableNames: tx.mergedTableNames || [],
    orderType: order.orderType || "dine-in",
    roomServiceBillMode: order.roomServiceBillMode || "dine",
    orderItems: items.map((i) => ({
      name: i.name,
      quantity: Number(i.quantity) || 1,
      price: Number(i.unitPrice) || 0,
      lineTotal: (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1),
      hsn: i.menuItem?.hsn || hsn[i.itemId] || "",
      selectedUom: i.selectedUom || "",
      rateLabel: i.rateLabel || "",
      ...happyHourFields(i),
      itemId: String(i.itemId || i.menuItem?._id || i.menuItem || ""),
      ...(i.isOpenItem ? { isOpenItem: true, category: i.category || "" } : {}),
    })),
    custName: tx.custName || "",
    customerPhone: tx.customerPhone || "",
    companyName: tx.companyName || "",
    gstin: tx.gstin || "",
    billingAddress: tx.billingAddress || "",
    billingState: tx.billingState || "",
    billingStateCode: tx.billingStateCode || "",
    billingPincode: tx.billingPincode || "",
    waiterName: order.waiterName || "",
    pax: Number(order.guests) || 0,
    amount: total,
    subtotal: Number(tx.subtotal) || 0,
    taxAmount: Number(tx.taxAmount) || 0,
    taxPaidByPlatform: tx.taxPaidByPlatform === true,
    discountAmount: Number(tx.discountAmount) || 0,
    discountType: tx.discountType || "general",
    ...(tx.specialOffer?.occasion && { specialOfferOccasion: tx.specialOffer.occasion }),
    serviceCharge: Number(tx.serviceCharge) || 0,
    paymentMethod: unpaid ? "" : method,
    splitPayments: unpaid ? [] : splits,
    upiDetails: tx.upiDetails || null,
    cardDetails: tx.cardDetails || null,
    bankTransferDetails: tx.bankTransferDetails || null,
    isWhiteBill: false,
    unpaid,
    settlementPending,
  };
}

// Section-wise Bill: the same calculation the staff print asks the server for, done here because the
// customer's page has no login.
async function sectionsOf(req, tx, row) {
  if (!req.tenant.sectionBillEnabled || row.orderType === "room-service") return null;
  const items = row.orderItems;
  const itemsTotal = items.reduce((total, i) => total + i.lineTotal, 0);
  try {
    return await buildSectionBill({
      items: items.map((i) => ({ itemId: i.itemId, isOpenItem: i.isOpenItem === true, category: i.category || "", quantity: i.quantity, unitPrice: i.price })),
      discount: Math.max(0, round2(itemsTotal - row.subtotal), row.discountAmount),
      sections: await BillSection.find().sort({ sortOrder: 1, name: 1 }).lean(),
      tenantFlags: { gstRegistered: !!req.tenant.gstRegistered, vatRegistered: !!req.tenant.vatRegistered },
      businessDate: tx.businessDate ? new Date(tx.businessDate) : tx.createdAt,
    });
  } catch (error) {
    // The ordinary bill format shows instead.
    console.error("[qr] section bill failed", error.message);
    return null;
  }
}

async function invoiceOf(req, tx) {
  const row = await rowOf(tx);
  const paid = row.settlementPending === 0;
  return {
    id: String(tx._id),
    billNo: row.billNo,
    date: row.date,
    tableName: row.tableName,
    paid,
    paymentMethod: paid ? row.paymentMethod : "",
    total: Math.round(row.amount),
    row,
    restaurant: billHeader(req.tenant),
    gstRegistered: !!req.tenant.gstRegistered,
    vatRegistered: !!req.tenant.vatRegistered,
    hideHsnOnBillEnabled: req.tenant.hideHsnOnBillEnabled === true,
    sections: await sectionsOf(req, tx, row),
  };
}

/** Bills that include any of these orders, newest first. */
async function customerInvoices(req, orderIds) {
  if (!orderIds.length) return [];
  const found = await PosTransaction.find({
    $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }],
    status: { $ne: "void" },
  })
    .sort({ paidAt: -1 })
    .limit(10)
    .populate({ path: "order", select: "items guests closedAt tableName tableCode orderType roomServiceBillMode waiterName", populate: { path: "items.menuItem", select: "hsn" } })
    .populate({ path: "orders", select: "items orderType", populate: { path: "items.menuItem", select: "hsn" } })
    .populate("table", "name")
    .lean();
  const invoices = [];
  for (const tx of found) invoices.push(await invoiceOf(req, tx));
  return invoices;
}

module.exports = { customerInvoices };
