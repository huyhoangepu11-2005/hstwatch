// ========================
// ADMIN ACCOUNT PROTECTION: MFA/2FA (RFC 6238 TOTP) + STRONG PASSWORD POLICY
// - TOTP 6 chữ số tương thích Google Authenticator / Authy (thuần Node.js crypto)
// - Mã dự phòng (Backup Recovery Codes) dùng 1 lần
// - Chính sách mật khẩu quản trị: > 12 ký tự (tối thiểu 13), đủ hoa/thường/số/đặc biệt
// - Không tái sử dụng 5 mật khẩu gần nhất + Chu kỳ đổi mật khẩu 90 ngày
// ========================

const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASSWORD_EXPIRY_DAYS = 90;
const MIN_ADMIN_PASSWORD_LENGTH = 13;

function generateBase32Secret(byteLength = 20) {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret) {
  const cleaned = String(secret || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotp(secret, timestamp = Date.now(), stepSec = 30, digits = 6) {
  const key = decodeBase32(secret);
  const counter = Math.floor(timestamp / 1000 / stepSec);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % Math.pow(10, digits);
  return String(otp).padStart(digits, '0');
}

function verifyTotp(token, secret, window = 1, timestamp = Date.now()) {
  const clean = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean) || !secret) return false;

  const cleanBuf = Buffer.from(clean, 'utf8');
  for (let delta = -window; delta <= window; delta++) {
    const expected = generateTotp(secret, timestamp + delta * 30 * 1000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === cleanBuf.length && crypto.timingSafeEqual(expectedBuf, cleanBuf)) {
      return true;
    }
  }
  return false;
}

function getTotpRemainingSeconds(timestamp = Date.now(), stepSec = 30) {
  return stepSec - (Math.floor(timestamp / 1000) % stepSec);
}

function buildOtpAuthUri({ secret, accountName, issuer = 'CHRONO LUXE Admin' }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

function generateBackupCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const partA = crypto.randomBytes(2).toString('hex').toUpperCase();
    const partB = crypto.randomBytes(2).toString('hex').toUpperCase();
    codes.push(`${partA}-${partB}`);
  }
  return codes;
}

function validateStrongPassword(password, isPrivileged = false) {
  const raw = String(password || '');
  const minLen = isPrivileged ? MIN_ADMIN_PASSWORD_LENGTH : 8;
  const errors = [];

  if (raw.length < minLen) {
    errors.push(
      isPrivileged
        ? `Mật khẩu tài khoản quản trị phải dài hơn 12 ký tự (tối thiểu ${MIN_ADMIN_PASSWORD_LENGTH} ký tự).`
        : `Mật khẩu phải có ít nhất ${minLen} ký tự.`
    );
  }
  if (!/[A-Z]/.test(raw)) errors.push('Phải có ít nhất 1 chữ cái viết HOA (A-Z).');
  if (!/[a-z]/.test(raw)) errors.push('Phải có ít nhất 1 chữ cái viết thường (a-z).');
  if (!/[0-9]/.test(raw)) errors.push('Phải có ít nhất 1 chữ số (0-9).');
  if (isPrivileged && !/[^A-Za-z0-9]/.test(raw)) {
    errors.push('Tài khoản quản trị phải có ít nhất 1 ký tự đặc biệt (!@#$%^&*...).');
  }

  let score = 0;
  if (raw.length >= 8) score += 20;
  if (raw.length >= 13) score += 20;
  if (/[A-Z]/.test(raw)) score += 15;
  if (/[a-z]/.test(raw)) score += 15;
  if (/[0-9]/.test(raw)) score += 15;
  if (/[^A-Za-z0-9]/.test(raw)) score += 15;

  return {
    valid: errors.length === 0,
    score: Math.min(100, score),
    errors
  };
}

function getPasswordExpiryInfo(passwordChangedAt) {
  const changed = passwordChangedAt ? new Date(passwordChangedAt).getTime() : Date.now();
  const ageDays = Math.floor((Date.now() - changed) / (24 * 60 * 60 * 1000));
  const remainingDays = Math.max(0, PASSWORD_EXPIRY_DAYS - ageDays);
  return {
    ageDays,
    maxAgeDays: PASSWORD_EXPIRY_DAYS,
    remainingDays,
    expired: ageDays >= PASSWORD_EXPIRY_DAYS,
    warningSoon: remainingDays <= 14 && remainingDays > 0
  };
}

module.exports = {
  PASSWORD_EXPIRY_DAYS,
  MIN_ADMIN_PASSWORD_LENGTH,
  generateBase32Secret,
  generateTotp,
  verifyTotp,
  getTotpRemainingSeconds,
  buildOtpAuthUri,
  generateBackupCodes,
  validateStrongPassword,
  getPasswordExpiryInfo
};
