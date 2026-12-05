const express = require("express");
const router = express.Router();

const { getAccessControlMatrix, updateAccessControl } = require("../controller/accessControlController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "access-control" }), getAccessControlMatrix);
router.put("/", isAuth, checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "access-control" }), updateAccessControl);

module.exports = router;
