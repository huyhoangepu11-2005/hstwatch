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
// HST WATCH AI CONCIERGE (FULL-STORE CONTEXT + 3D INJECTION + INLINE DIRECT CHECKOUT)
// ========================
const CHATBOT_STORAGE_KEY = 'hst_ai_chat_history_v3';
const CHATBOT_PROFILE_KEY = 'hst_ai_customer_profile_v1';
const CHATBOT_DRAFT_KEY = 'hst_ai_draft_order_v1';
let chatHistory = [];
const chatProductsIndex = {};
let activePageWatchContext = null;

const HOME_QUICK_CHIPS = [
  { label: '⌚ Tìm đồng hồ theo tầm giá', query: 'Tìm đồng hồ theo tầm giá' },
  { label: '🔥 Mẫu bán chạy giảm 20%', query: 'Mẫu bán chạy giảm 20%' },
  { label: '🧵 Tư vấn thay dây 3D', query: 'Tư vấn thay dây đồng hồ 3D' },
  { label: '📦 Tra cứu đơn hàng', query: 'Tra cứu đơn hàng' },
  { label: '🏪 Địa chỉ Showroom', query: 'Địa chỉ Showroom HST WATCH' }
];

const STUDIO3D_QUICK_CHIPS = [
  { label: '🛒 Đặt ngay bộ dây đang thử', query: 'Đặt ngay bộ dây đang thử' },
  { label: '✨ Gợi ý dây hợp mặt này', query: 'Gợi ý dây hợp mặt này' },
  { label: '📏 Cách đo size ngàm dây', query: 'Cách đo size ngàm dây' }
];

function getCurrentPageKey() {
  if (window.__PAGE_CONTEXT__?.currentPage) return window.__PAGE_CONTEXT__.currentPage;
  if (window.location.pathname.includes('thay-day-dong-ho-3d')) return 'studio3d';
  if (window.location.pathname.includes('/product/')) return 'product';
  return 'home';
}

function getLivePageContext(extra = {}) {
  const currentPage = getCurrentPageKey();
  let custom3DStrapConfig = null;
  if (window.Studio3D && typeof window.Studio3D.getCurrentConfig === 'function') {
    custom3DStrapConfig = window.Studio3D.getCurrentConfig(false);
  }
  const selectedWatch = activePageWatchContext || window.__CURRENT_PRODUCT__ || null;
  return {
    currentPage,
    selectedWatch: selectedWatch ? { id: selectedWatch.id, name: selectedWatch.name, brand: selectedWatch.brand, price: selectedWatch.price } : null,
    custom3DStrapConfig,
    ...extra
  };
}

function getDefaultQuickChips() {
  return getCurrentPageKey() === 'studio3d' ? STUDIO3D_QUICK_CHIPS : HOME_QUICK_CHIPS;
}

function renderQuickChips(customSuggestions = null) {
  const quickEl = document.getElementById('chatbot-quick-replies');
  if (!quickEl) return;
  const list = Array.isArray(customSuggestions) && customSuggestions.length
    ? customSuggestions.map(s => (typeof s === 'string' ? { label: s, query: s } : s))
    : getDefaultQuickChips();
  quickEl.innerHTML = list.map(item =>
    `<button type="button" data-q="${escapeHtml(item.query)}" onclick="sendChatbotQuick(this.dataset.q)">${escapeHtml(item.label)}</button>`
  ).join('');
}

function getSavedCustomerProfile() {
  const saved = safeParseStorage(CHATBOT_PROFILE_KEY, {});
  const user = window.__CURRENT_USER__;
  const defAddr = Array.isArray(user?.addresses)
    ? (user.addresses.find(a => a.isDefault) || user.addresses[0])
    : null;
  return {
    name: saved.name || defAddr?.recipientName || user?.fullName || '',
    phone: saved.phone || defAddr?.phone || '',
    address: saved.address || (defAddr ? [defAddr.addressDetail, defAddr.city].filter(Boolean).join(', ') : ''),
    note: saved.note || ''
  };
}

function saveCustomerProfile(profile) {
  try {
    localStorage.setItem(CHATBOT_PROFILE_KEY, JSON.stringify({
      name: String(profile.name || '').trim(),
      phone: String(profile.phone || '').trim(),
      address: String(profile.address || '').trim(),
      note: String(profile.note || '').trim()
    }));
  } catch {}
}

function formatChatMarkdown(text) {
  return escapeHtml(String(text || ''))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="mono">$1</code>');
}

