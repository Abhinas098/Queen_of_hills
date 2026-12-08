import { createAsyncThunk, createSlice, original } from '@reduxjs/toolkit';
import { isEqual } from 'lodash-es';

import * as restaurantApi from '../../api/restaurant';
import createSaveQueue from './saveQueue';
import { openSnackbar } from './snackbar';

// A refetch returns new objects even when nothing changed. Keeping the old object for an
// unchanged record lets memoised table cards skip rendering.
const keepUnchanged = (previous = [], next = []) => {
  const byId = new Map(previous.map((entry) => [entry.id, entry]));
  return next.map((entry) => {
    const old = byId.get(entry.id);
    return old && isEqual(old, entry) ? old : entry;
  });
};

// Same, and also keeps the old array when nothing in it changed, so nothing built from the menu is
// worked out again. A missing list means its request failed.
const keepCatalog = (previous = [], next) => {
  if (!next) return previous;
  const merged = keepUnchanged(previous, next);
  return merged.length === previous.length && merged.every((entry, index) => entry === previous[index]) ? previous : merged;
};

// An order or table action reloads the menu too once it is this old, so a screen left open still
// picks up price and stock changes made on another device.
const CATALOG_MAX_AGE_MS = 60 * 1000;

const initialState = {
  menuItems: [],
  printStations: [],
  rateCategories: [],
  stockGroups: [],
  tables: [],
  staffMembers: [],
  orders: [],
  kitchenTickets: [],
  posSummary: { totalSales: 0, transactions: 0, avgBillValue: 0 },
  loading: false,
  mutating: false,
  error: '',
  // Report slices — each report owns its own rows/loading/error
  billingRows: [],
  billingLoading: false,
  billingError: '',
  gstRows: [],
  gstLoading: false,
  gstError: '',
  kotRows: [],
  kotLoading: false,
  kotError: '',
  cancelKotRows: [],
  cancelKotLoading: false,
  cancelKotError: '',
  receiptNoteRows: [],
  receiptNoteLoading: false,
  receiptNoteError: '',
  receiptNoteParties: [],
  ingredientRates: [],
  suppliers: [],
  stockItems: [],
  locationMasters: [],
  itemTypeMasters: [],
  unitMasters: [],
  channelMasters: [],
  saleTypeMasters: [],
  designations: [],
  storeStock: [],
  storeStockLoading: false,
  allotments: [],
  consumption: [],
  returnSpoilage: [],
  ledgerReportRows: [],
  ledgerReportLoading: false,
  waiterReportRows: [],
  waiterReportLoading: false,
  waiterReportError: '',
  cashierReportRows: [],
  cashierReportLoading: false,
  cashierReportError: '',
  cashierCashRecord: null,
  cashierCashRecordLoading: false,
  repeatCustomerRows: [],
  repeatCustomerSummary: { totalUniqueCustomers: 0, repeatedCustomers: 0, totalVisitsByRepeated: 0, totalSalesFromRepeated: 0 },
  repeatCustomerLoading: false,
  repeatCustomerError: '',
  // Sequence guards so an older in-flight response can never clobber state written by a newer
  // one (2026-09-16 fix — overlapping fetchRestaurantData/updateRestaurantOrder calls were
  // resolving out of order, briefly reverting state.tables and silently reverting order.items).
  latestFetchRequestId: null,
  // Guarded apart from the above: a lighter refresh must not discard a menu that is still loading.
  latestCatalogRequestId: null,
  catalogLoadedAt: 0,
  // The last refresh failed in part, so some of what is on screen may be old.
  catalogFailed: false,
  operationsFailed: false,
  orderUpdateRequestIds: {},
  tableRefreshRequestIds: {},
  // What this screen has done and the server has not confirmed yet. It is laid over every reload
  // (see the reducer at the end of this file), so a tap is never undone by an older answer.
  unsavedItems: {}, // orderId -> { items, payload, version, savedItems }
  unsavedOrders: {}, // orders shown before the server has created them
  tableHolds: {}, // requestId -> { tableId, patch, removed }
};

// Item edits are saved one request at a time per order.
const itemSaves = createSaveQueue();
// Orders on their way to the server: id -> promise of whether it was created.
const creatingOrders = new Map();
let editCount = 0;

export const hasUnsavedOrders = () => itemSaves.pending() || creatingOrders.size > 0;

// Anything that reads the order on the server (KOT, bill, payment) waits for this first.
export const flushOrderSaves = async () => {
  const created = await Promise.all([...creatingOrders.values()]);
  const saved = await itemSaves.flush();
  return saved && created.every(Boolean);
};

const requireOrdersSaved = async () => {
  if (!(await flushOrderSaves())) throw new Error('The last change to the order was not saved. Check the order and try again.');
};

// An id in the database's own format, so an order can be used before the server has answered.
export const newOrderId = () =>
  Math.floor(Date.now() / 1000)
    .toString(16)
    .padStart(8, '0') + Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

const showError = (dispatch, message) =>
  dispatch(openSnackbar({ open: true, message, variant: 'alert', alert: { color: 'error' }, severity: 'error', close: true }));

export const fetchRestaurantData = createAsyncThunk('restaurant/fetchAll', async (_, { getState, dispatch, requestId, rejectWithValue }) => {
  try {
    const data = await restaurantApi.fetchRestaurantSnapshot({
      haveMenu: getState().restaurant.menuItems.length > 0,
      // The tables show as soon as they arrive; a large menu does not hold them back.
      onOperations: (operations) => dispatch({ type: 'restaurant/earlyOperations', payload: { requestId, operations } })
    });
    return { ...data, loadedAt: Date.now() };
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load restaurant data' });
  }
});

// The menu and its masters alone, for the background reload above.
export const fetchRestaurantCatalogData = createAsyncThunk('restaurant/fetchCatalog', async (_, { getState, rejectWithValue }) => {
  try {
    return { ...(await restaurantApi.fetchRestaurantCatalog({ haveMenu: getState().restaurant.menuItems.length > 0 })), loadedAt: Date.now() };
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load menu' });
  }
});

export const fetchRestaurantOperationsData = createAsyncThunk('restaurant/fetchOperations', async (_, { rejectWithValue }) => {
  try {
    return await restaurantApi.fetchRestaurantOperations();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load restaurant data' });
  }
});

export const fetchRestaurantLiveData = createAsyncThunk('restaurant/fetchLive', async (_, { rejectWithValue }) => {
  try {
    return await restaurantApi.fetchRestaurantLive();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load restaurant data' });
  }
});

// Used after order, table, bill and staff actions.
// The menu is NEVER waited for here: a Make Bill, order or payment action only needs the tables and
// orders back. A stale or empty menu is reloaded in the background, at most once per CATALOG_MAX_AGE_MS
// (a failed or empty try counts too, so a slow menu cannot make every action wait for it again).
let catalogAttemptAt = 0;
export const refreshRestaurantOperations = () => (dispatch, getState) => {
  const { catalogLoadedAt } = getState().restaurant;
  const now = Date.now();
  if (now - catalogLoadedAt >= CATALOG_MAX_AGE_MS && now - catalogAttemptAt >= CATALOG_MAX_AGE_MS) {
    catalogAttemptAt = now;
    dispatch(fetchRestaurantCatalogData());
  }
  return dispatch(fetchRestaurantOperationsData());
};

// Point 22 Option B (2026-09-26) — BillingRegister.jsx's own lightweight tables-only fetch, see
// fetchTablesList's own comment in api/restaurant.js for why this doesn't reuse fetchRestaurantData.
export const fetchTablesOnly = createAsyncThunk('restaurant/fetchTablesOnly', async (_, { rejectWithValue }) => {
  try {
    return await restaurantApi.fetchTablesList();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load tables' });
  }
});

export const createRestaurantMenuItem = createAsyncThunk('restaurant/createMenuItem', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const created = await restaurantApi.createMenuItem(payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return created;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create menu item' });
  }
});

export const uploadRestaurantMenuImage = createAsyncThunk('restaurant/uploadMenuImage', async (file, { rejectWithValue }) => {
  try {
    return await restaurantApi.uploadMenuImageAsset(file);
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to upload menu image' });
  }
});

export const deleteRestaurantMenuItem = createAsyncThunk('restaurant/deleteMenuItem', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteMenuItem(id);
    await dispatch(fetchRestaurantData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete menu item' });
  }
});

export const updateRestaurantMenuItem = createAsyncThunk('restaurant/updateMenuItem', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.updateMenuItemById(id, payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update menu item' });
  }
});

export const toggleRestaurantMenuStock = createAsyncThunk('restaurant/toggleMenuStock', async (id, { dispatch, rejectWithValue }) => {
  // Optimistically toggle instantly in Redux state
  dispatch(restaurantSlice.actions.optimisticToggleMenuStock(id));
  try {
    const res = await restaurantApi.toggleMenuStock(id);
    return { id, data: res?.data || res };
  } catch (error) {
    // Revert if API fails
    dispatch(restaurantSlice.actions.optimisticToggleMenuStock(id));
    return rejectWithValue({ message: error?.message || 'Failed to update menu item' });
  }
});

