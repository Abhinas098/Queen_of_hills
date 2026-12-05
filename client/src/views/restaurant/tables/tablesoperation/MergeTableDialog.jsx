import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CallMergeRoundedIcon from '@mui/icons-material/CallMergeRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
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

export default function MergeTableDialog({ open, onClose, selectedTable = null, mergeableTables = [], onMerge }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // Multi-select (Sinclairs point 36) — any number of tables can be merged into the selected one.
  const [targetIds, setTargetIds] = useState([]);
  const toggleTarget = (id) => setTargetIds((prev) => (prev.some((x) => String(x) === String(id)) ? prev.filter((x) => String(x) !== String(id)) : [...prev, id]));
  const [isMerging, setIsMerging] = useState(false);
  const [snack, setSnack] = useState({ open: false, msg: '', severity: 'success' });

  useEffect(() => {
    if (open) {
      setTargetIds([]);
      setIsMerging(false);
    }
  }, [open]);

  const handleClose = () => {
    setTargetIds([]);
    setIsMerging(false);
    onClose();
  };

  const showSnack = (msg, severity = 'success') => setSnack({ open: true, msg, severity });

  const handleConfirm = async () => {
    if (!targetIds.length || isMerging) return;
    setIsMerging(true);
    try {
      await onMerge(targetIds);
      handleClose();
    } catch (err) {
      showSnack(err?.message || 'Failed to merge tables', 'error');
    } finally {
      setIsMerging(false);
    }
  };

  const occupiedTables = (mergeableTables || []).filter((t) => t.status === 'Occupied');
  const otherTables = (mergeableTables || []).filter((t) => t.status !== 'Occupied');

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
              <CallMergeRoundedIcon sx={{ fontSize: 24 }} />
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
                MERGE BILL / TABLES
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 800, color: '#FFFFFF', fontSize: '1.05rem', lineHeight: 1.2 }}>
                Merge with Table {selectedTable?.name || ''}
              </Typography>
            </Box>
          </Stack>
        </Box>

        {/* ── Dialog Body ───────────────────────────────────────────── */}
        <DialogContent sx={{ p: { xs: 2, sm: 2.25 }, maxHeight: 460, overflowY: 'auto' }}>
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ color: '#64748B', fontSize: '0.82rem' }}>
              Select one or more occupied tables to combine orders and bill into{' '}
              <strong style={{ color: '#131E2C' }}>{selectedTable?.name || 'Table'}</strong>:
            </Typography>

            {/* Occupied Tables Section */}
            {occupiedTables.length > 0 && (
              <Box>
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
                  OCCUPIED TABLES (ACTIVE BILLS)
                </Typography>

                <Stack spacing={1}>
                  {occupiedTables.map((t) => {
                    const tId = t.id || t._id;
                    const isSel = targetIds.some((x) => String(x) === String(tId));
                    return (
                      <Card
                        key={tId}
                        elevation={0}
                        onClick={() => toggleTarget(tId)}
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

            {/* Other Tables if any */}
            {otherTables.length > 0 && (
              <Box sx={{ mt: 1 }}>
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
                  OTHER TABLES
                </Typography>

                <Stack spacing={1}>
                  {otherTables.map((t) => {
                    const tId = t.id || t._id;
                    const isSel = targetIds.some((x) => String(x) === String(tId));
                    return (
                      <Card
                        key={tId}
                        elevation={0}
                        onClick={() => toggleTarget(tId)}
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
                            label={t.status || 'Available'}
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

            {mergeableTables.length === 0 && (
              <Box sx={{ p: 4, textAlign: 'center', borderRadius: '16px', bgcolor: '#F8FAFC', border: '1.5px dashed #E2E8F0' }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#64748B' }}>
                  No other occupied tables available to merge right now.
                </Typography>
              </Box>
            )}
          </Stack>
        </DialogContent>

        {/* ── Dialog Footer ─────────────────────────────────────────── */}
        <DialogActions
          sx={{
            px: 3,
            py: 1.75,
            borderTop: '1px solid #F1ECE8',
            justifyContent: 'flex-end',
            gap: 1.5
          }}
        >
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
            disabled={!targetIds.length || isMerging}
            startIcon={<CallMergeRoundedIcon sx={{ fontSize: 18 }} />}
            onClick={handleConfirm}
            sx={{
              borderRadius: '12px',
              bgcolor: (targetIds.length && !isMerging) ? '#DE5A3D' : '#E2E8F0',
              color: (targetIds.length && !isMerging) ? '#FFFFFF' : '#94A3B8',
              px: 3,
              py: 0.85,
              fontWeight: 800,
              fontSize: '0.82rem',
              textTransform: 'none',
              boxShadow: (targetIds.length && !isMerging) ? '0 2px 8px rgba(222,90,61,0.25)' : 'none',
              '&:hover': { bgcolor: '#C8482D' },
              '&.Mui-disabled': { bgcolor: '#F1F5F9', color: '#94A3B8' }
            }}
          >
            {isMerging ? 'Merging…' : targetIds.length > 1 ? `Merge ${targetIds.length} Tables` : 'Merge Table'}
          </Button>
        </DialogActions>
      </Dialog>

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

MergeTableDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  selectedTable: PropTypes.object,
  mergeableTables: PropTypes.arrayOf(PropTypes.object),
  onMerge: PropTypes.func.isRequired,
};
