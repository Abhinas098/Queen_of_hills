import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';

// material-ui
import { alpha, styled, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import ClickAwayListener from '@mui/material/ClickAwayListener';
import Collapse from '@mui/material/Collapse';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Popper from '@mui/material/Popper';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';

// project imports
import NavItem from '../NavItem';
import Transitions from '../../../../ui-component/extended/Transitions';

import { MenuOrientation, ThemeDirection, ThemeMode } from 'config';
import useConfig from '../../../../hooks/useConfig';
import { useGetMenuMaster } from '../../../../api/menu';

// third party
import { FormattedMessage } from 'react-intl';

// assets
import { IconChevronDown, IconChevronRight, IconChevronUp } from '@tabler/icons-react';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';

// horizontal-menu - wrapper
const PopperStyled = styled(Popper)(({ theme }) => ({
  overflow: 'visible',
  zIndex: 1202,
  minWidth: 180,
  '&:before': {
    content: '""',
    display: 'block',
    position: 'absolute',
    top: 34,
    left: -5,
    width: 12,
    height: 12,
    transform: 'translateY(-50%) rotate(45deg)',
    zIndex: 120,
    borderWidth: '6px',
    borderStyle: 'solid',
    borderColor: `transparent transparent ${theme.palette.background.paper}  ${theme.palette.background.paper}`
  },
  '&[data-popper-placement="left-start"]:before': {
    left: 'auto',
    right: -5,
    borderColor: `${theme.palette.background.paper}  ${theme.palette.background.paper} transparent transparent`
  },
  '&[data-popper-placement="left-end"]:before': {
    top: 'auto',
    bottom: 15,
    left: 'auto',
    right: -5,
    borderColor: `${theme.palette.background.paper}  ${theme.palette.background.paper} transparent transparent`
  },
  '&[data-popper-placement="right-end"]:before': {
    top: 'auto',
    bottom: 15
  }
}));

export default function NavCollapse({ menu, level, parentId, groupColor }) {
  const theme = useTheme();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));

  const { mode, menuOrientation, borderRadius, themeDirection } = useConfig();
  const { menuMaster } = useGetMenuMaster();
  const drawerOpen = menuMaster.isDashboardDrawerOpened;
  const isHorizontal = menuOrientation === MenuOrientation.HORIZONTAL && !downMD;

  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [anchorEl, setAnchorEl] = useState(null);

  const handleClickMini = (event) => {
    setAnchorEl(null);
    if (drawerOpen) {
      setOpen(!open);
      setSelected(!selected ? menu.id : null);
      // Notify DateSelector that gain menu was clicked manually
      if (menu.id === 'default' && !open) {
        window.dispatchEvent(new Event('gainMenuClicked'));
      }
    } else {
      setAnchorEl(event?.currentTarget);
    }
  };

  const handleHover = (event) => {
    setAnchorEl(event?.currentTarget);
  };

  const openMini = Boolean(anchorEl);

  const handleClosePopper = () => {
    setOpen(false);
    if (!openMini) {
      if (!menu.url) {
        setSelected(null);
      }
    }
    setAnchorEl(null);
  };

  const { pathname } = useLocation();

  const checkOpenForParent = (child, id) => {
    child.forEach((item) => {
      if (item.url === pathname) {
        setOpen(true);
        setSelected(id);
      }
    });
  };

  // menu collapse for sub-levels
  useEffect(() => {
    setOpen(false);
    openMini ? setAnchorEl(null) : setSelected(null);
    if (menu.children) {
      menu.children.forEach((item) => {
        if (item.children?.length) {
          checkOpenForParent(item.children, menu.id);
        }
        if (item.link && !!matchPath({ path: item?.link, end: false }, pathname)) {
          setSelected(menu.id);
          setOpen(true);
        }
        if (item.url === pathname) {
          setSelected(menu.id);
          setOpen(true);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, menu.children]);


  useEffect(() => {
    if (menu.url === pathname) {
      setSelected(menu.id);
      setAnchorEl(null);
      setOpen(true);
    }
  }, [pathname, menu]);

  // Listen for custom event to open the gain menu
  useEffect(() => {
    const handleOpenGainMenu = () => {
      // Check if this is the "gain" menu (id: 'default')
      if (menu.id === 'default') {
        const shouldOpen = localStorage.getItem('openGainMenu');
        if (shouldOpen === 'true') {
          setOpen(true);
          setSelected(menu.id);
          // Clear the flag
          localStorage.removeItem('openGainMenu');
        }
      }
    };

    // Listen for the custom event
    window.addEventListener('openGainMenu', handleOpenGainMenu);

    // Cleanup
    return () => {
      window.removeEventListener('openGainMenu', handleOpenGainMenu);
    };
  }, [menu.id]);

  // Listen for custom event to close the gain menu
  useEffect(() => {
    const handleCloseGainMenu = () => {
      // Check if this is the "gain" menu (id: 'default')
      if (menu.id === 'default') {
        const shouldClose = localStorage.getItem('closeGainMenu');
        if (shouldClose === 'true') {
          setOpen(false);
          setSelected(null);
          // Clear the flag
          localStorage.removeItem('closeGainMenu');
        }
      }
    };

    // Listen for the custom event
    window.addEventListener('closeGainMenu', handleCloseGainMenu);

    // Cleanup
    return () => {
      window.removeEventListener('closeGainMenu', handleCloseGainMenu);
    };
  }, [menu.id]);

  // menu collapse & item
  const menus = menu.children?.map((item) => {
    switch (item.type) {
      case 'collapse':
        return <NavCollapse key={item.id} menu={item} level={level + 1} parentId={parentId} groupColor={groupColor} />;
      case 'item':
        return <NavItem key={item.id} item={item} level={level + 1} groupColor={groupColor} />;
      default:
        return (
          <Typography key={item.id} variant="h6" color="error" align="center">
            Menu Items Error
          </Typography>
        );
    }
  });

  const isSelected = selected === menu.id;

  const Icon = menu.icon;
  const menuIcon = menu.icon ? (
    <Icon strokeWidth={1.5} size={drawerOpen ? '20px' : '24px'} />
  ) : (
    <FiberManualRecordIcon
      sx={{
        width: isSelected ? 8 : 6,
        height: isSelected ? 8 : 6
      }}
      fontSize={level > 0 ? 'inherit' : 'medium'}
    />
  );

  const collapseIcon = drawerOpen ? (
    <IconChevronUp stroke={1.5} size="16px" style={{ marginTop: 'auto', marginBottom: 'auto' }} />
  ) : (
    <IconChevronRight stroke={1.5} size="16px" style={{ marginTop: 'auto', marginBottom: 'auto' }} />
  );

  const popperId = openMini ? `collapse-pop-${menu.id}` : undefined;
  const sidebarMutedHover = alpha(theme.palette.common.white, 0.09);
  // 2026-09-14 (agent.md) — same per-module accent as NavItem, so a collapse row (e.g. "Master",
  // "Restaurant Report") gets the same colored icon as its sibling plain items instead of always
  // falling back to the generic amber tint regardless of which module group it's in. Colorless
  // groups (Access Management, Reports) get a flat neutral highlight instead of the old loud
  // primary/warning gradient + glow.
  const accentA = groupColor || 'rgba(255,255,255,0.7)';
  const sidebarSelected = groupColor ? alpha(accentA, 0.16) : alpha(theme.palette.common.white, 0.1);
  const sidebarIconColor = groupColor ? alpha(groupColor, 0.96) : 'rgba(255,255,255,0.85)';
  const sidebarIconHoverBg = groupColor ? alpha(accentA, 0.2) : alpha(theme.palette.common.white, 0.12);
  const sidebarIconSelectedBg = groupColor ? accentA : alpha(theme.palette.common.white, 0.18);
  const sidebarIconShadow = groupColor ? `0 8px 18px ${alpha(accentA, 0.35)}` : 'none';

  return (
    <>
      {!isHorizontal ? (
        <>
          <ListItemButton
            sx={{
              zIndex: 1201,
              borderRadius: `${borderRadius}px`,
              mb: 0.5,
              ...(drawerOpen && level !== 1 && { ml: `${level * 18}px` }),
              ...(!drawerOpen && { pl: 1.25 }),
              color: 'rgba(255,255,255,0.88)',
              ...(drawerOpen &&
                level === 1 && {
                '&:hover': {
                  bgcolor: sidebarMutedHover
                },
                '&:hover .menu-item-icon-shell': {
                  bgcolor: sidebarIconHoverBg,
                  color: '#fff',
                  transform: 'translateY(-1px)'
                },
                '&.Mui-selected': {
                  bgcolor: sidebarSelected,
                  color: '#fff',
                  '& .menu-item-icon-shell': {
                    bgcolor: sidebarIconSelectedBg,
                    color: '#fff',
                    boxShadow: sidebarIconShadow,
                    borderColor: alpha(theme.palette.common.white, 0.14)
                  },
                  '&:hover': { color: '#fff', bgcolor: sidebarSelected }
                }
              }),
              ...((!drawerOpen || level !== 1) && {
                py: level === 1 ? 0 : 1,
                '&:hover': { bgcolor: level === 1 ? sidebarMutedHover : 'transparent' },
                '&.Mui-selected': { '&:hover': { bgcolor: level === 1 ? sidebarSelected : 'transparent' }, bgcolor: level === 1 ? sidebarSelected : 'transparent' }
              })
            }}
            selected={isSelected}
            {...(!drawerOpen && { onMouseEnter: handleClickMini, onMouseLeave: handleClosePopper })}
            onClick={handleClickMini}
          >
            {menuIcon && (
              <ListItemIcon
                className="menu-item-icon-shell"
                sx={{
                  mr: (drawerOpen || level !== 1) ? (level === 1 ? 1.5 : 1) : 0,
                  minWidth: level === 1 ? 36 : 18,
                  color: isSelected ? '#fff' : sidebarIconColor,
                  ...(level === 1 && {
                    // 2026-09-14 (agent.md) — flattened per boss's reference mockup, matching the
                    // same change in NavItem: no box/border when idle, only the active row gets a
                    // filled colored badge.
                    width: 32,
                    height: 32,
                    minWidth: 32,
                    borderRadius: `${Math.max(borderRadius, 10)}px`,
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: isSelected ? sidebarIconSelectedBg : 'transparent',
                    border: 'none',
                    boxShadow: isSelected ? sidebarIconShadow : 'none',
                    transition: theme.transitions.create(['background-color', 'color', 'transform', 'box-shadow', 'border-color'], {
                      duration: theme.transitions.duration.shorter
                    })
                  }),
                  ...(!drawerOpen &&
                    level === 1 && {
                    borderRadius: `${borderRadius}px`,
                    width: 46,
                    height: 46,
                    alignItems: 'center',
                    justifyContent: 'center',
                    '&:hover': {
                      bgcolor: sidebarMutedHover
                    },
                    ...(isSelected && {
                      bgcolor: sidebarIconSelectedBg,
                      '&:hover': {
                        bgcolor: sidebarIconSelectedBg
                      }
                    })
                  })
                }}
              >
                {menuIcon}
              </ListItemIcon>
            )}
            {(drawerOpen || (!drawerOpen && level !== 1)) && (
              <ListItemText
                primary={
                  <Typography
                    variant="body1"
                    color="#fff"
                    sx={{
                      width: '100%',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                      lineHeight: 1.3,
                      fontWeight: isSelected ? 700 : 500,
                      ...(themeDirection === ThemeDirection.RTL && { textAlign: 'end', direction: 'rtl' })
                    }}
                  >
                    <FormattedMessage id={menu.title} />
                  </Typography>
                }
                secondary={
                  menu.caption && (
                    <Typography variant="caption" gutterBottom sx={{ display: 'block', ...theme.typography.subMenuCaption }}>
                      <FormattedMessage id={menu.caption} />
                    </Typography>
                  )
                }
              />
            )}

            {openMini || open ? (
              collapseIcon
            ) : (
              <IconChevronDown stroke={1.5} size="16px" style={{ marginTop: 'auto', marginBottom: 'auto' }} />
            )}

            {!drawerOpen && (
              <Popper
                open={openMini}
                anchorEl={anchorEl}
                placement="right-start"
                modifiers={[
                  {
                    name: 'offset',
                    options: {
                      offset: [-12, 0]
                    }
                  }
                ]}
                sx={{
                  overflow: 'visible',
                  zIndex: 2001,
                  minWidth: 180,
                  '&:before': {
                    content: '""',
                    bgcolor: 'background.paper',
                    transform: 'translateY(-50%) rotate(45deg)',
                    zIndex: 120,
                    borderLeft: `1px solid`,
                    borderBottom: `1px solid`,
                    borderColor: 'divider'
                  }
                }}
              >
                {({ TransitionProps }) => (
                  <Transitions in={openMini} {...TransitionProps}>
                    <Paper
                      sx={{
                        overflow: 'hidden',
                        mt: 1.5,
                        boxShadow: theme.shadows[8],
                        backgroundImage: 'none',
                        bgcolor: theme.palette.secondary.main
                      }}
                    >
                      <ClickAwayListener onClickAway={handleClosePopper}>
                        <Box>{menus}</Box>
                      </ClickAwayListener>
                    </Paper>
                  </Transitions>
                )}
              </Popper>
            )}
          </ListItemButton>
          {drawerOpen && (
            <Collapse in={open} timeout="auto" unmountOnExit>
              {open && (
                <List
                  disablePadding
                  sx={{
                    position: 'relative',
                    '&:after': {
                      content: "''",
                      position: 'absolute',
                      left: '25px',
                      top: 0,
                      height: '100%',
                      width: '1px',
                      opacity: mode === ThemeMode.DARK ? 0.2 : 1,
                      bgcolor: mode === ThemeMode.DARK ? 'dark.light' : 'primary.light'
                    }
                  }}
                >
                  {menus}
                </List>
              )}
            </Collapse>
          )}
        </>
      ) : (
        <ListItemButton
          id={`boundary-${popperId}`}
          disableRipple
          selected={isSelected}
          onMouseEnter={handleHover}
          onMouseLeave={handleClosePopper}
          onClick={handleHover}
          aria-describedby={popperId}
        >
          {menuIcon && <ListItemIcon sx={{ my: 'auto', minWidth: !menu.icon ? 18 : 36 }}>{menuIcon}</ListItemIcon>}
          <ListItemText
            sx={{ mb: 0.25 }}
            primary={
              <Typography variant={isSelected ? 'h5' : 'body1'} color="inherit" sx={{ my: 'auto' }}>
                {menu.title}
              </Typography>
            }
          />
          {openMini ? <IconChevronRight stroke={1.5} size="16px" /> : <IconChevronDown stroke={1.5} size="16px" />}

          {anchorEl && (
            <PopperStyled
              id={popperId}
              open={openMini}
              anchorEl={anchorEl}
              placement="right-start"
              style={{
                zIndex: 2001
              }}
              modifiers={[
                {
                  name: 'offset',
                  options: {
                    offset: [-10, 0]
                  }
                }
              ]}
            >
              {({ TransitionProps }) => (
                <Transitions in={openMini} {...TransitionProps}>
                  <Paper
                    sx={{
                      overflow: 'hidden',
                      mt: 1.5,
                      py: 0.5,
                      boxShadow: theme.shadows[8],
                      backgroundImage: 'none'
                    }}
                  >
                    <ClickAwayListener onClickAway={handleClosePopper}>
                      <Box>{menus}</Box>
                    </ClickAwayListener>
                  </Paper>
                </Transitions>
              )}
            </PopperStyled>
          )}
        </ListItemButton>
      )}
    </>
  );
}

NavCollapse.propTypes = { menu: PropTypes.any, level: PropTypes.number, parentId: PropTypes.string, groupColor: PropTypes.string };
