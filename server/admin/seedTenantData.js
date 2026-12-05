const User = require("../models/User");

// Seeds the default admin user into a tenant's database.
// Called automatically by provisionClient.js when a new client is created.
//
// WHY WE PASS tenantConn:
// The User model registered via require("../models/User") is bound to the DEFAULT connection.
// To create the user in the TENANT's separate database, we must get the User model
// from that tenant's connection instead.
async function ensureTenantDefaultUser(tenantConn, userConfig) {
  const { name, email, phone, password, role = "super-admin" } = userConfig;

  // Get the User model bound to this specific tenant connection
  let UserModel;
  try {
    UserModel = tenantConn.model("Users");
  } catch {
    // Fallback: register schema on this connection if not already present
    UserModel = tenantConn.model("Users", User.schema);
  }

  const existing = await UserModel.findOne({
    $or: [
      ...(email ? [{ email }] : []),
      ...(phone ? [{ phone }] : []),
    ],
  });

  if (existing) {
    console.log(`[Seed] Default user already exists: ${email || phone}`);
    return existing;
  }

  // The User schema's pre-save hook will hash this password automatically
  const user = new UserModel({ name, email, phone, password, role, active: true });
  await user.save();

  console.log(`[Seed] Default user created: ${email || phone}`);
  return user;
}

module.exports = { ensureTenantDefaultUser };
