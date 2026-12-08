const { billAmount } = require("../utils/billAmount");
const mongoose = require("mongoose");
const cacheStore = require("../utils/cacheStore");
const { happyHourFields } = require("../utils/happyHourLine");
const Order = require("../models/Order");
const PosTransaction = require("../models/PosTransaction");
const RestaurantTable = require("../models/RestaurantTable");
const KitchenTicket = require("../models/KitchenTicket");
const { syncOrderTicketsQuietly } = require("../utils/ticketDocuments");
const BillSequence = require("../models/BillSequence");
const { isPosHeldBill, POS_HELD_MESSAGE } = require("../utils/posHeldBill");
const catchAsync = require("../middlewares/catchAyncError");
const { splitLegDetailsError } = require("../utils/splitLegDetails");
const ErrorHandler = require("../middlewares/errorHandler");
const { buildFyLabel, joinDocNo, fyCounterId } = require("../utils/documentNumbering");
const { getCurrentBusinessDate, assertBusinessDateEditAllowed, isBusinessDateLocked } = require("../utils/businessDate");
const { istDayStart } = require("../utils/istDateRange");
const EinvoiceRecord = require("../models/EinvoiceRecord");
const { getProvider } = require("../utils/einvoiceProviders");
const { buildGenerateIrnPayload, EinvoiceValidationError, resolveSellerAddress } = require("../utils/einvoiceBuilder");
const { buildEinvoiceQrDataUri } = require("../utils/einvoiceQrImage");
const { batchMenuData, buildTaxedItems, getTxItems } = require("../utils/restaurantBillItems");
const { PARTS, separates, hasBothParts, separateTableOrders, ordersOfPart } = require("../utils/barBill");
const BillSection = require("../models/BillSection");
const { buildSectionBill, sectionPayable } = require("../utils/sectionBill");
const { buildEditSummary, buildCreateSummary } = require("../utils/editSummary");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { sendBillWhatsapp, generateBillPdf, getTenantWhatsappApiKey, getTenantSmtpConfig } = require("../utils/whatsappService");
const { sendBillByEmail } = require("../utils/emailService");
const { assertContentEditAllowed, assertActionAllowed } = require("../utils/finalBillLock");
const { discountLockReason, discountedTotals, grossOf, round2 } = require("../utils/billDiscountEdit");
const { specialOfferFields } = require("../utils/specialOfferUse");
const HotelBooking = require("../models/hotel/HotelBooking");
const HotelTransaction = require("../models/hotel/HotelTransaction");
const CustomerAccount = require("../models/CustomerAccount");

// On Account / wallet ledger (2026-11-20, bar-shop) — the identity key a guest/company's running
// balance is filed under. Prefers phone (guest) over companyName, since a guest paying On Account
// almost always has a phone on file and companyName is the Company Bill toggle's separate field;
// either one alone is enough to open an account (agent.md "mandatory guest OR company details").
function resolveOnAccountKey(phone, companyName) {
  const p = String(phone || "").trim();
  const c = String(companyName || "").trim();
  return (p || c).toLowerCase();
}

// Post-Print Bill Lockdown (2026-09-11, agent.md) — fields that remain editable by any role even
// once a bill's finalBillPrinted is true; anything else in updateTransactionInfo's request body
// counts as a content edit, Company-Admin-only past that point.
const POS_RESETTLE_FIELDS = new Set([
  "paymentMethod", "splitPayments", "chequeDetails", "bankTransferDetails", "upiDetails", "cardDetails", "btcDetails",
  "businessDate", "businessDateChangeReason",
]);

