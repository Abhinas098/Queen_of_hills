# Restaurant Module — Web-Parity + Smooth UI Checklist
> Scope: ONLY `mobile/lib` restaurant surfaces. No hotel / banquet / server / client changes.
> Web truth: `client/src/views/restaurant/**` + `server/controller/{pos,order,kitchen,menu,report}Controller.js`
> Goal: feather-light 60fps, quiet motion, actions + fields match web.

## A. Motion / lightness (all restaurant screens)
- [x] Warm paper theme, single soft shadow, ink buttons (done earlier)
- [x] Custom dock nav, staggered entrance, Pressable 0.97 (done earlier)
- [ ] Floor grid: RepaintBoundary + const cards + 160ms press, no heavy blur
- [ ] Menu/order lists: ListView.builder, cached thumbs 62px, entrance index stagger
- [ ] Payment sheet: DraggableScrollableSheet 0.96, step AnimatedSwitcher, no jank
- [ ] Charts: fl_chart thin grid, no animation spam, RepaintBoundary

## B. Floor / tables (`floor_screen`, `table_ops_menu`, `floor_state`, `table_actions`)
- [x] Reservation notes field (web has notes/special-request) — add + send
- [x] Reserved card countdown + advance chip (web `12m / 1h 5m / Xm ago`) — display only
- [x] TableCard live-summary stays, add RepaintBoundary + press scale
- [ ] Print toggles: cancellation-notice + transfer-slip switches (default on)
- [x] Manager locked-guest exception — NOT doing (server has no exception path for mobile role; keep super-admin bypass only)

## C. Order taking (`table_order_screen`, `cart_controller`, `kot_print`)
- [x] CartLine: selectedUom + uomFactor + rateLabel + shortName passthrough + minQty guard
- [x] Confirmed-qty guard: cannot type/step below sentQuantity — show "Use Cancel Item" snack (web parity)
- [x] Menu tab: diet filter + sub-category filter + itemCode exact search + shortName + description viewer
- [x] UOM picker + Rate picker on ADD when item has uomConversions / rateOptions
- [x] Order-level notes field (carried into KOT + bill notes)
- [x] GuestDetails: state/stateCode/pincode + notes write-back display
- [x] CopyKOT gate note: web has copyKotEnabled tenant flag — mobile always offers (keep, lighter)
- [x] KOT receipt: shortName + station + UOM/rateLabel population
- [x] Pax gate, waiter select, open-item station, copy KOT, confirmation preview — already at parity

## D. Payment (`payment_sheet`, `split_bill_sheet`, `bill_calc`, `receipt_builder`)
- [x] Cash sufficiency gate: block Confirm when cashReceived < payable (web canConfirm)
- [x] Bill-locked enforcement: hide Back/edit after Final printed, Reprint-only mode
- [x] Split legs: add banktransfer + check legs, auto-fill remainder into last empty leg
- [x] Split legs: room/btc validation note (room leg needs hotel module — SKIP room leg, restaurant-only scope)
- [ ] Receipt preview: join all orderNos (web billPreviewOrderNo), pass splitPayments legs, cheque/room fields note
- [ ] White vs NC distinct labels in builder (currently conflated whiteBill flag)
- [x] Company GST autofill already present — keep manual search-button (lighter than debounce)
- [x] Methods cash/card/upi/bank/btc/hoAdvance/post-to-room(list) present; discount type, service charge, tax split present

## E. Takeaway / POS (`takeaway_screen`, `takeaway_bills_screen`)
- [x] Delivery address capture field (web guest address flow) + push to guestDetails
- [x] Guest card: keep name+phone, add address (delivery only) — company/GST stays in payment sheet
- [x] Dashboard parity (revenue/orders/AOV/peak/payment/hourly/top/recent) already good

## F. Kitchen / Orders (`kitchen_screen`, `orders_screen`, ops_models)
- [x] Status cooking->ready->served, per-item done, mark-all-ready, cancel/dismiss — at parity
- [ ] Note: web auto-ready on prep-elapsed — INTENTIONALLY manual on mobile (OVERDUE badge instead, lighter + fewer surprises)

## G. Menu catalog (`menu_screen`, `menu_models`, `menu_state`)
- [x] Catalog is superset (CRUD + stations + rates + photos + costing) — no change
- [ ] Order-tab only needs display parity (shortName/KOT tag already in detail)

## H. Reports (`reports_hub`, billing/kot/generic, `report_export`)
- [ ] Billing Register settle: keep cash/upi/card/bank (no split/check/ho/btc settle on mobile — matches counter role, lighter)
- [ ] Keep CSV export (lighter + shareable on device; web Excel stays web-only)
- [ ] SaleDashboard + KotVsBilling screens: NOT adding (no mobile endpoint usage; dashboard hero covers daily ops; avoids scope creep)
- [ ] GstWiseGuest stays as filtered billing reuse (note reduced columns vs web Excel)

## Out of scope (restaurant-only rule)
- Room-service pending panel, Post-to-Room full booking-GST override, stayDetails, RS Dine/Bar toggle — needs hotel module, SKIP.
- NC tag button, Staff-discount toggle — web gates (ncEnabled/staffDiscountEnabled) not exposed to mobile roles; SKIP to avoid wrong bills.
- A4 invoice + 2-copies + payment/review QR — printer-agent/web-only; mobile stays thermal + preview.
- Cashier/biller dedicated view, layout modes, live revenue header — SKIP (keeps floor light).

---
**Execution order:** C -> D -> B -> E (highest billing-impact first), then A polish pass + `flutter analyze`.
