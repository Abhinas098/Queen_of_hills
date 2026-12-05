import PropTypes from 'prop-types';

import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { BarField } from './barParts';

// A day on this device as "YYYY-MM-DD".
const dayOf = (date) => date.toLocaleDateString('en-CA');

export const today = () => dayOf(new Date());

// Ready date ranges. Each returns { from, to }.
const PRESETS = [
  { key: 'today', label: 'Today', range: () => ({ from: today(), to: today() }) },
  {
    key: 'yesterday',
    label: 'Yesterday',
    range: () => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return { from: dayOf(d), to: dayOf(d) };
    }
  },
  {
    key: 'week',
    label: 'This Week',
    range: () => {
      const d = new Date();
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return { from: dayOf(d), to: today() };
    }
  },
  {
    key: 'month',
    label: 'This Month',
    range: () => {
      const d = new Date();
      return { from: dayOf(new Date(d.getFullYear(), d.getMonth(), 1)), to: today() };
    }
  },
  {
    key: 'lastMonth',
    label: 'Last Month',
    range: () => {
      const d = new Date();
      return { from: dayOf(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: dayOf(new Date(d.getFullYear(), d.getMonth(), 0)) };
    }
  }
];

// Ready ranges as chips, plus From and To.
export function DateRangeBar({ from, to, onChange, children }) {
  const active = PRESETS.find((preset) => {
    const range = preset.range();
    return range.from === from && range.to === to;
  })?.key;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 3 }}>
      <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
        {PRESETS.map((preset) => (
          <Chip
            key={preset.key}
            label={preset.label}
            clickable
            color={active === preset.key ? 'primary' : 'default'}
            variant={active === preset.key ? 'filled' : 'outlined'}
            onClick={() => onChange(preset.range())}
            sx={{ fontWeight: 700 }}
          />
        ))}
      </Stack>
      <Grid container spacing={1.5} alignItems="flex-end">
        <Grid size={{ xs: 6, sm: 3 }}>
          <BarField label="From" type="date" value={from} onChange={(e) => onChange({ from: e.target.value, to })} />
        </Grid>
        <Grid size={{ xs: 6, sm: 3 }}>
          <BarField label="To" type="date" value={to} onChange={(e) => onChange({ from, to: e.target.value })} />
        </Grid>
        {children}
      </Grid>
    </Paper>
  );
}

DateRangeBar.propTypes = {
  from: PropTypes.string.isRequired,
  to: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  children: PropTypes.node
};

// The steps from opening to closing stock, with their sign and colour.
export const FLOW = [
  { key: 'opening', label: 'Opening', sign: '', color: '#475569' },
  { key: 'purchase', label: 'Purchase', sign: '+', color: '#16A34A' },
  { key: 'sale', label: 'Sale', sign: '−', color: '#2563EB' },
  { key: 'wastage', label: 'Wastage & Other', sign: '−', color: '#D97706' },
  { key: 'countDiff', label: 'Count Difference', sign: '±', color: '#7C3AED' },
  { key: 'closing', label: 'Closing', sign: '', color: '#0F766E' }
];

// Opening → purchase → sale → wastage → count → closing, as a row of cards. `format` shows one amount.
export function FlowCards({ totals, format }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, gap: 1.5 }}>
      {FLOW.map((step, index) => {
        const last = index === FLOW.length - 1;
        return (
          <Paper
            key={step.key}
            variant="outlined"
            sx={{
              p: 1.75,
              borderRadius: 3,
              position: 'relative',
              borderTop: `4px solid ${step.color}`,
              bgcolor: last ? '#F0FDFA' : '#fff'
            }}
          >
            <Stack direction="row" alignItems="center" spacing={0.5}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                {step.sign && `${step.sign} `}
                {step.label}
              </Typography>
              {!last && <ArrowForwardRoundedIcon sx={{ fontSize: 14, color: 'text.disabled', display: { xs: 'none', lg: 'block' } }} />}
            </Stack>
            <Typography sx={{ mt: 0.5, fontWeight: 800, fontSize: last ? 18 : 16, color: step.color }}>
              {format(totals[step.key])}
            </Typography>
          </Paper>
        );
      })}
    </Box>
  );
}

FlowCards.propTypes = {
  totals: PropTypes.object.isRequired,
  format: PropTypes.func.isRequired
};

// Colour of one amount in a table cell.
export const amountColor = (key, value) => {
  if (!value) return 'text.disabled';
  if (key === 'countDiff') return value < 0 ? 'error.main' : 'warning.dark';
  return FLOW.find((step) => step.key === key)?.color || 'text.primary';
};
