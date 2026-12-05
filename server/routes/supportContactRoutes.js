const express = require("express");
const router = express.Router();

const { getSupportContact } = require("../controller/supportContactController");
const { isAuth } = require("../middlewares/auth");

// Any logged-in user of any company can read this — it's platform-wide, not tenant-specific.
router.get("/", isAuth, getSupportContact);

module.exports = router;
