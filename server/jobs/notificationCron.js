const cron = require("node-cron");
const mongoose = require("mongoose");
const { getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { deriveEffectiveModules } = require("../middlewares/tenantResolver");
const { companyHasAlert } = require("../utils/notificationAccess");
const { settingsWithDefaults } = require("../controller/notificationController");
const { sendPush } = require("../utils/pushNotifier");

// Read-only sweep: it never touches an Order, KitchenTicket, Reservation or stock row. It only reads
// those collections and writes into the two new notification collections. A 60-second cadence is
// enough for a kitchen/front-desk alert and keeps the work per tenant small.
const MULTI_TENANT = process.env.MULTI_TENANT === "true";
const KDS_LOOKBACK_MS = 5 * 60 * 1000;
const MAX_LOW_STOCK_ALERTS = 20;
const MAX_KDS_TICKETS = 50;

function normName(name) {
  return String(name || "").trim().toLowerCase();
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Same canonical base units as restaurantInventoryLedgerController (§138.8). Kept local on purpose
// so this job needs no change to that controller's exports or its write paths.
const UNIT_TO_BASE = {
  kg: { base: "GM", factor: 1000 },
  gm: { base: "GM", factor: 1 },
  g: { base: "GM", factor: 1 },
  l: { base: "ML", factor: 1000 },
  ltr: { base: "ML", factor: 1000 },
  ml: { base: "ML", factor: 1 },
  pcs: { base: "PCS", factor: 1 },
};

function toBaseUnit(quantity, unit) {
  const key = String(unit || "").trim().toLowerCase();
  const spec = UNIT_TO_BASE[key];
  if (!spec) return { quantity: Number(quantity) || 0, unit: String(unit || "").trim() };
  return { quantity: (Number(quantity) || 0) * spec.factor, unit: spec.base };
}

function resolveStatus(qty, reorderLevel) {
  if (!reorderLevel || reorderLevel <= 0) return null;
  if (qty <= 0) return "critical";
  if (qty <= reorderLevel * 0.3) return "critical";
  if (qty <= reorderLevel) return "low";
  return "adequate";
}

// $setOnInsert + unique `key` makes every alert idempotent — a retry, a restart or a slow sweep
// can never produce a duplicate in the inbox.
async function createIfNew(conn, payload, tenant = null) {
  try {
    const res = await conn.model("Notifications").updateOne(
      { key: payload.key },
      {
        $setOnInsert: {
          key: payload.key,
          type: payload.type,
          title: payload.title,
          body: payload.body || "",
          data: payload.data || {},
        },
      },
      { upsert: true }
    );
    // Only a brand-new alert is pushed to phones (a repeat sweep finds it already there).
    if (res?.upsertedCount > 0) {
      sendPush({ conn, tenant, type: payload.type, title: payload.title, body: payload.body || "", data: payload.data || {}, notificationId: payload.key });
    }
  } catch (err) {
    if (err?.code !== 11000) throw err; // duplicate key on a race is harmless
  }
}

async function checkNewKitchenTickets(conn, tenant) {
  const since = new Date(Date.now() - KDS_LOOKBACK_MS);
  const tickets = await conn
    .model("KitchenTickets")
    .find({ createdAt: { $gte: since } })
    .select("ticketNo tableName tableCode sentByName")
    .sort({ createdAt: -1 })
    .limit(MAX_KDS_TICKETS)
    .lean();

  for (const ticket of tickets) {
    const tableName = String(ticket.tableName || "").trim();
    const tableCode = String(ticket.tableCode || "").trim();
    const table = tableName || tableCode || "Table";
    const ticketNo = String(ticket.ticketNo || "").trim();
    await createIfNew(conn, {
      key: `kds:${String(ticket._id)}`,
      type: "kds",
      title: "New KOT in kitchen",
      body: `${table}${ticketNo ? ` • ${ticketNo}` : ""}`,
      data: {
        ticketId: String(ticket._id),
        ticketNo,
        tableName,
        tableCode,
        sentByName: String(ticket.sentByName || ""),
      },
    }, tenant);
  }
}

async function collectLowStock(conn) {
  const [receiptNotes, movements, masters] = await Promise.all([
    conn
      .model("ReceiptNote")
      .find({ active: true, status: { $ne: "cancelled" } })
      .select("items invoiceDate createdAt")
      .lean(),
    conn
      .model("RestaurantStockMovements")
      .find({ active: true })
      .select("type itemName quantity unit fromLocation toLocation date")
      .lean(),
    conn
      .model("StockItemMasters")
      .find({ active: true })
      .select("name unit reorderLevel")
      .lean(),
  ]);

  const balances = new Map(); // `${item}|${location}` (base units) -> qty
  const display = new Map(); // same key -> { item, location, unit }
  const touch = (itemName, location, delta, unit) => {
    const key = `${normName(itemName)}|${normName(location)}`;
    balances.set(key, round2((balances.get(key) || 0) + delta));
    if (!display.has(key)) display.set(key, { item: String(itemName).trim(), location: String(location).trim(), unit });
  };

  for (const note of receiptNotes) {
    for (const item of note.items || []) {
      const itemName = String(item.itemName || "").trim();
      const location = String(item.location || "").trim();
      if (!itemName || !location) continue;
      const norm = toBaseUnit(item.quantity, item.unit);
      touch(itemName, location, norm.quantity, norm.unit);
    }
  }
  for (const move of movements) {
    const itemName = String(move.itemName || "").trim();
    const norm = toBaseUnit(move.quantity, move.unit);
    if (move.type === "transfer") {
      touch(itemName, String(move.toLocation || ""), norm.quantity, norm.unit);
      touch(itemName, String(move.fromLocation || ""), -norm.quantity, norm.unit);
    } else if (["allotment", "inventory-transfer", "return", "spoilage"].includes(move.type)) {
      touch(itemName, String(move.fromLocation || ""), -norm.quantity, norm.unit);
    }
    // Consumption draws down a kitchen section, not the Store balance — deliberately ignored here,
    // exactly as in computeStoreBalances().
  }

  const out = [];
  for (const master of masters) {
    const threshold = toBaseUnit(master.reorderLevel, master.unit);
    if (!(threshold.quantity > 0)) continue; // 0 = no reorder level configured: feature absent
    const prefix = `${normName(master.name)}|`;
    for (const [key, qty] of balances.entries()) {
      if (!key.startsWith(prefix)) continue;
      const status = resolveStatus(qty, threshold.quantity);
      if (!status || status === "adequate") continue;
      const shown = display.get(key) || {};
      out.push({
        key,
        item: shown.item || String(master.name).trim(),
        location: shown.location || "Store",
        unit: shown.unit || threshold.unit || "",
        qty,
        reorderLevel: threshold.quantity,
        status,
      });
    }
  }
  return out.sort((a, b) => a.qty - b.qty).slice(0, MAX_LOW_STOCK_ALERTS);
}

// Restaurants operate in IST and reservation times are entered in IST, while the VPS clock may be
// UTC. Every date/time here is therefore computed in Asia/Kolkata explicitly, never server-local
// (same rule as utils/businessDate.js).
const IST_OFFSET = "+05:30";
function localDateKey(date) {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
}

async function checkUpcomingReservations(conn, leadMinutes, tenant) {
  const tables = await conn
    .model("RestaurantTables")
    .find({ "reservations.0": { $exists: true } })
    .select("name code reservations")
    .lean();
  const now = new Date();
  const nowMs = now.getTime();
  const windowMs = Math.min(1440, Math.max(0, leadMinutes)) * 60 * 1000;
  const today = localDateKey(now);

  for (const table of tables) {
    for (const res of table.reservations || []) {
      const time = String(res.time || "").trim().slice(0, 5);
      if (!/^\d{1,2}:\d{2}$/.test(time)) continue;
      const [h, m] = time.split(":").map(Number);
      if (h > 23 || m > 59) continue;
      // reserveTable() does not always persist `date`; a reservation entered today without one is
      // treated as today's booking, which is the only meaningful interpretation for the reminder.
      const rawDate = String(res.date || "").trim();
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;
      const due = new Date(`${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00${IST_OFFSET}`);
      const diff = due.getTime() - nowMs;
      if (!Number.isFinite(diff) || diff < 0 || diff > windowMs) continue;

      const tableLabel = String(table.code || table.name || "Table").trim();
      const guest = String(res.name || "Guest").trim();
      const guests = Number(res.guests) > 0 ? ` • ${res.guests} pax` : "";
      const id = String(res._id || `${date}-${time}-${normName(guest)}`);
      await createIfNew(conn, {
        key: `table-reservation:${String(table._id)}:${id}`,
        type: "table-reservation",
        title: "Table reservation coming up",
        body: `${tableLabel} • ${guest} at ${time}${guests}`,
        data: { tableId: String(table._id), reservationId: id, table: tableLabel, guest, time, date },
      }, tenant);
    }
  }
}

async function sweepTenant(tenant, conn, settings) {
  const label = tenant?.tenantId || "default";
  // The single-tenant build has no company record: nothing is hidden there.
  const company = tenant?.dbName ? { ...tenant, modules: deriveEffectiveModules(tenant) } : null;
  const wants = (enabled, type) => enabled && companyHasAlert(type, company);
  const jobs = [
    wants(settings.kdsEnabled, "kds") && ["KDS", checkNewKitchenTickets.bind(null, conn, company)],
    wants(settings.itemReorderEnabled, "item-reorder") && ["Item reorder", checkItemReorder.bind(null, conn, company)],
    wants(settings.tableReservationEnabled, "table-reservation") && [
      "Table reservation",
      checkUpcomingReservations.bind(null, conn, settings.reservationLeadMinutes, company),
    ],
  ].filter(Boolean);

  for (const [name, fn] of jobs) {
    try {
      await fn();
    } catch (err) {
      console.error(`[Notification Cron] ${name} failed for ${label}:`, err.message);
    }
  }
}

async function checkItemReorder(conn, tenant) {
  const rows = await collectLowStock(conn);
  const today = localDateKey(new Date());
  for (const row of rows) {
    const qty = Number(row.qty.toFixed(2));
    const level = Number(row.reorderLevel.toFixed(2));
    await createIfNew(conn, {
      // Once per item/location per day — a persistently low item does not spam every minute.
      key: `item-reorder:${row.key}:${today}`,
      type: "item-reorder",
      title: `${row.status === "critical" ? "Out of stock" : "Low stock"}: ${row.item}`,
      body: `${row.location} • ${qty} ${row.unit} left (reorder at ${level} ${row.unit})`,
      data: {
        item: row.item,
        location: row.location,
        unit: row.unit,
        qty,
        reorderLevel: level,
        status: row.status,
      },
    }, tenant);
  }
}

function startNotificationCron() {
  let running = false;
  cron.schedule("* * * * *", async () => {
    if (running) return;
    running = true;
    try {
      let tenants;
      if (MULTI_TENANT) {
        // The whole record: which alerts a company has depends on its modules and switches.
        tenants = await getTenantModel().find({ active: true }).lean();
      } else {
        // Single-tenant / offline build: everything lives on the default connection.
        tenants = [{ tenantId: "default", dbName: "" }];
      }

      for (const tenant of tenants) {
        try {
          const conn = MULTI_TENANT ? await getTenantDB(tenant) : mongoose.connection;
          const saved = await conn.model("NotificationSettings").findOne().lean();
          const settings = settingsWithDefaults(saved);
          if (!settings.kdsEnabled && !settings.itemReorderEnabled && !settings.tableReservationEnabled) continue;
          await sweepTenant(tenant, conn, settings);
        } catch (err) {
          console.error(`[Notification Cron] Sweep failed for ${tenant?.tenantId || "default"}:`, err.message);
        }
      }
    } catch (err) {
      console.error("[Notification Cron] Failed to fetch tenants:", err.message);
    } finally {
      running = false;
    }
  });
}

module.exports = { startNotificationCron, sweepTenant, collectLowStock, checkUpcomingReservations };
