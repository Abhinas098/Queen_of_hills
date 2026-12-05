import PropTypes from 'prop-types';

import Chip from '@mui/material/Chip';

const statusStyles = {
  Available: { bgcolor: '#DCFCE7', color: '#166534' },
  Occupied: { bgcolor: '#FEE2E2', color: '#B91C1C' },
  Reserved: { bgcolor: '#FEF3C7', color: '#B45309' },
  Cleaning: { bgcolor: '#E2E8F0', color: '#475569' },
  // Not a real RestaurantTable.status value — a display-only override for Occupied tables whose
  // active order has had its Final Bill printed (order.billPrinted / table.billPrinted, see
  // ProcessPaymentDialog + brain.md §26). Distinct indigo so it can't be confused with any of the
  // 4 real statuses above; table.status itself stays "Occupied" so unrelated status === 'Occupied'
  // checks elsewhere (TableCard, useRestaurantFloor, etc.) are unaffected.
  'Bill Printed': { bgcolor: '#E0E7FF', color: '#3730A3' },
  'Split Bill Printed': { bgcolor: '#FEF3C7', color: '#92400E' },
  // Split Bill in progress (2026-08-13, agent.md) — also display-only, same convention as 'Bill
  // Printed' above: layered on top of the real status (table.splitBillSession is non-null and not
  // yet cleared by the completing checkout), never a real RestaurantTable.status value. Takes
  // priority over 'Bill Printed' when both are true, since a pending split is the more actionable
  // state to surface.
  'Split Bill': { bgcolor: '#FFEDD5', color: '#C2410C' }
};

export default function StatusChip({ status, billPrinted = false, hasSplitSession = false, isSplitPrinted = false, size = 'small' }) {
  const effectiveStatus = isSplitPrinted && status === 'Occupied'
    ? 'Split Bill Printed'
    : hasSplitSession && status === 'Occupied'
      ? 'Split Bill'
      : billPrinted && status === 'Occupied' ? 'Bill Printed' : status;
  return <Chip label={effectiveStatus} size={size} sx={{ borderRadius: 999, fontWeight: 800, letterSpacing: '0.04em', ...statusStyles[effectiveStatus] }} />;
}

StatusChip.propTypes = {
  billPrinted: PropTypes.bool,
  hasSplitSession: PropTypes.bool,
  isSplitPrinted: PropTypes.bool,
  size: PropTypes.oneOf(['small', 'medium']),
  status: PropTypes.string.isRequired
};
