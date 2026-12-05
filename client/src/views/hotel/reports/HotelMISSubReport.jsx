import { useLocation } from 'react-router-dom';

import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';

const REPORTS = {
  '/hotel/report/occupancy-others':   { title: 'Occupancy Analysis Report (Others)', desc: 'Non-room occupancy and utilisation metrics.' },
  '/hotel/report/guest-feedback':     { title: 'Guest Feedback Report',               desc: 'Collected guest feedback and satisfaction scores.' },
  '/hotel/report/future-booking':     { title: 'Future Booking',                      desc: 'Upcoming reservations and advance booking list.' },
  '/hotel/report/future-booking-adv': { title: 'Future Booking Adv. Receipt',         desc: 'Advance receipt details for future reservations.' },
  '/hotel/report/commission':         { title: 'Commission Report',                   desc: 'Agent and channel commission payable analysis.' },
  '/sync/channel-manager':            { title: 'Sync to Channel Manager',             desc: 'Sync room inventory, rates and reservations with OTA channel managers.' },
};

export default function HotelMISSubReport() {
  const { pathname } = useLocation();
  const report = REPORTS[pathname] ?? { title: 'Hotel MIS Report', desc: 'Report data will appear here once the hotel backend is connected.' };

  const today = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          <Typography variant="subtitle2">{report.title} — Backend under development</Typography>
          <Typography variant="body2" sx={{ mt: 0.25 }}>{report.desc}</Typography>
        </Alert>
      </Grid>

      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title={report.title}
          secondary={
            <Button variant="outlined" startIcon={<DownloadRoundedIcon />} size="small" disabled>
              Export
            </Button>
          }
        >
          <Stack spacing={3}>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth label="From Date" type="date" defaultValue={firstOfMonth} disabled InputLabelProps={{ shrink: true }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth label="To Date" type="date" defaultValue={today} disabled InputLabelProps={{ shrink: true }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Button variant="contained" fullWidth disabled>Generate Report</Button>
              </Grid>
            </Grid>

            <Divider />

            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Sr. No.</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Value</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={3}>
                      <Box sx={{ py: 7, textAlign: 'center' }}>
                        <BarChartRoundedIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1.5 }} />
                        <Typography variant="h5" color="text.secondary" sx={{ mb: 0.5 }}>
                          No Report Data
                        </Typography>
                        <Typography variant="body2" color="text.disabled" sx={{ maxWidth: 380, mx: 'auto' }}>
                          {report.desc} Data will appear here once the hotel backend is connected.
                        </Typography>
                      </Box>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        </MainCard>
      </Grid>
    </Grid>
  );
}
