import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useLiveRefresh from '../../hooks/useLiveRefresh';

// material-ui
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeliveryDiningRoundedIcon from '@mui/icons-material/DeliveryDiningRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { useSnackbar } from 'notistack';
import { useDispatch, useStore } from 'react-redux';
import { Link as RouterLink, useLocation } from 'react-router-dom';

// project imports
import useAuth from '../../hooks/useAuth';
import {
  describeLoadError,
  fetchOnlineBillPreview,
  fetchOnlineOrders,
  markOnlineOrderReady,
  settleOnlineOrder
} from '../../api/onlineOrders';
import { cancelOrder, fetchBillingRegister } from '../../api/restaurant';
import { refreshRestaurantOperations } from '../../store/slices/restaurant';
import { printReceiptsInBrowser, withAbsoluteLogo } from './tables/utils';
import OnlineKotDialog from './onlineOrders/OnlineKotDialog';
import { isDirectBill, isDirectKot, onlineRuleOf, printOrderBill, printOrderKot } from './onlineOrders/onlinePrint';
import ConnectionsDialog from './onlineOrders/ConnectionsDialog';
import MatchItemsDialog from './onlineOrders/MatchItemsDialog';
import { describeAction } from './onlineOrders/constants';
import { hasPermission } from '../../utils/accessControl';

// ==============================|| ONLINE ORDERS ||============================== //
// Orders staff have accepted from the ringing alert, in the order they came in.
//   Preparing → Ready → (Out for delivery) → Settle bill
// Settling goes through the normal checkout, so the bill is in the Billing Register, Tally and the
// GST reports like any other bill.

const REFRESH_MS = 8000;
const HEADER = 'linear-gradient(135deg, #E11D48 0%, #F97316 100%)';
const STAGES = {
  preparing: { label: 'Preparing', color: '#C2410C', bg: '#FFEDD5' },
  ready: { label: 'Ready', color: '#15803D', bg: '#DCFCE7' },
  dispatched: { label: 'Picked up by the delivery partner', color: '#1D4ED8', bg: '#DBEAFE' },
  billed: { label: 'Billed', color: '#374151', bg: '#E5E7EB' },
  cancelled: { label: 'Cancelled', color: '#B91C1C', bg: '#FEE2E2' }
};

