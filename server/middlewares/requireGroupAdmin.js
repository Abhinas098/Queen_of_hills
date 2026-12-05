const jwt = require("jsonwebtoken");

// Mirrors requireSuperAdmin.js exactly — a separate, parallel auth tier. See
// docs/FUTURE-PLAN-multi-property.md §2 for why Group Admin is deliberately not folded into the
// existing Super Admin or tenant-role checks.
module.exports = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }
  const token = authHeader.slice(7);
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.isGroupAdmin || !decoded.groupId) {
      return res.status(403).json({ success: false, message: "Group admin access required" });
    }
    req.groupAdmin = decoded;
    next();
  } catch {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
};
