import Box from '@mui/material/Box';
import Grid from '@mui/system/Grid';
import { alpha } from '@mui/material/styles';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import NotificationSettingsCard from './components/NotificationSettingsCard';
import useAuth from '../../hooks/useAuth';
import { hasPermission } from '../../utils/accessControl';
import OnlineOrdersSettingsCard from './components/OnlineOrdersSettingsCard';
import { IconBell, IconInfoCircle } from '@tabler/icons-react';

export default function NotificationSettings() {
  const { user, printConfig } = useAuth();
  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          <NotificationSettingsCard />
          {/* Online Orders is switched on per company; without it there is nothing to set up here. */}
          {printConfig?.onlineOrdersEnabled && hasPermission(user, 'online-orders-settings') ? <OnlineOrdersSettingsCard /> : null}
        </Grid>
        <Grid size={{ xs: 12, md: 4 }} sx={{ display: { xs: 'none', md: 'block' } }}>
          <Box
            sx={{
              p: 2.5,
              borderRadius: '20px',
              bgcolor: alpha('#7C3AED', 0.06),
              border: '1px solid',
              borderColor: alpha('#7C3AED', 0.15)
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
              <Box sx={{ color: '#7C3AED', display: 'grid', placeItems: 'center' }}>
                <IconInfoCircle size={22} stroke={1.7} />
              </Box>
              <Typography sx={{ fontWeight: 800, color: '#1E1B4B' }}>How alerts reach staff</Typography>
            </Stack>
            <Stack spacing={1.25}>
              <Typography variant="body2" color="text.secondary">
                Enabled events appear in the bell at the top of every page, with an unread count that is shared across a staff member&apos;s
                devices.
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Low-stock alerts use each item&apos;s reorder level. Kitchen alerts follow new KOTs. Reservation reminders run a
                configurable number of minutes before the booking time.
              </Typography>
              <Typography variant="body2" color="text.secondary">
                New Zomato and Swiggy orders ring on every page until someone accepts or rejects them. Set the sound, ready-in time and GST rule in the Online orders card.
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                <IconBell size={17} stroke={1.7} color="#7C3AED" />
                <Typography variant="caption" color="text.secondary">
                  Settings apply to this property only.
                </Typography>
              </Stack>
            </Stack>
          </Box>
        </Grid>
      </Grid>
    </Box>
  );
}
