const express = require("express");
const router = express.Router();
const { previewTickets, printForOrder, cancelDraftTickets, reprintTicket, listTickets, getBotRegister, getTicketsForOrders, setTicketStatus, getSettings, saveSettings } = require("../controller/ticketController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

const FLOOR = [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF];
const floor = checkAccess(FLOOR, { permissionKeys: ["kitchen", "order", "table", "pos", "restaurant-report"] });

router.get("/settings", isAuth, floor, getSettings);
// No permission key: only these roles, always (rbac.js ignores the role list when a key is given).
router.put("/settings", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), saveSettings);
router.get("/", isAuth, floor, listTickets);
router.get("/bot-register", isAuth, floor, getBotRegister);
router.get("/for-orders", isAuth, floor, getTicketsForOrders);
router.post("/preview", isAuth, floor, previewTickets);
router.post("/print", isAuth, floor, printForOrder);
router.post("/cancel-draft", isAuth, floor, cancelDraftTickets);
router.post("/:id/reprint", isAuth, floor, reprintTicket);
router.patch("/:id/status", isAuth, floor, setTicketStatus);

module.exports = router;
