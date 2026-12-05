import { Fragment, useEffect, useState } from 'react';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowRightRoundedIcon from '@mui/icons-material/KeyboardArrowRightRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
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
import { fetchThirdPartyLedgerSummary, fetchThirdPartyLedger } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';

const HEADER_GRADIENT = 'linear-gradient(135deg, #ef6c00 0%, #f57c00 100%)';
const ACCENT = '#ef6c00';

const today = new Date().toISOString().split('T')[0];
const fyStart = (() => {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-04-01`;
})();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}-${m[1].slice(2)}` : '—';
}
function amt(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function bal(n) {
  const v = Number(n) || 0;
  return `${amt(Math.abs(v))} ${v < 0 ? 'Cr' : 'Dr'}`;
}

const EXPORT_COLUMNS = [
  { key: 'date',        header: 'Date',        align: 'left',  width: 12 },
  { key: 'particulars', header: 'Particulars', align: 'left',  width: 24 },
  { key: 'voucherType', header: 'Vch Type',    align: 'left',  width: 14 },
  { key: 'billNo',      header: 'Vch No.',     align: 'left',  width: 18 },
  { key: 'guestName',   header: 'Guest',       align: 'left',  width: 22 },
  { key: 'debit',       header: 'Debit',       align: 'right', width: 14 },
  { key: 'credit',      header: 'Credit',      align: 'right', width: 14 },
  { key: 'balance',     header: 'Balance',     align: 'right', width: 16 },
];

export default function ThirdPartyLedger() {
  const { printConfig } = useAuth();

  const [dateFrom, setDateFrom] = useState(fyStart);
  const [dateTo, setDateTo] = useState(today);

  const [summaryData, setSummaryData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');

  const [drillChannel, setDrillChannel] = useState(null);
  const [drillLedger, setDrillLedger] = useState(null);
  const [drillLoading, setDrillLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function loadSummary() {
    setSummaryLoading(true); setSummaryError('');
    setDrillChannel(null); setDrillLedger(null);
    try {
      const data = await fetchThirdPartyLedgerSummary({ dateFrom, dateTo });
      setSummaryData(data);
    } catch (err) {
      setSummaryData(null);
      setSummaryError(err?.response?.data?.message || 'Failed to load third party ledger');
    } finally {
      setSummaryLoading(false);
    }
  }

  useEffect(() => { loadSummary(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dateFrom, dateTo]);

  async function drillInto(channel) {
    if (drillChannel === channel) { setDrillChannel(null); setDrillLedger(null); return; }
    setDrillChannel(channel); setDrillLedger(null); setDrillLoading(true);
    try {
      const data = await fetchThirdPartyLedger({ channel, dateFrom, dateTo });
      setDrillLedger(data);
    } catch { setDrillLedger(null); }
    finally { setDrillLoading(false); }
  }

  const rows = drillLedger?.rows || [];

  function buildExportRows() {
    return rows.map((r) => ({
      date: fmtDay(r.date), particulars: r.particulars, voucherType: r.voucherType, billNo: r.billNo,
      guestName: r.guestName || '—', debit: r.debit ? amt(r.debit) : '', credit: r.credit ? amt(r.credit) : '', balance: bal(r.balance),
    }));
  }
  function buildExportTotals() {
    return {
      date: '', particulars: `Opening ${bal(drillLedger.opening)}`, voucherType: '', billNo: '', guestName: 'Total',
      debit: amt(drillLedger.totalDebit), credit: amt(drillLedger.totalCredit), balance: `Closing ${bal(drillLedger.closing)}`,
    };
  }
  function exportTitle() { return `Third Party Ledger — ${drillChannel}`; }
  function exportSubtitle() { return `Period: ${fmtDay(dateFrom)} to ${fmtDay(dateTo)}`; }
  function handleExportPdf() {
    printReport({
      printConfig, title: exportTitle(), subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  }
  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `third-party-ledger-${(drillChannel || 'all').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${today}.xlsx`,
        sheetName: 'Third Party Ledger', title: exportTitle(), subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS, rows: buildExportRows(), totalsRow: buildExportTotals(),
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
            title="Third Party Ledger"
            secondary={
              <ReportExportMenu
                disabled={!drillLedger || rows.length === 0}
                exporting={exporting}
                onExportPdf={handleExportPdf}
                onExportExcel={handleExportExcel}
                sx={{ background: HEADER_GRADIENT }}
              />
            }
          >
            <Stack spacing={2.5}>
              <Typography variant="caption" color="text.secondary">
                Tally-style statement per OTA/booking channel (Hotel room revenue only) — every room sale raised through that channel is a Debit, every payment actually received is a Credit. Closing Balance is what is still outstanding against that channel.
              </Typography>

              <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
                <Grid container spacing={1.5} alignItems="flex-end">
                  <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                      <TextField fullWidth size="small" type="date" value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4, md: 3 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                      <TextField fullWidth size="small" type="date" value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                </Grid>
              </Paper>

              {summaryError && <Typography color="error" variant="body2">{summaryError}</Typography>}

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                <PublicRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 14, color: ACCENT }}>
                  Channel Summary — {fmtDay(dateFrom)} to {fmtDay(dateTo)}
                </Typography>
                {summaryLoading && <CircularProgress size={14} sx={{ color: ACCENT }} />}
                <Chip size="small" label={`${(summaryData || []).length} channels`}
                  sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
              </Stack>

              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 560 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={HDR}>Channel</TableCell>
                      <TableCell align="right" sx={HDR}>Debit</TableCell>
                      <TableCell align="right" sx={HDR}>Credit</TableCell>
                      <TableCell align="right" sx={HDR}>Closing Balance</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {!summaryData || summaryData.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4}>
                          <Box sx={{ py: 5, textAlign: 'center' }}>
                            <AccountBalanceRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {summaryLoading ? 'Loading…' : 'No third-party channel activity in this period'}
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : summaryData.map((row) => {
                      const isOpen = drillChannel === row.channel;
                      return (
                        <Fragment key={row.channel}>
                          <TableRow hover onClick={() => drillInto(row.channel)}
                            sx={{ cursor: 'pointer', bgcolor: isOpen ? alpha(ACCENT, 0.06) : undefined }}>
                            <TableCell sx={{ ...CELL, fontWeight: 700 }}>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                {isOpen
                                  ? <KeyboardArrowDownRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                                  : <KeyboardArrowRightRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />}
                                <span>{row.channel}</span>
                              </Stack>
                            </TableCell>
                            <TableCell align="right" sx={{ ...CELL, fontWeight: 600 }}>{amt(row.debit)}</TableCell>
                            <TableCell align="right" sx={{ ...CELL, fontWeight: 600, color: '#2e7d32' }}>{amt(row.credit)}</TableCell>
                            <TableCell align="right" sx={{ ...CELL, fontWeight: 700, whiteSpace: 'nowrap', color: row.closing > 0 ? '#c62828' : row.closing < 0 ? '#2e7d32' : undefined }}>{bal(row.closing)}</TableCell>
                          </TableRow>

                          <TableRow sx={{ p: 0 }}>
                            <TableCell colSpan={4} sx={{ p: 0, border: 0 }}>
                              <Collapse in={isOpen} unmountOnExit>
                                <Box sx={{ bgcolor: alpha(ACCENT, 0.03), borderTop: '1px solid', borderBottom: '1px solid', borderColor: alpha(ACCENT, 0.15), px: 2, py: 1.5 }}>
                                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                                    <Tooltip title="Back to summary" arrow>
                                      <IconButton size="small" onClick={(e) => { e.stopPropagation(); setDrillChannel(null); setDrillLedger(null); }}
                                        sx={{ bgcolor: alpha(ACCENT, 0.1), color: ACCENT, borderRadius: 1.5, '&:hover': { bgcolor: alpha(ACCENT, 0.18) } }}>
                                        <ArrowBackRoundedIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                    <Typography sx={{ fontWeight: 700, fontSize: 13, color: ACCENT }}>{row.channel} — Ledger</Typography>
                                    {drillLoading && <CircularProgress size={14} sx={{ color: ACCENT }} />}
                                  </Stack>

                                  {drillLedger && drillChannel === row.channel && (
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
                                        <Table size="small" sx={{ minWidth: 700 }}>
                                          <TableHead>
                                            <TableRow>
                                              <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Date</TableCell>
                                              <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Particulars</TableCell>
                                              <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Vch Type</TableCell>
                                              <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Vch No.</TableCell>
                                              <TableCell sx={{ ...HDR, fontSize: '0.68rem' }}>Guest</TableCell>
                                              <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Debit</TableCell>
                                              <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Credit</TableCell>
                                              <TableCell align="right" sx={{ ...HDR, fontSize: '0.68rem' }}>Balance</TableCell>
                                            </TableRow>
                                          </TableHead>
                                          <TableBody>
                                            <TableRow sx={{ bgcolor: alpha(ACCENT, 0.06) }}>
                                              <TableCell colSpan={7} sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>Opening Balance</TableCell>
                                              <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{bal(drillLedger.opening)}</TableCell>
                                            </TableRow>
                                            {rows.length === 0 ? (
                                              <TableRow><TableCell colSpan={8} sx={{ textAlign: 'center', py: 2, color: 'text.secondary', fontSize: '0.75rem' }}>No transactions in this period</TableCell></TableRow>
                                            ) : rows.map((r, i) => (
                                              <TableRow key={`${r.billNo}_${i}`} hover>
                                                <TableCell sx={{ ...CELL, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{fmtDay(r.date)}</TableCell>
                                                <TableCell sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600 }}>{r.particulars}</TableCell>
                                                <TableCell sx={{ ...CELL, fontSize: '0.72rem', color: 'text.secondary' }}>{r.voucherType}</TableCell>
                                                <TableCell sx={{ ...CELL, fontSize: '0.72rem', fontFamily: 'monospace' }}>{r.billNo}</TableCell>
                                                <TableCell sx={{ ...CELL, fontSize: '0.72rem' }}>{r.guestName || '—'}</TableCell>
                                                <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600 }}>{r.debit ? amt(r.debit) : ''}</TableCell>
                                                <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', fontWeight: 600, color: '#2e7d32' }}>{r.credit ? amt(r.credit) : ''}</TableCell>
                                                <TableCell align="right" sx={{ ...CELL, fontSize: '0.72rem', whiteSpace: 'nowrap' }}>{bal(r.balance)}</TableCell>
                                              </TableRow>
                                            ))}
                                            <TableRow sx={{ bgcolor: alpha(ACCENT, 0.09) }}>
                                              <TableCell colSpan={5} sx={{ ...CELL, fontWeight: 800, fontSize: '0.72rem' }}>Closing Balance</TableCell>
                                              <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{amt(drillLedger.totalDebit)}</TableCell>
                                              <TableCell align="right" sx={{ ...CELL, fontWeight: 700, fontSize: '0.72rem' }}>{amt(drillLedger.totalCredit)}</TableCell>
                                              <TableCell align="right" sx={{ ...CELL, fontWeight: 800, fontSize: '0.72rem' }}>{bal(drillLedger.closing)}</TableCell>
                                            </TableRow>
                                          </TableBody>
                                        </Table>
                                      </TableContainer>
                                    </>
                                  )}
                                </Box>
                              </Collapse>
                            </TableCell>
                          </TableRow>
                        </Fragment>
                      );
                    })}

                    {summaryData && summaryData.length > 0 && (() => {
                      const totD = summaryData.reduce((s, r) => s + r.debit, 0);
                      const totC = summaryData.reduce((s, r) => s + r.credit, 0);
                      const totB = summaryData.reduce((s, r) => s + r.closing, 0);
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
            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
