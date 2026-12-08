// Menu item settings for QR ordering (free choices and add-ons offered with it), absent unless the
// company has it. KOT or BOT is not chosen here: liquor and bar / drink categories go to the BOT.
import PropTypes from 'prop-types';

import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import useAuth from '../../hooks/useAuth';

const inputSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const labelSx = { fontWeight: 700, color: 'text.secondary' };

// Free choices the guest makes on this dish ("Spice level"). Priced extras are add-ons, below.
function ChoiceGroups({ groups, onChange }) {
  const patch = (index, change) => onChange(groups.map((group, i) => (i === index ? { ...group, ...change } : group)));
  return (
    <Stack spacing={1.25}>
      <Typography variant="caption" sx={labelSx}>
        Guest choices on QR ordering (free). Leave empty to offer the usual food or drink choices.
      </Typography>
      {groups.map((group, index) => (
        <Stack key={index} spacing={1} sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              fullWidth
              size="small"
              placeholder="Name, e.g. Spice level"
              value={group.name}
              onChange={(e) => patch(index, { name: e.target.value.slice(0, 40) })}
              inputProps={{ 'aria-label': 'Choice group name' }}
              sx={inputSx}
            />
            <IconButton aria-label="Remove this choice group" onClick={() => onChange(groups.filter((_, i) => i !== index))}>
              <DeleteOutlineRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Autocomplete
            multiple
            freeSolo
            autoSelect
            options={[]}
            value={group.options}
            onChange={(_, options) => patch(index, { options })}
            renderInput={(params) => <TextField {...params} size="small" placeholder="Type a choice and press Enter" sx={inputSx} />}
          />
          <Stack direction="row" flexWrap="wrap" useFlexGap spacing={2}>
            <FormControlLabel
              control={<Checkbox checked={!!group.multi} onChange={(e) => patch(index, { multi: e.target.checked })} />}
              label="Guest may pick several"
            />
            <FormControlLabel
              control={<Checkbox checked={!!group.required} onChange={(e) => patch(index, { required: e.target.checked })} />}
              label="Must pick"
            />
          </Stack>
        </Stack>
      ))}
      {groups.length < 8 && (
        <Button
          variant="outlined"
          size="small"
          onClick={() => onChange([...groups, { name: '', options: [], multi: false, required: false }])}
          sx={{ alignSelf: 'flex-start', borderRadius: 2 }}
        >
          Add a choice group
        </Button>
      )}
    </Stack>
  );
}

ChoiceGroups.propTypes = { groups: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired };

export default function MenuOrderingFields({ value, onChange, menuItems, selfId = '' }) {
  const { printConfig } = useAuth();
  const qrOrderingEnabled = !!printConfig?.qrOrderingEnabled;
  if (!qrOrderingEnabled) return null;

  const choices = (menuItems || []).filter((item) => item.id !== selfId && !item.isCombo);
  const chosen = (value.addOnItems || []).map((id) => choices.find((item) => item.id === String(id))).filter(Boolean);

  return (
    <Stack spacing={2}>
      <ChoiceGroups groups={value.qrModifiers || []} onChange={(qrModifiers) => onChange({ qrModifiers })} />
      <Stack spacing={0.75}>
        <Typography variant="caption" sx={labelSx}>
          Add-ons offered on QR ordering
        </Typography>
        <Autocomplete
          multiple
          options={choices}
          value={chosen}
          getOptionLabel={(item) => `${item.name} (₹${item.price})`}
          isOptionEqualToValue={(option, selected) => option.id === selected.id}
          onChange={(_, list) => onChange({ addOnItems: list.map((item) => item.id) })}
          renderInput={(params) => <TextField {...params} placeholder="Choose menu items" sx={inputSx} />}
        />
      </Stack>
    </Stack>
  );
}

MenuOrderingFields.propTypes = {
  value: PropTypes.shape({ addOnItems: PropTypes.array, qrModifiers: PropTypes.array }).isRequired,
  onChange: PropTypes.func.isRequired,
  menuItems: PropTypes.array,
  selfId: PropTypes.string
};
