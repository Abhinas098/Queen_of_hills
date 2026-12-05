import { useRef, useState } from 'react';
import PropTypes from 'prop-types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';

import { importRecipeSheets } from '../../../api/menuImport';

const STATUS = {
  error: { label: 'Mistake', color: 'error', order: 0 },
  update: { label: 'Update', color: 'info', order: 1 },
  exists: { label: 'Skipped', color: 'default', order: 2 },
  new: { label: 'Ready', color: 'success', order: 3 }
};
const SHOWN = 200;

export default function RecipeImportPanel({ onImported }) {
  const input = useRef(null);
  const [sheets, setSheets] = useState(null);
  const [result, setResult] = useState(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (rows, dryRun, update) => {
    setBusy(true);
    setError('');
    try {
      const data = await importRecipeSheets(rows, dryRun, update);
      setResult(data);
      if (!dryRun) {
        setSheets(null);
        onImported();
      }
    } catch (e) {
      setResult(null);
      setError(e?.message || 'This did not finish. Check the menu before you try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setResult(null);
    setError('');
    setSheets(null);
    try {
      // The Excel library is large, so it is loaded only when used.
      const { readRecipeFile } = await import('./recipeExcel');
      const read = await readRecipeFile(await file.arrayBuffer());
      setSheets(read);
      await run(read, true, updateExisting);
    } catch (e) {
      setError(e?.message || 'The file could not be read');
    }
  };

  const download = async (name) => {
    const excel = await import('./recipeExcel');
    await excel[name](result.items);
  };

  const ready = result ? result.newCount + result.updateCount : 0;
  const saved = result?.savedCount !== undefined;
  const items = result ? [...result.items].sort((a, b) => STATUS[a.status].order - STATUS[b.status].order) : [];

  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        One sheet for each menu item. Ingredients must be in the Stock Item Master. Importing turns Portion Control on for the item. A sheet
        with a mistake is left out.
      </Typography>
      <FormControlLabel
        control={
          <Switch
            checked={updateExisting}
            disabled={busy}
            onChange={(event) => {
              setUpdateExisting(event.target.checked);
              if (sheets) run(sheets, true, event.target.checked);
            }}
          />
        }
        label={<Typography variant="body2">Replace the recipe of items that already have one</Typography>}
      />
      <Button onClick={async () => (await import('./recipeExcel')).downloadRecipeDemo()} sx={{ alignSelf: 'flex-start', borderRadius: 2 }}>
        Download Demo Sheet
      </Button>
      <input ref={input} type="file" accept=".xlsx" hidden onChange={handleFile} />
      <Button variant="outlined" disabled={busy} onClick={() => input.current?.click()} sx={{ alignSelf: 'flex-start', borderRadius: 2 }}>
        Upload Recipe File
      </Button>
      {busy && <LinearProgress />}
      {error && <Alert severity="error">{error}</Alert>}

      {result && (
        <>
          {saved && (
            <Alert severity={result.failed.length ? 'warning' : 'success'}>
              {result.savedCount} recipe(s) saved.
              {result.failed.map((entry) => (
                <Box key={entry.name}>
                  {entry.name}: {entry.reason}
                </Box>
              ))}
            </Alert>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Chip size="small" color="success" label={`${result.newCount} ready`} />
            <Chip size="small" color="info" label={`${result.updateCount} to update`} />
            <Chip size="small" label={`${result.existsCount} skipped`} />
            <Chip size="small" color={result.errorCount ? 'error' : 'default'} label={`${result.errorCount} with mistakes`} />
          </Stack>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {!saved && (
              <Button
                variant="contained"
                disabled={busy || !sheets || !ready}
                onClick={() => run(sheets, false, updateExisting)}
                sx={{ borderRadius: 2 }}
              >
                Import {ready} Recipe(s)
              </Button>
            )}
            {result.errorCount > 0 && (
              <Button onClick={() => download('downloadMistakes')} sx={{ borderRadius: 2 }}>
                Download Mistake List
              </Button>
            )}
            {result.items.some((item) => item.missing.length) && (
              <Button onClick={() => download('downloadMissingStock')} sx={{ borderRadius: 2 }}>
                Download Missing Stock Items
              </Button>
            )}
          </Stack>
          {items.slice(0, SHOWN).map((item) => (
            <Box key={item.sheet} sx={{ p: 1.25, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                <Box sx={{ minWidth: 0, wordBreak: 'break-word' }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {item.sheet}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {item.ingredients.length} ingredient(s)
                  </Typography>
                  {item.errors.slice(0, 8).map((message, index) => (
                    <Typography key={`e${index}`} variant="caption" color="error" display="block">
                      {message}
                    </Typography>
                  ))}
                  {item.errors.length > 8 && (
                    <Typography variant="caption" color="error" display="block">
                      {item.errors.length - 8} more in the mistake list
                    </Typography>
                  )}
                  {item.warnings.map((message, index) => (
                    <Typography key={`w${index}`} variant="caption" sx={{ color: 'warning.dark' }} display="block">
                      {message}
                    </Typography>
                  ))}
                </Box>
                <Chip size="small" label={STATUS[item.status].label} color={STATUS[item.status].color} />
              </Stack>
            </Box>
          ))}
        </>
      )}
    </Stack>
  );
}

RecipeImportPanel.propTypes = { onImported: PropTypes.func.isRequired };
