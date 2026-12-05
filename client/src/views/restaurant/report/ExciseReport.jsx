import { useEffect, useMemo, useState } from 'react';

import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import GavelRoundedIcon from '@mui/icons-material/GavelRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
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
import Typography from '@mui/material/Typography';

import useAuth from '../../../hooks/useAuth';
import { fetchInventoryLedgerReport } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';

// Excise Report (2026-11-23, final) — FL-3 pattern brand-wise stock register (Opening Balance /
// Receipts / Total / Issues / Closing Balance), reusing the EXISTING property-wide Inventory ledger
// report (same data as the Inventory tab's own "Reports" tab, getReport), filtered to Stock Item
// Master items tagged isLiquor. Receipts come from real Receipt Note purchases; Issues come from
// Allotment (Store -> wherever it's served from) — both already tracked, nothing new added for
// this report specifically. Bulk Litres (BL) are computed directly from ML-unit quantities
// (BL = ML / 1000) — exact for any item purchased/tracked in ML or L; shown as "—" for a PCS-based
// item (e.g. canned beer bought/sold as whole units, no ml figure to convert).
const BRAND = '#7C3AED';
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
    const day = today.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    const monday = new Date(today);
    monday.setDate(today.getDate() - diffToMonday);
    return { from: isoDate(monday), to: isoDate(today) };
  }
  if (range === 'This Month') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: isoDate(first), to: isoDate(today) };
  }
  return { from: customFrom, to: customTo };
}

function toBL(qty, unit) {
  if (String(unit || '').toUpperCase() !== 'ML') return null;
  return round2((Number(qty) || 0) / 1000);
}
function formatBL(qty, unit) {
  const bl = toBL(qty, unit);
  return bl == null ? '—' : `${bl.toFixed(3)} BL`;
}