export const createRestaurantPrintStation = createAsyncThunk('restaurant/createPrintStation', async (payload, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.createPrintStation(payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create print station' });
  }
});

export const updateRestaurantPrintStation = createAsyncThunk('restaurant/updatePrintStation', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.updatePrintStationById(id, payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update print station' });
  }
});

export const deleteRestaurantPrintStation = createAsyncThunk('restaurant/deletePrintStation', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deletePrintStationById(id);
    await dispatch(fetchRestaurantData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete print station' });
  }
});

export const createRestaurantRateCategory = createAsyncThunk('restaurant/createRateCategory', async (payload, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.createRateCategory(payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create rate category' });
  }
});

export const updateRestaurantRateCategory = createAsyncThunk('restaurant/updateRateCategory', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.updateRateCategoryById(id, payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update rate category' });
  }
});

export const deleteRestaurantRateCategory = createAsyncThunk('restaurant/deleteRateCategory', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteRateCategoryById(id);
    await dispatch(fetchRestaurantData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue(error.message);
  }
});

export const createRestaurantStockGroup = createAsyncThunk('restaurant/createStockGroup', async (payload, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.createStockGroup(payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue(error.message);
  }
});

export const updateRestaurantStockGroup = createAsyncThunk('restaurant/updateStockGroup', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.updateStockGroupById(id, payload);
    await dispatch(fetchRestaurantData()).unwrap();
    return true;
  } catch (error) {
    return rejectWithValue(error.message);
  }
});

export const deleteRestaurantStockGroup = createAsyncThunk('restaurant/deleteStockGroup', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteStockGroupById(id);
    await dispatch(fetchRestaurantData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete stock group' });
  }
});

export const fetchNextEmpId = createAsyncThunk('restaurant/fetchNextEmpId', async (_, { rejectWithValue }) => {
  try {
    return await restaurantApi.getNextEmpId();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to fetch next EMP ID' });
  }
});

export const createRestaurantStaffMember = createAsyncThunk('restaurant/createStaffMember', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const staff = await restaurantApi.createStaffMember(payload);
    dispatch(refreshRestaurantOperations());
    return staff;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create staff member' });
  }
});

export const updateRestaurantStaffMember = createAsyncThunk(
  'restaurant/updateStaffMember',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      const staff = await restaurantApi.updateStaffMember(id, payload);
      dispatch(refreshRestaurantOperations());
      return staff;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to update staff member' });
    }
  }
);

export const deleteRestaurantStaffMember = createAsyncThunk('restaurant/deleteStaffMember', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteStaffMember(id);
    dispatch(refreshRestaurantOperations());
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete staff member' });
  }
});

// Single-table status refresh (2026-09-16, agent.md) — see fetchTableById's own comment in
// api/restaurant.js for the full root-cause writeup. Fire-and-forget from createRestaurantOrder/
// updateRestaurantOrder below so state.tables never drifts from what the server's
// recalculateTableTotals just computed, without paying for a full fetchRestaurantData() snapshot.
export const refreshTableStatus = createAsyncThunk('restaurant/refreshTableStatus', async (tableId, { rejectWithValue }) => {
  try {
    return await restaurantApi.fetchTableById(tableId);
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to refresh table' });
  }
});

// With a `draftId` the order is on screen at once under that id, and saved in the background.
export const createRestaurantOrder = createAsyncThunk('restaurant/createOrder', async ({ draftId, ...payload }, { dispatch, rejectWithValue }) => {
  try {
    const request = restaurantApi.createOrder(draftId ? { ...payload, clientOrderId: draftId } : payload);
    if (draftId) {
      creatingOrders.set(
        draftId,
        request
          .then(
            () => true,
            () => false
          )
          .then((created) => {
            creatingOrders.delete(draftId);
            return created;
          })
      );
    }
    const order = await request;
    if (order.tableId) dispatch(refreshTableStatus(order.tableId));
    // Buy X Get Y moved free units on another KOT of this table.
    if (order.happyHourRefresh) dispatch(refreshRestaurantOperations());
    return order;
  } catch (error) {
    if (draftId) showError(dispatch, `The order was not saved: ${error?.message || 'please try again'}`);
    return rejectWithValue({ message: error?.message || 'Failed to create order' });
  }
});

export const updateRestaurantOrder = createAsyncThunk('restaurant/updateOrder', async ({ id, payload, itemsVersion }, { dispatch, rejectWithValue }) => {
  try {
    if ((await creatingOrders.get(id)) === false) throw new Error('The order was not saved');
    // A caller replacing the items outright must not be overtaken by an edit still waiting to go.
    if (payload?.items && !itemsVersion) await itemSaves.flush(id);
    const order = await restaurantApi.updateOrder(id, payload);
    if (order.tableId) dispatch(refreshTableStatus(order.tableId));
    if (order.happyHourRefresh) dispatch(refreshRestaurantOperations());
    return order;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update order' });
  }
});

// Shows the edited items at once and saves them in the background.
export const queueOrderItems =
  ({ orderId, items, payload }) =>
  (dispatch, getState) => {
    editCount += 1;
    dispatch({ type: 'restaurant/holdOrderItems', payload: { orderId, items, payload, version: editCount } });
    itemSaves.push(orderId, async () => {
      if ((await creatingOrders.get(orderId)) === false) return false;
      const held = getState().restaurant.unsavedItems[orderId];
      if (!held) return true;
      const result = await dispatch(updateRestaurantOrder({ id: orderId, payload: { items: held.payload }, itemsVersion: held.version }));
      if (!updateRestaurantOrder.rejected.match(result)) return true;
      dispatch({ type: 'restaurant/releaseOrderItems', payload: { orderId, restore: true } });
      dispatch(refreshRestaurantOperations());
      showError(dispatch, `Items not saved: ${result.payload?.message || 'please try again'}. The order shows what is saved.`);
      return false;
    });
  };

// For an order that is about to be removed: edits not sent yet are forgotten.
export const dropOrderItems = (orderId) => async (dispatch) => {
  await itemSaves.drop(orderId);
  dispatch({ type: 'restaurant/releaseOrderItems', payload: { orderId } });
};

export const updateRestaurantOrderStatus = createAsyncThunk(
  'restaurant/updateOrderStatus',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      await requireOrdersSaved();
      const order = await restaurantApi.updateOrderStatus(id, payload);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return order;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to update order status' });
    }
  }
);

export const deleteRestaurantOrder = createAsyncThunk('restaurant/deleteOrder', async (id, { dispatch, rejectWithValue }) => {
  try {
    await dispatch(dropOrderItems(id));
    // Never created: there is nothing on the server to delete.
    if ((await creatingOrders.get(id)) === false) return id;
    await restaurantApi.deleteOrder(id);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return id;
  } catch (error) {
    // Refresh even on failure (e.g. 404 — order already gone) so a stale copy doesn't linger in
    // the store and get retried forever by useRestaurantFloor.js's stale-draft sweep interval.
    dispatch(refreshRestaurantOperations());
    return rejectWithValue({ message: error?.message || 'Failed to delete order' });
  }
});

export const cancelRestaurantOrder = createAsyncThunk('restaurant/cancelOrder', async ({ id, remark, cancelledBy }, { dispatch, rejectWithValue }) => {
  try {
    await requireOrdersSaved();
    const order = await restaurantApi.cancelOrder(id, { remark, cancelledBy });
    await dispatch(refreshRestaurantOperations()).unwrap();
    return order;
  } catch (error) {
    return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel order' });
  }
});

// Single Item Cancel (2026-08-10) — same refetch-the-whole-snapshot convention as
// cancelRestaurantOrder above (also refreshes kitchenTickets, needed since this also flips a
// KitchenTicket item's `cancelled` flag server-side for the Kitchen Display).
export const cancelOrderItemThunk = createAsyncThunk('restaurant/cancelOrderItem', async ({ orderId, itemId, reason }, { dispatch, rejectWithValue }) => {
  try {
    await requireOrdersSaved();
    const order = await restaurantApi.cancelOrderItem(orderId, itemId, reason);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return order;
  } catch (error) {
    return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel item' });
  }
});

export const reserveRestaurantTable = createAsyncThunk('restaurant/reserveTable', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const table = await restaurantApi.reserveTable(id, payload);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return table;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to reserve table' });
  }
});

export const removeRestaurantReservation = createAsyncThunk('restaurant/removeReservation', async ({ tableId, reservationId, action }, { dispatch, rejectWithValue }) => {
  try {
    const table = await restaurantApi.removeReservation(tableId, reservationId, action);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return table;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to remove reservation' });
  }
});

export const createRestaurantTable = createAsyncThunk('restaurant/createTable', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const table = await restaurantApi.createTable(payload);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return table;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create table' });
  }
});

