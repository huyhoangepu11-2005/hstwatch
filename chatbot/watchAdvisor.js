// ========================
// HOROLOGY CONCIERGE CHATBOT ENGINE
// - Tài nguyên kiến thức đồng hồ chuyên sâu (chatbot/knowledgeBase.json)
// - Nhớ ngữ cảnh hội thoại đa lượt (Multi-turn Session Context)
// - Tính toán size mặt theo chu vi cổ tay (cm -> mm + mẫu sẵn kho)
// - So sánh trực tiếp 2 mẫu đồng hồ ngay trong khung chat
// - Chế độ Tư vấn chọn mẫu 3 bước tương tác (Guided Watch Wizard)
// - Tính trả góp 0% tức thì, tra cứu đơn hàng ORD-xxxxxx & mã giảm giá
// ========================

const fs = require('fs');
const path = require('path');

const KB_PATH = path.join(__dirname, 'knowledgeBase.json');
const KB = JSON.parse(fs.readFileSync(KB_PATH, 'utf8'));

// Lưu ngữ cảnh hội thoại theo từng người dùng/phiên (TTL 30 phút)
const conversationContexts = new Map();
const CONTEXT_TTL_MS = 30 * 60 * 1000;

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function getContext(sessionKey) {
  const now = Date.now();
  const existing = conversationContexts.get(sessionKey);
  if (existing && now - existing.updatedAt < CONTEXT_TTL_MS) {
    existing.updatedAt = now;
    return existing;
  }
  const fresh = {
    updatedAt: now,
    lastProducts: [],
    lastBudget: null,
    lastBrand: null,
    wizard: null // { step: 1|2|3, budget: null, style: null, wristCm: null }
  };
  conversationContexts.set(sessionKey, fresh);
  return fresh;
}

function resetContext(sessionKey) {
  conversationContexts.delete(sessionKey);
}

function parseCaseSizeMm(specStr) {
  const m = String(specStr || '').match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : 40;
}

function parseWaterMeters(specStr) {
  const m = String(specStr || '').match(/(\d+)\s*m/i);
  return m ? parseInt(m[1], 10) : 30;
}

function toChatProductCard(p) {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    brand: p.brand,
    category: p.category,
    price: p.price,
    originalPrice: p.originalPrice,
    stock: p.stock,
    rating: p.rating,
    image: p.image,
    caseSize: p.specs?.caseSize || '',
    waterResist: p.specs?.waterResist || '',
    movement: p.specs?.movement || '',
    powerReserve: p.specs?.powerReserve || ''
  };
}

function scoreProductForNeeds(p, { budgetRange, style, wristCm }) {
  let score = 50;
  // Budget score
  if (budgetRange === 'under10' && p.price <= 10500000) score += 25;
  else if (budgetRange === '10to25' && p.price >= 9500000 && p.price <= 26000000) score += 25;
  else if (budgetRange === '25to70' && p.price >= 24000000 && p.price <= 75000000) score += 25;
  else if (budgetRange === 'over70' && p.price >= 55000000) score += 25;
  else score -= 18;

  // Style score
  const cat = stripAccents(p.category);
  const name = stripAccents(p.name);
  if (style === 'office' && (cat.includes('dress') || cat.includes('co tu dong') || name.includes('slim'))) score += 20;
  if (style === 'sport' && (cat.includes('the thao') || parseWaterMeters(p.specs?.waterResist) >= 100)) score += 20;
  if (style === 'collector' && (cat.includes('len cot') || p.price >= 24000000 || name.includes('skeleton') || name.includes('moon'))) score += 20;

  // Wrist size score
  if (wristCm) {
    const mm = parseCaseSizeMm(p.specs?.caseSize);
    const guide = KB.wristSizeGuide.find(g => wristCm >= g.minCm && wristCm < g.maxCm) || KB.wristSizeGuide[1];
    if (mm >= guide.recommendedMm[0] && mm <= guide.recommendedMm[1]) score += 15;
    else if (Math.abs(mm - (guide.recommendedMm[0] + guide.recommendedMm[1]) / 2) <= 2.5) score += 6;
    else score -= 8;
  }

  if (p.stock > 0) score += 5;
  return Math.max(10, Math.min(99, score));
}

