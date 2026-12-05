import { useEffect, useState } from 'react';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DomainRoundedIcon from '@mui/icons-material/DomainRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import GstinField from '../../../ui-component/GstinField';
import CompanyImportButton from '../../masters/CompanyImportButton';
import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchCompanies, createCompanyEntry, updateCompanyEntry, deleteCompanyEntry } from '../../../store/slices/hotel';

const GRADIENT = 'linear-gradient(135deg, #283593 0%, #3f51b5 100%)';
const ACCENT = '#283593';

function getInitialForm() {
  return { name: '', gstin: '', address: '', state: '', stateCode: '', pincode: '', contactPerson: '', phone: '', email: '' };
}

export default function Company() {
  const dispatch = useDispatch();
  const companies = useSelector((s) => s.hotel.companies);
  const mutating = useSelector((s) => s.hotel.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    dispatch(fetchCompanies());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (c) => {
    setEditTarget(c);
    setForm({
      name: c.name || '',
      gstin: c.gstin || '',
      address: c.address || '',
      state: c.state || '',
      stateCode: c.stateCode || '',
      pincode: c.pincode || '',
      contactPerson: c.contactPerson || '',
      phone: c.phone || '',
      email: c.email || ''
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateCompanyEntry({ id: editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Company updated', severity: 'success' }));
      } else {
        await dispatch(createCompanyEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Company added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteCompanyEntry(deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Company Master"
          secondary={
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <CompanyImportButton type="hotel" onImported={() => dispatch(fetchCompanies())} />
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon />}
                onClick={handleOpenAdd}
                sx={{ background: GRADIENT, '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' } }}
              >
                Add Company
              </Button>
            </Stack>
          }
        >
          {companies.length === 0 ? (
            <Box
              sx={{
                py: 8,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1.5,
                bgcolor: 'grey.50',
                borderRadius: 3,
                border: '1.5px dashed',
                borderColor: 'divider'
              }}
            >
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'rgba(40,53,147,0.1)', display: 'grid', placeItems: 'center' }}>
                <DomainRoundedIcon sx={{ fontSize: 28, color: ACCENT }} />
              </Box>
              <Typography variant="h4" color="text.secondary">
                No Companies Added
              </Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 420 }}>
                Add corporate/company clients here — Company Name, Address, PIN Code, and GST Number. They will appear as a searchable
                Company option when creating a reservation, auto-filling these billing details.
              </Typography>
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon />}
                onClick={handleOpenAdd}
                sx={{ mt: 0.5, background: GRADIENT, '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' } }}
              >
                Add First Company
              </Button>
            </Box>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Company Name</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>GSTIN</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Address</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>PIN Code</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Contact</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {companies.map((c) => (
                    <TableRow key={c._id} hover>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {c.name}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          {c.gstin || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {c.address || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          {c.pincode || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          {[c.contactPerson, c.phone].filter(Boolean).join(' · ') || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <IconButton size="small" onClick={() => handleOpenEdit(c)} sx={{ color: 'primary.main' }}>
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" onClick={() => setDeleteTarget(c)} sx={{ color: 'error.main' }}>
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </MainCard>
      </Grid>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.15)',
                    display: 'grid',
                    placeItems: 'center'
                  }}
                >
                  <DomainRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Company' : 'Add Company'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update company details' : 'Define a new company for reservation billing'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={() => setDialogOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Grid container spacing={2.5}>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Company Name *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Acme Corporation Pvt. Ltd."
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  GST Number
                </Typography>
                <GstinField
                  fullWidth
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
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  PIN Code
                </Typography>
                <TextField
                  fullWidth
                  value={form.pincode}
                  onChange={(e) => setForm((p) => ({ ...p, pincode: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Address
                </Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  State
                </Typography>
                <TextField
                  fullWidth
                  value={form.state}
                  onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  State Code
                </Typography>
                <TextField
                  fullWidth
                  value={form.stateCode}
                  onChange={(e) => setForm((p) => ({ ...p, stateCode: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Contact Person
                </Typography>
                <TextField
                  fullWidth
                  value={form.contactPerson}
                  onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Phone
                </Typography>
                <TextField
                  fullWidth
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Email
                </Typography>
                <TextField
                  fullWidth
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: 2,
              px: 3,
              background: GRADIENT,
              '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {editTarget ? 'Update' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4 } }}
      >
        <DialogTitle>
          <Typography variant="h3">Delete "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            This company will be removed from the Company list.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
