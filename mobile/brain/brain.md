# ServeOps Mobile — Brain (restaurant app change log)

> Policy: every change made inside `mobile/` is logged HERE, never in the web
> project's brain (`project brain/brain.md`). The web brain only records
> backend/web changes (e.g. §M1 WEB_ORIGINS).

## M5 — 2026-10-01 — Brain split established
- Created this file: `mobile/brain/brain.md` — the single log for all mobile-side work.
- Backfilled M1–M4 below from the build session.

## M1 — 2026-10-01 — Initial restaurant app scaffold
- `flutter create serveops_restaurant` in `mobile/` (com.softynex.serveops).
- Deps: flutter_riverpod, dio, flutter_secure_storage, shared_preferences,
  go_router, fl_chart, cached_network_image, shimmer, intl, image_picker,
  connectivity_plus, package_info_plus.
- Design system from web identity: primary `#FF6B35`, ink `#1E293B`,
  Inter, radius 16 (`core/theme/`).
- Layers: `ApiClient` (Bearer + X-Tenant-ID, timeouts, GET-only retry, 401 hook),
  `SessionStore` (secure token / plain remembered-ID split), `RestaurantRepository`
  1:1 with `client/src/api/restaurant.js`, Riverpod notifiers per feature.
- Screens: login, dashboard, floor, table order + KOT, payment sheet, table ops,
  orders board, KDS kitchen, takeaway, menu, reports hub + billing/KOT/generic,
  staff, inventory, masters, settings. Full Web→Flutter→API→Permit map in
  `mobile/README.md`.
- Verified: `analyze` 0 errors, `build web` OK, 25 unit tests pass.
- Android manifest: INTERNET permission + cleartext for LAN dev servers.

## M2 — 2026-10-01 — Router recreation crash + dashboard flash (FIXED)
- Symptom: tapping Sign in flashed the dashboard, snapped back to login, fields
  cleared, no message; log showed `setState() called after dispose` from
  `login_screen.dart:64` via `auth_state.dart` rethrow.
- Root cause: `routerProvider` watched `authStateProvider`, so EVERY auth change
  built a new GoRouter at `initialLocation: '/dashboard'`. Old LoginScreen was
  disposed mid-await; its catch-`setState` crashed.
- Fix: single GoRouter + `AuthRefresh` ChangeNotifier as `refreshListenable`
  (`core/router/app_router.dart`); new `/splash` gate route + `SplashScreen`;
  redirect holds splash while `auth.isLoading`, so logged-out users never see
  inner pages. Added `mounted` guard on login catch-`setState`.
- Rule learned: never watch volatile state inside the provider that builds GoRouter.

## M3 — 2026-10-01 — Web-dev CORS port requirement
- Backend allowlist (`server/app.js`) permits only fixed localhost ports, so
  Chrome MUST run with `--web-port=5173` (or a `WEB_ORIGINS` port, see web
  brain §M1). Random ports fail preflight → login impossible.
- Verified live: preflight from `localhost:5173` → 204 + ACAO; wrong-password
  login → clean 401 (proves endpoint/shape/tenant path OK). Documented in README.

## M4 — 2026-10-01 — Session-expiry notice + auth UX hardening
- Added `sessionExpiredNoticeProvider`; global 401 bounce sets it before
  clearing the session; login shows "Session expired. Please sign in again."
  banner once. Wrong credentials show the server message; offline shows a
  no-internet message (no crashes, no silent failures).

## Open / next
- APK needs Android SDK on the build machine (only Chrome target verified here).
- If `WEB_ORIGINS` is set on the server, README's `--web-port=5173` note can
  mention the configured port instead.

## M6 — 2026-10-01 — Super-admin role not recognized (FIXED)
- Symptom: after login only Dashboard + More visible; Tables/Orders/Kitchen
  tabs hidden, as if permission-less.
- Root cause: the API returns the RAW stored role (`"super-admin"`, seeded by
  `server/utils/defaultUser.js`); the server only normalizes at comparison time
  (`server/utils/roles.js`) and never rewrites it. The app compared the raw
  string, so the super-admin bypass never engaged.
- Fix: `normalizeRole()` in `core/auth/permissions.dart` mirrors the server
  aliases (super-admin/super_admin/admin, biller/billing, chief/kitchen);
  `isSuperAdmin` uses it. Rule: never compare role strings directly.
- Also added optional Tenant ID on login (web `X-Tenant-ID` parity) for
  multi-tenant setups where data lives outside the default DB.
- Tests: 3 new role-normalization cases (28 total, all pass).

## M7 — 2026-10-01 — Dashboard hero overflow 0.26px (FIXED)
- Debug log showed `RenderFlex overflowed by 0.259px` in the Net Sale hero
  label row on narrow widths. Wrapped the label in Flexible + ellipsis.

## M8 — 2026-10-01 — ListTile ink hidden inside login card (FIXED)
- Debug log: "ListTile background color or ink splashes may be invisible"
  (x35) — the Tenant-ID ExpansionTile sat directly in the white decorated
  login card with no Material between. Wrapped it in Material(white).
- Audited other screens: all other ListTiles sit in Cards (which are
  Material) — no other occurrences.

## M9 — 2026-10-01 — Tenant ID removed + table/KOT completeness + dashboard redesign
- Tenant ID field REMOVED from login: verified web sends only
  `{contactValue, password}` (`client/src/contexts/JWTContext.jsx:162`) and the
  server resolves tenant by scanning DBs for the user — no tenant UI anywhere
  on web. App now matches web exactly.
- Table/KOT gaps closed against the web dialogs inventory:
  cancel-single-item (CancelItemDialog), move single order (TransferKot),
  covers + waiter picker (CreateOrderDialog fields), open item in dine-in cart
  (OpenItemDialog), reservations view/complete/remove (ReservationDrawer),
  itemized bill preview + GSTIN autofill (company/gst lookup) + Evenly/By-items
  split (SplitBillDialog) in the payment sheet, inventory Activity tab
  (allotments/consumption/spoilage lists), access-control matrix editor for
  super admin, print agent key field, cash-record + paid-out in cashier report.
- Dashboard redesigned: navy takings hero (net/bills/covers/AOV), dark quick
  actions, 2x2 KPI cards (pending, occupancy bar, covers, kitchen load),
  live-pulse strip (tables/orders/kitchen drill-down), restyled trend with MTD,
  ranked top dishes with bars.
- Still intentionally out: thermal printing (no phone printer path; server
  print-receipt needs the shop printer setup), e-invoice actions (NIC creds
  flow), room-service panel (hotel-gated, out of restaurant scope).
- Verified: analyze 0 errors, 28 tests pass.

## M10 — 2026-10-01 — Web-parity audit: contract bugs, tenant context, hardening
Full write-up: `mobile/MOBILE_FEATURE_AUDIT.md` (matrix + evidence) and `MOBILE_FEATURE_GAPS.md`.
Method: web code diff + live API runs on a local multi-tenant backend + contract tests that parse
captured real responses (`test/fixtures/`). 74 tests pass; analyzer 0 errors/warnings; web build OK.

**Rules learned (apply to every future change):**
- Never trust a model against the compiler — add/refresh a fixture and a contract test. Four
  shipped screens read keys the server never sends (register `txId/amount`, dashboard `total`,
  order-item `status:'cancelled'`, master schemas).
- Tenant context = JWT only. Do **not** send/persist `X-Tenant-ID` (it overrides the JWT server-side).
  All server-data providers must depend on the signed-in user id (`restaurantRepoProvider`,
  `cartProvider`) so a user change rebuilds them.
- `/auth/login` is slim; `/auth/me` is the real profile (permissions = `accessControl.allowedKeys`,
  tenant flags in `printConfig`). Login must be followed by `/me`.
- Visibility = permission AND tenant module → `Gate`/`routeGates` in `core/auth/permissions.dart`
  (router redirect, bottom nav, More grid, dashboard quick actions all use it).
- Money: single/standalone checkout takes the POST-discount `subtotal`; split checkout takes the
  PRE-discount subtotal + `discountAmount`. Tax/service charge come from `core/billing/bill_calc.dart`
  (port of `ProcessPaymentDialog.jsx`); only send/show tax rows when they apply (agent.md §8).
