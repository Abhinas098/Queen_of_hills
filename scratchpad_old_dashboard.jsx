import { useEffect, useMemo } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import AutoGraphRoundedIcon from '@mui/icons-material/AutoGraphRounded';
import DeliveryDiningRoundedIcon from '@mui/icons-material/DeliveryDiningRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import LocalDiningRoundedIcon from '@mui/icons-material/LocalDiningRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import LunchDiningRoundedIcon from '@mui/icons-material/LunchDiningRounded';
import PendingActionsRoundedIcon from '@mui/icons-material/PendingActionsRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

import { DataGrid } from '@mui/x-data-grid';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { useDispatch, useSelector } from 'store';
import { fetchRestaurantData } from '../../store/slices/restaurant';
import MainCard from '../../ui-component/cards/MainCard';
import { formatCurrency } from './tables/utils';
import useAuth from '../../hooks/useAuth';
import TakeAwayDashboard from './TakeAwayDashboard';

function formatOrderNumber(order) {
  const seed = `${order?.id || ''}${order?.tableId || ''}${order?.startedAt || ''}`;
  const numeric = seed.replace(/\D/g, '');
  if (numeric.length >= 4) return `#${numeric.slice(-4)}`;

  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 9000;
  }
  return `#${String(hash + 1000).slice(-4)}`;
}

function elapsed(startedAt) {
  if (!startedAt) return '0m';
  const diff = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  if (diff < 60) return `${diff}s`;
  return `${Math.floor(diff / 60)}m ${diff % 60}s`;
}

function getStatusConfig(status) {
  const map = {
    ordering: { label: 'Draft', sx: { bgcolor: 'rgba(148,163,184,0.12)', color: '#64748B' } },
    pending: { label: 'Pending', sx: { bgcolor: 'rgba(217,119,6,0.12)', color: '#D97706' } },
    selected: { label: 'Placed', sx: { bgcolor: 'rgba(124,58,237,0.12)', color: '#7C3AED' } },
    cooking: { label: 'Cooking', sx: { bgcolor: 'rgba(220,38,38,0.12)', color: '#DC2626' } },
    ready: { label: 'Ready', sx: { bgcolor: 'rgba(22,163,74,0.12)', color: '#16A34A' } },
    served: { label: 'Served', sx: { bgcolor: 'rgba(14,165,233,0.12)', color: '#0284C7' } }
  };

  return map[status] || map.pending;
}

function SummaryCard({ accent, caption, icon: Icon, subtitle, title, value }) {
  return (
    <MainCard border boxShadow sx={{ height: '100%', bgcolor: '#FFFFFF' }}>
      <Stack spacing={2}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: 3,
              bgcolor: `${accent}18`,
              color: accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon sx={{ fontSize: 24 }} />
          </Box>
          <Chip
            label={caption}
            size="small"
            sx={{ fontWeight: 700, bgcolor: 'rgba(15,23,42,0.05)', color: 'text.secondary' }}
          />
        </Stack>
        <Box>
          <Typography variant="body2" color="text.secondary">{title}</Typography>
          <Typography variant="h2" sx={{ mt: 0.5 }}>{value}</Typography>
        </Box>
        <Typography variant="caption" color="text.secondary">{subtitle}</Typography>
      </Stack>
    </MainCard>
  );
}

