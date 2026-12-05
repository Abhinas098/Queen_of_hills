const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getChannelSyncCursorModel } = require("../config/adminDb");
const { runNow } = require("../utils/bookingChannelSync");

// Manual "Sync Now" for one tenant+channel — this is the endpoint to hit while testing a new
// booking-channel integration (e.g. WBTDCL) instead of waiting for the scheduled sweep.
const runSyncNow = catchAsync(async (req, res, next) => {
  const { tenantId, channel } = req.params;
  try {
    const totals = await runNow(tenantId, channel);
    res.status(200).json({ success: true, status: 200, data: totals });
  } catch (err) {
    return next(new ErrorHandler(err.message, 400));
  }
});

const getCursorStatus = catchAsync(async (req, res) => {
  const { tenantId, channel } = req.params;
  const CursorModel = getChannelSyncCursorModel();
  const cursor = await CursorModel.findOne({ tenantId: tenantId.toLowerCase().trim(), channel }).lean();
  res.status(200).json({ success: true, status: 200, data: cursor || null });
});

module.exports = { runSyncNow, getCursorStatus };
