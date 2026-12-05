# ServeOps Restaurant — Full Web ↔ Mobile Functionality Audit (27 Nov 2026)

**Scope:** every restaurant surface in `client/src/views/restaurant/**` compared one-by-one with
`mobile/lib/**`. UI/styling is allowed to differ; functionality, fields, buttons, actions, labels,
report columns and printed content are expected to match. Evidence is `file:line` from static source
review; neither app was driven side-by-side on a device.

**Note on your staged work:** 5 files are staged (`daily_sales_print.dart`, `dashboard_screen.dart`,
`report_columns.dart`, `billing_register_screen.dart`, `generic_report_screen.dart`). This audit
treats them as current mobile state and does not modify them.

---

## 0. What the last two merges added, and mobile status

| Merge / commit | Web change | Mobile status |
|---|---|---|
| `48b95dd` (27/11, main → mobile-dev) | Daily Sales thermal print: prev-month MTD/APD + single-day date dedupe | ✅ present — `core/print/daily_sales_print.dart:26-31,79-87,113-117` (your staged file) |
| `48b95dd` | Split duplicate-method guard + error in Process Payment and Room Service panel | ✅ present — `payment_sheet.dart:991-1002,2459-2464`; `bill_edit_sheet.dart:318-320`; `settle_sheet.dart:137-140` |
| `48b95dd` | Business-date checks / printed-but-unsettled hotel bills | ❌ business-date authorization **not** synced — see §6 A1 |
| `16082aa` (24/11, main → mobile-dev) | Redesigned Process Payment (+1,823), Menu (+1,147), Billing Register (+434), Daily Sales (+592), Channel/Sale-Type/Designation masters, Bar Stock + Excise reports, Communication Settings, ReportExportSendButton | Mostly present. Remaining gaps: Bar Module gate (§5 A1.1), Channel `anyTable` semantics (§5 A2.2–A2.3), station↔stock-group routing depth (§5 A1.5), Excel file richness (§2 D1), auto-send schedule UI (§2 C) |
| `01f3215` (mobile-dev) | A4 totals order Grand Total → Round Off → Net Payable; moveTargets; cashier billing row; discount sheet; session reset | ✅ present — `receipt_pdf_a4.dart:366-390`, `table_ops_menu.dart:692-751`, `table_order_screen.dart:1351-1418,2212-2306`, `core/auth/session_reset.dart` |
| `d3aa253` (mobile-dev) | go-live parity tests + 9 print/report/save fixes | ✅ present — see `WEB_VS_MOBILE_REPORT.md` §A/C |

**Result:** no feature introduced by the two web merges is wholly missing from mobile; the gaps below
are pre-existing divergences plus newer web features mobile has only partially ported.

---

## 1. Tables / Floor / Order taking / KOT / Payment / Split / Bill

### P1
| # | Gap | Web | Mobile |
|---|---|---|---|
| 1 | **On Account shortfall not blocked** — bill can settle with an uncovered balance | `ProcessPaymentDialog.jsx:691-692` (`onAccountAvailable = balance + tendered`, `onAccountSufficient >= total`), `:721-726`, shortfall message `:2512` | `payment_sheet.dart:1043-1057` only checks tendered > 0 and tendered ≤ balance |

### P2
| # | Gap | Web | Mobile |
|---|---|---|---|
| 2 | **A4 Guest/Stay Details block never printed** (code exists but unreachable) | `ProcessPaymentDialog.jsx:826-851,3359`; `utils.js:1058-1067,1195-1216` | `billReceipt()` has no `stayDetails` param (`receipt_builder.dart:108-191`); dead branch `receipt_pdf_a4.dart:79,99-130,322` |
| 3 | **Manager exception to Final-Bill lock** — web lets Manager correct locked guest/discount | `ProcessPaymentDialog.jsx:228-234,277,5337` | `payment_sheet.dart:1295-1299` disables Back unconditionally after `_finalPrinted` |
| 4 | **Room-Service Dine/Bar bill-sequence choice at payment** (mixed order cannot be corrected) | `ProcessPaymentDialog.jsx:321,1991-2007,1110`; `RoomServicePendingPanel.jsx:1071-1081` | no `rsBarBillChoice`; `payment_sheet.dart:575-589` derives only from table/order type |
| 5 | **Per-KOT multi-select reprint** (checkbox, selected total, `Print Selected (N)`) | `PrintKotDialog.jsx:410-418,499-505,528` | `table_ops_menu.dart:424-473` only per-row print + `Print All KOTs` |

