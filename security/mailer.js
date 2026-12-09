// ========================
// PURE NODE.JS GMAIL SMTP TLS MAILER (KHÔNG CẦN THƯ VIỆN NGOÀI)
// Gửi mã OTP 6 chữ số thật qua smtp.gmail.com:465 khi có SMTP_USER & SMTP_PASS trong .env
// Nếu chưa cấu hình SMTP local -> trả về chế độ xem trước hộp thư Gmail để test ngay
// ========================

const tls = require('tls');
const fs = require('fs');
const path = require('path');

const ENV_PATH = path.join(__dirname, '..', '.env');

function readEnvFile() {
  const out = {};
  if (!fs.existsSync(ENV_PATH)) return out;
  try {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const idx = t.indexOf('=');
      if (idx === -1) continue;
      const k = t.slice(0, idx).trim();
      let v = t.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (k) out[k] = v;
    }
  } catch {
    // ignore
  }
  return out;
}

function getSmtpConfig() {
  const envFile = readEnvFile();
  const host = String(process.env.SMTP_HOST || envFile.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || envFile.SMTP_PORT || 465);
  const user = String(process.env.SMTP_USER || envFile.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || envFile.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const webhookUrl = String(process.env.EMAIL_WEBHOOK_URL || envFile.EMAIL_WEBHOOK_URL || '').trim();
  const webhookSecret = String(process.env.EMAIL_WEBHOOK_SECRET || envFile.EMAIL_WEBHOOK_SECRET || '').trim();
  const brevoApiKey = String(process.env.BREVO_API_KEY || envFile.BREVO_API_KEY || '').trim();
  return {
    host,
    port,
    user,
    pass,
    webhookUrl,
    webhookSecret,
    brevoApiKey,
    httpsConfigured: Boolean(webhookUrl || brevoApiKey),
    configured: Boolean(webhookUrl || brevoApiKey || (user && pass))
  };
}

// Gửi qua HTTPS (port 443 — không bao giờ bị Render Free tier chặn như cổng SMTP 465/587)
async function sendViaGoogleAppsScript({ webhookUrl, webhookSecret, to, subject, html, otp }) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({ secret: webhookSecret, to, subject, html, otp })
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTPS Mail Webhook lỗi HTTP ${res.status}: ${text.slice(0, 120)}`);
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && parsed.ok === false) {
      throw new Error(parsed.error || 'Apps Script từ chối gửi email.');
    }
  } catch (err) {
    if (err.message && !err.message.includes('JSON')) throw err;
  }
  return { sent: true };
}

async function sendViaBrevoApi({ apiKey, senderEmail, to, subject, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify({
      sender: { name: 'HSTWATCH / CHRONO LUXE', email: senderEmail || 'no-reply@hstwatch.vn' },
      to: [{ email: to }],
      subject,
      htmlContent: html
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Brevo API lỗi HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }
  return { sent: true };
}

function sendSmtpViaTls({ host, port, user, pass, to, subject, html }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 12000 });
    let buffer = '';
    let step = 0;
    let settled = false;

    const finish = (err, res) => {
      if (settled) return;
      settled = true;
      if (err) {
        socket.destroy();
        reject(err);
      } else {
        socket.end();
        resolve(res);
      }
    };

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
    const bodyBase64 = Buffer.from(html, 'utf8').toString('base64').replace(/(.{76})(?=.)/g, '$1\r\n');
    const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2, 10)}@hstwatch.local>`;
    const message = [
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      `From: "HSTWATCH / CHRONO LUXE" <${user}>`,
      `To: <${to}>`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      bodyBase64,
      '.'
    ].join('\r\n');

    const commands = [
      `EHLO hstwatch.local`,
      'AUTH LOGIN',
      Buffer.from(user, 'utf8').toString('base64'),
      Buffer.from(pass, 'utf8').toString('base64'),
      `MAIL FROM:<${user}>`,
      `RCPT TO:<${to}>`,
      'DATA',
      message,
      'QUIT'
    ];

    function nextCommand() {
      if (step >= commands.length) {
        return finish(null, { sent: true });
      }
      const cmd = commands[step++];
      socket.write(`${cmd}\r\n`);
    }

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line) continue;
        // Multi-line SMTP response continues when char 3 is '-'
        if (line.length >= 4 && line[3] === '-') continue;
        const code = parseInt(line.slice(0, 3), 10);
        if (code >= 400) {
          return finish(new Error(`SMTP lỗi ${code}: ${line}`));
        }
        if (step === commands.length) {
          return finish(null, { sent: true });
        }
        nextCommand();
      }
    });

    socket.on('close', () => {
      if (!settled && step >= commands.length) {
        finish(null, { sent: true });
      }
    });

    socket.on('timeout', () => {
      finish(new Error('Hết thời gian kết nối máy chủ Gmail SMTP.'));
    });

    socket.on('error', (err) => finish(err));
  });
}

