const express = require("express");
const router = express.Router();

const {
  getItems,
  createItem,
  updateItem,
  getStock,
  getEntries,
  createEntry,
  cancelEntry,
  getCounts,
  createCounts,
  cancelCount,
  getReport,
  getItemHistory,
  getMenuOptions,
  getLinks,
  createLink,
  removeLink,
  getReceiptNotes,
  createReceiptNote,
  cancelReceiptNote,
} = require("../controller/barInventoryController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (module "bar-inventory") is checked at the mount point in app.js.
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "bar-inventory" });

router.get("/items", isAuth, guard, getItems);
router.post("/items", isAuth, guard, createItem);
router.put("/items/:id", isAuth, guard, updateItem);
router.get("/stock", isAuth, guard, getStock);
router.get("/entries", isAuth, guard, getEntries);
router.post("/entries", isAuth, guard, createEntry);
router.patch("/entries/:id/cancel", isAuth, guard, cancelEntry);
router.get("/counts", isAuth, guard, getCounts);
router.post("/counts", isAuth, guard, createCounts);
router.patch("/counts/:id/cancel", isAuth, guard, cancelCount);
router.get("/report", isAuth, guard, getReport);
router.get("/history", isAuth, guard, getItemHistory);
router.get("/menu-options", isAuth, guard, getMenuOptions);
router.get("/links", isAuth, guard, getLinks);
router.post("/links", isAuth, guard, createLink);
router.delete("/links/:id", isAuth, guard, removeLink);
router.get("/receipt-notes", isAuth, guard, getReceiptNotes);
router.post("/receipt-notes", isAuth, guard, createReceiptNote);
router.patch("/receipt-notes/:id/cancel", isAuth, guard, cancelReceiptNote);

module.exports = router;
