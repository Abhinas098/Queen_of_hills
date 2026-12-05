'use strict';

const cron      = require('node-cron');
const mongoose  = require('mongoose');
const { getTenantModel } = require('../config/adminDb');
const { getTenantDB }    = require('../config/tenantDb');
const { sendDailySalesReport } = require('../utils/whatsappService');
const { sendDailySalesEmail }  = require('../utils/emailService');
const { generateInventoryReportsExcel } = require('../utils/inventoryReportService');
const { withoutPosHeldBills } = require('../utils/posHeldBill');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istNow() {
  return new Date(Date.now() + IST_OFFSET_MS);
}

function istTodayKey() {
  return istNow().toISOString().slice(0, 10);
}

function istDayStart(dateStr) {
  return new Date(`${dateStr}T00:00:00+05:30`);
}

function istDayEnd(dateStr) {
  return new Date(`${dateStr}T23:59:59.999+05:30`);
}

// Same calendar date, one month back (2026-11-18) — mirrors reportController.js's
// shiftDateKeyBackOneMonth exactly (day-of-month clamped to the previous month's own last day);
// duplicated here rather than required cross-file since this cron job has no existing dependency
// on reportController.js and every other date helper in this file is already a local duplicate
// of its reportController.js counterpart (istDayStart/istDayEnd/normalizePm/round2).
function shiftDateKeyBackOneMonth(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const base = new Date(y, m - 2, 1);
  const lastDayOfTargetMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const result = new Date(base.getFullYear(), base.getMonth(), Math.min(d, lastDayOfTargetMonth));
  const yy = result.getFullYear();
  const mm = String(result.getMonth() + 1).padStart(2, '0');
  const dd = String(result.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function normalizePm(m) {
  const k = String(m || '').toLowerCase();
  if (k === 'check')     return 'cheque';
  if (k === 'hoadvance') return 'advance';
  return k;
}

function round2(n) { return Math.round(n * 100) / 100; }

// Derives the two independent PDF/Excel schedules from a config doc — mirrors
// deriveSchedules() in whatsappRoutes.js (duplicated rather than required cross-file, same
// reasoning as the other date helpers above). Docs saved before the 2026-11-20 split only have the
// legacy single-schedule fields; those map onto whichever format they were already set to.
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

async function computeTodayTotals(tenantConn, todayKey) {
  const PosTransaction = tenantConn.model('PosTransactions');

  const OrderModel = tenantConn.model('Orders');
  const allTxs = await PosTransaction.find({
    status: { $ne: 'void' },
    paidAt: { $gte: istDayStart(todayKey), $lte: istDayEnd(todayKey) },
  }).populate({ path: 'order', populate: { path: 'items', populate: { path: 'menuItem', select: 'category isLiquor' } }, select: 'items guests' }).lean();
  const txs = await withoutPosHeldBills(allTxs, OrderModel);

  let foodSale = 0, beverageSale = 0, liquorSale = 0, subtotal = 0, taxAmount = 0, pax = 0;
  const collections = { cash: 0, card: 0, upi: 0, btc: 0 };

  for (const tx of txs) {
    const liveItems = (tx.order?.items || []).filter((i) => i.status !== 'cancelled');
    const rawTotal  = liveItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const netBasis  = Number(tx.subtotal) || rawTotal;

    for (const item of liveItems) {
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      const netAmt    = rawTotal > 0 ? lineTotal / rawTotal * netBasis : 0;
      const cat       = (item.isOpenItem ? (item.category || '') : (item.menuItem?.category || '')).toLowerCase();
      // Liquor Sale (2026-11-29) — mirrors getDailySalesReport's own bucketing in
      // reportController.js: MenuItem.isLiquor overrides the plain category check.
      if (item.menuItem?.isLiquor) liquorSale += netAmt;
      else if (cat === 'beverage') beverageSale += netAmt;
      else foodSale += netAmt;
    }

    subtotal  += Number(tx.subtotal)  || 0;
    taxAmount += Number(tx.taxAmount) || 0;
    pax       += Number(tx.order?.guests) || 1;

    if (tx.splitPayments?.length) {
      tx.splitPayments.forEach((sp) => {
        const k = normalizePm(sp.method);
        if (collections[k] !== undefined) collections[k] += Number(sp.amount) || 0;
      });
    } else {
      const k = normalizePm(tx.paymentMethod);
      if (collections[k] !== undefined) collections[k] += Number(tx.totalPaid) || 0;
    }
  }

  const grossSale = round2(subtotal + taxAmount);
  const apc       = pax > 0 ? round2(grossSale / pax) : 0;

  // MTD
  const monthStart = `${todayKey.slice(0, 7)}-01`;
  const mtdTxs = await PosTransaction.find({
    status: { $ne: 'void' },
    paidAt: { $gte: istDayStart(monthStart), $lte: istDayEnd(todayKey) },
  }).select('subtotal taxAmount order orders paymentMethod isProvisional provisionalSplit').lean();
  const mtd = round2((await withoutPosHeldBills(mtdTxs, OrderModel)).reduce((s, t) => s + (Number(t.subtotal) || 0) + (Number(t.taxAmount) || 0), 0));

  // MTD (Last Month) — same formula as mtd above, shifted one calendar month back (2026-11-18).
  const prevMonthKey   = shiftDateKeyBackOneMonth(todayKey);
  const prevMonthStart = `${prevMonthKey.slice(0, 7)}-01`;
  const mtdPrevMonthTxs = await PosTransaction.find({
    status: { $ne: 'void' },
    paidAt: { $gte: istDayStart(prevMonthStart), $lte: istDayEnd(prevMonthKey) },
  }).select('subtotal taxAmount order orders paymentMethod isProvisional provisionalSplit').lean();
  const mtdPrevMonth = round2((await withoutPosHeldBills(mtdPrevMonthTxs, OrderModel)).reduce((s, t) => s + (Number(t.subtotal) || 0) + (Number(t.taxAmount) || 0), 0));

  return {
    totals: {
      foodSale:     round2(foodSale),
      beverageSale: round2(beverageSale),
      liquorSale:   round2(liquorSale),
      netSale:      round2(subtotal),
      tax:          round2(taxAmount),
      grossSale,
      cash:   round2(collections.cash),
      card:   round2(collections.card),
      upi:    round2(collections.upi),
      btc:    round2(collections.btc),
      pax,
      apc,
    },
    mtd,
    mtdPrevMonth,
    apd: grossSale,
  };
}

// fmt: 'pdf' | 'excel' — whichever schedule (autoSendPdf / autoSendExcel) just came due.
// includeInventory: only true once per tenant per tick, so firing both schedules in the same
// minute (or on different days via sendInventoryIfDue's date-dedup) doesn't double-send it.
async function runAutoSendForTenant(tenant, conn, config, fmt, includeInventory) {
  try {
    const activeRecipients = (config.recipients || []).filter((r) => r.active);
    if (!activeRecipients.length) return;

    const todayKey = istTodayKey();
    const { totals, mtd, mtdPrevMonth, apd } = await computeTodayTotals(conn, todayKey);

    const reportData = { dateFrom: todayKey, dateTo: todayKey, totals, mtd, mtdPrevMonth, apd, rowCount: 1, tenant };

    if (tenant.whatsappReportEnabled) {
      const waResults = await sendDailySalesReport(reportData, activeRecipients, fmt, config.apiKey, false);
      const waSent    = waResults.filter((r) => r.status === 'sent').length;
      const waFailed  = waResults.filter((r) => r.status === 'failed').length;
      console.log(`[WhatsApp Cron] ${tenant.name} (${tenant.tenantId}) [${fmt}]: WA ${waSent} sent, ${waFailed} failed`);
    }

    const smtp = { smtpHost: config.smtpHost, smtpPort: config.smtpPort, smtpUser: config.smtpUser, smtpPass: config.smtpPass };

    if (tenant.emailReportEnabled) {
      const emailRecipients = activeRecipients.filter((r) => r.email);
      if (emailRecipients.length) {
        const emailResults = await sendDailySalesEmail(reportData, emailRecipients, fmt, smtp, false);
        const emailSent    = emailResults.filter((r) => r.status === 'sent').length;
        const emailFailed  = emailResults.filter((r) => r.status === 'failed').length;
        console.log(`[Email Cron]    ${tenant.name} (${tenant.tenantId}) [${fmt}]: Email ${emailSent} sent, ${emailFailed} failed`);
      }
    }

    if (includeInventory && tenant.emailInventoryReportEnabled && tenant.restaurantInventoryLedgerEnabled) {
      const emailRecipients = activeRecipients.filter((r) => r.email);
      if (emailRecipients.length) {
        await runInventoryEmailForTenant(tenant, conn, todayKey, emailRecipients, smtp);
      }
    }
  } catch (err) {
    console.error(`[WhatsApp Cron] Error for tenant ${tenant.tenantId}:`, err.message);
  }
}

async function runInventoryEmailForTenant(tenant, conn, todayKey, emailRecipients, smtp) {
  try {
    // Tenant's own SMTP (2026-11-16) — no shared ServeOps SMTP fallback; skip if unset.
    if (!smtp?.smtpHost || !smtp?.smtpUser || !smtp?.smtpPass) {
      console.log(`[Inventory Email] ${tenant.name} (${tenant.tenantId}): skipped — no SMTP configured`);
      return;
    }

    const fileBuffer = await generateInventoryReportsExcel(conn, todayKey, tenant.name);
    const filename   = `inventory-reports-${todayKey}.xlsx`;
    const mimeType   = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const subject    = `Inventory Reports — ${todayKey} — ${tenant.name}`;
    const textBody   = `Please find attached the Daily Entry, Opening Stock, and Closing Stock reports for ${todayKey}.`;

    const nodemailer = require('nodemailer');
    const smtpPort    = Number(smtp.smtpPort) || 465;
    const transporter = nodemailer.createTransport({
      host:      smtp.smtpHost,
      port:      smtpPort,
      secure:    smtpPort === 465,
      ignoreTLS: smtpPort === 25,
      tls:       { rejectUnauthorized: false },
      auth:      { user: smtp.smtpUser, pass: smtp.smtpPass },
    });

    let sent = 0, failed = 0;
    for (const r of emailRecipients) {
      if (!r.email) continue;
      try {
        await transporter.sendMail({
          from:        smtp.smtpUser,
          to:          r.email,
          subject,
          text:        textBody,
          attachments: [{ filename, content: fileBuffer, contentType: mimeType }],
        });
        sent++;
      } catch (e) {
        failed++;
        console.error(`[Inventory Email] Failed for ${r.email} (${tenant.tenantId}):`, e.message);
      }
    }
    console.log(`[Inventory Email] ${tenant.name} (${tenant.tenantId}): ${sent} sent, ${failed} failed`);
  } catch (err) {
    console.error(`[Inventory Email] Error for tenant ${tenant.tenantId}:`, err.message);
  }
}

// tenantId -> IST date-key last sent, so the inventory email (not split by PDF/Excel) fires at
// most once per tenant per day even though the PDF and Excel schedules can land in separate ticks.
const inventorySentDateByTenant = new Map();

function startWhatsappCron() {
  // Runs every minute — checks current IST HH:MM against each tenant's autoSendPdf.time /
  // autoSendExcel.time independently, so PDF and Excel can auto-send at different times of day.
  cron.schedule('* * * * *', async () => {
    const istTime  = istNow().toISOString().slice(11, 16); // "HH:MM"
    const todayKey = istTodayKey();

    try {
      const Tenant = getTenantModel();
      // Only query tenants that have whatsappReportEnabled — avoids loading every tenant's DB
      const tenants = await Tenant.find({ active: true, $or: [{ whatsappReportEnabled: true }, { emailReportEnabled: true }, { emailInventoryReportEnabled: true }] }).lean();

      for (const tenant of tenants) {
        try {
          const conn   = await getTenantDB(tenant);
          const config = await conn.model('WhatsappConfigs').findOne().lean();
          if (!config) continue;

          const schedules = deriveSchedules(config);
          const dueFormats = [];
          if (schedules.pdf.enabled   && schedules.pdf.time   === istTime) dueFormats.push('pdf');
          if (schedules.excel.enabled && schedules.excel.time === istTime) dueFormats.push('excel');
          if (!dueFormats.length) continue;

          const inventoryAlreadySentToday = inventorySentDateByTenant.get(tenant.tenantId) === todayKey;

          for (let i = 0; i < dueFormats.length; i++) {
            const includeInventory = i === 0 && !inventoryAlreadySentToday;
            await runAutoSendForTenant(tenant, conn, config, dueFormats[i], includeInventory);
          }
          if (!inventoryAlreadySentToday) inventorySentDateByTenant.set(tenant.tenantId, todayKey);
        } catch (err) {
          console.error(`[WhatsApp Cron] Config check failed for ${tenant.tenantId}:`, err.message);
        }
      }
    } catch (err) {
      console.error('[WhatsApp Cron] Failed to fetch tenants:', err.message);
    }
  });

  console.log('[WhatsApp Cron] Scheduled — checks every minute for auto-send (independent PDF/Excel schedules)');
}

module.exports = { startWhatsappCron };
