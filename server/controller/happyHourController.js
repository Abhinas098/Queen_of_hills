const HappyHourOffer = require("../models/HappyHourOffer");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { istTodayDate, istNowTime, offerStatus } = require("../utils/happyHourStatus");
const { slotsOf, findSlotProblem } = require("../utils/happyHourSlots");
const { rulesOf } = require("../utils/happyHourRules");
const { allowedTimingModes } = require("../utils/happyHourTimeRules");
const { normalizeRole, ROLES } = require("../utils/roles");

const EDITABLE_FIELDS = [
  "name", "startDate", "endDate", "days", "timeSlots", "timingMode", "billTimeAt", "channels", "rules",
];

// Only the fields the caller sent, so a partial update leaves the rest untouched.
function pickFields(body = {}) {
  return Object.fromEntries(EDITABLE_FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));
}

// An offer may be saved without a type (it is never applied). Each type it has must be complete.
function findRulesProblem(offer) {
  if (!offer.rules.length) return "";
  if (!offer.channels.length) return "Select where the offer applies";
  // Buy X Get Y can have several groups, each with its own quantities and items.
  const single = offer.rules.filter((rule) => rule.offerType !== "buy-get").map((rule) => rule.offerType);
  if (new Set(single).size !== single.length) return "Each offer type can be used once";
  // The screen also keeps an item out of two groups through its category.
  // Different sizes of one item may be in different groups; a whole item takes all its sizes.
  const groups = offer.rules.filter((rule) => rule.offerType === "buy-get");
  const categories = groups.flatMap((rule) => [...new Set(rule.categories.map(String))]);
  const entries = groups.flatMap((rule, group) => rule.items.map((item) => ({ group, item })));
  const clashes = entries.some((a) =>
    entries.some(
      (b) =>
        a.group !== b.group &&
        String(a.item.menuItem) === String(b.item.menuItem) &&
        (!a.item.sizeOnly || !b.item.sizeOnly || (a.item.rateLabel || "") === (b.item.rateLabel || ""))
    )
  );
  if (clashes || new Set(categories).size !== categories.length) {
    return "An item size or category can be in only one Buy X Get Y group";
  }

  for (const rule of offer.rules) {
    if (!rule.categories.length && !rule.items.length) return "Select a category or an item for every offer type";
    if (rule.offerType === "percent" && !(rule.percent > 0)) return "Discount % must be more than 0";
    if (rule.offerType === "buy-get" && !(Number.isInteger(rule.buyQty) && Number.isInteger(rule.getQty))) {
      return "Buy and free quantity must be whole numbers";
    }
    if (rule.offerType === "special-price" && !rule.items.every((item) => item.specialPrice > 0)) {
      return "Every item needs a special price";
    }
  }
  return "";
}

// A value that belongs to another offer type is removed, not kept or zeroed (agent.md §8).
function cleanRule(rule) {
  if (rule.offerType !== "percent") rule.percent = undefined;
  if (rule.offerType !== "buy-get") {
    rule.buyQty = undefined;
    rule.getQty = undefined;
    rule.buyGetScope = undefined;
  } else {
    // Buy X Get Y always counts all KOTs of the table.
    rule.buyGetScope = "table";
  }

  if (rule.offerType !== "special-price") {
    rule.items.forEach((item) => {
      item.specialPrice = undefined;
      if (!item.sizeOnly) {
        item.sizeOnly = undefined;
        item.rateLabel = undefined;
      }
    });
    // An entry without sizeOnly covers every size, so it replaces that item's single sizes.
    const whole = new Set(rule.items.filter((item) => !item.sizeOnly).map((item) => String(item.menuItem)));
    const seen = new Set();
    rule.items = rule.items.filter((item) => {
      if (item.sizeOnly && whole.has(String(item.menuItem))) return false;
      const key = item.sizeOnly ? `${item.menuItem}|${item.rateLabel || ""}` : String(item.menuItem);
      return !seen.has(key) && Boolean(seen.add(key));
    });
  } else {
    rule.items.forEach((item) => {
      item.sizeOnly = undefined;
    });
    rule.categories = [];
  }
}

function normalizeOffer(offer) {
  // An offer saved with a single type keeps it as its first rule.
  offer.rules = rulesOf(offer);
  offer.offerType = "";
  offer.categories = [];
  offer.items = [];
  offer.percent = undefined;
  offer.buyQty = undefined;
  offer.getQty = undefined;
  offer.buyGetScope = undefined;
  offer.rules.forEach(cleanRule);

  // The bill moment exists only with the bill-time rule.
  if (offer.timingMode !== "bill-time") offer.billTimeAt = undefined;
  else if (!offer.billTimeAt) offer.billTimeAt = "print";
  if (Array.isArray(offer.days)) offer.days = [...new Set(offer.days)].sort((a, b) => a - b);
}

