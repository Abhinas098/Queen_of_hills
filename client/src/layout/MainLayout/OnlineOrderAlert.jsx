import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onLiveChange } from '../../utils/liveSignals';
import { useDispatch, useStore } from 'react-redux';
import { useNavigate } from 'react-router-dom';

// material-ui
import { keyframes } from '@mui/system';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Slide from '@mui/material/Slide';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import NavigateBeforeRoundedIcon from '@mui/icons-material/NavigateBeforeRounded';
import NavigateNextRoundedIcon from '@mui/icons-material/NavigateNextRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import VolumeOffRoundedIcon from '@mui/icons-material/VolumeOffRounded';
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded';

// project imports
import useAuth from '../../hooks/useAuth';
import { hasPermission } from '../../utils/accessControl';
import { acceptOnlineOrder, fetchPendingOnlineOrders, rejectOnlineOrder } from '../../api/onlineOrders';
import { refreshRestaurantOperations } from '../../store/slices/restaurant';
import { getAutoKot, isAudioReady, startRinging, stopRinging, unlockAudio } from '../../utils/orderRingtone';
import OnlineKotDialog from '../../views/restaurant/onlineOrders/OnlineKotDialog';
import { isDirectKot, printAcceptedOrder, printOrderKot } from '../../views/restaurant/onlineOrders/onlinePrint';

// ==============================|| ONLINE ORDER ALERT ||============================== //
// Sits above every page (MainLayout wraps every signed-in route). While an online order waits for
// an answer it rings, flashes the tab title, and shows the order with Accept / Reject right here, so
// staff never have to leave the screen they are on. The sound repeats until the order is answered
// or the sound is muted (a new order un-mutes it).

// New orders arrive by the live signal; this timed read is the safety net.
const POLL_MS = 15000;
const PREP_CHOICES = [10, 15, 20, 30, 45];
const REJECT_REASONS = ['Item not available', 'Kitchen is too busy', 'Restaurant is closing', 'Outside delivery area', 'Other'];
const LATE_AFTER_SECONDS = 60;

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(225, 29, 72, 0.55); }
  70% { box-shadow: 0 0 0 14px rgba(225, 29, 72, 0); }
  100% { box-shadow: 0 0 0 0 rgba(225, 29, 72, 0); }
`;
const shake = keyframes`
  0%, 100% { transform: rotate(0); }
  15% { transform: rotate(14deg); }
  30% { transform: rotate(-12deg); }
  45% { transform: rotate(9deg); }
  60% { transform: rotate(-6deg); }
  75% { transform: rotate(3deg); }
