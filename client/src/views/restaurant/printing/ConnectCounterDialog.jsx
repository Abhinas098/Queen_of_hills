import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { createPrintCounter, newCounterPairCode, printServerOrigin } from '../../../api/printing';
import copyText from '../../../utils/copyText';
import { refreshPrintOverview } from './printAgentStore';

const WATCH_MS = 3000;
const GRADIENT = 'linear-gradient(135deg, #0F766E 0%, #115E59 100%)';

const isLoopback = (host) => host === 'localhost' || host === '127.0.0.1';
const isPrivate = (host) => isLoopback(host) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

// What the agent will refuse, said before someone stands at the counter with a link that fails.
function linkWarning(origin) {
  const url = new URL(origin);
  if (isLoopback(url.hostname))
    return 'This link says "localhost", so it works only if the Print Agent is on this same computer. Open the app by its network address to connect another one.';
  if (url.protocol !== 'https:' && !isPrivate(url.hostname))
    return 'The Print Agent needs an https:// address over the internet. Open the app by its https address.';
  return '';
}

// counter = null: add a new counter. Otherwise: a fresh code for that counter.
export default function ConnectCounterDialog({ counter, counters, onClose }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [name, setName] = useState(counter?.name || `Counter ${counters.length + 1}`);
  const [pairing, setPairing] = useState(null); // { id, code, pairedAt (before) }
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const origin = printServerOrigin();
  const link = pairing ? `${origin}/?code=${pairing.code}` : '';
  const current = pairing ? counters.find((entry) => entry.id === pairing.id) : null;
  const connected = Boolean(current?.pairedAt && current.pairedAt !== pairing.pairedAt);

  const makeLink = async () => {
    setBusy(true);
    setError('');
    try {
      const made = counter ? await newCounterPairCode(counter.id) : await createPrintCounter(name.trim());
      setPairing({ id: made.counter.id, code: made.code, pairedAt: made.counter.pairedAt || null });
      await refreshPrintOverview();
    } catch (err) {
      setError(err?.message || 'Could not make a connection link');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!link) return undefined;
    let cancelled = false;
    QRCode.toDataURL(link, { margin: 1, width: 440 })
      .then((uri) => !cancelled && setQr(uri))
      .catch(() => !cancelled && setQr(''));
    return () => {
      cancelled = true;
    };
  }, [link]);

  // "Connected" appears by itself once the person finishes on the counter.
  useEffect(() => {
    if (!pairing || connected) return undefined;
    const timer = setInterval(() => refreshPrintOverview().catch(() => {}), WATCH_MS);
    return () => clearInterval(timer);
  }, [pairing, connected]);

  const copy = () =>
    copyText(link)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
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
                <LinkRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Connect Print Agent</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>The computer that has the printers</Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              aria-label="Close"
              onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2} sx={{ pt: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {!pairing && (
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Counter name *
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={name}
                disabled={Boolean(counter)}
                onChange={(e) => setName(e.target.value)}
                inputProps={{ maxLength: 60 }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
              <Typography variant="caption" color="text.secondary">
                {counter
                  ? 'Connecting with the new link replaces the device on this counter and clears its printers and choices. Add the printers again in the Print Agent.'
                  : 'For example "Billing counter".'}
              </Typography>
            </Stack>
          )}
          {pairing && connected && (
            <Stack alignItems="center" spacing={1} sx={{ py: 2, textAlign: 'center' }}>
              <CheckCircleRoundedIcon color="success" sx={{ fontSize: 48 }} />
              <Typography sx={{ fontWeight: 700 }}>{current.name} is connected</Typography>
              <Typography variant="body2" color="text.secondary">
                Add the printers in the Print Agent app, then choose here what each one prints.
              </Typography>
            </Stack>
          )}
          {pairing && !connected && (
            <>
              {linkWarning(origin) && <Alert severity="warning">{linkWarning(origin)}</Alert>}
              <Typography variant="body2">Open the Print Agent on the counter and paste this link, or scan the code.</Typography>
              {qr && (
                <Box
                  component="img"
                  src={qr}
                  alt="Connection QR code"
                  sx={{ width: 220, maxWidth: '100%', alignSelf: 'center', borderRadius: 2 }}
                />
              )}
              <TextField
                fullWidth
                size="small"
                value={link}
                InputProps={{ readOnly: true }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
              <Button variant="outlined" startIcon={<ContentCopyRoundedIcon />} onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </Button>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
                <CircularProgress size={16} />
                <Typography variant="caption" color="text.secondary">
                  Waiting for the counter. The link works once, for 10 minutes.
                </Typography>
              </Stack>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap' }}
      >
        <Button color="secondary" sx={{ borderRadius: 2 }} onClick={onClose}>
          {connected ? 'Done' : 'Close'}
        </Button>
        {!pairing && (
          <Button
            variant="contained"
            disabled={busy || !name.trim()}
            onClick={makeLink}
            sx={{ borderRadius: 2, px: 3, background: GRADIENT }}
          >
            {busy ? 'Making link…' : 'Show connection link'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

ConnectCounterDialog.propTypes = {
  counter: PropTypes.object,
  counters: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired
};
