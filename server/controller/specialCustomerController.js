const SpecialCustomer = require("../models/SpecialCustomer");
const SpecialOfferSetting = require("../models/SpecialOfferSetting");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getCurrentBusinessDate } = require("../utils/businessDate");
const { openOffers, statusesFor } = require("../utils/specialOfferUse");
const PosTransaction = require("../models/PosTransaction");
const { filterCustomers, summaryOf, comingUp, pageOf } = require("../utils/specialCustomerList");
const { MAX_MESSAGE, DEFAULT_MESSAGES, isTime, offerOf, messageValues, fillMessage } = require("../utils/greetingRules");
const { sendGreeting } = require("../utils/greetingSend");
const { getTenantWhatsappApiKey } = require("../utils/whatsappService");
const { OCCASIONS, MAX_WINDOW_DAYS, normalizePhone, isDayMonth, daysUntil, validOffer } = require("../utils/specialOffer");

const send = (res, data, extra = {}, status = 200) => res.status(status).json({ success: true, status, data, ...extra });

// The fields of a customer from a request: { set, unset } or { error }. An empty date or offer is
// removed from the record, not saved as zero.
function readCustomer(body = {}) {
  const name = String(body.name || "").trim();
  if (!name) return { error: "Customer name is required" };
  const phone = normalizePhone(body.phone);
  if (phone.length !== 10) return { error: "Enter a 10 digit phone number" };

  const set = { name, phone, whatsappOptIn: body.whatsappOptIn === true };
  const unset = {};
  for (const [occasion, title] of Object.entries(OCCASIONS)) {
    const value = body[occasion];
    if (!value || (!value.day && !value.month)) unset[occasion] = 1;
    else if (!isDayMonth(value)) return { error: `The ${title.toLowerCase()} date is not a real date` };
    else set[occasion] = { day: Number(value.day), month: Number(value.month) };
  }
  if (!set.birthday && !set.anniversary) return { error: "Enter a birthday or an anniversary" };

  if (!body.offer) unset.offer = 1;
  else if (!validOffer(body.offer)) return { error: "The customer's own offer needs a value above 0 (at most 100 for a percentage)" };
  else set.offer = { type: body.offer.type, value: Number(body.offer.value) };

  return { set, unset };
}

const duplicatePhone = (error) => error?.code === 11000;
const PHONE_TAKEN = "A customer with this phone number is already added";

// One page of the customers that match the filters, with the summary and the coming days worked out
// over all of them. all=true (for the Excel export) gives every match.
const listCustomers = catchAsync(async (req, res) => {
  const today = await getCurrentBusinessDate(req.tenant.tenantId);
  const saved = await SpecialCustomer.find().sort({ name: 1 }).lean();
  const statuses = await statusesFor(saved, today);
  const customers = saved.map((c, index) => ({
    ...c,
    occasions: statuses[index],
    birthdayIn: daysUntil(c.birthday, today),
    anniversaryIn: daysUntil(c.anniversary, today),
  }));

  const matches = filterCustomers(customers, req.query);
  const { items, ...paging } = req.query.all === "true" ? { items: matches, page: 1, pages: 1, total: matches.length } : pageOf(matches, req.query.page);
  send(res, items, { today, ...paging, summary: summaryOf(customers), soon: comingUp(customers) });
});

const createCustomer = catchAsync(async (req, res, next) => {
  const input = readCustomer(req.body);
  if (input.error) return next(new ErrorHandler(input.error, 400));
  if (await SpecialCustomer.findOne({ phone: input.set.phone })) return next(new ErrorHandler(PHONE_TAKEN, 400));
  try {
    send(res, await SpecialCustomer.create(input.set), {}, 201);
  } catch (error) {
    if (duplicatePhone(error)) return next(new ErrorHandler(PHONE_TAKEN, 400));
    throw error;
  }
});

