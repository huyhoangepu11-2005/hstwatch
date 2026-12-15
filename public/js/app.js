const FREE_SHIPPING_THRESHOLD = 5000000;
const BASE_SHIPPING_FEE = 50000;
const FALLBACK_IMG = '/images/watch-placeholder.svg';

// Tự động đính kèm X-CSRF-Token cho mọi yêu cầu ghi dữ liệu cùng nguồn gốc (Slide 9)
(function installCsrfFetchInterceptor() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const method = String(init.method || 'GET').toUpperCase();
    const urlStr = typeof input === 'string' ? input : (input?.url || '');
    const isSameOrigin = urlStr.startsWith('/') || urlStr.startsWith(window.location.origin);
    if (isSameOrigin && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const token = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
      if (token) {
        const headers = new Headers(init.headers || {});
        if (!headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', token);
        init = { ...init, headers };
      }
    }
    return nativeFetch(input, init);
  };
})();

let cart = safeParseStorage('chrono_cart', []);
let wishlist = safeParseStorage('chrono_wishlist', []);
let compareList = safeParseStorage('chrono_compare', []);
let activePromo = null;
let quickViewProduct = null;

function safeParseStorage(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatVND(amount) {
  return Number(amount || 0).toLocaleString('vi-VN') + ' ₫';
}
window.escapeHtml = escapeHtml;
window.formatVND = formatVND;

function handleImgError(img) {
  if (img && !img.dataset.fallbackApplied) {
    img.dataset.fallbackApplied = '1';
    img.src = FALLBACK_IMG;
  }
}
window.handleImgError = handleImgError;

// ========================
// TOAST NOTIFICATIONS
// ========================
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success'
    ? 'fa-circle-check text-success'
    : type === 'error'
      ? 'fa-circle-exclamation text-danger'
      : 'fa-sparkles text-accent';
  toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}
window.showToast = showToast;

// ========================
// DRAWERS & MODALS CORE
// ========================
const backdrop = document.getElementById('backdrop');
const cartDrawer = document.getElementById('cart-drawer');
const wishlistDrawer = document.getElementById('wishlist-drawer');

function closeAllDrawers() {
  if (cartDrawer) cartDrawer.classList.remove('active');
  if (wishlistDrawer) wishlistDrawer.classList.remove('active');
}

function closeAllModals() {
  document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active'));
  closeAllDrawers();
  if (backdrop) backdrop.classList.remove('active');
}
window.closeAllModals = closeAllModals;

function toggleCart(open) {
  if (!cartDrawer || !backdrop) return;
  closeAllModals();
  if (open) {
    cartDrawer.classList.add('active');
    backdrop.classList.add('active');
  }
}
window.toggleCart = toggleCart;

function toggleWishlistDrawer(open) {
  if (!wishlistDrawer || !backdrop) return;
  closeAllModals();
  if (open) {
    wishlistDrawer.classList.add('active');
    backdrop.classList.add('active');
  }
}
window.toggleWishlistDrawer = toggleWishlistDrawer;

document.getElementById('open-cart-btn')?.addEventListener('click', () => toggleCart(true));
document.getElementById('close-cart-btn')?.addEventListener('click', () => closeAllModals());
document.getElementById('open-wishlist-btn')?.addEventListener('click', () => toggleWishlistDrawer(true));
document.getElementById('close-wishlist-btn')?.addEventListener('click', () => closeAllModals());
backdrop?.addEventListener('click', () => closeAllModals());

document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
  document.getElementById('main-nav')?.classList.toggle('open');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAllModals();
});

// ========================
// CART MANAGEMENT
// ========================
function saveCart() {
  localStorage.setItem('chrono_cart', JSON.stringify(cart));
  // Hủy mã giảm giá đã cache nếu giỏ hàng thay đổi để tránh sai lệch điều kiện đơn tối thiểu
  if (activePromo) {
    activePromo = null;
    const feedback = document.getElementById('promo-feedback');
    if (feedback) feedback.innerHTML = '';
  }
  renderCart();
}
window.saveCart = saveCart;
window.renderCart = renderCart;

function addToCart(product, qty = 1, openDrawer = true) {
  if (!product || !product.id) return;
  const maxStock = product.stock ?? 99;
  if (maxStock <= 0) {
    showToast('Mẫu đồng hồ này hiện đang tạm hết hàng.', 'error');
    return;
  }
  const existing = cart.find(item => item.id === product.id && (item.name || '') === (product.name || ''));
  const addCount = Math.max(1, Number(qty) || 1);
  if (existing) {
    if (existing.qty + addCount > maxStock) {
      showToast(`Chỉ còn tối đa ${maxStock} chiếc trong kho.`, 'error');
      return;
    }
    existing.qty += addCount;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      brand: product.brand || '',
      price: Number(product.price),
      image: product.image || FALLBACK_IMG,
      stock: maxStock,
      claspType: product.claspType || undefined,
      qty: Math.min(addCount, maxStock)
    });
  }
  saveCart();
  showToast(`Đã thêm "${product.name}" vào giỏ hàng.`, 'success');
  if (openDrawer) toggleCart(true);
}
window.addToCart = addToCart;

function updateQty(id, delta) {
  const item = cart.find(i => i.id === Number(id));
  if (!item) return;
  const nextQty = item.qty + delta;
  if (nextQty <= 0) {
    cart = cart.filter(i => i.id !== Number(id));
  } else if (item.stock && nextQty > item.stock) {
    showToast(`Kho chỉ còn ${item.stock} chiếc cho mẫu này.`, 'error');
    return;
  } else {
    item.qty = nextQty;
  }
  saveCart();
}
window.updateQty = updateQty;

function removeFromCart(id) {
  cart = cart.filter(i => i.id !== Number(id));
  saveCart();
}
window.removeFromCart = removeFromCart;

function renderCart() {
  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  const totalMoney = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  const counter = document.getElementById('cart-counter');
  const itemsCount = document.getElementById('cart-items-count');
  const totalPriceEl = document.getElementById('cart-total-price');
  if (counter) counter.innerText = totalItems;
  if (itemsCount) itemsCount.innerText = totalItems;
  if (totalPriceEl) totalPriceEl.innerText = formatVND(totalMoney);

  // Free shipping meter
  const meterText = document.getElementById('shipping-progress-text');
  const meterFill = document.getElementById('shipping-progress-fill');
  if (meterText && meterFill) {
    if (totalMoney >= FREE_SHIPPING_THRESHOLD) {
      meterText.innerHTML = '<i class="fa-solid fa-circle-check text-success"></i> Đơn hàng đã đủ điều kiện <strong>Miễn phí vận chuyển</strong>!';
      meterFill.style.width = '100%';
    } else {
      const remaining = FREE_SHIPPING_THRESHOLD - totalMoney;
      const pct = Math.min(100, Math.round((totalMoney / FREE_SHIPPING_THRESHOLD) * 100));
      meterText.innerHTML = `Mua thêm <strong>${formatVND(remaining)}</strong> để được <strong>Miễn phí vận chuyển</strong>`;
      meterFill.style.width = `${pct}%`;
    }
  }

  const cartBody = document.getElementById('cart-body');
  if (!cartBody) return;

  if (cart.length === 0) {
    cartBody.innerHTML = `
      <div class="cart-empty-view">
        <i class="fa-solid fa-bag-shopping"></i>
        <p>Giỏ hàng của bạn đang trống</p>
        <p class="text-muted" style="font-size:0.84rem; margin-top:6px;">Khám phá các kiệt tác thời gian Thụy Sĩ & Nhật Bản ngay hôm nay.</p>
      </div>
    `;
    return;
  }

  cartBody.innerHTML = cart.map(item => `
    <div class="cart-item">
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" onerror="handleImgError(this)">
      <div class="cart-item-info">
        <h4><a href="/product/${item.id}">${escapeHtml(item.name)}</a></h4>
        <div class="cart-item-price">${formatVND(item.price * item.qty)}</div>
        <div class="cart-item-controls">
          <div class="cart-qty-group">
            <button type="button" onclick="updateQty(${item.id}, -1)" aria-label="Giảm">-</button>
            <span>${item.qty}</span>
            <button type="button" onclick="updateQty(${item.id}, 1)" aria-label="Tăng">+</button>
          </div>
          <button type="button" class="cart-remove-btn" onclick="removeFromCart(${item.id})" title="Xóa khỏi giỏ">
            <i class="fa-regular fa-trash-can"></i> Xóa
          </button>
        </div>
      </div>
    </div>
  `).join('');
}

