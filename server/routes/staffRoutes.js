const express = require("express");
const router = express.Router();
const {
  getNextEmpId,
  createStaffMember,
  getStaffMembers,
  getStaffMemberById,
  updateStaffMember,
  deleteStaffMember,
  getDesignations,
  createDesignation,
  updateDesignation,
  deleteDesignation,
} = require("../controller/staffController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "staff" });

router.get("/next-emp-id", isAuth, guard, getNextEmpId);
router.post("/", isAuth, guard, createStaffMember);
router.get("/", isAuth, guard, getStaffMembers);

// Designation Master (2026-11-03) — fixed path ahead of "/:id" so it doesn't get swallowed by it.
router.get("/designations", isAuth, guard, getDesignations);
router.post("/designations", isAuth, guard, createDesignation);
router.put("/designations/:id", isAuth, guard, updateDesignation);
router.delete("/designations/:id", isAuth, guard, deleteDesignation);

router.get("/:id", isAuth, guard, getStaffMemberById);
router.put("/:id", isAuth, guard, updateStaffMember);
router.delete("/:id", isAuth, guard, deleteStaffMember);

module.exports = router;
