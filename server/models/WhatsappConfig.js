'use strict';

const mongoose = require('mongoose');

const recipientSchema = new mongoose.Schema({
  name:   { type: String, required: true, trim: true },
  phone:  { type: String, required: true, trim: true },
  email:  { type: String, trim: true },
  active: { type: Boolean, default: true },
}, { _id: true });

const whatsappConfigSchema = new mongoose.Schema({
  recipients:    [recipientSchema],
  // Legacy single-schedule fields (2026-08-11) — superseded by autoSendPdf/autoSendExcel below
  // (2026-11-20), kept only so old tenant docs that predate the split still parse; new reads/writes
  // go through the split fields (see deriveSchedules() in whatsappRoutes.js / whatsappCron.js).
  autoSend:      { type: Boolean, default: false },
  autoSendTime:  { type: String, default: '22:00' },  // HH:MM in IST
  autoSendFormat: { type: String, enum: ['pdf', 'excel'], default: 'pdf' },
  // Independent PDF/Excel auto-send schedules (2026-11-20) — PDF and Excel can now auto-send at
  // different times of day, both, either, or neither.
  autoSendPdf: {
    enabled: { type: Boolean, default: false },
    time:    { type: String, default: '22:00' },  // HH:MM in IST
  },
  autoSendExcel: {
    enabled: { type: Boolean, default: false },
    time:    { type: String, default: '22:30' },  // HH:MM in IST
  },
  // Tenant's own Swiftly WhatsApp API key (2026-11-16) — messages must send from the tenant's own
  // registered number, not a shared key. No fallback to any shared/env key: if this is unset,
  // sending is skipped entirely (see whatsappService.js).
  apiKey:        { type: String, trim: true, default: '' },
  // Tenant's own SMTP credentials (2026-11-16) — same "no shared fallback" rule as apiKey above:
  // report/bill emails must send through the tenant's own mail account, not ServeOps's own SMTP.
  // If smtpHost/smtpUser/smtpPass are unset, email sending is skipped entirely (see emailService.js).
  smtpHost:      { type: String, trim: true, default: '' },
  smtpPort:      { type: Number, default: 465 },
  smtpUser:      { type: String, trim: true, default: '' },
  smtpPass:      { type: String, trim: true, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('WhatsappConfigs', whatsappConfigSchema);
