const express = require('express');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const db = require('./database');
const waf = require('./security/waf');
const ddosGuard = require('./security/ddosGuard');
const tlsSec = require('./security/tls');
const csrfSec = require('./security/csrf');
const googleService = require('./src/services/google.service');
const otpService = require('./src/services/otp.service');
const emailService = require('./src/services/email.service');

const STORE_HTTP_PORT = Number(process.env.PORT || process.env.STORE_PORT || 5001);
const STORE_HTTPS_PORT = Number(process.env.STORE_HTTPS_PORT || 5443);
const ADMIN_HTTP_PORT = Number(process.env.ADMIN_PORT || 5002);
const ADMIN_HTTPS_PORT = Number(process.env.ADMIN_HTTPS_PORT || 5444);
const FORCE_HTTPS = process.env.FORCE_HTTPS === 'true';

function createStorefrontApp(options = {}) {
  const app = express();
  const forceHttps = options.forceHttps ?? FORCE_HTTPS;
  const httpsPort = options.httpsPort ?? STORE_HTTPS_PORT;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  // Health check endpoint cho Render / Cloud Load Balancer
  app.get('/healthz', (req, res) => res.status(200).json({ ok: true, service: 'hstwatch-storefront' }));

  // 1. Tầng vận chuyển HTTPS, HSTS & CSP chống Mixed Content (Slide 10)
  app.use(tlsSec.createTransportSecurityMiddleware({ httpsPort, forceHttps }));

  // Đo thời gian phản hồi
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (...args) => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      if (!res.headersSent) res.setHeader('X-Response-Time', `${durationMs.toFixed(2)}ms`);
      return origWriteHead(...args);
    };
    next();
  });

  // 2. Tài nguyên tĩnh kèm Cache-Control chuẩn CDN (Slide 5 — giảm tải máy chủ gốc)
  app.use(express.static(path.join(__dirname, 'public'), {
    etag: true,
    maxAge: '7d',
    setHeaders: (res, filePath) => {
      if (/\.(css|js|png|jpg|jpeg|webp|svg|woff2?)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      }
    }
  }));

  // 3. Giới hạn kích thước payload chống DDoS bộ nhớ (Slide 5)
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));

  // 4. Phòng chống DDoS & Rate Limiting đa tầng (Slide 5)
  app.use(ddosGuard.createRateLimiter({
    tier: 'global',
    onThrottle: (ev) => db.addAuditLog(ev)
  }));

  // 5. Tường lửa Ứng dụng Web — WAF (Slide 3)
  app.use(waf.createWafMiddleware({
    onEvent: (ev) => db.addAuditLog(ev)
  }));

  // 6. Chống CSRF (Slide 9)
  app.use(csrfSec.createCsrfMiddleware({ enforce: true }));

  // ========================
  // PERSISTENT SESSION STORE & PENDING OTP TRANSACTION STATE (MỤC 5, 6, 7)
  // ========================
  const SESSION_COOKIE = 'chrono_store_sid';
  const PENDING_COOKIE = 'chrono_pending_otp';
  const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
  const PENDING_TTL_MS = 15 * 60 * 1000;
  const pendingTransactions = new Map(); // txId -> { userId, nextUrl, expiresAt }

  const googleVerifyOptions = options.googleVerifyOptions || {};
  const emailServiceOptions = options.emailServiceOptions || {};
  const otpPolicyOptions = options.otpPolicyOptions || {};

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

  // Tạo phiên mới bền vững (session regeneration chống session fixation)
  function createSession(user) {
    const sessionId = crypto.randomBytes(32).toString('hex');
    db.createPersistentSession({
      sessionId,
      userId: user.id,
      expiresAt: Date.now() + SESSION_TTL_MS
    });
    return sessionId;
  }

  function getSessionUser(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (!token) return null;
    const sess = db.getPersistentSession(token);
    if (!sess) return null;
    // Chỉ cấp quyền cho tài khoản ở trạng thái active (từ chối pending / disabled)
    const user = db.getUserById(sess.userId, { includePending: false });
    if (!user || user.status !== 'active') {
      db.deletePersistentSession(token);
      return null;
    }
    req.sessionToken = token;
    return user;
  }

  function createPendingTransaction(userId, nextUrl = '/') {
    const txId = crypto.randomBytes(24).toString('hex');
    pendingTransactions.set(txId, {
      userId: Number(userId),
      nextUrl: getSafeRedirect(nextUrl),
      expiresAt: Date.now() + PENDING_TTL_MS
    });
    return txId;
  }

  function getPendingContext(req) {
    const cookies = parseCookies(req.headers.cookie);
    const txId = cookies[PENDING_COOKIE];
    if (!txId) return null;
    const tx = pendingTransactions.get(txId);
    if (!tx || tx.expiresAt <= Date.now()) {
      pendingTransactions.delete(txId);
      return null;
    }
    const user = db.getUserById(tx.userId, { includePending: true });
    if (!user || user.status === 'disabled') {
      pendingTransactions.delete(txId);
      return null;
    }
    return { txId, tx, user };
  }

  function setSessionCookie(req, res, token) {
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`
    );
  }

  function clearSessionCookie(req, res) {
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
    );
  }

  function setPendingCookie(req, res, txId) {
    const maxAgeSec = Math.floor(PENDING_TTL_MS / 1000);
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${PENDING_COOKIE}=${encodeURIComponent(txId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`
    );
  }

  function clearPendingCookie(req, res) {
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${PENDING_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
    );
  }

  function getSafeRedirect(target) {
    const raw = String(target || '').trim();
    if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login') || raw.startsWith('/otp')) {
      return '/';
    }
    return raw;
  }

  // Gắn user và thông tin hệ thống vào template EJS (tự động giữ đúng tên miền đang truy cập)
  app.use((req, res, next) => {
    req.user = getSessionUser(req);
    req.pendingCtx = req.user ? null : getPendingContext(req);
    res.locals.currentUser = req.user;
    const rawHost = String(req.hostname || 'localhost').toLowerCase();
    const adminHost = rawHost === 'localhost' || rawHost === '127.0.0.1'
      ? rawHost
      : (rawHost.startsWith('admin.') ? rawHost : `admin.${rawHost.replace(/^www\./, '')}`);
    res.locals.adminPortalUrl = options.adminPortalUrl
      ? options.adminPortalUrl
      : (req.secure
          ? `https://${adminHost}:${ADMIN_HTTPS_PORT}`
          : `http://${adminHost}:${ADMIN_HTTP_PORT}`);
    res.locals.httpsStoreUrl = `https://${rawHost}:${httpsPort}`;
    res.locals.isHttps = Boolean(req.secure);
    next();
  });

  // Bảo vệ trang riêng tư & API (TC12: tài khoản pending bị từ chối truy cập)
  function requireAuth(req, res, next) {
    if (req.user && req.user.status === 'active') return next();
    if (req.pendingCtx && req.pendingCtx.user.status === 'pending') {
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_PENDING',
          message: 'Tài khoản của bạn đang ở trạng thái chờ xác thực OTP Gmail (pending). Vui lòng hoàn tất xác thực OTP trước khi truy cập.'
        });
      }
      return res.redirect('/otp');
    }
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập bằng tài khoản Google để thực hiện thao tác này!' });
    }
    const nextUrl = getSafeRedirect(req.originalUrl);
    const query = nextUrl && nextUrl !== '/' ? `?next=${encodeURIComponent(nextUrl)}` : '';
    return res.redirect(`/login${query}`);
  }

  app.locals.STATUS_LABELS = db.STATUS_LABELS;
  app.locals.INQUIRY_STATUS_LABELS = db.INQUIRY_STATUS_LABELS;
  app.locals.TICKET_STATUS_LABELS = db.TICKET_STATUS_LABELS;
  app.locals.SHIPPING_METHODS = db.SHIPPING_METHODS;
  app.locals.PROMO_CODES = db.PROMO_CODES;

  // ========================
  // AUTH: GOOGLE IDENTITY SERVICES (ID TOKEN) + EMAIL OTP (MỤC 6)
  // ========================
  const authRateLimiter = ddosGuard.createRateLimiter({
    tier: 'auth',
    onThrottle: (ev) => db.addAuditLog(ev)
  });

  app.get('/login', (req, res) => {
    if (req.user) {
      return res.redirect(getSafeRedirect(req.query.next));
    }
    const gCfg = googleService.getGoogleConfig();
    const sCfg = emailService.getSmtpConfig();
    res.render('login', {
      nextUrl: getSafeRedirect(req.query.next),
      googleClientId: googleVerifyOptions.clientId || gCfg.clientId,
      googleConfigured: Boolean(googleVerifyOptions.clientId || gCfg.configured),
      smtpConfigured: sCfg.configured
    });
  });

  // Trang nhập mã OTP 6 chữ số (dành riêng cho tài khoản pending sau khi Google xác thực ID Token)
  app.get('/otp', (req, res) => {
    if (req.user) {
      return res.redirect('/');
    }
    if (!req.pendingCtx || req.pendingCtx.user.status !== 'pending') {
      return res.redirect('/login');
    }
    const sCfg = emailService.getSmtpConfig();
    const latestOtp = db.getLatestOtpCode(req.pendingCtx.user.id);
    const hasActiveOtp = Boolean(latestOtp && !latestOtp.usedAt && new Date(latestOtp.expiresAt).getTime() > Date.now());
    const remainSec = hasActiveOtp
      ? Math.max(0, Math.floor((new Date(latestOtp.expiresAt).getTime() - Date.now()) / 1000))
      : 0;

    res.render('otp', {
      pendingUser: req.pendingCtx.user,
      nextUrl: req.pendingCtx.tx.nextUrl || '/',
      smtpConfigured: sCfg.configured,
      hasActiveOtp,
      remainSec
    });
  });

  // 1) POST /api/auth/google — Nhận Google ID Token, xác minh tại Backend & phân nhánh pending / active / disabled
  app.post('/api/auth/google', authRateLimiter, async (req, res) => {
    const credential = String(req.body?.credential || req.body?.idToken || '').trim();
    const nextUrl = getSafeRedirect(req.body?.next);

    if (!credential) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_TOKEN',
        message: 'Thiếu Google ID Token từ giao diện đăng nhập Google.'
      });
    }

    const verified = await googleService.verifyGoogleIdToken(credential, googleVerifyOptions);
    if (!verified.valid) {
      db.addAuditLog({
        actor: 'guest',
        role: 'guest',
        action: 'GOOGLE_TOKEN_REJECTED',
        target: '/api/auth/google',
        detail: `Từ chối Google ID Token (${verified.code}): ${verified.message}`,
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      const statusCode = verified.code === 'GOOGLE_NOT_CONFIGURED' ? 503 : 401;
      return res.status(statusCode).json({
        success: false,
        code: verified.code,
        message: verified.message
      });
    }

    const { profile } = verified;
    const upsertRes = db.upsertGoogleUserBySub(profile);
    if (upsertRes.error) {
      db.addAuditLog({
        actor: profile.email,
        role: 'guest',
        action: 'GOOGLE_AUTH_BLOCKED',
        target: profile.email,
        detail: `${upsertRes.code || 'BLOCKED'}: ${upsertRes.error}`,
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      return res.status(403).json({
        success: false,
        code: upsertRes.code || 'ACCOUNT_BLOCKED',
        message: upsertRes.error
      });
    }

    const { user, isNew } = upsertRes;
    if (['super_admin', 'editor', 'auditor'].includes(user.role)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_HOST_REQUIRED',
        message: 'Tài khoản Quản trị viên phải đăng nhập tại Cổng Quản trị tách biệt (Admin Host :5002 có 2FA).'
      });
    }

    // Tài khoản đã active (chính sách: chỉ yêu cầu OTP lần đầu đăng ký; lần sau đăng nhập thẳng qua Google OAuth)
    if (user.status === 'active') {
      if (req.sessionToken) db.deletePersistentSession(req.sessionToken);
      clearPendingCookie(req, res);
      const newSessionId = createSession(user);
      setSessionCookie(req, res, newSessionId);

      db.addAuditLog({
        actor: user.username,
        role: user.role,
        action: 'GOOGLE_LOGIN_ACTIVE',
        target: user.email,
        detail: `Đăng nhập Google OAuth thành công (sub=${user.googleId.slice(0, 8)}…)`,
        severity: 'success',
        ip: waf.normalizeIp(req)
      });

      return res.json({
        success: true,
        status: 'active',
        user,
        redirect: nextUrl,
        message: 'Đăng nhập bằng tài khoản Google thành công!'
      });
    }

    // Tài khoản mới hoặc đang pending -> KHÔNG cấp session đăng nhập đầy đủ; tạo phiên chờ xác thực OTP
    if (req.sessionToken) db.deletePersistentSession(req.sessionToken);
    clearSessionCookie(req, res);
    const txId = createPendingTransaction(user.id, nextUrl);
    setPendingCookie(req, res, txId);

    db.addAuditLog({
      actor: user.username,
      role: user.role,
      action: isNew ? 'GOOGLE_PENDING_CREATED' : 'GOOGLE_PENDING_RESUMED',
      target: user.email,
      detail: `Xác minh Google ID Token thành công; tài khoản ở trạng thái pending chờ xác thực OTP Gmail`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });

    return res.status(isNew ? 201 : 200).json({
      success: true,
      status: 'pending',
      requiresOtp: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatar: user.avatar,
        status: 'pending'
      },
      redirect: '/otp',
      message: 'Xác thực Google thành công! Vui lòng hoàn tất bước xác nhận mã OTP gửi về Gmail của bạn.'
    });
  });

  // Helper dùng chung cho /api/auth/send-otp và /api/auth/resend-otp
  async function handleOtpDispatch(req, res, { isResend = false } = {}) {
    const pendingCtx = req.pendingCtx || getPendingContext(req);
    if (!pendingCtx || pendingCtx.user.status !== 'pending') {
      return res.status(401).json({
        success: false,
        code: 'NO_PENDING_VERIFICATION',
        message: 'Không có phiên đăng nhập Google đang chờ xác thực OTP. Vui lòng đăng nhập Google lại.'
      });
    }

    const { user } = pendingCtx;
    const ip = waf.normalizeIp(req);
    const rateCheck = otpService.checkSendRateLimit({
      userId: user.id,
      ip,
      cooldownMs: otpPolicyOptions.cooldownMs ?? otpService.DEFAULT_RESEND_COOLDOWN_MS,
      maxSendsPerWindow: otpPolicyOptions.maxSendsPerWindow ?? 5,
      enforceCooldown: isResend || Boolean(db.getLatestOtpCode(user.id))
    });
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        code: rateCheck.code,
        retryAfterSec: rateCheck.retryAfterSec,
        message: rateCheck.message
      });
    }

    const ttlMs = otpPolicyOptions.ttlMs ?? otpService.OTP_TTL_MS;
    const issued = otpService.issueOtp(db, user.id, { ttlMs });
    const mailRes = await emailService.sendOtpEmailStrict(
      { to: user.email, otp: issued.otp, expiresMinutes: issued.expiresMinutes },
      emailServiceOptions
    );

    // TC15: Nếu SMTP lỗi hoặc chưa cấu hình -> tuyệt đối KHÔNG báo gửi thành công giả
    if (!mailRes.sent) {
      db.markOtpUsed(issued.record.id);
      db.addAuditLog({
        actor: user.username,
        role: user.role,
        action: 'EMAIL_OTP_FAILED',
        target: user.email,
        detail: `Gửi email OTP thất bại (${mailRes.code}): ${mailRes.error}`,
        severity: 'danger',
        ip
      });
      return res.status(503).json({
        success: false,
        code: mailRes.code,
        message: mailRes.error
      });
    }

    otpService.recordSendTimestamp({ userId: user.id, ip });
    db.addAuditLog({
      actor: user.username,
      role: user.role,
      action: isResend ? 'EMAIL_OTP_RESENT' : 'EMAIL_OTP_SENT',
      target: user.email,
      detail: `Đã gửi mã OTP 6 chữ số tới Gmail đã xác minh qua ${mailRes.deliveredVia} (không ghi mã OTP vào log)`,
      severity: 'info',
      ip
    });

    return res.json({
      success: true,
      email: user.email,
      expiresSec: Math.floor(ttlMs / 1000),
      cooldownSec: Math.ceil((otpPolicyOptions.cooldownMs ?? otpService.DEFAULT_RESEND_COOLDOWN_MS) / 1000),
      message: `Đã gửi mã OTP 6 chữ số tới hộp thư Gmail ${user.email}. Vui lòng kiểm tra Hộp thư đến (hoặc Thư rác/Spam).`
    });
  }

  // 2) POST /api/auth/send-otp
  app.post('/api/auth/send-otp', authRateLimiter, (req, res) => handleOtpDispatch(req, res, { isResend: false }));

  // 3) POST /api/auth/resend-otp
  app.post('/api/auth/resend-otp', authRateLimiter, (req, res) => handleOtpDispatch(req, res, { isResend: true }));

  // 4) POST /api/auth/verify-otp — Kiểm tra OTP, kích hoạt tài khoản active & tái tạo session ID mới
  app.post('/api/auth/verify-otp', authRateLimiter, (req, res) => {
    const pendingCtx = req.pendingCtx || getPendingContext(req);
    if (!pendingCtx || pendingCtx.user.status !== 'pending') {
      return res.status(401).json({
        success: false,
        code: 'NO_PENDING_VERIFICATION',
        message: 'Phiên xác thực OTP không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập Google lại.'
      });
    }

    const { txId, tx, user } = pendingCtx;
    const otpInput = String(req.body?.otp || '').replace(/\s+/g, '');
    const fullNameInput = String(req.body?.fullName || '').trim();
    const nowMs = typeof otpPolicyOptions.nowProvider === 'function' ? otpPolicyOptions.nowProvider() : Date.now();

    const check = otpService.verifyOtp(db, user.id, otpInput, { nowMs });
    if (!check.valid) {
      const statusMap = {
        INVALID_FORMAT: 400,
        OTP_NOT_FOUND: 400,
        OTP_EXPIRED: 400,
        OTP_ALREADY_USED: 400,
        OTP_WRONG: 401,
        OTP_LOCKED: 429
      };
      db.addAuditLog({
        actor: user.username,
        role: user.role,
        action: 'EMAIL_OTP_VERIFY_FAILED',
        target: user.email,
        detail: `Xác thực OTP thất bại (${check.code})`,
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      return res.status(statusMap[check.code] || 400).json({
        success: false,
        code: check.code,
        attempts: check.attempts,
        remainingAttempts: check.remainingAttempts,
        message: check.message
      });
    }

    // Kích hoạt tài khoản (pending -> active, ghi verified_at)
    const activated = db.activateGoogleUser(user.id, { fullName: fullNameInput || undefined });
    if (activated.error) {
      return res.status(403).json({ success: false, message: activated.error });
    }

    // Hủy phiên pending và TÁI TẠO session ID hoàn toàn mới (chống Session Fixation)
    pendingTransactions.delete(txId);
    clearPendingCookie(req, res);
    if (req.sessionToken) db.deletePersistentSession(req.sessionToken);
    const newSessionId = createSession(activated.user);
    setSessionCookie(req, res, newSessionId);

    db.addAuditLog({
      actor: activated.user.username,
      role: activated.user.role,
      action: 'GOOGLE_ACCOUNT_ACTIVATED',
      target: activated.user.email,
      detail: `Xác thực Email OTP thành công — kích hoạt tài khoản active (verified_at=${activated.user.verifiedAt})`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });

    return res.json({
      success: true,
      status: 'active',
      user: activated.user,
      redirect: getSafeRedirect(tx.nextUrl),
      message: 'Xác thực OTP Gmail thành công! Tài khoản của bạn đã được kích hoạt.'
    });
  });

  // 5) POST /api/auth/logout — Hủy session bền vững và xóa cookie
  app.post('/api/auth/logout', (req, res) => {
    if (req.sessionToken) {
      db.deletePersistentSession(req.sessionToken);
    }
    if (req.pendingCtx?.txId) {
      pendingTransactions.delete(req.pendingCtx.txId);
    }
    clearSessionCookie(req, res);
    clearPendingCookie(req, res);
    res.json({ success: true, redirect: '/login' });
  });

  // 6) GET /api/auth/me — Kiểm tra phiên và lấy thông tin người dùng hiện tại
  app.get('/api/auth/me', (req, res) => {
    if (req.user && req.user.status === 'active') {
      return res.json({ success: true, authenticated: true, status: 'active', user: req.user });
    }
    if (req.pendingCtx && req.pendingCtx.user.status === 'pending') {
      return res.status(401).json({
        success: false,
        authenticated: false,
        status: 'pending',
        email: req.pendingCtx.user.email,
        message: 'Tài khoản đang chờ xác thực OTP Gmail.'
      });
    }
    return res.status(401).json({ success: false, authenticated: false });
  });

  // 7) GET /api/user/profile — Lấy hồ sơ người dùng đã kích hoạt (bảo vệ bởi requireAuth)
  app.get('/api/user/profile', requireAuth, (req, res) => {
    return res.json({
      success: true,
      user: req.user,
      ordersCount: db.getOrdersForUser(req.user).length
    });
  });

  // ========================
  // TRANG WEB STOREFRONT (SSR - EJS)
  // ========================
  app.get('/', requireAuth, (req, res) => {
    const { search, brand, category, origin, strap, priceRange, inStock, sort } = req.query;
    const allProducts = db.getAll({});
    const products = db.getAll({ search, brand, category, origin, strap, priceRange, inStock, sort });
    const brands = db.getBrands();
    const categories = db.getCategories();
    const featured = allProducts.find(p => p.id === 2) || allProducts[0];
    const featuredWatches = allProducts.slice().sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 6);
    const swissWatches = allProducts.filter(p => /thụy/i.test(p.specs?.origin || '') || /swiss/i.test(p.badge || '')).slice(0, 6);
    const japanWatches = allProducts.filter(p => /nhật/i.test(p.specs?.origin || '')).slice(0, 6);

    res.render('index', {
      activePage: 'home',
      products,
      featured,
      featuredWatches,
      swissWatches,
      japanWatches,
      brands,
      categories,
      totalCatalogCount: allProducts.length,
      currentQuery: {
        search: search || '',
        brand: brand || 'all',
        category: category || 'all',
        origin: origin || 'all',
        strap: strap || 'all',
        priceRange: priceRange || 'all',
        inStock: inStock || '',
        sort: sort || ''
      }
    });
  });

  app.get('/product/:id', requireAuth, (req, res) => {
    const product = db.getById(req.params.id);
    if (!product) {
      return res.status(404).render('404', {
        activePage: '',
        message: 'Mẫu đồng hồ bạn đang tìm không tồn tại hoặc đã ngừng phân phối.'
      });
    }
    const relatedProducts = db.getRelated(product, 4);
    res.render('product', {
      activePage: 'home',
      product,
      relatedProducts
    });
  });

  app.get('/orders', requireAuth, (req, res) => {
    const q = (req.query.q || '').trim();
    const searchedOrder = q ? db.getOrderById(q) : null;
    const matchedOrders = q && !searchedOrder ? db.getOrders(q) : (searchedOrder ? [searchedOrder] : []);
    res.render('orders', {
      activePage: 'orders',
      query: q,
      matchedOrders
    });
  });

  app.get('/support', requireAuth, (req, res) => {
    res.render('support', { activePage: 'support' });
  });

  // Trang Tài Khoản Cá Nhân (Hồ sơ, Sổ địa chỉ nhận hàng, Kho Voucher, Đơn hàng của tôi)
  app.get('/account', requireAuth, (req, res) => {
    const myOrders = db.getOrdersForUser(req.user);
    res.render('account', {
      activePage: 'account',
      user: req.user,
      myOrders,
      allPromos: Object.values(db.PROMO_CODES),
      needAddressNotice: req.query.need_address === '1'
    });
  });

  // Trang Chính sách Bảo mật & Báo cáo sự cố công khai (Slide 6)
  app.get('/security-policy', (req, res) => {
    res.render('security-policy', { activePage: 'security' });
  });

  // Trang Liên hệ Zalo chính thức của HST WATCH (Quét QR & nhắn tin trực tiếp)
  app.get('/zalo', (req, res) => {
    res.render('zalo', { activePage: 'zalo' });
  });

  // Studio Thay Dây Đồng Hồ 3D (AI) — Tương tác WebGL thời gian thực
  app.get('/thay-day-dong-ho-3d', (req, res) => {
    const watches = db.getAll({});
    res.render('strap-studio-3d', {
      activePage: 'studio3d',
      watches
    });
  });

  // Tách biệt Host Quản trị: truy cập /admin trên cổng khách hàng sẽ bị chặn 403 & chỉ dẫn sang cổng Admin riêng!
  app.get('/admin', (req, res) => {
    db.addAuditLog({
      actor: req.user?.username || waf.normalizeIp(req),
      role: req.user?.role || 'guest',
      action: 'ADMIN_HOST_ISOLATION_BLOCK',
      target: '/admin (Storefront Host)',
      detail: 'Chặn truy cập /admin trên máy chủ Storefront — hệ thống đã tách riêng cổng Quản trị độc lập',
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    return res.status(403).render('404', {
      activePage: '',
      errorCode: '403',
      errorTitle: 'Cổng Quản Trị Đã Được Tách Riêng (Host Isolation)',
      message: `Vì lý do an toàn thông tin, giao diện Quản trị (Host Admin) được tách hoàn toàn sang máy chủ độc lập tại ${res.locals.adminPortalUrl} (HTTPS: https://localhost:${ADMIN_HTTPS_PORT}) và yêu cầu xác thực 2 lớp (MFA/2FA).`
    });
  });

  // ========================
  // STOREFRONT REST APIs
  // ========================
  const apiRateLimiter = ddosGuard.createRateLimiter({ tier: 'api', onThrottle: (ev) => db.addAuditLog(ev) });
  const chatRateLimiter = ddosGuard.createRateLimiter({ tier: 'chatbot', onThrottle: (ev) => db.addAuditLog(ev) });

  app.get('/api/products', requireAuth, apiRateLimiter, (req, res) => {
    const products = db.getAll(req.query);
    res.json({ success: true, count: products.length, data: products });
  });

  app.get('/api/products/:id', requireAuth, apiRateLimiter, (req, res) => {
    const product = db.getById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    res.json({ success: true, data: product });
  });

  app.post('/api/products/:id/reviews', requireAuth, apiRateLimiter, (req, res) => {
    const { author, rating, comment } = req.body || {};
    if (!String(author || '').trim() || !String(comment || '').trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên và nội dung đánh giá!' });
    }
    if (rating !== undefined && (!Number.isFinite(Number(rating)) || Number(rating) < 1 || Number(rating) > 5)) {
      return res.status(400).json({ success: false, message: 'Điểm đánh giá phải nằm trong khoảng từ 1 đến 5 sao!' });
    }
    const result = db.addReview(req.params.id, { author, rating, comment });
    if (!result) return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    res.status(201).json({ success: true, ...result });
  });

  app.post('/api/promo/validate', requireAuth, apiRateLimiter, (req, res) => {
    const { code, subtotal } = req.body || {};
    const result = db.validatePromo(code, subtotal);
    if (!result.valid) return res.status(400).json({ success: false, ...result });
    res.json({ success: true, ...result });
  });

  // ========================
  // PERSONAL ACCOUNT APIs (HỒ SƠ, SỔ ĐỊA CHỈ NHIỀU ĐỊA CHỈ/SĐT, KHO VOUCHER)
  // ========================
  app.get('/api/account/profile', requireAuth, apiRateLimiter, (req, res) => {
    res.json({ success: true, user: req.user });
  });

  app.put('/api/account/profile', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.updateUserProfile(req.user.id, req.body || {});
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, user: result.user });
  });

  app.get('/api/account/addresses', requireAuth, apiRateLimiter, (req, res) => {
    res.json({ success: true, data: req.user.addresses || [] });
  });

  app.post('/api/account/addresses', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.addUserAddress(req.user.id, req.body || {});
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'ADD_ADDRESS',
      target: result.address.id,
      detail: `Đăng ký địa chỉ nhận hàng: ${result.address.recipientName} - ${result.address.phone}`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, address: result.address, user: result.user });
  });

  app.put('/api/account/addresses/:addressId', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.updateUserAddress(req.user.id, req.params.addressId, req.body || {});
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, address: result.address, user: result.user });
  });

  app.post('/api/account/addresses/:addressId/default', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.setDefaultAddress(req.user.id, req.params.addressId);
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, user: result.user });
  });

  app.delete('/api/account/addresses/:addressId', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.deleteUserAddress(req.user.id, req.params.addressId);
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, user: result.user });
  });

  app.post('/api/account/vouchers/toggle', requireAuth, apiRateLimiter, (req, res) => {
    const result = db.toggleSavedVoucher(req.user.id, req.body?.code);
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    res.json({ success: true, ...result });
  });

  app.post('/api/checkout', requireAuth, apiRateLimiter, (req, res) => {
    const { addressId, customer, items, paymentMethod, shippingMethod, promoCode, note, giftWrap, invoice, installmentPlan } = req.body || {};

    // BẮT BUỘC người dùng phải đã đăng ký Tên người nhận, SĐT & Địa chỉ trong Tài khoản cá nhân mới được đặt hàng
    const userAddresses = Array.isArray(req.user.addresses) ? req.user.addresses : [];
    if (userAddresses.length === 0) {
      return res.status(400).json({
        success: false,
        needProfileSetup: true,
        message: 'Bạn chưa đăng ký tên người nhận, số điện thoại và địa chỉ nhận hàng! Vui lòng vào Tài khoản cá nhân để đăng ký trước khi mua hàng.'
      });
    }

    let resolvedCustomer = null;
    if (addressId) {
      const picked = userAddresses.find(a => a.id === addressId);
      if (!picked) {
        return res.status(400).json({ success: false, message: 'Địa chỉ nhận hàng đã chọn không tồn tại trong tài khoản của bạn.' });
      }
      resolvedCustomer = {
        userId: req.user.id,
        name: picked.recipientName,
        phone: picked.phone,
        email: req.user.email || '',
        city: picked.city,
        address: picked.addressDetail
      };
    } else if (customer?.name?.trim() && customer?.phone?.trim() && customer?.address?.trim()) {
      resolvedCustomer = { ...customer, userId: req.user.id };
    } else {
      const def = userAddresses.find(a => a.isDefault) || userAddresses[0];
      resolvedCustomer = {
        userId: req.user.id,
        name: def.recipientName,
        phone: def.phone,
        email: req.user.email || '',
        city: def.city,
        address: def.addressDetail
      };
    }

    if (!resolvedCustomer?.name?.trim() || !resolvedCustomer?.phone?.trim() || !resolvedCustomer?.address?.trim() || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn địa chỉ nhận hàng và sản phẩm trong giỏ hàng!' });
    }
    if (!db.isValidPhone(resolvedCustomer.phone)) {
      return res.status(400).json({ success: false, message: 'Số điện thoại không đúng định dạng Việt Nam (VD: 0901234567)!' });
    }
    if (invoice && invoice.needed && (!String(invoice.companyName || '').trim() || !String(invoice.taxCode || '').trim())) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ Tên công ty và Mã số thuế khi yêu cầu xuất hóa đơn VAT!' });
    }

    const result = db.createOrder({
      customer: resolvedCustomer, items, paymentMethod, shippingMethod, promoCode, note, giftWrap, invoice, installmentPlan
    });
    if (result.error) return res.status(400).json({ success: false, message: result.error });

    const { order } = result;
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'CREATE_ORDER',
      target: order.orderId,
      detail: `Khách ${order.customer.name} đặt ${order.items.length} dòng sản phẩm — Tổng ${order.total.toLocaleString('vi-VN')} ₫`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    return res.status(201).json({ success: true, orderId: order.orderId, order });
  });

  app.get('/api/orders', requireAuth, apiRateLimiter, (req, res) => {
    res.json({ success: true, data: db.getOrders(req.query.q || '') });
  });

  app.get('/api/orders/:orderId', requireAuth, apiRateLimiter, (req, res) => {
    const order = db.getOrderById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng với mã này' });
    res.json({ success: true, data: order });
  });

  app.post('/api/inquiries', requireAuth, apiRateLimiter, (req, res) => {
    const { name, phone, email, productName, preferredDate, message } = req.body || {};
    if (!String(name || '').trim() || !String(phone || '').trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên và số điện thoại liên hệ!' });
    }
    if (!db.isValidPhone(phone)) {
      return res.status(400).json({ success: false, message: 'Số điện thoại liên hệ không hợp lệ!' });
    }
    const inquiry = db.addInquiry({ name, phone, email, productName, preferredDate, message });
    res.status(201).json({ success: true, data: inquiry });
  });

  app.post('/api/support', requireAuth, apiRateLimiter, (req, res) => {
    const { name, phone, email, topic, orderId, message } = req.body || {};
    if (!String(name || '').trim() || !String(phone || '').trim() || !String(message || '').trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên, số điện thoại và nội dung cần hỗ trợ!' });
    }
    if (!db.isValidPhone(phone)) {
      return res.status(400).json({ success: false, message: 'Số điện thoại liên hệ không hợp lệ!' });
    }
    const ticket = db.addSupportTicket({ name, phone, email, topic, orderId, message });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'CREATE_TICKET',
      target: ticket.ticketId,
      detail: `Gửi yêu cầu hỗ trợ [${ticket.topic}]`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, data: ticket });
  });

  // Báo cáo sự cố bảo mật công khai (Slide 6 - Incident Response)
  app.post('/api/security/incidents', apiRateLimiter, (req, res) => {
    const { reporterName, reporterEmail, category, severity, description } = req.body || {};
    if (!String(description || '').trim() || String(description).trim().length < 10) {
      return res.status(400).json({ success: false, message: 'Vui lòng mô tả sự cố bảo mật rõ ràng (tối thiểu 10 ký tự).' });
    }
    const inc = db.addSecurityIncident({
      reporterName: reporterName || req.user?.fullName || 'Người dùng ẩn danh',
      reporterEmail: reporterEmail || req.user?.email || '',
      category,
      severity,
      description
    });
    db.addAuditLog({
      actor: req.user?.username || 'anonymous',
      role: req.user?.role || 'guest',
      action: 'SECURITY_INCIDENT_REPORTED',
      target: inc.incidentId,
      detail: `Báo cáo sự cố [${inc.category}] mức ${inc.severity.toUpperCase()}`,
      severity: inc.severity === 'critical' || inc.severity === 'high' ? 'danger' : 'warning',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, data: inc });
  });

  // Tra cứu trạng thái xử lý sự cố bảo mật theo mã INC-xxxxxx (Slide 6)
  app.get('/api/security/incidents/:id', apiRateLimiter, (req, res) => {
    const cleanId = String(req.params.id || '').trim().toUpperCase();
    const list = db.getSecurityIncidents();
    const found = list.find(i => String(i.incidentId || '').toUpperCase() === cleanId);
    if (!found) {
      return res.status(404).json({ success: false, message: `Không tìm thấy mã sự cố ${cleanId}.` });
    }
    return res.json({
      success: true,
      data: {
        incidentId: found.incidentId,
        category: found.category,
        severity: found.severity,
        status: found.status,
        responseNote: found.responseNote || 'Đội SOC đã tiếp nhận và đang rà soát theo SLA.',
        createdAt: found.createdAt,
        updatedAt: found.updatedAt || found.createdAt
      }
    });
  });

  // HST WATCH AI Concierge Chatbot API (Nhớ ngữ cảnh trang & phiên + Đặt hàng trực tiếp trong Chat + Ghi nhận SĐT)
  app.post('/api/chatbot', chatRateLimiter, (req, res) => {
    const message = String(req.body?.message || '').trim();
    const pageContext = req.body?.context && typeof req.body.context === 'object' ? req.body.context : null;
    if (!message && !pageContext?.attachedImageName) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung câu hỏi!' });
    }
    if (message.length > 600) {
      return res.status(400).json({ success: false, message: 'Câu hỏi quá dài (tối đa 600 ký tự).' });
    }
    const sessionKey = req.sessionToken || (req.user ? `user:${req.user.id}` : `guest:${waf.normalizeIp(req)}`);
    const answer = db.answerChatbotQuery(message || 'Gửi ảnh đồng hồ', sessionKey, pageContext);
    res.json({ success: true, ...answer });
  });

  app.post('/api/chatbot/reset', (req, res) => {
    const sessionKey = req.sessionToken || (req.user ? `user:${req.user.id}` : `guest:${waf.normalizeIp(req)}`);
    db.resetChatbotSession(sessionKey);
    res.json({ success: true });
  });

  // Đặt hàng trực tiếp ngay trong khung chat AI (Đồng bộ CSDL & Bảng Quản lý Đơn hàng Admin)
  app.post('/api/chatbot/order', chatRateLimiter, (req, res) => {
    const { customer, items, paymentMethod, note } = req.body || {};
    const name = String(customer?.name || '').trim();
    const phone = String(customer?.phone || '').replace(/\s+/g, '');
    const address = String(customer?.address || '').trim();
    const email = String(customer?.email || req.user?.email || '').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập họ và tên người nhận.' });
    }
    if (!/^0[35789]\d{8}$/.test(phone)) {
      return res.status(400).json({ success: false, message: 'Số điện thoại phải gồm đúng 10 chữ số hợp lệ của Việt Nam (VD: 0901234567).' });
    }
    if (!address || address.length < 6) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập địa chỉ nhận hàng chi tiết (Số nhà, Quận/Huyện, Tỉnh/Thành).' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Thiếu thông tin sản phẩm cần đặt.' });
    }

    const result = db.createOrder({
      customer: {
        userId: req.user?.id || null,
        name,
        phone,
        email,
        city: '',
        address
      },
      items,
      paymentMethod: paymentMethod === 'bank' ? 'bank' : 'cod',
      shippingMethod: 'standard',
      note: String(note || '').trim(),
      orderIdPrefix: 'HST',
      freeShippingOverride: true,
      source: 'ai-concierge'
    });
    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    const { order } = result;
    db.addAuditLog({
      actor: req.user?.username || `chat_guest:${phone}`,
      role: req.user?.role || 'customer',
      action: 'CREATE_CHAT_ORDER',
      target: order.orderId,
      detail: `Đặt hàng trực tiếp qua AI Concierge: ${order.customer.name} (${order.customer.phone}) — Tổng ${order.total.toLocaleString('vi-VN')} ₫`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    return res.status(201).json({ success: true, orderId: order.orderId, order });
  });

  // Ghi nhận số điện thoại chuyển Kỹ thuật viên trưởng (khi câu hỏi ngoài kho dữ liệu)
  app.post('/api/chatbot/lead', chatRateLimiter, (req, res) => {
    const { name, phone, topic, message } = req.body || {};
    const cleanPhone = String(phone || '').replace(/\s+/g, '');
    if (!/^0[35789]\d{8}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập số điện thoại 10 số hợp lệ của Việt Nam (VD: 0365084726).' });
    }
    const inquiry = db.addInquiry({
      name: String(name || req.user?.fullName || 'Khách hàng AI Concierge').trim(),
      phone: cleanPhone,
      email: req.user?.email || '',
      productName: String(topic || 'Yêu cầu Kỹ thuật viên trưởng').trim(),
      preferredDate: '',
      message: String(message || topic || 'Chuyển tiếp từ HST WATCH AI Concierge').trim()
    });
    db.addAuditLog({
      actor: req.user?.username || `chat_lead:${cleanPhone}`,
      role: req.user?.role || 'guest',
      action: 'CHAT_TECHNICIAN_LEAD',
      target: String(inquiry.id),
      detail: `Chuyển tiếp Kỹ thuật viên trưởng cho SĐT ${cleanPhone}: ${inquiry.productName}`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    return res.status(201).json({ success: true, data: inquiry });
  });

  // 404 & Error middleware
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ success: false, message: 'API endpoint không tồn tại' });
    }
    res.status(404).render('404', {
      activePage: '',
      message: 'Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.'
    });
  });

  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ success: false, message: 'Dữ liệu JSON gửi lên không hợp lệ!' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ success: false, message: 'Kích thước dữ liệu vượt quá giới hạn bảo mật (256KB).' });
    }
    console.error('[STOREFRONT ERROR]', err);
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ success: false, message: 'Đã xảy ra lỗi hệ thống, vui lòng thử lại sau.' });
    }
    res.status(500).render('404', {
      activePage: '',
      message: 'Máy chủ gặp sự cố tạm thời. Vui lòng quay lại sau giây lát.'
    });
  });

  return app;
}

function startStorefrontServers({ httpPort = STORE_HTTP_PORT, httpsPort = STORE_HTTPS_PORT, forceHttps = FORCE_HTTPS } = {}) {
  const app = createStorefrontApp({ httpsPort, forceHttps });
  const httpServer = http.createServer(app);
  httpServer.listen(httpPort, () => {
    console.log(`✓ [STOREFRONT HTTP ] http://localhost:${httpPort}${forceHttps ? ` -> chuyển hướng HTTPS :${httpsPort}` : ''}`);
  });

  let httpsServer = null;
  try {
    const creds = tlsSec.ensureTlsCredentials();
    httpsServer = https.createServer({ key: creds.key, cert: creds.cert }, app);
    httpsServer.listen(httpsPort, () => {
      console.log(`✓ [STOREFRONT HTTPS] https://localhost:${httpsPort} (TLS 1.3 + HSTS + CSP)`);
    });
  } catch (err) {
    console.error('! Không thể khởi tạo Storefront HTTPS:', err.message);
  }
  return { app, httpServer, httpsServer };
}

if (require.main === module) {
  startStorefrontServers();
}

module.exports = {
  createStorefrontApp,
  startStorefrontServers
};
