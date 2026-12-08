// Direct printing for online orders: no preview, straight to the printers chosen for the order's
// restaurant ID (Print Stations → Online order printing). Needs the Print Agent; whatever cannot go
// to it is offered as "Print in browser", because a window cannot open by itself after a request.
import { fetchKotNumber } from '../../../api/kotNumber';
import { fetchRestaurantData } from '../../../store/slices/restaurant';
import { printAsBrowser, printJobsDirect, withAbsoluteLogo } from '../tables/utils';
import { fetchTicketSlips, isSavedId } from '../tables/ticketPrint';
import { expandCombosForKot, mergeKotLines } from '../tables/comboKot';
import { planReceipts } from '../printing/printPlan';
import { addNotice, connectedCounters, deviceCounter, getPrintState, needsCounterChoice, refreshPrintOverview } from '../printing/printAgentStore';

const idOf = (value) => String(value?._id || value?.id || value || '');
// Text from the platform goes into the receipt's HTML.
const plain = (value) => String(value || '').replace(/[<>]/g, ' ').trim();

export const outletKeyOf = (order) => order?.outletKey || 'other';

export function onlineRuleOf(order) {
  const { enabled, overview } = getPrintState();
  return (enabled && overview?.online?.rules?.[outletKeyOf(order)]) || null;
}

const outletLabelOf = (order) => getPrintState().overview?.online?.outlets?.find((o) => o.key === outletKeyOf(order))?.label || '';

// Whether the Print buttons go straight to the agent for this order instead of opening a preview.
export const isDirectKot = (order) => {
  const rule = onlineRuleOf(order);
  return Boolean(rule && (rule.autoKot || rule.kot || rule.counter));
};
export const isDirectBill = (order) => {
  const rule = onlineRuleOf(order);
  return Boolean(rule && (rule.autoBill || rule.bill || rule.counter));
};

const counterFor = (rule) => connectedCounters().find((c) => c.id === rule?.counter) || deviceCounter();
const printerOn = (counter, printerId) => (counter.printers || []).find((p) => p.printerId === printerId);

function notPrinted(title, message, configs) {
  addNotice({ kind: 'job', title, status: 'failed', message, onBrowser: () => printAsBrowser(configs) });
}

function counterOrNotice(rule, title, configs) {
  const counter = counterFor(rule);
  if (counter) return counter;
  if (needsCounterChoice()) addNotice({ kind: 'choose', title: 'Choose which counter this device prints to', message: '' });
  notPrinted(title, 'No counter to print to. Set it up in Print Stations', configs);
  return null;
}

function sendKot(config, order, rule, requestKey) {
  const title = [config.ticketKind || 'KOT', config.tableName].join(' · ');
  const counter = counterOrNotice(rule, title, [config]);
  if (!counter) return;
  if (rule.kot === 'off') return;
  let plan;
  if (rule.kot && printerOn(counter, rule.kot)) {
    plan = { jobs: [{ use: 'kot', printerId: rule.kot, title, config: { ...config, stationItems: undefined } }], browser: [], skipped: [] };
  } else {
    // By Print Station. Counted as online so the job is queued and reported even if the counter is off.
    plan = planReceipts([config], { ...counter, online: true }, getPrintState().overview?.stations || []);
  }
  if (!plan) {
    notPrinted(title, 'No kitchen printer is chosen in Print Stations', [config]);
    return;
  }
  if (plan.browser.length) notPrinted(title, 'Some items have no printer chosen in Print Stations', plan.browser);
  if (plan.skipped.length) {
    addNotice({ kind: 'info', title: 'Not printed', message: `Set to "Do not print": ${plan.skipped.join(', ')}`, timeout: 6000 });
  }
  printJobsDirect(
    counter.id,
    plan.jobs.map((job, index) => ({ ...job, ...(requestKey ? { requestId: `${requestKey}-${index}` } : {}) }))
  );
}

