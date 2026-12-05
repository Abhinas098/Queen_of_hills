import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import BillingRegister from './BillingRegister';

// On Account Report (2026-11-20, agent.md) — Billing Register pinned to paymentMethod:'onaccount'.
// Same pattern as BtcReport.jsx/EventReport.jsx (BillingRegister's fixedPaymentMethod prop, brain.md
// §17.1). No tenants can create an "onaccount" bill unless Tenant.onAccountEnabled is on, so this
// report is naturally empty for every tenant that doesn't have the feature — consistent with how
// EventReport (gated by eventEnabled) already behaves, nothing new introduced here.
export default function OnAccountReport() {
  return (
    <BillingRegister
      fixedPaymentMethod="onaccount"
      pageTitle="On Account Report"
      pageTag="GUEST / COMPANY WALLET"
      pageIcon={<AccountBalanceWalletRoundedIcon sx={{ fontSize: 26, color: '#FFFFFF' }} />}
    />
  );
}