export const updateRestaurantTable = createAsyncThunk('restaurant/updateTable', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const table = await restaurantApi.updateTable(id, payload);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return table;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update table' });
  }
});

export const deleteRestaurantTable = createAsyncThunk('restaurant/deleteTable', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteTable(id);
    await dispatch(refreshRestaurantOperations()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete table' });
  }
});

export const clearRestaurantTable = createAsyncThunk('restaurant/clearTable', async (id, { dispatch, rejectWithValue }) => {
  try {
    await requireOrdersSaved();
    const table = await restaurantApi.clearTable(id);
    await dispatch(refreshRestaurantOperations());
    return table;
  } catch (error) {
    showError(dispatch, `The table was not cleared: ${error?.message || 'please try again'}`);
    dispatch(refreshRestaurantOperations());
    return rejectWithValue({ message: error?.message || 'Failed to clear table' });
  }
});

export const updateRestaurantTableStatus = createAsyncThunk(
  'restaurant/updateTableStatus',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      await requireOrdersSaved();
      const table = await restaurantApi.updateTableStatus(id, payload);
      await dispatch(refreshRestaurantOperations());
      return table;
    } catch (error) {
      showError(dispatch, `The table was not updated: ${error?.message || 'please try again'}`);
      dispatch(refreshRestaurantOperations());
      return rejectWithValue({ message: error?.message || 'Failed to update table status' });
    }
  }
);

export const syncRestaurantKitchenTicket = createAsyncThunk(
  'restaurant/syncKitchenTicket',
  async ({ order, status, items, table, orderType, ticketId }, { getState, dispatch, rejectWithValue }) => {
    try {
      const kitchenTickets = getState().restaurant.kitchenTickets || [];
      const existing = ticketId
        ? kitchenTickets.find((ticket) => ticket.id === ticketId)
        : kitchenTickets.find((ticket) => ticket.order === order.id || ticket.order?._id === order.id);
      const ticketPayload = {
        order: order.id,
        table: table?.id || order.tableId || undefined,
        tableCode: table?.code || order.tableCode || '',
        tableName: table?.name || order.tableName || table?.code || 'Walk-in',
        area: table?.area || 'General',
        orderType: orderType || order.orderType || 'dine-in',
        status,
        items: (items || order.items || []).map((item) => ({
          menuItem: item.menuItem || undefined,
          itemId: item.itemId,
          name: item.name,
          prepTimeLabel: item.prepTimeLabel || item.prepTime || '',
          quantity: item.quantity,
          done: Boolean(item.done),
          price: Number(item.price ?? item.unitPrice ?? 0) || 0
        }))
      };

      await requireOrdersSaved();

      if (status === 'pending') {
        if (existing?.id) {
          await restaurantApi.deleteKitchenTicket(existing.id);
        }
        if (!existing?.id) {
          await restaurantApi.updateOrderStatus(order.id, { status: 'pending' });
        }
      } else if (existing?.id && status === 'cooking') {
        await restaurantApi.updateKitchenTicket(existing.id, ticketPayload);
      } else if (existing?.id && (status !== 'cooking' || Boolean(ticketId))) {
        await restaurantApi.updateKitchenTicketStatus(existing.id, { status });
      } else {
        await restaurantApi.createKitchenTicket(ticketPayload);
      }

      await dispatch(refreshRestaurantOperations()).unwrap();
      return true;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to sync kitchen ticket' });
    }
  }
);

export const markTableBillPrinted = createAsyncThunk(
  'restaurant/markBillPrinted',
  async ({ tableId, payload }, { dispatch, rejectWithValue }) => {
    try {
      await requireOrdersSaved();
      const response = await restaurantApi.markTableBillPrinted(tableId, payload);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return response;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to mark bill as printed' });
    }
  }
);

// Undo Bill Printed (2026-09-04) — Super Admin only, server-enforced.
export const clearTableBillPrinted = createAsyncThunk(
  'restaurant/clearBillPrinted',
  async (tableId, { dispatch, rejectWithValue }) => {
    try {
      const response = await restaurantApi.clearTableBillPrinted(tableId);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return response;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to clear Bill Printed status' });
    }
  }
);

// Persists a bill number the moment it's drawn off the shared sequence (ProcessPaymentDialog's
// onBillNoReserved) — well before Print Final Bill / markTableBillPrinted ever fires — so a table
// closed with X before printing still resumes on the same number next open (brain.md §26.7).
export const reserveTableBillNo = createAsyncThunk(
  'restaurant/reserveTableBillNo',
  async ({ tableId, billNo, billPart }, { dispatch, rejectWithValue }) => {
    try {
      const response = await restaurantApi.reserveTableBillNo(tableId, billNo, billPart);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return response;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to reserve bill number' });
    }
  }
);

// Persists SplitBillDialog's whole in-progress session — brain.md §65 follow-up (fixes: closing
// the Split Bill dialog before finishing every bill silently lost already-printed bill numbers,
// since the session previously lived only in RestaurantTablesPOSModule.jsx's local React state).
export const saveSplitBillSession = createAsyncThunk(
  'restaurant/saveSplitBillSession',
  async ({ tableId, session }, { dispatch, rejectWithValue }) => {
    try {
      const response = await restaurantApi.saveSplitBillSession(tableId, session);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return response;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to save split bill session' });
    }
  }
);

export const checkoutRestaurantOrder = createAsyncThunk(
  'restaurant/checkoutOrder',
  async ({ orderId, payload }, { dispatch, rejectWithValue }) => {
    try {
      await requireOrdersSaved();
      const response = await restaurantApi.checkoutOrder(orderId, payload);
      // The bill is saved from here on; a failed reload must not report it as unsaved.
      await dispatch(refreshRestaurantOperations());
      return response;
    } catch (error) {
      dispatch(refreshRestaurantOperations());
      return rejectWithValue({ message: error?.message || 'Failed to checkout order' });
    }
  }
);

export const splitCheckoutRestaurantOrder = createAsyncThunk(
  'restaurant/splitCheckout',
  async ({ orderId, bills, provisional = false }, { dispatch, rejectWithValue }) => {
    try {
      await requireOrdersSaved();
      const response = await restaurantApi.splitCheckoutOrder(orderId, bills, provisional);
      await dispatch(refreshRestaurantOperations()).unwrap();
      return response;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to complete split checkout' });
    }
  }
);

export const standaloneCheckoutRestaurantOrder = createAsyncThunk(
  'restaurant/standaloneCheckout',
  async (payload, { rejectWithValue }) => {
    try {
      return await restaurantApi.standaloneCheckoutOrder(payload);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to save standalone order' });
    }
  }
);

// ── Report thunks ────────────────────────────────────────────────────────────

export const fetchBillingRegisterData = createAsyncThunk(
  'restaurant/fetchBillingRegister',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchBillingRegister(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Billing Register' });
    }
  }
);

export const fetchGstWiseGuestData = createAsyncThunk(
  'restaurant/fetchGstWiseGuest',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchBillingRegister({ ...params, gstOnly: true });
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load GST report' });
    }
  }
);

export const fetchKotRegisterData = createAsyncThunk(
  'restaurant/fetchKotRegister',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchKotRegister(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load KOT Register' });
    }
  }
);

