'use strict';

const ExcelJS = require('exceljs');

// Inventory report generator for the email cron (whatsappCron.js).
// Uses an explicit tenantConn so the same code works in a cron context (no HTTP
// request / runWithTenantDB context available).

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function round6(n) { return Math.round((Number(n) || 0) * 1e6) / 1e6; }
function normName(n) { return String(n || '').trim().toLowerCase(); }

const UNIT_TO_BASE = {
  kg:  { base: 'GM',  factor: 1000 },
  gm:  { base: 'GM',  factor: 1 },
  g:   { base: 'GM',  factor: 1 },
  l:   { base: 'ML',  factor: 1000 },
  ltr: { base: 'ML',  factor: 1000 },
  ml:  { base: 'ML',  factor: 1 },
  pcs: { base: 'PCS', factor: 1 },
};

function toBaseUnit(quantity, unit) {
  const key = String(unit || '').trim().toLowerCase();
  const spec = UNIT_TO_BASE[key];
  if (!spec) return { quantity: Number(quantity) || 0, unit: String(unit || '').trim() };
  return { quantity: (Number(quantity) || 0) * spec.factor, unit: spec.base };
}

function rateToBase(rate, unit) {
  const key = String(unit || '').trim().toLowerCase();
  const spec = UNIT_TO_BASE[key];
  if (!spec) return Number(rate) || 0;
  return (Number(rate) || 0) / spec.factor;
}

function istDayStart(dateStr) { return new Date(`${dateStr}T00:00:00+05:30`); }
function istDayEnd(dateStr)   { return new Date(`${dateStr}T23:59:59.999+05:30`); }

async function fetchPurchases(conn, dateTo) {
  const ReceiptNote = conn.model('ReceiptNote');
  const filter = { active: true, status: { $ne: 'cancelled' } };
  if (dateTo) filter.createdAt = { $lte: dateTo };
  const notes =await ReceiptNote.find(filter).select('items invoiceDate createdAt partyName').lean();
  const out = [];
  for (const rn of notes) {
    const date = rn.invoiceDate || rn.createdAt;
    for (const item of rn.items || []) {
      const location = String(item.location || '').trim();
      const itemName = String(item.itemName || '').trim();
      if (!location || !itemName) continue;
      const norm = toBaseUnit(item.quantity, item.unit);
      out.push({
        itemName, unit: norm.unit, location, quantity: norm.quantity, date,
        partyName: String(rn.partyName || '').trim(),
        category:  String(item.category || '').trim(),
        gstRate:   Number(item.gstRate) || 0,
        rate:      round6(rateToBase(item.rate, item.unit)),
      });
    }
  }
  return out;
}

async function fetchMovements(conn, dateTo) {
  const Movement = conn.model('RestaurantStockMovements');
  const filter = { active: true };
  if (dateTo) filter.date = { $lte: dateTo };
  const rows = await Movement.find(filter).lean();
  return rows.map((m) => {
    const norm = toBaseUnit(m.quantity, m.unit);
    return { ...m, quantity: norm.quantity, unit: norm.unit };
  });
}

async function buildUnitMap(conn, purchases, movements) {
  const StockItem = conn.model('StockItemMasters');
  const items = await StockItem.find({ active: true }).select('name unit').lean();
  const map = new Map();
  for (const si of items) {
    const norm = toBaseUnit(0, si.unit);
    map.set(normName(si.name), { unit: norm.unit || si.unit || '' });
  }
  const events = [...purchases, ...movements].sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const evt of events) {
    const key = normName(evt.itemName);
    if (!map.has(key) && evt.unit) map.set(key, { unit: evt.unit });
  }
  return map;
}

// Same Store-balance computation as restaurantInventoryLedgerController.js (kept here so the cron
// doesn't depend on controller internals — those run inside a request context).
function computeBalances(purchases, movements, asOf) {
  const balances = new Map();
  const displayName = new Map();
  const displayLoc  = new Map();
  const purchaseMeta = new Map();

  const touch = (itemName, location, delta) => {
    const key = `${normName(itemName)}|${normName(location)}`;
    balances.set(key, round2((balances.get(key) || 0) + delta));
    if (!displayName.has(key)) displayName.set(key, itemName);
    if (!displayLoc.has(key))  displayLoc.set(key, location);
    return key;
  };

  for (const p of purchases) {
    if (asOf && new Date(p.date) > asOf) continue;
    const key = touch(p.itemName, p.location, p.quantity);
    const ex = purchaseMeta.get(key);
    if (!ex || new Date(p.date) >= new Date(ex.date)) {
      purchaseMeta.set(key, { rate: p.rate, gstRate: p.gstRate, date: p.date });
    }
  }
  for (const m of movements) {
    if (asOf && new Date(m.date) > asOf) continue;
    if (m.type === 'transfer') {
      touch(m.itemName, m.toLocation,   m.quantity);
      touch(m.itemName, m.fromLocation, -m.quantity);
    } else if (['allotment', 'inventory-transfer', 'return', 'spoilage'].includes(m.type)) {
      touch(m.itemName, m.fromLocation, -m.quantity);
    }
  }
  return { balances, displayName, displayLoc, purchaseMeta };
}

const HEADER_FILL  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1565C0' } };
const HEADER_FONT  = { bold: true, color: { argb: 'FFFFFFFF' } };
const HEADER_ALIGN = { horizontal: 'center', vertical: 'middle', wrapText: true };
const EVEN_FILL    = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F9FF' } };

