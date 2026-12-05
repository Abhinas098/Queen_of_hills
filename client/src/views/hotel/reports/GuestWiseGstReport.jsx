import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchHotelTransactions } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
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

// Teal, reused from HotelBillingDialog.jsx / BookingType.jsx master — this report is
// fundamentally a billing/tax report, so ties to the existing billing-module color.
const HEADER_GRADIENT = 'linear-gradient(135deg, #00695c 0%, #00897b 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: '#',              align: 'center', width: 5  },
  { key: 'date',    header: 'Date',           align: 'center', width: 12 },
  { key: 'guest',   header: 'Guest Name',     align: 'left',   width: 20 },
  { key: 'company', header: 'Company Name',   align: 'left',   width: 18 },
  { key: 'billNo',  header: 'Bill No.',       align: 'left',   width: 16 },
  { key: 'taxable', header: 'Taxable Value',  align: 'right',  width: 14 },
  { key: 'tax',     header: 'Tax Value',      align: 'right',  width: 13 },
  { key: 'invoice', header: 'Invoice Value',  align: 'right',  width: 14 },
  { key: 'gstin',   header: 'Party GSTIN No.', align: 'left',  width: 16 },
];

const COLS = [
  { key: 'sno',     label: '#',               w: '4%',  align: 'center' },
  { key: 'date',    label: 'Date',             w: '9%',  align: 'center' },
  { key: 'guest',   label: 'Guest Name',       w: '17%', align: 'left'   },
  { key: 'company', label: 'Company Name',     w: '14%', align: 'left'   },
  { key: 'billNo',  label: 'Bill No.',         w: '13%', align: 'left'   },
  { key: 'taxable', label: 'Taxable Value',    w: '12%', align: 'right'  },
  { key: 'tax',     label: 'Tax Value',        w: '11%', align: 'right'  },
  { key: 'invoice', label: 'Invoice Value',    w: '12%', align: 'right'  },
  { key: 'gstin',   label: 'Party GSTIN No.',  w: '8%',  align: 'left'   },
];

