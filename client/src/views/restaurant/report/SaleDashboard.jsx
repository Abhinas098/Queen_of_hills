import { useCallback, useEffect, useMemo, useState } from 'react';

import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CategoryRoundedIcon from '@mui/icons-material/CategoryRounded';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import DeliveryDiningRoundedIcon from '@mui/icons-material/DeliveryDiningRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import TakeoutDiningRoundedIcon from '@mui/icons-material/TakeoutDiningRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchDashboardSummary } from '../../../api/restaurant';
import { exportMultiSectionExcel } from '../../../utils/reportExport';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function rupee(n) {
  const v = Math.round(Number(n) || 0);
  return `₹${v.toLocaleString('en-IN')}`;
}

const ORDER_TYPE_META = {
  'dine-in': {
    label: 'Dine-In',
    color: '#16A34A',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    icon: <RestaurantRoundedIcon sx={{ fontSize: 20 }} />,
  },
  'bar': {
    label: 'Bar',
    color: '#7C3AED',
    bg: '#F5F3FF',
    border: '#DDD6FE',
    icon: <LocalBarRoundedIcon sx={{ fontSize: 20 }} />,
  },
  'take-away': {
    label: 'Take-Away',
    color: '#D97706',
    bg: '#FFFBEB',
    border: '#FDE68A',
    icon: <TakeoutDiningRoundedIcon sx={{ fontSize: 20 }} />,
  },
  'delivery': {
    label: 'Delivery',
    color: '#0891B2',
    bg: '#ECFEFF',
    border: '#A5F3FC',
    icon: <DeliveryDiningRoundedIcon sx={{ fontSize: 20 }} />,
  },
  'room-service': {
    label: 'Room Service',
    color: '#2563EB',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    icon: <RoomServiceRoundedIcon sx={{ fontSize: 20 }} />,
  },
};

