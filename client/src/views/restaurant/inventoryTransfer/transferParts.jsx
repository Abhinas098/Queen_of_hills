import PropTypes from 'prop-types';

import Chip from '@mui/material/Chip';
import Typography from '@mui/material/Typography';

// Main counts stock in base units (GM, ML, PCS). A request may be typed in a bigger unit.
const UNIT_OPTIONS = {
  GM: [
    ['KG', 1000],
    ['GM', 1]
  ],
  ML: [
    ['L', 1000],
    ['ML', 1]
  ]
};

// Units a request line may use for an item whose Main stock is in `baseUnit`. The first is the default.
export const unitChoices = (baseUnit) => (UNIT_OPTIONS[baseUnit] || [[baseUnit, 1]]).map(([unit]) => unit);

// How many base units one `unit` holds (KG -> 1000 for a GM item).
export const unitFactor = (baseUnit, unit) => (UNIT_OPTIONS[baseUnit] || []).find(([u]) => u === unit)?.[1] || 1;

export const TARGET_LABEL = { bar: 'Bar', kitchen: 'Kitchen', puff: 'Puff' };

const STATUS_STYLE = {
  pending: { label: 'Pending', color: 'warning' },
  confirmed: { label: 'Confirmed', color: 'success' },
  rejected: { label: 'Rejected', color: 'default' },
  cancelled: { label: 'Cancelled', color: 'error' }
};

export function StatusChip({ status }) {
  const style = STATUS_STYLE[status] || { label: status, color: 'default' };
  return <Chip size="small" color={style.color} label={style.label} />;
}

StatusChip.propTypes = { status: PropTypes.string.isRequired };

export const fmtDate = (value) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC' });

const qtyText = (n) => String(Math.round((Number(n) || 0) * 10000) / 10000);

// One line per item of a request: what was asked, and what was approved once confirmed.
export function RequestItemLines({ request }) {
  return request.items.map((line) => (
    <Typography key={line._id} variant="body2">
      {line.itemName} — asked {qtyText(line.requestedQty)} {line.unit}
      {request.status === 'confirmed' ? `, sent ${qtyText(line.approvedQty)} ${line.unit}` : ''}
      {line.bottleSizeMl ? ` (${line.bottleSizeMl} ML bottles)` : ''}
    </Typography>
  ));
}

RequestItemLines.propTypes = { request: PropTypes.object.isRequired };

// Who did what, for the audit trail.
export const auditText = (r) => {
  if (r.status === 'confirmed') return `Confirmed by ${r.confirmedBy || '—'}`;
  if (r.status === 'rejected') return `Rejected by ${r.rejectedBy || '—'}`;
  if (r.status === 'cancelled') return `Cancelled by ${r.cancelledBy || '—'}`;
  return '';
};
