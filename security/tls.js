// ========================
// HTTPS / TLS CERTIFICATE GENERATOR & TRANSPORT SECURITY (SLIDE 10)
// - Tự sinh chứng chỉ X.509 v3 tự ký (RSA-2048, SHA-256) bằng Node.js crypto thuần
// - Hỗ trợ tự động chuyển hướng HTTP -> HTTPS khi bật FORCE_HTTPS
// - Thiết lập HSTS + CSP upgrade-insecure-requests (loại bỏ Mixed Content)
// ========================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CERT_DIR = path.join(__dirname, '..', 'certs');
const KEY_PATH = path.join(CERT_DIR, 'localhost-key.pem');
const CERT_PATH = path.join(CERT_DIR, 'localhost-cert.pem');

// --- Minimal ASN.1 DER encoder for self-signed X.509 v3 certificate ---
function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, content) {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items) {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items) {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(bufOrNum) {
  let buf = Buffer.isBuffer(bufOrNum) ? bufOrNum : Buffer.from([bufOrNum]);
  while (buf.length > 1 && buf[0] === 0x00 && !(buf[1] & 0x80)) {
    buf = buf.subarray(1);
  }
  if (buf[0] & 0x80) buf = Buffer.concat([Buffer.from([0x00]), buf]);
  return derTag(0x02, buf);
}

function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOctetString(buf) {
  return derTag(0x04, buf);
}

function derOid(oidStr) {
  const parts = oidStr.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let val = parts[i];
    if (val === 0) {
      out.push(0);
      continue;
    }
    const enc = [];
    while (val > 0) {
      enc.unshift(val & 0x7f);
      val >>= 7;
    }
    for (let j = 0; j < enc.length - 1; j++) enc[j] |= 0x80;
    out.push(...enc);
  }
  return derTag(0x06, Buffer.from(out));
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derNull() {
  return Buffer.from([0x05, 0x00]);
}

function derUtcTime(date) {
  const pad = n => String(n).padStart(2, '0');
  const y = String(date.getUTCFullYear()).slice(-2);
  const str = `${y}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return derTag(0x17, Buffer.from(str, 'ascii'));
}

function derName(attrs) {
  return derSeq(
    ...attrs.map(([oid, val]) => derSet(derSeq(derOid(oid), derUtf8(val))))
  );
}

function generateSelfSignedCert() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  const serial = crypto.randomBytes(8);
  serial[0] &= 0x7f;
  if (serial[0] === 0) serial[0] = 1;

  const sha256WithRsa = derSeq(derOid('1.2.840.113549.1.1.11'), derNull());
  const subject = derName([
    ['2.5.4.6', 'VN'],
    ['2.5.4.10', 'CHRONO LUXE Horology'],
    ['2.5.4.3', 'localhost']
  ]);

  const notBefore = new Date(Date.now() - 5 * 60 * 1000);
  const notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

  // Subject Alternative Name extension: hỗ trợ localhost, HSTWATCH.local & nip.io
  const sanDomains = [
    'localhost',
    'hstwatch.local',
    'www.hstwatch.local',
    'admin.hstwatch.local',
    'hstwatch.127.0.0.1.nip.io',
    'admin.hstwatch.127.0.0.1.nip.io',
    'chronoluxe.local',
    'admin.chronoluxe.local'
  ];
  const sanSeq = derSeq(
    ...sanDomains.map(d => derTag(0x82, Buffer.from(d, 'ascii'))),
    derTag(0x87, Buffer.from([127, 0, 0, 1]))
  );
  const sanExt = derSeq(derOid('2.5.29.17'), derOctetString(sanSeq));
  const extensions = derTag(0xa3, derSeq(sanExt));

  const tbsCertificate = derSeq(
    derTag(0xa0, derInt(2)), // X.509 v3
    derInt(serial),
    sha256WithRsa,
    subject,
    derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
    subject,
    publicKey,
    extensions
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(tbsCertificate);
  const signature = signer.sign(privateKey);

  const certDer = derSeq(tbsCertificate, sha256WithRsa, derBitString(signature));
  const b64 = certDer.toString('base64').match(/.{1,64}/g).join('\n');
  const certPem = `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;

  return { key: privateKey, cert: certPem };
}

function ensureTlsCredentials() {
  if (!fs.existsSync(CERT_DIR)) fs.mkdirSync(CERT_DIR, { recursive: true });
  if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    return {
      key: fs.readFileSync(KEY_PATH, 'utf8'),
      cert: fs.readFileSync(CERT_PATH, 'utf8'),
      keyPath: KEY_PATH,
      certPath: CERT_PATH
    };
  }
  const { key, cert } = generateSelfSignedCert();
  fs.writeFileSync(KEY_PATH, key, 'utf8');
  fs.writeFileSync(CERT_PATH, cert, 'utf8');
  return { key, cert, keyPath: KEY_PATH, certPath: CERT_PATH };
}

// Middleware bảo mật tầng vận chuyển: HSTS, chống Mixed Content (CSP), HTTP -> HTTPS redirect
function createTransportSecurityMiddleware({ httpsPort, forceHttps = false } = {}) {
  return function transportSecurityMiddleware(req, res, next) {
    // Luôn thiết lập HSTS + Security Headers chuẩn OWASP
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    // Content Security Policy chống XSS, loại bỏ Mixed Content và cho phép Google Identity Services chính thức
    const cspDirectives = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://accounts.google.com/gsi/style",
      "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
      "img-src 'self' https: data: blob:",
      "connect-src 'self' https: https://accounts.google.com/gsi/",
      "frame-src 'self' https://accounts.google.com/gsi/",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ];
    if (req.secure) {
      cspDirectives.push('upgrade-insecure-requests');
    }
    res.setHeader('Content-Security-Policy', cspDirectives.join('; '));

    // Tự động chuyển hướng HTTP -> HTTPS khi cấu hình bật FORCE_HTTPS
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (forceHttps && !isHttps) {
      const hostHeader = String(req.headers.host || 'localhost');
      const isCloud = process.env.RENDER === 'true' || process.env.CLOUD_MODE === 'true';
      if (isCloud) {
        return res.redirect(301, `https://${hostHeader}${req.originalUrl}`);
      }
      if (httpsPort) {
        const hostName = hostHeader.split(':')[0];
        return res.redirect(301, `https://${hostName}:${httpsPort}${req.originalUrl}`);
      }
    }

    return next();
  };
}

function getCertificateDetails() {
  try {
    const creds = ensureTlsCredentials();
    const x509 = new crypto.X509Certificate(creds.cert);
    return {
      available: true,
      subject: x509.subject,
      issuer: x509.issuer,
      subjectAltName: x509.subjectAltName || 'DNS:localhost, DNS:HSTWATCH.local, DNS:admin.HSTWATCH.local',
      validFrom: x509.validFrom,
      validTo: x509.validTo,
      fingerprint256: x509.fingerprint256,
      keyType: x509.publicKey?.asymmetricKeyType?.toUpperCase() || 'RSA',
      keyBits: x509.publicKey?.asymmetricKeyDetails?.modulusLength || 2048,
      selfSigned: x509.subject === x509.issuer
    };
  } catch (err) {
    return { available: false, error: err.message };
  }
}

module.exports = {
  ensureTlsCredentials,
  getCertificateDetails,
  createTransportSecurityMiddleware,
  CERT_PATH,
  KEY_PATH
};
