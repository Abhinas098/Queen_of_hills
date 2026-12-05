import PropTypes from 'prop-types';

import AddPhotoAlternateRoundedIcon from '@mui/icons-material/AddPhotoAlternateRounded';
import FastfoodRoundedIcon from '@mui/icons-material/FastfoodRounded';
import LocalOfferRoundedIcon from '@mui/icons-material/LocalOfferRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import SellRoundedIcon from '@mui/icons-material/SellRounded';

import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { SectionCard } from './HappyHourFormParts';
import { variantKey, variantsOf } from './happyHourConstants';
import MenuComboItems from './MenuComboItems';

const TONE = { accent: '#C2410C', soft: '#FFF7ED' };
const FOOD_TYPES = [
  { value: 'all', label: 'All', color: '#C2410C' },
  { value: 'veg', label: 'Veg', color: '#16A34A' },
  { value: 'non-veg', label: 'Non-Veg', color: '#DC2626' }
];
const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

const INPUT_SX = {
  '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 },
  '& .MuiAutocomplete-input': { backgroundColor: 'transparent !important' }
};

// One figure of the price comparison.
function Figure({ label, value, color = 'text.primary', bgcolor = '#F8FAFC' }) {
  return (
    <Box sx={{ flex: '1 1 110px', p: 1.25, borderRadius: 2.5, bgcolor, textAlign: 'center' }}>
      <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 900, fontSize: 17, color }}>{value}</Typography>
    </Box>
  );
}

Figure.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, color: PropTypes.string, bgcolor: PropTypes.string };

function Labelled({ label, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
    </Stack>
  );
}

Labelled.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node };

function Field({ label, inputProps, children, ...props }) {
  return (
    <Labelled label={label}>
      <TextField fullWidth size="small" sx={INPUT_SX} inputProps={{ 'aria-label': label, ...inputProps }} {...props}>
        {children}
      </TextField>
    </Labelled>
  );
}

Field.propTypes = { label: PropTypes.string.isRequired, inputProps: PropTypes.object, children: PropTypes.node };

// A text box that suggests existing values and also accepts a new one.
function Suggest({ label, value, options, onChange }) {
  return (
    <Labelled label={label}>
      <Autocomplete
        freeSolo
        options={options}
        inputValue={value}
        onInputChange={(_, next) => onChange(next)}
        renderInput={(params) => (
          <TextField {...params} size="small" sx={INPUT_SX} inputProps={{ ...params.inputProps, 'aria-label': label }} />
        )}
      />
    </Labelled>
  );
}

Suggest.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  options: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired
};

const unique = (values) => [...new Set(values.filter(Boolean))].sort();

