import { useState, useCallback } from 'react';
import {
  Box, Stack, Typography, TextField, InputAdornment, IconButton, Paper, Chip, Button,
  Dialog, DialogTitle, DialogContent, DialogActions, MenuItem, CircularProgress, Divider
} from '@mui/material';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import { useDispatch } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import MainCard from '../../../ui-component/cards/MainCard';
import {
  searchReceiptCollectionBills,
  collectRestaurantPartialPayment,
  collectOtherServicePartialPayment,
  collectBanquetPartialPayment
} from '../../../api/hotel';

// Receipt Collection Register (2026-11-03, agent.md) — standalone screen, deliberately separate
// from HotelGuestAccountDialog's own "Collect Payment" dialog (that one only ever shows ONE
// booking's bills, full-due-only). This searches every postToRoom bill across every booking
// (Restaurant/Other Services/Banquet), lets staff collect a partial or full amount against ONE
// specific bill — independent of the rest of that bill's folio and of any Day End lock on it. The
// bill's own businessDate is never touched; the payment/receipt date entered here is a separate
// field, defaulting to today but editable for a late-recorded payment.

const SOURCE_LABEL = { restaurant: 'Restaurant', 'other-services': 'Other Services', banquet: 'Banquet' };
const SOURCE_COLOR = { restaurant: '#00695c', 'other-services': '#6a1b9a', banquet: '#1565c0' };
const PAYMENT_MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi', label: 'UPI' },
  { value: 'banktransfer', label: 'Bank Transfer' },
  { value: 'btc', label: 'BTC' }
];

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const todayStr = () => new Date().toISOString().slice(0, 10);

