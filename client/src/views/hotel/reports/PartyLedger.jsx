import { Fragment, useEffect, useState } from 'react';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowRightRoundedIcon from '@mui/icons-material/KeyboardArrowRightRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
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
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import useAuth from '../../../hooks/useAuth';
import { fetchPartyLedger, fetchPartyLedgerParties, fetchPartyLedgerSummary } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';

const HEADER_GRADIENT = 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)';
const ACCENT = '#1565c0';

const today = new Date().toISOString().split('T')[0];
// Indian financial year start (1 Apr) — a party ledger is normally read for the FY, like Tally's.
const fyStart = (() => {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-04-01`;
})();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Rows carry a plain YYYY-MM-DD string (IST day) — format by splitting, never via new Date(), so
// no timezone can shift the day.
function fmtDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}-${m[1].slice(2)}` : '—';
}
function amt(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
// Tally shows a party's balance as a plain figure; Dr = they owe us, Cr = we owe them (advance).
function bal(n) {
  const v = Number(n) || 0;
  return `${amt(Math.abs(v))} ${v < 0 ? 'Cr' : 'Dr'}`;
}

const SOURCE_LABEL = { hotel: 'Room', restaurant: 'Restaurant', banquet: 'Banquet', 'other-services': 'Other Services' };

const EXPORT_COLUMNS = [
  { key: 'date',        header: 'Date',        align: 'left',  width: 12 },
  { key: 'particulars', header: 'Particulars', align: 'left',  width: 28 },
  { key: 'voucherType', header: 'Vch Type',    align: 'left',  width: 14 },
  { key: 'billNo',      header: 'Vch No.',     align: 'left',  width: 18 },
  { key: 'party',       header: 'Party',       align: 'left',  width: 26 },
  { key: 'debit',       header: 'Debit',       align: 'right', width: 14 },
  { key: 'credit',      header: 'Credit',      align: 'right', width: 14 },
  { key: 'balance',     header: 'Balance',     align: 'right', width: 16 },
];

export default function PartyLedger() {
  const { printConfig } = useAuth();

  const [party, setParty] = useState('');
  const [dateFrom, setDateFrom] = useState(fyStart);
  const [dateTo, setDateTo] = useState(today);
  const [ledger, setLedger] = useState(null);
  const [searched, setSearched] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [partyOptions, setPartyOptions] = useState([]);

  // Group Summary mode
  const [summaryData, setSummaryData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  // Which party is drilled into (inline expand in summary table)
  const [drillParty, setDrillParty] = useState(null);
  const [drillLedger, setDrillLedger] = useState(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillExpanded, setDrillExpanded] = useState(() => new Set());
  const [hideNoActivity, setHideNoActivity] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPartyLedgerParties()
      .then((list) => { if (active) setPartyOptions(Array.isArray(list) ? list : []); })
      .catch(() => { if (active) setPartyOptions([]); });
    return () => { active = false; };
  }, []);

  async function runSearch(override) {
    const q = String(override ?? party).trim();
    if (!q) return;
    setLoading(true); setError('');
    setSummaryData(null); setSummaryError('');
    try {
      const data = await fetchPartyLedger({ party: q, dateFrom, dateTo });
      setLedger(data);
      setSearched(q);
      setExpanded(new Set());
    } catch (err) {
      setLedger(null);
      setError(err?.response?.data?.message || 'Failed to load ledger');
    } finally {
      setLoading(false);
    }
  }

  async function runSummary() {
    setSummaryLoading(true); setSummaryError('');
    setLedger(null); setError('');
    setDrillParty(null); setDrillLedger(null);
    try {
      const data = await fetchPartyLedgerSummary({ dateFrom, dateTo });
      setSummaryData(data);
    } catch (err) {
      setSummaryData(null);
      setSummaryError(err?.response?.data?.message || 'Failed to load summary');
    } finally {
      setSummaryLoading(false);
    }
  }

  async function drillInto(partyName) {
    if (drillParty === partyName) { setDrillParty(null); setDrillLedger(null); return; }
    setDrillParty(partyName); setDrillLedger(null); setDrillLoading(true); setDrillExpanded(new Set());
    try {
      const data = await fetchPartyLedger({ party: partyName, dateFrom, dateTo });
      setDrillLedger(data);
    } catch { setDrillLedger(null); }
    finally { setDrillLoading(false); }
  }

  const visibleSummaryData = hideNoActivity
    ? (summaryData || []).filter((row) => row.debit || row.credit)
    : summaryData;

  const rows = ledger?.rows || [];
  const multiParty = (ledger?.parties?.length || 0) > 1;
  // Collapsible receipts — a payment that covered several bills (e.g. one UPI at hotel checkout
  // paying Room + Restaurant + Other Services) carries `breakdown`; keyed by row index.
  const [expanded, setExpanded] = useState(() => new Set());
  const splitRowIdx = rows.map((r, i) => (r.breakdown?.length ? i : -1)).filter((i) => i >= 0);
  const allExpanded = splitRowIdx.length > 0 && splitRowIdx.every((i) => expanded.has(i));
  function toggleRow(i) {
    setExpanded((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; });
  }
  function toggleAll() { setExpanded(allExpanded ? new Set() : new Set(splitRowIdx)); }

  // Print/Excel follow what's on screen — expanded receipts export their breakdown as indented lines.
  function buildExportRows() {
    const out = [];
    rows.forEach((r, i) => {
      out.push({
        date: fmtDay(r.date), particulars: r.particulars, voucherType: r.voucherType,
        billNo: r.viaBillNo ? `${r.billNo} (via ${r.viaBillNo})` : r.billNo,
        party: r.party, debit: r.debit ? amt(r.debit) : '', credit: r.credit ? amt(r.credit) : '', balance: bal(r.balance),
      });
      if (expanded.has(i)) {
        (r.breakdown || []).forEach((p) => out.push({
          date: '', particulars: `    ↳ ${SOURCE_LABEL[p.source] || p.source}`, voucherType: '', billNo: p.billNo,
          party: '', debit: '', credit: amt(p.amount), balance: '',
        }));
      }
    });
    return out;
  }
  function buildExportTotals() {
    return {
      date: '', particulars: `Opening ${bal(ledger.opening)}`, voucherType: '', billNo: '', party: 'Total',
      debit: amt(ledger.totalDebit), credit: amt(ledger.totalCredit), balance: `Closing ${bal(ledger.closing)}`,
    };
  }
  function exportTitle() { return `Party Ledger — ${searched}`; }
  function exportSubtitle() {
    return `${multiParty ? `Parties: ${ledger.parties.join(', ')} · ` : ''}Period: ${fmtDay(dateFrom)} to ${fmtDay(dateTo)}`;
  }
  function handleExportPdf() {
    printReport({
      printConfig,
      title: exportTitle(),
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
        fileName: `party-ledger-${searched.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${today}.xlsx`,
        sheetName: 'Party Ledger',
        title: exportTitle(),
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const HDR = { fontWeight: 700, fontSize: '0.72rem', py: 1, px: 1, bgcolor: ACCENT, color: '#fff !important', whiteSpace: 'nowrap' };
  const CELL = { py: 0.6, px: 1, fontSize: '0.78rem', verticalAlign: 'top' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12 }}>
          <MainCard
            border boxShadow
            title="Party Ledger"
            secondary={
              <ReportExportMenu
                disabled={!ledger || rows.length === 0}
                exporting={exporting}
                onExportPdf={handleExportPdf}
                onExportExcel={handleExportExcel}
                sx={{ background: HEADER_GRADIENT }}
              />
            }
          >
            <Stack spacing={2.5}>
              <Typography variant="caption" color="text.secondary">
                Tally-style statement for one company or guest — every bill raised is a Debit, every payment actually received is a Credit (dated the day the money came in). Closing Balance is what the party still owes.
              </Typography>

              <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
                <Grid container spacing={1.5} alignItems="flex-end">
                  <Grid size={{ xs: 12, sm: 12, md: 5 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company / Guest *</Typography>
                      {/* freeSolo: pick a company from the list, or type any guest/partial name. */}
                      <Autocomplete
                        freeSolo
                        options={partyOptions}
                        inputValue={party}
                        onInputChange={(_, v) => setParty(v || '')}
                        onChange={(_, v) => { if (v) { setParty(v); runSearch(v); } }}
                        filterOptions={(opts, { inputValue }) => {
                          const n = inputValue.trim().toLowerCase();
                          return (n ? opts.filter((o) => o.toLowerCase().includes(n)) : opts).slice(0, 200);
                        }}
                        renderInput={(params) => (
                          <TextField {...params} fullWidth size="small" placeholder="Select company or type a name"
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.defaultPrevented) runSearch(); }}
                            InputProps={{
                              ...params.InputProps,
                              startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment>,
                            }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        )}
                      />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4, md: 2.5 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                      <TextField fullWidth size="small" type="date" value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4, md: 2.5 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                      <TextField fullWidth size="small" type="date" value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 2, md: 1.5 }}>
                    <Button fullWidth variant="contained" disabled={!party.trim() || loading} onClick={() => runSearch()}
                      sx={{ borderRadius: 2, background: HEADER_GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
                      {loading ? 'Loading…' : 'Show Ledger'}
                    </Button>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 2, md: 1.5 }}>
                    <Button fullWidth variant="outlined" disabled={summaryLoading}
                      onClick={runSummary}
                      startIcon={summaryLoading ? <CircularProgress size={14} /> : <PeopleAltRoundedIcon fontSize="small" />}
                      sx={{ borderRadius: 2, borderColor: ACCENT, color: ACCENT, '&:hover': { bgcolor: alpha(ACCENT, 0.06) }, whiteSpace: 'nowrap' }}>
                      {summaryLoading ? 'Loading…' : 'Group Summary'}
                    </Button>
                  </Grid>
                </Grid>
              </Paper>

              {error && <Typography color="error" variant="body2">{error}</Typography>}
              {summaryError && <Typography color="error" variant="body2">{summaryError}</Typography>}

              {/* ── Group Summary Table (Tally-style Sundry Debtors) ── */}
              {summaryData && (
                <>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                    <PeopleAltRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                    <Typography sx={{ fontWeight: 700, fontSize: 14, color: ACCENT }}>
                      Group Summary — {fmtDay(dateFrom)} to {fmtDay(dateTo)}
                    </Typography>
                    <Chip size="small" label={`${visibleSummaryData.length} parties`}
                      sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                    <FormControlLabel
                      sx={{ ml: { xs: 0, sm: 'auto' }, mr: 0 }}
                      control={
                        <Checkbox size="small" checked={hideNoActivity}
                          onChange={(e) => setHideNoActivity(e.target.checked)} />
                      }
                      label={<Typography variant="caption" sx={{ fontWeight: 600 }}>Hide parties with no activity this period</Typography>}
                    />
                  </Stack>

                  <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 560 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={HDR}>Particulars</TableCell>
                          <TableCell align="right" sx={HDR}>Debit</TableCell>
                          <TableCell align="right" sx={HDR}>Credit</TableCell>
                          <TableCell align="right" sx={HDR}>Closing Balance</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {visibleSummaryData.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={4}>
                              <Box sx={{ py: 5, textAlign: 'center' }}>
                                <AccountBalanceRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
                                <Typography variant="h5" color="text.secondary">
                                  {hideNoActivity && summaryData.length > 0 ? 'No parties with activity in this period' : 'No transactions in this period'}
                                </Typography>
                              </Box>
                            </TableCell>
                          </TableRow>
                        ) : visibleSummaryData.map((row) => {
                          const isOpen = drillParty === row.party;
                          return (
                            <Fragment key={row.party}>
                              <TableRow hover onClick={() => drillInto(row.party)}
                                sx={{ cursor: 'pointer', bgcolor: isOpen ? alpha(ACCENT, 0.06) : undefined }}>
                                <TableCell sx={{ ...CELL, fontWeight: 700 }}>
                                  <Stack direction="row" spacing={0.5} alignItems="center">
                                    {isOpen
                                      ? <KeyboardArrowDownRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                                      : <KeyboardArrowRightRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />}
                                    <span>{row.party}</span>
                                  </Stack>
                                </TableCell>
                                <TableCell align="right" sx={{ ...CELL, fontWeight: 600 }}>{amt(row.debit)}</TableCell>
                                <TableCell align="right" sx={{ ...CELL, fontWeight: 600, color: '#2e7d32' }}>{amt(row.credit)}</TableCell>
                                <TableCell align="right" sx={{ ...CELL, fontWeight: 700, whiteSpace: 'nowrap', color: row.closing > 0 ? '#c62828' : row.closing < 0 ? '#2e7d32' : undefined }}>{bal(row.closing)}</TableCell>
                              </TableRow>

                              {/* Inline drill-down — that party's full ledger */}
                              <TableRow sx={{ p: 0 }}>
                                <TableCell colSpan={4} sx={{ p: 0, border: 0 }}>
                                  <Collapse in={isOpen} unmountOnExit>
                                    <Box sx={{ bgcolor: alpha(ACCENT, 0.03), borderTop: '1px solid', borderBottom: '1px solid', borderColor: alpha(ACCENT, 0.15), px: 2, py: 1.5 }}>
                                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                                        <Tooltip title="Back to summary" arrow>
                                          <IconButton size="small" onClick={(e) => { e.stopPropagation(); setDrillParty(null); setDrillLedger(null); }}
                                            sx={{ bgcolor: alpha(ACCENT, 0.1), color: ACCENT, borderRadius: 1.5, '&:hover': { bgcolor: alpha(ACCENT, 0.18) } }}>
                                            <ArrowBackRoundedIcon fontSize="small" />
                                          </IconButton>
                                        </Tooltip>
                                        <Typography sx={{ fontWeight: 700, fontSize: 13, color: ACCENT }}>{row.party} — Ledger</Typography>
                                        {drillLoading && <CircularProgress size={14} sx={{ color: ACCENT }} />}
                                      </Stack>

                                      {drillLedger && drillParty === row.party && (() => {
                                        const drows = drillLedger.rows || [];
                                        return (
                                          <>
                                            <Grid container spacing={1} sx={{ mb: 1.5 }}>
                                              {[['Opening', bal(drillLedger.opening), ACCENT], ['Debit', amt(drillLedger.totalDebit), '#c62828'], ['Credit', amt(drillLedger.totalCredit), '#2e7d32'], ['Closing', bal(drillLedger.closing), '#e65100']].map(([lbl, val, col]) => (
                                                <Grid key={lbl} size={{ xs: 6, sm: 3 }}>
                                                  <Box sx={{ p: 1, borderRadius: 2, border: '1.5px solid', borderColor: alpha(col, 0.24), bgcolor: alpha(col, 0.06) }}>
                                                    <Typography sx={{ fontSize: 13, fontWeight: 800, color: col }}>{val}</Typography>
                                                    <Typography sx={{ fontSize: 10, fontWeight: 600, color: 'text.secondary' }}>{lbl}</Typography>
                                                  </Box>
                                                </Grid>
                                              ))}
                                            </Grid>
                                            <TableContainer sx={{ borderRadius: 1.5, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                                              <Table size="small" sx={{ minWidth: 620 }}>
                                                <TableHead>
                                                  <TableRow>
                                                    <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Date</TableCell>
                                                    <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Particulars</TableCell>
                                                    <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Vch Type</TableCell>
                                                    <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Vch No.</TableCell>
                                                    <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Debit</TableCell>
                                                    <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Credit</TableCell>
                                                    <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Balance</TableCell>
                                                  </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                  <TableRow sx={{ bgcolor: alpha(ACCENT, 0.06) }}>
                                                    <TableCell colSpan={6} sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>Opening Balance</TableCell>
                                                    <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{bal(drillLedger.opening)}</TableCell>
                                                  </TableRow>
                                                  {drows.length === 0 ? (
                                                    <TableRow><TableCell colSpan={7} sx={{ textAlign: 'center', py: 2, color: 'text.secondary', fontSize: '0.75rem' }}>No transactions in this period</TableCell></TableRow>
                                                  ) : drows.map((r, i) => {
                                                    const hasSplit = !!r.breakdown?.length;
                                                    const dopen   = hasSplit && drillExpanded.has(i);
                                                    return (
                                                      <Fragment key={`d_${r.source}_${r.billNo}_${i}`}>
                                                        <TableRow hover onClick={hasSplit ? () => setDrillExpanded((p) => { const n = new Set(p); n.has(i) ? n.delete(i) : n.add(i); return n; }) : undefined}
                                                          sx={hasSplit ? { cursor: 'pointer' } : undefined}>
                                                          <TableCell sx={{ ...CELL, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{fmtDay(r.date)}</TableCell>
                                                          <TableCell sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600 }}>
                                                            <Stack direction="row" spacing={0.5} alignItems="center">
                                                              {hasSplit && (dopen ? <KeyboardArrowDownRoundedIcon sx={{ fontSize: 15, color: ACCENT }} /> : <KeyboardArrowRightRoundedIcon sx={{ fontSize: 15, color: ACCENT }} />)}
                                                              <span>{r.particulars}</span>
                                                              {hasSplit && <Chip size="small" label={`${r.breakdown.length} bills`} sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />}
                                                            </Stack>
                                                          </TableCell>
                                                          <TableCell sx={{ ...CELL, fontSize: '0.72rem', color: 'text.secondary' }}>{r.voucherType}</TableCell>
                                                          <TableCell sx={{ ...CELL, fontSize: '0.72rem', fontFamily: 'monospace' }}>
                                                            {r.billNo}
                                                            {r.viaBillNo && <Typography component="div" sx={{ fontSize: 9.5, color: 'text.secondary' }}>via {r.viaBillNo}</Typography>}
                                                          </TableCell>
                                                          <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600 }}>{r.debit ? amt(r.debit) : ''}</TableCell>
                                                          <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600, color: '#2e7d32' }}>{r.credit ? amt(r.credit) : ''}</TableCell>
                                                          <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{bal(r.balance)}</TableCell>
                                                        </TableRow>
                                                        {dopen && r.breakdown.map((p, j) => (
                                                          <TableRow key={`d_${i}_b${j}`} sx={{ bgcolor: alpha(ACCENT, 0.03) }}>
                                                            <TableCell sx={CELL} /><TableCell sx={{ ...CELL, pl: 3.5, fontSize: '0.7rem', color: 'text.secondary' }}>↳ {SOURCE_LABEL[p.source] || p.source}</TableCell>
                                                            <TableCell sx={CELL} /><TableCell sx={{ ...CELL, fontFamily: 'monospace', fontSize: '0.7rem', color: 'text.secondary' }}>{p.billNo}</TableCell>
                                                            <TableCell sx={CELL} /><TableCell align="right" sx={{ ...CELL, fontSize: '0.7rem', color: '#2e7d32' }}>{amt(p.amount)}</TableCell>
                                                            <TableCell sx={CELL} />
                                                          </TableRow>
                                                        ))}
                                                      </Fragment>
                                                    );
                                                  })}
                                                  <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                                                    <TableCell colSpan={4} sx={{ ...CELL, fontWeight: 800, fontSize: '0.72rem' }}>Closing Balance</TableCell>
                                                    <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{amt(drillLedger.totalDebit)}</TableCell>
                                                    <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{amt(drillLedger.totalCredit)}</TableCell>
                                                    <TableCell align="right" sx={{ ...CELL, fontWeight: 800, fontSize: '0.72rem' }}>{bal(drillLedger.closing)}</TableCell>
                                                  </TableRow>
                                                </TableBody>
                                              </Table>
                                            </TableContainer>
                                          </>
                                        );
                                      })()}
                                    </Box>
                                  </Collapse>
                                </TableCell>
                              </TableRow>
                            </Fragment>
                          );
                        })}

                        {/* Grand Total row */}
                        {visibleSummaryData.length > 0 && (() => {
                          const totD = visibleSummaryData.reduce((s, r) => s + r.debit, 0);
                          const totC = visibleSummaryData.reduce((s, r) => s + r.credit, 0);
                          const totB = visibleSummaryData.reduce((s, r) => s + r.closing, 0);
                          return (
                            <TableRow sx={{ bgcolor: alpha(ACCENT, 0.12) }}>
                              <TableCell sx={{ ...CELL, fontWeight: 800 }}>Grand Total</TableCell>
                              <TableCell align="right" sx={{ ...CELL, fontWeight: 800 }}>{amt(totD)}</TableCell>
                              <TableCell align="right" sx={{ ...CELL, fontWeight: 800, color: '#2e7d32' }}>{amt(totC)}</TableCell>
                              <TableCell align="right" sx={{ ...CELL, fontWeight: 800 }}>{bal(totB)}</TableCell>
                            </TableRow>
                          );
                        })()}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  <Divider />
                </>
              )}

              {ledger && (
                <>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                    {ledger.parties.length === 0
                      ? <Chip size="small" label="No party matched" />
                      : ledger.parties.map((p) => (
                        <Chip key={p} size="small" label={p} sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
                      ))}
                    {splitRowIdx.length > 0 && (
                      <Button size="small" variant="outlined" onClick={toggleAll} sx={{ ml: 'auto', borderRadius: 2 }}>
                        {allExpanded ? 'Collapse All' : 'Expand All'}
                      </Button>
                    )}
                  </Stack>

                  <Grid container spacing={1.5}>
                    {[
                      ['Opening Balance', bal(ledger.opening), ACCENT],
                      ['Total Debit', amt(ledger.totalDebit), '#c62828'],
                      ['Total Credit', amt(ledger.totalCredit), '#2e7d32'],
                      ['Closing Balance', bal(ledger.closing), '#e65100'],
                    ].map(([label, value, color]) => (
                      <Grid key={label} size={{ xs: 6, sm: 3 }}>
                        <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(color, 0.24), bgcolor: alpha(color, 0.06) }}>
                          <Typography sx={{ fontSize: 16, fontWeight: 800, color, lineHeight: 1.2 }}>{value}</Typography>
                          <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>{label}</Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>

                  <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 820 }}>
                      <TableHead>
                        <TableRow>
                          <TableCell sx={HDR}>Date</TableCell>
                          <TableCell sx={HDR}>Particulars</TableCell>
                          {multiParty && <TableCell sx={HDR}>Party</TableCell>}
                          <TableCell sx={HDR}>Vch Type</TableCell>
                          <TableCell sx={HDR}>Vch No.</TableCell>
                          <TableCell align="right" sx={HDR}>Debit</TableCell>
                          <TableCell align="right" sx={HDR}>Credit</TableCell>
                          <TableCell align="right" sx={HDR}>Balance</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        <TableRow sx={{ bgcolor: alpha(ACCENT, 0.06) }}>
                          <TableCell colSpan={multiParty ? 7 : 6} sx={{ ...CELL, fontWeight: 700 }}>Opening Balance</TableCell>
                          <TableCell align="right" sx={{ ...CELL, fontWeight: 700 }}>{bal(ledger.opening)}</TableCell>
                        </TableRow>
                        {rows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={multiParty ? 8 : 7}>
                              <Box sx={{ py: 5, textAlign: 'center' }}>
                                <AccountBalanceRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
                                <Typography variant="h5" color="text.secondary">No transactions in this period</Typography>
                              </Box>
                            </TableCell>
                          </TableRow>
                        ) : rows.map((r, i) => {
                          const hasSplit = !!r.breakdown?.length;
                          const open = hasSplit && expanded.has(i);
                          return (
                            <Fragment key={`${r.source}_${r.billNo}_${i}`}>
                              <TableRow hover onClick={hasSplit ? () => toggleRow(i) : undefined} sx={hasSplit ? { cursor: 'pointer' } : undefined}>
                                <TableCell sx={{ ...CELL, whiteSpace: 'nowrap' }}>{fmtDay(r.date)}</TableCell>
                                <TableCell sx={{ ...CELL, fontWeight: 700 }}>
                                  <Stack direction="row" spacing={0.5} alignItems="center">
                                    {hasSplit && (open
                                      ? <KeyboardArrowDownRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                                      : <KeyboardArrowRightRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />)}
                                    <span>{r.particulars}</span>
                                    {hasSplit && <Chip size="small" label={`${r.breakdown.length} bills`} sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />}
                                  </Stack>
                                </TableCell>
                                {multiParty && <TableCell sx={CELL}>{r.party}</TableCell>}
                                <TableCell sx={{ ...CELL, color: 'text.secondary' }}>{r.voucherType}</TableCell>
                                <TableCell sx={{ ...CELL, fontFamily: 'monospace' }}>
                                  {r.billNo}
                                  {r.viaBillNo && (
                                    <Typography component="div" sx={{ fontSize: 10.5, color: 'text.secondary', fontFamily: 'inherit' }}>via {r.viaBillNo}</Typography>
                                  )}
                                </TableCell>
                                <TableCell align="right" sx={{ ...CELL, fontWeight: 600 }}>{r.debit ? amt(r.debit) : ''}</TableCell>
                                <TableCell align="right" sx={{ ...CELL, fontWeight: 600, color: '#2e7d32' }}>{r.credit ? amt(r.credit) : ''}</TableCell>
                                <TableCell align="right" sx={{ ...CELL, whiteSpace: 'nowrap' }}>{bal(r.balance)}</TableCell>
                              </TableRow>
                              {open && r.breakdown.map((p, j) => (
                                <TableRow key={`${i}_b${j}`} sx={{ bgcolor: alpha(ACCENT, 0.03) }}>
                                  <TableCell sx={CELL} />
                                  <TableCell sx={{ ...CELL, pl: 4, color: 'text.secondary' }}>↳ {SOURCE_LABEL[p.source] || p.source}</TableCell>
                                  {multiParty && <TableCell sx={CELL} />}
                                  <TableCell sx={CELL} />
                                  <TableCell sx={{ ...CELL, fontFamily: 'monospace', color: 'text.secondary' }}>{p.billNo}</TableCell>
                                  <TableCell sx={CELL} />
                                  <TableCell align="right" sx={{ ...CELL, color: '#2e7d32' }}>{amt(p.amount)}</TableCell>
                                  <TableCell sx={CELL} />
                                </TableRow>
                              ))}
                            </Fragment>
                          );
                        })}
                        <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                          <TableCell colSpan={multiParty ? 5 : 4} sx={{ ...CELL, fontWeight: 700 }}>Current Total</TableCell>
                          <TableCell align="right" sx={{ ...CELL, fontWeight: 700 }}>{amt(ledger.totalDebit)}</TableCell>
                          <TableCell align="right" sx={{ ...CELL, fontWeight: 700 }}>{amt(ledger.totalCredit)}</TableCell>
                          <TableCell />
                        </TableRow>
                        <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                          <TableCell colSpan={multiParty ? 7 : 6} sx={{ ...CELL, fontWeight: 800 }}>Closing Balance</TableCell>
                          <TableCell align="right" sx={{ ...CELL, fontWeight: 800 }}>{bal(ledger.closing)}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </TableContainer>
                </>
              )}
            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
