/**
 * Global page translator.
 *
 * Watches the whole document and swaps every visible English text node, and the placeholder,
 * title and aria-label attributes, for the current language. Because it works on what is on screen,
 * it covers every page, dialog, menu, MUI component and portal without each component asking for it.
 *
 * The English original of each node is remembered, so switching back to English (or React writing
 * new English text into a node) always starts from the source text.
 *
 * Opt out with translate="no" or the class "notranslate" on any element (bill previews that must
 * match the printed bill, user-typed text, codes). Inputs, textareas, scripts and styles are skipped.
 */
import { translate, getLanguage } from './translate';

const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'IFRAME', 'OBJECT']);
const SKIP_SELECTOR = '[translate="no"],.notranslate,[contenteditable="true"],[contenteditable=""]';

const textState = new WeakMap(); // Text -> { src, out }
const attrState = new WeakMap(); // Element -> { [attr]: { src, out } }
let observer = null;
let titleObserver = null;
let titleState = null;

const optedOut = (el) => Boolean(el.closest(SKIP_SELECTOR));

function skipped(el) {
  if (!el || el.nodeType !== 1) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  return optedOut(el);
}

function doText(node) {
  const cur = node.nodeValue;
  if (!cur) return;
  const rec = textState.get(node);
  const src = rec && cur === rec.out ? rec.src : cur;
  if (!rec && !/[A-Za-z]/.test(src)) return; // numbers, symbols, already-translated text
  if (skipped(node.parentElement)) {
    if (rec && cur !== src) node.nodeValue = src;
    return;
  }
  const out = translate(src);
  if (out !== cur) node.nodeValue = out;
  textState.set(node, { src, out });
}

function doAttrs(el) {
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    const recs = attrState.get(el) || {};
    const rec = recs[a];
    const src = rec && cur === rec.out ? rec.src : cur;
    if (!rec && !/[A-Za-z]/.test(src)) continue;
    // Attributes of inputs are translated (a placeholder is UI text); their typed value never is.
    const out = optedOut(el) ? src : translate(src);
    if (out !== cur) el.setAttribute(a, out);
    recs[a] = { src, out };
    attrState.set(el, recs);
  }
}

function doTree(root) {
  if (!root) return;
  if (root.nodeType === 3) {
    doText(root);
    return;
  }
  if (root.nodeType !== 1 && root.nodeType !== 11) return;
  if (root.nodeType === 1) {
    if (root.tagName === 'SCRIPT' || root.tagName === 'STYLE') return;
    doAttrs(root);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === 1 && (n.tagName === 'SCRIPT' || n.tagName === 'STYLE')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === 3) doText(n);
    else doAttrs(n);
    n = walker.nextNode();
  }
}

function doTitle() {
  const cur = document.title;
  const src = titleState && cur === titleState.out ? titleState.src : cur;
  const out = translate(src);
  titleState = { src, out };
  if (out !== cur) document.title = out;
}

function onMutations(list) {
  for (const m of list) {
    if (m.type === 'characterData') doText(m.target);
    else if (m.type === 'attributes') {
      if (m.target.nodeType === 1) doAttrs(m.target);
    } else {
      m.addedNodes.forEach((n) => doTree(n));
    }
  }
}

/** Start watching (idempotent) and translate everything already on the page. */
export function startDomTranslator() {
  if (typeof document === 'undefined') return;
  if (!observer) {
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    const titleEl = document.querySelector('title');
    if (titleEl) {
      titleObserver = new MutationObserver(doTitle);
      titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }
  retranslateAll();
}

/** Re-run over the whole page, e.g. after the language changed (English restores the originals). */
export function retranslateAll() {
  if (typeof document === 'undefined' || !document.body) return;
  doTree(document.body);
  doTitle();
}

export const isTranslating = () => getLanguage() !== 'en';
