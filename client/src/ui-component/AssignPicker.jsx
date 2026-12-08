import PropTypes from 'prop-types';

import Autocomplete from '@mui/material/Autocomplete';
import Checkbox from '@mui/material/Checkbox';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

// Pick several of a list (waiters for a table, tables for a waiter). `value` is a list of ids.
// `options` are { id, name, group?, note? }; options sharing a group must sit next to each other.
export default function AssignPicker({ label, options, value, onChange, placeholder, helperText, grouped = false }) {
  const selected = options.filter((option) => value.includes(option.id));

  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <Autocomplete
        multiple
        disableCloseOnSelect
        options={options}
        value={selected}
        groupBy={grouped ? (option) => option.group : undefined}
        getOptionLabel={(option) => option.name}
        isOptionEqualToValue={(option, current) => option.id === current.id}
        onChange={(_, next) => onChange(next.map((option) => option.id))}
        noOptionsText="Nothing to choose from"
        renderOption={(props, option, { selected: checked }) => {
          const { key, ...rest } = props;
          return (
            <li key={option.id || key} {...rest}>
              <Checkbox size="small" checked={checked} sx={{ mr: 1, p: 0.25 }} />
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {option.name}
              </Typography>
              {option.note ? (
                <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', pl: 1 }}>
                  {option.note}
                </Typography>
              ) : null}
            </li>
          );
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={selected.length ? '' : placeholder}
            helperText={helperText}
            // The theme tints inputs, which here shows as a grey box beside the chosen names.
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 }, '& .MuiAutocomplete-input': { background: 'transparent !important' } }}
          />
        )}
      />
    </Stack>
  );
}

AssignPicker.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.array.isRequired,
  value: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired,
  placeholder: PropTypes.string,
  helperText: PropTypes.string,
  grouped: PropTypes.bool
};
