const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mfa = require('./security/mfa');
const watchAdvisor = require('./chatbot/watchAdvisor');

const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

// ========================
// RBAC ROLES & LEAST PRIVILEGE MATRIX (SLIDE 2)
// ========================
const ROLE_LABELS = {
  super_admin: 'Quản trị cấp cao (Super Admin)',
  editor: 'Biên tập & Vận hành (Editor)',
  auditor: 'Kiểm toán An ninh (Auditor)',
  customer: 'Khách hàng (Customer)'
};

const ROLE_PERMISSIONS = {
  super_admin: ['admin:access', 'orders:read', 'orders:write', 'products:read', 'products:write', 'support:read', 'support:write', 'users:read', 'users:write', 'security:read', 'security:write', 'backups:write'],
  editor: ['admin:access', 'orders:read', 'orders:write', 'products:read', 'products:write', 'support:read', 'support:write'],
  auditor: ['admin:access', 'orders:read', 'products:read', 'support:read', 'users:read', 'security:read'],
  customer: ['store:shop']
};

function hasPermission(user, perm) {
  if (!user || !user.role) return false;
  const role = user.role === 'admin' ? 'super_admin' : user.role;
  const perms = ROLE_PERMISSIONS[role] || [];
  return perms.includes(perm);
}

// ========================
// PASSWORD HASHING (SCRYPT + SALT)
// ========================
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !String(storedHash).includes(':')) return false;
  const [salt, keyHex] = String(storedHash).split(':');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

function createSeedUsers() {
  const adminHash = hashPassword('ChronoAdmin@2026!');
  const editorHash = hashPassword('ChronoEditor@2026!');
  const auditorHash = hashPassword('ChronoAudit@2026!');
  const custHash = hashPassword('User@1234');
  const nowIso = new Date().toISOString();
  return [
    {
      id: 1,
      username: 'admin',
      fullName: 'Tạ Huy Hoàng',
      email: 'admin@chronoluxe.vn',
      role: 'super_admin',
      authProvider: 'local',
      active: true,
      passwordHash: adminHash,
      passwordHistory: [adminHash],
      passwordChangedAt: nowIso,
      mfaEnabled: true,
      mfaSecret: 'JBSWY3DPEHPK3PXPCHRONO26',
      mfaBackupCodes: ['H8K4-9P2M', 'Q3W7-5N8X', 'R6T2-4V9C', 'B9D5-7L1F', 'M2J8-6Z3K', 'X5N1-8H4Q'],
      lastReviewedAt: nowIso,
      createdAt: '2026-11-01T08:00:00.000Z'
    },
    {
      id: 2,
      username: 'bientap',
      fullName: 'Trần Hoàng Yến (Biên tập & Kho)',
      email: 'editor@chronoluxe.vn',
      role: 'editor',
      authProvider: 'local',
      active: true,
      passwordHash: editorHash,
      passwordHistory: [editorHash],
      passwordChangedAt: nowIso,
      mfaEnabled: true,
      mfaSecret: 'NB2W45DFOIZA2026CHRONOED',
      mfaBackupCodes: ['ED26-1101', 'ED26-2202', 'ED26-3303', 'ED26-4404'],
      lastReviewedAt: nowIso,
      createdAt: '2026-11-02T08:00:00.000Z'
    },
    {
      id: 3,
      username: 'kiemtoan',
      fullName: 'Phạm Đức Anh (Kiểm toán An ninh)',
      email: 'auditor@chronoluxe.vn',
      role: 'auditor',
      authProvider: 'local',
      active: true,
      passwordHash: auditorHash,
      passwordHistory: [auditorHash],
      passwordChangedAt: nowIso,
      mfaEnabled: true,
      mfaSecret: 'KRSXG5CTMVRXEZLU2026AUDI',
      mfaBackupCodes: ['AU26-9101', 'AU26-9202', 'AU26-9303', 'AU26-9404'],
      lastReviewedAt: nowIso,
      createdAt: '2026-11-03T08:00:00.000Z'
    },
    {
      id: 4,
      username: 'khachhang',
      fullName: 'Nguyễn Minh Quân',
      email: 'khachhang@chronoluxe.vn',
      role: 'customer',
      authProvider: 'local',
      active: true,
      passwordHash: custHash,
      passwordHistory: [custHash],
      passwordChangedAt: nowIso,
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
      addresses: [
        {
          id: 'ADDR-SEED01',
          recipientName: 'Nguyễn Minh Quân',
          phone: '0901234567',
          city: 'Hà Nội',
          addressDetail: '88 Lý Thường Kiệt, Quận Hoàn Kiếm',
          label: 'Nhà riêng',
          isDefault: true
        }
      ],
      savedVouchers: ['CHRONO10', 'FREESHIP'],
      lastReviewedAt: nowIso,
      createdAt: '2026-11-05T08:00:00.000Z'
    }
  ];
}

const PROMO_CODES = {
  CHRONO10: {
    code: 'CHRONO10',
    type: 'percent',
    value: 10,
    maxDiscount: 2500000,
    minOrder: 3000000,
    description: 'Giảm 10% (tối đa 2.500.000 ₫) cho đơn từ 3.000.000 ₫'
  },
  LUXE500: {
    code: 'LUXE500',
    type: 'fixed',
    value: 500000,
    minOrder: 10000000,
    description: 'Giảm trực tiếp 500.000 ₫ cho đơn từ 10.000.000 ₫'
  },
  VIP2026: {
    code: 'VIP2026',
    type: 'fixed',
    value: 1500000,
    minOrder: 20000000,
    description: 'Ưu đãi khách hàng VIP giảm 1.500.000 ₫ đơn từ 20.000.000 ₫'
  },
  FREESHIP: {
    code: 'FREESHIP',
    type: 'freeship',
    value: 0,
    minOrder: 0,
    description: 'Miễn phí vận chuyển hỏa tốc toàn quốc'
  }
};

