import { useEffect, useMemo, useState } from 'react';

import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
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
import { fetchCashierSummaryReport } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';

const HEADER_GRADIENT = 'linear-gradient(135deg, #00695c 0%, #00897b 100%)';
const ACCENT = '#00695c';

const PM_LABELS = {
  cash: 'Cash', card: 'Card', upi: 'UPI', wallet: 'Wallet', cheque: 'Cheque',
  banktransfer: 'Bank Transfer', btc: 'BTC (Due)', hoadvance: 'HO Advance', split: 'Split',
};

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

const today = new Date().toISOString().split('T')[0];

const DETAIL_COLS = [
  { key: 'sno',       label: '#',          w: 32,  align: 'center' },
  { key: 'date',      label: 'Time',       w: 110, align: 'left'   },
  { key: 'refNo',     label: 'Res./Book #', w: 100, align: 'left'  },
  { key: 'billNo',    label: 'Bill #',     w: 90,  align: 'left'   },
  { key: 'roomNo',    label: 'Room #',     w: 70,  align: 'left'   },
  { key: 'guestName', label: 'Guest Name', w: 160, align: 'left'   },
  { key: 'method',    label: 'Mode',       w: 100, align: 'left'   },
  { key: 'cashier',   label: 'Cashier',    w: 120, align: 'left'   },
  { key: 'amount',    label: 'Amount',     w: 100, align: 'right'  },
];
const DETAIL_WIDTH = DETAIL_COLS.reduce((s, c) => s + c.w, 0);

