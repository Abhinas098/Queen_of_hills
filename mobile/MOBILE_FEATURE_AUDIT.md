# ServeOps Restaurant — Mobile Feature Audit

Audit date: 2026-10-01. The web Restaurant module (`client/src/views/restaurant`, `client/src/api/restaurant.js`,
`server/controller/*`) is the functional source of truth. Anything not completable on mobile is in
[MOBILE_FEATURE_GAPS.md](MOBILE_FEATURE_GAPS.md).

## 0. How this was audited (and what "verified" means here)

| Evidence | What it proves |
|---|---|
| Endpoint diff, web `api/restaurant.js` vs `restaurant_repository.dart` | Which web calls mobile never makes |
| **Live API runs** against a local multi-tenant backend (tenant `local-demo`) | Real request/response shapes, server validation, what the server stores |
| **Contract tests** (`test/contract_test.dart`, fixtures in `test/fixtures/`) | The app's models parse *real* server responses — IDs, totals, statuses, permissions |
| Unit tests (`bill_calc`, `gating`, `cancel_kot`, `models`) | Business rules ported from the web, route/permission gating, error mapping |
| `flutter analyze` (0 errors, 0 warnings), `flutter test` (74 pass), `flutter build web` | It compiles and the logic holds |

Status legend used below:

- ✅ **Verified** — implemented and checked against the real API and/or by tests.
- 🟡 **Implemented, UI not exercised by me** — compiles, analyzer-clean, data path verified, but I did not drive the screen in a browser or on a device. Treat as "needs a click-through".
- ⚠️ **Partial** — works, but a web sub-feature is missing (listed).
- ❌ **Not implemented** — see GAPS.

**Not verified, stated plainly:**
1. **Final checkout completion.** This machine's local MongoDB is a standalone server (no replica set) and an OS Application Control policy blocks launching a second `mongod`, so the transactional step of `POST /pos/checkout` (order-close + table reset) fails with *"does not support retryable writes"*. What I did verify: the bill record the server creates **before** that step matches the app's calculation exactly (§3.2). Run `server/enable-local-replicaset.bat` as administrator, or point the backend at a replica-set DB, to exercise the full flow.
2. **No screen was driven in a browser/device by me.** Layout/animation/scroll performance claims are therefore not made. The two layout crashes found (§3.5) were found from the debug log of the running app.

## 1. Root causes found and fixed

Every item below was reproduced against the real server or by a failing test before being fixed.

