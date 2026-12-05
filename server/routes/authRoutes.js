const express = require("express");
const router = express.Router();
const { signIn, signOut, getMe } = require("../controller/authController");
const { isAuth } = require("../middlewares/auth");

router.post("/login", signIn);
router.post("/logout", isAuth, signOut);
router.get("/me", isAuth, getMe);

module.exports = router;
