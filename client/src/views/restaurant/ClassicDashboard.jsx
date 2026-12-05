import { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'react-apexcharts';

import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import HomeWorkRoundedIcon from '@mui/icons-material/HomeWorkRounded';
import LoginRoundedIcon from '@mui/icons-material/LoginRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import CleaningServicesRoundedIcon from '@mui/icons-material/CleaningServicesRounded';
import BuildRoundedIcon from '@mui/icons-material/BuildRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import HowToRegRoundedIcon from '@mui/icons-material/HowToRegRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import WbCloudyRoundedIcon from '@mui/icons-material/WbCloudyRounded';
import WbSunnyRoundedIcon from '@mui/icons-material/WbSunnyRounded';
import ThunderstormRoundedIcon from '@mui/icons-material/ThunderstormRounded';
import OpacityRoundedIcon from '@mui/icons-material/OpacityRounded';
import AcUnitRoundedIcon from '@mui/icons-material/AcUnitRounded';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import ArrowCircleRightRoundedIcon from '@mui/icons-material/ArrowCircleRightRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import LocalFireDepartmentRoundedIcon from '@mui/icons-material/LocalFireDepartmentRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import AddPhotoAlternateRoundedIcon from '@mui/icons-material/AddPhotoAlternateRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import OpenWithRoundedIcon from '@mui/icons-material/OpenWithRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Chip from '@mui/material/Chip';
import Fade from '@mui/material/Fade';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LinearProgress from '@mui/material/LinearProgress';
import Tooltip from '@mui/material/Tooltip';
import Grid from '@mui/system/Grid';
import { alpha } from '@mui/material/styles';

import { useDispatch, useSelector } from '../../store';
import { fetchRooms, fetchBookings } from '../../store/slices/hotel';
import { fetchRestaurantData } from '../../store/slices/restaurant';
import { fetchDashboardSummary } from '../../api/restaurant';
import { uploadDashboardBanner, removeDashboardBanner, updateDashboardBannerPosition } from '../../api/dashboardBanner';
import { fetchDashboardWeather } from '../../api/dashboardWeather';
import { hasPermission } from '../../utils/accessControl';
import useAuth from '../../hooks/useAuth';

// 2026-09-15 (agent.md) — unified "command center" dashboard shown at /dashboard for any
// tenant whose modules include hotel and/or banquet (see Dashboard.jsx's gate). Replaces the
// old order-board ClassicDashboard.
//
// LIVE DATA STATUS (boss asked to wire real data, "Hotel + Restaurant first" — 2026-09-15):
//   REAL   — Total Rooms, Today's Check-ins/Check-outs, Occupancy Overview, Room Status,
//            Today's Operations, Live Status (Hotel + Restaurant rows), Recent Bookings,
//            Restaurant Insights, Today's Restaurant Sales KPI.
//   SAMPLE — Revenue Overview chart + its ADR/RevPAR metric row, Banquet Insights, the
//            Banquet row inside Live Status. No cross-module (hotel+restaurant+banquet)
//            revenue-summing endpoint exists yet (see DayEndReport.jsx for the only existing
//            precedent, which combines client-side) and there's no banquet dashboard/summary
//            endpoint at all yet — only a raw reservation list. Left as clearly-labeled sample
//            data rather than half-real numbers, so nobody mistakes it for a live figure.
const HOTEL_TONE = '#2F80ED';
const RESTAURANT_TONE = '#20C997';
const BANQUET_TONE = '#FF8A24';

// Mirrors HotelDashboard.jsx's getStatusKey() exactly (same room fields, same priority order)
// so occupancy/room-status numbers here never drift from what the Hotel module itself shows.
function getRoomStatusKey(room) {
  if (!room) return 'vacant';
  if (room.status === 'occupied' && room.splitBillPending) return 'splitPending';
  if (room.status === 'occupied' && room.billPrinted) return 'billPrinted';
  if (room.status !== 'maintenance') return room.status;
  return room.maintenanceCategory && room.maintenanceCategory !== 'Maintenance' ? 'blocked' : 'maintenance';
}

const OCCUPIED_STATUS_KEYS = ['occupied', 'billPrinted', 'splitPending', 'checkout'];

function bookingDisplayStatus(status) {
  if (status === 'checkedIn') return 'Checked-in';
  if (status === 'checkedOut') return 'Checked-out';
  if (status === 'reservation') return 'Confirmed';
  if (status === 'cancelled' || status === 'noShow') return 'Cancelled';
  return 'Pending';
}

const bookingStatusTone = {
  'Checked-in': '#059669',
  'Checked-out': '#64748B',
  Confirmed: '#2563EB',
  Pending: '#F59E0B',
  Cancelled: '#DC2626'
};

// Stable reference (not a fresh [] literal on every render) so useMemo/useSelector fallbacks
// below don't look "changed" to React on every render before the real data has loaded.
const EMPTY_ARRAY = [];

const quickActions = [
  { label: 'New Booking', tone: '#2563EB', icon: MeetingRoomRoundedIcon },
  { label: 'Check-in Guest', tone: '#059669', icon: HowToRegRoundedIcon },
  { label: 'Check-out Guest', tone: '#DC2626', icon: LogoutRoundedIcon },
  { label: 'Room Status', tone: '#F59E0B', icon: HomeWorkRoundedIcon },
  { label: 'New Invoice', tone: '#0891B2', icon: DescriptionRoundedIcon },
  { label: 'Generate Report', tone: '#7C3AED', icon: AssessmentRoundedIcon }
];

// Local (IST) date string, not toISOString()'s UTC date — UTC trails IST by 5:30, so between
// midnight and ~5:30 am IST toISOString() still names YESTERDAY, silently filtering today's
// restaurant summary out (found live, 2026-11-20, agent.md — same fix as Dashboard.jsx's own
// getLocalDateStr / TakeAwayDashboard.jsx's todayISO).
function getLocalDateStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function RingBadge({ value, tone }) {
  return (
    <Box sx={{ width: 40, height: 40 }}>
      <Chart
        options={{
          chart: { toolbar: { show: false }, sparkline: { enabled: true } },
          colors: [tone],
          plotOptions: {
            radialBar: {
              hollow: { size: '58%' },
              track: { background: alpha(tone, 0.14) },
              dataLabels: {
                show: true,
                name: { show: false },
                value: { show: true, fontSize: '9px', fontWeight: 700, offsetY: 4, color: tone, formatter: (v) => `${v}%` }
              }
            }
          }
        }}
        series={[value]}
        type="radialBar"
        height={40}
        width={40}
      />
    </Box>
  );
}

function SectionCard({ children, sx }) {
  return (
    <Box
      sx={{
        height: '100%',
        borderRadius: '16px',
        bgcolor: '#fff',
        border: '1px solid #E2E8F0',
        boxShadow: '0 1px 2px rgba(16,24,40,0.04)',
        p: { xs: 2, sm: 2.5 },
        ...sx
      }}
    >
      {children}
    </Box>
  );
}

function SectionTitle({ icon: Icon, tone, title, action, tabs, sample, live }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      justifyContent="space-between"
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      sx={{ mb: 2 }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
        {Icon && (
          <Box
            sx={{
              width: 28,
              height: 28,
              borderRadius: '8px',
              bgcolor: alpha(tone || '#2563EB', 0.12),
              display: 'grid',
              placeItems: 'center'
            }}
          >
            <Icon sx={{ fontSize: 16, color: tone || '#2563EB' }} />
          </Box>
        )}
        <Chip
          label={title}
          size="small"
          sx={{
            fontWeight: 700,
            fontSize: '0.8rem',
            height: 26,
            bgcolor: alpha(tone || '#2563EB', 0.12),
            color: tone || '#2563EB'
          }}
        />
        {live && (
          <Chip
            icon={
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: '#059669 !important',
                  ml: '6px !important',
                  animation: 'liveDotPulse 1.6s ease-in-out infinite',
                  '@keyframes liveDotPulse': {
                    '0%, 100%': { opacity: 1, boxShadow: '0 0 0 0 rgba(5,150,105,0.5)' },
                    '50%': { opacity: 0.6, boxShadow: '0 0 0 4px rgba(5,150,105,0)' }
                  }
                }}
              />
            }
            label="Live"
            size="small"
            sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: alpha('#059669', 0.1), color: '#059669' }}
          />
        )}
        {sample && (
          <Chip
            label="Sample data"
            size="small"
            sx={{ height: 18, fontSize: '0.6rem', fontWeight: 700, bgcolor: '#F1F5F9', color: '#64748B' }}
          />
        )}
      </Stack>
      {tabs && (
        <Stack direction="row" spacing={0.5} sx={{ bgcolor: '#F1F5F9', borderRadius: '999px', p: 0.4 }}>
          {tabs.options.map((opt) => {
            const isDisabled = tabs.disabledOptions?.includes(opt);
            return (
              <Tooltip key={opt} title={isDisabled ? 'Coming soon — only Today is live right now' : ''} arrow>
                <Box
                  onClick={() => !isDisabled && tabs.onChange(opt)}
                  sx={{
                    px: 1.1,
                    py: 0.3,
                    borderRadius: '999px',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                    opacity: isDisabled ? 0.4 : 1,
                    bgcolor: tabs.value === opt ? '#fff' : 'transparent',
                    color: tabs.value === opt ? '#101828' : '#64748B',
                    boxShadow: tabs.value === opt ? '0 1px 3px rgba(16,24,40,0.15)' : 'none'
                  }}
                >
                  {opt}
                </Box>
              </Tooltip>
            );
          })}
        </Stack>
      )}
      {action && !tabs && (
        <Typography variant="caption" sx={{ fontWeight: 700, color: '#2563EB', cursor: 'pointer' }}>
          {action}
        </Typography>
      )}
    </Stack>
  );
}

