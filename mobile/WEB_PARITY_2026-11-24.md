# Restaurant module — Web → Mobile parity pass (2026-11-24)

## Scope & method

- **Merge date:** the Flutter app entered version control in local `main` commit `871c365`
  (2026-10-01). `origin/main` HEAD is `b408e53` (2026-11-24).
- **Compared:** every commit in `871c365..origin/main` that touches
  `client/src/views/restaurant/**`, `client/src/api/restaurant.js`, the restaurant
  controllers/routes/models in `server/`, plus a full file-by-file inventory of all
  96 web restaurant view files and all `mobile/lib/**` files.
- **Changed files:** **only `mobile/`** (per `mobile/DEVELOPER_RULES.md`).
  `server/` and `client/` were not edited. The pre-existing staged local-dev server
  changes were left untouched.
- **Verification:** `flutter analyze --no-pub` → 0 errors / 0 warnings (info-only lints);
  `flutter test` → **153/153 pass**; `flutter build web` → success.

## One-to-one change map

Legend: ✅ implemented in this pass · 🟡 already present before this pass · ⚪ out of scope
(restaurant-only rule / hotel/banquet / device-level), documented so nothing is silently missed.

### 1. New screens & reports (web files added after 2026-10-01)

| Web change (commit) | Web file / endpoint | Mobile implementation | Status |
|---|---|---|---|
| Sale Type Master (ce95504) | `masters/SaleTypeMaster.jsx`, `GET/POST/PUT/DELETE /restaurant-channel-masters/sale-types` | `masters_screen.dart` card + CRUD (`name`, `active`); picker in Pax dialog (`table_order_screen.dart`) and payment sheet; writes `channelType` on order + bill | ✅ |
| Channel Master (732c1c7) | `masters/ChannelMaster.jsx`, `/restaurant-channel-masters/channels` | Card + CRUD (`name`, auto slug `key`, `anyTable`, `active`) | ✅ (CRUD) |
| Custom channel order page `/channel/:key` | `Channel.jsx` | — | ⚪ needs a platform-owned channel screen; CRUD + sale-type picker cover the data contract |
| Designation Master (c961da0) | `masters/DesignationMaster.jsx`, `/staff/designations` | Card + CRUD; staff editor dropdown now loads designations | ✅ |
| Stock Group GST/VAT master (c961da0, 96b5760, b408e53) | `StockGroup.js`, `/menu/stock-groups`, `PATCH /:id/assign-print-station` | Card + CRUD with `hsn`, `taxType`, effective-dated `rateHistory`; item editor group selector; "Assign by Stock Group" in Print Stations tab | ✅ |
| Bar Module (ce95504) | `barModuleEnabled`, `MenuItem.isLiquor`, `StockItemMaster.isLiquor`, `rateOptions[].stockItem/consumeQty` | `barModuleEnabled` read; Liquor Item switch in item editor + stock-item master; per-rate stock item + qty per sale; `isLiquor` parsed on MenuItem | ✅ |
| Bar Stock Report (ce95504) | `report/BarStockReport.jsx`, `GET /restaurant-inventory-ledger/section-report?section=Bar` | `reports_hub_screen.dart` entry + `bar-stock-report` kind (Item, Opening, Received, Sold, Closing, unit); module gate + disabled screen | ✅ |
| Excise Report (ce95504) | `report/ExciseReport.jsx`, ledger report + ML→BL | `excise-report` kind (Brand/Label, Party, Opening, Receipts, Receipts BL, Issues, Closing, Closing BL); module gate | ✅ |
| BTC Report (19/11) | `report/BtcReport.jsx` (register pinned `paymentMethod=btc`) | `btc-report` kind | ✅ |
| Event Report (19/11) | `report/EventReport.jsx` (`isEvent=true`) | `event-report` kind + `eventEnabled` switch in payment sheet + `isEvent` payload | ✅ |
| On Account Report (a3563df) | `report/OnAccountReport.jsx` (`paymentMethod=onaccount`) | `on-account-report` kind | ✅ |
| Receipt Register (6ada5b2) | `GET /reports/receipt-register` | `receipt-register` kind + repository endpoint | ✅ |
| Communication Settings (c54fd2c) | `CommunicationSettings.jsx`, `/whatsapp/recipients`, `/whatsapp/auto-config` | Settings → WhatsApp & Email: API key, SMTP host/port/user/password, recipients CRUD, auto-send PDF/Excel schedules | ✅ |
| Report Export/Send (272664c) | `components/ReportExportSendButton.jsx`, `/whatsapp/send-report(-email)` | "Send report" action on every generic report: PDF/Excel × WhatsApp/Email, gated by `whatsappReportEnabled`/`emailReportEnabled` | ✅ |
| Manual bill send-on-print (e22b4d3) | `POST /transactions/:id/send-whatsapp` / `send-email` | Buttons in payment sheet (after Print Final Bill) and on each Billing Register row | ✅ |

