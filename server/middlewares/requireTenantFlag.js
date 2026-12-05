'use strict';

const ErrorHandler = require('./errorHandler');

// Blocks a route unless the tenant has this Super Admin switch turned on. A feature that is off is
// absent for that tenant (agent.md §8) — the API refuses rather than returning empty data.
module.exports = (flag) => (req, res, next) => {
  if (req.tenant?.[flag] === true) return next();
  return next(new ErrorHandler('This feature is not enabled for this property', 403));
};
