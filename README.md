# ServeOps — Restaurant Management System

**A Product of Softynex Pvt Ltd**

> Proprietary software — see [LICENSE](./LICENSE) for terms.

---

## Overview

ServeOps is a production-grade Restaurant Management System built by **Softynex Pvt Ltd**. It provides a full-stack POS, kitchen, billing, and reporting platform for restaurants with dine-in, bar, take-away, and delivery operations.

Key capabilities:

- **Table & Floor Management** — multi-area table grid, occupancy tracking, merge/split tables, reservations
- **Kitchen Order Tickets (KOT)** — real-time ticket lifecycle from order to dispatch
- **Point of Sale (POS)** — checkout with tax, discount, service charge, split billing, company invoicing
- **GST-compliant Thermal Receipts** — 80mm bill / KOT / payment receipt with HSN codes
- **Bill Number Registry** — atomic MongoDB-backed sequential bill numbers (FY-aware, multi-device safe)
- **Reports** — KOT Register and Billing Register with CSV export
- **Role-Based Access Control** — five roles with granular permission keys
- **Banquet Reservations** — event booking with capacity and menu management
- **Image Asset Manager** — menu item image uploads via Multer
- **Tally Sync API** — dedicated read-only API bridge (`/api/v1/tally`) for syncing billing data into Tally or any accounting software; secured with `x-api-key`

---

## Architecture

```
┌─────────────────────┐        REST API         ┌──────────────────────────────┐
│   React Frontend    │ ──── /api/v1/* ────────► │                              │
│  (Vite + MUI v7)    │      JWT Cookie          │   ServeOps Express Server    │
│                     │ ◄─── JSON responses ──── │   (Node.js + Express 4)      │
└─────────────────────┘                          │                              │
                                                 └──────────────┬───────────────┘
                                                                │ Mongoose
                                                                ▼
                                                   ┌────────────────────────┐
                                                   │   MongoDB              │
                                                   │   (Atlas or local)     │
                                                   └────────────────────────┘
```

The server also serves the production React build as static files from `server/dist/`, so a single Node.js process handles both API and frontend.

---

## Features

- **Multi-area floor view** — Dine-In and Bar grids, table status chips, live running bill display
- **Order lifecycle** — `ordering → pending → preparing → ready → completed`
- **Split billing** — By People (custom subtotals per bill) or By Items (item-wise assignment); each split bill gets its own `PosTransaction` record in the Billing Register
- **Company bills** — per-bill GST invoice with company name, GSTIN, and billing address; `billingAddress` stored on every transaction
- **Tax engine** — configurable GST rate per order type (dine-in / bar / take-away / delivery)
- **Thermal print** — estimate, BILL COPY, KOT, and PAID receipt via browser print popup
- **HSN compliance** — HSN code column on all non-KOT receipts; items without HSN show `—`
- **Unit of measure** — `unit` field on every `MenuItem` (default `"Nos"`); exposed in Tally sync and billing register
- **Round-off** — `roundOff` stored on every `PosTransaction`; used to compute `netPayable` for Tally
- **Sequential bill numbers** — `SO/YY-YY/NNN` format, stored in MongoDB, atomic `$inc` upsert, resets each financial year (April)
- **Settlement pending (BTC)** — pay-later flow with DUE receipt; party details (name, phone, company, GSTIN, address) can be filled/updated at settlement time; `btcSettledAt` timestamp recorded
- **Banquet module** — create/manage event reservations with guest count and notes
- **Access control** — per-user permission keys managed by Super Admin / Manager
- **Tally Sync API** — `GET /api/v1/tally/sales` returns structured billing data (party, items with HSN + unit, CGST/SGST split, round-off, BTC status, sales ledger) secured with `x-api-key`; no browser session needed

---

## Tech Stack

### Backend

