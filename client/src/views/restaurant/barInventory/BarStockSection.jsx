import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';

import { BarField } from './barParts';
import { NEW_ITEM, OTHER, SIZES } from './useBarMenuLink';

// "One sale takes" typed by hand: ML or a full bottle, and how much.
function TakeFields({ use, qty, onChange }) {
  return (
    <Grid container spacing={1.5}>
      <Grid size={{ xs: 12, sm: 7 }}>
        <BarField
          select
          label="One Sale Takes"
          value={use}
          onChange={(e) => onChange({ use: e.target.value, qty: e.target.value === 'bottle' ? '1' : '' })}
        >
          <MenuItem value="ml">ML from an open bottle (peg)</MenuItem>
          <MenuItem value="bottle">Full sealed bottle</MenuItem>
        </BarField>
      </Grid>
      <Grid size={{ xs: 12, sm: 5 }}>
        <BarField
          label={use === 'ml' ? 'ML *' : 'Bottles *'}
          type="number"
          value={qty}
          onChange={(e) => onChange({ use, qty: e.target.value })}
        />
      </Grid>
    </Grid>
  );
}

TakeFields.propTypes = {
  use: PropTypes.string.isRequired,
  qty: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired
};

export default function BarStockSection({ bar, onToggle, onPickItem, showNormalPriceWarning }) {
  return (
    <Box sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: '20px', bgcolor: '#F0FDFA', border: '1.2px solid #99F6E4' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '0.9rem', color: '#0F766E' }}>Bar Item</Typography>
          <Typography variant="caption" color="text.secondary">
            Turn on to reduce bar stock when this item is sold
          </Typography>
        </Box>
        <Switch
          checked={bar.on}
          disabled={!bar.ready}
          onChange={(e) => onToggle(e.target.checked)}
          inputProps={{ 'aria-label': 'Bar Item' }}
        />
      </Stack>

      {bar.on && (
        <Stack spacing={2} sx={{ mt: 2 }}>
          {bar.loadError && <Alert severity="error">{bar.loadError}</Alert>}

          {bar.barItems.length > 0 && (
            <BarField
              select
              label="Bar Stock"
              value={bar.chosen ? bar.barItem : NEW_ITEM}
              onChange={(e) => {
                bar.set('barItem', e.target.value);
                const picked = bar.barItems.find((item) => item._id === e.target.value);
                if (picked && onPickItem) onPickItem(picked);
              }}
            >
              <MenuItem value={NEW_ITEM}>+ New bottle (this item)</MenuItem>
              {bar.barItems.map((item) => (
                <MenuItem key={item._id} value={item._id}>
                  {item.name} — {item.bottleSizeMl} ML
                </MenuItem>
              ))}
            </BarField>
          )}

          {!bar.chosen && (
            <>
              {bar.ownName === null ? (
                <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
                  <Typography variant="body2">
                    Stock name: <b>{bar.stockName || 'same as the item name above'}</b>
                  </Typography>
                  <Button size="small" onClick={() => bar.set('ownName', bar.stockName)}>
                    Change
                  </Button>
                </Stack>
              ) : (
                <BarField label="Stock Name *" value={bar.ownName} onChange={(e) => bar.set('ownName', e.target.value)} />
              )}
              <BarField
                label="Bottle Size (ML) *"
                type="number"
                placeholder="e.g. 750"
                value={bar.bottleSize}
                onChange={(e) => bar.set('bottleSize', e.target.value)}
              />
            </>
          )}

          {!bar.withRates && <TakeFields use={bar.plain.use} qty={bar.plain.qty} onChange={(take) => bar.set('plain', take)} />}

          {bar.withRates &&
            bar.lines.map((line) => (
              <Box key={line.key} sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', border: '1px solid #CCFBF1' }}>
                <Stack direction="row" spacing={1} alignItems="flex-end">
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <BarField
                      select
                      label="One Sale Takes"
                      value={line.size}
                      onChange={(e) => bar.setLine(line.key, { size: e.target.value })}
                    >
                      {SIZES.map((size) => (
                        <MenuItem key={size.key} value={size.key}>
                          {size.label}
                        </MenuItem>
                      ))}
                      <MenuItem value={OTHER}>Other</MenuItem>
                    </BarField>
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <BarField
                      label="Rate (₹) *"
                      type="number"
                      value={line.price}
                      onChange={(e) => bar.setLine(line.key, { price: e.target.value })}
                    />
                  </Box>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label="Remove line"
                    disabled={bar.lines.length === 1}
                    onClick={() => bar.removeLine(line.key)}
                    sx={{ mb: 0.5 }}
                  >
                    <CloseRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
                {line.size === OTHER && (
                  <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                    <BarField
                      label="Rate Name *"
                      placeholder="e.g. 45 ml, Pint"
                      value={line.rateName}
                      onChange={(e) => bar.setLine(line.key, { rateName: e.target.value })}
                    />
                    <TakeFields use={line.use} qty={line.qty} onChange={(take) => bar.setLine(line.key, take)} />
                  </Stack>
                )}
              </Box>
            ))}

          {bar.withRates && (
            <Button variant="outlined" startIcon={<AddRoundedIcon />} onClick={bar.addLine} sx={{ borderRadius: 2 }}>
              Add
            </Button>
          )}

          {showNormalPriceWarning && (
            <Alert severity="warning">
              The order screen can still offer the normal price without a size. That sale does not reduce the bar stock. Ask the Super Admin
              to turn on &quot;Hide Normal Price (Rate Options)&quot;.
            </Alert>
          )}
          <Alert severity="info">Add the stock itself with a receipt note in Bar Inventory.</Alert>
        </Stack>
      )}
    </Box>
  );
}

BarStockSection.propTypes = {
  bar: PropTypes.object.isRequired,
  onToggle: PropTypes.func.isRequired,
  onPickItem: PropTypes.func,
  showNormalPriceWarning: PropTypes.bool
};