const SEED_PRODUCTS = [
  {
    id: 1,
    sku: 'CL-SK-4R35',
    name: 'Seiko Presage Cocktail Time Skydiving',
    brand: 'Seiko',
    category: 'Cơ Tự Động',
    badge: 'Bán chạy',
    price: 11500000,
    originalPrice: 13500000,
    stock: 12,
    sold: 46,
    rating: 4.9,
    reviewsCount: 3,
    image: 'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1509048191080-d2984bad6ae5?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Lấy cảm hứng từ ly cocktail Skydiving với mặt số xanh băng dập vân sunburst cuốn hút dưới mọi góc ánh sáng. Bộ máy cơ Caliber 4R35 chuẩn mực Nhật Bản, hỗ trợ lên cót tay và dừng kim giây hacking stop.',
    highlights: [
      'Mặt số chải tia Sunburst 7 lớp phản xạ ánh sáng cực sâu',
      'Nắp đáy lộ cơ (Exhibition Caseback) khắc số seri riêng',
      'Bảo hành quốc tế 2 năm + 3 năm tại Chrono Luxe'
    ],
    specs: {
      movement: 'Automatic Caliber 4R35',
      caseSize: '40.5 mm',
      thickness: '11.8 mm',
      glass: 'Hardlex Crystal siêu cong',
      waterResist: '50m (5 ATM)',
      strap: 'Da bê dập vân cá sấu cao cấp',
      powerReserve: '41 giờ',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 101, author: 'Nguyễn Minh Quân', rating: 5, comment: 'Mặt số ngoài đời đẹp hơn ảnh rất nhiều, giao hàng bọc chống sốc cẩn thận.', date: '2026-11-12', verified: true },
      { id: 102, author: 'Trần Quốc Bảo', rating: 5, comment: 'Kim trôi mượt, sai số chỉ khoảng +3s/ngày. Rất đáng tiền trong phân khúc.', date: '2026-11-04', verified: true },
      { id: 103, author: 'Phạm Hoàng Nam', rating: 4.5, comment: 'Đeo rất ôm tay, hợp với sơ mi công sở.', date: '2026-10-28', verified: true }
    ]
  },
  {
    id: 2,
    sku: 'CL-TS-PM80',
    name: 'Tissot Le Locle Powermatic 80 Heritage',
    brand: 'Tissot',
    category: 'Dress Watch',
    badge: 'Swiss Made',
    price: 17800000,
    originalPrice: 20500000,
    stock: 8,
    sold: 52,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Biểu tượng lịch lãm của nghệ thuật chế tác đồng hồ Thụy Sĩ từ cái nôi Le Locle. Họa tiết Guilloche Clous de Paris kinh điển kết hợp cọc số La Mã cổ điển và cỗ máy trữ cót lên đến 80 giờ.',
    highlights: [
      'Trữ cót vượt trội 80 giờ (hơn 3 ngày không cần đeo)',
      'Dây tóc Nivachron™ kháng từ trường hiện đại',
      'Khóa bướm chống gãy dây cao cấp bằng thép 316L'
    ],
    specs: {
      movement: 'Powermatic 80.111 Automatic',
      caseSize: '39.3 mm',
      thickness: '9.8 mm',
      glass: 'Kính Sapphire chống trầy',
      waterResist: '30m (3 ATM)',
      strap: 'Thép không gỉ 316L mắt nhỏ',
      powerReserve: '80 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 201, author: 'Lê Đức Thịnh', rating: 5, comment: 'Thứ 6 tháo ra thứ 2 đeo lại vẫn chạy đúng giờ, quá tiện lợi.', date: '2026-11-15', verified: true },
      { id: 202, author: 'Vũ Anh Tuấn', rating: 5, comment: 'Chế tác tinh xảo, giấy tờ thẻ bảo hành quốc tế đầy đủ.', date: '2026-11-01', verified: true }
    ]
  },
  {
    id: 3,
    sku: 'CL-CS-GA21',
    name: 'Casio G-Shock CasiOak All Black GA-2100',
    brand: 'Casio',
    category: 'Thể Thao',
    badge: 'Giá tốt',
    price: 3200000,
    originalPrice: 3800000,
    stock: 25,
    sold: 120,
    rating: 4.8,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1542496658-e33a6d0d50f6?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1542496658-e33a6d0d50f6?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Thiết kế bát giác thanh mảnh huyền thoại với cấu trúc Carbon Core Guard siêu bền bỉ, chống va đập cực hạn và khả năng kháng nước 200m phù hợp mọi hoạt động thể thao.',
    highlights: [
      'Vỏ gia cường sợi Carbon siêu nhẹ chỉ 51g',
      'Đèn LED kép Super Illuminator chiếu sáng ban đêm',
      '31 múi giờ thế giới, bấm giờ thể thao 1/100 giây'
    ],
    specs: {
      movement: 'Quartz Module 5611',
      caseSize: '45.4 mm',
      thickness: '11.8 mm',
      glass: 'Kính khoáng Mineral Glass',
      waterResist: '200m (20 ATM)',
      strap: 'Nhựa sinh học dẻo bền bỉ',
      powerReserve: 'Pin 3 năm',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 301, author: 'Đặng Huy Hoàng', rating: 5, comment: 'Đeo đi bơi đi phượt thoải mái, nhìn rất ngầu và gọn tay.', date: '2026-11-18', verified: true },
      { id: 302, author: 'Nguyễn Trung Kiên', rating: 4.5, comment: 'Mỏng hơn hẳn mấy dòng G-Shock cũ, phối đồ casual cực ổn.', date: '2026-10-20', verified: true }
    ]
  },
  {
    id: 4,
    sku: 'CL-CT-ECO47',
    name: 'Citizen Eco-Drive Stiletto Ultra Slim',
    brand: 'Citizen',
    category: 'Năng Lượng Ánh Sáng',
    badge: 'Siêu mỏng',
    price: 6800000,
    originalPrice: 7900000,
    stock: 14,
    sold: 29,
    rating: 4.7,
    reviewsCount: 1,
    image: 'https://images.unsplash.com/photo-1539874754764-5a96559165b0?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1539874754764-5a96559165b0?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Độ mỏng ấn tượng chỉ 4.7mm cùng công nghệ Eco-Drive độc quyền hấp thụ năng lượng từ bất kỳ nguồn sáng nào, loại bỏ hoàn toàn nỗi lo thay pin suốt vòng đời sản phẩm.',
    highlights: [
      'Thân vỏ siêu mỏng 4.7mm lướt êm dưới cổ tay áo vest',
      'Công nghệ Eco-Drive trữ năng lượng tối đa 6 tháng trong bóng tối',
      'Mặt kính Sapphire nguyên khối chống xước tuyệt đối'
    ],
    specs: {
      movement: 'Eco-Drive Solar G870',
      caseSize: '38.0 mm',
      thickness: '4.7 mm',
      glass: 'Sapphire nguyên khối',
      waterResist: '30m (3 ATM)',
      strap: 'Thép không gỉ PVD đen',
      powerReserve: '6 tháng (Sạc ánh sáng)',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 401, author: 'Bùi Văn Hải', rating: 4.7, comment: 'Cực kỳ nhẹ và mỏng, cảm giác như không đeo đồng hồ.', date: '2026-11-08', verified: true }
    ]
  },
  {
    id: 5,
    sku: 'CL-OR-SKEL',
    name: 'Orient Star Classic Skeleton Open Heart',
    brand: 'Orient',
    category: 'Lên Cót Tay',
    badge: 'Tuyệt tác',
    price: 24500000,
    originalPrice: 28000000,
    stock: 4,
    sold: 15,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1614164185128-e4ec99c436d7?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1614164185128-e4ec99c436d7?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Tuyệt tác lộ cơ Skeleton phô diễn từng chuyển động nhịp nhàng của bánh xe cân bằng, kim báo năng lượng cót ở góc 12 giờ và bánh xe thoát bằng công nghệ MEMS tiên tiến.',
    highlights: [
      'Bộ máy In-house F8B62 hoàn thiện vân Geneva tinh xảo',
      'Kim nung xanh thủ công kết hợp vành gai Silicone siêu nhẹ',
      'Kính Sapphire cong hai mặt phủ AR chống chói lóa'
    ],
    specs: {
      movement: 'In-house F8B62 Hand-winding',
      caseSize: '38.8 mm',
      thickness: '10.6 mm',
      glass: 'Dual Curved Sapphire AR',
      waterResist: '50m (5 ATM)',
      strap: 'Da cá sấu thủ công khâu tay',
      powerReserve: '70 giờ',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 501, author: 'Hoàng Gia Huy', rating: 5, comment: 'Ngắm bộ máy chuyển động mỗi ngày thật sự mê hoặc. Đẳng cấp sưu tầm!', date: '2026-11-19', verified: true },
      { id: 502, author: 'Ngô Thanh Tùng', rating: 5, comment: 'Chrono Luxe tư vấn rất tận tâm, giao hỏa tốc trong 2 tiếng.', date: '2026-11-02', verified: true }
    ]
  },
  {
    id: 6,
    sku: 'CL-HM-KFM',
    name: 'Hamilton Khaki Field Mechanical 38mm',
    brand: 'Hamilton',
    category: 'Lên Cót Tay',
    badge: 'Huyền thoại',
    price: 15200000,
    originalPrice: 16900000,
    stock: 9,
    sold: 64,
    rating: 4.9,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Chiếc đồng hồ quân đội huyền thoại trung thành với nguyên bản thập niên 1960, vỏ thép phun cát chống lóa kết hợp dạ quang Super-LumiNova và cỗ máy lên cót tay H-50 80 giờ.',
    highlights: [
      'Thân vỏ thép 316L hoàn thiện phun cát mờ kiểu quân sự',
      'Thang đo 24 giờ rõ nét với dạ quang Old Radium cổ điển',
      'Dây vải NATO dệt cao cấp kèm chốt da bền bỉ'
    ],
    specs: {
      movement: 'H-50 Hand-winding Swiss',
      caseSize: '38.0 mm',
      thickness: '9.5 mm',
      glass: 'Sapphire Crystal',
      waterResist: '50m (5 ATM)',
      strap: 'Dây NATO quân đội phối da',
      powerReserve: '80 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 601, author: 'Trịnh Quang Vinh', rating: 5, comment: 'Cảm giác vặn cót mỗi sáng cực kỳ thư giãn, size 38mm chuẩn mực.', date: '2026-11-11', verified: true },
      { id: 602, author: 'Đỗ Mạnh Cường', rating: 4.8, comment: 'Dạ quang sáng, chạy rất ổn định.', date: '2026-10-25', verified: true }
    ]
  },
  {
    id: 7,
    sku: 'CL-OM-SPD',
    name: 'Omega Speedmaster Moonwatch Professional',
    brand: 'Omega',
    category: 'Thể Thao',
    badge: 'Limited',
    price: 168000000,
    originalPrice: 185000000,
    stock: 2,
    sold: 7,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Huyền thoại từng đặt chân lên Mặt Trăng, trang bị cỗ máy Master Chronometer Calibre 3861 đạt chuẩn METAS chống từ trường 15.000 Gauss và chức năng bấm giờ Chronograph.',
    highlights: [
      'Chứng nhận Master Chronometer cao cấp nhất Thụy Sĩ',
      'Vành bezel Tachymeter nhôm anod hóa "Dot over 90"',
      'Chống từ trường vượt trội lên đến 15.000 Gauss'
    ],
    specs: {
      movement: 'Co-Axial Master Chronometer 3861',
      caseSize: '42.0 mm',
      thickness: '13.2 mm',
      glass: 'Sapphire Box-Form chống lóa',
      waterResist: '50m (5 ATM)',
      strap: 'Dây thép 5 mắt đánh xước Satin',
      powerReserve: '50 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 701, author: 'Nguyễn Thành Đạt', rating: 5, comment: 'Giấc mơ bấy lâu nay! Dịch vụ kiểm định chính hãng của shop cực kỳ uy tín.', date: '2026-11-20', verified: true },
      { id: 702, author: 'Lý Minh Khang', rating: 5, comment: 'Đeo lên tay rất đầm và sang trọng.', date: '2026-11-05', verified: true }
    ]
  },
  {
    id: 8,
    sku: 'CL-LG-MCMP',
    name: 'Longines Master Collection Moonphase',
    brand: 'Longines',
    category: 'Dress Watch',
    badge: 'Mới 2026',
    price: 62500000,
    originalPrice: 69000000,
    stock: 5,
    sold: 19,
    rating: 4.9,
    reviewsCount: 1,
    image: 'https://images.unsplash.com/photo-1509048191080-d2984bad6ae5?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1509048191080-d2984bad6ae5?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Vẻ đẹp quý tộc Thụy Sĩ với lịch tuần trăng Moonphase nghệ thuật tại góc 6 giờ, mặt số Barleycorn vân lúa mạch thanh lịch cùng bộ kim thép nung xanh quyến rũ.',
    highlights: [
      'Tính năng lịch tuần trăng Moonphase đồng bộ lịch ngày',
      'Bộ máy L899.5 độc quyền tích hợp dây tóc Silicon',
      'Mặt số vân hạt lúa mạch (Barleycorn) cổ điển'
    ],
    specs: {
      movement: 'Calibre L899.5 Automatic',
      caseSize: '40.0 mm',
      thickness: '11.1 mm',
      glass: 'Sapphire nguyên khối hai mặt',
      waterResist: '30m (3 ATM)',
      strap: 'Da cá sấu nâu khóa gập an toàn',
      powerReserve: '72 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 801, author: 'Trần Hữu Nghĩa', rating: 5, comment: 'Mặt trăng vàng trên nền xanh đêm nhìn cực kỳ tinh tế.', date: '2026-11-14', verified: true }
    ]
  },
  {
    id: 9,
    sku: 'CL-FC-HB310',
    name: 'Frederique Constant Classics Heart Beat',
    brand: 'Frederique Constant',
    category: 'Dress Watch',
    badge: 'Thanh lịch',
    price: 34900000,
    originalPrice: 39500000,
    stock: 6,
    sold: 23,
    rating: 4.8,
    reviewsCount: 1,
    image: 'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1614164185128-e4ec99c436d7?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Cửa sổ Heart Beat đặc trưng tại vị trí 12 giờ cho phép chiêm ngưỡng nhịp đập trái tim bộ máy Thụy Sĩ kết hợp kim mắt ngỗng Breguet và cọc số La Mã cổ điển.',
    highlights: [
      'Thiết kế Open Heart trứ danh của nhà Frederique Constant',
      'Vỏ thép mạ vàng hồng công nghệ PVD 18K bền màu',
      'Hoàn thiện tinh xảo tại Geneva, Thụy Sĩ'
    ],
    specs: {
      movement: 'Calibre FC-310 Automatic',
      caseSize: '40.0 mm',
      thickness: '10.2 mm',
      glass: 'Sapphire lồi chống trầy',
      waterResist: '50m (5 ATM)',
      strap: 'Da bê dập vân nâu sẫm',
      powerReserve: '38 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 901, author: 'Phan Anh Dũng', rating: 4.8, comment: 'Món quà kỷ niệm tuyệt vời, hộp gỗ đi kèm rất sang.', date: '2026-11-09', verified: true }
    ]
  },
  {
    id: 10,
    sku: 'CL-SK-PRO200',
    name: 'Seiko Prospex Diver 200M Save The Ocean',
    brand: 'Seiko',
    category: 'Thể Thao',
    badge: 'Kháng nước 200m',
    price: 13900000,
    originalPrice: 15800000,
    stock: 11,
    sold: 38,
    rating: 4.9,
    reviewsCount: 1,
    image: 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1542496658-e33a6d0d50f6?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Mẫu đồng hồ lặn chuẩn ISO 6425 chuyên nghiệp với mặt số khắc họa đại dương sâu thẳm, vòng bezel xoay đơn hướng 120 khấc và dạ quang LumiBrite siêu sáng.',
    highlights: [
      'Đạt chuẩn đồng hồ lặn chuyên nghiệp ISO 200m',
      'Núm vặn Screw-down chống thấm nước tuyệt đối',
      'Cỗ máy 6R35 nâng cấp trữ cót 70 giờ'
    ],
    specs: {
      movement: 'Automatic Caliber 6R35',
      caseSize: '42.0 mm',
      thickness: '12.5 mm',
      glass: 'Sapphire phủ chống phản quang',
      waterResist: '200m (20 ATM)',
      strap: 'Thép 316L phủ lớp DiaShield chống xước',
      powerReserve: '70 giờ',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 1001, author: 'Võ Minh Triết', rating: 4.9, comment: 'Dạ quang sáng rực trong tối, benzel xoay tách tách rất đã tay.', date: '2026-11-22', verified: true }
    ]
  },
  {
    id: 11,
    sku: 'CL-OR-BMOH',
    name: 'Orient Bambino Open Heart Automatic Classic',
    brand: 'Orient',
    category: 'Cơ Tự Động',
    badge: 'Lộ cơ',
    price: 8900000,
    originalPrice: 10500000,
    stock: 15,
    sold: 58,
    rating: 4.9,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Biểu tượng đồng hồ cơ Nhật Bản với cửa sổ lộ tim Open Heart tinh tế tại góc 9 giờ, kính khoáng siêu cong cổ điển cùng bộ máy In-house F6T22 bền bỉ hỗ trợ lên cót tay.',
    highlights: [
      'Cửa sổ Open Heart khoe trọn chuyển động bánh lắc nhịp nhàng',
      'Kính vòm cổ điển tạo hiệu ứng chiều sâu vintage đặc trưng',
      'Nắp đáy kính trong suốt dễ dàng chiêm ngưỡng rotor tự động'
    ],
    specs: {
      movement: 'In-house Automatic F6T22',
      caseSize: '40.5 mm',
      thickness: '11.8 mm',
      glass: 'Kính khoáng siêu cong Domed',
      waterResist: '30m (3 ATM)',
      strap: 'Da bê nâu cổ điển khâu chỉ tay',
      powerReserve: '40 giờ',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 1101, author: 'Nguyễn Đức Mạnh', rating: 5, comment: 'Thiết kế lộ cơ rất thanh lịch, tầm giá dưới 10 triệu khó mẫu nào vượt qua.', date: '2026-11-24', verified: true },
      { id: 1102, author: 'Trần Minh Khôi', rating: 4.8, comment: 'Dây da mềm, lên tay ôm gọn với sơ mi trắng.', date: '2026-11-10', verified: true }
    ]
  },
  {
    id: 12,
    sku: 'CL-TS-PRX80',
    name: 'Tissot PRX Powermatic 80 Ice Blue Waffle',
    brand: 'Tissot',
    category: 'Cơ Tự Động',
    badge: 'Swiss Made',
    price: 19600000,
    originalPrice: 22800000,
    stock: 10,
    sold: 74,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1612817159949-195b6eb9e31a?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1612817159949-195b6eb9e31a?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Thiết kế vỏ tonneau liền dây thép tích hợp đình đám thập niên 1978 kết hợp mặt số dập vân Tapisserie xanh băng thời thượng và bộ máy Powermatic 80 trữ cót 80 giờ chuẩn Thụy Sĩ.',
    highlights: [
      'Dây thép tích hợp đánh xước phay bắt sáng cực kỳ sắc nét',
      'Mặt số vân ô vuông Waffle xanh băng cuốn hút',
      'Dây tóc Nivachron™ chống từ trường và kháng nước 100m'
    ],
    specs: {
      movement: 'Powermatic 80.111 Automatic',
      caseSize: '40.0 mm',
      thickness: '10.9 mm',
      glass: 'Sapphire phủ chống phản quang AR',
      waterResist: '100m (10 ATM)',
      strap: 'Thép không gỉ 316L liền vỏ khóa bướm',
      powerReserve: '80 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 1201, author: 'Lê Hoàng Sơn', rating: 5, comment: 'Dây thép bắt sáng đẹp không tì vết, đeo đi làm hay đi tiệc đều nổi bật.', date: '2026-11-26', verified: true },
      { id: 1202, author: 'Phạm Tuấn Kiệt', rating: 5, comment: 'Trữ cót 80 giờ cực tiện, đóng gói từ HSTWATCH rất chỉn chu.', date: '2026-11-17', verified: true }
    ]
  },
  {
    id: 13,
    sku: 'CL-CT-ECCH',
    name: 'Citizen Eco-Drive Tsuyosa Solar Chronograph',
    brand: 'Citizen',
    category: 'Năng Lượng Ánh Sáng',
    badge: 'Eco-Drive',
    price: 9400000,
    originalPrice: 11200000,
    stock: 16,
    sold: 41,
    rating: 4.8,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1539874754764-5a96559165b0?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Kết hợp công nghệ Eco-Drive sạc bằng mọi nguồn ánh sáng với tính năng bấm giờ thể thao Chronograph 3 mặt phụ chính xác 1/5 giây, chống nước 100m và kính Sapphire bền bỉ.',
    highlights: [
      'Sạc pin từ ánh sáng tự nhiên và đèn văn phòng, không cần thay pin',
      'Chức năng Chronograph đo tốc độ Tachymeter thể thao',
      'Trữ năng lượng lên tới 9 tháng khi sạc đầy'
    ],
    specs: {
      movement: 'Eco-Drive Caliber B620 Solar',
      caseSize: '41.0 mm',
      thickness: '11.4 mm',
      glass: 'Kính Sapphire chống trầy',
      waterResist: '100m (10 ATM)',
      strap: 'Thép không gỉ 316L đánh phay xước',
      powerReserve: '9 tháng (Sạc ánh sáng)',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 1301, author: 'Đinh Công Minh', rating: 4.8, comment: 'Rất thực dụng, đeo gần như không phải lo lắng chuyện pin hay sai giờ.', date: '2026-11-21', verified: true }
    ]
  },
  {
    id: 14,
    sku: 'CL-SK-SSC81',
    name: 'Seiko Prospex Speedtimer Solar Chronograph',
    brand: 'Seiko',
    category: 'Năng Lượng Ánh Sáng',
    badge: 'Panda Dial',
    price: 16500000,
    originalPrice: 18900000,
    stock: 9,
    sold: 49,
    rating: 4.9,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1619134778706-7015533a6150?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1619134778706-7015533a6150?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Kế thừa di sản Speedtimer 1969 với mặt số Panda trắng – đen kinh điển, vận hành bởi cỗ máy Solar V192 hấp thụ ánh sáng trực tiếp qua 3 mặt phụ bấm giờ và hiển thị mức trữ năng lượng.',
    highlights: [
      'Size 39mm chuẩn mực cổ tay người Việt, lên tay cực kỳ cân đối',
      'Kính Sapphire cong phủ AR chống chói và dạ quang LumiBrite',
      'Pin năng lượng ánh sáng dự trữ tới 6 tháng trong bóng tối'
    ],
    specs: {
      movement: 'Seiko Solar Caliber V192',
      caseSize: '39.0 mm',
      thickness: '13.3 mm',
      glass: 'Curved Sapphire phủ AR',
      waterResist: '100m (10 ATM)',
      strap: 'Thép không gỉ 316L khóa bấm 3 nấc',
      powerReserve: '6 tháng (Sạc ánh sáng)',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 1401, author: 'Hoàng Việt Anh', rating: 5, comment: 'Mặt Panda ngoài đời quá xuất sắc, size 39mm đeo cực kỳ vừa vặn.', date: '2026-11-25', verified: true }
    ]
  },
  {
    id: 15,
    sku: 'CL-FC-SLHW',
    name: 'Frederique Constant Slimline Hand-Wound Gold',
    brand: 'Frederique Constant',
    category: 'Lên Cót Tay',
    badge: 'Swiss Made',
    price: 38500000,
    originalPrice: 44000000,
    stock: 4,
    sold: 14,
    rating: 5.0,
    reviewsCount: 1,
    image: 'https://images.unsplash.com/photo-1594576722512-582bcd46fba3?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1594576722512-582bcd46fba3?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1522312346375-d1a52e2b99b3?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Kiệt tác Dress Watch lên cót tay siêu mỏng chỉ 7.7mm đến từ Geneva, kết hợp vỏ mạ vàng 18K sang trọng, kim lá Leaf thanh mảnh và kim giây rốn tại góc 6 giờ.',
    highlights: [
      'Thân vỏ siêu mỏng 7.7mm dành riêng cho trang phục Vest & Tuxedo',
      'Bộ máy lên cót tay FC-435 hoàn thiện vân Côtes de Genève',
      'Mặt kính Sapphire lồi chống trầy và dây da cá sấu khâu tay'
    ],
    specs: {
      movement: 'Calibre FC-435 Hand-Winding Swiss',
      caseSize: '39.0 mm',
      thickness: '7.7 mm',
      glass: 'Sapphire lồi chống trầy',
      waterResist: '30m (3 ATM)',
      strap: 'Da cá sấu nâu đen cao cấp',
      powerReserve: '42 giờ',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 1501, author: 'Nguyễn Bảo Long', rating: 5, comment: 'Rất mỏng và tinh tế, cảm giác vặn cót tay êm ái chuẩn Thụy Sĩ.', date: '2026-11-27', verified: true }
    ]
  },
  {
    id: 16,
    sku: 'CL-TS-CP01',
    name: 'Cặp Đôi Tissot Tradition Classic Duo (Nam & Nữ)',
    brand: 'Tissot',
    category: 'Đồng Hồ Đôi',
    badge: 'Đồng Hồ Đôi',
    price: 24900000,
    originalPrice: 29500000,
    stock: 7,
    sold: 34,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1518131672697-613becd4fab5?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1518131672697-613becd4fab5?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1587836374828-4dbafa94cf0e?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Bộ đồng hồ đôi Thụy Sĩ sang trọng dành cho lễ cưới, kỷ niệm ngày yêu và quà tặng doanh nhân. Thiết kế đồng bộ mặt số trắng vân Guilloché thanh lịch, vỏ thép mạ vàng hồng ấm áp và hộp gỗ đôi cao cấp.',
    highlights: [
      'Trọn bộ 2 chiếc đồng bộ: Bản Nam 40.0mm & Bản Nữ 28.0mm',
      'Tặng kèm hộp quà đôi gỗ sơn mài & dịch vụ khắc laser tên kỷ niệm',
      'Kính Sapphire nguyên khối chống xước và bảo hành 5 năm cả cặp'
    ],
    specs: {
      movement: 'Swiss Quartz ETA F06.111 (Nam & Nữ)',
      caseSize: 'Nam 40mm / Nữ 28mm',
      thickness: '7.5 mm',
      glass: 'Kính Sapphire nguyên khối',
      waterResist: '30m (3 ATM)',
      strap: 'Da bê dập vân cá sấu nâu đồng bộ',
      powerReserve: 'Pin Thụy Sĩ 3 năm',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 1601, author: 'Trần Quang Minh & Thảo Linh', rating: 5, comment: 'Mua làm quà kỷ niệm ngày cưới, hộp đôi siêu sang và đeo lên tay cực kỳ hợp nhau!', date: '2026-11-28', verified: true },
      { id: 1602, author: 'Lê Thanh Hà', rating: 5, comment: 'Shop khắc tên mặt đáy rất đẹp, giao hỏa tốc đúng hẹn.', date: '2026-11-16', verified: true }
    ]
  },
  {
    id: 17,
    sku: 'CL-LG-CP02',
    name: 'Cặp Đôi Longines La Grande Classique Pair Edition',
    brand: 'Longines',
    category: 'Đồng Hồ Đôi',
    badge: 'Limited Đôi',
    price: 78500000,
    originalPrice: 89000000,
    stock: 3,
    sold: 11,
    rating: 5.0,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1526045431048-f857369baa09?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1526045431048-f857369baa09?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1509048191080-d2984bad6ae5?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Biểu tượng thượng lưu của nhà Longines với độ mỏng ấn tượng chỉ 5.2mm, cọc số La Mã cổ điển và dây thép demi mạ vàng PVD 18K tôn vinh phong thái gắn kết bền lâu cho các cặp đôi.',
    highlights: [
      'Trọn bộ cặp đôi cao cấp: Bản Nam 38.0mm & Bản Nữ 29.0mm',
      'Thân vỏ siêu mỏng 5.2mm ôm trọn cổ tay thanh thoát',
      'Kèm chứng nhận chính hãng quốc tế & hộp trình bày VIP đôi'
    ],
    specs: {
      movement: 'Longines Calibre L420 Swiss Made',
      caseSize: 'Nam 38mm / Nữ 29mm',
      thickness: '5.2 mm',
      glass: 'Sapphire nguyên khối phủ chống lóa',
      waterResist: '30m (3 ATM)',
      strap: 'Thép 316L demi mạ vàng PVD 18K',
      powerReserve: 'Pin Thụy Sĩ 4 năm',
      origin: 'Thụy Sĩ'
    },
    reviews: [
      { id: 1701, author: 'Phạm Hoàng Quân', rating: 5, comment: 'Rất mỏng, nhẹ và đẳng cấp. Vợ mình cực kỳ thích bộ này.', date: '2026-11-29', verified: true }
    ]
  },
  {
    id: 18,
    sku: 'CL-SK-CP03',
    name: 'Cặp Đôi Seiko Presage Zen Garden Couple Automatic',
    brand: 'Seiko',
    category: 'Đồng Hồ Đôi',
    badge: 'Cơ Đôi',
    price: 22400000,
    originalPrice: 26200000,
    stock: 8,
    sold: 27,
    rating: 4.9,
    reviewsCount: 2,
    image: 'https://images.unsplash.com/photo-1548171915-e79a380a2a4b?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1548171915-e79a380a2a4b?auto=format&fit=crop&w=900&q=80',
      'https://images.unsplash.com/photo-1524805444758-089113d48a6d?auto=format&fit=crop&w=900&q=80'
    ],
    description: 'Cặp đồng hồ cơ tự động Nhật Bản lấy cảm hứng từ khu vườn thiền Karesansui với mặt số dập vân sóng cát tinh xảo, kim xanh nung sắc nét và nắp đáy lộ cơ cho cả nam và nữ.',
    highlights: [
      'Cả 2 chiếc đều sử dụng bộ máy cơ Automatic Nhật Bản bền bỉ',
      'Mặt số vân vườn thiền Zen Garden dập nổi thủ công cực tinh tế',
      'Cắt mắt dây miễn phí cho cả cặp tại Boutique Hà Nội & TP.HCM'
    ],
    specs: {
      movement: 'Automatic 4R35 (Nam) & 4R38 (Nữ)',
      caseSize: 'Nam 41mm / Nữ 34mm',
      thickness: '11.2 mm',
      glass: 'Kính Sapphire kép chống trầy',
      waterResist: '30m (3 ATM)',
      strap: 'Thép không gỉ 316L mắt mịn',
      powerReserve: '41 giờ',
      origin: 'Nhật Bản'
    },
    reviews: [
      { id: 1801, author: 'Nguyễn Nhật Minh', rating: 5, comment: 'Hiếm có cặp đồng hồ đôi nào cả nam lẫn nữ đều là máy cơ đẹp đến vậy!', date: '2026-11-30', verified: true }
    ]
  }
];

