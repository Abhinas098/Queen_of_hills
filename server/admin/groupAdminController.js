const jwt = require("jsonwebtoken");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getGroupModel, getGroupAdminModel, getTenantModel } = require("../config/adminDb");

// ─── Auth ─────────────────────────────────────────────────────────────────────
// Mirrors superAdminController.js's login/getMe shape exactly — a separate, parallel tier.
// See docs/FUTURE-PLAN-multi-property.md §2 and §5.

// Credential resolution, kept separate from the `login` handler below so the shape (JWT +
// response data) is defined in exactly one place. Group Admin has its own dedicated login page
// (client/src/views/group/GroupLogin.jsx) and endpoint — deliberately NOT folded into the
// regular /api/v1/auth/login, matching the same separate-portal pattern Super Admin already uses
// (docs/FUTURE-PLAN-multi-property.md §2/§5).
async function resolveGroupAdminLogin(email, password) {
  const GroupAdmin = getGroupAdminModel();
  const admin = await GroupAdmin.findOne({ email: email.toLowerCase().trim(), active: true }).select("+password");
  if (!admin || !(await admin.matchPassword(password))) return null;

  const Group = getGroupModel();
  const group = await Group.findOne({ groupId: admin.groupId, active: true });
  if (!group) return null; // Group was suspended or deleted after this login was created

  const token = jwt.sign(
    { id: admin._id, isGroupAdmin: true, groupId: admin.groupId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || "30d" }
  );

  return {
    token,
    message: `Welcome, ${admin.name}`,
    data: {
      _id: admin._id,
      name: admin.name,
      email: admin.email,
      isGroupAdmin: true,
      groupId: admin.groupId,
      groupName: group.groupName,
    },
  };
}

const login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(new ErrorHandler("Email and password are required", 400));
  }

  const result = await resolveGroupAdminLogin(email, password);
  if (!result) return next(new ErrorHandler("Invalid credentials", 401));

  res.status(200).json({ success: true, status: 200, message: result.message, token: result.token, data: result.data });
});

const getMe = catchAsync(async (req, res, next) => {
  const GroupAdmin = getGroupAdminModel();
  const admin = await GroupAdmin.findById(req.groupAdmin.id);
  if (!admin || !admin.active) return next(new ErrorHandler("Not found", 404));

  const Group = getGroupModel();
  const group = await Group.findOne({ groupId: admin.groupId });
  if (!group || !group.active) return next(new ErrorHandler("Group not found or inactive", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Group admin profile",
    data: {
      _id: admin._id,
      name: admin.name,
      email: admin.email,
      isGroupAdmin: true,
      groupId: admin.groupId,
      groupName: group.groupName,
      printConfig: null,
    },
  });
});

// ─── Properties (read-only, isolation-enforced) ────────────────────────────────
// The only source of truth for which tenants are reachable is req.groupAdmin.groupId, set by
// requireGroupAdmin from the verified JWT — never anything the client sends. This is a GET-only
// controller by construction: no route in groupAdminRoutes.js beyond /auth/login writes anything.
//
// Deliberately does NOT aggregate revenue/occupancy yet — docs/FUTURE-PLAN-multi-property.md §6.3
// flags that as an open question needing a business-owner answer (do all properties in a group
// share one GST/legal entity? should the Group Admin see money figures at all?). Returning only
// non-financial metadata (name, city, plan, active) here is intentionally conservative until that
// question is answered — do not add revenue fields to this endpoint without that decision.

const listProperties = catchAsync(async (req, res) => {
  const Tenant = getTenantModel();
  const properties = await Tenant.find({ groupId: req.groupAdmin.groupId })
    .select("tenantId name plan modules active printConfig.city printConfig.stateName")
    .sort({ name: 1 })
    .lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Properties fetched",
    data: properties,
  });
});

module.exports = { login, getMe, listProperties };
