import { useState } from 'react';
import { useDispatch } from 'react-redux';

import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import ListAltRoundedIcon from '@mui/icons-material/ListAltRounded';
import WaterDropRoundedIcon from '@mui/icons-material/WaterDropRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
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

import { cancelBarEntry, fetchBarEntries } from '../../../api/barInventory';
import { openSnackbar } from '../../../store/slices/snackbar';
import BarEntryDialog from './BarEntryDialog';
import { ENTRY_TYPES } from './barEntryTypes';
import { BarTable, useBarList } from './barParts';
import { ListToolbar, SummaryCards, matchesSearch } from './barListParts';

const COLUMNS = ['Date', 'Item', 'Type', 'Sealed Bottles', 'ML', 'Reason', 'Entered By', 'Status', ''];
const TYPE_COLORS = { breakage: 'error', wastage: 'warning', complimentary: 'secondary', return: 'primary' };
const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  ...Object.entries(ENTRY_TYPES).map(([type, label]) => ({ key: type, label, match: (row) => row.type === type })),
  { key: 'cancelled', label: 'Cancelled', match: (row) => row.status === 'cancelled' }
];

export default function BarEntriesTab() {
  const dispatch = useDispatch();
  const { rows, loading, error, reload } = useBarList(fetchBarEntries);
  const [adding, setAdding] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter((row) => match(row) && matchesSearch(search, row.itemName, row.reason, row.createdBy));
  // Totals leave cancelled entries out.
  const active = rows.filter((row) => row.status !== 'cancelled');
  const sum = (list, key) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const cards = [
    { icon: ListAltRoundedIcon, label: 'Entries', value: active.length, tone: '#0F766E' },
    { icon: LiquorRoundedIcon, label: 'Sealed bottles out', value: sum(active, 'bottles'), tone: '#DC2626' },
    { icon: WaterDropRoundedIcon, label: 'Loose ML out', value: sum(active, 'ml'), tone: '#D97706' },
    {
      icon: CardGiftcardRoundedIcon,
      label: 'Complimentary entries',
      value: active.filter((row) => row.type === 'complimentary').length,
      tone: '#7C3AED'
    }
  ];

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelBarEntry(cancelTarget._id);
      notify('Entry cancelled', 'success');
    } catch (e) {
      notify(e?.message || 'Could not cancel the entry', 'error');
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
        placeholder="Search item, reason or name"
        filters={FILTERS.map((entry) => ({ ...entry, count: rows.filter(entry.match).length }))}
        filter={filter}
        onFilter={setFilter}
        actionLabel="New Entry"
        onAction={() => setAdding(true)}
      />

      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing matches this search or filter.' : 'No entries yet.'}
      >
        {shown.map((entry) => (
          <TableRow key={entry._id} hover sx={{ opacity: entry.status === 'cancelled' ? 0.55 : 1 }}>
            <TableCell>{new Date(entry.date).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</TableCell>
            <TableCell sx={{ fontWeight: 700 }}>
              {entry.itemName} — {entry.bottleSizeMl} ML
            </TableCell>
            <TableCell>
              <Chip
                size="small"
                variant="outlined"
                color={TYPE_COLORS[entry.type] || 'default'}
                label={ENTRY_TYPES[entry.type] || entry.type}
                sx={{ fontWeight: 700 }}
              />
            </TableCell>
            <TableCell>{entry.bottles}</TableCell>
            <TableCell>{entry.ml}</TableCell>
            <TableCell sx={{ minWidth: 180 }}>{entry.reason}</TableCell>
            <TableCell>{entry.createdBy || '—'}</TableCell>
            <TableCell>
              <Chip
                size="small"
                color={entry.status === 'cancelled' ? 'error' : 'success'}
                label={entry.status === 'cancelled' ? 'Cancelled' : 'Active'}
              />
            </TableCell>
            <TableCell align="right">
              {entry.status !== 'cancelled' && (
                <IconButton size="small" color="error" aria-label="Cancel entry" onClick={() => setCancelTarget(entry)}>
                  <BlockRoundedIcon fontSize="small" />
                </IconButton>
              )}
            </TableCell>
          </TableRow>
        ))}
      </BarTable>

      {adding && (
        <BarEntryDialog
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
          <DialogContentText>Cancel this entry of {cancelTarget?.itemName}? The quantity returns to the bar stock.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setCancelTarget(null)} disabled={cancelling}>
            Keep It
          </Button>
          <Button color="error" variant="contained" onClick={handleCancel} disabled={cancelling}>
            Cancel Entry
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
