import { useState } from 'react';
import { useDispatch } from 'react-redux';

import AddCircleRoundedIcon from '@mui/icons-material/AddCircleRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import RemoveCircleRoundedIcon from '@mui/icons-material/RemoveCircleRounded';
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

import { cancelBarCount, fetchBarCounts } from '../../../api/barInventory';
import { openSnackbar } from '../../../store/slices/snackbar';
import BarCountDialog from './BarCountDialog';
import { BarTable, useBarList } from './barParts';
import { ListToolbar, SummaryCards, matchesSearch } from './barListParts';
import { bottlesAndMl } from './barQty';

const COLUMNS = ['Counted At', 'Item', 'In System', 'Counted', 'Difference', 'Note', 'Counted By', 'Status', ''];
const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'less', label: 'Less', match: (row) => row.status !== 'cancelled' && row.diffMl < 0 },
  { key: 'more', label: 'More', match: (row) => row.status !== 'cancelled' && row.diffMl > 0 },
  { key: 'same', label: 'Matches', match: (row) => row.status !== 'cancelled' && row.diffMl === 0 },
  { key: 'cancelled', label: 'Cancelled', match: (row) => row.status === 'cancelled' }
];

export default function BarCountTab() {
  const dispatch = useDispatch();
  const { rows, loading, error, reload } = useBarList(fetchBarCounts);
  const [adding, setAdding] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter((row) => match(row) && matchesSearch(search, row.itemName, row.note, row.createdBy));
  const countOf = (key) => rows.filter(FILTERS.find((entry) => entry.key === key).match).length;
  const cards = [
    { icon: FactCheckRoundedIcon, label: 'Counts', value: rows.length - countOf('cancelled'), tone: '#0F766E' },
    { icon: CheckCircleRoundedIcon, label: 'Matched', value: countOf('same'), tone: '#16A34A' },
    { icon: RemoveCircleRoundedIcon, label: 'Found less', value: countOf('less'), tone: '#DC2626' },
    { icon: AddCircleRoundedIcon, label: 'Found more', value: countOf('more'), tone: '#D97706' }
  ];

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await cancelBarCount(cancelTarget._id);
      notify('Count cancelled', 'success');
    } catch (e) {
      notify(e?.message || 'Could not cancel the count', 'error');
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
        placeholder="Search item, note or name"
        filters={FILTERS.map((entry) => ({ ...entry, count: rows.filter(entry.match).length }))}
        filter={filter}
        onFilter={setFilter}
        actionLabel="New Count"
        onAction={() => setAdding(true)}
      />

      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing matches this search or filter.' : 'No physical counts yet.'}
      >
        {shown.map((count) => (
          <TableRow key={count._id} hover sx={{ opacity: count.status === 'cancelled' ? 0.55 : 1 }}>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>{new Date(count.createdAt).toLocaleString('en-IN')}</TableCell>
            <TableCell sx={{ fontWeight: 700 }}>
              {count.itemName} — {count.bottleSizeMl} ML
            </TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>
              {count.systemBottles} btl + {count.systemMl} ML
            </TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>
              {count.countedBottles} btl + {count.countedMl} ML
            </TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>
              <Chip
                size="small"
                color={count.diffMl < 0 ? 'error' : count.diffMl > 0 ? 'warning' : 'success'}
                label={
                  count.diffMl === 0
                    ? 'Matches'
                    : `${count.diffMl < 0 ? 'Less' : 'More'}: ${bottlesAndMl(Math.abs(count.diffMl), count.bottleSizeMl)}`
                }
              />
            </TableCell>
            <TableCell sx={{ minWidth: 140 }}>{count.note || '—'}</TableCell>
            <TableCell>{count.createdBy || '—'}</TableCell>
            <TableCell>{count.status === 'cancelled' ? 'Cancelled' : 'Active'}</TableCell>
            <TableCell align="right">
              {count.status !== 'cancelled' && (
                <IconButton size="small" color="error" aria-label="Cancel count" onClick={() => setCancelTarget(count)}>
                  <BlockRoundedIcon fontSize="small" />
                </IconButton>
              )}
            </TableCell>
          </TableRow>
        ))}
      </BarTable>

      {adding && (
        <BarCountDialog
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
            Cancel this count of {cancelTarget?.itemName}? The stock goes back to the figure worked out without it.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setCancelTarget(null)} disabled={cancelling}>
            Keep It
          </Button>
          <Button color="error" variant="contained" onClick={handleCancel} disabled={cancelling}>
            Cancel Count
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