function handleWizardStep(rawMessage, norm, ctx, products) {
  const w = ctx.wizard;
  if (!w) return null;

  if (/huy|thoat|dung lai|bo qua/.test(norm)) {
    ctx.wizard = null;
    return {
      reply: 'Mình đã thoát chế độ chọn mẫu theo nhu cầu. Bạn cứ hỏi bất kỳ điều gì về đồng hồ nhé!',
      suggestions: ['Gợi ý đồng hồ bán chạy', 'Tư vấn size cổ tay', 'So sánh Seiko và Tissot']
    };
  }

  if (w.step === 1) {
    if (/duoi 10|10 trieu|duoi10/.test(norm)) w.budget = 'under10';
    else if (/10.*25|15|20/.test(norm)) w.budget = '10to25';
    else if (/25.*70|30|50|60/.test(norm)) w.budget = '25to70';
    else if (/tren 70|cao cap|100|khong gioi han/.test(norm)) w.budget = 'over70';
    else {
      return {
        reply: 'Bước 1/3: Bạn dự kiến ngân sách trong khoảng nào để mình lọc chuẩn nhất?',
        suggestions: ['Dưới 10 triệu', 'Từ 10 - 25 triệu', 'Từ 25 - 70 triệu', 'Trên 70 triệu', 'Hủy chọn mẫu']
      };
    }
    w.step = 2;
    return {
      reply: 'Tuyệt vời! Bước 2/3: Bạn thường đeo đồng hồ trong dịp nào là chính?',
      suggestions: ['Công sở / Mặc Vest', 'Thể thao / Đi bơi', 'Sưu tầm / Lộ cơ cao cấp', 'Hủy chọn mẫu']
    };
  }

  if (w.step === 2) {
    if (/cong so|vest|di lam|dress|thanh lich/.test(norm)) w.style = 'office';
    else if (/the thao|boi|lan|nang dong|sport/.test(norm)) w.style = 'sport';
    else if (/suu tam|lo co|cao cap|qua tang/.test(norm)) w.style = 'collector';
    else {
      return {
        reply: 'Bước 2/3: Bạn ưu tiên phong cách nào nhất?',
        suggestions: ['Công sở / Mặc Vest', 'Thể thao / Đi bơi', 'Sưu tầm / Lộ cơ cao cấp', 'Hủy chọn mẫu']
      };
    }
    w.step = 3;
    return {
      reply: 'Bước cuối (3/3): Chu vi cổ tay của bạn khoảng bao nhiêu cm? (hoặc chọn nhanh nhóm bên dưới)',
      suggestions: ['Cổ tay 15 cm (Nhỏ)', 'Cổ tay 16.5 cm (Trung bình)', 'Cổ tay 18 cm (Lớn)', 'Cổ tay 20 cm (Rất lớn)']
    };
  }

  if (w.step === 3) {
    const cmMatch = norm.match(/(\d+(?:[.,]\d+)?)/);
    let wristCm = 16.5;
    if (cmMatch) wristCm = parseFloat(cmMatch[1].replace(',', '.'));
    else if (/nho/.test(norm)) wristCm = 15;
    else if (/rat lon/.test(norm)) wristCm = 20;
    else if (/lon/.test(norm)) wristCm = 18;

    w.wristCm = wristCm;
    const ranked = products
      .map(p => ({ p, matchScore: scoreProductForNeeds(p, { budgetRange: w.budget, style: w.style, wristCm }) }))
      .sort((a, b) => b.matchScore - a.matchScore || (b.p.sold || 0) - (a.p.sold || 0))
      .slice(0, 3);

    ctx.lastProducts = ranked.map(r => r.p);
    ctx.wizard = null;

    const guide = KB.wristSizeGuide.find(g => wristCm >= g.minCm && wristCm < g.maxCm) || KB.wristSizeGuide[1];
    return {
      reply: `Dựa trên ngân sách, phong cách và cổ tay ${wristCm} cm (đề xuất mặt ${guide.recommendedMm[0]}–${guide.recommendedMm[1]} mm), đây là Top 3 mẫu đồng hồ phù hợp nhất cho bạn:`,
      products: ranked.map(r => ({ ...toChatProductCard(r.p), matchScore: r.matchScore })),
      suggestions: ['Tính trả góp 0% mẫu đầu tiên', 'So sánh 2 mẫu đầu tiên', 'Mã giảm giá hiện có', 'Đặt lịch lên tay showroom']
    };
  }

  return null;
}

