const express = require("express");
const router = express.Router();

const {
  createReceiptNote,
  getReceiptNotes,
  getReceiptNoteById,
  updateReceiptNote,
  cancelReceiptNote,
  getReceiptNoteParties,
} = require("../controller/receiptNoteController");
const { importReceiptNotes } = require("../controller/receiptNoteImportController");
const requireTenantFlag = require("../middlewares/requireTenantFlag");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// Reuses the existing "inventory" permission key/catalog entry (§accessControlCatalog.js) that
// already gates the /inventory menu item + route — same access level as before, no new role wiring.
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "inventory" });

router.get("/parties", isAuth, guard, getReceiptNoteParties);
router.post("/", isAuth, guard, createReceiptNote);
router.post("/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importReceiptNotes);
router.get("/", isAuth, guard, getReceiptNotes);
router.get("/:id", isAuth, guard, getReceiptNoteById);
router.put("/:id", isAuth, guard, updateReceiptNote);
router.patch("/:id/cancel", isAuth, guard, cancelReceiptNote);

module.exports = router;
