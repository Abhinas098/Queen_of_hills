import { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';

import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchModifiedKotReport } from '../../../api/restaurant';
import useAuth from '../../../hooks/useAuth';
import { exportReportToExcel } from '../../../utils/reportExport';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

const ORDER_TYPE_LABEL = {
  'dine-in': 'Dine-In',
  'take-away': 'Take-Away',
  takeaway: 'Take-Away',
  delivery: 'Delivery',
  bar: 'Bar',
  'room-service': 'Room Service',
  event: 'Event'
};

// Always offered in the Channel filter; any other channel found in the data is added after these.
const BASE_CHANNELS = ['dine-in', 'bar', 'event'];

const TYPE_LABEL = { edit: 'Order Edited', 'cancel-kot': 'Order Cancelled', 'cancel-item': 'Item Cancelled' };

// KOT / BOT (companies with Separate KOT / BOT only).
const KIND_STYLE = { KOT: { bgcolor: '#FFEDD5', color: '#C2410C' }, BOT: { bgcolor: '#EDE9FE', color: '#6D28D9' } };
const unique = (values) => [...new Set(values)];
const kindsOf = (row) => unique((row.parts || []).flatMap((p) => p.kinds));
const ticketsOf = (row) => unique((row.parts || []).flatMap((p) => p.tickets));

function KindTag({ kind }) {
  return (
    <Box component="span" sx={{ px: 0.6, py: 0.1, borderRadius: 1, fontSize: '0.68rem', fontWeight: 800, ...KIND_STYLE[kind] }}>
      {kind}
    </Box>
  );
}

KindTag.propTypes = { kind: PropTypes.oneOf(['KOT', 'BOT']).isRequired };

function orderTypeLabel(t) {
  return ORDER_TYPE_LABEL[t] || t || '—';
}

function fmtParts(d) {
  if (!d) return { time: '—', date: '' };
  const dt = new Date(d);
  return {
    time: dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
    date: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  };
}

function fmtTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

// Defaults the date filter to today (IST) so the first open is never an unbounded query.
function todayIso() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

// Splits an order editLog summary such as
//   "Added Naan ×2; Roti: Qty 2 → 3; Removed Dal ×1; Guests: 2 → 4"
// into one entry per change. "Label: old → new" becomes a before/after pair; "Added …" and
// "Removed …" become green/red chips; anything else stays plain text.
function parseChanges(summary) {
  if (!summary) return [];
  return String(summary)
    .split(/;\s+/)
    .map((part) => {
      const text = part.trim();
      const m = text.match(/^(.+?):\s*(.*?)\s*→\s*(.*)$/);
      if (m) {
        const qty = m[2].match(/^Qty\s+(.*)$/i);
        return qty ? { label: `${m[1].trim()} · Qty`, before: qty[1], after: m[3] } : { label: m[1].trim(), before: m[2], after: m[3] };
      }
      if (/^Added\s/i.test(text)) return { raw: text, tone: 'add' };
      if (/^(Removed|Item cancelled|Order cancelled)/i.test(text)) return { raw: text, tone: 'remove' };
      return { raw: text };
    })
    .filter((c) => c.raw || c.label);
}

const TONE = {
  add: { bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700 },
  remove: { bgcolor: '#FEE2E2', color: '#B91C1C' }
};

