// GST Reports (2026-10-04) — pure aggregation of the normalized voucher list built by
// gstReportController.js into the 5 GSTR-1 style reports. Server-side so a full-year range never
// ships every bill to the browser — only the finished report rows (and one page of drill-down
// vouchers at a time) leave the server.
//
// Voucher: { vchType, billNo, date, partyName, gstin, billingStateCode, cancelled, invoiceAmount, lines[] }
// Line:    { supply:'taxable', hsn, uqc, qty, taxable, rate, igst, cgst, sgst, cess }
//        | { supply:'exempt',  hsn, uqc, qty, value }   (0% / nil-rated — no tax fields, agent.md §8)
//        | { supply:'non-gst', hsn, uqc, qty, value }   (alcohol/beer — outside GST scope, CGST §9(1))

const NIL_CATEGORIES = [
  { key: "inter-reg",   label: "Interstate supplies to registered person" },
  { key: "inter-unreg", label: "Interstate supplies to unregistered person" },
  { key: "intra-reg",   label: "Intrastate supplies to registered person" },
  { key: "intra-unreg", label: "Intrastate supplies to unregistered person" },
];

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const natCmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const lineTax = (l) => r2(l.igst + l.cgst + l.sgst + l.cess);
const sumBy = (arr, f) => r2(arr.reduce((s, x) => s + f(x), 0));
const MONEY_KEYS = ["taxable", "igst", "cgst", "sgst", "cess", "tax", "invoice"];

// Party name / GSTIN substring + exact voucher type — applied before every report.
function filterVouchers(vouchers, { party, vchType } = {}) {
  const q = String(party || "").trim().toLowerCase();
  const vt = vchType && vchType !== "ALL" ? vchType : null;
  if (!q && !vt) return vouchers;
  return vouchers.filter((v) => {
    if (vt && v.vchType !== vt) return false;
    if (q && !String(v.partyName).toLowerCase().includes(q) && !String(v.gstin).toLowerCase().includes(q)) return false;
    return true;
  });
}

// Value of a voucher's TAXABLE portion incl. its round-off — invoiceAmount minus any non-taxable
// (exempt or non-gst) lines on the same bill, spread across GST slabs by each slab's own taxable+tax share.
function taxableInvoiceShare(v, slabLines) {
  const taxLines = v.lines.filter((l) => l.supply === "taxable");
  const all = sumBy(taxLines, (l) => l.taxable + lineTax(l));
  const part = sumBy(slabLines, (l) => l.taxable + lineTax(l));
  const nonTaxableValue = sumBy(v.lines.filter((l) => l.supply === "exempt" || l.supply === "non-gst"), (l) => l.value);
  const portion = Math.max(0, r2(v.invoiceAmount - nonTaxableValue)) || all;
  return all > 0 ? r2((portion * part) / all) : part;
}

// Unknown state on either side → intrastate (every bill in this app is charged CGST+SGST).
function nilCategory(v, company) {
  const reg = !!v.gstin;
  const ourState = String(company?.gstin || "").slice(0, 2) || String(company?.stateCode || "").padStart(2, "0");
  const theirState = reg ? v.gstin.slice(0, 2) : String(v.billingStateCode || "").trim().padStart(2, "0");
  const known = (s) => /^\d{2}$/.test(s) && s !== "00";
  const inter = known(ourState) && known(theirState) && theirState !== ourState;
  return `${inter ? "inter" : "intra"}-${reg ? "reg" : "unreg"}`;
}

function buildB2B(vouchers) {
  const map = new Map();
  vouchers.forEach((v) => {
    if (!v.gstin) return;
    const lines = v.lines.filter((l) => l.supply === "taxable");
    if (!lines.length) return;
    const row = map.get(v.gstin) || { gstin: v.gstin, partyName: v.partyName, count: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0, invoice: 0 };
    row.count += 1;
    row.taxable = r2(row.taxable + sumBy(lines, (l) => l.taxable));
    row.igst = r2(row.igst + sumBy(lines, (l) => l.igst));
    row.cgst = r2(row.cgst + sumBy(lines, (l) => l.cgst));
    row.sgst = r2(row.sgst + sumBy(lines, (l) => l.sgst));
    row.cess = r2(row.cess + sumBy(lines, (l) => l.cess));
    row.tax = r2(row.tax + sumBy(lines, lineTax));
    row.invoice = r2(row.invoice + taxableInvoiceShare(v, lines));
    map.set(v.gstin, row);
  });
  return [...map.values()].sort((a, b) => natCmp(a.gstin, b.gstin));
}

// One detail row per (unregistered voucher, GST rate) — feeds the B2C summary and its drill-down.
function buildB2CDetails(vouchers) {
  const out = [];
  vouchers.forEach((v) => {
    if (v.gstin) return;
    const byRate = new Map();
    v.lines.filter((l) => l.supply === "taxable").forEach((l) => {
      byRate.set(l.rate, [...(byRate.get(l.rate) || []), l]);
    });
    byRate.forEach((lines, rate) => {
      out.push({
        rate, date: v.date, partyName: v.partyName, vchType: v.vchType, billNo: v.billNo,
        taxable: sumBy(lines, (l) => l.taxable), igst: sumBy(lines, (l) => l.igst),
        cgst: sumBy(lines, (l) => l.cgst), sgst: sumBy(lines, (l) => l.sgst), cess: sumBy(lines, (l) => l.cess),
        tax: sumBy(lines, lineTax), invoice: taxableInvoiceShare(v, lines),
      });
    });
  });
  return out;
}

