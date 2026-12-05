import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import * as hotelApi from '../../api/hotel';

const initialState = {
  floors:          [],
  roomCategories:  [],
  bedTypes:        [],
  bookingTypes:    [],
  foodPlans:       [],
  serviceTypes:         [],
  billingInstructions:  [],
  bookedVias:           [],
  companies:            [],
  inventoryItems:       [],
  inventoryCategories:  [],
  inventoryStock:  [],
  bookingInventoryUsage: { totals: {}, history: [] },
  rooms:           [],
  bookings:        [],
  transactions:       [],
  complimentaryTransactions: [],
  walkInTransactions: [],
  otherServiceBillsByBooking: [],
  roomCancellations: [],
  currentBooking: null,
  loading:        false,
  mutating:       false,
  error:          '',
};

// ─── FETCH THUNKS ────────────────────────────────────────────────────────────

export const fetchFloors = createAsyncThunk('hotel/fetchFloors', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchFloors(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load floors' }); }
});

export const fetchRoomCategories = createAsyncThunk('hotel/fetchRoomCategories', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchRoomCategories(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load room categories' }); }
});

export const fetchBedTypes = createAsyncThunk('hotel/fetchBedTypes', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchBedTypes(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load bed types' }); }
});

export const fetchBookingTypes = createAsyncThunk('hotel/fetchBookingTypes', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchBookingTypes(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load booking types' }); }
});

export const fetchFoodPlans = createAsyncThunk('hotel/fetchFoodPlans', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchFoodPlans(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load food plans' }); }
});

export const fetchServiceTypes = createAsyncThunk('hotel/fetchServiceTypes', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchServiceTypes(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load service types' }); }
});

export const fetchBillingInstructions = createAsyncThunk('hotel/fetchBillingInstructions', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchBillingInstructions(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load billing instructions' }); }
});

export const fetchBookedVias = createAsyncThunk('hotel/fetchBookedVias', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchBookedVias(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load booked via options' }); }
});

export const fetchCompanies = createAsyncThunk('hotel/fetchCompanies', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchCompanies(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load companies' }); }
});

export const fetchInventoryItems = createAsyncThunk('hotel/fetchInventoryItems', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchInventoryItems(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load inventory items' }); }
});

export const fetchInventoryCategories = createAsyncThunk('hotel/fetchInventoryCategories', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchInventoryCategories(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load inventory categories' }); }
});