function chatTimeNow() {
  return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function buildCompactHistoryForStorage(list) {
  return list.slice(-24).map(m => {
    const copy = { ...m };
    if (copy.imageDataUrl && copy.imageDataUrl.length > 40000) delete copy.imageDataUrl;
    if (copy.studio3DContext && copy.studio3DContext.snapshotDataUrl && copy.studio3DContext.snapshotDataUrl.length > 45000) {
      copy.studio3DContext = { ...copy.studio3DContext, snapshotDataUrl: '/images/hero-swiss-watch.jpg' };
    }
    if (copy.checkoutCard && copy.checkoutCard.image && copy.checkoutCard.image.length > 45000) {
      copy.checkoutCard = { ...copy.checkoutCard, image: '/images/hero-swiss-watch.jpg' };
    }
    return copy;
  });
}

function loadChatHistory() {
  try {
    const raw = localStorage.getItem(CHATBOT_STORAGE_KEY);
    chatHistory = raw ? JSON.parse(raw) : [];
  } catch {
    chatHistory = [];
  }
  if (!Array.isArray(chatHistory) || chatHistory.length === 0) {
    const isStudio = getCurrentPageKey() === 'studio3d';
    chatHistory = [{
      id: 'welcome',
      sender: 'bot',
      time: chatTimeNow(),
      reply: isStudio
        ? 'Xin chào quý khách! Mình là **Trợ lý VIP HST WATCH** tại Studio Thay Dây 3D.\nMình có thể gợi ý phối dây hợp mặt đồng hồ bạn đang thử, hướng dẫn đo size ngàm 18–24mm hoặc **đặt ngay bộ dây đang phối trực tiếp trong khung chat**!'
        : 'Xin chào quý khách! Mình là **Trợ lý VIP HST WATCH** trực tuyến 24/7.\nMình hỗ trợ bạn:\n• Chọn đồng hồ theo tầm giá, dịp tặng & chu vi cổ tay\n• Phối & đặt dây đồng hồ thủ công 3D chuẩn size ngàm\n• **Đặt hàng trực tiếp ngay trong khung chat** (COD đồng kiểm / VietQR)\n• Tra cứu đơn hàng & lịch bảo dưỡng Showroom',
      products: [],
      links: []
    }];
  }
  renderQuickChips();
}

function saveChatHistory() {
  try {
    localStorage.setItem(CHATBOT_STORAGE_KEY, JSON.stringify(buildCompactHistoryForStorage(chatHistory)));
  } catch {
    try {
      localStorage.setItem(CHATBOT_STORAGE_KEY, JSON.stringify(buildCompactHistoryForStorage(chatHistory.slice(-10))));
    } catch {}
  }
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

function startChatDirectOrder(prodId) {
  const prod = chatProductsIndex[prodId] || window.__PRODUCTS_MAP__?.[prodId];
  if (!prod) {
    sendChatbotQuick('Đặt hàng');
    return;
  }
  if (prod.itemType === 'strap' || (Number(prod.id) >= 9001 && Number(prod.id) <= 9006)) {
    sendChatbotMessage(`Đặt mua ${prod.name}`);
    return;
  }
  const checkoutItem = {
    id: Number(prod.id),
    sku: prod.sku || '',
    name: prod.name,
    brand: prod.brand || 'HST WATCH',
    unitPrice: Number(prod.price),
    qty: 1,
    image: prod.image || '/images/hst-emblem.png',
    itemType: prod.itemType || 'watch'
  };
  try { localStorage.setItem(CHATBOT_DRAFT_KEY, JSON.stringify(checkoutItem)); } catch {}
  chatHistory.push({
    id: `co-${Date.now()}`,
    sender: 'bot',
    time: chatTimeNow(),
    reply: `Mình đã tạo sẵn **Phiếu Đặt Hàng Nhanh** cho **${prod.name}** (Miễn phí giao hàng toàn quốc • Được mở hộp kiểm tra trước khi thanh toán):`,
    checkoutCard: checkoutItem
  });
  saveChatHistory();
  renderChatMessages();
}
window.startChatDirectOrder = startChatDirectOrder;

function start3DContextOrder(msgId) {
  const msg = chatHistory.find(m => m.id === msgId);
  const cfg = msg?.studio3DContext || (window.Studio3D?.getCurrentConfig ? window.Studio3D.getCurrentConfig(true) : null);
  if (!cfg) {
    sendChatbotQuick('Đặt ngay bộ dây đang thử');
    return;
  }
  const checkoutItem = {
    id: Number(cfg.strapId || 9004),
    sku: cfg.strapSku || 'HST-STR-ALLIGATOR',
    name: cfg.summaryText || `${cfg.strapName} (${cfg.strapColor}) - ${cfg.lugWidth}mm - ${cfg.claspLabel}`,
    brand: 'HST WATCH Studio 3D',
    unitPrice: Number(cfg.totalPrice || 3950000),
    qty: 1,
    image: cfg.snapshotDataUrl || '/images/hero-swiss-watch.jpg',
    itemType: 'strap',
    lugWidth: Number(cfg.lugWidth || 20),
    color: cfg.strapColor || '',
    claspType: cfg.claspType === 'butterfly' ? 'butterfly' : 'tang',
    claspLabel: cfg.claspLabel || 'Khóa xiên đúc 316L'
  };
  try { localStorage.setItem(CHATBOT_DRAFT_KEY, JSON.stringify(checkoutItem)); } catch {}
  chatHistory.push({
    id: `co3d-${Date.now()}`,
    sender: 'bot',
    time: chatTimeNow(),
    reply: 'Mình đã điền sẵn cấu hình bộ dây 3D của bạn vào **Phiếu Đặt Hàng Nhanh** bên dưới (tặng kèm cây tháo chốt & 2 chốt thông minh Quick-release):',
    checkoutCard: checkoutItem
  });
  saveChatHistory();
  renderChatMessages();
}
window.start3DContextOrder = start3DContextOrder;

function updateInlineOrderQty(msgId, delta) {
  const msg = chatHistory.find(m => String(m.id) === String(msgId));
  if (!msg || !msg.checkoutCard || msg.checkoutCompleted) return;
  const nextQty = Math.max(1, Math.min(10, Number(msg.checkoutCard.qty || 1) + Number(delta || 0)));
  msg.checkoutCard.qty = nextQty;
  const qtyEl = document.getElementById(`io-qty-${msgId}`);
  const totalEl = document.getElementById(`io-total-${msgId}`);
  const qrAmtEl = document.getElementById(`io-qr-amt-${msgId}`);
  const sum = Number(msg.checkoutCard.unitPrice || 0) * nextQty;
  if (qtyEl) qtyEl.textContent = String(nextQty);
  if (totalEl) totalEl.textContent = formatVND(sum);
  if (qrAmtEl) qrAmtEl.textContent = formatVND(sum);
  saveChatHistory();
}
window.updateInlineOrderQty = updateInlineOrderQty;

(function bindInlineOrderStepperEvents() {
  const container = document.getElementById('chatbot-messages');
  if (!container || container.dataset.stepperBound) return;
  container.dataset.stepperBound = '1';
  container.addEventListener('click', (e) => {
    const btn = e.target.closest('.chat-io-step-btn');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    updateInlineOrderQty(btn.dataset.ioMsgId, Number(btn.dataset.ioDelta || 0));
  });
})();

function toggleInlineOrderPayment(msgId, method) {
  const qrBox = document.getElementById(`io-qr-${msgId}`);
  if (qrBox) qrBox.classList.toggle('active', method === 'bank');
}
window.toggleInlineOrderPayment = toggleInlineOrderPayment;

async function submitInlineChatOrder(event, msgId) {
  event.preventDefault();
  const msg = chatHistory.find(m => m.id === msgId);
  if (!msg || !msg.checkoutCard) return;

  const form = event.target;
  const name = form.querySelector('[name="ioName"]')?.value.trim() || '';
  const phone = (form.querySelector('[name="ioPhone"]')?.value || '').replace(/\s+/g, '');
  const address = form.querySelector('[name="ioAddress"]')?.value.trim() || '';
  const note = form.querySelector('[name="ioNote"]')?.value.trim() || '';
  const paymentMethod = form.querySelector('[name="ioPay"]:checked')?.value || 'cod';
  const errEl = document.getElementById(`io-err-${msgId}`);
  const submitBtn = form.querySelector('.chat-io-submit');

  const showErr = (text) => {
    if (errEl) {
      errEl.textContent = text;
      errEl.classList.add('active');
    }
  };

  if (errEl) errEl.classList.remove('active');
  if (name.length < 2) return showErr('Vui lòng nhập họ và tên người nhận.');
  if (!/^0[35789]\d{8}$/.test(phone)) return showErr('Số điện thoại phải gồm đúng 10 chữ số hợp lệ của Việt Nam (VD: 0901234567).');
  if (address.length < 6) return showErr('Vui lòng nhập đầy đủ địa chỉ nhận hàng (Số nhà, Quận/Huyện, Tỉnh/Thành).');

  saveCustomerProfile({ name, phone, address, note });
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'ĐANG XÁC NHẬN ĐƠN...';
  }

  try {
    const co = msg.checkoutCard;
    const res = await fetch('/api/chatbot/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: { name, phone, address },
        items: [{
          id: Number(co.id),
          name: co.name,
          qty: Number(co.qty || 1),
          image: co.image && !co.image.startsWith('data:') ? co.image : '/images/hst-emblem.png',
          claspType: co.claspType || 'tang'
        }],
        paymentMethod,
        note
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showErr(data.message || 'Không thể đặt đơn lúc này, vui lòng thử lại.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'XÁC NHẬN ĐẶT HÀNG NGAY';
      }
      return;
    }

    msg.checkoutCompleted = true;
    try { localStorage.removeItem(CHATBOT_DRAFT_KEY); } catch {}
    // Đồng bộ giỏ hàng cục bộ để người dùng thấy trạng thái rõ ràng
    if (typeof renderCart === 'function') renderCart();

    const order = data.order;
    chatHistory.push({
      id: `rcpt-${Date.now()}`,
      sender: 'bot',
      time: chatTimeNow(),
      reply: `Chúc mừng **${order.customer.name}**! Đơn hàng của bạn đã được ghi nhận trực tiếp vào hệ thống **HST WATCH**:`,
      eReceipt: {
        orderId: order.orderId,
        itemName: co.name,
        qty: Number(co.qty || 1),
        total: order.total,
        customerName: order.customer.name,
        phone: order.customer.phone,
        address: order.customer.address,
        paymentLabel: paymentMethod === 'bank' ? 'Chuyển khoản VietQR / Thẻ' : 'COD — Đồng kiểm khi nhận hàng'
      }
    });
    saveChatHistory();
    renderChatMessages();
    showToast(`Đặt hàng thành công! Mã đơn #${order.orderId}`, 'success');
  } catch {
    showErr('Lỗi kết nối máy chủ. Vui lòng thử lại hoặc gọi Hotline 1800 6005.');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'XÁC NHẬN ĐẶT HÀNG NGAY';
    }
  }
}
window.submitInlineChatOrder = submitInlineChatOrder;

