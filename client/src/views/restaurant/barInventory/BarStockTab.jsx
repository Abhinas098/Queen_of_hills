import PropTypes from 'prop-types';
import { useEffect, useMemo, useState } from 'react';

import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Grid from '@mui/material/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import { fetchBarStock } from '../../../api/barInventory';
import { SummaryCard } from './barListParts';
import { useBarList } from './barParts';
import { bottlesAndMl } from './barQty';

const TEAL = '#0F766E';
const CARD_BATCH = 48;

// One status per item, worst first.
function statusOf(row) {
  if (row.sealedBottles < 0)
    return { key: 'short', label: 'Short', color: 'error', hint: 'More was sold than entered. Check receipt notes.' };
  if (row.totalMl <= 0) return { key: 'out', label: 'No stock', color: 'error', hint: 'Nothing left' };
  if (row.low) return { key: 'low', label: 'Low', color: 'warning', hint: 'At or below the low stock alert' };
  return { key: 'ok', label: 'In stock', color: 'success', hint: '' };
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'low', label: 'Low' },
  { key: 'out', label: 'No stock' }
];

function Figure({ label, value }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{value}</Typography>
    </Box>
  );
}

Figure.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.node.isRequired };

function StockCard({ row }) {
  const status = statusOf(row);
  const openShare = row.bottleSizeMl > 0 ? Math.min(100, Math.max(0, (row.openMl / row.bottleSizeMl) * 100)) : 0;
  const lost =
    row.removedBottles || row.removedMl ? bottlesAndMl(row.removedBottles * row.bottleSizeMl + row.removedMl, row.bottleSizeMl) : '—';

  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: 2, sm: 2.5 },
        borderRadius: 3,
        height: '100%',
        borderColor: status.key === 'ok' ? 'divider' : `${status.color}.light`
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 16 }} noWrap>
            {row.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {[row.category, `${row.bottleSizeMl} ML bottle`].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
        <Tooltip title={status.hint}>
          <Chip size="small" color={status.color} label={status.label} sx={{ fontWeight: 700 }} />
        </Tooltip>
      </Stack>

      <Stack direction="row" alignItems="flex-end" spacing={2} sx={{ mt: 2 }}>
        <Box>
          <Typography sx={{ fontSize: 30, fontWeight: 800, lineHeight: 1, color: row.sealedBottles < 0 ? 'error.main' : 'text.primary' }}>
            {row.sealedBottles}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            sealed bottles
          </Typography>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0, pb: 0.5 }}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption" color="text.secondary">
              Open bottle
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>
              {row.openMl} / {row.bottleSizeMl} ML
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={openShare}
            sx={{ mt: 0.5, height: 8, borderRadius: 4, bgcolor: '#E2E8F0', '& .MuiLinearProgress-bar': { bgcolor: TEAL, borderRadius: 4 } }}
          />
        </Box>
      </Stack>

      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
        In total: <b>{bottlesAndMl(row.totalMl, row.bottleSizeMl)}</b> ({row.totalMl} ML)
      </Typography>

      <Box
        sx={{
          mt: 2,
          pt: 1.5,
          borderTop: '1px dashed',
          borderColor: 'divider',
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 1
        }}
      >
        <Figure label="Pegs sold" value={`${row.pegMl} ML`} />
        <Figure label="Bottles sold" value={row.bottlesSold} />
        <Figure label="Wastage" value={lost} />
      </Box>
    </Paper>
  );
}

StockCard.propTypes = { row: PropTypes.object.isRequired };

