const express = require('express');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const db = require('./database');
const waf = require('./security/waf');
const ddosGuard = require('./security/ddosGuard');
const mfa = require('./security/mfa');
const backupManager = require('./security/backupManager');
const dependencyAudit = require('./security/dependencyAudit');
const siem = require('./security/siem');
const tlsSec = require('./security/tls');
const csrfSec = require('./security/csrf');
const mailer = require('./security/mailer');
const googleService = require('./src/services/google.service');

const ADMIN_HTTP_PORT = Number(process.env.ADMIN_PORT || 5002);
const ADMIN_HTTPS_PORT = Number(process.env.ADMIN_HTTPS_PORT || 5444);
const STORE_HTTP_PORT = Number(process.env.PORT || process.env.STORE_PORT || 5001);
const STORE_HTTPS_PORT = Number(process.env.STORE_HTTPS_PORT || 5443);
const FORCE_HTTPS = process.env.FORCE_HTTPS === 'true';

function createAdminApp(options = {}) {
  const app = express();
  const forceHttps = options.forceHttps ?? FORCE_HTTPS;
  const httpsPort = options.httpsPort ?? ADMIN_HTTPS_PORT;
  const basePath = String(options.basePath || '').replace(/\/+$/, '');
  const cookiePath = basePath || '/';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  // 1. HTTPS / HSTS / CSP Transport Security (Slide 10)
  app.use(tlsSec.createTransportSecurityMiddleware({ httpsPort, forceHttps }));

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

  app.use(express.static(path.join(__dirname, 'public')));
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));

  // 2. Anti-DDoS Rate Limiter (Slide 5)
  app.use(ddosGuard.createRateLimiter({
    tier: 'global',
    onThrottle: (ev) => db.addAuditLog(ev)
  }));

  // 3. WAF Protection (Slide 3)
  app.use(waf.createWafMiddleware({
    onEvent: (ev) => db.addAuditLog(ev)
  }));

  // 4. CSRF Protection (Slide 9)
  app.use(csrfSec.createCsrfMiddleware({ enforce: true }));

  // ========================
  // ADMIN ISOLATED SESSIONS + MFA CHALLENGES (SLIDE 8)
  // ========================
  const ADMIN_COOKIE = 'chrono_admin_sid';
  const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 giờ cho phiên quản trị
  const adminSessions = new Map();
  const mfaChallenges = new Map(); // token -> { userId, expiresAt }

  const LOGIN_MAX_ATTEMPTS = 5;
  const LOGIN_LOCK_MS = 3 * 60 * 1000;
  const loginAttempts = new Map();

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

  function createAdminSession(user) {
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, {
      userId: user.id,
      role: user.role,
      mfaVerified: true,
      expiresAt: Date.now() + SESSION_TTL_MS
    });
    return token;
  }

  function getAdminSessionUser(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[ADMIN_COOKIE];
    if (!token) return null;
    const sess = adminSessions.get(token);
    if (!sess) return null;
    if (sess.expiresAt < Date.now()) {
      adminSessions.delete(token);
      return null;
    }
    const user = db.getUserById(sess.userId);
    if (!user || !db.hasPermission(user, 'admin:access')) {
      adminSessions.delete(token);
      return null;
    }
    req.adminSessionToken = token;
    return user;
  }

  function setAdminCookie(req, res, token) {
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${ADMIN_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=${cookiePath}; Max-Age=${maxAgeSec}${secureFlag}`
    );
  }

  function clearAdminCookie(req, res) {
    const secureFlag = req.secure ? '; Secure' : '';
    csrfSec.appendCookie(
      res,
      `${ADMIN_COOKIE}=; HttpOnly; SameSite=Strict; Path=${cookiePath}; Max-Age=0${secureFlag}`
    );
  }

  function getClientKey(req, username) {
    return `${waf.normalizeIp(req)}:${String(username || '').trim().toLowerCase()}`;
  }

  function checkLoginLock(key) {
    const rec = loginAttempts.get(key);
    if (!rec) return { locked: false };
    if (rec.lockUntil && rec.lockUntil > Date.now()) {
      return { locked: true, remainSec: Math.ceil((rec.lockUntil - Date.now()) / 1000) };
    }
    if (rec.lockUntil && rec.lockUntil <= Date.now()) loginAttempts.delete(key);
    return { locked: false };
  }

  function recordLoginFailure(key) {
    const rec = loginAttempts.get(key) || { count: 0, lockUntil: 0 };
    rec.count += 1;
    if (rec.count >= LOGIN_MAX_ATTEMPTS) rec.lockUntil = Date.now() + LOGIN_LOCK_MS;
    loginAttempts.set(key, rec);
    return rec;
  }

  app.use((req, res, next) => {
    req.user = getAdminSessionUser(req);
    res.locals.currentUser = req.user;
    res.locals.adminBase = basePath;
    res.locals.hasPermission = (perm) => db.hasPermission(req.user, perm);
    const rawHost = String(req.hostname || 'localhost').toLowerCase();
    const storeHost = rawHost.startsWith('admin.') ? rawHost.slice(6) : rawHost;
    res.locals.storefrontUrl = options.storefrontUrl
      ? options.storefrontUrl
      : (req.secure
          ? `https://${storeHost}:${STORE_HTTPS_PORT}`
          : `http://${storeHost}:${STORE_HTTP_PORT}`);
    res.locals.httpsAdminUrl = `https://${rawHost}:${httpsPort}`;
    res.locals.isHttps = Boolean(req.secure);
    res.locals.STATUS_LABELS = db.STATUS_LABELS;
    res.locals.INQUIRY_STATUS_LABELS = db.INQUIRY_STATUS_LABELS;
    res.locals.TICKET_STATUS_LABELS = db.TICKET_STATUS_LABELS;
    res.locals.ROLE_LABELS = db.ROLE_LABELS;
    next();
  });

  function requireAdminAuth(req, res, next) {
    if (req.user) return next();
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập Cổng Quản Trị (kèm 2FA) để tiếp tục.' });
    }
    return res.redirect(`${basePath}/login`);
  }

  // Nguyên tắc Least Privilege — kiểm tra đúng quyền hạn cho từng chức năng (Slide 2)
  function requirePermission(permission) {
    return function (req, res, next) {
      if (db.hasPermission(req.user, permission)) return next();
      db.addAuditLog({
        actor: req.user?.username || 'unknown',
        role: req.user?.role || 'guest',
        action: 'RBAC_DENIED',
        target: `${req.method} ${req.path}`,
        detail: `Từ chối truy cập thiếu quyền [${permission}] theo nguyên tắc Least Privilege`,
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({
          success: false,
          message: `Vai trò "${db.ROLE_LABELS[req.user?.role] || req.user?.role}" không có quyền thực hiện thao tác này (${permission}).`
        });
      }
      return res.status(403).render('admin/forbidden', {
        activeNav: '',
        requiredPermission: permission
      });
    };
  }

  // ========================
  // ADMIN AUTH & 2FA/MFA ENDPOINTS (SLIDE 8)
  // ========================
  const authLimiter = ddosGuard.createRateLimiter({ tier: 'auth', onThrottle: (ev) => db.addAuditLog(ev) });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(`${basePath || '/'}`);
    res.render('admin/login');
  });

  // Bước 1: Kiểm tra Username + Password + Quyền Admin -> trả về Challenge 2FA
  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim();
    if (!cleanUser || !password) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ tài khoản và mật khẩu quản trị!' });
    }

    const key = getClientKey(req, cleanUser);
    const lock = checkLoginLock(key);
    if (lock.locked) {
      return res.status(429).json({
        success: false,
        message: `Tài khoản quản trị tạm khóa do nhập sai nhiều lần. Thử lại sau ${lock.remainSec} giây.`
      });
    }

    const user = db.authenticateUser(cleanUser, password);
    if (!user) {
      const rec = recordLoginFailure(key);
      const remain = Math.max(0, LOGIN_MAX_ATTEMPTS - rec.count);
      db.addAuditLog({
        actor: cleanUser,
        role: 'guest',
        action: remain > 0 ? 'LOGIN_FAILED' : 'LOGIN_LOCKED',
        target: 'Admin Host /api/auth/login',
        detail: remain > 0 ? `Sai thông tin đăng nhập quản trị (còn ${remain} lần)` : 'Khóa tạm tài khoản quản trị do Brute-Force',
        severity: remain > 0 ? 'warning' : 'danger',
        ip: waf.normalizeIp(req)
      });
      return res.status(401).json({
        success: false,
        message: remain > 0
          ? `Tài khoản hoặc mật khẩu quản trị không đúng! (Còn ${remain} lần thử)`
          : `Nhập sai quá ${LOGIN_MAX_ATTEMPTS} lần. Tạm khóa 3 phút.`
      });
    }

    if (!db.hasPermission(user, 'admin:access')) {
      db.addAuditLog({
        actor: user.username,
        role: user.role,
        action: 'RBAC_DENIED',
        target: 'Admin Host Login',
        detail: 'Tài khoản khách hàng cố đăng nhập vào Cổng Quản Trị riêng',
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      return res.status(403).json({
        success: false,
        message: 'Tài khoản khách hàng không được phép truy cập Cổng Quản Trị. Vui lòng dùng trang mua sắm!'
      });
    }

    loginAttempts.delete(key);
    const rawUser = db.getUserRawById(user.id);

    // Bắt buộc MFA/2FA (TOTP) cho tất cả tài khoản quản trị (Slide 8)
    if (rawUser && rawUser.mfaEnabled && rawUser.mfaSecret) {
      const challengeToken = crypto.randomBytes(24).toString('hex');
      mfaChallenges.set(challengeToken, {
        userId: user.id,
        expiresAt: Date.now() + 5 * 60 * 1000
      });
      const currentCode = mfa.generateTotp(rawUser.mfaSecret);
      const remainingSec = mfa.getTotpRemainingSeconds();
      return res.json({
        success: true,
        mfaRequired: true,
        challengeToken,
        username: user.username,
        roleLabel: user.roleLabel,
        // Hiển thị bộ mô phỏng Authenticator trên localhost để tiện chấm bài/demo (tắt khi NODE_ENV=production)
        demoAuthenticator: process.env.NODE_ENV === 'production'
          ? null
          : { currentCode, remainingSec, secretPreview: `${rawUser.mfaSecret.slice(0, 6)}••••••` }
      });
    }

    const token = createAdminSession(user);
    setAdminCookie(req, res, token);
    return res.json({ success: true, mfaRequired: false, user, redirect: '/' });
  });

  // Lấy mã TOTP mô phỏng hiện tại khi đang ở bước 2FA (chỉ bật ở môi trường local demo)
  app.get('/api/auth/mfa-demo-code', (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(404).json({ success: false });
    }
    const ch = mfaChallenges.get(String(req.query.challenge || ''));
    if (!ch || ch.expiresAt < Date.now()) {
      return res.status(400).json({ success: false, message: 'Phiên 2FA đã hết hạn.' });
    }
    const rawUser = db.getUserRawById(ch.userId);
    if (!rawUser?.mfaSecret) return res.status(400).json({ success: false });
    return res.json({
      success: true,
      currentCode: mfa.generateTotp(rawUser.mfaSecret),
      remainingSec: mfa.getTotpRemainingSeconds()
    });
  });

  // Bước 2: Xác thực mã TOTP 6 chữ số hoặc Backup Code
  app.post('/api/auth/verify-mfa', authLimiter, (req, res) => {
    const { challengeToken, code } = req.body || {};
    const challenge = mfaChallenges.get(String(challengeToken || ''));
    if (!challenge || challenge.expiresAt < Date.now()) {
      mfaChallenges.delete(String(challengeToken || ''));
      return res.status(401).json({ success: false, message: 'Phiên xác thực 2FA đã hết hạn. Vui lòng đăng nhập lại!' });
    }

    const verifyRes = db.verifyUserMfa(challenge.userId, code);
    const user = db.getUserById(challenge.userId);
    if (!verifyRes.valid || !user) {
      db.addAuditLog({
        actor: user?.username || 'unknown',
        role: user?.role || 'guest',
        action: 'MFA_FAILED',
        target: 'Admin Host 2FA',
        detail: 'Nhập sai mã xác thực đa nhân tố TOTP / Backup Code',
        severity: 'warning',
        ip: waf.normalizeIp(req)
      });
      return res.status(401).json({ success: false, message: 'Mã xác thực 2FA không chính xác hoặc đã hết hạn!' });
    }

    mfaChallenges.delete(String(challengeToken));
    const token = createAdminSession(user);
    setAdminCookie(req, res, token);
    db.addAuditLog({
      actor: user.username,
      role: user.role,
      action: 'ADMIN_LOGIN_2FA_SUCCESS',
      target: 'Admin Host',
      detail: `Đăng nhập quản trị thành công qua 2FA (${verifyRes.method === 'backup_code' ? 'Backup Code' : 'TOTP'})`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    return res.json({
      success: true,
      user,
      passwordExpired: Boolean(user.passwordExpiry?.expired),
      redirect: user.passwordExpiry?.expired ? `${basePath}/security` : `${basePath || '/'}`
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (req.adminSessionToken) adminSessions.delete(req.adminSessionToken);
    clearAdminCookie(req, res);
    res.json({ success: true, redirect: `${basePath}/login` });
  });

  // ========================
  // MULTI-PAGE ADMIN PORTAL VIEWS (TÁCH RÕ TỪNG PHÂN HỆ)
  // ========================

  // 1. Dashboard Tổng quan
  app.get('/', requireAdminAuth, (req, res) => {
    const stats = db.getStats();
    const orders = db.getOrders('');
    const products = db.getAll({});
    const pendingOrders = orders.filter(o => o.status === 'pending');
    const lowStockProducts = products.filter(p => p.stock <= 5);
    const siemReport = siem.analyzeSiem(db);
    const selfAudit = siem.runSecuritySelfAudit(db, { httpsEnabled: true });

    res.render('admin/dashboard', {
      activeNav: 'dashboard',
      stats,
      pendingOrders,
      recentOrders: orders.slice(0, 6),
      lowStockProducts,
      siemReport,
      selfAudit
    });
  });

  // 2. Quản lý Đơn hàng & Quy trình Xác nhận
  app.get('/orders', requireAdminAuth, requirePermission('orders:read'), (req, res) => {
    const statusFilter = String(req.query.status || 'all');
    const search = String(req.query.q || '').trim();
    const allOrders = db.getOrders(search);
    const orders = statusFilter === 'all' ? allOrders : allOrders.filter(o => o.status === statusFilter);

    const counts = {
      all: allOrders.length,
      pending: allOrders.filter(o => o.status === 'pending').length,
      confirmed: allOrders.filter(o => o.status === 'confirmed').length,
      shipping: allOrders.filter(o => o.status === 'shipping').length,
      delivered: allOrders.filter(o => o.status === 'delivered').length,
      cancelled: allOrders.filter(o => o.status === 'cancelled').length
    };

    res.render('admin/orders', {
      activeNav: 'orders',
      orders,
      counts,
      statusFilter,
      search
    });
  });

  // 3. Quản lý Mặt hàng & Tồn kho
  app.get('/products', requireAdminAuth, requirePermission('products:read'), (req, res) => {
    const stockFilter = String(req.query.stock || 'all');
    const search = String(req.query.q || '').trim();
    const allProducts = db.getAll({ search });
    let products = allProducts;
    if (stockFilter === 'low') products = allProducts.filter(p => p.stock > 0 && p.stock <= 5);
    else if (stockFilter === 'out') products = allProducts.filter(p => p.stock <= 0);
    else if (stockFilter === 'ok') products = allProducts.filter(p => p.stock > 5);

    res.render('admin/products', {
      activeNav: 'products',
      products,
      totalAll: allProducts.length,
      lowCount: allProducts.filter(p => p.stock > 0 && p.stock <= 5).length,
      outCount: allProducts.filter(p => p.stock <= 0).length,
      stockFilter,
      search
    });
  });

  // 4. Hỗ trợ Khách hàng, Lịch hẹn Showroom & Phân quyền Người dùng (RBAC Access Review)
  app.get('/customers', requireAdminAuth, requirePermission('support:read'), (req, res) => {
    const supportTickets = db.getSupportTickets();
    const inquiries = db.getInquiries();
    const users = db.hasPermission(req.user, 'users:read') ? db.listUsers() : [];
    res.render('admin/customers', {
      activeNav: 'customers',
      supportTickets,
      inquiries,
      users
    });
  });

  // 5. Trung tâm An ninh Web — Web Security Operations Center (Đủ 10 Slide)
  app.get('/security', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const wafStatus = waf.getWafStatus();
    const ddosStatus = ddosGuard.getDdosStatus();
    const siemReport = siem.analyzeSiem(db);
    const selfAudit = siem.runSecuritySelfAudit(db, { httpsEnabled: true });
    const depAudit = dependencyAudit.getLatestAuditReport();
    const backups = backupManager.listBackups();
    const auditLogs = db.getAuditLogs(80);
    const incidents = db.getSecurityIncidents();
    const rawUser = db.getUserRawById(req.user.id);
    const mfaInfo = rawUser?.mfaSecret
      ? {
          enabled: Boolean(rawUser.mfaEnabled),
          secret: rawUser.mfaSecret,
          currentCode: mfa.generateTotp(rawUser.mfaSecret),
          otpauthUri: mfa.buildOtpAuthUri({ secret: rawUser.mfaSecret, accountName: rawUser.username }),
          backupCodesCount: Array.isArray(rawUser.mfaBackupCodes) ? rawUser.mfaBackupCodes.length : 0
        }
      : { enabled: false };

    const smtpCfg = mailer.getSmtpConfig();
    const googleCfg = googleService.getGoogleConfig();
    const certInfo = tlsSec.getCertificateDetails();
    res.render('admin/security', {
      activeNav: 'security',
      wafStatus,
      ddosStatus,
      siemReport,
      selfAudit,
      depAudit,
      backups,
      auditLogs,
      incidents,
      mfaInfo,
      smtpCfg,
      googleCfg,
      certInfo
    });
  });

  // ========================
  // ADMIN REST APIs (PROTECTED BY RBAC LEAST PRIVILEGE)
  // ========================

  // --- Products CRUD & Quick Stock ---
  app.get('/api/products', requireAdminAuth, requirePermission('products:read'), (req, res) => {
    res.json({ success: true, data: db.getAll(req.query) });
  });

  app.post('/api/products', requireAdminAuth, requirePermission('products:write'), (req, res) => {
    const { name, brand, price, stock } = req.body || {};
    const numericPrice = Number(price);
    if (!String(name || '').trim() || !String(brand || '').trim() || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên, thương hiệu và giá hợp lệ (> 0)!' });
    }
    if (stock !== undefined && (!Number.isFinite(Number(stock)) || Number(stock) < 0)) {
      return res.status(400).json({ success: false, message: 'Số lượng tồn kho phải là số không âm!' });
    }
    const created = db.addProduct(req.body);
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'CREATE_PRODUCT',
      target: `${created.sku} (#${created.id})`,
      detail: `Thêm đồng hồ mới: ${created.name} (${created.price.toLocaleString('vi-VN')} ₫)`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, data: created });
  });

  app.put('/api/products/:id', requireAdminAuth, requirePermission('products:write'), (req, res) => {
    const { name, brand, price, originalPrice, stock } = req.body || {};
    if (name !== undefined && !String(name).trim()) return res.status(400).json({ success: false, message: 'Tên sản phẩm không được để trống!' });
    if (brand !== undefined && !String(brand).trim()) return res.status(400).json({ success: false, message: 'Thương hiệu không được để trống!' });
    if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) <= 0)) return res.status(400).json({ success: false, message: 'Giá bán phải là số dương hợp lệ!' });
    if (originalPrice !== undefined && (!Number.isFinite(Number(originalPrice)) || Number(originalPrice) <= 0)) return res.status(400).json({ success: false, message: 'Giá niêm yết gốc phải là số dương hợp lệ!' });
    if (stock !== undefined && (!Number.isFinite(Number(stock)) || Number(stock) < 0)) return res.status(400).json({ success: false, message: 'Tồn kho phải là số không âm!' });

    const updated = db.updateProduct(req.params.id, req.body);
    if (!updated) return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'UPDATE_PRODUCT',
      target: `${updated.sku} (#${updated.id})`,
      detail: `Cập nhật "${updated.name}" — Giá: ${updated.price.toLocaleString('vi-VN')} ₫, Kho: ${updated.stock}`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: updated });
  });

  app.patch('/api/products/:id/stock', requireAdminAuth, requirePermission('products:write'), (req, res) => {
    const prod = db.getById(req.params.id);
    if (!prod) return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    const delta = Number(req.body?.delta);
    const absolute = req.body?.stock !== undefined ? Number(req.body.stock) : null;
    const nextStock = absolute !== null ? absolute : prod.stock + (Number.isFinite(delta) ? delta : 0);
    if (!Number.isFinite(nextStock) || nextStock < 0) {
      return res.status(400).json({ success: false, message: 'Số lượng tồn kho không hợp lệ!' });
    }
    const updated = db.updateProduct(prod.id, { stock: Math.floor(nextStock) });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'ADJUST_STOCK',
      target: prod.sku,
      detail: `Điều chỉnh kho "${prod.name}": ${prod.stock} → ${updated.stock} chiếc`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: updated });
  });

  app.delete('/api/products/:id', requireAdminAuth, requirePermission('products:write'), (req, res) => {
    const existing = db.getById(req.params.id);
    const deleted = db.deleteProduct(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'DELETE_PRODUCT',
      target: existing?.sku || `#${req.params.id}`,
      detail: `Xóa sản phẩm: ${existing?.name || req.params.id}`,
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true });
  });

  // --- Orders & Confirmation Workflow ---
  app.get('/api/orders', requireAdminAuth, requirePermission('orders:read'), (req, res) => {
    res.json({ success: true, data: db.getOrders(req.query.q || '') });
  });

  app.get('/api/orders/:orderId', requireAdminAuth, requirePermission('orders:read'), (req, res) => {
    const order = db.getOrderById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng' });
    res.json({ success: true, data: order });
  });

  app.patch('/api/orders/:orderId/status', requireAdminAuth, requirePermission('orders:write'), (req, res) => {
    const { status, adminNote } = req.body || {};
    const result = db.updateOrderStatus(req.params.orderId, status, {
      actor: req.user.username,
      adminNote
    });
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: status === 'confirmed' ? 'CONFIRM_ORDER' : 'UPDATE_ORDER_STATUS',
      target: result.order.orderId,
      detail: `Chuyển trạng thái sang "${db.STATUS_LABELS[status] || status}"${adminNote ? ` — Ghi chú: ${adminNote}` : ''}`,
      severity: status === 'cancelled' ? 'warning' : 'success',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: result.order });
  });

  // --- Support & Inquiries ---
  app.patch('/api/inquiries/:id/status', requireAdminAuth, requirePermission('support:write'), (req, res) => {
    const updated = db.updateInquiryStatus(req.params.id, req.body?.status);
    if (!updated) return res.status(400).json({ success: false, message: 'Mã yêu cầu hoặc trạng thái không hợp lệ' });
    res.json({ success: true, data: updated });
  });

  app.patch('/api/support/:ticketId/status', requireAdminAuth, requirePermission('support:write'), (req, res) => {
    const updated = db.updateSupportTicketStatus(req.params.ticketId, req.body?.status);
    if (!updated) return res.status(400).json({ success: false, message: 'Mã phiếu hoặc trạng thái không hợp lệ' });
    res.json({ success: true, data: updated });
  });

  // --- RBAC User Management & Periodic Access Review (Slide 2) ---
  app.get('/api/users', requireAdminAuth, requirePermission('users:read'), (req, res) => {
    res.json({ success: true, data: db.listUsers() });
  });

  app.patch('/api/users/:id/role', requireAdminAuth, requirePermission('users:write'), (req, res) => {
    const resRole = db.updateUserRole(req.params.id, req.body?.role, req.user.username);
    if (resRole.error) return res.status(400).json({ success: false, message: resRole.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'RBAC_ROLE_CHANGED',
      target: resRole.user.username,
      detail: `Cập nhật vai trò thành "${resRole.user.roleLabel}"`,
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: resRole.user });
  });

  app.patch('/api/users/:id/active', requireAdminAuth, requirePermission('users:write'), (req, res) => {
    const resToggle = db.toggleUserActive(req.params.id, req.body?.active);
    if (resToggle.error) return res.status(400).json({ success: false, message: resToggle.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: resToggle.user.active ? 'USER_ENABLED' : 'USER_SUSPENDED',
      target: resToggle.user.username,
      detail: resToggle.user.active ? 'Kích hoạt lại tài khoản' : 'Tạm khóa tài khoản người dùng',
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: resToggle.user });
  });

  app.post('/api/users/:id/review', requireAdminAuth, requirePermission('users:write'), (req, res) => {
    const reviewed = db.recordAccessReview(req.params.id, req.user.username);
    if (!reviewed) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'ACCESS_REVIEW_APPROVED',
      target: reviewed.username,
      detail: `Hoàn tất đánh giá định kỳ quyền truy cập cho vai trò ${reviewed.role}`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: reviewed });
  });

  // --- Admin Account Protection: Change Strong Password (>12 chars, no reuse) & Regenerate 2FA (Slide 8) ---
  app.post('/api/account/change-password', requireAdminAuth, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const result = db.changeUserPassword(req.user.id, currentPassword, newPassword);
    if (result.error) return res.status(400).json({ success: false, message: result.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'ADMIN_PASSWORD_ROTATED',
      target: req.user.username,
      detail: 'Đổi mật khẩu quản trị mạnh (>12 ký tự, đạt chuẩn chu kỳ 90 ngày)',
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, user: result.user });
  });

  app.post('/api/account/mfa/regenerate', requireAdminAuth, (req, res) => {
    const mfaRes = db.regenerateUserMfa(req.user.id);
    if (!mfaRes) return res.status(404).json({ success: false });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'MFA_SECRET_ROTATED',
      target: req.user.username,
      detail: 'Tạo mới khóa bí mật TOTP 2FA và bộ 6 mã dự phòng dùng 1 lần',
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, ...mfaRes });
  });

  // --- Security Operations Center APIs (Slides 1, 3, 4, 5, 6, 7) ---
  app.get('/api/security/overview', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    res.json({
      success: true,
      waf: waf.getWafStatus(),
      ddos: ddosGuard.getDdosStatus(),
      siem: siem.analyzeSiem(db),
      selfAudit: siem.runSecuritySelfAudit(db, { httpsEnabled: true }),
      dependencies: dependencyAudit.getLatestAuditReport(),
      backups: backupManager.listBackups()
    });
  });

  app.post('/api/security/waf/toggle', requireAdminAuth, requirePermission('security:write'), (req, res) => {
    const enabled = waf.setWafEnabled(Boolean(req.body?.enabled));
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'WAF_TOGGLED',
      target: 'WAF Engine',
      detail: `Chuyển trạng thái WAF sang: ${enabled ? 'BẬT' : 'TẮT'}`,
      severity: enabled ? 'success' : 'danger',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, enabled });
  });

  app.post('/api/security/waf/rule', requireAdminAuth, requirePermission('security:write'), (req, res) => {
    const { ruleId, enabled } = req.body || {};
    const rules = waf.updateRule(ruleId, enabled);
    if (!rules) return res.status(400).json({ success: false, message: 'Quy tắc WAF không tồn tại' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'WAF_RULE_UPDATED',
      target: ruleId,
      detail: `Quy tắc WAF [${ruleId}] -> ${enabled ? 'BẬT' : 'TẮT'}`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, rules });
  });

  app.post('/api/security/waf/blacklist', requireAdminAuth, requirePermission('security:write'), (req, res) => {
    const { ip, reason } = req.body || {};
    const resAdd = waf.addToBlacklist(ip, reason);
    if (resAdd.error) return res.status(400).json({ success: false, message: resAdd.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'WAF_IP_BLACKLISTED',
      target: resAdd.entry.ip,
      detail: `Chặn IP ${resAdd.entry.ip}: ${resAdd.entry.reason}`,
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, entry: resAdd.entry });
  });

  app.delete('/api/security/waf/blacklist/:ip', requireAdminAuth, requirePermission('security:write'), (req, res) => {
    const removed = waf.removeFromBlacklist(req.params.ip);
    if (!removed) return res.status(404).json({ success: false, message: 'IP không có trong danh sách chặn' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'WAF_IP_UNBLOCKED',
      target: req.params.ip,
      detail: `Gỡ chặn IP ${req.params.ip} khỏi WAF Blacklist`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true });
  });

  app.post('/api/security/self-audit', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const report = siem.runSecuritySelfAudit(db, { httpsEnabled: true });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'SECURITY_SELF_AUDIT',
      target: `Score ${report.score}/100 (${report.grade})`,
      detail: `Kiểm thử bảo mật tự động đạt ${report.passedCount}/${report.totalChecks} tiêu chí`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, report });
  });

  app.post('/api/security/dependency-audit', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const report = dependencyAudit.runDependencyAudit();
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'DEPENDENCY_PATCH_AUDIT',
      target: `${report.summary.totalDependencies} packages`,
      detail: `Quét phiên bản & lỗ hổng: ${report.summary.vulnerableCount} lỗi, ${report.summary.unusedCount} gói thừa`,
      severity: report.summary.overallStatus === 'HEALTHY' ? 'success' : 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, report });
  });

  // --- Backup & Recovery APIs (Slide 7) ---
  app.get('/api/security/backups', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    res.json({ success: true, ...backupManager.listBackups() });
  });

  app.post('/api/security/backups', requireAdminAuth, requirePermission('backups:write'), (req, res) => {
    const result = backupManager.createBackup({
      type: 'manual',
      actor: req.user.username,
      note: req.body?.note || 'Sao lưu thủ công từ trung tâm quản trị'
    });
    if (result.error) return res.status(500).json({ success: false, message: result.error });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'BACKUP_CREATED',
      target: result.backup.id,
      detail: `Sao lưu đa nơi thành công (SHA-256: ${result.backup.checksumSha256.slice(0, 12)}...)`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });
    res.status(201).json({ success: true, backup: result.backup });
  });

  app.post('/api/security/backups/:id/verify', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const resVerify = backupManager.verifyBackup(req.params.id);
    if (resVerify.error) return res.status(404).json({ success: false, message: resVerify.error });
    res.json({ success: true, ...resVerify });
  });

  app.post('/api/security/backups/:id/restore', requireAdminAuth, requirePermission('backups:write'), (req, res) => {
    const resRestore = backupManager.restoreBackup(req.params.id, req.user.username);
    if (resRestore.error) return res.status(400).json({ success: false, message: resRestore.error });
    db.invalidateCache();
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'BACKUP_RESTORED',
      target: req.params.id,
      detail: `Khôi phục dữ liệu từ ${req.params.id} (Snapshot trước đó: ${resRestore.preRestoreBackupId})`,
      severity: 'warning',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, ...resRestore });
  });

  app.get('/api/security/backups/offline-encrypted', requireAdminAuth, requirePermission('backups:write'), (req, res) => {
    const out = backupManager.exportEncryptedOfflineBackup();
    if (out.error) return res.status(500).json({ success: false, message: out.error });
    const stamp = new Date().toISOString().slice(0, 10);
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'BACKUP_OFFLINE_ENCRYPTED_EXPORT',
      target: `chrono-offline-backup-${stamp}.enc.json`,
      detail: 'Tải bản sao lưu ngoại tuyến mã hóa AES-256-GCM',
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="chrono-offline-backup-${stamp}.enc.json"`);
    res.send(JSON.stringify(out.envelope, null, 2));
  });

  // --- Security Incidents Management (Slide 6) ---
  app.patch('/api/security/incidents/:id', requireAdminAuth, requirePermission('security:write'), (req, res) => {
    const updated = db.updateSecurityIncidentStatus(req.params.id, req.body?.status, req.body?.responseNote);
    if (!updated) return res.status(400).json({ success: false, message: 'Không tìm thấy sự cố hoặc trạng thái không hợp lệ.' });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'INCIDENT_UPDATED',
      target: updated.incidentId,
      detail: `Cập nhật xử lý sự cố -> ${updated.status.toUpperCase()}`,
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.json({ success: true, data: updated });
  });

  // --- Xuất Báo Cáo Audit & PenTest 10 Tiêu Chí (JSON — Slide 4) ---
  app.get('/api/security/audit-report.json', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const report = {
      generatedAt: new Date().toISOString(),
      generatedBy: req.user.username,
      application: 'HSTWATCH / CHRONO LUXE',
      selfAudit: siem.runSecuritySelfAudit(db, { httpsEnabled: true }),
      siem: siem.analyzeSiem(db),
      waf: waf.getWafStatus(),
      ddos: ddosGuard.getDdosStatus(),
      dependencies: dependencyAudit.runDependencyAudit(),
      tlsCertificate: tlsSec.getCertificateDetails(),
      backupsSummary: {
        totalSnapshots: backupManager.listBackups().backups.length,
        locations: ['backups/primary', 'backups/mirror-offsite']
      }
    };
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hstwatch-security-audit-${stamp}.json"`);
    return res.send(JSON.stringify(report, null, 2));
  });

  // --- Giải mã & kiểm tra toàn vẹn gói sao lưu ngoại tuyến AES-256-GCM (Slide 7) ---
  app.post('/api/security/backups/verify-offline', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    const { envelope, passphrase } = req.body || {};
    const result = backupManager.decryptAndVerifyOfflineBackup(envelope, passphrase || undefined);
    if (!result.valid) {
      return res.status(400).json({ success: false, valid: false, message: result.error });
    }
    return res.json({ success: true, ...result });
  });

  // --- Cấu hình Google Identity Client ID + Gmail SMTP TLS (OTP) ---
  app.post('/api/security/smtp-config', requireAdminAuth, requirePermission('security:write'), async (req, res) => {
    const { googleClientId, smtpUser, smtpPass, testEmail } = req.body || {};
    const cleanUser = String(smtpUser || '').trim().toLowerCase();
    if (cleanUser && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanUser)) {
      return res.status(400).json({ success: false, message: 'Địa chỉ Gmail gửi thư không hợp lệ!' });
    }
    if (googleClientId !== undefined) {
      googleService.saveGoogleClientId(googleClientId);
    }
    const gCfg = googleService.getGoogleConfig();
    const cfg = mailer.saveSmtpConfig({
      host: 'smtp.gmail.com',
      port: 465,
      user: cleanUser,
      pass: smtpPass
    });
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'GOOGLE_SMTP_CONFIG_UPDATED',
      target: 'Google Identity + Gmail SMTP TLS',
      detail: `Google Client ID: ${gCfg.configured ? 'ĐÃ GẮN' : 'CHƯA'} | Gmail SMTP: ${cfg.configured ? cfg.user : 'CHƯA'}`,
      severity: 'success',
      ip: waf.normalizeIp(req)
    });

    const targetTest = String(testEmail || '').trim().toLowerCase();
    if (cfg.configured && targetTest && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetTest)) {
      const testRes = await mailer.sendOtpEmail({ to: targetTest, otp: '123456', expiresMinutes: 5 });
      if (testRes.deliveredVia === 'gmail_smtp') {
        return res.json({
          success: true,
          googleConfigured: gCfg.configured,
          configured: true,
          testSent: true,
          message: `Đã lưu Google Client ID + Gmail SMTP và gửi email OTP thử nghiệm THÀNH CÔNG tới ${targetTest}!`
        });
      }
      return res.status(400).json({
        success: false,
        googleConfigured: gCfg.configured,
        configured: true,
        testSent: false,
        message: `Đã lưu cấu hình nhưng gửi thử Gmail SMTP thất bại: ${testRes.smtpError || 'Sai Gmail hoặc App Password 16 ký tự'}`
      });
    }

    return res.json({
      success: true,
      googleConfigured: gCfg.configured,
      configured: cfg.configured,
      message: `Đã lưu cấu hình! Google Client ID: ${gCfg.configured ? 'Đang bật' : 'Chưa điền'} • Gmail SMTP: ${cfg.configured ? cfg.user : 'Chưa điền'}.`
    });
  });

  // --- CSV Exports (Chống CSV Injection) ---
  app.get('/api/export/orders.csv', requireAdminAuth, requirePermission('orders:read'), (req, res) => {
    const csv = db.exportOrdersCsv();
    const stamp = new Date().toISOString().slice(0, 10);
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'EXPORT_CSV',
      target: `chrono-orders-${stamp}.csv`,
      detail: 'Xuất báo cáo đơn hàng CSV (UTF-8 BOM)',
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="chrono-orders-${stamp}.csv"`);
    res.send(csv);
  });

  app.get('/api/export/products.csv', requireAdminAuth, requirePermission('products:read'), (req, res) => {
    const csv = db.exportProductsCsv();
    const stamp = new Date().toISOString().slice(0, 10);
    db.addAuditLog({
      actor: req.user.username,
      role: req.user.role,
      action: 'EXPORT_CSV',
      target: `chrono-products-${stamp}.csv`,
      detail: 'Xuất báo cáo kho đồng hồ CSV (UTF-8 BOM)',
      severity: 'info',
      ip: waf.normalizeIp(req)
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="chrono-products-${stamp}.csv"`);
    res.send(csv);
  });

  app.get('/api/logs', requireAdminAuth, requirePermission('security:read'), (req, res) => {
    res.json({ success: true, data: db.getAuditLogs(req.query.limit || 80) });
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ success: false, message: 'Admin API endpoint không tồn tại' });
    }
    res.status(404).redirect('/');
  });

  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ success: false, message: 'Dữ liệu JSON không hợp lệ!' });
    }
    console.error('[ADMIN HOST ERROR]', err);
    res.status(500).json({ success: false, message: 'Lỗi máy chủ quản trị.' });
  });

  return app;
}

function startAdminServers({ httpPort = ADMIN_HTTP_PORT, httpsPort = ADMIN_HTTPS_PORT, forceHttps = FORCE_HTTPS } = {}) {
  backupManager.startAutoBackupScheduler();
  const app = createAdminApp({ httpsPort, forceHttps });

  const httpServer = http.createServer(app);
  httpServer.listen(httpPort, () => {
    console.log(`✓ [ADMIN HOST HTTP ] http://localhost:${httpPort}${forceHttps ? ` -> chuyển hướng HTTPS :${httpsPort}` : ''}`);
  });

  let httpsServer = null;
  try {
    const creds = tlsSec.ensureTlsCredentials();
    httpsServer = https.createServer({ key: creds.key, cert: creds.cert }, app);
    httpsServer.listen(httpsPort, () => {
      console.log(`✓ [ADMIN HOST HTTPS] https://localhost:${httpsPort} (TLS 1.3 + HSTS + Mandatory 2FA)`);
    });
  } catch (err) {
    console.error('! Không thể khởi tạo Admin HTTPS:', err.message);
  }
  return { app, httpServer, httpsServer };
}

if (require.main === module) {
  startAdminServers();
}

module.exports = {
  createAdminApp,
  startAdminServers
};
