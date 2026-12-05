import { Fragment, useState } from 'react';
import { useDispatch } from 'react-redux';

import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';

import { cancelBarReceiptNote, fetchBarReceiptNotes } from '../../../api/barInventory';
import useAuth from '../../../hooks/useAuth';
import { openSnackbar } from '../../../store/slices/snackbar';
import BarReceiptDialog from './BarReceiptDialog';
import { BarTable, money, useBarList } from './barParts';
import { ListToolbar, SummaryCards, matchesSearch } from './barListParts';

const COLUMNS = ['Voucher No.', 'Invoice Date', 'Supplier', 'Invoice No.', 'Bottles', 'Total (₹)', 'Status', ''];

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'Active', match: (row) => row.status !== 'cancelled' },
  { key: 'cancelled', label: 'Cancelled', match: (row) => row.status === 'cancelled' }
];

const bottlesOf = (note) => note.items.reduce((sum, line) => sum + line.bottles, 0);

const fmtDate = (value) => new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC' });

export default function BarReceiptTab() {
  const dispatch = useDispatch();
  const { modules } = useAuth();
  // With Inventory Transfer on, Bar stock comes from Main Inventory: old receipt notes stay as history only.
  const closed = !!modules?.includes('inventory-transfer');
  const { rows, loading, error, reload } = useBarList(fetchBarReceiptNotes);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter(
    (row) =>
      match(row) &&
      matchesSearch(search, row.voucherNumber, row.supplierName, row.supplierInvoiceNumber, ...row.items.map((i) => i.itemName))
  );
  // Totals leave cancelled notes out.
  const active = rows.filter((row) => row.status !== 'cancelled');
  const sum = (value) => active.reduce((total, row) => total + value(row), 0);
  const cards = [
    { icon: ReceiptLongRoundedIcon, label: 'Receipt notes', value: active.length, tone: '#0F766E' },
    { icon: Inventory2RoundedIcon, label: 'Bottles bought', value: sum(bottlesOf), tone: '#2563EB' },
    { icon: CurrencyRupeeRoundedIcon, label: 'Total purchase (₹)', value: money(sum((row) => row.grandTotal)), tone: '#16A34A' },
    { icon: PercentRoundedIcon, label: 'Total VAT (₹)', value: money(sum((row) => row.totalTax)), tone: '#D97706' }
  ];

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelBarReceiptNote(cancelTarget._id);
      notify('Receipt note cancelled', 'success');
    } catch (e) {
      notify(e?.message || 'Could not cancel the receipt note', 'error');
    } finally {
      setCancelling(false);
      setCancelTarget(null);
      reload();
    }
  };

  return (
    <Stack spacing={1.5}>
      <SummaryCards cards={cards} />
      <ListToolbar
        search={search}
        onSearch={setSearch}
        placeholder="Search voucher, supplier, invoice or item"
        filters={FILTERS.map((entry) => ({ ...entry, count: rows.filter(entry.match).length }))}
        filter={filter}
        onFilter={setFilter}
        actionLabel="New Receipt Note"
        onAction={closed ? undefined : () => setAdding(true)}
      />

      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing matches this search or filter.' : 'No receipt notes yet.'}
      >
        {shown.map((note) => (
          <Fragment key={note._id}>
            <TableRow hover sx={{ opacity: note.status === 'cancelled' ? 0.55 : 1 }}>
              <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{note.voucherNumber}</TableCell>
              <TableCell>{fmtDate(note.invoiceDate)}</TableCell>
              <TableCell>{note.supplierName}</TableCell>
              <TableCell>{note.supplierInvoiceNumber || '—'}</TableCell>
              <TableCell>{bottlesOf(note)}</TableCell>
              <TableCell sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>₹{money(note.grandTotal)}</TableCell>
              <TableCell>
                <Chip
                  size="small"
                  color={note.status === 'cancelled' ? 'error' : 'success'}
                  label={note.status === 'cancelled' ? 'Cancelled' : 'Active'}
                />
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                <IconButton size="small" aria-label="View items" onClick={() => setOpenId(openId === note._id ? '' : note._id)}>
                  <VisibilityRoundedIcon fontSize="small" />
                </IconButton>
                {note.status !== 'cancelled' && (
                  <IconButton size="small" color="error" aria-label="Cancel receipt note" onClick={() => setCancelTarget(note)}>
                    <BlockRoundedIcon fontSize="small" />
                  </IconButton>
                )}
              </TableCell>
            </TableRow>
            {openId === note._id && (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} sx={{ bgcolor: 'grey.50' }}>
                  {note.items.map((line, index) => (
                    <Typography key={index} variant="body2">
                      {line.itemName} {line.bottleSizeMl} ML — {line.bottles} × ₹{money(line.rate)}, discount ₹{money(line.discount)}, VAT{' '}
                      {line.taxRate}% = ₹{money(line.totalAmount)}
                    </Typography>
                  ))}
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        ))}
      </BarTable>

      {adding && (
        <BarReceiptDialog
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            notify(message, 'success');
            reload();
          }}
        />
      )}

      <Dialog open={Boolean(cancelTarget)} onClose={cancelling ? undefined : () => setCancelTarget(null)} maxWidth="xs" fullWidth>
        <DialogContent>
          <DialogContentText>
            Cancel receipt note {cancelTarget?.voucherNumber}? Its bottles are removed from the bar stock. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setCancelTarget(null)} disabled={cancelling}>
            Keep It
          </Button>
          <Button color="error" variant="contained" onClick={handleCancel} disabled={cancelling}>
            Cancel Receipt Note
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
