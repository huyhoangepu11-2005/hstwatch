# CHRONO LUXE — Hệ Thống Thương Mại Điện Tử Đồng Hồ Chính Hãng & Bảo Mật Web Toàn Diện (2026)

Dự án Full-Stack JavaScript (**Node.js / Express / EJS / Vanilla ES6+**) được nâng cấp toàn diện để phục vụ đồng thời 2 học phần:
1. **Ngôn ngữ kịch bản (Scripting Languages)** — Kiến trúc tách máy chủ Storefront & Admin, OAuth 2.0, Horology Chatbot đa lượt có tài nguyên kiến thức đồng hồ, AJAX, DOM Scripting.
2. **Lập trình Web An toàn (Web Application Security)** — Triển khai thực tế đầy đủ **10/10 hạng mục bảo mật web** (WAF, Anti-DDoS, RBAC Least Privilege, MFA/2FA TOTP, HTTPS/TLS + HSTS + CSP, Backup đa nơi + SHA-256 + AES-256-GCM, SIEM & PenTest tự động, Dependency Patch Audit, Chính sách & Xử lý sự cố).

---

## 1. Kiến Trúc Tách Riêng Localhost (Multi-Host Isolation)

| Máy chủ | HTTP Localhost | HTTPS (TLS + HSTS) | Chức năng |
|---|---|---|---|
| **Storefront (Khách hàng)** | `http://localhost:5001` | `https://localhost:5443` | Mua sắm, Đăng nhập Google/Facebook OAuth 2.0, Horology Chatbot, Thanh toán, Tra cứu đơn, `/security-policy` (Chặn `/admin` 403) |
| **Admin Host (Quản trị)** | `http://localhost:5002` | `https://localhost:5444` | Đăng nhập 2FA bắt buộc, Tổng quan, Quản lý Đơn & Xác nhận, Mặt hàng & Kho, Phân quyền RBAC, Trung tâm An ninh Web (SOC 10 Slide) |

---

## 2. Khởi Chạy & Kiểm Thử

```bash
# 1. Cài đặt thư viện
npm install

# 2. Khởi chạy đồng thời CẢ 2 máy chủ (Storefront :5001/:5443 và Admin :5002/:5444)
npm start

# Hoặc chạy tách riêng từng host:
npm run start:store
npm run start:admin

# Bật chế độ tự động chuyển hướng HTTP -> HTTPS (301 Redirect):
# PowerShell:
$env:FORCE_HTTPS="true"; npm start

# 3. Chạy bộ kiểm thử tự động toàn diện (7 nhóm test tích hợp & bảo mật)
npm test
```

---

## 3. Tài Khoản Demo & Phân Quyền RBAC (Least Privilege)

### A. Storefront (`http://localhost:5001/login`)
- **Đăng nhập nhanh bằng OAuth 2.0:** Nhấn **Tiếp tục với Google** hoặc **Tiếp tục với Facebook** (hỗ trợ cả chế độ Local Consent Demo lẫn real `GOOGLE_CLIENT_ID` / `FACEBOOK_APP_ID` trong biến môi trường).
- **Tài khoản khách hàng:** `khachhang` / `User@1234`

### B. Admin Host (`http://localhost:5002/login` — Bắt buộc 2FA TOTP & mật khẩu > 12 ký tự)
- **Super Admin (Toàn quyền):** `admin` / `ChronoAdmin@2026!` (Mã TOTP 6 số hiện tự động trong khung Local Demo Authenticator hoặc quét bằng Google Authenticator).
- **Biên tập & Kho (Editor — Chỉ quản lý đơn, sản phẩm, hỗ trợ):** `bientap` / `ChronoEditor@2026!`
- **Kiểm toán An ninh (Auditor — Chỉ đọc SIEM, Audit Log & SOC):** `kiemtoan` / `ChronoAudit@2026!`

---

## 4. Đối Chiếu 10 Hạng Mục Bảo Mật Web Đã Triển Khai

1. **Cập nhật ứng dụng & plugin:** `security/dependencyAudit.js` + giao diện quét định kỳ trong SOC (`/security`).
2. **Quản lý & Phân quyền Người dùng (Least Privilege):** 4 vai trò RBAC (`super_admin`, `editor`, `auditor`, `customer`) + đánh giá quyền định kỳ tại `/customers`.
3. **Tường lửa ứng dụng web (WAF):** `security/waf.js` lọc SQLi, XSS, Path Traversal, Command Injection, Prototype Pollution + IP Blacklist/Whitelist + Auto-Ban + nút mô phỏng tấn công SQLi/XSS trong SOC.
4. **Giám sát SIEM & Cải tiến liên tục:** `security/siem.js` tập trung nhật ký, phát hiện bất thường và chạy kiểm thử tự động 10 tiêu chí (chấm điểm A+ 100/100).
5. **Phòng chống DDoS:** `security/ddosGuard.js` giới hạn tần suất đa tầng (Global/API/Auth/Chatbot), giới hạn payload 256KB, header `X-RateLimit-*` & `Retry-After`.
6. **Chính sách Bảo mật & Nhận thức:** Trang `/security-policy` + form báo cáo sự cố công khai `INC-xxxxxx` đồng bộ về Admin SOC.
7. **Kế hoạch Sao lưu & Phục hồi:** `security/backupManager.js` sao lưu tự động định kỳ sang 2 vùng (`backups/primary`, `backups/mirror-offsite`), xác thực toàn vẹn SHA-256, phục hồi 1-click và tải bản sao lưu ngoại tuyến mã hóa **AES-256-GCM**.
8. **Bảo vệ tài khoản quản trị:** `security/mfa.js` — TOTP 2FA chuẩn RFC 6238 + mã dự phòng dùng 1 lần, mật khẩu quản trị ≥ 13 ký tự đủ 4 nhóm ký tự, chống tái sử dụng 5 mật khẩu gần nhất và theo dõi chu kỳ 90 ngày.
9. **Bảo mật web cơ bản:** CSRF Protection (`security/csrf.js`), Scrypt+Salt, `HttpOnly; SameSite=Strict/Lax`, Escape HTML, chống CSV Formula Injection.
10. **HTTPS Mã hóa dữ liệu:** `security/tls.js` tự sinh chứng chỉ TLS X.509 RSA-2048 chạy HTTPS (`:5443` & `:5444`), tùy chọn `FORCE_HTTPS=true` chuyển hướng 301, HSTS 1 năm & CSP `upgrade-insecure-requests` chống Mixed Content.
