# 07 · Web Naming, Workflow, Statuses & Print Plan

> **The mobile app must say the same words and follow the same steps as the web Restaurant module.**
> Code home for every label: `lib/core/naming.dart` (`L` constants, `orderStatusLabel`, `kotStatusLabel`,
> `kotFlow`, `tableStatusStyle`, `orderStatusStyle`, `orderTypeLabel`, `paymentMethodLabel`).
> Never type a label directly in a screen if it exists there; never invent a status name.

Last updated: **2026-10-01**

---

## 1. Status vocabulary (strict)

`preparing` is **not a valid status anywhere**. Sending it to `/orders/:id/status` is rejected by the server
("not a valid enum value"). The web never sends it, so mobile never sends it.

| Where | Valid values | Label shown |
|---|---|---|
| Order (`status`) | `ordering` · `selected` · `pending` · `cooking` · `ready` · `served` · `completed` · `cancelled` | Draft · Placed · Pending · Cooking · Ready · **Completed** (for `served`) · Completed · Cancelled |
| Kitchen ticket (`KitchenTicket.status`) | `cooking` · `ready` · `served` · `cancelled` | Cooking · Ready · Completed (`served`) · Cancelled |
| Table (`status`) | `available` · `occupied` · `reserved` · `cleaning` | Available · Occupied · Reserved · Cleaning |

**How status changes happen (same as web):** the kitchen/orders boards never PATCH the order directly.
They move the **kitchen ticket** with `kotFlow` (`cooking → ready → served`); the server keeps the order in sync.

| Button on the board | Ticket PATCH |
|---|---|
| Mark Ready | `cooking → ready` |
| Mark Served / Complete | `ready → served` |
| Cancel | `→ cancelled` (reason required) |

## 2. Table workflow (same as web)

1. **Floor Operations** → section chips (All · Dining Room · Bar Counter · …) → table cards.
2. **Table card**:
   - Available → tap = open the order screen; button **Add KOT**.
   - Occupied → **Add KOT** (new round for the same table), **Table Ops**, bill chip.
   - Reserved → **Reserve Table / Add New Reservation** details.
   - Cleaning (after payment) → **Mark as Cleaned** → Available.
3. **Add KOT** opens the order screen for that table. Each *Send KOT* creates a **new Order (a "KOT")** on the same table; the table bill is **one checkout by `tableId` over all open orders**.
4. Order screen: **Order Items** · menu search (`Search menu...`) · **Open Item** · **Special Instruction** · **Pax** (required once per occupancy when "Pax Mandatory on KOT" is on) · **Select Waiter / Change waiter**.
5. **KOT Confirmation** dialog ("REVIEW BEFORE SENDING" → "The following KOT will be saved") → **Okay, Send KOT** → KOT is printed (see §5).
6. **Table Ops** menu (`Table Ops`):
   - *Kitchen & KOT Controls*: **Edit KOT** (needs `restaurant-edit-kot`), **Print KOT**, **Cancel KOT**
   - *Table Re-Allocation*: **Transfer KOT** (single item or order), **Transfer Table**
   - *Settlement & Payment* (hidden from waiters): **Split Bill** (by people / by items), **Merge Bill**, **Make Bill**
   - **Undo Bill Printed**, **Edit Table**, **Delete Table**, **Live Summary** (Estimated Bill · Active KOTs · Seated Guests · Dining Duration · Assigned Steward)
7. **Make Bill** → payment sheet: **Bill Review → Customer Details → Payment**. Discount (Overall / Per Item; General / Staff / Promotional; reason mandatory), **Company Bill / Generate GST invoice**, **Print Final Bill** / **Estimate Bill**, **Split Payment**, **White Bill**, **NC — Non-Chargeable**, cash received → change.
8. After payment the table goes to **Cleaning**; **Mark as Cleaned** → Available.

**Bill lock:** once a bill is printed (`finalBillPrinted`) only **Make Bill** is offered unless the user is Super Admin; **Undo Bill Printed** is the way back.

## 3. Naming glossary by module

