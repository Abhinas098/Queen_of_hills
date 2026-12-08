import PropTypes from 'prop-types';
import { useState } from 'react';

import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';

import { useLanguage } from './LanguageProvider';

/**
 * Language picker.
 *   variant="icon"   header button that opens a menu (default)
 *   variant="chips"  a row of buttons, for the login page and settings
 * Language names are shown in their own script and are never translated.
 */
export default function LanguageSwitcher({ variant = 'icon', sx }) {
  const theme = useTheme();
  const { language, languages, setLanguage } = useLanguage();
  const [anchor, setAnchor] = useState(null);
  const current = languages.find((l) => l.code === language) || languages[0];

  if (variant === 'chips') {
    return (
      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center" sx={sx} translate="no">
        <TranslateRoundedIcon sx={{ fontSize: 18, color: 'text.secondary', mr: 0.25 }} />
        {languages.map((l) => {
          const active = l.code === language;
          return (
            <ButtonBase
              key={l.code}
              onClick={() => setLanguage(l.code)}
              aria-pressed={active}
              sx={{
                px: 1.25,
                py: 0.5,
                borderRadius: 2,
                fontSize: 13,
                fontWeight: active ? 700 : 500,
                border: '1px solid',
                borderColor: active ? 'primary.main' : 'divider',
                bgcolor: active ? 'primary.light' : 'background.paper',
                color: active ? 'primary.dark' : 'text.primary'
              }}
            >
              {l.native}
            </ButtonBase>
          );
        })}
      </Stack>
    );
  }

  return (
    <Box sx={{ ml: { xs: 0.5, sm: 1 }, ...sx }} translate="no">
      <Tooltip title="Language">
        <ButtonBase
          onClick={(e) => setAnchor(e.currentTarget)}
          aria-label="Language"
          sx={{
            height: 34,
            minWidth: 34,
            px: 1,
            borderRadius: 2,
            gap: 0.5,
            bgcolor: theme.palette.secondary.light,
            color: theme.palette.secondary.dark,
            transition: 'all .2s ease-in-out',
            '&:hover': { bgcolor: theme.palette.secondary.dark, color: theme.palette.secondary.light }
          }}
        >
          <TranslateRoundedIcon sx={{ fontSize: 18 }} />
          <Typography component="span" sx={{ fontSize: 12, fontWeight: 700, color: 'inherit', display: { xs: 'none', sm: 'inline' } }}>
            {current.short}
          </Typography>
        </ButtonBase>
      </Tooltip>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 180, borderRadius: 2 } } }}
      >
        {languages.map((l) => (
          <MenuItem
            key={l.code}
            selected={l.code === language}
            onClick={() => {
              setAnchor(null);
              setLanguage(l.code);
            }}
          >
            <ListItemText primary={l.native} secondary={l.code === 'en' ? null : l.label} translate="no" />
            {l.code === language && (
              <ListItemIcon sx={{ minWidth: 0, ml: 1 }}>
                <CheckRoundedIcon fontSize="small" color="primary" />
              </ListItemIcon>
            )}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}

LanguageSwitcher.propTypes = { variant: PropTypes.oneOf(['icon', 'chips']), sx: PropTypes.object };
