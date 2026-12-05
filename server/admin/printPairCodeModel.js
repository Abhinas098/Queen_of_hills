const mongoose = require("mongoose");

// One-time connection code for a print counter. It lives in the admin DB because the Print Agent
// sends only the code: this is what says which company it belongs to.
const printPairCodeSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    counterId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

printPairCodeSchema.index({ tenantId: 1, counterId: 1 });
printPairCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = printPairCodeSchema;