### 2. Payment / billing payload changes

| Web change | Mobile implementation | Status |
|---|---|---|
| On Account method (`onAccountEnabled`, `onaccount`, `customerPhone`, `companyName`, `onAccountTendered`, balance lookup) | On Account tile, debounced `GET /pos/customer-account-lookup`, tendered amount, balance validation, payload fields | ✅ |
| `cardUpiDetailsMandatory` switch | Required card number / UPI transaction ID for single payments **and** each split leg | ✅ |
| Card/UPI/bank references on split legs (`upiTransactionId`, `upiApp`, `cardNo`, `cardUtrId`, `bankName`, `utrId`) | Per-leg fields + payload; existing single-payment detail fields retained | ✅ |
| Provisional split checkout ("Print all split bills") | `splitCheckout(..., provisional: true)` | ✅ |
| NC Report White Bills toggle + `includeWhiteBill=true` | Filter group NC Orders / White Bills / All, row `type` tag | ✅ |
| Daily Sales MTD previous month + day-wise breakdown | `mtdPrevMonth` parsed into report KPI with ↑/↓ indicator; day rows already present | ✅ |
| Password max length 20 | `maxLength: 20` on login + staff password fields | ✅ |
| Bulk e-invoice (`Generate E-Invoices (n)`) | Billing Register app-bar action with one-time credential prompt, loops eligible bills | ✅ |
| `e-invoice` access-control key (363d558) | `Permits.einvoice` added; generate/cancel and bulk action now respect it alongside `einvoiceEnabled` | ✅ |
| `roundOff` on normal checkout | Not sent — web parity (server computes authoritative tax/round-off) | 🟡 |
| `paymentDate` on settle / Payment Date field | Settle sheet has no date field; server derives from `businessDate` | ⚪ low-risk reconciliation field, no money effect |
| Post-print bill lockdown, guest-name/company validation | Already present before pass | 🟡 |

### 3. Reports — presence check (all 19 web menu entries)

`Billing Register`, `KOT Register`, `Cancel KOT`, `KOT vs Billing`, `Sale Dashboard`,
`Daily Sales`, `Food/Beverage/Bar/Bakery/Open Item Sale`, `Waiter`, `Cashier`,
`Repeated Customer`, `GST-wise Guest`, `NC`, `Cancel Bill`, `Cancelled Bills` —
present before this pass. Added now: `BTC`, `Event`, `On Account`, `Receipt Register`,
`Bar Stock`, `Excise`. Every report has KPIs, filters, search, CSV export and a
full-field detail sheet (no web column unreachable).

Not restaurant menu entries (hotel/banquet MIS, deliberately not added): Advance
Receipt Report, Cashier Summary Report, Third Party Ledger, Party Ledger,
Forecast Report, Hotel Repeat Customer Report. ⚪

### 4. Masters — presence check

`Company`, `Stock Item`, `Location`, `Item Type`, `Unit` 🟡; added `Stock Group`,
`Channel`, `Sale Type`, `Designation` ✅. All CRUD through the correct server routes.

### 5. Deliberately out of scope (restaurant-only / hotel / device-level)

- Hotel-only flows: Receipt Collection Register (`/hotel/receipt-collection`),
  `collect-partial-payment` (×3), `day-end-unlock`, Guest Account tag/settle,
  Settlement Date / B2B voucher / OTA columns, `keepRoomTag` (mobile has no hotel module).
- Hotel/banquet dashboards: ClassicDashboard banner upload + weather widget, heat-map,
  reservation modals (mobile has its own reservation panel).
- Device/platform integrations: A4 invoice copies/QR modes, reception-copy printer
  de-duplication, Pine Labs terminal payment, local print-agent discovery beyond URL/key + Test.
