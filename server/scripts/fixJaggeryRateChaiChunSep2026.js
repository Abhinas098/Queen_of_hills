// One-time data fix (2026-09-05) — run once:
//   node server/scripts/fixJaggeryRateChaiChunSep2026.js
//
// Chai Chun, jaggery allotment (STORE CC -> KITCHEN, 580 GM, 2026-09-03). Store's own purchase
// record for jaggery is an "Opening Balance" import with rate: 0 (no real price was ever entered),
// so this allotment's rate should have auto-filled to ₹0 — instead it was manually typed as 46,
// almost certainly intended as "₹46 per KG" (a plausible real jaggery price). But the allotment's
// own Unit was GM, and a manually-typed rate is taken literally as "per 1 of whatever unit is
// showing" (see AllotmentTab.jsx's rateEdited escape hatch — no unit rescaling on manual entry), so
// it was saved as ₹46/GM instead of ₹0.046/GM. That 1000x error is why this single row's line value
// (580 GM x rate) was wildly inflated relative to every other row in the Allotment report.
//
// This assumes the intended real-world price was ₹46/KG (0.046/GM) — confirm with whoever entered
// it if that assumption is wrong before relying on this script; it only corrects this one document.
// Safe to re-run: no-ops if rate is no longer 46 (already fixed).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const CHAI_CHUN_TENANT_ID = "chai-chun-private-limited";
const OLD_RATE = 46;
const CORRECT_RATE = 0.046; // ₹46/KG converted to ₹/GM (÷1000), matching this row's Unit: GM

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: CHAI_CHUN_TENANT_ID }).select("tenantId dbName");
  if (!tenant) throw new Error(`Tenant "${CHAI_CHUN_TENANT_ID}" not found`);

  const conn = await getTenantDB(tenant);
  const RestaurantStockMovement = conn.model("RestaurantStockMovements");

  const mov = await RestaurantStockMovement.findOne({
    type: "allotment",
    itemName: "jaggery",
    unit: "GM",
    quantity: 580,
    fromLocation: "STORE CC",
    toLocation: "KITCHEN",
  });
  if (!mov) { console.log("No matching jaggery allotment found — nothing to do."); process.exit(0); }
  if (mov.rate !== OLD_RATE) {
    console.log(`rate is already ${mov.rate}, not the old ${OLD_RATE} figure — already fixed, skipping.`);
    process.exit(0);
  }

  console.log("Before:", { rate: mov.rate, quantity: mov.quantity, unit: mov.unit });
  mov.rate = CORRECT_RATE;
  await mov.save();
  console.log("After: ", { rate: mov.rate, quantity: mov.quantity, unit: mov.unit });

  process.exit(0);
}

main().catch((err) => {
  console.error("[FixJaggeryRateChaiChun] FAILED:", err);
  process.exit(1);
});
