const express = require("express");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const printing = require("../controller/printingController");

const router = express.Router();

// Setting up counters and printers: the same people who manage Print Stations.
const setup = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" });

// Anyone signed in prints: bills and tickets are printed from many screens.
router.get("/overview", isAuth, printing.overview);
router.post("/jobs", isAuth, printing.createJobs);
router.get("/jobs/status", isAuth, printing.jobStatus);
router.post("/jobs/:id/retry", isAuth, printing.retryJob);

router.get("/jobs", isAuth, setup, printing.history);
router.put("/online-rules", isAuth, setup, printing.saveOnlineRule);
router.post("/counters", isAuth, setup, printing.createCounter);
router.post("/counters/:id/pair-code", isAuth, setup, printing.newPairing);
router.put("/counters/:id/assignments", isAuth, setup, printing.saveAssignments);
router.post("/counters/:id/test", isAuth, setup, printing.testPrint);
router.post("/counters/:id/remove", isAuth, setup, printing.removeCounter);

module.exports = router;