- UI errors go through `errorMessage()`; never `e.toString()`.
- `FilledButton` theme width is infinite — give it a `minimumSize` inside any `Row`.
- Edit Dart files with an EOL-aware tool: the repo mixes CRLF/LF.

**Changes (files):** auth (`auth_repository`, `auth_state`, `app_user`, `session_store`, `api_client`),
`core/auth/permissions.dart`, router/shell/more, `core/billing/bill_calc.dart` (new),
`payment_sheet`, `cart_controller`, `order_models`, `ops_models` (PosTransaction), dashboard
(range filter, data derivation, collections, category mix), reports (`generic_report_screen`,
`billing_register_screen`, `features/reports/data/cancel_kot.dart` new), inventory (allotment edit,
honest errors), masters (schema-driven form), menu (Rates gated), floor (Bar flag, delete),
takeaway (`takeaway_bills_screen.dart` new), `main.dart` (global error handling),
`core/network/connectivity.dart` + `shared/widgets/offline_banner.dart` (new), `pubspec.yaml`.

**Deliberately not done / gaps:** printing, e-invoice, NC/White/staff discount/Post-to-Room, portion
control & item-code/UOM, image upload, pagination (needs backend), full checkout verification
(needs a replica-set Mongo). See GAPS.

## M11 — 2026-10-01 — Local test harness (how to reproduce the verification)
- Backend (multi-tenant, local only): `MULTI_TENANT=true MONGO_URI=mongodb://127.0.0.1:27017/<db>
  MONGO_BASE_URI=mongodb://127.0.0.1:27017 ADMIN_DB_NAME=serveops_admin_local MONGO_AUTH_SOURCE=
  MONGO_REPLICA_SET= PROVISIONER_*= node server.js` (env overrides beat `server/.env`; never run
  the app against the VPS values by accident). `MULTI_TENANT=false` makes `tenantResolver` a no-op
  and reproduces the `req.tenant.tenantId` crash.
- Tenant `local-demo` lives in `serveops_admin_local`; its data in `serveops_local_demo`.
- App: `flutter run -d web-server --web-port=5173 --web-hostname=localhost --dart-define=API_URL=http://localhost:5000`
  (port 5173 must stay in the backend CORS allowlist). `-d chrome` can fail to attach the debug
  connection after a killed session; the web-server device avoids that.
- Local MongoDB here is standalone → checkout's transaction step fails ("retryable writes").

## M12 — 2026-10-01 — Living documentation folder
- Added `mobile/restaurant-doc/` (README hub + 01 foundation, 02 floor/orders/kitchen, 03 billing,
  04 menu/inventory/masters/staff, 05 dashboard/reports, 06 pending & how to handle).
- It is the source of truth for mobile status; `MOBILE_FEATURE_AUDIT.md` / `MOBILE_FEATURE_GAPS.md`
  are frozen 2026-10-01 snapshots. Rule: update the module file in the same change as the code, and
  move finished items out of `06`.

## M13 — 2026-10-01 — Web naming + workflow parity pass

- New `lib/core/naming.dart` (`L`, status labels/styles, `kotFlow`) is the single source of web terms; doc: `restaurant-doc/07-web-naming-and-workflow.md`.
- `preparing` is not a valid order status (server enum). Orders/Kitchen boards move the **kitchen ticket** (`cooking → ready → served`, `served` shown as "Completed").
- Table: **Add KOT** per card (each KOT = new Order, one checkout per `tableId`), Table Ops menu, bill lock, after payment → Cleaning → Mark as Cleaned.
- Print pipeline `lib/core/print/*` (agent → RawBT → server → preview), KOT grouped by print station. Not hardware-verified.
- Menu item editor now matches web fields (flags: `kotShortNameEnabled`, `itemCodeEnabled`, `itemUomEnabled`, `rateOptionsEnabled`); Staff creates members with login credentials; Masters/Inventory/Staff titles renamed (Company Master, Team Directory, Purchase/Store…); Billing Register has Generate/Cancel E-Invoice.
- Still pending: bill edit/reprint from register, export, image upload, portion-control recipe, pagination (backend).

## M14 — 2026-10-01 — Table feature production pass

- **Root cause of "tables not loading":** `TableCard` used `Border(left: …)` with different side colours + `borderRadius` → Flutter assertion on every card, floor blank. Now uniform border + clipped accent stripe. Lesson: always open the screen in a browser (Playwright + Chrome works against Flutter web) — compile/test passes cannot see render exceptions.
- Mark as Cleaned = `PATCH /tables/:id/clear` (web `markTableAvailable`), not a status patch.
- Create/Edit/Delete Table follow web: per-area numbering (`nextTableIdentity`), duplicate checks (`tableConflict`), edit payload code/name/seats/notes only, role gate (`canManageTables`).
- Reservation: Advance Amount required, time format `hh:mm AM/PM`, 2h/3h conflict rule.
- Tests: `test/table_identity_test.dart`. Doc: `restaurant-doc/02` §1a.

## M15 — 2026-10-02 — UI/UX fixes + LAN-server build
- **Chip text invisible**: `chipTheme.labelStyle` had no colour → unselected ChoiceChips rendered blank app-wide. Theme now sets ink / white-when-selected (`WidgetStateColor`). Never leave chip label colour null.
- **Form label rule**: a static heading (`_lbl`/`lbl`) above a field means the field gets a *placeholder* (`hintText`), never also a floating `labelText`. Inventory `_autoField`/`_dropField` take `headed: true` for this. `_lbl` renders ONE red star whether the star comes from the text or `req:true`.
- One Location control per row (dropdown if masters exist, else free text).
- **Table grid** is width-driven (`LayoutBuilder`): <480dp 1 col, <900dp 2, else 3.
- **Settings Business date**: absent when the account has no tenant (server: "Tenant context required"); fetched in its own try/catch.
- **LAN testing**: server `tenantResolver` ignores a bare-IPv4 Host (was reading "192" as a subdomain → "Tenant not found."). Build with `--dart-define=API_URL=http://<pc-ip>:5000`; the dev default `10.0.2.2` only works in an emulator.
- Details: `.claude/session-notes/2026-10-02-mobile-ui-fixes-local-build.md`.

## M17 — 2026-10-02 — No-printer fallback: on-screen receipt sheet with Download / Print
- Any failed print (Send KOT, Print KOT / Print All KOTs, Estimate, Final Bill, White/NC, Paid receipt, Split-bill prints) now opens `showReceiptPreview` (`core/print/print_ui.dart`) automatically — receipt-paper view + failure banner + **Print** (`Printing.layoutPdf`) + **Download** (`Printing.sharePdf`) + **Copy** + **Retry printer**. Replaces the old dismissible snack with a "PREVIEW" action.
- New `core/print/receipt_pdf.dart` (`buildReceiptPdf`, `receiptTitle`, `receiptFileName`); renders the SAME text as the on-screen preview (`receiptToText`) on an 80 mm roll page. New deps: `pdf`, `printing`.
- API change: `showReceiptPreview(..., failureMessage, sendToPrinter)` (old `onPrint` removed); `printKotTickets` now takes a `PrintService` (not a `WidgetRef`). Callers capture `ref.read(printServiceProvider)` BEFORE opening the sheet — the sheet outlives the calling widget, so `ref` must not be used from inside it.
- Callers `await` the sheet, so navigation/table-closing that follows a print happens after the sheet closes (the sheet is the top route — a later `pop`/`go` would otherwise hit it).
- Tests: `test/receipt_preview_test.dart` (PDF magic bytes, file name, sheet at 320/390 px). Lesson: a `DraggableScrollableSheet(expand:false)` wrapping a `Column`+`Expanded` overflowed at 320 px — use a fixed-height `SizedBox` sheet instead.

