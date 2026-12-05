import { happyHourFields, isHappyHourLine, normalUnitPrice, orderLineKey } from './utils';
import { addFreeUnit } from './freeUnitHints';
import { readCategorySearch, saveCategorySearch } from './categorySearchSetting';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import useAuth from '../../../hooks/useAuth';
import { useDispatch, useSelector } from 'store';
import { normalizeRole } from '../../../utils/accessControl';
import {
  cancelRestaurantOrder,
  checkoutRestaurantOrder,
  clearRestaurantTable,
  clearTableBillPrinted,
  createRestaurantOrder,
  deleteRestaurantOrder,
  fetchRestaurantData,
  removeRestaurantReservation,
  reserveRestaurantTable,
  setOptimisticOrderItems,
  updateRestaurantOrder,
  updateRestaurantTableStatus
} from '../../../store/slices/restaurant';

// Shared item-row shape used both by the hook's own `selectedOrderItems` (always `currentOrder`)
// and by KotItemsEditor.jsx (an arbitrary order picked inside Cancel KOT/Transfer KOT) — cartKey
// must be derived identically in both places since updateItemQuantity's filter depends on it.
export function deriveOrderItemsView(order, menuItemsCatalog = [], printStationsCatalog = []) {
  if (!order) return [];

  return (order.items || []).map((item) => {
    const menuItem = menuItemsCatalog.find((entry) => entry.id === item.itemId);
    // Live master price on reprint (2026-09-02) — an UNSETTLED order (this view only ever reads
    // the live Order model, never a settled PosTransaction) should always reflect the menu's
    // CURRENT price, not the price frozen on the line at add-time; matches the priority already
    // established elsewhere in this module (PrintKotDialog.jsx/TransferKotDialog.jsx/
    // OrderPanel.jsx's `cat?.price || item.unitPrice`). Only for a PLAIN line, though — a
    // selectedUom line's unitPrice is menuItem.price * uomFactor (a derived, scaled amount) and a
    // rateLabel line's unitPrice is that named rate category's own price, both DIFFERENT numbers
    // from the catalog's plain base `price`; overriding either with the raw base price would show
    // the wrong amount, not the "master price" the customer was actually quoted. Falls back to
    // unitPrice whenever there's no catalog match either (Open Item, or a deleted/renamed item).
    const price = (!item.selectedUom && !item.rateLabel && !isHappyHourLine(item) && menuItem?.price != null)
      ? menuItem.price
      : (item.unitPrice ?? menuItem?.price ?? 0);
    const cartKey = orderLineKey(item);
    const isCancelled = item.status === 'cancelled';

    return {
      ...item,
      cartKey,
      name: item.name || menuItem?.name || 'Unknown Item',
      price,
      quantity: Number(item.quantity) || 0,
      lineTotal: isCancelled ? 0 : price * (Number(item.quantity) || 0),
      _draftQuantity: Math.max(0, (Number(item.quantity) || 0) - (Number(item.sentQuantity) || 0)),
      hsn: item.hsn || menuItem?.hsn || '',
      category: item.category || menuItem?.category || '',
      dietaryType: item.dietaryType || menuItem?.dietaryType || '',
      isVeg: item.isVeg != null ? item.isVeg : (menuItem?.isVeg != null ? menuItem.isVeg : (menuItem?.dietaryType === 'veg' || menuItem?.type === 'veg' || String(menuItem?.foodType || '').toLowerCase() === 'veg')),
      type: item.type || menuItem?.type || '',
      foodType: item.foodType || menuItem?.foodType || '',
      kotStation: item.isOpenItem
        ? (printStationsCatalog.find((s) => (s.id || s._id) === item.kotStation) || null)
        : (menuItem?.kotStation || null)
    };
  });
}

function sumOrder(items, catalog) {
  return items.reduce((total, item) => {
    const menuItem = catalog.find((entry) => entry.id === item.itemId);
    return total + (item.unitPrice ?? menuItem?.price ?? 0) * item.quantity;
  }, 0);
}

export function serializeOrderItems(items = [], catalog = []) {
  return items.map((item) => {
    const menuItem = catalog.find((entry) => entry.id === item.itemId);
    const qty = Number(item.quantity);
    return {
      // Open Items (no MenuItem behind them, see Order.js orderItemSchema) must never be sent
      // as `menuItem` — itemId is a synthetic string for them, not a real MenuItem ObjectId,
      // and would fail to cast / point at the wrong item.
      menuItem: item.isOpenItem ? null : (item.itemId || null),
      itemId: item.itemId,
      name: item.name || menuItem?.name || 'Item',
      shortName: item.shortName || menuItem?.shortName || '',
      quantity: qty > 0 ? qty : (item.selectedUom ? 0.001 : 1),
      unitPrice: Number(item.unitPrice ?? item.price ?? menuItem?.price ?? 0) || 0,
      prepTimeLabel: item.prepTimeLabel || item.prepTime || menuItem?.prepTimeLabel || menuItem?.prepTime || '',
      notes: item.notes || '',
      status: item.status || 'pending',
      ...(item.selectedUom ? { selectedUom: item.selectedUom, uomFactor: Number(item.uomFactor) || 1 } : {}),
      ...(item.rateLabel ? { rateLabel: item.rateLabel } : {}),
      ...happyHourFields(item),
      // kotStation here is always the raw PrintStation id (never the resolved display object —
      // see selectedOrderItems above), whether it came straight off a saved order or was just
      // set by OpenItemDialog's station picker.
      ...(item.isOpenItem ? { isOpenItem: true, category: item.category || '', kotStation: item.kotStation || null } : {})
    };
  });
}

