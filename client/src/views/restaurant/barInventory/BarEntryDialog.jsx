import PropTypes from 'prop-types';
import { useState } from 'react';

import WineBarRoundedIcon from '@mui/icons-material/WineBarRounded';
import Alert from '@mui/material/Alert';
import Grid from '@mui/material/Grid';
import MenuItem from '@mui/material/MenuItem';

import { createBarEntry, fetchBarItems } from '../../../api/barInventory';
import { ENTRY_TYPES } from './barEntryTypes';
import { BarDialog, BarField, useBarList } from './barParts';

const today = () => new Date().toLocaleDateString('en-CA');

export default function BarEntryDialog({ onClose, onSaved }) {
  const { rows: items, error: itemError } = useBarList(fetchBarItems);
  const [form, setForm] = useState({ barItem: '', type: 'breakage', bottles: '', ml: '', reason: '', date: today() });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const isReturn = form.type === 'return';

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await createBarEntry({ ...form, ml: isReturn ? 0 : form.ml });
      onSaved('Entry saved');
    } catch (e) {
      setError(e?.message || 'Could not save the entry');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title="New Stock Entry"
      subtitle="Stock that left without a sale"
      icon={WineBarRoundedIcon}
      onClose={onClose}
      onSave={handleSave}
      saving={saving}
      error={error || itemError}
    >
      <Grid container spacing={2}>
        <Grid size={{ xs: 12 }}>
          <BarField select label="Bar Item *" value={form.barItem} onChange={setField('barItem')}>
            {items.map((item) => (
              <MenuItem key={item._id} value={item._id}>
                {item.name} — {item.bottleSizeMl} ML
              </MenuItem>
            ))}
          </BarField>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BarField select label="Type *" value={form.type} onChange={setField('type')}>
            {Object.entries(ENTRY_TYPES).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </BarField>
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BarField label="Date *" type="date" value={form.date} onChange={setField('date')} />
        </Grid>
        <Grid size={{ xs: 12, sm: isReturn ? 12 : 6 }}>
          <BarField label="Sealed Bottles" type="number" value={form.bottles} onChange={setField('bottles')} />
        </Grid>
        {!isReturn && (
          <Grid size={{ xs: 12, sm: 6 }}>
            <BarField label="ML (loose)" type="number" value={form.ml} onChange={setField('ml')} />
          </Grid>
        )}
        <Grid size={{ xs: 12 }}>
          <BarField label="Reason *" value={form.reason} onChange={setField('reason')} multiline minRows={2} />
        </Grid>
        {!isReturn && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="info">
              For a broken sealed bottle, enter Sealed Bottles. For spilled liquor or a broken open bottle, enter the ML.
            </Alert>
          </Grid>
        )}
      </Grid>
    </BarDialog>
  );
}

BarEntryDialog.propTypes = {
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
