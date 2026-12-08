// Decides which printer gets what. Pure, so it can run inside the click that asked for the print.
//
// KOT: items are split by their Print Station (category → station → printer), one ticket per station.
// Everything else (bill, estimate, receipt) goes whole to the counter's receipt printer.
// Whatever has no printer is left to the browser print dialog, as before.

const idOf = (value) => String(value?._id || value?.id || value || '');

export const isKotConfig = (config) => config?.receiptType === 'kot' || config?.receiptType === 'latest-kot';

const printerOn = (counter, printerId) => (counter.printers || []).find((p) => p.printerId === printerId) || null;

// A kitchen ticket's printer: the station's own, else the one for other items.
// Returns { printer } | { off: true } | { browser: true }.
// A BOT (drinks) with no station of its own goes to the bar printer (assignments.bot), then to the KOT one.
export function kitchenTarget(counter, stationId, kind = '') {
  const assignments = counter.assignments || {};
  const own = stationId ? assignments.stations?.[stationId] : '';
  if (own === 'off') return { off: true };
  if (own && printerOn(counter, own)) return { printer: printerOn(counter, own) };
  const fallback = kind === 'BOT' && assignments.bot ? assignments.bot : assignments.kot;
  if (fallback === 'off') return { off: true };
  const other = fallback ? printerOn(counter, fallback) : null;
  return other ? { printer: other } : { browser: true };
}

// [{ stationId, stationName, items }] in the order the stations first appear.
export function groupByStation(items = [], stations = []) {
  const groups = new Map();
  for (const item of items) {
    const stationId = idOf(item.kotStation);
    if (!groups.has(stationId)) {
      const known = stations.find((s) => s.id === stationId);
      groups.set(stationId, { stationId, stationName: stationId ? known?.name || item.kotStation?.name || '' : '', items: [] });
    }
    groups.get(stationId).items.push(item);
  }
  return [...groups.values()];
}

const emptyPlan = () => ({ jobs: [], browser: [], skipped: [] });

function planKot(config, counter, stations, plan) {
  // stationItems: the same ticket with each combo part under its own station (comboKot.js).
  const groups = groupByStation(config.stationItems || config.items, stations);
  const toBrowser = new Set();
  const jobs = [];
  const skipped = [];
  for (const group of groups) {
    const target = kitchenTarget(counter, group.stationId, config.ticketKind);
    if (target.off) skipped.push(group.stationName || 'Other items');
    else if (target.browser) toBrowser.add(group.stationId);
    else {
      const label = group.stationName || (groups.length > 1 ? 'Other items' : '');
      jobs.push({
        use: 'kot',
        printerId: target.printer.printerId,
        title: [config.ticketKind || 'KOT', label, config.tableName].filter(Boolean).join(' · '),
        config: { ...config, items: group.items, stationItems: undefined, stationName: label }
      });
    }
  }
  plan.jobs.push(...jobs);
  plan.skipped.push(...skipped);
  if (!toBrowser.size) return;
  // Nothing goes to the agent: print the ticket exactly as it always was.
  if (!jobs.length && !skipped.length) plan.browser.push(config);
  else {
    const left = (config.stationItems || config.items || []).filter((item) => toBrowser.has(idOf(item.kotStation)));
    plan.browser.push({ ...config, items: left, stationItems: undefined });
  }
}

/**
 * @returns {null | { jobs, browser, skipped }} null = nothing for the agent, print in the browser as usual.
 */
export function planReceipts(configs, counter, stations = []) {
  if (!counter?.online) return null;
  const plan = emptyPlan();
  for (const config of configs) {
    if (isKotConfig(config)) {
      planKot(config, counter, stations, plan);
      continue;
    }
    const printer = printerOn(counter, counter.assignments?.receipt);
    if (!printer) plan.browser.push(config);
    else {
      plan.jobs.push({
        use: 'receipt',
        printerId: printer.printerId,
        title: [
          config.isPaid ? 'Receipt' : config.receiptType === 'estimate' ? 'Estimate' : config.receiptType === 'order-copy' ? 'Order copy' : 'Bill',
          config.receiptLabel,
          config.tableName
        ]
          .filter(Boolean)
          .join(' · '),
        config
      });
    }
  }
  return plan.jobs.length || plan.skipped.length ? plan : null;
}

// A cancel or transfer slip goes where the item's own ticket went. `stationId` may be empty.
export function planSlip(counter, stationId) {
  if (!counter?.online) return { browser: true };
  return kitchenTarget(counter, idOf(stationId));
}