// "What Changed" cell — one change per block (old value red, new value green). With more than one
// change only the first is shown, plus an arrow button that expands the rest.
function ChangesCell({ summary, parts }) {
  const [open, setOpen] = useState(false);
  const changes = parts ? parts.flatMap((p) => parseChanges(p.text).map((c) => ({ ...c, kinds: p.kinds }))) : parseChanges(summary);
  if (changes.length === 0) return '—';

  const visible = open ? changes : changes.slice(0, 1);
  const hiddenCount = changes.length - 1;

  return (
    <Stack direction="row" spacing={0.5} alignItems="flex-start" justifyContent="space-between">
      <Stack spacing={0.75}>
        {visible.map((c, i) =>
          c.raw ? (
            <Stack key={i} direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
              {c.kinds?.map((kind) => (
                <KindTag key={kind} kind={kind} />
              ))}
              <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, fontSize: '0.8rem', color: '#334155', ...(TONE[c.tone] || {}) }}>
                {c.raw}
              </Box>
            </Stack>
          ) : (
            <Box key={i}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                {c.kinds?.map((kind) => (
                  <KindTag key={kind} kind={kind} />
                ))}
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569' }}>
                  {c.label}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, bgcolor: '#FEE2E2', color: '#B91C1C', fontSize: '0.8rem' }}>
                  {c.before || '—'}
                </Box>
                <Box component="span" sx={{ color: '#94A3B8' }}>
                  →
                </Box>
                <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: '0.8rem' }}>
                  {c.after || '—'}
                </Box>
              </Stack>
            </Box>
          )
        )}
      </Stack>
      {hiddenCount > 0 && (
        <Tooltip title={open ? 'Show less' : `Show ${hiddenCount} more change${hiddenCount > 1 ? 's' : ''}`}>
          <IconButton size="small" onClick={() => setOpen((v) => !v)} sx={{ color: BRAND, bgcolor: '#FFF5F2', '&:hover': { bgcolor: '#FED7CC' } }}>
            {open ? <KeyboardArrowUpRoundedIcon fontSize="small" /> : <KeyboardArrowDownRoundedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
}

ChangesCell.propTypes = { summary: PropTypes.string, parts: PropTypes.array };

const EXPORT_COLUMNS = [
  { key: 'time', header: 'Time', align: 'left', width: 11 },
  { key: 'date', header: 'Date', align: 'left', width: 14 },
  { key: 'orderNo', header: 'Order No', align: 'left', width: 18 },
  { key: 'orderType', header: 'Order Type', align: 'left', width: 14 },
  { key: 'table', header: 'Table', align: 'left', width: 12 },
  { key: 'arrival', header: 'Arrival', align: 'left', width: 12 },
  { key: 'departure', header: 'Departure', align: 'left', width: 12 },
  { key: 'editedBy', header: 'Edited By', align: 'left', width: 18 },
  { key: 'type', header: 'Action', align: 'left', width: 16 },
  { key: 'whatChanged', header: 'What Changed', align: 'left', width: 50 },
  { key: 'remarks', header: 'Remarks', align: 'left', width: 30 }
];

const labelSx = { fontWeight: 700, color: 'text.secondary' };
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '10px' } };

