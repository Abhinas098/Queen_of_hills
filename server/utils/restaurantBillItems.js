// Shared per-item HSN/GST-VAT reconstruction for a restaurant PosTransaction (2026-08-23) —
// extracted out of tallyController.js's mapTransaction(), which had this logic as private,
// unexported helpers. Now used by BOTH the Tally sync export and the e-invoice (IRN) generation
// endpoint (posController.js), so it lives here once instead of being duplicated a second time.
const MenuItem = require("../models/MenuItem");

// Normalize unit casing at the API layer so DB variations ("nos","NOS","Nos") all return the
// same value.
const normalizeUnit = (u) => (u || "nos").trim().toLowerCase();

// A checkout can include several confirmed orders/KOTs billed together — `tx.orders` carries all
// of them; `tx.order` is kept only as a single-order fallback for transactions created before that
// field existed. Each item is tagged with its parent order's orderType so callers can derive the
// correct GST/VAT rate per line — a merged checkout (e.g. dine-in + bar) can carry two different
// rates in one bill.
//
// Bug fix (2026-09-12, agent.md) — `{ ...i, ... }` only copies an object's OWN enumerable
// properties. A Mongoose subdocument's actual schema fields (itemId, menuItem, name, quantity...)
// are exposed via getters on its PROTOTYPE, not as own properties — its own enumerable keys are
// internal bookkeeping (`_doc`, `$__`, `__parentArray`, ...). Spreading one straight into a plain
// object therefore silently produced an item with none of its real fields (menuItem/itemId both
// undefined), which `batchMenuData` then couldn't resolve to any MenuItem at all — HSN, unit,
// quantity, rate all came out blank/zero for every line, regardless of what the MenuItem's own HSN
// actually was. This never affected `tallyController.js`'s use of this same helper because it
// always `.lean()`s its query first (making `i` a plain object, where spread is safe) — but
// `posController.generateEinvoice` populates WITHOUT `.lean()` (it needs `tx.save()` a few lines
// earlier for the room-booking auto-fetch), so this hit every real e-invoice generation attempt,
// confirmed live against SLGRES/26/078 (softynex-demo): `getTxItems` returned Mongoose-internal
// junk instead of `{ itemId, menuItem: { hsn }, ... }`, so `batchMenuData` came back `{}` and
// EVERY item showed hsn: "" — indistinguishable from a real missing-HSN item, which is exactly
// why re-adding the HSN on the menu item never fixed anything. `.toObject()` (falls back to the
// value itself when already plain, e.g. Tally's lean rows) converts a subdocument to a real plain
// object first, keeping its populated `menuItem` intact — same fix shape as `.lean()`, applied
// defensively here so every current AND future caller is safe regardless of whether it remembers
// to `.lean()` its own query.
function getTxItems(tx) {
  // Item snapshot (2026-11-12, agent.md bug fix) — a PosTransaction's own frozen `items` (set at
  // checkout, see posController.js) is authoritative whenever present. Only a bill that predates
  // this field, or a "by people" split leg with no real item-level assignment, falls through to
  // the live-order read below.
  if (Array.isArray(tx.items) && tx.items.length) {
    return tx.items.map((i) => (typeof i.toObject === "function" ? i.toObject() : i));
  }
  const orderDocs = (tx.orders && tx.orders.length ? tx.orders : [tx.order]).filter(Boolean);
  return orderDocs.flatMap((o) => (o.items || []).map((i) => {
    const plain = typeof i.toObject === "function" ? i.toObject() : i;
    return { ...plain, _orderType: o.orderType || "dine-in" };
  }));
}

// Same rate table as OrderPanel.jsx/BillReceiptDialog.jsx/RestaurantTablesPOSModule.jsx/
// ProcessPaymentDialog.jsx's getOrderTaxConfig — a Bar item is VAT (no CGST/SGST split),
// everything else is GST split 50/50 as CGST/SGST. Gated on the tenant's registration flags so an
// unregistered tenant's items carry no rate at all (agent.md §8 — absent, not zeroed).
// Takes `isBar` (per-ITEM), not an order-level orderType — see buildTaxedItems' isBarLine() for why.
//
// Stock Group rate — `groupRate` is resolved from the item's own MenuItem.stockGroup as of the
// bill's businessDate (resolveStockGroupRate below). Its taxType decides GST (split) or VAT, and
// the tenant's registration switch is still the ceiling. With no rate: food has 0% GST (changed
// 2026-12-03, applies to every bill that is recomputed), a bar item keeps VAT 10%.
function getItemTaxConfig(isBar, gstRegistered, vatRegistered, groupRate) {
  if (groupRate) {
    const registered = groupRate.taxType === "VAT" ? vatRegistered : gstRegistered;
    return registered ? { rate: groupRate.rate / 100, type: groupRate.taxType } : { rate: 0, type: null };
  }
  if (isBar) {
    return vatRegistered ? { rate: 0.1, type: "VAT" } : { rate: 0, type: null };
  }
  // Food GST comes only from a Stock Group; without one it is 0.
  return gstRegistered ? { rate: 0, type: "GST" } : { rate: 0, type: null };
}

