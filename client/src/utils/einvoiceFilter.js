// E-Invoice filter shared by every Billing Register (Sinclairs point 43) — Restaurant Billing
// Register, Hotel Billing, Hotel Consolidated Billing Report, Banquet Invoice list. Purely a
// display filter over rows already loaded: it reads einvoiceStatus/gstin, never writes or
// recomputes anything.
//
// "Applicable" mirrors exactly the condition each register already uses to show its Generate
// E-Invoice action: tenant has e-invoicing on AND the bill carries a buyer GSTIN AND it has not
// been generated AND it isn't a bar/liquor bill. (A cancelled IRN still counts as e-invoice
// related.)
//
// Bar/liquor sales are taxed under state VAT, not GST (see BillingRegister.jsx's own isBarPrint
// check), so GST e-invoicing never applies to them even when the bill carries a buyer GSTIN
// (e.g. a company guest who ordered at the bar).

export const EINVOICE_FILTER_OPTIONS = [
  { value: 'all',       label: 'All Bills' },
  { value: 'related',   label: 'E-Invoice Bills (Generated + Applicable)' },
  { value: 'generated', label: 'E-Invoice Generated' },
  { value: 'pending',   label: 'E-Invoice Applicable — Not Generated' },
];

export function isBarBill({ orderType, roomServiceBillMode } = {}) {
  return orderType === 'bar' || (orderType === 'room-service' && roomServiceBillMode === 'bar');
}

export function matchesEinvoiceFilter(filter, { einvoiceStatus, gstin, orderType, roomServiceBillMode }, einvoiceEnabled) {
  if (!filter || filter === 'all') return true;
  const status = einvoiceStatus || 'none';
  const generated = status === 'generated';
  const cancelled = status === 'cancelled';
  const applicable = !!einvoiceEnabled && !!String(gstin || '').trim() && !generated && !isBarBill({ orderType, roomServiceBillMode });
  if (filter === 'generated') return generated;
  if (filter === 'pending')   return applicable;
  if (filter === 'related')   return generated || cancelled || applicable;
  return true;
}
