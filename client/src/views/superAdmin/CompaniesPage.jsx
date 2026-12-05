import { useCallback, useEffect, useState } from 'react';

import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import OutlinedInput from '@mui/material/OutlinedInput';
import Paper from '@mui/material/Paper';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import {
  IconDotsVertical,
  IconEye,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTrash,
} from '@tabler/icons-react';

import axios from '../../utils/axios';
import CompanyDetailsDrawer from './CompanyDetailsDrawer';
import CreateCompanyDialog from './CreateCompanyDialog';
import EditCompanyDialog from './EditCompanyDialog';

const PLAN_COLORS = {
  full: 'primary',
  restaurant: 'success',
  takeaway: 'warning',
  'hotel-restaurant': 'info',
  'hotel-restaurant-banquet': 'info',
  'hotel-banquet': 'info',
  'restaurant-takeaway': 'secondary',
};

const PLAN_LABELS = {
  full: 'Full',
  restaurant: 'Restaurant',
  takeaway: 'Take Away',
  'hotel-restaurant': 'Hotel + Restaurant',
  'hotel-restaurant-banquet': 'Hotel + Rest. + Banquet',
  'hotel-banquet': 'Hotel + Banquet',
  'restaurant-takeaway': 'Rest. + Take Away',
};

function CompanyAvatar({ name }) {
  const letter = (name || '?').charAt(0).toUpperCase();
  const colors = ['#1976d2', '#388e3c', '#f57c00', '#7b1fa2', '#c62828', '#00838f'];
  const color = colors[letter.charCodeAt(0) % colors.length];
  return (
    <Avatar sx={{ width: 32, height: 32, bgcolor: color, fontSize: 14, fontWeight: 700 }}>
      {letter}
    </Avatar>
  );
}

