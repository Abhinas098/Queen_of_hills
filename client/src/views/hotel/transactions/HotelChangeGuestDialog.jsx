import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from '../../../store';
import { updateBookingEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import * as hotelApi from '../../../api/hotel';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded';
import AttachmentIcon from '@mui/icons-material/Attachment';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import FlightLandRoundedIcon from '@mui/icons-material/FlightLandRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

// ─── Constants ────────────────────────────────────────────────────────────────
const GRADIENT  = 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)';
const ACCENT    = '#7b1fa2';
const FG_COLOR  = '#e65100';
const FIELD_SX  = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const SELECT_SX = { bgcolor: '#fff', borderRadius: 2 };

const ID_TYPES = ['Aadhaar', 'PAN', 'Passport', 'Driving License', 'Voter ID'];

// ─── Helpers ──────────────────────────────────────────────────────────────────
const toDateStr = (v) => {
  if (!v) return '';
  try { return new Date(v).toISOString().split('T')[0]; } catch { return ''; }
};

function makeGuest() {
  return {
    _key: Date.now() + Math.random(),
    name: '', type: 'Adult', gender: '', mobile: '', idNumber: '',
    isForeigner: false, documents: [],
    indiaArrivalDate: '', nationality: '',
    passportNo: '', passportIssueDate: '',
    visaNo: '', visaExpiry: '',
  };
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function Field({ label, required, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}{required && ' *'}
      </Typography>
      {children}
    </Stack>
  );
}

function SectionHead({ label, icon: Icon, color }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
      {Icon && <Icon sx={{ fontSize: 16, color, flexShrink: 0 }} />}
      <Typography sx={{ fontSize: 10.5, fontWeight: 800, color, letterSpacing: 1, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(color, 0.22) }} />
    </Stack>
  );
}