function styleHeader(row) {
  row.eachCell((c) => {
    c.fill      = HEADER_FILL;
    c.font      = HEADER_FONT;
    c.alignment = HEADER_ALIGN;
  });
}

function applyEven(row, idx) {
  if (idx % 2 === 0) row.eachCell((c) => { c.fill = EVEN_FILL; });
}

function buildStockSheet(ws, label, balances, displayName, displayLoc, purchaseMeta, unitMap) {
  ws.addRow([label]).font = { bold: true, size: 13 };
  ws.addRow([]);
  styleHeader(ws.addRow(['Item', 'Location', 'Unit', 'Qty', 'Rate (Excl. GST)', 'Rate (Incl. GST)', 'Value (Excl. GST)', 'Value (Incl. GST)']));
  ws.columns = [{ width: 26 }, { width: 20 }, { width: 10 }, { width: 12 }, { width: 18 }, { width: 18 }, { width: 20 }, { width: 20 }];

  const rows = Array.from(balances.entries())
    .map(([key, qty]) => ({
      item: displayName.get(key) || key.split('|')[0],
      loc:  displayLoc.get(key)  || key.split('|')[1],
      unit: unitMap.get(key.split('|')[0])?.unit || '',
      qty,
      meta: purchaseMeta.get(key),
    }))
    .sort((a, b) => a.item.localeCompare(b.item));

  if (rows.length === 0) { ws.addRow(['No stock data available for this date']); return; }

  rows.forEach((row, i) => {
    const rateExcl = row.meta?.rate || 0;
    const rateIncl = round6(rateExcl * (1 + (row.meta?.gstRate || 0) / 100));
    const r = ws.addRow([row.item, row.loc, row.unit, row.qty, rateExcl, rateIncl, round2(rateExcl * row.qty), round2(rateIncl * row.qty)]);
    applyEven(r, i);
  });
}

async function generateInventoryReportsExcel(conn, dateStr, tenantName) {
  const dayStart = istDayStart(dateStr);
  const dayEnd   = istDayEnd(dateStr);

  const [allPurchases, allMovements] = await Promise.all([
    fetchPurchases(conn, dayEnd),
    fetchMovements(conn, dayEnd),
  ]);
  const unitMap = await buildUnitMap(conn, allPurchases, allMovements);

  const { balances: openBal, displayName: openDN, displayLoc: openDL, purchaseMeta: openMeta } =
    computeBalances(allPurchases, allMovements, new Date(dayStart.getTime() - 1));

  const { balances: closeBal, displayName: closeDN, displayLoc: closeDL, purchaseMeta: closeMeta } =
    computeBalances(allPurchases, allMovements, dayEnd);

  const ReceiptNote = conn.model('ReceiptNote');
  const dailyNotes  = await ReceiptNote.find({
    active: true,
    status: { $ne: 'cancelled' },
    $or: [
      { invoiceDate: { $gte: dayStart, $lte: dayEnd } },
      { createdAt:   { $gte: dayStart, $lte: dayEnd } },
    ],
  }).sort({ createdAt: 1 }).lean();

  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();

  // ── Sheet 1: Daily Entry ─────────────────────────────────────────────────────
  const ws1 = wb.addWorksheet('Daily Entry');
  ws1.addRow([`${tenantName} — Daily Entry Report — ${dateStr}`]).font = { bold: true, size: 13 };
  ws1.addRow([]);
  styleHeader(ws1.addRow(['Date', 'Voucher No', 'Supplier Invoice', 'Party', 'Item', 'Category', 'Unit', 'Qty', 'Rate (Excl. GST)', 'GST %', 'Amount', 'CGST', 'SGST', 'Total Amt']));
  ws1.columns = [
    { width: 13 }, { width: 13 }, { width: 20 }, { width: 24 },
    { width: 24 }, { width: 16 }, { width: 8  }, { width: 10 },
    { width: 17 }, { width: 8  }, { width: 14 }, { width: 12 }, { width: 12 }, { width: 14 },
  ];

  let rowIdx = 0;
  for (const rn of dailyNotes) {
    const dateVal = ((rn.invoiceDate || rn.createdAt)?.toISOString?.() || '').slice(0, 10);
    for (const item of rn.items || []) {
      const r = ws1.addRow([
        dateVal, rn.voucherNumber || '', rn.supplierInvoiceNumber || '', rn.partyName || '',
        item.itemName || '', item.category || '', item.unit || '',
        Number(item.quantity) || 0, Number(item.rate) || 0, Number(item.gstRate) || 0,
        Number(item.amount) || 0, Number(item.cgst) || 0, Number(item.sgst) || 0, Number(item.totalAmount) || 0,
      ]);
      applyEven(r, rowIdx++);
    }
  }
  if (dailyNotes.length === 0) ws1.addRow(['No purchase entries on this date']);

  // ── Sheet 2: Opening Stock ───────────────────────────────────────────────────
  const ws2 = wb.addWorksheet('Opening Stock');
  buildStockSheet(ws2, `${tenantName} — Opening Stock — ${dateStr}`, openBal, openDN, openDL, openMeta, unitMap);

  // ── Sheet 3: Closing Stock ───────────────────────────────────────────────────
  const ws3 = wb.addWorksheet('Closing Stock');
  buildStockSheet(ws3, `${tenantName} — Closing Stock — ${dateStr}`, closeBal, closeDN, closeDL, closeMeta, unitMap);

  return wb.xlsx.writeBuffer();
}

module.exports = { generateInventoryReportsExcel };
