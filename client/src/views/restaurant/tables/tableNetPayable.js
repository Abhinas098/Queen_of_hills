import { discountedBill } from './itemDiscountDraft';
import { computeRestaurantTax } from './restaurantTax';

// The table card's amount: Make Bill's Net Payable, worked out the same way (discount, the company's
// default service charge, tax per item, whole rupee). A service charge typed by hand in Make Bill and
// a locked Staff Discount are not saved, so they are not in it.
export default function tableNetPayable(table, orders, menuItems, printConfig) {
  const { lines, net } = discountedBill(table, orders);
  if (!(net > 0)) return 0;
  const percent = (printConfig?.serviceChargeEnabled ?? true) ? Number(printConfig?.serviceChargePercent) || 0 : 0;
  const base = net + Math.round(net * percent) / 100;
  const { tax } = computeRestaurantTax(lines, base, menuItems, !!printConfig?.gstRegistered, !!printConfig?.vatRegistered);
  return Math.round(base + tax);
}