const updateCustomer = catchAsync(async (req, res, next) => {
  const input = readCustomer(req.body);
  if (input.error) return next(new ErrorHandler(input.error, 400));
  if (await SpecialCustomer.findOne({ phone: input.set.phone, _id: { $ne: req.params.id } })) {
    return next(new ErrorHandler(PHONE_TAKEN, 400));
  }
  const customer = await SpecialCustomer.findByIdAndUpdate(
    req.params.id,
    { $set: input.set, ...(Object.keys(input.unset).length && { $unset: input.unset }) },
    { new: true, runValidators: true }
  );
  if (!customer) return next(new ErrorHandler("Customer not found", 404));
  send(res, customer);
});

const deleteCustomer = catchAsync(async (req, res, next) => {
  if (!(await SpecialCustomer.findByIdAndDelete(req.params.id))) return next(new ErrorHandler("Customer not found", 404));
  send(res, null);
});

const getSettings = catchAsync(async (req, res) => {
  const saved = await SpecialOfferSetting.findOne().lean();
  const settings = saved || new SpecialOfferSetting().toObject();
  // Settings saved before WhatsApp greetings have no such part yet.
  send(res, { ...settings, whatsapp: settings.whatsapp || new SpecialOfferSetting().toObject().whatsapp }, {
    hasWhatsappKey: Boolean(await getTenantWhatsappApiKey(req.tenantDB)),
  });
});

// The WhatsApp part of the settings: { value } or { error }.
function readWhatsapp(body = {}) {
  const daysBefore = Number(body.daysBefore) || 0;
  if (!Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > MAX_WINDOW_DAYS) {
    return { error: `Send the message 0 to ${MAX_WINDOW_DAYS} days before` };
  }
  if (!isTime(body.time)) return { error: "Choose the time to send the message" };
  const value = { enabled: body.enabled === true, time: body.time, daysBefore };
  for (const [occasion, title] of Object.entries(OCCASIONS)) {
    const message = String(body[`${occasion}Message`] || "").trim() || DEFAULT_MESSAGES[occasion];
    if (message.length > MAX_MESSAGE) return { error: `The ${title.toLowerCase()} message can have at most ${MAX_MESSAGE} characters` };
    value[`${occasion}Message`] = message;
  }
  return { value };
}

// Sends one sample greeting to a typed number, so the property can see what customers will get.
const sendTestGreeting = catchAsync(async (req, res, next) => {
  const phone = normalizePhone(req.body.phone);
  if (phone.length !== 10) return next(new ErrorHandler("Enter a 10 digit phone number for the test", 400));
  const occasion = req.body.occasion === "anniversary" ? "anniversary" : "birthday";

  const apiKey = await getTenantWhatsappApiKey(req.tenantDB);
  if (!apiKey) return next(new ErrorHandler("No WhatsApp API key is set for this company", 400));

  const rule = (await SpecialOfferSetting.findOne().lean())?.[occasion];
  const offer = offerOf({}, rule);
  if (!offer) return next(new ErrorHandler(`Turn on the ${OCCASIONS[occasion].toLowerCase()} offer and save before testing`, 400));

  const values = messageValues({
    name: "Test Customer",
    property: req.tenant?.printConfig?.name || req.tenant?.name || "Our restaurant",
    offer,
    rule,
    occasionDate: await getCurrentBusinessDate(req.tenant.tenantId),
  });
  const template = String(req.body.message || "").trim().slice(0, MAX_MESSAGE) || DEFAULT_MESSAGES[occasion];
  try {
    await sendGreeting({ apiKey, phone, occasion, values, message: fillMessage(template, values) });
  } catch (error) {
    return next(new ErrorHandler(`The test message was not sent: ${error.message}`, 502));
  }
  send(res, null);
});

