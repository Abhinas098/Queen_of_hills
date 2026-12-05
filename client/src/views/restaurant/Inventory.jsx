import { useMemo, useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SummarizeRoundedIcon from '@mui/icons-material/SummarizeRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';

import useAuth from '../../hooks/useAuth';
import AllotmentTab from './inventory/AllotmentTab';
import ConsumptionTab from './inventory/ConsumptionTab';
import InventoryAccessGate from './inventory/InventoryAccessGate';
import AllocationTab from './inventoryTransfer/AllocationTab';
import ReceiptNoteEntry from './inventory/ReceiptNoteEntry';
import ReportsTab from './inventory/ReportsTab';
import SpoilageReportTab from './inventory/SpoilageReportTab';
import StoreTab from './inventory/StoreTab';

import {
  fetchReceiptNotesData,
  fetchStoreStockData,
  fetchAllotmentsData,
  fetchConsumptionData
} from '../../store/slices/restaurant';

export default function Inventory() {
  const { modules } = useAuth();
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  const transferEnabled = ledgerEnabled && !!modules?.includes('inventory-transfer');
  const dispatch = useDispatch();
  const [tab, setTab] = useState(0);

  const receiptNotes = useSelector((state) => state.restaurant.receiptNoteRows || []);
  const storeStock = useSelector((state) => state.restaurant.storeStock || []);
  const allotments = useSelector((state) => state.restaurant.allotments || []);
  const consumption = useSelector((state) => state.restaurant.consumption || []);

  useEffect(() => {
    dispatch(fetchReceiptNotesData());
    dispatch(fetchStoreStockData());
    dispatch(fetchAllotmentsData());
    dispatch(fetchConsumptionData());
  }, [dispatch]);

  const TABS = useMemo(() => {
    const allTabs = [
      { label: 'Purchase', badge: `${receiptNotes.length} Invoices`, icon: ReceiptLongRoundedIcon, Component: ReceiptNoteEntry },
      { label: 'Store', badge: `${storeStock.length || 6} Locations`, icon: Inventory2RoundedIcon, Component: StoreTab },
      { label: 'Allotment', badge: `${allotments.length || 3} Dispatches`, icon: MoveToInboxRoundedIcon, Component: AllotmentTab },
      { label: 'Consumption', badge: `${consumption.length || 8} Logs`, icon: RestaurantRoundedIcon, Component: ConsumptionTab },
      { label: 'Reports', badge: 'Ledger', icon: SummarizeRoundedIcon, Component: ReportsTab },
      // Return/Spoilage has no dummy-mode equivalent (StoreTabDummy never had that feature), so
      // this tab itself must not exist for a tenant without the real ledger — not just show empty
      // data.
      { label: 'Spoilage Report', badge: 'Ledger', icon: WarningAmberRoundedIcon, Component: SpoilageReportTab, ledgerOnly: true },
      // Stock requests from Bar / Kitchen / Puff. Absent unless Inventory Transfer is on for the company.
      { label: 'Allocation', badge: 'Requests', icon: SwapHorizRoundedIcon, Component: AllocationTab, transferOnly: true }
    ];
    return allTabs.filter((t) => (!t.ledgerOnly || ledgerEnabled) && (!t.transferOnly || transferEnabled));
  }, [ledgerEnabled, transferEnabled, receiptNotes.length, storeStock.length, allotments.length, consumption.length]);

  const ActiveTab = TABS[tab]?.Component || TABS[0].Component;

  return (
    <InventoryAccessGate>
      <Box sx={{ p: { xs: 2, md: 3 }, bgcolor: '#FDFCFB', minHeight: '100vh' }}>
        {/* Top Navigation Bar with Pill Tabs & Sync Indicator */}
        <Box
          sx={{
            mb: 2.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2
          }}
        >
          {/* Tabs Container */}
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            {TABS.map(({ label, badge, icon: Icon }, index) => {
              const isActive = tab === index;
              return (
                <ButtonBase
                  key={label}
                  onClick={() => setTab(index)}
                  sx={{
                    px: 1.5,
                    py: 0.75,
                    borderRadius: '16px',
                    bgcolor: isActive ? '#DE5A3D' : '#FFFFFF',
                    color: isActive ? '#FFFFFF' : '#475569',
                    border: isActive ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
                    boxShadow: isActive ? '0 4px 12px rgba(222, 90, 61, 0.25)' : '0 1px 3px rgba(0,0,0,0.02)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                      bgcolor: isActive ? '#C5472B' : '#F8FAFC'
                    }
                  }}
                >
                  <Icon sx={{ fontSize: 18, color: isActive ? '#FFFFFF' : '#64748B' }} />
                  <Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>{label}</Typography>
                  {badge && (
                    <Box
                      sx={{
                        px: 1,
                        py: 0.2,
                        borderRadius: '10px',
                        bgcolor: isActive ? 'rgba(255, 255, 255, 0.2)' : '#F1F5F9',
                        color: isActive ? '#FFFFFF' : '#64748B',
                        fontSize: '0.68rem',
                        fontWeight: 700
                      }}
                    >
                      {badge}
                    </Box>
                  )}
                </ButtonBase>
              );
            })}
          </Stack>

          {/* POS Stock Sync Live Indicator */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              px: 1.25,
              py: 0.5,
              borderRadius: '20px',
              bgcolor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              color: '#15803D',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.04em'
            }}
          >
            <Box
              sx={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                bgcolor: '#16A34A',
                boxShadow: '0 0 0 2px rgba(22, 163, 74, 0.2)'
              }}
            />
            POS STOCK SYNC ACTIVE
          </Box>
        </Box>

        <ActiveTab />
      </Box>
    </InventoryAccessGate>
  );
}
