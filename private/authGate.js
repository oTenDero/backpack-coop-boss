'use strict';

const crypto = require('crypto');

// Server-side salted scrypt digest used only when process.env.ACCESS_PASSCODE is unset.
// Set ACCESS_PASSCODE in environment secrets to override without changing code.
const DEFAULT_PASSCODE_SALT = 'efc85390e072ee545cf9900c88b91f3a';
const DEFAULT_PASSCODE_HASH = Buffer.from(
  '1cbaa6d749b399995f607a69e9fd3e76b0507d87e625ac88d624eed2216e1745',
  'hex'
);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_MAX_FAILURES = 12;

const SESSION_SIGNING_KEY = (() => {
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  return crypto.randomBytes(32);
})();

const failedAttemptsByIp = new Map();

function getClientIp(req) {
  const xff = req && req.headers && req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  const addr = req && req.socket && req.socket.remoteAddress;
  return String(addr || 'unknown').slice(0, 64);
}

function checkAuthRateLimit(ip, now = Date.now()) {
  const rec = failedAttemptsByIp.get(ip);
  if (!rec) return { allowed: true, retryAfterSec: 0 };
  if (now - rec.windowStart >= RATE_WINDOW_MS) {
    failedAttemptsByIp.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (rec.failures >= RATE_MAX_FAILURES) {
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - rec.windowStart)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordAuthFailure(ip, now = Date.now()) {
  let rec = failedAttemptsByIp.get(ip);
  if (!rec || now - rec.windowStart >= RATE_WINDOW_MS) {
    rec = { windowStart: now, failures: 0 };
    failedAttemptsByIp.set(ip, rec);
  }
  rec.failures += 1;
  // Bound map size to prevent memory growth from spoofed IPs
  if (failedAttemptsByIp.size > 2000) {
    for (const [k, v] of failedAttemptsByIp.entries()) {
      if (now - v.windowStart >= RATE_WINDOW_MS) failedAttemptsByIp.delete(k);
    }
  }
}

function resetAuthFailure(ip) {
  failedAttemptsByIp.delete(ip);
}

function verifyPasscode(candidateInput) {
  if (typeof candidateInput !== 'string') return false;
  const candidate = candidateInput.trim();
  if (!candidate || candidate.length > 128) return false;

  const envOverride = String(process.env.ACCESS_PASSCODE || '').trim();
  if (envOverride.length > 0) {
    const expectedDigest = crypto.createHash('sha256').update(envOverride, 'utf8').digest();
    const actualDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();
    return crypto.timingSafeEqual(expectedDigest, actualDigest);
  }

  try {
    const derived = crypto.scryptSync(candidate, DEFAULT_PASSCODE_SALT, 32);
    if (derived.length !== DEFAULT_PASSCODE_HASH.length) return false;
    return crypto.timingSafeEqual(derived, DEFAULT_PASSCODE_HASH);
  } catch {
    return false;
  }
}

function signSessionToken(now = Date.now()) {
  const payload = {
    iat: now,
    exp: now + SESSION_TTL_MS,
    nonce: crypto.randomBytes(12).toString('hex')
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64, 'utf8')
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySessionToken(token, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== trimmed.lastIndexOf('.')) return false;

  const payloadB64 = trimmed.slice(0, dotIdx);
  const sigB64 = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || now >= payload.exp) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractBearerToken(req) {
  const authHeader = req && req.headers && req.headers.authorization;
  if (typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+([A-Za-z0-9._-]+)$/.exec(authHeader.trim());
  return match ? match[1] : '';
}

function readJsonBody(req, maxBytes = 4096) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

module.exports = {
  getClientIp,
  checkAuthRateLimit,
  recordAuthFailure,
  resetAuthFailure,
  verifyPasscode,
  signSessionToken,
  verifySessionToken,
  extractBearerToken,
  readJsonBody
};
