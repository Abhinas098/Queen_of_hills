import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import SummarizeRoundedIcon from '@mui/icons-material/SummarizeRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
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

import useAuth from '../../../hooks/useAuth';
import { fetchInventoryLedgerReportData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';
import { DUMMY_LEDGER_ROWS } from './inventoryDummyData';

const BRAND = '#DE5A3D';

const RANGES = ['Today', 'This Week', 'This Month', 'Custom Range'];

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function rangeToDates(range, customFrom, customTo) {
  const today = new Date();
  if (range === 'Today') return { from: isoDate(today), to: isoDate(today) };
  if (range === 'This Week') {
    const day = today.getDay(); // 0 = Sunday
    const diffToMonday = day === 0 ? 6 : day - 1;
    const monday = new Date(today);
    monday.setDate(today.getDate() - diffToMonday);
    return { from: isoDate(monday), to: isoDate(today) };
  }
  if (range === 'This Month') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: isoDate(first), to: isoDate(today) };
  }
  return { from: customFrom, to: customTo }; // Custom Range
}

// Pure UI scaffolding — static DUMMY_LEDGER_ROWS, no persistence (brain.md §23.7). Kept
// byte-for-byte as originally built so every tenant WITHOUT the real ledger flag sees zero change.
// Consumed is deliberately not a displayed column (user request, 2026-08-29) but still factors
// into the arithmetic of the Closing figure shown.
function ReportsTabDummy() {
  const [range, setRange] = useState('Today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: 3, borderRadius: 4, background: `linear-gradient(135deg, ${BRAND} 0%, #047857 100%)` }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <SummarizeRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>Reports</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>Stock movement ledger and Tally export</Typography>
            </Box>
          </Stack>
          <Tooltip title="Tally export will be available once live stock tracking is wired up">
            <span>
              <Button
                variant="contained"
                size="small"
                disabled
                startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.5)', color: BRAND } }}
              >
                Export to Tally
              </Button>
            </span>
          </Tooltip>
        </Stack>
      </Box>

      {/* Filter Bar */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
          {RANGES.map((r) => {
            const isSelected = range === r;
            return (
              <Box
                key={r}
                onClick={() => setRange(r)}
                sx={{
                  px: 1.6,
                  py: 0.6,
                  borderRadius: '12px',
                  cursor: 'pointer',
                  bgcolor: isSelected ? '#DE5A3D' : '#F8FAFC',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: isSelected ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? '#C5472B' : '#F1F5F9'
                  }
                }}
              >
                {r}
              </Box>
            );
          })}
        </Stack>
        {range === 'Custom Range' && (
          <Grid container spacing={2} sx={{ mt: 1.5 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
                From
              </Typography>
              <TextField
                fullWidth
                type="date"
                size="small"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#F8FAFC',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' },
                    '&:hover fieldset': { borderColor: '#CBD5E1' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
                To
              </Typography>
              <TextField
                fullWidth
                type="date"
                size="small"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#F8FAFC',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' },
                    '&:hover fieldset': { borderColor: '#CBD5E1' }
                  }
                }}
              />
            </Grid>
          </Grid>
        )}
      </Box>

      {/* Table */}
      <Box
        sx={{
          borderRadius: '24px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                  ITEM & CATEGORY
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                  OPENING STOCK
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                  PURCHASED
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                  ALLOTTED
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                  CLOSING STOCK
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {DUMMY_LEDGER_ROWS.map((row) => {
                const closing = row.opening + row.purchased - row.allotted - row.consumed;
                return (
                  <TableRow
                    key={row.id}
                    hover
                    sx={{
                      '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                      '&:hover': { bgcolor: '#FCFAF9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    <TableCell sx={{ px: 2.5 }}>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A' }}>{row.item}</Typography>
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1,
                            py: 0.25,
                            borderRadius: '10px',
                            bgcolor: '#FFF1EE',
                            color: '#DE5A3D',
                            fontSize: '0.72rem',
                            fontWeight: 800
                          }}
                        >
                          {row.category}
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', px: 2 }}>
                      {row.opening} {row.unit}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A', fontWeight: 800, fontSize: '0.88rem', px: 2 }}>
                      {`+ ${row.purchased} ${row.unit}`}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#EA580C', fontWeight: 800, fontSize: '0.88rem', px: 2 }}>
                      {`− ${row.allotted} ${row.unit}`}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#DE5A3D', fontWeight: 900, fontSize: '0.90rem', px: 2.5 }}>
                      {closing} {row.unit}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
    </Stack>
  );
}

// ── REAL ledger version (restaurantInventoryLedgerEnabled tenants only) ────────────────────────

function ReportsTabReal() {
  const dispatch = useDispatch();
  const { ledgerReportRows, ledgerReportLoading } = useSelector((s) => s.restaurant);
  const [range, setRange] = useState('Today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterItemType, setFilterItemType] = useState('');
  const [filterParty, setFilterParty] = useState('');
  const [filterIssuedTo, setFilterIssuedTo] = useState('');
  // Exact GST-rate filter (2026-09-05, matches StoreTab's 2026-09-04 fix) — '' means all rates.
  const [filterGst, setFilterGst] = useState('');

  const { from, to } = useMemo(() => rangeToDates(range, customFrom, customTo), [range, customFrom, customTo]);

  useEffect(() => {
    if (range === 'Custom Range' && (!from || !to)) return;
    dispatch(fetchInventoryLedgerReportData({ from, to }));
  }, [dispatch, range, from, to]);

  // issuedTo is comma-joined (getReport collects every distinct toLocation an item was allotted to
  // in the selected range, since Reports aggregates one row per item across all locations) — so
  // filtering is "does this row's issued-to list include the picked location", not an exact match.
  const splitIssuedTo = (issuedTo) => String(issuedTo || '').split(',').map((v) => v.trim()).filter(Boolean);

  const filteredRows = useMemo(
    () =>
      (ledgerReportRows || []).filter((row) => {
        if (filterItem && row.item !== filterItem) return false;
        if (filterItemType && row.itemType !== filterItemType) return false;
        if (filterParty && row.party !== filterParty) return false;
        if (filterIssuedTo && !splitIssuedTo(row.issuedTo).includes(filterIssuedTo)) return false;
        if (filterGst !== '' && Number(row.gstRate) !== Number(filterGst)) return false;
        return true;
      }),
    [ledgerReportRows, filterItem, filterItemType, filterParty, filterIssuedTo, filterGst]
  );

  const itemOptions = useMemo(() => Array.from(new Set((ledgerReportRows || []).map((r) => r.item))).sort(), [ledgerReportRows]);
  // Only the GST rates actually present on some item, not the full slab list — same convention as
  // StoreTab's GST filter.
  const gstOptions = useMemo(
    () => Array.from(new Set((ledgerReportRows || []).map((r) => r.gstRate).filter((v) => v != null))).sort((a, b) => a - b),
    [ledgerReportRows]
  );
  const itemTypeOptions = useMemo(() => Array.from(new Set((ledgerReportRows || []).map((r) => r.itemType).filter(Boolean))).sort(), [ledgerReportRows]);
  const partyOptions = useMemo(() => Array.from(new Set((ledgerReportRows || []).map((r) => r.party).filter(Boolean))).sort(), [ledgerReportRows]);
  const issuedToOptions = useMemo(
    () => Array.from(new Set((ledgerReportRows || []).flatMap((r) => splitIssuedTo(r.issuedTo)))).sort(),
    [ledgerReportRows]
  );

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => { setPage(0); }, [filterItem, filterItemType, filterParty, filterIssuedTo, filterGst, from, to]);
  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? filteredRows : filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [filteredRows, page, rowsPerPage]
  );

  // Footer totals (2026-09-04) — value of CLOSING stock (qty on hand × rate), excl./incl. GST,
  // summed across every filtered item. Rate here is per-unit, and Reports has no single "amount"
  // column of its own, so closing qty is the one quantity that represents "what this rate applies
  // to right now" — same convention as Store's own Value columns.
  const totalClosingValueExclGst = useMemo(
    () => round2(filteredRows.reduce((sum, r) => sum + (r.rateExclGst != null ? (Number(r.closing) || 0) * r.rateExclGst : 0), 0)),
    [filteredRows]
  );
  const totalClosingValueInclGst = useMemo(
    () => round2(filteredRows.reduce((sum, r) => sum + (r.rateInclGst != null ? (Number(r.closing) || 0) * r.rateInclGst : 0), 0)),
    [filteredRows]
  );

  const [exporting, setExporting] = useState(false);

  // Real .xlsx export (2026-09-05), not a raw CSV — same fix as KotRegister/BillingRegister
  // (2026-08-22): a CSV has no per-cell type metadata, so Excel's importer guesses at open time and
  // sometimes guesses wrong (garbled "—" placeholders when the CSV isn't opened as UTF-8). A real
  // .xlsx carries an explicit type per cell, so Excel renders exactly what's given, no guessing.
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `inventory-report${from ? `-${from}` : ''}${to ? `-to-${to}` : ''}.xlsx`,
        sheetName: 'Inventory Report',
        title: 'Inventory Report',
        subtitle: from || to ? `Date Range: ${from || '—'} to ${to || '—'}` : 'Date Range: All',
        columns: [
          { key: 'item',                  header: 'Item',                     align: 'left',   width: 18 },
          { key: 'itemType',              header: 'Item Type',                align: 'left',   width: 14 },
          { key: 'party',                 header: 'Party',                    align: 'left',   width: 16 },
          { key: 'opening',               header: 'Opening',                  align: 'left',   width: 12 },
          { key: 'purchased',             header: 'Purchased',                align: 'left',   width: 12 },
          { key: 'allotted',              header: 'Allotted',                 align: 'left',   width: 12 },
          { key: 'issuedTo',              header: 'Issued To',                align: 'left',   width: 16 },
          { key: 'returnSpoilage',        header: 'Return/Spoilage',          align: 'left',   width: 14 },
          { key: 'closing',               header: 'Closing',                  align: 'left',   width: 12 },
          { key: 'closingValueExclGst',   header: 'Closing Value Excl. GST',  align: 'right',  width: 16 },
          { key: 'gstRate',               header: 'GST %',                    align: 'center', width: 8  },
          { key: 'closingValueInclGst',   header: 'Closing Value Incl. GST',  align: 'right',  width: 16 },
        ],
        rows: filteredRows.map((row) => {
          const closing = Number(row.closing) || 0;
          const closingValueExclGst = row.rateExclGst != null ? round2(closing * row.rateExclGst) : null;
          const closingValueInclGst = row.rateInclGst != null ? round2(closing * row.rateInclGst) : null;
          return {
            item: row.item,
            itemType: row.itemType || '—',
            party: row.party || '—',
            opening: formatQty(row.opening, row.unit),
            purchased: formatQty(row.purchased, row.unit),
            allotted: formatQty(row.allotted, row.unit),
            issuedTo: row.issuedTo || '—',
            returnSpoilage: formatQty(row.returnSpoilage || 0, row.unit),
            closing: formatQty(row.closing, row.unit),
            closingValueExclGst: closingValueExclGst != null ? closingValueExclGst.toFixed(2) : '—',
            gstRate: row.gstRate != null ? `${row.gstRate}%` : '—',
            closingValueInclGst: closingValueInclGst != null ? closingValueInclGst.toFixed(2) : '—',
          };
        }),
        totalsRow: {
          closing: 'Total Closing Stock Value',
          closingValueExclGst: totalClosingValueExclGst.toFixed(2),
          closingValueInclGst: totalClosingValueInclGst.toFixed(2),
        },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)', boxShadow: '0 6px 20px -4px rgba(222,90,61,0.22)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <SummarizeRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Reports</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>Real stock movement ledger, computed from Receipt Note purchases + transfers/allotments</Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant="outlined"
              size="small"
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleExport}
              disabled={filteredRows.length === 0 || exporting}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#fff', borderColor: 'rgba(255,255,255,0.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } }}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
            <Tooltip title="Tally export is not built yet for the real ledger">
              <span>
                <Button
                  variant="contained"
                  size="small"
                  disabled
                  startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 16 }} />}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.5)', color: BRAND } }}
                >
                  Export to Tally
                </Button>
              </span>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>


      {/* Filter Bar */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center" sx={{ mb: range === 'Custom Range' ? 2 : 1.5 }}>
          {RANGES.map((r) => {
            const isSelected = range === r;
            return (
              <Box
                key={r}
                onClick={() => setRange(r)}
                sx={{
                  px: 1.6,
                  py: 0.6,
                  borderRadius: '12px',
                  cursor: 'pointer',
                  bgcolor: isSelected ? '#DE5A3D' : '#F8FAFC',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: isSelected ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isSelected ? '#C5472B' : '#F1F5F9'
                  }
                }}
              >
                {r}
              </Box>
            );
          })}
        </Stack>

        <Grid container spacing={2} alignItems="center">
          {range === 'Custom Range' && (
            <>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
                  From
                </Typography>
                <TextField
                  fullWidth
                  type="date"
                  size="small"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '14px',
                      bgcolor: '#F8FAFC',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
                  To
                </Typography>
                <TextField
                  fullWidth
                  type="date"
                  size="small"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '14px',
                      bgcolor: '#F8FAFC',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Grid>
            </>
          )}

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Item
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterItem}
              onChange={(e) => setFilterItem(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Items</MenuItem>
              {itemOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Item Type
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterItemType}
              onChange={(e) => setFilterItemType(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Types</MenuItem>
              {itemTypeOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Party
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterParty}
              onChange={(e) => setFilterParty(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Parties</MenuItem>
              {partyOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Issued To
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterIssuedTo}
              onChange={(e) => setFilterIssuedTo(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Sections</MenuItem>
              {issuedToOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              GST Rate
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterGst}
              onChange={(e) => setFilterGst(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Rates</MenuItem>
              {gstOptions.map((rate) => <MenuItem key={rate} value={rate}>{rate}%</MenuItem>)}
            </TextField>
          </Grid>
        </Grid>
      </Box>

      {/* Table */}
      <Box
        sx={{
          borderRadius: '24px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['ITEM', 'TYPE', 'PARTY', 'OPENING', 'PURCHASED', 'ALLOTTED', 'ISSUED TO', 'RETURN', 'CLOSING', 'CLOSING VALUE (EXCL)', 'GST %', 'CLOSING VALUE (INCL)'].map((h) => (
                  <TableCell
                    key={h}
                    align={['OPENING', 'PURCHASED', 'ALLOTTED', 'RETURN', 'CLOSING', 'CLOSING VALUE (EXCL)', 'GST %', 'CLOSING VALUE (INCL)'].includes(h) ? 'right' : 'left'}
                    sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}
                  >
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {ledgerReportLoading ? (
                <TableRow><TableCell colSpan={12} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>Loading report…</TableCell></TableRow>
              ) : filteredRows.length === 0 ? (
                <TableRow><TableCell colSpan={12} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>No purchases or movements match these filters.</TableCell></TableRow>
              ) : (
                displayedRows.map((row) => (
                  <TableRow
                    key={row.item}
                    hover
                    sx={{
                      '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                      '&:hover': { bgcolor: '#FCFAF9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A', whiteSpace: 'nowrap' }}>
                      {row.item}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#64748B' }}>
                      {row.itemType || '—'}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.party || '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>
                      {formatQty(row.opening, row.unit)}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>
                      {`+ ${formatQty(row.purchased, row.unit)}`}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#EA580C', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>
                      {`− ${formatQty(row.allotted, row.unit)}`}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.issuedTo || '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ color: row.returnSpoilage > 0 ? '#DC2626' : '#94A3B8', fontWeight: row.returnSpoilage > 0 ? 800 : 500, fontSize: '0.86rem', whiteSpace: 'nowrap' }}>
                      {row.returnSpoilage > 0 ? `− ${formatQty(row.returnSpoilage, row.unit)}` : formatQty(0, row.unit)}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#DE5A3D', fontWeight: 900, fontSize: '0.90rem', whiteSpace: 'nowrap' }}>
                      {formatQty(row.closing, row.unit)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>
                      {row.rateExclGst != null ? `₹${round2((Number(row.closing) || 0) * row.rateExclGst).toFixed(2)}` : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', color: '#475569' }}>
                      {row.gstRate != null ? `${row.gstRate}%` : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.90rem', fontWeight: 900, color: '#0F766E', whiteSpace: 'nowrap' }}>
                      {row.rateInclGst != null ? `₹${round2((Number(row.closing) || 0) * row.rateInclGst).toFixed(2)}` : '—'}
                    </TableCell>
                  </TableRow>
                ))
              )}
              {!ledgerReportLoading && filteredRows.length > 0 && (
                <TableRow sx={{ bgcolor: `${BRAND}0D`, '& td': { borderTop: `2px solid ${BRAND}33` } }}>
                  <TableCell colSpan={9} sx={{ fontWeight: 800, fontSize: 12 }}>Total Closing Stock Value</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: 12 }}>₹{totalClosingValueExclGst.toFixed(2)}</TableCell>
                  <TableCell />
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: 12 }}>₹{totalClosingValueInclGst.toFixed(2)}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {filteredRows.length > 0 && (
          <TablePagination
            component="div"
            count={filteredRows.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={[10, 50, 100, 200, { label: 'All', value: -1 }]}
            labelRowsPerPage="Show:"
            sx={{
              borderTop: '1px solid rgba(148,163,184,0.15)',
              '& .MuiTablePagination-select': { fontWeight: 700, fontSize: 13 },
              '& .MuiTablePagination-displayedRows': { fontSize: 13 },
            }}
          />
        )}
      </Box>
    </Stack>
  );
}

export default function ReportsTab() {
  const { modules } = useAuth();
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  return ledgerEnabled ? <ReportsTabReal /> : <ReportsTabDummy />;
}
