import { useCallback } from 'react';

import { useDispatch } from 'store';
import { fetchRestaurantData, fetchRestaurantLiveData } from '../store/slices/restaurant';
import useLiveRefresh from './useLiveRefresh';

// Read now and then anyway, in case a signal was lost.
const FALLBACK_MS = 45 * 1000;
const MENU_FALLBACK_MS = 15 * 60 * 1000;

// Keeps the tables, orders, KOTs and menu on screen up to date with what other devices do.
export default function useLiveRestaurantUpdates() {
  const dispatch = useDispatch();
  const readFloor = useCallback(() => dispatch(fetchRestaurantLiveData()), [dispatch]);
  // A dish marked out of stock or repriced elsewhere.
  const readMenu = useCallback(() => dispatch(fetchRestaurantData()), [dispatch]);
  useLiveRefresh(readFloor, FALLBACK_MS, { immediate: false });
  useLiveRefresh(readMenu, MENU_FALLBACK_MS, { immediate: false, topics: ['menu'] });
}
