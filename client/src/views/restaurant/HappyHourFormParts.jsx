import PropTypes from 'prop-types';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';

import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { GRADIENT } from './happyHourConstants';

const ACCENT = '#5B21B6';

// A titled card that groups one part of the offer form.
export function SectionCard({ icon: Icon, title, subtitle, children, accent = ACCENT, soft = '#F5F3FF' }) {
  return (
    <Box sx={{ bgcolor: '#fff', border: '1px solid', borderColor: 'divider', borderRadius: 3, p: { xs: 1.75, sm: 2.5 } }}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
        <Box
          sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: soft, color: accent, display: 'grid', placeItems: 'center', flexShrink: 0 }}
        >
          <Icon sx={{ fontSize: 20 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 800, lineHeight: 1.25 }}>{title}</Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Box>
      </Stack>
      <Grid container spacing={2}>
        {children}
      </Grid>
    </Box>
  );
}

SectionCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  children: PropTypes.node,
  accent: PropTypes.string,
  soft: PropTypes.string
};

// A selectable chip in the Happy Hour colour.
export function PickChip({ selected, sx, ...props }) {
  return (
    <Chip
      {...props}
      variant="outlined"
      aria-pressed={selected}
      sx={{
        height: 34,
        fontWeight: 700,
        borderRadius: '17px',
        border: '1.5px solid',
        borderColor: selected ? 'transparent' : '#E2E8F0',
        background: selected ? GRADIENT : '#fff',
        color: selected ? '#fff' : '#334155',
        '&.MuiChip-clickable:hover': { background: selected ? GRADIENT : '#F5F3FF' },
        '&.Mui-focusVisible': { outline: '2px solid #334155', outlineOffset: 2 },
        '& .MuiChip-deleteIcon, & .MuiChip-deleteIcon:hover': { color: 'rgba(255,255,255,0.85)' },
        ...sx
      }}
    />
  );
}

PickChip.propTypes = { selected: PropTypes.bool.isRequired, sx: PropTypes.object };

// One choice out of a few, each with a line explaining it.
export function ChoiceCards({ label, options, value, onChange }) {
  return (
    <Stack spacing={1} role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = selected ? CheckCircleRoundedIcon : RadioButtonUncheckedRoundedIcon;
        return (
          <ButtonBase
            key={option.value}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'flex-start',
              textAlign: 'left',
              gap: 1.25,
              width: '100%',
              p: 1.5,
              borderRadius: 2.5,
              border: '1.5px solid',
              borderColor: selected ? ACCENT : '#E2E8F0',
              bgcolor: selected ? '#F5F3FF' : '#fff',
              '&.Mui-focusVisible': { outline: '2px solid #334155', outlineOffset: 2 }
            }}
          >
            <Icon sx={{ fontSize: 20, color: selected ? ACCENT : '#94A3B8', mt: 0.1 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {option.title}
              </Typography>
              {option.help && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {option.help}
                </Typography>
              )}
            </Box>
          </ButtonBase>
        );
      })}
    </Stack>
  );
}

ChoiceCards.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, title: PropTypes.string, help: PropTypes.string })).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired
};
