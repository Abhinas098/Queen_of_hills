import { useEffect, useState } from 'react';
import { openSnackbar } from '../../../store/slices/snackbar';
import { useDispatch } from '../../../store';
import * as hotelApi from '../../../api/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import CalendarTodayRoundedIcon from '@mui/icons-material/CalendarTodayRounded';
import InventoryRoundedIcon from '@mui/icons-material/InventoryRounded';
import ReportProblemRoundedIcon from '@mui/icons-material/ReportProblemRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import IconButton from '@mui/material/IconButton';
import Collapse from '@mui/material/Collapse';
import { categoryColor } from '../inventoryCategoryColor';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';

const STOCK_COLUMNS = [
  { key: 'date',    header: 'Date',          align: 'center', width: 12 },
  { key: 'item',    header: 'Item',          align: 'left',   width: 22 },
  { key: 'cat',     header: 'Category',      align: 'left',   width: 16 },
  { key: 'opening', header: 'Opening',       align: 'center', width: 10 },
  { key: 'issued',  header: 'Issued',        align: 'center', width: 10 },
  { key: 'missing', header: 'Missing',       align: 'center', width: 10 },
  { key: 'current', header: 'Current Stock', align: 'center', width: 13 },
];
const CHARGED_COLUMNS = [
  { key: 'date',   header: 'Date',        align: 'center', width: 12 },
  { key: 'room',   header: 'Room',        align: 'center', width: 10 },
  { key: 'item',   header: 'Item',        align: 'left',   width: 22 },
  { key: 'qty',    header: 'Qty',         align: 'center', width: 8  },
  { key: 'charge', header: 'Charge',      align: 'right',  width: 12 },
  { key: 'by',     header: 'Checked By',  align: 'left',   width: 16 },
];

