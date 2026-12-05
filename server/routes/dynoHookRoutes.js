const express = require("express");
const dynoHookAuth = require("../middlewares/dynoHookAuth");
const hook = require("../controller/dynoHookController");
const { dynoLog } = require("../integrations/dyno/dynoLog");

// Called by Dyno APIs on the restaurant PC, not by a signed-in user. See dynoHookAuth.js.
const router = express.Router({ mergeParams: true });
router.use(dynoHookAuth);

router.post("/orders", hook.receiveOrders);
router.post("/orders/:orderId/status", hook.receiveActionResult);
router.post("/errors", hook.receiveError);
router.get("/:resId/orders/status", hook.pollActions);
router.post("/:resId/orders/history", hook.receiveHistory);
router.get("/:resId/items", hook.itemActions);

// Handled here so a failure never reaches the shared error handler, which logs the full URL.
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  dynoLog("error", "hook-failed", { method: req.method, path: req.path, tenant: req.tenant?.tenantId, reason: err.message });
  res.status(500).json({ status: 500, message: "Could not process the request" });
});

router.use((req, res) => res.status(404).json({ status: 404, message: "Not found" }));

module.exports = router;
