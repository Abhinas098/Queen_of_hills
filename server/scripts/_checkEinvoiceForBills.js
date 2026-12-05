// Throwaway diagnostic — show the GST e-invoice (IRN) record(s) for SLGRES/26/3995 and
// SLGRES/26/4004, including the decoded signed-invoice JSON actually sent to/returned by the
// government (NIC). Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NOS = ["SLGRES/26/3995", "SLGRES/26/4004"];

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
  const PosTransaction = conn.model("PosTransactions");
  const EinvoiceRecord = conn.model("EinvoiceRecords");

  for (const billNo of BILL_NOS) {
    const tx = await PosTransaction.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] })
      .select("_id billNo einvoiceStatus irn einvoiceAckNo einvoiceAckDate businessDate paidAt")
      .lean();
    if (!tx) {
      console.log(`\n${billNo}: PosTransaction NOT FOUND`);
      continue;
    }
    console.log(`\n${billNo} (PosTransaction ${tx._id}):`);
    console.log({
      einvoiceStatus: tx.einvoiceStatus,
      irn: tx.irn,
      einvoiceAckNo: tx.einvoiceAckNo,
      einvoiceAckDate: tx.einvoiceAckDate,
      businessDate: tx.businessDate,
      paidAt: tx.paidAt,
    });

    const records = await EinvoiceRecord.find({ module: "restaurant", sourceId: tx._id })
      .sort({ generatedAt: -1 })
      .lean();
    if (!records.length) {
      console.log("No EinvoiceRecord found for this bill.");
      continue;
    }
    records.forEach((r) => {
      console.log(`-- EinvoiceRecord ${r._id} --`);
      console.log({
        status: r.status, environment: r.environment, irn: r.irn,
        ackNo: r.ackNo, ackDate: r.ackDate, generatedAt: r.generatedAt,
        errorMessage: r.errorMessage, cancelReason: r.cancelReason, cancelledAt: r.cancelledAt,
      });
      const decoded = decodeJwtPayload(r.signedInvoice);
      if (decoded) {
        console.log("Decoded signedInvoice JSON (sent to govt):");
        console.log(JSON.stringify(decoded, null, 2));
      } else if (r.signedInvoice) {
        console.log("signedInvoice present but not a JWT (couldn't decode) — length:", r.signedInvoice.length);
      } else {
        console.log("No signedInvoice stored on this record.");
      }
    });
  }

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
