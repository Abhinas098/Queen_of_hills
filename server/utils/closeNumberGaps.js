// After Bill Verify deletes a bill, KOT or BOT, the numbers after it move up by one so the series has
// no hole: delete bill 3 of 5 and bills 4 and 5 become 3 and 4, and the next new bill is 5.
//
// Everything here runs inside the delete's transaction (pass the same `session`). Rows are moved lowest
// first, so a number is always free by the time the next row takes it.
const PosTransaction = require("../models/PosTransaction");
const Order = require("../models/Order");
const OrderTicket = require("../models/OrderTicket");
const CustomerAccount = require("../models/CustomerAccount");
const EinvoiceRecord = require("../models/EinvoiceRecord");
const HotelTransaction = require("../models/hotel/HotelTransaction");
const QrReview = require("../models/QrReview");
const RestaurantTable = require("../models/RestaurantTable");
const BillSequence = require("../models/BillSequence");

const BILL_DIGITS = 3; // same padding as drawBillNo
const TICKET_DIGITS = 5; // same padding as ticketDocuments.drawNumber

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "SO/26-27/065" -> { head: "SO/26-27/", seq: 65 }. Anything else is not part of a numbered series.
function parseNumber(text) {
  const match = /^(.+\/)(\d+)$/.exec(String(text || "").trim());
  return match ? { head: match[1], seq: Number(match[2]) } : null;
}

// The counter drawBillNo took this bill's number from.
function billCounterId(tenant, billNo) {
  const parsed = parseNumber(billNo);
  if (!parsed) return null;
  const [prefix, fy] = parsed.head.split("/");
  const config = tenant?.numberingConfig || {};
  const barPrefix = String(config.barBillPrefix || "").trim() || "BAR";
  const restaurantPrefix = String(config.restaurantBillPrefix || "").trim() || "SO";
  const isBar = Boolean(config.separateBarBillSequence) && prefix === barPrefix && prefix !== restaurantPrefix;
  const base = isBar ? "barbill" : "bill";
  // fyFormat "none" numbers ("SO/001") have no year segment — their counter is the timeless base id.
  return fy ? `${base}_${String(fy).slice(0, 2)}` : base;
}

// New position of a number once the numbers in `removedSeqs` are gone.
const movedSeq = (seq, removedSeqs) => seq - removedSeqs.filter((removed) => removed < seq).length;

const format = (head, seq, digits) => `${head}${String(seq).padStart(digits, "0")}`;

// Applies the move to any text that holds a bill number of this series (a table's reserved number...).
function mapNumber(text, head, removedSeqs) {
  const parsed = parseNumber(text);
  if (!parsed || parsed.head !== head || !removedSeqs.some((removed) => removed < parsed.seq)) return text;
  return format(head, movedSeq(parsed.seq, removedSeqs), BILL_DIGITS);
}

// Bills that come after the deleted ones in the same series, oldest number first.
async function laterBills(head, removedSeqs, session) {
  const rows = await PosTransaction.find({ billNo: new RegExp(`^${escapeRegex(head)}\\d+$`) })
    .select("billNo einvoiceStatus postToRoom settledViaHotel")
    .session(session)
    .lean();
  return rows
    .map((row) => ({ ...row, seq: parseNumber(row.billNo).seq }))
    .filter((row) => removedSeqs.some((removed) => removed < row.seq))
    .sort((a, b) => a.seq - b.seq);
}

