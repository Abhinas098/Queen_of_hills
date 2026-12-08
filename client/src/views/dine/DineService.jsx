import { useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';

import { cardSx, Heading, sheetPaper } from './DineParts';
import { PAY_LABEL } from './dineUtils';

const QUICK = ['Water, please', 'Extra plates and cutlery', 'Please clean our table', 'Make it less spicy'];
const ITEM_NAME = { waiter: 'Waiter call', bill: 'Bill request' };
const STATE_NAME = { new: 'Sent', done: 'Attended', expired: 'Closed' };

function Action({ icon: Icon, title, text, done, doneText, doneNote = 'Our team has been told.', again, disabled, onClick }) {
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled || (done && !again)}
      sx={{ ...cardSx, flex: 1, flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left', gap: 1, p: 2, border: '1.5px solid', borderColor: done ? 'success.main' : 'transparent', opacity: disabled && !done ? 0.55 : 1 }}
    >
      <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: done ? 'success.main' : 'secondary.main', color: '#fff' }}>
        {done ? <CheckCircleRoundedIcon /> : <Icon />}
      </Box>
      <Typography sx={{ fontWeight: 700, lineHeight: 1.25 }}>{done ? doneText : title}</Typography>
      <Typography sx={{ fontSize: 12.5, color: 'text.secondary', lineHeight: 1.4 }}>{done ? doneNote : text}</Typography>
    </ButtonBase>
  );
}

Action.propTypes = { icon: PropTypes.elementType, title: PropTypes.string, text: PropTypes.string, done: PropTypes.bool, doneText: PropTypes.string, doneNote: PropTypes.string, again: PropTypes.bool, disabled: PropTypes.bool, onClick: PropTypes.func };

// "How can we help?": call a waiter, ask for the bill, or send the team a short note.
export default function DineService({ api, service, canBill, showBill, onClose, onSent, onAskBill }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (type, text) => {
    setBusy(true);
    setError('');
    try {
      await api.service({ type, message: text || '', customerName: localStorage.getItem('dineName') || '' });
      if (type === 'message') setMessage('');
      onSent(type);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: sheetPaper }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ px: 2.5, pt: 2.25 }}>
        <Box>
          <Heading>How can we help?</Heading>
          <Typography color="text.secondary" sx={{ fontSize: 14 }}>
            Tap once and our team is told.
          </Typography>
        </Box>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </Stack>
      <Stack spacing={2} sx={{ p: 2, overflowY: 'auto', '& > *': { flexShrink: 0 } }}>
        {error && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" spacing={1.5} alignItems="stretch">
          <Action icon={RoomServiceRoundedIcon} title="Call a waiter" text="Someone will come to your table." done={service?.waiter} doneText="Waiter called" disabled={busy} onClick={() => send('waiter')} />
          {showBill && (
            <Action
              icon={ReceiptLongRoundedIcon}
              title="Ask for the bill"
              text={canBill ? 'We will bring it to your table.' : 'Available once your order is accepted.'}
              done={service?.bill}
              doneText="Bill requested"
              doneNote={service?.billPayBy ? `Paying by ${PAY_LABEL[service.billPayBy]}. Tap to change.` : 'Tap to tell us how you will pay.'}
              again
              disabled={busy || !canBill}
              onClick={onAskBill}
            />
          )}
        </Stack>
        <Box sx={{ ...cardSx, p: 2 }}>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Send us a note</Typography>
          <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ mb: 1.5 }}>
            {QUICK.map((text) => (
              <Chip key={text} label={text} variant="outlined" disabled={busy} onClick={() => send('message', text)} />
            ))}
          </Stack>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Or write your own
            </Typography>
            <TextField fullWidth multiline minRows={2} value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} placeholder="For example: a high chair for our little one" slotProps={{ htmlInput: { 'aria-label': 'Your note' } }} />
          </Stack>
          <Button fullWidth variant="contained" startIcon={<SendRoundedIcon />} disabled={busy || message.trim().length < 2} onClick={() => send('message', message.trim())} sx={{ mt: 1.25 }}>
            Send note
          </Button>
        </Box>
        {service?.mine?.length > 0 && (
          <Box sx={{ ...cardSx, p: 2 }}>
            <Typography sx={{ fontWeight: 700, mb: 0.75 }}>Your recent requests</Typography>
            {service.mine.map((item) => (
              <Stack key={item.id} direction="row" justifyContent="space-between" spacing={1.5} sx={{ py: 0.5 }}>
                <Typography sx={{ fontSize: 14 }}>{ITEM_NAME[item.type] || item.message}</Typography>
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: item.status === 'done' ? 'success.main' : 'text.secondary', whiteSpace: 'nowrap' }}>{item.by ? `${item.by} · ${STATE_NAME[item.status]}` : STATE_NAME[item.status]}</Typography>
              </Stack>
            ))}
          </Box>
        )}
      </Stack>
    </Drawer>
  );
}

DineService.propTypes = { api: PropTypes.object.isRequired, service: PropTypes.object, canBill: PropTypes.bool, showBill: PropTypes.bool, onClose: PropTypes.func.isRequired, onSent: PropTypes.func.isRequired, onAskBill: PropTypes.func.isRequired };