| Layer | Technology |
|---|---|
| Runtime | Node.js 18+ (CommonJS) |
| Framework | Express 4 |
| Database | MongoDB via Mongoose 9 |
| Auth | JWT (httpOnly cookie) + bcryptjs |
| File upload | Multer |
| Security | Helmet, CORS, express-rate-limit |
| Logging | Morgan |

### Frontend

| Layer | Technology |
|---|---|
| Framework | React 18 + Vite |
| UI Library | MUI v7 (Material UI) |
| State | Redux Toolkit |
| HTTP | Axios |
| Charts | ApexCharts |
| Date | Day.js |

---

## Project Structure

```
ServeOps/
├── README.md
├── docs/
│   └── API-GUIDE.md                 ← Full API reference (all endpoints + Tally)
├── client/                          ← React frontend (Vite)
│   └── src/
│       ├── api/                     ← Axios API wrappers
│       │   └── restaurant.js
│       ├── store/
│       │   └── slices/
│       │       └── restaurant.js    ← Redux thunks
│       └── views/
│           ├── restaurant/
│           │   ├── tables/          ← POS module (floor, orders, billing)
│           │   │   ├── RestaurantTablesPOSModule.jsx
│           │   │   ├── useRestaurantFloor.js
│           │   │   ├── utils.js     ← thermal receipt builder
│           │   │   ├── components/
│           │   │   │   ├── BillReceiptDialog.jsx
│           │   │   │   ├── ProcessPaymentDialog.jsx
│           │   │   │   ├── OrderPanel.jsx
│           │   │   │   ├── MenuList.jsx
│           │   │   │   └── TableGrid.jsx
│           │   │   └── tablesoperation/
│           │   │       ├── SplitBillDialog.jsx
│           │   │       ├── MergeTableDialog.jsx
│           │   │       └── ...
│           │   └── report/
│           │       ├── KOTRegister.jsx
│           │       └── BillingRegister.jsx
│           └── banquet/
└── server/                          ← Express backend
    ├── server.js                    ← Entry point
    ├── app.js                       ← Express app, routes, middleware
    ├── config/
    │   └── db.js                    ← MongoDB connection
    ├── models/
    │   ├── User.js
    │   ├── RestaurantTable.js
    │   ├── MenuItem.js              ← unit field (default "Nos")
    │   ├── Order.js
    │   ├── KitchenTicket.js
    │   ├── PosTransaction.js        ← billingAddress, roundOff, btcSettledAt
    │   ├── BillSequence.js          ← Atomic bill number counter
    │   ├── StaffMember.js
    │   ├── BanquetReservation.js
    │   ├── ImageAsset.js
    │   └── AccessControl.js
    ├── controller/
    │   ├── authController.js
    │   ├── userController.js
    │   ├── tableController.js
    │   ├── menuController.js
    │   ├── orderController.js
    │   ├── kitchenController.js
    │   ├── posController.js         ← checkout, split-checkout, standalone-checkout, bill-no, settle
    │   ├── reportController.js      ← KOT register, billing register
    │   ├── tallyController.js       ← Tally sync (getTallySales, getTallySaleById)
    │   ├── staffController.js
    │   ├── banquetController.js
    │   ├── imageAssetController.js
    │   └── accessControlController.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── userRoutes.js
    │   ├── tableRoutes.js
    │   ├── menuRoutes.js
    │   ├── orderRoutes.js
    │   ├── kitchenRoutes.js
    │   ├── posRoutes.js
    │   ├── reportRoutes.js
    │   ├── tallyRoutes.js           ← /api/v1/tally (x-api-key protected)
    │   ├── staffRoutes.js
    │   ├── banquetRoutes.js
    │   ├── imageAssetRoutes.js
    │   └── accessControlRoutes.js
    ├── middlewares/
    │   ├── auth.js                  ← JWT isAuth guard
    │   ├── rbac.js                  ← Role + permission key check
    │   ├── tallyAuth.js             ← x-api-key guard for Tally routes
    │   ├── errorMiddleware.js
    │   ├── catchAyncError.js
    │   └── uploadImageAsset.js      ← Multer config
    └── utils/
        ├── roles.js                 ← ROLES enum + normalizeRole
        └── defaultUser.js           ← Seed super admin on first boot
```