export default function SaleDashboard() {
  const [summary, setSummary]     = useState(null);
  const [loading, setLoading]     = useState(false);
  const [exporting, setExporting] = useState(false);

  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDashboardSummary({ dateFrom, dateTo });
      setSummary(data || null);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const byOrderType = summary?.byOrderType || {};
  const byCategory  = summary?.byCategory  || {};
  const total       = summary?.total || { count: 0, amount: 0 };

  const categoryEntries = useMemo(() => {
    return Object.entries(byCategory).sort((a, b) => (b[1].amount || 0) - (a[1].amount || 0));
  }, [byCategory]);

  const orderTypeEntries = useMemo(() => {
    return Object.entries(byOrderType).sort((a, b) => (b[1].amount || 0) - (a[1].amount || 0));
  }, [byOrderType]);

  const quickPresets = [
    {
      label: 'Today',
      fn: () => {
        const d = new Date().toISOString().slice(0, 10);
        setDateFrom(d);
        setDateTo(d);
      },
    },
    {
      label: 'Yesterday',
      fn: () => {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        const ds = d.toISOString().slice(0, 10);
        setDateFrom(ds);
        setDateTo(ds);
      },
    },
    {
      label: 'This Month',
      fn: () => {
        const d = new Date();
        d.setDate(1);
        setDateFrom(d.toISOString().slice(0, 10));
        setDateTo(new Date().toISOString().slice(0, 10));
      },
    },
    {
      label: 'Last 30 Days',
      fn: () => {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        setDateFrom(d.toISOString().slice(0, 10));
        setDateTo(new Date().toISOString().slice(0, 10));
      },
    },
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportMultiSectionExcel({
        fileName: `Sale_Dashboard_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Sale Dashboard',
        title: 'Restaurant Sale Dashboard Summary',
        subtitle: `Date Range: ${dateFrom} to ${dateTo}`,
        sections: [
          {
            heading: 'Overall Sales Summary',
            columns: [
              { key: 'bills',   header: 'Total Invoices', align: 'center', width: 16 },
              { key: 'revenue', header: 'Total Revenue',  align: 'right',  width: 18 },
              { key: 'avg',     header: 'Avg Bill Value', align: 'right',  width: 16 },
            ],
            rows: [{
              bills: total.count,
              revenue: Number(total.amount || 0).toFixed(2),
              avg: total.count > 0 ? (total.amount / total.count).toFixed(2) : '0.00',
            }],
          },
          {
            heading: 'Revenue by Order Type',
            columns: [
              { key: 'type',   header: 'Order Type',     align: 'left',   width: 18 },
              { key: 'bills',  header: 'Bills Count',    align: 'center', width: 14 },
              { key: 'amount', header: 'Total Value (₹)',align: 'right',  width: 16 },
            ],
            rows: orderTypeEntries.map(([type, stat]) => ({
              type: (ORDER_TYPE_META[type] || { label: type }).label,
              bills: stat.count,
              amount: Number(stat.amount || 0).toFixed(2),
            })),
          },
          {
            heading: 'Revenue by Menu Category',
            columns: [
              { key: 'category', header: 'Category Name', align: 'left',   width: 20 },
              { key: 'qty',      header: 'Quantity Sold', align: 'center', width: 14 },
              { key: 'amount',   header: 'Total Value (₹)',align: 'right', width: 16 },
              { key: 'share',    header: 'Revenue Share %', align: 'right', width: 16 },
            ],
            rows: categoryEntries.map(([cat, stat]) => ({
              category: stat.label || cat,
              qty: stat.count,
              amount: Number(stat.amount || 0).toFixed(2),
              share: (total.amount > 0 ? (stat.amount / total.amount) * 100 : 0).toFixed(1) + '%',
            })),
            totalsRow: { category: 'TOTAL', qty: total.count, amount: Number(total.amount || 0).toFixed(2) },
          },
        ],
      });
    } finally {
      setExporting(false);
    }
  };

  const statCards = [
    {
      label: 'Total Invoices',
      value: total.count,
      subLabel: 'Paid & Completed Bills',
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: 'Total Revenue',
      value: rupee(total.amount),
      subLabel: 'Across all order channels',
      icon: <AccountBalanceWalletRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
      bg: '#F0FDF4',
      border: '#BBF7D0',
    },
    {
      label: 'Average Order Value',
      value: total.count > 0 ? rupee(total.amount / total.count) : '₹0',
      subLabel: 'Per customer transaction',
      icon: <TrendingUpRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Active Categories',
      value: categoryEntries.length,
      subLabel: 'Menu sections generating sale',
      icon: <CategoryRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Hero Banner */}
      <Box
        sx={{
          background: GRADIENT,
          borderRadius: '20px',
          p: { xs: 2.5, md: 3 },
          color: '#fff',
          mb: 3,
          boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
        >
          <Box>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '12px',
                  bgcolor: 'rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <DashboardRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  Sale Dashboard
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  High-level revenue insights, channel breakdown and menu category performance
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Tooltip title="Refresh Data">
              <IconButton
                onClick={loadData}
                disabled={loading}
                sx={{
                  color: '#fff',
                  bgcolor: 'rgba(255,255,255,0.15)',
                  backdropFilter: 'blur(8px)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
                  p: 1.2,
                }}
              >
                <RefreshRoundedIcon
                  sx={{
                    animation: loading ? 'spin 1s linear infinite' : 'none',
                    '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
                  }}
                />
              </IconButton>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={loading || exporting || !summary || total.count === 0}
              sx={{
                bgcolor: '#fff',
                color: BRAND,
                fontWeight: 700,
                borderRadius: '12px',
                px: 2.5,
                py: 1,
                boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0', transform: 'translateY(-1px)' },
                '&.Mui-disabled': {
                  bgcolor: 'rgba(255,255,255,0.3)',
                  color: 'rgba(255,255,255,0.7)',
                },
              }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* Date Filter Bar */}
      <Box
        sx={{
          p: 2.5,
          bgcolor: '#fff',
          borderRadius: '16px',
          border: '1px solid #F1ECE8',
          boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
          mb: 3,
        }}
      >
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="From Date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="To Date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 6 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, textTransform: 'uppercase', mr: 0.5 }}>
                Presets:
              </Typography>
              {quickPresets.map((p) => (
                <Chip
                  key={p.label}
                  label={p.label}
                  onClick={p.fn}
                  clickable
                  sx={{
                    fontWeight: 600,
                    fontSize: '0.75rem',
                    bgcolor: '#FAF8F6',
                    color: '#334155',
                    border: '1px solid #E2E8F0',
                    '&:hover': { bgcolor: '#FFF5F2', borderColor: '#FED7CC', color: BRAND },
                  }}
                />
              ))}
            </Stack>
          </Grid>
        </Grid>
      </Box>

      {/* Content Area */}
      {loading ? (
        <Box sx={{ py: 12, textAlign: 'center' }}>
          <CircularProgress size={40} sx={{ color: BRAND }} />
          <Typography variant="body2" sx={{ mt: 2, color: '#64748B', fontWeight: 500 }}>
            Analyzing sales metrics...
          </Typography>
        </Box>
      ) : (
        <Stack spacing={3}>
          {/* 4 Summary Stat Cards */}
          <Grid container spacing={2.5}>
            {statCards.map((c, i) => (
              <Grid size={{ xs: 12, sm: 6, md: 3 }} key={i}>
                <Box
                  sx={{
                    p: 2.5,
                    bgcolor: '#fff',
                    borderRadius: '16px',
                    border: `1px solid ${c.border}`,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    transition: 'all 0.2s ease',
                    '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 6px 20px rgba(0,0,0,0.06)' },
                  }}
                >
                  <Box>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, letterSpacing: 0.2 }}>
                      {c.label}
                    </Typography>
                    <Typography variant="h5" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.5 }}>
                      {c.value}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#94A3B8', mt: 0.3, display: 'block' }}>
                      {c.subLabel}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 48,
                      height: 48,
                      borderRadius: '12px',
                      bgcolor: c.bg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {c.icon}
                  </Box>
                </Box>
              </Grid>
            ))}
          </Grid>

          {/* Revenue by Order Type */}
          <Box
            sx={{
              p: 3,
              bgcolor: '#fff',
              borderRadius: '16px',
              border: '1px solid #F1ECE8',
              boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
            }}
          >
            <Stack direction="row" alignItems="center" spacing={1.2} sx={{ mb: 2.5 }}>
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  bgcolor: '#FFF5F2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <RestaurantRoundedIcon sx={{ fontSize: 18, color: BRAND }} />
              </Box>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#1E293B' }}>
                  Revenue by Order Type
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748B' }}>
                  Sales distribution across order fulfillment channels
                </Typography>
              </Box>
            </Stack>

            <Grid container spacing={2}>
              {orderTypeEntries.length === 0 ? (
                <Grid size={12}>
                  <Typography variant="body2" sx={{ color: '#94A3B8', py: 2 }}>
                    No sales recorded for the selected period.
                  </Typography>
                </Grid>
              ) : (
                orderTypeEntries.map(([type, stat]) => {
                  const meta = ORDER_TYPE_META[type] || {
                    label: type,
                    color: '#64748B',
                    bg: '#F8FAFC',
                    border: '#E2E8F0',
                    icon: <RestaurantRoundedIcon sx={{ fontSize: 20 }} />,
                  };
                  const pct = total.amount > 0 ? (stat.amount / total.amount) * 100 : 0;

                  return (
                    <Grid key={type} size={{ xs: 12, sm: 6, md: 2.4 }}>
                      <Box
                        sx={{
                          p: 2,
                          borderRadius: '14px',
                          border: `1.5px solid ${meta.border}`,
                          bgcolor: meta.bg,
                          transition: 'all 0.2s ease',
                          '&:hover': { transform: 'translateY(-2px)' },
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                          <Stack direction="row" alignItems="center" spacing={0.8}>
                            <Box sx={{ color: meta.color, display: 'flex' }}>{meta.icon}</Box>
                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
                              {meta.label}
                            </Typography>
                          </Stack>
                          <Chip
                            size="small"
                            label={`${stat.count} bills`}
                            sx={{
                              height: 20,
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              bgcolor: '#fff',
                              color: meta.color,
                              border: `1px solid ${meta.border}`,
                            }}
                          />
                        </Stack>
                        <Typography variant="h6" sx={{ fontWeight: 800, color: meta.color }}>
                          {rupee(stat.amount)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                          {pct.toFixed(1)}% of total revenue
                        </Typography>
                      </Box>
                    </Grid>
                  );
                })
              )}
            </Grid>
          </Box>

          {/* Revenue by Menu Category */}
          <Box
            sx={{
              p: 3,
              bgcolor: '#fff',
              borderRadius: '16px',
              border: '1px solid #F1ECE8',
              boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
            }}
          >
            <Stack direction="row" alignItems="center" spacing={1.2} sx={{ mb: 2.5 }}>
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  bgcolor: '#EFF6FF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CategoryRoundedIcon sx={{ fontSize: 18, color: '#2563EB' }} />
              </Box>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#1E293B' }}>
                  Revenue by Menu Category
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748B' }}>
                  Contribution of each food and beverage category to total revenue
                </Typography>
              </Box>
            </Stack>

            {categoryEntries.length === 0 ? (
              <Typography variant="body2" sx={{ color: '#94A3B8', py: 2 }}>
                No category sales recorded for the selected period.
              </Typography>
            ) : (
              <Stack divider={<Divider sx={{ borderColor: '#F8FAFC' }} />} spacing={1}>
                {categoryEntries.map(([cat, stat], idx) => {
                  const pct = total.amount > 0 ? (stat.amount / total.amount) * 100 : 0;
                  return (
                    <Box key={cat} sx={{ py: 1.2 }}>
                      <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={2}>
                        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 200 }}>
                          <Box
                            sx={{
                              width: 26,
                              height: 26,
                              borderRadius: '50%',
                              bgcolor: idx === 0 ? '#FFF5F2' : '#F1ECE8',
                              color: idx === 0 ? BRAND : '#64748B',
                              fontWeight: 800,
                              fontSize: '0.72rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            #{idx + 1}
                          </Box>
                          <Typography variant="body2" sx={{ fontWeight: 700, textTransform: 'capitalize', color: '#1E293B' }}>
                            {stat.label || cat}
                          </Typography>
                        </Stack>

                        <Box sx={{ flex: 1 }}>
                          <Box sx={{ bgcolor: '#F1ECE8', borderRadius: 10, height: 8, overflow: 'hidden' }}>
                            <Box
                              sx={{
                                width: `${Math.max(pct, 1)}%`,
                                height: '100%',
                                borderRadius: 10,
                                background: idx === 0 ? GRADIENT : '#059669',
                                transition: 'width 0.4s ease',
                              }}
                            />
                          </Box>
                        </Box>

                        <Stack direction="row" spacing={2} justifyContent="flex-end" sx={{ minWidth: 220 }}>
                          <Typography variant="body2" sx={{ color: '#64748B', fontSize: '0.8rem', fontWeight: 600 }}>
                            {stat.count} items
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 800, color: '#059669', minWidth: 90, textAlign: 'right' }}>
                            {rupee(stat.amount)}
                          </Typography>
                          <Chip
                            size="small"
                            label={`${pct.toFixed(1)}%`}
                            sx={{
                              height: 22,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              bgcolor: '#F0FDF4',
                              color: '#16A34A',
                              border: '1px solid #BBF7D0',
                              minWidth: 54,
                            }}
                          />
                        </Stack>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Box>
        </Stack>
      )}
    </Box>
  );
}