function findMentionedProducts(norm, products) {
  const found = [];
  for (const p of products) {
    const pName = stripAccents(p.name);
    const pBrand = stripAccents(p.brand);
    const pSku = stripAccents(p.sku);
    const words = pName.split(/\s+/).filter(w => w.length >= 4);
    const wordHits = words.filter(w => norm.includes(w)).length;

    if (
      (pSku && norm.includes(pSku)) ||
      wordHits >= 2 ||
      (pBrand.length >= 4 && norm.includes(pBrand))
    ) {
      found.push({ p, priority: (pSku && norm.includes(pSku)) ? 10 : wordHits * 3 + (norm.includes(pBrand) ? 2 : 0) });
    }
  }
  found.sort((a, b) => b.priority - a.priority);
  // Deduplicate by brand when user says "so sánh Seiko và Tissot"
  const result = [];
  for (const item of found) {
    if (!result.some(x => x.id === item.p.id)) {
      result.push(item.p);
    }
  }
  return result;
}

function answerChatbotQuery(rawMessage, db, sessionKey = 'anonymous') {
  const text = String(rawMessage || '').trim();
  const norm = stripAccents(text);
  const products = db.getAll({});
  const ctx = getContext(sessionKey);

  // 0. Nếu đang ở giữa luồng Guided Watch Wizard
  if (ctx.wizard) {
    const wizardRes = handleWizardStep(text, norm, ctx, products);
    if (wizardRes) return wizardRes;
  }

  // 1. Kích hoạt chế độ Tư vấn chọn mẫu 3 bước tương tác
  if (/tim dong ho theo nhu cau|chon dong ho phu hop|tu van chon mau|bat dau tu van|wizard/.test(norm)) {
    ctx.wizard = { step: 1, budget: null, style: null, wristCm: null };
    return {
      reply: 'Rất sẵn lòng! Mình sẽ giúp bạn chọn ra 3 mẫu chuẩn xác nhất qua 3 câu hỏi nhanh.\n\nBước 1/3: Ngân sách dự kiến của bạn là bao nhiêu?',
      suggestions: ['Dưới 10 triệu', 'Từ 10 - 25 triệu', 'Từ 25 - 70 triệu', 'Trên 70 triệu']
    };
  }

  // 2. Tra cứu đơn hàng trực tiếp (ORD-xxxxxx) kèm timeline trực quan
  const ordMatch = text.match(/ORD-\d{6}/i);
  if (ordMatch) {
    const order = db.getOrderById(ordMatch[0]);
    if (order) {
      return {
        reply: `Mình đã tìm thấy đơn hàng ${order.orderId} của quý khách ${order.customer.name}. Trạng thái hiện tại: "${db.STATUS_LABELS[order.status] || order.status}".`,
        orderCard: {
          orderId: order.orderId,
          customerName: order.customer.name,
          status: order.status,
          statusLabel: db.STATUS_LABELS[order.status] || order.status,
          total: order.total,
          itemCount: order.items.reduce((s, i) => s + i.qty, 0),
          createdAt: order.createdAt
        },
        links: [{ label: `Mở chi tiết đơn ${order.orderId}`, href: `/orders?q=${encodeURIComponent(order.orderId)}` }],
        suggestions: ['Gửi yêu cầu hỗ trợ đơn này', 'Mã giảm giá hiện có', 'Gợi ý đồng hồ bán chạy']
      };
    }
    return {
      reply: `Mình không tìm thấy mã đơn ${ordMatch[0].toUpperCase()} trong hệ thống. Bạn hãy kiểm tra lại 6 chữ số hoặc tra cứu bằng số điện thoại tại trang Tra cứu đơn hàng nhé.`,
      links: [{ label: 'Mở trang Tra cứu đơn hàng', href: '/orders' }],
      suggestions: ['ORD-842190', 'ORD-519304']
    };
  }

  // 3. So sánh trực tiếp 2 mẫu đồng hồ ngay trong chat
  if (/so sanh|compare|khac nhau|nen chon/.test(norm)) {
    let pair = [];
    if (/2 mau dau|hai mau dau|hai chiec nay/.test(norm) && ctx.lastProducts.length >= 2) {
      pair = ctx.lastProducts.slice(0, 2);
    } else {
      const mentioned = findMentionedProducts(norm, products);
      // Ưu tiên 2 thương hiệu khác nhau nếu có
      if (mentioned.length >= 2) {
        const first = mentioned[0];
        const diffBrand = mentioned.find(p => p.brand !== first.brand) || mentioned[1];
        pair = [first, diffBrand];
      }
    }

    if (pair.length >= 2) {
      const [a, b] = pair;
      ctx.lastProducts = [a, b];
      return {
        reply: `Bảng so sánh nhanh giữa ${a.name} và ${b.name}:`,
        comparison: {
          left: toChatProductCard(a),
          right: toChatProductCard(b),
          rows: [
            { label: 'Giá bán', left: `${a.price.toLocaleString('vi-VN')} ₫`, right: `${b.price.toLocaleString('vi-VN')} ₫` },
            { label: 'Bộ máy', left: a.specs?.movement || '-', right: b.specs?.movement || '-' },
            { label: 'Size mặt', left: a.specs?.caseSize || '-', right: b.specs?.caseSize || '-' },
            { label: 'Mặt kính', left: a.specs?.glass || '-', right: b.specs?.glass || '-' },
            { label: 'Kháng nước', left: a.specs?.waterResist || '-', right: b.specs?.waterResist || '-' },
            { label: 'Trữ cót', left: a.specs?.powerReserve || '-', right: b.specs?.powerReserve || '-' },
            { label: 'Xuất xứ', left: a.specs?.origin || '-', right: b.specs?.origin || '-' }
          ]
        },
        suggestions: [`Tính trả góp ${a.brand}`, 'Mã giảm giá hiện có', 'Tìm đồng hồ theo nhu cầu']
      };
    }
    return {
      reply: 'Bạn hãy nêu tên 2 mẫu hoặc 2 thương hiệu muốn so sánh nhé! Ví dụ: "So sánh Seiko và Tissot" hoặc "So sánh Orient Star và Frederique Constant".',
      suggestions: ['So sánh Seiko và Tissot', 'So sánh Seiko Prospex và Casio G-Shock', 'So sánh Longines và Omega']
    };
  }

  // 4. Tính size đồng hồ theo chu vi cổ tay (cm)
  const wristMatch = norm.match(/(?:co tay|tay)\s*(?:minh|toi|em|anh|khoang|tam)?\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?/);
  if (wristMatch || /size co tay|chon size|size mat|duong kinh/.test(norm)) {
    if (wristMatch) {
      const cm = parseFloat(wristMatch[1].replace(',', '.'));
      if (cm >= 12 && cm <= 25) {
        const guide = KB.wristSizeGuide.find(g => cm >= g.minCm && cm < g.maxCm) || KB.wristSizeGuide[1];
        const matching = products
          .filter(p => {
            const mm = parseCaseSizeMm(p.specs?.caseSize);
            return mm >= guide.recommendedMm[0] && mm <= guide.recommendedMm[1];
          })
          .sort((a, b) => (b.sold || 0) - (a.sold || 0))
          .slice(0, 3);
        ctx.lastProducts = matching;
        return {
          reply: `Với chu vi cổ tay ${cm} cm (${guide.label}):\n• Đường kính mặt lý tưởng: ${guide.recommendedMm[0]} mm – ${guide.recommendedMm[1]} mm.\n• Gợi ý chuyên gia: ${guide.advice}\n\nCác mẫu sẵn kho đeo cực kỳ vừa vặn cho cổ tay ${cm} cm:`,
          products: matching.map(toChatProductCard),
          suggestions: ['So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên', 'Đặt lịch lên tay showroom']
        };
      }
    }
    const summary = KB.wristSizeGuide
      .map(g => `• ${g.label}: Đề xuất mặt ${g.recommendedMm[0]}–${g.recommendedMm[1]} mm`)
      .join('\n');
    return {
      reply: `Bảng quy đổi chu vi cổ tay chuẩn Horology:\n${summary}\n\nBạn cứ nhắn số đo cổ tay (VD: "cổ tay 16.5 cm") để mình lọc ngay các mẫu vừa tay nhất nhé!`,
      suggestions: ['Cổ tay 15.5 cm', 'Cổ tay 16.5 cm', 'Cổ tay 18 cm']
    };
  }

  // 5. Tính trả góp 0% cụ thể (dựa theo ngữ cảnh mẫu vừa xem hoặc mẫu khách hỏi)
  if (/tra gop|gop hang thang|gop 0%|bao nhieu thang/.test(norm)) {
    const monthsMatch = norm.match(/(\d+)\s*thang/);
    const months = [3, 6, 9, 12].includes(Number(monthsMatch?.[1])) ? Number(monthsMatch[1]) : 6;
    const mentioned = findMentionedProducts(norm, products);
    const target = mentioned[0] || ctx.lastProducts[0] || null;
    if (target) {
      const perMonth = Math.round(target.price / months);
      return {
        reply: `Gói Trả Góp 0% lãi suất cho ${target.name} (${target.price.toLocaleString('vi-VN')} ₫):\n• Kỳ hạn 3 tháng: ${Math.round(target.price / 3).toLocaleString('vi-VN')} ₫ / tháng\n• Kỳ hạn 6 tháng: ${Math.round(target.price / 6).toLocaleString('vi-VN')} ₫ / tháng\n• Kỳ hạn 12 tháng: ${Math.round(target.price / 12).toLocaleString('vi-VN')} ₫ / tháng\n(Với kỳ hạn ${months} tháng bạn quan tâm: khoảng ${perMonth.toLocaleString('vi-VN')} ₫/tháng qua thẻ tín dụng Techcombank, Vietcombank, VPBank, Sacombank, HSBC — không phí ẩn).`,
        products: [toChatProductCard(target)],
        suggestions: ['Mã giảm giá hiện có', 'Chính sách bảo hành 5 năm', 'Đặt lịch lên tay showroom']
      };
    }
    return {
      reply: 'CHRONO LUXE hỗ trợ Trả Góp 0% lãi suất kỳ hạn 3, 6, 9 hoặc 12 tháng qua thẻ tín dụng (Techcombank, Vietcombank, VPBank, Sacombank, HSBC). Bạn muốn mình tính số tiền góp hàng tháng cho mẫu nào?',
      suggestions: ['Tính trả góp Tissot Le Locle', 'Tính trả góp Seiko Presage', 'Tìm đồng hồ theo nhu cầu']
    };
  }

  // 6. Ngữ cảnh follow-up: lọc tiếp trên danh sách sản phẩm vừa gợi ý (VD: "mẫu nào đi bơi được?", "mẫu nào rẻ nhất?")
  if (ctx.lastProducts.length > 0 && /mau nao|chiec nao|cai nao/.test(norm)) {
    if (/boi|lan|chong nuoc|khang nuoc/.test(norm)) {
      const bestWater = [...ctx.lastProducts].sort((a, b) => parseWaterMeters(b.specs?.waterResist) - parseWaterMeters(a.specs?.waterResist))[0];
      const meters = parseWaterMeters(bestWater.specs?.waterResist);
      return {
        reply: meters >= 100
          ? `Trong các mẫu vừa xem, ${bestWater.name} kháng nước tốt nhất (${bestWater.specs.waterResist}) — đeo đi bơi hoàn toàn yên tâm!`
          : `Trong các mẫu vừa xem, mức kháng nước cao nhất là ${bestWater.name} (${bestWater.specs.waterResist}), chỉ phù hợp rửa tay/đi mưa. Nếu cần đi bơi, bạn nên xem dòng 200m chuyên dụng bên dưới:`,
        products: meters >= 100
          ? [toChatProductCard(bestWater)]
          : products.filter(p => parseWaterMeters(p.specs?.waterResist) >= 100).slice(0, 2).map(toChatProductCard),
        suggestions: ['Chuẩn kháng nước ATM là gì?', 'So sánh 2 mẫu đầu tiên']
      };
    }
    if (/re nhat|gia thap|tiet kiem/.test(norm)) {
      const cheapest = [...ctx.lastProducts].sort((a, b) => a.price - b.price)[0];
      return {
        reply: `Mẫu có mức giá tốt nhất trong danh sách vừa xem là ${cheapest.name} (${cheapest.price.toLocaleString('vi-VN')} ₫).`,
        products: [toChatProductCard(cheapest)],
        suggestions: ['Mã giảm giá hiện có', 'Tính trả góp 0%']
      };
    }
  }

  // 7. Hỏi mã giảm giá / voucher
  if (/ma giam|voucher|khuyen mai|uu dai|promo|giam gia/.test(norm)) {
    const promos = Object.values(db.PROMO_CODES);
    return {
      reply: `Hiện CHRONO LUXE đang áp dụng ${promos.length} mã ưu đãi chính hãng (bấm vào mã để sao chép nhanh):`,
      promos: promos.map(p => ({ code: p.code, description: p.description })),
      suggestions: ['Tìm đồng hồ theo nhu cầu', 'Gợi ý đồng hồ bán chạy', 'Trả góp 0%']
    };
  }

  // 8. Hỏi về đặt lịch showroom / liên hệ / gặp nhân viên thật
  if (/dat lich|len tay|showroom|boutique|dia chi|hotline|lien he|gap nhan vien|tu van vien|ho tro/.test(norm)) {
    const bList = KB.store.boutiques.map(b => `• ${b.city}: ${b.address}`).join('\n');
    return {
      reply: `Quý khách có thể liên hệ trực tiếp chuyên gia CHRONO LUXE:\n• Hotline VIP: ${KB.store.hotline} (${KB.store.hours})\n• Email: ${KB.store.email}\n${bList}\nBạn cũng có thể mở ngay form Đặt lịch lên tay VIP hoặc Trung tâm Hỗ trợ bên dưới:`,
      actions: [
        { type: 'openConsult', label: 'Đặt lịch xem tại Boutique' }
      ],
      links: [
        { label: 'Mở Trung tâm Hỗ trợ & Gửi phiếu', href: '/support' }
      ],
      suggestions: ['Chính sách bảo hành 5 năm', 'Tìm đồng hồ theo nhu cầu']
    };
  }

  // 9. Hỏi bảo hành / đổi trả
  if (/bao hanh|doi tra|doi moi/.test(norm)) {
    return {
      reply: `Chính sách hậu mãi chuẩn Thụy Sĩ tại ${KB.store.name}:\n${KB.store.warranty}`,
      links: [{ label: 'Gửi yêu cầu bảo hành / lau dầu', href: '/support' }],
      suggestions: ['Cách bảo dưỡng đồng hồ cơ', 'Địa chỉ Boutique', 'Gợi ý đồng hồ bán chạy']
    };
  }

  // 10. Hỏi vận chuyển / thanh toán / COD / VietQR
  if (/giao hang|van chuyen|ship|thanh toan|vietqr|chuyen khoan|cod/.test(norm)) {
    return {
      reply: 'CHRONO LUXE hỗ trợ 3 hình thức thanh toán & giao nhận:\n• Thanh toán: COD đồng kiểm nguyên hộp & thẻ hãng, Chuyển khoản VietQR 24/7 (ưu tiên kiểm định), hoặc Trả góp 0% 3–12 tháng.\n• Vận chuyển: Miễn phí giao bảo hiểm toàn quốc đơn từ 5.000.000 ₫ (1–3 ngày), Giao hỏa tốc 2h nội thành HN/TP.HCM (+100.000 ₫), hoặc nhận trực tiếp tại Boutique.',
      suggestions: ['Mã giảm giá hiện có', 'Tra cứu đơn ORD-842190', 'Gợi ý đồng hồ bán chạy']
    };
  }

  // 11. Kiến thức chuyên môn đồng hồ từ Knowledge Base (knowledgeBase.json)
  for (const topic of KB.topics) {
    if (topic.keywords.some(kw => norm.includes(kw))) {
      // Nếu hỏi về đồng hồ lặn/bơi 200m -> đính kèm luôn sản phẩm phù hợp
      let bonusProducts = [];
      if (topic.id === 'water_resistance' && /goi y|mau|boi|lan|200m/.test(norm)) {
        bonusProducts = products.filter(p => parseWaterMeters(p.specs?.waterResist) >= 100).slice(0, 3).map(toChatProductCard);
      } else if (topic.id === 'glass_materials' && /sapphire/.test(norm) && /duoi|goi y|mau/.test(norm)) {
        bonusProducts = products.filter(p => stripAccents(p.specs?.glass).includes('sapphire') && p.price <= 20000000).slice(0, 3).map(toChatProductCard);
      } else if (topic.id === 'movements' && /eco|sieu mong/.test(norm)) {
        bonusProducts = products.filter(p => stripAccents(p.specs?.movement).includes('eco')).slice(0, 2).map(toChatProductCard);
      }
      if (bonusProducts.length) ctx.lastProducts = products.filter(p => bonusProducts.some(b => b.id === p.id));
      return {
        reply: `${topic.title}:\n${topic.answer}`,
        products: bonusProducts,
        suggestions: topic.suggestions || ['Tìm đồng hồ theo nhu cầu', 'Tư vấn size cổ tay']
      };
    }
  }

  // 12. Gợi ý theo ngân sách (dưới X triệu / trên X triệu / từ X đến Y triệu / tầm X triệu)
  const rangeMatch = norm.match(/(?:tu|khoang)\s*(\d+)\s*(?:den|-|toi)\s*(\d+)/);
  const underMatch = norm.match(/duoi\s*(\d+)/);
  const overMatch = norm.match(/tren\s*(\d+)/);
  const aroundMatch = norm.match(/(?:tam|khoang)\s*(\d+)/);

  if (rangeMatch || underMatch || overMatch || aroundMatch) {
    let matched = products;
    let label = '';
    if (rangeMatch) {
      const min = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2])) * 1000000;
      const max = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2])) * 1000000;
      matched = products.filter(p => p.price >= min && p.price <= max).sort((a, b) => b.rating - a.rating);
      label = `từ ${rangeMatch[1]} đến ${rangeMatch[2]} triệu`;
    } else if (underMatch) {
      const max = Number(underMatch[1]) * 1000000;
      matched = products.filter(p => p.price <= max).sort((a, b) => b.rating - a.rating);
      label = `dưới ${underMatch[1]} triệu`;
    } else if (overMatch) {
      const min = Number(overMatch[1]) * 1000000;
      matched = products.filter(p => p.price >= min).sort((a, b) => a.price - b.price);
      label = `trên ${overMatch[1]} triệu`;
    } else if (aroundMatch) {
      const target = Number(aroundMatch[1]) * 1000000;
      matched = products
        .filter(p => Math.abs(p.price - target) <= 6000000)
        .sort((a, b) => Math.abs(a.price - target) - Math.abs(b.price - target));
      label = `tầm ${aroundMatch[1]} triệu`;
    }
    ctx.lastBudget = label;
    if (matched.length > 0) {
      const top = matched.slice(0, 3);
      ctx.lastProducts = top;
      return {
        reply: `Mình tìm thấy ${matched.length} mẫu đồng hồ chính hãng phù hợp ngân sách ${label}. Bạn có thể nhấn "+ Giỏ" trực tiếp hoặc hỏi so sánh 2 mẫu:`,
        products: top.map(toChatProductCard),
        suggestions: ['So sánh 2 mẫu đầu tiên', 'Mẫu nào đi bơi được?', 'Tính trả góp 0% mẫu đầu tiên', 'Mã giảm giá hiện có']
      };
    }
    return {
      reply: `Hiện danh mục của shop có giá từ 3,2 triệu đến 168 triệu nên chưa có mẫu khớp đúng mức ${label}. Bạn thử chế độ Tư vấn chọn mẫu 3 bước để mình lọc sát nhất nhé!`,
      suggestions: ['Tìm đồng hồ theo nhu cầu', 'Đồng hồ dưới 15 triệu', 'Gợi ý đồng hồ bán chạy']
    };
  }

  // 13. Tra cứu đơn hàng chung
  if (/don hang|van don|tra cuu|theo doi/.test(norm)) {
    return {
      reply: 'Bạn chỉ cần gõ trực tiếp mã đơn dạng ORD-xxxxxx ngay tại khung chat này (VD: ORD-842190) để xem tiến độ kiểm định & giao hàng tức thì!',
      links: [{ label: 'Mở trang Tra cứu đơn hàng', href: '/orders' }],
      suggestions: ['ORD-842190', 'ORD-519304']
    };
  }

  // 14. Bán chạy / nổi bật / trữ cót 80h / tồn kho
  if (/80 gio|tru cot lau|powermatic/.test(norm)) {
    const longPower = products.filter(p => /80/.test(p.specs?.powerReserve || ''));
    ctx.lastProducts = longPower;
    return {
      reply: `Các cỗ máy trữ cót lên đến 80 giờ (thứ 6 tháo ra, sáng thứ 2 đeo lại vẫn chạy đúng giờ) tại CHRONO LUXE:`,
      products: longPower.map(toChatProductCard),
      suggestions: ['So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên']
    };
  }

  if (/ban chay|noi bat|goi y|hot|tot nhat/.test(norm)) {
    const top = [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 3);
    ctx.lastProducts = top;
    return {
      reply: 'Top 3 cỗ máy thời gian được giới mộ điệu chọn mua nhiều nhất tại CHRONO LUXE:',
      products: top.map(toChatProductCard),
      suggestions: ['Tìm đồng hồ theo nhu cầu', 'So sánh 2 mẫu đầu tiên', 'Tư vấn size cổ tay', 'Mã giảm giá hiện có']
    };
  }

  // 15. Tìm theo hãng / tên mẫu / danh mục / thuộc tính
  const mentioned = findMentionedProducts(norm, products);
  const categoryMatches = products.filter(p =>
    (p.category && norm.includes(stripAccents(p.category))) ||
    (/cong so|mac vest|dress/.test(norm) && stripAccents(p.category).includes('dress')) ||
    (/the thao|lan|boi/.test(norm) && (stripAccents(p.category).includes('the thao') || parseWaterMeters(p.specs?.waterResist) >= 100)) ||
    (/sieu mong|mong/.test(norm) && parseFloat(p.specs?.thickness || '12') <= 9.8) ||
    (/lo co|skeleton|open heart/.test(norm) && /skeleton|heart/.test(stripAccents(p.name))) ||
    (/thuy si|swiss/.test(norm) && stripAccents(p.specs?.origin).includes('thuy si')) ||
    (/nhat ban|japan/.test(norm) && stripAccents(p.specs?.origin).includes('nhat ban'))
  );

  const combined = [...mentioned];
  for (const cm of categoryMatches) {
    if (!combined.some(x => x.id === cm.id)) combined.push(cm);
  }

  if (combined.length > 0) {
    const top = combined.slice(0, 3);
    ctx.lastProducts = top;
    return {
      reply: `Mình tìm thấy ${combined.length} mẫu đồng hồ khớp với yêu cầu của bạn:`,
      products: top.map(toChatProductCard),
      suggestions: top.length >= 2
        ? ['So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên', 'Tư vấn size cổ tay']
        : ['Tính trả góp 0%', 'Chính sách bảo hành 5 năm', 'Đặt lịch lên tay showroom']
    };
  }

  // 16. Chào hỏi tự nhiên
  if (/^(xin chao|chao|hello|hi|alo|hey)\b/.test(norm)) {
    return {
      reply: 'Xin chào quý khách! Mình là Chuyên viên Tư vấn Đồng hồ CHRONO LUXE.\nMình có thể hỗ trợ bạn:\n• Chọn đồng hồ theo ngân sách, phong cách & chu vi cổ tay\n• So sánh trực tiếp 2 mẫu bất kỳ (VD: "So sánh Seiko và Tissot")\n• Giải đáp kiến thức bộ máy, chống nước ATM, kính Sapphire, bảo dưỡng\n• Tính trả góp 0%, tra cứu mã giảm giá & tiến độ đơn ORD-xxxxxx',
      suggestions: ['Tìm đồng hồ theo nhu cầu', 'Tư vấn size cổ tay', 'So sánh Seiko và Tissot', 'Chuẩn kháng nước ATM', 'Mã giảm giá hiện có']
    };
  }

  // 17. Fallback thông minh hướng dẫn tương tác
  return {
    reply: 'Mình chưa nắm rõ nhu cầu cụ thể của bạn — bạn có thể chọn nhanh một chủ đề đồng hồ bên dưới, gõ số đo cổ tay (VD: "cổ tay 16.5cm"), tầm giá (VD: "đồng hồ 10 đến 20 triệu"), tên hãng (Seiko, Tissot, Omega...) hoặc mã đơn ORD-xxxxxx nhé!',
    suggestions: ['Tìm đồng hồ theo nhu cầu', 'Tư vấn size cổ tay', 'So sánh Seiko và Tissot', 'Cách bảo dưỡng đồng hồ cơ', 'ORD-842190']
  };
}

module.exports = {
  answerChatbotQuery,
  resetContext,
  KB
};
