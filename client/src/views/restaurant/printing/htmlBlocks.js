// Turns a thermal receipt document (buildThermalReceiptHtml, the section bill, the cancel and
// transfer slips) into the Print Agent's blocks (INTEGRATION.md part 5). The browser print and the
// agent print therefore share one copy of every bill and tax rule: change the HTML, both change.
// It understands the class names of THERMAL_CSS; any other element is printed as its text.

const SIZE = { small: 20, base: 24, large: 30, huge: 34 };
const WEIGHT = { normal: 500, base: 600, bold: 800 };
const INLINE = new Set(['SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'SMALL']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TITLE', 'META', 'HEAD']);
// A row's right side stays on one line, so a long value is written out as text, which wraps.
const MAX_RIGHT = 22;

const clean = (value) =>
  String(value || '')
    .replace(/[\s ]+/g, ' ')
    .trim();
const textOf = (el) => clean(el?.textContent);
const has = (el, name) => el.classList?.contains(name);
const isBold = (el) =>
  Boolean(el && (has(el, 'b') || el.tagName === 'B' || el.tagName === 'STRONG' || el.querySelector?.('b, strong, .b')));

function styleOf(el, inherited) {
  const style = { ...inherited };
  if (has(el, 'c')) style.align = 'center';
  if (has(el, 'r')) style.align = 'right';
  if (has(el, 'sm')) style.size = SIZE.small;
  if (has(el, 'lg')) style.size = SIZE.large;
  if (has(el, 'xl')) style.size = SIZE.huge;
  if (has(el, 'b') || el.tagName === 'B' || el.tagName === 'STRONG') style.weight = WEIGHT.bold;
  const inline = el.getAttribute?.('style') || '';
  const points = /font-size:\s*([\d.]+)pt/.exec(inline);
  if (points) style.size = Math.round(Number(points[1]) * 2.67);
  if (/font-weight:\s*(700|800|900|bold)/.test(inline)) style.weight = WEIGHT.bold;
  return style;
}

const textBlock = (value, style) => ({ type: 'text', text: value, align: style.align, size: style.size, weight: style.weight });

function pushRow(out, left, right, style) {
  if (!left) {
    if (right) out.push(textBlock(right, { ...style, align: 'right' }));
    return;
  }
  if (right.length > MAX_RIGHT) out.push(textBlock(`${left}: ${right}`, { ...style, align: 'left' }));
  else out.push({ type: 'row', left, right, size: style.size, weight: style.weight });
}

// "Label : value" lines of the header and the totals.
function pushSumRow(out, el, style) {
  const lbl = el.querySelector('.lbl');
  const val = el.querySelector('.val');
  const bold = has(el, 'b') || isBold(lbl) || isBold(val);
  pushRow(out, textOf(lbl), textOf(val), bold ? { ...style, weight: WEIGHT.bold } : style);
}

// Item lines. The agent has two columns, not four: a priced item prints its name on one line and
// "qty x rate ... amount" under it.
function pushItemRow(out, el, style) {
  const nameCell = el.querySelector('.name');
  const parts = nameCell ? [...nameCell.children].filter((child) => child.tagName === 'SPAN') : [];
  const name = textOf(parts.length === 2 ? parts[0] : nameCell);
  const hsn = parts.length === 2 ? textOf(parts[1]) : '';
  const qty = textOf(el.querySelector('.qty'));
  const rate = textOf(el.querySelector('.rate'));
  const amount = textOf(el.querySelector('.amt'));
  const header = has(el, 'b');
  if (!rate && !amount) {
    // Kitchen ticket and white bill: bigger, so it can be read across a kitchen.
    const big = { ...style, size: header ? SIZE.base : SIZE.large, weight: WEIGHT.bold };
    out.push({ type: 'row', left: name, right: qty, size: big.size, weight: big.weight });
    return;
  }
  if (header) {
    pushRow(out, 'ITEM  (QTY x RATE)', amount, { ...style, weight: WEIGHT.bold });
    return;
  }
  out.push(textBlock(name, { ...style, align: 'left' }));
  // An item's discount sits beside "qty x rate", so it takes no line of its own.
  const disc = el.getAttribute('data-disc');
  const detail = `   ${qty} x ${rate}${hsn && hsn !== '—' ? `   HSN ${hsn}` : ''}${disc ? `   ${disc}` : ''}`;
  out.push({ type: 'row', left: detail, right: amount, size: style.size, weight: style.weight });
}

function pushImage(out, img) {
  const qr = img.getAttribute('data-qr');
  if (qr) {
    out.push({ type: 'qr', data: qr });
    return;
  }
  const url = img.getAttribute('src');
  const logoSize = img.getAttribute('data-logo-size');
  if (url) out.push({ type: 'logo', url, fallback: '', ...(logoSize && { logoSize }) });
}

