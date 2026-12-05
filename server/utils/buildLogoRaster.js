'use strict';

const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const Jimp = require('jimp');

// Bounding box the logo is fitted into (sized originally for 80mm thermal paper).
const LOGO_MAX_WIDTH = 300;
const LOGO_MAX_HEIGHT = 150;

// Resolves a stored branding.logo value (e.g. "/uploads/logos/foo.png", saved by
// uploadLogo.js/superAdminController.js) to an absolute path on this server's own disk — the same
// uploads dir server/app.js serves statically.
function resolveLogoPath(logoUrl) {
  if (!logoUrl || typeof logoUrl !== 'string') return null;
  const relative = logoUrl.replace(/^\/?uploads\//, '');
  // Must follow the same UPLOADS_DIR override as app.js/uploadLogo.js — see app.js's
  // uploadsPath comment (offline Electron app redirects uploads to a writable per-user folder).
  return path.join(process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'), relative);
}

// Fetches a remote logo over HTTP(S) into a Buffer (2026-08-17). Originally added for the Print
// Agent .exe running on a separate till PC; that agent and the ESC/POS print path were removed on
// 2026-12-01, and loadLogoPngBuffer now only serves whatsappService.js. Kept because a logo
// value can still be an absolute URL.
function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https://') ? https : http;
    const req = lib.get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Logo fetch failed: HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Logo fetch timed out')));
  });
}

// Loads a tenant's logo and converts it to a fitted PNG buffer on a white canvas. Two things a naive "just resize it" approach would get wrong for a real
// mix of tenant logos:
//
// 1. Aspect ratio — some tenants' logos are round, some square/rectangular. scaleToFit() fits
//    within the box on whichever axis is the tighter constraint and never stretches/crops, so a
//    circular logo stays circular instead of getting squashed into a square.
// 2. Transparency — a round logo is almost always a square PNG with a transparent surround.
//    Compositing onto an opaque white canvas FIRST keeps the transparent corners white instead of
//    black when the consumer ignores alpha.
//
// Returns a Buffer, or null if there's no logo configured, the file is missing, or the format
// isn't one Jimp can decode (PNG/JPEG/BMP — not SVG/WEBP; uploadLogo.js allows those for the
// on-screen branding use case; a tenant on one of those formats gets null here).
async function loadLogoPngBuffer(logoUrl) {
  if (!logoUrl || typeof logoUrl !== 'string') return null;
  const isRemote = /^https?:\/\//i.test(logoUrl);

  if (!isRemote) {
    const absPath = resolveLogoPath(logoUrl);
    if (!absPath || !fs.existsSync(absPath)) return null;
  }

  try {
    const source = isRemote ? await Jimp.read(await fetchBuffer(logoUrl)) : await Jimp.read(resolveLogoPath(logoUrl));
    const fitted = source.scaleToFit(LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT);
    const canvas = new Jimp(LOGO_MAX_WIDTH, fitted.bitmap.height, 0xffffffff);
    const offsetX = Math.floor((LOGO_MAX_WIDTH - fitted.bitmap.width) / 2);
    canvas.composite(fitted, offsetX, 0);
    return await canvas.getBufferAsync(Jimp.MIME_PNG);
  } catch (err) {
    console.warn('[Print] Logo load/convert failed:', err.message);
    return null;
  }
}

module.exports = { loadLogoPngBuffer };
