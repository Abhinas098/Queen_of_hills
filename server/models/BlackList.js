const mongoose = require("mongoose");

const BlacklistSchema = new mongoose.Schema({
  token: {
    type: String,
    required: true,
  },
  blacklistedAt: {
    type: Date,
    default: Date.now,
  },
});

// Looked up by token on every signed-in request.
BlacklistSchema.index({ token: 1 });

const _Blacklist = mongoose.model("Blacklists", BlacklistSchema);
module.exports = require("../utils/autoModel")("Blacklists", _Blacklist);
