// Audit (editLog) text must never carry an order number (2026-12-08, client requirement):
// documents are identified by their bill / KOT / BOT numbers only. The separate-bar-bill
// entries written before this rule named the source and -BAR orders inline
// ("Drinks moved to ORD-TA1/015-BAR for a separate bar bill",
// "Drinks of ORD-TA1/015, billed separately") — those sentences are rewritten wherever
// audit history is served, so already-saved records display clean without a data migration.
// New entries are written without order numbers in the first place (utils/barBill.js).

const stripOrderNoFromAudit = (summary) =>
  typeof summary !== "string"
    ? summary
    : summary
        .replace(/Drinks moved to \S+ for a separate bar bill/g, "Drinks moved to a separate bar bill")
        .replace(/Drinks of \S+, billed separately/g, "Drinks billed separately");

const sanitizeEditLog = (entries) =>
  (entries || []).map((entry) => ({
    ...entry,
    summary: stripOrderNoFromAudit(entry.summary),
    remark: stripOrderNoFromAudit(entry.remark),
  }));

module.exports = { stripOrderNoFromAudit, sanitizeEditLog };
