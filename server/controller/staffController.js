const StaffMember = require("../models/StaffMember");
const User = require("../models/User");
const DesignationMaster = require("../models/DesignationMaster");
const RestaurantTable = require("../models/RestaurantTable");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { normalizeRole, ROLES } = require("../utils/roles");

function getAvatarLabel(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function getDefaultDepartment(role) {
  switch (normalizeRole(role)) {
    case ROLES.MANAGER:
      return "Operations";
    case ROLES.CASHIER:
      return "Billing";
    case ROLES.WAITER:
      return "Floor";
    case ROLES.CHEF:
      return "Kitchen";
    default:
      return "General";
  }
}

function getDisplayRole(role) {
  const normalizedRole = normalizeRole(role);
  switch (normalizedRole) {
    case ROLES.SUPER_ADMIN:
      return "Super Admin";
    case ROLES.MANAGER:
      return "Manager";
    case ROLES.CASHIER:
      return "Cashier";
    case ROLES.WAITER:
      return "Waiter";
    case ROLES.CHEF:
      return "Chef";
    default:
      return String(role || "").trim() || "Unassigned";
  }
}

function getStaffLookupFilters({ phoneNumber, employeeCode }) {
  const filters = [];
  if (phoneNumber) filters.push({ phoneNumber });
  if (employeeCode) filters.push({ employeeCode });
  return filters.length ? filters : [{ _id: null }];
}

async function findLinkedUser({ phoneNumber, empId, email }) {
  const filters = [];
  if (phoneNumber) filters.push({ phone: phoneNumber });
  if (empId) filters.push({ empId });
  if (email) filters.push({ email });
  if (!filters.length) return null;
  return User.findOne({ $or: filters });
}

async function syncUserForStaff({
  existingUser = null,
  empId = "",
  name,
  email = "",
  phoneNumber,
  password = "",
  role
}) {
  const normalizedRole = normalizeRole(role);
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedEmpId = String(empId || "").trim().toUpperCase();
  const user = existingUser || (await findLinkedUser({ phoneNumber, empId: normalizedEmpId, email: normalizedEmail }));

  if (!user) {
    if (!normalizedEmail || !password) return null;

    return User.create({
      empId: normalizedEmpId,
      name,
      email: normalizedEmail,
      phone: phoneNumber,
      password,
      plainPassword: password,
      role: normalizedRole,
    });
  }

  user.empId = normalizedEmpId || user.empId;
  user.name = name;
  user.email = normalizedEmail || user.email;
  user.phone = phoneNumber;
  user.role = normalizedRole;
  user.active = true;

  if (password) {
    user.password = password;
    user.plainPassword = password;
  }

  await user.save();
  return user;
}

function mergeStaffWithUser(staffMember, user) {
  const source = typeof staffMember.toObject === "function" ? staffMember.toObject() : { ...staffMember };
  return {
    ...source,
    empId: user?.empId || source.empId || source.employeeCode || "",
    employeeCode: source.employeeCode || user?.empId || "",
    email: user?.email || source.email || "",
    phoneNumber: source.phoneNumber || user?.phone || "",
    role: getDisplayRole(source.role || user?.role),
    department: source.department || getDefaultDepartment(source.role || user?.role),
  };
}

// The tables chosen on the staff form. Only a waiter holds tables; any other role gives them all up.
// `tableIds` left out means "leave the assignment as it is".
async function saveStaffTables(staffId, role, tableIds) {
  if (normalizeRole(role) !== ROLES.WAITER) {
    await RestaurantTable.updateMany({ assignedWaiters: staffId }, { $pull: { assignedWaiters: staffId } });
    return;
  }
  if (!Array.isArray(tableIds)) return;
  const ids = tableIds.filter((id) => /^[a-f0-9]{24}$/i.test(String(id)));
  await RestaurantTable.updateMany({ assignedWaiters: staffId, _id: { $nin: ids } }, { $pull: { assignedWaiters: staffId } });
  if (ids.length) await RestaurantTable.updateMany({ _id: { $in: ids }, isActive: true }, { $addToSet: { assignedWaiters: staffId } });
}

const getNextEmpId = catchAsync(async (req, res) => {
  const staffCodes = await StaffMember.find({ employeeCode: { $regex: /^EMP\d+$/i }, active: true })
    .select("employeeCode").lean();
  const userCodes = await User.find({ empId: { $regex: /^EMP\d+$/i } })
    .select("empId").lean();

  const nums = [
    ...staffCodes.map((s) => parseInt(String(s.employeeCode || "").replace(/^EMP/i, ""), 10)),
    ...userCodes.map((u) => parseInt(String(u.empId || "").replace(/^EMP/i, ""), 10)),
  ].filter((n) => Number.isFinite(n) && n > 0);

  const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
  res.status(200).json({ success: true, empId: `EMP${String(next).padStart(3, "0")}` });
});

const createStaffMember = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  const role = normalizeRole(req.body.role);
  const department = String(req.body.department || "").trim() || getDefaultDepartment(role);
  const phoneNumber = String(req.body.phoneNumber || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const empId = String(req.body.empId || req.body.employeeCode || "").trim().toUpperCase();
  const password = String(req.body.password || "");

  if (!name || !role || !department || !phoneNumber) {
    return next(new ErrorHandler("name, role, department and phoneNumber are required", 400));
  }

  const existingStaff = await StaffMember.findOne({ $or: getStaffLookupFilters({ phoneNumber, employeeCode: empId }) });
  if (existingStaff) {
    const dupeEmpId = empId && String(existingStaff.employeeCode || "").toUpperCase() === empId;
    const dupePhone = existingStaff.phoneNumber === phoneNumber;
    if (dupeEmpId) return next(new ErrorHandler("Employee ID already exists. Please use a different ID.", 400));
    if (dupePhone) return next(new ErrorHandler("Phone number is already registered.", 400));
    return next(new ErrorHandler("Staff member already exists.", 400));
  }

  const existingUser = await findLinkedUser({ phoneNumber, empId, email });
  if (existingUser && String(existingUser.active) !== "false") {
    if (empId && existingUser.empId === empId) return next(new ErrorHandler("Employee ID already exists. Please use a different ID.", 400));
    if (email && existingUser.email === email) return next(new ErrorHandler("Email address is already registered.", 400));
    if (existingUser.phone === phoneNumber) return next(new ErrorHandler("Phone number is already registered.", 400));
    return next(new ErrorHandler("A user already exists with these details.", 400));
  }

  const staffMember = await StaffMember.create({
    name,
    role: getDisplayRole(role),
    department,
    phoneNumber,
    avatar: String(req.body.avatar || getAvatarLabel(name)).trim(),
    employeeCode: empId,
    status: req.body.status || "available",
  });

  const user = await syncUserForStaff({
    existingUser,
    empId,
    name,
    email,
    phoneNumber,
    password,
    role,
  });

  await saveStaffTables(staffMember._id, role, req.body.tableIds);

  res.status(201).json({
    success: true,
    status: 201,
    message: "Staff member created successfully",
    data: mergeStaffWithUser(staffMember, user),
  });
});

