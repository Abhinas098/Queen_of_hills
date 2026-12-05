import PropTypes from 'prop-types';
import { useState } from 'react';

import SendRoundedIcon from '@mui/icons-material/SendRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { sendTestGreeting } from '../../api/specialCustomers';
import { Field, SelectField, fieldSx } from './specialCustomerParts';

export const whatsappForm = (saved = {}) => ({
  enabled: Boolean(saved.enabled),
  time: saved.time || '10:00',
  daysBefore: String(saved.daysBefore || 0),
  birthdayMessage: saved.birthdayMessage || '',
  anniversaryMessage: saved.anniversaryMessage || ''
});

// The WhatsApp greeting part of Offer Settings.
export default function WhatsappGreetingSettings({ value, hasKey, onChange }) {
  const [phone, setPhone] = useState('');
  const [occasion, setOccasion] = useState('birthday');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const set = (patch) => onChange({ ...value, ...patch });

  const handleTest = async () => {
    setSending(true);
    setResult(null);
    try {
      await sendTestGreeting({ phone, occasion, message: value[`${occasion}Message`] });
      setResult({ severity: 'success', text: 'Test message sent. Check that phone.' });
    } catch (e) {
      setResult({ severity: 'error', text: e?.message || 'The test message was not sent' });
    } finally {
      setSending(false);
    }
  };

  const message = (key, label) => (
    <Field label={label}>
      <TextField fullWidth multiline minRows={3} size="small" value={value[key]} onChange={(e) => set({ [key]: e.target.value })} sx={fieldSx} />
    </Field>
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center">
          <WhatsAppIcon sx={{ color: '#15803D' }} />
          <Typography sx={{ fontWeight: 800 }}>WhatsApp Greetings</Typography>
        </Stack>
        <FormControlLabel
          sx={{ mr: 0 }}
          control={<Switch checked={value.enabled} onChange={(e) => set({ enabled: e.target.checked })} inputProps={{ 'aria-label': 'WhatsApp greetings' }} />}
          label={value.enabled ? 'On' : 'Off'}
        />
      </Stack>

      {value.enabled && (
        <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
          {!hasKey && (
            <Grid size={{ xs: 12 }}>
              <Alert severity="warning">No WhatsApp API key is set for this company, so no message can be sent.</Alert>
            </Grid>
          )}
          <Field label="Send At (India time)" size={{ xs: 6 }}>
            <TextField fullWidth size="small" type="time" value={value.time} onChange={(e) => set({ time: e.target.value })} sx={fieldSx} />
          </Field>
          <Field label="Days Before (0 = on the day)" size={{ xs: 6 }}>
            <TextField
              fullWidth
              size="small"
              type="number"
              value={value.daysBefore}
              onChange={(e) => set({ daysBefore: e.target.value })}
              inputProps={{ min: 0 }}
              sx={fieldSx}
            />
          </Field>
          {message('birthdayMessage', 'Birthday Message')}
          {message('anniversaryMessage', 'Anniversary Message')}
          <Grid size={{ xs: 12 }}>
            <Typography variant="caption" color="text.secondary" component="p">
              {'{name}, {property}, {offer}, {date} and {validity} are filled in for each customer. An empty message uses the standard one.'}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="p">
              Only customers who agreed to WhatsApp and have an offer get it, once a year. If the time has already passed today,
              today&apos;s messages go out within a minute of saving. A small greeting card is attached; the card shows English letters only.
            </Typography>
          </Grid>
          <Field label="Test Phone Number" size={{ xs: 12, sm: 5 }}>
            <TextField fullWidth size="small" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} sx={fieldSx} />
          </Field>
          <Field label="Test Message" size={{ xs: 7, sm: 4 }}>
            <SelectField
              value={occasion}
              onChange={setOccasion}
              options={[
                { value: 'birthday', label: 'Birthday' },
                { value: 'anniversary', label: 'Anniversary' }
              ]}
            />
          </Field>
          <Grid size={{ xs: 5, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end' }}>
            <Button
              fullWidth
              variant="outlined"
              color="success"
              onClick={handleTest}
              disabled={sending || !hasKey || !phone.trim()}
              startIcon={sending ? <CircularProgress size={14} color="inherit" /> : <SendRoundedIcon />}
              sx={{ height: 40, borderRadius: 2 }}
            >
              Send Test
            </Button>
          </Grid>
          {result && (
            <Grid size={{ xs: 12 }}>
              <Alert severity={result.severity}>{result.text}</Alert>
            </Grid>
          )}
        </Grid>
      )}
    </Paper>
  );
}

WhatsappGreetingSettings.propTypes = { value: PropTypes.object.isRequired, hasKey: PropTypes.bool, onChange: PropTypes.func.isRequired };
