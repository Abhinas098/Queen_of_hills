import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import * as banquetApi from '../../api/banquet';

const initialState = {
  reservations: [],
  meta: {},
  serviceCategories: [],
  functionRooms: [],
  properties: [],
  eventTypes: [],
  loading: false,
  mutating: false,
  error: ''
};

export const fetchBanquetReservationsData = createAsyncThunk('banquet/fetchReservations', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchBanquetReservations();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load banquet reservations' });
  }
});

export const fetchBanquetReservationById = createAsyncThunk('banquet/fetchReservationById', async (id, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchBanquetReservation(id);
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load banquet reservation' });
  }
});

export const fetchBanquetMetaData = createAsyncThunk('banquet/fetchMeta', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchBanquetMeta();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load banquet metadata' });
  }
});

export const createBanquetReservationEntry = createAsyncThunk('banquet/createReservation', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.createBanquetReservation(payload);
    await dispatch(fetchBanquetReservationsData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create banquet reservation' });
  }
});

export const updateBanquetReservationEntry = createAsyncThunk(
  'banquet/updateReservation',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      const saved = await banquetApi.updateBanquetReservation(id, payload);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return saved;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to update banquet reservation' });
    }
  }
);

export const patchBanquetCustomerEntry = createAsyncThunk(
  'banquet/patchCustomer',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      const updated = await banquetApi.patchBanquetCustomer(id, payload);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return updated;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to update customer details' });
    }
  }
);

// Delete Bill (2026-08-22, agent.md) — Super Admin only (server-enforced). Do not confuse with
// any pre-existing deleteBanquetReservation* plumbing in api/banquet.js — that's dead code
// targeting a nonexistent route, unrelated to this.
export const deleteBanquetBillEntry = createAsyncThunk(
  'banquet/deleteBill',
  async ({ id, reason }, { dispatch, rejectWithValue }) => {
    try {
      const updated = await banquetApi.deleteBanquetBill(id, reason);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return updated;
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to delete bill' });
    }
  }
);

// GST E-Invoice (2026-08-23) — same refetch-on-success convention as deleteBanquetBillEntry above.
export const generateBanquetEinvoiceEntry = createAsyncThunk(
  'banquet/generateEinvoice',
  async ({ id, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
    try {
      const saved = await banquetApi.generateBanquetEinvoice(id, einvoiceUserId, einvoicePassword);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return saved;
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to generate e-invoice' });
    }
  }
);

export const cancelBanquetEinvoiceEntry = createAsyncThunk(
  'banquet/cancelEinvoice',
  async ({ id, reason, einvoiceUserId, einvoicePassword }, { dispatch, rejectWithValue }) => {
    try {
      const saved = await banquetApi.cancelBanquetEinvoice(id, reason, einvoiceUserId, einvoicePassword);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return saved;
    } catch (error) {
      return rejectWithValue({ message: error?.response?.data?.message || error?.message || 'Failed to cancel e-invoice' });
    }
  }
);

export const patchBanquetBillEntry = createAsyncThunk(
  'banquet/patchBill',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      const updated = await banquetApi.patchBanquetBill(id, payload);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return updated;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to save bill' });
    }
  }
);

export const markBanquetBillPrintedEntry = createAsyncThunk(
  'banquet/markBillPrinted',
  async ({ id, payload }, { dispatch, rejectWithValue }) => {
    try {
      const updated = await banquetApi.markBanquetBillPrinted(id, payload);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return updated;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to mark bill as printed' });
    }
  }
);

export const patchBanquetReservationStatus = createAsyncThunk(
  'banquet/patchStatus',
  async ({ id, status, cancelRemark }, { dispatch, rejectWithValue }) => {
    try {
      const updated = await banquetApi.patchBanquetReservationStatus(id, status, cancelRemark);
      await dispatch(fetchBanquetReservationsData()).unwrap();
      return updated;
    } catch (error) {
      return rejectWithValue({ message: error?.message || 'Failed to update status' });
    }
  }
);

export const deleteBanquetReservationEntry = createAsyncThunk('banquet/deleteReservation', async (id, { dispatch, rejectWithValue }) => {
  try {
    await banquetApi.deleteBanquetReservation(id);
    await dispatch(fetchBanquetReservationsData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete banquet reservation' });
  }
});

// ── Service Category thunks ───────────────────────────────────────────────────

export const fetchServiceCategoriesData = createAsyncThunk('banquet/fetchServiceCategories', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchServiceCategories();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load service categories' });
  }
});

export const createServiceCategoryEntry = createAsyncThunk('banquet/createServiceCategory', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.createServiceCategory(payload);
    await dispatch(fetchServiceCategoriesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create service category' });
  }
});

export const updateServiceCategoryEntry = createAsyncThunk('banquet/updateServiceCategory', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.updateServiceCategory(id, payload);
    await dispatch(fetchServiceCategoriesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update service category' });
  }
});

export const deleteServiceCategoryEntry = createAsyncThunk('banquet/deleteServiceCategory', async (id, { dispatch, rejectWithValue }) => {
  try {
    await banquetApi.deleteServiceCategory(id);
    await dispatch(fetchServiceCategoriesData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete service category' });
  }
});

// ── Function Room thunks ──────────────────────────────────────────────────────

export const fetchFunctionRoomsData = createAsyncThunk('banquet/fetchFunctionRooms', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchFunctionRooms();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load function rooms' });
  }
});

export const createFunctionRoomEntry = createAsyncThunk('banquet/createFunctionRoom', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.createFunctionRoom(payload);
    await dispatch(fetchFunctionRoomsData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create function room' });
  }
});

