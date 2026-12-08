// The customer's own copy of the bill, shown once staff have made it.
import { lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { cardSx } from './DineParts';
import { DISPLAY, PINE } from './dineTheme';
import { money, PAY_LABEL } from './dineUtils';

// The receipt template is only fetched once there is a bill to show.
const DineBill = lazy(() => import('./DineBill'));

export default function DineInvoice({ invoice, payBy, onPay, onChoosePay }) {
  return (
    <Box sx={{ ...cardSx, overflow: 'hidden' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ px: 2, py: 1.75, bgcolor: PINE, color: '#fff' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 18, color: '#fff' }}>Your bill · {money(invoice.total)}</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'rgba(255,255,255,0.8)' }}>
            {invoice.billNo}
            {invoice.tableName ? ` · Table ${invoice.tableName}` : ''}
          </Typography>
        </Box>
        <Chip size="small" color={invoice.paid ? 'success' : 'warning'} label={invoice.paid ? 'Paid' : 'Payment pending'} sx={{ fontWeight: 800 }} />
      </Stack>
      <Suspense fallback={<LinearProgress />}>
        <DineBill
          invoice={invoice}
          actions={
            !invoice.paid && (
              <>
                {onChoosePay && (
                  <Button variant="outlined" onClick={onChoosePay}>
                    {payBy ? `Paying by ${PAY_LABEL[payBy]} · change` : 'How will you pay?'}
                  </Button>
                )}
                {onPay && (
                  <Button variant="contained" onClick={onPay}>
                    Pay by UPI
                  </Button>
                )}
              </>
            )
          }
        />
      </Suspense>
    </Box>
  );
}

DineInvoice.propTypes = { invoice: PropTypes.object.isRequired, payBy: PropTypes.string, onPay: PropTypes.func, onChoosePay: PropTypes.func };
