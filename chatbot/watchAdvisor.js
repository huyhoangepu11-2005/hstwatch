// ========================
// HST WATCH AI CONCIERGE ENGINE (Full-Store Knowledge + 3D Strap Context + Direct Ordering)
// - Kết nối toàn bộ dữ liệu: 18 Đồng hồ chính hãng, Kính mát, Bút ký, Kho Dây Studio 3D (6 loại + Khóa bướm)
// - Nhận biết ngữ cảnh trang hiện tại (pageContext: currentPage, selectedWatch, custom3DStrapConfig)
// - Đặt hàng trực tiếp ngay trong khung chat (Variant Picker -> Inline Checkout Card -> E-Receipt)
// - Tư vấn chuyên sâu đồng hồ, đo cổ tay, so sánh 2 mẫu, Wizard 3 bước, tra cứu đơn ORD/HST/SĐT
// - Ghi nhận SĐT chuyển tiếp Kỹ thuật viên trưởng cho câu hỏi chuyên sâu ngoài kho dữ liệu
// ========================

const fs = require('fs');
const path = require('path');

const KB_PATH = path.join(__dirname, 'knowledgeBase.json');
const KB = JSON.parse(fs.readFileSync(KB_PATH, 'utf8'));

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
    lastStrap: null,
    last3DConfig: null,
    lastBudget: null,
    lastBrand: null,
    pendingStrapOrder: null,
    wizard: null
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
  const discountPct = p.originalPrice > p.price
    ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
    : 0;
  return {
    id: p.id,
    sku: p.sku || '',
    name: p.name,
    brand: p.brand || 'HST WATCH',
    category: p.category || '',
    badge: p.badge || (discountPct >= 15 ? `-${discountPct}%` : ''),
    discountPct,
    price: p.price,
    originalPrice: p.originalPrice || p.price,
    stock: p.stock ?? 10,
    rating: p.rating || 4.9,
    image: p.image,
    caseSize: p.specs?.caseSize || '',
    waterResist: p.specs?.waterResist || '',
    movement: p.specs?.movement || '',
    powerReserve: p.specs?.powerReserve || '',
    specLine: typeof p.specs === 'string'
      ? p.specs
      : [p.specs?.caseSize, p.specs?.movement].filter(Boolean).join(' • '),
    itemType: p.id >= 9001 && p.id <= 9006 ? 'strap' : (p.id >= 9100 ? 'accessory' : 'watch'),
    href: p.id >= 9001 && p.id <= 9006 ? '/thay-day-dong-ho-3d' : (p.id >= 9100 ? '/#catalog' : `/product/${p.id}`)
  };
}

