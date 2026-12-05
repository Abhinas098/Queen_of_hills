const ErrorHandler = require("../middlewares/errorHandler");
const { ROLES, normalizeRole } = require("./roles");

// Post-Print Bill Lockdown (2026-09-11, agent.md) — once a settled bill's Final Bill has actually
// been printed (tx.finalBillPrinted), editing its CONTENT (guest/company identity, rates, line
// items, dates, etc.) is restricted to the tenant's own Super Admin ("Company Admin") — Manager and
// below may still correct HOW it was paid (payment method + its per-method reference fields), since
// that's routine daily operational work, not a change to what the guest was billed. Centralized here
// (like editSummary.js) since Hotel/Restaurant/Banquet's edit endpoints all need the identical
// check; the `finalBillPrinted` field itself still lives per-model, no shared schema.
//
// resettleOnlyFields: a Set of req.body keys that remain editable by any role even once printed
// (paymentMethod + its per-method detail objects + businessDate/businessDateChangeReason). Any
// OTHER key present in the request body is checked by VALUE, not mere presence (2026-09-21,
// agent.md — real bug, softynex demo SLGFOM/26/062: Manager doing a Payment-Method-only
// correction got blocked with this exact 403, because the edit dialog's payload always included
// guestName/companyName/gstin/etc. carried over unchanged from its own prefill — the client never
// intended to edit them, but their KEYS were present, which used to be enough to trip this).
// Mirrors banquetController.js's own banquetContentFieldChanged, which already learned this
// lesson with its own bespoke per-field value comparison — this is the generic version for a flat
// resettle-only-fields shape (Hotel/Restaurant's content fields are all plain scalars: guestName,
// phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode).
function assertContentEditAllowed(tx, req, body, resettleOnlyFields) {
  if (!tx?.finalBillPrinted) return;
  const role = normalizeRole(req.user?.role);
  if (role === ROLES.SUPER_ADMIN) return;

  const hasContentField = Object.keys(body || {}).some((key) => {
    if (resettleOnlyFields.has(key)) return false;
    const current = tx[key];
    const incoming = body[key];
    if (typeof current === "number" || typeof incoming === "number") {
      return Math.abs((Number(current) || 0) - (Number(incoming) || 0)) > 0.5;
    }
    return String(current ?? "").trim() !== String(incoming ?? "").trim();
  });
  if (hasContentField) {
    throw new ErrorHandler(
      "This bill's Final Bill has already been printed — only a Company Admin can edit its details now. Payment method corrections are still allowed.",
      403
    );
  }
}

// For all-or-nothing actions (Cancel/Void Bill, Generate E-Invoice) that have no partial/"resettle"
// mode — once printed, these become Company-Admin-only outright, regardless of whatever a tenant's
// Access Control catalog grants another role (bill-cancel-access, etc.).
function assertActionAllowed(tx, req, actionLabel) {
  if (!tx?.finalBillPrinted) return;
  const role = normalizeRole(req.user?.role);
  if (role === ROLES.SUPER_ADMIN) return;
  throw new ErrorHandler(
    `This bill's Final Bill has already been printed — only a Company Admin can ${actionLabel} now.`,
    403
  );
}

// Table Operations Lockdown (2026-09-13, agent.md) — a distinct, earlier lock than the two above:
// once a dine-in table's Final Bill has been PRINTED (RestaurantTable.billPrinted), every other
// table operation (Edit/Add/Transfer/Cancel KOT, Transfer Table, Merge Bill, Split Bill) becomes
// Super-Admin-only, even before the bill is actually settled. Deliberately the opposite of
// assertContentEditAllowed/assertActionAllowed above, which intentionally do NOT key off the
// pre-payment print click (that was tried and reverted 2026-09-11 for locking down too broadly) —
// this is a separate, explicit product decision for the live table's own operations menu, not a
// correction to that earlier fix. table is a RestaurantTable document (or null/undefined, in which
// case this is a no-op — no table to lock).
function assertTableNotBillLocked(table, req, actionLabel) {
  if (!table?.billPrinted) return;
  const role = normalizeRole(req.user?.role);
  if (role === ROLES.SUPER_ADMIN) return;
  throw new ErrorHandler(
    `This table's Final Bill has already been printed — only a Company Admin can ${actionLabel} now.`,
    403
  );
}

module.exports = { assertContentEditAllowed, assertActionAllowed, assertTableNotBillLocked };
