// Generic booking-channel sync engine (2026-09-20) — polls every enabled external booking feed
// (WBTDCL today, STAAH or others later — see server/utils/bookingChannelProviders/) for every
// tenant that has it configured, and upserts the results into that tenant's own HotelBooking
// collection as `status: "reservation"` docs, which Future Booking Report already surfaces with no
// changes of its own. Mirrors server/utils/cloudSync.js's setInterval + in-progress guard pattern,
// but fans out across every tenant/channel instead of syncing one fixed cloud target.
const { getTenantModel, getChannelSyncCursorModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { getProvider } = require("./bookingChannelProviders");

// Safety cap — if a tenant's feed has a large backlog (e.g. first-ever sync), walk forward at most
// this many pages in one run rather than looping indefinitely; the next scheduled tick continues
// from wherever the cursor was left, since it's persisted after every page.
const MAX_PAGES_PER_RUN = 20;

async function upsertBooking(HotelBookingModel, normalized) {
  const filter = { "externalRef.channel": normalized.channel, "externalRef.id": normalized.externalId };
  const existing = await HotelBookingModel.findOne(filter);
  const now = new Date();

  if (!existing) {
    if (!normalized.arrivalDate || !normalized.departureDate) {
      throw new Error(`Booking ${normalized.externalId}: missing a parseable arrival/departure date — skipped, needs manual review`);
    }
    await HotelBookingModel.create({
      mode: "reservation",
      status: normalized.isCancellation ? "cancelled" : "reservation",
      guestName: normalized.guestName,
      phone: normalized.phone,
      email: normalized.email,
      address: normalized.address,
      gender: normalized.gender,
      idType: normalized.idType,
      idNumber: normalized.idNumber,
      arrivalDate: normalized.arrivalDate,
      departureDate: normalized.departureDate,
      nights: normalized.nights,
      pax: normalized.pax,
      roomCount: normalized.roomCount || 1,
      additionalGuests: normalized.additionalGuests || [],
      resId: normalized.displayRef || normalized.externalId,
      bookedVia: normalized.channel.toUpperCase(),
      advanceAmount: normalized.advanceAmount || 0,
      billingInstructions: normalized.billingInstructionsNote || "",
      ...(normalized.isCancellation && {
        cancelledAt: now,
        cancelRemark: `Reported cancelled by ${normalized.channel.toUpperCase()} sync`,
      }),
      externalRef: { channel: normalized.channel, id: normalized.externalId, syncedAt: now, raw: normalized.raw },
      editLog: [{ at: now, by: `${normalized.channel.toUpperCase()} Sync`, source: "system", summary: `Created from ${normalized.channel.toUpperCase()} booking feed (${normalized.externalId})` }],
    });
    return "created";
  }

  // Existing reservation — refresh only identity/stay/status fields sourced from the channel.
  // Deliberately leaves room/ratePeriods/billDraft/specialInstructions untouched once a booking
  // exists, so a re-poll never clobbers whatever staff have already assigned/edited locally
  // (agent.md §8 spirit — this sync doesn't own that operational state, so it must not overwrite it).
  const update = {
    "externalRef.syncedAt": now,
    "externalRef.raw": normalized.raw,
  };
  if (normalized.displayRef || normalized.externalId) update.resId = normalized.displayRef || normalized.externalId;
  if (normalized.guestName) update.guestName = normalized.guestName;
  if (normalized.phone) update.phone = normalized.phone;
  if (normalized.email) update.email = normalized.email;
  if (normalized.gender) update.gender = normalized.gender;
  if (normalized.idType) update.idType = normalized.idType;
  if (normalized.idNumber) update.idNumber = normalized.idNumber;
  if (normalized.pax) update.pax = normalized.pax;
  if (normalized.roomCount) update.roomCount = normalized.roomCount;
  if (normalized.arrivalDate) update.arrivalDate = normalized.arrivalDate;
  if (normalized.departureDate) update.departureDate = normalized.departureDate;
  if (normalized.nights) update.nights = normalized.nights;
  update.billingInstructions = normalized.billingInstructionsNote || "";
  // Clear the WBTDCL sync note that was incorrectly stored in specialInstructions (guest-facing field)
  if (existing.specialInstructions && existing.specialInstructions.startsWith("WBTDCL booking ")) {
    update.specialInstructions = "";
  }
  if (normalized.isCancellation && existing.status !== "cancelled") {
    update.status = "cancelled";
    update.cancelledAt = now;
    update.cancelRemark = `Reported cancelled by ${normalized.channel.toUpperCase()} sync`;
  }

  await HotelBookingModel.updateOne(
    { _id: existing._id },
    {
      $set: update,
      $push: { editLog: { at: now, by: `${normalized.channel.toUpperCase()} Sync`, source: "system", summary: `Updated from ${normalized.channel.toUpperCase()} booking feed (${normalized.externalId})` } },
    }
  );
  return "updated";
}

// Runs one sync cycle (up to MAX_PAGES_PER_RUN pages) for a single tenant+channel. Exported
// directly for the manual "Sync Now" endpoint used to test a single tenant on demand.
async function runChannelSyncForTenant(tenant, channelConfig) {
  const CursorModel = getChannelSyncCursorModel();
  const provider = getProvider(channelConfig.channel);

  let cursorDoc = await CursorModel.findOne({ tenantId: tenant.tenantId, channel: channelConfig.channel });
  if (!cursorDoc) {
    cursorDoc = await CursorModel.create({ tenantId: tenant.tenantId, channel: channelConfig.channel, cursor: null });
  }

  const conn = await getTenantDB(tenant);
  const HotelBookingModel = conn.model("HotelBookings");
  const credentials = { apiKey: channelConfig.apiKey, baseUrl: channelConfig.baseUrl, propertyId: channelConfig.propertyId };

  const totals = { created: 0, updated: 0, skipped: 0, pages: 0 };
  let cursor = cursorDoc.cursor;

  try {
    for (let i = 0; i < MAX_PAGES_PER_RUN; i++) {
      const result = await provider.poll(credentials, cursor);
      totals.pages++;

      for (const booking of result.bookings) {
        try {
          const outcome = await upsertBooking(HotelBookingModel, booking);
          totals[outcome]++;
        } catch (err) {
          totals.skipped++;
          console.error(`[BookingChannelSync] ${tenant.tenantId}/${channelConfig.channel}: ${err.message}`);
        }
      }

      cursor = result.nextCursor;
      // Persist after every page (not just at the end) — the SOP requires a durable cursor and
      // this way a crash mid-backlog only re-walks the one page in flight, never restarts at 0.
      cursorDoc.cursor = cursor;
      await cursorDoc.save();

      if (result.caughtUp || result.bookings.length === 0) break;
    }

    cursorDoc.lastPolledAt = new Date();
    cursorDoc.lastStatus = "success";
    cursorDoc.lastError = "";
    cursorDoc.lastBookingCount = totals.created + totals.updated;
    await cursorDoc.save();
  } catch (err) {
    cursorDoc.lastPolledAt = new Date();
    cursorDoc.lastStatus = "error";
    cursorDoc.lastError = err.message;
    await cursorDoc.save();
    throw err;
  }

  return totals;
}

// Manual trigger for a single tenant — used by the Super Admin "Sync Now" endpoint and by
// server/scripts/testWbtdclSync.js. Looks the tenant + channel config up itself so callers only
// need tenantId/channel strings.
async function runNow(tenantId, channel) {
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: String(tenantId).toLowerCase().trim() }).lean();
  if (!tenant) throw new Error(`Tenant "${tenantId}" not found`);

  const channelConfig = (tenant.bookingChannels || []).find((c) => c.channel === channel);
  if (!channelConfig) throw new Error(`Tenant "${tenantId}" has no "${channel}" booking channel configured`);
  if (!channelConfig.enabled) throw new Error(`Tenant "${tenantId}"'s "${channel}" booking channel is not enabled`);

  return runChannelSyncForTenant(tenant, channelConfig);
}

