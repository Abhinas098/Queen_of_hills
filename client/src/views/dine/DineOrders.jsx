import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import QRCode from 'qrcode';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import EventBusyRoundedIcon from '@mui/icons-material/EventBusyRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import SportsEsportsRoundedIcon from '@mui/icons-material/SportsEsportsRounded';
import SentimentSatisfiedAltRoundedIcon from '@mui/icons-material/SentimentSatisfiedAltRounded';
import SoupKitchenRoundedIcon from '@mui/icons-material/SoupKitchenRounded';

import { money, PAY_LABEL, STAGES } from './dineUtils';
import DineInvoice from './DineInvoice';
import { cardSx, Heading, Totals } from './DineParts';
import DineReview from './DineReview';
import { PINE } from './dineTheme';

const numbers = (order) => [order.requestNo, order.orderNo].filter(Boolean).join(' · ');
const whose = (order) => (order.own ? 'Your order' : order.by ? `Ordered by ${order.by}` : 'Ordered at your table');
const nameOf = (item) => `${item.name}${item.rateLabel ? ` (${item.rateLabel})` : ''}`;
const clock = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const LIVE = ['new', 'preparing', 'ready', 'served'];
const STEPS = ['Sent', 'Preparing', 'Ready', 'Served'];
const HERO = {
  new: { icon: HourglassTopRoundedIcon, title: 'Order sent!', text: 'Waiting for the restaurant to confirm it.', step: 0, color: '#b26a00' },
  preparing: { icon: SoupKitchenRoundedIcon, title: 'Cooking now', text: 'The kitchen is preparing your order.', step: 1, color: PINE },
  ready: { icon: RoomServiceRoundedIcon, title: 'Your order is ready', text: 'It is on its way to your table.', step: 2, color: '#2e7d4f' },
  served: { icon: SentimentSatisfiedAltRoundedIcon, title: 'Enjoy your meal', text: 'Everything in this order has been served.', step: 3, color: '#2e7d4f' }
};

// The money goes straight to the restaurant's UPI ID. The page cannot see whether it arrived, so the
// customer sends the reference number and staff check it.
function UpiDialog({ api, upi, payment, onClose, onDone }) {
  const [image, setImage] = useState('');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const link = `upi://pay?pa=${encodeURIComponent(upi.id)}&pn=${encodeURIComponent(upi.name)}&am=${payment.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(payment.note)}`;

  useEffect(() => {
    QRCode.toDataURL(link, { width: 220, margin: 1 })
      .then(setImage)
      .catch(() => setImage(''));
  }, [link]);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api.paid(payment.orderId, reference);
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Pay {money(payment.amount)} by UPI</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} alignItems="center">
          <Button variant="contained" fullWidth href={link}>
            Open a UPI app
          </Button>
          {image && <Box component="img" src={image} alt="UPI payment code" sx={{ width: 220, height: 220 }} />}
          <Typography variant="body2" color="text.secondary">
            {upi.id}
          </Typography>
          <Stack spacing={0.5} sx={{ width: '100%' }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              After paying, enter the UPI reference number
            </Typography>
            <TextField fullWidth size="small" value={reference} onChange={(e) => setReference(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 40))} />
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Staff check the payment before your bill is closed.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ width: '100%' }}>
              {error}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="outlined" disabled={reference.length < 6 || busy} onClick={send}>
          I have paid
        </Button>
      </DialogActions>
    </Dialog>
  );
}

UpiDialog.propTypes = {
  api: PropTypes.object,
  upi: PropTypes.object,
  payment: PropTypes.object,
  onClose: PropTypes.func,
  onDone: PropTypes.func
};

