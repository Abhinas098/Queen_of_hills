# ServeOps — Client (React Frontend)

**Stack:** React 18 · Vite · MUI v5 · Redux Toolkit · React Router v6  
**Prepared by:** SOFTYNEX OPC PVT LTD

---

## Getting Started

```bash
# Install dependencies
npm install

# Start dev server (http://localhost:3000)
npm run dev

# Production build
npm run build
```

---

## Environment

Copy `.env.example` to `.env` and set:

```env
# Point to your backend
VITE_APP_API_URL=http://localhost:5000        # local dev
# VITE_APP_API_URL=https://restrohub.tallyaddons.in  # production
VITE_APP_BASE_NAME=/
```

---

## Key Concepts

### Authentication
- `src/contexts/JWTContext.jsx` — auth provider. Manages login, logout, super admin login, and user refresh.
- On login the JWT (containing `tenantId`) is stored in `localStorage` as `serviceToken`.
- `src/utils/axios.js` injects `Authorization: Bearer <token>` and `X-Tenant-ID` (when super admin has a company selected) on every request.

### Multi-Tenant Sidebar Filtering
- `GET /api/v1/auth/me` returns `modules: string[] | null` for the logged-in user's company.
- `src/store/accountReducer.js` stores `modules` in Redux state.
- `src/layout/MainLayout/MenuList/index.jsx` hides nav items whose `moduleKey` is not in `modules`.
- If `modules` is `null` (default/single-tenant user), all items are shown.

### Module → Nav Item Mapping

| Nav item | `moduleKey` | Visible for |
|----------|-------------|-------------|
| Take Away | `takeaway` | takeaway, restaurant-takeaway, full |
| POS | `pos` | all plans |
| Kitchen / Table / Order / Inventory | `restaurant` | restaurant plans |
| Menu Item | `restaurant` or `takeaway` | all plans with ordering |
| Staff | `staff` | restaurant, full plans |
| Restaurant Report | `reports` | all plans |
| Banquet Management | `banquet` | hotel-banquet, full |
| Access Management | `staff` | restaurant, full (not takeaway) |

### Take Away Route
`/takeaway` → `src/views/restaurant/TakeAway.jsx`

Renders `RestaurantTablesPOSModule` with:
- `forcePosMode` — skips floor management, goes straight to POS panel
- `lockOrderType` — locked to `take-away`
- `backRoute="/takeaway"` — back/reset navigation returns to `/takeaway` (not the table floor)

### Super Admin
- Login at `/admin/login`
- Lands on `/admin/companies` — company management panel
- Company selector in navbar switches the active tenant context (`X-Tenant-ID` header)
- Super admin sees their own menu (companies page only); regular restaurant menus are hidden

---

## Directory Structure

```
src/
├── contexts/
│   └── JWTContext.jsx          Auth state + login/logout/adminLogin
├── store/
│   └── accountReducer.js       Redux: user, printConfig, modules
├── menu-items/
│   ├── index.js                Menu registry
│   ├── restaurantManagement.js Restaurant + takeaway nav items (with moduleKey)
│   ├── banquetManagement.js    Banquet nav (moduleKey: 'banquet')
│   ├── accessManagement.js     Access control nav (moduleKey: 'staff')
│   ├── dashboard.js            Dashboard nav
│   └── superAdminMenu.js       Super admin only nav
├── layout/MainLayout/
│   ├── MenuList/               Sidebar — filters items by role + modules
│   └── Header/
│       └── CompanySelector/    Super admin tenant picker
├── views/
│   ├── restaurant/
│   │   ├── TakeAway.jsx        Take Away POS panel (forcePosMode)
│   │   ├── Table.jsx           Floor management + Quick Bill drawer
│   │   ├── POS.jsx / POSView.jsx  POS terminal
│   │   └── tables/
│   │       └── RestaurantTablesPOSModule.jsx  Core POS + floor component
│   │           Props: initialOrderType, lockOrderType, forcePosMode, backRoute
│   └── superAdmin/
│       └── CompaniesPage.jsx   Company list + create form
├── utils/
│   ├── axios.js                Axios instance with auth + X-Tenant-ID injection
│   ├── accessControl.js        hasPermission(), normalizeRole()
│   └── route-guard/
│       ├── AuthGuard.jsx       Redirect to /login if not authenticated
│       ├── GuestGuard.jsx      Redirect logged-in users away from /login
│       └── SuperAdminGuard.jsx Block non-super-admins from /admin/* routes
└── routes/
    ├── LoginRoutes.jsx          /login, /admin/login
    └── MainRoutes.jsx           All authenticated routes
```