// Resolve a MenuItem's assigned Stock Group to { rate (%), taxType, hsn } as of the bill's own
// businessDate (never "now" — an old bill must keep taxing at whatever rate was in force on ITS
// date even if the group's rate has since changed). Returns null when unassigned or when the
// group has no rate dated on/before asOfDate (new group whose first rate is still in the future).
function resolveStockGroupRate(stockGroup, asOfDate) {
  if (!stockGroup || typeof stockGroup !== "object" || !Array.isArray(stockGroup.rateHistory) || !stockGroup.rateHistory.length) {
    return null;
  }
  const asOf = asOfDate ? new Date(asOfDate).getTime() : Date.now();
  const applicable = stockGroup.rateHistory
    .filter((r) => new Date(r.effectiveFrom).getTime() <= asOf)
    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))[0];
  if (!applicable) return null;
  return { rate: Number(applicable.rate) || 0, taxType: stockGroup.taxType === "VAT" ? "VAT" : "GST", hsn: stockGroup.hsn || "" };
}

// Resolve HSN + unit + category for every menu-catalog item referenced (deleted items etc. are
// simply absent from the result, callers already fall back to "").
// Category is ALWAYS fetched fresh here, regardless of whether the caller's own populate already
// hydrated `menuItem` — tallyController.js's POPULATE_ORDER and posController.js's
// EINVOICE_ORDER_POPULATE both only `select: "hsn unit"`, never category, so a populated
// `i.menuItem` alone is never enough to classify Bar vs GST (see the 2026-08-23 fix below).
async function batchMenuData(transactions) {
  const ids = new Set();
  transactions.forEach((tx) => {
    getTxItems(tx).forEach((i) => {
      const populated = i.menuItem && typeof i.menuItem === "object";
      const id = populated ? String(i.menuItem._id) : String(i.itemId || "");
      if (id && /^[0-9a-fA-F]{24}$/.test(id)) ids.add(id);
    });
  });
  if (!ids.size) return {};
  const items = await MenuItem.find({ _id: { $in: [...ids] } })
    .select("hsn unit category stockGroup")
    .populate({ path: "stockGroup", select: "name hsn taxType rateHistory active" })
    .lean();
  return Object.fromEntries(items.map((m) => [String(m._id), {
    hsn: m.hsn || "", unit: normalizeUnit(m.unit), category: m.category || "",
    stockGroup: (m.stockGroup && m.stockGroup.active !== false) ? m.stockGroup : null,
  }]));
}

// Bar-vs-GST classification (fixed 2026-08-23, agent.md) — this used to check the parent ORDER's
// orderType (`i._orderType === "bar"`), so a Bar item ordered via room-service/dine-in/takeaway
// (any orderType other than a dedicated "bar" ticket) was silently taxed as GST instead of VAT —
// confirmed live on softynex-demo (vatRegistered: false): a room-service beer/budwiser bill showed
// CGST+SGST instead of the correct zero tax. Same root cause, and same fix, as the 2026-08-13 bug
// in RoomServicePendingPanel.jsx/ProcessPaymentDialog.jsx's isBarItem() — orderController.js
// deliberately blanks `item.category` server-side for every real catalog item (a trust-boundary
// measure — only an Open Item's client-sent category is trusted), so category must be resolved
// live off the menu catalog by itemId, not read off the order/item as stored. A single order can
// freely mix food and bar items, so this must be a per-ITEM check, never an order-level one.
function isBarLine(item, menuData) {
  const category = String(item.category || menuData.category || "").toLowerCase();
  return category.includes("bar");
}

