// A game played together: pick or make a room, wait for friends (this table or another), play.
import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { DISPLAY } from '../dineTheme';
import DotsBoard from './DotsBoard';
import { ghostButton, GameTable, GoldButton, INK, LINE, MUTED, PLAYER_COLORS } from './gameUi';
import LudoBoard from './LudoBoard';
import TicTacToeBoard from './TicTacToeBoard';

export const TOGETHER = {
  ludo: { name: 'Ludo', icon: '🎲', text: '2 to 4 players', max: 4, Board: LudoBoard },
  dots: { name: 'Dots & Boxes', icon: '🟦', text: '2 to 4 players', max: 4, Board: DotsBoard },
  tictactoe: { name: 'Tic Tac Toe', icon: '❌', text: '2 players', max: 2, Board: TicTacToeBoard }
};

const POLL_MS = 1500;
const colorOf = (room, seat) => PLAYER_COLORS[room.game === 'ludo' && room.state ? room.state.colors[seat] : room.game === 'tictactoe' ? [0, 3][seat] : seat];

// On the player's own turn their name is not repeated back to them.
function titleOf(room) {
  if (room.status === 'waiting') return 'Waiting for players…';
  const { winners, turn, note } = room.state;
  if (winners || turn !== room.you) return note;
  const before = note.replace(`${room.players[turn].name}'s turn.`, '').trim();
  return before ? `${before} Your turn!` : 'Your turn!';
}

function Players({ room }) {
  const { state } = room;
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, width: '100%', maxWidth: 440 }}>
      {room.players.map((player, seat) => {
        const turn = room.status === 'playing' && !state.winners && state.turn === seat;
        const boxes = room.game === 'dots' && state ? state.boxes.filter((owner) => owner === seat).length : null;
        const home = room.game === 'ludo' && state ? state.tokens[seat].filter((step) => step === 56).length : null;
        return (
          <Stack
            key={seat}
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{ px: 1.25, py: 0.75, minWidth: 0, borderRadius: '12px', color: INK, bgcolor: turn ? '#fff' : '#f7f3ec', border: '2px solid', borderColor: turn ? colorOf(room, seat) : 'transparent' }}
          >
            <Box sx={{ width: 14, height: 14, flexShrink: 0, borderRadius: '50%', bgcolor: colorOf(room, seat) }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontSize: 13, fontWeight: 800, lineHeight: 1.2, color: 'inherit' }}>
                {player.name}
                {seat === room.you ? ' (you)' : ''}
              </Typography>
              <Typography noWrap sx={{ fontSize: 11, color: MUTED }}>
                {player.bot ? 'Computer' : `Table ${player.tableName}`}
                {boxes !== null && ` · ${boxes} boxes`}
                {home !== null && ` · ${home}/4 home`}
              </Typography>
            </Box>
          </Stack>
        );
      })}
    </Box>
  );
}

Players.propTypes = { room: PropTypes.object.isRequired };

