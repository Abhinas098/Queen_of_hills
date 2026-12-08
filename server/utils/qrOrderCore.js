const MenuItem = require("../models/MenuItem");
const Order = require("../models/Order");
const QrSetting = require("../models/QrSetting");
require("../models/ImageAsset");
require("../models/RateCategory");
const ErrorHandler = require("../middlewares/errorHandler");
const { applyHappyHour, isTableHappyHourOff, isTableGraceOn } = require("./happyHourApply");
const { rebalanceOrders } = require("./happyHourBuyGet");
const { batchMenuData, buildTaxedItems } = require("./restaurantBillItems");
const { getCurrentBusinessDate } = require("./businessDate");
const { modifiersFor, modifierNote } = require("./qrModifiers");
const { barCategory } = require("./barBill");

const MAX_LINES = 40;
const MAX_QTY = 50;

// What a customer types ends up on printed bills and slips, which are built as HTML: no tag brackets.
const text = (value, max) => String(value ?? "").replace(/[<>]/g, "").trim().slice(0, max);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ""));

// The order type a waiter's order on this table gets (client: views/restaurant/tables/utils.js).
function tableOrderType(table) {
  if (table.zoneKey) return table.zoneKey;
  const legacyBar = table.isBar === undefined && String(table.area || "").toUpperCase().includes("BAR");
  return table.isBar || legacyBar ? "bar" : "dine-in";
}

async function loadQrSettings() {
  const doc = await QrSetting.findById("qr").lean();
  return doc || new QrSetting({}).toObject();
}

const imageOf = (item) => {
  const images = (item.images || []).filter((image) => image.assetId?.source && image.assetId.status !== "deleted");
  const image = images.find((entry) => entry.isPrimary) || images[0];
  return image?.assetId.source.secureUrl || image?.assetId.source.url || "";
};

/** Menu items a customer may see, by id. */
async function sellableItems(req, settings) {
  const items = await MenuItem.find({ isActive: { $ne: false }, deletedAt: null })
    .sort({ category: 1, sortOrder: 1, name: 1 })
    .populate({ path: "images.assetId", select: "source status" })
    .populate({ path: "rateOptions.category", select: "name active" })
    .lean();
  const hidden = new Set((settings.hiddenCategories || []).map((c) => String(c).toLowerCase()));
  const showLiquor = settings.showLiquor === true;
  const comboOn = req.tenant?.comboEnabled === true;
  const ratesOn = req.tenant?.rateOptionsEnabled === true;

  const byId = new Map();
  for (const item of items) {
    if (hidden.has(String(item.category).toLowerCase())) continue;
    if (item.isLiquor && !showLiquor) continue;
    if (item.isCombo && !comboOn) continue;
    const choices = ratesOn
      ? (item.rateOptions || [])
          .filter((option) => option.category?.name && option.category.active !== false && Number(option.price) > 0)
          .map((option) => ({ label: option.category.name, price: Number(option.price) }))
      : [];
    // With sizes to pick from, the plain price (shown as "Regular") is not offered for a bar item, nor for
    // any item when the company hides it on the staff's rate picker.
    const sizesOnly = choices.length > 0 && (req.tenant?.hideNormalPriceWithRateOptionsEnabled === true || item.isLiquor || barCategory(item.category));
    const price = sizesOnly ? 0 : Number(item.price) || 0;
    if (price <= 0 && !choices.length) continue;
    byId.set(String(item._id), { item, price, choices, available: item.status !== "out-of-stock" });
  }
  return byId;
}