`;

const rupees = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function OnlineOrderAlert() {
  const dispatch = useDispatch();
  const store = useStore();
  const navigate = useNavigate();
  const { user, modules, printConfig } = useAuth();

  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({});
  const [skewMs, setSkewMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [prep, setPrep] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [rejectAnchor, setRejectAnchor] = useState(null);
  const [toast, setToast] = useState(null);
  const [kotOrder, setKotOrder] = useState(null);
  const seenIds = useRef(new Set());

  const eligible =
    Boolean(user) &&
    !user.isSuperAdmin &&
    // Online Orders is switched on per company (Tenant.onlineOrdersEnabled); without it nothing is polled or shown.
    printConfig?.onlineOrdersEnabled === true &&
    (!modules || modules.includes('restaurant') || modules.includes('takeaway')) &&
    hasPermission(user, 'online-orders');
  const hasOrders = orders.length > 0;
  const shouldRing = eligible && hasOrders && !muted;
  const safeIndex = Math.min(activeIndex, Math.max(0, orders.length - 1));
  const order = orders[safeIndex] || null;
  const prepMinutes = prep ?? settings.defaultPrepMinutes ?? 20;

  // Returns false when polling should stop for good: the server has no such route (not restarted since the update),
  // or this person has no access (401 / 403), or the company has the feature off. A temporary failure (network,
  // 5xx, 429) keeps what is on screen and is retried, slower each time, so a struggling server is not hammered.
  const load = useCallback(async () => {
    try {
      const result = await fetchPendingOnlineOrders();
      setOrders(result.orders);
      setSettings(result.settings || {});
      if (result.serverTime) setSkewMs(new Date(result.serverTime).getTime() - Date.now());
      return { ok: true };
    } catch (error) {
      const status = Number(error?.status) || 0;
      const permanent = typeof error === 'string' || [401, 403, 404].includes(status);
      return { ok: false, permanent };
    }
  }, []);

  // A new or answered order on any device is read at once.
  useEffect(() => {
    if (!eligible) return undefined;
    const live = onLiveChange(load, { background: true });
    return live.stop;
  }, [eligible, load]);

  // Poll for waiting orders.
  useEffect(() => {
    if (!eligible) return undefined;
    let stopped = false;
    let failures = 0;
    let timer = null;
    const tick = async () => {
      const result = await load();
      if (stopped) return;
      if (result.ok) failures = 0;
      else if (result.permanent) return;
      else failures += 1;
      timer = window.setTimeout(tick, Math.min(30000, POLL_MS * 2 ** Math.min(failures, 3)));
    };
    tick();
    const onVisible = () => {
      if (document.hidden || stopped) return;
      window.clearTimeout(timer);
      failures = 0;
      tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [eligible, load]);

  // A one-second clock for the waiting timers, only while something is waiting.
  useEffect(() => {
    if (!hasOrders) return undefined;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasOrders]);

  // An order this screen has not seen yet: un-mute, open the banner, and tell the OS if the tab is hidden.
  useEffect(() => {
    const fresh = orders.filter((o) => !seenIds.current.has(o.id));
    if (!fresh.length) return;
    fresh.forEach((o) => seenIds.current.add(o.id));
    setMuted(false);
    setMinimized(false);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
      try {
        const first = fresh[0];

        new Notification(`New online order — ${first.source}`, {
          body: `${first.orderNo} · ${rupees(first.total)}`,
          tag: `online-order-${first.id}`,
          requireInteraction: true
        });
      } catch (e) {
        /* some mobile browsers only allow notifications through a service worker */
      }
    }
  }, [orders]);

  // Sound: ring while an order waits and the user has not muted it.
  useEffect(() => {
    if (shouldRing) startRinging();
    else stopRinging();
    return () => stopRinging();
  }, [shouldRing]);

  // Browsers keep audio locked until the page is touched once. Unlock on the first touch/key press,
  // and show the "tap to enable sound" strip until then.
  useEffect(() => {
    if (!eligible) return undefined;
    const unlock = () => {
      unlockAudio().then((ready) => setAudioReady(ready));
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [eligible]);

  useEffect(() => {
    if (!shouldRing) return undefined;
    setAudioReady(isAudioReady());
    const timer = window.setInterval(() => setAudioReady(isAudioReady()), 1000);
    return () => window.clearInterval(timer);
  }, [shouldRing]);

  // Flash the tab title so a waiting order is noticed from another tab.
  useEffect(() => {
    if (!hasOrders) return undefined;
    const original = document.title;
    let on = false;
    const timer = window.setInterval(() => {
      on = !on;
      document.title = on ? `🔔 (${orders.length}) New online order` : original;
    }, 1000);
    return () => {
      window.clearInterval(timer);
      document.title = original;
    };
  }, [hasOrders, orders.length]);

  const waitedSeconds = useMemo(() => {
    if (!order) return 0;
    return Math.max(0, Math.floor((nowMs + skewMs - new Date(order.receivedAt).getTime()) / 1000));
  }, [order, nowMs, skewMs]);

  const enableSound = async () => {
    setAudioReady(await unlockAudio());
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        Notification.requestPermission();
      } catch (e) {
        /* permission prompt not supported here */
      }
    }
  };

  const showToast = (message, severity = 'success', order = null) => setToast({ message, severity, order });

  const printContext = () => ({ store, printConfig, userName: user?.name || '' });

  const handleAccept = async () => {
    if (!order || busyId) return;
    setBusyId(order.id);
    try {
      const result = await acceptOnlineOrder(order.id, prepMinutes);
      setOrders((list) => list.filter((o) => o.id !== order.id));
      const warning = result.kitchenWarning || result.platformWarning;
      showToast(
        warning || `${order.orderNo} accepted · ready in about ${prepMinutes} min`,
        warning ? 'warning' : 'success',
        result.data?.id ? result.data : order
      );
      // Direct printing for this restaurant ID, if chosen in Print Stations. Otherwise this device opens
      // the KOT print screen when that switch is on (Notification Settings → Online orders).
      const accepted = result.data?.id ? result.data : order;
      printAcceptedOrder(accepted, printContext()).then((printed) => {
        if (!printed && getAutoKot()) setKotOrder(accepted);
      });
      dispatch(refreshRestaurantOperations());
    } catch (error) {
      showToast(error?.message || 'Could not accept the order', 'error');
      load();
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async (reason) => {
    setRejectAnchor(null);
    if (!order || busyId) return;
    // Dyno cannot reject a Swiggy order: it has to be rejected in the Swiggy partner app first.
    const isSwiggy = order.platform?.vendor === 'swiggy';
    if (
      isSwiggy &&
      !window.confirm('Swiggy orders cannot be rejected from here. Reject it in the Swiggy partner app first. Have you done that?')
    )
      return;
    setBusyId(order.id);
    try {
      await rejectOnlineOrder(order.id, reason, isSwiggy);
      setOrders((list) => list.filter((o) => o.id !== order.id));
      showToast(`${order.orderNo} rejected`, 'info');
    } catch (error) {
      showToast(error?.message || 'Could not reject the order', 'error');
      load();
    } finally {
      setBusyId('');
    }
  };

  // After an accept the toast offers the kitchen ticket and the Online Orders page, so the order
  // can be printed straight away without hunting for it.
  const toastView = (
    <>
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={toast?.order ? 12000 : 4500}
        onClose={(event, reason) => reason !== 'clickaway' && setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ zIndex: 1700 }}
      >
        {toast ? (
          <Alert
            onClose={() => setToast(null)}
            severity={toast.severity}
            variant="filled"
            sx={{ width: '100%', alignItems: 'center' }}
            action={
              toast.order ? (
                <Stack direction="row" spacing={0.5}>
                  <Button
                    color="inherit"
                    size="small"
                    sx={{ fontWeight: 800 }}
                    onClick={() => {
                      if (isDirectKot(toast.order)) printOrderKot(toast.order, printContext());
                      else setKotOrder(toast.order);
                      setToast(null);
                    }}
                  >
                    Print KOT
                  </Button>
                  <Button
                    color="inherit"
                    size="small"
                    sx={{ fontWeight: 800 }}
                    onClick={() => {
                      navigate('/online-orders');
                      setToast(null);
                    }}
                  >
                    View
                  </Button>
                </Stack>
              ) : undefined
            }
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
      <OnlineKotDialog order={kotOrder} onClose={() => setKotOrder(null)} />
    </>
  );

  if (!eligible) return null;
  // While a kitchen ticket is open for printing, keep the alert out of its way (it still rings).
  if (!hasOrders || !order || kotOrder) return toastView;

  const isLate = waitedSeconds >= LATE_AFTER_SECONDS;
  const itemCount = order.items.reduce((sum, line) => sum + line.quantity, 0);
  const summary = order.items
    .slice(0, 3)
    .map((line) => `${line.quantity}× ${line.name}`)
    .join(', ');
  const extraLines = Math.max(0, order.items.length - 3);
  const paymentLabel =
    order.paymentMode === 'cod'
      ? `Collect ${rupees(order.total)} (cash on delivery)`
      : order.paymentMode === 'prepaid'
        ? 'Paid online'
        : '';
  const busy = busyId === order.id;

  // Slim bar: the sound keeps ringing, the cashier keeps working, one tap brings the order back.
  if (minimized) {
    return (
      <>
        <Box
          sx={{
            position: 'fixed',
            top: 8,
            left: 0,
            right: 0,
            zIndex: 1600,
            display: 'flex',
            justifyContent: 'center',
            px: 1,
            pointerEvents: 'none'
          }}
        >
          <Paper
            elevation={10}
            onClick={() => setMinimized(false)}
            sx={{
              pointerEvents: 'auto',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              px: 2,
              py: 0.75,
              borderRadius: 6,
              bgcolor: '#E11D48',
              color: '#fff',
              animation: `${pulse} 1.6s infinite`
            }}
          >
            <NotificationsActiveRoundedIcon sx={{ fontSize: 20, animation: muted ? 'none' : `${shake} 1.4s infinite` }} />
            <Typography sx={{ fontWeight: 800, fontSize: 14 }}>
              {orders.length} online order{orders.length > 1 ? 's' : ''} waiting · {clock(waitedSeconds)}
            </Typography>
            <Typography sx={{ fontWeight: 700, fontSize: 13, textDecoration: 'underline' }}>Review</Typography>
          </Paper>
        </Box>
        {toastView}
      </>
    );
  }

  return (
    <>
      <Slide in direction="down" appear>
        <Box
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 1600,
            display: 'flex',
            justifyContent: 'center',
            p: { xs: 0.75, sm: 1.25 },
            pointerEvents: 'none'
          }}
        >
          <Paper
            elevation={16}
            role="alertdialog"
            aria-live="assertive"
            aria-label="New online order"
            sx={{
              pointerEvents: 'auto',
              width: '100%',
              maxWidth: 940,
              maxHeight: 'calc(100vh - 16px)',
              overflow: 'auto',
              borderRadius: { xs: 3, sm: 4 },
              border: '2px solid',
              borderColor: isLate ? '#B91C1C' : '#E11D48',
              bgcolor: '#fff'
            }}
          >
            {/* header */}
            <Box
              sx={{
                background: isLate
                  ? 'linear-gradient(135deg, #7F1D1D 0%, #B91C1C 100%)'
                  : 'linear-gradient(135deg, #E11D48 0%, #F97316 100%)',
                px: { xs: 1.5, sm: 2.5 },
                py: 1.25,
                color: '#fff'
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1.5} sx={{ flexWrap: 'wrap', rowGap: 0.75 }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.18)',
                    display: 'grid',
                    placeItems: 'center',
                    animation: muted ? 'none' : `${pulse} 1.6s infinite`
                  }}
                >
                  <NotificationsActiveRoundedIcon sx={{ fontSize: 24, animation: muted ? 'none' : `${shake} 1.4s infinite` }} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 160 }}>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                    <Typography sx={{ fontSize: { xs: 16, sm: 18 }, fontWeight: 800, letterSpacing: 0.2 }}>New online order</Typography>
                    <Chip size="small" label={order.source} sx={{ bgcolor: '#fff', color: '#9F1239', fontWeight: 800, height: 22 }} />
                    {order.isTest ? (
                      <Chip size="small" label="TEST" sx={{ bgcolor: '#FEF08A', color: '#713F12', fontWeight: 800, height: 22 }} />
                    ) : null}
                  </Stack>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', mt: 0.25 }}>
                    {order.orderNo}
                    {order.externalId ? ` · Ref ${order.externalId}` : ''}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Chip
                    size="small"
                    label={`Waiting ${clock(waitedSeconds)}`}
                    sx={{ bgcolor: 'rgba(0,0,0,0.28)', color: '#fff', fontWeight: 800, height: 24 }}
                  />
                  {orders.length > 1 ? (
                    <Stack direction="row" alignItems="center" sx={{ bgcolor: 'rgba(255,255,255,0.16)', borderRadius: 4 }}>
                      <IconButton
                        size="small"
                        aria-label="Previous order"
                        disabled={safeIndex === 0}
                        onClick={() => setActiveIndex(safeIndex - 1)}
                        sx={{ color: '#fff' }}
                      >
                        <NavigateBeforeRoundedIcon fontSize="small" />
                      </IconButton>
                      <Typography sx={{ fontSize: 12, fontWeight: 800 }}>
                        {safeIndex + 1} of {orders.length}
                      </Typography>
                      <IconButton
                        size="small"
                        aria-label="Next order"
                        disabled={safeIndex >= orders.length - 1}
                        onClick={() => setActiveIndex(safeIndex + 1)}
                        sx={{ color: '#fff' }}
                      >
                        <NavigateNextRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ) : null}
                  <IconButton
                    size="small"
                    aria-label={muted ? 'Turn sound on' : 'Mute sound'}
                    onClick={() => setMuted((value) => !value)}
                    sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.24)' } }}
                  >
                    {muted ? <VolumeOffRoundedIcon fontSize="small" /> : <VolumeUpRoundedIcon fontSize="small" />}
                  </IconButton>
                  <IconButton
                    size="small"
                    aria-label="Minimise"
                    onClick={() => setMinimized(true)}
                    sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)', '&:hover': { bgcolor: 'rgba(255,255,255,0.24)' } }}
                  >
                    <ExpandLessRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Stack>
            </Box>

            {/* browser blocked the sound */}
            {shouldRing && !audioReady ? (
              <Alert
                severity="warning"
                icon={<VolumeOffRoundedIcon fontSize="small" />}
                action={
                  <Button color="inherit" size="small" onClick={enableSound} sx={{ fontWeight: 800 }}>
                    Enable sound
                  </Button>
                }
                sx={{ borderRadius: 0, py: 0.25 }}
              >
                This browser is keeping the ringtone silent until you tap the page.
              </Alert>
            ) : null}

            {/* Zomato / Swiggy through Dyno: what Accept does, and anything that needs a person */}
            {order.platformManaged ? (
              <Box sx={{ px: { xs: 1.5, sm: 2.5 }, pt: 1.25 }}>
                <Stack spacing={0.75}>
                  <Alert severity="info" sx={{ py: 0 }}>
                    Your answer reaches {order.platform.vendor === 'swiggy' ? 'Swiggy' : 'Zomato'} in about 30 seconds.
                  </Alert>
                  {order.platform.state && !['NEW', 'UNKNOWN'].includes(order.platform.state) ? (
                    <Alert severity="warning" sx={{ py: 0 }}>
                      {order.platform.vendor === 'swiggy' ? 'Swiggy' : 'Zomato'} already shows this order as{' '}
                      {order.platform.state.toLowerCase()}. It may have been accepted in their partner app.
                    </Alert>
                  ) : null}
                  {order.unmatchedItems > 0 ? (
                    <Alert severity="warning" sx={{ py: 0 }}>
                      {order.unmatchedItems} item{order.unmatchedItems > 1 ? 's are' : ' is'} not on your menu yet. Check the order, then
                      match {order.unmatchedItems > 1 ? 'them' : 'it'} on the Online Orders page before billing.
                    </Alert>
                  ) : null}
                  {order.platform.attention ? (
                    <Alert severity="error" sx={{ py: 0 }}>
                      {order.platform.attention}
                    </Alert>
                  ) : null}
                </Stack>
              </Box>
            ) : null}

            {/* body */}
            <Box sx={{ px: { xs: 1.5, sm: 2.5 }, py: 1.75 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 16, color: '#111827' }}>
                    {order.customerName || `${order.source} customer`}
                    {order.customerPhone ? (
                      <Link href={`tel:${order.customerPhone}`} underline="hover" sx={{ ml: 1, fontSize: 14, fontWeight: 700 }}>
                        {order.customerPhone}
                      </Link>
                    ) : null}
                  </Typography>
                  <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.5, wordBreak: 'break-word' }}>
                    {itemCount} item{itemCount === 1 ? '' : 's'}: {summary}
                    {extraLines ? ` +${extraLines} more` : ''}
                  </Typography>
                  {paymentLabel ? (
                    <Chip
                      size="small"
                      label={paymentLabel}
                      color={order.paymentMode === 'cod' ? 'warning' : 'success'}
                      variant="outlined"
                      sx={{ mt: 1, fontWeight: 700 }}
                    />
                  ) : null}
                </Box>
                <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }}>Order total</Typography>
                  <Typography sx={{ fontSize: 26, fontWeight: 900, color: '#111827', lineHeight: 1.1 }}>{rupees(order.total)}</Typography>
                </Box>
              </Stack>

              <Button
                size="small"
                onClick={() => setShowItems((value) => !value)}
                endIcon={showItems ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
                sx={{ mt: 1, px: 0, fontWeight: 700, textTransform: 'none' }}
              >
                {showItems ? 'Hide details' : 'View items & address'}
              </Button>
              <Collapse in={showItems} unmountOnExit>
                <Box sx={{ mt: 0.5, p: 1.5, borderRadius: 2, bgcolor: 'grey.50', border: '1px solid', borderColor: 'divider' }}>
                  {order.items.map((line, index) => (
                    <Stack key={`${line.name}-${index}`} direction="row" justifyContent="space-between" spacing={2} sx={{ py: 0.4 }}>
                      <Typography sx={{ fontSize: 14, minWidth: 0, wordBreak: 'break-word' }}>
                        <b>{line.quantity}×</b> {line.name}
                        {line.notes ? (
                          <Typography component="span" sx={{ display: 'block', fontSize: 12, color: 'text.secondary' }}>
                            {line.notes}
                          </Typography>
                        ) : null}
                      </Typography>
                      <Typography sx={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {rupees(line.quantity * line.unitPrice)}
                      </Typography>
                    </Stack>
                  ))}
                  {order.address ? (
                    <Typography sx={{ fontSize: 13, mt: 1, wordBreak: 'break-word' }}>
                      <b>Deliver to:</b> {order.address}
                    </Typography>
                  ) : null}
                  {order.instructions ? (
                    <Typography sx={{ fontSize: 13, mt: 0.5, wordBreak: 'break-word' }}>
                      <b>Customer note:</b> {order.instructions}
                    </Typography>
                  ) : null}
                </Box>
              </Collapse>
            </Box>

            {/* actions */}
            <Box sx={{ px: { xs: 1.5, sm: 2.5 }, py: 1.5, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'grey.50' }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={1.5}
                alignItems={{ xs: 'stretch', md: 'center' }}
                justifyContent="space-between"
              >
                <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 0.75 }}>
                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'text.secondary' }}>Ready in</Typography>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={prepMinutes}
                    onChange={(event, value) => value && setPrep(value)}
                    aria-label="Preparation time in minutes"
                  >
                    {PREP_CHOICES.map((minutes) => (
                      <ToggleButton key={minutes} value={minutes} sx={{ px: 1.25, py: 0.4, fontWeight: 700, borderRadius: 2 }}>
                        {minutes}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>min</Typography>
                </Stack>
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, justifyContent: { xs: 'stretch', md: 'flex-end' } }}>
                  <Button
                    variant="outlined"
                    color="error"
                    disabled={busy}
                    startIcon={<CloseRoundedIcon />}
                    onClick={(event) => setRejectAnchor(event.currentTarget)}
                    sx={{ borderRadius: 2, fontWeight: 800, flex: { xs: 1, md: 'none' }, minWidth: 120 }}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="contained"
                    disabled={busy}
                    startIcon={<CheckRoundedIcon />}
                    onClick={handleAccept}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 800,
                      px: 3,
                      flex: { xs: 2, md: 'none' },
                      minWidth: 160,
                      background: 'linear-gradient(135deg, #15803D 0%, #16A34A 100%)',
                      '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
                    }}
                  >
                    {busy ? 'Please wait…' : `Accept · ${prepMinutes} min`}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </Paper>
        </Box>
      </Slide>

      <Menu anchorEl={rejectAnchor} open={Boolean(rejectAnchor)} onClose={() => setRejectAnchor(null)} sx={{ zIndex: 1800 }}>
        <Typography sx={{ px: 2, py: 0.75, fontSize: 12, fontWeight: 700, color: 'text.secondary' }}>Why are you rejecting it?</Typography>
        {REJECT_REASONS.map((reason) => (
          <MenuItem key={reason} onClick={() => handleReject(reason)}>
            {reason}
          </MenuItem>
        ))}
      </Menu>
      {toastView}
    </>
  );
}
