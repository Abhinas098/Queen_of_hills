'use strict';

const express    = require('express');
const router     = express.Router();
const mongoose   = require('mongoose');
const { isAuth }      = require('../middlewares/auth');
const { checkAccess } = require('../middlewares/rbac');
const { ROLES }       = require('../utils/roles');
const catchAsync      = require('../middlewares/catchAyncError');
const { sendDailySalesReport, sendGenericReportWhatsapp } = require('../utils/whatsappService');
const { sendDailySalesEmail, sendGenericReportEmail }      = require('../utils/emailService');

// Resolve the WhatsappConfigs model for the current tenant (or default connection
// in single-tenant mode) — same pattern as authController's BlackListModel fallback.
function getModel(req) {
  const db = req.tenantDB || mongoose.connection;
  return db.model('WhatsappConfigs');
}

// Returns (or creates) the single WhatsappConfig document for this tenant.
async function getOrCreateConfig(req) {
  const Model  = getModel(req);
  let config   = await Model.findOne().lean();
  if (!config) {
    const doc = await Model.create({ recipients: [] });
    config = doc.toObject();
  }
  return config;
}

// Derives the two independent PDF/Excel schedules from a config doc. Docs saved before the
// 2026-11-20 split only have the legacy single-schedule fields (autoSend/autoSendTime/
// autoSendFormat) — those are mapped onto whichever format they were already set to, so existing
// tenants keep auto-sending exactly as before until they explicitly configure the split schedules.
function deriveSchedules(config) {
  if (config?.autoSendPdf || config?.autoSendExcel) {
    return {
      pdf:   { enabled: !!config?.autoSendPdf?.enabled,   time: config?.autoSendPdf?.time   || '22:00' },
      excel: { enabled: !!config?.autoSendExcel?.enabled, time: config?.autoSendExcel?.time || '22:30' },
    };
  }
  const legacyEnabled = !!config?.autoSend;
  const legacyFormat  = config?.autoSendFormat || 'pdf';
  const legacyTime    = config?.autoSendTime   || '22:00';
  return {
    pdf:   { enabled: legacyEnabled && legacyFormat === 'pdf',   time: legacyTime },
    excel: { enabled: legacyEnabled && legacyFormat === 'excel', time: legacyTime },
  };
}

// ─── Recipient management ────────────────────────────────────────────────────

// GET /api/v1/whatsapp/recipients
router.get(
  '/recipients',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const config = await getOrCreateConfig(req);
    res.json({ success: true, status: 200, data: config.recipients });
  })
);

// POST /api/v1/whatsapp/recipients  { name, phone }
router.post(
  '/recipients',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { name, phone, email } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ success: false, status: 400, message: 'name and phone are required' });
    }

    const newRecipient = { name: name.trim(), phone: phone.trim(), active: true };
    if (email && email.trim()) newRecipient.email = email.trim();

    const Model  = getModel(req);
    const config = await Model.findOneAndUpdate(
      {},
      { $push: { recipients: newRecipient } },
      { upsert: true, new: true }
    ).lean();

    res.status(201).json({ success: true, status: 201, data: config.recipients });
  })
);

// PATCH /api/v1/whatsapp/recipients/:id  — toggle active
router.patch(
  '/recipients/:id',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { active } = req.body;
    const Model = getModel(req);

    await Model.updateOne(
      { 'recipients._id': req.params.id },
      { $set: { 'recipients.$.active': Boolean(active) } }
    );

    const config = await Model.findOne().lean();
    res.json({ success: true, status: 200, data: config.recipients });
  })
);

// DELETE /api/v1/whatsapp/recipients/:id
router.delete(
  '/recipients/:id',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const Model = getModel(req);

    await Model.updateOne(
      {},
      { $pull: { recipients: { _id: req.params.id } } }
    );

    const config = await Model.findOne().lean();
    res.json({ success: true, status: 200, data: config ? config.recipients : [] });
  })
);

// ─── Auto-send config ────────────────────────────────────────────────────────

