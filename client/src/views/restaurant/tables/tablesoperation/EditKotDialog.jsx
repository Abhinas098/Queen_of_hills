import PropTypes from 'prop-types';
import { useState } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { formatCurrency, resolveItemUnitPrice } from '../utils';

export default function EditKotDialog({ open, tableId, tables = [], tableOrders = {}, menuItemsCatalog = [], onClose, onSelectOrder }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'pending' | 'served'

  const currentTable = tables.find((t) => String(t.id || t._id) === String(tableId));
  const tableName = currentTable?.name || `Table ${tableId || ''}`;

  const allOrders = (tableOrders[tableId] || []).filter((order) => (order.items || []).length > 0);

  // Filter orders based on active tab
  const filteredOrders = allOrders.filter((order) => {
    if (activeFilter === 'pending') {
      return order.status === 'cooking' || order.status === 'ordering' || order.status === 'pending';
    }
    if (activeFilter === 'served') {
      return order.status === 'served' || order.status === 'completed';
    }
    return true;
  });

  const pendingCount = allOrders.filter(
    (o) => o.status === 'cooking' || o.status === 'ordering' || o.status === 'pending'
  ).length;
  const servedCount = allOrders.filter((o) => o.status === 'served' || o.status === 'completed').length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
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
          boxShadow: '0 24px 60px rgba(15,23,42,0.18)',
          overflow: 'hidden',
          p: 0
        }
      }}
    >
      {/* ── Top Header ────────────────────────────────────────────── */}
      <Box sx={{ p: { xs: 2, sm: 2.5 }, pb: 1.5, position: 'relative', borderBottom: '1px solid #F1ECE8' }}>
        {/* Close Button */}
        <IconButton
          onClick={onClose}
          size="small"
          sx={{
            position: 'absolute',
            top: 18,
            right: 18,
            width: 32,
            height: 32,
            borderRadius: '50%',
            bgcolor: '#F8FAFC',
            border: '1.2px solid #E2E8F0',
            color: '#64748B',
            '&:hover': { bgcolor: '#F1F5F9', color: '#131E2C' }
          }}
        >
          <CloseRoundedIcon sx={{ fontSize: 16 }} />
        </IconButton>

        <Stack direction="row" spacing={1.5} alignItems="center">
          {/* Icon Badge */}
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: '12px',
              bgcolor: '#FFF1EC',
              border: '1px solid #FFD5C8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#DE5A3D',
              flexShrink: 0
            }}
          >
            <EditNoteRoundedIcon sx={{ fontSize: 22 }} />
          </Box>

          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h5" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1.05rem', lineHeight: 1.2 }}>
                Select KOT to Edit — {tableName}
              </Typography>
              <Box
                sx={{
                  px: 0.85,
                  py: 0.15,
                  borderRadius: '6px',
                  bgcolor: '#FFF1EC',
                  border: '1px solid #FFD5C8',
                  color: '#DE5A3D',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                EDIT MODE
              </Box>
            </Stack>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500, mt: 0.25, display: 'block' }}>
              Click on any KOT card to modify dishes, quantities, and cooking instructions
            </Typography>
          </Box>
        </Stack>

        {/* Filter Pills matching Screenshot */}
        <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
          {/* All KOTs */}
          <Box
            onClick={() => setActiveFilter('all')}
            sx={{
              px: 1.6,
              py: 0.5,
              borderRadius: '20px',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 800,
              bgcolor: activeFilter === 'all' ? '#DE5A3D' : 'transparent',
              color: activeFilter === 'all' ? '#FFFFFF' : '#64748B',
              border: activeFilter === 'all' ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
              transition: 'all 0.15s ease',
              '&:hover': {
                bgcolor: activeFilter === 'all' ? '#DE5A3D' : '#F8FAFC'
              }
            }}
          >
            All KOTs ({allOrders.length})
          </Box>

          {/* Kitchen Pending */}
          <Box
            onClick={() => setActiveFilter('pending')}
            sx={{
              px: 1.6,
              py: 0.5,
              borderRadius: '20px',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 800,
              bgcolor: activeFilter === 'pending' ? '#DE5A3D' : 'transparent',
              color: activeFilter === 'pending' ? '#FFFFFF' : '#64748B',
              border: activeFilter === 'pending' ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
              transition: 'all 0.15s ease',
              '&:hover': {
                bgcolor: activeFilter === 'pending' ? '#DE5A3D' : '#F8FAFC'
              }
            }}
          >
            Kitchen Pending {pendingCount > 0 ? `(${pendingCount})` : ''}
          </Box>

          {/* Served */}
          <Box
            onClick={() => setActiveFilter('served')}
            sx={{
              px: 1.6,
              py: 0.5,
              borderRadius: '20px',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 800,
              bgcolor: activeFilter === 'served' ? '#DE5A3D' : 'transparent',
              color: activeFilter === 'served' ? '#FFFFFF' : '#64748B',
              border: activeFilter === 'served' ? '1px solid #DE5A3D' : '1px solid #E2E8F0',
              transition: 'all 0.15s ease',
              '&:hover': {
                bgcolor: activeFilter === 'served' ? '#DE5A3D' : '#F8FAFC'
              }
            }}
          >
            Served {servedCount > 0 ? `(${servedCount})` : ''}
          </Box>
        </Stack>
      </Box>

      {/* ── Body: Cards List ──────────────────────────────────────── */}
      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, maxHeight: 440, overflowY: 'auto' }}>
        <Stack spacing={1.75}>
          {filteredOrders.length > 0 ? (
            filteredOrders.map((order) => {
              const orderId = order.id || order._id;
              const orderTotal = (order.items || []).reduce((sum, item) => {
                const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
                return sum + (resolveItemUnitPrice(item, catalogItem)) * (item.quantity || 1);
              }, 0);

              const orderDate = new Date(order.startedAt || order.createdAt || Date.now());
              const timeStr = orderDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

              const isServed = order.status === 'served' || order.status === 'completed';
              const isInPrep = order.status === 'cooking';
              const statusLabel = isServed ? 'Served' : isInPrep ? 'In Prep' : 'Kitchen Pending';
              const statusDotColor = isServed ? '#16A34A' : isInPrep ? '#059669' : '#D97706';
              const statusBgColor = isServed ? 'rgba(22,163,74,0.08)' : isInPrep ? 'rgba(5,150,105,0.08)' : 'rgba(217,119,6,0.08)';
              const statusTextColor = isServed ? '#16A34A' : isInPrep ? '#059669' : '#D97706';
              const statusBorderColor = isServed ? 'rgba(22,163,74,0.2)' : isInPrep ? 'rgba(5,150,105,0.2)' : 'rgba(217,119,6,0.2)';

              const orderNoDisplay = order.orderNo
                ? `#${order.orderNo.replace(/^#/, '')}`
                : `#ORD-${tableName.replace(/\s+/g, '')}/${String(orderId).slice(-3).toUpperCase()}`;

              return (
                <Card
                  key={orderId}
                  elevation={0}
                  onClick={() => onSelectOrder(orderId)}
                  sx={{
                    p: 2,
                    borderRadius: '16px',
                    border: '1.2px solid #EAE6DF',
                    bgcolor: '#FFFFFF',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                    cursor: 'pointer',
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                    '&:hover': {
                      transform: 'translateY(-2px)',
                      borderColor: '#DE5A3D',
                      boxShadow: '0 8px 20px rgba(222,90,61,0.1)'
                    }
                  }}
                >
                  {/* Top Row: Ticket Number + Time + Edit Dishes Button + Status Pill */}
                  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#131E2C', fontSize: '0.92rem' }}>
                        {orderNoDisplay}
                      </Typography>

                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.4,
                          px: 0.85,
                          py: 0.2,
                          borderRadius: '12px',
                          bgcolor: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          color: '#64748B',
                          fontSize: '0.68rem',
                          fontWeight: 700
                        }}
                      >
                        <AccessTimeRoundedIcon sx={{ fontSize: 12, color: '#94A3B8' }} />
                        {timeStr}
                      </Box>
                    </Stack>

                    <Stack direction="row" spacing={1} alignItems="center">
                      {/* Edit Dishes Action Tag */}
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.4,
                          px: 1.25,
                          py: 0.35,
                          borderRadius: '8px',
                          bgcolor: '#FFF5F2',
                          border: '1px solid #FFDCD2',
                          color: '#DE5A3D',
                          fontSize: '0.72rem',
                          fontWeight: 800
                        }}
                      >
                        <EditNoteRoundedIcon sx={{ fontSize: 14 }} />
                        Edit Dishes
                      </Box>

                      {/* Status Chip */}
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.5,
                          px: 1.1,
                          py: 0.35,
                          borderRadius: '20px',
                          bgcolor: statusBgColor,
                          border: `1px solid ${statusBorderColor}`,
                          color: statusTextColor,
                          fontSize: '0.7rem',
                          fontWeight: 800
                        }}
                      >
                        <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: statusDotColor }} />
                        {statusLabel}
                      </Box>
                    </Stack>
                  </Stack>

                  {/* Items List Inside Ticket */}
                  <Stack spacing={0.75} sx={{ pt: 1, borderTop: '1px dashed #F1ECE8' }}>
                    {(order.items || []).map((item, idx) => {
                      const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
                      const unitPrice = resolveItemUnitPrice(item, catalogItem);
                      const lineTotal = unitPrice * (item.quantity || 1);
                      const itemName = item.name || catalogItem?.name || 'Item';
                      // Cancelled lines stay on the KOT for history (status 'cancelled') but must not
                      // look like live items here (2026-10-01) — same strikethrough + "Cancelled" tag
                      // KotItemsEditor/OrderPanel use, price shown struck-through (not counted).
                      const isCancelled = item.status === 'cancelled';

                      return (
                        <Stack key={item.cartKey || item.itemId || idx} direction="row" alignItems="center" justifyContent="space-between">
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography variant="body2"
                              sx={{ fontWeight: 700, color: isCancelled ? 'text.disabled' : '#334155', fontSize: '0.82rem',
                                textDecoration: isCancelled ? 'line-through' : 'none' }}>
                              {item.quantity}x {itemName}
                            </Typography>
                            {isCancelled && (
                              <Box sx={{ px: 0.75, py: 0.1, borderRadius: '6px', bgcolor: 'rgba(220,38,38,0.1)', color: '#DC2626', fontSize: '0.62rem', fontWeight: 800 }}>
                                Cancelled
                              </Box>
                            )}
                          </Stack>
                          <Typography variant="subtitle2"
                            sx={{ fontWeight: 800, color: isCancelled ? 'text.disabled' : '#131E2C', fontSize: '0.85rem',
                              textDecoration: isCancelled ? 'line-through' : 'none' }}>
                            ₹{formatCurrency(lineTotal)}
                          </Typography>
                        </Stack>
                      );
                    })}
                  </Stack>
                </Card>
              );
            })
          ) : (
            <Box sx={{ p: 4, textAlign: 'center', borderRadius: '16px', bgcolor: '#F8FAFC', border: '1.5px dashed #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#64748B' }}>
                No active KOTs found for this table.
              </Typography>
            </Box>
          )}
        </Stack>
      </DialogContent>

      {/* ── Footer ────────────────────────────────────────────────── */}
      <DialogActions sx={{ px: 3, py: 1.75, borderTop: '1px solid #F1ECE8', justifyContent: 'space-between' }}>
        <Typography variant="caption" sx={{ color: '#DE5A3D', fontWeight: 800, fontSize: '0.78rem' }}>
          Select any KOT above to edit
        </Typography>

        <Button
          onClick={onClose}
          variant="contained"
          sx={{
            borderRadius: '12px',
            bgcolor: '#131E2C',
            color: '#FFFFFF',
            px: 3,
            py: 0.75,
            fontWeight: 800,
            fontSize: '0.82rem',
            textTransform: 'none',
            '&:hover': { bgcolor: '#1E293B' }
          }}
        >
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}

EditKotDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  tableId: PropTypes.string,
  tables: PropTypes.array,
  tableOrders: PropTypes.object.isRequired,
  menuItemsCatalog: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onSelectOrder: PropTypes.func.isRequired
};