export default function CashierSummaryReport() {
  const { printConfig } = useAuth();

  const [data, setData] = useState({ advanceRows: [], settlementRows: [], cashierSummary: [], currencySummary: {} });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [cashierFilter, setCashierFilter] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchCashierSummaryReport({ dateFrom, dateTo })
      .then((res) => { if (active) setData(res || { advanceRows: [], settlementRows: [], cashierSummary: [], currencySummary: {} }); })
      .catch(() => { if (active) setData({ advanceRows: [], settlementRows: [], cashierSummary: [], currencySummary: {} }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [dateFrom, dateTo]);

  const cashierOptions = useMemo(() => {
    const names = new Set();
    [...(data.advanceRows || []), ...(data.settlementRows || [])].forEach((r) => { if (r.cashier) names.add(r.cashier); });
    return [...names].sort();
  }, [data]);

  const advanceRows = useMemo(() => (
    cashierFilter === 'all' ? (data.advanceRows || []) : (data.advanceRows || []).filter((r) => r.cashier === cashierFilter)
  ), [data.advanceRows, cashierFilter]);
  const settlementRows = useMemo(() => (
    cashierFilter === 'all' ? (data.settlementRows || []) : (data.settlementRows || []).filter((r) => r.cashier === cashierFilter)
  ), [data.settlementRows, cashierFilter]);

  // Cashier/Currency Summary recomputed client-side when a single cashier is selected — the
  // server always returns the whole date range's totals (same "narrow without a round trip"
  // convention as AdvanceReceiptReport's method/search filters).
  const cashierSummary = useMemo(() => {
    if (cashierFilter === 'all') return data.cashierSummary || [];
    const modeTotals = new Map();
    const add = (method, field, amt) => {
      const key = method || 'other';
      if (!modeTotals.has(key)) modeTotals.set(key, { method: key, advance: 0, settlement: 0 });
      modeTotals.get(key)[field] += amt;
    };
    advanceRows.forEach((r) => add(r.method, 'advance', r.amount));
    settlementRows.forEach((r) => add(r.method, 'settlement', r.amount));
    return [...modeTotals.values()].map((m) => ({ ...m, total: m.advance + m.settlement }));
  }, [data.cashierSummary, cashierFilter, advanceRows, settlementRows]);

  const currencySummary = useMemo(() => {
    if (cashierFilter === 'all') return data.currencySummary || {};
    const totalAdvance = advanceRows.reduce((s, r) => s + r.amount, 0);
    const totalSettlement = settlementRows.reduce((s, r) => s + r.amount, 0);
    return { currency: 'INR', advance: totalAdvance, settlement: totalSettlement, total: totalAdvance + totalSettlement };
  }, [data.currencySummary, cashierFilter, advanceRows, settlementRows]);

  function clearFilters() { setDateFrom(today); setDateTo(today); setCashierFilter('all'); }
  const filtersActive = cashierFilter !== 'all' || dateFrom !== today || dateTo !== today;

  function exportSubtitle() {
    return `Date Range: ${fmtD(dateFrom)} to ${fmtD(dateTo)}${cashierFilter !== 'all' ? ` · Cashier: ${cashierFilter}` : ''}`;
  }

  // Export rows carry a leading "section" value (Advance/Settlement) — groupByColumnIndex/
  // groupByKey pulls it out of the grid and renders it as a full-width section header instead of
  // a repeated column, same convention Day End Report's export already uses.
  function buildExportRows(rows, section) {
    return rows.map((r, i) => ({
      section, sno: i + 1, date: fmtDT(r.date), refNo: r.refNo, billNo: r.billNo || '—', roomNo: r.roomNo || '—',
      guestName: r.guestName || '—', method: PM_LABELS[r.method] || r.method, cashier: r.cashier || '—',
      amount: money(r.amount),
    }));
  }

  function handleExportPdf() {
    const allRows = [...buildExportRows(advanceRows, 'Advance'), ...buildExportRows(settlementRows, 'Settlement')];
    printReport({
      printConfig,
      title: 'Cashier Summary Report',
      subtitle: exportSubtitle(),
      columns: [{ header: 'Section' }, ...DETAIL_COLS.map((c) => ({ header: c.label, align: c.align }))],
      rows: allRows.map((r) => [r.section, ...DETAIL_COLS.map((c) => r[c.key])]),
      totalsRow: ['Grand Total', ...DETAIL_COLS.slice(0, -1).map(() => ''), money(currencySummary.total)],
      groupByColumnIndex: 0,
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `cashier-summary-report-${today}.xlsx`,
        sheetName: 'Cashier Summary',
        title: 'Cashier Summary Report',
        subtitle: exportSubtitle(),
        columns: [{ header: 'Section', key: 'section' }, ...DETAIL_COLS.map((c) => ({ header: c.label, key: c.key, align: c.align }))],
        rows: [...buildExportRows(advanceRows, 'Advance'), ...buildExportRows(settlementRows, 'Settlement')],
        totalsRow: { section: '', sno: '', date: '', refNo: '', billNo: '', roomNo: '', guestName: 'Grand Total', method: '', cashier: '', amount: money(currencySummary.total) },
        groupByKey: 'section',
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

  function DetailTable({ title, rows, color }) {
    const total = rows.reduce((s, r) => s + r.amount, 0);
    return (
      <Stack spacing={1}>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {title} ({rows.length})
        </Typography>
        <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: DETAIL_WIDTH }}>
            <colgroup>{DETAIL_COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}</colgroup>
            <TableHead>
              <TableRow>
                {DETAIL_COLS.map((c) => <TableCell key={c.key} align={c.align} sx={{ ...HDR, bgcolor: color, width: c.w }}>{c.label}</TableCell>)}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={DETAIL_COLS.length}>
                    <Box sx={{ py: 3, textAlign: 'center' }}>
                      <Typography variant="body2" color="text.secondary">{loading ? 'Loading…' : `No ${title.toLowerCase()} in this range`}</Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {rows.map((r, i) => (
                    <TableRow key={`${title}_${i}`} hover>
                      <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{i + 1}</TableCell>
                      <TableCell sx={DN}>{fmtDT(r.date)}</TableCell>
                      <TableCell sx={{ ...DW, fontFamily: 'monospace' }}>{r.refNo}</TableCell>
                      <TableCell sx={{ ...DW, fontFamily: 'monospace' }}>{r.billNo || '—'}</TableCell>
                      <TableCell sx={DW}>{r.roomNo || '—'}</TableCell>
                      <TableCell sx={{ ...DW, fontWeight: 600 }}>{r.guestName || '—'}</TableCell>
                      <TableCell sx={DW}>{PM_LABELS[r.method] || r.method}</TableCell>
                      <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.cashier || '—'}</TableCell>
                      <TableCell align="right" sx={{ ...DN, fontWeight: 700, color }}>{money(r.amount)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow sx={{ bgcolor: alpha(color, 0.09) }}>
                    <TableCell colSpan={8} sx={{ py: 1, px: 0.8 }}>
                      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>Total — {rows.length} entr{rows.length !== 1 ? 'ies' : 'y'}</Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                      <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(total)}</Typography>
                    </TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Stack>
    );
  }

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Cashier Summary Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${advanceRows.length + settlementRows.length} entries`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                <ReportExportMenu
                  disabled={advanceRows.length === 0 && settlementRows.length === 0}
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: HEADER_GRADIENT }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>

              <Typography variant="caption" color="text.secondary">
                Hotel-only shift reconciliation — every Advance (future booking) and Settlement (checkout) payment collected in the selected range, broken down by payment mode and cashier.
              </Typography>

              {/* ── Summary cards ── */}
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                  <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha('#6a1b9a', 0.24), bgcolor: alpha('#6a1b9a', 0.06), display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha('#6a1b9a', 0.14), display: 'grid', placeItems: 'center' }}>
                      <ReceiptLongRoundedIcon sx={{ fontSize: 19, color: '#6a1b9a' }} />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#6a1b9a', lineHeight: 1.15 }}>{money(currencySummary.advance)}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>Total Advance</Typography>
                    </Box>
                  </Box>
                </Grid>
                <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                  <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha('#2e7d32', 0.24), bgcolor: alpha('#2e7d32', 0.06), display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha('#2e7d32', 0.14), display: 'grid', placeItems: 'center' }}>
                      <PaymentsRoundedIcon sx={{ fontSize: 19, color: '#2e7d32' }} />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#2e7d32', lineHeight: 1.15 }}>{money(currencySummary.settlement)}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>Total Settlement</Typography>
                    </Box>
                  </Box>
                </Grid>
                <Grid size={{ xs: 12, sm: 4, md: 3 }}>
                  <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(ACCENT, 0.24), bgcolor: alpha(ACCENT, 0.06), display: 'flex', alignItems: 'center', gap: 1.25 }}>
                    <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha(ACCENT, 0.14), display: 'grid', placeItems: 'center' }}>
                      <AccountBalanceWalletRoundedIcon sx={{ fontSize: 19, color: ACCENT }} />
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color: ACCENT, lineHeight: 1.15 }}>{money(currencySummary.total)}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>Grand Total</Typography>
                    </Box>
                  </Box>
                </Grid>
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
                      <Chip label="Active" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: ACCENT }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cashier</Typography>
                          <TextField fullWidth select size="small" value={cashierFilter}
                            onChange={(e) => setCashierFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="all">All Cashiers</MenuItem>
                            {cashierOptions.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
                          </TextField>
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

              {/* ── Advance + Settlement detail tables ── */}
              <DetailTable title="Advance" rows={advanceRows} color="#6a1b9a" />
              <DetailTable title="Settlement" rows={settlementRows} color="#2e7d32" />

              {/* ── Cashier Summary (by mode) ── */}
              <Stack spacing={1}>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: ACCENT, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Cashier Summary
                </Typography>
                <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={HDR}>Mode</TableCell>
                        <TableCell align="right" sx={HDR}>Advance</TableCell>
                        <TableCell align="right" sx={HDR}>Settlement</TableCell>
                        <TableCell align="right" sx={HDR}>Total</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {cashierSummary.length === 0 ? (
                        <TableRow><TableCell colSpan={4} sx={{ py: 2, textAlign: 'center' }}><Typography variant="body2" color="text.secondary">No data</Typography></TableCell></TableRow>
                      ) : cashierSummary.map((m) => (
                        <TableRow key={m.method} hover>
                          <TableCell sx={DW}>{PM_LABELS[m.method] || m.method}</TableCell>
                          <TableCell align="right" sx={DN}>{m.advance ? money(m.advance) : '—'}</TableCell>
                          <TableCell align="right" sx={DN}>{m.settlement ? money(m.settlement) : '—'}</TableCell>
                          <TableCell align="right" sx={{ ...DN, fontWeight: 700 }}>{money(m.total)}</TableCell>
                        </TableRow>
                      ))}
                      {cashierSummary.length > 0 && (
                        <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                          <TableCell sx={{ py: 1, fontWeight: 700, fontSize: '0.75rem' }}>Total</TableCell>
                          <TableCell align="right" sx={{ py: 1, fontWeight: 700, fontSize: '0.75rem' }}>{money(currencySummary.advance)}</TableCell>
                          <TableCell align="right" sx={{ py: 1, fontWeight: 700, fontSize: '0.75rem' }}>{money(currencySummary.settlement)}</TableCell>
                          <TableCell align="right" sx={{ py: 1, fontWeight: 700, fontSize: '0.75rem' }}>{money(currencySummary.total)}</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Stack>

              {/* ── Currency Summary (grand total) ── */}
              <Stack spacing={1}>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color: ACCENT, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Currency Summary
                </Typography>
                <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={HDR}>Currency</TableCell>
                        <TableCell align="right" sx={HDR}>Advance</TableCell>
                        <TableCell align="right" sx={HDR}>Settlement</TableCell>
                        <TableCell align="right" sx={HDR}>Total</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      <TableRow hover>
                        <TableCell sx={DW}>{currencySummary.currency || 'INR'}</TableCell>
                        <TableCell align="right" sx={DN}>{money(currencySummary.advance)}</TableCell>
                        <TableCell align="right" sx={DN}>{money(currencySummary.settlement)}</TableCell>
                        <TableCell align="right" sx={{ ...DN, fontWeight: 700 }}>{money(currencySummary.total)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
