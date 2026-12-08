const mongoose = require("mongoose");

// WHY THESE IMPORTS EXIST:
// Each tenant has its own MongoDB connection (e.g. serveops_sunrise).
// Mongoose models are registered on the DEFAULT connection when their file is first require()'d.
// A brand-new tenant connection knows nothing about those models until we copy the schemas over.
//
// These require() calls ensure ALL model schemas are registered on the default connection BEFORE
// we open any tenant connection. Then, in getTenantDB(), we loop over mongoose.modelNames() and
// register each schema on the new tenant connection — so controllers can later call
// req.tenantDB.model("Users") and get a model bound to that tenant's specific database.
//
// NOTE: Reports (KOT Register, Billing Register, GST Report) do NOT have their own model.
// They are computed queries that read from KitchenTicket, Order, and PosTransaction.
require("../models/User");
require("../models/AccessControl");
require("../models/BanquetReservation");
require("../models/BillSequence");
require("../models/BlackList");
require("../models/ImageAsset");
require("../models/KitchenTicket");
require("../models/OrderTicket");
require("../models/BillVerificationLog");
require("../models/TicketSetting");
require("../models/TableLink");
require("../models/QrSetting");
require("../models/QrOrder");
require("../models/QrServiceRequest");
require("../models/QrGameRoom");
require("../models/QrSitting");
require("../models/QrReview");
require("../models/MenuItem");
require("../models/PrintStation");
require("../models/PrintCounter");
require("../models/PrintJob");
require("../models/RateCategory");
require("../models/HappyHourOffer");
require("../models/SpecialCustomer");
require("../models/BillSection");
require("../models/SpecialOfferSetting");
require("../models/Order");
require("../models/PosTransaction");
require("../models/RestaurantTable");
require("../models/StaffMember");
require("../models/ReceiptNote");
require("../models/BarItem");
require("../models/BarReceiptNote");
require("../models/BarMenuLink");
require("../models/BarStockEntry");
require("../models/BarStockCount");
require("../models/InventoryTransferRequest");
require("../models/SupplierMaster");
require("../models/StockItemMaster");
require("../models/LocationMaster");
require("../models/ItemTypeMaster");
require("../models/UnitMaster");
require("../models/RestaurantStockMovement");
require("../models/hotel/HotelFloor");
require("../models/hotel/HotelRoomCategory");
require("../models/hotel/HotelBedType");
require("../models/hotel/HotelBookingType");
require("../models/hotel/HotelFoodPlan");
require("../models/hotel/HotelRoom");
require("../models/hotel/HotelBooking");
require("../models/hotel/HotelRoomCancellation");
require("../models/hotel/HotelTransaction");
require("../models/hotel/HotelWalkInTransaction");
require("../models/hotel/HotelInventoryCategory");
require("../models/hotel/HotelInventoryItem");
require("../models/hotel/HotelInventoryStock");
require("../models/hotel/HotelInventoryUsage");
require("../models/hotel/HotelBillingInstruction");
require("../models/hotel/HotelBookedVia");
require("../models/hotel/HotelCompany");
require("../models/banquet/BanquetServiceCategory");
require("../models/banquet/BanquetFunctionRoom");
require("../models/EinvoiceRecord");
require("../models/WhatsappConfig");
// Notification center (in-app alerts + per-tenant preferences), 2026-12-01.
require("../models/Notification");
require("../models/NotificationSetting");
// Phones registered for push notifications (Firebase), 2026-12-02.
require("../models/PushDevice");
// Online orders (2026-12-02): intake API key + alert timing for the on-screen new-order alert.
require("../models/OnlineOrderSetting");
// Zomato / Swiggy through Dyno APIs (2026-12): connections (restaurant PCs), platform-side order records, name matches.
require("../models/AggregatorConnection");
require("../models/AggregatorOrder");
require("../models/AggregatorItemMap");

// One persistent connection per tenant — never open a new connection on every request
const pool = {};
// Connections still being opened. Requests that arrive together for a company with no connection yet
// (a screen load right after a restart) share one, instead of each opening its own.
const connecting = {};

function getTenantDB(tenant) {
  const key = tenant.tenantId;

  if (pool[key]) return Promise.resolve(pool[key]);
  if (!connecting[key]) {
    connecting[key] = openTenantDB(tenant).finally(() => {
      delete connecting[key];
    });
  }
  return connecting[key];
}

