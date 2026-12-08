import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';
import { ghostButton, GameTable, GoldButton, Score } from './gameUi';

const WORDS = [
  ['THUKPA', 'A warm noodle soup from the hills'],
  ['PANEER', 'Fresh Indian cheese'],
  ['BIRYANI', 'Layered rice cooked slowly'],
  ['SAFFRON', 'A golden spice'],
  ['SAMOSA', 'A crisp filled triangle'],
  ['GINGER', 'It gives chai its kick'],
  ['TANDOOR', 'A very hot clay oven'],
  ['PICKLE', 'Tangy friend of a paratha'],
  ['NOODLES', 'Long and slurpy'],
  ['CINNAMON', 'A sweet bark'],
  ['COFFEE', 'Brewed from roasted beans'],
  ['DESSERT', 'The sweet ending']
];

const mix = (word) => {
  const letters = word.split('').map((letter, id) => ({ id, letter }));
  for (let i = letters.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  return letters.map((l) => l.letter).join('') === word ? mix(word) : letters;
};

const pick = (previous) => {
  let index = Math.floor(Math.random() * WORDS.length);
  if (index === previous) index = (index + 1) % WORDS.length;
  return { index, letters: mix(WORDS[index][0]) };
};

const tileSx = { width: 40, height: 50, borderRadius: '12px', fontFamily: DISPLAY, fontSize: 21, fontWeight: 700 };

export default function WordChest() {
  const [round, setRound] = useState(() => pick(-1));
  const [chosen, setChosen] = useState([]);
  const [score, setScore] = useState(0);
  const [word, hint] = WORDS[round.index];
  const spell = (ids) => ids.map((id) => round.letters.find((l) => l.id === id).letter).join('');
  const answer = spell(chosen);
  const solved = answer === word;
  const wrong = !solved && answer.length === word.length;

  const choose = (id) => {
    const next = [...chosen, id];
    setChosen(next);
    if (spell(next) === word) setScore((s) => s + 1);
  };
  const another = () => {
    setRound(pick(round.index));
    setChosen([]);
  };

  return (
    <GameTable title="Open the chest: unscramble the word">
      <Score label="Score" value={score} />
      <Typography sx={{ color: 'primary.main', fontWeight: 700, textAlign: 'center' }}>Clue: {hint}</Typography>
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} justifyContent="center">
        {word.split('').map((letter, index) => (
          <Box key={`${round.index}-${index}`} sx={{ ...tileSx, display: 'grid', placeItems: 'center', border: '2px solid', borderColor: solved ? '#22a35a' : wrong ? '#e5484d' : '#d8cfc0', bgcolor: '#fffdf9', color: '#1f1b16' }}>
            {answer[index] || ''}
          </Box>
        ))}
      </Stack>
      <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.75} justifyContent="center">
        {round.letters.map((l) => (
          <ButtonBase key={l.id} disabled={chosen.includes(l.id) || solved} onClick={() => choose(l.id)} sx={{ ...tileSx, bgcolor: '#f6c453', color: '#2a1c00', boxShadow: 'inset 0 -4px 0 rgba(0,0,0,0.18)', '&.Mui-disabled': { opacity: 0.25 } }}>
            {l.letter}
          </ButtonBase>
        ))}
      </Stack>
      <Typography role="status" sx={{ minHeight: 24, fontWeight: 800, color: solved ? '#15803d' : '#c2272d' }}>
        {solved ? 'The chest is open. Well done!' : wrong ? 'Not quite. Try again.' : ''}
      </Typography>
      <Stack direction="row" spacing={1}>
        <Button variant="outlined" sx={ghostButton} disabled={!chosen.length || solved} onClick={() => setChosen(chosen.slice(0, -1))}>
          Undo
        </Button>
        <GoldButton onClick={another}>{solved ? 'Next word' : 'Skip'}</GoldButton>
      </Stack>
    </GameTable>
  );
}