function DeleteConfirmDialog({ company, open, onClose, onConfirm, loading }) {
  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Typography variant="h5" fontWeight={700}>Delete Company</Typography>
      </DialogTitle>
      <DialogContent>
        <Typography color="text.secondary">
          Are you sure you want to delete{' '}
          <strong>{company?.name}</strong>?{' '}
          This action cannot be undone.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Button onClick={onClose} disabled={loading} variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={loading}
          variant="contained"
          color="error"
          sx={{ borderRadius: 2, textTransform: 'none', minWidth: 100 }}
          startIcon={loading ? <CircularProgress size={14} color="inherit" /> : null}
        >
          {loading ? 'Deleting...' : 'Delete'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ActionsMenu({ company, onView, onEdit, onDelete }) {
  const [anchor, setAnchor] = useState(null);
  const open = Boolean(anchor);
  const close = () => setAnchor(null);

  return (
    <>
      <IconButton size="small" onClick={(e) => setAnchor(e.currentTarget)}>
        <IconDotsVertical size={18} />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={open}
        onClose={close}
        PaperProps={{ elevation: 3, sx: { minWidth: 170, borderRadius: 2 } }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
      >
        <MenuItem
          onClick={() => { onView(company); close(); }}
          sx={{ gap: 1.5, fontSize: 14 }}
        >
          <IconEye size={16} color="#555" />
          View Details
        </MenuItem>
        <MenuItem
          onClick={() => { onEdit(company); close(); }}
          sx={{ gap: 1.5, fontSize: 14 }}
        >
          <IconSettings size={16} color="#555" />
          Settings
        </MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem
          onClick={() => { onDelete(company); close(); }}
          sx={{ gap: 1.5, fontSize: 14, color: 'error.main' }}
        >
          <IconTrash size={16} />
          Delete
        </MenuItem>
      </Menu>
    </>
  );
}

export default function CompaniesPage() {
  const [companies, setCompanies] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [drawerCompany, setDrawerCompany] = useState(null);
  const [editCompany, setEditCompany] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  const showToast = (message, severity = 'success') => setToast({ open: true, message, severity });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/v1/super-admin/companies', {
        params: { search: debouncedSearch, page: page + 1, limit: rowsPerPage },
      });
      setCompanies(res.data.data || []);
      setTotal(res.data.meta?.total || 0);
    } catch {
      showToast('Failed to load companies', 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, rowsPerPage]);

  useEffect(() => { fetchCompanies(); }, [fetchCompanies]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await axios.delete(`/api/v1/super-admin/companies/${deleteTarget.tenantId}`);
      showToast(`"${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      fetchCompanies();
    } catch {
      showToast('Delete failed', 'error');
    } finally {
      setDeleteLoading(false);
    }
  };

  const fmt = (d) =>
    d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

  const TABLE_HEADERS = ['#', 'Company', 'Contact', 'Status', 'Plan', 'Max Users', 'Expires', 'Created', 'Actions'];

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* Page header */}
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" mb={3}>
        <Box>
          <Typography variant="h3" fontWeight={700}>Companies</Typography>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            {total} registered
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<IconPlus size={18} />}
          onClick={() => setCreateOpen(true)}
          sx={{ borderRadius: 2, textTransform: 'none', px: 2.5 }}
        >
          New Company
        </Button>
      </Stack>

      {/* Search */}
      <OutlinedInput
        value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(0); }}
        placeholder="Search companies..."
        size="small"
        startAdornment={
          <InputAdornment position="start">
            <IconSearch size={16} />
          </InputAdornment>
        }
        sx={{ mb: 2, width: { xs: '100%', sm: 280 }, borderRadius: 2 }}
      />

      {/* Table */}
      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: 'grey.50' }}>
              {TABLE_HEADERS.map((h) => (
                <TableCell key={h} sx={{ fontWeight: 600, fontSize: 12, color: 'text.secondary', py: 1.5 }}>
                  {h}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={TABLE_HEADERS.length} align="center" sx={{ py: 6 }}>
                  <CircularProgress size={28} />
                </TableCell>
              </TableRow>
            ) : companies.length === 0 ? (
              <TableRow>
                <TableCell colSpan={TABLE_HEADERS.length} align="center" sx={{ py: 6 }}>
                  <Typography color="text.secondary">No companies found</Typography>
                </TableCell>
              </TableRow>
            ) : (
              companies.map((company, idx) => (
                <TableRow key={company.tenantId} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ color: 'text.secondary', width: 40 }}>
                    {page * rowsPerPage + idx + 1}
                  </TableCell>

                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <CompanyAvatar name={company.name} />
                      <Box>
                        <Typography variant="body2" fontWeight={600}>{company.name}</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                          /{company.tenantId}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2">
                      {company.contact?.email || company.contact?.phone || '—'}
                    </Typography>
                    {company.defaultUser?.email && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace' }}>
                        Login: {company.defaultUser.email}
                      </Typography>
                    )}
                    {company.defaultUser?.password && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontFamily: 'monospace' }}>
                        Pass: {company.defaultUser.password}
                      </Typography>
                    )}
                  </TableCell>

                  <TableCell>
                    <Chip
                      label={company.active ? 'Active' : 'Inactive'}
                      size="small"
                      color={company.active ? 'success' : 'default'}
                      sx={{ fontWeight: 600, fontSize: 11 }}
                    />
                  </TableCell>

                  <TableCell>
                    <Chip
                      label={PLAN_LABELS[company.plan] || company.plan}
                      size="small"
                      variant="outlined"
                      color={PLAN_COLORS[company.plan] || 'default'}
                      sx={{ fontSize: 11 }}
                    />
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2">
                      {company.billing?.maxUsers != null ? company.billing.maxUsers : '∞'}
                    </Typography>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2">
                      {company.billing?.expiresAt ? fmt(company.billing.expiresAt) : 'Never'}
                    </Typography>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2">{fmt(company.createdAt)}</Typography>
                  </TableCell>

                  <TableCell>
                    <ActionsMenu
                      company={company}
                      onView={(c) => setDrawerCompany(c)}
                      onEdit={(c) => setEditCompany(c)}
                      onDelete={(c) => setDeleteTarget(c)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <TablePagination
          component="div"
          count={total}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={(_, p) => setPage(p)}
          onRowsPerPageChange={(e) => { setRowsPerPage(+e.target.value); setPage(0); }}
          rowsPerPageOptions={[10, 25, 50]}
          labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
          sx={{ borderTop: '1px solid', borderColor: 'divider' }}
        />
      </TableContainer>

      {/* Create dialog */}
      <CreateCompanyDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => { showToast('Company created successfully'); fetchCompanies(); }}
      />

      {/* View Details drawer */}
      <CompanyDetailsDrawer
        company={drawerCompany}
        open={Boolean(drawerCompany)}
        onClose={() => setDrawerCompany(null)}
        onEdit={(c) => { setDrawerCompany(null); setEditCompany(c); }}
      />

      {/* Edit dialog */}
      <EditCompanyDialog
        company={editCompany}
        open={Boolean(editCompany)}
        onClose={() => setEditCompany(null)}
        onSaved={() => { showToast('Company updated'); fetchCompanies(); }}
      />

      {/* Delete confirmation */}
      <DeleteConfirmDialog
        company={deleteTarget}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleteLoading}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} variant="filled" sx={{ borderRadius: 2 }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
