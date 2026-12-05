import PropTypes from 'prop-types';
import { useState } from 'react';

import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import Switch from '@mui/material/Switch';

import { saveBarItem } from '../../../api/barInventory';
import { BarDialog, BarField } from './barParts';

const FIELDS = [
  { key: 'name', label: 'Item Name *', placeholder: 'e.g. Royal Stag' },
  { key: 'category', label: 'Category', placeholder: 'e.g. Whisky, Rum, Beer' },
  { key: 'bottleSizeMl', label: 'Bottle Size (ML) *', placeholder: 'e.g. 750', type: 'number' },
  { key: 'reorderBottles', label: 'Low Stock Alert (bottles)', placeholder: '0 = no alert', type: 'number' }
];

const toForm = (item) =>
  Object.fromEntries(FIELDS.map(({ key }) => [key, item?.[key] === undefined || item?.[key] === 0 ? '' : String(item[key])]));

export default function BarItemDialog({ item, onClose, onSaved }) {
  const [form, setForm] = useState(() => toForm(item));
  const [active, setActive] = useState(item ? item.active !== false : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await saveBarItem(item?._id, { ...form, openingBottles: item?.openingBottles || 0, openingMl: item?.openingMl || 0, active });
      onSaved(item ? 'Bar item updated' : 'Bar item added');
    } catch (e) {
      setError(e?.message || 'Could not save the item');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title={item ? 'Edit Bar Item' : 'Add Bar Item'}
      subtitle="One item for each brand and bottle size"
      icon={LiquorRoundedIcon}
      onClose={onClose}
      onSave={handleSave}
      saving={saving}
      error={error}
    >
      <Grid container spacing={2}>
        {FIELDS.map(({ key, label, ...rest }) => (
          <Grid key={key} size={{ xs: 12, sm: 6 }}>
            <BarField label={label} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} {...rest} />
          </Grid>
        ))}
        {item && (
          <Grid size={{ xs: 12 }}>
            <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Active" />
          </Grid>
        )}
      </Grid>
    </BarDialog>
  );
}

BarItemDialog.propTypes = {
  item: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
