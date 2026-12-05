'use strict';

// Discount Report (2026-11-24) — one row per restaurant bill that carried a discount, showing who
// settled it and the remark typed for it. Read-only; reads PosTransaction only, no schema change.
//
// "Discounted By" = PosTransaction.settledBy (the user who settled the bill). There is no separate
// "discount applied by" field on the model; for a single-checkout flow the settling user is the
// one who applied the discount.
// "Remarks" = PosTransaction.discountReason — only populated when the tenant has
// discountReasonMandatory on (brain.md §39); blank otherwise.
//
// Gross = subtotal + discountAmount: PosTransaction.subtotal is already net of the discount
// (posController.checkoutOrder stores the post-discount subtotal), so gross is rebuilt here.
// Net = subtotal (after discount, before tax/service charge).

const PosTransaction = require('../models/PosTransaction');
const catchAsync = require('../middlewares/catchAyncError');

const getDiscountReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, discountType, userId } = req.query;

  const filter = {
    status: { $ne: 'void' },
    discountAmount: { $gt: 0 },
    // A provisional row is a printed-but-unpaid placeholder; the final checkout updates the same
    // row in place, so only finalised bills belong in an audit of discounts given.
    isProvisional: { $ne: true },
    provisionalSplit: { $ne: true },
  };

  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }

  if (discountType && discountType !== 'all') {
    filter.discountType = discountType;
  }

  if (userId && /^[0-9a-fA-F]{24}$/.test(userId)) {
    filter.settledBy = userId;
  }

  const transactions = await PosTransaction.find(filter)
    .populate('order', 'orderType tableName tableCode')
    .populate('table', 'code name')
    .populate('settledBy', 'name')
    // paidAt is stamped to 00:00 of the Payment Date, so bills of the same day tie on it;
    // createdAt (real bill time) keeps the newest bill on top.
    .sort({ paidAt: -1, createdAt: -1 })
    .lean();

  const rows = transactions.map((tx) => {
    const discountAmount = Number(tx.discountAmount) || 0;
    const net = Number(tx.subtotal) || 0;
    const gross = net + discountAmount;
    return {
      id:             String(tx._id),
      date:           tx.paidAt,
      // paidAt is stamped to 00:00 of the staff-chosen Payment Date (posController
      // paidAtOverride), so its time-of-day is not real. createdAt is the real bill time.
      createdAt:      tx.createdAt || tx.paidAt,
      businessDate:   tx.businessDate || '',
      billNo:         tx.billNo || tx.invoiceNumber || '',
      orderType:      tx.order?.orderType || 'dine-in',
      table:          tx.table?.name || tx.order?.tableName || tx.tableCode || '',
      custName:       tx.custName || '',
      customerPhone:  tx.customerPhone || '',
      companyName:    tx.companyName || '',
      gross,
      discountType:   tx.discountType || 'general',
      discountAmount,
      discountPct:    gross > 0 ? (discountAmount / gross) * 100 : 0,
      net,
      discountedBy:   tx.settledBy?.name || '',
      discountedById: tx.settledBy?._id ? String(tx.settledBy._id) : '',
      remarks:        tx.discountReason || '',
    };
  });

  res.status(200).json({ success: true, data: rows });
});

module.exports = { getDiscountReport };
