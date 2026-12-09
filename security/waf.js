// ========================
// WEB APPLICATION FIREWALL (WAF)
// Chống SQL Injection, XSS, Path Traversal, Command Injection, Prototype Pollution
// Hỗ trợ IP Blacklist / Whitelist động & Tự động chặn IP vi phạm lặp lại
// ========================

const fs = require('fs');
const path = require('path');

const WAF_STATE_PATH = path.join(__dirname, '..', 'data', 'waf-state.json');

const DEFAULT_RULES = {
  sqli: {
    id: 'sqli',
    name: 'SQL Injection Filter',
    enabled: true,
    severity: 'danger',
    patterns: [
      /(\bunion\b\s+(all\s+)?\bselect\b)/i,
      /(\bselect\b.+\bfrom\b\s+[a-z0-9_]+)/i,
      /(\bdrop\b\s+(table|database)\b)/i,
      /(\binsert\b\s+into\b|\bdelete\b\s+from\b|\bupdate\b\s+\w+\s+\bset\b)/i,
      /(['"`]\s*(or|and)\s*['"`]?\s*\d+\s*=\s*\d+)/i,
      /(\bor\b\s+1\s*=\s*1\b|\band\b\s+1\s*=\s*1\b)/i,
      /(--\s|\/\*[\s\S]*?\*\/|;\s*(drop|select|delete|exec|shutdown)\b)/i,
      /\b(sleep|benchmark|waitfor\s+delay|pg_sleep)\s*\(/i
    ]
  },
  xss: {
    id: 'xss',
    name: 'Cross-Site Scripting (XSS) Filter',
    enabled: true,
    severity: 'danger',
    patterns: [
      /<\s*script\b[^>]*>/i,
      /<\s*\/\s*script\s*>/i,
      /javascript\s*:/i,
      /\bon(error|load|click|mouseover|focus|blur|submit|input)\s*=/i,
      /<\s*(iframe|object|embed|svg|math|form)\b[^>]*>/i,
      /document\.(cookie|domain|write)|window\.location/i
    ]
  },
  pathTraversal: {
    id: 'pathTraversal',
    name: 'Path Traversal & LFI Filter',
    enabled: true,
    severity: 'danger',
    patterns: [
      /(\.\.[/\\]){2,}/,
      /%2e%2e(%2f|%5c)/i,
      /(\/etc\/passwd|\/etc\/shadow|c:\\windows\\system32|win\.ini)/i
    ]
  },
  cmdInjection: {
    id: 'cmdInjection',
    name: 'OS Command Injection Filter',
    enabled: true,
    severity: 'danger',
    patterns: [
      /(;|\|\||&&)\s*(cat|ls|whoami|id|uname|curl|wget|powershell|cmd\.exe|nc\b|bash\b|sh\b)/i,
      /`[^`]*(whoami|cat|id|curl|wget|bash)[^`]*`/i,
      /\$\([^)]*(whoami|cat|id|curl|wget|bash)[^)]*\)/i
    ]
  },
  protoPollution: {
    id: 'protoPollution',
    name: 'Prototype Pollution Filter',
    enabled: true,
    severity: 'warning',
    patterns: [
      /"__proto__"\s*:/i,
      /"constructor"\s*:\s*\{\s*"prototype"/i,
      /\b__proto__\b/i
    ]
  }
};

let state = {
  enabled: true,
  autoBanThreshold: 5,
  autoBanDurationMs: 15 * 60 * 1000,
  rules: {
    sqli: true,
    xss: true,
    pathTraversal: true,
    cmdInjection: true,
    protoPollution: true
  },
  whitelist: ['127.0.0.1', '::1', '::ffff:127.0.0.1'],
  blacklist: [],
  stats: {
    totalInspected: 0,
    totalBlocked: 0,
    byRule: { sqli: 0, xss: 0, pathTraversal: 0, cmdInjection: 0, protoPollution: 0, ipBlacklist: 0 }
  },
  recentBlocks: []
};

const ipViolations = new Map();
let lastLoadedMtime = 0;

function loadState() {
  try {
    if (fs.existsSync(WAF_STATE_PATH)) {
      const stat = fs.statSync(WAF_STATE_PATH);
      if (stat.mtimeMs !== lastLoadedMtime) {
        const parsed = JSON.parse(fs.readFileSync(WAF_STATE_PATH, 'utf8'));
        state = {
          ...state,
          ...parsed,
          rules: { ...state.rules, ...(parsed.rules || {}) },
          stats: {
            ...state.stats,
            ...(parsed.stats || {}),
            byRule: { ...state.stats.byRule, ...(parsed.stats?.byRule || {}) }
          }
        };
        lastLoadedMtime = stat.mtimeMs;
      }
    }
  } catch {
    // ignore corrupt state
  }
}

function saveState() {
  try {
    const dir = path.dirname(WAF_STATE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${WAF_STATE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, WAF_STATE_PATH);
    lastLoadedMtime = fs.statSync(WAF_STATE_PATH).mtimeMs;
  } catch {
    // ignore write errors
  }
}

function normalizeIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  const raw = fwd ? String(fwd).split(',')[0].trim() : (req.socket?.remoteAddress || req.ip || '127.0.0.1');
  return raw.replace(/^::ffff:/, '');
}

function isIpBlacklisted(ip) {
  loadState();
  const now = Date.now();
  let changed = false;
  state.blacklist = state.blacklist.filter(entry => {
    if (entry.expiresAt && entry.expiresAt <= now) {
      changed = true;
      return false;
    }
    return true;
  });
  if (changed) saveState();
  return state.blacklist.find(e => e.ip === ip) || null;
}

function isIpWhitelisted(ip) {
  loadState();
  return state.whitelist.includes(ip);
}

function extractStrings(value, depth = 0, out = []) {
  if (depth > 6 || value == null) return out;
  if (typeof value === 'string') {
    if (value.length > 0) out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) extractStrings(item, depth + 1, out);
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      extractStrings(v, depth + 1, out);
    }
  }
  return out;
}

