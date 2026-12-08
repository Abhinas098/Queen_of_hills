# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

ServeOps is a multi-tenant SaaS for restaurants and hotels (POS, KOT, billing, hotel, banquet, inventory, reports). There are three apps: `server/` (Express 4 + Mongoose 9, CommonJS), `client/` (React 18 + Vite + MUI 7 + Redux Toolkit) and `mobile/` (Flutter).

## Project rules and docs

- [.claude/rules/agent.md](.claude/rules/agent.md) holds the mandatory working rules (grep-based blast radius, UI patterns, session notes, brain updates, sanity checks). Follow them.
- [project brain/brain.md](project%20brain/brain.md) is the detailed design record. It is over 20,000 lines, so read it in chunks, and list `^##` headings to find sections. Section numbers repeat. Later sections near the end can replace earlier ones, so search the whole file for a feature before relying on one section.
- Session summaries go in `.claude/session-notes/`.
- [HAPPY_HOUR_HANDOFF.md](HAPPY_HOUR_HANDOFF.md) holds the status, decisions and remaining work for the in-progress Happy Hour feature. Read it before continuing that work.
- [README.md](README.md) is partly out of date (client start command, dev port, rate limits, structure). Trust `package.json` and `server/app.js`.

## Commands

```bash
# server/ (port 5000)
npm run dev          # nodemon
npm start

# client/ (port 3000)
npm start            # Vite dev server; there is no `dev` script
npm run build        # outputs client/dist
npm run build-stage  # staging build using client/.env.qa
npm run lint         # npm run lint:fix to autofix
npx eslint src/path/to/File.jsx    # lint one file
npm run prettier     # rewrites all of src, so avoid it for small changes
npm run knip         # unused code and dependencies

# mobile/
flutter pub get && flutter run
flutter test test/widget_test.dart
```

The server and client have no automated test suite. Verify changes with lint, a client build and a manual run.

`client/` has both `yarn.lock` and `package-lock.json`. `packageManager` says yarn 1, while the README and deploy steps use npm.

**Database caution:** check where `MONGO_URI` and `MONGO_BASE_URI` in `server/.env` point before running the server or a script. They can point at the live VPS database. Files in `server/scripts/` are manual one-off `node` scripts, and many of them write real tenant data. `testEinvoiceSandbox.js` and `testWbtdclSync.js` are not a test suite.

## Architecture

### Multi-tenancy

- One admin DB holds `Tenant`, super admin and group models (`server/admin/`, `config/adminDb.js`). Each tenant has its own database. `MULTI_TENANT=true` turns this on. With it off, the tenant and module middleware are no-ops, and the default user seed and cloud sync (`/api/v1/sync`) are enabled.
- `middlewares/tenantResolver.js` sets `req.tenant` and `req.tenantDB`, and runs the request inside AsyncLocalStorage (`utils/tenantContext.js`).
- `utils/autoModel.js` is a proxy that routes a model to the current tenant's DB. Check that a model is wrapped with it before using it in tenant code.
- **A new model must also be `require`d in `config/tenantDb.js`.** Tenant connections copy only the schemas registered on the default connection. Changing or removing an index on an existing collection needs a `syncIndexes()` call there.
- Multi-document writes use `withTenantTransaction(req, fn)` from `utils/tenantTransaction.js`, because the session must come from the tenant's connection. Pass the session to every write.
- Background jobs (`server/jobs/`: WhatsApp cron and special-occasion greeting cron, plus booking channel sync) start in `server.js`, outside any request context. They have no `req`, so they open each tenant's connection with `getTenantDB()` from `config/tenantDb.js`.

### Access gates

These are independent of each other:

1. **Plan modules:** `Tenant.modules[]`, mapped from the plan in `admin/provisionClient.js`. The API uses `requireModule` in `app.js`. The client checks `modules` from `useAuth()`, not the plan string.
2. **Role and permission keys:** `middlewares/rbac.js` and `config/accessControlCatalog.js` on the server; `PermissionGuard` and menu filtering on the client.
3. **Per-tenant feature switches:** boolean fields on `Tenant`. The API uses `requireTenantFlag`, and the client uses `TenantFlagGuard` and `tenantFlag` in `src/menu-items/`.

A new tenant flag has to be wired through `tenantModel.js`, `provisionClient.js`, `superAdminController.js` (create and the update allowlist), `CreateCompanyDialog.jsx` and `EditCompanyDialog.jsx`, and **both** `authController.js` (`/auth/me`) and `utils/handleToken.js` (login). The last two build the `printConfig` object separately.