## M18 — 2026-10-02 — Short-screen (landscape) layout: headers scroll instead of staying fixed
- Problem: every list screen was `Column(children: [filters…, Expanded(list)])`; rotated to landscape (≈360 dp tall) the fixed headers + AppBar + floating dock left almost no room for the list.
- Fix: `lib/shared/widgets/adaptive_layout.dart` — `AdaptiveColumn` is a drop-in for that `Column`. Height ≥ 500 dp (`kShortScreenHeight`, uses `MediaQuery.sizeOf` so the keyboard never flips it) → plain `Column` (header fixed). Below → `NestedScrollView`: everything BEFORE the last `Expanded` scrolls away with the list; widgets AFTER it (cart bar…) stay pinned. `isShortScreen(context)` is the shared check.
- Applied (one-word `Column` → `AdaptiveColumn`): Floor, Orders, Kitchen, POS (takeaway_screen), Billing Register, KOT Register, generic reports, Masters, Staff, Table Order menu tab, Inventory Purchase / Store / Ledger tabs. Table Order: on short screens the Pax/waiter row moves into each tab's scrolling content. Menu Items tab already used slivers. `AppShell` dock is slimmer and label-less on short screens.
- RULE for new screens: use `AdaptiveColumn` (not `Column`) for "fixed header + Expanded list"; the Expanded's child must be the scrollable (or a loading/empty state).
- Tests: `test/adaptive_layout_test.dart` (fixed when tall, scrolls away when short, footer pinned, rotation rebuild).

## M19 — 2026-10-02 — End-to-end emulator test: bugs fixed (details: `.claude/session-notes/2026-10-02-mobile-e2e-test-and-fixes.md`)
- **Discounts**: Per-Item and Overall replace each other (they used to stack silently); per-item field uses one persistent controller per line (decimals work).
- **Per-table session state** (`appliedDiscountProvider`, `guestDetailsProvider`, `orderNoteProvider`) is cleared after every checkout via `clearTableSession(container, tableId)` — never leave per-table provider state alive after a bill.
- **Menu split**: `features/menu/menu_visibility.dart` (`menuItemVisible` / `menuCategoryVisible`) = web `displayMenuItems`; use it for any screen that lets staff ADD items to an order (not for the catalog editor).
- **Boards refresh**: Kitchen/Orders reload after a KOT is sent/changed and when their tab is opened (`AppShell`). Any new action that changes tickets must call `kitchenProvider.notifier.load()`.
- **Transfer pickers**: `_pickTable(includeOccupied:)` — table transfer = Available/Reserved only; KOT/item transfer also lists Occupied; never Cleaning.
- **Landing page / dashboard gate**: `/dashboard` is gated by the `dashboard` permission; `homeRouteFor(user)` picks the first allowed tab. Never hard-code `'/dashboard'` as the landing route.
- Icon-only buttons need a `tooltip` (it is also the screen-reader label and lets automated UI tests find them).
- Handy test method: `adb shell uiautomator dump` exposes Flutter's semantics tree (find controls by text); `adb shell input text` for typing; hide the keyboard with `KEYCODE_ENTER`, NOT `KEYCODE_BACK` (Back also closes a bottom sheet).

## M20 — 2026-10-02 — Masters as cards; More tab spacing
- **Masters** (`features/masters/presentation/masters_screen.dart`): `/masters` is now a hub of cards (Company / Stock Item / Location / Item Type / Unit Master, each with a live entry count); a card opens `/masters/<group>` = `MasterListScreen` (back button, search, add/edit/delete). The old chip row is gone. Counts refresh on return (`_masterCountProvider` invalidated).
- **One card style for hubs**: `shared/widgets/hub_card.dart` (`HubCard`) — white card, soft border, single peach icon tile + deep-orange icon, centred label, optional muted caption. Used by the More tab AND Masters. Do not add per-item colours/gradients to hub cards; reuse `HubCard`.
- **More tab gap**: the shrink-wrapped `GridView` kept a whole empty row under any section whose last row was not full (SERVE/MANAGE/SYSTEM) → large gaps. Replaced with `LayoutBuilder` + `Wrap` of fixed-height `HubCard`s; section spacing 14 / label 6. Never use a shrink-wrapped GridView for a few cards.
- Masters appear in More only when the tenant has the portion-control module (`portionControlEnabled`). For local testing the `mobiletest` tenant was switched on (admin DB `restaurant.tenants`); log out/in so the app re-reads `modules`.

