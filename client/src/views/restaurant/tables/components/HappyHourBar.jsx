import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';

import GraceCountdown from './GraceCountdown';

const timeText = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

// Order header bar: shown while an offer is running, or while Happy Hour is off for this order.
// onSwitch is absent for staff who may not change it; they only see the state.
export default function HappyHourBar({ running, endsAt, grace, graceSeconds, off, busy, onSwitch }) {
  if (!running && !off) return null;

  // In grace time `off` is true until staff turn it on.
  const title = grace ? 'Happy Hour ended' : 'Happy Hour Running';
  const showOff = off && !grace;
  const graceHint = off ? 'Turn on to apply the offer' : 'Grace time on';

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        px: 1.5,
        py: 0.5,
        borderRadius: '14px',
        border: '1.5px solid',
        borderColor: off ? '#CBD5E1' : '#C4B5FD',
        bgcolor: off ? '#F8FAFC' : '#F5F3FF'
      }}
    >
      {grace && <GraceCountdown endsAt={endsAt} totalSeconds={graceSeconds} />}
      <Box>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 900, color: off ? '#64748B' : '#5B21B6' }}>
          {showOff ? 'Happy Hour is off for this order' : title}
        </Typography>
        {!showOff && endsAt && (
          <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#4C1D95' }}>
            {grace ? `${graceHint} · ` : ''}Till {timeText(endsAt)}
          </Typography>
        )}
      </Box>
      {onSwitch && (
        <Switch
          size="small"
          sx={{
            '& .MuiSwitch-switchBase.Mui-checked': { color: '#6D28D9' },
            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: '#6D28D9' }
          }}
          checked={!off}
          disabled={busy}
          onChange={(e) => onSwitch(e.target.checked)}
          inputProps={{ 'aria-label': 'Happy Hour for this order' }}
        />
      )}
    </Box>
  );
}

HappyHourBar.propTypes = {
  running: PropTypes.bool.isRequired,
  endsAt: PropTypes.string,
  grace: PropTypes.bool,
  graceSeconds: PropTypes.number,
  off: PropTypes.bool.isRequired,
  busy: PropTypes.bool,
  onSwitch: PropTypes.func
};