export const fetchCancelKotReportData = createAsyncThunk(
  'restaurant/fetchCancelKotReport',
  async (params, { rejectWithValue }) => {
    try {
      // Fetch full KOT register so we can capture both full cancelled KOTs and partial item cancellations.
      // Bug fix (2026-09-23): a single fetchKotRegister(params) call used the server's DEFAULT
      // status filter ({ $nin: ['ordering', 'cancelled'] }, reportController.js's getKotRegister),
      // which excludes cancelled orders BEFORE this function's own isWholeOrderCancelled check ever
      // ran — a fully-cancelled KOT could never appear in allKotData at all, so "Cancel Selected
      // KOT" (whole-order cancel) never showed up in the Cancel KOT Report, even though a partial
      // item-cancel (editLog entry on a still-active order) worked fine, since active orders DO
      // pass the default filter. Two parallel calls instead: the default-filter one still supplies
      // the active orders whose editLog holds partial item-cancel entries, and a second explicit
      // status: 'cancelled' call supplies the whole-order cancellations the first one was dropping.
      // Deduped by id in case an order somehow matched both (shouldn't happen — the two filters are
      // mutually exclusive on status — but cheap insurance against a future server-side change).
      const [activeKotData, cancelledKotData] = await Promise.all([
        restaurantApi.fetchKotRegister({ ...params, kinds: '1' }),
        restaurantApi.fetchKotRegister({ ...params, status: 'cancelled', kinds: '1' }),
      ]);
      const seenIds = new Set();
      const allKotData = [...activeKotData, ...cancelledKotData].filter((kot) => {
        const key = kot.orderId || kot.id;
        if (seenIds.has(key)) return false;
        seenIds.add(key);
        return true;
      });

      const cancelledEntries = [];

      // KOT / BOT and ticket numbers of the named items (only sent with separate KOT / BOT).
      const kindsOf = (kot, names) => {
        const found = names.map((name) => kot.itemKinds?.[String(name).trim().toLowerCase()]).filter(Boolean);
        return {
          kinds: ['KOT', 'BOT'].filter((kind) => found.some((entry) => entry.kinds.includes(kind))),
          tickets: [...new Set(found.flatMap((entry) => entry.tickets))].sort(),
        };
      };

      (allKotData || []).forEach((kot) => {
        if (kot.discarded) {
          cancelledEntries.push({ ...kot, cancelType: 'Item Cancel', status: 'Item Cancelled' });
          return;
        }
        const isWholeOrderCancelled = kot.status === 'cancelled';
        const editLog = kot.editLog || [];
        
        // Check for item cancellation logs in editLog
        const itemCancelLogs = editLog.filter((log) => 
          String(log.summary || '').toLowerCase().includes('item cancelled')
        );

        if (isWholeOrderCancelled) {
          cancelledEntries.push({
            ...kot,
            ...kindsOf(kot, Object.keys(kot.itemKinds || {})),
            // Sort key fix (2026-09-23) — kot.date is the order's START time (o.startedAt,
            // reportController.js), not when it was cancelled; an order left open for hours before
            // being cancelled would sort by the wrong moment. departureTime is o.closedAt, which
            // cancelOrder (orderController.js) sets to `new Date()` at the exact cancellation
            // instant — the correct "most recent activity" timestamp for this row, matching what
            // the item-cancel branch below already uses (log.at, its own cancellation instant).
            date: kot.departureTime || kot.date,
            cancelType: 'Full KOT',
            status: 'Cancelled'
          });
        } else if (itemCancelLogs.length > 0) {
          // Has cancelled items on an active KOT
          itemCancelLogs.forEach((log, lIdx) => {
            // Summary format: "Item cancelled — ItemName ×Qty — Reason"
            const match = String(log.summary || '').match(/Item cancelled — (.*?) ×(\d+) — (.*)/i);
            const itemName = match ? match[1] : 'Cancelled Item';
            const qty = match ? match[2] : 1;
            const reason = match ? match[3] : (log.summary || 'Item cancelled');

            cancelledEntries.push({
              ...kot,
              ...kindsOf(kot, [itemName]),
              id: `${kot.orderId || kot.kotNo || 'kot'}-item-${lIdx}`,
              date: log.at || kot.date,
              arrivalTime: kot.arrivalTime || log.at,
              departureTime: log.at || kot.departureTime,
              particulars: `${itemName} ×${qty}`,
              amount: kot.amount || 0,
              status: 'Item Cancelled',
              remark: reason,
              cancelType: 'Item Cancel',
              editLog: [log]
            });
          });
        }
      });

      // Sort newest-first across BOTH sources together (2026-09-23 fix) — each of the two parallel
      // fetches above comes back individually sorted (server's own startedAt: -1), but simply
      // concatenating them ([...activeKotData, ...cancelledKotData]) left every Item Void entry
      // (from the first, default-filter call) listed as one whole block before every Full KOT
      // cancellation (from the second, status:'cancelled' call) as a separate block — regardless of
      // which ones actually happened more recently. A Full KOT cancelled at 2:41pm was showing
      // below Item Void rows from 11:21am-12:09pm purely because of which query it came from.
      cancelledEntries.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

      return cancelledEntries;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Cancel Order Report' });
    }
  }
);

export const fetchWaiterReportData = createAsyncThunk(
  'restaurant/fetchWaiterReport',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchWaiterReport(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Waiter Report' });
    }
  }
);

export const fetchCashierReportData = createAsyncThunk(
  'restaurant/fetchCashierReport',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchCashierReport(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Cashier Report' });
    }
  }
);

export const fetchRepeatCustomerReportData = createAsyncThunk(
  'restaurant/fetchRepeatCustomerReport',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchRepeatCustomerReport(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Repeated Customer Report' });
    }
  }
);

export const fetchCashierCashRecordData = createAsyncThunk(
  'restaurant/fetchCashierCashRecord',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchCashierCashRecord(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load cash record' });
    }
  }
);

// ── Settlement thunks (mutations) ────────────────────────────────────────────

export const saveCashierCashRecordThunk = createAsyncThunk(
  'restaurant/saveCashierCashRecord',
  async (payload, { rejectWithValue }) => {
    try {
      return await restaurantApi.saveCashierCashRecord(payload);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to save cash record' });
    }
  }
);

export const addCashierPaidOutThunk = createAsyncThunk(
  'restaurant/addCashierPaidOut',
  async (payload, { rejectWithValue }) => {
    try {
      return await restaurantApi.addCashierPaidOut(payload);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add cash paid-out entry' });
    }
  }
);

export const settleBillingEntryThunk = createAsyncThunk(
  'restaurant/settleBillingEntry',
  async ({ txId, paymentMethod, chequeDetails, upiDetails, cardDetails, bankTransferDetails, splitPayments, editRemark }, { rejectWithValue }) => {
    try {
      return await restaurantApi.settleBillingEntry(txId, paymentMethod, chequeDetails, upiDetails, cardDetails, bankTransferDetails, splitPayments, false, editRemark);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Settlement failed' });
    }
  }
);

export const updateBillingRegisterEntryThunk = createAsyncThunk(
  'restaurant/updateBillingRegisterEntry',
  async ({ txId, payload }, { rejectWithValue }) => {
    try {
      return await restaurantApi.updateBillingRegisterEntry(txId, payload);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update bill details' });
    }
  }
);

// "Change Room" correction (2026-07-10) — deliberately separate from
// updateBillingRegisterEntryThunk above (different endpoint, different concern: only the room
// tag, never guest/company/payment-method fields). No reducer case needed — BillingRegister.jsx
// refreshes via fetchBillingRegisterData after a successful save, same as the edit-info flow.
export const retagBillRoomThunk = createAsyncThunk(
  'restaurant/retagBillRoom',
  async ({ txId, hotelBookingId, hotelRoomNumber, hotelGuestName, clearRoom }, { rejectWithValue }) => {
    try {
      return await restaurantApi.retagTransactionRoom(txId, { hotelBookingId, hotelRoomNumber, hotelGuestName, clearRoom });
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update room' });
    }
  }
);

// Cancel/Void Bill (2026-08-09) — same no-reducer-case convention as retagBillRoomThunk above;
// BillingRegister.jsx refreshes via fetchBillingRegisterData after a successful void.
export const voidBillThunk = createAsyncThunk(
  'restaurant/voidBill',
  async ({ txId, reason }, { rejectWithValue }) => {
    try {
      return await restaurantApi.voidTransaction(txId, reason);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel bill' });
    }
  }
);

// GST E-Invoice (2026-08-23) — same no-reducer-case convention as voidBillThunk above;
// BillingRegister.jsx refreshes via fetchBillingRegisterData after success.
export const generateEinvoiceThunk = createAsyncThunk(
  'restaurant/generateEinvoice',
  async ({ txId, einvoiceUserId, einvoicePassword }, { rejectWithValue }) => {
    try {
      return await restaurantApi.generateEinvoice(txId, einvoiceUserId, einvoicePassword);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to generate e-invoice' });
    }
  }
);

export const cancelEinvoiceThunk = createAsyncThunk(
  'restaurant/cancelEinvoice',
  async ({ txId, reason, einvoiceUserId, einvoicePassword }, { rejectWithValue }) => {
    try {
      return await restaurantApi.cancelEinvoice(txId, reason, einvoiceUserId, einvoicePassword);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel e-invoice' });
    }
  }
);

// ── Receipt Note (Restaurant Inventory — Purchase Entry) ────────────────────

export const fetchReceiptNotesData = createAsyncThunk(
  'restaurant/fetchReceiptNotes',
  async (params, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchReceiptNotes(params);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load Receipt Notes' });
    }
  }
);

export const fetchReceiptNotePartiesData = createAsyncThunk(
  'restaurant/fetchReceiptNoteParties',
  async (_, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchReceiptNoteParties();
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load parties' });
    }
  }
);

// Deliberately does NOT auto-refetch the list here (unlike most other restaurant mutation
// thunks) — the Receipt Note report has its own date-range/search filters, and refetching with
// no params would silently reset the caller's current filtered view. The page reloads with its
// own current filters after a successful save (same pattern as BillingRegister's handleSettle).
export const createReceiptNoteThunk = createAsyncThunk(
  'restaurant/createReceiptNote',
  async (payload, { rejectWithValue }) => {
    try {
      return await restaurantApi.createReceiptNote(payload);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to save Receipt Note' });
    }
  }
);