export default function GuestWiseGstReport() {
  const dispatch      = useDispatch();
  const { printConfig } = useAuth();
  const rawTx         = useSelector((s) => s.hotel.transactions);
  const loading       = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchHotelTransactions({}));   // no status filter — void bills excluded client-side below
  }, [dispatch]);

  // toLocalDateStr, not toISOString().split('T')[0] (UTC) — for an India-based tenant
  // (UTC+5:30), reading "today" via UTC digits shows YESTERDAY's date for roughly the first
  // 5.5 hours after local midnight (fixed 2026-07-13, same root cause as the paidAt bucketing
  // fix below).
  const today        = toLocalDateStr(new Date());
  const firstOfMonth = today.slice(0, 8) + '01';

  // ── Flatten transactions into report rows ───────────────────────────────────
  const ROWS = useMemo(() => rawTx
    .filter((t) => t.status !== 'void')
    .map((t) => ({
      id: t._id,
      // paidAt is a UTC ISO string over the wire — convert to local calendar date, not slice
      // raw UTC digits, or a bill settled ~00:00–05:29 IST shows/filters one day early
      // (2026-07-13 fix, same bug as DayEndReport.jsx/ManagerReport.jsx).
      date: t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : '',
      guest: t.guestName || '',
      company: t.companyName || '',
      billNo: t.billNo || t.invoiceNumber || '—',
      taxableValue: Number(t.taxableValue) || 0,
      taxValue: Number(t.taxAmount) || 0,
      invoiceValue: Number(t.totalAmount) || 0,
      gstin: t.gstin || '',
    })), [rawTx]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [fromDate, setFromDate]         = useState(firstOfMonth);
  const [toDate, setToDate]             = useState(today);
  const [companySearch, setCompanySearch] = useState('');
  const [gstinSearch, setGstinSearch]   = useState('');
  const [page, setPage]                 = useState(0);
  const [rpp, setRpp]                   = useState(10);
  const [filtersOpen, setFiltersOpen]   = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (fromDate && r.date && r.date < fromDate) return false;
    if (toDate   && r.date && r.date > toDate)   return false;
    if (companySearch && !r.company.toLowerCase().includes(companySearch.toLowerCase())) return false;
    if (gstinSearch    && !r.gstin.toLowerCase().includes(gstinSearch.toLowerCase()))     return false;
    return true;
  }), [ROWS, fromDate, toDate, companySearch, gstinSearch]);

  useMemo(() => { setPage(0); }, [fromDate, toDate, companySearch, gstinSearch]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setFromDate(firstOfMonth); setToDate(today); setCompanySearch(''); setGstinSearch('');
  }
  const filtersActive = companySearch || gstinSearch || fromDate !== firstOfMonth || toDate !== today;

  const totalTaxable = filtered.reduce((s, r) => s + r.taxableValue, 0);
  const totalTax     = filtered.reduce((s, r) => s + r.taxValue, 0);
  const totalInvoice = filtered.reduce((s, r) => s + r.invoiceValue, 0);
  const gstBillCount  = filtered.filter((r) => r.gstin).length;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      date: fmtD(r.date),
      guest: r.guest || '—',
      company: r.company || '—',
      billNo: r.billNo,
      taxable: money(r.taxableValue),
      tax: money(r.taxValue),
      invoice: money(r.invoiceValue),
      gstin: r.gstin || '—',
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', date: '', guest: '', company: '', billNo: 'Total',
      taxable: money(totalTaxable), tax: money(totalTax), invoice: money(totalInvoice), gstin: '',
    };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${filtered.length} invoice${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Guest Wise GST Report',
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
        fileName: `guest-wise-gst-${fromDate}_to_${toDate}.xlsx`,
        sheetName: 'Guest Wise GST',
        title: 'Guest Wise GST Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const KPI = [
    { label: 'Invoices',       value: filtered.length,     color: '#00695c' },
    { label: 'GST Invoices',   value: gstBillCount,         color: '#1565c0' },
    { label: 'Taxable Value',  value: money(totalTaxable),  color: '#6a1b9a' },
    { label: 'Tax Value',      value: money(totalTax),      color: '#e65100' },
    { label: 'Invoice Value',  value: money(totalInvoice),  color: '#2e7d32' },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.72rem', py: 1, px: 0.9,
    bgcolor: '#00695c', color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Guest Wise GST Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} invoice${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#00695c', 0.1), color: '#00695c' }} />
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

              {/* ── KPI summary cards ── */}
              <Grid container spacing={1.5}>
                {KPI.map(({ label, value, color }) => (
                  <Grid key={label} size={{ xs: 6, sm: 4, md: 2.4 }}>
                    <Box sx={{
                      p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(color, 0.24),
                      bgcolor: alpha(color, 0.06), textAlign: 'center',
                    }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color, lineHeight: 1.15 }}>{value}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{label}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#00695c', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#00695c', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                          <TextField fullWidth size="small" type="date" value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                          <TextField fullWidth size="small" type="date" value={toDate}
                            onChange={(e) => setToDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company</Typography>
                          <TextField fullWidth size="small" placeholder="Search company…" value={companySearch}
                            onChange={(e) => setCompanySearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Party GSTIN</Typography>
                          <TextField fullWidth size="small" placeholder="Search GSTIN…" value={gstinSearch}
                            onChange={(e) => setGstinSearch(e.target.value)}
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

              {/* ── Table — contained horizontal scroll on narrow screens (agent.md §10) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 980 }}>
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
                              {loading ? 'Loading GST invoices…' : 'No invoices found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Settled hotel bills within the selected range will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#00695c', 0.02);
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#00695c', 0.06) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.date)}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 600 }}>{r.guest || '—'}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.company || '—'}</TableCell>
                              <TableCell sx={{ ...DW, fontFamily: 'monospace', fontWeight: 700, color: '#00695c' }}>{r.billNo}</TableCell>
                              <TableCell align="right" sx={DN}>{money(r.taxableValue)}</TableCell>
                              <TableCell align="right" sx={{ ...DN, color: '#e65100', fontWeight: 600 }}>{money(r.taxValue)}</TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: '#2e7d32' }}>{money(r.invoiceValue)}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary', fontFamily: 'monospace', fontSize: '0.68rem' }}>{r.gstin || '—'}</TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row — always the full filtered set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#00695c', 0.09) }}>
                          <TableCell colSpan={5} sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} invoice{filtered.length !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(totalTaxable)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#e65100' }}>{money(totalTax)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'success.dark', whiteSpace: 'nowrap' }}>
                              {money(totalInvoice)}
                            </Typography>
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
                    const val    = opt === 'ALL' ? -1 : opt;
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
                      onClick={() => setPage(0)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>«</Button>
                    <Button size="small" variant="outlined" disabled={page === 0}
                      onClick={() => setPage((p) => p - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>‹</Button>
                    {Array.from({ length: totalPages }, (_, idx) => idx)
                      .filter((idx) => idx === 0 || idx === totalPages - 1 || Math.abs(idx - page) <= 1)
                      .reduce((acc, idx, i, arr) => {
                        if (i > 0 && idx - arr[i - 1] > 1) acc.push('…');
                        acc.push(idx);
                        return acc;
                      }, [])
                      .map((item, i) =>
                        item === '…' ? (
                          <Typography key={`ellipsis-${i}`} sx={{ fontSize: '0.72rem', color: 'text.disabled', px: 0.5 }}>…</Typography>
                        ) : (
                          <Button key={item} size="small" variant={item === page ? 'contained' : 'outlined'}
                            onClick={() => setPage(item)}
                            sx={{
                              minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', fontWeight: 700,
                              ...(item === page ? { background: HEADER_GRADIENT, color: '#fff' } : { borderColor: 'divider', color: 'text.secondary' }),
                            }}>
                            {item + 1}
                          </Button>
                        )
                      )}
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage((p) => p + 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>›</Button>
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage(totalPages - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>»</Button>
                    <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                      {page * rpp + 1}–{Math.min((page + 1) * rpp, filtered.length)} of {filtered.length}
                    </Typography>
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
