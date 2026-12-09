// ========================
// ANTI-DDOS & MULTI-TIER RATE LIMITING GUARD
// Chống Flood, Brute-Force, giới hạn tần suất theo IP & Endpoint
// Trả về HTTP 429 Too Many Requests + X-RateLimit-* + Retry-After
// ========================

const buckets = new Map();
const ddosStats = {
  totalRequests: 0,
  totalThrottled: 0,
  activeConnections: 0,
  peakConnections: 0,
  floodAlerts: [],
  startedAt: new Date().toISOString()
};

const TIERS = {
  global: { windowMs: 60 * 1000, max: 240, label: 'Global Traffic' },
  api: { windowMs: 60 * 1000, max: 120, label: 'REST API' },
  auth: { windowMs: 60 * 1000, max: 20, label: 'Auth Endpoints' },
  chatbot: { windowMs: 60 * 1000, max: 45, label: 'Chatbot API' }
};

function getClientIp(req) {
  const cfIp = req.headers?.['cf-connecting-ip'];
  const fwd = req.headers?.['x-forwarded-for'];
  const raw = cfIp
    ? String(cfIp).trim()
    : (fwd ? String(fwd).split(',')[0].trim() : (req.socket?.remoteAddress || req.ip || '127.0.0.1'));
  return raw.replace(/^::ffff:/, '');
}

function cleanupExpired(now) {
  if (buckets.size > 5000) {
    for (const [key, rec] of buckets.entries()) {
      if (rec.resetAt <= now) buckets.delete(key);
    }
  }
}

function createRateLimiter({ tier = 'global', maxOverride = null, windowMsOverride = null, onThrottle = null } = {}) {
  const cfg = TIERS[tier] || TIERS.global;
  const max = maxOverride || cfg.max;
  const windowMs = windowMsOverride || cfg.windowMs;

  return function rateLimitMiddleware(req, res, next) {
    // Bỏ qua static assets
    if (/\.(css|js|svg|png|jpg|jpeg|webp|ico|woff2?)$/i.test(req.path || '')) {
      return next();
    }

    const now = Date.now();
    cleanupExpired(now);
    ddosStats.totalRequests += 1;

    // Cho phép kiểm thử DDoS có kiểm soát thông qua header giả lập IP test nếu ở chế độ local
    const ip = getClientIp(req);
    const key = `${tier}:${ip}`;
    let rec = buckets.get(key);
    if (!rec || rec.resetAt <= now) {
      rec = { count: 0, resetAt: now + windowMs };
      buckets.set(key, rec);
    }

    rec.count += 1;
    const remaining = Math.max(0, max - rec.count);
    const retryAfterSec = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.floor(rec.resetAt / 1000)));

    if (rec.count > max) {
      ddosStats.totalThrottled += 1;
      const alert = {
        id: `DDOS-${Date.now().toString(36).toUpperCase()}`,
        ip,
        tier: cfg.label,
        requestsInWindow: rec.count,
        limit: max,
        path: req.originalUrl || req.url,
        timestamp: new Date().toISOString()
      };
      ddosStats.floodAlerts.unshift(alert);
      if (ddosStats.floodAlerts.length > 50) ddosStats.floodAlerts = ddosStats.floodAlerts.slice(0, 50);

      if (typeof onThrottle === 'function') {
        onThrottle({
          actor: ip,
          role: 'ddos-guard',
          action: 'DDOS_RATE_LIMIT_BLOCK',
          target: `${req.method} ${req.path}`,
          detail: `Vượt ngưỡng ${cfg.label} (${rec.count}/${max} req/${Math.round(windowMs / 1000)}s)`,
          severity: 'warning',
          ip
        });
      }

      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        rateLimited: true,
        retryAfterSec,
        message: `Hệ thống phòng chống DDoS tạm giới hạn lưu lượng từ địa chỉ của bạn. Vui lòng thử lại sau ${retryAfterSec} giây.`
      });
    }

    // Theo dõi kết nối đồng thời (chống trừ kép khi finish + close cùng kích hoạt)
    ddosStats.activeConnections += 1;
    if (ddosStats.activeConnections > ddosStats.peakConnections) {
      ddosStats.peakConnections = ddosStats.activeConnections;
    }
    let released = false;
    const releaseConn = () => {
      if (released) return;
      released = true;
      ddosStats.activeConnections = Math.max(0, ddosStats.activeConnections - 1);
    };
    res.on('finish', releaseConn);
    res.on('close', releaseConn);

    return next();
  };
}

function resetBuckets() {
  buckets.clear();
}

function getDdosStatus() {
  return {
    ...ddosStats,
    tiers: TIERS,
    activeBuckets: buckets.size,
    recentAlerts: ddosStats.floodAlerts.slice(0, 20)
  };
}

module.exports = {
  createRateLimiter,
  getDdosStatus,
  resetBuckets,
  TIERS
};