| # | Defect | Effect on users | Root cause | Fix |
|---|---|---|---|---|
| 1 | **Discounts silently dropped** | A discount typed at billing was never recorded: bill saved at full price (₹110 recorded where ₹60 was promised) | Single/standalone checkout expects the **post-discount** `subtotal` (server derives the discount); mobile sent the pre-discount figure | `payment_sheet.dart` `_basePayload` now sends post-discount subtotal. Server record == app calculation (§3.2) |
| 2 | **No GST/VAT/service charge, ever** | Bills for GST/VAT-registered tenants carried no tax; service charge never applied | Web computes tax client-side; mobile never did and ignored every tenant flag | New `core/billing/bill_calc.dart` (formulas copied from `ProcessPaymentDialog.jsx`), 12 unit tests; summary shows only rows that apply (agent.md §8) |
| 3 | **Login payload is not enough** | Non-super-admin users had **no permissions** and every tenant had **no tax flags** until the next app restart | `/auth/login` returns no `accessControl` and a 23-key `printConfig`; `/auth/me` returns the full 55-key profile | `AuthRepository.login` now calls `/auth/me` and fails the sign-in if it cannot |
| 4 | **Every role saw every screen** | A cashier would see Staff/Menu/Reports | `AppUser.fromJson` added **every key of the permission catalog**; the user's real set is `accessControl.allowedKeys` | Use `allowedKeys`; catalog fallback filtered by `allowedRoles`. Verified with a real cashier (`pos, table, order`) |
| 5 | **Tenant module gating absent** | Screens a tenant's plan doesn't include were shown (server then 403'd) | `modules` was stored but never read | `Gate`/`routeGates` in `permissions.dart` mirror the web menu `moduleKey`; used by router, nav, More grid, dashboard quick actions |
| 6 | **Billing Register showed ₹0 and used empty IDs** | Every bill ₹0.00; Settle/Void would call `/pos/transactions//settle` | Register rows use `txId`/`amount`/`date`/`settlementPending`; model read `_id`/`total`/`createdAt` | `PosTransaction.fromJson` reads both shapes; `pending` follows the web definition (`settlementPending > 0`, covers room-posted bills too) |
| 7 | **Dashboard KPIs were zero** | Hero, pending, covers, top dishes all empty/0 | `dashboard-summary` returns `{total:{count,amount}, byCategory, collections}`; code read `netSale/totalSales/covers/kots` | `normalizeDashboardSummary` derives pending/covers/top dishes from the billing register exactly as web `Dashboard.jsx` does; contract-tested |
| 8 | **Cancelled order lines counted** | Cancelled items inflated bill totals and were re-sent as live items on edit | Order items mark cancellation as `status:'cancelled'`; model read a boolean `cancelled` (that exists only on kitchen-ticket items) | `OrderItem.cancelled` honours `status` |
| 9 | **Split bills always recorded as cash** | A UPI/card split leg landed in cash reconciliation | Method hard-coded `'cash'` per leg | Per-bill method picker; per-bill tax; legs sum to the payable total |
| 10 | **Wrong payment methods** | `Room` recorded a bill as paid with no hotel folio; `Cheque` isn't a restaurant method on web; `HO Advance` missing | Method list invented, not copied from web | List = web restaurant list (cash, card, UPI, bank transfer, BTC, HO Advance, split). BTC/bank-transfer validations + detail fields (`bankTransferDetails`, `upiDetails`, `cardDetails`) match the schema |
| 11 | **KOT failure was invisible** | Order saved, kitchen never notified, UI said "KOT fired 🔥" | `catch (_) {}` around `POST /kitchen` | Failure shown with a **Retry** action; the benign "no new items" 400 is not an error; failed order reload shows an error state instead of "No running orders" |
| 12 | **Stale cross-tenant state / header override** | After logout→login as another user, floor/menu/kitchen/cart could show the previous tenant's data; a stored `X-Tenant-ID` would **override the JWT** and route requests to the wrong tenant DB | Providers never rebuilt on user change; client persisted a tenant header the server prefers over the token | Header no longer sent or stored (server derives tenant from JWT); legacy value purged on boot/login/logout; `restaurantRepoProvider` and `cartProvider` are keyed on the signed-in user id so all cached data rebuilds |
| 13 | **Masters lost typed data** | "Short code"/"Phone" typed into units/locations/types/stock items vanished; stock `category/unit/reorderLevel` and supplier GSTIN/address had no inputs | Form sent keys that don't exist in the schemas (silently dropped) | Form is generated from each master's real schema; round-trip verified (9/9 supplier fields persist) |
| 14 | **Generic reports guessed their columns** | Food/Bar/Beverage sale rows had no item or amount; Cashier rows had no title; Repeat-guest summary rendered empty; every non-daily report showed "₹0 MTD / ₹0 avg" | Row/summary key names guessed | Explicit per-report mapping from the real row shapes; correct summary strip per report |
| 15 | **Cancel KOT report incomplete** | Only whole-order cancels; subtitle claimed item cancels too | Web makes two calls and mines `editLog` for "Item cancelled — Name ×Qty — Reason" | `cancelKotEntries` ports the web logic; tested on real registers |
| 16 | **Raw exceptions reachable by users** | A parse `TypeError` would show as a Dart error string in a snackbar | 51 sites used `e.toString()` | `errorMessage()` maps everything to safe text; global `runZonedGuarded` / `FlutterError.onError` / friendly `ErrorWidget` in `main.dart` |
| 17 | **Layout crashes** | Menu "ADD", Takeaway "ADD", and Billing Register "Settle now" threw *"BoxConstraints forces an infinite width"* and broke the list | Theme gives every `FilledButton` `Size.fromHeight` (infinite min width); unbounded in a `Row` | Explicit `minimumSize` on those three buttons |
| 18 | **Inventory errors looked like "nothing recorded"** | A 500/timeout showed an empty ledger | `.catchError((_) => [])` on 5 of 6 loads | Only 403/404 (module off) are soft; anything else surfaces |
| 19 | **Rate Options shown when the tenant lacks it** | Rates tab visible; server answers 403 | Feature flag not read | Tab and API call exist only when `printConfig.rateOptionsEnabled` |

## 2. Tenant / company context — full trace

| Stage | Behaviour (verified) |
|---|---|
| Created | Server resolves the tenant at login by scanning tenant DBs for the user (`authController.signIn`); the JWT carries `tenantId` |
| Transport | `Authorization: Bearer <jwt>` only. `tenantResolver` priority is **X-Tenant-ID header → subdomain → JWT**; the app now sends **no** header, so the JWT decides |
| Storage | Token + user profile in `flutter_secure_storage`; **no tenant value is stored** (a legacy key is deleted on boot, login and logout) |
| Server use | `req.tenant` / `req.tenantDB` set by `tenantResolver`; `posController` reads `req.tenant.tenantId` and tax flags from it |
| Client state | All server data providers are keyed on the signed-in user id, so a user change rebuilds floor/kitchen/menu/cart from scratch |
| Reproduced | With the backend in single-tenant mode (`MULTI_TENANT=false`) `req.tenant` is `undefined` and checkout throws `Cannot read properties of undefined (reading 'tenantId')` — the error you described. In production (`MULTI_TENANT=true`) the JWT supplies it. In my first local run the same mistake also wrote orders to the *default* DB while login reported a tenant |

No hard-coded tenant IDs exist in the app (grep: only the removed header and the new `tenantId` display field remain).

**Server note (not changed):** `posController.js` lines ~322/1298/1504 call `req.tenant.tenantId` without `?.`, so a deployment running with `MULTI_TENANT=false` (offline installs) 500s at checkout. This is a web/backend defect; I did not touch the server.

## 3. Verification detail

### 3.1 API workflow run (real backend)
login → `/auth/me` → menu/tables/staff → create order → table Occupied → create KOT → KOT ready → served → billing register → dashboard summary → void bill → standalone (takeaway) checkout → allotment create + PATCH (incl. 400 validation) → table create/update/delete (`isBar`) → masters CRUD → item cancel + full cancel → cashier user with real `allowedKeys`.

### 3.2 Billing contract (GST tenant, 10% service charge, ₹20 discount, mandatory reason)
App calculation: raw 370 − 20 = 350; service charge 35; GST 5% of 385 = 19.25; total 404.25; round-off −0.25.
Server recorded: `subtotal 350, discountAmount 20, taxAmount 19.25, serviceCharge 35, totalPaid 404.25, roundOff −0.25, discountReason stored` — **match**. The server also independently rejects a discount without guest name/phone/reason, which the app now mirrors.

### 3.3 Tests
74 tests: pre-existing 28 (models 12, format 11, cart 5) + new 46 — contract against real responses (18), bill calculator (12), gating / error mapping (10), cancel-KOT (6). Fixtures are real captured responses (no tokens or passwords; checked).

## 4. Web → Flutter feature matrix

| Web feature | Web screen | Flutter screen | API | Status | Missing / notes | Depends on |
|---|---|---|---|---|---|---|
| Sign-in / session / sign-out | `JWTContext` | `login_screen`, `splash`, `auth_state` | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` | ✅ | 401 bounce → login with notice; token refresh: server issues 30-day JWT, no refresh endpoint exists | — |
| Permission model | AccessControl catalog | `permissions.dart`, router guard | `accessControl.allowedKeys` | ✅ | Backend remains the real guard | tenant modules |
| Module gating | menu `moduleKey` | `Gate`/`routeGates` | login `modules` | ✅ | `kitchen`, `restaurant-inventory`, `portion-control` etc. merged server-side | tenant plan |
| Dashboard | `Dashboard.jsx` | `DashboardScreen` | `dashboard-summary`, `daily-sales`, `billing-register` | ✅ data / 🟡 visuals | Range filter, KPIs, trend, top dishes, collections, category mix added. **Missing:** heat-map, cancelled-items modal, reservation modal, NC/void panels, `ClassicDashboard` variant | billing register |
| Sale Dashboard | `SaleDashboard.jsx` | Dashboard "Collections" + "Sales by category" | `dashboard-summary` | ⚠️ | Order-type split view not shown | — |
| Floor / tables | `Table.jsx` | `FloorScreen` | `GET /tables`, `/orders?active` | ✅ | Area chips, status filter, search | tenant `restaurant` |
| Create / edit / delete table | `Create/Edit/DeleteTableDialog` | floor form | `POST/PUT/DELETE /tables` | ✅ | Bar/Dining flag added; delete only for free tables. **Missing:** Delete Area | — |
| Take order → KOT | `OrderPanel`, `CreateOrderDialog` | `TableOrderScreen` | `POST/PUT /orders`, `POST /kitchen` | ✅ | Covers + waiter, open item, notes. Kitchen failure now surfaced | menu, kitchen module |
| Cancel KOT / cancel item | `CancelKotDialog`, `CancelItemDialog` | order tab | `PATCH /orders/:id/cancel` (`remark`), `…/items/:id/cancel` (`reason`) | ✅ | Both verified | — |
| Transfer / merge / reserve / clear | `Transfer*`, `MergeTableDialog`, `ReservationDrawer` | `table_ops_menu` | `PUT /orders`, `PUT /tables`, `PATCH /tables/:id/reserve` … | 🟡 | **Missing:** transfer a single item (`TransferItemDialog`), Print KOT, Edit-KOT dialog parity (edit is via cart reload) | table lock rules |
| Process payment | `ProcessPaymentDialog` | `payment_sheet` | `POST /pos/checkout`, `split-checkout`, `standalone-checkout` | ⚠️ | Fixed §1 #1/2/9/10. **Missing:** NC, White Bill, staff discount, per-item discounts, Post-to-Room, cash-change calculator, print estimate/final bill, UPI app picker | tenant flags `ncEnabled`, `whiteBillEnabled`, `staffDiscountEnabled` |
| Split bill | `SplitBillDialog` | payment sheet | `split-checkout` | ⚠️ | Even/by-items, per-bill method + tax. No service charge on split (endpoint has none); no per-leg UPI/card refs | — |
| Orders board | `Order.jsx` | `OrdersScreen` | `GET/PATCH /orders` | ✅ | Status vocabulary = server enum | kitchen module |
| Kitchen display | `Kitchen.jsx` | `KitchenScreen` | `GET /kitchen`, `PATCH …/status` | ✅ | `EditTicketDialog` partial | kitchen module |
| Take Away | `TakeAway.jsx`→`TakeAwayDashboard` | `TakeawayScreen` + **`TakeawayBillsScreen`** | `standalone-checkout`, `billing-register` | ✅ counter / 🟡 bills | Bills screen new | takeaway module |
| Menu items | `Menu.jsx` | `MenuScreen` | `/menu` CRUD, `toggle-stock` | ⚠️ | **Missing:** portion-control recipe, item code, UOM conversions, KOT short name, image upload, per-item rate options | tenant flags |
| Print stations | Menu page | Menu → Stations | `/menu/stations` | ✅ | name + printer | — |
| Rate categories | Menu page | Menu → Rates | `/menu/rate-categories` | ✅ | Only when `rateOptionsEnabled` | tenant flag |
| Inventory — receipt notes / store / transfer / consumption / spoilage / ledger | `Inventory.jsx` + tabs | `InventoryScreen` | `/receipt-notes`, `/restaurant-inventory-ledger/*` | ✅ | **Allotment edit added** (`PATCH`). Excel export, filters by item/section/GST not present | inventory modules |
| Masters (5) | `masters/*` | `MastersScreen` | `/restaurant-masters/:group` | ✅ | Forms now match schemas; soft-delete behaviour per server | `portion-control` |
| Staff | `Staff.jsx` | `StaffScreen` | `/staff` | ✅ | Create verified; update/delete not exercised | `staff` module |
| Print Agent settings | `PrintAgentSettings.jsx` | Settings | `/print-settings` | ⚠️ | URL + key only; no printer discovery/test print (GAPS #1) | — |
| Access control matrix | `AccessControl.jsx` | Settings (super admin) | `/access-control` | 🟡 | | — |
| Business date | header control | Settings | `/business-date` | ✅ | | — |
| **Reports (19 web menu entries)** | `report/*` | | | | | |
| KOT Register | `KotRegister` | `KotRegisterScreen` | `reports/kot-register` | ✅ | | |
| Cancel KOT | `CancelKotReport` | `GenericReport` | `kot-register` ×2 | ✅ | Full + item cancels | |
| Billing Register | `BillingRegister` | `BillingRegisterScreen` | `reports/billing-register`, settle, void | ✅ | Fixed id/amount. **Missing:** e-invoice, reprint, full edit dialog, retag room | e-invoice flag |
| GST-wise Guest | `GstWiseGuest` | `GenericReport` | `billing-register?gstOnly` | ✅ | | |
| NC Report | `NcReport` | `GenericReport` | `reports/nc-report` | ✅ shape from server code | No NC rows in my data to run it | `ncEnabled` |
| Cancel Bill / Cancelled Bills | `VoidBillReport`, `DeletedBillsReport` | `GenericReport` | `void-bill-report`, `deleted-bills-report` | ✅ | | |
| Beverage / Food / Bakery / Bar / Open-item sale | `CategorySaleReport` | `GenericReport` | `category-sale` | ✅ | Real columns now | |
| Daily Sales | `DailySalesReport` | `GenericReport` | `daily-sales` | ✅ | MTD/APD strip | |
| Waiter / Cashier | `WaiterReport`, `CashierReport` | `GenericReport` | `waiter-report`, `cashier-report`, cash record | ✅ | Cashier cash record + paid-out | |
| Repeat customers | `RepeatCustomerReport` | `GenericReport` | `repeat-customer-report` | ✅ shape from server code | No repeat data in my set | |
| KOT vs Billing | commented out on web | — | — | n/a | Hidden on web | |
| Excel / PDF export, pagination | all reports | — | — | ❌ | Lists are server-filtered by date range; no pagination parameter exists on these endpoints (GAPS #9) | |

## 5. Linked-record navigation

| Chain | Mobile |
|---|---|
| Table → Order → KOT → Kitchen → Bill → Payment | Table screen carries running orders; KOT created from the order (`order` id); kitchen shows `orderId`; checkout closes order and clears table (server transaction). Verified up to the transactional step (§0.1) |
| Bill ← Register | `txId` links register rows to settle/void/edit; pending = `settlementPending` |
| Dashboard → drill-downs | Pending → Billing Register; Tables → Floor; Kitchen → Kitchen; Orders → Orders |
| Order ↔ Kitchen ticket | `KitchenTicket.orderId` extracted from the populated `order` object (tested) |

Not built: Customer → Orders/Bills (the web has no customer master either; only the repeat-guest report), Menu item → Inventory (only via portion control, GAPS #4).

## 6. UI / performance / hardening

- Date-range filter, KPI cards, offline banner, skeleton loaders (existing), error/empty/retry states on every list screen.
- Hardening: §1 #11/16/17/18; global error handling; `mounted` guards on the new async paths.
- **Not claimed:** frame-rate or "smooth on mid-range Android" — not measured. Lists are plain `ListView`s with server-side date filtering; no pagination because the endpoints don't offer it.

## 7. Packages

All permissive licences, read from the downloaded package files: `flutter_riverpod` MIT, `dio` MIT, `fl_chart` MIT, `cached_network_image` MIT, `flutter_secure_storage` BSD-3, `shared_preferences` / `connectivity_plus` / `go_router` / `shimmer` / `intl` BSD-3.
Removed (never imported): `package_info_plus`, `image_picker`. `connectivity_plus` was unused and is now used (offline banner). `cupertino_icons` kept: removing it makes the web build warn that framework widgets can't find the `CupertinoIcons` font.

## 8. Security review

Token and profile are in `flutter_secure_storage`; only the remembered login ID is in plain prefs; no secrets or tenant IDs are hard-coded; debug logging is behind `kDebugMode`; 401 clears the session and returns to login. Permission and module checks in the UI are visibility only — the server's middleware stays authoritative (confirmed it independently enforces the discount-reason rule).
Open: no certificate pinning; cleartext HTTP is allowed in the Android manifest for LAN dev servers and should be removed for a store release.

## 9. Environment facts worth knowing

- Local test stack used: backend on `localhost:5000` (`MULTI_TENANT=true`), databases `serveops_mobile_local` / `serveops_admin_local` / `serveops_local_demo` on the existing local MongoDB. Nothing touched the VPS or live data.
- `flutter pub get` prints a *Developer Mode* notice on Windows (symlinks for native plugins); web is unaffected, an Android build needs it enabled.
