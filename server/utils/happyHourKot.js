// Kitchen ticket items for an order that has Happy Hour lines. Such an order can hold one menu item
// on two lines (offer price and normal price), so what is not yet sent is worked out line by line.
const hasHappyHourLines = (order) => (order?.items || []).some((item) => item.happyHourOffers?.length);

function buildUnsyncedLines(order) {
  const lines = (order.items || []).map((item) => (typeof item.toObject === "function" ? item.toObject() : item));

  const unsyncedItems = lines
    .filter((item) => item.status !== "cancelled")
    .map((item) => ({
      menuItem: item.menuItem || null,
      itemId: item.itemId || "",
      name: item.name,
      prepTimeLabel: item.prepTimeLabel || "",
      quantity: Math.max(0, (Number(item.quantity) || 0) - (Number(item.sentQuantity) || 0)),
      done: false,
      price: Number(item.unitPrice) || 0,
      rateLabel: item.rateLabel || "",
      selectedUom: item.selectedUom || "",
    }))
    .filter((item) => item.quantity > 0);

  const nextOrderItems = lines.map((item) =>
    item.status === "cancelled"
      ? item
      : {
          ...item,
          sentQuantity: Math.max(Number(item.quantity) || 0, Number(item.sentQuantity) || 0),
          status: item.status === "pending" ? "cooking" : item.status,
        }
  );

  return { unsyncedItems, nextOrderItems };
}

module.exports = { hasHappyHourLines, buildUnsyncedLines };