async function sendOtpEmail({ to, otp, expiresMinutes = 5 }) {
  const cfg = getSmtpConfig();
  const subject = `[HSTWATCH] Mã xác thực đăng ký tài khoản: ${otp}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px;border:1px solid #e5e0d5;border-radius:14px;background:#faf8f3;">
      <div style="font-size:13px;letter-spacing:2px;color:#9a7538;font-weight:700;">HSTWATCH • CHRONO LUXE</div>
      <h2 style="color:#133a2e;margin:10px 0 8px;">Mã xác thực đăng ký Gmail</h2>
      <p style="color:#4b525c;font-size:14px;line-height:1.6;">
        Bạn vừa yêu cầu đăng ký tài khoản mua sắm tại <strong>HSTWATCH</strong> bằng địa chỉ Gmail <strong>${to}</strong>.
        Vui lòng nhập mã OTP 6 chữ số bên dưới để hoàn tất:
      </p>
      <div style="margin:22px 0;padding:18px;background:#ffffff;border:1px dashed #133a2e;border-radius:10px;text-align:center;">
        <span style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:#133a2e;">${otp}</span>
      </div>
      <p style="color:#7d8590;font-size:12px;">
        Mã có hiệu lực trong <strong>${expiresMinutes} phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.
      </p>
    </div>
  `;

  // Ưu tiên 1: Google Apps Script HTTPS Webhook (port 443 — chạy mượt trên Render Free tier!)
  if (cfg.webhookUrl) {
    try {
      await sendViaGoogleAppsScript({
        webhookUrl: cfg.webhookUrl,
        webhookSecret: cfg.webhookSecret,
        to,
        subject,
        html,
        otp
      });
      return { deliveredVia: 'https_gmail_webhook', smtpConfigured: true };
    } catch (err) {
      console.error('[HTTPS WEBHOOK MAIL ERROR]', err.message);
      return {
        deliveredVia: 'local_preview_fallback',
        smtpConfigured: true,
        smtpError: err.message,
        previewOtp: otp
      };
    }
  }

  // Ưu tiên 2: Brevo Transactional Email REST API (HTTPS port 443)
  if (cfg.brevoApiKey) {
    try {
      await sendViaBrevoApi({
        apiKey: cfg.brevoApiKey,
        senderEmail: cfg.user,
        to,
        subject,
        html
      });
      return { deliveredVia: 'https_brevo_api', smtpConfigured: true };
    } catch (err) {
      console.error('[BREVO API MAIL ERROR]', err.message);
      return {
        deliveredVia: 'local_preview_fallback',
        smtpConfigured: true,
        smtpError: err.message,
        previewOtp: otp
      };
    }
  }

  if (!cfg.user || !cfg.pass) {
    return {
      deliveredVia: 'local_preview',
      smtpConfigured: false,
      previewOtp: otp
    };
  }

  try {
    await sendSmtpViaTls({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      pass: cfg.pass,
      to,
      subject,
      html
    });
    return {
      deliveredVia: 'gmail_smtp',
      smtpConfigured: true
    };
  } catch (err) {
    console.error('[GMAIL SMTP ERROR]', err.message);
    return {
      deliveredVia: 'local_preview_fallback',
      smtpConfigured: true,
      smtpError: err.message,
      previewOtp: otp
    };
  }
}

function saveSmtpConfig({ host = 'smtp.gmail.com', port = 465, user, pass } = {}) {
  const existing = readEnvFile();
  const nextHost = String(host || existing.SMTP_HOST || 'smtp.gmail.com').trim();
  const nextPort = Number(port || existing.SMTP_PORT || 465) || 465;
  const nextUser = user !== undefined ? String(user).trim() : String(existing.SMTP_USER || '').trim();
  const nextPass = (pass !== undefined && String(pass).trim() !== '')
    ? String(pass).replace(/\s+/g, '').trim()
    : String(existing.SMTP_PASS || '').replace(/\s+/g, '').trim();

  const merged = {
    ...existing,
    SMTP_HOST: nextHost,
    SMTP_PORT: String(nextPort),
    SMTP_USER: nextUser,
    SMTP_PASS: nextPass
  };

  const lines = [
    '# ==========================================================',
    '# HSTWATCH / CHRONO LUXE — CẤU HÌNH GỬI MÃ OTP QUA GMAIL THẬT',
    '# Tạo Mật khẩu ứng dụng (16 ký tự) tại: https://myaccount.google.com/apppasswords',
    '# =========================================================='
  ];
  for (const [k, v] of Object.entries(merged)) {
    lines.push(`${k}=${v}`);
  }
  fs.writeFileSync(ENV_PATH, `${lines.join('\n')}\n`, 'utf8');
  return getSmtpConfig();
}

module.exports = {
  getSmtpConfig,
  saveSmtpConfig,
  sendOtpEmail
};