export const fetchRooms = createAsyncThunk('hotel/fetchRooms', async (params, { rejectWithValue }) => {
  try { return await hotelApi.fetchRooms(params); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load rooms' }); }
});

export const fetchBookings = createAsyncThunk('hotel/fetchBookings', async (params, { rejectWithValue }) => {
  try { return await hotelApi.fetchBookings(params); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load bookings' }); }
});

export const fetchCurrentBooking = createAsyncThunk('hotel/fetchCurrentBooking', async (roomId, { rejectWithValue }) => {
  try { return await hotelApi.fetchBookingByRoom(roomId); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load booking' }); }
});

// ─── MUTATE THUNKS — FLOORS ──────────────────────────────────────────────────

export const createFloorEntry = createAsyncThunk('hotel/createFloor', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createFloor(payload);
    await dispatch(fetchFloors()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create floor' }); }
});

export const updateFloorEntry = createAsyncThunk('hotel/updateFloor', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateFloor(id, payload);
    await dispatch(fetchFloors()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update floor' }); }
});

export const deleteFloorEntry = createAsyncThunk('hotel/deleteFloor', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteFloor(id);
    await dispatch(fetchFloors()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete floor' }); }
});

// ─── MUTATE THUNKS — ROOM CATEGORIES ────────────────────────────────────────

export const createRoomCategoryEntry = createAsyncThunk('hotel/createRoomCategory', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createRoomCategory(payload);
    await dispatch(fetchRoomCategories()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create room category' }); }
});

export const updateRoomCategoryEntry = createAsyncThunk('hotel/updateRoomCategory', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateRoomCategory(id, payload);
    await dispatch(fetchRoomCategories()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update room category' }); }
});

export const deleteRoomCategoryEntry = createAsyncThunk('hotel/deleteRoomCategory', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteRoomCategory(id);
    await dispatch(fetchRoomCategories()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete room category' }); }
});

// ─── MUTATE THUNKS — BED TYPES ───────────────────────────────────────────────

export const createBedTypeEntry = createAsyncThunk('hotel/createBedType', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createBedType(payload);
    await dispatch(fetchBedTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create bed type' }); }
});

export const updateBedTypeEntry = createAsyncThunk('hotel/updateBedType', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateBedType(id, payload);
    await dispatch(fetchBedTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update bed type' }); }
});

export const deleteBedTypeEntry = createAsyncThunk('hotel/deleteBedType', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteBedType(id);
    await dispatch(fetchBedTypes()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete bed type' }); }
});

// ─── MUTATE THUNKS — BOOKING TYPES ───────────────────────────────────────────

export const createBookingTypeEntry = createAsyncThunk('hotel/createBookingType', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createBookingType(payload);
    await dispatch(fetchBookingTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create booking type' }); }
});

export const updateBookingTypeEntry = createAsyncThunk('hotel/updateBookingType', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateBookingType(id, payload);
    await dispatch(fetchBookingTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update booking type' }); }
});

export const deleteBookingTypeEntry = createAsyncThunk('hotel/deleteBookingType', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteBookingType(id);
    await dispatch(fetchBookingTypes()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete booking type' }); }
});

// ─── MUTATE THUNKS — FOOD PLANS ──────────────────────────────────────────────

export const createFoodPlanEntry = createAsyncThunk('hotel/createFoodPlan', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createFoodPlan(payload);
    await dispatch(fetchFoodPlans()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create food plan' }); }
});

export const updateFoodPlanEntry = createAsyncThunk('hotel/updateFoodPlan', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateFoodPlan(id, payload);
    await dispatch(fetchFoodPlans()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update food plan' }); }
});

export const deleteFoodPlanEntry = createAsyncThunk('hotel/deleteFoodPlan', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteFoodPlan(id);
    await dispatch(fetchFoodPlans()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete food plan' }); }
});

// ─── MUTATE THUNKS — SERVICE TYPES ───────────────────────────────────────────

export const createServiceTypeEntry = createAsyncThunk('hotel/createServiceType', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createServiceType(payload);
    await dispatch(fetchServiceTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create service type' }); }
});

export const updateServiceTypeEntry = createAsyncThunk('hotel/updateServiceType', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateServiceType(id, payload);
    await dispatch(fetchServiceTypes()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update service type' }); }
});

export const deleteServiceTypeEntry = createAsyncThunk('hotel/deleteServiceType', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteServiceType(id);
    await dispatch(fetchServiceTypes()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete service type' }); }
});

// ─── FETCH/MUTATE THUNKS — INVENTORY STOCK LEDGER ────────────────────────────

export const fetchInventoryStock = createAsyncThunk('hotel/fetchInventoryStock', async (_, { rejectWithValue }) => {
  try { return await hotelApi.fetchInventoryStock(); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load inventory stock' }); }
});

export const addInventoryStockEntry = createAsyncThunk('hotel/addInventoryStock', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const result = await hotelApi.addInventoryStock(payload);
    await dispatch(fetchInventoryStock()).unwrap();
    return result;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to add stock' }); }
});

// Single Item Check step at checkout — decrements stock and returns `charges` for any
// not-consumed item with a price > 0 (caller appends those as Other Services separately).
export const recordInventoryCheckoutUsageEntry = createAsyncThunk('hotel/recordInventoryCheckoutUsage', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const result = await hotelApi.recordInventoryCheckoutUsage(payload);
    await dispatch(fetchInventoryStock()).unwrap();
    return result;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to record item usage' }); }
});

// Per-stay running total — housekeeping's pre-checkin restock for this room + this booking's
// own mid-stay additions (2026-11-18, extended same day). Payload: { bookingId, roomId }.
export const fetchBookingInventoryUsageEntry = createAsyncThunk('hotel/fetchBookingInventoryUsage', async ({ bookingId, roomId }, { rejectWithValue }) => {
  try { return await hotelApi.fetchBookingInventoryUsage({ bookingId, roomId }); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load booking inventory usage' }); }
});

// ─── MUTATE THUNKS — BILLING INSTRUCTIONS ────────────────────────────────────

export const createBillingInstructionEntry = createAsyncThunk('hotel/createBillingInstruction', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createBillingInstruction(payload);
    await dispatch(fetchBillingInstructions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create billing instruction' }); }
});

export const updateBillingInstructionEntry = createAsyncThunk('hotel/updateBillingInstruction', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateBillingInstruction(id, payload);
    await dispatch(fetchBillingInstructions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update billing instruction' }); }
});

export const deleteBillingInstructionEntry = createAsyncThunk('hotel/deleteBillingInstruction', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteBillingInstruction(id);
    await dispatch(fetchBillingInstructions()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete billing instruction' }); }
});

// ─── MUTATE THUNKS — BOOKED VIA ──────────────────────────────────────────────

export const createBookedViaEntry = createAsyncThunk('hotel/createBookedVia', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createBookedVia(payload);
    await dispatch(fetchBookedVias()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create booked via option' }); }
});

export const updateBookedViaEntry = createAsyncThunk('hotel/updateBookedVia', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateBookedVia(id, payload);
    await dispatch(fetchBookedVias()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update booked via option' }); }
});

export const deleteBookedViaEntry = createAsyncThunk('hotel/deleteBookedVia', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteBookedVia(id);
    await dispatch(fetchBookedVias()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete booked via option' }); }
});

// ─── MUTATE THUNKS — COMPANY MASTER ──────────────────────────────────────────

export const createCompanyEntry = createAsyncThunk('hotel/createCompany', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createCompany(payload);
    await dispatch(fetchCompanies()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create company' }); }
});

export const updateCompanyEntry = createAsyncThunk('hotel/updateCompany', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateCompany(id, payload);
    await dispatch(fetchCompanies()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update company' }); }
});

export const deleteCompanyEntry = createAsyncThunk('hotel/deleteCompany', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteCompany(id);
    await dispatch(fetchCompanies()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete company' }); }
});

// ─── MUTATE THUNKS — INVENTORY ITEMS ─────────────────────────────────────────

export const createInventoryItemEntry = createAsyncThunk('hotel/createInventoryItem', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createInventoryItem(payload);
    await dispatch(fetchInventoryItems()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create inventory item' }); }
});

export const updateInventoryItemEntry = createAsyncThunk('hotel/updateInventoryItem', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateInventoryItem(id, payload);
    await dispatch(fetchInventoryItems()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update inventory item' }); }
});

export const deleteInventoryItemEntry = createAsyncThunk('hotel/deleteInventoryItem', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteInventoryItem(id);
    await dispatch(fetchInventoryItems()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete inventory item' }); }
});

// ─── MUTATE THUNKS — INVENTORY CATEGORIES ────────────────────────────────────

export const createInventoryCategoryEntry = createAsyncThunk('hotel/createInventoryCategory', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createInventoryCategory(payload);
    await dispatch(fetchInventoryCategories()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create inventory category' }); }
});

export const updateInventoryCategoryEntry = createAsyncThunk('hotel/updateInventoryCategory', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateInventoryCategory(id, payload);
    await dispatch(fetchInventoryCategories()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update inventory category' }); }
});

export const deleteInventoryCategoryEntry = createAsyncThunk('hotel/deleteInventoryCategory', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteInventoryCategory(id);
    await dispatch(fetchInventoryCategories()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete inventory category' }); }
});

// ─── MUTATE THUNKS — ROOMS ───────────────────────────────────────────────────

export const createRoomEntry = createAsyncThunk('hotel/createRoom', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createRoom(payload);
    await dispatch(fetchRooms()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to create room' }); }
});

export const updateRoomEntry = createAsyncThunk('hotel/updateRoom', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateRoom(id, payload);
    await dispatch(fetchRooms()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update room' }); }
});

export const deleteRoomEntry = createAsyncThunk('hotel/deleteRoom', async (id, { dispatch, rejectWithValue }) => {
  try {
    await hotelApi.deleteRoom(id);
    await dispatch(fetchRooms()).unwrap();
    return id;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to delete room' }); }
});

export const updateRoomStatusEntry = createAsyncThunk('hotel/updateRoomStatus', async ({ id, status, remark, startDate, endDate, category }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateRoomStatus(id, status, remark, startDate, endDate, category);
    await dispatch(fetchRooms()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to update room status' }); }
});

export const fetchHotelTransactions = createAsyncThunk('hotel/fetchTransactions', async (params, { rejectWithValue }) => {
  try { return await hotelApi.fetchHotelTransactions(params); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load transactions' }); }
});

// Separate from fetchHotelTransactions/state.transactions — that array is shared by
// ManagerReport/DayEndReport/HotelBilling.jsx/etc., each re-fetching its own unfiltered set on
// mount; overwriting it with just the isWhiteBill=true subset here would clobber theirs.
export const fetchComplimentaryTransactions = createAsyncThunk('hotel/fetchComplimentaryTransactions', async (params, { rejectWithValue }) => {
  try { return await hotelApi.fetchHotelTransactions({ ...params, isWhiteBill: 'true' }); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load complimentary transactions' }); }
});

export const fetchWalkInTransactions = createAsyncThunk('hotel/fetchWalkInTransactions', async (params, { rejectWithValue }) => {
  try { return await hotelApi.fetchWalkInTransactions(params); }
  catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load walk-in transactions' }); }
});

export const settleHotelTransactionEntry = createAsyncThunk('hotel/settleTransaction', async ({ id, paymentMethod, bankTransferDetails, upiDetails, cardDetails, splitPayments }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.settleHotelTransaction(id, paymentMethod, { bankTransferDetails, upiDetails, cardDetails, splitPayments });
    await dispatch(fetchHotelTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to settle transaction' }); }
});

// Settles just the Other Services portion of an already-otherwise-paid bill — separate from
// settleHotelTransactionEntry above (whole-bill BTC settlement), see hotelBillingController.js.
export const settleOtherServicesEntry = createAsyncThunk('hotel/settleOtherServices', async ({ id, paymentMethod, bankTransferDetails, upiDetails, cardDetails }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.settleOtherServices(id, paymentMethod, { bankTransferDetails, upiDetails, cardDetails });
    await dispatch(fetchHotelTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to settle Other Services' }); }
});

// Delete Bill (2026-08-22, agent.md) — Super Admin only (server-enforced). Refetches so the row
// disappears from the list immediately (server already excludes active:false by default).
export const voidHotelTransactionEntry = createAsyncThunk('hotel/voidTransaction', async ({ id, reason }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.voidHotelTransaction(id, reason);
    await dispatch(fetchHotelTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to delete bill' }); }
});

// GST E-Invoice (2026-08-23) — same refetch-on-success convention as voidHotelTransactionEntry above.
export const generateHotelEinvoiceEntry = createAsyncThunk('hotel/generateEinvoice', async ({ id, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.generateHotelEinvoice(id, einvoiceUserId, einvoicePassword);
    await dispatch(fetchHotelTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to generate e-invoice' }); }
});

export const cancelHotelEinvoiceEntry = createAsyncThunk('hotel/cancelEinvoice', async ({ id, reason, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.cancelHotelEinvoice(id, reason, einvoiceUserId, einvoicePassword);
    await dispatch(fetchHotelTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to cancel e-invoice' }); }
});

export const voidWalkInTransactionEntry = createAsyncThunk('hotel/voidWalkInTransaction', async ({ id, reason }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.voidWalkInTransaction(id, reason);
    await dispatch(fetchWalkInTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to delete bill' }); }
});

// GST E-Invoice for Other Services (2026-08-23) — same refetch-on-success convention as
// generateHotelEinvoiceEntry/cancelHotelEinvoiceEntry above.
export const generateWalkInEinvoiceEntry = createAsyncThunk('hotel/generateWalkInEinvoice', async ({ id, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.generateWalkInEinvoice(id, einvoiceUserId, einvoicePassword);
    await dispatch(fetchWalkInTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to generate e-invoice' }); }
});

export const cancelWalkInEinvoiceEntry = createAsyncThunk('hotel/cancelWalkInEinvoice', async ({ id, reason, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.cancelWalkInEinvoice(id, reason, einvoiceUserId, einvoicePassword);
    await dispatch(fetchWalkInTransactions()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to cancel e-invoice' }); }
});

export const settleHotelBillEntry = createAsyncThunk('hotel/settleBill', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.settleHotelBill(payload);
    await dispatch(fetchRooms()).unwrap();
    // Refresh state.transactions (2026-09-19, agent.md — real bug reported live: a freshly
    // checked-out/settled bill never appeared in the Billing Register until the page was
    // reloaded). This thunk creates a brand-new HotelTransaction, unlike patchTransactionGuestInfoEntry
    // /patchTransactionFullBillEntry which only ever update an existing one already in
    // state.transactions (see their .fulfilled cases below) — there was nothing here to insert the
    // new row, and no refetch either, so the in-memory list simply never learned it existed.
    await dispatch(fetchHotelTransactions()).unwrap().catch(() => {});
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to settle bill' }); }
});

export const markHotelBillPrintedEntry = createAsyncThunk('hotel/markBillPrinted', async ({ payload, roomId }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.markHotelBillPrinted(payload);
    await dispatch(fetchRooms()).unwrap();
    if (roomId) await dispatch(fetchCurrentBooking(roomId)).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to mark bill as printed' }); }
});

// Undo Bill Printed (2026-09-04) — Super Admin only, server-enforced.
export const clearHotelBillPrintedEntry = createAsyncThunk('hotel/clearBillPrinted', async ({ bookingId, roomId }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.clearHotelBillPrinted(bookingId);
    await dispatch(fetchRooms()).unwrap();
    if (roomId) await dispatch(fetchCurrentBooking(roomId)).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to clear Bill Printed status' }); }
});

export const updateBookingEntry = createAsyncThunk('hotel/updateBooking', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.updateBooking(id, payload);
    // Background refresh, not awaited (2026-09-27, agent.md perf fix — same reasoning as
    // saveBookingEntry above): Edit Booking's "Save"/"Save Changes" button used to stay stuck
    // "loading" for however long a full reservation-list reload took, even though the update
    // itself had already completed and `saved` (returned below) already has everything the
    // caller needs.
    dispatch(fetchBookings({ status: 'reservation' }));
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update booking' }); }
});

export const addLinkedRoomEntry = createAsyncThunk('hotel/addLinkedRoom', async ({ bookingId, roomId, foodPlanId = null }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.addLinkedRoom(bookingId, roomId, foodPlanId);
    await dispatch(fetchRooms()).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to link room' }); }
});

export const transferRoomEntry = createAsyncThunk('hotel/transferRoom',
  async ({ bookingId, newRoomId, fromRoomId, type, remark, shiftDate, shiftDepartureDate }, { dispatch, rejectWithValue }) => {
    try {
      const result = await hotelApi.transferRoom(bookingId, { newRoomId, fromRoomId, type, remark, shiftDate, shiftDepartureDate });
      await dispatch(fetchRooms()).unwrap();
      return result;
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Transfer failed' }); }
  }
);

export const cancelBookingRoomsEntry = createAsyncThunk('hotel/cancelBookingRooms', async ({ bookingId, roomIds, reason }, { dispatch, rejectWithValue }) => {
  try {
    const result = await hotelApi.cancelBookingRooms(bookingId, roomIds, reason);
    await dispatch(fetchRooms()).unwrap();
    return result;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to cancel room' }); }
});

// Room Cancellation Register (2026-09-19, agent.md, explicit request).
export const fetchRoomCancellations = createAsyncThunk('hotel/fetchRoomCancellations',
  async (params, { rejectWithValue }) => {
    try { return await hotelApi.fetchRoomCancellations(params); }
    catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load Room Cancellation Register' }); }
  }
);

export const settleWalkInBillEntry = createAsyncThunk('hotel/settleWalkInBill',
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      const saved = await hotelApi.settleWalkInBill(payload);
      // Same fix as settleHotelBillEntry (2026-09-19, agent.md) — this creates a brand-new
      // HotelWalkInTransaction with nothing to update in state.walkInTransactions, and no refetch
      // either, so a freshly settled Other Services bill never appeared in the Billing Register
      // until the page was reloaded.
      await dispatch(fetchWalkInTransactions()).unwrap().catch(() => {});
      return saved;
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to settle walk-in bill' }); }
  }
);

export const patchTransactionGuestInfoEntry = createAsyncThunk('hotel/patchTransactionGuestInfo',
  async ({ id, payload }, { rejectWithValue }) => {
    try { return await hotelApi.patchTransactionGuestInfo(id, payload); }
    catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update guest info' }); }
  }
);

export const patchTransactionFullBillEntry = createAsyncThunk('hotel/patchTransactionFullBill',
  async ({ id, payload }, { rejectWithValue }) => {
    try { return await hotelApi.patchTransactionFullBill(id, payload); }
    catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update bill' }); }
  }
);

export const patchWalkInGuestInfoEntry = createAsyncThunk('hotel/patchWalkInGuestInfo',
  async ({ id, payload }, { rejectWithValue }) => {
    try { return await hotelApi.patchWalkInGuestInfo(id, payload); }
    catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update guest info' }); }
  }
);

// Full Edit — Services (2026-09-19, agent.md) — separate from patchWalkInGuestInfoEntry above,
// same convention as patchTransactionFullBillEntry/patchTransactionGuestInfoEntry's split for
// room bills: different endpoint, different concern (actual service line items + totals, not
// guest/payment fields).
export const patchWalkInFullBillEntry = createAsyncThunk('hotel/patchWalkInFullBill',
  async ({ id, payload }, { rejectWithValue }) => {
    try { return await hotelApi.updateWalkInFullBill(id, payload); }
    catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update bill' }); }
  }
);

export const updateOtherServicesEntry = createAsyncThunk('hotel/updateOtherServices',
  async ({ bookingId, services }, { rejectWithValue }) => {
    try {
      return await hotelApi.updateOtherServices(bookingId, services);
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update services' }); }
  }
);

export const appendOtherServicesEntry = createAsyncThunk('hotel/appendOtherServices',
  async ({ bookingId, services }, { rejectWithValue }) => {
    try {
      return await hotelApi.appendOtherServices(bookingId, services);
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to post services to room' }); }
  }
);

export const fetchOtherServiceBillsByBooking = createAsyncThunk('hotel/fetchOtherServiceBillsByBooking',
  async (bookingId, { rejectWithValue }) => {
    try { return await hotelApi.fetchOtherServiceBillsByBooking(bookingId); }
    catch (e) { return rejectWithValue({ message: e?.message || 'Failed to load Other Services bills' }); }
  }
);

// Creates one individually-billed Other Services entry, tied to a room booking — same endpoint
// as a true walk-in bill (settleWalkInBillEntry), just with hotelBookingId/hotelRoomNumber/
// postToRoom in the payload. Kept as its own action name for clarity at call sites.
export const createOtherServiceBillEntry = createAsyncThunk('hotel/createOtherServiceBill',
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      const saved = await hotelApi.settleWalkInBill(payload);
      // Same fix as settleHotelBillEntry/settleWalkInBillEntry (2026-09-19, agent.md) — creates a
      // brand-new HotelWalkInTransaction via the same endpoint, same missing-refresh gap.
      await dispatch(fetchWalkInTransactions()).unwrap().catch(() => {});
      return saved;
    }
    catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to create Other Services bill' }); }
  }
);

export const settleOtherServiceBillEntry = createAsyncThunk('hotel/settleOtherServiceBill',
  async ({ id, paymentMethod, bankTransferDetails, upiDetails, cardDetails, chequeDetails, splitPayments }, { dispatch, rejectWithValue }) => {
    try {
      const saved = await hotelApi.settleOtherServiceBill(id, paymentMethod, { bankTransferDetails, upiDetails, cardDetails, chequeDetails, splitPayments });
      await dispatch(fetchWalkInTransactions()).unwrap();
      return saved;
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to settle Other Services bill' }); }
  }
);

// "Change Room" correction (2026-07-10) — deliberately separate from patchWalkInGuestInfoEntry
// above (different endpoint, different concern: only the room tag, never
// guest/company/payment fields).
export const retagWalkInRoomEntry = createAsyncThunk('hotel/retagWalkInRoom',
  async ({ id, hotelBookingId, hotelRoomNumber, guestName, clearRoom }, { dispatch, rejectWithValue }) => {
    try {
      const saved = await hotelApi.retagWalkInRoom(id, { hotelBookingId, hotelRoomNumber, guestName, clearRoom });
      await dispatch(fetchWalkInTransactions()).unwrap();
      return saved;
    } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to update room' }); }
  }
);

export const checkInBookingEntry = createAsyncThunk('hotel/checkInBooking', async ({ bookingId, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.checkInBooking(bookingId, payload);
    await Promise.all([
      dispatch(fetchRooms()).unwrap(),
      dispatch(fetchBookings({ status: 'reservation' })).unwrap(),
    ]);
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Check-in failed' }); }
});

export const markNoShowEntry = createAsyncThunk('hotel/markNoShow', async ({ bookingId, remark, charges, bookedVia, thirdPartyCharges }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.markNoShowBooking(bookingId, remark, charges, bookedVia, thirdPartyCharges);
    await Promise.all([
      dispatch(fetchRooms()).unwrap(),
      dispatch(fetchBookings({ status: 'reservation' })).unwrap(),
    ]);
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to mark No Show' }); }
});

export const cancelReservationEntry = createAsyncThunk('hotel/cancelReservation', async ({ bookingId, remark }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.cancelReservation(bookingId, remark);
    await Promise.all([
      dispatch(fetchRooms()).unwrap(),
      dispatch(fetchBookings({})).unwrap(),
    ]);
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to cancel reservation' }); }
});

export const markEarlyCheckoutEntry = createAsyncThunk('hotel/markEarlyCheckout', async ({ bookingId, newDepartureDate, remark, charges, roomId }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.markEarlyCheckoutBooking(bookingId, newDepartureDate, remark, charges);
    if (roomId) await dispatch(fetchCurrentBooking(roomId)).unwrap();
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.response?.data?.message || e?.message || 'Failed to mark Early Checkout' }); }
});

export const saveBookingEntry = createAsyncThunk('hotel/saveBooking', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await hotelApi.createBooking(payload);
    // Refresh rooms/bookings in the background — NOT awaited (2026-09-27, agent.md perf fix).
    // This used to block "Check In & Book"'s spinner on a full property-wide reload of every
    // room and every reservation-status booking (getRooms/getBookings, each with 6-8 chained
    // .populate()s) even though the booking itself was already saved and returned above — the
    // more rooms/reservations a property has, the longer the button stayed stuck "loading" for
    // no reason tied to the actual save. The lists still refresh in Redux state exactly as
    // before, just without holding the UI hostage for it; `saved` (already returned by the
    // create call) is unaffected either way.
    dispatch(fetchRooms());
    dispatch(fetchBookings({ status: 'reservation' }));
    return saved;
  } catch (e) { return rejectWithValue({ message: e?.message || 'Failed to save booking' }); }
});

// ─── SLICE ───────────────────────────────────────────────────────────────────

const FETCH_ACTIONS = [
  fetchFloors.pending.type, fetchRoomCategories.pending.type, fetchBedTypes.pending.type,
  fetchBookingTypes.pending.type, fetchFoodPlans.pending.type, fetchServiceTypes.pending.type,
  fetchBillingInstructions.pending.type, fetchBookedVias.pending.type, fetchCompanies.pending.type,
  fetchInventoryItems.pending.type, fetchInventoryCategories.pending.type, fetchInventoryStock.pending.type,
  fetchRooms.pending.type, fetchBookings.pending.type, fetchHotelTransactions.pending.type,
  fetchComplimentaryTransactions.pending.type, fetchWalkInTransactions.pending.type,
  fetchOtherServiceBillsByBooking.pending.type,
];
const FETCH_FULFILLED_ACTIONS = [
  fetchFloors.fulfilled.type, fetchRoomCategories.fulfilled.type, fetchBedTypes.fulfilled.type,
  fetchBookingTypes.fulfilled.type, fetchFoodPlans.fulfilled.type, fetchServiceTypes.fulfilled.type,
  fetchBillingInstructions.fulfilled.type, fetchBookedVias.fulfilled.type, fetchCompanies.fulfilled.type,
  fetchInventoryItems.fulfilled.type, fetchInventoryCategories.fulfilled.type, fetchInventoryStock.fulfilled.type,
  fetchRooms.fulfilled.type, fetchBookings.fulfilled.type, fetchHotelTransactions.fulfilled.type,
  fetchComplimentaryTransactions.fulfilled.type, fetchWalkInTransactions.fulfilled.type,
  fetchOtherServiceBillsByBooking.fulfilled.type,
];

const hotelSlice = createSlice({
  name: 'hotel',
  initialState,
  reducers: {
    clearCurrentBooking: (state) => { state.currentBooking = null; },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFloors.fulfilled,         (state, action) => { state.floors         = action.payload; state.loading = false; })
      .addCase(fetchRoomCategories.fulfilled,  (state, action) => { state.roomCategories = action.payload; state.loading = false; })
      .addCase(fetchBedTypes.fulfilled,        (state, action) => { state.bedTypes        = action.payload; state.loading = false; })
      .addCase(fetchBookingTypes.fulfilled,    (state, action) => { state.bookingTypes    = action.payload; state.loading = false; })
      .addCase(fetchFoodPlans.fulfilled,       (state, action) => { state.foodPlans       = action.payload; state.loading = false; })
      .addCase(fetchServiceTypes.fulfilled,       (state, action) => { state.serviceTypes       = action.payload; state.loading = false; })
      .addCase(fetchBillingInstructions.fulfilled,(state, action) => { state.billingInstructions = action.payload; state.loading = false; })
      .addCase(fetchBookedVias.fulfilled,      (state, action) => { state.bookedVias        = action.payload; state.loading = false; })
      .addCase(fetchCompanies.fulfilled,       (state, action) => { state.companies         = action.payload; state.loading = false; })
      .addCase(fetchInventoryItems.fulfilled,  (state, action) => { state.inventoryItems  = action.payload; state.loading = false; })
      .addCase(fetchInventoryCategories.fulfilled, (state, action) => { state.inventoryCategories = action.payload; state.loading = false; })
      .addCase(fetchInventoryStock.fulfilled,  (state, action) => { state.inventoryStock  = action.payload; state.loading = false; })
      .addCase(fetchBookingInventoryUsageEntry.fulfilled, (state, action) => { state.bookingInventoryUsage = action.payload; })
      .addCase(fetchRooms.fulfilled,           (state, action) => { state.rooms           = action.payload; state.loading = false; })
      .addCase(fetchBookings.fulfilled,         (state, action) => { state.bookings        = action.payload; state.loading = false; })
      .addCase(fetchHotelTransactions.fulfilled,  (state, action) => { state.transactions        = action.payload; state.loading = false; })
      .addCase(fetchRoomCancellations.fulfilled,  (state, action) => { state.roomCancellations   = action.payload; state.loading = false; })
      .addCase(fetchComplimentaryTransactions.fulfilled, (state, action) => { state.complimentaryTransactions = action.payload; state.loading = false; })
      .addCase(fetchWalkInTransactions.fulfilled, (state, action) => { state.walkInTransactions  = action.payload; state.loading = false; })
      .addCase(fetchCurrentBooking.fulfilled,      (state, action) => { state.currentBooking = action.payload; })
      .addCase(updateOtherServicesEntry.fulfilled,  (state, action) => { state.currentBooking = action.payload; })
      .addCase(appendOtherServicesEntry.fulfilled,  (state, action) => { state.currentBooking = action.payload; })
      .addCase(patchTransactionGuestInfoEntry.fulfilled, (state, action) => {
        const tx  = action.payload;
        const idx = state.transactions.findIndex((t) => t._id === tx._id);
        if (idx !== -1) state.transactions[idx] = { ...state.transactions[idx], ...tx };
      })
      .addCase(patchTransactionFullBillEntry.fulfilled, (state, action) => {
        const tx  = action.payload;
        const idx = state.transactions.findIndex((t) => t._id === tx._id);
        if (idx !== -1) state.transactions[idx] = { ...state.transactions[idx], ...tx };
      })
      .addCase(patchWalkInGuestInfoEntry.fulfilled, (state, action) => {
        const tx  = action.payload;
        const idx = state.walkInTransactions.findIndex((t) => t._id === tx._id);
        if (idx !== -1) state.walkInTransactions[idx] = { ...state.walkInTransactions[idx], ...tx };
      })
      .addCase(patchWalkInFullBillEntry.fulfilled, (state, action) => {
        const tx  = action.payload;
        const idx = state.walkInTransactions.findIndex((t) => t._id === tx._id);
        if (idx !== -1) state.walkInTransactions[idx] = { ...state.walkInTransactions[idx], ...tx };
      })
      .addCase(fetchOtherServiceBillsByBooking.fulfilled, (state, action) => { state.otherServiceBillsByBooking = action.payload; state.loading = false; })
      .addCase(createOtherServiceBillEntry.fulfilled, (state, action) => { state.otherServiceBillsByBooking.unshift(action.payload); })
      .addCase(settleOtherServiceBillEntry.fulfilled, (state, action) => {
        const tx  = action.payload;
        const idx = state.otherServiceBillsByBooking.findIndex((t) => t._id === tx._id);
        if (idx !== -1) state.otherServiceBillsByBooking[idx] = { ...state.otherServiceBillsByBooking[idx], ...tx };
      });

    builder
      .addMatcher(
        (action) => FETCH_ACTIONS.includes(action.type),
        (state) => { state.loading = true; state.error = ''; }
      )
      .addMatcher(
        (action) => action.type.startsWith('hotel/') && action.type.endsWith('/rejected') && FETCH_FULFILLED_ACTIONS.some((t) => t.replace('/fulfilled', '/rejected') === action.type),
        (state, action) => { state.loading = false; state.error = action.payload?.message || 'Failed to load data'; }
      )
      .addMatcher(
        (action) => action.type.startsWith('hotel/') && action.type.endsWith('/pending') && !FETCH_ACTIONS.includes(action.type),
        (state) => { state.mutating = true; state.error = ''; }
      )
      .addMatcher(
        (action) => action.type.startsWith('hotel/') && action.type.endsWith('/fulfilled') && !FETCH_FULFILLED_ACTIONS.includes(action.type),
        (state) => { state.mutating = false; }
      )
      .addMatcher(
        (action) => action.type.startsWith('hotel/') && action.type.endsWith('/rejected') && !FETCH_FULFILLED_ACTIONS.some((t) => t.replace('/fulfilled', '/rejected') === action.type),
        (state, action) => { state.mutating = false; state.error = action.payload?.message || 'Operation failed'; }
      );
  },
});

export const { clearCurrentBooking } = hotelSlice.actions;
export default hotelSlice.reducer;