function ExciseReportReal() {
  const [allRows, setAllRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState('Today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [filterItem, setFilterItem] = useState('');

  const { from, to } = useMemo(() => rangeToDates(range, customFrom, customTo), [range, customFrom, customTo]);

  useEffect(() => {
    if (range === 'Custom Range' && (!from || !to)) return;
    let cancelled = false;
    setLoading(true);
    fetchInventoryLedgerReport({ from, to })
      .then((data) => { if (!cancelled) setAllRows(data); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range, from, to]);

  // Liquor-only (2026-11-23) — the ledger carries every raw material ever purchased, not just
  // liquor. Filter to Stock Item Master's own isLiquor tag, never inferred.
  const liquorRows = useMemo(() => allRows.filter((r) => r.isLiquor), [allRows]);
  const rows = useMemo(
    () => (filterItem ? liquorRows.filter((r) => r.item === filterItem) : liquorRows),
    [liquorRows, filterItem]
  );
  const itemOptions = useMemo(() => Array.from(new Set(liquorRows.map((r) => r.item))).sort(), [liquorRows]);

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => { setPage(0); }, [filterItem, from, to]);
  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [rows, page, rowsPerPage]
  );

  const totalClosingBL = useMemo(
    () => round2(rows.reduce((sum, r) => sum + (toBL(r.closing, r.unit) || 0), 0)),
    [rows]
  );

  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `excise-report${from ? `-${from}` : ''}${to ? `-to-${to}` : ''}.xlsx`,
        sheetName: 'Excise Register',
        title: 'Excise Stock Register (FL-3 pattern)',
        subtitle: from || to ? `Date Range: ${from || '—'} to ${to || '—'}` : 'Date Range: All',
        columns: [
          { key: 'item',           header: 'Brand / Label',           align: 'left',  width: 24 },
          { key: 'party',          header: 'Supplier/Party',          align: 'left',  width: 18 },
          { key: 'openingBalance', header: 'Opening Balance',         align: 'left',  width: 14 },
          { key: 'receipts',       header: 'Receipts (Purchase)',     align: 'left',  width: 16 },
          { key: 'receiptsBL',     header: 'Receipts (BL)',           align: 'right', width: 14 },
          { key: 'issues',         header: 'Issues',                  align: 'left',  width: 14 },
          { key: 'closingBalance', header: 'Closing Balance',         align: 'left',  width: 14 },
          { key: 'closingBL',      header: 'Closing Balance (BL)',    align: 'right', width: 16 },
        ],
        rows: rows.map((row) => ({
          item: row.item,
          party: row.party || '—',
          openingBalance: formatQty(row.opening, row.unit),
          receipts: formatQty(row.purchased, row.unit),
          receiptsBL: formatBL(row.purchased, row.unit),
          issues: formatQty(row.allotted, row.unit),
          closingBalance: formatQty(row.closing, row.unit),
          closingBL: formatBL(row.closing, row.unit),
        })),
        totalsRow: {
          closingBalance: 'Total Closing (BL)',
          closingBL: `${totalClosingBL.toFixed(3)} BL`,
        },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: `linear-gradient(135deg, ${BRAND} 0%, #5B21B6 100%)`, boxShadow: '0 6px 20px -4px rgba(124,58,237,0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <GavelRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Excise Report</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>
                FL-3 pattern — Opening / Receipts / Issues / Closing, in Bulk Litres (BL)
              </Typography>
            </Box>
          </Stack>
          <Button
            variant="outlined"
            size="small"
            startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={handleExport}
            disabled={rows.length === 0 || exporting}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#fff', borderColor: 'rgba(255,255,255,0.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } }}
          >
            {exporting ? 'Exporting…' : 'Export'}
          </Button>
        </Stack>
      </Box>

      {/* Date Range + Item filter */}
      <Box sx={{ p: 2, borderRadius: '20px', border: '1.5px solid #EDE9FE', bgcolor: '#FFFFFF', boxShadow: '0 2px 8px rgba(15,23,42,0.02)' }}>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center" sx={{ mb: 1.5 }}>
          {RANGES.map((r) => {
            const isSelected = range === r;
            return (
              <Box
                key={r}
                onClick={() => setRange(r)}
                sx={{
                  px: 1.6, py: 0.6, borderRadius: '12px', cursor: 'pointer',
                  bgcolor: isSelected ? BRAND : '#F8FAFC',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: isSelected ? `1px solid ${BRAND}` : '1px solid #E2E8F0',
                  fontSize: '0.76rem', fontWeight: 800, transition: 'all 0.15s ease',
                  '&:hover': { bgcolor: isSelected ? '#5B21B6' : '#F1F5F9' }
                }}
              >
                {r}
              </Box>
            );
          })}
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          {range === 'Custom Range' && (
            <>
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>From</Typography>
                <TextField fullWidth type="date" size="small" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px', bgcolor: '#F8FAFC', fontSize: '0.82rem', fontWeight: 600 } }} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>To</Typography>
                <TextField fullWidth type="date" size="small" value={customTo} onChange={(e) => setCustomTo(e.target.value)} InputLabelProps={{ shrink: true }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px', bgcolor: '#F8FAFC', fontSize: '0.82rem', fontWeight: 600 } }} />
              </Box>
            </>
          )}
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>Item</Typography>
            <TextField fullWidth select size="small" value={filterItem} onChange={(e) => setFilterItem(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px', bgcolor: '#F8FAFC', fontSize: '0.82rem', fontWeight: 600 } }}>
              <MenuItem value="">All Items</MenuItem>
              {itemOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Box>
        </Stack>
      </Box>

      {/* Table */}
      <Box sx={{ borderRadius: '24px', border: '1.5px solid #EDE9FE', bgcolor: '#FFFFFF', boxShadow: '0 4px 16px rgba(15,23,42,0.03)', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['BRAND / LABEL', 'PARTY', 'OPENING BAL.', 'RECEIPTS', 'RECEIPTS (BL)', 'ISSUES', 'CLOSING BAL.', 'CLOSING (BL)'].map((h) => (
                  <TableCell
                    key={h}
                    align={['OPENING BAL.', 'RECEIPTS', 'RECEIPTS (BL)', 'ISSUES', 'CLOSING BAL.', 'CLOSING (BL)'].includes(h) ? 'right' : 'left'}
                    sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}
                  >
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>Loading report…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={8} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                  {liquorRows.length === 0
                    ? 'No items are tagged "Liquor Item" yet — mark the relevant items in Stock Item Master.'
                    : 'No purchases or movements match these filters.'}
                </TableCell></TableRow>
              ) : (
                displayedRows.map((row) => (
                  <TableRow key={row.item} hover sx={{ '& td': { py: 1.6, px: 2, borderBottom: '1px solid #EDE9FE' }, '&:hover': { bgcolor: '#FAF9FF' } }}>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A', whiteSpace: 'nowrap' }}>{row.item}</TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>{row.party || '—'}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>{formatQty(row.opening, row.unit)}</TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{`+ ${formatQty(row.purchased, row.unit)}`}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#16A34A', whiteSpace: 'nowrap' }}>{formatBL(row.purchased, row.unit)}</TableCell>
                    <TableCell align="right" sx={{ color: '#EA580C', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{`− ${formatQty(row.allotted, row.unit)}`}</TableCell>
                    <TableCell align="right" sx={{ color: BRAND, fontWeight: 900, fontSize: '0.90rem', whiteSpace: 'nowrap' }}>{formatQty(row.closing, row.unit)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.82rem', fontWeight: 700, color: BRAND, whiteSpace: 'nowrap' }}>{formatBL(row.closing, row.unit)}</TableCell>
                  </TableRow>
                ))
              )}
              {!loading && rows.length > 0 && (
                <TableRow sx={{ bgcolor: `${BRAND}0D`, '& td': { borderTop: `2px solid ${BRAND}33` } }}>
                  <TableCell colSpan={7} sx={{ fontWeight: 800, fontSize: 12 }}>Total Closing (BL)</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: 12 }}>{totalClosingBL.toFixed(3)} BL</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {rows.length > 0 && (
          <TablePagination
            component="div"
            count={rows.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={[10, 50, 100, 200, { label: 'All', value: -1 }]}
            labelRowsPerPage="Show:"
            sx={{ borderTop: '1px solid rgba(148,163,184,0.15)' }}
          />
        )}
      </Box>
    </Stack>
  );
}

function ExciseReportDisabled({ message }) {
  return (
    <Box sx={{ p: 4, borderRadius: 4, border: '1.5px dashed #CBD5E1', bgcolor: '#F8FAFC', textAlign: 'center' }}>
      <GavelRoundedIcon sx={{ fontSize: 40, color: '#94A3B8', mb: 1 }} />
      <Typography sx={{ fontWeight: 800, color: '#0F172A' }}>{message.title}</Typography>
      <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>{message.body}</Typography>
    </Box>
  );
}

export default function ExciseReport() {
  const { modules } = useAuth();
  const barModuleEnabled = !!modules?.includes('bar-module');
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  if (!barModuleEnabled) {
    return <ExciseReportDisabled message={{ title: 'Bar Module is not enabled', body: 'Ask a Super Admin to turn on the Bar Module for this property.' }} />;
  }
  if (!ledgerEnabled) {
    return <ExciseReportDisabled message={{ title: 'Restaurant Inventory Ledger is not enabled', body: 'Excise Report needs the real Inventory ledger (Store/Allotment/Consumption) turned on for this property first.' }} />;
  }
  return <ExciseReportReal />;
}
