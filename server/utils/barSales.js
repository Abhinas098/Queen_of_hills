// Bar sales are read from the orders themselves, not saved as separate entries. A cancelled line, a
// lowered quantity or an item moved to another table is therefore counted correctly with no extra
// step. KOT data is not used: it does not carry the rate name, and two rates of one item share an id.
const Order = require("../models/Order");
const MenuItem = require("../models/MenuItem");
const BarMenuLink = require("../models/BarMenuLink");

const key = (menuItem, rateLabel) => `${menuItem}|${String(rateLabel || "").trim().toLowerCase()}`;

// Units of one line that have left the bar: everything on a completed bill, otherwise what has gone
// out on a KOT.
function soldUnits(order, line) {
  if (order.status === "cancelled" || line.status === "cancelled" || line.selectedUom) return 0;
  const quantity = Number(line.quantity) || 0;
  return order.status === "completed" ? quantity : Math.min(quantity, Number(line.sentQuantity) || 0);
}

// The menu item of a line. A bill made without a table (Take Away, Delivery, counter, direct Room
// Service) saves only `itemId`. An open item has no menu item.
function menuIdOf(line) {
  if (line.menuItem) return line.menuItem;
  return !line.isOpenItem && /^[0-9a-f]{24}$/i.test(line.itemId || "") ? line.itemId : null;
}

// Pure part: Map of barItem id -> { pegMl, bottlesSold }. `combos` maps a combo id to its parts.
// A sale uses the link that was in force when its order was opened.
function computeBarSales(orders, links, combos = new Map()) {
  const byKey = new Map();
  for (const link of links) {
    const k = key(link.menuItem, link.rateLabel);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(link);
  }

  const sales = new Map();
  for (const order of orders) {
    const at = new Date(order.createdAt);
    for (const line of order.items || []) {
      const units = soldUnits(order, line);
      const menuId = menuIdOf(line);
      if (!menuId || units <= 0) continue;
      const parts = combos.get(String(menuId))?.map((part) => ({
        menuItem: part.menuItem,
        rateLabel: part.rateLabel,
        units: units * (Number(part.quantity) || 0),
      })) || [{ menuItem: menuId, rateLabel: line.rateLabel, units }];

      for (const part of parts) {
        const link = (byKey.get(key(part.menuItem, part.rateLabel)) || []).find(
          (l) => at >= new Date(l.effectiveFrom) && (!l.effectiveTo || at < new Date(l.effectiveTo))
        );
        if (!link) continue;
        const barItem = String(link.barItem);
        const total = sales.get(barItem) || { pegMl: 0, bottlesSold: 0 };
        total[link.use === "bottle" ? "bottlesSold" : "pegMl"] += part.units * link.qty;
        sales.set(barItem, total);
      }
    }
  }
  return sales;
}

// The links and every order that can hold a linked sale.
async function loadBarSalesData(req) {
  const links = await BarMenuLink.find().lean();
  if (!links.length) return { links, orders: [], combos: new Map() };

  const menuIds = [...new Set(links.map((link) => String(link.menuItem)))];
  const comboDocs =
    req.tenant?.comboEnabled === true
      ? await MenuItem.find({ isCombo: true, "comboItems.menuItem": { $in: menuIds } }).select("comboItems").lean()
      : [];
  const combos = new Map(comboDocs.map((combo) => [String(combo._id), combo.comboItems || []]));

  const since = new Date(Math.min(...links.map((link) => new Date(link.effectiveFrom).getTime())));
  const orders = await Order.find({
    createdAt: { $gte: since },
    status: { $ne: "cancelled" },
    $or: [
      { "items.menuItem": { $in: [...menuIds, ...combos.keys()] } },
      { "items.itemId": { $in: [...menuIds, ...combos.keys()] } },
    ],
  })
    .select("status createdAt orderNo tableName items.name items.menuItem items.itemId items.isOpenItem items.rateLabel items.selectedUom items.quantity items.sentQuantity items.status")
    .lean();

  return { links, orders, combos };
}

async function loadBarSales(req) {
  const { orders, links, combos } = await loadBarSalesData(req);
  return computeBarSales(orders, links, combos);
}

module.exports = { soldUnits, computeBarSales, loadBarSalesData, loadBarSales };
