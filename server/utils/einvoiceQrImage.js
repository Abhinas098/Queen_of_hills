// Renders the NIC signed-QR string (a long JWT returned alongside the IRN) into an actual
// scannable QR code image, as a PNG data: URI — so print templates can just <img src="..."> it
// with no client-side QR library needed at all (this app's print flow is plain browser HTML/CSS,
// generated server-side data URIs are the simplest fit). Generated once at e-invoice generation
// time and stored on the bill record (PosTransaction/HotelTransaction/BanquetReservation), not
// regenerated on every print.
const QRCode = require("qrcode");

async function buildEinvoiceQrDataUri(signedQrCode) {
  if (!signedQrCode) return "";
  return QRCode.toDataURL(signedQrCode, { errorCorrectionLevel: "M", margin: 1, width: 200 });
}

module.exports = { buildEinvoiceQrDataUri };