export default function Dashboard() {
  const theme = useTheme();
  const dispatch = useDispatch();
  const downLG = useMediaQuery(theme.breakpoints.down('lg'));
  const { modules } = useAuth();

  if (modules && modules.includes('takeaway') && !modules.includes('restaurant')) {
    return <TakeAwayDashboard />;
  }
  const { orders, tables, staffMembers: waiters, kitchenTickets, menuItems } = useSelector((state) => state.restaurant);

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

  const menuById = useMemo(
    () => menuItems.reduce((acc, item) => ({ ...acc, [item.id]: item }), {}),
    [menuItems]
  );

  const liveOrders = useMemo(
    () =>
      Object.values(orders)
        .map((order) => {
          const table = tables.find((entry) => entry.id === order.tableId);
          const kitchenTicket = kitchenTickets.find((entry) => entry.tableId === order.tableId || entry.order === order.id);
          const amount = (order.items || []).reduce((sum, item) => sum + ((menuById[item.itemId]?.price || 0) * item.quantity), 0);
          const totalItems = (order.items || []).reduce((sum, item) => sum + item.quantity, 0);
          const status = kitchenTicket?.status || (totalItems > 0 ? 'pending' : 'ordering');
          const orderType = kitchenTicket?.orderType || 'dine-in';

          return {
            ...order,
            amount,
            guests: order.guests || 0,
            kitchenTicket,
            orderType,
            orderNo: formatOrderNumber(order),
            source: table?.name || order.tableId || 'Walk-in',
            status,
            table,
            totalItems
          };
        })
        .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime()),
    [kitchenTickets, menuById, orders, tables]
  );

  const liveRevenue = liveOrders.reduce((sum, order) => sum + order.amount, 0);
  const occupiedTables = tables.filter((table) => table.status === 'Occupied').length;
  const availableTables = tables.filter((table) => table.status === 'Available').length;
  const reservedTables = tables.filter((table) => table.status === 'Reserved').length;
  const readyOrders = kitchenTickets.filter((ticket) => ticket.status === 'ready').length;
  const cookingOrders = kitchenTickets.filter((ticket) => ticket.status === 'cooking').length;
  const pendingOrders = liveOrders.filter((order) => ['pending', 'selected', 'ordering'].includes(order.status)).length;
  const activeStaff = waiters.filter((waiter) => waiter.status === 'available').length;
  const lowStockCount = menuItems.filter((item) => item.status === 'out-of-stock').length;
  const avgOrderValue = liveOrders.length ? Math.round(liveRevenue / liveOrders.length) : 0;
  const avgPrepMinutes = kitchenTickets.length
    ? Math.round(
        kitchenTickets.reduce((sum, ticket) => {
          const startedAt = new Date(ticket.sentAt || Date.now()).getTime();
          return sum + (Date.now() - startedAt) / 60000;
        }, 0) / kitchenTickets.length
      )
    : 0;

  const channelMix = useMemo(() => {
    const channels = [
      { key: 'dine-in', label: 'Dine In', color: '#2563EB', icon: TableRestaurantRoundedIcon },
      { key: 'bar', label: 'BAR', color: '#7C2D12', icon: LocalBarRoundedIcon },
      { key: 'take-away', label: 'Take Away', color: '#D97706', icon: LunchDiningRoundedIcon },
      { key: 'delivery', label: 'Delivery', color: '#16A34A', icon: DeliveryDiningRoundedIcon }
    ];

    const total = liveOrders.reduce((sum, order) => sum + order.amount, 0);

    return channels.map((channel) => {
      const matching = liveOrders.filter((order) => order.orderType === channel.key);

      const amount = matching.reduce((sum, order) => sum + order.amount, 0);
      const percent = total ? Math.round((amount / total) * 100) : 0;

      return {
        ...channel,
        amount,
        count: matching.length,
        percent
      };
    });
  }, [kitchenTickets, liveOrders]);

  const topItems = useMemo(() => {
    const counts = {};
    liveOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        counts[item.itemId] = (counts[item.itemId] || 0) + item.quantity;
      });
    });

    return Object.entries(counts)
      .map(([itemId, quantity]) => ({
        itemId,
        quantity,
        name: menuById[itemId]?.name || itemId
      }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 4);
  }, [liveOrders, menuById]);

  const floorSignals = [
    { label: 'Occupied Tables', value: occupiedTables, subtext: `${availableTables} available now`, icon: TableRestaurantRoundedIcon, tone: '#FF6B35' },
    { label: 'Ready Orders', value: readyOrders, subtext: `${cookingOrders} still cooking`, icon: TaskAltRoundedIcon, tone: '#16A34A' },
    { label: 'Active Staff', value: activeStaff, subtext: `${waiters.length - activeStaff} busy`, icon: GroupsRoundedIcon, tone: '#2563EB' },
    { label: 'Menu Issues', value: lowStockCount, subtext: 'Out-of-stock items', icon: WarningAmberRoundedIcon, tone: '#D97706' }
  ];

  const orderRows = liveOrders.slice(0, 8).map((order) => ({
    id: order.id,
    order: order.orderNo,
    source: order.source,
    items: order.totalItems,
    total: formatCurrency(order.amount),
    guests: order.guests,
    eta: elapsed(order.startedAt),
    status: order.status
  }));

  const orderColumns = [
    { field: 'order', headerName: 'Order', flex: 0.8 },
    { field: 'source', headerName: 'Table / Source', flex: 1.2 },
    { field: 'items', headerName: 'Items', flex: 0.6 },
    { field: 'guests', headerName: 'Guests', flex: 0.6 },
    { field: 'total', headerName: 'Amount', flex: 0.8 },
    {
      field: 'status',
      headerName: 'Status',
      flex: 0.8,
      renderCell: (params) => {
        const config = getStatusConfig(params.value);
        return <Chip size="small" label={config.label} sx={{ fontWeight: 700, ...config.sx }} />;
      }
    },
    { field: 'eta', headerName: 'Live Time', flex: 0.8 }
  ];

  const shiftNotes = [
    `${pendingOrders} orders need immediate floor attention.`,
    reservedTables ? `${reservedTables} tables are reserved and need prep.` : 'No pending reservations right now.',
    lowStockCount ? `${lowStockCount} menu items are marked out of stock.` : 'Menu availability is stable across the shift.'
  ];

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard border boxShadow sx={{ overflow: 'hidden', bgcolor: '#FFFFFF' }}>
          <Box
            sx={{
              p: { xs: 2, md: 3 },
              borderRadius: 5,
              background:
                'radial-gradient(circle at top right, rgba(255,107,53,0.16), transparent 24%), linear-gradient(135deg, rgba(255,107,53,0.12) 0%, rgba(255,255,255,0.96) 44%, rgba(15,118,110,0.1) 100%)'
            }}
          >
            <Grid container spacing={{ xs: 2, md: 3 }} alignItems="stretch">
              <Grid size={{ xs: 12, lg: 7 }}>
                <Box
                  sx={{
                    height: '100%',
                    p: { xs: 2.5, md: 3.5 },
                    borderRadius: 4,
                    bgcolor: 'rgba(255,255,255,0.88)',
                    border: '1px solid rgba(255,255,255,0.7)',
                    boxShadow: '0 18px 44px rgba(15,23,42,0.06)'
                  }}
                >
                  <Stack spacing={3} sx={{ height: '100%', justifyContent: 'space-between' }}>
                    <Stack spacing={2.25}>
                      <Chip
                        icon={<RestaurantRoundedIcon sx={{ fontSize: '18px !important' }} />}
                        label="Restaurant command center"
                        sx={{ width: 'fit-content', bgcolor: '#FFFFFF', color: '#0F172A', fontWeight: 800, px: 0.5 }}
                      />
                      <Typography variant="h1" sx={{ maxWidth: 680, lineHeight: 1.08 }}>
                        Live control for tables, kitchen, staff, and orders in one place.
                      </Typography>
                      <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 620 }}>
                        Track service flow, kitchen load, and sales instantly with a dashboard built for active restaurant operations.
                      </Typography>
                    </Stack>

                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <SummaryCard
                          accent="#16A34A"
                          caption="Live revenue"
                          icon={TrendingUpRoundedIcon}
                          title="Current Sales"
                          value={formatCurrency(liveRevenue)}
                          subtitle={`${liveOrders.length} open orders on floor`}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <SummaryCard
                          accent="#2563EB"
                          caption="Kitchen"
                          icon={ReceiptLongRoundedIcon}
                          title="Pending Orders"
                          value={pendingOrders}
                          subtitle={`${readyOrders} ready for service`}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <SummaryCard
                          accent="#FF6B35"
                          caption="Tables"
                          icon={TableRestaurantRoundedIcon}
                          title="Occupied Tables"
                          value={`${occupiedTables}/${tables.length || 0}`}
                          subtitle={`${availableTables} open, ${reservedTables} reserved`}
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <SummaryCard
                          accent="#7C3AED"
                          caption="Team"
                          icon={GroupsRoundedIcon}
                          title="Staff On Floor"
                          value={activeStaff}
                          subtitle={`${waiters.length} total waiters in system`}
                        />
                      </Grid>
                    </Grid>
                  </Stack>
                </Box>
              </Grid>

              <Grid size={{ xs: 12, lg: 5 }} sx={{ alignSelf: 'flex-start' }}>
                <Box
                  sx={{
                    p: { xs: 2.5, md: 3 },
                    borderRadius: 4,
                    bgcolor: 'rgba(255,255,255,0.86)',
                    border: '1px solid rgba(148,163,184,0.14)',
                    boxShadow: '0 18px 44px rgba(15,23,42,0.08)',
                    display: 'flex'
                  }}
                >
                  <Stack spacing={2} sx={{ width: '100%' }}>
                    <Stack spacing={2}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="h4">Service Pulse</Typography>
                          <Typography variant="body2" color="text.secondary">High-value shift indicators</Typography>
                        </Box>
                        <Avatar sx={{ width: 42, height: 42, bgcolor: 'rgba(255,107,53,0.12)', color: '#FF6B35' }}>
                          <AutoGraphRoundedIcon />
                        </Avatar>
                      </Stack>

                      <Grid container spacing={1.5}>
                        {[
                          { label: 'Average order value', value: formatCurrency(avgOrderValue || 0) },
                          { label: 'Average kitchen time', value: `${avgPrepMinutes || 0} min` },
                          { label: 'Kitchen tickets live', value: kitchenTickets.length },
                          { label: 'Menu availability', value: `${menuItems.length ? Math.max(0, 100 - Math.round((lowStockCount / menuItems.length) * 100)) : 100}%` }
                        ].map((pulse) => (
                          <Grid key={pulse.label} size={{ xs: 12, sm: 6 }}>
                            <Box
                              sx={{
                                p: 2,
                                height: '100%',
                                borderRadius: 3,
                                bgcolor: '#F8FAFC',
                                border: '1px solid rgba(148,163,184,0.14)'
                              }}
                            >
                              <Typography variant="body2" color="text.secondary">{pulse.label}</Typography>
                              <Typography variant="h4" sx={{ mt: 1 }}>{pulse.value}</Typography>
                            </Box>
                          </Grid>
                        ))}
                      </Grid>
                    </Stack>

                    <Box
                      sx={{
                        p: { xs: 2.25, md: 2.5 },
                        borderRadius: 3,
                        bgcolor: '#0F172A',
                        color: '#FFFFFF',
                        border: '1px solid rgba(255,255,255,0.08)',
                        boxShadow: '0 20px 40px rgba(15,23,42,0.18)'
                      }}
                    >
                      <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.72)' }}>Highest risk right now</Typography>
                      <Typography variant="h3" sx={{ color: '#FFFFFF', mt: 0.5 }}>
                        {cookingOrders > readyOrders ? 'Kitchen backlog building' : 'Service handoff under control'}
                      </Typography>
                      <Divider sx={{ my: 1.5, borderColor: 'rgba(255,255,255,0.08)' }} />
                      <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.72)' }}>
                        {cookingOrders > readyOrders
                          ? `${cookingOrders} tickets are still cooking. Push floor updates and kitchen coordination.`
                          : `${readyOrders} orders are ready or near-ready. Front-of-house can accelerate delivery.`}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              </Grid>
            </Grid>
          </Box>
        </MainCard>
      </Grid>

      <Grid size={{ xs: 12, lg: 8 }}>
        <MainCard
          title="Live Orders Snapshot"
          secondary={
            <Chip
              icon={<AccessTimeRoundedIcon />}
              label="Refreshes every 3 seconds"
              size="small"
              sx={{ bgcolor: 'rgba(15,23,42,0.05)', color: 'text.secondary' }}
            />
          }
          border
          boxShadow
          sx={{ bgcolor: '#FFFFFF' }}
        >
          {downLG ? (
            <Stack spacing={1.5}>
              {orderRows.length ? (
                orderRows.map((row) => {
                  const config = getStatusConfig(row.status);
                  return (
                    <Box
                      key={row.id}
                      sx={{
                        p: 2,
                        borderRadius: 3,
                        border: '1px solid rgba(148,163,184,0.14)',
                        bgcolor: '#FCFCFD'
                      }}
                    >
                      <Stack spacing={1.25}>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="subtitle2" fontWeight={800}>{row.order}</Typography>
                            <Typography variant="body2" color="text.secondary">{row.source}</Typography>
                          </Box>
                          <Chip size="small" label={config.label} sx={{ fontWeight: 700, ...config.sx }} />
                        </Stack>
                        <Grid container spacing={1}>
                          <Grid size={{ xs: 6 }}>
                            <Typography variant="caption" color="text.secondary">Items</Typography>
                            <Typography variant="subtitle2">{row.items}</Typography>
                          </Grid>
                          <Grid size={{ xs: 6 }}>
                            <Typography variant="caption" color="text.secondary">Guests</Typography>
                            <Typography variant="subtitle2">{row.guests}</Typography>
                          </Grid>
                          <Grid size={{ xs: 6 }}>
                            <Typography variant="caption" color="text.secondary">Amount</Typography>
                            <Typography variant="subtitle2">{row.total}</Typography>
                          </Grid>
                          <Grid size={{ xs: 6 }}>
                            <Typography variant="caption" color="text.secondary">Live Time</Typography>
                            <Typography variant="subtitle2">{row.eta}</Typography>
                          </Grid>
                        </Grid>
                      </Stack>
                    </Box>
                  );
                })
              ) : (
                <Box sx={{ p: 3, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                  <Typography variant="body2" color="text.secondary">No live orders right now.</Typography>
                </Box>
              )}
            </Stack>
          ) : (
            <Box sx={{ height: 430 }}>
              <DataGrid
                rows={orderRows}
                columns={orderColumns}
                disableColumnMenu
                disableRowSelectionOnClick
                hideFooterSelectedRowCount
                pageSizeOptions={[8]}
                initialState={{ pagination: { paginationModel: { pageSize: 8, page: 0 } } }}
                sx={{
                  border: 'none',
                  '& .MuiDataGrid-columnHeaders': { borderBottom: '1px solid rgba(148,163,184,0.14)' },
                  '& .MuiDataGrid-cell': { borderBottom: '1px solid rgba(148,163,184,0.08)' }
                }}
              />
            </Box>
          )}
        </MainCard>
      </Grid>

      <Grid size={{ xs: 12, lg: 4 }}>
        <MainCard title="Channel Mix" border boxShadow sx={{ height: '100%', bgcolor: '#FFFFFF' }}>
          <Stack spacing={2.25}>
            {channelMix.map((channel) => {
              const Icon = channel.icon;
              return (
                <Box key={channel.key}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: 2.5,
                          bgcolor: `${channel.color}18`,
                          color: channel.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <Icon sx={{ fontSize: 18 }} />
                      </Box>
                      <Box>
                        <Typography variant="subtitle2">{channel.label}</Typography>
                        <Typography variant="caption" color="text.secondary">{channel.count} live orders</Typography>
                      </Box>
                    </Stack>
                    <Typography variant="subtitle2" fontWeight={800}>{channel.percent}%</Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={channel.percent}
                    sx={{
                      height: 9,
                      borderRadius: 999,
                      bgcolor: 'rgba(148,163,184,0.12)',
                      '& .MuiLinearProgress-bar': {
                        borderRadius: 999,
                        backgroundColor: channel.color
                      }
                    }}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
                    {formatCurrency(channel.amount)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </MainCard>
      </Grid>

      <Grid size={{ xs: 12, md: 6, xl: 4 }}>
        <MainCard title="Floor Signals" border boxShadow sx={{ height: '100%', bgcolor: '#FFFFFF' }}>
          <Stack spacing={1.5}>
            {floorSignals.map((signal) => {
              const Icon = signal.icon;
              return (
                <Stack
                  key={signal.label}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1.5}
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  sx={{ p: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.14)', bgcolor: '#FCFCFD' }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 3,
                      bgcolor: `${signal.tone}18`,
                      color: signal.tone,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Icon sx={{ fontSize: 22 }} />
                  </Box>
                  <Box sx={{ flexGrow: 1 }}>
                    <Typography variant="subtitle2">{signal.label}</Typography>
                    <Typography variant="h3">{signal.value}</Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ maxWidth: { xs: '100%', sm: 112 } }}>
                    {signal.subtext}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>
        </MainCard>
      </Grid>

      <Grid size={{ xs: 12, md: 6, xl: 4 }}>
        <MainCard title="Top Moving Items" border boxShadow sx={{ height: '100%', bgcolor: '#FFFFFF' }}>
          <Stack spacing={1.5}>
            {topItems.length ? (
              topItems.map((item, index) => (
                <Box key={item.itemId} sx={{ p: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.14)', bgcolor: '#FCFCFD' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Avatar sx={{ width: 36, height: 36, bgcolor: index === 0 ? 'rgba(255,107,53,0.14)' : 'rgba(15,118,110,0.12)', color: index === 0 ? '#FF6B35' : '#0F766E' }}>
                        <LocalDiningRoundedIcon sx={{ fontSize: 18 }} />
                      </Avatar>
                      <Box>
                        <Typography variant="subtitle2">{item.name}</Typography>
                        <Typography variant="caption" color="text.secondary">Live item movement</Typography>
                      </Box>
                    </Stack>
                    <Chip label={`${item.quantity} qty`} size="small" sx={{ fontWeight: 700 }} />
                  </Stack>
                </Box>
              ))
            ) : (
              <Box sx={{ p: 4, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                <Typography variant="body2" color="text.secondary">Top items will appear when orders are active.</Typography>
              </Box>
            )}
          </Stack>
        </MainCard>
      </Grid>

      <Grid size={{ xs: 12, xl: 4 }}>
        <MainCard title="Shift Notes" border boxShadow sx={{ height: '100%', bgcolor: '#FFFFFF' }}>
          <Stack spacing={1.5}>
            {shiftNotes.map((note) => (
              <Box key={note} sx={{ p: 2, borderRadius: 3, bgcolor: '#FCFCFD', border: '1px solid rgba(148,163,184,0.14)' }}>
                <Stack direction="row" spacing={1.25} alignItems="flex-start">
                  <PendingActionsRoundedIcon sx={{ fontSize: 18, color: '#FF6B35', mt: 0.2 }} />
                  <Typography variant="body2">{note}</Typography>
                </Stack>
              </Box>
            ))}
          </Stack>
        </MainCard>
      </Grid>
    </Grid>
  );
}
