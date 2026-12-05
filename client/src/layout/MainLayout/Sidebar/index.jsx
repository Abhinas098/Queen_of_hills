import { memo, useMemo } from 'react';

import useMediaQuery from '@mui/material/useMediaQuery';
import Drawer from '@mui/material/Drawer';
import Box from '@mui/material/Box';

// third party
import PerfectScrollbar from 'react-perfect-scrollbar';

// project imports
import MenuList from '../MenuList';
import LogoSection from '../LogoSection';
import MiniDrawerStyled from './MiniDrawerStyled';
import SupportCard from './SupportCard';

import Typography from '@mui/material/Typography';

import useConfig from '../../../hooks/useConfig';
import { drawerWidth } from '../../../store/constant';

import { handlerDrawerOpen, useGetMenuMaster } from '../../../api/menu';

// ==============================|| SIDEBAR DRAWER ||============================== //

function Sidebar() {
  const downMD = useMediaQuery((theme) => theme.breakpoints.down('md'));

  const { menuMaster } = useGetMenuMaster();
  const drawerOpen = menuMaster.isDashboardDrawerOpened;

  const { miniDrawer } = useConfig();

  const logo = useMemo(
    () => (
      <Box sx={{ display: 'flex', p: 2 }}>
        <LogoSection />
      </Box>
    ),
    []
  );

  // Purely decorative brand footer shown at the bottom of the sidebar when it's expanded —
  // hidden on the collapsed mini-rail, since there's no room for text there.
  const footer = drawerOpen && (
    <Box sx={{ position: 'relative', overflow: 'hidden', px: 2, pt: 3, pb: 2, mt: 1 }}>
      <Box
        sx={{
          position: 'absolute',
          bottom: -30,
          right: -20,
          width: 160,
          height: 60,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(96,165,250,0.18) 0%, rgba(96,165,250,0) 70%)',
          pointerEvents: 'none'
        }}
      />
      <SupportCard />
      <Typography sx={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.72rem', fontWeight: 600, position: 'relative', mt: 1.5 }}>
        Better Hospitality.
        <br />
        Bigger Smiles.
      </Typography>
    </Box>
  );

  const drawer = useMemo(() => {
    let drawerSX = { paddingLeft: '0px', paddingRight: '0px', marginTop: '20px' };
    if (drawerOpen) drawerSX = { paddingLeft: '16px', paddingRight: '16px', marginTop: '0px' };

    return (
      <>
        {downMD ? (
          <Box sx={drawerSX}>
            <MenuList />
            {footer}
          </Box>
        ) : (
          <PerfectScrollbar className="sidebar-scroll" style={{ height: 'calc(100vh - 88px)', ...drawerSX }}>
            <MenuList />
            {footer}
          </PerfectScrollbar>
        )}
      </>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [downMD, drawerOpen]);

  return (
    <Box component="nav" sx={{ flexShrink: { md: 0 }, width: { xs: 'auto', md: drawerWidth } }} aria-label="mailbox folders">
      {downMD || (miniDrawer && drawerOpen) ? (
        <Drawer
          variant={downMD ? 'temporary' : 'persistent'}
          anchor="left"
          open={drawerOpen}
          onClose={() => handlerDrawerOpen(!drawerOpen)}
          sx={{
            '& .MuiDrawer-paper': {
              mt: downMD ? 0 : 11,
              zIndex: 1099,
              width: drawerWidth,
              // 2026-09-14 (agent.md) — literal override, not theme.palette.secondary, so this
              // doesn't ripple into every other secondary-colored button/chip across the app.
              bgcolor: '#17243A',
              color: '#fff',
              borderRight: 'none'
            }
          }}
          ModalProps={{ keepMounted: true }}
          color="inherit"
        >
          {downMD && logo}
          {drawer}
        </Drawer>
      ) : (
        <MiniDrawerStyled variant="permanent" open={drawerOpen}>
          {logo}
          {drawer}
        </MiniDrawerStyled>
      )}
    </Box>
  );
}

export default memo(Sidebar);
