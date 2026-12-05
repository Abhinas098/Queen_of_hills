import PropTypes from 'prop-types';

import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';

import { EMPTY_FILTERS } from './specialCustomerFilters';
import { Field, MONTHS, SelectField, fieldSx } from './specialCustomerParts';

const options = (pairs) => pairs.map(([value, label]) => ({ value, label }));

const OCCASIONS = options([['all', 'All'], ['birthday', 'Birthday'], ['anniversary', 'Anniversary']]);
const WHEN = options([
  ['all', 'Any date'],
  ['today', 'Today'],
  ['week', 'Next 7 days'],
  ['month30', 'Next 30 days'],
  ['pick-month', 'A month'],
  ['range', 'Date range']
]);
const OFFERS = options([
  ['all', 'All'],
  ['available', 'Can use it now'],
  ['used', 'Used this year'],
  ['no-offer', 'No offer set']
]);

export default function SpecialCustomerFilterBar({ filters, search, onSearch, onChange, onClear }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const active = Boolean(search) || ['occasion', 'when', 'offer'].some((key) => filters[key] !== EMPTY_FILTERS[key]);
  const dateField = (key, label) => (
    <Field label={label} size={{ xs: 6, sm: 4, md: 2 }}>
      <TextField
        fullWidth
        size="small"
        type="date"
        value={filters[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        inputProps={{ 'aria-label': label }}
        sx={fieldSx}
      />
    </Field>
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Grid container spacing={1.5} alignItems="flex-end">
        <Field label="Search" size={{ xs: 12, md: 4 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Name or phone"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            inputProps={{ 'aria-label': 'Search customers' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon fontSize="small" />
                </InputAdornment>
              )
            }}
            sx={fieldSx}
          />
        </Field>
        <Field label="Occasion" size={{ xs: 12, sm: 4, md: 2 }}>
          <SelectField value={filters.occasion} onChange={(occasion) => set({ occasion })} options={OCCASIONS} />
        </Field>
        <Field label="Date" size={{ xs: 12, sm: 4, md: 2 }}>
          <SelectField value={filters.when} onChange={(when) => set({ when })} options={WHEN} />
        </Field>
        {filters.when === 'pick-month' && (
          <Field label="Month" size={{ xs: 12, sm: 4, md: 2 }}>
            <SelectField value={filters.month} onChange={(month) => set({ month })} options={MONTHS.map((label, i) => ({ value: i + 1, label }))} />
          </Field>
        )}
        {filters.when === 'range' && (
          <>
            {dateField('from', 'From Date')}
            {dateField('to', 'To Date')}
          </>
        )}
        <Field label="Offer" size={{ xs: 12, sm: 4, md: 2 }}>
          <SelectField value={filters.offer} onChange={(offer) => set({ offer })} options={OFFERS} />
        </Field>
        {active && (
          <Grid size={{ xs: 12, sm: 4, md: 2 }}>
            <Button fullWidth variant="outlined" color="secondary" startIcon={<ClearRoundedIcon />} onClick={onClear} sx={{ height: 40, borderRadius: 2 }}>
              Clear
            </Button>
          </Grid>
        )}
      </Grid>
    </Paper>
  );
}

SpecialCustomerFilterBar.propTypes = {
  filters: PropTypes.object.isRequired,
  search: PropTypes.string.isRequired,
  onSearch: PropTypes.func.isRequired,
  onChange: PropTypes.func.isRequired,
  onClear: PropTypes.func.isRequired
};
