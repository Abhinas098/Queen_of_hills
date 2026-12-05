import { useState, useEffect, useMemo } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import HourglassEmptyRoundedIcon from '@mui/icons-material/HourglassEmptyRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import WhatshotRoundedIcon from '@mui/icons-material/WhatshotRounded';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import { useNavigate } from 'react-router-dom';

import { useDispatch, useSelector } from 'store';
import {
  cancelRestaurantOrder,
  deleteRestaurantOrder,
  fetchRestaurantData,
  syncRestaurantKitchenTicket
} from '../../store/slices/restaurant';
import useAuth from '../../hooks/useAuth';

function formatDateTime(value) {
  if (!value) return { date: '—', time: '—' };
  const date = new Date(value);
  return {
    date: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase()
  };
}

function elapsed(startedAt) {
  if (!startedAt) return '0s';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  const hrs = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${secs}s`;
}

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

function getStatusConfig(status) {
  const statusMap = {
    ordering: { label: 'Draft', color: '#64748B', bg: '#F8FAFC', border: '#E2E8F0', icon: ReceiptLongRoundedIcon, hasFlame: false },
    selected: { label: 'Placed', color: '#7C3AED', bg: '#F5F3FF', border: '#DDD6FE', icon: ReceiptLongRoundedIcon, hasFlame: false },
    pending: { label: 'Pending', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A', icon: HourglassTopRoundedIcon, hasFlame: false },
    cooking: { label: 'Cooking', color: '#DE5A3D', bg: '#FFF1EE', border: '#FCDCD5', icon: WhatshotRoundedIcon, hasFlame: true },
    ready: { label: 'Ready', color: '#16A34A', bg: '#F0FDF4', border: '#BBF7D0', icon: CheckCircleRoundedIcon, hasFlame: false },
    served: { label: 'Completed', color: '#0F766E', bg: '#F0FDFA', border: '#99F6E4', icon: DoneAllRoundedIcon, hasFlame: false }
  };

  return statusMap[status] || statusMap.cooking;
}

function resolveOrderType(orderType, table) {
  if (table?.area && String(table.area).trim().toUpperCase().includes('BAR')) return 'BAR';
  if (orderType === 'take-away' || orderType === 'takeaway') return 'Take Away';
  if (orderType === 'delivery') return 'Delivery';
  return 'Dine In';
}

function StatCard({ title, value, tag, accentColor, tagBg, tagColor, icon: Icon, iconBg, iconColor }) {
  return (
    <Box
      sx={{
        p: { xs: 1.25, sm: 1.5, xl: 1.75 },
        height: '100%',
        minHeight: '82px',
        borderRadius: '16px',
        border: '1.5px solid #F1ECE8',
        bgcolor: '#FFFFFF',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 0.75,
        '&::before': {
          content: '""',
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: '5px',
          bgcolor: accentColor,
          borderTopLeftRadius: '16px',
          borderBottomLeftRadius: '16px'
        }
      }}
    >
      <Stack direction="row" spacing={{ xs: 1, sm: 1.25 }} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
        <Box
          sx={{
            width: { xs: 34, sm: 38 },
            height: { xs: 34, sm: 38 },
            minWidth: { xs: 34, sm: 38 },
            borderRadius: '10px',
            bgcolor: iconBg,
            border: `1px solid ${iconColor}22`,
            color: iconColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ml: 0.25
          }}
        >
          <Icon sx={{ fontSize: { xs: 18, sm: 20 } }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontSize: { xs: '0.62rem', sm: '0.66rem' },
              fontWeight: 800,
              color: '#94A3B8',
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              lineHeight: 1.1,
              whiteSpace: 'nowrap'
            }}
          >
            {title}
          </Typography>
          <Typography
            sx={{
              fontSize: { xs: '1.05rem', sm: '1.15rem', lg: '1.2rem', xl: '1.35rem' },
              fontWeight: 900,
              color: '#0F172A',
              lineHeight: 1.2,
              mt: 0.25,
              whiteSpace: 'nowrap'
            }}
          >
            {value}
          </Typography>
        </Box>
      </Stack>

      <Box
        sx={{
          px: { xs: 0.85, sm: 1 },
          py: 0.3,
          borderRadius: '16px',
          bgcolor: tagBg,
          color: tagColor,
          fontSize: { xs: '0.65rem', sm: '0.68rem' },
          fontWeight: 700,
          alignSelf: 'flex-start',
          flexShrink: 0,
          whiteSpace: 'nowrap'
        }}
      >
        {tag}
      </Box>
    </Box>
  );
}

export default function Order() {
  const theme = useTheme();
  const dispatch = useDispatch();
  const downLG = useMediaQuery(theme.breakpoints.down('lg'));
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const { user } = useAuth();
  const { orders, tables, kitchenTickets, menuItems: menuCatalog, mutating, loading } = useSelector((state) => state.restaurant);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const isCancelFlow = Boolean(deleteTarget?.ticketId);

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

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

    // Kitchen tickets are the source of truth for live/kitchen operations
    const ticketRows = (kitchenTickets || []).map((ticket) => {
      const relatedOrder = orderMap.get(ticket.order?._id || ticket.order) || null;
      const table = tableMap.get(ticket.tableId || relatedOrder?.tableId) || null;
      const totalItems = (ticket.items || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const amount = (ticket.items || []).reduce((sum, item) => {
        const menuItem = menuCatalog.find((entry) => String(entry.id || entry._id) === String(item.itemId || item.id));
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
        : [row.id, rawId, formattedOrderId, row.tableCode, row.tableArea, row.orderType, ...row.previewItems]
            .join(' ')
            .toLowerCase()
            .includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [displayRows, search, statusFilter]);

  const totalSales = filteredRows.reduce((sum, row) => sum + row.amount, 0);
  const activeCount = displayRows.filter((row) => row.status === 'cooking').length;
  const readyCount = displayRows.filter((row) => row.status === 'ready').length;
  const completedCount = displayRows.filter((row) => ['served', 'completed'].includes(row.status)).length;

  return (
    <Box sx={{ p: { xs: 2, md: 3.5 }, bgcolor: '#FDFCFB', minHeight: '100vh' }}>
      <Stack spacing={3}>
        {/* Top Header */}
        <Box>
          <Typography
            variant="h2"
            sx={{
              fontWeight: 900,
              fontSize: { xs: '1.75rem', md: '2.1rem' },
              color: '#0F172A',
              letterSpacing: '-0.02em'
            }}
          >
            Order Management
          </Typography>
          <Typography
            sx={{
              mt: 0.75,
              fontSize: '0.9rem',
              color: '#64748B',
              maxWidth: 760,
              lineHeight: 1.5
            }}
          >
            A clean live order table for floor teams. Track every order by id, date and time, table or customer, items, amount, status, and
            quick actions.
          </Typography>
        </Box>

        {/* 4 Stat Cards */}
        <Grid container spacing={{ xs: 1.5, sm: 2, xl: 2.5 }} alignItems="stretch">
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              title="VISIBLE ORDERS"
              value={filteredRows.length}
              tag="Result"
              accentColor="#DE5A3D"
              tagBg="#FFF1EE"
              tagColor="#DE5A3D"
              icon={LocalAtmRoundedIcon}
              iconBg="#FFF1EE"
              iconColor="#DE5A3D"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              title="ACTIVE ORDERS"
              value={activeCount}
              tag="In Kitchen"
              accentColor="#2563EB"
              tagBg="#EFF6FF"
              tagColor="#2563EB"
              icon={HourglassEmptyRoundedIcon}
              iconBg="#EFF6FF"
              iconColor="#2563EB"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              title="READY ORDERS"
              value={readyCount}
              tag="For Pickup"
              accentColor="#16A34A"
              tagBg="#F0FDF4"
              tagColor="#16A34A"
              icon={CheckCircleOutlineRoundedIcon}
              iconBg="#F0FDF4"
              iconColor="#16A34A"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              title="VISIBLE VALUE"
              value={`Rs ${totalSales.toLocaleString('en-IN')}`}
              tag="Total Net"
              accentColor="#0D9488"
              tagBg="#F0FDFA"
              tagColor="#0D9488"
              icon={RestaurantMenuRoundedIcon}
              iconBg="#F0FDFA"
              iconColor="#0D9488"
            />
          </Grid>
        </Grid>

        {/* Live Order Table Paper Card */}
        <Paper
          elevation={0}
          sx={{
            overflow: 'hidden',
            borderRadius: '20px',
            border: '1.5px solid #F1ECE8',
            bgcolor: '#FFFFFF',
            boxShadow: '0 4px 20px rgba(0,0,0,0.02)'
          }}
        >
          {/* Table Header Bar */}
          <Box sx={{ px: { xs: 2, md: 3 }, py: 2.5 }}>
            <Stack
              direction={{ xs: 'column', lg: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', lg: 'center' }}
              spacing={2}
            >
              <Box>
                <Typography
                  variant="h4"
                  sx={{
                    fontWeight: 900,
                    fontSize: '1.25rem',
                    color: '#0F172A',
                    letterSpacing: '-0.01em'
                  }}
                >
                  Live Order Table
                </Typography>
                <Typography sx={{ fontSize: '0.825rem', color: '#64748B', mt: 0.25 }}>
                  Structured view for faster floor and billing operations.
                </Typography>
              </Box>

              {/* Search & Status Pill Filters */}
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={1.25}
                alignItems={{ xs: 'stretch', md: 'center' }}
                sx={{ width: { xs: '100%', lg: 'auto' }, flexWrap: 'wrap' }}
              >
                {/* Search Box */}
                <TextField
                  size="small"
                  placeholder="Search order id, table, customer, item..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon sx={{ fontSize: 19, color: '#94A3B8', ml: 0.5 }} />
                      </InputAdornment>
                    )
                  }}
                  sx={{
                    minWidth: { xs: '100%', md: 260, lg: 320 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '24px',
                      bgcolor: '#F8FAFC',
                      fontSize: '0.85rem',
                      height: 40,
                      border: '1px solid #E2E8F0',
                      '& fieldset': { border: 'none' },
                      '&:hover': { bgcolor: '#F1F5F9' }
                    }
                  }}
                />

                {/* Filter Pills with Terracotta / Orange Background Container */}
                <Box
                  sx={{
                    p: 0.5,
                    borderRadius: '24px',
                    bgcolor: '#FFF7ED',
                    border: '1.2px solid #FFEDD5',
                    display: 'flex',
                    alignItems: 'center',
                    overflowX: 'auto',
                    maxWidth: '100%',
                    '::-webkit-scrollbar': { display: 'none' }
                  }}
                >
                  <Stack direction="row" spacing={0.6} alignItems="center" sx={{ minWidth: 'max-content' }}>
                    <ButtonBase
                      onClick={() => setStatusFilter('all')}
                      sx={{
                        px: 1.5,
                        py: 0.5,
                        borderRadius: '20px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        bgcolor: statusFilter === 'all' ? '#DE5A3D' : '#FFFFFF',
                        color: statusFilter === 'all' ? '#FFFFFF' : '#475569',
                        border: statusFilter === 'all' ? 'none' : '1px solid #FED7AA',
                        boxShadow: statusFilter === 'all' ? '0 2px 8px rgba(222,90,61,0.3)' : 'none',
                        transition: 'all 0.2s',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      All ({displayRows.length})
                    </ButtonBase>

                    <ButtonBase
                      onClick={() => setStatusFilter('cooking')}
                      sx={{
                        px: 1.5,
                        py: 0.5,
                        borderRadius: '20px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        bgcolor: statusFilter === 'cooking' ? '#DE5A3D' : '#FFFFFF',
                        color: statusFilter === 'cooking' ? '#FFFFFF' : '#DE5A3D',
                        border: statusFilter === 'cooking' ? 'none' : '1px solid #FCDCD5',
                        boxShadow: statusFilter === 'cooking' ? '0 2px 8px rgba(222,90,61,0.3)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.5,
                        transition: 'all 0.2s',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <span>🔥</span> {activeCount} Cooking
                    </ButtonBase>

                    <ButtonBase
                      onClick={() => setStatusFilter('ready')}
                      sx={{
                        px: 1.5,
                        py: 0.5,
                        borderRadius: '20px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        bgcolor: statusFilter === 'ready' ? '#16A34A' : '#FFFFFF',
                        color: statusFilter === 'ready' ? '#FFFFFF' : '#16A34A',
                        border: statusFilter === 'ready' ? 'none' : '1px solid #BBF7D0',
                        boxShadow: statusFilter === 'ready' ? '0 2px 8px rgba(22,163,74,0.3)' : 'none',
                        transition: 'all 0.2s',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {readyCount} Ready
                    </ButtonBase>

                    <ButtonBase
                      onClick={() => setStatusFilter('completed')}
                      sx={{
                        px: 1.5,
                        py: 0.5,
                        borderRadius: '20px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        bgcolor: statusFilter === 'completed' ? '#0F766E' : '#FFFFFF',
                        color: statusFilter === 'completed' ? '#FFFFFF' : '#64748B',
                        border: statusFilter === 'completed' ? 'none' : '1px solid #99F6E4',
                        boxShadow: statusFilter === 'completed' ? '0 2px 8px rgba(15,118,110,0.3)' : 'none',
                        transition: 'all 0.2s',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {completedCount} Completed
                    </ButtonBase>
                  </Stack>
                </Box>

                {/* Rows Tag */}
                <Box
                  sx={{
                    px: 1.25,
                    py: 0.6,
                    borderRadius: '20px',
                    bgcolor: '#FFF1EE',
                    color: '#DE5A3D',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.6,
                    whiteSpace: 'nowrap',
                    alignSelf: { xs: 'flex-start', md: 'center' }
                  }}
                >
                  <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#DE5A3D' }} />
                  {filteredRows.length} rows
                </Box>
              </Stack>
            </Stack>
          </Box>

          {filteredRows.length === 0 && loading ? (
            // isLoading guard (2026-09-16 fix, agent.md) — same as TableGrid.jsx: without this,
            // the very first render after navigating in showed "No orders found" instead of a
            // spinner, since `orders` is genuinely [] while fetchRestaurantData is still in flight.
            <Box sx={{ p: { xs: 4, md: 8 }, textAlign: 'center', bgcolor: '#FBFBFA' }}>
              <CircularProgress size={36} sx={{ color: '#CBD5E1', mb: 1.5 }} />
              <Typography variant="body1" sx={{ color: '#64748B', fontWeight: 700 }}>
                Loading orders…
              </Typography>
            </Box>
          ) : filteredRows.length === 0 ? (
            <Box sx={{ p: { xs: 4, md: 8 }, textAlign: 'center', bgcolor: '#FBFBFA' }}>
              <ReceiptLongRoundedIcon sx={{ fontSize: 48, color: '#CBD5E1', mb: 1.5 }} />
              <Typography variant="h4" sx={{ color: '#64748B', fontWeight: 700 }}>
                No orders found
              </Typography>
              <Typography variant="body2" sx={{ color: '#94A3B8', mt: 0.75 }}>
                Try adjusting your search or switching status tabs.
              </Typography>
            </Box>
          ) : downLG ? (
            <Stack spacing={1.5} sx={{ p: 2, bgcolor: '#FFFFFF' }}>
              {filteredRows.map((row) => {
                const { date, time } = formatDateTime(row.startedAt);
                const statusConfig = getStatusConfig(row.status);
                const rawHash = String(row.rawId || row.id || '')
                  .replace(/\D/g, '')
                  .padEnd(24, 'a')
                  .slice(0, 24);

                return (
                  <Box
                    key={row.id}
                    sx={{
                      p: 2,
                      borderRadius: '16px',
                      border: '1.2px solid #F1ECE8',
                      bgcolor: '#FFFFFF',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
                    }}
                  >
                    <Stack spacing={1.5}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
                          <Avatar
                            sx={{
                              width: 36,
                              height: 36,
                              borderRadius: '10px',
                              bgcolor: '#FFF1EE',
                              color: '#DE5A3D',
                              border: '1px solid #FCDCD5',
                              flexShrink: 0
                            }}
                          >
                            <LocalAtmRoundedIcon sx={{ fontSize: 18 }} />
                          </Avatar>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography noWrap sx={{ fontWeight: 800, fontSize: '0.92rem', color: '#0F172A', lineHeight: 1.1 }}>
                              {formatOrderNumber(row)}
                            </Typography>
                            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.35, minWidth: 0 }}>
                              <Typography
                                sx={{
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  color: '#2563EB',
                                  textTransform: 'capitalize',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0
                                }}
                              >
                                {row.orderType}
                              </Typography>
                              <Typography
                                noWrap
                                sx={{
                                  fontSize: '0.68rem',
                                  color: '#94A3B8',
                                  fontFamily: 'monospace',
                                  minWidth: 0,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }}
                              >
                                #{rawHash.slice(0, 8)}
                              </Typography>
                            </Stack>
                          </Box>
                        </Stack>

                        <Typography sx={{ fontWeight: 900, fontSize: '0.98rem', color: '#0F172A', whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'right' }}>
                          Rs {Number(row.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </Typography>
                      </Stack>

                      <Grid container spacing={1} sx={{ bgcolor: '#F8FAFC', p: 1.5, borderRadius: '12px' }}>
                        <Grid size={{ xs: 6 }}>
                          <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
                            Date & Time
                          </Typography>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#0F172A', mt: 0.25 }}>{date}</Typography>
                          <Typography sx={{ fontSize: '0.75rem', color: '#64748B' }}>
                            {time} · {elapsed(row.startedAt)}
                          </Typography>
                        </Grid>

                        <Grid size={{ xs: 6 }}>
                          <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
                            Table / Customer
                          </Typography>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#0F172A', mt: 0.25 }}>
                            {row.tableCode} · {row.tableArea}
                          </Typography>
                          <Typography sx={{ fontSize: '0.75rem', color: '#64748B' }}>{row.guests} guests</Typography>
                        </Grid>
                      </Grid>

                      <Box>
                        <Typography sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#0F172A' }}>{row.totalItems} items</Typography>
                        <Typography sx={{ fontSize: '0.75rem', color: '#64748B', mt: 0.25 }}>
                          {row.previewItems.length ? row.previewItems.join(', ') : 'No items added'}
                        </Typography>
                      </Box>

                      {/* Status Dropdown & Action Buttons */}
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ pt: 0.5 }}>
                        <FormControl size="small" sx={{ minWidth: 140 }}>
                          <Select
                            value={row.status}
                            onChange={(event) => handleStatusMenuChange(row, event.target.value)}
                            IconComponent={KeyboardArrowDownRoundedIcon}
                            sx={{
                              height: 34,
                              borderRadius: '18px',
                              bgcolor: statusConfig.bg,
                              border: `1.2px solid ${statusConfig.border}`,
                              color: statusConfig.color,
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              '& fieldset': { border: 'none' },
                              '& .MuiSelect-icon': { color: statusConfig.color, fontSize: 18 }
                            }}
                          >
                            {['cooking', 'ready', 'served'].map((statusKey) => {
                              const optionStatusConfig = getStatusConfig(statusKey);
                              return (
                                <MenuItem key={statusKey} value={statusKey}>
                                  <Stack direction="row" spacing={0.75} alignItems="center">
                                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: optionStatusConfig.color }} />
                                    {optionStatusConfig.hasFlame && <span>🔥</span>}
                                    <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: optionStatusConfig.color }}>
                                      {optionStatusConfig.label}
                                    </Typography>
                                  </Stack>
                                </MenuItem>
                              );
                            })}
                          </Select>
                        </FormControl>

                        <Stack direction="row" spacing={1}>
                          <IconButton
                            size="small"
                            onClick={() => navigate('/table', { state: { selectedTableId: row.tableId } })}
                            sx={{ width: 34, height: 34, borderRadius: '8px', bgcolor: '#EFF6FF', color: '#2563EB' }}
                          >
                            <OpenInNewRoundedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => navigate('/pos', { state: { selectedTableId: row.tableId } })}
                            sx={{ width: 34, height: 34, borderRadius: '8px', bgcolor: '#FFFBEB', color: '#D97706' }}
                          >
                            <EditOutlinedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => navigate('/pos', { state: { selectedTableId: row.tableId } })}
                            sx={{
                              width: 34,
                              height: 34,
                              borderRadius: '8px',
                              bgcolor: '#F8FAFC',
                              color: '#64748B',
                              border: '1px solid #E2E8F0'
                            }}
                          >
                            <PrintOutlinedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => setDeleteTarget(row)}
                            sx={{ width: 34, height: 34, borderRadius: '8px', bgcolor: '#FEF2F2', color: '#DC2626' }}
                          >
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          ) : (
            <TableContainer sx={{ bgcolor: '#FFFFFF', overflowX: 'auto', width: '100%' }}>
              <Table sx={{ width: '100%', minWidth: { xs: 800, lg: '100%' } }}>
                <TableHead>
                  <TableRow
                    sx={{
                      '& th': {
                        bgcolor: '#FFFFFF',
                        color: '#64748B',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        py: 1.5,
                        px: { xs: 1.2, md: 1.8 },
                        borderBottom: '1.5px solid #F1ECE8',
                        whiteSpace: 'nowrap'
                      }
                    }}
                  >
                    <TableCell>ORDER ID</TableCell>
                    <TableCell>DATE & TIME</TableCell>
                    <TableCell>TABLE / CUSTOMER</TableCell>
                    <TableCell>ITEMS</TableCell>
                    <TableCell>AMOUNT</TableCell>
                    <TableCell>STATUS</TableCell>
                    <TableCell align="right">ACTION</TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {filteredRows.map((row) => {
                    const { date, time } = formatDateTime(row.startedAt);
                    const statusConfig = getStatusConfig(row.status);
                    const rawHash = String(row.rawId || row.id || '')
                      .replace(/\D/g, '')
                      .padEnd(24, 'a')
                      .slice(0, 24);

                    return (
                      <TableRow
                        key={row.id}
                        sx={{
                          '& td': {
                            py: 1.4,
                            px: { xs: 1.2, md: 1.8 },
                            borderBottom: '1px solid #F1ECE8'
                          },
                          '&:hover': { bgcolor: '#FCFAF9' },
                          transition: 'background-color 0.15s'
                        }}
                      >
                        {/* ORDER ID */}
                        <TableCell sx={{ minWidth: 160 }}>
                          <Stack direction="row" spacing={1.2} alignItems="center">
                            <Box
                              sx={{
                                width: 34,
                                height: 34,
                                borderRadius: '9px',
                                bgcolor: '#FFF1EE',
                                color: '#DE5A3D',
                                border: '1px solid #FCDCD5',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              <LocalAtmRoundedIcon sx={{ fontSize: 16 }} />
                            </Box>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography
                                noWrap
                                sx={{
                                  fontWeight: 900,
                                  fontSize: '0.88rem',
                                  color: '#0F172A',
                                  lineHeight: 1.1,
                                  mb: 0.25
                                }}
                              >
                                {formatOrderNumber(row)}
                              </Typography>
                              <Stack direction="row" spacing={0.6} alignItems="center">
                                <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#2563EB' }}>{row.orderType}</Typography>
                                <Typography sx={{ fontSize: '0.68rem', color: '#94A3B8', fontFamily: 'monospace' }}>
                                  {rawHash.slice(0, 12)}
                                </Typography>
                              </Stack>
                            </Box>
                          </Stack>
                        </TableCell>

                        {/* DATE & TIME */}
                        <TableCell sx={{ minWidth: 130 }}>
                          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem', color: '#0F172A', lineHeight: 1.2 }}>{date}</Typography>
                          <Stack direction="row" spacing={0.4} alignItems="center" sx={{ mt: 0.25 }}>
                            <AccessTimeRoundedIcon sx={{ fontSize: 13, color: '#94A3B8' }} />
                            <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 500 }}>{time}</Typography>
                            <Typography sx={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 600 }}>
                              • {elapsed(row.startedAt)}
                            </Typography>
                          </Stack>
                        </TableCell>

                        {/* TABLE / CUSTOMER */}
                        <TableCell sx={{ minWidth: 140 }}>
                          <Stack direction="row" spacing={1.2} alignItems="center">
                            <Box
                              sx={{
                                width: 32,
                                height: 32,
                                borderRadius: '50%',
                                bgcolor: '#F0FDFA',
                                color: '#0D9488',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              <RestaurantMenuRoundedIcon sx={{ fontSize: 16 }} />
                            </Box>
                            <Box>
                              <Stack direction="row" spacing={0.4} alignItems="center">
                                <Typography sx={{ fontWeight: 800, fontSize: '0.84rem', color: '#0F172A' }}>{row.tableCode}</Typography>
                                <Typography sx={{ fontSize: '0.84rem', color: '#94A3B8', fontWeight: 500 }}>• {row.tableArea}</Typography>
                              </Stack>
                              <Typography sx={{ fontSize: '0.72rem', color: '#64748B', mt: 0.15 }}>{row.guests} guests</Typography>
                            </Box>
                          </Stack>
                        </TableCell>

                        {/* ITEMS */}
                        <TableCell sx={{ minWidth: 130, maxWidth: 200 }}>
                          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem', color: '#0F172A', lineHeight: 1.2 }}>
                            {row.totalItems} items
                          </Typography>
                          <Typography
                            sx={{
                              fontSize: '0.74rem',
                              color: '#64748B',
                              mt: 0.2,
                              maxWidth: 180,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {row.previewItems.length ? row.previewItems.join(', ') : 'No items added'}
                          </Typography>
                        </TableCell>

                        {/* AMOUNT */}
                        <TableCell sx={{ minWidth: 100 }}>
                          <Typography sx={{ fontWeight: 900, fontSize: '0.9rem', color: '#0F172A', whiteSpace: 'nowrap' }}>
                            Rs {Number(row.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </Typography>
                        </TableCell>

                        {/* STATUS */}
                        <TableCell sx={{ minWidth: 135 }}>
                          <FormControl size="small">
                            <Select
                              value={row.status}
                              onChange={(event) => handleStatusMenuChange(row, event.target.value)}
                              IconComponent={KeyboardArrowDownRoundedIcon}
                              sx={{
                                height: 30,
                                borderRadius: '16px',
                                bgcolor: statusConfig.bg,
                                border: `1.2px solid ${statusConfig.border}`,
                                color: statusConfig.color,
                                fontSize: '0.75rem',
                                fontWeight: 800,
                                px: 0.5,
                                '& fieldset': { border: 'none' },
                                '& .MuiSelect-select': {
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 0.5,
                                  py: 0.35,
                                  pr: '24px !important'
                                },
                                '& .MuiSelect-icon': {
                                  color: statusConfig.color,
                                  fontSize: 17,
                                  right: 4
                                }
                              }}
                            >
                              {['cooking', 'ready', 'served'].map((statusKey) => {
                                const optionStatusConfig = getStatusConfig(statusKey);
                                return (
                                  <MenuItem key={statusKey} value={statusKey}>
                                    <Stack direction="row" spacing={0.75} alignItems="center">
                                      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: optionStatusConfig.color }} />
                                      {optionStatusConfig.hasFlame && <span>🔥</span>}
                                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: optionStatusConfig.color }}>
                                        {optionStatusConfig.label}
                                      </Typography>
                                    </Stack>
                                  </MenuItem>
                                );
                              })}
                            </Select>
                          </FormControl>
                        </TableCell>

                        {/* ACTION */}
                        <TableCell align="right" sx={{ minWidth: 145 }}>
                          <Stack direction="row" spacing={0.6} justifyContent="flex-end">
                            <Tooltip title="View Table Order">
                              <IconButton
                                size="small"
                                onClick={() => navigate('/table', { state: { selectedTableId: row.tableId } })}
                                sx={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '7px',
                                  bgcolor: '#EFF6FF',
                                  color: '#2563EB',
                                  '&:hover': { bgcolor: '#DBEAFE' }
                                }}
                              >
                                <OpenInNewRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>

                            <Tooltip title="Edit Order in POS">
                              <IconButton
                                size="small"
                                onClick={() => navigate('/pos', { state: { selectedTableId: row.tableId } })}
                                sx={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '7px',
                                  bgcolor: '#FFFBEB',
                                  color: '#D97706',
                                  '&:hover': { bgcolor: '#FEF3C7' }
                                }}
                              >
                                <EditOutlinedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>

                            <Tooltip title="Print Receipt">
                              <IconButton
                                size="small"
                                onClick={() => navigate('/pos', { state: { selectedTableId: row.tableId } })}
                                sx={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '7px',
                                  bgcolor: '#F8FAFC',
                                  color: '#64748B',
                                  border: '1px solid #E2E8F0',
                                  '&:hover': { bgcolor: '#F1F5F9' }
                                }}
                              >
                                <PrintOutlinedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>

                            <Tooltip title={row.ticketId ? 'Cancel Order' : 'Delete Order'}>
                              <IconButton
                                size="small"
                                onClick={() => setDeleteTarget(row)}
                                disabled={mutating}
                                sx={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '7px',
                                  bgcolor: '#FEF2F2',
                                  color: '#DC2626',
                                  '&:hover': { bgcolor: '#FEE2E2' }
                                }}
                              >
                                <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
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
                    ? 'This KOT was already sent to the kitchen — the order stays on record as Cancelled, with your reason, for the Cancel KOT Report.'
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