function generateInvoiceNumber() {
  return `INV-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
}

// Item snapshot (2026-11-12, agent.md bug fix) — builds the frozen `PosTransaction.items` list
// from a pseudo-tx shape getTxItems() already understands ({ orders: [...] } or { order }).
// Cancelled lines are excluded (same "absent, not zeroed" rule already applied everywhere else a
// cancelled item is filtered — see reportController.js's identical filter on this same helper).
function snapshotBillItems(pseudoTx) {
  return getTxItems(pseudoTx)
    .filter((i) => i.status !== "cancelled")
    .map((i) => ({
      menuItem:    (i.menuItem && typeof i.menuItem === "object") ? i.menuItem._id : (i.menuItem || null),
      itemId:      String(i.itemId || ""),
      name:        String(i.name || ""),
      quantity:    Number(i.quantity) || 1,
      unitPrice:   Number(i.unitPrice) || 0,
      selectedUom: String(i.selectedUom || ""),
      rateLabel:   String(i.rateLabel || ""),
      ...happyHourFields(i),
      isOpenItem:  !!i.isOpenItem,
      category:    String(i.category || ""),
      status:      String(i.status || ""),
      _orderType:  String(i._orderType || ""),
    }));
}

// Edit Log (2026-09-11, agent.md) — same append-only pattern as Order.editLog/HotelBooking.editLog
// (orderController.js/hotelMasterController.js's own pushEditLog()), reimplemented locally per
// this codebase's established per-file small-helper duplication convention.
// Payment Details for the edit log (2026-11-25, user request) — one readable line describing how a
// bill was paid, e.g. "Cash ₹200.00 + UPI ₹254.00 (App GPay, Txn 12345)". Only used to diff the
// before/after of a manual edit. ";" and "→" are stripped from typed values because the Modified
// Bills Report splits the log summary on them.
const PAYMENT_LABELS = {
  cash: "Cash", card: "Card", upi: "UPI", wallet: "Wallet", split: "Split", btc: "BTC", check: "Cheque",
  room: "Room", banktransfer: "Bank Transfer", hoadvance: "HO Advance", onaccount: "On Account",
};

function paymentRefText(method, d) {
  const clean = (v) => String(v || "").replace(/[;→]/g, " ").trim();
  const pairs = {
    upi: [["App", d.upiApp], ["Txn", d.upiTransactionId]],
    card: [["Card No", d.cardNo], ["UTR", d.cardUtrId]],
    banktransfer: [["Bank", d.bankName], ["UTR", d.utrId]],
    check: [["Cheque No", d.chequeNo], ["Date", d.chequeDate], ["Bank", d.chequeBank]],
  }[method] || [];
  const parts = pairs.filter(([, v]) => clean(v)).map(([k, v]) => `${k} ${clean(v)}`);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

function describePayment(bill) {
  const money = (n) => `₹${(Number(n) || 0).toFixed(2)}`;
  const method = String(bill.paymentMethod || "").toLowerCase();
  if (method === "split") {
    return (bill.splitPayments || [])
      .map((leg) => `${PAYMENT_LABELS[leg.method] || leg.method} ${money(leg.amount)}${paymentRefText(leg.method, leg)}`)
      .join(" + ");
  }
  const whole = {
    upiApp: bill.upiDetails?.app,
    upiTransactionId: bill.upiDetails?.transactionId,
    cardNo: bill.cardDetails?.cardNo,
    cardUtrId: bill.cardDetails?.utrId,
    bankName: bill.bankTransferDetails?.bankName,
    utrId: bill.bankTransferDetails?.utrId,
    chequeNo: bill.chequeDetails?.chequeNo,
    chequeDate: bill.chequeDetails?.chequeDate,
    chequeBank: bill.chequeDetails?.bankName,
  };
  return `${PAYMENT_LABELS[method] || method || "—"} ${money(bill.totalPaid)}${paymentRefText(method, whole)}`;
}

// Applies a $set-style object (including dotted keys like "upiDetails.app") onto a plain copy.
function applySetFields(base, fields) {
  const out = { ...base };
  Object.entries(fields).forEach(([key, value]) => {
    const [head, tail] = key.split(".");
    if (tail) out[head] = { ...(out[head] || {}), [tail]: value };
    else out[head] = value;
  });
  return out;
}

function pushEditLog(tx, req, source, summary) {
  tx.editLog = tx.editLog || [];
  tx.editLog.push({ at: new Date(), by: req.user?.name || "", source, summary });
}

// Shared field list for both the "Created" dump and every "Altered" diff below (2026-11-02, user
// request) — same fields, so Edit Log's Version 1 and later versions read consistently.
const BILL_EDIT_FIELDS = [
  { key: "custName", label: "Guest Name" },
  { key: "customerPhone", label: "Phone" },
  { key: "companyName", label: "Company Name" },
  { key: "gstin", label: "GSTIN" },
  { key: "billingAddress", label: "Billing Address" },
  { key: "billingState", label: "Billing State" },
  { key: "billingStateCode", label: "Billing State Code" },
  { key: "billingPincode", label: "Billing Pincode" },
  { key: "businessDate", label: "Business Date" },
  { key: "paymentMethod", label: "Payment Method" },
];

// Bug fix (2026-08-24, agent.md) — checkoutOrder used to trust each merged order's OWN stored
// `subtotal` field for both the whole-bill total AND its own record-keeping totalAmount at
// closeout. A merged multi-order checkout (same table, second KOT round added moments before
// checkout) can have one order whose `subtotal` was never (re)computed after its items were
// saved — confirmed live: SLGRES/26/3232, `ORD-T1/021` had a real ₹349 item but
// `subtotal: 0`/`totalAmount: 0` stuck at their creation-time defaults, silently dropping that
// order's whole amount from the bill's total while still listing it as included. Computing each
// order's raw total fresh from its own `items` here — instead of trusting a field that can be
// stale — makes checkout self-correcting regardless of how an order's stored subtotal went wrong.
function orderItemsRawTotal(o) {
  // Single Item Cancel (2026-08-10) — a cancelled line was never collected and must not
  // contribute to the order's raw total, same convention as orderController.js's
  // calculateTotals() and reportController.js's liveItems filter. Missing here meant a
  // cancelled item still inflated rawSubtotal at checkout (and the self-healed o.subtotal
  // below), throwing off discountAmount whenever the client sends its own subtotal.
  return (o.items || [])
    .filter((i) => i.status !== "cancelled")
    .reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
}

// A table's next, new occupancy must always start clean (RestaurantTable.js billDraft comment) —
// every site that resets billPrinted:false/reservedBillNo:"" must reset this alongside them.
// Bug fixed 2026-08-07 (brain.md §42): billDraft.billNo was left behind after a successful
// checkout (only billPrinted/reservedBillNo were cleared), so the NEXT order on that same table
// picked the old billNo back up via RestaurantTablesPOSModule.jsx's initialBillNo fallback chain
// (`reservedBillNo || billDraft?.billNo`) — a permanent 409 "bill already generated" on that
// table until billDraft was manually cleared, since the old billNo already had a real
// PosTransaction from the earlier, already-completed checkout.
const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  billingState: "", billingStateCode: "", billingPincode: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0, discountReason: "",
  billNo: "", savedAt: null,
};

// NC and White Bill create no PosTransaction, so who made them is kept on the order itself.
function markBillGenerated(order, req, parts) {
  order.billGeneratedBy = req.user?.name || "";
  order.editLog = order.editLog || [];
  order.editLog.push({ at: new Date(), by: order.billGeneratedBy, source: "system", summary: parts.filter(Boolean).join(" | ") });
}

// The whole-rupee amount of a checkout. With Section-wise Bill on, and only when the payment screen
// showed it that way (sectionRoundOff), each section is rounded on its own. Everything else, and a
// calculation that does not agree with this bill's own total, rounds the total once.
async function roundedBillTotal(req, { items, netSubtotal, serviceCharge, businessDate, rawTotal }) {
  const single = Math.round(rawTotal);
  if (req.body.sectionRoundOff !== true || req.tenant?.sectionBillEnabled !== true) return single;
  const lines = items.map((i) => ({
    itemId: String(i.itemId || ""),
    isOpenItem: !!i.isOpenItem,
    category: String(i.category || ""),
    quantity: Number(i.quantity) || 0,
    unitPrice: Number(i.unitPrice) || 0,
  }));
  const gross = lines.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const data = await buildSectionBill({
    items: lines,
    discount: gross - netSubtotal,
    sections: await BillSection.find().sort({ sortOrder: 1, name: 1 }).lean(),
    tenantFlags: { gstRegistered: !!req.tenant?.gstRegistered, vatRegistered: !!req.tenant?.vatRegistered },
    businessDate,
  });
  if (Math.abs(data.total + serviceCharge - rawTotal) > 0.05) return single;
  return sectionPayable(data, serviceCharge) ?? single;
}

// Divides a table\u2019s orders into its food bill and bar bill, and says what each covers.
const separateTableBills = catchAsync(async (req, res, next) => {
  if (!separates(req)) return next(new ErrorHandler("Separate bar billing is not enabled for this property", 403));
  const table = await RestaurantTable.findById(req.params.tableId).select("billPrinted billDraft").lean();
  if (!table) return next(new ErrorHandler("Table not found", 404));
  const parts = await separateTableOrders(req, req.params.tableId);
  res.status(200).json({ success: true, status: 200, data: parts });
});

const checkoutOrder = catchAsync(async (req, res, next) => {
  let orders = [];
  if (req.body.tableId) {
    orders = await Order.find({ table: req.body.tableId, status: { $nin: ["completed", "cancelled"] } });
  } else if (req.body.orderId) {
    const order = await Order.findById(req.body.orderId);
    if (order && !["completed", "cancelled"].includes(order.status)) {
      orders = [order];
    }
  }

  if (!orders.length) return next(new ErrorHandler("No active orders found", 404));

  // Separate food and bar bills: one payment covers one part, and the table stays open for the other.
  // NC and White Bill close the whole table, so they are left alone.
  let billPart = "";
  let remainingOrders = [];
  if (separates(req) && req.body.tableId && req.body.isNonChargeable !== true && req.body.isWhiteBillCheckout !== true) {
    const asked = String(req.body.billPart || "");
    if (PARTS.includes(asked)) {
      await separateTableOrders(req, req.body.tableId);
      const all = await Order.find({ table: req.body.tableId, status: { $nin: ["completed", "cancelled"] } });
      orders = await ordersOfPart(all, asked);
      if (!orders.length) return next(new ErrorHandler(`Nothing is waiting on the ${asked} bill of this table`, 404));
      const billing = new Set(orders.map((o) => String(o._id)));
      remainingOrders = all.filter((o) => !billing.has(String(o._id)));
      billPart = asked;
    } else if (await hasBothParts(orders)) {
      return next(new ErrorHandler("This table has food and liquor. Make the food bill and the bar bill separately.", 400));
    }
  }

  const rawSubtotal = orders.reduce((sum, o) => sum + orderItemsRawTotal(o), 0);
  // Client sends postDiscSubtotal (already has all discounts applied); use it when provided.
  const clientSubtotal = req.body.subtotal != null ? Number(req.body.subtotal) : null;
  const subtotal = clientSubtotal != null ? clientSubtotal : rawSubtotal;
  // A Zomato / Swiggy order on which the platform pays the GST (section 9(5) CGST, see Order.online.taxByPlatform)
  // carries no tax at all: nothing is calculated and nothing is printed, as for a business with no GST.
  const taxPaidByPlatform = orders.every((o) => o.online?.taxByPlatform === true);
  const isGstRegistered = !!(req.tenant?.gstRegistered) && !taxPaidByPlatform;
  const isVatRegistered = !!(req.tenant?.vatRegistered) && !taxPaidByPlatform;
  // Tenant-gated (Tenant.serviceChargeEnabled, brain.md §29) — reject persisting a service
  // charge via direct API call when disabled, even though the UI field is hidden. Defaults to
  // true (see tenantModel.js), so this only ever zeroes it for a tenant that explicitly turned it off.
  const serviceCharge = req.tenant?.serviceChargeEnabled === false ? 0 : (Number(req.body.serviceCharge) || 0);
  // Total effective discount = raw - postDiscSubtotal (includes per-item + overall combined)
  const discountAmount = clientSubtotal != null
    ? Math.max(0, +(rawSubtotal - clientSubtotal).toFixed(2))
    : Number(req.body.discountAmount) || orders.reduce((sum, o) => sum + (o.discountAmount || 0), 0);

  // Normalize paymentMethod to lowercase to match PosTransaction enum
  const VALID_PM = ["cash", "card", "upi", "wallet", "split", "btc", "check", "room", "banktransfer", "hoadvance", "onaccount"];
  const rawPm = String(req.body.paymentMethod || "cash").toLowerCase().replace(/\s+/g, "");
  const normalizedPaymentMethod = VALID_PM.includes(rawPm) ? rawPm : "cash";
  // taxAmount/rawTotalPaid/totalPaid/roundOff are computed further below, AFTER existingBill/
  // businessDate are resolved — see that block's own comment for why (Stock Group rate needs the
  // bill's OWN businessDate, agent.md §28.17/2026-11-04).

  // Provisional bill (2026-09-13, agent.md) — fired from "Print Final Bill" (before payment is
  // actually collected) so the register shows the bill immediately, mirroring Banquet/Hotel's BTC
  // "finalize now, collect later" pattern. A provisional call only creates/updates the
  // PosTransaction below (as paymentMethod "btc") — it deliberately skips the order-closing/
  // table-reset/KOT-cleanup block further down, since payment hasn't actually happened yet and the
  // table must stay open. The real checkout call (no flag) finishes the job on the same document.
  const isProvisional = req.body.provisional === true;

  if (!isProvisional && normalizedPaymentMethod === "split") {
    const legError = splitLegDetailsError(req.tenant, req.body.splitPayments);
    if (legError) return next(new ErrorHandler(legError, 400));
  }

  // Payment Date (2026-10-22, agent.md) — same fix/reasoning as hotelBillingController.js's
  // identical addition: paidAt defaults to "now" (this request's own timestamp), but staff may be
  // confirming a payment actually collected on an earlier date. Client omits paymentDate entirely
  // for btc/hoadvance/room (deferred methods — Tally's paymentDate for these comes from
  // btcSettledAt/the hotel folio's own date instead, see tallyController.mapTransaction) and for a
  // provisional (Print Final Bill) call, where nothing's been collected yet either.
  const isDeferredPaymentMethod = ["btc", "hoadvance", "room"].includes(normalizedPaymentMethod);
  const paidAtOverride = (!isProvisional && !isDeferredPaymentMethod && req.body.paymentDate)
    ? istDayStart(String(req.body.paymentDate))
    : null;

  // NC (Non-Chargeable) path — close orders without creating a PosTransaction. Enhanced
  // 2026-07-10: previously an instant, no-print, no-bill-number closure — now mirrors White Bill
  // below (own bill number, price-less print recorded in NC Report by that bill number) while
  // staying tagged isNonChargeable/ncReason (not isWhiteBill) so it records in NC Report, not
  // Billing Register. billNo is optional here (not enforced with a 400 like White Bill's mandatory
  // remark) for backward compatibility with any caller still using the old instant-close shape.
  if (req.body.isNonChargeable === true) {
    if (!req.tenant?.ncEnabled) {
      return next(new ErrorHandler("NC (Non-Chargeable) is not enabled for this property", 403));
    }
    const ncReason = String(req.body.ncReason || '').trim();
    const ncBillNo = String(req.body.billNo || '').trim();
    const tableId = orders[0].table;
    // Atomic (2026-09-04, agent.md) — closing every order AND resetting the table used to be
    // separate, unprotected writes; a failure between them (server restart, dropped connection)
    // left orders "completed" with the table still stuck Occupied, or vice versa. See
    // checkoutOrder's main payment path below for the live production incident this was found from.
    await withTenantTransaction(req, async (session) => {
      for (const o of orders) {
        o.status = 'completed';
        o.closedAt = new Date();
        o.isNonChargeable = true;
        o.ncReason = ncReason;
        if (ncBillNo) o.billNo = ncBillNo;
        markBillGenerated(o, req, ["NC Bill generated", ncBillNo && `Bill No: ${ncBillNo}`, ncReason && `Reason: ${ncReason}`]);
        await o.save({ session });
      }
      if (tableId) {
        await RestaurantTable.findByIdAndUpdate(tableId, {
          status: 'Cleaning', guestsCurrent: 0, runningBill: 0, startedAt: null, mergedWith: [], billPrinted: false, reservedBillNo: '', billDraft: EMPTY_BILL_DRAFT, splitBillSession: null,
        }, { session });
      }
      await KitchenTicket.deleteMany({ order: { $in: orders.map((o) => o._id) } }, { session });
    });
    return res.status(200).json({ success: true, status: 200, message: 'Order marked as non-chargeable', data: null });
  }

  // White Bill path — a price-less verification bill was printed instead of a real payment.
  // Closes the order and frees the table for cleaning, same as NC, but tagged isWhiteBill
  // (not isNonChargeable) so it doesn't pollute the NC report. No PosTransaction is created.
  if (req.body.isWhiteBillCheckout === true) {
    const whiteBillNo = String(req.body.billNo || '').trim();
    const whiteBillRemark = String(req.body.whiteBillRemark || '').trim();
    if (!whiteBillRemark) return next(new ErrorHandler('A reason is required for White Bill', 400));
    const tableId = orders[0].table;
    // Atomic — same reasoning as the NC path above.
    await withTenantTransaction(req, async (session) => {
      for (const o of orders) {
        o.status = 'completed';
        o.closedAt = new Date();
        o.isWhiteBill = true;
        o.whiteBillRemark = whiteBillRemark;
        o.billNo = whiteBillNo;
        markBillGenerated(o, req, ["White Bill generated", whiteBillNo && `Bill No: ${whiteBillNo}`, `Reason: ${whiteBillRemark}`]);
        await o.save({ session });
      }
      if (tableId) {
        await RestaurantTable.findByIdAndUpdate(tableId, {
          status: 'Cleaning', guestsCurrent: 0, runningBill: 0, startedAt: null, mergedWith: [], billPrinted: false, reservedBillNo: '', billDraft: EMPTY_BILL_DRAFT, splitBillSession: null,
        }, { session });
      }
      await KitchenTicket.deleteMany({ order: { $in: orders.map((o) => o._id) } }, { session });
    });
    return res.status(200).json({ success: true, status: 200, message: 'White Bill checkout completed', data: null });
  }

  const mainOrder = orders[0];

  // Discount Reason Mandatory (2026-08-06, agent.md) — tenant-gated. When on, any bill carrying
  // an actual discount must be checked out with a Customer Name, Phone, and a typed Reason.
  // Server-side enforcement mirrors the White Bill remark check above (client UI gates this too,
  // but a direct API call must not be able to skip it).
  // Skipped for a provisional call (~Print Final Bill, Bill Review step) — Customer Details hasn't
  // been filled in yet at that point in the wizard. The real checkout call still enforces this.
  if (!isProvisional && req.tenant?.discountReasonMandatory && discountAmount > 0) {
    const dName   = String(req.body.custName || "").trim();
    const dPhone  = String(req.body.customerPhone || "").trim();
    const dReason = String(req.body.discountReason || "").trim();
    if (!dName || !dPhone || !dReason) {
      return next(new ErrorHandler("Guest Name, Phone Number and a Reason are required when a discount is applied.", 400));
    }
  }

  // Reject a duplicate checkout for the same bill number (double-click, a retried request, or a
  // dialog firing its "print done" and "close" completion callbacks back-to-back for one bill —
  // all observed to slip two checkout requests through for the same table before either commits).
  // billNo is fetched once by the client and reused across such duplicate requests, so a second
  // request carrying an already-live billNo means this exact bill was already generated — UNLESS
  // that existing bill is this same table's own provisional (btc) row from an earlier Print Final
  // Bill call, in which case this call (provisional or the real checkout) updates it in place
  // instead of creating a duplicate.
  const requestedBillNo = String(req.body.billNo || "").trim();
  let existingBill = null;
  let isReusableProvisional = false;
  if (requestedBillNo) {
    existingBill = await PosTransaction.findOne({ billNo: requestedBillNo, status: { $ne: "void" } });
    if (existingBill) {
      isReusableProvisional = !!(existingBill.table && mainOrder.table
        && existingBill.table.toString() === mainOrder.table.toString()
        // The printed food bill must never be overwritten by the bar bill, or the reverse.
        && (!separates(req) || (existingBill.billPart || "") === billPart)
        && existingBill.paymentMethod === "btc");
      if (!isReusableProvisional) {
        return next(new ErrorHandler("This bill has already been generated. Please refresh the table.", 409));
      }
    }
  }

  // Authoritative tax (2026-11-04, agent.md §28.17 fix) — taxAmount used to be whatever the
  // CLIENT calculated (req.body.taxAmount, or the order's own pre-computed field) and trusted
  // as-is. That was fine while every item's rate was the same hardcoded flat 5%/10% everywhere,
  // but now that an item can carry a Stock Group with its OWN rate/HSN, a client that hasn't
  // been updated yet would still bill the old flat rate while Tally/e-invoice/GST reports (which
  // already go through buildTaxedItems()) would show the NEW Stock Group rate for the same bill —
  // a real mismatch between the saved bill and its own Tally/e-invoice figures. Computing the
  // REAL billed tax here, through the exact same buildTaxedItems()/getItemTaxConfig() the
  // Tally/e-invoice/GST-report path uses, guarantees the saved bill and its downstream exports
  // can never disagree — by construction, not by both sides happening to hardcode the same table.
  // businessDate resolves the SAME way the actual PosTransaction below will carry it — an existing
  // provisional bill's businessDate is frozen at its first creation (never "today"), a brand-new
  // bill gets today's business date; reused below so it's fetched from the DB only once.
  const resolvedBusinessDate = isReusableProvisional ? existingBill.businessDate : await getCurrentBusinessDate(req.tenant.tenantId);
  // A birthday or anniversary offer is checked before anything is written. A printed, unpaid bill
  // is saved without it when it does not pass; the payment call is the one that must.
  const offerResult = await specialOfferFields(req, req.body.specialOffer, {
    today: resolvedBusinessDate,
    gross: rawSubtotal,
    discountAmount,
    excludeTxId: existingBill?._id,
  });
  if (offerResult.error && !isProvisional) return next(new ErrorHandler(offerResult.error, 400));

  const taxPseudoTx = { orders, subtotal, businessDate: resolvedBusinessDate };
  const taxMenuDataById = await batchMenuData([taxPseudoTx]);
  const taxedItems = (isGstRegistered || isVatRegistered)
    ? buildTaxedItems(taxPseudoTx, taxMenuDataById, {
        gstRegistered: isGstRegistered,
        vatRegistered: isVatRegistered,
        openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode,
      })
    : [];
  const taxAmount = +(taxedItems.reduce((sum, it) => sum + (Number(it.taxAmount) || 0), 0)).toFixed(2);
  // Item snapshot (2026-11-12, agent.md bug fix) — frozen copy of this bill's own items, stored on
  // the PosTransaction itself so later edits to the live order never retroactively change what
  // this already-settled bill shows (see PosTransaction.items' own schema comment).
  const billItemsSnapshot = snapshotBillItems(taxPseudoTx);
  // When postDiscSubtotal is provided, discount is already baked in — don't subtract again
  const rawTotalPaid = clientSubtotal != null
    ? Math.max(0, +(subtotal + taxAmount + serviceCharge).toFixed(2))
    : Math.max(0, +(rawSubtotal + taxAmount + serviceCharge - discountAmount).toFixed(2));
  // Round-off (2026-10-31, agent.md) — totalPaid used to be stored as this raw sum verbatim,
  // ignoring the already-rounded total the checkout screen shows. Computed server-side instead of
  // trusting req.body.roundOff. A whole-bill Post to Room ('room') stays unrounded — its money
  // isn't finalized until hotel checkout, same convention HotelOtherServicesDialog already uses.
  const isRoomDeferred = normalizedPaymentMethod === "room";
  const totalPaid = isRoomDeferred
    ? rawTotalPaid
    : await roundedBillTotal(req, {
        items: billItemsSnapshot,
        netSubtotal: clientSubtotal != null ? subtotal : rawSubtotal - discountAmount,
        serviceCharge,
        businessDate: resolvedBusinessDate,
        rawTotal: rawTotalPaid,
      });
  const roundOff  = isRoomDeferred ? 0 : +(totalPaid - rawTotalPaid).toFixed(2);

  // On Account / wallet ledger (2026-11-20, bar-shop) — guest/company's overpayment becomes
  // credit here, redeemable against a later bill's totalPaid. Resolved up front, before any write,
  // so an insufficient-balance bill is rejected before a PosTransaction/Order is ever created
  // (mirrors every other up-front validation in this function — White Bill's mandatory remark,
  // Discount Reason Mandatory, etc). Skipped for a provisional (Print Final Bill) call — nothing's
  // actually been collected yet, so the ledger must not move until the real checkout call.
  const isOnAccount = normalizedPaymentMethod === "onaccount";
  let onAccountKey = "";
  let onAccountAmountTendered = 0;
  let onAccountBalanceBefore = 0;
  let onAccountBalanceAfter = 0;
  if (isOnAccount && !isProvisional) {
    if (!req.tenant?.onAccountEnabled) {
      return next(new ErrorHandler("On Account payment is not enabled for this property", 403));
    }
    const onAccPhone = String(req.body.customerPhone || "").trim();
    const onAccCompany = String(req.body.companyName || "").trim();
    if (!onAccPhone && !onAccCompany) {
      return next(new ErrorHandler("Guest phone or Company name is required for On Account payment.", 400));
    }
    onAccountKey = resolveOnAccountKey(onAccPhone, onAccCompany);
    onAccountAmountTendered = Math.max(0, Number(req.body.onAccountTendered) || 0);
    const existingOnAccount = await CustomerAccount.findOne({ accountKey: onAccountKey }).lean();
    onAccountBalanceBefore = existingOnAccount?.balance || 0;
    onAccountBalanceAfter = +(onAccountBalanceBefore + onAccountAmountTendered - totalPaid).toFixed(2);
    if (onAccountBalanceAfter < 0) {
      return next(new ErrorHandler(`Insufficient On Account balance. Available ₹${+(onAccountBalanceBefore + onAccountAmountTendered).toFixed(2)}, bill ₹${totalPaid}.`, 400));
    }
  }

  // Capture merged table names before they are cleared on checkout.
  //
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — finalBillPrinted deliberately does NOT carry
  // over from the table's transient billPrinted flag. That flag is set by the routine "Print Final
  // Bill" step most staff click before every checkout (before payment, so the guest can review the
  // bill) — carrying it over made virtually every bill lock down the instant it was settled, hiding
  // e-invoice/cancel for Manager far more broadly than intended. finalBillPrinted now starts false
  // on every settled bill and only ever becomes true via the separate "first reprint from the
  // Billing Register" trigger (markFinalBillPrinted) — a genuinely deliberate, rarer, post-
  // settlement action.
  let mergedTableNames = [];
  // Hoisted out of the block below (2026-10-29) — also needed further down for Bill Generated
  // Date's table.billDraft.billGeneratedDate lookup, not just mergedTableNames here.
  let tbl = null;
  if (mainOrder.table) {
    tbl = await RestaurantTable.findById(mainOrder.table).populate('mergedWith', 'name').lean();
    mergedTableNames = (tbl?.mergedWith || []).map((t) => t.name).filter(Boolean);
  }

  // Guest/company auto-fetch for a Post-to-Room bill (2026-09-11, agent.md) — this bill is created
  // at the table/order stage, before anyone's asked for company/GSTIN, so persist the linked
  // HotelBooking's own phone/company/GSTIN/state details onto it right away (only filling in
  // whatever the client didn't already send) — otherwise these stay blank forever, showing up as
  // "—" in the Billing Register and blocking e-invoice generation for an otherwise-eligible B2B
  // room guest.
  let hotelBookingDetails = null;
  if (req.body.postToRoom && req.body.hotelBookingId) {
    hotelBookingDetails = await HotelBooking.findById(req.body.hotelBookingId)
      .select("phone companyName gstin companyAddress companyState companyStateCode companyPincode").lean();
  }

  // Shared fields for both a fresh bill and an update-in-place of an existing provisional (btc)
  // row — invoiceNumber/businessDate are deliberately excluded here, they're set only once, at
  // first creation, and never re-stamped (see the create-vs-update branch below).
  const transactionFields = {
    order: mainOrder._id,
    orders: orders.map((o) => o._id),
    table: mainOrder.table || null,
    orderNo: orders.map(o => o.orderNo).join(', '),
    tableCode: mainOrder.tableCode || "",
    billNo:         String(req.body.billNo         || "").trim(),
    ...(billPart && { billPart }),
    custName:       String(req.body.custName       || "").trim(),
    customerPhone:  String(req.body.customerPhone  || hotelBookingDetails?.phone            || "").trim(),
    companyName:    String(req.body.companyName    || hotelBookingDetails?.companyName      || "").trim(),
    gstin:          String(req.body.gstin          || hotelBookingDetails?.gstin            || "").trim(),
    billingAddress: String(req.body.billingAddress || hotelBookingDetails?.companyAddress   || "").trim(),
    billingState:     String(req.body.billingState     || hotelBookingDetails?.companyState     || "").trim(),
    billingStateCode: String(req.body.billingStateCode || hotelBookingDetails?.companyStateCode || "").trim(),
    billingPincode:   String(req.body.billingPincode   || hotelBookingDetails?.companyPincode   || "").trim(),
    // Event switch (2026-11-19) — client sends an explicit override when staff toggled it at Pax
    // entry or Payment time; falls back to the order's own persisted flag so a checkout call that
    // doesn't resend it (e.g. an older client build) still carries it through correctly.
    isEvent: req.body.isEvent != null ? !!req.body.isEvent : !!mainOrder.isEvent,
    channelType: req.body.channelType != null ? String(req.body.channelType).trim() : (mainOrder.channelType || ""),
    paymentMethod: normalizedPaymentMethod,
    splitPayments: normalizedPaymentMethod === 'split'
      ? (Array.isArray(req.body.splitPayments) ? req.body.splitPayments.map((p) => ({
          method: String(p.method || '').toLowerCase(),
          amount: Number(p.amount) || 0,
          // Optional per-leg UPI/Card details (2026-07-16) — only meaningful for that leg's own method.
          upiTransactionId: String(p.upiTransactionId || '').trim(),
          upiApp:           String(p.upiApp || '').trim(),
          cardNo:           String(p.cardNo || '').trim(),
          cardUtrId:        String(p.cardUtrId || '').trim(),
        })) : [])
      : [],
    subtotal,
    taxAmount,
    taxPaidByPlatform,
    discountAmount,
    discountType: discountAmount > 0 ? (['general','staff','promotional'].includes(req.body.discountType) ? req.body.discountType : 'general') : 'general',
    discountReason: discountAmount > 0 ? String(req.body.discountReason || "").trim() : "",
    // Set to undefined without an offer, so an updated printed bill drops one that was removed.
    specialOffer: undefined,
    ...offerResult.fields,
    serviceCharge,
    roundOff,
    totalPaid,
    items: billItemsSnapshot,
    settledBy: req.user?._id || null,
    mergedTableNames,
    notes: String(req.body.notes || "").trim(),
    // Hotel integration — Post to Room or room-tagged direct payment
    postToRoom:      !!(req.body.postToRoom),
    hotelBookingId:  req.body.hotelBookingId || null,
    hotelRoomNumber: String(req.body.hotelRoomNumber || "").trim(),
    hotelGuestName:  String(req.body.hotelGuestName  || "").trim(),
    // Amount actually deferred to the room — the whole bill for a traditional Post to Room,
    // or just one split leg's amount when the rest was collected now (2026-07-10).
    roomPostAmount:  Number(req.body.roomPostAmount) || 0,
    bankTransferDetails: req.body.bankTransferDetails || {},
    upiDetails:  req.body.upiDetails  || {},
    cardDetails: req.body.cardDetails || {},
    // Provisional (printed, unpaid) vs real — the real checkout updating the same row flips this back.
    isProvisional,
    onAccountDetails: isOnAccount
      ? { amountTendered: onAccountAmountTendered, balanceBefore: onAccountBalanceBefore, balanceAfter: onAccountBalanceAfter }
      : { amountTendered: 0, balanceBefore: 0, balanceAfter: 0 },
  };

  let transaction;
  if (isReusableProvisional) {
    // Update the provisional (btc) row created by an earlier Print Final Bill call — never
    // touches invoiceNumber/businessDate/createdAt, so the bill date stays frozen at first print.
    existingBill.set(transactionFields);
    // One-way: a print before this save marks it; a save never unmarks it.
    if (req.body.billCopyPrinted === true || orders.some((o) => o.billCopyPrinted)) existingBill.billCopyPrinted = true;
    // paidAtOverride set directly (not via transactionFields/`.set()`) — explicitly assigning
    // `undefined` through `.set()` on an existing document would blank out its current paidAt,
    // unlike `.create()` where an absent/undefined key lets the schema default apply instead.
    if (paidAtOverride) existingBill.paidAt = paidAtOverride;
    // Edit Log (2026-11-02, user request) — a provisional (Print Final Bill, unpaid) row turning
    // into the real collected bill is a lifecycle event in its own right, not just the first
    // creation above (which already happened for this same row, earlier).
    if (!isProvisional) {
      existingBill.editLog = existingBill.editLog || [];
      existingBill.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Payment collected" });
    }
    await existingBill.save();
    transaction = existingBill;
  } else {
    // Bill Generated Date (2026-10-29, user request) — the date "Print Final Bill"/"Print" was
    // FIRST clicked for this table's bill (tableController.markTableBillPrinted), carried over
    // from the table's own billDraft. Falls back to this same businessDate when no prior print
    // happened (walk-in checkout with no table, or settled without printing first) — businessDate
    // itself is completely unchanged by this, same "frozen at first print" guarantee the comment
    // above already documents for it.
    // businessDate reused from resolvedBusinessDate (computed earlier, before this branch, for the
    // authoritative tax calc) instead of fetching it again — same value, one DB read.
    const businessDate = resolvedBusinessDate;
    const billGeneratedDate = tbl?.billDraft?.billGeneratedDate || businessDate;
    transaction = await PosTransaction.create({
      invoiceNumber: generateInvoiceNumber(),
      businessDate,
      billGeneratedDate,
      // Original/Duplicate Bill Watermark (2026-11-29) — a provisional (Print Final Bill) create is
      // only ever reached a moment AFTER that click's own print already fired (see
      // RestaurantTablesPOSModule.jsx's onFinalBillPrinted), so this document's one "ORIGINAL" use
      // is already spent the instant it's created here. A direct settle with no prior Print Final
      // Bill click (isProvisional false, nothing printed yet) starts unspent.
      // A dine-in direct payment also prints first, and the client says so in the body.
      billCopyPrinted: isProvisional || req.body.billCopyPrinted === true || orders.some((o) => o.billCopyPrinted),
      ...(paidAtOverride ? { paidAt: paidAtOverride } : {}),
      ...transactionFields,
      // Edit Log (2026-11-02, user request) — full lifecycle trail starting at creation, same
      // "first entry = who created it" convention as Order.editLog (createOrder, this file's own
      // KOT counterpart). Full field dump (not just "Bill created") so Version 1 reads like
      // Tally's own Created version — same BILL_EDIT_FIELDS list the manual-edit diff above uses.
      editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: buildCreateSummary({ ...transactionFields, businessDate }, BILL_EDIT_FIELDS) }],
    });
  }

  // Manual WhatsApp send-on-print, provisional stage (2026-11-16) — "Print Final Bill" is always
  // a provisional call (see isProvisional above), so this is the ONLY point in the provisional
  // path where the opt-in checkbox on that preview dialog (BillReceiptDialog.jsx, via
  // ProcessPaymentDialog.jsx's onFinalBillPrinted) can actually fire a send — the unconditional
  // block further below never runs for a provisional call (that one return exits before reaching
  // it). Opt-in only (req.body.sendWhatsapp === true, no default-true here — unlike the real
  // checkout's own block, nothing already auto-sent at this stage before this feature existed, so
  // there is no old behavior to preserve). whatsappBillSentAt on the saved doc is just a timestamp
  // record of this preview send — it no longer gates the LATER real checkout's own send (user
  // request 2026-11-17: both the preview and the final settled receipt should reach the guest).
  if (isProvisional && req.body.sendWhatsapp === true && transactionFields.customerPhone && req.tenant?.whatsappBillEnabled) {
    transaction.whatsappBillSentAt = new Date();
    await transaction.save();
    getTenantWhatsappApiKey(req.tenantDB).then((apiKey) => {
      if (!apiKey) return;
      return sendBillWhatsapp({
        tenant:           req.tenant,
        tenantName:       req.tenant.name,
        billNo:           transactionFields.billNo,
        orderNo:          transactionFields.orderNo,
        custName:         transactionFields.custName,
        customerPhone:    transactionFields.customerPhone,
        tableCode:        transactionFields.tableCode || mainOrder.tableCode,
        companyName:      transactionFields.companyName,
        gstin:            transactionFields.gstin,
        billingAddress:   transactionFields.billingAddress,
        billingState:     transactionFields.billingState,
        billingStateCode: transactionFields.billingStateCode,
        billingPincode:   transactionFields.billingPincode,
        totalPaid:        transactionFields.totalPaid,
        subtotal:         transactionFields.subtotal,
        taxAmount:        transactionFields.taxAmount,
        discountAmount:   transactionFields.discountAmount,
        discountType:     transactionFields.discountType,
        specialOffer:     transactionFields.specialOffer,
        roundOff:         transactionFields.roundOff,
        paymentMethod:    transactionFields.paymentMethod,
        upiDetails:           transactionFields.upiDetails,
        cardDetails:          transactionFields.cardDetails,
        bankTransferDetails:  transactionFields.bankTransferDetails,
        items:            billItemsSnapshot,
        // Print-time send — payment hasn't happened yet (see sendBillWhatsapp's own comment).
        isProvisional:    true,
      }, transactionFields.customerPhone, apiKey);
    }).catch(() => {});
  }

  // Provisional call ends here — payment hasn't actually happened, so the orders/table/KOT must
  // stay exactly as they are (see the comment on isProvisional above).
  if (isProvisional) {
    return res.status(200).json({ success: true, status: 200, message: "Provisional bill saved", data: transaction });
  }

  // On Account ledger write (2026-11-20) — real money/credit movement for this bill, now that it's
  // actually been collected. Balance already validated non-negative above; this just persists it.
  // upsert:true so a brand-new guest/company's first-ever On Account payment opens their account.
  if (isOnAccount) {
    await CustomerAccount.findOneAndUpdate(
      { accountKey: onAccountKey },
      {
        $set: { balance: onAccountBalanceAfter, name: transactionFields.custName, phone: transactionFields.customerPhone, companyName: transactionFields.companyName },
        $push: { transactions: { amountTendered: onAccountAmountTendered, billAmount: totalPaid, balanceAfter: onAccountBalanceAfter, posTransactionId: transaction._id, billNo: transaction.billNo, by: req.user?._id || null } },
        $setOnInsert: { accountKey: onAccountKey },
      },
      { upsert: true }
    );
  }

  // Atomic (2026-09-04, agent.md — live production incident: Sinclairs Hotels tenant, tables T3/T8,
  // 2026-09-03) — closing every order and resetting the table used to be separate, unprotected
  // writes AFTER the PosTransaction above had already committed. A failure between them (the
  // tenant DB connection pool being torn down by a deploy/restart mid-request is the prime
  // suspect here) left a fully "paid" PosTransaction on record while its orders stayed "cooking"
  // and the table stayed Occupied/billPrinted forever — the guest was charged but the floor never
  // cleared. Wrapping the order-completion + table-reset + KOT-cleanup in one transaction means a
  // failure here now rolls all of them back together; the PosTransaction itself is a single-document
  // write and doesn't need the wrapper (same convention as hotelBillingController.js's
  // settleHotelBill, which also creates its HotelTransaction outside withTenantTransaction and only
  // wraps the multi-document booking+room reset that follows it).
  await withTenantTransaction(req, async (session) => {
    for (const o of orders) {
      o.status = "completed";
      o.closedAt = new Date();
      // Self-heal a stale subtotal (2026-08-24, see orderItemsRawTotal's own comment above) — recompute
      // from this order's own items rather than trusting whatever `o.subtotal` already held, so the
      // order record itself stops disagreeing with what it actually contains once closed.
      o.subtotal = orderItemsRawTotal(o);
      // Assign total tax/discount to the main order for record keeping, zero for others
      o.taxAmount = o._id.equals(mainOrder._id) ? taxAmount : 0;
      o.discountAmount = o._id.equals(mainOrder._id) ? discountAmount : 0;
      o.totalAmount = o.subtotal + (o.taxAmount || 0) - (o.discountAmount || 0);
      await o.save({ session });
    }

    if (mainOrder.table && remainingOrders.length) {
      // The other part is still to be billed: the table stays as it is, ready for its own bill.
      // The part just paid is done; the other part keeps whatever was printed for it.
      const tableNow = await RestaurantTable.findById(mainOrder.table).select("billDraft").session(session).lean();
      const keepParts = { ...(tableNow?.billDraft?.parts || {}) };
      if (billPart) delete keepParts[billPart];
      const keptPrinted = Object.values(keepParts).find((part) => part?.billNo);
      await RestaurantTable.findByIdAndUpdate(mainOrder.table, {
        runningBill: +remainingOrders.reduce((sum, o) => sum + orderItemsRawTotal(o), 0).toFixed(2),
        billPrinted: Boolean(keptPrinted),
        reservedBillNo: "",
        billDraft: keptPrinted ? { ...keptPrinted, parts: keepParts } : Object.keys(keepParts).length ? { ...EMPTY_BILL_DRAFT, parts: keepParts } : EMPTY_BILL_DRAFT,
        splitBillSession: null,
      }, { session });
    } else if (mainOrder.table) {
      await RestaurantTable.findByIdAndUpdate(mainOrder.table, {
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

    await KitchenTicket.deleteMany({ order: { $in: orders.map(o => o._id) } }, { session });
  });

  // Split bills that were printed (Print All -> provisional rows) but then this order was billed as a
  // normal single bill instead: void the leftover provisional rows so they don't linger as phantom
  // pending bills in the Billing Register. No-op when the order never had any.
  await voidStaleProvisionalSplitBills(orders.map((o) => o._id), req.user?._id);

  // Fire-and-forget guest bill WhatsApp — never blocks checkout, never throws.
  // sendWhatsapp (2026-11-16) — opt-in checkbox on the restaurant Bill Preview dialog
  // (BillReceiptDialog.jsx/useRestaurantFloor.js generateBill). Defaults to true (unset) so
  // every OTHER checkout caller that never sends this field keeps today's automatic-send
  // behavior; only that one explicit flow can pass false to skip it.
  // User request (2026-11-17) — a provisional "Print Final Bill" send (whatsappBillSentAt, set
  // above) is a PREVIEW, sent before payment; this settle-time send is the real, final receipt,
  // with the actual paid-via method and settled totals. Both are wanted, so `whatsappBillSentAt`
  // is no longer a reason to skip this one — only an explicit `sendWhatsapp: false` on THIS
  // request skips it.
  const sendWhatsappRequested = req.body.sendWhatsapp !== false;
  if (transactionFields.customerPhone && req.tenant?.whatsappBillEnabled && sendWhatsappRequested) {
    getTenantWhatsappApiKey(req.tenantDB).then((apiKey) => {
      if (!apiKey) return;
      return sendBillWhatsapp({
        tenant:           req.tenant,
        tenantName:       req.tenant.name,
        billNo:           transactionFields.billNo,
        orderNo:          transactionFields.orderNo,
        custName:         transactionFields.custName,
        customerPhone:    transactionFields.customerPhone,
        tableCode:        transactionFields.tableCode || mainOrder.tableCode,
        companyName:      transactionFields.companyName,
        gstin:            transactionFields.gstin,
        billingAddress:   transactionFields.billingAddress,
        billingState:     transactionFields.billingState,
        billingStateCode: transactionFields.billingStateCode,
        billingPincode:   transactionFields.billingPincode,
        totalPaid:        transactionFields.totalPaid,
        subtotal:         transactionFields.subtotal,
        taxAmount:        transactionFields.taxAmount,
        discountAmount:   transactionFields.discountAmount,
        discountType:     transactionFields.discountType,
        specialOffer:     transactionFields.specialOffer,
        roundOff:         transactionFields.roundOff,
        paymentMethod:    transactionFields.paymentMethod,
        upiDetails:           transactionFields.upiDetails,
        cardDetails:          transactionFields.cardDetails,
        bankTransferDetails:  transactionFields.bankTransferDetails,
        items:            billItemsSnapshot,
      }, transactionFields.customerPhone, apiKey);
    }).catch(() => {});
  }

  res.status(201).json({
    success: true,
    status: 201,
    message: "Order checked out successfully",
    data: remainingOrders.length ? { ...transaction.toObject(), tableStillOpen: true } : transaction,
  });
});

const getTransactions = catchAsync(async (req, res) => {
  const filter = {};
  if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
  if (req.query.paymentMethod) filter.paymentMethod = req.query.paymentMethod;

  const transactions = await PosTransaction.find(filter)
    .populate("order", "orderNo totalAmount status")
    .populate("table", "code name area")
    .populate("settledBy", "name email phone")
    .sort({ paidAt: -1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "POS transactions fetched successfully",
    count: transactions.length,
    data: transactions,
  });
});

const getTransactionById = catchAsync(async (req, res, next) => {
  const transaction = await PosTransaction.findById(req.params.id)
    .populate("order", "orderNo totalAmount status items")
    .populate("table", "code name area")
    .populate("settledBy", "name email phone");
  if (!transaction) return next(new ErrorHandler("POS transaction not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "POS transaction fetched successfully",
    data: transaction,
  });
});

const getPosSummary = catchAsync(async (req, res) => {
  // Adds up every paid bill ever made, so it is kept for 30 s per restaurant and shared by whoever asks
  // meanwhile. (The mobile app reads it on each refresh.)
  const cacheKey = `possummary:${req.tenant?.dbName || "default"}`;
  const cached = await cacheStore.get(cacheKey);
  if (cached) {
    res.status(200).type("application/json").send(cached);
    return;
  }
  const summary = await PosTransaction.aggregate([
    {
      $match: { status: "paid" },
    },
    {
      $group: {
        _id: null,
        totalSales: { $sum: "$totalPaid" },
        transactions: { $sum: 1 },
        avgBillValue: { $avg: "$totalPaid" },
      },
    },
    {
      $project: {
        _id: 0,
        totalSales: { $round: ["$totalSales", 2] },
        transactions: 1,
        avgBillValue: { $round: ["$avgBillValue", 2] },
      },
    },
  ]);

  const body = JSON.stringify({
    success: true,
    status: 200,
    message: "POS summary fetched successfully",
    data: summary[0] || { totalSales: 0, transactions: 0, avgBillValue: 0 },
  });
  await cacheStore.set(cacheKey, Buffer.from(body), 30);
  res.status(200).type("application/json").send(body);
});

const settleTransaction = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (await isPosHeldBill(tx)) return next(new ErrorHandler(POS_HELD_MESSAGE, 400));

  // Guest Account gate (2026-10-31, agent.md) — a bill still actively tagged to a live room
  // (hotelBookingId present) must be resolved from Guest Account — either Untag there first and
  // settle here afterward, or use Guest Account's own Settle action, which calls this endpoint
  // with `keepRoomTag: true` (see below) instead of untagging first. Only blocks a direct call
  // from Billing Register on a still-live-tagged bill; once hotelBookingId is cleared, or
  // keepRoomTag is set, this endpoint works as before (brain.md §8.6/§57).
  const keepRoomTag = req.body.keepRoomTag === true;
  if (tx.postToRoom && !tx.settledViaHotel && tx.hotelBookingId && !keepRoomTag) {
    return next(new ErrorHandler("This bill is still tagged to a room. Untag it from Guest Account (or settle it there) before collecting payment here.", 400));
  }

  const SETTLE_PM = ["cash", "card", "upi", "check", "banktransfer", "hoadvance", "split"];
  const newPm = String(req.body.paymentMethod || "").toLowerCase().replace(/\s+/g, "");
  if (!SETTLE_PM.includes(newPm)) return next(new ErrorHandler("Invalid payment method for settlement", 400));

  const wasBtc = tx.paymentMethod === "btc";
  // A split bill where only one leg was posted to the room (2026-07-10) must NOT have its
  // top-level paymentMethod overwritten here — that would erase the 'split' designation and the
  // other already-collected legs (cash/card/upi) alongside it. Instead, only that leg's method
  // is updated (room → whatever was actually collected) and roomPostAmount is cleared.
  const wasSplitRoomLeg = tx.paymentMethod === "split" && tx.postToRoom;
  // A split bill with a BTC leg (e.g. cash + BTC) — only the BTC leg's method is updated;
  // the top-level paymentMethod stays "split" and the other collected legs are untouched.
  const wasSplitBtcLeg = tx.paymentMethod === "split" && (tx.splitPayments || []).some((p) => p.method === "btc");
  const updateFields = {
    ...(wasSplitRoomLeg || wasSplitBtcLeg ? {} : { paymentMethod: newPm }),
    // Payment Date (2026-10-22, agent.md) — staff-confirmed actual collection date, same
    // reasoning as hotelBillingController.settleHotelTransaction's identical addition. Falls
    // back to "now" when not provided (old callers).
    ...((wasBtc || wasSplitBtcLeg) && {
      btcSettledAt: req.body.paymentDate ? istDayStart(String(req.body.paymentDate)) : new Date(),
    }),
    // Every call to this endpoint is an actual payment-collection event (BTC settle, or a
    // room-posted leg collected at the counter) — overwrite settledBy so the Billing Register's
    // "Received By" column reflects whoever actually took the money, not whoever originally rang
    // up the bill as BTC/room-post.
    settledBy: req.user?._id || null,
    // A bill posted to a room but excluded from that room's hotel checkout (agent.md,
    // 2026-07-08) stays collectable here — settling it directly at the restaurant counter is
    // the same "money now accounted for" outcome as a hotel checkout would have produced, so
    // flip the same flag a hotel checkout would have set.
    ...(tx.postToRoom && !tx.settledViaHotel && { settledViaHotel: true }),
    // When that room-posted money actually came in (2026-10-23) — same staff-confirmed
    // paymentDate / "now" fallback as btcSettledAt above.
    ...(tx.postToRoom && !wasBtc && {
      roomSettledAt: req.body.paymentDate ? istDayStart(String(req.body.paymentDate)) : new Date(),
    }),
    // Settle-from-Guest-Account (2026-10-31, agent.md) — deliberately does NOT clear
    // hotelBookingId/hotelRoomNumber/hotelGuestName (untag is a separate, explicit action). This
    // only flips postToRoom to false, same end-state as the pre-existing "In-House Guest" pattern
    // (§8.15) — "tagged to a room, but paid directly" — so the bill stays visible in that room's
    // folio (now under "Paid at Restaurant", not "Posted"/Due) and keeps its link for Guest
    // Account/hotel-checkout reference printing, while no longer being collectable at checkout
    // (getRestaurantBillsByBooking's checkout-mode query already filters on postToRoom:true, so
    // this bill drops out of that list on its own — no other query needed updating).
    ...(keepRoomTag && tx.postToRoom && { postToRoom: false }),
    ...(wasSplitRoomLeg && {
      roomPostAmount: 0,
      splitPayments: (tx.splitPayments || []).map((p) => (p.method === "room" ? { method: newPm, amount: p.amount } : { method: p.method, amount: p.amount })),
    }),
    ...(wasSplitBtcLeg && {
      splitPayments: (tx.splitPayments || []).map((p) => (p.method === "btc" ? { method: newPm, amount: p.amount } : { method: p.method, amount: p.amount })),
    }),
  };

  // Allow updating party details on BTC settlement (whole-bill or split-BTC leg)
  if (wasBtc || wasSplitBtcLeg) {
    if (req.body.custName      != null) updateFields.custName      = String(req.body.custName).trim();
    if (req.body.customerPhone != null) updateFields.customerPhone = String(req.body.customerPhone).trim();
    if (req.body.companyName   != null) updateFields.companyName   = String(req.body.companyName).trim();
    if (req.body.gstin         != null) updateFields.gstin         = String(req.body.gstin).trim();
    if (req.body.billingAddress!= null) updateFields.billingAddress= String(req.body.billingAddress).trim();
    if (req.body.billingState     != null) updateFields.billingState     = String(req.body.billingState).trim();
    if (req.body.billingStateCode != null) updateFields.billingStateCode = String(req.body.billingStateCode).trim();
    if (req.body.billingPincode   != null) updateFields.billingPincode   = String(req.body.billingPincode).trim();
  }

  if (newPm === "check") {
    const cd = req.body.chequeDetails || {};
    if (!String(cd.chequeNo || "").trim())   return next(new ErrorHandler("Cheque No. is required for cheque payment", 400));
    if (!String(cd.chequeDate || "").trim()) return next(new ErrorHandler("Cheque Date is required for cheque payment", 400));
    if (!String(cd.bankName || "").trim())   return next(new ErrorHandler("Bank Name is required for cheque payment", 400));
    updateFields["chequeDetails.chequeNo"]      = String(cd.chequeNo).trim();
    updateFields["chequeDetails.chequeDate"]    = String(cd.chequeDate).trim();
    updateFields["chequeDetails.bankName"]      = String(cd.bankName).trim();
    updateFields["chequeDetails.chequeImageUrl"]= String(cd.chequeImageUrl || "").trim();
  }

  // UPI / Card reference details at settle time (2026-07-31 fix) — previously only Cheque was
  // handled here, so settling a BTC/room-posted bill via UPI or Card silently dropped whatever
  // transaction ID/UTR staff entered (never saved, unlike the initial checkout flow and the
  // separate Re-Settle/correction endpoint below, both of which already captured these). Optional,
  // not required — mirrors checkoutOrder's `req.body.upiDetails || {}` convention (brain.md §8.21),
  // not the mandatory Cheque fields above.
  if (newPm === "upi" && req.body.upiDetails) {
    const ud = req.body.upiDetails;
    updateFields["upiDetails.transactionId"] = String(ud.transactionId || "").trim();
    updateFields["upiDetails.app"]           = String(ud.app || "").trim();
  }
  if (newPm === "card" && req.body.cardDetails) {
    const cdt = req.body.cardDetails;
    updateFields["cardDetails.cardNo"] = String(cdt.cardNo || "").trim();
    updateFields["cardDetails.utrId"]  = String(cdt.utrId || "").trim();
  }

  if (newPm === "banktransfer") {
    const bd = req.body.bankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) return next(new ErrorHandler("Bank Name is required for bank transfer payment", 400));
    if (!String(bd.utrId    || "").trim()) return next(new ErrorHandler("UTR ID is required for bank transfer payment", 400));
    updateFields["bankTransferDetails.bankName"] = String(bd.bankName).trim();
    updateFields["bankTransferDetails.utrId"]    = String(bd.utrId).trim();
  }

  // Amount actually owed by this settle action — same figure the client's own settlementPending
  // column already shows (reportController.js getBillingRegister), recomputed here server-side
  // since it's needed for split-leg-sum validation below.
  const pendingAmount = wasBtc
    ? (Number(tx.totalPaid) || 0)
    : (Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0);

  // Split Payment as a re-settlement option (2026-08-08) — a BTC or whole-bill room-posted pending
  // bill can now be settled across multiple methods at once (e.g. company pays part cash, part
  // card), not just one. Deliberately NOT extended to wasSplitRoomLeg (settling just the
  // room-posted leg of an already-split bill) — that would require splicing multiple new legs into
  // the existing splitPayments array in place of the single 'room' leg, a materially different and
  // riskier change than this pass's scope; that case still settles via a single method only, same
  // as before this fix.
  if (newPm === "split") {
    if (wasSplitRoomLeg) {
      return next(new ErrorHandler("Split settlement isn't supported for a split bill's room-posted leg — settle it with a single payment method instead.", 400));
    }
    const SETTLE_LEG_PM = ["cash", "card", "upi", "banktransfer", "hoadvance"];
    const legs = (Array.isArray(req.body.splitPayments) ? req.body.splitPayments : []).map((p) => ({
      method: String(p.method || "").toLowerCase(),
      amount: Number(p.amount) || 0,
      upiTransactionId: String(p.upiTransactionId || "").trim(),
      upiApp:           String(p.upiApp || "").trim(),
      cardNo:           String(p.cardNo || "").trim(),
      cardUtrId:        String(p.cardUtrId || "").trim(),
    }));
    if (legs.length < 2) return next(new ErrorHandler("Split settlement needs at least 2 payment methods", 400));
    if (legs.some((p) => !SETTLE_LEG_PM.includes(p.method) || p.amount <= 0)) {
      return next(new ErrorHandler("Invalid split payment leg", 400));
    }
    const legError = splitLegDetailsError(req.tenant, legs);
    if (legError) return next(new ErrorHandler(legError, 400));
    const legTotal = legs.reduce((s, p) => s + p.amount, 0);
    if (Math.abs(legTotal - pendingAmount) > 1) {
      return next(new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the pending amount (₹${pendingAmount.toFixed(2)})`, 400));
    }
    updateFields.splitPayments = legs;
  }

  if (req.body.notes) updateFields.notes = String(req.body.notes).trim();

  const updated = await PosTransaction.findByIdAndUpdate(
    req.params.id,
    {
      $set: updateFields,
      // Edit Log (2026-11-02, user request) — a pending (BTC/room-posted) bill actually being
      // collected is a lifecycle event, not a correction.
      $push: { editLog: {
        at: new Date(), by: req.user?.name || "", source: "system",
        // Optional here on purpose: Hotel Guest Account and the mobile app also call this route.
        remark: String(req.body.editRemark || req.body.notes || "").trim(),
        // Payment Details segment (2026-11-25) so the Modified Bills Report shows how it was collected.
        summary: [
          `Settled via ${newPm.toUpperCase()}`,
          describePayment(tx.toObject()) !== describePayment(applySetFields(tx.toObject(), updateFields))
            ? `Payment Details: ${describePayment(tx.toObject())} → ${describePayment(applySetFields(tx.toObject(), updateFields))}`
            : "",
        ].filter(Boolean).join("; "),
      } },
    },
    { new: true }
  );

  if (!updated) return next(new ErrorHandler("Transaction not found after update", 404));

  res.status(200).json({ success: true, status: 200, message: "Transaction settled successfully", data: updated });
});

