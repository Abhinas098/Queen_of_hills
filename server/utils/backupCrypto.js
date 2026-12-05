const crypto = require("crypto");

// Data Backup encryption (2026-11-13, agent.md) — a downloaded backup file must only be openable
// by THIS ServeOps install, never on another machine. The key is derived from this server's own
// JWT_SECRET (or a dedicated BACKUP_ENCRYPTION_KEY override, if ever set) via scrypt — never
// stored inside the file itself, so a copied .sobak file is inert noise anywhere else; only a
// server holding the exact same secret can decrypt it. AES-256-GCM gives both confidentiality
// and tamper-detection (a modified file fails auth-tag verification instead of decrypting to
// garbage data that would then be silently restored).
const MAGIC = Buffer.from("SOBAK1");
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getKey() {
  const secret = process.env.BACKUP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("Neither BACKUP_ENCRYPTION_KEY nor JWT_SECRET is set — cannot encrypt/decrypt backups");
  }
  return crypto.scryptSync(secret, "serveops-data-backup", 32);
}

function encryptBuffer(plainBuffer) {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, authTag, ciphertext]);
}

function decryptBuffer(encryptedBuffer) {
  if (encryptedBuffer.length < MAGIC.length + IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error("File is too small to be a valid encrypted backup");
  }
  const magic = encryptedBuffer.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error("Not a ServeOps encrypted backup file (wrong format or opened on another system)");
  }
  let offset = MAGIC.length;
  const iv = encryptedBuffer.subarray(offset, offset + IV_LENGTH);
  offset += IV_LENGTH;
  const authTag = encryptedBuffer.subarray(offset, offset + AUTH_TAG_LENGTH);
  offset += AUTH_TAG_LENGTH;
  const ciphertext = encryptedBuffer.subarray(offset);

  const key = getKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Could not decrypt this backup — it wasn't created by this ServeOps system, or the file is corrupted");
  }
}

module.exports = { encryptBuffer, decryptBuffer };
