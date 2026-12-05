import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';

const URGENT_SECONDS = 60;

const secondsUntil = (endsAt) => Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));

// A ring that empties as the grace time runs out, with the time left inside. It turns red and pulses
// in the last minute.
export default function GraceCountdown({ endsAt, totalSeconds }) {
  const [left, setLeft] = useState(() => secondsUntil(endsAt));

  useEffect(() => {
    setLeft(secondsUntil(endsAt));
    const timer = window.setInterval(() => setLeft(secondsUntil(endsAt)), 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  const urgent = left <= URGENT_SECONDS;
  const color = urgent ? '#DC2626' : '#6D28D9';
  const percent = totalSeconds > 0 ? Math.min(100, (left / totalSeconds) * 100) : 100;
  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <Box
      role="timer"
      aria-label={`${text} of grace time left`}
      sx={{
        position: 'relative',
        width: 46,
        height: 46,
        flexShrink: 0,
        borderRadius: '50%',
        '@keyframes gracePulse': {
          '0%, 100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(220,38,38,0.35)' },
          '50%': { transform: 'scale(1.08)', boxShadow: '0 0 0 6px rgba(220,38,38,0)' }
        },
        animation: urgent ? 'gracePulse 1s ease-in-out infinite' : 'none',
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
      }}
    >
      {/* The faint full circle behind the part that is left. */}
      <CircularProgress variant="determinate" value={100} size={46} thickness={4} sx={{ position: 'absolute', color: '#E2E8F0' }} />
      <CircularProgress
        variant="determinate"
        value={percent}
        size={46}
        thickness={4}
        sx={{ position: 'absolute', color, '& .MuiCircularProgress-circle': { transition: 'stroke-dashoffset 1s linear', strokeLinecap: 'round' } }}
      />
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 900, color, fontVariantNumeric: 'tabular-nums' }}>{text}</Typography>
      </Box>
    </Box>
  );
}

GraceCountdown.propTypes = { endsAt: PropTypes.string.isRequired, totalSeconds: PropTypes.number };
