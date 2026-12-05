import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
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
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import {
  fetchReceiptNotesData,
  fetchReceiptNotePartiesData,
  fetchSuppliersData,
  createReceiptNoteThunk,
  updateReceiptNoteThunk,
  cancelReceiptNoteThunk,
} from '../../../store/slices/restaurant';
import { openSnackbar } from '../../../store/slices/snackbar';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReceiptNoteDialog from './ReceiptNoteDialog';
import ReceiptNoteImportButton from '../../masters/ReceiptNoteImportButton';

function fmtDate(d) {
  if (!d) return '—';
  const date = new Date(d);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatINR(n) {
  return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ReceiptNoteEntry() {
  const dispatch = useDispatch();
  const rows = useSelector((state) => state.restaurant.receiptNoteRows || []);
  const loading = useSelector((state) => state.restaurant.receiptNoteLoading);
  const historyParties = useSelector((state) => state.restaurant.receiptNoteParties || []);
  const suppliers = useSelector((state) => state.restaurant.suppliers || []);

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(15);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterParty, setFilterParty] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState('add');
  const [activeReceiptNote, setActiveReceiptNote] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(() => {
    dispatch(fetchReceiptNotesData({ dateFrom, dateTo, search }));
  }, [dispatch, dateFrom, dateTo, search]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    dispatch(fetchReceiptNotePartiesData());
    dispatch(fetchSuppliersData());
  }, [dispatch]);
  useEffect(() => { setPage(0); }, [dateFrom, dateTo, search, filterParty]);

  // Party Name filter (2026-09-04) — dropdown built from the party names that actually appear in
  // the currently-loaded Receipt Notes, same "only show relevant values" convention as
  // Store/Allotment/Reports' own Party filters, rather than every party ever added to the master.
  const partyFilterOptions = useMemo(
    () => Array.from(new Set((rows || []).map((r) => r.partyName).filter(Boolean))).sort(),
    [rows]
  );
  const filteredRows = useMemo(
    () => (filterParty ? rows.filter((r) => r.partyName === filterParty) : rows),
    [rows, filterParty]
  );

  const totalAmount = filteredRows.reduce((sum, row) => sum + (Number(row.grandTotal) || 0), 0);
  const paginated = filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  const partyOptions = useMemo(() => {
    const dedupeKey = (p) => (p.gstNumber || p.contactNumber || p.partyName || '').trim().toLowerCase();
    const merged = new Map();
    (suppliers || []).forEach((s) => {
      merged.set(dedupeKey({ gstNumber: s.gstin, contactNumber: s.phone, partyName: s.name }), {
        partyName: s.name || '',
        gstNumber: s.gstin || '',
        address: s.address || '',
        state: s.state || '',
        stateCode: s.stateCode || '',
        pincode: s.pincode || '',
        contactNumber: s.phone || '',
      });
    });
    (historyParties || []).forEach((p) => {
      const key = dedupeKey(p);
      if (key && !merged.has(key)) merged.set(key, p);
    });
    return Array.from(merged.values());
  }, [suppliers, historyParties]);

  const openAddDialog = () => {
    setDialogMode('add');
    setActiveReceiptNote(null);
    setDialogError('');
    setDialogOpen(true);
  };
  const openViewDialog = (row) => {
    setDialogMode('view');
    setActiveReceiptNote(row);
    setDialogError('');
    setDialogOpen(true);
  };
  const openEditDialog = (row) => {
    setDialogMode('edit');
    setActiveReceiptNote(row);
    setDialogError('');
    setDialogOpen(true);
  };

  const handleCancel = async (row) => {
    if (!window.confirm(`Cancel Voucher #${row.voucherNumber || 'record'}? This cannot be undone.`)) return;
    try {
      await dispatch(cancelReceiptNoteThunk(row.id || row._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: 'Receipt Note cancelled', severity: 'success' }));
      dispatch(fetchReceiptNotesData({}));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to cancel', severity: 'error' }));
    }
  };

  const handleSubmit = async (payload) => {
    setSaving(true);
    setDialogError('');
    try {
      if (dialogMode === 'edit' && activeReceiptNote?.id) {
        await dispatch(updateReceiptNoteThunk({ id: activeReceiptNote.id, payload })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Receipt Note updated', severity: 'success' }));
      } else {
        await dispatch(createReceiptNoteThunk(payload)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Receipt Note saved', severity: 'success' }));
      }
      setDialogOpen(false);
      load();
      dispatch(fetchReceiptNotePartiesData());
    } catch (err) {
      setDialogError(err?.message || 'Failed to save Receipt Note');
    } finally {
      setSaving(false);
    }
  };

  const HEADERS = ['ENTRY DATE', 'PARTICULARS', 'VOUCHER NUMBER', 'AMOUNT', 'ACTIONS'];

  const [exporting, setExporting] = useState(false);

  // Real .xlsx export (2026-09-05), not a raw CSV — same fix as KotRegister/BillingRegister
  // (2026-08-22): a CSV has no per-cell type metadata, so Excel's importer guesses at open time and
  // sometimes guesses wrong (garbled "—" placeholders when the CSV isn't opened as UTF-8). A real
  // .xlsx carries an explicit type per cell, so Excel renders exactly what's given, no guessing.
  const handleExport = async () => {
    setExporting(true);
    try {
      const totalAmount = filteredRows.reduce((s, row) => s + (Number(row.grandTotal) || 0), 0);
      await exportReportToExcel({
        fileName: `receipt-notes${dateFrom ? `-${dateFrom}` : ''}${dateTo ? `-to-${dateTo}` : ''}.xlsx`,
        sheetName: 'Receipt Notes',
        title: 'Receipt Note',
        subtitle: dateFrom || dateTo ? `Date Range: ${dateFrom || '—'} to ${dateTo || '—'}` : 'Date Range: All',
        columns: [
          { key: 'entryDate',  header: 'Entry Date',      align: 'left',  width: 14 },
          { key: 'party',      header: 'Particulars',     align: 'left',  width: 20 },
          { key: 'voucher',    header: 'Voucher Number',  align: 'left',  width: 18 },
          { key: 'amount',     header: 'Amount',          align: 'right', width: 13 },
        ],
        rows: filteredRows.map((row) => ({
          entryDate: fmtDate(row.createdAt),
          party: row.partyName,
          voucher: row.voucherNumber,
          amount: (Number(row.grandTotal) || 0).toFixed(2),
        })),
        totalsRow: { voucher: 'TOTAL', amount: totalAmount.toFixed(2) },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner (Terracotta Gradient) ─────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2, sm: 2.25 },
          borderRadius: '18px',
          background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)',
          color: '#FFFFFF',
          boxShadow: '0 6px 20px -4px rgba(222,90,61,0.22)'
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
        >
          {/* Title & Tag */}
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '12px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Receipt Note
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.2,
                    borderRadius: '10px',
                    bgcolor: 'rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase'
                  }}
                >
                  INWARD LEDGER
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>
                Record supplier invoices, purchase inward receipts and review purchase entry report
              </Typography>
            </Box>
          </Stack>

          {/* Action Buttons */}
          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap">
            <ReceiptNoteImportButton
              onImported={load}
              variant="contained"
              sx={{ borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.18)', color: '#FFFFFF', fontWeight: 700, fontSize: '0.8rem', textTransform: 'none', height: 38, px: 2, boxShadow: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' } }}
            />
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
              onClick={openAddDialog}
              sx={{
                borderRadius: '12px',
                bgcolor: '#FFFFFF',
                color: '#DE5A3D',
                fontWeight: 700,
                fontSize: '0.8rem',
                textTransform: 'none',
                height: 38,
                px: 2,
                boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                '&:hover': { bgcolor: '#FFF5F2' }
              }}
            >
              Add Receipt Note
            </Button>
            <Button
              variant="contained"
              startIcon={<FileDownloadOutlinedIcon sx={{ fontSize: 18 }} />}
              onClick={handleExport}
              disabled={filteredRows.length === 0 || exporting}
              sx={{
                borderRadius: '12px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.8rem',
                textTransform: 'none',
                height: 38,
                px: 2,
                border: '1px solid rgba(255, 255, 255, 0.3)',
                boxShadow: 'none',
                '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.3)' }
              }}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* ── Summary Cards ────────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        {/* Card 1: TOTAL INVOICED VALUE */}
        <Grid size={{ xs: 12, sm: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              height: '100%'
            }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                TOTAL INVOICED VALUE
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                ₹{formatINR(totalAmount)}
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#ECFDF5',
                color: '#10B981',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.2rem',
                fontWeight: 900
              }}
            >
              ₹
            </Box>
          </Box>
        </Grid>

        {/* Card 2: ACTIVE INVOICES */}
        <Grid size={{ xs: 12, sm: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              height: '100%'
            }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                ACTIVE INVOICES
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {filteredRows.length} Vouchers
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#FFF1EE',
                color: '#DE5A3D',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <DescriptionOutlinedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>
      </Grid>

      {/* ── Filter Bar ────────────────────────────────────────────────────── */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', mb: 0.5, letterSpacing: '0.04em' }}>
              FROM
            </Typography>
            <TextField
              fullWidth
              type="date"
              size="small"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#FAF8F7',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  height: 38,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', mb: 0.5, letterSpacing: '0.04em' }}>
              TO
            </Typography>
            <TextField
              fullWidth
              type="date"
              size="small"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#FAF8F7',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  height: 38,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', mb: 0.5, letterSpacing: '0.04em' }}>
              PARTY NAME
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
                  bgcolor: '#FAF8F7',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  height: 38,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Parties</MenuItem>
              {partyFilterOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', mb: 0.5, letterSpacing: '0.04em' }}>
              SEARCH
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="Party name, voucher no., supplier invoice no..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                  </InputAdornment>
                )
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#FAF8F7',
                  fontSize: '0.82rem',
                  height: 38,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
        </Grid>
      </Box>

      {/* ── Table Paper ───────────────────────────────────────────────────── */}
      <Paper
        elevation={0}
        sx={{
          borderRadius: '22px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 10px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        {loading ? (
          <Stack alignItems="center" justifyContent="center" sx={{ py: 8 }}>
            <CircularProgress size={32} sx={{ color: '#DE5A3D' }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 600 }}>
              Loading receipt notes...
            </Typography>
          </Stack>
        ) : (
          <>
            <TableContainer>
              <Table size="medium">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                      ENTRY DATE
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                      PARTICULARS
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                      VOUCHER NUMBER
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                      AMOUNT
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                      ACTIONS
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginated.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={HEADERS.length} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                        No Receipt Notes found for the selected period.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginated.map((row) => (
                      <TableRow
                        key={row.id || row._id}
                        hover
                        sx={{
                          '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                          '&:hover': { bgcolor: '#FCFAF9' },
                          transition: 'background-color 0.15s'
                        }}
                      >
                        {/* Entry Date */}
                        <TableCell sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', px: 2.5, whiteSpace: 'nowrap' }}>
                          {fmtDate(row.createdAt)}
                        </TableCell>

                        {/* Particulars */}
                        <TableCell sx={{ minWidth: 200 }}>
                          <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                            {row.partyName}
                          </Typography>
                          {row.supplierInvoiceNo && (
                            <Typography sx={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 600, mt: 0.2 }}>
                              Supplier Inv: {row.supplierInvoiceNo}
                            </Typography>
                          )}
                        </TableCell>

                        {/* Voucher Number Pill */}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Stack spacing={0.5}>
                            <Box
                              sx={{
                                display: 'inline-block',
                                px: 1.25,
                                py: 0.35,
                                borderRadius: '16px',
                                bgcolor: row.status === 'cancelled' ? '#FEF2F2' : '#EFF6FF',
                                border: `1px solid ${row.status === 'cancelled' ? '#FECACA' : '#DBEAFE'}`,
                                color: row.status === 'cancelled' ? '#DC2626' : '#1E40AF',
                                fontSize: '0.76rem',
                                fontWeight: 800,
                                textDecoration: row.status === 'cancelled' ? 'line-through' : 'none',
                              }}
                            >
                              {row.voucherNumber || '—'}
                            </Box>
                            {row.status === 'cancelled' && (
                              <Box sx={{ display: 'inline-block', px: 0.75, py: 0.2, borderRadius: '8px', bgcolor: '#DC2626', color: '#fff', fontSize: '0.65rem', fontWeight: 800 }}>
                                CANCELLED
                              </Box>
                            )}
                          </Stack>
                        </TableCell>

                        {/* Amount */}
                        <TableCell sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#0F766E', whiteSpace: 'nowrap' }}>
                          ₹{formatINR(row.grandTotal)}
                        </TableCell>

                        {/* Actions */}
                        <TableCell align="right" sx={{ px: 2.5, whiteSpace: 'nowrap' }}>
                          <Stack direction="row" spacing={0.6} justifyContent="flex-end">
                            <Tooltip title="View Receipt Note" arrow>
                              <IconButton
                                size="small"
                                onClick={() => openViewDialog(row)}
                                sx={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: '8px',
                                  bgcolor: '#EFF6FF',
                                  color: '#2563EB',
                                  '&:hover': { bgcolor: '#DBEAFE' }
                                }}
                              >
                                <VisibilityRoundedIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                            {row.status !== 'cancelled' && (
                              <Tooltip title="Edit" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => openEditDialog(row)}
                                  sx={{
                                    width: 30,
                                    height: 30,
                                    borderRadius: '8px',
                                    bgcolor: '#FFFBEB',
                                    color: '#D97706',
                                    '&:hover': { bgcolor: '#FEF3C7' }
                                  }}
                                >
                                  <EditRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {row.status !== 'cancelled' && (
                              <Tooltip title="Cancel Voucher" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleCancel(row)}
                                  sx={{
                                    width: 30,
                                    height: 30,
                                    borderRadius: '8px',
                                    bgcolor: '#FEF2F2',
                                    color: '#DC2626',
                                    '&:hover': { bgcolor: '#FEE2E2' }
                                  }}
                                >
                                  <CancelOutlinedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={filteredRows.length}
              page={page}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
              rowsPerPageOptions={[10, 15, 25, 50]}
              sx={{ borderTop: '1px solid #F1ECE8', fontSize: '0.8rem', color: '#64748B' }}
            />
          </>
        )}
      </Paper>

      <ReceiptNoteDialog
        open={dialogOpen}
        mode={dialogMode}
        receiptNote={activeReceiptNote}
        parties={partyOptions}
        saving={saving}
        error={dialogError}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSubmit}
      />
    </Stack>
  );
}