// Rotating dashboard subtitle (2026-09-16, agent.md) — local curated list instead of an external
// "quote API": no network dependency/latency/uptime risk on the login dashboard for something
// purely decorative, works offline, and every line is hospitality-relevant instead of generic
// random quotes. Module-level (not per-render) so identity is stable across re-renders.
const DASHBOARD_QUOTES = [
  'Great hospitality starts with great systems.',
  'Every guest remembers how you made them feel.',
  'Smooth operations today, happy guests tomorrow.',
  'Manage with clarity. Serve with care.',
  'Behind every great stay is a well-run back office.',
  'Small details, big impressions.',
  'Your dashboard, your command center.',
  'Consistency is what guests notice most.',
  'One place for every room, table, and order.',
  'Great teams run on great tools.',
  'Hospitality is a craft — run it like one.',
  'Efficiency today builds loyalty tomorrow.',
  'Every check-in, every order, every event — handled well.',
  'The best service looks effortless. It never is.',
  "Run your property like it's your reputation — because it is."
];

export default function ClassicDashboard() {
  const dispatch = useDispatch();
  const { user, modules, printConfig, refreshUser } = useAuth();
  const canEditDashboardBanner = hasPermission(user, 'dashboard-branding');
  const [bannerUploading, setBannerUploading] = useState(false);
  const bannerFileInputRef = useRef(null);

  // Live dashboard weather (2026-11-10) — reads the tenant's own configured printConfig.city
  // (no browser geolocation prompt), server proxies Open-Meteo and caches it, so this just
  // renders whatever comes back and silently keeps the last value on any failure.
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    const city = printConfig?.city;
    if (!city) { setWeather(null); return undefined; }
    let cancelled = false;
    const loadWeather = async () => {
      try {
        const data = await fetchDashboardWeather(city);
        if (!cancelled) setWeather(data);
      } catch {
        // decorative widget — keep whatever was last shown
      }
    };
    loadWeather();
    const interval = setInterval(loadWeather, 30 * 60 * 1000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [printConfig?.city]);

  const handleBannerFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBannerUploading(true);
    try {
      await uploadDashboardBanner(file);
      await refreshUser?.();
    } catch (err) {
      // No snackbar dependency wired into this component yet — a failed upload simply leaves
      // the existing banner/placeholder unchanged, same as any other silent-fail asset upload
      // elsewhere in this codebase without a toast available.
      console.error('Dashboard banner upload failed:', err?.message || err);
    } finally {
      setBannerUploading(false);
    }
  };

  const handleRemoveBanner = async () => {
    setBannerUploading(true);
    try {
      await removeDashboardBanner();
      await refreshUser?.();
    } catch (err) {
      console.error('Dashboard banner remove failed:', err?.message || err);
    } finally {
      setBannerUploading(false);
    }
  };

  // Drag-to-reposition (2026-11-07) — click/drag anywhere in the panel while adjusting to move
  // the photo's focal point to the pointer, same "click where it should center" UX as a social
  // app's cover-photo focal-point picker, simpler than momentum-based panning.
  const [adjustingBanner, setAdjustingBanner] = useState(false);
  const [draftBannerPosition, setDraftBannerPosition] = useState({ x: 50, y: 50 });
  const [savingBannerPosition, setSavingBannerPosition] = useState(false);
  const bannerPanelRef = useRef(null);
  const draggingBannerRef = useRef(false);

  const parsedBannerPosition = useMemo(() => {
    const raw = String(printConfig?.dashboardBannerPosition || '50% 50%');
    const [x, y] = raw.split(' ').map((v) => parseFloat(v) || 50);
    return { x, y };
  }, [printConfig?.dashboardBannerPosition]);

  const handleStartAdjustBanner = () => {
    setDraftBannerPosition(parsedBannerPosition);
    setAdjustingBanner(true);
  };

  const updateDraftFromPointer = (clientX, clientY) => {
    const rect = bannerPanelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    setDraftBannerPosition({ x: Math.round(x), y: Math.round(y) });
  };

  const handleBannerPointerDown = (e) => {
    if (!adjustingBanner) return;
    draggingBannerRef.current = true;
    updateDraftFromPointer(e.clientX, e.clientY);
  };
  const handleBannerPointerMove = (e) => {
    if (!adjustingBanner || !draggingBannerRef.current) return;
    updateDraftFromPointer(e.clientX, e.clientY);
  };
  const handleBannerPointerUp = () => {
    draggingBannerRef.current = false;
  };

  const handleSaveBannerPosition = async () => {
    setSavingBannerPosition(true);
    try {
      await updateDashboardBannerPosition(draftBannerPosition.x, draftBannerPosition.y);
      await refreshUser?.();
      setAdjustingBanner(false);
    } catch (err) {
      console.error('Dashboard banner position save failed:', err?.message || err);
    } finally {
      setSavingBannerPosition(false);
    }
  };

  const handleCancelAdjustBanner = () => {
    setAdjustingBanner(false);
  };

  // Rotates DASHBOARD_QUOTES every 4s — plain setInterval + Fade transition, no external API.
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [quoteVisible, setQuoteVisible] = useState(true);
  useEffect(() => {
    const timer = window.setInterval(() => {
      // Fade out, swap text while invisible, fade back in — avoids the jarring instant text-swap
      // a plain index bump would produce.
      setQuoteVisible(false);
      window.setTimeout(() => {
        setQuoteIndex((i) => (i + 1) % DASHBOARD_QUOTES.length);
        setQuoteVisible(true);
      }, 300);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const hasHotel = Array.isArray(modules) && modules.includes('hotel');
  const hasRestaurant = Array.isArray(modules) && modules.includes('restaurant');

  const rooms = useSelector((s) => s.hotel?.rooms) || EMPTY_ARRAY;
  const hotelBookings = useSelector((s) => s.hotel?.bookings) || EMPTY_ARRAY;
  const hotelDataLoading = useSelector((s) => s.hotel?.loading) || false;
  const restaurantTables = useSelector((s) => s.restaurant?.tables) || EMPTY_ARRAY;
  const restaurantOrders = useSelector((s) => s.restaurant?.orders) || EMPTY_ARRAY;
  const kitchenTickets = useSelector((s) => s.restaurant?.kitchenTickets) || EMPTY_ARRAY;

  const [restaurantSummary, setRestaurantSummary] = useState(null);
  const [occupancyPeriod, setOccupancyPeriod] = useState('Today');
  const [revenuePeriod, setRevenuePeriod] = useState('Today');

  // Only ever fetch a module's data when the tenant actually has that module — calling
  // hotel/restaurant routes for a tenant without that module would just 403 pointlessly.
  useEffect(() => {
    if (hasHotel) {
      dispatch(fetchRooms());
      dispatch(fetchBookings({}));
    }
    if (hasRestaurant) {
      dispatch(fetchRestaurantData());
      const todayStr = getLocalDateStr();
      fetchDashboardSummary({ dateFrom: todayStr, dateTo: todayStr })
        .then(setRestaurantSummary)
        .catch(() => {});
    }
  }, [dispatch, hasHotel, hasRestaurant]);

  const today10 = useMemo(() => getLocalDateStr(), []);

  // ── Hotel: room occupancy ──────────────────────────────────────────────────
  const roomCounts = useMemo(() => {
    const c = {
      total: rooms.length,
      vacant: 0,
      occupied: 0,
      billPrinted: 0,
      splitPending: 0,
      dirty: 0,
      checkout: 0,
      maintenance: 0,
      blocked: 0,
      reserved: 0
    };
    rooms.forEach((r) => {
      const k = getRoomStatusKey(r);
      if (c[k] !== undefined) c[k] += 1;
    });
    return c;
  }, [rooms]);

  const totalRoomsCount = roomCounts.total;
  const occupiedRoomsCount = roomCounts.occupied + roomCounts.billPrinted + roomCounts.splitPending + roomCounts.checkout;
  // Includes 'reserved' rooms (a future booking held against a currently-empty room) — without
  // this they fell into none of the 4 buckets below, so occupied+available+dirty+maintenance
  // silently summed to less than the real total room count.
  const availableRoomsCount = roomCounts.vacant + roomCounts.reserved;
  const dirtyRoomsCount = roomCounts.dirty;
  const maintenanceRoomsCount = roomCounts.maintenance + roomCounts.blocked;
  const occupancyPct = totalRoomsCount > 0 ? Math.round((occupiedRoomsCount / totalRoomsCount) * 100) : 0;
  const donutSeries = [occupiedRoomsCount, availableRoomsCount, dirtyRoomsCount, maintenanceRoomsCount];

  const roomTypeBreakdown = useMemo(() => {
    const map = {};
    rooms.forEach((r) => {
      const name = r.roomCategory?.name || 'Other';
      if (!map[name]) map[name] = { occupied: 0, total: 0 };
      map[name].total += 1;
      if (OCCUPIED_STATUS_KEYS.includes(getRoomStatusKey(r))) map[name].occupied += 1;
    });
    const toneList = [HOTEL_TONE, '#60A5FA', '#1D4ED8', '#93C5FD', '#1E40AF'];
    return Object.entries(map).map(([label, v], i) => ({
      label,
      occupied: v.occupied,
      total: v.total,
      tone: toneList[i % toneList.length]
    }));
  }, [rooms]);

  // ── Hotel: today's arrivals/departures — same date-string filtering HotelDashboard.jsx
  // uses (its own dedicated today-arrivals/today-checkouts endpoints are still TODO stubs).
  const arrivalsToday = useMemo(
    () =>
      hotelBookings.filter(
        (b) => ['reservation', 'checkedIn'].includes(b.status) && b.arrivalDate && String(b.arrivalDate).slice(0, 10) === today10
      ),
    [hotelBookings, today10]
  );
  const departuresToday = useMemo(
    () =>
      hotelBookings.filter(
        (b) => ['checkedIn', 'checkedOut'].includes(b.status) && b.departureDate && String(b.departureDate).slice(0, 10) === today10
      ),
    [hotelBookings, today10]
  );
  const arrivedCount = arrivalsToday.filter((b) => b.status === 'checkedIn').length;
  const pendingDeparturesCount = departuresToday.filter((b) => b.status !== 'checkedOut').length;
  const checkinRing = arrivalsToday.length > 0 ? Math.round((arrivedCount / arrivalsToday.length) * 100) : 0;
  const checkoutRing =
    departuresToday.length > 0 ? Math.round(((departuresToday.length - pendingDeparturesCount) / departuresToday.length) * 100) : 0;

  const recentBookings = useMemo(
    () =>
      [...hotelBookings]
        .sort((a, b) => new Date(b.createdAt || b.arrivalDate || 0) - new Date(a.createdAt || a.arrivalDate || 0))
        .slice(0, 5)
        .map((b) => ({
          guest: b.guestName || '—',
          room:
            b.room?.roomNumber ||
            (b.linkedRooms || [])
              .map((r) => r.roomNumber)
              .filter(Boolean)
              .join(', ') ||
            '—',
          checkIn: b.arrivalDate
            ? new Date(b.arrivalDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
            : '—',
          status: bookingDisplayStatus(b.status)
        })),
    [hotelBookings]
  );

  // ── Restaurant: sales + live floor state ───────────────────────────────────
  const occupiedTablesCount = restaurantTables.filter((t) => t.status === 'Occupied').length;
  const totalTablesCount = restaurantTables.length;
  const tableOccupancyPct = totalTablesCount > 0 ? Math.round((occupiedTablesCount / totalTablesCount) * 100) : 0;

  const activeOrdersCount = useMemo(() => {
    const list = Array.isArray(restaurantOrders) ? restaurantOrders : Object.values(restaurantOrders || {});
    return list.filter((o) => o && !['completed', 'cancelled', 'settled'].includes(o.status)).length;
  }, [restaurantOrders]);

  const kotCountToday = Array.isArray(kitchenTickets) ? kitchenTickets.length : 0;
  const restaurantSalesToday = Number(restaurantSummary?.total?.amount) || 0;
  const restaurantBillsToday = Number(restaurantSummary?.total?.count) || 0;
  const avgOrderValueToday = restaurantBillsToday > 0 ? Math.round(restaurantSalesToday / restaurantBillsToday) : 0;

  const kpis = useMemo(
    () => [
      {
        label: 'Total Rooms',
        value: hasHotel ? String(totalRoomsCount) : '—',
        sub: hasHotel ? `Occupied ${occupiedRoomsCount} · Available ${availableRoomsCount}` : 'Hotel module not enabled',
        ring: hasHotel ? occupancyPct : 0,
        tone: HOTEL_TONE,
        icon: HomeWorkRoundedIcon
      },
      {
        label: "Today's Check-ins",
        value: hasHotel ? String(arrivalsToday.length) : '—',
        sub: hasHotel ? `${arrivedCount} arrived so far` : 'Hotel module not enabled',
        ring: hasHotel ? checkinRing : 0,
        tone: '#059669',
        icon: LoginRoundedIcon
      },
      {
        label: "Today's Check-outs",
        value: hasHotel ? String(departuresToday.length) : '—',
        sub: hasHotel ? `${pendingDeparturesCount} pending` : 'Hotel module not enabled',
        ring: hasHotel ? checkoutRing : 0,
        tone: '#DC2626',
        icon: LogoutRoundedIcon
      },
      {
        label: "Today's Restaurant Sales",
        value: hasRestaurant ? `₹${restaurantSalesToday.toLocaleString('en-IN')}` : '—',
        sub: hasRestaurant ? `${restaurantBillsToday} bills settled` : 'Restaurant module not enabled',
        // No natural "percentage of what" denominator exists for a sales total, so this ring
        // is intentionally left null — RingBadge below only renders when a KPI has a real one.
        ring: null,
        tone: RESTAURANT_TONE,
        icon: PaidRoundedIcon
      }
    ],
    [
      hasHotel,
      hasRestaurant,
      totalRoomsCount,
      occupiedRoomsCount,
      availableRoomsCount,
      occupancyPct,
      arrivalsToday.length,
      arrivedCount,
      checkinRing,
      departuresToday.length,
      pendingDeparturesCount,
      checkoutRing,
      restaurantSalesToday,
      restaurantBillsToday
    ]
  );

  const operations = useMemo(
    () => [
      {
        label: 'Check-ins',
        sub: 'Guests arriving today',
        value: arrivalsToday.length,
        tag: `${arrivedCount} arrived`,
        tone: '#2563EB',
        icon: LoginRoundedIcon
      },
      {
        label: 'Check-outs',
        sub: 'Guests departing today',
        value: departuresToday.length,
        tag: `${pendingDeparturesCount} pending`,
        tone: '#059669',
        icon: LogoutRoundedIcon
      },
      {
        label: 'Rooms to clean',
        sub: 'Pending housekeeping',
        value: dirtyRoomsCount,
        tag: dirtyRoomsCount > 0 ? 'Pending' : 'Clear',
        tone: '#F59E0B',
        icon: CleaningServicesRoundedIcon
      },
      {
        label: 'Pending settlements',
        sub: 'Bill printed, not yet paid',
        value: roomCounts.billPrinted,
        tag: roomCounts.billPrinted > 0 ? 'Due' : 'Clear',
        tone: '#DC2626',
        icon: PaymentsRoundedIcon
      },
      {
        label: 'Maintenance requests',
        sub: 'Rooms under maintenance',
        value: maintenanceRoomsCount,
        tag: maintenanceRoomsCount > 0 ? 'High' : 'None',
        tone: '#7C3AED',
        icon: BuildRoundedIcon
      }
    ],
    [
      arrivalsToday.length,
      arrivedCount,
      departuresToday.length,
      pendingDeparturesCount,
      dirtyRoomsCount,
      roomCounts.billPrinted,
      maintenanceRoomsCount
    ]
  );

  return (
    <Box sx={{ bgcolor: '#F5F7FA', width: '100%', p: { xs: 0, md: 0 } }}>
      <Stack spacing={2.5}>
        {/* HERO */}
        <Box
          sx={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '20px',
            p: { xs: 2.5, sm: 3.5 },
            color: '#fff',
            background: 'linear-gradient(120deg, #0F2A4A 0%, #163A63 55%, #2F80ED 130%)',
            boxShadow: '0 14px 30px -12px rgba(15,42,74,0.5)'
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              top: -70,
              right: -50,
              width: 260,
              height: 260,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(96,165,250,0.35) 0%, rgba(96,165,250,0) 70%)',
              pointerEvents: 'none'
            }}
          />
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} justifyContent="space-between" alignItems={{ md: 'stretch' }}>
            <Box sx={{ position: 'relative', maxWidth: 460 }}>
              <Typography sx={{ fontSize: '0.85rem', opacity: 0.85, mb: 0.5 }}>Good Morning, {user?.name || 'Admin'}! ☀️</Typography>
              <Typography sx={{ fontSize: { xs: '1.5rem', sm: '1.9rem' }, fontWeight: 800, mb: 1 }}>
                Welcome to Your Hospitality Dashboard
              </Typography>
              <Fade in={quoteVisible} timeout={300}>
                <Stack
                  direction="row"
                  spacing={0.75}
                  alignItems="flex-start"
                  sx={{
                    minHeight: '1.4em',
                    transform: quoteVisible ? 'translateY(0)' : 'translateY(6px)',
                    transition: 'transform 300ms ease'
                  }}
                >
                  <AutoAwesomeRoundedIcon
                    sx={{
                      fontSize: 15,
                      mt: '2px',
                      flexShrink: 0,
                      color: '#FFD166',
                      animation: 'dashboardQuoteSparkle 2.4s ease-in-out infinite',
                      '@keyframes dashboardQuoteSparkle': {
                        '0%, 100%': { opacity: 0.55, transform: 'scale(0.9)' },
                        '50%': { opacity: 1, transform: 'scale(1.08)' }
                      }
                    }}
                  />
                  <Typography sx={{ color: '#FFD166', fontWeight: 600, fontSize: '0.9rem', letterSpacing: 0.2 }}>
                    {DASHBOARD_QUOTES[quoteIndex]}
                  </Typography>
                </Stack>
              </Fade>
            </Box>

            {/* Decorative resort panel (2026-11-07) — shows the tenant's own uploaded photo
                (printConfig.dashboardBannerImage) once set; falls back to the original abstract
                illustration (no licensed photo asset) otherwise. Upload/remove gated by the
                "dashboard-branding" access-control key. */}
            <Box
              ref={bannerPanelRef}
              onMouseDown={handleBannerPointerDown}
              onMouseMove={handleBannerPointerMove}
              onMouseUp={handleBannerPointerUp}
              onMouseLeave={handleBannerPointerUp}
              sx={{
                position: 'relative',
                flex: 1,
                minHeight: 120,
                borderRadius: '16px',
                overflow: 'hidden',
                display: { xs: 'none', md: 'block' },
                cursor: adjustingBanner ? 'crosshair' : 'default',
                ...(printConfig?.dashboardBannerImage
                  ? {
                      backgroundImage: `url(${printConfig.dashboardBannerImage})`,
                      backgroundSize: 'cover',
                      backgroundPosition: adjustingBanner
                        ? `${draftBannerPosition.x}% ${draftBannerPosition.y}%`
                        : `${parsedBannerPosition.x}% ${parsedBannerPosition.y}%`
                    }
                  : { background: 'linear-gradient(160deg, #1E3A5F 0%, #2F80ED 60%, #60A5FA 130%)' })
              }}
            >
              {!printConfig?.dashboardBannerImage && (
                <>
                  <Box
                    sx={{
                      position: 'absolute',
                      bottom: -30,
                      left: -20,
                      width: 180,
                      height: 90,
                      borderRadius: '50%',
                      bgcolor: 'rgba(255,255,255,0.1)'
                    }}
                  />
                  <Box
                    sx={{
                      position: 'absolute',
                      bottom: 10,
                      right: 30,
                      width: 60,
                      height: 60,
                      borderRadius: '50%',
                      bgcolor: 'rgba(255,255,255,0.85)',
                      boxShadow: '0 0 30px 6px rgba(255,255,255,0.3)'
                    }}
                  />
                </>
              )}
              {weather && (
                <Stack
                  direction="row"
                  spacing={0.75}
                  alignItems="center"
                  sx={{
                    position: 'absolute',
                    top: 12,
                    right: 12,
                    bgcolor: 'rgba(15,23,42,0.35)',
                    borderRadius: '999px',
                    px: 1.25,
                    py: 0.5
                  }}
                >
                  {(() => {
                    const WeatherIcon = {
                      clear: WbSunnyRoundedIcon,
                      rain: OpacityRoundedIcon,
                      snow: AcUnitRoundedIcon,
                      storm: ThunderstormRoundedIcon,
                    }[weather.condition] || WbCloudyRoundedIcon;
                    return <WeatherIcon sx={{ fontSize: 16 }} />;
                  })()}
                  <Box>
                    <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, lineHeight: 1 }}>
                      {weather.tempC}°C
                    </Typography>
                    {weather.city && (
                      <Stack direction="row" spacing={0.25} alignItems="center">
                        <LocationOnRoundedIcon sx={{ fontSize: 9, opacity: 0.8 }} />
                        <Typography sx={{ fontSize: '0.55rem', opacity: 0.8 }}>{weather.city}</Typography>
                      </Stack>
                    )}
                  </Box>
                </Stack>
              )}

              {adjustingBanner && (
                <>
                  {/* Focal-point crosshair — follows the pointer while dragging, so it's clear
                      what's being set (click-to-center UX, same as a cover-photo focal picker). */}
                  <Box
                    sx={{
                      position: 'absolute',
                      top: `${draftBannerPosition.y}%`,
                      left: `${draftBannerPosition.x}%`,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      border: '2px solid #fff',
                      boxShadow: '0 0 0 2px rgba(0,0,0,0.4)',
                      transform: 'translate(-50%, -50%)',
                      pointerEvents: 'none'
                    }}
                  />
                  <Typography
                    sx={{
                      position: 'absolute',
                      top: 10,
                      left: 12,
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: '#fff',
                      bgcolor: 'rgba(15,23,42,0.45)',
                      borderRadius: '999px',
                      px: 1,
                      py: 0.25
                    }}
                  >
                    Click/drag the photo to set the focus point
                  </Typography>
                </>
              )}

              {canEditDashboardBanner && (
                <Stack
                  direction="row"
                  spacing={0.75}
                  onMouseDown={(e) => e.stopPropagation()}
                  sx={{ position: 'absolute', bottom: 10, left: 12 }}
                >
                  {adjustingBanner ? (
                    <>
                      <Tooltip title="Save position">
                        <IconButton
                          size="small"
                          disabled={savingBannerPosition}
                          onClick={handleSaveBannerPosition}
                          sx={{
                            bgcolor: 'rgba(5,150,105,0.75)',
                            color: '#fff',
                            '&:hover': { bgcolor: 'rgba(5,150,105,0.9)' }
                          }}
                        >
                          {savingBannerPosition ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <CheckRoundedIcon sx={{ fontSize: 16 }} />}
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Cancel">
                        <IconButton
                          size="small"
                          disabled={savingBannerPosition}
                          onClick={handleCancelAdjustBanner}
                          sx={{
                            bgcolor: 'rgba(15,23,42,0.45)',
                            color: '#fff',
                            '&:hover': { bgcolor: 'rgba(15,23,42,0.65)' }
                          }}
                        >
                          <CloseRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </>
                  ) : (
                    <>
                      <input
                        ref={bannerFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        hidden
                        onChange={handleBannerFileChange}
                      />
                      <Tooltip title={printConfig?.dashboardBannerImage ? 'Replace photo' : 'Add a custom photo'}>
                        <IconButton
                          size="small"
                          disabled={bannerUploading}
                          onClick={() => bannerFileInputRef.current?.click()}
                          sx={{
                            bgcolor: 'rgba(15,23,42,0.45)',
                            color: '#fff',
                            '&:hover': { bgcolor: 'rgba(15,23,42,0.65)' }
                          }}
                        >
                          {bannerUploading ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <AddPhotoAlternateRoundedIcon sx={{ fontSize: 16 }} />}
                        </IconButton>
                      </Tooltip>
                      {printConfig?.dashboardBannerImage && (
                        <>
                          <Tooltip title="Adjust photo position">
                            <IconButton
                              size="small"
                              disabled={bannerUploading}
                              onClick={handleStartAdjustBanner}
                              sx={{
                                bgcolor: 'rgba(15,23,42,0.45)',
                                color: '#fff',
                                '&:hover': { bgcolor: 'rgba(15,23,42,0.65)' }
                              }}
                            >
                              <OpenWithRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Remove photo">
                            <IconButton
                              size="small"
                              disabled={bannerUploading}
                              onClick={handleRemoveBanner}
                              sx={{
                                bgcolor: 'rgba(15,23,42,0.45)',
                                color: '#fff',
                                '&:hover': { bgcolor: 'rgba(185,28,28,0.75)' }
                              }}
                            >
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        </>
                      )}
                    </>
                  )}
                </Stack>
              )}
            </Box>
          </Stack>
        </Box>

        {/* KPI ROW */}
        <Grid container spacing={2}>
          {kpis.map((kpi) => (
            <Grid key={kpi.label} size={{ xs: 12, sm: 6, lg: 3 }}>
              <SectionCard>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                  <Box
                    sx={{
                      width: 38,
                      height: 38,
                      borderRadius: '10px',
                      bgcolor: alpha(kpi.tone, 0.12),
                      display: 'grid',
                      placeItems: 'center'
                    }}
                  >
                    <kpi.icon sx={{ fontSize: 19, color: kpi.tone }} />
                  </Box>
                  {kpi.ring != null && <RingBadge value={kpi.ring} tone={kpi.tone} />}
                </Stack>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, display: 'block', mt: 1.25 }}>
                  {kpi.label.toUpperCase()}
                </Typography>
                <Typography sx={{ fontSize: '1.55rem', fontWeight: 800, color: '#101828', lineHeight: 1.2 }}>{kpi.value}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {kpi.sub}
                </Typography>
              </SectionCard>
            </Grid>
          ))}
        </Grid>

        {/* ROW 1: Occupancy / Operations / Quick Actions */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle
                icon={HomeWorkRoundedIcon}
                tone={HOTEL_TONE}
                title="Occupancy Overview"
                live
                tabs={{
                  options: ['Today', '7 Days', '30 Days'],
                  disabledOptions: ['7 Days', '30 Days'],
                  value: occupancyPeriod,
                  onChange: setOccupancyPeriod
                }}
              />
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 130, flexShrink: 0 }}>
                  <Chart
                    options={{
                      chart: { toolbar: { show: false } },
                      labels: ['Occupied', 'Available', 'Dirty', 'Maintenance'],
                      colors: [HOTEL_TONE, '#22C55E', '#F59E0B', '#DC2626'],
                      legend: { show: false },
                      dataLabels: { enabled: false },
                      plotOptions: { pie: { donut: { size: '68%' } } }
                    }}
                    series={donutSeries}
                    type="donut"
                    height={130}
                  />
                </Box>
                <Stack spacing={0.75} sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: '1.4rem', fontWeight: 800, color: '#101828' }}>{occupancyPct}%</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Total Occupancy
                  </Typography>
                  {[
                    { label: 'Occupied Rooms', value: occupiedRoomsCount, tone: HOTEL_TONE },
                    { label: 'Available Rooms', value: availableRoomsCount, tone: '#22C55E' },
                    { label: 'Dirty Rooms', value: dirtyRoomsCount, tone: '#F59E0B' },
                    { label: 'Maintenance', value: maintenanceRoomsCount, tone: '#DC2626' }
                  ].map((row) => (
                    <Stack key={row.label} direction="row" spacing={0.75} alignItems="center">
                      <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: row.tone, flexShrink: 0 }} />
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        {row.label} · {row.value}
                        {totalRoomsCount > 0 ? ` · ${Math.round((row.value / totalRoomsCount) * 100)}%` : ''}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </Stack>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle title="Today's Operations" action="View All" live />
              <Stack spacing={1.25}>
                {operations.map((op) => (
                  <Stack key={op.label} direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          width: 30,
                          height: 30,
                          borderRadius: '9px',
                          bgcolor: alpha(op.tone, 0.12),
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        <op.icon sx={{ fontSize: 15, color: op.tone }} />
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ color: '#101828', lineHeight: 1.2 }}>
                          {op.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {op.sub}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                      <Typography sx={{ fontWeight: 800, color: '#101828' }}>{op.value}</Typography>
                      <Chip
                        label={op.tag}
                        size="small"
                        sx={{ bgcolor: alpha(op.tone, 0.12), color: op.tone, fontWeight: 700, height: 20, fontSize: '0.65rem' }}
                      />
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle title="Quick Actions" action="More" />
              <Grid container spacing={1.25}>
                {quickActions.map((action) => (
                  <Grid key={action.label} size={4}>
                    <Stack
                      spacing={0.75}
                      alignItems="center"
                      justifyContent="center"
                      sx={{
                        borderRadius: '14px',
                        bgcolor: action.tone,
                        color: '#fff',
                        py: 1.5,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease-in-out',
                        '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 8px 18px -6px ${alpha(action.tone, 0.6)}` }
                      }}
                    >
                      <action.icon sx={{ fontSize: 20 }} />
                      <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, textAlign: 'center', lineHeight: 1.15 }}>
                        {action.label}
                      </Typography>
                    </Stack>
                  </Grid>
                ))}
              </Grid>
            </SectionCard>
          </Grid>
        </Grid>

        {/* ROW 2: Revenue / Room Status / Live Status */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle
                title="Revenue Overview"
                sample
                tabs={{
                  options: ['Today', 'This Week', 'This Month'],
                  disabledOptions: ['This Week', 'This Month'],
                  value: revenuePeriod,
                  onChange: setRevenuePeriod
                }}
              />
              <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                {[
                  { label: 'Total Revenue', value: '₹1,24,560' },
                  { label: 'ADR', value: '₹6,230' },
                  { label: 'RevPAR', value: '₹4,850' },
                  { label: 'Occupancy Revenue', value: '₹1,05,420' }
                ].map((m) => (
                  <Box key={m.label} sx={{ minWidth: 90 }}>
                    <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#101828', lineHeight: 1.2 }}>{m.value}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {m.label}
                    </Typography>
                  </Box>
                ))}
              </Stack>
              <Chart
                options={{
                  chart: { toolbar: { show: false } },
                  stroke: { curve: 'smooth', width: 2.5 },
                  colors: ['#7C3AED', '#E2E8F0'],
                  dataLabels: { enabled: false },
                  xaxis: { categories: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], labels: { style: { fontSize: '10px' } } },
                  yaxis: { show: false },
                  grid: { show: false },
                  legend: { show: false }
                }}
                series={[
                  { name: 'This period', data: [82000, 95000, 88000, 110000, 102000, 118000, 124560] },
                  { name: 'Previous period', data: [76000, 84000, 90000, 92000, 96000, 100000, 108000] }
                ]}
                type="area"
                height={140}
              />
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle title="Room Status" live />
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
                <Box sx={{ width: 76, flexShrink: 0 }}>
                  <Chart
                    options={{
                      chart: { toolbar: { show: false } },
                      labels: ['Occupied', 'Available', 'Dirty', 'Maintenance'],
                      colors: [HOTEL_TONE, '#22C55E', '#F59E0B', '#DC2626'],
                      legend: { show: false },
                      dataLabels: { enabled: false },
                      plotOptions: { pie: { donut: { size: '65%' } } }
                    }}
                    series={donutSeries}
                    type="donut"
                    height={76}
                  />
                </Box>
                <Stack spacing={0.4} sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#101828' }}>{occupancyPct}% Occupied</Typography>
                  {[
                    { label: 'Occupied', value: occupiedRoomsCount, tone: HOTEL_TONE },
                    { label: 'Available', value: availableRoomsCount, tone: '#22C55E' },
                    { label: 'Dirty', value: dirtyRoomsCount, tone: '#F59E0B' },
                    { label: 'Maintenance', value: maintenanceRoomsCount, tone: '#DC2626' }
                  ].map((row) => (
                    <Stack key={row.label} direction="row" spacing={0.6} alignItems="center">
                      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: row.tone, flexShrink: 0 }} />
                      <Typography variant="caption" sx={{ color: '#475569' }}>
                        {row.label} · {row.value}
                        {totalRoomsCount > 0 ? ` · ${Math.round((row.value / totalRoomsCount) * 100)}%` : ''}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </Stack>
              <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748B', display: 'block', mb: 1 }}>
                ROOM TYPE
              </Typography>
              <Stack spacing={1.5}>
                {roomTypeBreakdown.length === 0 && hotelDataLoading && (
                  <Box sx={{ textAlign: 'center', py: 1 }}>
                    <CircularProgress size={20} sx={{ color: '#CBD5E1' }} />
                  </Box>
                )}
                {roomTypeBreakdown.length === 0 && !hotelDataLoading && (
                  <Typography variant="caption" color="text.secondary">
                    No rooms configured yet.
                  </Typography>
                )}
                {roomTypeBreakdown.map((rt) => (
                  <Box key={rt.label}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="body2" sx={{ color: '#101828' }}>
                        {rt.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {rt.occupied}/{rt.total}
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={rt.total > 0 ? (rt.occupied / rt.total) * 100 : 0}
                      sx={{
                        height: 8,
                        borderRadius: '999px',
                        bgcolor: '#EEF2F6',
                        '& .MuiLinearProgress-bar': { bgcolor: rt.tone, borderRadius: '999px' }
                      }}
                    />
                  </Box>
                ))}
              </Stack>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, lg: 4 }}>
            <SectionCard>
              <SectionTitle title="Live Status" action="View All" />
              <Stack spacing={2}>
                {[
                  {
                    label: 'Hotel',
                    value: `${occupiedRoomsCount} / ${totalRoomsCount} rooms occupied`,
                    pct: occupancyPct,
                    tone: HOTEL_TONE,
                    icon: HomeWorkRoundedIcon
                  },
                  {
                    label: 'Restaurant',
                    value: `${occupiedTablesCount} / ${totalTablesCount} tables occupied`,
                    pct: tableOccupancyPct,
                    tone: RESTAURANT_TONE,
                    icon: RestaurantRoundedIcon
                  },
                  { label: 'Banquet', value: '2 / 5 events today (sample)', pct: 40, tone: BANQUET_TONE, icon: CelebrationRoundedIcon }
                ].map((row) => (
                  <Box key={row.label}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                      <row.icon sx={{ fontSize: 16, color: row.tone }} />
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#101828' }}>
                        {row.label}
                      </Typography>
                      <Typography variant="caption" sx={{ ml: 'auto', color: row.tone, fontWeight: 700 }}>
                        {row.pct}%
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={row.pct}
                      sx={{
                        height: 8,
                        borderRadius: '999px',
                        bgcolor: alpha(row.tone, 0.14),
                        mb: 0.5,
                        '& .MuiLinearProgress-bar': { bgcolor: row.tone, borderRadius: '999px' }
                      }}
                    />
                    <Typography variant="caption" color="text.secondary">
                      {row.value}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </SectionCard>
          </Grid>
        </Grid>

        {/* ROW 3: Recent Bookings / Restaurant & Banquet Insights */}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 6 }}>
            <SectionCard>
              <SectionTitle title="Recent Bookings" action="View All" live />
              <Stack spacing={1}>
                {recentBookings.length === 0 && hotelDataLoading && (
                  <Box sx={{ textAlign: 'center', py: 1 }}>
                    <CircularProgress size={20} sx={{ color: '#CBD5E1' }} />
                  </Box>
                )}
                {recentBookings.length === 0 && !hotelDataLoading && (
                  <Typography variant="body2" color="text.secondary">
                    No bookings yet.
                  </Typography>
                )}
                {recentBookings.map((b, i) => (
                  <Stack
                    key={`${b.guest}-${i}`}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ py: 1, borderBottom: '1px solid #F1F5F9' }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#101828' }}>
                        {b.guest}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Room {b.room} · {b.checkIn}
                      </Typography>
                    </Box>
                    <Chip
                      label={b.status}
                      size="small"
                      sx={{
                        bgcolor: alpha(bookingStatusTone[b.status] || '#64748B', 0.12),
                        color: bookingStatusTone[b.status] || '#64748B',
                        fontWeight: 700
                      }}
                    />
                  </Stack>
                ))}
              </Stack>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SectionCard>
              <SectionTitle icon={RestaurantRoundedIcon} tone={RESTAURANT_TONE} title="Restaurant Insights" live />
              <Stack spacing={1.25}>
                {[
                  { label: "Today's Sales", value: `₹${restaurantSalesToday.toLocaleString('en-IN')}`, icon: PaidRoundedIcon },
                  { label: 'Active Orders', value: String(activeOrdersCount), icon: ReceiptLongRoundedIcon },
                  { label: 'Kitchen Tickets', value: String(kotCountToday), icon: LocalFireDepartmentRoundedIcon },
                  { label: 'Avg Order Value', value: `₹${avgOrderValueToday.toLocaleString('en-IN')}`, icon: RequestQuoteRoundedIcon },
                  { label: 'Table Occupancy', value: `${occupiedTablesCount}/${totalTablesCount}`, icon: TableRestaurantRoundedIcon }
                ].map((row) => (
                  <Stack key={row.label} direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={1} alignItems="center">
                      <row.icon sx={{ fontSize: 15, color: RESTAURANT_TONE }} />
                      <Typography variant="body2" color="text.secondary">
                        {row.label}
                      </Typography>
                    </Stack>
                    <Typography sx={{ fontWeight: 700, color: '#101828' }}>{row.value}</Typography>
                  </Stack>
                ))}
              </Stack>
            </SectionCard>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <SectionCard>
              <SectionTitle icon={CelebrationRoundedIcon} tone={BANQUET_TONE} title="Banquet Insights" sample />
              <Stack spacing={1.25}>
                {[
                  { label: "Today's Events", value: '2', icon: EventAvailableRoundedIcon },
                  { label: 'Upcoming Events', value: '5', icon: EventAvailableRoundedIcon },
                  { label: 'Hall Utilization', value: '40%', icon: HomeWorkRoundedIcon },
                  { label: 'Confirmed Bookings', value: '7', icon: HowToRegRoundedIcon },
                  { label: 'Pending Quotations', value: '3', icon: DescriptionRoundedIcon },
                  { label: 'Event Revenue', value: '₹17,000', icon: PaidRoundedIcon }
                ].map((row) => (
                  <Stack key={row.label} direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={1} alignItems="center">
                      <row.icon sx={{ fontSize: 15, color: BANQUET_TONE }} />
                      <Typography variant="body2" color="text.secondary">
                        {row.label}
                      </Typography>
                    </Stack>
                    <Typography sx={{ fontWeight: 700, color: '#101828' }}>{row.value}</Typography>
                  </Stack>
                ))}
              </Stack>
            </SectionCard>
          </Grid>
        </Grid>

        {/* FOOTER BANNER */}
        <Box
          sx={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '16px',
            p: { xs: 2, sm: 2.5 },
            background: 'linear-gradient(90deg, #0F2A4A 0%, #163A63 100%)',
            color: '#fff'
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              bottom: -20,
              left: '30%',
              width: 220,
              height: 60,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(96,165,250,0.18) 0%, rgba(96,165,250,0) 70%)',
              pointerEvents: 'none'
            }}
          />
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ sm: 'center' }}
            justifyContent="space-between"
            sx={{ position: 'relative' }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: '10px',
                  bgcolor: 'rgba(255,255,255,0.14)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <HomeWorkRoundedIcon sx={{ fontSize: 18 }} />
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 800 }}>Happy Guests. Higher Revenue.</Typography>
                <Typography variant="caption" sx={{ opacity: 0.75 }}>
                  Efficient room management, seamless check-ins, and better guest experiences — all in one place.
                </Typography>
              </Box>
            </Stack>
            <ArrowCircleRightRoundedIcon sx={{ fontSize: 30, opacity: 0.85, flexShrink: 0, cursor: 'pointer' }} />
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