export default function BarStockTab() {
  const { rows, loading, error, reload } = useBarList(fetchBarStock);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const counts = useMemo(() => {
    const keys = rows.map((row) => statusOf(row).key);
    return {
      low: keys.filter((key) => key === 'low').length,
      out: keys.filter((key) => key === 'out' || key === 'short').length,
      sealed: rows.reduce((sum, row) => sum + Math.max(0, row.sealedBottles), 0)
    };
  }, [rows]);

  const shown = rows.filter((row) => {
    const key = statusOf(row).key;
    if (filter === 'low' && key !== 'low') return false;
    if (filter === 'out' && key !== 'out' && key !== 'short') return false;
    const text = `${row.name} ${row.category}`.toLowerCase();
    return text.includes(search.trim().toLowerCase());
  });

  // Cards are drawn in batches as the page is scrolled, as on Menu Items. A search or filter change
  // starts again from the first batch; Refresh keeps the loaded cards.
  const filterKey = JSON.stringify([search, filter]);
  const [cardBatch, setCardBatch] = useState({ key: filterKey, limit: CARD_BATCH });
  if (cardBatch.key !== filterKey) setCardBatch({ key: filterKey, limit: CARD_BATCH });
  const cardLimit = cardBatch.key === filterKey ? cardBatch.limit : CARD_BATCH;
  const hasMoreCards = shown.length > cardLimit;
  const showMoreCards = () => setCardBatch((prev) => ({ ...prev, limit: prev.limit + CARD_BATCH }));

  // Observed again after each batch, so a tall screen keeps loading until the marker is off screen.
  const [moreCardsEl, setMoreCardsEl] = useState(null);
  useEffect(() => {
    if (!moreCardsEl || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setCardBatch((prev) => ({ ...prev, limit: prev.limit + CARD_BATCH }));
      },
      { rootMargin: '400px' }
    );
    observer.observe(moreCardsEl);
    return () => observer.disconnect();
  }, [moreCardsEl, cardLimit]);

  return (
    <Stack spacing={2}>
      <Grid container spacing={1.5}>
        <Grid size={{ xs: 6, md: 3 }}>
          <SummaryCard icon={LiquorRoundedIcon} label="Bar items" value={rows.length} tone={TEAL} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <SummaryCard icon={Inventory2RoundedIcon} label="Sealed bottles" value={counts.sealed} tone="#2563EB" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <SummaryCard icon={WarningAmberRoundedIcon} label="Low stock" value={counts.low} tone="#D97706" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <SummaryCard icon={ErrorOutlineRoundedIcon} label="No stock or short" value={counts.out} tone="#DC2626" />
        </Grid>
      </Grid>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
        <TextField
          size="small"
          placeholder="Search item or category"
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
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_, value) => value && setFilter(value)}>
            {FILTERS.map((entry) => (
              <ToggleButton key={entry.key} value={entry.key} sx={{ px: 1.5, textTransform: 'none', fontWeight: 700 }}>
                {entry.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Button startIcon={<RefreshRoundedIcon />} onClick={reload} disabled={loading}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
      {loading && !rows.length && (
        <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      )}
      {!loading && !error && !rows.length && (
        <Paper variant="outlined" sx={{ p: 4, borderRadius: 3, textAlign: 'center' }}>
          <LocalBarRoundedIcon sx={{ fontSize: 40, color: 'text.disabled' }} />
          <Typography sx={{ fontWeight: 700, mt: 1 }}>No bar items yet</Typography>
          <Typography variant="body2" color="text.secondary">
            Turn on &quot;Bar Item&quot; when you add a menu item, then add stock with a receipt note.
          </Typography>
        </Paper>
      )}
      {rows.length > 0 && !shown.length && <Alert severity="info">No item matches this search or filter.</Alert>}

      <Grid container spacing={1.5}>
        {shown.slice(0, cardLimit).map((row) => (
          <Grid key={row._id} size={{ xs: 12, sm: 6, lg: 4 }}>
            <StockCard row={row} />
          </Grid>
        ))}
      </Grid>
      {hasMoreCards && (
        <Stack ref={setMoreCardsEl} alignItems="center" spacing={0.75} sx={{ py: 2 }}>
          <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700 }}>
            Showing {cardLimit} of {shown.length} items
          </Typography>
          <Button variant="outlined" color="secondary" onClick={showMoreCards} sx={{ borderRadius: 2, px: 3 }}>
            Load More
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
