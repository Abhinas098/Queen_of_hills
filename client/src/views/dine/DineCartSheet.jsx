import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PointOfSaleRoundedIcon from '@mui/icons-material/PointOfSaleRounded';

import { randomId } from '../../api/qrDine';
import { money } from './dineUtils';
import { cardSx, Heading, sheetPaper, Stepper, Totals, VegMark } from './DineParts';

function Field({ label, ...props }) {
  return (
    <Stack spacing={0.5} sx={{ flex: 1 }}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField fullWidth size="small" slotProps={{ htmlInput: { 'aria-label': label } }} {...props} />
    </Stack>
  );
}

Field.propTypes = { label: PropTypes.string.isRequired };

function PayChoice({ icon: Icon, label, selected, onClick }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={selected}
      sx={{ flex: 1, flexDirection: 'column', gap: 0.5, py: 1.5, borderRadius: '16px', border: '1.5px solid', borderColor: selected ? 'primary.main' : 'divider', bgcolor: selected ? 'rgba(217,83,30,0.06)' : 'background.paper', color: selected ? 'primary.main' : 'text.secondary' }}
    >
      <Icon />
      <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>{label}</Typography>
    </ButtonBase>
  );
}

PayChoice.propTypes = { icon: PropTypes.elementType, label: PropTypes.string, selected: PropTypes.bool, onClick: PropTypes.func };

const payload = (lines) => lines.map(({ itemId, rateLabel, addOns, modifiers, notes, quantity }) => ({ itemId, rateLabel, addOns, modifiers, notes, quantity }));

