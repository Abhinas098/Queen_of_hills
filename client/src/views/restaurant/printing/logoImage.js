// The Print Agent's logo block has only an address, so a Small or Large logo is redrawn on a picture
// as wide as the paper. Whatever goes wrong, the logo is sent as it was.

const WIDTH = 576; // dots across 80 mm paper
// Most dots the logo may take, by the size picked in Super Admin.
const BOX = { small: { width: 160, height: 80 }, large: { width: 420, height: 220 } };
// The server refuses a longer picture address.
const MAX_URL = 190000;
const LOAD_MS = 4000;

const load = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error('The logo took too long to load')), LOAD_MS);
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error('The logo could not be loaded'));
    };
    image.src = url;
  });

async function resized(url, box) {
  const image = await load(url);
  if (!image.width || !image.height) return url;
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, WIDTH, height);
  context.drawImage(image, (WIDTH - width) / 2, 0, width, height);
  const picture = canvas.toDataURL('image/png');
  return picture.length > MAX_URL ? url : picture;
}

/** Applies the chosen size to the logo blocks marked with `logoSize`, and removes the mark. */
export async function fitLogos(blocks) {
  return Promise.all(
    blocks.map(async ({ logoSize, ...block }) => {
      if (!BOX[logoSize]) return block;
      try {
        return { ...block, url: await resized(block.url, BOX[logoSize]) };
      } catch (error) {
        console.warn('[Print] The logo keeps its own size:', error?.message || error);
        return block;
      }
    })
  );
}
