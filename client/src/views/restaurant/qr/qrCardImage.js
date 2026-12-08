// The printed table card, drawn once on a canvas so the print-out and the downloaded picture are the
// same. A6 portrait at about 290 dpi.
import '@fontsource/inter/500.css';
import '@fontsource/inter/700.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';

const W = 1200;
const H = 1700;
const PINE = '#14342b';
const ACCENT = '#d9531e';
const GOLD = '#f0c27b';
const CREAM = '#fbf7f0';
const INK = '#1f1b16';
const MUTED = '#6f675c';
const HEAD = 'Poppins, "Segoe UI", Arial, sans-serif';
const BODY = 'Inter, "Segoe UI", Arial, sans-serif';

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not draw the QR code'));
    image.src = src;
  });

const loadFonts = () =>
  document.fonts
    ? Promise.all([`600 40px Poppins`, `700 40px Poppins`, `500 40px Inter`, `700 40px Inter`].map((font) => document.fonts.load(font))).catch(() => {})
    : Promise.resolve();

function box(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Largest size, from `size` down, at which the text fits `width`.
function fit(ctx, text, weight, size, family, width) {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${family}`;
    px -= 2;
  } while (px > 20 && ctx.measureText(text).width > width);
}

function write(ctx, text, y, { weight = 500, size, family = BODY, color, spacing = 0, width = W - 160, x = W / 2 }) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  fit(ctx, text, weight, size, family, width);
  ctx.fillText(text, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function drawCard(restaurantName, tableName, qr) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);

  // Header with a hill line.
  const shade = ctx.createLinearGradient(0, 0, W, 520);
  shade.addColorStop(0, '#0e271f');
  shade.addColorStop(1, '#1f4a3d');
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 470);
  ctx.bezierCurveTo(900, 560, 700, 420, 480, 490);
  ctx.bezierCurveTo(300, 545, 130, 520, 0, 480);
  ctx.closePath();
  ctx.fill();

  write(ctx, 'WELCOME TO', 90, { weight: 700, size: 30, color: GOLD, spacing: 10 });
  write(ctx, restaurantName || 'Our Restaurant', 185, { weight: 700, size: 78, family: HEAD, color: '#ffffff' });
  ctx.fillStyle = GOLD;
  ctx.fillRect(W / 2 - 60, 255, 120, 5);
  write(ctx, 'Scan to see the menu & order', 330, { size: 40, color: '#e8e2d6' });

  // QR panel.
  ctx.save();
  ctx.shadowColor = 'rgba(30,25,15,0.22)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#ffffff';
  box(ctx, 220, 420, 760, 760, 54);
  ctx.fill();
  ctx.restore();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 280, 480, 640, 640);

  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  [
    [250, 450, 1, 1],
    [950, 450, -1, 1],
    [250, 1150, 1, -1],
    [950, 1150, -1, -1]
  ].forEach(([x, y, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(x, y + 80 * dy);
    ctx.quadraticCurveTo(x, y, x + 80 * dx, y);
    ctx.stroke();
  });

  // Table number.
  ctx.fillStyle = ACCENT;
  box(ctx, 340, 1215, 520, 124, 62);
  ctx.fill();
  write(ctx, `Table ${tableName}`, 1280, { weight: 700, size: 66, family: HEAD, color: '#ffffff', width: 460 });

  // Three steps.
  ['Open your camera', 'Scan the code', 'Order & relax'].forEach((label, index) => {
    const x = 240 + index * 360;
    ctx.fillStyle = PINE;
    ctx.beginPath();
    ctx.arc(x, 1425, 38, 0, Math.PI * 2);
    ctx.fill();
    write(ctx, String(index + 1), 1427, { weight: 700, size: 36, family: HEAD, color: '#ffffff', x });
    write(ctx, label, 1505, { weight: 700, size: 30, color: INK, x, width: 320 });
  });
  ctx.strokeStyle = '#d8cfbf';
  ctx.lineWidth = 4;
  ctx.setLineDash([6, 14]);
  [300, 660].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 1425);
    ctx.lineTo(x + 240, 1425);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  ctx.fillStyle = PINE;
  ctx.fillRect(0, 1580, W, 120);
  write(ctx, 'Call a waiter  •  Ask for the bill  •  Play while you wait', 1640, { size: 32, color: '#f3ecdd' });
  ctx.fillStyle = MUTED;
  return canvas;
}

/** One finished card picture for each code: { tableName, tableCode, canvas }. */
export async function drawQrCards(restaurantName, codes) {
  await loadFonts();
  const cards = [];
  for (const code of codes) {
    cards.push({ tableName: code.tableName, tableCode: code.tableCode, canvas: drawCard(restaurantName, code.tableName, await loadImage(code.image)) });
  }
  return cards;
}

export const cardBlob = (canvas) =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the picture'))), 'image/png'));
