// Delete Items and Trash in the Import Excel dialog. A delete only switches the item off (old bills
// still need it); for TRASH_DAYS it is listed in Trash and can be restored.
const mongoose = require("mongoose");
const MenuItem = require("../models/MenuItem");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

const TRASH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const FIELDS = "name categoryLabel subCategory price deletedAt isCombo comboItems";

const trashSince = () => new Date(Date.now() - TRASH_DAYS * DAY_MS);
const inTrash = () => ({ isActive: false, deletedAt: { $gte: trashSince() } });
const nameKey = (value) => String(value || "").trim().toLowerCase();

const row = (item) => ({
  id: String(item._id),
  name: item.name,
  category: item.categoryLabel || "",
  subCategory: item.subCategory || "",
  price: item.price,
  ...(item.deletedAt ? { daysLeft: Math.max(1, Math.ceil((item.deletedAt.getTime() - trashSince().getTime()) / DAY_MS)) } : {}),
});

const ok = (res, data) => res.status(200).json({ success: true, status: 200, data });

function readIds(body) {
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String))] : [];
  return ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
}

const listItems = catchAsync(async (req, res) => {
  const items = await MenuItem.find({ isActive: true }).select(FIELDS).sort({ name: 1 }).lean();
  ok(res, items.map(row));
});

const listTrash = catchAsync(async (req, res) => {
  const items = await MenuItem.find(inTrash()).select(FIELDS).sort({ deletedAt: -1 }).lean();
  ok(res, items.map(row));
});

const deleteItems = catchAsync(async (req, res, next) => {
  const ids = readIds(req.body);
  if (!ids.length) return next(new ErrorHandler("Select at least one item", 400));

  const chosen = new Set(ids);
  const [items, combos] = await Promise.all([
    MenuItem.find({ _id: { $in: ids }, isActive: true }).select(FIELDS).lean(),
    MenuItem.find({ isActive: true, "comboItems.menuItem": { $in: ids } }).select("name comboItems").lean(),
  ]);

  // A part stays while a combo that is not being deleted still sells it.
  const blocked = new Map();
  for (const combo of combos) {
    if (chosen.has(String(combo._id))) continue;
    for (const part of combo.comboItems || []) {
      const id = String(part.menuItem);
      if (chosen.has(id)) blocked.set(id, combo.name);
    }
  }

  const allowed = items.filter((item) => !blocked.has(String(item._id)));
  if (allowed.length) {
    await MenuItem.updateMany(
      { _id: { $in: allowed.map((item) => item._id) } },
      { $set: { isActive: false, deletedAt: new Date(), updatedBy: req.user?._id } }
    );
  }
  ok(res, {
    count: allowed.length,
    failed: items
      .filter((item) => blocked.has(String(item._id)))
      .map((item) => ({ name: item.name, reason: `It is part of the combo "${blocked.get(String(item._id))}"` })),
  });
});

const restoreItems = catchAsync(async (req, res, next) => {
  const ids = readIds(req.body);
  if (!ids.length) return next(new ErrorHandler("Select at least one item", 400));

  const [items, live] = await Promise.all([
    MenuItem.find({ _id: { $in: ids }, ...inTrash() }).select(FIELDS).lean(),
    MenuItem.find({ isActive: true }).select("name").lean(),
  ]);
  const liveNames = new Set(live.map((item) => nameKey(item.name)));
  const liveIds = new Set(live.map((item) => String(item._id)));

  // Parts first, so a combo restored together with its parts passes.
  const ordered = [...items].sort((a, b) => Number(Boolean(a.isCombo)) - Number(Boolean(b.isCombo)));
  const restore = [];
  const failed = [];
  for (const item of ordered) {
    if (liveNames.has(nameKey(item.name))) {
      failed.push({ name: item.name, reason: "An item with this name is on the menu now" });
    } else if (item.isCombo && (item.comboItems || []).some((part) => !liveIds.has(String(part.menuItem)))) {
      failed.push({ name: item.name, reason: "Restore the items inside this combo first" });
    } else {
      restore.push(item._id);
      liveNames.add(nameKey(item.name));
      liveIds.add(String(item._id));
    }
  }
  if (restore.length) {
    await MenuItem.updateMany({ _id: { $in: restore } }, { $set: { isActive: true, deletedAt: null, updatedBy: req.user?._id } });
  }
  ok(res, { count: restore.length, failed });
});

module.exports = { listItems, listTrash, deleteItems, restoreItems };
