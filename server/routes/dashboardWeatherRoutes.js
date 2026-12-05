const express = require("express");
const router = express.Router();

const { getDashboardWeather } = require("../controller/dashboardWeatherController");
const { isAuth } = require("../middlewares/auth");

router.get("/", isAuth, getDashboardWeather);

module.exports = router;
