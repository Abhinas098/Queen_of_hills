// third party
import { configureStore } from '@reduxjs/toolkit';
import { setPrintMenu } from '../utils/printConfigStore';
import { useDispatch as useAppDispatch, useSelector as useAppSelector } from 'react-redux';

import { persistStore } from 'redux-persist';

// project imports
import rootReducer from './reducer';

// ==============================|| REDUX - MAIN STORE ||============================== //

const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false, immutableCheck: false })
});

const persister = persistStore(store);

// The bill print needs the menu to know a bar-only bill.
store.subscribe(() => setPrintMenu(store.getState().restaurant?.menuItems));

const { dispatch } = store;

function useDispatch() {
  return useAppDispatch();
}

const useSelector = useAppSelector;

export { store, persister, dispatch, useSelector, useDispatch };
