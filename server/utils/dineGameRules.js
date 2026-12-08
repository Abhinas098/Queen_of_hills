// Rules of the table games customers play together. Pure: no database, so every move is decided here
// and a phone can only ask for one.
const TRACK = 52;
const LAST_ON_TRACK = 50;
const HOME = 56;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const DOT_BOXES = 4;
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

const GAMES = {
  ludo: { name: "Ludo", min: 2, max: 4 },
  tictactoe: { name: "Tic Tac Toe", min: 2, max: 2 },
  dots: { name: "Dots & Boxes", min: 2, max: 4 },
};

class MoveError extends Error {}
const refuse = (message) => {
  throw new MoveError(message);
};
const dieRoll = (random) => 1 + Math.floor(random() * 6);
const next = (state, count) => (state.turn + 1) % count;

// ── Ludo ─────────────────────────────────────────────────────────────────────
// A token is -1 in the yard, 0-50 on the shared track, 51-55 in its home lane, 56 finished.

const startLudo = (count) => ({
  turn: 0,
  // With two players they sit opposite each other.
  colors: count === 2 ? [0, 2] : [0, 1, 2, 3].slice(0, count),
  tokens: Array.from({ length: count }, () => [-1, -1, -1, -1]),
  dice: null,
  sixes: 0,
  lastRoll: null,
  winners: null,
  note: "Roll a 6 to bring a token out.",
});

const squareOf = (color, step) => (color * 13 + step) % TRACK;

function movable(state, seat, dice) {
  return state.tokens[seat]
    .map((step, index) => ({ step, index }))
    .filter(({ step }) => (step === -1 ? dice === 6 : step < HOME && step + dice <= HOME))
    .map(({ index }) => index);
}

function ludoRoll(state, seat, names, random) {
  if (state.dice !== null) refuse("Move a token first");
  const dice = dieRoll(random);
  const sixes = dice === 6 ? state.sixes + 1 : 0;
  const rolled = { ...state, lastRoll: { seat, value: dice }, sixes };
  const passed = (note) => ({ ...rolled, dice: null, sixes: 0, turn: next(state, names.length), note });
  if (sixes === 3) return passed(`${names[seat]} rolled three 6s. Turn lost.`);
  if (!movable(state, seat, dice).length) return passed(`${names[seat]} rolled ${dice}. No move.`);
  return { ...rolled, dice, note: `${names[seat]} rolled ${dice}.` };
}

function ludoMove(state, seat, token, names) {
  const { dice } = state;
  if (dice === null) refuse("Roll the dice first");
  if (!movable(state, seat, dice).includes(token)) refuse("That token cannot move");
  const tokens = state.tokens.map((list) => [...list]);
  const from = tokens[seat][token];
  const to = from === -1 ? 0 : from + dice;
  tokens[seat][token] = to;

  let captured = "";
  if (to <= LAST_ON_TRACK) {
    const square = squareOf(state.colors[seat], to);
    if (!SAFE.has(square)) {
      tokens.forEach((list, other) => {
        if (other === seat) return;
        list.forEach((step, index) => {
          if (step >= 0 && step <= LAST_ON_TRACK && squareOf(state.colors[other], step) === square) {
            list[index] = -1;
            captured = names[other];
          }
        });
      });
    }
  }

  if (tokens[seat].every((step) => step === HOME)) {
    return { ...state, tokens, dice: null, winners: [seat], note: `${names[seat]} wins!` };
  }
  const again = dice === 6 || captured || to === HOME;
  const note = captured ? `${names[seat]} sent ${captured} back home!` : to === HOME ? `${names[seat]} got a token home!` : `${names[seat]} moved ${dice}.`;
  return { ...state, tokens, dice: null, sixes: dice === 6 ? state.sixes : 0, turn: again ? seat : next(state, names.length), note: again ? `${note} Roll again.` : note };
}

// The computer: finish, capture, come out, else push the front token.
function ludoBot(state, seat) {
  if (state.dice === null) return { type: "roll" };
  const options = movable(state, seat, state.dice).map((token) => {
    const from = state.tokens[seat][token];
    const to = from === -1 ? 0 : from + state.dice;
    const square = to <= LAST_ON_TRACK ? squareOf(state.colors[seat], to) : -1;
    const hits = square >= 0 && !SAFE.has(square) && state.tokens.some((list, other) => other !== seat && list.some((step) => step >= 0 && step <= LAST_ON_TRACK && squareOf(state.colors[other], step) === square));
    const score = (to === HOME ? 1000 : 0) + (hits ? 500 : 0) + (from === -1 ? 300 : 0) + (SAFE.has(square) ? 100 : 0) + to;
    return { token, score };
  });
  options.sort((a, b) => b.score - a.score);
  return { type: "move", token: options[0].token };
}

// ── Tic Tac Toe ──────────────────────────────────────────────────────────────

const startTicTacToe = () => ({ turn: 0, board: Array(9).fill(null), line: null, winners: null, note: "Three in a row wins." });

const winningLine = (board, seat) => LINES.find((line) => line.every((cell) => board[cell] === seat)) || null;