// Why the later bills of the series cannot be renumbered: their number is already on a legal or
// hotel document. Shown before anything is deleted. The record/reference checks mirror
// accountingBlockers in billVerify.js, for the bills that would move.
async function renumberBlockers(tx, session) {
  const parsed = parseNumber(tx.billNo);
  if (!parsed) return [];
  const later = await laterBills(parsed.head, [parsed.seq], session);
  if (!later.length) return [];
  const blockers = [];
  const ids = later.map((bill) => bill._id);
  const einvoice = later.filter((bill) => bill.einvoiceStatus && bill.einvoiceStatus !== "none");
  if (einvoice.length) {
    blockers.push(`Bill ${einvoice[0].billNo} after it has a government e-invoice, so the numbers cannot move up.`);
  } else if (await EinvoiceRecord.exists({ module: "restaurant", sourceId: { $in: ids }, status: { $in: ["generated", "cancelled"] } }).session(session)) {
    blockers.push("A bill after it has a government e-invoice, so the numbers cannot move up.");
  }
  const onRoom = later.filter((bill) => bill.postToRoom || bill.settledViaHotel);
  if (onRoom.length) {
    blockers.push(`Bill ${onRoom[0].billNo} after it is on a hotel room account, so the numbers cannot move up.`);
  } else if (await HotelTransaction.exists({ $or: [{ restaurantBillIds: { $in: ids } }, { pendingRestaurantBillIds: { $in: ids } }] }).session(session)) {
    blockers.push("A bill after it is on a hotel room account, so the numbers cannot move up.");
  }
  return blockers;
}

// Audit text (editLog summary / remark) can hold a bill number as plain text. When a bill moves,
// the text moves with it, so the audit afterwards reads with the bill's new number.
const mapNumberInText = (value, from, to) =>
  typeof value === "string" && from && value.includes(from) ? value.split(from).join(to) : value;

const mapEditLog = (editLog, from, to) =>
  (editLog || []).map((entry) => ({
    ...entry,
    summary: mapNumberInText(entry.summary, from, to),
    remark: mapNumberInText(entry.remark, from, to),
  }));

async function closeBillGap(tenant, removedBillNos, session) {
  const result = { bills: 0 };
  const byHead = new Map();
  for (const billNo of removedBillNos) {
    const parsed = parseNumber(billNo);
    if (!parsed) continue;
    byHead.set(parsed.head, [...(byHead.get(parsed.head) || []), { seq: parsed.seq, billNo }]);
  }

  for (const [head, removed] of byHead) {
    const removedSeqs = removed.map((entry) => entry.seq).sort((a, b) => a - b);
    const bills = await laterBills(head, removedSeqs, session);

    for (const bill of bills) {
      const next = format(head, movedSeq(bill.seq, removedSeqs), BILL_DIGITS);
      // The bill and its audit text move together: an editLog entry that saved the old number
      // as text reads with the new number afterwards.
      const txRow = await PosTransaction.findById(bill._id).select("editLog").session(session).lean();
      await PosTransaction.updateOne(
        { _id: bill._id },
        { $set: { billNo: next, editLog: mapEditLog(txRow?.editLog, bill.billNo, next) } },
        { session }
      );
      const orders = await Order.find({ billNo: bill.billNo }).select("_id editLog").session(session).lean();
      for (const order of orders) {
        await Order.updateOne(
          { _id: order._id },
          { $set: { billNo: next, editLog: mapEditLog(order.editLog, bill.billNo, next) } },
          { session }
        );
      }
      await CustomerAccount.updateMany(
        { "transactions.billNo": bill.billNo },
        { $set: { "transactions.$[row].billNo": next } },
        { session, arrayFilters: [{ "row.billNo": bill.billNo }] }
      );
      await QrReview.updateMany({ billNo: bill.billNo }, { $set: { billNo: next } }, { session });
      // An e-invoice attempt that never generated (generated/cancelled ones block the delete
      // above) still carries the old number as a copy.
      await EinvoiceRecord.updateMany({ module: "restaurant", billNo: bill.billNo }, { $set: { billNo: next } }, { session });
    }
    result.bills += bills.length;

    // A number already drawn for a bill that is still being made (the table holds it).
    const pattern = new RegExp(`^${escapeRegex(head)}\\d+$`);
    const tables = await RestaurantTable.find({
      $or: [{ reservedBillNo: pattern }, { "billDraft.billNo": pattern }, { "billDraft.parts": { $exists: true, $ne: null } }],
    })
      .select("reservedBillNo billDraft")
      .session(session)
      .lean();
    for (const table of tables) {
      // Only the number fields are written, so nothing else on the table is validated or touched.
      const set = {};
      const remap = (path, value) => {
        if (typeof value !== "string") return;
        const next = mapNumber(value, head, removedSeqs);
        if (next !== value) set[path] = next;
      };
      remap("reservedBillNo", table.reservedBillNo);
      remap("billDraft.billNo", table.billDraft?.billNo);
      for (const [name, part] of Object.entries(table.billDraft?.parts || {})) {
        remap(`billDraft.parts.${name}.billNo`, part?.billNo);
        remap(`billDraft.parts.${name}.reservedNo`, part?.reservedNo);
      }
      if (Object.keys(set).length) await RestaurantTable.updateOne({ _id: table._id }, { $set: set }, { session });
    }

    // The counter gives the removed numbers back, so the next new bill takes the first free one.
    const counterId = billCounterId(tenant, removed[0].billNo);
    if (counterId) {
      await BillSequence.updateOne({ _id: counterId, seq: { $gte: removedSeqs.length } }, { $inc: { seq: -removedSeqs.length } }, { session });
    }
  }
  return result;
}