// The tax on a saved bill's items for a new amount after discount, worked out the same way as at
// checkout, so Tally, e-invoice and GST reports (which use buildTaxedItems too) agree with the bill.
async function taxForSubtotal(req, tx, subtotal) {
  const gstRegistered = !!req.tenant?.gstRegistered;
  const vatRegistered = !!req.tenant?.vatRegistered;
  if ((!gstRegistered && !vatRegistered) || subtotal <= 0) return 0;

  let items = tx.items?.length ? tx.items.map((i) => i.toObject()) : null;
  if (!items) {
    // A bill from before items were saved on it.
    const orders = await Order.find({ _id: { $in: tx.orders?.length ? tx.orders : [tx.order] } }).lean();
    items = getTxItems({ orders });
  }
  const pseudoTx = { items: items.filter((i) => i.status !== "cancelled"), subtotal, businessDate: tx.businessDate };
  const taxed = buildTaxedItems(pseudoTx, await batchMenuData([pseudoTx]), {
    gstRegistered,
    vatRegistered,
    openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode,
  });
  return round2(taxed.reduce((sum, item) => sum + (Number(item.taxAmount) || 0), 0));
}

// The fields to save for a discount correction: { fields, summary }, {} when the discount does not
// change, or { error }. `discount` is { amount, type, reason }; amount is the whole new discount.
async function readDiscountEdit(req, tx, discount) {
  const amount = round2(discount?.amount);
  if (!Number.isFinite(amount) || amount < 0) return { error: "The discount must be 0 or more" };
  const oldDiscount = Number(tx.discountAmount) || 0;
  if (Math.abs(amount - oldDiscount) <= 0.005) return {};

  const lock = discountLockReason(tx);
  if (lock) return { error: lock };
  // The money of a day closed by Day End stays as it was.
  if (tx.businessDate && await isBusinessDateLocked(req.tenant.tenantId, tx.businessDate)) {
    return { error: `This bill's date (${tx.businessDate}) has already been closed via Day End, so its discount cannot be changed.` };
  }
  if (amount > grossOf(tx)) return { error: "The discount cannot be more than the amount before discount" };

  const reason = String(discount.reason || "").trim();
  if (req.tenant?.discountReasonMandatory && amount > 0) {
    const name = String(req.body.custName ?? tx.custName ?? "").trim();
    const phone = String(req.body.customerPhone ?? tx.customerPhone ?? "").trim();
    if (!name || !phone || !reason) {
      return { error: "Guest Name, Phone Number and a Reason are required when a discount is applied." };
    }
  }

  const fields = {
    ...discountedTotals(tx, {
      discountAmount: amount,
      taxAmount: await taxForSubtotal(req, tx, round2(grossOf(tx) - amount)),
      paymentMethod: String(req.body.paymentMethod || tx.paymentMethod).toLowerCase().trim(),
    }),
    discountType: amount > 0 && ["general", "staff", "promotional"].includes(discount.type) ? discount.type : "general",
    discountReason: amount > 0 ? reason : "",
    ...(amount === 0 && tx.specialOffer && { specialOffer: null }),
  };
  const money = (value) => `₹${(Number(value) || 0).toFixed(2)}`;
  const summary = `Discount: ${money(oldDiscount)} → ${money(amount)}; Bill Total: ${money(tx.totalPaid)} → ${money(fields.totalPaid)}`;
  return { fields, summary };
}