// A running offer is changing bills right now, so only the Super Admin may change or remove it.
function isLockedFor(req, offer) {
  if (normalizeRole(req.user?.role) === ROLES.SUPER_ADMIN) return false;
  return offerStatus(offer, istTodayDate(), istNowTime()) === "running";
}
const lockedError = () => new ErrorHandler("This offer is live now. Only the Super Admin can change or delete it.", 403);

function toResponse(offer, today, time) {
  const data = offer.toObject();
  data.status = offerStatus(data, today, time);
  return data;
}

async function saveOffer(offer, res, statusCode, message, next) {
  normalizeOffer(offer);

  // An offer saved before multiple slots keeps its single time as its first slot.
  offer.timeSlots = slotsOf(offer);
  offer.startTime = undefined;
  offer.endTime = undefined;

  try {
    await offer.validate();
  } catch (err) {
    if (err.name !== "ValidationError") throw err;
    return next(new ErrorHandler(Object.values(err.errors).map((e) => e.message).join(", "), 400));
  }

  if (offer.endDate < offer.startDate) return next(new ErrorHandler("End date cannot be before start date", 400));
  const slotProblem = findSlotProblem(offer.timeSlots);
  if (slotProblem) return next(new ErrorHandler(slotProblem, 400));

  const rulesProblem = findRulesProblem(offer);
  if (rulesProblem) return next(new ErrorHandler(rulesProblem, 400));

  await offer.save();
  res.status(statusCode).json({
    success: true,
    status: statusCode,
    message,
    data: toResponse(offer, istTodayDate(), istNowTime()),
  });
}

const getOffers = catchAsync(async (req, res) => {
  const offers = await HappyHourOffer.find({}).sort({ createdAt: -1 });
  const today = istTodayDate();
  const time = istNowTime();
  res.status(200).json({
    success: true,
    status: 200,
    message: "Happy Hour offers fetched successfully",
    data: offers.map((offer) => toResponse(offer, today, time)),
  });
});

const RULE_OFF = "This Time Rule is turned off for this property. Choose another one.";

const createOffer = catchAsync(async (req, res, next) => {
  const fields = pickFields(req.body);
  const allowed = allowedTimingModes(req.tenant);
  if (fields.timingMode && !allowed.includes(fields.timingMode)) return next(new ErrorHandler(RULE_OFF, 400));
  const offer = new HappyHourOffer({ ...fields, timingMode: fields.timingMode || allowed[0] });
  await saveOffer(offer, res, 201, "Offer added successfully", next);
});

const updateOffer = catchAsync(async (req, res, next) => {
  const offer = await HappyHourOffer.findById(req.params.id);
  if (!offer) return next(new ErrorHandler("Offer not found", 404));
  if (isLockedFor(req, offer)) return next(lockedError());

  // An offer keeps a rule that was switched off after it was saved, until another one is chosen.
  const mode = req.body?.timingMode;
  if (mode && mode !== offer.timingMode && !allowedTimingModes(req.tenant).includes(mode)) {
    return next(new ErrorHandler(RULE_OFF, 400));
  }
  offer.set(pickFields(req.body));
  await saveOffer(offer, res, 200, "Offer updated successfully", next);
});

const toggleOffer = catchAsync(async (req, res, next) => {
  if (typeof req.body.active !== "boolean") return next(new ErrorHandler("active must be true or false", 400));

  const current = await HappyHourOffer.findById(req.params.id);
  if (!current) return next(new ErrorHandler("Offer not found", 404));
  if (isLockedFor(req, current)) return next(lockedError());

  const offer = await HappyHourOffer.findByIdAndUpdate(req.params.id, { active: req.body.active }, { new: true });
  if (!offer) return next(new ErrorHandler("Offer not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: offer.active ? "Offer turned on" : "Offer turned off",
    data: toResponse(offer, istTodayDate(), istNowTime()),
  });
});

const deleteOffer = catchAsync(async (req, res, next) => {
  const current = await HappyHourOffer.findById(req.params.id);
  if (!current) return next(new ErrorHandler("Offer not found", 404));
  if (isLockedFor(req, current)) return next(lockedError());

  const offer = await HappyHourOffer.findByIdAndDelete(req.params.id);
  if (!offer) return next(new ErrorHandler("Offer not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Offer deleted successfully" });
});

module.exports = { getOffers, createOffer, updateOffer, toggleOffer, deleteOffer };
