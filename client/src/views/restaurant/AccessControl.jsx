import { useEffect, useMemo, useState } from 'react';

import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import PointOfSaleRoundedIcon from '@mui/icons-material/PointOfSaleRounded';
import OutdoorGrillRoundedIcon from '@mui/icons-material/OutdoorGrillRounded';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import CancelPresentationRoundedIcon from '@mui/icons-material/CancelPresentationRounded';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import VerifiedRoundedIcon from '@mui/icons-material/VerifiedRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SoupKitchenRoundedIcon from '@mui/icons-material/SoupKitchenRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import FiberManualRecordRoundedIcon from '@mui/icons-material/FiberManualRecordRounded';
import WidgetsRoundedIcon from '@mui/icons-material/WidgetsRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from '../../store';
import { fetchAccessControlData, updateAccessControlData } from '../../store/slices/accessControl';
import useAuth from '../../hooks/useAuth';

const roleTone = {
  'super admin': '#059669',
  manager: '#2563EB',
  cashier: '#64748B',
  waiter: '#7C3AED',
  chef: '#EA580C'
};

const roleIcons = {
  'super admin': WorkspacePremiumRoundedIcon,
  manager: PersonRoundedIcon,
  cashier: PointOfSaleRoundedIcon,
  waiter: RestaurantRoundedIcon,
  chef: SoupKitchenRoundedIcon
};

function getRoleIcon(role) {
  return roleIcons[role] || PersonRoundedIcon;
}

// Icon + accent color per module — purely cosmetic (agent.md rule 3: reuses the same
// @mui/icons-material set already used throughout this file, no new icon library).
const moduleVisuals = {
  dashboard: { icon: DashboardRoundedIcon, tone: '#2563EB' },
  banquet: { icon: CelebrationRoundedIcon, tone: '#7C3AED' },
  hotel: { icon: HotelRoundedIcon, tone: '#0EA5E9' },
  pos: { icon: PointOfSaleRoundedIcon, tone: '#EA580C' },
  kitchen: { icon: OutdoorGrillRoundedIcon, tone: '#DC2626' },
  table: { icon: TableRestaurantRoundedIcon, tone: '#059669' },
  order: { icon: ReceiptLongRoundedIcon, tone: '#0891B2' },
  'menu-management': { icon: RestaurantMenuRoundedIcon, tone: '#CA8A04' },
  inventory: { icon: Inventory2RoundedIcon, tone: '#65A30D' },
  'bar-inventory': { icon: LocalBarRoundedIcon, tone: '#0F766E' },
  'kitchen-inventory': { icon: LocalBarRoundedIcon, tone: '#B45309' },
  'puff-inventory': { icon: LocalBarRoundedIcon, tone: '#BE185D' },
  staff: { icon: GroupsRoundedIcon, tone: '#4F46E5' },
  'access-control': { icon: ShieldRoundedIcon, tone: '#0F172A' },
  'restaurant-report': { icon: AssessmentRoundedIcon, tone: '#0D9488' },
  'deleted-bills-report': { icon: DeleteSweepRoundedIcon, tone: '#B91C1C' },
  'hotel-receipt-collection': { icon: ReceiptLongRoundedIcon, tone: '#0E7490' },
  'restaurant-edit-kot': { icon: EditNoteRoundedIcon, tone: '#9333EA' },
  'bill-cancel-access': { icon: CancelPresentationRoundedIcon, tone: '#B91C1C' },
  'e-invoice': { icon: VerifiedRoundedIcon, tone: '#0F766E' },
  'dashboard-branding': { icon: PhotoCameraRoundedIcon, tone: '#7C3AED' },
  'happy-hour': { icon: LocalBarRoundedIcon, tone: '#6D28D9' },
  'happy-hour-switch': { icon: LocalBarRoundedIcon, tone: '#4C1D95' },
  'special-customers': { icon: LocalBarRoundedIcon, tone: '#BE185D' }
};

function getModuleVisual(key) {
  return moduleVisuals[key] || { icon: ShieldRoundedIcon, tone: '#475569' };
}

