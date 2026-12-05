import CurrencyBitcoinRoundedIcon from '@mui/icons-material/CurrencyBitcoinRounded';
import BillingRegister from './BillingRegister';

// BTC Report (2026-11-19, agent.md) — Billing Register pinned to paymentMethod:'btc'. See
// BillingRegister.jsx's fixedPaymentMethod prop and brain.md §12.2b.
export default function BtcReport() {
  return (
    <BillingRegister
      fixedPaymentMethod="btc"
      pageTitle="BTC Report"
      pageTag="BILL TO COMPANY"
      pageIcon={<CurrencyBitcoinRoundedIcon sx={{ fontSize: 26, color: '#FFFFFF' }} />}
    />
  );
}