function scoreProductForNeeds(p, { budgetRange, style, wristCm }) {
  let score = 50;
  if (budgetRange === 'under10' && p.price <= 10500000) score += 25;
  else if (budgetRange === '10to25' && p.price >= 9500000 && p.price <= 26000000) score += 25;
  else if (budgetRange === '25to70' && p.price >= 24000000 && p.price <= 75000000) score += 25;
  else if (budgetRange === 'over70' && p.price >= 55000000) score += 25;
  else score -= 18;

  const cat = stripAccents(p.category);
  const name = stripAccents(p.name);
  if (style === 'office' && (cat.includes('dress') || cat.includes('co tu dong') || name.includes('slim'))) score += 20;
  if (style === 'sport' && (cat.includes('the thao') || parseWaterMeters(p.specs?.waterResist) >= 100)) score += 20;
  if (style === 'collector' && (cat.includes('len cot') || p.price >= 24000000 || name.includes('skeleton') || name.includes('moon'))) score += 20;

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
      reply: 'Mình đã thoát chế độ chọn mẫu theo nhu cầu. Bạn cứ hỏi bất kỳ điều gì hoặc nhắn "Đặt hàng" khi ưng mẫu nhé!',
      suggestions: ['🔥 Mẫu bán chạy giảm 20%', '🧵 Tư vấn thay dây 3D', 'So sánh Seiko và Tissot']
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
      .slice(0, 4);

    ctx.lastProducts = ranked.map(r => r.p);
    ctx.wizard = null;

    const guide = KB.wristSizeGuide.find(g => wristCm >= g.minCm && wristCm < g.maxCm) || KB.wristSizeGuide[1];
    return {
      reply: `Dựa trên ngân sách, phong cách và cổ tay ${wristCm} cm (đề xuất mặt ${guide.recommendedMm[0]}–${guide.recommendedMm[1]} mm), đây là các mẫu phù hợp nhất cho bạn — bấm "🛒 Đặt mua mẫu này" để chốt đơn ngay:`,
      products: ranked.map(r => ({ ...toChatProductCard(r.p), matchScore: r.matchScore })),
      suggestions: ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên', 'Mã giảm giá hiện có']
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
  const result = [];
  for (const item of found) {
    if (!result.some(x => x.id === item.p.id)) {
      result.push(item.p);
    }
  }
  return result;
}

function findMentionedStrap(norm) {
  const straps = KB.studioStraps || [];
  if (/bach tang|himalaya/.test(norm)) return straps.find(s => s.id === 9006);
  if (/ca sau|alligator/.test(norm)) return straps.find(s => s.id === 9004);
  if (/epsom|da be|da bo/.test(norm)) return straps.find(s => s.id === 9002);
  if (/da lon|alcantara|suede/.test(norm)) return straps.find(s => s.id === 9003);
  if (/thep|titanium|kim loai|jubilee|oyster/.test(norm)) return straps.find(s => s.id === 9005);
  if (/cao su|fkm|silicone|rubber/.test(norm)) return straps.find(s => s.id === 9001);
  return null;
}

function extractLugWidth(norm) {
  const m = norm.match(/\b(18|20|22|24)\s*mm\b/) || norm.match(/size\s*(18|20|22|24)\b/);
  return m ? Number(m[1]) : null;
}

function extractColorHint(norm) {
  if (/nau ca phe|nau dam/.test(norm)) return 'Nâu Cà Phê';
  if (/nau bo|nau vang|nau/.test(norm)) return 'Nâu Bò';
  if (/xanh luc|xanh la|xanh reu/.test(norm)) return 'Xanh Lục Bảo';
  if (/xanh navy|xanh duong|xanh/.test(norm)) return 'Xanh Navy';
  if (/do ruou|do/.test(norm)) return 'Đỏ Rượu';
  if (/bach tang|trang/.test(norm)) return 'Bạch Tạng Himalaya';
  if (/vang hong|rose/.test(norm)) return 'Vàng Hồng';
  if (/vang/.test(norm)) return 'Vàng Gold 18K';
  if (/bac/.test(norm)) return 'Bạc Thép 316L';
  if (/den/.test(norm)) return 'Đen Tuyền';
  return '';
}

function buildStrapCheckoutPayload(strap, { lugWidth = 20, color = '', claspType = 'tang', snapshot = '', customName = '' } = {}) {
  const safeColor = color || strap.colors?.[0] || 'Nâu Cà Phê';
  const isButterfly = claspType === 'butterfly';
  const claspExtra = isButterfly ? 650000 : 0;
  const claspLabel = isButterfly ? 'Khóa bướm chống gập (+650k)' : 'Khóa xiên đúc 316L (Tặng kèm)';
  const fullName = customName || `${strap.name} (${safeColor}) - ${lugWidth}mm - ${isButterfly ? 'Khóa bướm' : 'Khóa xiên đúc'}`;
  return {
    id: strap.id,
    sku: strap.sku,
    name: fullName,
    brand: 'HST WATCH Studio 3D',
    unitPrice: strap.price + claspExtra,
    qty: 1,
    image: snapshot || strap.image || '/images/hst-emblem.png',
    itemType: 'strap',
    lugWidth,
    color: safeColor,
    claspType: isButterfly ? 'butterfly' : 'tang',
    claspLabel
  };
}

function buildProductCheckoutPayload(p) {
  return {
    id: p.id,
    sku: p.sku || '',
    name: p.name,
    brand: p.brand || 'HST WATCH',
    unitPrice: p.price,
    qty: 1,
    image: p.image || '/images/hst-emblem.png',
    itemType: p.id >= 9100 ? 'accessory' : 'watch'
  };
}

function answerChatbotQuery(rawMessage, db, sessionKey = 'anonymous', pageContext = null) {
  const text = String(rawMessage || '').trim();
  const norm = stripAccents(text);
  const products = db.getAll({});
  const ctx = getContext(sessionKey);

  // Đồng bộ ngữ cảnh trang hiện tại (Page Context Awareness)
  if (pageContext && typeof pageContext === 'object') {
    if (pageContext.custom3DStrapConfig) {
      ctx.last3DConfig = pageContext.custom3DStrapConfig;
    }
    if (pageContext.selectedWatch && pageContext.selectedWatch.id) {
      const found = products.find(p => p.id === Number(pageContext.selectedWatch.id));
      if (found) ctx.lastProducts = [found, ...ctx.lastProducts.filter(x => x.id !== found.id)].slice(0, 4);
    }
  }

  // 0. Nếu đang ở giữa luồng Guided Watch Wizard
  if (ctx.wizard) {
    const wizardRes = handleWizardStep(text, norm, ctx, products);
    if (wizardRes) return wizardRes;
  }

  // 0.5. Xử lý khi khách đính kèm ảnh đồng hồ đang đeo
  if (pageContext && pageContext.attachedImageName) {
    const topStraps = (KB.studioStraps || []).slice(0, 3).map(toChatProductCard);
    return {
      reply: `Mình đã nhận ảnh đồng hồ của bạn (${pageContext.attachedImageName})! Với dáng vỏ này, bạn có thể ướm trực tiếp lên Studio Thay Dây 3D để AI tự cắt mặt số và thử dây da cá sấu Pháp, da Epsom hay cao su FKM theo đúng góc sáng.\n\nBạn cũng có thể chọn nhanh 1 dòng dây thủ công dưới đây để đặt ngay (nhớ chọn đúng size ngàm 18/20/22/24mm):`,
      products: topStraps,
      links: [{ label: 'Mở Studio Thay Dây 3D (AI)', href: '/thay-day-dong-ho-3d' }],
      suggestions: ['📏 Cách đo size ngàm dây', 'Đặt dây da cá sấu size 20mm', '✨ Gợi ý dây hợp mặt này']
    };
  }

  // 1. Kích hoạt chế độ Tư vấn chọn mẫu 3 bước tương tác
  if (/tim dong ho theo nhu cau|chon dong ho phu hop|tu van chon mau|bat dau tu van|wizard/.test(norm)) {
    ctx.wizard = { step: 1, budget: null, style: null, wristCm: null };
    return {
      reply: 'Rất sẵn lòng! Mình sẽ giúp bạn chọn ra các mẫu đồng hồ chuẩn xác nhất qua 3 câu hỏi nhanh.\n\nBước 1/3: Ngân sách dự kiến của bạn là bao nhiêu?',
      suggestions: ['Dưới 10 triệu', 'Từ 10 - 25 triệu', 'Từ 25 - 70 triệu', 'Trên 70 triệu']
    };
  }

  // 2. Tra cứu đơn hàng trực tiếp bằng mã đơn (ORD-xxxxxx hoặc HST-xxxxxx / HST-2026xxxx) hoặc Số điện thoại (10 số)
  const ordMatch = text.match(/(?:ORD|HST)-\d{5,8}/i);
  const phoneLookupMatch = (/tra cuu|kiem tra|don hang|van don/.test(norm) || /^0[35789]\d{8}$/.test(text.replace(/\s+/g, '')))
    ? text.replace(/\s+/g, '').match(/0[35789]\d{8}/)
    : null;

  if (ordMatch || phoneLookupMatch) {
    let order = null;
    if (ordMatch) {
      order = db.getOrderById(ordMatch[0]);
    } else if (phoneLookupMatch) {
      const matched = db.getOrders(phoneLookupMatch[0]);
      order = matched && matched.length ? matched[0] : null;
    }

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
        suggestions: ['🔥 Mẫu bán chạy giảm 20%', '🧵 Tư vấn thay dây 3D', '🏪 Địa chỉ Showroom']
      };
    }

    const qDisp = ordMatch ? ordMatch[0].toUpperCase() : phoneLookupMatch[0];
    return {
      reply: `Mình chưa tìm thấy đơn hàng khớp với "${qDisp}" trong hệ thống. Bạn hãy kiểm tra lại mã đơn (VD: ORD-842190 hoặc #HST-...) hoặc tra cứu trực tiếp tại trang Theo dõi đơn hàng nhé.`,
      links: [{ label: 'Mở trang Tra cứu đơn hàng', href: '/orders' }],
      suggestions: ['ORD-842190', 'ORD-519304', '🏪 Địa chỉ Showroom']
    };
  }

  // 3. Hỗ trợ chuyên sâu 3D Strap Studio — Đặt ngay bộ dây đang thử / Tư vấn cấu hình 3D / Gợi ý dây hợp mặt này
  const strapCfg = ctx.last3DConfig;
  if (/dat ngay bo day dang thu|dat bo day nay|chot bo day nay|mua bo day nay/.test(norm) && strapCfg) {
    const baseStrap = (KB.studioStraps || []).find(s => s.id === Number(strapCfg.strapId)) || KB.studioStraps[0];
    const checkoutItem = buildStrapCheckoutPayload(baseStrap, {
      lugWidth: Number(strapCfg.lugWidth) || 20,
      color: strapCfg.strapColor || '',
      claspType: strapCfg.claspType === 'butterfly' ? 'butterfly' : 'tang',
      snapshot: strapCfg.snapshotDataUrl || '',
      customName: strapCfg.summaryText || ''
    });
    return {
      reply: `Tuyệt vời! Mình đã tạo sẵn Phiếu Đặt Hàng Nhanh cho bộ dây 3D bạn vừa phối (tặng kèm cây tháo chốt & 2 chốt thông minh Quick-release + Miễn phí giao hàng toàn quốc):`,
      checkoutCard: checkoutItem,
      suggestions: ['📏 Cách đo size ngàm dây', '✨ Gợi ý dây hợp mặt này']
    };
  }

  if (/goi y day hop mat nay|phoi day hop|chon day nao hop/.test(norm)) {
    const watchName = strapCfg?.watchLabel || ctx.lastProducts[0]?.name || 'mặt đồng hồ bạn đang thử';
    const lug = strapCfg?.lugWidth || 20;
    const picks = [KB.studioStraps[0], KB.studioStraps[5], KB.studioStraps[4]].filter(Boolean);
    return {
      reply: `Với ${watchName} (size ngàm ${lug}mm), chuyên gia HST WATCH đề xuất 3 bản phối chuẩn đẳng cấp:\n• Công sở / Doanh nhân: Dây da cá sấu Pháp (Nâu Cà Phê) + Khóa bướm chống gập (bảo vệ form dây da bền gấp 3 lần).\n• Thể thao / Chống nước: Dây cao su lưu hóa FKM đầu cong ôm vỏ.\n• Sang trọng / Dự tiệc: Dây thép 316L / Titanium đúc đặc nguyên khối.\n\nBạn bấm "🛒 Đặt mua mẫu này" trên bộ dây ưng ý để chốt đơn ngay trong chat nhé:`,
      products: picks.map(toChatProductCard),
      suggestions: ['🛒 Đặt ngay bộ dây đang thử', '📏 Cách đo size ngàm dây', 'Chính sách bảo hành']
    };
  }

  if (/tu van.*cau hinh.*3d|cau hinh thay day/.test(norm) && strapCfg) {
    const lug = Number(strapCfg.lugWidth) || 20;
    const isButterfly = strapCfg.claspType === 'butterfly';
    return {
      reply: `Mình đã nhận cấu hình 3D của bạn: **${strapCfg.summaryText || strapCfg.strapName}** (Giá ${Number(strapCfg.totalPrice || 0).toLocaleString('vi-VN')}đ).\n• Độ tương thích: Hãy kiểm tra lại khoảng cách giữa 2 càng đồng hồ đúng chuẩn **${lug}mm** (size phổ biến nhất cho mặt 38–41mm là 20mm).\n• Tự thay tại nhà 30 giây: Bộ dây đã gắn sẵn chốt thông minh Quick-release + tặng kèm cây tháo chốt chuyên dụng.\n• ${isButterfly ? 'Bạn đã chọn sẵn Khóa bướm chống gập thép 316L — cực kỳ sang và giữ form dây bền gấp 3 lần!' : 'Mẹo nhỏ: Bạn có thể nâng cấp lên Khóa bướm chống gập (+650.000đ) để chống gãy nếp da và tháo đeo cực tiện.'}\n\nBạn muốn đặt ngay bộ dây này luôn không?`,
      suggestions: ['🛒 Đặt ngay bộ dây đang thử', '📏 Cách đo size ngàm dây', '✨ Gợi ý dây hợp mặt này']
    };
  }

  // 4. Bước 1 & 2 của Luồng Đặt Hàng Trực Tiếp bằng ngôn ngữ tự nhiên (Conversational Checkout)
  const isOrderIntent = /\b(dat hang|dat mua|mua ngay|lay cho anh|lay cho chi|lay cho em|chot don|dat chiec|dat mau|dat day|mua chiec|mua mau|mua day|lay mau nay|lay chiec nay)\b/.test(norm);
  if (isOrderIntent || ctx.pendingStrapOrder) {
    const mentionedStrap = findMentionedStrap(norm) || (ctx.pendingStrapOrder ? ctx.pendingStrapOrder.strap : null);
    const lugFromMsg = extractLugWidth(norm);
    const claspFromMsg = /khoa buom|chong gap|butterfly/.test(norm)
      ? 'butterfly'
      : (/khoa xien|khoa gai|tang|mac dinh|khong nang cap/.test(norm) ? 'tang' : null);

    // 4a. Đặt dây đồng hồ (kiểm tra đủ Size ngàm & Kiểu khóa -> thiếu thì hiện nút chọn nhanh)
    if (mentionedStrap) {
      const pending = ctx.pendingStrapOrder || {
        strap: mentionedStrap,
        lugWidth: null,
        claspType: null,
        color: extractColorHint(norm) || mentionedStrap.colors?.[0] || 'Nâu Cà Phê'
      };
      if (lugFromMsg) pending.lugWidth = lugFromMsg;
      if (claspFromMsg) pending.claspType = claspFromMsg;
      const colorHint = extractColorHint(norm);
      if (colorHint) pending.color = colorHint;

      if (!pending.lugWidth) {
        ctx.pendingStrapOrder = pending;
        return {
          reply: `Bạn muốn đặt **${pending.strap.name}** (${pending.color}). Vui lòng chạm chọn nhanh **Size ngàm dây (Lug Width)** phù hợp với đồng hồ của bạn:`,
          variantPrompt: {
            kind: 'lugWidth',
            label: 'Chọn nhanh Size ngàm dây:',
            options: [
              { label: '18mm', value: `Đặt ${pending.strap.shortName} ${pending.color} size 18mm` },
              { label: '20mm (Phổ biến)', value: `Đặt ${pending.strap.shortName} ${pending.color} size 20mm` },
              { label: '22mm', value: `Đặt ${pending.strap.shortName} ${pending.color} size 22mm` },
              { label: '24mm', value: `Đặt ${pending.strap.shortName} ${pending.color} size 24mm` }
            ]
          },
          suggestions: ['📏 Cách đo size ngàm dây', 'Hủy chọn dây']
        };
      }

      if (!pending.claspType) {
        ctx.pendingStrapOrder = pending;
        return {
          reply: `Đã chọn size **${pending.lugWidth}mm** cho **${pending.strap.name}** (${pending.color}). Bạn chọn kiểu khóa nào đi kèm?`,
          variantPrompt: {
            kind: 'claspType',
            label: 'Chọn kiểu khóa đồng bộ vỏ:',
            options: [
              { label: 'Khóa xiên đúc 316L (Tặng kèm)', value: `Chọn khóa xiên đúc cho dây ${pending.lugWidth}mm` },
              { label: 'Khóa bướm chống gập (+650.000đ)', value: `Chọn khóa bướm chống gập cho dây ${pending.lugWidth}mm` }
            ]
          },
          suggestions: ['📏 Cách đo size ngàm dây']
        };
      }

      const checkoutItem = buildStrapCheckoutPayload(pending.strap, {
        lugWidth: pending.lugWidth,
        color: pending.color,
        claspType: pending.claspType
      });
      ctx.pendingStrapOrder = null;
      return {
        reply: `Đã chốt cấu hình **${checkoutItem.name}**! Bạn điền nhanh thông tin nhận hàng ngay trên phiếu bên dưới để hoàn tất đặt đơn:`,
        checkoutCard: checkoutItem,
        suggestions: ['Chính sách bảo hành', '📦 Tra cứu đơn hàng']
      };
    }

    // 4b. Đặt phụ kiện (Kính mát / Bút ký) hoặc Đồng hồ cụ thể
    const allAccessories = KB.accessories || [];
    const mentionedAcc = allAccessories.find(a =>
      norm.includes(stripAccents(a.sku)) ||
      stripAccents(a.name).split(/\s+/).filter(w => w.length >= 4).filter(w => norm.includes(w)).length >= 2
    );
    if (mentionedAcc) {
      return {
        reply: `Mình đã mở sẵn Phiếu Đặt Hàng Nhanh cho **${mentionedAcc.name}** (Miễn phí giao hàng & đồng kiểm trước khi thanh toán):`,
        checkoutCard: buildProductCheckoutPayload(mentionedAcc),
        suggestions: ['🔥 Mẫu bán chạy giảm 20%', '📦 Tra cứu đơn hàng']
      };
    }

    const mentionedWatches = findMentionedProducts(norm, products);
    let targetWatch = mentionedWatches[0] || null;
    if (!targetWatch && ctx.lastProducts.length > 0) {
      if (/thu hai|thu 2|mau 2|chiec 2/.test(norm) && ctx.lastProducts[1]) targetWatch = ctx.lastProducts[1];
      else if (/thu ba|thu 3|mau 3|chiec 3/.test(norm) && ctx.lastProducts[2]) targetWatch = ctx.lastProducts[2];
      else targetWatch = ctx.lastProducts[0];
    }

    if (targetWatch) {
      return {
        reply: `Mình đã tạo sẵn Phiếu Đặt Hàng Nhanh cho **${targetWatch.name}** (Cam kết chính hãng 100%, miễn phí vận chuyển bảo hiểm toàn quốc):`,
        checkoutCard: buildProductCheckoutPayload(targetWatch),
        suggestions: ['Tính trả góp 0%', 'Chính sách bảo hành']
      };
    }

    if (strapCfg && pageContext?.currentPage === 'studio3d') {
      const baseStrap = (KB.studioStraps || []).find(s => s.id === Number(strapCfg.strapId)) || KB.studioStraps[0];
      return {
        reply: `Mình đã mở sẵn Phiếu Đặt Hàng Nhanh cho bộ dây 3D bạn đang thử trên màn hình:`,
        checkoutCard: buildStrapCheckoutPayload(baseStrap, {
          lugWidth: Number(strapCfg.lugWidth) || 20,
          color: strapCfg.strapColor || '',
          claspType: strapCfg.claspType === 'butterfly' ? 'butterfly' : 'tang',
          snapshot: strapCfg.snapshotDataUrl || '',
          customName: strapCfg.summaryText || ''
        }),
        suggestions: ['📏 Cách đo size ngàm dây', '✨ Gợi ý dây hợp mặt này']
      };
    }

    const top = [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 4);
    ctx.lastProducts = top;
    return {
      reply: 'Bạn muốn đặt mua mẫu nào ạ? Chọn nhanh bằng nút "🛒 Đặt mua mẫu này" bên dưới hoặc nhắn tên đồng hồ / loại dây bạn cần:',
      products: top.map(toChatProductCard),
      suggestions: ['Đặt dây da cá sấu size 20mm', '⌚ Tìm đồng hồ theo tầm giá', '🧵 Tư vấn thay dây 3D']
    };
  }

  // 5. So sánh trực tiếp 2 mẫu đồng hồ ngay trong chat
  if (/so sanh|compare|khac nhau|nen chon/.test(norm)) {
    let pair = [];
    if (/2 mau dau|hai mau dau|hai chiec nay/.test(norm) && ctx.lastProducts.length >= 2) {
      pair = ctx.lastProducts.slice(0, 2);
    } else {
      const mentioned = findMentionedProducts(norm, products);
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
        products: [toChatProductCard(a), toChatProductCard(b)],
        suggestions: [`Đặt mua ${a.brand}`, `Tính trả góp ${a.brand}`, 'Mã giảm giá hiện có']
      };
    }
    return {
      reply: 'Bạn hãy nêu tên 2 mẫu hoặc 2 thương hiệu muốn so sánh nhé! Ví dụ: "So sánh Seiko và Tissot" hoặc "So sánh Orient Star và Frederique Constant".',
      suggestions: ['So sánh Seiko và Tissot', 'So sánh Seiko Prospex và Casio G-Shock', 'So sánh Longines và Omega']
    };
  }

  // 6. Tính size đồng hồ theo chu vi cổ tay (cm)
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
          .slice(0, 4);
        ctx.lastProducts = matching;
        return {
          reply: `Với chu vi cổ tay ${cm} cm (${guide.label}):\n• Đường kính mặt lý tưởng: ${guide.recommendedMm[0]} mm – ${guide.recommendedMm[1]} mm.\n• Gợi ý chuyên gia: ${guide.advice}\n\nCác mẫu sẵn kho đeo cực kỳ vừa vặn cho cổ tay ${cm} cm:`,
          products: matching.map(toChatProductCard),
          suggestions: ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên']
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

  // 7. Kính mát thời trang & Bút ký cao cấp
  if (/kinh mat|kinh ram|kinh thoi trang|di bien|polarized/.test(norm)) {
    const glasses = (KB.accessories || []).filter(a => a.id >= 9101 && a.id <= 9199);
    return {
      reply: 'Tuyển tập Kính Mát Thời Trang Polarized UV400 chính hãng tại HST WATCH — chống chói cực tốt khi lái xe & đi biển (giảm tới 20%):',
      products: glasses.map(toChatProductCard),
      suggestions: ['Đặt mua Kính Mát Philippe Auguste', '🔥 Mẫu bán chạy giảm 20%', '🏪 Địa chỉ Showroom']
    };
  }

  if (/but ky|but may|but doanh nhan/.test(norm)) {
    const pens = (KB.accessories || []).filter(a => a.id >= 9201 && a.id <= 9299);
    return {
      reply: 'Tuyển tập Bút Ký Cao Cấp doanh nhân tại HST WATCH — tặng kèm khắc laser tên & hộp gỗ sơn mài miễn phí:',
      products: pens.map(toChatProductCard),
      suggestions: ['Đặt mua Bút Ký Philippe Auguste', 'Tìm đồng hồ nam tặng sếp tầm 15-20 triệu']
    };
  }

  // 8. Tư vấn & Bảng giá Dây Đồng Hồ Thủ Công 3D
  if (/thay day|day dong ho|bang gia day|day ca sau|day da|day cao su|day fkm|day epsom|day alcantara|day thep|day himalaya/.test(norm) && !/kinh sapphire/.test(norm)) {
    const specificStrap = findMentionedStrap(norm);
    const list = specificStrap
      ? [specificStrap, ...(KB.studioStraps || []).filter(s => s.id !== specificStrap.id).slice(0, 3)]
      : (KB.studioStraps || []).slice(0, 4);
    return {
      reply: 'Kho Dây Đồng Hồ Chế Tác Thủ Công HST WATCH Studio 3D (đủ size ngàm 18/20/22/24mm, tặng kèm chốt thông minh Quick-release & dụng cụ thay dây tại nhà; nâng cấp Khóa bướm chống gập +650.000đ):',
      products: list.map(toChatProductCard),
      links: [{ label: 'Mở Studio Thay Dây 3D (AI)', href: '/thay-day-dong-ho-3d' }],
      suggestions: ['Đặt dây cá sấu nâu size 20mm', '📏 Cách đo size ngàm dây', '✨ Gợi ý dây hợp mặt này']
    };
  }

  // 9. Tính trả góp 0% cụ thể
  if (/tra gop|gop hang thang|gop 0%|bao nhieu thang/.test(norm)) {
    const monthsMatch = norm.match(/(\d+)\s*thang/);
    const months = [3, 6, 9, 12].includes(Number(monthsMatch?.[1])) ? Number(monthsMatch[1]) : 6;
    const mentioned = findMentionedProducts(norm, products);
    const target = mentioned[0] || ctx.lastProducts[0] || null;
    if (target) {
      const perMonth = Math.round(target.price / months);
      return {
        reply: `Gói Trả Góp 0% lãi suất cho ${target.name} (${target.price.toLocaleString('vi-VN')} ₫):\n• Kỳ hạn 3 tháng: ${Math.round(target.price / 3).toLocaleString('vi-VN')} ₫ / tháng\n• Kỳ hạn 6 tháng: ${Math.round(target.price / 6).toLocaleString('vi-VN')} ₫ / tháng\n• Kỳ hạn 12 tháng: ${Math.round(target.price / 12).toLocaleString('vi-VN')} ₫ / tháng\n(Với kỳ hạn ${months} tháng: khoảng ${perMonth.toLocaleString('vi-VN')} ₫/tháng qua thẻ tín dụng, không phí ẩn).`,
        products: [toChatProductCard(target)],
        suggestions: ['Lấy cho anh chiếc này', 'Mã giảm giá hiện có', 'Chính sách bảo hành']
      };
    }
    return {
      reply: 'HST WATCH hỗ trợ Trả Góp 0% lãi suất kỳ hạn 3, 6, 9 hoặc 12 tháng qua thẻ tín dụng (Techcombank, Vietcombank, VPBank, Sacombank, HSBC). Bạn muốn tính cho mẫu nào?',
      suggestions: ['Tính trả góp Tissot Le Locle', 'Tính trả góp Seiko Presage', '⌚ Tìm đồng hồ theo tầm giá']
    };
  }

  // 10. Ngữ cảnh follow-up trên danh sách vừa gợi ý
  if (ctx.lastProducts.length > 0 && /mau nao|chiec nao|cai nao/.test(norm)) {
    if (/boi|lan|chong nuoc|khang nuoc/.test(norm)) {
      const bestWater = [...ctx.lastProducts].sort((a, b) => parseWaterMeters(b.specs?.waterResist) - parseWaterMeters(a.specs?.waterResist))[0];
      const meters = parseWaterMeters(bestWater.specs?.waterResist);
      return {
        reply: meters >= 100
          ? `Trong các mẫu vừa xem, ${bestWater.name} kháng nước tốt nhất (${bestWater.specs.waterResist}) — đeo đi bơi hoàn toàn yên tâm!`
          : `Trong các mẫu vừa xem, mức kháng nước cao nhất là ${bestWater.name} (${bestWater.specs.waterResist}). Nếu cần đeo đi bơi thoải mái, mời bạn xem dòng 100m–200m chuyên dụng bên dưới:`,
        products: meters >= 100
          ? [toChatProductCard(bestWater)]
          : products.filter(p => parseWaterMeters(p.specs?.waterResist) >= 100).slice(0, 3).map(toChatProductCard),
        suggestions: ['Lấy cho anh chiếc này', 'Chuẩn kháng nước ATM là gì?']
      };
    }
    if (/re nhat|gia thap|tiet kiem/.test(norm)) {
      const cheapest = [...ctx.lastProducts].sort((a, b) => a.price - b.price)[0];
      return {
        reply: `Mẫu có mức giá tốt nhất trong danh sách vừa xem là ${cheapest.name} (${cheapest.price.toLocaleString('vi-VN')} ₫).`,
        products: [toChatProductCard(cheapest)],
        suggestions: ['Lấy cho anh chiếc này', 'Mã giảm giá hiện có']
      };
    }
  }

  // 11. Gợi ý theo ngân sách (ưu tiên nhận diện tầm giá VD: "Tìm đồng hồ nam tặng sếp tầm 15-20 triệu")
  const rangeMatch = norm.match(/(?:tu|khoang|tam)?\s*(\d+)\s*(?:den|-|toi)\s*(\d+)\s*(?:tr|trieu)/) || norm.match(/(?:tu|khoang)\s*(\d+)\s*(?:den|-|toi)\s*(\d+)/);
  const underMatch = norm.match(/duoi\s*(\d+)/);
  const overMatch = norm.match(/tren\s*(\d+)/);
  const aroundMatch = norm.match(/(?:tam|khoang)\s*(\d+)\s*(?:tr|trieu)?/);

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
      const top = matched.slice(0, 4);
      ctx.lastProducts = top;
      const giftNote = /tang sep|qua tang/.test(norm) ? ' (đều tặng kèm hộp gỗ + gói quà cao cấp & thiệp miễn phí)' : '';
      return {
        reply: `Mình lọc được ${matched.length} mẫu đồng hồ chính hãng đẹp nhất phân khúc ${label}${giftNote}. Bạn bấm "🛒 Đặt mua mẫu này" để đặt ngay trong chat nhé:`,
        products: top.map(toChatProductCard),
        suggestions: ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên']
      };
    }
    return {
      reply: `Hiện danh mục của HST WATCH có giá từ 3,2 triệu đến 168 triệu nên chưa có mẫu khớp đúng mức ${label}. Bạn thử chọn phân khúc dưới 15 triệu hoặc dùng chế độ Tư vấn 3 bước nhé!`,
      suggestions: ['Tìm đồng hồ theo nhu cầu', 'Đồng hồ dưới 15 triệu', '🔥 Mẫu bán chạy giảm 20%']
    };
  }

  // 12. Hỏi chọn tầm giá nhanh
  if (/tim dong ho theo tam gia|theo tam gia/.test(norm)) {
    return {
      reply: 'Bạn đang tìm đồng hồ trong khoảng ngân sách nào ạ? Chọn nhanh bên dưới để mình lọc ra ngay Top 4 mẫu xuất sắc nhất:',
      suggestions: ['Đồng hồ dưới 10 triệu', 'Đồng hồ từ 10 đến 20 triệu', 'Đồng hồ từ 20 đến 50 triệu', 'Đồng hồ trên 50 triệu']
    };
  }

  // 13. Hỏi mã giảm giá / voucher
  if (/ma giam|voucher|khuyen mai|uu dai|promo/.test(norm)) {
    const promos = Object.values(db.PROMO_CODES);
    return {
      reply: `Hiện HST WATCH đang áp dụng ${promos.length} mã ưu đãi chính hãng (bấm để sao chép nhanh):`,
      promos: promos.map(p => ({ code: p.code, description: p.description })),
      suggestions: ['🔥 Mẫu bán chạy giảm 20%', '⌚ Tìm đồng hồ theo tầm giá', '🧵 Tư vấn thay dây 3D']
    };
  }

  // 14. Hệ thống Showroom / Liên hệ / Hotline / Zalo
  if (/dat lich|len tay|showroom|boutique|dia chi|hotline|lien he|gap nhan vien|tu van vien|ho tro|cua hang/.test(norm)) {
    const bList = KB.store.boutiques.map(b => `• ${b.city}: ${b.address}`).join('\n');
    return {
      reply: `Hệ thống Showroom & Hotline VIP ${KB.store.name}:\n• Hotline VIP: ${KB.store.hotline} (${KB.store.hours})\n• Zalo trực tiếp: ${KB.store.zaloPhone}\n• Email: ${KB.store.email}\n${bList}`,
      actions: [
        { type: 'openConsult', label: 'Đặt lịch xem tại Showroom' }
      ],
      links: [
        { label: 'Liên hệ Zalo VIP (0365084726)', href: '/zalo' },
        { label: 'Trung tâm Hỗ trợ', href: '/support' }
      ],
      suggestions: ['Chính sách bảo hành 5–10 năm', '📦 Tra cứu đơn hàng', '🔥 Mẫu bán chạy giảm 20%']
    };
  }

  // 15. Bảo hành / Đổi trả / Vận chuyển / Thanh toán
  if (/bao hanh|doi tra|doi moi/.test(norm)) {
    return {
      reply: `Chính sách hậu mãi chuẩn Thụy Sĩ tại ${KB.store.name}:\n${KB.store.warranty}`,
      links: [{ label: 'Gửi yêu cầu bảo hành / lau dầu', href: '/support' }],
      suggestions: ['Cách bảo dưỡng đồng hồ cơ', '🏪 Địa chỉ Showroom', '🔥 Mẫu bán chạy giảm 20%']
    };
  }

  if (/giao hang|van chuyen|ship|thanh toan|vietqr|chuyen khoan|cod/.test(norm)) {
    return {
      reply: 'HST WATCH hỗ trợ thanh toán & giao nhận toàn quốc:\n• COD đồng kiểm: Mở hộp kiểm tra ngoại quan & thẻ bảo hành chính hãng trước khi trả tiền.\n• Chuyển khoản VietQR 24/7 / Thẻ tín dụng (Trả góp 0% 3–12 tháng).\n• Miễn phí giao hàng bảo hiểm toàn quốc, giao hỏa tốc 2h nội thành HN & TP.HCM, tặng kèm dụng cụ thay dây tại nhà.',
      suggestions: ['🔥 Mẫu bán chạy giảm 20%', '📦 Tra cứu đơn hàng', '🧵 Tư vấn thay dây 3D']
    };
  }

  // 16. Kiến thức chuyên môn đồng hồ từ Knowledge Base (knowledgeBase.json)
  for (const topic of KB.topics) {
    if (topic.keywords.some(kw => norm.includes(kw))) {
      let bonusProducts = [];
      if (topic.id === 'water_resistance' && /goi y|mau|boi|lan|200m/.test(norm)) {
        bonusProducts = products.filter(p => parseWaterMeters(p.specs?.waterResist) >= 100).slice(0, 4).map(toChatProductCard);
      } else if (topic.id === 'glass_materials' && /sapphire/.test(norm) && /duoi|goi y|mau/.test(norm)) {
        bonusProducts = products.filter(p => stripAccents(p.specs?.glass).includes('sapphire') && p.price <= 20000000).slice(0, 4).map(toChatProductCard);
      } else if (topic.id === 'movements' && /eco|sieu mong/.test(norm)) {
        bonusProducts = products.filter(p => stripAccents(p.specs?.movement).includes('eco')).slice(0, 3).map(toChatProductCard);
      }
      if (bonusProducts.length) ctx.lastProducts = products.filter(p => bonusProducts.some(b => b.id === p.id));
      return {
        reply: `${topic.title}:\n${topic.answer}`,
        products: bonusProducts,
        suggestions: topic.suggestions || ['⌚ Tìm đồng hồ theo tầm giá', '🧵 Tư vấn thay dây 3D']
      };
    }
  }

  // 17. Tra cứu đơn hàng chung
  if (/don hang|van don|tra cuu|theo doi/.test(norm)) {
    return {
      reply: 'Bạn chỉ cần nhập **Mã đơn hàng** (VD: `ORD-842190` hoặc `HST-2026xxxx`) hoặc **Số điện thoại đặt hàng** ngay tại đây để mình kiểm tra trạng thái xử lý tức thì!',
      links: [{ label: 'Mở trang Tra cứu đơn hàng', href: '/orders' }],
      suggestions: ['ORD-842190', 'ORD-519304']
    };
  }

  // 18. Bán chạy / Giảm giá 20% / Trữ cót 80h
  if (/80 gio|tru cot lau|powermatic/.test(norm)) {
    const longPower = products.filter(p => /80/.test(p.specs?.powerReserve || ''));
    ctx.lastProducts = longPower;
    return {
      reply: 'Các cỗ máy trữ cót lên đến 80 giờ (thứ 6 tháo ra, sáng thứ 2 đeo lại vẫn chạy đúng giờ) tại HST WATCH:',
      products: longPower.map(toChatProductCard),
      suggestions: ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên']
    };
  }

  if (/ban chay|giam 20|giam gia|noi bat|goi y|hot|tot nhat/.test(norm)) {
    const top = [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 4);
    ctx.lastProducts = top;
    return {
      reply: 'Top 4 mẫu đồng hồ chính hãng bán chạy nhất đang ưu đãi mạnh tại HST WATCH (bấm "🛒 Đặt mua mẫu này" để chốt đơn ngay trong chat):',
      products: top.map(toChatProductCard),
      suggestions: ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên', '⌚ Tìm đồng hồ theo tầm giá']
    };
  }

  // 19. Tìm theo hãng (bao gồm cả 15 thương hiệu phân phối + hãng sẵn kho) / danh mục / thuộc tính
  const mentioned = findMentionedProducts(norm, products);
  const categoryMatches = products.filter(p =>
    (p.category && norm.includes(stripAccents(p.category))) ||
    (/dong ho doi|cap doi|doi cap/.test(norm) && stripAccents(p.category).includes('doi')) ||
    (/cong so|mac vest|dress/.test(norm) && stripAccents(p.category).includes('dress')) ||
    (/the thao|lan|boi/.test(norm) && (stripAccents(p.category).includes('the thao') || parseWaterMeters(p.specs?.waterResist) >= 100)) ||
    (/sieu mong|mong/.test(norm) && parseFloat(p.specs?.thickness || '12') <= 9.8) ||
    (/lo co|skeleton|open heart/.test(norm) && /skeleton|heart/.test(stripAccents(p.name))) ||
    (/thuy si|thuy sy|swiss/.test(norm) && stripAccents(p.specs?.origin).includes('thuy si')) ||
    (/nhat ban|japan/.test(norm) && stripAccents(p.specs?.origin).includes('nhat ban')) ||
    (/limited|gioi han/.test(norm) && /limited|huyen thoai|swiss/.test(stripAccents(p.badge)))
  );

  const combined = [...mentioned];
  for (const cm of categoryMatches) {
    if (!combined.some(x => x.id === cm.id)) combined.push(cm);
  }

  if (combined.length > 0) {
    const top = combined.slice(0, 4);
    ctx.lastProducts = top;
    return {
      reply: `Mình tìm thấy ${combined.length} mẫu đồng hồ chính hãng khớp với yêu cầu của bạn:`,
      products: top.map(toChatProductCard),
      suggestions: top.length >= 2
        ? ['Lấy cho anh chiếc đầu tiên', 'So sánh 2 mẫu đầu tiên', 'Tính trả góp 0% mẫu đầu tiên']
        : ['Lấy cho anh chiếc này', 'Tính trả góp 0%', 'Chính sách bảo hành']
    };
  }

  // Nhận diện 15 thương hiệu đối tác phân phối nếu chưa có sản phẩm trực tiếp trong 18 SKU
  const matchedPartnerBrand = (KB.featuredBrands || []).find(b => norm.includes(stripAccents(b)));
  if (matchedPartnerBrand) {
    const top = [...products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 3);
    ctx.lastProducts = top;
    return {
      reply: `HST WATCH là đại lý phân phối chính hãng thương hiệu **${matchedPartnerBrand}** (bảo hành quốc tế 5–10 năm). Hiện mẫu bạn hỏi có thể đặt nhập/giữ hàng tại showroom Hà Nội & TP.HCM. Bạn có thể xem nhanh các mẫu tương đương sẵn kho bên dưới hoặc để lại SĐT để chuyên viên kiểm tra mã **${matchedPartnerBrand}** chính xác nhé:`,
      products: top.map(toChatProductCard),
      leadCaptureCard: {
        topic: `Kiểm tra tồn kho thương hiệu ${matchedPartnerBrand}`,
        prompt: `Để lại số điện thoại để Chuyên viên VIP kiểm tra mẫu ${matchedPartnerBrand} và gửi ảnh thực tế qua Zalo trong 5 phút:`
      },
      suggestions: ['🔥 Mẫu bán chạy giảm 20%', '🏪 Địa chỉ Showroom']
    };
  }

  // 20. Chào hỏi tự nhiên
  if (/^(xin chao|chao|hello|hi|alo|hey)\b/.test(norm)) {
    return {
      reply: 'Xin chào quý khách! Mình là **Trợ lý VIP HST WATCH** trực tuyến 24/7.\nMình có thể hỗ trợ bạn ngay lập tức:\n• Tư vấn chọn đồng hồ theo tầm giá, cổ tay & dịp tặng\n• Phối & đặt dây đồng hồ thủ công 3D chuẩn size ngàm\n• Đặt hàng trực tiếp ngay trong khung chat (COD đồng kiểm / VietQR)\n• Tra cứu đơn hàng & lịch bảo dưỡng showroom',
      suggestions: ['⌚ Tìm đồng hồ theo tầm giá', '🔥 Mẫu bán chạy giảm 20%', '🧵 Tư vấn thay dây 3D', '📦 Tra cứu đơn hàng', '🏪 Địa chỉ Showroom']
    };
  }

  // 21. Yêu cầu kỹ thuật chuyên sâu / ngoài dữ liệu hệ thống -> Ghi nhận & xin SĐT chuyển Kỹ thuật viên trưởng
  return {
    reply: `Cảm ơn bạn đã đặt câu hỏi: "${text}".\nVới yêu cầu chuyên sâu hoặc ngoài kho dữ liệu trực tuyến (như sửa chữa máy cổ hiếm, đặt linh kiện hãng riêng hoặc kiểm định chuyên biệt), mình xin ghi nhận để chuyển thẳng cho **Kỹ thuật viên trưởng HST WATCH** gọi lại tư vấn chi tiết nhất cho bạn nhé!`,
    leadCaptureCard: {
      topic: text.slice(0, 120),
      prompt: 'Để lại số điện thoại của bạn ngay bên dưới — Kỹ thuật viên trưởng sẽ gọi lại trong 5–10 phút:'
    },
    suggestions: ['⌚ Tìm đồng hồ theo tầm giá', '🧵 Tư vấn thay dây 3D', '🏪 Địa chỉ Showroom']
  };
}

module.exports = {
  answerChatbotQuery,
  resetContext,
  KB
};
