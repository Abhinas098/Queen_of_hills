// import PropTypes from 'prop-types';

// import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
// import Box from '@mui/material/Box';
// import Button from '@mui/material/Button';
// import Chip from '@mui/material/Chip';
// import Dialog from '@mui/material/Dialog';
// import DialogActions from '@mui/material/DialogActions';
// import DialogContent from '@mui/material/DialogContent';
// import DialogTitle from '@mui/material/DialogTitle';
// import Stack from '@mui/material/Stack';
// import TextField from '@mui/material/TextField';
// import Typography from '@mui/material/Typography';

// export default function CreateOrderDialog({
//   open,
//   createOrderTarget,
//   guestInputValue,
//   waiters,
//   createOrderWaiter,
//   isCreateOrderValid,
//   onClose,
//   onGuestInputChange,
//   onWaiterChange,
//   onConfirm
// }) {
//   return (
//     <Dialog
//       open={open}
//       onClose={onClose}
//       fullWidth
//       maxWidth="xs"
//       PaperProps={{ sx: { borderRadius: 4 } }}
//     >
//       <DialogTitle sx={{ pb: 0.5 }}>
//         <Stack direction="row" spacing={1.25} alignItems="center">
//           <Box
//             sx={{
//               width: 36,
//               height: 36,
//               borderRadius: 2,
//               bgcolor: 'rgba(255,107,53,0.12)',
//               display: 'flex',
//               alignItems: 'center',
//               justifyContent: 'center'
//             }}
//           >
//             <Typography variant="h4" sx={{ color: '#FF6B35' }}>
//               🍽
//             </Typography>
//           </Box>
//           <Box sx={{ display: 'none' }}>
//             <Typography variant="h4">New Order — {createOrderTarget}</Typography>
//             <Typography variant="caption" color="text.secondary">
//               Fill in the details to open the order
//             </Typography>
//           </Box>
//         </Stack>
//       </DialogTitle>
//       <DialogContent>
//         <Stack spacing={2.5} sx={{ pt: 2 }}>
//           {/* ── Number of Guests ── */}
//           <TextField
//             label="Number of Guests"
//             type="number"
//             fullWidth
//             size="small"
//             value={guestInputValue}
//             onChange={onGuestInputChange}
//             error={guestInputValue !== '' && parseInt(guestInputValue, 10) < 1}
//             helperText={
//               guestInputValue === ''
//                 ? 'Please enter number of guests'
//                 : parseInt(guestInputValue, 10) < 1
//                   ? 'Guests must be at least 1'
//                   : ''
//             }
//             inputProps={{ min: 1 }}
//             InputProps={{
//               startAdornment: <Typography sx={{ mr: 1, color: 'text.secondary', fontSize: 17 }}>👥</Typography>
//             }}
//           />

