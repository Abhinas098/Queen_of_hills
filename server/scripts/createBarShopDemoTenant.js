// One-time provisioning (2026-11-20, agent.md) — creates the demo "Bar Shop" tenant requested
// for the new Bar Shop module (brain.md §17) and seeds a handful of dummy bar menu items so the
// POS has something to click through immediately.
//
//   node server/scripts/createBarShopDemoTenant.js
//
// Deliberately hardcodes this one tenant's config rather than taking CLI args — this is a
// one-off demo account, not a reusable provisioning tool (that's provisionClient.js itself,
// driven by the Super Admin UI for real clients). Safe to re-run: provisionClient() already
// throws/rolls back on a duplicate tenantId/domain, and the menu-item seed below skips any item
// whose slug already exists instead of duplicating it.
//
// GST/VAT: both explicitly OFF per the client's request (West Bengal — no VAT either).
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const mongoose = require("mongoose");
const { provisionClient } = require("../admin/provisionClient");
const { getTenantModel, connectAdminDB } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const MenuItem = require("../models/MenuItem");

const TENANT_ID = "barshopdemo";
const DOMAIN = "barshopdemo.tallyaddons.in";

const DEMO_MENU_ITEMS = [
  { name: "Kingfisher Strong 650ml", slug: "kingfisher-strong-650ml", category: "beer", categoryLabel: "Beer", subCategory: "Beer", price: 220 },
  { name: "Tuborg 650ml", slug: "tuborg-650ml", category: "beer", categoryLabel: "Beer", subCategory: "Beer", price: 200 },
  { name: "Black Dog 30 ml", slug: "black-dog-30ml", category: "whisky", categoryLabel: "Whisky", subCategory: "Whisky", price: 150 },
  { name: "Royal Stag 30 ml", slug: "royal-stag-30ml", category: "whisky", categoryLabel: "Whisky", subCategory: "Whisky", price: 90 },
  { name: "Old Monk 30 ml", slug: "old-monk-30ml", category: "rum", categoryLabel: "Rum", subCategory: "Rum", price: 80 },
  { name: "Soda", slug: "soda-bar-demo", category: "mixer", categoryLabel: "Mixer", subCategory: "Mixer", price: 40 },
];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();

  let tenant = await Tenant.findOne({ tenantId: TENANT_ID });

  if (!tenant) {
    tenant = await provisionClient({
      tenantId: TENANT_ID,
      name: "Bar Shop Demo",
      domain: DOMAIN,
      plan: "bar-shop",
      contact: { email: "barshop@gmail.com", phone: "", address: "" },
      branding: {},
      printConfig: { name: "Bar Shop Demo" },
      defaultUser: {
        name: "Bar Shop Admin",
        email: "barshop@gmail.com",
        phone: "9999900001",
        password: "Bar123@",
        role: "super-admin",
      },
      // Explicitly off — West Bengal, no GST, no VAT either, per client request.
      gstRegistered: false,
      vatRegistered: false,
    });
    console.log(`[BarShopDemo] ✓ Tenant "${TENANT_ID}" provisioned.`);
  } else {
    console.log(`[BarShopDemo] Tenant "${TENANT_ID}" already exists — skipping provisioning, only seeding menu items.`);
  }

  const tenantConn = await getTenantDB(tenant);
  let MenuItemModel;
  try {
    MenuItemModel = tenantConn.model("MenuItems");
  } catch {
    MenuItemModel = tenantConn.model("MenuItems", MenuItem.schema);
  }

  for (const item of DEMO_MENU_ITEMS) {
    const existing = await MenuItemModel.findOne({ slug: item.slug });
    if (existing) {
      console.log(`[BarShopDemo] Menu item "${item.name}" already exists — skipped.`);
      continue;
    }
    await MenuItemModel.create(item);
    console.log(`[BarShopDemo] ✓ Added menu item: ${item.name} (₹${item.price})`);
  }

  console.log(`\n[BarShopDemo] ─────────────────────────────`);
  console.log(`[BarShopDemo]  Tenant   : ${TENANT_ID}`);
  console.log(`[BarShopDemo]  Login    : barshop@gmail.com / Bar123@`);
  console.log(`[BarShopDemo]  GST/VAT  : both off`);
  console.log(`[BarShopDemo] ─────────────────────────────\n`);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("[BarShopDemo] Fatal error:", err);
  process.exit(1);
});
