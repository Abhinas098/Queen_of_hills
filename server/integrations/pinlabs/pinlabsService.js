const { callPinelabs } = require("./pinlabsClient");
const PinelabsSession = require("../../models/PinelabsSession");

// Payment mode codes per Pine Labs spec
const MODE_CODES = {
  "DEBIT CARD":  "1",
  "CREDIT CARD": "1",
  "UPI":         "10",
};

// Every enabled terminal for this tenant, newest-schema first. Falls back to the deprecated single
// pinelabsConfig (tenants not yet re-entered into pinelabsTerminals via Edit Company), then to the
// global .env terminal, each exposed as a single-entry list so callers never special-case them.
function getTerminals(tenant) {
  const list = (tenant?.pinelabsTerminals || [])
    .filter((t) => t?.enabled && t.merchantId && t.securityToken && t.storeId)
    .map((t) => ({
      terminalId:    String(t._id),
      name:          t.name || "",
      merchantId:    t.merchantId,
      securityToken: t.securityToken,
      storeId:       t.storeId,
      clientId:      t.clientId || "",
      environment:   t.environment || "uat",
    }));
  if (list.length) return list;

  const cfg = tenant?.pinelabsConfig;
  if (cfg?.enabled && cfg.merchantId && cfg.securityToken && cfg.storeId) {
    return [{
      terminalId:    "legacy",
      name:          "",
      merchantId:    cfg.merchantId,
      securityToken: cfg.securityToken,
      storeId:       cfg.storeId,
      clientId:      cfg.clientId || "",
      environment:   cfg.environment || "uat",
    }];
  }

  if (process.env.PINLABS_MERCHANT_ID && process.env.PINLABS_SECURITY_TOKEN && process.env.PINLABS_STORE_ID) {
    return [{
      terminalId:    "env",
      name:          "",
      merchantId:    process.env.PINLABS_MERCHANT_ID,
      securityToken: process.env.PINLABS_SECURITY_TOKEN,
      storeId:       process.env.PINLABS_STORE_ID,
      clientId:      process.env.PINLABS_CLIENT_ID || "",
      environment:   process.env.PINLABS_ENV || "uat",
    }];
  }

  return [];
}

// Resolves one specific terminal's credentials. terminalId is optional only when the tenant has
// exactly one enabled terminal (keeps single-terminal tenants' existing flow untouched).
function getCredentials(tenant, terminalId) {
  const terminals = getTerminals(tenant);
  if (!terminals.length) return null;
  if (terminalId) return terminals.find((t) => t.terminalId === String(terminalId)) || null;
  return terminals.length === 1 ? terminals[0] : null;
}

function uploadCredentialFields(creds) {
  const f = { MerchantID: creds.merchantId, SecurityToken: creds.securityToken, StoreID: creds.storeId };
  if (creds.clientId) f.ClientID = creds.clientId;
  return f;
}

function txnCredentialFields(creds) {
  const f = { MerchantID: creds.merchantId, SecurityToken: creds.securityToken, StoreId: creds.storeId };
  if (creds.clientId) f.ClientId = creds.clientId;
  return f;
}

