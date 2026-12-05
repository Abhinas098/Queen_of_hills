import { useState } from 'react';

import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import FactCheckRoundedIcon from '@mui/icons-material/FactCheckRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import WineBarRoundedIcon from '@mui/icons-material/WineBarRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';

import useAuth from '../../hooks/useAuth';
import { hasPermission } from '../../utils/accessControl';
import BarCountTab from './barInventory/BarCountTab';
import BarEntriesTab from './barInventory/BarEntriesTab';
import BarItemsTab from './barInventory/BarItemsTab';
import BarReceiptTab from './barInventory/BarReceiptTab';
import BarReportTab from './barInventory/BarReportTab';
import BarStockTab from './barInventory/BarStockTab';
import { BAR_GRADIENT } from './barInventory/barParts';
import TransferRequestsPanel from './inventoryTransfer/TransferRequestsPanel';

// Bar's requests to Main Inventory (only when Inventory Transfer is on).
const BarRequestsTab = () => <TransferRequestsPanel target="bar" />;

const TABS = [
  { label: 'Stock', icon: Inventory2RoundedIcon, Component: BarStockTab },
  { label: 'Stock Requests', icon: MoveToInboxRoundedIcon, Component: BarRequestsTab, transferOnly: true },
  { label: 'Bar Items', icon: LiquorRoundedIcon, Component: BarItemsTab },
  { label: 'Receipt Notes', icon: ReceiptLongRoundedIcon, Component: BarReceiptTab },
  { label: 'Wastage & Other', icon: WineBarRoundedIcon, Component: BarEntriesTab },
  { label: 'Physical Count', icon: FactCheckRoundedIcon, Component: BarCountTab },
  { label: 'Report', icon: AssessmentRoundedIcon, Component: BarReportTab }
];

// Bar Inventory — a bar's own stock workspace, switched on per company by the Super Admin
// (Tenant.barInventoryEnabled, merged into modules[] as 'bar-inventory').
export default function BarInventory() {
  const { user, modules } = useAuth();
  const [tab, setTab] = useState(0);
  const transferEnabled = Array.isArray(modules) && modules.includes('inventory-transfer');
  const tabs = TABS.filter((entry) => !entry.transferOnly || transferEnabled);
  const ActiveTab = (tabs[tab] || tabs[0]).Component;

  let blocked = '';
  if (Array.isArray(modules) && !modules.includes('bar-inventory')) {
    blocked = 'Bar Inventory is not turned on for this company.';
  } else if (!hasPermission(user, 'bar-inventory')) {
    blocked = 'Your role does not have access to Bar Inventory. Ask an admin to allow it in Access Control.';
  }

  if (blocked) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Alert severity="warning">{blocked}</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, sm: 3 } }}>
      <Box sx={{ background: BAR_GRADIENT, borderRadius: 4, px: { xs: 2, sm: 3 }, py: 2.5 }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Box
            sx={{
              width: 48,
              height: 48,
              flexShrink: 0,
              borderRadius: 2.5,
              bgcolor: 'rgba(255,255,255,0.15)',
              display: 'grid',
              placeItems: 'center'
            }}
          >
            <LocalBarRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
          </Box>
          <Box>
            <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Bar Inventory</Typography>
            <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Bottle and peg stock for the bar</Typography>
          </Box>
        </Stack>
      </Box>
      <Box sx={{ mt: 1.5, mb: 2, p: 0.75, borderRadius: 3, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
        <Tabs
          value={tab}
          onChange={(_, value) => setTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          TabIndicatorProps={{ sx: { display: 'none' } }}
          sx={{ minHeight: 42 }}
        >
          {tabs.map(({ label, icon: Icon }) => (
            <Tab
              key={label}
              label={label}
              icon={<Icon fontSize="small" />}
              iconPosition="start"
              sx={{
                minHeight: 42,
                mr: 0.5,
                px: 2,
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 700,
                '&.Mui-selected': { color: '#fff', background: BAR_GRADIENT }
              }}
            />
          ))}
        </Tabs>
      </Box>
      <ActiveTab />
    </Box>
  );
}
