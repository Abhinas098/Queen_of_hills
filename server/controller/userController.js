const User = require("../models/User");
const BlackList = require("../models/BlackList");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const bcrypt = require("../utils/passwordHash");

const { getUserHierarchyInfo } = require("../middlewares/rbac");
const { ROLES, normalizeRole } = require("../utils/roles");
const { getTenantModel } = require("../config/adminDb");
const { invalidateTenantCache } = require("../middlewares/tenantResolver");

// Keeps the super-admin panel's Tenant.defaultUser mirror in sync when a super-admin's own
// email/name/phone is edited from inside the app (e.g. via profile settings). Without this,
// that mirror silently goes stale and the "Manage Credentials" tool in the super admin panel
// starts reporting "Admin user not found in tenant database" for a tenant that logs in fine.
async function syncTenantDefaultUserMirror(req, updatedUser) {
  if (!req.tenant?.tenantId) return; // no tenant context (single-tenant/local mode)
  if (normalizeRole(updatedUser.role) !== ROLES.SUPER_ADMIN) return;

  try {
    const Tenant = getTenantModel();
    await Tenant.findOneAndUpdate(
      { tenantId: req.tenant.tenantId },
      {
        $set: {
          "defaultUser.name":  updatedUser.name  || "",
          "defaultUser.email": updatedUser.email || "",
          "defaultUser.phone": updatedUser.phone || "",
        },
      }
    );
    invalidateTenantCache(req.tenant.tenantId);
    invalidateTenantCache(req.tenant.domain);
  } catch (err) {
    console.error(`[UserController] Failed to sync defaultUser mirror for tenant ${req.tenant.tenantId}:`, err.message);
  }
}

const createUser = catchAsync(async (req, res, next) => {
  const { empId, name, email, phone, password, role } = req.body;
  const existingEmail = await User.findOne({ email });
  if (existingEmail) {
    return next(new ErrorHandler("Email already exists", 400));
  }
  const existingPhone = await User.findOne({ phone });
  if (existingPhone) {
    return next(new ErrorHandler("Phone number already registered", 400));
  }

  const newUser = await User.create({
    empId,
    name,
    email,
    phone,
    password,
    plainPassword: password,
    role
  });

  const user = await User.findById(newUser?._id).select("-password -token").lean();

  res.status(201).json({
    status: 201,
    success: true,
    message: "User created successfully",
    data: user,
  });
});

const getUsers = catchAsync(async (req, res, next) => {
  const filter = {
    _id: { $ne: req.user._id },
    role: { $nin: ["super-admin", "super admin", "admin"] },
  };

  if (req.query.role) filter.role = req.query.role;
  if (req.query.active != null) {
    filter.active = String(req.query.active) === "true";
  }

  const currentRole = normalizeRole(req.user.role);
  if (currentRole === ROLES.MANAGER) {
    filter.role = {
      $nin: [ROLES.SUPER_ADMIN, "super-admin", "admin"],
    };
  } else if (currentRole !== ROLES.SUPER_ADMIN) {
    const { hierarchy, userIndex } = await getUserHierarchyInfo(req.user._id);
    const allowedRoles = userIndex >= 0 ? hierarchy.slice(userIndex + 1) : [];
    filter.role = { $in: allowedRoles };
  }

  const defaultLimit = 20;
  let page = parseInt(req.query.page, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;

  let limit = parseInt(req.query.limit, 10);
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;

  const skip = (page - 1) * limit;
  const sort = { createdAt: -1, _id: -1 };

  const [users, total] = await Promise.all([
    User.find(filter)
      .select("-password -token")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  if (total === 0) {
    return next(new ErrorHandler("User not found", 404));
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Users retrieved successfully",
    data: users,
    metadata: {
      totalItems: total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
      count: users.length,
    },
  });
});

const getUserById = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.params.id).select("-password -token").lean();
  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }
  res.status(200).json({
    success: true,
    status: 200,
    message: "User retrieved successfully",
    data: user,
  });
});

const updateUser = catchAsync(async (req, res, next) => {
  const updates = { ...req.body };
  if (updates.password) {
    updates.password = await bcrypt.hash(updates.password, 10);
  }

  let update;
  if ("image" in req.body) {
    const normalized = normalizePhotoOrThrow(req.body?.image);
    delete updates.image;

    if (normalized === null) {
      update = { $set: updates, $unset: { image: 1 } };
    } else {
      update = { $set: { ...updates, image: normalized } };
    }
  } else {
    update = { $set: updates };
  }

  const user = await User.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  })
    .select("-password -token")
    .lean();

  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }

  await syncTenantDefaultUserMirror(req, user);

  res.status(200).json({
    status: 200,
    success: true,
    message: "User updated successfully",
    data: user,
  });
});

const deactivateUser = catchAsync(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }
  res.status(200).json({
    status: 200,
    success: true,
    message: "User deactivated",
  });
});

const reactivateUser = catchAsync(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { active: true },
    { new: true }
  );
  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }
  res
    .status(200)
    .json({ success: true, status: 200, message: "User reactivated" });
});

const updateUserPasswordAdminLevel = catchAsync(async (req, res, next) => {
  const { newPassword } = req.body;
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }

  const isSamePassword = await user.matchPassword(newPassword);

  if (isSamePassword) {
    return next(
      new ErrorHandler("New password cannot be the same as the old one.", 400)
    );
  }

  user.password = newPassword;
  user.passwordChangedHistory.push({
    changedBy: req.user._id,
    lastPassword: user.plainPassword,
    newPassword: newPassword,
  });
  user.plainPassword = newPassword;
  await user.save();

  if (user.token) {
    await BlackList.create({ token: user.token, createdAt: Date.now() });
  }

  res.status(200).json({
    status: 200,
    success: true,
    message: "Password changed successfully",
  });
});

const deleteUser = catchAsync(async (req, res, next) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) {
    return next(new ErrorHandler("User not found", 404));
  }
  res.status(200).json({ status: 200, success: true, message: "User deleted" });
});

module.exports = {
  createUser,
  getUsers,
  getUserById,
  updateUser,
  deactivateUser,
  reactivateUser,
  updateUserPasswordAdminLevel,
  deleteUser,
};