export const updateReceiptNoteThunk = createAsyncThunk(
  'restaurant/updateReceiptNote',
  async ({ id, payload }, { rejectWithValue }) => {
    try {
      return await restaurantApi.updateReceiptNoteById(id, payload);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update Receipt Note' });
    }
  }
);

export const cancelReceiptNoteThunk = createAsyncThunk(
  'restaurant/cancelReceiptNote',
  async (id, { rejectWithValue }) => {
    try {
      return await restaurantApi.cancelReceiptNoteById(id);
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel Receipt Note' });
    }
  }
);

export const fetchIngredientRatesData = createAsyncThunk(
  'restaurant/fetchIngredientRates',
  async (_, { rejectWithValue }) => {
    try {
      return await restaurantApi.fetchIngredientPurchaseRates();
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to load ingredient purchase rates' });
    }
  }
);

// ── Portion Control Master data (Company/Supplier, Stock Item, Location) ────────────────────
// Mutate thunks re-dispatch the fetch thunk after saving (same pattern as the hotel slice's
// Company Master thunks) rather than splicing the response into state by hand.

export const fetchSuppliersData = createAsyncThunk('restaurant/fetchSuppliers', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchSuppliers(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load suppliers' }); }
});
export const createSupplierEntry = createAsyncThunk('restaurant/createSupplier', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createSupplier(payload);
    await dispatch(fetchSuppliersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add supplier' }); }
});
export const updateSupplierEntry = createAsyncThunk('restaurant/updateSupplier', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateSupplierById(id, payload);
    await dispatch(fetchSuppliersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update supplier' }); }
});
export const deleteSupplierEntry = createAsyncThunk('restaurant/deleteSupplier', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteSupplierById(id);
    await dispatch(fetchSuppliersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete supplier' }); }
});

export const fetchStockItemsData = createAsyncThunk('restaurant/fetchStockItems', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchStockItems(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load stock items' }); }
});
export const createStockItemEntry = createAsyncThunk('restaurant/createStockItem', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createStockItem(payload);
    await dispatch(fetchStockItemsData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add stock item' }); }
});
export const updateStockItemEntry = createAsyncThunk('restaurant/updateStockItem', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateStockItemById(id, payload);
    await dispatch(fetchStockItemsData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update stock item' }); }
});
export const deleteStockItemEntry = createAsyncThunk('restaurant/deleteStockItem', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteStockItemById(id);
    await dispatch(fetchStockItemsData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete stock item' }); }
});

export const fetchLocationMastersData = createAsyncThunk('restaurant/fetchLocationMasters', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchLocationMasters(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load locations' }); }
});
export const createLocationMasterEntry = createAsyncThunk('restaurant/createLocationMaster', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createLocationMaster(payload);
    await dispatch(fetchLocationMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add location' }); }
});
export const updateLocationMasterEntry = createAsyncThunk('restaurant/updateLocationMaster', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateLocationMasterById(id, payload);
    await dispatch(fetchLocationMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update location' }); }
});
export const deleteLocationMasterEntry = createAsyncThunk('restaurant/deleteLocationMaster', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteLocationMasterById(id);
    await dispatch(fetchLocationMastersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete location' }); }
});

export const fetchItemTypeMastersData = createAsyncThunk('restaurant/fetchItemTypeMasters', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchItemTypeMasters(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load item types' }); }
});
export const createItemTypeMasterEntry = createAsyncThunk('restaurant/createItemTypeMaster', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createItemTypeMaster(payload);
    await dispatch(fetchItemTypeMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add item type' }); }
});
export const updateItemTypeMasterEntry = createAsyncThunk('restaurant/updateItemTypeMaster', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateItemTypeMasterById(id, payload);
    await dispatch(fetchItemTypeMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update item type' }); }
});
export const deleteItemTypeMasterEntry = createAsyncThunk('restaurant/deleteItemTypeMaster', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteItemTypeMasterById(id);
    await dispatch(fetchItemTypeMastersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete item type' }); }
});

export const fetchUnitMastersData = createAsyncThunk('restaurant/fetchUnitMasters', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchUnitMasters(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load units' }); }
});
export const createUnitMasterEntry = createAsyncThunk('restaurant/createUnitMaster', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createUnitMaster(payload);
    await dispatch(fetchUnitMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add unit' }); }
});
export const updateUnitMasterEntry = createAsyncThunk('restaurant/updateUnitMaster', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateUnitMasterById(id, payload);
    await dispatch(fetchUnitMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update unit' }); }
});
export const deleteUnitMasterEntry = createAsyncThunk('restaurant/deleteUnitMaster', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteUnitMasterById(id);
    await dispatch(fetchUnitMastersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete unit' }); }
});

export const fetchChannelMastersData = createAsyncThunk('restaurant/fetchChannelMasters', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchChannelMasters(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load channels' }); }
});
export const createChannelMasterEntry = createAsyncThunk('restaurant/createChannelMaster', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createChannelMaster(payload);
    await dispatch(fetchChannelMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add channel' }); }
});
export const updateChannelMasterEntry = createAsyncThunk('restaurant/updateChannelMaster', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateChannelMasterById(id, payload);
    await dispatch(fetchChannelMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update channel' }); }
});
export const deleteChannelMasterEntry = createAsyncThunk('restaurant/deleteChannelMaster', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteChannelMasterById(id);
    await dispatch(fetchChannelMastersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete channel' }); }
});

export const fetchSaleTypeMastersData = createAsyncThunk('restaurant/fetchSaleTypeMasters', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchSaleTypeMasters(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load sale types' }); }
});
export const createSaleTypeMasterEntry = createAsyncThunk('restaurant/createSaleTypeMaster', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createSaleTypeMaster(payload);
    await dispatch(fetchSaleTypeMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add sale type' }); }
});
export const updateSaleTypeMasterEntry = createAsyncThunk('restaurant/updateSaleTypeMaster', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateSaleTypeMasterById(id, payload);
    await dispatch(fetchSaleTypeMastersData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update sale type' }); }
});
export const deleteSaleTypeMasterEntry = createAsyncThunk('restaurant/deleteSaleTypeMaster', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteSaleTypeMasterById(id);
    await dispatch(fetchSaleTypeMastersData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete sale type' }); }
});

export const fetchDesignationsData = createAsyncThunk('restaurant/fetchDesignations', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchDesignations(); }
  catch (error) { return rejectWithValue({ message: error?.message || 'Failed to load designations' }); }
});
export const createDesignationEntry = createAsyncThunk('restaurant/createDesignation', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createDesignation(payload);
    await dispatch(fetchDesignationsData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to add designation' }); }
});
export const updateDesignationEntry = createAsyncThunk('restaurant/updateDesignation', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateDesignationById(id, payload);
    await dispatch(fetchDesignationsData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update designation' }); }
});
export const deleteDesignationEntry = createAsyncThunk('restaurant/deleteDesignation', async (id, { dispatch, rejectWithValue }) => {
  try {
    await restaurantApi.deleteDesignationById(id);
    await dispatch(fetchDesignationsData()).unwrap();
    return id;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete designation' }); }
});

// ── Restaurant Inventory REAL ledger ────────────────────────────────────────

export const fetchStoreStockData = createAsyncThunk('restaurant/fetchStoreStock', async (_, { rejectWithValue }) => {
  try { return await restaurantApi.fetchStoreStock(); }
  catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to load store stock' }); }
});
export const createStoreTransferEntry = createAsyncThunk('restaurant/createStoreTransfer', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createStoreTransfer(payload);
    await dispatch(fetchStoreStockData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to transfer stock' }); }
});

export const fetchAllotmentsData = createAsyncThunk('restaurant/fetchAllotments', async (params, { rejectWithValue }) => {
  try { return await restaurantApi.fetchAllotments(params); }
  catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to load allotments' }); }
});
export const createAllotmentEntry = createAsyncThunk('restaurant/createAllotment', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createAllotment(payload);
    await dispatch(fetchAllotmentsData()).unwrap();
    await dispatch(fetchStoreStockData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to allot item' }); }
});
export const updateAllotmentEntry = createAsyncThunk('restaurant/updateAllotment', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.updateAllotment(id, payload);
    await dispatch(fetchAllotmentsData()).unwrap();
    await dispatch(fetchStoreStockData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to update allotment' }); }
});

export const fetchConsumptionData = createAsyncThunk('restaurant/fetchConsumption', async (params, { rejectWithValue }) => {
  try { return await restaurantApi.fetchConsumption(params); }
  catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to load consumption' }); }
});
export const createConsumptionEntry = createAsyncThunk('restaurant/createConsumption', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createConsumption(payload);
    await dispatch(fetchConsumptionData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to record consumption' }); }
});

export const fetchReturnSpoilageData = createAsyncThunk('restaurant/fetchReturnSpoilage', async (params, { rejectWithValue }) => {
  try { return await restaurantApi.fetchReturnSpoilage(params); }
  catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to load Return/Spoilage entries' }); }
});
export const createReturnSpoilageEntry = createAsyncThunk('restaurant/createReturnSpoilage', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await restaurantApi.createReturnSpoilage(payload);
    await dispatch(fetchReturnSpoilageData()).unwrap();
    await dispatch(fetchStoreStockData()).unwrap();
    return saved;
  } catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to record Return/Spoilage' }); }
});

