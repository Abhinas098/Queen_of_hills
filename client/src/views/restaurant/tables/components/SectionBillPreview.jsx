import { grossAmount, itemDiscountTotal, shownNote } from '../itemDiscount';
import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { formatINRPlainDecimal } from '../../../../utils/currency';
import { happyHourNote } from '../utils';

// Section-wise Bill (Tenant.sectionBillEnabled) — the on-screen preview of the section layout in
// BillReceiptDialog. Shown in place of the normal item list and totals only when the bill got a
// `sectionBill` (see ../sectionBill.js); the printed version is ../sectionReceiptHtml.js.

const pct = (n) => `${(Number(n) || 0).toFixed(2)}%`;

function Dashed() {
  return <Box sx={{ borderTop: '1px dashed rgba(0,0,0,0.25)', my: 1 }} />;
}

function Row({ label, value, bold = false, color, big = false }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={1}>
      <Typography variant={big ? 'h4' : 'caption'} fontWeight={bold ? 800 : 400} sx={{ color }}>
        {label}
      </Typography>
      <Typography variant={big ? 'h4' : 'caption'} fontWeight={bold ? 800 : 600} sx={{ color, whiteSpace: 'nowrap' }}>
        {value}
      </Typography>
    </Stack>
  );
}

Row.propTypes = {
  label: PropTypes.node,
  value: PropTypes.node,
  bold: PropTypes.bool,
  big: PropTypes.bool,
  color: PropTypes.string
};

function Section({ section, hideHsn }) {
  return (
    <Box>
      <Typography display="block" align="center" fontWeight={900} sx={{ mt: 2, mb: 0.75, fontSize: 16, letterSpacing: 0.5 }}>
        # {section.name} #
      </Typography>
      <Stack direction="row" sx={{ mt: 0.5 }}>
        <Typography variant="caption" fontWeight={700} sx={{ flexGrow: 1 }}>
          ITEM
        </Typography>
        <Typography variant="caption" fontWeight={700} sx={{ width: 48, textAlign: 'center' }}>
          QTY
        </Typography>
        <Typography variant="caption" fontWeight={700} sx={{ width: 56, textAlign: 'right' }}>
          RATE
        </Typography>
        <Typography variant="caption" fontWeight={700} sx={{ width: 60, textAlign: 'right' }}>
          AMT
        </Typography>
      </Stack>
      <Dashed />
      <Stack spacing={0.75}>
        {section.items.map((item, index) => (
          <Stack key={`${item.itemId || item.name}-${index}`} direction="row" alignItems="flex-start">
            <Box sx={{ flexGrow: 1, pr: 1, minWidth: 0 }}>
              <Typography variant="caption" sx={{ wordBreak: 'break-word' }}>
                {item.name}
              </Typography>
              {!hideHsn && item.hsn && (
                <Typography variant="caption" display="block" sx={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.2 }}>
                  HSN: {item.hsn}
                </Typography>
              )}
              {item.rateLabel && (
                <Typography variant="caption" display="block" sx={{ color: '#0891B2', fontSize: 9, lineHeight: 1.2 }}>
                  {item.rateLabel}
                </Typography>
              )}
              {shownNote(item) && (
                <Typography variant="caption" display="block" sx={{ color: '#92400E', fontStyle: 'italic', fontWeight: Number(item.itemDiscAmt) > 0 ? 800 : 400, fontSize: 9, lineHeight: 1.2 }}>
                  {shownNote(item)}
                </Typography>
              )}
              {happyHourNote(item) && (
                <Typography variant="caption" display="block" sx={{ color: '#5B21B6', fontSize: 9, lineHeight: 1.2 }}>
                  {happyHourNote(item)}
                </Typography>
              )}
            </Box>
            <Typography variant="caption" sx={{ width: 48, textAlign: 'center' }}>
              {item.selectedUom ? `${item.quantity} ${item.selectedUom}` : item.quantity}
            </Typography>
            <Typography variant="caption" sx={{ width: 56, textAlign: 'right' }}>
              {formatINRPlainDecimal(item.price)}
            </Typography>
            <Typography variant="caption" fontWeight={600} sx={{ width: 60, textAlign: 'right' }}>
              {formatINRPlainDecimal(grossAmount(item))}
            </Typography>
          </Stack>
        ))}
      </Stack>
      <Dashed />
      <Stack spacing={0.5}>
        <Row label={`Quantity: ${section.quantity}  ·  Gross`} value={formatINRPlainDecimal(section.gross + itemDiscountTotal(section.items))} />
        {itemDiscountTotal(section.items) > 0 && (
          <Row label="Item Discount" value={formatINRPlainDecimal(itemDiscountTotal(section.items))} color="#16A34A" bold big />
        )}
        {section.discount > 0 && (
          <Row label={`Discount @ ${pct(section.discountPct)}`} value={formatINRPlainDecimal(section.discount)} color="#16A34A" bold big />
        )}
        <Stack direction="row" justifyContent="space-between">
          <Typography fontWeight={800} fontSize={15}>Total</Typography>
          <Typography fontWeight={800} fontSize={15}>{formatINRPlainDecimal(section.taxable)}</Typography>
        </Stack>
        {(section.taxes || []).map((row) => (
          <Row key={`${row.label}-${row.rate}`} label={`Add @ ${pct(row.rate)} ${row.label}`} value={formatINRPlainDecimal(row.amount)} />
        ))}
        {Math.abs(section.roundOff || 0) >= 0.005 && (
          <Row label="Round Off" value={`${section.roundOff > 0 ? '+' : ''}${formatINRPlainDecimal(section.roundOff)}`} />
        )}
        <Row label={`${section.name} Bill`} value={formatINRPlainDecimal(section.total)} bold />
      </Stack>
      <Dashed />
    </Box>
  );
}

Section.propTypes = {
  section: PropTypes.object.isRequired,
  hideHsn: PropTypes.bool
};

export default function SectionBillPreview({ bill, hideHsn = false }) {
  return (
    <Box>
      <Dashed />
      {bill.sections.map((section) => (
        <Section key={section.name} section={section} hideHsn={hideHsn} />
      ))}
      <Stack spacing={0.5}>
        {bill.serviceCharge > 0 && (
          <Row
            label={bill.scPct > 0 ? `Service Charge (${bill.scPct}%)` : 'Service Charge'}
            value={formatINRPlainDecimal(bill.serviceCharge)}
          />
        )}
        {Math.abs(bill.roundOff || 0) >= 0.005 && (
          <Row label="Round Off" value={`${bill.roundOff > 0 ? '+' : ''}${formatINRPlainDecimal(bill.roundOff)}`} />
        )}
      </Stack>
      <Divider sx={{ my: 1.5 }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h4" fontWeight={900}>
          Net Bill
        </Typography>
        <Typography variant="h3" fontWeight={900} sx={{ color: '#FF6B35' }}>
          Rs.{formatINRPlainDecimal(bill.netBill)}
        </Typography>
      </Stack>
      {bill.amountInWords && (
        <Typography variant="caption" display="block" sx={{ mt: 0.75, color: 'text.secondary' }}>
          Rupees {bill.amountInWords} Only
        </Typography>
      )}
      <Dashed />
    </Box>
  );
}

SectionBillPreview.propTypes = {
  bill: PropTypes.object.isRequired,
  hideHsn: PropTypes.bool
};