### P3 / labels
- Order-level Guest Details GSTIN autofill missing: `OrderPanel.jsx:3066-3078` vs `table_order_screen.dart:646-726`.
- Merged-order source labels under items ("From {table} • Order {no}") not modelled: `BillReceiptDialog.jsx:819-824` vs `receipt_builder.dart:4-31`.
- Reservation conflict ignores date (blocks other days): `ReservationDrawer.jsx:287-289` vs `table_ops_menu.dart:1123-1152`.
- `Card No. *` / `Transaction ID *` shown as "(optional)" on mobile even when tenant requires them: `ProcessPaymentDialog.jsx:2407,2434` vs `payment_sheet.dart:2131,2148`.
- `Print All (N)` / `Reprint All (N)` → mobile just `Print` (`split_bill_sheet.dart:516-519`).
- `Mark as Cleaned` → `Mark clean` (`floor_screen.dart:1074`); `Delete Order` → always `Cancel Order` (`orders_screen.dart:387-388`).
- `POWERED BY SERVEOPS POS` missing from thermal bill (`receipt_builder.dart:483-485`).
- E-invoice IRN QR block exists in A4 code but never fed from restaurant bill payload.
- Grouped KOT History in Bill Review reduced to flat list (`payment_sheet.dart:1390-1446`).

### Confirmed at parity
Floor/table ops (incl. delete area, transfer item/KOT/table, merge, reserve, open item, cancel with
reason, notice slips), order taking (item-code search, UOM/rate pickers, pax/waiter, copy KOT,
confirmation), all payment methods + refs + GST/VAT split + White/NC + final-bill lock + reprint,
split-bill full flow incl. A4/Thermal Print All, GSTIN autofill in payment sheet, duplicate-method guard,
and printed bill fields (HSN, CGST/SGST, round-off, QR codes, reception copy, room banner).

---

## 2. Reports / Billing Register / Daily Sales / Export / Send

### P1
| # | Gap | Web | Mobile |
|---|---|---|---|
| 1 | **Billing Register search fields inverted** — Table/Room/Order/Invoice searches fail on mobile; Guest/Phone/Company searches fail on web | server searches `billNo/orderNo/tableCode/invoiceNumber` (`reportController.js:341-354`) | `billing_register_screen.dart:188-190` searches `billNo/customerName/customerPhone/companyName` |
| 2 | **KOT vs Billing answers a different question** — web rows = open/unbilled KOT sessions projected at live stock-group rates | `KotVsBillingReport.jsx:77-150` | mobile rows = settled register bills with stored tax/discount (`generic_report_screen.dart:505-509,587-619`) |
| 3 | **GST Wise Guest GSTIN search returns nothing** | `GstWiseGuest.jsx:76-82,116-125,438` | `generic_report_screen.dart:476-493,1188-1197` (no `search` param; GSTIN only a tag) |

