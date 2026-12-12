import PropTypes from 'prop-types';
import { useRef, useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import { masterManager } from '../../api/menuImport';
import useAuth from '../../hooks/useAuth';
import useHiddenDeleteTools from '../../hooks/useHiddenDeleteTools';
import MenuItemsTrashPanel from '../restaurant/menuImport/MenuItemsTrashPanel';

const GRADIENT = 'linear-gradient(135deg, #9A3412 0%, #7C2D12 100%)';
// "Import Excel" for a master list. Choosing the file imports it straight away, then the result is shown.
// It is absent unless the Super Admin turned on Excel Import for this company (menuExcelImportEnabled).
// `downloadDemo()` saves the demo sheet, `readSheet(buffer)` returns the rows, `importRows(rows)` saves them
// and returns { addedCount, skipped, errors }; `onImported` reloads the list.
export default function ExcelImportButton({
  title,
  subtitle,
  noun,
  skipText,
  downloadDemo,
  readSheet,
  importRows,
  onImported,
  variant = 'outlined',
  sx,
  managePath,
  sheetTypes,
  previewRows
}) {
  const { printConfig } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const fileInput = useRef(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  // With `previewRows`, choosing a file only shows what it holds; Import saves these rows.
  const [pending, setPending] = useState(null);
  const [sheetType, setSheetType] = useState(sheetTypes?.[0]?.value || '');
  const sheet = sheetTypes?.find((type) => type.value === sheetType) || { downloadDemo, readSheet };
  // Update and Delete / Trash exist only where `managePath` is given.
  const [mode, setMode] = useState('import');
  const [updateExisting, setUpdateExisting] = useState(false);
  const deleteTools = useHiddenDeleteTools(open && !!managePath);
  if (!deleteTools && mode !== 'import') setMode('import');

  if (!printConfig?.menuExcelImportEnabled) return null;

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError('');
    setResult(null);
    setPending(null);
    setMode('import');
    setUpdateExisting(false);
  };

  const confirmImport = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await importRows(pending.rows, updateExisting);
      setPending(null);
      setResult(data);
      if (data?.addedCount || data?.updatedCount) onImported?.();
    } catch (e) {
      setError(e?.message || 'Could not import the file');
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setResult(null);
    setPending(null);
    try {
      const rows = await sheet.readSheet(await file.arrayBuffer());
      if (previewRows) {
        setPending({ rows, data: await previewRows(rows) });
        return;
      }
      const data = await importRows(rows, updateExisting);
      setResult(data);
      if (data?.addedCount || data?.updatedCount) onImported?.();
    } catch (e) {
      setError(e?.message || 'Could not import the file');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant={variant} startIcon={<UploadFileRoundedIcon />} onClick={() => setOpen(true)} sx={sx}>
        Import Excel
      </Button>
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 48,
                    height: 48,
                    flexShrink: 0,
                    borderRadius: 2.5,
                    bgcolor: 'rgba(255,255,255,0.15)',
                    display: 'grid',
                    placeItems: 'center'
                  }}
                >
                  <UploadFileRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{subtitle}</Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                aria-label="Close"
                onClick={close}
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
            {managePath && (
              <ToggleButtonGroup
                exclusive
                fullWidth
                size="small"
                value={mode}
                disabled={busy}
                onChange={(_, value) => {
                  if (!value) return;
                  setMode(value);
                  setError('');
                  setResult(null);
                }}
                sx={{ bgcolor: '#fff' }}
              >
                <ToggleButton value="import">Import</ToggleButton>
                {deleteTools && <ToggleButton value="delete">Delete Items</ToggleButton>}
                {deleteTools && <ToggleButton value="trash">Trash</ToggleButton>}
              </ToggleButtonGroup>
            )}
            {mode !== 'import' && (
              <MenuItemsTrashPanel key={mode} mode={mode} menu={false} {...masterManager(managePath)} onChanged={() => onImported?.()} />
            )}
            {mode === 'import' && (
              <>
                {managePath && (
                  <FormControlLabel
                    control={<Switch checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} disabled={busy} />}
                    label={<Typography variant="body2">Update existing from the sheet (empty cells change nothing)</Typography>}
                  />
                )}
                <Typography variant="body2" color="text.secondary">
                  Download the demo sheet, fill it, then choose the file.{' '}
                  {previewRows ? `You see a preview first; the ${noun} are added when you press Import.` : `The ${noun} are added as soon as you choose it.`}{' '}
                  {skipText}
                </Typography>
                {sheetTypes && (
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    size="small"
                    value={sheetType}
                    disabled={busy}
                    onChange={(_, value) => {
                      if (!value) return;
                      setSheetType(value);
                      setError('');
                      setResult(null);
                      setPending(null);
                    }}
                    sx={{ bgcolor: '#fff' }}
                  >
                    {sheetTypes.map((type) => (
                      <ToggleButton key={type.value} value={type.value}>
                        {type.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                )}
                {/* Side by side; they wrap on a very narrow screen. */}
                <Stack direction="row" flexWrap="wrap" gap={1.5}>
                  <Button
                    variant="outlined"
                    startIcon={<FileDownloadRoundedIcon />}
                    onClick={sheet.downloadDemo}
                    sx={{ borderRadius: 2 }}
                  >
                    Download Demo Sheet
                  </Button>
                  <input ref={fileInput} type="file" accept=".xlsx" hidden onChange={handleFile} />
                  <Button
                    variant="contained"
                    startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <UploadFileRoundedIcon />}
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                    sx={{
                      borderRadius: 2,
                      color: '#fff',
                      background: GRADIENT,
                      '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
                    }}
                  >
                    {busy ? 'Please wait…' : 'Choose Excel File'}
                  </Button>
                </Stack>

                {error && <Alert severity="error">{error}</Alert>}
                {pending && (
                  <Stack spacing={1}>
                    <Alert severity="info">
                      Preview only, nothing is saved yet. {pending.data.invoices.length} to add, {pending.data.skipped.length} skipped
                      (already there), {pending.data.errors.length} with a mistake.
                    </Alert>
                    {pending.data.errors.map((item, index) => (
                      <Typography key={`e${index}`} variant="body2" color="error.main">
                        Row {item.row} — {item.name}: {item.reason}
                      </Typography>
                    ))}
                    {pending.data.skipped.map((item, index) => (
                      <Typography key={`s${index}`} variant="body2" color="text.secondary">
                        Row {item.row} — {item.name}: {item.reason}
                      </Typography>
                    ))}
                    {pending.data.invoices.map((invoice) => (
                      <Box
                        key={`${invoice.party}|${invoice.invoiceNo}`}
                        sx={{ bgcolor: '#fff', border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5 }}
                      >
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {invoice.party} / {invoice.invoiceNo} — ₹{invoice.grandTotal}
                        </Typography>
                        {invoice.lines.map((line, index) => (
                          <Typography key={index} variant="caption" display="block" color="text.secondary">
                            {line.name} · {[line.category, line.subCategory].filter(Boolean).join(' / ') || 'No category'} · {line.quantity}{' '}
                            {line.unit} × ₹{line.rate} = ₹{line.total}
                          </Typography>
                        ))}
                      </Box>
                    ))}
                    {(pending.data.warnings || []).map((item, index) => (
                      <Typography key={`w${index}`} variant="body2" color="warning.main">
                        {item.name}: {item.reason}
                      </Typography>
                    ))}
                  </Stack>
                )}
                {result && (
                  <Stack spacing={1}>
                    <Alert severity={result.addedCount ? 'success' : 'info'}>
                      {result.addedCount} added, {result.updatedCount || 0} updated, {result.skipped.length} skipped (already there),{' '}
                      {result.errors.length} with a mistake.
                    </Alert>
                    {(result.notes || []).map((note) => (
                      <Typography key={note.voucherNumber} variant="body2" color="success.main">
                        {note.voucherNumber} — {note.party} / {note.invoiceNo}: {note.items} {note.items === 1 ? 'item' : 'items'}, ₹
                        {note.grandTotal}
                      </Typography>
                    ))}
                    {(result.warnings || []).map((item, index) => (
                      <Typography key={`w${index}`} variant="body2" color="warning.main">
                        {item.name}: {item.reason}
                      </Typography>
                    ))}
                    {[
                      ...result.errors.map((item) => ({ ...item, kind: 'Mistake' })),
                      ...result.skipped.map((item) => ({ ...item, kind: 'Skipped' }))
                    ].map((item, index) => (
                      <Typography key={index} variant="body2" color={item.kind === 'Mistake' ? 'error.main' : 'text.secondary'}>
                        {item.row ? `Row ${item.row}` : 'File'}
                        {item.name ? ` — ${item.name}` : ''}: {item.reason}
                      </Typography>
                    ))}
                  </Stack>
                )}
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={close} disabled={busy} sx={{ borderRadius: 2 }}>
            {pending ? 'Cancel' : 'Close'}
          </Button>
          {pending && mode === 'import' && (
            <Button
              variant="contained"
              onClick={confirmImport}
              disabled={busy || !pending.data.invoices.length}
              sx={{ borderRadius: 2, px: 3, color: '#fff', background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
            >
              Import
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}

ExcelImportButton.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  noun: PropTypes.string.isRequired,
  skipText: PropTypes.string.isRequired,
  downloadDemo: PropTypes.func.isRequired,
  readSheet: PropTypes.func.isRequired,
  importRows: PropTypes.func.isRequired,
  onImported: PropTypes.func,
  variant: PropTypes.string,
  sx: PropTypes.object,
  managePath: PropTypes.string,
  sheetTypes: PropTypes.arrayOf(PropTypes.object),
  previewRows: PropTypes.func
};
