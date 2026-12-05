const express = require("express");
const router = express.Router();

const {
  getMainStock,
  getSectionStock,
  getRequests,
  createRequest,
  confirmRequest,
  rejectRequest,
  cancelRequest,
} = require("../controller/inventoryTransferController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (module "inventory-transfer") is checked at the mount point in app.js. Which
// inventory a user may use (Main, Bar, Kitchen, Puff) is checked per request in the controller, since
// the route allows any of the four permission keys.
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], {
  permissionKeys: ["inventory", "bar-inventory", "kitchen-inventory", "puff-inventory"],
});

router.get("/main-stock", isAuth, guard, getMainStock);
router.get("/section-stock", isAuth, guard, getSectionStock);
router.get("/", isAuth, guard, getRequests);
router.post("/", isAuth, guard, createRequest);
router.patch("/:id/confirm", isAuth, guard, confirmRequest);
router.patch("/:id/reject", isAuth, guard, rejectRequest);
router.patch("/:id/cancel", isAuth, guard, cancelRequest);

module.exports = router;
