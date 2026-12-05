// Module guard — blocks access to API routes if the tenant's plan doesn't include that module.
// Must be used AFTER tenantResolver middleware so req.tenant is available.
//
// Usage in routes:
//   router.use('/banquet',  requireModule('banquet'),  banquetRoutes)
//   router.use('/reports',  requireModule('reports'),  reportRoutes)

function requireModule(moduleName) {
  const allowed = Array.isArray(moduleName) ? moduleName : [moduleName];
  return (req, res, next) => {
    if (!req.tenant) {
      // No tenant context = default/single-tenant mode — allow all modules through
      return next();
    }

    if (!Array.isArray(req.tenant.modules) || !allowed.some((m) => req.tenant.modules.includes(m))) {
      return res.status(403).json({
        success: false,
        status: 403,
        message: `The "${allowed.join(" or ")}" module is not enabled for your account. Please contact your administrator.`,
      });
    }

    next();
  };
}

module.exports = { requireModule };
