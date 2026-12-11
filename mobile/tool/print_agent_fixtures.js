// Runs the WEBSITE's own print code on the samples in test/fixtures/print_agent_blocks.json, so the
// phone's receipt (lib/core/print) is always compared with what the website really sends to the Print
// Agent. See .claude/rules/print-agent.md.
//
//   node tool/print_agent_fixtures.js          report samples whose web output differs from the file
//   node tool/print_agent_fixtures.js --write  rewrite the blocks (and the BOT samples) from the web
//
// Needs jsdom, which is not a project dependency:  npm i jsdom  in any folder, then set
// NODE_PATH=<that folder>/node_modules. esbuild comes from client/node_modules.
/* eslint-disable */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const mobile = path.resolve(__dirname, '..');
const client = path.resolve(mobile, '../client');
const fixtureFile = path.join(mobile, 'test/fixtures/print_agent_blocks.json');
const { JSDOM } = require('jsdom');
const esbuild = createRequire(path.join(client, 'package.json'))('esbuild');

async function loadWeb() {
  const out = await esbuild.build({
    stdin: {
      contents: `
        export { buildReceiptDoc, withAbsoluteLogo } from './views/restaurant/tables/utils';
        export { htmlToBlocks } from './views/restaurant/printing/htmlBlocks';
        export { planReceipts } from './views/restaurant/printing/printPlan';`,
      resolveDir: path.join(client, 'src'),
      loader: 'js'
    },
    bundle: true,
    write: false,
    metafile: true,
    absWorkingDir: client,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    logLevel: 'error',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env': '{"BASE_URL":"/"}' }
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, createRequire(path.join(client, 'package.json')));
  return { ...module.exports, sources: Object.keys(out.metafile.inputs).filter((f) => /^src\/views\/restaurant\/(tables|printing)\//.test(f)) };
}

// What the website's screens add to a receipt before printing it (BillReceiptDialog.jsx): the
// company's print switches and the QR codes. The phone reads these from `restaurant` itself.
function webConfig(web, sample) {
  const R = sample.restaurant;
  const c = sample.config;
  const kot = c.receiptType === 'kot' || c.receiptType === 'latest-kot';
  const upi = String(R.paymentUpiId || '').trim();
  const link = String(R.reviewQrLink || '').trim();
  const payQr = !!R.paymentQrEnabled && !!upi && !c.isPaid && !kot && !c.whiteBill && c.receiptType !== 'estimate';
  const reviewLink = !!R.reviewQrLinkEnabled && !!link && !!c.isPaid;
  const upiString = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(R.name || 'Restaurant')}&am=${Number(c.grandTotalRounded || 0).toFixed(2)}&cu=INR`;
  const restaurant = web.withAbsoluteLogo(R);
  const image = 'data:image/png;base64,x';
  return {
    kotShortNameEnabled: !!R.kotShortNameEnabled,
    hideHsnOnBillEnabled: !!R.hideHsnOnBillEnabled,
    paymentQrEnabled: !!R.paymentQrEnabled,
    paymentQrDataUri: payQr ? image : '',
    paymentQrData: payQr ? upiString : '',
    reviewQrEnabled: !!R.reviewQrEnabled,
    reviewQrImage: restaurant.reviewQrImage || '',
    reviewQrLinkEnabled: !!R.reviewQrLinkEnabled,
    reviewQrLinkDataUri: reviewLink ? image : '',
    reviewQrLinkData: reviewLink ? link : '',
    ...c,
    restaurant
  };
}

const BOT_ITEMS = [
  { name: 'Kingfisher Premium', quantity: 2, price: 0, lineTotal: 0, shortName: 'KF' },
  { name: 'Fresh Lime Soda', quantity: 1, price: 0, lineTotal: 0, note: 'less sugar' }
];

// Numbered KOT / BOT slips (Tenant.botEnabled), added from the samples the file already has.
function botSamples(receipts) {
  const plain = receipts.find((c) => c.name === 'kitchen ticket with station and short names');
  const compact = receipts.find((c) => c.name === 'compact KOT');
  const make = (base, name, extra) => ({ name, restaurant: base.restaurant, config: { ...base.config, ...extra } });
  return [
    make(plain, 'BOT slip with its number', { ticketKind: 'BOT', ticketNo: 'BOT-0007', items: BOT_ITEMS }),
    make(plain, 'numbered KOT slip', { ticketKind: 'KOT', ticketNo: 'KOT-0012' }),
    make(compact, 'compact BOT slip', { ticketKind: 'BOT', ticketNo: 'BOT-0007', items: BOT_ITEMS }),
    make(compact, 'compact numbered KOT', { ticketKind: 'KOT', ticketNo: 'KOT-0012' })
  ];
}

// Bar-only bill: the same bills without the company heading and "Powered by".
function plainBarSamples(receipts) {
  const priced = (c) => !c.config.whiteBill && !c.config.compactKot && !String(c.config.receiptType || 'bill').includes('kot') && c.config.receiptType !== 'order-copy';
  const picks = [
    ['plain bar bill', receipts.find((c) => priced(c) && !c.config.isPaid && !c.config.sectionBill)],
    ['plain bar bill, paid', receipts.find((c) => priced(c) && c.config.isPaid && !c.config.sectionBill)],
    ['plain bar bill, section layout', receipts.find((c) => priced(c) && c.config.sectionBill)]
  ];
  return picks
    .filter(([, base]) => base)
    .map(([name, base]) => ({ name, restaurant: { ...base.restaurant, plainBarBillEnabled: true }, config: { ...base.config, billPart: 'bar' } }));
}

// A bar ticket's printer: bar printer, else the KOT one; its own station wins over both.
function botPlans() {
  const counter = (assignments) => ({
    id: 'c1',
    name: 'Counter',
    paired: true,
    online: true,
    printers: ['p1', 'p2', 'p3'].map((id) => ({ printerId: id, name: id })),
    assignments
  });
  const config = { receiptType: 'kot', ticketKind: 'BOT', tableName: 'T3', items: [{ name: 'Beer', quantity: 2, price: 0, lineTotal: 0 }] };
  return [
    ['a BOT goes to the bar printer', { receipt: 'p1', kot: 'p2', bot: 'p3', stations: {} }],
    ['a BOT with no bar printer follows the KOT printer', { receipt: 'p1', kot: 'p2', bot: '', stations: {} }],
    ['a BOT set to do not print', { receipt: 'p1', kot: 'p2', bot: 'off', stations: {} }],
    ['a BOT goes to the bar printer though KOT is not set', { receipt: 'p1', kot: '', bot: 'p3', stations: {} }]
  ].map(([name, assignments]) => ({ name, counter: counter(assignments), stations: [], config }));
}

// FNV-1a of a file with Unix line ends; test/print_agent_blocks_test.dart computes the same.
function fingerprint(file) {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}

async function main() {
  const write = process.argv.includes('--write');
  const fixture = JSON.parse(fs.readFileSync(fixtureFile, 'utf8'));
  const dom = new JSDOM('<!doctype html><body></body>', { url: fixture.server });
  Object.assign(global, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, localStorage: dom.window.localStorage });
  const web = await loadWeb();
  const names = new Set(fixture.receipts.map((c) => c.name));
  for (const sample of botSamples(fixture.receipts)) if (!names.has(sample.name)) fixture.receipts.push({ ...sample, blocks: [] });
  for (const sample of plainBarSamples(fixture.receipts)) if (!names.has(sample.name)) fixture.receipts.push({ ...sample, blocks: [] });
  const planNames = new Set(fixture.plans.map((c) => c.name));
  for (const sample of botPlans()) if (!planNames.has(sample.name)) fixture.plans.push({ ...sample, jobs: [], leftover: [], skipped: [] });

  // The compact KOT carries the time it was printed.
  const same = (a, b) => JSON.stringify(a).replace(/\d\d\/\d\d\/\d\d \d\d:\d\d/g, '<now>') === JSON.stringify(b).replace(/\d\d\/\d\d\/\d\d \d\d:\d\d/g, '<now>');
  const sorted = (blocks) => blocks.map((b) => Object.fromEntries(Object.entries(b).sort()));
  const changed = [];

  for (const sample of fixture.receipts) {
    const html = await web.buildReceiptDoc(webConfig(web, sample));
    const blocks = JSON.parse(JSON.stringify(web.htmlToBlocks(html)));
    if (!same(sorted(blocks), sorted(sample.blocks))) {
      changed.push({ name: sample.name, file: sample.blocks, web: blocks });
      if (write) sample.blocks = blocks;
    }
  }

  const names2 = (config) => config.items.map((item) => item.name);
  for (const sample of fixture.plans) {
    const plan = web.planReceipts([sample.config], sample.counter, sample.stations) || { jobs: [], browser: [sample.config], skipped: [] };
    const result = {
      jobs: plan.jobs.map((j) => ({ use: j.use, printerId: j.printerId, title: j.title, stationName: j.config.stationName || '', items: names2(j.config) })),
      leftover: plan.browser.map(names2),
      skipped: plan.skipped
    };
    if (!same(result, { jobs: sample.jobs, leftover: sample.leftover, skipped: sample.skipped })) {
      changed.push({ name: `plan: ${sample.name}` });
      if (write) Object.assign(sample, result);
    }
  }

  console.log(`${fixture.receipts.length} receipts, ${fixture.plans.length} printer plans, ${changed.length} differ from the website`);
  for (const c of changed) {
    console.log(`- ${c.name}`);
    if (c.web && c.file.length && !write) {
      const a = new Set(sorted(c.file).map((b) => JSON.stringify(b)));
      const b = new Set(sorted(c.web).map((x) => JSON.stringify(x)));
      for (const line of [...a].filter((x) => !b.has(x)).slice(0, 4)) console.log(`    file: ${line.slice(0, 200)}`);
      for (const line of [...b].filter((x) => !a.has(x)).slice(0, 4)) console.log(`    web : ${line.slice(0, 200)}`);
    }
  }
  const webSources = Object.fromEntries(web.sources.sort().map((f) => [`client/${f}`, fingerprint(path.join(client, f))]));
  if (write) fixture.webSources = webSources;
  if (write) fs.writeFileSync(fixtureFile, JSON.stringify(fixture, null, 1) + '\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
