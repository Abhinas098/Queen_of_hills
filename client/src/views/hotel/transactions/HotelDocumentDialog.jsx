import { useEffect, useRef, useState } from 'react';
import { useDispatch } from '../../../store';
import { updateBookingEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import * as hotelApi from '../../../api/hotel';

import ArticleRoundedIcon from '@mui/icons-material/ArticleRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import FileUploadRoundedIcon from '@mui/icons-material/FileUploadRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

const GRADIENT  = 'linear-gradient(135deg, #1a237e 0%, #3949ab 100%)';
const ACCENT    = '#3949ab';

const LABEL_PRESETS = ['ID Document', 'Passport Copy', 'Visa Copy', 'Address Proof', 'Photo'];

const isImage = (url = '') => /\.(jpg|jpeg|png|gif|webp|bmp|svg)(\?|$)/i.test(url);
const isPdf   = (url = '') => /\.pdf(\?|$)/i.test(url);

function DocCard({ doc, onView, onDelete, deleting }) {
  const img = isImage(doc.url);
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : null;

  return (
    <Box sx={{
      display: 'flex', alignItems: 'center', gap: 1.5,
      p: 1.5, borderRadius: 2, bgcolor: '#fff', border: '1.5px solid', borderColor: 'divider',
      transition: 'border-color 0.12s',
      '&:hover': { borderColor: ACCENT },
    }}>
      {/* Thumbnail or icon */}
      {img ? (
        <Box
          component="img"
          src={doc.url}
          onClick={onView}
          sx={{ width: 44, height: 44, borderRadius: 1.5, objectFit: 'cover', cursor: 'pointer', flexShrink: 0, border: '1px solid', borderColor: 'divider' }}
        />
      ) : (
        <Box
          onClick={onView}
          sx={{ width: 44, height: 44, borderRadius: 1.5, bgcolor: alpha(ACCENT, 0.08), display: 'grid', placeItems: 'center', cursor: 'pointer', flexShrink: 0 }}>
          {isPdf(doc.url)
            ? <ArticleRoundedIcon sx={{ fontSize: 22, color: '#d32f2f' }} />
            : <DescriptionRoundedIcon sx={{ fontSize: 22, color: ACCENT }} />}
        </Box>
      )}

      {/* Label + date */}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'text.primary', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {doc.label || 'Document'}
        </Typography>
        {doc.uploadedAt && (
          <Typography sx={{ fontSize: 10.5, color: 'text.disabled', mt: 0.2 }}>
            Uploaded {fmtDate(doc.uploadedAt)}
          </Typography>
        )}
      </Box>

      {/* Actions */}
      <Stack direction="row" spacing={0.5}>
        <Tooltip title="View document" arrow>
          <IconButton size="small" onClick={onView}
            sx={{ borderRadius: 1.5, color: ACCENT, bgcolor: alpha(ACCENT, 0.07), '&:hover': { bgcolor: alpha(ACCENT, 0.15) } }}>
            <OpenInNewRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title="Remove document" arrow>
          <IconButton size="small" onClick={onDelete} disabled={deleting}
            sx={{ borderRadius: 1.5, color: '#d32f2f', bgcolor: alpha('#d32f2f', 0.06), '&:hover': { bgcolor: alpha('#d32f2f', 0.14) } }}>
            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      </Stack>
    </Box>
  );
}

function UploadSection({ onUpload, uploading }) {
  const fileRef    = useRef();
  const [label,    setLabel]    = useState('');
  const [custom,   setCustom]   = useState('');
  const [useCustom,setUseCustom]= useState(false);

  function selectLabel(val) {
    if (val === '__custom__') { setUseCustom(true); setLabel(''); }
    else { setUseCustom(false); setLabel(val); setCustom(''); }
  }

  function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const finalLabel = useCustom ? custom.trim() : label;
    if (!finalLabel) {
      e.target.value = '';
      return;
    }
    onUpload(file, finalLabel);
    e.target.value = '';
    setLabel('');
    setCustom('');
    setUseCustom(false);
  }

  const readyToUpload = useCustom ? custom.trim().length > 0 : label.length > 0;

  return (
    <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha(ACCENT, 0.04), border: `1.5px dashed ${alpha(ACCENT, 0.3)}` }}>
      <Typography sx={{ fontSize: 11, fontWeight: 800, color: ACCENT, letterSpacing: 0.8, textTransform: 'uppercase', mb: 1.25 }}>
        Upload New Document
      </Typography>
      <Stack spacing={1.25}>
        {/* Label row */}
        <Stack direction="row" spacing={1} alignItems="flex-start" flexWrap="wrap" useFlexGap>
          <Select size="small" value={useCustom ? '__custom__' : label}
            onChange={(e) => selectLabel(e.target.value)} displayEmpty
            sx={{ bgcolor: '#fff', borderRadius: 1.5, minWidth: 160, fontSize: 12.5, '& .MuiSelect-select': { py: 0.85 } }}>
            <MenuItem value=""><em style={{ color: '#aaa', fontSize: 12 }}>Select label…</em></MenuItem>
            {LABEL_PRESETS.map((p) => <MenuItem key={p} value={p} sx={{ fontSize: 12.5 }}>{p}</MenuItem>)}
            <MenuItem value="__custom__" sx={{ fontSize: 12.5, color: ACCENT }}>+ Custom label…</MenuItem>
          </Select>
          {useCustom && (
            <TextField size="small" placeholder="Enter label" value={custom}
              onChange={(e) => setCustom(e.target.value)}
              sx={{ bgcolor: '#fff', flex: 1, minWidth: 130, '& .MuiOutlinedInput-root': { borderRadius: 1.5 }, '& input': { fontSize: 12.5 } }} />
          )}
        </Stack>

        {/* Upload button */}
        <Box>
          <input ref={fileRef} type="file" accept="image/*,application/pdf,.doc,.docx" hidden onChange={handleFile} />
          <Button size="small" variant="contained" disabled={!readyToUpload || uploading}
            startIcon={uploading ? <CircularProgress size={13} color="inherit" /> : <FileUploadRoundedIcon />}
            onClick={() => fileRef.current?.click()}
            sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 12, fontWeight: 700, bgcolor: ACCENT,
              '&:hover': { bgcolor: '#283593' }, '&.Mui-disabled': { bgcolor: 'rgba(0,0,0,0.12)' } }}>
            {uploading ? 'Uploading…' : 'Choose File & Upload'}
          </Button>
          {!readyToUpload && (
            <Typography variant="caption" color="text.disabled" sx={{ ml: 1.25 }}>
              Select a label first
            </Typography>
          )}
        </Box>
      </Stack>
    </Box>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────
