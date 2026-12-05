# Happy Hour — Handoff

Read this first when continuing on another PC. Written 2026-11-25.

Detailed design: `project brain/brain.md` §204 to §204.13. Step log: `.claude/session-notes/2026-11-25-happy-hour-menu.md`. Where an early section says something is "not wired yet", a later section replaces it.

## 1. Status

All planned Happy Hour code is written. **No screen (browser click) test and no real print test has been done.** Do not deploy to live yet.

## 2. How to work with me (tell Claude this on the new PC)

These preferences are stored only on the old PC, not in the repo:

- Reply in Banglish (romanized Bengali), short.
- Ask before changing anything (files, installs, processes, config) unless I clearly asked for it.
- Work task by task.

## 3. Setup on the new PC

1. Clone `https://github.com/akashsutradhar06/testing-serveops.git` (private; sign in to that account). Never push to `GAIN2002/ServeOps` unless I ask.
2. `cd server && npm install`, then `cd ../client && npm install`.
3. Create `server/.env` and `client/.env` yourself. They are not in the repo. Variable names are in `README.md` and in how the code reads `process.env`.
4. Run: `server/` → `npm run dev` (port 5000; restarts on code changes). `client/` → `npm start` (port 3000).
5. As Super Admin, edit the company and turn **Happy Hour** on. Multi-tenant mode must be on (`MULTI_TENANT=true`), otherwise the Happy Hour API returns 403.

**Warnings**

- On the old PC, the database addresses in `server/.env` pointed at the **live** server. If you copy that file, every test order, payment and bill number is saved in live data. Use a local or demo database for testing.
- `.gitignore` does not ignore `.env`. Check `git status` before every commit so `.env` is not committed again.
- Old passwords and keys are in the history of the original repo. Change the database password, super admin password and API keys.

### What was left out of the new repo

- All `.env` files, including `mobile/.env.example`
- `.claude/settings.local.json`
- Everything in `server/uploads/` except `.gitkeep` (menu images and logos will be missing)
- Two secret values are replaced by `<REDACTED>`: in `server/utils/defaultUser.js` (set `DEFAULT_USER_PASSWORD` in `server/.env` if that seed user is needed) and in the 2026-09-08 offline-desktop session note
- The old git history (the new repo started with a single commit)
- The temporary test scripts (they were outside the project; see §7)

The first commit also contains earlier work that was uncommitted on the old PC (audit reports: Discount, Modified Bills, Modified KOT, remark popups).

## 4. What was built

- Super Admin switch `Tenant.happyHourEnabled` (default off). Off = no menu, no API, normal prices.
- Sidebar "Happy Hour" (below Inventory): offer list, add, edit, on/off, delete.
- Offer: name, date range, days, time (may run past midnight), channels, categories and/or items, type.
- Types: % off, special price (per item), buy X get Y (same item).
- Time rule: KOT time (default), open table, or bill time.
- Prices applied on dine-in orders and Take Away / Delivery carts.
- "Happy Hour" label and "You saved" on bill preview, thermal, A4, ESC/POS and Billing Register reprint.
- Happy Hour Report under Restaurant Report, with Excel export.
- Fixed an older bug: `createOrder` did not save `isEvent`. This affects every company that uses the Event channel.

## 5. Decisions already made (do not re-ask)

| Topic | Rule |
|---|---|
| Two offers on one item | Both apply |
| Special price + % | Special price first, then % |
| Two % offers | One after another (20% then 10% on 200 = 144) |
| Two special prices | The lower one |
| Rate option / size lines | % off yes, special price no |
| UOM lines | % off only; no special price, no buy-get |
| Open items | No offer |
| Staff / bill discount on offer items | Allowed |
| Buy X get Y | Same item only; latest units are free |
| Buy X get Y counting | Switch per offer: all KOTs of the table (default) or one KOT |
| Time rule | Only one of open table / bill time can be on; both off = KOT time |
| Open table | The order started before the offer ended, so later items also get it (even if it started before the offer began) |
| Bill time | Switch per offer: first bill print (default, price then stays) or payment time |

## 6. Main files

Server

- `models/HappyHourOffer.js`, `models/happyHourOfferRefSchema.js` (line fields)
- `controller/happyHourController.js`, `controller/happyHourReportController.js`, `routes/happyHourRoutes.js`
- `utils/happyHourStatus.js`, `happyHourPricing.js` (price), `happyHourApply.js` (save, recount, bill pricing), `happyHourBuyGet.js`, `happyHourBillTime.js`, `happyHourLine.js`, `happyHourKot.js`
- Changed: `controller/orderController.js`, `kitchenController.js`, `posController.js`, `reportController.js`, `utils/buildEscposBuffer.js`, `models/Order.js`, `PosTransaction.js`, `config/tenantDb.js`, `app.js`, `routes/orderRoutes.js`, `reportRoutes.js`, and the tenant flag wiring files

