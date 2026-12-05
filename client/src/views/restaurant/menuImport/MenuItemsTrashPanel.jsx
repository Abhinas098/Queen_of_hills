import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

import { changeMenuItems, fetchMenuItemList } from '../../../api/menuImport';

// The list is cut at this length; search narrows it.
const SHOWN = 200;

// Same rule as the bill: a category containing "bar" is a bar item.
const isBar = (item) => item.category.toLowerCase().includes('bar');

// mode "delete" lists the menu, mode "trash" lists what was deleted in the last 30 days.
export default function MenuItemsTrashPanel({ mode, onChanged, list = fetchMenuItemList, change = changeMenuItems, menu = true }) {
  const isTrash = mode === 'trash';
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all'); // 'all' | 'food' | 'bar'
  const [selected, setSelected] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const load = async () => {
    setBusy(true);
    try {
      setItems(await list(mode));
    } catch (e) {
      setError(e?.message || 'The items could not be loaded');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const words = search.trim().toLowerCase();
  const barCount = items.filter(isBar).length;
  const matches = items
    .filter((item) => kind === 'all' || isBar(item) === (kind === 'bar'))
    .filter((item) => `${item.name} ${item.category} ${item.subCategory}`.toLowerCase().includes(words));
  const allSelected = matches.length > 0 && matches.every((item) => selected.has(item.id));

  const toggle = (ids, on) => {
    setConfirming(false);
    setSelected((previous) => {
      const next = new Set(previous);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  };

  const apply = async () => {
    if (!isTrash && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError('');
    setDone(null);
    setBusy(true);
    try {
      setDone(await change(isTrash ? 'restore' : 'delete', [...selected]));
      setSelected(new Set());
      onChanged();
    } catch (e) {
      setError(e?.message || 'This did not finish. Check the menu before you try again.');
    }
    await load();
  };

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        {isTrash ? 'Deleted items stay here for 30 days and can be restored.' : 'Deleted items go to Trash for 30 days.'}
      </Typography>
      {menu && (
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={kind}
          disabled={busy}
          onChange={(_, value) => {
            if (!value) return;
            setKind(value);
            // Items hidden by the filter must not stay selected.
            setSelected(new Set());
            setConfirming(false);
          }}
          sx={{ bgcolor: '#fff' }}
        >
          <ToggleButton value="all">All ({items.length})</ToggleButton>
          <ToggleButton value="food">Food ({items.length - barCount})</ToggleButton>
          <ToggleButton value="bar">Bar ({barCount})</ToggleButton>
        </ToggleButtonGroup>
      )}

      <Stack spacing={0.75}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
          Search
        </Typography>
        <TextField
          fullWidth
          size="small"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name or category"
          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
        />
      </Stack>

      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Stack direction="row" alignItems="center">
          <Checkbox
            checked={allSelected}
            disabled={busy || !matches.length}
            onChange={(event) =>
              toggle(
                matches.map((item) => item.id),
                event.target.checked
              )
            }
          />
          <Typography variant="body2">
            Select all ({matches.length}) · {selected.size} selected
          </Typography>
        </Stack>
        <Button
          variant="contained"
          color={isTrash ? 'primary' : 'error'}
          disabled={busy || !selected.size}
          onClick={apply}
          sx={{ borderRadius: 2 }}
        >
          {isTrash ? 'Restore' : confirming ? `Yes, delete ${selected.size} item(s)` : 'Delete'}
        </Button>
      </Stack>

      {confirming && <Alert severity="warning">{selected.size} item(s) will be removed from the list. Press the red button again.</Alert>}
      {busy && <LinearProgress />}
      {error && <Alert severity="error">{error}</Alert>}
      {done && (
        <Alert severity={done.failed.length ? 'warning' : 'success'}>
          {done.count} item(s) {isTrash ? 'restored' : 'moved to Trash'}.
          {done.failed.map((entry) => (
            <Box key={entry.name}>
              {entry.name}: {entry.reason}
            </Box>
          ))}
        </Alert>
      )}
      {!busy && !matches.length && (
        <Typography variant="body2" color="text.secondary">
          {isTrash ? 'Trash is empty.' : 'No item found.'}
        </Typography>
      )}

      {matches.slice(0, SHOWN).map((item) => (
        <Stack
          key={item.id}
          component="label"
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{ p: 0.75, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider', cursor: 'pointer' }}
        >
          <Checkbox checked={selected.has(item.id)} disabled={busy} onChange={(event) => toggle([item.id], event.target.checked)} />
          <Box sx={{ minWidth: 0, wordBreak: 'break-word' }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {item.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {[
                item.category,
                item.subCategory,
                item.price === undefined ? '' : `₹${item.price}`,
                isTrash ? `${item.daysLeft} day(s) left` : ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          </Box>
        </Stack>
      ))}
      {matches.length > SHOWN && (
        <Typography variant="caption" color="text.secondary">
          {matches.length - SHOWN} more item(s) are not shown. Search to find them. Select all includes them.
        </Typography>
      )}
    </Stack>
  );
}

MenuItemsTrashPanel.propTypes = {
  mode: PropTypes.oneOf(['delete', 'trash']).isRequired,
  onChanged: PropTypes.func.isRequired,
  list: PropTypes.func,
  change: PropTypes.func,
  menu: PropTypes.bool
};
