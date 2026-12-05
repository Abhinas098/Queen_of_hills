# 02 · Floor, Orders, Kitchen, POS & Take Away

Screens: `FloorScreen`, `TableOrderScreen`, `table_ops_menu`, `OrdersScreen`, `KitchenScreen`, `TakeawayScreen` (POS), `TakeawayBillsScreen` (Take Away).

## 1. Features and actions

Names and steps follow the web exactly — see [07-web-naming-and-workflow.md](07-web-naming-and-workflow.md).

| Feature | Status | Actions available on mobile |
|---|---|---|
| Floor Operations grid | 🟡 | Section chips (All / Dining Room / Bar Counter…), status filter, search, Live Feed, running bill + guest count on card, **Create** table |
| **Add KOT** (button on every table card) | 🟡 | Opens the order screen for that table; each Send KOT = a **new Order (KOT)** on the table |
| Order screen | 🟡 | Order Items, Search menu…, Open Item, Special Instruction, Pax, Select Waiter / Change waiter, KOT Confirmation (REVIEW BEFORE SENDING → Okay, Send KOT), Copy KOT |
| Table Ops menu | 🟡 | Edit KOT · Print KOT · Cancel KOT · Transfer KOT (single item) · Transfer Table · Split Bill · Merge Bill · Make Bill · Undo Bill Printed · Edit/Delete Table · Live Summary · Reserve Table |
| Bill lock | 🟡 | Printed bill → only Make Bill (Super Admin exempt); waiters never see Settlement & Payment |
| Delete Area | 🟡 | Only when every table in the area is free |
| After payment | 🟡 | Table → **Cleaning** → **Mark as Cleaned** → Available |
| Orders (Order Management) | 🟡 | Ticket-driven status (cooking → ready → Completed). **`preparing` is never sent** |
| Kitchen Display | 🟡 | Cooking / Ready / Completed columns, ticket PATCH via `kotFlow` |
| POS | 🟡 | Counter billing (Dine-in / Bar / Take Away / Delivery) without a table |
| Take Away | 🟡 | Dashboard of today's takeaway bills |
| Printing | 🟡 | See 07 §5 — pipeline built, **not verified on hardware** |

Legend 🟡 = built to the web workflow and compiles; **not click-tested** (no testing was requested in this pass). Checkout completion cannot be verified on standalone MongoDB.

## 1a. Table feature — verified 2026-10-01 (headless Chrome at 390 px against the local backend)

| Check | Result |
|---|---|
| Floor loads, 12 tables across Dining Room / Bar Counter, status filter + area chips + search | ✅ renders (**fixed**: card used a non-uniform border + borderRadius → Flutter threw on every card, so the floor looked empty) |
| Create Table (area quick-chips, code/name auto-suggested per area & section, duplicate code/name blocked, seats default 1) | ✅ created via UI, success message, card appears |
| Edit Table (code, name, seats, notes; area & section read-only like web) | ✅ |
| Delete Table (web wording, success message, archived server-side) | ✅ |
| Add KOT → order screen → Confirmation → Okay, Send KOT | ✅ order + kitchen ticket created, table → Occupied, card shows ₹ / KOTs / guests |
| Table Ops menu, Cancel KOT (reason mandatory) | ✅ table returns to Available |
| Make Bill → Process Payment opens with all KOT lines | ✅ opens (**completing payment still unverifiable** — needs replica-set MongoDB) |
| Reserve Table | ✅ sheet (Advance Amount required, 0 allowed; time stored as `07:30 PM` like web; <2 h gap blocked, <3 h warns) |
| Mark as Cleaned | ✅ now calls `PATCH /tables/:id/clear` like the web (resets bill draft / printed flag / split session; was a status patch that left stale bill data) |
| API lifecycle (create, duplicate, edit, reserve, complete, clear, status, delete, transfer, merge, cancel item, bill-printed, undo) | ✅ run against the live backend with the exact payloads the app sends |
| Roles | Create / Edit / Delete Table only for Super Admin, Admin, Manager (web `canCreateTables`, server enforces the same) |

Not verified: Split Bill and Merge/Transfer Table were checked at API level only (not clicked through); print needs a real printer.

## 2. Linked records (how screens connect)

```
Table ──► running Order ──► Kitchen ticket (KOT, holds order id) ──► Kitchen board
   │             │                                                     
   │             └──► Orders board (status pipeline)                   
   └──► Payment ──► Bill (register) ──► table cleared
```

- A KOT stores the order id; the Kitchen board shows the order and table.
- Paying a table closes its orders, clears the table and removes its KOTs (done by the server in one transaction).
- Dashboard cards link to Floor, Kitchen, Orders and the Billing Register.

## 3. Statuses (server values, shown as-is)

- Order: `ordering → pending → cooking → ready → served → completed` · `cancelled`
- Kitchen ticket: `cooking → ready → served` · `cancelled`
- Table: `Available`, `Occupied`, `Reserved`, `Cleaning`
- Order type: `dine-in`, `bar`, `take-away`, `delivery`, `room-service`

## 4. API

| Call | Use |
|---|---|
| `GET /tables`, `POST/PUT/DELETE /tables/:id` | Floor and table form (`isBar` accepted) |
| `PATCH /tables/:id/status`, `/clear`, `/reserve`, `/bill-printed`, `/clear-bill-printed` | Table operations |
| `GET /orders?active=true`, `GET /orders?table=:id` | Boards and a table's orders |
| `POST /orders`, `PUT /orders/:id` | Create / edit order |
| `PATCH /orders/:id/status`, `/cancel` (`remark`), `/items/:itemId/cancel` (`reason`) | Status and cancellation |
| `POST /kitchen`, `GET /kitchen`, `PATCH /kitchen/:id/status` | KOT |
| `POST /pos/standalone-checkout`, `GET /reports/billing-register` | Takeaway counter and its bills |

## 5. Rules to remember

- `GET /orders` and `GET /kitchen` return the table / order **populated as an object**; the models extract `_id` (covered by tests).
- Cancelled order lines are `status:'cancelled'` (not a boolean). Kitchen-ticket items use a boolean `cancelled`. Both handled.
- `POST /kitchen` returns **400 "No new items"** when nothing is new — treated as success, not an error.

## 6. Pending here (details in `06`)

Print KOT, single-item transfer, Delete Area, dedicated Edit-KOT screen, Post-to-Room / room-service panel, per-ticket kitchen edit.