// Per-item HSN + GST/VAT breakup for one transaction, given pre-fetched menu data (batchMenuData)
// and the tenant's registration flags. Shape matches what tallyController.js's mapTransaction()
// already produced inline — kept identical so extracting this changes nothing for Tally export.
//
// Discount pro-ration (2026-08-23 fix, agent.md) — this used to compute each item's tax straight
// off its RAW pre-discount amount (unitPrice × quantity), completely ignoring the bill's own
// discountAmount. Both consumers (tallyController.js's cgst/sgst totals AND
// posController.generateEinvoice's per-item taxableValue) silently overstated tax by the
// discount's own tax-rate share on any discounted bill — confirmed live on a real Sinclairs bill
// (SLGRES/26/2901: Rs 16.24 overstated on a Rs 325 discount). Fixed using the SAME netBasis/
// rawTotal proration already established and verified in reportController.js's getDashboardSummary
// (2026-08-20 fix, for the identical Food/Beverage Sale vs Billing Register mismatch) — trusts
// tx.subtotal as the authoritative post-discount figure (falls back to rawTotal only if subtotal
// is falsy), rather than re-deriving it from discountAmount, since PosTransaction.subtotal's own
// convention already varies by which checkout path stored it (see posController.checkoutOrder).
function buildTaxedItems(tx, menuDataById, tenantFlags) {
  const { gstRegistered, vatRegistered, openItemHsnCode } = tenantFlags || {};
  const txItems = getTxItems(tx);
  const rawTotal = txItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
  const netBasis = Number(tx.subtotal) || rawTotal;
  // Effective-dated Stock Group rates resolve as of THIS bill's own businessDate — never "now" —
  // so a later rate change never retroactively re-taxes an already-settled bill. Falls back to
  // createdAt for any caller/shape that doesn't carry businessDate (e.g. a live pre-checkout
  // preview built from an Order, not yet a PosTransaction).
  const asOfDate = tx.businessDate || tx.createdAt || new Date();

  return txItems.map((i) => {
    const populated = i.menuItem && typeof i.menuItem === "object";
    const menuId = populated ? String(i.menuItem._id) : String(i.itemId || "");
    // Merge: prefer the live batchMenuData lookup (always has category; see its own comment)
    // over the populated menuItem, since the latter's select() never includes category.
    const menuData = { ...(populated ? i.menuItem : {}), ...(menuDataById[menuId] || {}) };
    const lineTotal = +((Number(i.unitPrice) || 0) * (Number(i.quantity) || 1)).toFixed(2);
    const taxableValue = rawTotal > 0 ? +(lineTotal / rawTotal * netBasis).toFixed(2) : lineTotal;
    const discount = +(lineTotal - taxableValue).toFixed(2);

    const groupRate = resolveStockGroupRate(menuData.stockGroup, asOfDate);
    const { rate: taxRate, type: taxType } = getItemTaxConfig(isBarLine(i, menuData), gstRegistered, vatRegistered, groupRate);
    // CGST/SGST (2026-09-11, agent.md — user-confirmed method, verified against 4,287 real bills
    // across every tenant with zero invoice-total mismatches) — CGST and SGST are two independent
    // taxes, each levied at its OWN rate (half of taxRate) directly on taxableValue, computed by
    // the identical formula so they're always equal to each other. taxAmount is DERIVED as their
    // sum (not an independent taxableValue×taxRate calculation), so it always reconciles exactly
    // with cgstAmount+sgstAmount — no possible mismatch between an item's own tax fields. VAT
    // (bar items) has no CGST/SGST split, so it's computed directly as before.
    const halfRate = taxRate / 2;
    const itemCgstAmount = taxType === "GST" ? +(taxableValue * halfRate).toFixed(2) : 0;
    const itemSgstAmount = taxType === "GST" ? +(taxableValue * halfRate).toFixed(2) : 0;
    const itemVatAmount  = taxType === "VAT" ? +(taxableValue * taxRate).toFixed(2) : 0;
    const itemTaxAmount  = taxType === "GST" ? +(itemCgstAmount + itemSgstAmount).toFixed(2) : itemVatAmount;

    // Open Item HSN fallback (2026-09-21, agent.md, client request) — an Open Item has no
    // MenuItem catalog entry, so menuData.hsn is always blank for it, which used to block
    // e-invoice generation for the WHOLE bill (einvoiceBuilder.js refuses any blank-HSN line).
    // Tenant.einvoiceConfig.openItemHsnCode (Super Admin, blank by default, never guessed) is
    // used ONLY for an Open Item with no HSN of its own — a catalog item's HSN is untouched.
    // Stock Group HSN wins when assigned — editing the group's HSN is meant to change it for
    // every item under that group, same as its rate (see resolveStockGroupRate above). Falls back
    // to the item's own manual hsn, then the Open Item tenant default, same order as before.
    const hsn = groupRate?.hsn || menuData.hsn || (i.isOpenItem ? String(openItemHsnCode || "").trim() : "");

    return {
      name: i.name,
      hsn,
      unit: normalizeUnit(menuData.unit),
      quantity: Number(i.quantity) || 1,
      rate: Number(i.unitPrice) || 0,
      lineTotal,
      discount,
      taxableValue,
      gstRate: +(taxRate * 100).toFixed(2),
      taxType,
      cgstRate: taxType === "GST" ? +((taxRate * 100) / 2).toFixed(2) : 0,
      sgstRate: taxType === "GST" ? +((taxRate * 100) / 2).toFixed(2) : 0,
      cgstAmount: itemCgstAmount,
      sgstAmount: itemSgstAmount,
      vatRate: taxType === "VAT" ? +(taxRate * 100).toFixed(2) : 0,
      vatAmount: taxType === "VAT" ? itemTaxAmount : 0,
      taxAmount: itemTaxAmount,
    };
  });
}

module.exports = { normalizeUnit, getTxItems, getItemTaxConfig, resolveStockGroupRate, batchMenuData, isBarLine, buildTaxedItems };