async function submitChatTechnicianLead(event, msgId) {
  event.preventDefault();
  const msg = chatHistory.find(m => m.id === msgId);
  const form = event.target;
  const phone = (form.querySelector('input[name="leadPhone"]')?.value || '').replace(/\s+/g, '');
  if (!/^0[35789]\d{8}$/.test(phone)) {
    showToast('Vui lòng nhập số điện thoại 10 số hợp lệ (VD: 0365084726).', 'error');
    return;
  }
  const btn = form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/chatbot/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        topic: msg?.leadCaptureCard?.topic || 'Hỗ trợ kỹ thuật chuyên sâu'
      })
    });
    const data = await res.json();
    if (data.success) {
      if (msg) msg.leadSubmitted = phone;
      chatHistory.push({
        id: `leadok-${Date.now()}`,
        sender: 'bot',
        time: chatTimeNow(),
        reply: `Đã ghi nhận số **${phone}**! Kỹ thuật viên trưởng **HST WATCH** sẽ gọi lại tư vấn trực tiếp cho bạn trong vòng 5–10 phút.`
      });
      saveChatHistory();
      renderChatMessages();
    } else {
      showToast(data.message || 'Không gửi được số điện thoại.', 'error');
      if (btn) btn.disabled = false;
    }
  } catch {
    showToast('Không thể kết nối máy chủ.', 'error');
    if (btn) btn.disabled = false;
  }
}
window.submitChatTechnicianLead = submitChatTechnicianLead;