// ========================
// WISHLIST MANAGEMENT
// ========================
function saveWishlist() {
  localStorage.setItem('chrono_wishlist', JSON.stringify(wishlist));
  renderWishlist();
  syncActionIcons();
}

function toggleWishlist(product) {
  if (!product || !product.id) return;
  const idx = wishlist.findIndex(w => w.id === product.id);
  if (idx > -1) {
    wishlist.splice(idx, 1);
    showToast(`Đã bỏ "${product.name}" khỏi yêu thích.`);
  } else {
    wishlist.unshift({
      id: product.id,
      name: product.name,
      brand: product.brand,
      price: Number(product.price),
      image: product.image || FALLBACK_IMG,
      stock: product.stock ?? 10
    });
    showToast(`Đã lưu "${product.name}" vào danh sách yêu thích.`, 'success');
  }
  saveWishlist();
}
window.toggleWishlist = toggleWishlist;

function removeFromWishlist(id) {
  const item = wishlist.find(w => w.id === Number(id));
  if (!item) return;
  wishlist = wishlist.filter(w => w.id !== Number(id));
  showToast(`Đã bỏ "${item.name}" khỏi yêu thích.`);
  saveWishlist();
}
window.removeFromWishlist = removeFromWishlist;

function moveWishlistToCart(id) {
  const item = wishlist.find(w => w.id === Number(id));
  if (!item) return;
  addToCart(item, 1, true);
}
window.moveWishlistToCart = moveWishlistToCart;

function renderWishlist() {
  const counter = document.getElementById('wishlist-counter');
  const countHead = document.getElementById('wishlist-items-count');
  if (counter) counter.innerText = wishlist.length;
  if (countHead) countHead.innerText = wishlist.length;

  const body = document.getElementById('wishlist-body');
  if (!body) return;

  if (wishlist.length === 0) {
    body.innerHTML = `
      <div class="cart-empty-view">
        <i class="fa-regular fa-heart"></i>
        <p>Chưa có mẫu đồng hồ yêu thích nào</p>
        <p class="text-muted" style="font-size:0.84rem; margin-top:6px;">Nhấn biểu tượng trái tim trên sản phẩm để lưu lại so sánh và theo dõi giá.</p>
      </div>
    `;
    return;
  }

  body.innerHTML = wishlist.map(item => `
    <div class="cart-item">
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" onerror="handleImgError(this)">
      <div class="cart-item-info">
        <h4><a href="/product/${Number(item.id)}">${escapeHtml(item.name)}</a></h4>
        <div class="cart-item-price">${formatVND(item.price)}</div>
        <div class="cart-item-controls" style="gap:8px; justify-content:flex-start;">
          <button type="button" class="btn-gold-sm" onclick="moveWishlistToCart(${Number(item.id)})">
            <i class="fa-solid fa-cart-plus"></i> Thêm vào giỏ
          </button>
          <button type="button" class="btn-ghost-sm" onclick="removeFromWishlist(${Number(item.id)})">
            Xóa
          </button>
        </div>
      </div>
    </div>
  `).join('');
}

// ========================
// COMPARE WATCHES
// ========================
function saveCompare() {
  localStorage.setItem('chrono_compare', JSON.stringify(compareList));
  renderCompareDock();
  syncActionIcons();
}

function toggleCompare(product) {
  if (!product || !product.id) return;
  const idx = compareList.findIndex(c => c.id === product.id);
  if (idx > -1) {
    compareList.splice(idx, 1);
    showToast(`Đã gỡ "${product.name}" khỏi danh sách so sánh.`);
  } else {
    if (compareList.length >= 3) {
      showToast('Chỉ có thể so sánh tối đa 3 mẫu cùng lúc.', 'error');
      return;
    }
    compareList.push(product);
    showToast(`Đã thêm "${product.name}" vào so sánh (${compareList.length}/3).`, 'success');
  }
  saveCompare();
}
window.toggleCompare = toggleCompare;

function removeFromCompare(id) {
  const item = compareList.find(c => c.id === Number(id));
  if (!item) return;
  compareList = compareList.filter(c => c.id !== Number(id));
  showToast(`Đã gỡ "${item.name}" khỏi danh sách so sánh.`);
  saveCompare();
}
window.removeFromCompare = removeFromCompare;

function addToCartFromCompare(id) {
  const item = compareList.find(c => c.id === Number(id));
  if (item) addToCart(item);
}
window.addToCartFromCompare = addToCartFromCompare;

function addToCartFromQuickView() {
  if (quickViewProduct) addToCart(quickViewProduct);
}
window.addToCartFromQuickView = addToCartFromQuickView;

function clearCompare() {
  compareList = [];
  saveCompare();
}
window.clearCompare = clearCompare;

function renderCompareDock() {
  const dock = document.getElementById('compare-dock');
  const countEl = document.getElementById('compare-count');
  const chipsEl = document.getElementById('compare-dock-chips');
  if (!dock || !countEl || !chipsEl) return;

  countEl.innerText = compareList.length;
  if (compareList.length === 0) {
    dock.classList.remove('active');
    dock.setAttribute('aria-hidden', 'true');
    chipsEl.innerHTML = '';
    return;
  }
  dock.classList.add('active');
  dock.setAttribute('aria-hidden', 'false');
  chipsEl.innerHTML = compareList.map(item => `
    <span class="compare-chip">
      <span>${escapeHtml(item.name)}</span>
      <button type="button" onclick="removeFromCompare(${Number(item.id)})" aria-label="Gỡ">&times;</button>
    </span>
  `).join('');
}

