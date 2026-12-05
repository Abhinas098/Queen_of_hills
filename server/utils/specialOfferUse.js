// Offers of one customer that are still open, and recording one on a bill.
const mongoose = require("mongoose");
const SpecialCustomer = require("../models/SpecialCustomer");
const SpecialOfferSetting = require("../models/SpecialOfferSetting");
const PosTransaction = require("../models/PosTransaction");
const { offersFor, offerAmount, occasionStatuses } = require("./specialOffer");

// Once for each occasion in a year. A cancelled bill gives the offer back, and so does a printed
// bill that is not paid yet, so reopening it still shows the offer.
async function isUsed(customerId, { occasion, year }, excludeTxId) {
  return Boolean(await PosTransaction.exists({
    "specialOffer.customerId": customerId,
    "specialOffer.occasion": occasion,
    "specialOffer.year": year,
    status: { $ne: "void" },
    isProvisional: { $ne: true },
    ...(excludeTxId && { _id: { $ne: excludeTxId } }),
  }));
}

async function openOffers(customer, today, excludeTxId) {
  const settings = await SpecialOfferSetting.findOne().lean();
  const offers = offersFor(customer, settings, today);
  const used = await Promise.all(offers.map((offer) => isUsed(customer._id, offer, excludeTxId)));
  return offers.filter((offer, index) => !used[index]);
}

// The paid bills that used an offer, for these customers.
const usedOfferBills = (customerIds) =>
  PosTransaction.find({ "specialOffer.customerId": { $in: customerIds }, status: { $ne: "void" }, isProvisional: { $ne: true } })
    .select("specialOffer billNo businessDate")
    .lean();

// Each customer's occasions today (specialOffer.occasionStatuses), with one query for the bills.
async function statusesFor(customers, today) {
  const [settings, bills] = await Promise.all([
    SpecialOfferSetting.findOne().lean(),
    customers.length ? usedOfferBills(customers.map((c) => c._id)) : [],
  ]);
  return customers.map((customer) =>
    occasionStatuses(customer, settings, today, bills.filter((b) => String(b.specialOffer.customerId) === String(customer._id)))
  );
}

// For checkout. `requested` is { customerId, occasion } sent with the bill. Returns {} when there is
// none, { error }, or the fields to save on the bill. `gross` is the amount before discount.
async function specialOfferFields(req, requested, { today, gross, discountAmount, excludeTxId }) {
  if (!requested?.customerId) return {};
  if (req.tenant?.birthdayOfferEnabled !== true) return { error: "Birthday and anniversary offers are not enabled for this property" };
  if (!mongoose.Types.ObjectId.isValid(requested.customerId)) return { error: "This offer customer was not found" };

  const customer = await SpecialCustomer.findById(requested.customerId).lean();
  if (!customer) return { error: "This offer customer was not found" };

  const offer = (await openOffers(customer, today, excludeTxId)).find((entry) => entry.occasion === requested.occasion);
  if (!offer) return { error: "This offer is not available now, or it has already been used. Remove the discount and try again." };
  // 1 allows for rounding between the screen and the server.
  if (!(discountAmount > 0) || discountAmount > offerAmount(offer, gross) + 1) {
    return { error: "The discount is more than this offer gives. Apply the offer again." };
  }

  return {
    fields: {
      specialOffer: { customerId: customer._id, occasion: offer.occasion, year: offer.year },
      discountType: "promotional",
      discountReason: offer.label,
    },
  };
}

module.exports = { openOffers, specialOfferFields, statusesFor };
