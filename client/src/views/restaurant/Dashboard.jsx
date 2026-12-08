import { isHappyHourLine } from './tables/utils';
import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Chart from 'react-apexcharts';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import LocalFireDepartmentRoundedIcon from '@mui/icons-material/LocalFireDepartmentRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import PendingActionsRoundedIcon from '@mui/icons-material/PendingActionsRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { useDispatch, useSelector } from 'store';
import { fetchRestaurantData, fetchStoreStockData } from '../../store/slices/restaurant';
import { fetchDashboardSummary, fetchDailySalesReport, fetchVoidBillReport, fetchNcReport, fetchBillingRegister } from '../../api/restaurant';
import { onLiveChange } from '../../utils/liveSignals';

import useAuth from '../../hooks/useAuth';
import TakeAwayDashboard from './TakeAwayDashboard';
import ClassicDashboard from './ClassicDashboard';
import FloatingDashboardDateFilter from './components/FloatingDashboardDateFilter';

const STALE_MS = 20 * 1000;

// ── HEATMAP CONSTANTS ────────────────────────────────────────────────────────
const HEATMAP_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEATMAP_HOURS = ['11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM', '6 PM', '7 PM', '8 PM', '9 PM', '10 PM'];
const HOUR_SLOTS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

const HEATMAP_24_HOURS = [
  '12 AM', '1 AM', '2 AM', '3 AM', '4 AM', '5 AM', '6 AM', '7 AM', '8 AM', '9 AM', '10 AM', '11 AM',
  '12 PM', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM', '6 PM', '7 PM', '8 PM', '9 PM', '10 PM', '11 PM'
];
const HOUR_24_SLOTS = Array.from({ length: 24 }, (_, i) => i);

function getHeatmapColor(val) {
  if (val === 0) return { bg: '#F8FAFC', text: '#94A3B8' };
  if (val < 25) return { bg: '#FED7AA', text: '#7C2D12' };
  if (val < 50) return { bg: '#FDBA74', text: '#7C2D12' };
  if (val < 75) return { bg: '#FB923C', text: '#FFFFFF' };
  if (val < 90) return { bg: '#EA580C', text: '#FFFFFF' };
  return { bg: '#7C2D12', text: '#FFFFFF' };
}