// GET /api/v1/whatsapp/auto-config
router.get(
  '/auto-config',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const config    = await getOrCreateConfig(req);
    const schedules = deriveSchedules(config);
    res.json({
      success: true, status: 200,
      data: {
        autoSendPdf:   schedules.pdf,
        autoSendExcel: schedules.excel,
        apiKey:         config.apiKey         ?? '',
        smtpHost:       config.smtpHost       ?? '',
        smtpPort:       config.smtpPort       ?? 465,
        smtpUser:       config.smtpUser       ?? '',
        smtpPass:       config.smtpPass       ?? '',
      },
    });
  })
);

// PATCH /api/v1/whatsapp/auto-config  { autoSendPdf: {enabled,time}, autoSendExcel: {enabled,time}, apiKey, smtpHost, smtpPort, smtpUser, smtpPass }
router.patch(
  '/auto-config',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { autoSendPdf, autoSendExcel, apiKey, smtpHost, smtpPort, smtpUser, smtpPass } = req.body;
    const Model = getModel(req);
    const update = {};
    if (autoSendPdf   !== undefined) {
      update.autoSendPdf = {
        enabled: Boolean(autoSendPdf.enabled),
        time:    String(autoSendPdf.time || '22:00').trim(),
      };
    }
    if (autoSendExcel !== undefined) {
      update.autoSendExcel = {
        enabled: Boolean(autoSendExcel.enabled),
        time:    String(autoSendExcel.time || '22:30').trim(),
      };
    }
    if (apiKey        !== undefined) update.apiKey        = String(apiKey).trim();
    if (smtpHost      !== undefined) update.smtpHost      = String(smtpHost).trim();
    if (smtpPort      !== undefined) update.smtpPort      = Number(smtpPort) || 465;
    if (smtpUser      !== undefined) update.smtpUser      = String(smtpUser).trim();
    if (smtpPass      !== undefined) update.smtpPass      = String(smtpPass).trim();

    const config = await Model.findOneAndUpdate(
      {},
      { $set: update },
      { upsert: true, new: true }
    ).lean();

    const schedules = deriveSchedules(config);
    res.json({
      success: true, status: 200,
      data: {
        autoSendPdf:   schedules.pdf,
        autoSendExcel: schedules.excel,
        apiKey:         config.apiKey   ?? '',
        smtpHost:       config.smtpHost ?? '',
        smtpPort:       config.smtpPort ?? 465,
        smtpUser:       config.smtpUser ?? '',
        smtpPass:       config.smtpPass ?? '',
      },
    });
  })
);

// ─── Send ────────────────────────────────────────────────────────────────────

// POST /api/v1/whatsapp/send-daily-sales
// Body: { dateFrom, dateTo, totals, mtd, apd, rowCount, rows? }
// Sends to all ACTIVE recipients stored in this tenant's WhatsappConfig.
router.post(
  '/send-daily-sales',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount, rows, format } = req.body;

    if (!dateFrom || !dateTo || !totals) {
      return res.status(400).json({ success: false, status: 400, message: 'dateFrom, dateTo and totals are required' });
    }

    if (!req.tenant?.whatsappReportEnabled) {
      return res.status(403).json({ success: false, status: 403, message: 'WhatsApp reporting is not enabled for this company' });
    }

    const config     = await getOrCreateConfig(req);
    const recipients = (config.recipients || []).filter((r) => r.active);

    const results = await sendDailySalesReport(
      { dateFrom, dateTo, totals, mtd: mtd || 0, mtdPrevMonth: mtdPrevMonth || 0, apd: apd || 0, rowCount: rowCount || 1, rows: Array.isArray(rows) ? rows : [], tenant: req.tenant },
      recipients,
      format || 'pdf',
      config.apiKey
    );

    const allSent    = results.every((r) => r.status === 'sent');
    const anySent    = results.some((r) => r.status === 'sent');
    const statusCode = allSent ? 200 : anySent ? 207 : 500;

    return res.status(statusCode).json({
      success: anySent,
      status: statusCode,
      message: allSent ? 'Report sent successfully' : anySent ? 'Partially sent' : 'No recipients or all failed',
      results,
    });
  })
);

// ─── Email send ──────────────────────────────────────────────────────────────