export const fetchInventoryLedgerReportData = createAsyncThunk('restaurant/fetchInventoryLedgerReport', async (params, { rejectWithValue }) => {
  try { return await restaurantApi.fetchInventoryLedgerReport(params); }
  catch (error) { return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to load report' }); }
});

export const uploadChequeImageThunk = createAsyncThunk(
  'restaurant/uploadChequeImage',
  async (file, { rejectWithValue }) => {
    try {
      return await restaurantApi.uploadChequeImage(file);
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Image upload failed' });
    }
  }
);

const applyOperations = (state, payload) => {
  state.loading = false;
  state.error = '';
  // A missing value means its request failed: what is already there stays.
  if (payload.tables) state.tables = keepCatalog(original(state.tables), payload.tables);
  if (payload.staffMembers) state.staffMembers = keepCatalog(original(state.staffMembers), payload.staffMembers);
  if (payload.orders) state.orders = keepCatalog(original(state.orders), payload.orders);
  if (payload.kitchenTickets) state.kitchenTickets = keepCatalog(original(state.kitchenTickets), payload.kitchenTickets);
  if (payload.posSummary && !isEqual(original(state.posSummary), payload.posSummary)) state.posSummary = payload.posSummary;
  state.operationsFailed = Boolean(payload.operationsFailed);
};

const isOpenOrder = (order) => !['completed', 'cancelled'].includes(order.status);

// Takes orders off the floor, and changes a table, ahead of the server's answer.
const holdTable = (state, requestId, { tableId, patch = null, removes = () => false }) => {
  const orders = original(state.orders);
  const removed = orders.filter(removes);
  const table = tableId ? original(state.tables).find((entry) => entry.id === tableId) : null;
  state.tableHolds[requestId] = { tableId, patch, removed, table: table || null };
  if (removed.length) state.orders = orders.filter((order) => !removed.includes(order));
  if (patch) {
    const index = state.tables.findIndex((entry) => entry.id === tableId);
    if (index >= 0) Object.assign(state.tables[index], patch);
  }
};

const settleTable = (state, requestId, { restore = false } = {}) => {
  const hold = state.tableHolds[requestId];
  if (!hold) return;
  if (restore) {
    const missing = original(hold.removed)?.filter((order) => !state.orders.some((entry) => entry.id === order.id)) || [];
    if (missing.length) state.orders.push(...missing);
    const index = state.tables.findIndex((entry) => entry.id === hold.tableId);
    if (index >= 0 && hold.table) state.tables[index] = hold.table;
  }
  delete state.tableHolds[requestId];
};

const EMPTIED_TABLE = { guestsCurrent: 0, runningBill: 0, startedAt: null, mergedWith: [], billPrinted: false };

const restaurantSlice = createSlice({
  name: 'restaurant',
  initialState,
  reducers: {
    // The store outlives a logout. Empty it when another user or company takes over, so their
    // screens never show the previous one's tables.
    claimRestaurantData: (state, action) => {
      if (state.ownerKey && state.ownerKey !== action.payload) return { ...initialState, ownerKey: action.payload };
      state.ownerKey = action.payload;
      return undefined;
    },
    optimisticToggleMenuStock: (state, action) => {
      const id = action.payload;
      if (!id) return;
      state.menuItems = state.menuItems.map((item) => {
        if (item.id === id || item._id === id) {
          const currentStatus = item.status;
          const newStatus = currentStatus === 'out-of-stock' ? 'available' : 'out-of-stock';
          return { ...item, status: newStatus };
        }
        return item;
      });
    },
    // Orders the server returned after changing them; an order without Happy Hour off has no such field.
    replaceOrders: (state, action) => {
      const byId = new Map(action.payload.map((order) => [order.id || order._id, order]));
      state.orders = state.orders.map((entry) => byId.get(entry.id || entry._id) || entry);
    },
    setOptimisticOrderItems: (state, action) => {
      const { orderId, items } = action.payload;
      if (!orderId || !items) return;
      const order = state.orders.find((o) => (o.id || o._id) === orderId);
      if (order) {
        order.items = items;
      }
    },
    holdOrderItems: (state, action) => {
      const { orderId, items, payload, version } = action.payload;
      const previous = original(state.orders).find((o) => (o.id || o._id) === orderId);
      if (!previous) return;
      const held = state.unsavedItems[orderId];
      state.unsavedItems[orderId] = { items, payload, version, savedItems: held ? held.savedItems : previous.items };
      state.orders.find((o) => (o.id || o._id) === orderId).items = items;
    },
    releaseOrderItems: (state, action) => {
      const { orderId, restore } = action.payload;
      const held = state.unsavedItems[orderId];
      if (!held) return;
      const order = state.orders.find((o) => (o.id || o._id) === orderId);
      if (restore && order) order.items = held.savedItems;
      delete state.unsavedItems[orderId];
    },
    earlyOperations: (state, action) => {
      const { requestId, operations } = action.payload;
      if (requestId !== state.latestFetchRequestId) return;
      applyOperations(state, operations);
      // The menu is still on its way.
      state.loading = true;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(checkoutRestaurantOrder.pending, (state, action) => {
        const tableId = action.meta.arg?.closesTableId;
        if (!tableId) return;
        holdTable(state, action.meta.requestId, {
          tableId,
          patch: { ...EMPTIED_TABLE, status: 'Cleaning' },
          removes: (order) => order.tableId === tableId && isOpenOrder(order)
        });
      })
      .addCase(checkoutRestaurantOrder.fulfilled, (state, action) => settleTable(state, action.meta.requestId))
      .addCase(checkoutRestaurantOrder.rejected, (state, action) => settleTable(state, action.meta.requestId, { restore: true }))
      .addCase(clearRestaurantTable.pending, (state, action) => {
        const tableId = action.meta.arg;
        const table = state.tables.find((entry) => entry.id === tableId);
        if (!table) return;
        holdTable(state, action.meta.requestId, {
          tableId,
          patch: { ...EMPTIED_TABLE, status: table.reservations?.length ? 'Reserved' : 'Available' },
          removes: (order) => order.tableId === tableId && isOpenOrder(order)
        });
      })
      .addCase(clearRestaurantTable.fulfilled, (state, action) => settleTable(state, action.meta.requestId))
      .addCase(clearRestaurantTable.rejected, (state, action) => settleTable(state, action.meta.requestId, { restore: true }))
      .addCase(updateRestaurantTableStatus.pending, (state, action) => {
        const { id, payload = {} } = action.meta.arg || {};
        const patch = {};
        ['status', 'guestsCurrent', 'runningBill', 'startedAt', 'mergedWith'].forEach((key) => {
          if (key in payload) patch[key] = payload[key];
        });
        holdTable(state, action.meta.requestId, { tableId: id, patch });
      })
      .addCase(updateRestaurantTableStatus.fulfilled, (state, action) => settleTable(state, action.meta.requestId))
      .addCase(updateRestaurantTableStatus.rejected, (state, action) => settleTable(state, action.meta.requestId, { restore: true }))
      .addCase(deleteRestaurantOrder.pending, (state, action) => {
        const id = action.meta.arg;
        delete state.unsavedOrders[id];
        holdTable(state, action.meta.requestId, { removes: (order) => order.id === id });
      })
      .addCase(deleteRestaurantOrder.fulfilled, (state, action) => settleTable(state, action.meta.requestId))
      // The thunk reloads after a refused delete, so the server's copy comes back by itself.
      .addCase(deleteRestaurantOrder.rejected, (state, action) => settleTable(state, action.meta.requestId))
      .addCase(cancelRestaurantOrder.pending, (state, action) => {
        const id = action.meta.arg?.id;
        holdTable(state, action.meta.requestId, { removes: (order) => order.id === id });
      })
      .addCase(cancelRestaurantOrder.fulfilled, (state, action) => settleTable(state, action.meta.requestId))
      .addCase(cancelRestaurantOrder.rejected, (state, action) => settleTable(state, action.meta.requestId, { restore: true }))
      .addCase(fetchRestaurantData.pending, (state, action) => {
        state.latestFetchRequestId = action.meta.requestId;
        state.latestCatalogRequestId = action.meta.requestId;
        state.loading = true;
        state.error = '';
      })
      .addCase(fetchRestaurantData.fulfilled, (state, action) => {
        if (action.meta.requestId === state.latestCatalogRequestId) {
          state.menuItems = keepCatalog(original(state.menuItems), action.payload.menuItems);
          state.printStations = keepCatalog(original(state.printStations), action.payload.printStations);
          state.rateCategories = keepCatalog(original(state.rateCategories), action.payload.rateCategories);
          state.stockGroups = keepCatalog(original(state.stockGroups), action.payload.stockGroups);
          state.catalogFailed = Boolean(action.payload.catalogFailed);
          // After a failure the age is left alone. An empty menu is never treated as fresh.
          if (!state.catalogFailed) state.catalogLoadedAt = action.payload.menuUnchanged || action.payload.menuItems?.length ? action.payload.loadedAt : 0;
        }
        // Ignore a stale response — a newer fetch is already in flight or has already resolved,
        // so applying this older payload would revert state.tables.
        if (action.meta.requestId !== state.latestFetchRequestId) return;
        applyOperations(state, action.payload);
      })
      .addCase(fetchRestaurantCatalogData.pending, (state, action) => {
        state.latestCatalogRequestId = action.meta.requestId;
      })
      .addCase(fetchRestaurantCatalogData.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestCatalogRequestId) return;
        state.menuItems = keepCatalog(original(state.menuItems), action.payload.menuItems);
        state.printStations = keepCatalog(original(state.printStations), action.payload.printStations);
        state.rateCategories = keepCatalog(original(state.rateCategories), action.payload.rateCategories);
        state.stockGroups = keepCatalog(original(state.stockGroups), action.payload.stockGroups);
        state.catalogFailed = Boolean(action.payload.catalogFailed);
        if (!state.catalogFailed) state.catalogLoadedAt = action.payload.menuUnchanged || action.payload.menuItems?.length ? action.payload.loadedAt : 0;
      })
      // A background read: it shows no spinner and no error of its own.
      .addCase(fetchRestaurantLiveData.pending, (state, action) => {
        state.latestFetchRequestId = action.meta.requestId;
      })
      .addCase(fetchRestaurantLiveData.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestFetchRequestId) return;
        applyOperations(state, action.payload);
      })
      .addCase(fetchRestaurantOperationsData.pending, (state, action) => {
        state.latestFetchRequestId = action.meta.requestId;
        state.error = '';
      })
      .addCase(fetchRestaurantOperationsData.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.latestFetchRequestId) return;
        applyOperations(state, action.payload);
      })
      .addCase(fetchRestaurantOperationsData.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestFetchRequestId) return;
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load restaurant data';
      })
      .addCase(fetchRestaurantData.rejected, (state, action) => {
        if (action.meta.requestId !== state.latestFetchRequestId) return;
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load restaurant data';
      })
      // Point 22 Option B — deliberately NOT gated by latestFetchRequestId (that guard is scoped
      // to fetchRestaurantData's own race protection); this is a separate, narrower thunk.
      .addCase(fetchTablesOnly.fulfilled, (state, action) => {
        state.tables = action.payload || [];
      })
      .addCase(createRestaurantStaffMember.fulfilled, (state, action) => {
        const createdStaff = action.payload;
        if (!createdStaff?.id) return;
        const alreadyExists = state.staffMembers.some((entry) => entry.id === createdStaff.id || entry._id === createdStaff.id);
        if (!alreadyExists) {
          state.staffMembers = [createdStaff, ...state.staffMembers];
        }
      })
      .addCase(updateRestaurantStaffMember.fulfilled, (state, action) => {
        const updatedStaff = action.payload;
        if (!updatedStaff?.id) return;
        state.staffMembers = state.staffMembers.map((entry) =>
          entry.id === updatedStaff.id || entry._id === updatedStaff.id ? { ...entry, ...updatedStaff } : entry
        );
      })
      .addCase(createRestaurantOrder.pending, (state, action) => {
        const { draftId, ...arg } = action.meta.arg || {};
        if (!draftId) return;
        const now = new Date().toISOString();
        const draft = {
          id: draftId,
          _id: draftId,
          orderNo: '',
          tableId: arg.table || null,
          tableCode: arg.tableCode || '',
          tableName: arg.tableName || '',
          guests: arg.guests || 1,
          waiter: arg.waiter || '',
          waiterName: arg.waiterName || '',
          orderType: arg.orderType || 'dine-in',
          isEvent: !!arg.isEvent,
          status: arg.status || 'ordering',
          items: arg.items || [],
          notes: '',
          kotPrinted: false,
          startedAt: now,
          createdAt: now,
          updatedAt: now
        };
        state.unsavedOrders[draftId] = draft;
        state.orders.push(draft);
      })
      .addCase(createRestaurantOrder.rejected, (state, action) => {
        const draftId = action.meta.arg?.draftId;
        if (!draftId) return;
        delete state.unsavedOrders[draftId];
        delete state.unsavedItems[draftId];
        state.orders = state.orders.filter((order) => order.id !== draftId);
      })
      .addCase(createRestaurantOrder.fulfilled, (state, action) => {
        const createdOrder = action.payload;
        if (!createdOrder) return;
        const targetId = createdOrder.id || createdOrder._id;
        const draftId = action.meta.arg?.draftId;
        if (draftId) {
          // Removed on screen while it was being created: leave it removed.
          if (!state.unsavedOrders[draftId]) return;
          delete state.unsavedOrders[draftId];
          const at = state.orders.findIndex((o) => o.id === draftId);
          if (at >= 0) {
            state.orders[at] = createdOrder;
            return;
          }
        }
        const exists = state.orders.some((o) => (o.id || o._id) === targetId);
        if (!exists) {
          state.orders = [...state.orders, createdOrder];
        }
      })
      .addCase(updateRestaurantOrder.pending, (state, action) => {
        const orderId = action.meta.arg?.id;
        if (!orderId) return;
        state.orderUpdateRequestIds[orderId] = action.meta.requestId;
      })
      .addCase(updateRestaurantOrder.fulfilled, (state, action) => {
        const updatedOrder = action.payload;
        if (!updatedOrder) return;
        const targetId = updatedOrder.id || updatedOrder._id;
        // The save of the newest edit ends the hold on its items.
        const held = state.unsavedItems[targetId];
        const { itemsVersion } = action.meta.arg || {};
        const settles = Boolean(held && itemsVersion === held.version);
        if (settles) delete state.unsavedItems[targetId];
        else if (held && itemsVersion) held.savedItems = updatedOrder.items;
        const index = state.orders.findIndex((entry) => entry.id === targetId || entry._id === targetId);
        // Ignore a stale response — a newer update for this same order is already in flight or
        // has already resolved, so applying this older payload would revert order.items and
        // make an item the user just added silently disappear.
        if (action.meta.requestId !== state.orderUpdateRequestIds[targetId]) {
          if (settles && index >= 0) state.orders[index].items = updatedOrder.items;
          return;
        }
        if (index < 0) return;
        const previous = original(state.orders)[index];
        const merged = { ...previous, ...updatedOrder };
        if (!isEqual(previous, merged)) state.orders[index] = merged;
      })
      .addCase(refreshTableStatus.pending, (state, action) => {
        const tableId = action.meta.arg;
        if (!tableId) return;
        state.tableRefreshRequestIds[tableId] = action.meta.requestId;
      })
      .addCase(refreshTableStatus.fulfilled, (state, action) => {
        const table = action.payload;
        const tableId = table?.id;
        if (!tableId) return;
        // Same stale-response guard as updateRestaurantOrder.fulfilled above — an older refresh
        // resolving after a newer one must never overwrite what the newer one already applied.
        if (action.meta.requestId !== state.tableRefreshRequestIds[tableId]) return;
        const index = state.tables.findIndex((t) => t.id === tableId);
        if (index < 0) {
          state.tables.push(table);
          return;
        }
        const previous = original(state.tables)[index];
        const merged = { ...previous, ...table };
        if (!isEqual(previous, merged)) state.tables[index] = merged;
      })
      .addCase(deleteRestaurantStaffMember.fulfilled, (state, action) => {
        const deletedId = action.payload;
        state.staffMembers = state.staffMembers.filter((entry) => entry.id !== deletedId && entry._id !== deletedId);
      });

    // Report fetch cases — each report owns its own slice of state
    builder
      .addCase(fetchBillingRegisterData.pending,   (state)          => { state.billingLoading = true;  state.billingError = ''; })
      .addCase(fetchBillingRegisterData.fulfilled, (state, action)  => { state.billingLoading = false; state.billingRows = action.payload; })
      .addCase(fetchBillingRegisterData.rejected,  (state, action)  => { state.billingLoading = false; state.billingRows = []; state.billingError = action.payload?.message || 'Failed to load Billing Register'; })
      .addCase(fetchGstWiseGuestData.pending,      (state)          => { state.gstLoading = true;      state.gstError = ''; })
      .addCase(fetchGstWiseGuestData.fulfilled,    (state, action)  => { state.gstLoading = false;     state.gstRows = action.payload; })
      .addCase(fetchGstWiseGuestData.rejected,     (state, action)  => { state.gstLoading = false;     state.gstRows = []; state.gstError = action.payload?.message || 'Failed to load GST report'; })
      .addCase(fetchKotRegisterData.pending,       (state)          => { state.kotLoading = true;      state.kotError = ''; })
      .addCase(fetchKotRegisterData.fulfilled,     (state, action)  => { state.kotLoading = false;     state.kotRows = action.payload; })
      .addCase(fetchKotRegisterData.rejected,      (state, action)  => { state.kotLoading = false;     state.kotRows = []; state.kotError = action.payload?.message || 'Failed to load KOT Register'; })
      .addCase(fetchCancelKotReportData.pending,   (state)          => { state.cancelKotLoading = true;  state.cancelKotError = ''; })
      .addCase(fetchCancelKotReportData.fulfilled, (state, action)  => { state.cancelKotLoading = false; state.cancelKotRows = action.payload; })
      .addCase(fetchCancelKotReportData.rejected,  (state, action)  => { state.cancelKotLoading = false; state.cancelKotRows = []; state.cancelKotError = action.payload?.message || 'Failed to load Cancel Order Report'; })
      .addCase(fetchReceiptNotesData.pending,      (state)          => { state.receiptNoteLoading = true;  state.receiptNoteError = ''; })
      .addCase(fetchReceiptNotesData.fulfilled,    (state, action)  => { state.receiptNoteLoading = false; state.receiptNoteRows = action.payload; })
      .addCase(fetchReceiptNotesData.rejected,     (state, action)  => { state.receiptNoteLoading = false; state.receiptNoteRows = []; state.receiptNoteError = action.payload?.message || 'Failed to load Receipt Notes'; })
      .addCase(fetchReceiptNotePartiesData.fulfilled, (state, action) => { state.receiptNoteParties = action.payload; })
      .addCase(fetchIngredientRatesData.fulfilled, (state, action) => { state.ingredientRates = action.payload; })
      .addCase(fetchSuppliersData.fulfilled, (state, action) => { state.suppliers = action.payload; })
      .addCase(fetchStockItemsData.fulfilled, (state, action) => { state.stockItems = action.payload; })
      .addCase(fetchLocationMastersData.fulfilled, (state, action) => { state.locationMasters = action.payload; })
      .addCase(fetchItemTypeMastersData.fulfilled, (state, action) => { state.itemTypeMasters = action.payload; })
      .addCase(fetchUnitMastersData.fulfilled,     (state, action) => { state.unitMasters = action.payload; })
      .addCase(fetchChannelMastersData.fulfilled,   (state, action) => { state.channelMasters = action.payload; })
      .addCase(fetchSaleTypeMastersData.fulfilled,  (state, action) => { state.saleTypeMasters = action.payload; })
      .addCase(fetchDesignationsData.fulfilled,    (state, action) => { state.designations = action.payload; })
      .addCase(fetchStoreStockData.pending,   (state)         => { state.storeStockLoading = true; })
      .addCase(fetchStoreStockData.fulfilled, (state, action) => { state.storeStockLoading = false; state.storeStock = action.payload; })
      .addCase(fetchStoreStockData.rejected,  (state)         => { state.storeStockLoading = false; })
      .addCase(fetchAllotmentsData.fulfilled, (state, action) => { state.allotments = action.payload; })
      .addCase(fetchConsumptionData.fulfilled, (state, action) => { state.consumption = action.payload; })
      .addCase(fetchReturnSpoilageData.fulfilled, (state, action) => { state.returnSpoilage = action.payload; })
      .addCase(fetchInventoryLedgerReportData.pending,   (state)         => { state.ledgerReportLoading = true; })
      .addCase(fetchInventoryLedgerReportData.fulfilled, (state, action) => { state.ledgerReportLoading = false; state.ledgerReportRows = action.payload; })
      .addCase(fetchInventoryLedgerReportData.rejected,  (state)         => { state.ledgerReportLoading = false; })
      .addCase(fetchWaiterReportData.pending,       (state)         => { state.waiterReportLoading = true;  state.waiterReportError = ''; })
      .addCase(fetchWaiterReportData.fulfilled,     (state, action) => { state.waiterReportLoading = false; state.waiterReportRows = action.payload; })
      .addCase(fetchWaiterReportData.rejected,      (state, action) => { state.waiterReportLoading = false; state.waiterReportRows = []; state.waiterReportError = action.payload?.message || 'Failed to load Waiter Report'; })
      .addCase(fetchCashierReportData.pending,      (state)         => { state.cashierReportLoading = true;  state.cashierReportError = ''; })
      .addCase(fetchCashierReportData.fulfilled,    (state, action) => { state.cashierReportLoading = false; state.cashierReportRows = action.payload; })
      .addCase(fetchCashierReportData.rejected,     (state, action) => { state.cashierReportLoading = false; state.cashierReportRows = []; state.cashierReportError = action.payload?.message || 'Failed to load Cashier Report'; })
      .addCase(fetchRepeatCustomerReportData.pending,   (state)         => { state.repeatCustomerLoading = true;  state.repeatCustomerError = ''; })
      .addCase(fetchRepeatCustomerReportData.fulfilled, (state, action) => { state.repeatCustomerLoading = false; state.repeatCustomerRows = action.payload.rows; state.repeatCustomerSummary = action.payload.summary; })
      .addCase(fetchRepeatCustomerReportData.rejected,  (state, action) => { state.repeatCustomerLoading = false; state.repeatCustomerRows = []; state.repeatCustomerError = action.payload?.message || 'Failed to load Repeated Customer Report'; })
      .addCase(fetchCashierCashRecordData.pending,   (state)         => { state.cashierCashRecordLoading = true; })
      .addCase(fetchCashierCashRecordData.fulfilled, (state, action) => { state.cashierCashRecordLoading = false; state.cashierCashRecord = action.payload; })
      .addCase(fetchCashierCashRecordData.rejected,  (state)         => { state.cashierCashRecordLoading = false; })
      .addCase(saveCashierCashRecordThunk.fulfilled, (state, action) => { state.cashierCashRecord = action.payload; })
      .addCase(addCashierPaidOutThunk.fulfilled,     (state, action) => { state.cashierCashRecord = action.payload; });

    // Mutation matchers — all restaurant thunks except any that start with restaurant/fetch
    builder
      .addMatcher(
        (action) => action.type.startsWith('restaurant/') && action.type.endsWith('/pending') && !action.type.startsWith('restaurant/fetch'),
        (state) => {
          state.mutating = true;
          state.error = '';
        }
      )
      .addMatcher(
        (action) => action.type.startsWith('restaurant/') && action.type.endsWith('/fulfilled') && !action.type.startsWith('restaurant/fetch'),
        (state) => {
          state.mutating = false;
        }
      )
      .addMatcher(
        (action) => action.type.startsWith('restaurant/') && action.type.endsWith('/rejected') && !action.type.startsWith('restaurant/fetch'),
        (state, action) => {
          state.mutating = false;
          state.error = action.payload?.message || 'Restaurant request failed';
        }
      );
  }
});