## M21 — 2026-10-02 — Overnight QA pass: bar VAT bug, settle/cash-register rebuilt, toasts above sheets (details: `.claude/session-notes/2026-10-02-mobile-overnight-qa.md`)
- **Bar vs dining tax on a bill**: order lines from the server have a BLANK `category` for catalog items. Always resolve through the menu catalog: `lineCategory(line.category, line.itemId, ref.read(menuCategoryByIdProvider))` (`features/menu/menu_state.dart`) before `isBarCategory(...)`. Used by payment sheet, split-bill sheet, table order summary. Bar share = VAT, dining share = CGST/SGST; a mixed bill (LO 3) carries both. Unit test: `test/line_category_test.dart`.
- **`showAppSnack` is now a root-overlay toast** (`shared/widgets/fields.dart`, `_Toast`), not a `ScaffoldMessenger` SnackBar. A SnackBar belongs to the page Scaffold and was painted BEHIND bottom sheets/dialogs opened from pushed screens (Menu, Staff, Masters, Reports) → validation errors were invisible. Keep calling `showAppSnack(context, msg, error: true)`; do not call `ScaffoldMessenger…showSnackBar` directly.
- **Required-reason dialogs** (NC / White Bill, Void bill, E-invoice) keep the dialog open and show an inline error on an empty value — they used to close silently and do nothing.
- **Billing Register → Settle** is `features/reports/presentation/settle_sheet.dart` (`SettleSheet`): NO default method (web parity), Cash/Card/UPI/Bank Transfer/Cheque + Split Payment; Bank Transfer needs bank name + UTR and Cheque needs no./date/bank (server rejects without); UPI/Card references optional. Pops the request body for `PATCH /pos/transactions/:id/settle`.
- **Cashier Report → tap a cashier row** opens `cash_register_sheet.dart` (`CashRegisterSheet`): the server keys cash records by the cashier's USER ID (`row.cashierId`, falls back to the signed-in user) — never a typed name. Opening cash, actual cash, paid-out entries; the row then shows Expected cash / Counted / Short-Excess. The old free-text "Cash record" dialog was broken and is gone.
- **GST Wise Guest** uses `billingRegisterRows` (raw maps), not `billingRegister` (typed `PosTransaction`) — the generic report screen reads rows by key; with typed rows every row rendered blank.
- **Daily Sales** rows now show Net / Tax / payment-mode collections and use Gross Sale as the headline (same basis as the server's MTD and Avg-per-day cards). MTD/APD are server-computed and independent of the picked range.
- Menu catalog has no floating "New …" button (each tab has its own add button; the FAB covered card actions and mislabelled itself).
- **Two-up cards (UI trial, 2026-10-03)**: Tables (`floor_screen.dart`, `kTwoUpTableCards`) and Orders (`orders_screen.dart`, `kTwoUpOrderCards`) show two compact cards per row when the width is 340–560 dp; < 340 dp keeps the full one-per-row card, ≥ 560 dp the full card in 2–3 columns. Set the constant to `false` to revert. The compact table card reuses `_moreMenu` / the same actions as the full card (Add KOT, reserve, Mark as Cleaned, Table Ops, Quick pay, Live Summary, ⋮ → Reserve / Mark Available / Edit / Delete / Undo Bill Printed); the compact order card adds a one-tap Mark Ready / Complete button and puts status changes in its ⋮ menu.
- **`PopupMenuButton.constraints` sizes the OPEN MENU, not the button.** A `tightFor(32,32)` there squeezed the menu into a tiny box showing one letter. To shrink the ⋮ button use `style: IconButton.styleFrom(minimumSize: Size(32,32), tapTargetSize: shrinkWrap, padding: zero)` + `padding: EdgeInsets.zero`.
- **Kitchen Display (2026-10-03)** — logic is the web's (`kitchen_logic.dart`: `prepSeconds`, `elapsedSeconds`, `formatElapsed`, `itemPrepared`, `allItemsPrepared`), UI is mobile-native (`kitchen_screen.dart`):
  - An item is *prepared* when marked done on this device (`kitchenManualDoneProvider`, key `ticketId:itemId`, in memory) **or** `prepTimeLabel` has elapsed since `sentAt` (blank = 20 min). Prepared/cancelled items are struck through ("cut"). The server cannot store per-item done: `PATCH /kitchen/:id/status` ignores items and `PUT /kitchen/:id` would wipe `cancelled` — so never call them for item state.
  - A *cooking* ticket whose items are all prepared moves to **Ready by itself** (`KitchenNotifier.autoAdvance`, called by a 1 s timer on the Kitchen screen; once per ticket per session; a manual refresh clears the memory). Manual status changes (button / ⋮ / swipe) go through `setStatus`.
  - Layout: one card per KOT on phones (all items); grid of fixed-height cards (3 items + "+N more") from 560 dp. Swipe → advances (Dish Ready → Serve Table), swipe ← dismisses (Super Admin / Manager only — the server returns 403 otherwise), ⋮ = details / table / set status / dismiss. Tapping the header opens the live details sheet (`_TicketSheet`).
  - KOTs created from mobile now send `area` (the table's area) so the zone filter works — before, every ticket said "General" (`table_order_screen._raiseKot`, `table_actions` transfer).
- **Table order screen — Edit KOT parity with web (2026-10-03)** (`table_order_screen.dart`, `table_ops_menu.dart`, `cart_controller.dart`, `order_models.dart`):
  - Web rule (OrderPanel): draft qty = `quantity − sentQuantity`. A line whose qty was already sent has **no qty stepper**: `CartLineTile` shows "N sent" + per-item **Transfer** and **Cancel** icons; only NEW units (qty > `minQty`) get the stepper ("2 sent · +1 new"). The note field is hidden until the note icon is tapped. Cancelled lines stay visible, struck through with "Cancelled" + `Reason: …` (`CancelledLineTile`, `OrderItem.cancelReason`).
  - `_editBanner` on the order screen = "Editing KOT …"; `_resyncEditCart` reloads the cart from the live order after a per-item cancel/transfer.
  - Edit KOT picker (`showEditKotSheet`) = web `EditKotDialog`: "Select KOT to Edit — table" + EDIT MODE badge, filter pills All KOTs / Kitchen Pending / Served with counts, per-KOT card with time, status (Kitchen Pending / In Prep / Served), "Edit Dishes" and every item "{qty}x name ₹total". Opens `/floor/table/:id?edit=<orderId>`.
  - **NC tag** (`ncTagProvider`, AppBar NC button; cleared by `clearTableSession`): tags the running bill as No-Charge with a mandatory reason; the payment sheet shows an "NC tagged" banner, pre-selects NC and reuses the reason in `_closeWithoutPayment`.
  - Reservation → **Open Order** seeds the cart with the reservation's guests and does NOT complete the reservation (web `seatReservedTable`).
  - Guest Details rows: State on its own line, then State Code | PIN Code (the 3-in-a-row layout truncated "State Code") — also in split-bill and Billing Register sheets.
  - Every KOT sent from mobile (and transfer tickets) carries `area`.
  - In Edit KOT mode the cart already holds the edited KOT's lines, so `_summaryTotals` skips that saved order (else the Billing Summary doubled). Process Payment is blocked while the cart has unsent items ("KOT Pending").
  - **Theme gotcha**: `FilledButton` has an infinite minimum width — inside a `Row` always pass `style: FilledButton.styleFrom(minimumSize: Size(w, 48))` or the whole sheet fails to lay out (invisible, scrim stays).
  - Tests: `test/edit_kot_line_test.dart`, `test/edit_kot_picker_test.dart`.
- **Floor table order = web (2026-10-03)** (`features/tables/table_order.dart`, used by `floor_screen.dart`): grid sorted Dining before Bar → area (trimmed, UPPER-case) → table number (trailing digits of the code, else of the name, else 0; ties keep server order — Dart's sort is not stable, so the helper adds an index tie-break). Area chips are in the order each area FIRST APPEARS in the server list (not alphabetical), "Patio" is shown as "Garden" (`floorZone`), blank area = "Dining". Only the main floor grid/chips use it (like the web); the Transfer/Merge pickers keep server order. Tests: `test/table_order_test.dart`.
- **Table card ⋮ menu = web (2026-10-03)** (`floor_screen.dart` `_moreMenu`): Reserve, Edit and Delete are offered on EVERY status (Occupied / Bill Printed included) — role only decides (Reserve: table/pos permission; Edit/Delete: `canManageTables`); Mark Available only while Cleaning; Undo Bill Printed only for Super Admin on a `billPrinted` table. The label is "Reservation" when the table is Reserved OR already holds reservations. Delete on an occupied / reserved table shows an extra ⚠ warning (running bill / lost reservations) in the confirm dialog — the server deletes WITHOUT checking status, same as the web.
- **Split Bill Printed** (`RestaurantTable.isSplitPrinted` / `isBillPrinted`, web `isSplitPrinted`/`isBillPrinted`): a saved split session with a non-empty `printedIndices` or `paidIndices` → chip "Split Bill Printed" and the card shows Quick Pay instead of Add KOT, same as a printed final bill. The Table Ops lock (`locked`) and Undo still key off `billPrinted` only (web `isBillLocked`).
- **Server fix**: `tableController.reserveTable` no longer flips an OCCUPIED table to "Reserved" (it hid the running bill / Table Ops); an Occupied table keeps its status and just gets the reservation, and checkout then turns it into Reserved (existing logic). Needs a server deploy. Tests: `test/table_card_menu_test.dart`.
- **Floating dock clearance (2026-10-03)**: `AppShell` uses `extendBody`, so the bottom dock is drawn OVER the page. Every scrolling page inside the shell must end its list with `dockClearance(context)` (`shared/widgets/adaptive_layout.dart`; dock height + margin + safe-area share + 24) — applied to Home, Tables, Table order (menu + items lists), Orders, Kitchen and More (was a fixed 24/28 on Home/More, so the last card/Settings sat behind the dock). Pages OUTSIDE the shell (Menu, Reports, Staff, Settings …) have no dock. NEW scrolling pages added under a shell branch must use it. Test: `test/dock_clearance_test.dart`.
- **Android UI testing**: the Kitchen screen animates constantly, so `uiautomator dump` can fail to reach "idle" and a naive script re-reads the previous file. Always delete the old dump first / check it succeeded, and prefer screenshots when in doubt.
- Service-charge % field is 84 px wide and centred (52 px hid the value); Round Off shows `+₹x` when positive; Customer Name / Phone get a `*` when a discount makes them mandatory.

## M22 — 2026-10-03 — Mobile UI/UX design system pass (details: `.claude/session-notes/2026-10-03-mobile-ui-ux-redesign.md`)
- **One selection / action language** (`shared/widgets/mobile_ui.dart` + `AppColors` gradients): selected chip / tab = **ember gradient**; primary CTA = `GradientButton` (tones `ember` / `ink` / `success` / `info` / `danger`, two-stop 135° gradient + tinted shadow, white label that scales down instead of clipping). Ember = selection + main CTA, ink = secondary next step (Table Ops), green = money in / done (Collect, Serve Table, Complete), red gradient = a late KOT. `CardActions` (gradient primary + `SquareIconButton`) is the card footer; it now takes `primaryTone` / `primaryTooltip` (old `primaryEmber` still works).
- **Chip numbers were being cut**: the old pill rail was 42 dp tall (4 dp padding) around 38 dp of content → clipped top/bottom. `FilterPills` is now a 48 dp rail with a fixed 36 dp pill; every count is a `CountBadge` (fixed 20 dp height, grows with digits, never clipped). **Gotcha**: a `Container` with `alignment:` stretches to its parent's full height — give badges an explicit `height`.
- **`SegmentTabs`** (Dining | Bar, Kitchen / Orders status, Takeaway order type) replaces the Material `SegmentedButton`, underline tabs and ad-hoc tab bars; tab width follows its content (`flex` from label length) so "Completed" keeps the same type size as "All". `FilterPills` supports `dot` (status colour), `icon`, `selectedSet` (multi-select, used by Takeaway diet + category) and `onLongPress`.
- **Floor zones = web header chips** (`floor_screen.dart`): inline "All areas + each zone" pills with counts (shown from 2 zones up) instead of the old tune-button + bottom sheet; status pills carry colour dots. **Delete Area** now lives where the web has it — the **Quick Area chips of Create Table** (× on each chip, `InputChip.onDeleted`) — plus a manager-only **long-press on a floor zone pill**. Both call the top-level `deleteFloorArea(context, ref, area, bar:)` (refuses while any table in the area is not Available; confirm → deletes every table in it). The old `_LiveStrip` was dropped: occupied/total + running ₹ moved to the AppBar subtitle.
- **Cards**: `AppColors.tint(color)` = faint top-down wash fading to white, **blended onto opaque white** (a translucent gradient lets the card shadow bleed through and looks muddy). Table card (`kTableCardHeight = 250`, status-tinted, one-line meta "34m · 2 KOTs · 3 guests", reservation card shows time / name / countdown · pax / advance), Kitchen ticket (tinted by state, timer pill, gradient Dish Ready → Serve Table inside the card, red when ≥ 15 min) and Order card (two-up compact + full-width, tinted by status, gradient Mark Ready → Complete) all share the same 22 dp radius / rhythm.
- Theme: `chipTheme.selectedColor` and `SegmentedButton` selected colour are now ember (were ink) so the remaining ChoiceChips / SegmentedButtons in sheets match.
- **How to look at a screen without a device**: write a throwaway widget test that loads Roboto + MaterialIcons from `~/flutter/bin/cache/artifacts/material_fonts` (as family `Inter`/`Roboto`/`MaterialIcons`), pumps the screen with fake notifiers, wraps it in a `RepaintBoundary` and writes `toImage()` PNGs (inside `tester.runAsync`). Real fonts also make overflow errors fail the test, unlike the default Ahem font. Delete the file afterwards.
- Tests: all 143 pass. `dock_clearance_test` now finds the More tiles by `InkWell` (More no longer uses `HubCard`); the table-card test's "Quick pay" tooltip is restored on the Collect button.

## M16 — 2026-10-02 — Local dev mode (`LOCAL_DEV`) for running the mobile app against a local server/DB
Run: `cd server && npm run dev:local` (sets `LOCAL_DEV=true` for that process only — NEVER put it in `.env`). Build the APK: `powershell -ExecutionPolicy Bypass -File mobile\tool\build_local_apk.ps1` (auto-detects the PC's LAN IP → `--dart-define=API_URL=http://<ip>:5000`). Phone must be on the same Wi-Fi; Windows Firewall must allow Node on private networks.
What `LOCAL_DEV=true` changes (all `process.env.LOCAL_DEV === "true"` guarded, production unaffected when unset):
1. `server/server.js` — refuses to start unless `MONGO_BASE_URI` / `MONGO_URI` are credential-less `localhost`/`127.0.0.1` (so dev behaviour can never run against the VPS).
2. `server/app.js` — login/API rate limiters skipped (phone on 192.168.x.x was otherwise limited to 20 logins / 15 min).
3. `server/admin/provisionerApi.js` — remote provisioner API is NOT called (it would create a DB on the VPS); local mongod creates the DB on first write.
4. `server/middlewares/tenantResolver.js` — a bare-IPv4 Host is not read as a subdomain (`192.168…` → tenant "192" → 404 "Tenant not found.").
`.env` must have the LOCAL `MONGO_BASE_URI=mongodb://localhost:27017` (no trailing slash — `27017//db` breaks DB names) and `MONGO_URI=mongodb://localhost:27017/restaurant`; the VPS lines stay commented below them.
**Revert**: stop using `npm run dev:local` (plain `npm start` = production behaviour, nothing else to undo) and swap the `.env` comments back to the VPS lines. To delete the dev code entirely, remove the four `LOCAL_DEV` blocks above + the `dev:local` script in `server/package.json` + `mobile/tool/build_local_apk.ps1`.

## M23 — 2026-11-25 — Table KOT / Split parity with web (details: `.claude/session-notes/2026-11-25-mobile-table-kot-split-parity.md`)
- **KOT screen** (`table_order_screen.dart`) = web Add KOT / Edit KOT window: **Confirmation + KOT Print only**. No Disc / Split / Bill / Process Payment / Billing Summary (client confirmed 2026-11-25: not needed) — billing is Table Ops (Split Bill, Merge Bill, Make Bill). Do not add them back.
- Header tags: Post to Room, In-House Guest (hotel module), Staff Discount (tenant switch) → `roomTagProvider` / `staffDiscountTagProvider`, consumed by `payment_sheet.dart`, cleared by `clearTableSession`.
- **Split Bill covers every open KOT** (`splitOrders` / `splitItems`), no KOT picker. Saved session uses the web's keys (`orderKey` = orderNos joined ", ", `itemId-index` assignments, `custName` / `paymentMethod`); saved only after a print or Mark Paid.
- **Split Bill = web SplitBillDialog** (`split_math.dart`): By People amounts are typed (equal share on count change, last bill takes the rest), per-bill discount % and include-tax; **Print All** → provisional rows in the Billing Register (`billIndex`, `provisional: true`) and bills lock → **Mark as Paid** → **Complete Order & Checkout**. A table with a saved session opens straight into the split from the floor card.
- **Send timestamps as UTC** (`DateTime.now().toUtc().toIso8601String()`). A bare local string is read in the server's timezone (floor cards showed "-629m").
- **Add KOT rules** live in `features/tables/add_item.dart`. A cart line is identified by `CartLine.key` (dish + unit + rate), never by item id. The server replaces a KOT's whole item list on update: send cancelled lines back and keep `status` / `uomFactor` (`OrderItem.toPayload`).
- **Printed bill:** `subtotal` is before the overall discount.
- **Make Bill = web ProcessPaymentDialog:** per-item and overall discounts STACK (overall is applied on the item-discounted subtotal); Discount Type is only a label; Cash needs Cash Received ≥ payable; no Cheque on a restaurant bill; split parts send their references; one split part may be Room.
- **KOT Register shows the table name only** (no code).

## M24 — 2026-11-26 — Web parity before go-live
**Report send / selection**
- Send sheet = web: each ticked channel (WhatsApp / Email) lists its own recipients (`ReportSendBody`).
- Billing Register + BTC / Event / On Account: row checkboxes + Select all (`select_all_bar.dart`); CSV, send and bulk e-invoice act on ticked bills only; columns = `reports/data/billing_export.dart`.
- Other report files: `reports/data/report_columns.dart` mirrors web `EXPORT_COLUMNS` + TOTAL row (Category Sale rate is the server's `rate`, not `price`). Change both when web's columns change.

**Bill, totals, menu**
- Bill / split bill lines carry `selectedUom`, `rateLabel`, `hsn`; Order No lists every KOT; split sends `finalAmountDecimals` ("315.00"); print time "02:30 pm" (`printClock`); "HO ADVANCE" / "ON ACCOUNT"; company State / PIN in preview.
- Open TABLE bill, split bill and KOT cards price a plain dish at the CURRENT menu price (`tableLinePrice`, `menu_state.dart`); unit / rate-option / open lines and Room Service keep the saved price.
- Billing Register settle prints `registerReceiptConfig(tx)` with paid overrides.
- `MenuItem.stockGroup` is the group ID, never the name (reading the name let any edit remove the group and its tax rate; items already hit are NOT auto-repaired). Edit always sends `stockGroup` (null = removed) and, with UOM on, a blank `uom`.

**Still open:** A4 / 2 copies at checkout, Daily Sales thermal print, Complete in POS, other items in `WEB_VS_MOBILE_REPORT.md` section B.
**Web / server issues seen, not changed:** `VoidBillReport.jsx` Excel export passes `data` / `totals` instead of `rows` / `totalsRow`; `snapshotBillItems` keeps the old unit price after a menu price change.
**Release:** `flutter build apk --release --dart-define=FLAVOR=prod` (1.0.1+2 built). Play upload still needs the .aab and real privacy / deletion / contact values.
Tests: 264 pass (`go_live_parity_test.dart`, `report_send_parity_test.dart`).

## M25 — 2026-11-27 — SECURITY: previous user's data shown after sign-out / sign-in (FIXED)
- **Symptom:** log out (e.g. manager), log in as a waiter → Orders/Kitchen board still showed the previous session's tickets; floor, menu and per-table tags likewise. Web was fine (page reload drops Redux).
- **Root cause:** `logout()` cleared the token and set auth to null but every non-autoDispose provider (`kitchenProvider`, `floorProvider`, `menuProvider`, `kitchenManualDoneProvider`, per-table family tags, dashboard filter…) lived on in the same `ProviderContainer`. The server was correct — a waiter gets 403 on `GET /kitchen`, so `KitchenNotifier.load()` kept the OLD tickets and only set `error`. Across tenants this also leaked the previous tenant's menu (item ids / prices).
- **Fix (one mechanism, future-proof):** `core/auth/session_reset.dart` — `SessionScope` (root widget in `main.dart`) owns the `ProviderScope` and recreates it under a new key whenever `SessionReset.end()` is called. `AuthState.logout()` and `sessionExpired()` call it after clearing storage → the next session starts from a brand-new container. `apiClientProvider` closes its Dio (`force: true`) on dispose so old in-flight requests are aborted. The "Session expired" notice is carried by `SessionReset.endedByExpiry` (read by `sessionExpiredNoticeProvider`'s initializer); `app.dart` no longer sets it.
- **Rule:** never fix leaks by invalidating a hand-picked provider list; anything session-scoped is wiped by the container reset. Don't keep session data in statics/top-level vars (they would survive it).
- **Gate:** `/orders` = `order` permission + `kitchen` module only (web `/order`). It also admitted `table`/`pos`, giving waiters an Orders tab rendering a ticket feed the server refuses them. `AppShell` tabs are deny-by-default when no user.
- Tests: `test/session_reset_test.dart` (container wiped, resource disposed, expiry notice carried/not repeated) + waiter/cashier case in `gating_test.dart`. 267 pass.

## M26 — 2026-11-27 — Round Off sits under Grand Total
- Order everywhere is now Subtotal → Discount → taxes → **Grand Total (exact) → Round Off → Net Payable (rounded)**, so the round-off reads as the step from the total to what is paid.
- `payment_sheet.dart` Bill Review summary: Round Off moved below Grand Total (it used to sit above it, above the divider).
- `receipt_pdf_a4.dart`: Round Off moved out of the totals list to below Grand Total; with a round-off, Grand Total now shows the exact amount (`grandTotal`, fallback `grand - roundOff`) instead of the rounded one. Thermal `receipt_builder.dart` already used this order — unchanged.

## M27 — 2026-11-27 — Table module web parity pass (split resume, targets, cashier row, print choices)
- **Split Bill reopen (bug):** `showSplitBillSheet` now fetches the table (`RestaurantRepository.table` = `GET /tables/:id`, new) with its orders and resumes from the SERVER session (web `resumeOrStartSplitBill`). It used the floor's stale table, so right after Print All the session was missing → a fresh split drew new bill numbers. The floor reloads whenever the sheet closes (`if (floor.mounted)`), so the next tap on the card resumes the split. A table with a session opens Split Bill for EVERY role (web `handleTableSelect`; the old `billingSettlement` check sent waiters to Table Ops where Add KOT / Make Bill could orphan the split).
- **Merge / Transfer targets** (`moveTargets`, `table_ops_menu.dart`): never a bill-printed or split-session table (web `mergeableTables` / `transferableTables`); bar ↔ dining only when `dineInBarMenuEnabled` (web `sameKindTransferTargets`). Whole-table Transfer now offers Occupied tables like the web (orders move, target keeps its status).
- **Duplicate split payment method blocked** (web + server 2026-11-26, origin/main): payment sheet split legs (error under the legs + Process blocked; "Add source" picks an unused method), Billing Register Settle and Edit.
- **Split Bill:** GSTIN auto-fill (`_gstinField` → `gstLookup`, fallback `companyLookup`; web GstinField) in the bill card and the BTC repeat; **Print All / Reprint ask Thermal | A4** with a Total (web PrintAllSplitBillsDialog; Reprint defaults to A4); A4 = all bills in ONE PDF (`buildA4ReceiptsPdf`, `printA4Receipts`).
- **Print Final Bill / White Bill / NC** open the bill preview first (Thermal | A4, 2 copies; `showReceiptPreview(printerFirst: true)` → thermal Print goes to the shop printer). Bill Printed / table close happen only after it was printed or downloaded (web `onAfterPrint`).
- **Cashier Add KOT row** (`_cashierView`: role contains cashier/biller/billing/cahier, web `isCashierRole`): Disc (`_DiscountSheet` → `appliedDiscountProvider`, picked up by the payment sheet) · Split · Bill (payment sheet Bill Review) · Process Payment (needs Billing & Settlement). Confirmation / KOT Print stay for cashiers too.
- **Post to Room:** hotel Special Instruction banner under the chosen room and at the top of Bill Review for a room-tagged KOT (web ProcessPaymentDialog). Open Item toggle labels = web ("Dine-in (CGST + SGST)" / "Bar (VAT)").
- **Checked and equal (no change):** table card + live summary, reservation card, create/edit/delete table, delete area, Edit KOT (full order screen in edit mode), Print / Cancel / Transfer KOT and item, rate options, item description, On Account, sale type, split per-bill fields (discount %, include-tax, company, payment refs).
- **Left as is, on purpose:** split tax for a BAR order — web Split always uses dine-in GST 5% (`activeOrderType` is 'dine-in' on the table route) while its Make Bill uses VAT; mobile keeps VAT (10%) for a bar order, so its switch is hidden when the tenant is not VAT-registered. Non-GST tenant: no tax switch (agent.md §8; web shows a "No Tax" switch). Process Payment stays 3 steps on mobile (web is one page).
- Tests: `test/table_parity_2026_11_27_test.dart` (8). 275 pass.

## M28 — 2026-11-27 — Restaurant web ↔ mobile sync (both main merges re-checked)
**Real bugs fixed**
- Bar Module: mobile read `printConfig['barModuleEnabled']` (never sent) → Liquor switch / stock links never showed. Use `user.modules.contains('bar-module')`. Rate-tier stock link is now a Liquor Item dropdown (typed text was silently nulled by the server).
- Bar Stock / Excise listed every ledger item → only `isLiquor` rows (web).
- On Account: tendered is NEW money; rule is `balance + tendered ≥ bill` (`core/billing/on_account.dart`). Mobile used to reject a top-up and allow a shortfall.
- Staff: editing a custom-designation member silently made them Waiter; custom role value = lower-cased name, not hyphenated (`features/staff/staff_roles.dart`).
- Reservation clash check never fired (`RegExp` had lost its backslashes); now same-date only (`TableReservation.date`).
- Masters editor switches never redrew (parent `setState` from a sheet → `StatefulBuilder`); new Channel defaulted to the opposite table behaviour.

**Synced from web**
- Billing Register (`reports/data/bill_rules.dart`): edit = admin/manager, none once e-invoiced; printed bill → only admin cancels; room-tagged pending bill cannot be settled here; method filter counts split legs, "Online"/"Guest A/c"; search covers order/table/invoice no; settle split has Add/Remove leg + UPI/Card refs; Edit Bill GSTIN auto-fill.
- Shared GSTIN lookup `core/billing/gstin_lookup.dart` (bill edit, receipt note, supplier master, order guest details).
- Payment: required markers on card/UPI refs; Manager may return to Customer Details after Final Bill; room-service Dine/Bar bill sequence; Print KOT multi-select; thermal bill "POWERED BY SERVEOPS POS".
- Menu: Stock Groups routed in the print-station editor (`menu/station_routing.dart`); ingredient unit dropdown; selling price + margin in recipe summary.
- Masters/Staff: Individual Table switch, Dine In/Bar not deletable, stock unit dropdown, Liquor gated; designation pills; staff card email.
- Reports: GST Wise GSTIN search; NC opens on All; quick ranges (Sale Dashboard, Bar, Excise, Last 30 = −30 days); Bar item filter; Bar/Excise web export columns.
- Dashboard (`dashboard/dashboard_logic.dart`): takings include today's running orders; more ranges ("30 days" is rolling, was calendar month); void audit drill-down; category View all; reservation phone/advance.
- Room Service amount includes tax + status/date/TOTALS. Business date correction = Super Admin, yesterday only.

**Removed options are commented out, not deleted** (user rule: comment out what is not needed): "Assign by Stock Group" sheet, register "Wallet" filter, Category Sale "Online"; Receipt Register source/mode filters (hotel report) kept as a comment.

**Still open:** guest/stay details on room-service bills; add item inside room-service Edit KOT + special instruction; Daily Sales A4 print; styled Excel / inventory xlsx; access-control editor descriptions; merged-order source labels and grouped KOT history; e-invoice QR on A4; KOT vs Billing grain (web hides this report from its menu).
**Audit file corrections** (`WEB_VS_MOBILE_FULL_AUDIT_2026-11-27.md`): "Stock Group rate history wiped" is unreachable (router uses `StockGroupsScreen`); inventory "Export to Tally" is disabled on web; Orders "Print Receipt" only opens the POS.
Tests: `test/web_sync_2026_11_27_test.dart`; 287 pass. Not run on a device.

## M29 — 2026-11-27 — Split Bill (By People) amounts filled and kept balanced
Mobile only (web still opens blank; user asked to leave web as is).
- A new split opens with the table subtotal on Bill 1; adding/removing bills gives equal shares that add up exactly (last takes the paise, `splitShares`). A resumed split keeps its saved amounts; untouched auto amounts follow a late menu-price load.
- Typing an amount adjusts one other bill: the last one, or the one before when the last itself is typed (web moves nothing there). Printed / paid bills never change, also on a bill-count change.
- Files: `tables/split_math.dart`, `tables/presentation/split_bill_sheet.dart`, `test/split_bill_flow_test.dart`. 287 tests pass.

## M30 — 2026-11-27 — Split Bill (By Items): bill count and empty bills (mobile only)
- Bug: bills could be added beyond the number of item lines; each extra one was a full ₹0.00 card that could never be printed or paid, so the order could not complete. Web still behaves this way.
- Max bills = item lines (`_maxBills`); switching to By Items drops the surplus if nothing is printed. An empty bill is a one-line prompt; Print All refuses before printing anything. Each bill card lists its dishes. Dishes on a printed / paid bill cannot be moved, and none can be added to it.
- One line with quantity > 1 still goes to a single bill (same as web). 288 tests pass.

## M31 — 2026-11-27 — Thermal print of several receipts showed only one (mobile only)
- Bug: split-bill Print All / Reprint (and multi-KOT reprint) printed one receipt at a time; with no printer reachable each opened its own preview and waited, so only Bill 1 was visible, and Print / Download covered only that one.
- Fix: `printReceiptsWithFeedback` (`core/print/print_ui.dart`) and `printKotsForOrders` (`tables/kot_print.dart`) collect what the printer did not take into ONE preview (`showReceiptPreview(also: …)`, `buildReceiptsPdf`): "Bill × 3", "1 of 3"…, Print / Download / Copy / Retry cover all. Never open one preview per item in a loop.
- Verified on the Android emulator with sample data (temporary app under another id, removed after): preview showed all 3, system print dialog showed 3 pages. Physical thermal printer not tested.

## M32 — 2026-11-27 — Table feature end-to-end on the emulator (local server, sample data)
**Fixed**
- Thermal preview + PDF had no logo: draw it when `printConfig.printLogoEnabled` (`thermalLogoUrl`, `receipt_pdf.dart` / `print_ui.dart`), KOTs included, like web. A4 uses `a4LogoEnabled`.
- A4: side logo was clipped to a sliver on a short header (min height now); merged tables printed "IN 1+IN 2 + IN 2".
- Item transfer from Table Ops printed no slip / had no "Print transfer slip" tick; both paths now print the "New Order" number (`transferItem` returns it).
- Printed-bill lock now = web `billLocked` (not Super Admin): the step headings bypassed it, a Super Admin was locked, White Bill / NC stayed available; a printed table resumes on Payment with Reprint Final Bill. Test: `printed_bill_lock_test.dart`.
- Floor button reads "Mark as Cleaned".
**Verified on device:** Add / Print / Edit / Cancel / Transfer KOT, transfer table + item, merge, mark cleaned, estimate (thermal + A4), final bill, cash payment + receipt, White Bill, reservation create / 2h block / cancel, table create / edit / delete, Quick Pay, Live Summary, Undo Bill Printed, split Print All. 291 tests pass.
**Not run on device:** NC, card / UPI / bank / BTC / split payments, reservation Open Order / Done, delete area, Bar tab, Open Item, non-super-admin login, a physical printer.
**Server issue (affects web too, not changed):** `tableController.reserveTable` drops `date` from the new entry (and the legacy migration), so M28's "same date only" cannot take effect — every booking is compared as same-day until the server saves it.
**Local dev:** `server/node_modules` lacks adm-zip, archiver, exceljs, node-cron, nodemailer, pdfkit (run `npm install`); the M16 `LOCAL_DEV` blocks are no longer in `server.js`.

## M33 — 2026-11-27 — Remaining table actions on the emulator
**Fixed**
- NC print was titled "White Bill"; now "Non-Chargeable Bill" like web (`ncBill` flag, screen/file title only).
- BTC due slip lacked web's "Please settle the amount at earliest convenience."
- Area delete message said "1 tables".
**Verified on device:** NC, Split Payment, UPI, BTC (needs name + phone), Bank Transfer (bank + UTR on slip), Bar table (VAT), Open Item, reservation Open Order / Done, delete area. 293 tests pass (`due_and_nc_print_test.dart` new).
**Not run on device:** HO Advance (needs a hotel booking), non-super-admin login (widget test only), a physical printer. None of the three fixes above was re-run on the emulator (NC title and due line have tests).

## M34 — 2026-12-01 — Web changes of 25–30 Nov synced (Happy Hour and the rest)
Full map in `WEB_SYNC_2026-12-01.md`. Rules future work must keep:
- **Happy Hour lines** (`tables/happy_hour.dart`): an offer line carries `happyHourOffers` + `regularPrice` (+ `happyHourBuyGet`, `happyHourBill`) and is sent back unchanged; it keeps its price (`tableLinePrice`), has its own cart key, and is never merged with a normal line. Copy KOT = new sale at `normalUnitPrice`, no offer fields. A moved item sends `carriedItems: true`. A normal line never carries these fields.
- Any new way of opening a **table bill** must call `priceTableBill` (`tables/bill_pricing.dart`) first; a take-away bill must be quoted (`quoteHappyHourPrices`) because standalone checkout saves the prices it is sent.
- **Section-wise Bill:** the payment sheet's `_calc` already applies per-section rounding; send `sectionRoundOff: true` only when `_sectionTotals` is set. Print configs get `sectionBill` through `_receipt` / `attachSectionBill`; `receiptToText` renders it.
- **Gates:** `Gate.flags` = tenant switches (`TenantFlags`); `AppUser.flag(key)`.
- **Original/Duplicate:** label decided by the caller (`billCopyLabel`), latched with the two `mark-bill-copy-printed` endpoints after a real print.
- Split Bill now uses the server tax rate (`GET /pos/split-tax-rate`); test fakes must implement `splitTaxRate`.
- Kitchen: role rules are screen-only (server enforces too); served cards hide after 10 s (`servedGone`).
Tests: `test/web_sync_2026_12_01_test.dart`; 314 pass. Not run on a device or against a server.

## M35 — 2026-12-01 — Go-live: server endpoint, in-app update, legal, notifications
> Update download and "Later" behaviour changed on 2026-12-04: see "In-app APK download" at the end of this file.
- **Server URL:** prod default `https://restrohub.tallyaddons.in` (`AppConfig.prodDefaultUrl`). `core/config/server_endpoint.dart` `ServerEndpoint` = saved override (SharedPreferences `serveops.serverUrl`) else build default; loaded in `main()` before `runApp`. Device config, so a static that survives `SessionReset` on purpose. `ApiClient` sets `baseUrl` from `ServerEndpoint.current` on every request; print logo URLs (`print_service.dart`, `print_ui.dart`) and Settings → Server read it too. Never read `dio.options.baseUrl` for URLs again.
- **Hidden Server Settings:** login screen, tap the "S" logo 7× within 4 s → support PIN (`SERVER_SETTINGS_PIN`, default `0450`) → `features/auth/presentation/server_settings_screen.dart` (Test connection = `GET /ping` success:true; prod accepts https only; "Use the default server"). Reachable only while signed out.
- **In-app update:** `core/update/app_update.dart` (`AppUpdate.check` → `GET /api/v1/mobile-app/release`, `package_info_plus` build number, 12 h "Later" snooze per build, manifest `serverUrl` → probe then `ServerEndpoint.set`) and `core/update/update_ui.dart` `UpdateWatcher` in `MaterialApp.router(builder:)`: bottom card (optional) or full-screen block (`build < minBuild`). Download = browser opens the APK URL (no REQUEST_INSTALL_PACKAGES, no new native code). `--dart-define=DISTRIBUTION=store` (set by `tool/build_release.ps1`) turns it off for Play/App Store. Release: `tool/publish_update.ps1 -Notes "a|b" [-MinBuild N] [-ServerUrl …] [-SkipBuild]` → `build/mobile-update/` (APK + release.json). Version now 1.0.2+3 — first build with the updater; install it by hand once.
- **Legal:** Terms & Privacy bundled (`core/legal/legal_texts.dart`, `features/legal/presentation/legal_doc_screen.dart`, routes `/legal/terms`, `/legal/privacy` open while signed out). More → "About & legal" (`/legal`): version, Check for updates, server, Terms, Privacy, Delete my account (email defaults to info@softynex.in). Login: "By signing in you agree to…" links. Company details from softynex.in footer/legal pages (its /legal/* URLs 404 when opened directly — SPA without server fallback — so the app does not link them).
- **iOS:** `Info.plist` gained `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` (image_picker would crash without them), `LSApplicationQueriesSchemes`, `ITSAppUsesNonExemptEncryption=false`.
- **Notifications:** `NotificationBell` (in `notification_sheet.dart`) on Dashboard, Floor, Orders, Kitchen app bars — non-dashboard roles had no way to see alerts. Poll is silent, skips while backgrounded (`AppLifecycleListener`), guards overlap, and stops after 403/404 (server without the routes); opening the sheet always refreshes. Floor counters in the sheet only for users allowed on `/floor`. Badge caps at 99+.
- Tests: `test/go_live_2026_12_01_test.dart` (+10), `release_compliance_test.dart` updated. 328 pass; analyze 0 errors/warnings. Release APK built (67 MB). Not run on a device.

## M36 — 2026-12-03 — Printing through the Softynex Print Agent; direct LAN printing removed
- Removed `core/print/lan/`, its two tests, `LAN_PRINTING.md` and `esc_pos_utils_plus`. Every older note about the local agent, RawBT or LAN printers is obsolete.
- `core/print/print_service.dart` is the only print path: `print(config)` → agent when `printConfig.printAgentEnabled`, else `noPrinterSet` (the receipt sheet / phone print screen). `PrintResult.rest` = parts still needing paper; `retrySend(svc, configs)` (print_ui.dart) is the Retry button.
- `core/print/agent/`: `agent_blocks.dart` (receipt design, a port of the web's), `print_plan.dart` (which printer), `print_agent_api.dart` (/api/v1/printing).
- A web change to the thermal receipt or `printPlan.js` must be mirrored there; `test/print_agent_blocks_test.dart` compares with web-made fixtures.
- Cancel / transfer slips go to the item's station printer (`NoticeSlip.stationId`, `printSlips`), else the phone print screen.
- Pass the SAME config map to Retry: unfinished jobs are remembered on it. Building a new map prints again.
- The phone sends a `requestId` per job, so the server needs the 2026-12-03 change in `printingController.createJobs`.
- Not yet tried on a real phone with a real counter.

## M37 — 2026-12-04 — Table parity: Happy Hour on unsent items, bill lines, zones; sign-in errors
- **Happy Hour before Send KOT** (`tables/happy_hour_cart.dart`): the web saves every tap, the phone keeps the KOT in the cart, so new units are priced through `POST /orders/happy-hour/quote` for DISPLAY only (offer price, chip, "Add 1 Free", subtotal, KOT print price). The cart payload stays at normal prices and the server prices at save. Free claims are checked on the phone with the server's rule (floor(paid / buy) × get); an unearned one shows as charged. Never put quoted prices into the payload.
- Known limit: an "open table" offer whose time just ended is not previewed on new items; the server still applies it at save.
- **Rate picker** shows the offer price (`happyHourPreview`, port of web happyHourPreview.js).
- **Customer bills join repeated lines** (`core/print/merge_bill_lines.dart`, port of web mergeBillLines): text receipt, A4, agent blocks, section bill. Never on a KOT. Compact KOT item names are no longer bold.
- **Channel zones:** a new table order is saved with the table's zone (`channelZone`), as the web does. The kitchen ticket only knows five types, so `createTicket` sends 'dine-in' for a zone.
- Payment sheet: "KOT History" (closed at first). Split Bill payment rows: "Put the rest in the last row".
- **Sign-in errors:** `AuthState.login` must not set the state to loading (the router opens the splash and the login screen, with its message, is lost). A 401 from `/auth/login` or an e-invoice call is a wrong password, not an ended session (`ApiClient.endsSession`). Dio's technical text and HTML error pages are never shown.
- Tests: `table_parity_2026_12_04_test.dart`, `login_error_test.dart`. Not run on a device or against a live server.

### Places where a failure shows no message (found 2026-12-04, NOT fixed — check later)
| Where | What staff do not learn |
|---|---|
| `takeaway_screen.dart` (three `createTicket` calls) | Kitchen ticket not created: the kitchen board may not get the order |
| `payment_sheet.dart` `pinelabsCancel` | The card machine did not accept the cancel |
| `billing_register_screen.dart`, `markFinalPrinted` (two places) | The bill was not marked as printed |
| `billing_register_screen.dart`, payment date | Business date not loaded |
| `payment_sheet.dart`, `split_bill_sheet.dart` GSTIN lookup | Nothing filled in, with no reason |
| `inventory_screen.dart` lists | Unit / ingredient lists stay empty |
| `settings_screen.dart` access control | Permissions list may show empty |

## M38 — 2026-12-04 — Alerts by permission
The server filters the bell, the unread badge and push by the user's access (`project brain/brain.md`, "Alerts by permission"). The phone needs no filter of its own; only the empty-bell text changed.

## In-app APK download and forced updates (2026-12-04)
- `core/update/update_installer.dart` `UpdateInstaller` (singleton) downloads the APK inside the app with `ota_update`, checks `sha256` from the release feed (server passes it through) and opens the Android installer. Download state lives there, not in widgets. iOS still opens the store link.
- `UpdateWatcher` checks at launch, on resume (1 min gap) and every 10 min while open. "Later" is in memory: the card returns after the app is backgrounded or restarted (the 12 h snooze is gone). Required (`minBuild`, release script `-Critical`) blocks; browser fallback only after a failed download.
- "Check for updates" sets `AppUpdate.requested`; the watcher shows the same card.
- Android: `REQUEST_INSTALL_PACKAGES`, provider `${applicationId}.ota_update_provider` (`res/xml/ota_update_paths.xml`), core library desugaring. `DISTRIBUTION=store` builds merge `src/store/AndroidManifest.xml`, which removes the installer permissions.
- Builds 1.0.5+6 and older have no downloader: their next update still goes through the browser.
- Tests: `test/in_app_update_test.dart`.
