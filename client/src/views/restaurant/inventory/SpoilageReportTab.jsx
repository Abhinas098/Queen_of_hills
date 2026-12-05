import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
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
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchReturnSpoilageData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';

const BRAND = '#B91C1C';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
// Per-unit rates need more than 2dp (2026-09-05, mirrors restaurantInventoryLedgerController.js's
// own round6) — row.rate is often a per-BASE-UNIT figure auto-fetched from Store (₹/KG divided down
// to ₹/GM), so a normal ₹50/KG item's rate is ₹0.05/GM; its GST-inclusive rate (₹0.0525/GM) rounds
// straight back down to ₹0.05 at 2dp, silently erasing the GST% before it ever reaches the
// qty-multiplied Amount column. round2 still handles the final money amount (qty × rate).
function round6(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}
function rupee(n) {
  return n == null ? '—' : `₹${Number(n).toFixed(2)}`;
}

// Spoilage Report (2026-09-03, brain.md §138.10) — every Return/Spoilage entry recorded from the
// Store tab (one row per event, unlike the aggregated-per-item Reports tab), shaped to match the
// client-provided reference format: Date / Item Name / Section / Returned-Spoilage / Taxable Rate
// / without Tax Rate. Real-ledger only (Return/Spoilage has no dummy-mode equivalent) — Inventory.jsx
// only renders this tab for a restaurant-inventory-ledger tenant.
export default function SpoilageReportTab() {
  const dispatch = useDispatch();
  const { returnSpoilage } = useSelector((s) => s.restaurant);

  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterType, setFilterType] = useState(''); // '' | 'return' | 'spoilage'

  useEffect(() => {
    dispatch(fetchReturnSpoilageData());
  }, [dispatch]);

  const filteredRows = useMemo(
    () =>
      (returnSpoilage || []).filter((row) => {
        const rowDate = String(row.date || '').slice(0, 10);
        if (filterDateFrom && rowDate < filterDateFrom) return false;
        if (filterDateTo && rowDate > filterDateTo) return false;
        if (filterItem && row.itemName !== filterItem) return false;
        if (filterType && row.type !== filterType) return false;
        return true;
      }),
    [returnSpoilage, filterDateFrom, filterDateTo, filterItem, filterType]
  );

  const itemOptions = useMemo(() => Array.from(new Set((returnSpoilage || []).map((r) => r.itemName))).sort(), [returnSpoilage]);

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => { setPage(0); }, [filterDateFrom, filterDateTo, filterItem, filterType]);
  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? filteredRows : filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [filteredRows, page, rowsPerPage]
  );

  // Footer totals (2026-09-04) — value of every returned/spoiled line (quantity × rate),
  // excl./incl. GST, summed across the filtered rows.
  const totalValueExclGst = useMemo(
    () => round2(filteredRows.reduce((sum, r) => sum + (r.rate != null ? (Number(r.quantity) || 0) * r.rate : 0), 0)),
    [filteredRows]
  );
  const totalValueInclGst = useMemo(
    () => round2(filteredRows.reduce((sum, r) => {
      if (r.rate == null) return sum;
      const rateIncl = round6(r.rate * (1 + (Number(r.gstRate) || 0) / 100));
      return sum + (Number(r.quantity) || 0) * rateIncl;
    }, 0)),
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
        fileName: `spoilage-report${filterDateFrom ? `-${filterDateFrom}` : ''}${filterDateTo ? `-to-${filterDateTo}` : ''}.xlsx`,
        sheetName: 'Spoilage Report',
        title: 'Spoilage Report',
        subtitle: filterDateFrom || filterDateTo ? `Date Range: ${filterDateFrom || '—'} to ${filterDateTo || '—'}` : 'Date Range: All',
        columns: [
          { key: 'date',            header: 'Date',                align: 'left',   width: 12 },
          { key: 'itemName',        header: 'Item Name',           align: 'left',   width: 18 },
          { key: 'section',         header: 'Section',             align: 'left',   width: 14 },
          { key: 'type',            header: 'Type',                align: 'left',   width: 10 },
          { key: 'quantity',        header: 'Returned/Spoilage',   align: 'left',   width: 14 },
          { key: 'amountExclGst',   header: 'Amount Excl. GST',    align: 'right',  width: 14 },
          { key: 'amountInclGst',   header: 'Amount Incl. GST',    align: 'right',  width: 14 },
        ],
        rows: filteredRows.map((row) => {
          const rateInclGst = row.rate != null ? round6(row.rate * (1 + (Number(row.gstRate) || 0) / 100)) : null;
          const qty = Number(row.quantity) || 0;
          const amountExclGst = row.rate != null ? round2(qty * row.rate) : null;
          const amountInclGst = rateInclGst != null ? round2(qty * rateInclGst) : null;
          return {
            date: String(row.date || '').slice(0, 10),
            itemName: row.itemName,
            section: row.fromLocation,
            type: row.type === 'return' ? 'Return' : 'Spoilage',
            quantity: formatQty(row.quantity, row.unit),
            amountExclGst: amountExclGst != null ? amountExclGst.toFixed(2) : '—',
            amountInclGst: amountInclGst != null ? amountInclGst.toFixed(2) : '—',
          };
        }),
        totalsRow: {
          type: 'Total Value',
          amountExclGst: totalValueExclGst.toFixed(2),
          amountInclGst: totalValueInclGst.toFixed(2),
        },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: 3, borderRadius: 4, background: `linear-gradient(135deg, ${BRAND} 0%, #7F1D1D 100%)` }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <WarningAmberRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>Spoilage Report</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>Every stock Return / Spoilage entry recorded from Store</Typography>
            </Box>
          </Stack>
          <Button
            variant="outlined"
            size="small"
            startIcon={<DownloadRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={handleExport}
            disabled={filteredRows.length === 0 || exporting}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#fff', borderColor: 'rgba(255,255,255,0.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } }}
          >
            {exporting ? 'Exporting…' : 'Export'}
          </Button>
        </Stack>
      </Box>

      <Paper elevation={0} sx={{ p: 2.5, borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)' }}>
        <Grid container spacing={2} alignItems="flex-end">
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>From Date</Typography>
            <TextField fullWidth type="date" size="small" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }} InputProps={{ startAdornment: <CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8', mr: 0.5 }} /> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>To Date</Typography>
            <TextField fullWidth type="date" size="small" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }} InputProps={{ startAdornment: <CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8', mr: 0.5 }} /> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>Item</Typography>
            <TextField fullWidth select size="small" value={filterItem} onChange={(e) => setFilterItem(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}>
              <MenuItem value="">All Items</MenuItem>
              {itemOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>Type</Typography>
            <TextField fullWidth select size="small" value={filterType} onChange={(e) => setFilterType(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}>
              <MenuItem value="">Return & Spoilage</MenuItem>
              <MenuItem value="return">Return</MenuItem>
              <MenuItem value="spoilage">Spoilage</MenuItem>
            </TextField>
          </Grid>
        </Grid>
      </Paper>

      <Paper elevation={0} sx={{ borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: `${BRAND}0D` }}>
                {['Date', 'Item Name', 'Section', 'Returned/Spoilage', 'Amount Excl. GST', 'Amount Incl. GST'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 700, fontSize: 11, color: BRAND, whiteSpace: 'nowrap', py: 1.25 }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5, color: '#94a3b8' }}>No return/spoilage entries match these filters.</TableCell>
                </TableRow>
              ) : displayedRows.map((row) => {
                const qty = Number(row.quantity) || 0;
                const rateInclGst = row.rate != null ? round6(row.rate * (1 + (Number(row.gstRate) || 0) / 100)) : null;
                const amountExclGst = row.rate != null ? round2(qty * row.rate) : null;
                const amountInclGst = rateInclGst != null ? round2(qty * rateInclGst) : null;
                return (
                  <TableRow key={row.id} hover sx={{ '&:hover': { bgcolor: `${BRAND}07` } }}>
                    <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>{String(row.date || '').slice(0, 10)}</TableCell>
                    <TableCell sx={{ fontSize: 12, fontWeight: 600 }}>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <span>{row.itemName}</span>
                        <Chip
                          size="small"
                          label={row.type === 'return' ? 'Return' : 'Spoilage'}
                          sx={{
                            height: 18, fontSize: 10, fontWeight: 700,
                            bgcolor: row.type === 'return' ? 'rgba(37,99,235,0.1)' : 'rgba(220,38,38,0.1)',
                            color: row.type === 'return' ? '#2563EB' : '#DC2626',
                          }}
                        />
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ fontSize: 12 }}>{row.fromLocation}</TableCell>
                    <TableCell sx={{ fontSize: 12, fontWeight: 700 }}>{formatQty(row.quantity, row.unit)}</TableCell>
                    <TableCell sx={{ fontSize: 12, fontWeight: 700 }}>{rupee(amountExclGst)}</TableCell>
                    <TableCell sx={{ fontSize: 12, fontWeight: 700 }}>{rupee(amountInclGst)}</TableCell>
                  </TableRow>
                );
              })}
              {filteredRows.length > 0 && (
                <TableRow sx={{ bgcolor: `${BRAND}0D`, '& td': { borderTop: `2px solid ${BRAND}33` } }}>
                  <TableCell colSpan={4} sx={{ fontSize: 12, fontWeight: 800 }}>Total Value</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>{rupee(totalValueExclGst)}</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>{rupee(totalValueInclGst)}</TableCell>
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
      </Paper>
    </Stack>
  );
}
