const mongoose = require("mongoose");
const User = require("../models/User");
require("dotenv").config();
const connectDatabase = require("../config/db");

const getDefaultUser = () => ({
  name: process.env.DEFAULT_USER_NAME || "TANMAY GAIN",
  email: process.env.DEFAULT_USER_EMAIL || "tanmay@tallyaddons.in",
  phone: process.env.DEFAULT_USER_PHONE || "9382398471",
  password: process.env.DEFAULT_USER_PASSWORD || "<REDACTED>",
  role: process.env.DEFAULT_USER_ROLE || "super-admin",
});

const ensureDefaultUser = async () => {
  const defaultUser = getDefaultUser();
  const existingUser = await User.findOne({
    $or: [{ email: defaultUser.email }, { phone: defaultUser.phone }],
  });

  if (existingUser) {
    if (!existingUser.active) {
      existingUser.active = true;
      await existingUser.save();
    }
    return existingUser;
  }

  const user = new User(defaultUser);
  await user.save();
  return user;
};

if (require.main === module) {
  connectDatabase();
  ensureDefaultUser()
    .then((user) => {
      console.log("Default user ensured:", user.email || user.phone);
    })
    .catch((err) => {
      console.error("Error creating default user:", err);
    })
    .finally(() => {
      mongoose.connection.close();
    });
}

module.exports = { ensureDefaultUser };
