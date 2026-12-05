// One-off — import the 31 real companies found in Teesta Kolkata's existing bill history
// (Teesta_Companies_List.xlsx, provided by user 2026-11-05) into that tenant's Company Master
// (HotelCompanies), so staff can pick them from the dropdown instead of retyping. Source file had
// 39 rows; excluded here: placeholder/test entries with no real GSTIN ("(No Company / B2C
// Guest)", "X", "XX", "FIT", "H" — these already fall under Party Ledger's TOURIST bucket, same
// as any other no-company bill, so they don't belong in a real Company Master) and 3 GSTINs that
// appeared twice under slightly different name spellings (kept the spelling with more bills
// attached to it, per user's explicit instruction — same GSTIN, one name):
//   19AACCD2090G1ZS: "PUTZMEISTER CONCRETE MACHINES PRIVATE LIMITED" (44 bills) kept over
//     "PUTZMEISTER CONCRETE MACHINES PVT. LTD." (1 bill)
//   19AAACM5008R1Z2: "Mukand Limited" (4 bills) kept over "MUKAND LIMITED" (1 bill)
//   27AAACM5985D1ZC: "MEDISPEC I LTD" (3 bills) kept over "MEDISPEC INDIA LIMITED" (1 bill)
// Teesta Kolkata tenant only. Idempotent — skips any GSTIN (or name, when GSTIN is blank) already
// present, safe to re-run. Keep after use (agent.md §13 — backfill/audit scripts are kept
// permanently, unlike throwaway _tmp_check_* diagnostics).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const COMPANIES = [
  { name: "PUTZMEISTER CONCRETE MACHINES PRIVATE LIMITED", gstin: "19AACCD2090G1ZS" },
  { name: "ALKEM LABORATORIES LTD", gstin: "19AABCA9521E1ZU" },
  { name: "RUIA CHEMICALS PVT.LTD.", gstin: "19AABCR2782G1Z8" },
  { name: "AMMANN INDIA PRIVATE LIMITED", gstin: "19AACCA0194N1ZF" },
  { name: "PASCHIMBANGA UDYOG", gstin: "19BDSPB4092H1Z8" },
  { name: "TRAVELSTACK TECH PRIVATE LIMITED", gstin: "19AAFCC6416Q1Z3" },
  { name: "Alfora Tech Private Limited", gstin: "08ABECA6154D1ZV" },
  { name: "ORCHARD MEDICAL", gstin: "19AADFO7761P1ZF" },
  { name: "JAI BALAJI INDUSTRIES LIMITED", gstin: "19AAACJ7961J1Z3" },
  { name: "ASIAN PAINTS LIMITED", gstin: "19AAACA3622K1ZS" },
  { name: "VMUKTI SOLUTIONS PRIVATE LIMITED", gstin: "24AACCV5584H1Z4" },
  { name: "Mukand Limited", gstin: "19AAACM5008R1Z2" },
  { name: "ACHIEVA SYSTEMS PRIVATE LIMITED", gstin: "36AAZCA4693B1Z9" },
  { name: "ABIS FOODS AND PROTEINS PRIVATE LIMITED", gstin: "19AACCA2881J1ZH" },
  { name: "MEDISPEC I LTD", gstin: "27AAACM5985D1ZC" },
  { name: "Bajaj consumer care Ltd", gstin: "19AACCB8574H1ZB" },
  { name: "EPC Tech Private Limited", gstin: "27AACCE4443J1ZM" },
  { name: "ATC TIRES PVT LTD", gstin: "10AACCN5773A2Z" },
  { name: "TVAM TECHNOLOGIES PRIVATE LIMITED", gstin: "29AAJCT1253E1ZD" },
  { name: "VEDIC PAC SYSTEMS PRIVATE LIMITED", gstin: "27AABCV2194G1Z9" },
  { name: "HARSCO TRACK MACHINES AND SERVICES PRIVATE LIMITED", gstin: "09AADCH4446D1ZQ" },
  { name: "JINDAL STEEL LIMITED", gstin: "22AAACJ7097D1ZQ" },
  { name: "Mtandt Rentals Limited", gstin: "33AAGCM2269J1ZD" },
  { name: "Shadowfax technologies", gstin: "19AAVCS6697K1Z0" },
  { name: "MEGASPARK POWER PRIVATE LIMITED", gstin: "18AAUCM1769K1ZM" },
  { name: "SPANDANA SPHOORTY FINANCIAL LIMITED", gstin: "19AAICS6213N1ZV" },
  { name: "HAVELLS INDIA LIMITED", gstin: "19AAACH0351E1Z2" },
  { name: "SINTO BHARAT MANUFACTURING PRIVATE LIMITED", gstin: "24AARCS3960K1ZT" },
  { name: "S P COMPUTERS", gstin: "07AIFPG2280F1ZL" },
  { name: "SHRIRAM FINANCE LIMITED", gstin: "19AAACS7018R1ZQ" },
  { name: "ATTOMO INDUSTRIES LLP", gstin: "24ABTFA8568M1ZJ" },
];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ $or: [{ name: /teesta/i }, { domain: /teesta/i }, { tenantId: /teesta/i }] }).lean();
  if (!tenant) throw new Error("Teesta tenant not found (searched name/domain/tenantId for 'teesta')");
  console.log(`Target tenant: ${tenant.name} (${tenant.tenantId})`);

  const conn = await getTenantDB(tenant);
  const HotelCompany = conn.model("HotelCompanies");

  let created = 0, skipped = 0;
  for (const c of COMPANIES) {
    const existing = await HotelCompany.findOne({
      $or: [{ gstin: c.gstin }, { name: new RegExp(`^${c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }],
    }).lean();
    if (existing) {
      console.log(`SKIP (already exists): ${c.name} [${c.gstin}] -> matched "${existing.name}"`);
      skipped += 1;
      continue;
    }
    await HotelCompany.create({ name: c.name, gstin: c.gstin });
    console.log(`CREATED: ${c.name} [${c.gstin}]`);
    created += 1;
  }

  console.log(`\nDone. Created ${created}, skipped ${skipped} (already present).`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
