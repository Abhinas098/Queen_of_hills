# 04 · Menu, Inventory, Masters, Staff

Screens: `MenuScreen`, `InventoryScreen`, `MastersScreen`, `StaffScreen`.

## 1. Menu — "Menu Items Catalog"

Tabs: **Menu Items · Print Stations · Rate Categories** (last one only when `rateOptionsEnabled`).

| Feature | Status | Notes |
|---|---|---|
| List, search, category + veg/non-veg filter | ✅ | |
| **Create New Menu Item / EDIT MENU ITEM** | 🟡 | Item Name, Description, Category, Sub Category, Price, Prep Time (Mins), HSN, Dietary Type, KOT Print Station; **KOT Short Name** (`kotShortNameEnabled`), **Item Code** (`itemCodeEnabled`), **UOM + decimal qty** (`itemUomEnabled`), **Rate Options** (`rateOptionsEnabled`) |
| Remove Menu Item | 🟡 | Same title/confirm as web; snackbar "<name> removed from menu" |
| Out-of-stock switch | ✅ | Optimistic, rolls back on failure |
| Print Stations | ✅ | Name **and printer name** (server requires both) |
| Not yet | ⏳ | Portion-control recipe, UOM conversions, image upload (see `06`) |

Field list and flags: see 07 §4.

API: `GET/POST/PUT/DELETE /menu`, `PATCH /menu/:id/toggle-stock`, `/menu/stations*`, `/menu/rate-categories*`.

## 2. Inventory (needs tenant module `restaurant-inventory`)

| Tab | Status | Actions |
|---|---|---|
| Purchase (receipt notes) | ✅ | List, add, edit |
| Store | ✅ | Stock view, **Transfer Stock**, **Allot to Kitchen** |
| Allotment & Consumption | ✅ | Allotments (**tap to edit**), **Record Consumption**, returns & spoilage (web splits these into Allotment / Consumption / Spoilage Report tabs) |
| Reports | ✅ | Ledger |

- Allotment edit needs item, store location, section and quantity > 0 (server validates; message shown).
- A 403/404 from a ledger endpoint means "module off" and is treated as empty; **any other failure is shown as an error** (not "nothing recorded").

API: `/receipt-notes*`, `/restaurant-inventory-ledger/store`, `/store/transfer`, `/allotments` (GET/POST/PATCH `:id`), `/consumption`, `/return-spoilage`, `/report`.

## 3. Masters (needs `portion-control`) — screen title is the master name; buttons "Add Company / Stock Item / Location / Item Type / Unit"

Forms are generated from each master's **real server schema** — an unknown field is silently dropped by the API, so never add an input without checking the schema.

| Master | Fields |
|---|---|
| **Company Master** (suppliers) | name*, GSTIN, contact person, phone, email, address, state, state code, pincode |
| **Stock Item Master** | name*, category, unit, reorder level |
| **Location Master**, **Item Type Master**, **Unit Master** | name* |

API: `/restaurant-masters/{suppliers|stock-items|locations|item-types|units}` (GET/POST/PUT/DELETE).

## 4. Staff — "Team Directory" (needs module `staff`)

| Feature | Status |
|---|---|
| Roster, role filter, search | ✅ |
| **Add Staff Member / Edit Staff Member** | 🟡 Employee ID (auto), Full Name, Designation / Role, Department (defaults from role), Email Address, Phone Number, **Login Password** (blank on edit = keep) → **Save Staff Member** |
| Delete | ✅ |

The web creates the staff member **with login credentials** (email + password used for POS login); mobile now sends the same payload (`empId, name, email, phone, phoneNumber, password, avatar, role, status, department`).

## 5. Pending here (details in `06`)

Portion-control recipe section, UOM conversions, image upload, inventory Excel export and item/section/GST filters, master "active" toggle.
