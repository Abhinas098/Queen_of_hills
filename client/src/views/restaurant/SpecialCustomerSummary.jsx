import PropTypes from 'prop-types';

import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DateRangeRoundedIcon from '@mui/icons-material/DateRangeRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';

import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';

import { EMPTY_FILTERS } from './specialCustomerFilters';

// Each card shows a number, and pressing it filters the list to those customers.
const CARDS = [
  { key: 'total', label: 'Total Customers', hint: 'Show everyone', icon: GroupsRoundedIcon, color: '#4338CA', tint: '#EEF2FF', filters: {} },
  { key: 'today', label: 'Today', hint: 'Birthday or anniversary', icon: CakeRoundedIcon, color: '#BE185D', tint: '#FDF2F8', filters: { when: 'today' } },
  { key: 'week', label: 'Next 7 Days', hint: 'Today included', icon: DateRangeRoundedIcon, color: '#B45309', tint: '#FFFBEB', filters: { when: 'week' } },
  { key: 'used', label: 'Offers Used', hint: 'This year', icon: CheckCircleRoundedIcon, color: '#15803D', tint: '#F0FDF4', filters: { offer: 'used' } }
];

const isShowing = (filters, wanted) =>
  ['occasion', 'when', 'offer'].every((key) => filters[key] === (wanted[key] ?? EMPTY_FILTERS[key]));

export default function SpecialCustomerSummary({ summary, filters, onSelect }) {
  return (
    <Grid container spacing={1.5}>
      {CARDS.map(({ key, label, hint, icon: Icon, color, tint, filters: wanted }) => {
        const selected = isShowing(filters, wanted);
        return (
          <Grid key={key} size={{ xs: 6, md: 3 }}>
            <ButtonBase
              onClick={() => onSelect({ ...EMPTY_FILTERS, ...wanted })}
              aria-pressed={selected}
              aria-label={`${label}: ${summary[key]}`}
              sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start',
                textAlign: 'left',
                gap: { xs: 1, sm: 1.75 },
                p: { xs: 1.25, sm: 2 },
                borderRadius: 3,
                bgcolor: tint,
                border: '1.5px solid',
                borderColor: selected ? color : 'transparent',
                boxShadow: selected ? `0 6px 16px ${color}22` : 'none',
                transition: 'border-color 0.15s, box-shadow 0.15s, transform 0.15s',
                '&:hover': { borderColor: color, transform: 'translateY(-1px)' },
                '&.Mui-focusVisible': { outline: `2px solid ${color}`, outlineOffset: 2 }
              }}
            >
              <Box
                sx={{
                  width: { xs: 36, sm: 48 },
                  height: { xs: 36, sm: 48 },
                  borderRadius: 2.5,
                  bgcolor: color,
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <Icon sx={{ fontSize: { xs: 20, sm: 26 } }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: { xs: 22, sm: 28 }, lineHeight: 1.1, fontWeight: 800, color }}>{summary[key]}</Typography>
                <Typography sx={{ fontSize: { xs: 12, sm: 13 }, fontWeight: 800, color: '#1E293B', lineHeight: 1.3 }}>{label}</Typography>
                <Typography sx={{ fontSize: 11, color: '#64748B', display: { xs: 'none', sm: 'block' } }}>{hint}</Typography>
              </Box>
            </ButtonBase>
          </Grid>
        );
      })}
    </Grid>
  );
}

SpecialCustomerSummary.propTypes = {
  summary: PropTypes.object.isRequired,
  filters: PropTypes.object.isRequired,
  onSelect: PropTypes.func.isRequired
};