function Steps({ current, color }) {
  return (
    <Stack direction="row" aria-label={`Step ${current + 1} of ${STEPS.length}: ${STEPS[current]}`}>
      {STEPS.map((step, index) => {
        const done = index <= current;
        return (
          <Box key={step} sx={{ flex: 1, textAlign: 'center', position: 'relative' }}>
            {index > 0 && <Box sx={{ position: 'absolute', top: 11, right: '50%', width: '100%', height: 3, bgcolor: done ? color : 'divider' }} />}
            <Box
              sx={{
                position: 'relative',
                zIndex: 1,
                mx: 'auto',
                width: 25,
                height: 25,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                bgcolor: done ? color : '#fff',
                border: '2px solid',
                borderColor: done ? color : 'divider',
                color: '#fff',
                boxShadow: index === current ? `0 0 0 5px ${color}22` : 'none'
              }}
            >
              {done && <CheckRoundedIcon sx={{ fontSize: 15 }} />}
            </Box>
            <Typography sx={{ mt: 0.75, fontSize: 12, fontWeight: index === current ? 800 : 500, color: done ? 'text.primary' : 'text.secondary' }}>{step}</Typography>
          </Box>
        );
      })}
    </Stack>
  );
}

Steps.propTypes = { current: PropTypes.number.isRequired, color: PropTypes.string.isRequired };

function Lines({ items, hidePrices }) {
  return (
    <Stack spacing={0.9}>
      {items.map((item, index) => (
        <Stack key={`${nameOf(item)}-${index}`} direction="row" spacing={1.25} alignItems="flex-start" sx={{ textDecoration: item.cancelled ? 'line-through' : 'none', opacity: item.cancelled ? 0.5 : 1 }}>
          <Box sx={{ minWidth: 28, px: 0.5, borderRadius: '8px', bgcolor: 'background.default', textAlign: 'center', fontSize: 13, fontWeight: 800, lineHeight: '22px' }}>
            {item.quantity}×
          </Box>
          <Typography sx={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>{nameOf(item)}</Typography>
          {!hidePrices && <Typography sx={{ fontSize: 14.5 }}>{money(item.quantity * item.unitPrice)}</Typography>}
        </Stack>
      ))}
    </Stack>
  );
}

Lines.propTypes = { items: PropTypes.array.isRequired, hidePrices: PropTypes.bool };

function LiveOrder({ order, hidePrices, upi, onCancel, onPay }) {
  const hero = HERO[order.stage];
  const Icon = hero.icon;
  const waiting = order.stage === 'new';
  return (
    <Box sx={{ ...cardSx, overflow: 'hidden' }}>
      <Stack alignItems="center" spacing={1} sx={{ px: 2, pt: 3, pb: 2.5, textAlign: 'center', background: `linear-gradient(180deg, ${hero.color}14, transparent)` }}>
        <Box
          sx={{
            width: 76,
            height: 76,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            bgcolor: hero.color,
            color: '#fff',
            animation: waiting || order.stage === 'preparing' ? 'dinePulse 2s ease-out infinite' : 'none',
            '@keyframes dinePulse': { '0%': { boxShadow: `0 0 0 0 ${hero.color}55` }, '100%': { boxShadow: `0 0 0 18px ${hero.color}00` } },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
          }}
        >
          <Icon sx={{ fontSize: 38 }} />
        </Box>
        <Heading sx={{ fontSize: 24 }}>{hero.title}</Heading>
        <Typography color="text.secondary" sx={{ fontSize: 14.5 }}>
          {hero.text}
        </Typography>
        <Chip size="small" label={whose(order)} color={order.own ? 'primary' : 'default'} sx={{ fontWeight: 700 }} />
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary', fontWeight: 700 }}>
          {numbers(order)} · {clock(order.createdAt)}
        </Typography>
      </Stack>
      <Box sx={{ px: 1, pb: 2 }}>
        <Steps current={hero.step} color={hero.color} />
      </Box>
      <Box sx={{ mx: 2, py: 2, borderTop: '1px dashed', borderColor: 'divider' }}>
        <Lines items={order.items} hidePrices={hidePrices} />
        {!hidePrices && waiting && (
          <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontWeight: 800 }}>Order total</Typography>
            <Typography sx={{ fontWeight: 800 }}>{money(order.estimate.total)}</Typography>
          </Stack>
        )}
        {order.payment.upiRef && !hidePrices && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            UPI reference {order.payment.upiRef} sent to the staff.
          </Typography>
        )}
      </Box>
      {waiting && order.own && (
        <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap sx={{ px: 2, pb: 2 }}>
          <Button color="inherit" sx={{ color: 'error.main' }} onClick={() => onCancel(order.id)}>
            Cancel order
          </Button>
          {upi && !hidePrices && order.payment.method === 'upi' && !order.payment.upiRef && (
            <Button variant="contained" onClick={() => onPay({ orderId: order.id, amount: order.estimate.total, note: order.requestNo })}>
              Pay {money(order.estimate.total)}
            </Button>
          )}
        </Stack>
      )}
    </Box>
  );
}

