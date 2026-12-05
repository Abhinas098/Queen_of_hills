# ServeOps Restaurant — Mobile Feature Gaps

Only features that are **not** complete on mobile. Everything else is in [MOBILE_FEATURE_AUDIT.md](MOBILE_FEATURE_AUDIT.md).
Format per gap: **What exists on Web → Why Mobile cannot currently complete it → Backend/API change → Flutter change → Dependencies → Suggested approach → Blocker type.**

Priority key: **P1** = affects money/legal output or daily service, **P2** = frequent convenience, **P3** = rare / admin.

---

## 1. Printing (KOT, bills, reprint, split bills, print-agent test) — P1

- **Web:** Print KOT, Final Bill, Estimate, White/NC bill, reprint from Billing Register, "Print all split bills". Sent through the shop's local print agent (`printAgentUrl` + key) or RawBT; server builds ESC/POS (`/reports/print-receipt`, `/reports/print-receipt-buffer`, `utils/buildEscposBuffer.js`).
- **Mobile now:** Settings stores the agent URL/key only. No print action exists anywhere.
- **Why not done:** A phone cannot reach a LAN print agent reliably, and thermal printing from Android needs a platform integration that cannot be exercised or verified from this environment.
- **Backend:** None required — `print-receipt-buffer` already returns an ESC/POS buffer. For agent printing a reachable agent URL (or a cloud relay) is needed.
- **Flutter:** Add a `PrintService` that (a) calls `print-receipt-buffer`, (b) hands the bytes to RawBT via an Android intent (web already supports `printMethod: 'rawbt'`), or POSTs to the agent when on the same LAN. Add "Print KOT / Print bill / Reprint" actions to the table order screen and Billing Register.
- **Dependencies:** `printConfig.printMethod`, `printerName`, Billing Register reprint (needs the bill's item rows — already in register rows).
- **Blocker:** *Integration / Flutter limitation* (device-level printing). Not a backend gap.

## 2. E-invoice generate / cancel — P2

- **Web:** Generate IRN/QR and cancel from the Billing Register when `printConfig.einvoiceEnabled` (`POST /pos/transactions/:id/einvoice`, `/einvoice/cancel`).
- **Mobile now:** Absent.
- **Why not done:** Compliance-sensitive (NIC credentials, GSTIN/state/pincode preconditions, post-print lockdown rules). I did not want to ship it unverified; no sandbox credentials were exercised here.
- **Backend:** None.
- **Flutter:** Row action on register cards gated by `einvoiceEnabled`; show server validation errors verbatim; hide when the bill is `finalBillPrinted` and the user isn't company admin (web rule).
- **Dependencies:** Billing Register (done), `einvoiceStatus/irn` fields (already in register rows).
- **Blocker:** *Business logic / needs sandbox verification*, not technical.

## 3. Payment-dialog features: NC, White Bill, Staff discount, per-item discount, cash-change, Post to Room — P1/P2

- **Web:** `ProcessPaymentDialog.jsx` — Non-Chargeable close (`ncEnabled`), White Bill (`whiteBillEnabled`), staff discount % (`staffDiscountEnabled`), per-line discounts, cash received/change, Post to Room with hotel booking picker.
- **Mobile now:** One overall discount (₹/%), method list matching web, tax/service charge, per-bill split methods. These other features are absent (and correctly hidden — absent, not disabled).
- **Backend:** NC/White/staff/per-item are already supported by `checkoutOrder`. Post to Room needs `GET` checked-in bookings (`/hotel/...`) and the hotel module.
- **Flutter:** Extend `payment_sheet` + `bill_calc` (per-line discounts feed `adjustedRows` exactly like web); add NC/White buttons gated on the flags; add a hotel-booking picker only when `modules` contains `hotel`.
- **Dependencies:** tenant flags in `printConfig` (already loaded after login).
- **Blocker:** *Scope* for NC/White/staff/per-item (buildable now); *Data model/Integration* for Post to Room (hotel module not in this app).

## 4. Portion control, item code, UOM, short names, rate options per item — P2

- **Web:** Menu item dialog sections gated by `portionControlEnabled`, `itemCodeEnabled`, `itemUomEnabled`, `kotShortNameEnabled`, `rateOptionsEnabled` (recipe/ingredients, item code lookup in the KOT search, UOM conversions, per-item rate options).
- **Mobile now:** Item CRUD for name/category/price/diet/prep/HSN/unit/station; Rates **tab** appears only when enabled but items cannot be given rate options, and KOT search does not use item codes.
- **Backend:** None (fields exist on `MenuItem`).
- **Flutter:** Conditional sections in the item editor; rate picker in the order cart when an item has `rateOptions`; item-code match in the menu search.
- **Blocker:** *Scope* (large form).

## 5. Image upload (menu images, cheque photo) — P3

- **Web:** `POST /images/upload` (menu images), `POST /pos/upload-cheque`.
- **Mobile now:** Menu images display; no upload. (Cheque is not a restaurant payment method on web checkout either; the endpoint is used by settle/edit flows.)
- **Backend:** None.
- **Flutter:** Re-add `image_picker` (removed because unused), `FormData` upload through `ApiClient`, show progress/errors.
- **Blocker:** *Scope*.

## 6. Table operations not built — P2

- **Web:** Delete **Area** (`DeleteAreaDialog`), transfer a **single item** between tables (`TransferItemDialog`), Edit-KOT dialog (`EditKotDialog`/`KotItemsEditor`), Print KOT.
- **Mobile now:** Transfer whole order, merge, reserve, clear, bill-printed, cancel KOT/item, edit via cart reload.
- **Backend:** None (`PUT /orders/:id` supports item moves).
- **Flutter:** Item-level transfer sheet (select items + target table), area delete (confirm + free tables only), dedicated KOT edit screen.
- **Blocker:** *Scope*.

## 7. Dashboard extras — P3

- **Web:** Heat-map, cancelled-items modal, reservations modal, NC/void/pending panels on the dashboard, `ClassicDashboard` layout, per-order-type sale split.
- **Mobile now:** Range filter, KPIs, trend, top dishes, collections, sales by category, live pulse.
- **Backend:** None (`byOrderType`, `byOrderTypeCategory` are already returned).
- **Flutter:** Additional cards/drill-downs.
- **Blocker:** *Scope*.

## 8. Reports: export and Billing Register depth — P3

- **Web:** Excel export on every report; Billing Register full edit dialog (guest/GST/state/pincode/bill date/payment re-tag), reprint, retag-room, e-invoice.
- **Mobile now:** Date range + search, settle pay-later, void with reason, edit-intent hook.
- **Backend:** None.
- **Flutter:** Share-sheet CSV export; full edit form against `PATCH /pos/transactions/:id/edit-info` (mind the post-print lockdown: only payment fields stay editable for non-admins).
- **Blocker:** *Scope*; reprint depends on gap #1.

## 9. Pagination of large lists — P2

- **Web/server:** Report endpoints (`billing-register`, `kot-register`, …) return every row in the date range; there is no `page/limit` parameter on them.
- **Mobile now:** Server-side date filtering and client-side search only. A very wide range loads everything.
- **Backend:** Add `page`/`limit`/`sort` (or cursor) to the heavy report endpoints and return a total count.
- **Flutter:** Infinite scroll with `ListView.builder` + debounced server search once the contract exists.
- **Blocker:** **Backend API missing.** I did not invent a client-only pagination that would still download everything.

## 10. Token refresh — P3

- **Server:** Issues a 30-day JWT and has no refresh endpoint (`authRoutes` has none).
- **Mobile now:** On 401 the session is cleared and the user signs in again; the login screen explains why.
- **Backend:** Optional `POST /auth/refresh`.
- **Blocker:** *Backend*, low impact.

## 11. Full end-to-end checkout verification — verification gap, not a feature gap

- The transactional end of `POST /pos/checkout` could not be exercised on the available machine (standalone MongoDB; `mongod` second instance blocked by an Application Control policy). The bill record, tax, discount and service charge were verified (see audit §3.2).
- **To close:** run `server/enable-local-replicaset.bat` as administrator (single-node replica set) or point the backend at a replica-set database, then run the checklist in `mobile/README.md` (Verify).

## 12. Server-side defects found (for the web/backend owner, not changed)

1. `posController.js` (~lines 322, 1298, 1504) uses `req.tenant.tenantId` unguarded → checkout 500s when `MULTI_TENANT=false`.
2. `/auth/login` returns a slim payload (no permissions, 23-key `printConfig`) while `/auth/me` returns the real one. Consider returning the `/me` shape from login so every client doesn't need the extra call.
3. `getItemTaxConfig` (server print path) taxes a bar item as VAT only when `vatRegistered` and a non-bar item as GST only when `gstRegistered`, whereas the web payment dialog taxes **the whole bill 10%** for a VAT-only tenant. Mobile mirrors the dialog (it is what records the billed amount). The two should be reconciled.
4. Web `TakeAwayDashboard.jsx` sums `b.grandTotal`, a field the register rows do not contain (they use `amount`), so its revenue total may show 0.
5. Unknown fields sent to master endpoints are silently dropped (Mongoose strict mode) — consider returning a 400 for unknown keys.
