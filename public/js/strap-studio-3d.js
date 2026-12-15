/* =====================================================================
   HST WATCH — 3D INTERACTIVE WATCH STRAP STUDIO & AI ENGINE (Three.js)
   4 Independent PBR Watch Meshes + Procedural HDRI Studio + AI Vision
   ===================================================================== */

(function () {
  'use strict';

  // ========================
  // CATALOG & MATERIAL DEFINITIONS
  // ========================
  const CASE_METALS = {
    silver: { label: 'Thép Bạc', hex: 0xc2cad4, metalness: 0.95, roughness: 0.17 },
    gold: { label: 'Vàng Gold 18K', hex: 0xd9a734, metalness: 0.93, roughness: 0.19 },
    rosegold: { label: 'Vàng Hồng', hex: 0xc98360, metalness: 0.93, roughness: 0.19 },
    black: { label: 'Đen PVD', hex: 0x1a1d22, metalness: 0.82, roughness: 0.32 }
  };

  const DIAL_COLORS = {
    black: { label: 'Đen', primary: '#13161b', edge: '#07080a', indexColor: '#e8edf5', text: '#e5b842' },
    white: { label: 'Trắng', primary: '#f6f3eb', edge: '#ddd7c7', indexColor: '#1b2028', text: '#133a2e' },
    navy: { label: 'Xanh Navy', primary: '#142f59', edge: '#08162e', indexColor: '#f1f5f9', text: '#e5b842' },
    green: { label: 'Xanh Lá', primary: '#133a2e', edge: '#081c16', indexColor: '#f5efe0', text: '#e5b842' },
    brown: { label: 'Nâu', primary: '#56331e', edge: '#2a160b', indexColor: '#f5e4c3', text: '#e5b842' }
  };

  const SHAPE_LABELS = {
    round: 'Mặt tròn 40mm',
    square: 'Mặt vuông 38mm',
    tonneau: 'Mặt Tonneau 42mm'
  };

  const STRAP_MODELS = [
    { id: 9001, key: 'alligator', family: 'leather', name: 'Da cá sấu Pháp', price: 500000, supportsStitch: true, defaultColor: 'tan' },
    { id: 9002, key: 'calf', family: 'leather', name: 'Da bò trơn Ý', price: 350000, supportsStitch: true, defaultColor: 'coffee' },
    { id: 9003, key: 'suede', family: 'leather', name: 'Da lộn Vintage', price: 380000, supportsStitch: true, defaultColor: 'olive' },
    { id: 9004, key: 'oyster', family: 'metal', name: 'Thép 3 mắt Oyster', price: 750000, supportsStitch: false, defaultColor: 'metal_silver' },
    { id: 9005, key: 'jubilee', family: 'metal', name: 'Thép 5 mắt Jubilee', price: 850000, supportsStitch: false, defaultColor: 'metal_silver' },
    { id: 9006, key: 'mesh', family: 'metal', name: 'Lưới Milanese', price: 620000, supportsStitch: false, defaultColor: 'metal_gold' },
    { id: 9007, key: 'fkm', family: 'rubber', name: 'Cao su FKM Sport', price: 420000, supportsStitch: true, defaultColor: 'black' },
    { id: 9008, key: 'silicone', family: 'rubber', name: 'Silicone Curved-End', price: 320000, supportsStitch: false, defaultColor: 'navy' },
    { id: 9009, key: 'nato', family: 'nato', name: 'Vải NATO Dệt Đôi', price: 250000, supportsStitch: false, defaultColor: 'olive' }
  ];

  const STRAP_COLORS_SOFT = [
    { key: 'black', label: 'Đen', hex: '#14161a' },
    { key: 'coffee', label: 'Nâu Cà Phê', hex: '#381e12' },
    { key: 'tan', label: 'Nâu Bò', hex: '#6f3b19' },
    { key: 'navy', label: 'Xanh Navy', hex: '#132847' },
    { key: 'olive', label: 'Xanh Rêu', hex: '#1d3629' },
    { key: 'burgundy', label: 'Đỏ Rượu', hex: '#58121c' },
    { key: 'gray', label: 'Xám', hex: '#4c5159' },
    { key: 'white', label: 'Trắng', hex: '#d8d4ca' }
  ];

  const STRAP_COLORS_METAL = [
    { key: 'metal_silver', label: 'Thép Bạc 316L', hex: '#d8dde4', metalKey: 'silver' },
    { key: 'metal_gold', label: 'Vàng Gold PVD', hex: '#e5b842', metalKey: 'gold' },
    { key: 'metal_rosegold', label: 'Vàng Hồng PVD', hex: '#d89b79', metalKey: 'rosegold' },
    { key: 'metal_black', label: 'Đen Nhám PVD', hex: '#23272e', metalKey: 'black' },
    { key: 'metal_twotone', label: 'Demi Bạc – Vàng', hex: '#d8be89', metalKey: 'twotone' }
  ];

  const STITCH_COLORS = {
    match: { label: 'Chỉ cùng màu', hex: null },
    white: { label: 'Chỉ trắng nổi', hex: '#f5f5f5' },
    cream: { label: 'Chỉ vàng kem', hex: '#f2d492' },
    red: { label: 'Chỉ đỏ thể thao', hex: '#e60000' }
  };

  // ========================
  // APPLICATION STATE
  // ========================
  const state = {
    step: 1,
    caseShape: 'round',
    caseColor: 'silver',
    dialColor: 'black',
    lugWidth: 20,
    watchLabel: '',
    customDialImage: null, // HTMLImageElement when uploaded or catalog selected
    selectedCatalogWatchId: null,

    materialFilter: 'all',
    strapId: 9001,
    strapColorKey: 'tan',
    stitchColor: 'match',
    claspType: 'pin', // 'pin' | 'butterfly'
    claspColor: 'auto', // 'auto' | 'silver' | 'gold' | 'rosegold' | 'black'

    showWrist: false,
    autoRotate: true,
    lightingMode: 'daylight', // 'daylight' | 'evening'
    aiOpen: false
  };

  // ========================
  // THREE.JS SCENE GLOBALS
  // ========================
  let renderer, scene, camera;
  let watchRoot, caseGroup, dialGroup, strapGroup, claspGroup, wristGroup;
  let handHour, handMin, handSec;
  let keyLight, fillLight, rimLight, hemiLight, shadowPlane;
  let envMapTexture = null;
  const bumpCache = {};

  // Spherical orbit camera with smooth easing
  const orbit = {
    theta: 0.52,
    phi: 1.24,
    radius: 9.2,
    targetTheta: 0.52,
    targetPhi: 1.24,
    targetRadius: 9.2,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  // ========================
  // PROCEDURAL TEXTURES (HDRI STUDIO, LEATHER, WEAVE, DIAL, SHADOW)
  // ========================
  function buildStudioEnvMap() {
    if (!THREE.PMREMGenerator) return null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x07080b);

    // High-contrast dark studio strips for authentic brushed chrome & gold reflections
    const softboxTop = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    softboxTop.position.set(0, 7.5, 2);
    softboxTop.rotation.x = Math.PI / 2;
    envScene.add(softboxTop);

    const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 9), new THREE.MeshBasicMaterial({ color: 0xffe0a6, side: THREE.DoubleSide }));
    leftStrip.position.set(-8.5, 1.5, 3);
    leftStrip.rotation.y = Math.PI / 2;
    envScene.add(leftStrip);

    const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 8), new THREE.MeshBasicMaterial({ color: 0xb8d4ff, side: THREE.DoubleSide }));
    rightStrip.position.set(8.5, 2, -2);
    rightStrip.rotation.y = -Math.PI / 2;
    envScene.add(rightStrip);

    const frontAccent = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.4), new THREE.MeshBasicMaterial({ color: 0xd8dce4, side: THREE.DoubleSide }));
    frontAccent.position.set(0, 3.8, 9.5);
    envScene.add(frontAccent);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function createContactShadowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
    g.addColorStop(0, 'rgba(0,0,0,0.68)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }

  function getProceduralBumpMap(kind) {
    if (bumpCache[kind]) return bumpCache[kind];
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    if (kind === 'alligator') {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const cols = 4;
      const rh = 256 / rows;
      const cw = 256 / cols;
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const x = col * cw + 3;
          const y = r * rh + 3;
          const w = cw - 6;
          const h = rh - 6;
          const grad = ctx.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, Math.max(w, h) * 0.65);
          grad.addColorStop(0, '#f2f2f2');
          grad.addColorStop(0.75, '#b0b0b0');
          grad.addColorStop(1, '#262626');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(x, y, w, h, 7) : ctx.rect(x, y, w, h);
          ctx.fill();
        }
      }
    } else if (kind === 'calf' || kind === 'suede') {
      const img = ctx.createImageData(256, 256);
      const amp = kind === 'suede' ? 110 : 42;
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 128 + Math.floor((Math.random() - 0.5) * amp);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    } else if (kind === 'nato') {
      ctx.fillStyle = '#555555';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 8) {
          ctx.fillStyle = ((x / 8 + y / 8) % 2 === 0) ? '#e5e5e5' : '#707070';
          ctx.fillRect(x, y, 6, 6);
        }
      }
    } else if (kind === 'mesh') {
      ctx.fillStyle = '#404040';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#efefef';
      ctx.lineWidth = 2.5;
      for (let i = -256; i < 512; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i, 256); ctx.lineTo(i + 256, 0); ctx.stroke();
      }
    } else if (kind === 'fkm') {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#c5c5c5';
      for (let y = 0; y < 256; y += 16) {
        ctx.fillRect(28, y + 3, 200, 7);
      }
    } else {
      ctx.fillStyle = '#999999';
      ctx.fillRect(0, 0, 256, 256);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(kind === 'alligator' ? 1.2 : 2.5, kind === 'alligator' ? 3.5 : 6);
    bumpCache[kind] = tex;
    return tex;
  }

  function createDialTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const dc = DIAL_COLORS[state.dialColor] || DIAL_COLORS.black;

    if (state.customDialImage) {
      // Draw uploaded or catalog watch photo cropped cleanly to dial center
      const img = state.customDialImage;
      const minDim = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const sx = ((img.naturalWidth || img.width) - minDim) / 2;
      const sy = ((img.naturalHeight || img.height) - minDim) / 2;
      ctx.fillStyle = dc.edge;
      ctx.fillRect(0, 0, 512, 512);
      ctx.save();
      ctx.beginPath();
      ctx.arc(256, 256, 248, 0, Math.PI * 2);
      ctx.clip();
      // Zoom slightly (0.82) to focus on the watch dial face
      const zoomCrop = minDim * 0.84;
      const zSx = ((img.naturalWidth || img.width) - zoomCrop) / 2;
      const zSy = ((img.naturalHeight || img.height) - zoomCrop) / 2;
      ctx.drawImage(img, zSx, zSy, zoomCrop, zoomCrop, 4, 4, 504, 504);
      ctx.restore();

      // Subtle vignette rim
      const vig = ctx.createRadialGradient(256, 256, 195, 256, 256, 256);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, 512, 512);

      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }

    // Procedural Sunburst Luxury Watch Dial
    const bgGrad = ctx.createRadialGradient(220, 210, 20, 256, 256, 260);
    bgGrad.addColorStop(0, dc.primary);
    bgGrad.addColorStop(1, dc.edge);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Delicate sunburst rays
    ctx.save();
    ctx.translate(256, 256);
    for (let i = 0; i < 120; i++) {
      ctx.rotate((Math.PI * 2) / 120);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
      ctx.fillRect(0, -1, 250, 2);
    }

    // Outer minute chapter ring
    ctx.strokeStyle = 'rgba(229,184,66,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 224, 0, Math.PI * 2);
    ctx.stroke();

    // 60 minute ticks & 12 applied hour batons
    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const isHour = i % 5 === 0;
      const r1 = isHour ? 182 : 210;
      const r2 = 220;
      ctx.strokeStyle = isHour ? dc.indexColor : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = isHour ? (i % 15 === 0 ? 7 : 4.5) : 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
      ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2);
      ctx.stroke();
    }

    // Gold crown emblem & HST WATCH wordmark
    ctx.fillStyle = dc.text;
    ctx.font = '700 22px "Playfair Display", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HST WATCH', 0, -76);
    ctx.fillStyle = dc.indexColor;
    ctx.globalAlpha = 0.72;
    ctx.font = '600 11px Inter, sans-serif';
    ctx.fillText('CHRONOMÈTRE • AUTOMATIC', 0, -54);
    ctx.fillText('SWISS MADE', 0, 146);
    ctx.globalAlpha = 1;

    // Date aperture at 3 o'clock
    ctx.fillStyle = '#f8f6f0';
    ctx.fillRect(118, -16, 38, 32);
    ctx.strokeStyle = '#e5b842';
    ctx.lineWidth = 2;
    ctx.strokeRect(118, -16, 38, 32);
    ctx.fillStyle = '#111111';
    ctx.font = '700 18px Inter, sans-serif';
    ctx.fillText('15', 137, 7);

    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ========================
  // MATERIAL HELPERS
  // ========================
  function createMetalMaterial(metalKey) {
    const cfg = CASE_METALS[metalKey] || CASE_METALS.silver;
    return new THREE.MeshStandardMaterial({
      color: cfg.hex,
      metalness: cfg.metalness,
      roughness: cfg.roughness,
      envMap: envMapTexture,
      envMapIntensity: 1.35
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

  function getActiveStrapColorObj() {
    const model = getActiveStrapModel();
    const palette = model.family === 'metal' ? STRAP_COLORS_METAL : STRAP_COLORS_SOFT;
    return palette.find(c => c.key === state.strapColorKey) || palette[0];
  }

  // ========================
  // 1. BUILD WATCH CASE & LUGS (ROUND / SQUARE / TONNEAU)
  // ========================
  function rebuildCaseMesh() {
    clearGroup(caseGroup);
    const caseMat = createMetalMaterial(state.caseColor);
    const darkAccentMat = new THREE.MeshStandardMaterial({
      color: 0x16181d,
      metalness: 0.7,
      roughness: 0.35,
      envMap: envMapTexture
    });

    const lugScale = state.lugWidth / 20; // 18->0.9, 20->1.0, 22->1.1, 24->1.2
    const lugX = 0.54 * lugScale;

    if (state.caseShape === 'round') {
      // Main cylindrical mid-case
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.12, 0.42, 64), caseMat);
      body.rotation.x = Math.PI / 2;
      caseGroup.add(body);

      // Polished domed bezel
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.11, 24, 64), caseMat);
      bezel.position.z = 0.21;
      caseGroup.add(bezel);

      // Caseback lip
      const back = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.98, 0.12, 48), caseMat);
      back.rotation.x = Math.PI / 2;
      back.position.z = -0.22;
      caseGroup.add(back);
    } else if (state.caseShape === 'square') {
      const shape = new THREE.Shape();
      const hw = 1.02, hh = 1.12, r = 0.2;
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
        depth: 0.38,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 4
      });
      extrude.center();
      const body = new THREE.Mesh(extrude, caseMat);
      caseGroup.add(body);
    } else {
      // Tonneau Sport Case
      const shape = new THREE.Shape();
      shape.moveTo(-0.82, -1.24);
      shape.quadraticCurveTo(0, -1.32, 0.82, -1.24);
      shape.quadraticCurveTo(1.22, 0, 0.82, 1.24);
      shape.quadraticCurveTo(0, 1.32, -0.82, 1.24);
      shape.quadraticCurveTo(-1.22, 0, -0.82, -1.24);

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 0.44,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.06,
        bevelSegments: 5
      });
      extrude.center();
      const body = new THREE.Mesh(extrude, caseMat);
      caseGroup.add(body);

      // 8 metallic bezel screws for authentic sport tonneau detail
      const screwPos = [
        [-0.72, 0.96], [0.72, 0.96], [-0.92, 0.36], [0.92, 0.36],
        [-0.92, -0.36], [0.92, -0.36], [-0.72, -0.96], [0.72, -0.96]
      ];
      const screwGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 6);
      screwPos.forEach(([sx, sy]) => {
        const s = new THREE.Mesh(screwGeo, darkAccentMat);
        s.rotation.x = Math.PI / 2;
        s.position.set(sx, sy, 0.28);
        caseGroup.add(s);
      });
    }

    // 4 Sculpted Lugs (top-left, top-right, bottom-left, bottom-right)
    const lugGeo = new THREE.BoxGeometry(0.18, 0.56, 0.28);
    [
      [-lugX, 1.18], [lugX, 1.18],
      [-lugX, -1.18], [lugX, -1.18]
    ].forEach(([lx, ly]) => {
      const lug = new THREE.Mesh(lugGeo, caseMat);
      lug.position.set(lx, ly, -0.04);
      lug.rotation.x = ly > 0 ? 0.22 : -0.22;
      caseGroup.add(lug);
    });

    // Spring bars between lugs
    const barGeo = new THREE.CylinderGeometry(0.032, 0.032, lugX * 2, 12);
    [1.36, -1.36].forEach(by => {
      const bar = new THREE.Mesh(barGeo, caseMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, by, -0.10);
      caseGroup.add(bar);
    });

    // Fluted Winding Crown at 3 o'clock
    const crownX = state.caseShape === 'square' ? 1.14 : 1.24;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 24), caseMat);
    crown.rotation.z = Math.PI / 2;
    crown.position.set(crownX, 0, 0.02);
    caseGroup.add(crown);

    const crownTip = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), caseMat);
    crownTip.rotation.z = -Math.PI / 2;
    crownTip.position.set(crownX + 0.08, 0, 0.02);
    caseGroup.add(crownTip);
  }

  // ========================
  // 2. BUILD DIAL, HANDS & SAPPHIRE GLASS
  // ========================
  function rebuildDialMesh() {
    clearGroup(dialGroup);
    const dialTex = createDialTexture();
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.35,
      metalness: 0.12,
      envMap: envMapTexture,
      envMapIntensity: 0.65
    });

    const zFront = state.caseShape === 'tonneau' ? 0.25 : 0.22;
    if (state.caseShape === 'square') {
      const dialPlate = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.88), dialMat);
      dialPlate.position.z = zFront;
      dialGroup.add(dialPlate);
    } else {
      const r = state.caseShape === 'tonneau' ? 0.90 : 0.98;
      const dialDisc = new THREE.Mesh(new THREE.CircleGeometry(r, 64), dialMat);
      dialDisc.position.z = zFront;
      if (state.caseShape === 'tonneau') dialDisc.scale.set(0.95, 1.12, 1);
      dialGroup.add(dialDisc);
    }

    // Animated 3D Hands (hidden if user uploaded a photo that already has baked hands, or subtle overlay)
    const handColor = state.dialColor === 'white' ? 0x1a202c : 0xe5b842;
    const handMat = new THREE.MeshStandardMaterial({
      color: handColor,
      metalness: 0.9,
      roughness: 0.2,
      envMap: envMapTexture
    });
    const secMat = new THREE.MeshStandardMaterial({ color: 0xe60000, metalness: 0.6, roughness: 0.25 });

    handHour = new THREE.Group();
    const hBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.015), handMat);
    hBlade.position.y = 0.21;
    handHour.add(hBlade);
    handHour.position.z = zFront + 0.025;
    handHour.visible = !state.customDialImage;
    dialGroup.add(handHour);

    handMin = new THREE.Group();
    const mBlade = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.72, 0.015), handMat);
    mBlade.position.y = 0.32;
    handMin.add(mBlade);
    handMin.position.z = zFront + 0.042;
    handMin.visible = !state.customDialImage;
    dialGroup.add(handMin);

    handSec = new THREE.Group();
    const sBlade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.84, 0.012), secMat);
    sBlade.position.y = 0.30;
    handSec.add(sBlade);
    handSec.position.z = zFront + 0.056;
    handSec.visible = !state.customDialImage;
    dialGroup.add(handSec);

    const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16), handMat);
    centerPin.rotation.x = Math.PI / 2;
    centerPin.position.z = zFront + 0.04;
    centerPin.visible = !state.customDialImage;
    dialGroup.add(centerPin);

    // Glossy Sapphire Crystal Dome
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMap: envMapTexture,
      envMapIntensity: 1.4
    });
    const glass = new THREE.Mesh(
      state.caseShape === 'square'
        ? new THREE.BoxGeometry(1.76, 1.92, 0.05)
        : new THREE.CylinderGeometry(0.99, 0.99, 0.05, 64),
      glassMat
    );
    if (state.caseShape !== 'square') {
      glass.rotation.x = Math.PI / 2;
      if (state.caseShape === 'tonneau') glass.scale.set(0.88, 1, 1.08);
    }
    glass.position.z = zFront + 0.075;
    dialGroup.add(glass);
  }

  // ========================
  // 3. BUILD UPPER & LOWER STRAPS (PBR LEATHER / METAL / RUBBER / NATO)
  // ========================
  function strapArcPoint(t) {
    // t in [0..1] for upper strap (from top lug angle ~0.46 to rear bottom ~PI)
    // Elliptical wrist loop centered at (0, 0, -1.75) with Ry = 2.02, Rz = 1.68
    const angle = t;
    const y = Math.sin(angle) * 2.02;
    const z = -1.72 + Math.cos(angle) * 1.66;
    return new THREE.Vector3(0, y, z);
  }

  function rebuildStrapMesh() {
    clearGroup(strapGroup);
    const model = getActiveStrapModel();
    const colorObj = getActiveStrapColorObj();
    const baseWidth = 0.92 * (state.lugWidth / 20); // scales cleanly 18mm..24mm

    // Build upper half (angle: +0.62 -> +3.02) and lower half (-0.62 -> -3.02)
    const startA = 0.62;
    const endA = Math.PI - 0.14;
    const segCount = model.family === 'metal' ? (model.key === 'jubilee' ? 24 : 16) : 22;

    if (model.family === 'metal') {
      const isTwoTone = colorObj.metalKey === 'twotone';
      const outerMat = createMetalMaterial(isTwoTone ? 'silver' : (colorObj.metalKey || 'silver'));
      const centerMat = createMetalMaterial(isTwoTone ? 'gold' : (colorObj.metalKey || 'silver'));
      const meshBump = model.key === 'mesh' ? getProceduralBumpMap('mesh') : null;
      if (meshBump) {
        outerMat.bumpMap = meshBump;
        outerMat.bumpScale = 0.025;
        outerMat.roughness = 0.28;
      }

      [1, -1].forEach(side => {
        for (let i = 0; i < segCount; i++) {
          const t0 = i / segCount;
          const t1 = (i + 1) / segCount;
          const a0 = side * (startA + (endA - startA) * t0);
          const a1 = side * (startA + (endA - startA) * t1);
          const p0 = strapArcPoint(a0);
          const p1 = strapArcPoint(a1);
          const mid = p0.clone().add(p1).multiplyScalar(0.5);
          const segLen = p0.distanceTo(p1) * (model.key === 'mesh' ? 1.05 : 0.88);
          const taper = 1 - t0 * 0.14;
          const w = baseWidth * taper;

          const linkGroup = new THREE.Group();
          linkGroup.position.copy(mid);
          linkGroup.lookAt(p1);

          if (model.key === 'oyster') {
            // 3-link Oyster construction
            const sideW = w * 0.30;
            const midW = w * 0.34;
            const gSide = new THREE.BoxGeometry(sideW, 0.14, segLen);
            const gMid = new THREE.BoxGeometry(midW, 0.155, segLen * 0.96);
            const l1 = new THREE.Mesh(gSide, outerMat); l1.position.x = -w * 0.34;
            const l2 = new THREE.Mesh(gMid, centerMat);
            const l3 = new THREE.Mesh(gSide, outerMat); l3.position.x = w * 0.34;
            linkGroup.add(l1, l2, l3);
          } else if (model.key === 'jubilee') {
            // 5-link Jubilee construction
            const outerW = w * 0.24;
            const innerW = w * 0.15;
            const gOut = new THREE.BoxGeometry(outerW, 0.135, segLen);
            const gIn = new THREE.BoxGeometry(innerW, 0.145, segLen * 0.92);
            [-0.37, 0.37].forEach(ox => {
              const m = new THREE.Mesh(gOut, outerMat); m.position.x = ox * w; linkGroup.add(m);
            });
            [-0.16, 0, 0.16].forEach(ix => {
              const m = new THREE.Mesh(gIn, centerMat); m.position.x = ix * w; linkGroup.add(m);
            });
          } else {
            // Milanese Mesh continuous woven steel ribbon
            const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.085, segLen), outerMat);
            linkGroup.add(m);
          }
          strapGroup.add(linkGroup);
        }
      });
    } else {
      // Leather, Rubber, or NATO soft curved strap
      const bumpKind = model.key;
      const bumpTex = getProceduralBumpMap(bumpKind);
      const roughnessMap = { leather: 0.65, rubber: 0.45, nato: 0.86 };
      const bumpScaleMap = { alligator: 0.055, calf: 0.015, suede: 0.032, fkm: 0.038, silicone: 0.008, nato: 0.04 };

      const strapMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorObj.hex),
        roughness: roughnessMap[model.family] ?? 0.6,
        metalness: model.family === 'rubber' ? 0.04 : 0.02,
        bumpMap: bumpTex,
        bumpScale: bumpScaleMap[model.key] ?? 0.02,
        envMap: envMapTexture,
        envMapIntensity: model.family === 'rubber' ? 0.5 : 0.35
      });

      const stitchCfg = STITCH_COLORS[state.stitchColor] || STITCH_COLORS.match;
      const stitchMat = new THREE.MeshStandardMaterial({
        color: stitchCfg.hex ? new THREE.Color(stitchCfg.hex) : new THREE.Color(colorObj.hex).offsetHSL(0, 0, 0.12),
        roughness: 0.75,
        metalness: 0.0
      });

      const metalKeeperMat = createMetalMaterial(state.claspColor === 'auto' ? state.caseColor : state.claspColor);

      [1, -1].forEach(side => {
        for (let i = 0; i < segCount; i++) {
          const t0 = i / segCount;
          const t1 = (i + 1) / segCount;
          const a0 = side * (startA + (endA - startA) * t0);
          const a1 = side * (startA + (endA - startA) * t1);
          const p0 = strapArcPoint(a0);
          const p1 = strapArcPoint(a1);
          const mid = p0.clone().add(p1).multiplyScalar(0.5);
          const segLen = p0.distanceTo(p1) * 1.12;
          const taper = model.family === 'nato' ? 1.0 : (1 - t0 * 0.16);
          const w = baseWidth * taper;
          const thick = model.family === 'nato' ? 0.085 : (model.family === 'rubber' ? 0.15 : 0.135);

          const seg = new THREE.Group();
          seg.position.copy(mid);
          seg.lookAt(p1);

          const body = new THREE.Mesh(new THREE.BoxGeometry(w, thick, segLen), strapMat);
          seg.add(body);

          // 3D Raised Stitching Beads along left & right edges
          if (model.supportsStitch && i >= 1 && i < segCount - 1) {
            const stGeo = new THREE.BoxGeometry(0.024, 0.026, segLen * 0.56);
            [-w * 0.41, w * 0.41].forEach(sx => {
              const st = new THREE.Mesh(stGeo, stitchMat);
              st.position.set(sx, thick * 0.52, 0);
              seg.add(st);
            });
          }

          // Sport FKM Rubber center raised ridge
          if (model.key === 'fkm' && i < segCount - 2) {
            const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.44, 0.032, segLen * 0.8), strapMat);
            ridge.position.set(0, thick * 0.52, 0);
            seg.add(ridge);
          }

          // Keeper rings (metal for NATO, matching leather/rubber for others)
          if (side === 1 && (i === 5 || i === 8)) {
            const kMat = model.family === 'nato' ? metalKeeperMat : strapMat;
            const keeper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, thick + 0.09, 0.13), kMat);
            seg.add(keeper);
          }

          strapGroup.add(seg);
        }
      });
    }
  }

  // ========================
  // 4. BUILD BUCKLE / BUTTERFLY CLASP (AUTO-SYNC METAL COLOR)
  // ========================
  function rebuildClaspMesh() {
    clearGroup(claspGroup);
    const resolvedMetal = state.claspColor === 'auto' ? state.caseColor : state.claspColor;
    const claspMat = createMetalMaterial(resolvedMetal);
    const w = 0.86 * (state.lugWidth / 20);

    // Position right at the rear clasp point (angle = PI -> y=0, z = -3.38)
    const rearPos = strapArcPoint(Math.PI);
    claspGroup.position.copy(rearPos);

    if (state.claspType === 'pin') {
      // Classic Pin Buckle (U-frame + tang pin)
      const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), claspMat);
      leftBar.position.set(-w * 0.52, 0, -0.05);
      const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), claspMat);
      rightBar.position.set(w * 0.52, 0, -0.05);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.085, 0.085), claspMat);
      topBar.position.set(0, 0.21, -0.05);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.085, 0.085), claspMat);
      botBar.position.set(0, -0.21, -0.05);
      const tang = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.04), claspMat);
      tang.position.set(0, 0, -0.08);
      claspGroup.add(leftBar, rightBar, topBar, botBar, tang);
    } else {
      // Luxury Butterfly Deployment Clasp (twin folding blades + push buttons)
      const plate = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, 0.62, 0.14), claspMat);
      plate.position.set(0, 0, -0.05);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.28, 0.06), claspMat);
      ridge.position.set(0, 0, -0.13);
      const pushL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.08), claspMat);
      pushL.position.set(-w * 0.58, 0, -0.05);
      const pushR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.08), claspMat);
      pushR.position.set(w * 0.58, 0, -0.05);
      claspGroup.add(plate, ridge, pushL, pushR);
    }
  }

  // ========================
  // 5. BUILD 3D ANATOMICAL SAMPLE WRIST (TOGGLEABLE)
  // ========================
  function buildSampleWrist() {
    clearGroup(wristGroup);
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd9ad8b,
      roughness: 0.72,
      metalness: 0.02,
      envMap: envMapTexture,
      envMapIntensity: 0.28
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x162922,
      roughness: 0.85,
      metalness: 0.0
    });

    // Smooth elliptical wrist cylinder passing inside strap loop (along X axis)
    const wristGeo = new THREE.CylinderGeometry(1.52, 1.66, 8.2, 48);
    const wrist = new THREE.Mesh(wristGeo, skinMat);
    wrist.rotation.z = Math.PI / 2;
    wrist.scale.set(1, 1, 0.84);
    wrist.position.set(-0.6, 0, -1.72);
    wristGroup.add(wrist);

    // Subtle tailored shirt cuff on the left forearm for luxury proportion
    const cuffGeo = new THREE.CylinderGeometry(1.78, 1.88, 3.0, 48);
    const cuff = new THREE.Mesh(cuffGeo, cuffMat);
    cuff.rotation.z = Math.PI / 2;
    cuff.scale.set(1, 1, 0.88);
    cuff.position.set(-4.3, 0, -1.72);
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
    renderer.toneMappingExposure = 0.88;
    renderer.outputEncoding = THREE.sRGBEncoding;
    wrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera(34, wrap.clientWidth / Math.max(1, wrap.clientHeight), 0.1, 100);
    envMapTexture = buildStudioEnvMap();
    scene.environment = envMapTexture;

    // Studio Lighting Rig (High-contrast Luxury Chiaroscuro)
    hemiLight = new THREE.HemisphereLight(0xf5f7fa, 0x111216, 0.35);
    scene.add(hemiLight);

    keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(-5, 7, 6);
    scene.add(keyLight);

    fillLight = new THREE.DirectionalLight(0xffe2b0, 0.42);
    fillLight.position.set(6, 2, 4);
    scene.add(fillLight);

    rimLight = new THREE.DirectionalLight(0xc2dcff, 0.72);
    rimLight.position.set(0, 4, -7);
    scene.add(rimLight);

    // Soft Contact Shadow Disc under watch
    shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 6.2),
      new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -2.35, 0);
    scene.add(shadowPlane);

    // Assemble Watch Root centered cleanly at world origin (0, 0, 0)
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
      orbit.targetPhi = Math.max(0.32, Math.min(Math.PI - 0.32, orbit.targetPhi - dy * 0.0075));
    });

    const endDrag = () => { orbit.dragging = false; };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      orbit.targetRadius = Math.max(5.2, Math.min(13.5, orbit.targetRadius + e.deltaY * 0.0045));
    }, { passive: false });

    // Responsive Resize
    const onResize = () => {
      if (!wrap || !renderer || !camera) return;
      const w = wrap.clientWidth;
      const h = Math.max(1, wrap.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    if (window.ResizeObserver) {
      new ResizeObserver(onResize).observe(wrap);
    }

    // Animation Loop
    function animate() {
      requestAnimationFrame(animate);

      if (state.autoRotate && !orbit.dragging) {
        orbit.targetTheta += 0.0045;
      }

      orbit.theta += (orbit.targetTheta - orbit.theta) * 0.09;
      orbit.phi += (orbit.targetPhi - orbit.phi) * 0.09;
      orbit.radius += (orbit.targetRadius - orbit.radius) * 0.09;

      const lookTarget = new THREE.Vector3(0, 0, 0);
      camera.position.x = lookTarget.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta);
      camera.position.y = lookTarget.y + orbit.radius * Math.cos(orbit.phi);
      camera.position.z = lookTarget.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta);
      camera.lookAt(lookTarget);

      // Real-time ticking hands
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
  // UI RENDERING HELPERS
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
      alligator: 'background: repeating-linear-gradient(90deg, #6e3d1d 0px, #6e3d1d 14px, #3b1e0c 16px), repeating-linear-gradient(0deg, rgba(255,255,255,0.12) 0px, rgba(0,0,0,0.3) 10px);',
      calf: 'background: linear-gradient(135deg, #5e3824 0%, #3d2113 100%);',
      suede: 'background: radial-gradient(circle at 30% 30%, #446652, #253b2e);',
      oyster: 'background: linear-gradient(90deg, #b8bec8 0%, #eef2f7 32%, #9fa6b2 34%, #e8ecf2 66%, #9fa6b2 68%, #dce1e8 100%);',
      jubilee: 'background: repeating-linear-gradient(90deg, #b8bec8 0px, #f2f5f9 8px, #8e95a1 10px);',
      mesh: 'background: repeating-linear-gradient(45deg, #e5b842 0px, #b88a1e 3px, #f5d87d 6px);',
      fkm: 'background: repeating-linear-gradient(0deg, #202329 0px, #202329 7px, #121417 9px);',
      silicone: 'background: linear-gradient(135deg, #213e6b 0%, #10203b 100%);',
      nato: 'background: repeating-linear-gradient(45deg, #2e4c3b 0px, #2e4c3b 4px, #1f3629 4px, #1f3629 8px);'
    };

    grid.innerHTML = filtered.map(s => `
      <button type="button" class="strap-card ${s.id === state.strapId ? 'active' : ''}" onclick="Studio3D.selectStrap(${s.id})">
        <span class="strap-check"><i class="fa-solid fa-check"></i></span>
        <div class="strap-swatch-tex" style="${texPreviewStyles[s.key] || ''}"></div>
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
    const palette = model.family === 'metal' ? STRAP_COLORS_METAL : STRAP_COLORS_SOFT;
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

    // Show or hide stitching block
    const stBlock = document.getElementById('stitching-block');
    if (stBlock) {
      stBlock.style.display = model.supportsStitch ? 'block' : 'none';
    }
  }

  function buildAiRecommendations() {
    const isGold = state.caseColor === 'gold' || state.caseColor === 'rosegold';
    const isDarkDial = ['black', 'navy', 'green'].includes(state.dialColor);

    const cards = [
      {
        tag: 'Phong cách Công sở / Lịch lãm',
        title: isGold ? 'Dây Da Cá Sấu Pháp Nâu Cà Phê + Khóa Bướm' : 'Dây Da Cá Sấu Pháp Nâu Bò + Khóa Bướm',
        reason: isGold
          ? 'Tông nâu cà phê trầm làm nổi bật ánh vỏ vàng và giữ tổng thể thanh lịch khi phối áo sơ mi/vest.'
          : 'Sắc nâu bò tương phản tinh tế với vỏ thép sáng, tôn lên vẻ cổ điển lịch lãm mỗi ngày.',
        apply: { strapId: 9001, color: isGold ? 'coffee' : 'tan', stitch: 'cream', clasp: 'butterfly' }
      },
      {
        tag: 'Phong cách Thể thao / Năng động',
        title: 'Dây Cao Su FKM Sport Đen Chỉ Đỏ',
        reason: 'Chống nước tuyệt đối, ôm cổ tay êm ái khi vận động với đường chỉ đỏ tạo điểm nhấn mạnh mẽ.',
        apply: { strapId: 9007, color: 'black', stitch: 'red', clasp: 'pin' }
      },
      {
        tag: 'Phong cách Sang trọng / Dự tiệc',
        title: isGold ? 'Dây Thép 5 Mắt Jubilee Demi Bạc–Vàng' : (isDarkDial ? 'Dây Thép 5 Mắt Jubilee Bạc 316L' : 'Dây Da Bò Trơn Ý Xanh Navy + Khóa Bướm'),
        reason: isGold
          ? 'Mắt thép Jubilee bắt sáng lấp lánh dưới ánh đèn tiệc tối, đồng điệu hoàn hảo với vỏ mạ vàng.'
          : 'Thiết kế mắt nhỏ tinh xảo giúp đồng hồ sang trọng vượt bậc trong các sự kiện quan trọng.',
        apply: isGold
          ? { strapId: 9005, color: 'metal_twotone', stitch: 'match', clasp: 'butterfly' }
          : (isDarkDial
            ? { strapId: 9005, color: 'metal_silver', stitch: 'match', clasp: 'butterfly' }
            : { strapId: 9002, color: 'navy', stitch: 'white', clasp: 'butterfly' })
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
    const claspExtra = state.claspType === 'butterfly' ? 150000 : 0;
    const totalPrice = model.price + claspExtra;
    const claspLabel = state.claspType === 'butterfly' ? 'Khóa bướm' : 'Khóa gài kim';

    const watchDisplay = state.watchLabel || `${SHAPE_LABELS[state.caseShape]} • Vỏ ${metalObj.label}`;
    const strapDisplay = `${model.name} • ${colorObj.label}`;

    const hudW = document.getElementById('hud-watch-name');
    const hudS = document.getElementById('hud-strap-name');
    const hudL = document.getElementById('hud-lug-width');
    if (hudW) hudW.textContent = watchDisplay;
    if (hudS) hudS.textContent = strapDisplay;
    if (hudL) hudL.textContent = `${state.lugWidth}mm`;

    const summaryEl = document.getElementById('cfg-summary-text');
    const priceEl = document.getElementById('cfg-total-price');
    const fullConfigName = `Dây ${model.name} ${colorObj.label} - ${state.lugWidth}mm - ${claspLabel}`;
    if (summaryEl) summaryEl.textContent = fullConfigName;
    if (priceEl) priceEl.textContent = formatMoney(totalPrice);
  }

  // ========================
  // CLIENT-SIDE AI IMAGE ANALYZER (CANVAS PIXEL SAMPLING)
  // ========================
  function analyzeUploadedWatchImage(img) {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 160, 160);
    const data = ctx.getImageData(0, 0, 160, 160).data;

    // Sample bezel ring (radius 48..66px from center) to detect case metal color
    let rSum = 0, gSum = 0, bSum = 0, count = 0;
    for (let y = 0; y < 160; y++) {
      for (let x = 0; x < 160; x++) {
        const d = Math.hypot(x - 80, y - 80);
        if (d >= 48 && d <= 66) {
          const idx = (y * 160 + x) * 4;
          rSum += data[idx]; gSum += data[idx + 1]; bSum += data[idx + 2];
          count++;
        }
      }
    }
    const r = rSum / Math.max(1, count);
    const g = gSum / Math.max(1, count);
    const b = bSum / Math.max(1, count);
    const brightness = (r + g + b) / 3;

    let detectedCase = 'silver';
    if (brightness < 68) detectedCase = 'black';
    else if (r - b > 34 && r - g > 20) detectedCase = 'rosegold';
    else if (r - b > 28 && g - b > 14) detectedCase = 'gold';
    else detectedCase = 'silver';

    const ratio = (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1);
    let detectedShape = 'round';
    if (ratio < 0.82) detectedShape = 'tonneau';
    else if (ratio > 1.18) detectedShape = 'square';

    return { detectedCase, detectedShape };
  }

  // ========================
  // PUBLIC CONTROLLER API (window.Studio3D)
  // ========================
  const Studio3D = {
    switchStep(stepNum) {
      state.step = stepNum;
      [1, 2].forEach(n => {
        document.getElementById(`step-tab-${n}`)?.classList.toggle('active', n === stepNum);
        document.getElementById(`step-tab-${n}`)?.setAttribute('aria-selected', n === stepNum ? 'true' : 'false');
        document.getElementById(`cfg-pane-${n}`)?.classList.toggle('active', n === stepNum);
      });
      if (stepNum === 2) {
        buildAiRecommendations();
      }
    },

    setCaseShape(shape) {
      state.caseShape = shape;
      if (!state.customDialImage) state.watchLabel = '';
      document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === shape));
      rebuildCaseMesh();
      rebuildDialMesh();
      updateHudAndSummary();
    },

    setCaseColor(colorKey) {
      state.caseColor = colorKey;
      if (!state.customDialImage) state.watchLabel = '';
      document.querySelectorAll('[data-case]').forEach(b => b.classList.toggle('active', b.dataset.case === colorKey));
      rebuildCaseMesh();
      if (state.claspColor === 'auto') rebuildClaspMesh();
      buildAiRecommendations();
      updateHudAndSummary();
    },

    setDialColor(dialKey) {
      state.dialColor = dialKey;
      state.customDialImage = null;
      state.selectedCatalogWatchId = null;
      state.watchLabel = '';
      document.querySelectorAll('[data-dial]').forEach(b => b.classList.toggle('active', b.dataset.dial === dialKey));
      document.querySelectorAll('.hst-watch-pick-card').forEach(b => b.classList.remove('active'));
      document.getElementById('ai-detect-result')?.classList.remove('active');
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

    handlePhotoUpload(event) {
      const file = event.target?.files?.[0];
      if (!file) return;
      const overlay = document.getElementById('ai-scan-overlay');
      overlay?.classList.add('active');

      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          setTimeout(() => {
            const { detectedCase, detectedShape } = analyzeUploadedWatchImage(img);
            state.customDialImage = img;
            state.caseColor = detectedCase;
            state.caseShape = detectedShape;
            state.watchLabel = `Ảnh của bạn (${CASE_METALS[detectedCase].label})`;

            document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === detectedShape));
            document.querySelectorAll('[data-case]').forEach(b => b.classList.toggle('active', b.dataset.case === detectedCase));
            document.querySelectorAll('.hst-watch-pick-card').forEach(b => b.classList.remove('active'));

            rebuildCaseMesh();
            rebuildDialMesh();
            if (state.claspColor === 'auto') rebuildClaspMesh();
            buildAiRecommendations();
            updateHudAndSummary();

            overlay?.classList.remove('active');
            const summary = document.getElementById('ai-detect-summary');
            if (summary) {
              summary.innerHTML = `<i class="fa-solid fa-circle-check"></i> AI nhận diện: <strong>${SHAPE_LABELS[detectedShape]}</strong> • Vỏ <strong>${CASE_METALS[detectedCase].label}</strong>`;
            }
            document.getElementById('ai-detect-result')?.classList.add('active');
            Studio3D.setCameraPreset('front');
            window.showToast?.('AI đã tách mặt đồng hồ và dựng lên phôi 3D thành công!', 'success');
          }, 550);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    },

    clearUploadedPhoto() {
      state.customDialImage = null;
      state.watchLabel = '';
      const input = document.getElementById('watch-photo-input');
      if (input) input.value = '';
      document.getElementById('ai-detect-result')?.classList.remove('active');
      rebuildDialMesh();
      updateHudAndSummary();
    },

    filterCatalogWatches(q) {
      const clean = String(q || '').trim().toLowerCase();
      document.querySelectorAll('.hst-watch-pick-card').forEach(card => {
        const hay = card.dataset.watchSearch || '';
        card.style.display = (!clean || hay.includes(clean)) ? 'flex' : 'none';
      });
    },

    selectCatalogWatch(watchId) {
      const list = window.__STUDIO_WATCHES__ || [];
      const w = list.find(item => Number(item.id) === Number(watchId));
      if (!w) return;

      state.selectedCatalogWatchId = w.id;
      state.watchLabel = w.name;
      document.querySelectorAll('.hst-watch-pick-card').forEach(c => {
        c.classList.toggle('active', Number(c.dataset.watchId) === w.id);
      });

      // Infer smart case color & lug width from watch specs
      const sizeNum = parseFloat(String(w.caseSize || '40')) || 40;
      state.lugWidth = sizeNum >= 43 ? 22 : (sizeNum <= 37 ? 18 : 20);
      document.querySelectorAll('.lug-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.lug) === state.lugWidth));

      const lowName = w.name.toLowerCase();
      state.caseColor = /gold|vàng|heart beat|slimline|duo/.test(lowName) ? 'gold' : (/black|all black/.test(lowName) ? 'black' : 'silver');
      state.caseShape = /g-shock|casioak/.test(lowName) ? 'tonneau' : 'round';
      document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b.dataset.shape === state.caseShape));
      document.querySelectorAll('[data-case]').forEach(b => b.classList.toggle('active', b.dataset.case === state.caseColor));

      // Load product photo onto 3D dial (CORS-safe fallback to procedural dial if blocked)
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        state.customDialImage = img;
        rebuildCaseMesh();
        rebuildDialMesh();
        rebuildStrapMesh();
        rebuildClaspMesh();
        updateHudAndSummary();
      };
      img.onerror = () => {
        state.customDialImage = null;
        rebuildCaseMesh();
        rebuildDialMesh();
        rebuildStrapMesh();
        rebuildClaspMesh();
        updateHudAndSummary();
      };
      img.src = w.image;

      buildAiRecommendations();
      updateHudAndSummary();
      window.showToast?.(`Đã nạp mẫu "${w.name}" lên sân khấu 3D!`, 'info');
    },

    filterStraps(mat) {
      state.materialFilter = mat;
      document.querySelectorAll('.mat-pill').forEach(p => p.classList.toggle('active', p.dataset.mat === mat));
      renderStrapGrid();
    },

    selectStrap(strapId) {
      state.strapId = Number(strapId);
      const model = getActiveStrapModel();
      const palette = model.family === 'metal' ? STRAP_COLORS_METAL : STRAP_COLORS_SOFT;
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
      rebuildStrapMesh();
    },

    toggleAiSuggestions() {
      state.aiOpen = !state.aiOpen;
      buildAiRecommendations();
      const drawer = document.getElementById('ai-suggestions-drawer');
      const btn = document.getElementById('btn-ai-suggest');
      drawer?.classList.toggle('open', state.aiOpen);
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

      document.querySelectorAll('[data-stitch]').forEach(b => b.classList.toggle('active', b.dataset.stitch === a.stitch));
      document.querySelectorAll('[data-clasp]').forEach(b => b.classList.toggle('active', b.dataset.clasp === a.clasp));
      renderStrapGrid();
      renderStrapColorSwatches();
      rebuildStrapMesh();
      rebuildClaspMesh();
      updateHudAndSummary();
      window.showToast?.(`Đã áp dụng gợi ý AI: ${card.title}`, 'success');
    },

    toggleWrist() {
      state.showWrist = !state.showWrist;
      if (wristGroup) wristGroup.visible = state.showWrist;
      const btn = document.getElementById('btn-toggle-wrist');
      btn?.classList.toggle('active', state.showWrist);
      if (state.showWrist) {
        orbit.targetTheta = 0.42;
        orbit.targetPhi = 1.24;
        orbit.targetRadius = 10.6;
      } else {
        orbit.targetRadius = 9.2;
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
        orbit.targetRadius = 8.6;
        document.getElementById('cam-btn-front')?.classList.add('active');
      } else if (preset === 'angle45') {
        orbit.targetTheta = 0.72;
        orbit.targetPhi = 1.20;
        orbit.targetRadius = 9.4;
        document.getElementById('cam-btn-angle45')?.classList.add('active');
      } else if (preset === 'clasp') {
        orbit.targetTheta = Math.PI;
        orbit.targetPhi = 1.48;
        orbit.targetRadius = 8.0;
        document.getElementById('cam-btn-clasp')?.classList.add('active');
      }
    },

    toggleLighting() {
      state.lightingMode = state.lightingMode === 'daylight' ? 'evening' : 'daylight';
      const isEvening = state.lightingMode === 'evening';
      const vp = document.getElementById('studio-viewport-card');
      const label = document.getElementById('cam-light-label');
      const btn = document.getElementById('cam-btn-light');

      vp?.classList.toggle('lighting-evening', isEvening);
      btn?.classList.toggle('active', isEvening);
      if (label) label.textContent = isEvening ? 'Ánh sáng tiệc tối' : 'Ánh sáng ban ngày';

      if (keyLight && fillLight && rimLight && hemiLight) {
        if (isEvening) {
          keyLight.color.setHex(0xffcb7d);
          keyLight.intensity = 1.75;
          fillLight.color.setHex(0xff9d42);
          fillLight.intensity = 0.8;
          rimLight.color.setHex(0xffe1a6);
          hemiLight.color.setHex(0xffe4b5);
        } else {
          keyLight.color.setHex(0xffffff);
          keyLight.intensity = 1.55;
          fillLight.color.setHex(0xffe9c2);
          fillLight.intensity = 0.65;
          rimLight.color.setHex(0xd4e6ff);
          hemiLight.color.setHex(0xffffff);
        }
      }
    },

    buyCurrentStrap() {
      const model = getActiveStrapModel();
      const colorObj = getActiveStrapColorObj();
      const claspExtra = state.claspType === 'butterfly' ? 150000 : 0;
      const claspLabel = state.claspType === 'butterfly' ? 'Khóa bướm' : 'Khóa gài kim';
      const fullName = `Dây ${model.name} ${colorObj.label} - ${state.lugWidth}mm - ${claspLabel}`;

      let thumb = '/images/hst-emblem.png';
      try {
        if (renderer && renderer.domElement) {
          thumb = renderer.domElement.toDataURL('image/png');
        }
      } catch {}

      if (typeof window.addToCart === 'function') {
        window.addToCart({
          id: model.id,
          name: fullName,
          brand: 'HST WATCH Studio 3D',
          price: model.price + claspExtra,
          image: thumb,
          stock: 50,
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

      // Studio radial backdrop
      const grad = ctx.createRadialGradient(out.width / 2, out.height / 2, 20, out.width / 2, out.height / 2, out.width * 0.65);
      grad.addColorStop(0, state.lightingMode === 'evening' ? '#2c2419' : '#242424');
      grad.addColorStop(1, '#0a0a0a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, out.width, out.height);

      // Draw WebGL 3D watch
      ctx.drawImage(srcCanvas, 0, 0);

      // Brand watermark & config strip at bottom
      const pad = Math.round(out.width * 0.025);
      const barH = Math.max(54, Math.round(out.height * 0.095));
      ctx.fillStyle = 'rgba(13, 13, 13, 0.84)';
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
      ctx.fillText('HST WATCH • 3D STUDIO', pad, out.height - barH * 0.56);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `500 ${Math.max(12, Math.round(barH * 0.26))}px Inter, sans-serif`;
      ctx.fillText(`${summaryText}  |  ${priceText}`, pad, out.height - barH * 0.22);

      // Draw emblem in top-right if loaded
      const emblem = new Image();
      emblem.onload = () => {
        const es = Math.max(46, Math.round(out.width * 0.06));
        ctx.drawImage(emblem, out.width - es - pad, pad, es, es);
        triggerPngDownload(out);
      };
      emblem.onerror = () => triggerPngDownload(out);
      emblem.src = '/images/hst-emblem.png';
    },

    consultCurrentStrap() {
      const summaryText = document.getElementById('cfg-summary-text')?.textContent || '';
      const priceText = document.getElementById('cfg-total-price')?.textContent || '';
      const watchText = document.getElementById('hud-watch-name')?.textContent || '';
      const msg = `Tư vấn giúp mình cấu hình thay dây 3D: ${summaryText} (Giá ${priceText}) cho đồng hồ ${watchText}.`;

      if (typeof window.toggleChatbot === 'function' && typeof window.sendChatbotQuick === 'function') {
        window.toggleChatbot(true);
        window.sendChatbotQuick(msg);
      } else {
        window.open('/zalo', '_blank', 'noopener');
      }
    }
  };

  function triggerPngDownload(canvas) {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `HST-WATCH-ThayDay3D-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.showToast?.('Đã lưu ảnh thiết kế 3D sắc nét kèm logo HST WATCH!', 'success');
  }

  window.Studio3D = Studio3D;

  // Initialize when DOM ready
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
