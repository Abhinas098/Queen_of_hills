// Delete Items and Trash for the masters that have an Excel import. A delete switches the record off;
// for TRASH_DAYS it is listed in Trash and can be restored.
const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const trashSince = () => new Date(Date.now() - TRASH_DAYS * DAY_MS);
const inTrash = () => ({ active: false, deletedAt: { $gte: trashSince() } });
const key = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
// Two records clash on GST number, or on name when there is none.
const identity = (record) => key(record.gstin) || `name:${key(record.name)}`;

const row = (record) => ({
  id: String(record._id),
  name: record.name,
  category: record.category || "",
  subCategory: record.gstin || record.unit || "",
  ...(record.deletedAt ? { daysLeft: Math.max(1, Math.ceil((record.deletedAt.getTime() - trashSince().getTime()) / DAY_MS)) } : {}),
});

const ok = (res, data) => res.status(200).json({ success: true, status: 200, data });

function readIds(body) {
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))] : [];
  return ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
}

function masterTrash(Model) {
  const list = (filter, sort) =>
    catchAsync(async (req, res) => ok(res, (await Model.find(filter()).sort(sort).lean()).map(row)));

  const remove = catchAsync(async (req, res, next) => {
    const ids = readIds(req.body);
    if (!ids.length) return next(new ErrorHandler("Select at least one", 400));
    const result = await Model.updateMany({ _id: { $in: ids }, active: true }, { $set: { active: false, deletedAt: new Date() } });
    ok(res, { count: result.modifiedCount, failed: [] });
  });

  const restore = catchAsync(async (req, res, next) => {
    const ids = readIds(req.body);
    if (!ids.length) return next(new ErrorHandler("Select at least one", 400));
    const [records, live] = await Promise.all([
      Model.find({ _id: { $in: ids }, ...inTrash() }).lean(),
      Model.find({ active: true }).lean(),
    ]);
    const taken = new Set(live.map(identity));
    const allowed = [];
    const failed = [];
    for (const record of records) {
      if (taken.has(identity(record))) failed.push({ name: record.name, reason: "It is in the master again now" });
      else {
        taken.add(identity(record));
        allowed.push(record._id);
      }
    }
    if (allowed.length) await Model.updateMany({ _id: { $in: allowed } }, { $set: { active: true, deletedAt: null } });
    ok(res, { count: allowed.length, failed });
  });

  return { items: list(() => ({ active: true }), { name: 1 }), trash: list(inTrash, { deletedAt: -1 }), remove, restore };
}

// Adds the four routes under <path>/manage, behind the given middlewares.
function addTrashRoutes(router, path, Model, middlewares) {
  const handlers = masterTrash(Model);
  router.get(`${path}/manage/items`, ...middlewares, handlers.items);
  router.get(`${path}/manage/trash`, ...middlewares, handlers.trash);
  router.post(`${path}/manage/delete`, ...middlewares, handlers.remove);
  router.post(`${path}/manage/restore`, ...middlewares, handlers.restore);
}

module.exports = { addTrashRoutes };
