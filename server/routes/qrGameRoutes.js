const express = require("express");
const rateLimit = require("express-rate-limit");
const qrPublic = require("../middlewares/qrPublic");
const games = require("../controller/qrGameController");

// A game asks often, so it has its own allowance and never uses up the one for ordering food.
const limiter = (max, key) =>
  rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: key,
    message: { success: false, status: 429, message: "Too many requests. Please wait a moment." },
  });
const perPhone = limiter(120, (req) => `game:${req.ip}|${String(req.headers["x-device-key"] || "").slice(0, 64)}`);
const perAddress = limiter(2400, (req) => `game:${req.ip}`);

const router = express.Router({ mergeParams: true });
router.use(perAddress, perPhone, qrPublic);

router.get("/rooms", games.listRooms);
router.post("/rooms", games.createRoom);
router.get("/rooms/:id", games.getRoom);
router.post("/rooms/:id/join", games.joinRoom);
router.post("/rooms/:id/start", games.startRoom);
router.post("/rooms/:id/move", games.move);
router.post("/rooms/:id/leave", games.leaveRoom);

module.exports = router;
