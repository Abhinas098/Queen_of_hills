import Box from '@mui/material/Box';
import Grid from '@mui/system/Grid';

import CommunicationSettingsCard from './components/CommunicationSettingsCard';
import CommunicationBenefitsPanel from './components/CommunicationBenefitsPanel';

export default function CommunicationSettings() {
  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          <CommunicationSettingsCard />
        </Grid>
        <Grid size={{ xs: 12, md: 4 }} sx={{ display: { xs: 'none', md: 'block' } }}>
          <CommunicationBenefitsPanel />
        </Grid>
      </Grid>
    </Box>
  );
}
