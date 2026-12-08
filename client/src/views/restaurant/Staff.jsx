import { useEffect, useMemo, useState } from 'react';

import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import KeyRoundedIcon from '@mui/icons-material/KeyRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import PointOfSaleRoundedIcon from '@mui/icons-material/PointOfSaleRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';

import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import CircularProgress from '@mui/material/CircularProgress';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from 'store';
import { openSnackbar } from '../../store/slices/snackbar';
import {
  createRestaurantStaffMember,
  deleteRestaurantStaffMember,
  fetchDesignationsData,
  fetchNextEmpId,
  fetchRestaurantData,
  updateRestaurantStaffMember
} from '../../store/slices/restaurant';
import useAuth from '../../hooks/useAuth';
import AssignPicker from '../../ui-component/AssignPicker';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

const roleConfig = {
  manager: {
    accent: '#DE5A3D',
    bg: '#FFF1EE',
    department: 'Operations',
    label: 'Manager',
    icon: ManageAccountsRoundedIcon
  },
  cashier: {
    accent: '#0284C7',
    bg: '#F0F9FF',
    department: 'Billing',
    label: 'Cashier',
    icon: PointOfSaleRoundedIcon
  },
  waiter: {
    accent: '#16A34A',
    bg: '#F0FDF4',
    department: 'Floor',
    label: 'Waiter',
    icon: RoomServiceRoundedIcon
  },
  chef: {
    accent: '#D97706',
    bg: '#FFFBEB',
    department: 'Kitchen',
    label: 'Chef',
    icon: RestaurantMenuRoundedIcon
  },
  unassigned: {
    accent: '#64748B',
    bg: '#F8FAFC',
    department: 'Flexible Desk',
    label: 'Unassigned',
    icon: GroupsRoundedIcon
  }
};

function normalizeRole(role) {
  return String(role || '')
    .trim()
    .toLowerCase();
}

function getRoleMeta(role) {
  return roleConfig[normalizeRole(role)] || roleConfig.unassigned;
}

