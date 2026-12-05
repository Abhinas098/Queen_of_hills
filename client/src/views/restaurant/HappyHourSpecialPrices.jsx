import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

const INPUT_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
// Item | actual price | special price | remove. On a phone the actual price moves under the item name.
const COLUMNS = { xs: 'minmax(0, 1fr) 100px 30px', sm: 'minmax(0, 1fr) 100px 130px 30px' };
const ROW_SX = { display: 'grid', gridTemplateColumns: COLUMNS, columnGap: 1.5, alignItems: 'center', px: 1.5 };
const HEAD_SX = { fontWeight: 700, color: 'text.secondary' };

// One row for each selected item or size of a special price offer.
export default function HappyHourSpecialPrices({ items, prices, onChange, onRemove }) {
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: '#fff', overflow: 'hidden' }}>
      <Box sx={{ ...ROW_SX, py: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'grey.100' }}>
        <Typography variant="caption" sx={HEAD_SX}>
          Item
        </Typography>
        <Typography variant="caption" sx={{ ...HEAD_SX, textAlign: 'right', display: { xs: 'none', sm: 'block' } }}>
          Actual Price
        </Typography>
        <Typography variant="caption" sx={HEAD_SX}>
          Special Price *
        </Typography>
        <span />
      </Box>

      <Stack divider={<Box sx={{ borderTop: '1px solid', borderColor: 'divider' }} />}>
        {items.map((item) => {
          const value = prices[item.key] ?? '';
          // An item that has left the menu has no actual price to show or compare with.
          const hasPrice = item.price !== undefined;
          const actual = hasPrice ? `₹${item.price}` : '—';
          const tooHigh = hasPrice && value !== '' && Number(value) >= item.price;

          return (
            <Box key={item.key} sx={{ ...ROW_SX, py: 1.25 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>
                  {item.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', sm: 'none' } }}>
                  Actual {actual}
                </Typography>
              </Box>
              <Typography variant="body2" sx={{ textAlign: 'right', display: { xs: 'none', sm: 'block' } }}>
                {actual}
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="number"
                placeholder="₹"
                value={value}
                error={tooHigh}
                helperText={tooHigh ? 'Must be lower' : undefined}
                onChange={(e) => onChange(item.key, e.target.value)}
                sx={INPUT_SX}
                inputProps={{ 'aria-label': `Special price for ${item.name}`, min: 0, step: '0.01' }}
              />
              <IconButton size="small" onClick={() => onRemove(item.key)} aria-label={`Remove ${item.name}`}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}

HappyHourSpecialPrices.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired, name: PropTypes.string, price: PropTypes.number }))
    .isRequired,
  prices: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired
};
