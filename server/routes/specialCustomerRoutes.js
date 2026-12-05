const express = require("express");
const router = express.Router();

const controller = require("../controller/specialCustomerController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (birthdayOfferEnabled) is checked at the mount point in app.js.
const manage = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "special-customers" });
// Whoever settles bills may look an offer up by phone.
const billing = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" });

router.get("/lookup", isAuth, billing, controller.lookupOffer);
router.get("/report", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "restaurant-report" }), controller.getOfferReport);
router.get("/settings", isAuth, manage, controller.getSettings);
router.put("/settings", isAuth, manage, controller.saveSettings);
router.post("/settings/test", isAuth, manage, controller.sendTestGreeting);
router.get("/", isAuth, manage, controller.listCustomers);
router.post("/", isAuth, manage, controller.createCustomer);
router.put("/:id", isAuth, manage, controller.updateCustomer);
router.delete("/:id", isAuth, manage, controller.deleteCustomer);

module.exports = router;
