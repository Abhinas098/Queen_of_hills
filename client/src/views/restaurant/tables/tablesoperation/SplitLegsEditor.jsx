import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { SPLIT_LEG_METHODS, splitLegsError, splitLegsRemaining } from '../splitLegs';

const FIELD_SX = { '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } };

// The payment rows of one Split Bill that is paid with more than one method.
export default function SplitLegsEditor({ legs, total, detailsMandatory, onChange }) {
  const setLeg = (index, patch) => onChange(legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)));
  const remaining = splitLegsRemaining(legs, total);
  const error = splitLegsError(legs, total, detailsMandatory);

  const textField = (leg, index, key, label, required = false) => (
    <TextField
      size="small"
      fullWidth
      label={required ? `${label} *` : label}
      error={required && Number(leg.amount) > 0 && !leg[key]?.trim()}
      value={leg[key] || ''}
      onChange={(event) => setLeg(index, { [key]: event.target.value })}
      sx={FIELD_SX}
    />
  );

  return (
    <Stack spacing={1.25} sx={{ p: 1.5, borderRadius: '12px', bgcolor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
      {legs.map((leg, index) => (
        <Stack key={index} spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField select size="small" label="Method" value={leg.method} onChange={(event) => setLeg(index, { method: event.target.value })} sx={{ ...FIELD_SX, flex: 1, minWidth: 0 }}>
              {SPLIT_LEG_METHODS.map((method) => (
                <MenuItem key={method.value} value={method.value}>
                  {method.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              type="number"
              label="Amount"
              value={leg.amount}
              onChange={(event) => setLeg(index, { amount: event.target.value })}
              inputProps={{ min: 0, step: 'any' }}
              sx={{ ...FIELD_SX, flex: 1, minWidth: 0 }}
            />
            {legs.length > 2 && (
              <IconButton size="small" aria-label="Remove payment" onClick={() => onChange(legs.filter((_, i) => i !== index))}>
                <CloseRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
            )}
          </Stack>
          {leg.method === 'card' && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              {textField(leg, index, 'cardNo', 'Card No.', detailsMandatory)}
              {textField(leg, index, 'cardUtrId', 'UTR ID')}
            </Stack>
          )}
          {leg.method === 'upi' && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              {textField(leg, index, 'upiTransactionId', 'Transaction ID', detailsMandatory)}
              {textField(leg, index, 'upiApp', 'Payment App')}
            </Stack>
          )}
          {leg.method === 'banktransfer' && (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              {textField(leg, index, 'bankName', 'Bank Name')}
              {textField(leg, index, 'utrId', 'UTR ID')}
            </Stack>
          )}
        </Stack>
      ))}
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap spacing={1}>
        <Button size="small" onClick={() => onChange([...legs, { method: 'cash', amount: '' }])} sx={{ textTransform: 'none', fontWeight: 700 }}>
          + Add payment
        </Button>
        {Math.abs(remaining) >= 0.01 && (
          <Button size="small" onClick={() => setLeg(legs.length - 1, { amount: String(Math.max(0, +((Number(legs[legs.length - 1].amount) || 0) + remaining).toFixed(2))) })} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Put the rest in the last row
          </Button>
        )}
      </Stack>
      <Box>
        <Typography variant="caption" sx={{ fontWeight: 800, color: error ? '#B45309' : '#15803D' }}>
          {error || 'The full bill amount is covered.'}
        </Typography>
      </Box>
    </Stack>
  );
}

SplitLegsEditor.propTypes = {
  legs: PropTypes.array.isRequired,
  total: PropTypes.number.isRequired,
  detailsMandatory: PropTypes.bool,
  onChange: PropTypes.func.isRequired
};