function openCompareModal() {
  if (compareList.length < 2) {
    showToast('Vui lòng chọn ít nhất 2 mẫu đồng hồ để so sánh.', 'error');
    return;
  }
  const wrap = document.getElementById('compare-table-wrap');
  const modal = document.getElementById('compare-modal');
  if (!wrap || !modal) return;

  const rows = [
    { label: 'Thương hiệu', fn: p => escapeHtml(p.brand) },
    { label: 'Giá bán', fn: p => `<strong class="text-accent">${formatVND(p.price)}</strong>` },
    { label: 'Phân loại', fn: p => escapeHtml(p.category || '-') },
    { label: 'Bộ máy', fn: p => escapeHtml(p.specs?.movement || '-') },
    { label: 'Đường kính mặt', fn: p => escapeHtml(p.specs?.caseSize || '-') },
    { label: 'Độ dày vỏ', fn: p => escapeHtml(p.specs?.thickness || '-') },
    { label: 'Mặt kính', fn: p => escapeHtml(p.specs?.glass || '-') },
    { label: 'Kháng nước', fn: p => escapeHtml(p.specs?.waterResist || '-') },
    { label: 'Dây đeo', fn: p => escapeHtml(p.specs?.strap || '-') },
    { label: 'Thời gian trữ cót', fn: p => escapeHtml(p.specs?.powerReserve || '-') },
    { label: 'Xuất xứ', fn: p => escapeHtml(p.specs?.origin || '-') }
  ];

  wrap.innerHTML = `
    <table class="compare-table">
      <thead>
        <tr>
          <th>Tiêu chí kỹ thuật</th>
          ${compareList.map(p => `
            <td>
              <div style="display:flex; flex-direction:column; gap:8px;">
                <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" style="width:90px;height:90px;object-fit:cover;border-radius:10px;" onerror="handleImgError(this)">
                <a href="/product/${p.id}" style="font-weight:700;">${escapeHtml(p.name)}</a>
              </div>
            </td>
          `).join('')}
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <th>${r.label}</th>
            ${compareList.map(p => `<td>${r.fn(p)}</td>`).join('')}
          </tr>
        `).join('')}
        <tr>
          <th>Hành động</th>
          ${compareList.map(p => `
            <td>
              <button type="button" class="btn-gold-sm" onclick="addToCartFromCompare(${Number(p.id)})">
                <i class="fa-solid fa-cart-plus"></i> Thêm giỏ
              </button>
            </td>
          `).join('')}
        </tr>
      </tbody>
    </table>
  `;

  closeAllModals();
  modal.classList.add('active');
  backdrop?.classList.add('active');
}
window.openCompareModal = openCompareModal;

function syncActionIcons() {
  document.querySelectorAll('[data-wishlist-id]').forEach(btn => {
    const id = Number(btn.dataset.wishlistId);
    const active = wishlist.some(w => w.id === id);
    btn.classList.toggle('active', active);
    const icon = btn.querySelector('i');
    if (icon) {
      icon.className = active ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
    }
  });
  document.querySelectorAll('[data-compare-id]').forEach(btn => {
    const id = Number(btn.dataset.compareId);
    const active = compareList.some(c => c.id === id);
    btn.classList.toggle('active', active);
  });
}

// ========================
// QUICK VIEW MODAL
// ========================
async function openQuickViewById(id) {
  try {
    const res = await fetch(`/api/products/${id}`);
    const payload = await res.json();
    if (!payload.success) {
      showToast('Không thể tải thông tin sản phẩm.', 'error');
      return;
    }
    const p = payload.data;
    quickViewProduct = p;
    const body = document.getElementById('quick-view-body');
    const modal = document.getElementById('quick-view-modal');
    if (!body || !modal) return;

    const discountPct = p.originalPrice > p.price
      ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
      : 0;

    body.innerHTML = `
      <div class="qv-img-box">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onerror="handleImgError(this)">
      </div>
      <div>
        <div class="detail-badges">
          <span class="brand-tag">${escapeHtml(p.brand)}</span>
          <span class="sku-tag">${escapeHtml(p.sku || '')}</span>
        </div>
        <h3 style="font-family:var(--font-main); font-size:1.45rem; line-height:1.3; margin-bottom:10px;">${escapeHtml(p.name)}</h3>
        <div class="rating-row" style="margin-bottom:14px;">
          <span class="stars"><i class="fa-solid fa-star"></i> ${p.rating}</span>
          <span>(${p.reviewsCount} đánh giá)</span>
          <span>•</span>
          <span>Còn ${p.stock} chiếc</span>
        </div>
        <div class="price-box" style="padding:14px 16px; margin-bottom:14px;">
          <span class="price-current" style="font-size:1.6rem;">${formatVND(p.price)}</span>
          ${p.originalPrice > p.price ? `<span class="price-old">${formatVND(p.originalPrice)}</span>` : ''}
          ${discountPct > 0 ? `<span class="price-discount">-${discountPct}%</span>` : ''}
        </div>
        <p style="color:var(--text-2); font-size:0.9rem; margin-bottom:16px;">${escapeHtml(p.description)}</p>
        <div class="specs-grid-table" style="margin-bottom:18px;">
          <div class="spec-cell"><span class="label">Bộ máy</span><span class="value">${escapeHtml(p.specs?.movement)}</span></div>
          <div class="spec-cell"><span class="label">Đường kính</span><span class="value">${escapeHtml(p.specs?.caseSize)}</span></div>
          <div class="spec-cell"><span class="label">Mặt kính</span><span class="value">${escapeHtml(p.specs?.glass)}</span></div>
          <div class="spec-cell"><span class="label">Kháng nước</span><span class="value">${escapeHtml(p.specs?.waterResist)}</span></div>
        </div>
        <div class="action-group" style="margin-bottom:0;">
          <button type="button" class="btn-buy-now" onclick="addToCartFromQuickView()">
            <i class="fa-solid fa-cart-plus"></i> Thêm vào giỏ hàng
          </button>
          <a href="/product/${Number(p.id)}" class="btn-add-cart-outline">
            <i class="fa-solid fa-arrow-up-right-from-square"></i> Xem chi tiết
          </a>
        </div>
      </div>
    `;

    closeAllModals();
    modal.classList.add('active');
    backdrop?.classList.add('active');
  } catch {
    showToast('Lỗi kết nối máy chủ.', 'error');
  }
}
window.openQuickViewById = openQuickViewById;

// ========================
// CHECKOUT & PROMO FLOW
// ========================
function getSubtotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function toggleVatFields() {
  const checked = document.getElementById('co-vat-toggle')?.checked;
  const wrap = document.getElementById('co-vat-fields');
  const compInput = document.getElementById('co-company-name');
  const taxInput = document.getElementById('co-tax-code');
  if (wrap) wrap.style.display = checked ? 'block' : 'none';
  if (compInput) compInput.required = Boolean(checked);
  if (taxInput) taxInput.required = Boolean(checked);
}
window.toggleVatFields = toggleVatFields;

function updatePaymentDetailPanel() {
  const method = document.querySelector('input[name="paymentMethod"]:checked')?.value || 'cod';
  ['cod', 'bank', 'installment'].forEach(m => {
    document.getElementById(`payment-detail-${m}`)?.classList.toggle('active', m === method);
  });
  renderCheckoutSummary();
}
window.updatePaymentDetailPanel = updatePaymentDetailPanel;

function copyBankAccount() {
  const acc = '190388688888';
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(acc).then(() => {
      showToast('Đã sao chép số tài khoản 190388688888!', 'success');
    }).catch(() => showToast('Số tài khoản: 190388688888', 'info'));
  } else {
    showToast('Số tài khoản: 190388688888', 'info');
  }
}
window.copyBankAccount = copyBankAccount;

let selectedAddressId = null;

function getSavedAddresses() {
  return Array.isArray(window.__CURRENT_USER__?.addresses) ? window.__CURRENT_USER__.addresses : [];
}

function renderCheckoutAddresses() {
  const addresses = getSavedAddresses();
  const displayEl = document.getElementById('selected-address-display');
  const optionsEl = document.getElementById('checkout-address-options');
  if (!displayEl || !optionsEl) return;

  if (!addresses.length) {
    displayEl.innerHTML = '';
    optionsEl.innerHTML = '';
    selectedAddressId = null;
    return;
  }

  let current = addresses.find(a => a.id === selectedAddressId) || addresses.find(a => a.isDefault) || addresses[0];
  selectedAddressId = current.id;

  displayEl.innerHTML = `
    <div class="sel-addr-top">
      <strong>${escapeHtml(current.recipientName)}</strong>
      <span class="sel-addr-sep">|</span>
      <span class="mono">${escapeHtml(current.phone)}</span>
      ${current.isDefault ? '<span class="addr-default-pill">Mặc định</span>' : ''}
      <span class="addr-type-pill">${escapeHtml(current.label || 'Nhà riêng')}</span>
    </div>
    <div class="sel-addr-line">${escapeHtml(current.addressDetail)}, ${escapeHtml(current.city)}</div>
  `;

  optionsEl.innerHTML = addresses.map(a => `
    <label class="addr-pick-item ${a.id === selectedAddressId ? 'selected' : ''}">
      <input type="radio" name="checkoutAddressId" value="${escapeHtml(a.id)}" ${a.id === selectedAddressId ? 'checked' : ''} onchange="selectCheckoutAddress('${escapeHtml(a.id)}')">
      <div class="addr-pick-content">
        <div class="sel-addr-top">
          <strong>${escapeHtml(a.recipientName)}</strong>
          <span class="sel-addr-sep">|</span>
          <span class="mono">${escapeHtml(a.phone)}</span>
          ${a.isDefault ? '<span class="addr-default-pill">Mặc định</span>' : ''}
        </div>
        <div class="sel-addr-line">${escapeHtml(a.addressDetail)}, ${escapeHtml(a.city)}</div>
      </div>
    </label>
  `).join('');
}

function toggleAddressPicker(forceState) {
  const el = document.getElementById('checkout-address-picker');
  if (!el) return;
  const open = typeof forceState === 'boolean' ? forceState : el.style.display === 'none';
  el.style.display = open ? 'block' : 'none';
}
window.toggleAddressPicker = toggleAddressPicker;

function selectCheckoutAddress(addressId) {
  selectedAddressId = addressId;
  renderCheckoutAddresses();
  toggleAddressPicker(false);
  showToast('Đã chọn địa chỉ nhận hàng!', 'success');
}
window.selectCheckoutAddress = selectCheckoutAddress;

function renderCheckoutSummary() {
  const summaryEl = document.getElementById('checkout-items-summary');
  if (summaryEl) {
    summaryEl.innerHTML = cart.map(item => `
      <div class="co-item-row">
        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" style="width:44px;height:44px;border-radius:7px;object-fit:cover;flex-shrink:0;" onerror="handleImgError(this)">
          <div style="min-width:0;">
            <div style="font-weight:600; font-size:0.86rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.name)}</div>
            <div class="text-muted mono" style="font-size:0.75rem;">${formatVND(item.price)} × ${item.qty}</div>
          </div>
        </div>
        <span style="white-space:nowrap; font-weight:700; color:var(--forest);">${formatVND(item.price * item.qty)}</span>
      </div>
    `).join('');
  }

  const subtotal = getSubtotal();
  const shippingMethod = document.querySelector('input[name="shippingMethod"]:checked')?.value || 'standard';
  let discount = 0;
  let baseShipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : BASE_SHIPPING_FEE;
  if (shippingMethod === 'express') baseShipping = 100000;
  if (shippingMethod === 'pickup') baseShipping = 0;

  let freeship = baseShipping === 0;
  if (activePromo && activePromo.valid) {
    discount = activePromo.discount || 0;
    if (activePromo.freeship) freeship = true;
  }

  const shippingFee = freeship ? 0 : baseShipping;
  const total = Math.max(0, subtotal - discount + shippingFee);

  const subEl = document.getElementById('co-subtotal');
  const discEl = document.getElementById('co-discount');
  const shipEl = document.getElementById('co-shipping');
  const totalEl = document.getElementById('co-total');
  const stickyEl = document.getElementById('co-sticky-total');

  if (subEl) subEl.innerText = formatVND(subtotal);
  if (discEl) discEl.innerText = '-' + formatVND(discount);
  if (shipEl) shipEl.innerText = shippingFee === 0 ? 'Miễn phí' : formatVND(shippingFee);
  if (totalEl) totalEl.innerText = formatVND(total);
  if (stickyEl) stickyEl.innerText = formatVND(total);

  const months = Number(document.getElementById('co-inst-months')?.value || 6);
  const instEl = document.getElementById('co-inst-monthly');
  if (instEl) {
    instEl.innerText = `${formatVND(Math.round(total / months))} / tháng`;
  }
}
window.renderCheckoutSummary = renderCheckoutSummary;

function quickFillPromo(code) {
  const input = document.getElementById('promo-code-input');
  if (input) {
    input.value = code;
    applyPromoCode();
  }
}
window.quickFillPromo = quickFillPromo;

async function applyPromoCode() {
  const input = document.getElementById('promo-code-input');
  const feedback = document.getElementById('promo-feedback');
  if (!input || !feedback) return;

  const code = input.value.trim().toUpperCase();
  if (!code) {
    activePromo = null;
    feedback.innerHTML = '';
    renderCheckoutSummary();
    return;
  }

  try {
    const res = await fetch('/api/promo/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotal: getSubtotal() })
    });
    const data = await res.json();
    if (data.valid) {
      activePromo = data;
      feedback.innerHTML = `<span class="text-success"><i class="fa-solid fa-check"></i> ${escapeHtml(data.message)}</span>`;
      showToast(`Đã áp dụng voucher ${data.code}!`, 'success');
    } else {
      activePromo = null;
      feedback.innerHTML = `<span class="text-danger"><i class="fa-solid fa-xmark"></i> ${escapeHtml(data.message)}</span>`;
    }
    renderCheckoutSummary();
  } catch {
    showToast('Không kiểm tra được mã ưu đãi.', 'error');
  }
}
window.applyPromoCode = applyPromoCode;

async function openCheckoutModal() {
  if (cart.length === 0) {
    showToast('Giỏ hàng đang trống! Hãy chọn ít nhất 1 sản phẩm.', 'error');
    return;
  }
  closeAllModals();

  // Đồng bộ hồ sơ & sổ địa chỉ mới nhất từ server trước khi mở thanh toán
  try {
    const res = await fetch('/api/account/profile');
    const data = await res.json();
    if (data.success && data.user) {
      window.__CURRENT_USER__ = data.user;
    }
  } catch {}

  const addresses = getSavedAddresses();
  const missingBox = document.getElementById('checkout-missing-profile');
  const formEl = document.getElementById('checkout-form');

  if (addresses.length === 0) {
    if (missingBox) missingBox.style.display = 'block';
    if (formEl) formEl.style.display = 'none';
    showToast('Bạn chưa đăng ký SĐT và địa chỉ nhận hàng — chưa thể mua hàng!', 'error');
  } else {
    if (missingBox) missingBox.style.display = 'none';
    if (formEl) formEl.style.display = 'flex';
    renderCheckoutAddresses();
    toggleAddressPicker(false);
    updatePaymentDetailPanel();
    toggleVatFields();
    renderCheckoutSummary();
  }

  document.getElementById('checkout-modal')?.classList.add('active');
  backdrop?.classList.add('active');
}
window.openCheckoutModal = openCheckoutModal;

async function handleCheckout(e) {
  e.preventDefault();
  if (cart.length === 0) return;

  const addresses = getSavedAddresses();
  if (addresses.length === 0 || !selectedAddressId) {
    showToast('Bạn chưa đăng ký tên người nhận, SĐT và địa chỉ nhận hàng nên chưa thể mua hàng!', 'error');
    return;
  }

  const btn = document.getElementById('submit-order-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Đang xử lý...';
  }

  const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked')?.value || 'cod';
  const shippingMethod = document.querySelector('input[name="shippingMethod"]:checked')?.value || 'standard';
  const note = document.getElementById('cust-note')?.value.trim() || '';
  const giftWrap = Boolean(document.getElementById('co-gift-wrap')?.checked);
  const vatNeeded = Boolean(document.getElementById('co-vat-toggle')?.checked);
  const invoice = vatNeeded
    ? {
        needed: true,
        companyName: document.getElementById('co-company-name')?.value.trim() || '',
        taxCode: document.getElementById('co-tax-code')?.value.trim() || ''
      }
    : null;
  const installmentPlan = paymentMethod === 'installment'
    ? {
        bank: document.getElementById('co-inst-bank')?.value || 'Techcombank',
        months: Number(document.getElementById('co-inst-months')?.value || 6)
      }
    : null;

  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        addressId: selectedAddressId,
        items: cart,
        paymentMethod,
        shippingMethod,
        promoCode: activePromo?.valid ? activePromo.code : '',
        note,
        giftWrap,
        invoice,
        installmentPlan
      })
    });
    const data = await res.json();

    if (!data.success) {
      showToast(data.message || 'Đặt hàng không thành công!', 'error');
      if (data.needProfileSetup) {
        setTimeout(() => { window.location.href = '/account?need_address=1#addresses'; }, 1000);
      }
      return;
    }

    const recent = safeParseStorage('chrono_recent_orders', []);
    recent.unshift(data.orderId);
    localStorage.setItem('chrono_recent_orders', JSON.stringify([...new Set(recent)].slice(0, 10)));

    cart = [];
    activePromo = null;
    saveCart();
    document.getElementById('checkout-form')?.reset();
    toggleVatFields();
    showOrderSuccessModal(data.order);
  } catch {
    showToast('Không thể kết nối đến máy chủ!', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Đặt hàng';
    }
  }
}
window.handleCheckout = handleCheckout;

function showOrderSuccessModal(order) {
  closeAllModals();
  const modal = document.getElementById('order-success-modal');
  const body = document.getElementById('order-success-body');
  if (!modal || !body || !order) return;

  const bankInstruction = order.paymentMethod === 'bank'
    ? `
      <div class="receipt-box" style="border-color: var(--border-gold); background: rgba(212,175,55,0.06);">
        <strong class="text-accent"><i class="fa-solid fa-qrcode"></i> Thông tin chuyển khoản VietQR ưu tiên:</strong>
        <p style="margin-top:6px;">Ngân hàng: <strong>Techcombank - CN Hà Nội</strong></p>
        <p>Số tài khoản: <strong class="mono">1903 8868 8888</strong> (CHRONO LUXE VN)</p>
        <p>Nội dung CK: <strong class="mono text-accent">${escapeHtml(order.orderId)} ${escapeHtml(order.customer.phone)}</strong></p>
      </div>
    `
    : '';

  const installmentBox = order.installmentPlan
    ? `
      <div class="receipt-box" style="border-color: rgba(56,189,248,0.35); background: rgba(56,189,248,0.06);">
        <strong class="text-info"><i class="fa-regular fa-credit-card"></i> Gói trả góp 0% đã đăng ký:</strong>
        <p style="margin-top:6px;">Ngân hàng: <strong>${escapeHtml(order.installmentPlan.bank)}</strong> • Kỳ hạn: <strong>${order.installmentPlan.months} tháng</strong></p>
        <p>Góp dự kiến: <strong class="text-accent">${formatVND(order.installmentPlan.monthlyAmount)} / tháng</strong></p>
      </div>
    `
    : '';

  body.innerHTML = `
    <div class="success-ring"><i class="fa-solid fa-check"></i></div>
    <h3 style="font-family:var(--font-main); font-size:1.4rem; margin-bottom:6px;">Đặt Hàng Thành Công!</h3>
    <p class="text-muted">Cảm ơn <strong>${escapeHtml(order.customer.name)}</strong> đã tin chọn CHRONO LUXE.</p>
    <div style="margin-top:12px;">
      Mã đơn hàng: <strong class="mono text-accent" style="font-size:1.12rem;">${escapeHtml(order.orderId)}</strong>
    </div>
    <div class="receipt-box">
      <div class="summary-line"><span>Số điện thoại:</span><strong>${escapeHtml(order.customer.phone)}</strong></div>
      <div class="summary-line"><span>Giao đến:</span><span>${escapeHtml(order.customer.address)}</span></div>
      ${order.shippingMethodLabel ? `<div class="summary-line"><span>Hình thức giao:</span><span>${escapeHtml(order.shippingMethodLabel)}</span></div>` : ''}
      <div class="summary-line"><span>Số lượng:</span><span>${order.items.reduce((s, i) => s + i.qty, 0)} chiếc</span></div>
      ${order.giftWrap ? `<div class="summary-line"><span>Quà tặng:</span><span class="text-accent">Gói quà cao cấp miễn phí</span></div>` : ''}
      ${order.invoice?.needed ? `<div class="summary-line"><span>Hóa đơn VAT:</span><span>${escapeHtml(order.invoice.companyName)} (${escapeHtml(order.invoice.taxCode)})</span></div>` : ''}
      ${order.discount > 0 ? `<div class="summary-line"><span>Giảm giá (${escapeHtml(order.promoCode)}):</span><span class="text-success">-${formatVND(order.discount)}</span></div>` : ''}
      <div class="summary-line"><span>Phí vận chuyển:</span><span>${order.shippingFee === 0 ? 'Miễn phí' : formatVND(order.shippingFee)}</span></div>
      <div class="summary-line summary-total"><span>Tổng thanh toán:</span><strong>${formatVND(order.total)}</strong></div>
    </div>
    ${bankInstruction}
    ${installmentBox}
    <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
      <a href="/orders?q=${encodeURIComponent(order.orderId)}" class="btn-gold">
        <i class="fa-solid fa-truck-fast"></i> Theo dõi đơn hàng
      </a>
      <button type="button" class="btn-outline-gold" onclick="window.print()">
        <i class="fa-solid fa-print"></i> In biên lai
      </button>
      <button type="button" class="btn-ghost-sm" onclick="closeAllModals(); window.location.reload();">
        Tiếp tục mua sắm
      </button>
    </div>
  `;

  modal.classList.add('active');
  backdrop?.classList.add('active');
}

// ========================
// VIP CONSULTATION MODAL
// ========================
function openConsultModal(productName = '') {
  closeAllModals();
  const modal = document.getElementById('consult-modal');
  const prodInput = document.getElementById('consult-product');
  if (prodInput && productName) prodInput.value = productName;
  modal?.classList.add('active');
  backdrop?.classList.add('active');
}
window.openConsultModal = openConsultModal;

async function handleConsultSubmit(e) {
  e.preventDefault();
  const payload = {
    name: document.getElementById('consult-name').value.trim(),
    phone: document.getElementById('consult-phone').value.trim(),
    preferredDate: document.getElementById('consult-date').value,
    productName: document.getElementById('consult-product').value.trim(),
    message: document.getElementById('consult-message').value.trim()
  };

  try {
    const res = await fetch('/api/inquiries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      showToast('Đã ghi nhận lịch hẹn! Chuyên gia sẽ liên hệ trong 15 phút.', 'success');
      document.getElementById('consult-form')?.reset();
      closeAllModals();
    } else {
      showToast(data.message || 'Gửi yêu cầu thất bại.', 'error');
    }
  } catch {
    showToast('Không thể kết nối tới máy chủ.', 'error');
  }
}
window.handleConsultSubmit = handleConsultSubmit;

// ========================
// LIVE AJAX SEARCH AUTOCOMPLETE (DEBOUNCE + ABORTCONTROLLER)
// ========================
function debounce(fn, delay = 250) {
  let timerId = null;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delay);
  };
}

function highlightMatch(text, keyword) {
  const safeText = escapeHtml(text);
  const cleanKey = String(keyword || '').trim();
  if (!cleanKey) return safeText;
  const escapedKey = cleanKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const safeKey = escapeHtml(escapedKey);
  return safeText.replace(new RegExp(`(${safeKey})`, 'gi'), '<mark class="search-hl">$1</mark>');
}

function initLiveSearchAutocomplete() {
  bindLiveSearchPair('catalog-search-input', 'live-search-dropdown');
  bindLiveSearchPair('header-search-input', 'header-live-search-dropdown');
}

function bindLiveSearchPair(inputId, dropdownId) {
  const input = document.getElementById(inputId);
  const dropdown = document.getElementById(dropdownId);
  if (!input || !dropdown) return;

  let controller = null;
  let activeIndex = -1;
  let currentItems = [];

  function closeDropdown() {
    dropdown.classList.remove('active');
    dropdown.innerHTML = '';
    activeIndex = -1;
    currentItems = [];
  }

  function updateActiveOption() {
    const options = dropdown.querySelectorAll('.live-search-item');
    options.forEach((opt, idx) => {
      opt.classList.toggle('active', idx === activeIndex);
    });
  }

  const runSearch = debounce(async (query) => {
    const q = query.trim();
    if (q.length < 1) {
      closeDropdown();
      return;
    }

    if (controller) controller.abort();
    controller = new AbortController();

    try {
      const res = await fetch(`/api/products?search=${encodeURIComponent(q)}`, {
        signal: controller.signal
      });
      if (!res.ok) return;
      const payload = await res.json();
      const items = (payload.data || []).slice(0, 6);
      currentItems = items;
      activeIndex = -1;

      if (items.length === 0) {
        dropdown.innerHTML = `
          <div class="live-search-empty">
            <i class="fa-regular fa-face-meh"></i> Không có mẫu đồng hồ nào khớp với "${escapeHtml(q)}"
          </div>
        `;
        dropdown.classList.add('active');
        return;
      }

      dropdown.innerHTML = `
        <div class="live-search-head">
          <span>Gợi ý nhanh (${payload.count} kết quả)</span>
          <span class="text-muted">↑↓ chọn • Enter xem</span>
        </div>
        ${items.map(p => `
          <a href="/product/${Number(p.id)}" class="live-search-item" role="option">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onerror="handleImgError(this)">
            <div class="live-search-meta">
              <div class="live-search-title">${highlightMatch(p.name, q)}</div>
              <div class="live-search-sub">
                <span>${highlightMatch(p.brand, q)}</span>
                <span>•</span>
                <span class="mono">${highlightMatch(p.sku || '', q)}</span>
                <span>•</span>
                <span>${escapeHtml(p.specs?.movement || '')}</span>
              </div>
            </div>
            <div class="live-search-price">${formatVND(p.price)}</div>
          </a>
        `).join('')}
      `;
      dropdown.classList.add('active');
    } catch (err) {
      if (err?.name !== 'AbortError') closeDropdown();
    }
  }, 240);

  input.addEventListener('input', (e) => runSearch(e.target.value));

  input.addEventListener('keydown', (e) => {
    if (!dropdown.classList.contains('active') || currentItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % currentItems.length;
      updateActiveOption();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + currentItems.length) % currentItems.length;
      updateActiveOption();
    } else if (e.key === 'Enter' && activeIndex >= 0 && currentItems[activeIndex]) {
      e.preventDefault();
      window.location.href = `/product/${Number(currentItems[activeIndex].id)}`;
    } else if (e.key === 'Escape') {
      closeDropdown();
    }
  });

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !dropdown.contains(e.target)) {
      closeDropdown();
    }
  });
}

// ========================
// RECENTLY VIEWED WATCHES (LOCALSTORAGE + DOM)
// ========================
function trackRecentlyViewed(product) {
  if (!product || !product.id) return;
  let list = safeParseStorage('chrono_recent_viewed', []);
  list = list.filter(item => item.id !== product.id);
  list.unshift({
    id: product.id,
    name: product.name,
    brand: product.brand,
    price: Number(product.price),
    image: product.image || FALLBACK_IMG,
    movement: product.specs?.movement || ''
  });
  localStorage.setItem('chrono_recent_viewed', JSON.stringify(list.slice(0, 6)));
}
window.trackRecentlyViewed = trackRecentlyViewed;

function clearRecentlyViewed() {
  localStorage.removeItem('chrono_recent_viewed');
  renderRecentlyViewed();
  showToast('Đã xóa lịch sử sản phẩm vừa xem.');
}
window.clearRecentlyViewed = clearRecentlyViewed;

function renderRecentlyViewed() {
  const section = document.getElementById('recently-viewed-section');
  const grid = document.getElementById('recently-viewed-grid');
  if (!section || !grid) return;

  const list = safeParseStorage('chrono_recent_viewed', []);
  if (!Array.isArray(list) || list.length === 0) {
    section.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  section.style.display = 'block';
  grid.innerHTML = list.map(item => `
    <a href="/product/${Number(item.id)}" class="recent-viewed-card">
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" onerror="handleImgError(this)">
      <div class="recent-viewed-info">
        <span class="recent-viewed-brand">${escapeHtml(item.brand)}</span>
        <h4>${escapeHtml(item.name)}</h4>
        <div class="recent-viewed-price">${formatVND(item.price)}</div>
      </div>
    </a>
  `).join('');
}

// ========================
// INTERACTIVE HOROLOGY CONCIERGE CHATBOT (MULTI-TURN CONTEXT + RICH CARDS)
// ========================
const CHATBOT_STORAGE_KEY = 'chrono_chatbot_history_v2';
let chatHistory = [];
const chatProductsIndex = {};

function chatTimeNow() {
  return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function loadChatHistory() {
  try {
    const raw = sessionStorage.getItem(CHATBOT_STORAGE_KEY);
    chatHistory = raw ? JSON.parse(raw) : [];
  } catch {
    chatHistory = [];
  }
  if (!Array.isArray(chatHistory) || chatHistory.length === 0) {
    chatHistory = [{
      id: 'welcome',
      sender: 'bot',
      time: chatTimeNow(),
      reply: 'Xin chào quý khách! Mình là Chuyên viên Horology tại CHRONO LUXE.\nBạn có thể:\n• Chọn mẫu chuẩn qua chế độ Tư vấn 3 bước\n• Nhắn chu vi cổ tay (VD: "cổ tay 16.5cm") để tính size mặt\n• So sánh 2 mẫu bất kỳ (VD: "so sánh Seiko và Tissot")\n• Hỏi kiến thức bộ máy, kháng nước ATM, bảo dưỡng hoặc tra mã đơn ORD-xxxxxx!',
      products: [],
      links: []
    }];
  }
}

function saveChatHistory() {
  try {
    sessionStorage.setItem(CHATBOT_STORAGE_KEY, JSON.stringify(chatHistory.slice(-24)));
  } catch {}
}

function addChatProductToCart(prodId) {
  const prod = chatProductsIndex[prodId] || window.__PRODUCTS_MAP__?.[prodId];
  if (!prod) {
    window.location.href = `/product/${Number(prodId)}`;
    return;
  }
  addToCart(prod);
}
window.addChatProductToCart = addChatProductToCart;

function copyChatPromoCode(code) {
  navigator.clipboard?.writeText(code).catch(() => {});
  showToast(`Đã sao chép mã ưu đãi ${code} — áp dụng ngay khi thanh toán!`, 'success');
}
window.copyChatPromoCode = copyChatPromoCode;

function voteChatFeedback(msgId, vote) {
  const target = chatHistory.find(m => m.id === msgId);
  if (!target) return;
  target.feedback = vote;
  saveChatHistory();
  renderChatMessages();
  showToast(vote === 'up' ? 'Cảm ơn phản hồi của bạn!' : 'Cảm ơn góp ý! Bạn có thể nhắn gặp chuyên gia tại Boutique bất kỳ lúc nào.', 'info');
}
window.voteChatFeedback = voteChatFeedback;

function renderChatMessages() {
  const container = document.getElementById('chatbot-messages');
  if (!container) return;

  container.innerHTML = chatHistory.map(msg => {
    if (msg.sender === 'user') {
      return `
        <div class="chat-msg chat-msg-user">
          <div class="chat-bubble">${escapeHtml(msg.text)}</div>
          <span class="chat-time">${escapeHtml(msg.time || '')}</span>
        </div>
      `;
    }

    // Index products for instant Add-to-Cart inside chat
    if (Array.isArray(msg.products)) {
      msg.products.forEach(p => { chatProductsIndex[p.id] = p; });
    }

    const productsHtml = Array.isArray(msg.products) && msg.products.length
      ? `<div class="chat-products-list">${msg.products.map(p => `
          <div class="chat-prod-card">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onerror="handleImgError(this)">
            <div class="chat-prod-meta">
              ${p.matchScore ? `<span class="chat-match-badge">Phù hợp ${Number(p.matchScore)}%</span>` : ''}
              <div class="chat-prod-name">${escapeHtml(p.name)}</div>
              <div class="chat-prod-spec mono">${escapeHtml([p.caseSize, p.waterResist, p.powerReserve].filter(Boolean).join(' • '))}</div>
              <div class="chat-prod-price">${formatVND(p.price)}</div>
              <div class="chat-prod-actions">
                <a href="/product/${Number(p.id)}" class="chat-mini-btn">Chi tiết</a>
                <button type="button" class="chat-mini-btn primary" onclick="addChatProductToCart(${Number(p.id)})">+ Giỏ</button>
              </div>
            </div>
          </div>
        `).join('')}</div>`
      : '';

    const comparisonHtml = msg.comparison && Array.isArray(msg.comparison.rows)
      ? `<div class="chat-compare-box">
          <table class="chat-compare-table">
            <thead>
              <tr>
                <th>Tiêu chí</th>
                <th>${escapeHtml(msg.comparison.left.brand)}</th>
                <th>${escapeHtml(msg.comparison.right.brand)}</th>
              </tr>
            </thead>
            <tbody>
              ${msg.comparison.rows.map(r => `
                <tr>
                  <th>${escapeHtml(r.label)}</th>
                  <td>${escapeHtml(r.left)}</td>
                  <td>${escapeHtml(r.right)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`
      : '';

    const orderCardHtml = msg.orderCard
      ? (() => {
          const steps = [
            { key: 'pending', label: 'Đặt đơn' },
            { key: 'confirmed', label: 'Kiểm định' },
            { key: 'shipping', label: 'Đang giao' },
            { key: 'delivered', label: 'Hoàn tất' }
          ];
          const activeIdx = steps.findIndex(s => s.key === msg.orderCard.status);
          return `
            <div class="chat-order-card">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong class="mono">${escapeHtml(msg.orderCard.orderId)}</strong>
                <strong>${formatVND(msg.orderCard.total)}</strong>
              </div>
              <div class="text-muted" style="font-size:0.74rem;">${escapeHtml(msg.orderCard.customerName)} • ${msg.orderCard.itemCount} sản phẩm</div>
              ${msg.orderCard.status === 'cancelled'
                ? '<div style="margin-top:6px; color:#b91c1c; font-weight:600;">Đơn hàng đã bị hủy</div>'
                : `<div class="chat-order-steps">${steps.map((s, idx) => `<span class="chat-order-step ${idx <= activeIdx ? 'done' : ''}">${s.label}</span>`).join('')}</div>`}
            </div>
          `;
        })()
      : '';

    const promosHtml = Array.isArray(msg.promos) && msg.promos.length
      ? `<div class="chat-promos-list">${msg.promos.map(pr => `
          <div class="chat-promo-row">
            <div><strong class="mono">${escapeHtml(pr.code)}</strong><div class="text-muted" style="font-size:0.71rem;">${escapeHtml(pr.description)}</div></div>
            <button type="button" class="chat-mini-btn primary" data-code="${escapeHtml(pr.code)}" onclick="copyChatPromoCode(this.dataset.code)">Sao chép</button>
          </div>
        `).join('')}</div>`
      : '';

    const actionsHtml = Array.isArray(msg.actions) && msg.actions.length
      ? `<div class="chat-links-row">${msg.actions.map(a =>
          a.type === 'openConsult'
            ? `<button type="button" class="chat-action-link" onclick="toggleChatbot(false); openConsultModal();"><i class="fa-regular fa-calendar-check"></i> ${escapeHtml(a.label)}</button>`
            : ''
        ).join('')}</div>`
      : '';

    const linksHtml = Array.isArray(msg.links) && msg.links.length
      ? `<div class="chat-links-row">${msg.links.map(l => `
          <a href="${escapeHtml(l.href)}" class="chat-action-link"><i class="fa-solid fa-arrow-up-right-from-square"></i> ${escapeHtml(l.label)}</a>
        `).join('')}</div>`
      : '';

    const feedbackHtml = msg.id && msg.id !== 'welcome'
      ? `<div class="chat-feedback-row">
          <span>Hữu ích?</span>
          <button type="button" class="chat-fb-btn ${msg.feedback === 'up' ? 'voted' : ''}" onclick="voteChatFeedback('${escapeHtml(msg.id)}','up')" aria-label="Hữu ích"><i class="fa-regular fa-thumbs-up"></i></button>
          <button type="button" class="chat-fb-btn ${msg.feedback === 'down' ? 'voted' : ''}" onclick="voteChatFeedback('${escapeHtml(msg.id)}','down')" aria-label="Chưa hữu ích"><i class="fa-regular fa-thumbs-down"></i></button>
        </div>`
      : '';

    return `
      <div class="chat-msg chat-msg-bot">
        <div class="chat-bubble">
          <div style="white-space:pre-line;">${escapeHtml(msg.reply)}</div>
          ${productsHtml}
          ${comparisonHtml}
          ${orderCardHtml}
          ${promosHtml}
          ${actionsHtml}
          ${linksHtml}
          ${feedbackHtml}
        </div>
        <span class="chat-time">${escapeHtml(msg.time || '')}</span>
      </div>
    `;
  }).join('');

  container.scrollTop = container.scrollHeight;
}

