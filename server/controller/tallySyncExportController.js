// Sync to Tally → Sales Report / Receipt Report (2026-11-12, agent.md workflow, user-supplied
// Tally Excel import template). Separate from server/routes/tallyRoutes.js and
// tallyAllBillingRegisterRoutes.js on purpose — those are the EXTERNAL Tally connector's pull API
// (protected by tallyAuth, an API key for res.tallyaddons.in, not a logged-in user). This endpoint
// is for our OWN app's Sync to Tally UI (normal session auth) and returns rows already flattened to
// the exact column shape of the user's sample "Accounting Voucher" sheet — the client just needs to
// write them into an .xlsx with matching headers, no further transformation.
//
// Reuses each module's own already-correct, already-shipped Sales Voucher mapper
// (mapTransaction/mapHotelSale/mapOtherServiceSale/mapBanquetSale) for BOTH Sales Report (flattened
// to item/line rows) and Receipt Report (flattened to one row per payment method actually
// collected, straight off that same mapper's own already-correct `payment`/`paymentDate` fields) —
// nothing here re-derives GST or payment logic, it only reshapes what those mappers already
// produce.
//
// Receipt Report scope (2026-11-12, user-confirmed, corrects this file's own earlier mistake) —
// EVERY bill with money actually collected belongs here, direct-pay (cash/card/UPI collected at
// billing time) included, not just deferred BTC/HO-Advance settlements. A bill only drops off this
// report when `paymentDate` is null, i.e. nothing has actually been collected for it yet (a still-
// pending BTC/room-post bill) — that is the one correct exclusion, everything else that is
// genuinely "Settled" must show here.

const PosTransaction         = require('../models/PosTransaction');
const HotelTransaction       = require('../models/hotel/HotelTransaction');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const HotelBooking           = require('../models/hotel/HotelBooking');
const catchAsync             = require('../middlewares/catchAyncError');

const { mapTransaction } = require('./tallyController');
const { mapHotelSale, mapOtherServiceSale } = require('./tallyHotelController');
const { mapBanquetSale } = require('./tallyBanquetController');
const { buildBundledBills } = require('../utils/paymentAllocation');
const { batchMenuData } = require('../utils/restaurantBillItems');

const {
  flattenRestaurantSale, flattenHotelRoomSale, flattenHotelOtherServiceSale, flattenBanquetSale,
  toDateOnly,
} = require('../utils/tallySalesExportRows');

const POPULATE_ORDER = [
  { path: 'order',  select: 'guests items startedAt closedAt tableName tableCode orderType', populate: { path: 'items.menuItem', select: 'hsn unit' } },
  { path: 'orders', select: 'guests items startedAt closedAt tableName tableCode orderType', populate: { path: 'items.menuItem', select: 'hsn unit' } },
];

const BOOKING_POPULATE = [
  { path: 'room',         select: 'roomNumber rate' },
  { path: 'linkedRooms',  select: 'roomNumber rate' },
  { path: 'foodPlan',     select: 'code name extraCharge' },
  { path: 'linkedRoomFoodPlans.foodPlan', select: 'code name extraCharge' },
  { path: 'ratePeriods.foodPlan',         select: 'code name extraCharge' },
  { path: 'ratePeriods.room',             select: 'roomNumber rate' },
];

// ── Restaurant sales (verbatim filter from tallyController.getTallySales) ────────────────────
// Returns the raw mapTransaction() output per bill (not yet flattened) — shared by both Sales and
// Receipt Report below, each flattening it a different way.
async function fetchRestaurantSales(dateFrom, dateTo, tenant) {
  const filter = { status: { $ne: 'void' } };
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }
  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDER)
    .populate('table', 'code name area')
    .lean();
  const menuDataById = await batchMenuData(transactions);
  const tenantFlags = { gstRegistered: !!tenant?.gstRegistered, vatRegistered: !!tenant?.vatRegistered, openItemHsnCode: tenant?.einvoiceConfig?.openItemHsnCode };

  const folioMap = new Map();
  const roomPostedTxs = transactions.filter((tx) => tx.postToRoom && tx.hotelBookingId);
  if (roomPostedTxs.length) {
    const bookingIds = [...new Set(roomPostedTxs.map((tx) => String(tx.hotelBookingId)))];
    const hotelTxs = await HotelTransaction.find({ _id: { $in: bookingIds } })
      .select('billNo invoiceNumber settledFromPendingAt paidAt guestName companyName gstin booking')
      .lean();
    for (const ht of hotelTxs) folioMap.set(String(ht._id), ht);
  }

  return transactions.map((tx) => mapTransaction(tx, menuDataById, tenantFlags, folioMap));
}

