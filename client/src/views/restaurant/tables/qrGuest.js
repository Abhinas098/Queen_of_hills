// Who is on the bill, from what a guest typed while ordering from the table (QR / NFC).

// Orders accepted before name and phone had their own fields carry them in the notes: "QR/0003 - Name, Phone".
const fromNotes = (notes) => {
  const found = String(notes || '').match(/^QR\/[0-9]+ - (.+?)(?:\. |$)/);
  if (!found) return {};
  const parts = found[1].split(', ');
  const phone = /^[0-9+ ()-]{6,20}$/.test(parts[parts.length - 1]) ? parts.pop() : '';
  return { name: parts.join(', '), phone };
};

const guestOf = (order) =>
  order.qrCustomerName || order.qrCustomerPhone ? { name: order.qrCustomerName || '', phone: order.qrCustomerPhone || '' } : fromNotes(order.notes);

/**
 * Details staff entered for the table win. Otherwise the latest QR order on the bill that has a
 * phone number gives them, else the latest that has a name.
 */
export function billGuest(entered, orders) {
  if (entered?.name || entered?.phone) return entered;
  const guests = [...(orders || [])].reverse().map(guestOf);
  const guest = guests.find((entry) => entry.phone) || guests.find((entry) => entry.name);
  return guest ? { ...entered, name: guest.name || '', phone: guest.phone || '' } : entered || null;
}