---

## Roles

| Role | Access level |
|---|---|
| `super admin` | Full access — all modules, user management, access control |
| `manager` | All restaurant operations, staff, menu management |
| `cashier` | POS, billing, tables, orders, reports |
| `waiter` | Tables, orders, kitchen tickets, POS (limited) |
| `chef` | Kitchen tickets only |

---

## API Endpoints

### Auth — `/api/v1/auth`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/login` | Public | Sign in, sets JWT cookie |
| POST | `/logout` | JWT | Clear session |
| GET | `/me` | JWT | Current user profile |

### Users — `/api/v1/users`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | Super Admin, Manager | List users |
| POST | `/create-user` | Super Admin, Manager | Create user |
| GET | `/:id` | Super Admin, Manager | Get user |
| PUT | `/update-user/:id` | Super Admin, Manager | Update user |
| PUT | `/deactivate/:id` | Super Admin, Manager | Deactivate user |
| PUT | `/reactivate/:id` | Super Admin, Manager | Reactivate user |
| PUT | `/user-password-change/:id` | Super Admin, Manager | Change password |
| DELETE | `/user-delete/:id` | Super Admin, Manager | Delete user |

### Menu — `/api/v1/menu`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | All | List menu items |
| POST | `/` | Super Admin, Manager | Create item |
| PUT | `/:id` | Super Admin, Manager | Update item |
| PATCH | `/:id/toggle-stock` | Super Admin, Manager | Toggle availability |
| DELETE | `/:id` | Super Admin, Manager | Delete item |

### Tables — `/api/v1/tables`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | All | List tables |
| POST | `/` | Super Admin, Manager | Create table |
| PUT | `/:id` | Super Admin, Manager | Update table |
| PATCH | `/:id/status` | All | Update table status |
| PATCH | `/:id/reserve` | All | Reserve table |
| PATCH | `/:id/clear` | All | Clear table |
| DELETE | `/:id` | Super Admin, Manager | Delete table |

### Orders — `/api/v1/orders`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | All | List orders |
| POST | `/` | All | Create order |
| PUT | `/:id` | All | Update order items |
| PATCH | `/:id/status` | All | Update order status |
| DELETE | `/:id` | Super Admin, Manager | Delete order |

### Kitchen — `/api/v1/kitchen`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | All | List KOTs |
| POST | `/` | All | Raise KOT |
| PUT | `/:id` | All | Update KOT |
| PATCH | `/:id/status` | All | Update KOT status |
| DELETE | `/:id` | Super Admin, Manager | Delete KOT |

### POS — `/api/v1/pos`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/summary` | All | POS dashboard summary |
| GET | `/transactions` | All | List transactions |
| GET | `/transactions/:id` | All | Get transaction |
| POST | `/checkout` | Manager, Cashier | Single-bill checkout (saves billingAddress, roundOff) |
| POST | `/split-checkout` | Manager, Cashier | Split-bill checkout (N transactions) |
| POST | `/standalone-checkout` | Manager, Cashier | Take Away / Delivery / Bar checkout (no table) |
| GET | `/next-bill-no` | All | Next sequential bill number from DB |
| PATCH | `/transactions/:id/settle` | Manager, Cashier | Settle BTC — updates payment method, party details, stamps btcSettledAt |

### Reports — `/api/v1/reports`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/kot-register` | Super Admin, Manager, Cashier | KOT register with filters |
| GET | `/billing-register` | Super Admin, Manager, Cashier | Billing register with filters |

### Staff — `/api/v1/staff`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/` | Super Admin, Manager | List staff |
| POST | `/` | Super Admin, Manager | Add staff member |
| PUT | `/:id` | Super Admin, Manager | Update staff member |
| DELETE | `/:id` | Super Admin, Manager | Remove staff member |

