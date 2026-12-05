// Standalone Whitebooks sandbox smoke test (2026-08-23) — run this BEFORE wiring e-invoice into
// any controller/UI. Purpose: confirm our assumptions about Whitebooks' actual response shape
// (server/utils/einvoiceProviders/whitebooks.js's normalize functions were written from the
// client's Postman collection, which only documents request shapes — every response example in
// it, success included, has an empty body). This script hits the REAL sandbox and prints the raw
// JSON at every step so we can fix the normalizer against real data instead of guessing.
//
// Usage:
//   node server/scripts/testEinvoiceSandbox.js
//
// Reads credentials from server/.env (EINVOICE_* keys) — never commit real credentials.
require("dotenv").config();

const whitebooks = require("../utils/einvoiceProviders/whitebooks");
const { buildGenerateIrnPayload } = require("../utils/einvoiceBuilder");

const credentials = {
  environment: "sandbox",
  clientId: process.env.EINVOICE_CLIENT_ID || "",
  clientSecret: process.env.EINVOICE_CLIENT_SECRET || "",
  username: process.env.EINVOICE_USERNAME || "",
  password: process.env.EINVOICE_PASSWORD || "",
  gstin: process.env.EINVOICE_GSTIN || "",
  email: process.env.EINVOICE_EMAIL || "",
  ipAddress: process.env.EINVOICE_IP_ADDRESS || "",
};

function randomDocNo() {
  // Keep it short and unique per run — the sandbox rejects a doc number reused with an already-
  // active IRN, so a fixed constant here would only work once.
  return `TEST${Date.now() % 100000000}`;
}

// A minimal but complete NormalizedInvoice, standing in for what Restaurant/Hotel/Banquet will
// eventually build from a real bill. Numbers are made up but internally consistent (taxable value
// + GST = item total; item totals sum to invoice total) — NIC validates the arithmetic.
function sampleInvoice() {
  const taxableValue = 1000;
  const gstRate = 5;
  const cgst = +(taxableValue * (gstRate / 2) / 100).toFixed(2);
  const sgst = cgst;
  return {
    seller: {
      gstin: credentials.gstin,
      legalName: "Test Seller Pvt Ltd",
      tradeName: "Test Seller",
      address: "5th Block, Test Layout",
      city: "Bengaluru",
      pincode: "560001",
      stateCode: credentials.gstin.slice(0, 2) || "29",
      phone: "9000000000",
      email: credentials.email,
    },
    buyer: {
      // NIC's own documented sample buyer GSTIN (from the Postman collection's Generate IRN
      // example) — deliberately different from the seller GSTIN above. Whitebooks/NIC rejects a
      // self-billed invoice (error 2211: "Supplier and recipient GSTIN should not be the same"),
      // confirmed on the first real sandbox run of this script.
      gstin: "29AWGPV7107B1Z1",
      legalName: "Test Buyer Pvt Ltd",
      address: "7th Block, Test Layout",
      city: "Bengaluru",
      pincode: "560004",
      stateCode: "29AWGPV7107B1Z1".slice(0, 2),
      phone: "9000000000",
      email: credentials.email,
    },
    docNo: randomDocNo(),
    docDate: new Date(),
    items: [
      {
        description: "Test Item",
        hsnCode: "996311",
        isService: true,
        qty: 1,
        unit: "OTH",
        unitPrice: taxableValue,
        totalAmount: taxableValue,
        discount: 0,
        taxableValue,
        gstRate,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: 0,
        totalItemValue: taxableValue + cgst + sgst,
      },
    ],
    totals: {
      taxableValue,
      cgstValue: cgst,
      sgstValue: sgst,
      igstValue: 0,
      totalInvoiceValue: taxableValue + cgst + sgst,
    },
  };
}

async function main() {
  const missing = Object.entries(credentials).filter(([k, v]) => k !== "environment" && !v).map(([k]) => k);
  if (missing.length) {
    console.error(`Missing env var(s) for: ${missing.join(", ")}. Set them in server/.env first.`);
    process.exit(1);
  }

  console.log("\n=== Step 1: authenticate ===");
  let token;
  try {
    token = await whitebooks.authenticate(credentials);
    console.log("OK — token acquired:", token.slice(0, 12) + "…");
  } catch (err) {
    console.error("FAILED:", err.message);
    process.exit(1);
  }

  console.log("\n=== Step 2: build payload from our shared builder ===");
  const invoice = sampleInvoice();
  let payload;
  try {
    payload = buildGenerateIrnPayload(invoice);
    console.log(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error("Builder rejected the sample invoice:", err.message);
    process.exit(1);
  }

  console.log("\n=== Step 3: generate IRN ===");
  try {
    const result = await whitebooks.generateIRN(payload, credentials);
    console.log("Normalized result:", result);
    if (!result.irn) {
      console.warn(
        "\n⚠ No IRN came back after normalization — check the raw `raw` field above against\n" +
          "  normalizeGenerateResponse() in server/utils/einvoiceProviders/whitebooks.js and fix the\n" +
          "  field names there to match what Whitebooks actually returned."
      );
    } else {
      console.log(`\n✔ IRN generated: ${result.irn} (Ack #${result.ackNo}, ${result.ackDate})`);
      console.log("\n=== Step 4 (optional): cancel it, to also verify the cancel path ===");
      const cancelResult = await whitebooks.cancelIRN(result.irn, "1", "Test cancellation", credentials);
      console.log("Cancel result:", cancelResult);
    }
  } catch (err) {
    console.error("FAILED:", err.message);
    process.exit(1);
  }
}

main();