function sendBill(config, rule, title, { copies = 1, requestKey } = {}) {
  const configs = Array.from({ length: copies }, () => config);
  if (rule.bill === 'off') return;
  const counter = counterOrNotice(rule, title, configs);
  if (!counter) return;
  const printerId = [rule.bill, counter.assignments?.receipt].find((id) => id && printerOn(counter, id));
  if (!printerId) {
    notPrinted(title, 'No bill printer is chosen in Print Stations', configs);
    return;
  }
  printJobsDirect(
    counter.id,
    configs.map((entry, index) => ({
      use: 'receipt',
      printerId,
      title,
      config: entry,
      ...(requestKey ? { requestId: `${requestKey}-${index + 1}` } : {})
    }))
  );
}

async function loadMenu(store) {
  if (!store.getState().restaurant.menuItems?.length) await store.dispatch(fetchRestaurantData());
  return store.getState().restaurant.menuItems || [];
}

const nowStamp = () => {
  const now = new Date();
  return {
    dateStr: now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    timeStr: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  };
};

function orderHead(order, printConfig) {
  const outlet = plain(outletLabelOf(order));
  const orderTypeLabel = order.fulfilment === 'take-away' ? 'TAKE AWAY' : 'DELIVERY';
  return {
    tableName: [plain(order.source), outlet, plain(order.externalId || order.orderNo)].filter(Boolean).join(' '),
    orderNoLabel: `#${order.orderNo}`,
    orderTypeLabel,
    customerName: plain(order.customerName),
    customerPhone: plain(order.customerPhone),
    restaurant: withAbsoluteLogo(printConfig) || undefined,
    ...nowStamp()
  };
}

async function kotConfig(order, { store, printConfig, userName, reprint }) {
  const menuItems = await loadMenu(store);
  const lines = mergeKotLines(
    (order.items || []).map((item) => {
      const itemId = String(item.menuItem?._id || item.menuItem || '');
      const menu = menuItems.find((entry) => idOf(entry) === itemId);
      return {
        itemId,
        name: plain(item.name),
        shortName: menu?.shortName || '',
        kotStation: menu?.kotStation || null,
        quantity: item.quantity,
        note: plain(item.notes)
      };
    })
  );
  const combos = Boolean(printConfig?.comboEnabled);
  const head = orderHead(order, printConfig);
  let compact = {};
  if (printConfig?.compactKotEnabled) {
    let number = '';
    if (printConfig.compactKotDaySerialEnabled) {
      // Without the number the ticket still prints, with the order number: the kitchen is never held up.
      number = await fetchKotNumber({ keys: [order.orderNo], fresh: !reprint }).catch(() => '');
    }
    compact = { compactKot: true, compactKotNo: number || head.orderNoLabel };
  }
  return {
    ...head,
    ...compact,
    receiptType: reprint ? 'latest-kot' : 'kot',
    items: combos ? expandCombosForKot(lines, menuItems) : lines,
    ...(combos && { stationItems: expandCombosForKot(lines, menuItems, { splitByStation: true }) }),
    kotShortNameEnabled: Boolean(printConfig?.kotShortNameEnabled),
    enteredByName: userName || ''
  };
}

// With separate KOT / BOT the food and the drinks each print as their own numbered ticket. If the
// numbers cannot be fetched, one ordinary kitchen ticket prints: the kitchen is never held up.
async function sendKots(order, rule, context, requestKey) {
  const config = await kotConfig(order, context);
  const orderId = String(order.id || order._id || '');
  let slips = [];
  if (context.printConfig?.botEnabled && isSavedId(orderId)) {
    slips = await fetchTicketSlips(config, { orderIds: [orderId] }, { reprint: context.reprint }).catch((error) => {
      console.error('[Print] KOT / BOT not received:', error);
      return [];
    });
  }
  if (!slips.length) sendKot(config, order, rule, requestKey);
  else slips.forEach((slip) => sendKot(slip, order, rule, requestKey && `${requestKey}-${slip.ticketNo.replace(/\//g, '-')}`));
}

const paymentLine = (order) => {
  if (order.paymentMode === 'prepaid') return `Paid via Online [${plain(order.source)}]`;
  return order.paymentMode === 'cod' ? 'Cash on Delivery - Collect' : '';
};

