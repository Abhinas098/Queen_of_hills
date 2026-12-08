import PropTypes from 'prop-types';
import Box from '@mui/material/Box';

import { PLAYER_COLORS } from './gameUi';

const GAP = 22;
const PAD = 8;

export default function DotsBoard({ state, names, you, busy, onPlay }) {
  const n = state.size;
  const myTurn = state.turn === you && !state.winners && !busy;
  const side = n * GAP + PAD * 2;

  // One line between two dots: a wide invisible strip takes the finger.
  const edge = (kind, index, x1, y1, x2, y2) => {
    const owner = state[kind][index];
    const open = owner === null && myTurn;
    const play = () => onPlay({ edge: kind, index });
    const across = kind === 'h';
    return (
      <g
        key={`${kind}${index}`}
        role={open ? 'button' : undefined}
        tabIndex={open ? 0 : undefined}
        aria-label={open ? `Draw line ${kind === 'h' ? 'across' : 'down'} ${index + 1}` : undefined}
        onClick={open ? play : undefined}
        onKeyDown={open ? (e) => e.key === 'Enter' && play() : undefined}
        style={{ cursor: open ? 'pointer' : 'default' }}
      >
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={owner === null ? '#d9d1bf' : PLAYER_COLORS[owner]} strokeWidth={owner === null ? 1.4 : 3} strokeLinecap="round" strokeDasharray={owner === null ? '2 2.5' : undefined} />
        <rect x={across ? x1 + 3 : x1 - 6} y={across ? y1 - 6 : y1 + 3} width={across ? GAP - 6 : 12} height={across ? 12 : GAP - 6} fill="transparent" />
      </g>
    );
  };
  const at = (i) => PAD + i * GAP;

  return (
    <Box sx={{ width: 'min(100%, 400px)', p: 1, borderRadius: '16px', bgcolor: '#fffdf9', border: '1px solid #ece5da' }}>
      <svg viewBox={`0 0 ${side} ${side}`} width="100%" role="group" aria-label="Dots and boxes board" style={{ display: 'block' }}>
        {state.boxes.map((owner, box) => {
          if (owner === null) return null;
          const x = at(box % n);
          const y = at(Math.floor(box / n));
          return (
            <g key={box}>
              <rect x={x + 1.5} y={y + 1.5} width={GAP - 3} height={GAP - 3} rx="3" fill={PLAYER_COLORS[owner]} opacity="0.22" />
              <text x={x + GAP / 2} y={y + GAP / 2 + 3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill={PLAYER_COLORS[owner]}>
                {names[owner]?.charAt(0).toUpperCase()}
              </text>
            </g>
          );
        })}
        {state.h.map((_, i) => edge('h', i, at(i % n), at(Math.floor(i / n)), at((i % n) + 1), at(Math.floor(i / n))))}
        {state.v.map((_, i) => edge('v', i, at(i % (n + 1)), at(Math.floor(i / (n + 1))), at(i % (n + 1)), at(Math.floor(i / (n + 1)) + 1)))}
        {Array.from({ length: (n + 1) * (n + 1) }, (_, i) => (
          <circle key={i} cx={at(i % (n + 1))} cy={at(Math.floor(i / (n + 1)))} r="2.6" fill="#173a31" />
        ))}
      </svg>
    </Box>
  );
}

DotsBoard.propTypes = { state: PropTypes.object.isRequired, names: PropTypes.array.isRequired, you: PropTypes.number.isRequired, busy: PropTypes.bool, onPlay: PropTypes.func.isRequired };
