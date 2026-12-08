import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';

import { GameTable, GoldButton, Score } from './gameUi';

const FOODS = ['🍜', '🍕', '🍔', '🍰', '🍵', '🥭', '🌶️', '🍩'];

const deal = () => {
  const cards = [...FOODS, ...FOODS];
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
};

export default function MemoryMatch() {
  const [cards, setCards] = useState(deal);
  const [up, setUp] = useState([]);
  const [found, setFound] = useState([]);
  const [turns, setTurns] = useState(0);
  const won = found.length === cards.length;

  useEffect(() => {
    if (up.length !== 2) return undefined;
    const match = cards[up[0]] === cards[up[1]];
    const timer = setTimeout(
      () => {
        if (match) setFound((list) => [...list, ...up]);
        setUp([]);
        setTurns((t) => t + 1);
      },
      match ? 300 : 800
    );
    return () => clearTimeout(timer);
  }, [up, cards]);

  return (
    <GameTable title={won ? 'All pairs found!' : 'Find the matching pairs'}>
      <Score label="Turns" value={turns} />
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1, width: 'min(100%, 340px)' }}>
        {cards.map((card, index) => {
          const shown = up.includes(index) || found.includes(index);
          return (
            <ButtonBase
              key={`${card}-${index}`}
              aria-label={shown ? card : `Hidden card ${index + 1}`}
              onClick={() => !shown && up.length < 2 && setUp([...up, index])}
              sx={{ aspectRatio: '1', borderRadius: '16px', fontSize: 32, bgcolor: shown ? '#fffdf7' : '#f6c453', border: '3px solid', borderColor: found.includes(index) ? '#4ade80' : 'transparent', boxShadow: 'inset 0 -5px 0 rgba(0,0,0,0.14)' }}
            >
              {shown ? card : ''}
            </ButtonBase>
          );
        })}
      </Box>
      <GoldButton
        onClick={() => {
          setCards(deal());
          setUp([]);
          setFound([]);
          setTurns(0);
        }}
      >
        Shuffle again
      </GoldButton>
    </GameTable>
  );
}