function copyChatOrderCode(code) {
  navigator.clipboard?.writeText(code).catch(() => {});
  showToast(`Đã sao chép mã đơn hàng ${code}!`, 'success');
}
window.copyChatOrderCode = copyChatOrderCode;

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
  showToast(vote === 'up' ? 'Cảm ơn phản hồi của bạn!' : 'Cảm ơn góp ý! Bạn có thể nhắn để gặp Chuyên viên VIP bất kỳ lúc nào.', 'info');
}
window.voteChatFeedback = voteChatFeedback;

function renderMiniVietQrSvg() {
  return `<svg class="chat-io-vietqr-svg" viewBox="0 0 33 33" xmlns="http://www.w3.org/2000/svg" aria-label="Mã VietQR HST WATCH">
    <rect width="33" height="33" fill="#fff"/>
    <path fill="#0D0D0D" d="M2,2h7v7H2zM3,3v5h5V3zM4,4h3v3H4z M24,2h7v7h-7zM25,3v5h5V3zM26,4h3v3h-3z M2,24h7v7H2zM3,25v5h5v-5zM4,26h3v3H4z M11,2h2v2h-2zM15,2h3v2h-3zM20,2h2v3h-2zM11,6h4v2h-4zM17,5h2v4h-2zM11,10h2v3h-2zM15,11h5v2h-5zM22,11h3v2h-3zM27,11h4v2h-4zM2,11h4v2H2zM8,12h2v4H8zM3,15h3v3H3zM12,15h4v4h-4zM18,15h3v2h-3zM23,15h4v3h-4zM29,15h2v4h-2zM2,20h5v2H2zM10,20h3v3h-3zM15,20h5v2h-5zM22,20h3v4h-3zM27,21h4v2h-4zM11,25h3v2h-3zM16,24h4v3h-4zM12,29h5v2h-5zM19,28h3v3h-3zM24,26h3v5h-3zM29,25h2v6h-2z"/>
  </svg>`;
}