export default function OnlineGame({ api, game, joinId = '' }) {
  const info = TOGETHER[game];
  const [name, setName] = useState(() => localStorage.getItem('dineName') || '');
  const [lobby, setLobby] = useState(null);
  const [room, setRoom] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needName, setNeedName] = useState(false);
  const version = useRef(0);
  const nameField = useRef(null);
  // The friend's game still to be joined, once a name is there.
  const wanted = useRef(joinId);

  const show = useCallback((next) => {
    // An answer older than what is on screen is dropped.
    if (next && next.version < version.current) return;
    version.current = next?.version || 0;
    setRoom(next);
  }, []);

  const loadLobby = useCallback(
    () =>
      api.games
        .rooms()
        .then(setLobby)
        .catch((failure) => setError(failure.message)),
    [api]
  );

  // Back to a game this phone is already in.
  useEffect(() => {
    api.games
      .rooms()
      .then((data) => {
        setLobby(data);
        const saved = (localStorage.getItem('dineName') || '').trim();
        if (wanted.current && saved) {
          api.games
            .join(wanted.current, saved)
            .then(show)
            .catch((failure) => setError(failure.message));
          return;
        }
        if (wanted.current) setNeedName(true);
        const mine = data.mine.find((entry) => entry.game === game);
        if (mine && !wanted.current) show(mine);
      })
      .catch((failure) => setError(failure.message));
  }, [api, game, show]);

  const roomId = room?.id;
  useEffect(() => {
    let stopped = false;
    let timer = null;
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        if (!roomId) await loadLobby();
        else {
          try {
            const next = await api.games.room(roomId, version.current);
            if (!stopped && !next.unchanged) show(next);
          } catch (failure) {
            if (!stopped && failure.status === 404) {
              show(null);
              setError(failure.message);
            }
          }
        }
      }
      if (!stopped) timer = window.setTimeout(tick, roomId ? POLL_MS : 4000);
    };
    timer = window.setTimeout(tick, roomId ? POLL_MS : 4000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [api, roomId, loadLobby, show]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
      if (roomId && failure.status === 409) {
        version.current = 0;
        api.games.room(roomId, 0).then(show).catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };

  const enter = (action) =>
    run(async () => {
      localStorage.setItem('dineName', name.trim());
      version.current = 0;
      show(await action());
    });

  // Without a name the button says what is missing instead of sitting there switched off.
  const withName = (action) => {
    if (name.trim()) enter(action);
    else {
      setNeedName(true);
      nameField.current?.focus();
    }
  };

  const leave = () =>
    run(async () => {
      await api.games.leave(roomId);
      show(null);
      await loadLobby();
    });

  if (!room) {
    const open = (lobby?.open || []).filter((entry) => entry.game === game);
    const here = open.filter((entry) => entry.players[0]?.tableName === lobby.table);
    return (
      <GameTable title={`${info.name} · play with friends`}>
        {error && <Alert severity="warning" sx={{ width: '100%' }}>{error}</Alert>}
        <Stack spacing={0.75} sx={{ width: '100%', maxWidth: 360 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: MUTED }}>
            Your name *
          </Typography>
          <TextField
            fullWidth
            size="small"
            inputRef={nameField}
            value={name}
            error={needName && !name.trim()}
            onChange={(e) => setName(e.target.value.slice(0, 20))}
            slotProps={{ htmlInput: { 'aria-label': 'Your name' } }}
          />
          {needName && !name.trim() && <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'error.main' }}>Type your name, then tap Join or Start.</Typography>}
        </Stack>
        {here.length > 0 ? (
          <Typography sx={{ fontSize: 14, fontWeight: 700, color: 'primary.main', textAlign: 'center' }}>Your table already has a game. Tap JOIN below to play together.</Typography>
        ) : (
          <GoldButton disabled={busy} onClick={() => withName(() => api.games.create(game, name.trim()))} sx={{ width: '100%', maxWidth: 360 }}>
            Start a new game
          </GoldButton>
        )}
        <Typography sx={{ fontFamily: DISPLAY, fontWeight: 600, color: INK, pt: 1 }}>Games waiting for players</Typography>
        {!lobby && <CircularProgress />}
        {lobby && !open.length && (
          <Typography sx={{ fontSize: 13.5, color: MUTED, textAlign: 'center' }}>None yet. Start one, and friends at this or any other table can join.</Typography>
        )}
        <Stack spacing={1} sx={{ width: '100%', maxWidth: 360 }}>
          {open.map((entry) => (
            <ButtonBase
              key={entry.id}
              disabled={busy}
              onClick={() => withName(() => api.games.join(entry.id, name.trim()))}
              sx={{ justifyContent: 'space-between', gap: 1.5, p: 1.5, borderRadius: '14px', bgcolor: '#fff', border: `1px solid ${LINE}`, color: INK, textAlign: 'left' }}
            >
              <Box>
                <Typography sx={{ fontWeight: 800 }}>{entry.players[0]?.name}&apos;s game</Typography>
                <Typography sx={{ fontSize: 12.5, color: '#756c61' }}>
                  Table {entry.players[0]?.tableName}
                  {entry.players[0]?.tableName === lobby.table ? ' · your table' : ''} · {entry.players.length}/{info.max} players
                </Typography>
              </Box>
              <Typography sx={{ fontFamily: DISPLAY, fontWeight: 700, color: 'primary.main' }}>JOIN</Typography>
            </ButtonBase>
          ))}
        </Stack>
        {here.length > 0 && (
          <Button size="small" sx={{ color: MUTED }} disabled={busy} onClick={() => withName(() => api.games.create(game, name.trim()))}>
            Start a separate game instead
          </Button>
        )}
      </GameTable>
    );
  }

  const host = room.you === 0;
  const over = Boolean(room.state?.winners);
  const { Board } = info;
  const names = room.players.map((player) => player.name);

  return (
    <GameTable title={titleOf(room)}>
      {error && <Alert severity="warning" sx={{ width: '100%' }}>{error}</Alert>}
      <Players room={room} />
      {room.status === 'waiting' ? (
        <Stack spacing={1.5} alignItems="center" sx={{ width: '100%', maxWidth: 360, textAlign: 'center' }}>
          <Typography sx={{ fontSize: 56, lineHeight: 1 }} aria-hidden>
            {info.icon}
          </Typography>
          <Typography sx={{ fontSize: 14, color: MUTED }}>
            Ask friends to scan their table code, open Games, pick {info.name} and tap your name. {room.players.length}/{info.max} joined.
          </Typography>
          {host ? (
            <>
              <GoldButton fullWidth disabled={busy || room.players.length < 2} onClick={() => run(async () => show(await api.games.start(roomId, false)))}>
                Start with {room.players.length} players
              </GoldButton>
              {room.players.length < info.max && (
                <Button fullWidth variant="outlined" sx={ghostButton} disabled={busy} onClick={() => run(async () => show(await api.games.start(roomId, true)))}>
                  Start now with a computer player
                </Button>
              )}
            </>
          ) : (
            <Typography sx={{ fontWeight: 700, color: 'primary.main' }}>{names[0]} will start the game.</Typography>
          )}
        </Stack>
      ) : (
        <>
          <Board state={room.state} names={names} you={room.you} busy={busy} onPlay={(action) => run(async () => show(await api.games.move(roomId, action)))} />
          {over && (
            <Stack spacing={1} alignItems="center">
              <Typography sx={{ fontSize: 44, lineHeight: 1 }} aria-hidden>
                {room.state.winners.includes(room.you) ? '🏆' : '🎉'}
              </Typography>
              {host && (
                <GoldButton disabled={busy} onClick={() => run(async () => show(await api.games.start(roomId, false)))}>
                  Play again
                </GoldButton>
              )}
            </Stack>
          )}
        </>
      )}
      <Button size="small" sx={{ color: MUTED }} disabled={busy} onClick={leave}>
        Leave game
      </Button>
    </GameTable>
  );
}

OnlineGame.propTypes = { api: PropTypes.object.isRequired, joinId: PropTypes.string, game: PropTypes.oneOf(Object.keys(TOGETHER)).isRequired };
