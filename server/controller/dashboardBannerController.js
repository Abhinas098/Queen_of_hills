const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getTenantModel } = require("../config/adminDb");
const { invalidateTenantCache } = require("../middlewares/tenantResolver");

// Dashboard banner photo (2026-11-07) — same "tenant's own Super Admin/Manager self-serve edit"
// convention as the old printSettingsController.js (removed 2026-12-01) — read+write
// Tenant.printConfig directly, scoped to req.tenant — never :tenantId from the URL, unlike the Super Admin panel's own
// uploadCompanyReviewQr).
const uploadDashboardBanner = catchAsync(async (req, res, next) => {
  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant not resolved", 400));
  if (!req.file) return next(new ErrorHandler("No file uploaded", 400));

  const dashboardBannerImage = `/uploads/dashboard-banner/${req.file.filename}`;

  const Tenant = getTenantModel();
  // A new photo resets the position to dead-center (2026-11-07) — an old drag offset from a
  // previous (differently-framed) photo would otherwise carry over and crop the new one oddly
  // before anyone's had a chance to look at it, let alone adjust it.
  const tenant = await Tenant.findOneAndUpdate(
    { tenantId },
    { $set: { "printConfig.dashboardBannerImage": dashboardBannerImage, "printConfig.dashboardBannerPosition": "50% 50%" } },
    { new: true }
  ).select("printConfig.dashboardBannerImage domain").lean();

  if (!tenant) return next(new ErrorHandler("Tenant not found", 404));

  invalidateTenantCache(tenantId);
  if (tenant.domain) invalidateTenantCache(tenant.domain);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Dashboard banner photo updated successfully",
    dashboardBannerImage,
    dashboardBannerPosition: "50% 50%",
  });
});

// Save the drag-to-reposition offset (2026-11-07) — separate from the upload route above so
// re-adjusting an already-uploaded photo doesn't need to re-upload the file itself.
const updateDashboardBannerPosition = catchAsync(async (req, res, next) => {
  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant not resolved", 400));

  const x = Number(req.body?.x);
  const y = Number(req.body?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) {
    return next(new ErrorHandler("x and y must be numbers between 0 and 100", 400));
  }
  const dashboardBannerPosition = `${x}% ${y}%`;

  const Tenant = getTenantModel();
  const tenant = await Tenant.findOneAndUpdate(
    { tenantId },
    { $set: { "printConfig.dashboardBannerPosition": dashboardBannerPosition } },
    { new: true }
  ).select("domain").lean();

  if (!tenant) return next(new ErrorHandler("Tenant not found", 404));

  invalidateTenantCache(tenantId);
  if (tenant.domain) invalidateTenantCache(tenant.domain);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Dashboard banner position updated successfully",
    dashboardBannerPosition,
  });
});

const removeDashboardBanner = catchAsync(async (req, res, next) => {
  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant not resolved", 400));

  const Tenant = getTenantModel();
  const tenant = await Tenant.findOneAndUpdate(
    { tenantId },
    { $set: { "printConfig.dashboardBannerImage": "", "printConfig.dashboardBannerPosition": "50% 50%" } },
    { new: true }
  ).select("domain").lean();

  if (!tenant) return next(new ErrorHandler("Tenant not found", 404));

  invalidateTenantCache(tenantId);
  if (tenant.domain) invalidateTenantCache(tenant.domain);

  res.status(200).json({ success: true, status: 200, message: "Dashboard banner photo removed" });
});

module.exports = { uploadDashboardBanner, removeDashboardBanner, updateDashboardBannerPosition };
