import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DomainRoundedIcon from '@mui/icons-material/DomainRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import Grid from '@mui/system/Grid';

import GstinField from '../../../ui-component/GstinField';
import CompanyImportButton from '../../masters/CompanyImportButton';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchSuppliersData, createSupplierEntry, updateSupplierEntry, deleteSupplierEntry } from '../../../store/slices/restaurant';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function getInitialForm() {
  return { name: '', gstin: '', address: '', state: '', stateCode: '', pincode: '', contactPerson: '', phone: '', email: '' };
}

export default function SupplierMaster() {
  const dispatch = useDispatch();
  const suppliers = useSelector((s) => s.restaurant.suppliers || []);
  const mutating = useSelector((s) => s.restaurant.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    dispatch(fetchSuppliersData());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (s) => {
    setEditTarget(s);
    setForm({
      name: s.name || '',
      gstin: s.gstin || '',
      address: s.address || '',
      state: s.state || '',
      stateCode: s.stateCode || '',
      pincode: s.pincode || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || ''
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateSupplierEntry({ id: editTarget.id || editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Company details updated', severity: 'success' }));
      } else {
        await dispatch(createSupplierEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Company created successfully', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteSupplierEntry(deleteTarget.id || deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" removed`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filteredSuppliers = useMemo(() => {
    if (!searchTerm.trim()) return suppliers;
    const term = searchTerm.toLowerCase();
    return suppliers.filter(
      (s) =>
        (s.name || '').toLowerCase().includes(term) ||
        (s.gstin || '').toLowerCase().includes(term) ||
        (s.contactPerson || '').toLowerCase().includes(term) ||
        (s.phone || '').toLowerCase().includes(term) ||
        (s.address || '').toLowerCase().includes(term)
    );
  }, [suppliers, searchTerm]);

  const uniqueStates = useMemo(() => {
    const list = Array.from(new Set(suppliers.map((s) => s.state).filter(Boolean)));
    return list;
  }, [suppliers]);

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2, sm: 2.25 },
          borderRadius: '18px',
          background: GRADIENT,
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
          {/* Title & Badge */}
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
              <BusinessRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Company Master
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
                    letterSpacing: '0.04em'
                  }}
                >
                  SUPPLIER DIRECTORY
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.9)', mt: 0.25, fontWeight: 500 }}>
                Manage verified supplier companies, GST registration numbers, and billing contacts
              </Typography>
            </Box>
          </Stack>

          {/* Top Actions */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <CompanyImportButton
              type="restaurant"
              onImported={() => dispatch(fetchSuppliersData())}
              variant="contained"
              sx={{
                bgcolor: 'rgba(255,255,255,0.18)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.8rem',
                borderRadius: '12px',
                px: 2,
                height: 38,
                textTransform: 'none',
                boxShadow: 'none',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' }
              }}
            />
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
              onClick={handleOpenAdd}
              sx={{
                bgcolor: '#FFFFFF',
                color: BRAND,
                fontWeight: 700,
                fontSize: '0.8rem',
                borderRadius: '12px',
                px: 2,
                height: 38,
                textTransform: 'none',
                boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                '&:hover': { bgcolor: '#F8FAFC', transform: 'translateY(-1px)' },
                transition: 'all 0.15s ease'
              }}
            >
              Add Company
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* ── Metric Stats Cards ────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        {/* Total Companies */}
        <Grid size={{ xs: 12, sm: 6, md: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <Box>
              <Typography
                sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}
              >
                REGISTERED COMPANIES
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {suppliers.length} Vendors
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#FFF1EE',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <DomainRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* GST Registered */}
        <Grid size={{ xs: 12, sm: 6, md: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <Box>
              <Typography
                sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}
              >
                GST REGISTERED
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F766E', mt: 0.5, letterSpacing: '-0.02em' }}>
                {suppliers.filter((s) => Boolean(s.gstin)).length} Active
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#F0FDF4',
                color: '#16A34A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <BusinessRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>
      </Grid>

      {/* ── Search & Filter Bar ───────────────────────────────────────────── */}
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
          <Grid size={12}>
            <Typography
              sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}
            >
              Search Directory
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by company name, GSTIN, contact person, phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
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
      </Box>

      {/* ── Table Container ───────────────────────────────────────────────── */}
      <Box
        sx={{
          borderRadius: '24px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        {filteredSuppliers.length === 0 ? (
          <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: '#FFFFFF' }}>
            <Box sx={{ width: 56, height: 56, borderRadius: '16px', bgcolor: '#FFF1EE', display: 'grid', placeItems: 'center' }}>
              <DomainRoundedIcon sx={{ fontSize: 28, color: BRAND }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>No Companies Found</Typography>
            <Typography sx={{ fontSize: '0.82rem', color: '#64748B', textAlign: 'center', maxWidth: 420 }}>
              {searchTerm
                ? 'No company matches your search criteria.'
                : 'Add supplier companies here — Name, Address, PIN Code, and GST Number.'}
            </Typography>
            {!searchTerm && (
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon />}
                onClick={handleOpenAdd}
                sx={{
                  mt: 0.5,
                  bgcolor: BRAND,
                  borderRadius: '12px',
                  textTransform: 'none',
                  fontWeight: 800,
                  '&:hover': { bgcolor: '#C5472B' }
                }}
              >
                Add First Company
              </Button>
            )}
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="medium">
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                    COMPANY NAME
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                    GSTIN
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                    ADDRESS & STATE
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                    PIN CODE
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em' }}>
                    CONTACT DETAILS
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}
                  >
                    ACTIONS
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredSuppliers.map((s) => (
                  <TableRow
                    key={s.id || s._id}
                    hover
                    sx={{
                      '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                      '&:hover': { bgcolor: '#FCFAF9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    {/* Company Name */}
                    <TableCell sx={{ px: 2.5 }}>
                      <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>{s.name}</Typography>
                    </TableCell>

                    {/* GSTIN Pill */}
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {s.gstin ? (
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '16px',
                            bgcolor: '#EFF6FF',
                            border: '1px solid #DBEAFE',
                            color: '#1E40AF',
                            fontSize: '0.76rem',
                            fontWeight: 800
                          }}
                        >
                          {s.gstin}
                        </Box>
                      ) : (
                        <Typography sx={{ fontSize: '0.82rem', color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>

                    {/* Address & State */}
                    <TableCell sx={{ minWidth: 200 }}>
                      <Typography sx={{ fontSize: '0.84rem', color: '#334155', fontWeight: 600 }}>{s.address || '—'}</Typography>
                      {s.state && (
                        <Typography sx={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 600, mt: 0.2 }}>
                          {s.state} {s.stateCode ? `(${s.stateCode})` : ''}
                        </Typography>
                      )}
                    </TableCell>

                    {/* PIN Code */}
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>{s.pincode || '—'}</Typography>
                    </TableCell>

                    {/* Contact */}
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>{s.contactPerson || '—'}</Typography>
                      {s.phone && (
                        <Typography sx={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600, mt: 0.2 }}>{s.phone}</Typography>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell align="right" sx={{ px: 2.5, whiteSpace: 'nowrap' }}>
                      <Stack direction="row" spacing={0.6} justifyContent="flex-end">
                        <Tooltip title="Edit Company" arrow>
                          <IconButton
                            size="small"
                            onClick={() => handleOpenEdit(s)}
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
                        <Tooltip title="Delete" arrow>
                          <IconButton
                            size="small"
                            onClick={() => setDeleteTarget(s)}
                            sx={{
                              width: 30,
                              height: 30,
                              borderRadius: '8px',
                              bgcolor: '#FEF2F2',
                              color: '#DC2626',
                              '&:hover': { bgcolor: '#FEE2E2' }
                            }}
                          >
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>

      {/* ── Add / Edit Dialog ─────────────────────────────────────────────── */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : '24px', overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.2)',
                    display: 'grid',
                    placeItems: 'center'
                  }}
                >
                  <DomainRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Company' : 'Add Company'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    {editTarget ? 'Update supplier details and tax profile' : 'Define a new supplier company for inward purchases'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={() => setDialogOpen(false)}
                sx={{
                  color: '#fff',
                  bgcolor: 'rgba(255,255,255,0.15)',
                  borderRadius: '10px',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' }
                }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: '#FDFCFB' }}>
          <Grid container spacing={2.25} sx={{ mt: 0.25 }}>
            <Grid size={12}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                Company Name *
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="e.g. Fresh Farms Suppliers Pvt. Ltd."
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                GST Number
              </Typography>
              <GstinField
                fullWidth
                size="small"
                value={form.gstin}
                onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value }))}
                onAutoFill={(data) => {
                  setForm((p) => ({
                    ...p,
                    name: data.tradeName || data.legalName || p.name,
                    address: data.address || p.address,
                    state: data.state || p.state,
                    stateCode: data.stateCode || p.stateCode,
                    pincode: data.pincode || p.pincode
                  }));
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                PIN Code
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.pincode}
                onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={12}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                Address
              </Typography>
              <TextField
                fullWidth
                multiline
                rows={2}
                value={form.address}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                State
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.state}
                onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                State Code
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.stateCode}
                onChange={(e) => setForm((p) => ({ ...p, stateCode: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                Contact Person
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.contactPerson}
                onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                Phone Number
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: '#475569',
                  mb: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                Email Address
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '14px',
                    bgcolor: '#FFFFFF',
                    fontSize: '0.84rem',
                    fontWeight: 600,
                    '& fieldset': { borderColor: '#E2E8F0' }
                  }
                }}
              />
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#FFFFFF', borderTop: '1px solid #F1ECE8' }}>
          <Button
            color="secondary"
            onClick={() => setDialogOpen(false)}
            sx={{ borderRadius: '12px', fontWeight: 700, textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: '12px',
              px: 3,
              fontWeight: 800,
              textTransform: 'none',
              bgcolor: BRAND,
              '&:hover': { bgcolor: '#C5472B' },
              '&.Mui-disabled': { bgcolor: 'rgba(0,0,0,0.12)' }
            }}
          >
            {editTarget ? 'Update Company' : 'Save Company'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirmation Dialog ────────────────────────────────────── */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: '20px', p: 1 } }}
      >
        <DialogTitle>
          <Typography sx={{ fontSize: '1.2rem', fontWeight: 800, color: '#0F172A' }}>Delete "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" sx={{ color: '#64748B', mt: 0.5, fontWeight: 500 }}>
            This supplier company will be removed from the Company Master list.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            color="secondary"
            onClick={() => setDeleteTarget(null)}
            sx={{ borderRadius: '10px', fontWeight: 700, textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDelete}
            disabled={mutating}
            sx={{ borderRadius: '10px', fontWeight: 800, textTransform: 'none', bgcolor: '#DC2626' }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
