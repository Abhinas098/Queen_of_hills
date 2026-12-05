import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { newBuyGroup } from './happyHourConstants';

const INPUT_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function CountField({ label, value, onChange }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField fullWidth type="number" value={value} onChange={(e) => onChange(e.target.value)} sx={INPUT_SX} inputProps={{ 'aria-label': label, min: 1, step: 1 }} />
    </Stack>
  );
}

CountField.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

// The Buy X Get Y groups of one offer: each has its own quantities and items. `renderPickers` gives
// the category and item pickers of one group; they leave out what other groups already have.
export default function HappyHourBuyGroups({ groups, onChange, renderPickers }) {
  const patch = (id, changes) => onChange(groups.map((group) => (group.id === id ? { ...group, ...changes } : group)));

  return (
    <>
      {groups.map((group, index) => (
        <Grid key={group.id} size={{ xs: 12 }}>
          <Box sx={{ border: '1px solid #DDD6FE', borderRadius: 3, bgcolor: '#FCFBFF', p: { xs: 1.5, sm: 2 } }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 800, color: '#5B21B6' }}>
                {groups.length > 1 ? `Group ${index + 1}: ` : ''}Buy {group.buyQty || '?'} Get {group.getQty || '?'}
              </Typography>
              {groups.length > 1 && (
                <IconButton size="small" color="error" onClick={() => onChange(groups.filter((g) => g.id !== group.id))} aria-label={`Remove group ${index + 1}`}>
                  <DeleteOutlineRoundedIcon fontSize="small" />
                </IconButton>
              )}
            </Stack>
            <Grid container spacing={2}>
              <Grid size={{ xs: 6 }}>
                <CountField label="Buy Quantity *" value={group.buyQty} onChange={(buyQty) => patch(group.id, { buyQty })} />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <CountField label="Free Quantity *" value={group.getQty} onChange={(getQty) => patch(group.id, { getQty })} />
              </Grid>
              {renderPickers(group, (changes) => patch(group.id, changes))}
            </Grid>
          </Box>
        </Grid>
      ))}
      <Grid size={{ xs: 12 }}>
        <Button
          fullWidth
          variant="outlined"
          startIcon={<AddRoundedIcon />}
          onClick={() => onChange([...groups, newBuyGroup()])}
          sx={{ borderRadius: 2, borderStyle: 'dashed', color: '#5B21B6', borderColor: '#A78BFA', fontWeight: 800, '&:hover': { borderStyle: 'dashed', borderColor: '#6D28D9', bgcolor: '#F5F3FF' } }}
        >
          Add another group
        </Button>
      </Grid>
    </>
  );
}

HappyHourBuyGroups.propTypes = { groups: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired, renderPickers: PropTypes.func.isRequired };
