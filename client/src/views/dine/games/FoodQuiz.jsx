import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';
import { GameTable, GoldButton, INK, Score } from './gameUi';
import { pickQuestions, QUIZ_LENGTH } from './foodGames';

const RIGHT = '#22a35a';
const WRONG = '#e5484d';

export default function FoodQuiz() {
  const [questions, setQuestions] = useState(() => pickQuestions());
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState('');
  const [score, setScore] = useState(0);

  const done = index >= questions.length;
  const current = questions[index];
  const answered = Boolean(chosen);

  const choose = (option) => {
    if (answered) return;
    setChosen(option);
    if (option === current.answer) setScore((value) => value + 1);
  };

  const restart = () => {
    setQuestions(pickQuestions());
    setIndex(0);
    setChosen('');
    setScore(0);
  };

  if (done) {
    const verdict =
      score === QUIZ_LENGTH ? 'Perfect! A true foodie.' : score >= QUIZ_LENGTH / 2 ? 'Tasty score!' : 'Keep tasting, try again!';
    return (
      <GameTable title="Quiz finished">
        <Score label="Your score" value={`${score} / ${questions.length}`} />
        <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 17, color: INK, textAlign: 'center' }}>{verdict}</Typography>
        <GoldButton onClick={restart}>Play again</GoldButton>
      </GameTable>
    );
  }

  return (
    <GameTable title={`Question ${index + 1} of ${questions.length}`}>
      <Score label="Score" value={score} />
      <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 18, textAlign: 'center', color: INK, minHeight: 56 }}>
        {current.q}
      </Typography>
      <Box sx={{ display: 'grid', gap: 1, width: '100%', maxWidth: 380 }}>
        {current.options.map((option) => {
          const isAnswer = option === current.answer;
          const isChosen = option === chosen;
          const color = answered && isAnswer ? RIGHT : answered && isChosen ? WRONG : '';
          return (
            <ButtonBase
              key={option}
              disabled={answered}
              onClick={() => choose(option)}
              sx={{
                justifyContent: 'flex-start',
                px: 2,
                py: 1.4,
                borderRadius: '14px',
                fontWeight: 700,
                fontSize: 15,
                color: color ? '#fff' : INK,
                bgcolor: color || '#f7f3ec',
                border: '2px solid',
                borderColor: color || '#ece5da',
                '&.Mui-disabled': { color: color ? '#fff' : INK, opacity: color || isChosen ? 1 : 0.55 }
              }}
            >
              {option}
            </ButtonBase>
          );
        })}
      </Box>
      <Typography role="status" sx={{ minHeight: 22, fontWeight: 700, fontSize: 14, color: chosen === current.answer ? RIGHT : WRONG }}>
        {answered ? (chosen === current.answer ? 'Correct!' : `Not quite. It is ${current.answer}.`) : ''}
      </Typography>
      <GoldButton
        disabled={!answered}
        onClick={() => {
          setIndex((value) => value + 1);
          setChosen('');
        }}
      >
        {index + 1 === questions.length ? 'See my score' : 'Next question'}
      </GoldButton>
    </GameTable>
  );
}
