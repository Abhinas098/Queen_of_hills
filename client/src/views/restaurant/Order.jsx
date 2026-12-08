import { useState, useEffect, useMemo, useCallback, useRef } from 'react';

import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import { useNavigate } from 'react-router-dom';

import { shallowEqual } from 'react-redux';
import { useDispatch, useSelector } from 'store';
import {
  cancelRestaurantOrder,
  deleteRestaurantOrder,
  fetchRestaurantData,
  syncRestaurantKitchenTicket
} from '../../store/slices/restaurant';
import useAuth from '../../hooks/useAuth';
import useLiveRestaurantUpdates from '../../hooks/useLiveRestaurantUpdates';
import useLiveRefresh from '../../hooks/useLiveRefresh';
import { fetchPendingQrOrders } from '../../api/qrOrdering';
import { hasPermission } from '../../utils/accessControl';
import OrderCard, { BODY_FONT, DISPLAY_FONT } from './orders/OrderCard';
import { useOrderTickets } from './tables/components/TicketHistory';

function isTableSequenceTicketNo(value) {
  return /^[A-Z0-9]+\/\d{4}$/i.test(String(value || '').trim());
}

function resolveTicketDisplayNo(ticket, allTickets = []) {
  const rawTicketNo = String(ticket?.ticketNo || '').trim();
  if (isTableSequenceTicketNo(rawTicketNo)) return rawTicketNo.toUpperCase();

  const tableCode =
    String(ticket?.tableCode || ticket?.tableName || ticket?.tableId || 'POS')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'POS';

  const sameTableTickets = [...(allTickets || [])]
    .filter((entry) => {
      const entryTableCode = String(entry?.tableCode || entry?.tableName || entry?.tableId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      return entryTableCode === tableCode;
    })
    .sort((left, right) => {
      const leftTime = new Date(left?.sentAt || left?.createdAt || 0).getTime();
      const rightTime = new Date(right?.sentAt || right?.createdAt || 0).getTime();
      return leftTime - rightTime;
    });

  const sequence = Math.max(
    1,
    sameTableTickets.findIndex((entry) => String(entry?.id || entry?._id || '') === String(ticket?.id || ticket?._id || '')) + 1
  );

  return `${tableCode}/${String(sequence).padStart(4, '0')}`;
}

function formatOrderNumber(order) {
  if (order?.displayTicketNo) return order.displayTicketNo;
  if (order?.ticketNo) return order.ticketNo;
  if (order?.orderNo) return order.orderNo;
  const seed = `${order?.id || ''}${order?.tableId || ''}${order?.startedAt || ''}`;
  const numeric = seed.replace(/\D/g, '');
  if (numeric.length >= 4) return `#${numeric.slice(-4)}`;

  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 9000;
  }
  return `#${String(hash + 1000).slice(-4)}`;
}

function resolveOrderType(orderType, table) {
  if (table?.area && String(table.area).trim().toUpperCase().includes('BAR')) return 'BAR';
  if (orderType === 'take-away' || orderType === 'takeaway') return 'Take Away';
  if (orderType === 'delivery') return 'Delivery';
  return 'Dine In';
}

const PAGE = 60;
const NO_TICKETS = [];