export default function ModifiedKotReport() {
  const { printConfig } = useAuth();
  const hasBot = printConfig?.botEnabled === true;
  const [kindFilter, setKindFilter] = useState('all');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [typeFilter, setTypeFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [userFilter, setUserFilter] = useState('all');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchModifiedKotReport({ dateFrom, dateTo });
      setRows(Array.isArray(data) ? data : []);
      setPage(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const userOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.editedBy).filter(Boolean))).sort(), [rows]);

  const channelOptions = useMemo(
    () => Array.from(new Set([...BASE_CHANNELS, ...rows.map((r) => r.channel).filter(Boolean)])),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    // With KOT or BOT chosen, a row keeps only the changes of that kind.
    const ofKind =
      !hasBot || kindFilter === 'all'
        ? rows
        : rows.flatMap((r) => {
            const parts = (r.parts || []).filter((p) => p.kinds.includes(kindFilter));
            if (!parts.length) return [];
            const own = parts.map((p) => ({ ...p, kinds: [kindFilter], tickets: p.tickets.filter((no) => no.startsWith(kindFilter)) }));
            return [{ ...r, parts: own, whatChanged: own.map((p) => p.text).join('; ') }];
          });
    return ofKind.filter((r) => {
      if (channelFilter !== 'all' && r.channel !== channelFilter) return false;
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (userFilter !== 'all' && r.editedBy !== userFilter) return false;
      if (!q) return true;
      return (
        String(r.orderNo || '').toLowerCase().includes(q) ||
        String(r.table || '').toLowerCase().includes(q) ||
        String(r.editedBy || '').toLowerCase().includes(q) ||
        String(r.whatChanged || '').toLowerCase().includes(q) ||
        String(r.remarks || '').toLowerCase().includes(q) ||
        ticketsOf(r).some((no) => no.toLowerCase().includes(q))
      );
    });
  }, [rows, search, typeFilter, userFilter, channelFilter, kindFilter, hasBot]);

  const totals = useMemo(() => {
    const orders = new Set(filtered.map((r) => r.orderNo || r.id)).size;
    const users = new Set(filtered.map((r) => r.editedBy).filter(Boolean)).size;
    const kot = filtered.filter((r) => kindsOf(r).includes('KOT')).length;
    const bot = filtered.filter((r) => kindsOf(r).includes('BOT')).length;
    return { edits: filtered.length, orders, users, kot, bot };
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const handleExport = () => {
    setExporting(true);
    try {
      exportReportToExcel({
        title: 'Modified Orders Report',
        subtitle: `${dateFrom || 'All'} to ${dateTo || 'All'}${hasBot && kindFilter !== 'all' ? ` · ${kindFilter} only` : ''}`,
        columns: hasBot
          ? [...EXPORT_COLUMNS.slice(0, 3), { key: 'kinds', header: 'KOT / BOT', align: 'left', width: 11 }, { key: 'tickets', header: 'Ticket No', align: 'left', width: 30 }, ...EXPORT_COLUMNS.slice(3)]
          : EXPORT_COLUMNS,
        rows: filtered.map((r) => {
          const p = fmtParts(r.editedAt);
          return {
            time: p.time,
            date: p.date || '—',
            orderNo: r.orderNo || '—',
            ...(hasBot && { kinds: kindsOf(r).join(' + ') || '—', tickets: ticketsOf(r).join(', ') || '—' }),
            orderType: orderTypeLabel(r.channel || r.orderType),
            table: r.table || '—',
            arrival: fmtTime(r.arrivalTime) || '—',
            departure: fmtTime(r.departureTime) || '—',
            editedBy: r.editedBy || '—',
            type: TYPE_LABEL[r.type] || r.type,
            whatChanged: r.whatChanged || '—',
            remarks: r.remarks || '—'
          };
        }),
        fileName: `Modified_Orders_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`
      });
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters = Boolean(search || typeFilter !== 'all' || userFilter !== 'all' || channelFilter !== 'all' || kindFilter !== 'all');

  const handleClearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setUserFilter('all');
    setChannelFilter('all');
    setKindFilter('all');
    setPage(0);
  };

  const statCards = [
    { label: 'Total Modifications', value: totals.edits, icon: <EditNoteRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />, bg: '#FFF5F2', border: '#FED7CC' },
    { label: 'Orders Modified', value: totals.orders, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />, bg: '#EFF6FF', border: '#BFDBFE' },
    { label: 'Users Who Modified', value: totals.users, icon: <PeopleAltRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />, bg: '#F0FDF4', border: '#BBF7D0' },
    ...(hasBot
      ? [
          { label: 'KOT (Food) Changes', value: totals.kot, icon: <RestaurantRoundedIcon sx={{ fontSize: 24, color: '#C2410C' }} />, bg: '#FFEDD5', border: '#FED7AA' },
          { label: 'BOT (Drinks) Changes', value: totals.bot, icon: <LocalBarRoundedIcon sx={{ fontSize: 24, color: '#6D28D9' }} />, bg: '#EDE9FE', border: '#DDD6FE' }
        ]
      : [])
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Hero Banner */}
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center' }}>
              <EditNoteRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                Modified Orders Report
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                {hasBot ? 'Every KOT and BOT edit and cancel' : 'Every order edit and cancel'} — who did it, what changed and the remark
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Tooltip title="Refresh Data">
              <IconButton
                onClick={loadData}
                disabled={loading}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' }, p: 1.2 }}
              >
                <RefreshRoundedIcon
                  sx={{
                    animation: loading ? 'spin 1s linear infinite' : 'none',
                    '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }
                  }}
                />
              </IconButton>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={loading || exporting || filtered.length === 0}
              sx={{
                bgcolor: '#fff',
                color: BRAND,
                fontWeight: 700,
                borderRadius: '12px',
                px: 2.5,
                py: 1,
                textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0' },
                '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' }
              }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* Metric Cards */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        {statCards.map((c) => (
          <Grid size={{ xs: 12, sm: 4, lg: hasBot ? 2.4 : 4 }} key={c.label}>
            <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: `1px solid ${c.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                  {c.label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.5 }}>
                  {c.value}
                </Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: '12px', bgcolor: c.bg, display: 'grid', placeItems: 'center' }}>{c.icon}</Box>
            </Box>
          </Grid>
        ))}
      </Grid>

      {/* Filters */}
      <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: '1px solid #F1ECE8', mb: 3 }}>
        <Grid container spacing={2} alignItems="flex-end">
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                From Date
              </Typography>
              <TextField fullWidth size="small" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                To Date
              </Typography>
              <TextField fullWidth size="small" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          {hasBot && (
            <Grid size={{ xs: 12, sm: 6, md: 2 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={labelSx}>
                  KOT / BOT
                </Typography>
                <TextField
                  select
                  fullWidth
                  size="small"
                  value={kindFilter}
                  onChange={(e) => {
                    setKindFilter(e.target.value);
                    setPage(0);
                  }}
                  sx={fieldSx}
                >
                  <MenuItem value="all">All</MenuItem>
                  <MenuItem value="KOT">KOT (Food)</MenuItem>
                  <MenuItem value="BOT">BOT (Drinks)</MenuItem>
                </TextField>
              </Stack>
            </Grid>
          )}
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Channel
              </Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={channelFilter}
                onChange={(e) => {
                  setChannelFilter(e.target.value);
                  setPage(0);
                }}
                sx={fieldSx}
              >
                <MenuItem value="all">All</MenuItem>
                {channelOptions.map((c) => (
                  <MenuItem key={c} value={c}>
                    {orderTypeLabel(c)}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Action
              </Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(0);
                }}
                sx={fieldSx}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="edit">Order Edited</MenuItem>
                <MenuItem value="cancel-kot">Order Cancelled</MenuItem>
                <MenuItem value="cancel-item">Item Cancelled</MenuItem>
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Edited By
              </Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={userFilter}
                onChange={(e) => {
                  setUserFilter(e.target.value);
                  setPage(0);
                }}
                sx={fieldSx}
              >
                <MenuItem value="all">All Users</MenuItem>
                {userOptions.map((u) => (
                  <MenuItem key={u} value={u}>
                    {u}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 12, md: 10 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Search
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder={hasBot ? 'Order, KOT / BOT no, table, user, change…' : 'Order no, table, user, change…'}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon sx={{ fontSize: 20, color: '#94A3B8' }} />
                      </InputAdornment>
                    )
                  }
                }}
                sx={fieldSx}
              />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 12, md: 2 }}>
            {hasActiveFilters && (
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<ClearRoundedIcon />}
                onClick={handleClearFilters}
                sx={{ height: 40, borderRadius: '10px', textTransform: 'none', fontWeight: 600 }}
              >
                Clear
              </Button>
            )}
          </Grid>
        </Grid>
      </Box>

      {/* Table */}
      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #F1ECE8', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1000 }}>
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                <TableCell>Edited At</TableCell>
                <TableCell>{hasBot ? 'Order / KOT / BOT No' : 'Order No'}</TableCell>
                <TableCell>Order / Table</TableCell>
                <TableCell>Arrival / Depart</TableCell>
                <TableCell>Edited By</TableCell>
                <TableCell>What Changed</TableCell>
                <TableCell>Remarks</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading modified orders...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 8 }}>
                    <EditNoteRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No modified orders found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      Try adjusting the date range or filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((r) => {
                  const p = fmtParts(r.editedAt);
                  return (
                    <TableRow key={r.id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#334155' }}>
                          {p.time}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748B' }}>
                          {p.date}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                        {/* Order number hidden when a KOT/BOT ticket number is on the row
                            (2026-12-08): with numbered tickets only the KOT number is shown. */}
                        {!ticketsOf(r).length && (r.orderNo || '—')}
                        {hasBot &&
                          ticketsOf(r).map((no) => (
                            <Box key={no} sx={{ mt: 0.5 }}>
                              <Box component="span" sx={{ px: 0.6, py: 0.1, borderRadius: 1, fontSize: '0.72rem', ...KIND_STYLE[no.slice(0, 3)] }}>
                                {no}
                              </Box>
                            </Box>
                          ))}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B' }}>
                          {orderTypeLabel(r.channel || r.orderType)}
                        </Typography>
                        {r.table && (
                          <Typography variant="caption" sx={{ color: '#64748B' }}>
                            {r.table}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {r.arrivalTime || r.departureTime ? (
                          <>
                            <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B' }}>
                              {fmtTime(r.arrivalTime) || '—'}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748B' }}>
                              to {fmtTime(r.departureTime) || '—'}
                            </Typography>
                          </>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{r.editedBy || '—'}</TableCell>
                      <TableCell sx={{ minWidth: 300, color: '#334155', fontSize: '0.82rem' }}>
                        <ChangesCell summary={r.whatChanged} parts={hasBot ? r.parts : undefined} />
                      </TableCell>
                      <TableCell sx={{ minWidth: 160, color: '#475569' }}>{r.remarks || '—'}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
          sx={{ borderTop: '1px solid #F1ECE8', bgcolor: '#FAF8F6' }}
        />
      </Box>
    </Box>
  );
}
