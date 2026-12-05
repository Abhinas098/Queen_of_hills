import { useCallback, useState } from 'react';

import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import WineBarRoundedIcon from '@mui/icons-material/WineBarRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchBarHistory, fetchBarItems } from '../../../api/barInventory';
import { exportReportToExcel } from '../../../utils/reportExport';
import { ENTRY_TYPES } from './barEntryTypes';
import { BarTable, useBarList } from './barParts';
import { bottlesAndMl } from './barQty';
import { DateRangeBar, FLOW, FlowCards, today } from './barReportParts';

const TYPES = { purchase: 'Purchase', sale: 'Sale', ...ENTRY_TYPES, count: 'Physical Count' };
const TYPE_LOOK = {
  purchase: { color: '#16A34A', icon: AddShoppingCartRoundedIcon },
  sale: { color: '#2563EB', icon: LocalBarRoundedIcon },
  count: { color: '#7C3AED', icon: FactCheckRoundedIcon }
};
const ENTRY_LOOK = { color: '#D97706', icon: WineBarRoundedIcon };
const lookOf = (type) => TYPE_LOOK[type] || ENTRY_LOOK;

const FILTERS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'purchase', label: 'Purchase', match: (type) => type === 'purchase' },
  { key: 'sale', label: 'Sale', match: (type) => type === 'sale' },
  { key: 'wastage', label: 'Wastage & Other', match: (type) => Boolean(ENTRY_TYPES[type]) },
  { key: 'count', label: 'Physical Count', match: (type) => type === 'count' }
];
const COLUMNS = ['Date & Time', 'Type', 'Reference', 'Details', 'In', 'Out', 'Balance'];

const whenText = (row) => {
  const day = row.day.split('-').reverse().join('-');
  if (!row.time) return day;
  return `${day} ${new Date(row.time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`;
};

const referenceText = (row) => [row.billNo, row.reference].filter(Boolean).join(' · ');
const inText = (row, size) => (row.ml > 0 ? bottlesAndMl(row.ml, size) : '');
const outText = (row, size) => (row.ml < 0 ? bottlesAndMl(-row.ml, size) : '');

export default function BarHistoryReport() {
  const { rows: items, loading: itemsLoading, error: itemError } = useBarList(fetchBarItems);
  const [item, setItem] = useState(null);
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const { from, to } = range;
  const [filter, setFilter] = useState('all');
  const [exportError, setExportError] = useState('');
  const itemId = item?._id || '';

  // useBarList keeps a list; the history is held as a list of one.
  const loader = useCallback(
    () => (itemId && from && to ? fetchBarHistory({ item: itemId, from, to }).then((data) => [data]) : Promise.resolve([])),
    [itemId, from, to]
  );
  const { rows: results, loading, error } = useBarList(loader);

  const history = results[0]?.item?._id === itemId ? results[0] : null;
  const size = history?.item.bottleSizeMl;
  const match = FILTERS.find((entry) => entry.key === filter).match;
  const rows = history ? history.rows.filter((row) => match(row.type)) : [];
  const countOf = (key) => (history ? history.rows.filter((row) => FILTERS.find((entry) => entry.key === key).match(row.type)).length : 0);

  const handleExport = async () => {
    setExportError('');
    try {
      await exportReportToExcel({
        fileName: `bar-item-history-${history.item.name}-${from}-to-${to}`,
        sheetName: 'Item History',
        title: `${history.item.name} — ${size} ML`,
        subtitle: `From ${from} to ${to}. ${FLOW.map(({ key, label }) => `${label}: ${bottlesAndMl(history.summary[key], size)}`).join(', ')}`,
        columns: [
          { key: 'when', header: 'Date & Time', width: 20 },
          { key: 'type', header: 'Type', width: 22 },
          { key: 'reference', header: 'Reference', width: 30 },
          { key: 'detail', header: 'Details', width: 48 },
          { key: 'in', header: 'In', width: 18 },
          { key: 'out', header: 'Out', width: 18 },
          { key: 'balance', header: 'Balance', width: 18 }
        ],
        rows: rows.map((row) => ({
          when: whenText(row),
          type: TYPES[row.type] || row.type,
          reference: referenceText(row),
          detail: row.detail,
          in: inText(row, size),
          out: outText(row, size),
          balance: bottlesAndMl(row.balance, size)
        }))
      });
    } catch (e) {
      setExportError(e?.message || 'Could not make the Excel file');
    }
  };

  return (
    <Stack spacing={2}>
      <DateRangeBar from={from} to={to} onChange={setRange}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Bar Item
            </Typography>
            <Autocomplete
              size="small"
              loading={itemsLoading}
              options={items}
              value={item}
              onChange={(_, value) => setItem(value)}
              getOptionLabel={(option) => `${option.name} — ${option.bottleSizeMl} ML`}
              isOptionEqualToValue={(option, value) => option._id === value._id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  placeholder="Search a bar item"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              )}
            />
          </Stack>
        </Grid>
      </DateRangeBar>

      {(itemError || exportError) && <Alert severity="error">{itemError || exportError}</Alert>}

      {!item && (
        <Paper variant="outlined" sx={{ p: 4, borderRadius: 3, textAlign: 'center' }}>
          <LiquorRoundedIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
          <Typography sx={{ fontWeight: 700, mt: 1 }}>Select a bar item</Typography>
          <Typography variant="body2" color="text.secondary">
            See every purchase, sale, wastage and count of one bottle, with the stock after each.
          </Typography>
        </Paper>
      )}

      {item && (
        <>
          {history && <FlowCards totals={history.summary} format={(ml) => bottlesAndMl(ml, size)} />}

          <Stack direction="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={1}>
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {FILTERS.map((entry) => (
                <Chip
                  key={entry.key}
                  clickable
                  label={`${entry.label} (${countOf(entry.key)})`}
                  color={filter === entry.key ? 'primary' : 'default'}
                  variant={filter === entry.key ? 'filled' : 'outlined'}
                  onClick={() => setFilter(entry.key)}
                  sx={{ fontWeight: 700 }}
                />
              ))}
            </Stack>
            <Button variant="outlined" startIcon={<FileDownloadRoundedIcon />} onClick={handleExport} disabled={loading || !rows.length}>
              Excel
            </Button>
          </Stack>

          <BarTable columns={COLUMNS} loading={loading} error={error} count={rows.length} empty="Nothing happened for this selection.">
            {rows.map((row, index) => {
              const look = lookOf(row.type);
              const Icon = look.icon;
              return (
                <TableRow key={`${row.day}-${row.type}-${index}`} hover>
                  <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>{whenText(row)}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box
                        sx={{
                          width: 28,
                          height: 28,
                          borderRadius: 1.5,
                          bgcolor: `${look.color}1A`,
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        <Icon sx={{ fontSize: 16, color: look.color }} />
                      </Box>
                      <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {TYPES[row.type] || row.type}
                      </Typography>
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ minWidth: 150 }}>{referenceText(row) || '—'}</TableCell>
                  <TableCell sx={{ minWidth: 200, color: 'text.secondary' }}>{row.detail || '—'}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', color: 'success.dark', fontWeight: 700 }}>
                    {row.ml > 0 ? `+ ${inText(row, size)}` : ''}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', color: 'error.main', fontWeight: 700 }}>
                    {row.ml < 0 ? `− ${outText(row, size)}` : ''}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 800, color: row.balance < 0 ? 'error.main' : 'text.primary' }}>
                    {bottlesAndMl(row.balance, size)}
                  </TableCell>
                </TableRow>
              );
            })}
          </BarTable>
        </>
      )}
    </Stack>
  );
}