// POST /api/v1/whatsapp/send-daily-sales-email
router.post(
  '/send-daily-sales-email',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount, rows, format } = req.body;

    if (!dateFrom || !dateTo || !totals) {
      return res.status(400).json({ success: false, status: 400, message: 'dateFrom, dateTo and totals are required' });
    }

    if (!req.tenant?.emailReportEnabled) {
      return res.status(403).json({ success: false, status: 403, message: 'Email reporting is not enabled for this company' });
    }

    const config     = await getOrCreateConfig(req);
    const recipients = (config.recipients || []).filter((r) => r.active && r.email);

    const results = await sendDailySalesEmail(
      { dateFrom, dateTo, totals, mtd: mtd || 0, mtdPrevMonth: mtdPrevMonth || 0, apd: apd || 0, rowCount: rowCount || 1, rows: Array.isArray(rows) ? rows : [], tenant: req.tenant },
      recipients,
      format || 'pdf',
      { smtpHost: config.smtpHost, smtpPort: config.smtpPort, smtpUser: config.smtpUser, smtpPass: config.smtpPass }
    );

    const allSent    = results.every((r) => r.status === 'sent');
    const anySent    = results.some((r) => r.status === 'sent');
    const statusCode = allSent ? 200 : anySent ? 207 : 500;

    return res.status(statusCode).json({
      success: anySent,
      status: statusCode,
      message: allSent ? 'Email sent successfully' : anySent ? 'Partially sent' : 'No recipients or all failed',
      results,
    });
  })
);

// ─── Generic report send (2026-11-16) — "Export/Send" on every other restaurant report, reusing
// this tenant's same WhatsApp API key / SMTP config and recipients list as Daily Sales Report
// above. Does not touch /send-daily-sales or /send-daily-sales-email — those stay exactly as
// they were. Body: { title, subtitle?, columns, rows, totalsRow?, format }.

// POST /api/v1/whatsapp/send-report
router.post(
  '/send-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { title, subtitle, columns, rows, totalsRow, format } = req.body;

    if (!title || !Array.isArray(columns) || !Array.isArray(rows)) {
      return res.status(400).json({ success: false, status: 400, message: 'title, columns and rows are required' });
    }

    if (!req.tenant?.whatsappReportEnabled) {
      return res.status(403).json({ success: false, status: 403, message: 'WhatsApp reporting is not enabled for this company' });
    }

    const config     = await getOrCreateConfig(req);
    const recipients = (config.recipients || []).filter((r) => r.active);

    const results = await sendGenericReportWhatsapp(
      { title, subtitle, columns, rows, totalsRow },
      recipients,
      format || 'pdf',
      config.apiKey
    );

    const allSent    = results.every((r) => r.status === 'sent');
    const anySent    = results.some((r) => r.status === 'sent');
    const statusCode = allSent ? 200 : anySent ? 207 : 500;

    return res.status(statusCode).json({
      success: anySent,
      status: statusCode,
      message: allSent ? 'Report sent successfully' : anySent ? 'Partially sent' : 'No recipients or all failed',
      results,
    });
  })
);

// POST /api/v1/whatsapp/send-report-email
router.post(
  '/send-report-email',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }),
  catchAsync(async (req, res) => {
    const { title, subtitle, columns, rows, totalsRow, format } = req.body;

    if (!title || !Array.isArray(columns) || !Array.isArray(rows)) {
      return res.status(400).json({ success: false, status: 400, message: 'title, columns and rows are required' });
    }

    if (!req.tenant?.emailReportEnabled) {
      return res.status(403).json({ success: false, status: 403, message: 'Email reporting is not enabled for this company' });
    }

    const config     = await getOrCreateConfig(req);
    const recipients = (config.recipients || []).filter((r) => r.active && r.email);

    const results = await sendGenericReportEmail(
      { title, subtitle, columns, rows, totalsRow },
      recipients,
      format || 'pdf',
      { smtpHost: config.smtpHost, smtpPort: config.smtpPort, smtpUser: config.smtpUser, smtpPass: config.smtpPass }
    );

    const allSent    = results.every((r) => r.status === 'sent');
    const anySent    = results.some((r) => r.status === 'sent');
    const statusCode = allSent ? 200 : anySent ? 207 : 500;

    return res.status(statusCode).json({
      success: anySent,
      status: statusCode,
      message: allSent ? 'Email sent successfully' : anySent ? 'Partially sent' : 'No recipients or all failed',
      results,
    });
  })
);

module.exports = router;