### Banquet — `/api/v1/banquet`

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| GET | `/meta` | Banquet permission | Hall and slot metadata |
| GET | `/` | Banquet permission | List reservations |
| POST | `/` | Banquet permission | Create reservation |
| GET | `/:id` | Banquet permission | Get reservation |
| PUT | `/:id` | Banquet permission | Update reservation |

### Tally Sync — `/api/v1/tally`

> Auth: `x-api-key` header (not JWT). Set `TALLY_API_KEY` in `.env`. Covers Restaurant, Hotel, and Banquet — each with its own Sales Voucher / Receipt Voucher endpoints (`/sales`, `/hotel/sales`, `/banquet/sales`, `/receipts`, `/hotel/receipts`, `/banquet/receipts`, plus `/hotel/other-services` and `/hotel/reservations` / `/banquet/reservations`).

See **[`docs/TALLY-API-GUIDE.md`](./docs/TALLY-API-GUIDE.md)** for the complete, standalone Tally integration guide (every endpoint, example request/response, and field-to-ledger mapping — self-contained, suitable for handing to an accountant or the Tally integrator directly). [`docs/API-GUIDE.md`](./docs/API-GUIDE.md) covers the rest of the ServeOps API.

---

## Bill Number System

Bill numbers follow the format **`SO/YY-YY/NNN`** (e.g. `SO/26-27/001`).

- The counter is stored in the `BillSequence` MongoDB collection — **one document per financial year**
- MongoDB `$inc` with `upsert` is atomic — concurrent requests from multiple terminals never produce the same number
- The sequence auto-resets each April when a new FY starts (`SO/27-28/001`)
- Bill numbers are fetched from the server when the payment dialog opens; the same number is used on both the printed bill and the saved transaction

**To reset the counter for testing:**
```js
db.billsequences.drop()
```

---

## Setup

### Prerequisites

- Node.js 18+
- MongoDB Atlas cluster or local MongoDB instance

### Installation

```bash
# Install server dependencies
cd server
npm install

# Install client dependencies
cd ../client
npm install
```

### Environment Variables

Create `server/.env` — never commit real values to GitHub:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/serveops
JWT_SECRET=<generate: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))">
JWT_EXPIRE=30d
COOKIE_EXPIRE=30

# SMTP (for email notifications)
SMTP_HOST=mail.yourdomain.com
SMTP_PORT=465
SMTP_USER=noreply@yourdomain.com
SMTP_PASS=<smtp-password>

# Tally Sync API key — share only with the Tally integration tool
# Generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
TALLY_API_KEY=<your-generated-key>
```

### Run (Development)

```bash
# Terminal 1 — backend
cd server
npm run dev

# Terminal 2 — frontend
cd client
npm run dev
```

Frontend dev server: `http://localhost:5173`  
Backend API: `http://localhost:5000`

### Build & Deploy (Production)

```bash
# Build frontend into server/dist
cd client
npm run build

# Start server (serves API + static frontend)
cd ../server
npm start
```

A single process at `http://host:5000` handles both API and the React SPA.

---

## Rate Limits

| Scope | Limit |
|---|---|
| Auth (`/api/v1/auth`) | 5,000 req / min |
| All other API routes | 2,000 req / min |

---

## Documentation

| File | Contents |
|---|---|
| `README.md` | Project overview, setup, architecture, endpoint summary |
| [`docs/API-GUIDE.md`](./docs/API-GUIDE.md) | Complete API reference — every endpoint, request body, response shape, Tally field mapping, error codes, Postman setup |

---

## License

This software is proprietary and confidential.  
Copyright © 2026 **Softynex Pvt Ltd**. All Rights Reserved.

Unauthorized copying, distribution, or use of this software is strictly prohibited.

---

<p align="center">
  Built with care by <strong>Softynex Pvt Ltd</strong>
</p>
