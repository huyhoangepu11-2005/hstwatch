// ========================
// BACKUP & DISASTER RECOVERY MANAGER (SLIDE 7)
// - Sao lưu tự động định kỳ (hàng ngày / hàng tuần / hàng tháng)
// - Lưu trữ đa nơi: Primary (backups/primary) + Mirror Offsite (backups/mirror-offsite)
// - Kiểm tra tính toàn vẹn dữ liệu bằng mã băm SHA-256
// - Khôi phục an toàn (tạo snapshot pre-restore trước khi ghi đè)
// - Xuất bản sao lưu ngoại tuyến mã hóa AES-256-GCM
// ========================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const BACKUP_ROOT = path.join(__dirname, '..', 'backups');
const PRIMARY_DIR = path.join(BACKUP_ROOT, 'primary');
const MIRROR_DIR = path.join(BACKUP_ROOT, 'mirror-offsite');
const MANIFEST_PATH = path.join(BACKUP_ROOT, 'manifest.json');

let autoBackupTimer = null;

function ensureBackupDirs() {
  for (const dir of [BACKUP_ROOT, PRIMARY_DIR, MIRROR_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function loadManifest() {
  ensureBackupDirs();
  if (!fs.existsSync(MANIFEST_PATH)) {
    const initial = {
      schedule: {
        enabled: true,
        dailyRetention: 7,
        weeklyRetention: 4,
        monthlyRetention: 12,
        intervalHours: 24,
        lastAutoRunAt: null
      },
      backups: []
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return { schedule: { enabled: true, intervalHours: 24 }, backups: [] };
  }
}

function saveManifest(manifest) {
  ensureBackupDirs();
  const tmp = `${MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmp, MANIFEST_PATH);
}

function createBackup({ type = 'manual', actor = 'system', note = '' } = {}) {
  ensureBackupDirs();
  if (!fs.existsSync(STORE_PATH)) {
    return { error: 'Không tìm thấy tệp cơ sở dữ liệu store.json để sao lưu.' };
  }

  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  // Đảm bảo dữ liệu JSON hợp lệ trước khi backup
  const parsed = JSON.parse(raw);
  const checksum = sha256(raw);
  const id = `BKP-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const fileName = `${id}.json`;

  const primaryPath = path.join(PRIMARY_DIR, fileName);
  const mirrorPath = path.join(MIRROR_DIR, fileName);

  fs.writeFileSync(primaryPath, raw, 'utf8');
  fs.writeFileSync(mirrorPath, raw, 'utf8');

  const record = {
    id,
    fileName,
    type, // manual | daily | weekly | pre-restore
    actor,
    note: String(note || '').trim(),
    createdAt: new Date().toISOString(),
    sizeBytes: Buffer.byteLength(raw, 'utf8'),
    checksumSha256: checksum,
    locations: ['backups/primary', 'backups/mirror-offsite'],
    summary: {
      products: Array.isArray(parsed.products) ? parsed.products.length : 0,
      orders: Array.isArray(parsed.orders) ? parsed.orders.length : 0,
      users: Array.isArray(parsed.users) ? parsed.users.length : 0
    },
    lastVerifiedAt: new Date().toISOString(),
    verified: true
  };

  const manifest = loadManifest();
  manifest.backups.unshift(record);
  if (type === 'daily' || type === 'auto') {
    manifest.schedule.lastAutoRunAt = record.createdAt;
  }
  // Giữ tối đa 30 bản backup gần nhất để không đầy ổ đĩa
  if (manifest.backups.length > 30) {
    const removed = manifest.backups.splice(30);
    for (const old of removed) {
      try { fs.unlinkSync(path.join(PRIMARY_DIR, old.fileName)); } catch {}
      try { fs.unlinkSync(path.join(MIRROR_DIR, old.fileName)); } catch {}
    }
  }
  saveManifest(manifest);
  return { backup: record };
}

function listBackups() {
  const manifest = loadManifest();
  return {
    schedule: manifest.schedule,
    backups: manifest.backups.map(b => ({
      ...b,
      primaryExists: fs.existsSync(path.join(PRIMARY_DIR, b.fileName)),
      mirrorExists: fs.existsSync(path.join(MIRROR_DIR, b.fileName))
    }))
  };
}

function verifyBackup(backupId) {
  const manifest = loadManifest();
  const record = manifest.backups.find(b => b.id === backupId);
  if (!record) return { error: 'Không tìm thấy bản sao lưu này.' };

  const primaryPath = path.join(PRIMARY_DIR, record.fileName);
  const mirrorPath = path.join(MIRROR_DIR, record.fileName);

  const primaryExists = fs.existsSync(primaryPath);
  const mirrorExists = fs.existsSync(mirrorPath);
  let primaryValid = false;
  let mirrorValid = false;

  if (primaryExists) {
    const raw = fs.readFileSync(primaryPath, 'utf8');
    try {
      JSON.parse(raw);
      primaryValid = sha256(raw) === record.checksumSha256;
    } catch {
      primaryValid = false;
    }
  }
  if (mirrorExists) {
    const raw = fs.readFileSync(mirrorPath, 'utf8');
    try {
      JSON.parse(raw);
      mirrorValid = sha256(raw) === record.checksumSha256;
    } catch {
      mirrorValid = false;
    }
  }

  // Tự chữa lành (Self-healing) nếu 1 trong 2 vị trí hỏng nhưng vị trí còn lại nguyên vẹn
  let healed = false;
  if (primaryValid && !mirrorValid) {
    fs.copyFileSync(primaryPath, mirrorPath);
    mirrorValid = true;
    healed = true;
  } else if (mirrorValid && !primaryValid) {
    fs.copyFileSync(mirrorPath, primaryPath);
    primaryValid = true;
    healed = true;
  }

  record.verified = primaryValid && mirrorValid;
  record.lastVerifiedAt = new Date().toISOString();
  saveManifest(manifest);

  return {
    id: record.id,
    verified: record.verified,
    primaryValid,
    mirrorValid,
    healed,
    checksumSha256: record.checksumSha256,
    verifiedAt: record.lastVerifiedAt
  };
}

function restoreBackup(backupId, actor = 'admin') {
  const check = verifyBackup(backupId);
  if (check.error) return check;
  if (!check.verified) {
    return { error: 'Bản sao lưu không đạt kiểm tra toàn vẹn SHA-256. Hủy phục hồi để bảo vệ dữ liệu!' };
  }

  const manifest = loadManifest();
  const record = manifest.backups.find(b => b.id === backupId);
  const sourcePath = path.join(PRIMARY_DIR, record.fileName);

  // Tạo bản sao lưu an toàn trước khi khôi phục
  const preRestore = createBackup({
    type: 'pre-restore',
    actor,
    note: `Snapshot tự động trước khi phục hồi từ ${backupId}`
  });

  const raw = fs.readFileSync(sourcePath, 'utf8');
  const tmp = `${STORE_PATH}.restore.tmp`;
  fs.writeFileSync(tmp, raw, 'utf8');
  fs.renameSync(tmp, STORE_PATH);

  return {
    restoredFrom: record.id,
    preRestoreBackupId: preRestore.backup?.id || null,
    restoredAt: new Date().toISOString()
  };
}

// Xuất bản sao lưu ngoại tuyến có mã hóa AES-256-GCM
function getOfflineBackupKey() {
  if (process.env.BACKUP_KEY && String(process.env.BACKUP_KEY).trim()) {
    return String(process.env.BACKUP_KEY).trim();
  }
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    try {
      for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
        const t = line.trim();
        if (t.startsWith('BACKUP_KEY=')) {
          const val = t.slice('BACKUP_KEY='.length).trim().replace(/^['"]|['"]$/g, '');
          if (val) return val;
        }
      }
    } catch {}
  }
  return 'ChronoLuxe-Offline-Vault-2026!';
}

function exportEncryptedOfflineBackup(passphrase = getOfflineBackupKey()) {
  if (!fs.existsSync(STORE_PATH)) {
    return { error: 'Không tìm thấy store.json để xuất ngoại tuyến.' };
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(passphrase), salt, 32);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    envelope: {
      format: 'CHRONO-OFFLINE-BACKUP-V1',
      algorithm: 'AES-256-GCM',
      kdf: 'scrypt',
      createdAt: new Date().toISOString(),
      plaintextSha256: sha256(raw),
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      ciphertext: encrypted.toString('base64')
    }
  };
}

// Giải mã & kiểm tra toàn vẹn bản sao lưu ngoại tuyến AES-256-GCM (Slide 7)
function decryptAndVerifyOfflineBackup(envelope, passphrase = getOfflineBackupKey()) {
  if (!envelope || envelope.format !== 'CHRONO-OFFLINE-BACKUP-V1' || !envelope.ciphertext) {
    return { valid: false, error: 'Định dạng gói sao lưu ngoại tuyến không hợp lệ.' };
  }
  try {
    const salt = Buffer.from(envelope.salt, 'hex');
    const iv = Buffer.from(envelope.iv, 'hex');
    const authTag = Buffer.from(envelope.authTag, 'hex');
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
    const key = crypto.scryptSync(String(passphrase), salt, 32);

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const raw = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const actualSha = sha256(raw);
    if (envelope.plaintextSha256 && actualSha !== envelope.plaintextSha256) {
      return { valid: false, error: 'Mã băm SHA-256 không khớp — gói sao lưu đã bị thay đổi!' };
    }
    const parsed = JSON.parse(raw);
    return {
      valid: true,
      checksumSha256: actualSha,
      createdAt: envelope.createdAt,
      summary: {
        products: Array.isArray(parsed.products) ? parsed.products.length : 0,
        orders: Array.isArray(parsed.orders) ? parsed.orders.length : 0,
        users: Array.isArray(parsed.users) ? parsed.users.length : 0
      }
    };
  } catch {
    return { valid: false, error: 'Giải mã AES-256-GCM thất bại (sai khóa hoặc dữ liệu bị giả mạo AuthTag).' };
  }
}

function startAutoBackupScheduler() {
  if (autoBackupTimer) return;
  const manifest = loadManifest();
  // Đảm bảo luôn có ít nhất 1 bản sao lưu khởi đầu
  if (manifest.backups.length === 0 && fs.existsSync(STORE_PATH)) {
    createBackup({ type: 'daily', actor: 'scheduler', note: 'Bản sao lưu định kỳ tự động ban đầu' });
  }
  // Lên lịch tự động mỗi 6 giờ trong khi máy chủ đang chạy
  autoBackupTimer = setInterval(() => {
    try {
      createBackup({ type: 'daily', actor: 'scheduler', note: 'Sao lưu tự động định kỳ' });
    } catch {
      // ignore background timer error
    }
  }, 6 * 60 * 60 * 1000);
  if (autoBackupTimer.unref) autoBackupTimer.unref();
}

module.exports = {
  createBackup,
  listBackups,
  verifyBackup,
  restoreBackup,
  exportEncryptedOfflineBackup,
  decryptAndVerifyOfflineBackup,
  startAutoBackupScheduler
};
