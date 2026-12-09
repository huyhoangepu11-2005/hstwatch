// ========================
// HSTWATCH / CHRONO LUXE — UNIFIED MULTI-HOST & CLOUD LAUNCHER
// 1. Localhost Mode (mặc định trên máy cá nhân):
//    - Storefront (Khách hàng): HTTP :5001  |  HTTPS :5443
//    - Admin Host (Quản trị):   HTTP :5002  |  HTTPS :5444
// 2. Cloud Mode (Render.com Free Tier — tự động kích hoạt khi RENDER=true hoặc CLOUD_MODE=true):
//    - Chạy chuẩn 1 cổng PORT của Render (HTTPS ổ khóa xanh do Render TLS edge quản lý)
//    - Storefront tại /  |  Cổng Quản Trị cô lập (cookie riêng + 2FA) tại /admin-host
// ========================

const express = require('express');
const http = require('http');
const { createStorefrontApp, startStorefrontServers } = require('./storefrontServer');
const { createAdminApp, startAdminServers } = require('./adminServer');
const backupManager = require('./security/backupManager');

const IS_CLOUD_MODE = process.env.RENDER === 'true' || process.env.CLOUD_MODE === 'true';

function createCloudCombinedApp(options = {}) {
  const forceHttps = options.forceHttps ?? (process.env.FORCE_HTTPS === 'true');
  const rootApp = express();
  rootApp.disable('x-powered-by');
  rootApp.set('trust proxy', 1);

  const adminApp = createAdminApp({
    forceHttps,
    basePath: '/admin-host',
    storefrontUrl: '/'
  });
  const storeApp = createStorefrontApp({
    forceHttps,
    adminPortalUrl: '/admin-host'
  });

  // Health check chuẩn cho Render.com
  rootApp.get('/healthz', (req, res) => {
    res.status(200).json({ ok: true, service: 'hstwatch', mode: 'cloud' });
  });

  // Mount Admin Host cô lập tại /admin-host (cookie Path=/admin-host, bắt buộc 2FA)
  rootApp.use('/admin-host', adminApp);
  // Mount Storefront tại /
  rootApp.use('/', storeApp);

  return rootApp;
}

function startCloudServer() {
  backupManager.startAutoBackupScheduler();
  const port = Number(process.env.PORT || 10000);
  const app = createCloudCombinedApp();
  const server = http.createServer(app);
  server.listen(port, '0.0.0.0', () => {
    const publicUrl = process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;
    console.log('\n===============================================================');
    console.log('  HSTWATCH / CHRONO LUXE — CLOUD PRODUCTION MODE (RENDER.COM)');
    console.log('===============================================================');
    console.log(`✓ [STOREFRONT] ${publicUrl}`);
    console.log(`✓ [ADMIN 2FA ] ${publicUrl}/admin-host/login`);
    console.log(`✓ [POLICY    ] ${publicUrl}/security-policy`);
    console.log(`✓ [HEALTH    ] ${publicUrl}/healthz`);
    console.log('===============================================================\n');
  });
  return { app, server };
}

if (require.main === module) {
  if (IS_CLOUD_MODE) {
    startCloudServer();
  } else {
    console.log('\n===============================================================');
    console.log('  CHRONO LUXE HOROLOGY — MULTI-HOST SECURE ARCHITECTURE 2026');
    console.log('===============================================================');
    startStorefrontServers();
    startAdminServers();
    console.log('---------------------------------------------------------------');
    console.log('  [Khách hàng]  http://localhost:5001       | https://localhost:5443');
    console.log('                http://HSTWATCH.local:5001  | https://HSTWATCH.local:5443');
    console.log('  [Quản trị]    http://localhost:5002       | https://localhost:5444');
    console.log('                http://admin.HSTWATCH.local:5002 | https://admin.HSTWATCH.local:5444');
    console.log('  Mẹo: Chạy với FORCE_HTTPS=true để tự động chuyển HTTP -> HTTPS');
    console.log('===============================================================\n');
  }
}

module.exports = {
  createStorefrontApp,
  createAdminApp,
  createCloudCombinedApp,
  startStorefrontServers,
  startAdminServers,
  startCloudServer
};
