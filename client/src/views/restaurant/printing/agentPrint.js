// Sends a planned print to the Print Agent through our server and follows it. Printing never blocks
// or fails a sale: whatever goes wrong is shown with "Print in browser" beside it.
import { createPrintJobs, fetchPrintJobStatus, retryPrintJob } from '../../../api/printing';
import { htmlToBlocks } from './htmlBlocks';
import { fitLogos } from './logoImage';
import { planReceipts, planSlip } from './printPlan';
import { addNotice, deviceCounter, getPrintState, needsCounterChoice, removeNotice, updateNotice } from './printAgentStore';

const OPEN = ['queued', 'claimed'];
const FAST_POLLS = 20;
const SENT_VISIBLE_MS = 4000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errorText = (error) =>
  error?.message || (typeof error === 'string' && !error.startsWith('<') ? error : 'The server could not be reached');

// Once per print: say why the browser dialog came up although a Print Agent is set up.
function explainBrowserFallback() {
  if (needsCounterChoice())
    addNotice({ kind: 'choose', title: 'Choose which counter this device prints to', message: 'Printed in the browser this time.' });
  else if (deviceCounter() && !deviceCounter().online) {
    addNotice({ kind: 'info', title: `${deviceCounter().name} is offline`, message: 'Printed in the browser instead.', timeout: 6000 });
  }
}

/** Decides now, inside the click. null = print in the browser as usual. */
export function planAgentPrint(configs) {
  const { enabled, overview } = getPrintState();
  if (!enabled) return null;
  const plan = planReceipts(configs, deviceCounter(), overview?.stations || []);
  if (!plan) explainBrowserFallback();
  return plan ? { ...plan, counterId: deviceCounter().id } : null;
}

/** Whether any part of this print will open in the browser. Only looks: shows no notice. */
export function needsBrowserPrint(config) {
  const { enabled, overview } = getPrintState();
  const plan = enabled ? planReceipts([config], deviceCounter(), overview?.stations || []) : null;
  return !plan || plan.browser.length > 0;
}

async function follow(job, noticeId, printInBrowser) {
  let current = job;
  for (let poll = 0; OPEN.includes(current.status) && poll < 60; poll += 1) {
    await sleep(poll < FAST_POLLS ? 1000 : 4000);
    try {
      current = (await fetchPrintJobStatus([job.id]))?.[0] || current;
    } catch {
      // A missed check is not a failed print; ask again.
    }
    updateNotice(noticeId, { status: current.status, message: current.error });
  }
  if (current.status === 'sent') {
    updateNotice(noticeId, { status: 'sent', message: '' });
    setTimeout(() => removeNotice(noticeId), SENT_VISIBLE_MS);
    return;
  }
  updateNotice(noticeId, {
    status: current.status,
    message: current.error,
    onBrowser: printInBrowser,
    onRetry: async () => {
      removeNotice(noticeId);
      try {
        const again = await retryPrintJob(job.id);
        const id = addNotice({ kind: 'job', title: job.title, status: again.status });
        follow(again, id, printInBrowser);
      } catch (error) {
        addNotice({ kind: 'job', title: job.title, status: 'failed', message: errorText(error), onBrowser: printInBrowser });
      }
    }
  });
}

// jobs: [{ use, printerId, title, build: async () => html, printInBrowser }]
async function send(counterId, jobs) {
  const noticeIds = jobs.map((job) => addNotice({ kind: 'job', title: job.title, status: 'queued' }));
  const failAll = (error) =>
    jobs.forEach((job, index) =>
      updateNotice(noticeIds[index], { status: 'failed', message: errorText(error), onBrowser: job.printInBrowser })
    );
  try {
    const payload = [];
    for (const job of jobs) {
      payload.push({
        use: job.use,
        printerId: job.printerId,
        title: job.title,
        blocks: await fitLogos(htmlToBlocks(await job.build())),
        ...(job.requestId ? { requestId: job.requestId } : {})
      });
    }
    const created = await createPrintJobs(counterId, payload);
    created.forEach((job, index) => follow(job, noticeIds[index], jobs[index].printInBrowser));
  } catch (error) {
    console.error('[Print] Could not send to the Print Agent:', error);
    failAll(error);
  }
}

export function runAgentPrint(plan, { buildDoc, printInBrowser }) {
  if (plan.skipped.length) {
    addNotice({ kind: 'info', title: 'Not printed', message: `Set to "Do not print": ${plan.skipped.join(', ')}`, timeout: 6000 });
  }
  if (!plan.jobs.length) return Promise.resolve();
  return send(
    plan.counterId,
    plan.jobs.map((job) => ({ ...job, build: () => buildDoc(job.config), printInBrowser: () => printInBrowser([job.config]) }))
  );
}

/**
 * A cancel or transfer slip. Returns false when the agent does not take it (print in the browser).
 */
export function sendSlip({ stationId, title, html, printInBrowser }) {
  if (!getPrintState().enabled) return false;
  const counter = deviceCounter();
  const target = planSlip(counter, stationId);
  if (target.browser) {
    explainBrowserFallback();
    return false;
  }
  if (target.off) return true;
  send(counter.id, [{ use: 'slip', printerId: target.printer.printerId, title, build: async () => html, printInBrowser }]);
  return true;
}
