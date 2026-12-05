import { useState } from 'react';
import { useDispatch } from 'react-redux';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import PauseCircleRoundedIcon from '@mui/icons-material/PauseCircleRounded';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';

import { fetchBarItems } from '../../../api/barInventory';
import { openSnackbar } from '../../../store/slices/snackbar';
import BarItemDialog from './BarItemDialog';
import { BarTable, useBarList } from './barParts';
import { ListToolbar, SummaryCards, matchesSearch } from './barListParts';

const COLUMNS = ['Item', 'Category', 'Bottle Size', 'Low Stock Alert', 'Status', ''];
const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'Active', match: (row) => row.active },
  { key: 'off', label: 'Off', match: (row) => !row.active }
];

export default function BarItemsTab() {
  const dispatch = useDispatch();
  const { rows, loading, error, reload } = useBarList(fetchBarItems);
  // null: closed. { item: null }: adding. { item }: editing.
  const [target, setTarget] = useState(null);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const shown = rows.filter((row) => match(row) && matchesSearch(search, row.name, row.category));
  const cards = [
    { icon: LiquorRoundedIcon, label: 'Bar items', value: rows.length, tone: '#0F766E' },
    { icon: CheckCircleRoundedIcon, label: 'Active', value: rows.filter((row) => row.active).length, tone: '#16A34A' },
    {
      icon: NotificationsActiveRoundedIcon,
      label: 'With low stock alert',
      value: rows.filter((row) => row.reorderBottles).length,
      tone: '#D97706'
    },
    { icon: PauseCircleRoundedIcon, label: 'Switched off', value: rows.filter((row) => !row.active).length, tone: '#64748B' }
  ];

  const handleSaved = (message) => {
    setTarget(null);
    dispatch(openSnackbar({ open: true, message, severity: 'success' }));
    reload();
  };

  return (
    <Stack spacing={1.5}>
      <SummaryCards cards={cards} />
      <ListToolbar
        search={search}
        onSearch={setSearch}
        placeholder="Search item or category"
        filters={FILTERS.map((entry) => ({ ...entry, count: rows.filter(entry.match).length }))}
        filter={filter}
        onFilter={setFilter}
        actionLabel="Add Bar Item"
        onAction={() => setTarget({ item: null })}
      />
      <BarTable
        columns={COLUMNS}
        loading={loading}
        error={error}
        count={shown.length}
        empty={rows.length ? 'Nothing matches this search or filter.' : 'No bar items yet.'}
      >
        {shown.map((item) => (
          <TableRow key={item._id} hover sx={{ opacity: item.active ? 1 : 0.6 }}>
            <TableCell sx={{ fontWeight: 700 }}>{item.name}</TableCell>
            <TableCell>{item.category || '—'}</TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap' }}>{item.bottleSizeMl} ML</TableCell>
            <TableCell>{item.reorderBottles ? `${item.reorderBottles} bottles` : '—'}</TableCell>
            <TableCell>
              <Chip size="small" color={item.active ? 'success' : 'default'} label={item.active ? 'Active' : 'Off'} />
            </TableCell>
            <TableCell align="right">
              <IconButton size="small" aria-label={`Edit ${item.name}`} onClick={() => setTarget({ item })}>
                <EditRoundedIcon fontSize="small" />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </BarTable>
      {target && <BarItemDialog item={target.item} onClose={() => setTarget(null)} onSaved={handleSaved} />}
    </Stack>
  );
}
