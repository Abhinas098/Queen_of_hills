// Which waiters look after which tables (RestaurantTable.assignedWaiters), and so who is alerted.
//
// The rule, used by the guest-request lists and the phone pushes alike:
//  - a table with no waiter, or whose waiters are all off duty, alerts everyone;
//  - otherwise only its waiters are alerted, until the request has waited ESCALATE_MS, then all waiters;
//  - managers, cashiers and every other role always see everything.
// A company that assigns nobody therefore behaves exactly as before.
const StaffMember = require("../models/StaffMember");
const RestaurantTable = require("../models/RestaurantTable");
const { ROLES, normalizeRole } = require("./roles");

const ESCALATE_MS = 2 * 60 * 1000;

const clean = (value) => String(value || "").trim();
const isWaiterRole = (role) => normalizeRole(role) === ROLES.WAITER;

// A login and a staff record are the same person by phone number or employee code (staffController).
const isSamePerson = (staff, user) =>
  Boolean(
    (clean(user?.phone) && clean(staff.phoneNumber) === clean(user.phone)) ||
      (clean(user?.empId) && clean(staff.employeeCode).toUpperCase() === clean(user.empId).toUpperCase())
  );

// `conn` is for work that runs after the request (delayed pushes); requests use the tenant models.
const models = (conn) =>
  conn
    ? { Staff: conn.model("StaffMembers"), Table: conn.model("RestaurantTables") }
    : { Staff: StaffMember, Table: RestaurantTable };

async function activeWaiters(conn) {
  const staff = await models(conn).Staff.find({ active: true }).select("name role phoneNumber employeeCode status avatar").lean();
  return staff.filter((entry) => isWaiterRole(entry.role)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Only ids of active waiters, so a table can never point at anyone else. */
async function sanitizeWaiterIds(value) {
  if (!Array.isArray(value) || !value.length) return [];
  const wanted = new Set(value.map((entry) => String(entry?._id || entry?.id || entry)));
  return (await activeWaiters()).filter((waiter) => wanted.has(String(waiter._id))).map((waiter) => waiter._id);
}

/** tableId -> the assigned waiters who are on duty. A table with none is left out. */
async function onDutyByTable(tableIds, conn) {
  const ids = [...new Set(tableIds.filter(Boolean).map(String))];
  const result = new Map();
  if (!ids.length) return result;
  const tables = await models(conn).Table.find({ _id: { $in: ids }, "assignedWaiters.0": { $exists: true } })
    .select("assignedWaiters")
    .lean();
  if (!tables.length) return result;
  const byId = new Map((await activeWaiters(conn)).map((waiter) => [String(waiter._id), waiter]));
  for (const table of tables) {
    const onDuty = table.assignedWaiters.map((id) => byId.get(String(id))).filter((waiter) => waiter && waiter.status !== "off-duty");
    if (onDuty.length) result.set(String(table._id), onDuty);
  }
  return result;
}

/** The guest requests this login should be alerted about. `?all=1` lists everything (the QR Orders page). */
async function requestsForUser(req, rows) {
  if (!rows.length || !isWaiterRole(req.user?.role) || req.query?.all === "1") return rows;
  const plan = await onDutyByTable(rows.map((row) => row.table));
  const overdue = (row) => Date.now() - new Date(row.createdAt).getTime() >= ESCALATE_MS;
  return rows.filter((row) => {
    const waiters = plan.get(String(row.table));
    return !waiters || overdue(row) || waiters.some((waiter) => isSamePerson(waiter, req.user));
  });
}

/** For a push about a table: null means everyone who may see it, else a test each user must pass. */
async function pushAudience(doc, conn) {
  if (Date.now() - new Date(doc.createdAt || Date.now()).getTime() >= ESCALATE_MS) return null;
  const waiters = (await onDutyByTable([doc.table], conn)).get(String(doc.table));
  if (!waiters) return null;
  return (user) => !isWaiterRole(user.role) || waiters.some((waiter) => isSamePerson(waiter, user));
}

module.exports = {
  ESCALATE_MS,
  isWaiterRole,
  isSamePerson,
  activeWaiters,
  sanitizeWaiterIds,
  onDutyByTable,
  requestsForUser,
  pushAudience,
};
