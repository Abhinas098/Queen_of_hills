// Shared GST e-invoice (IRN) payload builder (2026-08-23, agent.md) — the ONE place that knows the
// NIC "Generate IRN" JSON contract (TranDtls/DocDtls/SellerDtls/BuyerDtls/ItemList/ValDtls). Each
// module (Restaurant/Hotel/Banquet) builds its own normalized `NormalizedInvoice` shape from data
// it already has, then calls `buildGenerateIrnPayload()` here — so the three modules never
// duplicate the NIC JSON shape three times, only their own item-list computation.
//
// Deliberately does NOT cover ShipDtls/DispDtls/ExpDtls/EwbDtls/PayDtls/RefDtls/AddlDocDtls — all
// optional per the NIC schema and not applicable to a same-location restaurant/hotel/banquet
// service invoice (no separate dispatch/shipping address, no export, no e-way bill in this phase).
//
// NormalizedInvoice shape (what every caller must produce):
// {
//   seller: { gstin, legalName, tradeName, address, city, pincode, stateCode, phone, email },
//   buyer:  { gstin, legalName, address, city, pincode, stateCode, phone, email },
//   docNo, docDate,           // docDate as a JS Date or "YYYY-MM-DD"
//   items: [{ description, hsnCode, isService, qty, unit, unitPrice, totalAmount, discount,
//              taxableValue, gstRate, cgstAmount, sgstAmount, igstAmount, totalItemValue }],
//   totals: { taxableValue, cgstValue, sgstValue, igstValue, totalInvoiceValue, roundOff },
//     (roundOff, 2026-09-11, agent.md bug fix — optional; the gap between the per-item tax sum
//     and totalInvoiceValue, sent as NIC's own RndOffAmt so TotInvVal = AssVal+taxes+RndOffAmt
//     reconciles to what was actually invoiced/collected, not just the raw per-item sum)
// }

const DOC_NO_MAX_LEN = 16;

class EinvoiceValidationError extends Error {}

function toNicDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new EinvoiceValidationError(`Invalid invoice date: ${date}`);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function round2(n) {
  return +(Number(n) || 0).toFixed(2);
}

function validateParty(party, label) {
  const required = ["gstin", "legalName", "address", "city", "pincode", "stateCode"];
  const missing = required.filter((k) => !String(party?.[k] || "").trim());
  if (missing.length) {
    throw new EinvoiceValidationError(`${label} is missing required field(s) for e-invoice: ${missing.join(", ")}`);
  }
}

function buildPartyBlock(party, { pos } = {}) {
  const block = {
    Gstin: party.gstin.trim().toUpperCase(),
    LglNm: party.legalName.trim(),
    Addr1: party.address.trim(),
    Loc: party.city.trim(),
    Pin: Number(party.pincode),
    Stcd: String(party.stateCode).padStart(2, "0"),
  };
  if (party.tradeName) block.TrdNm = party.tradeName.trim();
  if (party.phone) block.Ph = String(party.phone).trim();
  if (party.email) block.Em = String(party.email).trim();
  if (pos) block.Pos = pos;
  return block;
}

function buildItemList(items) {
  if (!Array.isArray(items) || !items.length) {
    throw new EinvoiceValidationError("At least one billed item is required for e-invoice");
  }
  return items.map((item, idx) => {
    if (!String(item.hsnCode || "").trim()) {
      throw new EinvoiceValidationError(
        `"${item.description || `Item ${idx + 1}`}" has no HSN/SAC code set — add one before generating the e-invoice.`
      );
    }
    const totItemVal = round2(item.totalItemValue);
    return {
      SlNo: String(idx + 1),
      IsServc: item.isService ? "Y" : "N",
      PrdDesc: String(item.description || "Item").slice(0, 300),
      HsnCd: String(item.hsnCode).trim(),
      Qty: Number(item.qty) || 1,
      Unit: item.unit || "OTH",
      UnitPrice: round2(item.unitPrice),
      TotAmt: round2(item.totalAmount),
      Discount: round2(item.discount || 0),
      AssAmt: round2(item.taxableValue),
      GstRt: round2(item.gstRate),
      CgstAmt: round2(item.cgstAmount || 0),
      SgstAmt: round2(item.sgstAmount || 0),
      IgstAmt: round2(item.igstAmount || 0),
      TotItemVal: totItemVal,
    };
  });
}