LiveOrder.propTypes = { order: PropTypes.object.isRequired, hidePrices: PropTypes.bool, upi: PropTypes.object, onCancel: PropTypes.func.isRequired, onPay: PropTypes.func.isRequired };

function PastOrder({ order, hidePrices }) {
  const stage = STAGES[order.stage] || STAGES.closed;
  const missed = ['rejected', 'cancelled', 'expired'].includes(order.stage);
  return (
    <Box sx={{ ...cardSx, p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
        {missed ? <EventBusyRoundedIcon color="error" fontSize="small" /> : <ReceiptLongRoundedIcon color="secondary" fontSize="small" />}
        <Typography sx={{ flex: 1, fontWeight: 800, fontSize: 14 }}>
          {numbers(order)} · {clock(order.createdAt)}
        </Typography>
        <Chip size="small" color={stage.color} label={stage.label} />
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -0.75, mb: 1 }}>
        {whose(order)}
      </Typography>
      <Lines items={order.items} hidePrices={hidePrices} />
      {order.rejectReason && (
        <Alert severity="warning" sx={{ mt: 1.25 }}>
          {order.rejectReason}
        </Alert>
      )}
    </Box>
  );
}

PastOrder.propTypes = { order: PropTypes.object.isRequired, hidePrices: PropTypes.bool };

