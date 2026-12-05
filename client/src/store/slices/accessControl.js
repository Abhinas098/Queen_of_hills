import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import * as accessControlApi from '../../api/accessControl';

const initialState = {
  roles: [],
  permissions: [],
  loading: false,
  mutating: false,
  error: ''
};

export const fetchAccessControlData = createAsyncThunk('accessControl/fetchMatrix', async (_, { rejectWithValue }) => {
  try {
    return await accessControlApi.fetchAccessControlMatrix();
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to load access control matrix' });
  }
});

export const updateAccessControlData = createAsyncThunk('accessControl/updateMatrix', async (permissions, { rejectWithValue }) => {
  try {
    return await accessControlApi.updateAccessControlMatrix(permissions);
  } catch (error) {
    return rejectWithValue({ message: error?.message || 'Failed to update access control matrix' });
  }
});

const accessControlSlice = createSlice({
  name: 'accessControl',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchAccessControlData.pending, (state) => {
        state.loading = true;
        state.error = '';
      })
      .addCase(fetchAccessControlData.fulfilled, (state, action) => {
        state.loading = false;
        state.error = '';
        state.roles = action.payload?.roles || [];
        state.permissions = action.payload?.permissions || [];
      })
      .addCase(fetchAccessControlData.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload?.message || 'Failed to load access control matrix';
      })
      .addCase(updateAccessControlData.pending, (state) => {
        state.mutating = true;
        state.error = '';
      })
      .addCase(updateAccessControlData.fulfilled, (state, action) => {
        state.mutating = false;
        state.error = '';
        state.roles = action.payload?.roles || [];
        state.permissions = action.payload?.permissions || [];
      })
      .addCase(updateAccessControlData.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.payload?.message || 'Failed to update access control matrix';
      });
  }
});

export default accessControlSlice.reducer;
