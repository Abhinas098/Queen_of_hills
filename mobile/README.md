# ServeOps Restaurant — Flutter Mobile App

Premium, mobile-first restaurant operations app for the **ServeOps Restaurant module only**.
Same product identity as the web app (burnt-orange `#FF6B35`, Inter typography, status
semantics) — redesigned for thumbs, not shrunk from desktop.

> The web app is the functional source of truth. Every workflow below reuses the existing
> backend APIs/business rules — no backend logic was duplicated or redesigned.

## Run

```bash
cd mobile
flutter pub get

# IMPORTANT (web only): Chrome must run on a port the backend CORS allowlist
# accepts (server/app.js: 3000 / 5000 / 5006 / 5173). Random ports get
# "Not allowed by CORS" and login can never succeed. Native apps are unaffected.
flutter run -d chrome --web-port=5173 --dart-define=FLAVOR=prod

# Dev (Android emulator → host API, or LAN IP for devices)
flutter run --dart-define=API_URL=http://10.0.2.2:5000
# flutter run --dart-define=API_URL=http://192.168.1.50:5000   # physical device

# Prod
flutter run --dart-define=FLAVOR=prod --dart-define=API_URL=https://restrohub.tallyaddons.in
```

| Define     | Default (dev)        | Purpose                              |
|------------|----------------------|--------------------------------------|
| `FLAVOR`   | `dev`                | `dev` / `prod` config profile        |
| `API_URL`  | `http://10.0.2.2:5000` | Backend base URL (prod default: hosted) |

Auth: `POST /api/v1/auth/login` with `{contactValue, password, isMobile:true}`.
Token + profile go to **encrypted** `flutter_secure_storage` (the tenant is derived from the JWT by the
server — the app never stores or sends `X-Tenant-ID`); only the remembered login
ID uses plain prefs. 401 anywhere → session cleared → login.
The login response is slim (no permissions, no tenant switches), so the app immediately calls
`GET /api/v1/auth/me` and fails the sign-in if it cannot — see `MOBILE_FEATURE_AUDIT.md` §1.

Audit and open items: [`MOBILE_FEATURE_AUDIT.md`](MOBILE_FEATURE_AUDIT.md) ·
[`MOBILE_FEATURE_GAPS.md`](MOBILE_FEATURE_GAPS.md) · change log: `brain/brain.md`.

## Architecture

```
lib/
  main.dart / app.dart
  core/
    config/      AppConfig (flavor, baseUrl, timeouts)
    theme/       AppColors (#FF6B35 identity), AppText, AppSpacing, AppTheme
    network/     ApiClient (Dio: Bearer, timeouts, GET retry, 401 hook)
    storage/     SessionStore (secure vs plain split)
    auth/        Permission keys mirroring the web catalog
    data/        RestaurantRepository — 1:1 with client/src/api/restaurant.js
    router/      go_router + permission-aware bottom nav (Home/Tables/Orders/Kitchen/More)
    utils/       INR/date/coercion formatters
  shared/widgets  StatusChip, DietMark, SearchField, Empty/Error/Skeleton, dialogs
  features/
    auth/        login + session restore (/me) + logout
    dashboard/   KPIs + trend + top dishes + alerts
    tables/      floor grid + order-taking + payment sheet + table ops
    orders/      live order board
    kitchen/     KDS tickets
    takeaway/    takeaway/delivery/bar counter (standalone checkout)
    menu/        items CRUD + stock toggle + stations + rate categories
    reports/     hub + billing register + KOT register + 11 generic reports
    staff/       roster CRUD
    inventory/   receipt notes + store + transfers + consumption + ledger
    masters/     suppliers / stock items / locations / item types / units
    settings/    business date + print agent + access-control viewer + sign out
```

State: `flutter_riverpod` — `AuthState` (session), `FloorNotifier` (tables+orders),
`MenuNotifier` (optimistic stock), `KitchenNotifier`, `CartNotifier` (order-taking cart).
No API calls inside widgets — everything flows through `RestaurantRepository`.

## Web → Flutter → API → Permission map

