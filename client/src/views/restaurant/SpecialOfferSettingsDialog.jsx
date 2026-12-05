import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import LocalOfferRoundedIcon from '@mui/icons-material/LocalOfferRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchSpecialOfferSetup, saveSpecialOfferSettings } from '../../api/specialCustomers';
import WhatsappGreetingSettings, { whatsappForm } from './WhatsappGreetingSettings';
import { Field, FormDialog, SelectField, fieldSx } from './specialCustomerParts';

const OCCASIONS = [
  { key: 'birthday', title: 'Birthday Offer' },
  { key: 'anniversary', title: 'Anniversary Offer' }
];

const ruleForm = (rule = {}) => ({
  enabled: Boolean(rule.enabled),
  type: rule.type || 'percent',
  value: rule.value ? String(rule.value) : '',
  window: rule.window || 'same-day',
  daysBefore: String(rule.daysBefore || 0),
  daysAfter: String(rule.daysAfter || 0)
});

function RuleBox({ title, rule, onChange }) {
  const set = (patch) => onChange({ ...rule, ...patch });
  const number = (key, label, size) => (
    <Field label={label} size={size}>
      <TextField
        fullWidth
        size="small"
        type="number"
        value={rule[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        inputProps={{ min: 0 }}
        sx={fieldSx}
      />
    </Field>
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
        <FormControlLabel
          sx={{ mr: 0 }}
          control={<Switch checked={rule.enabled} onChange={(e) => set({ enabled: e.target.checked })} inputProps={{ 'aria-label': title }} />}
          label={rule.enabled ? 'On' : 'Off'}
        />
      </Stack>
      <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
        {rule.enabled && (
          <>
            <Field label="Discount In" size={{ xs: 12, sm: 6 }}>
              <SelectField
                value={rule.type}
                onChange={(type) => set({ type })}
                options={[
                  { value: 'percent', label: 'Percent (%)' },
                  { value: 'flat', label: 'Amount (₹)' }
                ]}
              />
            </Field>
            {number('value', 'Discount Value *', { xs: 12, sm: 6 })}
          </>
        )}
        {/* When the day counts also applies to a customer's own offer, so it shows with the offer off. */}
        <Field label="When Can It Be Used">
          <SelectField
            value={rule.window}
            onChange={(window) => set({ window })}
            options={[
              { value: 'same-day', label: 'Only on the day' },
              { value: 'range', label: 'Some days before and after' }
            ]}
          />
        </Field>
        {rule.window === 'range' && (
          <>
            {number('daysBefore', 'Days Before', { xs: 6 })}
            {number('daysAfter', 'Days After', { xs: 6 })}
          </>
        )}
      </Grid>
    </Paper>
  );
}

RuleBox.propTypes = { title: PropTypes.string.isRequired, rule: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired };

export default function SpecialOfferSettingsDialog({ onClose, onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hasWhatsappKey, setHasWhatsappKey] = useState(true);

  useEffect(() => {
    fetchSpecialOfferSetup()
      .then(({ settings, hasWhatsappKey: hasKey }) => {
        setHasWhatsappKey(hasKey);
        setForm({
          birthday: ruleForm(settings.birthday),
          anniversary: ruleForm(settings.anniversary),
          whatsapp: whatsappForm(settings.whatsapp)
        });
      })
      .catch((e) => setError(e?.message || 'Could not load the offers'));
  }, []);

  const handleSave = async () => {
    if (!form) return;
    setBusy(true);
    setError('');
    const payload = (rule) => ({
      ...rule,
      value: Number(rule.value) || 0,
      daysBefore: Number(rule.daysBefore) || 0,
      daysAfter: Number(rule.daysAfter) || 0
    });
    try {
      await saveSpecialOfferSettings({
        birthday: payload(form.birthday),
        anniversary: payload(form.anniversary),
        whatsapp: { ...form.whatsapp, daysBefore: Number(form.whatsapp.daysBefore) || 0 }
      });
      onSaved();
    } catch (e) {
      setError(e?.message || 'Could not save the offers');
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      title="Offer Settings"
      subtitle="The offer every listed customer gets"
      icon={LocalOfferRoundedIcon}
      busy={busy || !form}
      onClose={onClose}
      onSave={handleSave}
    >
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {!form && !error && (
          <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
            <CircularProgress />
          </Box>
        )}
        {form &&
          OCCASIONS.map(({ key, title }) => (
            <RuleBox key={key} title={title} rule={form[key]} onChange={(rule) => setForm((prev) => ({ ...prev, [key]: rule }))} />
          ))}
        {form && (
          <WhatsappGreetingSettings
            value={form.whatsapp}
            hasKey={hasWhatsappKey}
            onChange={(whatsapp) => setForm((prev) => ({ ...prev, whatsapp }))}
          />
        )}
      </Stack>
    </FormDialog>
  );
}

SpecialOfferSettingsDialog.propTypes = { onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
