import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchQrSettings, saveQrSettings } from '../../../api/qrOrdering';

const SWITCHES = [
  ['acceptingOrders', 'Take orders from tables', 'Off: customers can read the menu but cannot order.'],
  ['autoAccept', 'Send orders to the kitchen without asking staff', 'Anyone with a table link could then order. Leave off unless the codes cannot be photographed or shared.'],
  ['requireName', 'Ask every customer for a name', ''],
  ['showLiquor', 'Show liquor items', 'Staff must still check the customer’s age.'],
  ['standardModifiers', 'Offer the usual choices on every dish', 'Spice level and preferences on food, ice and sugar on drinks. A menu item with choices of its own shows those instead.'],
  ['upiEnabled', 'Offer UPI payment from the phone', 'Money goes to your UPI ID. It is not confirmed automatically: staff check it before settling the bill.']
];

function Labelled({ label, help, children }) {
  return (
    <Stack spacing={0.5}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
      {help && (
        <Typography variant="caption" color="text.secondary">
          {help}
        </Typography>
      )}
    </Stack>
  );
}

Labelled.propTypes = { label: PropTypes.string.isRequired, help: PropTypes.string, children: PropTypes.node };

export default function QrSettingsTab({ notify, onSaved }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchQrSettings()
      .then(setForm)
      .catch((error) => notify('error', error?.message || 'Could not load the settings'));
  }, [notify]);

  if (!form) return <LinearProgress />;
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const localAddress = /\/\/(localhost|127\.|192\.168\.|10\.)/.test(form.publicBaseUrl || form.baseUrl || '');

  const save = async () => {
    setSaving(true);
    try {
      const { categories, baseUrl, upiAvailable, ...values } = form;
      const result = await saveQrSettings(values);
      setForm(result.data);
      notify('success', result.message);
      onSaved();
    } catch (error) {
      notify('error', error?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2} sx={{ maxWidth: 640 }}>
      {SWITCHES.map(([key, title, help]) => (
        <Stack key={key}>
          <FormControlLabel
            control={<Switch checked={Boolean(form[key])} disabled={key === 'upiEnabled' && !form.upiAvailable} onChange={(e) => set(key, e.target.checked)} />}
            label={title}
          />
          {help && (
            <Typography variant="caption" color="text.secondary" sx={{ pl: { sm: 6 } }}>
              {key === 'upiEnabled' && !form.upiAvailable ? 'Needs Payment QR and your UPI ID switched on for this property (ask your platform administrator).' : help}
            </Typography>
          )}
        </Stack>
      ))}
      <Labelled label="Welcome message">
        <TextField fullWidth size="small" value={form.welcomeMessage || ''} onChange={(e) => set('welcomeMessage', e.target.value.slice(0, 200))} />
      </Labelled>
      <Labelled label="Categories to hide from customers">
        <Autocomplete
          multiple
          size="small"
          options={form.categories.map((c) => c.key)}
          getOptionLabel={(key) => form.categories.find((c) => c.key === key)?.label || key}
          value={form.hiddenCategories || []}
          onChange={(e, value) => set('hiddenCategories', value)}
          renderInput={(params) => <TextField {...params} />}
        />
      </Labelled>
      <Labelled label="Website address printed in the codes" help={`Codes currently open ${form.baseUrl}. Set your public address before printing.`}>
        <TextField fullWidth size="small" placeholder="https://yourrestaurant.com" value={form.publicBaseUrl || ''} onChange={(e) => set('publicBaseUrl', e.target.value)} />
      </Labelled>
      {localAddress && <Alert severity="warning">This address works only inside your own network. Customers on mobile data cannot open it.</Alert>}
      <Stack direction="row" justifyContent="flex-end">
        <Button variant="contained" disabled={saving} onClick={save}>
          Save settings
        </Button>
      </Stack>
    </Stack>
  );
}

QrSettingsTab.propTypes = { notify: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };
