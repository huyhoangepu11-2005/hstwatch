// ========================
// GOOGLE IDENTITY SERVICES — BACKEND ID TOKEN VERIFICATION (RS256 JWKS)
// - Xác minh chữ ký RSA-SHA256 bằng khóa công khai chính thức của Google (JWKS)
// - Kiểm tra nghiêm ngặt: alg, kid, aud (GOOGLE_CLIENT_ID), iss, exp, email_verified, sub
// - Không tin email do trình duyệt tự khai báo; dùng sub làm google_id duy nhất
// ========================

const crypto = require('crypto');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ENV_PATH = path.join(__dirname, '..', '..', '.env');
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

let jwksCache = {
  keys: [],
  expiresAt: 0
};

function readEnvFile() {
  const out = {};
  if (!fs.existsSync(ENV_PATH)) return out;
  try {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const idx = t.indexOf('=');
      if (idx === -1) continue;
      const k = t.slice(0, idx).trim();
      let v = t.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (k) out[k] = v;
    }
  } catch {
    // ignore
  }
  return out;
}

function getGoogleConfig() {
  const envFile = readEnvFile();
  const clientId = String(process.env.GOOGLE_CLIENT_ID || envFile.GOOGLE_CLIENT_ID || '').trim();
  return {
    clientId,
    configured: Boolean(clientId)
  };
}

function saveGoogleClientId(clientIdInput) {
  const existing = readEnvFile();
  const cleanClientId = String(clientIdInput || '').trim();
  const merged = {
    ...existing,
    GOOGLE_CLIENT_ID: cleanClientId
  };
  const lines = [
    '# ==========================================================',
    '# HSTWATCH / CHRONO LUXE — GOOGLE IDENTITY + GMAIL SMTP OTP',
    '# 1) Google Client ID: https://console.cloud.google.com/apis/credentials',
    '# 2) Gmail App Password (16 ký tự): https://myaccount.google.com/apppasswords',
    '# =========================================================='
  ];
  for (const [k, v] of Object.entries(merged)) {
    lines.push(`${k}=${v}`);
  }
  fs.writeFileSync(ENV_PATH, `${lines.join('\n')}\n`, 'utf8');
  return getGoogleConfig();
}

function base64UrlDecode(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function fetchGoogleJwks(forceRefresh = false) {
  if (!forceRefresh && jwksCache.keys.length > 0 && Date.now() < jwksCache.expiresAt) {
    return Promise.resolve(jwksCache.keys);
  }
  return new Promise((resolve, reject) => {
    const req = https.get(GOOGLE_JWKS_URL, { timeout: 10000 }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return reject(new Error(`Không thể tải Google JWKS (HTTP ${res.statusCode})`));
        }
        try {
          const parsed = JSON.parse(body);
          if (!Array.isArray(parsed.keys) || parsed.keys.length === 0) {
            return reject(new Error('Google JWKS không hợp lệ.'));
          }
          const cacheControl = String(res.headers['cache-control'] || '');
          const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
          const ttlMs = (maxAgeMatch ? Number(maxAgeMatch[1]) : 3600) * 1000;
          jwksCache = {
            keys: parsed.keys,
            expiresAt: Date.now() + Math.max(60000, Math.min(ttlMs, 6 * 3600 * 1000))
          };
          resolve(jwksCache.keys);
        } catch (err) {
          reject(new Error(`Lỗi phân tích Google JWKS: ${err.message}`));
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Hết thời gian kết nối tới Google JWKS.'));
    });
    req.on('error', reject);
  });
}

async function verifyGoogleIdToken(idToken, options = {}) {
  const expectedClientId = String(options.clientId || getGoogleConfig().clientId || '').trim();
  if (!expectedClientId) {
    return {
      valid: false,
      code: 'GOOGLE_NOT_CONFIGURED',
      message: 'Hệ thống chưa được cấu hình GOOGLE_CLIENT_ID. Vui lòng thiết lập trong Admin Security hoặc file .env.'
    };
  }

  const token = String(idToken || '').trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(p => !p)) {
    return { valid: false, code: 'MALFORMED_TOKEN', message: 'Google ID Token không đúng định dạng JWT.' };
  }

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));
  } catch {
    return { valid: false, code: 'MALFORMED_TOKEN', message: 'Không thể giải mã phần đầu/nội dung Google ID Token.' };
  }

  if (header.alg !== 'RS256' || !header.kid) {
    return { valid: false, code: 'INVALID_ALG', message: 'Thuật toán chữ ký Google ID Token không hợp lệ (yêu cầu RS256).' };
  }

  // 1. Lấy khóa công khai JWK khớp kid (hỗ trợ custom jwksProvider khi kiểm thử đơn vị)
  let keys;
  try {
    keys = typeof options.jwksProvider === 'function'
      ? await options.jwksProvider(false)
      : await fetchGoogleJwks(false);
  } catch (err) {
    return { valid: false, code: 'JWKS_FETCH_FAILED', message: `Không thể tải khóa công khai Google: ${err.message}` };
  }

  let jwk = keys.find(k => k.kid === header.kid);
  if (!jwk && typeof options.jwksProvider !== 'function') {
    try {
      keys = await fetchGoogleJwks(true);
      jwk = keys.find(k => k.kid === header.kid);
    } catch {
      // handled below
    }
  }
  if (!jwk) {
    return { valid: false, code: 'UNKNOWN_KID', message: 'Chữ ký Google ID Token không khớp khóa công khai của Google.' };
  }

  // 2. Xác minh chữ ký mật mã RSA-SHA256
  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const signature = base64UrlDecode(parts[2]);
    signatureValid = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return { valid: false, code: 'INVALID_SIGNATURE', message: 'Chữ ký Google ID Token không hợp lệ!' };
  }

  // 3. Kiểm tra iss, aud, exp, nbf
  if (!VALID_ISSUERS.has(String(payload.iss || ''))) {
    return { valid: false, code: 'INVALID_ISSUER', message: 'Nguồn phát hành Google ID Token (iss) không hợp lệ.' };
  }

  if (String(payload.aud || '') !== expectedClientId) {
    return { valid: false, code: 'INVALID_AUDIENCE', message: 'Google ID Token không thuộc ứng dụng này (sai Client ID / aud).' };
  }

  const nowSec = Math.floor((options.nowMs || Date.now()) / 1000);
  const expSec = Number(payload.exp || 0);
  if (!Number.isFinite(expSec) || expSec <= nowSec) {
    return { valid: false, code: 'TOKEN_EXPIRED', message: 'Google ID Token đã hết hạn. Vui lòng đăng nhập Google lại.' };
  }

  if (payload.nbf && Number(payload.nbf) > nowSec + 60) {
    return { valid: false, code: 'TOKEN_NOT_YET_VALID', message: 'Google ID Token chưa đến thời điểm hiệu lực.' };
  }

  // 4. Kiểm tra định danh sub và email_verified
  const sub = String(payload.sub || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';

  if (!sub || !email) {
    return { valid: false, code: 'MISSING_CLAIMS', message: 'Google ID Token thiếu thông tin định danh (sub/email).' };
  }

  if (!emailVerified) {
    return {
      valid: false,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Email của tài khoản Google này chưa được Google xác minh (email_verified = false). Không thể tiếp tục.'
    };
  }

  return {
    valid: true,
    profile: {
      googleId: sub,
      email,
      fullName: String(payload.name || '').trim() || email.split('@')[0],
      avatar: String(payload.picture || '').trim(),
      emailVerified: true
    }
  };
}

module.exports = {
  getGoogleConfig,
  saveGoogleClientId,
  verifyGoogleIdToken,
  fetchGoogleJwks
};
