import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';
import { GameTable, GoldButton, INK, Score } from './gameUi';
import { makeRound, RUSH_PENALTY, RUSH_SECONDS } from './foodGames';

// Serve the dish the guest asks for before the clock runs out. A wrong plate costs two seconds.
export default function KitchenRush() {
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(RUSH_SECONDS);
  const [served, setServed] = useState(0);
  const [best, setBest] = useState(0);
  const [round, setRound] = useState(() => makeRound());
  const [oops, setOops] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [running]);

  // The clock ran out.
  useEffect(() => {
    if (running && seconds <= 0) {
      setRunning(false);
      setBest((value) => Math.max(value, served));
    }
  }, [running, seconds, served]);

  const over = started.current && !running;

  const start = () => {
    started.current = true;
    setServed(0);
    setSeconds(RUSH_SECONDS);
    setOops('');
    setRound(makeRound());
    setRunning(true);
  };

  const pick = (dish) => {
    if (!running) return;
    if (dish.name === round.target.name) {
      setServed((value) => value + 1);
      setOops('');
      setRound((current) => makeRound(current.target.name));
    } else {
      setSeconds((value) => Math.max(0, value - RUSH_PENALTY));
      setOops(`That is ${dish.name}. -${RUSH_PENALTY}s`);
    }
  };

  const title = over ? "Time's up!" : running ? 'Serve the dish the guest asks for' : 'Serve as many dishes as you can in 30 seconds';

  return (
    <GameTable title={title}>
      <Box sx={{ display: 'flex', gap: 1.5 }}>
        <Score label="Time" value={`${seconds}s`} />
        <Score label="Served" value={served} />
        <Score label="Best" value={best} />
      </Box>
      {running ? (
        <>
          <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 20, color: INK, textAlign: 'center' }}>
            Order up: <span aria-hidden>{round.target.icon}</span> {round.target.name}
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1, width: 'min(100%, 340px)' }}>
            {round.tiles.map((dish) => (
              <ButtonBase
                key={dish.name}
                aria-label={dish.name}
                onClick={() => pick(dish)}
                sx={{
                  aspectRatio: '1',
                  borderRadius: '16px',
                  fontSize: 36,
                  bgcolor: '#fffdf7',
                  border: '2px solid #ece5da',
                  boxShadow: 'inset 0 -5px 0 rgba(0,0,0,0.08)'
                }}
              >
                {dish.icon}
              </ButtonBase>
            ))}
          </Box>
          <Typography role="status" sx={{ minHeight: 22, fontWeight: 700, fontSize: 14, color: '#e5484d' }}>
            {oops}
          </Typography>
        </>
      ) : (
        <>
          {over && (
            <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 17, color: INK, textAlign: 'center' }}>
              You served {served} {served === 1 ? 'dish' : 'dishes'}.
            </Typography>
          )}
          <GoldButton onClick={start}>{over ? 'Play again' : 'Start'}</GoldButton>
        </>
      )}
    </GameTable>
  );
}
