/**
 * Seeds the first super admin user into the admin DB.
 * Called automatically on server startup; safe to run multiple times.
 *
 * Credentials can be overridden via .env:
 *   SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD
 */

const { getSuperAdminModel } = require("../config/adminDb");

async function ensureSuperAdmin() {
  const email = (process.env.SUPER_ADMIN_EMAIL || "admin@tallyaddons.in").toLowerCase();
  const name  = process.env.SUPER_ADMIN_NAME     || "Platform Admin";
  const password = process.env.SUPER_ADMIN_PASSWORD || "Admin@1234";

  const SuperAdmin = getSuperAdminModel();
  const existing = await SuperAdmin.findOne({ email });
  if (existing) return existing;

  // The fallback password is written in the source code: never create it on a live server.
  if (process.env.NODE_ENV === "production" && !process.env.SUPER_ADMIN_PASSWORD) {
    console.warn(`[SuperAdmin] SUPER_ADMIN_PASSWORD is not set: not creating ${email}`);
    return null;
  }

  const admin = new SuperAdmin({ name, email, password });
  await admin.save();
  console.log(`[SuperAdmin] Created: ${email}`);
  return admin;
}

module.exports = { ensureSuperAdmin };
