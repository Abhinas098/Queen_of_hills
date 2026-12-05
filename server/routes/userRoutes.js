const express = require("express");
const router = express.Router();
const {
  createUser,
  getUsers,
  getUserById,
  updateUser,
  deactivateUser,
  reactivateUser,
  updateUserPasswordAdminLevel,
  deleteUser,
} = require("../controller/userController");
const { getMenuOptions } = require("../controller/menuController");
const { validateCreateUser } = require("../validator/userValidator");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), getUsers);
router.get("/menu-options", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), getMenuOptions);

router.post(
  "/create-user",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  validateCreateUser,
  createUser
);
router.get(
  "/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  getUserById
);
router.put(
  "/update-user/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  updateUser
);
router.put(
  "/deactivate/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  deactivateUser
);
router.put(
  "/reactivate/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  reactivateUser
);
router.put(
  "/user-password-change/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  updateUserPasswordAdminLevel
);
router.delete(
  "/user-delete/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { adminOnly: true }),
  deleteUser
);

module.exports = router;
