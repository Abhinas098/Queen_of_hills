import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import useAuth from '../../../../hooks/useAuth';

import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { formatCurrency, resolveItemUnitPrice, happyHourFields } from '../utils';

export default function PrintKotDialog({
  open,
  tableId,
  tableOrders = {},
  menuItemsCatalog = [],
  printStationsCatalog = [],
  tables = [],
  onClose,
  onPrintSingle
}) {
  const { printConfig } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'pending' | 'served'

  const currentTable = tables.find((t) => String(t.id || t._id) === String(tableId));
  const tableName = currentTable?.name || `Table ${tableId || ''}`;

  // Single Item Cancel (2026-09-27 fix, agent.md §8) — a cancelled item was never collected and
  // must be ABSENT from a KOT reprint entirely, same rule already enforced everywhere else this
  // codebase reads order.items for billing/print (see RestaurantTablesPOSModule.jsx's
  // activeBillingItems). This dialog was the one place still counting cancelled items' quantity
  // toward "orders with items" and later toward the reprinted ticket + selected total.
  const nonCancelledItems = (order) => (order.items || []).filter((item) => item.status !== 'cancelled');
  const allOrders = (tableOrders[tableId] || []).filter((order) => nonCancelledItems(order).length > 0);

  useEffect(() => {
    if (!open) {
      setSelectedIds([]);
      setActiveFilter('all');
    } else {
      setActiveFilter('all');
      if (allOrders.length === 1) {
        const onlyOrderId = allOrders[0].id || allOrders[0]._id;
        setSelectedIds([onlyOrderId]);
      } else {
        setSelectedIds([]);
      }
    }
  }, [open, tableId]);

  // Keep selection in sync or auto-select if exactly 1 order
  useEffect(() => {
    if (open) {
      if (allOrders.length === 1) {
        const onlyOrderId = allOrders[0].id || allOrders[0]._id;
        setSelectedIds((prev) => (prev.length === 1 && prev[0] === onlyOrderId ? prev : [onlyOrderId]));
      } else {
        setSelectedIds((prev) => {
          const validIds = new Set(allOrders.map((o) => o.id || o._id));
          const next = prev.filter((id) => validIds.has(id));
          return next.length === prev.length ? prev : next;
        });
      }
    }
  }, [allOrders, open]);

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

  const getOrderTable = (order) => {
    const match = String(order.orderNo || '').match(/^ORD-([^/]+)\//);
    const code = match ? match[1].trim().toUpperCase() : null;
    if (code) {
      const found = tables.find(
        (t) => String(t.code || '').trim().toUpperCase() === code || String(t.name || '').trim().toUpperCase() === code
      );
      if (found) return found;
    }
    return currentTable || null;
  };

  const toggleSelectOrder = (orderId) => {
    setSelectedIds((prev) => (prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]));
  };

  const handlePrintOrders = (ordersToPrint) => {
    if (!ordersToPrint.length) return;

    if (ordersToPrint.length === 1) {
      const order = ordersToPrint[0];
      const formattedItems = nonCancelledItems(order).map((item) => {
        const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
        const price = resolveItemUnitPrice(item, catalogItem);
        return {
          itemId: item.itemId,
          name: catalogItem?.name || item.name || 'Unknown',
          quantity: item.quantity || 1,
          price,
          unitPrice: price,
          lineTotal: price * (item.quantity || 1),
          hsn: catalogItem?.hsn || item.hsn || '',
          category: catalogItem?.category || item.category || '',
          isOpenItem: !!item.isOpenItem,
          // UOM (2026-09-22 fix) — dropped here entirely, so a 200ml/400ml portion line lost its
          // unit on any KOT reprint from this dialog even though the live first-print (utils.js's
          // buildThermalReceiptHtml, already keyed off item.selectedUom)
          // shows it correctly. shortName also dropped for the same reason (kotShortNameEnabled
          // tenants lost their abbreviated name on reprint).
          selectedUom: item.selectedUom || '',
          uomFactor: item.uomFactor || 1,
          rateLabel: item.rateLabel || '',
          notes: item.notes || '',
          ...happyHourFields(item),
          shortName: catalogItem?.shortName || item.shortName || '',
          kotStation: item.isOpenItem
            ? (printStationsCatalog || []).find((s) => (s.id || s._id) === item.kotStation) || null
            : catalogItem?.kotStation || null
        };
      });
      onPrintSingle({ ...order, formattedItems, tableObj: getOrderTable(order) });
      onClose();
      return;
    }

    // Merge multiple orders into one printable ticket
    const mergedItems = [];
    ordersToPrint.forEach((ord) => {
      nonCancelledItems(ord).forEach((item) => {
        const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
        const price = resolveItemUnitPrice(item, catalogItem);
        mergedItems.push({
          itemId: item.itemId,
          name: catalogItem?.name || item.name || 'Unknown',
          quantity: item.quantity || 1,
          price,
          unitPrice: price,
          lineTotal: price * (item.quantity || 1),
          hsn: catalogItem?.hsn || item.hsn || '',
          category: catalogItem?.category || item.category || '',
          isOpenItem: !!item.isOpenItem,
          // UOM (2026-09-22 fix) — same gap as the single-order formatter above.
          selectedUom: item.selectedUom || '',
          uomFactor: item.uomFactor || 1,
          rateLabel: item.rateLabel || '',
          notes: item.notes || '',
          ...happyHourFields(item),
          shortName: catalogItem?.shortName || item.shortName || '',
          kotStation: item.isOpenItem
            ? (printStationsCatalog || []).find((s) => (s.id || s._id) === item.kotStation) || null
            : catalogItem?.kotStation || null
        });
      });
    });

    onPrintSingle({
      id: ordersToPrint[0].id || ordersToPrint[0]._id,
      orderNo: ordersToPrint.map((o) => o.orderNo || `KOT/${String(o.id || o._id).slice(-4)}`).join(', '),
      formattedItems: mergedItems,
      tableObj: getOrderTable(ordersToPrint[0])
    });
    onClose();
  };

  // Compute selected total
  const selectedOrders = allOrders.filter((o) => selectedIds.includes(o.id || o._id));
  const selectedTotal = selectedOrders.reduce((sum, ord) => {
    const cost = nonCancelledItems(ord).reduce((iSum, itm) => {
      const cItem = menuItemsCatalog.find((c) => c.id === itm.itemId);
      return iSum + (resolveItemUnitPrice(itm, cItem)) * (itm.quantity || 1);
    }, 0);
    return sum + cost;
  }, 0);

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
              bgcolor: '#FFF8E1',
              border: '1px solid #FFE082',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#D97706',
              flexShrink: 0
            }}
          >
            <LocalPrintshopRoundedIcon sx={{ fontSize: 22 }} />
          </Box>

          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h5" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '1.05rem', lineHeight: 1.2 }}>
                Print KOT — {tableName}
              </Typography>
              <Box
                sx={{
                  px: 0.85,
                  py: 0.15,
                  borderRadius: '6px',
                  bgcolor: '#FFF8E1',
                  border: '1px solid #FFE082',
                  color: '#D97706',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em'
                }}
              >
                PRINT MODE
              </Box>
            </Stack>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500, mt: 0.25, display: 'block' }}>
              Select specific KOTs to print or print the entire table orders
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
                  {/* Top Row: Checkbox + Ticket Number + Time + Status Pill */}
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

                  {/* Items List Inside Ticket */}
                  <Stack spacing={0.75} sx={{ pt: 1, borderTop: '1px dashed #F1ECE8' }}>
                    {nonCancelledItems(order).map((item, idx) => {
                      const catalogItem = menuItemsCatalog.find((c) => c.id === item.itemId);
                      const unitPrice = resolveItemUnitPrice(item, catalogItem);
                      const lineTotal = unitPrice * (item.quantity || 1);
                      const itemName = item.name || catalogItem?.name || 'Item';

                      return (
                        <Stack key={item.cartKey || item.itemId || idx} direction="row" alignItems="center" justifyContent="space-between">
                          <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', fontSize: '0.82rem' }}>
                            {item.quantity}{item.selectedUom || ''}x {itemName}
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
        <Typography variant="body2" sx={{ color: '#64748B', fontWeight: 700, fontSize: '0.8rem' }}>
          <Box component="span" sx={{ color: '#DE5A3D', fontWeight: 800 }}>
            {selectedIds.length} of {allOrders.length} Selected
          </Box>
          {selectedIds.length > 0 ? ` · Selected: ₹${formatCurrency(selectedTotal)}` : ''}
        </Typography>

        <Stack direction="row" spacing={1} alignItems="center">
          {/* Print Selected Button */}
          <Button
            onClick={() => handlePrintOrders(selectedOrders)}
            disabled={selectedIds.length === 0}
            variant="outlined"
            startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
            sx={{
              borderRadius: '12px',
              border: '1.2px solid #FFD5C8',
              bgcolor: '#FFF5F2',
              color: '#DE5A3D',
              px: 2,
              py: 0.75,
              fontWeight: 800,
              fontSize: '0.8rem',
              textTransform: 'none',
              '&:hover': { bgcolor: '#FFEADB', borderColor: '#FFBB99' },
              '&.Mui-disabled': { bgcolor: '#F8FAFC', borderColor: '#E2E8F0', color: '#94A3B8' }
            }}
          >
            Print Selected ({selectedIds.length})
          </Button>

          {/* Print All KOTs Button */}
          <Button
            onClick={() => handlePrintOrders(allOrders)}
            disabled={allOrders.length === 0}
            variant="contained"
            startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
            sx={{
              borderRadius: '12px',
              bgcolor: '#DE5A3D',
              color: '#FFFFFF',
              px: 2.25,
              py: 0.75,
              fontWeight: 800,
              fontSize: '0.8rem',
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(222,90,61,0.25)',
              '&:hover': { bgcolor: '#C8482D' },
              '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
            }}
          >
            Print All KOTs
          </Button>

          {/* Done Button */}
          <Button
            onClick={onClose}
            variant="contained"
            sx={{
              borderRadius: '12px',
              bgcolor: '#131E2C',
              color: '#FFFFFF',
              px: 2.5,
              py: 0.75,
              fontWeight: 800,
              fontSize: '0.8rem',
              textTransform: 'none',
              '&:hover': { bgcolor: '#1E293B' }
            }}
          >
            Done
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

PrintKotDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  tableId: PropTypes.string,
  tableOrders: PropTypes.object.isRequired,
  menuItemsCatalog: PropTypes.array.isRequired,
  printStationsCatalog: PropTypes.array,
  tables: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
  onPrintSingle: PropTypes.func.isRequired
};
