# 06 · Pending Work & How to Handle It on Mobile

Everything that **exists on web but is not yet in the mobile app**, with the recommended mobile-first way to build it.
When an item is finished, **move it into its module file (01–05)** and delete it here.

Priority: **P1** money / legal / daily service · **P2** frequent convenience · **P3** rare / admin.
Effort: **S** ≤ 1 day · **M** a few days · **L** a week+.

## Quick board (updated 2026-10-01 — web-parity pass)

| # | Item | State |
|---|---|---|
| 1 | Printing (KOT, final bill, estimate) | 🟡 **Built** (agent → RawBT → server → preview), not hardware-verified. **Still pending:** Billing Register reprint, Orders board "Print Receipt" |
| 2 | Non-Chargeable, White Bill, staff & per-item discount, cash change | 🟡 **Built** in the payment sheet |
| 3 | Post to Room | 🟡 Built (checked-in guest picker, hotel module only) |
| 4 | E-invoice generate / cancel | 🟡 **Built** in Billing Register |
| 5 | Full bill edit & reprint from register | ⏳ Pending (repo has `retagRoom`; no UI) |
| 6 | Pagination | ⏳ Needs backend |
| 7 | Menu advanced fields | 🟡 Built: short name, item code, UOM, rate options, sub-category, prep time, station. ⏳ Portion-control recipe, UOM conversions |
| 8 | Single-item transfer, Delete Area, Edit KOT | 🟡 Built |
| 9 | Export (CSV/Excel/PDF) | ⏳ Pending |
| 10 | Image upload (menu, cheque) | ⏳ Pending (re-add `image_picker`, `POST /images/upload`) |
| 11 | Dashboard extras (heat-map, modals) | ⚠️ Web labels + some extras done; heat-map pending |
| 12 | Split bill: service charge, per-leg refs | ⏳ Needs backend |
| 13 | Token refresh, pinning | ⏳ Optional |

Items marked 🟡 were implemented to the web workflow but **not click-tested**; sections 1–5, 7, 8 below stay as the design notes — delete a section only after the feature is verified and documented in its module file.

---

## 1. Printing — P1

- **Web:** Print KOT, Final bill, Estimate, White/NC bill, reprint from register, print-all-splits. Via a local print agent (URL + key) or RawBT; server builds ESC/POS.
- **Why not on mobile yet:** a phone can't reliably reach a shop LAN agent, and device printing needs platform integration that must be tested on real hardware.
- **How to handle nicely on mobile:**
  1. One `PrintService` with three strategies chosen from `printConfig.printMethod`: **RawBT** (Android intent with the ESC/POS bytes from `GET /reports/print-receipt-buffer`), **Agent** (POST when on the same Wi-Fi), **Share/PDF** fallback (system share sheet) so a bill can always be sent to WhatsApp/another device.
  2. Put "Print" as the **primary action on the success screen** after payment, and as a secondary action on the order card (KOT) and register card (reprint).
  3. If no printer is configured, show a one-line hint with a link to Settings — never a dead button.
  4. Print failures show the reason + Retry (same pattern as KOT retry).
- **Depends on:** register rows (already carry items), `printConfig`.
- **Blocker:** device integration, hardware test.

## 2. Non-Chargeable, White Bill, staff discount, per-item discount, cash change — P1/P2

- **Web:** `ProcessPaymentDialog` — NC close (`ncEnabled`), White Bill (`whiteBillEnabled`), staff discount % (`staffDiscountEnabled`), per-line discounts, cash received → change.
- **How to handle nicely:** keep the current compact sheet; add
  - a **"More options" expander** (only shows options the tenant has enabled — absent otherwise),
  - per-item discount as a **swipe/long-press on a bill line** that opens a small ₹/% sheet,
  - a **cash-received keypad** with quick-amount chips (₹100/200/500/exact) that shows change live.
- **Where to code:** extend `core/billing/bill_calc.dart` first (per-line discounts feed the same `adjustedRows` math as web), add tests, then the UI.
- **Backend:** already supported by `checkoutOrder`.

## 3. Post to Room / room service — P2

- **Web:** pick a checked-in hotel guest, bill is deferred to the room folio (`postToRoom`, `hotelBookingId`, `roomPostAmount`); room-service panel.
- **Why not yet:** needs the hotel module's booking list in a restaurant-only app. The method is **deliberately absent** today (offering it without a booking would record a paid bill with no folio).
- **How to handle:** show the option only when `modules` contains `hotel`; a **searchable room picker** (room no. / guest name) in a bottom sheet; confirm sheet showing guest, room and amount; then reuse the existing checkout.

## 4. E-invoice — P2

