// Backfill script (2026-11-21) — permanent per agent.md §13.
//
// Fixes PosTransaction.totalPaid for bills checked out BEFORE the 2026-10-31 round-off fix
// (posController.js checkoutOrder) started persisting the rounded total + roundOff on the
// transaction itself. Before that date, totalPaid was stored as the raw, un-rounded sum
// (subtotal + taxAmount + serviceCharge - discountAmount) with roundOff left at 0, even though
// the printed bill always showed a rounded "Net Payable" to the guest (BillReceiptDialog.jsx's
// own Math.round(grandTotal), computed only at print time, never written back to the DB).
// Confirmed live on chai-chun, SO/26-27/005 (2026-08-20): DB had totalPaid:1459.5, roundOff:0,
// while the print preview showed Round Off +0.50 / Net Payable Rs.1460 — the amount actually
// collected from the guest.
//
// This script recomputes totalPaid/roundOff using the EXACT same formula checkoutOrder uses
// today (posController.js:318-327), for room-deferred bills left untouched (that convention is
// unchanged — see posController.js's own isRoomDeferred comment). It does NOT touch businessDate,
// paidAt, or any other date field — only totalPaid and roundOff (memory: backfills never change
// dates). Safe to re-run: skips any bill where the recomputed totalPaid already matches.
//
// Usage:
//   node server/scripts/backfillPreRoundOffTotalPaid.js --tenant=<tenantId>              (dry run — reports only)
//   node server/scripts/backfillPreRoundOffTotalPaid.js --tenant=<tenantId> --apply       (writes changes)
require("dotenv").config();

const CUTOFF_BUSINESS_DATE = "2026-10-31";

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

async function run() {
  const tenantArg = process.argv.find((a) => a.startsWith("--tenant="));
  const apply = process.argv.includes("--apply");
  if (!tenantArg) {
    console.error("Usage: node server/scripts/backfillPreRoundOffTotalPaid.js --tenant=<tenantId> [--apply]");
    process.exit(1);
  }
  const tenantId = tenantArg.split("=")[1].toLowerCase().trim();

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId }).lean();
  if (!tenant) { console.error(`Tenant "${tenantId}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");

  const bills = await PosTransaction.find({
    businessDate: { $lt: CUTOFF_BUSINESS_DATE },
    status: { $ne: "void" },
    paymentMethod: { $ne: "room" },
  });

  console.log(`[${apply ? "APPLY" : "DRY RUN"}] Found ${bills.length} candidate bill(s) for tenant "${tenantId}" (businessDate < ${CUTOFF_BUSINESS_DATE})\n`);

  // A genuine round-off can never exceed ~₹1 (it only corrects paise, never rupees). A bigger gap
  // between stored totalPaid and (subtotal+tax+serviceCharge-discount) means something else changed
  // totalPaid after the fact (a post-checkout edit/discount, split/merge, etc.) — NOT a round-off
  // case. Those must not be auto-"fixed" here; they're listed separately for manual review instead.
  const MAX_GENUINE_ROUNDOFF = 1;

  let changed = 0, unchanged = 0, flagged = 0;
  const flaggedBills = [];

  for (const tx of bills) {
    const subtotal       = Number(tx.subtotal) || 0;
    const taxAmount      = Number(tx.taxAmount) || 0;
    const serviceCharge  = Number(tx.serviceCharge) || 0;
    const discountAmount = Number(tx.discountAmount) || 0;

    const rawTotalPaid = Math.max(0, round2(subtotal + taxAmount + serviceCharge - discountAmount));
    const newTotalPaid = Math.round(rawTotalPaid);
    const newRoundOff  = round2(newTotalPaid - rawTotalPaid);

    const oldTotalPaid = Number(tx.totalPaid) || 0;
    const oldRoundOff  = Number(tx.roundOff) || 0;

    if (oldTotalPaid === newTotalPaid && oldRoundOff === newRoundOff) {
      unchanged++;
      continue;
    }

    if (Math.abs(oldTotalPaid - newTotalPaid) > MAX_GENUINE_ROUNDOFF) {
      flagged++;
      flaggedBills.push({ billNo: tx.billNo, oldTotalPaid, newTotalPaid, diff: round2(oldTotalPaid - newTotalPaid) });
      continue;
    }

    console.log(`  ${apply ? "FIXED" : "WOULD FIX"} ${tx.billNo} — totalPaid ${oldTotalPaid} -> ${newTotalPaid}, roundOff ${oldRoundOff} -> ${newRoundOff}`);
    changed++;

    if (apply) {
      tx.totalPaid = newTotalPaid;
      tx.roundOff = newRoundOff;
      await tx.save();
    }
  }

  if (flaggedBills.length) {
    console.log(`\n[SKIPPED — diff > ₹${MAX_GENUINE_ROUNDOFF}, needs manual review, NOT touched]`);
    for (const b of flaggedBills) console.log(`  ${b.billNo} — stored totalPaid ${b.oldTotalPaid}, formula gives ${b.newTotalPaid} (diff ${b.diff})`);
  }

  console.log(`\n[${apply ? "APPLY" : "DRY RUN"}] Done. ${changed} bill(s) ${apply ? "fixed" : "would be fixed"}, ${unchanged} already correct, ${flagged} flagged for manual review.`);
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
