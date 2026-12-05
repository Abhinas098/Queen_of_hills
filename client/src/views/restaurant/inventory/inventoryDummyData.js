// Static option lists + placeholder rows for the Store / Allotment / Consumption tabs.
// These are structural mockups only — no live stock math is wired to them yet.

export const DUMMY_ITEMS = ['Chicken', 'Basmati Rice', 'Tomato', 'Paneer', 'Onion', 'Cooking Oil', 'Milk', 'Refined Flour'];

export const DUMMY_LOCATIONS = ['Main Store', 'Main Kitchen', 'Cold Kitchen', 'Grill Station', 'Pastry', 'Bar'];

export const MEAL_PERIODS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

export const STOCK_STATUS = {
  adequate: { label: 'Adequate', color: '#16A34A', bg: 'rgba(22,163,74,0.1)' },
  low: { label: 'Low', color: '#D97706', bg: 'rgba(217,119,6,0.1)' },
  critical: { label: 'Critical', color: '#DC2626', bg: 'rgba(220,38,38,0.1)' }
};

export const DUMMY_STORE_ROWS = [
  { id: 'st-1', date: '2026-08-26', item: 'Chicken', location: 'Main Store', qty: '9.5 kg', status: 'adequate' },
  { id: 'st-2', date: '2026-08-26', item: 'Tomato', location: 'Main Store', qty: '1.2 kg', status: 'low' },
  { id: 'st-3', date: '2026-08-25', item: 'Paneer', location: 'Cold Kitchen', qty: '0.3 kg', status: 'critical' },
  { id: 'st-4', date: '2026-08-25', item: 'Basmati Rice', location: 'Main Store', qty: '22 kg', status: 'adequate' }
];

export const DUMMY_ALLOTMENT_ROWS = [
  { id: 'al-1', datetime: '2026-08-26 09:15', item: 'Chicken', qty: '3 kg', location: 'Main Kitchen' },
  { id: 'al-2', datetime: '2026-08-26 08:40', item: 'Tomato', qty: '2 kg', location: 'Grill Station' },
  { id: 'al-3', datetime: '2026-08-25 18:05', item: 'Paneer', qty: '1 kg', location: 'Cold Kitchen' }
];

export const DUMMY_CONSUMPTION_ROWS = [
  { id: 'cn-1', date: '2026-08-26', item: 'Chicken', qtyUsed: '2.5 kg', mealPeriod: 'Dinner', chef: 'Ravi Kumar' },
  { id: 'cn-2', date: '2026-08-26', item: 'Tomato', qtyUsed: '1.5 kg', mealPeriod: 'Lunch', chef: 'Anita Sharma' },
  { id: 'cn-3', date: '2026-08-25', item: 'Paneer', qtyUsed: '0.7 kg', mealPeriod: 'Dinner', chef: 'Ravi Kumar' }
];

// Reports tab — one row per item, the Opening/+Purchased/-Allotted/-Consumed/=Closing ledger
// breakdown. Static example figures only (matches the source mockup's Chicken example) — no
// real computation wired to the other tabs' dummy rows yet.
export const DUMMY_LEDGER_ROWS = [
  { id: 'lg-1', item: 'Chicken', category: 'Meat', unit: 'kg', opening: 5, purchased: 10, allotted: 3, consumed: 2.5 },
  { id: 'lg-2', item: 'Basmati Rice', category: 'Grain', unit: 'kg', opening: 20, purchased: 15, allotted: 8, consumed: 5 },
  { id: 'lg-3', item: 'Tomato', category: 'Vegetable', unit: 'kg', opening: 4, purchased: 6, allotted: 4.5, consumed: 3.5 },
  { id: 'lg-4', item: 'Paneer', category: 'Dairy', unit: 'kg', opening: 2, purchased: 3, allotted: 2.5, consumed: 1.8 }
];
