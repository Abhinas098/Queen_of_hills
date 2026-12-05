const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const AccessControl = require("../models/AccessControl");
const DesignationMaster = require("../models/DesignationMaster");
const { getCatalogEntry, getPermissionMatrix, normalizeRoles } = require("../utils/accessControl");
const { APP_ROLES, ROLES } = require("../utils/roles");

// Built-in roles plus every active custom designation from Designation Master (2026-11-03) —
// the full set of role names Access Control is allowed to grant permissions to.
async function getAllRoleNames() {
  const designations = await DesignationMaster.find({ active: true }).select("name").lean();
  const designationRoles = normalizeRoles(designations.map((d) => d.name));
  return [...new Set([...APP_ROLES, ...designationRoles])];
}

const getAccessControlMatrix = catchAsync(async (req, res) => {
  const [roles, permissions] = await Promise.all([getAllRoleNames(), getPermissionMatrix()]);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Access control fetched successfully",
    data: {
      roles,
      permissions,
    },
  });
});

const updateAccessControl = catchAsync(async (req, res, next) => {
  const updates = Array.isArray(req.body?.permissions) ? req.body.permissions : [];

  if (!updates.length) {
    return next(new ErrorHandler("permissions array is required", 400));
  }

  const validRoles = await getAllRoleNames();

  for (const entry of updates) {
    const catalogEntry = getCatalogEntry(entry?.key);
    if (!catalogEntry) {
      return next(new ErrorHandler(`Unknown permission key: ${entry?.key || "missing"}`, 400));
    }

    const allowedRoles = normalizeRoles(entry.allowedRoles).filter((role) => validRoles.includes(role));
    const finalRoles = normalizeRoles([ROLES.SUPER_ADMIN, ...allowedRoles]);

    await AccessControl.findOneAndUpdate(
      { key: catalogEntry.key },
      {
        key: catalogEntry.key,
        allowedRoles: finalRoles,
        updatedBy: req.user?._id || null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const permissions = await getPermissionMatrix();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Access control updated successfully",
    data: {
      roles: validRoles,
      permissions,
    },
  });
});

module.exports = {
  getAccessControlMatrix,
  updateAccessControl,
};
