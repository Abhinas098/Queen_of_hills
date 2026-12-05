const crypto = require("crypto");

// 256 random bits: URL-safe, and too large to guess, so a plain SHA-256 is enough to store.
const newSecret = () => crypto.randomBytes(32).toString("base64url");
const hashSecret = (secret) => crypto.createHash("sha256").update(String(secret)).digest("hex");

module.exports = { newSecret, hashSecret };