// Billing Register — SUPER_ADMIN/MANAGER-only correction of an already-settled bill's guest
// details, company details, and payment method (e.g. a bill mistakenly recorded as Cash was
// actually paid by UPI). Route guard (posRoutes.js) restricts this to SUPER_ADMIN + MANAGER.
// The only change to money is the discount (readDiscountEdit), which recalculates subtotal,
// taxAmount, totalPaid and roundOff from it; items, rates and service charge are never changed.
const updateTransactionInfo = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.status === "void") return next(new ErrorHandler("Cannot edit a voided transaction", 400));
  // Security Access point 5 (agent.md, 2026-08-28) — once a GST e-invoice has been filed for this
  // bill, its GST-relevant fields (company/GSTIN/address/state/pincode) can no longer drift out of
  // sync with what was submitted to NIC. Cancel/Delete Bill remains the only path forward.
  if (tx.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400));
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — guest/company identity fields become
  // Company-Admin-only once the Final Bill has been printed; payment-method correction fields stay
  // open to whoever this route's guard already allows.
  assertContentEditAllowed(tx, req, req.body, POS_RESETTLE_FIELDS);

  const updateFields = {};
  if (req.body.custName       != null) updateFields.custName       = String(req.body.custName).trim();
  if (req.body.customerPhone  != null) updateFields.customerPhone  = String(req.body.customerPhone).trim();
  if (req.body.companyName    != null) updateFields.companyName    = String(req.body.companyName).trim();
  if (req.body.gstin          != null) updateFields.gstin          = String(req.body.gstin).trim();
  if (req.body.billingAddress != null) updateFields.billingAddress = String(req.body.billingAddress).trim();
  if (req.body.billingState     != null) updateFields.billingState     = String(req.body.billingState).trim();
  if (req.body.billingStateCode != null) updateFields.billingStateCode = String(req.body.billingStateCode).trim();
  if (req.body.billingPincode   != null) updateFields.billingPincode   = String(req.body.billingPincode).trim();

  // Bill Date correction (2026-08-12) — edits businessDate (the operating-day label Billing
  // Register/Day End/Manager Report/Tally all group and filter by, server/utils/businessDate.js),
  // NOT paidAt (the literal creation timestamp — left untouched deliberately: paidAt drives sort
  // order and every list's { paidAt: -1 } index, and Tally's exported voucher date is paidAt, so
  // retroactively changing it would desync bill-number sequence vs. date and any already-filed
  // Tally export). Same SUPER_ADMIN+MANAGER gate as the rest of this route (posRoutes.js).
  if (req.body.businessDate != null) {
    const businessDate = String(req.body.businessDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) {
      return next(new ErrorHandler("businessDate must be in YYYY-MM-DD format", 400));
    }
    // Reason mandatory (2026-08-13, agent.md) whenever the date is actually changing — comparing
    // against the DB value server-side (not trusting a client-computed "did it change" flag),
    // same reasoning as voidTransaction's mandatory voidReason.
    const existingBusinessDate = tx.businessDate || "";
    if (businessDate !== existingBusinessDate) {
      const reason = String(req.body.businessDateChangeReason || "").trim();
      if (!reason) return next(new ErrorHandler("A reason is required when changing the Bill Date", 400));
      await assertBusinessDateEditAllowed(req.tenant.tenantId, req.user?.role, businessDate);
      updateFields.businessDateChangeReason = reason;
      updateFields.businessDateChangedBy = req.user?._id || null;
      updateFields.businessDateChangedAt = new Date();
    }
    updateFields.businessDate = businessDate;
  }

  let discountSummary = "";
  if (req.body.discount != null) {
    if (req.tenant?.billDiscountEditEnabled !== true) {
      return next(new ErrorHandler("Changing the discount from the Billing Register is not enabled for this property", 403));
    }
    const change = await readDiscountEdit(req, tx, req.body.discount);
    if (change.error) return next(new ErrorHandler(change.error, 400));
    if (change.fields) {
      // A split bill's legs must be entered again, so they add up to the new total.
      const staysSplit = String(req.body.paymentMethod || tx.paymentMethod).toLowerCase() === "split";
      if (staysSplit && req.body.paymentMethod == null && change.fields.totalPaid !== tx.totalPaid) {
        return next(new ErrorHandler(`Enter the split payment again for the new total of ₹${change.fields.totalPaid}`, 400));
      }
      Object.assign(updateFields, change.fields);
      discountSummary = change.summary;
    }
  }

  // Payment method correction is restricted to simple, self-contained methods — switching a
  // bill INTO room here would leave hotelBookingId inconsistent, so that transition is not
  // offered by this endpoint. A transaction already on "room" can still be left alone
  // (paymentMethod simply omitted from the request). "split" was added 2026-08-08 — unlike
  // btc/room it doesn't touch any hotel-linkage field, just how the already-collected total is
  // attributed across methods, so it's safe to allow as a correction target. "hoadvance" added
  // 2026-08-13, agent.md — HO Advance stopped being a real-money balance draw back on 2026-08-10
  // ([[project_hoadvance_simplified]]), it's now a plain payment tag exactly like Cash/Card, so
  // the "not appropriate for a retroactive relabeling" reasoning this comment used to give no
  // longer applies. Whole-bill "btc" is now ALSO offered (2026-08-13, agent.md, explicit request,
  // reversing the prior exclusion) — selecting it means "this was never actually collected":
  // `settlementPending` (reportController.js) is purely `paymentMethod === 'btc'`-driven for
  // Restaurant (there's no separate settlement-status field like Banquet/Hotel), so simply
  // setting paymentMethod to "btc" here is what flips the bill back to pending in every report
  // that reads it — see the btcSettledAt reset a few lines below for the one piece of state that
  // DOES need an explicit clear.
  if (req.body.paymentMethod != null) {
    const EDITABLE_PM = ["cash", "card", "upi", "wallet", "check", "banktransfer", "split", "hoadvance", "btc"];
    const newPm = String(req.body.paymentMethod).toLowerCase().trim();
    if (!EDITABLE_PM.includes(newPm)) return next(new ErrorHandler("Invalid payment method for this correction", 400));
    // Changing the method of a bill still open on the POS would settle it by another route.
    if (newPm !== "btc" && await isPosHeldBill(tx)) return next(new ErrorHandler(POS_HELD_MESSAGE, 400));
    updateFields.paymentMethod = newPm;
    // Clear stale splitPayments legs whenever the corrected method is NOT "split" (2026-09-10,
    // agent.md) — the "split" branch below is the only place that ever WRITES splitPayments, so
    // correcting a bill away from split (or correcting it a second time after it was once split)
    // left the old legs in place forever (still read by getBillingRegister's cash/card/upi
    // columns via splitAmt()), showing money under payment methods that no longer apply. Real
    // production case: a bill split Cash ₹1/Card ₹3732, corrected to plain UPI, kept showing
    // ₹1 Cash and ₹3732 Card on top of the real ₹3733 UPI.
    if (newPm !== "split") {
      updateFields.splitPayments = [];
    }
    if (newPm === "btc") {
      // Needs a contact to actually be collectable later — same requirement as a BTC split leg
      // just below, and same fields (custName/companyName) Restaurant's whole-bill BTC has always
      // reused rather than a separate btcDetails object.
      const effectiveCustName = updateFields.custName ?? tx.custName;
      const effectiveCompany  = updateFields.companyName ?? tx.companyName;
      if (!String(effectiveCustName || "").trim() && !String(effectiveCompany || "").trim()) {
        return next(new ErrorHandler("Customer name or company name is required for BTC", 400));
      }
      // Clears any stale "settled" stamp from a PRIOR btc→real-method settlement (settleTransaction
      // sets this when collecting a deferred BTC bill) — without this, re-correcting the bill back
      // to btc would leave a leftover timestamp claiming it was already collected, which
      // tallyController.js reads to report btcStatus as "settled" instead of "pending".
      updateFields.btcSettledAt = null;
    }
    if (newPm === "check") {
      const cd = req.body.chequeDetails || {};
      if (!String(cd.chequeNo || "").trim())   return next(new ErrorHandler("Cheque No. is required for cheque payment", 400));
      if (!String(cd.chequeDate || "").trim()) return next(new ErrorHandler("Cheque Date is required for cheque payment", 400));
      if (!String(cd.bankName || "").trim())   return next(new ErrorHandler("Bank Name is required for cheque payment", 400));
      updateFields["chequeDetails.chequeNo"]       = String(cd.chequeNo).trim();
      updateFields["chequeDetails.chequeDate"]     = String(cd.chequeDate).trim();
      updateFields["chequeDetails.bankName"]       = String(cd.bankName).trim();
      updateFields["chequeDetails.chequeImageUrl"] = String(
        cd.chequeImageUrl || (tx.paymentMethod === "check" ? tx.chequeDetails?.chequeImageUrl : "") || ""
      ).trim();
    }
    if (newPm === "banktransfer") {
      const bd = req.body.bankTransferDetails || {};
      if (!String(bd.bankName || "").trim()) return next(new ErrorHandler("Bank Name is required for bank transfer payment", 400));
      if (!String(bd.utrId || "").trim())    return next(new ErrorHandler("UTR ID is required for bank transfer payment", 400));
      updateFields["bankTransferDetails.bankName"] = String(bd.bankName).trim();
      updateFields["bankTransferDetails.utrId"]    = String(bd.utrId).trim();
    }
    // UPI / Card detail capture (2026-07-16) — optional, unlike Bank Transfer/Cheque above.
    if (newPm === "upi" && req.body.upiDetails) {
      const ud = req.body.upiDetails;
      updateFields["upiDetails.transactionId"] = String(ud.transactionId || "").trim();
      updateFields["upiDetails.app"]           = String(ud.app || "").trim();
    }
    if (newPm === "card" && req.body.cardDetails) {
      const cdt = req.body.cardDetails;
      updateFields["cardDetails.cardNo"] = String(cdt.cardNo || "").trim();
      updateFields["cardDetails.utrId"]  = String(cdt.utrId || "").trim();
    }
    // Split Payment as a correction option (2026-08-08) — "actually part was card, part was
    // cash." BTC/HO Advance added as split legs 2026-08-13 — a SPLIT leg is a legitimate partial
    // correction ("X was actually cash, the remaining Y is still owed via BTC / already covered
    // by an HO advance"), not a self-contradictory full-bill defer, mirroring Banquet's
    // patchBanquetBill split-leg set. No Cheque leg (its required-field shape doesn't fit a
    // repeatable list) — unchanged reasoning.
    if (newPm === "split") {
      const SPLIT_EDIT_LEG_PM = ["cash", "card", "upi", "banktransfer", "btc", "hoadvance"];
      const legs = (Array.isArray(req.body.splitPayments) ? req.body.splitPayments : []).map((p) => ({
        method: String(p.method || "").toLowerCase(),
        amount: Number(p.amount) || 0,
        bankName:         String(p.bankName || "").trim(),
        utrId:            String(p.utrId || "").trim(),
        upiTransactionId: String(p.upiTransactionId || "").trim(),
        upiApp:           String(p.upiApp || "").trim(),
        cardNo:           String(p.cardNo || "").trim(),
        cardUtrId:        String(p.cardUtrId || "").trim(),
      }));
      if (legs.length < 2) return next(new ErrorHandler("Split correction needs at least 2 payment methods", 400));
      if (legs.some((p) => !SPLIT_EDIT_LEG_PM.includes(p.method) || p.amount <= 0)) {
        return next(new ErrorHandler("Invalid split payment leg", 400));
      }
      if (legs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
        return next(new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400));
      }
      // BTC split leg (2026-08-13) — needs a contact to actually be collectable later. Reuses the
      // bill's own custName/companyName (already required/present on every bill, updated above if
      // sent) rather than a separate btcDetails object — Restaurant's whole-bill BTC has never had
      // one either (posController's existing "Allow updating party details on BTC settlement"
      // block reuses these same fields).
      if (legs.some((p) => p.method === "btc")) {
        const effectiveCustName   = updateFields.custName   ?? tx.custName;
        const effectiveCompany    = updateFields.companyName ?? tx.companyName;
        if (!String(effectiveCustName || "").trim() && !String(effectiveCompany || "").trim()) {
          return next(new ErrorHandler("Customer name or company name is required for the BTC split leg", 400));
        }
      }
      const legTotal = legs.reduce((s, p) => s + p.amount, 0);
      const billTotal = Number(updateFields.totalPaid ?? tx.totalPaid) || 0;
      if (Math.abs(legTotal - billTotal) > 1) {
        return next(new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the bill total (₹${billTotal.toFixed(2)})`, 400));
      }
      updateFields.splitPayments = legs;
    }

    // Room-posted settlement sync (2026-11-07, agent.md) — this correction block only ever wrote
    // paymentMethod, never settledViaHotel, so a postToRoom bill corrected to a real-money method
    // (e.g. Room → Cash) kept settledViaHotel:false and still showed "Pending" everywhere that
    // reads that flag (reportController.getBillingRegister's settlementPending → Billing
    // Register/Day End, tallyController's settled/pending status, partyLedgerController). Mirrors
    // settleTransaction's own settledViaHotel/roomSettledAt flip (same file, above) so both paths
    // that can change a postToRoom bill's paymentMethod keep the two fields in sync. The reverse
    // direction (correcting back to btc, or to a split with a btc leg) un-sets settledViaHotel —
    // that money is no longer actually collected.
    if (tx.postToRoom) {
      const leavesBtcPending = newPm === "btc" || (newPm === "split" && (updateFields.splitPayments || []).some((p) => p.method === "btc"));
      if (!leavesBtcPending && !tx.settledViaHotel) {
        updateFields.settledViaHotel = true;
        updateFields.roomSettledAt = new Date();
      } else if (leavesBtcPending && tx.settledViaHotel) {
        updateFields.settledViaHotel = false;
        updateFields.roomSettledAt = null;
      }
    }
  }

  // Edit Log (2026-09-11, agent.md) — diff the before/after snapshot so the audit trail says
  // exactly which fields were corrected, not just "bill edited". Nested payment-detail objects
  // (chequeDetails/bankTransferDetails/upiDetails/cardDetails) are intentionally left out of this
  // diff, same granularity hotelMasterController.js's own buildEditSummary uses for its ref/array
  // fields — the top-level paymentMethod change already tells the story.
  const fieldSummary = buildEditSummary(tx.toObject(), { ...tx.toObject(), ...updateFields }, BILL_EDIT_FIELDS);
  // Payment Details (2026-11-25) — added as its own segment whenever the way the bill was paid
  // (method, split legs, amounts or references) differs after this save.
  const paymentBefore = describePayment(tx.toObject());
  const paymentAfter = describePayment(applySetFields(tx.toObject(), updateFields));
  const paymentSummary = paymentBefore === paymentAfter ? "" : `Payment Details: ${paymentBefore} → ${paymentAfter}`;
  const editSummary = !discountSummary && !paymentSummary
    ? fieldSummary
    : [
        fieldSummary.startsWith("Bill edited (no field changes") ? "" : fieldSummary,
        discountSummary,
        paymentSummary,
      ].filter(Boolean).join("; ");

  // Edit Remark (2026-11-24, user request) — a typed "why was this changed" reason, mandatory
  // whenever the diff above found a real field change. A save with no detected change keeps the
  // old behaviour (no remark needed). Shown in the Modified Bills Report's Remarks column.
  const editRemark = String(req.body.editRemark || "").trim();
  const hasRealChange = !editSummary.startsWith("Bill edited (no field changes");
  if (req.tenant?.modifiedBillsReportEnabled && req.tenant?.billRemarkPopupEnabled && hasRealChange && !editRemark) {
    return next(new ErrorHandler("A remark is required explaining what was changed and why", 400));
  }

  const updated = await PosTransaction.findByIdAndUpdate(
    req.params.id,
    {
      $set: updateFields,
      $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "manual", summary: editSummary, remark: editRemark } },
    },
    { new: true, runValidators: true }
  );

  if (!updated) return next(new ErrorHandler("Transaction not found after update", 404));

  res.status(200).json({ success: true, status: 200, message: "Bill details updated successfully", data: updated });
});

// "Change Room" correction (2026-07-10) — fixes a bill mistakenly tagged/posted to the wrong
// hotel room (e.g. Room 304 instead of 302), for a bill that's already settled. Deliberately
// separate from updateTransactionInfo above: this ONLY moves which room a bill is linked to,
// never touches paymentMethod/postToRoom/amounts — converting a bill INTO or OUT OF being
// room-posted is a different, bigger transition (same reasoning updateTransactionInfo already
// documents for payment-method changes) and is not offered here.
// "Not Applicable" / clearRoom (2026-08-12) — mirrors hotelBillingController.retagWalkInRoom's
// identical feature (built 2026-08-11 for the Hotel side's own walk-in room tag) — staff can now
// explicitly remove a mistaken room tag entirely, not just move it to a different room.
// Reversed 2026-10-31 (agent.md) — untagging a still-postToRoom-&&-unsettled bill is no longer
// blocked; it's now the deliberate FIRST STEP (from Guest Account) to pull a tagged-but-unpaid
// bill out of the room's folio so it can be collected directly via Billing Register's normal
// settle flow instead (settleTransaction's own new guard blocks settling it there WHILE still
// tagged — see above — so this bill is never in limbo, just resolved in a different order now).
const retagTransactionRoom = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.status === "void") return next(new ErrorHandler("Cannot edit a voided transaction", 400));
  // Security Access point 5 (agent.md, 2026-08-28) — see updateTransactionInfo above for the
  // full rationale; blocked broadly here too, not just GST-relevant fields.
  if (tx.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400));
  }
  // Day End lock (2026-10-31, agent.md, user request) — once a date is permanently closed via Day
  // End, its bills' room tag can no longer be touched (tag, retag, or untag) — same reasoning
  // assertBusinessDateEditAllowed already applies to the businessDate field itself: a closed day's
  // record must stay exactly as it was when it closed.
  if (tx.businessDate && await isBusinessDateLocked(req.tenant.tenantId, tx.businessDate)) {
    return next(new ErrorHandler(`This bill's date (${tx.businessDate}) has already been closed via Day End — its room tag can no longer be changed.`, 400));
  }

  // Room change edit log (2026-11-25) — Billing Register saves bill details (carrying the typed
  // remark) just before calling this, so that fresh entry by the same user supplies the remark. If
  // it detected no field change, the room change replaces it instead of leaving an empty row.
  const logRoomChange = (fromRoom, toRoom) => {
    if (String(fromRoom || "") === String(toRoom || "")) return;
    const segment = `Room: ${fromRoom || "—"} → ${toRoom || "—"}`;
    tx.editLog = tx.editLog || [];
    const last = tx.editLog[tx.editLog.length - 1];
    const isFresh = last && last.source === "manual" && last.by === (req.user?.name || "")
      && Date.now() - new Date(last.at).getTime() < 60 * 1000;
    if (isFresh && String(last.summary).startsWith("Bill edited (no field changes")) {
      last.summary = segment;
      return;
    }
    tx.editLog.push({
      at: new Date(), by: req.user?.name || "", source: "manual", summary: segment,
      remark: isFresh ? last.remark || "" : "",
    });
  };

  if (req.body.clearRoom === true) {
    logRoomChange(tx.hotelRoomNumber, "");
    tx.hotelBookingId  = null;
    tx.hotelRoomNumber = "";
    tx.hotelGuestName  = "";
    await tx.save();
    return res.status(200).json({ success: true, status: 200, message: "Room tag removed successfully", data: tx });
  }

  const hotelBookingId = String(req.body.hotelBookingId || "").trim();
  if (!hotelBookingId) return next(new ErrorHandler("A hotel room/booking must be selected", 400));

  logRoomChange(tx.hotelRoomNumber, String(req.body.hotelRoomNumber || "").trim());
  tx.hotelBookingId  = hotelBookingId;
  tx.hotelRoomNumber = String(req.body.hotelRoomNumber || "").trim();
  tx.hotelGuestName  = String(req.body.hotelGuestName  || "").trim();
  // If this bill was posted to a room, it must be re-collected under the CORRECT room's
  // checkout — clearing settledViaHotel makes it collectable there again. A bill that was
  // already paid directly (postToRoom false, room only tagged for guest-account history) has
  // its payment status untouched — moving its room tag doesn't affect money already collected.
  if (tx.postToRoom) tx.settledViaHotel = false;
  await tx.save();

  res.status(200).json({ success: true, status: 200, message: "Room updated successfully", data: tx });
});

