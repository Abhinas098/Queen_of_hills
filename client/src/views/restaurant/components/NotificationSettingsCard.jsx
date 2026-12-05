import { useEffect, useState } from 'react';
// material-ui
import { alpha } from '@mui/material/styles';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSnackbar } from 'notistack';

// project imports
import { fetchNotificationConfig, saveNotificationConfig } from '../../../api/notifications';
import useAuth from '../../../hooks/useAuth';
import { IconAlertTriangle, IconBell, IconCalendarEvent, IconChefHat, IconShoppingCart } from '@tabler/icons-react';

const TONE = '#7C3AED';
const DEFAULTS = {
  itemReorderEnabled: false,
  kdsEnabled: false,
  tableReservationEnabled: false,
  newOnlineOrderEnabled: false,
  reservationLeadMinutes: 30,
  retentionDays: 1
};

const formFrom = (saved = {}) => ({
  itemReorderEnabled: saved.itemReorderEnabled === true,
  kdsEnabled: saved.kdsEnabled === true,
  tableReservationEnabled: saved.tableReservationEnabled === true,
  newOnlineOrderEnabled: saved.newOnlineOrderEnabled === true,
  reservationLeadMinutes: Number.isFinite(Number(saved.reservationLeadMinutes))
    ? Math.min(1440, Math.max(0, Number(saved.reservationLeadMinutes)))
    : 30,
  retentionDays: Number.isFinite(Number(saved.retentionDays ?? 1)) ? Math.min(30, Math.max(0, Number(saved.retentionDays ?? 1))) : 1
});

function ToggleRow({ icon, title, description, checked, onChange, disabled }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      justifyContent="space-between"
      spacing={1}
      sx={{ py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ minWidth: 0 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            bgcolor: alpha(TONE, 0.1),
            color: TONE
          }}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'normal' }}>
            {description}
          </Typography>
        </Box>
      </Stack>
      <FormControlLabel
        sx={{ mr: 0, alignSelf: { xs: 'flex-end', sm: 'center' } }}
        control={<Switch checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} />}
        label={checked ? 'On' : 'Off'}
      />
    </Stack>
  );
}

export default function NotificationSettingsCard() {
  const { enqueueSnackbar } = useSnackbar();
  const { printConfig } = useAuth();
  const [form, setForm] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchNotificationConfig()
      .then((data) => {
        if (active) setForm(formFrom(data));
      })
      .catch((error) => {
        enqueueSnackbar(error?.message || 'Failed to load notification settings', { variant: 'error' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveNotificationConfig(form);
      setForm(formFrom(saved));
      enqueueSnackbar('Notification settings saved', { variant: 'success' });
    } catch (error) {
      enqueueSnackbar(error?.message || 'Failed to save notification settings', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box
      sx={{
        p: { xs: 2, sm: 2.5 },
        borderRadius: '20px',
        bgcolor: '#fff',
        border: '1px solid #EEF2F6',
        boxShadow: '0 8px 24px -10px rgba(15, 23, 42, 0.15)'
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: 2.5,
            display: 'grid',
            placeItems: 'center',
            bgcolor: alpha(TONE, 0.12),
            color: TONE
          }}
        >
          <IconBell size={22} stroke={1.7} />
        </Box>
        <Box>
          <Typography sx={{ fontSize: '1.15rem', fontWeight: 800, color: '#1E1B4B' }}>Notification Settings</Typography>
          <Typography variant="caption" color="text.secondary">
            Choose which events raise an in-app alert for this property
          </Typography>
        </Box>
        <Chip
          size="small"
          label={loading ? 'Loading' : 'Tenant settings'}
          color={loading ? 'default' : 'primary'}
          variant="outlined"
          sx={{ ml: 'auto' }}
        />
      </Stack>

      <Box sx={{ mt: 1 }}>
        <ToggleRow
          icon={<IconAlertTriangle size={18} stroke={1.7} />}
          title="Item reorder (low stock)"
          description="Alert when a stock item reaches its configured reorder level"
          checked={form.itemReorderEnabled}
          onChange={(value) => set({ itemReorderEnabled: value })}
        />
        <ToggleRow
          icon={<IconChefHat size={18} stroke={1.7} />}
          title="New order on KDS"
          description="Alert the kitchen when a new KOT is sent to the Kitchen Display"
          checked={form.kdsEnabled}
          onChange={(value) => set({ kdsEnabled: value })}
        />
        <ToggleRow
          icon={<IconCalendarEvent size={18} stroke={1.7} />}
          title="Table reservation"
          description="Remind staff before a reserved table is due"
          checked={form.tableReservationEnabled}
          onChange={(value) => set({ tableReservationEnabled: value })}
        />
        {/* Only for a company with Online Orders switched on: otherwise there is no online order to alert about. */}
        {printConfig?.onlineOrdersEnabled ? (
          <ToggleRow
            icon={<IconShoppingCart size={18} stroke={1.7} />}
            title="New online order"
            description="Also keep each new online order in the bell list. The ringing Accept/Reject alert is always on."
            checked={form.newOnlineOrderEnabled}
            onChange={(value) => set({ newOnlineOrderEnabled: value })}
          />
        ) : null}
      </Box>

      {form.tableReservationEnabled && (
        <Stack spacing={0.75} sx={{ mt: 2 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
            Remind before reservation (minutes) *
          </Typography>
          <TextField
            fullWidth
            type="number"
            size="small"
            value={form.reservationLeadMinutes}
            onChange={(event) => set({ reservationLeadMinutes: event.target.value })}
            inputProps={{ min: 0, max: 1440 }}
            InputLabelProps={{ shrink: true }}
            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#F8FAFC', borderRadius: '14px' } }}
          />
          <Typography variant="caption" color="text.secondary">
            0 raises the alert at the reservation time; maximum 1440 minutes (24 hours).
          </Typography>
        </Stack>
      )}

      <Stack spacing={0.75} sx={{ mt: 2 }}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
          Clear notifications after (days)
        </Typography>
        <TextField
          fullWidth
          type="number"
          size="small"
          value={form.retentionDays}
          onChange={(event) => {
            const raw = event.target.value;
            set({ retentionDays: raw === '' ? '' : Math.min(30, Math.max(0, Math.round(Number(raw) || 0))) });
          }}
          inputProps={{ min: 0, max: 30, step: 1 }}
          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#F8FAFC', borderRadius: '14px' } }}
        />
        <Typography variant="caption" color="text.secondary">
          Older alerts leave the bell list. 0 keeps only today&apos;s; default 1; maximum 30 days.
        </Typography>
      </Stack>

      <Stack direction="row" justifyContent="flex-end" sx={{ mt: 3 }}>
        <Button
          variant="contained"
          disableElevation
          onClick={handleSave}
          disabled={loading || saving}
          sx={{
            borderRadius: '999px',
            px: 3,
            textTransform: 'none',
            background: `linear-gradient(135deg, ${TONE} 0%, #4F46E5 100%)`,
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
          }}
        >
          {saving ? 'Saving…' : 'Save settings'}
        </Button>
      </Stack>
    </Box>
  );
}
