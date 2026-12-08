import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChatRoundedIcon from '@mui/icons-material/ChatRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';

import { PAY_BY } from './payBy';
import { ago } from './QrOrderCard';

export const SERVICE = {
  waiter: { icon: RoomServiceRoundedIcon, title: 'Waiter needed', color: '#1d63c9' },
  bill: { icon: ReceiptLongRoundedIcon, title: 'Bill requested', color: '#0f8a5f' },
  message: { icon: ChatRoundedIcon, title: 'Note from the table', color: '#7b2fbf' }
};

// A waiter call, bill request or note a customer sent from their table.
export default function ServiceCard({ request, busy, onDone, onMakeBill }) {
  const kind = SERVICE[request.type] || SERVICE.message;
  const Icon = kind.icon;
  const pay = request.type === 'bill' ? PAY_BY[request.payBy] : null;
  return (
    <Paper variant="outlined" sx={{ p: 1, borderRadius: 2, borderLeft: `3px solid ${kind.color}`, height: '100%' }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Box sx={{ width: 32, height: 32, borderRadius: 1.5, bgcolor: `${kind.color}18`, color: kind.color, display: 'grid', placeItems: 'center' }}>
          <Icon fontSize="small" />
        </Box>
        <Box sx={{ flex: '1 1 140px', minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.3 }}>
            Table {request.tableName} · {kind.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {[request.customerName, ago(request.createdAt)].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ ml: 'auto' }}>
          {request.type === 'bill' && onMakeBill && (
            <Button size="small" variant="contained" color="primary" startIcon={<ReceiptLongRoundedIcon />} onClick={() => onMakeBill(request)}>
              {request.billPrinted ? 'Settle Bill' : 'Make Bill'}
            </Button>
          )}
          <Button size="small" variant="contained" disabled={busy} onClick={() => onDone(request)} sx={{ bgcolor: kind.color, color: '#fff', '&:hover': { bgcolor: kind.color, filter: 'brightness(0.92)' } }}>
          Done
          </Button>
        </Stack>
      </Stack>
      {pay && (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75, px: 1, py: 0.5, borderRadius: 1.5, bgcolor: `${kind.color}12`, color: kind.color }}>
          <pay.icon fontSize="small" />
          <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>
            Paying by {pay.label}. {pay.hint}
          </Typography>
        </Stack>
      )}
      {request.message && (
        <Typography variant="body2" sx={{ mt: 1, wordBreak: 'break-word' }}>
          “{request.message}”
        </Typography>
      )}
    </Paper>
  );
}

ServiceCard.propTypes = { request: PropTypes.object.isRequired, busy: PropTypes.bool, onDone: PropTypes.func.isRequired, onMakeBill: PropTypes.func };
