/** The table cards, four to an A4 page. `win` is opened by the caller during the click so it is not blocked. */
export function printQrSheet(win, cards) {
  const pictures = cards.map((card) => `<img src="${card.canvas.toDataURL('image/png')}" alt="" />`).join('');
  win.document.open();
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Table QR cards</title><style>
@page { size: A4; margin: 6mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; display: grid; grid-template-columns: repeat(2, 97mm); gap: 4mm; justify-content: center; }
img { width: 97mm; height: 137.4mm; border: 0.3mm dashed #bbb2a3; border-radius: 4mm; break-inside: avoid; display: block; }
</style></head><body>${pictures}</body></html>`);
  win.document.close();
  const loaded = [...win.document.images].map((img) => (img.complete ? Promise.resolve() : new Promise((done) => (img.onload = img.onerror = done))));
  Promise.all(loaded).then(() => {
    win.focus();
    win.print();
  });
}