- **Web:** generate IRN/QR and cancel from the register when `einvoiceEnabled`.
- **How to handle:** register-card action gated on the flag and on bill state; show the server's validation text verbatim (missing GSTIN/state/pincode); success shows IRN with copy; honour the post-print lockdown (only admin after final print).
- **Risk:** compliance — verify on the sandbox before release.

## 5. Full bill edit & reprint from register — P2

- **Web:** edit guest/GST/state/pincode/bill date/payment re-tag; reprint.
- **How to handle:** "Edit bill" bottom sheet with the same fields; non-admins may only change payment fields after final print (server rule `POS_RESETTLE_FIELDS`) — hide the rest instead of disabling.

## 6. Pagination — P2 (**backend needed**)

- **Web/server today:** report endpoints return every row in the date range; no `page/limit`.
- **Why not on mobile:** client-side paging would still download everything — not a real fix.
- **How to handle:** ask backend for `page`, `limit`, `sort`, and a `total` count on `billing-register`, `kot-register`, `category-sale`; then use infinite scroll (`ListView.builder`) + debounced server-side search. Until then keep date-range filtering and warn when the range is large (> 31 days).

## 7. Menu advanced fields — P2

- **Web (tenant switches):** portion-control recipe (`portionControlEnabled`), item code (`itemCodeEnabled`), UOM + conversions (`itemUomEnabled`), KOT short name (`kotShortNameEnabled`), rate options per item (`rateOptionsEnabled`).
- **How to handle:** one **sectioned item editor** (Basics · Pricing · Kitchen · Advanced). Advanced sections appear only for tenants with the switch. Order screen: if an item has `rateOptions`, tapping it opens a rate picker sheet; menu search also matches item code.

## 8. Floor operations — P2

- **Single-item transfer:** from a line's overflow menu → choose target table → confirm. Uses `PUT /orders/:id` on both orders.
- **Delete Area:** from the area chip's long-press → confirm sheet listing the tables; allowed only when all are free.
- **Edit-KOT screen:** dedicated screen listing KOT lines with quantity steppers/cancel; shows "already sent" vs "new".

## 9. Export — P3

- **How to handle:** a share button on each report → build CSV on device → system share sheet (email, WhatsApp, Drive). PDF later. Keep column order identical to the web export.

## 10. Image upload — P3

- **How to handle:** re-add `image_picker`; camera/gallery sheet; compress before upload; `POST /images/upload` (multipart) with progress and retry; show thumbnail immediately. Cheque photo (`/pos/upload-cheque`) only in the settle/edit flows that use it.

## 11. Dashboard extras — P3

Heat-map → compact "busiest hours" bar chart; cancelled-items / reservations / NC / void → tappable cards that open the existing report screens pre-filtered for the selected range; order-type split → one more card from `byOrderType`; Classic layout → not needed on mobile (🚫 unless requested).

## 12. Split bill extras — P3 (**backend needed**)

`split-checkout` has no service-charge field, so the app excludes it for split bills and shows no service-charge row. Ask backend to accept `serviceCharge` (and per-leg UPI/card references) per bill, then add the rows.

## 13. Foundation — P3

- Token refresh: server issues a 30-day token and has no refresh endpoint → on 401 the user signs in again (clear message). Optional backend `POST /auth/refresh`.
- Remove `usesCleartextTraffic` and consider certificate pinning for the store release.

---

## Verification still open

- **Full checkout completion** can't be tested on a standalone MongoDB (transactions need a replica set). Run `server/enable-local-replicaset.bat` as administrator (or use a replica-set DB), then check: pay a table → order closes, table clears, KOT removed, bill appears in the register.
- **Click-test every screen** on a phone-width browser (320–400 px) and one real Android device: dashboard range filter, payment sheet (GST tenant), split bill, takeaway bills, masters forms, allotment edit, table form.
- **Android build:** needs Windows *Developer Mode* (symlinks) and the Android SDK.

## Backend notes (found while testing — owner: web/server team; not changed from mobile)

1. `posController` uses `req.tenant.tenantId` without `?.` → checkout 500s when `MULTI_TENANT=false`.
2. `/auth/login` is slim (no permissions, 23-key `printConfig`); `/auth/me` is complete (55 keys). Returning the `/me` shape from login would save every client a call.
3. Tax tables differ: server print path (`getItemTaxConfig`) taxes bar items as VAT only if `vatRegistered` and others as GST only if `gstRegistered`, while the web payment dialog taxes the **whole bill 10%** for a VAT-only tenant. Mobile mirrors the dialog.
4. Web `TakeAwayDashboard.jsx` sums `grandTotal`, which register rows don't contain (they use `amount`), so its revenue total may show 0.
5. Unknown fields sent to master endpoints are silently dropped; a 400 would catch client mistakes early.