| Area | Web term (use exactly) | Replaced mobile term |
|---|---|---|
| Nav | POS · Take Away · Kitchen · Table · Order · Menu Item · Inventory · Master · Staff · Print Agent Settings · Restaurant Report | Floor, Orders board, Takeaway, Reports hub |
| POS vs Take Away | **POS** = counter billing screen · **Take Away** = takeaway dashboard | one merged "Takeaway" |
| Order status | Draft / Placed / Pending / Cooking / Ready / **Completed** | Preparing, Served |
| Menu | Menu Items Catalog · Menu Items · Print Stations · Rate Categories · Create New Menu Item · EDIT MENU ITEM · Remove Menu Item · KOT Short Name · Item Code · Prep Time (Mins) · Sub Category | Items, Stations, Rates, New dish |
| Inventory | Purchase · Store · Allotment · Consumption · Reports · Spoilage Report · Transfer Stock · Allot to Kitchen · Record Consumption | Purchases, Activity, Ledger |
| Masters | **Company Master** (suppliers) · Stock Item Master · Location Master · Item Type Master · Unit Master · Add Company / Stock Item / Location / Item Type / Unit · Add First … | Suppliers, Stock items, Item types |
| Staff | **Team Directory** · Add Staff Member · Employee ID · Full Name · Designation / Role · Department · Email Address · Phone Number · Login Password · Save Staff Member | Staff (name+phone only) |
| Billing Register | Billing Register · Settle · Void · Generate E-Invoice · Cancel E-Invoice · Confirm E-Invoice | Settle now |
| Dashboard | per web `Dashboard.jsx` labels (Sale Dashboard stays on web) | – |

Role → default department (web `roleConfig`): Manager → Operations · Cashier → Billing · Waiter → Floor · Chef → Kitchen.

## 4. Menu Item fields (web `Menu.jsx` payload)

Always: `name, description, category(slug), categoryLabel, subCategory, dietaryType(veg|non-veg), price, prepTime, hsn, kotStation, rateOptions`.
Create also sends `status: 'available'`.
Only when the tenant flag is on (absent otherwise — agent.md §8):

| Field(s) | Flag (`printConfig`) |
|---|---|
| `shortName` (KOT Short Name) | `kotShortNameEnabled` |
| `itemCode` | `itemCodeEnabled` |
| `uom`, `allowDecimalQty` | `itemUomEnabled` |
| `rateOptions[{category, price}]` UI | `rateOptionsEnabled` |
| `portionControl` (recipe costing) | module `portion-control` — ⏳ not on mobile yet |

## 5. Print plan

Implemented in `lib/core/print/` (`print_service.dart`, `receipt_builder.dart`, `print_ui.dart`) and `features/tables/kot_print.dart`.

**Tier chain (same order as web `utils.js`) — stop at the first that works:**

1. **Print Agent** — `POST http://<printAgentUrl>/print` with header `X-Print-Key` (needs the phone on the shop LAN; settings in *Print Agent Settings*).
2. **RawBT** (Android) — ESC/POS bytes from `GET /reports/print-receipt-buffer` → `intent:base64,…;scheme=rawbt;package=ru.a402d.rawbtprinter`.
3. **Server print** — `POST /reports/print-receipt`.
4. **On-screen receipt sheet (no-printer fallback)** — when every tier above fails, a bottom sheet opens **automatically** (not a snack) showing the bill/KOT on receipt paper, a banner with the reason, and **Print** (system print dialog — any printer or *Save as PDF*), **Download** (80 mm PDF via the share/save sheet), **Copy**, and **Retry printer** (re-runs the tier chain; the banner turns green on success). Code: `showReceiptPreview` in `print_ui.dart`, PDF in `receipt_pdf.dart` (`pdf` + `printing` packages). The calling flow waits for the sheet to close (so Send KOT → floor, Final Bill → mark printed, White/NC → close table happen *after* staff have seen/saved the document).

**KOT routing:** items are grouped by **Print Station**. The default group uses the whole chain; a group with an *explicit* station tries **only that station's printer through the agent** (no fallback — a Bar ticket must never land in the Kitchen).

**Where printing is wired:** Send KOT (auto), Print KOT (Table Ops), Print Final Bill / Estimate Bill (payment sheet), reprint.
**"Print Final Bill"** = print + `markBillPrinted` snapshot + provisional checkout (bill lock applies afterwards).
Tenant header on the paper is filled by the server (mobile sends only the document body).

**Honest status:** the pipeline is implemented but **not verified on real printer hardware** (RawBT / agent). Verify on a device before release.
**Not yet wired:** Billing Register reprint, Orders board "Print Receipt" — see `06`.

## 6. Rules for anyone adding a screen

1. Look up the web screen first (`client/src/views/restaurant/...`) and copy its titles, field labels, button text and empty states.
2. Reuse `L` constants; add new ones to `naming.dart` (and to the table above).
3. Statuses only from §1. If you need a status change, move the kitchen ticket via `kotFlow`.
4. Optional features: absent when the tenant flag is off.
5. Update this file, the module file (01–05) and `06`, and add a line to `../brain/brain.md`.