export default function DineCartSheet({ api, lines, ordering, hidePrices, onClose, onQuantity, onPlaced, onStale }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [name, setName] = useState(() => localStorage.getItem('dineName') || '');
  const [phone, setPhone] = useState(() => localStorage.getItem('dinePhone') || '');
  const [notes, setNotes] = useState('');
  const [method, setMethod] = useState('counter');
  // The same reference until the cart changes, so a retry after a lost reply cannot order twice.
  const reference = useRef({ cart: '', id: '' });

  const body = payload(lines);
  const cartText = JSON.stringify(body);

  useEffect(() => {
    if (cartText === '[]') return undefined;
    let current = true;
    setQuote(null);
    const timer = setTimeout(() => {
      api
        .quote(JSON.parse(cartText))
        .then((data) => {
          if (!current) return;
          setQuote(data);
          setError('');
        })
        .catch((failure) => {
          if (!current) return;
          setError(failure.message);
          if (failure.status === 409) onStale();
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [api, cartText]); // eslint-disable-line react-hooks/exhaustive-deps

  const place = async () => {
    if (ordering.requireName && !name.trim()) {
      setError('Please tell us your name');
      return;
    }
    if (reference.current.cart !== cartText) reference.current = { cart: cartText, id: randomId() };
    setSending(true);
    setError('');
    try {
      localStorage.setItem('dineName', name.trim());
      localStorage.setItem('dinePhone', phone.trim());
      const result = await api.order({
        clientRef: reference.current.id,
        items: body,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        notes: notes.trim(),
        // A guest or a host with prices hidden is not asked how to pay.
        paymentMethod: hidePrices ? 'counter' : method
      });
      onPlaced(result);
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) onStale();
    } finally {
      setSending(false);
    }
  };

  const placeText = !ordering.open ? 'Ordering is closed' : sending ? 'Sending…' : 'Place order';

  return (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: sheetPaper }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2.5, py: 1.75 }}>
        <Heading>Your order</Heading>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </Stack>
      <Stack spacing={1.5} sx={{ px: 2, pb: 2, overflowY: 'auto', '& > *': { flexShrink: 0 } }}>
        {!lines.length && (
          <Typography color="text.secondary" textAlign="center" sx={{ py: 5 }}>
            Your cart is empty.
          </Typography>
        )}
        {lines.length > 0 && (
          <Stack divider={<Box sx={{ borderTop: '1px solid', borderColor: 'divider' }} />} sx={{ ...cardSx, px: 1.75 }}>
            {lines.map((line) => (
              <Stack key={line.key} direction="row" spacing={1.25} alignItems="flex-start" sx={{ py: 1.5 }}>
                <Box sx={{ pt: 0.4 }}>
                  <VegMark veg={line.item.veg} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, lineHeight: 1.35 }}>
                    {line.item.name}
                    {line.rateLabel ? ` (${line.rateLabel})` : ''}
                  </Typography>
                  {line.addOnList.length > 0 && (
                    <Typography variant="body2" color="text.secondary">
                      + {line.addOnList.map((a) => a.name).join(', ')}
                    </Typography>
                  )}
                  {line.modifiers?.length > 0 && (
                    <Typography variant="body2" color="primary" sx={{ fontWeight: 600 }}>
                      {line.modifiers.map((p) => p.option).join(', ')}
                    </Typography>
                  )}
                  {line.notes && (
                    <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                      “{line.notes}”
                    </Typography>
                  )}
                  {!hidePrices && <Typography sx={{ fontWeight: 800, mt: 0.25 }}>{money(line.total)}</Typography>}
                </Box>
                <Stepper size="small" quantity={line.quantity} name={line.item.name} onChange={(n) => onQuantity(line.key, n)} />
              </Stack>
            ))}
          </Stack>
        )}

        {lines.length > 0 && (
          <>
            <Button variant="text" onClick={onClose} sx={{ alignSelf: 'flex-start' }}>
              + Add more items
            </Button>
            {!hidePrices && (
              <Box sx={{ ...cardSx, p: 2 }}>
                <Typography sx={{ fontWeight: 800, mb: 1 }}>Bill details</Typography>
                {quote ? <Totals totals={quote.totals} /> : !error && <CircularProgress size={22} />}
              </Box>
            )}
            <Stack spacing={1.5} sx={{ ...cardSx, p: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Field label={ordering.requireName ? 'Your name *' : 'Your name'} value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
                <Field label="Phone (optional)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 20))} />
              </Stack>
              <Field label="Anything else we should know?" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 300))} />
            </Stack>
            {ordering.upi && !hidePrices && (
              <Box>
                <Typography sx={{ fontWeight: 800, mb: 1, px: 0.5 }}>How will you pay?</Typography>
                <Stack direction="row" spacing={1.5}>
                  <PayChoice icon={PointOfSaleRoundedIcon} label="At the counter" selected={method === 'counter'} onClick={() => setMethod('counter')} />
                  <PayChoice icon={AccountBalanceWalletRoundedIcon} label="By UPI" selected={method === 'upi'} onClick={() => setMethod('upi')} />
                </Stack>
              </Box>
            )}
          </>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
      <Box sx={{ p: 2, bgcolor: 'background.paper', boxShadow: '0 -6px 20px rgba(40,30,15,0.07)' }}>
        <Button
          fullWidth
          size="large"
          variant="contained"
          disabled={!lines.length || !quote || sending || !ordering.open}
          onClick={place}
          sx={{ justifyContent: !hidePrices && quote && ordering.open ? 'space-between' : 'center' }}
        >
          <span>{placeText}</span>
          {!hidePrices && quote && ordering.open && <span>{money(quote.totals.total)}</span>}
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', mt: 1 }}>
          {ordering.autoAccept ? 'Your order goes straight to the kitchen.' : 'Our staff will confirm your order.'}
        </Typography>
      </Box>
    </Drawer>
  );
}

DineCartSheet.propTypes = {
  api: PropTypes.object.isRequired,
  lines: PropTypes.array.isRequired,
  ordering: PropTypes.object.isRequired,
  hidePrices: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onQuantity: PropTypes.func.isRequired,
  onPlaced: PropTypes.func.isRequired,
  onStale: PropTypes.func.isRequired
};
