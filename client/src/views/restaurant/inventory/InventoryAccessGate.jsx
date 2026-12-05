import PropTypes from 'prop-types';

import LockRoundedIcon from '@mui/icons-material/LockRounded';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import useAuth from '../../../hooks/useAuth';
import { hasPermission } from '../../../utils/accessControl';

// Dedicated per-tenant switch, independent of the base 'restaurant' plan module — a company can
// be on the restaurant plan without this being turned on. Super Admin flips it per-company in
// Create/Edit Company ("Restaurant Inventory" toggle); the server merges it into the effective
// modules[] (tenantResolver.js) so this is a normal moduleKey check like every other module.
const INVENTORY_MODULE_KEY = 'restaurant-inventory';
const INVENTORY_PERMISSION_KEY = 'inventory';

function GateScreen({ icon, tone, eyebrow, title, description, stepChip }) {
  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Box
        sx={{
          borderRadius: 4,
          overflow: 'hidden',
          border: '1px solid rgba(148,163,184,0.18)',
          background: `linear-gradient(135deg, ${tone[0]} 0%, ${tone[1]} 100%)`,
          px: { xs: 3, sm: 5 },
          py: { xs: 5, sm: 7 },
          textAlign: 'center'
        }}
      >
        <Stack spacing={2.5} alignItems="center">
          {stepChip}
          <Box
            sx={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              bgcolor: 'rgba(255,255,255,0.15)',
              display: 'grid',
              placeItems: 'center'
            }}
          >
            {icon}
          </Box>
          <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: 1.2, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase' }}>
            {eyebrow}
          </Typography>
          <Typography sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, color: '#fff', maxWidth: 480 }}>{title}</Typography>
          <Typography sx={{ fontSize: 13.5, color: 'rgba(255,255,255,0.78)', maxWidth: 440 }}>{description}</Typography>
        </Stack>
      </Box>
    </Box>
  );
}

GateScreen.propTypes = {
  icon: PropTypes.node.isRequired,
  tone: PropTypes.arrayOf(PropTypes.string).isRequired,
  eyebrow: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
  stepChip: PropTypes.node
};

// Two-step gate in front of the Inventory module:
//   1. Tenant plan check   — does this tenant's subscription include the "restaurant" module?
//   2. Access control check — does this signed-in user's role have the "inventory" permission?
// Both checks reuse the same primitives the sidebar/menu filtering already uses
// (useAuth().modules + utils/accessControl hasPermission) so this can never drift
// out of sync with what a user can actually reach elsewhere in the app.
export default function InventoryAccessGate({ children }) {
  const { user, modules } = useAuth();

  const moduleActive = !Array.isArray(modules) || modules.includes(INVENTORY_MODULE_KEY);
  if (!moduleActive) {
    return (
      <GateScreen
        tone={['#64748B', '#334155']}
        icon={<WorkspacePremiumRoundedIcon sx={{ fontSize: 34, color: '#fff' }} />}
        eyebrow="Step 1 of 2 — Plan check"
        title="Inventory isn't part of your current plan"
        description="This tenant's subscription doesn't include the Restaurant Inventory module. Ask your administrator to enable it to continue."
        stepChip={<Chip size="small" label="Tenant module: inactive" sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 700 }} />}
      />
    );
  }

  const accessGranted = hasPermission(user, INVENTORY_PERMISSION_KEY);
  if (!accessGranted) {
    return (
      <GateScreen
        tone={['#DC2626', '#991B1B']}
        icon={<LockRoundedIcon sx={{ fontSize: 34, color: '#fff' }} />}
        eyebrow="Step 2 of 2 — Access control"
        title="You don't have access to Inventory yet"
        description="Inventory is enabled for this company, but your role isn't allowed to open it. Ask an admin to grant access from Access Control."
        stepChip={<Chip size="small" label="Your access: restricted" sx={{ bgcolor: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 700 }} />}
      />
    );
  }

  return children;
}

InventoryAccessGate.propTypes = {
  children: PropTypes.node
};