async function publicMenu(req, settings) {
  const byId = await sellableItems(req, settings);
  const categories = new Map();
  const items = [];
  const choicesOf = await modifiersFor(settings);
  for (const [id, { item, price, choices, available }] of byId) {
    if (!categories.has(item.category)) categories.set(item.category, item.categoryLabel || item.category);
    const addOns = (item.addOnItems || [])
      .map((ref) => byId.get(String(ref)))
      .filter((entry) => entry && entry.available && entry.price > 0)
      .map((entry) => ({ id: String(entry.item._id), name: entry.item.name, price: entry.price, veg: entry.item.dietaryType === "veg" }));
    items.push({
      id,
      name: item.name,
      description: item.description || "",
      category: item.category,
      subCategory: item.subCategory || "",
      veg: item.dietaryType === "veg",
      price,
      choices,
      addOns,
      modifiers: choicesOf(item),
      image: imageOf(item),
      prepTime: item.prepTimeLabel || "",
      available,
    });
  }
  return { categories: [...categories].map(([key, label]) => ({ key, label })), items };
}

// Turns what the customer's phone sent into order lines. Names and prices always come from the menu.
async function priceCart(req, rawItems, settings) {
  if (!Array.isArray(rawItems) || !rawItems.length) throw new ErrorHandler("Your cart is empty", 400);
  if (rawItems.length > MAX_LINES) throw new ErrorHandler(`At most ${MAX_LINES} lines in one order`, 400);
  const byId = await sellableItems(req, settings);
  const choicesOf = await modifiersFor(settings);
  const lines = new Map();

  const entryFor = (id) => {
    const entry = isId(id) ? byId.get(String(id)) : null;
    if (!entry) throw new ErrorHandler("An item in your cart is no longer on the menu. Please refresh.", 409);
    if (!entry.available) throw new ErrorHandler(`${entry.item.name} is out of stock`, 409);
    return entry;
  };
  const add = (entry, rateLabel, price, quantity, note) => {
    const key = `${entry.item._id}|${rateLabel}`;
    const line = lines.get(key) || {
      menuItem: entry.item._id,
      name: entry.item.name,
      shortName: entry.item.shortName || "",
      prepTimeLabel: entry.item.prepTimeLabel || "",
      rateLabel,
      quantity: 0,
      unitPrice: price,
      noteList: new Map(),
    };
    line.quantity += quantity;
    if (line.quantity > MAX_QTY) throw new ErrorHandler(`At most ${MAX_QTY} of one item in an order`, 400);
    if (note) line.noteList.set(note, (line.noteList.get(note) || 0) + quantity);
    lines.set(key, line);
  };

  for (const raw of rawItems) {
    const entry = entryFor(raw?.itemId);
    const quantity = Math.floor(Number(raw.quantity));
    if (!(quantity >= 1 && quantity <= MAX_QTY)) throw new ErrorHandler(`Check the quantity of ${entry.item.name}`, 400);

    const rateLabel = text(raw.rateLabel, 40);
    let price = entry.price;
    if (rateLabel) {
      const choice = entry.choices.find((c) => c.label === rateLabel);
      if (!choice) throw new ErrorHandler(`${entry.item.name}: that choice is no longer available`, 409);
      price = choice.price;
    } else if (price <= 0) {
      throw new ErrorHandler(`Please choose a size for ${entry.item.name}`, 400);
    }
    const picked = modifierNote(choicesOf(entry.item), raw.modifiers, entry.item.name, (message) => {
      throw new ErrorHandler(message, 409);
    });
    add(entry, rateLabel, price, quantity, [picked, text(raw.notes, 120)].filter(Boolean).join(", "));

    // An add-on is its own line, so it has its own price, tax, stock and kitchen or bar ticket.
    const allowed = new Set((entry.item.addOnItems || []).map(String));
    for (const addOnId of [...new Set(Array.isArray(raw.addOns) ? raw.addOns.map(String) : [])]) {
      if (!allowed.has(addOnId)) throw new ErrorHandler(`That add-on is not offered with ${entry.item.name}`, 400);
      const addOn = entryFor(addOnId);
      // An item sold only in sizes has no price of its own, so it cannot ride along as an add-on.
      if (addOn.price <= 0) throw new ErrorHandler(`${addOn.item.name} cannot be added as an add-on`, 400);
      add(addOn, "", addOn.price, quantity, `With ${entry.item.name}`);
    }
  }

  // The same dish asked for in different ways stays one line, and its note says how many of each.
  const noteOf = ({ quantity, noteList }) =>
    [...noteList].map(([note, count]) => (count === quantity && noteList.size === 1 ? note : `${count}× ${note}`)).join("; ").slice(0, 200);
  return [...lines.values()].map((line) => {
    const { noteList, ...rest } = line;
    return { ...rest, notes: noteOf(line) };
  });
}

