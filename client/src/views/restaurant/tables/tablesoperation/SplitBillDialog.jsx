import { halfRateSuffix } from '../restaurantTax';
import PropTypes from 'prop-types';
import GstinField from '../../../../ui-component/GstinField';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import ShoppingCartCheckoutRoundedIcon from '@mui/icons-material/ShoppingCartCheckoutRounded';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import SplitLegsEditor from './SplitLegsEditor';
import { splitLegsError } from '../splitLegs';

export default function SplitBillDialog({
  open,
  tableName = '',
  mode,
  billCount,
  splitBills,
  itemAssignments,
  normalizedSplitBills,
  activePeopleSplitBills,
  activeItemSplitBills,
  normalizedItemAssignments,
  peopleSplitRemaining,
  activeOrderTotal,
  activeBillingItems,
  activeTaxLabel,
  activeSplitGst,
  paidBillIndices,
  printedBillIndices,
  hasHotelModule = false,
  discountReasonMandatory = false,
  cardUpiDetailsMandatory = false,
  hotelBookings = [],
  loadingHotelBookings = false,
  onClose,
  onModeChange,
  onBillCountChange,
  onBillCountBlur,
  onUpdateSplitBill,
  onUpdateItemAssignment,
  onPrintAllSplitBills,
  onReprintSplitBills,
  onMarkSplitBillPaid,
  onCompleteOrder,
  getSplitItemKey,
  formatCurrency
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  // "Paid" here means "confirmed/locked in" — includes BTC-confirmed bills (settle later), not
  // literally cash-in-hand for every bill. Matches this dialog's existing paidBillIndices Set,
  // which already served that same broader meaning before Settle Later existed.
  const allBillsPaid = normalizedSplitBills.length > 0 && paidBillIndices.size >= normalizedSplitBills.length;
  // Print All (2026-08-10) — only counts bills not yet printed (a paid bill was already printed
  // as part of being confirmed).
  const hasUnprintedBills = normalizedSplitBills.some((_, index) => !printedBillIndices.has(index) && !paidBillIndices.has(index));
  // Reprint (2026-08-14) — once a bill is printed, its individual print action is gone (removed
  // in favor of Print All only), so this is the only way left to redo the same bills as a PDF
  // without re-drawing bill numbers. Any bill that's been printed or paid is reprintable.
  const hasPrintedBills = normalizedSplitBills.some((_, index) => printedBillIndices.has(index) || paidBillIndices.has(index));
  const billCountNum = normalizedSplitBills.length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={billCountNum === 1 ? 'sm' : 'lg'}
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
          p: 0,
          width: '100%',
          maxWidth: billCountNum === 1 ? 520 : 1200,
          transition: 'all 0.3s ease-in-out'
        }
      }}
    >
      {/* ── Top Header ────────────────────────────────────────────── */}
      <Box sx={{ p: { xs: 2, sm: 2.5 }, pb: 1.5, position: 'relative', borderBottom: '1px solid #F1ECE8' }}>
        {/* Close & Reprint Actions */}
        <Stack direction="row" spacing={1} alignItems="center" sx={{ position: 'absolute', top: 18, right: 18 }}>
          {hasPrintedBills && (
            <Button
              size="small"
              startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={onReprintSplitBills}
              sx={{
                fontWeight: 800,
                fontSize: '0.78rem',
                textTransform: 'none',
                color: '#64748B',
                borderRadius: '10px',
                bgcolor: '#F8FAFC',
                border: '1.2px solid #E2E8F0',
                '&:hover': { bgcolor: '#F1F5F9', color: '#131E2C' }
              }}
            >
              Reprint
            </Button>
          )}
          <IconButton
            size="small"
            onClick={onClose}
            sx={{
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
        </Stack>

        <Stack direction="row" spacing={1.5} alignItems="center">
          {/* Icon Badge */}
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: '14px',
              bgcolor: '#FFF3EE',
              border: '1px solid #FFD5C8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#DE5A3D',
              flexShrink: 0
            }}
          >
            <CallSplitRoundedIcon sx={{ fontSize: 22, transform: 'rotate(180deg)' }} />
          </Box>

          <Box>
            <Typography variant="h4" sx={{ fontWeight: 900, color: '#131E2C', fontSize: '1.15rem', lineHeight: 1.2 }}>
              Split Bill
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, mt: 0.25, display: 'block', fontSize: '0.75rem' }}>
              {tableName ? `Table ${tableName} — ` : ''}Multi-guest settlement
            </Typography>
          </Box>
        </Stack>
      </Box>

      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, pt: 2 }}>
        <Stack spacing={2}>
          {/* ── Mode Switcher Pills (Matching Screenshot) ── */}
          <Box
            sx={{
              p: '5px',
              borderRadius: '16px',
              bgcolor: '#FAF6F4',
              border: '1px solid #F1ECE8',
              display: 'flex',
              gap: 1
            }}
          >
            <Button
              fullWidth
              onClick={() => onModeChange('people')}
              startIcon={<GroupsRoundedIcon sx={{ fontSize: 18 }} />}
              sx={{
                py: 0.9,
                borderRadius: '12px',
                fontWeight: 800,
                fontSize: '0.84rem',
                textTransform: 'none',
                boxShadow: mode === 'people' ? '0 4px 12px rgba(222,90,61,0.25)' : 'none',
                bgcolor: mode === 'people' ? '#DE5A3D' : 'transparent',
                color: mode === 'people' ? '#FFFFFF' : '#64748B',
                '&:hover': {
                  bgcolor: mode === 'people' ? '#C8482D' : 'rgba(0,0,0,0.03)',
                  color: mode === 'people' ? '#FFFFFF' : '#131E2C'
                }
              }}
            >
              By People
            </Button>

            <Button
              fullWidth
              onClick={() => onModeChange('items')}
              startIcon={<EditNoteRoundedIcon sx={{ fontSize: 18 }} />}
              sx={{
                py: 0.9,
                borderRadius: '12px',
                fontWeight: 800,
                fontSize: '0.84rem',
                textTransform: 'none',
                boxShadow: mode === 'items' ? '0 4px 12px rgba(222,90,61,0.25)' : 'none',
                bgcolor: mode === 'items' ? '#DE5A3D' : 'transparent',
                color: mode === 'items' ? '#FFFFFF' : '#64748B',
                '&:hover': {
                  bgcolor: mode === 'items' ? '#C8482D' : 'rgba(0,0,0,0.03)',
                  color: mode === 'items' ? '#FFFFFF' : '#131E2C'
                }
              }}
            >
              By Items
            </Button>
          </Box>

          {mode === 'people' ? (
            <Stack spacing={2}>
              {/* ── Equal Split Banner (Matching Screenshot) ── */}
              <Box
                sx={{
                  p: 2,
                  px: 2.25,
                  borderRadius: '18px',
                  bgcolor: '#FAF6F4',
                  border: '1.2px solid #F1ECE8'
                }}
              >
                <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.92rem', lineHeight: 1.3 }}>
                      Equal split by people
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.76rem', mt: 0.25, display: 'block' }}>
                      Separate bills for one table when 2, 3 or more guests want to pay equal amounts.
                    </Typography>
                  </Box>

                  {/* Number of bills stepper card (Matching Screenshot 2) */}
                  <Box
                    sx={{
                      p: '6px 10px',
                      borderRadius: '16px',
                      bgcolor: '#FFFFFF',
                      border: '1.2px solid #F1ECE8',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5
                    }}
                  >
                    <IconButton
                      size="small"
                      onClick={() => onBillCountChange({ target: { value: Math.max(1, (billCount ?? 1) - 1) } })}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '10px',
                        bgcolor: '#FFFFFF',
                        border: '1.2px solid #E2E8F0',
                        color: '#131E2C',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                        '&:hover': { bgcolor: '#F8FAFC' }
                      }}
                    >
                      <RemoveRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>

                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: '1.1rem',
                        color: '#131E2C',
                        minWidth: 20,
                        textAlign: 'center'
                      }}
                    >
                      {billCount ?? 1}
                    </Typography>

                    <IconButton
                      size="small"
                      onClick={() => onBillCountChange({ target: { value: Math.min(20, (billCount ?? 1) + 1) } })}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '10px',
                        bgcolor: '#DE5A3D',
                        color: '#FFFFFF',
                        boxShadow: '0 2px 6px rgba(222,90,61,0.25)',
                        '&:hover': { bgcolor: '#C8482D' }
                      }}
                    >
                      <AddRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Box>
                </Stack>
              </Box>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: billCountNum === 1 ? '1fr' : 'repeat(2, 1fr)'
                  },
                  gap: 2,
                  width: '100%'
                }}
              >
                {normalizedSplitBills.map((bill, index) => {
                  const summaryBill = activePeopleSplitBills[index];
                  const isPaid = paidBillIndices.has(index);
                  const isPrinted = printedBillIndices.has(index);
                  const isOddLast = (billCountNum === 3 && index === 2) || (billCountNum === 5 && index === 4);
                  return (
                    <Box
                      key={summaryBill.id}
                      sx={{
                        width: '100%',
                        ...(isOddLast && {
                          gridColumn: { sm: '1 / -1' },
                          maxWidth: { sm: 460 },
                          mx: { sm: 'auto' }
                        })
                      }}
                    >
                      <Box
                        sx={{
                          p: 2,
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          borderRadius: '16px',
                          border: isPaid
                            ? '1.5px solid #16A34A'
                            : isPrinted
                            ? '1.5px solid #DE5A3D'
                            : '1.2px solid #F1ECE8',
                          bgcolor: isPaid
                            ? 'rgba(22,163,74,0.03)'
                            : isPrinted
                            ? '#FFF8F5'
                            : '#FFFFFF',
                          boxShadow: '0 2px 10px rgba(0,0,0,0.02)'
                        }}
                      >
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 1.5 }}>
                        <TextField
                          size="small"
                          label="Customer / Biller name"
                          value={bill.custName || ''}
                          onChange={(event) => onUpdateSplitBill(index, { custName: event.target.value })}
                          sx={{
                            flex: 1,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        />
                        <FormControl
                          size="small"
                          sx={{
                            minWidth: { xs: '100%', sm: 170 },
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        >
                          <InputLabel>Bill Type</InputLabel>
                          <Select
                            label="Bill Type"
                            value={bill.type}
                            onChange={(event) => onUpdateSplitBill(index, { type: event.target.value })}
                          >
                            <MenuItem value="individual">Individual</MenuItem>
                            <MenuItem value="company">Company</MenuItem>
                          </Select>
                        </FormControl>
                      </Stack>

                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 1.5 }}>
                        <TextField
                          size="small"
                          type="number"
                          label="Subtotal for this bill"
                          value={bill.subtotal}
                          onChange={(event) => onUpdateSplitBill(index, { subtotal: event.target.value })}
                          inputProps={{ min: 0, step: '0.01' }}
                          sx={{
                            flex: 1,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        />
                        <FormControlLabel
                          control={
                            <Switch
                              checked={bill.includeTax}
                              onChange={(event) => onUpdateSplitBill(index, { includeTax: event.target.checked })}
                              sx={{
                                '& .MuiSwitch-switchBase.Mui-checked': {
                                  color: '#DE5A3D'
                                },
                                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                  backgroundColor: '#DE5A3D'
                                }
                              }}
                              disabled={isPrinted}
                            />
                          }
                          label={
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#131E2C' }}>
                              {bill.includeTax && activeSplitGst ? 'CGST & SGST included' : bill.includeTax && activeTaxLabel ? `${activeTaxLabel} included` : 'No Tax'}
                            </Typography>
                          }
                          sx={{ m: 0, alignSelf: 'center' }}
                        />
                      </Stack>

                      <Stack direction="row" spacing={1.25} sx={{ mb: 1.5 }} alignItems="center">
                        <TextField
                          size="small"
                          type="number"
                          label="Discount"
                          value={bill.discountPercent || ''}
                          onChange={(event) => onUpdateSplitBill(index, { discountPercent: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })}
                          inputProps={{ min: 0, max: 100, step: '1' }}
                          InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                          sx={{
                            width: 120,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        />
                      </Stack>
                      {bill.discountPercent > 0 && (
                        <TextField
                          size="small"
                          fullWidth
                          label={discountReasonMandatory ? 'Discount reason *' : 'Discount reason'}
                          value={bill.discountReason || ''}
                          onChange={(event) => onUpdateSplitBill(index, { discountReason: event.target.value })}
                          error={discountReasonMandatory && !isPrinted && !bill.discountReason?.trim()}
                          disabled={isPrinted}
                          sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                        />
                      )}

                      {bill.type === 'company' && (
                        <Stack spacing={1.25} sx={{ mb: 1.5 }}>
                          <TextField
                            size="small"
                            label="Company name *"
                            value={bill.companyName}
                            onChange={(event) => onUpdateSplitBill(index, { companyName: event.target.value })}
                            disabled={isPrinted}
                            error={!bill.companyName.trim() && !isPrinted}
                            helperText={!bill.companyName.trim() && !isPrinted ? 'Required for company bill' : ''}
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                          />
                          <GstinField
                            fullWidth
                            label="GSTIN *"
                            value={bill.gstin}
                            onChange={(event) => onUpdateSplitBill(index, { gstin: event.target.value })}
                            onAutoFill={(data) => onUpdateSplitBill(index, {
                              companyName: data.tradeName || data.legalName || bill.companyName,
                              billingAddress: data.address || bill.billingAddress,
                              billingState: data.state || bill.billingState,
                              billingStateCode: data.stateCode || bill.billingStateCode,
                              billingPincode: data.pincode || bill.billingPincode
                            })}
                            disabled={isPrinted}
                            required={!isPrinted}
                          />
                          <TextField
                            size="small"
                            label="Billing address"
                            multiline
                            minRows={2}
                            value={bill.billingAddress}
                            onChange={(event) => onUpdateSplitBill(index, { billingAddress: event.target.value })}
                            disabled={isPrinted}
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                          />
                          <Stack direction="row" spacing={1.25}>
                            <TextField
                              size="small"
                              fullWidth
                              label="State"
                              value={bill.billingState || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingState: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                            <TextField
                              size="small"
                              fullWidth
                              label="State Code"
                              value={bill.billingStateCode || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingStateCode: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                            <TextField
                              size="small"
                              fullWidth
                              label="PIN Code"
                              value={bill.billingPincode || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingPincode: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                          </Stack>
                        </Stack>
                      )}

                      <Box sx={{ p: 1.5, borderRadius: '12px', bgcolor: '#F8FAFC', border: '1px solid #F1ECE8', mb: 1.25, mt: 1.5 }}>
                        <Stack spacing={0.6}>
                          <Stack direction="row" justifyContent="space-between">
                            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Subtotal</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency(summaryBill.subtotal)}</Typography>
                          </Stack>
                          {summaryBill.discountAmt > 0 && (
                            <Stack direction="row" justifyContent="space-between">
                              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Discount ({bill.discountPercent}%)</Typography>
                              <Typography variant="caption" sx={{ fontWeight: 700, color: '#16A34A' }}>
                                −{formatCurrency(summaryBill.discountAmt)}
                              </Typography>
                            </Stack>
                          )}
                          {activeSplitGst ? (
                            <>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>CGST{halfRateSuffix(activeTaxLabel)}</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency((summaryBill.tax || 0) / 2)}</Typography>
                              </Stack>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>SGST{halfRateSuffix(activeTaxLabel)}</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency((summaryBill.tax || 0) / 2)}</Typography>
                              </Stack>
                            </>
                          ) : (summaryBill.tax || 0) > 0 ? (
                            <Stack direction="row" justifyContent="space-between">
                              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>{activeTaxLabel}</Typography>
                              <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency(summaryBill.tax)}</Typography>
                            </Stack>
                          ) : null}
                          <Stack direction="row" justifyContent="space-between" sx={{ pt: 0.5, borderTop: '1px dashed #E2E8F0' }}>
                            <Typography variant="caption" sx={{ color: '#131E2C', fontWeight: 800 }}>Grand Total</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.85rem' }}>{formatCurrency(summaryBill.grandTotal)}</Typography>
                          </Stack>
                          {Math.abs(summaryBill.roundOff || 0) >= 0.005 && (
                            <>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Round Off</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>
                                  {summaryBill.roundOff > 0 ? '+' : ''}{formatCurrency(summaryBill.roundOff)}
                                </Typography>
                              </Stack>
                              <Stack direction="row" justifyContent="space-between" sx={{ pt: 0.5, borderTop: '1px dashed #E2E8F0' }}>
                                <Typography variant="caption" sx={{ color: '#131E2C', fontWeight: 800 }}>Net Payable</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.85rem' }}>{formatCurrency(summaryBill.grandTotalRounded)}</Typography>
                              </Stack>
                            </>
                          )}
                        </Stack>
                      </Box>

                      <Stack direction="row" spacing={1} sx={{ mt: 1 }} alignItems="center" flexWrap="wrap" useFlexGap>
                        {isPaid ? (
                          // Settle Later (2026-08-10, extended 2026-08-11 for HO Advance) — a
                          // BTC/HO-Advance-tagged split bill is confirmed/locked in, not literally
                          // paid; distinct chip so staff don't read it as cash collected. Still
                          // saved into paidBillIndices (this dialog's own "ready to include in
                          // final checkout" set — not a literal cash-received flag) so Complete
                          // Order & Checkout can proceed once every bill is paid or confirmed-deferred.
                          bill.paymentMethod === 'btc' ? (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label="BTC — Settle Later"
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(217,119,6,0.12)', color: '#D97706', '& .MuiChip-icon': { color: '#D97706' } }}
                            />
                          ) : bill.paymentMethod === 'room' ? (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label={`Posted to Room${bill.hotelRoomNumber ? ` ${bill.hotelRoomNumber}` : ''} — Settle at Checkout`}
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(21,101,192,0.12)', color: '#1565c0', '& .MuiChip-icon': { color: '#1565c0' } }}
                            />
                          ) : (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label="Paid"
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(22,163,74,0.12)', color: '#16A34A', '& .MuiChip-icon': { color: '#16A34A' } }}
                            />
                          )
                        ) : !isPrinted ? (
                          <Typography variant="caption" sx={{ fontStyle: 'italic', color: '#94A3B8', fontWeight: 600 }}>
                            Use &quot;Print All&quot; below to print this bill
                          </Typography>
                        ) : (
                          <Stack spacing={1} sx={{ width: '100%' }}>
                            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                              <ToggleButtonGroup
                                size="small"
                                exclusive
                                value={bill.paymentMethod || 'cash'}
                                onChange={(_, val) => { if (val) onUpdateSplitBill(index, { paymentMethod: val }); }}
                                sx={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 0.75,
                                  border: 'none',
                                  '& .MuiToggleButtonGroup-grouped': {
                                    border: '1.2px solid #E2E8F0 !important',
                                    borderRadius: '8px !important',
                                    mx: 0,
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    fontSize: 12,
                                    px: 1.25,
                                    py: 0.5,
                                    color: '#64748B',
                                    '&.Mui-selected': {
                                      bgcolor: '#FFF3EE',
                                      color: '#DE5A3D',
                                      borderColor: '#FFD5C8 !important',
                                      '&:hover': { bgcolor: '#FFE7DE' }
                                    }
                                  }
                                }}
                              >
                                <ToggleButton value="cash">Cash</ToggleButton>
                                <ToggleButton value="card">Card</ToggleButton>
                                <ToggleButton value="upi">UPI</ToggleButton>
                                <ToggleButton value="split">Split Payment</ToggleButton>
                                <ToggleButton value="check">Cheque</ToggleButton>
                                <ToggleButton value="banktransfer">Bank Transfer</ToggleButton>
                                <ToggleButton value="btc">BTC</ToggleButton>
                                <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                                {hasHotelModule && <ToggleButton value="room">Post to Room</ToggleButton>}
                              </ToggleButtonGroup>
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<CheckCircleRoundedIcon />}
                                onClick={() => onMarkSplitBillPaid(index)}
                                disabled={
                                  (bill.paymentMethod === 'btc' && (!bill.custName?.trim() || !bill.customerPhone?.trim()
                                    || (bill.type === 'company' && (!bill.companyName?.trim() || !bill.gstin?.trim()))))
                                  || (bill.paymentMethod === 'room' && !bill.hotelBookingId)
                                  || (cardUpiDetailsMandatory && ((bill.paymentMethod === 'card' && !bill.cardNo?.trim())
                                    || (bill.paymentMethod === 'upi' && !bill.upiTransactionId?.trim())))
                                  || (bill.paymentMethod === 'split' && !!splitLegsError(bill.splitPayments, summaryBill.grandTotalRounded, cardUpiDetailsMandatory))
                                }
                                sx={{
                                  fontWeight: 800,
                                  textTransform: 'none',
                                  borderRadius: '10px',
                                  bgcolor: bill.paymentMethod === 'btc' ? '#D97706' : bill.paymentMethod === 'room' ? '#0284C7' : '#16A34A',
                                  '&:hover': {
                                    bgcolor: bill.paymentMethod === 'btc' ? '#B45309' : bill.paymentMethod === 'room' ? '#0369A1' : '#15803D'
                                  }
                                }}
                              >
                                {bill.paymentMethod === 'btc' ? 'Confirm BTC (Due)' : bill.paymentMethod === 'room' ? 'Post to Room' : 'Mark as Paid'}
                              </Button>
                            </Stack>
                            {bill.paymentMethod === 'split' && (
                              <SplitLegsEditor
                                legs={bill.splitPayments}
                                total={summaryBill.grandTotalRounded}
                                detailsMandatory={cardUpiDetailsMandatory}
                                onChange={(splitPayments) => onUpdateSplitBill(index, { splitPayments })}
                              />
                            )}
                            {bill.paymentMethod === 'btc' && (
                              <Stack spacing={1.25} sx={{ p: 1.5, borderRadius: '12px', bgcolor: 'rgba(217,119,6,0.06)', border: '1px solid rgba(217,119,6,0.25)' }}>
                                <Typography variant="caption" sx={{ fontWeight: 800, color: '#B45309' }}>BTC customer details</Typography>
                                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                                  <TextField size="small" fullWidth label="Customer Name *"
                                    value={bill.custName || ''} onChange={(e) => onUpdateSplitBill(index, { custName: e.target.value })}
                                    error={!bill.custName?.trim()}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                  <TextField size="small" fullWidth label="Phone Number *"
                                    value={bill.customerPhone || ''} onChange={(e) => onUpdateSplitBill(index, { customerPhone: e.target.value })}
                                    error={!bill.customerPhone?.trim()}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                </Stack>
                                <TextField size="small" fullWidth label="Address" multiline minRows={2}
                                  value={bill.billingAddress || ''} onChange={(e) => onUpdateSplitBill(index, { billingAddress: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                <FormControlLabel
                                  sx={{ m: 0 }}
                                  control={<Switch checked={bill.type === 'company'} onChange={(e) => onUpdateSplitBill(index, { type: e.target.checked ? 'company' : 'individual' })} />}
                                  label={<Typography sx={{ fontSize: '0.82rem', fontWeight: 700 }}>GST Bill (Company)</Typography>}
                                />
                                {bill.type === 'company' && (
                                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                                    <TextField size="small" fullWidth label="Company name *"
                                      value={bill.companyName || ''} onChange={(e) => onUpdateSplitBill(index, { companyName: e.target.value })}
                                      error={!bill.companyName?.trim()}
                                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                    <GstinField fullWidth label="GSTIN *"
                                      value={bill.gstin || ''}
                                      onChange={(e) => onUpdateSplitBill(index, { gstin: e.target.value })}
                                      onAutoFill={(data) => onUpdateSplitBill(index, {
                                        companyName: data.tradeName || data.legalName || bill.companyName,
                                        billingAddress: data.address || bill.billingAddress,
                                        billingState: data.state || bill.billingState,
                                        billingStateCode: data.stateCode || bill.billingStateCode,
                                        billingPincode: data.pincode || bill.billingPincode
                                      })}
                                      required />
                                  </Stack>
                                )}
                              </Stack>
                            )}
                            {bill.paymentMethod === 'check' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label="Cheque No."
                                  value={bill.chequeNo} onChange={(e) => onUpdateSplitBill(index, { chequeNo: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth type="date" label="Cheque Date" InputLabelProps={{ shrink: true }}
                                  value={bill.chequeDate} onChange={(e) => onUpdateSplitBill(index, { chequeDate: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="Bank Name"
                                  value={bill.chequeBankName} onChange={(e) => onUpdateSplitBill(index, { chequeBankName: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'banktransfer' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label="Bank Name"
                                  value={bill.bankTransferBankName} onChange={(e) => onUpdateSplitBill(index, { bankTransferBankName: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="UTR ID"
                                  value={bill.bankTransferUtrId} onChange={(e) => onUpdateSplitBill(index, { bankTransferUtrId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'upi' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}
                                  error={cardUpiDetailsMandatory && !bill.upiTransactionId?.trim()}
                                  value={bill.upiTransactionId} onChange={(e) => onUpdateSplitBill(index, { upiTransactionId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="Payment App"
                                  value={bill.upiApp} onChange={(e) => onUpdateSplitBill(index, { upiApp: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'card' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No.'}
                                  error={cardUpiDetailsMandatory && !bill.cardNo?.trim()}
                                  value={bill.cardNo} onChange={(e) => onUpdateSplitBill(index, { cardNo: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="UTR ID"
                                  value={bill.cardUtrId} onChange={(e) => onUpdateSplitBill(index, { cardUtrId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'room' && (
                              <Autocomplete
                                size="small"
                                options={hotelBookings}
                                loading={loadingHotelBookings}
                                getOptionLabel={(b) => `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`}
                                isOptionEqualToValue={(opt, val) => opt._id === val._id}
                                value={hotelBookings.find((b) => (b.bookingId || b._id) === bill.hotelBookingId) || null}
                                onChange={(_, val) => onUpdateSplitBill(index, {
                                  hotelBookingId: val?.bookingId || val?._id || '',
                                  hotelRoomNumber: val?.room?.roomNumber || '',
                                  hotelGuestName: val?.guestName || '',
                                })}
                                noOptionsText="No checked-in guests found"
                                renderInput={(params) => (
                                  <TextField
                                    {...params}
                                    label="Hotel Room *"
                                    placeholder="Search by room number or guest name…"
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }}
                                    InputProps={{
                                      ...params.InputProps,
                                      endAdornment: (
                                        <>
                                          {loadingHotelBookings ? <CircularProgress size={14} /> : null}
                                          {params.InputProps.endAdornment}
                                        </>
                                      ),
                                    }}
                                  />
                                )}
                              />
                            )}
                          </Stack>
                        )}
                      </Stack>
                    </Box>
                  </Box>
                );
              })}
            </Box>

              {/* Summary box matching screenshot (Table subtotal & Remaining to allocate) */}
              <Box
                sx={{
                  p: 2,
                  px: 2.25,
                  borderRadius: '16px',
                  bgcolor: peopleSplitRemaining < 0 ? 'rgba(220,38,38,0.04)' : '#F4F8FD',
                  border: peopleSplitRemaining < 0 ? '1.2px solid rgba(220,38,38,0.2)' : '1.2px solid #E0EDFB'
                }}
              >
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between">
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, fontSize: '0.78rem', display: 'block', mb: 0.25 }}>
                      Table subtotal
                    </Typography>
                    <Typography sx={{ fontWeight: 900, color: '#131E2C', fontSize: '1.2rem', lineHeight: 1.2 }}>
                      {formatCurrency(activeOrderTotal)}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, fontSize: '0.78rem', display: 'block', mb: 0.25 }}>
                      Remaining to allocate
                    </Typography>
                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: '1.2rem',
                        lineHeight: 1.2,
                        color: peopleSplitRemaining < 0 ? '#DC2626' : peopleSplitRemaining === 0 ? '#16A34A' : '#DE5A3D'
                      }}
                    >
                      {formatCurrency(peopleSplitRemaining)}
                    </Typography>
                  </Box>
                </Stack>
                {peopleSplitRemaining < 0 && (
                  <Typography variant="caption" sx={{ color: '#DC2626', fontWeight: 700, mt: 1, display: 'block' }}>
                    Over-allocated by {formatCurrency(Math.abs(peopleSplitRemaining))} — reduce bill amounts before printing.
                  </Typography>
                )}
              </Box>
            </Stack>
          ) : (
            <Stack spacing={2}>
              {/* ── Manual Item-Wise Split Banner (Matching Screenshot) ── */}
              <Box
                sx={{
                  p: 2,
                  px: 2.25,
                  borderRadius: '18px',
                  bgcolor: '#FAF6F4',
                  border: '1.2px solid #F1ECE8'
                }}
              >
                <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#131E2C', fontSize: '0.92rem', lineHeight: 1.3 }}>
                      Manual item-wise split
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.76rem', mt: 0.25, display: 'block' }}>
                      Choose which bill pays each item, then set that bill as individual or company with GST on or off.
                    </Typography>
                  </Box>

                  {/* Number of bills stepper card (Matching Screenshot 2) */}
                  <Box
                    sx={{
                      p: '6px 10px',
                      borderRadius: '16px',
                      bgcolor: '#FFFFFF',
                      border: '1.2px solid #F1ECE8',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5
                    }}
                  >
                    <IconButton
                      size="small"
                      onClick={() => onBillCountChange({ target: { value: Math.max(1, (billCount ?? 1) - 1) } })}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '10px',
                        bgcolor: '#FFFFFF',
                        border: '1.2px solid #E2E8F0',
                        color: '#131E2C',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                        '&:hover': { bgcolor: '#F8FAFC' }
                      }}
                    >
                      <RemoveRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>

                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: '1.1rem',
                        color: '#131E2C',
                        minWidth: 20,
                        textAlign: 'center'
                      }}
                    >
                      {billCount ?? 1}
                    </Typography>

                    <IconButton
                      size="small"
                      onClick={() => onBillCountChange({ target: { value: Math.min(20, (billCount ?? 1) + 1) } })}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '10px',
                        bgcolor: '#DE5A3D',
                        color: '#FFFFFF',
                        boxShadow: '0 2px 6px rgba(222,90,61,0.25)',
                        '&:hover': { bgcolor: '#C8482D' }
                      }}
                    >
                      <AddRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Box>
                </Stack>
              </Box>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: billCountNum === 1 ? '1fr' : 'repeat(2, 1fr)'
                  },
                  gap: 2,
                  width: '100%'
                }}
              >
                {normalizedSplitBills.map((bill, index) => {
                  const summaryBill = activeItemSplitBills[index];
                  const isPaid = paidBillIndices.has(index);
                  const isPrinted = printedBillIndices.has(index);
                  const isOddLast = (billCountNum === 3 && index === 2) || (billCountNum === 5 && index === 4);
                  return (
                    <Box
                      key={`item-bill-${index + 1}`}
                      sx={{
                        width: '100%',
                        ...(isOddLast && {
                          gridColumn: { sm: '1 / -1' },
                          maxWidth: { sm: 460 },
                          mx: { sm: 'auto' }
                        })
                      }}
                    >
                      <Box
                        sx={{
                          p: 2,
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          borderRadius: '16px',
                          border: isPaid
                            ? '1.5px solid #16A34A'
                            : isPrinted
                            ? '1.5px solid #DE5A3D'
                            : '1.2px solid #F1ECE8',
                          bgcolor: isPaid
                            ? 'rgba(22,163,74,0.03)'
                            : isPrinted
                            ? '#FFF8F5'
                            : '#FFFFFF',
                          boxShadow: '0 2px 10px rgba(0,0,0,0.02)'
                        }}
                      >
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 1.5 }}>
                        <TextField
                          size="small"
                          label="Customer / Biller name"
                          value={bill.custName || ''}
                          onChange={(event) => onUpdateSplitBill(index, { custName: event.target.value })}
                          sx={{
                            flex: 1,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        />
                        <FormControl
                          size="small"
                          sx={{
                            minWidth: { xs: '100%', sm: 170 },
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        >
                          <InputLabel>Bill Type</InputLabel>
                          <Select
                            label="Bill Type"
                            value={bill.type}
                            onChange={(event) => onUpdateSplitBill(index, { type: event.target.value })}
                          >
                            <MenuItem value="individual">Individual</MenuItem>
                            <MenuItem value="company">Company</MenuItem>
                          </Select>
                        </FormControl>
                      </Stack>

                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mb: 1.5 }}>
                        <FormControlLabel
                          control={
                            <Switch
                              checked={bill.includeTax}
                              onChange={(event) => onUpdateSplitBill(index, { includeTax: event.target.checked })}
                              sx={{
                                '& .MuiSwitch-switchBase.Mui-checked': {
                                  color: '#DE5A3D'
                                },
                                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                  backgroundColor: '#DE5A3D'
                                }
                              }}
                              disabled={isPrinted}
                            />
                          }
                          label={
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#131E2C' }}>
                              {bill.includeTax && activeSplitGst ? 'CGST & SGST included' : bill.includeTax && activeTaxLabel ? `${activeTaxLabel} included` : 'No Tax'}
                            </Typography>
                          }
                          sx={{ m: 0, alignSelf: 'center' }}
                        />
                        <Chip
                          size="small"
                          label={`${summaryBill.items.length} items`}
                          sx={{
                            fontWeight: 800,
                            alignSelf: 'center',
                            bgcolor: '#FFF3EE',
                            color: '#DE5A3D',
                            border: '1px solid #FFD5C8'
                          }}
                        />
                      </Stack>

                      <Stack direction="row" spacing={1.25} sx={{ mb: 1.5 }} alignItems="center">
                        <TextField
                          size="small"
                          type="number"
                          label="Discount"
                          value={bill.discountPercent || ''}
                          onChange={(event) => onUpdateSplitBill(index, { discountPercent: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })}
                          inputProps={{ min: 0, max: 100, step: '1' }}
                          InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }}
                          sx={{
                            width: 120,
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '12px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&:hover fieldset': { borderColor: '#CBD5E1' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                          disabled={isPrinted}
                        />
                      </Stack>
                      {bill.discountPercent > 0 && (
                        <TextField
                          size="small"
                          fullWidth
                          label={discountReasonMandatory ? 'Discount reason *' : 'Discount reason'}
                          value={bill.discountReason || ''}
                          onChange={(event) => onUpdateSplitBill(index, { discountReason: event.target.value })}
                          error={discountReasonMandatory && !isPrinted && !bill.discountReason?.trim()}
                          disabled={isPrinted}
                          sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                        />
                      )}

                      {bill.type === 'company' && (
                        <Stack spacing={1.25} sx={{ mb: 1.5 }}>
                          <TextField
                            size="small"
                            label="Company name *"
                            value={bill.companyName}
                            onChange={(event) => onUpdateSplitBill(index, { companyName: event.target.value })}
                            disabled={isPrinted}
                            error={!bill.companyName.trim() && !isPrinted}
                            helperText={!bill.companyName.trim() && !isPrinted ? 'Required for company bill' : ''}
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                          />
                          <GstinField
                            fullWidth
                            label="GSTIN *"
                            value={bill.gstin}
                            onChange={(event) => onUpdateSplitBill(index, { gstin: event.target.value })}
                            onAutoFill={(data) => onUpdateSplitBill(index, {
                              companyName: data.tradeName || data.legalName || bill.companyName,
                              billingAddress: data.address || bill.billingAddress,
                              billingState: data.state || bill.billingState,
                              billingStateCode: data.stateCode || bill.billingStateCode,
                              billingPincode: data.pincode || bill.billingPincode
                            })}
                            disabled={isPrinted}
                            required={!isPrinted}
                          />
                          <TextField
                            size="small"
                            label="Billing address"
                            multiline
                            minRows={2}
                            value={bill.billingAddress}
                            onChange={(event) => onUpdateSplitBill(index, { billingAddress: event.target.value })}
                            disabled={isPrinted}
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                          />
                          <Stack direction="row" spacing={1.25}>
                            <TextField
                              size="small"
                              fullWidth
                              label="State"
                              value={bill.billingState || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingState: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                            <TextField
                              size="small"
                              fullWidth
                              label="State Code"
                              value={bill.billingStateCode || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingStateCode: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                            <TextField
                              size="small"
                              fullWidth
                              label="PIN Code"
                              value={bill.billingPincode || ''}
                              onChange={(event) => onUpdateSplitBill(index, { billingPincode: event.target.value })}
                              disabled={isPrinted}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', bgcolor: '#F8FAFC' } }}
                            />
                          </Stack>
                        </Stack>
                      )}

                      <Box sx={{ p: 1.5, borderRadius: '12px', bgcolor: '#F8FAFC', border: '1px solid #F1ECE8', mb: 1.25, mt: 1.5 }}>
                        <Stack spacing={0.6}>
                          <Stack direction="row" justifyContent="space-between">
                            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Subtotal</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency(summaryBill.subtotal)}</Typography>
                          </Stack>
                          {summaryBill.discountAmt > 0 && (
                            <Stack direction="row" justifyContent="space-between">
                              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Discount ({bill.discountPercent}%)</Typography>
                              <Typography variant="caption" sx={{ fontWeight: 700, color: '#16A34A' }}>
                                −{formatCurrency(summaryBill.discountAmt)}
                              </Typography>
                            </Stack>
                          )}
                          {activeSplitGst ? (
                            <>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>CGST{halfRateSuffix(activeTaxLabel)}</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency((summaryBill.tax || 0) / 2)}</Typography>
                              </Stack>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>SGST{halfRateSuffix(activeTaxLabel)}</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency((summaryBill.tax || 0) / 2)}</Typography>
                              </Stack>
                            </>
                          ) : (summaryBill.tax || 0) > 0 ? (
                            <Stack direction="row" justifyContent="space-between">
                              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>{activeTaxLabel}</Typography>
                              <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>{formatCurrency(summaryBill.tax)}</Typography>
                            </Stack>
                          ) : null}
                          <Stack direction="row" justifyContent="space-between" sx={{ pt: 0.5, borderTop: '1px dashed #E2E8F0' }}>
                            <Typography variant="caption" sx={{ color: '#131E2C', fontWeight: 800 }}>Grand Total</Typography>
                            <Typography variant="caption" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.85rem' }}>{formatCurrency(summaryBill.grandTotal)}</Typography>
                          </Stack>
                          {Math.abs(summaryBill.roundOff || 0) >= 0.005 && (
                            <>
                              <Stack direction="row" justifyContent="space-between">
                                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Round Off</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#131E2C' }}>
                                  {summaryBill.roundOff > 0 ? '+' : ''}{formatCurrency(summaryBill.roundOff)}
                                </Typography>
                              </Stack>
                              <Stack direction="row" justifyContent="space-between" sx={{ pt: 0.5, borderTop: '1px dashed #E2E8F0' }}>
                                <Typography variant="caption" sx={{ color: '#131E2C', fontWeight: 800 }}>Net Payable</Typography>
                                <Typography variant="caption" sx={{ fontWeight: 900, color: '#DE5A3D', fontSize: '0.85rem' }}>{formatCurrency(summaryBill.grandTotalRounded)}</Typography>
                              </Stack>
                            </>
                          )}
                        </Stack>
                      </Box>

                      <Stack direction="row" spacing={1} sx={{ mt: 1 }} alignItems="center" flexWrap="wrap" useFlexGap>
                        {isPaid ? (
                          // Settle Later (2026-08-10, extended 2026-08-11 for HO Advance) — a
                          // BTC/HO-Advance-tagged split bill is confirmed/locked in, not literally
                          // paid; distinct chip so staff don't read it as cash collected. Still
                          // saved into paidBillIndices (this dialog's own "ready to include in
                          // final checkout" set — not a literal cash-received flag) so Complete
                          // Order & Checkout can proceed once every bill is paid or confirmed-deferred.
                          bill.paymentMethod === 'btc' ? (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label="BTC — Settle Later"
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(217,119,6,0.12)', color: '#D97706', '& .MuiChip-icon': { color: '#D97706' } }}
                            />
                          ) : bill.paymentMethod === 'room' ? (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label={`Posted to Room${bill.hotelRoomNumber ? ` ${bill.hotelRoomNumber}` : ''} — Settle at Checkout`}
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(21,101,192,0.12)', color: '#1565c0', '& .MuiChip-icon': { color: '#1565c0' } }}
                            />
                          ) : (
                            <Chip
                              icon={<CheckCircleRoundedIcon />}
                              label="Paid"
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: 'rgba(22,163,74,0.12)', color: '#16A34A', '& .MuiChip-icon': { color: '#16A34A' } }}
                            />
                          )
                        ) : !isPrinted ? (
                          <Typography variant="caption" sx={{ fontStyle: 'italic', color: '#94A3B8', fontWeight: 600 }}>
                            Use &quot;Print All&quot; below to print this bill
                          </Typography>
                        ) : (
                          <Stack spacing={1} sx={{ width: '100%' }}>
                            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                              <ToggleButtonGroup
                                size="small"
                                exclusive
                                value={bill.paymentMethod || 'cash'}
                                onChange={(_, val) => { if (val) onUpdateSplitBill(index, { paymentMethod: val }); }}
                                sx={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 0.75,
                                  border: 'none',
                                  '& .MuiToggleButtonGroup-grouped': {
                                    border: '1.2px solid #E2E8F0 !important',
                                    borderRadius: '8px !important',
                                    mx: 0,
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    fontSize: 12,
                                    px: 1.25,
                                    py: 0.5,
                                    color: '#64748B',
                                    '&.Mui-selected': {
                                      bgcolor: '#FFF3EE',
                                      color: '#DE5A3D',
                                      borderColor: '#FFD5C8 !important',
                                      '&:hover': { bgcolor: '#FFE7DE' }
                                    }
                                  }
                                }}
                              >
                                <ToggleButton value="cash">Cash</ToggleButton>
                                <ToggleButton value="card">Card</ToggleButton>
                                <ToggleButton value="upi">UPI</ToggleButton>
                                <ToggleButton value="split">Split Payment</ToggleButton>
                                <ToggleButton value="check">Cheque</ToggleButton>
                                <ToggleButton value="banktransfer">Bank Transfer</ToggleButton>
                                <ToggleButton value="btc">BTC</ToggleButton>
                                <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                                {hasHotelModule && <ToggleButton value="room">Post to Room</ToggleButton>}
                              </ToggleButtonGroup>
                              <Button
                                variant="contained"
                                size="small"
                                startIcon={<CheckCircleRoundedIcon />}
                                onClick={() => onMarkSplitBillPaid(index)}
                                disabled={
                                  (bill.paymentMethod === 'btc' && (!bill.custName?.trim() || !bill.customerPhone?.trim()
                                    || (bill.type === 'company' && (!bill.companyName?.trim() || !bill.gstin?.trim()))))
                                  || (bill.paymentMethod === 'room' && !bill.hotelBookingId)
                                  || (cardUpiDetailsMandatory && ((bill.paymentMethod === 'card' && !bill.cardNo?.trim())
                                    || (bill.paymentMethod === 'upi' && !bill.upiTransactionId?.trim())))
                                  || (bill.paymentMethod === 'split' && !!splitLegsError(bill.splitPayments, summaryBill.grandTotalRounded, cardUpiDetailsMandatory))
                                }
                                sx={{
                                  fontWeight: 800,
                                  textTransform: 'none',
                                  borderRadius: '10px',
                                  bgcolor: bill.paymentMethod === 'btc' ? '#D97706' : bill.paymentMethod === 'room' ? '#0284C7' : '#16A34A',
                                  '&:hover': {
                                    bgcolor: bill.paymentMethod === 'btc' ? '#B45309' : bill.paymentMethod === 'room' ? '#0369A1' : '#15803D'
                                  }
                                }}
                              >
                                {bill.paymentMethod === 'btc' ? 'Confirm BTC (Due)' : bill.paymentMethod === 'room' ? 'Post to Room' : 'Mark as Paid'}
                              </Button>
                            </Stack>
                            {bill.paymentMethod === 'split' && (
                              <SplitLegsEditor
                                legs={bill.splitPayments}
                                total={summaryBill.grandTotalRounded}
                                detailsMandatory={cardUpiDetailsMandatory}
                                onChange={(splitPayments) => onUpdateSplitBill(index, { splitPayments })}
                              />
                            )}
                            {bill.paymentMethod === 'btc' && (
                              <Stack spacing={1.25} sx={{ p: 1.5, borderRadius: '12px', bgcolor: 'rgba(217,119,6,0.06)', border: '1px solid rgba(217,119,6,0.25)' }}>
                                <Typography variant="caption" sx={{ fontWeight: 800, color: '#B45309' }}>BTC customer details</Typography>
                                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                                  <TextField size="small" fullWidth label="Customer Name *"
                                    value={bill.custName || ''} onChange={(e) => onUpdateSplitBill(index, { custName: e.target.value })}
                                    error={!bill.custName?.trim()}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                  <TextField size="small" fullWidth label="Phone Number *"
                                    value={bill.customerPhone || ''} onChange={(e) => onUpdateSplitBill(index, { customerPhone: e.target.value })}
                                    error={!bill.customerPhone?.trim()}
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                </Stack>
                                <TextField size="small" fullWidth label="Address" multiline minRows={2}
                                  value={bill.billingAddress || ''} onChange={(e) => onUpdateSplitBill(index, { billingAddress: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                <FormControlLabel
                                  sx={{ m: 0 }}
                                  control={<Switch checked={bill.type === 'company'} onChange={(e) => onUpdateSplitBill(index, { type: e.target.checked ? 'company' : 'individual' })} />}
                                  label={<Typography sx={{ fontSize: '0.82rem', fontWeight: 700 }}>GST Bill (Company)</Typography>}
                                />
                                {bill.type === 'company' && (
                                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                                    <TextField size="small" fullWidth label="Company name *"
                                      value={bill.companyName || ''} onChange={(e) => onUpdateSplitBill(index, { companyName: e.target.value })}
                                      error={!bill.companyName?.trim()}
                                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#fff' } }} />
                                    <GstinField fullWidth label="GSTIN *"
                                      value={bill.gstin || ''}
                                      onChange={(e) => onUpdateSplitBill(index, { gstin: e.target.value })}
                                      onAutoFill={(data) => onUpdateSplitBill(index, {
                                        companyName: data.tradeName || data.legalName || bill.companyName,
                                        billingAddress: data.address || bill.billingAddress,
                                        billingState: data.state || bill.billingState,
                                        billingStateCode: data.stateCode || bill.billingStateCode,
                                        billingPincode: data.pincode || bill.billingPincode
                                      })}
                                      required />
                                  </Stack>
                                )}
                              </Stack>
                            )}
                            {bill.paymentMethod === 'check' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label="Cheque No."
                                  value={bill.chequeNo} onChange={(e) => onUpdateSplitBill(index, { chequeNo: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth type="date" label="Cheque Date" InputLabelProps={{ shrink: true }}
                                  value={bill.chequeDate} onChange={(e) => onUpdateSplitBill(index, { chequeDate: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="Bank Name"
                                  value={bill.chequeBankName} onChange={(e) => onUpdateSplitBill(index, { chequeBankName: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'banktransfer' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label="Bank Name"
                                  value={bill.bankTransferBankName} onChange={(e) => onUpdateSplitBill(index, { bankTransferBankName: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="UTR ID"
                                  value={bill.bankTransferUtrId} onChange={(e) => onUpdateSplitBill(index, { bankTransferUtrId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'upi' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}
                                  error={cardUpiDetailsMandatory && !bill.upiTransactionId?.trim()}
                                  value={bill.upiTransactionId} onChange={(e) => onUpdateSplitBill(index, { upiTransactionId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="Payment App"
                                  value={bill.upiApp} onChange={(e) => onUpdateSplitBill(index, { upiApp: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'card' && (
                              <Stack direction="row" spacing={1.25}>
                                <TextField size="small" fullWidth label={cardUpiDetailsMandatory ? 'Card No. *' : 'Card No.'}
                                  error={cardUpiDetailsMandatory && !bill.cardNo?.trim()}
                                  value={bill.cardNo} onChange={(e) => onUpdateSplitBill(index, { cardNo: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                                <TextField size="small" fullWidth label="UTR ID"
                                  value={bill.cardUtrId} onChange={(e) => onUpdateSplitBill(index, { cardUtrId: e.target.value })}
                                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }} />
                              </Stack>
                            )}
                            {bill.paymentMethod === 'room' && (
                              <Autocomplete
                                size="small"
                                options={hotelBookings}
                                loading={loadingHotelBookings}
                                getOptionLabel={(b) => `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`}
                                isOptionEqualToValue={(opt, val) => opt._id === val._id}
                                value={hotelBookings.find((b) => (b.bookingId || b._id) === bill.hotelBookingId) || null}
                                onChange={(_, val) => onUpdateSplitBill(index, {
                                  hotelBookingId: val?.bookingId || val?._id || '',
                                  hotelRoomNumber: val?.room?.roomNumber || '',
                                  hotelGuestName: val?.guestName || '',
                                })}
                                noOptionsText="No checked-in guests found"
                                renderInput={(params) => (
                                  <TextField
                                    {...params}
                                    label="Hotel Room *"
                                    placeholder="Search by room number or guest name…"
                                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#F8FAFC' } }}
                                    InputProps={{
                                      ...params.InputProps,
                                      endAdornment: (
                                        <>
                                          {loadingHotelBookings ? <CircularProgress size={14} /> : null}
                                          {params.InputProps.endAdornment}
                                        </>
                                      ),
                                    }}
                                  />
                                )}
                              />
                            )}
                          </Stack>
                        )}
                      </Stack>
                    </Box>
                  </Box>
                );
              })}
            </Box>

              <Stack spacing={1}>
                {activeBillingItems.map((item, index) => {
                  const itemKey = getSplitItemKey(item, index);
                  return (
                    <Box
                      key={itemKey}
                      sx={{
                        p: 1.5,
                        borderRadius: '14px',
                        border: '1.2px solid #F1ECE8',
                        bgcolor: '#FFFFFF',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.02)'
                      }}
                    >
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} justifyContent="space-between" alignItems="center">
                        <Box sx={{ flex: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 800, color: '#131E2C' }}>
                            {item.name} x{item.quantity}
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                            {formatCurrency(item.lineTotal)}
                          </Typography>
                        </Box>
                        <FormControl
                          size="small"
                          sx={{
                            minWidth: { xs: '100%', sm: 220 },
                            '& .MuiOutlinedInput-root': {
                              borderRadius: '10px',
                              bgcolor: '#F8FAFC',
                              '& fieldset': { borderColor: '#E2E8F0' },
                              '&.Mui-focused fieldset': { borderColor: '#DE5A3D' }
                            }
                          }}
                        >
                          <InputLabel>Assign To Bill</InputLabel>
                          <Select
                            label="Assign To Bill"
                            value={normalizedItemAssignments[itemKey]}
                            onChange={(event) => onUpdateItemAssignment(itemKey, Number(event.target.value))}
                          >
                            {normalizedSplitBills.map((bill, billIndex) => {
                              const fallbackLabel = `${bill.type === 'company' ? 'Company' : 'Individual'} Bill ${billIndex + 1}`;
                              const displayLabel = bill.custName?.trim() || bill.customLabel?.trim() || fallbackLabel;
                              return (
                                <MenuItem key={`${itemKey}-bill-${billIndex}`} value={billIndex}>
                                  {displayLabel}
                                </MenuItem>
                              );
                            })}
                          </Select>
                        </FormControl>
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            </Stack>
          )}
        </Stack>
      </DialogContent>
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
          onClick={onClose}
          sx={{
            color: '#64748B',
            fontWeight: 700,
            fontSize: '0.82rem',
            textTransform: 'none',
            borderRadius: '10px'
          }}
        >
          Close
        </Button>
        {hasUnprintedBills && (
          <Button
            variant="contained"
            startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 18 }} />}
            onClick={onPrintAllSplitBills}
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
              '&:hover': { bgcolor: '#C8482D' }
            }}
          >
            Print All Split Bills
          </Button>
        )}
        {allBillsPaid && (
          <Button
            variant="contained"
            color="success"
            startIcon={<ShoppingCartCheckoutRoundedIcon />}
            onClick={onCompleteOrder}
            sx={{
              borderRadius: '12px',
              px: 3,
              py: 0.85,
              fontWeight: 800,
              fontSize: '0.82rem',
              textTransform: 'none'
            }}
          >
            Complete Order &amp; Checkout
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

SplitBillDialog.propTypes = {
  discountReasonMandatory: PropTypes.bool,
  cardUpiDetailsMandatory: PropTypes.bool,
  open: PropTypes.bool.isRequired,
  tableName: PropTypes.string,
  mode: PropTypes.string.isRequired,
  billCount: PropTypes.number,
  splitBills: PropTypes.array,
  itemAssignments: PropTypes.object,
  normalizedSplitBills: PropTypes.array.isRequired,
  activePeopleSplitBills: PropTypes.array.isRequired,
  activeItemSplitBills: PropTypes.array.isRequired,
  normalizedItemAssignments: PropTypes.object.isRequired,
  peopleSplitRemaining: PropTypes.number.isRequired,
  activeOrderTotal: PropTypes.number.isRequired,
  activeBillingItems: PropTypes.array.isRequired,
  activeTaxLabel: PropTypes.string.isRequired,
  activeSplitGst: PropTypes.bool,
  paidBillIndices: PropTypes.instanceOf(Set).isRequired,
  printedBillIndices: PropTypes.instanceOf(Set).isRequired,
  hasHotelModule: PropTypes.bool,
  hotelBookings: PropTypes.array,
  loadingHotelBookings: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onModeChange: PropTypes.func.isRequired,
  onBillCountChange: PropTypes.func.isRequired,
  onBillCountBlur: PropTypes.func.isRequired,
  onUpdateSplitBill: PropTypes.func.isRequired,
  onUpdateItemAssignment: PropTypes.func.isRequired,
  onPrintAllSplitBills: PropTypes.func.isRequired,
  onReprintSplitBills: PropTypes.func.isRequired,
  onMarkSplitBillPaid: PropTypes.func.isRequired,
  onCompleteOrder: PropTypes.func.isRequired,
  getSplitItemKey: PropTypes.func.isRequired,
  formatCurrency: PropTypes.func.isRequired
};
