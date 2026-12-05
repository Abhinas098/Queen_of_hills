// WBTDCL booking-channel sync smoke test (2026-09-20) — permanent script (agent.md §13 — this is a
// one-time-per-debug-session TEST/audit script, kept like testEinvoiceSandbox.js, not a throwaway).
//
// Two modes:
//
//   1. OFFLINE (always runs, no network/DB needed) — feeds the exact real WBTDCL payload shared
//      2026-09-20 through wbtdcl.normalizeRow() and prints what it maps to, so the field mapping
//      can be eyeballed/verified without touching a real tenant or waiting for base-host
//      confirmation from WBTDCL (still unconfirmed per the SOP).
//
//   2. LIVE (only if --tenant=<tenantId> is passed) — actually calls runNow(tenantId, "wbtdcl"),
//      which hits the tenant's configured baseUrl/apiKey/propertyId for real and upserts into that
//      tenant's HotelBooking collection. Requires the tenant to already have a `bookingChannels`
//      entry with channel:"wbtdcl", enabled:true, and real baseUrl/apiKey/propertyId set (via
//      PATCH /api/v1/super-admin/companies/:tenantId with a bookingChannels array).
//
// Usage:
//   node server/scripts/testWbtdclSync.js                 # offline mapping check only
//   node server/scripts/testWbtdclSync.js --tenant=demo    # also runs a real sync for tenant "demo"
require("dotenv").config();

const { normalizeRow } = require("../utils/bookingChannelProviders/wbtdcl");

// The exact two rows shared 2026-09-20 as a real WBTDCL response — used as a fixed fixture so this
// mapping can be re-verified any time without a live call.
const SAMPLE_ROWS = [
  {
    BookingHeader: {
      BookingNo: "LG260104663", TransactionType: "Booking", CancelledDateTime: "", StayDate: "",
      RefundAmt: "", RefundAmtSGST: "", RefundAmtCGST: "", BookingDateTime: "2026-09-19 12:36:19",
      CheckIn: "19/09/2026", CheckOut: "20/09/2026", BookingDate: "19/09/2026", BookingTime: "12:36:19",
      CancelledDate: "", CancelledTime: "",
    },
    PropertyDetails: { PropertyId: "23", Property: "MRITTIKA TOURISM PROPERTY, PASCHIM MEDINIPORE", Address: "Dakbungalow Road, P.O. and Dist.: Paschim Medinipur,  PIN-721101, West Bengal, India", ContactNo: "+91-9732510074" },
    BookerDetails: { BookedBy: "pankaj  kumar singh", Address: "100 gt road bagkhal. hoogly", Pin: "712248", City: "hooghly", MobileNo: "9875323856", Email: "pankajsngh375@gmail.com" },
    BookedByDetails: { BookedBy: "Rani Shiromoni Paryatak Abas", BookedByCompany: "", CancelledBy: "", UserType: "Manager", MobileNo: "", Address: "", Email: "" },
    _id: "6aae3689a88c9dc06e932fdc",
    BookingKey: "BK26104663",
    GuestDetails: [{ SlNo: 1, GuestName: "pankaj kumar singh", Family: 1, Age: "32", Sex: "male", IDType: "Driving License", IDNo: "wa1720170026069", _id: "6aae3689546f08b9dbb88604" }],
    Payment: [{ PayFor: "Purchase", PayMode: "CC", PayAgent: "", TransactionId: "", CompanyName: "", GSTNo: "", SGSTAmount: "40.00", CGSTAmount: "40.00", TranAmt: "1680.00", PayDate: "19/09/2026", _id: "6aae3689546f08b9dbb88605" }],
    PaymentDetails: [{ RoomType: "A.C Standard Double Bedded Room - 1st Floor", Tariff: "1600.00", CheckIn: "19/09/2026", CheckOut: "20/09/2026", NoOfRooms: "1", Family: "1", Amount: "1600.00", SGSTAmt: "40.00", CGSTAmt: "40.00", DiscountPer: "0.00", DiscountType: "", NetAmt: "1600.00", Status: "Booked", _id: "6aae3689546f08b9dbb88606" }],
    ReqId: "3415267", Unlocker: [], __v: 0,
    createdAt: "2026-09-19T07:15:21.349Z", tallyFetched: false, updatedAt: "2026-09-19T07:15:21.350Z",
    contentSyncedAt: "2026-09-19T07:15:21.350Z", firstContentSyncedAt: "2026-09-19T07:15:21.350Z",
  },
  {
    BookingHeader: {
      BookingNo: "LG260087789", TransactionType: "Booking", CancelledDateTime: "", StayDate: "",
      RefundAmt: "", RefundAmtSGST: "", RefundAmtCGST: "", BookingDateTime: "2026-08-12 12:32:07",
      CheckIn: "13/08/2026", CheckOut: "14/08/2026", BookingDate: "12/08/2026", BookingTime: "12:32:07",
      CancelledDate: "", CancelledTime: "",
    },
    PropertyDetails: { PropertyId: "23", Property: "MRITTIKA TOURISM PROPERTY, PASCHIM MEDINIPORE", Address: "Dakbungalow Road, P.O. and Dist.: Paschim Medinipur,  PIN-721101, West Bengal, India", ContactNo: "+91-9732510074" },
    BookerDetails: { BookedBy: " ", Address: "", Pin: "", City: "", MobileNo: "", Email: "" },
    BookedByDetails: { BookedBy: "Rani Shiromoni Paryatak Abas", BookedByCompany: "", CancelledBy: "", UserType: "Manager", MobileNo: "", Address: "", Email: "" },
    _id: "6a7c1af23846962129c0182b",
    BookingKey: "BK26087789",
    GuestDetails: [{ SlNo: 1, GuestName: "PARTHA  BHAUMIK", Family: 1, Age: "61", Sex: "male", IDType: "Voter ID Card", IDNo: "245245929733", _id: "6a7c1af25d918bbf1e128a11" }],
    Payment: [{ PayFor: "Purchase", PayMode: "CC", PayAgent: "", TransactionId: "", CompanyName: "", GSTNo: "", SGSTAmount: "0.00", CGSTAmount: "0.00", TranAmt: "1600.00", PayDate: "12/08/2026", _id: "6a7c1af25d918bbf1e128a12" }],
    PaymentDetails: [],
    ReqId: "7887630", Unlocker: [], __v: 0,
    createdAt: "2026-08-12T07:04:18.183Z", tallyFetched: false, updatedAt: "2026-09-13T20:27:04.030Z",
    contentSyncedAt: "2026-08-12T07:04:18.183Z", firstContentSyncedAt: "2026-08-12T07:04:18.183Z",
  },
];

