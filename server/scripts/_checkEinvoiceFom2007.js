// Throwaway diagnostic — show the GST e-invoice (IRN) record for SLGFOM/26/2007, decoded, so the
// real DocDt sent to the government can be read off directly. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/2007";

function decodeJwtPayload(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  try {
    const payload = token.split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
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
  const HotelTransaction = conn.model("HotelTransactions");
  const EinvoiceRecord = conn.model("EinvoiceRecords");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] })
    .select("_id billNo einvoiceStatus irn einvoiceAckNo einvoiceAckDate businessDate paidAt").lean();
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }
  console.log(`${BILL_NO} (${tx._id}):`);
  console.log({
    einvoiceStatus: tx.einvoiceStatus, irn: tx.irn,
    einvoiceAckNo: tx.einvoiceAckNo, einvoiceAckDate: tx.einvoiceAckDate,
    businessDate: tx.businessDate, paidAt: tx.paidAt,
  });

  const records = await EinvoiceRecord.find({ module: "hotel", sourceId: tx._id }).sort({ generatedAt: -1 }).lean();
  if (!records.length) { console.log("No EinvoiceRecord found."); process.exit(0); }
  records.forEach((r) => {
    console.log(`-- EinvoiceRecord ${r._id} --`);
    console.log({ status: r.status, irn: r.irn, ackNo: r.ackNo, ackDate: r.ackDate, generatedAt: r.generatedAt });
    const decoded = decodeJwtPayload(r.signedInvoice);
    console.log(decoded ? { DocDtls: decoded.DocDtls } : "signedInvoice not decodable/absent.");
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