const saveSettings = catchAsync(async (req, res, next) => {
  const set = {};
  for (const [occasion, title] of Object.entries(OCCASIONS)) {
    const rule = req.body?.[occasion] || {};
    const enabled = rule.enabled === true;
    if (enabled && !validOffer(rule)) {
      return next(new ErrorHandler(`${title} offer needs a value above 0 (at most 100 for a percentage)`, 400));
    }
    const days = (value) => Number(value) || 0;
    const range = rule.window === "range";
    if (range && [days(rule.daysBefore), days(rule.daysAfter)].some((d) => !Number.isInteger(d) || d < 0 || d > MAX_WINDOW_DAYS)) {
      return next(new ErrorHandler(`${title}: days before and after must be whole numbers from 0 to ${MAX_WINDOW_DAYS}`, 400));
    }
    set[occasion] = {
      enabled,
      type: rule.type === "flat" ? "flat" : "percent",
      value: Math.max(0, Number(rule.value) || 0),
      window: range ? "range" : "same-day",
      daysBefore: range ? days(rule.daysBefore) : 0,
      daysAfter: range ? days(rule.daysAfter) : 0,
    };
  }
  if (req.body?.whatsapp) {
    const whatsapp = readWhatsapp(req.body.whatsapp);
    if (whatsapp.error) return next(new ErrorHandler(whatsapp.error, 400));
    set.whatsapp = whatsapp.value;
  }
  send(res, await SpecialOfferSetting.findOneAndUpdate({}, { $set: set }, { new: true, upsert: true, runValidators: true }));
});

// For the payment screen: the offers open today for this phone. null when the phone is not listed.
const lookupOffer = catchAsync(async (req, res) => {
  const phone = normalizePhone(req.query.phone);
  const customer = phone.length === 10 ? await SpecialCustomer.findOne({ phone }).lean() : null;
  if (!customer) return send(res, null);
  const today = await getCurrentBusinessDate(req.tenant.tenantId);
  const [offers, [occasions]] = await Promise.all([openOffers(customer, today), statusesFor([customer], today)]);
  // occasions says why there is no offer, when there is none.
  send(res, { customerId: customer._id, name: customer.name, offers, occasions });
});

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

// Special Offer Report: the paid bills that used a birthday or anniversary offer, by Bill Date.
const getOfferReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, occasion } = req.query;
  const filter = {
    "specialOffer.occasion": OCCASIONS[occasion] ? occasion : { $in: Object.keys(OCCASIONS) },
    status: { $ne: "void" },
    isProvisional: { $ne: true },
  };
  if (isDate(dateFrom) || isDate(dateTo)) {
    filter.businessDate = { ...(isDate(dateFrom) && { $gte: dateFrom }), ...(isDate(dateTo) && { $lte: dateTo }) };
  }

  const bills = await PosTransaction.find(filter)
    .populate("settledBy", "name")
    .select("billNo invoiceNumber businessDate paidAt createdAt custName customerPhone subtotal discountAmount totalPaid specialOffer settledBy")
    .sort({ businessDate: -1, createdAt: -1 })
    .lean();
  const listed = await SpecialCustomer.find({ _id: { $in: bills.map((b) => b.specialOffer.customerId) } }).select("name phone").lean();
  const byId = new Map(listed.map((c) => [String(c._id), c]));

  send(res, bills.map((bill) => {
    // A customer removed from the list keeps the name typed on the bill.
    const customer = byId.get(String(bill.specialOffer.customerId));
    const discount = Number(bill.discountAmount) || 0;
    return {
      id: String(bill._id),
      businessDate: bill.businessDate || "",
      time: bill.createdAt || bill.paidAt,
      billNo: bill.billNo || bill.invoiceNumber || "",
      customer: customer?.name || bill.custName || "",
      phone: customer?.phone || bill.customerPhone || "",
      occasion: bill.specialOffer.occasion,
      // subtotal is saved after the discount.
      gross: Math.round(((Number(bill.subtotal) || 0) + discount) * 100) / 100,
      discount,
      billTotal: Number(bill.totalPaid) || 0,
      settledBy: bill.settledBy?.name || "",
    };
  }));
});

module.exports = { getOfferReport, sendTestGreeting, listCustomers, createCustomer, updateCustomer, deleteCustomer, getSettings, saveSettings, lookupOffer, readCustomer };
