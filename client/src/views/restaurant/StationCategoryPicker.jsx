import PropTypes from 'prop-types';

import Autocomplete from '@mui/material/Autocomplete';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

const idOf = (value) => String(value?._id || value?.id || value || '');

// Menu categories whose items belong to a station. A category held by another station cannot be picked.
export default function StationCategoryPicker({ value, onChange, categories, stations, stationId = '', savedCategories = [], menuItems }) {
  const owners = new Map(
    stations
      .filter((station) => idOf(station) !== stationId)
      .flatMap((station) => (station.categories || []).map((category) => [category, station.name]))
  );
  const labelOf = (id) => categories.find((category) => category.id === id)?.label || id;

  // Items that saving will change: those of newly picked categories not already on this station.
  const added = value.filter((id) => !savedCategories.includes(id));
  const moving = menuItems.filter((item) => added.includes(item.category) && (!stationId || idOf(item.kotStation) !== stationId)).length;
  const removed = savedCategories.filter((id) => !value.includes(id));
  const leaving = menuItems.filter((item) => removed.includes(item.category) && idOf(item.kotStation) === stationId).length;

  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        Categories in this station
      </Typography>
      <Autocomplete
        multiple
        size="small"
        disableCloseOnSelect
        options={categories.map((category) => category.id)}
        value={value}
        onChange={(event, next) => onChange(next)}
        getOptionLabel={labelOf}
        getOptionDisabled={(id) => owners.has(id)}
        renderOption={({ key, ...props }, id) => (
          <li key={key} {...props}>
            {labelOf(id)}
            {owners.has(id) ? ` (in ${owners.get(id)})` : ''}
          </li>
        )}
        renderInput={(params) => (
          <TextField {...params} placeholder="Select categories" sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
        )}
      />
      {moving > 0 && (
        <Typography variant="caption" sx={{ color: 'warning.dark', fontWeight: 600 }}>
          On save, {moving} item(s) will move to this station.
        </Typography>
      )}
      {leaving > 0 && (
        <Typography variant="caption" sx={{ color: 'warning.dark', fontWeight: 600 }}>
          On save, {leaving} item(s) will have no station.
        </Typography>
      )}
    </Stack>
  );
}

StationCategoryPicker.propTypes = {
  value: PropTypes.arrayOf(PropTypes.string).isRequired,
  onChange: PropTypes.func.isRequired,
  categories: PropTypes.array.isRequired,
  stations: PropTypes.array.isRequired,
  stationId: PropTypes.string,
  savedCategories: PropTypes.arrayOf(PropTypes.string),
  menuItems: PropTypes.array.isRequired
};
