#!/usr/bin/env node
/**
 * ServeOps translations: one master list for the website and the phone app.
 *
 *   i18n/translations/*.tsv   "English | Hindi | Bengali", one line per text (# starts a comment)
 *
 * Commands (run from the repo root):
 *   node i18n/build.js            validate the .tsv files and write the dictionaries:
 *                                   client/src/i18n/locales/{hi,bn}.json
 *                                   mobile/assets/i18n/{hi,bn}.json
 *   node i18n/build.js check      validate only; exit 1 on any problem
 *   i18n/keep-english.txt     texts that stay English on purpose (codes such as KOT, GST, UPI; brand names)
 *
 *   node i18n/build.js todo [N] [out.txt]
 *                                 list texts found in the code (web + phone) that have no translation
 *                                 yet, most important screens first (login, sidebar, settings, restaurant)
 *
 * English is the key and the fallback: a text with no line here is shown in English.
 * A key may hold {0}, {1}… (or {name}) placeholders; a translation must not add new ones, and may drop one only when it
 * carries an English plural ending ("{0} item{1}" with {1} = "s").
 */
const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..');
const dir = path.join(__dirname, 'translations');
const LANGS = ['hi', 'bn'];
const OUT = [path.join(repo, 'client/src/i18n/locales'), path.join(repo, 'mobile/assets/i18n')];

const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');

function readAll() {
  const rows = new Map();
  const problems = [];
  if (!fs.existsSync(dir)) return { rows, problems };
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.tsv')).sort()) {
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!line.trim() || line.startsWith('#')) return;
      // "English | Hindi | Bengali"; a line with tabs is split on tabs instead (for English text containing " | ").
      const cols = line.includes('\t') ? line.split('\t') : line.split(' | ');
      const where = `${f}:${i + 1}`;
      if (cols.length !== 3) {
        problems.push(`${where} needs 3 columns (English, Hindi, Bengali), has ${cols.length}`);
        return;
      }
      const [en, hi, bn] = cols.map(collapse);
      if (!en || !hi || !bn) {
        problems.push(`${where} has an empty column`);
        return;
      }
      for (const [lang, v] of [['hi', hi], ['bn', bn]]) {
        // A translation may drop a placeholder (an English plural ending such as {1} = "s"), never add one.
        const enSlots = new Set(en.match(/\{\w+\}/g) || []);
        const extra = (v.match(/\{\w+\}/g) || []).filter((x) => !enSlots.has(x));
        if (extra.length) problems.push(`${where} ${lang} has placeholders not in English: ${extra.join(', ')}`);
      }
      if (rows.has(en) && (rows.get(en).hi !== hi || rows.get(en).bn !== bn)) {
        problems.push(`${where} "${en}" is translated differently in ${rows.get(en).where}`);
      }
      rows.set(en, { hi, bn, where });
    });
  }
  return { rows, problems };
}

function build(write) {
  const { rows, problems } = readAll();
  problems.forEach((p) => console.error(`! ${p}`));
  if (!write) {
    console.log(`${rows.size} texts, ${problems.length} problem(s)`);
    process.exit(problems.length ? 1 : 0);
  }
  for (const lang of LANGS) {
    const dict = {};
    [...rows.keys()].sort().forEach((en) => (dict[en] = rows.get(en)[lang]));
    const json = JSON.stringify(dict, null, 1) + '\n';
    for (const o of OUT) {
      fs.mkdirSync(o, { recursive: true });
      fs.writeFileSync(path.join(o, `${lang}.json`), json);
    }
  }
  console.log(`wrote ${rows.size} texts x ${LANGS.length} languages to ${OUT.map((o) => path.relative(repo, o)).join(' and ')}`);
  if (problems.length) process.exitCode = 1;
}

async function todo(limit, outFile) {
  const { rows } = readAll();
  const { pathToFileURL } = require('url');
  const web = await import(pathToFileURL(path.join(repo, 'client/scripts/i18n/extract.mjs')).href);
  const mob = require(path.join(repo, 'mobile/tool/i18n_extract.js'));
  const prio = (file) => {
    if (/views\/pages|layout\/|menu-items|ui-component|components\/|Settings|AccessControl|Staff|PrintStations/.test(file)) return 0;
    if (/views\/restaurant\/(tables|Dashboard|POS|TakeAway|Order|Kitchen|Menu|Table|kitchen|orders|components)/.test(file)) return 1;
    if (/features\/(auth|settings|profile|more|dashboard|tables|orders|kitchen|takeaway|menu)/.test(file)) return 1;
    if (/views\/restaurant/.test(file)) return 2;
    if (/^lib\//.test(file)) return 3;
    return 4;
  };
  const all = new Map();
  for (const [k, fs_] of web.extract().found) all.set(k, Math.min(...[...fs_].map(prio)));
  for (const [k, fs_] of mob.extract().found) all.set(k, Math.min(all.get(k) ?? 9, ...[...fs_].map(prio)));
  const keepFile = path.join(__dirname, 'keep-english.txt');
  const keep = new Set(
    fs.existsSync(keepFile)
      ? fs
          .readFileSync(keepFile, 'utf8')
          .split(/\r?\n/)
          .map(collapse)
          .filter((l) => l && !l.startsWith('# '))
      : []
  );
  const missing = [...all.entries()].filter(([k]) => !rows.has(k) && !keep.has(k)).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  console.error(`${all.size} texts in code, ${rows.size} translated, ${missing.length} to do`);
  const list = missing.slice(0, limit || missing.length).map(([k]) => k);
  if (outFile) fs.writeFileSync(outFile, list.join('\n') + '\n');
  else console.log(list.join('\n'));
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'check') build(false);
else if (cmd === 'todo') todo(Number(a) || 0, b);
else build(true);
