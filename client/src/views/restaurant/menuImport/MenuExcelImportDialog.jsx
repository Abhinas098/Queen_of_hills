import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { importMenuRows } from '../../../api/menuImport';
import MenuItemsTrashPanel from './MenuItemsTrashPanel';
import RecipeImportPanel from './RecipeImportPanel';
import useAuth from '../../../hooks/useAuth';
import useHiddenDeleteTools from '../../../hooks/useHiddenDeleteTools';

const GRADIENT = 'linear-gradient(135deg, #9A3412 0%, #DE5A3D 100%)';
// The preview list is cut at this length; mistakes and skipped items are listed first.
const SHOWN = 200;
const ORDER = { error: 0, update: 1, exists: 2, new: 3 };
const STATUS = {
  new: { label: 'New', color: 'success' },
  update: { label: 'Update', color: 'info' },
  exists: { label: 'Skipped', color: 'default' },
  error: { label: 'Mistake', color: 'error' }
};

const detailOf = (item) => {
  if (item.rates) {
    const sizes = item.rates.map((rate) => `${rate.name} ₹${rate.price}`).join(', ');
    return [item.subCategory, item.bottleSizeMl ? `${item.bottleSizeMl} ML bottle` : '', sizes].filter(Boolean).join(' · ');
  }
  return [item.categoryLabel, item.subCategory, item.price ? `₹${item.price}` : '', item.dietaryType, item.stockGroupName]
    .filter(Boolean)
    .join(' · ');
};

