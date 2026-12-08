import { useEffect, useMemo } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';

// material-ui
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import AppBar from '@mui/material/AppBar';
import Container from '@mui/material/Container';
import Toolbar from '@mui/material/Toolbar';
import Box from '@mui/material/Box';

// project imports
import Footer from './Footer';
import StaleDataAlert from './StaleDataAlert';
import OnlineOrderAlert from './OnlineOrderAlert';
import QrOrderAlert from './QrOrderAlert';
import FoodReadyAlert from './FoodReadyAlert';
import PrintAgentStatus from '../../views/restaurant/printing/PrintAgentStatus';
import Header from './Header';
import Sidebar from './Sidebar';
import HorizontalBar from './HorizontalBar';
import MainContentStyled from './MainContentStyled';
import Loader from '../../ui-component/Loader';
import Breadcrumbs from '../../ui-component/extended/Breadcrumbs';

import { MenuOrientation } from 'config';
import useConfig from '../../hooks/useConfig';
import useAuth from '../../hooks/useAuth';
import { handlerDrawerOpen, useGetMenuMaster } from '../../api/menu';
import { fetchBusinessDate } from '../../store/slices/businessDate';
import { claimRestaurantData, prefetchRestaurantData } from '../../store/slices/restaurant';
import { hasPermission } from '../../utils/accessControl';

// ==============================|| MAIN LAYOUT ||============================== //

export default function MainLayout() {
  const theme = useTheme();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));

  const { borderRadius, container, miniDrawer, menuOrientation } = useConfig();
  const { menuMaster, menuMasterLoading } = useGetMenuMaster();
  const drawerOpen = menuMaster?.isDashboardDrawerOpened;
  const { pathname } = useLocation();

  const dispatch = useDispatch();
  const { user, modules } = useAuth();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const businessDate = useSelector((state) => state.businessDate.date);

  useEffect(() => {
    handlerDrawerOpen(!miniDrawer);
  }, [miniDrawer]);

  useEffect(() => {
    downMD && handlerDrawerOpen(false);
  }, [downMD]);

  // Business Date bootstrap (2026-08-11) — fetched once here, not per-page, since MainLayout wraps
  // every authenticated route's <Outlet/>; the navbar chip and any report pages just read it back
  // from the store (state.businessDate.date).
  //
  // isSuperAdmin guard (2026-08-12, production incident) — MainLayout is also the shell for the
  // Super Admin panel's post-login routes (/admin/companies, /admin/groups — see MainRoutes.jsx),
  // which have no tenant context at all. This fetch was unconditional, so it 401'd every time a
  // Super Admin landed here — Header/index.jsx already knew to hide the BusinessDateSection chip
  // for super admins, but nothing guarded this dispatch itself. That 401 tripped the global axios
  // response interceptor's `window.location.pathname = '/login'` redirect (utils/axios.js), a full
  // page reload — which re-ran JWTContext's init(), re-authenticated as super admin, GuestGuard
  // bounced straight back to /admin/companies, MainLayout remounted, and the same 401 fired again:
  // an infinite reload loop hammering the server (not a polling/interval bug — every request in
  // the log was a genuine one-shot fetch from a freshly remounted app).
  useEffect(() => {
    if (isSuperAdmin) return;
    dispatch(fetchBusinessDate());
  }, [dispatch, isSuperAdmin]);

  // Midnight auto-sync (2026-08-22) — used to be a manual "you forgot to advance the date" nag;
  // superseded now that Business Date auto-rolls to the real IST date server-side once per real
  // day (server/utils/businessDate.js) with no action needed. A tab left open across midnight
  // still holds yesterday's cached value in the Redux store until something re-fetches it, so this
  // just periodically re-fetches — each fetch re-runs the server's auto-rollover check, so the
  // store self-corrects within one interval tick of midnight with no user action and no warning
  // needed. Lives here (not Header) so it runs regardless of which page is open.
  useEffect(() => {
    if (!businessDate || isSuperAdmin) return undefined;

    const interval = setInterval(() => dispatch(fetchBusinessDate()), 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [businessDate, isSuperAdmin, dispatch]);

  // Fetch the Table screen's data and code in the background, so it is ready when opened.
  // Never for a Super Admin, for the same reason as the business date above.
  const dataOwnerKey = user ? `${localStorage.getItem('selectedTenantId') || user.tenantId || ''}:${user._id || user.id || ''}` : '';
  const canPrefetchFloor =
    Boolean(user) && !isSuperAdmin && (!modules || modules.includes('restaurant')) && hasPermission(user, 'table');

  useEffect(() => {
    if (!dataOwnerKey) return;
    dispatch(claimRestaurantData(dataOwnerKey));
    // Wait, so a page that loads this data itself has started and the prefetch skips.
    const timer = window.setTimeout(() => {
      dispatch(prefetchRestaurantData({ ownerKey: dataOwnerKey, enabled: canPrefetchFloor }));
      // A failed download is harmless: opening the page loads it again.
      if (canPrefetchFloor) import('../../views/restaurant/Table').catch(() => {});
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [dispatch, dataOwnerKey, canPrefetchFloor]);

  const isHorizontal = menuOrientation === MenuOrientation.HORIZONTAL && !downMD;

  // horizontal menu-list bar : drawer
  const menu = useMemo(() => (isHorizontal ? <HorizontalBar /> : <Sidebar />), [isHorizontal]);

  if (menuMasterLoading) return <Loader />;

  return (
    <Box sx={{ display: 'flex' }}>
      {/* New online orders: rings and asks Accept / Reject above every page */}
      <OnlineOrderAlert />

      {/* Orders customers placed from a table QR code or NFC tag */}
      <QrOrderAlert />
      <FoodReadyAlert />

      {/* Print Agent: this device's printers, and how each print went */}
      <PrintAgentStatus />

      {/* header */}
      <AppBar enableColorOnDark position="fixed" color="inherit" elevation={0} sx={{ bgcolor: 'background.default' }}>
        <Toolbar sx={{ p: isHorizontal ? 1.25 : 2 }}>
          <Header />
        </Toolbar>
      </AppBar>

      {/* menu / drawer */}
      {menu}

      {/* main content */}
      <MainContentStyled {...{ borderRadius, menuOrientation, open: drawerOpen }}>
        <Container
          maxWidth={container ? 'lg' : false}
          sx={{ ...(!container && { px: { xs: 0 } }), minHeight: 'calc(100vh - 128px)', display: 'flex', flexDirection: 'column' }}
        >
          {/* breadcrumb */}
          <Breadcrumbs />
          <StaleDataAlert />
          <Outlet key={pathname} />
          <Footer />
        </Container>
      </MainContentStyled>
    </Box>
  );
}
