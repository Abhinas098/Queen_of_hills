import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import LocalDiningRoundedIcon from '@mui/icons-material/LocalDiningRounded';
import LunchDiningRoundedIcon from '@mui/icons-material/LunchDiningRounded';
import PhoneAndroidRoundedIcon from '@mui/icons-material/PhoneAndroidRounded';
import PointOfSaleRoundedIcon from '@mui/icons-material/PointOfSaleRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import EmojiEventsRoundedIcon from '@mui/icons-material/EmojiEventsRounded';

import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import MainCard from '../../ui-component/cards/MainCard';
import { fetchBillingRegister } from '../../api/restaurant';
import useAuth from '../../hooks/useAuth';

// ─── helpers ────────────────────────────────────────────────────────────────

// Local (IST) date string, not toISOString()'s UTC date — UTC trails IST by 5:30, so between
// midnight and ~5:30 am IST toISOString() still names YESTERDAY, silently filtering out every
// bill actually billed today (found live, 2026-11-20, agent.md — see Dashboard.jsx's own
// getLocalDateStr for the identical fix already applied there).
function todayISO() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function rupee(n) {
  return `Rs ${Number(n || 0).toLocaleString('en-IN')}`;
}

function greet() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const PAYMENT_META = {
  upi:   { label: 'UPI',   color: '#6366F1', icon: PhoneAndroidRoundedIcon },
  cash:  { label: 'Cash',  color: '#16A34A', icon: PointOfSaleRoundedIcon  },
  card:  { label: 'Card',  color: '#0284C7', icon: CreditCardRoundedIcon   },
  split: { label: 'Split', color: '#D97706', icon: ReceiptLongRoundedIcon  },
  btc:   { label: 'BTC',   color: '#94A3B8', icon: ReceiptLongRoundedIcon  },
};

