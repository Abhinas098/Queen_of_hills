import { useRef, useState } from 'react';
import dayjs from 'dayjs';
import { useDispatch, useSelector } from 'react-redux';

// material-ui
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import ClickAwayListener from '@mui/material/ClickAwayListener';
import Paper from '@mui/material/Paper';
import Popper from '@mui/material/Popper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';

// project imports
import Transitions from '../../../../ui-component/extended/Transitions';
import useAuth from '../../../../hooks/useAuth';
import { normalizeRole } from '../../../../utils/accessControl';
import { advanceBusinessDate } from '../../../../store/slices/businessDate';
import { openSnackbar } from '../../../../store/slices/snackbar';

// assets
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';

// Business Date (2026-08-11) — shared operating-day chip. Read-only for everyone; only a Super
// Admin can click it, and only to correct it to exactly yesterday (2026-10-30, agent.md —
// Sinclairs Bill Date drift fix: unrestricted Manager/arbitrary-date access let a bill's Bill
// Date land far from its real payment date). Role/date gating here is a UI convenience only, the
// real enforcement is server-side (PATCH /api/v1/business-date, checkAccess([SUPER_ADMIN]) at the
// route + assertBusinessDateEditAllowed inside the controller, which also rejects an already
// Day-End-locked date) — same belongs-to-both-layers pattern as BillingRegister.jsx's
// canEditBilling.
//
// Auto-rollover (2026-08-22) — the date now auto-tracks the real IST date once per real day with
// no action needed (server/utils/businessDate.js), so this popper is now for a single-day
// correction only: Manager has no access at all, and the date picker only ever offers yesterday.
export default function BusinessDateSection() {
  const theme = useTheme();
  const downSM = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();

  const { user } = useAuth();
  const normalizedUserRole = normalizeRole(user?.role);
  const canAdvance = ['super admin', 'super-admin', 'admin'].includes(normalizedUserRole);
  const yesterday = dayjs().subtract(1, 'day');

  const businessDate = useSelector((state) => state.businessDate.date);
  const advancing = useSelector((state) => state.businessDate.advancing);

  const [open, setOpen] = useState(false);
  const [pickerValue, setPickerValue] = useState(null);
  const anchorRef = useRef(null);

  if (!businessDate) return null;

  const handleToggle = () => {
    if (!canAdvance) return;
    setPickerValue(yesterday);
    setOpen((prev) => !prev);
  };

  const handleClose = (event) => {
    if (anchorRef.current && anchorRef.current.contains(event.target)) return;
    setOpen(false);
  };

  const handleAdvance = async () => {
    if (!pickerValue) return;
    const nextDate = pickerValue.format('YYYY-MM-DD');
    try {
      await dispatch(advanceBusinessDate(nextDate)).unwrap();
      setOpen(false);
      dispatch(openSnackbar({ open: true, message: `Business date set to ${dayjs(nextDate).format('DD MMM YYYY')}`, variant: 'alert', alert: { color: 'success' } }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to set business date', variant: 'alert', alert: { color: 'error' } }));
    }
  };

  return (
    <Box sx={{ ml: { xs: 0.5, sm: 2 } }}>
      <Chip
        ref={anchorRef}
        icon={<EventAvailableRoundedIcon sx={{ fontSize: 18 }} />}
        label={downSM ? dayjs(businessDate).format('DD MMM') : `Business Date: ${dayjs(businessDate).format('DD MMM YYYY')}`}
        onClick={canAdvance ? handleToggle : undefined}
        clickable={canAdvance}
        size="small"
        sx={{
          fontWeight: 700,
          bgcolor: theme.palette.mode === 'dark' ? 'dark.main' : 'primary.light',
          color: 'primary.dark',
          '& .MuiChip-icon': { color: 'primary.dark' },
        }}
      />

      {canAdvance && (
        <Popper
          placement={downSM ? 'bottom-end' : 'bottom'}
          open={open}
          anchorEl={anchorRef.current}
          role={undefined}
          transition
          disablePortal
          sx={{ zIndex: 1300 }}
          modifiers={[{ name: 'offset', options: { offset: [0, 12] } }]}
        >
          {({ TransitionProps }) => (
            <ClickAwayListener onClickAway={handleClose}>
              <Transitions position="top-right" in={open} {...TransitionProps}>
                <Paper elevation={16} sx={{ p: 2, width: downSM ? 260 : 280, borderRadius: 2 }}>
                  <Stack spacing={1.5}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      Correct Business Date
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Current: {dayjs(businessDate).format('DD MMM YYYY')}. Can only be corrected to
                      yesterday ({yesterday.format('DD MMM YYYY')}) — rejected if that date has
                      already been closed via Day End. Affects new bills across Hotel, Restaurant,
                      and Banquet.
                    </Typography>
                    <LocalizationProvider dateAdapter={AdapterDayjs}>
                      <DatePicker
                        label="New Business Date"
                        value={pickerValue}
                        onChange={(value) => setPickerValue(value)}
                        minDate={yesterday}
                        maxDate={yesterday}
                        slotProps={{ textField: { fullWidth: true, size: 'small' } }}
                      />
                    </LocalizationProvider>
                    <Button
                      variant="contained"
                      size="small"
                      disabled={advancing || !pickerValue}
                      onClick={handleAdvance}
                      sx={{ borderRadius: 2 }}
                    >
                      {advancing ? 'Saving…' : 'Save'}
                    </Button>
                  </Stack>
                </Paper>
              </Transitions>
            </ClickAwayListener>
          )}
        </Popper>
      )}
    </Box>
  );
}
