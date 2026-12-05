import PropTypes from 'prop-types';
import { Link, matchPath, useLocation, useNavigate } from 'react-router-dom';

// material-ui
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Avatar from '@mui/material/Avatar';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

// project imports
import { handlerDrawerOpen, useGetMenuMaster } from '../../../../api/menu';
import { MenuOrientation, ThemeDirection } from 'config';
import useConfig from '../../../../hooks/useConfig';

// third party
import { FormattedMessage } from 'react-intl';

// assets
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';

export default function NavItem({ item, level, isParents = false, setSelectedID, groupColor }) {
  const theme = useTheme();
  const downMD = useMediaQuery(theme.breakpoints.down('md'));

  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { menuOrientation, borderRadius, themeDirection } = useConfig();

  const { menuMaster } = useGetMenuMaster();
  const drawerOpen = menuMaster.isDashboardDrawerOpened;
  const isHorizontal = menuOrientation === MenuOrientation.HORIZONTAL && !downMD;
  const itemUrl = item?.link ?? item?.url;
  const isSelected = itemUrl ? !!matchPath({ path: itemUrl, end: false }, pathname) : false;

  const Icon = item?.icon;
  const itemIcon = item?.icon ? (
    <Icon stroke={1.5} size={drawerOpen ? '20px' : '24px'} style={{ ...(isHorizontal && isParents && { fontSize: 20, stroke: '1.5' }) }} />
  ) : (
    <FiberManualRecordIcon sx={{ width: isSelected ? 8 : 6, height: isSelected ? 8 : 6 }} fontSize={level > 0 ? 'inherit' : 'medium'} />
  );

  let itemTarget = '_self';
  if (item.target) {
    itemTarget = '_blank';
  }

  const itemHandler = (event) => {
    if (downMD) handlerDrawerOpen(false);

    if (isParents && setSelectedID) {
      setSelectedID();
    }

    if (!item?.target && itemUrl) {
      event?.preventDefault();
      navigate(itemUrl);
    }
  };

  const menuTextColor = '#fff';
  const sidebarTextColor = 'rgba(255,255,255,0.88)';
  const sidebarMutedHover = alpha(theme.palette.common.white, 0.09);
  // Strengthened 2026-07-11 — the previous 0.24/0.14 opacity gradient barely registered against
  // the dark navy sidebar background, so the active item wasn't clearly distinguishable after a
  // click. Bumped opacity way up plus a solid left accent bar (borderLeft below) for an
  // unmistakable "you are here" indicator.
  // 2026-09-14 (agent.md) — when the parent group carries a module color (Hotel/Restaurant/
  // Banquet/Sync, see menu-items/*.js `color` field), the active-item accent uses that color, so
  // each module keeps its own identity all the way down into its items, not just its group
  // header. Groups without a color (Dashboard, Access Management) get a flat, neutral highlight
  // instead — previously they fell back to a loud primary/warning gradient + glow that looked
  // out of place next to the flattened, colorless "Main Modules" section.
  const accentA = groupColor || 'rgba(255,255,255,0.7)';
  const sidebarSelected = groupColor ? alpha(accentA, 0.16) : alpha(theme.palette.common.white, 0.1);
  const sidebarIconColor = groupColor ? alpha(groupColor, 0.96) : 'rgba(255,255,255,0.85)';
  const sidebarIconHoverBg = groupColor ? alpha(accentA, 0.2) : alpha(theme.palette.common.white, 0.12);
  const sidebarIconSelectedBg = groupColor ? accentA : alpha(theme.palette.common.white, 0.18);
  const sidebarIconShadow = groupColor ? `0 8px 18px ${alpha(accentA, 0.35)}` : 'none';

  const miniTooltip = !drawerOpen && level === 1 ? <FormattedMessage id={item.title} /> : '';

  return (
    <>
      {!isHorizontal ? (
        <Tooltip title={miniTooltip} placement="right" arrow>
        <ListItemButton
          component={Link}
          to={itemUrl}
          target={itemTarget}
          disabled={item.disabled}
          disableRipple={!drawerOpen}
          sx={{
            zIndex: 1201,
            borderRadius: `${borderRadius}px`,
            mb: 0.5,
            ...(drawerOpen && level !== 1 && { ml: `${level * 18}px` }),
            ...(!drawerOpen && { pl: 1.25 }),
            color: sidebarTextColor,
            ...(drawerOpen &&
              level === 1 && {
                // Reserved unconditionally (transparent) so the selected state's colored border
                // doesn't shift the row's content width when it toggles on/off.
                borderLeft: '4px solid transparent',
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
                  borderLeft: groupColor ? `4px solid ${accentA}` : '4px solid transparent',
                  '& .menu-item-icon-shell': {
                    bgcolor: sidebarIconSelectedBg,
                    color: '#fff',
                    boxShadow: sidebarIconShadow,
                    borderColor: alpha(theme.palette.common.white, 0.14)
                  },
                  '&:hover': {
                    color: '#fff',
                    bgcolor: sidebarSelected
                  }
                }
              }),
            ...((!drawerOpen || level !== 1) && {
              py: level === 1 ? 0 : 1,
              '&:hover': {
                bgcolor: level === 1 ? sidebarMutedHover : alpha(theme.palette.warning.main, 0.08)
              },
              '&:hover .menu-item-icon-shell': {
                color: '#fff'
              },
              '&.Mui-selected': {
                '&:hover': {
                  bgcolor: level === 1 ? sidebarSelected : 'transparent'
                },
                bgcolor: level === 1 ? sidebarSelected : 'transparent'
              }
            })
          }}
          selected={isSelected}
          onClick={(event) => itemHandler(event)}
        >
          <ButtonBase aria-label="theme-icon" sx={{ borderRadius: `${borderRadius}px` }} disableRipple={drawerOpen}>
            <ListItemIcon
              className="menu-item-icon-shell"
              sx={{
                mr: level === 1 ? 1.5 : 0,
                minWidth: level === 1 ? 36 : 18,
                color: isSelected ? '#fff' : sidebarIconColor,
                ...(level === 1 && {
                  // 2026-09-14 (agent.md) — flattened per boss's reference mockup: sub-items show
                  // a plain icon with no box/border when idle, only the active row gets a filled
                  // colored badge. Previously every icon had a faint bg+border always visible,
                  // reading as "boxed" even for non-active rows.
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
              {itemIcon}
            </ListItemIcon>
          </ButtonBase>

          {(drawerOpen || (!drawerOpen && level !== 1)) && (
            <ListItemText
              primary={
                <Typography
                  variant="body1"
                  color={menuTextColor}
                  sx={{
                    width: '100%',
                    whiteSpace: 'normal',
                    wordBreak: 'break-word',
                    lineHeight: 1.3,
                    fontWeight: isSelected ? 700 : 500,
                    ...(themeDirection === ThemeDirection.RTL && { textAlign: 'end', direction: 'rtl' })
                  }}
                >
                  <FormattedMessage id={item.title} />
                </Typography>
              }
              secondary={
                item.caption && (
                  <Typography variant="caption" gutterBottom sx={{ display: 'block', ...theme.typography.subMenuCaption }}>
                    <FormattedMessage id={item.caption} />
                  </Typography>
                )
              }
            />
          )}

          {drawerOpen && item.chip && (
            <Chip
              color={item.chip.color}
              variant={item.chip.variant}
              size={item.chip.size}
              label={item.chip.label}
              avatar={item.chip.avatar && <Avatar>{item.chip.avatar}</Avatar>}
            />
          )}
        </ListItemButton>
        </Tooltip>
      ) : (
        <ListItemButton
          component={Link}
          to={itemUrl}
          target={itemTarget}
          disabled={item.disabled}
          sx={{
            borderRadius: isParents ? `${borderRadius}px` : 0,
            mb: isParents ? 0 : 0.5,
            alignItems: 'flex-start',
            backgroundColor: level > 1 ? 'transparent !important' : 'inherit',
            py: 1,
            pl: 2,
            mr: isParents ? 1 : 0
          }}
          selected={isSelected}
          onClick={(event) => itemHandler(event)}
        >
          <ListItemIcon
            sx={{
              my: 'auto',
              minWidth: !item?.icon ? 18 : 36
            }}
          >
            {itemIcon}
          </ListItemIcon>

          <ListItemText
            sx={{ mb: 0.25 }}
            primary={
              <Typography variant={isSelected ? 'h5' : 'body1'} color="inherit">
                {item.title}
              </Typography>
            }
            secondary={
              item.caption && (
                <Typography variant="caption" gutterBottom sx={{ display: 'block', ...theme.typography.subMenuCaption }}>
                  {item.caption}
                </Typography>
              )
            }
          />

          {item.chip && (
            <Chip
              color={item.chip.color}
              variant={item.chip.variant}
              size={item.chip.size}
              label={item.chip.label}
              avatar={item.chip.avatar && <Avatar>{item.chip.avatar}</Avatar>}
            />
          )}
        </ListItemButton>
      )}
    </>
  );
}

NavItem.propTypes = {
  item: PropTypes.any,
  level: PropTypes.number,
  isParents: PropTypes.bool,
  setSelectedID: PropTypes.func,
  groupColor: PropTypes.string
};