// Reverse-charge/e-commerce fields hardcoded to the common domestic B2B case (no reverse charge).
//
// Place of supply (BuyerDtls.Pos) is deliberately the SELLER's own state code, NOT the buyer's
// registered state — this is a GST law specific to location-based services, not a generic
// invoice default. Restaurant/catering (Sec 12(2)), hotel accommodation (Sec 12(3)), and banquet/
// event services under the IGST Act all fix place of supply at "where the service is actually
// performed," which is always the seller's own location for these three modules — never the
// buyer's billing address. This is also why every item on these bills is CGST+SGST, never IGST
// (see restaurantBillItems.js's getItemTaxConfig and hotelGst.js): the supply is always intra-
// state relative to the seller, regardless of where the buyer's company is registered.
function buildGenerateIrnPayload(invoice) {
  validateParty(invoice?.seller, "Seller");
  validateParty(invoice?.buyer, "Buyer");

  const docNo = String(invoice.docNo || "").trim();
  if (!docNo) throw new EinvoiceValidationError("Invoice/bill number is required");
  if (docNo.length > DOC_NO_MAX_LEN) {
    throw new EinvoiceValidationError(
      `Invoice number "${docNo}" is ${docNo.length} characters — NIC allows a maximum of ${DOC_NO_MAX_LEN}. Shorten the tenant's bill-number prefix.`
    );
  }

  const items = buildItemList(invoice.items);
  const t = invoice.totals || {};
  const sellerStateCode = String(invoice.seller.stateCode).padStart(2, "0");

  return {
    Version: "1.1",
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N", IgstOnIntra: "N" },
    DocDtls: { Typ: "INV", No: docNo, Dt: toNicDate(invoice.docDate) },
    SellerDtls: buildPartyBlock(invoice.seller),
    BuyerDtls: buildPartyBlock(invoice.buyer, { pos: sellerStateCode }),
    ItemList: items,
    ValDtls: {
      AssVal: round2(t.taxableValue),
      CgstVal: round2(t.cgstValue),
      SgstVal: round2(t.sgstValue),
      IgstVal: round2(t.igstValue),
      // RndOffAmt (2026-09-11, agent.md bug fix) — was never sent at all, so TotInvVal silently
      // reported the raw per-item sum instead of what was actually invoiced/collected. Omitted
      // entirely (not zeroed) when a caller doesn't supply one, agent.md §8.
      ...(t.roundOff != null && { RndOffAmt: round2(t.roundOff) }),
      TotInvVal: round2(t.totalInvoiceValue),
    },
  };
}

// Sandbox-only convenience (2026-08-23) — Whitebooks/NIC's shared sandbox test seller GSTIN
// (29AAGCB1286Q000, the one every tenant's einvoiceConfig.sandbox.gstin is set to during testing —
// sandbox/production split into independent credential sets 2026-09-07) has a
// FIXED registered address in NIC's own sample data (Bengaluru/Karnataka/560001 — see the sample
// payload in the client's Postman collection). A real tenant's own printConfig address (e.g.
// Siliguri, West Bengal) mismatches that registered state and gets rejected — confirmed live:
// "[3039] Pincode -735132 of Seller does not belong to his/her State - 29". Production is
// unaffected: once a tenant configures real production credentials tied to their OWN GSTIN,
// printConfig.* IS their real, internally-consistent registered address.
const SANDBOX_SELLER_ADDRESS = { address: "5th Block, Kuvempu Layout", city: "Bengaluru", pincode: "560001" };

function resolveSellerAddress(environment, print) {
  if (environment === "production") {
    return { address: print.address, city: print.city, pincode: print.pin };
  }
  return SANDBOX_SELLER_ADDRESS;
}

module.exports = { buildGenerateIrnPayload, EinvoiceValidationError, DOC_NO_MAX_LEN, resolveSellerAddress };