export default function AccessControl() {
  const dispatch = useDispatch();
  const theme = useTheme();
  const { refreshUser, printConfig, modules } = useAuth();
  const { roles, permissions: storedPermissions, loading, mutating } = useSelector((state) => state.accessControl);
  const [permissions, setPermissions] = useState([]);

  useEffect(() => {
    dispatch(fetchAccessControlData());
  }, [dispatch]);

  useEffect(() => {
    setPermissions(storedPermissions || []);
  }, [storedPermissions]);

  // A property without Happy Hour has no Happy Hour permissions to show; same for Online Orders.
  const shownPermissions = permissions.filter(
    (permission) =>
      (printConfig?.happyHourEnabled || !permission.key.startsWith('happy-hour')) &&
      (printConfig?.onlineOrdersEnabled || !permission.key.startsWith('online-orders')) &&
      (printConfig?.qrOrderingEnabled || !permission.key.startsWith('qr-')) &&
      (printConfig?.birthdayOfferEnabled || permission.key !== 'special-customers') &&
      (modules?.includes('bar-inventory') || permission.key !== 'bar-inventory') &&
      (modules?.includes('kitchen-inventory') || permission.key !== 'kitchen-inventory') &&
      (modules?.includes('puff-inventory') || permission.key !== 'puff-inventory')
  );

  const dirtyPayload = useMemo(
    () => permissions.map((permission) => ({ key: permission.key, allowedRoles: permission.allowedRoles || [] })),
    [permissions]
  );

  const handleToggleRole = (permissionKey, role) => {
    setPermissions((current) =>
      current.map((permission) => {
        if (permission.key !== permissionKey) return permission;
        if (role === 'super admin') return permission;

        const nextRoles = new Set(permission.allowedRoles || []);
        if (nextRoles.has(role)) {
          nextRoles.delete(role);
        } else {
          nextRoles.add(role);
        }

        return { ...permission, allowedRoles: [...nextRoles] };
      })
    );
  };

  const applyPreset = (role, checked) => {
    setPermissions((current) =>
      current.map((permission) => {
        if (role === 'super admin') {
          return permission;
        }

        const nextRoles = new Set(permission.allowedRoles || []);
        if (checked) {
          nextRoles.add(role);
        } else {
          nextRoles.delete(role);
        }

        return { ...permission, allowedRoles: [...nextRoles] };
      })
    );
  };

  const handleSave = async () => {
    try {
      await dispatch(updateAccessControlData(dirtyPayload)).unwrap();
      await refreshUser?.();
    } catch (error) {
      return error;
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Box
        sx={{
          position: 'relative',
          borderRadius: '20px',
          overflow: 'hidden',
          background: 'linear-gradient(115deg, #0F172A 0%, #312E81 55%, #4F46E5 100%)',
          color: '#fff',
          boxShadow: '0 12px 28px -10px rgba(15, 23, 42, 0.4)',
          p: { xs: 2, sm: 2.25 },
          mb: 3
        }}
      >
        {/* Decorative background blobs — purely cosmetic, matches the reference mockup's soft glow */}
        <Box
          sx={{
            position: 'absolute',
            top: -60,
            right: -40,
            width: 220,
            height: 220,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(99,102,241,0.45) 0%, rgba(99,102,241,0) 70%)',
            pointerEvents: 'none'
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            bottom: -70,
            right: 100,
            width: 180,
            height: 180,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(14,165,233,0.3) 0%, rgba(14,165,233,0) 70%)',
            pointerEvents: 'none'
          }}
        />

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ sm: 'center' }}
          sx={{ position: 'relative' }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                bgcolor: 'rgba(255,255,255,0.14)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0
              }}
            >
              <ShieldRoundedIcon sx={{ fontSize: 20 }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, letterSpacing: '0.14em', opacity: 0.65, lineHeight: 1.3 }}>
                ROLE &amp; ACCESS
              </Typography>
              <Typography sx={{ fontSize: { xs: '1.15rem', sm: '1.3rem' }, fontWeight: 800, lineHeight: 1.2, mb: 0.6 }}>
                Module Permissions
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                <Chip
                  size="small"
                  icon={<GroupsRoundedIcon sx={{ fontSize: 14, color: '#fff !important' }} />}
                  label={`${roles.length} Roles`}
                  sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', fontWeight: 700, borderRadius: '999px', height: 24 }}
                />
                <Chip
                  size="small"
                  icon={<WidgetsRoundedIcon sx={{ fontSize: 14, color: '#fff !important' }} />}
                  label={`${shownPermissions.length} Modules`}
                  sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', fontWeight: 700, borderRadius: '999px', height: 24 }}
                />
              </Stack>
            </Box>
          </Stack>

          <Button
            variant="contained"
            endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={handleSave}
            disabled={mutating}
            size="small"
            sx={{
              borderRadius: '999px',
              px: 2.25,
              fontWeight: 700,
              flexShrink: 0,
              alignSelf: { xs: 'stretch', sm: 'center' },
              background: 'linear-gradient(90deg, #3B82F6 0%, #6366F1 100%)',
              boxShadow: '0 8px 20px -6px rgba(59,130,246,0.6)',
              transition: 'all 0.18s ease-in-out',
              '&:hover': { transform: 'translateY(-1px)' }
            }}
          >
            {mutating ? 'Saving...' : 'Save Access Rules'}
          </Button>
        </Stack>
      </Box>

      <Box
        sx={{
          borderRadius: '24px',
          bgcolor: '#fff',
          boxShadow: '0 8px 24px -10px rgba(15, 23, 42, 0.15)',
          border: '1px solid #EEF2F6',
          p: { xs: 2, sm: 2.5 },
          mb: 3
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
        >
          <Box>
            <Typography variant="h4" sx={{ mb: 0.5 }}>
              Fast role presets
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Turn a role on or off across all modules, then fine-tune below.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            {roles.map((role) => {
              const enabledEverywhere = permissions.every((permission) => (permission.allowedRoles || []).includes(role));
              const RoleIcon = getRoleIcon(role);
              const tone = roleTone[role] || '#475569';
              return (
                <Chip
                  key={role}
                  icon={
                    enabledEverywhere ? (
                      <RoleIcon sx={{ fontSize: 16, color: '#fff !important' }} />
                    ) : (
                      <AutoAwesomeRoundedIcon sx={{ fontSize: 16, color: `${tone} !important` }} />
                    )
                  }
                  label={enabledEverywhere ? `Disable ${role}` : `Enable ${role}`}
                  onClick={() => applyPreset(role, !enabledEverywhere)}
                  sx={{
                    borderRadius: '999px',
                    fontWeight: 700,
                    textTransform: 'capitalize',
                    bgcolor: enabledEverywhere ? tone : alpha(tone, 0.1),
                    color: enabledEverywhere ? '#fff' : tone,
                    border: '1px solid',
                    borderColor: enabledEverywhere ? tone : alpha(tone, 0.28),
                    '&:hover': { bgcolor: enabledEverywhere ? tone : alpha(tone, 0.18) }
                  }}
                />
              );
            })}
          </Stack>
        </Stack>
      </Box>

      <Grid container spacing={3}>
        {shownPermissions.map((permission) => {
          const { icon: ModuleIcon, tone } = getModuleVisual(permission.key);
          return (
            <Grid key={permission.key} size={{ xs: 12, lg: 6 }}>
              <Stack spacing={1.5} sx={{ height: '100%' }}>
                {/* Colored gradient header banner — same visual language as the page hero, tinted per module */}
                <Box
                  sx={{
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: '20px',
                    p: { xs: 2, sm: 2.25 },
                    color: '#fff',
                    background: `linear-gradient(135deg, #0F172A 0%, ${tone} 130%)`,
                    boxShadow: `0 10px 24px -10px ${alpha(tone, 0.55)}`
                  }}
                >
                  <Box
                    sx={{
                      position: 'absolute',
                      bottom: -50,
                      right: -30,
                      width: 160,
                      height: 160,
                      borderRadius: '50%',
                      background: `radial-gradient(circle, ${alpha('#fff', 0.14)} 0%, ${alpha('#fff', 0)} 70%)`,
                      pointerEvents: 'none'
                    }}
                  />
                  <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ position: 'relative' }}>
                    <Stack direction="row" spacing={1.5} sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          width: 44,
                          height: 44,
                          borderRadius: '14px',
                          bgcolor: '#fff',
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        <ModuleIcon sx={{ fontSize: 22, color: tone }} />
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, mb: 0.4 }}>{permission.title}</Typography>
                        <Typography sx={{ fontSize: '0.82rem', opacity: 0.82, mb: 1.25 }}>{permission.description}</Typography>
                        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                          <Chip
                            size="small"
                            icon={<LinkRoundedIcon sx={{ fontSize: 14, color: '#fff !important' }} />}
                            label={permission.route}
                            sx={{ borderRadius: '999px', bgcolor: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 700 }}
                          />
                          <Chip
                            size="small"
                            icon={<WorkspacePremiumRoundedIcon sx={{ fontSize: 14, color: '#fff !important' }} />}
                            label={`Default: ${permission.defaultRoles.join(', ')}`}
                            sx={{
                              maxWidth: '100%',
                              borderRadius: '999px',
                              bgcolor: 'rgba(255,255,255,0.16)',
                              color: '#fff',
                              fontWeight: 700
                            }}
                          />
                        </Stack>
                      </Box>
                    </Stack>
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        bgcolor: 'rgba(255,255,255,0.18)',
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0
                      }}
                    >
                      <Typography sx={{ fontSize: '0.85rem', fontWeight: 800 }}>{permission.allowedRoles?.length || 0}</Typography>
                    </Box>
                  </Stack>
                </Box>

                <Box
                  sx={{
                    flex: 1,
                    borderRadius: '20px',
                    bgcolor: '#fff',
                    boxShadow: '0 8px 24px -10px rgba(15, 23, 42, 0.15)',
                    border: '1px solid #EEF2F6',
                    p: { xs: 1.5, sm: 1.75 },
                    transition: 'all 0.18s ease-in-out',
                    '&:hover': { boxShadow: '0 12px 28px -8px rgba(15, 23, 42, 0.22)' }
                  }}
                >
                  <Stack spacing={1.25}>
                    {roles.map((role) => {
                      const checked = (permission.allowedRoles || []).includes(role);
                      const roleTint = roleTone[role] || theme.palette.grey[800];
                      const locked = role === 'super admin';
                      const RoleIcon = getRoleIcon(role);

                      return (
                        <Box
                          key={`${permission.key}-${role}`}
                          sx={{
                            p: 1.25,
                            borderRadius: '16px',
                            border: '1px solid',
                            borderColor: alpha(roleTint, checked ? 0.3 : 0.1),
                            bgcolor: checked ? alpha(roleTint, 0.07) : '#FAFBFC'
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1.5}>
                            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                              <Box
                                sx={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: '10px',
                                  bgcolor: alpha(roleTint, 0.16),
                                  display: 'grid',
                                  placeItems: 'center',
                                  flexShrink: 0
                                }}
                              >
                                <RoleIcon sx={{ fontSize: 17, color: roleTint }} />
                              </Box>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="subtitle1" sx={{ textTransform: 'capitalize', lineHeight: 1.2 }}>
                                  {role}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {locked ? 'Always has full access.' : checked ? 'Can open this module.' : 'Cannot open this module.'}
                                </Typography>
                              </Box>
                            </Stack>
                            <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                              <Stack direction="row" spacing={0.5} alignItems="center" sx={{ display: { xs: 'none', sm: 'flex' } }}>
                                <FiberManualRecordRoundedIcon sx={{ fontSize: 8, color: checked ? '#059669' : '#94A3B8' }} />
                                <Typography variant="caption" sx={{ fontWeight: 700, color: checked ? '#059669' : '#94A3B8' }}>
                                  {checked ? 'Enabled' : 'Disabled'}
                                </Typography>
                              </Stack>
                              <Switch checked={checked} disabled={locked} onChange={() => handleToggleRole(permission.key, role)} />
                            </Stack>
                          </Stack>
                        </Box>
                      );
                    })}
                  </Stack>
                </Box>
              </Stack>
            </Grid>
          );
        })}
      </Grid>
    </Box>
  );
}