const rupees = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clockTime = (value) => (value ? new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');
const minutesSince = (value, now) => Math.max(0, Math.floor((now - new Date(value).getTime()) / 60000));
const methodLabel = (method) => ({ banktransfer: 'Paid online', cash: 'Cash', upi: 'UPI', card: 'Card' })[method] || method || '';

function DialogHeader({ title, subtitle, onClose }) {
  return (
    <DialogTitle sx={{ p: 0 }}>
      <Box sx={{ background: HEADER, px: { xs: 2, sm: 3 }, py: 2.25 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
            {subtitle ? <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>{subtitle}</Typography> : null}
          </Box>
          <IconButton
            size="small"
            aria-label="Close"
            onClick={onClose}
            sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Box>
    </DialogTitle>
  );
}

function Field({ label, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
    </Stack>
  );
}

const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

// ---- Settle: shows what to collect, then creates the bill ------------------------------------
function SettleDialog({ order, onClose, onSettled }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [method, setMethod] = useState('cash');
  const [saving, setSaving] = useState(false);
  const prepaid = order.paymentMode === 'prepaid';

  useEffect(() => {
    let alive = true;
    fetchOnlineBillPreview(order.id)
      .then((data) => alive && setPreview(data))
      .catch((err) => alive && setError(err?.message || 'Could not work out the bill'));
    return () => {
      alive = false;
    };
  }, [order.id]);

  const handleSettle = async () => {
    setSaving(true);
    try {
      const result = await settleOnlineOrder(order.id, method);
      onSettled(order, result);
    } catch (err) {
      setError(err?.message || 'Could not create the bill');
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogHeader title="Create bill" subtitle={`${order.source} · ${order.orderNo}`} onClose={onClose} />
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          {preview ? (
            <Box sx={{ p: 2, borderRadius: 3, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
              <Stack spacing={0.75}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">
                    Items
                  </Typography>
                  <Typography variant="body2">{rupees(preview.subtotal)}</Typography>
                </Stack>
                {preview.taxByPlatform ? (
                  <Typography variant="caption" color="text.secondary">
                    No GST on this bill: {order.source} pays it (section 9(5) CGST).
                  </Typography>
                ) : null}
                {preview.showTax ? (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      Tax
                    </Typography>
                    <Typography variant="body2">{rupees(preview.tax)}</Typography>
                  </Stack>
                ) : null}
                {preview.roundOff ? (
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">
                      Round off
                    </Typography>
                    <Typography variant="body2">{rupees(preview.roundOff)}</Typography>
                  </Stack>
                ) : null}
                <Stack direction="row" justifyContent="space-between" sx={{ pt: 1, borderTop: '1px dashed', borderColor: 'divider' }}>
                  <Typography sx={{ fontWeight: 800 }}>Bill total</Typography>
                  <Typography sx={{ fontWeight: 900, fontSize: 20 }}>{rupees(preview.total)}</Typography>
                </Stack>
              </Stack>
            </Box>
          ) : !error ? (
            <Typography variant="body2" color="text.secondary">
              Working out the bill…
            </Typography>
          ) : null}

          {prepaid ? (
            <Alert severity="success">
              Paid online on {order.source}. Nothing to collect: the money comes to you in {order.source}&apos;s payout.
            </Alert>
          ) : (
            <Field label="Collected by cash / UPI / card">
              <ToggleButtonGroup exclusive fullWidth size="small" value={method} onChange={(event, value) => value && setMethod(value)}>
                <ToggleButton value="cash" sx={{ fontWeight: 700 }}>
                  Cash
                </ToggleButton>
                <ToggleButton value="upi" sx={{ fontWeight: 700 }}>
                  UPI
                </ToggleButton>
                <ToggleButton value="card" sx={{ fontWeight: 700 }}>
                  Card
                </ToggleButton>
              </ToggleButtonGroup>
            </Field>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} disabled={saving} sx={{ borderRadius: 2 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSettle}
          disabled={saving || !preview}
          sx={{ borderRadius: 2, px: 3, background: HEADER, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
        >
          {saving ? 'Creating…' : prepaid ? 'Create bill' : `Collect ${preview ? rupees(preview.total) : ''} & create bill`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---- Cancel an accepted order -------------------------------------------------------------------
function CancelDialog({ order, onClose, onConfirm }) {
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogHeader title="Cancel this order" subtitle={`${order.source} · ${order.orderNo}`} onClose={onClose} />
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={1.5}>
          <Alert severity="warning">The kitchen ticket is removed and {order.source} is told the order is cancelled.</Alert>
          <Field label="Reason *">
            <TextField
              fullWidth
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              sx={fieldSx}
              inputProps={{ maxLength: 120 }}
            />
          </Field>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>
          Keep order
        </Button>
        <Button
          variant="contained"
          color="error"
          disabled={!remark.trim() || saving}
          onClick={async () => {
            setSaving(true);
            await onConfirm(remark.trim());
            setSaving(false);
          }}
          sx={{ borderRadius: 2, px: 3 }}
        >
          Cancel order
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---- One order ------------------------------------------------------------------------------------
const SOURCE_STYLE = { zomato: { bg: '#FDE8EA', color: '#CB202D' }, swiggy: { bg: '#FFF1E3', color: '#C2410C' } };
const sourceStyle = (name) => SOURCE_STYLE[String(name || '').toLowerCase()] || { bg: '#EEF2FF', color: '#3730A3' };

// Where the order is on its way: a thin progress bar and the name of the current step.
function Progress({ order }) {
  const steps = ['Preparing', 'Ready', 'Picked up', 'Billed'];
  const index = { preparing: 0, ready: 1, dispatched: 2, billed: steps.length - 1 }[order.stage] ?? 0;
  const stage = STAGES[order.stage] || STAGES.preparing;
  return (
    <Box sx={{ mt: 1.25 }}>
      <Stack direction="row" spacing={0.5}>
        {steps.map((step, i) => (
          <Box
            key={step}
            sx={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              bgcolor: order.stage === 'cancelled' ? '#FCA5A5' : i <= index ? stage.color : '#E5E7EB'
            }}
          />
        ))}
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', mt: 0.5, fontWeight: 800, color: stage.color }}>
        {stage.label}
      </Typography>
    </Box>
  );
}

function OrderCard({ order, now, busy, canBill, onReady, onSettle, onKot, onCancel, onPrintBill, onMatch }) {
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const stage = STAGES[order.stage] || STAGES.preparing;
  const style = sourceStyle(order.source);
  const open = ['preparing', 'ready', 'dispatched'].includes(order.stage);
  const dueAt = order.acceptedAt && order.prepMinutes ? new Date(new Date(order.acceptedAt).getTime() + order.prepMinutes * 60000) : null;
  const late = order.stage === 'preparing' && dueAt && dueAt.getTime() < now;
  const lines = showAll ? order.items : order.items.slice(0, 3);
  const action = order.platformManaged ? describeAction({ action: order.platform.action, platform: order.source }) : null;

  // The one thing to do next. Billing is a cashier job: without that permission the card simply has no bill button.
  let primary = null;
  if (order.stage === 'preparing') primary = { label: 'Mark ready', onClick: () => onReady(order), color: '#15803D' };
  else if (['ready', 'dispatched'].includes(order.stage) && canBill) {
    primary = { label: 'Create bill', onClick: () => onSettle(order), icon: <ReceiptLongRoundedIcon /> };
  } else if (order.stage === 'billed') primary = { label: 'Print bill', onClick: () => onPrintBill(order), outlined: true };

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 3,
        bgcolor: '#fff',
        border: '1px solid',
        borderColor: late ? '#FCA5A5' : '#E5E7EB',
        borderLeft: `4px solid ${stage.color}`,
        overflow: 'hidden'
      }}
    >
      <Box sx={{ p: 2, pb: 1.25, flex: 1 }}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <Chip size="small" label={order.source} sx={{ bgcolor: style.bg, color: style.color, fontWeight: 800, height: 22 }} />
          <Typography sx={{ fontWeight: 800, fontSize: 15 }} noWrap>
            {order.orderNo}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
            {minutesSince(order.receivedAt, now)} min ago
          </Typography>
          <IconButton size="small" aria-label="More actions" onClick={(event) => setMenuAnchor(event.currentTarget)} sx={{ ml: 0.5 }}>
            <MoreVertRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
        {order.externalId ? (
          <Typography variant="caption" color="text.secondary">
            {order.source} order id {order.externalId}
          </Typography>
        ) : null}

        <Progress order={order} />

        <Box sx={{ mt: 1.25 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 14 }}>
            {order.customerName || (order.platformManaged ? `${order.source} customer` : 'Customer')}
            {order.customerPhone ? (
              <Link href={`tel:${order.customerPhone}`} underline="hover" sx={{ ml: 1, fontSize: 13, fontWeight: 700 }}>
                {order.customerPhone}
              </Link>
            ) : null}
          </Typography>
          {order.address ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', wordBreak: 'break-word' }}>
              {order.address}
            </Typography>
          ) : null}
        </Box>

        <Box sx={{ mt: 1, p: 1, borderRadius: 2, bgcolor: '#F8FAFC' }}>
          {lines.map((line) => (
            <Stack key={line.id} direction="row" justifyContent="space-between" spacing={1} sx={{ py: 0.15 }}>
              <Typography variant="body2" sx={{ wordBreak: 'break-word', color: line.unmatched ? '#B45309' : 'inherit' }}>
                <b>{line.quantity}×</b> {line.name}
                {line.unmatched ? ' (not on menu)' : ''}
              </Typography>
            </Stack>
          ))}
          {order.items.length > 3 ? (
            <Button
              size="small"
              onClick={() => setShowAll((value) => !value)}
              sx={{ px: 0, minWidth: 0, textTransform: 'none', fontWeight: 700 }}
            >
              {showAll ? 'Show less' : `+${order.items.length - 3} more`}
            </Button>
          ) : null}
          {order.instructions ? (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.5, color: '#9A3412', wordBreak: 'break-word' }}>
              Note: {order.instructions}
            </Typography>
          ) : null}
        </Box>

        {order.platformManaged && (action || order.platform.attention || (order.unmatchedItems > 0 && open)) ? (
          <Box sx={{ mt: 1 }}>
            {action ? (
              <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: `${action.severity}.main` }}>
                {action.text}
              </Typography>
            ) : null}
            {order.platform.attention ? (
              <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'error.main' }}>
                {order.platform.attention}
              </Typography>
            ) : null}
            {order.unmatchedItems > 0 && open ? (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#B45309' }}>
                  {order.unmatchedItems} item{order.unmatchedItems > 1 ? 's' : ''} have no price yet
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  color="warning"
                  onClick={() => onMatch(order)}
                  sx={{ borderRadius: 2, fontWeight: 700, py: 0, lineHeight: 1.6 }}
                >
                  Match items
                </Button>
              </Stack>
            ) : null}
          </Box>
        ) : null}
        {order.billNo ? (
          <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'text.secondary', fontWeight: 700 }}>
            Bill {order.billNo} · {methodLabel(order.paymentMethod)}
          </Typography>
        ) : null}
      </Box>

      <Box sx={{ px: 2, py: 1.25, borderTop: '1px solid #EEF2F7', bgcolor: '#FCFCFD' }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, fontSize: 18, lineHeight: 1.15 }}>
              {rupees(order.stage === 'billed' && order.billTotal != null ? order.billTotal : order.total)}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {order.paymentMode === 'cod' ? 'Cash on delivery' : order.paymentMode === 'prepaid' ? 'Paid online' : 'Payment not stated'}
              {order.taxByPlatform ? ` · Tax paid by ${order.source}` : ''}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'right' }}>
            {order.stage === 'preparing' && dueAt ? (
              <Typography variant="caption" sx={{ fontWeight: 800, color: late ? '#B91C1C' : 'text.secondary' }}>
                {late ? `Late · due ${clockTime(dueAt)}` : `Ready by ${clockTime(dueAt)}`}
              </Typography>
            ) : null}
            {order.stage === 'dispatched' ? (
              <Typography variant="caption" sx={{ fontWeight: 800, color: '#1D4ED8' }}>
                Picked up {minutesSince(order.dispatchedAt, now)} min ago
              </Typography>
            ) : null}
          </Box>
        </Stack>
        {primary ? (
          <Button
            fullWidth
            variant={primary.outlined ? 'outlined' : 'contained'}
            size="small"
            disabled={busy}
            startIcon={primary.icon}
            onClick={primary.onClick}
            sx={{ mt: 1, borderRadius: 2, fontWeight: 800, py: 0.75, background: primary.outlined ? undefined : primary.color || HEADER }}
          >
            {primary.label}
          </Button>
        ) : null}
      </Box>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        {open || order.stage === 'billed' ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onKot(order);
            }}
          >
            Print KOT
          </MenuItem>
        ) : null}
        {order.stage === 'billed' ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onPrintBill(order);
            }}
          >
            Print bill
          </MenuItem>
        ) : null}
        {order.unmatchedItems > 0 && open ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onMatch(order);
            }}
          >
            Match items to menu
          </MenuItem>
        ) : null}
        {open ? (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onCancel(order);
            }}
            sx={{ color: 'error.main' }}
          >
            Cancel order
          </MenuItem>
        ) : null}
      </Menu>
    </Box>
  );
}

