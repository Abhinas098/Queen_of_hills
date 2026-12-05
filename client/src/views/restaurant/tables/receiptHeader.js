// Company header lines of the restaurant bill. With Tenant.compactBillHeaderEnabled: address, city,
// PIN and state in one paragraph, phone with email, then GSTIN, and FSSAI at the very end of the bill.
// Off: one line for each field, FSSAI in the header.
const clean = (value) => String(value || '').trim().replace(/,+$/, '');
const labelled = (label, value) => (value ? `${label}: ${value}` : '');

function addressLine(R) {
  const parts = [R.address, R.city, R.pin, R.stateName].map(clean).filter(Boolean);
  // A city or state already written in the address is not repeated.
  return parts.filter((part, index) => !parts.slice(0, index).some((earlier) => earlier.toLowerCase().includes(part.toLowerCase()))).join(', ');
}

// `bareGstin`: the on-screen default preview shows the GST number without its label.
export function headerLines(R, { bareGstin = false } = {}) {
  if (!R) return [];
  const lines = R.compactBillHeaderEnabled
    ? [
        addressLine(R),
        [labelled('Tel', R.tel), R.email].filter(Boolean).join(' | '),
        labelled('GSTIN', R.gstin)
      ]
    : [
        R.address,
        R.city,
        labelled('PIN', R.pin),
        labelled('State', R.stateName),
        labelled('Tel', R.tel),
        labelled('Email', R.email),
        bareGstin ? R.gstin : labelled('GSTIN', R.gstin),
        labelled('FSSAI', R.fssai)
      ];
  return lines.filter(Boolean);
}

export const endLine = (R) => (R?.compactBillHeaderEnabled ? labelled('FSSAI', R.fssai) : '');
