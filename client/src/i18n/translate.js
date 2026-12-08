/**
 * Core translator shared by the DOM engine (domTranslator.js), the t() helper and React hooks.
 *
 * Dictionaries are flat JSON objects keyed by the English text exactly as the app shows it:
 *   "Save": "सहेजें"
 *   "Table {0} has no order to bill.": "टेबल {0} में बिल करने के लिए कोई ऑर्डर नहीं है।"
 * A key with {0}, {1}… is a pattern: it matches text whose fixed parts are the same, and each
 * placeholder carries the original value across (translated too, when the value is itself a key).
 *
 * Anything not in the dictionary stays English (the fallback). The same rules are ported to
 * mobile/lib/core/i18n/i18n.dart; keep the two in step.
 *
 * The dictionaries are generated from i18n/translations/*.tsv by `node i18n/build.js`; do not edit them by hand.
 */
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, isSupportedLanguage } from './languages';

const loaders = {
  hi: () => import('./locales/hi.json'),
  bn: () => import('./locales/bn.json')
};

let currentLang = DEFAULT_LANGUAGE;
let exact = new Map(); // English -> translation
let lower = new Map(); // english lowercased -> translation (for UPPERCASE / odd-case text)
let patterns = []; // { re, anchor, value, slots, weight, weak }
let cache = new Map();
const listeners = new Set();

const PLACEHOLDER = /\{(\w+)\}/g;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const looksLikeData = (g) => /\d/.test(g) || !/[A-Za-z]/.test(g);

export function compile(dict) {
  exact = new Map();
  lower = new Map();
  patterns = [];
  cache = new Map();
  for (const [key, value] of Object.entries(dict || {})) {
    if (typeof value !== 'string' || !value) continue;
    const k = collapse(key);
    exact.set(k, value);
    if (!lower.has(k.toLowerCase())) lower.set(k.toLowerCase(), value);
    if (!/\{\w+\}/.test(k)) continue;

    const slots = [];
    const literals = k.split(PLACEHOLDER).filter((_, i) => i % 2 === 0);
    const source = k.replace(/\{(\w+)\}|([^{]+|\{)/g, (m, slot, lit) => {
      if (slot !== undefined) {
        slots.push(slot);
        return '(.*?)';
      }
      return escapeRe(lit);
    });
    const anchor = literals.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');
    if (!anchor || !/[A-Za-z]/.test(anchor)) continue; // a bare "{0}" pattern would match everything
    // A pattern with little fixed text ("{0} to {1}", "{0} each") would also match ordinary sentences
    // ("Send to kitchen"), so it is only used when every value it captures looks like data (has a digit
    // or no letters at all), e.g. "5 each", "₹120 to ₹300".
    const letters = literals.join('').replace(/[^A-Za-z]/g, '').length;
    patterns.push({ re: new RegExp('^' + source + '$'), anchor, value, slots, weight: literals.join('').length, weak: letters < 8 });
  }
  // Most specific (longest fixed text) first.
  patterns.sort((a, b) => b.weight - a.weight);
}

function lookupCore(text, depth = 0) {
  if (!text || depth > 3) return null;
  const hit = exact.get(text) ?? lower.get(text.toLowerCase());
  if (hit !== undefined) return hit;

  // Trailing decoration: "Name:"  "Reason *"  "Pending (3)"  "Save…"
  const tail = text.match(/^(.*?[A-Za-z)\]].*?)(\s*(?::|\*|\?|!|\.{1,3}|…|\(\d+\)|-)\s*)$/);
  if (tail) {
    const inner = lookupCore(tail[1].trim(), depth + 1);
    if (inner != null) return inner + tail[2];
  }
  // Leading decoration: "+ Add Item"  "• Paid"  "1. Pick a table"
  const head = text.match(/^((?:[+•·#–—-]|\d+[.)])\s*)(.+)$/);
  if (head) {
    const inner = lookupCore(head[2], depth + 1);
    if (inner != null) return head[1] + inner;
  }

  for (const p of patterns) {
    if (!text.includes(p.anchor)) continue;
    const m = text.match(p.re);
    if (!m) continue;
    if (p.weak && !m.slice(1).every(looksLikeData)) continue;
    return p.value.replace(PLACEHOLDER, (whole, slot) => {
      const i = p.slots.indexOf(slot);
      if (i < 0) return whole;
      const raw = m[i + 1];
      return lookupCore(raw.trim(), depth + 1) ?? raw;
    });
  }
  return null;
}

/** Translate a piece of English text into the current language; returns the input when there is no entry. */
export function translate(input) {
  if (currentLang === DEFAULT_LANGUAGE || typeof input !== 'string' || !/[A-Za-z]/.test(input)) return input;
  const cached = cache.get(input);
  if (cached !== undefined) return cached;
  const m = input.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = collapse(m[2]);
  const hit = lookupCore(core);
  const out = hit == null ? input : m[1] + hit + m[3];
  if (cache.size > 20000) cache = new Map();
  cache.set(input, out);
  return out;
}

/**
 * For code: t('Saved {name}', { name }) or t('Save'). The English text is the key.
 * Values are substituted after translation, so they are never translated themselves.
 */
export function t(text, vars) {
  const key = String(text ?? '');
  let out = currentLang === DEFAULT_LANGUAGE ? key : (exact.get(collapse(key)) ?? translate(key));
  if (vars) out = out.replace(PLACEHOLDER, (w, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : w));
  return out;
}

export const getLanguage = () => currentLang;

export function getStoredLanguage() {
  try {
    const v = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(v) ? v : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** Load a language's dictionary and make it current. Unknown codes fall back to English. */
export async function setLanguage(code) {
  const lang = isSupportedLanguage(code) ? code : DEFAULT_LANGUAGE;
  let dict = {};
  if (lang !== DEFAULT_LANGUAGE && loaders[lang]) {
    try {
      dict = (await loaders[lang]()).default;
    } catch (e) {
      console.error('[i18n] could not load dictionary', lang, e);
    }
  }
  compile(dict);
  currentLang = lang;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    /* private mode */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  listeners.forEach((fn) => fn(lang));
  return lang;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** For tests: use a dictionary object directly. */
export function setDictionaryForTest(lang, dict) {
  compile(dict);
  currentLang = lang;
}
