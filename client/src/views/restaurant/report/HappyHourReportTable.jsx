import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

// A titled table of the Happy Hour report. columns: { key, header, align, render(row) }.
// totals: { [column key]: what the last line shows }.
export default function HappyHourReportTable({ title, subtitle, columns, rows, rowKey, totals }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', borderColor: '#DDD6FE' }}>
      <Box sx={{ px: 2, py: 1.5, borderBottom: '1px solid #DDD6FE' }}>
        <Typography variant="h4" sx={{ fontWeight: 800, color: '#4C1D95' }}>
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {subtitle}
        </Typography>
      </Box>
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: '#F5F3FF' }}>
              {columns.map((c) => (
                <TableCell
                  key={c.key}
                  align={c.align}
                  sx={{ py: 1.25, fontSize: 11.5, fontWeight: 800, color: '#5B21B6', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}
                >
                  {c.header}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row[rowKey]} hover sx={{ '&:nth-of-type(even)': { bgcolor: '#FCFBFF' } }}>
                {columns.map((c) => (
                  <TableCell key={c.key} align={c.align} sx={{ py: 1.25, whiteSpace: 'nowrap', borderColor: '#EDE9FE' }}>
                    {c.render ? c.render(row) : row[c.key]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          {totals && (
            <TableFooter>
              <TableRow sx={{ bgcolor: '#F5F3FF' }}>
                {columns.map((c, index) => (
                  <TableCell key={c.key} align={c.align} sx={{ py: 1.25, fontSize: 14, fontWeight: 800, color: '#1E293B', whiteSpace: 'nowrap', borderBottom: 'none' }}>
                    {index === 0 ? <Stack>Total</Stack> : totals[c.key]}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </TableContainer>
    </Paper>
  );
}

HappyHourReportTable.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  columns: PropTypes.array.isRequired,
  rows: PropTypes.array.isRequired,
  rowKey: PropTypes.string.isRequired,
  totals: PropTypes.object
};
