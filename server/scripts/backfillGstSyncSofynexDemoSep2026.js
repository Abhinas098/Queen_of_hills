// One-time data fix (2026-09-21) — run once:
//   node server/scripts/backfillGstSyncSofynexDemoSep2026.js
//
// softynex demo, Room 302/101 booking (guest "sanjeeta"): room bill SLGFOM/26/063 was edited to
// add GST (companyName/gstin/billingAddress/billingState/billingStateCode/billingPincode), but the
// already-created, still-pending Other Services bill SLGMIS/26/035 under the SAME booking never
// picked it up — hotelBillingController.js's updateTransactionGuestInfo/updateTransactionFullBill
// only ever synced GST to the HotelBooking document (for future new bills), never to sibling bills
// already created against it. Fixed going forward in hotelBillingController.js
// (syncGuestInfoToLinkedBills, called from both guest-info edit endpoints); this one-time script
// backfills the specific already-affected bill reported live.
//
// Safe to re-run: no-ops once the Other Services bill's gstin already matches the room bill's.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const ROOM_BILL_NO = "SLGFOM/26/063";
const SVC_BILL_NO  = "SLGMIS/26/035";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: "softynex-demo" }).lean();
  if (!tenant) throw new Error("softynex-demo tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");

  const roomTx = await HotelTransaction.findOne({ billNo: ROOM_BILL_NO });
  if (!roomTx) { console.log(`Room bill ${ROOM_BILL_NO} not found — nothing to do.`); process.exit(0); }

  const svcTx = await HotelWalkInTransaction.findOne({ billNo: SVC_BILL_NO });
  if (!svcTx) { console.log(`Other Services bill ${SVC_BILL_NO} not found — nothing to do.`); process.exit(0); }

  if (String(svcTx.hotelBookingId) !== String(roomTx.booking)) {
    console.log("These two bills are not linked to the same booking — refusing to touch, please check manually.");
    process.exit(1);
  }
  if (svcTx.gstin === roomTx.gstin && svcTx.companyName === roomTx.companyName) {
    console.log("Already in sync — no-op.");
    process.exit(0);
  }
  if (svcTx.einvoiceStatus === "generated") {
    console.log("Other Services bill already has an e-invoice generated — refusing to overwrite its GST, please check manually.");
    process.exit(1);
  }

  svcTx.gstin             = roomTx.gstin;
  svcTx.companyName       = roomTx.companyName;
  svcTx.billingAddress    = roomTx.billingAddress;
  svcTx.billingState      = roomTx.billingState;
  svcTx.billingStateCode  = roomTx.billingStateCode;
  svcTx.billingPincode    = roomTx.billingPincode;
  await svcTx.save();

  console.log(`Synced GST/company details from ${ROOM_BILL_NO} onto ${SVC_BILL_NO}:`, {
    companyName: svcTx.companyName, gstin: svcTx.gstin, billingAddress: svcTx.billingAddress,
    billingState: svcTx.billingState, billingStateCode: svcTx.billingStateCode, billingPincode: svcTx.billingPincode,
  });
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