export const updateFunctionRoomEntry = createAsyncThunk('banquet/updateFunctionRoom', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.updateFunctionRoom(id, payload);
    await dispatch(fetchFunctionRoomsData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update function room' });
  }
});

export const deleteFunctionRoomEntry = createAsyncThunk('banquet/deleteFunctionRoom', async (id, { dispatch, rejectWithValue }) => {
  try {
    await banquetApi.deleteFunctionRoom(id);
    await dispatch(fetchFunctionRoomsData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete function room' });
  }
});

// ── Property master thunks (2026-09-10, agent.md) ─────────────────────────────

export const fetchPropertiesData = createAsyncThunk('banquet/fetchProperties', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchProperties();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load properties' });
  }
});

export const createPropertyEntry = createAsyncThunk('banquet/createProperty', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.createProperty(payload);
    await dispatch(fetchPropertiesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create property' });
  }
});

export const updatePropertyEntry = createAsyncThunk('banquet/updateProperty', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.updateProperty(id, payload);
    await dispatch(fetchPropertiesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update property' });
  }
});

export const deletePropertyEntry = createAsyncThunk('banquet/deleteProperty', async (id, { dispatch, rejectWithValue }) => {
  try {
    await banquetApi.deleteProperty(id);
    await dispatch(fetchPropertiesData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete property' });
  }
});

// ── Event Type master thunks (2026-09-10, agent.md) ───────────────────────────

export const fetchEventTypesData = createAsyncThunk('banquet/fetchEventTypes', async (_, { rejectWithValue }) => {
  try {
    return await banquetApi.fetchEventTypes();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load event types' });
  }
});

export const createEventTypeEntry = createAsyncThunk('banquet/createEventType', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.createEventType(payload);
    await dispatch(fetchEventTypesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to create event type' });
  }
});

export const updateEventTypeEntry = createAsyncThunk('banquet/updateEventType', async ({ id, payload }, { dispatch, rejectWithValue }) => {
  try {
    const saved = await banquetApi.updateEventType(id, payload);
    await dispatch(fetchEventTypesData()).unwrap();
    return saved;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update event type' });
  }
});

export const deleteEventTypeEntry = createAsyncThunk('banquet/deleteEventType', async (id, { dispatch, rejectWithValue }) => {
  try {
    await banquetApi.deleteEventType(id);
    await dispatch(fetchEventTypesData()).unwrap();
    return id;
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to delete event type' });
  }
});

const banquetSlice = createSlice({
  name: 'banquet',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchBanquetReservationsData.pending, (state) => {
        state.loading = true;
        state.error = '';
      })
      .addCase(fetchBanquetReservationsData.fulfilled, (state, action) => {
        state.loading = false;
        state.error = '';
        state.reservations = action.payload || [];
      })
      .addCase(fetchBanquetReservationsData.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load banquet reservations';
      })
      .addCase(fetchBanquetReservationById.fulfilled, (state, action) => {
        const reservation = action.payload;
        if (!reservation?.id) return;

        const existingIndex = state.reservations.findIndex((item) => item.id === reservation.id);
        if (existingIndex >= 0) {
          state.reservations[existingIndex] = reservation;
        } else {
          state.reservations.push(reservation);
        }
      })
      .addCase(fetchBanquetReservationById.rejected, (state, action) => {
        state.error = action.payload?.message || 'Failed to load banquet reservation';
      })
      .addCase(fetchBanquetMetaData.fulfilled, (state, action) => {
        state.meta = action.payload || {};
      })
      .addCase(fetchBanquetMetaData.rejected, (state, action) => {
        state.error = action.payload?.message || 'Failed to load banquet metadata';
      })
      .addCase(fetchServiceCategoriesData.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchServiceCategoriesData.fulfilled, (state, action) => {
        state.loading = false;
        state.serviceCategories = action.payload || [];
      })
      .addCase(fetchServiceCategoriesData.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load service categories';
      })
      .addCase(fetchFunctionRoomsData.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchFunctionRoomsData.fulfilled, (state, action) => {
        state.loading = false;
        state.functionRooms = action.payload || [];
      })
      .addCase(fetchFunctionRoomsData.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load function rooms';
      })
      .addCase(fetchPropertiesData.fulfilled, (state, action) => {
        state.properties = action.payload || [];
      })
      .addCase(fetchPropertiesData.rejected, (state, action) => {
        state.error = action.payload?.message || 'Failed to load properties';
      })
      .addCase(fetchEventTypesData.fulfilled, (state, action) => {
        state.eventTypes = action.payload || [];
      })
      .addCase(fetchEventTypesData.rejected, (state, action) => {
        state.error = action.payload?.message || 'Failed to load event types';
      });

    builder
      .addMatcher(
        (action) => action.type.startsWith('banquet/') && action.type.endsWith('/pending') && action.type !== fetchBanquetReservationsData.pending.type,
        (state) => {
          state.mutating = true;
          state.error = '';
        }
      )
      .addMatcher(
        (action) => action.type.startsWith('banquet/') && action.type.endsWith('/fulfilled') && action.type !== fetchBanquetReservationsData.fulfilled.type,
        (state) => {
          state.mutating = false;
        }
      )
      .addMatcher(
        (action) => action.type.startsWith('banquet/') && action.type.endsWith('/rejected') && action.type !== fetchBanquetReservationsData.rejected.type,
        (state, action) => {
          state.mutating = false;
          state.error = action.payload?.message || 'Banquet request failed';
        }
      );
  }
});

export default banquetSlice.reducer;