const SEED_ORDERS = [
  {
    orderId: 'ORD-842190',
    customer: {
      name: 'Nguyễn Hoàng Long',
      phone: '0912345678',
      email: 'hoanglong@example.com',
      address: '128 Phố Huế, Hai Bà Trưng, Hà Nội'
    },
    items: [
      {
        id: 2,
        sku: 'CL-TS-PM80',
        name: 'Tissot Le Locle Powermatic 80 Heritage',
        brand: 'Tissot',
        price: 17800000,
        image: SEED_PRODUCTS[1].image,
        qty: 1
      }
    ],
    subtotal: 17800000,
    discount: 500000,
    promoCode: 'LUXE500',
    shippingFee: 0,
    total: 17300000,
    paymentMethod: 'bank',
    note: 'Giao giờ hành chính, gói quà sang trọng',
    status: 'shipping',
    createdAt: '2026-11-29T09:30:00.000Z',
    statusHistory: [
      { status: 'pending', label: 'Chờ xác nhận', time: '2026-11-29T09:30:00.000Z' },
      { status: 'confirmed', label: 'Đã xác nhận & kiểm định', time: '2026-11-29T10:15:00.000Z' },
      { status: 'shipping', label: 'Đang giao hỏa tốc', time: '2026-11-30T08:00:00.000Z' }
    ]
  },
  {
    orderId: 'ORD-519304',
    customer: {
      name: 'Trần Thảo Vy',
      phone: '0987654321',
      email: 'thaovy@example.com',
      address: '45 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh'
    },
    items: [
      {
        id: 1,
        sku: 'CL-SK-4R35',
        name: 'Seiko Presage Cocktail Time Skydiving',
        brand: 'Seiko',
        price: 11500000,
        image: SEED_PRODUCTS[0].image,
        qty: 1
      }
    ],
    subtotal: 11500000,
    discount: 1150000,
    promoCode: 'CHRONO10',
    shippingFee: 0,
    total: 10350000,
    paymentMethod: 'cod',
    note: '',
    status: 'delivered',
    createdAt: '2026-11-25T14:20:00.000Z',
    statusHistory: [
      { status: 'pending', label: 'Chờ xác nhận', time: '2026-11-25T14:20:00.000Z' },
      { status: 'confirmed', label: 'Đã xác nhận & kiểm định', time: '2026-11-25T15:00:00.000Z' },
      { status: 'shipping', label: 'Đang giao hỏa tốc', time: '2026-11-26T09:00:00.000Z' },
      { status: 'delivered', label: 'Giao hàng thành công', time: '2026-11-26T16:45:00.000Z' }
    ]
  }
];

