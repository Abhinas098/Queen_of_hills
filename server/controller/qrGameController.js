// Table games on the customer ordering page. Rooms are per restaurant (the tenant's own database), so
// people at different tables can join each other. Phones ask every couple of seconds.
const QrGameRoom = require("../models/QrGameRoom");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { text, isId } = require("../utils/qrOrderCore");
const { GAMES, MoveError, start, play, botPlay } = require("../utils/dineGameRules");

const BOT_DELAY_MS = 1100;
// A player whose phone has gone quiet this long has their turn played for them.
const AWAY_MS = 45 * 1000;
const OPEN_ROOM_MS = 20 * 60 * 1000;

const ok = (res, data, status = 200) => res.status(status).json({ success: true, status, data });

const deviceOf = (req) => {
  const key = String(req.headers["x-device-key"] || "");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) throw new ErrorHandler("Please reload the page", 400);
  return key;
};
const nameOf = (req) => {
  const name = text(req.body?.name, 20);
  if (!name) throw new ErrorHandler("Please tell us your name", 400);
  return name;
};
const seatOf = (room, key) => room.players.findIndex((player) => player.deviceKey === key);

// What a phone may see: no one's device key.
const view = (room, key) => ({
  id: String(room._id),
  game: room.game,
  status: room.status,
  version: room.version,
  you: seatOf(room, key),
  players: room.players.map((player) => ({ name: player.name, tableName: player.tableName, bot: player.bot })),
  state: room.state,
});

const findRoom = async (req) => {
  const room = isId(req.params.id) ? await QrGameRoom.findById(req.params.id).lean() : null;
  if (!room) throw new ErrorHandler("This game has ended", 404);
  return room;
};

// Saves a change made from `room`; null when someone else changed it first.
const save = (room, changes) =>
  QrGameRoom.findOneAndUpdate({ _id: room._id, version: room.version }, { $set: changes, $inc: { version: 1 } }, { new: true, runValidators: true }).lean();

const saveOrRefuse = async (room, changes) => {
  const saved = await save(room, changes);
  if (!saved) throw new ErrorHandler("The game moved on. Try again.", 409);
  return saved;
};

// A computer's turn, or the turn of someone who left their phone, moves on when anyone looks.
async function advance(room, viewerKey) {
  if (room.status !== "playing" || room.state.winners) return room;
  const player = room.players[room.state.turn];
  const idle = Date.now() - new Date(room.movedAt).getTime();
  const away = !player.bot && player.deviceKey !== viewerKey && Date.now() - new Date(player.seenAt).getTime() > AWAY_MS;
  if (!(player.bot ? idle >= BOT_DELAY_MS : away && idle >= AWAY_MS)) return room;
  const state = botPlay(room.game, room.state, room.players.map((p) => p.name));
  return (await save(room, { state, movedAt: new Date() })) || room;
}

const listRooms = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const [open, mine] = await Promise.all([
    QrGameRoom.find({ status: "waiting", createdAt: { $gte: new Date(Date.now() - OPEN_ROOM_MS) } }).sort({ createdAt: -1 }).limit(30).lean(),
    QrGameRoom.find({ "players.deviceKey": key }).sort({ updatedAt: -1 }).limit(5).lean(),
  ]);
  const here = (room) => (room.players[0]?.tableName === req.table.name ? 0 : 1);
  ok(res, {
    table: req.table.name,
    open: open.filter((room) => seatOf(room, key) < 0 && room.players.length < GAMES[room.game].max).sort((a, b) => here(a) - here(b)).map((room) => view(room, key)),
    mine: mine.filter((room) => !room.state?.winners).map((room) => view(room, key)),
  });
});

const createRoom = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const game = String(req.body?.game || "");
  if (!GAMES[game]) throw new ErrorHandler("Please reload the page", 400);
  const name = nameOf(req);
  // One open room per phone: an older one it was waiting in is dropped.
  await QrGameRoom.deleteMany({ status: "waiting", "players.0.deviceKey": key });
  const room = await QrGameRoom.create({ game, players: [{ deviceKey: key, name, tableName: req.table.name }] });
  ok(res, view(room.toObject(), key), 201);
});

const joinRoom = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const room = await findRoom(req);
  if (seatOf(room, key) >= 0) return ok(res, view(room, key));
  const name = nameOf(req);
  if (room.status !== "waiting") throw new ErrorHandler("This game has already started", 409);
  if (room.players.length >= GAMES[room.game].max) throw new ErrorHandler("This game is full", 409);
  const players = [...room.players, { deviceKey: key, name, tableName: req.table.name, seenAt: new Date() }];
  ok(res, view(await saveOrRefuse(room, { players }), key));
});

// The host starts. Alone, or on request, the computer takes an empty seat.
const startRoom = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const room = await findRoom(req);
  if (seatOf(room, key) !== 0) throw new ErrorHandler("Only the player who made the game can start it", 403);
  if (room.status !== "waiting" && !room.state?.winners) throw new ErrorHandler("The game is already on", 409);
  const players = [...room.players];
  const { min, max } = GAMES[room.game];
  const addBot = () => players.push({ name: `Computer ${players.filter((p) => p.bot).length + 1}`, bot: true });
  if (req.body?.computer === true && players.length < max) addBot();
  while (players.length < min) addBot();
  ok(res, view(await saveOrRefuse(room, { players, status: "playing", state: start(room.game, players.length), movedAt: new Date() }), key));
});

const getRoom = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  let room = await findRoom(req);
  const seat = seatOf(room, key);
  if (seat >= 0) await QrGameRoom.updateOne({ _id: room._id, "players.deviceKey": key }, { $set: { "players.$.seenAt": new Date() } });
  room = await advance(room, key);
  if (Number(req.query.version) === room.version) return ok(res, { unchanged: true });
  ok(res, view(room, key));
});

const move = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const room = await findRoom(req);
  const seat = seatOf(room, key);
  if (seat < 0) throw new ErrorHandler("You are not in this game", 403);
  if (room.status !== "playing") throw new ErrorHandler("The game has not started", 409);
  let state;
  try {
    state = play(room.game, room.state, seat, req.body?.action, room.players.map((p) => p.name));
  } catch (error) {
    if (error instanceof MoveError) throw new ErrorHandler(error.message, 409);
    throw error;
  }
  ok(res, view(await saveOrRefuse(room, { state, movedAt: new Date() }), key));
});

const leaveRoom = catchAsync(async (req, res) => {
  const key = deviceOf(req);
  const room = await findRoom(req);
  const seat = seatOf(room, key);
  if (seat < 0) return ok(res, null);
  const others = room.players.filter((player, index) => index !== seat && !player.bot);
  if (!others.length || (room.status === "waiting" && seat === 0)) {
    await QrGameRoom.deleteOne({ _id: room._id });
  } else if (room.status === "waiting") {
    await saveOrRefuse(room, { players: room.players.filter((_, index) => index !== seat) });
  } else {
    // The seat stays, so the others can finish; the computer plays it.
    const players = room.players.map((player, index) => (index === seat ? { ...player, deviceKey: "", bot: true, name: `${player.name} (CPU)`.slice(0, 20) } : player));
    await saveOrRefuse(room, { players });
  }
  ok(res, null);
});

module.exports = { listRooms, createRoom, joinRoom, startRoom, getRoom, move, leaveRoom };
