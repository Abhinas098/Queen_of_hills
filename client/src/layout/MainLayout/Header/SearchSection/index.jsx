import PropTypes from 'prop-types';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

// material-ui
import { useTheme } from '@mui/material/styles';
import Autocomplete from '@mui/material/Autocomplete';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/system/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import Popper from '@mui/material/Popper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

// third party
import PopupState, { bindPopper, bindToggle } from 'material-ui-popup-state';

// project imports
import { ThemeMode } from 'config';
import Transitions from '../../../../ui-component/extended/Transitions';
import useAuth from '../../../../hooks/useAuth';
import menuItems from '../../../../menu-items';
import { filterMenuByAccess, flattenSearchableMenu } from '../../../../utils/menuSearch';

// assets
import { IconSearch, IconX } from '@tabler/icons-react';

function HeaderAvatarComponent({ children, ...others }, ref) {
  const theme = useTheme();

  return (
    <Avatar
      ref={ref}
      variant="rounded"
      sx={{
        ...theme.typography.commonAvatar,
        ...theme.typography.mediumAvatar,
        bgcolor: theme.palette.mode === ThemeMode.DARK ? 'dark.main' : 'secondary.light',
        color: theme.palette.mode === ThemeMode.DARK ? 'secondary.main' : 'secondary.dark',
        '&:hover': {
          bgcolor: theme.palette.mode === ThemeMode.DARK ? 'secondary.main' : 'secondary.dark',
          color: theme.palette.mode === ThemeMode.DARK ? 'secondary.light' : 'secondary.light'
        }
      }}
      {...others}
    >
      {children}
    </Avatar>
  );
}

const HeaderAvatar = forwardRef(HeaderAvatarComponent);

function useSearchableMenu() {
  const { user, modules, printConfig } = useAuth();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const offlineMode = Boolean(user?.offlineMode);

  return useMemo(() => {
    const accessible = filterMenuByAccess(menuItems.items, { user, modules, isSuperAdmin, offlineMode, printConfig });
    return flattenSearchableMenu(accessible);
  }, [user, modules, isSuperAdmin, offlineMode, printConfig]);
}

// ==============================|| SEARCH RESULT OPTION ||============================== //

function SearchOption({ option, ...others }) {
  const Icon = option.icon;

  return (
    <Box component="li" {...others} key={option.id}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%', py: 0.25 }}>
        {Icon && <Icon size={18} stroke={1.5} />}
        <Box sx={{ overflow: 'hidden' }}>
          <Typography variant="body2" noWrap>
            {option.title}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {option.group}
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}

// ==============================|| REPORT / FEATURE SEARCH INPUT ||============================== //

function ReportSearchAutocomplete({ options, autoFocus, sx, onSelect }) {
  return (
    <Autocomplete
      autoFocus={autoFocus}
      options={options}
      groupBy={(option) => option.group}
      getOptionLabel={(option) => option.title}
      isOptionEqualToValue={(option, value) => option.id === value.id}
      onChange={(event, value) => value && onSelect(value.url)}
      renderOption={(props, option) => <SearchOption {...props} option={option} />}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder="Search reports & features"
          InputProps={{
            ...params.InputProps,
            startAdornment: (
              <InputAdornment position="start">
                <IconSearch stroke={1.5} size="16px" />
              </InputAdornment>
            )
          }}
        />
      )}
      sx={sx}
    />
  );
}

// ==============================|| SEARCH INPUT - MOBILE||============================== //

function MobileSearch({ options, onSelect, popupState }) {
  const theme = useTheme();

  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ width: '100%' }}>
      <Box sx={{ flexGrow: 1 }}>
        <ReportSearchAutocomplete options={options} autoFocus onSelect={onSelect} />
      </Box>
      <Avatar
        variant="rounded"
        sx={{
          ...theme.typography.commonAvatar,
          ...theme.typography.mediumAvatar,
          bgcolor: theme.palette.mode === ThemeMode.DARK ? 'dark.main' : 'orange.light',
          color: 'orange.dark',
          '&:hover': {
            bgcolor: 'orange.dark',
            color: 'orange.light'
          }
        }}
        {...bindToggle(popupState)}
      >
        <IconX stroke={1.5} size="20px" />
      </Avatar>
    </Stack>
  );
}

// ==============================|| SEARCH INPUT ||============================== //

export default function SearchSection() {
  const navigate = useNavigate();
  const options = useSearchableMenu();
  const [resetKey, setResetKey] = useState(0);
  const desktopSearchRef = useRef(null);

  const handleSelect = (closePopup) => (url) => {
    navigate(url);
    setResetKey((key) => key + 1);
    closePopup?.();
  };

  // Ctrl/Cmd+K focuses the search box, same as clicking it.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      desktopSearchRef.current?.querySelector('input')?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <Box sx={{ display: { xs: 'block', md: 'none' } }}>
        <PopupState variant="popper" popupId="header-search-popper">
          {(popupState) => (
            <>
              <Box sx={{ ml: 2 }}>
                <HeaderAvatar {...bindToggle(popupState)}>
                  <IconSearch stroke={1.5} size="19.2px" />
                </HeaderAvatar>
              </Box>
              <Popper
                {...bindPopper(popupState)}
                transition
                sx={{ zIndex: 1100, width: '99%', top: '-55px !important', px: { xs: 1.25, sm: 1.5 } }}
              >
                {({ TransitionProps }) => (
                  <Transitions type="zoom" {...TransitionProps} sx={{ transformOrigin: 'center left' }}>
                    <Card sx={{ bgcolor: 'background.default', border: 0, boxShadow: 'none' }}>
                      <Box sx={{ p: 2 }}>
                        <Grid container sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                          <Grid size="grow">
                            <MobileSearch
                              key={resetKey}
                              options={options}
                              onSelect={handleSelect(popupState.close)}
                              popupState={popupState}
                            />
                          </Grid>
                        </Grid>
                      </Box>
                    </Card>
                  </Transitions>
                )}
              </Popper>
            </>
          )}
        </PopupState>
      </Box>
      <Box ref={desktopSearchRef} sx={{ display: { xs: 'none', md: 'block' } }}>
        <ReportSearchAutocomplete key={resetKey} options={options} onSelect={handleSelect()} sx={{ width: { md: 250, lg: 350 }, ml: 2 }} />
      </Box>
    </>
  );
}

HeaderAvatarComponent.propTypes = { children: PropTypes.node, others: PropTypes.any };
SearchOption.propTypes = { option: PropTypes.object };
ReportSearchAutocomplete.propTypes = {
  options: PropTypes.array,
  autoFocus: PropTypes.bool,
  sx: PropTypes.object,
  onSelect: PropTypes.func
};
MobileSearch.propTypes = { options: PropTypes.array, onSelect: PropTypes.func, popupState: PropTypes.any };