### P2
| # | Gap | Web | Mobile |
|---|---|---|---|
| 4 | Settle-sheet split legs drop per-leg card/UPI references (`upiTransactionId/upiApp/cardNo/cardUtrId`) | `BillingRegister.jsx:2949-3003` | `settle_sheet.dart:129-133` only `{method, amount}` (Edit sheet does capture them) |
| 5 | Edit Bill GSTIN autofill missing | `BillingRegister.jsx:3417-3431` | `bill_edit_sheet.dart:467` plain field + format check only |
| 6 | **Daily Sales auto-send PDF/Excel schedules** not surfaced in report send sheet | `DailySalesReport.jsx:124-129,1162-1229` | absent (`report_send_sheet.dart`) — mobile keeps schedule in Settings instead |
| 7 | No A4/PDF table print of Daily Sales (only 80 mm thermal) | `DailySalesReport.jsx:284-322`; `reportExport.js:35-122` | `generic_report_screen.dart:3163-3167` → thermal only |
| 8 | Post-print bill lockdown partial — mobile ignores `finalBillPrinted` in `canVoid`, hides e-invoice from everyone after print | `BillingRegister.jsx:2640-2719` | `billing_register_screen.dart:673-688` |
| 9 | Sale Dashboard quick presets missing | `SaleDashboard.jsx:119-156,402-421` | preset rail only on `daily-sales` (`generic_report_screen.dart:1155-1158`) |
| 10 | Bar Stock / Excise quick ranges + Item picker missing | `BarStockReport.jsx:39,157-200`; `ExciseReport.jsx:33,178-221` | generic date + search only |
| 11 | NC Report default hides White Bills | `NcReport.jsx:92` = `all` ("NC & White Bills") | `generic_report_screen.dart:112-113` = `nc`, omits `includeWhiteBill` at `:480-493` |
| 12 | Billing Register payment-mode options differ | `BillingRegister.jsx:141-152` (has **Online**, **Guest A/c**) | `billing_register_screen.dart:586-598` (has **Room**, **HO Advance**, **Wallet**; no Online) |
| 13 | Category Sale has broken extra `online` filter option | server applies verbatim (`reportController.js:926-927`) | `generic_report_screen.dart:998-1001` |
| 14 | Item-name vs bill/table search split into one box | `CategorySaleReport.jsx:499-535` | `generic_report_screen.dart:1159-1181` |
| 15 | Receipt Register has no Source/Payment Mode filters (mobile generic reuse) | `ReceiptRegister.jsx:104-106` | absent |

### P3
- "Last 30 days" off by one: web −30 days (`DailySalesReport.jsx:216-223`), mobile −29 (`generic_report_screen.dart:3261-3264`).
- Web Settle has "Save Cheque Details" confirm step with Edit/Delete; mobile inline only (`settle_sheet.dart:304-308`).
- Web split-settle shows "Balanced ✓"; mobile only "Remaining ₹X" (`settle_sheet.dart:297-303`).
- `roomLeg` gate differs (`BillingRegister.jsx:1289` vs `billing_register_screen.dart:1405`).
- On-screen dates mobile raw `YYYY-MM-DD` vs web formatted.

### Column mismatches (export/send)
| Report | Web | Mobile |
|---|---|---|
| Category Sale | `Rate (₹)`, `Amount (₹)` (`CategorySaleReport.jsx:68,70`) | `Rate (Rs.)`, `Amount (Rs.)` (`report_columns.dart:130,132`) |
| NC | `Value (₹)` (`NcReport.jsx:69`) | `Value (Rs.)` (`report_columns.dart:110,114`) |
| Void/Cancel Bill | `Amount (₹)` (`VoidBillReport.jsx:71`) | `Amount (Rs.)` (`report_columns.dart:180,183`) |
| Bar Stock | 5 cols `Item, Opening, Received, Sold, Closing` (`BarStockReport.jsx:107-113`) | 6 cols + extra **Unit** (`generic_report_screen.dart:2807-2815`) |
| Excise | 8 cols incl. **Receipts (BL)** (`ExciseReport.jsx:118-127`) | extra **Unit**, missing Receipts (BL), shortened labels (`generic_report_screen.dart:2816-2827`) |
| Kot vs Billing | 11 cols incl. `S.No` (`KotVsBillingReport.jsx:225`) | 10 cols, no S.No, different grain (`generic_report_screen.dart:2766-2780`) |
| Sale Dashboard | 3 styled sections (`SaleDashboard.jsx:158-209`) | flat 4-col pseudo-table (`:2781-2805`) |
| Receipt Register | 8 cols incl. `#` (`ReceiptRegister.jsx:69-78`) | 7 cols, no `#` (`:2828-2836`) |

