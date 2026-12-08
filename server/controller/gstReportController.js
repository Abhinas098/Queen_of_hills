// GST Reports (2026-10-04, agent.md) — GSTR-1 style B2B / B2C / Nil Rated / HSN-SAC / Document
// Summary, built from the client's GST_Reports_Format.xlsx. Lives under the Hotel menu but is a
// COMPANY-WIDE report: every outward-supply voucher this tenant issues (Room/FO bill, Restaurant,
// Bar, Banquet, Other Services) — GSTR-1 is filed per GSTIN, not per module.
//
// Bills are first normalized into one voucher list (one row per bill, each with its own GST lines),
// cached briefly per company+period; the 5 reports are pure aggregations of it
// (utils/gstReportBuilders.js), done server-side so a full-year range never ships every bill to the
// browser — only finished report rows and one page of drill-down vouchers at a time.
//
// Line amounts are NOT recomputed with new formulas — each source reuses the exact figures/math
// already used for that module's e-invoice + Tally export (memory: GST changes need verification):
//   - Room bill:   accom5Total/accom18Total + accomCgst5/18 (hotelBillingController.generateEinvoice)
//                  + svc5Total/svc18Total + svcCgst5/18 (legacy in-bill Other Services)
//   - Restaurant:  restaurantBillItems.buildTaxedItems (tallyController / posController e-invoice)
//   - Other Svc:   per-service taxableRatio proration (hotelBillingController.generateWalkInEinvoice)
//   - Banquet:     billTaxableValue/billCgstAmount/billSgstAmount (banquetController.generateEinvoice)
//
// Bar items carry no GST (VAT/state liquor) — outside GST scope (CGST Act §9(1)); reported as
// NON-GST supply (Table 8 Non-GST column) and still appear in HSN summary. IGST always 0 — every
// billing path in this app charges CGST+SGST only (all einvoice builders hardcode igst 0).

const HotelTransaction       = require("../models/hotel/HotelTransaction");
const HotelWalkInTransaction = require("../models/hotel/HotelWalkInTransaction");
const PosTransaction         = require("../models/PosTransaction");
const BanquetReservation     = require("../models/BanquetReservation");
const MenuItem               = require("../models/MenuItem");
const catchAsync             = require("../middlewares/catchAyncError");
const ErrorHandler           = require("../middlewares/errorHandler");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");
const { batchMenuData, buildTaxedItems } = require("../utils/restaurantBillItems");
const {
  MONEY_KEYS, filterVouchers, buildB2B, buildB2BDetails, buildB2CDetails, buildB2CSummary,
  buildNilDetails, buildNilSummary, buildHsn, buildDocs, totalsOf,
} = require("../utils/gstReportBuilders");

