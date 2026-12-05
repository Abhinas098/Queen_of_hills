const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { initiateTransaction, getTransactionStatus, cancelTransaction, getTerminals } = require("../integrations/pinlabs/pinlabsService");

const initiate = catchAsync(async (req, res, next) => {
  const { amountRupees, mode, payment, terminalId } = req.body;
  if (!amountRupees || !mode) return next(new ErrorHandler("amountRupees and mode are required", 400));

  // terminalId is required once a tenant has more than one enabled terminal — initiateTransaction
  // (via getCredentials) only auto-picks when exactly one terminal is configured.
  const terminals = getTerminals(req.tenant);
  if (terminals.length > 1 && !terminalId) {
    return next(new ErrorHandler("terminalId is required — multiple Pine Labs terminals are configured", 400));
  }

  const result = await initiateTransaction({
    tenant: req.tenant,
    amountRupees,
    mode,
    payment: payment || {},
    userId: req.user?._id,
    terminalId,
  });

  res.status(201).json({ success: true, data: result });
});

const status = catchAsync(async (req, res, next) => {
  const session = await getTransactionStatus({
    tenant: req.tenant,
    transactionNumber: req.params.transactionNumber,
  });
  if (!session) return next(new ErrorHandler("Transaction session not found or expired", 404));

  res.status(200).json({ success: true, data: session });
});

const cancel = catchAsync(async (req, res, next) => {
  const session = await cancelTransaction({
    tenant: req.tenant,
    transactionNumber: req.params.transactionNumber,
  });
  if (!session) return next(new ErrorHandler("Transaction session not found or expired", 404));

  res.status(200).json({ success: true, data: session });
});

// Returns whether Pine Labs is configured for this tenant, and the list of enabled terminals to
// choose from — client shows a terminal picker only when there's more than one (2026-11-19).
const configCheck = catchAsync(async (req, res) => {
  const terminals = getTerminals(req.tenant);
  res.status(200).json({
    success: true,
    data: {
      configured: terminals.length > 0,
      terminals: terminals.map((t) => ({ terminalId: t.terminalId, name: t.name })),
    },
  });
});

module.exports = { initiate, status, cancel, configCheck };