//           {/* ── Assign Waiter ── */}
//           <Box sx={{ display: 'none' }}>
//             <Typography variant="subtitle2" sx={{ mb: 1, color: 'text.secondary' }}>
//               Assign Waiter
//             </Typography>
//             <Stack spacing={0.75}>
//               {waiters.map((waiter) => {
//                 const selected = createOrderWaiter === waiter.id;
//                 const isAvailable = waiter.status === 'available';
//                 return (
//                   <Stack
//                     key={waiter.id}
//                     direction="row"
//                     alignItems="center"
//                     spacing={1.5}
//                     onClick={() => isAvailable && onWaiterChange(selected ? '' : waiter.id)}
//                     sx={{
//                       p: 1.25,
//                       borderRadius: 2.5,
//                       border: '1.5px solid',
//                       borderColor: selected ? '#FF6B35' : 'rgba(148,163,184,0.22)',
//                       bgcolor: selected ? 'rgba(255,107,53,0.06)' : isAvailable ? '#FAFAFA' : 'rgba(148,163,184,0.06)',
//                       cursor: isAvailable ? 'pointer' : 'not-allowed',
//                       opacity: isAvailable ? 1 : 0.55,
//                       transition: 'all 0.15s ease',
//                       '&:hover': isAvailable ? { borderColor: '#FF6B35', bgcolor: 'rgba(255,107,53,0.04)' } : {}
//                     }}
//                   >
//                     <Box
//                       sx={{
//                         width: 34,
//                         height: 34,
//                         borderRadius: '50%',
//                         bgcolor: selected ? '#FF6B35' : isAvailable ? 'rgba(255,107,53,0.12)' : 'rgba(148,163,184,0.15)',
//                         display: 'flex',
//                         alignItems: 'center',
//                         justifyContent: 'center',
//                         flexShrink: 0
//                       }}
//                     >
//                       <Typography variant="caption" sx={{ fontWeight: 800, color: selected ? '#fff' : '#FF6B35', fontSize: 11 }}>
//                         {waiter.avatar}
//                       </Typography>
//                     </Box>
//                     <Box sx={{ flexGrow: 1 }}>
//                       <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
//                         {waiter.name}
//                       </Typography>
//                     </Box>
//                     <Chip
//                       size="small"
//                       label={isAvailable ? 'Available' : 'Busy'}
//                       sx={{
//                         fontSize: 10,
//                         height: 20,
//                         fontWeight: 700,
//                         bgcolor: isAvailable ? 'rgba(22,163,74,0.1)' : 'rgba(220,38,38,0.08)',
//                         color: isAvailable ? '#16A34A' : '#DC2626'
//                       }}
//                     />
//                     {selected && <CheckCircleOutlineRoundedIcon sx={{ fontSize: 18, color: '#FF6B35', flexShrink: 0 }} />}
//                   </Stack>
//                 );
//               })}
//             </Stack>
//           </Box>
//         </Stack>
//       </DialogContent>
//       <DialogActions sx={{ px: 3, pb: 2.5 }}>
//         <Button onClick={onClose} color="secondary">
//           Cancel
//         </Button>
//         <Button
//           variant="contained"
//           onClick={onConfirm}
//           disabled={!isCreateOrderValid}
//           sx={{
//             borderRadius: 2.5,
//             fontWeight: 700,
//             px: 3,
//             background: 'linear-gradient(135deg, #FF6B35, #f7931e)',
//             '&:hover': { background: 'linear-gradient(135deg, #e85c28, #e8820f)' }
//           }}
//         >
//           Open POS
//         </Button>
//       </DialogActions>
//     </Dialog>
//   );
// }

// CreateOrderDialog.propTypes = {
//   open: PropTypes.bool.isRequired,
//   createOrderTarget: PropTypes.string,
//   guestInputValue: PropTypes.string.isRequired,
//   waiters: PropTypes.array.isRequired,
//   createOrderWaiter: PropTypes.string,
//   isCreateOrderValid: PropTypes.bool.isRequired,
//   onClose: PropTypes.func.isRequired,
//   onGuestInputChange: PropTypes.func.isRequired,
//   onWaiterChange: PropTypes.func.isRequired,
//   onConfirm: PropTypes.func.isRequired
// };

import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Chip from '@mui/material/Chip';
import Tooltip from '@mui/material/Tooltip';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

// ─── Guest Details Modal ──────────────────────────────────────────────────────

