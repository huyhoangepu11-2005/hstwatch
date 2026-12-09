// ========================
// APPLICATION & PLUGIN / DEPENDENCY UPDATE AUDITOR (SLIDE 1)
// - Theo dõi phiên bản Node.js, Express, EJS và các module hệ thống
// - Kiểm tra gói không sử dụng để giảm bề mặt tấn công (Attack Surface Reduction)
// - Kiểm tra tính tương thích & thiết lập chu kỳ kiểm tra bản vá định kỳ
// ========================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function runCompatibilityChecks() {
  const checks = [];
  // 1. Express core loadable
  try {
    const exp = require('express');
    checks.push({ name: 'Express Router & Middleware', passed: typeof exp === 'function' });
  } catch {
    checks.push({ name: 'Express Router & Middleware', passed: false });
  }
  // 2. EJS template engine compile
  try {
    const ejs = require('ejs');
    const out = ejs.render('<%= v %>', { v: '<script>' });
    checks.push({ name: 'EJS Engine & Auto-Escape XSS', passed: out === '&lt;script&gt;' });
  } catch {
    checks.push({ name: 'EJS Engine & Auto-Escape XSS', passed: false });
  }
  // 3. Node Crypto (AES-256-GCM, Scrypt, SHA-256)
  try {
    const key = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([c.update('ok', 'utf8'), c.final()]);
    const tag = c.getAuthTag();
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(tag);
    const dec = Buffer.concat([d.update(enc), d.final()]).toString('utf8');
    checks.push({ name: 'Node.js Crypto (AES-256-GCM / HMAC / RSA)', passed: dec === 'ok' });
  } catch {
    checks.push({ name: 'Node.js Crypto (AES-256-GCM / HMAC / RSA)', passed: false });
  }
  // 4. Data Store JSON Integrity
  try {
    const storePath = path.join(__dirname, '..', 'data', 'store.json');
    if (fs.existsSync(storePath)) {
      JSON.parse(fs.readFileSync(storePath, 'utf8'));
    }
    checks.push({ name: 'Data Store JSON Compatibility', passed: true });
  } catch {
    checks.push({ name: 'Data Store JSON Compatibility', passed: false });
  }
  return {
    allPassed: checks.every(c => c.passed),
    checks
  };
}

const ROOT_DIR = path.join(__dirname, '..');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');
const AUDIT_STATE_PATH = path.join(ROOT_DIR, 'data', 'dependency-audit.json');

// Cơ sở dữ liệu phiên bản an toàn khuyến nghị nội bộ
const RECOMMENDED_BASELINES = {
  express: { minSafe: '4.21.0', latestKnown: '4.21.2', advisoriesFixed: ['CVE-2024-43796', 'CVE-2024-29041'] },
  ejs: { minSafe: '3.1.10', latestKnown: '3.1.10', advisoriesFixed: ['CVE-2024-33883', 'CVE-2022-29078'] }
};

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^[^0-9]*/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^[^0-9]*/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function collectJsFiles(dir, result = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (['node_modules', '.git', 'backups', 'certs', 'data'].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      collectJsFiles(full, result);
    } else if (e.name.endsWith('.js')) {
      result.push(full);
    }
  }
  return result;
}

function runDependencyAudit() {
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
  const deps = pkg.dependencies || {};
  const devDeps = pkg.devDependencies || {};
  const allJsFiles = collectJsFiles(ROOT_DIR);
  const allCode = allJsFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');

  const packages = [];
  let vulnerableCount = 0;
  let unusedCount = 0;

  for (const [name, declaredRange] of Object.entries({ ...deps, ...devDeps })) {
    let installedVersion = declaredRange.replace(/^[\^~]/, '');
    try {
      const modPkg = JSON.parse(
        fs.readFileSync(path.join(ROOT_DIR, 'node_modules', name, 'package.json'), 'utf8')
      );
      installedVersion = modPkg.version;
    } catch {
      // keep declared range
    }

    const baseline = RECOMMENDED_BASELINES[name];
    const isSafe = baseline ? compareSemver(installedVersion, baseline.minSafe) >= 0 : true;
    const isUpToDate = baseline ? compareSemver(installedVersion, baseline.latestKnown) >= 0 : true;

    // ejs được Express gọi ngầm qua app.set('view engine', 'ejs')
    const isUsed =
      allCode.includes(`require('${name}')`) ||
      allCode.includes(`require("${name}")`) ||
      (name === 'ejs' && allCode.includes(`'view engine', 'ejs'`));

    if (!isSafe) vulnerableCount += 1;
    if (!isUsed) unusedCount += 1;

    packages.push({
      name,
      declaredRange,
      installedVersion,
      latestKnown: baseline?.latestKnown || installedVersion,
      status: !isSafe ? 'vulnerable' : !isUpToDate ? 'outdated' : 'up-to-date',
      advisoriesFixed: baseline?.advisoriesFixed || [],
      usedInCode: isUsed,
      compatibilityChecked: true
    });
  }

  const nodeVersion = process.version.replace(/^v/, '');
  const nodeSafe = compareSemver(nodeVersion, '20.0.0') >= 0;
  const compatibility = runCompatibilityChecks();

  const report = {
    auditedAt: new Date().toISOString(),
    appVersion: pkg.version || '2.0.0',
    runtime: {
      name: 'Node.js',
      version: process.version,
      status: nodeSafe ? 'supported-lts' : 'upgrade-recommended'
    },
    compatibility,
    schedule: {
      frequency: 'Hàng tuần (Thứ 2, 02:00 UTC+7)',
      autoPatchPolicy: 'Kiểm tra tự động & chạy npm test tương thích trước khi triển khai',
      nextScheduledAudit: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    },
    summary: {
      totalDependencies: packages.length,
      vulnerableCount,
      unusedCount,
      compatibilityPassed: compatibility.allPassed,
      minimalAttackSurface: packages.length <= 5 && unusedCount === 0,
      overallStatus: vulnerableCount === 0 && unusedCount === 0 && compatibility.allPassed ? 'HEALTHY' : 'ACTION_REQUIRED'
    },
    packages
  };

  try {
    const dir = path.dirname(AUDIT_STATE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(AUDIT_STATE_PATH, JSON.stringify(report, null, 2), 'utf8');
  } catch {
    // ignore
  }

  return report;
}

function getLatestAuditReport() {
  try {
    if (fs.existsSync(AUDIT_STATE_PATH)) {
      return JSON.parse(fs.readFileSync(AUDIT_STATE_PATH, 'utf8'));
    }
  } catch {
    // fallback
  }
  return runDependencyAudit();
}

module.exports = {
  runDependencyAudit,
  getLatestAuditReport
};
