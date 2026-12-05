import { useEffect, useMemo, useState } from 'react';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import useAuth from '../../../hooks/useAuth';
import { fetchReceiptRegister } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';

const HEADER_GRADIENT = 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)';
const ACCENT = '#1565c0';
const PAGE_OPTIONS = [25, 50, 100, 'ALL'];

const SOURCE_META = {
  restaurant:       { label: 'Restaurant',      color: '#e65100' },
  hotel:            { label: 'Hotel Checkout',  color: '#00695c' },
  'other-services': { label: 'Other Services',  color: '#7c3aed' },
  banquet:          { label: 'Banquet',         color: '#ad1457' },
};

const PM_LABELS = {
  cash: 'Cash', card: 'Card', upi: 'UPI', wallet: 'Wallet',
  check: 'Cheque', cheque: 'Cheque', banktransfer: 'Bank Transfer',
  btc: 'BTC (Settled)', hoadvance: 'HO Advance',
};
const PM_OPTIONS = ['all', 'cash', 'card', 'upi', 'wallet', 'banktransfer', 'btc', 'hoadvance', 'check'];

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}
function fmtD(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}
function fmtDT(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

const EXPORT_COLUMNS = [
  { key: 'sno',       header: '#',            align: 'center', width: 5  },
  { key: 'date',      header: 'Date',         align: 'left',   width: 16 },
  { key: 'source',    header: 'Source',       align: 'left',   width: 14 },
  { key: 'billNo',    header: 'Bill No',      align: 'left',   width: 16 },
  { key: 'guestName', header: 'Guest Name',   align: 'left',   width: 20 },
  { key: 'mode',      header: 'Payment Mode', align: 'left',   width: 14 },
  { key: 'amount',    header: 'Amount',       align: 'right',  width: 13 },
  { key: 'receivedBy',header: 'Received By',  align: 'left',   width: 16 },
];

const COLS = [
  { key: 'sno',        label: '#',            w: 32,  align: 'center' },
  { key: 'date',       label: 'Date',         w: 120, align: 'left'   },
  { key: 'source',     label: 'Source',       w: 110, align: 'left'   },
  { key: 'billNo',     label: 'Bill No',      w: 120, align: 'left'   },
  { key: 'guestName',  label: 'Guest Name',   w: 150, align: 'left'   },
  { key: 'mode',       label: 'Payment Mode', w: 110, align: 'left'   },
  { key: 'amount',     label: 'Amount',       w: 100, align: 'right'  },
  { key: 'receivedBy', label: 'Received By',  w: 110, align: 'left'  },
];
const TABLE_WIDTH = COLS.reduce((s, c) => s + c.w, 0);

const today = new Date().toISOString().split('T')[0];
const firstOfMonth = today.slice(0, 8) + '01';

export default function ReceiptRegister() {
  const { printConfig } = useAuth();

  const [rawRows, setRawRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo] = useState(today);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [pmFilter, setPmFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(50);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchReceiptRegister({ dateFrom, dateTo })
      .then((data) => { if (active) setRawRows(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setRawRows([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dateFrom, dateTo]);

  const rows = useMemo(() => rawRows.map((r, i) => ({ ...r, id: `${r.source}_${r.billNo}_${i}` })), [rawRows]);

  const filtered = useMemo(() => rows.filter((r) => {
    if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
    if (pmFilter !== 'all' && r.mode !== pmFilter) return false;
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      const hay = `${r.billNo} ${r.guestName}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  }), [rows, sourceFilter, pmFilter, search]);

  useMemo(() => { setPage(0); }, [dateFrom, dateTo, sourceFilter, pmFilter, search]);

  const pageRows = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  const totalAmount = filtered.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const modeTotals = useMemo(() => {
    const out = {};
    filtered.forEach((r) => { out[r.mode] = (out[r.mode] || 0) + (Number(r.amount) || 0); });
    return out;
  }, [filtered]);
  const topModes = Object.entries(modeTotals).sort((a, b) => b[1] - a[1]).slice(0, 4);

  function clearFilters() {
    setDateFrom(firstOfMonth); setDateTo(today); setSourceFilter('all'); setPmFilter('all'); setSearch('');
  }
  const filtersActive = sourceFilter !== 'all' || pmFilter !== 'all' || !!search || dateFrom !== firstOfMonth || dateTo !== today;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      date: fmtDT(r.date),
      source: SOURCE_META[r.source]?.label || r.source,
      billNo: r.billNo,
      guestName: r.guestName || '—',
      mode: PM_LABELS[r.mode] || r.mode,
      amount: money(r.amount),
      receivedBy: r.receivedBy || '—',
    }));
  }
  function buildExportTotals() {
    return { sno: '', date: '', source: '', billNo: '', guestName: 'Total', mode: '', amount: money(totalAmount), receivedBy: '' };
  }
  function exportSubtitle() {
    return `Date Range: ${fmtD(dateFrom)} to ${fmtD(dateTo)} · ${filtered.length} receipt${filtered.length !== 1 ? 's' : ''}`;
  }
  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Receipt Register',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  }
  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `receipt-register-${today}.xlsx`,
        sheetName: 'Receipt Register',
        title: 'Receipt Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 0.8,
    bgcolor: ACCENT, color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.6, px: 0.8, fontSize: '0.72rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.6, px: 0.8, fontSize: '0.72rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Receipt Register"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} receipt${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                <ReportExportMenu
                  disabled={filtered.length === 0}
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: HEADER_GRADIENT }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>

              {/* Money actually received, not bills raised — the distinction this report exists for. */}
              <Typography variant="caption" color="text.secondary">
                Every payment actually received across Hotel, Restaurant, Banquet &amp; Other Services — a split payment (e.g. part cash + part card) shows as separate lines. Distinct from the Billing/Sales Register, which lists bills raised.
              </Typography>

              {/* ── Summary cards ── */}
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 6, sm: 4, md: 2.4 }}>
                  <Box sx={{
                    p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(ACCENT, 0.24),
                    bgcolor: alpha(ACCENT, 0.06), display: 'flex', alignItems: 'center', gap: 1.25,
                  }}>
                    <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha(ACCENT, 0.14), display: 'grid', placeItems: 'center' }}>
                      <ReceiptLongRoundedIcon sx={{ fontSize: 19, color: ACCENT }} />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color: ACCENT, lineHeight: 1.15 }}>{money(totalAmount)}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>Total Received</Typography>
                    </Box>
                  </Box>
                </Grid>
                {topModes.map(([mode, amt]) => (
                  <Grid key={mode} size={{ xs: 6, sm: 4, md: 2.4 }}>
                    <Box sx={{
                      p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha('#2e7d32', 0.24),
                      bgcolor: alpha('#2e7d32', 0.06), display: 'flex', alignItems: 'center', gap: 1.25,
                    }}>
                      <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha('#2e7d32', 0.14), display: 'grid', placeItems: 'center' }}>
                        <PaymentsRoundedIcon sx={{ fontSize: 19, color: '#2e7d32' }} />
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#2e7d32', lineHeight: 1.15 }}>{money(amt)}</Typography>
                        <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{PM_LABELS[mode] || mode}</Typography>
                      </Box>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Filters ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha(ACCENT, 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha(ACCENT, 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Source</Typography>
                          <TextField fullWidth select size="small" value={sourceFilter}
                            onChange={(e) => setSourceFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="all">All Sources</MenuItem>
                            {Object.entries(SOURCE_META).map(([key, m]) => (
                              <MenuItem key={key} value={key}>{m.label}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment Mode</Typography>
                          <TextField fullWidth select size="small" value={pmFilter}
                            onChange={(e) => setPmFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            {PM_OPTIONS.map((pm) => (
                              <MenuItem key={pm} value={pm}>{pm === 'all' ? 'All Payment Modes' : (PM_LABELS[pm] || pm)}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Search</Typography>
                          <TextField fullWidth size="small" placeholder="Bill No or Guest…" value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                    </Grid>

                    {filtersActive && (
                      <Box sx={{ mt: 1.5 }}>
                        <Button size="small" onClick={clearFilters} sx={{ borderRadius: 2 }}>Clear all filters</Button>
                      </Box>
                    )}
                  </Box>
                </Collapse>
              </Paper>

              {/* ── Table ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: TABLE_WIDTH }}>
                  <colgroup>
                    {COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                  </colgroup>

                  <TableHead>
                    <TableRow>
                      {COLS.map((c) => (
                        <TableCell key={c.key} align={c.align} sx={{ ...HDR, width: c.w }}>{c.label}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {pageRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={COLS.length}>
                          <Box sx={{ py: 7, textAlign: 'center' }}>
                            <ReceiptLongRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading receipts…' : 'No receipts found'}
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const meta = SOURCE_META[r.source] || { label: r.source, color: '#64748b' };
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          return (
                            <TableRow key={r.id} hover>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={DN}>{fmtDT(r.date)}</TableCell>
                              <TableCell sx={DW}>
                                <Chip label={meta.label} size="small" sx={{ fontWeight: 700, fontSize: 10.5, bgcolor: alpha(meta.color, 0.1), color: meta.color }} />
                              </TableCell>
                              <TableCell sx={{ ...DW, fontFamily: 'monospace' }}>{r.billNo}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 600 }}>{r.guestName || '—'}</TableCell>
                              <TableCell sx={DW}>{PM_LABELS[r.mode] || r.mode}</TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: '#2e7d32' }}>{money(r.amount)}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.receivedBy || '—'}</TableCell>
                            </TableRow>
                          );
                        })}
                        <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                          <TableCell colSpan={6} sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} receipt{filtered.length !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(totalAmount)}</Typography>
                          </TableCell>
                          <TableCell />
                        </TableRow>
                      </>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* ── Pagination ── */}
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Rows per page:</Typography>
                  {PAGE_OPTIONS.map((opt) => {
                    const val = opt === 'ALL' ? -1 : opt;
                    const active = rpp === val;
                    return (
                      <Button key={opt} size="small" variant={active ? 'contained' : 'outlined'}
                        onClick={() => { setRpp(val); setPage(0); }}
                        sx={{
                          minWidth: 44, borderRadius: 2, py: 0.3, px: 1.2, fontSize: '0.72rem', fontWeight: 700,
                          ...(active ? { background: HEADER_GRADIENT, color: '#fff' } : { borderColor: 'divider', color: 'text.secondary' }),
                        }}>
                        {opt}
                      </Button>
                    );
                  })}
                </Stack>

                {rpp !== -1 && totalPages > 1 && (
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Button size="small" variant="outlined" disabled={page === 0}
                      onClick={() => setPage((p) => p - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>‹</Button>
                    <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
                      Page {page + 1} of {totalPages}
                    </Typography>
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage((p) => p + 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>›</Button>
                  </Stack>
                )}

                {rpp === -1 && (
                  <Typography variant="caption" color="text.secondary">Showing all {filtered.length} records</Typography>
                )}
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
