/* ============================================================
   SUVIOL E-ENGINE — facility3d.js
   Three.js(로컬 번들 r160) 3D 환경처리시설 + 2D SVG 대체 화면
   · 유입조 → 생물반응조 → 침전조 → 방류조, 배관 유체 흐름,
     약품 탱크 3기, 펌프, 붉은색+청록색 조명, 그림자
   · 현장 데이터 상태(정상/주의/위험)에 따라 수위·수색·경고등 연동
   · 마우스/터치 드래그 회전 · 휠/핀치 줌 · 자동 회전
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};

  var DEFAULT_STATE = {
    siteName: '마곡사업소 DP2파트 · 실측 매핑', date: '', status: 'normal', statusLabel: '정상', color: '#35D9FF',
    levels: { inlet: 0.6, bio: 0.72, clarifier: 0.62, out: 0.5 },
    chemLevels: { pac: 0.7, naoh: 0.6, polymer: 0.6 },
    flowSpeed: 1, bubbleRate: 1, values: {}
  };

  function hexColor(hex) { return (global.THREE) ? new global.THREE.Color(hex) : null; }

  SE.FacilityView = function (container, opts) {
    opts = opts || {};
    var self = {};
    var state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    var mode = '2d';
    var quality = opts.quality || 'high';
    /* P1-4: 모바일 뷰포트(≤768px·터치·저코어)에서는 자동 lowFx — 그림자 off · DPR 1 · AA off · 점광원/안개 생략 */
    function isMobileFx() {
      try {
        if (global.innerWidth <= 768) return true;
        if (global.matchMedia && global.matchMedia('(pointer: coarse)').matches) return true;
        if (global.navigator && global.navigator.hardwareConcurrency && global.navigator.hardwareConcurrency <= 4) return true;
        if (global.navigator && /Mobi|Android|iPhone|iPad|iPod/i.test(global.navigator.userAgent || '')) return true;
      } catch (eM) {}
      return false;
    }
    function effectiveLow() { return quality === 'low' || isMobileFx(); }
    var autoRotate = opts.autoRotate !== false;
    var onMode = opts.onModeChange || function () {};
    var onSelect = opts.onSelect || function () {};
    var destroyed = false;
    var selectables = [];
    var selectedUnit = '';
    var UNIT_PRESET = { inlet: 'inlet', bio: 'bio', clarifier: 'clarifier', out: 'out', pac: 'chem', naoh: 'chem', polymer: 'chem', pump1: 'inlet', pump2: 'bio' };
    var UNIT_INFO = {
      inlet: { name: '유입조', sub: 'INLET', key: 'inlet', kind: 'level' },
      bio: { name: '생물반응조', sub: 'BIOREACTOR', key: 'bio', kind: 'level' },
      clarifier: { name: '침전조', sub: 'CLARIFIER', key: 'clarifier', kind: 'level' },
      out: { name: '방류조', sub: 'DISCHARGE', key: 'out', kind: 'level' },
      pac: { name: 'PAC 약품탱크', sub: '응집제', key: 'pac', kind: 'chem' },
      naoh: { name: 'NaOH 약품탱크', sub: '가성소다', key: 'naoh', kind: 'chem' },
      polymer: { name: '고분자 약품탱크', sub: 'POLYMER', key: 'polymer', kind: 'chem' },
      pump1: { name: '유입 이송펌프', sub: 'PUMP 1', key: 'inlet', kind: 'level' },
      pump2: { name: '반응조 이송펌프', sub: 'PUMP 2', key: 'bio', kind: 'level' }
    };
    var VIEW_PRESETS = {
      overview:  { label: '개요',   theta: 0.52,  phi: 1.00, radius: 17.0, tx: 0.8,  ty: 1.3, tz: 0.6 },
      inlet:     { label: '유입조', theta: 0.62,  phi: 1.00, radius: 8.4,  tx: -6.4, ty: 1.1, tz: 1.6 },
      bio:       { label: '반응조', theta: 0.30,  phi: 0.98, radius: 10.4, tx: -1.8, ty: 1.2, tz: 1.4 },
      clarifier: { label: '침전조', theta: 0.18,  phi: 0.94, radius: 8.6,  tx: 4.0,  ty: 1.1, tz: 1.8 },
      out:       { label: '방류조', theta: -0.26, phi: 1.00, radius: 8.2,  tx: 8.0,  ty: 1.0, tz: 1.2 },
      chem:      { label: '약품탱크', theta: 0.12, phi: 0.94, radius: 8.8,  tx: -5.7, ty: 1.2, tz: -2.7 }
    };
    var curPreset = 'overview', camAnim = null;

    /* ---------- DOM ---------- */
    container.innerHTML = '';
    container.classList.add('fac-container');
    var canvas = document.createElement('canvas');
    canvas.className = 'fac-canvas';
    canvas.setAttribute('aria-label', '3D 환경처리시설 (드래그 회전, 휠 줌)');
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);
    var svgWrap = document.createElement('div');
    svgWrap.className = 'fac-svg-wrap';
    svgWrap.hidden = true;
    container.appendChild(svgWrap);
    var hint = document.createElement('div');
    hint.className = 'fac-hint';
    hint.textContent = '드래그: 회전 · 휠/핀치: 확대·축소';
    container.appendChild(hint);

    /* 3D 관련 */
    var T = null; // three context

    function hasWebGL() {
      try {
        var c = document.createElement('canvas');
        var ctx = global.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
        /* 탐지용 임시 캔버스의 컨텍스트는 즉시 반납한다 — getDebug() 등 반복 호출 시 WebGL 컨텍스트 누적 방지 */
        if (ctx) { try { var lx = ctx.getExtension('WEBGL_lose_context'); if (lx) lx.loseContext(); } catch (e2) {} }
        return !!ctx;
      } catch (e) { return false; }
    }

    /* ============================================================
       Three.js 장면 구성
       ============================================================ */
    function initThree() {
      var THREE = global.THREE;
      if (!THREE) throw new Error('three.js 없음');
      var low = effectiveLow();
      var renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !low, alpha: false, powerPreference: low ? 'low-power' : 'high-performance' });
      } catch (e) {
        // 캔버스 재생성 후 1회 재시도
        var c2 = document.createElement('canvas');
        c2.className = 'fac-canvas'; c2.style.touchAction = 'none';
        container.replaceChild(c2, canvas); canvas = c2;
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !low, alpha: false });
      }
      renderer.setPixelRatio(low ? 1 : Math.min(global.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      if (low) { renderer.toneMapping = THREE.NoToneMapping; }
      else { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; }
      renderer.shadowMap.enabled = !low;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      try { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = !low; } catch (eSm) {}

      var scene = new THREE.Scene();
      scene.background = new THREE.Color(0x081321);
      scene.fog = low ? null : new THREE.Fog(0x081321, 26, 48);

      var camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 120);

      // 조명 (low: 점광원 3개 생략 — 전면 픽셀당 조명 비용 절감)
      var hemi = new THREE.HemisphereLight(0x8fd3ff, 0x06101f, 1.05);
      scene.add(hemi);
      var dir = new THREE.DirectionalLight(0xdcefff, 2.3);
      dir.position.set(9, 16, 9);
      dir.castShadow = !low;
      if (!low) {
        dir.shadow.mapSize.width = 1024; dir.shadow.mapSize.height = 1024;
        dir.shadow.camera.left = -15; dir.shadow.camera.right = 15;
        dir.shadow.camera.top = 14; dir.shadow.camera.bottom = -12;
        dir.shadow.camera.near = 1; dir.shadow.camera.far = 45;
        dir.shadow.bias = -0.0006;
      }
      scene.add(dir);
      var redLight = null, cyanLight = null, redLight2 = null;
      if (!low) {
        redLight = new THREE.PointLight(0xF05260, 190, 30, 2);
        redLight.position.set(-9, 5.2, 7);
        scene.add(redLight);
        cyanLight = new THREE.PointLight(0x35D9FF, 180, 30, 2);
        cyanLight.position.set(8, 4.6, -6);
        scene.add(cyanLight);
        redLight2 = new THREE.PointLight(0xF05260, 90, 20, 2);
        redLight2.position.set(9, 3.2, 6.5);
        scene.add(redLight2);
      }

      // 바닥
      var groundMat = new THREE.MeshStandardMaterial({ color: 0x0a1b33, metalness: 0.55, roughness: 0.55 });
      var ground = new THREE.Mesh(new THREE.CircleGeometry(22, 64), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);
      var grid = new THREE.GridHelper(28, 28, 0x1f4f78, 0x112d4c);
      grid.position.y = 0.015;
      grid.material.transparent = true; grid.material.opacity = 0.55;
      scene.add(grid);
      // 상태 링
      var ringMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 1.2, metalness: 0.4, roughness: 0.3 });
      var ring = new THREE.Mesh(new THREE.TorusGeometry(12.6, 0.08, 8, 96), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.06;
      scene.add(ring);

      // 공용 재질
      var concrete = new THREE.MeshStandardMaterial({ color: 0x24415f, metalness: 0.45, roughness: 0.42 });
      var concreteDark = new THREE.MeshStandardMaterial({ color: 0x152c45, metalness: 0.5, roughness: 0.5 });
      var rimMat = new THREE.MeshStandardMaterial({ color: 0x8ea9c4, metalness: 0.85, roughness: 0.28 });
      var pipeMat = new THREE.MeshStandardMaterial({ color: 0x5d7891, metalness: 0.8, roughness: 0.32 });
      var steelMat = new THREE.MeshStandardMaterial({ color: 0x36546f, metalness: 0.75, roughness: 0.35 });

      var updaters = []; // per-frame update functions
      var beacons = [], strips = [], waters = [], bubbles = null;

      /* ---------- 라벨 스프라이트 ---------- */
      function makeLabel(text, sub) {
        var c = document.createElement('canvas'); c.width = 640; c.height = 160;
        var ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 640, 160);
        var r = 24;
        ctx.beginPath();
        ctx.moveTo(r, 8); ctx.lineTo(640 - r, 8); ctx.quadraticCurveTo(632, 8, 632, 8 + r);
        ctx.lineTo(632, 152 - r); ctx.quadraticCurveTo(632, 152, 640 - r, 152);
        ctx.lineTo(r, 152); ctx.quadraticCurveTo(8, 152, 8, 152 - r);
        ctx.lineTo(8, 8 + r); ctx.quadraticCurveTo(8, 8, r, 8); ctx.closePath();
        ctx.fillStyle = 'rgba(7,20,38,0.9)'; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(25,199,216,0.75)'; ctx.stroke();
        ctx.fillStyle = '#F4F7FB';
        ctx.font = '800 58px "Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, 320, sub ? 62 : 80);
        if (sub) {
          ctx.fillStyle = '#a9c9e6';
          ctx.font = '700 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
          ctx.fillText(sub, 320, 118);
        }
        var tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
        var sp = new THREE.Sprite(mat);
        sp.scale.set(3.1, 0.78, 1);
        sp.renderOrder = 20;
        return sp;
      }

      /* ---------- 직육면체 조 탱크 ---------- */
      function boxTank(cfg) {
        var g = new THREE.Group();
        var wallT = 0.17;
        var h = cfg.h;
        // 바닥
        var floor = new THREE.Mesh(new THREE.BoxGeometry(cfg.w, 0.14, cfg.d), concreteDark);
        floor.position.y = 0.07; floor.castShadow = true; floor.receiveShadow = true; g.add(floor);
        // 벽 4면
        var fw = new THREE.Mesh(new THREE.BoxGeometry(cfg.w, h, wallT), concrete);
        fw.position.set(0, h / 2 + 0.12, cfg.d / 2 - wallT / 2); fw.castShadow = true; fw.receiveShadow = true; g.add(fw);
        var bw = fw.clone(); bw.position.z = -(cfg.d / 2 - wallT / 2); g.add(bw);
        var lw = new THREE.Mesh(new THREE.BoxGeometry(wallT, h, cfg.d - wallT * 2), concrete);
        lw.position.set(-(cfg.w / 2 - wallT / 2), h / 2 + 0.12, 0); lw.castShadow = true; lw.receiveShadow = true; g.add(lw);
        var rw = lw.clone(); rw.position.x = cfg.w / 2 - wallT / 2; g.add(rw);
        // 상단 테두리
        var rimF = new THREE.Mesh(new THREE.BoxGeometry(cfg.w + 0.06, 0.09, 0.12), rimMat);
        rimF.position.set(0, h + 0.15, cfg.d / 2 - 0.04); g.add(rimF);
        var rimB = rimF.clone(); rimB.position.z = -(cfg.d / 2 - 0.04); g.add(rimB);
        var rimL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, cfg.d), rimMat);
        rimL.position.set(-(cfg.w / 2 - 0.04), h + 0.15, 0); g.add(rimL);
        var rimR = rimL.clone(); rimR.position.x = cfg.w / 2 - 0.04; g.add(rimR);
        // 물
        var waterMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 0.32, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.08 });
        var water = new THREE.Mesh(new THREE.BoxGeometry(cfg.w - 0.3, 1, cfg.d - 0.3), waterMat);
        water.position.set(0, 0, 0);
        water.renderOrder = 2;
        g.add(water);
        // 상태 스트립 (앞벽)
        var stripMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 1.4 });
        var strip = new THREE.Mesh(new THREE.BoxGeometry(cfg.w * 0.62, 0.09, 0.05), stripMat);
        strip.position.set(0, h * 0.62, cfg.d / 2 + 0.03);
        g.add(strip);
        strips.push(stripMat);
        // 경고등
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), rimMat);
        pole.position.set(-cfg.w / 2 + 0.22, h + 0.55, -cfg.d / 2 + 0.22); g.add(pole);
        var lampMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 0.6 });
        var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), lampMat);
        lamp.position.set(-cfg.w / 2 + 0.22, h + 0.98, -cfg.d / 2 + 0.22); g.add(lamp);
        beacons.push(lampMat);
        // 라벨
        var label = makeLabel(cfg.name, cfg.sub);
        label.position.set(0, h + 1.5, 0);
        g.add(label);
        // 물 업데이트
        var wInfo = { mat: waterMat, mesh: water, baseY: 0.16, h: h - 0.05 };
        waters.push(wInfo);
        g.position.set(cfg.cx, 0, cfg.cz);
        if (cfg.unitId) { g.userData.unitId = cfg.unitId; selectables.push(g); }
        scene.add(g);
        return { group: g, water: wInfo, levelKey: cfg.levelKey };
      }

      /* ---------- 원형 침전조 ---------- */
      function roundTank(cfg) {
        var g = new THREE.Group();
        var h = cfg.h, r = cfg.r;
        var wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x24415f, metalness: 0.45, roughness: 0.42, side: THREE.DoubleSide }));
        wall.position.y = h / 2 + 0.12; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
        var bottom = new THREE.Mesh(new THREE.CircleGeometry(r, 48), concreteDark);
        bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.14; bottom.receiveShadow = true; g.add(bottom);
        var topRing = new THREE.Mesh(new THREE.TorusGeometry(r, 0.075, 8, 64), rimMat);
        topRing.rotation.x = Math.PI / 2; topRing.position.y = h + 0.14; g.add(topRing);
        // 물
        var waterMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 0.32, transparent: true, opacity: 0.8, roughness: 0.15, metalness: 0.08 });
        var water = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.14, r - 0.14, 1, 40), waterMat);
        water.renderOrder = 2;
        g.add(water);
        // 중앙 웰 + 회전 브리지
        var well = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, h * 0.5, 16), steelMat);
        well.position.y = h * 0.25 + 0.2; well.castShadow = true; g.add(well);
        var bridge = new THREE.Group();
        var beam = new THREE.Mesh(new THREE.BoxGeometry(r * 2 - 0.1, 0.12, 0.26), rimMat);
        beam.position.y = h + 0.28; beam.castShadow = true; bridge.add(beam);
        var arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, h * 0.55, 0.12), steelMat);
        arm.position.set(r - 0.35, h * 0.55, 0); bridge.add(arm);
        var arm2 = arm.clone(); arm2.position.x = -(r - 0.35); bridge.add(arm2);
        g.add(bridge);
        updaters.push(function (t, dt) { bridge.rotation.y += dt * 0.25; });
        // 상태 스트립
        var stripMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 1.4 });
        var strip = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.045, 6, 64, Math.PI * 0.9), stripMat);
        strip.rotation.x = Math.PI / 2; strip.rotation.z = Math.PI * 0.05; strip.position.y = h * 0.62; g.add(strip);
        strips.push(stripMat);
        // 경고등
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 8), rimMat);
        pole.position.set(-r * 0.7, h + 0.55, -r * 0.7); g.add(pole);
        var lampMat = new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 0.6 });
        var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), lampMat);
        lamp.position.set(-r * 0.7, h + 0.98, -r * 0.7); g.add(lamp);
        beacons.push(lampMat);
        var label = makeLabel(cfg.name, cfg.sub);
        label.position.set(0, h + 1.5, 0); g.add(label);
        var wInfo = { mat: waterMat, mesh: water, baseY: 0.16, h: h - 0.05, round: true };
        waters.push(wInfo);
        g.position.set(cfg.cx, 0, cfg.cz);
        if (cfg.unitId) { g.userData.unitId = cfg.unitId; selectables.push(g); }
        scene.add(g);
        return { group: g, water: wInfo, levelKey: cfg.levelKey };
      }

      /* ---------- 약품 탱크 ---------- */
      function chemTank(cfg) {
        var g = new THREE.Group();
        var r = 0.62, h = 2.35;
        var shellMat = new THREE.MeshStandardMaterial({ color: 0x9fc3e6, metalness: 0.85, roughness: 0.2, transparent: true, opacity: 0.28 });
        var shell = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28, 1, true), shellMat);
        shell.position.y = h / 2 + 0.05; shell.castShadow = true; g.add(shell);
        var cap = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.14, 28), steelMat);
        cap.position.y = h + 0.1; cap.castShadow = true; g.add(cap);
        var base = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.04, r + 0.06, 0.14, 28), concreteDark);
        base.position.y = 0.07; g.add(base);
        var liqColor = cfg.color;
        var liquidMat = new THREE.MeshStandardMaterial({ color: liqColor, emissive: liqColor, emissiveIntensity: 0.35, transparent: true, opacity: 0.85, roughness: 0.25 });
        var liquid = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.09, r - 0.09, 1, 24), liquidMat);
        g.add(liquid);
        var wInfo = { mat: liquidMat, mesh: liquid, baseY: 0.14, h: h - 0.12, round: true };
        waters.push(wInfo);
        var label = makeLabel(cfg.name, cfg.sub);
        label.scale.set(2.0, 0.5, 1);
        label.position.set(0, h + 0.9, 0); g.add(label);
        g.position.set(cfg.cx, 0, cfg.cz);
        if (cfg.unitId) { g.userData.unitId = cfg.unitId; selectables.push(g); }
        scene.add(g);
        return { group: g, water: wInfo, levelKey: cfg.levelKey };
      }

      /* ---------- 펌프 ---------- */
      function pump(cfg) {
        var g = new THREE.Group();
        var base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.72), steelMat);
        base.position.y = 0.24; base.castShadow = true; base.receiveShadow = true; g.add(base);
        var motor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 18), rimMat);
        motor.rotation.z = Math.PI / 2; motor.position.set(0.0, 0.62, 0); motor.castShadow = true; g.add(motor);
        var wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 22), new THREE.MeshStandardMaterial({ color: 0x35D9FF, emissive: 0x35D9FF, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 }));
        wheel.position.set(-0.48, 0.55, 0.38); g.add(wheel);
        var spoke = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.05), rimMat);
        spoke.position.copy(wheel.position); g.add(spoke);
        updaters.push(function (t, dt) { wheel.rotation.z -= dt * 4.2 * state.flowSpeed; spoke.rotation.z = wheel.rotation.z; });
        g.position.set(cfg.cx, 0, cfg.cz);
        g.rotation.y = cfg.ry || 0;
        if (cfg.unitId) { g.userData.unitId = cfg.unitId; selectables.push(g); }
        scene.add(g);
        return g;
      }

      /* ---------- 배관 + 유체 입자 ---------- */
      var flowMats = [];
      function addPipe(points, radius, particleCount) {
        var pts = points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
        var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.18);
        var len = curve.getLength();
        var tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(len * 8)), radius || 0.15, 10, false), pipeMat);
        tube.castShadow = true; tube.receiveShadow = true;
        scene.add(tube);
        // 이음부 플랜지
        pts.forEach(function (p, i) {
          if (i === 0 || i === pts.length - 1) return;
          var fl = new THREE.Mesh(new THREE.CylinderGeometry((radius || 0.15) + 0.07, (radius || 0.15) + 0.07, 0.12, 12), rimMat);
          fl.position.copy(p); fl.rotation.x = Math.PI / 2; scene.add(fl);
        });
        if (particleCount > 0) {
          var flowMat = new THREE.MeshBasicMaterial({ color: 0x35D9FF });
          flowMats.push(flowMat);
          var inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 8, 8), flowMat, particleCount);
          inst.frustumCulled = false;
          var phases = [];
          for (var i = 0; i < particleCount; i++) phases.push(i / particleCount);
          var dummy = new THREE.Object3D();
          var speedBase = 0.22; // 구간/sec
          updaters.push(function (t, dt) {
            for (var k = 0; k < particleCount; k++) {
              var u = (phases[k] + t * speedBase * state.flowSpeed) % 1;
              var p = curve.getPointAt(u);
              dummy.position.copy(p);
              var sc = 0.75 + 0.35 * Math.sin(u * Math.PI);
              dummy.scale.set(sc, sc, sc);
              dummy.updateMatrix();
              inst.setMatrixAt(k, dummy.matrix);
            }
            inst.instanceMatrix.needsUpdate = true;
          });
          scene.add(inst);
        }
      }

      /* ---------- 조 탱크 배치 ---------- */
      var tanks = [];
      tanks.push(boxTank({ cx: -6.4, cz: 1.6, w: 2.8, d: 2.4, h: 1.8, name: '유입조', sub: 'INLET', levelKey: 'inlet', unitId: 'inlet' }));
      tanks.push(boxTank({ cx: -1.8, cz: 1.4, w: 5.2, d: 3.2, h: 2.1, name: '생물반응조', sub: 'BIOREACTOR', levelKey: 'bio', unitId: 'bio' }));
      tanks.push(roundTank({ cx: 4.0, cz: 1.8, r: 1.95, h: 1.9, name: '침전조', sub: 'CLARIFIER', levelKey: 'clarifier', unitId: 'clarifier' }));
      tanks.push(boxTank({ cx: 8.0, cz: 1.2, w: 2.6, d: 2.4, h: 1.7, name: '방류조', sub: 'DISCHARGE', levelKey: 'out', unitId: 'out' }));

      // 생물반응조 내부 산기관(버블)
      var bubbleCount = low ? 36 : 90;
      var bubbleGeo = new THREE.SphereGeometry(0.055, 6, 6);
      var bubbleMat = new THREE.MeshBasicMaterial({ color: 0xa9f4ff, transparent: true, opacity: 0.8 });
      bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
      bubbles.frustumCulled = false;
      var bubbleData = [];
      for (var bi = 0; bi < bubbleCount; bi++) {
        bubbleData.push({
          x: -4.1 + Math.random() * 4.6 + 0, z: 0.55 + Math.random() * 1.7,
          y: Math.random(), speed: 0.35 + Math.random() * 0.5, phase: Math.random()
        });
      }
      scene.add(bubbles);

      // 약품 탱크 3기
      var chemTanks = [];
      chemTanks.push(chemTank({ cx: -7.4, cz: -2.7, name: 'PAC', sub: '응집제', color: 0xFFB84D, levelKey: 'pac', unitId: 'pac' }));
      chemTanks.push(chemTank({ cx: -5.7, cz: -2.7, name: 'NaOH', sub: '가성소다', color: 0x6FD0FF, levelKey: 'naoh', unitId: 'naoh' }));
      chemTanks.push(chemTank({ cx: -4.0, cz: -2.7, name: '고분자', sub: 'POLYMER', color: 0xE8ECFF, levelKey: 'polymer', unitId: 'polymer' }));

      // 펌프
      pump({ cx: -9.0, cz: 1.6, unitId: 'pump1' });
      pump({ cx: 1.42, cz: 2.65, unitId: 'pump2' });

      // 배관망
      addPipe([[-9.0, 0.72, 1.6], [-8.55, 0.72, 1.6], [-8.1, 0.85, 1.6], [-7.8, 1.0, 1.6]], 0.15, 6);
      addPipe([[-5.0, 1.15, 1.6], [-4.72, 1.15, 1.6], [-4.42, 1.15, 1.5]], 0.16, 7);
      addPipe([[0.8, 1.2, 1.5], [1.45, 1.2, 1.62], [2.0, 1.2, 1.74]], 0.16, 8);
      addPipe([[5.85, 1.15, 1.8], [6.3, 1.15, 1.62], [6.72, 1.15, 1.3]], 0.16, 9);
      addPipe([[9.3, 0.82, 1.2], [10.2, 0.82, 1.2], [11.0, 0.62, 1.2], [11.45, 0.32, 1.2]], 0.16, 11);
      addPipe([[-7.4, 0.62, -2.7], [-7.4, 0.62, -1.7], [-6.7, 0.72, -0.75], [-4.3, 0.72, -0.5], [-3.6, 1.38, 0.15]], 0.12, 12);
      addPipe([[-5.7, 0.62, -2.7], [-5.7, 0.62, -1.8], [-5.05, 0.78, -1.15], [-2.3, 0.78, -1.0], [-2.3, 1.42, 0.1]], 0.12, 12);
      addPipe([[-4.0, 0.62, -2.72], [-4.0, 0.62, -3.65], [2.55, 0.62, -3.65], [3.0, 0.82, -0.75], [3.35, 1.38, 0.15]], 0.12, 16);

      // 대기 부유 입자
      var ambCount = low ? 40 : 110;
      var ambGeo = new THREE.BufferGeometry();
      var ambPos = new Float32Array(ambCount * 3);
      for (var ai = 0; ai < ambCount; ai++) {
        ambPos[ai * 3] = -13 + Math.random() * 26;
        ambPos[ai * 3 + 1] = 0.5 + Math.random() * 7;
        ambPos[ai * 3 + 2] = -8 + Math.random() * 15;
      }
      ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
      var ambMat = new THREE.PointsMaterial({ color: 0x5fd8e8, size: 0.075, transparent: true, opacity: 0.55, depthWrite: false });
      var ambient = new THREE.Points(ambGeo, ambMat);
      scene.add(ambient);

      // 카메라 상태
      var view = { theta: 0.52, phi: 1.0, radius: 17.0, target: new THREE.Vector3(0.8, 1.3, 0.6) };
      var viewTarget = { theta: 0.52, phi: 1.0, radius: 17.0 };
      var dragging = false, pointers = {}, pinchDist = 0, lastInteract = 0;
      var downInfo = null;

      function easeIO(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
      function applyPreset(name, animate) {
        var p = VIEW_PRESETS[name] || VIEW_PRESETS.overview;
        curPreset = VIEW_PRESETS[name] ? name : 'overview';
        lastInteract = performance.now();
        if (animate === false) {
          camAnim = null;
          view.theta = p.theta; view.phi = p.phi; view.radius = p.radius; view.target.set(p.tx, p.ty, p.tz);
          viewTarget.theta = p.theta; viewTarget.phi = p.phi; viewTarget.radius = p.radius;
        } else {
          camAnim = { t0: performance.now(), dur: 720, from: { theta: view.theta, phi: view.phi, radius: view.radius, x: view.target.x, y: view.target.y, z: view.target.z }, to: p };
        }
        if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange(curPreset); } catch (eP) {} }
      }
      function pickUnit(clientX, clientY) {
        if (!global.THREE) return;
        var rect = canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return;
        try {
          var ray = new THREE.Raycaster();
          var nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
          ray.setFromCamera({ x: nx, y: ny }, camera);
          var hits = ray.intersectObjects(selectables, true);
          if (!hits || !hits.length) return;
          var o = hits[0].object, uid = '';
          for (var g = 0; g < 8 && o; g++) { if (o.userData && o.userData.unitId) { uid = o.userData.unitId; break; } o = o.parent; }
          if (!uid) return;
          selectedUnit = uid;
          if (UNIT_PRESET[uid]) applyPreset(UNIT_PRESET[uid], true);
          try { onSelect(uid, UNIT_INFO[uid] || null); } catch (eS) {}
        } catch (e) {}
      }

      function applyCamera() {
        var aspect = camera.aspect || 1.6;
        var fit = SE.clamp(1.58 / Math.max(0.7, aspect), 1, 1.42);
        var r = view.radius * fit;
        var sp = Math.sin(view.phi), cp = Math.cos(view.phi);
        camera.position.set(
          view.target.x + r * sp * Math.sin(view.theta),
          view.target.y + r * cp,
          view.target.z + r * sp * Math.cos(view.theta)
        );
        camera.lookAt(view.target);
      }

      /* 포인터 조작 */
      function onDown(e) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (Object.keys(pointers).length === 1) { dragging = true; downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; }
        if (Object.keys(pointers).length === 2) {
          var ids = Object.keys(pointers);
          var a = pointers[ids[0]], b = pointers[ids[1]];
          pinchDist = Math.hypot(a.x - b.x, a.y - b.y); downInfo = null;
        }
        lastInteract = performance.now();
        camAnim = null; curPreset = 'free';
        if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange('free'); } catch (eP) {} }
        e.preventDefault();
      }
      function onMove(e) {
        var p = pointers[e.pointerId];
        if (!p) return;
        var dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
        var ids = Object.keys(pointers);
        if (ids.length === 2) {
          var a = pointers[ids[0]], b = pointers[ids[1]];
          var d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDist > 0 && d > 0) { view.radius = SE.clamp(view.radius * (pinchDist / d), 9, 34); viewTarget.radius = view.radius; }
          pinchDist = d;
        } else if (ids.length === 1 && dragging) {
          view.theta -= dx * 0.0075;
          view.phi = SE.clamp(view.phi - dy * 0.006, 0.3, 1.46);
          viewTarget.theta = view.theta; viewTarget.phi = view.phi;
        }
        lastInteract = performance.now();
        e.preventDefault();
      }
      function onUp(e) {
        var di = downInfo; downInfo = null;
        delete pointers[e.pointerId];
        if (!Object.keys(pointers).length) { dragging = false; pinchDist = 0; }
        if (di && di.moved < 8 && (performance.now() - di.t) < 600) { try { pickUnit(e.clientX, e.clientY); } catch (e2) {} }
        lastInteract = performance.now();
      }
      function onWheel(e) {
        e.preventDefault();
        camAnim = null; curPreset = 'free';
        view.radius = SE.clamp(view.radius * Math.exp(e.deltaY * 0.0011), 9, 34);
        viewTarget.radius = view.radius;
        lastInteract = performance.now();
      }
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('pointerleave', function (e) { if (!pointers[e.pointerId]) return; onUp(e); });
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      /* 크기 */
      function resize() {
        var rect = container.getBoundingClientRect();
        var w = Math.max(50, Math.round(rect.width)), h = Math.max(60, Math.round(rect.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        applyCamera();
      }
      var ro = null;
      if (global.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }
      global.addEventListener('resize', resize);
      resize();

      /* 상태 보간용 */
      var curLevels = { inlet: state.levels.inlet, bio: state.levels.bio, clarifier: state.levels.clarifier, out: state.levels.out };
      var curChem = { pac: state.chemLevels.pac, naoh: state.chemLevels.naoh, polymer: state.chemLevels.polymer };
      var curColor = new THREE.Color(0x35D9FF);
      var targetColor = new THREE.Color(0x35D9FF);
      var curStatus = 'normal';
      var dummy2 = new THREE.Object3D();
      var lastT = performance.now();
      var raf = null;

      function frame() {
        if (destroyed) return;
        raf = global.requestAnimationFrame(frame);
        if (mode !== '3d') return;
        /* P2-3/P1-4: 대시보드 모듈이 숨겨져 있거나 백그라운드 탭이면 렌더·애니메이션을 건너뛴다(모듈 전환 지연·배터리 절감) */
        if ((global.document && global.document.hidden) || !container.offsetParent || container.clientWidth < 2) { lastT = performance.now(); return; }
        var now = performance.now();
        var dt = Math.min(0.06, (now - lastT) / 1000);
        lastT = now;
        var t = now / 1000;

        // 시점 프리셋 부드러운 전환
        if (camAnim) {
          var p = Math.min(1, (now - camAnim.t0) / camAnim.dur);
          var e3 = easeIO(p), f0 = camAnim.from, to = camAnim.to;
          view.theta = f0.theta + (to.theta - f0.theta) * e3;
          view.phi = f0.phi + (to.phi - f0.phi) * e3;
          view.radius = f0.radius + (to.radius - f0.radius) * e3;
          view.target.set(f0.x + (to.tx - f0.x) * e3, f0.y + (to.ty - f0.y) * e3, f0.z + (to.tz - f0.z) * e3);
          viewTarget.theta = view.theta; viewTarget.phi = view.phi; viewTarget.radius = view.radius;
          if (p >= 1) camAnim = null;
          lastInteract = now;
        }

        // 자동 회전
        if (autoRotate && !dragging && !camAnim && (now - lastInteract) > 2200) {
          view.theta += dt * 0.11;
          viewTarget.theta = view.theta;
        }
        applyCamera();

        // 목표 상태값
        var tl = state.levels, tc = state.chemLevels;
        var k = 1 - Math.pow(0.001, dt); // 부드러운 보간
        ['inlet', 'bio', 'clarifier', 'out'].forEach(function (key) {
          curLevels[key] += ((tl[key] !== undefined ? tl[key] : 0.5) - curLevels[key]) * k;
        });
        ['pac', 'naoh', 'polymer'].forEach(function (key) {
          curChem[key] += ((tc[key] !== undefined ? tc[key] : 0.5) - curChem[key]) * k;
        });
        targetColor.set(state.color || '#35D9FF');
        curColor.lerp(targetColor, k);
        curStatus = state.status;

        // 탱크 물 반영
        waters.forEach(function (w) {
          var lv = 0.5;
          if (w.levelKey) lv = curLevels[w.levelKey] !== undefined ? curLevels[w.levelKey] : curChem[w.levelKey] || 0.5;
          var lvKey = w.levelKey;
          // chem 탱크는 curChem 사용
          if (lvKey === 'pac' || lvKey === 'naoh' || lvKey === 'polymer') lv = curChem[lvKey];
          var lv2 = SE.clamp(lv, 0.05, 1);
          var hh = w.h * lv2;
          w.mesh.scale.y = Math.max(0.02, hh);
          w.mesh.position.y = w.baseY + hh / 2;
          if (w.levelKey === 'pac' || w.levelKey === 'naoh' || w.levelKey === 'polymer') {
            // 약품 고유 색 유지
          } else {
            w.mat.color.copy(curColor);
            w.mat.emissive.copy(curColor);
          }
        });
        // 경고등·스트립·링
        var blink = curStatus === 'normal' ? 0 : (0.55 + Math.abs(Math.sin(t * 4.2)) * 2.4);
        beacons.forEach(function (m, i) {
          m.color.copy(curColor); m.emissive.copy(curColor);
          m.emissiveIntensity = curStatus === 'normal' ? 0.5 : (blink + (i % 2) * 0.4);
        });
        strips.forEach(function (m) {
          m.color.copy(curColor); m.emissive.copy(curColor);
          m.emissiveIntensity = curStatus === 'normal' ? 1.1 : 0.9 + Math.abs(Math.sin(t * 3.2)) * 1.5;
        });
        ringMat.color.copy(curColor); ringMat.emissive.copy(curColor);
        ringMat.emissiveIntensity = curStatus === 'normal' ? 1.0 : 0.8 + Math.abs(Math.sin(t * 2.4)) * 1.6;
        if (redLight) redLight.intensity = 170 + Math.sin(t * 1.7) * 30;
        if (cyanLight) cyanLight.intensity = 165 + Math.sin(t * 2.1 + 1) * 25;

        // 버블
        if (bubbles) {
          var bioTop = 0.16 + (waters[1] ? waters[1].h * curLevels.bio : 1.5);
          for (var i2 = 0; i2 < bubbleCount; i2++) {
            var b = bubbleData[i2];
            b.y += dt * b.speed * state.bubbleRate * 0.55;
            if (b.y > 1) { b.y = 0; b.x = -4.1 + Math.random() * 4.6; b.z = 0.55 + Math.random() * 1.7; }
            dummy2.position.set(b.x, 0.2 + b.y * (bioTop - 0.25), b.z);
            var sc2 = 0.7 + 0.6 * Math.sin(b.y * Math.PI);
            dummy2.scale.set(sc2, sc2, sc2);
            dummy2.updateMatrix();
            bubbles.setMatrixAt(i2, dummy2.matrix);
          }
          bubbles.instanceMatrix.needsUpdate = true;
        }
        // 흐름 입자 색
        flowMats.forEach(function (m) { m.color.copy(curColor); });

        // 대기 입자
        var pos = ambient.geometry.attributes.position;
        for (var pi = 0; pi < ambCount; pi++) {
          var yy = pos.getY(pi) + dt * 0.12;
          if (yy > 7.6) yy = 0.4;
          pos.setY(pi, yy);
        }
        pos.needsUpdate = true;

        updaters.forEach(function (fn) { fn(t, dt); });
        renderer.render(scene, camera);
      }

      T = {
        THREE: THREE, renderer: renderer, scene: scene, camera: camera, view: view, viewTarget: viewTarget,
        resize: resize,
        resetView: function () { applyPreset('overview', true); },
        setPreset: function (name) { applyPreset(name, true); },
        getPreset: function () { return curPreset; },
        presets: VIEW_PRESETS,
        unitInfo: UNIT_INFO,
        selectUnit: function (uid) { selectedUnit = uid || ''; if (uid && UNIT_PRESET[uid]) applyPreset(UNIT_PRESET[uid], true); },
        getSelected: function () { return selectedUnit; },
        getMetrics: function () { return (global.Mini3D && Mini3D.getMetrics) ? Mini3D.getMetrics() : null; },
        setQuality: function (q) {
          quality = q;
          var low = effectiveLow();
          var cap = Math.min(global.devicePixelRatio || 1, low ? 1 : 2);
          renderer.setPixelRatio(cap);
          renderer.shadowMap.enabled = !low;
          if (dir) dir.castShadow = !low;
          renderer.shadowMap.needsUpdate = !low;
          resize();
        },
        dispose: function () {
          destroyed = true;
          try { if (T && T.m3d && global.Mini3D) Mini3D.dispose('fac3d'); } catch (eD) {}
          if (raf) global.cancelAnimationFrame(raf);
          if (ro) ro.disconnect();
          global.removeEventListener('resize', resize);
          try { if (renderer && renderer.forceContextLoss) renderer.forceContextLoss(); } catch (eL) {}
          try { renderer.dispose(); } catch (e) {}
        },
        teardown: function () {
          /* 컨텍스트 손실 후 재초기화를 위해 destroyed 플래그 없이 정리만 한다 */
          try { if (T && T.m3d && global.Mini3D) Mini3D.dispose('fac3d'); } catch (eD) {}
          if (raf) { try { global.cancelAnimationFrame(raf); } catch (e) {} raf = null; }
          if (ro) { try { ro.disconnect(); } catch (e) {} ro = null; }
          global.removeEventListener('resize', resize);
          try { renderer.dispose(); } catch (e) {}
        },
        contextLost: function () { global.cancelAnimationFrame(raf); raf = null; }
      };

      canvas.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        if (destroyed) return; /* dispose() 의 forceContextLoss 로 인한 이벤트 — 폐기된 뷰는 2D 폴백을 부르지 않는다 */
        var old = T; T = null;
        try { if (old && old.teardown) old.teardown(); } catch (e2) {}
        /* 손실된 WebGL 컨텍스트의 캔버스는 재사용할 수 없어 새 캔버스로 교체 —
           '3D 보기'로 되돌릴 때 새 WebGL 컨텍스트로 정상 복구된다 */
        try {
          var fresh = document.createElement('canvas');
          fresh.className = canvas.className || 'fac-canvas';
          fresh.setAttribute('aria-label', canvas.getAttribute('aria-label') || '3D 환경처리시설 (드래그 회전, 휠 줌)');
          fresh.style.touchAction = 'none';
          fresh.hidden = canvas.hidden;
          if (canvas.parentNode) canvas.parentNode.replaceChild(fresh, canvas);
          canvas = fresh;
        } catch (e3) {}
        setMode('2d');
      });

      /* Mini3D Runtime(env) 부착 — 품질 가드·FPS 감시·컨텍스트 복구·2D 폴백 계약 */
      if (global.Mini3D) {
        try {
          Mini3D.init({ profile: 'env', quality: 'auto', fallback: '2d' });
          T.m3d = Mini3D.attach({
            id: 'fac3d', canvas: canvas, renderer: renderer, scene: scene, camera: camera,
            applyQuality: function (q, budget) {
              quality = q;
              var low = effectiveLow();
              renderer.setPixelRatio(low ? 1 : Math.min(global.devicePixelRatio || 1, budget.dprCap));
              renderer.shadowMap.enabled = !low;
              if (dir) dir.castShadow = !low;
              renderer.shadowMap.needsUpdate = !low;
              resize();
            },
            fallback: function (reason) { try { setMode('2d'); } catch (eF) {} },
            onContextLost: function () { try { if (global.SuviolAudio) SuviolAudio.alarm(1); } catch (eA) {} },
            /* [Phase B-1 · G-04] 기본 restore=false — webglcontextrestored 가 와도 2D 폴백 유지(같은 세션 자동 재시도 금지) */
            onContextRestored: function () { return false; },
            restore: function () { return false; }
          });
          Mini3D.registerScene('fac-3d', { type: '3d', rendererType: 'three', priority: 1, fallbackType: '2d' });
          Mini3D.registerScene('fac-2d', { type: '2d', fallback: true });
          Mini3D.activateScene('fac-3d'); Mini3D.clearFallback();
        } catch (eM) {}
      }

      raf = global.requestAnimationFrame(frame);
      lastT = performance.now();
      return T;
    }

    /* ============================================================
       2D SVG 대체 화면
       ============================================================ */
    function render2D() {
      var s = state;
      var col = s.color || '#35D9FF';
      var lv = s.levels, cl = s.chemLevels;
      function tankWater(x, y, w, h, level, id) {
        var innerH = h - 8, wh = Math.max(3, innerH * SE.clamp(level, 0.05, 1));
        var wy = y + 4 + (innerH - wh);
        return '<rect x="' + (x + 4) + '" y="' + (wy).toFixed(1) + '" width="' + (w - 8) + '" height="' + wh.toFixed(1) + '" fill="' + col + '" opacity=".72"/>' +
          '<rect x="' + (x + 4) + '" y="' + (wy).toFixed(1) + '" width="' + (w - 8) + '" height="3" fill="#ffffff" opacity=".35"/>';
      }
      var svg = '';
      svg += '<svg class="fac-svg" viewBox="0 0 920 470" preserveAspectRatio="xMidYMid meet" role="img" aria-label="2D 환경처리시설 도식">';
      svg += '<defs>' +
        '<linearGradient id="fg-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1a2c"/><stop offset="1" stop-color="#081321"/></linearGradient>' +
        '<pattern id="fg-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#14324f" stroke-width="1"/></pattern>' +
        '<clipPath id="fg-clip-clar"><circle cx="655" cy="200" r="60"/></clipPath>' +
        '</defs>';
      svg += '<rect x="0" y="0" width="920" height="470" rx="14" fill="url(#fg-bg)"/>';
      svg += '<rect x="0" y="0" width="920" height="470" rx="14" fill="url(#fg-grid)" opacity=".7"/>';

      // 배관 (흐름 애니메이션)
      var pipes = [
        'M58 200 H128',
        'M262 205 H292',
        'M552 205 H592',
        'M715 200 H742',
        'M846 195 H896',
        'M382 302 V262', 'M382 262 H340 V250',
        'M468 302 V238 H420 V250',
        'M544 302 V330 H620 V262'
      ];
      pipes.forEach(function (d) {
        svg += '<path d="' + d + '" fill="none" stroke="#4f6a83" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>';
        svg += '<path d="' + d + '" fill="none" stroke="#0a1a2c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
        svg += '<path class="se-flow" d="' + d + '" fill="none" stroke="' + col + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 14"/>';
      });

      // 메인 탱크 4기
      svg += '<g class="fg-tank">';
      // 유입조
      svg += '<rect x="128" y="140" width="134" height="122" rx="8" fill="#10263f" stroke="#7f9bb8" stroke-width="4"/>';
      svg += tankWater(128, 140, 134, 122, lv.inlet);
      svg += '<rect x="150" y="188" width="90" height="5" rx="2.5" fill="' + col + '" class="se-glow"/>';
      svg += '<text x="195" y="128" text-anchor="middle" class="fg-lbl">유입조</text><text x="195" y="278" text-anchor="middle" class="fg-sub">수위 ' + Math.round(lv.inlet * 100) + '%</text>';
      // 생물반응조
      svg += '<rect x="292" y="130" width="262" height="126" rx="8" fill="#10263f" stroke="#7f9bb8" stroke-width="4"/>';
      svg += tankWater(292, 130, 262, 126, lv.bio);
      for (var b = 0; b < 14; b++) {
        var bx = 312 + (b * 37) % 220, by = 250 - ((b * 29) % 100) * lv.bio;
        svg += '<circle class="se-bubble" cx="' + bx + '" cy="' + by.toFixed(1) + '" r="' + (2 + (b % 3)) + '" fill="#c9f7ff" opacity=".55" style="animation-delay:' + (b * 0.25).toFixed(2) + 's"/>';
      }
      svg += '<rect x="340" y="182" width="160" height="5" rx="2.5" fill="' + col + '" class="se-glow"/>';
      svg += '<text x="423" y="118" text-anchor="middle" class="fg-lbl">생물반응조</text><text x="423" y="272" text-anchor="middle" class="fg-sub">수위 ' + Math.round(lv.bio * 100) + '% · 버블 폭기</text>';
      // 침전조 (원형)
      svg += '<circle cx="655" cy="200" r="64" fill="#10263f" stroke="#7f9bb8" stroke-width="4"/>';
      var cH = 112 * SE.clamp(lv.clarifier, 0.05, 1), cY = 258 - cH;
      svg += '<g clip-path="url(#fg-clip-clar)"><rect x="590" y="' + cY.toFixed(1) + '" width="130" height="' + cH.toFixed(1) + '" fill="' + col + '" opacity=".72"/><rect x="590" y="' + cY.toFixed(1) + '" width="130" height="3" fill="#fff" opacity=".35"/></g>';
      svg += '<line x1="592" y1="200" x2="718" y2="200" stroke="#c9d8ea" stroke-width="5" stroke-linecap="round" class="se-bridge"/>';
      svg += '<circle cx="655" cy="200" r="9" fill="#7f9bb8"/>';
      svg += '<text x="655" y="122" text-anchor="middle" class="fg-lbl">침전조</text><text x="655" y="288" text-anchor="middle" class="fg-sub">수위 ' + Math.round(lv.clarifier * 100) + '% · 슬러지 침전</text>';
      // 방류조
      svg += '<rect x="742" y="140" width="106" height="118" rx="8" fill="#10263f" stroke="#7f9bb8" stroke-width="4"/>';
      svg += tankWater(742, 140, 106, 118, lv.out);
      svg += '<rect x="762" y="186" width="66" height="5" rx="2.5" fill="' + col + '" class="se-glow"/>';
      svg += '<text x="795" y="128" text-anchor="middle" class="fg-lbl">방류조</text><text x="795" y="274" text-anchor="middle" class="fg-sub">수위 ' + Math.round(lv.out * 100) + '%</text>';
      svg += '</g>';

      // 약품 탱크 3기
      function chem(x, name, level, c) {
        var h = 92, y = 306, wh = Math.max(4, (h - 8) * SE.clamp(level, 0.05, 1));
        return '<g><rect x="' + x + '" y="' + y + '" width="58" height="' + h + '" rx="10" fill="#0f233c" stroke="' + c + '" stroke-width="3"/>' +
          '<rect x="' + (x + 4) + '" y="' + (y + h - 4 - wh).toFixed(1) + '" width="50" height="' + wh.toFixed(1) + '" rx="6" fill="' + c + '" opacity=".8"/>' +
          '<text x="' + (x + 29) + '" y="' + (y - 8) + '" text-anchor="middle" class="fg-lbl" style="font-size:15px">' + name + '</text>' +
          '<text x="' + (x + 29) + '" y="' + (y + h + 18) + '" text-anchor="middle" class="fg-sub">' + Math.round(level * 100) + '%</text></g>';
      }
      svg += chem(353, 'PAC', cl.pac, '#FFB84D');
      svg += chem(439, 'NaOH', cl.naoh, '#6FD0FF');
      svg += chem(525, '고분자', cl.polymer, '#E8ECFF');

      // 펌프
      svg += '<g><circle cx="70" cy="200" r="22" fill="#183B5B" stroke="#9db9d4" stroke-width="3"/><circle cx="70" cy="200" r="10" fill="none" stroke="' + col + '" stroke-width="3" stroke-dasharray="5 5" class="se-spin"/><text x="70" y="246" text-anchor="middle" class="fg-sub">펌프</text></g>';
      svg += '<g><circle cx="276" cy="290" r="14" fill="#183B5B" stroke="#9db9d4" stroke-width="2"/><text x="276" y="318" text-anchor="middle" class="fg-sub">이송펌프</text></g>';

      // 경고등
      svg += '<g class="' + (s.status === 'normal' ? '' : 'se-blink') + '"><circle cx="316" cy="112" r="8" fill="' + col + '"/><circle cx="655" cy="108" r="8" fill="' + col + '"/><circle cx="764" cy="112" r="8" fill="' + col + '"/><circle cx="145" cy="122" r="8" fill="' + col + '"/></g>';
      svg += '<text x="24" y="34" class="fg-status" fill="' + col + '">● ' + SE.esc(s.statusLabel || '정상') + '</text>';
      svg += '<text x="896" y="34" text-anchor="end" class="fg-sub">' + SE.esc(s.siteName || '') + (s.date ? ' · ' + SE.esc(s.date) : '') + '</text>';
      svg += '<text x="24" y="452" class="fg-sub" opacity=".8">2D 대체 화면 — WebGL 미지원 또는 저사양 모드</text>';
      svg += '</svg>';
      svgWrap.innerHTML = svg;
    }

    /* ============================================================
       모드 전환 · 공개 API
       ============================================================ */
    function setMode(m, silent) {
      if (m === '3d') {
        if (!T) {
          if (!hasWebGL()) { m = '2d'; }
          else {
            try { T = initThree(); }
            catch (e) {
              T = null;
              if (global.console && console.warn) console.warn('[SUVIOL E-ENGINE] 3D 초기화 실패, 2D로 전환:', e && e.message);
            }
          }
        }
        if (T) {
          mode = '3d';
          canvas.hidden = false; svgWrap.hidden = true; container.classList.remove('is-2d'); container.classList.add('is-3d');
          hint.hidden = false;
          T.resize();
          try { if (global.Mini3D) { Mini3D.activateScene('fac-3d'); Mini3D.clearFallback(); } } catch (eM) {}
        } else { m = '2d'; }
      }
      if (m === '2d') {
        mode = '2d';
        canvas.hidden = true; svgWrap.hidden = false; container.classList.add('is-2d'); container.classList.remove('is-3d');
        hint.hidden = true;
        render2D();
        try { if (global.Mini3D) Mini3D.activateScene('fac-2d'); } catch (eM2) {}
      }
      if (!silent) onMode(mode);
      return mode;
    }

    function update(newState) {
      state = Object.assign({}, state, newState || {});
      state.levels = Object.assign({}, DEFAULT_STATE.levels, (newState && newState.levels) || state.levels || {});
      state.chemLevels = Object.assign({}, DEFAULT_STATE.chemLevels, (newState && newState.chemLevels) || state.chemLevels || {});
      if (mode === '2d') render2D();
    }

    self.update = update;
    self.setMode = setMode;
    self.getMode = function () { return mode; };
    self.setQuality = function (q) { quality = q; if (T) T.setQuality(q); };
    self.setAutoRotate = function (b) { autoRotate = !!b; };
    self.resetView = function () {
      if (T) { T.resetView(); return; }
      curPreset = 'overview';
      if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange(curPreset); } catch (eP) {} }
    };
    self.setPreset = function (name) {
      if (T) { T.setPreset(name); return; }
      curPreset = VIEW_PRESETS[name] ? name : 'overview';
      if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange(curPreset); } catch (eP2) {} }
    };
    self.getPreset = function () { return curPreset; };
    self.getPresets = function () { return Object.keys(VIEW_PRESETS).map(function (k) { return { id: k, label: VIEW_PRESETS[k].label }; }); };
    self.selectUnit = function (uid) { selectedUnit = uid || ''; if (T) T.selectUnit(uid); if (uid) { try { onSelect(uid, UNIT_INFO[uid] || null); } catch (eS) {} } };
    self.getSelected = function () { return selectedUnit; };
    self.getMetrics = function () { return (global.Mini3D && Mini3D.getMetrics) ? Mini3D.getMetrics() : null; };
    self.simulateContextLoss = function () { return (global.Mini3D && Mini3D.simulateContextLoss) ? Mini3D.simulateContextLoss('fac3d') : false; };
    self.getState = function () { return state; };
    self.getDebug = function () {
      var d = {
        profile: 'generic', mode: mode, status: state.status, color: state.color, levels: state.levels, chemLevels: state.chemLevels,
        hasThree: !!global.THREE, webgl: hasWebGL(), autoRotate: autoRotate, quality: effectiveLow() ? 'low' : quality,
        preset: curPreset, selected: selectedUnit
      };
      if (T) {
        var c = T.camera.position;
        d.theta = T.view.theta; d.phi = T.view.phi; d.radius = T.view.radius;
        d.camera = { x: c.x, y: c.y, z: c.z };
        d.canvasSize = { w: canvas.width, h: canvas.height };
        d.shadowEnabled = T.renderer.shadowMap.enabled;
        d.metrics = self.getMetrics();
      }
      return d;
    };
    self.dispose = function () {
      destroyed = true;
      if (T && T.dispose) T.dispose();
      container.innerHTML = '';
    };

    /* 초기 모드 */
    var initial = opts.mode || '3d';
    var actual = setMode(initial, true);
    onMode(actual);
    return self;
  };

})(window);
