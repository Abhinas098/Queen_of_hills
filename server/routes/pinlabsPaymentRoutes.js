const express = require("express");
const router = express.Router();
const { initiate, status, cancel, configCheck } = require("../controller/pinlabsPaymentController");
const { isAuth } = require("../middlewares/auth");

router.get("/config", isAuth, configCheck);
router.post("/initiate", isAuth, initiate);
router.get("/status/:transactionNumber", isAuth, status);
router.post("/cancel/:transactionNumber", isAuth, cancel);

module.exports = router;