export const { setOptimisticOrderItems, replaceOrders, claimRestaurantData } = restaurantSlice.actions;

// Loads the floor data ahead of the first visit to the Table screen. Skips if that screen has
// already started its own load, or the data is here.
export const prefetchRestaurantData =
  ({ ownerKey, enabled }) =>
  (dispatch, getState) => {
    dispatch(claimRestaurantData(ownerKey));
    const { loading, tables } = getState().restaurant;
    if (enabled && !loading && !tables.length) dispatch(fetchRestaurantData());
  };

// Lays what is not confirmed yet over whatever the server last said.
const withUnconfirmed = (state) => {
  const drafts = Object.values(state.unsavedOrders);
  const items = Object.entries(state.unsavedItems);
  const holds = Object.values(state.tableHolds);
  if (!drafts.length && !items.length && !holds.length) return state;

  let { orders, tables } = state;
  const missing = drafts.filter((draft) => !orders.some((order) => order.id === draft.id));
  if (missing.length) orders = [...orders, ...missing];

  items.forEach(([id, held]) => {
    const index = orders.findIndex((order) => order.id === id);
    if (index < 0 || orders[index].items === held.items) return;
    orders = orders === state.orders ? [...orders] : orders;
    orders[index] = { ...orders[index], items: held.items };
  });

  holds.forEach(({ tableId, patch, removed }) => {
    if (removed.length) {
      const gone = new Set(removed.map((order) => order.id));
      if (orders.some((order) => gone.has(order.id))) orders = orders.filter((order) => !gone.has(order.id));
    }
    if (!patch) return;
    const index = tables.findIndex((table) => table.id === tableId);
    if (index < 0 || Object.keys(patch).every((key) => isEqual(tables[index][key], patch[key]))) return;
    tables = tables === state.tables ? [...tables] : tables;
    tables[index] = { ...tables[index], ...patch };
  });

  return orders === state.orders && tables === state.tables ? state : { ...state, orders, tables };
};

export default function restaurantReducer(state, action) {
  return withUnconfirmed(restaurantSlice.reducer(state, action));
}
