import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import Tooltip from '@mui/material/Tooltip';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { formatCurrency, resolveItemUnitPrice } from '../utils';
import CancelItemDialog from './CancelItemDialog';

export default function CancelKotDialog({
  open,
  tableId,
  tableOrders = {},
  menuItemsCatalog = [],
  tables = [],
  onClose,
  onConfirmCancel,
  onCancelSingleItem
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'pending' | 'served'
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [remark, setRemark] = useState('');
  const [snack, setSnack] = useState({ open: false, msg: '', severity: 'success' });
  const [singleItemCancelState, setSingleItemCancelState] = useState({ open: false, item: null, orderId: null });
  // Modal dialog state for editing items of a specific KOT
  const [editOrderModal, setEditOrderModal] = useState({ open: false, order: null });
  // Selected item IDs in the edit modal: string[]
  const [modalSelectedItemIds, setModalSelectedItemIds] = useState([]);
  const [confirmItemCancelOpen, setConfirmItemCancelOpen] = useState(false);
  const [itemCancelReason, setItemCancelReason] = useState('');

  const currentTable = tables.find((t) => String(t.id || t._id) === String(tableId));
  const tableName = currentTable?.name || `Table ${tableId || ''}`;

  const allOrders = (tableOrders[tableId] || []).filter((order) => (order.items || []).length > 0);

  useEffect(() => {
    if (open) {
      // Do not auto-select any KOT by default — start clean
      setSelectedIds([]);
      setActiveFilter('all');
      setConfirmOpen(false);
      setRemark('');
      setEditOrderModal({ open: false, order: null });
      setModalSelectedItemIds([]);
      setConfirmItemCancelOpen(false);
      setItemCancelReason('');
    } else {
      setSelectedIds([]);
    }
  }, [open, tableId]);

  // Keep selection valid if orders list changes, without auto-selecting
  useEffect(() => {
    if (open) {
      setSelectedIds((prev) => {
        const validIds = new Set(allOrders.map((o) => o.id || o._id));
        const next = prev.filter((id) => validIds.has(id));
        return next.length === prev.length ? prev : next;
      });
    }
  }, [allOrders, open]);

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

  const toggleSelectOrder = (orderId) => {
    setSelectedIds((prev) => (prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]));
  };

  const toggleSelectModalItem = (itemId) => {
    setModalSelectedItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const totalTableAmount = allOrders.reduce((sum, ord) => {
    const cost = (ord.items || []).reduce((iSum, itm) => {
      if (itm.status === 'cancelled') return iSum;
      const cItem = menuItemsCatalog.find((c) => c.id === itm.itemId);
      return iSum + (resolveItemUnitPrice(itm, cItem)) * (itm.quantity || 1);
    }, 0);
    return sum + cost;
  }, 0);

  const handleProceedToConfirm = () => {
    if (selectedIds.length === 0) return;
    setConfirmOpen(true);
  };

  const handleConfirmCancel = async () => {
    const trimmedRemark = remark.trim();
    if (!trimmedRemark) return;
    setConfirmOpen(false);
    for (const orderId of selectedIds) {
      // eslint-disable-next-line no-await-in-loop
      await onConfirmCancel(orderId, tableId, trimmedRemark);
    }
    onClose();
  };

  const handleConfirmSelectedItemsCancel = async () => {
    const trimmedReason = itemCancelReason.trim();
    const orderId = editOrderModal.order?.id || editOrderModal.order?._id;
    if (!trimmedReason || !orderId || modalSelectedItemIds.length === 0) return;

    setConfirmItemCancelOpen(false);
    try {
      for (const itmId of modalSelectedItemIds) {
        // eslint-disable-next-line no-await-in-loop
        await onCancelSingleItem(orderId, itmId, trimmedReason, { print: true });
      }
      setSnack({ open: true, msg: `Cancelled ${modalSelectedItemIds.length} item(s) successfully`, severity: 'success' });
      setModalSelectedItemIds([]);
      setItemCancelReason('');
      setEditOrderModal({ open: false, order: null });
    } catch (err) {
      setSnack({ open: true, msg: err?.message || 'Failed to cancel items', severity: 'error' });
    }
  };

  return (
    <>
      <Dialog
        open={open && !confirmOpen}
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
                bgcolor: '#FFF1F2',
                border: '1px solid #FECDD3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#E11D48',
                flexShrink: 0
              }}
            >
              <BlockRoundedIcon sx={{ fontSize: 20 }} />
            </Box>

            <Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1.05rem', lineHeight: 1.2 }}>
                  Select KOT to Cancel — {tableName}
                </Typography>
                <Box
                  sx={{
                    px: 0.85,
                    py: 0.15,
                    borderRadius: '6px',
                    bgcolor: '#FFF1F2',
                    border: '1px solid #FECDD3',
                    color: '#E11D48',
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em'
                  }}
                >
                  CANCEL MODE
                </Box>
              </Stack>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500, mt: 0.25, display: 'block' }}>
                Select one or more KOTs to void with kitchen cancellation audit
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
                color: activeFilter === 'pending' ? '#FFFFFF' : '#8C5800',
                border: activeFilter === 'pending' ? '1px solid #DE5A3D' : '1px solid #FFE082',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: activeFilter === 'pending' ? '#DE5A3D' : '#FFFDF5'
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
                color: activeFilter === 'served' ? '#FFFFFF' : '#8C5800',
                border: activeFilter === 'served' ? '1px solid #DE5A3D' : '1px solid #FFE082',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: activeFilter === 'served' ? '#DE5A3D' : '#FFFDF5'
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
                const isSelected = selectedIds.includes(orderId);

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
                    onClick={() => toggleSelectOrder(orderId)}
                    sx={{
                      p: 2,
                      borderRadius: '16px',
                      border: isSelected ? '1.5px solid #DE5A3D' : '1.2px solid #EAE6DF',
                      bgcolor: isSelected ? '#FFF9F7' : '#FFFFFF',
                      boxShadow: isSelected ? '0 4px 14px rgba(222,90,61,0.12)' : '0 2px 8px rgba(0,0,0,0.02)',
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                      '&:hover': {
                        transform: 'translateY(-2px)',
                        borderColor: '#DE5A3D',
                        boxShadow: '0 8px 20px rgba(222,90,61,0.1)'
                      }
                    }}
                  >
                    {/* Top Row: Checkbox + Ticket Number + Time + Edit Toggle + Status Pill */}
                    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Checkbox
                          size="small"
                          checked={isSelected}
                          onChange={() => toggleSelectOrder(orderId)}
                          onClick={(e) => e.stopPropagation()}
                          checkedIcon={<CheckCircleRoundedIcon sx={{ color: '#DE5A3D', fontSize: 20 }} />}
                          icon={<RadioButtonUncheckedRoundedIcon sx={{ color: '#CBD5E1', fontSize: 20 }} />}
                          sx={{ p: 0 }}
                        />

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

                      {/* Right Action: Edit Items Modal Trigger Icon + Status Chip */}
                      <Stack direction="row" alignItems="center" spacing={1}>
                        {onCancelSingleItem && (
                          <Tooltip title="Select & Cancel Items from this KOT" arrow placement="top">
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation();
                                setModalSelectedItemIds([]);
                                setEditOrderModal({ open: true, order });
                              }}
                              sx={{
                                p: 0.6,
                                borderRadius: '10px',
                                bgcolor: '#F1F5F9',
                                color: '#64748B',
                                border: '1px solid #E2E8F0',
                                transition: 'all 0.18s ease',
                                '&:hover': {
                                  bgcolor: '#DE5A3D',
                                  borderColor: '#DE5A3D',
                                  color: '#FFFFFF',
                                  transform: 'scale(1.08)'
                                }
                              }}
                            >
                              <EditRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}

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
                      {(order.items || [])
                        .filter((item) => item.status !== 'cancelled')
                        .map((item, idx) => {
                          const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
                          const unitPrice = resolveItemUnitPrice(item, catalogItem);
                          const lineTotal = unitPrice * (item.quantity || 1);
                          const itemName = item.name || catalogItem?.name || 'Item';

                          return (
                            <Stack
                              key={item.cartKey || item.id || item._id || idx}
                              direction="row"
                              alignItems="center"
                              justifyContent="space-between"
                              sx={{
                                py: 0.5,
                                px: 1,
                                borderRadius: '10px',
                                transition: 'all 0.15s ease',
                                '&:hover': { bgcolor: 'rgba(241, 245, 249, 0.6)' }
                              }}
                            >
                              <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', fontSize: '0.84rem' }} noWrap>
                                {item.quantity}x {itemName}
                              </Typography>

                              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.85rem' }}>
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
        <DialogActions sx={{ px: 3, py: 1.75, borderTop: '1px solid #F1ECE8', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
          <Typography variant="body2" sx={{ color: '#131E2C', fontWeight: 800, fontSize: '0.85rem' }}>
            {allOrders.length} Total KOTs{' '}
            <Box component="span" sx={{ color: '#64748B', fontWeight: 600 }}>
              · Total Amount: ₹{formatCurrency(totalTableAmount)}
            </Box>
          </Typography>

          <Stack direction="row" spacing={1.5} alignItems="center">
            {/* Cancel Selected KOT Button */}
            <Button
              onClick={handleProceedToConfirm}
              disabled={selectedIds.length === 0}
              variant="contained"
              startIcon={<BlockRoundedIcon sx={{ fontSize: 16 }} />}
              sx={{
                borderRadius: '12px',
                border: selectedIds.length > 0 ? '1px solid #DE5A3D' : '1.2px solid #E2E8F0',
                bgcolor: selectedIds.length > 0 ? '#DE5A3D' : '#F8FAFC',
                color: selectedIds.length > 0 ? '#FFFFFF' : '#94A3B8',
                px: 2.25,
                py: 0.85,
                fontWeight: 800,
                fontSize: '0.82rem',
                textTransform: 'none',
                boxShadow: selectedIds.length > 0 ? '0 4px 14px rgba(222, 90, 61, 0.35)' : 'none',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                '&:hover': {
                  bgcolor: '#C74B30',
                  borderColor: '#C74B30',
                  color: '#FFFFFF',
                  transform: 'translateY(-1px)',
                  boxShadow: '0 6px 18px rgba(222, 90, 61, 0.45)'
                },
                '&.Mui-disabled': {
                  bgcolor: '#F8FAFC',
                  borderColor: '#E2E8F0',
                  color: '#94A3B8',
                  boxShadow: 'none'
                }
              }}
            >
              Cancel Selected KOT ({selectedIds.length})
            </Button>

            {/* Done Button */}
            <Button
              onClick={onClose}
              variant="contained"
              sx={{
                borderRadius: '12px',
                bgcolor: '#131E2C',
                color: '#FFFFFF',
                px: 3,
                py: 0.85,
                fontWeight: 800,
                fontSize: '0.8rem',
                textTransform: 'none',
                boxShadow: '0 2px 8px rgba(19,30,44,0.2)',
                '&:hover': { bgcolor: '#1E293B' }
              }}
            >
              Done
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Dedicated Modal Tab: Select & Cancel Items in KOT ── */}
      <Dialog
        open={Boolean(editOrderModal.open && editOrderModal.order)}
        onClose={() => setEditOrderModal({ open: false, order: null })}
        maxWidth="sm"
        fullWidth
        fullScreen={isMobile}
        slotProps={{
          backdrop: {
            sx: {
              backdropFilter: 'blur(8px)',
              bgcolor: 'rgba(15, 23, 42, 0.5)',
              transition: 'all 0.3s ease-in-out'
            }
          }
        }}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '24px',
            boxShadow: '0 24px 60px rgba(15,23,42,0.22)',
            overflow: 'hidden',
            p: 0
          }
        }}
      >
        {/* Modal Header */}
        <Box sx={{ p: { xs: 2, sm: 2.5 }, pb: 1.5, position: 'relative', borderBottom: '1px solid #F1ECE8' }}>
          <IconButton
            onClick={() => setEditOrderModal({ open: false, order: null })}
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
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                bgcolor: '#FFF1F2',
                border: '1px solid #FECDD3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#E11D48',
                flexShrink: 0
              }}
            >
              <EditRoundedIcon sx={{ fontSize: 20 }} />
            </Box>

            <Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="h6" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1.05rem', lineHeight: 1.2 }}>
                  Cancel KOT Items — {editOrderModal.order?.orderNo
                    ? `#${editOrderModal.order.orderNo.replace(/^#/, '')}`
                    : `#ORD-${tableName.replace(/\s+/g, '')}/${String(editOrderModal.order?.id || editOrderModal.order?._id || '').slice(-3).toUpperCase()}`}
                </Typography>
                <Box
                  sx={{
                    px: 0.85,
                    py: 0.15,
                    borderRadius: '6px',
                    bgcolor: '#FFF1F2',
                    border: '1px solid #FECDD3',
                    color: '#E11D48',
                    fontSize: '0.65rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}
                >
                  ITEM VOID
                </Box>
              </Stack>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, mt: 0.25, display: 'block' }}>
                Select items from this KOT to cancel and void from kitchen orders
              </Typography>
            </Box>
          </Stack>
        </Box>

        {/* Modal Items List */}
        <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, maxHeight: 380, overflowY: 'auto' }}>
          {(() => {
            const currentActiveItems = (editOrderModal.order?.items || []).filter((i) => i.status !== 'cancelled');
            const allSelected = currentActiveItems.length > 0 && currentActiveItems.every((item, idx) => {
              const itmId = item.id || item._id || item.itemId || item.cartKey || idx;
              return modalSelectedItemIds.includes(itmId);
            });

            return (
              <Stack spacing={1.5}>
                {/* Select All Toggle Bar */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.25,
                    px: 1.5,
                    borderRadius: '12px',
                    bgcolor: '#FAF8F6',
                    border: '1px solid #F1ECE8'
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 800, color: '#64748B' }}>
                    {currentActiveItems.length} Total Item(s) in this KOT
                  </Typography>

                  <Button
                    size="small"
                    onClick={() => {
                      if (allSelected) {
                        setModalSelectedItemIds([]);
                      } else {
                        const allIds = currentActiveItems.map((item, idx) => item.id || item._id || item.itemId || item.cartKey || idx);
                        setModalSelectedItemIds(allIds);
                      }
                    }}
                    sx={{
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      textTransform: 'none',
                      color: '#DE5A3D',
                      p: 0,
                      minWidth: 'auto',
                      '&:hover': { bgcolor: 'transparent', textDecoration: 'underline' }
                    }}
                  >
                    {allSelected ? 'Deselect All' : 'Select All Items'}
                  </Button>
                </Box>

                {/* Items */}
                <Stack spacing={1}>
                  {currentActiveItems.map((item, idx) => {
                    const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
                    const unitPrice = resolveItemUnitPrice(item, catalogItem);
                    const lineTotal = unitPrice * (item.quantity || 1);
                    const itemName = item.name || catalogItem?.name || 'Item';
                    const itmId = item.id || item._id || item.itemId || item.cartKey || idx;
                    const isItemSelected = modalSelectedItemIds.includes(itmId);

                    return (
                      <Box
                        key={item.cartKey || item.id || item._id || idx}
                        onClick={() => toggleSelectModalItem(itmId)}
                        sx={{
                          p: 1.5,
                          borderRadius: '14px',
                          cursor: 'pointer',
                          bgcolor: isItemSelected ? '#FFF1F2' : '#FFFFFF',
                          border: isItemSelected ? '1.5px solid #E11D48' : '1.2px solid #E2E8F0',
                          boxShadow: isItemSelected ? '0 4px 12px rgba(225, 29, 72, 0.1)' : '0 1px 3px rgba(0,0,0,0.02)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1.5,
                          transition: 'all 0.18s ease',
                          '&:hover': {
                            borderColor: '#E11D48',
                            bgcolor: isItemSelected ? '#FFF1F2' : '#FFF9F7',
                            transform: 'translateY(-1px)'
                          }
                        }}
                      >
                        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
                          <Checkbox
                            size="small"
                            checked={isItemSelected}
                            onChange={() => toggleSelectModalItem(itmId)}
                            onClick={(e) => e.stopPropagation()}
                            checkedIcon={<CheckCircleRoundedIcon sx={{ color: '#E11D48', fontSize: 22 }} />}
                            icon={<RadioButtonUncheckedRoundedIcon sx={{ color: '#CBD5E1', fontSize: 22 }} />}
                            sx={{ p: 0 }}
                          />

                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: isItemSelected ? '#E11D48' : '#131E2C', fontSize: '0.88rem' }} noWrap>
                              {item.quantity}x {itemName}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.72rem' }}>
                              Rate: ₹{formatCurrency(unitPrice)}
                            </Typography>
                          </Box>
                        </Stack>

                        <Typography variant="subtitle1" sx={{ fontWeight: 900, color: isItemSelected ? '#E11D48' : '#131E2C', fontSize: '0.92rem' }}>
                          ₹{formatCurrency(lineTotal)}
                        </Typography>
                      </Box>
                    );
                  })}
                </Stack>
              </Stack>
            );
          })()}
        </DialogContent>

        {/* Modal Footer */}
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #F1ECE8', justifyContent: 'space-between' }}>
          <Typography variant="caption" sx={{ fontWeight: 800, color: '#64748B' }}>
            {modalSelectedItemIds.length} item(s) selected
          </Typography>

          <Stack direction="row" spacing={1.5}>
            <Button
              onClick={() => setEditOrderModal({ open: false, order: null })}
              sx={{
                borderRadius: '10px',
                color: '#64748B',
                fontWeight: 700,
                textTransform: 'none'
              }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              disabled={modalSelectedItemIds.length === 0}
              onClick={() => setConfirmItemCancelOpen(true)}
              startIcon={<DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />}
              sx={{
                borderRadius: '12px',
                bgcolor: '#E11D48',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: '0.8rem',
                textTransform: 'none',
                px: 2.25,
                py: 0.75,
                boxShadow: modalSelectedItemIds.length > 0 ? '0 4px 14px rgba(225, 29, 72, 0.35)' : 'none',
                '&:hover': { bgcolor: '#BE123C' },
                '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8', boxShadow: 'none' }
              }}
            >
              Cancel Selected Items ({modalSelectedItemIds.length})
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Cancel KOT — Confirmation & Reason Prompt ── */}
      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '20px',
            p: 1,
            boxShadow: '0 24px 60px rgba(15,23,42,0.25)'
          }
        }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: '10px',
                bgcolor: '#FFF1F2',
                border: '1px solid #FECDD3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#E11D48'
              }}
            >
              <BlockRoundedIcon sx={{ fontSize: 18 }} />
            </Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1rem' }}>
              Confirm Cancel KOT
            </Typography>
          </Stack>
          <IconButton size="small" onClick={() => setConfirmOpen(false)}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Typography variant="body2" color="#64748B" sx={{ mb: 2, fontWeight: 500 }}>
            This will cancel <strong style={{ color: '#E11D48' }}>{selectedIds.length}</strong> KOT{selectedIds.length !== 1 ? 's' : ''}. This action will void the items from kitchen audit and cannot be undone.
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C', display: 'block', mb: 0.5 }}>
            Reason for Cancellation *
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={2}
            autoFocus
            placeholder="e.g. Customer changed mind, wrong table entry…"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '12px',
                bgcolor: '#F8FAFC',
                fontSize: '0.85rem'
              }
            }}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2, pt: 0 }}>
          <Button
            onClick={() => setConfirmOpen(false)}
            sx={{
              color: '#64748B',
              fontWeight: 700,
              textTransform: 'none',
              borderRadius: '10px'
            }}
          >
            Back
          </Button>
          <Button
            variant="contained"
            disabled={!remark.trim()}
            onClick={handleConfirmCancel}
            sx={{
              borderRadius: '10px',
              bgcolor: '#E11D48',
              color: '#FFFFFF',
              fontWeight: 800,
              textTransform: 'none',
              px: 2.5,
              '&:hover': { bgcolor: '#BE123C' },
              '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
            }}
          >
            Confirm Cancel
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Cancel Selected Items — Confirmation & Reason Prompt ── */}
      <Dialog
        open={confirmItemCancelOpen}
        onClose={() => setConfirmItemCancelOpen(false)}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '20px',
            p: 1,
            boxShadow: '0 24px 60px rgba(15,23,42,0.25)'
          }
        }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: '10px',
                bgcolor: '#FFF1F2',
                border: '1px solid #FECDD3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#E11D48'
              }}
            >
              <DeleteOutlineRoundedIcon sx={{ fontSize: 18 }} />
            </Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1rem' }}>
              Confirm Cancel Selected Items
            </Typography>
          </Stack>
          <IconButton size="small" onClick={() => setConfirmItemCancelOpen(false)}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Typography variant="body2" color="#64748B" sx={{ mb: 2, fontWeight: 500 }}>
            This will cancel <strong style={{ color: '#E11D48' }}>{modalSelectedItemIds.length}</strong> selected item(s) from this KOT. This action voids the items in kitchen audit.
          </Typography>
          <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C', display: 'block', mb: 0.5 }}>
            Reason for Cancellation *
          </Typography>
          <TextField
            fullWidth
            multiline
            minRows={2}
            autoFocus
            placeholder="e.g. Guest canceled item, duplicate entry…"
            value={itemCancelReason}
            onChange={(e) => setItemCancelReason(e.target.value)}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '12px',
                bgcolor: '#F8FAFC',
                fontSize: '0.85rem'
              }
            }}
          />
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2, pt: 0 }}>
          <Button
            onClick={() => setConfirmItemCancelOpen(false)}
            sx={{
              color: '#64748B',
              fontWeight: 700,
              textTransform: 'none',
              borderRadius: '10px'
            }}
          >
            Back
          </Button>
          <Button
            variant="contained"
            disabled={!itemCancelReason.trim()}
            onClick={handleConfirmSelectedItemsCancel}
            sx={{
              borderRadius: '10px',
              bgcolor: '#E11D48',
              color: '#FFFFFF',
              fontWeight: 800,
              textTransform: 'none',
              px: 2.5,
              '&:hover': { bgcolor: '#BE123C' },
              '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
            }}
          >
            Confirm Cancel Items
          </Button>
        </DialogActions>
      </Dialog>

      {/* Single Item Cancellation Dialog with audit reason & kitchen print notice */}
      {singleItemCancelState.open && (
        <CancelItemDialog
          open={singleItemCancelState.open}
          item={singleItemCancelState.item}
          onClose={() => setSingleItemCancelState({ open: false, item: null, orderId: null })}
          onConfirm={async (cancelReason, printNotice) => {
            if (onCancelSingleItem && singleItemCancelState.item && singleItemCancelState.orderId) {
              const itmId = singleItemCancelState.item.id || singleItemCancelState.item._id;
              try {
                await onCancelSingleItem(singleItemCancelState.orderId, itmId, cancelReason, { print: printNotice });
                setSnack({ open: true, msg: `Cancelled "${singleItemCancelState.item.name}" successfully`, severity: 'success' });
              } catch (err) {
                setSnack({ open: true, msg: err?.message || 'Failed to cancel item', severity: 'error' });
              }
            }
          }}
        />
      )}

      <Snackbar
        open={snack.open}
        autoHideDuration={2800}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setSnack((s) => ({ ...s, open: false }))}
          severity={snack.severity}
          variant="filled"
          sx={{ borderRadius: 2.5, fontWeight: 600, fontSize: 13 }}
        >
          {snack.msg}
        </Alert>
      </Snackbar>
    </>
  );
}

CancelKotDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  tableId: PropTypes.string,
  tableOrders: PropTypes.object.isRequired,
  menuItemsCatalog: PropTypes.array.isRequired,
  tables: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onConfirmCancel: PropTypes.func.isRequired,
  onCancelSingleItem: PropTypes.func
};

