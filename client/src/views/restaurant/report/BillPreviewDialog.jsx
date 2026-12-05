import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { fetchBillingRegister } from '../../../api/restaurant';
import useAuth from '../../../hooks/useAuth';
import { withAbsoluteLogo } from '../tables/utils';
import useReceiptPreview from './useReceiptPreview';
import { buildReceiptConfig } from './BillingRegister';

// View-only bill preview (2026-11-25). Shows the bill as the Billing Register's Print Preview does
// (same row data, buildReceiptConfig and thermal HTML), with no print action.
export default function BillPreviewDialog({ bill, onClose }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig } = useAuth();
  const [row, setRow] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setRow(null);
    setMessage('');
    if (!bill) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const rows = await fetchBillingRegister({ search: bill.billNo });
        if (cancelled) return;
        const match = rows.find((r) => r.txId === bill.txId);
        if (match) setRow(match);
        // The Billing Register leaves cancelled bills out, so they have no preview there either.
        else setMessage('Preview is not available for this bill. Cancelled bills are not in the Billing Register.');
      } catch {
        if (!cancelled) setMessage('Could not load the bill. Please try again.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bill]);

  const html = useReceiptPreview(
    row
      ? {
          ...buildReceiptConfig(row, !!printConfig?.gstRegistered, !!printConfig?.vatRegistered, printConfig),
          restaurant: withAbsoluteLogo(printConfig) || undefined
        }
      : null,
    [row, printConfig]
  );

  return (
    <Dialog
      open={Boolean(bill)}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <Box sx={{ background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)', px: { xs: 2, sm: 3 }, py: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
              Bill Preview
            </Typography>
            {bill?.billNo && (
              <Chip label={bill.billNo} size="small" sx={{ mt: 0.5, color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', fontWeight: 700 }} />
            )}
          </Box>
          <IconButton size="small" onClick={onClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Box>

      <Box
        sx={{
          flex: 1,
          overflowY: 'auto',
          maxHeight: isMobile ? 'none' : '65vh',
          bgcolor: '#f1f5f9',
          py: 2.5,
          px: 2,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start'
        }}
      >
        {row && (
          <Box sx={{ bgcolor: '#fff', borderRadius: 2, boxShadow: '0 4px 24px rgba(0,0,0,0.12)', width: 300, maxWidth: '100%' }}>
            <iframe
              title="bill-preview"
              srcDoc={html}
              style={{ width: '100%', height: 500, border: 'none', display: 'block' }}
              onLoad={(e) => {
                const iframe = e.target;
                requestAnimationFrame(() => {
                  const doc = iframe.contentDocument;
                  const h = doc ? Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0) : 0;
                  if (h > 0) iframe.style.height = `${h}px`;
                });
              }}
            />
          </Box>
        )}
        {!row && message && (
          <Typography variant="body2" sx={{ color: '#475569', textAlign: 'center', py: 4 }}>
            {message}
          </Typography>
        )}
        {!row && !message && <CircularProgress sx={{ my: 4 }} />}
      </Box>

      <Stack direction="row" justifyContent="flex-end" sx={{ px: { xs: 2, sm: 3 }, py: 2, borderTop: '1px solid rgba(148,163,184,0.2)' }}>
        <Button variant="outlined" color="secondary" onClick={onClose} sx={{ borderRadius: 2, px: 3 }}>
          Close
        </Button>
      </Stack>
    </Dialog>
  );
}

BillPreviewDialog.propTypes = {
  bill: PropTypes.shape({ txId: PropTypes.string, billNo: PropTypes.string }),
  onClose: PropTypes.func.isRequired
};
