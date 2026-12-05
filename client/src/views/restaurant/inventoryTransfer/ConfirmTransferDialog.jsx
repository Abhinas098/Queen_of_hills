import PropTypes from 'prop-types';
import { useState } from 'react';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import Grid from '@mui/material/Grid';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';

import { confirmTransferRequest, fetchMainStoreRows } from '../../../api/inventoryTransfer';
import { BarDialog, BarField, useBarList } from '../barInventory/barParts';
import { TARGET_LABEL, unitFactor } from './transferParts';

const qtyText = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// Main Inventory approves a request: quantity to send (can be less) and the Store location it leaves from.
export default function ConfirmTransferDialog({ request, onClose, onDone }) {
  const { rows: storeRows, loading, error: loadError } = useBarList(fetchMainStoreRows);
  const [lines, setLines] = useState(() =>
    request.items.map((line) => ({ _id: line._id, approvedQty: String(line.requestedQty), fromLocation: '' }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const locationsOf = (name) => storeRows.filter((row) => same(row.item, name) && row.qty > 0);
  const setLine = (index, key, value) => setLines((list) => list.map((line, i) => (i === index ? { ...line, [key]: value } : line)));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await confirmTransferRequest(
        request._id,
        lines.map((line) => ({ ...line, approvedQty: Number(line.approvedQty) || 0 }))
      );
      onDone(`Request ${request.voucherNo} confirmed. Stock sent to ${TARGET_LABEL[request.toInventory]}.`);
    } catch (e) {
      setError(e?.message || 'Could not confirm the request');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title={`Confirm ${request.voucherNo}`}
      subtitle={`Send stock to ${TARGET_LABEL[request.toInventory]} Inventory`}
      icon={CheckCircleRoundedIcon}
      maxWidth="md"
      onClose={onClose}
      onSave={handleSave}
      saveLabel="Confirm & Send"
      saving={saving || loading}
      error={error || loadError}
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Set the quantity to send (0 leaves an item out) and where it leaves from. Stock moves only when you confirm.
      </Typography>
      <Grid container spacing={1.5}>
        {request.items.map((item, index) => {
          const options = locationsOf(item.itemName);
          const line = lines[index];
          return (
            <Grid key={item._id} size={{ xs: 12 }}>
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 3 }}>
                <Typography sx={{ fontWeight: 700 }}>
                  {item.itemName}{' '}
                  <Typography component="span" variant="caption" color="text.secondary">
                    asked {qtyText(item.requestedQty)} {item.unit}
                  </Typography>
                </Typography>
                <Grid container spacing={1.5} sx={{ mt: 0.25 }}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <BarField
                      select
                      label="Store location *"
                      value={line.fromLocation}
                      onChange={(e) => setLine(index, 'fromLocation', e.target.value)}
                      error={!options.length}
                      helperText={options.length ? '' : 'No stock of this item in any Store location'}
                    >
                      {options.map((row) => (
                        <MenuItem key={row.location} value={row.location}>
                          {row.location} ({qtyText(row.qty / unitFactor(row.unit, item.unit))} {item.unit})
                        </MenuItem>
                      ))}
                    </BarField>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <BarField
                      label={`Quantity to send (${item.unit})`}
                      type="number"
                      value={line.approvedQty}
                      onChange={(e) => setLine(index, 'approvedQty', e.target.value)}
                    />
                  </Grid>
                </Grid>
              </Paper>
            </Grid>
          );
        })}
      </Grid>
    </BarDialog>
  );
}

ConfirmTransferDialog.propTypes = {
  request: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired
};
