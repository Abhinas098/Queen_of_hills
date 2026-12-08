// Pieces shared by the QR / NFC staff screens.
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// As many compact cards in a row as the screen holds.
export const CARD_GRID = { display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 248px), 1fr))', alignItems: 'stretch' };

export function Banner({ icon: Icon, title, subtitle, action }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={2}
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      justifyContent="space-between"
      sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 4, color: '#fff', background: 'linear-gradient(135deg, #14342b 0%, #2b6150 100%)' }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Box sx={{ width: 48, height: 48, flexShrink: 0, borderRadius: 3, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
          <Icon />
        </Box>
        <Box>
          <Typography sx={{ fontSize: 20, fontWeight: 800, color: '#fff' }}>{title}</Typography>
          <Typography sx={{ fontSize: 13, color: 'rgba(255,255,255,0.78)' }}>{subtitle}</Typography>
        </Box>
      </Stack>
      {action}
    </Stack>
  );
}

Banner.propTypes = { icon: PropTypes.elementType.isRequired, title: PropTypes.string.isRequired, subtitle: PropTypes.string, action: PropTypes.node };

export function StatTile({ icon: Icon, label, value, color }) {
  return (
    <Stack direction="row" spacing={{ xs: 1, sm: 1.5 }} alignItems="center" sx={{ height: '100%', p: { xs: 1.25, sm: 1.75 }, borderRadius: 3, border: 1, borderColor: 'divider', bgcolor: '#fff' }}>
      <Box sx={{ width: { xs: 34, sm: 44 }, height: { xs: 34, sm: 44 }, flexShrink: 0, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: `${color}17`, color }}>
        <Icon fontSize="small" />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, display: 'block', lineHeight: 1.3 }}>
          {label}
        </Typography>
        <Typography sx={{ fontSize: { xs: 17, sm: 22 }, fontWeight: 800, lineHeight: 1.2 }} noWrap>
          {value}
        </Typography>
      </Box>
    </Stack>
  );
}

StatTile.propTypes = { icon: PropTypes.elementType.isRequired, label: PropTypes.string, value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), color: PropTypes.string.isRequired };
