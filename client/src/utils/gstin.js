const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const VALID_STATE_CODES = new Set([
  '01','02','03','04','05','06','07','08','09','10',
  '11','12','13','14','15','16','17','18','19','20',
  '21','22','23','24','25','26','27','28','29','30',
  '31','32','33','34','35','36','37','38',
]);

// 2 state digits + 5 PAN letters + 4 PAN digits + 1 PAN letter + entity (1-9/A-Z) + Z + checksum
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// UIN (Unique Identification Number, 2026-09-28, agent.md) — issued to embassies/UN bodies/other
// notified persons under CGST §25(9). NOT PAN-based, so it never matches GSTIN_REGEX above (real
// incident: UNICEF's "19UNO0003UNN..." was flagged "Invalid GSTIN format" and its auto-fill
// lookup never fired, since the field only fires that lookup on a valid() result). There's no
// public, checksum-verifiable UIN algorithm the way there is for GSTIN, so this only checks the
// documented SHAPE — 15 chars, a real state code, then 13 alphanumeric — not a checksum. This
// field is explicitly labelled "GSTIN/UIN No." everywhere it's used, so accepting this shape too
// (not just strict GSTIN) is the field doing what it already claims to do.
const UIN_REGEX = /^[0-9]{2}[A-Z0-9]{13}$/;

function computeChecksum(first14) {
  const FACTOR = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const idx = CHARSET.indexOf(first14[i]);
    const product = idx * FACTOR[i];
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36];
}

/**
 * Validate a GSTIN string.
 * Returns { valid: true, error: null } on success.
 * Returns { valid: false, error: string | null } on failure.
 * error is null when value is empty (so "required" is handled separately by the caller).
 */
export function validateGstin(raw) {
  const v = (raw || '').toUpperCase().trim();
  if (!v) return { valid: false, error: null };
  if (v.length < 15) return { valid: false, error: `${v.length}/15 characters entered` };
  const stateCode = v.slice(0, 2);
  if (!GSTIN_REGEX.test(v)) {
    // UIN fallback (2026-09-28, agent.md) — not PAN-based, so it never matches the strict GSTIN
    // shape above. Structural check only (state code + 13 alphanumeric) since there's no public
    // UIN checksum algorithm to verify against, unlike GSTIN below.
    if (UIN_REGEX.test(v) && VALID_STATE_CODES.has(stateCode)) return { valid: true, error: null };
    return { valid: false, error: 'Invalid GSTIN format' };
  }
  if (!VALID_STATE_CODES.has(stateCode)) return { valid: false, error: `Invalid state code "${stateCode}"` };
  const expected = computeChecksum(v.slice(0, 14));
  if (v[14] !== expected) return { valid: false, error: 'Invalid GSTIN — checksum mismatch' };
  return { valid: true, error: null };
}

export const isValidGstin = (raw) => validateGstin(raw).valid;
