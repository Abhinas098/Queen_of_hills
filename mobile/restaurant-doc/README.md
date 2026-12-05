# Restaurant Mobile App — Documentation Hub

> Living documentation for the **ServeOps Restaurant Flutter app** (`mobile/`).
> The web app is the functional source of truth; **this folder tracks only the mobile app** and must be
> updated in the same change as the code (see "Keeping this up to date").

Last updated: **2026-10-01** · `flutter analyze`: 0 errors (infos only) · 79 tests passing (incl. table identity/conflict rules)

## Files

| File | What it covers |
|---|---|
| [01-foundation.md](01-foundation.md) | Login, tenant context, permissions, module gating, networking, errors, offline, **design-system consistency rules** |
| [02-floor-orders-kitchen.md](02-floor-orders-kitchen.md) | Tables, taking orders, KOT, orders board, kitchen display, takeaway |
| [03-billing-payments.md](03-billing-payments.md) | Checkout, tax, discounts, split bills, payment methods, billing register |
| [04-menu-inventory-masters-staff.md](04-menu-inventory-masters-staff.md) | Menu, stations, rates, inventory, masters, staff |
| [05-dashboard-reports.md](05-dashboard-reports.md) | Dashboard and every report |
| [07-web-naming-and-workflow.md](07-web-naming-and-workflow.md) | **Web naming glossary, table workflow, status vocabulary (no `preparing`), print plan** — read before touching any label or flow |
| [06-pending-and-how-to-handle.md](06-pending-and-how-to-handle.md) | **Everything on web but not yet on mobile**, and the recommended mobile way to build each |

Older, one-off snapshots (kept for history, not updated): `../MOBILE_FEATURE_AUDIT.md`, `../MOBILE_FEATURE_GAPS.md`.
Change log (what changed, rules learned): `../brain/brain.md`.

## Status legend (used in every file)

| Mark | Meaning |
|---|---|
| ✅ | Done and verified (real-API run and/or automated tests) |
| 🟡 | Done, compiles and data path verified, **screen not yet click-tested** |
| ⚠️ | Partly done — missing parts are listed |
| ⏳ | Pending (exists on web, not on mobile) |
| 🚫 | Not planned / not applicable on mobile |

## Golden rules (read before changing anything)

1. **Web is the reference.** Same business rules, same status names, same terminology. Never invent a status or payment method.
2. **Don't touch the web or `server/` from mobile work.** If the backend is the problem, write it in `06-pending-and-how-to-handle.md` under "Backend notes".
3. **A feature that doesn't apply is absent, not disabled.** No GST rows for a non-registered tenant, no Rates tab without Rate Options, no screen for a module the plan lacks.
4. **Compiler-clean is not correct.** Models must be proven against real server JSON: add/refresh a fixture in `test/fixtures/` and a case in `test/contract_test.dart`.
5. **All money goes through `core/billing/bill_calc.dart`.** Never compute tax or totals inside a widget.
6. **All errors go through `errorMessage()`** — never `e.toString()` in the UI.
7. **All visibility goes through `Gate` / `routeGates`** (permission AND tenant module).
8. **Tenant comes from the login token only.** Never send or store a tenant ID.

## Keeping this up to date (checklist for every change)

- [ ] Update the module file whose feature you touched (status mark + one line of what changed).
- [ ] If you finished something from the pending list, **move it** from `06` into its module file.
- [ ] New API call or payload field? Add it to the module's "API" table.
- [ ] New/changed screen? Confirm it follows the consistency rules in `01-foundation.md` §7.
- [ ] Add a dated line to `../brain/brain.md`.
- [ ] Run `flutter analyze --no-pub lib`, `flutter test --no-pub`.

## How to run (local)

```bash
# backend (local, multi-tenant) — see ../brain/brain.md "M11" for the exact env overrides
cd mobile
flutter run -d web-server --web-port=5173 --web-hostname=localhost --dart-define=API_URL=http://localhost:5000
```

Port 5173 must stay in the backend CORS allow-list. Android emulator uses `http://10.0.2.2:5000`.
