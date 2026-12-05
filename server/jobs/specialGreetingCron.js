// Sends birthday and anniversary WhatsApp greetings. Runs every minute; for each property with the
// feature on, it sends once its chosen time (IST) has come, so a restart later the same day catches
// up. Each customer is tried at most once a day and gets each occasion at most once a year.
const cron = require("node-cron");
const { getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { OCCASIONS } = require("../utils/specialOffer");
const { dueGreetings, messageValues, fillMessage, DEFAULT_MESSAGES } = require("../utils/greetingRules");
const { sendGreeting } = require("../utils/greetingSend");
const { getTenantWhatsappApiKey } = require("../utils/whatsappService");

const istClock = (now = new Date()) => {
  const iso = new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString();
  return { today: iso.slice(0, 10), time: iso.slice(11, 16) };
};

const propertyName = (tenant) => tenant.printConfig?.name || tenant.name || "Our restaurant";

// The models are the property's own. `send` can be replaced in a test.
async function sendDueGreetings({ tenant, conn, now, send = sendGreeting }) {
  const Setting = conn.model("SpecialOfferSettings");
  const Customer = conn.model("SpecialCustomers");
  const settings = await Setting.findOne().lean();
  const { today, time } = istClock(now);
  if (!settings?.whatsapp?.enabled || time < settings.whatsapp.time) return 0;

  const apiKey = await getTenantWhatsappApiKey(conn);
  if (!apiKey) return 0;

  const due = dueGreetings(await Customer.find({ whatsappOptIn: true }).lean(), settings, today);
  let sent = 0;
  for (const { customer, occasion, year, offer, rule, occasionDate } of due) {
    const path = `greetings.${occasion}`;
    // Claimed before sending, so two runs cannot send the same greeting.
    const claimed = await Customer.findOneAndUpdate(
      { _id: customer._id, [`${path}.year`]: { $ne: year }, [`${path}.triedOn`]: { $ne: today } },
      { $set: { [`${path}.triedOn`]: today } }
    );
    if (!claimed) continue;

    const values = messageValues({ name: customer.name, property: propertyName(tenant), offer, rule, occasionDate });
    try {
      await send({
        apiKey,
        phone: customer.phone,
        occasion,
        values,
        message: fillMessage(settings.whatsapp[`${occasion}Message`] || DEFAULT_MESSAGES[occasion], values),
      });
      await Customer.updateOne({ _id: customer._id }, { $set: { [`${path}.year`]: year }, $unset: { [`${path}.error`]: 1 } });
      sent += 1;
    } catch (error) {
      await Customer.updateOne({ _id: customer._id }, { $set: { [`${path}.error`]: String(error.message).slice(0, 200) } });
      console.error(`[Greetings] ${tenant.tenantId}: ${OCCASIONS[occasion]} message failed: ${error.message}`);
    }
  }
  return sent;
}

let running = false;

function startSpecialGreetingCron() {
  cron.schedule("* * * * *", async () => {
    // A slow run must not overlap the next one.
    if (running) return;
    running = true;
    try {
      const tenants = await getTenantModel().find({ active: true, birthdayOfferEnabled: true }).lean();
      for (const tenant of tenants) {
        try {
          await sendDueGreetings({ tenant, conn: await getTenantDB(tenant) });
        } catch (error) {
          console.error(`[Greetings] ${tenant.tenantId}: ${error.message}`);
        }
      }
    } catch (error) {
      console.error(`[Greetings] Could not read the properties: ${error.message}`);
    } finally {
      running = false;
    }
  });
}

module.exports = { startSpecialGreetingCron, sendDueGreetings, istClock };
