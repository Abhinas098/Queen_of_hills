// Called by the Softynex Print Agent, not by a signed-in user. The path is fixed in the agent.
const express = require("express");
const rateLimit = require("express-rate-limit");
const printAgentAuth = require("../middlewares/printAgentAuth");
const agent = require("../controller/printAgentController");
const { trackSave } = require("../utils/printAgent");

const router = express.Router();

const tooMany = { message: "Too many requests" };
const pairLimiter = rateLimit({ windowMs: 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: tooMany });
// Per counter, not per address: several counters share a shop's connection.
const agentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `agent:${String(req.headers.authorization || "").slice(-40)}`,
  message: tooMany,
});

router.post("/pair", pairLimiter, agent.pair);
router.get("/next", agentLimiter, printAgentAuth, agent.nextWork);
router.put("/printers", agentLimiter, trackSave, printAgentAuth, agent.savePrinters);
router.post("/jobs/:id/result", agentLimiter, printAgentAuth, agent.jobResult);

router.use((req, res) => res.status(404).json({ message: "Not found" }));

module.exports = router;
