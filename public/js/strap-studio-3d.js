/* =====================================================================
   HST WATCH — HAUTE HORLOGERIE 3D WATCH STRAP STUDIO & AI ENGINE
   Photorealistic Equirectangular HDRI • 3D Applied Indices & Hands
   Tapered 4.5mm->2.5mm PBR Straps • Embossed HST WATCH Inner Lining
   ===================================================================== */

(function () {
  'use strict';

  // ========================
  // LUXURY MATERIALS & CATALOG DEFINITIONS
  // ========================
  const CASE_METALS = {
    silver: { label: 'Thép 316L', fullLabel: 'Bạc Thép 316L', hex: 0xd8dee6, metalness: 0.96, roughness: 0.14 },
    gold: { label: 'Vàng Gold 18K', fullLabel: 'Vàng Gold 18K', hex: 0xe2b346, metalness: 0.95, roughness: 0.16 },
    rosegold: { label: 'Vàng Hồng', fullLabel: 'Vàng Hồng Rose Gold', hex: 0xd99272, metalness: 0.95, roughness: 0.16 },
    black: { label: 'Đen Titan/PVD', fullLabel: 'Đen Titan / PVD', hex: 0x22262d, metalness: 0.88, roughness: 0.26 }
  };

  const DIAL_COLORS = {
    black: { label: 'Đen Tuyền', center: '#262b33', mid: '#12151a', edge: '#060709', accent: '#e5b842', baton: 0xe6ecf5 },
    white: { label: 'Trắng Ngà', center: '#ffffff', mid: '#f3ede0', edge: '#d9d0bd', accent: '#133a2e', baton: 0xc29938 },
    navy: { label: 'Xanh Navy', center: '#244b8a', mid: '#112952', edge: '#071329', accent: '#e5b842', baton: 0xeef3fa },
    green: { label: 'Xanh Lục Bảo', center: '#1e5e4b', mid: '#0f382b', edge: '#061a14', accent: '#e5b842', baton: 0xecd08a },
    brown: { label: 'Nâu Cà Phê', center: '#754629', mid: '#472715', edge: '#211007', accent: '#e5b842', baton: 0xf0d69c }
  };

  const SHAPE_LABELS = {
    round: 'Mặt Tròn Cổ Điển',
    square: 'Mặt Vuông / Tank',
    tonneau: 'Mặt Thể Thao (Tonneau)'
  };

  const STRAP_MODELS = [
    { id: 9004, key: 'alligator', family: 'leather', name: 'Da cá sấu Pháp', shortSub: 'Alligator khâu tay', price: 3950000, supportsStitch: true, defaultColor: 'coffee', badge: '' },
    { id: 9006, key: 'himalaya', family: 'leather', name: 'Cá sấu Bạch Tạng', shortSub: 'Himalaya Limited', price: 6500000, supportsStitch: true, defaultColor: 'himalaya_ivory', badge: 'LIMITED' },
    { id: 9002, key: 'epsom', family: 'leather', name: 'Da bê / Epsom Pháp', shortSub: 'Khâu tay thủ công', price: 2450000, supportsStitch: true, defaultColor: 'tan', badge: '' },
    { id: 9003, key: 'alcantara', family: 'leather', name: 'Da lộn Alcantara Ý', shortSub: 'Mịn lì sang trọng', price: 2650000, supportsStitch: true, defaultColor: 'olive', badge: '' },
    { id: 9005, key: 'solid_steel', family: 'metal', name: 'Thép 316L / Titanium', shortSub: 'Đúc đặc nguyên khối', price: 4500000, supportsStitch: false, defaultColor: 'metal_silver', badge: '' },
    { id: 9001, key: 'fkm', family: 'rubber', name: 'Cao su lưu hóa FKM', shortSub: 'Đầu cong ôm vỏ', price: 1850000, supportsStitch: true, defaultColor: 'black', badge: '' }
  ];

  const STRAP_COLORS_SOFT = [
    { key: 'coffee', label: 'Nâu Cà Phê', hex: '#3f2214' },
    { key: 'black', label: 'Đen Tuyền', hex: '#14161a' },
    { key: 'tan', label: 'Nâu Bò', hex: '#7a421d' },
    { key: 'navy', label: 'Xanh Navy', hex: '#132a4f' },
    { key: 'olive', label: 'Xanh Lục Bảo', hex: '#1a3b2e' },
    { key: 'burgundy', label: 'Đỏ Rượu Vang', hex: '#5c121e' },
    { key: 'slate', label: 'Xám Ghi', hex: '#494f58' },
    { key: 'ivory', label: 'Trắng Kem', hex: '#e3dcd0' }
  ];

  const STRAP_COLORS_HIMALAYA = [
    { key: 'himalaya_ivory', label: 'Bạch Tạng Nguyên Bản', hex: '#e9e4db' },
    { key: 'himalaya_smoke', label: 'Bạch Tạng Ánh Khói', hex: '#cfc8be' }
  ];

  const STRAP_COLORS_METAL = [
    { key: 'metal_silver', label: 'Thép 316L Bạc', hex: '#d8dee6', metalKey: 'silver' },
    { key: 'metal_twotone', label: 'Demi Bạc – Vàng 18K', hex: '#e0c06c', metalKey: 'twotone' },
    { key: 'metal_gold', label: 'Vàng Gold 18K PVD', hex: '#e2b346', metalKey: 'gold' },
    { key: 'metal_rosegold', label: 'Vàng Hồng PVD', hex: '#d99272', metalKey: 'rosegold' },
    { key: 'metal_black', label: 'Titanium Đen PVD', hex: '#23272f', metalKey: 'black' }
  ];

  const STITCH_COLORS = {
    match: { label: 'Chỉ cùng màu', hex: null },
    cream: { label: 'Chỉ trắng kem', hex: '#f7efe0' },
    gold: { label: 'Chỉ vàng', hex: '#e5b842' },
    red: { label: 'Chỉ đỏ', hex: '#d90429' }
  };

  // ========================
  // APPLICATION STATE
  // ========================
  const state = {
    step: 1,
    caseShape: 'round',
    caseColor: 'silver',
    dialColor: 'green',
    lugWidth: 20,
    customDialTextureUrl: null,
    customDialTexture: null,
    showCustomHands: false,
    watchLabel: '',

    materialFilter: 'all',
    strapId: 9004, // Default: Da cá sấu Pháp (3.950.000đ)
    strapColorKey: 'coffee',
    stitchColor: 'match',
    claspType: 'pin', // 'pin' (0đ) | 'butterfly' (+650.000đ)
    claspColor: 'auto',

    showWrist: false,
    autoRotate: true,
    lightingMode: 'daylight',
    aiOpen: false
  };

  // ========================
  // THREE.JS GLOBALS
  // ========================
  let renderer, scene, camera;
  let watchRoot, caseGroup, dialGroup, strapGroup, claspGroup, wristGroup;
  let handHour, handMin, handSec;
  let keyLight, fillLight, rimLight, hemiLight, shadowPlane;
  let envMapDay = null, envMapEvening = null, activeEnvMap = null;
  const texCache = {};

  const orbit = {
    theta: 0.54,
    phi: 1.22,
    radius: 8.9,
    targetTheta: 0.54,
    targetPhi: 1.22,
    targetRadius: 8.9,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  // ========================
  // 1. PHOTOREALISTIC EQUIRECTANGULAR HDRI STUDIO ENVIRONMENT
  // ========================
  function createEquirectangularEnvMap(warmMode) {
    if (!THREE.PMREMGenerator) return null;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');

    // Deep studio gradient backdrop (high contrast dark bands create authentic chrome & gold sheen!)
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, warmMode ? '#2b2013' : '#1b2029');
    bg.addColorStop(0.42, '#07080a');
    bg.addColorStop(0.55, warmMode ? '#1c140c' : '#101318');
    bg.addColorStop(1, '#040406');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 256);

    // Bright overhead horizontal studio softbox
    const topBox = ctx.createLinearGradient(0, 12, 0, 68);
    topBox.addColorStop(0, warmMode ? '#fff1d0' : '#ffffff');
    topBox.addColorStop(0.65, warmMode ? '#ffd891' : '#eef4ff');
    topBox.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topBox;
    ctx.fillRect(40, 12, 432, 56);

    // Sharp vertical side reflector strips (creates realistic cylindrical reflections on watch bezel & steel links!)
    const drawStrip = (x, y, w, h, color) => {
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.3, color);
      g.addColorStop(0.7, color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    };

    drawStrip(52, 58, 52, 130, warmMode ? '#ffcf80' : '#ffffff');
    drawStrip(188, 66, 36, 120, warmMode ? '#ffe8b8' : '#e6f0ff');
    drawStrip(310, 54, 62, 138, warmMode ? '#ffd791' : '#ffffff');
    drawStrip(428, 72, 34, 112, warmMode ? '#ffb866' : '#cfe2ff');

    // Warm horizon reflection line
    const horizon = ctx.createLinearGradient(0, 122, 0, 146);
    horizon.addColorStop(0, 'rgba(255,255,255,0)');
    horizon.addColorStop(0.5, warmMode ? 'rgba(255,205,130,0.45)' : 'rgba(220,232,248,0.32)');
    horizon.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 122, 512, 24);

    const eqTex = new THREE.CanvasTexture(c);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.encoding = THREE.sRGBEncoding;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    pmrem.dispose();
    return rt.texture;
  }

  function createContactShadowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.30)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }

  // ========================
  // 2. PROCEDURAL PBR NORMAL, BUMP, ALBEDO & EMBOSSED LINING TEXTURES
  // ========================
  function heightCanvasToNormalMap(heightCanvas, strength = 2.6) {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const outC = document.createElement('canvas');
    outC.width = w;
    outC.height = h;
    const outCtx = outC.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x, y) => {
      const cx = (x + w) % w;
      const cy = (y + h) % h;
      return src[(cy * w + cx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        let nx = -dx, ny = -dy, nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        const idx = (y * w + x) * 4;
        dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    const tex = new THREE.CanvasTexture(outC);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function getStrapPbrMaps(kind, baseHex) {
    const cacheKey = `${kind}_${baseHex}`;
    if (texCache[cacheKey]) return texCache[cacheKey];

    const w = 256, h = 256;
    const hCanvas = document.createElement('canvas');
    hCanvas.width = w; hCanvas.height = h;
    const hCtx = hCanvas.getContext('2d');

    const aCanvas = document.createElement('canvas');
    aCanvas.width = w; aCanvas.height = h;
    const aCtx = aCanvas.getContext('2d');

    if (kind === 'alligator' || kind === 'himalaya') {
      // Deep rectangular luxury alligator belly scales
      hCtx.fillStyle = '#181818';
      hCtx.fillRect(0, 0, w, h);

      if (kind === 'himalaya') {
        // Iconic Himalaya Alligator: pearl ivory center graduating to smoky taupe/charcoal edges
        const isSmoke = state.strapColorKey === 'himalaya_smoke';
        const grad = aCtx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, isSmoke ? '#4e4842' : '#655c54');
        grad.addColorStop(0.22, isSmoke ? '#a8a096' : '#c9c1b6');
        grad.addColorStop(0.5, isSmoke ? '#ece7df' : '#f7f4ee');
        grad.addColorStop(0.78, isSmoke ? '#a8a096' : '#c9c1b6');
        grad.addColorStop(1, isSmoke ? '#4e4842' : '#655c54');
        aCtx.fillStyle = grad;
        aCtx.fillRect(0, 0, w, h);
      } else {
        aCtx.fillStyle = baseHex;
        aCtx.fillRect(0, 0, w, h);
      }

      const rows = 7;
      const colWidths = [46, 82, 82, 46]; // Larger square belly scales in center, narrower flank tiles on edges
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let cx = 0;
        for (let ci = 0; ci < colWidths.length; ci++) {
          const cw = colWidths[ci];
          const x = cx + 3;
          const y = r * rh + 3;
          const rw = cw - 6;
          const rh2 = rh - 6;

          const hg = hCtx.createRadialGradient(x + rw * 0.5, y + rh2 * 0.45, 2, x + rw * 0.5, y + rh2 * 0.5, Math.max(rw, rh2) * 0.62);
          hg.addColorStop(0, '#ffffff');
          hg.addColorStop(0.72, '#b8b8b8');
          hg.addColorStop(1, '#121212');
          hCtx.fillStyle = hg;
          hCtx.beginPath();
          if (hCtx.roundRect) hCtx.roundRect(x, y, rw, rh2, 8);
          else hCtx.rect(x, y, rw, rh2);
          hCtx.fill();

          // Darkened scale seam on albedo for rich 3D visual depth
          aCtx.strokeStyle = kind === 'himalaya' ? 'rgba(65, 56, 48, 0.42)' : 'rgba(0, 0, 0, 0.52)';
          aCtx.lineWidth = 3.2;
          aCtx.beginPath();
          if (aCtx.roundRect) aCtx.roundRect(x - 1, y - 1, rw + 2, rh2 + 2, 8);
          else aCtx.rect(x - 1, y - 1, rw + 2, rh2 + 2);
          aCtx.stroke();

          // Subtle leather specular highlight on scale crown
          aCtx.fillStyle = 'rgba(255,255,255,0.06)';
          aCtx.fillRect(x + 6, y + 5, rw - 12, rh2 * 0.35);

          cx += cw;
        }
      }
    } else if (kind === 'epsom') {
      // Fine structured Hermès Epsom cross-hatched pebble grain
      aCtx.fillStyle = baseHex;
      aCtx.fillRect(0, 0, w, h);
      hCtx.fillStyle = '#7a7a7a';
      hCtx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 6) {
        for (let x = 0; x < w; x += 6) {
          const jitter = ((x * 13 + y * 29) % 35) - 17;
          const v = Math.min(255, Math.max(40, 155 + jitter));
          hCtx.fillStyle = `rgb(${v},${v},${v})`;
          hCtx.fillRect(x + 1, y + 1, 4, 4);
          if ((x + y) % 12 === 0) {
            aCtx.fillStyle = 'rgba(255,255,255,0.04)';
            aCtx.fillRect(x, y, 4, 4);
          } else {
            aCtx.fillStyle = 'rgba(0,0,0,0.05)';
            aCtx.fillRect(x, y, 3, 3);
          }
        }
      }
    } else if (kind === 'alcantara') {
      // Velvety fine Italian Alcantara micro-suede
      aCtx.fillStyle = baseHex;
      aCtx.fillRect(0, 0, w, h);
      const hImg = hCtx.createImageData(w, h);
      const aImg = aCtx.getImageData(0, 0, w, h);
      for (let i = 0; i < hImg.data.length; i += 4) {
        const n = (Math.random() - 0.5);
        const hv = Math.round(128 + n * 110);
        hImg.data[i] = hImg.data[i + 1] = hImg.data[i + 2] = hv;
        hImg.data[i + 3] = 255;
        const delta = Math.round(n * 18);
        aImg.data[i] = Math.min(255, Math.max(0, aImg.data[i] + delta));
        aImg.data[i + 1] = Math.min(255, Math.max(0, aImg.data[i + 1] + delta));
        aImg.data[i + 2] = Math.min(255, Math.max(0, aImg.data[i + 2] + delta));
      }
      hCtx.putImageData(hImg, 0, 0);
      aCtx.putImageData(aImg, 0, 0);
    } else if (kind === 'fkm') {
      // Matte vulcanized FKM rubber with refined central micro-channel texture
      aCtx.fillStyle = baseHex;
      aCtx.fillRect(0, 0, w, h);
      hCtx.fillStyle = '#909090';
      hCtx.fillRect(0, 0, w, h);
      // Subtle center sculpted rail
      hCtx.fillStyle = '#d4d4d4';
      hCtx.fillRect(58, 0, 140, h);
      aCtx.fillStyle = 'rgba(255,255,255,0.03)';
      aCtx.fillRect(58, 0, 140, h);
      aCtx.fillStyle = 'rgba(0,0,0,0.18)';
      aCtx.fillRect(54, 0, 4, h);
      aCtx.fillRect(198, 0, 4, h);
    } else {
      aCtx.fillStyle = baseHex;
      aCtx.fillRect(0, 0, w, h);
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, w, h);
    }

    const albedoMap = new THREE.CanvasTexture(aCanvas);
    albedoMap.encoding = THREE.sRGBEncoding;
    albedoMap.wrapS = THREE.RepeatWrapping;
    albedoMap.wrapT = THREE.RepeatWrapping;

    const bumpMap = new THREE.CanvasTexture(hCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;

    const normalMap = heightCanvasToNormalMap(hCanvas, kind === 'alligator' || kind === 'himalaya' ? 3.4 : 1.6);

    const repeatY = (kind === 'alligator' || kind === 'himalaya') ? 0.35 : 0.65;
    [albedoMap, bumpMap, normalMap].forEach(t => t.repeat.set(1, repeatY));

    const pack = { albedoMap, bumpMap, normalMap };
    texCache[cacheKey] = pack;
    return pack;
  }

  function getBrushedSteelMap() {
    if (texCache.brushedSteel) return texCache.brushedSteel;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x++) {
      const v = 115 + Math.floor(Math.random() * 35);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 1, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    texCache.brushedSteel = tex;
    return tex;
  }

  function getEmbossedLiningTexture(lugMm) {
    const key = `lining_${lugMm}`;
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    const ctx = c.getContext('2d');

    // Warm luxury calfskin lining (#e4cfb2)
    ctx.fillStyle = '#dfc6a3';
    ctx.fillRect(0, 0, 256, 512);

    // Fine leather pore grain
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(95,62,32,0.06)' : 'rgba(255,248,236,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
    }

    // Subtle edge crease line
    ctx.strokeStyle = 'rgba(105, 68, 34, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 12, 224, 488);

    // Debossed HST WATCH branding + Lug Size Stamp
    ctx.save();
    ctx.translate(128, 256);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(72, 42, 18, 0.72)';
    ctx.font = '700 22px "Playfair Display", Georgia, serif';
    ctx.fillText('HST WATCH', 0, -48);
    ctx.font = '600 12px Inter, sans-serif';
    ctx.fillText('HANDCRAFTED LEATHER', 0, -24);
    ctx.fillStyle = 'rgba(90, 56, 26, 0.62)';
    ctx.fillRect(-52, -10, 104, 1.5);
    ctx.font = '700 16px Inter, sans-serif';
    ctx.fillText(`SIZE ${lugMm}MM`, 0, 22);
    ctx.font = '500 11px Inter, sans-serif';
    ctx.fillText('GENÈVE • HANOI', 0, 46);
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    texCache[key] = tex;
    return tex;
  }

  function createSunburstDialTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const dc = DIAL_COLORS[state.dialColor] || DIAL_COLORS.green;

    // Metallic radial base gradient
    const baseGrad = ctx.createRadialGradient(256, 256, 12, 256, 256, 262);
    baseGrad.addColorStop(0, dc.center);
    baseGrad.addColorStop(0.55, dc.mid);
    baseGrad.addColorStop(1, dc.edge);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Authentic metallic anisotropic sunburst cones (two opposing specular cones!)
    ctx.save();
    ctx.translate(256, 256);
    for (let i = 0; i < 360; i++) {
      const rad = (i * Math.PI) / 180;
      const lobe = Math.pow(Math.abs(Math.cos(rad - 0.72)), 4.5);
      const micro = ((i * 7) % 11) / 11;
      const alpha = lobe * 0.22 + micro * 0.025;
      ctx.strokeStyle = state.dialColor === 'white'
        ? `rgba(180,165,135,${alpha * 0.45})`
        : `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(rad) * 260, Math.sin(rad) * 260);
      ctx.stroke();
    }

    // Crisp outer chapter track & minute ticks
    ctx.strokeStyle = state.dialColor === 'white' ? 'rgba(19,58,46,0.35)' : 'rgba(229,184,66,0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 224, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 60; i++) {
      if (i % 5 === 0) continue; // Hour batons are real 3D raised meshes!
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = state.dialColor === 'white' ? 'rgba(20,23,26,0.42)' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 211, Math.sin(a) * 211);
      ctx.lineTo(Math.cos(a) * 222, Math.sin(a) * 222);
      ctx.stroke();
    }

    // Wordmark & Horology Typography
    ctx.fillStyle = dc.accent;
    ctx.font = '700 23px "Playfair Display", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HST WATCH', 0, -76);
    ctx.fillStyle = state.dialColor === 'white' ? 'rgba(20,23,26,0.65)' : 'rgba(255,255,255,0.72)';
    ctx.font = '600 10.5px Inter, sans-serif';
    ctx.fillText('CHRONOMÈTRE • HAUTE HORLOGERIE', 0, -54);
    ctx.fillText('SWISS MADE', 0, 148);

    // Date aperture at 3 o'clock
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(114, -17, 40, 34);
    ctx.strokeStyle = '#d4a63a';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(114, -17, 40, 34);
    ctx.fillStyle = '#111111';
    ctx.font = '700 19px Inter, sans-serif';
    ctx.fillText('15', 134, 7);

    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ========================
  // MATERIAL FACTORIES
  // ========================
  function createMetalMaterial(metalKey, opts = {}) {
    const cfg = CASE_METALS[metalKey] || CASE_METALS.silver;
    return new THREE.MeshStandardMaterial({
      color: cfg.hex,
      metalness: opts.metalness ?? cfg.metalness,
      roughness: opts.roughness ?? cfg.roughness,
      bumpMap: opts.brushed ? getBrushedSteelMap() : null,
      bumpScale: opts.brushed ? 0.008 : 0,
      envMap: activeEnvMap,
      envMapIntensity: opts.envMapIntensity ?? 1.55
    });
  }

  function clearGroup(group) {
    while (group.children.length > 0) {
      const obj = group.children[0];
      group.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    }
  }

  function getActiveStrapModel() {
    return STRAP_MODELS.find(s => s.id === state.strapId) || STRAP_MODELS[0];
  }

  function getActivePalette() {
    const model = getActiveStrapModel();
    if (model.family === 'metal') return STRAP_COLORS_METAL;
    if (model.key === 'himalaya') return STRAP_COLORS_HIMALAYA;
    return STRAP_COLORS_SOFT;
  }

  function getActiveStrapColorObj() {
    const palette = getActivePalette();
    return palette.find(c => c.key === state.strapColorKey) || palette[0];
  }

  // ========================
  // 3. BUILD SCULPTED 3D WATCH CASE & CURVED TAPERED LUGS
  // ========================
  function buildCurvedLugGeometry(sideX, sideY) {
    // Tapered curved horology lug sweeping seamlessly from case side down to spring bar
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.14);
    shape.quadraticCurveTo(0.28, 0.12, 0.56, -0.08);
    shape.lineTo(0.54, -0.22);
    shape.quadraticCurveTo(0.24, -0.14, 0, -0.16);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 3
    });
    geo.translate(0, 0, -0.07);
    // Rotate so length goes along +Y or -Y and curve drops toward -Z
    geo.rotateY(Math.PI / 2);
    geo.rotateX(Math.PI / 2);
    if (sideY < 0) geo.scale(1, -1, 1);
    return geo;
  }

  function rebuildCaseMesh() {
    clearGroup(caseGroup);
    const polishedMat = createMetalMaterial(state.caseColor, { roughness: 0.13 });
    const brushedMat = createMetalMaterial(state.caseColor, { roughness: 0.28, brushed: true });
    const screwMat = createMetalMaterial(state.caseColor === 'black' ? 'silver' : 'black', { roughness: 0.22 });

    const lugScale = state.lugWidth / 20;
    const lugX = 0.53 * lugScale;

    if (state.caseShape === 'round') {
      // Sculpted mid-case (brushed flank)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.11, 0.36, 72), brushedMat);
      body.rotation.x = Math.PI / 2;
      caseGroup.add(body);

      // Step mirror-polished domed bezel
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.07, 0.105, 28, 72), polishedMat);
      bezel.position.z = 0.18;
      caseGroup.add(bezel);

      // Inner rehaut ring (depth inside sapphire glass)
      const rehaut = new THREE.Mesh(new THREE.CylinderGeometry(1.01, 0.99, 0.14, 64, 1, true), polishedMat);
      rehaut.rotation.x = Math.PI / 2;
      rehaut.position.z = 0.16;
      caseGroup.add(rehaut);

      // Domed exhibition caseback
      const back = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 0.94, 0.14, 64), polishedMat);
      back.rotation.x = Math.PI / 2;
      back.position.z = -0.22;
      caseGroup.add(back);

      // 4 Curved Tapered Lugs hugging case
      [
        [-lugX, 1], [lugX, 1],
        [-lugX, -1], [lugX, -1]
      ].forEach(([lx, sy]) => {
        const lug = new THREE.Mesh(buildCurvedLugGeometry(lx, sy), polishedMat);
        lug.position.set(lx, sy * 0.98, 0.02);
        caseGroup.add(lug);
      });
    } else if (state.caseShape === 'square') {
      // Cartier Tank / Hermès Architectural Square Case with signature parallel brancard rails
      const shape = new THREE.Shape();
      const hw = 0.98, hh = 1.12, r = 0.14;
      shape.moveTo(-hw + r, -hh);
      shape.lineTo(hw - r, -hh);
      shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
      shape.lineTo(hw, hh - r);
      shape.quadraticCurveTo(hw, hh, hw - r, hh);
      shape.lineTo(-hw + r, hh);
      shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
      shape.lineTo(-hw, -hh + r);
      shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 0.32,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.05,
        bevelSegments: 4
      });
      extrude.center();
      caseGroup.add(new THREE.Mesh(extrude, brushedMat));

      // Twin sculpted vertical Tank brancards extending smoothly into lugs
      const brancardGeo = new THREE.BoxGeometry(0.18, 2.84, 0.34);
      [-Math.max(0.86, lugX + 0.08), Math.max(0.86, lugX + 0.08)].forEach(bx => {
        const rail = new THREE.Mesh(brancardGeo, polishedMat);
        rail.position.set(bx, 0, -0.02);
        caseGroup.add(rail);
      });
    } else {
      // Sport Tonneau Case (Richard Mille / Hublot style thick curved barrel + 8 bezel screws + crown guards)
      const shape = new THREE.Shape();
      shape.moveTo(-0.82, -1.24);
      shape.quadraticCurveTo(0, -1.34, 0.82, -1.24);
      shape.quadraticCurveTo(1.25, 0, 0.82, 1.24);
      shape.quadraticCurveTo(0, 1.34, -0.82, 1.24);
      shape.quadraticCurveTo(-1.25, 0, -0.82, -1.24);

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 0.44,
        bevelEnabled: true,
        bevelThickness: 0.075,
        bevelSize: 0.06,
        bevelSegments: 5
      });
      extrude.center();
      caseGroup.add(new THREE.Mesh(extrude, brushedMat));

      // 8 sculpted titanium bezel screws
      const screwPos = [
        [-0.72, 0.98], [0.72, 0.98], [-0.94, 0.36], [0.94, 0.36],
        [-0.94, -0.36], [0.94, -0.36], [-0.72, -0.98], [0.72, -0.98]
      ];
      const screwGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 6);
      screwPos.forEach(([sx, sy]) => {
        const s = new THREE.Mesh(screwGeo, screwMat);
        s.rotation.x = Math.PI / 2;
        s.position.set(sx, sy, 0.28);
        caseGroup.add(s);
      });

      // Integrated sport lugs
      [
        [-lugX, 1], [lugX, 1],
        [-lugX, -1], [lugX, -1]
      ].forEach(([lx, sy]) => {
        const lug = new THREE.Mesh(buildCurvedLugGeometry(lx, sy), brushedMat);
        lug.position.set(lx, sy * 1.06, 0.02);
        caseGroup.add(lug);
      });

      // Sport crown guards
      const guardGeo = new THREE.BoxGeometry(0.20, 0.14, 0.26);
      [0.24, -0.24].forEach(gy => {
        const g = new THREE.Mesh(guardGeo, polishedMat);
        g.position.set(1.16, gy, 0.0);
        caseGroup.add(g);
      });
    }

    // Spring bars inside lugs
    const barGeo = new THREE.CylinderGeometry(0.028, 0.028, lugX * 1.96, 12);
    [1.34, -1.34].forEach(by => {
      const bar = new THREE.Mesh(barGeo, polishedMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, by, -0.10);
      caseGroup.add(bar);
    });

    // Fluted Winding Crown
    const crownX = state.caseShape === 'square' ? 1.08 : 1.24;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.19, 28), polishedMat);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(crownX, 0, 0.01);
    caseGroup.add(crown);

    const crownCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      state.caseShape === 'square'
        ? new THREE.MeshStandardMaterial({ color: 0x102f6b, metalness: 0.35, roughness: 0.1, envMap: activeEnvMap })
        : polishedMat
    );
    crownCap.rotation.z = -Math.PI / 2;
    crownCap.position.set(crownX + 0.09, 0, 0.01);
    caseGroup.add(crownCap);
  }

  // ========================
  // 4. BUILD 3D SUNBURST DIAL OR 1024PX CUSTOM CROPPED DIAL + OPTIONAL 3D HANDS
  // ========================
  function rebuildDialMesh() {
    clearGroup(dialGroup);
    const hasCustom = Boolean(state.customDialTextureUrl && state.customDialTexture);
    const dialTex = hasCustom ? state.customDialTexture : createSunburstDialTexture();
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: hasCustom ? 0.35 : 0.28,
      metalness: hasCustom ? 0.05 : 0.32,
      envMap: activeEnvMap,
      envMapIntensity: hasCustom ? 0.42 : 0.85
    });

    const zFront = state.caseShape === 'tonneau' ? 0.24 : (state.caseShape === 'square' ? 0.19 : 0.19);
    if (state.caseShape === 'square') {
      // Oversized slightly (+0.02) so dial tucks cleanly under bezel rim with zero gap
      const dialPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 2.10), dialMat);
      dialPlate.position.z = zFront;
      dialGroup.add(dialPlate);
    } else {
      // Round inner bezel opening is 0.965 -> dial radius 1.02 tucks cleanly under inner metal bezel (0% white gap)
      const r = state.caseShape === 'tonneau' ? 0.95 : 1.02;
      const dialDisc = new THREE.Mesh(new THREE.CircleGeometry(r, 72), dialMat);
      dialDisc.position.z = zFront;
      if (state.caseShape === 'tonneau') dialDisc.scale.set(0.96, 1.15, 1);
      dialGroup.add(dialDisc);
    }

    // 12 REAL 3D Applied Metallic Hour Indices (STRICTLY HIDDEN when custom photo is active!)
    const dc = DIAL_COLORS[state.dialColor] || DIAL_COLORS.green;
    const batonMat = new THREE.MeshStandardMaterial({
      color: dc.baton,
      metalness: 0.95,
      roughness: 0.14,
      envMap: activeEnvMap,
      envMapIntensity: 1.5
    });

    if (!hasCustom) {
      const radX = state.caseShape === 'square' ? 0.68 : (state.caseShape === 'tonneau' ? 0.70 : 0.77);
      const radY = state.caseShape === 'square' ? 0.82 : (state.caseShape === 'tonneau' ? 0.86 : 0.77);

      for (let i = 0; i < 12; i++) {
        if (i === 3) continue; // Date window at 3 o'clock
        const angle = (i / 12) * Math.PI * 2;
        const isCardinal = i % 3 === 0;
        const batonW = isCardinal ? 0.055 : 0.032;
        const batonH = isCardinal ? 0.17 : 0.125;
        const baton = new THREE.Mesh(new THREE.BoxGeometry(batonW, batonH, 0.028), batonMat);
        baton.position.set(Math.sin(angle) * radX, Math.cos(angle) * radY, zFront + 0.015);
        baton.rotation.z = -angle;
        dialGroup.add(baton);
      }
    }

    // Sculpted 3D Dauphine Hands: Visible by default on 3D dial, HIDDEN by default on custom photo unless user checks toggle
    if (!hasCustom || state.showCustomHands) {
      const secMat = new THREE.MeshStandardMaterial({ color: 0xe60000, metalness: 0.65, roughness: 0.22, envMap: activeEnvMap });

      handHour = new THREE.Group();
      const hShape = new THREE.Shape();
      hShape.moveTo(-0.042, -0.08);
      hShape.lineTo(0.042, -0.08);
      hShape.lineTo(0.012, 0.48);
      hShape.lineTo(0, 0.54);
      hShape.lineTo(-0.012, 0.48);
      hShape.closePath();
      const hGeo = new THREE.ExtrudeGeometry(hShape, { depth: 0.018, bevelEnabled: false });
      handHour.add(new THREE.Mesh(hGeo, batonMat));
      handHour.position.z = zFront + 0.030;
      dialGroup.add(handHour);

      handMin = new THREE.Group();
      const mShape = new THREE.Shape();
      mShape.moveTo(-0.030, -0.10);
      mShape.lineTo(0.030, -0.10);
      mShape.lineTo(0.008, 0.70);
      mShape.lineTo(0, 0.76);
      mShape.lineTo(-0.008, 0.70);
      mShape.closePath();
      const mGeo = new THREE.ExtrudeGeometry(mShape, { depth: 0.016, bevelEnabled: false });
      handMin.add(new THREE.Mesh(mGeo, batonMat));
      handMin.position.z = zFront + 0.050;
      dialGroup.add(handMin);

      handSec = new THREE.Group();
      const sMesh = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.90, 0.010), secMat);
      sMesh.position.y = 0.28;
      handSec.add(sMesh);
      handSec.position.z = zFront + 0.070;
      dialGroup.add(handSec);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.055, 24), batonMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.z = zFront + 0.055;
      dialGroup.add(cap);
    } else {
      handHour = handMin = handSec = null;
    }

    // Glossy Curved Sapphire Crystal Dome with anti-reflective sheen
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f9ff,
      transparent: true,
      opacity: 0.13,
      roughness: 0.04,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMap: activeEnvMap,
      envMapIntensity: 1.6
    });
    const glass = new THREE.Mesh(
      state.caseShape === 'square'
        ? new THREE.BoxGeometry(1.76, 2.04, 0.045)
        : new THREE.CylinderGeometry(1.00, 1.00, 0.045, 72),
      glassMat
    );
    if (state.caseShape !== 'square') {
      glass.rotation.x = Math.PI / 2;
      if (state.caseShape === 'tonneau') glass.scale.set(0.89, 1, 1.10);
    }
    glass.position.z = zFront + 0.095;
    dialGroup.add(glass);
  }

  // ========================
  // 5. ULTRA-DETAILED 3D STRAP (4.5mm->2.5mm TAPER, LINING, 2 KEEPERS, HOLES, STITCHING)
  // ========================
  function strapArcPoint(angle) {
    // Starts snug right at watch case lugs (angle ~0.50 -> y=1.10, z=-0.04) and loops cleanly to rear clasp
    const y = Math.sin(angle) * 2.04;
    const z = -1.68 + Math.cos(angle) * 1.66;
    return new THREE.Vector3(0, y, z);
  }

  function rebuildStrapMesh() {
    clearGroup(strapGroup);
    const model = getActiveStrapModel();
    const colorObj = getActiveStrapColorObj();
    const baseWidth = 0.94 * (state.lugWidth / 20);

    // Flush-fit curved-end starting right at case edge (zero gap!)
    const startA = state.caseShape === 'tonneau' ? 0.58 : 0.51;
    const endA = Math.PI - 0.13;

    if (model.family === 'metal') {
      // SOLID 316L STAINLESS STEEL / TITANIUM: Brushed outer links + Mirror-Polished center links with micro-gaps
      const isTwoTone = colorObj.metalKey === 'twotone';
      const outerBrushed = createMetalMaterial(isTwoTone ? 'silver' : (colorObj.metalKey || 'silver'), {
        metalness: 0.95,
        roughness: 0.25,
        brushed: true
      });
      const centerPolished = createMetalMaterial(isTwoTone ? 'gold' : (colorObj.metalKey || 'silver'), {
        metalness: 0.97,
        roughness: 0.11
      });

      const segCount = 17;
      [1, -1].forEach(side => {
        // Curved solid end-link hugging watch bezel flush
        const endPos = strapArcPoint(side * (startA - 0.04));
        const endLink = new THREE.Mesh(new THREE.BoxGeometry(baseWidth, 0.22, 0.30), outerBrushed);
        endLink.position.copy(endPos);
        endLink.lookAt(strapArcPoint(side * (startA + 0.1)));
        strapGroup.add(endLink);

        for (let i = 0; i < segCount; i++) {
          const t0 = i / segCount;
          const t1 = (i + 1) / segCount;
          const a0 = side * (startA + (endA - startA) * t0);
          const a1 = side * (startA + (endA - startA) * t1);
          const p0 = strapArcPoint(a0);
          const p1 = strapArcPoint(a1);
          const mid = p0.clone().add(p1).multiplyScalar(0.5);
          // Micro-gap (0.86) separates every solid 3D link crisply!
          const segLen = p0.distanceTo(p1) * 0.86;
          const taper = 1 - t0 * 0.16;
          const w = baseWidth * taper;
          const thick = 0.175 - t0 * 0.035;

          const linkGroup = new THREE.Group();
          linkGroup.position.copy(mid);
          linkGroup.lookAt(p1);

          const sideW = w * 0.30;
          const midW = w * 0.34;
          const gSide = new THREE.BoxGeometry(sideW, thick, segLen);
          const gMid = new THREE.BoxGeometry(midW, thick * 1.08, segLen * 0.96);

          const l1 = new THREE.Mesh(gSide, outerBrushed); l1.position.x = -w * 0.34;
          const l2 = new THREE.Mesh(gMid, centerPolished);
          const l3 = new THREE.Mesh(gSide, outerBrushed); l3.position.x = w * 0.34;
          linkGroup.add(l1, l2, l3);
          strapGroup.add(linkGroup);
        }
      });
      return;
    }

    // LEATHER OR VULCANIZED FKM RUBBER STRAP
    const pbr = getStrapPbrMaps(model.key, colorObj.hex);
    const roughnessByKey = {
      alligator: 0.45,
      himalaya: 0.44,
      epsom: 0.54,
      alcantara: 0.88,
      fkm: 0.45
    };
    const bumpScaleByKey = {
      alligator: 0.048,
      himalaya: 0.048,
      epsom: 0.022,
      alcantara: 0.028,
      fkm: 0.018
    };

    const outerMat = new THREE.MeshStandardMaterial({
      map: pbr.albedoMap,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      bumpMap: pbr.bumpMap,
      bumpScale: bumpScaleByKey[model.key] ?? 0.02,
      roughness: roughnessByKey[model.key] ?? 0.50,
      metalness: model.family === 'rubber' ? 0.03 : 0.04,
      envMap: activeEnvMap,
      envMapIntensity: model.key === 'alcantara' ? 0.18 : 0.42
    });

    // Edge-paint lacquered sides (authentic handcrafted leather edge finish)
    const edgeMat = new THREE.MeshStandardMaterial({
      color: model.key === 'himalaya' ? 0x5c534c : new THREE.Color(colorObj.hex).multiplyScalar(0.55),
      roughness: 0.35,
      metalness: 0.05,
      envMap: activeEnvMap,
      envMapIntensity: 0.35
    });

    // Inner Lining Material: Cream/Tan Embossed Calfskin for Leather; Matte Grooved Dark Rubber for FKM
    const liningMat = model.family === 'leather'
      ? new THREE.MeshStandardMaterial({
          map: getEmbossedLiningTexture(state.lugWidth),
          roughness: 0.74,
          metalness: 0.02,
          envMap: activeEnvMap,
          envMapIntensity: 0.22
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(colorObj.hex).multiplyScalar(0.75),
          roughness: 0.62,
          metalness: 0.02
        });

    const stitchCfg = STITCH_COLORS[state.stitchColor] || STITCH_COLORS.match;
    const stitchColorVal = stitchCfg.hex
      ? new THREE.Color(stitchCfg.hex)
      : (model.key === 'himalaya' ? new THREE.Color('#dfd7ca') : new THREE.Color(colorObj.hex).offsetHSL(0, 0, 0.14));
    const stitchMat = new THREE.MeshStandardMaterial({
      color: stitchColorVal,
      roughness: 0.72,
      metalness: 0.0
    });

    const holeMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.95 });

    const segCount = 24;
    [1, -1].forEach(side => {
      // Curved-end lug integration bolster (hugs watch case cleanly with zero gap!)
      const headPos = strapArcPoint(side * (startA - 0.03));
      const headBolster = new THREE.Mesh(new THREE.BoxGeometry(baseWidth, 0.21, 0.26), outerMat);
      headBolster.position.copy(headPos);
      headBolster.lookAt(strapArcPoint(side * (startA + 0.12)));
      strapGroup.add(headBolster);

      for (let i = 0; i < segCount; i++) {
        const t0 = i / segCount;
        const t1 = (i + 1) / segCount;
        const a0 = side * (startA + (endA - startA) * t0);
        const a1 = side * (startA + (endA - startA) * t1);
        const p0 = strapArcPoint(a0);
        const p1 = strapArcPoint(a1);
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const segLen = p0.distanceTo(p1) * 1.14;

        // Taper width (lug -> buckle) AND real physical thickness (4.5mm -> 2.5mm!)
        const widthTaper = 1 - t0 * 0.16;
        const w = baseWidth * widthTaper;
        const totalThick = 0.205 - t0 * 0.095; // 4.5mm at lugs tapering down to 2.5mm at tail!
        const outerThick = totalThick * 0.70;
        const innerThick = totalThick * 0.30;

        const seg = new THREE.Group();
        seg.position.copy(mid);
        seg.lookAt(p1);

        // Outer padded leather/rubber layer (+Y is outside of wrist loop on side=1; check radial normal!)
        // On side=1 (top half), lookAt(p1) points along tangent (+Z forward -> towards -Z rear), up is +Y which points outward!
        // Compute exact outward direction in seg local space:
        const outDir = mid.clone().sub(new THREE.Vector3(0, 0, -1.68)).normalize();
        const segQuat = seg.quaternion.clone().invert();
        const localOut = outDir.clone().applyQuaternion(segQuat);
        const outSign = localOut.y >= 0 ? 1 : -1;

        const outerGeo = new THREE.BoxGeometry(w, outerThick, segLen);
        const outerMesh = new THREE.Mesh(outerGeo, [edgeMat, edgeMat, outerMat, outerMat, edgeMat, edgeMat]);
        outerMesh.position.y = outSign * (innerThick * 0.5);
        seg.add(outerMesh);

        // Inner Lining Layer (Cream Embossed HST WATCH Calfskin or FKM Vent Ribs)
        const innerGeo = new THREE.BoxGeometry(w * 0.97, innerThick, segLen * 0.98);
        const innerMesh = new THREE.Mesh(innerGeo, liningMat);
        innerMesh.position.y = -outSign * (outerThick * 0.5);
        seg.add(innerMesh);

        // FKM Rubber Inner Ventilation Grooves
        if (model.key === 'fkm' && i % 2 === 0 && i > 1 && i < segCount - 2) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.022, segLen * 0.38), edgeMat);
          rib.position.y = -outSign * (totalThick * 0.52);
          seg.add(rib);
        }

        // 3D Raised Parallel Saddle Stitching along both left & right edges
        if (model.supportsStitch && i >= 1 && i < segCount - 1) {
          const stGeo = new THREE.BoxGeometry(0.022, 0.024, segLen * 0.58);
          [-w * 0.42, w * 0.42].forEach(sx => {
            const st = new THREE.Mesh(stGeo, stitchMat);
            st.position.set(sx, outSign * (totalThick * 0.52), 0);
            st.rotation.y = sx < 0 ? 0.12 : -0.12; // Classic slanted hand saddle-stitch angle!
            seg.add(st);
          });
        }

        // Sharp Punched Tang Pin Holes along lower strap tail (side === -1)
        if (side === -1 && i >= 12 && i <= 20 && i % 2 === 0) {
          const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, totalThick + 0.02, 14), holeMat);
          seg.add(hole);
        }

        // 2 Keepers on upper strap (1 fixed near clasp + 1 floating movable keeper)
        if (side === 1 && (i === 17 || i === 20)) {
          const keeper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.11, totalThick + 0.12, 0.15), [edgeMat, edgeMat, outerMat, outerMat, outerMat, outerMat]);
          seg.add(keeper);
        }

        strapGroup.add(seg);
      }

      // Embossed HST WATCH Inner Lining Plaque on upper strap inner surface (crisp & readable at 45° / 180°)
      if (model.family === 'leather' && side === 1) {
        const pMid = strapArcPoint(side * 1.95);
        const pNext = strapArcPoint(side * 2.08);
        const plaque = new THREE.Mesh(
          new THREE.PlaneGeometry(baseWidth * 0.74, 1.18),
          new THREE.MeshStandardMaterial({
            map: getEmbossedLiningTexture(state.lugWidth),
            roughness: 0.72,
            metalness: 0.02,
            side: THREE.DoubleSide
          })
        );
        const inward = pMid.clone().sub(new THREE.Vector3(0, 0, -1.68)).normalize().multiplyScalar(-0.125);
        plaque.position.copy(pMid).add(inward);
        plaque.lookAt(new THREE.Vector3(0, 0, -1.68));
        strapGroup.add(plaque);
      }
    });
  }

  // ========================
  // 6. SCULPTED 3D TANG BUCKLE & DEPLOYANT BUTTERFLY CLASP
  // ========================
  function rebuildClaspMesh() {
    clearGroup(claspGroup);
    const resolvedMetal = state.claspColor === 'auto' ? state.caseColor : state.claspColor;
    const polishedMat = createMetalMaterial(resolvedMetal, { roughness: 0.13 });
    const brushedMat = createMetalMaterial(resolvedMetal, { roughness: 0.26, brushed: true });
    const w = 0.84 * (state.lugWidth / 20);

    const rearPos = strapArcPoint(Math.PI);
    claspGroup.position.copy(rearPos);

    if (state.claspType === 'pin') {
      // Solid Machined Tang Buckle (beveled outer frame + pin crossbar + tapered tang)
      const sideGeo = new THREE.BoxGeometry(0.085, 0.50, 0.085);
      const topGeo = new THREE.BoxGeometry(w * 1.14, 0.095, 0.085);
      const lBar = new THREE.Mesh(sideGeo, polishedMat); lBar.position.set(-w * 0.52, 0, -0.05);
      const rBar = new THREE.Mesh(sideGeo, polishedMat); rBar.position.set(w * 0.52, 0, -0.05);
      const tBar = new THREE.Mesh(topGeo, polishedMat); tBar.position.set(0, 0.22, -0.05);
      const bBar = new THREE.Mesh(topGeo, brushedMat); bBar.position.set(0, -0.22, -0.05);
      const tang = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.045), polishedMat); tang.position.set(0, 0.01, -0.085);
      claspGroup.add(lBar, rBar, tBar, bBar, tang);
    } else {
      // Luxury 316L Butterfly Deployant Clasp (twin folding blades + brushed bridge + twin push-buttons)
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, 0.68, 0.13), brushedMat);
      bridge.position.set(0, 0, -0.05);
      const centerCrest = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.30, 0.06), polishedMat);
      centerCrest.position.set(0, 0, -0.125);
      const wingUp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.52, 0.05), polishedMat);
      wingUp.position.set(0, 0.42, 0.07);
      wingUp.rotation.x = 0.28;
      const wingDn = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.52, 0.05), polishedMat);
      wingDn.position.set(0, -0.42, 0.07);
      wingDn.rotation.x = -0.28;
      const pushL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.20, 0.09), polishedMat); pushL.position.set(-w * 0.58, 0, -0.05);
      const pushR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.20, 0.09), polishedMat); pushR.position.set(w * 0.58, 0, -0.05);
      claspGroup.add(bridge, centerCrest, wingUp, wingDn, pushL, pushR);
    }
  }

  // ========================
  // 7. 3D SAMPLE WRIST (PROPORTION TRY-ON)
  // ========================
  function buildSampleWrist() {
    clearGroup(wristGroup);
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc99672,
      roughness: 0.74,
      metalness: 0.02,
      envMap: activeEnvMap,
      envMapIntensity: 0.22
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x133a2e,
      roughness: 0.85,
      metalness: 0.0
    });

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(1.50, 1.64, 8.2, 48), skinMat);
    wrist.rotation.z = Math.PI / 2;
    wrist.scale.set(1, 1, 0.84);
    wrist.position.set(-0.6, 0, -1.68);
    wristGroup.add(wrist);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.76, 1.86, 3.0, 48), cuffMat);
    cuff.rotation.z = Math.PI / 2;
    cuff.scale.set(1, 1, 0.88);
    cuff.position.set(-4.3, 0, -1.68);
    wristGroup.add(cuff);

    wristGroup.visible = state.showWrist;
  }

  // ========================
  // INIT THREE.JS SCENE
  // ========================
  function initThreeScene() {
    const wrap = document.getElementById('studio-3d-canvas-wrap');
    if (!wrap || typeof THREE === 'undefined') return;

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputEncoding = THREE.sRGBEncoding;
    wrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, wrap.clientWidth / Math.max(1, wrap.clientHeight), 0.1, 100);

    envMapDay = createEquirectangularEnvMap(false);
    envMapEvening = createEquirectangularEnvMap(true);
    activeEnvMap = envMapDay;
    scene.environment = activeEnvMap;

    // Key Light (top-left) + Fill + Rim
    hemiLight = new THREE.HemisphereLight(0xf6f8fc, 0x121418, 0.42);
    scene.add(hemiLight);

    keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(-5.5, 7.5, 6.5);
    scene.add(keyLight);

    fillLight = new THREE.DirectionalLight(0xffe6bd, 0.48);
    fillLight.position.set(6, 1.5, 4);
    scene.add(fillLight);

    rimLight = new THREE.DirectionalLight(0xc2dcff, 0.85);
    rimLight.position.set(0, 4.5, -7);
    scene.add(rimLight);

    // Soft Contact Shadow
    shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 6.4),
      new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -2.35, 0);
    scene.add(shadowPlane);

    watchRoot = new THREE.Group();
    watchRoot.position.set(0, 0.05, 1.65);
    scene.add(watchRoot);

    caseGroup = new THREE.Group();
    dialGroup = new THREE.Group();
    strapGroup = new THREE.Group();
    claspGroup = new THREE.Group();
    wristGroup = new THREE.Group();
    watchRoot.add(caseGroup, dialGroup, strapGroup, claspGroup, wristGroup);

    rebuildCaseMesh();
    rebuildDialMesh();
    rebuildStrapMesh();
    rebuildClaspMesh();
    buildSampleWrist();

    // Pointer Drag Orbit + Scroll Zoom
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      orbit.dragging = true;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      if (state.autoRotate) {
        state.autoRotate = false;
        document.getElementById('cam-btn-rotate')?.classList.remove('active');
      }
      dom.setPointerCapture?.(e.pointerId);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!orbit.dragging) return;
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      orbit.targetTheta -= dx * 0.0085;
      orbit.targetPhi = Math.max(0.28, Math.min(Math.PI - 0.28, orbit.targetPhi - dy * 0.0075));
    });
    const endDrag = () => { orbit.dragging = false; };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      orbit.targetRadius = Math.max(5.0, Math.min(13.5, orbit.targetRadius + e.deltaY * 0.0045));
    }, { passive: false });

    const onResize = () => {
      if (!wrap || !renderer || !camera) return;
      const w = wrap.clientWidth;
      const h = Math.max(1, wrap.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    if (window.ResizeObserver) new ResizeObserver(onResize).observe(wrap);

    function animate() {
      requestAnimationFrame(animate);
      if (state.autoRotate && !orbit.dragging) {
        orbit.targetTheta += 0.0045;
      }
      orbit.theta += (orbit.targetTheta - orbit.theta) * 0.09;
      orbit.phi += (orbit.targetPhi - orbit.phi) * 0.09;
      orbit.radius += (orbit.targetRadius - orbit.radius) * 0.09;

      camera.position.x = orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta);
      camera.position.y = orbit.radius * Math.cos(orbit.phi);
      camera.position.z = orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta);
      camera.lookAt(0, 0, 0);

      const now = new Date();
      const sec = now.getSeconds() + now.getMilliseconds() / 1000;
      const min = now.getMinutes() + sec / 60;
      const hr = (now.getHours() % 12) + min / 60;
      if (handSec) handSec.rotation.z = -(sec / 60) * Math.PI * 2;
      if (handMin) handMin.rotation.z = -(min / 60) * Math.PI * 2;
      if (handHour) handHour.rotation.z = -(hr / 12) * Math.PI * 2;

      renderer.render(scene, camera);
    }
    animate();
  }

  // ========================
  // UI RENDERERS & AI STYLIST
  // ========================
  function formatMoney(n) {
    return Number(n || 0).toLocaleString('vi-VN') + 'đ';
  }

  function renderStrapGrid() {
    const grid = document.getElementById('strap-grid');
    if (!grid) return;
    const filtered = state.materialFilter === 'all'
      ? STRAP_MODELS
      : STRAP_MODELS.filter(s => s.family === state.materialFilter);

    const texPreviewStyles = {
      alligator: 'background: repeating-linear-gradient(90deg, #522d16 0px, #522d16 14px, #291307 16px), repeating-linear-gradient(0deg, rgba(255,255,255,0.12) 0px, rgba(0,0,0,0.35) 11px);',
      himalaya: 'background: linear-gradient(90deg, #5d554e 0%, #cfc8be 24%, #f7f4ee 50%, #cfc8be 76%, #5d554e 100%);',
      epsom: 'background: repeating-linear-gradient(45deg, #7a421d 0px, #683616 3px, #854b24 6px);',
      alcantara: 'background: radial-gradient(circle at 35% 35%, #2b5442, #152b21);',
      solid_steel: 'background: linear-gradient(90deg, #adb5c0 0%, #dce2ea 28%, #8f98a6 31%, #ffffff 50%, #8f98a6 69%, #dce2ea 72%, #adb5c0 100%);',
      fkm: 'background: linear-gradient(90deg, #17191e 0%, #272b33 24%, #111317 26%, #2b303a 50%, #111317 74%, #272b33 76%, #17191e 100%);'
    };

    grid.innerHTML = filtered.map(s => `
      <button type="button" class="strap-card ${s.id === state.strapId ? 'active' : ''}" onclick="Studio3D.selectStrap(${s.id})">
        <span class="strap-check" style="z-index:4;"><i class="fa-solid fa-check"></i></span>
        <div class="strap-swatch-tex" style="${texPreviewStyles[s.key] || ''}">
          ${s.badge ? `<span style="position:absolute;top:4px;left:4px;z-index:3;background:#E5B842;color:#0D0D0D;font-size:8.5px;font-weight:800;padding:2px 5px;border-radius:3px;line-height:1;box-shadow:0 1px 4px rgba(0,0,0,0.35);">${s.badge}</span>` : ''}
        </div>
        <div class="strap-card-name">${s.name}</div>
        <div class="strap-card-price">${formatMoney(s.price)}</div>
      </button>
    `).join('');
  }

  function renderStrapColorSwatches() {
    const wrap = document.getElementById('strap-color-swatches');
    const nameEl = document.getElementById('selected-color-name');
    if (!wrap) return;

    const model = getActiveStrapModel();
    const palette = getActivePalette();
    if (!palette.some(c => c.key === state.strapColorKey)) {
      state.strapColorKey = model.defaultColor;
    }
    const active = palette.find(c => c.key === state.strapColorKey) || palette[0];
    if (nameEl) nameEl.textContent = active.label;

    wrap.innerHTML = palette.map(c => `
      <button type="button" class="swatch-item ${c.key === active.key ? 'active' : ''}" onclick="Studio3D.setStrapColor('${c.key}')">
        <span class="swatch-dot" style="background:${c.hex};"></span>
        <span class="swatch-label">${c.label}</span>
      </button>
    `).join('');

    const stBlock = document.getElementById('stitching-block');
    if (stBlock) stBlock.style.display = model.supportsStitch ? 'block' : 'none';
  }

  function buildAiRecommendations() {
    const metalName = (CASE_METALS[state.caseColor] || CASE_METALS.silver).fullLabel;
    const dialName = (DIAL_COLORS[state.dialColor] || DIAL_COLORS.green).label;
    const shapeName = SHAPE_LABELS[state.caseShape];
    const isGoldTone = state.caseColor === 'gold' || state.caseColor === 'rosegold';
    const isSport = state.caseShape === 'tonneau';

    const dressStrapColor = (state.dialColor === 'green' || state.dialColor === 'brown' || isGoldTone) ? 'coffee' : (state.dialColor === 'navy' ? 'navy' : 'tan');
    const dressColorLabel = (STRAP_COLORS_SOFT.find(c => c.key === dressStrapColor) || STRAP_COLORS_SOFT[0]).label;

    const cards = [
      {
        tag: '1. Chuẩn Doanh Nhân / Quyền Lực',
        title: `Dây Da Cá Sấu Pháp ${dressColorLabel} + Khóa Bướm ${CASE_METALS[state.caseColor].label}`,
        reason: `Vỏ ${metalName} kết hợp mặt số ${dialName} (${shapeName}) cực kỳ tôn dáng khi đi cùng Dây da cá sấu Pháp màu ${dressColorLabel} và Khóa bướm đồng bộ — tạo diện mạo quyền lực chuẩn doanh nhân.`,
        apply: { strapId: 9004, color: dressStrapColor, stitch: isGoldTone ? 'gold' : 'cream', clasp: 'butterfly' }
      },
      {
        tag: '2. Thượng Lưu / Sưu Tầm Giới Hạn',
        title: isSport
          ? `Dây Thép 316L Đúc Đặc ${isGoldTone ? 'Demi Bạc–Vàng' : 'Nguyên Khối'}`
          : 'Dây Da Cá Sấu Bạch Tạng (Himalaya) + Khóa Bướm',
        reason: isSport
          ? `Tối ưu sự đầm tay và ánh bắt sáng sắc nét cho phôi ${shapeName} với các mắt thép phay xước xen kẽ đánh bóng gương.`
          : `Vân cá sấu Bạch Tạng trắng ngà chuyển khói là đỉnh cao chế tác thủ công, làm nổi bật chiều sâu chải tia Sunburst của mặt số ${dialName}.`,
        apply: isSport
          ? { strapId: 9005, color: isGoldTone ? 'metal_twotone' : (state.caseColor === 'black' ? 'metal_black' : 'metal_silver'), stitch: 'match', clasp: 'butterfly' }
          : { strapId: 9006, color: 'himalaya_ivory', stitch: 'cream', clasp: 'butterfly' }
      },
      {
        tag: '3. Thể Thao / Năng Động Hằng Ngày',
        title: 'Dây Cao Su Lưu Hóa FKM Đầu Cong Đen Tuyền Chỉ Đỏ',
        reason: `Phần đầu dây FKM đúc cong ôm khít càng vỏ ${metalName} không kẽ hở, có rãnh thoát khí mặt trong, phù hợp đeo năng động và chống nước tuyệt đối.`,
        apply: { strapId: 9001, color: 'black', stitch: 'red', clasp: 'pin' }
      }
    ];

    const drawer = document.getElementById('ai-suggestions-drawer');
    if (!drawer) return;
    drawer.innerHTML = cards.map((c, idx) => `
      <div class="ai-sug-card">
        <div>
          <div class="ai-sug-tag">${c.tag}</div>
          <div class="ai-sug-title">${c.title}</div>
          <div class="ai-sug-reason">${c.reason}</div>
        </div>
        <button type="button" class="ai-sug-apply" onclick="Studio3D.applyAiCard(${idx})">Thử ngay</button>
      </div>
    `).join('');
    window.__STUDIO_AI_CARDS__ = cards;
  }

  function updateHudAndSummary() {
    const model = getActiveStrapModel();
    const colorObj = getActiveStrapColorObj();
    const metalObj = CASE_METALS[state.caseColor] || CASE_METALS.silver;
    const claspExtra = state.claspType === 'butterfly' ? 650000 : 0;
    const totalPrice = model.price + claspExtra;
    const claspLabel = state.claspType === 'butterfly' ? 'Khóa bướm 316L' : 'Khóa xiên đúc';

    const watchDisplay = state.watchLabel || `${SHAPE_LABELS[state.caseShape]} • ${metalObj.label}`;
    const strapDisplay = `${model.name} • ${colorObj.label}`;

    const hudW = document.getElementById('hud-watch-name');
    const hudS = document.getElementById('hud-strap-name');
    const hudL = document.getElementById('hud-lug-width');
    if (hudW) hudW.textContent = watchDisplay;
    if (hudS) hudS.textContent = strapDisplay;
    if (hudL) hudL.textContent = `${state.lugWidth}mm`;

    const summaryEl = document.getElementById('cfg-summary-text');
    const priceEl = document.getElementById('cfg-total-price');
    if (summaryEl) summaryEl.textContent = `${model.name} ${colorObj.label} - ${state.lugWidth}mm - ${claspLabel}`;
    if (priceEl) priceEl.textContent = formatMoney(totalPrice);
  }

  // ========================
  // 4-STEP PURE HTML5 CANVAS INTERACTIVE DIAL CROPPER (1024x1024 HD)
  // ========================
  const cropState = {
    sourceImage: null,
    baseScale: 1,
    zoom: 1.75,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    bound: false
  };

  function getCropViewportDims() {
    const vp = document.getElementById('dial-crop-viewport');
    const size = vp ? (vp.clientWidth || (window.innerWidth <= 600 ? 260 : 320)) : 320;
    const scaleFactor = size / 320;
    if (state.caseShape === 'round') {
      const d = Math.round(280 * scaleFactor);
      return { vpSize: size, maskW: d, maskH: d, shape: 'round' };
    }
    return {
      vpSize: size,
      maskW: Math.round(240 * scaleFactor),
      maskH: Math.round(280 * scaleFactor),
      shape: state.caseShape
    };
  }

  function addMaskSubpath(ctx, cx, cy, maskW, maskH, shape) {
    if (shape === 'round') {
      ctx.moveTo(cx + maskW / 2, cy);
      ctx.arc(cx, cy, maskW / 2, 0, Math.PI * 2);
    } else if (shape === 'tonneau') {
      const hw = maskW / 2;
      const hh = maskH / 2;
      const rx = hw * 0.42;
      ctx.moveTo(cx - hw + rx, cy - hh);
      ctx.quadraticCurveTo(cx, cy - hh - 8, cx + hw - rx, cy - hh);
      ctx.quadraticCurveTo(cx + hw + 10, cy, cx + hw - rx, cy + hh);
      ctx.quadraticCurveTo(cx, cy + hh + 8, cx - hw + rx, cy + hh);
      ctx.quadraticCurveTo(cx - hw - 10, cy, cx - hw + rx, cy - hh);
    } else {
      const x = cx - maskW / 2;
      const y = cy - maskH / 2;
      const r = 20;
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + maskW - r, y);
      ctx.quadraticCurveTo(x + maskW, y, x + maskW, y + r);
      ctx.lineTo(x + maskW, y + maskH - r);
      ctx.quadraticCurveTo(x + maskW, y + maskH, x + maskW - r, y + maskH);
      ctx.lineTo(x + r, y + maskH);
      ctx.quadraticCurveTo(x, y + maskH, x, y + maskH - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
    }
    ctx.closePath();
  }

  function renderCropCanvas() {
    const canvas = document.getElementById('dial-crop-canvas');
    const img = cropState.sourceImage;
    if (!canvas || !img) return;

    const { vpSize, maskW, maskH, shape } = getCropViewportDims();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(vpSize * dpr) || canvas.height !== Math.round(vpSize * dpr)) {
      canvas.width = Math.round(vpSize * dpr);
      canvas.height = Math.round(vpSize * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vpSize, vpSize);

    // Dark studio canvas backdrop
    ctx.fillStyle = '#08090B';
    ctx.fillRect(0, 0, vpSize, vpSize);

    // 1. Draw transformed user photo
    ctx.save();
    ctx.translate(vpSize / 2 + cropState.offsetX, vpSize / 2 + cropState.offsetY);
    ctx.rotate((cropState.rotation * Math.PI) / 180);
    const drawScale = cropState.baseScale * cropState.zoom;
    ctx.scale(drawScale, drawScale);
    ctx.drawImage(img, -(img.naturalWidth || img.width) / 2, -(img.naturalHeight || img.height) / 2);
    ctx.restore();

    // 2. Dim outside overlay mask rgba(0,0,0,0.75) using even-odd fill rule (exact round/square/tonneau cutout)
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.beginPath();
    ctx.rect(0, 0, vpSize, vpSize);
    addMaskSubpath(ctx, vpSize / 2, vpSize / 2, maskW, maskH, shape);
    ctx.fill('evenodd');
    ctx.restore();

    // 3. Subtle center crosshair for precision dial centering
    ctx.save();
    ctx.strokeStyle = 'rgba(229, 184, 66, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(vpSize / 2 - 12, vpSize / 2);
    ctx.lineTo(vpSize / 2 + 12, vpSize / 2);
    ctx.moveTo(vpSize / 2, vpSize / 2 - 12);
    ctx.lineTo(vpSize / 2, vpSize / 2 + 12);
    ctx.stroke();
    ctx.restore();

    // 4. Gold 2px dashed overlay guide border
    ctx.save();
    ctx.beginPath();
    addMaskSubpath(ctx, vpSize / 2, vpSize / 2, maskW, maskH, shape);
    ctx.strokeStyle = '#E5B842';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function syncCropSlidersUI() {
    const zSlider = document.getElementById('crop-zoom-range');
    const zVal = document.getElementById('crop-zoom-val');
    const rSlider = document.getElementById('crop-rot-range');
    const rVal = document.getElementById('crop-rot-val');
    if (zSlider) zSlider.value = cropState.zoom.toFixed(2);
    if (zVal) zVal.textContent = `${cropState.zoom.toFixed(2)}×`;
    if (rSlider) rSlider.value = String(Math.round(cropState.rotation));
    if (rVal) rVal.textContent = `${Math.round(cropState.rotation)}°`;
  }

  function bindCropEventsOnce() {
    if (cropState.bound) return;
    const vp = document.getElementById('dial-crop-viewport');
    if (!vp) return;
    cropState.bound = true;

    const startPan = (clientX, clientY) => {
      cropState.dragging = true;
      cropState.lastX = clientX;
      cropState.lastY = clientY;
    };
    const movePan = (clientX, clientY) => {
      if (!cropState.dragging) return;
      const dx = clientX - cropState.lastX;
      const dy = clientY - cropState.lastY;
      cropState.lastX = clientX;
      cropState.lastY = clientY;
      cropState.offsetX += dx;
      cropState.offsetY += dy;
      renderCropCanvas();
    };
    const stopPan = () => { cropState.dragging = false; };

    // Mouse pan
    vp.addEventListener('mousedown', (e) => {
      e.preventDefault();
      startPan(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => movePan(e.clientX, e.clientY));
    window.addEventListener('mouseup', stopPan);

    // Touch pan (mobile)
    vp.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        e.preventDefault();
        startPan(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });
    vp.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && cropState.dragging) {
        e.preventDefault();
        movePan(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: false });
    vp.addEventListener('touchend', stopPan);

    // Scroll wheel zoom inside cropper viewport
    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      Studio3D.nudgeCropZoom(delta);
    }, { passive: false });
  }

  function openCropperModalInternal(img, resetTransform) {
    cropState.sourceImage = img;
    const modal = document.getElementById('dial-cropper-modal');
    modal?.classList.add('active');
    bindCropEventsOnce();

    const { maskW, maskH } = getCropViewportDims();
    const minImgSide = Math.max(1, Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const minMaskSide = Math.min(maskW, maskH);
    cropState.baseScale = minMaskSide / minImgSide;

    if (resetTransform) {
      // Smart auto-center & 1.75x default zoom to immediately frame dial & exclude old straps
      cropState.zoom = 1.75;
      cropState.rotation = 0;
      cropState.offsetX = 0;
      cropState.offsetY = 0;
    }

    const sub = document.getElementById('crop-shape-subtitle');
    if (sub) {
      sub.textContent = `Đang căn chỉnh cho phôi: ${SHAPE_LABELS[state.caseShape]} (Xuất 1024×1024px HD)`;
    }

    syncCropSlidersUI();
    requestAnimationFrame(() => renderCropCanvas());
  }

  function syncSectionAStatusUI() {
    const uploadZone = document.getElementById('ai-upload-zone');
    const card = document.getElementById('dial-applied-card');
    const thumb = document.getElementById('dial-applied-thumb');
    const handsWrap = document.getElementById('dial-hands-toggle-wrap');
    const handsCheck = document.getElementById('toggle-custom-3d-hands');

    const hasCustom = Boolean(state.customDialTextureUrl);
    if (uploadZone) uploadZone.style.display = hasCustom ? 'none' : 'block';
    if (card) card.classList.toggle('active', hasCustom);
    if (thumb && hasCustom) thumb.src = state.customDialTextureUrl;
    if (handsWrap) handsWrap.classList.toggle('active', hasCustom);
    if (handsCheck) handsCheck.checked = Boolean(state.showCustomHands);
  }

  // ========================
  // PUBLIC CONTROLLER API
  // ========================
  const Studio3D = {
    switchStep(stepNum) {
      state.step = stepNum;
      [1, 2].forEach(n => {
        document.getElementById(`step-tab-${n}`)?.classList.toggle('active', n === stepNum);
        document.getElementById(`step-tab-${n}`)?.setAttribute('aria-selected', n === stepNum ? 'true' : 'false');
        document.getElementById(`cfg-pane-${n}`)?.classList.toggle('active', n === stepNum);
      });
      if (stepNum === 2) buildAiRecommendations();
    },

    setCaseShape(shape) {
      state.caseShape = shape;
      if (!state.customDialTextureUrl) state.watchLabel = '';
      document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === shape));
      rebuildCaseMesh();
      rebuildDialMesh();
      rebuildStrapMesh();
      buildAiRecommendations();
      updateHudAndSummary();
    },

    setCaseColor(colorKey) {
      state.caseColor = colorKey;
      if (!state.customDialTextureUrl) state.watchLabel = '';
      document.querySelectorAll('[data-case]').forEach(b => b.classList.toggle('active', b.dataset.case === colorKey));
      rebuildCaseMesh();
      if (state.claspColor === 'auto') rebuildClaspMesh();
      buildAiRecommendations();
      updateHudAndSummary();
    },

    setDialColor(dialKey) {
      state.dialColor = dialKey;
      if (state.customDialTexture) {
        state.customDialTexture.dispose();
        state.customDialTexture = null;
      }
      state.customDialTextureUrl = null;
      state.showCustomHands = false;
      state.watchLabel = '';
      document.querySelectorAll('[data-dial]').forEach(b => b.classList.toggle('active', b.dataset.dial === dialKey));
      syncSectionAStatusUI();
      rebuildDialMesh();
      buildAiRecommendations();
      updateHudAndSummary();
    },

    setLugWidth(mm) {
      state.lugWidth = Number(mm);
      document.querySelectorAll('.lug-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.lug) === state.lugWidth));
      rebuildCaseMesh();
      rebuildStrapMesh();
      rebuildClaspMesh();
      updateHudAndSummary();
    },

    toggleLugGuide(open) {
      document.getElementById('lug-guide-modal')?.classList.toggle('active', open);
    },

    // BƯỚC 1: Mở Modal Căn Chỉnh ngay lập tức (không tự dán ảnh thô lên 3D)
    handlePhotoUpload(event) {
      const input = event.target;
      const file = input?.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          openCropperModalInternal(img, true);
          if (input) input.value = '';
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    },

    openRecropModal() {
      if (!cropState.sourceImage) {
        document.getElementById('watch-photo-input')?.click();
        return;
      }
      openCropperModalInternal(cropState.sourceImage, false);
    },

    closeCropperModal() {
      document.getElementById('dial-cropper-modal')?.classList.remove('active');
    },

    setCropZoom(val) {
      cropState.zoom = Math.max(0.5, Math.min(4.0, Number(val) || 1));
      syncCropSlidersUI();
      renderCropCanvas();
    },

    nudgeCropZoom(delta) {
      Studio3D.setCropZoom(cropState.zoom + delta);
    },

    setCropRotation(deg) {
      cropState.rotation = Math.max(-45, Math.min(45, Math.round(Number(deg) || 0)));
      syncCropSlidersUI();
      renderCropCanvas();
    },

    // BƯỚC 3 & BƯỚC 4: Trích xuất 1024x1024px thuần Canvas & ánh xạ Texture Three.js
    confirmCropTo3D() {
      const img = cropState.sourceImage;
      if (!img) return;

      const { maskW, maskH } = getCropViewportDims();
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 1024;
      exportCanvas.height = 1024;
      const ctx = exportCanvas.getContext('2d');
      ctx.clearRect(0, 0, 1024, 1024);

      // Exact pixel-for-pixel transformation from gold overlay mask -> 1024x1024 HD texture
      ctx.save();
      ctx.scale(1024 / maskW, 1024 / maskH);
      ctx.translate(maskW / 2 + cropState.offsetX, maskH / 2 + cropState.offsetY);
      ctx.rotate((cropState.rotation * Math.PI) / 180);
      const drawScale = cropState.baseScale * cropState.zoom;
      ctx.scale(drawScale, drawScale);
      ctx.drawImage(img, -(img.naturalWidth || img.width) / 2, -(img.naturalHeight || img.height) / 2);
      ctx.restore();

      const dataUrl = exportCanvas.toDataURL('image/png', 1.0);
      state.customDialTextureUrl = dataUrl;
      state.watchLabel = `Mặt đồng hồ của bạn • ${CASE_METALS[state.caseColor].label}`;

      // Load texture via THREE.TextureLoader with sRGB color space & 16x anisotropy
      const loader = new THREE.TextureLoader();
      loader.load(dataUrl, (texture) => {
        if (state.customDialTexture) state.customDialTexture.dispose();
        texture.encoding = THREE.sRGBEncoding;
        if ('colorSpace' in texture && THREE.SRGBColorSpace) {
          texture.colorSpace = THREE.SRGBColorSpace;
        }
        const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 16;
        texture.anisotropy = Math.min(16, maxAniso);
        texture.needsUpdate = true;

        state.customDialTexture = texture;
        Studio3D.closeCropperModal();
        syncSectionAStatusUI();
        rebuildDialMesh();
        updateHudAndSummary();
        Studio3D.setCameraPreset('front');
        window.showToast?.('Đã áp dụng mặt đồng hồ HD 1024px khít 100% lòng kính 3D!', 'success');
      });
    },

    toggleCustom3dHands(enabled) {
      state.showCustomHands = Boolean(enabled);
      rebuildDialMesh();
    },

    clearUploadedPhoto() {
      if (state.customDialTexture) {
        state.customDialTexture.dispose();
        state.customDialTexture = null;
      }
      state.customDialTextureUrl = null;
      state.showCustomHands = false;
      state.watchLabel = '';
      cropState.sourceImage = null;
      const input = document.getElementById('watch-photo-input');
      if (input) input.value = '';
      syncSectionAStatusUI();
      rebuildDialMesh();
      updateHudAndSummary();
      window.showToast?.('Đã khôi phục mặt số 3D chải tia Sunburst & bộ kim mặc định.', 'info');
    },

    filterStraps(mat) {
      state.materialFilter = mat;
      document.querySelectorAll('.mat-pill').forEach(p => p.classList.toggle('active', p.dataset.mat === mat));
      renderStrapGrid();
    },

    selectStrap(strapId) {
      state.strapId = Number(strapId);
      const model = getActiveStrapModel();
      const palette = getActivePalette();
      if (!palette.some(c => c.key === state.strapColorKey)) {
        state.strapColorKey = model.defaultColor;
      }
      renderStrapGrid();
      renderStrapColorSwatches();
      rebuildStrapMesh();
      updateHudAndSummary();
    },

    setStrapColor(colorKey) {
      state.strapColorKey = colorKey;
      renderStrapColorSwatches();
      rebuildStrapMesh();
      updateHudAndSummary();
    },

    setStitchColor(stKey) {
      state.stitchColor = stKey;
      document.querySelectorAll('[data-stitch]').forEach(b => b.classList.toggle('active', b.dataset.stitch === stKey));
      rebuildStrapMesh();
    },

    setClaspType(type) {
      state.claspType = type;
      document.querySelectorAll('[data-clasp]').forEach(b => b.classList.toggle('active', b.dataset.clasp === type));
      rebuildClaspMesh();
      updateHudAndSummary();
    },

    setClaspColor(col) {
      state.claspColor = col;
      document.querySelectorAll('[data-clasp-color]').forEach(b => b.classList.toggle('active', b.dataset.claspColor === col));
      rebuildClaspMesh();
    },

    toggleAiSuggestions() {
      state.aiOpen = !state.aiOpen;
      buildAiRecommendations();
      document.getElementById('ai-suggestions-drawer')?.classList.toggle('open', state.aiOpen);
      const btn = document.getElementById('btn-ai-suggest');
      if (btn) btn.textContent = state.aiOpen ? 'Ẩn gợi ý' : 'Xem gợi ý';
    },

    applyAiCard(idx) {
      const card = window.__STUDIO_AI_CARDS__?.[idx];
      if (!card) return;
      const a = card.apply;
      state.materialFilter = 'all';
      document.querySelectorAll('.mat-pill').forEach(p => p.classList.toggle('active', p.dataset.mat === 'all'));
      state.strapId = a.strapId;
      state.strapColorKey = a.color;
      state.stitchColor = a.stitch;
      state.claspType = a.clasp;
      state.claspColor = 'auto';

      document.querySelectorAll('[data-stitch]').forEach(b => b.classList.toggle('active', b.dataset.stitch === a.stitch));
      document.querySelectorAll('[data-clasp]').forEach(b => b.classList.toggle('active', b.dataset.clasp === a.clasp));
      document.querySelectorAll('[data-clasp-color]').forEach(b => b.classList.toggle('active', b.dataset.claspColor === 'auto'));

      renderStrapGrid();
      renderStrapColorSwatches();
      rebuildStrapMesh();
      rebuildClaspMesh();
      updateHudAndSummary();
      window.showToast?.(`Đã áp dụng phối dây AI: ${card.title}`, 'success');
    },

    toggleWrist() {
      state.showWrist = !state.showWrist;
      if (wristGroup) wristGroup.visible = state.showWrist;
      document.getElementById('btn-toggle-wrist')?.classList.toggle('active', state.showWrist);
      if (state.showWrist) {
        orbit.targetTheta = 0.44;
        orbit.targetPhi = 1.24;
        orbit.targetRadius = 10.6;
      } else {
        orbit.targetRadius = 8.9;
      }
    },

    toggleAutoRotate() {
      state.autoRotate = !state.autoRotate;
      document.getElementById('cam-btn-rotate')?.classList.toggle('active', state.autoRotate);
    },

    setCameraPreset(preset) {
      state.autoRotate = false;
      document.querySelectorAll('.hud-cam-btn').forEach(b => {
        if (b.id !== 'cam-btn-light') b.classList.remove('active');
      });

      if (preset === 'front') {
        orbit.targetTheta = 0;
        orbit.targetPhi = Math.PI / 2;
        orbit.targetRadius = 8.4;
        document.getElementById('cam-btn-front')?.classList.add('active');
      } else if (preset === 'angle45') {
        orbit.targetTheta = 0.72;
        orbit.targetPhi = 1.20;
        orbit.targetRadius = 9.0;
        document.getElementById('cam-btn-angle45')?.classList.add('active');
      } else if (preset === 'clasp') {
        orbit.targetTheta = Math.PI + 0.35;
        orbit.targetPhi = 1.38;
        orbit.targetRadius = 7.8;
        document.getElementById('cam-btn-clasp')?.classList.add('active');
      }
    },

    toggleLighting() {
      state.lightingMode = state.lightingMode === 'daylight' ? 'evening' : 'daylight';
      const isEvening = state.lightingMode === 'evening';
      document.getElementById('studio-viewport-card')?.classList.toggle('lighting-evening', isEvening);
      document.getElementById('cam-btn-light')?.classList.toggle('active', isEvening);
      const label = document.getElementById('cam-light-label');
      if (label) label.textContent = isEvening ? 'Ánh sáng tiệc tối' : 'Ánh sáng ban ngày';

      activeEnvMap = isEvening ? envMapEvening : envMapDay;
      if (scene) scene.environment = activeEnvMap;
      if (keyLight && fillLight && rimLight && hemiLight) {
        if (isEvening) {
          keyLight.color.setHex(0xffc978);
          keyLight.intensity = 1.65;
          fillLight.color.setHex(0xff9b3d);
          rimLight.color.setHex(0xffe0a3);
          hemiLight.color.setHex(0xffe0b0);
        } else {
          keyLight.color.setHex(0xffffff);
          keyLight.intensity = 1.45;
          fillLight.color.setHex(0xffe6bd);
          rimLight.color.setHex(0xc2dcff);
          hemiLight.color.setHex(0xf6f8fc);
        }
      }
      rebuildCaseMesh();
      rebuildDialMesh();
      rebuildStrapMesh();
      rebuildClaspMesh();
    },

    buyCurrentStrap() {
      const model = getActiveStrapModel();
      const colorObj = getActiveStrapColorObj();
      const claspExtra = state.claspType === 'butterfly' ? 650000 : 0;
      const claspLabel = state.claspType === 'butterfly' ? 'Khóa bướm 316L' : 'Khóa xiên đúc';
      const fullName = `${model.name} ${colorObj.label} - ${state.lugWidth}mm - ${claspLabel}`;

      let thumb = '/images/hst-emblem.png';
      try {
        if (renderer && renderer.domElement) thumb = renderer.domElement.toDataURL('image/png');
      } catch {}

      if (typeof window.addToCart === 'function') {
        window.addToCart({
          id: model.id,
          name: fullName,
          brand: 'HST WATCH Thủ Công',
          price: model.price + claspExtra,
          image: thumb,
          stock: 30,
          claspType: state.claspType
        }, 1, true);
      }
    },

    saveSnapshot() {
      if (!renderer || !renderer.domElement) return;
      renderer.render(scene, camera);
      const srcCanvas = renderer.domElement;
      const out = document.createElement('canvas');
      out.width = srcCanvas.width;
      out.height = srcCanvas.height;
      const ctx = out.getContext('2d');

      const grad = ctx.createRadialGradient(out.width / 2, out.height / 2, 20, out.width / 2, out.height / 2, out.width * 0.65);
      grad.addColorStop(0, state.lightingMode === 'evening' ? '#2c2419' : '#242424');
      grad.addColorStop(1, '#0a0a0a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(srcCanvas, 0, 0);

      const pad = Math.round(out.width * 0.025);
      const barH = Math.max(54, Math.round(out.height * 0.095));
      ctx.fillStyle = 'rgba(13, 13, 13, 0.86)';
      ctx.fillRect(0, out.height - barH, out.width, barH);
      ctx.strokeStyle = '#E5B842';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, out.height - barH);
      ctx.lineTo(out.width, out.height - barH);
      ctx.stroke();

      const summaryText = document.getElementById('cfg-summary-text')?.textContent || 'HST WATCH 3D Strap';
      const priceText = document.getElementById('cfg-total-price')?.textContent || '';

      ctx.fillStyle = '#E5B842';
      ctx.font = `700 ${Math.max(15, Math.round(barH * 0.34))}px Inter, sans-serif`;
      ctx.fillText('HST WATCH • 3D STUDIO PBR', pad, out.height - barH * 0.56);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `500 ${Math.max(12, Math.round(barH * 0.26))}px Inter, sans-serif`;
      ctx.fillText(`${summaryText}  |  ${priceText}`, pad, out.height - barH * 0.22);

      const emblem = new Image();
      emblem.onload = () => {
        const es = Math.max(46, Math.round(out.width * 0.06));
        ctx.drawImage(emblem, out.width - es - pad, pad, es, es);
        triggerPngDownload(out);
      };
      emblem.onerror = () => triggerPngDownload(out);
      emblem.src = '/images/hst-emblem.png';
    },

    getCurrentConfig(includeSnapshot = false) {
      const model = STRAP_MODELS.find(m => m.id === state.strapId) || STRAP_MODELS[0];
      const allColors = [...STRAP_COLORS_SOFT, ...STRAP_COLORS_HIMALAYA, ...STRAP_COLORS_METAL];
      const colorObj = allColors.find(c => c.key === state.strapColorKey) || allColors[0];
      const claspExtra = state.claspType === 'butterfly' ? 650000 : 0;
      const claspLabel = state.claspType === 'butterfly' ? 'Khóa bướm 316L (+650k)' : 'Khóa xiên đúc 316L';
      const summaryText = document.getElementById('cfg-summary-text')?.textContent?.trim()
        || `${model.name} (${colorObj.label}) - ${state.lugWidth}mm - ${claspLabel}`;
      const watchLabel = document.getElementById('hud-watch-name')?.textContent?.trim()
        || state.watchLabel
        || `${SHAPE_LABELS[state.caseShape] || 'Mặt Tròn Cổ Điển'} • ${CASE_METALS[state.caseColor]?.label || 'Thép 316L'}`;

      let snapshotDataUrl = '';
      if (includeSnapshot && renderer && renderer.domElement) {
        try {
          renderer.render(scene, camera);
          const thumb = document.createElement('canvas');
          thumb.width = 240;
          thumb.height = 240;
          const ctx = thumb.getContext('2d');
          const grad = ctx.createRadialGradient(120, 120, 12, 120, 120, 160);
          grad.addColorStop(0, '#262626');
          grad.addColorStop(1, '#0a0a0a');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 240, 240);
          const src = renderer.domElement;
          const minSide = Math.min(src.width, src.height);
          const sx = (src.width - minSide) / 2;
          const sy = (src.height - minSide) / 2;
          ctx.drawImage(src, sx, sy, minSide, minSide, 0, 0, 240, 240);
          snapshotDataUrl = thumb.toDataURL('image/jpeg', 0.8);
        } catch {}
      }

      return {
        strapId: model.id,
        strapSku: model.key ? `HST-STR-${model.key.toUpperCase()}` : '',
        strapName: model.name,
        strapColor: colorObj.label,
        stitchColor: STITCH_COLORS[state.stitchColor]?.label || state.stitchColor,
        lugWidth: state.lugWidth,
        claspType: state.claspType,
        claspLabel,
        totalPrice: model.price + claspExtra,
        summaryText,
        watchLabel,
        snapshotDataUrl
      };
    },

    consultCurrentStrap() {
      const config = Studio3D.getCurrentConfig(true);
      if (typeof window.open3DStrapAIConsult === 'function') {
        window.open3DStrapAIConsult(config);
      } else if (typeof window.toggleChatbot === 'function' && typeof window.sendChatbotQuick === 'function') {
        window.toggleChatbot(true);
        window.sendChatbotQuick(`Tư vấn cấu hình 3D: ${config.summaryText}`);
      } else {
        window.open('/zalo', '_blank', 'noopener');
      }
    }
  };

  function triggerPngDownload(canvas) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `HST-WATCH-3D-Strap-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.showToast?.('Đã lưu ảnh thiết kế 3D sắc nét kèm logo HST WATCH!', 'success');
  }

  window.Studio3D = Studio3D;

  function boot() {
    renderStrapGrid();
    renderStrapColorSwatches();
    buildAiRecommendations();
    updateHudAndSummary();
    initThreeScene();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