function inspectPayload(samples) {
  loadState();
  for (const [ruleId, rule] of Object.entries(DEFAULT_RULES)) {
    if (!state.rules[ruleId]) continue;
    for (const sample of samples) {
      for (const pattern of rule.patterns) {
        if (pattern.test(sample)) {
          return {
            matched: true,
            ruleId,
            ruleName: rule.name,
            severity: rule.severity,
            excerpt: String(sample).slice(0, 140)
          };
        }
      }
    }
  }
  return { matched: false };
}

function recordBlock(ip, method, url, match, onEvent) {
  state.stats.totalBlocked += 1;
  state.stats.byRule[match.ruleId] = (state.stats.byRule[match.ruleId] || 0) + 1;
  const blockRecord = {
    id: `WAF-${Date.now().toString(36).toUpperCase()}`,
    ip,
    method,
    url: String(url).slice(0, 200),
    ruleId: match.ruleId,
    ruleName: match.ruleName,
    excerpt: match.excerpt || '',
    timestamp: new Date().toISOString()
  };
  state.recentBlocks.unshift(blockRecord);
  if (state.recentBlocks.length > 100) state.recentBlocks = state.recentBlocks.slice(0, 100);

  // Tự động chặn IP (trừ whitelist localhost) nếu vi phạm nhiều lần liên tiếp
  if (!isIpWhitelisted(ip) && match.ruleId !== 'ipBlacklist') {
    const rec = ipViolations.get(ip) || { count: 0, firstAt: Date.now() };
    if (Date.now() - rec.firstAt > 10 * 60 * 1000) {
      rec.count = 0;
      rec.firstAt = Date.now();
    }
    rec.count += 1;
    ipViolations.set(ip, rec);
    if (rec.count >= state.autoBanThreshold) {
      addToBlacklist(ip, `Tự động chặn do ${rec.count} lần vi phạm WAF (${match.ruleName})`, state.autoBanDurationMs);
    }
  }

  saveState();
  if (typeof onEvent === 'function') {
    onEvent({
      actor: ip,
      role: 'waf',
      action: `WAF_BLOCK_${match.ruleId.toUpperCase()}`,
      target: `${method} ${String(url).slice(0, 100)}`,
      detail: `WAF chặn tấn công [${match.ruleName}]: ${match.excerpt || 'IP bị chặn'}`,
      severity: 'danger',
      ip
    });
  }
  return blockRecord;
}

function addToBlacklist(ip, reason = 'Chặn thủ công bởi Quản trị viên', durationMs = null) {
  loadState();
  const cleanIp = String(ip || '').trim().replace(/^::ffff:/, '');
  if (!cleanIp) return { error: 'Địa chỉ IP không hợp lệ.' };
  state.blacklist = state.blacklist.filter(e => e.ip !== cleanIp);
  const entry = {
    ip: cleanIp,
    reason: String(reason || '').trim(),
    createdAt: new Date().toISOString(),
    expiresAt: durationMs ? Date.now() + durationMs : null
  };
  state.blacklist.unshift(entry);
  saveState();
  return { entry };
}

function removeFromBlacklist(ip) {
  loadState();
  const cleanIp = String(ip || '').trim().replace(/^::ffff:/, '');
  const before = state.blacklist.length;
  state.blacklist = state.blacklist.filter(e => e.ip !== cleanIp);
  ipViolations.delete(cleanIp);
  saveState();
  return state.blacklist.length < before;
}