async function openTenantDB(tenant) {
  const key = tenant.tenantId;
  const baseUri = process.env.MONGO_BASE_URI;
  if (!baseUri) throw new Error("MONGO_BASE_URI is not set in .env");

  const conn = await mongoose
    .createConnection(`${baseUri}/${tenant.dbName}`, {
      // Up to ~100 staff of one restaurant act at once; idle connections close after 30 s, so a large pool costs nothing at rest.
      maxPoolSize: Number(process.env.TENANT_POOL_SIZE) || 15,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      // Same auth options as adminDb.js's connectAdminDB() — see the comment there.
      ...(process.env.MONGO_AUTH_SOURCE && { authSource: process.env.MONGO_AUTH_SOURCE }),
      ...(process.env.MONGO_REPLICA_SET && { replicaSet: process.env.MONGO_REPLICA_SET }),
    })
    .asPromise();

  // Copy every model schema from the default connection onto this tenant's connection.
  // This is what allows: req.tenantDB.model("Users"), req.tenantDB.model("Order"), etc.
  for (const modelName of mongoose.modelNames()) {
    const schema = mongoose.model(modelName).schema;
    conn.model(modelName, schema);
  }

  // A platform order sent twice is refused by a unique index, so make sure it exists before the first order
  // can arrive (Dyno re-sends orders on every state change and after retries).
  try {
    await conn.model("AggregatorOrders").init();
  } catch (err) {
    console.error(`[TenantDB] Failed to build AggregatorOrders indexes for ${tenant.dbName}:`, err.message);
  }

  // HotelInventoryStock's schema changed (2026-07-03) from a single doc-per-item with a
  // unique index on `inventoryItem` to a dated ledger (multiple docs per item, no uniqueness).
  // Mongoose's default index creation only ADDS indexes declared in the schema — it never drops
  // ones that used to exist — so any tenant DB whose collection was created before that change
  // still has the old unique index physically in MongoDB, which rejects every second "Add Stock"
  // batch for the same item with a duplicate-key error ("This inventoryItem already used").
  // syncIndexes() reconciles the live indexes with the current schema (drops obsolete ones,
  // creates missing ones) — safe to run on every tenant connect, no-op once already in sync.
  try {
    await conn.model("HotelInventoryStock").syncIndexes();
  } catch (err) {
    console.error(`[TenantDB] Failed to sync HotelInventoryStock indexes for ${tenant.dbName}:`, err.message);
  }

  // EinvoiceRecord's irn index changed (2026-08-23) from `sparse` to a `partialFilterExpression` —
  // sparse alone didn't actually exclude a present-but-empty string, so any tenant DB whose
  // collection was created before this fix still has the old (too-strict) unique index physically
  // in MongoDB, which rejects every "failed" e-invoice attempt after the first one with a
  // duplicate-key error on irn:"" instead of recording its own real error. Safe to run on every
  // tenant connect, no-op once already in sync (same convention as HotelInventoryStock above).
  try {
    await conn.model("EinvoiceRecords").syncIndexes();
  } catch (err) {
    console.error(`[TenantDB] Failed to sync EinvoiceRecords indexes for ${tenant.dbName}:`, err.message);
  }

  // HotelBookings gained a new unique partial index on externalRef (2026-09-20, booking channel
  // sync) — any tenant DB whose collection already existed before this change needs the index
  // created after the fact; syncIndexes() is a no-op once already in sync (same convention as
  // HotelInventoryStock/EinvoiceRecords above).
  try {
    await conn.model("HotelBookings").syncIndexes();
  } catch (err) {
    console.error(`[TenantDB] Failed to sync HotelBookings indexes for ${tenant.dbName}:`, err.message);
  }

  // KOT/BOT numbers are unique by index; make sure it exists before the first ticket.
  try {
    await conn.model("OrderTickets").init();
  } catch (err) {
    console.error(`[TenantDB] Failed to build OrderTickets indexes for ${tenant.dbName}:`, err.message);
  }

  // One working QR code per table, and one order per customer submission, are unique by index.
  for (const name of ["TableLinks", "QrOrders", "QrServiceRequests", "QrGameRooms", "QrSittings", "QrReviews"]) {
    try {
      await conn.model(name).init();
    } catch (err) {
      console.error(`[TenantDB] Failed to build ${name} indexes for ${tenant.dbName}:`, err.message);
    }
  }

  pool[key] = conn;
  console.log(`[TenantDB] Connected: ${tenant.dbName} (tenant: ${key})`);
  return conn;
}

// Helper — get a model bound to the tenant's connection
function getTenantModel(tenantConn, modelName) {
  return tenantConn.model(modelName);
}

// Diagnostic — shows which tenant connections are currently open
function getPoolStatus() {
  return Object.keys(pool).map((key) => ({
    tenantId: key,
    readyState: pool[key].readyState, // 1 = connected, 0 = disconnected
  }));
}

module.exports = { getTenantDB, getTenantModel, getPoolStatus };
