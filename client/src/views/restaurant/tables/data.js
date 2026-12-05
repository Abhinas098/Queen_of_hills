export const initialTables = [
  { id: 'T1', name: 'T1', area: 'Indoor', seats: 2, guests: 0, status: 'Available', runningBill: 0, startedAt: null, reservation: null, mergedWith: [] },
  { id: 'T2', name: 'T2', area: 'Window', seats: 4, guests: 3, status: 'Occupied', runningBill: 1285, startedAt: '2026-04-16T14:02:00.000Z', reservation: null, mergedWith: [] },
  {
    id: 'T3',
    name: 'T3',
    area: 'Patio',
    seats: 4,
    guests: 0,
    status: 'Reserved',
    runningBill: 0,
    startedAt: null,
    reservation: { name: 'Aarav Shah', time: '07:30 PM', phone: '+91 98765 43010', guests: 4 },
    mergedWith: []
  },
  { id: 'T4', name: 'T4', area: 'Indoor', seats: 6, guests: 5, status: 'Occupied', runningBill: 2430, startedAt: '2026-04-16T13:38:00.000Z', reservation: null, mergedWith: ['T5'] },
  { id: 'T5', name: 'T5', area: 'Indoor', seats: 2, guests: 0, status: 'Cleaning', runningBill: 0, startedAt: null, reservation: null, mergedWith: [] },
  { id: 'T6', name: 'T6', area: 'Patio', seats: 4, guests: 2, status: 'Occupied', runningBill: 920, startedAt: '2026-04-16T14:15:00.000Z', reservation: null, mergedWith: [] },
  { id: 'T7', name: 'T7', area: 'Window', seats: 2, guests: 0, status: 'Available', runningBill: 0, startedAt: null, reservation: null, mergedWith: [] },
  {
    id: 'T8',
    name: 'T8',
    area: 'Private',
    seats: 8,
    guests: 0,
    status: 'Reserved',
    runningBill: 0,
    startedAt: null,
    reservation: { name: 'Nisha Corporate', time: '08:15 PM', phone: '+91 98110 22567', guests: 8 },
    mergedWith: []
  }
];

export const menuCategories = [
  { id: 'popular', label: 'Popular' },
  { id: 'starters', label: 'Starters' },
  { id: 'mains', label: 'Mains' },
  { id: 'bread', label: 'Bread' },
  { id: 'drinks', label: 'Drinks' },
  { id: 'desserts', label: 'Desserts' }
];

export const menuItems = [
  { id: 'item-1', category: 'popular', name: 'Paneer Tikka', price: 325, prepTime: '12 min' },
  { id: 'item-2', category: 'popular', name: 'Veg Hakka Noodles', price: 280, prepTime: '10 min' },
  { id: 'item-3', category: 'starters', name: 'Crispy Corn', price: 240, prepTime: '8 min' },
  { id: 'item-4', category: 'starters', name: 'Tandoori Mushroom', price: 310, prepTime: '12 min' },
  { id: 'item-5', category: 'mains', name: 'Dal Makhani', price: 260, prepTime: '14 min' },
  { id: 'item-6', category: 'mains', name: 'Paneer Butter Masala', price: 340, prepTime: '15 min' },
  { id: 'item-7', category: 'mains', name: 'Veg Biryani', price: 295, prepTime: '16 min' },
  { id: 'item-8', category: 'bread', name: 'Butter Naan', price: 55, prepTime: '4 min' },
  { id: 'item-9', category: 'bread', name: 'Garlic Naan', price: 70, prepTime: '5 min' },
  { id: 'item-10', category: 'drinks', name: 'Fresh Lime Soda', price: 95, prepTime: '3 min' },
  { id: 'item-11', category: 'drinks', name: 'Cold Coffee', price: 155, prepTime: '5 min' },
  { id: 'item-12', category: 'desserts', name: 'Gulab Jamun', price: 120, prepTime: '3 min' }
];

export const waiters = [
  { id: 'w1', name: 'Ravi Kumar',  avatar: 'RK', role: 'Head Waiter',    status: 'available' },
  { id: 'w2', name: 'Priya Singh', avatar: 'PS', role: 'Senior Waiter',  status: 'available' },
  { id: 'w3', name: 'Amit Sharma', avatar: 'AS', role: 'Waiter',         status: 'available' },
  { id: 'w4', name: 'Neha Patel',  avatar: 'NP', role: 'Trainee Waiter', status: 'busy' },
  { id: 'w5', name: 'Suresh Rao',  avatar: 'SR', role: 'Waiter',         status: 'available' },
];

export const initialOrders = {
  T2: { id: 'ORD-T2', tableId: 'T2', guests: 3, startedAt: '2026-04-16T14:02:00.000Z', items: [{ itemId: 'item-1', quantity: 1 }, { itemId: 'item-5', quantity: 1 }, { itemId: 'item-8', quantity: 3 }], notes: 'One item without onion', kotPrinted: true },
  T4: { id: 'ORD-T4', tableId: 'T4', guests: 5, startedAt: '2026-04-16T13:38:00.000Z', items: [{ itemId: 'item-2', quantity: 2 }, { itemId: 'item-6', quantity: 2 }, { itemId: 'item-9', quantity: 5 }, { itemId: 'item-10', quantity: 3 }], notes: 'Birthday service', kotPrinted: false },
  T6: { id: 'ORD-T6', tableId: 'T6', guests: 2, startedAt: '2026-04-16T14:15:00.000Z', items: [{ itemId: 'item-3', quantity: 1 }, { itemId: 'item-7', quantity: 1 }, { itemId: 'item-11', quantity: 2 }], notes: '', kotPrinted: false }
};
