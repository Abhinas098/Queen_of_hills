const express = require("express");
const router = express.Router();
const { signIn, signOut, getMe } = require("../controller/authController");
const { isAuth } = require("../middlewares/auth");
const { listMyRestaurants, switchRestaurant } = require("../controller/myRestaurantsController");

router.post("/login", signIn);
router.post("/logout", isAuth, signOut);
router.get("/me", isAuth, getMe);
// An admin with several restaurants (admin/adminAccountModel.js)
router.get("/restaurants", isAuth, listMyRestaurants);
router.post("/switch-restaurant", isAuth, switchRestaurant);

module.exports = router;