- Server-only/Tally: `/sales`, `/receipts` Tally sync endpoints, businessDate on every
  JSON, All-Billing-Register receipt feeds — no mobile UI consumes them.
- Mobile export is CSV via the platform share sheet; web downloads `.xlsx`. The web
  Excel/PDF formatting lives in `utils/reportExport.js` and is not reproducible with
  the available Flutter packages; PDF/Excel **send** is supported via the server.

## Known remaining differences (honest list)

1. **Billing Register edit dialog** does not expose split-leg payment re-tagging or
   the `businessDate` change reason (the web dialog does). The simple payment-method
   re-tag and guest/GST fields are present.
2. **Bar Shop "no KOT, straight to payment"** quick flow and the `/channel/:key`
   order screen are not built; channel data + sale-type picker are.
3. **Mobile bill estimate** still uses flat 5%/10% tax rules; the server recomputes
   tax authoritatively from Stock Group `rateHistory` on `businessDate`, so the
   settled amount is correct but the pre-checkout estimate can differ for a group
   with a non-default rate.
4. **Inventory** filters by item/section/GST and Excel export are not present (CSV is).
5. **Access Control** editor still uses the four built-in role chips; custom designation
   rows are shown in the Staff dropdown but not in the permission matrix.
6. **Report send** uses a generic 3-column payload (Particulars/Details/Amount) rather
   than each report's exact Excel column set; the server still renders a formatted file.

## Correction & second pass (2026-11-24, later the same day)

A follow-up audit found that several items above were marked ✅ / ⚪ but were wrong or incomplete.
Corrections (all fixed in the second pass unless listed under "Still open"):

| Earlier claim | Reality | Now |
|---|---|---|
| Return/Spoilage ✅ | every entry failed (HTTP 400): mobile sent `Spoilage`/`Expired`, server accepts only `return`/`spoilage` | fixed; unit/amount/GST added |
| Masters ✅ | whole hub hidden unless `portion-control`; Channel/Sale Type/Stock Group/Designation unreachable for most tenants | per-master gates |
| Bar Stock / Excise ✅ | shown to every tenant | absent without `bar-module` |
| Cancelled Bills report | ignored `deleted-bills-report` permission | gated |
| Report send ✅ | generic 3-column payload; Billing/KOT Register had no Send; Email bill button hidden by non-existent `emailBillEnabled` | real export columns, Send everywhere, Email fixed |
| Known difference 5 (Access Control chips) | — | server roles incl. custom designations + role presets |
| Known difference 6 (generic payload) | — | fixed |
| ⚪ `/channel/:key`, Pine Labs, reception copy, Payment Date, Room Service, Event | marked out of scope | implemented |
| Cashier "Paid out" | read wrong key (`paidOut`) | `cashPaidOut` |
| Billing permission | waiter-role check only | `restaurant-billing-settlement` |

Also added: Copy KOT / `takeawayBarMenuEnabled` / `hideNormalPriceWithRateOptionsEnabled` / sweet-shop UOM /
`enforceCompanyMaster` switches, QR + logo on Print Agent prints, cancel/transfer slips, Billing Register edit log +
extra fields + Payment Date + settled-receipt print, receipt-note IGST/contact, Spoilage Report, Peak Heatmap,
Generate Key. Details: `project brain/brain.md` §202 and
`.claude/session-notes/2026-11-24-mobile-whatsapp-email-and-parity-pass-2.md`.

**Still open**: cheque image upload, A4 bill print + Thermal/A4 register preview, split-leg re-tagging in the
register edit dialog, bar-shop direct payment, on-device .xlsx export (CSV only).

## Files changed in this pass (mobile only)

`core/data/restaurant_repository.dart`,
`features/auth/presentation/login_screen.dart`, `features/tables/cart_controller.dart`,
`features/tables/presentation/{payment_sheet,table_order_screen}.dart`,
`features/menu/data/menu_models.dart`, `features/menu/presentation/menu_screen.dart`,
`features/masters/presentation/masters_screen.dart`,
`features/staff/presentation/staff_screen.dart`,
`features/settings/presentation/settings_screen.dart`,
`features/inventory/presentation/inventory_screen.dart`,
`features/reports/presentation/{reports_hub_screen,generic_report_screen,billing_register_screen}.dart`,
`WEB_PARITY_2026-11-24.md` (this document).