Identical: Daily Sales (12), Billing Register/BTC/Event/OnAccount (24), KOT Register (11), Cancel KOT
(12), GST Wise Guest (9), Waiter (18), Cashier (21), Repeat Customer (9).

### Export/print content
- Web Excel (`reportExport.js:131-203`) has merged title, subtitle, styled/bordered header, alternating fills, frozen header; mobile `xlsx_writer.dart:10-124` has only bold header + data + totals. Daily Sales subtitle `MTD ₹… · APD ₹…` missing on mobile.
- Report send sheet, bill reprint preview (Thermal/A4 + final-print marking), receipt config, totals rows, Daily Sales thermal print (incl. prev-month MTD/APD) — all at parity.

---

## 3. Dashboard

### P1
| # | Gap | Web | Mobile |
|---|---|---|---|
| 1 | **No Classic/Hotel+Banquet command-centre dashboard** | `Dashboard.jsx:1204-1206` → `ClassicDashboard.jsx:70-1474` (hotel KPIs, occupancy, ADR/RevPAR, bans, quotes…) | router always renders restaurant dashboard (`dashboard_screen.dart:202-208`, `app_router.dart:95-143`) — deliberately out of scope per `WEB_PARITY_2026-11-24.md`, still a delta |
| 2 | **Date-range engine much smaller / different semantics** | 9 chart pills + floating filter with Yesterday/Last 3/15/30 days/3/6 m/1/5 y, custom From-To + **Sync Entire Dashboard** (`Dashboard.jsx:1491-1501`, `FloatingDashboardDateFilter.jsx:17-37,203-368`) | Today/Yesterday/7 days/Month/custom only (`dashboard_screen.dart:28-56,283-317`); "Month" = calendar month vs web rolling 30 days (`Dashboard.jsx:105-107`) |
| 3 | **Cancellation/Void Audit drill-down missing**; mobile loss total excludes cancelled items + NC | `Dashboard.jsx:1159-1177,2356-2698` (4 tabs, TOTAL CANCELLATION & VOID LOSS) | 3 count tiles (`dashboard_screen.dart:573-624`) |
| 4 | **Net Sale excludes live orders** (web adds live `Σ price × qty` + live dot + AOV) | `Dashboard.jsx:328-380,393-401,1259-1278` | `dashboard_screen.dart:379,402,804-857` uses settled amount only |
| 5 | **Reservations drill-down reduced** (no phone/date/status, VIEW ALL just goes to floor) | `Dashboard.jsx:2700-2842,2936-2944` | `dashboard_screen.dart:544-571` |
| 6 | **Category VIEW ALL modal / total missing** (mobile caps at 6) | `Dashboard.jsx:1923-1941,2148-2247` | `dashboard_screen.dart:764-800` |
| 7 | **Dashboard banner photo / branding missing** | `ClassicDashboard.jsx:301-405,922-966` + `dashboard-branding` permission | no symbols in mobile; `permissions.dart:31-52` has no key |

### P2
Top/Unselling dishes reduced (rank/tags/price/pagination missing) `Dashboard.jsx:564-689,1531-1755` vs
`dashboard_screen.dart:488-507,1176-1263`; insight panels omit percentages/order counts/total footers
(`Dashboard.jsx:2003-2143` vs `:707-801`); synthetic fallback breakdowns hidden; standalone
Bills/KOT badge card replaced by `n ready • n bills` sub-text.

