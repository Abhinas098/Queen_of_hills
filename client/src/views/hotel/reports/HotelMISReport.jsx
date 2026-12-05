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
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';

const SUMMARY_STATS = [
  { label: 'Total Revenue',       value: '₹ —', color: '#1976d2' },
  { label: 'Room Revenue',        value: '₹ —', color: '#2e7d32' },
  { label: 'F&B Revenue',         value: '₹ —', color: '#e65100' },
  { label: 'Total Bookings',      value: '—',   color: '#7b1fa2' },
  { label: 'Avg. Occupancy %',    value: '—',   color: '#00838f' },
  { label: 'Avg. Rate / Night',   value: '₹ —', color: '#c62828' }
];

export default function HotelMISReport() {
  const today = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          <Typography variant="subtitle2">Hotel MIS Report — Backend under development</Typography>
          <Typography variant="body2" sx={{ mt: 0.25 }}>
            Management Information System report with occupancy, revenue, and booking analytics will appear here.
          </Typography>
        </Alert>
      </Grid>

      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Hotel MIS Report"
          secondary={
            <Button variant="outlined" startIcon={<DownloadRoundedIcon />} size="small" disabled>
              Export
            </Button>
          }
        >
          <Stack spacing={3}>
            {/* Date filter */}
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

            {/* Summary stat boxes */}
            <Grid container spacing={2}>
              {SUMMARY_STATS.map((s) => (
                <Grid key={s.label} size={{ xs: 12, sm: 6, md: 4 }}>
                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 2.5,
                      border: '1.5px solid',
                      borderColor: alpha(s.color, 0.22),
                      bgcolor: alpha(s.color, 0.04),
                      textAlign: 'center'
                    }}
                  >
                    <Typography variant="h3" sx={{ color: s.color, fontWeight: 800 }}>{s.value}</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{s.label}</Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>

            <Divider />

            {/* Detail table */}
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Bookings</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Check-Ins</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Check-Outs</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Occupied Rooms</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Occupancy %</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Room Revenue</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">F&B Revenue</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Total Revenue</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell colSpan={9}>
                      <Box sx={{ py: 7, textAlign: 'center' }}>
                        <BarChartRoundedIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1.5 }} />
                        <Typography variant="h5" color="text.secondary" sx={{ mb: 0.5 }}>
                          No Report Data
                        </Typography>
                        <Typography variant="body2" color="text.disabled" sx={{ maxWidth: 360, mx: 'auto' }}>
                          Daily MIS data with revenue, occupancy and booking analytics will appear here once the hotel backend is connected.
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
