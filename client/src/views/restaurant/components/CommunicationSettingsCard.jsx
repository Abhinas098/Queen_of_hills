import { useEffect, useState } from 'react';

import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import VpnKeyRoundedIcon from '@mui/icons-material/VpnKeyRounded';
import DnsRoundedIcon from '@mui/icons-material/DnsRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { useSnackbar } from 'notistack';

import { fetchWhatsappAutoConfig, updateWhatsappAutoConfig } from '../../../api/restaurant';

const WA_TONE    = '#25D366';
const EMAIL_TONE = '#2563EB';

const fieldSx = (tone) => ({
  '& .MuiOutlinedInput-root': {
    bgcolor: '#F8FAFC',
    borderRadius: '14px',
    '& fieldset': { borderColor: '#E2E8F0' },
    '&:hover fieldset': { borderColor: '#CBD5E1' },
    '&.Mui-focused fieldset': { borderColor: tone }
  }
});

const iconBubbleSx = (tone) => ({
  width: 40,
  height: 40,
  borderRadius: '12px',
  bgcolor: alpha(tone, 0.12),
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0
});

// "Connected" status chip — green when the channel's credential is non-empty, neutral otherwise.
function ConnectedChip({ connected, tone, connectedLabel, idleLabel }) {
  return (
    <Stack
      direction="row"
      spacing={1.25}
      alignItems="center"
      sx={{
        p: 1.25,
        px: 1.5,
        borderRadius: '14px',
        bgcolor: connected ? alpha(tone, 0.1) : '#F1F5F9',
        flexShrink: 0
      }}
    >
      {connected ? (
        <CheckCircleRoundedIcon sx={{ fontSize: 22, color: tone }} />
      ) : (
        <InfoRoundedIcon sx={{ fontSize: 22, color: '#94A3B8' }} />
      )}
      <Box>
        <Typography sx={{ fontSize: 13, fontWeight: 700, color: connected ? tone : '#64748B' }}>
          {connected ? connectedLabel : idleLabel}
        </Typography>
        {connected && (
          <Typography variant="caption" color="text.secondary">
            Ready to use
          </Typography>
        )}
      </Box>
    </Stack>
  );
}