function ItemCard({ item }) {
  return (
    <Box
      sx={{
        p: 1.25,
        bgcolor: '#fff',
        borderRadius: 2,
        border: '1px solid',
        borderColor: item.status === 'error' ? 'error.light' : 'divider'
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Box sx={{ minWidth: 0, wordBreak: 'break-word' }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            {item.name || '(no name)'}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block">
            Row {item.rows.join(', ')} · {detailOf(item)}
          </Typography>
          {item.errors.map((message) => (
            <Typography key={message} variant="caption" color="error" display="block">
              {message}
            </Typography>
          ))}
          {item.warnings.map((message) => (
            <Typography key={message} variant="caption" sx={{ color: 'warning.dark' }} display="block">
              {message}
            </Typography>
          ))}
        </Box>
        <Chip size="small" label={STATUS[item.status].label} color={STATUS[item.status].color} />
      </Stack>
    </Box>
  );
}

ItemCard.propTypes = { item: PropTypes.object.isRequired };

export default function MenuExcelImportDialog({ open, onClose, onImported, barAllowed }) {
  const theme = useTheme();
  const { modules } = useAuth();
  const recipeAllowed = !!modules?.includes('portion-control');
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const inputRef = useRef(null);
  const [type, setType] = useState('food');
  const [mode, setMode] = useState('import'); // 'import' | 'delete' | 'trash'
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const deleteTools = useHiddenDeleteTools(open);
  if (!deleteTools && (mode === 'delete' || mode === 'trash')) setMode('import');

  const clear = () => {
    setFileName('');
    setRows(null);
    setPreview(null);
    setDone(null);
    setError('');
  };

  useEffect(() => {
    if (!open) return;
    setType('food');
    setMode('import');
    setUpdateExisting(false);
    clear();
  }, [open]);

  const handleDownload = async () => {
    setError('');
    try {
      // The Excel library is large, so it is loaded only when used.
      const { downloadDemoSheet } = await import('./menuExcel');
      await downloadDemoSheet(type);
    } catch (e) {
      setError(e?.message || 'The demo sheet could not be made');
    }
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    clear();
    setFileName(file.name);
    setBusy(true);
    try {
      const { readSheet } = await import('./menuExcel');
      const read = await readSheet(type, await file.arrayBuffer());
      setPreview(await importMenuRows(type, read, true, updateExisting));
      setRows(read);
    } catch (e) {
      setError(e?.message || 'The file could not be checked');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    setError('');
    setBusy(true);
    try {
      setDone(await importMenuRows(type, rows, false, updateExisting));
      setPreview(null);
      onImported();
    } catch (e) {
      setError(e?.message || 'The import did not finish. Check the menu before you try again.');
      // Some items may have been saved before the request failed.
      onImported();
      setPreview(null);
      setRows(null);
    } finally {
      setBusy(false);
    }
  };

  // The list is checked again, because the switch changes what each row will do.
  const handleUpdateSwitch = async (event) => {
    const next = event.target.checked;
    setUpdateExisting(next);
    setDone(null);
    if (!rows) return;
    setError('');
    setPreview(null);
    setBusy(true);
    try {
      setPreview(await importMenuRows(type, rows, true, next));
    } catch (e) {
      setError(e?.message || 'The file could not be checked');
    } finally {
      setBusy(false);
    }
  };

  const items = preview ? [...preview.items].sort((a, b) => ORDER[a.status] - ORDER[b.status]) : [];
  const subCategories = preview ? [...new Set(preview.items.filter((i) => i.status === 'new').map((i) => i.subCategory))].sort() : [];
  const skipped = done ? done.items.filter((item) => item.status === 'exists') : [];
  const changeCount = preview ? preview.newCount + (preview.updateCount || 0) : 0;
  const canImport = !!preview && preview.errorCount === 0 && changeCount > 0;

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="md"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Box
                sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}
              >
                <UploadFileRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Import Excel</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {deleteTools ? 'Import, delete and restore menu items' : 'Import menu items'}
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={onClose}
              disabled={busy}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2} sx={{ pt: 2 }}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={mode}
            disabled={busy}
            onChange={(_, value) => {
              if (!value) return;
              setMode(value);
              // A checked file is out of date once items are deleted or restored.
              clear();
            }}
            sx={{ bgcolor: '#fff' }}
          >
            <ToggleButton value="import">Import</ToggleButton>
            {recipeAllowed && <ToggleButton value="recipe">Recipe Import</ToggleButton>}
            {deleteTools && <ToggleButton value="delete">Delete Items</ToggleButton>}
            {deleteTools && <ToggleButton value="trash">Trash</ToggleButton>}
          </ToggleButtonGroup>

          {mode === 'recipe' && <RecipeImportPanel onImported={onImported} />}
          {(mode === 'delete' || mode === 'trash') && <MenuItemsTrashPanel key={mode} mode={mode} onChanged={onImported} />}

          {mode === 'import' && (
            <>
              {barAllowed && (
                <ToggleButtonGroup
                  exclusive
                  fullWidth
                  size="small"
                  value={type}
                  disabled={busy}
                  onChange={(_, value) => {
                    if (!value) return;
                    setType(value);
                    clear();
                  }}
                  sx={{ bgcolor: '#fff' }}
                >
                  <ToggleButton value="food">Food Import</ToggleButton>
                  <ToggleButton value="bar">Bar Import</ToggleButton>
                </ToggleButtonGroup>
              )}

              <Typography variant="body2" color="text.secondary">
                1. Download the demo sheet. 2. Fill the Items sheet. 3. Upload it, check the list and import.
              </Typography>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <Button variant="outlined" startIcon={<DownloadRoundedIcon />} onClick={handleDownload} sx={{ borderRadius: 2 }}>
                  Download Demo Sheet
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<UploadFileRoundedIcon />}
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  sx={{ borderRadius: 2 }}
                >
                  Upload Excel File
                </Button>
                <input ref={inputRef} type="file" accept=".xlsx" hidden onChange={handleFile} />
              </Stack>

              <Box>
                <FormControlLabel
                  control={<Switch checked={updateExisting} onChange={handleUpdateSwitch} disabled={busy || !!done} />}
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      Update existing menu items
                    </Typography>
                  }
                />
                {updateExisting && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {type === 'bar'
                      ? 'For an item already on the menu only its Stock Group is updated.'
                      : 'Items already on the menu are updated from the sheet. Empty optional cells change nothing.'}
                  </Typography>
                )}
              </Box>

              {fileName && (
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', wordBreak: 'break-all' }}>
                  {fileName}
                </Typography>
              )}
              {busy && <LinearProgress />}
              {error && <Alert severity="error">{error}</Alert>}

              {done && (
                <>
                  <Alert severity={done.failed?.length ? 'warning' : 'success'}>
                    {done.createdCount} item(s) added.
                    {done.updatedCount > 0 && ` ${done.updatedCount} updated.`}
                    {done.existsCount > 0 && ` ${done.existsCount} skipped.`}
                  </Alert>
                  {done.failed?.map((entry) => (
                    <Alert key={entry.name} severity="error">
                      {entry.name}: {entry.reason}
                    </Alert>
                  ))}
                  {skipped.length > 0 && (
                    <Stack spacing={1}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                        Skipped items ({skipped.length})
                      </Typography>
                      {skipped.map((item) => (
                        <ItemCard key={item.rows.join('-')} item={item} />
                      ))}
                    </Stack>
                  )}
                </>
              )}

              {preview && (
                <>
                  {preview.errorCount > 0 && (
                    <Alert severity="error">Fix the mistakes in the Excel file and upload it again. Nothing is added until then.</Alert>
                  )}
                  {subCategories.length > 0 && (
                    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                        Sub categories (check the spelling):
                      </Typography>
                      {subCategories.map((name) => (
                        <Chip key={name} label={name} size="small" variant="outlined" />
                      ))}
                    </Stack>
                  )}
                  <Stack spacing={1}>
                    {items.slice(0, SHOWN).map((item) => (
                      <ItemCard key={item.rows.join('-')} item={item} />
                    ))}
                    {items.length > SHOWN && (
                      <Typography variant="caption" color="text.secondary">
                        {items.length - SHOWN} more item(s) are not shown here.
                      </Typography>
                    )}
                  </Stack>
                </>
              )}
            </>
          )}
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1} sx={{ width: '100%' }}>
          {preview && (
            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Chip size="small" color="success" label={`${preview.newCount} new`} />
              <Chip size="small" color="info" label={`${preview.updateCount || 0} to update`} />
              <Chip size="small" label={`${preview.existsCount} skipped`} />
              <Chip size="small" color={preview.errorCount ? 'error' : 'default'} label={`${preview.errorCount} with mistakes`} />
            </Stack>
          )}
          <Stack direction="row" justifyContent="flex-end" flexWrap="wrap" gap={1}>
            <Button color="secondary" onClick={onClose} disabled={busy} sx={{ borderRadius: 2 }}>
              {done || mode !== 'import' ? 'Close' : 'Cancel'}
            </Button>
            {!done && mode === 'import' && (
              <Button
                variant="contained"
                onClick={handleImport}
                disabled={!canImport || busy}
                sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
              >
                {canImport ? `Import ${changeCount} Item(s)` : 'Import'}
              </Button>
            )}
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

MenuExcelImportDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onImported: PropTypes.func.isRequired,
  barAllowed: PropTypes.bool.isRequired
};
