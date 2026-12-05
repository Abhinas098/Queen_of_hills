const express    = require('express');
const router     = express.Router();
const tallyAuth  = require('../middlewares/tallyAuth');
const { getTallySales, getTallySaleById, getTallyReceipts } = require('../controller/tallyController');
const {
  getHotelTallySales, getHotelTallySaleById,
  getHotelTallyReceipts,
  getHotelOtherServicesSales, getHotelOtherServiceSaleById, getHotelOtherServicesReceipts,
  getHotelReservations, getHotelReservationById,
  getHotelPaymentReceipts,
} = require('../controller/tallyHotelController');
const {
  getBanquetReservations, getBanquetReservationById,
  getBanquetSales, getBanquetSaleById,
  getBanquetReceipts,
} = require('../controller/tallyBanquetController');

router.use(tallyAuth);

// Restaurant
router.get('/sales',     getTallySales);
router.get('/sales/:id', getTallySaleById);
router.get('/receipts',  getTallyReceipts);

// Hotel
router.get('/hotel/sales',              getHotelTallySales);
router.get('/hotel/sales/:id',          getHotelTallySaleById);
router.get('/hotel/receipts',           getHotelTallyReceipts);
router.get('/hotel/other-services',          getHotelOtherServicesSales);
// receipts (literal) must be registered BEFORE the :id wildcard below, or Express would match
// "receipts" as an :id value and route it to getHotelOtherServiceSaleById instead.
router.get('/hotel/other-services/receipts', getHotelOtherServicesReceipts);
router.get('/hotel/other-services/:id',      getHotelOtherServiceSaleById);
router.get('/hotel/reservations',       getHotelReservations);
router.get('/hotel/reservations/:id',   getHotelReservationById);
router.get('/hotel/payment-receipts',   getHotelPaymentReceipts);

// Banquet
router.get('/banquet/reservations',     getBanquetReservations);
router.get('/banquet/reservations/:id', getBanquetReservationById);
router.get('/banquet/sales',            getBanquetSales);
router.get('/banquet/sales/:id',        getBanquetSaleById);
router.get('/banquet/receipts',         getBanquetReceipts);

module.exports = router;