const SEED_INQUIRIES = [
  {
    id: 1,
    name: 'Lê Quang Hải',
    phone: '0909112233',
    productName: 'Omega Speedmaster Moonwatch Professional',
    preferredDate: '2026-12-03',
    message: 'Muốn đặt lịch xem trực tiếp tại showroom Hà Nội vào chiều thứ 5.',
    status: 'new',
    createdAt: '2026-11-30T11:00:00.000Z'
  }
];

const SEED_AUDIT_LOGS = [
  {
    id: 1,
    actor: 'admin',
    role: 'admin',
    action: 'SYSTEM_INIT',
    target: 'CHRONO LUXE',
    detail: 'Khởi tạo hệ thống cơ sở dữ liệu và cơ chế bảo mật phiên.',
    severity: 'info',
    createdAt: '2026-11-01T08:00:00.000Z'
  }
];

const SEED_SUPPORT_TICKETS = [
  {
    ticketId: 'SUP-202601',
    name: 'Phạm Quốc Hưng',
    phone: '0918223344',
    email: 'quochung@example.com',
    topic: 'Bảo hành & Lau dầu',
    orderId: 'ORD-519304',
    message: 'Cho mình hỏi thủ tục gửi đồng hồ Seiko Presage đi lau dầu miễn phí năm đầu tại chi nhánh Hà Nội.',
    status: 'open',
    createdAt: '2026-11-30T15:20:00.000Z'
  }
];

const SEED_SECURITY_INCIDENTS = [
  {
    incidentId: 'INC-202601',
    reporterName: 'Hệ thống SIEM Tự động',
    reporterEmail: 'soc@chronoluxe.vn',
    category: 'Đánh giá bảo mật định kỳ',
    severity: 'low',
    description: 'Hoàn tất kiểm tra bản vá Express 4.21.2, EJS 3.1.10 và thiết lập WAF + HSTS + MFA quản trị.',
    status: 'resolved',
    responseNote: 'Đã xác nhận đạt chuẩn 10/10 tiêu chí an toàn web.',
    createdAt: '2026-12-01T08:00:00.000Z'
  }
];

let store = null;
let storeMtimeMs = 0;

function migrateUsersIfNeeded(users) {
  let changed = false;
  const seedUsers = createSeedUsers();
  const nowIso = new Date().toISOString();

  for (const u of users) {
    if (u.role === 'admin') {
      u.role = 'super_admin';
      changed = true;
    }
    if (u.active === undefined) { u.active = true; changed = true; }
    if (!u.authProvider) { u.authProvider = 'local'; changed = true; }
    if (!Array.isArray(u.passwordHistory)) {
      u.passwordHistory = u.passwordHash ? [u.passwordHash] : [];
      changed = true;
    }
    if (!u.passwordChangedAt) { u.passwordChangedAt = u.createdAt || nowIso; changed = true; }
    if (!u.lastReviewedAt) { u.lastReviewedAt = nowIso; changed = true; }
    if (!Array.isArray(u.addresses)) { u.addresses = []; changed = true; }
    if (!Array.isArray(u.savedVouchers)) { u.savedVouchers = ['CHRONO10']; changed = true; }

    // Đảm bảo tài khoản quản trị mặc định luôn có MFA + mật khẩu mạnh > 12 ký tự
    if (u.username === 'admin') {
      if (!u.fullName || /nguyễn\s+(quang|anh)\s+minh/i.test(u.fullName)) {
        u.fullName = 'Tạ Huy Hoàng';
        changed = true;
      }
      if (!u.mfaEnabled || !u.mfaSecret) {
        u.mfaEnabled = true;
        u.mfaSecret = 'JBSWY3DPEHPK3PXPCHRONO26';
        u.mfaBackupCodes = ['CL26-A101', 'CL26-B202', 'CL26-C303', 'CL26-D404', 'CL26-E505', 'CL26-F606'];
        changed = true;
      }
      // Nâng cấp mật khẩu demo cũ (Admin@123 chỉ 9 ký tự) lên ChronoAdmin@2026! (>12 ký tự)
      if (verifyPassword('Admin@123', u.passwordHash)) {
        const strongHash = hashPassword('ChronoAdmin@2026!');
        u.passwordHash = strongHash;
        u.passwordHistory = [strongHash];
        u.passwordChangedAt = nowIso;
        changed = true;
      }
    }
  }

  // Đảm bảo có đủ 2 tài khoản RBAC mẫu (bientap & kiemtoan) để demo Least Privilege
  for (const seed of seedUsers) {
    if (!users.some(u => u.username === seed.username)) {
      const maxId = users.reduce((m, u) => Math.max(m, u.id || 0), 0);
      users.push({ ...seed, id: maxId + 1 });
      changed = true;
    }
  }
  return changed;
}

function migrateProductsIfNeeded(products) {
  let changed = false;
  const existingSkus = new Set(products.map(p => String(p.sku || '').toUpperCase()));
  for (const seed of SEED_PRODUCTS) {
    const skuKey = String(seed.sku || '').toUpperCase();
    if (skuKey && !existingSkus.has(skuKey)) {
      const maxId = products.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0);
      const targetId = products.some(p => Number(p.id) === Number(seed.id)) ? maxId + 1 : seed.id;
      products.push(structuredClone({ ...seed, id: targetId }));
      existingSkus.add(skuKey);
      changed = true;
    }
  }
  return changed;
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const stat = fs.statSync(STORE_PATH);
      if (store && stat.mtimeMs === storeMtimeMs) {
        return store;
      }
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      store = JSON.parse(raw);
      storeMtimeMs = stat.mtimeMs;
      let needsSave = false;
      if (!Array.isArray(store.products)) {
        store.products = structuredClone(SEED_PRODUCTS);
        needsSave = true;
      } else if (migrateProductsIfNeeded(store.products)) {
        needsSave = true;
      }
      if (!Array.isArray(store.orders)) { store.orders = structuredClone(SEED_ORDERS); needsSave = true; }
      if (!Array.isArray(store.inquiries)) { store.inquiries = structuredClone(SEED_INQUIRIES); needsSave = true; }
      if (!Array.isArray(store.users) || store.users.length === 0) {
        store.users = createSeedUsers();
        needsSave = true;
      } else if (migrateUsersIfNeeded(store.users)) {
        needsSave = true;
      }
      if (!Array.isArray(store.auditLogs)) {
        store.auditLogs = structuredClone(SEED_AUDIT_LOGS);
        needsSave = true;
      }
      if (!Array.isArray(store.supportTickets)) {
        store.supportTickets = structuredClone(SEED_SUPPORT_TICKETS);
        needsSave = true;
      }
      if (!Array.isArray(store.securityIncidents)) {
        store.securityIncidents = structuredClone(SEED_SECURITY_INCIDENTS);
        needsSave = true;
      }
      if (needsSave) saveStore();
      return store;
    } catch (err) {
      console.error('Lỗi đọc store.json, khởi tạo lại dữ liệu mặc định:', err.message);
    }
  }
  store = {
    products: structuredClone(SEED_PRODUCTS),
    orders: structuredClone(SEED_ORDERS),
    inquiries: structuredClone(SEED_INQUIRIES),
    users: createSeedUsers(),
    auditLogs: structuredClone(SEED_AUDIT_LOGS),
    supportTickets: structuredClone(SEED_SUPPORT_TICKETS),
    securityIncidents: structuredClone(SEED_SECURITY_INCIDENTS)
  };
  saveStore();
  return store;
}

function saveStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
  try {
    storeMtimeMs = fs.statSync(STORE_PATH).mtimeMs;
  } catch {
    storeMtimeMs = Date.now();
  }
}

function invalidateCache() {
  store = null;
  storeMtimeMs = 0;
}

const ALLOWED_PAYMENT_METHODS = new Set(['cod', 'bank', 'installment']);
const SHIPPING_METHODS = {
  standard: { label: 'Giao tiêu chuẩn có bảo hiểm (1-3 ngày)', fee: 50000, freeThreshold: 5000000 },
  express: { label: 'Giao hỏa tốc nội thành 2 giờ', fee: 100000, freeThreshold: Infinity },
  pickup: { label: 'Nhận trực tiếp tại Boutique HN / TP.HCM', fee: 0, freeThreshold: 0 }
};

const TICKET_STATUS_LABELS = {
  open: 'Mới tiếp nhận',
  processing: 'Đang xử lý',
  resolved: 'Đã giải quyết'
};

