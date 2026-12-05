// One-time data fix (2026-09-04) — run once:
//   node server/scripts/fixRoom214RateSinclairsAug2026.js
//
// Sinclairs Hotels, Room 214, booking FBSLG/26/1419, bill SLGFOM/26/1589 (Cleartrip, BTC,
// status: settlement_pending — not yet collected from the company). Client confirmed the correct
// negotiated rate for this stay is ₹3,910/night. The settled HotelTransaction already stores
// `roomRate: 3910` correctly, but `roomCharges: 8410` does NOT equal roomRate × nights
// (3910 × 3 = 11,730) — a ₹3,320 shortfall with no discount recorded (discountAmount: 0).
// Root cause is not fully provable from data alone (the exact ratePeriods state at the moment of
// checkout wasn't preserved anywhere) — see brain.md's §151 for the investigation writeup — but
// the server never recomputes/validates roomCharges against ratePeriods at settlement, so a
// stale/partial read in the billing dialog at that moment would explain it. No e-invoice/IRN was
// ever generated for this bill (verified against EinvoiceRecord — zero matches), so correcting the
// figures here carries no GST e-invoice compliance conflict.
//
// This recomputes every dependent field from the corrected roomCharges — subtotal, taxableValue,
// the 5%-slab GST bucket, taxAmount, totalAmount, and (since nothing has actually been collected
// yet) totalPaid/balanceDue — leaving every other field (guest info, dates, discountAmount,
// planCharges, other-services fields) untouched.
//
// Safe to re-run: no-ops if roomCharges no longer equals the old 8410 figure (already fixed).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/1589";
const OLD_ROOM_CHARGES = 8410;
const CORRECT_ROOM_RATE = 3910;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findOne({ billNo: BILL_NO });
  if (!tx) { console.log(`No transaction found for ${BILL_NO} — nothing to do.`); process.exit(0); }
  if (round2(tx.roomCharges) !== OLD_ROOM_CHARGES) {
    console.log(`roomCharges is already ${tx.roomCharges}, not the old ${OLD_ROOM_CHARGES} figure — already fixed, skipping.`);
    process.exit(0);
  }

  const nights = Number(tx.nights) || 0;
  const roomCharges = round2(CORRECT_ROOM_RATE * nights);
  const planCharges = round2(tx.planCharges) || 0; // unchanged — this booking has no food plan
  const subtotal = round2(roomCharges + planCharges);
  const discountAmount = round2(tx.discountAmount) || 0; // unchanged, was 0
  const taxableValue = round2(subtotal - discountAmount);

  // Same 5% GST slab as the original record (cgstAmount was exactly 2.5% of the old subtotal).
  const cgstAmount = round2(taxableValue * 0.025);
  const sgstAmount = round2(taxableValue * 0.025);
  const taxAmount = round2(cgstAmount + sgstAmount);

  const rawTotal = taxableValue + taxAmount;
  const totalAmount = Math.round(rawTotal);
  const roundOff = round2(totalAmount - rawTotal);

  const before = {
    roomCharges: tx.roomCharges, subtotal: tx.subtotal, taxableValue: tx.taxableValue,
    cgstAmount: tx.cgstAmount, sgstAmount: tx.sgstAmount, taxAmount: tx.taxAmount,
    accom5Total: tx.accom5Total, accomCgst5: tx.accomCgst5,
    totalAmount: tx.totalAmount, totalPaid: tx.totalPaid, balanceDue: tx.balanceDue,
  };

  tx.roomRate = CORRECT_ROOM_RATE; // already 3910, set explicitly for clarity
  tx.roomCharges = roomCharges;
  tx.subtotal = subtotal;
  tx.taxableValue = taxableValue;
  tx.cgstAmount = cgstAmount;
  tx.sgstAmount = sgstAmount;
  tx.taxAmount = taxAmount;
  tx.accom5Total = taxableValue; // this booking's whole room revenue sits in the 5% slab
  tx.accomCgst5 = cgstAmount;
  tx.roundOff = roundOff;
  tx.totalAmount = totalAmount;
  // Nothing has actually been collected from Cleartrip yet (settlement_pending) — the full
  // corrected amount is what's now owed.
  tx.totalPaid = totalAmount;
  tx.balanceDue = totalAmount;

  await tx.save();

  console.log("Before:", before);
  console.log("After: ", {
    roomCharges: tx.roomCharges, subtotal: tx.subtotal, taxableValue: tx.taxableValue,
    cgstAmount: tx.cgstAmount, sgstAmount: tx.sgstAmount, taxAmount: tx.taxAmount,
    accom5Total: tx.accom5Total, accomCgst5: tx.accomCgst5,
    totalAmount: tx.totalAmount, totalPaid: tx.totalPaid, balanceDue: tx.balanceDue,
  });

  process.exit(0);
}

main().catch((err) => {
  console.error("[FixRoom214RateSinclairs] FAILED:", err);
  process.exit(1);
});