export default function DineOrders({ api, data, upi, hidePrices, onChanged, onMenu, onPlay, onAskBill, onNewVisit }) {
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');

  const cancel = async (id) => {
    try {
      await api.cancel(id);
      setError('');
    } catch (failure) {
      setError(failure.message);
    }
    onChanged();
  };

  if (!data) return <LinearProgress />;
  const live = data.orders.filter((o) => LIVE.includes(o.stage));
  const onBill = live.find((o) => o.own && o.stage !== 'new') || live.find((o) => o.stage !== 'new');
  const ended = Boolean(data.visit?.ended);
  const cooking = live.some((o) => ['new', 'preparing'].includes(o.stage));
  const invoices = hidePrices ? [] : data.invoices || [];
  // What a bill already lists is not shown again, and a finished visit shows only its bill and review.
  const past = ended ? [] : data.orders.filter((o) => !LIVE.includes(o.stage) && !(invoices.length && ['billed', 'closed'].includes(o.stage)));
  const due = invoices.some((invoice) => !invoice.paid);

  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      {ended && (
        <Box sx={{ ...cardSx, p: 2, textAlign: 'center' }}>
          <Typography sx={{ fontWeight: 800 }}>This visit is complete. Thank you!</Typography>
          <Typography color="text.secondary" sx={{ fontSize: 13.5, mb: 1.25 }}>
            Still at the table? Start again to order more.
          </Typography>
          <Button variant="contained" color="secondary" onClick={onNewVisit}>
            Start a new visit
          </Button>
        </Box>
      )}
      {!data.orders.length && !invoices.length && !ended && (
        <Stack alignItems="center" spacing={1.5} sx={{ py: 7, textAlign: 'center' }}>
          <Box sx={{ ...cardSx, width: 88, height: 88, borderRadius: '50%', display: 'grid', placeItems: 'center' }}>
            <RestaurantMenuRoundedIcon color="primary" sx={{ fontSize: 40 }} />
          </Box>
          <Heading>Nothing ordered yet</Heading>
          <Typography color="text.secondary">Your orders will appear here, with their progress.</Typography>
        </Stack>
      )}

      {invoices.map((invoice) => (
        <DineInvoice
          key={invoice.id}
          invoice={invoice}
          payBy={data.service?.billPayBy}
          onPay={upi && onBill && !invoice.paid ? () => setPayment({ orderId: onBill.id, amount: invoice.total, note: invoice.billNo }) : undefined}
          onChoosePay={onBill && !invoice.paid ? onAskBill : undefined}
        />
      ))}

      {data.review && <DineReview key={data.visit.id} api={api} visit={data.visit.id} review={data.review} onSent={onChanged} />}

      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ ...cardSx, p: 2 }}>
        <SportsEsportsRoundedIcon color="primary" sx={{ fontSize: 36 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }}>{cooking ? 'Play while we cook' : 'Games for your table'}</Typography>
          <Typography color="text.secondary" sx={{ fontSize: 13 }}>
            Ludo, Dots &amp; Boxes, Word Chest and more
          </Typography>
        </Box>
        <Button variant="contained" onClick={onPlay}>
          Play
        </Button>
      </Stack>

      {live.map((order) => (
        <LiveOrder key={order.id} order={order} hidePrices={hidePrices} upi={upi} onCancel={cancel} onPay={setPayment} />
      ))}

      {!ended && (
        <Button size="large" variant={data.orders.length ? 'outlined' : 'contained'} onClick={onMenu}>
          {data.orders.length ? '+ Order something more' : 'Browse the menu'}
        </Button>
      )}

      {data.bill && !hidePrices && !due && (
        <Box sx={{ ...cardSx, overflow: 'hidden' }}>
          <Box sx={{ px: 2, py: 1.5, bgcolor: 'secondary.main', color: '#fff' }}>
            <Typography sx={{ fontWeight: 800 }}>Table bill so far</Typography>
            <Typography sx={{ fontSize: 12.5, opacity: 0.8 }}>Everything ordered at this table</Typography>
          </Box>
          <Stack spacing={1.5} sx={{ p: 2 }}>
            <Lines items={data.bill.items} />
            <Box sx={{ borderTop: '1px dashed', borderColor: 'divider', pt: 1.5 }}>
              <Totals totals={data.bill.totals} />
            </Box>
            {onAskBill && (
              <Button variant="contained" color="secondary" onClick={onAskBill}>
                {!data.service?.bill
                  ? 'Ask for the bill'
                  : data.service.billPayBy
                    ? `Bill requested · paying by ${PAY_LABEL[data.service.billPayBy]} · change`
                    : 'Bill requested · tell us how you will pay'}
              </Button>
            )}
            {upi && onBill && (
              <Button variant="contained" onClick={() => setPayment({ orderId: onBill.id, amount: data.bill.totals.total, note: onBill.requestNo })}>
                Pay the table bill by UPI
              </Button>
            )}
            <Typography variant="caption" color="text.secondary" textAlign="center">
              The final bill is made at the counter.
            </Typography>
          </Stack>
        </Box>
      )}

      {past.length > 0 && (
        <>
          <Heading sx={{ fontSize: 18, pt: 1 }}>Earlier</Heading>
          {past.map((order) => (
            <PastOrder key={order.id} order={order} hidePrices={hidePrices} />
          ))}
        </>
      )}

      {payment && (
        <UpiDialog
          api={api}
          upi={upi}
          payment={payment}
          onClose={() => setPayment(null)}
          onDone={() => {
            setPayment(null);
            onChanged();
          }}
        />
      )}
    </Stack>
  );
}

DineOrders.propTypes = {
  api: PropTypes.object.isRequired,
  data: PropTypes.object,
  upi: PropTypes.object,
  hidePrices: PropTypes.bool,
  onChanged: PropTypes.func.isRequired,
  onMenu: PropTypes.func.isRequired,
  onPlay: PropTypes.func.isRequired,
  onNewVisit: PropTypes.func.isRequired,
  onAskBill: PropTypes.func
};
