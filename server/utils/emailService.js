'use strict';

const nodemailer = require('nodemailer');
const { generateDailySalesPdf, generateDailySalesExcel, buildCaption, generateBillPdf, generateGenericReportPdf, generateGenericReportExcel, buildGenericCaption } = require('./whatsappService');

// Per-tenant SMTP (2026-11-16) — no shared ServeOps SMTP fallback. Each tenant's own
// smtpHost/smtpPort/smtpUser/smtpPass (WhatsappConfig) builds its own transporter; callers that
// have none skip sending entirely, same convention as whatsappService's apiKey.
function buildTransporter(smtp) {
  if (!smtp?.smtpHost || !smtp?.smtpUser || !smtp?.smtpPass) return null;
  const port = Number(smtp.smtpPort) || 465;
  return nodemailer.createTransport({
    host:      smtp.smtpHost,
    port,
    secure:    port === 465,
    ignoreTLS: port === 25,
    tls:       { rejectUnauthorized: false },
    auth:      { user: smtp.smtpUser, pass: smtp.smtpPass },
  });
}

async function sendDailySalesEmail(reportData, recipients, format, smtp, includeCaption = true) {
  const transporter = buildTransporter(smtp);
  if (!transporter) {
    return [{ status: 'skipped', error: 'No SMTP configured for this company' }];
  }
  if (!recipients || recipients.length === 0) {
    return [{ status: 'skipped', error: 'No email recipients configured' }];
  }

  // Auto-send (the daily cron) passes includeCaption=false (2026-11-21, user request) — just the
  // PDF/Excel attachment, no text summary in the email body. Manual "Send Now" keeps it (unchanged).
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

  // Plain-text version of the caption (strip WhatsApp markdown)
  const textBody = caption.replace(/\*/g, '').replace(/_/g, '');

  const results = [];
  for (const r of recipients) {
    if (!r.email) {
      results.push({ name: r.name, email: null, status: 'skipped', error: 'No email configured' });
      continue;
    }
    try {
      await transporter.sendMail({
        from:        smtp.smtpUser,
        to:          r.email,
        subject:     `Daily Sales Report — ${reportData.dateFrom === reportData.dateTo ? reportData.dateFrom : `${reportData.dateFrom} to ${reportData.dateTo}`}`,
        text:        textBody,
        attachments: [{ filename, content: fileBuffer, contentType: mimeType }],
      });
      results.push({ name: r.name, email: r.email, status: 'sent' });
    } catch (err) {
      results.push({ name: r.name, email: r.email, status: 'failed', error: err.message });
    }
  }

  return results;
}

async function sendBillByEmail(billData, toEmail, smtp) {
  const transporter = buildTransporter(smtp);
  if (!transporter) throw new Error('No SMTP configured for this company');

  const subject  = `Bill Receipt — ${billData.billNo || 'ServeOps'} — ${billData.tenantName || ''}`.trim().replace(/\s+—\s*$/, '');
  // Provisional guard (2026-11-17) — same as generateBillPdf/sendBillWhatsapp: nothing is paid
  // yet at "Print Final Bill" time, so the email must not claim a payment method either.
  const paidLine = billData.isProvisional ? '' : `\nPayment: ${billData.paymentMethod || '—'}`;
  const textBody = `Dear ${billData.custName || 'Guest'},\n\nPlease find your bill receipt attached.\n\nBill No: ${billData.billNo || '—'}\nAmount: ₹${Number(billData.totalPaid || 0).toLocaleString('en-IN')}${paidLine}\n\nThank you!\n${billData.tenantName || 'Restaurant'}`;
  const fileBuffer = await generateBillPdf(billData);

  await transporter.sendMail({
    from:        `"${billData.tenantName || 'ServeOps'}" <${smtp.smtpUser}>`,
    to:          toEmail,
    subject,
    text:        textBody,
    attachments: [{ filename: `bill-${billData.billNo || 'receipt'}.pdf`, content: fileBuffer, contentType: 'application/pdf' }],
  });
}

// ─── Generic table report email — mirrors sendGenericReportWhatsapp (whatsappService.js), same
// "Export/Send" feature on every other restaurant report (2026-11-16). ──────────────────────────
async function sendGenericReportEmail(reportMeta, recipients, format, smtp) {
  const transporter = buildTransporter(smtp);
  if (!transporter) {
    return [{ status: 'skipped', error: 'No SMTP configured for this company' }];
  }
  if (!recipients || recipients.length === 0) {
    return [{ status: 'skipped', error: 'No email recipients configured' }];
  }

  const caption = buildGenericCaption({ title: reportMeta.title, subtitle: reportMeta.subtitle, rowCount: reportMeta.rows?.length });
  const textBody = caption.replace(/\*/g, '').replace(/_/g, '');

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
    if (!r.email) {
      results.push({ name: r.name, email: null, status: 'skipped', error: 'No email configured' });
      continue;
    }
    try {
      await transporter.sendMail({
        from:        smtp.smtpUser,
        to:          r.email,
        subject:     reportMeta.title || 'Report',
        text:        textBody,
        attachments: [{ filename, content: fileBuffer, contentType: mimeType }],
      });
      results.push({ name: r.name, email: r.email, status: 'sent' });
    } catch (err) {
      results.push({ name: r.name, email: r.email, status: 'failed', error: err.message });
    }
  }

  return results;
}

module.exports = { sendDailySalesEmail, sendBillByEmail, sendGenericReportEmail };
