# Second pass, 26/11/2026 (before going live)

Checked by reading both codebases: server calls, table / order / billing controls, print builders, save
fields and report columns. Neither app was run side by side; no phone or printer was used.

**Update, same day:** all of **A (1-9)** and **C** are fixed in the app (see
`.claude/session-notes/2026-11-26-mobile-go-live-parity-fixes.md`). **B (missing features) is still open.**

## A. Fix before going live
| # | Problem | Web | Mobile | Where |
|---|---|---|---|---|
| 1 | Bill drops portion / peg size | prints `200ML` / `300 ml` | not printed | `payment_sheet.dart:431` (`_Line`) |
| 2 | Split bill print drops size and HSN | printed | not printed | `split_bill_sheet.dart:387` |
| 3 | Split bill final amount | `315.00` | `315` (`finalAmountDecimals` never sent) | `split_bill_sheet.dart` / `receipt_builder.dart` |
| 4 | Receipt printed after Settle in Billing Register | CGST + SGST, company/GSTIN, HSN, round off, room, payment refs, bill date | single GST line, none of the others, today's date | `billing_register_screen.dart:1257` (use `registerReceiptConfig`) |
| 5 | Price changed while table is open | dine-in bill uses current menu price (plain dishes) | uses price saved on the order, so totals differ | `payment_sheet.dart:431`; web `activeBillingItems` |
| 6 | Removing a Stock Group or Unit on a menu item | saved | not saved (key omitted, server keeps old value, so old tax rate stays) | `menu_screen.dart:1638`, `:1657` |
| 7 | Time on KOT and bill | `02:30 pm` | `14:30` | `receipt_builder.dart:93`, `:150` |
| 8 | Report export / send has no TOTAL row (all but Billing / BTC / Event / On Account) | has totals | none | `generic_report_screen.dart:2602`, `kot_register_screen.dart:246` |
| 9 | Report columns | KOT Register: S.No, Area, Arrival, Departure, Advance. Cancel KOT: S.No, Area, Arrival, Departure. NC: S.No, Type. Sale / GST-wise / Cancelled Bills: S.No | columns missing | `_exportTable()`, KOT register headers |

## B. Missing features
1. Make Bill: no A4 / Print 2 copies choice.
2. Daily Sales: no thermal Print Receipt.
3. Billing Register: no "Complete in POS" pending rows.
4. Billing Register filters: In-House / Walk-in, E-Invoice, Year / Month.
5. Split bill: no A4 choice on Print All; company details not auto-filled from GSTIN.
6. Post to Room: hotel's Special Instruction for the guest is not shown.
7. Room-service A4 bill: Guest / Stay Details block absent.
8. Inventory: Export to Tally.

## C. Smaller differences
- Bill preview / PDF text shows `HOADVANCE` / `ONACCOUNT` as one word, and no company State / PIN.
- Paid bill covering several KOTs prints only the first order number (web prints all).

---

# ServeOps: Web vs Mobile app (restaurant), 25/11/2026

**How this was checked:** button, menu and tab labels from the web restaurant screens were searched for in
the app, and each real candidate was then confirmed by reading the code. The two apps were **not** run side by
side. Form fields, table columns and dashboard numbers were not compared one by one in this pass.

## 1. Summary: actions and buttons missing in the app

| # | Screen | Missing in the app | Effect on staff | Priority |
|---|---|---|---|---|
| 1 | Make Bill / checkout | **A4** and **Print 2 copies** choice before printing | Checkout prints thermal at once. A4 and 2 copies need Billing Register → Print / Preview | High |
| 2 | Daily Sales Report | **Print Receipt** (thermal day summary) | Cannot print the day summary from the phone | High |
| 3 | Billing Register | **Complete in POS** on a pending row | Staff must find the table themselves | Medium |
| 4 | Inventory → Reports | **Export to Tally** | Tally export only from web | Medium |

### Added after this report (25/11/2026)
- Inventory → Activity → Allotment: **GST % filter**. (Correction: Store and Reports already had it.)
- Cancel KOT items: **Select All Items / Deselect All**.
- Add order: **Visual Photo** view (button beside the menu search, shown when dishes have photos).
- A4 bill: **logo, Payment QR and Review QR**, with the same on/off rules as web.

