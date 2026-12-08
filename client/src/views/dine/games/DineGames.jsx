import { useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import { Heading } from '../DineParts';
import { DISPLAY } from '../dineTheme';
import FoodQuiz from './FoodQuiz';
import GameBoundary from './GameBoundary';
import KitchenRush from './KitchenRush';
import MemoryMatch from './MemoryMatch';
import OnlineGame, { TOGETHER } from './OnlineGame';
import SlidePuzzle from './SlidePuzzle';
import WordChest from './WordChest';

const SOLO = {
  words: { icon: '🗝️', name: 'Word Chest', text: 'Unscramble tasty words', Game: WordChest },
  puzzle: { icon: '🧩', name: 'Sliding Puzzle', text: 'Put eight tiles in order', Game: SlidePuzzle },
  memory: { icon: '🃏', name: 'Memory Match', text: 'Find the food pairs', Game: MemoryMatch },
  quiz: { icon: '🍽️', name: 'Food Quiz', text: 'Six quick questions about food', Game: FoodQuiz },
  rush: { icon: '👨‍🍳', name: 'Kitchen Rush', text: 'Serve the right dish in 30 seconds', Game: KitchenRush }
};

const SHADES = { ludo: '#e5484d', dots: '#2f6fed', tictactoe: '#8e4ec6', words: '#e08a1e', puzzle: '#12907f', memory: '#d6409f', quiz: '#2b8a3e', rush: '#e8590c' };

function Tile({ id, game, onClick }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        gap: 1.5,
        p: 1.25,
        width: '100%',
        justifyContent: 'flex-start',
        textAlign: 'left',
        borderRadius: '16px',
        bgcolor: '#fff',
        border: '1px solid #ece5da',
        boxShadow: '0 4px 12px rgba(60,45,20,0.06)'
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 48,
          height: 48,
          flexShrink: 0,
          borderRadius: '13px',
          display: 'grid',
          placeItems: 'center',
          fontSize: 25,
          bgcolor: `${SHADES[id]}1f`
        }}
      >
        {game.icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 15, lineHeight: 1.25, color: '#1f1b16' }}>{game.name}</Typography>
        <Typography sx={{ fontSize: 12.5, color: '#756c61' }}>{game.text}</Typography>
      </Box>
      <Box sx={{ px: 1.5, py: 0.5, borderRadius: 99, fontSize: 12, fontWeight: 800, color: '#fff', bgcolor: SHADES[id] }}>Play</Box>
    </ButtonBase>
  );
}

Tile.propTypes = { id: PropTypes.string, game: PropTypes.object, onClick: PropTypes.func };

// Something to pass the time while the kitchen cooks.
export default function DineGames({ api, ready, join, tableGames = [], onClose, onSeeOrder }) {
  const [key, setKey] = useState(join?.game || '');
  // The friend's game tapped to join.
  const [joining, setJoining] = useState(join || null);
  const theme = useTheme();
  const solo = SOLO[key];
  const together = TOGETHER[key];
  const title = (solo || together)?.name || 'Play while we cook';

  return (
    <Dialog
      open
      fullScreen
      onClose={onClose}
      PaperProps={{ sx: { bgcolor: '#f7f3ec' } }}
      slotProps={{ backdrop: { sx: { backdropFilter: 'none', WebkitBackdropFilter: 'none', bgcolor: '#f7f3ec' } } }}
    >
      {/* The dialog is outside the page's box, so it is given the page's fonts again. */}
      <ThemeProvider theme={theme}>
        <Box sx={{ maxWidth: 640, width: '100%', mx: 'auto', p: 2, fontFamily: theme.typography.fontFamily }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
            {key && (
              <IconButton
                aria-label="All games"
                onClick={() => {
                  setKey('');
                  setJoining(null);
                }}
              >
                <ArrowBackRoundedIcon />
              </IconButton>
            )}
            <Heading sx={{ flex: 1 }}>{title}</Heading>
            <IconButton aria-label="Close games" onClick={onClose}>
              <CloseRoundedIcon />
            </IconButton>
          </Stack>
          {ready && (
            <Alert
              severity="success"
              sx={{ mb: 2 }}
              action={
                <Button color="inherit" size="small" onClick={onSeeOrder}>
                  See order
                </Button>
              }
            >
              Your order is ready!
            </Alert>
          )}
          <GameBoundary key={key || 'hub'}>
            {together && <OnlineGame key={key} api={api} game={key} joinId={joining?.game === key ? joining.id : ''} />}
            {solo && <solo.Game />}
          </GameBoundary>
          {!key && (
            <Stack spacing={2.5}>
              {tableGames.map((room) => (
                <Alert
                  key={room.id}
                  severity="info"
                  sx={{ alignItems: 'center' }}
                  action={
                    <Button
                      variant="contained"
                      size="small"
                      onClick={() => {
                        setJoining(room);
                        setKey(room.game);
                      }}
                    >
                      Join
                    </Button>
                  }
                >
                  <strong>{room.by}</strong> started {TOGETHER[room.game]?.name} at your table · {room.players}/{room.max} joined
                </Alert>
              ))}
              <Box>
                <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 15, mb: 1 }}>
                  Play together · one starts, the others tap Join
                </Typography>
                <Box sx={{ display: 'grid', gap: 1 }}>
                  {Object.entries(TOGETHER).map(([id, game]) => (
                    <Tile key={id} id={id} game={game} onClick={() => setKey(id)} />
                  ))}
                </Box>
              </Box>
              <Box>
                <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 15, mb: 1 }}>Play on your own</Typography>
                <Box sx={{ display: 'grid', gap: 1 }}>
                  {Object.entries(SOLO).map(([id, game]) => (
                    <Tile key={id} id={id} game={game} onClick={() => setKey(id)} />
                  ))}
                </Box>
              </Box>
            </Stack>
          )}
        </Box>
      </ThemeProvider>
    </Dialog>
  );
}

DineGames.propTypes = {
  api: PropTypes.object.isRequired,
  ready: PropTypes.bool,
  join: PropTypes.object,
  tableGames: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onSeeOrder: PropTypes.func.isRequired
};
