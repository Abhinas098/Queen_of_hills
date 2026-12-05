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

const _Blacklist = mongoose.model("Blacklists", BlacklistSchema);
module.exports = require("../utils/autoModel")("Blacklists", _Blacklist);