// Per-tenant WhatsApp API key + SMTP credentials (2026-11-16) — each company sends bills/reports
// from its own WhatsApp number and its own mail account, never a ServeOps-shared one. No fallback:
// if either is left blank here, that channel's sends are silently skipped server-side.
export default function CommunicationSettingsCard() {
  const { enqueueSnackbar } = useSnackbar();

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('whatsapp');
  const [waSaving, setWaSaving] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);

  const [apiKey, setApiKey] = useState('');

  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await fetchWhatsappAutoConfig();
      setApiKey(data.apiKey ?? '');
      setSmtpHost(data.smtpHost ?? '');
      setSmtpPort(data.smtpPort ?? 465);
      setSmtpUser(data.smtpUser ?? '');
      setSmtpPass(data.smtpPass ?? '');
    } catch (err) {
      enqueueSnackbar(err?.message || 'Failed to load communication settings', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveWhatsapp = async () => {
    setWaSaving(true);
    try {
      await updateWhatsappAutoConfig({ apiKey: apiKey.trim() });
      enqueueSnackbar('WhatsApp API key saved', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err?.message || 'Failed to save WhatsApp API key', { variant: 'error' });
    } finally {
      setWaSaving(false);
    }
  };

  const handleSaveEmail = async () => {
    setEmailSaving(true);
    try {
      await updateWhatsappAutoConfig({
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 465,
        smtpUser: smtpUser.trim(),
        smtpPass: smtpPass.trim(),
      });
      enqueueSnackbar('Email (SMTP) settings saved', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err?.message || 'Failed to save email settings', { variant: 'error' });
    } finally {
      setEmailSaving(false);
    }
  };

  const waConnected    = Boolean(apiKey.trim());
  const emailConnected = Boolean(smtpHost.trim() && smtpUser.trim() && smtpPass.trim());

  return (
    <Box
      sx={{
        borderRadius: '20px',
        bgcolor: '#fff',
        boxShadow: '0 8px 24px -10px rgba(15, 23, 42, 0.15)',
        border: '1px solid #EEF2F6',
        overflow: 'hidden'
      }}
    >
      <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack direction="row" spacing={1.5} sx={{ minWidth: 0 }}>
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '14px',
              bgcolor: alpha(WA_TONE, 0.1),
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0
            }}
          >
            <WhatsAppIcon sx={{ fontSize: 22, color: WA_TONE }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '1.15rem', fontWeight: 800, color: '#1E1B4B' }}>WhatsApp &amp; Email Settings</Typography>
            <Typography variant="body2" color="text.secondary">
              Connect your own WhatsApp number and email account for bills &amp; reports.
            </Typography>
          </Box>
        </Stack>
      </Box>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons={false}
        sx={{
          px: { xs: 1, sm: 2 },
          minHeight: 0,
          borderBottom: '1px solid #EEF2F6',
          '& .MuiTab-root': {
            minHeight: 0,
            py: 1.5,
            px: 2,
            textTransform: 'none',
            fontWeight: 700,
            fontSize: 13.5,
            borderRadius: '12px 12px 0 0',
            color: '#64748B'
          },
          '& .Mui-selected': { color: tab === 'whatsapp' ? `${WA_TONE} !important` : `${EMAIL_TONE} !important` },
          '& .MuiTabs-indicator': { bgcolor: tab === 'whatsapp' ? WA_TONE : EMAIL_TONE, height: 3, borderRadius: 3 }
        }}
      >
        <Tab
          value="whatsapp"
          label="WhatsApp API Key"
          icon={<WhatsAppIcon sx={{ fontSize: 18 }} />}
          iconPosition="start"
        />
        <Tab
          value="email"
          label="Email (SMTP) Settings"
          icon={<EmailRoundedIcon sx={{ fontSize: 18 }} />}
          iconPosition="start"
        />
      </Tabs>

      {loading ? (
        <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
          <Typography variant="body2" color="text.secondary">Loading…</Typography>
        </Box>
      ) : tab === 'whatsapp' ? (
        /* ── WhatsApp ── */
        <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={iconBubbleSx(WA_TONE)}>
                <VpnKeyRoundedIcon sx={{ fontSize: 18, color: WA_TONE }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, color: '#1E1B4B' }}>Your WhatsApp API Key</Typography>
                <Typography variant="caption" color="text.secondary">
                  Enter your own Swiftly API key to send bills &amp; reports from your number.
                </Typography>
              </Box>
            </Stack>
            <ConnectedChip connected={waConnected} tone={WA_TONE} connectedLabel="Connected Successfully!" idleLabel="Not connected yet" />
          </Stack>

          <TextField
            fullWidth
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Enter Swiftly API key"
            sx={fieldSx(WA_TONE)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <VpnKeyRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                  </InputAdornment>
                )
              }
            }}
          />

          <Stack
            direction="row"
            spacing={1}
            alignItems="flex-start"
            sx={{ mt: 1.75, mb: 1.75, p: 1.5, borderRadius: '12px', bgcolor: alpha(WA_TONE, 0.06) }}
          >
            <InfoRoundedIcon sx={{ fontSize: 18, color: WA_TONE, mt: 0.1 }} />
            <Typography variant="caption" sx={{ color: '#0F5132' }}>
              Leave blank to skip WhatsApp sending entirely — there is no shared fallback number.
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="contained"
              onClick={handleSaveWhatsapp}
              disabled={waSaving}
              endIcon={waSaving ? <AutorenewRoundedIcon sx={{ fontSize: 17 }} /> : <ArrowForwardRoundedIcon sx={{ fontSize: 17 }} />}
              startIcon={!waSaving && <SaveRoundedIcon sx={{ fontSize: 17 }} />}
              sx={{
                borderRadius: '999px',
                px: 2.5,
                fontWeight: 700,
                bgcolor: WA_TONE,
                '&:hover': { bgcolor: '#1EBE5B', transform: 'translateY(-1px)' },
                transition: 'all 0.18s ease-in-out'
              }}
            >
              {waSaving ? 'Saving…' : 'Save WhatsApp Key'}
            </Button>
          </Stack>
        </Box>
      ) : (
        /* ── Email / SMTP ── */
        <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={iconBubbleSx(EMAIL_TONE)}>
                <EmailRoundedIcon sx={{ fontSize: 18, color: EMAIL_TONE }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, color: '#1E1B4B' }}>Your Email Account</Typography>
                <Typography variant="caption" color="text.secondary">
                  This mail account sends bills, reports &amp; notifications.
                </Typography>
              </Box>
            </Stack>
            <ConnectedChip connected={emailConnected} tone={EMAIL_TONE} connectedLabel="Connected Successfully!" idleLabel="Not connected yet" />
          </Stack>

          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField
                fullWidth
                label="SMTP Host"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="mail.example.com"
                sx={fieldSx(EMAIL_TONE)}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <DnsRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                      </InputAdornment>
                    )
                  }
                }}
              />
              <TextField
                label="Port"
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value.replace(/\D/g, ''))}
                placeholder="465"
                sx={{ ...fieldSx(EMAIL_TONE), width: { xs: '100%', sm: 140 }, flexShrink: 0 }}
              />
            </Stack>

            <TextField
              fullWidth
              label="Email Address"
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              placeholder="reports@yourhotel.com"
              sx={fieldSx(EMAIL_TONE)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  )
                }
              }}
            />

            <TextField
              fullWidth
              type="password"
              label="Email Password"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              placeholder="Mail account password"
              sx={fieldSx(EMAIL_TONE)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  )
                }
              }}
            />
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            alignItems="flex-start"
            sx={{ mt: 1.75, mb: 1.75, p: 1.5, borderRadius: '12px', bgcolor: alpha(EMAIL_TONE, 0.06) }}
          >
            <InfoRoundedIcon sx={{ fontSize: 18, color: EMAIL_TONE, mt: 0.1 }} />
            <Typography variant="caption" sx={{ color: '#1E3A8A' }}>
              Leave any field blank to skip email sending entirely — there is no shared fallback mailbox.
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="contained"
              onClick={handleSaveEmail}
              disabled={emailSaving}
              endIcon={emailSaving ? <AutorenewRoundedIcon sx={{ fontSize: 17 }} /> : <ArrowForwardRoundedIcon sx={{ fontSize: 17 }} />}
              startIcon={!emailSaving && <SaveRoundedIcon sx={{ fontSize: 17 }} />}
              sx={{
                borderRadius: '999px',
                px: 2.5,
                fontWeight: 700,
                background: `linear-gradient(90deg, ${EMAIL_TONE} 0%, #1D4ED8 100%)`,
                boxShadow: '0 6px 16px -4px rgba(37,99,235,0.45)',
                '&:hover': { transform: 'translateY(-1px)' },
                transition: 'all 0.18s ease-in-out'
              }}
            >
              {emailSaving ? 'Saving…' : 'Save Email Settings'}
            </Button>
          </Stack>
        </Box>
      )}
    </Box>
  );
}
