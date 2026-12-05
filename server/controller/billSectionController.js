// Bill Sections (Tenant.sectionBillEnabled, checked at the mount point in app.js) — the setup list
// behind the Section-wise Bill print, and the read-only calculation the print asks for.
const BillSection = require("../models/BillSection");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getCurrentBusinessDate } = require("../utils/businessDate");
const { buildSectionBill, normalizeCategory, OTHERS } = require("../utils/sectionBill");

const MAX_ITEMS = 500;

const listSorted = () => BillSection.find().sort({ sortOrder: 1, name: 1 }).lean();

// { name, sortOrder, categories } from a request, or { error }.
function readSection(body = {}) {
  const name = String(body.name || "").trim();
  if (!name) return { error: "Section name is required" };
  if (name.length > 60) return { error: "Section name can be at most 60 characters" };
  if (name.toLowerCase() === OTHERS.toLowerCase()) return { error: `"${OTHERS}" is used for categories that are in no section. Pick another name.` };
  const sortOrder = Number(body.sortOrder);
  const categories = [...new Set((Array.isArray(body.categories) ? body.categories : []).map(normalizeCategory).filter(Boolean))];
  if (!categories.length) return { error: "Pick at least one category" };
  return { value: { name, sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0, categories } };
}

// A category may be in only one section, and two sections may not share a name.
async function conflictWith(value, excludeId) {
  const others = (await listSorted()).filter((s) => String(s._id) !== String(excludeId || ""));
  if (others.some((s) => s.name.toLowerCase() === value.name.toLowerCase())) {
    return `A section named "${value.name}" already exists`;
  }
  for (const other of others) {
    const shared = value.categories.find((c) => (other.categories || []).includes(c));
    if (shared) return `Category "${shared}" is already in the "${other.name}" section`;
  }
  return null;
}

const getBillSections = catchAsync(async (req, res) => {
  res.status(200).json({ success: true, data: await listSorted() });
});

const createBillSection = catchAsync(async (req, res, next) => {
  const { value, error } = readSection(req.body);
  if (error) return next(new ErrorHandler(error, 400));
  const conflict = await conflictWith(value);
  if (conflict) return next(new ErrorHandler(conflict, 409));
  const section = await BillSection.create(value);
  res.status(201).json({ success: true, data: section });
});

const updateBillSection = catchAsync(async (req, res, next) => {
  const { value, error } = readSection(req.body);
  if (error) return next(new ErrorHandler(error, 400));
  const conflict = await conflictWith(value, req.params.id);
  if (conflict) return next(new ErrorHandler(conflict, 409));
  const section = await BillSection.findByIdAndUpdate(req.params.id, value, { new: true, runValidators: true });
  if (!section) return next(new ErrorHandler("Bill section not found", 404));
  res.status(200).json({ success: true, data: section });
});

const deleteBillSection = catchAsync(async (req, res, next) => {
  const section = await BillSection.findByIdAndDelete(req.params.id);
  if (!section) return next(new ErrorHandler("Bill section not found", 404));
  res.status(200).json({ success: true });
});

// POST /bill-sections/compute — { items, discountAmount, businessDate? } → the bill split into
// sections with each section's gross, discount and tax. Reads only; saves nothing.
const computeSectionBill = catchAsync(async (req, res, next) => {
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!rawItems.length) return next(new ErrorHandler("No items to print", 400));
  if (rawItems.length > MAX_ITEMS) return next(new ErrorHandler(`At most ${MAX_ITEMS} items`, 400));

  const items = rawItems.map((i) => ({
    itemId: String(i?.itemId || ""),
    isOpenItem: i?.isOpenItem === true,
    category: String(i?.category || ""),
    quantity: Number(i?.quantity) || 0,
    unitPrice: Number(i?.unitPrice) || 0,
  }));

  const requestedDate = req.body?.businessDate ? new Date(req.body.businessDate) : null;
  const businessDate = requestedDate && !Number.isNaN(requestedDate.getTime())
    ? requestedDate
    : await getCurrentBusinessDate(req.tenant.tenantId);

  const data = await buildSectionBill({
    items,
    discount: req.body?.discountAmount,
    sections: await listSorted(),
    tenantFlags: { gstRegistered: Boolean(req.tenant?.gstRegistered), vatRegistered: Boolean(req.tenant?.vatRegistered) },
    businessDate,
  });
  res.status(200).json({ success: true, data });
});

module.exports = { getBillSections, createBillSection, updateBillSection, deleteBillSection, computeSectionBill };
