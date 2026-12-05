// Keeping bar items off the Kitchen Display (Tenant.barItemsHiddenFromKdsEnabled). Only the screen
// leaves them out: the saved kitchen ticket stays whole, because order status, cancel and the other
// screens read it.

// "bar" must be a word of its own, so a category such as "Barbeque" still reaches the kitchen.
export const isBarCategory = (category) => /(^|[^a-z])bar([^a-z]|$)/i.test(String(category || ''));

// Returns (ticketItem) => boolean. A menu item has its category on the menu; an Open Item has it
// only on the order line.
export function barItemTest(menuItems = [], orders = []) {
  const categoryById = new Map(menuItems.map((item) => [String(item.id || item._id), item.category]));
  for (const order of orders) {
    for (const line of order.items || []) {
      if (line.isOpenItem) categoryById.set(String(line.itemId), line.category);
    }
  }
  return (item) => isBarCategory(categoryById.get(String(item.itemId)));
}

// Tickets without their bar items; a ticket with only bar items is left out.
export function withoutBarItems(tickets, isBar) {
  return tickets.flatMap((ticket) => {
    const items = (ticket.items || []).filter((item) => !isBar(item));
    if (items.length === (ticket.items || []).length) return [ticket];
    return items.length ? [{ ...ticket, items }] : [];
  });
}
