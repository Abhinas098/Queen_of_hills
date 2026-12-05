import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { BAR_GRADIENT } from './barParts';

export function SummaryCard({ icon: Icon, label, value, tone }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, height: '100%' }}>
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Box sx={{ width: 42, height: 42, flexShrink: 0, borderRadius: 2, bgcolor: `${tone}1A`, display: 'grid', placeItems: 'center' }}>
          <Icon sx={{ color: tone }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: { xs: 18, sm: 22 }, fontWeight: 800, lineHeight: 1.15, wordBreak: 'break-word' }}>{value}</Typography>
          <Typography variant="caption" color="text.secondary">
            {label}
          </Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

SummaryCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  tone: PropTypes.string.isRequired
};

// cards: [{ icon, label, value, tone }]
export function SummaryCards({ cards }) {
  return (
    <Grid container spacing={1.5}>
      {cards.map((card) => (
        <Grid key={card.label} size={{ xs: 6, md: 3 }}>
          <SummaryCard {...card} />
        </Grid>
      ))}
    </Grid>
  );
}

SummaryCards.propTypes = { cards: PropTypes.array.isRequired };

// Search, filter chips ([{ key, label, count }]) and the main button of a list.
export function ListToolbar({ search, onSearch, placeholder, filters, filter, onFilter, actionLabel, onAction }) {
  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <TextField
          size="small"
          placeholder={placeholder}
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon fontSize="small" />
              </InputAdornment>
            )
          }}
        />
        {onAction && (
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={onAction}
            sx={{ borderRadius: 2, px: 2.5, color: '#fff', background: BAR_GRADIENT, whiteSpace: 'nowrap' }}
          >
            {actionLabel}
          </Button>
        )}
      </Stack>
      {filters && (
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {filters.map((entry) => (
            <Chip
              key={entry.key}
              clickable
              label={`${entry.label} (${entry.count})`}
              color={filter === entry.key ? 'primary' : 'default'}
              variant={filter === entry.key ? 'filled' : 'outlined'}
              onClick={() => onFilter(entry.key)}
              sx={{ fontWeight: 700 }}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

ListToolbar.propTypes = {
  search: PropTypes.string.isRequired,
  onSearch: PropTypes.func.isRequired,
  placeholder: PropTypes.string.isRequired,
  filters: PropTypes.array,
  filter: PropTypes.string,
  onFilter: PropTypes.func,
  actionLabel: PropTypes.string,
  onAction: PropTypes.func
};

// True when any of the values contains the search text.
export const matchesSearch = (search, ...values) => values.join(' ').toLowerCase().includes(search.trim().toLowerCase());
