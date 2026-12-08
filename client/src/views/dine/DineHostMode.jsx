import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import QRCode from 'qrcode';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';

import { Heading, sheetPaper } from './DineParts';
import { PINE } from './dineTheme';

function Sheet({ title, onClose, children }) {
  return (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: sheetPaper }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2.5, pt: 2 }}>
        <Heading>{title}</Heading>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </Stack>
      <Stack spacing={2} sx={{ p: 2.5, overflowY: 'auto' }}>
        {children}
      </Stack>
    </Drawer>
  );
}

Sheet.propTypes = { title: PropTypes.string, onClose: PropTypes.func, children: PropTypes.node };

function PinField({ label, value, onChange, error }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField
        fullWidth
        autoFocus
        type="password"
        value={value}
        error={Boolean(error)}
        helperText={error}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off', 'aria-label': label, style: { textAlign: 'center', fontSize: 28, letterSpacing: 14 } } }}
      />
    </Stack>
  );
}

PinField.propTypes = { label: PropTypes.string, value: PropTypes.string, onChange: PropTypes.func, error: PropTypes.string };

function Invite({ link }) {
  const [image, setImage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(link, { width: 260, margin: 1, color: { dark: PINE, light: '#ffffff' } })
      .then(setImage)
      .catch(() => setImage(''));
  }, [link]);

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Our table menu', url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch (error) {
      // Closing the phone's share sheet is not a fault. Otherwise show the link to copy by hand.
      if (error?.name !== 'AbortError') window.prompt('Copy this link', link);
    }
  };

  return (
    <Stack spacing={1.5} alignItems="center">
      <Typography color="text.secondary" textAlign="center">
        Guests scan this from your phone. Their menu opens without prices.
      </Typography>
      {image && <Box component="img" src={image} alt="Guest menu code" sx={{ width: 220, height: 220, borderRadius: 3, bgcolor: '#fff', p: 1 }} />}
      <Button fullWidth variant="outlined" color="secondary" onClick={share}>
        {copied ? 'Link copied' : 'Share the guest link'}
      </Button>
    </Stack>
  );
}

Invite.propTypes = { link: PropTypes.string.isRequired };

export default function DineHostMode({ host, view, onClose }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action(pin);
      onClose();
    } catch (failure) {
      setError(failure.message);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  if (view === 'start') {
    return (
      <Sheet title="Host mode" onClose={onClose}>
        <Stack alignItems="center" spacing={1.5} textAlign="center">
          <Box sx={{ width: 72, height: 72, borderRadius: '50%', bgcolor: 'secondary.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <VisibilityOffRoundedIcon fontSize="large" />
          </Box>
          <Typography color="text.secondary">
            Treating someone? Prices are hidden on every phone at this table: menu, cart and bill. Set a 4-digit PIN to show them again.
          </Typography>
        </Stack>
        <PinField label="Choose a PIN" value={pin} onChange={setPin} error={error} />
        <Button size="large" variant="contained" color="secondary" disabled={pin.length !== 4 || busy} onClick={() => send(host.start)}>
          Switch on Host mode
        </Button>
      </Sheet>
    );
  }

  if (view === 'invite') {
    return (
      <Sheet title="Invite your guests" onClose={onClose}>
        <Invite link={host.inviteLink} />
      </Sheet>
    );
  }

  const mine = host.role === 'host';
  return (
    <Sheet title="Show prices again" onClose={onClose}>
      <Stack alignItems="center">
        <LockRoundedIcon color="secondary" sx={{ fontSize: 44 }} />
      </Stack>
      <PinField
        label="Enter the host's PIN"
        value={pin}
        error={error}
        onChange={(value) => {
          setPin(value);
          setError('');
        }}
      />
      <Button size="large" variant="contained" color="secondary" disabled={pin.length !== 4 || busy} onClick={() => send(host.unlock)}>
        {mine ? 'End Host mode for the table' : 'Show prices on my phone'}
      </Button>
      <Typography variant="caption" color="text.secondary" textAlign="center">
        Host mode also ends by itself once the table's bill is settled. The counter can always give you the bill.
      </Typography>
    </Sheet>
  );
}

DineHostMode.propTypes = { host: PropTypes.object.isRequired, view: PropTypes.string.isRequired, onClose: PropTypes.func.isRequired };