// ── Hotel Room sales (verbatim filter from tallyHotelController.getHotelTallySales) ──────────
async function fetchHotelRoomSales(dateFrom, dateTo, tenant) {
  const filter = { active: true, status: { $ne: 'void' } };
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }
  const transactions = await HotelTransaction.find(filter)
    .populate({ path: 'booking', populate: BOOKING_POPULATE })
    .lean();
  const advanceGstAdjustEnabled = !!tenant?.advanceGstAdjustEnabled;

  const sales = [];
  for (const tx of transactions) {
    const bundledBills = await buildBundledBills(tx);
    sales.push(mapHotelSale(tx, advanceGstAdjustEnabled, bundledBills, tx.booking));
  }
  return sales;
}

// ── Hotel Other Services sales (verbatim filter from tallyHotelController.getHotelOtherServicesSales) ──
async function fetchOtherServiceSales(dateFrom, dateTo) {
  const filter = { active: true, status: { $ne: 'void' } };
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }
  const transactions = await HotelWalkInTransaction.find(filter)
    .populate({ path: 'hotelBookingId', select: 'isOta' })
    .lean();
  return transactions.map((tx) => mapOtherServiceSale(tx, tx.hotelBookingId));
}

// ── Banquet sales (verbatim filter from tallyBanquetController.getBanquetSales) ──────────────
async function fetchBanquetSales(dateFrom, dateTo, tenant) {
  const filter = { isActive: true, billStatus: { $ne: 'unbilled' } };
  if (dateFrom || dateTo) {
    filter.billBusinessDate = {};
    if (dateFrom) filter.billBusinessDate.$gte = dateFrom;
    if (dateTo)   filter.billBusinessDate.$lte = dateTo;
  }
  const reservations = await BanquetReservation.find(filter).lean();
  const sacCode = tenant?.einvoiceConfig?.banquetSacCode || '';

  const bookingIds = [...new Set(reservations.filter((r) => r.billHotelBookingId).map((r) => String(r.billHotelBookingId)))];
  const otaMap = new Map();
  if (bookingIds.length) {
    const bookings = await HotelBooking.find({ _id: { $in: bookingIds } }).select('isOta').lean();
    for (const b of bookings) otaMap.set(String(b._id), !!b.isOta);
  }

  return reservations.map((r) => mapBanquetSale(r, sacCode, otaMap.get(String(r.billHotelBookingId))));
}

async function fetchAllSales(dateFrom, dateTo, tenant) {
  const [restaurant, hotelRoom, otherServices, banquet] = await Promise.all([
    fetchRestaurantSales(dateFrom, dateTo, tenant),
    fetchHotelRoomSales(dateFrom, dateTo, tenant),
    fetchOtherServiceSales(dateFrom, dateTo),
    fetchBanquetSales(dateFrom, dateTo, tenant),
  ]);
  return { restaurant, hotelRoom, otherServices, banquet };
}

const getSalesExportRows = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  const { restaurant, hotelRoom, otherServices, banquet } = await fetchAllSales(dateFrom, dateTo, req.tenant);

  const data = [
    ...restaurant.flatMap(flattenRestaurantSale),
    ...hotelRoom.flatMap(flattenHotelRoomSale),
    ...otherServices.flatMap(flattenHotelOtherServiceSale),
    ...banquet.flatMap(flattenBanquetSale),
  ].sort((a, b) => (a.date || '').localeCompare(b.date || '') || String(a.billNumber).localeCompare(String(b.billNumber)));

  res.status(200).json({
    success: true, status: 200,
    message: 'Sync to Tally sales export fetched successfully',
    count: data.length,
    data,
  });
});

// Receipt Report — matches the user's own sample header row exactly:
//   Bill no | Receipt Date | Party Name | Payment Method | Against Ref | Card No/UPI Details |
//   Amount | Narration
// One row per payment METHOD actually collected on a bill (a split payment produces one row per
// method), built straight off each Sales mapper's own already-correct `payment` breakdown
// (cash/card/upi/cheque/banktransfer/hoadvance/btc/room amounts + splitDetails/cardDetails/
// upiDetails/bankTransferDetails/chequeDetails) and `paymentDate` (null only when nothing has
// actually been collected yet — the one correct exclusion, a still-pending BTC/room-post bill).
const PAYMENT_METHOD_LABEL = {
  cash: 'Cash', card: 'Card', upi: 'UPI', wallet: 'Wallet', check: 'Cheque', cheque: 'Cheque',
  banktransfer: 'Bank Transfer', hoadvance: 'HO Advance', btc: 'BTC', room: 'Room',
};
const methodLabel = (m) => PAYMENT_METHOD_LABEL[(m || '').toLowerCase()] || (m || '');

