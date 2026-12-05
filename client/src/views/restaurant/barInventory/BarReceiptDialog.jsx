import PropTypes from 'prop-types';
import { useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { createBarReceiptNote, fetchBarItems } from '../../../api/barInventory';
import { BarDialog, BarField, money, useBarList } from './barParts';

const today = () => new Date().toLocaleDateString('en-CA');

const emptyLine = () => ({ key: `${Date.now()}-${Math.random()}`, barItem: '', bottles: '', rate: '', discount: '', taxRate: '' });

// Preview only. The server works out the saved amounts again.
const lineTotal = (line) => {
  const amount = (Number(line.bottles) || 0) * (Number(line.rate) || 0) - (Number(line.discount) || 0);
  return amount + (amount * (Number(line.taxRate) || 0)) / 100;
};

const LINE_FIELDS = [
  { key: 'bottles', label: 'Bottles *' },
  { key: 'rate', label: 'Rate / Bottle' },
  { key: 'discount', label: 'Discount' },
  { key: 'taxRate', label: 'VAT %' }
];

export default function BarReceiptDialog({ onClose, onSaved }) {
  const { rows: items, loading, error: loadError } = useBarList(fetchBarItems);
  const activeItems = items.filter((item) => item.active);

  const [form, setForm] = useState({ supplierName: '', supplierInvoiceNumber: '', invoiceDate: today() });
  const [lines, setLines] = useState(() => [emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setLine = (index, key, value) => setLines((list) => list.map((line, i) => (i === index ? { ...line, [key]: value } : line)));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await createBarReceiptNote({ ...form, items: lines });
      onSaved(`Receipt note ${saved?.voucherNumber || ''} saved`);
    } catch (e) {
      setError(e?.message || 'Could not save the receipt note');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title="New Receipt Note"
      subtitle="Bottles bought from a supplier"
      icon={ReceiptLongRoundedIcon}
      maxWidth="md"
      onClose={onClose}
      onSave={handleSave}
      saving={saving}
      error={error || loadError}
    >
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BarField label="Supplier Name *" value={form.supplierName} onChange={setField('supplierName')} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BarField label="Supplier Invoice No." value={form.supplierInvoiceNumber} onChange={setField('supplierInvoiceNumber')} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BarField label="Invoice Date *" type="date" value={form.invoiceDate} onChange={setField('invoiceDate')} />
        </Grid>
      </Grid>

      {!loading && !activeItems.length && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          Add a bar item first, in the Bar Items tab.
        </Alert>
      )}

      <Stack spacing={1.5} sx={{ mt: 2 }}>
        {lines.map((line, index) => (
          <Paper key={line.key} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12 }}>
                <BarField select label="Bar Item *" value={line.barItem} onChange={(e) => setLine(index, 'barItem', e.target.value)}>
                  {activeItems.map((item) => (
                    <MenuItem key={item._id} value={item._id}>
                      {item.name} — {item.bottleSizeMl} ML
                    </MenuItem>
                  ))}
                </BarField>
              </Grid>
              {LINE_FIELDS.map(({ key, label }) => (
                <Grid key={key} size={{ xs: 6, sm: 3 }}>
                  <BarField label={label} type="number" value={line[key]} onChange={(e) => setLine(index, key, e.target.value)} />
                </Grid>
              ))}
            </Grid>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }}>
              <Typography sx={{ fontWeight: 700 }}>Line Total: ₹{money(lineTotal(line))}</Typography>
              {lines.length > 1 && (
                <IconButton size="small" aria-label="Remove line" onClick={() => setLines((list) => list.filter((_, i) => i !== index))}>
                  <DeleteOutlineRoundedIcon fontSize="small" />
                </IconButton>
              )}
            </Stack>
          </Paper>
        ))}
      </Stack>

      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
        <Button startIcon={<AddRoundedIcon />} onClick={() => setLines((list) => [...list, emptyLine()])}>
          Add Line
        </Button>
        <Typography sx={{ fontSize: 16, fontWeight: 800 }}>
          Total: ₹{money(lines.reduce((sum, line) => sum + lineTotal(line), 0))}
        </Typography>
      </Stack>
    </BarDialog>
  );
}

BarReceiptDialog.propTypes = {
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