function toggleChatbot(forceState) {
  const panel = document.getElementById('chatbot-panel');
  if (!panel) return;
  const shouldOpen = typeof forceState === 'boolean' ? forceState : !panel.classList.contains('active');
  panel.classList.toggle('active', shouldOpen);
  panel.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');
  if (shouldOpen) {
    renderChatMessages();
    setTimeout(() => document.getElementById('chatbot-input')?.focus(), 180);
  }
}
window.toggleChatbot = toggleChatbot;

function openWatchAdvisorWizard() {
  toggleChatbot(true);
  sendChatbotQuick('Tìm đồng hồ theo nhu cầu');
}
window.openWatchAdvisorWizard = openWatchAdvisorWizard;

async function resetChatbot() {
  sessionStorage.removeItem(CHATBOT_STORAGE_KEY);
  try { await fetch('/api/chatbot/reset', { method: 'POST' }); } catch {}
  loadChatHistory();
  renderChatMessages();
}
window.resetChatbot = resetChatbot;

async function sendChatbotMessage(text) {
  const clean = String(text || '').trim();
  if (!clean) return;

  chatHistory.push({ id: `u-${Date.now()}`, sender: 'user', text: clean, time: chatTimeNow() });
  saveChatHistory();
  renderChatMessages();

  const container = document.getElementById('chatbot-messages');
  const typing = document.createElement('div');
  typing.className = 'chat-msg chat-msg-bot';
  typing.innerHTML = '<div class="chat-bubble text-muted"><i class="fa-solid fa-ellipsis fa-fade"></i> Chuyên viên đang tra cứu dữ liệu đồng hồ...</div>';
  container?.appendChild(typing);
  if (container) container.scrollTop = container.scrollHeight;

  try {
    const res = await fetch('/api/chatbot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: clean })
    });
    const data = await res.json();
    typing.remove();
    if (!data.success) {
      chatHistory.push({ id: `b-${Date.now()}`, sender: 'bot', time: chatTimeNow(), reply: data.message || 'Xin lỗi, mình chưa xử lý được câu hỏi này.' });
    } else {
      chatHistory.push({
        id: `b-${Date.now()}`,
        sender: 'bot',
        time: chatTimeNow(),
        reply: data.reply,
        products: data.products || [],
        comparison: data.comparison || null,
        orderCard: data.orderCard || null,
        promos: data.promos || [],
        actions: data.actions || [],
        links: data.links || []
      });
      if (Array.isArray(data.suggestions) && data.suggestions.length) {
        const quickEl = document.getElementById('chatbot-quick-replies');
        if (quickEl) {
          quickEl.innerHTML = data.suggestions.map(s =>
            `<button type="button" data-q="${escapeHtml(s)}" onclick="sendChatbotQuick(this.dataset.q)">${escapeHtml(s)}</button>`
          ).join('');
        }
      }
    }
    saveChatHistory();
    renderChatMessages();
  } catch {
    typing.remove();
    chatHistory.push({ id: `b-${Date.now()}`, sender: 'bot', time: chatTimeNow(), reply: 'Không thể kết nối máy chủ tư vấn lúc này. Vui lòng gọi Hotline 1900 6868.' });
    renderChatMessages();
  }
}

