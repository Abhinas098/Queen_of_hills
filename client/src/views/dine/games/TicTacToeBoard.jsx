import PropTypes from 'prop-types';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';

import { DISPLAY } from '../dineTheme';
import { PLAYER_COLORS } from './gameUi';

const MARKS = ['✕', '◯'];

export default function TicTacToeBoard({ state, you, busy, onPlay }) {
  const myTurn = state.turn === you && !state.winners;
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.25, width: 'min(100%, 340px)' }}>
      {state.board.map((owner, cell) => (
        <ButtonBase
          key={cell}
          aria-label={owner === null ? `Empty square ${cell + 1}` : `Square ${cell + 1}: ${MARKS[owner]}`}
          disabled={!myTurn || busy || owner !== null}
          onClick={() => onPlay({ cell })}
          sx={{
            aspectRatio: '1',
            borderRadius: '18px',
            fontFamily: DISPLAY,
            fontWeight: 700,
            fontSize: 54,
            color: owner === null ? 'transparent' : PLAYER_COLORS[owner === 0 ? 0 : 3],
            bgcolor: state.line?.includes(cell) ? '#fde08a' : '#f7f3ec',
            boxShadow: 'inset 0 -5px 0 rgba(0,0,0,0.1)'
          }}
        >
          {owner === null ? '' : MARKS[owner]}
        </ButtonBase>
      ))}
    </Box>
  );
}

TicTacToeBoard.propTypes = { state: PropTypes.object.isRequired, you: PropTypes.number.isRequired, busy: PropTypes.bool, onPlay: PropTypes.func.isRequired };
