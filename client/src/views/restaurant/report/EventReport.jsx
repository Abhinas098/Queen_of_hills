import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import BillingRegister from './BillingRegister';

// Event Report (2026-11-19, agent.md) — Billing Register pinned to isEvent:true. See
// BillingRegister.jsx's fixedIsEvent prop and brain.md §12.2b.
export default function EventReport() {
  return (
    <BillingRegister
      fixedIsEvent
      pageTitle="Event Report"
      pageTag="EVENT BILLS"
      pageIcon={<CelebrationRoundedIcon sx={{ fontSize: 26, color: '#FFFFFF' }} />}
    />
  );
}
