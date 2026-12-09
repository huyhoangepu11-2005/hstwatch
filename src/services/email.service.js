// ========================
// EMAIL SERVICE — GỬI MÃ OTP THẬT QUA GMAIL SMTP TLS (KHÔNG BÁO THÀNH CÔNG GIẢ — TC15)
// ========================

const mailer = require('../../security/mailer');

async function sendOtpEmailStrict({ to, otp, expiresMinutes = 5 }, options = {}) {
  // Hỗ trợ custom transport khi chạy kiểm thử đơn vị (TC05 & TC15)
  if (typeof options.emailTransport === 'function') {
    try {
      const res = await options.emailTransport({ to, otp, expiresMinutes });
      if (res && res.sent === true) {
        return { sent: true, deliveredVia: 'custom_transport' };
      }
      return {
        sent: false,
        code: 'SMTP_DELIVERY_FAILED',
        error: res?.error || 'Máy chủ email từ chối gửi thư.'
      };
    } catch (err) {
      return {
        sent: false,
        code: 'SMTP_DELIVERY_FAILED',
        error: err?.message || 'Lỗi gửi email SMTP.'
      };
    }
  }

  const cfg = mailer.getSmtpConfig();
  if (!cfg.configured) {
    return {
      sent: false,
      code: 'SMTP_NOT_CONFIGURED',
      error: 'Máy chủ chưa cấu hình Gmail SMTP (SMTP_USER & SMTP_PASS — Mật khẩu ứng dụng 16 ký tự). Vui lòng cấu hình trong Admin Security hoặc file .env.'
    };
  }

  const res = await mailer.sendOtpEmail({ to, otp, expiresMinutes });
  if (['gmail_smtp', 'https_gmail_webhook', 'https_brevo_api'].includes(res.deliveredVia)) {
    return {
      sent: true,
      deliveredVia: res.deliveredVia
    };
  }

  return {
    sent: false,
    code: 'SMTP_DELIVERY_FAILED',
    error: res.smtpError || 'Không thể gửi email OTP. Trên Render Free cần dùng HTTPS Mail API (EMAIL_WEBHOOK_URL hoặc BREVO_API_KEY).'
  };
}

module.exports = {
  getSmtpConfig: mailer.getSmtpConfig,
  saveSmtpConfig: mailer.saveSmtpConfig,
  sendOtpEmailStrict
};
