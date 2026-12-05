// Throwaway diagnostic — show the GST e-invoice (IRN) record for SLGMIS/26/503 (Other Services /
// HotelWalkInTransaction), including the decoded signed-invoice JSON actually sent to/returned by
// the government (NIC), so the real DocDt can be read off instead of assumed. Delete after use
// (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGMIS/26/503";

function decodeJwtPayload(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  try {
    const payload = token.split(".")[1];
    const json = Buffer.from(payload, "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");
  const EinvoiceRecord = conn.model("EinvoiceRecords");

  const tx = await HotelWalkInTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] })
    .select("_id billNo einvoiceStatus irn einvoiceAckNo einvoiceAckDate businessDate paidAt settledAt")
    .lean();
  if (!tx) {
    console.log(`${BILL_NO}: NOT FOUND`);
    process.exit(0);
  }
  console.log(`${BILL_NO} (HotelWalkInTransaction ${tx._id}):`);
  console.log({
    einvoiceStatus: tx.einvoiceStatus,
    irn: tx.irn,
    einvoiceAckNo: tx.einvoiceAckNo,
    einvoiceAckDate: tx.einvoiceAckDate,
    businessDate: tx.businessDate,
    paidAt: tx.paidAt,
    settledAt: tx.settledAt,
  });

  const records = await EinvoiceRecord.find({ module: "hotelOtherServices", sourceId: tx._id })
    .sort({ generatedAt: -1 })
    .lean();
  if (!records.length) {
    console.log("No EinvoiceRecord found for this bill.");
    process.exit(0);
  }
  records.forEach((r) => {
    console.log(`-- EinvoiceRecord ${r._id} --`);
    console.log({
      status: r.status, environment: r.environment, irn: r.irn,
      ackNo: r.ackNo, ackDate: r.ackDate, generatedAt: r.generatedAt,
    });
    const decoded = decodeJwtPayload(r.signedInvoice);
    if (decoded) {
      console.log("Decoded signedInvoice JSON (sent to govt) — DocDtls:", decoded?.DocDtls);
      console.log(JSON.stringify(decoded, null, 2));
    } else {
      console.log("signedInvoice not decodable or absent.");
    }
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
