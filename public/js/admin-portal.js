// ========================
// CHRONO LUXE — DEDICATED ADMIN PORTAL CLIENT SCRIPT (PORT 5002 / 5444)
// ========================

function getAdminBase() {
  return document.querySelector('meta[name="admin-base"]')?.getAttribute('content') || '';
}

function getAdminCsrf() {
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

function escapeAdminHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showAdminToast(message, type = 'success') {
  const wrap = document.getElementById('ad-toast-wrap');
  if (!wrap) return;
  const toast = document.createElement('div');
  toast.className = `ad-toast ${type}`;
  toast.textContent = message;
  wrap.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

async function adminApi(url, method = 'GET', body = null) {
  const base = getAdminBase();
  const resolvedUrl = (base && url.startsWith('/') && !url.startsWith(`${base}/`)) ? `${base}${url}` : url;
  const headers = { 'X-CSRF-Token': getAdminCsrf() };
  if (body !== null) headers['Content-Type'] = 'application/json';
  const res = await fetch(resolvedUrl, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({ success: false, message: 'Phản hồi máy chủ không hợp lệ.' }));
  return { status: res.status, data };
}

function closeAdminModals() {
  document.querySelectorAll('.ad-modal.active').forEach(m => m.classList.remove('active'));
  document.getElementById('ad-backdrop')?.classList.remove('active');
}
window.closeAdminModals = closeAdminModals;

async function adminLogout() {
  await adminApi('/api/auth/logout', 'POST', {});
  window.location.href = '/login';
}
window.adminLogout = adminLogout;

// ========================
// ORDERS & CONFIRMATION WORKFLOW
// ========================
async function quickOrderAction(orderId, nextStatus, adminNote = '') {
  const { data } = await adminApi(`/api/orders/${encodeURIComponent(orderId)}/status`, 'PATCH', {
    status: nextStatus,
    adminNote
  });
  if (!data.success) {
    showAdminToast(data.message || 'Cập nhật đơn thất bại', 'error');
    return;
  }
  showAdminToast(`Đơn ${orderId} đã cập nhật trạng thái thành công!`, 'success');
  setTimeout(() => window.location.reload(), 500);
}
window.quickOrderAction = quickOrderAction;

function openOrderReviewModal(orderId) {
  const order = window.__ORDERS_MAP__?.[orderId];
  if (!order) return;
  document.getElementById('orm-title').textContent = `Đơn hàng ${order.orderId}`;
  document.getElementById('orm-sub').textContent = `Đặt lúc ${new Date(order.createdAt).toLocaleString('vi-VN')} • Khách: ${order.customer.name}`;

  const itemsHtml = order.items.map(i => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid #f3f4f6;">
      <div style="display:flex; align-items:center; gap:10px;">
        <img src="${escapeAdminHtml(i.image)}" class="table-thumb" onerror="this.src='/images/watch-placeholder.svg'">
        <div>
          <strong>${escapeAdminHtml(i.name)}</strong>
          <div class="mono text-muted" style="font-size:0.74rem;">${escapeAdminHtml(i.sku || '')} • ${Number(i.price).toLocaleString('vi-VN')} ₫ × ${i.qty}</div>
        </div>
      </div>
      <strong>${(i.price * i.qty).toLocaleString('vi-VN')} ₫</strong>
    </div>
  `).join('');

  const historyHtml = (order.statusHistory || []).map(h => `
    <li style="font-size:0.8rem; margin-bottom:4px;">
      <span class="mono text-muted">${new Date(h.time).toLocaleString('vi-VN')}</span> —
      <strong>${escapeAdminHtml(h.label)}</strong>
      ${h.actor ? `(${escapeAdminHtml(h.actor)})` : ''}
      ${h.note ? `— <em>${escapeAdminHtml(h.note)}</em>` : ''}
    </li>
  `).join('');

  const actionControls = window.__CAN_WRITE_ORDERS__
    ? `
      <div style="margin-top:16px; padding-top:14px; border-top:1px solid #e5e7eb;">
        <div class="field">
          <label for="orm-admin-note">Ghi chú xác nhận / Kiểm định nội bộ</label>
          <input type="text" id="orm-admin-note" class="ad-input" value="${escapeAdminHtml(order.adminNote || '')}" placeholder="VD: Đã test máy Timegrapher & đóng gói niêm phong...">
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-success btn-sm" onclick="submitModalOrderStatus('${escapeAdminHtml(order.orderId)}', 'confirmed')">
            <i class="fa-solid fa-check"></i> Xác nhận &amp; Kiểm định
          </button>
          <button type="button" class="btn btn-primary btn-sm" onclick="submitModalOrderStatus('${escapeAdminHtml(order.orderId)}', 'shipping')">
            <i class="fa-solid fa-truck-fast"></i> Chuyển Đang Giao
          </button>
          <button type="button" class="btn btn-outline btn-sm" onclick="submitModalOrderStatus('${escapeAdminHtml(order.orderId)}', 'delivered')">
            <i class="fa-solid fa-box-open"></i> Giao Thành Công
          </button>
          <button type="button" class="btn btn-danger btn-sm" onclick="submitModalOrderStatus('${escapeAdminHtml(order.orderId)}', 'cancelled')">
            <i class="fa-solid fa-ban"></i> Hủy Đơn (Hoàn kho)
          </button>
        </div>
      </div>
    `
    : '<p class="text-muted" style="margin-top:12px;">Vai trò của bạn chỉ có quyền xem đơn hàng.</p>';

  document.getElementById('orm-body').innerHTML = `
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:14px; font-size:0.84rem; background:#f9fafb; padding:12px; border-radius:8px;">
      <div>
        <div><strong>Người nhận:</strong> ${escapeAdminHtml(order.customer.name)}</div>
        <div><strong>Điện thoại:</strong> <span class="mono">${escapeAdminHtml(order.customer.phone)}</span></div>
        <div><strong>Địa chỉ:</strong> ${escapeAdminHtml(order.customer.address)}</div>
        ${order.note ? `<div><strong>Ghi chú khách:</strong> ${escapeAdminHtml(order.note)}</div>` : ''}
      </div>
      <div>
        <div><strong>Thanh toán:</strong> ${escapeAdminHtml(order.paymentMethod)}</div>
        <div><strong>Tạm tính:</strong> ${Number(order.subtotal || order.total).toLocaleString('vi-VN')} ₫</div>
        <div><strong>Giảm giá:</strong> -${Number(order.discount || 0).toLocaleString('vi-VN')} ₫</div>
        <div><strong>Tổng cộng:</strong> <strong style="color:#133a2e; font-size:1rem;">${Number(order.total).toLocaleString('vi-VN')} ₫</strong></div>
      </div>
    </div>
    <h3 style="font-size:0.88rem; margin-bottom:6px;">Danh sách đồng hồ</h3>
    ${itemsHtml}
    <h3 style="font-size:0.88rem; margin:14px 0 6px;">Lịch sử xử lý</h3>
    <ul style="padding-left:18px;">${historyHtml}</ul>
    ${actionControls}
  `;

  document.getElementById('order-review-modal')?.classList.add('active');
  document.getElementById('ad-backdrop')?.classList.add('active');
}
window.openOrderReviewModal = openOrderReviewModal;

function submitModalOrderStatus(orderId, status) {
  const note = document.getElementById('orm-admin-note')?.value?.trim() || '';
  quickOrderAction(orderId, status, note);
}
window.submitModalOrderStatus = submitModalOrderStatus;

// ========================
// PRODUCTS & STOCK CRUD
// ========================
async function adjustStock(id, delta) {
  const { data } = await adminApi(`/api/products/${id}/stock`, 'PATCH', { delta });
  if (!data.success) {
    showAdminToast(data.message || 'Không thể chỉnh tồn kho', 'error');
    return;
  }
  const el = document.getElementById(`stock-val-${id}`);
  if (el) {
    el.textContent = data.data.stock;
    el.className = `badge ${data.data.stock <= 0 ? 'badge-out' : data.data.stock <= 5 ? 'badge-warning' : 'badge-ok'}`;
  }
  showAdminToast(`Đã cập nhật tồn kho: ${data.data.stock} chiếc.`);
}
window.adjustStock = adjustStock;

function openAdminProductModal(product = null) {
  const form = document.getElementById('admin-product-form');
  if (!form) return;
  form.reset();
  document.getElementById('prod-id').value = product ? product.id : '';
  document.getElementById('prod-modal-title').textContent = product ? `Chỉnh sửa: ${product.name}` : 'Thêm Mẫu Đồng Hồ Mới';
  if (product) {
    document.getElementById('prod-name').value = product.name || '';
    document.getElementById('prod-sku').value = product.sku || '';
    document.getElementById('prod-brand').value = product.brand || '';
    document.getElementById('prod-category').value = product.category || 'Cơ Tự Động';
    document.getElementById('prod-price').value = product.price || 0;
    document.getElementById('prod-original').value = product.originalPrice || product.price || 0;
    document.getElementById('prod-stock').value = product.stock ?? 5;
    document.getElementById('prod-badge').value = product.badge || '';
    document.getElementById('prod-image').value = product.image || '';
    document.getElementById('prod-desc').value = product.description || '';
    document.getElementById('prod-movement').value = product.specs?.movement || '';
    document.getElementById('prod-casesize').value = product.specs?.caseSize || '';
    document.getElementById('prod-thickness').value = product.specs?.thickness || '';
    document.getElementById('prod-glass').value = product.specs?.glass || '';
    document.getElementById('prod-water').value = product.specs?.waterResist || '';
    document.getElementById('prod-strap').value = product.specs?.strap || '';
    document.getElementById('prod-power').value = product.specs?.powerReserve || '';
    document.getElementById('prod-origin').value = product.specs?.origin || '';
  }
  document.getElementById('admin-product-modal')?.classList.add('active');
  document.getElementById('ad-backdrop')?.classList.add('active');
}
window.openAdminProductModal = openAdminProductModal;

async function saveAdminProduct(e) {
  e.preventDefault();
  const id = document.getElementById('prod-id').value.trim();
  const payload = {
    name: document.getElementById('prod-name').value.trim(),
    sku: document.getElementById('prod-sku').value.trim(),
    brand: document.getElementById('prod-brand').value.trim(),
    category: document.getElementById('prod-category').value.trim(),
    price: Number(document.getElementById('prod-price').value),
    originalPrice: Number(document.getElementById('prod-original').value) || undefined,
    stock: Number(document.getElementById('prod-stock').value),
    badge: document.getElementById('prod-badge').value.trim(),
    image: document.getElementById('prod-image').value.trim(),
    description: document.getElementById('prod-desc').value.trim(),
    specs: {
      movement: document.getElementById('prod-movement').value.trim(),
      caseSize: document.getElementById('prod-casesize').value.trim(),
      thickness: document.getElementById('prod-thickness').value.trim(),
      glass: document.getElementById('prod-glass').value.trim(),
      waterResist: document.getElementById('prod-water').value.trim(),
      strap: document.getElementById('prod-strap').value.trim(),
      powerReserve: document.getElementById('prod-power').value.trim(),
      origin: document.getElementById('prod-origin').value.trim()
    }
  };
  const { data } = await adminApi(id ? `/api/products/${id}` : '/api/products', id ? 'PUT' : 'POST', payload);
  if (!data.success) {
    showAdminToast(data.message || 'Lưu sản phẩm thất bại', 'error');
    return;
  }
  showAdminToast(id ? 'Đã cập nhật sản phẩm!' : 'Đã thêm mẫu đồng hồ mới!');
  setTimeout(() => window.location.reload(), 500);
}
window.saveAdminProduct = saveAdminProduct;

async function deleteAdminProduct(id, name) {
  if (!confirm(`Xác nhận xóa "${name}" khỏi danh mục kho?`)) return;
  const { data } = await adminApi(`/api/products/${id}`, 'DELETE');
  if (!data.success) {
    showAdminToast(data.message || 'Xóa thất bại', 'error');
    return;
  }
  showAdminToast('Đã xóa sản phẩm khỏi kho.');
  setTimeout(() => window.location.reload(), 450);
}
window.deleteAdminProduct = deleteAdminProduct;

// ========================
// SUPPORT, INQUIRIES & RBAC USERS
// ========================
async function updateAdminTicket(ticketId, status) {
  const { data } = await adminApi(`/api/support/${encodeURIComponent(ticketId)}/status`, 'PATCH', { status });
  showAdminToast(data.success ? `Đã cập nhật phiếu ${ticketId}` : (data.message || 'Lỗi'), data.success ? 'success' : 'error');
}
window.updateAdminTicket = updateAdminTicket;

async function updateAdminInquiry(id, status) {
  const { data } = await adminApi(`/api/inquiries/${id}/status`, 'PATCH', { status });
  showAdminToast(data.success ? 'Đã cập nhật lịch hẹn showroom' : (data.message || 'Lỗi'), data.success ? 'success' : 'error');
}
window.updateAdminInquiry = updateAdminInquiry;

async function changeUserRole(id, role) {
  const { data } = await adminApi(`/api/users/${id}/role`, 'PATCH', { role });
  if (!data.success) { showAdminToast(data.message || 'Lỗi phân quyền', 'error'); return; }
  showAdminToast(`Đã cập nhật vai trò cho ${data.data.username}`);
  setTimeout(() => window.location.reload(), 450);
}
window.changeUserRole = changeUserRole;

async function toggleUserStatus(id, active) {
  const { data } = await adminApi(`/api/users/${id}/active`, 'PATCH', { active });
  if (!data.success) { showAdminToast(data.message || 'Lỗi', 'error'); return; }
  showAdminToast(active ? 'Đã mở khóa tài khoản' : 'Đã tạm khóa tài khoản', 'warning');
  setTimeout(() => window.location.reload(), 450);
}
window.toggleUserStatus = toggleUserStatus;

async function approveAccessReview(id) {
  const { data } = await adminApi(`/api/users/${id}/review`, 'POST', {});
  showAdminToast(data.success ? `Đã xác nhận đánh giá quyền định kỳ cho ${data.data.username}` : 'Lỗi', data.success ? 'success' : 'error');
  if (data.success) setTimeout(() => window.location.reload(), 450);
}
window.approveAccessReview = approveAccessReview;

// ========================
// WEB SECURITY OPERATIONS CENTER (10 SLIDES)
// ========================
async function runSecuritySelfAudit() {
  const { data } = await adminApi('/api/security/self-audit', 'POST', {});
  if (!data.success) { showAdminToast(data.message || 'Lỗi kiểm thử', 'error'); return; }
  showAdminToast(`Kiểm thử 10 tiêu chí đạt ${data.report.score}/100 (${data.report.grade})!`);
  setTimeout(() => window.location.reload(), 550);
}
window.runSecuritySelfAudit = runSecuritySelfAudit;

async function testWafSimulation(type) {
  const vectors = {
    sqli: "/api/products?search=' OR 1=1 UNION SELECT * FROM users --",
    xss: "/api/products?search=<script>alert(document.cookie)</script>",
    lfi: "/api/products?search=../../../etc/passwd",
    cmd: "/api/products?search=rolex; cat /etc/passwd"
  };
  const payload = vectors[type] || vectors.sqli;
  const { status, data } = await adminApi(payload, 'GET');
  if (status === 403 && data.blockedByWaf) {
    showAdminToast(`WAF ĐÃ CHẶN THÀNH CÔNG ${type.toUpperCase()}! Mã sự cố: ${data.incidentId}`, 'success');
    setTimeout(() => window.location.reload(), 900);
  } else {
    showAdminToast(`Cảnh báo: Yêu cầu ${type.toUpperCase()} không bị chặn (HTTP ${status})`, 'warning');
  }
}
window.testWafSimulation = testWafSimulation;

async function toggleWafEngine(enabled) {
  const { data } = await adminApi('/api/security/waf/toggle', 'POST', { enabled });
  showAdminToast(data.success ? `WAF đã ${enabled ? 'BẬT' : 'TẮT'}` : (data.message || 'Lỗi'), enabled ? 'success' : 'warning');
  if (data.success) setTimeout(() => window.location.reload(), 450);
}
window.toggleWafEngine = toggleWafEngine;

async function toggleWafRule(ruleId, enabled) {
  const { data } = await adminApi('/api/security/waf/rule', 'POST', { ruleId, enabled });
  showAdminToast(data.success ? `Quy tắc ${ruleId} -> ${enabled ? 'BẬT' : 'TẮT'}` : (data.message || 'Lỗi'));
  if (data.success) setTimeout(() => window.location.reload(), 400);
}
window.toggleWafRule = toggleWafRule;

async function addIpBlacklist(e) {
  e.preventDefault();
  const ip = document.getElementById('waf-ban-ip').value.trim();
  const reason = document.getElementById('waf-ban-reason').value.trim() || 'Chặn thủ công bởi Admin';
  const { data } = await adminApi('/api/security/waf/blacklist', 'POST', { ip, reason });
  showAdminToast(data.success ? `Đã đưa IP ${ip} vào Blacklist WAF` : (data.message || 'Lỗi'), data.success ? 'warning' : 'error');
  if (data.success) setTimeout(() => window.location.reload(), 450);
}
window.addIpBlacklist = addIpBlacklist;

async function removeIpBlacklist(ip) {
  const { data } = await adminApi(`/api/security/waf/blacklist/${encodeURIComponent(ip)}`, 'DELETE');
  showAdminToast(data.success ? `Đã gỡ chặn IP ${ip}` : 'Lỗi');
  if (data.success) setTimeout(() => window.location.reload(), 400);
}
window.removeIpBlacklist = removeIpBlacklist;

async function runDependencyAudit() {
  const { data } = await adminApi('/api/security/dependency-audit', 'POST', {});
  showAdminToast(data.success ? `Quét bản vá hoàn tất: ${data.report.summary.overallStatus}` : 'Lỗi');
  if (data.success) setTimeout(() => window.location.reload(), 450);
}
window.runDependencyAudit = runDependencyAudit;

async function createManualBackup() {
  const { data } = await adminApi('/api/security/backups', 'POST', { note: 'Sao lưu thủ công từ SOC' });
  showAdminToast(data.success ? `Đã tạo sao lưu ${data.backup.id} tại 2 vùng lưu trữ!` : (data.message || 'Lỗi'), data.success ? 'success' : 'error');
  if (data.success) setTimeout(() => window.location.reload(), 550);
}
window.createManualBackup = createManualBackup;

async function verifyBackupItem(id) {
  const { data } = await adminApi(`/api/security/backups/${encodeURIComponent(id)}/verify`, 'POST', {});
  if (data.success && data.verified) {
    showAdminToast(`Toàn vẹn SHA-256 hợp lệ (Primary + Mirror)${data.healed ? ' — Đã tự chữa lành bản sao!' : ''}`, 'success');
  } else {
    showAdminToast(data.message || 'Bản sao lưu không nguyên vẹn!', 'error');
  }
}
window.verifyBackupItem = verifyBackupItem;

async function restoreBackupItem(id) {
  if (!confirm(`Phục hồi toàn bộ dữ liệu từ bản sao lưu ${id}? Hệ thống sẽ tự tạo snapshot an toàn trước khi phục hồi.`)) return;
  const { data } = await adminApi(`/api/security/backups/${encodeURIComponent(id)}/restore`, 'POST', {});
  showAdminToast(data.success ? `Phục hồi thành công từ ${id}!` : (data.message || 'Lỗi phục hồi'), data.success ? 'warning' : 'error');
  if (data.success) setTimeout(() => window.location.reload(), 700);
}
window.restoreBackupItem = restoreBackupItem;

async function rotateAdminMfa() {
  if (!confirm('Tạo mới khóa bí mật TOTP 2FA và 6 mã dự phòng mới?')) return;
  const { data } = await adminApi('/api/account/mfa/regenerate', 'POST', {});
  if (data.success) {
    alert(`Khóa TOTP 2FA mới: ${data.secret}\n\nMã dự phòng dùng 1 lần:\n${data.backupCodes.join(', ')}`);
    window.location.reload();
  }
}
window.rotateAdminMfa = rotateAdminMfa;

async function changeAdminStrongPassword(e) {
  e.preventDefault();
  const currentPassword = document.getElementById('cp-current').value;
  const newPassword = document.getElementById('cp-new').value;
  const { data } = await adminApi('/api/account/change-password', 'POST', { currentPassword, newPassword });
  showAdminToast(data.success ? 'Đổi mật khẩu quản trị mạnh thành công!' : (data.message || 'Lỗi đổi mật khẩu'), data.success ? 'success' : 'error');
  if (data.success) {
    document.getElementById('cp-current').value = '';
    document.getElementById('cp-new').value = '';
  }
}
window.changeAdminStrongPassword = changeAdminStrongPassword;

async function updateIncidentStatus(id, status) {
  const { data } = await adminApi(`/api/security/incidents/${encodeURIComponent(id)}`, 'PATCH', { status });
  showAdminToast(data.success ? `Đã cập nhật sự cố ${id} -> ${status}` : 'Lỗi', data.success ? 'success' : 'error');
}
window.updateIncidentStatus = updateIncidentStatus;

async function saveSmtpConfigForm(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save-smtp');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu &amp; kiểm tra kết nối Gmail...';
  }
  const payload = {
    googleClientId: document.getElementById('gis-client-id')?.value.trim() || '',
    smtpUser: document.getElementById('smtp-user').value.trim(),
    smtpPass: document.getElementById('smtp-pass').value.trim(),
    testEmail: document.getElementById('smtp-test-email').value.trim()
  };
  try {
    const { data } = await adminApi('/api/security/smtp-config', 'POST', payload);
    if (!data.success) {
      showAdminToast(data.message || 'Cấu hình Gmail SMTP thất bại!', 'error');
      return;
    }
    showAdminToast(data.message || 'Đã lưu Gmail SMTP thành công!', 'success');
    setTimeout(() => window.location.reload(), 900);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Lưu &amp; Kiểm Tra Gửi OTP Gmail Thật';
    }
  }
}
window.saveSmtpConfigForm = saveSmtpConfigForm;

async function saveOAuthConfigForm(e) {
  e.preventDefault();
  const payload = {
    googleClientId: document.getElementById('oauth-google-id').value.trim(),
    googleClientSecret: document.getElementById('oauth-google-secret').value.trim(),
    facebookAppId: document.getElementById('oauth-fb-id').value.trim(),
    facebookAppSecret: document.getElementById('oauth-fb-secret').value.trim()
  };
  const { data } = await adminApi('/api/security/oauth-config', 'POST', payload);
  if (!data.success) {
    showAdminToast(data.message || 'Lưu cấu hình OAuth thất bại', 'error');
    return;
  }
  showAdminToast('Đã lưu cấu hình OAuth 2.0! Nút Google/Facebook trên Storefront đã sẵn sàng.', 'success');
  setTimeout(() => window.location.reload(), 650);
}
window.saveOAuthConfigForm = saveOAuthConfigForm;

function filterSiemTable() {
  const q = (document.getElementById('siem-filter')?.value || '').toLowerCase().trim();
  document.querySelectorAll('#siem-logs-table tbody tr').forEach(tr => {
    tr.style.display = tr.innerText.toLowerCase().includes(q) ? '' : 'none';
  });
}
window.filterSiemTable = filterSiemTable;
