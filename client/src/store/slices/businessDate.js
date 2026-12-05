import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import * as businessDateApi from '../../api/businessDate';

const initialState = {
  date: '', // '' until first fetch resolves
  advancedBy: null,
  advancedAt: null,
  lockedThrough: '', // '' = nothing locked (2026-10-31, agent.md)
  loading: false,
  advancing: false,
  error: '',
};

export const fetchBusinessDate = createAsyncThunk('businessDate/fetch', async (_, { rejectWithValue }) => {
  try {
    return await businessDateApi.fetchBusinessDate();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load business date' });
  }
});

export const advanceBusinessDate = createAsyncThunk('businessDate/advance', async (date, { rejectWithValue }) => {
  try {
    return await businessDateApi.advanceBusinessDate(date);
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to advance business date' });
  }
});

const businessDateSlice = createSlice({
  name: 'businessDate',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchBusinessDate.pending, (state) => {
        state.loading = true;
        state.error = '';
      })
      .addCase(fetchBusinessDate.fulfilled, (state, action) => {
        state.loading = false;
        state.error = '';
        state.date = action.payload?.date || '';
        state.advancedBy = action.payload?.advancedBy || null;
        state.advancedAt = action.payload?.advancedAt || null;
        state.lockedThrough = action.payload?.lockedThrough || '';
      })
      .addCase(fetchBusinessDate.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load business date';
      })
      .addCase(advanceBusinessDate.pending, (state) => {
        state.advancing = true;
        state.error = '';
      })
      .addCase(advanceBusinessDate.fulfilled, (state, action) => {
        state.advancing = false;
        state.error = '';
        state.date = action.payload?.date || state.date;
        state.advancedBy = action.payload?.advancedBy || null;
        state.advancedAt = action.payload?.advancedAt || null;
      })
      .addCase(advanceBusinessDate.rejected, (state, action) => {
        state.advancing = false;
        state.error = action.payload?.message || 'Failed to advance business date';
      });
  },
});

export default businessDateSlice.reducer;
