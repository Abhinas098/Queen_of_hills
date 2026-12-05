const catchAsync = require("../middlewares/catchAyncError");
const { getPlatformSettingsModel } = require("../config/adminDb");

// Read-only, for every logged-in user of every company — the Sidebar's "Need Help? Contact
// Support" widget. Values are set once by a platform Super Admin (superAdminController.js's
// getPlatformSettings/updatePlatformSettings), shared by every tenant.
const getSupportContact = catchAsync(async (req, res) => {
  const PlatformSettings = getPlatformSettingsModel();
  const settings = await PlatformSettings.findById("global").select("supportContact").lean();

  res.status(200).json({
    success: true,
    status: 200,
    data: settings?.supportContact || { enabled: false, phone: "", email: "", whatsapp: "" },
  });
});

module.exports = { getSupportContact };