const getStaffMembers = catchAsync(async (req, res) => {
  const filter = { active: true };
  if (req.query.role) filter.role = req.query.role;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) filter.$text = { $search: String(req.query.search).trim() };

  // Any role except Super Admin counts as "staff" here — built-in (Manager/Cashier/Waiter/Chef)
  // or a custom designation from Designation Master alike (2026-11-03).
  const users = await User.find({
    active: true,
    role: { $nin: ["super-admin", "super admin", "admin"] },
  })
    .select("empId name email phone role active")
    .lean();

  const staffMembers = await StaffMember.find(filter).sort({ role: 1, name: 1 });
  const staffByPhone = new Map(staffMembers.map((entry) => [String(entry.phoneNumber || "").trim(), entry]));
  // One read for the employee codes, instead of one query per user inside the loop below.
  const codes = [...new Set(users.map((user) => String(user.empId || "").trim().toUpperCase()).filter(Boolean))];
  const staffByCode = new Map();
  if (codes.length) {
    for (const entry of await StaffMember.find({ employeeCode: { $in: codes }, active: true })) {
      if (!staffByCode.has(entry.employeeCode)) staffByCode.set(entry.employeeCode, entry);
    }
  }

  for (const user of users) {
    const phoneNumber = String(user.phone || "").trim();
    const empId = String(user.empId || "").trim().toUpperCase();
    let staffMember = staffByPhone.get(phoneNumber);

    if (!staffMember && empId) {
      staffMember = staffByCode.get(empId) || null;
      if (staffMember) {
        staffByPhone.set(phoneNumber, staffMember);
      }
    }

    if (!staffMember) {
      staffMember = await StaffMember.create({
        name: user.name,
        role: getDisplayRole(user.role),
        department: getDefaultDepartment(user.role),
        phoneNumber,
        avatar: getAvatarLabel(user.name),
        employeeCode: empId,
        status: "available",
      });
      staffMembers.push(staffMember);
      staffByPhone.set(phoneNumber, staffMember);
      if (empId) staffByCode.set(empId, staffMember);
      continue;
    }

    let shouldSave = false;

    if (!staffMember.employeeCode && empId) {
      staffMember.employeeCode = empId;
      shouldSave = true;
    }
    if (!staffMember.department) {
      staffMember.department = getDefaultDepartment(user.role);
      shouldSave = true;
    }
    const displayRole = getDisplayRole(user.role);
    if (!staffMember.role || normalizeRole(staffMember.role) !== normalizeRole(displayRole)) {
      staffMember.role = displayRole;
      shouldSave = true;
    }
    if (!staffMember.avatar) {
      staffMember.avatar = getAvatarLabel(user.name);
      shouldSave = true;
    }

    if (shouldSave) {
      await staffMember.save();
    }
  }

  const userByPhone = new Map(users.map((user) => [String(user.phone || "").trim(), user]));
  const enrichedStaffMembers = staffMembers.map((staffMember) =>
    mergeStaffWithUser(staffMember, userByPhone.get(String(staffMember.phoneNumber || "").trim()))
  );

  res.status(200).json({
    success: true,
    status: 200,
    message: "Staff members fetched successfully",
    count: enrichedStaffMembers.length,
    data: enrichedStaffMembers,
  });
});

