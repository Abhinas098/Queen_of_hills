const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");

// Day-wise KOT number for the compact KOT (Tenant.compactKotDaySerialEnabled): 1, 2, 3 … across all
// tables, starting at 1 again each IST day. The number given to an order's KOT is remembered against
// its order number, so a reprint shows the same one.
// BillSequence ids: "kotday_YYYYMMDD" is the day's counter, "kotref_<orderNo>" the number last given.

const istDayKey = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
const refId = (key) => `kotref_${key}`;

// Body: { keys: [orderNo], fresh, peek }. `fresh` = new items are going to the kitchen: draw a new
// number. Otherwise (reprint) return the number already given, or draw one if there is none.
// `peek` (the preview) draws nothing: it returns the reprint's number, or else the number the next
// draw would give.
const getKotNumber = catchAsync(async (req, res) => {
  const keys = (Array.isArray(req.body.keys) ? req.body.keys : [])
    .filter((key) => typeof key === "string" && key.trim())
    .map((key) => key.trim().slice(0, 60))
    .slice(0, 20);
  const send = (no) => res.status(200).json({ success: true, status: 200, message: "KOT number", data: { no } });

  if (!req.body.fresh && keys.length) {
    const refs = await BillSequence.find({ _id: { $in: keys.map(refId) } }).lean();
    const byId = new Map(refs.map((ref) => [ref._id, ref.seq]));
    if (keys.every((key) => byId.has(refId(key)))) return send([...new Set(keys.map((key) => byId.get(refId(key))))].join(", "));
  }
  if (req.body.peek) {
    const current = await BillSequence.findById(`kotday_${istDayKey()}`).lean();
    return send(String((current?.seq || 0) + 1));
  }

  const counter = await BillSequence.findOneAndUpdate({ _id: `kotday_${istDayKey()}` }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  for (const key of keys) await BillSequence.updateOne({ _id: refId(key) }, { $set: { seq: counter.seq } }, { upsert: true });
  return send(String(counter.seq));
});

module.exports = { getKotNumber };
