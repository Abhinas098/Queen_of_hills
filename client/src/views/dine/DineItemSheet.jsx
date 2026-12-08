import { useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import { assetUrl } from '../../api/qrDine';
import { money, unitPriceOf } from './dineUtils';
import { cardSx, Heading, sheetPaper, Stepper, VegMark } from './DineParts';

function Option({ control: Control, name, price, checked, onClick }) {
  return (
    <ButtonBase onClick={onClick} sx={{ width: '100%', justifyContent: 'flex-start', textAlign: 'left', px: 0.75, py: 0.25 }}>
      <Control checked={checked} tabIndex={-1} />
      <Typography sx={{ flex: 1, fontWeight: checked ? 700 : 500 }}>{name}</Typography>
      {price && <Typography sx={{ pr: 1, color: 'text.secondary', fontWeight: 600 }}>{price}</Typography>}
    </ButtonBase>
  );
}

Option.propTypes = { control: PropTypes.elementType, name: PropTypes.string, price: PropTypes.string, checked: PropTypes.bool, onClick: PropTypes.func };

function Group({ title, note, children }) {
  return (
    <Box sx={{ ...cardSx, p: 1.5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ px: 0.5, mb: 0.5 }}>
        <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
        <Typography variant="caption" color="text.secondary">
          {note}
        </Typography>
      </Stack>
      {children}
    </Box>
  );
}

Group.propTypes = { title: PropTypes.string, note: PropTypes.string, children: PropTypes.node };

export default function DineItemSheet({ item, canOrder, hidePrices, onClose, onAdd }) {
  const [rateLabel, setRateLabel] = useState(item.price > 0 ? '' : item.choices[0]?.label || '');
  const [addOns, setAddOns] = useState([]);
  const [picks, setPicks] = useState([]);
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);

  const each = unitPriceOf(item, rateLabel) + item.addOns.filter((a) => addOns.includes(a.id)).reduce((sum, a) => sum + a.price, 0);
  const toggle = (id) => setAddOns((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const choices = [...(item.price > 0 ? [{ label: '', price: item.price }] : []), ...item.choices];
  const price = (value) => (hidePrices ? '' : value);
  const groups = item.modifiers || [];
  const isPicked = (group, option) => picks.some((p) => p.group === group && p.option === option);
  // Tapping a chosen one takes it off; a single-choice group keeps only the latest.
  const pick = (group, option) =>
    setPicks((list) => {
      const without = list.filter((p) => !(p.group === group.name && (!group.multi || p.option === option)));
      return list.some((p) => p.group === group.name && p.option === option) ? without : [...without, { group: group.name, option }];
    });
  const missing = groups.find((group) => group.required && !picks.some((p) => p.group === group.name));

  return (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: sheetPaper }}>
      <IconButton aria-label="Close" onClick={onClose} sx={{ position: 'absolute', zIndex: 1, top: 12, right: 12, bgcolor: '#fff', boxShadow: 2, '&:hover': { bgcolor: '#fff' } }}>
        <CloseRoundedIcon />
      </IconButton>
      <Box sx={{ overflowY: 'auto' }}>
        {item.image && <Box component="img" src={assetUrl(item.image)} alt={item.name} sx={{ width: '100%', height: 240, objectFit: 'cover', display: 'block' }} />}
        <Stack spacing={2} sx={{ p: 2.5, pt: item.image ? 2.5 : 3 }}>
          <Box sx={{ pr: item.image ? 0 : 6 }}>
            <VegMark veg={item.veg} />
            <Heading sx={{ fontSize: 26, mt: 1 }}>{item.name}</Heading>
            {!hidePrices && <Typography sx={{ fontWeight: 800, fontSize: 18, mt: 0.5 }}>{money(each)}</Typography>}
            {item.description && (
              <Typography color="text.secondary" sx={{ mt: 0.75 }}>
                {item.description}
              </Typography>
            )}
            {item.prepTime && (
              <Typography variant="caption" color="text.secondary">
                Ready in about {item.prepTime}
              </Typography>
            )}
          </Box>

          {item.choices.length > 0 && (
            <Group title="Choose one" note="Required">
              {choices.map((choice) => (
                <Option
                  key={choice.label || 'regular'}
                  control={Radio}
                  name={choice.label || 'Regular'}
                  price={price(money(choice.price))}
                  checked={rateLabel === choice.label}
                  onClick={() => setRateLabel(choice.label)}
                />
              ))}
            </Group>
          )}

          {item.addOns.length > 0 && (
            <Group title="Add-ons" note="Optional">
              {item.addOns.map((addOn) => (
                <Option
                  key={addOn.id}
                  control={Checkbox}
                  name={addOn.name}
                  price={price(`+ ${money(addOn.price)}`)}
                  checked={addOns.includes(addOn.id)}
                  onClick={() => toggle(addOn.id)}
                />
              ))}
            </Group>
          )}

          {groups.map((group) => (
            <Group key={group.name} title={group.name} note={group.required ? 'Required' : group.multi ? 'Choose any' : 'Choose one'}>
              <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ px: 0.5, pt: 0.5, pb: 0.25 }}>
                {group.options.map((option) => (
                  <Chip
                    key={option}
                    label={option}
                    aria-pressed={isPicked(group.name, option)}
                    color={isPicked(group.name, option) ? 'primary' : 'default'}
                    variant={isPicked(group.name, option) ? 'filled' : 'outlined'}
                    onClick={() => pick(group, option)}
                    sx={{ height: 36, borderRadius: '12px', fontWeight: 700 }}
                  />
                ))}
              </Stack>
            </Group>
          ))}

          <Stack spacing={0.75}>
            <Typography sx={{ fontWeight: 800 }}>Note for the kitchen</Typography>
            <TextField
              fullWidth
              multiline
              minRows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 120))}
              placeholder="Less spicy, no onion…"
              slotProps={{ htmlInput: { 'aria-label': 'Note for the kitchen' } }}
            />
          </Stack>
        </Stack>
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ p: 2, bgcolor: 'background.paper', boxShadow: '0 -6px 20px rgba(40,30,15,0.07)' }}>
        <Stepper quantity={quantity} name={item.name} onChange={(n) => setQuantity(Math.max(1, n))} />
        <Button fullWidth size="large" variant="contained" disabled={!canOrder || Boolean(missing)} onClick={() => onAdd({ itemId: item.id, rateLabel, addOns, modifiers: picks, notes: notes.trim(), quantity })}>
          {!canOrder ? 'Ordering is closed' : missing ? `Choose ${missing.name}` : hidePrices ? 'Add to order' : `Add · ${money(each * quantity)}`}
        </Button>
      </Stack>
    </Drawer>
  );
}

DineItemSheet.propTypes = {
  item: PropTypes.object.isRequired,
  canOrder: PropTypes.bool,
  hidePrices: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onAdd: PropTypes.func.isRequired
};
