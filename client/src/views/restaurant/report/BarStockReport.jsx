import { useEffect, useMemo, useState } from 'react';

import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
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
import { fetchInventorySectionReport } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';

// Bar Stock Report (2026-11-23, final) — Opening/Received/Sold/Closing QUANTITY for every item
// tagged isLiquor on Stock Item Master (/master/stock-item), scoped to the "Bar" kitchen section.
// Reuses the existing Restaurant Inventory ledger end to end — nothing new:
//   - Received = Allotment movements from Store into "Bar" (Inventory tab, Allotment — staff moves
//     a purchased bottle/case physically to the bar).
//   - Sold = Consumption movements out of "Bar" — either entered manually (Inventory tab,
//     Consumption) OR auto-recorded the moment a KOT is sent for a Menu Item whose sold rate tier
//     (e.g. "30 ML" peg, or a packaged "330 ML" Budweiser) has a stock link set on it
//     (Menu.jsx's rate-option "Stock item"/"Qty per sale" fields — only shown when Bar Module is
//     on) — see autoPortionConsumption.js. That auto-consumption requires the liquor Menu Item's
//     KOT Print Station to be the SAME station name as the Allotment section below ("Bar"), since
//     both read/write the same section-balance key.
// Quantity only, no money — Received and Sold are only comparable in the SAME unit (e.g. always
// "bottles", or always ML) for a given item; no unit conversion is attempted.
const BRAND = '#0F766E';
const RANGES = ['Today', 'This Week', 'This Month', 'Custom Range'];

function isoDate(d) {
  return d.toISOString().slice(0, 10);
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

function BarStockReportReal() {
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
    fetchInventorySectionReport({ section: 'Bar', from, to })
      .then((data) => { if (!cancelled) setAllRows(data); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range, from, to]);

  // Liquor-only (2026-11-23) — the section ledger carries every item ever moved through Bar
  // (mixers, garnish, etc.), not just liquor. Filter to Stock Item Master's own isLiquor tag.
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

  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `bar-stock-report${from ? `-${from}` : ''}${to ? `-to-${to}` : ''}.xlsx`,
        sheetName: 'Bar Stock Report',
        title: 'Bar Stock Report',
        subtitle: from || to ? `Date Range: ${from || '—'} to ${to || '—'}` : 'Date Range: All',
        columns: [
          { key: 'item',     header: 'Item',     align: 'left',  width: 24 },
          { key: 'opening',  header: 'Opening',  align: 'left',  width: 14 },
          { key: 'received', header: 'Received', align: 'left',  width: 14 },
          { key: 'sold',     header: 'Sold',      align: 'left',  width: 14 },
          { key: 'closing',  header: 'Closing',  align: 'left',  width: 14 },
        ],
        rows: rows.map((row) => ({
          item: row.item,
          opening: formatQty(row.opening, row.unit),
          received: formatQty(row.allottedIn, row.unit),
          sold: formatQty(row.consumedOut, row.unit),
          closing: formatQty(row.closing, row.unit),
        })),
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: `linear-gradient(135deg, ${BRAND} 0%, #0B5A54 100%)`, boxShadow: '0 6px 20px -4px rgba(15,118,110,0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <LocalBarRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Bar Stock Report</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>
                Opening / Received / Sold / Closing quantity, at the Bar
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
      <Box sx={{ p: 2, borderRadius: '20px', border: '1.5px solid #E5F2F0', bgcolor: '#FFFFFF', boxShadow: '0 2px 8px rgba(15,23,42,0.02)' }}>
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
                  '&:hover': { bgcolor: isSelected ? '#0B5A54' : '#F1F5F9' }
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
      <Box sx={{ borderRadius: '24px', border: '1.5px solid #E5F2F0', bgcolor: '#FFFFFF', boxShadow: '0 4px 16px rgba(15,23,42,0.03)', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['ITEM', 'OPENING', 'RECEIVED', 'SOLD', 'CLOSING'].map((h) => (
                  <TableCell
                    key={h}
                    align={h === 'ITEM' ? 'left' : 'right'}
                    sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}
                  >
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>Loading report…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                  {liquorRows.length === 0
                    ? 'No items tagged "Liquor Item" in Stock Item Master yet, or none have moved through Bar.'
                    : 'No matching items in this range.'}
                </TableCell></TableRow>
              ) : (
                displayedRows.map((row) => (
                  <TableRow key={row.item} hover sx={{ '& td': { py: 1.6, px: 2, borderBottom: '1px solid #E5F2F0' }, '&:hover': { bgcolor: '#F7FDFC' } }}>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A', whiteSpace: 'nowrap' }}>{row.item}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>{formatQty(row.opening, row.unit)}</TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{`+ ${formatQty(row.allottedIn, row.unit)}`}</TableCell>
                    <TableCell align="right" sx={{ color: '#EA580C', fontWeight: 800, fontSize: '0.88rem', whiteSpace: 'nowrap' }}>{`− ${formatQty(row.consumedOut, row.unit)}`}</TableCell>
                    <TableCell align="right" sx={{ color: BRAND, fontWeight: 900, fontSize: '0.90rem', whiteSpace: 'nowrap' }}>{formatQty(row.closing, row.unit)}</TableCell>
                  </TableRow>
                ))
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

function BarStockReportDisabled({ message }) {
  return (
    <Box sx={{ p: 4, borderRadius: 4, border: '1.5px dashed #CBD5E1', bgcolor: '#F8FAFC', textAlign: 'center' }}>
      <LocalBarRoundedIcon sx={{ fontSize: 40, color: '#94A3B8', mb: 1 }} />
      <Typography sx={{ fontWeight: 800, color: '#0F172A' }}>{message.title}</Typography>
      <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>{message.body}</Typography>
    </Box>
  );
}

// Bar Module gates visibility; Restaurant Inventory Ledger gates whether there's real ledger data
// to show (this report reads the same ledger as the Inventory tab's own Reports).
export default function BarStockReport() {
  const { modules } = useAuth();
  const barModuleEnabled = !!modules?.includes('bar-module');
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  if (!barModuleEnabled) {
    return <BarStockReportDisabled message={{ title: 'Bar Module is not enabled', body: 'Ask a Super Admin to turn on the Bar Module for this property.' }} />;
  }
  if (!ledgerEnabled) {
    return <BarStockReportDisabled message={{ title: 'Restaurant Inventory Ledger is not enabled', body: 'Bar Stock Report needs the real Inventory ledger (Store/Allotment/Consumption) turned on for this property first.' }} />;
  }
  return <BarStockReportReal />;
}