function ticTacToeMove(state, seat, cell, names) {
  if (!Number.isInteger(cell) || cell < 0 || cell > 8 || state.board[cell] !== null) refuse("Pick an empty square");
  const board = [...state.board];
  board[cell] = seat;
  const line = winningLine(board, seat);
  if (line) return { ...state, board, line, winners: [seat], note: `${names[seat]} wins!` };
  if (board.every((value) => value !== null)) return { ...state, board, winners: [], note: "It is a draw." };
  return { ...state, board, turn: next(state, 2), note: `${names[next(state, 2)]}'s turn.` };
}

function ticTacToeBot(state, seat) {
  const empty = state.board.map((value, cell) => (value === null ? cell : -1)).filter((cell) => cell >= 0);
  const completes = (who) => empty.find((cell) => winningLine(state.board.map((v, i) => (i === cell ? who : v)), who));
  const pick = completes(seat) ?? completes(1 - seat) ?? [4, 0, 2, 6, 8].find((cell) => empty.includes(cell)) ?? empty[0];
  return { type: "move", cell: pick };
}

// ── Dots and Boxes ───────────────────────────────────────────────────────────
// Edges: h has (N+1) rows of N, v has N rows of (N+1). A box is row * N + column.

const startDots = () => ({
  turn: 0,
  size: DOT_BOXES,
  h: Array((DOT_BOXES + 1) * DOT_BOXES).fill(null),
  v: Array(DOT_BOXES * (DOT_BOXES + 1)).fill(null),
  boxes: Array(DOT_BOXES * DOT_BOXES).fill(null),
  winners: null,
  note: "Close a box to score and go again.",
});

const sidesOf = (state, box) => {
  const n = state.size;
  const row = Math.floor(box / n);
  const col = box % n;
  return [state.h[row * n + col], state.h[(row + 1) * n + col], state.v[row * (n + 1) + col], state.v[row * (n + 1) + col + 1]];
};
const drawnSides = (state, box) => sidesOf(state, box).filter((side) => side !== null).length;

function dotsMove(state, seat, action, names) {
  const { edge, index } = action;
  if (!["h", "v"].includes(edge) || !Number.isInteger(index) || state[edge][index] !== null) refuse("Pick a free line");
  const after = { ...state, [edge]: state[edge].map((value, i) => (i === index ? seat : value)) };
  let closed = 0;
  after.boxes = state.boxes.map((owner, box) => {
    if (owner !== null || drawnSides(after, box) < 4) return owner;
    closed += 1;
    return seat;
  });
  if (after.boxes.every((owner) => owner !== null)) {
    const scores = names.map((_, who) => after.boxes.filter((owner) => owner === who).length);
    const best = Math.max(...scores);
    const winners = scores.map((score, who) => (score === best ? who : -1)).filter((who) => who >= 0);
    return { ...after, winners, note: winners.length > 1 ? "It is a tie!" : `${names[winners[0]]} wins with ${best} boxes!` };
  }
  const turn = closed ? seat : next(state, names.length);
  return { ...after, turn, note: closed ? `${names[seat]} closed a box. Go again.` : `${names[turn]}'s turn.` };
}

// Take a box if one is open; otherwise avoid giving the next player one.
function dotsBot(state, seat, random) {
  const free = ["h", "v"].flatMap((edge) => state[edge].map((value, index) => (value === null ? { edge, index } : null)).filter(Boolean));
  const sidesAfter = (move) => {
    const tried = { ...state, [move.edge]: state[move.edge].map((value, i) => (i === move.index ? seat : value)) };
    return state.boxes.map((owner, box) => (owner === null && drawnSides(tried, box) > drawnSides(state, box) ? drawnSides(tried, box) : 0));
  };
  const closing = free.find((move) => sidesAfter(move).includes(4));
  const safe = free.filter((move) => !sidesAfter(move).includes(3));
  const pool = safe.length ? safe : free;
  return { type: "move", ...(closing || pool[Math.floor(random() * pool.length)]) };
}

// ── Shared ───────────────────────────────────────────────────────────────────

const start = (game, count) => (game === "ludo" ? startLudo(count) : game === "dots" ? startDots() : startTicTacToe());

/** The state after `seat` does `action`. Throws MoveError for anything not allowed. */
function play(game, state, seat, action, names, random = Math.random) {
  if (state.winners) refuse("This game is over");
  if (state.turn !== seat) refuse("It is not your turn");
  if (game === "ludo") {
    return action?.type === "roll" ? ludoRoll(state, seat, names, random) : ludoMove(state, seat, action?.token, names);
  }
  if (game === "dots") return dotsMove(state, seat, action || {}, names);
  return ticTacToeMove(state, seat, action?.cell, names);
}

/** One step of the computer, for the player whose turn it is. */
function botPlay(game, state, names, random = Math.random) {
  const seat = state.turn;
  const action = game === "ludo" ? ludoBot(state, seat) : game === "dots" ? dotsBot(state, seat, random) : ticTacToeBot(state, seat);
  return play(game, state, seat, action, names, random);
}

module.exports = { GAMES, MoveError, start, play, botPlay, movable };