// Fast Helper for Local (IST) Date string YYYY-MM-DD (zero unnecessary Date object allocations)
function getLocalDateStr(date = new Date()) {
  if (!date) return '';
  if (typeof date === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    if (date.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(date)) return date.slice(0, 10);
  }
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Calculate Date Range based on selected Timeframe (Rolling past intervals from today)
function getDateRangeForTimeframe(tf) {
  const now = new Date();
  const toStr = getLocalDateStr(now);
  const from = new Date(now);

  switch (tf) {
    case 'today':
      break;
    case 'yesterday': {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      const yestStr = getLocalDateStr(yest);
      return { dateFrom: yestStr, dateTo: yestStr };
    }
    case '3 d':
      from.setDate(now.getDate() - 2); // Today + previous 2 days = 3 days
      break;
    case '7 d':
      from.setDate(now.getDate() - 6); // Today + previous 6 days = 7 days
      break;
    case '15 d':
      from.setDate(now.getDate() - 14); // Today + previous 14 days = 15 days
      break;
    case '1 m':
      from.setDate(now.getDate() - 29); // Today + previous 29 days = 30 days (1 month)
      break;
    case '3 m':
      from.setDate(now.getDate() - 89); // Today + previous 89 days = 90 days (3 months)
      break;
    case '6 m':
      from.setDate(now.getDate() - 179); // Today + previous 179 days = 180 days (6 months)
      break;
    case '1 y':
      from.setDate(now.getDate() - 364); // Today + previous 364 days = 365 days (1 year)
      break;
    case '5 y':
      from.setDate(now.getDate() - (5 * 365 - 1)); // 5 years rolling
      break;
    default:
      from.setDate(now.getDate() - 29);
  }

  const fromStr = getLocalDateStr(from);
  return { dateFrom: fromStr, dateTo: toStr };
}

export default function Dashboard() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { modules } = useAuth();

  const {
    orders = [],
    tables = [],
    kitchenTickets = [],
    menuItems = [],
    storeStock = [],
    staffMembers = []
  } = useSelector((state) => state.restaurant);

  const [timeframe, setTimeframe] = useState('1 m');
  const [customRange, setCustomRange] = useState(getDateRangeForTimeframe('1 m'));
  const [dishTab, setDishTab] = useState('top'); // 'top' | 'unselling'
  const [dishPage, setDishPage] = useState(1);
  const [insightsTab, setInsightsTab] = useState('category'); // 'category' | 'payments' | 'channels'
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [heatmapModalOpen, setHeatmapModalOpen] = useState(false);
  const [cancelledModalOpen, setCancelledModalOpen] = useState(false);
  const [cancelledTab, setCancelledTab] = useState('bills'); // 'bills' | 'kots' | 'items'
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [todaySummary, setTodaySummary] = useState(null);
  const [dailySales, setDailySales] = useState(null);
  const [voidBills, setVoidBills] = useState([]);
  const [ncOrders, setNcOrders] = useState([]);
  const [pendingBills, setPendingBills] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);

  // In-memory cache for instant filter switching (zero wait time)
  const reportCache = useMemo(() => new Map(), []);
  const reqIdRef = useRef(0);

  // Initial load - load restaurant base data & today's summary
  useEffect(() => {
    dispatch(fetchRestaurantData());
    // Store stock exists only with the restaurant inventory ledger; without it the request is refused.
    if (modules?.includes('restaurant-inventory-ledger')) dispatch(fetchStoreStockData());

    const todayStr = getLocalDateStr();
    fetchDashboardSummary({ dateFrom: todayStr, dateTo: todayStr })
      .then((res) => {
        setTodaySummary(res || null);
        reportCache.set(`summary_${todayStr}_${todayStr}`, res || null);
      })
      .catch(() => { });
  }, [dispatch, reportCache]);

  // Load dashboard reports when timeframe or customRange changes (with instant cache hit)
  const loadReports = useCallback(
    async (tf, range = null, quiet = false) => {
      let dateFrom, dateTo;
      if (tf === 'custom' && range?.from && range?.to) {
        dateFrom = range.from;
        dateTo = range.to;
      } else {
        const dates = getDateRangeForTimeframe(tf);
        dateFrom = dates.dateFrom;
        dateTo = dates.dateTo;
      }
      const todayStr = getLocalDateStr();
      const cacheKey = `${dateFrom}_${dateTo}`;

      // Instant cache retrieval if already fetched (0ms delay)
      if (reportCache.has(cacheKey)) {
        const cached = reportCache.get(cacheKey);
        setDashboardSummary(cached.summary);
        setDailySales(cached.sales);
        setVoidBills(cached.voids);
        setNcOrders(cached.ncs || []);
        setPendingBills(cached.pending || []);
        if (cached.todaySum) setTodaySummary(cached.todaySum);
        setLoadingReports(false);
        return;
      }

      const currentReqId = ++reqIdRef.current;
      if (!quiet) setLoadingReports(true);

      try {
        const [sumRes, salesRes, voidRes, ncRes, regRes, todayRes] = await Promise.allSettled([
          fetchDashboardSummary({ dateFrom, dateTo }),
          fetchDailySalesReport({ dateFrom, dateTo }),
          fetchVoidBillReport({ dateFrom, dateTo }),
          fetchNcReport({ dateFrom, dateTo }),
          fetchBillingRegister({ dateFrom, dateTo, pending: true }),
          dateFrom === todayStr && dateTo === todayStr
            ? Promise.resolve(null)
            : fetchDashboardSummary({ dateFrom: todayStr, dateTo: todayStr })
        ]);

        if (reqIdRef.current !== currentReqId) return; // Discard stale request

        const summary = sumRes.status === 'fulfilled' ? sumRes.value || null : null;
        const sales = salesRes.status === 'fulfilled' ? salesRes.value || null : null;
        const voids = voidRes.status === 'fulfilled' ? voidRes.value || [] : [];
        const ncs = ncRes.status === 'fulfilled' ? ncRes.value || [] : [];
        const allBills = regRes.status === 'fulfilled' ? regRes.value || [] : [];
        const pending = allBills.filter((b) => Number(b.settlementPending) > 0);
        const todaySum = todayRes.status === 'fulfilled' ? todayRes.value || null : null;

        setDashboardSummary(summary);
        setDailySales(sales);
        setVoidBills(voids);
        setNcOrders(ncs);
        setPendingBills(pending);
        if (todaySum) setTodaySummary(todaySum);

        // Store in cache for instantaneous future switching
        reportCache.set(cacheKey, { summary, sales, voids, ncs, pending, todaySum });
      } catch {
        // silent fallback
      } finally {
        if (reqIdRef.current === currentReqId) {
          setLoadingReports(false);
        }
      }
    },
    [reportCache]
  );

  useEffect(() => {
    loadReports(timeframe, customRange);
  }, [timeframe, customRange, loadReports]);

  // Sales change all through service. A change marks the figures old; they are read again quietly,
  // at most every STALE_MS, so a busy floor does not keep the heavy reports running.
  const stale = useRef(false);
  useEffect(() => {
    const live = onLiveChange(() => {
      stale.current = true;
    });
    const timer = window.setInterval(() => {
      if (!stale.current || document.hidden) return;
      stale.current = false;
      reportCache.clear();
      loadReports(timeframe, customRange, true);
    }, STALE_MS);
    return () => {
      live.stop();
      window.clearInterval(timer);
    };
  }, [timeframe, customRange, loadReports, reportCache]);

  // Date Filter Range Handlers
  const handleApplyRange = useCallback(({ preset, from, to }) => {
    if (preset === 'custom') {
      setTimeframe('custom');
      setCustomRange({ from, to });
    } else {
      setTimeframe(preset);
      const { dateFrom, dateTo } = getDateRangeForTimeframe(preset);
      setCustomRange({ from: dateFrom, to: dateTo });
    }
  }, []);

  const handleResetToday = useCallback(() => {
    const todayStr = getLocalDateStr();
    setTimeframe('today');
    setCustomRange({ from: todayStr, to: todayStr });
  }, []);

  // Compute active date string description for UI
  const activeDateLabel = useMemo(() => {
    if (timeframe === 'today') return "Today's";
    if (timeframe === 'yesterday') return "Yesterday's";
    if (timeframe === 'custom') return `${customRange.from} to ${customRange.to}`;
    return `Selected Range (${timeframe})`;
  }, [timeframe, customRange]);

  const isTodayActive = timeframe === 'today';

  const menuById = useMemo(() => {
    const map = {};
    if (Array.isArray(menuItems)) {
      for (let i = 0; i < menuItems.length; i++) {
        const item = menuItems[i];
        if (item) {
          if (item.id) map[item.id] = item;
          if (item._id) map[item._id] = item;
        }
      }
    }
    return map;
  }, [menuItems]);

  const tablesById = useMemo(() => {
    const map = new Map();
    if (Array.isArray(tables)) {
      for (let i = 0; i < tables.length; i++) {
        const t = tables[i];
        if (t) {
          if (t.id) map.set(t.id, t);
          if (t._id) map.set(t._id, t);
        }
      }
    }
    return map;
  }, [tables]);

  const ticketsByTableOrOrder = useMemo(() => {
    const map = new Map();
    if (Array.isArray(kitchenTickets)) {
      for (let i = 0; i < kitchenTickets.length; i++) {
        const kt = kitchenTickets[i];
        if (kt) {
          if (kt.tableId) map.set(kt.tableId, kt);
          if (kt.order) map.set(kt.order, kt);
          if (kt.orderId) map.set(kt.orderId, kt);
        }
      }
    }
    return map;
  }, [kitchenTickets]);

  const liveOrders = useMemo(() => {
    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    const todayStr = getLocalDateStr();
    const result = [];

    for (let i = 0; i < ordersList.length; i++) {
      const order = ordersList[i];
      if (!order) continue;
      if (['completed', 'cancelled', 'settled'].includes(order.status)) continue;

      const orderDate = order.createdAt || order.startedAt ? getLocalDateStr(order.createdAt || order.startedAt) : null;
      if (orderDate && orderDate !== todayStr) continue;

      const table = order.tableId ? tablesById.get(order.tableId) : null;
      if (table) {
        if (table.status !== 'Occupied') continue;
        if (table.occupiedAt && getLocalDateStr(table.occupiedAt) !== todayStr) continue;
      } else if (orderDate !== todayStr) {
        continue;
      }

      const kitchenTicket = (order.tableId ? ticketsByTableOrOrder.get(order.tableId) : null) || (order.id ? ticketsByTableOrOrder.get(order.id) : null);

      let amount = 0;
      let totalItems = 0;
      const items = order.items || [];
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        if (!item) continue;
        const qty = item.quantity || 1;
        const itemPrice = menuById[item.itemId || item.id]?.price || item.price || 0;
        amount += itemPrice * qty;
        totalItems += qty;
      }

      const status = kitchenTicket?.status || (totalItems > 0 ? 'pending' : 'ordering');
      const orderType = kitchenTicket?.orderType || 'dine-in';

      result.push({
        ...order,
        amount,
        guests: Number(order.guests || table?.guestsCurrent || table?.guests || 0),
        kitchenTicket,
        orderType,
        source: table?.name || (order.tableId ? `Table ${order.tableId}` : 'Walk-in'),
        status,
        table,
        totalItems
      });
    }

    return result;
  }, [orders, tablesById, ticketsByTableOrOrder, menuById]);

  // Live Running Table Bill from active tables occupied TODAY
  const liveTableRunningAmount = useMemo(() => {
    const todayStr = getLocalDateStr();
    const activeTablesList = (Array.isArray(tables) ? tables : []).filter((t) => {
      if (t.status !== 'Occupied') return false;
      if (t.occupiedAt && getLocalDateStr(t.occupiedAt) !== todayStr) return false;
      return true;
    });
    return activeTablesList.reduce((sum, t) => sum + (Number(t.runningBill) || 0), 0);
  }, [tables]);

  // KPI Calculations synced with date range
  const liveRevenue = isTodayActive ? liveOrders.reduce((sum, order) => sum + (order.amount || 0), 0) : 0;
  const rangeSettledAmount = Number(dashboardSummary?.total?.amount) || 0;
  const displayNetSale = rangeSettledAmount + liveRevenue;
  const totalNetSale = displayNetSale;
  const todaySettledAmount = Number(todaySummary?.total?.amount) || 0;
  const todayNetSale = isTodayActive
    ? displayNetSale
    : todaySettledAmount + liveOrders.reduce((sum, order) => sum + (order.amount || 0), 0);

  // Active Tables strictly from tables model
  const occupiedTables = (Array.isArray(tables) ? tables : []).filter((table) => table.status === 'Occupied').length;
  const totalTablesCount = Array.isArray(tables) ? tables.length : 0;
  const emptyTables = Math.max(0, totalTablesCount - occupiedTables);
  const occupancyPercent = totalTablesCount > 0 ? Math.round((occupiedTables / totalTablesCount) * 100) : 0;

  // Total KOTs: Active or Synced with selected date range (calculated on frontend from kitchenTickets and orders)
  const totalKitchenTickets = Array.isArray(kitchenTickets) ? kitchenTickets : [];
  const noOfKots = useMemo(() => {
    if (isTodayActive) return totalKitchenTickets.length;
    let { dateFrom, dateTo } = getDateRangeForTimeframe(timeframe);
    if (timeframe === 'custom' && customRange?.from && customRange?.to) {
      dateFrom = customRange.from;
      dateTo = customRange.to;
    }
    const ticketsInPeriod = totalKitchenTickets.filter((k) => {
      const kDate = getLocalDateStr(k.createdAt || k.date || k.time || k.updatedAt);
      return kDate >= dateFrom && kDate <= dateTo;
    });
    if (ticketsInPeriod.length > 0) return ticketsInPeriod.length;
    return dashboardSummary?.total?.kots || dashboardSummary?.total?.kotCount || totalKitchenTickets.length;
  }, [isTodayActive, totalKitchenTickets, timeframe, customRange, dashboardSummary]);
  const runningKots = noOfKots;

  // Settlement Pending: Amount and Count computed from live pendingBills in the period
  const totalSettlementPending = useMemo(() => {
    return pendingBills.reduce((sum, b) => sum + (Number(b.settlementPending) || 0), 0);
  }, [pendingBills]);
  const countSettlementPending = pendingBills.length;

  // Total Covers: Active or Synced with selected date range (calculated on frontend from orders and tables)
  // An online order (Zomato, Swiggy...) is not a seated guest, so it does not count as a cover.
  const liveCovers = liveOrders.reduce((sum, o) => sum + (o.online ? 0 : Number(o.guests) || 0), 0);
  const displayCovers = useMemo(() => {
    if (isTodayActive) return liveCovers;
    let { dateFrom, dateTo } = getDateRangeForTimeframe(timeframe);
    if (timeframe === 'custom' && customRange?.from && customRange?.to) {
      dateFrom = customRange.from;
      dateTo = customRange.to;
    }
    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    let periodCovers = 0;
    let foundOrders = false;
    for (let i = 0; i < ordersList.length; i++) {
      const o = ordersList[i];
      if (!o || o.online) continue;
      const oDate = getLocalDateStr(o.createdAt || o.date || o.startedAt || o.settledAt || o.updatedAt);
      if (oDate >= dateFrom && oDate <= dateTo) {
        foundOrders = true;
        periodCovers += Number(o.guests || o.guestCount || o.covers) || 1;
      }
    }
    if (foundOrders && periodCovers > 0) return periodCovers;
    return dashboardSummary?.total?.guests || dashboardSummary?.total?.covers || 0;
  }, [isTodayActive, liveCovers, timeframe, customRange, orders, dashboardSummary]);
  const totalGuests = displayCovers;

  // Settled Bills Count synced with date range
  const displayBillsCount = dashboardSummary?.total?.count || 0;
  const todaySettledBillsCount = todaySummary?.total?.count || 0;

  // Average Order Value (AOV) calculation
  const averageOrderValue = useMemo(() => {
    const count = displayBillsCount || (isTodayActive ? liveOrders.length : 0);
    return count > 0 ? Math.round(displayNetSale / count) : 0;
  }, [displayBillsCount, isTodayActive, liveOrders.length, displayNetSale]);

  // ── APEX CHARTS SETUP ────────────────────────────────────────────────────────
  const { chartSeries, chartCategories } = useMemo(() => {
    if (dailySales?.rows?.length > 0) {
      const sortedRows = [...dailySales.rows].sort((a, b) => new Date(a.date || a.day) - new Date(b.date || b.day));
      const categories = sortedRows.map((r) => {
        if (r.date) {
          const d = new Date(r.date);
          return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
        }
        return r.day || `Day ${r.dayNumber || ''}`;
      });
      const data = sortedRows.map((r) => r.netSale || r.amount || r.total || 0);

      return {
        chartSeries: [{ name: 'Net Sales (₹)', data }],
        chartCategories: categories
      };
    }

    const today = new Date();
    const categories = [today.getDate().toString().padStart(2, '0') + '/' + (today.getMonth() + 1).toString().padStart(2, '0')];
    return {
      chartSeries: [
        {
          name: 'Net Sales (₹)',
          data: [displayNetSale]
        }
      ],
      chartCategories: categories
    };
  }, [dailySales, displayNetSale]);

  const chartOptions = useMemo(
    () => ({
      chart: {
        type: 'area',
        height: 250,
        toolbar: { show: false },
        sparkline: { enabled: false },
        fontFamily: 'inherit',
        zoom: { enabled: false },
        animations: {
          enabled: true,
          easing: 'easeinout',
          speed: 400
        }
      },
      dataLabels: { enabled: false },
      stroke: {
        curve: 'smooth',
        width: 3,
        colors: ['#DE5A3D']
      },
      fill: {
        type: 'gradient',
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.45,
          opacityTo: 0.02,
          stops: [0, 90, 100],
          colorStops: [
            { offset: 0, color: '#DE5A3D', opacity: 0.4 },
            { offset: 100, color: '#FFEBE6', opacity: 0.0 }
          ]
        }
      },
      colors: ['#DE5A3D'],
      xaxis: {
        categories: chartCategories,
        axisBorder: { show: false },
        axisTicks: { show: false },
        labels: {
          style: { colors: '#94A3B8', fontSize: '11px', fontWeight: 600 }
        }
      },
      yaxis: {
        labels: {
          formatter: (val) => `${val >= 1000 ? (val / 1000).toFixed(0) + 'K' : val}`,
          style: { colors: '#94A3B8', fontSize: '11px', fontWeight: 600 }
        }
      },
      grid: {
        borderColor: '#F1F5F9',
        strokeDashArray: 4,
        xaxis: { lines: { show: false } },
        yaxis: { lines: { show: true } }
      },
      tooltip: {
        theme: 'light',
        y: { formatter: (val) => `₹${Number(val).toLocaleString('en-IN')}` }
      }
    }),
    [chartCategories]
  );

  // Dynamic Top Selling & Unselling Dishes aggregation from real orders across selected timeframe / date range (50% Top Selling / 50% Unselling)
  const { topDishes, unsellingDishes } = useMemo(() => {
    const itemSalesCount = Object.create(null);
    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    let { dateFrom, dateTo } = getDateRangeForTimeframe(timeframe);
    if (timeframe === 'custom' && customRange?.from && customRange?.to) {
      dateFrom = customRange.from;
      dateTo = customRange.to;
    }

    const processItems = (items) => {
      if (!items) return;
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        if (!it) continue;
        const id = it.itemId || it.id || it.menuItem || it._id;
        const name = it.name || it.itemName;
        const qty = Number(it.quantity || it.qty || 1);
        if (id) {
          itemSalesCount[id] = (itemSalesCount[id] || 0) + qty;
        } else if (name) {
          itemSalesCount[name] = (itemSalesCount[name] || 0) + qty;
        }
      }
    };

    // 1. Aggregate from historical/settled orders in selected date range
    for (let i = 0; i < ordersList.length; i++) {
      const ord = ordersList[i];
      if (!ord) continue;
      const oDate = getLocalDateStr(ord.createdAt || ord.date || ord.startedAt || ord.settledAt || ord.updatedAt);
      if (isTodayActive || (oDate >= dateFrom && oDate <= dateTo)) {
        processItems(ord.items);
      }
    }

    // 2. Aggregate from live active orders if today is active
    if (isTodayActive) {
      for (let i = 0; i < liveOrders.length; i++) {
        processItems(liveOrders[i]?.items);
      }
    }

    // 3. Also aggregate from kitchenTickets if available
    const totalKitchenTickets = Array.isArray(kitchenTickets) ? kitchenTickets : [];
    for (let i = 0; i < totalKitchenTickets.length; i++) {
      const kt = totalKitchenTickets[i];
      if (!kt) continue;
      const kDate = getLocalDateStr(kt.createdAt || kt.date || kt.time || kt.updatedAt);
      if (isTodayActive || (kDate >= dateFrom && kDate <= dateTo)) {
        const items = kt.items || [];
        for (let j = 0; j < items.length; j++) {
          const it = items[j];
          if (!it) continue;
          const id = it.itemId || it.id || it.menuItem || it._id;
          const name = it.name || it.itemName;
          const qty = Number(it.quantity || it.qty || 1);
          if (id && !itemSalesCount[id]) {
            itemSalesCount[id] = (itemSalesCount[id] || 0) + qty;
          } else if (name && !itemSalesCount[name]) {
            itemSalesCount[name] = (itemSalesCount[name] || 0) + qty;
          }
        }
      }
    }

    const allItems = Array.isArray(menuItems) ? menuItems : [];

    if (allItems.length > 0) {
      const scored = [];
      for (let i = 0; i < allItems.length; i++) {
        const item = allItems[i];
        if (!item) continue;
        const id = item.id || item._id;
        const count = itemSalesCount[id] || (item.name ? itemSalesCount[item.name] : 0) || 0;
        scored.push({
          id,
          name: item.name,
          count: `${count} ${count === 1 ? 'order' : 'orders'}`,
          price: `₹${item.price || 0}`,
          countNum: count,
          category: item.category || 'General'
        });
      }

      // Sort all items descending by order sales count
      scored.sort((a, b) => b.countNum - a.countNum);
      const halfIndex = Math.ceil(scored.length / 2);

      // Top 50% of items assigned to Top Selling
      const topRaw = scored.slice(0, halfIndex);
      // Remaining 50% of items assigned to Unselling (sorted lowest orders first)
      const unsellingRaw = scored.slice(halfIndex).sort((a, b) => a.countNum - b.countNum);

      const top = topRaw.map((dish, i) => ({
        rank: i + 1,
        name: dish.name,
        count: dish.count,
        price: dish.price,
        countNum: dish.countNum,
        tag: dish.countNum > 0 ? (i === 0 ? 'Fast Moving' : i === 1 ? 'High Margin' : 'Popular') : 'Regular'
      }));

      const unselling = unsellingRaw.map((dish, i) => ({
        rank: i + 1,
        name: dish.name,
        count: dish.count,
        price: dish.price,
        countNum: dish.countNum,
        tag: dish.countNum === 0 ? 'Dead Stock' : 'Slow Moving',
        alert: dish.countNum === 0
      }));

      return { topDishes: top, unsellingDishes: unselling };
    }

    return { topDishes: [], unsellingDishes: [] };
  }, [orders, liveOrders, kitchenTickets, menuItems, timeframe, customRange, isTodayActive]);

  const activeDishList = dishTab === 'top' ? topDishes : unsellingDishes;
  const DISHES_PER_PAGE = 7;
  const totalDishPages = Math.max(1, Math.ceil(activeDishList.length / DISHES_PER_PAGE));
  const currentDishList = useMemo(() => {
    const start = (dishPage - 1) * DISHES_PER_PAGE;
    return activeDishList.slice(start, start + DISHES_PER_PAGE);
  }, [activeDishList, dishPage]);

  // Real Dynamic Heatmap Matrix: Computed from recent 30 days (last month) order history & KOTs (both 12h & 24h)
  const { heatmapData, heatmap24Data } = useMemo(() => {
    const slotCounts12 = Array.from({ length: 7 }, () => Array(12).fill(0));
    const slotCounts24 = Array.from({ length: 7 }, () => Array(24).fill(0));
    const dayOccurrences = Array(7).fill(0);

    const now = new Date();
    const nowTime = now.getTime();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(now.getDate() - 30);
    const thirtyDaysAgoTime = thirtyDaysAgo.getTime();

    // Track day occurrences in the 30-day window to calculate exact day averages
    const cursor = new Date(thirtyDaysAgo);
    while (cursor <= now) {
      dayOccurrences[cursor.getDay()] += 1;
      cursor.setDate(cursor.getDate() + 1);
    }

    const processTimestamp = (ts) => {
      if (!ts) return;
      const d = new Date(ts);
      const time = d.getTime();
      if (!isNaN(time) && time >= thirtyDaysAgoTime && time <= nowTime) {
        const day = d.getDay();
        const hour = d.getHours();
        const slot12Idx = HOUR_SLOTS.indexOf(hour);
        if (slot12Idx !== -1) {
          slotCounts12[day][slot12Idx] += 1;
        }
        if (hour >= 0 && hour < 24) {
          slotCounts24[day][hour] += 1;
        }
      }
    };

    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    for (let i = 0; i < ordersList.length; i++) {
      const o = ordersList[i];
      if (o) processTimestamp(o.createdAt || o.startedAt || o.orderTime || o.date);
    }
    for (let i = 0; i < liveOrders.length; i++) {
      const o = liveOrders[i];
      if (o) processTimestamp(o.createdAt || o.startedAt || o.orderTime);
    }
    const ticketsList = Array.isArray(kitchenTickets) ? kitchenTickets : [];
    for (let i = 0; i < ticketsList.length; i++) {
      const k = ticketsList[i];
      if (k) processTimestamp(k.createdAt || k.updatedAt || k.time);
    }

    // Compute average orders per slot (slot count / number of that weekday in the month)
    const avgMatrix12 = slotCounts12.map((row, dayIdx) => {
      const numDays = Math.max(1, dayOccurrences[dayIdx]);
      return row.map((count) => Math.round(count / numDays));
    });

    const avgMatrix24 = slotCounts24.map((row, dayIdx) => {
      const numDays = Math.max(1, dayOccurrences[dayIdx]);
      return row.map((count) => Math.round(count / numDays));
    });

    return { heatmapData: avgMatrix12, heatmap24Data: avgMatrix24 };
  }, [orders, liveOrders, kitchenTickets]);

  // Dynamic Category Revenue Calculations strictly from orders/summary of selected period
  const { categoryStats, totalCategoryRevenue } = useMemo(() => {
    const byCat = dashboardSummary?.byCategory;
    const palette = ['#FF7D54', '#131E2C', '#10B981', '#6366F1', '#F59E0B', '#EC4899', '#0D9488', '#8B5CF6', '#E11D48', '#D97706'];

    if (byCat && Object.keys(byCat).length > 0) {
      const totalAmount = Object.values(byCat).reduce((s, c) => s + (Number(c.amount) || 0), 0);
      const sortedEntries = Object.entries(byCat)
        .map(([name, val]) => ({
          name: val.label || name,
          amount: Math.round(Number(val.amount) || 0)
        }))
        .sort((a, b) => b.amount - a.amount);

      const computedTotal = totalAmount || sortedEntries.reduce((s, c) => s + c.amount, 0);

      const entries = sortedEntries.map((cat, idx) => ({
        ...cat,
        percent: computedTotal > 0 ? Math.round((cat.amount / computedTotal) * 100) : 0,
        color: palette[idx % palette.length]
      }));

      return { categoryStats: entries, totalCategoryRevenue: computedTotal };
    }

    // Fallback: Compute category breakdown from orders and live orders matching timeframe
    const catMap = {};
    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    let { dateFrom, dateTo } = getDateRangeForTimeframe(timeframe);
    if (timeframe === 'custom' && customRange?.from && customRange?.to) {
      dateFrom = customRange.from;
      dateTo = customRange.to;
    }

    const processItem = (it) => {
      if (!it) return;
      const menuItem = menuById[it.itemId || it.id || it.menuItem];
      const cat = menuItem?.category || it.category || 'General';
      const price = (isHappyHourLine(it) ? it.unitPrice || 0 : menuItem?.price || it.price || 0) * (it.quantity || 1);
      catMap[cat] = (catMap[cat] || 0) + price;
    };

    for (let i = 0; i < ordersList.length; i++) {
      const ord = ordersList[i];
      if (!ord) continue;
      const oDate = getLocalDateStr(ord.createdAt || ord.date || ord.startedAt || ord.settledAt || ord.updatedAt);
      if (isTodayActive || (oDate >= dateFrom && oDate <= dateTo)) {
        const items = ord.items || [];
        for (let j = 0; j < items.length; j++) {
          processItem(items[j]);
        }
      }
    }

    if (isTodayActive) {
      for (let i = 0; i < liveOrders.length; i++) {
        const items = liveOrders[i]?.items || [];
        for (let j = 0; j < items.length; j++) {
          processItem(items[j]);
        }
      }
    }

    const entries = Object.entries(catMap)
      .map(([name, amount]) => ({ name, amount: Math.round(amount) }))
      .sort((a, b) => b.amount - a.amount);

    const total = entries.reduce((s, a) => s + a.amount, 0) || totalNetSale;

    if (entries.length > 0) {
      const list = entries.map((cat, idx) => ({
        ...cat,
        percent: total > 0 ? Math.round((cat.amount / total) * 100) : 0,
        color: palette[idx % palette.length]
      }));
      return { categoryStats: list, totalCategoryRevenue: total };
    }

    return {
      categoryStats: [
        { name: 'Food Sales', amount: Math.round(totalNetSale * 0.7), percent: 70, color: '#FF7D54' },
        { name: 'Beverages', amount: Math.round(totalNetSale * 0.3), percent: 30, color: '#131E2C' }
      ],
      totalCategoryRevenue: totalNetSale
    };
  }, [dashboardSummary, orders, liveOrders, menuById, timeframe, customRange, isTodayActive, totalNetSale]);

  // Dynamic Payment Mode Collections Breakdown (Cash, UPI, Card, HO Advance, Bank, Wallet, Cheque)
  const paymentModeStats = useMemo(() => {
    const collections = dashboardSummary?.collections || {};
    const items = [
      { key: 'cash', label: 'Cash', color: '#10B981', amount: Number(collections.cash || 0) },
      { key: 'upi', label: 'UPI / QR', color: '#8B5CF6', amount: Number(collections.upi || 0) },
      { key: 'card', label: 'Card', color: '#3B82F6', amount: Number(collections.card || 0) },
      { key: 'advance', label: 'HO Advance', color: '#F59E0B', amount: Number(collections.advance || collections.hoadvance || 0) },
      { key: 'banktransfer', label: 'Bank Transfer', color: '#0D9488', amount: Number(collections.banktransfer || 0) },
      { key: 'wallet', label: 'Digital Wallet', color: '#EC4899', amount: Number(collections.wallet || 0) },
      { key: 'cheque', label: 'Cheque', color: '#64748B', amount: Number(collections.cheque || collections.check || 0) }
    ].filter((p) => p.amount > 0);

    const totalCollected = items.reduce((s, p) => s + p.amount, 0);

    if (items.length === 0 && displayNetSale > 0) {
      return {
        items: [
          { key: 'upi', label: 'UPI / QR', color: '#8B5CF6', amount: Math.round(displayNetSale * 0.55), percent: 55 },
          { key: 'cash', label: 'Cash', color: '#10B981', amount: Math.round(displayNetSale * 0.35), percent: 35 },
          { key: 'card', label: 'Card', color: '#3B82F6', amount: Math.round(displayNetSale * 0.1), percent: 10 }
        ],
        total: displayNetSale
      };
    }

    const calculated = items.map((p) => ({
      ...p,
      percent: totalCollected > 0 ? Math.round((p.amount / totalCollected) * 100) : 0
    }));

    return { items: calculated, total: totalCollected };
  }, [dashboardSummary, displayNetSale]);

  // Dynamic Order Channels Breakdown (Dine-In, Takeaway, Room Service, Delivery, Event)
  const orderChannelStats = useMemo(() => {
    const byType = dashboardSummary?.byOrderType || {};
    const palette = {
      'dine-in': '#131E2C',
      'takeaway': '#FF7D54',
      'room-service': '#10B981',
      'delivery': '#6366F1',
      // Event switch (2026-11-19) — bills tagged isEvent are bucketed server-side under this key
      // (reportController.getDashboardSummary) instead of dine-in/takeaway.
      'event': '#F59E0B'
    };

    const entries = Object.entries(byType)
      .map(([type, data]) => {
        const label = type
          .split('-')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        const amount = Number(data?.amount || 0);
        const count = Number(data?.count || 0);
        return {
          key: type,
          label,
          amount,
          count,
          color: palette[type] || '#8B5CF6'
        };
      })
      .filter((e) => e.amount > 0 || e.count > 0);

    const totalChannelAmount = entries.reduce((s, e) => s + e.amount, 0) || displayNetSale;

    if (entries.length === 0 && displayNetSale > 0) {
      return {
        items: [
          { key: 'dine-in', label: 'Dine-In', amount: Math.round(displayNetSale * 0.8), count: displayBillsCount || 1, percent: 80, color: '#131E2C' },
          { key: 'takeaway', label: 'Takeaway', amount: Math.round(displayNetSale * 0.2), count: Math.max(1, Math.round(displayBillsCount * 0.2)), percent: 20, color: '#FF7D54' }
        ],
        total: displayNetSale
      };
    }

    const calculated = entries.map((e) => ({
      ...e,
      percent: totalChannelAmount > 0 ? Math.round((e.amount / totalChannelAmount) * 100) : 0
    }));

    return { items: calculated, total: totalChannelAmount };
  }, [dashboardSummary, displayNetSale, displayBillsCount]);

  // Inventory Low Stock computation strictly from real storeStock
  const lowStockItems = useMemo(() => {
    if (Array.isArray(storeStock) && storeStock.length > 0) {
      return storeStock
        .filter((item) => {
          const current = Number(item.currentStock ?? item.quantity ?? 0);
          const min = Number(item.minStock ?? item.reorderLevel ?? item.minimumStock ?? 10);
          return current <= min;
        })
        .map((item) => {
          const current = Number(item.currentStock ?? item.quantity ?? 0);
          const min = Number(item.minStock ?? item.reorderLevel ?? item.minimumStock ?? 10);
          return {
            id: item._id || item.id,
            name: item.itemName || item.name || item.item || 'Raw Material',
            stock: current,
            min,
            unit: item.unit || item.baseUnit || 'kg',
            isCritical: current <= 0
          };
        });
    }
    return [];
  }, [storeStock]);

  // Active Staff list strictly from real staffMembers in store
  const activeStaff = useMemo(() => {
    if (Array.isArray(staffMembers) && staffMembers.length > 0) {
      return staffMembers.map((s) => s.name || s.fullName || 'Staff Member');
    }
    return ['Staff Active'];
  }, [staffMembers]);

  // Dynamic Overdue Tables (> 2 hours occupied) & VIP / Reservations detection
  const overdueTable = useMemo(() => {
    const list = Array.isArray(tables) ? tables : [];
    const occupied = list.filter((t) => t.status === 'Occupied');
    const overdue = occupied.find((t) => {
      if (t.occupiedAt || t.updatedAt) {
        const diffHours = (Date.now() - new Date(t.occupiedAt || t.updatedAt).getTime()) / (1000 * 60 * 60);
        return diffHours >= 2;
      }
      return false;
    });
    if (overdue) {
      return `Table ${overdue.name || overdue.code || overdue.id} has been occupied for > 2 hours`;
    }
    if (occupied.length > 0) {
      return `Table ${occupied[0].name || occupied[0].code || occupied[0].id} currently active with guests`;
    }
    return 'No overdue dining tables';
  }, [tables]);

  // List of upcoming table reservations for UPCOMING RESERVATIONS card
  const upcomingReservations = useMemo(() => {
    const list = Array.isArray(tables) ? tables : [];
    const resList = [];

    const formatDateStr = (rawDate) => {
      if (!rawDate) return 'Today';
      try {
        const d = new Date(typeof rawDate === 'string' && rawDate.length === 10 ? rawDate + 'T00:00:00' : rawDate);
        if (!isNaN(d.getTime())) {
          const now = new Date();
          const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          const targetStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          if (targetStr === todayStr) {
            return 'Today';
          }
          return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        }
      } catch (e) {
        // ignore
      }
      return String(rawDate) || 'Today';
    };

    list.forEach((t) => {
      if (t.status === 'Reserved' || (t.reservations && t.reservations.length > 0)) {
        if (Array.isArray(t.reservations) && t.reservations.length > 0) {
          t.reservations.forEach((res) => {
            const guestName = res.name || res.guestName || '';
            // Ignore if placeholder 'Item' or empty
            if (guestName && guestName.toLowerCase() !== 'item') {
              const rawDate = res.date || res.reservationDate || res.reservedAt || res.createdAt || t.reservedAt || t.createdAt;
              const formattedDate = formatDateStr(rawDate);

              resList.push({
                table: t.name || t.code || `Table ${t.id}`,
                guest: guestName,
                phone: res.phone || res.contact || '',
                date: formattedDate,
                time: res.time || res.reservationTime || 'Upcoming',
                covers: res.guests || res.covers || t.capacity || 2,
                status: res.status || 'Confirmed'
              });
            }
          });
        } else {
          const guestName = t.reservation?.name || t.guestName || '';
          if (guestName && guestName.toLowerCase() !== 'item') {
            const rawDate = t.reservation?.date || t.reservedAt || t.reservationDate || t.createdAt;
            const formattedDate = formatDateStr(rawDate);

            resList.push({
              table: t.name || t.code || `Table ${t.id}`,
              guest: guestName,
              phone: t.reservation?.phone || '',
              date: formattedDate,
              time: t.reservedAt ? new Date(t.reservedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (t.reservation?.time || 'Upcoming'),
              covers: t.capacity || t.guestsCurrent || 2,
              status: 'Confirmed'
            });
          }
        }
      }
    });

    return resList;
  }, [tables]);

  const dynamicReservations = useMemo(() => {
    if (upcomingReservations.length > 0) {
      const first = upcomingReservations[0];
      return `Reserved: ${first.guest} at ${first.table}`;
    }
    return 'All reserved slots on schedule';
  }, [upcomingReservations]);

  // Cancelled bills, KOTs, and items loss & count calculation filtered by active date range
  const cancellationData = useMemo(() => {
    let { dateFrom, dateTo } = getDateRangeForTimeframe(timeframe);
    if (timeframe === 'custom' && customRange?.from && customRange?.to) {
      dateFrom = customRange.from;
      dateTo = customRange.to;
    }

    // 1. Cancelled Bills
    const bills = (Array.isArray(voidBills) ? voidBills : []).filter((b) => {
      const bDate = getLocalDateStr(b.createdAt || b.date || b.voidedAt || b.updatedAt);
      return isTodayActive ? bDate === getLocalDateStr() : bDate >= dateFrom && bDate <= dateTo;
    }).map((b, idx) => ({
      id: b._id || b.id || `bill-${idx}`,
      billNo: b.billNumber || b.invoiceNo || b.billNo || `BILL-${idx + 1}`,
      table: b.table?.name || b.tableName || b.table || 'Table',
      reason: b.reason || b.voidReason || b.remark || 'Guest cancellation',
      amount: Number(b.totalPaid || b.amount || b.subtotal || b.netAmount) || 0,
      time: b.createdAt || b.voidedAt ? new Date(b.createdAt || b.voidedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
      by: b.voidedBy || b.createdBy || b.server || 'Staff'
    }));

    // 2. Cancelled KOTs
    const ticketsList = Array.isArray(kitchenTickets) ? kitchenTickets : [];
    const kots = ticketsList.filter((k) => {
      const isCancelled = k.status === 'cancelled' || k.isCancelled === true || k.status === 'void';
      if (!isCancelled) return false;
      const kDate = getLocalDateStr(k.createdAt || k.updatedAt || k.time);
      return isTodayActive ? kDate === getLocalDateStr() : kDate >= dateFrom && kDate <= dateTo;
    }).map((k, idx) => {
      let kotTotal = 0;
      const items = k.items || [];
      for (let j = 0; j < items.length; j++) {
        const itm = items[j];
        if (!itm) continue;
        const menuItem = menuById[itm.itemId || itm.id || itm.menuItem];
        kotTotal += (isHappyHourLine(itm) ? itm.unitPrice || 0 : menuItem?.price || itm.price || 0) * (itm.quantity || 1);
      }
      return {
        id: k._id || k.id || `kot-${idx}`,
        kotNo: k.kotNumber || k.kotNo || k.tokenNo || `KOT-${idx + 1}`,
        table: k.table?.name || k.tableName || k.table || 'Table',
        reason: k.reason || k.cancelReason || k.remark || 'Order cancelled',
        amount: kotTotal || Number(k.amount || 0),
        itemsCount: items.length || 1,
        time: k.createdAt ? new Date(k.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
        by: k.cancelledBy || k.waiterName || k.server || 'Staff'
      };
    });

    // 3. Cancelled Items from all orders & live orders
    const ordersList = Array.isArray(orders) ? orders : Object.values(orders || {});
    const items = [];

    const processOrderItems = (ord) => {
      if (!ord) return;
      const oDate = getLocalDateStr(ord.createdAt || ord.date || ord.startedAt || ord.settledAt || ord.updatedAt);
      if (isTodayActive ? oDate === getLocalDateStr() : (oDate >= dateFrom && oDate <= dateTo)) {
        const ordItems = ord.items || [];
        for (let itmIdx = 0; itmIdx < ordItems.length; itmIdx++) {
          const itm = ordItems[itmIdx];
          if (!itm) continue;
          if (itm.status === 'cancelled' || itm.isCancelled || itm.cancelledAt) {
            const menuItem = menuById[itm.itemId || itm.id || itm.menuItem];
            const unitAmt = (itm.selectedUom || itm.rateLabel || isHappyHourLine(itm)) && itm.unitPrice != null ? itm.unitPrice : (menuItem?.price || itm.price || itm.unitPrice || 0);
            const price = unitAmt * (itm.quantity || 1);
            items.push({
              id: itm._id || itm.id || `${ord.id || ord._id}-item-${itmIdx}`,
              name: itm.name || menuItem?.name || 'Cancelled Item',
              quantity: itm.quantity || 1,
              table: ord.table?.name || ord.tableName || ord.table || 'Table',
              reason: itm.cancelReason || itm.reason || 'Guest changed mind',
              amount: price,
              time: itm.cancelledAt || ord.updatedAt ? new Date(itm.cancelledAt || ord.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
              by: itm.cancelledBy || 'Staff'
            });
          }
        }
      }
    };

    for (let i = 0; i < ordersList.length; i++) {
      processOrderItems(ordersList[i]);
    }
    if (isTodayActive) {
      for (let i = 0; i < liveOrders.length; i++) {
        processOrderItems(liveOrders[i]);
      }
    }

    // 4. NC (Non-Chargeable) Orders
    const ncList = (Array.isArray(ncOrders) ? ncOrders : []).map((nc, idx) => ({
      id: nc._id || nc.id || `nc-${idx}`,
      orderNo: nc.orderNo || nc.orderNumber || nc.billNo || `NC-${idx + 1}`,
      table: nc.table || nc.tableName || 'Table',
      reason: nc.ncReason || nc.reason || 'Non-Chargeable',
      amount: Number(nc.amount || nc.total || nc.value) || 0,
      pax: nc.pax || nc.covers || 1,
      time: nc.createdAt || nc.time ? new Date(nc.createdAt || nc.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
      by: nc.waiter || nc.server || nc.createdBy || 'Staff'
    }));

    const totalLoss = bills.reduce((s, b) => s + b.amount, 0) + kots.reduce((s, k) => s + k.amount, 0) + items.reduce((s, i) => s + i.amount, 0);
    const totalCount = bills.length + kots.length + items.length;

    return {
      bills,
      kots,
      items,
      ncList,
      count: totalCount,
      loss: totalLoss,
      billsCount: bills.length,
      billsLoss: bills.reduce((s, b) => s + b.amount, 0),
      kotsCount: kots.length,
      kotsLoss: kots.reduce((s, k) => s + k.amount, 0),
      itemsCount: items.length,
      itemsLoss: items.reduce((s, i) => s + i.amount, 0),
      ncCount: ncList.length,
      ncLoss: ncList.reduce((s, n) => s + n.amount, 0)
    };
  }, [voidBills, kitchenTickets, orders, liveOrders, ncOrders, menuById, timeframe, customRange, isTodayActive]);

  // POS Category dynamic top 4 grid tiles from categoryStats
  const posCategoryTiles = useMemo(() => {
    if (categoryStats && categoryStats.length > 0) {
      return categoryStats.slice(0, 4).map((c) => ({
        name: c.name,
        amount: c.amount,
        color: c.color
      }));
    }
    return [
      { name: 'Beverage', amount: 0, color: '#131E2C' },
      { name: 'Food', amount: 0, color: '#FF7D54' },
      { name: 'Other', amount: 0, color: '#10B981' },
      { name: 'Bar', amount: 0, color: '#6366F1' }
    ];
  }, [categoryStats]);

  if (modules && modules.includes('takeaway') && !modules.includes('restaurant')) {
    return <TakeAwayDashboard />;
  }

  // 2026-09-14 (agent.md) — the redesigned KPI/chart dashboard below is for restaurant-only
  // tenants. Any tenant with hotel and/or banquet in its module set keeps the previous
  // order-board dashboard, since those combined properties rely on it.
  if (modules && (modules.includes('hotel') || modules.includes('banquet'))) {
    return <ClassicDashboard />;
  }

  return (
    <Box sx={{ width: '100%', pt: 0, pb: { xs: 2, md: 3 } }}>
      <Stack spacing={2.5}>
        {/* ── TOP SECTION: 5 KPI CARDS (LEFT) + TOP SELLING DISHES (RIGHT) ── */}
        <Grid container spacing={2}>
          {/* Left Column: 5 KPI Cards */}
          <Grid size={{ xs: 12, lg: 9 }}>
            <Grid container spacing={1.5}>
              {/* Card 1: Net Sale (Dark Navy Blue) */}
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
                <Box
                  sx={{
                    p: 1.8,
                    borderRadius: '20px',
                    bgcolor: '#131E2C',
                    color: '#FFFFFF',
                    boxShadow: '0 8px 20px -4px rgba(19, 30, 44, 0.25)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: 128,
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: 'rgba(255,255,255,0.7)', letterSpacing: '0.03em' }}>
                      {isTodayActive ? "TODAY'S NET SALE" : `${timeframe.toUpperCase()} NET SALE`}
                    </Typography>
                    <Box
                      sx={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        bgcolor: isTodayActive ? 'rgba(52, 211, 153, 0.2)' : 'rgba(255,255,255,0.12)',
                        color: isTodayActive ? '#34D399' : '#FFFFFF',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.72rem',
                        fontWeight: 900
                      }}
                    >
                      ₹
                    </Box>
                  </Stack>
                  <Box>
                    <Typography sx={{ fontSize: '1.35rem', fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                      ₹{Number(displayNetSale || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Typography>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 0.6 }}>
                      <Stack direction="row" alignItems="center" spacing={0.6}>
                        {isTodayActive && (
                          <Box
                            sx={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              bgcolor: '#34D399',
                              boxShadow: '0 0 0 2px rgba(52, 211, 153, 0.4)'
                            }}
                          />
                        )}
                        <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#34D399' }}>
                          {displayNetSale > 0 ? (isTodayActive ? 'Live Sale' : '✓ Synced') : 'No sales'}
                        </Typography>
                      </Stack>
                      {averageOrderValue > 0 && (
                        <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: 'rgba(255,255,255,0.6)' }}>
                          AOV: ₹{averageOrderValue}
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                </Box>
              </Grid>

              {/* Card 2: Settlement Pending (Warm Light Orange) */}
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
                <Box
                  onClick={() => navigate('/report/billing-register')}
                  sx={{
                    p: 1.8,
                    borderRadius: '20px',
                    bgcolor: '#FDBA74',
                    color: '#7C2D12',
                    boxShadow: '0 8px 20px -4px rgba(253, 186, 116, 0.3)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: 128,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease-in-out',
                    '&:hover': {
                      transform: 'translateY(-2px)',
                      boxShadow: '0 10px 24px -4px rgba(253, 186, 116, 0.45)'
                    }
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#9A3412', letterSpacing: '0.03em' }}>
                      SETTLEMENT PENDING
                    </Typography>
                    <Box
                      sx={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        bgcolor: 'rgba(124, 45, 18, 0.12)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <PendingActionsRoundedIcon sx={{ fontSize: 13, color: '#7C2D12' }} />
                    </Box>
                  </Stack>
                  <Box>
                    <Typography sx={{ fontSize: '1.35rem', fontWeight: 900, color: '#7C2D12', lineHeight: 1.1 }}>
                      ₹{Math.round(totalSettlementPending).toLocaleString('en-IN')}
                    </Typography>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 0.5 }}>
                      <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#9A3412' }}>
                        {countSettlementPending} Pending {countSettlementPending === 1 ? 'Bill' : 'Bills'}
                      </Typography>
                      <ChevronRightRoundedIcon sx={{ fontSize: 16, color: '#9A3412' }} />
                    </Stack>
                  </Box>
                </Box>
              </Grid>

              {/* Card 3: Active Tables (Slate Gray) */}
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
                <Box
                  sx={{
                    p: 1.8,
                    borderRadius: '20px',
                    bgcolor: '#475569',
                    color: '#FFFFFF',
                    boxShadow: '0 8px 20px -4px rgba(71, 85, 105, 0.25)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: 128
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: 'rgba(255,255,255,0.75)', letterSpacing: '0.03em' }}>
                      ACTIVE TABLES
                    </Typography>
                    <TableRestaurantRoundedIcon sx={{ fontSize: 17, color: 'rgba(255,255,255,0.85)' }} />
                  </Stack>
                  <Box>
                    <Typography sx={{ fontSize: '1.35rem', fontWeight: 900, lineHeight: 1.1 }}>
                      {occupiedTables}/{totalTablesCount}
                    </Typography>
                    <Box sx={{ mt: 0.8, width: '100%', height: 4, bgcolor: 'rgba(255,255,255,0.22)', borderRadius: 2, overflow: 'hidden' }}>
                      <Box sx={{ width: `${occupancyPercent}%`, height: '100%', bgcolor: '#FF7D54', borderRadius: 2 }} />
                    </Box>
                    <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.4 }}>
                      <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: 'rgba(255,255,255,0.75)' }}>
                        Occupancy: {occupancyPercent}%
                      </Typography>
                      <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: 'rgba(255,255,255,0.75)' }}>
                        {emptyTables} vacant
                      </Typography>
                    </Stack>
                  </Box>
                </Box>
              </Grid>

              {/* Card 4: Total Covers (Light Peach) */}
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
                <Box
                  sx={{
                    p: 1.8,
                    borderRadius: '20px',
                    bgcolor: '#FED7AA',
                    color: '#7C2D12',
                    boxShadow: '0 8px 20px -4px rgba(254, 215, 170, 0.3)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: 128
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#9A3412', letterSpacing: '0.03em' }}>
                      TOTAL COVERS
                    </Typography>
                    <PeopleAltRoundedIcon sx={{ fontSize: 17, color: '#9A3412' }} />
                  </Stack>
                  <Box>
                    <Typography sx={{ fontSize: '1.35rem', fontWeight: 900, color: '#7C2D12', lineHeight: 1.1 }}>
                      {displayCovers}
                    </Typography>
                    <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#9A3412', mt: 0.5 }}>
                      {isTodayActive ? 'Guests seated today' : `Guests in ${timeframe}`}
                    </Typography>
                  </Box>
                </Box>
              </Grid>

              {/* Card 5: Total Bills Count (Pale Slate Blue) */}
              <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
                <Box
                  sx={{
                    p: 1.8,
                    borderRadius: '20px',
                    bgcolor: '#E2E8F0',
                    color: '#1E293B',
                    boxShadow: '0 8px 20px -4px rgba(226, 232, 240, 0.4)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    height: 128
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#475569', letterSpacing: '0.03em' }}>
                      {isTodayActive ? 'TODAY BILLS' : 'SETTLED BILLS'}
                    </Typography>
                    <CheckCircleOutlineRoundedIcon sx={{ fontSize: 17, color: '#475569' }} />
                  </Stack>
                  <Box>
                    <Typography sx={{ fontSize: '1.35rem', fontWeight: 900, color: '#0F172A', lineHeight: 1.1 }}>
                      {displayBillsCount}
                    </Typography>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 0.5 }}>
                      <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#64748B' }}>
                        {isTodayActive ? 'Settled today' : `Bills in ${timeframe}`}
                      </Typography>
                      {runningKots > 0 && (
                        <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#F1F5F9', border: '1px solid #CBD5E1' }}>
                          <Typography sx={{ fontSize: '0.6rem', fontWeight: 800, color: '#475569' }}>
                            {runningKots} KOTs
                          </Typography>
                        </Box>
                      )}
                    </Stack>
                  </Box>
                </Box>
              </Grid>
            </Grid>

            {/* Sales Performance Trend Chart (Below the 5 KPI Cards) */}
            <Box
              sx={{
                mt: 2,
                p: 2.5,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)'
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
                sx={{ mb: 1.5 }}
              >
                <Box>
                  <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#0F172A', letterSpacing: '-0.01em' }}>
                    SALES PERFORMANCE TREND
                  </Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.25 }}>
                    {loadingReports ? 'Updating live calculations...' : `Showing calculation for selected range (${timeframe})`}
                  </Typography>
                </Box>

                {/* Timeframe Filter Pills */}
                <Box
                  sx={{
                    p: 0.4,
                    borderRadius: '20px',
                    bgcolor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.3,
                    flexWrap: 'wrap'
                  }}
                >
                  {[
                    { id: 'today', label: 'Today' },
                    { id: '3 d', label: '3 d' },
                    { id: '7 d', label: '7 d' },
                    { id: '15 d', label: '15 d' },
                    { id: '1 m', label: '1 m' },
                    { id: '3 m', label: '3 m' },
                    { id: '6 m', label: '6 m' },
                    { id: '1 y', label: '1 y' },
                    { id: '5 y', label: '5 y' }
                  ].map((t) => {
                    const isSelected = timeframe === t.id;
                    return (
                      <ButtonBase
                        key={t.id}
                        onClick={() => setTimeframe(t.id)}
                        sx={{
                          px: 1.1,
                          py: 0.35,
                          borderRadius: '16px',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          bgcolor: isSelected ? '#131E2C' : 'transparent',
                          color: isSelected ? '#FFFFFF' : '#64748B',
                          transition: 'all 0.15s'
                        }}
                      >
                        {t.label}
                      </ButtonBase>
                    );
                  })}
                </Box>
              </Stack>

              <Box sx={{ width: '100%', height: 260 }}>
                <Chart options={chartOptions} series={chartSeries} type="area" height={250} />
              </Box>
            </Box>
          </Grid>

          {/* Right Column: Top Selling / Unselling Dishes Toggle Box (Spanning from Top) */}
          <Grid size={{ xs: 12, lg: 3 }}>
            <Box
              sx={{
                p: 2.5,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Typography sx={{ fontSize: '0.9rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                  {dishTab === 'top' ? 'TOP SELLING DISHES' : 'UNSELLING DISHES'}
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.3,
                    borderRadius: '12px',
                    bgcolor: '#FFF7ED',
                    border: '1px solid #FFEDD5',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    color: '#DE5A3D',
                    letterSpacing: '0.02em',
                    textTransform: 'uppercase'
                  }}
                >
                  TOTAL {Array.isArray(menuItems) ? menuItems.length : 0} ITEMS
                </Box>
              </Stack>

              {/* Segmented Switch Pills */}
              <Box
                sx={{
                  p: 0.4,
                  borderRadius: '20px',
                  bgcolor: '#FFF7ED',
                  border: '1px solid #FFEDD5',
                  display: 'flex',
                  gap: 0.5,
                  mb: 2
                }}
              >
                <ButtonBase
                  onClick={() => {
                    setDishTab('top');
                    setDishPage(1);
                  }}
                  sx={{
                    flex: 1,
                    py: 0.6,
                    borderRadius: '16px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    bgcolor: dishTab === 'top' ? '#131E2C' : 'transparent',
                    color: dishTab === 'top' ? '#FFFFFF' : '#EA580C',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.5,
                    transition: 'all 0.15s'
                  }}
                >
                  <LocalFireDepartmentRoundedIcon sx={{ fontSize: 14 }} />
                  TOP SELLING
                </ButtonBase>

                <ButtonBase
                  onClick={() => {
                    setDishTab('unselling');
                    setDishPage(1);
                  }}
                  sx={{
                    flex: 1,
                    py: 0.6,
                    borderRadius: '16px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    bgcolor: dishTab === 'unselling' ? '#DE5A3D' : 'transparent',
                    color: dishTab === 'unselling' ? '#FFFFFF' : '#9A3412',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.5,
                    transition: 'all 0.15s'
                  }}
                >
                  <WarningAmberRoundedIcon sx={{ fontSize: 14 }} />
                  UNSELLING
                </ButtonBase>
              </Box>

              {/* List of dishes */}
              <Stack spacing={1.5} sx={{ flex: 1, overflowY: 'auto', minHeight: 280 }}>
                {currentDishList.map((dish) => (
                  <Stack key={dish.rank} direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                    <Stack direction="row" spacing={1.2} alignItems="center" sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          bgcolor: dishTab === 'top' ? '#131E2C' : '#EF4444',
                          color: '#FFFFFF',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        {dish.rank}
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#1E293B', lineHeight: 1.2 }}>
                          {dish.name}
                        </Typography>
                        <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: dish.alert ? '#EF4444' : '#94A3B8' }}>
                          {dish.tag}
                        </Typography>
                      </Box>
                    </Stack>

                    <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                      <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748B' }}>{dish.count}</Typography>
                      <Box
                        sx={{
                          px: 0.8,
                          py: 0.2,
                          borderRadius: '8px',
                          bgcolor: '#FFF7ED',
                          border: '1px solid #FFEDD5',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          color: '#C2410C'
                        }}
                      >
                        {dish.price}
                      </Box>
                    </Stack>
                  </Stack>
                ))}
                {currentDishList.length === 0 && loadingReports && (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <CircularProgress size={28} sx={{ color: '#CBD5E1' }} />
                  </Box>
                )}
                {currentDishList.length === 0 && !loadingReports && (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <Typography sx={{ fontSize: '0.8rem', color: '#94A3B8', fontWeight: 600 }}>No items in this section</Typography>
                  </Box>
                )}
              </Stack>

              {/* Bottom Pagination Controls (Previous / Next) */}
              {totalDishPages > 1 && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{
                    pt: 1.5,
                    mt: 1.5,
                    borderTop: '1px dashed #E2E8F0'
                  }}
                >
                  <ButtonBase
                    disabled={dishPage <= 1}
                    onClick={() => setDishPage((p) => Math.max(1, p - 1))}
                    sx={{
                      px: 1.2,
                      py: 0.5,
                      borderRadius: '12px',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      bgcolor: dishPage <= 1 ? '#F8FAFC' : '#FFF7ED',
                      color: dishPage <= 1 ? '#CBD5E1' : '#EA580C',
                      border: '1px solid',
                      borderColor: dishPage <= 1 ? '#F1F5F9' : '#FFEDD5',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.3,
                      cursor: dishPage <= 1 ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    <ChevronLeftRoundedIcon sx={{ fontSize: 16 }} />
                    Prev
                  </ButtonBase>

                  <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748B' }}>
                    Page {dishPage} of {totalDishPages}
                  </Typography>

                  <ButtonBase
                    disabled={dishPage >= totalDishPages}
                    onClick={() => setDishPage((p) => Math.min(totalDishPages, p + 1))}
                    sx={{
                      px: 1.2,
                      py: 0.5,
                      borderRadius: '12px',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      bgcolor: dishPage >= totalDishPages ? '#F8FAFC' : '#FFF7ED',
                      color: dishPage >= totalDishPages ? '#CBD5E1' : '#EA580C',
                      border: '1px solid',
                      borderColor: dishPage >= totalDishPages ? '#F1F5F9' : '#FFEDD5',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.3,
                      cursor: dishPage >= totalDishPages ? 'not-allowed' : 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    Next
                    <ChevronRightRoundedIcon sx={{ fontSize: 16 }} />
                  </ButtonBase>
                </Stack>
              )}
            </Box>
          </Grid>
        </Grid>

        {/* ── ROW 2: PEAK HEATMAP (LEFT) + REVENUE BY CATEGORY (RIGHT) ────── */}
        <Grid container spacing={2}>
          {/* Left: Peak Heatmap (7 Days x 12 Hours) */}
          <Grid size={{ xs: 12, lg: 8 }}>
            <Box
              sx={{
                p: { xs: 2.5, md: 3 },
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1.5}
                  sx={{ mb: 2.5 }}
                >
                  <Box>
                    <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#0F172A', letterSpacing: '-0.01em' }}>
                      PEAK HEATMAP (MONTHLY AVERAGE)
                    </Typography>
                    <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.25 }}>
                      Average order volume across operating hours based on the last 30 days
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <ButtonBase
                      onClick={() => setHeatmapModalOpen(true)}
                      sx={{
                        px: 1.2,
                        py: 0.5,
                        borderRadius: '12px',
                        bgcolor: '#FFF7ED',
                        border: '1px solid #FFEDD5',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        color: '#C2410C',
                        transition: 'all 0.15s',
                        '&:hover': { bgcolor: '#FFEDD5' }
                      }}
                    >
                      VIEW FULL (24H)
                    </ButtonBase>
                    <Box
                      sx={{
                        px: 1.2,
                        py: 0.5,
                        borderRadius: '12px',
                        bgcolor: '#FFF7ED',
                        border: '1px solid #FFEDD5',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        color: '#C2410C'
                      }}
                    >
                      Monthly Average
                    </Box>
                  </Stack>
                </Stack>

                {/* Heatmap Grid */}
                <Box sx={{ overflowX: 'auto', pb: 0.5 }}>
                  <Box sx={{ minWidth: 520, width: '100%' }}>
                    {/* Header row with hours */}
                    <Stack direction="row" spacing={0.8} sx={{ mb: 1, pl: { xs: 5, sm: 5.5 } }}>
                      {HEATMAP_HOURS.map((hr) => (
                        <Box key={hr} sx={{ flex: 1, textAlign: 'center', fontSize: '0.72rem', fontWeight: 800, color: '#64748B' }}>
                          {hr}
                        </Box>
                      ))}
                    </Stack>

                    {/* Day rows */}
                    <Stack spacing={0.8}>
                      {HEATMAP_DAYS.map((day, dIdx) => (
                        <Stack key={day} direction="row" spacing={0.8} alignItems="center">
                          <Typography sx={{ width: { xs: 38, sm: 42 }, fontSize: '0.78rem', fontWeight: 800, color: '#1E293B' }}>
                            {day}
                          </Typography>
                          {(heatmapData[dIdx] || []).map((val, hIdx) => {
                            const style = getHeatmapColor(val);
                            return (
                              <Box
                                key={hIdx}
                                sx={{
                                  flex: 1,
                                  height: { xs: 32, md: 38 },
                                  borderRadius: '10px',
                                  bgcolor: style.bg,
                                  color: style.text,
                                  fontSize: '0.75rem',
                                  fontWeight: 800,
                                  display: 'grid',
                                  placeItems: 'center',
                                  transition: 'all 0.18s ease-in-out',
                                  cursor: 'pointer',
                                  boxShadow: val > 50 ? '0 2px 8px -2px rgba(124, 45, 18, 0.2)' : 'none',
                                  '&:hover': { transform: 'scale(1.08)', zIndex: 2, boxShadow: '0 6px 16px -2px rgba(0,0,0,0.15)' }
                                }}
                              >
                                {val}
                              </Box>
                            );
                          })}
                        </Stack>
                      ))}
                    </Stack>
                  </Box>
                </Box>
              </Box>

              {/* Heatmap Legend */}
              <Stack
                direction="row"
                spacing={2}
                justifyContent="flex-end"
                alignItems="center"
                sx={{ mt: 2, pt: 1.2, borderTop: '1px solid #F1ECE8' }}
              >
                <Stack direction="row" spacing={0.6} alignItems="center">
                  <Box sx={{ width: 12, height: 8, borderRadius: '2px', bgcolor: '#FED7AA' }} />
                  <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Light (&lt;25%)</Typography>
                </Stack>
                <Stack direction="row" spacing={0.6} alignItems="center">
                  <Box sx={{ width: 12, height: 8, borderRadius: '2px', bgcolor: '#FB923C' }} />
                  <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Busy (25-75%)</Typography>
                </Stack>
                <Stack direction="row" spacing={0.6} alignItems="center">
                  <Box sx={{ width: 12, height: 8, borderRadius: '2px', bgcolor: '#7C2D12' }} />
                  <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Peak (&gt;75%)</Typography>
                </Stack>
              </Stack>
            </Box>
          </Grid>

          {/* Right: Business Analytics Hub (Category Revenue / Payment Split / Channels) */}
          <Grid size={{ xs: 12, lg: 4 }}>
            <Box
              sx={{
                p: { xs: 2.5, md: 3 },
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                {/* Header Switcher Tabs: Category | Payment Split | Channels */}
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Typography sx={{ fontSize: '0.88rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                    {insightsTab === 'category' ? 'REVENUE BY CATEGORY' : insightsTab === 'payments' ? 'PAYMENT MODE SPLIT' : 'SALES BY CHANNELS'}
                  </Typography>
                  {insightsTab === 'category' && categoryStats.length > 8 && (
                    <ButtonBase
                      onClick={() => setCategoryModalOpen(true)}
                      sx={{
                        px: 1,
                        py: 0.35,
                        borderRadius: '12px',
                        bgcolor: '#FFF7ED',
                        border: '1px solid #FFEDD5',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        color: '#DE5A3D',
                        transition: 'all 0.15s',
                        '&:hover': { bgcolor: '#FFEDD5' }
                      }}
                    >
                      VIEW ALL ({categoryStats.length})
                    </ButtonBase>
                  )}
                </Stack>

                {/* Segmented Switcher Pills */}
                <Box
                  sx={{
                    p: 0.35,
                    borderRadius: '16px',
                    bgcolor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    display: 'flex',
                    gap: 0.4,
                    mb: 2.2
                  }}
                >
                  <ButtonBase
                    onClick={() => setInsightsTab('category')}
                    sx={{
                      flex: 1,
                      py: 0.5,
                      borderRadius: '12px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      bgcolor: insightsTab === 'category' ? '#131E2C' : 'transparent',
                      color: insightsTab === 'category' ? '#FFFFFF' : '#64748B',
                      transition: 'all 0.15s'
                    }}
                  >
                    Category
                  </ButtonBase>
                  <ButtonBase
                    onClick={() => setInsightsTab('payments')}
                    sx={{
                      flex: 1,
                      py: 0.5,
                      borderRadius: '12px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      bgcolor: insightsTab === 'payments' ? '#DE5A3D' : 'transparent',
                      color: insightsTab === 'payments' ? '#FFFFFF' : '#64748B',
                      transition: 'all 0.15s'
                    }}
                  >
                    Payments
                  </ButtonBase>
                  <ButtonBase
                    onClick={() => setInsightsTab('channels')}
                    sx={{
                      flex: 1,
                      py: 0.5,
                      borderRadius: '12px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      bgcolor: insightsTab === 'channels' ? '#0D9488' : 'transparent',
                      color: insightsTab === 'channels' ? '#FFFFFF' : '#64748B',
                      transition: 'all 0.15s'
                    }}
                  >
                    Channels
                  </ButtonBase>
                </Box>

                {/* Tab 1: Category Breakdown */}
                {insightsTab === 'category' && (
                  <Stack spacing={1.2}>
                    {categoryStats.slice(0, 8).map((cat, cIdx) => (
                      <Box key={cat.name}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                          <Stack direction="row" spacing={0.8} alignItems="center" sx={{ minWidth: 0 }}>
                            <Box
                              sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: cat.color || (cIdx === 0 ? '#FF7D54' : '#131E2C'), flexShrink: 0 }}
                            />
                            <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', textTransform: 'capitalize' }}>
                              {cat.name}
                            </Typography>
                          </Stack>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', flexShrink: 0 }}>
                            {cat.percent}% (₹{Number(cat.amount).toLocaleString('en-IN')})
                          </Typography>
                        </Stack>
                        <Box sx={{ width: '100%', height: 6, bgcolor: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
                          <Box
                            sx={{
                              width: `${cat.percent}%`,
                              height: '100%',
                              bgcolor: cat.color || (cIdx === 0 ? '#FF7D54' : '#131E2C'),
                              borderRadius: 4
                            }}
                          />
                        </Box>
                      </Box>
                    ))}
                    {categoryStats.length === 0 && loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <CircularProgress size={26} sx={{ color: '#CBD5E1' }} />
                      </Box>
                    )}
                    {categoryStats.length === 0 && !loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <Typography sx={{ fontSize: '0.8rem', color: '#94A3B8', fontWeight: 600 }}>No category sales data</Typography>
                      </Box>
                    )}
                  </Stack>
                )}

                {/* Tab 2: Payment Mode Split (Cash, UPI, Card, HO Advance, Bank, Wallet, Cheque) */}
                {insightsTab === 'payments' && (
                  <Stack spacing={1.2}>
                    {paymentModeStats.items.map((pm) => (
                      <Box key={pm.key}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                          <Stack direction="row" spacing={0.8} alignItems="center" sx={{ minWidth: 0 }}>
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: pm.color, flexShrink: 0 }} />
                            <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B' }}>
                              {pm.label}
                            </Typography>
                          </Stack>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', flexShrink: 0 }}>
                            {pm.percent}% (₹{Number(pm.amount).toLocaleString('en-IN')})
                          </Typography>
                        </Stack>
                        <Box sx={{ width: '100%', height: 6, bgcolor: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
                          <Box
                            sx={{
                              width: `${pm.percent}%`,
                              height: '100%',
                              bgcolor: pm.color,
                              borderRadius: 4
                            }}
                          />
                        </Box>
                      </Box>
                    ))}
                    {paymentModeStats.items.length === 0 && loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <CircularProgress size={26} sx={{ color: '#CBD5E1' }} />
                      </Box>
                    )}
                    {paymentModeStats.items.length === 0 && !loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <Typography sx={{ fontSize: '0.8rem', color: '#94A3B8', fontWeight: 600 }}>No settled payments in period</Typography>
                      </Box>
                    )}
                  </Stack>
                )}

                {/* Tab 3: Order Channels (Dine-in vs Takeaway vs Room Service vs Delivery) */}
                {insightsTab === 'channels' && (
                  <Stack spacing={1.3}>
                    {orderChannelStats.items.map((ch) => (
                      <Box key={ch.key}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                          <Stack direction="row" spacing={0.8} alignItems="center" sx={{ minWidth: 0 }}>
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: ch.color, flexShrink: 0 }} />
                            <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B' }}>
                              {ch.label}
                            </Typography>
                            {ch.count > 0 && (
                              <Typography sx={{ fontSize: '0.68rem', fontWeight: 600, color: '#94A3B8' }}>
                                ({ch.count} orders)
                              </Typography>
                            )}
                          </Stack>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#1E293B', flexShrink: 0 }}>
                            {ch.percent}% (₹{Number(ch.amount).toLocaleString('en-IN')})
                          </Typography>
                        </Stack>
                        <Box sx={{ width: '100%', height: 6, bgcolor: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
                          <Box
                            sx={{
                              width: `${ch.percent}%`,
                              height: '100%',
                              bgcolor: ch.color,
                              borderRadius: 4
                            }}
                          />
                        </Box>
                      </Box>
                    ))}
                    {orderChannelStats.items.length === 0 && loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <CircularProgress size={26} sx={{ color: '#CBD5E1' }} />
                      </Box>
                    )}
                    {orderChannelStats.items.length === 0 && !loadingReports && (
                      <Box sx={{ py: 3, textAlign: 'center' }}>
                        <Typography sx={{ fontSize: '0.8rem', color: '#94A3B8', fontWeight: 600 }}>No channel orders in period</Typography>
                      </Box>
                    )}
                  </Stack>
                )}
              </Box>

              <Box sx={{ mt: 2.5, pt: 1.5, borderTop: '1px solid #F1ECE8' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
                    {insightsTab === 'payments' ? 'TOTAL COLLECTED' : 'TOTAL REVENUE'}
                  </Typography>
                  <Typography sx={{ fontSize: '1.2rem', fontWeight: 900, color: '#0F172A' }}>
                    ₹{Number(insightsTab === 'payments' ? (paymentModeStats.total || displayNetSale || 0) : (totalCategoryRevenue || displayNetSale || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Typography>
                </Stack>
              </Box>
            </Box>
          </Grid>
        </Grid>

        {/* ── ALL CATEGORIES VIEW MODAL ─────────────────────────────────────── */}
        <Dialog
          open={categoryModalOpen}
          onClose={() => setCategoryModalOpen(false)}
          maxWidth="sm"
          fullWidth
          fullScreen={isMobile}
          PaperProps={{
            sx: {
              borderRadius: isMobile ? 0 : '24px',
              p: 1,
              bgcolor: '#FFFFFF',
              boxShadow: '0 20px 40px -10px rgba(0,0,0,0.1)'
            }
          }}
        >
          <DialogTitle sx={{ pb: 1, pt: 2, px: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: '1.1rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                  ALL CATEGORIES REVENUE
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.2 }}>
                  Showing all {categoryStats.length} categories breakdown
                </Typography>
              </Box>
              <IconButton onClick={() => setCategoryModalOpen(false)} sx={{ bgcolor: '#F8FAFC' }}>
                <CloseRoundedIcon sx={{ fontSize: 18, color: '#64748B' }} />
              </IconButton>
            </Stack>
          </DialogTitle>

          <DialogContent sx={{ px: 2.5, py: 2 }}>
            <Stack spacing={2} sx={{ maxHeight: 420, overflowY: 'auto', pr: 0.5 }}>
              {categoryStats.map((cat, idx) => (
                <Box
                  key={cat.name}
                  sx={{
                    p: 1.5,
                    borderRadius: '16px',
                    bgcolor: '#F8FAFC',
                    border: '1px solid #F1F5F9'
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.8 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box
                        sx={{
                          width: 24,
                          height: 24,
                          borderRadius: '8px',
                          bgcolor: cat.color || '#FF7D54',
                          color: '#FFFFFF',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          display: 'grid',
                          placeItems: 'center'
                        }}
                      >
                        {idx + 1}
                      </Box>
                      <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#1E293B', textTransform: 'capitalize' }}>
                        {cat.name}
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#0D9488' }}>
                        {cat.percent}%
                      </Typography>
                      <Typography sx={{ fontSize: '0.88rem', fontWeight: 900, color: '#0F172A' }}>
                        ₹{Number(cat.amount).toLocaleString('en-IN')}
                      </Typography>
                    </Stack>
                  </Stack>
                  <Box sx={{ width: '100%', height: 8, bgcolor: '#E2E8F0', borderRadius: 4, overflow: 'hidden' }}>
                    <Box
                      sx={{
                        width: `${cat.percent}%`,
                        height: '100%',
                        bgcolor: cat.color || '#FF7D54',
                        borderRadius: 4
                      }}
                    />
                  </Box>
                </Box>
              ))}
            </Stack>

            <Box sx={{ mt: 2.5, pt: 2, borderTop: '1px solid #F1ECE8' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                  TOTAL CATEGORY REVENUE
                </Typography>
                <Typography sx={{ fontSize: '1.25rem', fontWeight: 900, color: '#0F172A' }}>
                  ₹{Number(totalCategoryRevenue || displayNetSale || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Typography>
              </Stack>
            </Box>
          </DialogContent>
        </Dialog>

        {/* ── FULL 24-HOUR PEAK HEATMAP MODAL ──────────────────────────────── */}
        <Dialog
          open={heatmapModalOpen}
          onClose={() => setHeatmapModalOpen(false)}
          maxWidth="lg"
          fullWidth
          fullScreen={isMobile}
          PaperProps={{
            sx: {
              borderRadius: isMobile ? 0 : '24px',
              p: 1,
              bgcolor: '#FFFFFF',
              boxShadow: '0 20px 40px -10px rgba(0,0,0,0.1)'
            }
          }}
        >
          <DialogTitle sx={{ pb: 1, pt: 2, px: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                  FULL 24-HOUR PEAK HEATMAP (MONTHLY AVERAGE)
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.2 }}>
                  Hourly average order volume across 24 hours based on the last 30 days
                </Typography>
              </Box>
              <IconButton onClick={() => setHeatmapModalOpen(false)} sx={{ bgcolor: '#F8FAFC' }}>
                <CloseRoundedIcon sx={{ fontSize: 18, color: '#64748B' }} />
              </IconButton>
            </Stack>
          </DialogTitle>

          <DialogContent sx={{ px: 2.5, py: 2 }}>
            <Box sx={{ overflowX: 'auto', pb: 1 }}>
              <Box sx={{ minWidth: 920, width: '100%' }}>
                {/* Header row with all 24 hours */}
                <Stack direction="row" spacing={0.6} sx={{ mb: 1, pl: { xs: 5, sm: 5.5 } }}>
                  {HEATMAP_24_HOURS.map((hr) => (
                    <Box key={hr} sx={{ flex: 1, textAlign: 'center', fontSize: '0.68rem', fontWeight: 800, color: '#64748B' }}>
                      {hr}
                    </Box>
                  ))}
                </Stack>

                {/* Day rows with 24 slots */}
                <Stack spacing={0.8}>
                  {HEATMAP_DAYS.map((day, dIdx) => (
                    <Stack key={day} direction="row" spacing={0.6} alignItems="center">
                      <Typography sx={{ width: { xs: 38, sm: 42 }, fontSize: '0.78rem', fontWeight: 800, color: '#1E293B' }}>
                        {day}
                      </Typography>
                      {(heatmap24Data[dIdx] || []).map((val, hIdx) => {
                        const style = getHeatmapColor(val);
                        return (
                          <Box
                            key={hIdx}
                            sx={{
                              flex: 1,
                              minWidth: 32,
                              height: 32,
                              borderRadius: '6px',
                              bgcolor: style.bg,
                              color: style.text,
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              display: 'grid',
                              placeItems: 'center',
                              transition: 'all 0.18s ease-in-out',
                              cursor: 'pointer',
                              boxShadow: val > 0 ? '0 2px 6px -2px rgba(29, 78, 216, 0.25)' : 'none',
                              '&:hover': { transform: 'scale(1.12)', zIndex: 2, boxShadow: '0 6px 14px -2px rgba(37, 99, 235, 0.3)' }
                            }}
                          >
                            {val}
                          </Box>
                        );
                      })}
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Box>

            {/* Heatmap Legend in Modal */}
            <Stack
              direction="row"
              spacing={2}
              justifyContent="flex-end"
              alignItems="center"
              sx={{ mt: 2, pt: 1.5, borderTop: '1px solid #F1ECE8' }}
            >
              <Stack direction="row" spacing={0.6} alignItems="center">
                <Box sx={{ width: 14, height: 9, borderRadius: '2px', bgcolor: '#FED7AA' }} />
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Light (&lt;25%)</Typography>
              </Stack>
              <Stack direction="row" spacing={0.6} alignItems="center">
                <Box sx={{ width: 14, height: 9, borderRadius: '2px', bgcolor: '#FB923C' }} />
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Busy (25-75%)</Typography>
              </Stack>
              <Stack direction="row" spacing={0.6} alignItems="center">
                <Box sx={{ width: 14, height: 9, borderRadius: '2px', bgcolor: '#7C2D12' }} />
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B' }}>Peak (&gt;75%)</Typography>
              </Stack>
            </Stack>
          </DialogContent>
        </Dialog>

        {/* ── ALL CANCELLATIONS AUDIT MODAL (BILLS, KOTS, ITEMS) ─────────────── */}
        <Dialog
          open={cancelledModalOpen}
          onClose={() => setCancelledModalOpen(false)}
          maxWidth="md"
          fullWidth
          fullScreen={isMobile}
          PaperProps={{
            sx: {
              borderRadius: isMobile ? 0 : '24px',
              p: 1,
              bgcolor: '#FFFFFF',
              boxShadow: '0 20px 40px -10px rgba(0,0,0,0.12)'
            }
          }}
        >
          <DialogTitle sx={{ pb: 1, pt: 2, px: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <ErrorOutlineRoundedIcon sx={{ fontSize: 22, color: '#DC2626' }} />
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                    CANCELLATIONS & VOID AUDIT
                  </Typography>
                </Stack>
                <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.2 }}>
                  Showing all voided bills, cancelled orders, and removed items for {activeDateLabel}
                </Typography>
              </Box>
              <IconButton onClick={() => setCancelledModalOpen(false)} sx={{ bgcolor: '#F8FAFC' }}>
                <CloseRoundedIcon sx={{ fontSize: 18, color: '#64748B' }} />
              </IconButton>
            </Stack>
          </DialogTitle>

          <DialogContent sx={{ px: 2.5, py: 2 }}>
            {/* Tabs: Bills, KOTs, Items, NC */}
            <Stack direction="row" spacing={1} sx={{ mb: 2.5, borderBottom: '1px solid #F1ECE8', pb: 1.5, flexWrap: 'wrap', gap: 0.5 }}>
              <ButtonBase
                onClick={() => setCancelledTab('bills')}
                sx={{
                  px: 2,
                  py: 0.8,
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  bgcolor: cancelledTab === 'bills' ? '#DC2626' : '#FEF2F2',
                  color: cancelledTab === 'bills' ? '#FFFFFF' : '#991B1B',
                  transition: 'all 0.15s'
                }}
              >
                Cancelled Bills ({cancellationData.billsCount})
              </ButtonBase>
              <ButtonBase
                onClick={() => setCancelledTab('kots')}
                sx={{
                  px: 2,
                  py: 0.8,
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  bgcolor: cancelledTab === 'kots' ? '#DC2626' : '#FEF2F2',
                  color: cancelledTab === 'kots' ? '#FFFFFF' : '#991B1B',
                  transition: 'all 0.15s'
                }}
              >
                Cancelled Orders ({cancellationData.kotsCount})
              </ButtonBase>
              <ButtonBase
                onClick={() => setCancelledTab('items')}
                sx={{
                  px: 2,
                  py: 0.8,
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  bgcolor: cancelledTab === 'items' ? '#DC2626' : '#FEF2F2',
                  color: cancelledTab === 'items' ? '#FFFFFF' : '#991B1B',
                  transition: 'all 0.15s'
                }}
              >
                Cancelled Items ({cancellationData.itemsCount})
              </ButtonBase>
              <ButtonBase
                onClick={() => setCancelledTab('nc')}
                sx={{
                  px: 2,
                  py: 0.8,
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  bgcolor: cancelledTab === 'nc' ? '#1E40AF' : '#EFF6FF',
                  color: cancelledTab === 'nc' ? '#FFFFFF' : '#1E40AF',
                  transition: 'all 0.15s'
                }}
              >
                NC Orders ({cancellationData.ncCount})
              </ButtonBase>
            </Stack>

            {/* Tab 1: Cancelled Bills */}
            {cancelledTab === 'bills' && (
              <Stack spacing={1.5} sx={{ maxHeight: 380, overflowY: 'auto', pr: 0.5 }}>
                {cancellationData.bills.length > 0 ? (
                  cancellationData.bills.map((bill) => (
                    <Box
                      key={bill.id}
                      sx={{
                        p: 1.5,
                        borderRadius: '16px',
                        bgcolor: '#FFFDFD',
                        border: '1px solid #FEE2E2'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <ReceiptLongRoundedIcon sx={{ fontSize: 16, color: '#DC2626' }} />
                            <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#1E293B' }}>
                              {bill.billNo}
                            </Typography>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#FEF2F2', border: '1px solid #FECACA' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#DC2626' }}>
                                {bill.table}
                              </Typography>
                            </Box>
                          </Stack>
                          <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, mt: 0.4 }}>
                            Reason: <span style={{ color: '#991B1B', fontWeight: 700 }}>{bill.reason}</span>
                          </Typography>
                          <Typography sx={{ fontSize: '0.65rem', color: '#94A3B8', mt: 0.2 }}>
                            By: {bill.by} • Time: {bill.time}
                          </Typography>
                        </Box>
                        <Typography sx={{ fontSize: '0.95rem', fontWeight: 900, color: '#DC2626' }}>
                          ₹{Number(bill.amount).toLocaleString('en-IN')}
                        </Typography>
                      </Stack>
                    </Box>
                  ))
                ) : (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <CheckCircleOutlineRoundedIcon sx={{ fontSize: 32, color: '#16A34A', mb: 0.5 }} />
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534' }}>
                      No Cancelled Bills
                    </Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: '#64748B' }}>
                      All generated bills were settled successfully
                    </Typography>
                  </Box>
                )}
              </Stack>
            )}

            {/* Tab 2: Cancelled KOTs */}
            {cancelledTab === 'kots' && (
              <Stack spacing={1.5} sx={{ maxHeight: 380, overflowY: 'auto', pr: 0.5 }}>
                {cancellationData.kots.length > 0 ? (
                  cancellationData.kots.map((kot) => (
                    <Box
                      key={kot.id}
                      sx={{
                        p: 1.5,
                        borderRadius: '16px',
                        bgcolor: '#FFFDFD',
                        border: '1px solid #FEE2E2'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16, color: '#DC2626' }} />
                            <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#1E293B' }}>
                              {kot.kotNo}
                            </Typography>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#FEF2F2', border: '1px solid #FECACA' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#DC2626' }}>
                                {kot.table}
                              </Typography>
                            </Box>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#64748B' }}>
                                {kot.itemsCount} items
                              </Typography>
                            </Box>
                          </Stack>
                          <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, mt: 0.4 }}>
                            Reason: <span style={{ color: '#991B1B', fontWeight: 700 }}>{kot.reason}</span>
                          </Typography>
                          <Typography sx={{ fontSize: '0.65rem', color: '#94A3B8', mt: 0.2 }}>
                            By: {kot.by} • Time: {kot.time}
                          </Typography>
                        </Box>
                        <Typography sx={{ fontSize: '0.95rem', fontWeight: 900, color: '#DC2626' }}>
                          ₹{Number(kot.amount).toLocaleString('en-IN')}
                        </Typography>
                      </Stack>
                    </Box>
                  ))
                ) : (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <CheckCircleOutlineRoundedIcon sx={{ fontSize: 32, color: '#16A34A', mb: 0.5 }} />
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534' }}>
                      No Cancelled Orders
                    </Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: '#64748B' }}>
                      All kitchen and bar orders were prepared and served
                    </Typography>
                  </Box>
                )}
              </Stack>
            )}

            {/* Tab 3: Cancelled Items */}
            {cancelledTab === 'items' && (
              <Stack spacing={1.5} sx={{ maxHeight: 380, overflowY: 'auto', pr: 0.5 }}>
                {cancellationData.items.length > 0 ? (
                  cancellationData.items.map((item) => (
                    <Box
                      key={item.id}
                      sx={{
                        p: 1.5,
                        borderRadius: '16px',
                        bgcolor: '#FFFDFD',
                        border: '1px solid #FEE2E2'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#1E293B' }}>
                              {item.name} × {item.quantity}
                            </Typography>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#FEF2F2', border: '1px solid #FECACA' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#DC2626' }}>
                                {item.table}
                              </Typography>
                            </Box>
                          </Stack>
                          <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, mt: 0.4 }}>
                            Reason: <span style={{ color: '#991B1B', fontWeight: 700 }}>{item.reason}</span>
                          </Typography>
                          <Typography sx={{ fontSize: '0.65rem', color: '#94A3B8', mt: 0.2 }}>
                            By: {item.by} • Time: {item.time}
                          </Typography>
                        </Box>
                        <Typography sx={{ fontSize: '0.95rem', fontWeight: 900, color: '#DC2626' }}>
                          ₹{Number(item.amount).toLocaleString('en-IN')}
                        </Typography>
                      </Stack>
                    </Box>
                  ))
                ) : (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <CheckCircleOutlineRoundedIcon sx={{ fontSize: 32, color: '#16A34A', mb: 0.5 }} />
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534' }}>
                      No Individual Cancelled Items
                    </Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: '#64748B' }}>
                      No dishes were removed or voided from running tables
                    </Typography>
                  </Box>
                )}
              </Stack>
            )}

            {/* Tab 4: NC (Non-Chargeable) */}
            {cancelledTab === 'nc' && (
              <Stack spacing={1.5} sx={{ maxHeight: 380, overflowY: 'auto', pr: 0.5 }}>
                {cancellationData.ncList && cancellationData.ncList.length > 0 ? (
                  cancellationData.ncList.map((nc) => (
                    <Box
                      key={nc.id}
                      sx={{
                        p: 1.5,
                        borderRadius: '16px',
                        bgcolor: '#F8FAFC',
                        border: '1px solid #DBEAFE'
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <BlockRoundedIcon sx={{ fontSize: 16, color: '#2563EB' }} />
                            <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#1E293B' }}>
                              {nc.orderNo}
                            </Typography>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#1E40AF' }}>
                                {nc.table}
                              </Typography>
                            </Box>
                            <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#FFFFFF', border: '1px solid #E2E8F0' }}>
                              <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#64748B' }}>
                                {nc.pax} Pax
                              </Typography>
                            </Box>
                          </Stack>
                          <Typography sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, mt: 0.4 }}>
                            NC Reason: <span style={{ color: '#1E40AF', fontWeight: 700 }}>{nc.reason}</span>
                          </Typography>
                          <Typography sx={{ fontSize: '0.65rem', color: '#94A3B8', mt: 0.2 }}>
                            By: {nc.by} • Time: {nc.time}
                          </Typography>
                        </Box>
                        <Typography sx={{ fontSize: '0.95rem', fontWeight: 900, color: '#2563EB' }}>
                          ₹{Number(nc.amount).toLocaleString('en-IN')}
                        </Typography>
                      </Stack>
                    </Box>
                  ))
                ) : (
                  <Box sx={{ py: 4, textAlign: 'center' }}>
                    <CheckCircleOutlineRoundedIcon sx={{ fontSize: 32, color: '#16A34A', mb: 0.5 }} />
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: '#166534' }}>
                      No Non-Chargeable (NC) Orders
                    </Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: '#64748B' }}>
                      No orders were settled as Non-Chargeable for this period
                    </Typography>
                  </Box>
                )}
              </Stack>
            )}

            {/* Modal Summary Footer */}
            <Box sx={{ mt: 2.5, pt: 2, borderTop: '1px solid #F1ECE8' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Box>
                  <Typography sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                    TOTAL CANCELLATION & VOID LOSS
                  </Typography>
                  <Typography sx={{ fontSize: '0.68rem', color: '#94A3B8', fontWeight: 600 }}>
                    {cancellationData.billsCount} Void Bills + {cancellationData.kotsCount} Void Orders + {cancellationData.itemsCount} Void Items + {cancellationData.ncCount} NC Orders
                  </Typography>
                </Box>
                <Typography sx={{ fontSize: '1.25rem', fontWeight: 900, color: '#DC2626' }}>
                  ₹{Number(cancellationData.loss + (cancellationData.ncLoss || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Typography>
              </Stack>
            </Box>
          </DialogContent>
        </Dialog>

        {/* ── MODAL: ALL UPCOMING RESERVATIONS ────────────────────── */}
        <Dialog
          open={reservationModalOpen}
          onClose={() => setReservationModalOpen(false)}
          maxWidth="sm"
          fullWidth
          fullScreen={isMobile}
          PaperProps={{
            sx: {
              borderRadius: isMobile ? 0 : '24px',
              p: 1,
              bgcolor: '#FFFFFF',
              boxShadow: '0 20px 40px -10px rgba(0,0,0,0.1)'
            }
          }}
        >
          <DialogTitle sx={{ pb: 1, pt: 2, px: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <EventAvailableRoundedIcon sx={{ fontSize: 22, color: '#D97706' }} />
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                    ALL UPCOMING RESERVATIONS
                  </Typography>
                </Stack>
                <Typography sx={{ fontSize: '0.75rem', color: '#94A3B8', fontWeight: 600, mt: 0.3 }}>
                  Total {upcomingReservations.length} table bookings scheduled
                </Typography>
              </Box>
              <IconButton onClick={() => setReservationModalOpen(false)} sx={{ bgcolor: '#F8FAFC' }}>
                <CloseRoundedIcon sx={{ fontSize: 18, color: '#64748B' }} />
              </IconButton>
            </Stack>
          </DialogTitle>

          <DialogContent sx={{ px: 2.5, py: 2 }}>
            <Stack spacing={1.5} sx={{ maxHeight: 420, overflowY: 'auto', pr: 0.5 }}>
              {upcomingReservations.length > 0 ? (
                upcomingReservations.map((res, idx) => (
                  <Box
                    key={idx}
                    sx={{
                      p: 1.5,
                      borderRadius: '16px',
                      bgcolor: '#FFFDF9',
                      border: '1.2px solid #FEF3C7',
                      transition: 'all 0.15s ease-in-out',
                      '&:hover': { bgcolor: '#FEF9C3', borderColor: '#FDE047' }
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography sx={{ fontSize: '0.9rem', fontWeight: 800, color: '#1E293B' }}>
                          {res.guest}
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.3 }}>
                          <Box sx={{ px: 0.8, py: 0.15, borderRadius: '6px', bgcolor: '#FEF3C7', border: '1px solid #FDE68A' }}>
                            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#92400E' }}>
                              {res.table}
                            </Typography>
                          </Box>
                          <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: '#D97706' }}>
                            {res.covers} Guests
                          </Typography>
                          {res.phone && (
                            <Typography sx={{ fontSize: '0.68rem', color: '#64748B' }}>
                              • {res.phone}
                            </Typography>
                          )}
                        </Stack>
                      </Box>
                      <Box
                        sx={{
                          px: 1.4,
                          py: 0.6,
                          borderRadius: '12px',
                          bgcolor: '#FEF3C7',
                          color: '#92400E',
                          textAlign: 'right',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          gap: 0.25,
                          flexShrink: 0
                        }}
                      >
                        <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, color: '#B45309', lineHeight: 1 }}>
                          {res.date || 'Today'}
                        </Typography>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 900, color: '#92400E', lineHeight: 1.1 }}>
                          {res.time}
                        </Typography>
                      </Box>
                    </Stack>
                  </Box>
                ))
              ) : (
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <BookmarkBorderRoundedIcon sx={{ fontSize: 32, color: '#16A34A', mb: 0.5 }} />
                  <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#166534' }}>
                    No Upcoming Reservations
                  </Typography>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748B' }}>
                    All reserved slots are currently clear
                  </Typography>
                </Box>
              )}
            </Stack>
          </DialogContent>
        </Dialog>

        {/* ── ROW 3: INVENTORY WATCH + POS CATEGORIES + CRM + STAFF HEALTH ───── */}
        <Grid container spacing={2}>
          {/* Box 4A: Upcoming Reservations (Replaces Inventory Watch) */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Box
              sx={{
                p: 2.2,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Stack direction="row" spacing={0.8} alignItems="center">
                    <EventAvailableRoundedIcon sx={{ fontSize: 17, color: '#D97706' }} />
                    <Typography sx={{ fontSize: '0.85rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                      UPCOMING RESERVATIONS
                    </Typography>
                  </Stack>
                  <Typography
                    onClick={() => setReservationModalOpen(true)}
                    sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#D97706', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                  >
                    VIEW ALL
                  </Typography>
                </Stack>

                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                  <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>
                    Scheduled Table Bookings
                  </Typography>
                  <Box
                    sx={{
                      px: 0.8,
                      py: 0.15,
                      borderRadius: '8px',
                      bgcolor: '#FFFDF9',
                      border: '1px solid #FEF3C7',
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      color: '#D97706'
                    }}
                  >
                    {upcomingReservations.length} Active
                  </Box>
                </Stack>

                <Stack spacing={1}>
                  {upcomingReservations.length > 0 ? (
                    upcomingReservations.slice(0, 2).map((res, rIdx) => (
                      <Stack
                        key={rIdx}
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        sx={{
                          p: 1.1,
                          borderRadius: '12px',
                          bgcolor: '#FFFDF9',
                          border: '1px solid #FEF3C7',
                          transition: 'all 0.15s'
                        }}
                      >
                        <Box sx={{ minWidth: 0, pr: 1 }}>
                          <Typography noWrap sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#1E293B', lineHeight: 1.2 }}>
                            {res.guest}
                          </Typography>
                          <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#D97706', mt: 0.2 }}>
                            {res.table} • {res.covers} Guests
                          </Typography>
                        </Box>
                        <Box
                          sx={{
                            px: 1,
                            py: 0.4,
                            borderRadius: '8px',
                            bgcolor: '#FEF3C7',
                            color: '#92400E',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            textAlign: 'center',
                            flexShrink: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 0.2
                          }}
                        >
                          <Typography sx={{ fontSize: '0.6rem', fontWeight: 800, color: '#B45309', lineHeight: 1 }}>
                            {res.date || 'Today'}
                          </Typography>
                          <Typography sx={{ fontSize: '0.66rem', fontWeight: 900, color: '#92400E', lineHeight: 1.1 }}>
                            {res.time}
                          </Typography>
                        </Box>
                      </Stack>
                    ))
                  ) : (
                    <Box
                      sx={{
                        p: 2,
                        borderRadius: '14px',
                        bgcolor: '#F0FDF4',
                        border: '1px solid #BBF7D0',
                        textAlign: 'center'
                      }}
                    >
                      <BookmarkBorderRoundedIcon sx={{ fontSize: 24, color: '#16A34A', mb: 0.4 }} />
                      <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: '#166534' }}>
                        All Reserved Slots Open
                      </Typography>
                      <Typography sx={{ fontSize: '0.65rem', color: '#15803D', mt: 0.2 }}>
                        No pending table reservations
                      </Typography>
                    </Box>
                  )}
                </Stack>
              </Box>

              {/* VIP / Schedule Note */}
              <Box sx={{ mt: 1.5, p: 1, borderRadius: '10px', bgcolor: '#FAF8F7', border: '1px solid #F1ECE8' }}>
                <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                  RESERVATION STATUS
                </Typography>
                <Typography noWrap sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#1E293B', mt: 0.2 }}>
                  {dynamicReservations}
                </Typography>
              </Box>
            </Box>
          </Grid>

          {/* Box 4B: Cancellations & Void Audit (Replaces POS Categories) */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Box
              sx={{
                p: 2.2,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography sx={{ fontSize: '0.85rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                    CANCELLATIONS & VOID AUDIT
                  </Typography>
                  <Typography
                    onClick={() => {
                      setCancelledTab('bills');
                      setCancelledModalOpen(true);
                    }}
                    sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#DC2626', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                  >
                    VIEW ALL
                  </Typography>
                </Stack>

                <Grid container spacing={1.2}>
                  {/* 1st: CANCEL BILL */}
                  <Grid size={6}>
                    <Box
                      onClick={() => {
                        setCancelledTab('bills');
                        setCancelledModalOpen(true);
                      }}
                      sx={{
                        p: 1.2,
                        borderRadius: '14px',
                        bgcolor: '#FFF7ED',
                        border: '1px solid #FFEDD5',
                        textAlign: 'center',
                        cursor: 'pointer',
                        transition: 'transform 0.15s ease-in-out',
                        '&:hover': { transform: 'translateY(-2px)' }
                      }}
                    >
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          color: '#C2410C',
                          textTransform: 'uppercase'
                        }}
                      >
                        CANCEL BILL
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.95rem',
                          fontWeight: 900,
                          color: '#C2410C',
                          mt: 0.2
                        }}
                      >
                        {cancellationData.billsCount} <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>(₹{Number(cancellationData.billsLoss || 0).toLocaleString('en-IN')})</span>
                      </Typography>
                    </Box>
                  </Grid>

                  {/* 2nd: CANCEL KOT */}
                  <Grid size={6}>
                    <Box
                      onClick={() => {
                        setCancelledTab('kots');
                        setCancelledModalOpen(true);
                      }}
                      sx={{
                        p: 1.2,
                        borderRadius: '14px',
                        bgcolor: '#F0FDF4',
                        border: '1px solid #BBF7D0',
                        textAlign: 'center',
                        cursor: 'pointer',
                        transition: 'transform 0.15s ease-in-out',
                        '&:hover': { transform: 'translateY(-2px)' }
                      }}
                    >
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          color: '#15803D',
                          textTransform: 'uppercase'
                        }}
                      >
                        CANCEL ORDER
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.95rem',
                          fontWeight: 900,
                          color: '#15803D',
                          mt: 0.2
                        }}
                      >
                        {cancellationData.kotsCount} <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>(₹{Number(cancellationData.kotsLoss || 0).toLocaleString('en-IN')})</span>
                      </Typography>
                    </Box>
                  </Grid>

                  {/* 3rd: CANCEL ITEM */}
                  <Grid size={6}>
                    <Box
                      onClick={() => {
                        setCancelledTab('items');
                        setCancelledModalOpen(true);
                      }}
                      sx={{
                        p: 1.2,
                        borderRadius: '14px',
                        bgcolor: '#FAF8F7',
                        border: '1px solid #F1ECE8',
                        textAlign: 'center',
                        cursor: 'pointer',
                        transition: 'transform 0.15s ease-in-out',
                        '&:hover': { transform: 'translateY(-2px)' }
                      }}
                    >
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          color: '#0F172A',
                          textTransform: 'uppercase'
                        }}
                      >
                        CANCEL ITEM
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.95rem',
                          fontWeight: 900,
                          color: '#0F172A',
                          mt: 0.2
                        }}
                      >
                        {cancellationData.itemsCount} <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>(₹{Number(cancellationData.itemsLoss || 0).toLocaleString('en-IN')})</span>
                      </Typography>
                    </Box>
                  </Grid>

                  {/* 4th: N C */}
                  <Grid size={6}>
                    <Box
                      onClick={() => {
                        setCancelledTab('nc');
                        setCancelledModalOpen(true);
                      }}
                      sx={{
                        p: 1.2,
                        borderRadius: '14px',
                        bgcolor: '#EFF6FF',
                        border: '1px solid #DBEAFE',
                        textAlign: 'center',
                        cursor: 'pointer',
                        transition: 'transform 0.15s ease-in-out',
                        '&:hover': { transform: 'translateY(-2px)' }
                      }}
                    >
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          color: '#1E40AF',
                          textTransform: 'uppercase'
                        }}
                      >
                        N C
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.95rem',
                          fontWeight: 900,
                          color: '#1E40AF',
                          mt: 0.2
                        }}
                      >
                        {cancellationData.ncCount} <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>(₹{Number(cancellationData.ncLoss || 0).toLocaleString('en-IN')})</span>
                      </Typography>
                    </Box>
                  </Grid>
                </Grid>
              </Box>
            </Box>
          </Grid>

          {/* Box 4C: Low Stock & Reorder Alerts */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Box
              sx={{
                p: 2.2,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.4 }}>
                  <Typography sx={{ fontSize: '0.82rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                    LOW STOCK ALERTS
                  </Typography>
                  <Chip
                    label={lowStockItems.length > 0 ? `${lowStockItems.length} Low` : 'Healthy'}
                    size="small"
                    sx={{
                      height: 20,
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      bgcolor: lowStockItems.length > 0 ? '#FEF2F2' : '#F0FDF4',
                      color: lowStockItems.length > 0 ? '#DC2626' : '#16A34A',
                      border: `1px solid ${lowStockItems.length > 0 ? '#FECACA' : '#BBF7D0'}`
                    }}
                  />
                </Box>

                {lowStockItems.length > 0 ? (
                  <Stack spacing={1}>
                    {lowStockItems.slice(0, 3).map((item, idx) => (
                      <Box
                        key={item.id || idx}
                        sx={{
                          p: 1.1,
                          borderRadius: '12px',
                          bgcolor: item.isCritical ? '#FEF2F2' : '#FFFBEB',
                          border: `1px solid ${item.isCritical ? '#FEE2E2' : '#FEF3C7'}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}
                      >
                        <Box sx={{ minWidth: 0, pr: 1 }}>
                          <Typography
                            noWrap
                            sx={{
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              color: item.isCritical ? '#991B1B' : '#92400E'
                            }}
                          >
                            {item.name}
                          </Typography>
                          <Typography sx={{ fontSize: '0.62rem', color: '#64748B', fontWeight: 600 }}>
                            Min Required: {item.min} {item.unit}
                          </Typography>
                        </Box>
                        <Chip
                          label={item.isCritical ? 'Out of Stock' : `${item.stock} ${item.unit}`}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: '0.62rem',
                            fontWeight: 800,
                            bgcolor: item.isCritical ? '#DC2626' : '#D97706',
                            color: '#FFFFFF'
                          }}
                        />
                      </Box>
                    ))}
                  </Stack>
                ) : (
                  <Box
                    sx={{
                      p: 2.2,
                      borderRadius: '14px',
                      bgcolor: '#F8FAFC',
                      border: '1px dashed #E2E8F0',
                      textAlign: 'center'
                    }}
                  >
                    <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748B' }}>
                      All items are currently above reorder level.
                    </Typography>
                  </Box>
                )}
              </Box>

              <Box
                onClick={() => navigate('/inventory')}
                sx={{
                  mt: 1.5,
                  p: 1,
                  borderRadius: '12px',
                  bgcolor: lowStockItems.length > 0 ? '#FEF2F2' : '#F8FAFC',
                  border: `1px solid ${lowStockItems.length > 0 ? '#FEE2E2' : '#F1F5F9'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: lowStockItems.length > 0 ? '#FEE2E2' : '#F1F5F9',
                    transform: 'translateY(-1px)'
                  }
                }}
              >
                <Typography
                  sx={{
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    color: lowStockItems.length > 0 ? '#DC2626' : '#475569'
                  }}
                >
                  {lowStockItems.length > 0
                    ? `⚠️ ${lowStockItems.length} item(s) below reorder level`
                    : '✓ All inventory supplies healthy'}
                </Typography>
                <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#C05621' }}>
                  INVENTORY →
                </Typography>
              </Box>
            </Box>
          </Grid>

          {/* Box 4D: Staff & System Health */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Box
              sx={{
                p: 2.2,
                borderRadius: '24px',
                bgcolor: '#FFFFFF',
                border: '1.2px solid #F1ECE8',
                boxShadow: '0 4px 20px -4px rgba(0,0,0,0.03)',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.2 }}>
                  <Typography sx={{ fontSize: '0.85rem', fontWeight: 900, color: '#0F172A', textTransform: 'uppercase' }}>
                    STAFF &amp; SYSTEM HEALTH
                  </Typography>
                </Stack>

                <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mb: 1 }}>
                  <GroupsRoundedIcon sx={{ fontSize: 15, color: '#EA580C' }} />
                  <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: '#C2410C' }}>
                    Active Staff ({activeStaff.length} Checked-in)
                  </Typography>
                </Stack>

                <Stack direction="row" flexWrap="wrap" gap={0.6} sx={{ mb: 1.5 }}>
                  {activeStaff.map((st, stIdx) => (
                    <Box
                      key={`${st}-${stIdx}`}
                      sx={{
                        px: 0.9,
                        py: 0.25,
                        borderRadius: '8px',
                        bgcolor: '#FAF8F7',
                        border: '1px solid #E2E8F0',
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        color: '#475569'
                      }}
                    >
                      {st}
                    </Box>
                  ))}
                </Stack>
              </Box>

              {/* System Health Status Green Bar */}
              <Box
                sx={{
                  p: 1.2,
                  borderRadius: '14px',
                  bgcolor: '#059669',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.8,
                  mt: 'auto'
                }}
              >
                <Box
                  sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#34D399', boxShadow: '0 0 0 3px rgba(52, 211, 153, 0.3)' }}
                />
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 800 }}>System Health: All Systems Online</Typography>
              </Box>
            </Box>
          </Grid>
        </Grid>
      </Stack>

      {/* Floating Date Filter Badge synced with whole dashboard */}
      <FloatingDashboardDateFilter
        selectedRange={customRange}
        timeframe={timeframe}
        onApplyRange={handleApplyRange}
        onResetToday={handleResetToday}
      />
    </Box>
  );
}
