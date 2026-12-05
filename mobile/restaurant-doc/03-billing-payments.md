# 03 · Billing & Payments

Screens: `payment_sheet.dart`, `BillingRegisterScreen`. Calculator: `lib/core/billing/bill_calc.dart` (12 unit tests).

> This is the most sensitive module (money). Any change needs a unit test in `test/bill_calc_test.dart` and a real-server check.

## 1. Features and actions

| Feature | Status | Notes |
|---|---|---|
| Bill preview | ✅ | Shows **only rows that apply**: Subtotal, Discount, Service charge, VAT, CGST/SGST, Round off, To collect |
| Discount | ✅ | ₹ or %; reason field appears when a discount exists |
| Mandatory discount reason | ✅ | When the tenant switch is on: guest name + phone + reason required (the server enforces it too) |
| GST / VAT / service charge | ✅ | Computed exactly like web, from tenant switches; absent for non-registered tenants |
| Payment methods | ✅ | Cash, Card, UPI, Bank Transfer, BTC (pay later), HO Advance, Split |
| Method details | ✅ | Bank transfer: bank + UTR **required**. UPI: transaction ID (optional). Card: last digits / auth (optional) |
| BTC validation | ✅ | Guest or company name **and** phone required |
| Customer & GST details | ✅ | Name, phone, company, GSTIN (+ auto-fill from GSTIN), billing address |
| Split bill | ⚠️ | 2–6 bills, evenly or by items, **each bill has its own method and its own tax**. No service charge on split (endpoint has none) |
| Table checkout | ✅* | One bill per running order |
| Takeaway / delivery checkout | ✅ | Standalone, no table |
| Billing register | ✅ | Date range, method chips, search, totals, pending vs collected |
| Settle pending (BTC / room-posted) | ✅ | |
| Void bill | ✅ | Reason required; needs `bill-cancel-access` |

\* Verified up to the bill record. The last transactional step needs a replica-set MongoDB to test locally (see `06` → Verification).

## 2. The money rules (do not change without a test)

```
subtotal       = sum of live (non-cancelled) lines
discount       = min(discount, subtotal)
postDisc       = subtotal − discount
serviceCharge  = round2(postDisc × pct / 100)          (only if enabled and pct > 0)
taxBase        = postDisc + serviceCharge
barFraction    = bar-line amount / subtotal            (a line is "bar" if its category contains "bar")
VAT only       : round2(taxBase × 10%)
GST + VAT      : VAT = round2(taxBase × barFraction × 10%) ; GST = round2(taxBase × (1−barFraction) × 5%)
GST only       : GST = round2(taxBase × (1−barFraction) × 5%)  → CGST = GST/2, SGST = rest
grand          = postDisc + serviceCharge + VAT + GST ; rounded to a whole rupee ; roundOff = difference
```

Two checkout contracts — **different on purpose**:

| Endpoint | `subtotal` means | Discount |
|---|---|---|
| `POST /pos/checkout`, `/pos/standalone-checkout` | **Post-discount** subtotal | Server derives it: `raw − subtotal` |
| `POST /pos/split-checkout` (per bill) | **Pre-discount** subtotal | Sent as `discountAmount`; tax per bill |

Sending the pre-discount figure to the single endpoint silently drops the discount (this was a real bug).

## 3. Payload fields sent

`billNo, paymentMethod, subtotal, discountAmount, discountType, discountReason, custName, customerPhone, companyName, gstin, billingAddress` + only when applicable: `taxAmount, serviceCharge, roundOff, bankTransferDetails{bankName,utrId}, upiDetails{transactionId,app}, cardDetails{cardNo,utrId}, splitPayments[{method,amount}]`.

## 4. Billing register (field facts)

Register rows are **not** raw documents: `txId` (id), `amount` (total), `date` (paid time), `receivedBy`, `settlementPending` (amount still owed), `orderItems`, `pax`, `isWhiteBill`.
- **Pending = `settlementPending > 0`** (covers BTC and room-posted bills).
- Rows with `isWhiteBill` are virtual: no Settle/Void is offered.

## 5. API

| Call | Use |
|---|---|
| `GET /pos/next-bill-no` | Bill number (Bar sequence when the table/type is bar) |
| `POST /pos/checkout`, `/split-checkout`, `/standalone-checkout` | Take payment |
| `GET /reports/billing-register` | Register |
| `PATCH /pos/transactions/:id/settle`, `/void` | Settle / void |
| `GET /gst/lookup/:gstin`, `GET /pos/company-lookup` | GSTIN auto-fill |

## 6. Pending here (details in `06`)

Non-Chargeable, White Bill, staff discount, per-item discount, cash-change calculator, Post to Room, printing (estimate / final / reprint), e-invoice, full bill edit, split-bill service charge, per-leg UPI/card references.

## Billing Register — E-Invoice (added 2026-10-01)

| Feature | Status | Notes |
|---|---|---|
| Generate E-Invoice | 🟡 | Only when `einvoiceEnabled` + bill has GSTIN + status `none` + not final-printed + role Super Admin/Admin/Manager. Dialog "Confirm E-Invoice": portal User ID + Password re-entered each time (never stored) |
| Cancel E-Invoice | 🟡 | Only when generated; needs `bill-cancel-access`; reason mandatory |
| IRN line | 🟡 | "E-Invoice generated — IRN …" on the bill card |

Not yet on mobile: full bill edit (guest/GST/state/pincode/date), retag room, reprint from the register (see `06`).
