import PropTypes from 'prop-types';
import { useCallback, useState } from 'react';

import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';

import { fetchSectionStock } from '../../../api/inventoryTransfer';
import useAuth from '../../../hooks/useAuth';
import { hasPermission } from '../../../utils/accessControl';
import { BarTable, useBarList } from '../barInventory/barParts';
import TransferRequestsPanel from './TransferRequestsPanel';
import { unitChoices, unitFactor } from './transferParts';

const qtyText = (n) => String(Math.round((Number(n) || 0) * 100) / 100);

// Stock is kept in GM / ML; show it in the bigger unit (KG / L).
const shown = (row) => {
  const unit = unitChoices(row.unit)[0] || row.unit;
  return { qty: row.qty / unitFactor(row.unit, unit), unit };
};

function SectionStockTab({ target }) {
  const load = useCallback(() => fetchSectionStock(target), [target]);
  const { rows, loading, error } = useBarList(load);
  return (
    <BarTable
      columns={['Item', 'In stock', 'Unit']}
      loading={loading}
      error={error}
      count={rows.length}
      empty="No stock yet. Request some from Main Inventory."
    >
      {rows.map((row) => {
        const view = shown(row);
        return (
          <TableRow key={row.item} hover>
            <TableCell sx={{ fontWeight: 700 }}>{row.item}</TableCell>
            <TableCell sx={{ fontWeight: 800, color: row.qty < 0 ? 'error.main' : 'inherit' }}>{qtyText(view.qty)}</TableCell>
            <TableCell>{view.unit}</TableCell>
          </TableRow>
        );
      })}
    </BarTable>
  );
}

SectionStockTab.propTypes = { target: PropTypes.string.isRequired };

// Kitchen Inventory and Puff Inventory: stock received from Main Inventory, and the requests for more.
// Switched on per company by the Super Admin (kitchenInventoryEnabled / puffInventoryEnabled).
export default function SectionInventoryPage({ target, title, subtitle, moduleKey, icon: Icon, gradient }) {
  const { user, modules } = useAuth();
  const [tab, setTab] = useState(0);

  let blocked = '';
  if (Array.isArray(modules) && !modules.includes(moduleKey)) {
    blocked = `${title} is not turned on for this company.`;
  } else if (!hasPermission(user, moduleKey)) {
    blocked = `Your role does not have access to ${title}. Ask an admin to allow it in Access Control.`;
  }
  if (blocked) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Alert severity="warning">{blocked}</Alert>
      </Box>
    );
  }

  const tabs = [
    { label: 'Stock', icon: Inventory2RoundedIcon, content: <SectionStockTab target={target} /> },
    { label: 'Requests', icon: MoveToInboxRoundedIcon, content: <TransferRequestsPanel target={target} /> }
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 } }}>
      <Box sx={{ background: gradient, borderRadius: 4, px: { xs: 2, sm: 3 }, py: 2.5 }}>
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
            <Icon sx={{ fontSize: 26, color: '#fff' }} />
          </Box>
          <Box>
            <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
            <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{subtitle}</Typography>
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
          {tabs.map(({ label, icon: TabIcon }) => (
            <Tab
              key={label}
              label={label}
              icon={<TabIcon fontSize="small" />}
              iconPosition="start"
              sx={{
                minHeight: 42,
                mr: 0.5,
                px: 2,
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 700,
                '&.Mui-selected': { color: '#fff', background: gradient }
              }}
            />
          ))}
        </Tabs>
      </Box>
      {tabs[tab].content}
    </Box>
  );
}

SectionInventoryPage.propTypes = {
  target: PropTypes.oneOf(['kitchen', 'puff']).isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  moduleKey: PropTypes.string.isRequired,
  icon: PropTypes.elementType.isRequired,
  gradient: PropTypes.string.isRequired
};