function renderChatMessages() {
  const container = document.getElementById('chatbot-messages');
  if (!container) return;
  const savedProf = getSavedCustomerProfile();

  container.innerHTML = chatHistory.map(msg => {
    if (msg.sender === 'user') {
      const imgHtml = msg.imageDataUrl
        ? `<img src="${escapeHtml(msg.imageDataUrl)}" alt="Ảnh đồng hồ khách gửi" class="chat-user-img-preview">`
        : '';
      return `
        <div class="chat-msg chat-msg-user">
          <div class="chat-bubble">${imgHtml}${escapeHtml(msg.text)}</div>
          <span class="chat-time">${escapeHtml(msg.time || '')}</span>
        </div>
      `;
    }

    if (Array.isArray(msg.products)) {
      msg.products.forEach(p => { chatProductsIndex[p.id] = p; });
    }

    // 1. 3D Studio Injected Context Card
    const ctx3dHtml = msg.studio3DContext
      ? (() => {
          const c = msg.studio3DContext;
          return `
            <div class="chat-3d-ctx-card">
              <div class="chat-3d-ctx-top">
                <img src="${escapeHtml(c.snapshotDataUrl || '/images/hero-swiss-watch.jpg')}" alt="Mô hình 3D đang thử" class="chat-3d-ctx-thumb" onerror="handleImgError(this)">
                <div class="chat-3d-ctx-info">
                  <span class="chat-3d-ctx-tag">✨ CẤU HÌNH STUDIO 3D</span>
                  <div class="chat-3d-ctx-title">${escapeHtml(c.strapName || c.summaryText)}</div>
                  <div class="chat-3d-ctx-meta">${escapeHtml(c.strapColor || '')} • Size ${Number(c.lugWidth || 20)}mm • ${escapeHtml(c.claspLabel || '')}</div>
                  <div class="chat-3d-ctx-price">${formatVND(c.totalPrice || 0)}</div>
                </div>
              </div>
              <button type="button" class="chat-3d-ctx-cta" onclick="start3DContextOrder('${escapeHtml(msg.id)}')">
                🛒 Đặt ngay bộ dây 3D này
              </button>
            </div>
          `;
        })()
      : '';

    // 2. Horizontal Interactive Product Carousel
    const productsHtml = Array.isArray(msg.products) && msg.products.length
      ? `<div class="chat-prod-carousel">${msg.products.map(p => `
          <div class="chat-carousel-card">
            <div class="chat-carousel-media">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onerror="handleImgError(this)">
              ${p.matchScore ? `<span class="chat-carousel-badge">Hợp ${Number(p.matchScore)}%</span>` : (p.badge ? `<span class="chat-carousel-badge">${escapeHtml(p.badge)}</span>` : '')}
              ${p.discountPct > 0 ? `<span class="chat-carousel-disc">-${Number(p.discountPct)}%</span>` : ''}
            </div>
            <div class="chat-carousel-body">
              <div class="chat-carousel-name">${escapeHtml(p.name)}</div>
              <div class="chat-carousel-spec">${escapeHtml(p.specLine || [p.caseSize, p.movement].filter(Boolean).join(' • '))}</div>
              <div class="chat-carousel-price">${formatVND(p.price)}</div>
              <div class="chat-carousel-actions">
                <a href="${escapeHtml(p.href || `/product/${Number(p.id)}`)}" class="chat-card-btn-view">Xem</a>
                <button type="button" class="chat-card-btn-buy" onclick="startChatDirectOrder(${Number(p.id)})">
                  🛒 Đặt mua
                </button>
              </div>
            </div>
          </div>
        `).join('')}</div>`
      : '';

    // 3. Variant Quick-Picker Chips (Step 2 Direct Checkout)
    const variantHtml = msg.variantPrompt && Array.isArray(msg.variantPrompt.options)
      ? `<div class="chat-variant-box">
          <div class="chat-variant-label">${escapeHtml(msg.variantPrompt.label || 'Chọn nhanh tùy chọn:')}</div>
          <div class="chat-variant-chips">
            ${msg.variantPrompt.options.map(opt => `
              <button type="button" class="chat-variant-chip" data-q="${escapeHtml(opt.value)}" onclick="sendChatbotQuick(this.dataset.q)">
                ${escapeHtml(opt.label)}
              </button>
            `).join('')}
          </div>
        </div>`
      : '';

    // 4. Inline Interactive Checkout Card (Step 3 Direct Checkout)
    const checkoutHtml = msg.checkoutCard
      ? (() => {
          const co = msg.checkoutCard;
          const qty = Number(co.qty || 1);
          const lineTotal = Number(co.unitPrice || 0) * qty;
          if (msg.checkoutCompleted) {
            return `
              <div class="chat-inline-order" style="border-color:#16A34A;">
                <div class="chat-io-head" style="background:#166534; color:#FFFFFF;">
                  <span>✓ ĐÃ HOÀN TẤT ĐẶT ĐƠN</span>
                  <span>${formatVND(lineTotal)}</span>
                </div>
                <div class="chat-io-item">
                  <img src="${escapeHtml(co.image)}" alt="${escapeHtml(co.name)}" onerror="handleImgError(this)">
                  <div class="chat-io-item-info">
                    <div class="chat-io-item-name">${escapeHtml(co.name)} × ${qty}</div>
                  </div>
                </div>
              </div>
            `;
          }
          return `
            <div class="chat-inline-order" id="inline-order-${escapeHtml(msg.id)}">
              <div class="chat-io-head">
                <span><i class="fa-solid fa-bag-shopping"></i> PHIẾU ĐẶT HÀNG NHANH</span>
                <span>FREE SHIP</span>
              </div>
              <div class="chat-io-item">
                <img src="${escapeHtml(co.image)}" alt="${escapeHtml(co.name)}" onerror="handleImgError(this)">
                <div class="chat-io-item-info">
                  <div class="chat-io-item-name">${escapeHtml(co.name)}</div>
                  <div class="chat-io-qty-row">
                    <div class="chat-io-stepper">
                      <button type="button" class="chat-io-step-btn" data-io-msg-id="${escapeHtml(msg.id)}" data-io-delta="-1" aria-label="Giảm số lượng">−</button>
                      <span id="io-qty-${escapeHtml(msg.id)}" class="chat-io-qty-val">${qty}</span>
                      <button type="button" class="chat-io-step-btn" data-io-msg-id="${escapeHtml(msg.id)}" data-io-delta="1" aria-label="Tăng số lượng">+</button>
                    </div>
                    <div class="chat-io-total">
                      <strong id="io-total-${escapeHtml(msg.id)}">${formatVND(lineTotal)}</strong>
                      <small>✓ Miễn phí vận chuyển</small>
                    </div>
                  </div>
                </div>
              </div>
              <form class="chat-io-form" onsubmit="submitInlineChatOrder(event, '${escapeHtml(msg.id)}')">
                <div class="chat-io-field">
                  <input type="text" name="ioName" required value="${escapeHtml(savedProf.name)}" placeholder="Họ và tên người nhận *">
                </div>
                <div class="chat-io-field">
                  <input type="tel" name="ioPhone" required value="${escapeHtml(savedProf.phone)}" placeholder="Số điện thoại liên hệ (10 số) *">
                </div>
                <div class="chat-io-field">
                  <input type="text" name="ioAddress" required value="${escapeHtml(savedProf.address)}" placeholder="Địa chỉ nhận hàng chi tiết (Số nhà, Quận, Tỉnh) *">
                </div>
                <div class="chat-io-field">
                  <input type="text" name="ioNote" value="${escapeHtml(savedProf.note)}" placeholder="Ghi chú (VD: Khắc tên, giao giờ hành chính, cắt mắt 16.5cm...)">
                </div>
                <div class="chat-io-pay-group">
                  <label class="chat-io-radio">
                    <input type="radio" name="ioPay" value="cod" checked onchange="toggleInlineOrderPayment('${escapeHtml(msg.id)}', 'cod')">
                    <span><strong>COD — Thanh toán khi nhận hàng</strong> (Được mở hộp kiểm tra trước)</span>
                  </label>
                  <label class="chat-io-radio">
                    <input type="radio" name="ioPay" value="bank" onchange="toggleInlineOrderPayment('${escapeHtml(msg.id)}', 'bank')">
                    <span><strong>Chuyển khoản QR / Thẻ tín dụng</strong> (Hiện mã VietQR tự động)</span>
                  </label>
                </div>
                <div class="chat-io-vietqr" id="io-qr-${escapeHtml(msg.id)}">
                  <div class="chat-io-vietqr-box">
                    ${renderMiniVietQrSvg()}
                    <div>
                      <div style="color:#F5C518; font-weight:800;">VIETQR • TECHCOMBANK</div>
                      <div>STK: <strong class="mono">1903 8868 8888</strong></div>
                      <div>Chủ TK: <strong>HST WATCH VN</strong></div>
                      <div>Số tiền: <strong id="io-qr-amt-${escapeHtml(msg.id)}" style="color:#F5C518;">${formatVND(lineTotal)}</strong></div>
                      <div style="color:#D4D4D8;">ND: <span class="mono">HSTWATCH + SĐT</span></div>
                    </div>
                  </div>
                </div>
                <div class="chat-io-error" id="io-err-${escapeHtml(msg.id)}"></div>
                <button type="submit" class="chat-io-submit">XÁC NHẬN ĐẶT HÀNG NGAY</button>
              </form>
            </div>
          `;
        })()
      : '';

    // 5. Electronic Receipt Card (Step 4 Direct Checkout)
    const eReceiptHtml = msg.eReceipt
      ? (() => {
          const r = msg.eReceipt;
          return `
            <div class="chat-ereceipt-card">
              <div class="chat-ereceipt-head">
                <div>
                  <div style="font-size:10px; color:#86EFAC; font-weight:700; text-transform:uppercase;">Phiếu Xác Nhận Đơn Hàng Điện Tử</div>
                  <div class="chat-ereceipt-code">#${escapeHtml(r.orderId)}</div>
                </div>
                <button type="button" class="chat-ereceipt-copy" data-code="${escapeHtml(r.orderId)}" onclick="copyChatOrderCode(this.dataset.code)">
                  <i class="fa-regular fa-copy"></i> Copy
                </button>
              </div>
              <div class="chat-ereceipt-body">
                <div class="chat-ereceipt-row"><span>Sản phẩm:</span><strong>${escapeHtml(r.itemName)} (×${Number(r.qty || 1)})</strong></div>
                <div class="chat-ereceipt-row"><span>Tổng tiền:</span><strong style="color:#E60000;">${formatVND(r.total)}</strong></div>
                <div class="chat-ereceipt-row"><span>Người nhận:</span><strong>${escapeHtml(r.customerName)} • ${escapeHtml(r.phone)}</strong></div>
                <div class="chat-ereceipt-row"><span>Địa chỉ:</span><strong>${escapeHtml(r.address)}</strong></div>
                <div class="chat-ereceipt-row"><span>Thanh toán:</span><strong>${escapeHtml(r.paymentLabel)}</strong></div>
                <div class="chat-ereceipt-status">
                  ● Đang chờ xác nhận • Chuyên viên VIP sẽ gọi xác nhận trong 5 phút.
                </div>
              </div>
              <div class="chat-ereceipt-actions">
                <a href="/orders?q=${encodeURIComponent(r.orderId)}" class="chat-ereceipt-btn gold">Theo dõi đơn</a>
                <button type="button" class="chat-ereceipt-btn" onclick="toggleChatbot(false)">Tiếp tục mua</button>
                <a href="/zalo" target="_blank" rel="noopener" class="chat-ereceipt-btn">Zalo VIP</a>
              </div>
            </div>
          `;
        })()
      : '';

    // 6. Technician Lead Capture Card (Out-of-scope questions)
    const leadHtml = msg.leadCaptureCard
      ? (msg.leadSubmitted
          ? `<div class="chat-lead-card" style="background:#F0FDF4; border-color:#86EFAC;"><p style="margin:0; color:#166534;">✓ Đã chuyển số <strong>${escapeHtml(msg.leadSubmitted)}</strong> cho Kỹ thuật viên trưởng HST WATCH.</p></div>`
          : `<div class="chat-lead-card">
              <p>${escapeHtml(msg.leadCaptureCard.prompt)}</p>
              <form class="chat-lead-row" onsubmit="submitChatTechnicianLead(event, '${escapeHtml(msg.id)}')">
                <input type="tel" name="leadPhone" required value="${escapeHtml(savedProf.phone)}" placeholder="Nhập SĐT (VD: 0365084726)">
                <button type="submit">Gọi lại ngay</button>
              </form>
            </div>`)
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
                <strong style="color:#E60000;">${formatVND(msg.orderCard.total)}</strong>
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

    const feedbackHtml = msg.id && msg.id !== 'welcome' && !msg.checkoutCard && !msg.eReceipt
      ? `<div class="chat-feedback-row">
          <span>Hữu ích?</span>
          <button type="button" class="chat-fb-btn ${msg.feedback === 'up' ? 'voted' : ''}" onclick="voteChatFeedback('${escapeHtml(msg.id)}','up')" aria-label="Hữu ích"><i class="fa-regular fa-thumbs-up"></i></button>
          <button type="button" class="chat-fb-btn ${msg.feedback === 'down' ? 'voted' : ''}" onclick="voteChatFeedback('${escapeHtml(msg.id)}','down')" aria-label="Chưa hữu ích"><i class="fa-regular fa-thumbs-down"></i></button>
        </div>`
      : '';

    return `
      <div class="chat-msg chat-msg-bot">
        <div class="chat-bubble">
          <div style="white-space:pre-line;">${formatChatMarkdown(msg.reply)}</div>
          ${ctx3dHtml}
          ${productsHtml}
          ${variantHtml}
          ${checkoutHtml}
          ${eReceiptHtml}
          ${leadHtml}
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
    renderQuickChips();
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

function openProductAIConsult(product) {
  if (!product || !product.id) {
    toggleChatbot(true);
    return;
  }
  activePageWatchContext = product;
  chatProductsIndex[product.id] = product;
  toggleChatbot(true);
  const specLine = [product.specs?.caseSize, product.specs?.movement, product.specs?.waterResist].filter(Boolean).join(' • ');
  chatHistory.push({
    id: `pctx-${Date.now()}`,
    sender: 'bot',
    time: chatTimeNow(),
    reply: `Bạn đang quan tâm đến **${product.name}** (${formatVND(product.price)}). Bạn muốn mình tư vấn size cổ tay, tính trả góp 0%, phối dây da 3D hay **đặt mua ngay mẫu này** trong khung chat?`,
    products: [{
      id: product.id,
      sku: product.sku || '',
      name: product.name,
      brand: product.brand || 'HST WATCH',
      badge: product.badge || '',
      discountPct: product.originalPrice > product.price ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100) : 0,
      price: product.price,
      image: product.image,
      specLine,
      itemType: 'watch',
      href: `/product/${product.id}`
    }]
  });
  saveChatHistory();
  renderQuickChips([
    { label: '🛒 Đặt mua mẫu này ngay', query: `Đặt mua ${product.name}` },
    { label: '💳 Tính trả góp 0%', query: `Tính trả góp 0% ${product.name}` },
    { label: '📏 Tư vấn size cổ tay', query: 'Tư vấn size cổ tay' },
    { label: '🧵 Phối dây da 3D', query: 'Tư vấn thay dây đồng hồ 3D' }
  ]);
  renderChatMessages();
}
window.openProductAIConsult = openProductAIConsult;

function open3DStrapAIConsult(config3D) {
  toggleChatbot(true);
  renderQuickChips(STUDIO3D_QUICK_CHIPS);
  const lug = Number(config3D?.lugWidth || 20);
  const isButterfly = config3D?.claspType === 'butterfly';
  const advice = `Mình đã nhận ngay mẫu dây 3D bạn đang phối cho **${config3D?.watchLabel || 'đồng hồ của bạn'}**!\n• Hãy kiểm tra đúng khoảng cách giữa 2 càng vỏ là **${lug}mm** để chốt thông minh Quick-release lắp khớp trong 30 giây.\n• ${isButterfly ? 'Khóa bướm chống gập thép 316L bạn chọn sẽ giúp giữ form dây da bền gấp 3 lần và tháo đeo cực sang!' : 'Gợi ý VIP: Nâng cấp thêm Khóa bướm chống gập (+650.000đ) giúp bảo vệ dây da không bị gãy nếp và bền gấp 3 lần.'}\n\nBạn có thể bấm nút vàng bên dưới để chốt đơn ngay trong khung chat!`;
  chatHistory.push({
    id: `s3d-${Date.now()}`,
    sender: 'bot',
    time: chatTimeNow(),
    reply: advice,
    studio3DContext: config3D
  });
  saveChatHistory();
  renderChatMessages();
}
window.open3DStrapAIConsult = open3DStrapAIConsult;

async function resetChatbot() {
  localStorage.removeItem(CHATBOT_STORAGE_KEY);
  localStorage.removeItem(CHATBOT_DRAFT_KEY);
  try { await fetch('/api/chatbot/reset', { method: 'POST' }); } catch {}
  loadChatHistory();
  renderChatMessages();
}
window.resetChatbot = resetChatbot;

function handleChatbotImageUpload(event) {
  const input = event.target;
  const file = input?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(60, Math.round((img.width || 200) * scale));
      c.height = Math.max(60, Math.round((img.height || 200) * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const compactUrl = c.toDataURL('image/jpeg', 0.78);
      if (input) input.value = '';
      sendChatbotMessage('Nhờ AI nhận diện mẫu đồng hồ này và gợi ý dây phù hợp', {
        attachedImageName: file.name,
        imageDataUrl: compactUrl
      });
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}
window.handleChatbotImageUpload = handleChatbotImageUpload;

async function sendChatbotMessage(text, attachment = null) {
  const clean = String(text || '').trim();
  if (!clean && !attachment) return;

  chatHistory.push({
    id: `u-${Date.now()}`,
    sender: 'user',
    text: clean || 'Gửi ảnh đồng hồ nhờ tư vấn',
    imageDataUrl: attachment?.imageDataUrl || '',
    time: chatTimeNow()
  });
  saveChatHistory();
  renderChatMessages();

  const container = document.getElementById('chatbot-messages');
  const typing = document.createElement('div');
  typing.className = 'chat-msg chat-msg-bot';
  typing.innerHTML = '<div class="chat-bubble text-muted"><i class="fa-solid fa-ellipsis fa-fade"></i> Trợ lý VIP HST WATCH đang tra cứu dữ liệu...</div>';
  container?.appendChild(typing);
  if (container) container.scrollTop = container.scrollHeight;

  try {
    const context = getLivePageContext(attachment?.attachedImageName ? { attachedImageName: attachment.attachedImageName } : {});
    const res = await fetch('/api/chatbot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: clean, context })
    });
    const data = await res.json();
    typing.remove();
    if (!data.success) {
      chatHistory.push({ id: `b-${Date.now()}`, sender: 'bot', time: chatTimeNow(), reply: data.message || 'Xin lỗi, mình chưa xử lý được yêu cầu này.' });
    } else {
      chatHistory.push({
        id: `b-${Date.now()}`,
        sender: 'bot',
        time: chatTimeNow(),
        reply: data.reply,
        products: data.products || [],
        variantPrompt: data.variantPrompt || null,
        checkoutCard: data.checkoutCard || null,
        leadCaptureCard: data.leadCaptureCard || null,
        comparison: data.comparison || null,
        orderCard: data.orderCard || null,
        promos: data.promos || [],
        actions: data.actions || [],
        links: data.links || []
      });
      if (Array.isArray(data.suggestions) && data.suggestions.length) {
        renderQuickChips(data.suggestions);
      }
    }
    saveChatHistory();
    renderChatMessages();
  } catch {
    typing.remove();
    chatHistory.push({ id: `b-${Date.now()}`, sender: 'bot', time: chatTimeNow(), reply: 'Không thể kết nối máy chủ tư vấn lúc này. Vui lòng gọi Hotline 1800 6005 / 1900 6868.' });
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