const VCH = {
  room:    "FO Bill",
  res:     "RES Bill",
  bar:     "BAR Bill",
  banquet: "BANQUET Bill",
  other:   "OTHER SALES",
};
const ACCOMMODATION_SAC = "996311";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Calendar date in IST for a stored timestamp — fallback for records saved before businessDate
// existed (same IST convention as istDateRange.js).
function istDateStr(d) {
  if (!d) return "";
  return new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// businessDate is the authoritative bill date (string compare, no tz math); records saved before
// it existed have "" and fall back to their timestamp's IST day — same rule every other report uses.
function dateRangeFilter(field, tsField, from, to) {
  return {
    $or: [
      { [field]: { $gte: from, $lte: to } },
      { [field]: { $in: ["", null] }, [tsField]: { $gte: istDayStart(from), $lte: istDayEnd(to) } },
    ],
  };
}

// Stored tax ÷ taxable snapped to the nearest real GST slab — only used where a bill persisted
// just aggregate totals (banquet, pre-2026-07-30 room bills), never to change an amount.
function snapRate(tax, taxable) {
  if (!(taxable > 0) || !(tax > 0)) return 0;
  const pct = (tax / taxable) * 100;
  return [5, 12, 18, 28].reduce((best, s) => (Math.abs(s - pct) < Math.abs(best - pct) ? s : best), 5);
}

// Restaurant unit → GSTR-1 UQC.
const UQC_MAP = {
  nos: "NOS-NUMBERS", pcs: "PCS-PIECES", pc: "PCS-PIECES", plate: "NOS-NUMBERS", plt: "NOS-NUMBERS",
  kg: "KGS-KILOGRAMS", kgs: "KGS-KILOGRAMS", g: "GMS-GRAMMES", gm: "GMS-GRAMMES", gms: "GMS-GRAMMES",
  ltr: "LTR-LITRES", l: "LTR-LITRES", litre: "LTR-LITRES", ml: "MLT-MILILITRE", btl: "BTL-BOTTLES", bottle: "BTL-BOTTLES",
};
const toUqc = (unit) => UQC_MAP[String(unit || "nos").trim().toLowerCase()] || "OTH-OTHERS";

function taxableLine({ hsn, uqc = "NA", qty = 0, taxable, rate, cgst, sgst }) {
  return {
    supply: "taxable", hsn: hsn || "", uqc, qty,
    taxable: r2(taxable), rate, igst: 0, cgst: r2(cgst), sgst: r2(sgst), cess: 0,
  };
}
// Exempt supply line — no tax fields at all (agent.md §8: absent, not zeroed GST).
function exemptLine({ hsn, uqc = "NA", qty = 0, value }) {
  return { supply: "exempt", hsn: hsn || "", uqc, qty, value: r2(value) };
}
// Non-GST supply line — alcohol/beer is outside GST scope entirely (CGST Act §9(1));
// reported in Table 8 Non-GST column, not Exempt.
function nonGstLine({ hsn, uqc = "NA", qty = 0, value }) {
  return { supply: "non-gst", hsn: hsn || "", uqc, qty, value: r2(value) };
}

function party(name, company, gstin) {
  return {
    partyName: String(company || "").trim() || String(name || "").trim() || "Cash",
    gstin: String(gstin || "").trim().toUpperCase(),
  };
}

// ── Room / FO bill ───────────────────────────────────────────────────────────
function mapHotel(tx) {
  const base = {
    id: `room:${tx._id}`, vchType: VCH.room,
    billNo: tx.billNo || tx.invoiceNumber || "",
    date: tx.businessDate || istDateStr(tx.paidAt),
    ...party(tx.guestName, tx.companyName, tx.gstin),
    billingStateCode: tx.billingStateCode || "",
  };
  if (tx.status === "void" || tx.active === false) return { ...base, cancelled: true, lines: [], invoiceAmount: 0 };

  const lines = [];
  const push = (taxable, cgst, rate) => {
    if (Number(taxable) > 0) lines.push(taxableLine({ hsn: ACCOMMODATION_SAC, taxable, rate, cgst, sgst: cgst }));
  };
  push(tx.accom5Total,  tx.accomCgst5,  5);
  push(tx.accom18Total, tx.accomCgst18, 18);
  push(tx.svc5Total,    tx.svcCgst5,    5);
  push(tx.svc18Total,   tx.svcCgst18,   18);

  // Room bill settled before the slab fields were persisted (2026-07-30) — only aggregate
  // taxableValue/cgst/sgst exist; reported as one line at the rate those totals imply.
  if (!lines.length && Number(tx.taxableValue) > 0 && Number(tx.taxAmount) > 0) {
    lines.push(taxableLine({
      hsn: ACCOMMODATION_SAC, taxable: tx.taxableValue,
      rate: snapRate(Number(tx.taxAmount), Number(tx.taxableValue)),
      cgst: tx.cgstAmount, sgst: tx.sgstAmount,
    }));
  }

  // Only THIS bill's own room/plan/in-bill-service value — bundled Restaurant/Banquet/Other
  // Services bills are separate invoices reported under their own voucher type (same split as
  // tallyHotelController.mapHotelSale's roomOnlyAmount fix). Round-off is added so the reported
  // invoice amount matches the printed bill total.
  const invoiceAmount = r2(lines.reduce((s, l) => s + l.taxable + l.cgst + l.sgst, 0) + (Number(tx.roundOff) || 0));
  return { ...base, cancelled: false, lines, invoiceAmount };
}

// ── Restaurant / Bar ─────────────────────────────────────────────────────────
// Same Food-vs-Bar bill rule as HotelBillingDialog.jsx's isBarBill (orderType "bar", or a Room
// Service order billed in "bar" mode), plus the table's own isBar flag.
function isBarBill(tx) {
  const o = tx.order || {};
  return tx.billPart === "bar" || o.orderType === "bar" || (o.orderType === "room-service" && o.roomServiceBillMode === "bar") || !!tx.table?.isBar;
}

function mapRestaurant(tx, menuDataById, tenantFlags) {
  const base = {
    id: `res:${tx._id}`, vchType: isBarBill(tx) ? VCH.bar : VCH.res,
    billNo: tx.billNo || tx.invoiceNumber || "",
    date: tx.businessDate || istDateStr(tx.paidAt),
    ...party(tx.custName, tx.companyName, tx.gstin),
    billingStateCode: tx.billingStateCode || "",
  };
  if (tx.status === "void") return { ...base, cancelled: true, lines: [], invoiceAmount: 0 };

  const invoice = { ...base, cancelled: false, invoiceAmount: r2(tx.totalPaid) };
  // Zomato / Swiggy pays the GST on these (section 9(5) CGST), so they are not this restaurant's
  // taxable supply. The bill still counts in the Document Summary.
  if (tx.taxPaidByPlatform) return { ...invoice, platform: true, lines: [] };
  // Discounted to nothing: there is no value of supply (buildTaxedItems would read subtotal 0 as unknown).
  if (!(Number(tx.subtotal) > 0) && Number(tx.discountAmount) > 0) return { ...invoice, lines: [] };

  const items = buildTaxedItems(tx, menuDataById, tenantFlags);
  const adjusted = matchBilledTax(items, tx.taxAmount);
  const lines = items.map((it) => {
    const where = { hsn: it.hsn, uqc: toUqc(it.unit), qty: it.quantity };
    if (it.taxType === "GST" && it.gstRate > 0) {
      return taxableLine({ ...where, taxable: it.taxableValue, rate: it.gstRate, cgst: it.cgstAmount, sgst: it.sgstAmount });
    }
    if (it.taxType === "GST") return exemptLine({ ...where, value: it.taxableValue });
    // Bar item (VAT/state-excise) — outside GST scope (CGST Act §9(1)), reported as Non-GST.
    return nonGstLine({ ...where, value: Number(it.taxableValue) + Number(it.vatAmount || 0) });
  });
  return { ...invoice, adjusted, lines };
}

// The tax charged on the bill is what is filed. Item tax is worked out again from today's Stock
// Groups, so for a bill charged under an earlier rule the GST lines are brought back to the amount
// on the bill. Returns true when that was needed.
function matchBilledTax(items, billedTax) {
  if (!Number.isFinite(Number(billedTax))) return false;
  const food = items.filter((it) => it.taxType === "GST");
  const foodTaxable = food.reduce((sum, it) => sum + it.taxableValue, 0);
  if (!(foodTaxable > 0)) return false;
  const vat = items.reduce((sum, it) => sum + (Number(it.vatAmount) || 0), 0);
  const billedGst = Math.max(0, Number(billedTax) - vat);
  const workedOut = food.reduce((sum, it) => sum + it.cgstAmount + it.sgstAmount, 0);
  if (Math.abs(billedGst - workedOut) <= 1) return false;
  const rate = billedGst > 0 ? snapRate(billedGst, foodTaxable) : 0;
  food.forEach((it) => {
    const half = r2((billedGst * it.taxableValue) / foodTaxable / 2);
    Object.assign(it, { gstRate: rate, cgstAmount: half, sgstAmount: half });
  });
  return true;
}

// ── Other Services (walk-in / room-tied, own bill number) ────────────────────
function mapOtherService(tx) {
  const base = {
    id: `svc:${tx._id}`, vchType: VCH.other,
    billNo: tx.billNo || tx.invoiceNumber || "",
    date: tx.businessDate || istDateStr(tx.paidAt),
    ...party(tx.guestName, tx.companyName, tx.gstin),
    billingStateCode: tx.billingStateCode || "",
  };
  if (tx.status === "void" || tx.active === false) return { ...base, cancelled: true, lines: [], invoiceAmount: 0 };

  const subtotal = Number(tx.subtotal) || 0;
  const taxableRatio = subtotal > 0 ? Math.max(0, subtotal - (Number(tx.discountAmount) || 0)) / subtotal : 1;
  const lines = (tx.services || []).filter((s) => Number(s.amount) > 0).map((s) => {
    const taxable = r2((Number(s.amount) || 0) * taxableRatio);
    const rate = Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18;
    if (rate <= 0) return exemptLine({ hsn: s.sacCode, value: taxable });
    const cgst = r2(taxable * (rate / 2 / 100));
    return taxableLine({ hsn: s.sacCode, taxable, rate, cgst, sgst: cgst });
  });
  // totalAmount, not totalPaid — a still-due BTC bill has totalPaid 0 but is already an invoice
  // (same reasoning as generateWalkInEinvoice's round-off fix).
  return { ...base, cancelled: false, lines, invoiceAmount: r2(tx.totalAmount) };
}

// ── Banquet ──────────────────────────────────────────────────────────────────
function mapBanquet(r, sacCode) {
  const base = {
    id: `bqt:${r._id}`, vchType: VCH.banquet,
    billNo: r.billNumber || r.reservationId || "",
    date: r.billBusinessDate || istDateStr(r.updatedAt),
    ...party(r.guestName, r.companyName, r.gstinUin),
    billingStateCode: r.stateCode || "",
  };
  if (r.isActive === false) return { ...base, cancelled: true, lines: [], invoiceAmount: 0 };

  const taxable = Number(r.billTaxableValue) || 0;
  const cgst = Number(r.billCgstAmount) || 0;
  const sgst = Number(r.billSgstAmount) || 0;
  const lines = [];
  if (taxable > 0) {
    lines.push(cgst + sgst > 0
      ? taxableLine({ hsn: sacCode, taxable, rate: snapRate(cgst + sgst, taxable), cgst, sgst })
      : exemptLine({ hsn: sacCode, value: taxable }));
  }
  // billFinalAmount = Math.round(taxable+tax) − advance. Add advance back to get the full rounded
  // invoice amount for GSTR-1 (the advance receipt is a separate document, not a deduction here).
  return { ...base, cancelled: false, lines, invoiceAmount: r2((Number(r.billFinalAmount) || 0) + (Number(r.advanceAmount) || 0)) };
}

const POS_POPULATE = [
  { path: "order",  select: "items orderType roomServiceBillMode", populate: { path: "items.menuItem", select: "hsn unit" } },
  { path: "orders", select: "items orderType roomServiceBillMode", populate: { path: "items.menuItem", select: "hsn unit" } },
  { path: "table",  select: "isBar" },
];

// Only the fields the mappers above read — a full-year range can be tens of thousands of bills.
const HOTEL_FIELDS   = "billNo invoiceNumber businessDate paidAt guestName companyName gstin billingStateCode status active accom5Total accom18Total accomCgst5 accomCgst18 svc5Total svc18Total svcCgst5 svcCgst18 taxableValue taxAmount cgstAmount sgstAmount roundOff";
const WALKIN_FIELDS  = "billNo invoiceNumber businessDate paidAt guestName companyName gstin billingStateCode status active subtotal discountAmount totalAmount services";
const POS_FIELDS     = "billNo invoiceNumber businessDate createdAt paidAt custName companyName gstin billingStateCode status subtotal taxAmount discountAmount taxPaidByPlatform billPart totalPaid items order orders table";
const BANQUET_FIELDS = "billNumber reservationId billBusinessDate updatedAt guestName companyName gstinUin stateCode isActive billStatus billTaxableValue billCgstAmount billSgstAmount billFinalAmount advanceAmount";

// ── Per-company short-lived cache ────────────────────────────────────────────
// Summary, every drill-down page and the Excel export of the same period all reuse ONE DB load
// instead of re-reading a whole year per click. Keyed by tenantId + period, so one company's data
// can never be served to another. The in-flight Promise is cached (not just the result), so
// parallel requests for the same key share a single load. "Refresh" (?fresh=1) bypasses it.
const CACHE_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX = 8;
const cache = new Map();

// scope "restaurant" = the restaurant's own bills only (food and bar); otherwise the whole company.
async function buildVoucherSet(tenant, dateFrom, dateTo, scope) {
  const restaurantOnly = scope === "restaurant";
  const print = tenant?.printConfig || {};
  const company = {
    name:      print.legalName || print.name || tenant?.name || "",
    gstin:     String(print.gstin || tenant?.billing?.gstin || "").trim().toUpperCase(),
    stateName: print.stateName || tenant?.billing?.stateName || "",
    stateCode: print.stateCode || tenant?.billing?.stateCode || "",
  };

  // agent.md §8 — a non-GST-registered company has no GST reports at all (not empty/zero ones).
  if (tenant && !tenant.gstRegistered) return { gstRegistered: false, company, vouchers: [] };

  // Each module only when the tenant actually has it (no tenant = single-tenant mode, all modules).
  const modules = Array.isArray(tenant?.modules) ? tenant.modules : null;
  const has = (m) => !modules || modules.includes(m);
  const others = (query) => (restaurantOnly ? [] : query());

  const [hotelTx, walkInTx, posTx, banquets] = await Promise.all([
    others(() => HotelTransaction.find(dateRangeFilter("businessDate", "paidAt", dateFrom, dateTo)).select(HOTEL_FIELDS).lean()),
    others(() => HotelWalkInTransaction.find(dateRangeFilter("businessDate", "paidAt", dateFrom, dateTo)).select(WALKIN_FIELDS).lean()),
    restaurantOnly || has("pos")
      // Provisional rows (Print Final Bill / Split "Print All" placeholders) aren't final invoices yet.
      ? PosTransaction.find({ ...dateRangeFilter("businessDate", "paidAt", dateFrom, dateTo), isProvisional: { $ne: true }, provisionalSplit: { $ne: true } })
          .select(POS_FIELDS).populate(POS_POPULATE).lean()
      : [],
    !restaurantOnly && has("banquet")
      ? BanquetReservation.find({
          ...dateRangeFilter("billBusinessDate", "updatedAt", dateFrom, dateTo),
          billStatus: { $ne: "unbilled" },
        }).select(BANQUET_FIELDS).lean()
      : [],
  ]);

  const menuDataById = posTx.length ? await batchMenuData(posTx) : {};
  const tenantFlags = {
    gstRegistered: !!tenant?.gstRegistered || !tenant,
    vatRegistered: !!tenant?.vatRegistered,
    openItemHsnCode: tenant?.einvoiceConfig?.openItemHsnCode,
  };
  const banquetSac = tenant?.einvoiceConfig?.banquetSacCode || "";

  const vouchers = [
    ...hotelTx.map(mapHotel),
    ...posTx.map((tx) => mapRestaurant(tx, menuDataById, tenantFlags)),
    ...walkInTx.map(mapOtherService),
    ...banquets.map((r) => mapBanquet(r, banquetSac)),
  ].sort((a, b) => (a.date === b.date ? String(a.billNo).localeCompare(String(b.billNo), undefined, { numeric: true }) : a.date < b.date ? -1 : 1));

  return { gstRegistered: true, company, vouchers };
}

function loadVoucherSet(req, dateFrom, dateTo) {
  const scope = req.gstScope || "company";
  const key = `${req.tenant?.tenantId || "default"}|${scope}|${dateFrom}|${dateTo}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && req.query.fresh !== "1" && now - hit.at < CACHE_TTL_MS) return hit.promise;

  const promise = buildVoucherSet(req.tenant || null, dateFrom, dateTo, scope);
  cache.delete(key);
  cache.set(key, { at: now, promise });
  promise.catch(() => cache.delete(key));
  // Evict expired entries, then the oldest ones (Map keeps insertion order) beyond CACHE_MAX.
  for (const [k, v] of cache) {
    if (k !== key && now - v.at >= CACHE_TTL_MS) cache.delete(k);
  }
  for (const k of cache.keys()) {
    if (cache.size <= CACHE_MAX) break;
    if (k !== key) cache.delete(k);
  }
  return promise;
}

function readPeriod(req) {
  const { dateFrom, dateTo } = req.query;
  if (!DATE_RE.test(String(dateFrom || "")) || !DATE_RE.test(String(dateTo || ""))) {
    throw new ErrorHandler("dateFrom and dateTo (YYYY-MM-DD) are required", 400);
  }
  if (dateFrom > dateTo) throw new ErrorHandler("dateFrom must not be after dateTo", 400);
  return { dateFrom, dateTo };
}

// Drill-down rows for one B2B GSTIN, one B2C rate slab, or one Nil Rated category (key undefined = all, for export).
function detailRows(kind, key, live, company) {
  if (kind === "b2b") {
    const rows = buildB2BDetails(live);
    if (!key || key === "all") return rows;
    return rows.filter((d) => d.gstin === key);
  }
  if (kind === "b2c") {
    const rows = buildB2CDetails(live);
    return key === undefined ? rows : rows.filter((d) => String(d.rate) === String(key));
  }
  const rows = buildNilDetails(live, company);
  return key === undefined ? rows : rows.filter((d) => d.category === key);
}

// GET /api/v1/hotel/gst-reports/summary?dateFrom&dateTo&party&vchType[&fresh=1]
// All 5 reports' finished rows (no voucher-level data).
const getGstReportSummary = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = readPeriod(req);
  const { gstRegistered, company, vouchers } = await loadVoucherSet(req, dateFrom, dateTo);
  if (!gstRegistered) return res.status(200).json({ success: true, status: 200, gstRegistered: false, company });

  const filtered = filterVouchers(vouchers, req.query);
  const live = filtered.filter((v) => !v.cancelled);
  const platform = live.filter((v) => v.platform);
  res.status(200).json({
    success: true, status: 200, gstRegistered: true, company,
    platformSales: { count: platform.length, value: r2(platform.reduce((sum, v) => sum + v.invoiceAmount, 0)) },
    adjustedBills: live.filter((v) => v.adjusted).length,
    vchTypes: [...new Set(vouchers.map((v) => v.vchType))].sort(),
    b2b: buildB2B(live),
    b2cSummary: buildB2CSummary(buildB2CDetails(live)),
    nilSummary: buildNilSummary(buildNilDetails(live, company)),
    hsn: buildHsn(live),
    docs: buildDocs(filtered),
  });
});

// GET /api/v1/hotel/gst-reports/details?kind=b2b|b2c|nil&key=<gstin|"all"|rate|category>&page=0&limit=50 (+ period/filters)
// One page of drill-down vouchers; `totals` always covers every matching row, not just the page.
// For kind=b2b, key="all" returns every B2B invoice (no GSTIN filter).
const getGstReportDetails = catchAsync(async (req, res, next) => {
  const { dateFrom, dateTo } = readPeriod(req);
  const { kind, key } = req.query;
  if (!["b2b", "b2c", "nil"].includes(kind) || (kind !== "b2b" && (key === undefined || key === ""))) {
    return next(new ErrorHandler("kind (b2b|b2c|nil) and key are required", 400));
  }
  const { gstRegistered, company, vouchers } = await loadVoucherSet(req, dateFrom, dateTo);
  if (!gstRegistered) return res.status(200).json({ success: true, status: 200, gstRegistered: false, rows: [], total: 0 });

  const live = filterVouchers(vouchers, req.query).filter((v) => !v.cancelled);
  const rows = detailRows(kind, key, live, company);
  const limit = Math.max(0, Math.min(1000, parseInt(req.query.limit, 10) || 0));   // 0 = all
  const page = Math.max(0, parseInt(req.query.page, 10) || 0);
  const pageRows = limit ? rows.slice(page * limit, page * limit + limit) : rows;

  res.status(200).json({
    success: true, status: 200, gstRegistered: true,
    total: rows.length,
    totals: totalsOf(rows, (kind === "b2b" || kind === "b2c") ? MONEY_KEYS : ["nil", "exempt", "nonGst", "invoice"]),
    rows: pageRows,
  });
});

// GET /api/v1/hotel/gst-reports/export (+ period/filters) — every drill-down row for the Excel
// workbook's "B2C Details" / "Nil Rated Details" sheets; only fetched when the user exports.
const getGstReportExport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = readPeriod(req);
  const { gstRegistered, company, vouchers } = await loadVoucherSet(req, dateFrom, dateTo);
  if (!gstRegistered) return res.status(200).json({ success: true, status: 200, gstRegistered: false });

  const live = filterVouchers(vouchers, req.query).filter((v) => !v.cancelled);
  res.status(200).json({
    success: true, status: 200, gstRegistered: true,
    b2bDetails: detailRows("b2b", undefined, live, company),
    b2cDetails: detailRows("b2c", undefined, live, company),
    nilDetails: detailRows("nil", undefined, live, company),
  });
});

// GET /api/v1/hotel/gst-reports/missing-hsn-csv — CSV download of all menu items with no HSN code.
const getMissingHsnCsv = catchAsync(async (req, res) => {
  const withoutOwnHsn = await MenuItem.find({ $or: [{ hsn: { $exists: false } }, { hsn: "" }, { hsn: null }] })
    .select("name category stockGroup")
    .populate({ path: "stockGroup", select: "hsn active" })
    .sort({ category: 1, name: 1 })
    .lean();
  // An item whose Stock Group carries the HSN is not missing one: the reports take it from there.
  const items = withoutOwnHsn.filter((i) => !(i.stockGroup?.active !== false && i.stockGroup?.hsn));

  const esc = (s) => `"${String(s || "").replace(/"/g, '""')}"`;
  const lines = ["Stock Item Name,HSN/SAC Code,Category"];
  items.forEach((i) => lines.push(`${esc(i.name)},,${esc(i.category)}`));

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"missing-hsn-items.csv\"");
  res.send(lines.join("\r\n"));
});

// Route middleware: the reports that follow cover the restaurant's own bills only.
const restaurantScope = (req, res, next) => {
  req.gstScope = "restaurant";
  next();
};

module.exports = { restaurantScope, getGstReportSummary, getGstReportDetails, getGstReportExport, getMissingHsnCsv };