export default function HotelDocumentDialog({ open, booking, room, onClose, onSaved }) {
  const dispatch = useDispatch();
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [primaryDocs, setPrimaryDocs] = useState([]);
  const [guests,      setGuests]      = useState([]);
  const [uploading,   setUploading]   = useState(false);
  const [saving,      setSaving]      = useState(false);

  useEffect(() => {
    if (open && booking) {
      setPrimaryDocs(booking.documents || []);
      setGuests((booking.additionalGuests || []).map((g) => ({ ...g, documents: g.documents || [] })));
    }
    if (!open) { setPrimaryDocs([]); setGuests([]); }
  }, [open, booking]);

  async function handleUploadPrimary(file, label) {
    setUploading(true);
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) {
        setPrimaryDocs((prev) => [
          ...prev.filter((d) => d.label !== label),
          { label, url: data.url, uploadedAt: new Date().toISOString() },
        ]);
      }
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading(false);
    }
  }

  async function handleUploadGuest(idx, file, label) {
    const key = `guest-${idx}`;
    setUploading(key);
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) {
        setGuests((prev) => prev.map((g, i) => i === idx
          ? { ...g, documents: [...(g.documents || []).filter((d) => d.label !== label), { label, url: data.url, uploadedAt: new Date().toISOString() }] }
          : g
        ));
      }
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [key]: false }));
    }
  }

  async function handleSave() {
    if (!booking || saving) return;
    setSaving(true);
    const result = await dispatch(updateBookingEntry({
      id: booking._id,
      payload: {
        documents: primaryDocs,
        additionalGuests: guests,
      },
    }));
    setSaving(false);
    if (updateBookingEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Save failed', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Documents saved', severity: 'success' }));
    onSaved?.();
    onClose();
  }

  const totalDocs = primaryDocs.length + guests.reduce((s, g) => s + (g.documents?.length || 0), 0);

  if (!open || !booking) return null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <DescriptionRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Document Info</Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip label={`Room ${room?.roomNumber || '—'}`} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }} />
                  <Chip label={booking.guestName} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }} />
                  {totalDocs > 0 && (
                    <Chip label={`${totalDocs} doc${totalDocs > 1 ? 's' : ''}`} size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.22)', color: '#fff' }} />
                  )}
                </Stack>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Content ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* Primary Guest Documents */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
              <BadgeRoundedIcon sx={{ fontSize: 16, color: ACCENT }} />
              <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: ACCENT, letterSpacing: 1, textTransform: 'uppercase' }}>
                Primary Guest — {booking.guestName}
              </Typography>
              <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(ACCENT, 0.2) }} />
              {primaryDocs.length > 0 && (
                <Chip label={primaryDocs.length} size="small"
                  sx={{ height: 20, fontWeight: 700, fontSize: 10.5, bgcolor: ACCENT, color: '#fff' }} />
              )}
            </Stack>

            {primaryDocs.length === 0 ? (
              <Box sx={{ py: 3, textAlign: 'center' }}>
                <DescriptionRoundedIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 0.75 }} />
                <Typography variant="body2" color="text.disabled">No documents uploaded yet.</Typography>
              </Box>
            ) : (
              <Stack spacing={1} sx={{ mb: 2 }}>
                {primaryDocs.map((doc) => (
                  <DocCard key={doc.label}
                    doc={doc}
                    onView={() => window.open(doc.url, '_blank')}
                    onDelete={() => setPrimaryDocs((prev) => prev.filter((d) => d.label !== doc.label))}
                  />
                ))}
              </Stack>
            )}

            <UploadSection uploading={uploading === true} onUpload={handleUploadPrimary} />
          </Box>

          {/* Additional Guest Documents */}
          {guests.length > 0 && guests.map((g, idx) => (
            <Box key={idx} sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
                <GroupRoundedIcon sx={{ fontSize: 16, color: '#546e7a' }} />
                <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: '#546e7a', letterSpacing: 1, textTransform: 'uppercase' }}>
                  Guest {idx + 2}{g.name ? ` — ${g.name}` : ''}
                </Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: '#e0e0e0' }} />
                {(g.documents?.length || 0) > 0 && (
                  <Chip label={g.documents.length} size="small"
                    sx={{ height: 20, fontWeight: 700, fontSize: 10.5, bgcolor: '#546e7a', color: '#fff' }} />
                )}
              </Stack>

              {(g.documents?.length || 0) === 0 ? (
                <Box sx={{ py: 2.5, textAlign: 'center' }}>
                  <Typography variant="body2" color="text.disabled">No documents uploaded.</Typography>
                </Box>
              ) : (
                <Stack spacing={1} sx={{ mb: 2 }}>
                  {g.documents.map((doc) => (
                    <DocCard key={doc.label}
                      doc={doc}
                      onView={() => window.open(doc.url, '_blank')}
                      onDelete={() => setGuests((prev) => prev.map((gg, i) =>
                        i === idx ? { ...gg, documents: gg.documents.filter((d) => d.label !== doc.label) } : gg
                      ))}
                    />
                  ))}
                </Stack>
              )}

              <UploadSection
                uploading={uploading === `guest-${idx}`}
                onUpload={(file, label) => handleUploadGuest(idx, file, label)}
              />
            </Box>
          ))}

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Close</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}
            startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <SaveRoundedIcon />}
            sx={{
              borderRadius: 2, px: 3,
              background: GRADIENT,
              '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}>
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
