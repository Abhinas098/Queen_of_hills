#!/usr/bin/env node
/**
 * i18n string extractor (web).
 *
 * Parses JS/JSX source with @babel/parser and collects every piece of user-visible English text:
 *   - JSX text children                       <Button>Save</Button>
 *   - UI-text JSX attributes                  label="Name"  title={cond ? 'A' : 'B'}
 *   - UI-text object properties               { headerName: 'Bill No' }  { label: 'Dine In' }
 *   - messages passed to snackbar / toast / Error helpers
 *   - template literals in those places       `${n} items`  ->  "{0} items"   (a pattern)
 *
 * Usage (from client/):
 *   node scripts/i18n/extract.mjs                       report coverage for the default scope
 *   node scripts/i18n/extract.mjs --missing             list strings with no Hindi or Bengali entry
 *   node scripts/i18n/extract.mjs --write-missing out.json   write missing strings to a file
 *   node scripts/i18n/extract.mjs --scope src/views/hotel    use another folder (repeatable)
 *
 * The dictionaries live in src/i18n/locales/{hi,bn}.json. English is the key, so English needs no file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..', '..');

// Default scope: login, layout, sidebar, settings and the whole restaurant module.
const DEFAULT_SCOPE = [
  'src/layout',
  'src/menu-items',
  'src/ui-component',
  'src/components',
  'src/views/pages',
  'src/views/restaurant',
  'src/views/masters',
  'src/views/reports',
  'src/views/sync',
  'src/i18n/extraStrings.js'
];

const PRINT_ONLY = [/ReceiptHtml\.js$/, /^htmlBlocks\.js$/, /^printPlan\.js$/, /^agentPrint\.js$/, /^receiptHeader\.js$/, /^receiptLogo\.js$/, /PrintHtml\.js$/, /^printHtml/, /^LegalPage\.jsx$/];

const TEXT_ATTRS = new Set([
  'label', 'title', 'placeholder', 'helperText', 'subheader', 'subtitle', 'subTitle', 'caption', 'tooltip',
  'primary', 'secondary', 'emptyText', 'emptyMessage', 'aria-label', 'message', 'description', 'confirmText',
  'cancelText', 'confirmLabel', 'cancelLabel', 'text', 'heading', 'header', 'noOptionsText', 'loadingText',
  'hint', 'note', 'okText', 'actionLabel', 'buttonText', 'submitLabel', 'saveLabel', 'labelRowsPerPage',
  'empty', 'sub', 'desc', 'chip', 'badge', 'unit', 'suffix', 'prefixText', 'infoText', 'warning', 'detail',
  'name', 'value', 'children', 'content', 'body', 'line', 'status', 'tag'
]);
// Attributes that may hold either visible text or an internal value; only accept clear sentences.
const LOOSE_ATTRS = new Set(['name', 'value', 'status', 'tag']);

const TEXT_KEYS = new Set([
  'label', 'title', 'headerName', 'subtitle', 'subTitle', 'caption', 'description', 'desc', 'message', 'msg',
  'text', 'placeholder', 'helperText', 'tooltip', 'header', 'heading', 'emptyText', 'hint', 'help', 'helper',
  'short', 'shortLabel', 'longLabel', 'chip', 'badge', 'note', 'sub', 'subLabel', 'confirm', 'confirmText',
  'body', 'detail', 'details', 'info', 'warning', 'error', 'success', 'empty', 'emptyLabel', 'action',
  'actionLabel', 'button', 'buttonLabel', 'unitLabel', 'groupLabel', 'sectionTitle', 'question', 'answer',
  'reason', 'what', 'why', 'how', 'tip', 'line1', 'line2', 'primary', 'secondary', 'display', 'displayName',
  'singular', 'plural', 'noun', 'verb', 'name', 'status', 'statusLabel', 'legend', 'prompt', 'summary', 'blurb'
]);
const LOOSE_KEYS = new Set(['name', 'status', 'display', 'noun', 'verb', 'singular', 'plural', 'action', 'error', 'success', 'info', 'warning', 'button', 'empty']);

const MESSAGE_CALLEES = new Set([
  'enqueueSnackbar', 'showSnackbar', 'openSnackbar', 'snack', 'notify', 'toast', 'setError', 'setErr',
  'setMessage', 'setMsg', 'setSuccess', 'setInfo', 'setWarning', 'setNotice', 'setStatusText', 'showError',
  'showSuccess', 'showMessage', 'showToast', 'alert', 'confirm', 'Error', 'setSnack', 'setSnackbar', 'setToast',
  'notifySuccess', 'notifyError', 'say', 'fail', 'warn', 'setHelper', 'setFormError', 'setFieldError',
  'setSubmitError', 'setSaveError', 'setLoadError', 'setPrintError', 'setLoadingText', 'setTitle', 'setLabel',
  'success', 'error', 'info', 'warning', 't'
]);

const SKIP_ATTRS = new Set([
  'className', 'sx', 'style', 'variant', 'color', 'size', 'type', 'id', 'key', 'href', 'to', 'src', 'alt',
  'component', 'align', 'direction', 'justifyContent', 'alignItems', 'fontSize', 'fontWeight', 'textAlign',
  'icon', 'role', 'autoComplete', 'inputMode', 'edge', 'anchor', 'position', 'orientation', 'severity',
  'data-testid', 'format', 'views', 'openTo', 'target', 'rel', 'method', 'mode', 'fieldName', 'field', 'path'
]);

function looksLikeText(s, loose = false) {
  if (typeof s !== 'string') return false;
  const v = s.replace(/\s+/g, ' ').trim();
  if (!v || v.length > 400) return false;
  if (!/[A-Za-z]/.test(v)) return false;
  if (/<\/?[a-z][^>]*>/i.test(v) || /^[a-z-]+\s*:\s*[^;]+;/.test(v)) return false; // print HTML / inline CSS
  if (/^(https?:|mailto:|tel:|data:|\/|\.\/|#[0-9a-f]{3,8}$|rgba?\(|var\(|calc\()/i.test(v)) return false;
  if (/^[a-z0-9]+([_./:-][a-z0-9]+)+$/i.test(v) && !/\s/.test(v) && !/^[A-Z][a-z]+(-[A-Z][a-z]+)*$/.test(v)) return false; // keys, paths, slugs
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(v)) return false; // camelCase identifiers
  if (/^\d+(\.\d+)?(px|rem|em|%|vh|vw|ms|s)$/.test(v)) return false;
  if (/^(\d+(px)? ){1,3}\d+(px)?$/.test(v)) return false;
  if (/^[A-Z0-9_]{2,}$/.test(v) && v.length > 6) return false; // CONSTANTS
  if (/^(solid|dashed|none|auto|inherit|flex|block|grid|center|left|right|top|bottom|row|column|absolute|relative|fixed|sticky|hidden|visible|pointer|nowrap|wrap|bold|normal|italic|uppercase|lowercase|capitalize|small|medium|large|outlined|contained|text|filled|standard|primary|secondary|error|warning|info|success|inherit|default|dense|true|false|null|undefined|asc|desc|ltr|rtl)$/i.test(v)) return false;
  if (/\b\d+px\b/.test(v) && !/\s[a-z]{3,}\s/i.test(v.replace(/\d+px/g, ''))) return false; // css shorthands
  if (/^(GET|POST|PUT|PATCH|DELETE)$/.test(v)) return false;
  if (/^[\w-]+\.(jsx?|tsx?|png|jpe?g|svg|json|css|pdf|xlsx|csv)$/i.test(v)) return false;
  if (/^[a-z_]+$/.test(v) && loose) return false; // lowercase single word used as a value
  if (loose && !/\s/.test(v) && !/^[A-Z]/.test(v)) return false;
  return true;
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function templateToPattern(node) {
  // `${a} items for ${b}`  ->  "{0} items for {1}"
  let out = '';
  node.quasis.forEach((q, i) => {
    out += q.value.cooked ?? q.value.raw;
    if (i < node.expressions.length) out += `{${i}}`;
  });
  return norm(out);
}

function walk(dir, files) {
  const full = path.resolve(clientRoot, dir);
  if (!fs.existsSync(full)) return;
  const st = fs.statSync(full);
  if (st.isFile()) {
    files.push(full);
    return;
  }
  for (const e of fs.readdirSync(full, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.includes(' copy') || e.name === 'locales') continue;
    // Print builders produce the bill/KOT sent to printers, which stays in English.
    if (PRINT_ONLY.some((re) => re.test(e.name))) continue;
    const p = path.join(full, e.name);
    if (e.isDirectory()) walk(path.relative(clientRoot, p), files);
    else if (/\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) files.push(p);
  }
}

export function extract(scope = DEFAULT_SCOPE) {
  const files = [];
  scope.forEach((d) => walk(d, files));
  const found = new Map(); // text -> Set(files)
  const add = (text, file, loose = false) => {
    if (!looksLikeText(text, loose)) return;
    const v = norm(text);
    if (!found.has(v)) found.set(v, new Set());
    found.get(v).add(path.relative(clientRoot, file).replace(/\\/g, '/'));
  };

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    let ast;
    try {
      ast = parse(src, { sourceType: 'module', plugins: ['jsx', 'classProperties', 'optionalChaining', 'dynamicImport'], errorRecovery: true });
    } catch (e) {
      console.error(`! parse failed ${file}: ${e.message}`);
      continue;
    }

    // Collect strings reachable from an expression (through ternaries, logical ops, arrays, template literals).
    const collectExpr = (node, loose, depth = 0) => {
      if (!node || depth > 6) return;
      switch (node.type) {
        case 'StringLiteral':
          add(node.value, file, loose);
          break;
        case 'TemplateLiteral':
          if (node.expressions.length === 0) add(node.quasis.map((q) => q.value.cooked).join(''), file, loose);
          else {
            const p = templateToPattern(node);
            if (/[A-Za-z]{2,}/.test(p.replace(/\{\d+\}/g, ''))) add(p, file, false);
            node.expressions.forEach((e) => collectExpr(e, loose, depth + 1));
          }
          break;
        case 'ConditionalExpression':
          collectExpr(node.consequent, loose, depth + 1);
          collectExpr(node.alternate, loose, depth + 1);
          break;
        case 'LogicalExpression':
          collectExpr(node.left, true, depth + 1);
          collectExpr(node.right, loose, depth + 1);
          break;
        case 'BinaryExpression':
          if (node.operator === '+') {
            collectExpr(node.left, loose, depth + 1);
            collectExpr(node.right, loose, depth + 1);
          }
          break;
        case 'ArrayExpression':
          node.elements.forEach((e) => collectExpr(e, loose, depth + 1));
          break;
        case 'JSXExpressionContainer':
          collectExpr(node.expression, loose, depth + 1);
          break;
        case 'CallExpression':
          // t('x') or String(x)
          node.arguments.forEach((a) => (a.type === 'StringLiteral' || a.type === 'TemplateLiteral') && collectExpr(a, loose, depth + 1));
          break;
        default:
          break;
      }
    };

    const visit = (node, parent) => {
      if (!node || typeof node.type !== 'string') return;
      switch (node.type) {
        case 'JSXText':
          add(node.value, file);
          break;
        case 'JSXExpressionContainer':
          if (parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment')) collectExpr(node.expression, false);
          break;
        case 'JSXAttribute': {
          const name = node.name?.name;
          if (typeof name === 'string' && !SKIP_ATTRS.has(name) && TEXT_ATTRS.has(name) && node.value) {
            collectExpr(node.value, LOOSE_ATTRS.has(name));
          }
          break;
        }
        case 'ObjectProperty': {
          const k = node.key?.name ?? node.key?.value;
          if (typeof k === 'string' && TEXT_KEYS.has(k)) collectExpr(node.value, LOOSE_KEYS.has(k));
          break;
        }
        case 'CallExpression':
        case 'NewExpression': {
          const c = node.callee;
          const cname = c?.type === 'Identifier' ? c.name : c?.type === 'MemberExpression' ? c.property?.name : null;
          if (cname && MESSAGE_CALLEES.has(cname) && node.arguments[0]) collectExpr(node.arguments[0], false);
          break;
        }
        case 'ReturnStatement':
          // helpers like statusLabel(s) { switch... return 'Ready to serve' }
          if (node.argument && (node.argument.type === 'StringLiteral' || node.argument.type === 'TemplateLiteral' || node.argument.type === 'ConditionalExpression'))
            collectExpr(node.argument, true);
          break;
        default:
          break;
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key === 'leadingComments' || key === 'trailingComments') continue;
        const child = node[key];
        if (Array.isArray(child)) child.forEach((c) => c && typeof c.type === 'string' && visit(c, node));
        else if (child && typeof child.type === 'string') visit(child, node);
      }
    };
    visit(ast.program, null);
  }
  return { files, found };
}

function loadDict(lang) {
  const p = path.resolve(clientRoot, 'src/i18n/locales', `${lang}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const scope = [];
  for (let i = 0; i < args.length; i++) if (args[i] === '--scope') scope.push(args[++i]);
  const { files, found } = extract(scope.length ? scope : DEFAULT_SCOPE);
  const hi = loadDict('hi');
  const bn = loadDict('bn');
  const missing = [...found.keys()].filter((k) => !hi[k] || !bn[k]).sort();
  console.log(`files scanned: ${files.length}`);
  console.log(`unique strings: ${found.size}`);
  console.log(`missing hi or bn: ${missing.length}`);
  if (args.includes('--missing')) missing.forEach((m) => console.log(`  ${JSON.stringify(m)}  <- ${[...found.get(m)][0]}`));
  const wi = args.indexOf('--write-missing');
  if (wi >= 0) {
    fs.writeFileSync(args[wi + 1], JSON.stringify(missing, null, 1));
    console.log(`written ${args[wi + 1]}`);
  }
  if (args.includes('--all')) {
    const wa = args[args.indexOf('--all') + 1];
    const obj = {};
    [...found.keys()].sort().forEach((k) => (obj[k] = [...found.get(k)]));
    fs.writeFileSync(wa, JSON.stringify(obj, null, 1));
  }
}