function generateTxnNumber() {
  return `PLTXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function getTerminalAmount(amountRupees, mode, payment) {
  if (mode === "SPLIT") {
    const card = Number(payment?.debitCardAmount || 0) + Number(payment?.creditCardAmount || 0);
    const upi  = Number(payment?.upiAmount || 0);
    return Math.round((card + upi) * 100);
  }
  return Math.round(Number(amountRupees) * 100);
}

function getAllowedPaymentMode(mode, payment) {
  if (mode === "SPLIT") {
    const modes = [];
    if ((Number(payment?.debitCardAmount) + Number(payment?.creditCardAmount)) > 0) modes.push("1");
    if (Number(payment?.upiAmount) > 0) modes.push("10");
    return modes.join("|");
  }
  return MODE_CODES[mode] || "1";
}

async function initiateTransaction({ tenant, amountRupees, mode, payment, userId, terminalId }) {
  const creds = getCredentials(tenant, terminalId);
  if (!creds) throw new Error(terminalId ? "Selected Pine Labs terminal is not configured" : "Pine Labs is not configured for this company");

  const amountPaise = getTerminalAmount(amountRupees, mode, payment);
  if (amountPaise <= 0) throw new Error("Terminal amount must be greater than zero");

  const allowedMode = getAllowedPaymentMode(mode, payment);
  const txnNumber = generateTxnNumber();

  const body = {
    ...uploadCredentialFields(creds),
    TransactionNumber: txnNumber,
    SequenceNumber: 1,
    AllowedPaymentMode: allowedMode,
    Amount: String(amountPaise),
    UserID: String(userId || ""),
    AutoCancelDurationInMinutes: Number(process.env.PINLABS_AUTO_CANCEL_MINUTES) || 5,
  };

  const result = await callPinelabs("UploadBilledTransaction", body, creds.environment, tenant?.tenantId || "");

  if (result.ResponseCode !== 0 || !result.PlutusTransactionReferenceID) {
    throw new Error(result.ResponseMessage || "Pine Labs rejected the transaction");
  }

  const ptrid = String(result.PlutusTransactionReferenceID);

  await PinelabsSession.create({
    transactionNumber: txnNumber,
    status: "PENDING",
    ptrid,
    amount: amountRupees,
    mode,
    terminalId: creds.terminalId,
  });

  return { transactionNumber: txnNumber, ptrid, status: "PENDING", amount: amountRupees, mode };
}

async function getTransactionStatus({ tenant, transactionNumber }) {
  const session = await PinelabsSession.findOne({ transactionNumber });
  if (!session) return null;

  if (session.status !== "PENDING") return session.toObject();

  const creds = getCredentials(tenant, session.terminalId);
  if (!creds) throw new Error("Pine Labs is not configured for this company");

  const body = {
    ...txnCredentialFields(creds),
    PlutusTransactionReferenceID: session.ptrid,
  };

  const result = await callPinelabs("GetCloudBasedTxnStatus", body, creds.environment, tenant?.tenantId || "");

  if (result.ResponseCode === 0 && /APPROVED/i.test(result.ResponseMessage || "")) {
    const tags = {};
    (result.TransactionData || []).forEach(({ Tag, Value }) => { tags[Tag] = Value; });

    session.status           = "APPROVED";
    session.rrn              = tags["RRN"] || "";
    session.approvalCode     = tags["ApprovalCode"] || "";
    session.cardType         = tags["Card Type"] || "";
    session.cardNumberMasked = tags["Card Number"] || "";
    session.acquirerName     = tags["Acquirer Name"] || "";
    session.tid              = tags["TID"] || "";
    session.batchNumber      = tags["BatchNumber"] || "";
    session.expiresAt        = new Date(Date.now() + 300_000);
    await session.save();
  } else if (/DECLINE|FAIL|CANCEL/i.test(result.ResponseMessage || "")) {
    session.status = "DECLINED";
    session.reason = result.ResponseMessage || "DECLINED";
    session.expiresAt = new Date(Date.now() + 300_000);
    await session.save();
  }

  return session.toObject();
}

async function cancelTransaction({ tenant, transactionNumber }) {
  const session = await PinelabsSession.findOne({ transactionNumber });
  if (!session) return null;

  const creds = getCredentials(tenant, session.terminalId);
  if (!creds) throw new Error("Pine Labs is not configured for this company");

  const body = {
    ...txnCredentialFields(creds),
    PlutusTransactionReferenceID: session.ptrid,
    Amount: String(Math.round(Number(session.amount) * 100)),
  };

  const result = await callPinelabs("CancelTransaction", body, creds.environment, tenant?.tenantId || "");

  if (result.ResponseCode !== 0) throw new Error(result.ResponseMessage || "Cancel failed");

  session.status = "DECLINED";
  session.reason = "CANCELLED";
  session.expiresAt = new Date(Date.now() + 300_000);
  await session.save();

  return session.toObject();
}

module.exports = { initiateTransaction, getTransactionStatus, cancelTransaction, getCredentials, getTerminals };