### Labels
`TODAY'S NET SALE` / `Live Sale` / `AOV` → `TODAY'S TAKINGS • LIVE` / `avg bill`; `SETTLEMENT PENDING`
same; `Occupancy: n%` + `n vacant` → `n% occupied` (vacant gone); `TOTAL COVERS` sub changed;
payment labels `UPI / QR`, `Digital Wallet`, `Bank Transfer` → `UPI`, `Wallet`, `Bank`; channel
`Event` → `Bar`; heatmap `11 AM…10 PM` → `11a…10p`; low-stock label/footer simplified.

### Confirmed at parity
Peak heatmap math/colors/legend (12h/24h), low-stock rule, staff health fallback, covers fallback,
take-away-only tenant routing to takeaway dashboard. Heatmap full-screen modal framing differs only.

---

## 4. Kitchen / Orders / Takeaway / Room Service

### P1
**Room Service panel is not reproduced as a full report:**
- web table columns `S.No | Date | KOT No | Waiter | Guest | Room No | Amount | Status | Action` + TOTALS row + "Bill Pending" chips (`RoomServicePendingPanel.jsx:762-797,846-989`) vs mobile cards with no Date, no status chip, no TOTALS (`room_service_screen.dart:285-337`).
- **Amount mismatch:** web `subtotal + tax` (`RoomServicePendingPanel.jsx:878-892`), mobile `effectiveSubtotal` pre-tax (`room_service_screen.dart:302` — verified).
- Room-service Estimate/Final Bill via shared Thermal/A4 preview missing; mobile goes straight to generic Process Payment (`room_service_screen.dart:247-259`).
- Linked hotel booking never fetched → no Guest/Stay Details on printed room-service bills (`RoomServicePendingPanel.jsx:42,448-480,501-529` vs `restaurant_repository.dart:265-273,338-341`, `payment_sheet.dart:508-570`).
- Bill Sequence Dine/Bar toggle absent (also §1 P2 #4).
- Edit KOT only qty ±, no add-item / per-item cancel with reason (`room_service_screen.dart:176-245`).
- Room picker omits Special Instruction / "paying now" (`OrderPanel.jsx:1142-1185` vs `room_service_screen.dart:79-126`).

### P2
- **Orders screen missing Print Receipt and Delete Order** for un-ticketed orders (`Order.jsx:1071-1139,1222-1260` vs `orders_screen.dart:380-389,667-675`).
- Orders amount/totalItems include cancelled lines on web (`Order.jsx:308-316`) but exclude on mobile (`orders_screen.dart:186-195,345`) — value mismatch.
- KDS: floating right-click Quick Filter badge, collapsible header, derived `TABLE/0001` ticket numbers, `Mark All Ready (n)` count, 9 demo tickets when empty — absent/reduced on mobile.
- Takeaway dashboard: web 5th summary row "Peak hour orders" missing; `View all N orders →` link only >6 on web.
- Takeaway payment breakdown basis differs (web single `paymentMethod`, mobile sums individual columns) — split bills attributed differently.

### P3 labels
`Cooking/Ready/Completed` vs `Mark Ready/Complete` vs KDS `Dish Ready/Serve Table`; `Sizzling` vs `Cooking`;
`Mark as Cleaned` etc. Mobile extras: KDS search/order-type/waiting-time filters, urgent styling; Orders type/area/age filters.

### Confirmed at parity
KDS core (prep parsing, auto-ready, elapsed format, cancel-aware filtering, status tabs, mark-all-ready, swipe, details sheet), Orders core flow, takeaway pending + checkout, guest-detail field set, split duplicate guard, bar/dine VAT+CGST/SGST split.

---

## 5. Menu / Masters / Inventory / Bar / Channel

### P1
| # | Gap | Web | Mobile |
|---|---|---|---|
| 1 | **Bar Module gate reads a field the server never sends** — Liquor toggle/stock links never appear for real bar tenants | `Menu.jsx:804` uses `modules.includes('bar-module')`; `tenantResolver.js:56-57` folds it into modules | `menu_screen.dart:1412` uses `printConfig['barModuleEnabled']` — absent from auth whitelist |
| 2 | **Duplicate Stock Group Master wipes rate history** — editing name/HSN or leaving rate blank replaces `rateHistory` with one entry or `[]`, changing past-dated bill tax | no `/master/stock-group` route; web appends (`Menu.jsx:1300-1314`) | `masters_screen.dart:29,381-405` overwrites; dedicated correct twin `stock_groups_screen.dart:83-88` |
| 3 | **New Channel defaults to opposite table behaviour** | `ChannelMaster.jsx:63,71-76,313-324,413-420` starts `anyTable=false`, inverted "Individual Table" switch | `masters_screen.dart:296-298,459-465` starts `true`, label "Available on any table" |

### P2
| # | Gap | Web | Mobile |
|---|---|---|---|
| 4 | Rate-option stock item free text (typed name silently nulled by server → no auto deduction) | dropdown of ObjectIds `Menu.jsx:2696-2729,3505-3538`; `menuController.js:411` | `menu_screen.dart:2079-2096` free text |
| 5 | Add-item hides KOT Short Code / Item Code when flags off (web only gates Edit) | `Menu.jsx:2456-2497` vs `:3224-3267` | `menu_screen.dart:1831-1846` gates both forms |
| 6 | Ingredient Unit free text vs constrained `GM/KG/ML/L/PCS` select | `Menu.jsx:131,410-433` | `menu_screen.dart:2360-2371` |
| 7 | Station↔stock-group routing: web in-editor checkboxes, exclusive filtering, can clear | `Menu.jsx:1093-1134,3762-3807,3871-3915` | separate one-way sheet `menu_screen.dart:2541-2634` |
| 8 | Portion-cost summary omits Menu Selling Price + Gross Profit Margin % | `Menu.jsx:196-204,540-549` | `menu_screen.dart:2458-2466` 3 chips |
| 9 | Non-ledger tenants lose 4 inventory tabs (web keeps static dummy data) | `Inventory.jsx:31-62` | `inventory_screen.dart:123-134,679-715` Purchase only |
| 10 | All inventory exports are CSV, web real `.xlsx` with title/totals | `ReceiptNoteEntry.jsx:195-217`, `StoreTab.jsx:905-944`, … | `inventory_screen.dart:741-760,1648-1673,2138-2187,2244-2277` |
| 11 | **Export to Tally button missing** from inventory | `ReportsTab.jsx:81-91,430-439` | absent |
| 12 | Receipt-note GSTIN/contact autofill + party filters by GSTIN/contact | `ReceiptNoteDialog.jsx:190-196,347-359,393-399,452-455` | `inventory_screen.dart:1170,1191-1197,1343-1374,1408-1414` |
| 13 | Stock Item category/unit free text + ungated `isLiquor` switch | `StockItemMaster.jsx:51,61,716-815` | `masters_screen.dart:442-449` |
| 14 | Channel row has no inline "Individual Table" toggle | `ChannelMaster.jsx:313-324` | `masters_screen.dart:253-279` |

### P3
Menu image type/size messaging; "No Liquor Items…" hint; web protects dine-in/bar channels from delete;
supplier GSTIN autofill; inventory POS-stock-sync indicator + tab badges; "Today" uses UTC on web vs local
on mobile (IST 00:00–05:30 drift); many label differences (see source audit).

### Confirmed at parity
Menu item data model/payload keys, portion-control internals, UOM factor math, dedicated Stock Groups
screen, tenant gates (UOM/rate options/portion control/ledger), search/filter semantics, masters CRUD for
Supplier/Stock Item/Sale Type/Designation/Item Type/Location/Unit, receipt-note fields & GST math,
allotment/consumption/spoilage fields, reports filters, image upload, sale-type & channel pickers.

---

## 6. Staff / Access Control / Settings / Auth / Profile / Navigation

### P1
**Business date authorization mismatch** — web: Super Admin only, yesterday-only, Day-End lock server-side
(`BusinessDateSection/index.jsx:30-41,49,131-132`); mobile: any Staff-permission role can pick any date
2023 → now+2 (`settings_screen.dart:88-90,136-140,363-380`) — server still rejects, so mobile offers an
action that fails.

### P2
| # | Gap | Web | Mobile |
|---|---|---|---|
| 2 | Custom Designation roles missing from Staff filter pills (only under "All") | `Staff.jsx:220-228` | `staff_screen.dart:30,76-85` hard-coded roles |
| 3 | Forgot / reset password flow absent | `LoginRoutes.jsx:35-39`; `AuthLogin.jsx:222-237` | `login_screen.dart:256-310`; router `:86-89` |
| 4 | Weaker login validation (contact ≥3 chars, password ≥4 vs web regex/whitespace rules) | `AuthLogin.jsx:87-101` | `login_screen.dart:275-276,308-309` |
| 5 | Access-control editor hides description/route/default roles/enabled state | `AccessControl.jsx:379-400,468-478` | `settings_screen.dart:296-327,173-184` |
| 6 | Dashboard branding permission/photo missing (also §3) | catalog `accessControlCatalog.js:214-221`; `ClassicDashboard.jsx:301-405` | absent |
| 7 | Mobile Permits missing keys `hotel-receipt-collection`, `data-backup/restore`, `dashboard-branding` | server catalog | `permissions.dart:31-52` |

### P3
Staff card omits email; delete only via row icon; print/communication "Connected" chips + tips missing;
no standalone routes/deep links for access-control/print/communication settings; many label differences
(Staff titles/hints/snackbars, access-control presets, business-date labels, WhatsApp/Email/print field
labels, `Sign In`/`Forgot Password?` vs `Open my floor`, Logout vs Sign out).

### Confirmed at parity
Staff core fields/actions + search superset; access-control save shape/presets/Super-Admin lock; business
date display; print-agent fields/test/save; per-tenant WhatsApp/SMTP credentials (mobile adds recipients +
auto-send); tenant flags consumed read-only; auth session basics; Profile/legal (mobile richer); all
in-scope web restaurant pages have a mobile entry point.

---

## 7. Prioritised action list

**P1 — money / authorization**
1. Add On Account sufficiency guard (`balance + tendered ≥ total`) + shortfall message — §1 #1.
2. Sync business-date gating to Super Admin + yesterday-only — §6 #1.
3. Fix Billing Register search fields to include table/room/order/invoice (or align server) — §2 #1.
4. Fix Bar Module gate to `user.hasModule('bar-module')` — §5 #1.
5. Stop Stock Group Master rate-history overwrite (remove duplicate or append) — §5 #2.
6. Default new Channel `anyTable=false` / align label — §5 #3.
7. Correct KOT-vs-Billing data grain — §2 #2.
8. Wire GSTIN search for GST Wise Guest — §2 #3.
9. Room Service amount = subtotal + tax — §4.
10. Orders amount include cancelled lines (or align with web) — §4.

**P2 — daily operations / compliance**
Stay-details on A4 bills; Manager lock exception; Dine/Bar bill sequence at payment; per-KOT multi-select
reprint; settle-sheet per-leg card/UPI refs; Edit Bill GSTIN autofill; post-print lockdown parity;
quick presets for Sale Dashboard / Bar / Excise; NC default `all`; Excel file richness; station↔stock-group
routing; inventory Tally export + xlsx + GST autofill; custom designation pills; forgot password.

**P3 — labels/cosmetics** (dozens, listed per module above).

---

## 8. Method / limitations
- Static source comparison with exact evidence; no device/browser run, no printer, no live send.
- Web-only hotel/banquet/super-admin/sync screens are out of scope per the restaurant-only rule, but
  are noted where they affect restaurant bills (stay details, settlement pending, Tally feed).
- Your 5 staged files were left untouched; this document is additive only.