function UploadSlot({ label, doc, uploading, inputId, onUpload, onRemove }) {
  return (
    <>
      <input id={inputId} type="file" accept="image/*,application/pdf" hidden
        onChange={(e) => { onUpload(e.target.files[0]); e.target.value = ''; }} />
      {doc ? (
        <Stack direction="row" spacing={0.75} alignItems="center"
          sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: '100%' }}>
          <AttachFileRoundedIcon sx={{ fontSize: 14, color: '#16a34a' }} />
          <Typography sx={{ fontSize: 11, color: '#15803d', fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {label} Uploaded
          </Typography>
          <IconButton size="small" onClick={onRemove} sx={{ p: 0.2, color: '#ef4444' }}>
            <CloseRoundedIcon sx={{ fontSize: 12 }} />
          </IconButton>
        </Stack>
      ) : (
        <Button fullWidth size="small" variant="outlined"
          disabled={uploading}
          onClick={() => document.getElementById(inputId)?.click()}
          startIcon={uploading ? <CircularProgress size={13} /> : <AttachmentIcon sx={{ fontSize: 15 }} />}
          sx={{ borderRadius: 2, textTransform: 'none', fontSize: 11.5, fontWeight: 700, color: ACCENT, borderColor: ACCENT, py: 0.6 }}>
          {uploading ? 'Uploading…' : `Upload ${label}`}
        </Button>
      )}
    </>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────
export default function HotelChangeGuestDialog({ open, booking, room, onClose, onSaved }) {
  const dispatch  = useDispatch();
  const theme     = useTheme();
  const isMobile  = useMediaQuery(theme.breakpoints.down('sm'));

  const idDocRef       = useRef();
  const passportDocRef = useRef();

  const [form,      setForm]      = useState(null);
  const [saving,    setSaving]    = useState(false);
  const [uploading, setUploading] = useState({});

  // ── Initialise form from booking ──
  useEffect(() => {
    if (open && booking) {
      setForm({
        guestName:         booking.guestName      || '',
        phone:             booking.phone          || '',
        dob:               toDateStr(booking.dob),
        gender:            booking.gender         || '',
        email:             booking.email          || '',
        country:           booking.country        || 'India',
        arrivedFrom:       booking.arrivedFrom    || '',
        purposeOfVisit:    booking.purposeOfVisit || '',
        address:           booking.address        || '',
        idType:            booking.idType         || '',
        idNumber:          booking.idNumber       || '',
        isForeigner:       booking.isForeigner    ?? false,
        // Foreigner
        indiaArrivalDate:  toDateStr(booking.indiaArrivalDate),
        stayDuration:      booking.stayDuration   || '',
        nationality:       booking.nationality    || '',
        passportNo:        booking.passportNo     || '',
        passportIssueDate: toDateStr(booking.passportIssueDate),
        passportIssuedAt:  booking.passportIssuedAt || '',
        visaNo:            booking.visaNo         || '',
        visaIssueDate:     toDateStr(booking.visaIssueDate),
        visaIssuedAt:      booking.visaIssuedAt   || '',
        visaExpiry:        toDateStr(booking.visaExpiry),
        documents:         booking.documents      || [],
        additionalGuests:  (booking.additionalGuests || []).map((g) => ({
          ...makeGuest(), ...g,
          _key:              g._id || Date.now() + Math.random(),
          passportIssueDate: toDateStr(g.passportIssueDate),
          visaExpiry:        toDateStr(g.visaExpiry),
          indiaArrivalDate:  toDateStr(g.indiaArrivalDate),
          documents:         g.documents || [],
        })),
      });
    }
    if (!open) { setForm(null); setUploading({}); }
  }, [open, booking]);

  // ── Helpers ──
  function set(key, val) { setForm((p) => ({ ...p, [key]: val })); }

  function addGuest()         { setForm((p) => ({ ...p, additionalGuests: [...p.additionalGuests, makeGuest()] })); }
  function removeGuest(key)   { setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.filter((g) => g._key !== key) })); }
  function setGuest(key, k, v){ setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.map((g) => g._key === key ? { ...g, [k]: v } : g) })); }

  const age = useMemo(() => {
    if (!form?.dob) return '';
    const yrs = Math.floor((Date.now() - new Date(form.dob)) / (365.25 * 86400000));
    return yrs >= 0 ? yrs : '';
  }, [form?.dob]);

  // ── Document uploads ──
  async function uploadDoc(file, docLabel, onDone) {
    if (!file) return;
    setUploading((p) => ({ ...p, [docLabel]: true }));
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) onDone(data.url);
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [docLabel]: false }));
    }
  }

  function setPrimaryDoc(label, url) {
    setForm((p) => ({ ...p, documents: [...p.documents.filter((d) => d.label !== label), { label, url }] }));
  }
  function removePrimaryDoc(label) {
    setForm((p) => ({ ...p, documents: p.documents.filter((d) => d.label !== label) }));
  }
  function setGuestDoc(gKey, url) {
    setGuest(gKey, 'documents', url ? [{ label: 'ID Document', url }] : []);
  }

  // ── Save ──
  async function handleSave() {
    if (!form || saving) return;
    if (!form.guestName.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Guest name is required', severity: 'warning' }));
      return;
    }
    if (!form.phone.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Phone number is required', severity: 'warning' }));
      return;
    }
    setSaving(true);
    const payload = {
      guestName: form.guestName, phone: form.phone, dob: form.dob,
      gender: form.gender, email: form.email, country: form.country,
      arrivedFrom: form.arrivedFrom, purposeOfVisit: form.purposeOfVisit, address: form.address,
      idType: form.idType, idNumber: form.idNumber,
      isForeigner: form.isForeigner,
      indiaArrivalDate: form.indiaArrivalDate, stayDuration: form.stayDuration,
      nationality: form.nationality, passportNo: form.passportNo,
      passportIssueDate: form.passportIssueDate, passportIssuedAt: form.passportIssuedAt,
      visaNo: form.visaNo, visaIssueDate: form.visaIssueDate,
      visaIssuedAt: form.visaIssuedAt, visaExpiry: form.visaExpiry,
      documents: form.documents,
      additionalGuests: form.additionalGuests.map(({ _key, ...rest }) => rest),
    };
    const result = await dispatch(updateBookingEntry({ id: booking._id, payload }));
    setSaving(false);
    if (updateBookingEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update guest info', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Guest information updated', severity: 'success' }));
    onSaved?.();
    onClose();
  }

  if (!open || !form) return null;

  const idDoc       = form.documents.find((d) => d.label === 'ID Document');
  const passportDoc = form.documents.find((d) => d.label === 'Passport / Visa Document');

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <ManageAccountsRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Change Guest Info
                </Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip label={`Room ${room?.roomNumber || '—'}`} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }} />
                  <Chip label={booking.guestName} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }} />
                  {booking.isForeigner && (
                    <Chip label="Foreigner" size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(FG_COLOR, 0.75), color: '#fff' }} />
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

      {/* ── Form ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* ── Section 1: Primary Guest ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Primary Guest" icon={ManageAccountsRoundedIcon} color={ACCENT} />
            <Grid container spacing={2.25}>

              {/* Name + Phone */}
              <Grid size={{ xs: 12, sm: 7 }}>
                <Field label="Guest Name" required>
                  <TextField fullWidth value={form.guestName}
                    onChange={(e) => set('guestName', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 5 }}>
                <Field label="Phone No." required>
                  <TextField fullWidth value={form.phone}
                    onChange={(e) => set('phone', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* DOB + Gender + Age */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Date of Birth">
                  <TextField fullWidth type="date" value={form.dob}
                    onChange={(e) => set('dob', e.target.value)}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 7, sm: 5 }}>
                <Field label="Gender">
                  <Select fullWidth value={form.gender} onChange={(e) => set('gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    <MenuItem value="Male">Male</MenuItem>
                    <MenuItem value="Female">Female</MenuItem>
                    <MenuItem value="Other">Other</MenuItem>
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 5, sm: 3 }}>
                <Field label="Age">
                  <TextField fullWidth disabled value={age !== '' ? `${age} yrs` : '—'} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* Email + Country */}
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Email">
                  <TextField fullWidth type="email" value={form.email}
                    onChange={(e) => set('email', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Country">
                  <TextField fullWidth value={form.country}
                    onChange={(e) => set('country', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* Arrived From + Purpose */}
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Arrived From">
                  <TextField fullWidth value={form.arrivedFrom}
                    onChange={(e) => set('arrivedFrom', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Purpose of Visit">
                  <TextField fullWidth value={form.purposeOfVisit}
                    onChange={(e) => set('purposeOfVisit', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* Address */}
              <Grid size={{ xs: 12 }}>
                <Field label="Address">
                  <TextField fullWidth multiline rows={2} value={form.address}
                    onChange={(e) => set('address', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>

              {/* ID Type + Number + Upload + Foreigner toggle */}
              <Grid size={{ xs: 5, sm: 4 }}>
                <Field label="ID Type">
                  <Select fullWidth value={form.idType} onChange={(e) => set('idType', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {ID_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 7, sm: 4 }}>
                <Field label="ID Number">
                  <TextField fullWidth value={form.idNumber}
                    onChange={(e) => set('idNumber', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }} sx={{ display: 'flex', alignItems: 'flex-end', pb: 0.5 }}>
                <UploadSlot
                  label="ID Doc"
                  doc={idDoc}
                  uploading={!!uploading['ID Document']}
                  inputId="cg-id-doc"
                  onUpload={(f) => uploadDoc(f, 'ID Document', (url) => setPrimaryDoc('ID Document', url))}
                  onRemove={() => removePrimaryDoc('ID Document')}
                />
              </Grid>

              {/* Foreigner toggle */}
              <Grid size={{ xs: 12 }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', px: 1.5, py: 0.75, borderRadius: 2, border: '1.5px solid', borderColor: form.isForeigner ? alpha(FG_COLOR, 0.4) : 'divider', bgcolor: form.isForeigner ? alpha(FG_COLOR, 0.05) : 'transparent', transition: 'all 0.15s' }}>
                  <FormControlLabel
                    control={<Switch checked={form.isForeigner} onChange={(e) => set('isForeigner', e.target.checked)} color="warning" />}
                    label={
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: form.isForeigner ? FG_COLOR : 'text.secondary' }}>
                        {form.isForeigner ? 'Marked as Foreigner' : 'Is Foreigner?'}
                      </Typography>
                    }
                    sx={{ m: 0 }}
                  />
                </Box>
              </Grid>
            </Grid>
          </Box>

          {/* ── Section 2: Foreigner Details ── */}
          <Collapse in={form.isForeigner} unmountOnExit>
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: `1.5px solid ${alpha(FG_COLOR, 0.35)}`, background: `linear-gradient(135deg, #fff 82%, ${alpha(FG_COLOR, 0.04)} 100%)` }}>
              <SectionHead label="Foreigner Details" icon={FlightLandRoundedIcon} color={FG_COLOR} />
              <Grid container spacing={2.25}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="India Arrival Date">
                    <TextField fullWidth type="date" value={form.indiaArrivalDate}
                      onChange={(e) => set('indiaArrivalDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Stay Duration">
                    <TextField fullWidth value={form.stayDuration}
                      onChange={(e) => set('stayDuration', e.target.value)} placeholder="e.g. 7 days" sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Nationality">
                    <TextField fullWidth value={form.nationality}
                      onChange={(e) => set('nationality', e.target.value)} sx={FIELD_SX} />
                  </Field>
                </Grid>

                {/* Passport */}
                <Grid size={{ xs: 12 }}>
                  <Box sx={{ pt: 1.5, borderTop: `1px dashed ${alpha(FG_COLOR, 0.25)}` }}>
                    <Typography sx={{ fontSize: 10, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase', mb: 1.5 }}>
                      Passport
                    </Typography>
                    <Grid container spacing={2.25}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Passport No.">
                          <TextField fullWidth value={form.passportNo}
                            onChange={(e) => set('passportNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Issue Date">
                          <TextField fullWidth type="date" value={form.passportIssueDate}
                            onChange={(e) => set('passportIssueDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Issued At">
                          <TextField fullWidth value={form.passportIssuedAt}
                            onChange={(e) => set('passportIssuedAt', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <UploadSlot
                          label="Passport / Visa Document"
                          doc={passportDoc}
                          uploading={!!uploading['Passport / Visa Document']}
                          inputId="cg-passport-doc"
                          onUpload={(f) => uploadDoc(f, 'Passport / Visa Document', (url) => setPrimaryDoc('Passport / Visa Document', url))}
                          onRemove={() => removePrimaryDoc('Passport / Visa Document')}
                        />
                      </Grid>
                    </Grid>
                  </Box>
                </Grid>

                {/* VISA */}
                <Grid size={{ xs: 12 }}>
                  <Box sx={{ pt: 1.5, borderTop: `1px dashed ${alpha(FG_COLOR, 0.25)}` }}>
                    <Typography sx={{ fontSize: 10, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase', mb: 1.5 }}>
                      Visa
                    </Typography>
                    <Grid container spacing={2.25}>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <Field label="VISA No.">
                          <TextField fullWidth value={form.visaNo}
                            onChange={(e) => set('visaNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <Field label="Issue Date">
                          <TextField fullWidth type="date" value={form.visaIssueDate}
                            onChange={(e) => set('visaIssueDate', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <Field label="Issued At">
                          <TextField fullWidth value={form.visaIssuedAt}
                            onChange={(e) => set('visaIssuedAt', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3 }}>
                        <Field label="VISA Expiry">
                          <TextField fullWidth type="date" value={form.visaExpiry}
                            onChange={(e) => set('visaExpiry', e.target.value)} InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                    </Grid>
                  </Box>
                </Grid>
              </Grid>
            </Box>
          </Collapse>

          {/* ── Section 3: Additional Guests ── */}
          <Accordion disableGutters elevation={0}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
              sx={{ bgcolor: '#fff', minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 0 } }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <GroupRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 12.5, color: ACCENT }}>Additional Guests</Typography>
                {form.additionalGuests.length > 0 && (
                  <Chip label={form.additionalGuests.length} size="small"
                    sx={{ fontWeight: 700, height: 22, fontSize: 11, bgcolor: ACCENT, color: '#fff' }} />
                )}
              </Stack>
            </AccordionSummary>

            <AccordionDetails sx={{ px: 2.5, pb: 2.5, bgcolor: 'grey.50' }}>
              <Stack spacing={1.5}>
                {form.additionalGuests.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ py: 1, textAlign: 'center' }}>
                    No additional guests added yet.
                  </Typography>
                ) : form.additionalGuests.map((g, i) => (
                  <Box key={g._key}
                    sx={{ p: 2, borderRadius: 2, bgcolor: '#fff', border: '1.5px solid', borderColor: g.isForeigner ? alpha(FG_COLOR, 0.35) : 'divider' }}>

                    {/* Guest header */}
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', letterSpacing: 0.5 }}>
                          GUEST {i + 2}
                        </Typography>
                        {g.isForeigner && (
                          <Chip label="Foreigner" size="small"
                            sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(FG_COLOR, 0.1), color: FG_COLOR, border: `1px solid ${alpha(FG_COLOR, 0.3)}` }} />
                        )}
                      </Stack>
                      <IconButton size="small" color="error" onClick={() => removeGuest(g._key)} sx={{ borderRadius: 1.5 }}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>

                    {/* Guest fields */}
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Name">
                          <TextField size="small" fullWidth value={g.name}
                            onChange={(e) => setGuest(g._key, 'name', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Type">
                          <Select size="small" fullWidth value={g.type}
                            onChange={(e) => setGuest(g._key, 'type', e.target.value)} sx={SELECT_SX}>
                            <MenuItem value="Adult">Adult</MenuItem>
                            <MenuItem value="Child">Child</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Gender">
                          <Select size="small" fullWidth value={g.gender}
                            onChange={(e) => setGuest(g._key, 'gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                            <MenuItem value="">—</MenuItem>
                            <MenuItem value="Male">Male</MenuItem>
                            <MenuItem value="Female">Female</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Mobile">
                          <TextField size="small" fullWidth value={g.mobile}
                            onChange={(e) => setGuest(g._key, 'mobile', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="ID No.">
                          <TextField size="small" fullWidth value={g.idNumber}
                            onChange={(e) => setGuest(g._key, 'idNumber', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>

                      {/* Guest doc upload */}
                      <Grid size={{ xs: 12 }}>
                        {(g.documents || []).length > 0 ? (
                          <Stack direction="row" spacing={0.75} alignItems="center"
                            sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: 'fit-content' }}>
                            <AttachFileRoundedIcon sx={{ fontSize: 14, color: '#16a34a' }} />
                            <Typography sx={{ fontSize: 11, color: '#15803d', fontWeight: 600 }}>ID Document Uploaded</Typography>
                            <IconButton size="small" onClick={() => setGuestDoc(g._key, null)} sx={{ p: 0.2, color: '#ef4444' }}>
                              <CloseRoundedIcon sx={{ fontSize: 12 }} />
                            </IconButton>
                          </Stack>
                        ) : (
                          <>
                            <input id={`cg-gdoc-${g._key}`} type="file" accept="image/*,application/pdf" hidden
                              onChange={(e) => {
                                const f = e.target.files[0];
                                uploadDoc(f, `guest-${g._key}`, (url) => setGuestDoc(g._key, url));
                                e.target.value = '';
                              }} />
                            <Button size="small" variant="outlined"
                              disabled={!!uploading[`guest-${g._key}`]}
                              onClick={() => document.getElementById(`cg-gdoc-${g._key}`)?.click()}
                              startIcon={uploading[`guest-${g._key}`] ? <CircularProgress size={13} /> : <AttachmentIcon sx={{ fontSize: 14 }} />}
                              sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 11, fontWeight: 700, color: ACCENT, borderColor: ACCENT, py: 0.5 }}>
                              {uploading[`guest-${g._key}`] ? 'Uploading…' : 'Upload ID Doc'}
                            </Button>
                          </>
                        )}
                      </Grid>
                    </Grid>

                    {/* Per-guest foreigner toggle */}
                    <Stack direction="row" alignItems="center" sx={{ mt: 1.25 }}>
                      <FormControlLabel
                        control={<Switch size="small" checked={g.isForeigner} onChange={(e) => setGuest(g._key, 'isForeigner', e.target.checked)} color="warning" />}
                        label={<Typography sx={{ fontSize: 11, fontWeight: 700, color: g.isForeigner ? FG_COLOR : 'text.secondary' }}>Is Foreigner</Typography>}
                        sx={{ ml: 0 }}
                      />
                    </Stack>

                    {/* Per-guest foreigner fields */}
                    <Collapse in={g.isForeigner} unmountOnExit>
                      <Box sx={{ mt: 1.5, pt: 1.5, px: 1.5, pb: 1.5, borderTop: `1px dashed ${alpha(FG_COLOR, 0.3)}`, bgcolor: alpha(FG_COLOR, 0.03), borderRadius: 1.5 }}>
                        <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase', mb: 1.25 }}>
                          Foreigner / Visa Details
                        </Typography>
                        <Grid container spacing={1.5}>
                          {[
                            { label: 'India Arrival Date', key: 'indiaArrivalDate', type: 'date' },
                            { label: 'Nationality',         key: 'nationality',      type: 'text' },
                            { label: 'Passport No.',        key: 'passportNo',       type: 'text' },
                            { label: 'Passport Issue Date', key: 'passportIssueDate',type: 'date' },
                            { label: 'VISA No.',            key: 'visaNo',           type: 'text' },
                            { label: 'VISA Expiry',         key: 'visaExpiry',       type: 'date' },
                          ].map(({ label, key, type }) => (
                            <Grid key={key} size={{ xs: 6, sm: 4 }}>
                              <Field label={label}>
                                <TextField size="small" fullWidth type={type} value={g[key] || ''}
                                  onChange={(e) => setGuest(g._key, key, e.target.value)}
                                  InputLabelProps={type === 'date' ? { shrink: true } : undefined}
                                  sx={FIELD_SX} />
                              </Field>
                            </Grid>
                          ))}
                        </Grid>
                      </Box>
                    </Collapse>
                  </Box>
                ))}

                <Box>
                  <Button size="small" startIcon={<AddRoundedIcon />} onClick={addGuest}
                    variant="outlined" color="secondary"
                    sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none', fontWeight: 700 }}>
                    Add Guest
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1.25} sx={{ width: '100%' }}>
          {/* Summary chips */}
          {(form.isForeigner || form.additionalGuests.length > 0) && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {form.isForeigner && (
                <Chip size="small" label="Foreigner"
                  sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha(FG_COLOR, 0.1), color: FG_COLOR, border: `1px solid ${alpha(FG_COLOR, 0.3)}` }} />
              )}
              {form.additionalGuests.length > 0 && (
                <Chip size="small"
                  label={`${form.additionalGuests.length} additional guest${form.additionalGuests.length > 1 ? 's' : ''}`}
                  sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
              )}
            </Stack>
          )}

          {/* Action buttons */}
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" alignItems="center" flexWrap="wrap">
            <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Discard</Button>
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
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