function sendChatbotQuick(text) {
  sendChatbotMessage(text);
}
window.sendChatbotQuick = sendChatbotQuick;

function handleChatbotSubmit(e) {
  e.preventDefault();
  const input = document.getElementById('chatbot-input');
  if (!input) return;
  const val = input.value.trim();
  if (!val) return;
  input.value = '';
  sendChatbotMessage(val);
}
window.handleChatbotSubmit = handleChatbotSubmit;

// ========================
// AUTH LOGOUT
// ========================
async function handleLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch {}
  window.location.href = '/login';
}
window.handleLogout = handleLogout;

// Initialize on load
renderCart();
renderWishlist();
renderCompareDock();
syncActionIcons();
initLiveSearchAutocomplete();
renderRecentlyViewed();
loadChatHistory();
renderChatMessages();

// ========================
// FLUID LUXURY MOTION CHOREOGRAPHY (HEADER SCROLL + STAGGERED REVEAL + BACK TO TOP)
// ========================
(function initLuxuryInteractions() {
  // 1. Header graceful compact & translucent depth on scroll
  const header = document.querySelector('.header');
  let scrollTopBtn = null;

  if (!document.querySelector('.auth-page')) {
    scrollTopBtn = document.createElement('button');
    scrollTopBtn.type = 'button';
    scrollTopBtn.className = 'scroll-top-fab';
    scrollTopBtn.setAttribute('aria-label', 'Lên đầu trang');
    scrollTopBtn.innerHTML = '<i class="fa-solid fa-arrow-up"></i>';
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    document.body.appendChild(scrollTopBtn);
  }

  function onScroll() {
    const y = window.scrollY || 0;
    if (header) header.classList.toggle('scrolled', y > 24);
    if (scrollTopBtn) scrollTopBtn.classList.toggle('visible', y > 420);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // 2. Silky staggered scroll-reveal for cards & luxury sections
  const targets = document.querySelectorAll(
    '.card, .hero-copy-col, .hero-frame, .editorial-service-band, .policy-card, .support-channel-card, .order-card, .acc-card, .specs-card'
  );
  if (!targets.length || !('IntersectionObserver' in window)) return;

  targets.forEach((el, idx) => {
    el.classList.add('lux-reveal');
    if (el.classList.contains('card') || el.classList.contains('policy-card')) {
      el.style.transitionDelay = `${(idx % 4) * 65}ms`;
    }
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
  );

  targets.forEach((el) => observer.observe(el));
})();


// ============================================================
// ĐĂNG QUANG WATCH UI INTERACTIONS (MEGA MENU, SLIDER, TABS)
// ============================================================
(function initDangQuangUI() {
  // 1. Mega Menu (Hover + Click on DANH MỤC)
  const catBtn = document.getElementById('dq-cat-btn');
  const megaMenu = document.getElementById('dq-mega-menu');
  let megaCloseTimer = null;

  function setMegaOpen(open) {
    if (!catBtn || !megaMenu) return;
    clearTimeout(megaCloseTimer);
    megaMenu.classList.toggle('open', open);
    catBtn.classList.toggle('active', open);
    catBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  window.setMegaOpen = setMegaOpen;

  if (catBtn && megaMenu) {
    const scheduleClose = () => {
      clearTimeout(megaCloseTimer);
      megaCloseTimer = setTimeout(() => setMegaOpen(false), 160);
    };

    catBtn.addEventListener('mouseenter', () => {
      if (window.innerWidth > 960) setMegaOpen(true);
    });
    catBtn.addEventListener('mouseleave', () => {
      if (window.innerWidth > 960) scheduleClose();
    });
    megaMenu.addEventListener('mouseenter', () => {
      clearTimeout(megaCloseTimer);
    });
    megaMenu.addEventListener('mouseleave', () => {
      if (window.innerWidth > 960) scheduleClose();
    });

    catBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setMegaOpen(!megaMenu.classList.contains('open'));
    });

    document.addEventListener('click', (e) => {
      if (!megaMenu.contains(e.target) && !catBtn.contains(e.target)) {
        setMegaOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setMegaOpen(false);
    });
  }

  // 2. Account Compact Dropdown
  const accBtn = document.getElementById('dq-account-btn');
  const accDropdown = document.getElementById('dq-account-dropdown');
  if (accBtn && accDropdown) {
    accBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !accDropdown.classList.contains('open');
      accDropdown.classList.toggle('open', willOpen);
      accBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!accDropdown.contains(e.target) && !accBtn.contains(e.target)) {
        accDropdown.classList.remove('open');
        accBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        accDropdown.classList.remove('open');
        accBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 3. Hero Banner Carousel Slider
  const slider = document.getElementById('dq-hero-slider');
  const slides = slider ? Array.from(slider.querySelectorAll('.dq-slide')) : [];
  const dots = slider ? Array.from(slider.querySelectorAll('.dq-slider-dot')) : [];
  let slideIdx = 0;
  let slideTimer = null;

  function renderHeroSlide(nextIdx) {
    if (!slides.length) return;
    slideIdx = (nextIdx + slides.length) % slides.length;
    slides.forEach((s, i) => s.classList.toggle('active', i === slideIdx));
    dots.forEach((d, i) => d.classList.toggle('active', i === slideIdx));
  }

  function startAutoSlide() {
    if (slides.length <= 1) return;
    clearInterval(slideTimer);
    slideTimer = setInterval(() => renderHeroSlide(slideIdx + 1), 6000);
  }

  window.moveHeroSlide = (delta) => {
    renderHeroSlide(slideIdx + delta);
    startAutoSlide();
  };

  window.goHeroSlide = (idx) => {
    renderHeroSlide(idx);
    startAutoSlide();
  };

  if (slider && slides.length > 1) {
    slider.addEventListener('mouseenter', () => clearInterval(slideTimer));
    slider.addEventListener('mouseleave', () => startAutoSlide());
    startAutoSlide();
  }

  // 4. Category Tab Switcher (ĐỒNG HỒ BÁN CHẠY | KÍNH MÁT | DÂY ĐỒNG HỒ)
  window.selectHomeTab = function selectHomeTab(tabKey, closeMega = false) {
    if (closeMega && typeof window.setMegaOpen === 'function') {
      window.setMegaOpen(false);
    }
    const btns = document.querySelectorAll('.dq-tab-btn');
    const panels = document.querySelectorAll('.dq-tab-panel');
    if (!btns.length) return;

    btns.forEach(btn => {
      const isMatch = btn.dataset.tab === tabKey;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    panels.forEach(panel => {
      panel.classList.toggle('active', panel.id === `dq-panel-${tabKey}`);
    });
  };
})();