function CollectPaymentDialog({ bill, open, onClose, onCollected }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();

  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  const [receiptDate, setReceiptDate] = useState(todayStr());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset form fields whenever a different bill is opened — must come after the state hooks
  // above, following agent.md rule 11 (useEffect after every derived const/state it references).
  const remainingDue = Number(bill?.remainingDue) || 0;

  // Seeds the form fresh every time a different bill is opened — wired to the Dialog's
  // TransitionProps.onEntered below instead of a useEffect, so there's no mount-order concern
  // with remainingDue (agent.md rule 11 is about useEffect specifically; a plain callback has no
  // such ordering constraint).
  const handleOpen = useCallback(() => {
    setAmount(remainingDue > 0 ? String(remainingDue) : '');
    setMode('cash');
    setReceiptDate(todayStr());
    setNotes('');
  }, [remainingDue]);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));

  const handleSubmit = async () => {
    const amt = Number(amount);
    if (!(amt > 0)) return notify('Enter a valid amount', 'error');
    if (amt > remainingDue + 0.5) return notify(`Amount exceeds remaining due (${fmt(remainingDue)})`, 'error');
    if (!mode) return notify('Select a payment mode', 'error');

    setSaving(true);
    try {
      const payload = { amount: amt, mode, receiptDate, notes };
      if (bill.source === 'restaurant') await collectRestaurantPartialPayment(bill._id, payload);
      else if (bill.source === 'other-services') await collectOtherServicePartialPayment(bill._id, payload);
      else if (bill.source === 'banquet') await collectBanquetPartialPayment(bill._id, payload);
      notify('Payment collected successfully', 'success');
      onCollected();
    } catch (err) {
      notify(err?.response?.data?.message || 'Failed to collect payment', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!bill) return null;

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullScreen={isMobile}
      fullWidth
      maxWidth="sm"
      TransitionProps={{ onEntered: handleOpen }}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <PaymentsRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Collect Payment</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {bill.billNo} · {SOURCE_LABEL[bill.source]}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} disabled={saving}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary">Bill Total</Typography>
              <Typography variant="body2" fontWeight={700}>{fmt(bill.totalAmount)}</Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary">Already Collected</Typography>
              <Typography variant="body2">{fmt(bill.alreadyCollected)}</Typography>
            </Stack>
            <Divider sx={{ my: 1 }} />
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" sx={{ fontWeight: 700 }}>Remaining Due</Typography>
              <Typography variant="body2" fontWeight={800} color="error.main">{fmt(remainingDue)}</Typography>
            </Stack>
          </Paper>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Receipt Amount</Typography>
            <TextField fullWidth type="number" value={amount} disabled
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }} />
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment Mode *</Typography>
            <TextField fullWidth select value={mode} onChange={(e) => setMode(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
              {PAYMENT_MODES.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
            </TextField>
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Payment Receipt Date <Box component="span" sx={{ fontWeight: 400 }}>(today — the day money is coming in)</Box>
            </Typography>
            <TextField fullWidth type="date" value={receiptDate} disabled
              InputLabelProps={{ shrink: true }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Notes</Typography>
            <TextField fullWidth multiline minRows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} disabled={saving} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={saving}
          sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {saving ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : 'Collect Payment'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function HotelReceiptCollection() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [query, setQuery] = useState('');
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);

  const runSearch = useCallback(async (q) => {
    setLoading(true);
    try {
      const data = await searchReceiptCollectionBills(q);
      setBills(data);
      setSearched(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleCollected = () => {
    setSelectedBill(null);
    runSearch(query);
  };

  return (
    <MainCard title="Receipt Collection Register" content={false}>
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Search any bill posted to a room (Restaurant, Other Services, or Banquet) and collect its
          full payment — independent of the rest of that guest's folio, and even if the folio's day
          is Day End locked.
        </Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 3 }}>
          <TextField
            fullWidth
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runSearch(query); }}
            placeholder="Search bill no, guest, room, company..."
            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" /></InputAdornment> }}
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          />
          <Button
            variant="contained"
            onClick={() => runSearch(query)}
            disabled={loading}
            fullWidth={isMobile}
            sx={{ borderRadius: 2, px: 3, whiteSpace: 'nowrap', background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' }}
          >
            {loading ? <CircularProgress size={20} sx={{ color: '#fff' }} /> : 'Search'}
          </Button>
        </Stack>

        {!searched && !loading && (
          <Paper variant="outlined" sx={{ p: 4, borderRadius: 2, textAlign: 'center' }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
            <Typography color="text.secondary">Search for a bill, or leave blank and press Search to list every currently due tagged bill.</Typography>
          </Paper>
        )}

        {searched && !loading && bills.length === 0 && (
          <Paper variant="outlined" sx={{ p: 4, borderRadius: 2, textAlign: 'center' }}>
            <Typography color="text.secondary">No due bills found{query ? ` for "${query}"` : ''}.</Typography>
          </Paper>
        )}

        <Stack spacing={1.5}>
          {bills.map((b) => (
            <Paper key={`${b.source}-${b._id}`} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
                    <Chip label={SOURCE_LABEL[b.source]} size="small"
                      sx={{ bgcolor: `${SOURCE_COLOR[b.source]}1a`, color: SOURCE_COLOR[b.source], fontWeight: 700 }} />
                    <Typography sx={{ fontWeight: 700 }}>{b.billNo}</Typography>
                    {b.roomNumber && <Chip label={`Room ${b.roomNumber}`} size="small" variant="outlined" />}
                  </Stack>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {b.guestName || b.companyName || '—'} {b.billDate ? `· Bill Date ${b.billDate}` : ''}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={3} alignItems="center" flexWrap="wrap">
                  <Box sx={{ textAlign: 'right' }}>
                    <Typography variant="caption" color="text.secondary" display="block">Remaining Due</Typography>
                    <Typography fontWeight={800} color="error.main">{fmt(b.remainingDue)}</Typography>
                  </Box>
                  <Button variant="contained" size="small" onClick={() => setSelectedBill(b)}
                    sx={{ borderRadius: 2, background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' }}>
                    Collect
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      </Box>

      <CollectPaymentDialog
        bill={selectedBill}
        open={!!selectedBill}
        onClose={() => setSelectedBill(null)}
        onCollected={handleCollected}
      />
    </MainCard>
  );
}
