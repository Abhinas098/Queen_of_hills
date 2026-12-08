// The shared look of the table games: a bright card, flat colours and Poppins for the big words.
// Nothing here uses filters or backdrop blur: on some phones they repaint as a black screen.
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';

export const PLAYER_COLORS = ['#e5484d', '#22a35a', '#f2a900', '#2f6fed'];
export const INK = '#1f1b16';
export const MUTED = '#756c61';
export const PAPER = '#fffdf9';
export const LINE = '#ece5da';

export const tableSx = {
  width: '100%',
  p: { xs: 1.5, sm: 2.5 },
  borderRadius: '20px',
  color: INK,
  bgcolor: '#ffffff',
  border: `1px solid ${LINE}`,
  boxShadow: '0 6px 18px rgba(60,45,20,0.07)'
};

export const ghostButton = { color: INK, borderColor: '#d8cfc0', '&:hover': { borderColor: INK, bgcolor: 'rgba(31,27,22,0.04)' } };

export function GameTable({ title, children }) {
  return (
    <Stack spacing={1.75} alignItems="center" sx={tableSx}>
      {title && (
        <Typography role="status" sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 15.5, textAlign: 'center', color: INK, minHeight: 24 }}>
          {title}
        </Typography>
      )}
      {children}
    </Stack>
  );
}

GameTable.propTypes = { title: PropTypes.node, children: PropTypes.node };

export function Score({ label, value }) {
  return (
    <Box sx={{ px: 2, py: 0.5, borderRadius: '12px', bgcolor: '#f7f3ec', textAlign: 'center', minWidth: 84 }}>
      <Typography sx={{ fontSize: 10.5, letterSpacing: 1, textTransform: 'uppercase', color: MUTED }}>{label}</Typography>
      <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 19, color: INK }}>{value}</Typography>
    </Box>
  );
}

Score.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]) };

export function GoldButton({ sx, ...props }) {
  return <Button size="large" variant="contained" color="primary" {...props} sx={{ fontFamily: DISPLAY, fontWeight: 700, ...sx }} />;
}

GoldButton.propTypes = { sx: PropTypes.object };