### Whole pages that exist only on web
| Page | Note |
|---|---|
| Data Backup | Owner / admin task |
| Cloud Sync settings | Owner / admin task |
| Tally Sync: Sales Report and Receipt Report | Accounts task |
| Banquet module | The app is restaurant only |
| Hotel module (rooms, bookings, check-in/out, hotel reports) | The app only has Room Service and Post to Room |
| Super Admin (companies, groups, platform settings) | Not meant for shop staff |

## 2. What is different

| Area | Web | App |
|---|---|---|
| A4 bill for a room-posted order | Guest / Stay Details block | Mostly absent |
| Print Agent address | Blank means this PC | Must be filled in (a phone has no agent of its own) |
| When printing fails | Opens a browser print window | Opens a receipt sheet with Download / Print / Retry |
| Split Bill "Print All" | Thermal or A4 | Normal print path only |
| Split Bill company details | GSTIN auto-fill | Typed by hand (from earlier notes, not re-checked) |
| Billing zero-value bill | Draws a bill number | App refuses to print it |
| Inventory report date range | "Today" can be yesterday before 05:30 IST (web bug) | Uses the local day (correct) |
| Inventory without ledger | Shows sample rows | Shows Purchase only |
| Export buttons | "Export Excel" | One export button asking Excel or CSV |

## 3. Extra in the app
- Offline banner when the connection drops.
- Swipe a kitchen ticket to move it to the next step.
- KOT vs Billing report (hidden on web).
- Receipt Register inside restaurant reports.
- Receipt preview with Download and Share.
- Privacy and legal page with account deletion (needed by Google Play).

## 4. Present in both (checked in this pass)
Tables (add, delete area, merge, transfer, split, reservations), KOT (add, edit, print, cancel, reprint),
Make Bill, White Bill, NC bill, Print Final Bill, Split Bill, Pine Labs terminal, e-invoice (single and bulk),
WhatsApp / Email send, Take Away, Room Service, Channel orders, Kitchen Display with Mark All Ready, Menu with
recipe view, Receipt Notes with cancel and edit log, Cashier opening / actual cash / paid out, Waiter item-wise
sale, audit logs, Access Control, Masters, Staff.

## 5. Printing over Wi-Fi

### Tested
The app's real print code sent jobs to the real print agent (`server/localPrintAgent.js`) at this PC's Wi-Fi
address, 192.168.29.37:3001. Only the last Windows "send to printer" call was replaced, to capture the bytes.

| Test | Result |
|---|---|
| Test Connection | Pass |
| KOT split to counter, bar station and reception copy | Pass, each got the right items |
| Room-service KOT with room number | Pass (after fix) |
| Bill with GST | Pass, CGST / SGST / Round Off match the web rule |
| Wrong print key | Clear error |
| Printer switched off (simulated) | Clear error |
| Wrong IP address | Clear error after about 4 seconds |

**Not tested:** a physical printer (this PC has none), a real phone, logo and QR printing, RawBT.

### Bugs found and fixed
1. **CGST / SGST and Round Off differed from web.** Web rounds tax item by item; the app did not.
   On 400 generated bills, 239 had a different printed total before rounding. The final amount to pay was not affected.
2. **RawBT (Bluetooth) printing could never open RawBT.** The app used a link form that only Chrome understands.
   Fixed; needs one check on a phone with RawBT installed.
3. **Room number missing** from the "Room No" line on room-service tickets and bills.
4. **iPhone:** added the local network permission text needed to reach the printer PC.

### Shop checklist
1. Printer installed in Windows on the shop PC. Its name must match the printer name in settings.
2. Current print agent running on that PC. Open `http://<PC-IP>:3001/health` **from the phone's browser**;
   it should answer `"ok": true`.
3. If it does not answer: allow the agent in Windows Firewall, and check the phone is on the same Wi-Fi
   (not mobile data or a guest network).
4. App → Settings → Print Agent Settings: address `<PC-IP>:3001`, key if one is set → Test Connection.
5. Fix the PC's IP address in the router, so it does not change after a restart.
6. Print one KOT and one bill, and compare them with a bill printed from web.

## 6. Suggested order of work
1. A4 / 2 copies choice at checkout.
2. Daily Sales thermal print.
3. Complete in POS.
4. Tally export.
