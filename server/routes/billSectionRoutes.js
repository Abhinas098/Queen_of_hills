const express = require("express");
const router = express.Router();

const controller = require("../controller/billSectionController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (sectionBillEnabled) is checked at the mount point in app.js.
// Sections are set up from the Menu Item page, like Print Stations and Stock Groups.
const manage = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" });
// Anyone who can print a restaurant bill (POS, table billing, settlement, Billing Register reprint).
const print = checkAccess(
  [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER],
  { permissionKeys: ["menu-management", "order", "pos", "table", "restaurant-billing-settlement", "restaurant-report"] }
);

router.post("/compute", isAuth, print, controller.computeSectionBill);
router.get("/", isAuth, manage, controller.getBillSections);
router.post("/", isAuth, manage, controller.createBillSection);
router.put("/:id", isAuth, manage, controller.updateBillSection);
router.delete("/:id", isAuth, manage, controller.deleteBillSection);

module.exports = router;
