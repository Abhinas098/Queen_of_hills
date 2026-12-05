// Section-wise Bill (Tenant.sectionBillEnabled) — splits one restaurant bill's items into Bill
// Sections for printing. Tax comes from buildTaxedItems, the same per-item calculation checkout,
// Tally, e-invoice and GST reports use, so a section's tax is the real billed tax (Stock Group
// rate when the item has one). Nothing here is saved; it only shapes the printed bill.
const { batchMenuData, buildTaxedItems } = require("./restaurantBillItems");

const OTHERS = "Others";
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const normalizeCategory = (value) => String(value || "").trim().toLowerCase();

// category -> { name, order } from the saved Bill Sections (already sorted).
function sectionIndex(sections) {
  const byCategory = new Map();
  sections.forEach((section, order) => {
    (section.categories || []).forEach((category) => {
      const key = normalizeCategory(category);
      if (key && !byCategory.has(key)) byCategory.set(key, { name: section.name, order });
    });
  });
  return byCategory;
}

// Tax rows for one section, one row per tax and rate: GST prints as CGST and SGST rows, VAT as one.
// Items with no tax add no row, so a section with no tax has no tax rows at all.
function taxRows(taxedItems) {
  const rows = new Map();
  const add = (label, rate, amount) => {
    const key = `${label}:${rate}`;
    if (!rows.has(key)) rows.set(key, { label, rate, amount: 0 });
    rows.get(key).amount += amount;
  };
  taxedItems.forEach((item) => {
    if (item.taxType === "GST") {
      add("CGST", item.cgstRate, item.cgstAmount);
      add("SGST", item.sgstRate, item.sgstAmount);
    } else if (item.taxType === "VAT") {
      add("VAT", item.vatRate, item.vatAmount);
    }
  });
  const order = { CGST: 0, SGST: 1, VAT: 2 };
  return [...rows.values()]
    .map((row) => ({ ...row, amount: round2(row.amount) }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => a.rate - b.rate || order[a.label] - order[b.label]);
}

/**
 * @param items        bill lines [{ itemId, isOpenItem, category, quantity, unitPrice }] in print order
 * @param discount     whole-bill discount amount
 * @param sections     saved Bill Sections, sorted for printing
 * @param tenantFlags  { gstRegistered, vatRegistered }
 * @param businessDate the bill's business date (Stock Group rates are dated)
 * @returns { sections: [{ name, itemIndexes, quantity, gross, discount, taxable, taxes, tax, total }],
 *            gross, discount, tax, total }
 */
async function buildSectionBill({ items, discount, sections, tenantFlags, businessDate }) {
  const gross = round2(items.reduce((sum, i) => sum + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0));
  const billDiscount = Math.min(Math.max(0, Number(discount) || 0), gross);
  const pseudoTx = { items, subtotal: round2(gross - billDiscount), businessDate };
  const menuDataById = await batchMenuData([pseudoTx]);
  const registered = Boolean(tenantFlags.gstRegistered || tenantFlags.vatRegistered);
  // Same gate as checkout: an unregistered tenant's bill has no tax at all.
  const taxed = buildTaxedItems(pseudoTx, menuDataById, { ...tenantFlags, openItemHsnCode: "" });

  const byCategory = sectionIndex(sections);
  const groups = new Map();
  items.forEach((item, index) => {
    const menuData = menuDataById[String(item.itemId || "")] || {};
    const category = normalizeCategory(item.isOpenItem ? item.category : (menuData.category || item.category));
    const section = byCategory.get(category) || { name: OTHERS, order: Number.MAX_SAFE_INTEGER };
    if (!groups.has(section.name)) groups.set(section.name, { ...section, itemIndexes: [] });
    groups.get(section.name).itemIndexes.push(index);
  });

  const result = [...groups.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ name, itemIndexes }) => {
      const lines = itemIndexes.map((i) => taxed[i]);
      const sectionGross = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
      const taxable = round2(lines.reduce((sum, l) => sum + l.taxableValue, 0));
      const taxes = registered ? taxRows(lines) : [];
      const tax = round2(taxes.reduce((sum, row) => sum + row.amount, 0));
      return {
        name,
        itemIndexes,
        quantity: round3(itemIndexes.reduce((sum, i) => sum + (Number(items[i].quantity) || 0), 0)),
        gross: sectionGross,
        discount: round2(sectionGross - taxable),
        taxable,
        taxes,
        tax,
        total: round2(taxable + tax),
      };
    });

  return {
    sections: result,
    gross: round2(result.reduce((sum, s) => sum + s.gross, 0)),
    discount: round2(result.reduce((sum, s) => sum + s.discount, 0)),
    tax: round2(result.reduce((sum, s) => sum + s.tax, 0)),
    total: round2(result.reduce((sum, s) => sum + s.total, 0)),
  };
}

// What a bill with two or more sections is payable as: every section is rounded to a whole rupee on
// its own (so is the service charge) and those are added. null for a one-section bill, which keeps
// the one round off on its total. Same rule as sectionRounding() in the client's sectionBill.js.
function sectionPayable(data, serviceCharge) {
  if (!data?.sections || data.sections.length < 2) return null;
  return data.sections.reduce((sum, s) => sum + Math.round(s.total), 0) + Math.round(Number(serviceCharge) || 0);
}

module.exports = { buildSectionBill, sectionPayable, normalizeCategory, OTHERS };
