// Sends one greeting through the property's own WhatsApp account: the message with a small card.
const PDFDoc = require("pdfkit");
const { postToSwiftly } = require("./whatsappService");
const { OCCASIONS } = require("./specialOffer");

const TIMEOUT_MS = 30 * 1000;

// The built-in PDF font covers English letters only; the message itself can use any script.
function greetingCard({ occasion, name, property, offer, validity }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDoc({ size: [420, 300], margin: 24 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const width = doc.page.width - 48;
    const line = (text, size, color, font = "Helvetica") =>
      doc.font(font).fontSize(size).fillColor(color).text(text, 24, doc.y, { width, align: "center" }).moveDown(0.6);

    doc.rect(0, 0, doc.page.width, 8).fill("#BE185D");
    doc.y = 40;
    line(property, 14, "#475569", "Helvetica-Bold");
    line(`Happy ${OCCASIONS[occasion]}`, 28, "#831843", "Helvetica-Bold");
    line(name, 18, "#1E293B");
    line(offer.toUpperCase(), 22, "#BE185D", "Helvetica-Bold");
    line(`Valid ${validity}`, 11, "#475569");
    doc.end();
  });
}

// Throws with a readable reason when the service does not accept the message.
async function sendGreeting({ apiKey, phone, occasion, message, values }) {
  const card = await greetingCard({ occasion, ...values });
  let timer;
  const response = await Promise.race([
    postToSwiftly(apiKey, phone, card, "greeting.pdf", "application/pdf", message),
    new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("The WhatsApp service did not answer in time")), TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timer));

  const body = response?.body;
  if (!(response?.statusCode >= 200 && response.statusCode < 300) || body?.success === false || body?.status === "error") {
    const reason = typeof body === "string" ? body : body?.message || body?.error;
    throw new Error(String(reason || `The WhatsApp service answered ${response?.statusCode}`).slice(0, 200));
  }
}

module.exports = { greetingCard, sendGreeting };