function today() { return new Date().toISOString().slice(0, 10); }
function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export default function HotelInventoryReport() {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const [tab,     setTab]     = useState(0);
  const [from,    setFrom]    = useState(monthStart());
  const [to,      setTo]      = useState(today());
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [data,    setData]    = useState({ stockSummary: [], chargedRows: [], historyByItem: {} });
  const [expandedRow, setExpandedRow] = useState(null); // batchId of the currently expanded stock row

  async function fetchReport() {
    setLoading(true);
    try {
      const result = await hotelApi.fetchInventoryReport({ from, to });
      setData(result);
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Failed to load report', severity: 'error' }));
    } finally {
      setLoading(false);
    }
  }

  // Re-fetch whenever the date range changes, not just on first mount — previously staff had to
  // notice and click "Load" after picking a new date, and with no visible change on picking a
  // date it looked like the filter "wasn't working" (mirrors Restaurant Billing Register, which
  // already auto-refetches on dateFrom/dateTo change). The "Load" button is kept as a manual
  // retry/refresh option.
  useEffect(() => { fetchReport(); }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const { stockSummary, chargedRows, historyByItem = {} } = data;

  const totalCharged = chargedRows.reduce((n, r) => n + (Number(r.chargeAmount) || 0), 0);
  // stockSummary is sorted newest-batch-first — the first row seen per item is its latest batch
  const seenItems  = new Set();
  const latestRows = stockSummary.filter((r) => {
    if (seenItems.has(String(r.itemId))) return false;
    seenItems.add(String(r.itemId));
    return true;
  });
  const lowStockCount = latestRows.filter((r) => r.currentStock < 5).length;

  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—';

  function buildStockRows() {
    return stockSummary.map((r) => ({
      date: fmtDate(r.date), item: r.name, cat: r.category, opening: r.openingStock,
      issued: r.issued, missing: r.missing || '—', current: r.currentStock,
    }));
  }
  function buildChargedRows() {
    return chargedRows.map((r) => ({
      date: fmtDate(r.date), room: r.roomNumber || '—', item: r.itemName, qty: r.qty,
      charge: `₹${Number(r.chargeAmount).toFixed(2)}`, by: r.checkedBy || '—',
    }));
  }

  function exportSubtitle() {
    return `Date Range: ${from} to ${to} · ${tab === 0 ? `${stockSummary.length} stock batches` : `${chargedRows.length} charged items`}`;
  }

  function handleExportPdf() {
    const isStock = tab === 0;
    const columns = isStock ? STOCK_COLUMNS : CHARGED_COLUMNS;
    const rows = isStock ? buildStockRows() : buildChargedRows();
    const totalsRow = isStock ? null : columns.map((c) => (c.key === 'by' ? 'Total' : c.key === 'charge' ? `₹${totalCharged.toFixed(2)}` : ''));
    printReport({
      printConfig,
      title: `Inventory Report — ${isStock ? 'Stock Summary' : 'Charged Items'}`,
      subtitle: exportSubtitle(),
      columns: columns.map((c) => ({ header: c.header, align: c.align })),
      rows: rows.map((r) => columns.map((c) => r[c.key])),
      ...(totalsRow ? { totalsRow } : {}),
    });
  }

  async function handleExportExcel() {
    const isStock = tab === 0;
    const columns = isStock ? STOCK_COLUMNS : CHARGED_COLUMNS;
    const rows = isStock ? buildStockRows() : buildChargedRows();
    const totalsRow = isStock ? undefined : { by: 'Total', charge: `₹${totalCharged.toFixed(2)}` };
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `hotel-inventory-${isStock ? 'stock' : 'charged'}-${from}_to_${to}.xlsx`,
        sheetName: isStock ? 'Stock Summary' : 'Charged Items',
        title: `Inventory Report — ${isStock ? 'Stock Summary' : 'Charged Items'}`,
        subtitle: exportSubtitle(),
        columns,
        rows,
        totalsRow,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Box>
      {/* ── Header ── */}
      <Box sx={{ background: 'linear-gradient(135deg, #bf360c 0%, #e64a19 100%)', px: 3, py: 2.5, borderRadius: '12px 12px 0 0' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <AssessmentRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 800, color: '#fff' }}>Inventory Report</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                Dated stock batches · Consumption tracking · Charged items
              </Typography>
            </Box>
          </Stack>

          {/* Date range filter */}
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
            <TextField
              type="date" size="small" value={from} onChange={(e) => setFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              // A native date input paints its own value text on its own opaque background once a
              // date is picked — trying to force that text white was fighting the browser's own
              // rendering unreliably. Making the input a real solid white box with dark text (it
              // already looks white in the pill design) is guaranteed readable everywhere instead.
              inputProps={{ style: { fontSize: 12, color: '#1a1a1a', padding: '5px 10px', colorScheme: 'light' } }}
              sx={{
                '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: '#fff' },
                '& fieldset': { borderColor: 'rgba(255,255,255,0.5)' },
                '& .MuiOutlinedInput-root:hover fieldset': { borderColor: '#fff' },
              }}
            />
            <Typography sx={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>to</Typography>
            <TextField
              type="date" size="small" value={to} onChange={(e) => setTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ style: { fontSize: 12, color: '#1a1a1a', padding: '5px 10px', colorScheme: 'light' } }}
              sx={{
                '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: '#fff' },
                '& fieldset': { borderColor: 'rgba(255,255,255,0.5)' },
                '& .MuiOutlinedInput-root:hover fieldset': { borderColor: '#fff' },
              }}
            />
            <Button
              size="small" variant="contained"
              startIcon={loading ? <CircularProgress size={13} color="inherit" /> : <RefreshRoundedIcon />}
              onClick={fetchReport}
              disabled={loading}
              sx={{ borderRadius: 2, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.2)', border: '1.5px solid rgba(255,255,255,0.4)', color: '#fff',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.4)' } }}
            >
              Load
            </Button>
            <ReportExportMenu
              disabled={tab === 0 ? stockSummary.length === 0 : chargedRows.length === 0}
              exporting={exporting}
              onExportPdf={handleExportPdf}
              onExportExcel={handleExportExcel}
              sx={{ background: 'rgba(255,255,255,0.2)', border: '1.5px solid rgba(255,255,255,0.4)' }}
            />
          </Stack>
        </Stack>

        {/* Summary chips */}
        <Stack direction="row" spacing={1} sx={{ mt: 1.75, flexWrap: 'wrap', gap: 0.75 }}>
          <Chip label={`${latestRows.length} Items`} size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', fontWeight: 700, fontSize: 11 }} />
          <Chip label={`${stockSummary.length} Stock Batches`} size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', fontWeight: 700, fontSize: 11 }} />
          <Chip icon={<ReportProblemRoundedIcon sx={{ fontSize: '14px !important', color: '#ffcc02 !important' }} />}
            label={`${chargedRows.length} Charged Items · ₹${totalCharged.toFixed(2)}`} size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff', fontWeight: 700, fontSize: 11 }} />
          {lowStockCount > 0 && (
            <Chip label={`${lowStockCount} Low Stock`} size="small"
              sx={{ bgcolor: alpha('#c62828', 0.7), color: '#fff', fontWeight: 700, fontSize: 11 }} />
          )}
        </Stack>
      </Box>

      {/* ── Tabs ── */}
      <Box sx={{ bgcolor: '#fff', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2 }}>
          <Tab label="Stock Summary" icon={<InventoryRoundedIcon sx={{ fontSize: 16 }} />} iconPosition="start"
            sx={{ fontSize: 12.5, fontWeight: 600, textTransform: 'none', minHeight: 46 }} />
          <Tab label={`Charged Items${chargedRows.length > 0 ? ` (${chargedRows.length})` : ''}`}
            icon={<ReportProblemRoundedIcon sx={{ fontSize: 16 }} />} iconPosition="start"
            sx={{ fontSize: 12.5, fontWeight: 600, textTransform: 'none', minHeight: 46 }} />
        </Tabs>
      </Box>

      {/* ── Content ── */}
      <Box sx={{ bgcolor: 'grey.50', minHeight: 400 }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress sx={{ color: '#e64a19' }} />
          </Box>
        ) : tab === 0 ? (
          /* ── Stock Summary tab ── */
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            {stockSummary.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <InventoryRoundedIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
                <Typography color="text.secondary">No items configured</Typography>
              </Box>
            ) : (
              <>
                {/* Table header — one row per dated stock batch, newest first */}
                <Box sx={{ display: 'grid', gridTemplateColumns: '32px 90px 1fr 100px 90px 90px 90px 110px', gap: 0,
                  bgcolor: alpha('#e64a19', 0.08), borderRadius: '8px 8px 0 0', border: '1px solid', borderColor: 'divider',
                  px: 2, py: 1 }}>
                  {['', 'Date', 'Item', 'Category', 'Opening', 'Issued', 'Missing', 'Current Stock'].map((h, i) => (
                    <Typography key={h || `h-${i}`} sx={{ fontSize: 10.5, fontWeight: 700, color: '#bf360c' }}>{h}</Typography>
                  ))}
                </Box>
                <Box sx={{ border: '1px solid', borderTop: 'none', borderColor: 'divider', borderRadius: '0 0 8px 8px', overflow: 'hidden', bgcolor: '#fff' }}>
                  {stockSummary.map((row, idx) => {
                    const isLow = row.currentStock < 5;
                    const catColor = categoryColor(row.category);
                    const rowKey = row.batchId ? String(row.batchId) : `no-stock-${row.itemId}`;
                    const itemHistory = historyByItem[String(row.itemId)] || [];
                    const isExpanded = expandedRow === rowKey;
                    return (
                      <Box key={rowKey}>
                        <Box
                          onClick={() => itemHistory.length > 0 && setExpandedRow(isExpanded ? null : rowKey)}
                          sx={{
                            display: 'grid', gridTemplateColumns: '32px 90px 1fr 100px 90px 90px 90px 110px',
                            bgcolor: isExpanded ? alpha('#e64a19', 0.05) : (idx % 2 === 0 ? '#fff' : 'grey.50'),
                            borderTop: idx > 0 ? '1px solid' : 'none', borderColor: 'divider',
                            alignItems: 'center', px: 2, py: 0.85,
                            cursor: itemHistory.length > 0 ? 'pointer' : 'default',
                          }}>
                          <IconButton size="small" disabled={itemHistory.length === 0}
                            sx={{ p: 0.25, visibility: itemHistory.length > 0 ? 'visible' : 'hidden' }}>
                            {isExpanded
                              ? <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#bf360c' }} />
                              : <ChevronRightRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />}
                          </IconButton>
                          <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                            {row.date ? new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                          </Typography>
                          <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{row.name}</Typography>
                          <Chip label={row.category} size="small"
                            sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: alpha(catColor, 0.12), color: catColor, width: 'fit-content' }} />
                          <Typography sx={{ fontSize: 12 }}>{row.openingStock}</Typography>
                          <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#e65100' }}>{row.issued}</Typography>
                          <Typography sx={{ fontSize: 12, fontWeight: 600, color: row.missing > 0 ? '#c62828' : 'text.secondary' }}>
                            {row.missing || '—'}
                          </Typography>
                          <Stack direction="row" spacing={0.5} alignItems="center">
                            <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: isLow ? '#c62828' : '#2e7d32', flexShrink: 0 }} />
                            <Typography sx={{ fontSize: 13, fontWeight: 700, color: isLow ? '#c62828' : '#2e7d32' }}>
                              {row.currentStock}
                            </Typography>
                            {isLow && row.currentStock > 0 && (
                              <Chip label="Low" size="small"
                                sx={{ height: 17, fontSize: 9, fontWeight: 700, bgcolor: alpha('#c62828', 0.1), color: '#c62828' }} />
                            )}
                            {row.currentStock <= 0 && (
                              <Chip label="Out" size="small"
                                sx={{ height: 17, fontSize: 9, fontWeight: 700, bgcolor: '#c62828', color: '#fff' }} />
                            )}
                          </Stack>
                        </Box>
                        <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                          <Box sx={{ bgcolor: alpha('#e64a19', 0.04), borderTop: '1px solid', borderColor: 'divider', px: 2, py: 2 }}>
                            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                              <HistoryRoundedIcon sx={{ fontSize: 15, color: '#bf360c' }} />
                              <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#bf360c' }}>
                                Usage history — {row.name}
                              </Typography>
                              <Chip label={`${itemHistory.length} record${itemHistory.length === 1 ? '' : 's'}`} size="small"
                                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: alpha('#bf360c', 0.1), color: '#bf360c' }} />
                            </Stack>
                            <Box sx={{ border: '1px solid', borderColor: alpha('#bf360c', 0.15), borderRadius: 2, overflow: 'hidden', bgcolor: '#fff' }}>
                              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 1.5,
                                bgcolor: alpha('#bf360c', 0.07), px: 1.75, py: 0.75 }}>
                                {['Date', 'Room', 'Qty', 'Checked By'].map((h) => (
                                  <Typography key={h} sx={{ fontSize: 9.5, fontWeight: 700, color: '#bf360c', textTransform: 'uppercase', letterSpacing: 0.3 }}>{h}</Typography>
                                ))}
                              </Box>
                              {itemHistory.map((h, hi) => (
                                <Box key={hi} sx={{
                                  display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 1.5,
                                  alignItems: 'center', px: 1.75, py: 0.65,
                                  bgcolor: hi % 2 === 0 ? '#fff' : 'grey.50',
                                  borderTop: hi > 0 ? '1px solid' : 'none', borderColor: 'divider',
                                }}>
                                  <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                                    {h.date ? new Date(h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                                  </Typography>
                                  <Chip label={`Rm ${h.roomNumber || '—'}`} size="small"
                                    sx={{ height: 19, fontSize: 10, fontWeight: 700, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0', width: 'fit-content' }} />
                                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#e65100' }}>{h.qty}</Typography>
                                  <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>{h.checkedBy || '—'}</Typography>
                                </Box>
                              ))}
                            </Box>
                          </Box>
                        </Collapse>
                      </Box>
                    );
                  })}
                </Box>
              </>
            )}
          </Box>
        ) : (
          /* ── Charged Items tab — not-consumed items billed to a guest at checkout ── */
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            {chargedRows.length === 0 ? (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <ReportProblemRoundedIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
                <Typography color="text.secondary">No charged items in the selected date range</Typography>
              </Box>
            ) : (
              <>
                {/* Table header */}
                <Box sx={{ display: 'grid', gridTemplateColumns: '120px 80px 1fr 60px 100px 130px', gap: 0,
                  bgcolor: alpha('#c62828', 0.07), borderRadius: '8px 8px 0 0', border: '1px solid', borderColor: 'divider',
                  px: 2, py: 1 }}>
                  {['Date', 'Room', 'Item', 'Qty', 'Charge', 'Checked By'].map((h) => (
                    <Typography key={h} sx={{ fontSize: 10.5, fontWeight: 700, color: '#c62828' }}>{h}</Typography>
                  ))}
                </Box>
                <Box sx={{ border: '1px solid', borderTop: 'none', borderColor: 'divider', borderRadius: '0 0 8px 8px', overflow: 'hidden', bgcolor: '#fff' }}>
                  {chargedRows.map((row, idx) => (
                    <Box key={idx} sx={{
                      display: 'grid', gridTemplateColumns: '120px 80px 1fr 60px 100px 130px',
                      bgcolor: idx % 2 === 0 ? '#fff' : 'grey.50',
                      borderTop: idx > 0 ? '1px solid' : 'none', borderColor: 'divider',
                      alignItems: 'center', px: 2, py: 0.85,
                    }}>
                      <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                        {row.date ? new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—'}
                      </Typography>
                      <Chip label={`Rm ${row.roomNumber || '—'}`} size="small"
                        sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0', width: 'fit-content' }} />
                      <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{row.itemName}</Typography>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{row.qty}</Typography>
                      <Chip label={`₹${Number(row.chargeAmount).toFixed(2)}`} size="small"
                        sx={{ height: 20, fontSize: 11, fontWeight: 800, bgcolor: '#c62828', color: '#fff', width: 'fit-content' }} />
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>{row.checkedBy || '—'}</Typography>
                    </Box>
                  ))}
                </Box>
              </>
            )}
          </Box>
        )}
      </Box>
    </Box>
  );
}
