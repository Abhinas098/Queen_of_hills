# 05 · Dashboard & Reports

Screens: `DashboardScreen`, `ReportsHubScreen`, `BillingRegisterScreen`, `KotRegisterScreen`, `GenericReportScreen(kind)`.

## 1. Dashboard

| Section | Status | Source |
|---|---|---|
| Date range: Today / Yesterday / 7 days / This month / Custom | 🟡 | One filter drives everything below |
| Hero: total sales, bills, covers, average bill | ✅ | `total.amount`, `total.count`; covers = Σ register `pax` |
| Quick actions | ✅ | Only screens the user may open (permission + module) |
| KPI cards: pending settlement, tables live, covers, kitchen load | ✅ | Pending = Σ register `settlementPending` |
| Live pulse (tables / orders awaiting KOT / kitchen) | ✅ | Tap to open the screen |
| Sales trend | ✅ | `daily-sales` (7 days ending on a single day; the range otherwise) |
| Top dishes | ✅ | Aggregated from register `orderItems` |
| Collections (cash/card/UPI/…) | 🟡 | `collections`; hidden when empty |
| Sales by category | 🟡 | `byCategory`; hidden when empty |

**Important data fact:** `GET /reports/dashboard-summary` returns only `{ total:{count,amount}, byOrderType, byCategory, collections, gst }`. Pending, covers and top dishes are **derived from the billing register**, exactly like the web dashboard (`normalizeDashboardSummary`, contract-tested).

## 2. Reports (all use a date range + search)

| Report | Status | Endpoint | Row shows |
|---|---|---|---|
| Billing register | ✅ | `billing-register` | Bill, guest, method, amount, pending; settle / void |
| KOT register | ✅ | `kot-register` | |
| Cancelled KOTs | ✅ | `kot-register` ×2 | **Full KOT** cancels + **item** cancels (parsed from the order edit log, like web) |
| Daily sales | ✅ | `daily-sales` | Date, food, beverage, bills, pax, net; MTD / avg-per-day strip |
| Food / Beverage / Bar / Bakery / Open-item sale | ✅ | `category-sale` | Item, bill, table, qty, payment, line total |
| Waiter report | ✅ | `waiter-report` | Bills, KOTs, cancelled, discount, net |
| Cashier report | ✅ | `cashier-report` | Bills, cash/card/UPI/BTC, net; cash record + paid-out |
| Repeat guests | ✅ | `repeat-customer-report` | Name, phone, visits, last visit, sales; summary strip |
| GST-wise guests | ✅ | `billing-register?gstOnly` | Company, GSTIN, bill, amount |
| Non-chargeable (NC) | ✅ | `nc-report` | |
| Void bills / Cancelled bills | ✅ | `void-bill-report`, `deleted-bills-report` | |
| Sale dashboard | ⚠️ | `dashboard-summary` | Covered by Dashboard collections + category mix; order-type split not shown |
| KOT vs Billing | 🚫 | — | Hidden on web as well |

Every report has an explicit row mapping in `generic_report_screen.dart` `_spec()` built from the **real field names**. When adding a report: capture its real JSON first (`tool/capture_fixtures.js`), then map fields — never guess keys.

## 3. Pending here (details in `06`)

Excel/PDF export, pagination (needs backend), dashboard heat-map, cancelled-items / reservations modals, NC and void panels, order-type split.
