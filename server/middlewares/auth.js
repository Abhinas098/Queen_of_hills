const jwt = require("jsonwebtoken");
const User = require("../models/User");
const ErrorHandler = require("../middlewares/errorHandler");
const catchAsync = require("../middlewares/catchAyncError");
const BlackList = require("../models/BlackList");
const { getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { deriveEffectiveModules } = require("./tenantResolver");

const isAuth = catchAsync(async (req, res, next) => {
  try {
    let token;
    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    const BlackListModel = req.tenantDB ? req.tenantDB.model("Blacklists") : BlackList;
    const blacklistedToken = await BlackListModel.findOne({ token });
    if (blacklistedToken) {
      return next(new ErrorHandler("Invalid Token: Please re-login", 401));
    }

    if (!token) {
      return next(
        new ErrorHandler(
          "Unauthorised: You are not logged in! Please login to get access",
          401
        )
      );
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Restore tenant DB from JWT when tenantResolver didn't set one (e.g. no header sent)
    if (decoded.tenantId && !req.tenantDB) {
      try {
        const tenant = await getTenantModel().findOne({ tenantId: decoded.tenantId, active: true }).lean();
        if (tenant) {
          req.tenantDB = await getTenantDB(tenant);
          req.tenant = { ...tenant, modules: deriveEffectiveModules(tenant) };
        }
      } catch (_) { /* fall through to default DB */ }
    }

    const UserModel = req.tenantDB ? req.tenantDB.model("Users") : User;
    req.user = await UserModel.findById(decoded.id).select("-password");
    if (!req.user) {
      return next(new ErrorHandler("Unauthorised: User not found", 401));
    }
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(
        new ErrorHandler("Unauthorised: Please re-login", 401)
      );
    }
    return next(new ErrorHandler("Unauthorised: Please re-login", 401));
  }
});

module.exports = {
  isAuth,
};