function getRoleLabel(role) {
  const normalized = normalizeRole(role);
  if (roleConfig[normalized]) return roleConfig[normalized].label;
  const raw = String(role || '').trim();
  if (!raw) return 'Unassigned';
  return raw.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getInitialFormState() {
  return {
    empId: '',
    name: '',
    role: 'waiter',
    email: '',
    phoneNumber: '',
    password: '',
    department: 'Floor'
  };
}

function getStaffEditState(staff = {}) {
  return {
    id: staff.id || '',
    empId: staff.empId || '',
    name: staff.name || '',
    role: normalizeRole(staff.role) || 'waiter',
    email: staff.email || '',
    phoneNumber: staff.phoneNumber || staff.phone || '',
    password: '',
    department: staff.department || ''
  };
}

function getAvatarLabel(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function normalizeStaffMember(staff) {
  return {
    ...staff,
    avatar: staff.avatar || getAvatarLabel(staff.name) || 'ST',
    department: staff.department || getRoleMeta(staff.role).department,
    phoneNumber: staff.phoneNumber || staff.phone || '',
    email: staff.email || '',
    empId: staff.empId || staff.employeeCode || '',
    role: normalizeRole(staff.role) || 'unassigned'
  };
}

export default function Staff() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { staffMembers, mutating, loading, designations, tables } = useSelector((state) => state.restaurant);
  const { modules } = useAuth();
  const hasTables = !modules?.length || modules.includes('restaurant');

  const [selectedRole, setSelectedRole] = useState('All Departments');
  const [searchTerm, setSearchTerm] = useState('');
  const [openAddDialog, setOpenAddDialog] = useState(false);
  const [staffForm, setStaffForm] = useState(getInitialFormState);
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [staffEditForm, setStaffEditForm] = useState(getInitialFormState);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [addFieldErrors, setAddFieldErrors] = useState({});

  useEffect(() => {
    dispatch(fetchRestaurantData());
    dispatch(fetchDesignationsData());
  }, [dispatch]);

  const waiters = useMemo(() => (staffMembers || []).map(normalizeStaffMember), [staffMembers]);

  const filteredWaiters = useMemo(() => {
    return waiters.filter((w) => {
      const matchQuery =
        !searchTerm.trim() ||
        (w.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.empId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.phoneNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.department || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchRole =
        selectedRole === 'All Departments' || normalizeRole(w.role) === normalizeRole(selectedRole);

      return matchQuery && matchRole;
    });
  }, [waiters, searchTerm, selectedRole]);

  const groupedWaiters = useMemo(() => {
    return filteredWaiters.reduce((acc, waiter) => {
      const role = normalizeRole(waiter.role) || 'unassigned';
      if (!acc[role]) acc[role] = [];
      acc[role].push(waiter);
      return acc;
    }, {});
  }, [filteredWaiters]);

  const allCategoryCounts = useMemo(() => {
    return waiters.reduce((acc, waiter) => {
      const role = normalizeRole(waiter.role) || 'unassigned';
      acc[role] = (acc[role] || 0) + 1;
      return acc;
    }, {});
  }, [waiters]);

  // Filter pills (2026-11-07 fix) — used to be Object.keys(roleConfig) only, so a custom
  // designation added via Designation Master (2026-11-03) could be assigned to staff (roleOptions
  // below already included it) but never got its own filter pill here, unlike the built-in
  // Manager/Cashier/Waiter/Chef roles. Built-ins first, then every custom designation not already
  // a built-in name, 'unassigned' always last (matches the old fixed order's own last entry).
  const roles = useMemo(() => {
    const builtIns = Object.keys(roleConfig).filter((key) => key !== 'unassigned');
    const custom = [...new Set(
      (designations || [])
        .map((d) => normalizeRole(d.name))
        .filter((key) => key && !roleConfig[key])
    )];
    return [...builtIns, ...custom, 'unassigned'];
  }, [designations]);

  // Dropdown options for Add/Edit Staff — built-in roles plus every custom designation from
  // Designation Master (2026-11-03), deduped so a custom name that collides with a built-in
  // (e.g. someone re-types "Waiter") doesn't produce a second entry.
  const roleOptions = useMemo(() => {
    const builtIns = Object.keys(roleConfig).map((key) => ({ value: key, label: roleConfig[key].label }));
    const seen = new Set(builtIns.map((opt) => opt.value));
    const custom = (designations || [])
      .map((d) => ({ value: normalizeRole(d.name), label: String(d.name || '').trim() }))
      .filter((opt) => opt.value && opt.label && !seen.has(opt.value));
    return [...builtIns, ...custom];
  }, [designations]);

  // Tables a waiter can look after, grouped by area.
  const tableOptions = useMemo(
    () =>
      [...(tables || [])]
        .sort((a, b) => String(a.area).localeCompare(String(b.area)) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true }))
        .map((table) => ({ id: table.id, name: table.name, group: table.area })),
    [tables]
  );
  const tablesOf = (staffId) => (tables || []).filter((table) => table.assignedWaiters?.some((waiter) => waiter.id === staffId)).map((table) => table.id);

  const handleOpenAddDialog = async () => {
    setAddFieldErrors({});
    setStaffForm(getInitialFormState());
    setOpenAddDialog(true);
    try {
      const nextEmpId = await dispatch(fetchNextEmpId()).unwrap();
      setStaffForm((prev) => ({ ...prev, empId: nextEmpId }));
    } catch (_) {
      // User can type manually
    }
  };

  const handleRoleChange = (role) => {
    const meta = getRoleMeta(role);
    setStaffForm((p) => ({
      ...p,
      role,
      department: meta.department || p.department
    }));
  };

  const handleAddStaff = async () => {
    const empId = staffForm.empId.trim();
    const name = staffForm.name.trim();
    const email = staffForm.email.trim();
    const phoneNumber = staffForm.phoneNumber.trim();
    const password = staffForm.password;
    const department = staffForm.department.trim() || getRoleMeta(staffForm.role).department;

    if (!empId || !name || !email || !phoneNumber || !password || !department) return;

    setAddFieldErrors({});
    try {
      await dispatch(
        createRestaurantStaffMember({
          empId,
          name,
          email,
          phone: phoneNumber,
          password,
          avatar: getAvatarLabel(name) || 'ST',
          role: normalizeRole(staffForm.role),
          status: 'available',
          phoneNumber,
          department,
          ...(normalizeRole(staffForm.role) === 'waiter' && staffForm.tableIds && { tableIds: staffForm.tableIds })
        })
      ).unwrap();

      setSelectedRole('All Departments');
      setOpenAddDialog(false);
      setStaffForm(getInitialFormState());
      setShowCreatePassword(false);
      dispatch(openSnackbar({ open: true, message: 'Staff member profile created successfully', severity: 'success' }));
    } catch (err) {
      const msg = err?.message || '';
      if (/employee id/i.test(msg)) setAddFieldErrors({ empId: msg });
      else if (/email/i.test(msg)) setAddFieldErrors({ email: msg });
      else if (/phone/i.test(msg)) setAddFieldErrors({ phoneNumber: msg });
      else setAddFieldErrors({ general: msg || 'Something went wrong. Please try again.' });
    }
  };

  const handleOpenStaffDetails = (staff) => {
    setSelectedStaff(staff);
    setStaffEditForm(getStaffEditState(staff));
  };

  const handleUpdateStaff = async () => {
    const empId = staffEditForm.empId.trim();
    const name = staffEditForm.name.trim();
    const email = staffEditForm.email.trim();
    const phoneNumber = staffEditForm.phoneNumber.trim();
    const department = staffEditForm.department.trim() || getRoleMeta(staffEditForm.role).department;

    if (!selectedStaff?.id || !empId || !name || !email || !phoneNumber || !department) return;

    const payload = {
      empId,
      name,
      email,
      phone: phoneNumber,
      role: normalizeRole(staffEditForm.role),
      phoneNumber,
      department,
      avatar: getAvatarLabel(name) || 'ST'
    };

    if (staffEditForm.password) {
      payload.password = staffEditForm.password;
    }
    // Sent only when the tables were changed here, so saving a profile never undoes an assignment.
    if (staffEditForm.tableIds) payload.tableIds = staffEditForm.tableIds;

    try {
      await dispatch(updateRestaurantStaffMember({ id: selectedStaff.id, payload })).unwrap();
      setSelectedStaff(null);
      setStaffEditForm(getInitialFormState());
      setShowEditPassword(false);
      dispatch(openSnackbar({ open: true, message: 'Staff profile updated successfully', severity: 'success' }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to update staff', severity: 'error' }));
    }
  };

  const handleDeleteStaff = async () => {
    if (!deleteTarget?.id) return;
    const name = deleteTarget.name || 'Staff member';
    setDeleteTarget(null);
    try {
      await dispatch(deleteRestaurantStaffMember(deleteTarget.id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${name}" removed from staff directory`, severity: 'info' }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to remove staff member', severity: 'error' }));
    }
  };

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2.5, md: 3 },
          borderRadius: '24px',
          background: GRADIENT,
          color: '#FFFFFF',
          boxShadow: '0 8px 24px -4px rgba(222,90,61,0.25)'
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
        >
          {/* Title & Badge */}
          <Stack direction="row" spacing={2} alignItems="center">
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: '14px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <GroupsRoundedIcon sx={{ fontSize: 26, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.25rem', md: '1.45rem' }, fontWeight: 900, letterSpacing: '-0.02em' }}>
                  All Department Staff
                </Typography>
                <Box
                  sx={{
                    px: 1.2,
                    py: 0.25,
                    borderRadius: '12px',
                    bgcolor: 'rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}
                >
                  TEAM DIRECTORY
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.82rem', color: 'rgba(255, 255, 255, 0.88)', mt: 0.4, fontWeight: 500 }}>
                Manage restaurant staff accounts, department roles, login credentials, and operational assignments
              </Typography>
            </Box>
          </Stack>

          {/* Top Actions */}
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
            onClick={handleOpenAddDialog}
            sx={{
              bgcolor: '#FFFFFF',
              color: BRAND,
              fontWeight: 800,
              fontSize: '0.84rem',
              borderRadius: '14px',
              px: 2.25,
              py: 1,
              textTransform: 'none',
              boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
              '&:hover': { bgcolor: '#F8FAFC', transform: 'translateY(-1px)' },
              transition: 'all 0.15s ease'
            }}
          >
            Add Staff Member
          </Button>
        </Stack>
      </Box>

      {/* ── Metric Stats Cards ────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        {/* Total Staff */}
        <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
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
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                TOTAL EMPLOYEES
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {waiters.length} Staff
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
              <GroupsRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* Managers */}
        <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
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
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                MANAGERS
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#DE5A3D', mt: 0.5, letterSpacing: '-0.02em' }}>
                {allCategoryCounts.manager || 0} Managers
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
              <ManageAccountsRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* Cashiers */}
        <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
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
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                CASHIERS
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0284C7', mt: 0.5, letterSpacing: '-0.02em' }}>
                {allCategoryCounts.cashier || 0} Cashiers
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#F0F9FF',
                color: '#0284C7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <PointOfSaleRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* Floor Waiters */}
        <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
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
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                WAITERS
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#16A34A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {allCategoryCounts.waiter || 0} Waiters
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
              <RoomServiceRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* Kitchen Chefs */}
        <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }}>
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
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                KITCHEN CHEFS
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#D97706', mt: 0.5, letterSpacing: '-0.02em' }}>
                {allCategoryCounts.chef || 0} Chefs
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#FFFBEB',
                color: '#D97706',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <RestaurantMenuRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>
      </Grid>

      {/* ── Search & Filter Pill Bar ───────────────────────────────────────── */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
            <TextField
              size="small"
              placeholder="Search staff by name, employee code, email, or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ color: '#94A3B8', fontSize: 20 }} />
                  </InputAdornment>
                ),
                sx: {
                  borderRadius: '12px',
                  bgcolor: '#FAFAF9',
                  fontSize: '0.86rem',
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
              sx={{ width: { xs: '100%', md: 400 } }}
            />

            <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>
              Showing {filteredWaiters.length} of {waiters.length} staff members
            </Typography>
          </Stack>

          {/* Department Filter Pills */}
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Box
              onClick={() => setSelectedRole('All Departments')}
              sx={{
                px: 2,
                py: 0.75,
                borderRadius: '12px',
                cursor: 'pointer',
                fontWeight: 800,
                fontSize: '0.82rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1,
                transition: 'all 0.15s ease',
                bgcolor: selectedRole === 'All Departments' ? '#FFF1EE' : '#FAFAF9',
                color: selectedRole === 'All Departments' ? BRAND : '#64748B',
                border: '1.5px solid',
                borderColor: selectedRole === 'All Departments' ? '#FDBA74' : '#E2E8F0',
                '&:hover': { bgcolor: '#FFF1EE', borderColor: '#FDBA74', color: BRAND }
              }}
            >
              <GroupsRoundedIcon sx={{ fontSize: 17 }} />
              All Departments ({waiters.length})
            </Box>

            {roles.map((role) => {
              const meta = getRoleMeta(role);
              const count = allCategoryCounts[role] || 0;
              const isSelected = selectedRole === role;
              const RoleIcon = meta.icon;

              return (
                <Box
                  key={role}
                  onClick={() => setSelectedRole(role)}
                  sx={{
                    px: 2,
                    py: 0.75,
                    borderRadius: '12px',
                    cursor: 'pointer',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 1,
                    transition: 'all 0.15s ease',
                    bgcolor: isSelected ? meta.bg : '#FAFAF9',
                    color: isSelected ? meta.accent : '#64748B',
                    border: '1.5px solid',
                    borderColor: isSelected ? alpha(meta.accent, 0.4) : '#E2E8F0',
                    '&:hover': { bgcolor: meta.bg, borderColor: alpha(meta.accent, 0.4), color: meta.accent }
                  }}
                >
                  <RoleIcon sx={{ fontSize: 17 }} />
                  {getRoleLabel(role)} ({count})
                </Box>
              );
            })}
          </Stack>
        </Stack>
      </Box>

      {/* ── Main Staff Content ────────────────────────────────────────────── */}
      <Box>
        {filteredWaiters.length === 0 && loading ? (
          // isLoading guard (2026-09-16 fix, agent.md) — same as TableGrid.jsx: without this, the
          // very first render after navigating in showed "No Staff Members Registered" instead of
          // a spinner, since `staffMembers` is genuinely [] while fetchRestaurantData is in flight.
          <Box
            sx={{
              py: 8,
              px: 3,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1.5,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF'
            }}
          >
            <CircularProgress size={36} sx={{ color: '#CBD5E1' }} />
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 900, color: '#0F172A' }}>
              Loading staff…
            </Typography>
          </Box>
        ) : filteredWaiters.length === 0 ? (
          <Box
            sx={{
              py: 8,
              px: 3,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1.5,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF'
            }}
          >
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: '20px',
                bgcolor: '#FFF1EE',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <GroupsRoundedIcon sx={{ fontSize: 32 }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 900, color: '#0F172A' }}>
              {searchTerm ? 'No matching staff found' : 'No Staff Members Registered'}
            </Typography>
            <Typography sx={{ fontSize: '0.84rem', color: '#64748B', textAlign: 'center', maxWidth: 440 }}>
              {searchTerm
                ? 'Try searching with different keywords or switch department categories.'
                : 'Add restaurant staff profiles with distinct roles (Manager, Waiter, Chef, Cashier) and assign credentials.'}
            </Typography>
            {!searchTerm && (
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
                onClick={handleOpenAddDialog}
                sx={{
                  mt: 1,
                  background: GRADIENT,
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  borderRadius: '12px',
                  px: 3,
                  py: 1,
                  textTransform: 'none',
                  boxShadow: '0 4px 14px rgba(222,90,61,0.25)',
                  '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' }
                }}
              >
                Add First Staff Member
              </Button>
            )}
          </Box>
        ) : (
          <Stack spacing={3}>
            {Object.keys(groupedWaiters).map((role) => {
              const meta = getRoleMeta(role);
              const staffList = groupedWaiters[role];
              const RoleIcon = meta.icon;

              return (
                <Box key={role}>
                  {/* Department Section Header */}
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ mb: 2, px: 0.5 }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Box
                        sx={{
                          width: 32,
                          height: 32,
                          borderRadius: '10px',
                          bgcolor: meta.bg,
                          color: meta.accent,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <RoleIcon sx={{ fontSize: 18 }} />
                      </Box>
                      <Box>
                        <Typography sx={{ fontSize: '1.05rem', fontWeight: 900, color: '#0F172A' }}>
                          {getRoleLabel(role)} Department
                        </Typography>
                        <Typography sx={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600 }}>
                          {meta.department} section
                        </Typography>
                      </Box>
                    </Stack>
                    <Box
                      sx={{
                        px: 1.5,
                        py: 0.35,
                        borderRadius: '10px',
                        bgcolor: meta.bg,
                        color: meta.accent,
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        border: '1px solid',
                        borderColor: alpha(meta.accent, 0.25)
                      }}
                    >
                      {staffList.length} Members
                    </Box>
                  </Stack>

                  {/* Staff Cards Grid */}
                  <Grid container spacing={2}>
                    {staffList.map((waiter) => (
                      <Grid key={waiter.id} size={{ xs: 12, sm: 6, lg: 4 }}>
                        <Box
                          onClick={() => handleOpenStaffDetails(waiter)}
                          sx={{
                            p: 2.25,
                            borderRadius: '20px',
                            border: '1.5px solid #F1ECE8',
                            bgcolor: '#FFFFFF',
                            height: '100%',
                            cursor: 'pointer',
                            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            boxShadow: '0 2px 8px rgba(15,23,42,0.02)',
                            '&:hover': {
                              transform: 'translateY(-3px)',
                              boxShadow: '0 12px 24px -4px rgba(15,23,42,0.08)',
                              borderColor: '#FDBA74'
                            }
                          }}
                        >
                          <Stack spacing={2} sx={{ height: '100%', justifyContent: 'space-between' }}>
                            {/* Card Top: Avatar, Name, Role & Delete */}
                            <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                                <Avatar
                                  sx={{
                                    width: 46,
                                    height: 46,
                                    bgcolor: meta.accent,
                                    color: '#FFFFFF',
                                    fontWeight: 900,
                                    fontSize: '0.95rem',
                                    borderRadius: '14px',
                                    boxShadow: `0 4px 10px ${alpha(meta.accent, 0.35)}`
                                  }}
                                >
                                  {waiter.avatar}
                                </Avatar>
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography
                                    sx={{
                                      fontWeight: 900,
                                      fontSize: '0.94rem',
                                      color: '#0F172A',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap'
                                    }}
                                  >
                                    {waiter.name}
                                  </Typography>
                                  <Box
                                    sx={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      px: 1,
                                      py: 0.15,
                                      borderRadius: '6px',
                                      bgcolor: meta.bg,
                                      color: meta.accent,
                                      fontSize: '0.68rem',
                                      fontWeight: 800,
                                      mt: 0.3
                                    }}
                                  >
                                    {getRoleLabel(waiter.role)}
                                  </Box>
                                </Box>
                              </Stack>

                              <Tooltip title="Remove Staff Member">
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteTarget(waiter);
                                  }}
                                  disabled={mutating}
                                  sx={{
                                    width: 32,
                                    height: 32,
                                    borderRadius: '10px',
                                    bgcolor: '#FAFAF9',
                                    color: '#94A3B8',
                                    border: '1px solid #E2E8F0',
                                    '&:hover': { bgcolor: '#FEF2F2', color: '#EF4444', borderColor: '#FECACA' }
                                  }}
                                >
                                  <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            </Stack>

                            {/* Card Details: Emp ID, Department, Email, Phone */}
                            <Box
                              sx={{
                                p: 1.5,
                                borderRadius: '14px',
                                bgcolor: '#FAF8F6',
                                border: '1px solid #F1ECE8'
                              }}
                            >
                              <Stack spacing={0.8}>
                                {waiter.empId ? (
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <BadgeRoundedIcon sx={{ fontSize: 15, color: BRAND }} />
                                    <Typography sx={{ fontSize: '0.78rem', color: '#334155', fontWeight: 700 }}>
                                      {waiter.empId}
                                    </Typography>
                                  </Stack>
                                ) : null}

                                <Stack direction="row" spacing={1} alignItems="center">
                                  <ApartmentRoundedIcon sx={{ fontSize: 15, color: '#64748B' }} />
                                  <Typography sx={{ fontSize: '0.78rem', color: '#475569', fontWeight: 600 }}>
                                    {waiter.department}
                                  </Typography>
                                </Stack>

                                {waiter.email ? (
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <EmailRoundedIcon sx={{ fontSize: 15, color: '#64748B' }} />
                                    <Typography
                                      sx={{
                                        fontSize: '0.76rem',
                                        color: '#64748B',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap'
                                      }}
                                    >
                                      {waiter.email}
                                    </Typography>
                                  </Stack>
                                ) : null}

                                {waiter.phoneNumber ? (
                                  <Stack direction="row" spacing={1} alignItems="center">
                                    <CallRoundedIcon sx={{ fontSize: 15, color: '#64748B' }} />
                                    <Typography sx={{ fontSize: '0.76rem', color: '#64748B', fontWeight: 600 }}>
                                      {waiter.phoneNumber}
                                    </Typography>
                                  </Stack>
                                ) : null}
                              </Stack>
                            </Box>
                          </Stack>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>
                </Box>
              );
            })}
          </Stack>
        )}
      </Box>

      {/* ── Add Staff Dialog Modal ────────────────────────────────────────── */}
      <Dialog
        open={openAddDialog}
        onClose={() => {
          setOpenAddDialog(false);
          setAddFieldErrors({});
        }}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '24px',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }
        }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <GroupsRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    Add Staff Member
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    Register a new team member and assign login credentials
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={() => {
                  setOpenAddDialog(false);
                  setAddFieldErrors({});
                }}
                sx={{
                  color: '#FFFFFF',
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

        <DialogContent sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: '#FAF8F6' }}>
          {addFieldErrors.general && (
            <Box sx={{ p: 1.5, mb: 2, borderRadius: '12px', bgcolor: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '0.84rem' }}>
              {addFieldErrors.general}
            </Box>
          )}

          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Employee ID *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. EMP002"
                  value={staffForm.empId}
                  onChange={(e) => {
                    setStaffForm((p) => ({ ...p, empId: e.target.value.toUpperCase() }));
                    setAddFieldErrors((p) => ({ ...p, empId: '' }));
                  }}
                  error={!!addFieldErrors.empId}
                  helperText={addFieldErrors.empId || 'Auto-generated or custom ID'}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Full Name *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Rahul Sharma"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Designation / Role *
                </Typography>
                <TextField
                  select
                  fullWidth
                  value={staffForm.role}
                  onChange={(e) => handleRoleChange(e.target.value)}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                >
                  {roleOptions.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value} sx={{ fontSize: '0.84rem', fontWeight: 600 }}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Department *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Operations / Floor"
                  value={staffForm.department}
                  onChange={(e) => setStaffForm((p) => ({ ...p, department: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Email Address *
                </Typography>
                <TextField
                  fullWidth
                  type="email"
                  placeholder="waiter@restaurant.com"
                  value={staffForm.email}
                  onChange={(e) => {
                    setStaffForm((p) => ({ ...p, email: e.target.value }));
                    setAddFieldErrors((p) => ({ ...p, email: '' }));
                  }}
                  error={!!addFieldErrors.email}
                  helperText={addFieldErrors.email || ''}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Phone Number *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="+91 98765 43210"
                  value={staffForm.phoneNumber}
                  onChange={(e) => {
                    setStaffForm((p) => ({ ...p, phoneNumber: e.target.value }));
                    setAddFieldErrors((p) => ({ ...p, phoneNumber: '' }));
                  }}
                  error={!!addFieldErrors.phoneNumber}
                  helperText={addFieldErrors.phoneNumber || ''}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Login Password *
                </Typography>
                <TextField
                  fullWidth
                  type={showCreatePassword ? 'text' : 'password'}
                  placeholder="Create secure login password"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))}
                  helperText="Staff uses this email and password for POS terminal login"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <KeyRoundedIcon sx={{ color: BRAND, fontSize: 18 }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton edge="end" onClick={() => setShowCreatePassword((p) => !p)}>
                          {showCreatePassword ? <VisibilityOffRoundedIcon fontSize="small" /> : <VisibilityRoundedIcon fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    )
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>
            {hasTables && normalizeRole(staffForm.role) === 'waiter' ? (
              <Grid size={12}>
                <AssignPicker
                  grouped
                  label="Tables (optional)"
                  placeholder={tableOptions.length ? 'Choose tables' : 'No tables created yet'}
                  helperText="This waiter gets the alerts of these tables."
                  options={tableOptions}
                  value={staffForm.tableIds || []}
                  onChange={(ids) => setStaffForm((p) => ({ ...p, tableIds: ids }))}
                />
              </Grid>
            ) : null}
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, py: 2.25, bgcolor: '#FFFFFF', borderTop: '1px solid #F1ECE8' }}>
          <Button
            onClick={() => {
              setOpenAddDialog(false);
              setAddFieldErrors({});
            }}
            sx={{
              borderRadius: '12px',
              px: 2.5,
              color: '#64748B',
              fontWeight: 700,
              textTransform: 'none',
              '&:hover': { bgcolor: '#F1F5F9' }
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleAddStaff}
            disabled={
              mutating ||
              !staffForm.empId.trim() ||
              !staffForm.name.trim() ||
              !staffForm.email.trim() ||
              !staffForm.phoneNumber.trim() ||
              !staffForm.password
            }
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: '12px',
              px: 3.5,
              py: 1,
              fontWeight: 800,
              textTransform: 'none',
              background: GRADIENT,
              boxShadow: '0 4px 14px rgba(222,90,61,0.25)',
              '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' },
              '&.Mui-disabled': { background: '#E2E8F0', color: '#94A3B8' }
            }}
          >
            Save Staff Member
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Edit Staff Dialog Modal ───────────────────────────────────────── */}
      <Dialog
        open={Boolean(selectedStaff)}
        onClose={() => setSelectedStaff(null)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '24px',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }
        }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Avatar
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.2)',
                    fontWeight: 900,
                    color: '#FFFFFF'
                  }}
                >
                  {selectedStaff?.avatar || 'ST'}
                </Avatar>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    Staff Profile: {selectedStaff?.name}
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    Update details, department assignment or reset password
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={() => {
                  setSelectedStaff(null);
                  setShowEditPassword(false);
                }}
                sx={{
                  color: '#FFFFFF',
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

        <DialogContent sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: '#FAF8F6' }}>
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Employee ID *
                </Typography>
                <TextField
                  fullWidth
                  value={staffEditForm.empId}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, empId: e.target.value.toUpperCase() }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Staff Name *
                </Typography>
                <TextField
                  fullWidth
                  value={staffEditForm.name}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, name: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Role *
                </Typography>
                <TextField
                  select
                  fullWidth
                  value={staffEditForm.role}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, role: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                >
                  {roleOptions.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value} sx={{ fontSize: '0.84rem', fontWeight: 600 }}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Department *
                </Typography>
                <TextField
                  fullWidth
                  value={staffEditForm.department}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, department: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Email Address *
                </Typography>
                <TextField
                  fullWidth
                  type="email"
                  value={staffEditForm.email}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, email: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Phone Number *
                </Typography>
                <TextField
                  fullWidth
                  value={staffEditForm.phoneNumber}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, phoneNumber: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  New Password <Typography component="span" sx={{ color: '#94A3B8', fontSize: '0.72rem', textTransform: 'none', fontWeight: 500 }}>(Leave blank to keep unchanged)</Typography>
                </Typography>
                <TextField
                  fullWidth
                  type={showEditPassword ? 'text' : 'password'}
                  placeholder="Enter new password if resetting"
                  value={staffEditForm.password}
                  onChange={(e) => setStaffEditForm((p) => ({ ...p, password: e.target.value }))}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <KeyRoundedIcon sx={{ color: BRAND, fontSize: 18 }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton edge="end" onClick={() => setShowEditPassword((p) => !p)}>
                          {showEditPassword ? <VisibilityOffRoundedIcon fontSize="small" /> : <VisibilityRoundedIcon fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    )
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>
            {hasTables && normalizeRole(staffEditForm.role) === 'waiter' ? (
              <Grid size={12}>
                <AssignPicker
                  grouped
                  label="Tables (optional)"
                  placeholder={tableOptions.length ? 'Choose tables' : 'No tables created yet'}
                  helperText="This waiter gets the alerts of these tables."
                  options={tableOptions}
                  value={staffEditForm.tableIds || tablesOf(selectedStaff?.id)}
                  onChange={(ids) => setStaffEditForm((p) => ({ ...p, tableIds: ids }))}
                />
              </Grid>
            ) : null}
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, py: 2.25, bgcolor: '#FFFFFF', borderTop: '1px solid #F1ECE8', justifyContent: 'space-between' }}>
          <Button
            color="error"
            startIcon={<DeleteOutlineRoundedIcon />}
            onClick={() => {
              setDeleteTarget(selectedStaff);
              setSelectedStaff(null);
            }}
            disabled={mutating}
            sx={{
              borderRadius: '12px',
              fontWeight: 700,
              textTransform: 'none',
              '&:hover': { bgcolor: '#FEF2F2' }
            }}
          >
            Delete Staff
          </Button>

          <Stack direction="row" spacing={1.5}>
            <Button
              onClick={() => {
                setSelectedStaff(null);
                setShowEditPassword(false);
              }}
              sx={{
                borderRadius: '12px',
                px: 2.5,
                color: '#64748B',
                fontWeight: 700,
                textTransform: 'none',
                '&:hover': { bgcolor: '#F1F5F9' }
              }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              startIcon={<EditRoundedIcon />}
              onClick={handleUpdateStaff}
              disabled={
                mutating ||
                !staffEditForm.empId.trim() ||
                !staffEditForm.name.trim() ||
                !staffEditForm.email.trim() ||
                !staffEditForm.phoneNumber.trim()
              }
              sx={{
                borderRadius: '12px',
                px: 3.5,
                py: 1,
                fontWeight: 800,
                textTransform: 'none',
                background: GRADIENT,
                boxShadow: '0 4px 14px rgba(222,90,61,0.25)',
                '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' },
                '&.Mui-disabled': { background: '#E2E8F0', color: '#94A3B8' }
              }}
            >
              Update Profile
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirmation Dialog ────────────────────────────────────── */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: '24px', p: 1 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Typography sx={{ fontSize: '1.2rem', fontWeight: 900, color: '#0F172A' }}>
            Remove Staff Member?
          </Typography>
          <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>
            Are you sure you want to remove <strong>"{deleteTarget?.name}"</strong> ({getRoleLabel(deleteTarget?.role)})? They will no longer be able to log into the terminal.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button
            onClick={() => setDeleteTarget(null)}
            sx={{ borderRadius: '12px', fontWeight: 700, color: '#64748B', textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDeleteStaff}
            disabled={mutating}
            sx={{
              borderRadius: '12px',
              fontWeight: 800,
              textTransform: 'none',
              px: 3,
              boxShadow: '0 4px 12px rgba(239,68,68,0.25)'
            }}
          >
            Remove Staff
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
