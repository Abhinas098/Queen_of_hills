const mongoose = require("mongoose");

const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is not set");
  }

  try {
    // Compatibility guard for legacy populate paths that are no longer modeled.
    mongoose.set("strictPopulate", false);
    await mongoose.connect(process.env.MONGO_URI, {
      maxPoolSize: 10,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      // Same auth options as adminDb.js/tenantDb.js — see the comment in connectAdminDB().
      ...(process.env.MONGO_AUTH_SOURCE && { authSource: process.env.MONGO_AUTH_SOURCE }),
      ...(process.env.MONGO_REPLICA_SET && { replicaSet: process.env.MONGO_REPLICA_SET }),
    });
    console.log("MongoDB connected successfully");
  } catch (error) {
    // Without the database every request would fail: stop, and let PM2 start the server again.
    console.error("MongoDB connection failed:", error.message);
    throw error;
  }
};

module.exports = connectDB;
