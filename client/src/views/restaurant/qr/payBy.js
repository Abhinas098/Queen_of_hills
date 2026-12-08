// How a guest said they will pay when asking for the bill, in staff words.
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';

export const PAY_BY = {
  cash: { label: 'Cash', hint: 'Carry change.', icon: LocalAtmRoundedIcon },
  card: { label: 'Card', hint: 'Take the card machine.', icon: CreditCardRoundedIcon },
  upi: { label: 'UPI', hint: 'Show the UPI QR.', icon: QrCode2RoundedIcon }
};