// Sweeps every tenant with at least one enabled booking channel. One tenant's failure is caught
// and logged, never stops the sweep for the rest — same isolation principle as agent.md §6's
// "module isolation" check: one tenant's misconfigured feed must not affect any other tenant.
async function runAllTenants() {
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({ active: true, "bookingChannels.enabled": true }).lean();

  const results = [];
  for (const tenant of tenants) {
    for (const channelConfig of tenant.bookingChannels || []) {
      if (!channelConfig.enabled) continue;
      try {
        const totals = await runChannelSyncForTenant(tenant, channelConfig);
        results.push({ tenantId: tenant.tenantId, channel: channelConfig.channel, ...totals });
      } catch (err) {
        console.error(`[BookingChannelSync] ${tenant.tenantId}/${channelConfig.channel} failed:`, err.message);
        results.push({ tenantId: tenant.tenantId, channel: channelConfig.channel, error: err.message });
      }
    }
  }
  return results;
}

let syncInProgress = false;
let schedulerHandle = null;

// Source-side booking data changes on a ~15 minute cadence per the WBTDCL SOP — polling more
// often than that has no benefit. Overridable via env for testing.
function getIntervalMs() {
  const minutes = Number(process.env.BOOKING_CHANNEL_SYNC_INTERVAL_MINUTES) || 15;
  return minutes * 60 * 1000;
}

function startScheduler() {
  if (schedulerHandle) return;

  let lastTick = 0;
  schedulerHandle = setInterval(async () => {
    const intervalMs = getIntervalMs();
    if (Date.now() - lastTick < intervalMs) return;
    lastTick = Date.now();

    if (syncInProgress) return;
    syncInProgress = true;
    try {
      await runAllTenants();
    } catch (err) {
      console.error("[BookingChannelSync] Scheduled sweep failed:", err.message);
    } finally {
      syncInProgress = false;
    }
  }, 60 * 1000);
}

module.exports = { runNow, runAllTenants, runChannelSyncForTenant, startScheduler };
