import { useState } from 'react';

export const TABLE_ZOOMS = [67, 75, 80, 90, 100, 110, 120];
export const DEFAULT_TABLE_ZOOM = 90;
const STORAGE_KEY = 'restaurantTableZoom';

const savedZoom = () => {
  const value = Number(localStorage.getItem(STORAGE_KEY));
  return TABLE_ZOOMS.includes(value) ? value : DEFAULT_TABLE_ZOOM;
};

// The size of the table cards on the floor, in percent; kept on this device.
export default function useTableZoom() {
  const [zoom, setZoom] = useState(savedZoom);
  const changeZoom = (value) => {
    localStorage.setItem(STORAGE_KEY, String(value));
    setZoom(value);
  };
  return [zoom, changeZoom];
}