const HOUR_LABELS = ['9', '10', '11', '12', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const HOUR_START  = 9;  // 9 AM

// ─── sub-components ──────────────────────────────────────────────────────────

function BigMetric({ accent, label, sub, value }) {
  return (
    <Box
      sx={{
        p: { xs: 2.5, md: 3 },
        borderRadius: 3.5,
        bgcolor: '#FFFFFF',
        border: '1px solid rgba(148,163,184,0.14)',
        boxShadow: '0 2px 12px rgba(15,23,42,0.05)',
        height: '100%',
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 10 }}>
        {label}
      </Typography>
      <Typography
        variant="h2"
        sx={{ mt: 0.75, mb: 0.5, fontWeight: 900, color: accent, lineHeight: 1, fontSize: { xs: 24, md: 28 } }}
      >
        {value}
      </Typography>
      <Typography variant="caption" color="text.secondary">{sub}</Typography>
    </Box>
  );
}

// ─── main ─────────────────────────────────────────────────────────────────────

export default function TakeAwayDashboard() {
  const navigate = useNavigate();
  const { printConfig } = useAuth();

  const [bills, setBills]     = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const today = todayISO();
      const data  = await fetchBillingRegister({ dateFrom: today, dateTo: today });
      setBills(Array.isArray(data) ? data : []);
    } catch {
      setBills([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // ── derived metrics ──────────────────────────────────────────────────────

  const totalRevenue = useMemo(() => bills.reduce((s, b) => s + Number(b.amount || 0), 0), [bills]);
  const orderCount   = bills.length;
  const avgOrder     = orderCount ? Math.round(totalRevenue / orderCount) : 0;

  // Payment breakdown
  const paymentBreakdown = useMemo(() => {
    const counts = {};
    bills.forEach((b) => {
      const method = (b.paymentMethod || 'cash').toLowerCase();
      counts[method] = (counts[method] || 0) + Number(b.amount || 0);
    });
    return Object.entries(counts)
      .map(([method, amount]) => ({
        method,
        amount,
        pct: totalRevenue ? Math.round((amount / totalRevenue) * 100) : 0,
        ...(PAYMENT_META[method] || { label: method, color: '#94A3B8', icon: ReceiptLongRoundedIcon }),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [bills, totalRevenue]);

  // Top items by quantity sold
  const topItems = useMemo(() => {
    const itemMap = {};
    bills.forEach((b) => {
      (b.items || []).forEach((item) => {
        const key  = item.name || item.itemId || 'Unknown';
        const prev = itemMap[key] || { name: key, qty: 0, revenue: 0 };
        itemMap[key] = {
          name:    key,
          qty:     prev.qty + Number(item.quantity || 1),
          revenue: prev.revenue + Number(item.lineTotal || (item.price || 0) * (item.quantity || 1)),
        };
      });
    });
    return Object.values(itemMap)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);
  }, [bills]);

  // Hourly order count — hours 9 AM to 9 PM
  const hourlyData = useMemo(() => {
    const slots = Array.from({ length: 13 }, (_, i) => ({ hour: HOUR_START + i, orders: 0, revenue: 0 }));
    bills.forEach((b) => {
      const h = new Date(b.createdAt || b.billDate || Date.now()).getHours();
      const idx = h - HOUR_START;
      if (idx >= 0 && idx < slots.length) {
        slots[idx].orders  += 1;
        slots[idx].revenue += Number(b.amount || 0);
      }
    });
    return slots;
  }, [bills]);

  const maxHourlyOrders = Math.max(...hourlyData.map((s) => s.orders), 1);
  const peakHour = hourlyData.reduce((best, s) => (s.orders > best.orders ? s : best), hourlyData[0]);

  const now = new Date();
  const dateLabel = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <Grid container spacing={3}>

      {/* ── HERO BANNER ──────────────────────────────────────────────────── */}
      <Grid size={12}>
        <Box
          sx={{
            p: { xs: 2.5, md: 3.5 },
            borderRadius: 4,
            background:
              'radial-gradient(ellipse at top right, rgba(245,158,11,0.22) 0%, transparent 55%), ' +
              'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
            color: '#FFFFFF',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* decorative circles */}
          <Box sx={{ position: 'absolute', top: -40, right: -40, width: 200, height: 200, borderRadius: '50%', bgcolor: 'rgba(245,158,11,0.08)', pointerEvents: 'none' }} />
          <Box sx={{ position: 'absolute', bottom: -60, right: 120, width: 160, height: 160, borderRadius: '50%', bgcolor: 'rgba(245,158,11,0.05)', pointerEvents: 'none' }} />

          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                <LunchDiningRoundedIcon sx={{ fontSize: 18, color: '#F59E0B' }} />
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.55)', fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', fontSize: 10 }}>
                  Take Away
                </Typography>
              </Stack>
              <Typography variant="h2" sx={{ color: '#FFFFFF', fontWeight: 900, mb: 0.25 }}>
                {greet()}{printConfig?.name ? `, ${printConfig.name}` : ''}
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.5)' }}>
                {dateLabel} — here's how your day is going
              </Typography>
            </Box>

            <Tooltip title="Refresh">
              <span>
                <IconButton
                  onClick={load}
                  disabled={loading}
                  size="small"
                  sx={{ color: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' } }}
                >
                  {loading ? <CircularProgress size={16} sx={{ color: '#F59E0B' }} /> : <RefreshRoundedIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
          </Stack>

          {/* ── 4 big numbers ── */}
          <Grid container spacing={2} sx={{ mt: 2 }}>
            {[
              {
                label: "Today's Revenue",
                value: rupee(totalRevenue),
                sub: `${orderCount} order${orderCount !== 1 ? 's' : ''} completed`,
                accent: '#34D399',
              },
              {
                label: 'Orders Today',
                value: orderCount,
                sub: 'Completed and billed',
                accent: '#60A5FA',
              },
              {
                label: 'Avg Order Value',
                value: rupee(avgOrder),
                sub: 'Per completed order',
                accent: '#F59E0B',
              },
              {
                label: 'Peak Hour',
                value: peakHour?.orders > 0
                  ? (() => { const h = peakHour.hour; return `${h > 12 ? h - 12 : h}${h >= 12 ? ' PM' : ' AM'}`; })()
                  : '—',
                sub: peakHour?.orders > 0 ? `${peakHour.orders} orders that hour` : 'No orders yet',
                accent: '#C084FC',
              },
            ].map((m) => (
              <Grid key={m.label} size={{ xs: 6, md: 3 }}>
                <Box
                  sx={{
                    p: { xs: 1.75, md: 2.25 },
                    borderRadius: 3,
                    bgcolor: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    backdropFilter: 'blur(8px)',
                  }}
                >
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', mb: 0.5 }}>
                    {m.label}
                  </Typography>
                  <Typography variant="h3" sx={{ color: m.accent, fontWeight: 900, mb: 0.25 }}>{m.value}</Typography>
                  <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)' }}>{m.sub}</Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Box>
      </Grid>

      {loading && (
        <Grid size={12}>
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <CircularProgress size={32} sx={{ color: '#F59E0B' }} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Loading today's data…</Typography>
          </Box>
        </Grid>
      )}

      {!loading && (
        <>
          {/* ── PAYMENT BREAKDOWN ── */}
          <Grid size={{ xs: 12, md: 5 }}>
            <MainCard title="Payment Breakdown" border boxShadow sx={{ bgcolor: '#FFFFFF', height: '100%' }}>
              {paymentBreakdown.length === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                  <Typography variant="body2" color="text.secondary">No completed orders today yet.</Typography>
                </Box>
              ) : (
                <Stack spacing={2.5}>
                  {paymentBreakdown.map((p) => {
                    const Icon = p.icon;
                    return (
                      <Box key={p.method}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                          <Stack direction="row" spacing={1.25} alignItems="center">
                            <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: `${p.color}18`, color: p.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Icon sx={{ fontSize: 18 }} />
                            </Box>
                            <Box>
                              <Typography variant="subtitle2">{p.label}</Typography>
                              <Typography variant="caption" color="text.secondary">{rupee(p.amount)}</Typography>
                            </Box>
                          </Stack>
                          <Typography variant="h4" sx={{ fontWeight: 900, color: p.color }}>{p.pct}%</Typography>
                        </Stack>
                        <Box sx={{ height: 10, borderRadius: 999, bgcolor: 'rgba(148,163,184,0.12)', overflow: 'hidden' }}>
                          <Box sx={{ height: '100%', width: `${p.pct}%`, borderRadius: 999, bgcolor: p.color, transition: 'width 0.5s ease' }} />
                        </Box>
                      </Box>
                    );
                  })}

                  <Divider />
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Total collected</Typography>
                    <Typography variant="subtitle1" fontWeight={900}>{rupee(totalRevenue)}</Typography>
                  </Stack>
                </Stack>
              )}
            </MainCard>
          </Grid>

          {/* ── HOURLY CHART ── */}
          <Grid size={{ xs: 12, md: 7 }}>
            <MainCard title="Orders by Hour" border boxShadow sx={{ bgcolor: '#FFFFFF', height: '100%' }}>
              {orderCount === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                  <Typography variant="body2" color="text.secondary">Orders will appear here as they come in.</Typography>
                </Box>
              ) : (
                <Box>
                  <Stack direction="row" alignItems="flex-end" spacing={0.75} sx={{ height: 140, px: 0.5 }}>
                    {hourlyData.map((slot) => {
                      const pct     = slot.orders / maxHourlyOrders;
                      const barH    = Math.max(pct * 120, slot.orders > 0 ? 8 : 2);
                      const isPeak  = slot.orders === peakHour.orders && slot.orders > 0;
                      const label   = (() => { const h = slot.hour; return `${h > 12 ? h - 12 : h}${h >= 12 ? 'p' : 'a'}`; })();
                      return (
                        <Tooltip
                          key={slot.hour}
                          title={`${slot.orders} order${slot.orders !== 1 ? 's' : ''} · ${rupee(slot.revenue)}`}
                          placement="top"
                        >
                          <Stack alignItems="center" spacing={0.5} sx={{ flex: 1, cursor: 'default' }}>
                            {slot.orders > 0 && (
                              <Typography variant="caption" sx={{ fontSize: 9, color: isPeak ? '#F59E0B' : '#94A3B8', fontWeight: isPeak ? 800 : 400 }}>
                                {slot.orders}
                              </Typography>
                            )}
                            <Box
                              sx={{
                                width: '100%',
                                height: barH,
                                borderRadius: '4px 4px 0 0',
                                bgcolor: isPeak ? '#F59E0B' : slot.orders > 0 ? 'rgba(245,158,11,0.35)' : 'rgba(148,163,184,0.1)',
                                transition: 'height 0.4s ease',
                              }}
                            />
                            <Typography variant="caption" sx={{ fontSize: 9, color: '#94A3B8', lineHeight: 1 }}>{label}</Typography>
                          </Stack>
                        </Tooltip>
                      );
                    })}
                  </Stack>

                  <Divider sx={{ my: 2 }} />

                  <Stack direction="row" spacing={2} justifyContent="center">
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Box sx={{ width: 10, height: 10, borderRadius: 1, bgcolor: '#F59E0B' }} />
                      <Typography variant="caption" color="text.secondary">Peak hour</Typography>
                    </Stack>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Box sx={{ width: 10, height: 10, borderRadius: 1, bgcolor: 'rgba(245,158,11,0.35)' }} />
                      <Typography variant="caption" color="text.secondary">Orders received</Typography>
                    </Stack>
                  </Stack>
                </Box>
              )}
            </MainCard>
          </Grid>

          {/* ── TOP SELLING ITEMS ── */}
          <Grid size={12}>
            <MainCard
              title="Top Selling Items Today"
              secondary={
                orderCount > 0
                  ? <Chip label={`${topItems.reduce((s, i) => s + i.qty, 0)} items sold`} size="small" sx={{ fontWeight: 700, bgcolor: 'rgba(245,158,11,0.1)', color: '#B45309' }} />
                  : null
              }
              border
              boxShadow
              sx={{ bgcolor: '#FFFFFF' }}
            >
              {topItems.length === 0 ? (
                <Box sx={{ py: 5, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                  <LocalDiningRoundedIcon sx={{ fontSize: 36, color: 'rgba(148,163,184,0.35)', mb: 1 }} />
                  <Typography variant="body2" color="text.secondary">Complete some orders to see which items are selling.</Typography>
                </Box>
              ) : (
                <Grid container spacing={1.5}>
                  {topItems.map((item, i) => {
                    const pct    = Math.round((item.qty / (topItems[0]?.qty || 1)) * 100);
                    const colors = ['#F59E0B', '#EF4444', '#8B5CF6', '#0EA5E9', '#10B981', '#EC4899', '#F97316', '#6366F1'];
                    const color  = colors[i % colors.length];
                    const medals = ['🥇', '🥈', '🥉'];
                    return (
                      <Grid key={item.name} size={{ xs: 12, sm: 6, xl: 3 }}>
                        <Box
                          sx={{
                            p: 2,
                            borderRadius: 3,
                            border: `1.5px solid ${i < 3 ? `${color}28` : 'rgba(148,163,184,0.14)'}`,
                            bgcolor: i === 0 ? 'rgba(245,158,11,0.04)' : '#FCFCFD',
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 1.25 }}>
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Avatar sx={{ width: 34, height: 34, bgcolor: `${color}18`, color, borderRadius: 1.5, fontSize: 14 }}>
                                {i < 3 ? medals[i] : <LocalDiningRoundedIcon sx={{ fontSize: 16 }} />}
                              </Avatar>
                              <Box>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.2 }}>{item.name}</Typography>
                                <Typography variant="caption" color="text.secondary">{rupee(item.revenue)}</Typography>
                              </Box>
                            </Stack>
                            <Chip
                              label={`×${item.qty}`}
                              size="small"
                              sx={{ fontWeight: 900, bgcolor: `${color}14`, color, fontSize: 12, height: 24 }}
                            />
                          </Stack>
                          <Box sx={{ height: 5, borderRadius: 999, bgcolor: 'rgba(148,163,184,0.12)', overflow: 'hidden' }}>
                            <Box sx={{ height: '100%', width: `${pct}%`, borderRadius: 999, bgcolor: color, transition: 'width 0.5s ease' }} />
                          </Box>
                        </Box>
                      </Grid>
                    );
                  })}
                </Grid>
              )}
            </MainCard>
          </Grid>

          {/* ── BOTTOM ROW ── */}
          <Grid size={{ xs: 12, md: 6 }}>
            <MainCard title="Recent Orders" border boxShadow sx={{ bgcolor: '#FFFFFF' }}>
              {bills.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center', borderRadius: 3, border: '1px dashed rgba(148,163,184,0.24)' }}>
                  <Typography variant="body2" color="text.secondary">No orders billed today yet.</Typography>
                </Box>
              ) : (
                <Stack spacing={0}>
                  {[...bills].reverse().slice(0, 6).map((bill, i) => {
                    const method = (bill.paymentMethod || 'cash').toLowerCase();
                    const meta   = PAYMENT_META[method] || PAYMENT_META.cash;
                    const time   = bill.createdAt
                      ? new Date(bill.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                      : '—';
                    return (
                      <Box key={bill.id || bill._id || i}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 1.5 }}>
                          <Stack direction="row" spacing={1.5} alignItems="center">
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: meta.color, flexShrink: 0 }} />
                            <Box>
                              <Typography variant="subtitle2" fontWeight={700}>{bill.billNo || `#${String(i + 1).padStart(3, '0')}`}</Typography>
                              <Typography variant="caption" color="text.secondary">
                                {(bill.items || []).length} item{(bill.items || []).length !== 1 ? 's' : ''} · {time}
                              </Typography>
                            </Box>
                          </Stack>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Chip size="small" label={meta.label} sx={{ fontWeight: 700, bgcolor: `${meta.color}14`, color: meta.color, fontSize: 11, height: 22 }} />
                            <Typography variant="subtitle2" fontWeight={800}>{rupee(bill.amount)}</Typography>
                          </Stack>
                        </Stack>
                        {i < Math.min(bills.length, 6) - 1 && <Divider />}
                      </Box>
                    );
                  })}
                  {bills.length > 6 && (
                    <Box sx={{ pt: 1.5, textAlign: 'center' }}>
                      <Typography
                        variant="caption"
                        sx={{ color: '#F59E0B', fontWeight: 700, cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                        onClick={() => navigate('/report/billing-register')}
                      >
                        View all {bills.length} orders →
                      </Typography>
                    </Box>
                  )}
                </Stack>
              )}
            </MainCard>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={3}>
              {/* Quick summary card */}
              <MainCard border boxShadow sx={{ bgcolor: '#FFFFFF' }}>
                <Stack spacing={0}>
                  {[
                    {
                      label: 'First order',
                      value: bills.length
                        ? new Date([...bills].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0]?.createdAt)
                            .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                        : '—',
                    },
                    {
                      label: 'Last order',
                      value: bills.length
                        ? new Date([...bills].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]?.createdAt)
                            .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                        : '—',
                    },
                    {
                      label: 'Highest bill',
                      value: bills.length
                        ? rupee(Math.max(...bills.map((b) => Number(b.amount || 0))))
                        : '—',
                    },
                    {
                      label: 'Total items sold',
                      value: bills.reduce((s, b) => s + (b.items || []).reduce((q, i) => q + Number(i.quantity || 1), 0), 0) || '—',
                    },
                    {
                      label: 'Peak hour orders',
                      value: peakHour?.orders > 0 ? peakHour.orders : '—',
                    },
                  ].map((row, i, arr) => (
                    <Box key={row.label}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 1.5 }}>
                        <Typography variant="body2" color="text.secondary">{row.label}</Typography>
                        <Typography variant="subtitle2" fontWeight={800}>{row.value}</Typography>
                      </Stack>
                      {i < arr.length - 1 && <Divider />}
                    </Box>
                  ))}
                </Stack>
              </MainCard>

              {/* Go to reports CTA */}
              <Box
                sx={{
                  p: 2.5,
                  borderRadius: 3.5,
                  background: 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  cursor: 'pointer',
                  '&:hover': { opacity: 0.92 },
                }}
                onClick={() => navigate('/report/billing-register')}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#FFFFFF', mb: 0.25 }}>
                      Full Billing Report
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)' }}>
                      View all transactions, download, filter by date
                    </Typography>
                  </Box>
                  <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(245,158,11,0.18)', color: '#F59E0B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <TrendingUpRoundedIcon />
                  </Box>
                </Stack>
              </Box>
            </Stack>
          </Grid>

        </>
      )}

    </Grid>
  );
}
