import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { discountLockReason, discountState } from './billDiscountForm';

const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function Field({ label, size, children }) {
  return (
    <Grid size={size}>
      <Stack spacing={0.75}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
          {label}
        </Typography>
        {children}
      </Stack>
    </Grid>
  );
}

Field.propTypes = { label: PropTypes.string.isRequired, size: PropTypes.object.isRequired, children: PropTypes.node };

// The discount part of the Edit Bill dialog.
export default function EditBillDiscount({ row, form, onChange, reasonRequired }) {
  if (!row) return null;
  const locked = discountLockReason(row);
  const { gross, amount, changed, problem, total } = discountState(row, form);
  const set = (key) => (event) => onChange({ ...form, [key]: event.target.value });

  return (
    <Box sx={{ mb: 2 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Typography variant="overline" sx={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, letterSpacing: '0.6px' }}>
          Discount
        </Typography>
        {!locked && (
          <FormControlLabel
            sx={{ mr: 0 }}
            label={<Typography variant="body2" sx={{ fontWeight: 700 }}>{form.enabled ? 'On' : 'Off'}</Typography>}
            control={
              <Switch
                checked={form.enabled}
                onChange={(e) => onChange({ ...form, enabled: e.target.checked })}
                inputProps={{ 'aria-label': 'Discount' }}
              />
            }
          />
        )}
      </Stack>
      {locked ? (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          {locked}
        </Alert>
      ) : !form.enabled ? (
        // Off on a bill that had a discount: say what Save will do.
        changed && (
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            The discount of {money(row.discountAmount)} will be removed. Bill total: {money(row.amount)}
            {' → '}
            {total === null ? 'calculated on save' : `about ${money(total)}`}
          </Alert>
        )
      ) : (
        <Grid container spacing={1.5}>
          <Field label="Discount In" size={{ xs: 5, sm: 3 }}>
            <TextField select fullWidth size="small" value={form.mode} onChange={(e) => onChange({ ...form, mode: e.target.value, value: '' })} sx={fieldSx}>
              <MenuItem value="flat">Amount (₹)</MenuItem>
              <MenuItem value="percent">Percent (%)</MenuItem>
            </TextField>
          </Field>
          <Field label={form.mode === 'percent' ? 'Discount %' : 'Discount Amount'} size={{ xs: 7, sm: 4 }}>
            <TextField
              fullWidth
              size="small"
              type="number"
              value={form.value}
              onChange={set('value')}
              placeholder="0"
              error={Boolean(problem)}
              helperText={problem}
              inputProps={{ min: 0, step: 'any' }}
              sx={fieldSx}
            />
          </Field>
          <Field label="Discount Type" size={{ xs: 12, sm: 5 }}>
            <TextField select fullWidth size="small" value={form.discountType} onChange={set('discountType')} sx={fieldSx}>
              <MenuItem value="general">General</MenuItem>
              <MenuItem value="staff">Staff</MenuItem>
              <MenuItem value="promotional">Promotional</MenuItem>
            </TextField>
          </Field>
          {changed && (
            <Field label={`Discount Reason${reasonRequired && amount > 0 ? ' *' : ''}`} size={{ xs: 12 }}>
              <TextField fullWidth size="small" value={form.reason} onChange={set('reason')} sx={fieldSx} />
            </Field>
          )}
          <Grid size={{ xs: 12 }}>
            <Stack
              direction="row"
              flexWrap="wrap"
              useFlexGap
              spacing={2}
              sx={{ px: 1.5, py: 1, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
            >
              <Typography variant="body2">
                Before discount: <b>{money(gross)}</b>
              </Typography>
              <Typography variant="body2" sx={{ color: '#15803D' }}>
                Discount: <b>{money(amount)}</b>
              </Typography>
              <Typography variant="body2">
                Bill total: <b>{money(row.amount)}</b>
                {changed && !problem && (
                  <>
                    {' → '}
                    <b>{total === null ? 'calculated on save' : `about ${money(total)}`}</b>
                  </>
                )}
              </Typography>
            </Stack>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}

EditBillDiscount.propTypes = {
  row: PropTypes.object,
  form: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
  reasonRequired: PropTypes.bool
};
