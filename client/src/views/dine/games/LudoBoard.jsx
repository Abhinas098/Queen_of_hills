// Ludo. The board is a still drawing; tokens and dice are ordinary page elements moved with plain
// transitions, so a move never repaints the drawing (an animated, filtered SVG went black on phones).
import { memo, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';
import { GoldButton, INK, MUTED, PLAYER_COLORS } from './gameUi';

// The 52 shared squares as [column, row] on a 15 x 15 board, clockwise from red's start.
const TRACK = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14], [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8], [0, 7], [0, 6]
];
// Each colour's own lane to the middle, its yard corner and its resting place when home.
const LANES = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]]
];
const YARDS = [[0, 0], [9, 0], [9, 9], [0, 9]];
const HOMES = [[6.55, 7.5], [7.5, 6.55], [8.45, 7.5], [7.5, 8.45]];
const STARS = [8, 21, 34, 47];
const DOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const STEP_MS = 130;
const ROLL_MS = 550;

function placeOf(color, step, index) {
  if (step === -1) {
    const [x, y] = YARDS[color];
    return [x + 2 + (index % 2) * 2, y + 2 + Math.floor(index / 2) * 2];
  }
  if (step <= 50) return TRACK[(color * 13 + step) % 52].map((v) => v + 0.5);
  if (step <= 55) return LANES[color][step - 51].map((v) => v + 0.5);
  return HOMES[color];
}

const Board = memo(function Board() {
  return (
    <svg viewBox="0 0 15 15" width="100%" height="100%" aria-hidden style={{ display: 'block', background: '#ffffff' }}>
      {YARDS.map(([x, y], color) => (
        <g key={`yard-${x}-${y}`}>
          <rect x={x} y={y} width="6" height="6" fill={PLAYER_COLORS[color]} />
          <rect x={x + 0.8} y={y + 0.8} width="4.4" height="4.4" rx="0.9" fill="#ffffff" />
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} cx={x + 2 + (i % 2) * 2} cy={y + 2 + Math.floor(i / 2) * 2} r="0.62" fill={PLAYER_COLORS[color]} opacity="0.2" />
          ))}
        </g>
      ))}
      {TRACK.map(([x, y], i) => (
        <rect key={`t-${x}-${y}`} x={x} y={y} width="1" height="1" fill={i % 13 === 0 ? PLAYER_COLORS[i / 13] : '#ffffff'} stroke="#d5ccbb" strokeWidth="0.04" />
      ))}
      {LANES.map((lane, color) => lane.map(([x, y]) => <rect key={`l-${x}-${y}`} x={x} y={y} width="1" height="1" fill={PLAYER_COLORS[color]} stroke="#ffffff" strokeWidth="0.05" />))}
      {STARS.map((i) => (
        <text key={`s-${i}`} x={TRACK[i][0] + 0.5} y={TRACK[i][1] + 0.8} textAnchor="middle" fontSize="0.85" fill="#a89a7c">
          ★
        </text>
      ))}
      <polygon points="6,6 7.5,7.5 6,9" fill={PLAYER_COLORS[0]} />
      <polygon points="6,6 7.5,7.5 9,6" fill={PLAYER_COLORS[1]} />
      <polygon points="9,6 7.5,7.5 9,9" fill={PLAYER_COLORS[2]} />
      <polygon points="6,9 7.5,7.5 9,9" fill={PLAYER_COLORS[3]} />
    </svg>
  );
});

