import PropTypes from 'prop-types';
import { useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { MONTHS, daysIn } from './specialCustomerParts';

// A calendar for a day and month, without a year, so there are no weekdays. value: { day, month },
// both '' when nothing is chosen.
export default function DayMonthPicker({ label, value, onChange }) {
  const [anchor, setAnchor] = useState(null);
  const [month, setMonth] = useState(1);
  const chosen = Boolean(value.day && value.month);

  const openCalendar = (event) => {
    setMonth(value.month || new Date().getMonth() + 1);
    setAnchor(event.currentTarget);
  };
  const step = (by) => setMonth((current) => ((current - 1 + by + 12) % 12) + 1);

  return (
    <>
      <Stack
        direction="row"
        alignItems="center"
        sx={{ bgcolor: '#fff', border: '1px solid', borderColor: anchor ? '#BE185D' : 'rgba(0,0,0,0.23)', borderRadius: 2, height: 40, pr: 0.5 }}
      >
        <ButtonBase
          onClick={openCalendar}
          aria-label={`Choose ${label}`}
          sx={{ flexGrow: 1, height: '100%', justifyContent: 'flex-start', gap: 1, px: 1.5, borderRadius: 2 }}
        >
          <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#BE185D' }} />
          <Typography variant="body2" sx={{ fontWeight: chosen ? 700 : 400, color: chosen ? '#1E293B' : '#94A3B8' }}>
            {chosen ? `${value.day} ${MONTHS[value.month - 1]}` : 'Select date'}
          </Typography>
        </ButtonBase>
        {chosen && (
          <IconButton size="small" onClick={() => onChange({ day: '', month: '' })} aria-label={`Clear ${label}`}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Stack>

      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { borderRadius: 3, p: 1.5, width: 280, maxWidth: 'calc(100vw - 24px)' } } }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
          <IconButton size="small" onClick={() => step(-1)} aria-label="Previous month">
            <ChevronLeftRoundedIcon />
          </IconButton>
          <Typography sx={{ fontWeight: 800 }}>{MONTHS[month - 1]}</Typography>
          <IconButton size="small" onClick={() => step(1)} aria-label="Next month">
            <ChevronRightRoundedIcon />
          </IconButton>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }}>
          {Array.from({ length: daysIn(month) }, (_, i) => i + 1).map((day) => {
            const selected = value.day === day && value.month === month;
            return (
              <ButtonBase
                key={day}
                onClick={() => {
                  onChange({ day, month });
                  setAnchor(null);
                }}
                aria-pressed={selected}
                sx={{
                  aspectRatio: '1',
                  borderRadius: '50%',
                  fontSize: 13,
                  fontWeight: selected ? 800 : 500,
                  color: selected ? '#fff' : '#1E293B',
                  bgcolor: selected ? '#BE185D' : 'transparent',
                  '&:hover': { bgcolor: selected ? '#9D174D' : '#FCE7F3' }
                }}
              >
                {day}
              </ButtonBase>
            );
          })}
        </Box>
      </Popover>
    </>
  );
}

DayMonthPicker.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.object.isRequired, onChange: PropTypes.func.isRequired };