// Post-Print Bill Lockdown (2026-09-11, agent.md) — covers the case where a bill was checked out
// without "Print Final Bill" ever being clicked in ProcessPaymentDialog (finalBillPrinted still
// false), and is now being printed for the first time from the Billing Register. A one-way latch:
// never clears finalBillPrinted back to false. No stricter permission than viewing the register
// itself is needed — printing isn't the restricted action, editing is.
const markFinalBillPrinted = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (!tx.finalBillPrinted) {
    tx.finalBillPrinted = true;
    tx.finalBillPrintedAt = new Date();
    // Edit Log (2026-11-02, user request) — last lifecycle milestone, logged once (one-way latch
    // above means this only ever fires the first time).
    tx.editLog = tx.editLog || [];
    tx.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Final Bill printed" });
    await tx.save();
  }
  res.status(200).json({ success: true, status: 200, data: tx });
});

// Original/Duplicate Bill Watermark (2026-11-29, user request, Tenant.billCopyMarkEnabled) — fired
// fire-and-forget, AFTER a post-settlement print already happened client-side (the caller already
// read `tx.billCopyPrinted` BEFORE printing to decide ORIGINAL/DUPLICATE for THAT print — same
// pattern as markFinalBillPrinted above). A one-way latch: never clears back to false. Kept
// separate from markFinalBillPrinted on purpose (see billCopyPrinted's own schema comment) — same
// trigger points (immediate post-checkout receipt, "Reprint Final Bill", Billing Register reprint)
// but different semantics, so this must not piggyback on that other flag.
const markOrdersBillCopyPrinted = catchAsync(async (req, res) => {
  const ids = (Array.isArray(req.body.orderIds) ? req.body.orderIds : [])
    .map(String)
    .filter((id) => /^[0-9a-fA-F]{24}$/.test(id));
  if (ids.length) await Order.updateMany({ _id: { $in: ids } }, { $set: { billCopyPrinted: true } });
  res.status(200).json({ success: true, status: 200 });
});

const markBillCopyPrinted = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (!tx.billCopyPrinted) {
    tx.billCopyPrinted = true;
    await tx.save();
  }
  res.status(200).json({ success: true, status: 200, data: tx });
});

// Cancel/Void Bill (2026-08-09, agent.md) — until now, PosTransaction.status supported "void" as
// an enum value and every report/folio/checkout query already excluded it, but nothing in the app
// could ever actually set it — the only way to cancel a mis-posted or duplicate bill was a direct
// database edit. Reason is mandatory (not optional/toggle-gated like discountReasonMandatory) —
// voiding money that was already collected/posted always needs a recorded justification, no
// tenant-level opt-out. Deliberately does NOT touch the linked Order/KOT — voiding is a financial
// cancellation only, it does not "un-cook" or "un-serve" anything (agent.md session note).
const voidTransaction = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.status === "void") return next(new ErrorHandler("This bill is already voided", 400));
  // Security Access point 5 (agent.md, 2026-08-28) — see hotelBillingController.voidHotelTransaction
  // for the same rule: a bill with a filed GST e-invoice (IRN) cannot be voided while it's still
  // cancellable (same 24h NIC window cancelEinvoice above enforces, via EinvoiceRecord.generatedAt
  // — a real Date we set ourselves, not tx.einvoiceAckDate, NIC's raw ack-date STRING in an
  // unparseable format). Past that window, cancelEinvoice itself refuses and Cancel Bill is
  // deliberately still the fallback, so it's allowed through.
  if (tx.einvoiceStatus === "generated" && tx.irn) {
    const record = await EinvoiceRecord.findOne({ module: "restaurant", sourceId: tx._id, irn: tx.irn, status: "generated" });
    if (record && Date.now() - new Date(record.generatedAt).getTime() <= EINVOICE_CANCEL_WINDOW_MS) {
      return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be voided. Cancel the e-invoice first.", 400));
    }
  }

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — cancelling a printed bill is Company-Admin-
  // only, regardless of what the "bill-cancel-access" catalog grants another role.
  assertActionAllowed(tx, req, "cancel this bill");

  const reason = String(req.body.reason || "").trim();
  if (!reason) return next(new ErrorHandler("A reason is required to cancel a bill", 400));

  tx.status = "void";
  tx.voidReason = reason;
  tx.voidedBy = req.user?._id || null;
  tx.voidedAt = new Date();
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.voidHotelTransaction: voiding mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `Bill voided — ${reason}`);
  await tx.save();

  const populated = await PosTransaction.findById(tx._id).populate("voidedBy", "name email phone");

  res.status(200).json({ success: true, status: 200, message: "Bill cancelled successfully", data: populated });
});

// GST e-invoice (IRN) generation (2026-08-23, agent.md) — deliberately a manual, per-bill action
// (a "Generate E-Invoice" button), never automatic at checkout, so a GSP/NIC outage can never
// block a guest's checkout. Only ever applies to a B2B bill (buyer GSTIN captured) — a walk-in
// cash guest legally cannot receive an IRN at all (that's a separate B2C QR mandate, not built).
const EINVOICE_ORDER_POPULATE = [
  { path: "order", select: "items orderType", populate: { path: "items.menuItem", select: "hsn unit" } },
  { path: "orders", select: "items orderType", populate: { path: "items.menuItem", select: "hsn unit" } },
];

// No dedicated "buyer city" field exists anywhere in this app's company data today (GST auto-
// lookup and the Company Master both capture address/state/stateCode/pincode but never a
// separate city) — NIC's schema requires one (BuyerDtls.Loc) regardless. Best-effort: take the
// last comma-separated segment of the free-typed billing address as a city-shaped value, falling
// back to the state name. Flagged here rather than silently invented elsewhere: if NIC ever
// rejects a real invoice over this, the real fix is adding a proper city field to Company Master/
// PosTransaction, not improving this guess.
function guessCity(address, stateName) {
  const parts = String(address || "").split(",").map((s) => s.trim()).filter(Boolean);
  return parts[parts.length - 1] || stateName || "";
}

