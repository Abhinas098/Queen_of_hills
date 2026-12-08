const express = require("express");
const rateLimit = require("express-rate-limit");
const qrPublic = require("../middlewares/qrPublic");
const { getMenu, quote, submit, getStatus, cancelOwn, claimUpi, askService, hostStart, hostUnlock, giveReview } = require("../controller/qrPublicController");

// Customers at one restaurant usually share its Wi-Fi address, so reads are counted per phone and
// the writes also per address.
const limiter = (max, key) =>
  rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: key,
    message: { success: false, status: 429, message: "Too many requests. Please wait a moment." },
  });
const perPhone = limiter(90, (req) => `${req.ip}|${String(req.headers["x-device-key"] || "").slice(0, 64)}`);
const perAddress = limiter(900, (req) => req.ip);
const writes = limiter(30, (req) => `write:${req.ip}`);

const router = express.Router({ mergeParams: true });
router.use(perAddress, perPhone, qrPublic);

router.get("/menu", getMenu);
router.post("/quote", quote);
router.post("/orders", writes, submit);
router.get("/status", getStatus);
router.post("/service", writes, askService);
router.post("/review", writes, giveReview);
router.post("/host", writes, hostStart);
router.post("/host/unlock", writes, hostUnlock);
router.post("/orders/:id/cancel", writes, cancelOwn);
router.post("/orders/:id/payment", writes, claimUpi);

module.exports = router;
