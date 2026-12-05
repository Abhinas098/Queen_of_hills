const express = require("express");
const router = express.Router();

const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const {
  getNotificationConfig,
  updateNotificationConfig,
  listNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
  registerPushDevice,
  unregisterPushDevice,
} = require("../controller/notificationController");

// Preferences are tenant admin settings — reuse the existing "communication-settings" access key
// so no new permission has to be granted to every existing role.
const canManage = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "communication-settings" })];

router.get("/config", ...canManage, getNotificationConfig);
router.put("/config", ...canManage, updateNotificationConfig);

// Phones register / remove themselves for push notifications (any signed-in user; they only ever affect their own token).
router.post("/devices", isAuth, registerPushDevice);
router.post("/devices/remove", isAuth, unregisterPushDevice);

// The inbox itself is available to every signed-in user of the property.
router.get("/unread-count", isAuth, getUnreadCount);
router.get("/", isAuth, listNotifications);
router.patch("/read-all", isAuth, markAllNotificationsRead);
router.patch("/:id/read", isAuth, markNotificationRead);

module.exports = router;
