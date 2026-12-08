#!/usr/bin/env node
/**
 * i18n string extractor (phone app).
 *
 * Collects user-visible English string literals from lib/**.dart. Interpolations become
 * placeholders:  'Table $no is free'  ->  "Table {0} is free".
 *
 * Usage (from mobile/):
 *   node tool/i18n_extract.js                 coverage against assets/i18n/{hi,bn}.json
 *   node tool/i18n_extract.js --missing       list strings with no Hindi or Bengali entry
 *   node tool/i18n_extract.js --all out.json  write every string found
 *
 * The dictionaries are shared with the website: edit i18n/translations/*.tsv and run
 * `node i18n/build.js` from the repository root.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
// print: receipts stay English. legal: terms and privacy stay English (legal meaning).
// Receipt layout stays English; only the print screen and its messages are translated.
const PRINT_LAYOUT = /[\\/]core[\\/]print[\\/](?!print_ui\.dart$|print_service\.dart$)/;
const SKIP_DIRS = [/[\\/]generated[\\/]/, /[\\/]core[\\/]legal[\\/]/];
const SKIP_FILES = [/\.g\.dart$/, /\.freezed\.dart$/, /firebase_options\.dart$/, /xlsx_writer\.dart$/, /legal_doc_screen\.dart$/];

function files(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.some((re) => re.test(p + path.sep))) files(p, out);
    } else if (e.name.endsWith('.dart') && !SKIP_FILES.some((re) => re.test(e.name)) && !PRINT_LAYOUT.test(p)) out.push(p);
  }
  return out;
}

function looksLikeText(v) {
  if (!v || v.length > 400) return false;
  if (!/[A-Za-z]{2,}/.test(v.replace(/\{\d+\}/g, ''))) return false;
  if (/^(https?:|mailto:|tel:|data:|\/|assets\/|package:|dart:)/i.test(v)) return false;
  if (/<\/?[a-z][^>]*>/i.test(v)) return false;
  if (/^[a-z0-9]+([_./:-][a-z0-9{}]+)+$/i.test(v) && !/\s/.test(v)) return false;
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(v)) return false; // camelCase
  if (/^[a-z_]+$/.test(v)) return false; // lowercase keys / values
  if (/^[A-Z0-9_]{2,}$/.test(v) && v.length > 6) return false;
  if (/^[\w-]+\.(dart|png|jpe?g|svg|json|pdf|apk)$/i.test(v)) return false;
  if (/^(yyyy|dd|MM|HH|hh)[-/ :.]/.test(v) || /^[dMyHhmsa ,:/.-]+$/.test(v)) return false; // date formats
  return true;
}

// Very small Dart string-literal scanner: handles '…', "…", adjacent escapes, $x and ${…}; skips r'' and ''' blocks.
function scan(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      const raw = src[i - 1] === 'r';
      if (src.slice(i, i + 3) === c.repeat(3)) {
        const e = src.indexOf(c.repeat(3), i + 3);
        i = e < 0 ? n : e + 3;
        continue;
      }
      const start = i;
      let j = i + 1;
      let text = '';
      let slot = 0;
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\' && !raw) {
          const nx = src[j + 1];
          if (nx === 'u') {
            const m = src.slice(j + 2).match(/^\{([0-9a-fA-F]+)\}|^([0-9a-fA-F]{4})/);
            if (m) {
              text += String.fromCodePoint(parseInt(m[1] || m[2], 16));
              j += 2 + m[0].length;
              continue;
            }
          }
          text += nx === 'n' ? ' ' : nx === 't' ? ' ' : nx;
          j += 2;
          continue;
        }
        if (src[j] === '$' && !raw) {
          if (src[j + 1] === '{') {
            let depth = 1;
            j += 2;
            while (j < n && depth > 0) {
              if (src[j] === '{') depth++;
              else if (src[j] === '}') depth--;
              j++;
            }
          } else {
            j++;
            while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
          }
          text += `{${slot++}}`;
          continue;
        }
        text += src[j];
        j++;
      }
      out.push({ text, start, end: j + 1 });
      i = j + 1;
      continue;
    }
    i++;
  }
  return out;
}

function extract() {
  const found = new Map();
  const list = files(path.join(root, 'lib'));
  for (const f of list) {
    const src = fs.readFileSync(f, 'utf8');
    // Adjacent literals ('one ' 'two') are a single string at run time: join them, renumbering
    // the second part's placeholders after the first part's.
    const joined = [];
    for (const s of scan(src)) {
      const prev = joined[joined.length - 1];
      if (prev && /^\s*$/.test(src.slice(prev.end, s.start))) {
        const offset = (prev.text.match(/\{\d+\}/g) || []).length;
        prev.text += s.text.replace(/\{(\d+)\}/g, (_, n) => `{${Number(n) + offset}}`);
        prev.end = s.end;
      } else joined.push({ ...s });
    }
    for (const s of joined) {
      const lineStart = src.lastIndexOf('\n', s.start) + 1;
      const before = src.slice(lineStart, s.start);
      const after = src.slice(s.end, s.end + 3);
      if (/^\s*(import|export|part|library)\b/.test(before)) continue;
      if (/\[\s*$/.test(before) && /^\s*\]/.test(after)) continue; // map['key']
      if (/^\s*:/.test(after) && !/\?\s*$/.test(before.trimEnd()) && /[{,(]\s*$/.test(before)) continue; // {'key': value}
      if (/\bcase\s*$/.test(before)) continue;
      if (/(==|!=)\s*$/.test(before) || /^\s*(==|!=)/.test(after)) continue;
      if (/(\.get|\.post|\.put|\.patch|\.delete|getString|setString|getBool|setBool|getInt|setInt|Key|ValueKey|debugPrint|print|log|Uri\.parse|RegExp|DateFormat|NumberFormat|startsWith|endsWith|contains|split|replaceAll|containsKey|remove|read|write)\(\s*$/.test(before)) continue;
      const v = s.text.replace(/\s+/g, ' ').trim();
      if (!looksLikeText(v)) continue;
      if (!/\s/.test(v) && !/^[A-Z]/.test(v)) continue;
      if (!found.has(v)) found.set(v, new Set());
      found.get(v).add(path.relative(root, f).replace(/\\/g, '/'));
    }
  }
  return { list, found };
}

module.exports = { extract, scan };

if (require.main === module) {
  const args = process.argv.slice(2);
  const { list, found } = extract();
  const load = (l) => {
    const p = path.join(root, 'assets', 'i18n', `${l}.json`);
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  };
  const hi = load('hi');
  const bn = load('bn');
  const missing = [...found.keys()].filter((k) => !hi[k] || !bn[k]).sort();
  console.log(`files scanned: ${list.length}`);
  console.log(`unique strings: ${found.size}`);
  console.log(`missing hi or bn: ${missing.length}`);
  if (args.includes('--missing')) missing.forEach((m) => console.log(`  ${JSON.stringify(m)}  <- ${[...found.get(m)][0]}`));
  const ai = args.indexOf('--all');
  if (ai >= 0) {
    const obj = {};
    [...found.keys()].sort().forEach((k) => (obj[k] = [...found.get(k)]));
    fs.writeFileSync(args[ai + 1], JSON.stringify(obj, null, 1));
  }
}