// Fields of one combo. Everything about it as a menu item is here, plus the items inside it.
export default function MenuComboForm({
  form,
  update,
  selfId,
  menuItems,
  printStations,
  stockGroups,
  showShortName,
  showItemCode,
  uploading,
  onPickImage
}) {
  const set = (field) => (event) => update({ [field]: event.target.value });
  const withoutBar = (values) => values.filter((value) => !value.toLowerCase().includes('bar'));

  // What the chosen items cost when bought one by one.
  const variants = variantsOf(menuItems.map((item) => ({ ...item, _id: String(item._id || item.id) })));
  const separate = form.comboItems.reduce((sum, row) => {
    const choice = variants.find((v) => v.key === variantKey(row.menuItem, row.rateLabel));
    return sum + (Number(choice?.price) || 0) * (Number(row.quantity) || 0);
  }, 0);
  const comboPrice = Number(form.price) || 0;
  const allVeg = form.comboItems.every((row) => menuItems.find((item) => String(item.id) === row.menuItem)?.dietaryType === 'veg');
  const saving = comboPrice > 0 ? separate - comboPrice : 0;

  return (
    <Stack spacing={2}>
      <SectionCard {...TONE} icon={SellRoundedIcon} title="Combo Details" subtitle="Name, item filter and photo">
        <Grid size={{ xs: 12, sm: showShortName || showItemCode ? 6 : 12 }}>
          <Field label="Combo Name *" placeholder="e.g. Burger Combo" value={form.name} onChange={set('name')} />
        </Grid>
        {showShortName && (
          <Grid size={{ xs: 12, sm: showItemCode ? 3 : 6 }}>
            <Field label="KOT Short Name" value={form.shortName} onChange={set('shortName')} />
          </Grid>
        )}
        {showItemCode && (
          <Grid size={{ xs: 12, sm: showShortName ? 3 : 6 }}>
            <Field label="Item Code" value={form.itemCode} onChange={set('itemCode')} />
          </Grid>
        )}
        <Grid size={{ xs: 12, sm: 6 }}>
          <Labelled label="Show Items">
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap role="radiogroup" aria-label="Show Items">
              {FOOD_TYPES.map((type) => {
                const selected = form.foodFilter === type.value;
                return (
                  <ButtonBase
                    key={type.value}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => update({ foodFilter: type.value })}
                    sx={{
                      flex: '1 0 auto',
                      px: 1.5,
                      whiteSpace: 'nowrap',
                      gap: 0.75,
                      py: 1.1,
                      borderRadius: 2,
                      border: '1.5px solid',
                      borderColor: selected ? type.color : '#E2E8F0',
                      bgcolor: selected ? `${type.color}14` : '#fff',
                      '&.Mui-focusVisible': { outline: '2px solid #334155', outlineOffset: 2 }
                    }}
                  >
                    {type.value !== 'all' && <Box sx={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, bgcolor: type.color }} />}
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {type.label}
                    </Typography>
                  </ButtonBase>
                );
              })}
            </Stack>
          </Labelled>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Labelled label="Photo">
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {form.image && (
                <Box component="img" src={form.image} alt="" sx={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 2 }} />
              )}
              <Button
                variant="outlined"
                component="label"
                disabled={uploading}
                startIcon={<AddPhotoAlternateRoundedIcon />}
                sx={{ borderRadius: 2, borderStyle: 'dashed', py: 0.9 }}
              >
                {uploading ? 'Uploading…' : form.image ? 'Change' : 'Add Photo'}
                <input hidden type="file" accept="image/*" onChange={onPickImage} />
              </Button>
              {form.image && (
                <Button color="error" onClick={() => update({ image: '', imageAssetId: '', imageChanged: true })}>
                  Remove
                </Button>
              )}
            </Stack>
          </Labelled>
        </Grid>
      </SectionCard>

      <SectionCard {...TONE} icon={FastfoodRoundedIcon} title="Items in this Combo *" subtitle="What the customer gets">
        <Grid size={{ xs: 12 }}>
          <MenuComboItems
            rows={form.comboItems}
            menuItems={menuItems}
            selfId={selfId}
            foodFilter={form.foodFilter}
            onChange={(comboItems) => update({ comboItems })}
          />
        </Grid>
        {form.comboItems.length > 0 && (
          <Grid size={{ xs: 12 }}>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, bgcolor: allVeg ? '#16A34A' : '#DC2626' }} />
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                This combo will be marked {allVeg ? 'Veg' : 'Non-Veg'}, based on its items.
              </Typography>
            </Stack>
          </Grid>
        )}
      </SectionCard>

      <SectionCard {...TONE} icon={LocalOfferRoundedIcon} title="Combo Price" subtitle="Compared with buying the items separately">
        <Grid size={{ xs: 12 }}>
          <Field label="Combo Price (₹) *" type="number" value={form.price} onChange={set('price')} inputProps={{ min: 0, step: '0.01' }} />
        </Grid>
        {separate > 0 && (
          <Grid size={{ xs: 12 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Figure label="Separately" value={money(separate)} />
              <Figure label="Combo" value={comboPrice > 0 ? money(comboPrice) : '—'} color="#C2410C" bgcolor="#FFF7ED" />
              <Figure
                label="Customer saves"
                value={saving > 0 ? `${money(saving)} (${Math.round((saving / separate) * 100)}%)` : '—'}
                color="#15803D"
                bgcolor="#F0FDF4"
              />
            </Stack>
          </Grid>
        )}
        {comboPrice > 0 && separate > 0 && comboPrice >= separate && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="warning">The combo price is not lower than buying the items separately.</Alert>
          </Grid>
        )}
      </SectionCard>

      <SectionCard {...TONE} icon={RestaurantMenuRoundedIcon} title="Menu Placement" subtitle="Where it appears on the menu">
        <Grid size={{ xs: 12, sm: 4 }}>
          <Suggest
            label="Category *"
            value={form.categoryLabel}
            options={withoutBar(unique(menuItems.map((item) => item.categoryLabel)))}
            onChange={(categoryLabel) => update({ categoryLabel })}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Suggest
            label="Sub Category *"
            value={form.subCategory}
            options={unique(menuItems.map((item) => item.subCategory))}
            onChange={(subCategory) => update({ subCategory })}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Field label="Prep Time *" placeholder="e.g. 15 mins" value={form.prepTime} onChange={set('prepTime')} />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <Field label="Description" multiline minRows={2} value={form.description} onChange={set('description')} />
        </Grid>
      </SectionCard>

      <SectionCard {...TONE} icon={ReceiptLongRoundedIcon} title="Tax and Kitchen" subtitle="One tax for the whole combo">
        <Grid size={{ xs: 12, sm: 4 }}>
          <Field label="HSN Code" value={form.hsn} onChange={set('hsn')} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          {/* Never VAT: a combo cannot hold bar or liquor items. */}
          <Field label="Stock Group (tax)" select value={form.stockGroup} onChange={set('stockGroup')} SelectProps={{ displayEmpty: true }}>
            <MenuItem value="">None</MenuItem>
            {stockGroups
              .filter((group) => group.taxType !== 'VAT')
              .map((group) => (
                <MenuItem key={group._id || group.id} value={group._id || group.id}>
                  {group.name}
                </MenuItem>
              ))}
          </Field>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Field label="KOT Station" select value={form.kotStation} onChange={set('kotStation')} SelectProps={{ displayEmpty: true }}>
            <MenuItem value="">Default printer</MenuItem>
            {printStations.map((station) => (
              <MenuItem key={station._id || station.id} value={station._id || station.id}>
                {station.name}
              </MenuItem>
            ))}
          </Field>
        </Grid>
      </SectionCard>
    </Stack>
  );
}

MenuComboForm.propTypes = {
  form: PropTypes.object.isRequired,
  update: PropTypes.func.isRequired,
  selfId: PropTypes.string,
  menuItems: PropTypes.array.isRequired,
  printStations: PropTypes.array.isRequired,
  stockGroups: PropTypes.array.isRequired,
  showShortName: PropTypes.bool,
  showItemCode: PropTypes.bool,
  uploading: PropTypes.bool,
  onPickImage: PropTypes.func.isRequired
};