function updateRule(ruleId, enabled) {
  loadState();
  if (!(ruleId in state.rules)) return null;
  state.rules[ruleId] = Boolean(enabled);
  saveState();
  return state.rules;
}

function setWafEnabled(enabled) {
  loadState();
  state.enabled = Boolean(enabled);
  saveState();
  return state.enabled;
}

function getWafStatus() {
  loadState();
  return {
    enabled: state.enabled,
    autoBanThreshold: state.autoBanThreshold,
    rules: Object.values(DEFAULT_RULES).map(r => ({
      id: r.id,
      name: r.name,
      severity: r.severity,
      enabled: Boolean(state.rules[r.id]),
      blockedCount: state.stats.byRule[r.id] || 0
    })),
    whitelist: [...state.whitelist],
    blacklist: [...state.blacklist],
    stats: { ...state.stats, byRule: { ...state.stats.byRule } },
    recentBlocks: state.recentBlocks.slice(0, 30)
  };
}

function createWafMiddleware({ onEvent, skipPaths = [] } = {}) {
  return function wafMiddleware(req, res, next) {
    loadState();
    const ip = normalizeIp(req);

    // 1. Luôn kiểm tra IP Blacklist
    const banEntry = isIpBlacklisted(ip);
    if (banEntry) {
      const rec = recordBlock(ip, req.method, req.originalUrl || req.url, {
        ruleId: 'ipBlacklist',
        ruleName: 'IP Blacklist Enforcement',
        excerpt: banEntry.reason
      }, onEvent);
      res.setHeader('X-WAF-Action', 'BLOCKED');
      res.setHeader('X-WAF-Rule', 'ipBlacklist');
      if (req.path.startsWith('/api/')) {
        return res.status(403).json({
          success: false,
          blockedByWaf: true,
          incidentId: rec.id,
          rule: 'IP_BLACKLIST',
          message: `Truy cập bị từ chối bởi Tường lửa ứng dụng (WAF). Lý do: ${banEntry.reason}`
        });
      }
      return res.status(403).send(`<h1>403 Forbidden — WAF Blocked</h1><p>Mã sự cố: ${rec.id}</p>`);
    }

    if (!state.enabled) return next();

    // Bỏ qua tài nguyên tĩnh thuần
    const reqPath = req.path || '';
    if (/\.(css|js|svg|png|jpg|jpeg|webp|ico|woff2?)$/i.test(reqPath)) {
      return next();
    }
    if (skipPaths.some(p => reqPath.startsWith(p))) {
      return next();
    }

    state.stats.totalInspected += 1;

    // Thu thập mẫu kiểm tra từ URL, query, body, một số header đáng nghi
    const samples = [];
    try { samples.push(decodeURIComponent(req.originalUrl || req.url || '')); } catch { samples.push(req.originalUrl || req.url || ''); }
    extractStrings(req.query, 0, samples);
    extractStrings(req.body, 0, samples);
    if (req.headers?.['user-agent']) samples.push(String(req.headers['user-agent']));
    if (req.headers?.referer) samples.push(String(req.headers.referer));

    const match = inspectPayload(samples);
    if (match.matched) {
      const rec = recordBlock(ip, req.method, req.originalUrl || req.url, match, onEvent);
      res.setHeader('X-WAF-Action', 'BLOCKED');
      res.setHeader('X-WAF-Rule', match.ruleId);
      if (req.path.startsWith('/api/') || req.headers.accept?.includes('application/json')) {
        return res.status(403).json({
          success: false,
          blockedByWaf: true,
          incidentId: rec.id,
          rule: match.ruleId,
          ruleName: match.ruleName,
          message: `Yêu cầu bị chặn bởi WAF (${match.ruleName}). Mã sự cố: ${rec.id}`
        });
      }
      return res.status(403).send(
        `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>403 WAF Blocked</title></head>` +
        `<body style="font-family:sans-serif;max-width:560px;margin:80px auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">` +
        `<h2 style="color:#b91c1c;">Truy cập bị chặn bởi Tường lửa Ứng dụng Web (WAF)</h2>` +
        `<p>Hệ thống phát hiện mẫu yêu cầu có dấu hiệu nguy hiểm: <strong>${match.ruleName}</strong>.</p>` +
        `<p>Mã sự cố: <code>${rec.id}</code></p><a href="/">Quay về trang chủ</a></body></html>`
      );
    }

    res.setHeader('X-WAF-Action', 'ALLOW');
    return next();
  };
}

module.exports = {
  createWafMiddleware,
  inspectPayload,
  addToBlacklist,
  removeFromBlacklist,
  updateRule,
  setWafEnabled,
  getWafStatus,
  normalizeIp
};
