import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';

import { DISPLAY } from '../dineTheme';
import { GameTable, GoldButton, Score } from './gameUi';

const SIZE = 3;
const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 0];

const neighbours = (index) => {
  const row = Math.floor(index / SIZE);
  const col = index % SIZE;
  return [row > 0 && index - SIZE, row < SIZE - 1 && index + SIZE, col > 0 && index - 1, col < SIZE - 1 && index + 1].filter((n) => n !== false);
};

const swap = (list, a, b) => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

// Shuffled by real moves, so every puzzle can be solved.
function shuffled() {
  let tiles = SOLVED;
  let last = -1;
  for (let i = 0; i < 120; i += 1) {
    const blank = tiles.indexOf(0);
    const options = neighbours(blank).filter((n) => n !== last);
    tiles = swap(tiles, blank, options[Math.floor(Math.random() * options.length)]);
    last = blank;
  }
  return tiles.join() === SOLVED.join() ? shuffled() : tiles;
}

export default function SlidePuzzle() {
  const [tiles, setTiles] = useState(shuffled);
  const [moves, setMoves] = useState(0);
  const won = tiles.join() === SOLVED.join();

  const tap = (index) => {
    const blank = tiles.indexOf(0);
    if (won || !neighbours(blank).includes(index)) return;
    setTiles(swap(tiles, blank, index));
    setMoves((m) => m + 1);
  };

  return (
    <GameTable title={won ? 'Solved. Well played!' : 'Put the tiles in order, 1 to 8'}>
      <Score label="Moves" value={moves} />
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${SIZE}, 1fr)`, gap: 1, width: 'min(100%, 320px)' }}>
        {tiles.map((tile, index) => (
          <ButtonBase
            key={tile}
            aria-label={tile ? `Tile ${tile}` : 'Empty space'}
            onClick={() => tap(index)}
            sx={{ aspectRatio: '1', borderRadius: '18px', fontFamily: DISPLAY, fontSize: 34, fontWeight: 700, bgcolor: tile ? (won ? '#86efac' : '#fde9c8') : '#f7f3ec', color: '#173a31', boxShadow: tile ? 'inset 0 -5px 0 rgba(0,0,0,0.1)' : 'none' }}
          >
            {tile || ''}
          </ButtonBase>
        ))}
      </Box>
      <GoldButton
        onClick={() => {
          setTiles(shuffled());
          setMoves(0);
        }}
      >
        New puzzle
      </GoldButton>
    </GameTable>
  );
}
