// Asked when a guest wants the bill: how they mean to pay, so staff bring the right thing.
import { useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';

import { cardSx, Heading, sheetPaper } from './DineParts';

const CHOICES = [
  { id: 'cash', icon: LocalAtmRoundedIcon, title: 'Cash', text: 'We will bring change with your bill.' },
  { id: 'card', icon: CreditCardRoundedIcon, title: 'Card', text: 'We will bring the card machine to your table.' },
  { id: 'upi', icon: QrCode2RoundedIcon, title: 'UPI', text: 'Pay by any UPI app, from your phone or our QR.' }
];

export default function DinePayChoice({ current, onClose, onChoose }) {
  const [picked, setPicked] = useState(current || '');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    await onChoose(picked);
    setBusy(false);
  };

  return (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: sheetPaper }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ px: 2.5, pt: 2.25 }}>
        <Box>
          <Heading>How would you like to pay?</Heading>
          <Typography color="text.secondary" sx={{ fontSize: 14 }}>
            Our team is told, so they come prepared.
          </Typography>
        </Box>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </Stack>
      <Stack spacing={1.25} sx={{ p: 2, overflowY: 'auto', '& > *': { flexShrink: 0 } }}>
        {CHOICES.map(({ id, icon: Icon, title, text }) => (
          <ButtonBase
            key={id}
            onClick={() => setPicked(id)}
            aria-pressed={picked === id}
            sx={{ ...cardSx, gap: 1.5, p: 1.75, justifyContent: 'flex-start', textAlign: 'left', border: '2px solid', borderColor: picked === id ? 'primary.main' : 'transparent' }}
          >
            <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: 'secondary.main', color: '#fff' }}>
              <Icon />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
              <Typography color="text.secondary" sx={{ fontSize: 13 }}>
                {text}
              </Typography>
            </Box>
            {picked === id && <CheckCircleRoundedIcon color="primary" />}
          </ButtonBase>
        ))}
        <Button size="large" variant="contained" disabled={!picked || busy} onClick={send}>
          Ask for the bill
        </Button>
        <Button color="secondary" disabled={busy} onClick={async () => onChoose('')}>
          Decide later
        </Button>
      </Stack>
    </Drawer>
  );
}

DinePayChoice.propTypes = { current: PropTypes.string, onClose: PropTypes.func.isRequired, onChoose: PropTypes.func.isRequired };