// Open Item (2026-08-07) — a manually typed name+rate line for something the guest wants that
// isn't in the Menu catalog. itemId is a synthetic id (never a real MenuItem id, so it can never
// collide with a catalog item's cartKey); category is auto-set from the table's own isBar flag,
// never chosen by staff — same Bar/Dine tax split every other item already gets via
// isBarItem()/category in ProcessPaymentDialog.jsx.
function generateOpenItemId() {
  return 'open-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Legacy text-based classification — kept ONLY as a fallback for tables fetched before the
// explicit `table.isBar` field existed (mirrors RestaurantTablesPOSModule.jsx's identical
// function/comment). Never call this directly to decide a NEW order's orderType — see
// resolveTableIsBar below. Bug fixed 2026-07-08: this file used to call isBarArea(table.area)
// directly when creating an order, so a Bar table whose area name didn't literally contain the
// word "bar" (e.g. "Indoor" under the Bar section) got orderType: 'dine-in' — which meant every
// downstream Food/Bar bill split (hotel guest folio, checkout dialogs — all keyed off
// Order.orderType === "bar") silently miscategorized that bar order as a Restaurant Food bill.
function isBarArea(area = '') {
  return String(area).trim().toUpperCase().includes('BAR');
}

// A table's real bar/dining membership: trust the explicit field, fall back to text-match only
// if it's ever missing (mirrors RestaurantTablesPOSModule.jsx's tableIsBar()).
function resolveTableIsBar(table) {
  return table?.isBar ?? isBarArea(table?.area);
}

// Table Zone (2026-11-22) — mirrors utils.js's resolveTableZoneKey (duplicated here rather than
// imported since this file already duplicates isBarArea/resolveTableIsBar the same way). Used to
// set a NEW order's orderType to the table's actual Channel Master zone instead of a hardcoded
// bar/dine-in ternary, so a custom zone's orders land in their own Sales-by-Channel bucket.
function resolveTableZoneKey(table) {
  return table?.zoneKey || (resolveTableIsBar(table) ? 'bar' : 'dine-in');
}

export default function useRestaurantFloor({ autoSelectOccupied = false, autoSelectTableId = null } = {}) {
  const dispatch = useDispatch();
  const { user, printConfig } = useAuth();
  const { tables, orders: orderList, staffMembers, menuItems, printStations, loading, kitchenTickets } = useSelector((state) => state.restaurant);
  const [activeCategory, setActiveCategory] = useState('All');
  const [menuSearch, setMenuSearch] = useState('');
  // Ctrl + K, L on the order screen: the search also matches category names. It stays on until it is
  // switched off, on this browser.
  const [categorySearch, setCategorySearchState] = useState(readCategorySearch);
  const setCategorySearch = useCallback((on) => {
    setCategorySearchState(on);
    saveCategorySearch(on);
  }, []);
  const [preventAutoSelect, setPreventAutoSelect] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState(autoSelectTableId || null);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [directEditOrderId, setDirectEditOrderId] = useState(null);
  const [reservationTarget, setReservationTarget] = useState(null);
  const [reservationForm, setReservationForm] = useState({ name: '', date: new Date().toISOString().slice(0, 10), time: '', phone: '', guests: 2, advance: '' });
  const [createOrderTarget, setCreateOrderTarget] = useState(null);
  const [createOrderGuests, setCreateOrderGuests] = useState(2);
  const [createOrderWaiter, setCreateOrderWaiter] = useState('');
  const [splitConfig, setSplitConfig] = useState({
    open: false,
    mode: 'people',
    billCount: 1,
    splitBills: [],
    itemAssignments: {}
  });
  const [currentTime, setCurrentTime] = useState(Date.now());
  // Single-flight guard for ensureEditableOrder (2026-08-12) — see that function's own comment.
  const ensureEditableOrderInFlightRef = useRef(new Map());
  // Single-flight guard for startOrderForTable/addKotForTable (2026-09-22) — same double-tap
  // race as ensureEditableOrder above, just on the "open a fresh table" / "start a new KOT
  // round" paths instead of "add item to an already-confirmed order": a fast double-tap fired
  // createRestaurantOrder twice before the first resolved, both computed the same next sequence
  // number, and the loser hit the server's E11000 duplicate-orderNo retry path, producing the
  // same telltale 5-digit fallback order number (e.g. ORD-T7/58110) instead of the normal short
  // sequential one. Keyed by tableId so it's shared across both functions — either one racing
  // against itself OR against the other for the same table collapses into one request.
  const createOrderInFlightRef = useRef(new Map());
  const sweptDraftIdsRef = useRef(new Set());

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

  useEffect(() => {
    // Elapsed times and reservation countdowns show minutes only. Each tick re-renders the whole
    // table screen, menu included, so don't tick every second.
    const timer = window.setInterval(() => setCurrentTime(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const waiters = useMemo(
    () =>
      (staffMembers || []).map((staff) => ({
        ...staff,
        id: staff.id,
        avatar:
          staff.avatar ||
          String(staff.name || '')
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join('')
      })),
    [staffMembers]
  );

  const menuItemsCatalog = useMemo(() => menuItems || [], [menuItems]);
  // Print Station master list (2026-08-10) — used to resolve an Open Item's saved kotStation ID
  // (see Order.js orderItemSchema) into the full station object ({_id, name}) the KOT views
  // expect, same client-side-lookup pattern menuItemsCatalog already uses for
  // catalog items' MenuItem.kotStation.
  const printStationsCatalog = useMemo(() => printStations || [], [printStations]);
  const menuCategories = useMemo(() => [{ id: 'All', label: 'All' }, ...Array.from(new Map(menuItemsCatalog.map((item) => [item.category, { id: item.category, label: item.categoryLabel || item.category }])).values())], [menuItemsCatalog]);

  const tableOrders = useMemo(
    () =>
      (orderList || []).reduce((acc, order) => {
        if (order.tableId && !['completed', 'cancelled'].includes(order.status)) {
          if (!acc[order.tableId]) acc[order.tableId] = [];
          acc[order.tableId].push(order);
        }
        return acc;
      }, {}),
    [orderList]
  );

  // Only orders that actually have a kitchen ticket are truly "confirmed" — a draft order
  // (table opened, maybe an item added, but nothing sent to the kitchen yet) must never be
  // treated as real. Mirrors RestaurantTablesPOSModule.jsx's identical confirmedOrderIdSet.
  const confirmedOrderIdSet = useMemo(
    () =>
      new Set(
        (kitchenTickets || [])
          .map((t) => (t.order && typeof t.order === 'object' ? t.order._id || t.order.id : t.order))
          .filter(Boolean)
      ),
    [kitchenTickets]
  );

  // Safety net for abandoned dine-in draft orders (status 'ordering', no KOT ever sent) —
  // auto-discards one once it's sat untouched for DRAFT_STALE_MS. Order.updatedAt (server
  // schema has `timestamps: true`) refreshes on every item add/remove, so an order actively
  // being built never qualifies no matter how long the whole visit takes.
  //
  // Why this exists at all: RestaurantTablesPOSModule.jsx's onBack handler already deletes
  // this same kind of draft so a table doesn't stay stuck "Occupied" — but only when staff
  // click the in-app Back button. Every other way of leaving (sidebar nav, browser Back/
  // Forward, a typed URL, closing the tab) skips it, leaving the table falsely Occupied
  // indefinitely even though nothing was ever sent to the kitchen.
  //
  // An earlier attempt fixed this with a component-unmount effect instead — reverted the same
  // day, because RestaurantTablesPOSModule is mounted separately by Table.jsx (/table),
  // POSView.jsx (/pos), and TakeAway.jsx (/takeaway), and normal use bounces between them via
  // explicit navigate() calls (the "Open POS" button, etc.); every one of those legitimate
  // hand-offs unmounts the old instance too, so "did it unmount" can't tell a genuine
  // continuation apart from real abandonment — it deleted a fresh order mid hand-off and broke
  // Add Item entirely. Staleness sidesteps that: it doesn't care which route is showing or why
  // the component unmounted, only whether the order itself has been touched recently. It's
  // also safe in a multi-terminal restaurant — it only ever acts on an order NOBODY has
  // touched in DRAFT_STALE_MS, never on whatever a different waiter is still actively
  // building on another terminal, so it can't cancel someone else's in-progress order.
  //
  // Deliberately does NOT call updateRestaurantTableStatus itself (unlike cancelOrderById
  // below) — the server's deleteOrder endpoint already calls recalculateTableTotals for this
  // table before responding (orderController.js), and deleteRestaurantOrder's thunk re-fetches
  // everything afterward, so the table's status/runningBill come back already correct.
  useEffect(() => {
    const DRAFT_STALE_MS = 10 * 60 * 1000; // 10 minutes idle with no edits
    const sweep = () => {
      const now = Date.now();
      (orderList || []).forEach((order) => {
        // Real tables opened from the floor plan are 'dine-in' or 'bar' (resolveTableIsBar
        // above — Bar-area tables get 'bar', every other table 'dine-in'); 'take-away'/
        // 'delivery'/'room-service' are the standalone POS order types with no real table.
        if (!['dine-in', 'bar'].includes(order.orderType)) return;
        if (order.status !== 'ordering') return;
        const orderId = order.id || order._id;
        if (!orderId || !order.tableId) return;
        if (confirmedOrderIdSet.has(orderId)) return; // KOT already sent — never auto-delete
        const updatedAt = order.updatedAt ? new Date(order.updatedAt).getTime() : 0;
        if (!updatedAt || now - updatedAt < DRAFT_STALE_MS) return;
        // A refused delete refetches, which re-runs this effect; without this it would loop.
        if (sweptDraftIdsRef.current.has(orderId)) return;
        sweptDraftIdsRef.current.add(orderId);
        dispatch(deleteRestaurantOrder(orderId));
      });
    };
    sweep();
    const timer = window.setInterval(sweep, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [orderList, confirmedOrderIdSet, dispatch]);

  useEffect(() => {
    if (selectedTableId) return;
    if (autoSelectTableId) {
      setSelectedTableId(autoSelectTableId);
      return;
    }
    if (preventAutoSelect) return;
    if (!autoSelectOccupied) return;
    const firstOccupied = tables.find((table) => table.status === 'Occupied');
    if (firstOccupied) setSelectedTableId(firstOccupied.id);
  }, [autoSelectOccupied, autoSelectTableId, preventAutoSelect, selectedTableId, tables]);

  const selectedTable = useMemo(() => tables.find((table) => table.id === selectedTableId) || null, [selectedTableId, tables]);
  
  const currentOrder = useMemo(() => {
    if (!selectedTableId) return null;
    const active = tableOrders[selectedTableId] || [];
    if (!active.length) return null;

    if (selectedOrderId) {
      const found = active.find((order) => (order.id === selectedOrderId || order._id === selectedOrderId));
      if (found) return found;
    }

    const latestDraft = active.find((order) => order.status === 'ordering' && !confirmedOrderIdSet.has(order.id || order._id));
    if (latestDraft) return latestDraft;

    const latestOrdering = active.find((order) => order.status === 'ordering');
    return latestOrdering || active[0];
  }, [tableOrders, selectedTableId, selectedOrderId, confirmedOrderIdSet]);

  const filteredMenuItems = useMemo(
    () =>
      menuItemsCatalog.filter((item) => {
        if (item.status === 'out-of-stock') return false;
        const matchCategory = activeCategory === 'All' ? true : item.category === activeCategory;
        const term = menuSearch.trim().toLowerCase();
        // Item Code (tenant-gated, Tenant.itemCodeEnabled) lets staff find an item by typing its
        // short code (e.g. "101") instead of its name — see brain.md §24. Items without a code
        // set (or on tenants with the feature off, where the server always keeps it blank) just
        // never match on this half of the check. Exact match, not substring — otherwise typing
        // "1" would also surface codes "10", "11", ..., "196" since they all contain "1".
        const matchSearch =
          item.name.toLowerCase().includes(term) ||
          (!!term && (item.itemCode || '').toLowerCase() === term) ||
          (categorySearch && !!term && `${item.categoryLabel || ''} ${item.category || ''}`.toLowerCase().includes(term));
        return matchCategory && matchSearch;
      }),
    [activeCategory, menuItemsCatalog, menuSearch, categorySearch]
  );

  const startOrderForTable = async (table, guestCount, { isEvent = false } = {}) => {
    if (!table?.id) return;

    // Optimistic UI: Open table immediately so UI responds in 0ms
    setSelectedTableId(table.id);
    setCreateOrderTarget(null);

    // Single-flight guard (2026-09-22) — see createOrderInFlightRef comment above.
    const lockKey = table.id;
    const inFlight = createOrderInFlightRef.current.get(lockKey);
    if (inFlight) {
      await inFlight;
      return;
    }

    // Background server dispatch
    const creation = dispatch(
      createRestaurantOrder({
        table: table.id,
        tableCode: table.code || table.name,
        tableName: table.name,
        guests: Math.max(1, Number(guestCount) || 1),
        waiter: createOrderWaiter || undefined,
        orderType: resolveTableZoneKey(table),
        // Event mode (2026-11-22) — set at creation time when staff opened this table while the
        // "Event" pill was active (RestaurantTablesPOSModule.jsx's handleTableSelect), instead of a
        // follow-up PATCH, so the Event banner is already showing the moment OrderPanel opens.
        isEvent: !!isEvent,
        status: 'ordering',
        items: []
      })
    ).finally(() => {
      createOrderInFlightRef.current.delete(lockKey);
    });

    createOrderInFlightRef.current.set(lockKey, creation);
    await creation;
  };

  const openTable = async (tableId, { preserveSelectedOrder = false, isEvent = false } = {}) => {
    setPreventAutoSelect(false);
    if (!preserveSelectedOrder) setSelectedOrderId(null);
    const table = tables.find((entry) => entry.id === tableId);
    if (!table) return;

    // Optimistic selection immediately
    setSelectedTableId(table.id);

    if (table.status === 'Available' || table.status === 'Cleaning' || table.status === 'Reserved') {
      const defaultGuests = Math.max(1, table.guestsCurrent || table.seats || 2);
      setCreateOrderGuests(defaultGuests);
      await startOrderForTable(table, defaultGuests, { isEvent });
      return;
    }
  };

  const createOrder = async () => {
    if (!createOrderTarget) return;
    setPreventAutoSelect(false);
    const table = tables.find((entry) => entry.id === createOrderTarget);
    if (!table) return;

    // This dialog is reused for the "Guest Details" icon on a table that's already Occupied
    // (see the icon's onClick in RestaurantTablesPOSModule.jsx) — if the table already has an
    // active order, update that order's/table's guest count instead of firing off a second,
    // blank order (which used to silently orphan the real KOT's pax, leaving Billing/KOT
    // Register showing the original default guests forever — agent.md session note).
    const existingOrders = tableOrders[createOrderTarget] || [];
    if (existingOrders.length) {
      setCreateOrderTarget(null);
      await dispatch(updateRestaurantTableStatus({ id: createOrderTarget, payload: { guestsCurrent: createOrderGuests } }));
      // Pax is a per-table-session fact, not per-KOT-round — a table can have more than one
      // active Order document (multiple KOT rounds under the same visit), and every round must
      // agree, same convention server/scripts/backfillChaichunPax20Sep2026.js had to hand-fix
      // when only one round's guests had been set.
      await Promise.all(
        existingOrders.map((order) =>
          dispatch(updateRestaurantOrder({ id: order.id || order._id, payload: { guests: createOrderGuests } }))
        )
      );
      return;
    }

    await startOrderForTable(table, createOrderGuests);
  };

  const seatReservedTable = async (reservationId, guestCount) => {
    if (!reservationTarget) return;
    const reservedTable = tables.find((table) => table.id === reservationTarget);
    if (!reservedTable) return;
    const count = Math.max(1, guestCount || 2);
    setCreateOrderGuests(count);
    await startOrderForTable(reservedTable, count);
  };

  // forceDirectEdit (2026-08-10, Cancel/Transfer KOT item editing) — lets a caller edit an
  // arbitrary already-confirmed order in place without going through the global
  // selectedTableId/selectedOrderId/directEditOrderId state Edit KOT uses (that state also drives
  // which table's floor view is shown, so touching it from inside a Cancel/Transfer KOT dialog
  // overlay would risk silently navigating the background view). See addItemToOrder/
  // updateItemQuantity's orderId override, which is the only caller of this flag.
  const ensureEditableOrder = async (sourceOrder = currentOrder, { forceDirectEdit = false } = {}) => {
    if (!sourceOrder) return null;
    if (sourceOrder.status === 'ordering') return sourceOrder;
    if (forceDirectEdit) return sourceOrder;
    if (!selectedTableId) return null;

    // Direct-edit mode: user selected a confirmed KOT to edit in place — skip creating a new order
    const orderId = sourceOrder.id || sourceOrder._id;
    if (directEditOrderId && orderId === directEditOrderId) return sourceOrder;

    // Single-flight guard (2026-08-12) — a fast double-tap on "add item" (or any other caller
    // below) used to fire this twice before the first createRestaurantOrder resolved: both calls
    // still saw sourceOrder.status !== 'ordering' (neither request had completed yet), so BOTH
    // created a brand-new order that copied forward the same already-confirmed items, duplicating
    // every item on the guest's bill (confirmed in production — the second order landed on the
    // server's E11000 duplicate-orderNo retry path, producing a telltale 5-digit fallback order
    // number instead of the normal short sequential one). Keyed by sourceOrder id (falling back to
    // selectedTableId) so this only serializes concurrent calls for the SAME source order — an
    // unrelated concurrent edit (e.g. via the orderId override, a different KOT round) is never
    // blocked by it.
    const lockKey = orderId || selectedTableId;
    const inFlight = ensureEditableOrderInFlightRef.current.get(lockKey);
    if (inFlight) return inFlight;

    const table = tables.find((entry) => entry.id === selectedTableId);
    const creation = dispatch(
      createRestaurantOrder({
        table: selectedTableId,
        tableCode: sourceOrder.tableCode || table?.code || table?.name,
        tableName: sourceOrder.tableName || table?.name,
        guests: sourceOrder.guests,
        waiter: sourceOrder.waiter,
        orderType: sourceOrder.orderType,
        status: 'ordering',
        // Copies of an earlier round: the server must not price them again.
        carriedItems: true,
        items: serializeOrderItems(sourceOrder.items || [], menuItemsCatalog)
      })
    ).unwrap().finally(() => {
      ensureEditableOrderInFlightRef.current.delete(lockKey);
    });

    ensureEditableOrderInFlightRef.current.set(lockKey, creation);
    return creation;
  };

  // In-flight / debounce update sync ref for rapid consecutive item clicks (0ms optimistic UI)
  const orderSyncDebounceRef = useRef(new Map());

  // KOT Remark Popup (2026-11-25) — with the Super Admin switch on, item changes made in an Edit
  // KOT session are NOT saved as they happen. They are held as a draft until staff confirm them
  // with a remark (Send KOT, or "Yes" on leaving). Closing the popup or answering "No" saves nothing.
  const kotRemarkPopupOn = !!(printConfig?.modifiedKotReportEnabled && printConfig?.kotRemarkPopupEnabled);
  const kotDraftRef = useRef(null);
  const [kotSaveRequest, setKotSaveRequest] = useState(null);

  const isKotDraftOrder = (orderId) => kotRemarkPopupOn && Boolean(directEditOrderId) && orderId === directEditOrderId;

  const holdKotDraft = (orderId, previousItems, items, catalog, emptyRun = null) => {
    // Keep the items from before the FIRST held change — that is what a discard restores.
    const originalItems = kotDraftRef.current?.orderId === orderId ? kotDraftRef.current.originalItems : previousItems;
    kotDraftRef.current = { orderId, originalItems, items, catalog, emptyRun };
  };

  const discardKotDraft = () => {
    const draft = kotDraftRef.current;
    kotDraftRef.current = null;
    if (draft) dispatch(setOptimisticOrderItems({ orderId: draft.orderId, items: draft.originalItems }));
  };

  const hasKotDraftChanges = () => {
    const draft = kotDraftRef.current;
    if (!draft) return false;
    const snapshot = (list) => JSON.stringify(serializeOrderItems(list || [], draft.catalog));
    return snapshot(draft.originalItems) !== snapshot(draft.items);
  };

  const commitKotDraft = async (editRemark) => {
    const draft = kotDraftRef.current;
    if (!draft) return true;
    // Drop the draft BEFORE saving, so the refresh guard below cannot paint it over the server's reply.
    kotDraftRef.current = null;
    try {
      if (draft.items.length === 0 && draft.emptyRun) {
        await draft.emptyRun(editRemark);
      } else {
        await dispatch(updateRestaurantOrder({
          id: draft.orderId,
          payload: { items: serializeOrderItems(draft.items, draft.catalog), editRemark }
        })).unwrap();
      }
      return true;
    } catch {
      // Save failed: keep the draft so staff can try again.
      kotDraftRef.current = draft;
      return false;
    }
  };

  // Returns true when it takes over: `proceed` then runs only after the remark is saved (or, when
  // leaving, after "No" has discarded the changes). Returns false when there is nothing to confirm.
  // Reads the ref, not state, so a caller from an older render still sees the live draft.
  const requestKotSave = (mode, proceed, onDiscard = proceed) => {
    if (!hasKotDraftChanges()) {
      kotDraftRef.current = null;
      return false;
    }
    setKotSaveRequest({ mode, proceed, onDiscard });
    return true;
  };

  const confirmKotSave = async (remark) => {
    const request = kotSaveRequest;
    setKotSaveRequest(null);
    if (request && (await commitKotDraft(remark))) request.proceed();
  };

  const rejectKotSave = () => {
    const request = kotSaveRequest;
    setKotSaveRequest(null);
    discardKotDraft();
    request?.onDiscard();
  };

  const closeKotSaveRequest = () => setKotSaveRequest(null);

  // A data refresh would put the saved items back on screen — keep showing the draft.
  useEffect(() => {
    const draft = kotDraftRef.current;
    if (!draft) return;
    const order = (orderList || []).find((o) => (o.id || o._id) === draft.orderId);
    if (order && order.items !== draft.items) {
      dispatch(setOptimisticOrderItems({ orderId: draft.orderId, items: draft.items }));
    }
  }, [orderList, dispatch]);

  // The edit session ended (or the screen closed) without confirming — nothing is saved.
  useEffect(() => {
    if (kotDraftRef.current && kotDraftRef.current.orderId !== directEditOrderId) discardKotDraft();
  }, [directEditOrderId]);
  useEffect(() => () => discardKotDraft(), []);

  const syncOrderItemsToServer = (orderId, items, catalog) => {
    if (isKotDraftOrder(orderId)) {
      const previousItems = (orderList || []).find((o) => (o.id || o._id) === orderId)?.items || [];
      holdKotDraft(orderId, previousItems, items, catalog);
      return;
    }
    sendOrderItems(orderId, items, catalog);
  };

  const sendOrderItems = (orderId, items, catalog) => {
    if (orderSyncDebounceRef.current.has(orderId)) {
      clearTimeout(orderSyncDebounceRef.current.get(orderId));
    }
    const timer = setTimeout(() => {
      orderSyncDebounceRef.current.delete(orderId);
      dispatch(updateRestaurantOrder({
        id: orderId,
        payload: { items: serializeOrderItems(items, catalog) }
      }));
    }, 250);
    orderSyncDebounceRef.current.set(orderId, timer);
  };

  // orderId override (2026-08-10, Cancel/Transfer KOT item editing) — lets a caller add an item to
  // an arbitrary already-confirmed order (picked inside CancelKotDialog/TransferKotDialog) instead
  // of the hook's own currentOrder/selectedTableId. Looked up from orderList (the raw redux orders
  // array) since the table those dialogs act on may not be selectedTableId at all.
  const addItemToOrder = async (itemId, uomData = null, rateData = null, { orderId: overrideOrderId } = {}) => {
    let targetOrder;
    if (overrideOrderId) {
      const sourceOrder = (orderList || []).find((o) => (o.id || o._id) === overrideOrderId);
      if (!sourceOrder) return;
      targetOrder = await ensureEditableOrder(sourceOrder, { forceDirectEdit: true });
    } else {
      if (!selectedTableId) return;
      targetOrder = await ensureEditableOrder();
    }
    if (!targetOrder) return;

    const nextItems = (targetOrder.items || []).map((item) => ({ ...item }));
    // The same item at the same rate is one line: two lines would share a line key, and +/- would
    // change both.
    const sameRateLine =
      rateData && !uomData
        ? nextItems.find(
            (item) =>
              item.itemId === itemId &&
              !item.selectedUom &&
              (item.rateLabel || '') === (rateData.rateLabel || '') &&
              Number(item.unitPrice) === Number(rateData.unitPrice) &&
              item.status !== 'cancelled' &&
              !isHappyHourLine(item)
          )
        : null;
    if (sameRateLine) {
      sameRateLine.quantity += 1;
    } else if (uomData || rateData) {
      const menuItem = menuItemsCatalog.find((entry) => entry.id === itemId);
      nextItems.push({
        itemId,
        name: menuItem?.name || 'Item',
        quantity: uomData?.quantity || 1,
        unitPrice: rateData ? rateData.unitPrice : (uomData?.unitPrice || 0),
        ...(uomData ? { selectedUom: uomData.selectedUom || '', uomFactor: uomData.uomFactor || 1 } : {}),
        ...(rateData ? { rateLabel: rateData.rateLabel || '' } : {}),
        prepTimeLabel: menuItem?.prepTimeLabel || menuItem?.prepTime || '',
        status: 'pending'
      });
    } else {
      const found = nextItems.find((item) => item.itemId === itemId && !item.selectedUom && !item.rateLabel && !isHappyHourLine(item));
      if (found) found.quantity += 1;
      else {
        const menuItem = menuItemsCatalog.find((entry) => entry.id === itemId);
        nextItems.push({
          itemId,
          name: menuItem?.name || 'Item',
          quantity: 1,
          unitPrice: menuItem?.price || 0,
          prepTimeLabel: menuItem?.prepTimeLabel || menuItem?.prepTime || '',
          status: 'pending'
        });
      }
    }

    const orderId = targetOrder.id || targetOrder._id;
    // 1. Optimistic Instant 0ms Local Redux UI Update
    dispatch(setOptimisticOrderItems({ orderId, items: nextItems }));

    // 2. Batched server dispatch
    syncOrderItemsToServer(orderId, nextItems, menuItemsCatalog);
  };

  // Open Item — dine-in path.
  const addOpenItemToOrder = async (name, unitPrice, quantity = 1, type = null, kotStation = null) => {
    if (!selectedTableId) return;
    const targetOrder = await ensureEditableOrder();
    if (!targetOrder) return;

    const table = tables.find((entry) => entry.id === selectedTableId);
    const isBar = type ? type === 'bar' : resolveTableIsBar(table);
    const nextItems = (targetOrder.items || []).map((item) => ({ ...item }));
    nextItems.push({
      itemId: generateOpenItemId(),
      name: String(name || '').trim(),
      quantity: Math.max(1, Number(quantity) || 1),
      unitPrice: Math.max(0, Number(unitPrice) || 0),
      isOpenItem: true,
      category: isBar ? 'Bar' : '',
      kotStation: kotStation || null,
      status: 'pending'
    });

    const orderId = targetOrder.id || targetOrder._id;
    // Optimistic Instant 0ms Local Redux UI Update
    dispatch(setOptimisticOrderItems({ orderId, items: nextItems }));

    syncOrderItemsToServer(orderId, nextItems, menuItemsCatalog);
  };

  const copyKotItemsToOrder = async (kotItems) => {
    if (!selectedTableId || !kotItems?.length) return;
    const targetOrder = await ensureEditableOrder();
    if (!targetOrder) return;

    const nextItems = (targetOrder.items || []).map((item) => ({ ...item }));
    kotItems.forEach((kotItem) => {
      const qty = kotItem.quantity || 1;
      // Rate Option / UOM lines (2026-10-01) — match only the SAME variant and carry its own
      // price/label across, same convention as addItemToOrder above. Previously this matched by
      // itemId alone and re-priced every copy at the menu's base price, so a "200 ml" line copied
      // from a KOT was saved at the default price with its Rate Option label dropped.
      const kotUom  = kotItem.selectedUom || '';
      const kotRate = kotItem.rateLabel || '';
      const existing = nextItems.find(
        (i) => i.itemId === kotItem.itemId && (i.selectedUom || '') === kotUom && (i.rateLabel || '') === kotRate && !isHappyHourLine(i)
      );
      if (existing) {
        existing.quantity += qty;
      } else {
        const menuItem = menuItemsCatalog.find((entry) => entry.id === kotItem.itemId);
        nextItems.push({
          itemId: kotItem.itemId,
          name: menuItem?.name || kotItem.name || 'Item',
          quantity: qty,
          unitPrice: (kotUom || kotRate) && kotItem.unitPrice != null ? normalUnitPrice(kotItem) : (menuItem?.price || normalUnitPrice(kotItem) || 0),
          ...(kotUom ? { selectedUom: kotUom, uomFactor: Number(kotItem.uomFactor) || 1 } : {}),
          ...(kotRate ? { rateLabel: kotRate } : {}),
          prepTimeLabel: menuItem?.prepTimeLabel || menuItem?.prepTime || '',
          status: 'pending',
          ...(kotItem.isOpenItem ? { isOpenItem: true, category: kotItem.category || '', kotStation: kotItem.kotStation?._id || kotItem.kotStation?.id || kotItem.kotStation || null } : {})
        });
      }
    });

    const orderId = targetOrder.id || targetOrder._id;
    // Optimistic Instant 0ms Local Redux UI Update
    dispatch(setOptimisticOrderItems({ orderId, items: nextItems }));

    syncOrderItemsToServer(orderId, nextItems, menuItemsCatalog);
  };

  const updateItemQuantity = async (cartKey, delta, { orderId: overrideOrderId } = {}) => {
    let targetOrder;
    if (overrideOrderId) {
      const sourceOrder = (orderList || []).find((o) => (o.id || o._id) === overrideOrderId);
      if (!sourceOrder) return;
      targetOrder = await ensureEditableOrder(sourceOrder, { forceDirectEdit: true });
    } else {
      targetOrder = await ensureEditableOrder();
    }
    if (!targetOrder) return;

    const nextItems = (targetOrder.items || [])
      .map((item) => {
        const key = orderLineKey(item);
        return key === cartKey ? { ...item, quantity: item.quantity + delta } : item;
      })
      .filter((item) => item.quantity > 0);

    const targetId = targetOrder.id || targetOrder._id;

    // Optimistic Instant 0ms Local Redux UI Update
    dispatch(setOptimisticOrderItems({ orderId: targetId, items: nextItems }));

    const isDirectEdit = overrideOrderId ? true : (directEditOrderId && targetId === directEditOrderId);

    // When directly editing a KOT and all items are removed, the order goes away — but "Edit KOT"
    // mode (directEditOrderId/overrideOrderId) only ever reaches a CONFIRMED order (EditKotDialog/
    // Cancel-Transfer-KOT's inline editor both feed only ticketed orders in, never a draft — see
    // their own tableOrders={confirmedTableOrders} props), so `targetOrder.kotPrinted` is normally
    // already true here. Deleted -> Cancelled (2026-09-02, client requirements batch — brain.md
    // §145): a real order (a KOT was actually sent) must be soft-cancelled with a preserved record,
    // never hard-deleted — matches orderController.js's own deleteOrder guard, which now refuses a
    // kotPrinted order outright. Only a genuinely never-sent order (kotPrinted false — shouldn't
    // reach this branch today, but kept as the safe fallback) still gets a real delete.
    if (isDirectEdit && nextItems.length === 0) {
      if (orderSyncDebounceRef.current.has(targetId)) {
        clearTimeout(orderSyncDebounceRef.current.get(targetId));
        orderSyncDebounceRef.current.delete(targetId);
      }
      const cancelEmptiedKot = async (typedRemark) => {
      const tId = targetOrder.tableId || selectedTableId;
      if (targetOrder.kotPrinted) {
        await dispatch(cancelRestaurantOrder({
          id: targetId,
          remark: ['All items removed while editing this KOT', typedRemark].filter(Boolean).join(': '),
          cancelledBy: user?.name || '',
        }));
      } else {
        await dispatch(deleteRestaurantOrder(targetId));
      }
      if (!overrideOrderId) {
        setDirectEditOrderId(null);
        setSelectedOrderId(null);
      }
      const remaining = (tableOrders[tId] || []).filter(
        (o) => (o.id || o._id) !== targetId && (o.items || []).length > 0
      );
      if (!remaining.length) {
        await dispatch(
          updateRestaurantTableStatus({
            id: tId,
            payload: { status: 'Available', guestsCurrent: 0, runningBill: 0, startedAt: null }
          })
        );
        if (!overrideOrderId) setSelectedTableId(null);
      }
      };
      // With the popup on, removing every item is held too: the KOT is cancelled only on confirm.
      if (isKotDraftOrder(targetId)) {
        holdKotDraft(targetId, targetOrder.items || [], nextItems, menuItemsCatalog, cancelEmptiedKot);
        return;
      }
      await cancelEmptiedKot('');
      return;
    }

    syncOrderItemsToServer(targetId, nextItems, menuItemsCatalog);
  };

  // One earned Buy X Get Y free unit, added by staff beside the paid line.
  const addFreeItemToOrder = async (paidKey) => {
    const targetOrder = await ensureEditableOrder();
    if (!targetOrder) return;
    const orderId = targetOrder.id || targetOrder._id;
    const nextItems = addFreeUnit(targetOrder.items || [], paidKey, orderLineKey);
    dispatch(setOptimisticOrderItems({ orderId, items: nextItems }));
    syncOrderItemsToServer(orderId, nextItems, menuItemsCatalog);
  };

  const assignGuests = async (guests) => {
    if (selectedTableId) {
      await dispatch(updateRestaurantTableStatus({ id: selectedTableId, payload: { guestsCurrent: guests } }));
    }
    if (!currentOrder) return;
    dispatch(updateRestaurantOrder({ id: currentOrder.id, payload: { guests } }));
  };

  // Event switch (2026-11-19) — persisted on the Order itself (not just local UI state) so toggling
  // it in the Enter Pax dialog is still reflected if the Payment dialog is opened later for the same
  // order, and vice versa. Same single-field PATCH pattern as assignGuests above.
  const setOrderEvent = async (isEvent, channelType) => {
    if (!currentOrder) return;
    dispatch(updateRestaurantOrder({ id: currentOrder.id, payload: { isEvent, channelType: channelType || '' } }));
  };

  // Merge one OR several tables into the selected (source) table. `targetTableId` may be a single id
  // (every existing caller) or an array of ids (Sinclairs point 36 — multiple tables in one go).
  // Guests and mergedWith are accumulated LOCALLY across the loop and the source table is written
  // once at the end — calling the old single-target version repeatedly would have re-read a stale
  // srcTable.mergedWith/guestsCurrent each time and lost every merge but the last.
  const mergeSelectedTableWith = async (targetTableId, sourceTableId = null) => {
    const fromTableId = sourceTableId || selectedTable?.id;
    const targetIds = (Array.isArray(targetTableId) ? targetTableId : [targetTableId]).filter(Boolean);
    if (!fromTableId || !targetIds.length) return;
    const srcTable = tables.find((table) => (table.id || table._id) === fromTableId) || selectedTable;
    if (!srcTable) return;

    let mergedGuests = Math.max(1, Number(srcTable.guestsCurrent || 0));
    const existingMergedIds = (srcTable.mergedWith || [])
      .map((t) => (typeof t === 'object' ? (t.id || t._id) : t))
      .filter(Boolean);
    const mergedIds = [...existingMergedIds];
    let mergedAny = false;

    for (const targetId of targetIds) {
      if (targetId === fromTableId) continue;
      const targetTable = tables.find((table) => (table.id || table._id) === targetId);
      if (!targetTable) continue;
      const targetOrders = tableOrders[targetId] || [];
      if (!targetOrders.length) continue;

      mergedGuests += Math.max(0, Number(targetTable.guestsCurrent || 0));

      for (const targetOrder of targetOrders) {
        await dispatch(
          updateRestaurantOrder({
            id: targetOrder.id || targetOrder._id,
            payload: {
              table: srcTable.id,
              tableCode: srcTable.code || srcTable.name,
              tableName: srcTable.name,
              mergedFromTableId: targetOrder.mergedFromTableId || targetTable.id,
              mergedFromTableName: targetOrder.mergedFromTableName || targetTable.name,
              mergedIntoTableId: srcTable.id,
              mergedIntoTableName: srcTable.name
            }
          })
        );
      }

      // Clear mergedWith on the merged-away table — Cleaning, not Available (2026-09-26 fix): this
      // table had a real, active order (guests/served items) right up until the merge, same as a
      // real checkout (generateBill/generateWhiteBillCheckout/generateNcCheckout above all land on
      // 'Cleaning', staff mark it Available manually once bussed) — the items/guests are being
      // relocated, not cancelled, so it isn't the "nothing was ever served" case (cancelOrderById/
      // cancelKotWithRemark's empty-table branch), which correctly does go straight to Available.
      await dispatch(
        updateRestaurantTableStatus({
          id: targetTable.id,
          payload: { status: 'Cleaning', guestsCurrent: 0, runningBill: 0, startedAt: null, mergedWith: [] }
        })
      );
      mergedIds.push(targetTable.id);
      mergedAny = true;
    }

    if (!mergedAny) return;

    // Persist the merge on the primary table's mergedWith so it survives re-fetches.
    await dispatch(
      updateRestaurantTableStatus({
        id: srcTable.id,
        payload: {
          status: 'Occupied',
          guestsCurrent: mergedGuests,
          startedAt: srcTable.startedAt || new Date().toISOString(),
          mergedWith: [...new Set(mergedIds)],
        }
      })
    );
    if (selectedTableId && (selectedTableId === srcTable.id || targetIds.includes(selectedTableId))) {
      setSelectedTableId(srcTable.id);
    }
  };

  const transferSelectedTableTo = async (targetTableId, orderId = null, sourceTableId = null) => {
    const fromTableId = sourceTableId || selectedTable?.id;
    if (!fromTableId || fromTableId === targetTableId) return;
    const srcTable = tables.find((table) => (table.id || table._id) === fromTableId) || selectedTable;
    const targetTable = tables.find((table) => (table.id || table._id) === targetTableId);
    if (!targetTable || !srcTable) return;

    const sourceOrders = tableOrders[fromTableId] || [];
    const ordersToTransfer = orderId
      ? sourceOrders.filter((o) => (o.id || o._id) === orderId)
      : sourceOrders.filter((o) => (o.items || []).length > 0);

    // Only count orders with actual items as meaningful — empty placeholders don't block reset
    const remainingMeaningfulOrders = orderId
      ? sourceOrders.filter((o) => (o.id || o._id) !== orderId && (o.items || []).length > 0)
      : [];

    // Run order updates in parallel
    await Promise.all(
      ordersToTransfer.map((order) =>
        dispatch(
          updateRestaurantOrder({
            id: order.id || order._id,
            payload: {
              table: targetTable.id,
              tableCode: targetTable.code || targetTable.name,
              tableName: targetTable.name
            }
          })
        )
      )
    );

    // Parallel cleanups & table status updates
    const cleanupPromises = [];

    // Reset source table if no meaningful KOTs remain
    if (!remainingMeaningfulOrders.length) {
      const emptyOrders = sourceOrders.filter((o) => !(o.items || []).length);
      emptyOrders.forEach((empty) => {
        const emptyId = empty.id || empty._id;
        if (empty.kotPrinted) {
          cleanupPromises.push(
            dispatch(cancelRestaurantOrder({ id: emptyId, remark: 'Emptied out during table transfer', cancelledBy: user?.name || '' }))
          );
        } else {
          cleanupPromises.push(dispatch(deleteRestaurantOrder(emptyId)));
        }
      });
      cleanupPromises.push(
        dispatch(
          updateRestaurantTableStatus({
            id: srcTable.id || fromTableId,
            payload: { status: 'Available', guestsCurrent: 0, runningBill: 0, startedAt: null }
          })
        )
      );
    }

    // Only update target table status if it isn't already occupied
    if (targetTable.status !== 'Occupied') {
      const nextStartedAt = srcTable.startedAt || (ordersToTransfer[0]?.startedAt) || new Date().toISOString();
      cleanupPromises.push(
        dispatch(
          updateRestaurantTableStatus({
            id: targetTable.id,
            payload: {
              status: 'Occupied',
              guestsCurrent: Math.max(1, Number(srcTable.guestsCurrent || srcTable.seats || 1)),
              startedAt: nextStartedAt
            }
          })
        )
      );
    }

    if (cleanupPromises.length > 0) {
      await Promise.all(cleanupPromises);
    }

    if (!remainingMeaningfulOrders.length && !sourceTableId) setSelectedTableId(targetTable.id);
  };

  const printKot = () => {};

  const clearOrderItems = async () => {
    if (!selectedTableId) return;
    setPreventAutoSelect(true);
    await dispatch(clearRestaurantTable(selectedTableId));
    setSelectedTableId(null);
  };

  // ADD KOT: reuses an existing 'ordering' order as long as it hasn't actually had a KOT sent
  // for it yet — whether that order is empty (table just opened) or already has items staff
  // added but never confirmed. Only starts a genuinely fresh blank order once every existing
  // order for this table already has a real KOT (kitchenTicket) — that's the "new round of
  // ordering" case (e.g. dessert after the main course already went to the kitchen).
  //
  // Fixed 2026-08-05: this used to check `!(o.items || []).length` (an "is it empty" check)
  // instead of confirmedOrderIdSet (an "was a KOT actually sent" check) — so clicking Add KOT
  // on a table with items added but never confirmed wrongly treated "has items" as "a KOT was
  // already generated," created a brand-new blank order, and silently orphaned the original
  // one: the table tile kept showing the old order's running total (recalculateTableTotals
  // sums every order with items, confirmed or not), while the panel — now pointed at the new,
  // empty order — showed no items at all.
  const addKotForTable = async (tableId) => {
    const table = tables.find((entry) => entry.id === tableId);
    if (!table) return null;
    const existingOrders = tableOrders[tableId] || [];

    if (existingOrders.length > 0) {
      const reusableOrder = existingOrders.find(
        (o) => o.status === 'ordering' && !confirmedOrderIdSet.has(o.id || o._id)
      );
      if (reusableOrder) {
        setSelectedTableId(tableId);
        setSelectedOrderId(reusableOrder.id || reusableOrder._id);
        return reusableOrder;
      }
      // Every existing order already has a confirmed KOT — start a fresh blank one.
    }

    // Single-flight guard (2026-09-22) — see createOrderInFlightRef comment above. Shares the
    // same tableId-keyed map as startOrderForTable, since either one racing against the other
    // for the same table is the same duplicate-order/fallback-orderNo risk.
    const lockKey = tableId;
    const inFlight = createOrderInFlightRef.current.get(lockKey);
    if (inFlight) {
      const newOrder = await inFlight;
      setSelectedTableId(tableId);
      if (newOrder?.id || newOrder?._id) {
        setSelectedOrderId(newOrder.id || newOrder._id);
      }
      return newOrder;
    }

    // Create a new blank ordering order (carries over guests/waiter from the previous KOT for continuity)
    const baseOrder = existingOrders[existingOrders.length - 1] || null;
    const creation = dispatch(
      createRestaurantOrder({
        table: tableId,
        tableCode: baseOrder?.tableCode || table.code || table.name,
        tableName: baseOrder?.tableName || table.name,
        guests: baseOrder?.guests || table.guestsCurrent || 1,
        waiter: baseOrder?.waiter || undefined,
        orderType: resolveTableZoneKey(table),
        status: 'ordering',
        items: []
      })
    ).unwrap().finally(() => {
      createOrderInFlightRef.current.delete(lockKey);
    });

    createOrderInFlightRef.current.set(lockKey, creation);
    const newOrder = await creation;
    setSelectedTableId(tableId);
    if (newOrder?.id || newOrder?._id) {
      setSelectedOrderId(newOrder.id || newOrder._id);
    }
    return newOrder;
  };

  const cancelOrderById = async (orderId, tableId) => {
    if (!orderId) return;
    setPreventAutoSelect(true);
    // Deleted -> Cancelled (2026-09-02, brain.md §145): a real order (KOT already sent) must be
    // soft-cancelled, never hard-deleted — matches the other call sites in this file (~L580,
    // ~L720) and orderController.js's own deleteOrder guard, which refuses a kotPrinted order.
    const targetOrder = (tableOrders[tableId] || []).find((o) => (o.id || o._id) === orderId);
    if (targetOrder?.kotPrinted) {
      await dispatch(cancelRestaurantOrder({ id: orderId, remark: 'Order cancelled from table view', cancelledBy: user?.name || '' }));
    } else {
      await dispatch(deleteRestaurantOrder(orderId));
    }
    // If no more orders remain on this table, reset table status
    const remainingOrders = (tableOrders[tableId] || []).filter(
      (o) => (o.id || o._id) !== orderId
    );
    if (!remainingOrders.length && tableId) {
      await dispatch(
        updateRestaurantTableStatus({
          id: tableId,
          payload: { status: 'Available', guestsCurrent: 0, runningBill: 0, startedAt: null }
        })
      );
      setSelectedTableId(null);
    }
  };

  // A real KOT (already sent to the kitchen) must be soft-cancelled with a mandatory remark
  // so it stays in the DB for the Cancel KOT Report — unlike cancelOrderById above, which
  // hard-deletes and is only meant for discarding never-sent draft orders.
  const cancelKotWithRemark = async (orderId, tableId, remark) => {
    if (!orderId || !remark) return;
    setPreventAutoSelect(true);
    await dispatch(cancelRestaurantOrder({ id: orderId, remark }));
    const remainingOrders = (tableOrders[tableId] || []).filter(
      (o) => (o.id || o._id) !== orderId
    );
    if (!remainingOrders.length && tableId) {
      await dispatch(
        updateRestaurantTableStatus({
          id: tableId,
          payload: { status: 'Available', guestsCurrent: 0, runningBill: 0, startedAt: null }
        })
      );
      setSelectedTableId(null);
    }
  };

  const updateOrderNotes = async (notes) => {
    if (!currentOrder) return;
    await dispatch(updateRestaurantOrder({ id: currentOrder.id, payload: { notes } }));
  };

  const updateOrderWaiter = async (waiterId) => {
    if (!currentOrder) return;
    const waiter = waiters.find((entry) => entry.id === waiterId);
    await dispatch(updateRestaurantOrder({ id: currentOrder.id, payload: { waiter: waiterId || null, waiterName: waiter?.name || '' } }));
  };

  const generateBill = async (paymentPayload = {}) => {
    if (!currentOrder && !selectedTableId) return;
    const checkoutTableId = selectedTableId;
    // .unwrap() throws on a rejected checkout (validation error, duplicate bill number, network
    // failure, etc.) instead of silently resolving — the caller must catch this and NOT treat the
    // bill as settled, since no PosTransaction was created (never shows in Billing Register).
    const tx = await dispatch(
      checkoutRestaurantOrder({
        orderId: currentOrder?.id,
        payload: {
          tableId:         checkoutTableId,
          subtotal:        paymentPayload.subtotal       ?? 0,
          billNo:          paymentPayload.billNo         || '',
          paymentMethod:   paymentPayload.paymentMethod  || 'cash',
          splitPayments:   paymentPayload.splitPayments  || [],
          taxAmount:       paymentPayload.tax            || 0,
          discountAmount:  paymentPayload.discountAmount || 0,
          serviceCharge:   paymentPayload.serviceCharge  || 0,
          // Manual send-on-print (2026-11-16) — opt-in WhatsApp checkbox on the Bill Preview
          // dialog, default unchecked. generateBill has exactly one caller (handlePaidReceiptComplete,
          // dine-in only), so this is always explicit here — true only when staff actually checked
          // the box. Every OTHER checkout path (take-away/room-service/etc.) never sends this field
          // at all, so checkoutOrder's own default (true) keeps their existing auto-send unchanged.
          sendWhatsapp: paymentPayload.sendWhatsapp === true,
          // The dine-in receipt prints before this save, so the save has to record that print.
          billCopyPrinted: paymentPayload.billCopyPrinted === true,
          sectionRoundOff: paymentPayload.sectionRoundOff === true,
          roundOff:       paymentPayload.grandTotal != null
                             ? +(Math.round(paymentPayload.grandTotal) - (paymentPayload.grandTotal || 0)).toFixed(2)
                             : 0,
          discountType:    paymentPayload.discountType   || 'general',
          discountReason:  paymentPayload.discountReason || '',
          specialOffer:    paymentPayload.specialOffer,
          custName:        paymentPayload.custName       || '',
          customerPhone:   paymentPayload.customerPhone  || '',
          companyName:     paymentPayload.companyBillDetails?.companyName || '',
          gstin:           paymentPayload.companyBillDetails?.gstin       || '',
          // Event switch (2026-11-19) — explicit override from ProcessPaymentDialog (covers both
          // the Pax-dialog toggle, already persisted on the order, and a last-minute toggle made
          // here if staff forgot earlier); posController falls back to the order's own flag if omitted.
          isEvent:         !!paymentPayload.isEvent,
          notes:           paymentPayload.customerPhone ? `Customer: ${paymentPayload.customerPhone}` : '',
          // Hotel integration
          postToRoom:      paymentPayload.postToRoom      || false,
          hotelBookingId:  paymentPayload.hotelBookingId  || '',
          hotelRoomNumber: paymentPayload.hotelRoomNumber || '',
          hotelGuestName:  paymentPayload.hotelGuestName  || '',
          // Amount actually deferred to the room (2026-07-10) — the whole bill for a traditional
          // Post to Room, or just one split leg's amount when the rest was collected now.
          roomPostAmount:  paymentPayload.roomPostAmount  || 0,
          bankTransferDetails: paymentPayload.bankTransferDetails || {},
          upiDetails:  paymentPayload.upiDetails  || {},
          cardDetails: paymentPayload.cardDetails || {},
          // On Account (2026-11-20, bar-shop) — undefined for every other payment method.
          onAccountTendered: paymentPayload.onAccountTendered,
          // Payment Date (agent.md, 2026-10-22) — omitted entirely when not provided (BTC/HO
          // Advance/Post to Room/whole-bill deferred — ProcessPaymentDialog.jsx doesn't send it
          // for those), same absent-not-null convention as everywhere else this field appears.
          ...(paymentPayload.paymentDate ? { paymentDate: paymentPayload.paymentDate } : {})
        }
      })
    ).unwrap();
    if (checkoutTableId) {
      await dispatch(
        updateRestaurantTableStatus({
          id: checkoutTableId,
          payload: {
            status: 'Cleaning',
            guestsCurrent: 0,
            runningBill: 0,
            startedAt: null
          }
        })
      );
    }
    // Returned so the caller can fire a manual Email send (2026-11-16, no WhatsApp-style
    // tenant-level auto-send exists for email) against the bill that was just created.
    return tx;
  };

  // White Bill checkout — a price-less verification bill was printed instead of a real
  // payment. Closes the order and frees the table for cleaning, mirroring generateBill's
  // table-status update, but skips every financial field since no PosTransaction is made.
  const generateWhiteBillCheckout = async (billNo = '', whiteBillRemark = '') => {
    if (!currentOrder && !selectedTableId) return;
    const checkoutTableId = selectedTableId;
    await dispatch(
      checkoutRestaurantOrder({
        orderId: currentOrder?.id,
        payload: {
          tableId: checkoutTableId,
          isWhiteBillCheckout: true,
          billNo,
          whiteBillRemark
        }
      })
    );
    if (checkoutTableId) {
      await dispatch(
        updateRestaurantTableStatus({
          id: checkoutTableId,
          payload: {
            status: 'Cleaning',
            guestsCurrent: 0,
            runningBill: 0,
            startedAt: null
          }
        })
      );
    }
  };

  // NC (Non-Chargeable) bill checkout (2026-07-10) — mirrors generateWhiteBillCheckout exactly:
  // a price-less bill (with its own bill number, recorded in NC Report) was printed instead of a
  // real payment. Closes the order and frees the table for cleaning; no PosTransaction is made.
  const generateNcCheckout = async (billNo = '', ncReason = '') => {
    if (!currentOrder && !selectedTableId) return;
    const checkoutTableId = selectedTableId;
    await dispatch(
      checkoutRestaurantOrder({
        orderId: currentOrder?.id,
        payload: {
          tableId: checkoutTableId,
          isNonChargeable: true,
          billNo,
          ncReason
        }
      })
    );
    if (checkoutTableId) {
      await dispatch(
        updateRestaurantTableStatus({
          id: checkoutTableId,
          payload: {
            status: 'Cleaning',
            guestsCurrent: 0,
            runningBill: 0,
            startedAt: null
          }
        })
      );
    }
  };

  const markTableAvailable = async (tableId) => {
    if (!tableId) return;
    await dispatch(clearRestaurantTable(tableId));
  };

  // Undo Bill Printed (2026-09-04, agent.md) — corrects an accidental Print Final Bill click.
  // Server-enforced Super Admin only (tableRoutes.js); this client-side check only controls
  // whether the button renders at all, it is not the actual access control.
  const isSuperAdmin = ['super admin', 'super-admin', 'admin'].includes(normalizeRole(user?.role));
  const clearBillPrinted = async (tableId) => {
    if (!tableId) return;
    await dispatch(clearTableBillPrinted(tableId));
  };

  const updateReservationField = (field, value) => setReservationForm((prev) => ({ ...prev, [field]: value }));

  const createReservation = async (tableId) => {
    await dispatch(
      reserveRestaurantTable({
        id: tableId,
        payload: {
          name: reservationForm.name,
          date: reservationForm.date,
          time: reservationForm.time,
          phone: reservationForm.phone,
          guests: Number(reservationForm.guests) || 1,
          advance: Number(reservationForm.advance) || 0
        }
      })
    );
    setReservationForm({ name: '', time: '', phone: '', guests: 2, advance: '' });
  };

  const cancelReservation = async (tableId, reservationId) => {
    await dispatch(removeRestaurantReservation({ tableId, reservationId, action: 'cancel' }));
  };

  const completeReservation = async (tableId, reservationId) => {
    await dispatch(removeRestaurantReservation({ tableId, reservationId, action: 'complete' }));
  };

  // Single Item Cancel (2026-08-10) — a cancelled line was never collected, so it must
  // contribute 0 to orderTotal below (and every other total this feeds). Kept in the array
  // rather than filtered out so OrderPanel.jsx can still show it (struck through) for
  // in-service visibility of what was cancelled and why.
  // Bug fix (2026-08-10) — _draftQuantity used to be just `Number(item.quantity) || 0`, which is
  // truthy for EVERY real item regardless of whether it was ever sent to the kitchen. That made
  // every consumer of _draftQuantity (OrderPanel.jsx's delete-button disable check, and Single
  // Item Cancel/Transfer's canCancelItem/canTransferItem gates) never correctly detect "already
  // confirmed". The server already tracks this via item.sentQuantity (bumped to match quantity
  // the moment a KOT is created — kitchenController.js's buildUnsyncedItems); correct meaning:
  // how much of this line's quantity is STILL draft/unsent. See deriveOrderItemsView above.
  const selectedOrderItems = useMemo(
    () => deriveOrderItemsView(currentOrder, menuItemsCatalog, printStationsCatalog),
    [currentOrder, menuItemsCatalog, printStationsCatalog]
  );

  const orderTotal = useMemo(() => selectedOrderItems.reduce((sum, item) => sum + item.lineTotal, 0), [selectedOrderItems]);
  const splitPreview = useMemo(
    () => ({
      people: Math.ceil(orderTotal / Math.max(currentOrder?.guests || 1, 1)),
      items: selectedOrderItems.map((item) => ({ ...item, splitValue: item.lineTotal }))
    }),
    [currentOrder, orderTotal, selectedOrderItems]
  );

  return {
    activeCategory,
    addFreeItemToOrder,
    addItemToOrder,
    addOpenItemToOrder,
    cancelReservation,
    completeReservation,
    copyKotItemsToOrder,
    assignGuests,
    setOrderEvent,
    directEditOrderId,
    setDirectEditOrderId,
    kotSaveRequest,
    requestKotSave,
    confirmKotSave,
    rejectKotSave,
    closeKotSaveRequest,
    createOrder,
    createOrderGuests,
    createOrderTarget,
    createOrderWaiter,
    createReservation,
    currentOrder,
    currentTime,
    filteredMenuItems,
    generateBill,
    generateWhiteBillCheckout,
    generateNcCheckout,
    loading,
    markTableAvailable,
    isSuperAdmin,
    clearBillPrinted,
    menuCategories,
    menuItemsCatalog,
    printStationsCatalog,
    menuSearch,
    categorySearch,
    mergeSelectedTableWith,
    transferSelectedTableTo,
    openTable,
    orderTotal,
    tableOrders,
    cancelOrderById,
    cancelKotWithRemark,
    addKotForTable,
    clearOrderItems,
    printKot,
    reservationForm,
    reservationTarget,
    seatReservedTable,
    selectedOrderItems,
    selectedTable,
    selectedTableId,
    setActiveCategory,
    setCreateOrderGuests,
    setCreateOrderTarget,
    setCreateOrderWaiter,
    setMenuSearch,
    setCategorySearch,
    setReservationTarget,
    setSelectedTableId,
    setSelectedOrderId,
    setSplitConfig,
    splitConfig,
    splitPreview,
    tables,
    updateItemQuantity,
    updateOrderNotes,
    updateOrderWaiter,
    updateReservationField,
    waiters,
    updateWaiterStatus: () => {}
  };
}