| Web Restaurant feature | Flutter screen | Mobile workflow | API | Permission |
|---|---|---|---|---|
| Dashboard KPIs, trend, heatmap data | `DashboardScreen` | Greeting, hero Net Sale, pending/occupancy/covers/KOTs, trend, top dishes, alerts, quick actions | `GET /reports/dashboard-summary`, `daily-sales`, `pos/summary` | `dashboard` |
| Floor grid, table status, running bills | `FloorScreen` | Area chips, status filter, search, occupancy bar, table cards | `GET /tables`, `GET /orders?active=true` | `table` / `pos` |
| Create/edit table | Floor `+` / ops | Bottom-sheet form | `POST /tables`, `PUT /tables/:id`, `DELETE /tables/:id` | `table` (mgr) |
| Take order, KOT fire | `TableOrderScreen` | Search menu, steppers, cart sheet, Fire KOT (merges into running order like web) | `POST /orders`, `PUT /orders/:id`, `POST /kitchen` | `order`/`table`/`pos` |
| Order panel / edit KOT | Running-orders tab | Load order into cart, update + re-fire; cancel with reason | `PATCH /orders/:id/cancel`, `PATCH …/items/:itemId/cancel` | `order` (+ `restaurant-edit-kot` intent) |
| Process payment, split bills | `payment_sheet.dart` | Bill no, ₹/% discount, 8 methods, GST details, even-split, pay-later | `GET /pos/next-bill-no`, `POST /pos/checkout`, `split-checkout`, `standalone-checkout` | `pos` (cashier+) |
| Transfer / merge / reserve / clear / bill-printed | `table_ops_menu.dart` | Ops bottom sheet + target pickers | `PUT /orders/:id` (retag), `PUT /tables/:id` (merge), `PATCH /tables/:id/reserve`, `/clear`, `/bill-printed`, `/clear-bill-printed` | `table`/`pos`, undo = super admin |
| Order board | `OrdersScreen` | Status filters, search, elapsed, advance pipeline, cancel | `GET /orders?active=true`, `PATCH /orders/:id/status`, `/cancel` | `order` |
| Kitchen KDS | `KitchenScreen` | Status filter, item done toggles, ready → served | `GET /kitchen`, `PATCH /kitchen/:id/status` | `kitchen` |
| TakeAway counter | `TakeawayScreen` | Type switch, fast add, bill | `POST /pos/standalone-checkout` | `order` |
| Menu management | `MenuScreen` | Search/category/veg, optimistic stock switch, CRUD | `GET/POST/PUT/DELETE /menu`, `PATCH /menu/:id/toggle-stock` | `menu-management` |
| Print stations, rate categories | Menu tabs | Name CRUD | `/menu/stations*`, `/menu/rate-categories*` | `menu-management` |
| Billing register | `BillingRegisterScreen` | Date range, method chips, search, settle BTC, edit intent, void with reason | `GET /reports/billing-register`, `PATCH /pos/transactions/:id/settle`, `/void` | `restaurant-report`, void = `bill-cancel-access` |
| KOT register | `KotRegisterScreen` | Date range, search | `GET /reports/kot-register` | `restaurant-report` |
| Cancel-KOT, daily sales, category sales (food/beverage/bar/bakery/open-item), waiter, cashier, repeat-guest, GST-wise, NC, void, deleted | `GenericReportScreen(kind)` | Date range + search + summary strip | `GET /reports/kot-register?status=cancelled`, `daily-sales`, `category-sale`, `waiter-report`, `cashier-report`, `repeat-customer-report`, `billing-register?gstOnly`, `nc-report`, `void-bill-report`, `deleted-bills-report` | `restaurant-report` (+ `deleted-bills-report`) |
| Staff roster | `StaffScreen` | Role filter, search, add/edit | `GET /staff`, `GET /staff/next-emp-id`, `POST/PUT/DELETE /staff*` | `staff` |
| Receipt notes, store, ledger | `InventoryScreen` | Purchases, transfers, consumption, ledger | `/receipt-notes*`, `/restaurant-inventory-ledger/store*`, `/allotments`, `/consumption`, `/return-spoilage`, `/report` | `inventory` |
| Company/stock/location/type/unit masters | `MastersScreen` | Group chips, name CRUD | `/restaurant-masters/suppliers\|stock-items\|locations\|item-types\|units` | `menu-management` |
| Business date, print agent, access control | `SettingsScreen` | View/change date, agent URL, permission matrix, sign out | `GET/PATCH /business-date`, `GET/PUT /print-settings`, `GET /access-control`, `POST /auth/logout` | mgr-gated per key |

Out of scope (not built, per brief): Hotel module, hotel booking, banquet, Tally sync API.

## Verify

```bash
flutter analyze --no-pub lib   # 0 errors, 0 warnings
flutter test --no-pub          # 74 tests: contract tests on real server responses (test/fixtures),
                               # bill calculator, permission/module gating, cancel-KOT, models
flutter build web --no-pub     # full compile check (Android SDK needed for APK)
```

End-to-end checklist (against a running server): login → dashboard numbers match web →
table → add items → KOT → kitchen marks ready → bill with discount → settle →
register shows bill → void with reason (super admin) → reports match web.
Also exercise: invalid login, airplane mode, expired token, empty floor, bill-cancel
without permission (server 403 surfaced as snackbar).
