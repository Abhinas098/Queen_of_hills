const MenuItem = require("../models/MenuItem");
const PrintStation = require("../models/PrintStation");
const RestaurantStockMovement = require("../models/RestaurantStockMovement");

// Auto-consumption from Menu Item Portion Control recipes (brain.md §137) into the real
// Restaurant Inventory ledger (§138) — added 2026-09-02 (brain.md §142). Fires when a KOT is
// actually sent to the kitchen (kitchenController.js's createKitchenTicket, the exact moment
// Order.items[].sentQuantity is bumped), not at order creation or billing — ingredients are
// physically pulled the moment the kitchen starts preparing, not when a guest merely adds an item
// to a draft order.
//
// Rate Option stock link (2026-11-23, Bar Module) — a SECOND, independent consumption source
// alongside the whole-item Portion Control recipe above: a Menu Item's individual rate tier (e.g.
// "30 ML" of a poured spirit, or "330 ML" of a packaged beer — see MenuItem.rateOptions.stockItem/
// consumeQty) deducts its own linked Stock Item when that specific tier is sold, matched by the
// sold item's rateLabel (the RateCategory NAME, e.g. "30 ML") against rateOptions[].category.name.
// Gated on req.tenant.barModuleEnabled instead of portionControlEnabled — a tenant can have one
// feature on without the other.