Client

- `views/restaurant/HappyHour.jsx`, `HappyHourOfferDialog.jsx`, `HappyHourOfferRules.jsx`, `happyHourConstants.js`, `report/HappyHourReport.jsx`, `api/happyHour.js`
- Changed: `tables/utils.js`, `useRestaurantFloor.js`, `RestaurantTablesPOSModule.jsx`, `components/OrderPanel.jsx`, `BillReceiptDialog.jsx`, `ProcessPaymentDialog.jsx`, `RoomServicePendingPanel.jsx`, `tablesoperation/PrintKotDialog.jsx`, `views/restaurant/Dashboard.jsx`, `store/slices/restaurant.js`, routes and menu files

API: `/api/v1/happy-hour/offers`, `POST /api/v1/orders/happy-hour/quote`, `POST /api/v1/orders/happy-hour/bill`, `GET /api/v1/reports/happy-hour-report`

### Rules for future changes

- Code that rebuilds, keys or prices order lines must use the helpers in `tables/utils.js` (`happyHourFields`, `isHappyHourLine`, `orderLineKey`, `normalUnitPrice`). An offer line must never be re-priced to the current menu price or merged with a normal line.
- Code that copies lines into a new order must send `carriedItems: true`, or the server prices them again.
- Any new way of opening a restaurant bill must go through `runAfterBillPricing()`.
- Server prices only newly added units; existing units keep their price.

## 7. Testing done

- Offline server tests with database calls replaced (pricing, saving lines, buy-get, bill time, report, bill rendering): passed.
- API flow against a temporary local MongoDB: 36 of 36 passed (offers, pricing, KOT quantities, checkout, report, Billing Register, buy-get across KOTs and cancel, both bill-time modes, take-away checkout, event flag, and a company with the switch off).
- Client lint (errors) and build passed.
- The test scripts were kept in a temporary folder on the old PC and are **not in the repo**. The projects have no automated test suite.

## 8. Remaining work

### 8.1 Testing (do this first)

Start with the switch **off**: normal order, KOT, split, transfer, payment and print must behave as before. Then with it on:

1. [ ] Offer add, edit, on/off, delete (also on a mobile-width screen)
2. [ ] % off and special price reduce the price when an item is added
3. [ ] Special 150 + 20% on a 200 item = 120
4. [ ] After the offer ends, the same item becomes a separate line at normal price
5. [ ] Open table: an item added after the end still gets the offer
6. [ ] Buy 1 get 1: second unit is 0
7. [ ] 1 + 1 in two KOTs: free with "All KOTs", not free with "one KOT"
8. [ ] Cancelling the paid unit makes the free one paid
9. [ ] Bill time, print mode: print inside the window, pay later, discount stays
10. [ ] Bill time, payment mode: same steps, discount goes
11. [ ] Open the bill from Make Bill, Quick Pay, Generate Bill, Print Bill and Split
12. [ ] KOT quantities, Copy KOT, item transfer, split bill
13. [ ] Take Away: add items and pay
14. [ ] "Happy Hour" and "You saved" on the bill and on Billing Register reprint
15. [ ] Happy Hour Report and Excel
16. [ ] Real browser print and thermal printer

Not tested through the API either: split bill, item transfer, Copy KOT, the open table switch and the one-KOT switch (the last two have calculation tests only).

### 8.2 Check before live

- [ ] Zero-price free lines in Tally export and e-invoice
- [ ] Tax on the discounted price (confirm with the accountant)
- [ ] Excise rules for discounts or free units on liquor in the client's state
- [ ] Rebuild the local print agent (`build-agent.bat`), or it will not print the new lines

### 8.3 Not covered

- Mobile app: bill-time offers are not applied at its billing; the rest of the mobile app is not checked
- Room Service panel: no bill-time check, and Room Service cannot be chosen as an offer channel
- Hotel room bill and WhatsApp bill PDF: no Happy Hour label
- Take Away: Event offers do not apply, because Event is chosen at payment

### 8.4 Known limits

- Table transfer or merge does not recount buy X get Y until the next item change
- Reprinting a "By People" split from Billing Register shows the whole table's saving
- No separate special price for each size or rate option

## 9. Problems already met

| Message | Cause | Fix |
|---|---|---|
| "Could not save the offer" | Server still running old code (new route returned 404) | Restart the server |
| "Could not check Happy Hour prices" on Make Bill | Same | Restart the server |

`node server.js` does not reload code. Use `npm run dev`. If a message still appears after a restart, check the browser Network tab for the failing request.