export function Die({ value, color }) {
  return (
    <Box
      role="img"
      aria-label={value ? `Dice shows ${value}` : 'Dice'}
      sx={{ width: 60, height: 60, p: '8px', borderRadius: '15px', bgcolor: '#fff', border: '3px solid', borderColor: color, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(3, 1fr)' }}
    >
      {value ? (
        Array.from({ length: 9 }, (_, cell) => <Box key={cell} sx={{ alignSelf: 'center', justifySelf: 'center', width: 8, height: 8, borderRadius: '50%', bgcolor: DOTS[value].includes(cell) ? INK : 'transparent' }} />)
      ) : (
        <Typography sx={{ gridArea: '1 / 1 / 4 / 4', alignSelf: 'center', textAlign: 'center', fontSize: 26, fontWeight: 800, color }}>?</Typography>
      )}
    </Box>
  );
}

Die.propTypes = { value: PropTypes.number, color: PropTypes.string };

// Faces flicker for a moment whenever a new roll arrives.
function useRollingFace(value, rollKey) {
  const [face, setFace] = useState(value);
  const seen = useRef(rollKey);
  useEffect(() => {
    if (seen.current === rollKey) {
      setFace(value);
      return undefined;
    }
    seen.current = rollKey;
    const spin = window.setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 80);
    const stop = window.setTimeout(() => {
      window.clearInterval(spin);
      setFace(value);
    }, ROLL_MS);
    return () => {
      window.clearInterval(spin);
      window.clearTimeout(stop);
    };
  }, [value, rollKey]);
  return face;
}

// Tokens walk square by square to where the server says they are; a token sent home jumps there.
function useWalking(target) {
  const [shown, setShown] = useState(target);
  const key = JSON.stringify(target);
  const shownKey = JSON.stringify(shown);
  useEffect(() => {
    if (key === shownKey) return undefined;
    const timer = window.setTimeout(() => {
      setShown((now) =>
        target.map((list, seat) =>
          list.map((to, index) => {
            const from = now[seat]?.[index];
            return from >= 0 && to > from && to - from <= 6 ? from + 1 : to;
          })
        )
      );
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [key, shownKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown.length === target.length ? shown : target;
}

const canMove = (step, dice) => (step === -1 ? dice === 6 : step < 56 && step + dice <= 56);

export default function LudoBoard({ state, you, busy, onPlay }) {
  const myTurn = state.turn === you && !state.winners;
  const choosing = myTurn && state.dice !== null;
  const walking = useWalking(state.tokens);
  const value = state.dice ?? state.lastRoll?.value ?? null;
  const face = useRollingFace(value, `${state.lastRoll?.seat}|${state.lastRoll?.value}|${state.note}`);

  // Tokens sharing a square sit a little apart.
  const stacked = new Map();
  const drawn = walking.flatMap((list, seat) =>
    list.map((step, index) => {
      const color = state.colors[seat];
      const [x, y] = placeOf(color, step, index);
      const key = `${x}:${y}`;
      const nth = stacked.get(key) || 0;
      stacked.set(key, nth + 1);
      const real = state.tokens[seat][index];
      return { seat, index, color, x: x + (nth % 3) * 0.24, y: y - Math.floor(nth / 3) * 0.24 - (nth % 3) * 0.1, active: choosing && seat === you && canMove(real, state.dice) };
    })
  );

  const turnColor = PLAYER_COLORS[state.colors[state.turn]];
  const canRoll = myTurn && state.dice === null && !busy;
  const roll = () => onPlay({ type: 'roll' });

  return (
    <Stack spacing={1.5} alignItems="center" sx={{ width: '100%' }}>
      <Box sx={{ width: 'min(100%, 440px)', p: '5px', borderRadius: '14px', bgcolor: turnColor, transition: 'background-color .3s' }}>
        <Box role="group" aria-label="Ludo board" sx={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: '10px', overflow: 'hidden', bgcolor: '#fff' }}>
          <Board />
          {drawn.map((token) => (
            <ButtonBase
              key={`${token.seat}-${token.index}`}
              disabled={!token.active || busy}
              aria-label={token.active ? `Move token ${token.index + 1}` : `Token ${token.index + 1}`}
              aria-hidden={!token.active}
              onClick={() => onPlay({ type: 'move', token: token.index })}
              sx={{
                position: 'absolute',
                left: `${(token.x / 15) * 100}%`,
                top: `${(token.y / 15) * 100}%`,
                width: '8.6%',
                height: '8.6%',
                borderRadius: '50%',
                transform: 'translate(-50%, -50%)',
                transition: `left ${STEP_MS}ms linear, top ${STEP_MS}ms linear`,
                zIndex: token.active ? 3 : 2,
                '@keyframes ludoHop': { from: { transform: 'translateY(0)' }, to: { transform: 'translateY(-18%)' } }
              }}
            >
              <Box
                sx={{
                  width: '72%',
                  height: '72%',
                  borderRadius: '50%',
                  bgcolor: PLAYER_COLORS[token.color],
                  border: '2px solid #fff',
                  boxShadow: token.active ? `0 0 0 2px ${INK}, 0 4px 6px rgba(0,0,0,0.35)` : '0 2px 3px rgba(0,0,0,0.35)',
                  animation: token.active ? 'ludoHop .45s ease-in-out infinite alternate' : 'none'
                }}
              />
            </ButtonBase>
          ))}
        </Box>
      </Box>

      {!state.winners && (
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: 'min(100%, 440px)', p: 1, borderRadius: '16px', bgcolor: '#f7f3ec' }}>
          <ButtonBase disabled={!canRoll} onClick={roll} aria-label="Roll with the dice" sx={{ borderRadius: '15px' }}>
            <Die value={face} color={turnColor} />
          </ButtonBase>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            {canRoll || (myTurn && state.dice === null) ? (
              <GoldButton fullWidth disabled={busy} onClick={roll}>
                Roll the dice
              </GoldButton>
            ) : (
              <>
                <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, color: INK }}>{choosing ? 'Tap a jumping token' : 'Waiting…'}</Typography>
                <Typography sx={{ fontSize: 12.5, color: MUTED }}>{choosing ? `You rolled ${state.dice}` : 'It is not your turn yet'}</Typography>
              </>
            )}
          </Box>
        </Stack>
      )}
    </Stack>
  );
}

LudoBoard.propTypes = { state: PropTypes.object.isRequired, you: PropTypes.number.isRequired, busy: PropTypes.bool, onPlay: PropTypes.func.isRequired };
