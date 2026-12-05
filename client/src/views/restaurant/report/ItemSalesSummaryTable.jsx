import PropTypes from 'prop-types';

import CircularProgress from '@mui/material/CircularProgress';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';

const money = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ItemSalesSummaryTable({ rows, firstNumber, loading }) {
  return (
    <TableContainer sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5, whiteSpace: 'nowrap' } }}>
            <TableCell align="center" sx={{ width: 60 }}>S.No</TableCell>
            <TableCell>Item</TableCell>
            <TableCell>Category</TableCell>
            <TableCell align="center">Qty Sold</TableCell>
            <TableCell align="center">Bills</TableCell>
            <TableCell align="right">Avg Rate</TableCell>
            <TableCell align="right">Amount</TableCell>
            <TableCell align="right">Share</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {loading || !rows.length ? (
            <TableRow>
              <TableCell colSpan={8} align="center" sx={{ py: 8, color: '#64748B', fontWeight: 600 }}>
                {loading ? <CircularProgress size={36} sx={{ color: '#DE5A3D' }} /> : 'No item sales found for these filters.'}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row, index) => (
              <TableRow key={row.key} hover>
                <TableCell align="center" sx={{ color: '#64748B' }}>{firstNumber + index}</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#0F172A' }}>{row.particular}</TableCell>
                <TableCell sx={{ color: '#475569' }}>{row.category}</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, color: '#DE5A3D' }}>{row.quantity}</TableCell>
                <TableCell align="center">{row.bills}</TableCell>
                <TableCell align="right">{money(row.avgRate)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 800, color: '#059669' }}>{money(row.amount)}</TableCell>
                <TableCell align="right" sx={{ color: '#64748B' }}>{row.share}%</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

ItemSalesSummaryTable.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  firstNumber: PropTypes.number.isRequired,
  loading: PropTypes.bool.isRequired
};
