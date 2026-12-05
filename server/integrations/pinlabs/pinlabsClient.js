const PinelabsApiLog = require("../../models/PinelabsApiLog");

const UAT_BASE  = "https://instore-ism.uat.pinelabs.com/api/CloudBasedIntegration/V1/";
const PROD_BASE = process.env.PINLABS_PROD_BASE_URL || "https://www.plutuscloudservice.in:8201/API/CloudBasedIntegration/V1/";

function getBaseUrl(environment) {
  return environment === "production" ? PROD_BASE : UAT_BASE;
}

async function persistLog(entry) {
  try {
    await PinelabsApiLog.create(entry);
  } catch (err) {
    console.error("[PINELABS] Failed to persist API log:", err.message);
  }
}

async function callPinelabs(path, body, environment = "uat", tenantId = "") {
  const base = getBaseUrl(environment);
  const url  = base.endsWith("/") ? base + path : base + "/" + path;

  const { SecurityToken, ...redactedBody } = body;
  const logBase = {
    path,
    request: { ...redactedBody, SecurityToken: "***" },
    transactionNumber: body.TransactionNumber || null,
    ptrid: String(body.PlutusTransactionReferenceID || ""),
    storeId: body.StoreID || body.StoreId || "",
    merchantId: body.MerchantID || "",
    tenantId,
  };

  console.info(`[PINELABS] ${path} <- ${JSON.stringify(logBase.request)}`);

  const start = Date.now();
  let httpStatus = null;
  let rawText = "";

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    httpStatus = res.status;
    rawText = await res.text();

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      await persistLog({ ...logBase, httpStatus, response: rawText, success: false, errorMessage: `HTTP ${httpStatus} non-JSON`, durationMs: Date.now() - start });
      throw new Error(`Pine Labs returned non-JSON response (HTTP ${httpStatus})`);
    }

    if (!res.ok) {
      await persistLog({ ...logBase, httpStatus, response: parsed, success: false, errorMessage: `HTTP ${httpStatus}`, durationMs: Date.now() - start });
      throw new Error(`Pine Labs terminal service error: HTTP ${httpStatus}`);
    }

    console.info(`[PINELABS] ${path} -> ${rawText}`);
    await persistLog({ ...logBase, httpStatus, response: parsed, success: true, durationMs: Date.now() - start });
    return parsed;

  } catch (err) {
    if (httpStatus === null) {
      await persistLog({ ...logBase, httpStatus: null, response: null, success: false, errorMessage: err.message, durationMs: Date.now() - start });
    }
    throw err;
  }
}

module.exports = { callPinelabs };