function GuestDetailsModal({ open, onClose, guestDetails, onSave }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [form, setForm] = useState({
    name: guestDetails?.name || '',
    phone: guestDetails?.phone || '',
    address: guestDetails?.address || '',
    isCompany: Boolean(guestDetails?.isCompany || guestDetails?.gstNumber || guestDetails?.companyName),
    gstNumber: guestDetails?.gstNumber || '',
    companyName: guestDetails?.companyName || ''
  });

  // Sync form whenever guestDetails changes (including when parent clears it to null).
  useEffect(() => {
    setForm({
      name: guestDetails?.name || '',
      phone: guestDetails?.phone || '',
      address: guestDetails?.address || '',
      isCompany: Boolean(guestDetails?.isCompany || guestDetails?.gstNumber || guestDetails?.companyName),
      gstNumber: guestDetails?.gstNumber || '',
      companyName: guestDetails?.companyName || ''
    });
  }, [guestDetails]);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const hasCompanyDetails = Boolean(form.isCompany && (form.gstNumber.trim() || form.companyName.trim()));
  const isAnyFilled = Boolean(
    form.name.trim() || form.phone.trim() || form.address.trim() || (form.isCompany && (form.gstNumber.trim() || form.companyName.trim()))
  );

  const handleSave = () => {
    onSave({
      ...form,
      companyName: form.isCompany ? form.companyName : '',
      gstNumber: form.isCompany ? form.gstNumber : ''
    });
    onClose();
  };

  const handleClear = () => {
    setForm({ name: '', phone: '', address: '', isCompany: false, gstNumber: '', companyName: '' });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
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
          borderRadius: isMobile ? 0 : 4,
          boxShadow: '0 32px 80px rgba(15,23,42,0.18)',
          overflow: 'hidden'
        }
      }}
    >
      {/* ── Header ── */}
      <Box
        sx={{
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          px: 3,
          pt: 3,
          pb: 2.5,
          position: 'relative'
        }}
      >
        <IconButton
          onClick={onClose}
          size="small"
          sx={{
            position: 'absolute',
            top: 14,
            right: 14,
            color: 'rgba(255,255,255,0.5)',
            bgcolor: 'rgba(255,255,255,0.07)',
            '&:hover': { bgcolor: 'rgba(255,255,255,0.14)', color: '#fff' }
          }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2.5,
              bgcolor: 'rgba(251,146,60,0.15)',
              border: '1px solid rgba(251,146,60,0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <PersonOutlineRoundedIcon sx={{ color: '#fb923c', fontSize: 20 }} />
          </Box>
          <Box>
            <Typography variant="h5" sx={{ color: '#fff', fontWeight: 700, lineHeight: 1.2 }}>
              Guest Details
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.45)', fontWeight: 500 }}>
              Optional — for bill & records
            </Typography>
          </Box>
        </Stack>
      </Box>

      <DialogContent sx={{ px: 3, pt: 3, pb: 1 }}>
        <Stack spacing={2.5}>

          {/* ── Personal Info Section ── */}
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: '#3b82f6'
                }}
              />
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 700,
                  color: '#3b82f6',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  fontSize: '0.7rem'
                }}
              >
                Personal Info
              </Typography>
            </Stack>

            <Stack spacing={2}>
              <TextField
                label="Guest Name"
                value={form.name}
                onChange={handleChange('name')}
                fullWidth
                size="small"
                placeholder="Enter guest name"
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <BadgeRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                    </InputAdornment>
                  )
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2.5,
                    '&:hover fieldset': { borderColor: '#3b82f6' },
                    '&.Mui-focused fieldset': { borderColor: '#3b82f6' }
                  }
                }}
              />

              <TextField
                label="Phone Number"
                value={form.phone}
                onChange={handleChange('phone')}
                fullWidth
                size="small"
                placeholder="+91 00000 00000"
                inputProps={{ inputMode: 'tel' }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PhoneRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                    </InputAdornment>
                  )
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2.5,
                    '&:hover fieldset': { borderColor: '#3b82f6' },
                    '&.Mui-focused fieldset': { borderColor: '#3b82f6' }
                  }
                }}
              />

              <TextField
                label="Address"
                value={form.address}
                onChange={handleChange('address')}
                fullWidth
                size="small"
                multiline
                rows={2}
                placeholder="Street, City, State"
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start" sx={{ alignSelf: 'flex-start', mt: 1 }}>
                      <HomeRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                    </InputAdornment>
                  )
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2.5,
                    '&:hover fieldset': { borderColor: '#3b82f6' },
                    '&.Mui-focused fieldset': { borderColor: '#3b82f6' }
                  }
                }}
              />
            </Stack>
          </Box>

          <Divider sx={{ borderStyle: 'dashed' }} />

          {/* ── Company / GST Section with On/Off Toggle ── */}
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: form.isCompany ? 1.5 : 0.5 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Box
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    bgcolor: form.isCompany ? '#f59e0b' : '#94a3b8'
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: form.isCompany ? '#f59e0b' : 'text.secondary',
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    fontSize: '0.7rem'
                  }}
                >
                  Company / GST
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled', fontStyle: 'italic' }}>
                  · for tax invoice
                </Typography>
              </Stack>

              <Switch
                checked={Boolean(form.isCompany)}
                onChange={(e) => setForm((p) => ({ ...p, isCompany: e.target.checked }))}
                size="small"
                sx={{
                  '& .MuiSwitch-switchBase.Mui-checked': { color: '#f59e0b' },
                  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#f59e0b' }
                }}
              />
            </Stack>

            <Collapse in={Boolean(form.isCompany)} timeout={200}>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <TextField
                  label="Company Name"
                  value={form.companyName}
                  onChange={handleChange('companyName')}
                  fullWidth
                  size="small"
                  placeholder="Company / Business name"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <BusinessRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                      </InputAdornment>
                    )
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2.5,
                      '&:hover fieldset': { borderColor: '#f59e0b' },
                      '&.Mui-focused fieldset': { borderColor: '#f59e0b' }
                    }
                  }}
                />

                <TextField
                  label="GST Number"
                  value={form.gstNumber}
                  onChange={handleChange('gstNumber')}
                  fullWidth
                  size="small"
                  placeholder="22AAAAA0000A1Z5"
                  inputProps={{ style: { textTransform: 'uppercase', letterSpacing: '0.05em' } }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <ReceiptLongRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                      </InputAdornment>
                    )
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2.5,
                      '&:hover fieldset': { borderColor: '#f59e0b' },
                      '&.Mui-focused fieldset': { borderColor: '#f59e0b' }
                    }
                  }}
                />
              </Stack>
            </Collapse>
          </Box>
        </Stack>
      </DialogContent>

      {/* ── Actions ── */}
      <DialogActions sx={{ px: 3, pt: 2, pb: 3, gap: 1 }}>
        {isAnyFilled && (
          <Button
            onClick={handleClear}
            size="small"
            sx={{
              color: 'text.secondary',
              borderRadius: 2,
              mr: 'auto',
              '&:hover': { color: 'error.main', bgcolor: 'rgba(239,68,68,0.06)' }
            }}
          >
            Clear All
          </Button>
        )}
        <Button
          onClick={onClose}
          variant="outlined"
          sx={{
            borderRadius: 2.5,
            borderColor: 'divider',
            color: 'text.secondary',
            '&:hover': { borderColor: 'text.secondary' }
          }}
        >
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          variant="contained"
          startIcon={<CheckCircleRoundedIcon />}
          sx={{
            borderRadius: 2.5,
            fontWeight: 700,
            px: 3,
            background: 'linear-gradient(135deg, #f59e0b 0%, #fb923c 100%)',
            boxShadow: '0 4px 14px rgba(245,158,11,0.35)',
            '&:hover': {
              background: 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)',
              boxShadow: '0 6px 18px rgba(245,158,11,0.45)'
            }
          }}
        >
          Save Details
        </Button>
      </DialogActions>
    </Dialog>
  );
}

GuestDetailsModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  guestDetails: PropTypes.object,
  onSave: PropTypes.func.isRequired
};

// ─── CreateOrderDialog ────────────────────────────────────────────────────────

export default function CreateOrderDialog({
  open,
  createOrderTarget = null,
  createOrderTargetName = '',
  isEditingExisting = false,
  guestInputValue = '2',
  waiters = [],
  createOrderWaiter = '',
  isCreateOrderValid = false,
  onClose,
  onGuestInputChange,
  onWaiterChange,
  onConfirm,
  onGuestDetailsChange
}) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [guestDetailsOpen, setGuestDetailsOpen] = useState(false);
  const [guestDetails, setGuestDetails] = useState(null);

  // Reset guest details and close sub-modal every time the dialog closes.
  useEffect(() => {
    if (!open) {
      setGuestDetails(null);
      setGuestDetailsOpen(false);
    }
  }, [open]);

  const hasGuestDetails = Boolean(
    guestDetails?.name?.trim() ||
    guestDetails?.phone?.trim() ||
    guestDetails?.address?.trim() ||
    guestDetails?.gstNumber?.trim() ||
    guestDetails?.companyName?.trim()
  );

  const guestDetailsLabel = (() => {
    if (!hasGuestDetails) return null;
    const parts = [];
    if (guestDetails?.name?.trim()) parts.push(guestDetails.name.trim());
    if (guestDetails?.phone?.trim()) parts.push(guestDetails.phone.trim());
    if (guestDetails?.gstNumber?.trim()) parts.push(`GST: ${guestDetails.gstNumber.trim()}`);
    return parts.slice(0, 2).join(' · ');
  })();

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="xs"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : 4,
            boxShadow: '0 32px 80px rgba(15,23,42,0.16)',
            overflow: 'hidden'
          }
        }}
      >
        {/* ── Header ── */}
        <Box
          sx={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            px: 3,
            pt: 3,
            pb: 2.5,
            position: 'relative'
          }}
        >
          <IconButton
            onClick={onClose}
            size="small"
            sx={{
              position: 'absolute',
              top: 14,
              right: 14,
              color: 'rgba(255,255,255,0.45)',
              bgcolor: 'rgba(255,255,255,0.06)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>

          <Typography variant="h5" sx={{ color: '#fff', fontWeight: 700, mb: 0.25 }}>
            {isEditingExisting ? 'Guest Details' : 'New Order'}
          </Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.45)', fontWeight: 500 }}>
            {createOrderTargetName ? `Table ${createOrderTargetName}` : 'Configure order details below'}
          </Typography>
        </Box>

        <DialogContent sx={{ px: 3, pt: 3, pb: 1 }}>
          <Stack spacing={2.5}>

            {/* ── Pax (Guest Count) ── */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
                Pax
              </Typography>
              <TextField
                autoFocus
                value={guestInputValue}
                onChange={onGuestInputChange}
                type="number"
                fullWidth
                size="small"
                placeholder="Number of guests"
                inputProps={{ min: 1 }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PersonOutlineRoundedIcon sx={{ fontSize: 18, color: '#fb923c' }} />
                    </InputAdornment>
                  )
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 2.5,
                    fontWeight: 600,
                    '&:hover fieldset': { borderColor: '#fb923c' },
                    '&.Mui-focused fieldset': { borderColor: '#fb923c', borderWidth: 2 }
                  }
                }}
              />
            </Box>

            {/* ── Waiter ── */}
            {waiters?.length > 0 && (
              <Box>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
                  Assign Waiter
                </Typography>
                <FormControl fullWidth size="small">
                  <InputLabel>Select waiter</InputLabel>
                  <Select
                    value={waiters.some((w) => w.id === createOrderWaiter) ? createOrderWaiter : ''}
                    label="Select waiter"
                    onChange={(e) => onWaiterChange(e.target.value)}
                    sx={{
                      borderRadius: 2.5,
                      '& .MuiOutlinedInput-notchedOutline': {},
                      '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#6366f1' },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#6366f1' }
                    }}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {waiters.map((waiter) => (
                      <MenuItem key={waiter.id} value={waiter.id}>
                        {waiter.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            )}

            {/* ── Guest Details Button ── */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
                Guest Details
              </Typography>

              <Button
                onClick={() => setGuestDetailsOpen(true)}
                fullWidth
                variant={hasGuestDetails ? 'contained' : 'outlined'}
                startIcon={hasGuestDetails ? <CheckCircleRoundedIcon /> : <PersonOutlineRoundedIcon />}
                sx={
                  hasGuestDetails
                    ? {
                        borderRadius: 2.5,
                        fontWeight: 600,
                        background: 'linear-gradient(135deg, #064e3b 0%, #065f46 100%)',
                        color: '#6ee7b7',
                        border: '1px solid rgba(110,231,183,0.25)',
                        boxShadow: 'none',
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        px: 2,
                        py: 1,
                        '&:hover': {
                          background: 'linear-gradient(135deg, #065f46 0%, #047857 100%)',
                          boxShadow: '0 4px 12px rgba(16,185,129,0.2)'
                        }
                      }
                    : {
                        borderRadius: 2.5,
                        fontWeight: 600,
                        borderColor: 'divider',
                        color: 'text.secondary',
                        borderStyle: 'dashed',
                        py: 1,
                        '&:hover': {
                          borderColor: '#fb923c',
                          color: '#fb923c',
                          bgcolor: 'rgba(251,146,60,0.04)',
                          borderStyle: 'solid'
                        }
                      }
                }
              >
                <Box sx={{ textAlign: 'left', overflow: 'hidden' }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.3, color: 'inherit' }}>
                    {hasGuestDetails ? 'Details Added' : 'Add Guest Details'}
                  </Typography>
                  {hasGuestDetails && guestDetailsLabel && (
                    <Typography
                      variant="caption"
                      sx={{
                        color: 'rgba(110,231,183,0.7)',
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 260
                      }}
                    >
                      {guestDetailsLabel}
                    </Typography>
                  )}
                </Box>
              </Button>

              {/* Compact summary chips */}
              {hasGuestDetails && (
                <Stack direction="row" spacing={0.75} sx={{ mt: 1, flexWrap: 'wrap', gap: 0.5 }}>
                  {guestDetails?.name?.trim() && (
                    <Chip
                      size="small"
                      icon={<BadgeRoundedIcon sx={{ fontSize: '14px !important' }} />}
                      label={guestDetails.name.trim()}
                      sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600, bgcolor: 'rgba(59,130,246,0.08)', color: '#3b82f6', '& .MuiChip-icon': { color: '#3b82f6' } }}
                    />
                  )}
                  {guestDetails?.phone?.trim() && (
                    <Chip
                      size="small"
                      icon={<PhoneRoundedIcon sx={{ fontSize: '14px !important' }} />}
                      label={guestDetails.phone.trim()}
                      sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600, bgcolor: 'rgba(59,130,246,0.08)', color: '#3b82f6', '& .MuiChip-icon': { color: '#3b82f6' } }}
                    />
                  )}
                  {guestDetails?.gstNumber?.trim() && (
                    <Chip
                      size="small"
                      icon={<ReceiptLongRoundedIcon sx={{ fontSize: '14px !important' }} />}
                      label={`GST: ${guestDetails.gstNumber.trim()}`}
                      sx={{ height: 22, fontSize: '0.7rem', fontWeight: 600, bgcolor: 'rgba(245,158,11,0.1)', color: '#d97706', '& .MuiChip-icon': { color: '#d97706' } }}
                    />
                  )}
                </Stack>
              )}
            </Box>
          </Stack>
        </DialogContent>

        {/* ── Actions ── */}
        <DialogActions sx={{ px: 3, pt: 2, pb: 3, gap: 1 }}>
          <Button
            onClick={onClose}
            variant="outlined"
            sx={{
              borderRadius: 2.5,
              fontWeight: 600,
              flex: 1,
              borderColor: 'divider',
              color: 'text.secondary',
              '&:hover': { borderColor: 'text.primary', color: 'text.primary' }
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            variant="contained"
            disabled={!isCreateOrderValid}
            sx={{
              borderRadius: 2.5,
              fontWeight: 700,
              flex: 2,
              background: isCreateOrderValid
                ? 'linear-gradient(135deg, #f59e0b 0%, #fb923c 100%)'
                : undefined,
              boxShadow: isCreateOrderValid ? '0 4px 14px rgba(245,158,11,0.35)' : 'none',
              '&:hover': {
                background: 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)',
                boxShadow: '0 6px 18px rgba(245,158,11,0.45)'
              },
              '&.Mui-disabled': {
                background: 'rgba(0,0,0,0.06)'
              }
            }}
          >
            {isEditingExisting ? 'Save' : 'Start Order'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Guest Details Sub-Modal ── */}
      <GuestDetailsModal
        open={guestDetailsOpen}
        onClose={() => setGuestDetailsOpen(false)}
        guestDetails={guestDetails}
        onSave={(details) => {
          setGuestDetails(details);
          onGuestDetailsChange?.(details);
        }}
      />
    </>
  );
}

CreateOrderDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  createOrderTarget: PropTypes.string,
  createOrderTargetName: PropTypes.string,
  isEditingExisting: PropTypes.bool,
  guestInputValue: PropTypes.string,
  waiters: PropTypes.array,
  createOrderWaiter: PropTypes.string,
  isCreateOrderValid: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onGuestInputChange: PropTypes.func.isRequired,
  onWaiterChange: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  onGuestDetailsChange: PropTypes.func
};