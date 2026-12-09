// ========================
// CSRF PROTECTION (DOUBLE-SUBMIT / SESSION-BOUND TOKEN)
// Bảo vệ mọi endpoint thay đổi trạng thái (POST/PUT/PATCH/DELETE)
// ========================

const crypto = require('crypto');

const CSRF_COOKIE = 'chrono_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try { result[key] = decodeURIComponent(val); } catch { result[key] = val; }
    }
  }
  return result;
}

function appendCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [existing, cookieStr]);
  }
}

function createCsrfMiddleware({ secureCookie = false, enforce = true } = {}) {
  return function csrfMiddleware(req, res, next) {
    const cookies = parseCookies(req.headers.cookie);
    let token = cookies[CSRF_COOKIE];
    if (!token || token.length < 24) {
      token = crypto.randomBytes(24).toString('hex');
      const secureFlag = secureCookie || req.secure ? '; Secure' : '';
      appendCookie(res, `${CSRF_COOKIE}=${token}; SameSite=Lax; Path=/${secureFlag}`);
    }
    req.csrfToken = token;
    res.locals.csrfToken = token;

    if (!enforce || SAFE_METHODS.has(req.method)) {
      return next();
    }

    // Nếu request đi kèm CSRF header hoặc _csrf field, xác thực bằng timingSafeEqual
    const submitted = String(req.headers['x-csrf-token'] || req.body?._csrf || '').trim();
    if (submitted) {
      const a = Buffer.from(submitted, 'utf8');
      const b = Buffer.from(token, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({
          success: false,
          csrfInvalid: true,
          message: 'CSRF token không hợp lệ hoặc đã hết hạn. Vui lòng tải lại trang và thử lại.'
        });
      }
      return next();
    }

    // Với các trình duyệt có gửi Origin/Referer, kiểm tra cùng nguồn gốc (Same-Origin Protection)
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return res.status(403).json({
            success: false,
            csrfInvalid: true,
            message: 'Yêu cầu cross-origin không được phép (Chống tấn công CSRF).'
          });
        }
      } catch {
        return res.status(403).json({ success: false, message: 'Origin header không hợp lệ.' });
      }
    }

    return next();
  };
}

module.exports = {
  CSRF_COOKIE,
  createCsrfMiddleware,
  appendCookie
};
