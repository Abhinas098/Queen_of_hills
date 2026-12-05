const express = require("express");
const router = express.Router();
const requireGroupAdmin = require("../middlewares/requireGroupAdmin");
const { login, getMe, listProperties } = require("./groupAdminController");

// Public
router.post("/auth/login", login);

// Protected — all routes below require a valid Group Admin JWT
router.use(requireGroupAdmin);

router.get("/auth/me", getMe);
router.get("/properties", listProperties);

module.exports = router;
