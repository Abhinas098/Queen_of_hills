import PropTypes from 'prop-types';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';

import { assetUrl } from '../../api/qrDine';
import { PINE, DISPLAY } from './dineTheme';

const onDark = { color: '#fff', borderColor: 'rgba(255,255,255,0.45)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } };

export default function DineHeader({ restaurant, table, host, onHost }) {
  const place = [restaurant.address, restaurant.phone].filter(Boolean).join(' · ');
  return (
    <>
      <Box component="header" sx={{ position: 'relative', bgcolor: PINE, color: '#fff', px: 2.5, pt: 2.5, pb: 5.5, overflow: 'hidden' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Chip
            icon={<TableRestaurantRoundedIcon />}
            label={`Table ${table.name}`}
            sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', '& .MuiChip-icon': { color: '#fff' } }}
          />
          {!host.on && (
            <Button size="small" variant="outlined" startIcon={<VisibilityOffRoundedIcon />} onClick={() => onHost('start')} sx={{ ...onDark, borderRadius: 99 }}>
              Host mode
            </Button>
          )}
        </Stack>
        <Stack direction="row" spacing={1.75} alignItems="center" sx={{ mt: 2.5, position: 'relative', zIndex: 1 }}>
          <Avatar
            src={assetUrl(restaurant.logo)}
            sx={{ width: 62, height: 62, bgcolor: '#f3e9d8', color: PINE, fontFamily: DISPLAY, fontSize: 30, border: '2px solid rgba(255,255,255,0.65)' }}
          >
            {restaurant.name.charAt(0)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h1" sx={{ fontFamily: DISPLAY, fontSize: 28, fontWeight: 700, lineHeight: 1.15 }}>
              {restaurant.name}
            </Typography>
            {restaurant.tagline && <Typography sx={{ opacity: 0.85, fontSize: 14 }}>{restaurant.tagline}</Typography>}
            {place && <Typography sx={{ opacity: 0.7, fontSize: 12.5 }}>{place}</Typography>}
          </Box>
        </Stack>
        {/* The hills behind the name. */}
        <Box component="svg" viewBox="0 0 400 70" preserveAspectRatio="none" aria-hidden sx={{ position: 'absolute', left: 0, bottom: -1, width: '100%', height: 64 }}>
          <path d="M0 70 V45 L55 18 L98 42 L150 8 L215 48 L268 24 L318 46 L360 28 L400 44 V70 Z" fill="rgba(255,255,255,0.07)" />
          <path d="M0 70 V60 C60 40 105 68 170 54 C240 38 300 70 400 50 V70 Z" fill="#f7f3ec" />
        </Box>
      </Box>

      {host.hidden && (
        <Box role="status" sx={{ mx: 2, mb: 1, p: 1.75, borderRadius: '18px', bgcolor: 'secondary.main', color: '#fff' }}>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <VisibilityOffRoundedIcon />
            <Box>
              <Typography sx={{ fontWeight: 800 }}>{host.role === 'host' ? 'Host mode is on' : 'Your host has hidden the prices'}</Typography>
              <Typography sx={{ fontSize: 13, opacity: 0.85 }}>
                {host.role === 'host' ? 'No phone at this table sees prices without your PIN.' : 'Order whatever you like. The host’s PIN shows prices.'}
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ mt: 1.25 }} flexWrap="wrap" useFlexGap>
            {host.role === 'host' && (
              <Button size="small" variant="outlined" sx={onDark} onClick={() => onHost('invite')}>
                Invite guests
              </Button>
            )}
            <Button size="small" variant="outlined" sx={onDark} onClick={() => onHost('exit')}>
              {host.role === 'host' ? 'Exit and see bill' : 'Enter PIN'}
            </Button>
          </Stack>
        </Box>
      )}
    </>
  );
}

DineHeader.propTypes = { restaurant: PropTypes.object.isRequired, table: PropTypes.object.isRequired, host: PropTypes.object.isRequired, onHost: PropTypes.func.isRequired };
