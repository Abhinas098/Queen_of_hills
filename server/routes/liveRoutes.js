const express = require("express");
const router = express.Router();
const { isAuth } = require("../middlewares/auth");
const { keyOf, subscribe } = require("../utils/liveEvents");

const HEARTBEAT_MS = 25 * 1000;
// The stream is closed now and then so that the screen signs in again.
const MAX_AGE_MS = 15 * 60 * 1000;

router.get("/stream", isAuth, (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    // no-transform keeps compression() away; X-Accel-Buffering stops Nginx holding the signals back.
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
    Connection: "keep-alive",
  });
  res.write(": connected\n\n");

  const unsubscribe = subscribe(keyOf(req), res);
  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
  const expiry = setTimeout(() => res.end(), MAX_AGE_MS);
  res.on("close", () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    unsubscribe();
  });
});

module.exports = router;