function buildB2CSummary(details) {
  const map = new Map();
  details.forEach((d) => {
    const row = map.get(d.rate) || { rate: d.rate, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0, invoice: 0, count: 0 };
    MONEY_KEYS.forEach((k) => { row[k] = r2(row[k] + d[k]); });
    row.count += 1;
    map.set(d.rate, row);
  });
  return [...map.values()].sort((a, b) => a.rate - b.rate);
}

function buildNilDetails(vouchers, company) {
  const out = [];
  vouchers.forEach((v) => {
    const exemptLines = v.lines.filter((l) => l.supply === "exempt");
    const nonGstLines = v.lines.filter((l) => l.supply === "non-gst");
    if (!exemptLines.length && !nonGstLines.length) return;
    out.push({
      category: nilCategory(v, company), date: v.date, partyName: v.partyName, vchType: v.vchType, billNo: v.billNo,
      nil: 0, exempt: sumBy(exemptLines, (l) => l.value), nonGst: sumBy(nonGstLines, (l) => l.value), invoice: v.invoiceAmount,
    });
  });
  return out;
}

function buildNilSummary(details) {
  return NIL_CATEGORIES.map((c) => {
    const rows = details.filter((d) => d.category === c.key);
    return { ...c, nil: sumBy(rows, (r) => r.nil), exempt: sumBy(rows, (r) => r.exempt), nonGst: sumBy(rows, (r) => r.nonGst), count: rows.length };
  });
}

function buildHsn(vouchers) {
  const sections = { B2B: new Map(), B2C: new Map() };
  vouchers.forEach((v) => {
    const sec = sections[v.gstin ? "B2B" : "B2C"];
    v.lines.forEach((l) => {
      const exempt = l.supply === "exempt" || l.supply === "non-gst";
      const rate = exempt ? 0 : l.rate;
      const key = `${l.hsn}|${l.uqc}|${rate}`;
      const row = sec.get(key) || { hsn: l.hsn || "—", uqc: l.uqc || "NA", rate, qty: 0, total: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, tax: 0 };
      row.qty += Number(l.qty) || 0;
      if (exempt) {
        row.taxable = r2(row.taxable + l.value);
        row.total = r2(row.total + l.value);
      } else {
        row.taxable = r2(row.taxable + l.taxable);
        row.igst = r2(row.igst + l.igst);
        row.cgst = r2(row.cgst + l.cgst);
        row.sgst = r2(row.sgst + l.sgst);
        row.cess = r2(row.cess + l.cess);
        row.tax = r2(row.tax + lineTax(l));
        row.total = r2(row.total + l.taxable + lineTax(l));
      }
      sec.set(key, row);
    });
  });
  const sortRows = (m) => [...m.values()].sort((a, b) => natCmp(a.hsn, b.hsn) || a.rate - b.rate);
  return { B2B: sortRows(sections.B2B), B2C: sortRows(sections.B2C) };
}

// Cancelled vouchers count here (and only here).
function buildDocs(vouchers) {
  const map = new Map();
  vouchers.forEach((v) => {
    const row = map.get(v.vchType) || { vchType: v.vchType, nos: [], count: 0, cancelled: 0 };
    if (v.billNo) row.nos.push(v.billNo);
    row.count += 1;
    if (v.cancelled) row.cancelled += 1;
    map.set(v.vchType, row);
  });
  return [...map.values()].map((r) => {
    const sorted = r.nos.sort(natCmp);
    return { vchType: r.vchType, from: sorted[0] || "—", to: sorted[sorted.length - 1] || "—", count: r.count, cancelled: r.cancelled, net: r.count - r.cancelled };
  }).sort((a, b) => natCmp(a.vchType, b.vchType));
}

// One detail row per B2B voucher — feeds the per-GSTIN drill-down.
function buildB2BDetails(vouchers) {
  const out = [];
  vouchers.forEach((v) => {
    if (!v.gstin) return;
    const lines = v.lines.filter((l) => l.supply === "taxable");
    if (!lines.length) return;
    out.push({
      gstin: v.gstin, date: v.date, partyName: v.partyName, vchType: v.vchType, billNo: v.billNo,
      taxable: sumBy(lines, (l) => l.taxable), igst: sumBy(lines, (l) => l.igst),
      cgst: sumBy(lines, (l) => l.cgst), sgst: sumBy(lines, (l) => l.sgst), cess: sumBy(lines, (l) => l.cess),
      tax: sumBy(lines, lineTax), invoice: taxableInvoiceShare(v, lines),
    });
  });
  return out.sort((a, b) => natCmp(a.date, b.date) || natCmp(a.gstin, b.gstin));
}

// Totals over every given row (never just one page).
function totalsOf(rows, keys) {
  return Object.fromEntries(keys.map((k) => [k, sumBy(rows, (r) => r[k])]));
}

module.exports = {
  NIL_CATEGORIES, MONEY_KEYS,
  filterVouchers, buildB2B, buildB2BDetails, buildB2CDetails, buildB2CSummary, buildNilDetails, buildNilSummary, buildHsn, buildDocs, totalsOf,
};
