// ========================
// EMAIL OTP SERVICE (BẢO MẬT THEO MỤC 7.2)
// - Sinh mã 6 chữ số bằng crypto.randomInt
// - Lưu HMAC-SHA256 hash với OTP_SECRET phía máy chủ (không lưu/ghi log mã rõ)
// - Thời hạn 5 phút, tối đa 5 lần nhập sai, đánh dấu used_at chống dùng lại
// - Mã mới tự động vô hiệu hóa mã cũ; giới hạn tốc độ gửi theo user & IP
// ========================

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ENV_PATH = path.join(__dirname, '..', '..', '.env');
const OTP_TTL_MS = 5 * 60 * 1000; // 5 phút
const MAX_OTP_ATTEMPTS = 5;
const DEFAULT_RESEND_COOLDOWN_MS = 30 * 1000; // 30 giây chờ giữa 2 lần gửi
const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const DEFAULT_MAX_SENDS_PER_WINDOW = 5;

let runtimeFallbackSecret = '';
const sendHistoryByUser = new Map();
const sendHistoryByIp = new Map();

function readOtpSecret() {
  if (process.env.OTP_SECRET && String(process.env.OTP_SECRET).trim().length >= 16) {
    return String(process.env.OTP_SECRET).trim();
  }
  if (fs.existsSync(ENV_PATH)) {
    try {
      for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
        const t = line.trim();
        if (t.startsWith('OTP_SECRET=')) {
          const val = t.slice('OTP_SECRET='.length).trim().replace(/^['"]|['"]$/g, '');
          if (val.length >= 16) return val;
        }
      }
    } catch {
      // ignore
    }
  }
  if (!runtimeFallbackSecret) {
    runtimeFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeFallbackSecret;
}

function hashOtp(userId, otp) {
  return crypto
    .createHmac('sha256', readOtpSecret())
    .update(`${Number(userId)}:${String(otp || '').trim()}`)
    .digest('hex');
}

function timingSafeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneTimestamps(list, nowMs, windowMs) {
  return (list || []).filter(ts => nowMs - ts < windowMs);
}

function checkSendRateLimit({
  userId,
  ip = 'unknown',
  nowMs = Date.now(),
  cooldownMs = DEFAULT_RESEND_COOLDOWN_MS,
  windowMs = DEFAULT_WINDOW_MS,
  maxSendsPerWindow = DEFAULT_MAX_SENDS_PER_WINDOW,
  enforceCooldown = true
}) {
  const userKey = `u:${Number(userId)}`;
  const ipKey = `ip:${String(ip || 'unknown')}`;

  const userTimes = pruneTimestamps(sendHistoryByUser.get(userKey), nowMs, windowMs);
  const ipTimes = pruneTimestamps(sendHistoryByIp.get(ipKey), nowMs, windowMs);

  if (enforceCooldown && userTimes.length > 0) {
    const lastSent = userTimes[userTimes.length - 1];
    const diff = nowMs - lastSent;
    if (diff < cooldownMs) {
      const retryAfterSec = Math.ceil((cooldownMs - diff) / 1000);
      return {
        allowed: false,
        code: 'OTP_COOLDOWN',
        retryAfterSec,
        message: `Vui lòng đợi ${retryAfterSec} giây trước khi gửi lại mã OTP mới.`
      };
    }
  }

  if (userTimes.length >= maxSendsPerWindow) {
    return {
      allowed: false,
      code: 'OTP_RATE_LIMITED_USER',
      retryAfterSec: Math.ceil(windowMs / 1000),
      message: 'Bạn đã yêu cầu gửi mã OTP quá nhiều lần trong 15 phút. Vui lòng thử lại sau.'
    };
  }

  if (ipTimes.length >= maxSendsPerWindow * 2) {
    return {
      allowed: false,
      code: 'OTP_RATE_LIMITED_IP',
      retryAfterSec: Math.ceil(windowMs / 1000),
      message: 'Địa chỉ IP này đã gửi quá nhiều yêu cầu OTP. Vui lòng thử lại sau.'
    };
  }

  return { allowed: true };
}

function recordSendTimestamp({ userId, ip = 'unknown', nowMs = Date.now(), windowMs = DEFAULT_WINDOW_MS }) {
  const userKey = `u:${Number(userId)}`;
  const ipKey = `ip:${String(ip || 'unknown')}`;
  const userTimes = pruneTimestamps(sendHistoryByUser.get(userKey), nowMs, windowMs);
  const ipTimes = pruneTimestamps(sendHistoryByIp.get(ipKey), nowMs, windowMs);
  userTimes.push(nowMs);
  ipTimes.push(nowMs);
  sendHistoryByUser.set(userKey, userTimes);
  sendHistoryByIp.set(ipKey, ipTimes);
}

function issueOtp(db, userId, { ttlMs = OTP_TTL_MS, nowMs = Date.now() } = {}) {
  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashOtp(userId, otp);
  const expiresAt = nowMs + ttlMs;
  const record = db.createOtpCode({ userId, otpHash, expiresAt });
  return {
    otp,
    record,
    expiresAt,
    expiresMinutes: Math.max(1, Math.round(ttlMs / 60000))
  };
}

function verifyOtp(db, userId, rawOtp, { nowMs = Date.now() } = {}) {
  const code = String(rawOtp || '').trim();
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, code: 'INVALID_FORMAT', message: 'Mã OTP phải gồm đúng 6 chữ số.' };
  }

  const latest = db.getLatestOtpCode(userId);
  if (!latest) {
    return { valid: false, code: 'OTP_NOT_FOUND', message: 'Chưa có mã OTP nào được phát hành. Vui lòng bấm gửi mã OTP.' };
  }

  if (latest.usedAt) {
    return {
      valid: false,
      code: 'OTP_ALREADY_USED',
      message: 'Mã OTP này đã được sử dụng hoặc đã bị thay thế bởi mã mới. Không thể dùng lại.'
    };
  }

  if (new Date(latest.expiresAt).getTime() <= nowMs) {
    return {
      valid: false,
      code: 'OTP_EXPIRED',
      message: 'Mã OTP đã hết hạn (quá 5 phút). Vui lòng bấm "Gửi lại mã OTP".'
    };
  }

  if ((latest.attempts || 0) >= MAX_OTP_ATTEMPTS) {
    return {
      valid: false,
      code: 'OTP_LOCKED',
      message: `Bạn đã nhập sai quá ${MAX_OTP_ATTEMPTS} lần. Mã OTP này đã bị khóa — vui lòng yêu cầu mã mới.`
    };
  }

  const expectedHash = hashOtp(userId, code);
  if (!timingSafeHexEqual(latest.otpHash, expectedHash)) {
    const updated = db.incrementOtpAttempts(latest.id);
    const remaining = Math.max(0, MAX_OTP_ATTEMPTS - (updated?.attempts || 0));
    if (remaining === 0) {
      return {
        valid: false,
        code: 'OTP_LOCKED',
        attempts: updated.attempts,
        remainingAttempts: 0,
        message: `Mã OTP không chính xác. Bạn đã hết ${MAX_OTP_ATTEMPTS} lượt thử — vui lòng yêu cầu mã OTP mới.`
      };
    }
    return {
      valid: false,
      code: 'OTP_WRONG',
      attempts: updated?.attempts || 1,
      remainingAttempts: remaining,
      message: `Mã OTP không chính xác (còn ${remaining} lần thử).`
    };
  }

  // Đánh dấu đã sử dụng (chống dùng lại OTP - TC09)
  db.markOtpUsed(latest.id);
  return {
    valid: true,
    otpId: latest.id
  };
}

function clearRateLimitForTests() {
  sendHistoryByUser.clear();
  sendHistoryByIp.clear();
}

module.exports = {
  OTP_TTL_MS,
  MAX_OTP_ATTEMPTS,
  DEFAULT_RESEND_COOLDOWN_MS,
  hashOtp,
  checkSendRateLimit,
  recordSendTimestamp,
  issueOtp,
  verifyOtp,
  clearRateLimitForTests
};