// A line of the compact KOT's table (Item / Special Note / Qty): item and quantity side by side, the
// note under them.
function pushCompactRow(out, el, style) {
  const [item, note, qty] = [...el.children];
  const header = item.tagName === 'TH';
  out.push({ type: 'row', left: textOf(item), right: textOf(qty), size: SIZE.base, weight: header ? WEIGHT.base : WEIGHT.normal });
  const text = header ? '' : textOf(note).replace(/^\[Note\]\s*/, '');
  if (text) out.push(textBlock(`   Note: ${text}`, { ...style, align: 'left', size: SIZE.small, weight: WEIGHT.normal }));
}

// The compact KOT's boxed stamp is a ready-made picture in client/public, because the agent has no
// box block. It is sent as a web address; the agent prints the fallback text if it cannot load it.
const STAMP_IMAGES = { REPRINT: 'kot-stamp-reprint.png', 'KOT COPY': 'kot-stamp-copy.png' };

function pushBoxedStamp(out, el) {
  const label = textOf(el);
  // No picture exists for other labels, such as "BOT COPY": print those as text.
  if (!STAMP_IMAGES[label]) return void out.push(textBlock(`*** ${label} ***`, { align: 'center', size: SIZE.huge, weight: WEIGHT.bold }));
  const url = new URL(`${import.meta.env.BASE_URL}${STAMP_IMAGES[label]}`, window.location.origin).href;
  out.push({ type: 'logo', url, fallback: `*** ${label} ***` });
}

const isInline = (node) => INLINE.has(node.tagName) && !has(node, 'stamp') && !has(node, 'paid-stamp') && !node.querySelector('img, div');

function walk(el, inherited, out) {
  if (SKIP.has(el.tagName)) return;
  if (el.tagName === 'IMG') return pushImage(out, el);
  if (el.tagName === 'HR' || has(el, 'dash')) return void out.push({ type: 'rule' });
  if (has(el, 'solid')) return void out.push({ type: 'rule', strong: true });
  const barcode = el.getAttribute('data-barcode');
  if (barcode) {
    if (has(el, 'mt8')) out.push({ type: 'space', height: 10 });
    return void out.push({ type: 'barcode', data: barcode });
  }

  const style = styleOf(el, inherited);
  const inline = el.getAttribute('style') || '';
  if (has(el, 'mt8')) out.push({ type: 'space', height: 10 });
  if (/border-top:/.test(inline)) out.push({ type: 'rule' });

  if (has(el, 'watermark')) out.push(textBlock(`** ${textOf(el)} **`, { ...style, align: 'center', weight: WEIGHT.bold }));
  else if (has(el, 'stamp') && el.ownerDocument.querySelector('.ck-table')) pushBoxedStamp(out, el);
  else if (has(el, 'stamp') || has(el, 'paid-stamp')) {
    // Text, not a picture: the agent printed the company logo in place of a stamp picture.
    out.push(textBlock(`*** ${textOf(el)} ***`, { align: 'center', size: SIZE.huge, weight: WEIGHT.bold }));
  } else if (has(el, 'sum-pair')) el.querySelectorAll('.h').forEach((half) => pushSumRow(out, half, style));
  else if (has(el, 'sum-row')) pushSumRow(out, el, style);
  else if (has(el, 'row')) pushItemRow(out, el, style);
  else if (el.tagName === 'TR' && el.closest('.ck-table')) pushCompactRow(out, el, style);
  else if (has(el, 'disc-note')) return undefined;
  else if (has(el, 'note')) out.push(textBlock(`   ${textOf(el)}`, { align: 'left', size: SIZE.small, weight: has(el, 'b') ? WEIGHT.bold : WEIGHT.base }));
  else {
    // Text and inline children join into one line; a block child ends it.
    let line = '';
    let lineBold = false;
    const flush = () => {
      if (clean(line)) out.push(textBlock(clean(line), lineBold ? { ...style, weight: WEIGHT.bold } : style));
      line = '';
      lineBold = false;
    };
    for (const node of el.childNodes) {
      if (node.nodeType === 3) line += node.textContent;
      else if (node.nodeType !== 1) continue;
      else if (node.tagName === 'BR') flush();
      else if (isInline(node)) {
        line += node.textContent;
        lineBold = lineBold || isBold(node);
      } else {
        flush();
        walk(node, style, out);
      }
    }
    flush();
  }

  if (/border-bottom:/.test(inline)) out.push({ type: 'rule' });
  return undefined;
}

export function htmlToBlocks(html, parser = new DOMParser()) {
  const doc = parser.parseFromString(html, 'text/html');
  const out = [];
  walk(doc.body, { align: 'left', size: SIZE.base, weight: WEIGHT.base }, out);
  // Two rules in a row print as a thick smudge; keep one.
  return out.filter(
    (block, index) =>
      !(block.type === 'rule' && out[index - 1]?.type === 'rule' && Boolean(out[index - 1].strong) === Boolean(block.strong))
  );
}