There are three login tiers: tenant users, super admin (picks a tenant through the `X-Tenant-ID` header) and read-only group admin.

### Domain flow

- `Order` is the hub of restaurant operations. `KitchenTicket` is deleted at checkout, so KOT history comes from `Order` (with `Tenant.botEnabled`, from the stored `OrderTicket` documents, see below). `PosTransaction` is the billing record. Settlement, corrections and hotel checkout can update it later, and bill changes are logged for audit reports.
- Hotel code connects to restaurant billing through post-to-room (`controller/hotelBillingController.js`). Banquet bills live on `BanquetReservation` and create no `PosTransaction`. A billing, tax or payment change usually has to be checked in all three, and also in the Billing Register, Tally exports (`/api/v1/tally`, API key auth) and e-invoice/GST reports.
- Bill and document numbers come from atomic counters (`BillSequence`, `utils/documentNumbering.js`). Avoid drawing a number just because a dialog opened.
- The same bill has several renderers: the MUI preview (`BillReceiptDialog.jsx`), browser HTML print (`views/restaurant/tables/utils.js`, `sectionReceiptHtml.js`), plus separate hotel and banquet print builders. Grep for the field you change to find them all. Web printing is through the browser, or, with `Tenant.printAgentEnabled`, through the Softynex Print Agent (`INTEGRATION.md`; `client/src/views/restaurant/printing/` turns the same thermal HTML into agent blocks). The old local Print Agent, RawBT and server ESC/POS were removed on 2026-12-01. The Flutter app prints through the same Print Agent (`mobile/lib/core/print/agent/` is a Dart port of the web receipt and printer routing, so change both), else through the phone's print screen. This is locked: read [.claude/rules/print-agent.md](.claude/rules/print-agent.md) before touching any receipt or print code.
- Tax mode comes from `gstRegistered` and `vatRegistered` (GST wins if both are set). With neither set, no tax is calculated or shown.

### Optional restaurant features (each a tenant switch, default off)

Design in brain.md §257 onwards; later sections and addenda replace earlier ones. The Flutter app has KOT/BOT, staff QR order handling and the separate bar bill (§274), but not Bill Verify or restaurant switching.

- **KOT / BOT (`botEnabled`):** `OrderTicket` documents with their own number series. Every path that changes order lines must call `syncOrderTicketsQuietly` (`utils/ticketDocuments.js`). `utils/ticketRegister.js` is the one place a ticket is valued.
- **QR / NFC ordering (`qrOrderingEnabled`, multi-tenant only):** public API with no login at `/api/v1/public/qr/:tenantKey/:token`, customer site in `client/src/views/dine/`, staff screens in `views/restaurant/qr/`. A request becomes a normal `Order` only on acceptance. One table visit is a `QrSitting`; any new price field in the public status must be stripped for Host mode (`qrPublicController.js`). A new bill field must also be added to `utils/qrInvoice.js`. Never print customer-typed text unescaped.
- **Separate bar bill (`separateBarBillEnabled`):** `POST /pos/checkout` takes `billPart`; see §263 before changing checkout.
- **Bill Verify (`billVerifyEnabled`):** permanent deletion (`utils/billVerify.js`, §258). A new record that points at an `Order` or `PosTransaction` must be handled there.
- **Several restaurants for one admin** is not a tenant switch: `admin/adminAccountModel.js`, §259.

### Client

- The API chain is `src/utils/axios.js` (adds the bearer token and `X-Tenant-ID`; rejects with the response body, not the Axios error) → `src/api/*` → Redux thunks in `src/store/slices/*`.
- Read the user, `modules` and `printConfig` through `useAuth()` (`contexts/JWTContext.jsx`), not through Redux. There is no auth slice in the store.
- A new page usually needs `routes/MainRoutes.jsx`, `menu-items/`, the access control catalog and `utils/menuSearch.js`.
- The app is built on the Berry MUI template. The Firebase, Auth0, AWS and Supabase contexts and the `* copy.jsx` files are leftovers; JWT is the active auth.

## Deployment and branches

- `server/app.js` serves the SPA from `server/dist/`. A client build lands in `client/dist` and is copied there. Steps are in [.claude/deploy-workflow.md](.claude/deploy-workflow.md) (`main` is production, `staging` is staging) and [devops/](devops/).
- `origin` is `akashsutradhar06/testing-serveops`. Never push to `GAIN2002/ServeOps` unless asked.
- Mobile developers work on the `mobile-dev` branch and edit only `mobile/`. See [mobile/DEVELOPER_RULES.md](mobile/DEVELOPER_RULES.md).
