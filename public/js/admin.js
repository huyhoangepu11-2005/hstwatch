function switchAdminTab(tabName) {
  document.querySelectorAll('.admin-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.admin-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
  if (history.replaceState) {
    history.replaceState(null, '', `#${tabName}`);
  }
}
window.switchAdminTab = switchAdminTab;

async function updateInquiryStatus(inquiryId, newStatus) {
  try {
    const res = await fetch(`/api/inquiries/${encodeURIComponent(inquiryId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.message || 'Cập nhật lịch hẹn thất bại', 'error');
      return;
    }
    showToast('Đã cập nhật trạng thái lịch hẹn showroom.', 'success');
    setTimeout(() => window.location.reload(), 550);
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.updateInquiryStatus = updateInquiryStatus;

async function updateTicketStatus(ticketId, newStatus) {
  try {
    const res = await fetch(`/api/support/${encodeURIComponent(ticketId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.message || 'Cập nhật phiếu hỗ trợ thất bại', 'error');
      return;
    }
    showToast(`Phiếu ${ticketId} đã được cập nhật trạng thái.`, 'success');
    setTimeout(() => window.location.reload(), 550);
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.updateTicketStatus = updateTicketStatus;

document.addEventListener('DOMContentLoaded', () => {
  const initialTab = window.location.hash.replace('#', '');
  if (['orders', 'products', 'inquiries', 'logs'].includes(initialTab)) {
    switchAdminTab(initialTab);
  }
});

async function updateOrderStatus(orderId, newStatus) {
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.message || 'Cập nhật thất bại', 'error');
      return;
    }
    showToast(`Đơn ${orderId} đã chuyển sang trạng thái mới.`, 'success');
    setTimeout(() => window.location.reload(), 600);
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.updateOrderStatus = updateOrderStatus;

function openProductFormModal(product = null) {
  closeAllModals();
  const modal = document.getElementById('admin-product-modal');
  const titleEl = document.getElementById('admin-modal-title');
  const form = document.getElementById('admin-product-form');
  if (!modal || !form) return;

  form.reset();
  document.getElementById('prod-id').value = product ? product.id : '';
  titleEl.innerText = product ? `Chỉnh sửa: ${product.name}` : 'Thêm Mẫu Đồng Hồ Mới';

  if (product) {
    document.getElementById('prod-name').value = product.name || '';
    document.getElementById('prod-sku').value = product.sku || '';
    document.getElementById('prod-brand').value = product.brand || '';
    document.getElementById('prod-category').value = product.category || 'Cơ Tự Động';
    document.getElementById('prod-badge').value = product.badge || '';
    document.getElementById('prod-price').value = product.price || 0;
    document.getElementById('prod-original').value = product.originalPrice || product.price || 0;
    document.getElementById('prod-stock').value = product.stock ?? 5;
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

  modal.classList.add('active');
  document.getElementById('backdrop')?.classList.add('active');
}
window.openProductFormModal = openProductFormModal;

async function handleSaveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('prod-id').value.trim();
  const payload = {
    name: document.getElementById('prod-name').value.trim(),
    sku: document.getElementById('prod-sku').value.trim(),
    brand: document.getElementById('prod-brand').value.trim(),
    category: document.getElementById('prod-category').value.trim(),
    badge: document.getElementById('prod-badge').value.trim(),
    price: Number(document.getElementById('prod-price').value),
    originalPrice: Number(document.getElementById('prod-original').value) || undefined,
    stock: Number(document.getElementById('prod-stock').value),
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

  try {
    const url = id ? `/api/products/${id}` : '/api/products';
    const method = id ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) {
      showToast(data.message || 'Không thể lưu sản phẩm', 'error');
      return;
    }
    showToast(id ? 'Đã cập nhật sản phẩm!' : 'Đã thêm đồng hồ mới vào kho!', 'success');
    setTimeout(() => window.location.reload(), 650);
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.handleSaveProduct = handleSaveProduct;

let pendingDeleteId = null;

function askDeleteProduct(id, fallbackName = '') {
  closeAllModals();
  pendingDeleteId = Number(id);
  const prod = window.__ADMIN_PRODS__?.[pendingDeleteId];
  const label = document.getElementById('delete-prod-name');
  if (label) label.innerText = prod ? prod.name : fallbackName;
  document.getElementById('admin-delete-modal')?.classList.add('active');
  document.getElementById('backdrop')?.classList.add('active');
}
window.askDeleteProduct = askDeleteProduct;

async function confirmDeleteProduct() {
  if (!pendingDeleteId) return;
  const targetId = pendingDeleteId;
  pendingDeleteId = null;
  try {
    const res = await fetch(`/api/products/${targetId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      showToast('Đã xóa sản phẩm khỏi danh mục.', 'success');
      setTimeout(() => window.location.reload(), 550);
    } else {
      showToast(data.message || 'Xóa thất bại', 'error');
    }
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.confirmDeleteProduct = confirmDeleteProduct;

function filterAdminTable(inputId, tableId) {
  const q = (document.getElementById(inputId)?.value || '').toLowerCase().trim();
  const rows = document.querySelectorAll(`#${tableId} tbody tr`);
  rows.forEach(row => {
    const text = row.innerText.toLowerCase();
    row.style.display = text.includes(q) ? '' : 'none';
  });
}
window.filterAdminTable = filterAdminTable;