const generateEinvoice = catchAsync(async (req, res, next) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    return next(new ErrorHandler("E-invoice is not enabled for this company — turn it on in Super Admin first", 400));
  }

  // Credential re-entry gate (2026-09-07, user request) — a misclick on "Generate E-Invoice"
  // would otherwise instantly file a real government IRN with no confirmation step at all. Staff
  // must re-type the tenant's own stored e-invoice Username/Password (for whichever environment
  // is currently active) before generation proceeds. The client caches a successful entry for 1
  // hour so staff aren't re-prompted on every click (client/src/utils/einvoiceGate.js) — but the
  // actual verification MUST happen here, server-side: sending the real stored password to the
  // browser for a client-side comparison would violate this feature's own "secrets never leave
  // the server" rule (docs/WHITEBOOKS-EINVOICE-GUIDE.md §2).
  const activeCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== activeCreds.username || enteredPassword !== activeCreds.password) {
    return next(new ErrorHandler("Incorrect e-invoice User ID or Password", 401));
  }

  const tx = await PosTransaction.findById(req.params.id).populate(EINVOICE_ORDER_POPULATE);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.status === "void") return next(new ErrorHandler("Cannot generate an e-invoice for a voided bill", 400));
  if (tx.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill", 400));
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — generating an e-invoice for an already-
  // printed bill is Company-Admin-only, tightening past this route's default SUPER_ADMIN+MANAGER.
  assertActionAllowed(tx, req, "generate an e-invoice for this bill");

  // Guest/company auto-fetch for a room-posted bill (2026-09-11, agent.md) — a Post-to-Room bill
  // is created at the table/order stage, before anyone's asked for company/GSTIN, so these fields
  // can be blank on the PosTransaction even though the linked HotelBooking already has them on
  // file from check-in. Fill in (and persist) whatever's missing here before validating, same
  // fallback the Billing Register's display already applies (reportController.getBillingRegister)
  // — so a bill that LOOKS e-invoice-eligible in the register actually generates one too.
  if (tx.hotelBookingId && (!tx.gstin || !tx.companyName || !tx.billingState || !tx.billingStateCode || !tx.billingPincode)) {
    const linkedBooking = await HotelBooking.findById(tx.hotelBookingId)
      .select("phone companyName gstin companyAddress companyState companyStateCode companyPincode").lean();
    if (linkedBooking) {
      tx.customerPhone    = tx.customerPhone    || linkedBooking.phone            || "";
      tx.companyName      = tx.companyName      || linkedBooking.companyName      || "";
      tx.gstin            = tx.gstin            || linkedBooking.gstin            || "";
      tx.billingAddress   = tx.billingAddress   || linkedBooking.companyAddress   || "";
      tx.billingState     = tx.billingState     || linkedBooking.companyState     || "";
      tx.billingStateCode = tx.billingStateCode || linkedBooking.companyStateCode || "";
      tx.billingPincode   = tx.billingPincode   || linkedBooking.companyPincode   || "";
      await tx.save();
    }
  }

  const buyerGstin = String(tx.gstin || "").trim();
  if (!buyerGstin) {
    return next(new ErrorHandler("This bill has no customer GSTIN — e-invoice only applies to a B2B (GSTIN) bill", 400));
  }
  if (!tx.companyName?.trim()) return next(new ErrorHandler("This bill has no company name set", 400));
  if (!tx.billingState || !tx.billingStateCode || !tx.billingPincode) {
    return next(new ErrorHandler("This bill is missing the buyer's state/PIN — use GSTIN lookup or fill it in via Edit Bill first", 400));
  }

  const print = req.tenant.printConfig || {};
  if (!print.gstin || !print.stateCode || !print.pin || !print.address || !print.city) {
    return next(new ErrorHandler("This company's GST details are incomplete in Super Admin → Receipt Header", 400));
  }

  const menuDataById = await batchMenuData([tx]);
  const taxedItems = buildTaxedItems(tx, menuDataById, {
    gstRegistered: req.tenant.gstRegistered,
    vatRegistered: req.tenant.vatRegistered,
    openItemHsnCode: req.tenant.einvoiceConfig?.openItemHsnCode,
  });
  // E-invoicing is GST-only — a Bar/VAT line (liquor) sits outside the GST regime entirely (state
  // excise, not GST) and must never be reported to the GST e-invoice portal.
  const gstItems = taxedItems.filter((i) => i.taxType === "GST");
  if (!gstItems.length) {
    return next(new ErrorHandler("This bill has no GST-taxable items (e.g. a Bar/VAT-only bill) — nothing to e-invoice", 400));
  }

  // Two fully independent credential sets live on cfg.sandbox/cfg.production (2026-09-07) — only
  // whichever one cfg.environment currently selects is ever used, so switching environments never
  // needs re-entering the other set's Client ID/Secret/GSTIN.
  const active = cfg[cfg.environment] || {};
  const credentials = {
    environment: cfg.environment,
    clientId: active.clientId,
    clientSecret: active.clientSecret,
    username: active.username,
    password: active.password,
    gstin: active.gstin,
    email: active.email,
    // Captured LIVE from whichever PC/browser is actually clicking Generate right now (2026-09-08)
    // — not the static Super Admin field, kept only as a last-resort fallback. Same fix as
    // hotelBillingController.js/banquetController.js's credentialsFromEinvoiceConfig. req.ip
    // already resolves correctly through one reverse-proxy hop (app.js sets `trust proxy: 1`).
    ipAddress: req.ip || req.connection?.remoteAddress || active.ipAddress || "",
  };

  // Best-effort buyer city (2026-08-23) — no dedicated "buyer city" field exists anywhere in this
  // app (see guessCity()'s comment), but the SAME Whitebooks account already configured for
  // e-invoicing can look up the buyer's real registered locality by GSTIN. Never blocks or
  // overrides staff-entered data on failure — companyName/address/pincode/stateCode always come
  // from the bill itself either way; only `city` (which nothing else captures) is upgraded when
  // the lookup succeeds, and silently falls back to the address-guess otherwise.
  let buyerCity = guessCity(tx.billingAddress, tx.billingState);
  try {
    const lookup = await getProvider(cfg.provider).lookupGstn(buyerGstin, credentials);
    if (lookup.city) buyerCity = lookup.city;
  } catch {
    // Provider down, GSTIN not found, etc. — staff can still generate the e-invoice with the
    // guessed city; this is a data-quality upgrade, not a hard requirement.
  }

  // The invoice's SellerDtls.Gstin MUST be the exact GSTIN this Whitebooks account is registered
  // for (credentials.gstin — the active environment's own value, same one sent in every auth
  // header) — NOT the tenant's real business GSTIN on printConfig, which will only be the same
  // value once real production credentials for THIS business are configured. In sandbox,
  // Whitebooks only recognizes its own provisioned test GSTIN; sending printConfig.gstin instead
  // gets rejected as "invalid" (confirmed 2026-08-23 — a live Hotel test bill failed exactly this
  // way). Stcd is derived from credentials.gstin's own prefix (a GSTIN's state code is always its
  // own first 2 characters) rather than printConfig.stateCode, so the two can never drift out of
  // sync with each other.
  if (!credentials.gstin) {
    return next(new ErrorHandler("E-invoice GSTIN is not configured in Super Admin → GST E-Invoice", 400));
  }
  const sellerGstin = String(credentials.gstin).trim().toUpperCase();
  const sellerStateCode = sellerGstin.slice(0, 2);
  const sellerAddr = resolveSellerAddress(cfg.environment, print);

  let payload;
  try {
    payload = buildGenerateIrnPayload({
      seller: {
        gstin: sellerGstin,
        legalName: print.legalName || print.name,
        tradeName: print.name,
        address: sellerAddr.address,
        city: sellerAddr.city,
        pincode: sellerAddr.pincode,
        stateCode: sellerStateCode,
        phone: print.tel,
        email: print.email,
      },
      buyer: {
        gstin: buyerGstin,
        legalName: tx.companyName,
        address: tx.billingAddress || tx.companyName,
        city: buyerCity,
        pincode: tx.billingPincode,
        stateCode: tx.billingStateCode,
      },
      docNo: tx.billNo || tx.invoiceNumber,
      docDate: tx.paidAt,
      // discount/taxableValue (2026-08-23 fix, agent.md) — buildTaxedItems() now prorates each
      // item's taxable value by the bill's own discount instead of using the raw pre-discount
      // lineTotal; totalItemValue must be AssAmt (taxableValue) + tax, not TotAmt (lineTotal) + tax,
      // or a discounted bill's e-invoice would double-count the discount (once via a lower AssAmt/
      // tax, and again by never actually deducting it from TotItemVal).
      items: gstItems.map((i) => ({
        description: i.name,
        hsnCode: i.hsn,
        isService: true,
        qty: i.quantity,
        unit: i.unit || "OTH",
        unitPrice: i.rate,
        totalAmount: i.lineTotal,
        discount: i.discount,
        taxableValue: i.taxableValue,
        gstRate: i.gstRate,
        cgstAmount: i.cgstAmount,
        sgstAmount: i.sgstAmount,
        igstAmount: 0,
        totalItemValue: +(i.taxableValue + i.cgstAmount + i.sgstAmount).toFixed(2),
      })),
      totals: (() => {
        const taxableValue = +gstItems.reduce((s, i) => s + i.taxableValue, 0).toFixed(2);
        const cgstValue = +gstItems.reduce((s, i) => s + i.cgstAmount, 0).toFixed(2);
        const sgstValue = +gstItems.reduce((s, i) => s + i.sgstAmount, 0).toFixed(2);
        // Round-off to NIC (2026-09-11, agent.md bug fix) — the actual amount this bill was
        // invoiced/collected for (tx.totalPaid + tx.roundOff, same "true invoice total" Tally's
        // own netPayable already reports) is the authority, not the raw per-item sum above — that
        // sum can legitimately drift a paisa or two from it purely from independent per-item
        // rounding (verified across 4,287 real bills: this never changes what the customer paid,
        // only how many paise land in Round Off). Previously this field was never sent to NIC at
        // all, so TotInvVal silently reported the raw per-item sum instead of what was really
        // invoiced.
        //
        // Bar/VAT exclusion (2026-09-16, agent.md bug fix) — tx.totalPaid is the WHOLE bill,
        // including any Bar/VAT items, but gstItems (and therefore taxableValue/cgstValue/
        // sgstValue above) deliberately excludes them (this e-invoice is GST-only, see the
        // gstItems filter above — a Bar/VAT line is never e-invoiced). Without subtracting the
        // non-GST items' own amount here first, the entire Bar/VAT portion of the bill leaked into
        // "Round Off" instead of a paisa-level rounding delta, blowing past Whitebooks/NIC's
        // ±99.99 RndOffAmt limit on any mixed GST+Bar bill and rejecting IRN generation with
        // "[5002] The field Rounding off amount must be between -99.99 and 99.99" (confirmed live,
        // softynex-demo). Same fix shape already applied to Hotel's accommodation e-invoice
        // (hotelBillingController.js, 2026-09-15) for its own analogous "Other Services" leak.
        const nonGstTotal = +taxedItems
          .filter((i) => i.taxType !== "GST")
          .reduce((s, i) => s + i.taxableValue + i.taxAmount, 0)
          .toFixed(2);
        const trueInvoiceTotal = Math.round(billAmount(tx) - nonGstTotal);
        const roundOff = +(trueInvoiceTotal - taxableValue - cgstValue - sgstValue).toFixed(2);
        return {
          taxableValue,
          cgstValue,
          sgstValue,
          igstValue: 0,
          roundOff,
          totalInvoiceValue: trueInvoiceTotal,
        };
      })(),
    });
  } catch (err) {
    if (err instanceof EinvoiceValidationError) return next(new ErrorHandler(err.message, 400));
    throw err;
  }

  let result;
  try {
    result = await getProvider(cfg.provider).generateIRN(payload, credentials);
  } catch (err) {
    // Recorded as a "failed" ledger entry (not just a 4xx response) so a Super Admin can see a
    // history of failed attempts, not just the current unattempted state — the bill's own
    // einvoiceStatus stays "none" so the button remains available to retry.
    await EinvoiceRecord.create({
      module: "restaurant", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
      status: "failed", environment: cfg.environment, errorMessage: err.message,
      generatedBy: req.user?._id || null,
    });
    return next(new ErrorHandler(`E-invoice generation failed: ${err.message}`, 502));
  }

  const record = await EinvoiceRecord.create({
    module: "restaurant", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
    status: "generated", environment: cfg.environment,
    irn: result.irn, ackNo: result.ackNo, ackDate: result.ackDate,
    signedInvoice: result.signedInvoice, signedQrCode: result.signedQrCode,
    generatedBy: req.user?._id || null, generatedAt: new Date(),
  });

  tx.einvoiceStatus = "generated";
  tx.irn = result.irn;
  tx.einvoiceAckNo = result.ackNo;
  tx.einvoiceAckDate = result.ackDate;
  tx.einvoiceQrImage = await buildEinvoiceQrDataUri(result.signedQrCode);
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.generateEinvoice: mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice generated (IRN: ${result.irn})`);
  await tx.save();

  res.status(200).json({ success: true, status: 200, message: "E-invoice generated", data: record });
});

// NIC/GSP only allows IRN cancellation within 24 hours of generation, and only if no e-way bill
// was generated against it (e-way bill generation isn't built in this app, so that half of the
// check is moot). Past 24h, the internal bill can still be voided via the existing Cancel/Void
// Bill flow, but the GST-side correction must be a Credit Note filed on the GST portal directly —
// NIC does not support amending or cancelling an IRN after that window.
const EINVOICE_CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

const cancelEinvoice = catchAsync(async (req, res, next) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    return next(new ErrorHandler("E-invoice is not enabled for this company", 400));
  }

  // Credential re-entry gate (2026-09-07) — same as generateEinvoice above; extended to Cancel
  // too since reversing a filed GST record is just as consequential as filing one.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    return next(new ErrorHandler("Incorrect e-invoice User ID or Password", 401));
  }

  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.einvoiceStatus !== "generated" || !tx.irn) {
    return next(new ErrorHandler("This bill has no active e-invoice to cancel", 400));
  }

  const record = await EinvoiceRecord.findOne({ module: "restaurant", sourceId: tx._id, irn: tx.irn, status: "generated" });
  if (!record) return next(new ErrorHandler("E-invoice record not found", 404));

  if (Date.now() - new Date(record.generatedAt).getTime() > EINVOICE_CANCEL_WINDOW_MS) {
    return next(new ErrorHandler(
      "This e-invoice is more than 24 hours old — NIC no longer allows cancelling it here. File a Credit Note on the GST portal instead.",
      400
    ));
  }

  const reason = String(req.body.reason || "").trim();
  if (!reason) return next(new ErrorHandler("A reason is required to cancel an e-invoice", 400));

  // Same active-environment selection as generateEinvoice above (cfg.sandbox/cfg.production).
  const active = cfg[cfg.environment] || {};
  const credentials = {
    environment: cfg.environment,
    clientId: active.clientId,
    clientSecret: active.clientSecret,
    username: active.username,
    password: active.password,
    gstin: active.gstin,
    email: active.email,
    ipAddress: req.ip || req.connection?.remoteAddress || active.ipAddress || "",
  };

  try {
    // CnlRsn "1" = "Duplicate" — NIC's generic default reason code; CnlRem carries the actual
    // staff-typed reason (max 100 chars per NIC's schema, enforced in the adapter).
    await getProvider(cfg.provider).cancelIRN(tx.irn, "1", reason, credentials);
  } catch (err) {
    return next(new ErrorHandler(`E-invoice cancellation failed: ${err.message}`, 502));
  }

  record.status = "cancelled";
  record.cancelReason = reason;
  record.cancelledAt = new Date();
  record.cancelledBy = req.user?._id || null;
  await record.save();

  tx.einvoiceStatus = "cancelled";
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.cancelEinvoice: mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice cancelled — ${reason}`);
  await tx.save();

  res.status(200).json({ success: true, status: 200, message: "E-invoice cancelled", data: record });
});

// Split Bill "Print All" (2026-10-02) saves each printed split bill as a provisional row
// (PosTransaction.provisionalSplit). When the order is later closed WITHOUT those exact rows being
// finalized (the final split checkout reuses them by billNo; a normal single-bill checkout never
// does), any leftover provisional row would sit in the Billing Register as a phantom pending bill.
// A printed bill number can't silently disappear, so they are voided with a reason, not deleted.
// Best-effort — must never fail the checkout that already succeeded. A no-op when none exist.
async function voidStaleProvisionalSplitBills(orderIds, userId) {
  try {
    await PosTransaction.updateMany(
      { order: { $in: orderIds }, provisionalSplit: true, status: { $ne: "void" } },
      { $set: { status: "void", voidReason: "Split bill printed but not used at checkout", voidedAt: new Date(), voidedBy: userId || null } }
    );
  } catch (err) {
    console.error("[posController] voidStaleProvisionalSplitBills failed:", err.message);
  }
}

// The table's effective tax rate (tax / item total) from the same per-item rules checkout, Tally and
// GST reports use. Split Bill prints and saves with this one rate. Worked out over all the items
// before any discount, so it does not depend on which bills of the split are being sent.
async function splitTaxRateFor(req, orders, businessDate) {
  const gstRegistered = !!req.tenant?.gstRegistered;
  const vatRegistered = !!req.tenant?.vatRegistered;
  if (!gstRegistered && !vatRegistered) return 0;
  const liveOrders = orders.map((o) => ({ orderType: o.orderType, items: (o.items || []).filter((i) => i.status !== "cancelled") }));
  const rawTotal = liveOrders.reduce((sum, o) => sum + orderItemsRawTotal(o), 0);
  if (!(rawTotal > 0)) return 0;
  const pseudoTx = { orders: liveOrders, subtotal: rawTotal, businessDate };
  const items = buildTaxedItems(pseudoTx, await batchMenuData([pseudoTx]), {
    gstRegistered,
    vatRegistered,
    openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode,
  });
  return items.reduce((sum, it) => sum + (Number(it.taxAmount) || 0), 0) / rawTotal;
}

const getSplitTaxRate = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.query.orderId);
  if (!order) return next(new ErrorHandler("Order not found", 404));
  const siblings = order.table
    ? await Order.find({ table: order.table, _id: { $ne: order._id }, status: { $nin: ["completed", "cancelled"] } })
    : [];
  const rate = await splitTaxRateFor(req, [order, ...siblings], await getCurrentBusinessDate(req.tenant.tenantId));
  res.status(200).json({ success: true, status: 200, data: { rate } });
});

// The saved amounts of one bill of a Split Bill. bill.subtotal arrives before the discount.
function splitBillAmounts(bill, rate, paymentMethod) {
  const discountAmount = Number(bill.discountAmount) || 0;
  const subtotal = Math.round(Math.max(0, (Number(bill.subtotal) || 0) - discountAmount) * 100) / 100;
  const taxAmount = bill.includeTax === false ? 0 : Math.round(subtotal * rate * 100) / 100;
  const rawTotalPaid = Math.max(0, +(subtotal + taxAmount).toFixed(2));
  const isRoomDeferred = paymentMethod === "room";
  const totalPaid = isRoomDeferred ? rawTotalPaid : Math.round(rawTotalPaid);
  const roundOff = isRoomDeferred ? 0 : +(totalPaid - rawTotalPaid).toFixed(2);
  return { discountAmount, subtotal, taxAmount, rawTotalPaid, totalPaid, roundOff, isRoomDeferred };
}

// The payment rows of one bill paid with several methods. BTC and Post to Room are not allowed as a
// part: they stay whole-bill methods in a Split Bill.
function splitBillLegs(tenant, rawLegs, billTotal) {
  const ALLOWED = ["cash", "card", "upi", "banktransfer", "hoadvance"];
  const text = (value) => String(value || "").trim();
  const legs = (Array.isArray(rawLegs) ? rawLegs : []).map((p) => ({
    method: text(p.method).toLowerCase(),
    amount: Number(p.amount) || 0,
    bankName: text(p.bankName),
    utrId: text(p.utrId),
    upiTransactionId: text(p.upiTransactionId),
    upiApp: text(p.upiApp),
    cardNo: text(p.cardNo),
    cardUtrId: text(p.cardUtrId),
  }));
  if (legs.length < 2) return { error: "Split payment needs at least 2 amounts" };
  if (legs.some((p) => !ALLOWED.includes(p.method) || !(p.amount > 0))) return { error: "Invalid split payment" };
  const paid = legs.reduce((sum, p) => sum + p.amount, 0);
  if (Math.abs(paid - billTotal) >= 0.01) {
    return { error: `Split payment (Rs ${paid.toFixed(2)}) must equal the bill total (Rs ${billTotal.toFixed(2)})` };
  }
  return { legs, error: splitLegDetailsError(tenant, legs) };
}