const getStaffMemberById = catchAsync(async (req, res, next) => {
  const staffMember = await StaffMember.findById(req.params.id);
  if (!staffMember) return next(new ErrorHandler("Staff member not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Staff member fetched successfully",
    data: staffMember,
  });
});

const updateStaffMember = catchAsync(async (req, res, next) => {
  const staffMember = await StaffMember.findById(req.params.id);
  if (!staffMember) return next(new ErrorHandler("Staff member not found", 404));
  const previousPhoneNumber = String(staffMember.phoneNumber || "").trim();
  const previousEmpId = String(staffMember.employeeCode || "").trim().toUpperCase();

  const nextName = String(req.body.name ?? staffMember.name).trim();
  const nextRole = normalizeRole(req.body.role ?? staffMember.role);
  const nextDepartment = String(req.body.department ?? staffMember.department).trim() || getDefaultDepartment(nextRole);
  const nextPhoneNumber = String(req.body.phoneNumber ?? req.body.phone ?? staffMember.phoneNumber).trim();
  const nextEmpId = String(req.body.empId ?? req.body.employeeCode ?? staffMember.employeeCode).trim().toUpperCase();
  const nextEmail = String(req.body.email || "").trim().toLowerCase();
  const nextPassword = String(req.body.password || "");

  if (!nextName || !nextRole || !nextDepartment || !nextPhoneNumber) {
    return next(new ErrorHandler("name, role, department and phoneNumber are required", 400));
  }

  staffMember.name = nextName;
  staffMember.role = getDisplayRole(nextRole);
  staffMember.department = nextDepartment;
  staffMember.phoneNumber = nextPhoneNumber;
  staffMember.employeeCode = nextEmpId;
  staffMember.status = req.body.status || staffMember.status;
  staffMember.avatar = String(req.body.avatar || getAvatarLabel(nextName)).trim();
  await staffMember.save();

  const user = await findLinkedUser({
    phoneNumber: previousPhoneNumber || nextPhoneNumber,
    empId: previousEmpId || nextEmpId,
    email: nextEmail,
  });

  const syncedUser = await syncUserForStaff({
    existingUser: user,
    empId: nextEmpId,
    name: nextName,
    email: nextEmail,
    phoneNumber: nextPhoneNumber,
    password: nextPassword,
    role: nextRole,
  });

  await saveStaffTables(staffMember._id, nextRole, req.body.tableIds);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Staff member updated successfully",
    data: mergeStaffWithUser(staffMember, syncedUser),
  });
});

const deleteStaffMember = catchAsync(async (req, res, next) => {
  const staffMember = await StaffMember.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!staffMember) return next(new ErrorHandler("Staff member not found", 404));

  await RestaurantTable.updateMany({ assignedWaiters: staffMember._id }, { $pull: { assignedWaiters: staffMember._id } });

  const user = await findLinkedUser({
    phoneNumber: String(staffMember.phoneNumber || "").trim(),
    empId: String(staffMember.employeeCode || "").trim().toUpperCase(),
  });
  if (user) {
    user.active = false;
    await user.save();
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Staff member removed successfully",
  });
});

// ─── DESIGNATION MASTER (2026-11-03) ────────────────────────────────────────
// Admin-managed list of custom staff designations (e.g. "Captain"). The 5 built-in
// roles (Manager/Cashier/Waiter/Chef, plus hardcoded Super Admin) are NOT stored here —
// this only adds to that list. Same simple {name, active} recipe as UnitMaster.

const getDesignations = catchAsync(async (req, res) => {
  const designations = await DesignationMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Designations fetched successfully", data: designations });
});

const createDesignation = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Designation name is required", 400));

  const designation = await DesignationMaster.create({ name });
  res.status(201).json({ success: true, status: 201, message: "Designation added successfully", data: designation });
});

const updateDesignation = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Designation name is required", 400));

  const designation = await DesignationMaster.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  if (!designation) return next(new ErrorHandler("Designation not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Designation updated successfully", data: designation });
});

const deleteDesignation = catchAsync(async (req, res, next) => {
  const designation = await DesignationMaster.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!designation) return next(new ErrorHandler("Designation not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Designation removed successfully" });
});

module.exports = {
  getNextEmpId,
  createStaffMember,
  getStaffMembers,
  getStaffMemberById,
  updateStaffMember,
  deleteStaffMember,
  getDesignations,
  createDesignation,
  updateDesignation,
  deleteDesignation,
};