const PLATFORMS = ['Zomato', 'Swiggy'];
const CHIP_SX = (active) => ({ fontWeight: 700, borderRadius: 2, ...(active ? {} : { bgcolor: '#fff' }) });

export default function OnlineOrders() {
  const { enqueueSnackbar } = useSnackbar();
  const dispatch = useDispatch();
  const store = useStore();
  const { user, printConfig } = useAuth();
  const canManage = hasPermission(user, 'online-orders-settings');
  const canSeeReport = hasPermission(user, 'online-orders-report');
  const canBill = hasPermission(user, 'restaurant-billing-settlement');

  const [tab, setTab] = useState('active');
  const [orders, setOrders] = useState([]);
  const [waiting, setWaiting] = useState(0);
  const [counts, setCounts] = useState({ preparing: 0, ready: 0, dispatched: 0 });
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState('');
  // filters
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('all');
  const [stage, setStage] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [limit, setLimit] = useState(60);
  // dialogs
  const [settleFor, setSettleFor] = useState(null);
  const [cancelFor, setCancelFor] = useState(null);
  const [kotFor, setKotFor] = useState(null);
  const [billed, setBilled] = useState(null);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [matchFor, setMatchFor] = useState(null);
  const loadId = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Opened from an online order notification: show that order by searching for its number.
  const location = useLocation();
  useEffect(() => {
    const notification = location.state?.notification;
    if (notification?.type !== 'online-order') return;
    const orderNo = String(notification.data?.orderNo || '');
    setTab('active');
    setSource('all');
    setStage('all');
    setSearchInput(orderNo);
    setQ(orderNo);
  }, [location.key, location.state]);

  const filters = useMemo(
    () => (tab === 'active' ? { q, source, stage, limit } : { q, source, outcome, dateFrom, dateTo, limit }),
    [tab, q, source, stage, outcome, dateFrom, dateTo, limit]
  );

  const load = useCallback(async () => {
    const id = (loadId.current += 1);
    try {
      const result = await fetchOnlineOrders(tab, filters);
      if (id !== loadId.current) return;
      setOrders(result.orders);
      setWaiting(result.waitingForAnswer);
      setCounts(result.counts);
      setHasMore(result.hasMore);
      setLoadError('');
    } catch (error) {
      // Shown as a banner with Retry (not a pop-up), and kept until a load works.
      if (id === loadId.current) setLoadError(describeLoadError(error, 'online orders'));
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }, [tab, filters]);

  // Reload when a filter changes, and whenever orders change on any device.
  useEffect(() => {
    setLoading(true);
  }, [load]);
  useLiveRefresh(load, REFRESH_MS);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const resetFilters = () => {
    setSearchInput('');
    setQ('');
    setSource('all');
    setStage('all');
    setOutcome('all');
    setDateFrom('');
    setDateTo('');
    setLimit(60);
  };
  const changeTab = (value) => {
    setTab(value);
    resetFilters();
  };
  const filtered = Boolean(q) || source !== 'all' || stage !== 'all' || outcome !== 'all' || dateFrom || dateTo;

  const run = async (order, action, successMessage) => {
    setBusyId(order.id);
    try {
      await action();
      if (successMessage) enqueueSnackbar(successMessage, { variant: 'success' });
    } catch (error) {
      enqueueSnackbar(error?.message || 'Something went wrong', { variant: 'error' });
    } finally {
      await load();
      setBusyId('');
    }
  };

  const handleReady = (order) => run(order, () => markOnlineOrderReady(order.id), `${order.orderNo} marked ready`);

  const handleCancel = async (remark) => {
    const order = cancelFor;
    setCancelFor(null);
    await run(order, () => cancelOrder(order.id, { remark, cancelledBy: user?.name || '' }), `${order.orderNo} cancelled`);
  };

  const handleSettled = (order, result) => {
    setSettleFor(null);
    setBilled({ order, ...result });
    dispatch(refreshRestaurantOperations());
    load();
    if (onlineRuleOf(order)?.autoBill) printBill(order, result.billNo, { auto: true });
  };

  const handleKot = (order) => {
    if (isDirectKot(order)) printOrderKot(order, { store, printConfig, userName: user?.name || '' });
    else setKotFor(order);
  };

  // Prints the bill exactly like a Billing Register reprint (same receipt builder). With direct printing
  // chosen for the order's restaurant ID it goes to the Print Agent. Otherwise the print window is opened
  // first, because browsers only allow it straight after a click, not after the fetch.
  const printBill = async (order, billNo, { auto = false } = {}) => {
    const direct = isDirectBill(order);
    const win = direct ? null : window.open('', '_blank', 'width=360,height=700');
    try {
      const rows = await fetchBillingRegister({ search: billNo });
      const row = (rows || []).find((r) => r.billNo === billNo) || rows?.[0];
      if (!row) throw new Error('Bill not found in the Billing Register yet');
      const { buildReceiptConfig } = await import('./report/BillingRegister');
      const config = {
        ...buildReceiptConfig(row, !!printConfig?.gstRegistered, !!printConfig?.vatRegistered, printConfig),
        restaurant: withAbsoluteLogo(printConfig) || undefined
      };
      if (direct) printOrderBill(order, config, { auto });
      else await printReceiptsInBrowser([config], win);
    } catch (error) {
      win?.close();
      enqueueSnackbar(error?.message || 'Could not print the bill', { variant: 'error' });
    }
  };

  const total = counts.preparing + counts.ready + counts.dispatched;

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography sx={{ fontSize: 22, fontWeight: 800 }}>Online Orders</Typography>
          <Typography variant="body2" color="text.secondary">
            Orders you accepted from Zomato and Swiggy. New orders ring at the top of the screen first.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <Tooltip title="Refresh now">
            <span>
              <IconButton onClick={load} aria-label="Refresh" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                <RefreshRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          {canSeeReport ? (
            <Button component={RouterLink} to="/report/online-orders" variant="outlined" sx={{ borderRadius: 2, fontWeight: 700 }}>
              Report
            </Button>
          ) : null}
          {canManage ? (
            <Button variant="outlined" onClick={() => setConnectionsOpen(true)} sx={{ borderRadius: 2, fontWeight: 700 }}>
              Zomato / Swiggy connections
            </Button>
          ) : null}
        </Stack>
      </Stack>

      <Tabs value={tab} onChange={(event, value) => changeTab(value)} sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Tab value="active" label={`Active${tab === 'active' && !filtered ? ` (${total})` : ''}`} sx={{ fontWeight: 700 }} />
        <Tab value="done" label="History" sx={{ fontWeight: 700 }} />
      </Tabs>

      {/* filters */}
      <Stack spacing={1.25} sx={{ mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} alignItems={{ xs: 'stretch', md: 'center' }}>
          <TextField
            size="small"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search order, customer, phone or item"
            sx={{ ...fieldSx, flex: 1, maxWidth: { md: 520 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: searchInput ? (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label="Clear search" onClick={() => setSearchInput('')}>
                      <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null
              }
            }}
          />
          {tab === 'done' ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                type="date"
                size="small"
                label="From"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={fieldSx}
              />
              <TextField
                type="date"
                size="small"
                label="To"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={fieldSx}
              />
            </Stack>
          ) : null}
          {filtered ? (
            <Button size="small" onClick={resetFilters} sx={{ fontWeight: 700, alignSelf: { md: 'center' } }}>
              Clear filters
            </Button>
          ) : null}
        </Stack>

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }} alignItems="center">
          <Chip
            label="All sources"
            onClick={() => setSource('all')}
            color={source === 'all' ? 'primary' : 'default'}
            variant={source === 'all' ? 'filled' : 'outlined'}
            sx={CHIP_SX(source === 'all')}
          />
          {PLATFORMS.map((name) => (
            <Chip
              key={name}
              label={name}
              onClick={() => setSource(name)}
              color={source === name ? 'primary' : 'default'}
              variant={source === name ? 'filled' : 'outlined'}
              sx={CHIP_SX(source === name)}
            />
          ))}
          <Box sx={{ width: 1, display: { sm: 'none' } }} />
          {tab === 'active'
            ? [
                ['all', 'Any stage'],
                ['preparing', `Preparing ${counts.preparing}`],
                ['ready', `Ready ${counts.ready}`],
                ['dispatched', `Picked up ${counts.dispatched}`]
              ].map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  size="small"
                  onClick={() => setStage(value)}
                  variant={stage === value ? 'filled' : 'outlined'}
                  sx={{
                    fontWeight: 700,
                    ...(stage === value
                      ? { bgcolor: value === 'all' ? '#111827' : STAGES[value].bg, color: value === 'all' ? '#fff' : STAGES[value].color }
                      : { bgcolor: '#fff' })
                  }}
                />
              ))
            : [
                ['all', 'Billed & cancelled'],
                ['billed', 'Billed'],
                ['cancelled', 'Cancelled']
              ].map(([value, label]) => (
                <Chip
                  key={value}
                  label={label}
                  size="small"
                  onClick={() => setOutcome(value)}
                  variant={outcome === value ? 'filled' : 'outlined'}
                  sx={{ fontWeight: 700, ...(outcome === value ? { bgcolor: '#111827', color: '#fff' } : { bgcolor: '#fff' }) }}
                />
              ))}
        </Stack>
      </Stack>

      {loadError ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={load} sx={{ fontWeight: 800 }}>
              Retry
            </Button>
          }
        >
          {loadError}
        </Alert>
      ) : null}

      {waiting > 0 && tab === 'active' ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {waiting} new order{waiting > 1 ? 's are' : ' is'} waiting for you to accept or reject. Use the alert at the top of the screen.
        </Alert>
      ) : null}

      {loading && !orders.length ? (
        <Grid container spacing={2}>
          {[0, 1, 2].map((key) => (
            <Grid key={key} size={{ xs: 12, md: 6, lg: 4 }}>
              <Skeleton variant="rounded" height={300} sx={{ borderRadius: 3 }} />
            </Grid>
          ))}
        </Grid>
      ) : orders.length === 0 ? (
        <Box sx={{ py: 6, textAlign: 'center', borderRadius: 3, bgcolor: '#fff', border: '1px dashed', borderColor: 'divider' }}>
          <Typography sx={{ fontWeight: 800 }}>
            {filtered
              ? 'No orders match these filters'
              : tab === 'active'
                ? 'No online orders in progress'
                : 'Nothing billed or cancelled yet'}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {filtered
              ? 'Try a different search, source or date.'
              : tab === 'active'
                ? 'An order appears here once you accept it from the alert.'
                : 'Billed and cancelled online orders are listed here.'}
          </Typography>
          {filtered ? (
            <Button onClick={resetFilters} sx={{ mt: 1.5, fontWeight: 700 }}>
              Clear filters
            </Button>
          ) : null}
        </Box>
      ) : (
        <>
          <Grid container spacing={2}>
            {orders.map((order) => (
              <Grid key={order.id} size={{ xs: 12, md: 6, lg: 4 }}>
                <OrderCard
                  order={order}
                  now={now}
                  busy={busyId === order.id}
                  canBill={canBill}
                  onReady={handleReady}
                  onSettle={setSettleFor}
                  onKot={handleKot}
                  onCancel={setCancelFor}
                  onMatch={setMatchFor}
                  onPrintBill={(row) => printBill(row, row.billNo)}
                />
              </Grid>
            ))}
          </Grid>
          {hasMore ? (
            <Box sx={{ textAlign: 'center', mt: 2 }}>
              <Button variant="outlined" onClick={() => setLimit((value) => value + 60)} sx={{ borderRadius: 2, fontWeight: 700 }}>
                Show more
              </Button>
            </Box>
          ) : null}
        </>
      )}

      {settleFor ? <SettleDialog order={settleFor} onClose={() => setSettleFor(null)} onSettled={handleSettled} /> : null}
      {cancelFor ? <CancelDialog order={cancelFor} onClose={() => setCancelFor(null)} onConfirm={handleCancel} /> : null}
      <OnlineKotDialog order={kotFor} reprint onClose={() => setKotFor(null)} />
      {matchFor ? (
        <MatchItemsDialog
          order={matchFor}
          onClose={() => setMatchFor(null)}
          onMatched={() => {
            setMatchFor(null);
            enqueueSnackbar('Items matched to your menu', { variant: 'success' });
            load();
          }}
        />
      ) : null}
      {connectionsOpen ? (
        <ConnectionsDialog
          onClose={() => setConnectionsOpen(false)}
          notify={(message, variant = 'success') => enqueueSnackbar(message, { variant })}
        />
      ) : null}

      <Dialog
        open={Boolean(billed)}
        onClose={() => setBilled(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
      >
        <DialogHeader
          title="Bill created"
          subtitle={billed ? `${billed.order.source} · ${billed.order.orderNo}` : ''}
          onClose={() => setBilled(null)}
        />
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          {billed ? (
            <Stack spacing={0.5} alignItems="center" sx={{ py: 1 }}>
              <Typography variant="body2" color="text.secondary">
                Bill no.
              </Typography>
              <Typography sx={{ fontWeight: 900, fontSize: 20 }}>{billed.billNo}</Typography>
              <Typography sx={{ fontWeight: 800 }}>
                {rupees(billed.total)} · {methodLabel(billed.paymentMethod)}
              </Typography>
              {billed.taxByPlatform ? (
                <Typography variant="caption" color="text.secondary">
                  No GST on this bill: {billed.order.source} pays it.
                </Typography>
              ) : null}
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setBilled(null)} sx={{ borderRadius: 2 }}>
            Close
          </Button>
          <Button
            variant="contained"
            onClick={() => billed && printBill(billed.order, billed.billNo)}
            sx={{ borderRadius: 2, px: 3, background: HEADER }}
          >
            Print bill
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
