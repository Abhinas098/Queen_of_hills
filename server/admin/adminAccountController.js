// Platform admin: which restaurant accounts belong to one admin (admin/adminAccountModel.js).
const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getAdminAccountModel, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { isCompanyAdmin, businessName } = require("../utils/linkedRestaurants");

const ok = (res, data, message = "") => res.status(200).json({ success: true, status: 200, message, data });

async function openTenant(tenantId) {
  const tenant = await getTenantModel().findOne({ tenantId: String(tenantId || "").toLowerCase() }).lean();
  return tenant ? { tenant, conn: await getTenantDB(tenant) } : null;
}

// The company admin users of one restaurant, to pick from.
const listTenantAdmins = catchAsync(async (req, res, next) => {
  const opened = await openTenant(req.params.tenantId);
  if (!opened) return next(new ErrorHandler("Company not found", 404));
  const users = await opened.conn.model("Users").find({ active: true }).select("name email phone role active").lean();
  return ok(res, users.filter(isCompanyAdmin).map(({ _id, name, email, phone }) => ({ userId: _id, name, email, phone })));
});

async function present(group) {
  const accounts = await Promise.all(
    group.accounts.map(async ({ tenantId, userId }) => {
      const base = { tenantId, userId, company: tenantId, userName: "", email: "", usable: false };
      try {
        const opened = await openTenant(tenantId);
        if (!opened) return base;
        const user = await opened.conn.model("Users").findById(userId).select("name email role active").lean();
        return {
          ...base,
          company: businessName(opened.tenant),
          userName: user?.name || "",
          email: user?.email || "",
          usable: opened.tenant.active !== false && isCompanyAdmin(user),
        };
      } catch {
        return base;
      }
    })
  );
  return { _id: group._id, name: group.name, active: group.active, accounts };
}

// Every account must be a real, active company admin of a real company.
async function cleanBody(body) {
  const name = String(body.name || "").trim().slice(0, 80);
  if (!name) throw new ErrorHandler("Enter the admin's name", 400);
  const wanted = Array.isArray(body.accounts) ? body.accounts.slice(0, 50) : [];
  const accounts = [];
  for (const item of wanted) {
    const opened = await openTenant(item.tenantId);
    const user = opened && mongoose.Types.ObjectId.isValid(item.userId)
      ? await opened.conn.model("Users").findById(item.userId).select("role active").lean()
      : null;
    if (!isCompanyAdmin(user)) throw new ErrorHandler(`Choose an active company admin for ${item.tenantId || "each restaurant"}`, 400);
    if (accounts.some((a) => a.tenantId === opened.tenant.tenantId)) throw new ErrorHandler("Add each restaurant only once", 400);
    accounts.push({ tenantId: opened.tenant.tenantId, userId: user._id });
  }
  if (accounts.length < 2) throw new ErrorHandler("Add at least two restaurants", 400);
  return { name, accounts, active: body.active !== false };
}

const duplicate = (error) =>
  error?.code === 11000 ? new ErrorHandler("One of these accounts is already assigned to another admin", 409) : error;

const listAdminAccounts = catchAsync(async (req, res) => {
  const groups = await getAdminAccountModel().find().sort({ name: 1 }).lean();
  return ok(res, await Promise.all(groups.map(present)));
});

const createAdminAccount = catchAsync(async (req, res, next) => {
  const Model = getAdminAccountModel();
  const payload = await cleanBody(req.body);
  await Model.init();
  try {
    const group = await Model.create(payload);
    return ok(res, await present(group.toObject()), "Saved");
  } catch (error) {
    return next(duplicate(error));
  }
});

const updateAdminAccount = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Not found", 404));
  const payload = await cleanBody(req.body);
  try {
    const group = await getAdminAccountModel().findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true }).lean();
    if (!group) return next(new ErrorHandler("Not found", 404));
    return ok(res, await present(group), "Saved");
  } catch (error) {
    return next(duplicate(error));
  }
});

const deleteAdminAccount = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Not found", 404));
  const group = await getAdminAccountModel().findByIdAndDelete(req.params.id);
  if (!group) return next(new ErrorHandler("Not found", 404));
  return ok(res, null, "Removed");
});

module.exports = { listTenantAdmins, listAdminAccounts, createAdminAccount, updateAdminAccount, deleteAdminAccount };