export default function Order() {
  const theme = useTheme();
  const dispatch = useDispatch();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const { user, printConfig } = useAuth();
  const seesQrOrders = printConfig?.qrOrderingEnabled === true && hasPermission(user, 'qr-orders');
  const [qrWaiting, setQrWaiting] = useState(0);
  // Orders accepted or billed on another screen show up here without a reload.
  useLiveRestaurantUpdates();
  const { orders, tables, kitchenTickets, menuCatalog, mutating, loading } = useSelector(
    ({ restaurant: r }) => ({ orders: r.orders, tables: r.tables, kitchenTickets: r.kitchenTickets, menuCatalog: r.menuItems, mutating: r.mutating, loading: r.loading }),
    shallowEqual
  );
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const isCancelFlow = Boolean(deleteTarget?.ticketId);

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

  // A customer's order that nobody has accepted yet is not an order of the restaurant, so it is only counted.
  const readQrWaiting = useCallback(
    () =>
      fetchPendingQrOrders()
        .then((rows) => setQrWaiting(rows?.length || 0))
        .catch(() => {}),
    []
  );
  useLiveRefresh(readQrWaiting, 30000, { enabled: seesQrOrders });

  const handleStatusMenuChange = (row, nextStatus) => {
    const normalizedStatus = nextStatus === 'selected' ? 'pending' : nextStatus;
    dispatch(
      syncRestaurantKitchenTicket({
        order: row.order || row,
        status: normalizedStatus,
        items: row.order?.items || row.items,
        table: row.table,
        orderType: row.orderType,
        ticketId: row.ticketId
      })
    );
  };

  const closeDeleteDialog = () => {
    setDeleteTarget(null);
    setCancelReason('');
  };

  const handleDeleteOrder = async () => {
    const targetOrderId = deleteTarget?.order?.id || deleteTarget?.order?._id || deleteTarget?.rawId || deleteTarget?.id;
    if (!targetOrderId) return;
    await dispatch(deleteRestaurantOrder(targetOrderId));
    closeDeleteDialog();
  };

  const handleCancelOrder = async () => {
    const targetOrderId = deleteTarget?.order?.id || deleteTarget?.order?._id || deleteTarget?.rawId || deleteTarget?.id;
    if (!targetOrderId || !cancelReason.trim()) return;
    await dispatch(cancelRestaurantOrder({ id: targetOrderId, remark: cancelReason.trim(), cancelledBy: user?.name || '' }));
    closeDeleteDialog();
  };

  const displayRows = useMemo(() => {
    const tableMap = new Map((tables || []).map((table) => [table.id, table]));
    const orderMap = new Map((orders || []).map((order) => [order.id, order]));
    const menuMap = new Map((menuCatalog || []).map((entry) => [String(entry.id || entry._id), entry]));

    // Kitchen tickets are the source of truth for live/kitchen operations
    const ticketRows = (kitchenTickets || []).map((ticket) => {
      const relatedOrder = orderMap.get(ticket.order?._id || ticket.order) || null;
      const table = tableMap.get(ticket.tableId || relatedOrder?.tableId) || null;
      const totalItems = (ticket.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const amount = (ticket.items || []).reduce((sum, item) => {
        const menuItem = menuMap.get(String(item.itemId || item.id));
        let itemPrice = Number(item.price ?? item.unitPrice);
        if (!Number.isFinite(itemPrice) || itemPrice <= 0) {
          itemPrice = Number(menuItem?.price) || 0;
        }
        return sum + itemPrice * (Number(item.quantity) || 1);
      }, 0);
      const rawTableLabel = table?.name || ticket.tableName || relatedOrder?.tableName || relatedOrder?.tableId || 'Walk-in';
      const areaLabel = table?.area || (table?.zone ? table.zone : 'indoor');
      const previewItems = (ticket.items || []).map((item) => item.name || item.itemId).filter(Boolean);

      return {
        ...(relatedOrder || {}),
        id: ticket.id,
        rawId: ticket.order?._id || ticket.order || ticket.id,
        amount,
        tableCode: table?.name || rawTableLabel,
        tableArea: areaLabel,
        guests: table?.capacity || relatedOrder?.guests || 2,
        displayTicketNo: resolveTicketDisplayNo(ticket, kitchenTickets || []),
        // Orders accepted before the number had its own field carry it at the start of the notes.
        qrNo: relatedOrder?.qrRequestNo || String(relatedOrder?.notes || '').match(/^QR.[0-9]+/)?.[0] || '',
        items: ticket.items || [],
        kitchenTicket: ticket,
        order: relatedOrder || {},
        orderNo: ticket.ticketNo,
        orderType: resolveOrderType(ticket.orderType || relatedOrder?.orderType, table),
        previewItems,
        startedAt: ticket.sentAt || relatedOrder?.startedAt,
        status: ticket.status || 'cooking',
        table,
        tableId: ticket.tableId || relatedOrder?.tableId || null,
        ticketId: ticket.id,
        ticketNo: ticket.ticketNo,
        totalItems
      };
    });

    return ticketRows.sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
  }, [kitchenTickets, menuCatalog, orders, tables]);

  // With separate KOT / BOT each card shows its own numbers.
  const shownOrders = useMemo(() => displayRows.map((row) => row.order).filter((order) => order?.id || order?._id), [displayRows]);
  const tickets = useOrderTickets(printConfig?.botEnabled === true, shownOrders, displayRows.map((row) => row.totalItems).join(','));
  const ticketsByOrder = useMemo(() => {
    const map = new Map();
    tickets.forEach((ticket) =>
      new Set(ticket.lines.map((line) => line.order)).forEach((orderId) => map.set(orderId, [...(map.get(orderId) || []), ticket]))
    );
    return map;
  }, [tickets]);
  const ticketsFor = (row) => ticketsByOrder.get(String(row.order?.id || row.order?._id || '')) || NO_TICKETS;

  const filteredRows = useMemo(() => {
    return displayRows.filter((row) => {
      let matchesStatus = true;
      if (statusFilter === 'cooking') {
        matchesStatus = row.status === 'cooking';
      } else if (statusFilter === 'ready') {
        matchesStatus = row.status === 'ready';
      } else if (statusFilter === 'completed') {
        matchesStatus = ['served', 'completed'].includes(row.status);
      }

      const query = search.trim().toLowerCase();
      const formattedOrderId = formatOrderNumber(row).toLowerCase();
      const rawId = String(row.rawId || row.id || '').toLowerCase();
      const matchesSearch = !query
        ? true
        : [row.id, rawId, ...ticketsFor(row).map((ticket) => ticket.ticketNo), formattedOrderId, row.qrNo, row.order?.orderNo, row.tableCode, row.tableArea, row.orderType, ...row.previewItems]
            .join(' ')
            .toLowerCase()
            .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [displayRows, search, statusFilter, ticketsByOrder]); // eslint-disable-line react-hooks/exhaustive-deps

  // Long lists are drawn a screenful at a time.
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [search, statusFilter]);

  // The cards keep the same handlers, so an unchanged card is not drawn again.
  const actions = useRef({});
  actions.current = { status: handleStatusMenuChange };
  const onStatus = useCallback((row, value) => actions.current.status(row, value), []);
  const onTable = useCallback((entry) => navigate('/table', { state: { selectedTableId: entry.tableId } }), [navigate]);
  const onPos = useCallback((entry) => navigate('/pos', { state: { selectedTableId: entry.tableId } }), [navigate]);

  // Waiting times move on by themselves.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const totalSales = filteredRows.reduce((sum, row) => sum + row.amount, 0);
  const activeCount = displayRows.filter((row) => row.status === 'cooking').length;
  const readyCount = displayRows.filter((row) => row.status === 'ready').length;
  const completedCount = displayRows.filter((row) => ['served', 'completed'].includes(row.status)).length;

  return (
    <Box sx={{ p: { xs: 1, sm: 1.5, md: 2 }, bgcolor: '#f7f4ef', minHeight: '100vh', borderRadius: 3, fontFamily: BODY_FONT }}>
      <Stack spacing={1.5}>
        {/* Header and the day's figures */}
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          alignItems={{ xs: 'stretch', lg: 'center' }}
          spacing={1.25}
          sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25, borderRadius: '14px', color: '#fff', background: 'linear-gradient(135deg, #101828 0%, #1d3a34 60%, #2b6150 100%)' }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="h1" sx={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 18, color: '#fff', lineHeight: 1.25 }}>
                Order Management
              </Typography>
              <Stack direction="row" spacing={0.9} alignItems="center">
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: '#4ade80' }} />
                <Typography noWrap sx={{ fontFamily: BODY_FONT, fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>
                  Live · every running order
                </Typography>
              </Stack>
            </Box>
            <Button
              size="small"
              variant="contained"
              disableElevation
              startIcon={<RestaurantMenuRoundedIcon />}
              onClick={() => navigate('/table')}
              sx={{ flexShrink: 0, borderRadius: '10px', textTransform: 'none', fontFamily: DISPLAY_FONT, fontWeight: 600, bgcolor: '#f6c453', color: '#2a1c00', '&:hover': { bgcolor: '#ffd36b' } }}
            >
              Tables
            </Button>
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 0.75 }}>
            {[
              { label: 'Orders', value: filteredRows.length, color: '#6d28d9' },
              { label: 'Cooking', value: activeCount, color: '#c2410c' },
              { label: 'Ready', value: readyCount, color: '#15803d' },
              { label: 'Value', value: `₹${totalSales.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, color: '#0f766e' }
            ].map((tile) => (
              <Box key={tile.label} sx={{ px: { xs: 0.75, sm: 1.5 }, py: 0.5, minWidth: { lg: 92 }, borderRadius: '10px', bgcolor: '#fff', textAlign: 'center' }}>
                <Typography noWrap sx={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: { xs: 14, sm: 17 }, color: tile.color, lineHeight: 1.25 }}>
                  {tile.value}
                </Typography>
                <Typography noWrap sx={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                  {tile.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Stack>

        {seesQrOrders && qrWaiting > 0 && (
          <Alert
            severity="warning"
            sx={{ borderRadius: '14px', alignItems: 'center' }}
            action={
              <Button color="inherit" size="small" onClick={() => navigate('/qr-orders')}>
                Review
              </Button>
            }
          >
            {qrWaiting} QR order{qrWaiting === 1 ? ' is' : 's are'} waiting to be accepted. Accepted orders appear in this list.
          </Alert>
        )}

        {/* Search and status */}
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          justifyContent="space-between"
          sx={{ p: 1, bgcolor: '#fff', borderRadius: '12px', border: '1px solid #ece6de' }}
        >
          <TextField
            size="small"
            placeholder="Search order no, KOT, table or item"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            inputProps={{ 'aria-label': 'Search orders' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 19, color: '#98a2b3' }} />
                </InputAdornment>
              )
            }}
            sx={{ width: { xs: '100%', md: 360 }, '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#f9f7f3' } }}
          />
          <Stack direction="row" role="tablist" spacing={0.5} sx={{ p: 0.5, bgcolor: '#f6f3ee', borderRadius: '14px', overflowX: 'auto' }}>
            {[
              { key: 'all', label: 'All', count: displayRows.length },
              { key: 'cooking', label: 'Cooking', count: activeCount },
              { key: 'ready', label: 'Ready', count: readyCount },
              { key: 'completed', label: 'Completed', count: completedCount }
            ].map((option) => {
              const selected = statusFilter === option.key;
              return (
                <ButtonBase
                  key={option.key}
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusFilter(option.key)}
                  sx={{ flex: { xs: '1 0 auto', md: '0 0 auto' }, gap: 0.75, px: 1.5, py: 0.5, borderRadius: '9px', fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: 12.5, bgcolor: selected ? '#101828' : 'transparent', color: selected ? '#fff' : '#475467' }}
                >
                  {option.label}
                  <Box component="span" sx={{ minWidth: 22, px: 0.75, borderRadius: '8px', fontSize: 11.5, lineHeight: '19px', bgcolor: selected ? 'rgba(255,255,255,0.2)' : '#fff' }}>
                    {option.count}
                  </Box>
                </ButtonBase>
              );
            })}
          </Stack>
        </Stack>

        {filteredRows.length === 0 && loading ? (
          // Orders are empty while they are still being fetched: a spinner, not "No orders".
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={36} />
            <Typography sx={{ mt: 1.5, fontWeight: 600, color: '#667085' }}>Loading orders…</Typography>
          </Box>
        ) : filteredRows.length === 0 ? (
          <Box sx={{ py: 8, px: 2, textAlign: 'center', bgcolor: '#fff', borderRadius: '20px', border: '1px dashed #ddd5ca' }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 52, color: '#d0c7ba', mb: 1 }} />
            <Typography sx={{ fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: 19, color: '#344054' }}>No orders found</Typography>
            <Typography sx={{ mt: 0.5, fontSize: 13.5, color: '#98a2b3' }}>
              {displayRows.length ? 'Change the search or the status tab.' : 'New orders appear here as soon as they are sent to the kitchen.'}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 256px), 1fr))' }}>
            {filteredRows.slice(0, limit).map((row) => (
              <OrderCard
                key={row.id}
                row={row}
                number={formatOrderNumber(row)}
                tickets={ticketsFor(row)}
                now={now}
                busy={mutating}
                onStatus={onStatus}
                onTable={onTable}
                onPos={onPos}
                onRemove={setDeleteTarget}
              />
            ))}
          </Box>
        )}
        {filteredRows.length > limit && (
          <Button variant="outlined" onClick={() => setLimit((n) => n + PAGE)} sx={{ alignSelf: 'center' }}>
            Show more ({filteredRows.length - limit} left)
          </Button>
        )}
      </Stack>

      {/* Delete / Cancel Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={closeDeleteDialog}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle
          sx={{
            pb: 1.5,
            background: isCancelFlow
              ? `linear-gradient(135deg, ${alpha(theme.palette.warning.dark, 0.96)} 0%, ${alpha(theme.palette.warning.main, 0.88)} 100%)`
              : `linear-gradient(135deg, ${alpha(theme.palette.error.dark, 0.96)} 0%, ${alpha(theme.palette.error.main, 0.88)} 100%)`,
            color: '#fff'
          }}
        >
          <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ alignItems: 'flex-start' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: 2.5,
                  display: 'grid',
                  placeItems: 'center',
                  bgcolor: 'rgba(255,255,255,0.16)'
                }}
              >
                <WarningAmberRoundedIcon />
              </Box>
              <Box>
                <Typography variant="h3" sx={{ color: '#fff' }}>
                  {isCancelFlow ? 'Cancel Order' : 'Delete Order'}
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.82)' }}>
                  {isCancelFlow
                    ? 'This KOT was already sent to the kitchen — the order stays on record as Cancelled, with your reason, for the Cancel Order Report.'
                    : 'This will remove the order and related KOT records.'}
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={closeDeleteDialog}
              sx={{ color: '#fff', border: '1px solid rgba(255,255,255,0.22)', borderRadius: 2 }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          <Stack spacing={2}>
            <Box
              sx={{
                p: 1.75,
                borderRadius: 3,
                border: '1px solid',
                borderColor: alpha(isCancelFlow ? theme.palette.warning.main : theme.palette.error.main, 0.16),
                bgcolor: alpha(isCancelFlow ? theme.palette.warning.main : theme.palette.error.main, 0.04)
              }}
            >
              <Typography variant="subtitle1" fontWeight={800}>
                {deleteTarget ? formatOrderNumber(deleteTarget) : 'Order'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {deleteTarget?.tableCode || 'Walk-in'} | {deleteTarget?.totalItems || 0} items | Rs {deleteTarget?.amount || 0}
              </Typography>
            </Box>
            {isCancelFlow ? (
              <TextField
                autoFocus
                fullWidth
                multiline
                minRows={2}
                label="Cancellation Reason *"
                placeholder="e.g. Guest walked out, ordered by mistake…"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Are you sure you want to delete this order?
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={closeDeleteDialog} disabled={mutating}>
            {isCancelFlow ? 'Keep Order' : 'Cancel'}
          </Button>
          {isCancelFlow ? (
            <Button
              variant="contained"
              color="warning"
              startIcon={<CancelRoundedIcon />}
              onClick={handleCancelOrder}
              disabled={mutating || !cancelReason.trim()}
            >
              {mutating ? 'Cancelling...' : 'Cancel Order'}
            </Button>
          ) : (
            <Button
              variant="contained"
              color="error"
              startIcon={<DeleteOutlineRoundedIcon />}
              onClick={handleDeleteOrder}
              disabled={mutating}
            >
              {mutating ? 'Deleting...' : 'Delete Order'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
}
