import PropTypes from 'prop-types';
import { useState } from 'react';

import LocalOfferRoundedIcon from '@mui/icons-material/LocalOfferRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';

import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { ChoiceCards, PickChip, SectionCard } from './HappyHourFormParts';
import HappyHourBuyGroups from './HappyHourBuyGroups';
import HappyHourSpecialPrices from './HappyHourSpecialPrices';
import { OFFER_TYPES, TIMING_HELP, itemIdOf, sizeChoicesOf, variantsOf } from './happyHourConstants';

const INPUT_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function Label({ children }) {
  return (
    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
      {children}
    </Typography>
  );
}

Label.propTypes = { children: PropTypes.node };

function NumberField({ label, value, onChange, ...props }) {
  return (
    <Stack spacing={0.75}>
      <Label>{label}</Label>
      <TextField
        fullWidth
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        sx={INPUT_SX}
        inputProps={{ 'aria-label': label, min: 0, ...props }}
      />
    </Stack>
  );
}

NumberField.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

// The "All ..." row of a picker. It is never part of the value: choosing it selects every option.
const SELECT_ALL = { selectAll: true };

// allLabel adds a row that selects everything on the list right now; later additions are not included.
// The chips sit under the search box, not inside it. hideSelected is for a caller that already lists
// the selection itself.
function MultiPicker({ label, placeholder, options, value, onChange, getKey, getLabel, allLabel, hideSelected }) {
  const offerAll = Boolean(allLabel) && value.length < options.length;
  const keyOf = (option) => (option.selectAll ? 'select-all' : getKey(option));
  const labelOf = (option) => (option.selectAll ? allLabel : getLabel(option));

  // Keeps selected values that are no longer on the list, such as a deleted menu item.
  const selectAll = () => {
    const selected = new Set(value.map(getKey));
    onChange([...value, ...options.filter((option) => !selected.has(getKey(option)))]);
  };

  return (
    <Stack spacing={0.75}>
      <Label>{label}</Label>
      <Autocomplete
        multiple
        disableCloseOnSelect
        filterSelectedOptions
        renderValue={() => null}
        options={offerAll ? [SELECT_ALL, ...options] : options}
        value={value}
        onChange={(_, next) => (next.some((option) => option.selectAll) ? selectAll() : onChange(next))}
        getOptionKey={keyOf}
        getOptionLabel={labelOf}
        isOptionEqualToValue={(a, b) => keyOf(a) === keyOf(b)}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={value.length ? `${value.length} selected — search to add more` : placeholder}
            sx={INPUT_SX}
            inputProps={{ ...params.inputProps, 'aria-label': label }}
          />
        )}
      />
      {!hideSelected && value.length > 0 && (
        // Many chips scroll here instead of stretching the dialog.
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} sx={{ maxHeight: 150, overflowY: 'auto', py: 0.25 }}>
          {value.map((option) => (
            <Chip
              key={getKey(option)}
              size="small"
              label={getLabel(option)}
              onDelete={() => onChange(value.filter((other) => getKey(other) !== getKey(option)))}
              sx={{ maxWidth: '100%', fontWeight: 600 }}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

MultiPicker.propTypes = {
  label: PropTypes.string.isRequired,
  placeholder: PropTypes.string,
  options: PropTypes.array.isRequired,
  value: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired,
  getKey: PropTypes.func.isRequired,
  getLabel: PropTypes.func.isRequired,
  allLabel: PropTypes.string,
  hideSelected: PropTypes.bool
};

const TIMING_CHOICES = [
  { value: 'kot', title: 'By order time', help: TIMING_HELP.kot.replace('Both off: an', 'An') },
  { value: 'open-table', title: 'Open table keeps the offer', help: TIMING_HELP['open-table'] },
  { value: 'bill-time', title: 'Decide by bill time', help: TIMING_HELP['bill-time'] }
];

const BILL_CHOICES = [
  { value: 'print', title: 'First bill print', help: 'The price stays after that.' },
  { value: 'payment', title: 'Time of payment', help: 'Checked again when the bill is paid.' }
];

// The settings of one chosen offer type, under its name.
function TypeSection({ title, children }) {
  return (
    <Grid size={{ xs: 12 }}>
      <Box sx={{ border: '1.5px solid', borderColor: 'primary.light', borderRadius: 3, p: { xs: 1.5, sm: 2 } }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 1 }}>
          {title}
        </Typography>
        <Grid container spacing={2}>
          {children}
        </Grid>
      </Box>
    </Grid>
  );
}

TypeSection.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node };

// Every part of the offer that picks items: the % Off and Special Price types, and each Buy X Get Y
// group. An item belongs to only one of them.
const slotsIn = (form) =>
  form.offerTypes.flatMap((type) =>
    type === 'buy-get' ? form.buyGroups.map((group) => ({ key: group.id, type, group })) : [{ key: type, type }]
  );

const categoriesOf = (form, slot) => {
  if (slot.type === 'special-price') return [];
  return slot.type === 'percent' ? form.percentCategories : slot.group.categories;
};

// Ids of the menu items one slot covers, by item, size or category.
function coveredIds(form, slot, menuItems) {
  if (slot.type === 'special-price') return new Set(form.variantKeys.map((key) => key.slice(0, key.indexOf('|'))));

  const ids = (slot.type === 'percent' ? form.percentItemIds : slot.group.itemIds).map(itemIdOf);
  const categories = categoriesOf(form, slot);
  return new Set([...ids, ...menuItems.filter((item) => categories.includes(item.category)).map((item) => item._id)]);
}

// What the other slots already cover. An item belongs to the one that picked it first, so it is not
// offered to the others.
function takenByOthers(form, key, menuItems) {
  return new Set(
    slotsIn(form)
      .filter((slot) => slot.key !== key)
      .flatMap((slot) => [...coveredIds(form, slot, menuItems)])
  );
}

// What one slot has of one item: ALL_SIZES, or the "id|rateLabel" keys of the sizes it picked.
const ALL_SIZES = 'all';

function sizesHeld(form, slot, item) {
  if (slot.type === 'special-price') return form.variantKeys.filter((key) => itemIdOf(key) === item._id);
  const ids = slot.type === 'percent' ? form.percentItemIds : slot.group.itemIds;
  if (ids.includes(item._id) || categoriesOf(form, slot).includes(item.category)) return ALL_SIZES;
  return ids.filter((key) => itemIdOf(key) === item._id);
}

// Whether a slot other than `key` already has this size ("id|rateLabel"). A key without a size means
// an item that has only one.
function isSizeTaken(form, key, menuItems, sizeKey) {
  const item = menuItems.find((m) => m._id === itemIdOf(sizeKey));
  if (!item) return false;
  return slotsIn(form)
    .filter((slot) => slot.key !== key)
    .some((slot) => {
      const held = sizesHeld(form, slot, item);
      if (held === ALL_SIZES) return true;
      return sizeKey.includes('|') ? held.includes(sizeKey) : held.length > 0;
    });
}

// Names of items with a size in more than one slot. The pickers prevent this; offers saved earlier,
// or menu items that changed category since, can still have it.
export function overlappingItems(form, menuItems) {
  return menuItems
    .filter((item) => {
      const holders = slotsIn(form)
        .map((slot) => sizesHeld(form, slot, item))
        .filter((held) => held.length > 0);
      if (holders.length < 2) return false;
      if (holders.includes(ALL_SIZES)) return true;
      const keys = holders.flat();
      return new Set(keys).size !== keys.length;
    })
    .map((item) => item.name);
}

// Channels, menu targets, offer type and the timing rule of one Happy Hour offer.
export default function HappyHourOfferRules({ form, update, channels, categories, menuItems, timingModes, savedTimingMode }) {
  const timingChoices = TIMING_CHOICES.filter((choice) => timingModes.includes(choice.value));
  const savedRuleOff = Boolean(savedTimingMode) && !timingModes.includes(savedTimingMode);
  const findCategory = (slug) => categories.find((c) => c.slug === slug) || { slug, label: slug };
  const has = (type) => form.offerTypes.includes(type);
  const variants = has('special-price') ? variantsOf(menuItems) : [];
  const findVariant = (key) => variants.find((v) => v.key === key) || { key, name: 'Item or size no longer on the menu' };

  const allTypes = OFFER_TYPES.every(({ value }) => has(value));
  // One chosen type's box is on screen at a time. Looking at a type never turns it off.
  const [viewType, setViewType] = useState('');
  const shownType = has(viewType) ? viewType : form.offerTypes[0];

  // Kept in the order of OFFER_TYPES, so the chips and boxes do not move around.
  const setTypes = (isOn) => update({ offerTypes: OFFER_TYPES.map(({ value }) => value).filter(isOn) });
  const showType = (type) => {
    setViewType(type);
    if (!has(type)) setTypes((value) => value === type || has(value));
  };
  const removeType = (type) => setTypes((value) => value !== type && has(value));
  const overlaps = overlappingItems(form, menuItems);

  // A category is left out when another slot has it, or has any item in it.
  const openCategories = (key) => {
    const taken = takenByOthers(form, key, menuItems);
    const otherCategories = slotsIn(form)
      .filter((slot) => slot.key !== key)
      .flatMap((slot) => categoriesOf(form, slot));
    return categories.filter(
      (c) => !otherCategories.includes(c.slug) && !menuItems.some((item) => item.category === c.slug && taken.has(item._id))
    );
  };
  const openVariants = () => variants.filter((v) => !isSizeTaken(form, 'special-price', menuItems, v.key));

  // % Off and Buy X Get Y pick each size of an item separately.
  const sizeChoices = sizeChoicesOf(menuItems);
  // A saved key without a size, on an item that has sizes, covers all of them.
  const findSizeChoice = (key) => {
    const found = sizeChoices.find((choice) => choice.key === key);
    if (found) return found;
    const item = menuItems.find((m) => m._id === key);
    return item
      ? { key, name: `${item.name} — All sizes`, categoryLabel: item.categoryLabel }
      : { key, name: 'Item or size no longer on the menu' };
  };
  const openSizeChoices = (key, selected) =>
    sizeChoices.filter((choice) => !isSizeTaken(form, key, menuItems, choice.key) && !selected.includes(itemIdOf(choice.key)));
  const itemLabel = (m) => (m.categoryLabel ? `${m.name} (${m.categoryLabel})` : m.name);

  const sizePicker = (key, selected) => ({
    options: openSizeChoices(key, selected),
    value: selected.map(findSizeChoice),
    getKey: (choice) => choice.key,
    getLabel: itemLabel
  });

  // Category and item pickers of one slot.
  const targetPickers = (key, selected, onCategories, onItems) => {
    const picker = sizePicker(key, selected.itemIds);
    return (
      <>
        <Grid size={{ xs: 12 }}>
          <MultiPicker
            label="Categories"
            placeholder="Select whole categories"
            allLabel="All Categories"
            options={openCategories(key)}
            value={selected.categories.map(findCategory)}
            onChange={(next) => onCategories(next.map((c) => c.slug))}
            getKey={(c) => c.slug}
            getLabel={(c) => c.label}
          />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <MultiPicker
            label="Individual Items"
            placeholder="Search menu items"
            allLabel="All Items"
            {...picker}
            onChange={(next) => onItems(next.map(picker.getKey))}
          />
        </Grid>
      </>
    );
  };

  const allChannels = channels.every(({ key }) => form.channels.includes(key));
  const toggleAllChannels = () => update({ channels: allChannels ? [] : channels.map(({ key }) => key) });

  const toggleChannel = (key) =>
    update({ channels: form.channels.includes(key) ? form.channels.filter((c) => c !== key) : [...form.channels, key] });

  return (
    <>
      <SectionCard icon={StorefrontRoundedIcon} title="Applies To *" subtitle="The kinds of order that get this offer">
        <Grid size={{ xs: 12 }}>
          <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75}>
            <PickChip label="All" selected={allChannels} onClick={toggleAllChannels} />
            {channels.map(({ key, name }) => (
              <PickChip key={key} label={name} selected={form.channels.includes(key)} onClick={() => toggleChannel(key)} />
            ))}
          </Stack>
        </Grid>
      </SectionCard>

      <SectionCard icon={LocalOfferRoundedIcon} title="Offer Type *" subtitle="Choose one or more">
        <Grid size={{ xs: 12 }}>
          <Stack spacing={1}>
            <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1.25}>
              <PickChip label="All" selected={allTypes} onClick={() => setTypes(() => true)} />
              {OFFER_TYPES.map(({ value, label }) => (
                <PickChip
                  key={value}
                  label={label}
                  selected={has(value)}
                  onClick={() => showType(value)}
                  onDelete={has(value) ? () => removeType(value) : undefined}
                  // The ring marks the type whose box is shown below.
                  sx={value === shownType ? { boxShadow: '0 0 0 2px #fff, 0 0 0 4px #334155' } : undefined}
                />
              ))}
            </Stack>
            {form.offerTypes.length > 0 && (
              <Typography variant="caption" color="text.secondary">
                Click a type to see its settings. Press ✕ to turn it off.
              </Typography>
            )}
          </Stack>
        </Grid>

        {shownType === 'percent' && (
          <TypeSection title="% Off">
            <Grid size={{ xs: 12, sm: 6 }}>
              <NumberField label="Discount % *" value={form.percent} onChange={(percent) => update({ percent })} max={100} />
            </Grid>
            {targetPickers(
              'percent',
              { categories: form.percentCategories, itemIds: form.percentItemIds },
              (percentCategories) => update({ percentCategories }),
              (percentItemIds) => update({ percentItemIds })
            )}
          </TypeSection>
        )}

        {shownType === 'special-price' && (
          <TypeSection title="Special Price">
            <Grid size={{ xs: 12 }}>
              {/* Every choice needs its own price, so there is no "all" here. */}
              <MultiPicker
                label="Items *"
                hideSelected
                placeholder="Search menu items"
                options={openVariants()}
                value={form.variantKeys.map(findVariant)}
                onChange={(next) => update({ variantKeys: next.map((v) => v.key) })}
                getKey={(v) => v.key}
                getLabel={(v) =>
                  [v.name, v.categoryLabel && `(${v.categoryLabel})`, v.price !== undefined && `₹${v.price}`].filter(Boolean).join(' ')
                }
              />
            </Grid>
            {form.variantKeys.length > 0 && (
              <Grid size={{ xs: 12 }}>
                <HappyHourSpecialPrices
                  items={form.variantKeys.map(findVariant)}
                  prices={form.specialPrices}
                  onChange={(key, price) => update({ specialPrices: { ...form.specialPrices, [key]: price } })}
                  onRemove={(key) => update({ variantKeys: form.variantKeys.filter((other) => other !== key) })}
                />
              </Grid>
            )}
          </TypeSection>
        )}

        {shownType === 'buy-get' && (
          <TypeSection title="Buy X Get Y">
            <Grid size={{ xs: 12 }}>
              <Typography variant="caption" color="text.secondary">
                The free units are the same item as the bought ones, and units ordered at different times on a table count together. Staff
                add each free unit with the Add Free button; units added any other way are charged. With the bill-time rule, free units are
                counted automatically from the units ordered. Add a group for each different rule, such as Buy 1 Get 1 for coffee and Buy 2
                Get 1 for pizza.
              </Typography>
            </Grid>
            <HappyHourBuyGroups
              groups={form.buyGroups}
              onChange={(buyGroups) => update({ buyGroups })}
              renderPickers={(group, patch) =>
                targetPickers(
                  group.id,
                  group,
                  (categoriesNext) => patch({ categories: categoriesNext }),
                  (itemIds) => patch({ itemIds })
                )
              }
            />
          </TypeSection>
        )}

        {overlaps.length > 0 && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="error">
              The same size can be in only one place. Remove it from all but one to save: {overlaps.slice(0, 5).join(', ')}
              {overlaps.length > 5 ? '…' : ''}
            </Alert>
          </Grid>
        )}
      </SectionCard>

      <SectionCard icon={ScheduleRoundedIcon} title="Time Rule" subtitle="Which moment must fall inside the offer time">
        <Grid size={{ xs: 12 }}>
          {savedRuleOff && (
            <Alert severity="info" sx={{ mb: 1.5 }}>
              This offer used &quot;{TIMING_CHOICES.find((c) => c.value === savedTimingMode)?.title}&quot;, which is now turned off. Saving
              will change its Time Rule to the one selected below.
            </Alert>
          )}
          <ChoiceCards
            label="Time Rule"
            options={timingChoices}
            value={form.timingMode}
            onChange={(timingMode) => update({ timingMode })}
          />
        </Grid>
        {form.timingMode === 'bill-time' && (
          <Grid size={{ xs: 12 }}>
            <Stack spacing={0.75} sx={{ pl: 1.5, borderLeft: '3px solid', borderColor: 'divider' }}>
              <Label>Which Moment Counts As The Bill</Label>
              <ChoiceCards
                label="Which Moment Counts As The Bill"
                options={BILL_CHOICES}
                value={form.billTimeAt}
                onChange={(billTimeAt) => update({ billTimeAt })}
              />
            </Stack>
          </Grid>
        )}
      </SectionCard>
    </>
  );
}

HappyHourOfferRules.propTypes = {
  timingModes: PropTypes.arrayOf(PropTypes.string).isRequired,
  savedTimingMode: PropTypes.string,
  form: PropTypes.object.isRequired,
  update: PropTypes.func.isRequired,
  channels: PropTypes.array.isRequired,
  categories: PropTypes.array.isRequired,
  menuItems: PropTypes.array.isRequired
};
