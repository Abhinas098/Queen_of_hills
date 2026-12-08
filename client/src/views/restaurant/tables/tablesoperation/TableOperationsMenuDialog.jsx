import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Grid from '@mui/system/Grid';

// Icons matching Screenshot 1
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import LayersRoundedIcon from '@mui/icons-material/LayersRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import CallMergeRoundedIcon from '@mui/icons-material/CallMergeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import useAuth from '../../../../hooks/useAuth';

// SVG Icons for section headers
const ChefHatOutlineIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#DE5A3D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
    <line x1="6" y1="17" x2="18" y2="17" />
  </svg>
);

const ReallocationIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 3 4 7l4 4" />
    <path d="M4 7h16" />
    <path d="m16 21 4-4-4-4" />
    <path d="M20 17H4" />
  </svg>
);

const SettlementIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="14" x="2" y="5" rx="2" />
    <line x1="2" x2="22" y1="10" y2="10" />
  </svg>
);

// Table Operations Lockdown (2026-09-13, agent.md) — once a table's Final Bill has been printed,
// every action except Make Bill (staff's one remaining entry point, covering both reprint and
// completing payment) is Super-Admin-only. See RestaurantTablesPOSModule.jsx's isBillLocked prop
// and server/utils/finalBillLock.js's assertTableNotBillLocked for the matching server-side guard.
// This design (2026-09-13, akashsutradhar06) renders each action as its own explicit button
// rather than a filtered ACTIONS array, so the lock hides whole sections/buttons directly below
// instead of filtering a list.
export default function TableOperationsMenuDialog({
  tableActionMenuTarget,
  tableOrders = [],
  onClose,
  onAction,
  canEditKot = false,
  // Billing & Settlement permission (2026-11-05, agent.md) — replaces the old `isWaiterRole`
  // hardcoded role-name check below. That check only matched the literal word "waiter" in the
  // role name, so a custom Designation Master role like "KOT Staff" (no billing permission, but
  // not named "waiter" either) sailed straight past it and still saw Split/Merge/Make Bill.
  // hasPermission(user, 'restaurant-billing-settlement') is role-name-agnostic — works for any
  // role or custom designation, dynamically, via the Access Control matrix.
  canBillSettle = false,
  isBillLocked = false
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig } = useAuth();
  const ticketWord = printConfig?.botEnabled ? 'Order' : 'KOT';
  if (!tableActionMenuTarget) return null;

  const isOccupied = tableActionMenuTarget.status === 'Occupied';
  const isAvailable = tableActionMenuTarget.status === 'Available';
  const isReserved = tableActionMenuTarget.status === 'Reserved';
  const isCleaning = tableActionMenuTarget.status === 'Cleaning';
  const runningBill = tableActionMenuTarget.runningBill || 0;
  const guestCount = tableActionMenuTarget.guests || tableActionMenuTarget.guestsCurrent || 0;
  // Final Bill printed but not paid: the next step is collecting the money, not making a bill.
  const awaitingPayment = isOccupied && Boolean(tableActionMenuTarget.billPrinted);
  const areaName = tableActionMenuTarget.area || 'Dining';
  const tableName = tableActionMenuTarget.name || tableActionMenuTarget.code || 'Table';

  return (
    <Dialog
      open={Boolean(tableActionMenuTarget)}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      fullScreen={isMobile}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: 'blur(8px)',
            bgcolor: 'rgba(15, 23, 42, 0.45)',
            transition: 'all 0.3s ease-in-out'
          }
        }
      }}
      PaperProps={{
        sx: {
          borderRadius: isMobile ? 0 : '24px',
          overflow: 'hidden',
          bgcolor: '#FFFFFF',
          boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
          border: '1px solid #F1ECE8',
          maxWidth: '680px'
        }
      }}
    >
      {/* Top Header Row */}
      <Box sx={{ p: '24px 28px 16px', position: 'relative' }}>
        <IconButton
          onClick={onClose}
          size="small"
          sx={{
            position: 'absolute',
            top: 20,
            right: 20,
            width: 32,
            height: 32,
            bgcolor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            color: '#64748B',
            borderRadius: '50%',
            '&:hover': { bgcolor: '#F1F5F9', color: '#0F172A' }
          }}
        >
          <CloseRoundedIcon sx={{ fontSize: 16 }} />
        </IconButton>

        {/* Title + Area Badge */}
        <Stack direction="row" alignItems="center" spacing={1.25} sx={{ mb: 1.5 }}>
          <Typography variant="h3" sx={{ fontWeight: 900, fontSize: '1.35rem', color: '#0F172A', letterSpacing: '-0.02em' }}>
            Table {tableName} Operations
          </Typography>
          <Box
            sx={{
              px: 1.25,
              py: 0.25,
              borderRadius: '20px',
              bgcolor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              color: '#64748B',
              fontSize: '0.72rem',
              fontWeight: 700
            }}
          >
            {areaName}
          </Box>
        </Stack>

        {/* Status & Metrics Pills Row */}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
          {/* Status Pill */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.65,
              px: 1.2,
              py: 0.35,
              borderRadius: '20px',
              bgcolor: isOccupied ? '#FFE8E0' : isReserved ? '#F3E8FF' : '#E6F4EA',
              color: isOccupied ? '#B9381E' : isReserved ? '#6B21A8' : '#137333',
              border: `1px solid ${isOccupied ? '#DE5A3D30' : isReserved ? '#7C3AED30' : '#0F9D5830'}`,
              fontSize: '0.72rem',
              fontWeight: 800
            }}
          >
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: isOccupied ? '#DE5A3D' : isReserved ? '#7C3AED' : '#0F9D58'
              }}
            />
            {awaitingPayment ? 'Bill Printed' : tableActionMenuTarget.status || 'Available'}
          </Box>

          {/* Guest Pill */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              px: 1.2,
              py: 0.35,
              borderRadius: '20px',
              bgcolor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              color: '#475569',
              fontSize: '0.72rem',
              fontWeight: 700
            }}
          >
            <PersonOutlineRoundedIcon sx={{ fontSize: 14, color: '#64748B' }} />
            {guestCount > 0 ? `${guestCount} Guests` : 'Empty'}
          </Box>

          {/* Bill Amount Pill */}
          <Box
            sx={{
              px: 1.2,
              py: 0.35,
              borderRadius: '20px',
              bgcolor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              color: '#0F172A',
              fontSize: '0.72rem',
              fontWeight: 800
            }}
          >
            ₹{runningBill.toFixed(2)}
          </Box>

          {/* Active Bill / Timer Pill */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              px: 1.2,
              py: 0.35,
              borderRadius: '20px',
              bgcolor: '#FFFDF0',
              border: '1px solid #FDE68A',
              color: '#92400E',
              fontSize: '0.72rem',
              fontWeight: 800
            }}
          >
            <AccessTimeRoundedIcon sx={{ fontSize: 13, color: '#D97706' }} />
            {awaitingPayment ? 'Payment Pending' : isOccupied && runningBill > 0 ? 'Active Bill' : 'No Active Bill'}
          </Box>
        </Stack>
      </Box>

      {/* Main Action Sections Content */}
      <DialogContent sx={{ p: '8px 28px 20px', display: 'flex', flexDirection: 'column', gap: 2.75 }}>
        
        {/* ── Section 1: Order Controls ── */}
        {/* Table Operations Lockdown (2026-09-13, agent.md) — hidden entirely once this table's
            Final Bill is printed, for everyone below Super Admin. */}
        {!isBillLocked && (
        <Box>
          <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 1.25 }}>
            {ChefHatOutlineIcon}
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#DE5A3D', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Order Controls
            </Typography>
          </Stack>

          <Grid container spacing={1.5}>
            {/* New Order - Terracotta Solid Active Button */}
            <Grid size={{ xs: 6, sm: 3 }}>
              <Button
                fullWidth
                onClick={() => onAction('add-kot')}
                sx={{
                  flexDirection: 'column',
                  height: 90,
                  borderRadius: '16px',
                  bgcolor: '#DE5A3D',
                  color: '#FFFFFF',
                  textTransform: 'none',
                  boxShadow: '0 4px 14px rgba(222, 90, 61, 0.3)',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#C84E34',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 6px 18px rgba(222, 90, 61, 0.4)'
                  }
                }}
              >
                <AddRoundedIcon sx={{ fontSize: 22, mb: 0.5 }} />
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>New Order</Typography>
              </Button>
            </Grid>

            {/* Edit KOT */}
            <Grid size={{ xs: 6, sm: 3 }}>
              <Button
                fullWidth
                disabled={!canEditKot}
                onClick={() => onAction('edit-kot')}
                sx={{
                  flexDirection: 'column',
                  height: 90,
                  borderRadius: '16px',
                  bgcolor: '#FAF8F6',
                  border: '1.2px solid #F1ECE8',
                  color: '#334155',
                  textTransform: 'none',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                  }
                }}
              >
                <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563EB', mb: 0.5 }}>
                  <EditRoundedIcon sx={{ fontSize: 16 }} />
                </Box>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800 }}>Edit {ticketWord}</Typography>
              </Button>
            </Grid>

            {/* Print KOT */}
            <Grid size={{ xs: 6, sm: 3 }}>
              <Button
                fullWidth
                onClick={() => onAction('print-receipt')}
                sx={{
                  flexDirection: 'column',
                  height: 90,
                  borderRadius: '16px',
                  bgcolor: '#FAF8F6',
                  border: '1.2px solid #F1ECE8',
                  color: '#334155',
                  textTransform: 'none',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                  }
                }}
              >
                <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#D97706', mb: 0.5 }}>
                  <LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />
                </Box>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800 }}>Print {ticketWord}</Typography>
              </Button>
            </Grid>

            {/* Cancel KOT */}
            <Grid size={{ xs: 6, sm: 3 }}>
              <Button
                fullWidth
                onClick={() => onAction('cancel-kot')}
                sx={{
                  flexDirection: 'column',
                  height: 90,
                  borderRadius: '16px',
                  bgcolor: '#FAF8F6',
                  border: '1.2px solid #F1ECE8',
                  color: '#334155',
                  textTransform: 'none',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                  }
                }}
              >
                <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#DC2626', mb: 0.5 }}>
                  <BlockRoundedIcon sx={{ fontSize: 16 }} />
                </Box>
                <Typography sx={{ fontSize: '0.8rem', fontWeight: 800 }}>Cancel {ticketWord}</Typography>
              </Button>
            </Grid>
          </Grid>
        </Box>
        )}

        {/* ── Section 2: Table Re-Allocation ── */}
        {/* Table Operations Lockdown (2026-09-13, agent.md) — same as Section 1 above. */}
        {!isBillLocked && (
        <Box>
          <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 1.25 }}>
            {ReallocationIcon}
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#64748B', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Table Re-Allocation
            </Typography>
          </Stack>

          <Grid container spacing={1.5}>
            {/* Transfer KOT Card */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Button
                fullWidth
                onClick={() => onAction('transfer-kot')}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  p: '14px 18px',
                  height: 72,
                  borderRadius: '16px',
                  bgcolor: '#FAF8F6',
                  border: '1.2px solid #F1ECE8',
                  color: '#0F172A',
                  textTransform: 'none',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                  }
                }}
              >
                <Box sx={{ width: 38, height: 38, borderRadius: '12px', bgcolor: '#FFFFFF', border: '1px solid #F1ECE8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#DE5A3D', mr: 1.5, flexShrink: 0 }}>
                  <SwapHorizRoundedIcon sx={{ fontSize: 20 }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                    Transfer {ticketWord}
                  </Typography>
                  <Typography sx={{ fontSize: '0.7rem', color: '#64748B', fontWeight: 600, mt: 0.35 }}>
                    Move specific orders to another table
                  </Typography>
                </Box>
              </Button>
            </Grid>

            {/* Transfer Table Card */}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Button
                fullWidth
                onClick={() => onAction('transfer-table')}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  p: '14px 18px',
                  height: 72,
                  borderRadius: '16px',
                  bgcolor: '#FAF8F6',
                  border: '1.2px solid #F1ECE8',
                  color: '#0F172A',
                  textTransform: 'none',
                  transition: 'all 0.18s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    transform: 'translateY(-2px)',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                  }
                }}
              >
                <Box sx={{ width: 38, height: 38, borderRadius: '12px', bgcolor: '#FFFFFF', border: '1px solid #F1ECE8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#DE5A3D', mr: 1.5, flexShrink: 0 }}>
                  <LayersRoundedIcon sx={{ fontSize: 20 }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                    Transfer Table
                  </Typography>
                  <Typography sx={{ fontSize: '0.7rem', color: '#64748B', fontWeight: 600, mt: 0.35 }}>
                    Shift guests & table physical status
                  </Typography>
                </Box>
              </Button>
            </Grid>
          </Grid>
        </Box>
        )}

        {/* ── Section 3: Settlement & Payment ── */}
        {canBillSettle && (
          <Box>
            <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 1.25 }}>
              {SettlementIcon}
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 900, color: '#059669', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Settlement & Payment
              </Typography>
            </Stack>

            <Grid container spacing={1.5}>
              {/* Split Bill — hidden once printed (Table Operations Lockdown, 2026-09-13, agent.md) */}
              {!isBillLocked && (
              <Grid size={{ xs: 12, sm: 4 }}>
                <Button
                  fullWidth
                  onClick={() => onAction('split-bill')}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    p: '14px 16px',
                    height: 72,
                    borderRadius: '16px',
                    bgcolor: '#FAF8F6',
                    border: '1.2px solid #F1ECE8',
                    color: '#0F172A',
                    textTransform: 'none',
                    transition: 'all 0.18s ease',
                    '&:hover': {
                      bgcolor: '#FFFFFF',
                      borderColor: '#CBD5E1',
                      transform: 'translateY(-2px)',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                    }
                  }}
                >
                  <Box sx={{ width: 36, height: 36, borderRadius: '10px', bgcolor: '#FFFFFF', border: '1px solid #F1ECE8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#D97706', mr: 1.25, flexShrink: 0 }}>
                    <CallSplitRoundedIcon sx={{ fontSize: 18 }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                      Split Bill
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: '#64748B', fontWeight: 600, mt: 0.35 }}>
                      By people / items
                    </Typography>
                  </Box>
                </Button>
              </Grid>
              )}

              {/* Merge Bill — hidden once printed (Table Operations Lockdown, 2026-09-13, agent.md) */}
              {!isBillLocked && (
              <Grid size={{ xs: 12, sm: 4 }}>
                <Button
                  fullWidth
                  onClick={() => onAction('merge-bill')}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    p: '14px 16px',
                    height: 72,
                    borderRadius: '16px',
                    bgcolor: '#FAF8F6',
                    border: '1.2px solid #F1ECE8',
                    color: '#0F172A',
                    textTransform: 'none',
                    transition: 'all 0.18s ease',
                    '&:hover': {
                      bgcolor: '#FFFFFF',
                      borderColor: '#CBD5E1',
                      transform: 'translateY(-2px)',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)'
                    }
                  }}
                >
                  <Box sx={{ width: 36, height: 36, borderRadius: '10px', bgcolor: '#FFFFFF', border: '1px solid #F1ECE8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#DC2626', mr: 1.25, flexShrink: 0 }}>
                    <CallMergeRoundedIcon sx={{ fontSize: 18 }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.15 }}>
                      Merge Bill
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: '#64748B', fontWeight: 600, mt: 0.35 }}>
                      Combine tables
                    </Typography>
                  </Box>
                </Button>
              </Grid>
              )}

              {/* Make Bill - Highlighted Light Terracotta Card */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <Button
                  fullWidth
                  onClick={() => onAction('make-bill')}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    p: '14px 16px',
                    height: 72,
                    borderRadius: '16px',
                    bgcolor: awaitingPayment ? '#ECFDF3' : '#FFF3EE',
                    border: awaitingPayment ? '1.2px solid #A7F3C5' : '1.2px solid #FFD5C8',
                    color: '#0F172A',
                    textTransform: 'none',
                    transition: 'all 0.18s ease',
                    '&:hover': {
                      bgcolor: awaitingPayment ? '#D9FBE6' : '#FFE8DF',
                      borderColor: awaitingPayment ? '#6EE7A0' : '#FFBB99',
                      transform: 'translateY(-2px)',
                      boxShadow: awaitingPayment ? '0 4px 14px rgba(5, 150, 105, 0.18)' : '0 4px 14px rgba(222, 90, 61, 0.15)'
                    }
                  }}
                >
                  <Box sx={{ width: 36, height: 36, borderRadius: '10px', bgcolor: awaitingPayment ? '#059669' : '#DE5A3D', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', mr: 1.25, flexShrink: 0 }}>
                    <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 900, color: awaitingPayment ? '#047857' : '#B9381E', lineHeight: 1.15 }}>
                      {awaitingPayment ? 'Settle Bill' : 'Make Bill'}
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: awaitingPayment ? '#059669' : '#DE5A3D', fontWeight: 600, mt: 0.35 }}>
                      {awaitingPayment ? 'Bill printed · take payment' : 'Settle check'}
                    </Typography>
                  </Box>
                </Button>
              </Grid>
            </Grid>
          </Box>
        )}
      </DialogContent>

      {/* Dialog Footer Actions */}
      <DialogActions sx={{ p: '0 28px 24px', justifyContent: 'flex-end' }}>
        <Button
          onClick={onClose}
          sx={{
            px: 2.5,
            py: 0.8,
            borderRadius: '12px',
            bgcolor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            color: '#475569',
            fontSize: '0.78rem',
            fontWeight: 800,
            textTransform: 'none',
            '&:hover': { bgcolor: '#F1F5F9', color: '#0F172A' }
          }}
        >
          Close Actions
        </Button>
      </DialogActions>
    </Dialog>
  );
}

TableOperationsMenuDialog.propTypes = {
  tableActionMenuTarget: PropTypes.object,
  tableOrders: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onAction: PropTypes.func.isRequired,
  canEditKot: PropTypes.bool,
  canBillSettle: PropTypes.bool,
  isBillLocked: PropTypes.bool,
};