// Split checkout — creates one PosTransaction per split bill, then closes the order
const splitCheckout = catchAsync(async (req, res, next) => {
  const { orderId, bills } = req.body;

  if (!orderId) return next(new ErrorHandler("orderId is required", 400));
  if (!Array.isArray(bills) || bills.length === 0) return next(new ErrorHandler("bills array is required", 400));

  const order = await Order.findById(orderId);
  if (!order || ["completed", "cancelled"].includes(order.status)) {
    return next(new ErrorHandler("Order not found or already closed", 404));
  }

  const VALID_PM = ["cash", "card", "upi", "wallet", "split", "btc", "check", "room", "banktransfer", "hoadvance"];

  let mergedTableNames = [];
  if (order.table) {
    const tbl = await RestaurantTable.findById(order.table).populate("mergedWith", "name").lean();
    mergedTableNames = (tbl?.mergedWith || []).map((t) => t.name).filter(Boolean);
  }

  // Multi-round fix (2026-11-12, agent.md bug fix) — a table can have MULTIPLE separate KOT
  // orders open at once (one per confirmed round). Fetched up-front (not just at close-time
  // further below) so every resulting split bill can be stamped with the FULL set of orders it
  // was actually split from, not just the single `order` this request named. Confirmed root
  // cause of SLGRES/26/4581-83 (Sinclairs, 2026-11-05): every split leg only ever got `order`
  // (one round) with `orders` left empty, so a leg whose real items lived on a DIFFERENT round
  // showed a completely different item on reprint (or nothing), forever, with no way to recover
  // which item was real — see getTxItems() in restaurantBillItems.js/reportController.js.
  const siblingOrders = order.table
    ? await Order.find({ table: order.table, _id: { $ne: order._id }, status: { $nin: ["completed", "cancelled"] } })
    : [];
  const allSplitOrders = [order, ...siblingOrders];
  const allSplitOrderIds = allSplitOrders.map((o) => o._id);

  // One blended split cannot tax food and liquor correctly, and they must not share a bill.
  if (separates(req) && order.table && (await hasBothParts(allSplitOrders))) {
    return next(new ErrorHandler("This table has food and liquor. Bill one of them first, then split what is left.", 400));
  }

  // Same duplicate-checkout guard as checkoutOrder (see its comment) — checked for every bill in
  // the batch up front, before any transaction in this split is created, so a double-submitted
  // split request fails cleanly instead of creating a partial/duplicate set of bills.
  //
  // Split Bill "Print All" (2026-10-02) — a printed split bill is saved immediately as a PROVISIONAL
  // row (provisional:true => paymentMethod "btc", order/table left open) so it shows in the Billing
  // Register, same idea as checkoutOrder's provisional Print Final Bill. The only existing bill this
  // guard lets through is one of THIS order's own provisional split rows; the later call (provisional
  // re-save or the real checkout) then updates that row in place instead of creating a duplicate.
  const isProvisional = req.body.provisional === true;
  const requestedBillNos = bills.map((b) => String(b.billNo || "").trim()).filter(Boolean);
  const reusableByBillNo = new Map();
  if (requestedBillNos.length) {
    const existingBills = await PosTransaction.find({ billNo: { $in: requestedBillNos }, status: { $ne: "void" } });
    for (const existingBill of existingBills) {
      const reusable = existingBill.provisionalSplit === true
        && existingBill.order && existingBill.order.toString() === order._id.toString();
      if (!reusable) {
        return next(new ErrorHandler("This bill has already been generated. Please refresh the table.", 409));
      }
      reusableByBillNo.set(existingBill.billNo, existingBill);
    }
  }

  // Checked before any bill is created, so a missing reason never leaves half a split saved.
  if (!isProvisional && req.tenant?.discountReasonMandatory
    && bills.some((b) => Number(b.discountAmount) > 0 && !String(b.discountReason || "").trim())) {
    return next(new ErrorHandler("Discount reason is required", 400));
  }

  // Payment reference details (2026-08-11) — saved per bill (cheque/bank transfer/UPI/card).
  // Since 2026-10-02 ALL of them are OPTIONAL for split bills (staff may mark a bill paid without
  // typing a cheque no./UTR/card no./transaction id) — this up-front validation of Cheque and Bank
  // Transfer fields was removed so the final split checkout no longer rejects empty details. Empty
  // values are stored as "" (PosTransaction has no required on any of these). The normal
  // (non-split) checkout and the Edit Bill path (updateTransactionInfo) are unchanged.

  const transactions = [];
  const businessDate = await getCurrentBusinessDate(req.tenant.tenantId);

  // Tax is never taken from the client: each bill is taxed at the table's server-side rate.
  const splitRate = await splitTaxRateFor(req, allSplitOrders, businessDate);

  // A bill paid with several methods: every one is checked before any bill is saved.
  const legsByBill = new Map();
  if (!isProvisional) {
    for (let i = 0; i < bills.length; i++) {
      const method = String(bills[i].paymentMethod || "").toLowerCase();
      if (req.tenant?.cardUpiDetailsMandatory) {
        if (method === "card" && !String(bills[i].cardDetails?.cardNo || "").trim()) {
          return next(new ErrorHandler(`Bill ${i + 1}: Card No. is required`, 400));
        }
        if (method === "upi" && !String(bills[i].upiDetails?.transactionId || "").trim()) {
          return next(new ErrorHandler(`Bill ${i + 1}: UPI Transaction ID is required`, 400));
        }
      }
      if (method !== "split") continue;
      const { totalPaid } = splitBillAmounts(bills[i], splitRate, "split");
      const { legs, error } = splitBillLegs(req.tenant, bills[i].splitPayments, totalPaid);
      if (error) return next(new ErrorHandler(`Bill ${i + 1}: ${error}`, 400));
      legsByBill.set(i, legs);
    }
  }

  for (let i = 0; i < bills.length; i++) {
    const bill = bills[i];
    const rawPm = String(bill.paymentMethod || "cash").toLowerCase().replace(/\s+/g, "");
    // A provisional save is always a pending "btc" row — the real method is chosen later and
    // written by the final call on this same row.
    const normalizedPm = isProvisional ? "btc" : (VALID_PM.includes(rawPm) ? rawPm : "cash");
    // bill.subtotal arrives before the discount. Saved the same way as a normal bill: subtotal is
    // after the discount, tax is on that amount, and a bill with tax switched off has none.
    const { discountAmount, subtotal, taxAmount, rawTotalPaid, totalPaid, roundOff, isRoomDeferred } =
      splitBillAmounts(bill, splitRate, normalizedPm);
    // Round-off (2026-10-31, agent.md) — same fix as checkoutOrder above. CGST/SGST/taxAmount
    // untouched; only what happens after tax is already calculated.
    const cd  = bill.chequeDetails || {};
    const bd  = bill.bankTransferDetails || {};
    const ud  = bill.upiDetails || {};
    const cdt = bill.cardDetails || {};
    // Bill number within the split (B1, B2, ...) — a provisional save only carries the bills just
    // printed, so the client sends each bill's own index; falls back to the loop position.
    const billIdx = Number.isInteger(bill.billIndex) && bill.billIndex >= 0 ? bill.billIndex : i;
    // Payment Date (2026-10-22, agent.md) — same reasoning as checkoutOrder's identical addition,
    // per-bill since each split bill can have its own method/date.
    const isDeferredPm = ["btc", "hoadvance", "room"].includes(normalizedPm);
    const paidAtOverride = (!isProvisional && !isDeferredPm && bill.paymentDate)
      ? istDayStart(String(bill.paymentDate))
      : null;

    // Item snapshot (2026-11-12, agent.md bug fix) — the client sends a real per-leg item
    // assignment ONLY for a "by items" split (bill.items, built from SplitBillDialog.jsx's
    // activeItemSplitBills). A "by people" split has no such assignment to snapshot (agent.md
    // §8 — absent, not fabricated), so this stays [] for those legs; getTxItems() then falls
    // back to the `orders` array just below, which — unlike before this fix — now lists EVERY
    // order this split came from, not just one.
    const billItemsSnapshot = Array.isArray(bill.items) && bill.items.length
      ? snapshotBillItems({ orders: [{ orderType: order.orderType || "dine-in", items: bill.items }] })
      : [];

    // invoiceNumber/businessDate are stamped once at first creation and never re-stamped on the
    // in-place update below (same convention as checkoutOrder's provisional update).
    const txFields = {
      order: order._id,
      // Multi-round fix (2026-11-12, agent.md bug fix) — see allSplitOrderIds' own comment above.
      orders: allSplitOrderIds,
      table: order.table || null,
      orderNo: `${order.orderNo}-B${billIdx + 1}`,
      tableCode: order.tableCode || "",
      billNo:         String(bill.billNo         || "").trim(),
      custName:       String(bill.custName       || "").trim(),
      customerPhone:  String(bill.customerPhone  || "").trim(),
      companyName:    String(bill.companyName    || "").trim(),
      gstin:          String(bill.gstin          || "").trim(),
      billingAddress: String(bill.billingAddress || "").trim(),
      billingState:     String(bill.billingState     || "").trim(),
      billingStateCode: String(bill.billingStateCode || "").trim(),
      billingPincode:   String(bill.billingPincode   || "").trim(),
      paymentMethod: normalizedPm,
      splitPayments: legsByBill.get(i) || [],
      subtotal,
      taxAmount,
      discountAmount,
      discountType: 'general',
      discountReason: discountAmount > 0 ? String(bill.discountReason || "").trim() : "",
      serviceCharge: 0,
      roundOff,
      totalPaid,
      items: billItemsSnapshot,
      settledBy: req.user?._id || null,
      mergedTableNames,
      notes: "",
      chequeDetails: normalizedPm === "check" ? { chequeNo: String(cd.chequeNo || "").trim(), chequeDate: String(cd.chequeDate || "").trim(), bankName: String(cd.bankName || "").trim() } : undefined,
      bankTransferDetails: normalizedPm === "banktransfer" ? { bankName: String(bd.bankName || "").trim(), utrId: String(bd.utrId || "").trim() } : undefined,
      upiDetails: normalizedPm === "upi" ? { transactionId: String(ud.transactionId || "").trim(), app: String(ud.app || "").trim() } : undefined,
      cardDetails: normalizedPm === "card" ? { cardNo: String(cdt.cardNo || "").trim(), utrId: String(cdt.utrId || "").trim() } : undefined,
      // Post to Room (2026-08-16) — same hotel-integration fields checkoutOrder already saves for
      // a normal (non-split) room-posted bill. Each split-bill entry here is its own whole
      // transaction (not a leg within one), so a room-tagged split bill defers its FULL amount —
      // same as checkoutOrder's plain (non-split-leg) Post to Room, not the partial-leg case.
      postToRoom:      normalizedPm === "room",
      hotelBookingId:  normalizedPm === "room" ? (bill.hotelBookingId || null) : null,
      hotelRoomNumber: normalizedPm === "room" ? String(bill.hotelRoomNumber || "").trim() : "",
      hotelGuestName:  normalizedPm === "room" ? String(bill.hotelGuestName  || "").trim() : "",
      roomPostAmount:  normalizedPm === "room" ? totalPaid : 0,
      provisionalSplit: isProvisional,
      // Event switch (2026-11-19) — every split leg belongs to the same original table order, so
      // each leg inherits that order's single isEvent flag (no per-leg override exists).
      isEvent: !!order.isEvent,
      channelType: order.channelType || "",
    };

    const existingProvisional = reusableByBillNo.get(txFields.billNo);
    let tx;
    if (existingProvisional) {
      existingProvisional.set(txFields);
      if (bill.billCopyPrinted === true) existingProvisional.billCopyPrinted = true;
      if (paidAtOverride) existingProvisional.paidAt = paidAtOverride;
      // Edit Log (2026-11-02, user request) — see checkoutOrder's identical provisional→final note.
      if (!isProvisional) {
        existingProvisional.editLog = existingProvisional.editLog || [];
        existingProvisional.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Payment collected" });
      }
      await existingProvisional.save();
      tx = existingProvisional;
    } else {
      tx = await PosTransaction.create({
        invoiceNumber: generateInvoiceNumber(),
        businessDate,
        // Original/Duplicate Bill Watermark (2026-11-29) — same reasoning as checkoutOrder's own
        // create(): a provisional split-bill row is only ever created right after that split's own
        // Print All/Print fired, so its first copy is already spent.
        billCopyPrinted: isProvisional || bill.billCopyPrinted === true,
        ...(paidAtOverride ? { paidAt: paidAtOverride } : {}),
        ...txFields,
        editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: buildCreateSummary({ ...txFields, businessDate }, BILL_EDIT_FIELDS) }],
      });
    }
    transactions.push(tx);
  }

  // Provisional call ends here — the split bills were only PRINTED, nothing is paid yet, so the order,
  // table and kitchen tickets must stay exactly as they are (same as checkoutOrder's provisional call).
  if (isProvisional) {
    return res.status(200).json({ success: true, status: 200, message: "Provisional split bills saved", data: transactions });
  }

  // Atomic — same reasoning as checkoutOrder's main payment path above; the per-bill
  // PosTransaction.create calls above stay outside the wrapper (each is its own atomic
  // single-document write), only the order-close + table-reset + KOT-cleanup that follows all of
  // them needs the multi-document guarantee.
  // Every other open order (KOT round) on this table is part of the same split bill — the client's
  // totals/By-Items list cover ALL confirmed KOTs of the table — so close them too, exactly like
  // checkoutOrder does for a normal bill. Before 2026-10-02 only `order` (the latest KOT) was closed,
  // leaving earlier KOT orders open on a table that had just been reset to Cleaning.
  // siblingOrders fetched up-front now (see allSplitOrders above) — reused here, not re-fetched.

  await withTenantTransaction(req, async (session) => {
    order.status = "completed";
    order.closedAt = new Date();
    await order.save({ session });

    for (const sibling of siblingOrders) {
      sibling.status = "completed";
      sibling.closedAt = new Date();
      await sibling.save({ session });
    }

    if (order.table) {
      await RestaurantTable.findByIdAndUpdate(order.table, {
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

    await KitchenTicket.deleteMany({ order: { $in: [order._id, ...siblingOrders.map((o) => o._id)] } }, { session });
  });

  // The rows finalized above were switched back to provisionalSplit:false, so any provisional row
  // still flagged for this order is a printed split bill that wasn't part of this checkout.
  await voidStaleProvisionalSplitBills([order._id], req.user?._id);

  res.status(201).json({
    success: true,
    status: 201,
    message: "Split order checked out successfully",
    data: transactions,
  });
});

// Standalone checkout — creates Order + PosTransaction for Take Away / Delivery (no table)
const standaloneCheckout = catchAsync(async (req, res, next) => {
  const {
    orderType,
    items,
    subtotal,
    // taxAmount deliberately NOT destructured here (agent.md §28.17, 2026-11-04) — it's always
    // recomputed below via buildTaxedItems(), never trusted from the client.
    discountAmount,
    serviceCharge,
    billNo,
    paymentMethod,
    splitPayments: rawSplit,
    custName,
    customerPhone,
    companyName,
    gstin,
    discountReason,
  } = req.body;

  // Discount Reason Mandatory (2026-08-06, agent.md) — same tenant-gated enforcement as
  // checkoutOrder above, for Take Away / Delivery / Bar / room-service-without-KOT bills placed
  // through the same ProcessPaymentDialog.jsx discount UI.
  if (String(req.body.paymentMethod || '').toLowerCase().replace(/\s+/g, '') === 'split') {
    const legError = splitLegDetailsError(req.tenant, req.body.splitPayments);
    if (legError) return next(new ErrorHandler(legError, 400));
  }
  if (req.tenant?.discountReasonMandatory && Number(discountAmount) > 0) {
    const dName   = String(custName || "").trim();
    const dPhone  = String(customerPhone || "").trim();
    const dReason = String(discountReason || "").trim();
    if (!dName || !dPhone || !dReason) {
      return next(new ErrorHandler("Guest Name, Phone Number and a Reason are required when a discount is applied.", 400));
    }
  }

  const validTypes = ['take-away', 'delivery', 'bar', 'room-service'];
  const normType = validTypes.includes(orderType) ? orderType : 'take-away';
  const typeCode = normType === 'take-away' ? 'TA' : normType === 'delivery' ? 'DL' : normType === 'room-service' ? 'RS' : 'BR';
  const typeName = normType === 'take-away' ? 'Take Away' : normType === 'delivery' ? 'Delivery' : normType === 'room-service' ? 'Room Service' : 'BAR';

  const orderNo = `${typeCode}-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

  const orderItems = (Array.isArray(items) ? items : []).map((item) => {
    const isUomItem = !!item.selectedUom;
    const isOpenItem = !!item.isOpenItem;
    const rawQty = Number(item.quantity) || 0;
    return {
      itemId:    String(item.itemId || item.id || ''),
      name:      String(item.name || 'Item'),
      shortName: String(item.shortName || '').trim(),
      quantity:  isUomItem ? Math.max(0.001, rawQty) : Math.max(1, rawQty || 1),
      unitPrice: Number(item.price || item.unitPrice) || 0,
      ...(isUomItem ? { selectedUom: item.selectedUom, uomFactor: Number(item.uomFactor) || 1 } : {}),
      ...(item.rateLabel ? { rateLabel: String(item.rateLabel).trim() } : {}),
      ...happyHourFields(item),
      status: 'served',
      isOpenItem,
      // Open Item — no MenuItem behind it, category is staff-typed-table-derived and trusted
      // only for these lines (see Order.js orderItemSchema / orderController.js buildItems()).
      category: isOpenItem ? String(item.category || '').trim() : '',
      // Print Station override (2026-08-10) — same isOpenItem-only trust boundary as category,
      // mirrors orderController.js buildItems()'s identical whitelist.
      kotStation: isOpenItem && mongoose.Types.ObjectId.isValid(item.kotStation) ? item.kotStation : null,
    };
  });

  // Client sends postDiscSubtotal (already net of discount) — same as the dine-in
  // checkoutOrder controller. Don't subtract discountAmount again on top of a subtotal
  // that's already net of it, or the discount gets applied twice.
  const clientSubtotal = subtotal != null ? Number(subtotal) : null;
  const rawSubtotal    = orderItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const finalSubtotal  = clientSubtotal != null ? clientSubtotal : rawSubtotal;
  // Authoritative tax (2026-11-04, agent.md §28.17 fix) — same reasoning/fix as checkoutOrder
  // above: never trust the client's own `taxAmount`, always recompute through the exact same
  // buildTaxedItems()/getItemTaxConfig() Tally/e-invoice/GST reports use, so a Take Away/
  // Delivery/Bar/Room-Service bill can never disagree with its own downstream exports.
  // businessDate hoisted up from further below (standaloneBusinessDate) — fetched once, reused
  // for both this tax calc and the actual PosTransaction.businessDate it gets saved with.
  const standaloneBusinessDate = await getCurrentBusinessDate(req.tenant.tenantId);
  const isGstRegisteredStandalone = !!(req.tenant?.gstRegistered);
  const isVatRegisteredStandalone = !!(req.tenant?.vatRegistered);
  const standaloneTaxPseudoTx = { orders: [{ orderType: normType, items: orderItems }], subtotal: finalSubtotal, businessDate: standaloneBusinessDate };
  const standaloneMenuDataById = await batchMenuData([standaloneTaxPseudoTx]);
  const standaloneTaxedItems = (isGstRegisteredStandalone || isVatRegisteredStandalone)
    ? buildTaxedItems(standaloneTaxPseudoTx, standaloneMenuDataById, {
        gstRegistered: isGstRegisteredStandalone,
        vatRegistered: isVatRegisteredStandalone,
        openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode,
      })
    : [];
  const finalTax       = +(standaloneTaxedItems.reduce((s, it) => s + (Number(it.taxAmount) || 0), 0)).toFixed(2);
  const finalDiscount  = Number(discountAmount) || 0;
  // Tenant-gated (Tenant.serviceChargeEnabled, brain.md §29) — see checkoutOrder's identical gate above.
  const finalSC        = req.tenant?.serviceChargeEnabled === false ? 0 : (Number(serviceCharge) || 0);
  const rawTotalPaid   = clientSubtotal != null
    ? Math.max(0, finalSubtotal + finalTax + finalSC)
    : Math.max(0, finalSubtotal + finalTax + finalSC - finalDiscount);
  // Round-off (2026-10-31, agent.md) — same fix as checkoutOrder above. CGST/SGST/taxAmount
  // untouched; only what happens after tax is already calculated.
  const isRoomDeferredStandalone = String(paymentMethod || 'cash').toLowerCase().replace(/\s+/g, '') === 'room';
  const totalPaid = isRoomDeferredStandalone
    ? rawTotalPaid
    : await roundedBillTotal(req, {
        items: orderItems,
        netSubtotal: clientSubtotal != null ? finalSubtotal : rawSubtotal - finalDiscount,
        serviceCharge: finalSC,
        businessDate: standaloneBusinessDate,
        rawTotal: rawTotalPaid,
      });
  const roundOff  = isRoomDeferredStandalone ? 0 : +(totalPaid - rawTotalPaid).toFixed(2);

  // Same duplicate-checkout guard as checkoutOrder (see its comment). Checked before creating
  // anything here, since standaloneCheckout creates a brand-new Order each call — a double-submit
  // wouldn't be caught by an "already completed" check the way it is for table-based checkout.
  const requestedBillNo = String(billNo || "").trim();
  if (requestedBillNo) {
    const existingBill = await PosTransaction.findOne({ billNo: requestedBillNo, status: { $ne: "void" } });
    if (existingBill) {
      return next(new ErrorHandler("This bill has already been generated. Please refresh.", 409));
    }
  }

  const standaloneOffer = await specialOfferFields(req, req.body.specialOffer, {
    today: standaloneBusinessDate,
    gross: rawSubtotal,
    discountAmount: finalDiscount,
  });
  if (standaloneOffer.error) return next(new ErrorHandler(standaloneOffer.error, 400));

  const order = await Order.create({
    orderNo,
    orderType: normType,
    tableCode: typeCode,
    tableName: typeName,
    guests: 1,
    items: orderItems,
    subtotal: finalSubtotal,
    taxAmount: finalTax,
    discountAmount: finalDiscount,
    totalAmount: totalPaid,
    status: 'completed',
    startedAt: new Date(),
    closedAt:  new Date(),
    kotPrinted: true,
    ...(/^[A-Za-z0-9_-]{8,64}$/.test(String(req.body.ticketDraftKey || "")) && { ticketDraftKey: String(req.body.ticketDraftKey) }),
    hotelRoomNumber: String(req.body.hotelRoomNumber || '').trim(),
    hotelGuestName:  String(req.body.hotelGuestName  || '').trim(),
    hotelBookingId:  req.body.hotelBookingId || null,
    isEvent: !!req.body.isEvent,
    channelType: String(req.body.channelType || "").trim(),
  });

  // A take-away / delivery / bar bill saved in one go: link the KOT / BOT already printed from the
  // cart, and write tickets for anything that was never printed.
  await syncOrderTicketsQuietly(req, order._id);

  const VALID_PM = ['cash', 'card', 'upi', 'wallet', 'split', 'btc', 'check', 'room', 'banktransfer', 'hoadvance', 'onaccount'];
  const rawPm = String(paymentMethod || 'cash').toLowerCase().replace(/\s+/g, '');
  const normPm = VALID_PM.includes(rawPm) ? rawPm : 'cash';

  // On Account / wallet ledger (2026-11-20, bar-shop) — same up-front validation as checkoutOrder
  // above, run before the Order/PosTransaction below are created. See resolveOnAccountKey's
  // comment and checkoutOrder's identical block for the full reasoning.
  const isOnAccountStandalone = normPm === 'onaccount';
  let onAccountKeyStandalone = '';
  let onAccountAmountTenderedStandalone = 0;
  let onAccountBalanceBeforeStandalone = 0;
  let onAccountBalanceAfterStandalone = 0;
  if (isOnAccountStandalone) {
    if (!req.tenant?.onAccountEnabled) {
      return next(new ErrorHandler("On Account payment is not enabled for this property", 403));
    }
    const onAccPhoneS = String(customerPhone || '').trim();
    const onAccCompanyS = String(companyName || '').trim();
    if (!onAccPhoneS && !onAccCompanyS) {
      return next(new ErrorHandler("Guest phone or Company name is required for On Account payment.", 400));
    }
    onAccountKeyStandalone = resolveOnAccountKey(onAccPhoneS, onAccCompanyS);
    onAccountAmountTenderedStandalone = Math.max(0, Number(req.body.onAccountTendered) || 0);
    const existingOnAccountS = await CustomerAccount.findOne({ accountKey: onAccountKeyStandalone }).lean();
    onAccountBalanceBeforeStandalone = existingOnAccountS?.balance || 0;
    onAccountBalanceAfterStandalone = +(onAccountBalanceBeforeStandalone + onAccountAmountTenderedStandalone - totalPaid).toFixed(2);
    if (onAccountBalanceAfterStandalone < 0) {
      return next(new ErrorHandler(`Insufficient On Account balance. Available ₹${+(onAccountBalanceBeforeStandalone + onAccountAmountTenderedStandalone).toFixed(2)}, bill ₹${totalPaid}.`, 400));
    }
  }

  const standaloneInvoiceNumber = generateInvoiceNumber();

  // Payment Date (2026-10-22, agent.md) — same reasoning as checkoutOrder's identical addition.
  const isDeferredPmStandalone = ["btc", "hoadvance", "room"].includes(normPm);
  const paidAtOverride = (!isDeferredPmStandalone && req.body.paymentDate)
    ? istDayStart(String(req.body.paymentDate))
    : null;

  // standaloneBusinessDate already resolved above, before the authoritative tax calc — reused
  // here instead of fetching it a second time.
  // Snapshot of BILL_EDIT_FIELDS' keys (2026-11-02, user request) — built once here so the
  // "Created" editLog entry below reflects exactly what's about to be saved.
  const standaloneCreateSnapshot = {
    custName:       String(custName          || '').trim(),
    customerPhone:  String(customerPhone     || '').trim(),
    companyName:    String(companyName       || '').trim(),
    gstin:          String(gstin             || '').trim(),
    billingAddress: String(req.body.billingAddress || '').trim(),
    billingState:     String(req.body.billingState     || '').trim(),
    billingStateCode: String(req.body.billingStateCode || '').trim(),
    billingPincode:   String(req.body.billingPincode   || '').trim(),
    businessDate: standaloneBusinessDate,
    paymentMethod: normPm,
  };

  const transaction = await PosTransaction.create({
    invoiceNumber: standaloneInvoiceNumber,
    businessDate: standaloneBusinessDate,
    ...(paidAtOverride ? { paidAt: paidAtOverride } : {}),
    order: order._id,
    orderNo,
    tableCode: typeCode,
    billNo:         String(billNo            || '').trim(),
    custName:       standaloneCreateSnapshot.custName,
    customerPhone:  standaloneCreateSnapshot.customerPhone,
    companyName:    standaloneCreateSnapshot.companyName,
    gstin:          standaloneCreateSnapshot.gstin,
    billingAddress: standaloneCreateSnapshot.billingAddress,
    billingState:     standaloneCreateSnapshot.billingState,
    billingStateCode: standaloneCreateSnapshot.billingStateCode,
    billingPincode:   standaloneCreateSnapshot.billingPincode,
    paymentMethod: normPm,
    splitPayments: normPm === 'split'
      ? (Array.isArray(rawSplit) ? rawSplit.map((p) => ({
          method: String(p.method || '').toLowerCase(),
          amount: Number(p.amount) || 0,
          upiTransactionId: String(p.upiTransactionId || '').trim(),
          upiApp:           String(p.upiApp || '').trim(),
          cardNo:           String(p.cardNo || '').trim(),
          cardUtrId:        String(p.cardUtrId || '').trim(),
        })) : [])
      : [],
    subtotal:      finalSubtotal,
    taxAmount:     finalTax,
    discountAmount: finalDiscount,
    discountType: finalDiscount > 0 ? (['general','staff','promotional'].includes(req.body.discountType) ? req.body.discountType : 'general') : 'general',
    discountReason: finalDiscount > 0 ? String(discountReason || "").trim() : "",
    serviceCharge:  finalSC,
    roundOff,
    totalPaid,
    settledBy: req.user?._id || null,
    postToRoom:      !!(req.body.postToRoom),
    hotelBookingId:  req.body.hotelBookingId  || null,
    hotelRoomNumber: String(req.body.hotelRoomNumber || '').trim(),
    hotelGuestName:  String(req.body.hotelGuestName  || '').trim(),
    roomPostAmount:  Number(req.body.roomPostAmount) || 0,
    bankTransferDetails: req.body.bankTransferDetails || {},
    upiDetails:  req.body.upiDetails  || {},
    cardDetails: req.body.cardDetails || {},
    isEvent: !!req.body.isEvent,
    channelType: String(req.body.channelType || "").trim(),
    onAccountDetails: isOnAccountStandalone
      ? { amountTendered: onAccountAmountTenderedStandalone, balanceBefore: onAccountBalanceBeforeStandalone, balanceAfter: onAccountBalanceAfterStandalone }
      : { amountTendered: 0, balanceBefore: 0, balanceAfter: 0 },
    billCopyPrinted: req.body.billCopyPrinted === true,
    editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: buildCreateSummary(standaloneCreateSnapshot, BILL_EDIT_FIELDS) }],
  });

  // On Account ledger write (2026-11-20) — see checkoutOrder's identical block for reasoning.
  if (isOnAccountStandalone) {
    await CustomerAccount.findOneAndUpdate(
      { accountKey: onAccountKeyStandalone },
      {
        $set: { balance: onAccountBalanceAfterStandalone, name: standaloneCreateSnapshot.custName, phone: standaloneCreateSnapshot.customerPhone, companyName: standaloneCreateSnapshot.companyName },
        $push: { transactions: { amountTendered: onAccountAmountTenderedStandalone, billAmount: totalPaid, balanceAfter: onAccountBalanceAfterStandalone, posTransactionId: transaction._id, billNo: transaction.billNo, by: req.user?._id || null } },
        $setOnInsert: { accountKey: onAccountKeyStandalone },
      },
      { upsert: true }
    );
  }

  res.status(201).json({
    success: true,
    status:  201,
    message: 'Standalone order checked out successfully',
    data:    transaction,
  });
});

// Returns the next bill number for the current financial year, e.g. SO/26-27/001
// The counter is stored in MongoDB so all devices share the same sequence.
// ?isBar=true (2026-08-01, brain.md §28.12) — routes to a completely separate counter/prefix
// when the tenant has opted into a separate Bar bill sequence (numberingConfig.
// separateBarBillSequence). "Bar" here is a table-level concept (RestaurantTable.isBar), decided
// by the caller (ProcessPaymentDialog.jsx already has the table in scope) — this endpoint just
// trusts the flag, same as every other query param here. Every tenant that hasn't opted in gets
// byte-identical behavior to before this param existed, regardless of what the caller sends.
// Draws the next bill number (atomic counter). Shared by the Bill No. endpoint below and by
// onlineOrderController.js, which settles an online order in one step.
async function drawBillNo(req, isBar = false) {
  const now = new Date();
  const month = now.getMonth() + 1;           // 1-12
  const year  = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  // fyFormat (brain.md §28.6) — "full" ("26-27"), "short" ("26") or "none" (no year segment,
  // plain {prefix}/{seq} off the timeless counter), defaults to "full" (the pre-existing
  // hardcoded format). Shared across every document type, Bar bill included.
  const fyFormat = req.tenant?.numberingConfig?.fyFormat;
  const fyLabel = buildFyLabel(fyStart, fyFormat);

  const isBarBill = isBar === true && !!req.tenant?.numberingConfig?.separateBarBillSequence;
  const docId = fyCounterId(isBarBill ? "barbill" : "bill", fyStart, fyFormat);

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  // Per-tenant prefix (brain.md §28) — defaults to "SO", the hardcoded value every tenant had
  // before this was configurable, so a tenant with no numberingConfig on file is unaffected.
  const prefix = isBarBill
    ? (String(req.tenant?.numberingConfig?.barBillPrefix || '').trim() || 'BAR')
    : (String(req.tenant?.numberingConfig?.restaurantBillPrefix || '').trim() || 'SO');
  return joinDocNo(prefix, fyLabel, String(doc.seq).padStart(3, '0'));
}

const getNextBillNo = catchAsync(async (req, res) => {
  const billNo = await drawBillNo(req, String(req.query.isBar) === 'true');
  res.status(200).json({ success: true, billNo });
});

const uploadChequeImage = catchAsync(async (req, res, next) => {
  if (!req.file) return next(new ErrorHandler("No file uploaded", 400));
  const url = `${req.protocol}://${req.get("host")}/uploads/cheque/${req.file.filename}`;
  res.status(200).json({ success: true, status: 200, url });
});

// GET /pos/company-lookup?gstin=...&phone=...
// Auto-fill for the restaurant bill's "Company Bill" section (2026-07-28) — as a company GSTIN
// and/or phone are typed, look up the most recent past bill billed to a matching company so
// staff don't have to retype its name/billing address every time the same company bills again.
// Neither param is required to search — either one alone matches. GSTIN is the more authoritative
// identifier (unique per company), so it's tried first; phone is only used as a fallback when no
// GSTIN match is found (a phone number is a weaker signal — it could be a different person calling
// in for a different company).
const getCompanyLookup = catchAsync(async (req, res) => {
  const gstin = String(req.query.gstin || "").trim().toUpperCase();
  const phone = String(req.query.phone || "").trim();
  if (!gstin && !phone) return res.status(200).json({ success: true, found: false });

  const baseFilter = { companyName: { $ne: "" }, status: { $ne: "void" } };
  const SELECT_FIELDS = "companyName gstin billingAddress billingState billingStateCode billingPincode";
  let tx = gstin
    ? await PosTransaction.findOne({ ...baseFilter, gstin }).sort({ paidAt: -1 })
      .select(SELECT_FIELDS)
    : null;
  if (!tx && phone) {
    tx = await PosTransaction.findOne({ ...baseFilter, customerPhone: phone }).sort({ paidAt: -1 })
      .select(SELECT_FIELDS);
  }
  if (!tx) return res.status(200).json({ success: true, found: false });

  res.status(200).json({
    success: true,
    found: true,
    companyName: tx.companyName,
    gstin: tx.gstin,
    billingAddress: tx.billingAddress,
    billingState: tx.billingState,
    billingStateCode: tx.billingStateCode,
    billingPincode: tx.billingPincode,
  });
});

// On Account balance lookup (2026-11-20, bar-shop) — ProcessPaymentDialog.jsx calls this when
// staff fill in a guest phone/company for the "On Account" payment method, to show the current
// balance before confirming. Read-only; never creates an account — a guest with no On Account
// history simply shows a zero balance (agent.md §8: absent, not fabricated).
const lookupCustomerAccount = catchAsync(async (req, res) => {
  const phone = String(req.query.phone || "").trim();
  const companyName = String(req.query.companyName || "").trim();
  if (!phone && !companyName) return res.status(200).json({ success: true, found: false, balance: 0 });

  const accountKey = resolveOnAccountKey(phone, companyName);
  const account = await CustomerAccount.findOne({ accountKey }).lean();
  res.status(200).json({
    success: true,
    found: !!account,
    balance: account?.balance || 0,
    name: account?.name || "",
  });
});

const sendTransactionWhatsapp = catchAsync(async (req, res, next) => {
  if (!req.tenant?.whatsappBillEnabled) return next(new ErrorHandler('WhatsApp bill sending is not enabled for this company', 403));
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler('Transaction not found', 404));
  if (!tx.customerPhone) return next(new ErrorHandler('No phone number on this bill', 400));

  const apiKey = await getTenantWhatsappApiKey(req.tenantDB);
  if (!apiKey) return next(new ErrorHandler('No WhatsApp API key configured for this company', 400));

  await sendBillWhatsapp({
    tenant:           req.tenant,
    tenantName:       req.tenant.name,
    billNo:           tx.billNo,
    orderNo:          tx.orderNo,
    custName:         tx.custName,
    customerPhone:    tx.customerPhone,
    tableCode:        tx.tableCode,
    companyName:      tx.companyName,
    gstin:            tx.gstin,
    billingAddress:   tx.billingAddress,
    billingState:     tx.billingState,
    billingStateCode: tx.billingStateCode,
    billingPincode:   tx.billingPincode,
    billDate:         tx.paidAt,
    // Round-off fix (2026-10-31) — totalPaid alone is the raw pre-round-off amount; the client
    // actually paid totalPaid+roundOff, same figure the printed bill shows.
    totalPaid:      billAmount(tx),
    roundOff:       tx.roundOff,
    subtotal:       tx.subtotal,
    taxAmount:      tx.taxAmount,
    discountAmount: tx.discountAmount,
    discountType:   tx.discountType,
    specialOffer:   tx.specialOffer,
    paymentMethod:  tx.paymentMethod,
    upiDetails:           tx.upiDetails,
    cardDetails:          tx.cardDetails,
    bankTransferDetails:  tx.bankTransferDetails,
    items:          tx.items,
  }, tx.customerPhone, apiKey);

  res.status(200).json({ success: true, status: 200, message: 'Bill sent via WhatsApp' });
});