// Quantities, not money: a recipe can use 0.003 KG, which two decimals would turn into nothing.
function roundQty(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

// Gross Qty Required = Net Qty inflated by wastage — the same formula Menu.jsx's
// computeIngredientDerived uses for the costing sheet (brain.md §137), reused here so the figure
// that leaves the ledger matches the figure the costing sheet already treats as "what actually gets
// pulled from stock to make one portion."
function grossQtyRequired(ingredient) {
  const netQty = Number(ingredient.netQty) || 0;
  const wastagePercent = Number(ingredient.wastagePercent) || 0;
  const wastageFactor = 1 - wastagePercent / 100;
  return wastageFactor > 0 ? roundQty(netQty / wastageFactor) : netQty;
}

// Best-guess Meal Period bucket for an auto row — the Consumption tab's own Meal Period field is
// just free-typed staff input, so this only needs to be a reasonable label, not an exact match.
function resolveMealPeriod(date) {
  const hour = new Date(date).getHours();
  if (hour >= 6 && hour < 11) return "Breakfast";
  if (hour >= 11 && hour < 16) return "Lunch";
  if (hour >= 16 && hour < 23) return "Dinner";
  return "Late Night";
}

// Replaces each sold combo with its parts, so their recipes and size links are what leave stock. The
// parts keep the combo line's itemId, so cancelling that line voids their rows too.
async function expandComboSales(sentItems) {
  const ids = [...new Set(sentItems.map((item) => String(item.menuItem || "")).filter(Boolean))];
  if (!ids.length) return sentItems;

  const combos = await MenuItem.find({ _id: { $in: ids }, isCombo: true }).select("comboItems kotStation").lean();
  if (!combos.length) return sentItems;
  const comboById = new Map(combos.map((combo) => [String(combo._id), combo]));

  return sentItems.flatMap((sent) => {
    const combo = comboById.get(String(sent.menuItem || ""));
    if (!combo) return [sent];
    return (combo.comboItems || []).map((part) => ({
      menuItem: part.menuItem,
      itemId: sent.itemId,
      rateLabel: part.rateLabel || "",
      quantity: (Number(sent.quantity) || 0) * (Number(part.quantity) || 0),
      // Used for a part that has no kitchen station of its own.
      fallbackStation: combo.kotStation || null,
    }));
  });
}

// `sentItems`: [{ menuItem, itemId, name, quantity, rateLabel, selectedUom }] where quantity is the
// DELTA newly sent to the kitchen on THIS call (kitchenController.buildUnsyncedItems'
// unsyncedItems) — never an item's full running quantity, so a repeat KOT for the same line only
// consumes the newly-added amount.
async function recordAutoConsumption({ order, sentItems, req }) {
  const portionControlOn = !!(req?.tenant?.portionControlEnabled && req?.tenant?.restaurantInventoryLedgerEnabled);
  // With Bar Inventory on, bar stock is counted there (utils/barSales.js), never here as well.
  const rateOptionStockOn = !!(
    req?.tenant?.barModuleEnabled &&
    req?.tenant?.restaurantInventoryLedgerEnabled &&
    !req?.tenant?.barInventoryEnabled
  );
  if (!portionControlOn && !rateOptionStockOn) return;

  const soldItems = req.tenant?.comboEnabled === true ? await expandComboSales(sentItems || []) : sentItems || [];

  const menuItemIds = [...new Set(
    soldItems
      .filter((item) => item.menuItem && Number(item.quantity) > 0)
      .map((item) => String(item.menuItem))
  )];
  if (!menuItemIds.length) return;

  let menuItemsQuery = MenuItem.find({ _id: { $in: menuItemIds } }).select("portionControl kotStation rateOptions");
  if (rateOptionStockOn) {
    menuItemsQuery = menuItemsQuery
      .populate({ path: "rateOptions.category", select: "name" })
      .populate({ path: "rateOptions.stockItem", select: "name unit" });
  }
  const menuItems = await menuItemsQuery.lean();
  const menuItemMap = new Map(menuItems.map((mi) => [String(mi._id), mi]));

  const stationIds = [
    ...new Set(
      [...menuItems.map((mi) => mi.kotStation), ...soldItems.map((sold) => sold.fallbackStation)].filter(Boolean).map(String)
    ),
  ];
  const stations = stationIds.length
    ? await PrintStation.find({ _id: { $in: stationIds } }).select("name").lean()
    : [];
  const stationNameMap = new Map(stations.map((s) => [String(s._id), s.name]));

  const mealPeriod = resolveMealPeriod(new Date());
  const chef = String(order.waiterName || "").trim() || "Unassigned";

  const rows = [];
  for (const sentItem of soldItems) {
    const qty = Number(sentItem.quantity) || 0;
    if (!sentItem.menuItem || qty <= 0) continue;
    const menuItem = menuItemMap.get(String(sentItem.menuItem));
    if (!menuItem) continue;

    const station = menuItem.kotStation || sentItem.fallbackStation;
    const section = (station && stationNameMap.get(String(station))) || "Kitchen";

    // Whole-item Portion Control recipe (existing, food-oriented).
    if (portionControlOn && menuItem.portionControl?.enabled) {
      // Empty applicableFor = no restriction configured yet, so the recipe applies to every order
      // type — matches how this field was purely informational until this feature became its
      // first actual consumer; an unset filter should not silently block consumption.
      const applicableFor = menuItem.portionControl.applicableFor || [];
      if (!applicableFor.length || applicableFor.includes(order.orderType)) {
        for (const ingredient of menuItem.portionControl.ingredients || []) {
          const consumedQty = roundQty(grossQtyRequired(ingredient) * qty);
          if (consumedQty <= 0) continue;
          rows.push({
            type: "consumption",
            itemName: ingredient.name,
            unit: ingredient.unit || "",
            quantity: consumedQty,
            date: new Date(),
            fromLocation: section,
            mealPeriod,
            chef,
            createdBy: req.user?._id || null,
            sourceOrder: order._id,
            sourceItemId: sentItem.itemId || "",
            auto: true,
          });
        }
      }
    }

    // Rate Option stock link (Bar Module) — only the ONE tier actually sold.
    const rateLabel = String(sentItem.rateLabel || "").trim();
    if (rateOptionStockOn && rateLabel && (menuItem.rateOptions || []).length) {
      const option = menuItem.rateOptions.find((r) => r.category?.name === rateLabel);
      const stockItem = option?.stockItem;
      const consumeQty = Number(option?.consumeQty) || 0;
      if (stockItem?.name && consumeQty > 0) {
        const consumedQty = roundQty(consumeQty * qty);
        if (consumedQty > 0) {
          rows.push({
            type: "consumption",
            itemName: stockItem.name,
            unit: stockItem.unit || "",
            quantity: consumedQty,
            date: new Date(),
            fromLocation: section,
            mealPeriod,
            chef,
            createdBy: req.user?._id || null,
            sourceOrder: order._id,
            sourceItemId: sentItem.itemId || "",
            auto: true,
          });
        }
      }
    }
  }

  if (!rows.length) return;
  try {
    await RestaurantStockMovement.insertMany(rows);
  } catch (err) {
    // Inventory bookkeeping must never block the kitchen from getting its ticket — log and move on.
    console.error("[autoPortionConsumption] Failed to record auto consumption:", err.message);
  }
}

// Voids every still-active auto-consumption row tied to one order (whole-order cancel/delete), or
// just the rows tied to one specific order item (Single Item Cancel) when itemId is given.
async function voidAutoConsumption(orderId, itemId) {
  if (!orderId) return;
  const filter = { sourceOrder: orderId, auto: true, active: true, type: "consumption" };
  if (itemId) filter.sourceItemId = String(itemId);
  try {
    await RestaurantStockMovement.updateMany(filter, { $set: { active: false } });
  } catch (err) {
    console.error("[autoPortionConsumption] Failed to void auto consumption:", err.message);
  }
}

module.exports = { recordAutoConsumption, voidAutoConsumption, expandComboSales };
