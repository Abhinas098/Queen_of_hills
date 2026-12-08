import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';

import LogoSection from '../LogoSection';
import ProfileSection from './ProfileSection';
import FullScreenSection from './FullScreenSection';
import CompanySelector from './CompanySelector';
import SearchSection from './SearchSection';
import BusinessDateSection from './BusinessDateSection';
import NotificationSection from './NotificationSection';
import useAuth from '../../../hooks/useAuth';
import { LanguageSwitcher } from '../../../i18n';

import { handlerDrawerOpen, useGetMenuMaster } from '../../../api/menu';
import { MenuOrientation, ThemeMode } from 'config';
import useConfig from '../../../hooks/useConfig';

import { IconMenu2 } from '@tabler/icons-react';

// ==============================|| MAIN NAVBAR / HEADER ||============================== //

export default function Header() {
  const theme = useTheme();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));

  const { mode, menuOrientation } = useConfig();
  const { menuMaster } = useGetMenuMaster();
  const { user, modules } = useAuth();
  const drawerOpen = menuMaster.isDashboardDrawerOpened;
  const isHorizontal = menuOrientation === MenuOrientation.HORIZONTAL && !downMD;
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

  return (
    <>
      {/* logo & toggler */}
      <Box sx={{ width: downMD ? 'auto' : 228, display: 'flex' }}>
        <Box component="span" sx={{ display: { xs: 'none', md: 'block' }, flexGrow: 1 }}>
          <LogoSection />
        </Box>
        {!isHorizontal && (
          <Avatar
            variant="rounded"
            sx={{
              ...theme.typography.commonAvatar,
              ...theme.typography.mediumAvatar,
              overflow: 'hidden',
              transition: 'all .2s ease-in-out',
              bgcolor: mode === ThemeMode.DARK ? 'dark.main' : 'secondary.light',
              color: mode === ThemeMode.DARK ? 'secondary.main' : 'secondary.dark',
              '&:hover': {
                bgcolor: mode === ThemeMode.DARK ? 'secondary.main' : 'secondary.dark',
                color: mode === ThemeMode.DARK ? 'secondary.light' : 'secondary.light'
              }
            }}
            onClick={() => handlerDrawerOpen(!drawerOpen)}
            color="inherit"
          >
            <IconMenu2 stroke={1.5} size="20px" />
          </Avatar>
        )}
      </Box>

      {/* company selector for super admin, global report/feature search for everyone else — centered in navbar */}
      <Box sx={{ flexGrow: 1, display: 'flex', justifyContent: 'center' }}>{isSuperAdmin ? <CompanySelector /> : <SearchSection />}</Box>

      {/* shared business/operating date — tenant-scoped, not shown in the cross-tenant Super Admin panel */}
      {!isSuperAdmin && <BusinessDateSection />}

      {/* tenant notification inbox — no tenant context in the cross-tenant Super Admin panel */}
      {!isSuperAdmin && modules?.includes('restaurant') && <NotificationSection />}

      {/* full screen toggler */}
      <Box sx={{ display: { xs: 'none', lg: 'block' } }}>
        <FullScreenSection />
      </Box>

      {/* language */}
      <LanguageSwitcher />

      {/* profile */}
      <ProfileSection />
    </>
  );
}
