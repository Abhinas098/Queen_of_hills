import { useCallback, useEffect, useState } from 'react';
// material-ui
import { alpha } from '@mui/material/styles';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSnackbar } from 'notistack';

// project imports
import { describeLoadError, fetchOnlineOrderSettings, saveOnlineOrderSettings, sendTestOnlineOrder } from '../../../api/onlineOrders';
import {
  SOUND_STYLES,
  getAutoKot,
  getSoundStyle,
  getSoundVolume,
  previewSound,
  setAutoKot,
  setSoundStyle,
  setSoundVolume
} from '../../../utils/orderRingtone';
import { IconBellRinging } from '@tabler/icons-react';

const TONE = '#E11D48';
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

function Field({ label, hint, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      {children}
      {hint ? (
        <Typography variant="caption" color="text.secondary">
          {hint}
        </Typography>
      ) : null}
    </Stack>
  );
}

// Settings for Online Orders (Zomato and Swiggy). Sound and "open the KOT" are per device; the ready-in time and the
// GST rule are for the whole company. The Zomato / Swiggy connections (Dyno) are managed on the Online Orders page.
export default function OnlineOrdersSettingsCard() {
  const { enqueueSnackbar } = useSnackbar();
  const [settings, setSettings] = useState({ defaultPrepMinutes: 20, aggregatorGstMode: 'platform' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [style, setStyle] = useState(getSoundStyle());
  const [volume, setVolume] = useState(getSoundVolume());
  const [autoKot, setAutoKotState] = useState(getAutoKot());

  // A failed load is shown inside the card with a Retry button (not a pop-up that disappears), and Save stays off
  // until the saved settings have been read, so a failed load can never overwrite them with blanks.
  const loadSettings = useCallback(() => {
    setLoading(true);
    setLoadError('');
    return fetchOnlineOrderSettings()
      .then((saved) => setSettings((current) => ({ ...current, ...saved })))
      .catch((error) => setLoadError(describeLoadError(error, 'online order settings')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveOnlineOrderSettings({
        defaultPrepMinutes: settings.defaultPrepMinutes,
        aggregatorGstMode: settings.aggregatorGstMode
      });
      setSettings((current) => ({ ...current, ...saved }));
      enqueueSnackbar('Online order settings saved', { variant: 'success' });
    } catch (error) {
      enqueueSnackbar(error?.message || 'Could not save settings', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestOrder = async () => {
    try {
      await sendTestOnlineOrder();
      enqueueSnackbar('Test order sent. The alert appears within a few seconds.', { variant: 'info' });
    } catch (error) {
      enqueueSnackbar(error?.message || 'Could not send the test order', { variant: 'error' });
    }
  };

  const handleTestSound = async () => {
    const played = await previewSound(style, volume);
    if (!played) enqueueSnackbar('This browser kept the sound off. Click anywhere on the page and try again.', { variant: 'warning' });
  };

  return (
    <Box sx={{ mt: 3, p: { xs: 2, sm: 3 }, borderRadius: '20px', bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
        <Box
          sx={{ width: 40, height: 40, borderRadius: 2.5, display: 'grid', placeItems: 'center', bgcolor: alpha(TONE, 0.1), color: TONE }}
        >
          <IconBellRinging size={22} stroke={1.8} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: 17 }}>Online orders (Zomato and Swiggy)</Typography>
          <Typography variant="caption" color="text.secondary">
            A ringing alert appears on every page until someone accepts or rejects the order.
          </Typography>
        </Box>
      </Stack>

      {loadError ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={loadSettings} sx={{ fontWeight: 800 }}>
              Retry
            </Button>
          }
        >
          {loadError}
        </Alert>
      ) : null}

      <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>
        Alert sound{' '}
        <Typography component="span" variant="caption" color="text.secondary">
          (this device only)
        </Typography>
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'stretch', sm: 'flex-end' }} sx={{ mb: 1 }}>
        <Box sx={{ flex: 1 }}>
          <Field label="Ringtone">
            <TextField
              select
              fullWidth
              size="small"
              value={style}
              onChange={(event) => {
                setStyle(event.target.value);
                setSoundStyle(event.target.value);
              }}
              sx={fieldSx}
            >
              {SOUND_STYLES.map((option) => (
                <MenuItem key={option.id} value={option.id}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
          </Field>
        </Box>
        <Box sx={{ flex: 1, px: 1 }}>
          <Field label={`Volume ${Math.round(volume * 100)}%`}>
            <Slider
              min={0.1}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event, value) => {
                setVolume(value);
                setSoundVolume(value);
              }}
              aria-label="Alert volume"
            />
          </Field>
        </Box>
        <Button variant="outlined" onClick={handleTestSound} sx={{ borderRadius: 2, fontWeight: 700 }}>
          Play sound
        </Button>
      </Stack>
      <FormControlLabel
        sx={{ mb: 2, display: 'flex' }}
        control={
          <Switch
            checked={autoKot}
            onChange={(event) => {
              setAutoKotState(event.target.checked);
              setAutoKot(event.target.checked);
            }}
          />
        }
        label={<Typography variant="body2">Open the KOT print screen as soon as I accept an order (this device only). To print without a screen, use Print Stations → Online order printing.</Typography>}
      />

      <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>
        For the whole company
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Field label="Ready-in time shown on Accept (minutes)" hint="Staff can change it for each order.">
            <TextField
              fullWidth
              size="small"
              type="number"
              value={settings.defaultPrepMinutes}
              onChange={(event) => setSettings((current) => ({ ...current, defaultPrepMinutes: event.target.value }))}
              slotProps={{ htmlInput: { min: 5, max: 180 } }}
              disabled={loading}
              sx={fieldSx}
            />
          </Field>
        </Box>
        <Box sx={{ flex: 2 }}>
          <Field
            label="Who pays the GST on Zomato and Swiggy orders"
            hint="Zomato and Swiggy normally pay the GST themselves on restaurant orders they bring (section 9(5) CGST), so the bill carries no tax. Choose the other option only if your accountant says so. Confirm with your accountant."
          >
            <TextField
              select
              fullWidth
              size="small"
              value={settings.aggregatorGstMode || 'platform'}
              onChange={(event) => setSettings((current) => ({ ...current, aggregatorGstMode: event.target.value }))}
              disabled={loading}
              sx={fieldSx}
            >
              <MenuItem value="platform">The platform pays the GST (no tax on the bill)</MenuItem>
              <MenuItem value="restaurant">We charge GST on the bill</MenuItem>
            </TextField>
          </Field>
        </Box>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || loading || Boolean(loadError)}
          sx={{ borderRadius: 2, px: 3, fontWeight: 700 }}
        >
          {saving ? 'Saving…' : 'Save settings'}
        </Button>
        <Button variant="outlined" color="secondary" onClick={handleTestOrder} sx={{ borderRadius: 2, fontWeight: 700 }}>
          Send a test order
        </Button>
      </Stack>
    </Box>
  );
}