function sanitizeImageUrl(url, fallback = '/images/watch-placeholder.svg') {
  const cleaned = String(url || '').trim();
  if (!cleaned) return fallback;
  if (/^(https?:\/\/|\/)/i.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

function isValidPhone(phone) {
  const cleaned = String(phone || '').trim();
  return /^(0|\+84)[0-9\s.-]{8,14}$/.test(cleaned);
}

function computePromo(codeInput, subtotal) {
  const code = String(codeInput || '').trim().toUpperCase();
  if (!code) return { valid: false, code: '', discount: 0, freeship: false, message: 'Vui lòng nhập mã giảm giá' };
  const promo = PROMO_CODES[code];
  if (!promo) {
    return { valid: false, code, discount: 0, freeship: false, message: `Mã "${code}" không tồn tại hoặc đã hết hạn` };
  }
  if (subtotal < promo.minOrder) {
    return {
      valid: false,
      code,
      discount: 0,
      freeship: false,
      message: `Mã ${code} áp dụng cho đơn từ ${promo.minOrder.toLocaleString('vi-VN')} ₫`
    };
  }
  let discount = 0;
  let freeship = false;
  if (promo.type === 'percent') {
    discount = Math.round((subtotal * promo.value) / 100);
    if (promo.maxDiscount) discount = Math.min(discount, promo.maxDiscount);
  } else if (promo.type === 'fixed') {
    discount = promo.value;
  } else if (promo.type === 'freeship') {
    freeship = true;
  }
  return {
    valid: true,
    code,
    discount,
    freeship,
    description: promo.description,
    message: promo.description
  };
}

const STATUS_LABELS = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận & kiểm định',
  shipping: 'Đang giao hỏa tốc',
  delivered: 'Giao hàng thành công',
  cancelled: 'Đã hủy đơn'
};

const INQUIRY_STATUS_LABELS = {
  new: 'Mới tiếp nhận',
  contacted: 'Đã liên hệ',
  completed: 'Đã hoàn tất'
};

module.exports = {
  PROMO_CODES,
  STATUS_LABELS,
  INQUIRY_STATUS_LABELS,
  TICKET_STATUS_LABELS,
  SHIPPING_METHODS,
  ALLOWED_PAYMENT_METHODS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  hasPermission,
  invalidateCache,
  isValidPhone,
  sanitizeImageUrl,

  getAll: (query = {}) => {
    const data = ensureStore();
    let result = [...data.products];
    const { search, brand, category, origin, strap, priceRange, inStock, sort } = query;

    if (search) {
      const q = search.toLowerCase().trim();
      result = result.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.badge && p.badge.toLowerCase().includes(q)) ||
        (p.specs?.movement && p.specs.movement.toLowerCase().includes(q)) ||
        (p.specs?.strap && p.specs.strap.toLowerCase().includes(q)) ||
        (p.specs?.waterResist && p.specs.waterResist.toLowerCase().includes(q)) ||
        (p.specs?.origin && p.specs.origin.toLowerCase().includes(q))
      );
    }

    if (brand && brand !== 'all') {
      result = result.filter(p => p.brand.toLowerCase() === brand.toLowerCase());
    }

    if (category && category !== 'all') {
      result = result.filter(p => (p.category || '').toLowerCase() === category.toLowerCase());
    }

    if (origin && origin !== 'all') {
      const o = origin.toLowerCase().trim();
      if (o === 'swiss') result = result.filter(p => /thụy/i.test(p.specs?.origin || ''));
      else if (o === 'japan') result = result.filter(p => /nhật/i.test(p.specs?.origin || ''));
    }

    if (strap && strap !== 'all') {
      const st = strap.toLowerCase().trim();
      if (st === 'leather') result = result.filter(p => /\bda\b/i.test(p.specs?.strap || ''));
      else if (st === 'steel') result = result.filter(p => /thép|kim loại/i.test(p.specs?.strap || ''));
    }

    if (priceRange && priceRange !== 'all') {
      if (priceRange === 'under-10') result = result.filter(p => p.price < 10000000);
      else if (priceRange === '10-20') result = result.filter(p => p.price >= 10000000 && p.price <= 20000000);
      else if (priceRange === '20-50') result = result.filter(p => p.price > 20000000 && p.price <= 50000000);
      else if (priceRange === 'over-50') result = result.filter(p => p.price > 50000000);
    }

    if (inStock === 'true' || inStock === '1') {
      result = result.filter(p => (p.stock ?? 0) > 0);
    }

    if (sort === 'price-asc') {
      result.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      result.sort((a, b) => b.price - a.price);
    } else if (sort === 'rating') {
      result.sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);
    } else if (sort === 'bestseller') {
      result.sort((a, b) => (b.sold || 0) - (a.sold || 0));
    } else if (sort === 'discount') {
      result.sort((a, b) => {
        const da = a.originalPrice ? (a.originalPrice - a.price) / a.originalPrice : 0;
        const db = b.originalPrice ? (b.originalPrice - b.price) / b.originalPrice : 0;
        return db - da;
      });
    }

    return result;
  },

  getBrands: () => {
    const data = ensureStore();
    return [...new Set(data.products.map(p => p.brand))].sort();
  },

  getCategories: () => {
    const data = ensureStore();
    return [...new Set(data.products.map(p => p.category).filter(Boolean))];
  },

  getById: (id) => {
    const data = ensureStore();
    return data.products.find(p => p.id === Number(id));
  },

  getRelated: (product, limit = 4) => {
    const data = ensureStore();
    if (!product) return [];
    const others = data.products.filter(p => p.id !== product.id);
    const scored = others.map(p => ({
      product: p,
      score: (p.brand === product.brand ? 3 : 0) + (p.category === product.category ? 2 : 0)
    }));
    scored.sort((a, b) => b.score - a.score || (b.product.sold || 0) - (a.product.sold || 0));
    return scored.slice(0, limit).map(s => s.product);
  },

  addProduct: (payload) => {
    const data = ensureStore();
    const maxId = data.products.reduce((m, p) => Math.max(m, p.id), 0);
    const price = Number(payload.price) || 0;
    const originalPrice = Number(payload.originalPrice) || Math.round(price * 1.15);
    const safeImage = sanitizeImageUrl(payload.image);
    const newProduct = {
      id: maxId + 1,
      sku: (payload.sku || `CL-${String(maxId + 1).padStart(4, '0')}`).trim(),
      name: String(payload.name || '').trim(),
      brand: String(payload.brand || 'Khác').trim(),
      category: String(payload.category || 'Cơ Tự Động').trim(),
      badge: String(payload.badge || 'Mới').trim(),
      price,
      originalPrice: Math.max(originalPrice, price),
      stock: Math.max(0, Number.isFinite(Number(payload.stock)) ? Math.floor(Number(payload.stock)) : 5),
      sold: Math.max(0, Number.isFinite(Number(payload.sold)) ? Math.floor(Number(payload.sold)) : 0),
      rating: 5.0,
      reviewsCount: 0,
      image: safeImage,
      gallery: [safeImage],
      description: String(payload.description || 'Đồng hồ chính hãng phân phối độc quyền tại CHRONO LUXE.').trim(),
      highlights: Array.isArray(payload.highlights) && payload.highlights.length
        ? payload.highlights
        : ['Bảo hành chính hãng 5 năm toàn quốc', 'Miễn phí kiểm định bộ máy & thay dầu định kỳ'],
      specs: {
        movement: payload.specs?.movement || payload.movement || 'Automatic Swiss/Japan',
        caseSize: payload.specs?.caseSize || payload.caseSize || '40.0 mm',
        thickness: payload.specs?.thickness || payload.thickness || '10.5 mm',
        glass: payload.specs?.glass || payload.glass || 'Sapphire chống trầy',
        waterResist: payload.specs?.waterResist || payload.waterResist || '50m (5 ATM)',
        strap: payload.specs?.strap || payload.strap || 'Thép 316L / Da cao cấp',
        powerReserve: payload.specs?.powerReserve || payload.powerReserve || '48 giờ',
        origin: payload.specs?.origin || payload.origin || 'Thụy Sĩ'
      },
      reviews: []
    };
    data.products.unshift(newProduct);
    saveStore();
    return newProduct;
  },

  add: function (payload) {
    return this.addProduct(payload);
  },

  updateProduct: (id, payload) => {
    const data = ensureStore();
    const index = data.products.findIndex(p => p.id === Number(id));
    if (index === -1) return null;
    const current = data.products[index];
    const price = payload.price !== undefined ? Number(payload.price) : current.price;
    const originalPrice = payload.originalPrice !== undefined ? Number(payload.originalPrice) : current.originalPrice;

    const updated = {
      ...current,
      name: payload.name !== undefined ? String(payload.name).trim() : current.name,
      sku: payload.sku !== undefined ? String(payload.sku).trim() : current.sku,
      brand: payload.brand !== undefined ? String(payload.brand).trim() : current.brand,
      category: payload.category !== undefined ? String(payload.category).trim() : current.category,
      badge: payload.badge !== undefined ? String(payload.badge).trim() : current.badge,
      price,
      originalPrice: Math.max(originalPrice, price),
      stock: payload.stock !== undefined ? Math.max(0, Math.floor(Number(payload.stock))) : current.stock,
      image: payload.image !== undefined && String(payload.image).trim()
        ? sanitizeImageUrl(payload.image, current.image)
        : current.image,
      description: payload.description !== undefined ? String(payload.description).trim() : current.description,
      specs: {
        ...current.specs,
        movement: payload.specs?.movement ?? payload.movement ?? current.specs.movement,
        caseSize: payload.specs?.caseSize ?? payload.caseSize ?? current.specs.caseSize,
        thickness: payload.specs?.thickness ?? payload.thickness ?? current.specs.thickness,
        glass: payload.specs?.glass ?? payload.glass ?? current.specs.glass,
        waterResist: payload.specs?.waterResist ?? payload.waterResist ?? current.specs.waterResist,
        strap: payload.specs?.strap ?? payload.strap ?? current.specs.strap,
        powerReserve: payload.specs?.powerReserve ?? payload.powerReserve ?? current.specs.powerReserve,
        origin: payload.specs?.origin ?? payload.origin ?? current.specs.origin
      }
    };
    if (updated.gallery && updated.gallery.length > 0) {
      updated.gallery[0] = updated.image;
    } else {
      updated.gallery = [updated.image];
    }

    data.products[index] = updated;
    saveStore();
    return updated;
  },

  deleteProduct: (id) => {
    const data = ensureStore();
    const index = data.products.findIndex(p => p.id === Number(id));
    if (index === -1) return false;
    data.products.splice(index, 1);
    saveStore();
    return true;
  },

  addReview: (productId, { author, rating, comment }) => {
    const data = ensureStore();
    const product = data.products.find(p => p.id === Number(productId));
    if (!product) return null;
    if (!Array.isArray(product.reviews)) product.reviews = [];

    const clampedRating = Math.min(5, Math.max(1, Number(rating) || 5));
    const review = {
      id: Date.now(),
      author: String(author || 'Khách hàng ẩn danh').trim(),
      rating: clampedRating,
      comment: String(comment || '').trim(),
      date: new Date().toISOString().slice(0, 10),
      verified: true
    };
    product.reviews.unshift(review);
    product.reviewsCount = product.reviews.length;
    const avg = product.reviews.reduce((s, r) => s + r.rating, 0) / product.reviews.length;
    product.rating = Number(avg.toFixed(1));
    saveStore();
    return { review, rating: product.rating, reviewsCount: product.reviewsCount };
  },

  validatePromo: (code, subtotal) => {
    return computePromo(code, Number(subtotal) || 0);
  },

  createOrder: ({
    customer,
    items,
    paymentMethod = 'cod',
    shippingMethod = 'standard',
    promoCode = '',
    note = '',
    giftWrap = false,
    invoice = null,
    installmentPlan = null,
    orderIdPrefix = 'ORD',
    freeShippingOverride = false,
    source = 'storefront'
  }) => {
    const data = ensureStore();
    const safePaymentMethod = ALLOWED_PAYMENT_METHODS.has(paymentMethod) ? paymentMethod : 'cod';
    const safeShippingKey = SHIPPING_METHODS[shippingMethod] ? shippingMethod : 'standard';
    const shippingCfg = SHIPPING_METHODS[safeShippingKey];

    // Gộp các sản phẩm trùng ID để kiểm tra tồn kho chính xác, tránh vượt tồn kho
    const STRAP_CATALOG_SERVER = {
      9001: { sku: 'HST-STR-FKM', name: 'Dây cao su lưu hóa FKM cao cấp (đầu cong)', price: 1850000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9002: { sku: 'HST-STR-EPSOM', name: 'Dây da bê Pháp / Da Epsom khâu tay', price: 2450000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9003: { sku: 'HST-STR-ALCANTARA', name: 'Dây da lộn Alcantara nhập khẩu Ý', price: 2650000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9004: { sku: 'HST-STR-ALLIGATOR', name: 'Dây da cá sấu Pháp (Alligator) khâu tay', price: 3950000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9005: { sku: 'HST-STR-SOLID316L', name: 'Dây thép 316L / Titanium đúc đặc nguyên khối', price: 4500000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9006: { sku: 'HST-STR-HIMALAYA', name: 'Dây da cá sấu Bạch Tạng (Himalaya Alligator)', price: 6500000, brand: 'HST WATCH Studio 3D', allowClasp: true },
      9101: { sku: 'HST-GLS-PA01', name: 'Kính Mát Philippe Auguste Polarized Titanium', price: 3250000, brand: 'Philippe Auguste', allowClasp: false },
      9102: { sku: 'HST-GLS-DD02', name: 'Kính Mát Diamond D Luxury Aviator Gold', price: 2890000, brand: 'Diamond D', allowClasp: false },
      9103: { sku: 'HST-GLS-JL03', name: 'Kính Mát Jacques Lemans Classic Matte Black', price: 3650000, brand: 'Jacques Lemans', allowClasp: false },
      9201: { sku: 'HST-PEN-PA01', name: 'Bút Ký Cao Cấp Philippe Auguste Executive Gold', price: 2950000, brand: 'Philippe Auguste', allowClasp: false },
      9202: { sku: 'HST-PEN-AT02', name: 'Bút Ký Doanh Nhân Atlantic Swiss Heritage', price: 3450000, brand: 'Atlantic', allowClasp: false }
    };

    const aggregatedMap = new Map();
    const customStraps = [];
    for (const reqItem of items) {
      const prodId = Number(reqItem.id);
      const rawQty = Number(reqItem.qty);
      if (!Number.isInteger(prodId) || !Number.isInteger(rawQty) || rawQty < 1) {
        return { error: 'Dữ liệu sản phẩm hoặc số lượng đặt hàng không hợp lệ.' };
      }
      if (STRAP_CATALOG_SERVER[prodId]) {
        const baseStrap = STRAP_CATALOG_SERVER[prodId];
        const claspExtra = baseStrap.allowClasp && reqItem.claspType === 'butterfly' ? 650000 : 0;
        const safeName = String(reqItem.name || baseStrap.name).trim().slice(0, 140);
        customStraps.push({
          id: prodId,
          sku: baseStrap.sku,
          name: safeName,
          brand: baseStrap.brand || 'HST WATCH Studio 3D',
          price: baseStrap.price + claspExtra,
          image: sanitizeImageUrl(reqItem.image, '/images/hst-emblem.png'),
          qty: rawQty
        });
      } else {
        aggregatedMap.set(prodId, (aggregatedMap.get(prodId) || 0) + rawQty);
      }
    }

    const verifiedItems = [...customStraps];
    for (const [prodId, qty] of aggregatedMap.entries()) {
      const prod = data.products.find(p => p.id === prodId);
      if (!prod) {
        return { error: `Sản phẩm ID #${prodId} không còn tồn tại trong hệ thống.` };
      }
      if (prod.stock < qty) {
        return { error: `Mẫu "${prod.name}" chỉ còn ${prod.stock} chiếc trong kho.` };
      }
      verifiedItems.push({
        id: prod.id,
        sku: prod.sku,
        name: prod.name,
        brand: prod.brand,
        price: prod.price,
        image: prod.image,
        qty
      });
    }

    const subtotal = verifiedItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    const promoRes = promoCode ? computePromo(promoCode, subtotal) : { valid: false, discount: 0, freeship: false, code: '' };
    const discount = promoRes.valid ? promoRes.discount : 0;
    const baseShipping = freeShippingOverride || subtotal >= shippingCfg.freeThreshold ? 0 : shippingCfg.fee;
    const shippingFee = promoRes.freeship ? 0 : baseShipping;
    const total = Math.max(0, subtotal - discount + shippingFee);

    // Chuẩn hóa hóa đơn VAT & gói trả góp (nếu có)
    const cleanInvoice = invoice && invoice.needed
      ? {
          needed: true,
          companyName: String(invoice.companyName || '').trim(),
          taxCode: String(invoice.taxCode || '').trim()
        }
      : null;

    let cleanInstallment = null;
    if (safePaymentMethod === 'installment') {
      const allowedMonths = [3, 6, 9, 12];
      const months = allowedMonths.includes(Number(installmentPlan?.months)) ? Number(installmentPlan.months) : 6;
      const bank = String(installmentPlan?.bank || 'Techcombank').trim();
      cleanInstallment = {
        bank,
        months,
        monthlyAmount: Math.round(total / months)
      };
    }

    // Trừ tồn kho & tăng lượt bán
    for (const item of verifiedItems) {
      const prod = data.products.find(p => p.id === item.id);
      if (prod) {
        prod.stock = Math.max(0, prod.stock - item.qty);
        prod.sold = (prod.sold || 0) + item.qty;
      }
    }

    let orderId;
    do {
      orderId = orderIdPrefix === 'HST'
        ? 'HST-2026' + Math.floor(1000 + Math.random() * 9000)
        : 'ORD-' + Math.floor(100000 + Math.random() * 900000);
    } while (data.orders.some(o => o.orderId === orderId));

    const now = new Date().toISOString();
    const fullAddress = customer.city
      ? `${String(customer.address).trim()}, ${String(customer.city).trim()}`
      : String(customer.address).trim();

    const order = {
      orderId,
      userId: customer.userId || null,
      customer: {
        name: String(customer.name).trim(),
        phone: String(customer.phone).trim(),
        email: String(customer.email || '').trim(),
        city: String(customer.city || '').trim(),
        address: fullAddress
      },
      items: verifiedItems,
      subtotal,
      discount,
      promoCode: promoRes.valid ? promoRes.code : '',
      shippingMethod: safeShippingKey,
      shippingMethodLabel: shippingCfg.label,
      shippingFee,
      total,
      paymentMethod: safePaymentMethod,
      giftWrap: Boolean(giftWrap),
      invoice: cleanInvoice,
      installmentPlan: cleanInstallment,
      note: String(note || '').trim(),
      source: String(source || 'storefront'),
      status: 'pending',
      createdAt: now,
      statusHistory: [
        { status: 'pending', label: STATUS_LABELS.pending, time: now }
      ]
    };

    data.orders.unshift(order);
    saveStore();
    return { order };
  },

  getOrders: (query = '') => {
    const data = ensureStore();
    let list = [...data.orders];
    const q = String(query || '').trim().toLowerCase();
    if (q) {
      list = list.filter(o =>
        o.orderId.toLowerCase().includes(q) ||
        o.customer.phone.toLowerCase().includes(q) ||
        o.customer.name.toLowerCase().includes(q)
      );
    }
    return list;
  },

  getOrderById: (orderId) => {
    const data = ensureStore();
    return data.orders.find(o => o.orderId.toLowerCase() === String(orderId).trim().toLowerCase());
  },

  updateOrderStatus: (orderId, newStatus, { actor = 'admin', adminNote = '' } = {}) => {
    const data = ensureStore();
    const order = data.orders.find(o => o.orderId.toLowerCase() === String(orderId).trim().toLowerCase());
    if (!order || !STATUS_LABELS[newStatus]) {
      return { error: 'Mã đơn hoặc trạng thái không hợp lệ' };
    }
    const prevStatus = order.status;
    if (prevStatus === newStatus && !adminNote) {
      return { order };
    }

    // Khôi phục đơn đã hủy -> kiểm tra và trừ lại tồn kho
    if (prevStatus === 'cancelled' && newStatus !== 'cancelled') {
      for (const item of order.items) {
        const prod = data.products.find(p => p.id === item.id);
        if (!prod || prod.stock < item.qty) {
          return {
            error: `Không thể khôi phục đơn: mẫu "${item.name}" không đủ tồn kho (còn ${prod ? prod.stock : 0} chiếc).`
          };
        }
      }
      for (const item of order.items) {
        const prod = data.products.find(p => p.id === item.id);
        if (prod) {
          prod.stock -= item.qty;
          prod.sold = (prod.sold || 0) + item.qty;
        }
      }
    }

    // Hoàn kho nếu đơn bị hủy từ trạng thái chưa hủy
    if (newStatus === 'cancelled' && prevStatus !== 'cancelled') {
      for (const item of order.items) {
        const prod = data.products.find(p => p.id === item.id);
        if (prod) {
          prod.stock += item.qty;
          prod.sold = Math.max(0, (prod.sold || 0) - item.qty);
        }
      }
    }

    const now = new Date().toISOString();
    order.status = newStatus;
    if (newStatus === 'confirmed') {
      order.confirmedBy = actor;
      order.confirmedAt = now;
    }
    if (adminNote) {
      order.adminNote = String(adminNote).trim();
    }
    order.statusHistory.push({
      status: newStatus,
      label: STATUS_LABELS[newStatus],
      actor,
      note: String(adminNote || '').trim(),
      time: now
    });
    saveStore();
    return { order };
  },

  addInquiry: ({ name, phone, email, productName, preferredDate, message }) => {
    const data = ensureStore();
    const inquiry = {
      id: Date.now(),
      name: String(name || '').trim(),
      phone: String(phone || '').trim(),
      email: String(email || '').trim(),
      productName: String(productName || 'Tư vấn chung').trim(),
      preferredDate: String(preferredDate || '').trim(),
      message: String(message || '').trim(),
      status: 'new',
      createdAt: new Date().toISOString()
    };
    data.inquiries.unshift(inquiry);
    saveStore();
    return inquiry;
  },

  getInquiries: () => {
    const data = ensureStore();
    return [...data.inquiries];
  },

  updateInquiryStatus: (id, newStatus) => {
    const data = ensureStore();
    const inquiry = data.inquiries.find(i => i.id === Number(id));
    if (!inquiry || !INQUIRY_STATUS_LABELS[newStatus]) return null;
    inquiry.status = newStatus;
    saveStore();
    return inquiry;
  },

  getStats: () => {
    const data = ensureStore();
    const activeOrders = data.orders.filter(o => o.status !== 'cancelled');
    const totalRevenue = activeOrders.reduce((s, o) => s + o.total, 0);
    const pendingOrders = data.orders.filter(o => o.status === 'pending').length;
    const totalSold = data.products.reduce((s, p) => s + (p.sold || 0), 0);
    const lowStock = data.products.filter(p => p.stock <= 5).length;

    const brandMap = {};
    for (const p of data.products) {
      brandMap[p.brand] = (brandMap[p.brand] || 0) + (p.sold || 0);
    }
    const brandSales = Object.entries(brandMap)
      .map(([brand, sold]) => ({ brand, sold }))
      .sort((a, b) => b.sold - a.sold);

    return {
      totalRevenue,
      totalOrders: data.orders.length,
      pendingOrders,
      totalProducts: data.products.length,
      totalSold,
      lowStock,
      totalInquiries: data.inquiries.length,
      totalUsers: data.users.length,
      brandSales
    };
  },

  // ========================
  // AUTHENTICATION, OAUTH 2.0, MFA/2FA & RBAC USERS
  // ========================
  hashPassword,
  verifyPassword,

  sanitizeUser: (user) => {
    if (!user) return null;
    const role = user.role === 'admin' ? 'super_admin' : user.role;
    const expiry = mfa.getPasswordExpiryInfo(user.passwordChangedAt || user.createdAt);
    const addresses = Array.isArray(user.addresses) ? user.addresses : [];
    const savedVouchers = Array.isArray(user.savedVouchers) ? user.savedVouchers : [];
    const status = user.status || (user.active === false ? 'disabled' : 'active');
    return {
      id: user.id,
      googleId: user.googleId || '',
      username: user.username,
      fullName: user.fullName,
      email: user.email || '',
      role,
      roleLabel: ROLE_LABELS[role] || role,
      permissions: ROLE_PERMISSIONS[role] || [],
      authProvider: user.authProvider || 'local',
      avatar: user.avatar || '',
      status,
      active: status === 'active' && user.active !== false,
      verifiedAt: user.verifiedAt || null,
      mfaEnabled: Boolean(user.mfaEnabled),
      passwordChangedAt: user.passwordChangedAt || user.createdAt,
      passwordExpiry: expiry,
      addresses,
      savedVouchers,
      hasShippingProfile: addresses.length > 0,
      lastReviewedAt: user.lastReviewedAt || user.createdAt,
      createdAt: user.createdAt
    };
  },

  getUserById: function (id, { includePending = false } = {}) {
    const data = ensureStore();
    const found = data.users.find(u => u.id === Number(id));
    if (!found) return null;
    const status = found.status || (found.active === false ? 'disabled' : 'active');
    if (status === 'disabled') return null;
    if (status === 'pending' && !includePending) return null;
    if (status !== 'pending' && found.active === false) return null;
    return this.sanitizeUser(found);
  },

  getUserRawById: (id) => {
    const data = ensureStore();
    return data.users.find(u => u.id === Number(id)) || null;
  },

  getAllUsersRaw: () => {
    const data = ensureStore();
    return [...data.users];
  },

  listUsers: function () {
    const data = ensureStore();
    return data.users.map(u => this.sanitizeUser(u));
  },

  authenticateUser: function (usernameInput, passwordInput) {
    const data = ensureStore();
    const username = String(usernameInput || '').trim().toLowerCase();
    const password = String(passwordInput || '');
    if (!username || !password) return null;

    const user = data.users.find(
      u => u.username.toLowerCase() === username || (u.email && u.email.toLowerCase() === username)
    );
    if (!user || user.active === false) return null;
    if (!user.passwordHash || !verifyPassword(password, user.passwordHash)) return null;

    return this.sanitizeUser(user);
  },

  registerUser: function ({ username, fullName, email = '', password }) {
    const data = ensureStore();
    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanFullName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');

    if (!/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
      return { error: 'Tên đăng nhập từ 3–30 ký tự, chỉ gồm chữ thường, số và dấu ._-' };
    }
    if (!cleanFullName || cleanFullName.length < 2) {
      return { error: 'Vui lòng nhập họ tên đầy đủ (tối thiểu 2 ký tự).' };
    }
    if (rawPassword.length < 6) {
      return { error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
    }
    if (data.users.some(u => u.username.toLowerCase() === cleanUsername)) {
      return { error: 'Tên đăng nhập này đã tồn tại trong hệ thống.' };
    }
    if (cleanEmail && data.users.some(u => u.email && u.email.toLowerCase() === cleanEmail)) {
      return { error: 'Email này đã được sử dụng cho tài khoản khác.' };
    }

    const maxId = data.users.reduce((m, u) => Math.max(m, u.id), 0);
    const nowIso = new Date().toISOString();
    const pwHash = hashPassword(rawPassword);
    const newUser = {
      id: maxId + 1,
      username: cleanUsername,
      fullName: cleanFullName,
      email: cleanEmail,
      role: 'customer',
      authProvider: 'local',
      active: true,
      passwordHash: pwHash,
      passwordHistory: [pwHash],
      passwordChangedAt: nowIso,
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
      addresses: [],
      savedVouchers: ['CHRONO10'],
      lastReviewedAt: nowIso,
      createdAt: nowIso
    };
    data.users.push(newUser);
    saveStore();

    return { user: this.sanitizeUser(newUser) };
  },

  // Đăng nhập / tự động đăng ký bằng Google hoặc Facebook OAuth 2.0
  upsertOAuthUser: function ({ provider, providerId, email = '', fullName = '', avatar = '' }) {
    const data = ensureStore();
    const cleanProvider = ['google', 'facebook'].includes(provider) ? provider : 'google';
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanProviderId = String(providerId || cleanEmail || crypto.randomBytes(8).toString('hex')).trim();
    const cleanName = String(fullName || (cleanEmail ? cleanEmail.split('@')[0] : `Khách ${cleanProvider}`)).trim();

    let user = data.users.find(
      u =>
        (u.oauthProviderId && u.oauthProviderId === `${cleanProvider}:${cleanProviderId}`) ||
        (cleanEmail && u.email && u.email.toLowerCase() === cleanEmail)
    );

    if (user) {
      if (user.active === false) {
        return { error: 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ quản trị viên.' };
      }
      if (!user.oauthProviderId) user.oauthProviderId = `${cleanProvider}:${cleanProviderId}`;
      if (!user.avatar && avatar) user.avatar = sanitizeImageUrl(avatar, '');
      saveStore();
      return { user: this.sanitizeUser(user), isNew: false };
    }

    const maxId = data.users.reduce((m, u) => Math.max(m, u.id), 0);
    const baseUser = (cleanEmail ? cleanEmail.split('@')[0] : `${cleanProvider}_user`)
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 18) || `${cleanProvider}user`;
    let username = `${baseUser}`;
    let suffix = 1;
    while (data.users.some(u => u.username.toLowerCase() === username)) {
      username = `${baseUser}_${suffix++}`;
    }

    const nowIso = new Date().toISOString();
    const randomPwHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    user = {
      id: maxId + 1,
      username,
      fullName: cleanName,
      email: cleanEmail,
      role: 'customer',
      authProvider: cleanProvider,
      oauthProviderId: `${cleanProvider}:${cleanProviderId}`,
      avatar: avatar ? sanitizeImageUrl(avatar, '') : '',
      active: true,
      passwordHash: randomPwHash,
      passwordHistory: [randomPwHash],
      passwordChangedAt: nowIso,
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
      addresses: [],
      savedVouchers: ['CHRONO10'],
      lastReviewedAt: nowIso,
      createdAt: nowIso
    };
    data.users.push(user);
    saveStore();
    return { user: this.sanitizeUser(user), isNew: true };
  },

  findUserByEmail: function (emailInput) {
    const data = ensureStore();
    const cleanEmail = String(emailInput || '').trim().toLowerCase();
    if (!cleanEmail) return null;
    const found = data.users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
    return found ? this.sanitizeUser(found) : null;
  },

  // Đăng ký chính thức tài khoản Google sau khi đã xác thực thành công mã OTP gửi về Gmail
  registerGoogleAccount: function ({ email, fullName = '' }) {
    const data = ensureStore();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { error: 'Địa chỉ Gmail không hợp lệ.' };
    }
    const existing = data.users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (existing) {
      if (existing.active === false) {
        return { error: 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ quản trị viên.' };
      }
      return { error: 'Tài khoản Google này đã được đăng ký trước đó. Vui lòng chuyển sang đăng nhập!' };
    }

    const inferredName = cleanEmail.split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
    const cleanName = String(fullName || '').trim() || inferredName;

    const maxId = data.users.reduce((m, u) => Math.max(m, u.id), 0);
    const baseUser = cleanEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 18) || 'googleuser';
    let username = baseUser;
    let suffix = 1;
    while (data.users.some(u => u.username.toLowerCase() === username)) {
      username = `${baseUser}_${suffix++}`;
    }

    const nowIso = new Date().toISOString();
    const randomPwHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const newUser = {
      id: maxId + 1,
      username,
      fullName: cleanName,
      email: cleanEmail,
      role: 'customer',
      authProvider: 'google',
      emailVerified: true,
      active: true,
      passwordHash: randomPwHash,
      passwordHistory: [randomPwHash],
      passwordChangedAt: nowIso,
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
      addresses: [],
      savedVouchers: ['CHRONO10'],
      lastReviewedAt: nowIso,
      createdAt: nowIso
    };
    data.users.push(newUser);
    saveStore();
    return { user: this.sanitizeUser(newUser) };
  },

  // ========================
  // GOOGLE ID TOKEN (sub) + ACCOUNT LIFECYCLE (pending / active / disabled)
  // OTP CODES STORE & PERSISTENT SESSIONS STORE (THEO MỤC 4 & MỤC 5)
  // ========================
  findUserByGoogleId: function (googleId) {
    const data = ensureStore();
    const sub = String(googleId || '').trim();
    if (!sub) return null;
    const found = data.users.find(u => u.googleId && String(u.googleId) === sub);
    return found ? this.sanitizeUser(found) : null;
  },

  upsertGoogleUserBySub: function ({ googleId, email, fullName = '', avatar = '' }) {
    const data = ensureStore();
    const cleanSub = String(googleId || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanSub) return { error: 'Thiếu mã định danh Google (sub).' };
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { error: 'Email từ Google ID Token không hợp lệ.' };
    }

    // 1. Tra cứu duy nhất theo google_id (sub) — KHÔNG tự động gộp tài khoản theo email
    const existingBySub = data.users.find(u => u.googleId && String(u.googleId) === cleanSub);
    if (existingBySub) {
      const status = existingBySub.status || (existingBySub.active === false ? 'disabled' : 'active');
      if (status === 'disabled') {
        return { error: 'Tài khoản này đang bị vô hiệu hóa (disabled). Vui lòng liên hệ quản trị viên.', code: 'ACCOUNT_DISABLED' };
      }
      // Không tự ghi đè email nếu email mới bị trùng với google_id khác
      if (existingBySub.email !== cleanEmail) {
        const emailConflict = data.users.some(u => u.id !== existingBySub.id && u.email && u.email.toLowerCase() === cleanEmail);
        if (emailConflict) {
          return { error: 'Email mới trên Google đã thuộc tài khoản khác; không tự động gộp tài khoản.', code: 'EMAIL_CONFLICT' };
        }
        existingBySub.email = cleanEmail;
      }
      if (fullName && !existingBySub.fullName) existingBySub.fullName = String(fullName).trim();
      if (avatar) existingBySub.avatar = sanitizeImageUrl(avatar, existingBySub.avatar || '');
      saveStore();
      return { user: this.sanitizeUser(existingBySub), isNew: false };
    }

    // 2. Nếu google_id chưa tồn tại nhưng email đã thuộc tài khoản khác -> từ chối gộp tự động
    const conflictEmailUser = data.users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (conflictEmailUser) {
      return {
        error: 'Email này đã gắn với một tài khoản khác trong hệ thống. Không tự động gộp tài khoản chỉ dựa trên email.',
        code: 'EMAIL_CONFLICT'
      };
    }

    // 3. Tạo bản ghi người dùng mới ở trạng thái pending (chưa kích hoạt, chờ OTP)
    const inferredName = cleanEmail.split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
    const cleanName = String(fullName || '').trim() || inferredName;

    const maxId = data.users.reduce((m, u) => Math.max(m, u.id), 0);
    const baseUser = cleanEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '').slice(0, 18) || 'googleuser';
    let username = baseUser;
    let suffix = 1;
    while (data.users.some(u => u.username.toLowerCase() === username)) {
      username = `${baseUser}_${suffix++}`;
    }

    const nowIso = new Date().toISOString();
    const randomPwHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const newUser = {
      id: maxId + 1,
      googleId: cleanSub,
      username,
      fullName: cleanName,
      email: cleanEmail,
      avatar: avatar ? sanitizeImageUrl(avatar, '') : '',
      role: 'customer',
      authProvider: 'google',
      emailVerified: true,
      status: 'pending',
      active: false,
      verifiedAt: null,
      passwordHash: randomPwHash,
      passwordHistory: [randomPwHash],
      passwordChangedAt: nowIso,
      mfaEnabled: false,
      mfaSecret: '',
      mfaBackupCodes: [],
      addresses: [],
      savedVouchers: ['CHRONO10'],
      lastReviewedAt: nowIso,
      createdAt: nowIso
    };
    data.users.push(newUser);
    saveStore();
    return { user: this.sanitizeUser(newUser), isNew: true };
  },

  activateGoogleUser: function (userId, { fullName } = {}) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };
    if (user.status === 'disabled') {
      return { error: 'Tài khoản đã bị vô hiệu hóa.' };
    }
    if (fullName && String(fullName).trim().length >= 2) {
      user.fullName = String(fullName).trim();
    }
    user.status = 'active';
    user.active = true;
    user.verifiedAt = new Date().toISOString();
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  setUserStatus: function (userId, nextStatus) {
    const data = ensureStore();
    if (!['pending', 'active', 'disabled'].includes(nextStatus)) {
      return { error: 'Trạng thái tài khoản không hợp lệ.' };
    }
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };
    user.status = nextStatus;
    user.active = nextStatus === 'active';
    if (nextStatus === 'active' && !user.verifiedAt) {
      user.verifiedAt = new Date().toISOString();
    }
    if (nextStatus !== 'active') {
      if (Array.isArray(data.sessions)) {
        data.sessions = data.sessions.filter(s => s.userId !== user.id);
      }
    }
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  // --- Bảng otp_codes ---
  createOtpCode: function ({ userId, otpHash, expiresAt }) {
    const data = ensureStore();
    if (!Array.isArray(data.otpCodes)) data.otpCodes = [];
    const nowIso = new Date().toISOString();
    // Vô hiệu hóa toàn bộ mã OTP cũ chưa dùng của user này
    for (const rec of data.otpCodes) {
      if (rec.userId === Number(userId) && !rec.usedAt) {
        rec.usedAt = nowIso;
        rec.invalidated = true;
      }
    }
    const maxId = data.otpCodes.reduce((m, r) => Math.max(m, r.id || 0), 0);
    const record = {
      id: maxId + 1,
      userId: Number(userId),
      otpHash: String(otpHash),
      expiresAt: new Date(expiresAt).toISOString(),
      attempts: 0,
      usedAt: null,
      createdAt: nowIso
    };
    data.otpCodes.unshift(record);
    if (data.otpCodes.length > 500) {
      data.otpCodes = data.otpCodes.slice(0, 500);
    }
    saveStore();
    return { ...record };
  },

  getLatestOtpCode: function (userId) {
    const data = ensureStore();
    if (!Array.isArray(data.otpCodes)) return null;
    const rec = data.otpCodes.find(r => r.userId === Number(userId));
    return rec ? { ...rec } : null;
  },

  incrementOtpAttempts: function (otpId) {
    const data = ensureStore();
    if (!Array.isArray(data.otpCodes)) return null;
    const rec = data.otpCodes.find(r => r.id === Number(otpId));
    if (!rec) return null;
    rec.attempts = (rec.attempts || 0) + 1;
    saveStore();
    return { ...rec };
  },

  markOtpUsed: function (otpId) {
    const data = ensureStore();
    if (!Array.isArray(data.otpCodes)) return null;
    const rec = data.otpCodes.find(r => r.id === Number(otpId));
    if (!rec) return null;
    rec.usedAt = new Date().toISOString();
    saveStore();
    return { ...rec };
  },

  // --- Bảng sessions bền vững (không phụ thuộc MemoryStore) ---
  createPersistentSession: function ({ sessionId, userId, expiresAt }) {
    const data = ensureStore();
    if (!Array.isArray(data.sessions)) data.sessions = [];
    const nowMs = Date.now();
    // Dọn phiên hết hạn
    data.sessions = data.sessions.filter(s => new Date(s.expiresAt).getTime() > nowMs);
    const entry = {
      sessionId: String(sessionId),
      userId: Number(userId),
      expiresAt: new Date(expiresAt).toISOString(),
      createdAt: new Date(nowMs).toISOString()
    };
    data.sessions.push(entry);
    saveStore();
    return { ...entry };
  },

  getPersistentSession: function (sessionId) {
    const data = ensureStore();
    if (!sessionId || !Array.isArray(data.sessions)) return null;
    const idx = data.sessions.findIndex(s => s.sessionId === String(sessionId));
    if (idx === -1) return null;
    const entry = data.sessions[idx];
    if (new Date(entry.expiresAt).getTime() <= Date.now()) {
      data.sessions.splice(idx, 1);
      saveStore();
      return null;
    }
    return { ...entry };
  },

  deletePersistentSession: function (sessionId) {
    const data = ensureStore();
    if (!sessionId || !Array.isArray(data.sessions)) return false;
    const before = data.sessions.length;
    data.sessions = data.sessions.filter(s => s.sessionId !== String(sessionId));
    if (data.sessions.length !== before) {
      saveStore();
      return true;
    }
    return false;
  },

  deleteUserSessions: function (userId) {
    const data = ensureStore();
    if (!Array.isArray(data.sessions)) return;
    data.sessions = data.sessions.filter(s => s.userId !== Number(userId));
    saveStore();
  },

  // ========================
  // PERSONAL ACCOUNT: PROFILE, MULTI-ADDRESS BOOK & VOUCHER WALLET
  // ========================
  updateUserProfile: function (userId, { fullName, email }) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };
    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanName.length < 2) {
      return { error: 'Họ và tên phải có ít nhất 2 ký tự.' };
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { error: 'Địa chỉ email không hợp lệ.' };
    }
    if (cleanEmail && data.users.some(u => u.id !== user.id && u.email && u.email.toLowerCase() === cleanEmail)) {
      return { error: 'Email này đã được sử dụng cho tài khoản khác.' };
    }
    user.fullName = cleanName;
    if (email !== undefined) user.email = cleanEmail;
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  addUserAddress: function (userId, { recipientName, phone, city, addressDetail, label = 'Nhà riêng', isDefault = false }) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };

    const cleanName = String(recipientName || '').trim();
    const cleanPhone = String(phone || '').trim();
    const cleanCity = String(city || 'Hà Nội').trim();
    const cleanDetail = String(addressDetail || '').trim();
    const cleanLabel = ['Nhà riêng', 'Văn phòng', 'Khác'].includes(label) ? label : 'Nhà riêng';

    if (cleanName.length < 2) return { error: 'Vui lòng nhập tên người nhận (tối thiểu 2 ký tự).' };
    if (!isValidPhone(cleanPhone)) return { error: 'Số điện thoại không đúng định dạng Việt Nam (VD: 0901234567).' };
    if (cleanDetail.length < 5) return { error: 'Vui lòng nhập địa chỉ nhận hàng chi tiết (số nhà, đường, quận/huyện).' };

    if (!Array.isArray(user.addresses)) user.addresses = [];
    const makeDefault = Boolean(isDefault) || user.addresses.length === 0;
    if (makeDefault) {
      user.addresses.forEach(a => { a.isDefault = false; });
    }

    const address = {
      id: 'ADDR-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
      recipientName: cleanName,
      phone: cleanPhone,
      city: cleanCity,
      addressDetail: cleanDetail,
      label: cleanLabel,
      isDefault: makeDefault,
      createdAt: new Date().toISOString()
    };

    user.addresses.unshift(address);
    // Mở khóa thêm mã ưu đãi FREESHIP khi người dùng hoàn tất đăng ký địa chỉ nhận hàng lần đầu
    if (!Array.isArray(user.savedVouchers)) user.savedVouchers = ['CHRONO10'];
    if (!user.savedVouchers.includes('FREESHIP')) user.savedVouchers.push('FREESHIP');

    saveStore();
    return { address, user: this.sanitizeUser(user) };
  },

  updateUserAddress: function (userId, addressId, { recipientName, phone, city, addressDetail, label, isDefault }) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user || !Array.isArray(user.addresses)) return { error: 'Không tìm thấy tài khoản.' };
    const addr = user.addresses.find(a => a.id === addressId);
    if (!addr) return { error: 'Không tìm thấy địa chỉ này.' };

    const cleanName = String(recipientName ?? addr.recipientName).trim();
    const cleanPhone = String(phone ?? addr.phone).trim();
    const cleanCity = String(city ?? addr.city).trim();
    const cleanDetail = String(addressDetail ?? addr.addressDetail).trim();

    if (cleanName.length < 2) return { error: 'Tên người nhận không hợp lệ.' };
    if (!isValidPhone(cleanPhone)) return { error: 'Số điện thoại không đúng định dạng Việt Nam.' };
    if (cleanDetail.length < 5) return { error: 'Địa chỉ chi tiết quá ngắn.' };

    addr.recipientName = cleanName;
    addr.phone = cleanPhone;
    addr.city = cleanCity;
    addr.addressDetail = cleanDetail;
    if (label && ['Nhà riêng', 'Văn phòng', 'Khác'].includes(label)) addr.label = label;
    if (isDefault) {
      user.addresses.forEach(a => { a.isDefault = a.id === addressId; });
    }
    saveStore();
    return { address: addr, user: this.sanitizeUser(user) };
  },

  setDefaultAddress: function (userId, addressId) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user || !Array.isArray(user.addresses)) return { error: 'Không tìm thấy tài khoản.' };
    const exists = user.addresses.some(a => a.id === addressId);
    if (!exists) return { error: 'Không tìm thấy địa chỉ cần đặt mặc định.' };
    user.addresses.forEach(a => { a.isDefault = a.id === addressId; });
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  deleteUserAddress: function (userId, addressId) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user || !Array.isArray(user.addresses)) return { error: 'Không tìm thấy tài khoản.' };
    const idx = user.addresses.findIndex(a => a.id === addressId);
    if (idx === -1) return { error: 'Không tìm thấy địa chỉ.' };
    const wasDefault = user.addresses[idx].isDefault;
    user.addresses.splice(idx, 1);
    if (wasDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  toggleSavedVoucher: function (userId, codeInput) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };
    const code = String(codeInput || '').trim().toUpperCase();
    if (!PROMO_CODES[code]) return { error: 'Mã giảm giá không tồn tại.' };
    if (!Array.isArray(user.savedVouchers)) user.savedVouchers = [];
    const idx = user.savedVouchers.indexOf(code);
    let saved = false;
    if (idx === -1) {
      user.savedVouchers.push(code);
      saved = true;
    } else {
      user.savedVouchers.splice(idx, 1);
      saved = false;
    }
    saveStore();
    return { saved, code, savedVouchers: [...user.savedVouchers] };
  },

  getOrdersForUser: function (user) {
    if (!user) return [];
    const data = ensureStore();
    const phones = new Set((user.addresses || []).map(a => String(a.phone || '').replace(/\D/g, '')));
    return data.orders.filter(o => {
      if (o.userId && o.userId === user.id) return true;
      if (user.email && o.customer?.email && o.customer.email.toLowerCase() === user.email.toLowerCase()) return true;
      const oPhone = String(o.customer?.phone || '').replace(/\D/g, '');
      return oPhone && phones.has(oPhone);
    });
  },

  // Xác thực 2FA (TOTP 6 số hoặc Backup Recovery Code)
  verifyUserMfa: (userId, code) => {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user || !user.mfaEnabled || !user.mfaSecret) return { valid: false };

    const clean = String(code || '').trim().toUpperCase();
    if (mfa.verifyTotp(clean, user.mfaSecret)) {
      return { valid: true, method: 'totp' };
    }

    if (Array.isArray(user.mfaBackupCodes)) {
      const idx = user.mfaBackupCodes.findIndex(c => c.toUpperCase() === clean);
      if (idx !== -1) {
        user.mfaBackupCodes.splice(idx, 1);
        saveStore();
        return { valid: true, method: 'backup_code', remainingBackupCodes: user.mfaBackupCodes.length };
      }
    }
    return { valid: false };
  },

  // Đổi mật khẩu tài khoản quản trị: >12 ký tự, đủ độ phức tạp, KHÔNG tái sử dụng 5 mật khẩu gần nhất
  changeUserPassword: function (userId, currentPassword, newPassword) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy tài khoản.' };
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      return { error: 'Mật khẩu hiện tại không chính xác.' };
    }
    const isPrivileged = ['super_admin', 'editor', 'auditor'].includes(user.role);
    const check = mfa.validateStrongPassword(newPassword, isPrivileged);
    if (!check.valid) {
      return { error: check.errors.join(' ') };
    }
    const history = Array.isArray(user.passwordHistory) ? user.passwordHistory : [user.passwordHash];
    if (history.some(oldHash => verifyPassword(newPassword, oldHash))) {
      return { error: 'Không được tái sử dụng mật khẩu đã dùng trước đây (Chính sách chống tái sử dụng mật khẩu).' };
    }

    const nextHash = hashPassword(newPassword);
    user.passwordHash = nextHash;
    user.passwordHistory = [nextHash, ...history].slice(0, 5);
    user.passwordChangedAt = new Date().toISOString();
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  regenerateUserMfa: (userId) => {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return null;
    user.mfaEnabled = true;
    user.mfaSecret = mfa.generateBase32Secret();
    user.mfaBackupCodes = mfa.generateBackupCodes(6);
    saveStore();
    return {
      secret: user.mfaSecret,
      otpauthUri: mfa.buildOtpAuthUri({ secret: user.mfaSecret, accountName: user.username }),
      backupCodes: [...user.mfaBackupCodes]
    };
  },

  // Phân quyền RBAC & Đánh giá quyền định kỳ (Periodic Access Review - Slide 2)
  updateUserRole: function (userId, newRole, actorUsername = 'admin') {
    const data = ensureStore();
    if (!ROLE_PERMISSIONS[newRole]) return { error: 'Vai trò phân quyền không hợp lệ.' };
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy người dùng.' };
    if (user.username === 'admin' && newRole !== 'super_admin') {
      return { error: 'Không thể hạ quyền tài khoản Super Admin gốc.' };
    }
    user.role = newRole;
    if (['super_admin', 'editor', 'auditor'].includes(newRole) && !user.mfaSecret) {
      user.mfaEnabled = true;
      user.mfaSecret = mfa.generateBase32Secret();
      user.mfaBackupCodes = mfa.generateBackupCodes(6);
    }
    user.lastReviewedAt = new Date().toISOString();
    user.lastReviewedBy = actorUsername;
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  toggleUserActive: function (userId, active) {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return { error: 'Không tìm thấy người dùng.' };
    if (user.username === 'admin' && !active) {
      return { error: 'Không thể khóa tài khoản Super Admin gốc.' };
    }
    user.active = Boolean(active);
    user.status = user.active ? 'active' : 'disabled';
    if (!user.active && Array.isArray(data.sessions)) {
      data.sessions = data.sessions.filter(s => s.userId !== user.id);
    }
    saveStore();
    return { user: this.sanitizeUser(user) };
  },

  recordAccessReview: function (userId, actorUsername = 'admin') {
    const data = ensureStore();
    const user = data.users.find(u => u.id === Number(userId));
    if (!user) return null;
    user.lastReviewedAt = new Date().toISOString();
    user.lastReviewedBy = actorUsername;
    saveStore();
    return this.sanitizeUser(user);
  },

  // ========================
  // AUDIT LOG & CSV EXPORT (OWASP A09 + CSV INJECTION PROTECTION)
  // ========================
  addAuditLog: ({ actor = 'system', role = 'system', action = 'EVENT', target = '', detail = '', severity = 'info', ip = '' }) => {
    const data = ensureStore();
    if (!Array.isArray(data.auditLogs)) data.auditLogs = [];
    const entry = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      actor: String(actor || 'system').trim(),
      role: String(role || 'system').trim(),
      action: String(action || 'EVENT').trim().toUpperCase(),
      target: String(target || '').trim(),
      detail: String(detail || '').trim(),
      ip: String(ip || '').trim(),
      severity: ['info', 'success', 'warning', 'danger'].includes(severity) ? severity : 'info',
      createdAt: new Date().toISOString()
    };
    data.auditLogs.unshift(entry);
    if (data.auditLogs.length > 250) {
      data.auditLogs = data.auditLogs.slice(0, 250);
    }
    saveStore();
    return entry;
  },

  getAuditLogs: (limit = 50) => {
    const data = ensureStore();
    const logs = Array.isArray(data.auditLogs) ? data.auditLogs : [];
    return logs.slice(0, Math.max(1, Number(limit) || 50));
  },

  toSafeCsvCell: (value) => {
    let str = String(value ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  },

  exportOrdersCsv: function () {
    const orders = this.getOrders('');
    const header = ['Mã Đơn', 'Ngày Đặt', 'Khách Hàng', 'Số Điện Thoại', 'Địa Chỉ', 'Sản Phẩm', 'Tạm Tính', 'Giảm Giá', 'Mã Ưu Đãi', 'Phí Ship', 'Tổng Tiền', 'Thanh Toán', 'Trạng Thái', 'Người Xác Nhận'];
    const rows = orders.map(o => [
      o.orderId,
      new Date(o.createdAt).toLocaleString('vi-VN'),
      o.customer.name,
      o.customer.phone,
      o.customer.address,
      o.items.map(i => `${i.name} x${i.qty}`).join(' | '),
      o.subtotal,
      o.discount || 0,
      o.promoCode || '',
      o.shippingFee || 0,
      o.total,
      o.paymentMethod,
      STATUS_LABELS[o.status] || o.status,
      o.confirmedBy || ''
    ]);
    return '\uFEFF' + [header, ...rows].map(r => r.map(c => this.toSafeCsvCell(c)).join(',')).join('\r\n');
  },

  exportProductsCsv: function () {
    const products = this.getAll({});
    const header = ['ID', 'SKU', 'Tên Đồng Hồ', 'Thương Hiệu', 'Phân Loại', 'Giá Bán', 'Giá Niêm Yết', 'Tồn Kho', 'Đã Bán', 'Đánh Giá', 'Bộ Máy', 'Đường Kính', 'Kháng Nước', 'Xuất Xứ'];
    const rows = products.map(p => [
      p.id,
      p.sku,
      p.name,
      p.brand,
      p.category,
      p.price,
      p.originalPrice,
      p.stock,
      p.sold || 0,
      p.rating,
      p.specs?.movement || '',
      p.specs?.caseSize || '',
      p.specs?.waterResist || '',
      p.specs?.origin || ''
    ]);
    return '\uFEFF' + [header, ...rows].map(r => r.map(c => this.toSafeCsvCell(c)).join(',')).join('\r\n');
  },

  // ========================
  // SUPPORT TICKETS & SECURITY INCIDENTS (SLIDE 6)
  // ========================
  addSupportTicket: ({ name, phone, email = '', topic = 'Hỗ trợ chung', orderId = '', message }) => {
    const data = ensureStore();
    if (!Array.isArray(data.supportTickets)) data.supportTickets = [];
    let ticketId;
    do {
      ticketId = 'SUP-' + Math.floor(100000 + Math.random() * 900000);
    } while (data.supportTickets.some(t => t.ticketId === ticketId));

    const ticket = {
      ticketId,
      name: String(name || '').trim(),
      phone: String(phone || '').trim(),
      email: String(email || '').trim(),
      topic: String(topic || 'Hỗ trợ chung').trim(),
      orderId: String(orderId || '').trim().toUpperCase(),
      message: String(message || '').trim(),
      status: 'open',
      createdAt: new Date().toISOString()
    };
    data.supportTickets.unshift(ticket);
    saveStore();
    return ticket;
  },

  getSupportTickets: () => {
    const data = ensureStore();
    return Array.isArray(data.supportTickets) ? [...data.supportTickets] : [];
  },

  updateSupportTicketStatus: (ticketId, newStatus) => {
    const data = ensureStore();
    if (!Array.isArray(data.supportTickets) || !TICKET_STATUS_LABELS[newStatus]) return null;
    const ticket = data.supportTickets.find(
      t => t.ticketId.toLowerCase() === String(ticketId || '').trim().toLowerCase()
    );
    if (!ticket) return null;
    ticket.status = newStatus;
    saveStore();
    return ticket;
  },

  addSecurityIncident: ({ reporterName, reporterEmail = '', category = 'Lỗ hổng bảo mật', severity = 'medium', description }) => {
    const data = ensureStore();
    if (!Array.isArray(data.securityIncidents)) data.securityIncidents = [];
    const incidentId = 'INC-' + Math.floor(100000 + Math.random() * 900000);
    const inc = {
      incidentId,
      reporterName: String(reporterName || 'Ẩn danh').trim(),
      reporterEmail: String(reporterEmail || '').trim(),
      category: String(category || 'Lỗ hổng bảo mật').trim(),
      severity: ['low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium',
      description: String(description || '').trim(),
      status: 'open',
      responseNote: '',
      createdAt: new Date().toISOString()
    };
    data.securityIncidents.unshift(inc);
    saveStore();
    return inc;
  },

  getSecurityIncidents: () => {
    const data = ensureStore();
    return Array.isArray(data.securityIncidents) ? [...data.securityIncidents] : [];
  },

  updateSecurityIncidentStatus: (incidentId, status, responseNote = '') => {
    const data = ensureStore();
    if (!Array.isArray(data.securityIncidents)) return null;
    if (!['open', 'investigating', 'resolved'].includes(status)) return null;
    const inc = data.securityIncidents.find(i => i.incidentId === incidentId);
    if (!inc) return null;
    inc.status = status;
    if (responseNote) inc.responseNote = String(responseNote).trim();
    inc.updatedAt = new Date().toISOString();
    saveStore();
    return inc;
  },

  // ========================
  // HOROLOGY CONCIERGE CHATBOT ENGINE
  // ========================
  answerChatbotQuery: function (rawMessage, sessionKey = 'anonymous', pageContext = null) {
    return watchAdvisor.answerChatbotQuery(rawMessage, this, sessionKey, pageContext);
  },

  resetChatbotSession: (sessionKey = 'anonymous') => {
    watchAdvisor.resetContext(sessionKey);
  }
};
