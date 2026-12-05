import { useEffect, useState } from 'react';

import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import {
  fetchWhatsappRecipients,
  addWhatsappRecipient,
  toggleWhatsappRecipient,
  deleteWhatsappRecipient,
  sendReportWhatsapp,
  sendReportEmail,
} from '../../../api/restaurant';
import useAuth from '../../../hooks/useAuth';

// Generic "Export / Send" (WhatsApp + Email) button for every restaurant report other than Daily
// Sales Report, which keeps its own existing, untouched implementation (2026-11-16). Reuses the
// same tenant-wide recipients list / WhatsApp key / SMTP config — this dialog only differs in
// WHAT it sends: the columns/rows/totalsRow the host report already built for its own Export
// button, passed straight through.
export default function ReportExportSendButton({ title, subtitle, columns, rows, totalsRow, emailOnly = false }) {
  const { printConfig } = useAuth();
  // emailOnly: the report offers Email (to the same recipients) but not WhatsApp.
  const whatsappEnabled = !emailOnly && printConfig?.whatsappReportEnabled === true;
  const emailEnabled    = printConfig?.emailReportEnabled    === true;
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState('pdf');
  const [sendWa, setSendWa] = useState(!emailOnly);
  const [sendEmail, setSendEmail] = useState(emailOnly);
  const [sending, setSending] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, severity: 'success', msg: '' });

  const [recipients, setRecipients] = useState([]);
  const [recipLoading, setRecipLoading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addSaving, setAddSaving] = useState(false);

  if (!whatsappEnabled && !emailEnabled) return null;

  const loadRecipients = async () => {
    setRecipLoading(true);
    try {
      setRecipients(await fetchWhatsappRecipients());
    } catch { /* ignore */ }
    finally { setRecipLoading(false); }
  };

  const handleOpen = () => {
    setOpen(true);
    loadRecipients();
  };

  const handleAddRecipient = async () => {
    if (!addName.trim() || !addPhone.trim()) return;
    setAddSaving(true);
    try {
      const updated = await addWhatsappRecipient({ name: addName.trim(), phone: addPhone.trim(), email: addEmail.trim() });
      setRecipients(updated);
      setAddOpen(false);
      setAddName(''); setAddPhone(''); setAddEmail('');
    } catch {
      setSnackbar({ open: true, severity: 'error', msg: 'Failed to add recipient' });
    } finally {
      setAddSaving(false);
    }
  };

  const handleToggleRecipient = async (id, active) => {
    try { setRecipients(await toggleWhatsappRecipient(id, !active)); } catch { /* ignore */ }
  };

  const handleDeleteRecipient = async (id) => {
    try { setRecipients(await deleteWhatsappRecipient(id)); } catch { /* ignore */ }
  };

  const handleSend = async () => {
    setSending(true);
    try {
      const payload = { title, subtitle, columns, rows, totalsRow, format };
      let anySent = false, anyFailed = false;

      if (sendWa) {
        const res = await sendReportWhatsapp(payload);
        if (res?.success) anySent = true; else anyFailed = true;
      }
      if (sendEmail) {
        const res = await sendReportEmail(payload);
        if (res?.success) anySent = true; else anyFailed = true;
      }

      if (anySent && !anyFailed) {
        setSnackbar({ open: true, severity: 'success', msg: 'Report sent!' });
        setOpen(false);
      } else if (anySent) {
        setSnackbar({ open: true, severity: 'warning', msg: 'Partially sent — check recipients' });
      } else {
        setSnackbar({ open: true, severity: 'error', msg: 'Send failed. Check WhatsApp/Email settings.' });
      }
    } catch {
      setSnackbar({ open: true, severity: 'error', msg: 'Send failed. Check WhatsApp/Email settings.' });
    } finally {
      setSending(false);
    }
  };

  const activeRecipients = recipients.filter((r) => r.active);
  const emailRecipients  = recipients.filter((r) => r.active && r.email);

  return (
    <>
      <Button
        onClick={handleOpen}
        startIcon={emailOnly ? <EmailRoundedIcon sx={{ fontSize: 18 }} /> : <WhatsAppIcon sx={{ fontSize: 18 }} />}
        variant="contained"
        sx={{
          borderRadius: 2,
          fontWeight: 700,
          textTransform: 'none',
          bgcolor: emailOnly ? '#7C3AED' : '#25D366',
          '&:hover': { bgcolor: emailOnly ? '#6D28D9' : '#1EBE5B' },
        }}
      >
        Export / Send
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #25D366 0%, #1EBE5B 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
                <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <SendRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>Export / Send Report</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>{title}</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2}>
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1, display: 'block' }}>FORMAT</Typography>
              <ToggleButtonGroup fullWidth size="small" exclusive value={format} onChange={(_, v) => v && setFormat(v)}>
                <ToggleButton value="pdf">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <LocalPrintshopRoundedIcon sx={{ fontSize: 18 }} />
                    <span>PDF</span>
                  </Stack>
                </ToggleButton>
                <ToggleButton value="excel">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <DownloadRoundedIcon sx={{ fontSize: 18 }} />
                    <span>Excel</span>
                  </Stack>
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>

            <Divider />

            {whatsappEnabled && (
              <Box>
                <FormControlLabel
                  control={<Checkbox checked={sendWa} onChange={(e) => setSendWa(e.target.checked)}
                    sx={{ color: '#25D366', '&.Mui-checked': { color: '#25D366' } }} />}
                  label={
                    <Stack direction="row" spacing={1} alignItems="center">
                      <WhatsAppIcon sx={{ color: '#25D366', fontSize: 20 }} />
                      <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Send via WhatsApp</Typography>
                    </Stack>
                  }
                />

                {sendWa && (
                  <Box sx={{ mt: 1.5, p: 1.5, bgcolor: '#fff', borderRadius: 2, border: '1px solid #E2E8F0' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                        RECIPIENTS ({activeRecipients.length} active)
                      </Typography>
                      <Button size="small" onClick={() => setAddOpen((v) => !v)}
                        sx={{ fontSize: 11, fontWeight: 700, color: '#25D366', minWidth: 0, textTransform: 'none' }}>
                        + Add
                      </Button>
                    </Stack>

                    {addOpen && (
                      <Box sx={{ mb: 1.5, p: 1.5, bgcolor: '#F0FFF4', borderRadius: 1.5, border: '1px solid #BBF7D0' }}>
                        <Stack spacing={1}>
                          <Stack spacing={0.5}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Name *</Typography>
                            <TextField size="small" fullWidth placeholder="Rajeev Sir" value={addName} onChange={(e) => setAddName(e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                          </Stack>
                          <Stack spacing={0.5}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone (with country code) *</Typography>
                            <TextField size="small" fullWidth placeholder="+919876543210" value={addPhone} onChange={(e) => setAddPhone(e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                          </Stack>
                          <Stack spacing={0.5}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Email (optional)</Typography>
                            <TextField size="small" fullWidth placeholder="rajeev@example.com" value={addEmail} onChange={(e) => setAddEmail(e.target.value)}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                          </Stack>
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            <Button size="small" onClick={() => { setAddOpen(false); setAddName(''); setAddPhone(''); }}
                              sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 12 }}>Cancel</Button>
                            <Button size="small" variant="contained" onClick={handleAddRecipient}
                              disabled={addSaving || !addName.trim() || !addPhone.trim()}
                              sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 12, bgcolor: '#25D366', '&:hover': { bgcolor: '#1EBE5B' } }}>
                              {addSaving ? 'Saving…' : 'Add'}
                            </Button>
                          </Stack>
                        </Stack>
                      </Box>
                    )}

                    {recipLoading ? (
                      <Box sx={{ textAlign: 'center', py: 1 }}><CircularProgress size={18} sx={{ color: '#25D366' }} /></Box>
                    ) : recipients.length === 0 ? (
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', py: 0.5 }}>
                        No recipients yet. Click + Add above.
                      </Typography>
                    ) : (
                      <Stack spacing={0.5}>
                        {recipients.map((r) => (
                          <Stack key={r._id} direction="row" alignItems="center" spacing={1}
                            sx={{ py: 0.5, px: 1, borderRadius: 1.5, bgcolor: r.active ? '#F0FFF4' : '#F8FAFC',
                              border: '1px solid', borderColor: r.active ? '#BBF7D0' : '#E2E8F0' }}>
                            <Checkbox size="small" checked={r.active}
                              onChange={() => handleToggleRecipient(r._id, r.active)}
                              sx={{ p: 0.3, color: '#25D366', '&.Mui-checked': { color: '#25D366' } }} />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: 13, fontWeight: 700, color: r.active ? '#1E293B' : '#94A3B8', lineHeight: 1.2 }}>
                                {r.name}
                              </Typography>
                              <Typography sx={{ fontSize: 11, color: '#64748B' }}>{r.phone}</Typography>
                              {r.email && <Typography sx={{ fontSize: 11, color: '#7C3AED' }}>{r.email}</Typography>}
                            </Box>
                            <IconButton size="small" onClick={() => handleDeleteRecipient(r._id)}
                              sx={{ color: '#CBD5E1', '&:hover': { color: '#EF4444' }, p: 0.3 }}>
                              <CloseRoundedIcon sx={{ fontSize: 14 }} />
                            </IconButton>
                          </Stack>
                        ))}
                      </Stack>
                    )}
                  </Box>
                )}
              </Box>
            )}

            {whatsappEnabled && emailEnabled && <Divider />}

            {emailEnabled && (
              <Box>
                <FormControlLabel
                  control={<Checkbox checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)}
                    sx={{ color: '#7C3AED', '&.Mui-checked': { color: '#7C3AED' } }} />}
                  label={
                    <Stack direction="row" spacing={1} alignItems="center">
                      <EmailRoundedIcon sx={{ color: '#7C3AED', fontSize: 20 }} />
                      <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Send via Email</Typography>
                    </Stack>
                  }
                />
                {sendEmail && (
                  <Box sx={{ mt: 1, p: 1.5, bgcolor: '#FAF5FF', borderRadius: 2, border: '1px solid #E9D5FF' }}>
                    {emailRecipients.length === 0 ? (
                      <Typography variant="caption" sx={{ color: '#7C3AED' }}>
                        {emailOnly ? 'No active recipients have an email address. Add recipients with an email in WhatsApp & Email Settings.' : 'No active recipients have an email address. Add one in the WhatsApp section above.'}
                      </Typography>
                    ) : (
                      <Stack spacing={0.5}>
                        {emailRecipients.map((r) => (
                          <Stack key={r._id} direction="row" alignItems="center" spacing={1}
                            sx={{ py: 0.5, px: 1, borderRadius: 1.5, bgcolor: '#F5F3FF', border: '1px solid #E9D5FF' }}>
                            <EmailRoundedIcon sx={{ fontSize: 14, color: '#7C3AED' }} />
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1E293B', lineHeight: 1.2 }}>{r.name}</Typography>
                              <Typography sx={{ fontSize: 11, color: '#7C3AED' }}>{r.email}</Typography>
                            </Box>
                          </Stack>
                        ))}
                      </Stack>
                    )}
                  </Box>
                )}
              </Box>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
            <Button onClick={() => setOpen(false)} color="secondary" sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button
              variant="contained"
              onClick={handleSend}
              disabled={sending || !rows?.length || (!sendWa && !sendEmail) || (sendWa && activeRecipients.length === 0) || (sendEmail && emailRecipients.length === 0)}
              startIcon={sending ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <SendRoundedIcon sx={{ fontSize: 17 }} />}
              sx={{ borderRadius: 2, px: 3, bgcolor: '#25D366', '&:hover': { bgcolor: '#1EBE5B' }, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
            >
              {sending ? 'Sending…' : 'Send'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      <Snackbar open={snackbar.open} autoHideDuration={3500} onClose={() => setSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((s) => ({ ...s, open: false }))} sx={{ borderRadius: 2 }}>
          {snackbar.msg}
        </Alert>
      </Snackbar>
    </>
  );
}
