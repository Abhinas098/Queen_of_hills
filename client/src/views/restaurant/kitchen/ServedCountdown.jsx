import { useState } from 'react';
import PropTypes from 'prop-types';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

const RADIUS = 9;
const LENGTH = 2 * Math.PI * RADIUS;

// How far into the countdown it already is, read once so a re-render never restarts the animation.
function useElapsed(leavesAt, totalMs) {
  const [elapsed] = useState(() => Math.min(totalMs, Math.max(0, totalMs - (leavesAt - Date.now()))));
  return elapsed;
}

// The ring and number on a served ticket's button. The card re-renders every second.
export function CountdownRing({ leavesAt, totalMs }) {
  const elapsed = useElapsed(leavesAt, totalMs);
  const seconds = Math.min(totalMs / 1000, Math.max(0, Math.ceil((leavesAt - Date.now()) / 1000)));

  return (
    <Box sx={{ position: 'relative', width: 22, height: 22, display: 'grid', placeItems: 'center' }}>
      <Box
        component="svg"
        viewBox="0 0 22 22"
        sx={{
          position: 'absolute',
          inset: 0,
          transform: 'rotate(-90deg)',
          '@keyframes kdsRingDrain': { from: { strokeDashoffset: 0 }, to: { strokeDashoffset: LENGTH } }
        }}
      >
        <circle cx="11" cy="11" r={RADIUS} fill="none" stroke="#E2E8F0" strokeWidth="2.5" />
        <Box
          component="circle"
          cx="11"
          cy="11"
          r={RADIUS}
          sx={{
            fill: 'none',
            stroke: '#059669',
            strokeWidth: 2.5,
            strokeLinecap: 'round',
            strokeDasharray: LENGTH,
            animation: `kdsRingDrain ${totalMs}ms linear -${elapsed}ms forwards`
          }}
        />
      </Box>
      {/* The key restarts the small "pop" each second. */}
      <Typography
        key={seconds}
        component="span"
        sx={{
          fontSize: '0.62rem',
          fontWeight: 900,
          color: '#047857',
          lineHeight: 1,
          animation: 'kdsSecondPop 0.35s ease-out',
          '@keyframes kdsSecondPop': { from: { transform: 'scale(1.7)', opacity: 0.2 }, to: { transform: 'scale(1)', opacity: 1 } }
        }}
      >
        {seconds}
      </Typography>
    </Box>
  );
}

// The shrinking line along the bottom edge of the card.
export function CountdownBar({ leavesAt, totalMs }) {
  const elapsed = useElapsed(leavesAt, totalMs);

  return (
    <Box
      sx={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 4,
        bgcolor: '#059669',
        transformOrigin: 'left',
        zIndex: 2,
        animation: `kdsBarDrain ${totalMs}ms linear -${elapsed}ms forwards`,
        '@keyframes kdsBarDrain': { from: { transform: 'scaleX(1)' }, to: { transform: 'scaleX(0)' } }
      }}
    />
  );
}

CountdownRing.propTypes = { leavesAt: PropTypes.number.isRequired, totalMs: PropTypes.number.isRequired };
CountdownBar.propTypes = { leavesAt: PropTypes.number.isRequired, totalMs: PropTypes.number.isRequired };
