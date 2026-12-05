import PropTypes from 'prop-types';
import { useCallback, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { createTransferRequest, fetchMainStock } from '../../../api/inventoryTransfer';
import { fetchBarItems } from '../../../api/barInventory';
import { BarDialog, BarField, useBarList } from '../barInventory/barParts';
import { TARGET_LABEL, unitChoices, unitFactor } from './transferParts';

const today = () => new Date().toLocaleDateString('en-CA');
const emptyLine = () => ({ key: `${Date.now()}-${Math.random()}`, itemName: '', unit: '', barItem: '', qty: '' });
const qtyText = (n) => String(Math.round((Number(n) || 0) * 100) / 100);

// The form an inventory (Bar / Kitchen / Puff) fills to ask Main Inventory for stock.
// Nothing moves until Main confirms it.
export default function RequestStockDialog({ target, onClose, onSaved }) {
  const isBar = target === 'bar';
  const { rows: mainStock, loading, error: loadError } = useBarList(fetchMainStock);
  const loadBarItems = useCallback(() => (isBar ? fetchBarItems() : Promise.resolve([])), [isBar]);
  const { rows: barItems } = useBarList(loadBarItems);

  const [form, setForm] = useState({ date: today(), note: '' });
  const [lines, setLines] = useState(() => [emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // A Bar request is in sealed bottles, and Main counts those in PCS.
  const choices = isBar ? mainStock.filter((row) => String(row.unit).toLowerCase() === 'pcs') : mainStock;
  const stockOf = (name) => mainStock.find((row) => row.item === name);
  const activeBarItems = barItems.filter((item) => item.active);

  // Picking an item sets its unit to the biggest one Main offers (KG for a weight item, L for a volume item).
  const pickItem = (index, itemName) =>
    setLines((list) =>
      list.map((line, i) => (i === index ? { ...line, itemName, unit: unitChoices(stockOf(itemName)?.unit)[0] || '' } : line))
    );
  const setLine = (index, key, value) => setLines((list) => list.map((line, i) => (i === index ? { ...line, [key]: value } : line)));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const items = lines.map((line) => ({
        itemName: line.itemName,
        unit: line.unit || stockOf(line.itemName)?.unit || '',
        requestedQty: Number(line.qty),
        ...(isBar ? { barItem: line.barItem } : {})
      }));
      const saved = await createTransferRequest({ toInventory: target, date: form.date, note: form.note, items });
      onSaved(`Request ${saved?.voucherNo || ''} sent to Main Inventory`);
    } catch (e) {
      setError(e?.message || 'Could not send the request');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title="Request Stock"
      subtitle={`${TARGET_LABEL[target]} asks Main Inventory`}
      icon={MoveToInboxRoundedIcon}
      maxWidth="md"
      onClose={onClose}
      onSave={handleSave}
      saveLabel="Send Request"
      saving={saving || loading}
      error={error || loadError}
    >
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <BarField label="From" value="Main Inventory" disabled />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <BarField label="To" value={`${TARGET_LABEL[target]} Inventory`} disabled />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <BarField
            label="Date *"
            type="date"
            InputLabelProps={{ shrink: true }}
            value={form.date}
            onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
          />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <BarField label="Note" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
        </Grid>

        {lines.map((line, index) => {
          const stock = stockOf(line.itemName);
          return (
            <Grid key={line.key} size={{ xs: 12 }}>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 3 }}>
                <Grid container spacing={1.5} alignItems="flex-end">
                  <Grid size={{ xs: 12, sm: isBar ? 4 : 5 }}>
                    <BarField select label="Item from Main *" value={line.itemName} onChange={(e) => pickItem(index, e.target.value)}>
                      {choices.map((row) => (
                        <MenuItem key={row.item} value={row.item}>
                          {row.item} ({qtyText(row.qty / unitFactor(row.unit, unitChoices(row.unit)[0]))} {unitChoices(row.unit)[0]} in
                          stock)
                        </MenuItem>
                      ))}
                    </BarField>
                  </Grid>
                  {isBar && (
                    <Grid size={{ xs: 12, sm: 4 }}>
                      <BarField select label="Bar Item *" value={line.barItem} onChange={(e) => setLine(index, 'barItem', e.target.value)}>
                        {activeBarItems.map((item) => (
                          <MenuItem key={item._id} value={item._id}>
                            {item.name} {item.bottleSizeMl} ML
                          </MenuItem>
                        ))}
                      </BarField>
                    </Grid>
                  )}
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <BarField
                      label={isBar ? 'Bottles *' : 'Quantity *'}
                      type="number"
                      value={line.qty}
                      onChange={(e) => setLine(index, 'qty', e.target.value)}
                    />
                  </Grid>
                  {!isBar && (
                    <Grid size={{ xs: 6, sm: 2 }}>
                      <BarField select label="Unit *" value={line.unit} onChange={(e) => setLine(index, 'unit', e.target.value)}>
                        {unitChoices(stock?.unit).map((unit) => (
                          <MenuItem key={unit} value={unit}>
                            {unit}
                          </MenuItem>
                        ))}
                      </BarField>
                    </Grid>
                  )}
                  <Grid size={{ xs: 4, sm: 1 }}>
                    <IconButton
                      color="error"
                      aria-label="Remove line"
                      disabled={lines.length === 1}
                      onClick={() => setLines((list) => list.filter((_, i) => i !== index))}
                    >
                      <DeleteOutlineRoundedIcon />
                    </IconButton>
                  </Grid>
                </Grid>
                {stock && Number(line.qty) * unitFactor(stock.unit, line.unit) > stock.qty && (
                  <Typography variant="caption" color="warning.main">
                    Main has only {qtyText(stock.qty / unitFactor(stock.unit, line.unit))} {line.unit || stock.unit}. Main may send less.
                  </Typography>
                )}
              </Paper>
            </Grid>
          );
        })}
        <Grid size={{ xs: 12 }}>
          <Stack direction="row">
            <Button startIcon={<AddRoundedIcon />} onClick={() => setLines((list) => [...list, emptyLine()])} sx={{ borderRadius: 2 }}>
              Add Item
            </Button>
          </Stack>
        </Grid>
      </Grid>
    </BarDialog>
  );
}

RequestStockDialog.propTypes = {
  target: PropTypes.oneOf(['bar', 'kitchen', 'puff']).isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
