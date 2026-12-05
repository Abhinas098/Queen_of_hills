import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';

import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { variantKey, variantsOf } from './happyHourConstants';

const INPUT_SX = {
  '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 },
  '& .MuiAutocomplete-input': { backgroundColor: 'transparent !important' }
};
const money = (value) => `₹${Number(value || 0).toFixed(2)}`;
const isBar = (item) =>
  String(item.category || '')
    .toLowerCase()
    .includes('bar');
const idOf = (item) => String(item._id || item.id);

// The items of a combo. rows: [{ menuItem, rateLabel, quantity }]. The server checks the same rules
// when saving.
export default function MenuComboItems({ rows, menuItems, selfId, foodFilter, onChange }) {
  // Combos, bar and liquor items, and the item being edited cannot be part of a combo.
  const allowed = menuItems
    .filter((item) => !item.isCombo && !item.isLiquor && !isBar(item) && item.stockGroup?.taxType !== 'VAT' && idOf(item) !== selfId)
    .map((item) => ({ ...item, _id: idOf(item) }));
  const choices = variantsOf(allowed);
  const choiceFor = (row) => choices.find((choice) => choice.key === variantKey(row.menuItem, row.rateLabel));
  const chosen = new Set(rows.map((row) => variantKey(row.menuItem, row.rateLabel)));
  const isVegChoice = (choice) =>
    allowed.find((item) => item._id === choice.key.slice(0, choice.key.indexOf('|')))?.dietaryType === 'veg';
  // The filter limits only what can be added; rows already chosen stay.
  const addable = choices.filter(
    (choice) => !chosen.has(choice.key) && (foodFilter === 'all' || isVegChoice(choice) === (foodFilter === 'veg'))
  );

  const addChoice = (choice) => {
    const separator = choice.key.indexOf('|');
    const row = { menuItem: choice.key.slice(0, separator), rateLabel: choice.key.slice(separator + 1), quantity: '1' };
    onChange([...rows, row]);
  };
  const setQuantity = (index, quantity) => onChange(rows.map((row, i) => (i === index ? { ...row, quantity } : row)));
  const step = (index, by) => setQuantity(index, String(Math.max(1, (Number(rows[index].quantity) || 0) + by)));

  return (
        <Stack spacing={1.5}>
          <Stack spacing={0.75}>
            {/* Used only to add: the chosen items are the rows below. */}
            <Autocomplete
              value={null}
              blurOnSelect
              clearOnBlur
              options={addable}
              noOptionsText={foodFilter === 'all' ? 'No items' : `No ${foodFilter} items`}
              renderOption={({ key, ...props }, choice) => (
                <Box component="li" key={key} {...props} sx={{ gap: 1 }}>
                  <Box
                    sx={{ width: 9, height: 9, borderRadius: '50%', flexShrink: 0, bgcolor: isVegChoice(choice) ? '#16A34A' : '#DC2626' }}
                  />
                  {choice.name} {money(choice.price)}
                </Box>
              )}
              onChange={(_, choice) => choice && addChoice(choice)}
              getOptionKey={(choice) => choice.key}
              getOptionLabel={(choice) => `${choice.name} ${money(choice.price)}`}
              renderInput={(params) => (
                <TextField
                  {...params}
                  size="small"
                  placeholder="Search an item to add"
                  sx={INPUT_SX}
                  inputProps={{ ...params.inputProps, 'aria-label': 'Add combo item' }}
                />
              )}
            />
          </Stack>

          {!rows.length && (
            <Box sx={{ p: 2.5, textAlign: 'center', borderRadius: 2.5, border: '1.5px dashed #FDBA74', bgcolor: '#FFF7ED' }}>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#9A3412' }}>
                No items added yet
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Search above and add at least 2 units.
              </Typography>
            </Box>
          )}

          {rows.map((row, index) => {
            const choice = choiceFor(row);
            const name = choice?.name || 'Item that cannot be in a combo';
            const lineTotal = (Number(choice?.price) || 0) * (Number(row.quantity) || 0);
            return (
              <Box
                key={variantKey(row.menuItem, row.rateLabel)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                  p: 1.25,
                  borderRadius: 2.5,
                  border: '1px solid',
                  borderColor: choice ? '#E2E8F0' : 'error.light',
                  bgcolor: '#fff'
                }}
              >
                <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, wordBreak: 'break-word' }}>
                    {name}
                  </Typography>
                  <Typography variant="caption" color={choice ? 'text.secondary' : 'error'}>
                    {choice ? `${money(choice.price)} each` : 'Remove it to save'}
                  </Typography>
                </Box>

                <Stack direction="row" alignItems="center" sx={{ border: '1px solid #FED7AA', borderRadius: 2, bgcolor: '#FFF7ED' }}>
                  <IconButton size="small" onClick={() => step(index, -1)} disabled={Number(row.quantity) <= 1} aria-label={`Less ${name}`}>
                    <RemoveRoundedIcon fontSize="small" />
                  </IconButton>
                  <InputBase
                    value={row.quantity}
                    onChange={(e) => setQuantity(index, e.target.value.replace(/\D/g, ''))}
                    sx={{ width: 34, '& input': { textAlign: 'center', fontWeight: 800, p: 0, background: 'transparent' } }}
                    inputProps={{ inputMode: 'numeric', 'aria-label': `Quantity of ${name}` }}
                  />
                  <IconButton size="small" onClick={() => step(index, 1)} aria-label={`More ${name}`}>
                    <AddRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>

                <Typography variant="body2" sx={{ fontWeight: 800, minWidth: 68, textAlign: 'right' }}>
                  {money(lineTotal)}
                </Typography>
                <IconButton size="small" onClick={() => onChange(rows.filter((_, i) => i !== index))} aria-label={`Remove ${name}`}>
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Box>
            );
          })}
        </Stack>
  );
}

MenuComboItems.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.shape({ menuItem: PropTypes.string, rateLabel: PropTypes.string, quantity: PropTypes.string })).isRequired,
  menuItems: PropTypes.array.isRequired,
  selfId: PropTypes.string,
  foodFilter: PropTypes.oneOf(['all', 'veg', 'non-veg']).isRequired,
  onChange: PropTypes.func.isRequired
};