// Lines in the shape orders are saved in.
const asOrderLines = (lines) =>
  lines.map((line) => ({
    menuItem: line.menuItem,
    itemId: String(line.menuItem),
    name: line.name,
    shortName: line.shortName || "",
    prepTimeLabel: line.prepTimeLabel || "",
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    rateLabel: line.rateLabel || "",
    notes: line.notes || "",
  }));

// Amounts for lines that already carry their final prices: the same tax calculation checkout uses.
async function totalsOf(req, items) {
  const live = items.filter((item) => item.status !== "cancelled");
  const sum = (price) => round2(live.reduce((total, item) => total + price(item) * item.quantity, 0));
  const subtotal = sum((item) => Number(item.unitPrice) || 0);
  const regular = sum((item) => Number(item.regularPrice ?? item.unitPrice) || 0);
  const gstRegistered = !!req.tenant?.gstRegistered;
  const vatRegistered = !gstRegistered && !!req.tenant?.vatRegistered;

  const totals = { subtotal, discount: round2(Math.max(0, regular - subtotal)) };
  if ((gstRegistered || vatRegistered) && live.length) {
    const tx = { items: live, subtotal, businessDate: await getCurrentBusinessDate(req.tenant.tenantId) };
    const taxed = buildTaxedItems(tx, await batchMenuData([tx]), { gstRegistered, vatRegistered });
    const add = (key) => round2(taxed.reduce((total, item) => total + (Number(item[key]) || 0), 0));
    totals.cgst = add("cgstAmount");
    totals.sgst = add("sgstAmount");
    totals.vat = add("vatAmount");
    totals.tax = add("taxAmount");
  } else {
    totals.tax = 0;
  }
  totals.total = Math.round(subtotal + totals.tax);
  return totals;
}

/** What a cart would cost if ordered now on this table. */
async function quoteCart(req, table, lines) {
  let items = asOrderLines(lines);
  if (req.tenant?.happyHourEnabled === true) {
    const order = {
      table: table._id,
      orderType: tableOrderType(table),
      isEvent: false,
      happyHourOff: await isTableHappyHourOff(table._id),
      graceOn: await isTableGraceOn(table._id),
    };
    items = await applyHappyHour(req, { items, order });
    if (!order.happyHourOff) items = rebalanceOrders([{ key: "cart", items }])[0].items;
  }
  return { items, totals: await totalsOf(req, items) };
}

/** Everything on the table's open bill, whoever ordered it. */
async function tableBill(req, tableId) {
  const orders = await Order.find({ table: tableId, status: { $nin: ["completed", "cancelled"] } }).sort({ createdAt: 1 }).lean();
  const items = orders.flatMap((order) => order.items).filter((item) => item.status !== "cancelled" && item.quantity > 0);
  if (!items.length) return null;
  const rows = new Map();
  for (const item of items) {
    const key = `${item.name}|${item.rateLabel || ""}|${item.unitPrice}`;
    const row = rows.get(key) || { name: item.name, rateLabel: item.rateLabel || "", unitPrice: item.unitPrice, quantity: 0 };
    row.quantity = Math.round((row.quantity + item.quantity) * 1000) / 1000;
    rows.set(key, row);
  }
  return { items: [...rows.values()], totals: await totalsOf(req, items) };
}

module.exports = { text, isId, tableOrderType, loadQrSettings, publicMenu, priceCart, asOrderLines, quoteCart, tableBill };
