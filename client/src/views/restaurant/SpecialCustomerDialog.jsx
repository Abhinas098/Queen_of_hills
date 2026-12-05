import PropTypes from 'prop-types';
import { useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

import { saveSpecialCustomer } from '../../api/specialCustomers';
import DayMonthPicker from './DayMonthPicker';
import { Field, FormDialog, SelectField, fieldSx } from './specialCustomerParts';

const CHOICES = [
  { value: 'birthday', label: 'Birthday' },
  { value: 'anniversary', label: 'Anniversary' },
  { value: 'both', label: 'Both' }
];
const DATES = [
  { key: 'birthday', label: 'Birthday Date' },
  { key: 'anniversary', label: 'Anniversary Date' }
];

const dateOf = (value) => (value?.day ? { day: value.day, month: value.month } : { day: '', month: '' });
const choiceOf = (customer) => {
  if (customer?.birthday && customer?.anniversary) return 'both';
  return customer?.anniversary ? 'anniversary' : 'birthday';
};
const shows = (choice, key) => choice === key || choice === 'both';

const formOf = (customer) => ({
  name: customer?.name || '',
  phone: customer?.phone || '',
  choice: choiceOf(customer),
  birthday: dateOf(customer?.birthday),
  anniversary: dateOf(customer?.anniversary),
  whatsappOptIn: Boolean(customer?.whatsappOptIn),
  ownOffer: Boolean(customer?.offer),
  offerType: customer?.offer?.type || 'percent',
  offerValue: customer?.offer?.value ? String(customer.offer.value) : ''
});

export default function SpecialCustomerDialog({ customer, onClose, onSaved }) {
  const [form, setForm] = useState(() => formOf(customer));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));
  const dates = DATES.filter(({ key }) => shows(form.choice, key));

  const handleSave = async () => {
    const missing = dates.find(({ key }) => !form[key].day);
    if (missing) {
      setError(`Select the ${missing.label.toLowerCase()}`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveSpecialCustomer(customer?._id, {
        name: form.name,
        phone: form.phone,
        // Only the dates on screen are kept.
        birthday: shows(form.choice, 'birthday') ? form.birthday : null,
        anniversary: shows(form.choice, 'anniversary') ? form.anniversary : null,
        whatsappOptIn: form.whatsappOptIn,
        offer: form.ownOffer ? { type: form.offerType, value: Number(form.offerValue) } : null
      });
      onSaved();
    } catch (e) {
      setError(e?.message || 'Could not save the customer');
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      title={customer ? 'Edit Customer' : 'Add Customer'}
      subtitle="For birthday and anniversary offers"
      icon={CakeRoundedIcon}
      busy={busy}
      onClose={onClose}
      onSave={handleSave}
    >
      <Grid container spacing={2}>
        {error && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="error">{error}</Alert>
          </Grid>
        )}
        <Field label="Customer Name *" size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth size="small" value={form.name} onChange={(e) => set({ name: e.target.value })} sx={fieldSx} />
        </Field>
        <Field label="Phone Number *" size={{ xs: 12, sm: 6 }}>
          <TextField fullWidth size="small" type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} sx={fieldSx} />
        </Field>

        <Field label="Occasion *">
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={form.choice}
            onChange={(e, choice) => choice && set({ choice })}
            aria-label="Occasion"
            sx={{
              bgcolor: '#fff',
              '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 0.5 },
              '& .Mui-selected, & .Mui-selected:hover': { bgcolor: '#BE185D !important', color: '#fff !important' }
            }}
          >
            {CHOICES.map(({ value, label }) => (
              <ToggleButton key={value} value={value}>
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Field>

        {dates.map(({ key, label }) => (
          <Field key={key} label={`${label} *`} size={{ xs: 12, sm: dates.length > 1 ? 6 : 12 }}>
            <DayMonthPicker label={label} value={form[key]} onChange={(value) => set({ [key]: value })} />
          </Field>
        ))}

        <Grid size={{ xs: 12 }}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={1}
            sx={{ px: 1.5, py: 0.5, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}
          >
            <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
              <WhatsAppIcon sx={{ fontSize: 20, color: '#15803D' }} />
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                Customer agrees to WhatsApp wishes
              </Typography>
            </Stack>
            <Switch
              checked={form.whatsappOptIn}
              onChange={(e) => set({ whatsappOptIn: e.target.checked })}
              inputProps={{ 'aria-label': 'Customer agrees to WhatsApp wishes' }}
            />
          </Stack>
        </Grid>

        <Grid size={{ xs: 12 }}>
          {form.ownOffer ? (
            <Stack direction="row" alignItems="center" justifyContent="space-between">
              <Typography variant="body2" sx={{ fontWeight: 800 }}>
                Different offer for this customer
              </Typography>
              <Button size="small" color="error" onClick={() => set({ ownOffer: false })}>
                Remove
              </Button>
            </Stack>
          ) : (
            <Button size="small" startIcon={<AddRoundedIcon />} onClick={() => set({ ownOffer: true })} sx={{ color: '#BE185D', fontWeight: 700 }}>
              Give a different offer
            </Button>
          )}
        </Grid>
        {form.ownOffer && (
          <>
            <Field label="Discount In" size={{ xs: 12, sm: 6 }}>
              <SelectField
                value={form.offerType}
                onChange={(offerType) => set({ offerType })}
                options={[
                  { value: 'percent', label: 'Percent (%)' },
                  { value: 'flat', label: 'Amount (₹)' }
                ]}
              />
            </Field>
            <Field label="Discount Value *" size={{ xs: 12, sm: 6 }}>
              <TextField
                fullWidth
                size="small"
                type="number"
                value={form.offerValue}
                onChange={(e) => set({ offerValue: e.target.value })}
                inputProps={{ min: 0, step: 'any' }}
                sx={fieldSx}
              />
            </Field>
          </>
        )}
      </Grid>
    </FormDialog>
  );
}

SpecialCustomerDialog.propTypes = { customer: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
