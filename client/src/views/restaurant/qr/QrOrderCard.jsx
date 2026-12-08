import { memo, useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';

import useAuth from '../../../hooks/useAuth';

const REJECT_REASONS = ['Item not available', 'Kitchen is too busy', 'Kitchen is closed', 'Please order with our staff'];
const SHOWN = 4;

export const rupees = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const timeOf = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const ago = (value) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} d ago`;
};

export const ORDER_STATUS = {
  new: { label: 'Pending', color: 'warning' },
  accepted: { label: 'Accepted', color: 'success' },
  rejected: { label: 'Rejected', color: 'error' },
  cancelled: { label: 'Cancelled', color: 'default' },
  expired: { label: 'Expired', color: 'default' }
};

const STRIPE = { new: '#d97706', accepted: '#15803d', rejected: '#dc2626', cancelled: '#94a3b8', expired: '#94a3b8' };

// One order a customer placed from their phone, with the answers staff can give.
function QrOrderCard({ request, busy, onAccept, onReject, onPrint }) {
  const { printConfig } = useAuth();
  const [anchor, setAnchor] = useState(null);
  const [all, setAll] = useState(false);
  const status = ORDER_STATUS[request.status] || ORDER_STATUS.expired;
  const stripe = STRIPE[request.status] || STRIPE.expired;
  const items = all ? request.items : request.items.slice(0, SHOWN);
  const hidden = request.items.length - items.length;
  const claimed = request.payment?.upiRef;
  const canPrint = request.status === 'accepted' && request.order && onPrint;

  return (
    <Paper
      variant="outlined"
      sx={{ height: '100%', display: 'flex', flexDirection: 'column', borderRadius: 2.5, overflow: 'hidden', borderTop: `3px solid ${stripe}`, transition: 'box-shadow .15s', '&:hover': { boxShadow: '0 6px 18px rgba(15,23,42,0.09)' } }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1.25, pt: 1, pb: 0.75 }}>
        <Box sx={{ minWidth: 36, height: 36, px: 0.75, flexShrink: 0, borderRadius: 1.5, bgcolor: `${stripe}17`, color: stripe, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14 }}>
          {request.tableName}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.3 }}>
            {request.customerName || 'Guest'}
          </Typography>
          <Typography noWrap variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }} title={[request.requestNo, request.orderNo, request.customerPhone].filter(Boolean).join(' · ')}>
            {request.requestNo} · {ago(request.createdAt)} · {request.via.toUpperCase()}
          </Typography>
        </Box>
        <Chip size="small" color={status.color} variant={request.status === 'new' ? 'filled' : 'outlined'} label={status.label} sx={{ height: 20, fontSize: 11, fontWeight: 700 }} />
      </Stack>

      <Stack spacing={0.25} sx={{ px: 1.25, pb: 0.75, flex: 1 }}>
        {(request.orderNo || request.customerPhone) && (
          <Typography noWrap variant="caption" color="text.secondary">
            {[request.orderNo, request.customerPhone].filter(Boolean).join(' · ')} · {timeOf(request.createdAt)}
          </Typography>
        )}
        {items.map((item, index) => (
          <Box key={`${item.menuItem}-${item.rateLabel}-${index}`}>
            <Stack direction="row" spacing={0.75} alignItems="baseline">
              <Typography sx={{ minWidth: 22, fontSize: 12.5, fontWeight: 800, color: 'text.secondary' }}>{item.quantity}×</Typography>
              <Typography sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600 }}>
                {item.name}
                {item.rateLabel ? ` (${item.rateLabel})` : ''}
              </Typography>
              <Typography sx={{ fontSize: 12.5 }}>{rupees(item.quantity * item.unitPrice)}</Typography>
            </Stack>
            {item.notes && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', pl: 3.5, lineHeight: 1.3 }}>
                {item.notes}
              </Typography>
            )}
          </Box>
        ))}
        {(hidden > 0 || all) && request.items.length > SHOWN && (
          <Button size="small" onClick={() => setAll((v) => !v)} sx={{ alignSelf: 'flex-start', p: 0, minWidth: 0, fontSize: 12 }}>
            {all ? 'Show less' : `+ ${hidden} more`}
          </Button>
        )}
        {request.notes && (
          <Typography sx={{ mt: 0.5, px: 1, py: 0.5, borderRadius: 1.5, bgcolor: '#fff7e6', fontSize: 12.5 }}>“{request.notes}”</Typography>
        )}
        {claimed && (
          <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'warning.dark' }}>
            Says paid by UPI, reference {request.payment.upiRef}. Check the money before settling.
          </Typography>
        )}
        {request.rejectReason && (
          <Typography color="error" sx={{ fontSize: 12 }}>
            {request.rejectReason}
          </Typography>
        )}
      </Stack>

      <Box sx={{ px: 1.25, py: 0.9, bgcolor: 'grey.50', borderTop: 1, borderColor: 'divider' }}>
        <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center">
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: 15, lineHeight: 1.2 }}>{rupees(request.estimate?.total)}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.2 }}>
              {request.payment?.method === 'upi' ? 'Pays by UPI' : 'Pays at counter'}
            </Typography>
          </Box>
          {canPrint && (
            <Button size="small" variant="outlined" startIcon={<PrintRoundedIcon />} onClick={() => onPrint(request)} sx={{ borderRadius: 1.5 }}>
              {printConfig?.botEnabled ? 'Print Order' : 'Print KOT'}
            </Button>
          )}
        </Stack>
        {request.status === 'new' && (
          <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }}>
            <Button size="small" variant="outlined" color="error" disabled={busy} onClick={(e) => setAnchor(e.currentTarget)} sx={{ flex: 1, minWidth: 0, borderRadius: 1.5 }}>
              Reject
            </Button>
            <Button size="small" variant="contained" startIcon={<CheckRoundedIcon />} disabled={busy} onClick={() => onAccept(request)} sx={{ flex: 2, minWidth: 0, borderRadius: 1.5, bgcolor: '#15803d', color: '#fff', boxShadow: 'none', '&:hover': { bgcolor: '#166534' } }}>
              Accept
            </Button>
          </Stack>
        )}
      </Box>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} sx={{ zIndex: 1600 }}>
        {REJECT_REASONS.map((reason) => (
          <MenuItem
            key={reason}
            onClick={() => {
              setAnchor(null);
              onReject(request, reason);
            }}
          >
            {reason}
          </MenuItem>
        ))}
      </Menu>
    </Paper>
  );
}

QrOrderCard.propTypes = {
  request: PropTypes.object.isRequired,
  busy: PropTypes.bool,
  onAccept: PropTypes.func.isRequired,
  onReject: PropTypes.func.isRequired,
  onPrint: PropTypes.func
};

// The page reads the list every few seconds: a card is drawn again only when what it shows changed.
const unchanged = (a, b) => a.busy === b.busy && a.onAccept === b.onAccept && a.onReject === b.onReject && a.onPrint === b.onPrint && JSON.stringify(a.request) === JSON.stringify(b.request) && ago(a.request.createdAt) === ago(b.request.createdAt);

export default memo(QrOrderCard, unchanged);
