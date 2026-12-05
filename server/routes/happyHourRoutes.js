const express = require("express");
const router = express.Router();

const { getOffers, createOffer, updateOffer, toggleOffer, deleteOffer } = require("../controller/happyHourController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (happyHourEnabled) is checked at the mount point in app.js.
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "happy-hour" });

router.get("/offers", isAuth, guard, getOffers);
router.post("/offers", isAuth, guard, createOffer);
router.put("/offers/:id", isAuth, guard, updateOffer);
router.patch("/offers/:id/active", isAuth, guard, toggleOffer);
router.delete("/offers/:id", isAuth, guard, deleteOffer);

module.exports = router;
