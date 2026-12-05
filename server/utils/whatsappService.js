'use strict';

const https   = require('https');
const PDFDoc  = require('pdfkit');
const ExcelJS = require('exceljs');
const { loadLogoPngBuffer } = require('./buildLogoRaster');
const { discountTitle } = require('./specialOffer');

// Tenant's own Swiftly API key (2026-11-16) — no shared/global fallback. tenantDB is the
// connection resolved by tenantResolver middleware (req.tenantDB), same pattern used elsewhere
// (businessDateController.js) to reach a tenant-scoped model outside the request's own db context.
async function getTenantWhatsappApiKey(tenantDB) {
  if (!tenantDB) return '';
  const config = await tenantDB.model('WhatsappConfigs').findOne().select('apiKey').lean();
  return config?.apiKey || '';
}

// Tenant's own SMTP config (2026-11-16) — same no-shared-fallback rule as apiKey above.
async function getTenantSmtpConfig(tenantDB) {
  if (!tenantDB) return null;
  const config = await tenantDB.model('WhatsappConfigs').findOne().select('smtpHost smtpPort smtpUser smtpPass').lean();
  if (!config) return null;
  return { smtpHost: config.smtpHost, smtpPort: config.smtpPort, smtpUser: config.smtpUser, smtpPass: config.smtpPass };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function rupeeStr(n) {
  const v = Math.round(Number(n) || 0);
  return '₹' + v.toLocaleString('en-IN');
}

function fmtDate(d) {
  if (!d) return d;
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── PDF (sent when user picks PDF format) ───────────────────────────────────

function generateDailySalesPdf({ dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount, rows, tenant }) {
  // Rebuilt 2026-11-21 (user request) — must read "same to same" as the thermal Print popup
  // (buildDailySalesReportHtml, client/src/views/restaurant/tables/utils.js): tenant letterhead
  // (name/address/city/tel/GSTIN), "DAILY SALES REPORT" title, date range, then ONE label:value
  // line per metric in the exact same order as that template's dayBlock(), MTD(This Month)/
  // MTD(Previous Month)/APD printed once at the end — just laid out with real typography/spacing
  // instead of the monospace 80mm receipt look, and using proper page width instead of a strip.
  return new Promise((resolve, reject) => {
    const doc    = new PDFDoc({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data',  (c) => chunks.push(c));
    doc.on('end',   ()  => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Narrow, centered column (2026-11-21, user feedback) — the full A4 width stretched the
    // label:value rows into a big empty gap in the middle, looking "zoomed"/sparse next to the
    // compact thermal receipt. CW keeps the same receipt-like proportions (~80mm) just centered
    // on the A4 page instead of spanning edge-to-edge; the page itself stays A4 (not 80mm) since
    // this is still a proper PDF document, not a raw thermal dump.
    const CW     = 300;
    const X0     = (doc.page.width - CW) / 2;
    const W      = CW;
    const BRAND  = '#DE5A3D';
    const DARK   = '#1E293B';
    const MUTED  = '#64748B';
    const LINE   = '#E2E8F0';
    // PDFKit's base14 Helvetica font has no ₹ glyph — same fallback as generateBillPdf's `money`.
    const money  = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');

    const print = tenant?.printConfig || {};
    const dateLabel = dateFrom === dateTo
      ? fmtDate(dateFrom)
      : `${fmtDate(dateFrom)} to ${fmtDate(dateTo)}`;

    // ── Tenant letterhead — same fields/order as generateBillPdf's own header ──
    doc.fontSize(15).font('Helvetica-Bold').fillColor(DARK)
       .text(String(print.legalName || print.name || tenant?.name || 'Restaurant').toUpperCase(), X0, doc.y, { width: W, align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor(MUTED);
    const addrLine = [print.address, print.city, print.pin].filter(Boolean).join(', ');
    if (addrLine)      doc.text(addrLine, { width: W, align: 'center' });
    if (print.tel)     doc.text(`Tel: ${print.tel}`, { width: W, align: 'center' });
    if (print.gstin)   doc.text(`GSTIN: ${print.gstin}`, { width: W, align: 'center' });
    doc.moveDown(0.4);

    doc.rect(X0, doc.y, W, 36).fill(BRAND);
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#fff').text('DAILY SALES REPORT', X0, doc.y + 9, { width: W, align: 'center' });
    doc.moveDown(2.2);
    doc.fontSize(9.5).font('Helvetica').fillColor(MUTED)
       .text(dateLabel + (rowCount > 1 ? `  (${rowCount} days)` : ''), X0, doc.y, { width: W, align: 'center' });
    doc.moveDown(0.6);

    // ── One label:value row per metric, same order as the thermal template's dayBlock() ──
    const metricRow = (label, value, { bold = false, accent } = {}) => {
      if (doc.y > doc.page.height - 60) doc.addPage({ size: 'A4', margin: 40 });
      const y = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor(MUTED).text(label, X0, y, { width: W * 0.6 });
      doc.fontSize(10.5).font(bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(accent || DARK)
         .text(value, X0 + W * 0.6, y, { width: W * 0.4, align: 'right' });
      doc.moveDown(0.55);
    };

    const sectionDivider = (label) => {
      if (doc.y > doc.page.height - 70) doc.addPage({ size: 'A4', margin: 40 });
      doc.moveDown(0.15);
      doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor(LINE).stroke();
      doc.moveDown(0.35);
      if (label) {
        doc.fontSize(9).font('Helvetica-Bold').fillColor(BRAND).text(label, X0, doc.y, { width: W });
        doc.moveDown(0.35);
      }
    };

    const dayBlock = (row, { isTotal = false, label } = {}) => {
      sectionDivider(isTotal ? 'TOTAL' : label);
      metricRow('Food Sale',     money(row.foodSale));
      metricRow('Beverage Sale', money(row.beverageSale));
      metricRow('Liquor Sale',   money(row.liquorSale));
      metricRow('Net Sale',      money(row.netSale));
      metricRow('Tax',           money(row.tax));
      metricRow('Gross Sale',    money(row.grossSale), { bold: true, accent: BRAND });
      metricRow('Cash',          money(row.cash));
      metricRow('Card',          money(row.card));
      metricRow('UPI',           money(row.upi));
      metricRow('BTC',           money(row.btc));
      metricRow('APC',           money(row.apc));
      metricRow('Pax',           String(row.pax || 0));
    };

    if (Array.isArray(rows) && rows.length > 0) {
      rows.forEach((r) => dayBlock(r, { label: fmtDate(r.date) }));
      if (rows.length > 1) dayBlock(totals, { isTotal: true });
    } else {
      // Single day (the daily auto-send is always this case) — no per-block date label here;
      // the date is already shown once in the subtitle above (2026-11-21, user feedback: the
      // date was printing twice, once centered under the title and again as this block's header).
      dayBlock(totals, {});
    }

    // MTD(This Month)/APD, then a "Previous Month" block with MTD/APD — range-independent,
    // printed once at the end, same placement as the thermal template's summaryBlock.
    // Previous Month's APD (2026-11-21, user request) = mtdPrevMonth ÷ the same number of days
    // elapsed as the MTD(Previous Month) window itself covers — that window is always "1st of
    // that month → the same day-of-month as dateTo" (see reportController.js's
    // shiftDateKeyBackOneMonth/computeMonthToDate), so its day-count is just dateTo's own
    // day-of-month, no second query needed.
    const daysElapsed    = Number(String(dateTo).slice(8, 10)) || 1;
    const apdPrevMonth   = daysElapsed > 0 ? Math.round((Number(mtdPrevMonth) || 0) / daysElapsed * 100) / 100 : 0;

    sectionDivider();
    metricRow('MTD (This Month)', money(mtd));
    metricRow('APD (Avg / Day)', money(apd));
    doc.moveDown(0.3);
    metricRow('MTD (Previous Month)', money(mtdPrevMonth));
    metricRow('APD (Avg / Day)',      money(apdPrevMonth));

    sectionDivider();
    doc.fontSize(8).fillColor(MUTED).font('Helvetica')
       .text(`Generated by ServeOps  ·  ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`, X0, doc.y, { width: W, align: 'center' });

    doc.end();
  });
}

// ─── Excel (sent when user picks Excel format) ───────────────────────────────

async function generateDailySalesExcel({ dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount, rows: dayRows }) {
  const wb = new ExcelJS.Workbook();
  wb.creator  = 'ServeOps';
  wb.created  = new Date();

  const ws = wb.addWorksheet('Daily Sales Report');
  const BRAND_HEX = 'FFDE5A3D';
  const THIN = { style: 'thin', color: { argb: 'FF999999' } };
  const border = { top: THIN, left: THIN, bottom: THIN, right: THIN };

  const dateLabel = dateFrom === dateTo
    ? fmtDate(dateFrom)
    : `${fmtDate(dateFrom)} to ${fmtDate(dateTo)}`;

  // Title row
  ws.mergeCells('A1:H1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'DAILY SALES REPORT';
  titleCell.font  = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  titleCell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_HEX } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 36;

  // Subtitle
  ws.mergeCells('A2:H2');
  const subCell = ws.getCell('A2');
  subCell.value = dateLabel + (rowCount > 1 ? `  (${rowCount} days)` : '');
  subCell.font  = { size: 10, color: { argb: 'FFFFFFFF' } };
  subCell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_HEX } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(2).height = 22;

  ws.addRow([]);  // spacer

  // Section helper
  function addSection(title, rows) {
    const titleRow = ws.addRow([title]);
    titleRow.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF64748B' } };
    ws.getRow(ws.lastRow.number).height = 20;

    const headerRow = ws.addRow(rows.map((r) => r.label));
    headerRow.eachCell((cell) => {
      cell.font      = { bold: true, size: 9, color: { argb: 'FF475569' } };
      cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.border    = border;
      cell.alignment = { horizontal: 'center' };
    });
    ws.getRow(headerRow.number).height = 18;

    const valRow = ws.addRow(rows.map((r) => r.raw));
    valRow.eachCell((cell, colNum) => {
      cell.font      = { bold: true, size: 12, color: { argb: rows[colNum - 1].argb } };
      cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      cell.border    = border;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.numFmt    = rows[colNum - 1].isCurrency ? '[₹#,##0]' : '#,##0';
    });
    ws.getRow(valRow.number).height = 28;
    ws.addRow([]);  // spacer
  }

  addSection('REVENUE', [
    { label: 'Food Sale',     raw: Math.round(totals.foodSale || 0),     argb: 'FF16A34A', isCurrency: true },
    { label: 'Beverage Sale', raw: Math.round(totals.beverageSale || 0), argb: 'FF2563EB', isCurrency: true },
    { label: 'Liquor Sale',   raw: Math.round(totals.liquorSale || 0),   argb: 'FF9333EA', isCurrency: true },
    { label: 'Net Sale',      raw: Math.round(totals.netSale || 0),      argb: 'FF1E293B', isCurrency: true },
    { label: 'GST Tax',       raw: Math.round(totals.tax || 0),          argb: 'FFD97706', isCurrency: true },
    { label: 'Gross Revenue', raw: Math.round(totals.grossSale || 0),    argb: 'FFDE5A3D', isCurrency: true },
  ]);

  addSection('COLLECTIONS', [
    { label: 'Cash',  raw: Math.round(totals.cash || 0), argb: 'FF16A34A', isCurrency: true },
    { label: 'Card',  raw: Math.round(totals.card || 0), argb: 'FF2563EB', isCurrency: true },
    { label: 'UPI',   raw: Math.round(totals.upi  || 0), argb: 'FF7C3AED', isCurrency: true },
    { label: 'BTC',   raw: Math.round(totals.btc  || 0), argb: 'FFD97706', isCurrency: true },
  ]);

  addSection('ANALYTICS', [
    { label: 'Total Covers',     raw: Number(totals.pax || 0),      argb: 'FF1E293B', isCurrency: false },
    { label: 'Avg / Cover',      raw: Math.round(totals.apc || 0),  argb: 'FFDE5A3D', isCurrency: true },
    { label: 'MTD Revenue',      raw: Math.round(mtd || 0),         argb: 'FFDE5A3D', isCurrency: true },
    { label: 'MTD (Last Month)', raw: Math.round(mtdPrevMonth || 0), argb: 'FF64748B', isCurrency: true },
    { label: 'Avg / Day',        raw: Math.round(apd || 0),         argb: 'FF16A34A', isCurrency: true },
  ]);

  // Day-wise breakdown (2026-11-17) — additive, same per-day rows as the on-screen table.
  // A caller that doesn't pass `rows` (none did before this change) gets the exact same
  // workbook as before — this block is skipped entirely.
  if (Array.isArray(dayRows) && dayRows.length > 0) {
    const titleRow = ws.addRow(['DAY-WISE BREAKDOWN']);
    titleRow.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF64748B' } };
    ws.getRow(ws.lastRow.number).height = 20;

    const DAY_COLS = [
      { key: 'date',         label: 'Date' },
      { key: 'foodSale',     label: 'Food Sale' },
      { key: 'beverageSale', label: 'Beverage Sale' },
      { key: 'liquorSale',   label: 'Liquor Sale' },
      { key: 'netSale',      label: 'Net Sale' },
      { key: 'tax',          label: 'Tax' },
      { key: 'grossSale',    label: 'Gross Sale' },
      { key: 'cash',         label: 'Cash' },
      { key: 'card',         label: 'Card' },
      { key: 'upi',          label: 'UPI' },
      { key: 'btc',          label: 'BTC' },
      { key: 'apc',          label: 'APC' },
      { key: 'pax',          label: 'Pax' },
    ];

    const headerRow = ws.addRow(DAY_COLS.map((c) => c.label));
    headerRow.eachCell((cell) => {
      cell.font      = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_HEX } };
      cell.border    = border;
      cell.alignment = { horizontal: 'center' };
    });
    ws.getRow(headerRow.number).height = 18;

    dayRows.forEach((r, i) => {
      const dataRow = ws.addRow(DAY_COLS.map((c) => c.key === 'date' ? fmtDate(r.date) : (Number(r[c.key]) || 0)));
      dataRow.eachCell((cell, colNum) => {
        const key = DAY_COLS[colNum - 1].key;
        cell.border    = border;
        cell.alignment = { horizontal: key === 'date' ? 'left' : 'center' };
        cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: i % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
        if (key !== 'date' && key !== 'pax') cell.numFmt = '[₹#,##0]';
      });
    });

    const totalRow = ws.addRow(DAY_COLS.map((c) => {
      if (c.key === 'date') return `Total (${dayRows.length} Days)`;
      return Number(totals[c.key]) || 0;
    }));
    totalRow.eachCell((cell, colNum) => {
      const key = DAY_COLS[colNum - 1].key;
      cell.font      = { bold: true };
      cell.border    = border;
      cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
      cell.alignment = { horizontal: key === 'date' ? 'left' : 'center' };
      if (key !== 'date' && key !== 'pax') cell.numFmt = '[₹#,##0]';
    });

    ws.addRow([]);  // spacer
  }

  // Footer
  const footerRow = ws.addRow([
    `Generated by ServeOps  ·  ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
  ]);
  footerRow.getCell(1).font      = { size: 8, color: { argb: 'FF94A3B8' } };
  footerRow.getCell(1).alignment = { horizontal: 'center' };
  ws.mergeCells(`A${footerRow.number}:H${footerRow.number}`);

  // Column widths
  ws.columns = [
    { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 },
    { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 },
  ];

  return wb.xlsx.writeBuffer();
}

// ─── Caption text (sent as WhatsApp message alongside the file) ──────────────

function buildCaption({ dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd }) {
  const dateLabel = dateFrom === dateTo ? fmtDate(dateFrom) : `${fmtDate(dateFrom)} to ${fmtDate(dateTo)}`;
  return (
    `📊 *DAILY SALES REPORT*\n` +
    `📅 ${dateLabel}\n\n` +
    `💰 *Revenue*\n` +
    `Food Sale: ${rupeeStr(totals.foodSale)}\n` +
    `Beverage Sale: ${rupeeStr(totals.beverageSale)}\n` +
    `Liquor Sale: ${rupeeStr(totals.liquorSale)}\n` +
    `Net Sale: ${rupeeStr(totals.netSale)}\n` +
    `GST: ${rupeeStr(totals.tax)}\n` +
    `Gross Revenue: ${rupeeStr(totals.grossSale)}\n\n` +
    `💳 *Collections*\n` +
    `Cash: ${rupeeStr(totals.cash)}\n` +
    `Card: ${rupeeStr(totals.card)}\n` +
    `UPI: ${rupeeStr(totals.upi)}\n` +
    `BTC: ${rupeeStr(totals.btc)}\n\n` +
    `👥 Covers: ${totals.pax || 0}  |  APC: ${rupeeStr(totals.apc)}\n` +
    `📈 MTD: ${rupeeStr(mtd)} (Last Month: ${rupeeStr(mtdPrevMonth)})  |  APD: ${rupeeStr(apd)}\n\n` +
    `_Sent via ServeOps_`
  );
}

// ─── Swiftly API call ─────────────────────────────────────────────────────────

function postToSwiftly(apiKey, phone, fileBuffer, filename, mimeType, caption) {
  return new Promise((resolve, reject) => {
    const params   = new URLSearchParams({ apikey: apiKey, phone, message: caption });
    const boundary = `----ServeOpsBoundary${Date.now()}`;
    const CRLF     = '\r\n';

    const partHeader = Buffer.from(
      `--${boundary}${CRLF}` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"${CRLF}` +
      `Content-Type: ${mimeType}${CRLF}` +
      CRLF
    );
    const partFooter = Buffer.from(`${CRLF}--${boundary}--${CRLF}`);
    const body       = Buffer.concat([partHeader, Buffer.from(fileBuffer), partFooter]);

    const options = {
      hostname: 'swiftly.techbuildersco.com',
      path: `/api/v1/whatsapp/send-file?${params.toString()}`,
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve({ statusCode: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ statusCode: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ─── Public ───────────────────────────────────────────────────────────────────
// format: 'pdf'   → sends PDF file to WhatsApp
// format: 'excel' → sends .xlsx file to WhatsApp

async function sendDailySalesReport(reportData, recipients, format, apiKey, includeCaption = true) {
  if (!apiKey) {
    return [{ status: 'skipped', error: 'No WhatsApp API key configured for this company' }];
  }
  if (!recipients || recipients.length === 0) {
    return [{ status: 'skipped', error: 'No active recipients configured' }];
  }

  // Auto-send (the daily cron) passes includeCaption=false (2026-11-21, user request) — just the
  // PDF/Excel file, no accompanying text summary. Manual "Send Now" keeps the caption (unchanged).
  const caption = includeCaption ? buildCaption(reportData) : '';

  let fileBuffer, filename, mimeType;

  if (format === 'excel') {
    fileBuffer = await generateDailySalesExcel(reportData);
    filename   = 'daily-sales-report.xlsx';
    mimeType   = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  } else {
    fileBuffer = await generateDailySalesPdf(reportData);
    filename   = 'daily-sales-report.pdf';
    mimeType   = 'application/pdf';
  }

  const results = [];
  for (const r of recipients) {
    try {
      const res = await postToSwiftly(apiKey, r.phone, fileBuffer, filename, mimeType, caption);
      results.push({ name: r.name, phone: r.phone, status: 'sent', response: res });
    } catch (err) {
      results.push({ name: r.name, phone: r.phone, status: 'failed', error: err.message });
    }
  }

  return results;
}

// ─── Generic table report (PDF/Excel) — WhatsApp & Email "Export/Send" on every other restaurant
// report (2026-11-16). Does not touch generateDailySalesPdf/Excel or sendDailySalesReport above —
// those stay exactly as they were for Daily Sales Report. columns/rows/totalsRow mirror the exact
// shape client/src/utils/reportExport.js's printReport/exportReportToExcel already take, so each
// report page passes the same columns/rows it already built for its own Export button — no new
// per-report data shaping needed on either side.
function generateGenericReportPdf({ title, subtitle, columns, rows, totalsRow }) {
  return new Promise((resolve, reject) => {
    const doc    = new PDFDoc({ size: 'A4', layout: 'landscape', margin: 28 });
    const chunks = [];
    doc.on('data',  (c) => chunks.push(c));
    doc.on('end',   ()  => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const BRAND = '#DE5A3D';
    const W     = doc.page.width - 56;

    doc.fontSize(16).font('Helvetica-Bold').fillColor('#1E293B').text(title, 28, 28, { width: W, align: 'center' });
    if (subtitle) {
      doc.fontSize(9.5).font('Helvetica').fillColor('#64748B').text(subtitle, { width: W, align: 'center' });
    }
    doc.moveDown(0.8);

    const colCount  = columns.length;
    const colWidths = columns.map((c) => c.width ? (c.width / columns.reduce((s, x) => s + (x.width || 14), 0)) * W : W / colCount);
    const minRowH   = 18;
    let y = doc.y;

    // Report columns/rows come from the client, which formats money with "₹" (fine for on-screen
    // MUI tables and the WhatsApp/email caption text). PDFKit's base14 Helvetica has no ₹ glyph —
    // same mangled-box bug as rupeeStr() in generateDailySalesPdf/generateBillPdf — so any header
    // or cell text reaching this PDF gets the same "Rs." fallback, scoped to this function only.
    const pdfText = (v) => String(v ?? '—').replace(/\s*\(₹\)/g, ' (Rs.)').replace(/₹/g, 'Rs. ');

    const rowHeight = (cells, font, fontSize) => {
      doc.font(font).fontSize(fontSize);
      const h = Math.max(...cells.map((cell, i) =>
        doc.heightOfString(pdfText(cell), { width: colWidths[i] - 8, align: columns[i]?.align || 'left' })
      ));
      return Math.max(minRowH, Math.ceil(h) + 8);
    };

    const drawRow = (cells, { header = false, bold = false, bg, fontSize = 8 } = {}) => {
      const font = bold || header ? 'Helvetica-Bold' : 'Helvetica';
      const h    = rowHeight(cells, font, fontSize);
      let x = 28;
      doc.rect(28, y, W, h).fill(bg || (header ? BRAND : '#fff'));
      cells.forEach((cell, i) => {
        doc.fontSize(fontSize).font(font).fillColor(header ? '#fff' : '#1E293B')
           .text(pdfText(cell), x + 4, y + 4, { width: colWidths[i] - 8, align: columns[i]?.align || 'left' });
        x += colWidths[i];
      });
      y += h;
    };

    // Shrink header text (floor 6pt) until every word fits its column on its own line —
    // avoids PDFKit breaking a single long word mid-character (e.g. "Discoun"/"t Given").
    const headerCells = columns.map((c) => c.header);
    let headerFontSize = 8;
    while (headerFontSize > 6) {
      doc.font('Helvetica-Bold').fontSize(headerFontSize);
      const fits = headerCells.every((cell, i) => {
        const words = pdfText(cell).split(' ');
        return Math.max(...words.map((w) => doc.widthOfString(w))) <= colWidths[i] - 8;
      });
      if (fits) break;
      headerFontSize -= 0.5;
    }

    drawRow(headerCells, { header: true, fontSize: headerFontSize });

    rows.forEach((r, i) => {
      if (y > doc.page.height - 60) { doc.addPage({ size: 'A4', layout: 'landscape', margin: 28 }); y = 28; }
      drawRow(columns.map((c) => r[c.key]), { bg: i % 2 === 1 ? '#F8FAFC' : null });
    });

    if (totalsRow) {
      drawRow(columns.map((c) => totalsRow[c.key] ?? ''), { bold: true, bg: '#E8EAF6' });
    }

    doc.moveDown(1.2);
    doc.fontSize(7.5).font('Helvetica').fillColor('#94A3B8')
       .text(`Generated by ServeOps · ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`, 28, y + 10, { width: W, align: 'center' });

    doc.end();
  });
}

async function generateGenericReportExcel({ title, subtitle, columns, rows, totalsRow }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();
  const ws = wb.addWorksheet('Report');

  const colCount = columns.length;
  const THIN = { style: 'thin', color: { argb: 'FF999999' } };
  const border = { top: THIN, left: THIN, bottom: THIN, right: THIN };

  ws.addRow([title]);
  ws.mergeCells(1, 1, 1, colCount);
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(1, 1).alignment = { horizontal: 'center' };

  if (subtitle) {
    ws.addRow([subtitle]);
    ws.mergeCells(2, 1, 2, colCount);
    ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: 'FF555555' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center' };
  }
  ws.addRow([]);

  const headerRow = ws.addRow(columns.map((c) => c.header));
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDE5A3D' } };
    cell.border = border;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  rows.forEach((r, i) => {
    const row = ws.addRow(columns.map((c) => r[c.key] ?? ''));
    row.eachCell((cell, colNum) => {
      cell.border = border;
      cell.alignment = { horizontal: columns[colNum - 1]?.align || 'left', vertical: 'middle' };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
    });
  });

  if (totalsRow) {
    const row = ws.addRow(columns.map((c) => totalsRow[c.key] ?? ''));
    row.eachCell((cell, colNum) => {
      cell.border = border;
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
      cell.alignment = { horizontal: columns[colNum - 1]?.align || 'left', vertical: 'middle' };
    });
  }

  columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width || Math.max(12, (c.header || '').length + 4);
  });

  return wb.xlsx.writeBuffer();
}

function buildGenericCaption({ title, subtitle, rowCount }) {
  return (
    `📊 *${String(title || 'REPORT').toUpperCase()}*\n` +
    (subtitle ? `📅 ${subtitle}\n` : '') +
    `\nRows: ${rowCount || 0}\n\n` +
    `_Sent via ServeOps_`
  );
}

async function sendGenericReportWhatsapp(reportMeta, recipients, format, apiKey) {
  if (!apiKey) {
    return [{ status: 'skipped', error: 'No WhatsApp API key configured for this company' }];
  }
  if (!recipients || recipients.length === 0) {
    return [{ status: 'skipped', error: 'No active recipients configured' }];
  }

  const caption = buildGenericCaption({ title: reportMeta.title, subtitle: reportMeta.subtitle, rowCount: reportMeta.rows?.length });

  let fileBuffer, filename, mimeType;
  if (format === 'excel') {
    fileBuffer = await generateGenericReportExcel(reportMeta);
    filename   = 'report.xlsx';
    mimeType   = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  } else {
    fileBuffer = await generateGenericReportPdf(reportMeta);
    filename   = 'report.pdf';
    mimeType   = 'application/pdf';
  }

  const results = [];
  for (const r of recipients) {
    try {
      const res = await postToSwiftly(apiKey, r.phone, fileBuffer, filename, mimeType, caption);
      results.push({ name: r.name, phone: r.phone, status: 'sent', response: res });
    } catch (err) {
      results.push({ name: r.name, phone: r.phone, status: 'failed', error: err.message });
    }
  }

  return results;
}

// ─── Guest Bill PDF + WhatsApp send ──────────────────────────────────────────

async function generateBillPdf({
  tenantName, billNo, custName, customerPhone, tableCode, orderNo,
  companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode,
  totalPaid, subtotal, taxAmount, discountAmount, roundOff, paymentMethod, items, isProvisional,
  billDate, tenant, upiDetails, cardDetails, bankTransferDetails, discountType, specialOffer,
}) {
  // Full tenant letterhead (2026-11-17, user request) — same fields/labels/order as the real
  // printed bill's own header (buildThermalReceiptHtml/buildA4ReceiptHtml in
  // client/src/views/restaurant/tables/utils.js): name, address, city, PIN, State, Tel, Email,
  // GSTIN, FSSAI. `tenant` is the raw req.tenant doc — printConfig/branding read directly off it
  // so this function stays in sync with whatever Super Admin → Receipt Header already has, same
  // as every other print path (agent.md §3: established `req.tenant.printConfig` convention).
  const print = tenant?.printConfig || {};
  const showLogo = !!(tenant?.branding?.logo) && (print.printLogoEnabled || print.a4LogoEnabled);
  const logoBuffer = showLogo ? await loadLogoPngBuffer(tenant.branding.logo) : null;

  return new Promise((resolve, reject) => {
    const doc    = new PDFDoc({ size: 'A4', margin: 28 });
    const chunks = [];
    doc.on('data',  (c) => chunks.push(c));
    doc.on('end',   ()  => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const dateStr = (billDate || new Date()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const W   = doc.page.width - 56;
    const X0  = 28;
    // PDFKit's base14 Helvetica font has no ₹ glyph — it prints as a mangled superscript
    // character. "Rs." is the ASCII-safe fallback, scoped to this PDF only (rupeeStr's ₹ is
    // still correct for the WhatsApp/email plain-text caption, which both render ₹ fine).
    const money = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
    const num2  = (n) => (Number(n) || 0).toFixed(2);

    // ── Tenant header ──
    if (logoBuffer) {
      try { doc.image(logoBuffer, X0 + W / 2 - 50, doc.y, { fit: [100, 50], align: 'center' }); doc.moveDown(3); } catch { /* corrupt/unreadable logo — skip silently, same as print-side loadLogoPngBuffer's own failure handling */ }
    }
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#1E293B')
       .text(String((print.legalName || print.name || tenantName || 'Restaurant')).toUpperCase(), X0, doc.y, { width: W, align: 'center' });
    doc.fontSize(8.5).font('Helvetica').fillColor('#64748B');
    const addrLine = [print.address, print.city, print.pin].filter(Boolean).join(', ');
    if (addrLine)      doc.text(addrLine, { width: W, align: 'center' });
    if (print.stateName) doc.text(`State: ${print.stateName}`, { width: W, align: 'center' });
    if (print.tel)        doc.text(`Tel: ${print.tel}`,          { width: W, align: 'center' });
    if (print.email)      doc.text(`Email: ${print.email}`,      { width: W, align: 'center' });
    if (print.gstin)      doc.text(`GSTIN: ${print.gstin}`,      { width: W, align: 'center' });
    if (print.fssai)      doc.text(`FSSAI: ${print.fssai}`,      { width: W, align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#334155').text('BILL RECEIPT', { width: W, align: 'center' });
    doc.moveDown(0.5);
    doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor('#94A3B8').stroke();
    doc.moveDown(0.5);

    // ── Guest/order meta — same label set/order as the real bill's own meta rows ──
    const meta = (label, val, bold) => {
      const y = doc.y;
      doc.fontSize(9).font('Helvetica').fillColor('#475569').text(`${label}:`, X0, y, { width: W * 0.3 });
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(bold ? '#0F172A' : '#1E293B')
         .text(String(val), X0 + W * 0.3, y, { width: W * 0.7 });
      doc.moveDown(0.2);
    };
    meta('Bill No', billNo || '—', true);
    if (orderNo)    meta('Order No', orderNo);
    if (tableCode)  meta('Table', tableCode);
    meta('Date', dateStr);
    if (custName)      meta('Name', custName);
    if (customerPhone) meta('Phone', customerPhone);
    if (companyName)   meta('Company', companyName);
    if (gstin)          meta('GSTIN', gstin);
    if (billingAddress) meta('Address', billingAddress);
    if (billingState)   meta('State', `${billingState}${billingStateCode ? ` (${billingStateCode})` : ''}`);
    if (billingPincode) meta('PIN Code', billingPincode);

    doc.moveDown(0.3);
    doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor('#94A3B8').stroke();
    doc.moveDown(0.5);

    // ── Item table — NAME | QTY | PRICE | TOTAL, same columns as the real bill's item grid ──
    const colName  = W * 0.46;
    const colQty   = W * 0.16;
    const colPrice = W * 0.18;
    const colTotal = W * 0.20;
    const xQty   = X0 + colName;
    const xPrice = xQty + colQty;
    const xTotal = xPrice + colPrice;

    const liveItems = (items || []).filter((it) => it.status !== 'cancelled');
    if (liveItems.length) {
      const y0 = doc.y;
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#94A3B8')
         .text('ITEM',  X0,     y0, { width: colName })
         .text('QTY',   xQty,   y0, { width: colQty,   align: 'right' })
         .text('PRICE', xPrice, y0, { width: colPrice, align: 'right' })
         .text('TOTAL', xTotal, y0, { width: colTotal, align: 'right' });
      doc.moveDown(0.4);
      doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor('#E2E8F0').stroke();
      doc.moveDown(0.3);

      liveItems.forEach((it) => {
        const qty  = Number(it.quantity) || 1;
        const rate = Number(it.unitPrice) || 0;
        const y    = doc.y;
        doc.fontSize(9).font('Helvetica').fillColor('#1E293B')
           .text(String(it.name || 'Item'), X0, y, { width: colName })
           .text(it.selectedUom ? `${qty} ${it.selectedUom}` : String(qty), xQty, y, { width: colQty, align: 'right' })
           .text(num2(rate),          xPrice, y, { width: colPrice, align: 'right' })
           .text(num2(qty * rate),    xTotal, y, { width: colTotal, align: 'right' });
        // Advances past whichever cell wrapped to the most lines (the NAME cell, almost always,
        // since it's the widest column) — a fixed moveDown() here would overlap the next row
        // whenever an item name wraps to 2+ lines, unlike the fixed-text totals rows below.
        const nameH = doc.heightOfString(String(it.name || 'Item'), { width: colName });
        doc.y = y + Math.max(nameH, doc.currentLineHeight()) + 4;
      });
      doc.moveDown(0.2);
      doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor('#94A3B8').stroke();
      doc.moveDown(0.4);
    }

    // ── Totals ──
    const line = (label, val, bold) => {
      const y = doc.y;
      doc.fontSize(9).font(bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(bold ? '#0F172A' : '#475569')
         .text(label, X0, y, { width: W * 0.6 })
         .text(val,   X0, y, { width: W, align: 'right' });
      doc.moveDown(0.25);
    };

    if (Number(subtotal)) line('Subtotal', money(subtotal));
    // Discount % is derived from the amount itself (subtotal is already net of discount, same
    // convention as the printed bill's own `subtotal` param — see posController's clientSubtotal/
    // discountAmount) — the discount's own type/label (%, flat) isn't persisted on PosTransaction,
    // so this is an equivalent informational percentage either way, not a fabricated one.
    if (Number(discountAmount) > 0) {
      const pct = Math.round((discountAmount / ((Number(subtotal) || 0) + discountAmount || 1)) * 100);
      line(`${discountTitle({ specialOffer, discountType })} (${pct}%)`, `-${money(discountAmount)}`);
    }
    if (Number(taxAmount) > 0) {
      line('CGST (2.5%)', money(taxAmount / 2));
      line('SGST (2.5%)', money(taxAmount / 2));
    }

    doc.moveDown(0.2);
    doc.moveTo(X0, doc.y).lineTo(X0 + W, doc.y).strokeColor('#94A3B8').stroke();
    doc.moveDown(0.4);

    const netPayable = Number(totalPaid) || 0;
    const ro = Number(roundOff) || 0;
    if (Math.abs(ro) >= 0.005) {
      line('Grand Total', money(netPayable - ro), true);
      line('Round Off', `${ro > 0 ? '+' : ''}${num2(ro)}`);
      doc.moveDown(0.1);
    }

    // Payment method is only real once the bill is actually settled — a provisional "Print Final
    // Bill" send happens before any payment is collected (paymentMethod there is just whatever the
    // checkout dropdown currently holds, e.g. defaults to 'btc'), so tagging it here would claim a
    // payment that hasn't happened. Settled sends (real checkout, or a resend from the Billing
    // Register) DO carry a real, deliberately-chosen paymentMethod and keep the label.
    if (isProvisional) {
      line('Net Payable', money(netPayable), true);
    } else {
      const pmLabel = { cash: 'Cash', card: 'Card', upi: 'UPI', btc: 'BTC / Company', cheque: 'Cheque', banktransfer: 'Bank Transfer', split: 'Split' }[String(paymentMethod || '').toLowerCase()] || String(paymentMethod || '').toUpperCase();
      line(`Net Payable  (${pmLabel})`, money(netPayable), true);

      // Payment transaction reference (2026-11-17, user request) — same per-method reference line
      // the real printed bill already shows right below the payment line (buildThermalReceiptHtml/
      // buildA4ReceiptHtml, same `App · Txn:`/`Card: · UTR:`/`Bank: · UTR:` format). Split-leg
      // references (splitPayments[].upiTransactionId etc.) are deliberately not itemized here —
      // out of scope for this fix, same single-whole-bill-method case the user's screenshot showed.
      const pm = String(paymentMethod || '').toLowerCase();
      let ref = '';
      if (pm === 'upi' && (upiDetails?.app || upiDetails?.transactionId)) {
        ref = [upiDetails.app, upiDetails.transactionId ? `Txn: ${upiDetails.transactionId}` : ''].filter(Boolean).join(' · ');
      } else if (pm === 'card' && (cardDetails?.cardNo || cardDetails?.utrId)) {
        ref = [cardDetails.cardNo ? `Card: ${cardDetails.cardNo}` : '', cardDetails.utrId ? `UTR: ${cardDetails.utrId}` : ''].filter(Boolean).join(' · ');
      } else if (pm === 'banktransfer' && bankTransferDetails?.bankName) {
        ref = [`Bank: ${bankTransferDetails.bankName}`, bankTransferDetails.utrId ? `UTR: ${bankTransferDetails.utrId}` : ''].filter(Boolean).join(' · ');
      }
      if (ref) {
        doc.fontSize(8).font('Helvetica').fillColor('#64748B').text(ref, X0, doc.y, { width: W, align: 'right' });
        doc.moveDown(0.2);
      }
    }

    doc.moveDown(0.8);
    doc.fontSize(8).font('Helvetica').fillColor('#64748B')
       .text('Thank you for dining with us!', { width: W, align: 'center' })
       .text('Powered by ServeOps', { width: W, align: 'center' });

    doc.end();
  });
}

async function sendBillWhatsapp(billData, phone, apiKey) {
  if (!apiKey) return;
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  if (!cleanPhone) return;
  const fileBuffer = await generateBillPdf(billData);
  // Same provisional guard as generateBillPdf's Total label — nothing is paid yet at print time,
  // so the caption must not claim a payment method either.
  const paidLine   = billData.isProvisional ? '' : `\nPaid via: ${String(billData.paymentMethod || '').toUpperCase()}`;
  const caption    = `🧾 *${billData.tenantName || 'Restaurant'}*\nBill No: ${billData.billNo || '—'}\nTotal: ${rupeeStr(billData.totalPaid)}${paidLine}\n\nThank you! 🙏`;
  await postToSwiftly(apiKey, cleanPhone, fileBuffer, 'bill.pdf', 'application/pdf', caption);
}

module.exports = { postToSwiftly, sendDailySalesReport, generateDailySalesPdf, generateDailySalesExcel, buildCaption, sendBillWhatsapp, generateBillPdf, getTenantWhatsappApiKey, getTenantSmtpConfig, generateGenericReportPdf, generateGenericReportExcel, buildGenericCaption, sendGenericReportWhatsapp };
