import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RadioButtonCheckedRoundedIcon from '@mui/icons-material/RadioButtonCheckedRounded';
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { formatCurrency, resolveItemUnitPrice } from '../utils';
import KotItemsEditor from './KotItemsEditor';
import TransferItemDialog from './TransferItemDialog';

export default function TransferKotDialog({
  open,
  onClose,
  selectedTable = null,
  existingOrders = [],
  transferableTables = [],
  menuItemsCatalog = [],
  onTransfer,
  onAddItemToOrder,
  onQuantityChangeForOrder,
  onTransferSingleItem
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [step, setStep] = useState('kot'); // 'kot' | 'table' | 'items'
  const [orderId, setOrderId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [transferItemTarget, setTransferItemTarget] = useState(null);
  const [snack, setSnack] = useState({ open: false, msg: '', severity: 'success' });
  const [isTransferring, setIsTransferring] = useState(false);

  const activeOrders = (existingOrders || []).filter((o) => (o.items || []).length > 0);

  useEffect(() => {
    if (open) {
      setStep('kot');
      setOrderId('');
      setTargetId('');
      setTransferItemTarget(null);
      setIsTransferring(false);
    }
  }, [open]);

  useEffect(() => {
    if (step === 'items' && orderId && !activeOrders.some((o) => (o.id || o._id) === orderId)) {
      setOrderId('');
      setStep('kot');
    }
  }, [activeOrders, step, orderId]);

  const handleClose = () => {
    setStep('kot');
    setOrderId('');
    setTargetId('');
    setTransferItemTarget(null);
    setIsTransferring(false);
    onClose();
  };

  const showSnack = (msg, severity = 'success') => setSnack({ open: true, msg, severity });

  const handleTransferSingleItem = async (targetTableId) => {
    try {
      await onTransferSingleItem(orderId, transferItemTarget.id || transferItemTarget._id, targetTableId);
      showSnack(`"${transferItemTarget.name}" transferred`, 'info');
    } catch (err) {
      showSnack(err?.message || 'Failed to transfer item', 'error');
      throw err;
    }
  };

  const handleTransfer = async () => {
    if (!targetId || isTransferring) return;
    setIsTransferring(true);
    try {
      await onTransfer(targetId, orderId || null);
    } catch (err) {
      showSnack(err?.message || 'Failed to transfer KOT', 'error');
    } finally {
      setIsTransferring(false);
    }
  };

  const selectedOrder = activeOrders.find((o) => (o.id || o._id) === orderId);
  const selectedOrderNo = selectedOrder?.orderNo
    ? selectedOrder.orderNo.replace(/^#/, '')
    : orderId
    ? `ORD-${selectedTable?.name?.replace(/\s+/g, '') || 'TBL'}/${String(orderId).slice(-3).toUpperCase()}`
    : '';

  const availableTables = (transferableTables || []).filter((t) => ['Available', 'Reserved'].includes(t.status));
  const occupiedTables = (transferableTables || []).filter((t) => t.status === 'Occupied');

  return (
    <>
      <Dialog
        open={open}
        onClose={handleClose}
        fullScreen={isMobile}
        fullWidth
        maxWidth="sm"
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
            borderRadius: isMobile ? 0 : '20px',
            boxShadow: '0 24px 60px rgba(15,23,42,0.18)',
            overflow: 'hidden',
            p: 0
          }
        }}
      >
        {/* ── Top Header ────────────────────────────────────────────── */}
        <Box
          sx={{
            p: { xs: 2, sm: 2.25 },
            background: 'linear-gradient(135deg, #DE5A3D 0%, #C8482D 100%)',
            color: '#FFFFFF',
            position: 'relative'
          }}
        >
          {/* Close Button */}
          <IconButton
            onClick={handleClose}
            size="small"
            sx={{
              position: 'absolute',
              top: 14,
              right: 14,
              width: 30,
              height: 30,
              borderRadius: '50%',
              bgcolor: 'rgba(255,255,255,0.18)',
              color: '#FFFFFF',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' }
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>

          <Stack direction="row" spacing={1.5} alignItems="center">
            {/* Icon Badge */}
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                bgcolor: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                flexShrink: 0
              }}
            >
              <TransferWithinAStationRoundedIcon sx={{ fontSize: 22 }} />
            </Box>

            <Box>
              <Typography
                variant="overline"
                sx={{
                  display: 'block',
                  color: 'rgba(255,255,255,0.85)',
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  lineHeight: 1.2
                }}
              >
                {step === 'kot' ? 'STEP 1 OF 2' : step === 'table' ? 'STEP 2 OF 2' : 'EDITING KOT'}
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 800, color: '#FFFFFF', fontSize: '1.05rem', lineHeight: 1.2 }}>
                {step === 'kot' ? 'Select KOT to Transfer' : step === 'table' ? 'Select Destination Table' : 'Edit KOT Items'}
              </Typography>
            </Box>
          </Stack>
        </Box>

        {/* ── Dialog Body ───────────────────────────────────────────── */}
        <DialogContent sx={{ p: { xs: 2, sm: 2.25 }, maxHeight: 460, overflowY: 'auto' }}>
          {/* ── STEP 1: KOT Selection ── */}
          {step === 'kot' && (
            <Stack spacing={1.75}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="body2" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.82rem' }}>
                  Choose which KOT from <strong style={{ color: '#131E2C' }}>{selectedTable?.name || 'Table'}</strong> to transfer:
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.2,
                    borderRadius: '12px',
                    bgcolor: '#FFF3EE',
                    border: '1px solid #FFD5C8',
                    color: '#DE5A3D',
                    fontSize: '0.68rem',
                    fontWeight: 800
                  }}
                >
                  {activeOrders.length} Active KOTs
                </Box>
              </Stack>

              {activeOrders.length > 0 ? (
                activeOrders.map((order) => {
                  const oid = order.id || order._id;
                  const isSelected = orderId === oid;
                  const orderDate = new Date(order.startedAt || order.createdAt || Date.now());
                  const timeStr = orderDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

                  const total = (order.items || []).reduce((s, item) => {
                    if (item.status === 'cancelled') return s;
                    const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                    return s + (resolveItemUnitPrice(item, cat)) * (item.quantity || 1);
                  }, 0);

                  const orderNoDisplay = order.orderNo
                    ? `#${order.orderNo.replace(/^#/, '')}`
                    : `#ORD-${selectedTable?.name?.replace(/\s+/g, '') || 'TBL'}/${String(oid).slice(-3).toUpperCase()}`;

                  return (
                    <Card
                      key={oid}
                      elevation={0}
                      onClick={() => setOrderId(isSelected ? '' : oid)}
                      sx={{
                        p: 2,
                        borderRadius: '16px',
                        border: isSelected ? '1.5px solid #DE5A3D' : '1.2px solid #E2E8F0',
                        bgcolor: isSelected ? '#FFF8F5' : '#FFFFFF',
                        boxShadow: isSelected ? '0 4px 14px rgba(222,90,61,0.12)' : '0 2px 8px rgba(0,0,0,0.02)',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        '&:hover': {
                          borderColor: '#DE5A3D',
                          boxShadow: '0 6px 16px rgba(222,90,61,0.08)'
                        }
                      }}
                    >
                      {/* Top Row */}
                      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          {isSelected ? (
                            <RadioButtonCheckedRoundedIcon sx={{ color: '#DE5A3D', fontSize: 20 }} />
                          ) : (
                            <RadioButtonUncheckedRoundedIcon sx={{ color: '#CBD5E1', fontSize: 20 }} />
                          )}
                          <Typography variant="subtitle1" sx={{ fontWeight: 900, color: '#131E2C', fontSize: '0.92rem' }}>
                            {orderNoDisplay}
                          </Typography>
                        </Stack>

                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.75rem' }}>
                            {timeStr}
                          </Typography>
                          <Typography variant="subtitle2" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.95rem' }}>
                            {formatCurrency(total)}
                          </Typography>
                          <IconButton
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrderId(oid);
                              setStep('items');
                            }}
                            sx={{
                              p: 0.5,
                              color: '#DE5A3D',
                              border: '1px solid #FFD5C8',
                              borderRadius: '8px',
                              bgcolor: '#FFF3EE',
                              '&:hover': { bgcolor: '#FFE5DC' }
                            }}
                          >
                            <EditRoundedIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </Stack>
                      </Stack>

                      {/* Items List */}
                      <Stack spacing={0.75} sx={{ pt: 1, borderTop: '1px dashed #E2E8F0' }}>
                        {(order.items || [])
                          .filter((item) => item.status !== 'cancelled')
                          .map((item, idx) => {
                            const cat = menuItemsCatalog.find((c) => c.id === item.itemId);
                            const unitPrice = resolveItemUnitPrice(item, cat);
                            const lineTotal = unitPrice * (item.quantity || 1);
                            const itemName = item.name || cat?.name || 'Item';

                            return (
                              <Stack key={item.cartKey || item.itemId || idx} direction="row" alignItems="center" justifyContent="space-between">
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <Box
                                    sx={{
                                      width: 20,
                                      height: 20,
                                      borderRadius: '6px',
                                      bgcolor: '#F8FAFC',
                                      border: '1px solid #E2E8F0',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      color: '#64748B'
                                    }}
                                  >
                                    {item.quantity || 1}
                                  </Box>
                                  <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', fontSize: '0.82rem' }}>
                                    {itemName}
                                  </Typography>
                                </Stack>
                                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.85rem' }}>
                                  {formatCurrency(lineTotal)}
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
                    No active KOTs found on this table.
                  </Typography>
                </Box>
              )}
            </Stack>
          )}

          {/* ── STEP 2: Target Table Selection (Screenshot 2 Match) ── */}
          {step === 'table' && (
            <Stack spacing={2}>
              <Typography variant="body2" sx={{ color: '#64748B', fontSize: '0.82rem' }}>
                Select where to send <strong style={{ color: '#131E2C' }}>{selectedOrderNo}</strong>
              </Typography>

              {/* Available Tables Section */}
              {availableTables.length > 0 && (
                <Box>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: '#16A34A',
                      letterSpacing: '0.06em',
                      fontSize: '0.75rem',
                      display: 'block',
                      mb: 1
                    }}
                  >
                    AVAILABLE TABLES
                  </Typography>

                  <Stack spacing={1}>
                    {availableTables.map((t) => {
                      const tId = t.id || t._id;
                      const isSel = String(targetId) === String(tId);
                      return (
                        <Card
                          key={tId}
                          elevation={0}
                          onClick={() => setTargetId(isSel ? '' : tId)}
                          sx={{
                            p: 1.5,
                            px: 2,
                            borderRadius: '14px',
                            border: isSel ? '2px solid #DE5A3D' : '1.5px solid #BBF7D0',
                            bgcolor: isSel ? '#FFF8F5' : '#F0FDF4',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            transition: 'all 0.15s ease',
                            '&:hover': {
                              borderColor: isSel ? '#DE5A3D' : '#86EFAC',
                              bgcolor: isSel ? '#FFF8F5' : '#DCFCE7'
                            }
                          }}
                        >
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.92rem', lineHeight: 1.2 }}>
                              {t.name}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500 }}>
                              {t.area || 'indoor'} · {t.seats || 2} seats
                            </Typography>
                          </Box>

                          <Stack direction="row" spacing={1} alignItems="center">
                            <Chip
                              label="Available"
                              size="small"
                              sx={{
                                height: 22,
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                bgcolor: '#DCFCE7',
                                color: '#15803D',
                                border: '1px solid #86EFAC',
                                borderRadius: '12px'
                              }}
                            />
                            {isSel && <CheckRoundedIcon sx={{ color: '#DE5A3D', fontSize: 20 }} />}
                          </Stack>
                        </Card>
                      );
                    })}
                  </Stack>
                </Box>
              )}

              {/* Occupied Tables Section */}
              {occupiedTables.length > 0 && (
                <Box sx={{ mt: 1 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: '#D97706',
                      letterSpacing: '0.06em',
                      fontSize: '0.75rem',
                      display: 'block',
                      mb: 1
                    }}
                  >
                    OCCUPIED TABLES (MERGE)
                  </Typography>

                  <Stack spacing={1}>
                    {occupiedTables.map((t) => {
                      const tId = t.id || t._id;
                      const isSel = String(targetId) === String(tId);
                      return (
                        <Card
                          key={tId}
                          elevation={0}
                          onClick={() => setTargetId(isSel ? '' : tId)}
                          sx={{
                            p: 1.5,
                            px: 2,
                            borderRadius: '14px',
                            border: isSel ? '2px solid #DE5A3D' : '1.5px solid #FED7AA',
                            bgcolor: isSel ? '#FFF8F5' : '#FFFBEB',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            transition: 'all 0.15s ease',
                            '&:hover': {
                              borderColor: isSel ? '#DE5A3D' : '#FDBA74',
                              bgcolor: isSel ? '#FFF8F5' : '#FEF3C7'
                            }
                          }}
                        >
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.92rem', lineHeight: 1.2 }}>
                              {t.name}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 500 }}>
                              {t.area || 'indoor'} · {t.seats || 2} seats
                            </Typography>
                          </Box>

                          <Stack direction="row" spacing={1} alignItems="center">
                            <Chip
                              label="Occupied"
                              size="small"
                              sx={{
                                height: 22,
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                bgcolor: '#FEF3C7',
                                color: '#B45309',
                                border: '1px solid #FCD34D',
                                borderRadius: '12px'
                              }}
                            />
                            {isSel && <CheckRoundedIcon sx={{ color: '#DE5A3D', fontSize: 20 }} />}
                          </Stack>
                        </Card>
                      );
                    })}
                  </Stack>
                </Box>
              )}
            </Stack>
          )}

          {/* ── STEP: Edit Items Detour ── */}
          {step === 'items' && (
            <KotItemsEditor
              order={activeOrders.find((o) => (o.id || o._id) === orderId)}
              menuItemsCatalog={menuItemsCatalog}
              onAddItem={(itemId) => onAddItemToOrder(orderId, itemId)}
              onQuantityChange={(cartKey, delta) => onQuantityChangeForOrder(orderId, cartKey, delta)}
              onTransferItem={(item) => setTransferItemTarget(item)}
            />
          )}
        </DialogContent>

        {/* ── Dialog Footer ─────────────────────────────────────────── */}
        <DialogActions
          sx={{
            px: 3,
            py: 1.75,
            borderTop: '1px solid #F1ECE8',
            justifyContent: step === 'table' ? 'flex-end' : 'flex-end',
            gap: 1.5
          }}
        >
          {step === 'kot' && (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Button
                onClick={handleClose}
                sx={{
                  color: '#64748B',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  textTransform: 'none',
                  borderRadius: '10px'
                }}
              >
                Cancel
              </Button>
              <Button
                variant="contained"
                disabled={!orderId}
                onClick={() => setStep('table')}
                sx={{
                  borderRadius: '12px',
                  bgcolor: '#DE5A3D',
                  color: '#FFFFFF',
                  px: 3,
                  py: 0.85,
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  textTransform: 'none',
                  boxShadow: '0 2px 8px rgba(222,90,61,0.25)',
                  '&:hover': { bgcolor: '#C8482D' },
                  '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
                }}
              >
                Next: Select Table
              </Button>
            </Stack>
          )}

          {step === 'items' && (
            <Button
              variant="contained"
              onClick={() => setStep('kot')}
              sx={{
                borderRadius: '12px',
                bgcolor: '#131E2C',
                color: '#FFFFFF',
                px: 3,
                py: 0.85,
                fontWeight: 800,
                fontSize: '0.82rem',
                textTransform: 'none',
                '&:hover': { bgcolor: '#1E293B' }
              }}
            >
              Done
            </Button>
          )}

          {step === 'table' && (
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Button
                onClick={() => {
                  setStep('kot');
                  setTargetId('');
                }}
                sx={{
                  color: '#64748B',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  textTransform: 'none',
                  borderRadius: '10px'
                }}
              >
                Back
              </Button>

              <Button
                variant="contained"
                disabled={!targetId || isTransferring}
                startIcon={<TransferWithinAStationRoundedIcon sx={{ fontSize: 18 }} />}
                onClick={handleTransfer}
                sx={{
                  borderRadius: '12px',
                  bgcolor: (targetId && !isTransferring) ? '#DE5A3D' : '#E2E8F0',
                  color: (targetId && !isTransferring) ? '#FFFFFF' : '#94A3B8',
                  px: 3,
                  py: 0.85,
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  textTransform: 'none',
                  boxShadow: (targetId && !isTransferring) ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
                  '&:hover': { bgcolor: '#C8482D' },
                  '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
                }}
              >
                {isTransferring ? 'Transferring…' : 'Transfer KOT'}
              </Button>
            </Stack>
          )}
        </DialogActions>
      </Dialog>

      {/* ── Transfer Single Item Modal ── */}
      <TransferItemDialog
        open={Boolean(transferItemTarget)}
        onClose={() => setTransferItemTarget(null)}
        item={transferItemTarget}
        selectedTable={selectedTable}
        transferableTables={transferableTables}
        onTransfer={async (targetTableId) => {
          await handleTransferSingleItem(targetTableId);
          setTransferItemTarget(null);
        }}
      />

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

TransferKotDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  selectedTable: PropTypes.object,
  existingOrders: PropTypes.array,
  transferableTables: PropTypes.arrayOf(PropTypes.object),
  menuItemsCatalog: PropTypes.array,
  onTransfer: PropTypes.func.isRequired,
  onAddItemToOrder: PropTypes.func.isRequired,
  onQuantityChangeForOrder: PropTypes.func.isRequired,
  onTransferSingleItem: PropTypes.func.isRequired
};
