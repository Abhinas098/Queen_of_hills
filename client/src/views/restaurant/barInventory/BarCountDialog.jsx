import PropTypes from 'prop-types';
import { useState } from 'react';

import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import Alert from '@mui/material/Alert';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { createBarCounts, fetchBarStock } from '../../../api/barInventory';
import { BarDialog, BarField, useBarList } from './barParts';
import { bottlesAndMl } from './barQty';

const isFilled = (value) => value !== undefined && value !== '';

export default function BarCountDialog({ onClose, onSaved }) {
  const { rows: stock, loading, error: stockError } = useBarList(fetchBarStock);
  // Item id -> { bottles, ml } as typed.
  const [values, setValues] = useState({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const setValue = (id, key, value) => setValues((all) => ({ ...all, [id]: { ...all[id], [key]: value } }));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const lines = Object.entries(values)
        .filter(([, typed]) => isFilled(typed.bottles) || isFilled(typed.ml))
        .map(([barItem, typed]) => ({ barItem, ...typed }));
      if (!lines.length) {
        setError('Enter the count of at least one item');
        setSaving(false);
        return;
      }
      await createBarCounts({ lines, note });
      onSaved('Physical count saved');
    } catch (e) {
      setError(e?.message || 'Could not save the count');
      setSaving(false);
    }
  };

  return (
    <BarDialog
      title="New Physical Count"
      subtitle="What is really in the bar now"
      icon={FactCheckRoundedIcon}
      maxWidth="md"
      onClose={onClose}
      onSave={handleSave}
      saving={saving || loading}
      error={error || stockError}
    >
      <Alert severity="info" sx={{ mb: 2 }}>
        Fill in only the items you counted. For a counted item, an empty box means 0. The stock then starts from your count. Enter all
        receipt notes and send all KOTs before you count.
      </Alert>

      {!loading && !stock.length && <Alert severity="warning">There are no bar items to count.</Alert>}

      <Stack spacing={1.5}>
        {stock.map((row) => {
          const typed = values[row._id] || {};
          const counted = isFilled(typed.bottles) || isFilled(typed.ml);
          const difference = (Number(typed.bottles) || 0) * row.bottleSizeMl + (Number(typed.ml) || 0) - row.totalMl;
          return (
            <Paper key={row._id} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
              <Typography sx={{ fontWeight: 700 }}>
                {row.name} — {row.bottleSizeMl} ML
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                In system: {row.sealedBottles} sealed + {row.openMl} ML open
              </Typography>
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 6 }}>
                  <BarField
                    label="Sealed Bottles"
                    type="number"
                    value={typed.bottles || ''}
                    onChange={(e) => setValue(row._id, 'bottles', e.target.value)}
                  />
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <BarField
                    label="Open ML"
                    type="number"
                    value={typed.ml || ''}
                    onChange={(e) => setValue(row._id, 'ml', e.target.value)}
                  />
                </Grid>
              </Grid>
              {counted && (
                <Typography
                  variant="body2"
                  sx={{ mt: 1, fontWeight: 700, color: difference < 0 ? 'error.main' : difference > 0 ? 'warning.dark' : 'success.main' }}
                >
                  {difference === 0
                    ? 'Matches'
                    : `${difference < 0 ? 'Less' : 'More'}: ${bottlesAndMl(Math.abs(difference), row.bottleSizeMl)}`}
                </Typography>
              )}
            </Paper>
          );
        })}
      </Stack>

      <Stack sx={{ mt: 2 }}>
        <BarField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Stack>
    </BarDialog>
  );
}

BarCountDialog.propTypes = {
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired
};