// tickets: [{ kind, ticketNo }] that were just deleted.
async function closeTicketGap(removedTickets, session) {
  const groups = new Map();
  for (const ticket of removedTickets) {
    const parsed = parseNumber(ticket.ticketNo);
    if (!parsed) continue;
    groups.set(parsed.head, { kind: ticket.kind, head: parsed.head, seqs: [...(groups.get(parsed.head)?.seqs || []), parsed.seq] });
  }

  const result = { kots: 0, bots: 0 };
  for (const { kind, head, seqs } of groups.values()) {
    const removedSeqs = seqs.sort((a, b) => a - b);
    const later = await OrderTicket.find({ kind, ticketNo: new RegExp(`^${escapeRegex(head)}\\d+$`), serial: { $gt: removedSeqs[0] } })
      .select("serial")
      .sort({ serial: 1 })
      .session(session);
    // Two ticket formats exist: the per-table order-style number (KOT-T1/002, pad 3, counter
    // kotdoc_T1) and the older FY series (KOT/26-27/00002, pad 5, counter kotdoc_26-27 / kotdoc_none).
    const perTablePrefix = `${kind}-`;
    const perTable = head.startsWith(perTablePrefix);
    const digits = perTable ? 3 : TICKET_DIGITS;
    for (const ticket of later) {
      if (!removedSeqs.some((removed) => removed < ticket.serial)) continue;
      const serial = movedSeq(ticket.serial, removedSeqs);
      await OrderTicket.updateOne({ _id: ticket._id }, { $set: { serial, ticketNo: format(head, serial, digits) } }, { session });
      result[kind === "KOT" ? "kots" : "bots"] += 1;
    }
    const counterId = perTable
      ? `${kind.toLowerCase()}doc_${head.slice(perTablePrefix.length).replace(/\/$/, "")}`
      : `${kind.toLowerCase()}doc_${head.split("/")[1] || "none"}`;
    await BillSequence.updateOne(
      { _id: counterId, seq: { $gte: removedSeqs.length } },
      { $inc: { seq: -removedSeqs.length } },
      { session }
    );
  }
  return result;
}

// How many later numbers would move up. Reads only; used for the preview before the admin confirms.
async function previewShift(tx, ticketsToDelete, session) {
  const out = { bills: 0, kots: 0, bots: 0 };
  const parsed = parseNumber(tx.billNo);
  if (parsed) out.bills = (await laterBills(parsed.head, [parsed.seq], session)).length;
  const heads = new Map();
  for (const ticket of ticketsToDelete) {
    const number = parseNumber(ticket.ticketNo);
    if (number) heads.set(number.head, { kind: ticket.kind, head: number.head, seqs: [...(heads.get(number.head)?.seqs || []), number.seq] });
  }
  for (const { kind, head, seqs } of heads.values()) {
    const min = Math.min(...seqs);
    const count = await OrderTicket.countDocuments({ kind, ticketNo: new RegExp(`^${escapeRegex(head)}\\d+$`), serial: { $gt: min } }).session(session);
    out[kind === "KOT" ? "kots" : "bots"] += count;
  }
  return out;
}

module.exports = { previewShift, parseNumber, billCounterId, movedSeq, mapNumber, renumberBlockers, closeBillGap, closeTicketGap };
