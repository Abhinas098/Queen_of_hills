// Flattens each module's existing Tally Sales Voucher mapper output (mapTransaction/mapHotelSale/
// mapOtherServiceSale/mapBanquetSale) into one line-per-item row shape matching the Tally Excel
// import template ("Accounting Voucher" sheet: Date/Bill Number/Supplier.../Item Name/Stock Group/
// Unit/HSN.../GST Rate/Type of Supply/Quantity/Item Rate per/Discount/Item Amount/CGST/SGST/gross
// total/Round Off/invoice total) the user supplied as the target format for the Sync to Tally →
// Sales Report export. Pure functions, no DB access — callers (tallySyncExportController.js) do
// the fetching and pass each module's own already-correct mapper output straight in.

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

function toDateOnly(d) {
  if (!d) return '';
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

// Supplier/party columns (per agent.md §8 — absent, never zeroed/guessed):
//   BTC/company party → company name + its GST number (address/pincode are not tracked anywhere
//     in this project's party records today, so those two columns stay blank).
//   Guest-only bill → guest name only, GST/address columns blank.
//   Plain cash bill with neither → every column blank, same as the sample row.
function resolveSupplier({ name, company, gstin }) {
  if (company) return { supplierName: company, supplierAddress: '', supplierPincode: '', supplierGst: gstin || '' };
  if (name)    return { supplierName: name,    supplierAddress: '', supplierPincode: '', supplierGst: '' };
  return { supplierName: '', supplierAddress: '', supplierPincode: '', supplierGst: '' };
}

function flattenRestaurantSale(sale) {
  const supplier = resolveSupplier({ name: sale.party?.name, company: sale.party?.company, gstin: sale.party?.gstin });
  const date = sale.businessDate || toDateOnly(sale.date);
  const items = sale.items || [];
  if (!items.length) return [];

  return items.map((it, idx) => {
    const isLast = idx === items.length - 1;
    return {
      date, billNumber: sale.billNo,
      ...supplier,
      itemName: it.name || '', stockGroup: '', unit: it.unit || 'nos',
      hsn: it.hsn || '', gstRate: it.gstRate || it.vatRate || 0,
      typeOfSupply: 'services',
      quantity: it.quantity || 0, rate: it.rate || 0, discount: it.discount || 0,
      itemAmount: it.taxableValue || 0,
      cgst: it.cgstAmount || 0, sgst: it.sgstAmount || 0,
      grossTotal: round2((it.taxableValue || 0) + (it.cgstAmount || 0) + (it.sgstAmount || 0) + (it.vatAmount || 0)),
      roundOff: isLast ? (sale.roundOff || 0) : null,
      invoiceTotal: isLast ? sale.netPayable : null,
    };
  });
}

// Hotel Room Sales has no per-SKU catalog — it's already bucketed by GST slab at billing time
// (gstSlabs.accom5Total/accom18Total for room+plan, svc5Total/svc18Total for bundled extra
// charges/services). One row per non-zero slab, which is the real granularity Tally/GST actually
// needs for this ledger (not an invented item breakdown).
function flattenHotelRoomSale(sale) {
  const supplier = resolveSupplier({ name: sale.party?.name, company: sale.party?.company, gstin: sale.party?.gstin });
  const date = sale.businessDate || toDateOnly(sale.date);
  const slabs = sale.gstSlabs || {};
  const buckets = [
    { amount: slabs.accom5Total,  cgst: slabs.accomCgst5,  gstRate: 5,  itemName: 'Room Accommodation' },
    { amount: slabs.accom18Total, cgst: slabs.accomCgst18, gstRate: 18, itemName: 'Room Accommodation' },
    { amount: slabs.svc5Total,    cgst: slabs.svcCgst5,    gstRate: 5,  itemName: 'Hotel Services (bundled)' },
    { amount: slabs.svc18Total,   cgst: slabs.svcCgst18,   gstRate: 18, itemName: 'Hotel Services (bundled)' },
  ].filter((b) => Number(b.amount) > 0);
  if (!buckets.length) return [];

  return buckets.map((b, idx) => {
    const isLast = idx === buckets.length - 1;
    const cgst = Number(b.cgst) || 0;
    return {
      date, billNumber: sale.billNo,
      ...supplier,
      itemName: b.itemName, stockGroup: '', unit: 'nos',
      hsn: sale.sacCode || '996311', gstRate: b.gstRate,
      typeOfSupply: 'services',
      quantity: 1, rate: b.amount, discount: 0,
      itemAmount: b.amount,
      cgst, sgst: cgst,
      grossTotal: round2(b.amount + cgst + cgst),
      roundOff: isLast ? (sale.roundOff || 0) : null,
      invoiceTotal: isLast ? round2((sale.totalAmount || 0) + (sale.taxAmount || 0) + (sale.roundOff || 0)) : null,
    };
  });
}

// Other Services already carries a real per-line gstRate/sacCode (no slab bucketing needed) —
// server/controller/tallyHotelController.js's mapOtherServiceSale comment confirms this.
function flattenHotelOtherServiceSale(sale) {
  const supplier = resolveSupplier({ name: sale.party?.name, company: sale.party?.company, gstin: sale.party?.gstin });
  const date = sale.businessDate || toDateOnly(sale.date);
  const services = sale.services || [];
  if (!services.length) return [];

  return services.map((s, idx) => {
    const isLast = idx === services.length - 1;
    const half = (Number(s.gstRate) || 0) / 2;
    const amount = Number(s.amount) || 0;
    const cgst = round2(amount * half / 100);
    return {
      date, billNumber: sale.billNo,
      ...supplier,
      itemName: s.serviceName || s.description || 'Service', stockGroup: '', unit: 'nos',
      hsn: s.sacCode || '', gstRate: Number(s.gstRate) || 0,
      typeOfSupply: 'services',
      quantity: 1, rate: amount, discount: 0,
      itemAmount: amount,
      cgst, sgst: cgst,
      grossTotal: round2(amount + cgst + cgst),
      roundOff: isLast ? (sale.roundOff || 0) : null,
      invoiceTotal: isLast ? round2((sale.totalAmount || 0)) : null,
    };
  });
}

// Banquet bills are billed as one lump sum (hall charge + per-pax + additional charges, taxed
// together) — no per-line GST breakdown exists on BanquetReservation, so this is one row per bill.
function flattenBanquetSale(sale) {
  const supplier = resolveSupplier({
    name: sale.party?.guestName, company: sale.party?.companyName, gstin: sale.party?.gstin,
  });
  const date = sale.businessDate || toDateOnly(sale.paymentDate);
  const taxableValue = Number(sale.billTaxableValue) || 0;
  const cgst = Number(sale.billCgstAmount) || 0;
  const sgst = Number(sale.billSgstAmount) || 0;
  const gstRate = taxableValue > 0 ? round2(((cgst + sgst) / taxableValue) * 100) : 0;

  return [{
    date, billNumber: sale.billNo,
    ...supplier,
    itemName: `Banquet - ${sale.eventType || 'Function'}`, stockGroup: '', unit: 'nos',
    hsn: sale.sacCode || '', gstRate,
    typeOfSupply: 'services',
    quantity: 1, rate: taxableValue, discount: Number(sale.billDiscountAmount) || 0,
    itemAmount: taxableValue,
    cgst, sgst,
    grossTotal: round2(taxableValue + cgst + sgst),
    roundOff: 0,
    invoiceTotal: Number(sale.billFinalAmount) || 0,
  }];
}

module.exports = {
  flattenRestaurantSale, flattenHotelRoomSale, flattenHotelOtherServiceSale, flattenBanquetSale,
  resolveSupplier, toDateOnly, round2,
};