// The copy that goes in the bag at accept. It is not a bill and has no bill number. A line with no
// menu match has no price, so then the copy lists the items without any amounts.
function orderCopyConfig(order, { printConfig, userName }) {
  const priced = !(order.unmatchedItems > 0);
  const amounts = order.copy || { subtotal: order.total, tax: 0, roundOff: 0, total: Math.round(order.total || 0), showTax: false };
  const vat = Boolean(amounts.showTax && !printConfig?.gstRegistered && printConfig?.vatRegistered);
  const gst = Boolean(amounts.showTax && printConfig?.gstRegistered);
  return {
    ...orderHead(order, printConfig),
    receiptType: 'order-copy',
    platformName: plain(order.source),
    platformOrderId: plain(order.externalId),
    outletName: plain(outletLabelOf(order)),
    cashierName: userName || '',
    // A platform order's instructions hold only its outlet label (printed above), not a customer note.
    customerNote: order.platformManaged ? '' : plain(order.instructions),
    taxByPlatform: order.taxByPlatform === true,
    whiteBill: !priced,
    items: (order.items || []).map((item) => ({
      name: plain(item.name),
      quantity: item.quantity,
      price: item.unitPrice || 0,
      lineTotal: (item.unitPrice || 0) * (item.quantity || 1),
      note: plain(item.notes)
    })),
    subtotal: amounts.subtotal,
    gstRegistered: gst,
    taxAmount: gst || vat ? amounts.tax : 0,
    ...(gst && { taxLabel: 'GST' }),
    ...(vat && { taxLabel: 'VAT', vatAmount: amounts.tax }),
    grandTotal: amounts.total - amounts.roundOff,
    grandTotalRounded: amounts.total,
    roundOff: amounts.roundOff,
    orderCopyPayment: paymentLine(order)
  };
}

const fresh = () => refreshPrintOverview().catch(() => {});

function failed(title, error) {
  console.error('[Print] Online order print failed:', error);
  addNotice({ kind: 'job', title, status: 'failed', message: error?.message || 'Could not prepare the print' });
}

/**
 * Straight after Accept: prints what this restaurant ID has set to direct print. Never throws.
 * Resolves true when the KOT was handled here, so the caller opens no preview.
 */
export async function printAcceptedOrder(order, context) {
  if (!getPrintState().enabled) return false;
  await fresh();
  const rule = onlineRuleOf(order);
  if (!rule) return false;
  if (rule.autoKot) {
    try {
      await sendKots(order, rule, { ...context, reprint: false }, `k-${order.id}`);
    } catch (error) {
      failed(`KOT · ${order.orderNo}`, error);
    }
  }
  if (rule.autoBill) {
    try {
      sendBill(orderCopyConfig(order, context), rule, `Order copy · ${order.orderNo}`, {
        copies: rule.billCopies,
        requestKey: `c-${order.id}`
      });
    } catch (error) {
      failed(`Order copy · ${order.orderNo}`, error);
    }
  }
  return rule.autoKot;
}

/** The "Print KOT" button, for an order isDirectKot() says yes to. */
export async function printOrderKot(order, context, { reprint = true } = {}) {
  const rule = onlineRuleOf(order);
  if (!rule) return;
  if (rule.kot === 'off') {
    addNotice({ kind: 'info', title: 'Not printed', message: 'KOT is set to "Do not print" for this restaurant ID', timeout: 6000 });
    return;
  }
  try {
    await sendKots(order, rule, { ...context, reprint });
  } catch (error) {
    failed(`KOT · ${order.orderNo}`, error);
  }
}

/** The real bill. `auto` = printed by itself when the bill is created, so a repeat must not print twice. */
export function printOrderBill(order, billConfig, { auto = false } = {}) {
  const rule = onlineRuleOf(order);
  if (!rule) return;
  if (rule.bill === 'off') {
    if (!auto) addNotice({ kind: 'info', title: 'Not printed', message: 'Bill is set to "Do not print" for this restaurant ID', timeout: 6000 });
    return;
  }
  sendBill(billConfig, rule, `Bill · ${billConfig.receiptLabel || order.orderNo}`, {
    copies: rule.billCopies,
    ...(auto ? { requestKey: `b-${order.id}` } : {})
  });
}
