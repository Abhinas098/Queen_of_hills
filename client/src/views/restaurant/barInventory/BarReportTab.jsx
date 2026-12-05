import { useCallback, useMemo, useState } from 'react';

import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SummarizeRoundedIcon from '@mui/icons-material/SummarizeRounded';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

import { fetchBarReport } from '../../../api/barInventory';
import { exportReportToExcel } from '../../../utils/reportExport';
import BarHistoryReport from './BarHistoryReport';
import { BarTable, useBarList } from './barParts';
import { bottlesAndMl } from './barQty';
import { DateRangeBar, FLOW, FlowCards, amountColor, today } from './barReportParts';

const COLUMNS = ['Item', 'Bottle Size', ...FLOW.map((step) => step.label)];
const MOVES = ['purchase', 'sale', 'wastage', 'countDiff'];

// All items together, in ML (items have different bottle sizes).
const totalMlText = (ml) => `${Math.round(ml).toLocaleString('en-IN')} ML`;

// "+ " or "− " in front of an amount that moved stock.
const signOf = (key, sign, value) => {
  if (!value) return '';
  if (key === 'countDiff') return value > 0 ? '+ ' : '− ';
  return sign ? `${sign} ` : '';
};

function SummaryReport() {
  const [range, setRange] = useState(() => ({ from: today(), to: today() }));
  const { from, to } = range;
  const loader = useCallback(() => (from && to ? fetchBarReport({ from, to }) : Promise.resolve([])), [from, to]);
  const { rows, loading, error } = useBarList(loader);
  const [search, setSearch] = useState('');
  const [movedOnly, setMovedOnly] = useState(false);
  const [exportError, setExportError] = useState('');

  const shown = useMemo(
    () =>
      rows.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase()) && (!movedOnly || MOVES.some((key) => row[key]))),
    [rows, search, movedOnly]
  );
  const totals = useMemo(() => Object.fromEntries(FLOW.map(({ key }) => [key, shown.reduce((sum, row) => sum + row[key], 0)])), [shown]);

  const handleExport = async () => {
    setExportError('');
    try {
      await exportReportToExcel({
        fileName: `bar-stock-report-${from}-to-${to}`,
        sheetName: 'Bar Stock',
        title: 'Bar Stock Report',
        subtitle: `From ${from} to ${to}`,
        columns: [
          { key: 'name', header: 'Item', width: 28 },
          { key: 'bottleSize', header: 'Bottle Size (ML)', width: 16 },
          ...FLOW.map((step) => ({ key: step.key, header: step.label, width: 22 }))
        ],
        rows: shown.map((row) => ({
          name: row.name,
          bottleSize: row.bottleSizeMl,
          ...Object.fromEntries(FLOW.map(({ key }) => [key, bottlesAndMl(row[key], row.bottleSizeMl)]))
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
          <Stack direction="row" justifyContent="flex-end">
            <Button variant="outlined" startIcon={<FileDownloadRoundedIcon />} onClick={handleExport} disabled={loading || !shown.length}>
              Excel
            </Button>
          </Stack>
        </Grid>
      </DateRangeBar>

      {rows.length > 0 && <FlowCards totals={totals} format={totalMlText} />}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <TextField
          size="small"
          placeholder="Search item"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon fontSize="small" />
              </InputAdornment>
            )
          }}
        />
        <FormControlLabel
          control={<Switch checked={movedOnly} onChange={(e) => setMovedOnly(e.target.checked)} />}
          label={<Typography variant="body2">Only items with movement</Typography>}
        />
      </Stack>

      {exportError && <Alert severity="error">{exportError}</Alert>}

      <BarTable columns={COLUMNS} loading={loading} error={error} count={shown.length} empty="No data for these dates.">
        {shown.map((row) => (
          <TableRow key={row._id} hover>
            <TableCell sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{row.name}</TableCell>
            <TableCell sx={{ whiteSpace: 'nowrap', color: 'text.secondary' }}>{row.bottleSizeMl} ML</TableCell>
            {FLOW.map(({ key, sign }) => {
              const value = row[key];
              const ends = key === 'opening' || key === 'closing';
              return (
                <TableCell
                  key={key}
                  sx={{
                    whiteSpace: 'nowrap',
                    fontWeight: key === 'closing' ? 800 : 600,
                    color: ends ? 'text.primary' : amountColor(key, value),
                    bgcolor: key === 'closing' ? '#F0FDFA' : undefined
                  }}
                >
                  {signOf(key, sign, value)}
                  {bottlesAndMl(ends ? value : Math.abs(value), row.bottleSizeMl)}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </BarTable>
      <Typography variant="caption" color="text.secondary">
        Closing = Opening + Purchase − Sale − Wastage &amp; Other ± Count Difference. Days are calendar days.
      </Typography>
    </Stack>
  );
}

const VIEWS = [
  { key: 'summary', label: 'Summary', icon: SummarizeRoundedIcon, Component: SummaryReport },
  { key: 'history', label: 'Item History', icon: HistoryRoundedIcon, Component: BarHistoryReport }
];

export default function BarReportTab() {
  const [view, setView] = useState('summary');
  const ActiveView = VIEWS.find((entry) => entry.key === view).Component;

  return (
    <Stack spacing={2}>
      <ToggleButtonGroup exclusive size="small" color="primary" value={view} onChange={(_, value) => value && setView(value)}>
        {VIEWS.map(({ key, label, icon: Icon }) => (
          <ToggleButton key={key} value={key} sx={{ px: 2, gap: 0.75, textTransform: 'none', fontWeight: 700 }}>
            <Icon fontSize="small" />
            {label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <ActiveView />
    </Stack>
  );
}