const sendTransactionEmail = catchAsync(async (req, res, next) => {
  const { email } = req.body;
  if (!email || !String(email).includes('@')) return next(new ErrorHandler('A valid email address is required', 400));
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler('Transaction not found', 404));

  const smtp = await getTenantSmtpConfig(req.tenantDB);
  if (!smtp?.smtpHost || !smtp?.smtpUser || !smtp?.smtpPass) {
    return next(new ErrorHandler('No SMTP configured for this company', 400));
  }

  await sendBillByEmail({
    tenant:           req.tenant,
    tenantName:       req.tenant.name,
    billNo:           tx.billNo,
    orderNo:          tx.orderNo,
    custName:         tx.custName,
    customerPhone:    tx.customerPhone,
    tableCode:        tx.tableCode,
    companyName:      tx.companyName,
    gstin:            tx.gstin,
    billingAddress:   tx.billingAddress,
    billingState:     tx.billingState,
    billingStateCode: tx.billingStateCode,
    billingPincode:   tx.billingPincode,
    billDate:         tx.paidAt,
    // Round-off fix (2026-10-31) — same as sendTransactionWhatsapp above.
    totalPaid:      billAmount(tx),
    roundOff:       tx.roundOff,
    subtotal:       tx.subtotal,
    taxAmount:      tx.taxAmount,
    discountAmount: tx.discountAmount,
    discountType:   tx.discountType,
    specialOffer:   tx.specialOffer,
    paymentMethod:  tx.paymentMethod,
    upiDetails:           tx.upiDetails,
    cardDetails:          tx.cardDetails,
    bankTransferDetails:  tx.bankTransferDetails,
    items:          tx.items,
  }, email, smtp);

  res.status(200).json({ success: true, status: 200, message: 'Bill sent via Email' });
});

// Receipt Collection Register — sync the parent BTC HotelTransaction's stored balanceDue
// (2026-11-03, agent.md, user-confirmed logic) — mirrors the identical helper in
// hotelBillingController.js (collectOtherServicePartialPayment/collectBanquetPartialPayment use
// the same logic there; duplicated here rather than cross-required to avoid a circular
// controller-to-controller require). See that file's copy for the full rationale: the parent
// room/FO HotelTransaction's balanceDue is stamped once at BTC checkout to the FULL combined
// total and must drop by exactly what's collected here, and this bill's id must be pulled out of
// pendingRestaurantBillIds so settleHotelTransaction doesn't try to re-settle it later.
async function syncParentBtcBalance(hotelBookingId, billId, pendingArrayField, amountCollected) {
  if (!hotelBookingId) return;
  const parent = await HotelTransaction.findOne({
    booking: hotelBookingId,
    status: "settlement_pending",
    [pendingArrayField]: billId,
  });
  if (!parent) return;
  const newBalance = Math.max(0, Math.round(((Number(parent.balanceDue) || 0) - amountCollected) * 100) / 100);
  await HotelTransaction.updateOne(
    { _id: parent._id },
    { $set: { balanceDue: newBalance }, $pull: { [pendingArrayField]: billId } }
  );
}

// Receipt Collection Register — Partial Payment (2026-11-03, agent.md) — lets a postToRoom
// restaurant bill be collected in pieces across different days, independent of the rest of its
// hotel folio and of any Day End lock on the folio's day (deliberately NO businessDate/Day-End
// lock check here, unlike settleTransaction above — this is a standalone bypass by design, not a
// substitute for settleTransaction's full-settlement flow). businessDate is never touched. Each
// call pushes one dated leg to partialReceipts; roomSettledAt/btcSettledAt only get stamped (and
// settledViaHotel flipped) on the leg that brings the running total to the bill's full due, so
// every existing "Due" query elsewhere needs zero changes for a bill fully paid this way.
const collectPartialPayment = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id);
  if (!tx) return next(new ErrorHandler("Transaction not found", 404));
  if (tx.status === "void") return next(new ErrorHandler("Cannot collect payment on a voided bill", 400));

  const amount = Number(req.body.amount);
  if (!(amount > 0)) return next(new ErrorHandler("Receipt amount must be greater than 0", 400));

  const mode = String(req.body.mode || "").toLowerCase().trim();
  if (!mode) return next(new ErrorHandler("Payment mode is required", 400));

  const billTotal = Number(tx.roomPostAmount) || billAmount(tx);
  const alreadyCollected = (tx.partialReceipts || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const remainingDue = Math.round((billTotal - alreadyCollected) * 100) / 100;
  if (amount > remainingDue + 0.5) {
    return next(new ErrorHandler(`Receipt amount (₹${amount}) exceeds remaining due (₹${remainingDue})`, 400));
  }

  const receiptDate = req.body.receiptDate ? istDayStart(String(req.body.receiptDate)) : new Date();
  const leg = {
    amount,
    mode,
    receiptDate,
    receivedBy: req.user?._id || null,
    notes: String(req.body.notes || "").trim(),
    createdAt: new Date(),
  };

  const runningTotal = alreadyCollected + amount;
  const isFullyPaid = runningTotal >= remainingDue + alreadyCollected - 0.5 && runningTotal >= billTotal - 0.5;

  tx.partialReceipts.push(leg);
  if (isFullyPaid) {
    tx.settledViaHotel = true;
    if (mode === "btc") tx.btcSettledAt = receiptDate;
    else tx.roomSettledAt = receiptDate;
  }
  // Edit Log (2026-11-03) — same audit-trail convention as every other manual bill action in this
  // file (see BILL_EDIT_FIELDS usage above); a Receipt Collection Register action was silently
  // invisible to the Edit Log viewer otherwise.
  tx.editLog = tx.editLog || [];
  tx.editLog.push({
    at: new Date(), by: req.user?.name || "", source: "manual",
    summary: `Receipt Collection: ₹${amount} (${mode}) collected${isFullyPaid ? " — bill fully settled" : ""}`,
  });
  await tx.save();
  if (isFullyPaid) {
    await syncParentBtcBalance(tx.hotelBookingId, tx._id, "pendingRestaurantBillIds", amount);
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: isFullyPaid ? "Bill fully settled" : "Partial payment collected",
    data: { remainingDue: Math.round((billTotal - runningTotal) * 100) / 100, isFullyPaid },
  });
});

module.exports = {
  separateTableBills,
  checkoutOrder,
  splitCheckout,
  standaloneCheckout,
  getNextBillNo,
  drawBillNo,
  getTransactions,
  getTransactionById,
  getPosSummary,
  settleTransaction,
  collectPartialPayment,
  updateTransactionInfo,
  retagTransactionRoom,
  voidTransaction,
  uploadChequeImage,
  getCompanyLookup,
  lookupCustomerAccount,
  generateEinvoice,
  cancelEinvoice,
  markFinalBillPrinted,
  markBillCopyPrinted,
  markOrdersBillCopyPrinted,
  getSplitTaxRate,
  sendTransactionWhatsapp,
  sendTransactionEmail,
};