// Card/UPI/bank reference for one payment leg — a split leg carries its own refs inline
// (splitDetails[]), a non-split bill's single method's refs live in payment.cardDetails/
// upiDetails/bankTransferDetails/chequeDetails instead (same shape every Sales mapper already
// returns, see tallyController.mapTransaction's `payment` object for the canonical shape).
function refForLeg(method, leg, payment) {
  const m = (method || '').toLowerCase();
  if (leg && (leg.cardNo || leg.cardUtrId || leg.upiTransactionId || leg.utrId || leg.chequeNo)) {
    return [leg.cardNo, leg.cardUtrId, leg.upiTransactionId, leg.utrId, leg.chequeNo].filter(Boolean).join(' / ');
  }
  if (m === 'card')   return [payment?.cardDetails?.cardNo, payment?.cardDetails?.utrId].filter(Boolean).join(' / ');
  if (m === 'upi')    return payment?.upiDetails?.transactionId || '';
  if (m === 'banktransfer') return [payment?.bankTransferDetails?.bankName, payment?.bankTransferDetails?.utrId].filter(Boolean).join(' / ');
  if (m === 'cheque' || m === 'check') return payment?.chequeDetails?.chequeNo || '';
  return '';
}

function partyNameOf(sale) {
  return sale.party?.company || sale.party?.companyName || sale.party?.name || sale.party?.guestName || '';
}

// One row per money-collected method on this sale. Absent entirely (not a zeroed row) when
// paymentDate is null — nothing has actually been collected for this bill yet, agent.md §8.
const RECEIPT_METHOD_KEYS = ['cash', 'card', 'upi', 'wallet', 'check', 'cheque', 'banktransfer', 'hoadvance', 'btc', 'room'];

// Fallback total — restaurant's mapTransaction `payment` object (tallyController.js) has no
// top-level amount field for 'banktransfer'/'hoadvance' at all (a pre-existing gap in that shared
// mapper, not introduced here — its own PosTransaction.paymentMethod enum DOES include both), so a
// restaurant bill paid by either would otherwise silently produce zero receipt rows despite real
// money being collected (confirmed paymentDate set). Used only when no RECEIPT_METHOD_KEYS/split
// leg matched anything, across every module — safe no-op for the normal case where one already did.
function totalAmountOf(sale) {
  return Number(sale.totalPaid ?? sale.netPayable ?? sale.billFinalAmount) || 0;
}

function flattenSaleToReceiptRows(sale, moduleName) {
  if (!sale.paymentDate) return [];
  const payment = sale.payment || {};
  const partyName = partyNameOf(sale);
  const receiptDate = toDateOnly(sale.paymentDate);
  const billNo = sale.billNo;

  let legs = (Array.isArray(payment.splitDetails) && payment.splitDetails.length)
    ? payment.splitDetails
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({ method: p.method, amount: Number(p.amount) || 0, ref: refForLeg(p.method, p, payment) }))
    : RECEIPT_METHOD_KEYS
        .filter((key) => Number(payment[key]) > 0)
        .map((key) => ({ method: key, amount: Number(payment[key]) || 0, ref: refForLeg(key, null, payment) }));

  if (!legs.length && payment.method && totalAmountOf(sale) > 0) {
    legs = [{ method: payment.method, amount: totalAmountOf(sale), ref: refForLeg(payment.method, null, payment) }];
  }

  return legs.map((leg) => ({
    billNumber: billNo,
    receiptDate,
    partyName,
    paymentMethod: methodLabel(leg.method),
    againstRef: billNo,
    cardOrUpi: leg.ref,
    amount: leg.amount,
    narration: `Receipt against Bill ${billNo}${partyName ? ' - ' + partyName : ''} (${moduleName})`,
  }));
}

const getReceiptsExportRows = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  const { restaurant, hotelRoom, otherServices, banquet } = await fetchAllSales(dateFrom, dateTo, req.tenant);

  const data = [
    ...restaurant.flatMap((s) => flattenSaleToReceiptRows(s, 'restaurant')),
    ...hotelRoom.flatMap((s) => flattenSaleToReceiptRows(s, 'hotel')),
    ...otherServices.flatMap((s) => flattenSaleToReceiptRows(s, 'otherServices')),
    ...banquet.flatMap((s) => flattenSaleToReceiptRows(s, 'banquet')),
  ].sort((a, b) => (a.receiptDate || '').localeCompare(b.receiptDate || '') || String(a.billNumber).localeCompare(String(b.billNumber)));

  res.status(200).json({
    success: true, status: 200,
    message: 'Sync to Tally receipts export fetched successfully',
    count: data.length,
    data,
  });
});

module.exports = { getSalesExportRows, getReceiptsExportRows };
