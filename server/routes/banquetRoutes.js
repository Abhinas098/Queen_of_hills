const express = require("express");

const {
  createBanquetReservation,
  getBanquetMeta,
  getBanquetReservationById,
  getBanquetReservations,
  getNextBanquetBillNo,
  markBanquetBillPrinted,
  markBanquetFinalPrinted,
  patchBanquetBill,
  patchBanquetCustomer,
  patchBanquetStatus,
  deleteBanquetBill,
  generateEinvoice,
  cancelEinvoice,
  updateBanquetReservation,
  getServiceCategories,
  createServiceCategory,
  updateServiceCategory,
  deleteServiceCategory,
  getFunctionRooms,
  createFunctionRoom,
  updateFunctionRoom,
  deleteFunctionRoom,
  getProperties,
  createProperty,
  updateProperty,
  deleteProperty,
  getEventTypes,
  createEventType,
  updateEventType,
  deleteEventType,
} = require("../controller/banquetController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

const router = express.Router();

router.get(
  "/meta",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  getBanquetMeta
);
router.post(
  "/",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  createBanquetReservation
);
router.get(
  "/",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  getBanquetReservations
);

// ── Service Category master routes (must be before /:id to avoid shadow) ─────
const managerGuard = [isAuth, checkAccess([], { permissionKey: "banquet" })];

router.get("/service-categories", ...managerGuard, getServiceCategories);
router.post("/service-categories", ...managerGuard, createServiceCategory);
router.put("/service-categories/:id", ...managerGuard, updateServiceCategory);
router.delete("/service-categories/:id", ...managerGuard, deleteServiceCategory);

// ── Function Room master routes (must be before /:id to avoid shadow) ────────
router.get("/function-rooms", ...managerGuard, getFunctionRooms);
router.post("/function-rooms", ...managerGuard, createFunctionRoom);
router.put("/function-rooms/:id", ...managerGuard, updateFunctionRoom);
router.delete("/function-rooms/:id", ...managerGuard, deleteFunctionRoom);

// ── Property master routes (2026-09-10, agent.md; must be before /:id to avoid shadow) ────────
router.get("/properties", ...managerGuard, getProperties);
router.post("/properties", ...managerGuard, createProperty);
router.put("/properties/:id", ...managerGuard, updateProperty);
router.delete("/properties/:id", ...managerGuard, deleteProperty);

// ── Event Type master routes (2026-09-10, agent.md; must be before /:id to avoid shadow) ──────
router.get("/event-types", ...managerGuard, getEventTypes);
router.post("/event-types", ...managerGuard, createEventType);
router.put("/event-types/:id", ...managerGuard, updateEventType);
router.delete("/event-types/:id", ...managerGuard, deleteEventType);

// Mirrors hotelMasterRoutes.js's "/billing/next-bill-no" (must be before /:id to avoid shadow).
router.get("/next-bill-no", ...managerGuard, getNextBanquetBillNo);

// ── Reservation CRUD (parameterised — must be after named paths) ──────────────
router.get(
  "/:id",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  getBanquetReservationById
);
router.patch(
  "/:id/customer",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  patchBanquetCustomer
);
router.patch(
  "/:id/bill",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  patchBanquetBill
);
router.patch(
  "/:id/bill-printed",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  markBanquetBillPrinted
);
// Post-Print Bill Lockdown (2026-09-11, agent.md) — fired from the Invoice register's own
// Print/Reprint action; same guard as viewing/billing itself (printing isn't the restricted
// action, editing is — the actual lockdown is enforced inside bill/customer/delete-bill/einvoice).
router.patch(
  "/:id/mark-final-printed",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  markBanquetFinalPrinted
);
router.patch(
  "/:id/status",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  patchBanquetStatus
);
router.put(
  "/:id",
  isAuth,
  checkAccess([], { permissionKey: "banquet" }),
  updateBanquetReservation
);
// Delete Bill — Security Access points 3/5 (agent.md, 2026-08-28). Super Admin always has access
// (unconditional bypass); any other role needs "bill-cancel-access" explicitly granted via the
// Access Control admin page. Previously hardcoded checkAccess([ROLES.SUPER_ADMIN]) with no
// permissionKey at all (2026-08-22) — deliberately still NOT the "banquet" catalog's own
// defaultRoles (which include MANAGER): a dedicated permissionKey is used instead so this stays
// off by default rather than inheriting banquet's broader access (see posRoutes.js's void route
// comment for the full explanation of the roles-array-vs-permissionKey gotcha this avoids).
router.patch(
  "/:id/delete-bill",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "bill-cancel-access" }),
  deleteBanquetBill
);

// GST E-Invoice (2026-08-23, agent.md) — Generate needs the same no-permissionKey treatment as
// Delete Bill above (SUPER_ADMIN+MANAGER only, not the "banquet" catalog's broader defaultRoles);
// Cancel is SUPER_ADMIN only, matching Delete Bill's tier since it reverses a filed govt record.
router.post(
  "/:id/einvoice",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  generateEinvoice
);
router.patch(
  "/:id/einvoice/cancel",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN]),
  cancelEinvoice
);

module.exports = router;
