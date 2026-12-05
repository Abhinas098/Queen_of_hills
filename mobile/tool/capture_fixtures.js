#!/usr/bin/env node
// Re-captures the REAL server responses the contract tests parse (test/fixtures/*.json).
//
//   API_URL=http://localhost:5000 CAPTURE_LOGIN=<phone-or-email> CAPTURE_PASSWORD=<password> \
//     node tool/capture_fixtures.js
//
// READ-ONLY: it only issues GET requests (plus the login POST). Use a NON-production tenant that
// already holds a little data (a few menu items/tables, one running dine-in order with a KOT, one
// settled bill, one item cancellation and one whole-order cancellation) — the tests assert on those.
// Credentials come from the environment only; nothing is stored. Needs Node 18+ (global fetch).
const fs = require("fs");
const path = require("path");

const API = (process.env.API_URL || "http://localhost:5000").replace(/\/$/, "") + "/api/v1";
const LOGIN = process.env.CAPTURE_LOGIN;
const PASSWORD = process.env.CAPTURE_PASSWORD;
if (!LOGIN || !PASSWORD) {
  console.error("Set CAPTURE_LOGIN and CAPTURE_PASSWORD (a non-production super admin).");
  process.exit(1);
}
const OUT = path.join(__dirname, "..", "test", "fixtures");
fs.mkdirSync(OUT, { recursive: true });

let token = "";
const get = async (p) => {
  const r = await fetch(API + p, { headers: { Authorization: "Bearer " + token } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const save = (name, value) => fs.writeFileSync(path.join(OUT, name + ".json"), JSON.stringify(value, null, 1));

(async () => {
  const lr = await fetch(API + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contactValue: LOGIN, password: PASSWORD, isMobile: true }),
  });
  const login = await lr.json();
  if (!login.token) throw new Error("login failed: " + (login.message || lr.status));
  token = login.token;
  save("login_user", login.data); // never the token

  const day = new Date().toISOString().slice(0, 10);
  const q = `dateFrom=${day}&dateTo=${day}`;
  // name -> [path, keep]   keep: "data" = body.data array/object, "all" = whole envelope
  const jobs = {
    auth_me: ["/auth/me", "data"],
    menu: ["/menu", "data"], tables: ["/tables", "data"], staff: ["/staff", "data"],
    orders: ["/orders?active=true", "data"], orders_all: ["/orders", "data"], kitchen: ["/kitchen", "data"],
    stations: ["/menu/stations", "data"], rate_categories: ["/menu/rate-categories", "data"],
    billing_register: [`/reports/billing-register?${q}`, "data"], pos_transactions: ["/pos/transactions", "data"],
    dashboard_summary: [`/reports/dashboard-summary?${q}`, "data"], pos_summary: ["/pos/summary", "data"],
    kot_register_active: [`/reports/kot-register?${q}`, "data"],
    kot_register_cancelled: [`/reports/kot-register?${q}&status=cancelled`, "data"],
    daily_sales: [`/reports/daily-sales?${q}`, "all"], category_sale: [`/reports/category-sale?${q}`, "all"],
    waiter: [`/reports/waiter-report?${q}`, "all"], cashier: [`/reports/cashier-report?${q}`, "all"],
    nc: [`/reports/nc-report?${q}`, "all"], void_bills: [`/reports/void-bill-report?${q}`, "all"],
    kot_register: [`/reports/kot-register?${q}`, "all"], repeat: [`/reports/repeat-customer-report?${q}`, "all"],
    deleted: [`/reports/deleted-bills-report?${q}&module=restaurant`, "all"],
  };
  for (const [name, [p, keep]] of Object.entries(jobs)) {
    const { status, body } = await get(p);
    if (status !== 200) { console.log(`SKIP ${name} (${status}: ${body && body.message})`); continue; }
    save(name, keep === "all" ? body : body.data);
    console.log("saved", name);
  }
  console.log("Cashier fixtures (login_cashier / me_cashier) must be captured by logging in as a non-admin user.");
})().catch((e) => { console.error(e.message); process.exit(1); });