function runOfflineCheck() {
  console.log("=== OFFLINE: normalizeRow() against the real WBTDCL sample ===\n");
  for (const row of SAMPLE_ROWS) {
    const n = normalizeRow(row);
    console.log(`--- ${row.BookingKey} ---`);
    console.log({
      externalId: n.externalId,
      displayRef: n.displayRef,
      guestName: n.guestName,
      phone: n.phone,
      gender: n.gender,
      idType: n.idType,
      idNumber: n.idNumber,
      arrivalDate: n.arrivalDate?.toISOString().slice(0, 10),
      departureDate: n.departureDate?.toISOString().slice(0, 10),
      nights: n.nights,
      pax: n.pax,
      roomCount: n.roomCount,
      additionalGuests: n.additionalGuests,
      advanceAmount: n.advanceAmount,
      isCancellation: n.isCancellation,
      specialInstructionsNote: n.specialInstructionsNote,
    });
    if (!n.arrivalDate || !n.departureDate) {
      console.warn(`  ⚠ arrivalDate/departureDate failed to parse — this row would be SKIPPED by the sync, not silently miscreated.`);
    }
    console.log("");
  }
}

async function runLiveCheck(tenantId) {
  console.log(`\n=== LIVE: running a real sync for tenant "${tenantId}" ===\n`);
  const { connectAdminDB } = require("../config/adminDb");
  const { runNow } = require("../utils/bookingChannelSync");

  await connectAdminDB();
  try {
    const totals = await runNow(tenantId, "wbtdcl");
    console.log("Result:", totals);
    console.log(`\n✔ Check this tenant's Future Booking Report (or the HotelBookings collection, filter status:"reservation") to confirm the rows landed.`);
  } catch (err) {
    console.error("FAILED:", err.message);
    process.exit(1);
  }
  process.exit(0);
}

async function main() {
  runOfflineCheck();

  const tenantArg = process.argv.find((a) => a.startsWith("--tenant="));
  if (tenantArg) {
    await runLiveCheck(tenantArg.split("=")[1]);
  } else {
    console.log("(No --tenant=<tenantId> passed — skipping the live call. Pass it once a tenant has a real wbtdcl baseUrl/apiKey/propertyId configured.)");
  }
}

main();
