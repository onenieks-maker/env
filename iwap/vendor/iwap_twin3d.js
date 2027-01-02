/* ============================================================================
   IWAP 3D Digital Twin 모듈 (독립 파일 · vendor/iwap_twin3d.js)
   · Three.js r160 + GLTFLoader + GSAP 3.12.5 로컬 번들 + models/*.glb(PBR) + 절차적 폴백
   · 6공정(집수조/1차 반응·중화/2차 반응·중화/응집·침전/여과시설/방류시설) · 4시점 · 레이어 · 투명도 · 상세 팝업
   · IWAP 이상예지(findings)·IES 10종 연동 · 2.5D 등각(Canvas2D) 폴백 · 외부 CDN 0
   ========================================================================== */
var TW = (function () {
  'use strict';

  var FOV = 38 * Math.PI / 180;
  var LIGHT = (function () { var x = -0.45, y = 0.86, z = 0.42, l = Math.sqrt(x * x + y * y + z * z); return [x / l, y / l, z / l]; })();
  var SEV_KO = {normal: '정상', caution: '주의', warning: '경고', danger: '위험', unknown: '계측없음'};
  var ALERT_RGB = {caution: [234, 179, 8], warning: [239, 68, 68], danger: [220, 38, 38]};

  /* 재질 ID (WebGL 셰이더 · Canvas2D 셰이딩 공용) */
  var M_PLAIN = 0, M_CONC = 1, M_METAL = 2, M_WATER = 3, M_GLOW = 4, M_EMIS = 5,
      M_GLASS = 6, M_SHADOW = 7, M_RING = 8, M_FLOOR = 9, M_LIQ = 10, M_BEAM = 11;

  var IDT_STYLE_KEY = 'iwap.v3.idt_style', IDT_HUD_KEY = 'iwap.v3.idt_hud';
  var IDT_PRESET_KEY = 'iwap.v3.idt_preset';
  function _lsGetRaw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  /* P1-4: 모바일·저사양(lowFx) 프리셋 — 모바일 뷰포트·쿼드러핑거·저코어는 그림자 off · DPR 1.0 · AA off · 보조 라이트/장식 메시 생략 */
  function t3IsMobileLow() {
    try {
      if (typeof window === 'undefined') return false;
      if (window.innerWidth <= 768) return true;
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
      if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return true;
      if (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) return true;
    } catch (e) {}
    return false;
  }
  var X = {
    active: false, sel: null, engine: 'auto', pref: 'auto', autoRot: false, dragging: false, t3: null, t3Blocked: false,
    style: (_lsGetRaw(IDT_STYLE_KEY) === 'cad' ? 'cad' : 'holo'), hudOn: (_lsGetRaw(IDT_HUD_KEY) !== '0'), preset: (_lsGetRaw(IDT_PRESET_KEY) === 'day' ? 'day' : 'night'), heatmap: false, hudTid: 0, iesHudMin: false,
    W: 0, H: 0, dpr: 1, phase: 0, last: 0, raf: 0, fps: 0, frames: 0, fpsT: 0, lowFx: false, lastDraw: 0,
    fitDist: 80, fitT: 0, camInit: false, probed: undefined, base: {tx: 2.4, ty: 1.15, tz: 0.7},
    cam: {yaw: 0.72, pitch: 0.54, zoom: 1, tx: 2.4, ty: 1.15, tz: 0.7},
    model: null, scene: null, pal: null, lblEls: {}, glr: null, ctx2d: null, canvas: null, stage: null,
    ev: [], ro: null, ptrs: {}, pinch0: 0, tap: null, selAt: 0, lastLblT: 0,
    vel: {yaw: 0, pitch: 0}, autoBlend: 0, ptrT: 0,
    sceneVer: 0, c2d: null, sprCache: {},
    proc: null, opacity: 0, layers: {units: true, pipes: true}, lastFocus: null, focusSeq: 0, hmiView: null, ewma: null, ewmaInfo: null, ewScr: null, eqLive: null,
    tour: false, tourT: 0, tourIdx: -1, q: 'high', qLock: false, m3d: null, dprCap: 2
  };

  /* ------------------------------------------------------------ 스타일 팔레트 */
  function HOLO_PAL() {
    return { dark: true, holo: true,
      bg: [7, 20, 18], bgTop: [13, 40, 36], ground: [10, 29, 25], pad: [19, 48, 43],
      grid: [31, 92, 79], gridMinor: [18, 54, 47], edge: 'rgba(52,211,153,.24)',
      tank: [38, 74, 66], tankIn: [16, 42, 37], tankTop: [70, 130, 112],
      concrete: [44, 70, 64], concreteDark: [22, 42, 37], concreteMid: [30, 56, 50],
      metal: [96, 130, 120], metalDark: [44, 68, 62], deck: [34, 62, 56],
      pipe: [58, 128, 114], water: [22, 95, 84], waterTop: [70, 190, 160], waterDeep: [10, 45, 40],
      chem: [40, 90, 76], chemLiq: [220, 168, 60], chemTop: [246, 214, 140],
      sludge: [74, 68, 58], sludgeLiq: [120, 100, 72], air: [80, 160, 150], dark: [12, 32, 28],
      sand: [110, 100, 80], carbon: [36, 46, 44],
      shadow: [0, 8, 6], shadowA: 0.62,
      ambSky: [0.26, 0.42, 0.38], ambGnd: [0.08, 0.15, 0.13], key: [0.40, 0.66, 0.56] };
  }
  function palette() {
    if (X.style !== 'cad') return HOLO_PAL();
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (dark) return {
      dark: true,
      bg: [9, 16, 24], bgTop: [14, 24, 35], ground: [17, 30, 42], pad: [24, 40, 56],
      grid: [40, 76, 102], gridMinor: [22, 42, 60], edge: 'rgba(150,205,235,.18)',
      tank: [72, 98, 118], tankIn: [42, 62, 80], tankTop: [104, 134, 156],
      concrete: [80, 104, 122], concreteDark: [46, 64, 80], concreteMid: [62, 84, 102],
      metal: [124, 156, 182], metalDark: [72, 96, 116], deck: [58, 80, 100],
      pipe: [88, 130, 162], water: [18, 108, 152], waterTop: [70, 200, 252], waterDeep: [8, 48, 74],
      chem: [132, 172, 194], chemLiq: [250, 168, 44], chemTop: [255, 212, 128],
      sludge: [94, 78, 60], sludgeLiq: [162, 124, 82], air: [104, 186, 228], dark: [26, 44, 60],
      sand: [140, 118, 82], carbon: [52, 58, 68],
      shadow: [0, 0, 0], shadowA: 0.55,
      ambSky: [0.36, 0.48, 0.63], ambGnd: [0.18, 0.24, 0.32], key: [0.58, 0.68, 0.84]
    };
    return {
      dark: false,
      bg: [231, 241, 248], bgTop: [240, 248, 253], ground: [215, 230, 241], pad: [228, 238, 247],
      grid: [180, 202, 221], gridMinor: [200, 218, 233], edge: 'rgba(20,60,80,.22)',
      tank: [201, 218, 232], tankIn: [162, 184, 204], tankTop: [233, 243, 251],
      concrete: [205, 219, 232], concreteDark: [166, 187, 204], concreteMid: [188, 208, 223],
      metal: [176, 198, 216], metalDark: [116, 140, 160], deck: [102, 126, 146],
      pipe: [124, 160, 188], water: [46, 162, 206], waterTop: [104, 210, 246], waterDeep: [22, 104, 146],
      chem: [182, 210, 228], chemLiq: [240, 170, 50], chemTop: [255, 216, 144],
      sludge: [152, 134, 114], sludgeLiq: [130, 100, 70], air: [122, 190, 224], dark: [44, 70, 92],
      sand: [186, 164, 122], carbon: [70, 76, 86],
      shadow: [22, 44, 66], shadowA: 0.22,
      ambSky: [0.60, 0.66, 0.72], ambGnd: [0.42, 0.46, 0.52], key: [0.60, 0.56, 0.50]
    };
  }
  function sevRGB(sev) {
    if (sev === 'caution') return [244, 183, 75];
    if (sev === 'warning') return [230, 140, 60];
    if (sev === 'danger') return [240, 82, 96];
    if (sev === 'unknown') return [125, 151, 179];
    return [35, 201, 154];
  }

  /* ------------------------------------------------------------ 공정 설비 정의 */
  function unitDefs() {
    var raw = unitDefsRaw();
    var mp = (typeof IDT_MAP !== 'undefined' && IDT_MAP) ? IDT_MAP : null;
    if (!mp) return raw;
    var out = [];
    raw.forEach(function (d) {
      var ov = mp[d.id];
      if (!ov) { out.push(d); return; }
      if (ov.hide) return;
      var c = {}; Object.keys(d).forEach(function (k) { c[k] = d[k]; });
      if (ov.nm) c.nm = ov.nm;
      if (ov.desc) c.desc = ov.desc;
      if (typeof ov.dx === 'number') c.x = (d.x || 0) + ov.dx;
      if (typeof ov.dz === 'number') c.z = (d.z || 0) + ov.dz;
      if (Array.isArray(ov.tags)) c.tags = ov.tags.slice();
      if (Array.isArray(ov.indirect)) c.indirect = ov.indirect.slice();
      if (ov.levelTag) c.levelTag = ov.levelTag;
      out.push(c);
    });
    return out;
  }
  function unitDefsRaw() {
    return [
      {id: 'INLET', kind: 'inlet', nm: '유입 스크린 · 이송펌프 PU-1101', sh: '유입·집수조', x: -25.2, z: 0, w: 3.4, d: 3.4, h: 2.0, major: true,
       tags: ['@in_q'], scn: ['ABNORMAL_INFLUENT', 'HYDRAULIC_OVERLOAD', 'PIPE_BLOCK_LEAK', 'INFLUENT_SHOCK'],
       desc: 'HF 폐수 유입 → 자동 스크린(SC-1101) → HF 폐수 집수조(S-1101) → 이송펌프 PU-1101 → 1차 pH 조정조(S-1102)'},
      {id: 'S-1101', kind: 'tank', nm: 'HF 폐수 집수조 (S-1101)', sh: 'S-1101', x: -19.4, z: 0, w: 4.8, d: 4.8, h: 3.6, tank: 'S-1101', major: true,
       scn: ['OVERFLOW_LOW_LEVEL', 'HYDRAULIC_OVERLOAD', 'ABNORMAL_INFLUENT', 'INFLUENT_SHOCK'],
       desc: 'HF 폐수 집수조 (약 30 m³) · 수위계 LT-1101 · 이송펌프 PU-1101 → 1차 pH 조정조(S-1102)'},
      {id: 'S-1102', kind: 'tank', nm: '1차 pH 조정조', sh: 'S-1102', x: -13.2, z: 0, w: 3.4, d: 3.4, h: 3.2, tank: 'S-1102', mix: true, major: true,
       scn: ['NEUTRALIZATION_FAILURE', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG'], desc: '황산(H₂SO₄)·가성소다(NaOH) 주입 pH 조정 · pH계 AT-1101A · 교반기 AG-1101'},
      {id: 'S-1103', kind: 'react', nm: '1차 반응조 (혐기 · 교반)', sh: 'S-1103', x: -8.4, z: 0, w: 3.4, d: 3.4, h: 3.2, tank: 'S-1103', mix: true, aer: true,
       indirect: ['@raw_ph', '@sec_ph'], scn: ['NEUTRALIZATION_FAILURE', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '교반기 AG-1102 · FeCl₃ 주입 · 블로워(BL-1601A/B) 폭기 (직접 계측 태그 없음)'},
      {id: 'S-1104', kind: 'react', nm: '2차 반응조 (무산소 · 폭기)', sh: 'S-1104', x: -3.6, z: 0, w: 3.4, d: 3.4, h: 3.2, tank: 'S-1104', mix: true, aer: true, major: true,
       scn: ['NEUTRALIZATION_FAILURE', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '교반기 AG-1103 · CaCl₂ 주입 · pH계 AT-1101B · 블로워(BL-1601A/B) 폭기'},
      {id: 'S-1105', kind: 'tank', nm: '2차 pH 조정조', sh: 'S-1105', x: 1.2, z: 0, w: 3.4, d: 3.4, h: 3.2, tank: 'S-1105', mix: true,
       scn: ['NEUTRALIZATION_FAILURE', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '최종 pH 조정조 · pH계 AT-1101C · 교반기 AG-1104'},
      {id: 'S-1106', kind: 'tank', nm: '응집조 (교반 · Polymer)', sh: 'S-1106', x: 6.0, z: 0, w: 3.4, d: 3.4, h: 3.2, tank: 'S-1106', mix: true,
       indirect: ['@neu_ph'], scn: ['INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '교반기 AG-1105 · Polymer 주입 PU-1707A/B (직접 계측 태그 없음)'},
      {id: 'S-1107', kind: 'clarifier', nm: '최종침전조 (원형 스크레이퍼 RD-1101)', sh: 'S-1107', x: 12.8, z: 0, r: 3.2, h: 3.4, tank: 'S-1107', major: true,
       indirect: ['@neu_ph'], scn: ['OVERFLOW_LOW_LEVEL', 'PIPE_BLOCK_LEAK', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '원형 침전조 · 스크레이퍼 RD-1101 회전 · 슬러지 인발 → S-1501 (직접 계측 태그 없음)'},
      {id: 'C-1401', kind: 'filter', nm: 'SAND FILTER (사여과기)', sh: 'C-1401', x: 18.6, z: -2.4, w: 2.8, d: 2.8, h: 3.0, tank: 'C-1401',
       indirect: ['@out_ph', '@cod', '@toc'], scn: ['TMS_QUALITY', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '여과 12 m³/hr · 여과사층 · S-1108 HF 처리수조 → XV-1202 → C-1401 · 역세척펌프 G-1402A/B (직접 계측 태그 없음)'},
      {id: 'C-1402', kind: 'filter', nm: 'A/C FILTER (활성탄 여과기)', sh: 'C-1402', x: 18.6, z: 2.4, w: 2.8, d: 2.8, h: 3.0, tank: 'C-1402',
       indirect: ['@out_ph', '@cod', '@toc'], scn: ['TMS_QUALITY', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '여과 12 m³/hr · 활성탄층 · S-1205 유기 처리수조 → XV-1202 → C-1402 · 역세척펌프 G-1402A/B (직접 계측 태그 없음)'},
      {id: 'S-1401', kind: 'outlet', nm: '방류수조(재이용수) (TMS · G-1401A/B)', sh: 'S-1401', x: 24.4, z: 0, w: 4.6, d: 4.6, h: 3.4, tank: 'S-1401', tags: ['@out_q'], major: true,
       scn: ['TMS_QUALITY', 'OVERFLOW_LOW_LEVEL', 'DISCHARGE_PUMP_FAULT', 'PIPE_BLOCK_LEAK', 'INFLUENT_SHOCK', 'NEUTRALIZATION_LAG', 'BLOWER_PERFORMANCE'], desc: '방류 pH AT-1402 · COD/TOC AT-1401 · 유량 FT-1401 · 방류펌프 G-1401A/B'},
      {id: 'OUTLET', kind: 'gate', nm: '재이용수(중수도) · 배출펌프 G-1401A/B', sh: '재이용수(중수도)', x: 29.3, z: 0, w: 2.4, d: 2.8, h: 1.6, major: true,
       tags: ['@pump_run', '@out_q'], scn: ['DISCHARGE_PUMP_FAULT', 'TMS_QUALITY', 'PIPE_BLOCK_LEAK'], desc: '배출펌프 G-1401A/B → 재이용수(중수도) (FT-1401 · AT-1402)'},

      {id: 'D-1701', kind: 'chem', nm: '황산 탱크 (H₂SO₄)', sh: 'D-1701', x: -12.5, z: 8.8, r: 1.5, h: 3.8, chem: 'D-1701', major: true,
       scn: ['CHEM_DEPLETION', 'CHEM_OVERCONSUMPTION', 'CHEM_DOSING_FAILURE', 'NEUTRALIZATION_FAILURE', 'NEUTRALIZATION_LAG'], desc: '5,530 L · 주입펌프 PU-1701A/B/C → S-1102 · S-1105'},
      {id: 'D-1702', kind: 'chem', nm: '가성소다 탱크 (NaOH)', sh: 'D-1702', x: -7.4, z: 8.8, r: 1.9, h: 4.3, chem: 'D-1702', major: true,
       scn: ['CHEM_DEPLETION', 'CHEM_OVERCONSUMPTION', 'CHEM_DOSING_FAILURE', 'NEUTRALIZATION_FAILURE', 'NEUTRALIZATION_LAG'], desc: '14,400 L · 주입펌프 PU-1702A/B → S-1102 · S-1103 · S-1104 · S-1105'},
      {id: 'D-1703', kind: 'chem', nm: '염화제이철 탱크 (FeCl₃)', sh: 'D-1703', x: -2.2, z: 8.8, r: 1.5, h: 3.8, chem: 'D-1703',
       scn: ['CHEM_DEPLETION', 'CHEM_OVERCONSUMPTION', 'CHEM_DOSING_FAILURE'], desc: '5,470 L · 주입펌프 PU-1703A/B → S-1103'},
      {id: 'D-1704', kind: 'chem', nm: '염화칼슘 탱크 (CaCl₂)', sh: 'D-1704', x: 2.9, z: 8.8, r: 1.65, h: 4.0, chem: 'D-1704',
       scn: ['CHEM_DEPLETION', 'CHEM_OVERCONSUMPTION', 'CHEM_DOSING_FAILURE'], desc: '10,720 L · 주입펌프 PU-1704A/B → S-1104'},

      {id: 'BL-1601', kind: 'blower', nm: '송풍기 BL-1601A/B', sh: 'BL-1601', x: -6.4, z: -8.2, w: 5.0, d: 2.2, h: 1.9,
       tags: ['BL-1601A_FLOW', 'BL-1601A_POWER', 'BL-1601A_TEMP', 'BL-1601A_PRESS', 'BL-1601A_REF', 'BL-1601B_FLOW', 'BL-1601B_POWER', 'BL-1601B_TEMP', 'BL-1601B_PRESS', 'BL-1601B_REF'],
       scn: ['BLOWER_PERFORMANCE'], desc: '8 m³/min × 2대 · 폭기조(S-1103 · S-1104) 공기 공급 · BL-1601A/B FLOW·PRESS·POWER·TEMP·REF 계측(CIMON 마곡_DP2)'},
      {id: 'S-1501', kind: 'sludge', nm: '슬러지 저류조', sh: 'S-1501', x: 12.8, z: 8.8, w: 3.8, d: 3.8, h: 3.0, tank: 'S-1501', major: true,
       scn: ['OVERFLOW_LOW_LEVEL'], desc: '수위계 LT-1501 · 슬러지 이송펌프 G-1102A/B · S-1107 → 슬러지 저류조 → 탈수기 DH-1501'},
      {id: 'DH-1501', kind: 'dehyd', nm: '탈수기 DH-1501 (FILTER PRESS)', sh: 'DH-1501', x: 18.6, z: 8.8, w: 3.4, d: 2.4, h: 2.6,
       indirect: ['LT-1501'], desc: 'FILTER PRESS 탈수 · 탈수여액펌프 G-1503A/B · 슬러지 케이크 반출'}
    ];
  }

  /* ------------------------------------------------------------ 센서·모델 */
  function resolveTags(list, def) {
    var out = [];
    function push(t) { if (t && A.sensors[t] && out.indexOf(t) < 0) out.push(t); }
    if (def) {
      if (def.tank) {
        if (def.levelTag) push(def.levelTag);  // IDT 매핑 편집: 수위 태그 재지정
        else Object.keys(A.sensors).forEach(function (t) { if (A.sensors[t].tank === def.tank) push(t); });
      }
      if (def.chem) Object.keys(A.sensors).forEach(function (t) { if (A.sensors[t].chem === def.chem && A.sensors[t].kind === 'chem') push(t); });
    }
    (list || []).forEach(function (tok) {
      if (tok.charAt(0) === '@') push((A.roles || {})[tok.slice(1)]);
      else push(tok);
    });
    return out;
  }
  function LV(tag) {
    var s = A.sensors[tag]; if (!s) return null;
    if (typeof IDT_REPLAY !== 'undefined' && IDT_REPLAY.on && IDT_REPLAY.ts) {
      // IDT 과거 재생: 재생 시점 값 + 그 시점 임계 판정 (3D/2.5D 설비·경광등에 반영)
      var rv = idtReplayValue(tag, IDT_REPLAY.ts);
      var sc = (CFG.sensors || []).find(function (x) { return x.tag === tag; }) || s;
      var lim = sensorLimitsFor(CFG, sc);
      if (rv == null) return {tag: tag, name: s.name, unit: s.unit, decimals: s.decimals, value: null, status: 'unknown', live: false, ewma: null, slope: null, rate: null, forecast: {}, eta: null, flags: [], limits: lim, kind: s.kind, design: s.design, replay: true};
      return {tag: tag, name: s.name, unit: s.unit, decimals: s.decimals, value: rv, status: classify(rv, lim, s.kind), live: false,
        ewma: null, slope: null, rate: null, forecast: {}, eta: null, flags: [], limits: lim, kind: s.kind, design: s.design, replay: true};
    }
    var live = LIVE.on && LIVE.vals[tag] != null;
    return {tag: tag, name: s.name, unit: s.unit, decimals: s.decimals, value: live ? LIVE.vals[tag] : s.value,
      status: live ? (LIVE.status[tag] || s.status) : s.status, live: live, ewma: s.ewma, slope: s.slope_per_hour,
      rate: s.rate_1h, forecast: s.forecast, eta: s.eta, flags: s.flags || [], limits: s.limits, kind: s.kind, design: s.design};
  }
  var CHEM_CODES = ['CHEM_DEPLETION', 'CHEM_OVERCONSUMPTION', 'CHEM_DOSING_FAILURE'];

  function model() {
    var defs = unitDefs();
    var m = {order: [], units: {}};
    defs.forEach(function (d) {
      var u = {def: d, direct: resolveTags(d.tags, d), indirect: resolveTags(d.indirect, d), sev: 'normal', base: 'normal', hasData: false, etaSoon: false, findings: [], watch: []};
      m.units[d.id] = u; m.order.push(d.id);
    });
    // 1) 계측 기반 상태
    m.order.forEach(function (id) {
      var u = m.units[id], tags = u.direct.length ? u.direct : u.indirect, worst = 'normal', has = false, soon = false;
      tags.forEach(function (t) {
        var x = LV(t); if (!x) return;
        if (x.value != null) { has = true; worst = worse(worst, x.status || 'unknown'); }
        if (x.eta && x.eta.minutes != null && !x.eta.passed && x.eta.minutes <= 60) soon = true;
      });
      if (soon && worst === 'normal') worst = 'warning';
      // 직접 계측이 없는 설비는 인접 계측 상태를 최대 '주의'까지만 반영 (과도한 확산 방지)
      if (!u.direct.length && (worst === 'warning' || worst === 'danger')) worst = 'caution';
      u.base = worst; u.hasData = has; u.etaSoon = soon;
    });
    // 약품 최저 잔량 설비
    var chemLow = null, chemLowPct = 999;
    m.order.forEach(function (id) {
      var u = m.units[id], d = u.def;
      if (d.kind !== 'chem') return;
      var tx = LV(u.direct[0]);
      if (tx && tx.value != null && tx.value < chemLowPct) { chemLowPct = tx.value; chemLow = id; }
    });
    // 2) 이상 진단(13종 시나리오) 반영
    function applies(f, u) {
      var d = u.def;
      if (f.tank) return f.tank === d.id || f.tank === d.tank;
      if (f.code === 'INSTRUMENT_COMMS_FAULT') return false;
      if (CHEM_CODES.indexOf(f.code) >= 0) {
        if (d.kind !== 'chem' || (d.scn || []).indexOf(f.code) < 0) return false;
        var st = u.base !== 'normal' && u.base !== 'unknown';
        return st || d.id === chemLow;
      }
      return !!(d.scn && d.scn.indexOf(f.code) >= 0);
    }
    var _replayOn = (typeof IDT_REPLAY !== 'undefined' && IDT_REPLAY.on);
    if (!_replayOn) {
      (A.findings || []).forEach(function (f) {
        m.order.forEach(function (id) { if (applies(f, m.units[id])) m.units[id].findings.push(f); });
      });
      (A.watch || []).forEach(function (f) {
        m.order.forEach(function (id) { if (applies(f, m.units[id])) m.units[id].watch.push(f); });
      });
    }
    m.order.forEach(function (id) {
      var u = m.units[id], st = u.base;
      u.findings.forEach(function (f) { st = worse(st, f.level); });
      u.watch.forEach(function (f) { st = worse(st, f.level); });
      if (!u.hasData && !u.findings.length && !u.watch.length) st = 'unknown';
      /* HMI 1단계 — EWMA(α 0.3, ±1.96σ) 모듈 결과: 설비별 'over'(관리한계 초과) / 'near'(접근) */
      var elv = (X.ewma && X.ewma[id]) ? X.ewma[id] : '';
      u.ewma = (elv === 'over' || elv === 'near') ? elv : '';
      u.sev = st;
      u.blink = (st === 'warning' || st === 'danger' || u.etaSoon);
    });
    return m;
  }
  function unitsForFinding(f, m) {
    var out = [];
    m.order.forEach(function (id) {
      var u = m.units[id];
      if (u.findings.indexOf(f) >= 0 || u.watch.indexOf(f) >= 0) out.push(id);
    });
    return out;
  }

  /* ------------------------------------------------------------ 3D 기하 유틸 */
  function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rgbStr(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')'; }
  function mulRGB(c, k) { return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)]; }
  function mixRGB(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  function pushFace(sc, pts, rgb, alpha, uid, kind, ref, mat, opt) {
    opt = opt || {};
    var n = pts.length, i;
    var pv = pts, nv = opt.normals || null, nx, ny, nz;
    if (nv && nv.length === n) {
      nx = 0; ny = 0; nz = 0;
      for (i = 0; i < n; i++) { nx += nv[i][0]; ny += nv[i][1]; nz += nv[i][2]; }
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
      // 권선(winding)을 법선 방향과 일치시켜 WebGL 백페이스 컬링이 안전하도록 보정
      var cwx = (pts[1][1] - pts[0][1]) * (pts[2][2] - pts[0][2]) - (pts[1][2] - pts[0][2]) * (pts[2][1] - pts[0][1]);
      var cwy = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
      var cwz = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[0][0]);
      if (cwx * nx + cwy * ny + cwz * nz < 0) {
        var rp0 = [], rn0 = [];
        for (i = n - 1; i >= 0; i--) { rp0.push(pts[i]); rn0.push(nv[i]); }
        pts = rp0; nv = rn0;
      }
    } else {
      var ax = pts[1][0] - pts[0][0], ay = pts[1][1] - pts[0][1], az = pts[1][2] - pts[0][2];
      var bx = pts[2][0] - pts[0][0], by = pts[2][1] - pts[0][1], bz = pts[2][2] - pts[0][2];
      nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
    }
    if (ref) {
      var cx = 0, cy = 0, cz = 0;
      for (i = 0; i < n; i++) { cx += pts[i][0]; cy += pts[i][1]; cz += pts[i][2]; }
      cx /= n; cy /= n; cz /= n;
      if (nx * (cx - ref[0]) + ny * (cy - ref[1]) + nz * (cz - ref[2]) < 0) {
        var rp = [], rn = nv ? [] : null;
        for (i = n - 1; i >= 0; i--) { rp.push(pts[i]); if (nv) rn.push([-nv[i][0], -nv[i][1], -nv[i][2]]); }
        pv = rp; nv = rn; nx = -nx; ny = -ny; nz = -nz;
      }
    }
    var ccx = 0, ccy = 0, ccz = 0;
    for (i = 0; i < pv.length; i++) { ccx += pv[i][0]; ccy += pv[i][1]; ccz += pv[i][2]; }
    ccx /= pv.length; ccy /= pv.length; ccz /= pv.length;
    sc.faces.push({pts: pv, ns: nv, n: [nx, ny, nz], rgb: rgb, a: alpha, uid: uid, k: kind || 'wall',
      mat: mat == null ? 0 : mat, p: opt.param == null ? 0 : opt.param, uvs: opt.uvs || null,
      cx: ccx, cy: ccy, cz: ccz});
  }
  function pushFlat(sc, pts, rgb, alpha, uid, kind, mat, opt) {
    opt = opt || {};
    var ref = opt.ref || [pts[0][0], pts[0][1] - 1, pts[0][2]];
    pushFace(sc, pts, rgb, alpha, uid, kind || 'top', ref, mat, opt);
  }
  function pushDecal(sc, x, z, hw, hd, y, rgb, alpha, uid, mat, param) {
    var pts = [[x - hw, y, z - hd], [x + hw, y, z - hd], [x + hw, y, z + hd], [x - hw, y, z + hd]];
    pushFace(sc, pts, rgb, alpha, uid, 'decal', [x, y - 1, z], mat, {param: param || 0, uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]});
  }
  function addBox(sc, x0, x1, y0, y1, z0, z1, rgb, alpha, uid, opt) {
    opt = opt || {};
    var mat = opt.mat == null ? M_CONC : opt.mat;
    var topM = opt.topMat == null ? mat : opt.topMat;
    var mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    var topC = opt.top || rgb;
    if (!opt.noTop) pushFace(sc, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], topC, alpha, uid, opt.topKind || 'top', mid, topM, {param: opt.topParam});
    pushFace(sc, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], rgb, alpha, uid, 'wall', mid, mat);
    pushFace(sc, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], rgb, alpha, uid, 'wall', mid, mat);
    pushFace(sc, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], rgb, alpha, uid, 'wall', mid, mat);
    pushFace(sc, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], rgb, alpha, uid, 'wall', mid, mat);
  }
  function addCyl(sc, cx, cz, r, y0, y1, seg, rgb, alpha, uid, opt) {
    opt = opt || {};
    var mat = opt.mat == null ? M_CONC : opt.mat;
    var mid = [cx, (y0 + y1) / 2, cz];
    var ring = [], i;
    for (i = 0; i < seg; i++) { var a = i / seg * Math.PI * 2; ring.push([cx + r * Math.cos(a), cz + r * Math.sin(a), a]); }
    for (i = 0; i < seg; i++) {
      var p0 = ring[i], p1 = ring[(i + 1) % seg];
      var n0 = [Math.cos(p0[2]), 0, Math.sin(p0[2])], n1 = [Math.cos(p1[2]), 0, Math.sin(p1[2])];
      var pp = [[p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [p1[0], y0, p1[1]]];
      var en0 = opt.inward ? [-n0[0], 0, -n0[2]] : n0, en1 = opt.inward ? [-n1[0], 0, -n1[2]] : n1;
      pushFace(sc, pp, rgb, alpha, uid, opt.kind || 'wall', opt.inward ? null : mid, mat,
        {normals: [en0, en0, en1, en1]});
    }
    if (!opt.noTop) {
      var top = [];
      for (i = 0; i < seg; i++) top.push([ring[i][0], y1, ring[i][1]]);
      pushFace(sc, top, opt.top || rgb, opt.topA == null ? alpha : opt.topA, uid, 'top', [cx, y1 - 1, cz],
        opt.topMat == null ? mat : opt.topMat, {param: opt.topParam});
    }
    if (opt.bottom) {
      var bot = [];
      for (i = 0; i < seg; i++) bot.push([ring[i][0], y0, ring[i][1]]);
      pushFace(sc, bot, rgb, alpha, uid, 'top', [cx, y0 + 1, cz], mat);
    }
  }
  function addCylAxis(sc, p0, p1, r, seg, rgb, alpha, uid, mat, opt) {
    opt = opt || {};
    var dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    var L = Math.sqrt(dx * dx + dy * dy + dz * dz); if (L < 1e-4) return;
    dx /= L; dy /= L; dz /= L;
    var up = Math.abs(dy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    var ux = dy * up[2] - dz * up[1], uy = dz * up[0] - dx * up[2], uz = dx * up[1] - dy * up[0];
    var ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    var vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    var mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2], i;
    var ringA = [], ringB = [], norms = [];
    for (i = 0; i <= seg; i++) {
      var a = i / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      var nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      ringA.push([p0[0] + nx * r, p0[1] + ny * r, p0[2] + nz * r]);
      ringB.push([p1[0] + nx * r, p1[1] + ny * r, p1[2] + nz * r]);
      norms.push([nx, ny, nz]);
    }
    for (i = 0; i < seg; i++) {
      pushFace(sc, [ringA[i], ringB[i], ringB[i + 1], ringA[i + 1]], rgb, alpha, uid, opt.kind || 'pipe', mid, mat,
        {normals: [norms[i], norms[i], norms[i + 1], norms[i + 1]]});
    }
    if (opt.caps) {
      var cA = [], cB = [];
      for (i = 0; i < seg; i++) { cA.push(ringA[i]); cB.push(ringB[i]); }
      pushFace(sc, cA, rgb, alpha, uid, 'pipe', [mid[0] + dx * L * 2, mid[1] + dy * L * 2, mid[2] + dz * L * 2], mat);
      pushFace(sc, cB, rgb, alpha, uid, 'pipe', [mid[0] - dx * L * 2, mid[1] - dy * L * 2, mid[2] - dz * L * 2], mat);
    }
  }
  function addSphere(sc, cx, cy, cz, rx, ry, rz, segA, segB, rgb, alpha, uid, mat, opt) {
    opt = opt || {};
    var mid = [cx, cy, cz], i, k;
    var rings = [];
    for (k = 0; k <= segB; k++) {
      var ph = -Math.PI / 2 + Math.PI * k / segB;
      var y = Math.sin(ph), rr = Math.cos(ph), ring = [];
      for (i = 0; i < segA; i++) {
        var a = i / segA * Math.PI * 2, nx = rr * Math.cos(a), nz = rr * Math.sin(a), ny = y;
        ring.push({p: [cx + nx * rx, cy + ny * ry, cz + nz * rz], n: [nx, ny, nz]});
      }
      rings.push(ring);
    }
    for (k = 0; k < segB; k++) {
      for (i = 0; i < segA; i++) {
        var i2 = (i + 1) % segA;
        var A0 = rings[k][i], B0 = rings[k][i2], C0 = rings[k + 1][i2], D0 = rings[k + 1][i];
        if (k === 0) {
          pushFace(sc, [A0.p, C0.p, D0.p], rgb, alpha, uid, opt.kind || 'detail', mid, mat, {normals: [A0.n, C0.n, D0.n]});
        } else if (k === segB - 1) {
          pushFace(sc, [A0.p, B0.p, D0.p], rgb, alpha, uid, opt.kind || 'detail', mid, mat, {normals: [A0.n, B0.n, D0.n]});
        } else {
          pushFace(sc, [A0.p, B0.p, C0.p, D0.p], rgb, alpha, uid, opt.kind || 'detail', mid, mat, {normals: [A0.n, B0.n, C0.n, D0.n]});
        }
      }
    }
  }
  function addAnnulus(sc, cx, cz, rOut, rIn, y, rgb, alpha, uid, seg, mat, opt) {
    opt = opt || {};
    for (var i = 0; i < seg; i++) {
      var a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      var o0 = [cx + rOut * Math.cos(a0), y, cz + rOut * Math.sin(a0)], o1 = [cx + rOut * Math.cos(a1), y, cz + rOut * Math.sin(a1)];
      var i0 = [cx + rIn * Math.cos(a0), y, cz + rIn * Math.sin(a0)], i1 = [cx + rIn * Math.cos(a1), y, cz + rIn * Math.sin(a1)];
      pushFace(sc, [o0, o1, i1, i0], rgb, alpha, uid, opt.kind || 'top', [cx, y - 1, cz], mat, {param: opt.param});
    }
  }
  function addFlange(sc, p, q, rad, rgb, uid, mat) {
    var dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= L; dy /= L; dz /= L;
    var f = 0.13, a = [p[0] - dx * f, p[1] - dy * f, p[2] - dz * f], b = [p[0] + dx * f, p[1] + dy * f, p[2] + dz * f];
    addCylAxis(sc, a, b, rad * 1.55, 8, mulRGB(rgb, 1.16), 1, uid, mat, {caps: true});
  }
  function addPipe(sc, pts, rad, rgb, alpha, uid, opt) {
    opt = opt || {};
    var mat = opt.mat == null ? M_METAL : opt.mat, i;
    for (i = 0; i < pts.length - 1; i++) addCylAxis(sc, pts[i], pts[i + 1], rad, opt.seg || 8, rgb, alpha, uid, mat, {});
    for (i = 1; i < pts.length - 1; i++) addSphere(sc, pts[i][0], pts[i][1], pts[i][2], rad * 1.22, rad * 1.22, rad * 1.22, 8, 5, mulRGB(rgb, 1.08), alpha, uid, mat, {kind: 'pipe'});
    if (opt.flange !== false) {
      addFlange(sc, pts[0], pts[1], rad, rgb, uid, mat);
      addFlange(sc, pts[pts.length - 1], pts[pts.length - 2], rad, rgb, uid, mat);
      /* [v2.9] 긴 배관 중간 플랜지(약 2.4m 간격) */
      for (i = 0; i < pts.length - 1; i++) {
        var pa = pts[i], pb = pts[i + 1];
        var sl = Math.sqrt(Math.pow(pb[0] - pa[0], 2) + Math.pow(pb[1] - pa[1], 2) + Math.pow(pb[2] - pa[2], 2));
        if (sl > 3.2) {
          var mf = [pa[0] + (pb[0] - pa[0]) * 0.5, pa[1] + (pb[1] - pa[1]) * 0.5, pa[2] + (pb[2] - pa[2]) * 0.5];
          addFlange(sc, mf, pb, rad, rgb, uid, mat);
        }
      }
    }
  }
  function addValve(sc, x, y, z, wheelRgb, uid, pal) {
    var s = 0.28;
    /* [v2.9] 밸브 본체(게이트 밸브)·본네트 보닛·양측 플랜지 */
    addFlange(sc, [x - 0.62, y, z], [x - 0.3, y, z], 0.19, pal.metal, uid, M_METAL);
    addFlange(sc, [x + 0.62, y, z], [x + 0.3, y, z], 0.19, pal.metal, uid, M_METAL);
    addBox(sc, x - 0.3, x + 0.3, y - 0.24, y + 0.24, z - 0.24, z + 0.24, pal.metal, 1, uid, {mat: M_METAL, top: pal.metalDark, topMat: M_METAL});
    addBox(sc, x - 0.14, x + 0.14, y + 0.24, y + 0.52, z - 0.14, z + 0.14, pal.metalDark, 1, uid, {mat: M_METAL});
    addBox(sc, x - s, x + s, y - s * 0.75, y + s * 0.75, z - s, z + s, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metal});
    addCyl(sc, x, z, 0.055, y + s * 0.75, y + s * 0.75 + 0.42, 6, pal.metal, 1, uid, {mat: M_METAL, noTop: true});
    addCyl(sc, x, z, 0.28, y + s * 0.75 + 0.42, y + s * 0.75 + 0.47, 12, wheelRgb, 1, uid, {mat: M_METAL, top: wheelRgb});
  }
  function addRail(sc, x, z, len, yBase, pal, uid, alongX, h, opt) {
    opt = opt || {};
    h = h || 0.72;
    var t = 0.045, mat = M_METAL, col = opt.col || pal.metal;
    var n = Math.max(2, Math.round(len / 0.95) + 1), i;
    if (alongX) {
      addBox(sc, x, x + len, yBase + h - t, yBase + h, z - t / 2, z + t / 2, col, 1, uid, {mat: mat});
      addBox(sc, x, x + len, yBase + h * 0.5, yBase + h * 0.5 + t, z - t / 2, z + t / 2, col, 1, uid, {mat: mat});
      for (i = 0; i < n; i++) { var px = x + len * i / (n - 1); addBox(sc, px - t, px + t, yBase, yBase + h, z - t, z + t, col, 1, uid, {mat: mat}); }
    } else {
      addBox(sc, x - t / 2, x + t / 2, yBase + h - t, yBase + h, z, z + len, col, 1, uid, {mat: mat});
      addBox(sc, x - t / 2, x + t / 2, yBase + h * 0.5, yBase + h * 0.5 + t, z, z + len, col, 1, uid, {mat: mat});
      for (i = 0; i < n; i++) { var pz = z + len * i / (n - 1); addBox(sc, x - t, x + t, yBase, yBase + h, pz - t, pz + t, col, 1, uid, {mat: mat}); }
    }
  }
  function addCatwalk(sc, cx, cz, len, wid, y, alongX, uid, pal) {
    var t = 0.07, x0, x1, z0, z1;
    if (alongX) { x0 = cx - len / 2; x1 = cx + len / 2; z0 = cz - wid / 2; z1 = cz + wid / 2; }
    else { x0 = cx - wid / 2; x1 = cx + wid / 2; z0 = cz - len / 2; z1 = cz + len / 2; }
    addBox(sc, x0, x1, y, y + t, z0, z1, pal.deck, 1, uid, {mat: M_METAL, top: mulRGB(pal.deck, 1.16)});
    if (alongX) {
      addRail(sc, x0, z0 + 0.03, len, y + t, pal, uid, true, 0.72);
      addRail(sc, x0, z1 - 0.03, len, y + t, pal, uid, true, 0.72);
      addBox(sc, x0 + 0.15, x0 + 0.27, y - 0.26, y, z0 + 0.08, z1 - 0.08, pal.metalDark, 1, uid, {mat: M_METAL});
      addBox(sc, x1 - 0.27, x1 - 0.15, y - 0.26, y, z0 + 0.08, z1 - 0.08, pal.metalDark, 1, uid, {mat: M_METAL});
    } else {
      addRail(sc, x0 + 0.03, z0, len, y + t, pal, uid, false, 0.72);
      addRail(sc, x1 - 0.03, z0, len, y + t, pal, uid, false, 0.72);
      addBox(sc, x0 + 0.08, x1 - 0.08, y - 0.26, y, z0 + 0.15, z0 + 0.27, pal.metalDark, 1, uid, {mat: M_METAL});
      addBox(sc, x0 + 0.08, x1 - 0.08, y - 0.26, y, z1 - 0.27, z1 - 0.15, pal.metalDark, 1, uid, {mat: M_METAL});
    }
  }
  function addLadder(sc, x, zFace, y0, yTop, uid, pal) {
    var col = pal.metal, t = 0.035;
    addBox(sc, x - 0.22, x - 0.22 + t, y0, yTop, zFace, zFace + t, col, 1, uid, {mat: M_METAL});
    addBox(sc, x + 0.22 - t, x + 0.22, y0, yTop, zFace, zFace + t, col, 1, uid, {mat: M_METAL});
    var n = Math.max(2, Math.round((yTop - y0) / 0.4)), i;
    for (i = 1; i < n; i++) { var yy = y0 + (yTop - y0) * i / n; addBox(sc, x - 0.22, x + 0.22, yy - 0.02, yy + 0.02, zFace, zFace + t, col, 1, uid, {mat: M_METAL}); }
  }
  function addSensorBox(sc, d, pal, uid, sc0) {
    var bx = d.x - d.w / 2 + 0.62, bz = d.z - d.d / 2 + 0.2;
    addBox(sc, bx - 0.16, bx + 0.16, d.h + 0.14, d.h + 0.48, bz - 0.12, bz + 0.12, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metal});
    addBox(sc, bx - 0.05, bx + 0.05, d.h + 0.48, d.h + 0.62, bz - 0.05, bz + 0.05, sc0, 1, uid, {mat: M_EMIS, noTop: false, topKind: 'emissive'});
  }
  function addMixer(sc, d, uid, pal, waterY) {
    var cx = d.x, cz = d.z, h = d.h, i;
    addBox(sc, cx - 0.62, cx + 0.62, h, h + 0.12, cz - 0.62, cz + 0.62, pal.metalDark, 1, uid, {mat: M_METAL});
    addBox(sc, cx - 0.36, cx + 0.36, h + 0.12, h + 0.62, cz - 0.36, cz + 0.36, pal.metal, 1, uid, {mat: M_METAL, top: mulRGB(pal.metal, 1.14)});
    addCyl(sc, cx, cz, 0.27, h + 0.62, h + 1.10, 12, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metal, topMat: M_METAL});
    for (i = 0; i < 3; i++) { var yy = h + 0.74 + i * 0.12; addCyl(sc, cx, cz, 0.30, yy, yy + 0.045, 12, pal.metal, 1, uid, {mat: M_METAL, noTop: true}); }
    addCyl(sc, cx, cz, 0.10, h + 1.10, h + 1.22, 8, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metalDark});
    addCyl(sc, cx, cz, 0.055, waterY, h + 0.12, 8, pal.metal, 1, uid, {mat: M_METAL, noTop: true});
    addCyl(sc, cx, cz, 0.14, h + 0.13, h + 0.18, 10, pal.metal, 1, uid, {mat: M_METAL, noTop: true});
    /* [v2.9] 교반기 임펠러(허브+3엽×2단)·모터 냉각핀·커플링·브리지 빔 */
    [Math.min(waterY - 0.45, 0.95), Math.min(waterY - 0.18, 1.55)].forEach(function (yy) {
      if (yy <= 0.3) return;
      addBox(sc, cx - 0.5, cx + 0.5, yy - 0.045, yy + 0.045, cz - 0.11, cz + 0.11, pal.metal, 1, uid, {mat: M_METAL, top: mulRGB(pal.metal, 1.12)});
      addBox(sc, cx - 0.11, cx + 0.11, yy - 0.045, yy + 0.045, cz - 0.5, cz + 0.5, pal.metal, 1, uid, {mat: M_METAL, top: mulRGB(pal.metal, 1.12)});
      addCyl(sc, cx, cz, 0.16, yy - 0.07, yy + 0.07, 10, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metalDark});
    });
    for (i = 0; i < 4; i++) { var fy2 = h + 0.74 + i * 0.09; addCyl(sc, cx, cz, 0.335, fy2, fy2 + 0.035, 14, pal.metalDark, 1, uid, {mat: M_METAL, noTop: true}); }
    addBox(sc, cx - 0.9, cx + 0.9, h + 0.06, h + 0.17, cz - 0.2, cz + 0.2, pal.metalDark, 1, uid, {mat: M_METAL, top: pal.metal});
  }

  /* ------------------------------------------------------------ 설비별 모델 */
  function addBoxUnit(sc, m, u, d, pal, lvl, sc0) {
    var id = d.id;
    var x0 = d.x - d.w / 2, x1 = d.x + d.w / 2, z0 = d.z - d.d / 2, z1 = d.z + d.d / 2, h = d.h;
    var isFilter = d.kind === 'filter', isGate = d.kind === 'gate';
    var isInlet = d.kind === 'inlet', isOutlet = d.kind === 'outlet';
    var isSludge = d.kind === 'sludge', isReact = d.kind === 'react';

    // 기초 플린스
    addBox(sc, x0 - 0.12, x1 + 0.12, 0, 0.2, z0 - 0.12, z1 + 0.12, pal.concreteDark, 1, id, {mat: M_CONC, top: pal.concreteMid, topMat: M_CONC});
    // 본체 벽 (상단 개방)
    addBox(sc, x0, x1, 0.2, h, z0, z1, pal.tank, 1, id, {mat: M_CONC, noTop: true});
    // 모서리 기둥(필라스터)
    addBox(sc, x0 - 0.06, x0 + 0.18, 0.2, h, z0 - 0.06, z0 + 0.18, pal.concreteMid, 1, id, {mat: M_CONC});
    addBox(sc, x1 - 0.18, x1 + 0.06, 0.2, h, z0 - 0.06, z0 + 0.18, pal.concreteMid, 1, id, {mat: M_CONC});
    addBox(sc, x0 - 0.06, x0 + 0.18, 0.2, h, z1 - 0.18, z1 + 0.06, pal.concreteMid, 1, id, {mat: M_CONC});
    addBox(sc, x1 - 0.18, x1 + 0.06, 0.2, h, z1 - 0.18, z1 + 0.06, pal.concreteMid, 1, id, {mat: M_CONC});
    // 상단 림 (베벨 캡)
    addBox(sc, x0 - 0.05, x1 + 0.05, h, h + 0.14, z1 - 0.26, z1 + 0.05, pal.tankTop, 1, id, {mat: M_CONC, top: mulRGB(pal.tankTop, 1.06)});
    addBox(sc, x0 - 0.05, x1 + 0.05, h, h + 0.14, z0 - 0.05, z0 + 0.26, pal.tankTop, 1, id, {mat: M_CONC});
    addBox(sc, x0 - 0.05, x0 + 0.26, h, h + 0.14, z0 + 0.26, z1 - 0.26, pal.tankTop, 1, id, {mat: M_CONC});
    addBox(sc, x1 - 0.26, x1 + 0.05, h, h + 0.14, z0 + 0.26, z1 - 0.26, pal.tankTop, 1, id, {mat: M_CONC});
    // 상태 LED 스트립 (발광)
    var ly0 = h + 0.145, ly1 = h + 0.18, lw = 0.07;
    addBox(sc, x0 + 0.26, x1 - 0.26, ly0, ly1, z1 - 0.24, z1 - 0.24 + lw, sc0, 1, id, {mat: M_EMIS});
    addBox(sc, x0 + 0.26, x1 - 0.26, ly0, ly1, z0 + 0.24 - lw, z0 + 0.24, sc0, 1, id, {mat: M_EMIS});
    addBox(sc, x0 + 0.24, x0 + 0.24 + lw, ly0, ly1, z0 + 0.26, z1 - 0.26, sc0, 1, id, {mat: M_EMIS});
    addBox(sc, x1 - 0.24 - lw, x1 - 0.24, ly0, ly1, z0 + 0.26, z1 - 0.26, sc0, 1, id, {mat: M_EMIS});

    // 내부 수면 높이
    var inset = 0.26, waterY;
    if (isFilter) waterY = h * 0.66;
    else if (lvl != null) waterY = 0.26 + (h - 0.68) * clampN(lvl / 100, 0, 1);
    else waterY = h * 0.56;

    // 내벽 (안쪽 면)
    var iy0 = waterY, iy1 = h - 0.01;
    var xi0 = x0 + inset, xi1 = x1 - inset, zi0 = z0 + inset, zi1 = z1 - inset;
    pushFace(sc, [[xi0, iy0, zi0], [xi1, iy0, zi0], [xi1, iy1, zi0], [xi0, iy1, zi0]], pal.tankIn, 1, id, 'wall', null, M_CONC, {normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]]});
    pushFace(sc, [[xi1, iy0, zi1], [xi0, iy0, zi1], [xi0, iy1, zi1], [xi1, iy1, zi1]], pal.tankIn, 1, id, 'wall', null, M_CONC, {normals: [[0, 0, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1]]});
    pushFace(sc, [[xi0, iy0, zi1], [xi0, iy0, zi0], [xi0, iy1, zi0], [xi0, iy1, zi1]], pal.tankIn, 1, id, 'wall', null, M_CONC, {normals: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]]});
    pushFace(sc, [[xi1, iy0, zi0], [xi1, iy0, zi1], [xi1, iy1, zi1], [xi1, iy1, zi0]], pal.tankIn, 1, id, 'wall', null, M_CONC, {normals: [[-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0]]});

    // 여과재 층
    if (isFilter) {
      var bedCol = d.id === 'C-1401' ? pal.sand : pal.carbon;
      var bedTop = waterY - 0.07;
      addBox(sc, xi0 + 0.02, xi1 - 0.02, 0.3, bedTop, zi0 + 0.02, zi1 - 0.02, bedCol, 1, id, {mat: M_CONC, top: mulRGB(bedCol, 1.12)});
    }
    // 수면
    var wcol = isSludge ? pal.sludgeLiq : (lvl != null ? pal.waterTop : pal.water);
    var wA = lvl != null ? 0.88 : 0.66;
    var wParam = d.aer ? 2 : (d.mix ? 1 : 0.3);
    pushFlat(sc, [[xi0, waterY, zi0], [xi1, waterY, zi0], [xi1, waterY, zi1], [xi0, waterY, zi1]], wcol, wA, id, 'water', M_WATER,
      {param: wParam, ref: [d.x, waterY - 1, d.z]});
    sc.glints.push({x: d.x, z: d.z, w: d.w - 1.5, d: d.d - 1.5, y: waterY + 0.035, n: 3, seed: (id.charCodeAt(id.length - 1) * 13 + 5) % 97});

    // 종류별 디테일
    if (isInlet) {
      for (var b = 0; b < 5; b++) { var bz = z0 + 0.55 + b * (d.d - 1.1) / 4; addBox(sc, x0 + 0.35, x0 + 0.43, 0.4, h - 0.2, bz - 0.04, bz + 0.04, pal.metal, 1, id, {mat: M_METAL}); }
      addBox(sc, x0 + 0.75, x0 + 1.5, 0.2, 0.85, d.z - 0.42, d.z + 0.42, pal.metal, 1, id, {mat: M_METAL, top: mulRGB(pal.metal, 1.1)});
      addCylAxis(sc, [x0 + 1.5, 0.62, d.z], [x0 + 2.05, 0.62, d.z], 0.24, 10, pal.metalDark, 1, id, M_METAL, {caps: true});
    }
    if (isOutlet) {
      for (var q = 0; q < 2; q++) {
        var px0 = x0 + 0.55 + q * 0.95;
        addBox(sc, px0, px0 + 0.7, 0.2, 0.95, z1, z1 + 0.62, pal.metal, 1, id, {mat: M_METAL, top: mulRGB(pal.metal, 1.08)});
        addCyl(sc, px0 + 0.35, z1 + 0.3, 0.2, 0.95, 1.25, 10, pal.metalDark, 1, id, {mat: M_METAL, top: sc0});
        addCyl(sc, px0 + 0.35, z1 + 0.3, 0.075, 1.25, 1.95, 8, pal.pipe, 1, id, {mat: M_METAL, top: pal.metalDark});
      }
    }
    if (isGate) {
      addBox(sc, x0 + 0.2, x1 - 0.2, 0.2, h * 0.78, d.z - 0.05, d.z + 0.05, pal.metal, 1, id, {mat: M_METAL, top: mulRGB(pal.metal, 1.1)});
      addCyl(sc, d.x, d.z, 0.09, h * 0.78, h + 0.45, 8, pal.metalDark, 1, id, {mat: M_METAL, top: pal.metalDark});
      addCyl(sc, d.x, d.z, 0.34, h + 0.45, h + 0.52, 12, sc0, 1, id, {mat: M_METAL, top: sc0});
      addBox(sc, x0 + 0.12, x0 + 0.26, 0.2, h + 0.2, d.z - 0.22, d.z + 0.22, pal.concreteMid, 1, id, {mat: M_CONC});
      addBox(sc, x1 - 0.26, x1 - 0.12, 0.2, h + 0.2, d.z - 0.22, d.z + 0.22, pal.concreteMid, 1, id, {mat: M_CONC});
    }
    if (d.mix) addMixer(sc, d, id, pal, waterY);
    if (d.aer) sc.bubbles.push({x: d.x, z: d.z, w: d.w - 1.25, d: d.d - 1.25, y0: 0.42, waterY: waterY, n: 26, seed: (id.charCodeAt(id.length - 1) * 7) % 97, uid: id, rate: sc._bubbleRate || 1});
    // 캣워크 · 난간 · 사다리
    var cwX, cwLen, alongX = false;
    if (isReact) {
      cwX = d.x - 0.92; cwLen = d.d + 0.55;
      addCatwalk(sc, cwX, d.z, cwLen, 0.52, h + 0.16, false, id, pal);
      addLadder(sc, cwX, z1 + 0.07, 0.2, h + 0.24, id, pal);
      addRail(sc, x1 - 0.14, z0 + 0.1, d.d - 0.2, h + 0.16, pal, id, false, 0.72);
    } else if (d.major && (d.kind === 'tank' || d.kind === 'outlet' || d.kind === 'sludge')) {
      cwX = d.mix ? d.x + d.w * 0.31 : d.x + d.w * 0.2; cwLen = d.d + 0.4;
      addCatwalk(sc, cwX, d.z, cwLen, 0.5, h + 0.16, false, id, pal);
      addLadder(sc, cwX, z1 + 0.07, 0.2, h + 0.24, id, pal);
    } else if (isInlet) {
      addRail(sc, x0 + 0.1, z0 + 0.1, d.w - 0.2, h + 0.16, pal, id, true, 0.7);
      addRail(sc, x0 + 0.1, z1 - 0.1, d.w - 0.2, h + 0.16, pal, id, true, 0.7);
    }
    if (!isGate) addSensorBox(sc, d, pal, id, sc0);
  }

  function addBlower(sc, u, d, pal, sc0) {
    var id = d.id, x0 = d.x - d.w / 2, x1 = d.x + d.w / 2, z0 = d.z - d.d / 2, z1 = d.z + d.d / 2, h = d.h;
    addBox(sc, x0, x1, 0, 0.22, z0, z1, pal.concreteDark, 1, id, {mat: M_CONC, top: pal.concreteMid, topMat: M_CONC});
    var n = 2, gap = 0.34, wmod = (d.w - gap * (n - 1) - 0.3) / n;
    for (var i = 0; i < n; i++) {
      var mx0 = x0 + 0.15 + i * (wmod + gap), mx1 = mx0 + wmod;
      addBox(sc, mx0, mx1, 0.22, 0.42, z0 + 0.2, z1 - 0.2, pal.metalDark, 1, id, {mat: M_METAL});
      var cxc = mx1 - 0.66;
      addCyl(sc, cxc, d.z + 0.1, 0.56, 0.42, 1.36, 16, pal.metal, 1, id, {mat: M_METAL, top: pal.metalDark, topMat: M_METAL});
      addCylAxis(sc, [mx0 + 0.12, 0.85, d.z + 0.1], [mx0 + 0.85, 0.85, d.z + 0.1], 0.28, 10, pal.metal, 1, id, M_METAL, {caps: true});
      addBox(sc, mx0 + 0.85, cxc - 0.45, 0.55, 1.15, d.z - 0.05, d.z + 0.25, pal.metalDark, 1, id, {mat: M_METAL});
      addCyl(sc, cxc, d.z + 0.1, 0.11, 1.36, h, 8, pal.air, 1, id, {mat: M_METAL, top: pal.air});
      addCylAxis(sc, [cxc, 1.0, d.z + 0.1 - 0.5], [cxc, 1.0, d.z + 0.1 - 0.95], 0.2, 8, pal.metalDark, 1, id, M_METAL, {caps: true});
      sc.spinners.push({type: 'fan', x: cxc, z: d.z + 0.1, y: 1.4, r: 0.42, speed: 9.5, w: 0.16, col: pal.dark, uid: id});
      /* [v2.9] 송풍기 케이싱(링·전면 커버)·흡입 실렌서·토출 노즐 */
      addCyl(sc, cxc, d.z + 0.1, 0.63, 0.42, 1.34, 18, pal.metalDark, 0.55, id, {mat: M_GLASS, noTop: true});
      addCylAxis(sc, [cxc, 1.0, d.z + 0.1 - 0.55], [cxc, 1.0, d.z + 0.1 - 1.05], 0.27, 12, pal.metal, 1, id, M_METAL, {caps: true});
      addCyl(sc, cxc, d.z + 0.1, 0.24, 0.42, 0.48, 12, pal.metal, 1, id, {mat: M_METAL, top: pal.metalDark});
    }
    /* 공통 토출 매니폴드 덕트 (두 송풍기 상부 → 공기 라인 z=-7.05 연결) */
    addCylAxis(sc, [x0 + 0.36, h + 0.28, d.z + 0.1], [x1 - 0.36, h + 0.28, d.z + 0.1], 0.2, 12, pal.metal, 1, id, M_METAL, {caps: true});
    addCylAxis(sc, [d.x, h + 0.28, d.z + 0.1], [d.x, h + 0.6, d.z + 0.1], 0.2, 12, pal.metal, 1, id, M_METAL, {caps: true});
    addBox(sc, x0 + 0.1, x1 - 0.1, h - 0.04, h + 0.04, z1 - 0.16, z1 - 0.08, sc0, 1, id, {mat: M_EMIS});
  }

  function addDehyd(sc, u, d, pal, sc0) {
    var id = d.id, x0 = d.x - d.w / 2, x1 = d.x + d.w / 2, z0 = d.z - d.d / 2, z1 = d.z + d.d / 2, h = d.h;
    addBox(sc, x0, x1, 0, 0.2, z0, z1, pal.concreteDark, 1, id, {mat: M_CONC, top: pal.concreteMid, topMat: M_CONC});
    var legs = [[x0 + 0.32, z0 + 0.32], [x1 - 0.32, z0 + 0.32], [x0 + 0.32, z1 - 0.32], [x1 - 0.32, z1 - 0.32]];
    legs.forEach(function (c) { addBox(sc, c[0] - 0.1, c[0] + 0.1, 0.2, 0.62, c[1] - 0.1, c[1] + 0.1, pal.metalDark, 1, id, {mat: M_METAL}); });
    for (var s = 0; s < 2; s++) {
      var zz = s ? z1 - 0.2 : z0 + 0.2;
      addBox(sc, x0 + 0.25, x1 - 0.55, h - 0.5, h - 0.36, zz - 0.07, zz + 0.07, pal.metalDark, 1, id, {mat: M_METAL});
      addBox(sc, x0 + 0.25, x1 - 0.55, 0.62, 0.76, zz - 0.07, zz + 0.07, pal.metalDark, 1, id, {mat: M_METAL});
    }
    for (var p = 0; p < 6; p++) {
      var px = x0 + 0.6 + p * (d.w - 1.45) / 5;
      addBox(sc, px - 0.055, px + 0.055, 0.5, h - 0.22, z0 + 0.36, z1 - 0.36, p % 2 ? pal.metal : mulRGB(pal.metal, 0.9), 1, id, {mat: M_METAL, top: mulRGB(pal.metal, 1.12)});
    }
    /* [v2.9] 필터프레스 판 팩 12판(교차 명암)·양단 고정판·유압 실린더·로드·유압 유닛·제어반·드립 트레이·케이크 슈트 */
    var nPP = 12, pxA = x0 + 0.28, pxB = x1 - 1.32;
    for (var pp = 0; pp < nPP; pp++) {
      var ppx = pxA + (pxB - pxA) * pp / (nPP - 1);
      addBox(sc, ppx - 0.036, ppx + 0.036, 0.5, h - 0.22, z0 + 0.34, z1 - 0.34, pp % 2 ? mulRGB(pal.metal, 1.08) : mulRGB(pal.metal, 0.86), 1, id, {mat: M_METAL, top: mulRGB(pal.metal, 1.16)});
    }
    addBox(sc, pxB + 0.06, pxB + 0.2, 0.42, h - 0.1, z0 + 0.26, z1 - 0.26, pal.metalDark, 1, id, {mat: M_METAL, top: mulRGB(pal.metalDark, 1.1)});
    var cylY = h * 0.55 + 0.3;
    addCylAxis(sc, [x1 - 0.94, cylY, d.z], [x1 - 0.3, cylY, d.z], 0.2, 14, pal.metalDark, 1, id, M_METAL, {caps: true});
    addCylAxis(sc, [x1 - 0.32, cylY, d.z], [x1 - 0.02, cylY, d.z], 0.07, 8, pal.metal, 1, id, M_METAL, {caps: true});
    addBox(sc, x0 + 0.1, x1 - 1.4, 0.36, 0.42, z0 + 0.3, z1 - 0.3, pal.metalDark, 1, id, {mat: M_METAL, top: mulRGB(pal.metalDark, 1.08)});
    addBox(sc, x1 - 0.95, x1 - 0.55, 0.2, 0.7, z1 - 0.3, z1 + 0.14, pal.metalDark, 1, id, {mat: M_METAL, top: sc0});
    addBox(sc, x1 - 0.8, x1 - 0.68, 0.86, 0.98, z1 - 0.34, z1 - 0.3, pal.metal, 1, id, {mat: M_METAL, top: sc0});
    var ch2 = bx2sc(sc, x0 + 0.2, 0.62, d.z, 0.5, pal.metal, id);
    addCylAxis(sc, [x0 + 0.22, h * 0.55, d.z], [x0 + 0.68, h * 0.55, d.z], 0.22, 12, pal.metalDark, 1, id, M_METAL, {caps: true});
    addCyl(sc, x0 + 0.3, d.z, 0.11, h * 0.55, h * 0.55 + 0.34, 8, pal.metal, 1, id, {mat: M_METAL, top: sc0});
    addBox(sc, d.x - 0.6, d.x + 0.6, 0.35, 0.9, z1 - 0.25, z1 + 0.4, pal.metalDark, 1, id, {mat: M_METAL, top: mulRGB(pal.metalDark, 1.12)});
  }
  function bx2sc(sc, x, y, z, len, col, uid) {
    /* 케이크 슈트(경사판) — 회전 박스 대신 얇은 경사 쿼드 2장 */
    var hw = 0.62, t = len;
    pushFace(sc, [[x - hw, y, z - t / 2], [x + hw, y, z - t / 2], [x + hw, y + 0.34, z + t / 2], [x - hw, y + 0.34, z + t / 2]], col, 1, uid, 'detail', null, M_METAL, {normals: [[0, -1, -1], [0, -1, -1], [0, -1, -1], [0, -1, -1]]});
    return true;
  }

  function addChemTank(sc, u, d, pal, cpct, sc0) {
    var id = d.id, R = d.r, h = d.h, cx = d.x, cz = d.z, seg = 20, k;
    var lh = 0.18 + (h - 0.36) * clampN((cpct == null ? 30 : cpct) / 100, 0, 1);
    addCyl(sc, cx, cz, R + 0.22, 0, 0.16, seg, pal.concreteDark, 1, id, {mat: M_CONC, top: pal.concreteMid, topMat: M_CONC});
    // 내부 액체 (반투명, 굴절감)
    addCyl(sc, cx, cz, R * 0.82, 0.2, lh, 16, pal.chemLiq, 0.80, id, {mat: M_LIQ, noTop: true});
    // 액체 표면
    var surf = [];
    for (k = 0; k < 16; k++) { var a = k / 16 * Math.PI * 2; surf.push([cx + R * 0.82 * Math.cos(a), lh, cz + R * 0.82 * Math.sin(a)]); }
    pushFace(sc, surf, pal.chemTop, 0.92, id, 'water', [cx, lh - 1, cz], M_WATER, {param: 0.5});
    addAnnulus(sc, cx, cz, R * 0.82, R * 0.74, lh + 0.012, pal.chemTop, 0.85, id, 16, M_LIQ);
    // 외부 유리/아크릴 셸
    addCyl(sc, cx, cz, R, 0.16, h, seg, pal.chem, 0.32, id, {mat: M_GLASS, noTop: true});
    // 보강 후프
    [0.28, 0.60, 0.94].forEach(function (f) { var y = 0.16 + (h - 0.16) * f; addCyl(sc, cx, cz, R + 0.035, y, y + 0.10, seg, pal.metal, 1, id, {mat: M_METAL, noTop: true}); });
    // 상단 림 + 상태 링
    addAnnulus(sc, cx, cz, R + 0.04, R - 0.16, h + 0.01, pal.metal, 1, id, seg, M_METAL);
    addAnnulus(sc, cx, cz, R - 0.02, R - 0.09, h + 0.045, sc0, 1, id, seg, M_EMIS, {kind: 'emissive'});
    // 상부 피팅
    addCyl(sc, cx + R * 0.3, cz - R * 0.25, 0.26, h, h + 0.14, 10, pal.metalDark, 1, id, {mat: M_METAL, top: pal.metal, topMat: M_METAL});
    addCyl(sc, cx - R * 0.35, cz - R * 0.3, 0.055, h, h + 0.55, 6, pal.metal, 1, id, {mat: M_METAL, top: pal.metalDark});
    // 레벨 게이지 보드 (전면 +z)
    var gz = cz + R + 0.10, gx0 = cx - 0.17, gx1 = cx + 0.17;
    addBox(sc, gx0, gx1, 0.12, h - 0.02, gz, gz + 0.07, pal.metalDark, 1, id, {mat: M_METAL, top: pal.metal});
    addBox(sc, gx0 + 0.055, gx1 - 0.055, 0.2, Math.max(0.24, lh), gz + 0.075, gz + 0.095, mulRGB(pal.chemLiq, 1.12), 1, id, {mat: M_EMIS});
    for (k = 1; k <= 4; k++) {
      var ty = 0.2 + (h - 0.36) * k / 4;
      addBox(sc, gx0 + 0.02, gx1 - 0.02, ty - 0.013, ty + 0.013, gz + 0.07, gz + 0.105, [246, 250, 255], 1, id, {mat: M_PLAIN});
    }
    // 주입펌프
    var px = cx - R - 0.58, pz = cz + R * 0.25;
    addBox(sc, px - 0.45, px + 0.45, 0, 0.16, pz - 0.3, pz + 0.3, pal.concreteDark, 1, id, {mat: M_CONC, top: pal.concreteMid});
    addBox(sc, px - 0.34, px + 0.3, 0.16, 0.64, pz - 0.22, pz + 0.22, pal.metal, 1, id, {mat: M_METAL, top: sc0});
    addBox(sc, px + 0.3, px + 0.62, 0.28, 0.56, pz - 0.14, pz + 0.14, pal.metalDark, 1, id, {mat: M_METAL});
  }

  function addClarifier(sc, u, d, pal, lvl, sc0) {
    var id = d.id, R = d.r, h = d.h, cx = d.x, cz = d.z, seg = 28, i;
    var wy = lvl != null ? 0.24 + (h - 0.7) * clampN(lvl / 100, 0, 1) : h - 0.62;
    addCyl(sc, cx, cz, R + 0.16, 0, 0.2, seg, pal.concreteDark, 1, id, {mat: M_CONC, noTop: true});
    addAnnulus(sc, cx, cz, R + 0.16, R, 0.2, pal.concreteMid, 1, id, seg, M_CONC);
    // 외벽
    addCyl(sc, cx, cz, R, 0.2, h, seg, pal.tank, 1, id, {mat: M_CONC, noTop: true});
    // 벽 두께 상단 림 + 상태 링
    addAnnulus(sc, cx, cz, R + 0.04, R - 0.34, h + 0.02, pal.tankTop, 1, id, seg, M_CONC);
    addAnnulus(sc, cx, cz, R - 0.05, R - 0.16, h + 0.05, sc0, 1, id, seg, M_EMIS, {kind: 'emissive'});
    // 내벽
    addCyl(sc, cx, cz, R - 0.34, wy, h - 0.02, seg, pal.tankIn, 1, id, {mat: M_CONC, noTop: true, inward: true});
    // 월류 위어 링 (V-notch)
    var wR = R - 0.62, wY = h - 0.24;
    addCyl(sc, cx, cz, wR, wy, wY, seg, pal.concreteMid, 1, id, {mat: M_CONC, noTop: true});
    addCyl(sc, cx, cz, wR - 0.07, wy, wY, seg, pal.tankIn, 1, id, {mat: M_CONC, noTop: true, inward: true});
    addAnnulus(sc, cx, cz, wR, wR - 0.07, wY + 0.005, pal.tankTop, 1, id, seg, M_CONC);
    // V-notch 절결 (어두운 삼각형)
    var nn = 24;
    for (i = 0; i < nn; i++) {
      var a0 = i / nn * Math.PI * 2, a1 = (i + 0.36) / nn * Math.PI * 2, am = (a0 + a1) / 2, ah = (i + 0.72) / nn * Math.PI * 2;
      var vt = [1, 4, 4], vb = 4;
      var t0 = [cx + (wR - 0.015) * Math.cos(ah), wY + 0.01, cz + (wR - 0.015) * Math.sin(ah)];
      var t1 = [cx + (wR - 0.015) * Math.cos(a0), wY + 0.01, cz + (wR - 0.015) * Math.sin(a0)];
      var tb = [cx + (wR - 0.015) * Math.cos(am), wY - 0.17, cz + (wR - 0.015) * Math.sin(am)];
      pushFace(sc, [t0, t1, tb], pal.dark, 0.9, id, 'detail', null, M_PLAIN, {normals: [[-Math.cos(am), 0, -Math.sin(am)], [-Math.cos(am), 0, -Math.sin(am)], [-Math.cos(am), 0, -Math.sin(am)]]});
    }
    // 침전조 내부 수면
    var sring = [];
    for (i = 0; i < 24; i++) { var sa = i / 24 * Math.PI * 2; sring.push([cx + (wR - 0.08) * Math.cos(sa), wy, cz + (wR - 0.08) * Math.sin(sa)]); }
    pushFace(sc, sring, pal.waterTop, 0.88, id, 'water', [cx, wy - 1, cz], M_WATER, {param: 3});
    sc.glints.push({x: cx, z: cz, w: (wR - 0.3) * 1.5, d: (wR - 0.3) * 1.5, y: wy + 0.035, n: 5, seed: 41});
    // 월류집수 수로 (외곽 링 수면)
    addAnnulus(sc, cx, cz, R - 0.36, wR, h - 0.34, pal.waterTop, 0.72, id, seg, M_WATER, {kind: 'water', param: 2});
    // 중심 기둥 + 구동부
    addCyl(sc, cx, cz, 0.42, 0, h + 0.9, 14, pal.metal, 1, id, {mat: M_METAL, noTop: true});
    addCyl(sc, cx, cz, 0.64, h + 0.05, h + 0.5, 14, pal.metalDark, 1, id, {mat: M_METAL, top: pal.metal, topMat: M_METAL});
    addCyl(sc, cx, cz, 0.27, h + 0.5, h + 0.95, 12, pal.metal, 1, id, {mat: M_METAL, top: pal.metalDark});
    for (i = 0; i < 3; i++) { var fy = h + 0.58 + i * 0.11; addCyl(sc, cx, cz, 0.30, fy, fy + 0.04, 12, pal.metal, 1, id, {mat: M_METAL, noTop: true}); }
    addCyl(sc, cx, cz, 0.1, h + 0.95, h + 1.08, 8, pal.metalDark, 1, id, {mat: M_METAL, top: sc0});
    // 브릿지 (동적 회전)
    sc.spinners.push({type: 'bridge', x: cx, z: cz, y: h + 0.42, r: R - 0.42, speed: 0.5, uid: id});
  }

  /* ------------------------------------------------------------ 씬 생성 */
  function buildScene(m, pal) {
    var sc = {faces: [], gridLines: [], flows: [], bubbles: [], spinners: [], halos: [], beacons: [], glints: [],
      groundPoly: [[-29.5, 0, -12.4], [34.5, 0, -12.4], [34.5, 0, 13.4], [-29.5, 0, 13.4]]};
    sc._bubbleRate = 1;
    var bl = m.units['BL-1601'];
    if (bl) { if (bl.sev === 'warning' || bl.sev === 'danger') sc._bubbleRate = 1.55; else if (bl.sev === 'caution') sc._bubbleRate = 0.7; else if (bl.sev === 'unknown') sc._bubbleRate = 0.9; }

    var gx, gz, i;
    for (gx = -28; gx <= 34; gx += 1) {
      if (gx % 4 === 0) continue;
      sc.gridLines.push([[gx, 0.02, -12.4], [gx, 0.02, 13.4], false]);
    }
    for (gz = -12; gz <= 13; gz += 1) {
      if (gz % 4 === 0) continue;
      sc.gridLines.push([[-29.5, 0.02, gz], [34.5, 0.02, gz], false]);
    }
    for (gx = -28; gx <= 34; gx += 4) sc.gridLines.push([[gx, 0.02, -12.4], [gx, 0.02, 13.4], true]);
    for (gz = -12; gz <= 13; gz += 4) sc.gridLines.push([[-29.5, 0.02, gz], [34.5, 0.02, gz], true]);

    var inQ = A.roles.in_q ? LV(A.roles.in_q) : null;
    var outQ = A.roles.out_q ? LV(A.roles.out_q) : null;
    var ratioIn = inQ && inQ.value != null ? clampN(inQ.value / (inQ.design || (inQ.limits && inQ.limits.normal && inQ.limits.normal[1]) || 40), 0.15, 1.8) : 0.9;
    var ratioOut = outQ && outQ.value != null ? clampN(outQ.value / (outQ.design || (outQ.limits && outQ.limits.normal && outQ.limits.normal[1]) || 40), 0.1, 1.8) : 0.9;

    m.order.forEach(function (id) {
      var u = m.units[id], d = u.def, sev = u.sev, sc0 = sevRGB(sev);
      var lvl = null, cpct = null;
      if (d.tank) {
        var t = (A.tanks || []).filter(function (x) { return x.id === d.tank; })[0];
        if (t && t.pct != null) lvl = t.pct;
      }
      if (d.chem) {
        var c = (A.chemicals || []).filter(function (x) { return x.id === d.chem; })[0];
        if (c && c.level_pct != null) cpct = c.level_pct;
      }
      var isRound = (d.kind === 'clarifier' || d.kind === 'chem');
      var hw = isRound ? d.r : d.w / 2, hd = isRound ? d.r : d.d / 2;
      // 바닥 패드
      var pm = 0.45;
      pushFlat(sc, [[d.x - hw - pm, 0.015, d.z - hd - pm], [d.x + hw + pm, 0.015, d.z - hd - pm], [d.x + hw + pm, 0.015, d.z + hd + pm], [d.x - hw - pm, 0.015, d.z + hd + pm]],
        pal.pad, 0.95, 'GROUND', 'pad', M_PLAIN, {ref: [d.x, -1, d.z]});
      // 접지 그림자 (라이트 방향 반대쪽으로 살짝 오프셋)
      var offx = 0.32 + d.h * 0.06, offz = -0.26 - d.h * 0.04;
      pushDecal(sc, d.x + offx, d.z + offz, hw + 0.55, hd + 0.55, 0.05, pal.shadow, pal.shadowA, 'GROUND', M_SHADOW, 0);

      if (d.kind === 'clarifier') addClarifier(sc, u, d, pal, lvl, sc0);
      else if (d.kind === 'chem') addChemTank(sc, u, d, pal, cpct, sc0);
      else if (d.kind === 'blower') addBlower(sc, u, d, pal, sc0);
      else if (d.kind === 'dehyd') addDehyd(sc, u, d, pal, sc0);
      else addBoxUnit(sc, m, u, d, pal, lvl, sc0);

      if (sev === 'warning' || sev === 'danger' || sev === 'caution') {
        sc.halos.push({x: d.x, z: d.z, r: isRound ? d.r + 0.5 : 0, w: d.w + 0.7, dd: d.d + 0.7, shape: isRound ? 'c' : 'r', uid: id});
        sc.beacons.push({uid: id, sev: sev, x: d.x - hw * 0.7, z: d.z - hd * 0.7, y: d.h + (d.kind === 'chem' ? 0.06 : 0.16)});
      }
    });

    /* ---- 배관 & 유체 흐름 ---- */
    var yP = 1.12, R = 0.19;
    function mainPipe(pts, speed) {
      addPipe(sc, pts, R, pal.pipe, 1, 'PIPE', {mat: M_METAL, seg: 8});
      var f = flowPath(pts, [70, 210, 246], 0.25, 0.95, 'water'); f.speed = speed; f.links = pipeLinkUnits(pts, m); sc.flows.push(f);
    }
    mainPipe([[-29.2, yP, 0], [-26.9, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[-23.5, yP, 0], [-21.8, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[-17.0, yP, 0], [-14.9, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[-11.5, yP, 0], [-10.1, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[-6.7, yP, 0], [-5.3, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[-1.9, yP, 0], [-0.5, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[2.9, yP, 0], [4.3, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[7.7, yP, 0], [9.56, yP, 0]], 1.2 + 2.2 * ratioIn);
    mainPipe([[15.9, yP, 0], [16.9, yP, -2.4], [17.2, yP, -2.4]], 1.1 + 2.0 * ratioIn);
    mainPipe([[15.9, yP, 0], [16.9, yP, 2.4], [17.2, yP, 2.4]], 1.1 + 2.0 * ratioIn);
    mainPipe([[20.0, yP, -2.4], [21.4, yP, -2.4], [21.4, yP, 0], [22.1, yP, 0]], 1.1 + 2.0 * ratioIn);
    mainPipe([[20.0, yP, 2.4], [21.4, yP, 2.4], [21.4, yP, 0]], 1.1 + 2.0 * ratioIn);
    mainPipe([[26.7, yP, 0], [28.1, yP, 0]], 1.2 + 2.2 * ratioOut);
    mainPipe([[30.5, yP, 0], [33.4, yP, 0]], 1.2 + 2.2 * ratioOut);
    addValve(sc, -22.65, yP, 0, [13, 148, 136], 'PIPE', pal);
    addValve(sc, 8.6, yP, 0, [13, 148, 136], 'PIPE', pal);
    addValve(sc, 27.4, yP, 0, [13, 148, 136], 'PIPE', pal);

    // 약품 주입 라인 (호박색)
    var yC = 2.55, RC = 0.1;
    function chemPipe(pts, chemId, targetId, valveAt) {
      var st = m.units[chemId] ? m.units[chemId].sev : 'normal';
      var col = st === 'normal' || st === 'unknown' ? [224, 128, 18] : [244, 110, 22];
      addPipe(sc, pts, RC, col, 0.95, 'PIPE', {mat: M_METAL, seg: 6});
      var f = flowPath(pts, col, 0.17, 0.9, 'chem'); f.speed = st === 'normal' ? 1.4 : 0.7; f.links = pipeLinkUnits(pts, m); sc.flows.push(f);
      if (valveAt) addValve(sc, valveAt[0], valveAt[1], valveAt[2], [236, 150, 30], 'PIPE', pal);
    }
    chemPipe([[-12.5, yC, 7.2], [-12.5, yC, 3.0], [-13.2, yC, 1.7]], 'D-1701', 'S-1102', [-12.5, yC, 6.4]);
    chemPipe([[-12.5, yC + 0.35, 7.2], [-12.5, yC + 0.35, 4.3], [1.2, yC + 0.35, 4.3], [1.2, yC + 0.35, 1.7]], 'D-1701', 'S-1105', null);
    chemPipe([[-7.4, yC, 6.8], [-7.4, yC, 3.6], [1.2, yC, 3.6], [1.2, yC, 1.7]], 'D-1702', 'S-1105', [-7.4, yC, 6.0]);
    chemPipe([[-2.2, yC, 7.2], [-2.2, yC, 5.1], [-8.4, yC, 5.1], [-8.4, yC, 1.7]], 'D-1703', 'S-1103', [-2.2, yC, 6.4]);
    chemPipe([[2.9, yC, 7.05], [2.9, yC, 5.7], [-3.6, yC, 5.7], [-3.6, yC, 1.7]], 'D-1704', 'S-1104', [2.9, yC, 6.3]);

    // 슬러지 라인
    var yS = 0.72, RS = 0.14;
    function sludgePipe(pts) {
      addPipe(sc, pts, RS, pal.sludge, 1, 'PIPE', {mat: M_METAL, seg: 6});
      var f = flowPath(pts, [196, 158, 108], 0.18, 0.92, 'sludge'); f.speed = 0.9; f.links = pipeLinkUnits(pts, m); sc.flows.push(f);
    }
    sludgePipe([[12.8, yS, 3.1], [12.8, yS, 6.9]]);
    sludgePipe([[14.7, yS, 8.8], [16.9, yS, 8.8]]);
    sludgePipe([[20.3, yS, 8.8], [22.5, yS, 8.8]]);

    // 공기 라인 (블로워 → 폭기조)
    var yA = 0.95, RA = 0.11;
    function airPipe(pts) {
      addPipe(sc, pts, RA, pal.air, 0.95, 'PIPE', {mat: M_METAL, seg: 6});
      var f = flowPath(pts, [150, 224, 250], 0.18, 0.9, 'air'); f.speed = 3.6; f.links = pipeLinkUnits(pts, m); sc.flows.push(f);
    }
    airPipe([[-6.4, yA, -7.05], [-6.4, yA, -4.4], [-8.4, yA, -4.4], [-8.4, yA, -1.7]]);
    airPipe([[-6.4, yA, -4.4], [-3.6, yA, -4.4], [-3.6, yA, -1.7]]);

    /* 이상 설비와 연결된 배관 표시(2.5D·2D 엔진) */
    sc.flows.forEach(function (fl) {
      var ws = linksWorstSev(fl.links || [], m);
      if (ws === 'caution' || ws === 'warning' || ws === 'danger') {
        fl.alert = true; fl.asev = ws;
        fl.acol = ws === 'caution' ? [245, 190, 24] : [244, 66, 58];
      }
    });
    return sc;
  }

  function flowPath(pts, color, rad, alpha, kind) {
    var cum = [0], total = 0, i;
    for (i = 0; i < pts.length - 1; i++) {
      var dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], dz = pts[i + 1][2] - pts[i][2];
      total += Math.sqrt(dx * dx + dy * dy + dz * dz); cum.push(total);
    }
    return {pts: pts, cum: cum, len: total || 1, rad: rad, color: color, alpha: alpha, kind: kind, n: Math.max(2, Math.round(total / 1.7)), speed: 2};
  }
  /* 배관 ↔ 인접 설비 연결 — 배관 경로(0.45 간격 샘플)가 설비 풋프린트(+1.15 여유) 안에 들면 연결로 본다.
     이상(주의·경고·위험·IES) 설비와 이어진 배관의 흐름을 붉게·빠르게·맥동시켜 3D에서 한눈에 보이게 한다. */
  function pipeLinkUnits(pts, m) {
    var out = [], i, k, t;
    for (i = 0; i < m.order.length; i++) {
      var id = m.order[i], d = m.units[id].def;
      var round = (d.kind === 'clarifier' || d.kind === 'chem');
      var hw = round ? d.r : d.w / 2, hd = round ? d.r : d.d / 2;
      var hit = false;
      for (k = 0; k < pts.length - 1 && !hit; k++) {
        var a = pts[k], b = pts[k + 1];
        var dx = b[0] - a[0], dz = b[2] - a[2], L = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
        var steps = Math.max(1, Math.ceil(L / 0.45));
        for (t = 0; t <= steps; t++) {
          var x = a[0] + dx * t / steps, z = a[2] + dz * t / steps;
          if (Math.abs(x - d.x) <= hw + 1.15 && Math.abs(z - d.z) <= hd + 1.15) { hit = true; break; }
        }
      }
      if (hit) out.push(id);
    }
    return out;
  }
  function linksWorstSev(links, m) {
    var w = 'normal';
    for (var i = 0; i < links.length; i++) {
      var u = m.units[links[i]]; if (!u) continue;
      if (u.sev === 'success') continue;
      w = worse(w, u.sev);
    }
    return w;
  }
  function pointAt(fl, d) {
    var i = 1;
    while (i < fl.cum.length - 1 && fl.cum[i] < d) i++;
    var a = fl.pts[i - 1], b = fl.pts[i];
    var seg = (fl.cum[i] - fl.cum[i - 1]) || 1, t = clampN((d - fl.cum[i - 1]) / seg, 0, 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  /* ------------------------------------------------------------ 카메라 */
  function camBasis() {
    var c = X.cam, yaw = c.yaw, pitch = c.pitch;
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var dist = X.fitDist / Math.max(0.35, c.zoom);
    var ex = c.tx + dist * sy * cp, ey = c.ty + dist * sp, ez = c.tz + dist * cy * cp;
    var fx = -sy * cp, fy = -sp, fz = -cy * cp;
    var rx = cy, ry = 0, rz = -sy;
    var ux = -sy * sp, uy = cp, uz = -cy * sp;
    var focal = 0.5 * X.H / Math.tan(FOV / 2);
    var out = [0, 0, 0];
    return {eye: [ex, ey, ez], r: [rx, ry, rz], u: [ux, uy, uz], f: [fx, fy, fz], focal: focal, dist: dist,
      proj: function (x, y, z) {
        var vx = x - ex, vy = y - ey, vz = z - ez;
        var d = vx * fx + vy * fy + vz * fz;
        var k = focal / Math.max(0.08, d);
        out[0] = X.W / 2 + (vx * rx + vy * ry + vz * rz) * k;
        out[1] = X.H / 2 - (vx * ux + vy * uy + vz * uz) * k;
        out[2] = d;
        return out;
      }};
  }
  var FIT_CORNERS = (function () {
    var xs = [-27.6, 33.8], ys = [-0.4, 5.6], zs = [-11.8, 12.6], out = [];
    xs.forEach(function (x) { ys.forEach(function (y) { zs.forEach(function (z) { out.push([x, y, z]); }); }); });
    return out;
  })();
  function fitPoints() {
    var m = X.model; if (!m) return FIT_CORNERS;
    var pts = [];
    for (var i = 0; i < m.order.length; i++) {
      var d = m.units[m.order[i]].def;
      var hw = (d.kind === 'clarifier' || d.kind === 'chem') ? d.r : d.w / 2;
      var hd = (d.kind === 'clarifier' || d.kind === 'chem') ? d.r : d.d / 2;
      var yT = d.h + (d.major ? 1.9 : 0.85);
      var cs = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      for (var c = 0; c < 4; c++) { pts.push([d.x + cs[c][0], -0.2, d.z + cs[c][1]]); pts.push([d.x + cs[c][0], yT, d.z + cs[c][1]]); }
    }
    return pts;
  }
  function computeFit() {
    var c = X.cam, W = X.W, H = X.H;
    if (!W || !H) return {dist: 80, cx: 0, cy: 0};
    var focal = 0.5 * H / Math.tan(FOV / 2);
    var cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    var fx = -sy * cp, fy = -sp, fz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
    var pts = fitPoints();
    function bounds(dist) {
      var ex = c.tx + dist * sy * cp, ey = c.ty + dist * sp, ez = c.tz + dist * cy * cp;
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], vx = p[0] - ex, vy = p[1] - ey, vz = p[2] - ez;
        var d = vx * fx + vy * fy + vz * fz; if (d < 1) return null;
        var k = focal / d;
        var sx = (vx * rx + vz * rz) * k, sy2 = (vx * ux + vy * uy + vz * uz) * k;
        if (sx < minx) minx = sx; if (sx > maxx) maxx = sx;
        if (sy2 < miny) miny = sy2; if (sy2 > maxy) maxy = sy2;
      }
      return {minx: minx, maxx: maxx, miny: miny, maxy: maxy};
    }
    function fits(dist) {
      var b = bounds(dist); if (!b) return false;
      return (b.maxx - b.minx) <= W * 0.94 && (b.maxy - b.miny) <= H * 0.92;
    }
    var lo = 10, hi = 340;
    for (var it = 0; it < 20; it++) { var mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    var bb = bounds(hi) || {minx: 0, maxx: 0, miny: 0, maxy: 0};
    return {dist: hi, cx: (bb.minx + bb.maxx) / 2, cy: (bb.miny + bb.maxy) / 2};
  }
  function updateFit() {
    var c = X.cam;
    c.tx = X.base.tx; c.ty = X.base.ty; c.tz = X.base.tz;
    var res = computeFit();
    X.fitDist = res.dist;
    var focal = 0.5 * X.H / Math.tan(FOV / 2);
    var k = focal / Math.max(1, res.dist / Math.max(0.35, c.zoom));
    var cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    var rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
    var dx = rx * (res.cx / k) + ux * (res.cy / k);
    var dy = uy * (res.cy / k);
    var dz = rz * (res.cx / k) + uz * (res.cy / k);
    c.tx += dx; c.ty += dy; c.tz += dz;
  }

  /* ------------------------------------------------------------ WebGL 셰이더 */
  var VSH = [
    'attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aM;',
    'uniform mat4 uM;',
    'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vM;',
    'void main(){ vP = aP; vN = aN; vC = aC; vM = aM; gl_Position = uM * vec4(aP, 1.0); }'
  ].join('\n');
  var FSH = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec4 vM;',
    'uniform vec3 uEye; uniform vec3 uAlert; uniform float uMix; uniform float uTime; uniform float uDark;',
    'uniform vec3 uAmbSky; uniform vec3 uAmbGnd; uniform vec3 uKey; uniform vec3 uKeyDir; uniform vec3 uFogCol; uniform float uFog;',
    'uniform sampler2D uNoise;',
    'void main(){',
    '  float mat = floor(vM.z + 0.5);',
    '  vec4 base = vC;',
    '  if (mat > 3.5 && mat < 4.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    float t = max(0.0, 1.0 - d); t = t * t * (1.0 + 0.35 * uDark);',
    '    gl_FragColor = vec4(base.rgb * (0.95 + 0.30 * t), min(1.0, base.a * t));',
    '    return;',
    '  }',
    '  if (mat > 6.5 && mat < 7.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    float a = base.a * (1.0 - smoothstep(0.18, 1.0, d));',
    '    gl_FragColor = vec4(base.rgb, a);',
    '    return;',
    '  }',
    '  if (mat > 7.5 && mat < 8.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    float a = base.a * (1.0 - smoothstep(0.0, 0.11, abs(d - vM.w)));',
    '    gl_FragColor = vec4(base.rgb, a);',
    '    return;',
    '  }',
    '  if (mat > 10.5 && mat < 11.5) {',
    '    float prof = 1.0 - abs(vM.x * 2.0 - 1.0);',
    '    float a = base.a * (1.0 - vM.y) * prof;',
    '    gl_FragColor = vec4(base.rgb, a);',
    '    return;',
    '  }',
    '  vec3 N = vN;',
    '  vec3 V = normalize(uEye - vP);',
    '  vec3 col = base.rgb;',
    '  float alpha = base.a;',
    '  float specAmt = 0.22; float spMode = 1.0; float ao = 1.0;',
    '  if (mat > 0.5 && mat < 1.5) {',
    '    vec2 nuv = abs(N.y) > 0.5 ? vP.xz : vec2(vP.x + vP.z, vP.y);',
    '    vec4 n1 = texture2D(uNoise, nuv * 0.17);',
    '    col *= 0.82 + 0.22 * n1.g + 0.10 * n1.r;',
    '    ao = 0.70 + 0.30 * smoothstep(0.0, 2.6, vP.y);',
    '    specAmt = 0.10; spMode = 0.0;',
    '  } else if (mat > 1.5 && mat < 2.5) {',
    '    vec4 m1 = texture2D(uNoise, vec2((vP.x + vP.z) * 0.9, vP.y * 3.0));',
    '    col *= 0.84 + 0.20 * m1.b + 0.08 * m1.r;',
    '    ao = 0.80 + 0.20 * smoothstep(0.0, 1.6, vP.y);',
    '    specAmt = 0.85; spMode = 3.0;',
    '  } else if (mat > 2.5 && mat < 3.5) {',
    '    float t = uTime; float ph = vM.w;',
    '    vec4 wt = texture2D(uNoise, vP.xz * 0.11 + vec2(t * 0.03, t * 0.02));',
    '    float w1 = (wt.a - 0.5) * 2.0;',
    '    float w2 = (wt.g - 0.5) * 2.0;',
    '    float churn = 0.20 + 0.14 * ph;',
    '    N = normalize(N + vec3(w1 * churn, 0.0, w2 * churn));',
    '    float om = 1.0 - max(dot(N, V), 0.0);',
    '    float fres = om * om * om;',
    '    col = mix(col * 0.90, vec3(0.58, 0.82, 0.96), 0.16 + 0.30 * fres);',
    '    col += vec3(0.10, 0.15, 0.18) * (0.5 + 0.5 * w1) * (0.35 + 0.3 * ph);',
    '    specAmt = 1.05; spMode = 3.0; ao = 1.0;',
    '  } else if (mat > 5.5 && mat < 6.5) {',
    '    float om = 1.0 - abs(dot(N, V));',
    '    float fres = om * om;',
    '    col = col * 0.85 + vec3(0.55, 0.74, 0.88) * (0.20 + 0.55 * fres);',
    '    alpha = clamp(base.a + fres * 0.34, 0.0, 0.92);',
    '    specAmt = 0.95; spMode = 3.0; ao = 1.0;',
    '  } else if (mat > 9.5 && mat < 10.5) {',
    '    vec4 lq = texture2D(uNoise, vec2(vP.x * 0.12 + uTime * 0.02, vP.z * 0.12 - uTime * 0.015));',
    '    col = col * (0.88 + 0.22 * lq.a);',
    '    float om = 1.0 - abs(dot(N, V));',
    '    col += vec3(0.55, 0.42, 0.20) * (om * om) * 0.32;',
    '    specAmt = 0.7; spMode = 2.0;',
    '  } else if (mat > 4.5 && mat < 5.5) {',
    '    vec3 ec = mix(base.rgb, uAlert, uMix);',
    '    float pulse = 0.88 + 0.12 * sin(uTime * 3.2 + (vP.x + vP.z) * 0.4);',
    '    gl_FragColor = vec4(ec * pulse, base.a);',
    '    return;',
    '  } else if (mat > 8.5 && mat < 9.5) {',
    '    vec4 f1 = texture2D(uNoise, vP.xz * 0.05);',
    '    col *= 0.80 + 0.22 * f1.g + 0.10 * f1.r;',
    '    float edge = smoothstep(16.0, 34.0, length(vP.xz * vec2(0.72, 1.05)));',
    '    col *= 1.0 - 0.26 * edge;',
    '    ao = 1.0; specAmt = 0.06; spMode = 0.0;',
    '  }',
    '  col = mix(col, uAlert, uMix * 0.78);',
    '  float hemi = 0.5 + 0.5 * N.y;',
    '  vec3 amb = mix(uAmbGnd, uAmbSky, hemi) * ao;',
    '  float ndl = max(dot(N, uKeyDir), 0.0);',
    '  float ndl2 = max(dot(N, vec3(0.541, 0.344, -0.738)), 0.0) * 0.22;',
    '  vec3 lit = col * (amb + uKey * (ndl + ndl2));',
    '  vec3 Hv = normalize(uKeyDir + V);',
    '  float ndh = max(dot(N, Hv), 0.0);',
    '  float s2 = ndh * ndh; float s4 = s2 * s2; float s8 = s4 * s4; float s16 = s8 * s8;',
    '  float sp = spMode < 0.5 ? s2 : (spMode < 1.5 ? s4 : (spMode < 2.5 ? s8 : s16));',
    '  sp *= specAmt * (0.55 + 0.45 * uDark);',
    '  lit += uKey * sp;',
    '  float omv = 1.0 - max(dot(N, V), 0.0);',
    '  float rim = omv * omv * omv * (0.14 + 0.30 * uDark) * (0.4 + 0.6 * smoothstep(0.0, 2.0, vP.y));',
    '  lit += vec3(0.36, 0.62, 0.80) * rim;',
    '  float fg = smoothstep(70.0, 165.0, length(uEye - vP)) * uFog;',
    '  lit = mix(lit, uFogCol, fg);',
    '  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), alpha);',
    '}'
  ].join('\n');

  var VSH_LITE = [
    'attribute vec3 aP; attribute vec3 aN; attribute vec4 aC; attribute vec4 aM;',
    'uniform mat4 uM; uniform vec3 uEye; uniform vec3 uAlert; uniform float uMix; uniform float uTime; uniform float uDark;',
    'uniform vec3 uAmbSky; uniform vec3 uAmbGnd; uniform vec3 uKey; uniform vec3 uKeyDir; uniform vec3 uFogCol; uniform float uFog;',
    'varying vec4 vLit; varying vec4 vM; varying vec4 vTx; varying vec4 vTw;',
    'void main(){',
    '  vec4 base = aC; float mat = floor(aM.z + 0.5);',
    '  vec3 P = aP; vec3 N = normalize(aN); vec3 V = normalize(uEye - P);',
    '  vec3 col = base.rgb; float alpha = base.a;',
    '  vec2 tuv = vec2(0.0); vec4 tw = vec4(0.0); float bias = 1.0;',
    '  float specAmt = 0.22; float spMode = 1.0; float ao = 1.0;',
    '  if ((mat > 3.5 && mat < 4.5) || (mat > 6.5 && mat < 8.5) || (mat > 10.5 && mat < 11.5)) {',
    '    vLit = base; vM = aM; vTx = vec4(0.0, 0.0, 1.0, 0.0); vTw = tw;',
    '    gl_Position = uM * vec4(aP, 1.0); return;',
    '  }',
    '  if (mat > 0.5 && mat < 1.5) {',
    '    vec2 nuv = abs(N.y) > 0.5 ? P.xz : vec2(P.x + P.z, P.y);',
    '    tuv = nuv * 0.17; tw = vec4(0.10, 0.22, 0.0, 0.0); bias = 0.82;',
    '    ao = 0.70 + 0.30 * smoothstep(0.0, 2.6, P.y); specAmt = 0.10; spMode = 0.0;',
    '  } else if (mat > 1.5 && mat < 2.5) {',
    '    tuv = vec2((P.x + P.z) * 0.9, P.y * 3.0); tw = vec4(0.08, 0.0, 0.20, 0.0); bias = 0.84;',
    '    ao = 0.80 + 0.20 * smoothstep(0.0, 1.6, P.y); specAmt = 0.85; spMode = 3.0;',
    '  } else if (mat > 2.5 && mat < 3.5) {',
    '    float ph = aM.w;',
    '    float w1 = sin(P.x * 2.2 + uTime * 1.7) * sin(P.z * 2.7 - uTime * 1.3);',
    '    float w2 = sin((P.x + P.z) * 3.4 - uTime * 2.3 + ph * 1.7);',
    '    float churn = 0.16 + 0.12 * ph;',
    '    N = normalize(N + vec3(w1 * churn, 0.0, w2 * churn));',
    '    float om = 1.0 - max(dot(N, V), 0.0); float fres = om * om * om;',
    '    col = mix(col * 0.90, vec3(0.58, 0.82, 0.96), 0.16 + 0.30 * fres);',
    '    tuv = P.xz * 0.11 + vec2(uTime * 0.03, uTime * 0.02);',
    '    tw = vec4(0.0, 0.16, 0.0, 0.16); bias = 0.80; specAmt = 1.05; spMode = 3.0; ao = 1.0;',
    '  } else if (mat > 5.5 && mat < 6.5) {',
    '    float om = 1.0 - abs(dot(N, V)); float fres = om * om;',
    '    col = col * 0.85 + vec3(0.55, 0.74, 0.88) * (0.20 + 0.55 * fres);',
    '    alpha = clamp(base.a + fres * 0.34, 0.0, 0.92); specAmt = 0.95; spMode = 3.0; ao = 1.0;',
    '  } else if (mat > 9.5 && mat < 10.5) {',
    '    tuv = vec2(P.x * 0.12 + uTime * 0.02, P.z * 0.12 - uTime * 0.015);',
    '    tw = vec4(0.0, 0.0, 0.0, 0.22); bias = 0.88;',
    '    float om = 1.0 - abs(dot(N, V)); col += vec3(0.55, 0.42, 0.20) * (om * om) * 0.32;',
    '    specAmt = 0.7; spMode = 2.0;',
    '  } else if (mat > 4.5 && mat < 5.5) {',
    '    col = mix(base.rgb, uAlert, uMix);',
    '    float pulse = 0.88 + 0.12 * sin(uTime * 3.2 + (P.x + P.z) * 0.4);',
    '    vLit = vec4(col * pulse, base.a); vM = aM; vTx = vec4(0.0, 0.0, 1.0, 0.0); vTw = tw;',
    '    gl_Position = uM * vec4(aP, 1.0); return;',
    '  } else if (mat > 8.5 && mat < 9.5) {',
    '    tuv = P.xz * 0.05; tw = vec4(0.10, 0.22, 0.0, 0.0); bias = 0.80;',
    '    col *= 1.0 - 0.26 * smoothstep(16.0, 34.0, length(P.xz * vec2(0.72, 1.05)));',
    '    ao = 1.0; specAmt = 0.06; spMode = 0.0;',
    '  }',
    '  col = mix(col, uAlert, uMix * 0.78);',
    '  float hemi = 0.5 + 0.5 * N.y;',
    '  vec3 amb = mix(uAmbGnd, uAmbSky, hemi) * ao;',
    '  float ndl = max(dot(N, uKeyDir), 0.0);',
    '  float ndl2 = max(dot(N, vec3(0.541, 0.344, -0.738)), 0.0) * 0.22;',
    '  vec3 lit = col * (amb + uKey * (ndl + ndl2));',
    '  vec3 Hv = normalize(uKeyDir + V);',
    '  float ndh = max(dot(N, Hv), 0.0);',
    '  float s2 = ndh * ndh; float s4 = s2 * s2; float s8 = s4 * s4; float s16 = s8 * s8;',
    '  float sp = spMode < 0.5 ? s2 : (spMode < 1.5 ? s4 : (spMode < 2.5 ? s8 : s16));',
    '  lit += uKey * sp * specAmt * (0.55 + 0.45 * uDark);',
    '  float omv = 1.0 - max(dot(N, V), 0.0);',
    '  lit += vec3(0.36, 0.62, 0.80) * (omv * omv * omv) * (0.14 + 0.30 * uDark) * (0.4 + 0.6 * smoothstep(0.0, 2.0, P.y));',
    '  float fg = smoothstep(70.0, 165.0, length(uEye - P)) * uFog;',
    '  lit = mix(lit, uFogCol, fg);',
    '  vLit = vec4(clamp(lit, 0.0, 1.0), alpha); vM = aM; vTx = vec4(tuv, bias, 0.0); vTw = tw;',
    '  gl_Position = uM * vec4(aP, 1.0);',
    '}'
  ].join('\n');
  var FSH_LITE = [
    'precision mediump float;',
    'varying vec4 vLit; varying vec4 vM; varying vec4 vTx; varying vec4 vTw;',
    'uniform sampler2D uNoise;',
    'void main(){',
    '  float mat = floor(vM.z + 0.5);',
    '  if (mat > 3.5 && mat < 4.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    float t = max(0.0, 1.0 - d); t = t * t;',
    '    gl_FragColor = vec4(vLit.rgb * (0.95 + 0.30 * t), min(1.0, vLit.a * t));',
    '    return;',
    '  }',
    '  if (mat > 6.5 && mat < 7.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    gl_FragColor = vec4(vLit.rgb, vLit.a * (1.0 - smoothstep(0.18, 1.0, d)));',
    '    return;',
    '  }',
    '  if (mat > 7.5 && mat < 8.5) {',
    '    vec2 q = vM.xy * 2.0 - 1.0; float d = length(q);',
    '    gl_FragColor = vec4(vLit.rgb, vLit.a * (1.0 - smoothstep(0.0, 0.11, abs(d - vM.w))));',
    '    return;',
    '  }',
    '  if (mat > 10.5 && mat < 11.5) {',
    '    gl_FragColor = vec4(vLit.rgb, vLit.a * (1.0 - vM.y) * (1.0 - abs(vM.x * 2.0 - 1.0)));',
    '    return;',
    '  }',
    '  vec4 t = texture2D(uNoise, vTx.xy);',
    '  gl_FragColor = vec4(vLit.rgb * (vTx.z + dot(vTw, t)), vLit.a);',
    '}'
  ].join('\n');
  function isSoftwareGL(gl) {
    try {
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
    } catch (e) { return false; }
  }
  function m4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function m4LookAt(eye, tgt, up) {
    var zx = eye[0] - tgt[0], zy = eye[1] - tgt[1], zz = eye[2] - tgt[2];
    var l = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1; zx /= l; zy /= l; zz /= l;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1; xx /= l; xy /= l; xz /= l;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1];
  }
  function m4Mul(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function probeWebGL() {
    if (X.probed !== undefined) return X.probed;
    var ok = false;
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl', {failIfMajorPerformanceCaveat: false}) || c.getContext('experimental-webgl');
      if (g) { ok = true; var lose = g.getExtension('WEBGL_lose_context'); if (lose) try { lose.loseContext(); } catch (e) {} }
    } catch (e) { ok = false; }
    X.probed = ok;
    return ok;
  }
  function initGL(canvas) {
    var gl = null;
    try {
      var opts = {alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance'};
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    } catch (e) { gl = null; }
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        if (window.console && console.warn) console.warn('TW shader', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    var soft = isSoftwareGL(gl);
    var vs = sh(gl.VERTEX_SHADER, soft ? VSH_LITE : VSH), fs = sh(gl.FRAGMENT_SHADER, soft ? FSH_LITE : FSH);
    if (!vs || !fs) return null;
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      if (window.console && console.warn) console.warn('TW link', gl.getProgramInfoLog(pr));
      return null;
    }
    var U = {};
    ['uM', 'uEye', 'uAlert', 'uMix', 'uTime', 'uDark', 'uAmbSky', 'uAmbGnd', 'uKey', 'uKeyDir', 'uFogCol', 'uFog', 'uNoise'].forEach(function (nm) {
      U[nm] = gl.getUniformLocation(pr, nm);
    });
    return {gl: gl, prog: pr,
      aP: gl.getAttribLocation(pr, 'aP'), aN: gl.getAttribLocation(pr, 'aN'),
      aC: gl.getAttribLocation(pr, 'aC'), aM: gl.getAttribLocation(pr, 'aM'),
      uM: U.uM, uEye: U.uEye, uAlert: U.uAlert, uMix: U.uMix, uTime: U.uTime, uDark: U.uDark,
      uAmbSky: U.uAmbSky, uAmbGnd: U.uAmbGnd, uKey: U.uKey, uKeyDir: U.uKeyDir, uFogCol: U.uFogCol, uFog: U.uFog, uNoise: U.uNoise,
      tex: makeNoiseTex(gl), lite: soft, dbuf: gl.createBuffer(), gbuf: gl.createBuffer(), groups: [], tgroups: []};
  }
  function makeNoiseTex(gl) {
    var S = 128, data = new Uint8Array(S * S * 4), seed = 12345, i;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function makeField(cells) {
      var g = [];
      for (i = 0; i < cells * cells; i++) g.push(rnd());
      return function (x, y) {
        x = x - Math.floor(x); y = y - Math.floor(y);
        var fx = x * cells, fy = y * cells;
        var x0 = Math.floor(fx) % cells, y0 = Math.floor(fy) % cells;
        var tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        var x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        var a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
        return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
      };
    }
    var f1 = makeField(8), f2 = makeField(32), f4 = makeField(16);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = x / S, v = y / S, idx = (y * S + x) * 4;
      data[idx] = Math.round(255 * f2(u, v));
      data[idx + 1] = Math.round(255 * (0.6 * f1(u, v) + 0.4 * f4(u * 2, v * 2)));
      data[idx + 2] = Math.round(255 * Math.min(1, Math.max(0, 0.55 * f2(u * 0.25, v) + 0.45 * f1(0.31, v * 2))));
      data[idx + 3] = Math.round(255 * (0.5 * f4(u, v) + 0.5 * f2(u * 2, v * 2)));
    }
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  /* 정점 14 floats: pos3 · normal3 · rgba4 · (u, v, mat, param)4 */
  function glPushFace(arr, f) {
    var pts = f.pts, n = pts.length, i, k;
    var nx = f.n ? f.n[0] : 0, ny = f.n ? f.n[1] : 1, nz = f.n ? f.n[2] : 0;
    if (!f.n) {
      var ax = pts[1][0] - pts[0][0], ay = pts[1][1] - pts[0][1], az = pts[1][2] - pts[0][2];
      var bx = pts[2][0] - pts[0][0], by = pts[2][1] - pts[0][1], bz = pts[2][2] - pts[0][2];
      nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    }
    var r = f.rgb[0] / 255, g = f.rgb[1] / 255, b = f.rgb[2] / 255, a = f.a;
    var mat = f.mat == null ? 0 : f.mat, pp = f.p || 0;
    for (i = 1; i < n - 1; i++) {
      for (k = 0; k < 3; k++) {
        var j = k === 0 ? 0 : (k === 1 ? i : i + 1);
        var p = pts[j];
        var nn = (f.ns && f.ns[j]) ? f.ns[j] : null;
        var uvv = f.uvs ? f.uvs[j] : null;
        arr.push(p[0], p[1], p[2],
          nn ? nn[0] : nx, nn ? nn[1] : ny, nn ? nn[2] : nz,
          r, g, b, a,
          uvv ? uvv[0] : 0, uvv ? uvv[1] : 0, mat, pp);
      }
    }
  }
  function glPushSprite(arr, pr, cb) {
    var p = pr.p, r = pr.r, R = cb.r, U = cb.u;
    var pts = [
      [p[0] - R[0] * r - U[0] * r, p[1] - R[1] * r - U[1] * r, p[2] - R[2] * r - U[2] * r],
      [p[0] + R[0] * r - U[0] * r, p[1] + R[1] * r - U[1] * r, p[2] + R[2] * r - U[2] * r],
      [p[0] + R[0] * r + U[0] * r, p[1] + R[1] * r + U[1] * r, p[2] + R[2] * r + U[2] * r],
      [p[0] - R[0] * r + U[0] * r, p[1] - R[1] * r + U[1] * r, p[2] - R[2] * r + U[2] * r]
    ];
    glPushFace(arr, {pts: pts, n: [0, 1, 0], rgb: pr.rgb, a: pr.a, mat: M_GLOW, p: 0,
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]});
  }
  function ellipsePts(x, z, rx, rz, rot, y) {
    var c = Math.cos(rot || 0), s2 = Math.sin(rot || 0);
    function W(u, v) { var lx = u * rx, lz = v * rz; return [x + lx * c - lz * s2, y, z + lx * s2 + lz * c]; }
    return [W(-1, -1), W(1, -1), W(1, 1), W(-1, 1)];
  }
  function glPushRing(arr, pr) {
    var y = pr.y || 0.07, rx, rz;
    if (pr.rx != null || pr.rz != null) {
      rx = (pr.rx != null ? pr.rx : pr.r) / 0.85; rz = (pr.rz != null ? pr.rz : pr.r) / 0.85;
    } else { rx = rz = pr.r / 0.85; }
    var pts = ellipsePts(pr.x, pr.z, rx, rz, pr.rot || 0, y);
    glPushFace(arr, {pts: pts, n: [0, 1, 0], rgb: pr.rgb, a: pr.a, mat: M_RING, p: 0.85,
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]});
  }
  function glPushZone(arr, pr) {
    var y = pr.y || 0.05;
    var pts = ellipsePts(pr.x, pr.z, pr.rx || 1, pr.rz || 1, pr.rot || 0, y);
    glPushFace(arr, {pts: pts, n: [0, 1, 0], rgb: pr.rgb, a: pr.a, mat: M_GLOW, p: 0,
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]});
  }
  function glPushDecalQuad(arr, pr) {
    var y = pr.y || 0.06;
    var pts = [[pr.x - pr.hw, y, pr.z - pr.hd], [pr.x + pr.hw, y, pr.z - pr.hd], [pr.x + pr.hw, y, pr.z + pr.hd], [pr.x - pr.hw, y, pr.z + pr.hd]];
    glPushFace(arr, {pts: pts, n: [0, 1, 0], rgb: pr.rgb, a: pr.a, mat: M_SHADOW, p: 0,
      uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]});
  }

  function buildGLMeshes() {
    var R = X.glr; if (!R) return;
    var gl = R.gl, sc = X.scene, m = X.model, pal = X.pal;
    var byUid = {};
    function bucket(uid) { return byUid[uid] || (byUid[uid] = {op: [], tr: []}); }
    var gb = bucket('GROUND');
    glPushFace(gb.op, {pts: sc.groundPoly, n: [0, 1, 0], rgb: pal.ground, a: 1, mat: M_FLOOR, p: 0});
    sc.gridLines.forEach(function (ln) {
      var a = ln[0], b = ln[1], maj = !!ln[2], w = maj ? 0.05 : 0.024, q;
      if (a[2] === b[2]) q = [[a[0], 0.03, a[2] - w], [b[0], 0.03, b[2] - w], [b[0], 0.03, b[2] + w], [a[0], 0.03, a[2] + w]];
      else q = [[a[0] - w, 0.03, a[2]], [a[0] - w, 0.03, b[2]], [b[0] + w, 0.03, b[2]], [b[0] + w, 0.03, a[2]]];
      glPushFace(gb.op, {pts: q, n: [0, 1, 0], rgb: maj ? pal.grid : pal.gridMinor, a: 1, mat: M_PLAIN, p: 0});
    });
    sc.faces.forEach(function (f) {
      var b = bucket(f.uid);
      var translucent = f.a < 0.999 || f.mat === M_GLASS || f.mat === M_WATER || f.mat === M_LIQ || f.mat === M_SHADOW;
      glPushFace(translucent ? b.tr : b.op, f);
    });
    (R.groups || []).forEach(function (g) { try { if (g.buf) gl.deleteBuffer(g.buf); } catch (e) {} });
    (R.tgroups || []).forEach(function (g) { try { gl.deleteBuffer(g.buf); } catch (e) {} });
    R.groups = []; R.tgroups = [];
    var order = ['GROUND', 'PIPE'].concat(m.order);
    function makeBuf(arr) {
      if (!arr.length) return null;
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return buf;
    }
    order.forEach(function (uid) {
      var b = byUid[uid]; if (!b) return;
      var u = m.units[uid];
      var alert = !!(u && (u.sev === 'warning' || u.sev === 'danger' || u.sev === 'caution'));
      var sev = u ? u.sev : 'normal';
      var al = u ? (ALERT_RGB[sev] || ALERT_RGB.warning) : ALERT_RGB.warning;
      var center = u ? [u.def.x, u.def.h * 0.5, u.def.z] : [0, 1, 0];
      if (b.op.length) R.groups.push({uid: uid, buf: makeBuf(b.op), count: b.op.length / 14, alert: alert, al: al, sev: sev});
      if (b.tr.length) R.tgroups.push({uid: uid, buf: makeBuf(b.tr), count: b.tr.length / 14, alert: alert, al: al, sev: sev, center: center, dist: 0});
    });
  }

  /* ------------------------------------------------------------ 동적 프리미티브 */
  function dynQuad(out, pts, n, rgb, a, mat, p, uvs) {
    out.push({t: 'F', pts: pts, n: n, rgb: rgb, a: a, mat: mat, p: p || 0, uvs: uvs || null});
  }
  function pushDynBox(out, x, z, hw, hd, y0, y1, rgb, mat, a) {
    var x0 = x - hw, x1 = x + hw, z0 = z - hd, z1 = z + hd;
    dynQuad(out, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], rgb, a, mat);
    dynQuad(out, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], mulRGB(rgb, 0.9), a, mat);
    dynQuad(out, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], mulRGB(rgb, 0.85), a, mat);
    dynQuad(out, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], mulRGB(rgb, 0.85), a, mat);
    dynQuad(out, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], mulRGB(rgb, 0.9), a, mat);
  }
  function rotBox(out, cx, cz, ux, uz, hl, hw, y0, y1, rgb, mat, a) {
    var vx = -uz, vz = ux;
    function P(s, t, y) { return [cx + ux * s * hl + vx * t * hw, y, cz + uz * s * hl + vz * t * hw]; }
    dynQuad(out, [P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1)], [0, 1, 0], rgb, a, mat);
    dynQuad(out, [P(-1, 1, y0), P(1, 1, y0), P(1, 1, y1), P(-1, 1, y1)], [vx, 0, vz], mulRGB(rgb, 0.88), a, mat);
    dynQuad(out, [P(1, -1, y0), P(-1, -1, y0), P(-1, -1, y1), P(1, -1, y1)], [-vx, 0, -vz], mulRGB(rgb, 0.88), a, mat);
    dynQuad(out, [P(1, 1, y0), P(1, -1, y0), P(1, -1, y1), P(1, 1, y1)], [ux, 0, uz], mulRGB(rgb, 0.92), a, mat);
    dynQuad(out, [P(-1, -1, y0), P(-1, 1, y0), P(-1, 1, y1), P(-1, -1, y1)], [-ux, 0, -uz], mulRGB(rgb, 0.92), a, mat);
  }
  function rotBar(out, cx, cz, ux, uz, hl, tv, y, th, tw, rgb, mat, a) {
    var vx = -uz, vz = ux;
    var ox = cx + vx * tv, oz = cz + vz * tv;
    function P(s, t, yy) { return [ox + ux * s * hl + vx * t * tw, yy, oz + uz * s * hl + vz * t * tw]; }
    dynQuad(out, [P(-1, -1, y + th), P(1, -1, y + th), P(1, 1, y + th), P(-1, 1, y + th)], [0, 1, 0], rgb, a, mat);
    dynQuad(out, [P(-1, 1, y), P(1, 1, y), P(1, 1, y + th), P(-1, 1, y + th)], [vx, 0, vz], mulRGB(rgb, 0.85), a, mat);
    dynQuad(out, [P(1, -1, y), P(-1, -1, y), P(-1, -1, y + th), P(1, -1, y + th)], [-vx, 0, -vz], mulRGB(rgb, 0.85), a, mat);
  }

  function buildDyn(cb) {
    var sc = X.scene, m = X.model, ph = X.phase, out = [], pal = X.pal, i, k;
    // 0) 관제실 홀로그램 — 설비 외곽 발광 와이어프레임 (표준 CAD 모드에서는 생략)
    if (X.style !== 'cad') {
      var hwCol = [74, 204, 255];
      m.order.forEach(function (id) {
        var d = m.units[id].def;
        if (!d) return;
        var isR = (d.kind === 'clarifier' || d.kind === 'chem');
        if (isR) {
          out.push({t: 'R', x: d.x, z: d.z, r: d.r, y: d.h, rgb: hwCol, a: 0.52});
          out.push({t: 'R', x: d.x, z: d.z, r: d.r, y: 0.05, rgb: hwCol, a: 0.32});
          for (var ha = 0; ha < 4; ha++) {
            var an = ha / 4 * Math.PI * 2;
            var vx = d.x + Math.cos(an) * d.r, vz = d.z + Math.sin(an) * d.r;
            out.push({t: 'L', p0: [vx, 0.05, vz], p1: [vx, d.h, vz], rgb: hwCol, w: 0.045, alpha: 0.42});
          }
        } else {
          var hw2 = d.w / 2, hd2 = d.d / 2, h2 = d.h;
          var cs2 = [[d.x - hw2, d.z - hd2], [d.x + hw2, d.z - hd2], [d.x + hw2, d.z + hd2], [d.x - hw2, d.z + hd2]];
          for (var he = 0; he < 4; he++) {
            var qa = cs2[he], qb = cs2[(he + 1) % 4];
            out.push({t: 'L', p0: [qa[0], h2, qa[1]], p1: [qb[0], h2, qb[1]], rgb: hwCol, w: 0.05, alpha: 0.58});
            out.push({t: 'L', p0: [qa[0], 0.05, qa[1]], p1: [qa[0], h2, qa[1]], rgb: hwCol, w: 0.04, alpha: 0.38});
          }
        }
      });
    }
    // 1) 유체 흐름 발광 트레일
    sc.flows.forEach(function (fl) {
      var n = fl.n, al = fl.alert ? fl.asev : '';
      var spd = fl.speed * (!al ? 1 : (al === 'caution' ? 1.45 : 2.2));
      var col = al ? fl.acol : fl.color;
      var rad = fl.rad * (!al ? 1 : (al === 'caution' ? 1.18 : 1.32));
      var a0 = fl.alpha;
      if (al) a0 = 0.68 + 0.32 * (0.5 + 0.5 * Math.sin(ph * (al === 'caution' ? 6.4 : 9.6) + fl.len));
      for (i = 0; i < n; i++) {
        var d0 = (ph * spd + i * (fl.len / n)) % fl.len;
        out.push({t: 'S', p: pointAt(fl, d0), r: rad, rgb: col, a: a0});
        for (k = 1; k <= 3; k++) {
          var dk = d0 - k * 0.5;
          if (dk < 0) dk += fl.len;
          out.push({t: 'S', p: pointAt(fl, dk), r: rad * (1 - 0.16 * k), rgb: col, a: a0 * (0.50 - 0.12 * k)});
        }
      }
      if (al) {
        /* 경고 오라 — 배관 중심선을 따라 은은하게 번지는 글로우 */
        var ac = al === 'caution' ? [245, 190, 24] : [244, 66, 58];
        var ap2 = 0.5 + 0.5 * Math.sin(ph * (al === 'caution' ? 5.6 : 8.8) + fl.len);
        for (i = 0; i < n; i++) {
          var d1 = (ph * spd * 0.5 + i * (fl.len / n)) % fl.len;
          out.push({t: 'S', p: pointAt(fl, d1), r: rad * 2.3, rgb: ac, a: 0.10 + 0.14 * ap2});
        }
      }
    });
    // 2) 폭기조 기포 (BL-1601 송풍 상태 연동)
    sc.bubbles.forEach(function (b) {
      for (i = 0; i < b.n; i++) {
        var s1 = ((b.seed + i * 37) % 97) / 97, s2 = ((b.seed * 3 + i * 53) % 89) / 89;
        var sp = (0.45 + s1 * 0.55) * b.rate;
        var life = (ph * sp * 0.85 + s2 * 3.7) % 1;
        var yy = b.y0 + life * (b.waterY - b.y0);
        var bx = b.x + (s1 - 0.5) * b.w + Math.sin(ph * 2.4 + i * 1.7) * 0.12 * (1 - life * 0.5);
        var bz = b.z + (s2 - 0.5) * b.d + Math.cos(ph * 2.0 + i * 1.1) * 0.1;
        var br = 0.07 + s1 * 0.09 + life * 0.05;
        if (Math.abs(bx - b.x) + br > b.w / 2 + 0.4) bx = b.x + (s1 - 0.5) * b.w;
        out.push({t: 'S', p: [bx, yy, bz], r: br, rgb: [196, 240, 255], a: (0.20 + 0.66 * (1 - life)) * 0.85, clip: b.uid});
      }
    });
    // 2b) 수면 반짝임(반사광 글린트)
    if (sc.glints) sc.glints.forEach(function (g) {
      for (var gi = 0; gi < g.n; gi++) {
        var q1 = ((g.seed + gi * 29) % 97) / 97, q2 = ((g.seed * 5 + gi * 43) % 89) / 89;
        var gx = g.x + Math.sin(ph * 0.5 + q1 * 6.28) * g.w * 0.32 * (0.4 + 0.6 * q2);
        var gz = g.z + Math.cos(ph * 0.42 + q2 * 6.28) * g.d * 0.32 * (0.4 + 0.6 * q1);
        var fl = 0.5 + 0.5 * Math.sin(ph * 1.8 + gi * 2.1 + q1 * 10);
        out.push({t: 'S', p: [gx, g.y, gz], r: 0.10 + 0.08 * q2, rgb: [226, 248, 255], a: 0.16 + 0.42 * fl * fl});
      }
    });
    // 3) 회전 부품
    sc.spinners.forEach(function (sp) {
      if (sp.type === 'fan') {
        var a = ph * sp.speed + (sp.phase || 0), w = sp.w / 2;
        for (var b2 = 0; b2 < 2; b2++) {
          var ux = b2 ? -Math.sin(a) : Math.cos(a), uz = b2 ? Math.cos(a) : Math.sin(a);
          var vx = -uz, vz = ux;
          out.push({t: 'F', n: [0, 1, 0], rgb: sp.col, a: 0.95, mat: M_METAL, pts: [
            [sp.x - ux * sp.r - vx * w, sp.y, sp.z - uz * sp.r - vz * w],
            [sp.x + ux * sp.r - vx * w, sp.y, sp.z + uz * sp.r - vz * w],
            [sp.x + ux * sp.r + vx * w, sp.y, sp.z + uz * sp.r + vz * w],
            [sp.x - ux * sp.r + vx * w, sp.y, sp.z - uz * sp.r + vz * w]
          ]});
        }
      } else if (sp.type === 'bridge') {
        var ad = ph * sp.speed, dxb = Math.cos(ad), dzb = Math.sin(ad);
        rotBox(out, sp.x, sp.z, dxb, dzb, sp.r, 0.30, sp.y, sp.y + 0.07, pal.deck, M_METAL, 1);
        for (var side = -1; side <= 1; side += 2) {
          rotBar(out, sp.x, sp.z, dxb, dzb, sp.r * 0.96, side * 0.27, sp.y + 0.07 + 0.55, 0.05, 0.05, pal.metal, M_METAL, 1);
          rotBar(out, sp.x, sp.z, dxb, dzb, sp.r * 0.96, side * 0.27, sp.y + 0.07 + 0.30, 0.04, 0.04, pal.metal, M_METAL, 1);
          for (var q = -1; q <= 1; q++) {
            var s = q * 0.86;
            var pxp = sp.x + dxb * sp.r * s - dzb * side * 0.27;
            var pzp = sp.z + dzb * sp.r * s + dxb * side * 0.27;
            pushDynBox(out, pxp, pzp, 0.035, 0.035, sp.y + 0.07, sp.y + 0.07 + 0.55, pal.metal, M_METAL, 1);
          }
        }
      }
    });
    // 4) 이상 설비 경보: 바닥 글로우 · 스캔 링 · 회전 경광등
    m.order.forEach(function (id) {
      var u = m.units[id];
      if (u.sev !== 'warning' && u.sev !== 'danger' && u.sev !== 'caution') return;
      var d = u.def, isRound = (d.kind === 'clarifier' || d.kind === 'chem');
      var hw = isRound ? d.r : d.w / 2, hd = isRound ? d.r : d.d / 2;
      var col = u.sev === 'caution' ? [245, 190, 24] : [244, 66, 58];
      var pulse = 0.5 + 0.5 * Math.sin(ph * (u.sev === 'caution' ? 6.2 : 9.2));
      out.push({t: 'D', x: d.x, z: d.z, hw: hw + 0.9, hd: hd + 0.9, rgb: col, a: (u.sev === 'caution' ? 0.16 : 0.26) + (u.sev === 'caution' ? 0.18 : 0.26) * pulse});
      var nRing = u.sev === 'caution' ? 2 : 3;
      for (var r2 = 0; r2 < nRing; r2++) {
        var ph2 = (ph * 0.55 + r2 / nRing) % 1;
        var rr = (isRound ? d.r : Math.max(d.w, d.d) * 0.58) + ph2 * (Math.max(d.w, d.d) * 0.7 + 0.6);
        out.push({t: 'R', x: d.x, z: d.z, r: rr, rgb: col, a: (1 - ph2) * (0.48 + 0.32 * pulse), y: 0.07});
      }
      var bx = d.x - hw * 0.7, bz = d.z - hd * 0.7, by = d.h + (d.kind === 'chem' ? 0.06 : 0.16);
      pushDynBox(out, bx, bz, 0.07, 0.07, by, by + 0.95, pal.metalDark, M_METAL, 1);
      pushDynBox(out, bx, bz, 0.17, 0.17, by + 0.95, by + 1.15, col, M_EMIS, 1);
      out.push({t: 'S', p: [bx, by + 1.05, bz], r: 0.45 + 0.12 * pulse, rgb: col, a: 0.85});
      var ba = ph * 2.6;
      for (var b3 = 0; b3 < 2; b3++) {
        var a3 = ba + b3 * Math.PI, ux3 = Math.cos(a3), uz3 = Math.sin(a3), vx3 = -uz3, vz3 = ux3;
        var L = 1.7, w0 = 0.05, w1 = 0.42, y0 = by + 1.05, yh = 0.16;
        out.push({t: 'F', n: [0, 1, 0], rgb: col, a: 0.55, mat: M_BEAM,
          pts: [[bx + vx3 * w0, y0 + yh, bz + vz3 * w0], [bx - vx3 * w0, y0 + yh, bz - vz3 * w0],
                [bx + ux3 * L - vx3 * w1, y0 + yh * 1.8, bz + uz3 * L - vz3 * w1], [bx + ux3 * L + vx3 * w1, y0 + yh * 1.8, bz + uz3 * L + vz3 * w1]],
          uvs: [[0.5, 0], [0.5, 0], [0, 1], [1, 1]]});
      }
    });
    // 4b) [2026-12-31] 회전기계 개별 호기 상태 마커 (LIVE 수신 중에만) — 2.5D 엔진에서도 호기별 4색 표시
    if (X.eqLive && T3_EQ) {
      var eqPulse2 = 0.5 + 0.5 * Math.sin(ph * 7.2);
      for (var qi = 0; qi < T3_EQ.length; qi++) {
        var qd = T3_EQ[qi], qst = X.eqLive[qd.tag]; if (!qst) continue;
        var qrgb = EQL_RGB[qst] || EQL_RGB.stop, qb = (qst === 'anom' || qst === 'nodata');
        var qy2 = (qd.y0 || 0) + (qd.kind === 'agit' ? 0.9 : (qd.kind === 'reducer' ? 0.22 : 0.18));
        out.push({t: 'R', x: qd.x, z: qd.z, r: (qd.kind === 'blower' ? 0.86 : 0.62), rgb: qrgb, a: qb ? (0.25 + 0.6 * eqPulse2) : 0.8, y: qy2, thick: true});
        out.push({t: 'S', p: [qd.x, qy2 + 0.12, qd.z], r: qb ? (0.16 + 0.10 * eqPulse2) : 0.2, rgb: qrgb, a: 0.9});
        if (X.eqSel === qd.tag) out.push({t: 'R', x: qd.x, z: qd.z, r: 0.9, rgb: [13, 172, 196], a: 0.9, y: 0.1, thick: true});
      }
    }
    // 5) 선택 설비 표시 링
    if (X.sel && m.units[X.sel]) {
      var sd = m.units[X.sel].def, isR = (sd.kind === 'clarifier' || sd.kind === 'chem');
      var rrS = Math.max(isR ? sd.r : sd.w / 2, isR ? sd.r : sd.d / 2) + 0.55;
      out.push({t: 'R', x: sd.x, z: sd.z, r: rrS, rgb: [13, 172, 196], a: 0.85, y: 0.08, thick: true});
    }
    // 6) IES 환경사고 시뮬 — 3단 영향반경 · 다단계 확산 파동 · 영향 설비 점멸
    if (iesHudOn()) {
      var isc = IES_SCEN[IES.id], breath = 0.5 + 0.5 * Math.sin(ph * 2.4);
      var iesAp = !!IES.applied, iesCool = [34, 211, 238];
      for (var zi = 0; zi < isc.zones.length; zi++) {
        var zn = isc.zones[zi], zrgb = iesAp ? iesCool : zn.rgb;
        out.push({t: 'Z', x: isc.x, z: isc.z, rx: zn.rx, rz: zn.rz, rot: isc.rot, y: 0.046 + zi * 0.004, rgb: zrgb, a: (zi === 0 ? 0.60 : (zi === 1 ? 0.42 : 0.30)) * (0.84 + 0.16 * breath)});
        out.push({t: 'R', x: isc.x, z: isc.z, rx: zn.rx, rz: zn.rz, rot: isc.rot, y: 0.088, rgb: zrgb, a: 0.95, thick: zi === 0});
        for (var wv = 0; wv < 2; wv++) {
          var wph = (ph * 0.36 + wv * 0.5 + zi * 0.21) % 1;
          var wk = 0.16 + 0.84 * wph;
          out.push({t: 'R', x: isc.x, z: isc.z, rx: zn.rx * wk, rz: zn.rz * wk, rot: isc.rot, y: 0.084, rgb: zrgb, a: (1 - wph) * (zi === 2 ? 0.42 : 0.62)});
        }
      }
      out.push({t: 'S', p: [isc.x, 0.9, isc.z], r: 1.25 + 0.3 * breath, rgb: iesAp ? iesCool : [255, 82, 74], a: 0.9});
      out.push({t: 'R', x: isc.x, z: isc.z, r: 1.3 + 0.45 * breath, rgb: iesAp ? iesCool : [255, 96, 84], a: 0.85, y: 0.095, thick: true});
      isc.units.forEach(function (uid) {
        var u2 = m.units[uid]; if (!u2) return;
        var d2 = u2.def, isR2 = (d2.kind === 'clarifier' || d2.kind === 'chem');
        var hw3 = isR2 ? d2.r : d2.w / 2, hd3 = isR2 ? d2.r : d2.d / 2;
        var fl = 0.5 + 0.5 * Math.sin(ph * 7.2 + (d2.x + d2.z) * 0.25);
        var ucol = iesAp ? iesCool : [255, 118, 54];
        out.push({t: 'D', x: d2.x, z: d2.z, hw: hw3 + 1.1, hd: hd3 + 1.1, rgb: ucol, a: (iesAp ? 0.14 : 0.20) + 0.34 * fl * (iesAp ? 0.35 : 1)});
        var wp2 = (ph * 1.35 + (d2.x + d2.z) * 0.1) % 1;
        out.push({t: 'R', x: d2.x, z: d2.z, r: Math.max(hw3, hd3) + 0.7 + wp2 * 2.5, rgb: iesAp ? iesCool : [255, 134, 62], a: (1 - wp2) * (0.55 + 0.35 * fl), y: 0.1, thick: true});
        out.push({t: 'S', p: [d2.x, d2.h + 0.55, d2.z], r: 0.5 + 0.18 * fl, rgb: iesAp ? iesCool : [255, 150, 76], a: 0.45 + 0.4 * fl});
      });
    }
    return out;
  }

  /* ------------------------------------------------------------ 렌더 (WebGL) */
  function drawGL(cb) {
    var R = X.glr, gl = R.gl, pal = X.pal;
    var cw = Math.round(X.W * X.dpr), ch = Math.round(X.H * X.dpr);
    if (X.canvas.width !== cw || X.canvas.height !== ch) { X.canvas.width = cw; X.canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(pal.bg[0] / 255, pal.bg[1] / 255, pal.bg[2] / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var aspect = X.W / Math.max(1, X.H);
    var proj = m4Perspective(FOV, aspect, 0.5, 500);
    var view = m4LookAt(cb.eye, [X.cam.tx, X.cam.ty, X.cam.tz], [0, 1, 0]);
    var mvp = m4Mul(proj, view);
    gl.useProgram(R.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, R.tex);
    gl.uniform1i(R.uNoise, 0);
    gl.uniformMatrix4fv(R.uM, false, new Float32Array(mvp));
    gl.uniform3f(R.uEye, cb.eye[0], cb.eye[1], cb.eye[2]);
    gl.uniform1f(R.uTime, X.phase);
    gl.uniform1f(R.uDark, pal.dark ? 1 : 0);
    gl.uniform3f(R.uAmbSky, pal.ambSky[0], pal.ambSky[1], pal.ambSky[2]);
    gl.uniform3f(R.uAmbGnd, pal.ambGnd[0], pal.ambGnd[1], pal.ambGnd[2]);
    gl.uniform3f(R.uKey, pal.key[0], pal.key[1], pal.key[2]);
    gl.uniform3f(R.uKeyDir, LIGHT[0], LIGHT[1], LIGHT[2]);
    gl.uniform3f(R.uFogCol, pal.bg[0] / 255, pal.bg[1] / 255, pal.bg[2] / 255);
    gl.uniform1f(R.uFog, pal.dark ? 0.45 : 0.30);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    var STRIDE = 14 * 4;
    function bindAndAttrib(buf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(R.aP); gl.vertexAttribPointer(R.aP, 3, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(R.aN); gl.vertexAttribPointer(R.aN, 3, gl.FLOAT, false, STRIDE, 12);
      gl.enableVertexAttribArray(R.aC); gl.vertexAttribPointer(R.aC, 4, gl.FLOAT, false, STRIDE, 24);
      gl.enableVertexAttribArray(R.aM); gl.vertexAttribPointer(R.aM, 4, gl.FLOAT, false, STRIDE, 40);
    }
    var pulse = 0.5 + 0.5 * Math.sin(X.phase * 6.4), gi, j;
    for (gi = 0; gi < R.groups.length; gi++) {
      var g = R.groups[gi]; if (!g.buf) continue;
      bindAndAttrib(g.buf);
      var mix = 0;
      if (g.alert) mix = g.sev === 'caution' ? 0.06 + 0.16 * pulse : 0.10 + 0.42 * pulse;
      gl.uniform3f(R.uAlert, g.al[0] / 255, g.al[1] / 255, g.al[2] / 255);
      gl.uniform1f(R.uMix, mix);
      gl.drawArrays(gl.TRIANGLES, 0, g.count);
    }
    // 반투명 정적 레이어 (먼 것부터)
    for (j = 0; j < R.tgroups.length; j++) {
      var tgc = R.tgroups[j];
      var dx = tgc.center[0] - cb.eye[0], dy = tgc.center[1] - cb.eye[1], dz = tgc.center[2] - cb.eye[2];
      tgc.dist = dx * dx + dy * dy + dz * dz;
    }
    gl.depthMask(false);
    var tlist = R.tgroups.slice().sort(function (a, b) { return b.dist - a.dist; });
    for (gi = 0; gi < tlist.length; gi++) {
      var tg = tlist[gi];
      bindAndAttrib(tg.buf);
      var mix2 = tg.alert ? (tg.sev === 'caution' ? 0.05 + 0.12 * pulse : 0.08 + 0.34 * pulse) : 0;
      gl.uniform3f(R.uAlert, tg.al[0] / 255, tg.al[1] / 255, tg.al[2] / 255);
      gl.uniform1f(R.uMix, mix2);
      gl.drawArrays(gl.TRIANGLES, 0, tg.count);
    }
    gl.uniform1f(R.uMix, 0);
    gl.uniform3f(R.uAlert, 1, 0.3, 0.25);
    // 동적 프리미티브
    var prims = buildDyn(cb), solid = [], glow = [], pi;
    for (pi = 0; pi < prims.length; pi++) {
      var pr = prims[pi];
      if (pr.t === 'F') glPushFace(pr.mat === M_BEAM ? glow : solid, pr);
      else if (pr.t === 'S') glPushSprite(glow, pr, cb);
      else if (pr.t === 'R') glPushRing(glow, pr);
      else if (pr.t === 'D') glPushDecalQuad(glow, pr);
      else if (pr.t === 'Z') glPushZone(glow, pr);
      else if (pr.t === 'L') {
        var Rr = cb.r, wl = pr.w || 0.045, pa = pr.p0, pb = pr.p1;
        var lpts = [
          [pa[0] - Rr[0] * wl, pa[1] - Rr[1] * wl, pa[2] - Rr[2] * wl],
          [pa[0] + Rr[0] * wl, pa[1] + Rr[1] * wl, pa[2] + Rr[2] * wl],
          [pb[0] + Rr[0] * wl, pb[1] + Rr[1] * wl, pb[2] + Rr[2] * wl],
          [pb[0] - Rr[0] * wl, pb[1] - Rr[1] * wl, pb[2] - Rr[2] * wl]
        ];
        glPushFace(glow, {pts: lpts, n: [0, 1, 0], rgb: pr.rgb, a: pr.alpha == null ? 0.5 : pr.alpha, mat: M_EMIS, p: 0});
      }
    }
    gl.disable(gl.CULL_FACE);
    if (solid.length) {
      gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, R.dbuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(solid), gl.DYNAMIC_DRAW);
      bindAndAttrib(R.dbuf);
      gl.drawArrays(gl.TRIANGLES, 0, solid.length / 14);
    }
    if (glow.length) {
      if (pal.dark) gl.blendFunc(gl.SRC_ALPHA, gl.ONE); else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, R.gbuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(glow), gl.DYNAMIC_DRAW);
      bindAndAttrib(R.gbuf);
      gl.drawArrays(gl.TRIANGLES, 0, glow.length / 14);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.depthMask(true);
  }

  /* ------------------------------------------------------------ Canvas2D 셰이딩 · 스프라이트 */
  function shadeCol(rgb, n, mat, y, eye, cx, cz, pal) {
    if (mat === M_EMIS) return rgb;
    var dark = !!pal.dark;
    var hemi = 0.5 + 0.5 * n[1];
    var ar = pal.ambGnd[0] * (1 - hemi) + pal.ambSky[0] * hemi;
    var ag = pal.ambGnd[1] * (1 - hemi) + pal.ambSky[1] * hemi;
    var ab = pal.ambGnd[2] * (1 - hemi) + pal.ambSky[2] * hemi;
    var ao = 1;
    if (mat === M_CONC) ao = 0.74 + 0.26 * clampN(y / 2.6, 0, 1);
    else if (mat === M_METAL) ao = 0.82 + 0.18 * clampN(y / 1.6, 0, 1);
    var ndl = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    var ndl2 = Math.max(0, n[0] * 0.55 + n[1] * 0.35 + n[2] * -0.75) * 0.22;
    var lr = (ar + pal.key[0] * (ndl + ndl2)) * ao;
    var lg = (ag + pal.key[1] * (ndl + ndl2)) * ao;
    var lb = (ab + pal.key[2] * (ndl + ndl2)) * ao;
    var vx = eye[0] - cx, vy = eye[1] - y, vz = eye[2] - cz;
    var vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1; vx /= vl; vy /= vl; vz /= vl;
    var hx = LIGHT[0] + vx, hy = LIGHT[1] + vy, hz = LIGHT[2] + vz;
    var hl = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1; hx /= hl; hy /= hl; hz /= hl;
    var ndh = Math.max(0, n[0] * hx + n[1] * hy + n[2] * hz);
    var specAmt = 0.25, shin = 36;
    if (mat === M_CONC) { specAmt = 0.10; shin = 18; }
    else if (mat === M_METAL) { specAmt = 0.85; shin = 78; }
    else if (mat === M_WATER) { specAmt = 1.05; shin = 90; }
    else if (mat === M_GLASS) { specAmt = 0.95; shin = 70; }
    else if (mat === M_LIQ) { specAmt = 0.7; shin = 60; }
    else if (mat === M_FLOOR) { specAmt = 0.06; shin = 14; }
    var spec = Math.pow(ndh, shin) * specAmt * (dark ? 1.0 : 0.8);
    var ndv = Math.max(0, n[0] * vx + n[1] * vy + n[2] * vz);
    var rim = Math.pow(1 - ndv, 3) * (dark ? 0.44 : 0.14);
    var r = rgb[0] * lr + 255 * pal.key[0] * spec + 92 * rim;
    var g2 = rgb[1] * lg + 255 * pal.key[1] * spec + 158 * rim;
    var b = rgb[2] * lb + 255 * pal.key[2] * spec + 204 * rim;
    if (mat === M_GLASS) {
      var fres = Math.pow(1 - Math.abs(ndv), 2.2);
      var fk = dark ? 0.62 : 1.0;
      r = r * 0.85 + 140 * (0.20 + 0.55 * fres) * fk;
      g2 = g2 * 0.85 + 188 * (0.20 + 0.55 * fres) * fk;
      b = b * 0.85 + 224 * (0.20 + 0.55 * fres) * fk;
    }
    return [clampN(r, 0, 255), clampN(g2, 0, 255), clampN(b, 0, 255)];
  }
  function spriteFor(rgb) {
    var key = (rgb[0] | 0) + ',' + (rgb[1] | 0) + ',' + (rgb[2] | 0);
    var c = X.sprCache[key];
    if (c) return c;
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var g = cv.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.22, rgbStr(rgb, 0.90));
    gr.addColorStop(0.55, rgbStr(rgb, 0.30));
    gr.addColorStop(1, rgbStr(rgb, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    X.sprCache[key] = cv;
    return cv;
  }
  function drawSprite(ctx, rgb, x, y, rad, a) {
    ctx.globalAlpha = a;
    ctx.drawImage(spriteFor(rgb), x - rad, y - rad, rad * 2, rad * 2);
    ctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------ Canvas2D 정적 레이어 캐시 */
  function build2DCache(cb) {
    var pal = X.pal, sc = X.scene;
    var key = [X.cam.yaw.toFixed(3), X.cam.pitch.toFixed(3), X.cam.zoom.toFixed(3), X.fitDist.toFixed(2),
      X.cam.tx.toFixed(2), X.cam.ty.toFixed(2), X.cam.tz.toFixed(2), X.W, X.H, X.dpr, pal.dark ? 'd' : 'l', X.sceneVer].join('|');
    if (X.c2d && X.c2d.key === key && X.c2d.bg) return;
    if (!X.c2d) X.c2d = {key: '', bg: null, waters: []};
    var cw = Math.round(X.W * X.dpr), ch = Math.round(X.H * X.dpr);
    var bg = X.c2d.bg;
    if (!bg) { bg = document.createElement('canvas'); X.c2d.bg = bg; }
    if (bg.width !== cw || bg.height !== ch) { bg.width = cw; bg.height = ch; }
    var g = bg.getContext('2d');
    g.setTransform(X.dpr, 0, 0, X.dpr, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    var p = cb.proj, eye = cb.eye, i, k;
    // 배경
    var bgr = g.createLinearGradient(0, 0, 0, X.H);
    bgr.addColorStop(0, rgbStr(pal.bgTop)); bgr.addColorStop(1, rgbStr(pal.bg));
    g.fillStyle = bgr; g.fillRect(0, 0, X.W, X.H);
    // 바닥
    var gp = sc.groundPoly, gpx = [], gpy = [], okG = true;
    for (i = 0; i < 4; i++) { var q = p(gp[i][0], gp[i][1], gp[i][2]); if (q[2] < 0.2) okG = false; gpx.push(q[0]); gpy.push(q[1]); }
    if (okG) {
      g.beginPath(); g.moveTo(gpx[0], gpy[0]); for (i = 1; i < 4; i++) g.lineTo(gpx[i], gpy[i]); g.closePath();
      var gg = g.createLinearGradient(0, Math.min.apply(null, gpy), 0, Math.max.apply(null, gpy));
      gg.addColorStop(0, rgbStr(mulRGB(pal.ground, 1.05)));
      gg.addColorStop(1, rgbStr(mulRGB(pal.ground, 0.92)));
      g.fillStyle = gg; g.fill();
    }
    // 그리드 (보조 → 주)
    var gl = sc.gridLines;
    g.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (i = 0; i < gl.length; i++) {
        var ln = gl[i], maj = !!ln[2]; if ((pass === 1) !== maj) continue;
        var a = p(ln[0][0], ln[0][1], ln[0][2]), b = p(ln[1][0], ln[1][1], ln[1][2]);
        if (a[2] < 0.2 || b[2] < 0.2) continue;
        g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
      }
      g.strokeStyle = pass === 1 ? rgbStr(pal.grid, 0.95) : rgbStr(pal.gridMinor, 0.72);
      g.lineWidth = pass === 1 ? 1.0 : 0.7;
      g.stroke();
    }
    // 패드 · 그림자 · 면 분류
    var pads = [], shadows = [], items = [], waters = [];
    var faces = sc.faces;
    for (i = 0; i < faces.length; i++) {
      var f = faces[i];
      if (f.k === 'pad') { pads.push(f); continue; }
      if (f.k === 'decal') { shadows.push(f); continue; }
      var n = f.pts.length, xs = [], ys = [], dsum = 0, oks = true;
      for (k = 0; k < n; k++) {
        var qq = p(f.pts[k][0], f.pts[k][1], f.pts[k][2]);
        if (qq[2] < 0.3) { oks = false; break; }
        xs.push(qq[0]); ys.push(qq[1]); dsum += qq[2];
      }
      if (!oks) continue;
      var doubleSided = (f.a < 0.995 || f.mat === M_WATER || f.mat === M_GLASS || f.mat === M_LIQ || f.mat === M_EMIS);
      if (!doubleSided) {
        if (f.n[0] * (eye[0] - f.cx) + f.n[1] * (eye[1] - f.cy) + f.n[2] * (eye[2] - f.cz) <= 0) continue;
      }
      items.push({f: f, x: xs, y: ys, d: dsum / n});
    }
    // 패드
    for (i = 0; i < pads.length; i++) {
      var pf = pads[i], px = [], py = [], okp = true;
      for (k = 0; k < pf.pts.length; k++) { var q4 = p(pf.pts[k][0], pf.pts[k][1], pf.pts[k][2]); if (q4[2] < 0.2) okp = false; px.push(q4[0]); py.push(q4[1]); }
      if (!okp) continue;
      g.beginPath(); g.moveTo(px[0], py[0]); for (k = 1; k < px.length; k++) g.lineTo(px[k], py[k]); g.closePath();
      g.fillStyle = rgbStr(mixRGB(pal.pad, pal.ground, 0.45), 0.9); g.fill();
      g.strokeStyle = pal.edge; g.lineWidth = 0.6; g.stroke();
    }
    // 접지 그림자 (변환 공간의 방사형 그라디언트)
    for (i = 0; i < shadows.length; i++) {
      var sf = shadows[i], sx = [], sy = [], oks2 = true;
      for (k = 0; k < sf.pts.length; k++) { var q5 = p(sf.pts[k][0], sf.pts[k][1], sf.pts[k][2]); if (q5[2] < 0.2) oks2 = false; sx.push(q5[0]); sy.push(q5[1]); }
      if (!oks2) continue;
      var cxs = (sx[0] + sx[1] + sx[2] + sx[3]) / 4, cys = (sy[0] + sy[1] + sy[2] + sy[3]) / 4;
      var ux2 = ((sx[1] + sx[2]) / 2 - (sx[0] + sx[3]) / 2) / 2, uy2 = ((sy[1] + sy[2]) / 2 - (sy[0] + sy[3]) / 2) / 2;
      var vx2 = ((sx[3] + sx[2]) / 2 - (sx[0] + sx[1]) / 2) / 2, vy2 = ((sy[3] + sy[2]) / 2 - (sy[0] + sy[1]) / 2) / 2;
      g.save();
      g.transform(ux2, uy2, vx2, vy2, cxs, cys);
      var rg = g.createRadialGradient(0, 0, 0.1, 0, 0, 1);
      rg.addColorStop(0, rgbStr(pal.shadow, sf.a));
      rg.addColorStop(0.58, rgbStr(pal.shadow, sf.a * 0.6));
      rg.addColorStop(1, rgbStr(pal.shadow, 0));
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 1, 0, 6.2832); g.fill();
      g.restore();
    }
    // 설비 면 (먼 것부터)
    items.sort(function (a, b) { return b.d - a.d; });
    for (i = 0; i < items.length; i++) {
      var it = items[i], f2 = it.f, xs2 = it.x, ys2 = it.y;
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (k = 0; k < xs2.length; k++) {
        if (xs2[k] < minx) minx = xs2[k]; if (xs2[k] > maxx) maxx = xs2[k];
        if (ys2[k] < miny) miny = ys2[k]; if (ys2[k] > maxy) maxy = ys2[k];
      }
      var area = (maxx - minx) * (maxy - miny);
      var col;
      if (f2.mat === M_EMIS) col = f2.rgb;
      else if (f2.mat === M_PLAIN) col = mixRGB(f2.rgb, shadeCol(f2.rgb, f2.n, M_CONC, f2.cy, eye, f2.cx, f2.cz, pal), 0.35);
      else col = shadeCol(f2.rgb, f2.n, f2.mat, f2.cy, eye, f2.cx, f2.cz, pal);
      if (f2.mat === M_WATER) waters.push({uid: f2.uid, px: xs2, py: ys2, param: f2.p, cx: f2.cx, y: f2.cy, cz: f2.cz});
      var a = f2.a;
      if (area > 520 && xs2.length >= 4 && f2.mat !== M_EMIS) {
        var grad;
        if (f2.k === 'top' || f2.mat === M_WATER) {
          grad = g.createLinearGradient(minx, miny, maxx, maxy);
          grad.addColorStop(0, rgbStr(mulRGB(col, 1.10), a));
          grad.addColorStop(1, rgbStr(mulRGB(col, 0.90), a));
        } else {
          grad = g.createLinearGradient(0, miny, 0, maxy);
          grad.addColorStop(0, rgbStr(mulRGB(col, 1.13), a));
          grad.addColorStop(0.55, rgbStr(col, a));
          grad.addColorStop(1, rgbStr(mulRGB(col, 0.80), a));
        }
        g.fillStyle = grad;
      } else {
        g.fillStyle = rgbStr(col, a);
      }
      g.beginPath(); g.moveTo(xs2[0], ys2[0]);
      for (k = 1; k < xs2.length; k++) g.lineTo(xs2[k], ys2[k]);
      g.closePath();
      g.fill();
      if ((f2.k === 'wall' || f2.k === 'top') && f2.mat !== M_WATER && f2.mat !== M_GLASS && f2.mat !== M_LIQ && a > 0.9) {
        g.strokeStyle = pal.edge; g.lineWidth = 0.6; g.stroke();
      } else if (f2.mat === M_GLASS) {
        g.strokeStyle = rgbStr([216, 238, 250], 0.42); g.lineWidth = 0.8; g.stroke();
      }
    }
    X.c2d.waters = waters;
    X.c2d.key = key;
  }

  /* ------------------------------------------------------------ Canvas2D 수면 · 동적 레이어 */
  function drawWaterFX(ctx, cb) {
    var pal = X.pal, dark = !!pal.dark, ws = X.c2d.waters;
    if (!ws || !ws.length) return;
    ctx.save();
    if (dark) ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], px = w.px, py = w.py, n = px.length, k;
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (k = 0; k < n; k++) { if (px[k] < minx) minx = px[k]; if (px[k] > maxx) maxx = px[k]; if (py[k] < miny) miny = py[k]; if (py[k] > maxy) maxy = py[k]; }
      var bw = maxx - minx, bh = maxy - miny;
      if (bw < 4 || bh < 3) continue;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(px[0], py[0]); for (k = 1; k < n; k++) ctx.lineTo(px[k], py[k]); ctx.closePath(); ctx.clip();
      var churn = w.param || 0;
      var bands = churn >= 1 ? 4 : 2;
      for (var b = 0; b < bands; b++) {
        var t = ((X.phase * (0.22 + 0.08 * Math.min(2, churn)) + b / bands) % 1);
        var yy0 = miny + t * bh;
        ctx.beginPath();
        var step = Math.max(4, bw / 14);
        for (var sx = minx - 4; sx <= maxx + 4; sx += step) {
          var wy2 = yy0 + Math.sin(sx * 0.08 + X.phase * (1.4 + churn * 0.5) + b * 1.7) * (1.5 + churn * 1.2);
          if (sx === minx - 4) ctx.moveTo(sx, wy2); else ctx.lineTo(sx, wy2);
        }
        ctx.strokeStyle = 'rgba(255,255,255,' + (dark ? (0.10 + 0.06 * Math.min(2, churn)) : 0.24) + ')';
        ctx.lineWidth = 1.1; ctx.stroke();
      }
      if (churn >= 1 && w.cx != null) {
        var cq = cb.proj(w.cx, w.y, w.cz);
        var rx = bw * 0.26, ry = Math.max(2, bh * 0.26 * 0.55);
        if (cq[2] > 0.5) {
          for (var s = 0; s < 4; s++) {
            var a0 = X.phase * (0.9 + churn * 0.5) + s * Math.PI * 0.5;
            ctx.beginPath();
            ctx.ellipse(cq[0], cq[1], rx * (0.5 + (s % 2) * 0.38), ry * (0.5 + (s % 2) * 0.38), 0, a0, a0 + 1.15);
            ctx.strokeStyle = 'rgba(255,255,255,' + (dark ? 0.24 : 0.36) + ')'; ctx.lineWidth = 1.5; ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawDyn2D(ctx, cb) {
    var prims = buildDyn(cb);
    var p = cb.proj, focal = cb.focal, pal = X.pal, dark = !!pal.dark;
    var i, k, pr;
    // 동적 솔리드 (브릿지 · 팬 · 경광등 기둥·빔)
    for (i = 0; i < prims.length; i++) {
      pr = prims[i]; if (pr.t !== 'F') continue;
      var pts = pr.pts, xs = [], ys = [], ok = true;
      for (k = 0; k < pts.length; k++) {
        var q = p(pts[k][0], pts[k][1], pts[k][2]);
        if (q[2] < 0.3) { ok = false; break; }
        xs.push(q[0]); ys.push(q[1]);
      }
      if (!ok) continue;
      var nx = pr.n ? pr.n[0] : 0, ny = pr.n ? pr.n[1] : 1, nz = pr.n ? pr.n[2] : 0;
      var ccx = 0, ccy = 0, ccz = 0;
      for (k = 0; k < pts.length; k++) { ccx += pts[k][0]; ccy += pts[k][1]; ccz += pts[k][2]; }
      ccx /= pts.length; ccy /= pts.length; ccz /= pts.length;
      if (pr.mat !== M_BEAM && nx * (cb.eye[0] - ccx) + ny * (cb.eye[1] - ccy) + nz * (cb.eye[2] - ccz) < 0) continue;
      var col = pr.mat === M_EMIS ? pr.rgb : shadeCol(pr.rgb, [nx, ny, nz], pr.mat, ccy, cb.eye, ccx, ccz, pal);
      ctx.beginPath(); ctx.moveTo(xs[0], ys[0]);
      for (k = 1; k < xs.length; k++) ctx.lineTo(xs[k], ys[k]);
      ctx.closePath();
      ctx.fillStyle = rgbStr(col, pr.a == null ? 1 : pr.a);
      if (pr.mat === M_BEAM) { ctx.save(); if (dark) ctx.globalCompositeOperation = 'lighter'; ctx.fill(); ctx.restore(); }
      else ctx.fill();
    }
    // 글로우 패스 (디칼 · 링 · 스프라이트)
    var clips = {}, waters = X.c2d.waters || [];
    for (i = 0; i < waters.length; i++) { if (!clips[waters[i].uid]) clips[waters[i].uid] = waters[i]; }
    function glowPass(clipUid) {
      ctx.save();
      if (dark) ctx.globalCompositeOperation = 'lighter';
      for (var ii = 0; ii < prims.length; ii++) {
        var pr2 = prims[ii];
        if (clipUid === null) { if (pr2.t === 'S' && pr2.clip) continue; }
        else { if (pr2.t !== 'S' || pr2.clip !== clipUid) continue; }
        if (pr2.t === 'S') {
          var q2 = p(pr2.p[0], pr2.p[1], pr2.p[2]); if (q2[2] < 0.4) continue;
          var rad = pr2.r * focal / Math.max(0.5, q2[2]);
          if (rad < 0.5) continue;
          drawSprite(ctx, pr2.rgb, q2[0], q2[1], rad, clampN(pr2.a, 0, 1));
        } else if (pr2.t === 'D') {
          var c0 = p(pr2.x, 0.05, pr2.z);
          var c1 = p(pr2.x + pr2.hw, 0.05, pr2.z), c2 = p(pr2.x, 0.05, pr2.z + pr2.hd);
          if (c0[2] < 0.4) continue;
          ctx.save();
          ctx.transform(c1[0] - c0[0], c1[1] - c0[1], c2[0] - c0[0], c2[1] - c0[1], c0[0], c0[1]);
          ctx.globalAlpha = clampN(pr2.a * (dark ? 1 : 0.8), 0, 1);
          ctx.drawImage(spriteFor(pr2.rgb), -1, -1, 2, 2);
          ctx.restore();
        } else if (pr2.t === 'Z') {
          var zy = pr2.y || 0.05, zr = pr2.rot || 0, zc = Math.cos(zr), zs = Math.sin(zr);
          var zrx = pr2.rx || 1, zrz = pr2.rz || 1;
          var z0 = p(pr2.x, zy, pr2.z);
          var z1 = p(pr2.x + zrx * zc, zy, pr2.z + zrx * zs);
          var z2 = p(pr2.x - zrz * zs, zy, pr2.z + zrz * zc);
          if (z0[2] < 0.4) continue;
          ctx.save();
          ctx.transform(z1[0] - z0[0], z1[1] - z0[1], z2[0] - z0[0], z2[1] - z0[1], z0[0], z0[1]);
          ctx.globalAlpha = clampN(pr2.a * (dark ? 1 : 0.85), 0, 1);
          ctx.drawImage(spriteFor(pr2.rgb), -1, -1, 2, 2);
          ctx.restore();
        } else if (pr2.t === 'R') {
          var isEl = (pr2.rx != null || pr2.rz != null);
          var erx = isEl ? (pr2.rx != null ? pr2.rx : pr2.r) : pr2.r;
          var erz = isEl ? (pr2.rz != null ? pr2.rz : pr2.r) : pr2.r;
          var ero = pr2.rot || 0, eco = Math.cos(ero), esi = Math.sin(ero);
          var n = isEl ? 44 : 28, yy = pr2.y || 0.07;
          ctx.beginPath();
          for (var kk = 0; kk <= n; kk++) {
            var aa = kk / n * Math.PI * 2;
            var lxx = Math.cos(aa) * erx, lzz = Math.sin(aa) * erz;
            var q3 = p(pr2.x + lxx * eco - lzz * esi, yy, pr2.z + lxx * esi + lzz * eco);
            if (kk === 0) ctx.moveTo(q3[0], q3[1]); else ctx.lineTo(q3[0], q3[1]);
          }
          ctx.closePath();
          var a2 = clampN(pr2.a, 0, 1);
          if (dark) {
            ctx.strokeStyle = rgbStr(pr2.rgb, a2 * 0.32); ctx.lineWidth = pr2.thick ? 9 : 7; ctx.stroke();
            ctx.strokeStyle = rgbStr(pr2.rgb, a2); ctx.lineWidth = pr2.thick ? 2.6 : 1.8; ctx.stroke();
          } else {
            ctx.strokeStyle = rgbStr(pr2.rgb, a2 * 0.22); ctx.lineWidth = pr2.thick ? 8 : 6; ctx.stroke();
            ctx.strokeStyle = rgbStr(pr2.rgb, Math.min(1, a2)); ctx.lineWidth = pr2.thick ? 2.8 : 2.2; ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    // 홀로그램 와이어프레임 (라인 프리미티브)
    var hasL = false;
    for (i = 0; i < prims.length; i++) { if (prims[i].t === 'L') { hasL = true; break; } }
    if (hasL) {
      ctx.save();
      if (dark) ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (i = 0; i < prims.length; i++) {
        var prL = prims[i]; if (prL.t !== 'L') continue;
        var la = p(prL.p0[0], prL.p0[1], prL.p0[2]); if (la[2] < 0.4) continue;
        var lb = p(prL.p1[0], prL.p1[1], prL.p1[2]); if (lb[2] < 0.4) continue;
        var laA = clampN(prL.alpha == null ? 0.5 : prL.alpha, 0, 1);
        var lw = clampN((prL.w || 0.05) * focal / Math.max(1, (la[2] + lb[2]) / 2), 0.8, 3.4);
        ctx.strokeStyle = rgbStr(prL.rgb, laA * 0.26); ctx.lineWidth = lw * 3.4;
        ctx.beginPath(); ctx.moveTo(la[0], la[1]); ctx.lineTo(lb[0], lb[1]); ctx.stroke();
        ctx.strokeStyle = rgbStr(prL.rgb, laA); ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(la[0], la[1]); ctx.lineTo(lb[0], lb[1]); ctx.stroke();
      }
      ctx.restore();
    }
    glowPass(null);
    // 기포: 수면 폴리곤 안쪽으로 클리핑
    for (var uid in clips) {
      if (!Object.prototype.hasOwnProperty.call(clips, uid)) continue;
      var has = false;
      for (i = 0; i < prims.length; i++) { if (prims[i].t === 'S' && prims[i].clip === uid) { has = true; break; } }
      if (!has) continue;
      var w = clips[uid], px = w.px, py = w.py;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(px[0], py[0]);
      for (k = 1; k < px.length; k++) ctx.lineTo(px[k], py[k]);
      ctx.closePath(); ctx.clip();
      glowPass(uid);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ------------------------------------------------------------ 렌더 (Canvas2D 2.5D 등각) */
  function draw2D(cb) {
    var ctx = X.ctx2d;
    var cw = Math.round(X.W * X.dpr), ch = Math.round(X.H * X.dpr);
    if (X.canvas.width !== cw || X.canvas.height !== ch) { X.canvas.width = cw; X.canvas.height = ch; }
    build2DCache(cb);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(X.c2d.bg, 0, 0);
    ctx.setTransform(X.dpr, 0, 0, X.dpr, 0, 0);
    drawWaterFX(ctx, cb);
    drawDyn2D(ctx, cb);
  }

  /* ============================================================ Three.js 3D Digital Twin Engine (T3) */
  /* 외부 CDN 0 — 로컬 번들(three.min.js r160 · GLTFLoader · GSAP) + models/*.glb(PBR) + 절차적 폴백 지오메트리 */
  var T3 = null;
  var T3Color = function (v) { return new window.THREE.Color(v); };
  var T3_CACHE = {};
  var T3_MODELS = {
    tank: 'models/tank_rect.glb', react: 'models/tank_rect.glb', sludge: 'models/tank_rect.glb', outlet: 'models/tank_rect.glb',
    clarifier: 'models/clarifier.glb', chem: 'models/chem_tank.glb', filter: 'models/filter.glb',
    blower: 'models/ext_blower.glb', inlet: 'models/ext_water_pump.glb', gate: 'models/ext_centrifugal_pump.glb', dehyd: 'models/dehyd.glb'
  };
  /* [CC0-LIGHT] 외부 CC0 GLB 교체 모델(경량) — 단위 footprint(d.w/d.d/d.h)에 맞춰 균일 스케일·정렬, 원본 PBR 재질 유지 */
  var T3_EXT = { 'models/ext_water_pump.glb': 1, 'models/ext_centrifugal_pump.glb': 1, 'models/ext_blower.glb': 1 };
  var T3_NOM = {
    'models/tank_rect.glb': [4.0, 3.2, 4.0], 'models/clarifier.glb': [6.4, 3.4, 6.4], 'models/chem_tank.glb': [3.0, 3.8, 3.0],
    'models/filter.glb': [2.8, 3.0, 2.8], 'models/blower.glb': [5.0, 1.9, 2.2], 'models/pump_inlet.glb': [3.4, 2.0, 3.4],
    'models/pump_outlet.glb': [2.4, 1.6, 2.8], 'models/dehyd.glb': [3.4, 2.6, 2.4],
    /* [CC0-LIGHT] 외부 모델 명목 치수(참고용 — 실제 스케일은 t3ApplyModel 의 바운딩박스 핏 사용) */
    'models/ext_water_pump.glb': [1.21, 0.877, 0.505], 'models/ext_centrifugal_pump.glb': [1.804, 0.71, 0.952], 'models/ext_blower.glb': [1.178, 0.9, 1.005]
  };
  var T3_VIEWS = {
    overview: { yaw: 0.72, pitch: 0.54, zoom: 1, tx: 2.4, ty: 1.15, tz: 0.7 }
  };
  /* 공정 6구역 + 보조설비 — 입체 구분(집수조·1차 반응·중화·2차 반응·중화·침전조·여과시설·방류시설) */
  var TW_PROC = [
    {key: 'inlet', nm: '유입·집수조', units: ['INLET'], cx: -25.2, cz: 0, span: 8.5, yaw: 0.30, pitch: 0.50, desc: 'HF 폐수 유입 → 자동 스크린(SC-1101) → HF 폐수 집수조(S-1101) · 이송펌프 PU-1101'},
    {key: 'equal', nm: 'HF 집수조', units: ['S-1101'], cx: -19.4, cz: 0, span: 8.5, yaw: 0.34, pitch: 0.52, desc: 'HF 폐수 집수조(S-1101, 약 30 m³) · 수위계 LT-1101 · 이송펌프 PU-1101 → 1차 pH 조정조(S-1102)'},
    {key: 'react', nm: '1·2차 반응·중화', units: ['S-1102', 'S-1103', 'S-1104', 'S-1105', 'S-1106'], cx: -3.6, cz: 0, span: 22.5, yaw: 0.46, pitch: 0.52, desc: '1차 pH 조정조(S-1102) · 1차 반응조(S-1103, FeCl₃) · 2차 반응조(S-1104) · 2차 pH 조정조(S-1105, CaCl₂·NaOH·H₂SO₄) · 응집조(S-1106)'},
    {key: 'clarify', nm: '침전조', units: ['S-1107'], cx: 12.8, cz: 0, span: 11.5, yaw: 0.78, pitch: 0.58, desc: '침전조(S-1107, 원형 스크레이퍼 RD-1101) · 슬러지 인발 → S-1501'},
    {key: 'filter', nm: '여과시설', units: ['C-1401', 'C-1402'], cx: 18.6, cz: 0, span: 9.5, yaw: 0.66, pitch: 0.54, desc: '샌드필터 C-1401 · 활성탄필터 C-1402 · 여과 12 m³/hr'},
    {key: 'outlet', nm: '방류시설', units: ['S-1401', 'OUTLET'], cx: 26.4, cz: 0, span: 13.5, yaw: 1.02, pitch: 0.50, desc: '방류수조(재이용수) S-1401 · 방류펌프 G-1401A/B · TMS(AT-1401/AT-1402/FT-1401)'},
    {key: 'aux', nm: '보조설비', units: ['D-1701', 'D-1702', 'D-1703', 'D-1704', 'BL-1601', 'S-1501', 'DH-1501'], cx: -4.8, cz: 8.8, span: 20, yaw: 0.34, pitch: 0.50, desc: '약품 탱크(D-1701~1704) · 송풍기(BL-1601) · 슬러지 저류조(S-1501) → 탈수기(DH-1501)'}
  ];
  /* DEEP FOREST HMI — 종합 관제 6개 공정 구역 필터(1클릭)용 구역 정의: procDef('zone:*') 로 카메라 포커스 */
  var ZONE_PROC = [
    {key: 'zone:inlet', nm: '유입·집수', units: ['INLET', 'S-1101'], cx: -22.0, cz: 0, span: 13.5, yaw: 0.34, pitch: 0.52, desc: 'HF 폐수 유입 → 스크린 SC-1101 → 집수조 S-1101'},
    {key: 'zone:react', nm: '1·2차 반응', units: ['S-1102', 'S-1103', 'S-1104', 'S-1105'], cx: -5.2, cz: 0, span: 20.0, yaw: 0.42, pitch: 0.52, desc: '1차 pH 조정 S-1102 → 1차 반응 S-1103 → 2차 반응 S-1104 → 2차 pH 조정 S-1105'},
    {key: 'zone:settle', nm: '응집·침전', units: ['S-1106', 'S-1107'], cx: 9.6, cz: 0, span: 15.0, yaw: 0.62, pitch: 0.56, desc: '응집조 S-1106 → 최종침전조 S-1107'},
    {key: 'zone:outlet', nm: '여과·방류', units: ['C-1401', 'C-1402', 'S-1401', 'OUTLET'], cx: 23.6, cz: 0, span: 18.0, yaw: 0.92, pitch: 0.54, desc: '샌드필터 C-1401 · 활성탄필터 C-1402 → 방류수조 S-1401 → 재이용수 OUTLET'},
    {key: 'zone:aux', nm: '약품·슬러지', units: ['D-1701', 'D-1702', 'D-1703', 'D-1704', 'BL-1601', 'S-1501', 'DH-1501'], cx: 2.6, cz: 6.2, span: 30.0, yaw: 0.40, pitch: 0.62, desc: '약품 탱크 D-1701~D-1704 · 송풍기 BL-1601 · 슬러지 저류조 S-1501 → 탈수기 DH-1501'}
  ];
  function procDef(k) { if (k === 'machines') k = 'aux'; for (var i = 0; i < TW_PROC.length; i++) if (TW_PROC[i].key === k) return TW_PROC[i]; for (var z = 0; z < ZONE_PROC.length; z++) if (ZONE_PROC[z].key === k) return ZONE_PROC[z]; return null; }
  var PROC_UNITS = (function () { var o = {}; TW_PROC.forEach(function (p) { p.units.forEach(function (id) { o[id] = p.key; }); }); return o; })();
  function unitProc(id) { return PROC_UNITS[id] || 'aux'; }
  var T3_VIEW_LIST = [['overview', '전체 공정'], ['inlet', '유입·집수조'], ['equal', 'HF 집수조'], ['react', '1·2차 반응·중화'], ['clarify', '침전조'], ['filter', '여과시설'], ['outlet', '방류시설'], ['aux', '보조설비']];
  var T3_VIEW_PRESETS = {
    iso: { yaw: 0.72, pitch: 0.54, zoom: 1 },
    front: { yaw: 0.0, pitch: 0.20, zoom: 1.02 },
    side: { yaw: Math.PI / 2, pitch: 0.18, zoom: 1.02 },
    top: { yaw: 0.0001, pitch: 1.45, zoom: 1.0 }
  };
  var IES_FOCUS = {
    chem: {unit: 'D-1701'}, overflow: {unit: 'S-1101'}, pipe: {cx: 10.6, cz: 0, span: 13},
    power: {overview: true}, flow: {cx: 14.6, cz: 0, span: 13}, chemuse: {cx: -9.95, cz: 8.8, span: 12}, pump: {unit: 'OUTLET'},
    influent_shock: {unit: 'S-1101'}, neutralization_lag: {unit: 'S-1105'}, blower_perf: {unit: 'BL-1601'}
  };
  var T3_SEV = { normal: 0x23C99A, caution: 0xF4B74B, warning: 0xF4B74B, danger: 0xF05260, unknown: 0x7d97b3 };
  function t3SevColor(sev) { return T3_SEV[sev] != null ? T3_SEV[sev] : T3_SEV.normal; }

/* ═══════════ 3D REALITY KIT (High 전용) — 절차적 PMREM 환경 + PBR CanvasTexture + 접지 AO ═══════════
   · 외부 HDR/CDN 없이 100% 로컬·인라인 절차 생성(CanvasTexture + PMREMGenerator.fromScene).
   · High/Medium 빌드에서만 생성해 적용한다(Low 빌드에서는 호출하지 않아 예산·동작 100% 보존). */
function envRealityKit(T, renderer){
  var K = { envRT: null, tex: [], clones: [] };
  function cvs(w, h){ var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function hash2(ix, iy, s){ var n = Math.sin(ix * 127.1 + iy * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); }
  /* 주기성 value-noise — 캔버스 경계에서 끊김 없이 타일링 */
  function vnoise(u, v, f, seed){
    var x = u * f, y = v * f, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    var i0 = ((x0 % f) + f) % f, j0 = ((y0 % f) + f) % f, i1 = (i0 + 1) % f, j1 = (j0 + 1) % f;
    var a = hash2(i0, j0, seed), b = hash2(i1, j0, seed), c = hash2(i0, j1, seed), d = hash2(i1, j1, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(u, v, f, seed, oct){
    var s = 0, amp = 0.5, fr = f, norm = 0;
    for (var o = 0; o < (oct || 3); o++){ s += amp * vnoise(u, v, fr, seed + o * 17); norm += amp; amp *= 0.5; fr *= 2; }
    return s / norm;
  }
  var maxAn = 4; try { maxAn = Math.min(4, renderer.capabilities.getMaxAnisotropy()); } catch (e0) {}
  function mkTex(c, srgb){
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (srgb && T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = maxAn;
    K.tex.push(t); return t;
  }
  function greyPix(data, i, l, r, g, b, a){ data[i] = Math.max(0, Math.min(255, l * (r == null ? 1 : r))); data[i + 1] = Math.max(0, Math.min(255, l * (g == null ? 1 : g))); data[i + 2] = Math.max(0, Math.min(255, l * (b == null ? 1 : b))); data[i + 3] = a == null ? 255 : a; }
  function bake(w, h, fn){
    var c = cvs(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) fn(d, (y * w + x) * 4, (x + 0.5) / w, (y + 0.5) / h, x, y);
    g.putImageData(im, 0, 0); return c;
  }

  /* ── 1) 콘크리트 수조·바닥 — 미세 입자·줄눈·습윤 패치(반사) (albedo/roughness/bump) ── */
  (function(){
    var N = 256;
    var alb = bake(N, N, function(d, i, u, v, x, y){
      var n1 = fbm(u, v, 4, 11, 4), n2 = fbm(u, v, 28, 23, 2), sp = hash2(x, y, 7);
      var wet = Math.max(0, Math.min(1, (fbm(u, v, 3, 151, 3) - 0.60) * 4.2));
      var l = 0.66 + 0.28 * n1 + 0.12 * (n2 - 0.5) + (sp > 0.965 ? 0.12 : (sp < 0.035 ? -0.16 : 0));
      var px = x % 128, py = y % 128;
      var jd = Math.min(px, 128 - px, py, 128 - py);
      if (jd < 2) l *= 0.44; else if (jd < 5) l *= 0.76; else if (jd < 9) l *= 0.92;
      l += (vnoise(u, v, 36, 41) - 0.5) * 0.05;
      l *= (1 - 0.24 * wet);
      var b = 248 + (Math.max(0, Math.min(1, l)) - 0.76) * 60;
      greyPix(d, i, b, b * 0.995, b * 0.985 + 2, 255);
    });
    var bmp = bake(N, N, function(d, i, u, v, x, y){
      var h = 0.55 + 0.22 * fbm(u, v, 20, 61, 3) + 0.14 * (hash2(x, y, 13) - 0.5);
      var px = x % 128, py = y % 128, jd = Math.min(px, 128 - px, py, 128 - py);
      if (jd < 2) h -= 0.38; else if (jd < 5) h -= 0.12;
      var b = Math.max(0, Math.min(255, h * 255)); greyPix(d, i, b, b, b, 255);
    });
    var rgh = bake(N, N, function(d, i, u, v, x, y){
      var wet = Math.max(0, Math.min(1, (fbm(u, v, 3, 151, 3) - 0.60) * 4.2));
      var r = 0.80 + 0.20 * fbm(u, v, 6, 71, 3) + 0.06 * (fbm(u, v, 40, 73, 2) - 0.5);
      var px = x % 128, py = y % 128, jd = Math.min(px, 128 - px, py, 128 - py);
      if (jd < 3) r = 0.98;
      r = r * (1 - 0.55 * wet);
      var b = Math.max(0, Math.min(255, r * 255)); greyPix(d, i, b, b, b, 255);
    });
    K.concrete = { map: mkTex(alb, true), bump: mkTex(bmp, false), rough: mkTex(rgh, false) };
  })();

  /* ── 1b) 아스팔트 — 외곽 지반·진입로 (미세 골재 + 균열 + 마모) ── */
  (function(){
    var N = 256;
    var alb = bake(N, N, function(d, i, u, v, x, y){
      var sp = hash2(x, y, 707), sp2 = fbm(u, v, 46, 701, 2), patch = fbm(u, v, 3, 709, 3);
      var crack = Math.abs(vnoise(u, v, 5, 711) - 0.5);
      var l = 0.52 + 0.26 * (sp2 - 0.5) + (sp > 0.955 ? 0.16 : (sp < 0.045 ? -0.12 : 0)) + 0.18 * (patch - 0.5);
      if (crack < 0.012) l *= 0.55;
      var l2 = Math.max(0, Math.min(1, l));
      greyPix(d, i, l2 * 252, l2 * 250, l2 * 248, 255);
    });
    var bmp = bake(N, N, function(d, i, u, v, x, y){
      var h = 0.5 + 0.30 * (hash2(x, y, 713) - 0.5) + 0.18 * (fbm(u, v, 44, 715, 2) - 0.5);
      var b = Math.max(0, Math.min(255, h * 255)); greyPix(d, i, b, b, b, 255);
    });
    var rgh = bake(N, N, function(d, i, u, v, x, y){
      var wear = fbm(u, v, 4, 717, 2);
      var r = 0.86 + 0.10 * (hash2(x, y, 719) - 0.5) - 0.16 * Math.max(0, wear - 0.55);
      var b = Math.max(0, Math.min(255, r * 255)); greyPix(d, i, b, b, b, 255);
    });
    K.asphalt = { map: mkTex(alb, true), bump: mkTex(bmp, false), rough: mkTex(rgh, false) };
  })();

  /* ── 2) 브러시드 스테인리스 — 배관·펌프·블로워·난간 (albedo/roughness/bump) ── */
  (function(){
    var N = 256;
    var alb = bake(N, N, function(d, i, u, v, x, y){
      var streak = vnoise(0.5, v, 110, 5), band = vnoise(0.5, v, 11, 9), slow = vnoise(u, v, 2, 15);
      var scr = Math.abs(vnoise(u, v, 17, 19) - 0.5) < 0.008 ? 0.10 : 0;
      var l = 0.74 + 0.20 * streak + 0.13 * band + 0.05 * slow + scr;
      greyPix(d, i, l * 255, l * 255, (l + 0.015) * 255, 255);
    });
    var bmp = bake(N, N, function(d, i, u, v){
      var h = 0.5 + 0.35 * (vnoise(0.5, v, 110, 25) - 0.5) + 0.12 * (vnoise(0.5, v, 23, 27) - 0.5);
      var b = h * 255; greyPix(d, i, b, b, b, 255);
    });
    var rgh = bake(N, N, function(d, i, u, v, x, y){
      var r = 0.62 + 0.34 * vnoise(0.5, v, 64, 35) + 0.10 * vnoise(0.5, v, 8, 37);
      var b = Math.max(0, Math.min(255, r * 255)); greyPix(d, i, b, b, b, 255);
    });
    K.steel = { map: mkTex(alb, true), bump: mkTex(bmp, false), rough: mkTex(rgh, false) };
  })();

  /* ── 3) 도장 강재(탱크·하우징) — 오렌지필 요철 + 세로 흘림 얼룩 (albedo/roughness/bump) ── */
  (function(){
    var N = 128;
    var alb = bake(N, N, function(d, i, u, v, x, y){
      var run = vnoise(u * 0.2, v, 30, 85);
      var l = 0.85 + 0.11 * fbm(u, v, 36, 81, 2) + 0.06 * (fbm(u, v, 6, 83, 3) - 0.5) - 0.08 * Math.max(0, run - 0.62);
      greyPix(d, i, l * 255, l * 255, l * 255, 255);
    });
    var bmp = bake(N, N, function(d, i, u, v){
      var h = 0.5 + 0.24 * (fbm(u, v, 48, 86, 2) - 0.5) + 0.12 * (fbm(u, v, 14, 88, 2) - 0.5);
      var b = Math.max(0, Math.min(255, h * 255)); greyPix(d, i, b, b, b, 255);
    });
    var rgh = bake(N, N, function(d, i, u, v){
      var r = 0.70 + 0.22 * fbm(u, v, 28, 87, 2) + 0.10 * fbm(u, v, 5, 89, 2);
      var b = Math.max(0, Math.min(255, r * 255)); greyPix(d, i, b, b, b, 255);
    });
    K.paint = { map: mkTex(alb, true), bump: mkTex(bmp, false), rough: mkTex(rgh, false) };
  })();

  /* ── 4) 반투명 수면 잔물결 — caustic 알베도 + 물결 bump ── */
  (function(){
    var N = 256, TAU = Math.PI * 2;
    var alb = bake(N, N, function(d, i, u, v){
      var w = Math.sin(TAU * (u * 2 + v * 1 + 0.18 * Math.sin(TAU * v * 2)));
      var w2 = Math.sin(TAU * (u * 3 - v * 2 + 0.22 * Math.sin(TAU * u)));
      var w3 = Math.sin(TAU * (u * 5 + v * 3));
      var l = 0.78 + 0.15 * w * w2 + 0.09 * w3 + 0.05 * (fbm(u, v, 8, 131, 2) - 0.5);
      greyPix(d, i, l * 235, l * 245, Math.min(255, l * 255), 255);
    });
    var bmp = bake(N, N, function(d, i, u, v){
      var h = 0.5 + 0.19 * Math.sin(TAU * (u * 2 + v * 1)) + 0.14 * Math.sin(TAU * (u * 3 - v * 2)) + 0.08 * Math.sin(TAU * (u * 5 + v * 3)) + 0.06 * (fbm(u, v, 6, 141, 2) - 0.5);
      var b = Math.max(0, Math.min(255, h * 255)); greyPix(d, i, b, b, b, 255);
    });
    K.water = { map: mkTex(alb, true), bump: mkTex(bmp, false) };
  })();

  /* ── 5) 접지 AO 데칼 — 부드러운 방사형 그라디언트(바닥 접촉 그림자) ── */
  (function(){
    var c = cvs(128, 128), g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,0.90)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.56)');
    grd.addColorStop(0.78, 'rgba(255,255,255,0.16)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; K.tex.push(t); K.ao = t;
  })();

  /* 텍스처 복제 + 반복 설정(지면·패드처럼 UV 0..1 인 메시용) */
  K.cloneTex = function(t, rx, ry){
    var c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); K.clones.push(c); return c;
  };
  K.fit = function(t, rx, ry){ var c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); K.clones.push(c); return c; };

  /* ── 6) 절차적 스튜디오/플랜트 환경맵 — PMREMGenerator.fromScene (HDR 스트립 라이트) ── */
  K.buildEnv = function(){
    try {
      var s = new T.Scene();
      var geo = new T.BoxGeometry(1, 1, 1), geos = [geo], mats = [];
      function panel(w, h, d, x, y, z, r, g, b, ry){
        var mm = new T.MeshBasicMaterial({ color: new T.Color(r, g, b) }); mats.push(mm);
        var m = new T.Mesh(geo, mm); m.scale.set(w, h, d); m.position.set(x, y, z); if (ry) m.rotation.y = ry; s.add(m); return m;
      }
      /* 어두운 산업용 홀 셸 */
      var sg = new T.BoxGeometry(64, 38, 64); geos.push(sg);
      var sm = new T.MeshBasicMaterial({ color: new T.Color(0.016, 0.028, 0.042), side: T.BackSide }); mats.push(sm);
      s.add(new T.Mesh(sg, sm));
      /* 천장 스트립 라이트 — 따뜻한 키 + 중립 + 쿨 틸 (HDR 값) */
      panel(34, 0.5, 2.4, 0, 15.5, 5, 4.2, 3.5, 2.6);
      panel(34, 0.4, 1.1, 0, 15.5, -6, 2.2, 2.5, 2.9);
      panel(30, 0.45, 1.6, -8, 13.5, -1, 0.8, 2.1, 2.3, 0.42);
      /* 벽면 소프트 패널 — 틸 창측(+X) · 쿨 백(-Z) · 웜 반사(-X) */
      panel(0.35, 10, 26, 24, 4.5, 0, 0.5, 1.25, 1.4);
      panel(22, 4.0, 0.35, 0, 4.5, -28, 0.4, 0.95, 1.15);
      panel(0.35, 6, 20, -28, 3.5, 6, 1.15, 0.8, 0.55);
      /* 갠트리 램프 점광원 — 금속 하이라이트 스파클 */
      for (var i = 0; i < 7; i++) panel(1.8, 0.35, 0.6, -20 + i * 6.6, 11.5 - (i % 2) * 1.2, 11 - i * 3.2, 3.2, 2.9, 2.5);
      /* 바닥 바운스(짙은 틸) */
      panel(48, 0.3, 48, 0, -11, 0, 0.05, 0.10, 0.11);
      var pm = new T.PMREMGenerator(renderer);
      try { if (pm.compileCubemapShader) pm.compileCubemapShader(); } catch (e1) {}
      K.envRT = pm.fromScene(s, 0.04, 0.1, 120);
      try { pm.dispose(); } catch (e2) {}
      s.traverse(function(o){ if (o.material && o.material.dispose) { try { o.material.dispose(); } catch (e3) {} } });
      geos.forEach(function(g){ try { g.dispose(); } catch (e4) {} });
    } catch (e) { K.envRT = null; }
    return K.envRT;
  };
  K.dispose = function(){
    try { if (K.envRT && K.envRT.dispose) K.envRT.dispose(); } catch (e0) {}
    K.envRT = null;
    for (var i = 0; i < K.tex.length; i++) { try { K.tex[i].dispose(); } catch (e1) {} }
    for (var j = 0; j < K.clones.length; j++) { try { K.clones[j].dispose(); } catch (e2) {} }
    K.tex = []; K.clones = [];
  };
  return K;
}

  function t3PalHexMix(hex, k, addHex) {
    var ar = (addHex >> 16) & 255, ag = (addHex >> 8) & 255, ab = addHex & 255;
    var r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * k + ar)));
    var g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * k + ag)));
    var b = Math.max(0, Math.min(255, Math.round((hex & 255) * k + ab)));
    return (r << 16) | (g << 8) | b;
  }
  /* [2027-01-02] 주간/야간 관제 프리셋 — 기본(야간 관제)은 기존 팔레트 그대로, 주간 밝게는 배경·조명·안개(하늘)만 경량 전환 */
  function t3PresetPal(p, kind) {
    if (X.preset !== 'day') return p;
    if (kind === 'light') { p.bg = 0xe3effa; p.bgTop = 0xffffff; p.hemiI = 1.02; p.dirI = 2.95; p.dir2I = 0.78; p.rimI = 1.05; }
    else {
      p.bg = t3PalHexMix(p.bg, 1.0, 0x27493f); p.bgTop = t3PalHexMix(p.bgTop, 1.5, 0x24665a);
      p.hemiI = p.hemiI * 1.46; p.dirI = p.dirI * 1.32; p.dir2I = p.dir2I * 1.50; p.rimI = p.rimI * 1.28;
    }
    return p;
  }
  function t3Palette() {
    var holo = X.style !== 'cad';
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (holo) return t3PresetPal({
      bg: 0x071412, bgTop: 0x0d2823, ground: 0x0a1d19, pad: 0x132f29, grid: 0x1f5c4f, grid2: 0x123a32,
      concrete: 0x2c463f, metal: 0x607f75, accent: 0x34D399, rail: 0xd9a441, dark: 0x0f2722,
      water: 0x17604f, waterEm: 0x23C99A, chem: 0xd9a441,
      pipe: 0x2f6b60, pipeW: 0x4fae96, pipeC: 0xc98f3a, pipeS: 0x8f7654, pipeA: 0x6fd0b4,
      hemi: 0x9fd8c6, hemiG: 0x081a16, hemiI: 0.9, dirC: 0xfff2df, dirI: 2.55, dir2C: 0x7fd8bf, dir2I: 0.75,
      rimC: 0x5FBF9F, rimI: 1.15, glow: 0.55
    }, 'holo');
    if (dark) return t3PresetPal({
      bg: 0x0b1a17, bgTop: 0x142e28, ground: 0x102420, pad: 0x17322b, grid: 0x28564b, grid2: 0x1a3a33,
      concrete: 0x4a665e, metal: 0x84a398, accent: 0x34D399, rail: 0xd9a441, dark: 0x1a332d,
      water: 0x1a6b5b, waterEm: 0x23C99A, chem: 0xd9a441,
      pipe: 0x3b6e64, pipeW: 0x5fb59e, pipeC: 0xd9a441, pipeS: 0xa88a5e, pipeA: 0x7fd8bf,
      hemi: 0xa8d4c6, hemiG: 0x18302a, hemiI: 0.85, dirC: 0xfff2df, dirI: 2.45, dir2C: 0x7fd8bf, dir2I: 0.72,
      rimC: 0x5FBF9F, rimI: 1.0, glow: 0.5
    }, 'dark');
    return t3PresetPal({
      bg: 0xdbe8f3, bgTop: 0xf7fbff, ground: 0xc6d8e8, pad: 0xd8e6f1, grid: 0x93b4d0, grid2: 0xbdd3e5,
      concrete: 0xb6c9dd, metal: 0x88a4be, accent: 0x0b86c9, rail: 0xd97706, dark: 0x4f6a80,
      water: 0x2389c4, waterEm: 0x0b8fd8, chem: 0xf59e0b,
      pipe: 0x6f94b4, pipeW: 0x22b8f0, pipeC: 0xf59e0b, pipeS: 0x9a7a58, pipeA: 0x34D399,
      hemi: 0xffffff, hemiG: 0x7f97ad, hemiI: 0.8, dirC: 0xfff7e8, dirI: 2.75, dir2C: 0xcfe6f7, dir2I: 0.65,
      rimC: 0xffffff, rimI: 0.9, glow: 0.35
    }, 'light');
  }
  function t3DashTexture() {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 128; c.height = 16;
    var g = c.getContext('2d');
    g.clearRect(0, 0, 128, 16);
    var grd = g.createLinearGradient(0, 0, 128, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.16, 'rgba(255,255,255,0)');
    grd.addColorStop(0.34, 'rgba(255,255,255,1)'); grd.addColorStop(0.62, 'rgba(255,255,255,1)');
    grd.addColorStop(0.80, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    for (var y = 0; y < 16; y++) { g.globalAlpha = Math.max(0.12, Math.sin(Math.PI * (y + 0.5) / 16)); g.fillRect(0, y, 128, 1); }
    g.globalAlpha = 1;
    var tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.ClampToEdgeWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  function t3WaterTexture() {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var g = c.getContext('2d');
    g.fillStyle = '#b9e6ff'; g.fillRect(0, 0, 128, 128);
    for (var i = 0; i < 16; i++) {
      g.strokeStyle = 'rgba(255,255,255,' + (0.22 + (i % 3) * 0.12) + ')'; g.lineWidth = 1.5 + (i % 2);
      g.beginPath();
      for (var x = 0; x <= 128; x += 8) {
        var y = i * 8 + 2 + Math.sin((x / 128) * Math.PI * 2 + i * 0.9) * 3.2;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function t3RadialTexture() {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)'); grd.addColorStop(0.42, 'rgba(255,255,255,0.30)');
    grd.addColorStop(0.75, 'rgba(255,255,255,0.07)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function t3ShadowTexture() {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.34)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  /* ---- v3.7 이상 설비 서치라이트 광선 기둥(Volumetric Light Beam Cone) 공용 자산 ----
     · 상단 좁고 하단 넓은 개방 원뿔(밑면 y=0 · 높이 1) — 빔마다 scale(r, h, r)로 재사용해 지오메트리 1개 공유
     · 그라데이션 텍스처: 지면(v=0)이 가장 밝고 위(꼭대기)로 갈수록 투명 → 입체 빛기둥(AdditiveBlending) */
  function t3BeamGradientTex() {
    if (t3BeamGradientTex._t) return t3BeamGradientTex._t;
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 8; c.height = 128;
    var g = c.getContext('2d');
    var grd = g.createLinearGradient(0, 128, 0, 0);
    grd.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.16, 'rgba(255,255,255,0.72)');
    grd.addColorStop(0.46, 'rgba(255,255,255,0.30)');
    grd.addColorStop(0.78, 'rgba(255,255,255,0.10)');
    grd.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = grd; g.fillRect(0, 0, 8, 128);
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = T.ClampToEdgeWrapping; t.wrapT = T.ClampToEdgeWrapping;
    t3BeamGradientTex._t = t;
    return t;
  }
  function t3BeamGeo() {
    if (!t3BeamGeo._g) {
      var T = window.THREE;
      var g = new T.CylinderGeometry(0.16, 1.0, 1.0, 28, 1, true);
      g.translate(0, 0.5, 0);
      t3BeamGeo._g = g;
    }
    return t3BeamGeo._g;
  }
  function t3BeamQuadGeo() {
    if (!t3BeamQuadGeo._g) t3BeamQuadGeo._g = new window.THREE.PlaneGeometry(1, 1);
    return t3BeamQuadGeo._g;
  }
  /* 모드별 빔 밝기·맥동 — danger/ies(적색 강한 펄스) · warn/caution(황·주황 완만) · safe(청록 호흡) */
  var BEAM_MODE = {
    danger:  { o: 0.50, i: 0.60, d: 0.62, t: 0.85, sp: 5.4, amin: 0.28 },
    ies:     { o: 0.54, i: 0.58, d: 0.66, t: 0.90, sp: 5.0, amin: 0.30 },
    warn:    { o: 0.44, i: 0.46, d: 0.50, t: 0.75, sp: 3.6, amin: 0.40 },
    caution: { o: 0.44, i: 0.46, d: 0.52, t: 0.75, sp: 3.0, amin: 0.42 },
    safe:    { o: 0.30, i: 0.26, d: 0.34, t: 0.55, sp: 1.7, amin: 0.55 }
  };
  var BEAM_COL = { danger: 0xF05260, ies: 0xF05260, warn: 0xF4B74B, caution: 0xF4B74B, safe: 0x2BB894 };

  /* ═══════════ [2027-01-02] PC High 전용 3D FX — 평면 반사 셰이더 · 대기 산란(Sky Haze) · 미세 기포/수면 입자 ═══════════
     · ctx.lowLod=false · forceLow=false(PC High)에서만 생성 — Low LOD·모바일·소프트웨어 GL 미생성(자동 OFF).
     · 추가 드로우콜: 평면 반사 1 + 하늘 1 + 입자 1 = +3 · 외부 텍스처/HDR 0(순수 경량 GLSL). */
  function t3FxRng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function t3FxFloorMat(T, pal) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uStrength: { value: X.preset === 'day' ? 0.24 : 0.21 },
        uColA: { value: new T.Color(pal.water != null ? pal.water : 0x17604f) },
        uColB: { value: new T.Color(pal.accent != null ? pal.accent : 0x34D399) },
        uSun: { value: new T.Vector3(-0.44, 0.79, 0.42) },
        uCenter: { value: new T.Vector2(2.4, 0.6) }, uSize: { value: new T.Vector2(40, 23) }
      },
      vertexShader: 'varying vec3 vW;\nvoid main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'uniform float uTime; uniform float uStrength;',
        'uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uSun;',
        'uniform vec2 uCenter; uniform vec2 uSize;',
        'varying vec3 vW;',
        'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
        'float vn(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
        'void main(){',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  float ndv = clamp(V.y, 0.0, 1.0);',
        '  float fres = pow(1.0 - ndv, 2.5);',
        '  vec2 p = vW.xz;',
        '  float n1 = vn(p * 0.21 + vec2(uTime * 0.018, 0.0));',
        '  float n2 = vn(p * 0.53 - vec2(0.0, uTime * 0.022));',
        '  float wet = 0.40 + 0.60 * smoothstep(0.30, 0.80, n1 * 0.62 + n2 * 0.38);',
        '  vec2 ld = normalize(uSun.xz + vec2(0.0001));',
        '  float lane = 0.5 + 0.5 * sin(dot(p, vec2(-ld.y, ld.x)) * 0.52 + uTime * 0.14);',
        '  float sheen = pow(lane, 3.0) * 0.55 + 0.45 * (0.5 + 0.5 * sin(p.x * 0.29 - p.y * 0.23 + uTime * 0.20));',
        '  float mask = smoothstep(1.12, 0.06, length((p - uCenter) / uSize));',
        '  vec3 col = mix(uColA, uColB, 0.30 + 0.34 * fres);',
        '  float a = (0.16 + 0.84 * fres) * wet * (0.52 + 0.48 * sheen) * mask * uStrength;',
        '  gl_FragColor = vec4(col * (0.72 + 0.55 * fres), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }
  function t3FxSkyMat(T, pal) {
    var cTop = new T.Color(pal.bgTop != null ? pal.bgTop : pal.bg);
    var cHor = new T.Color(pal.bg != null ? pal.bg : 0x071412);
    var cSun = new T.Color(pal.dirC != null ? pal.dirC : 0xfff2df);
    var cGlow = new T.Color(pal.accent != null ? pal.accent : 0x34D399);
    return new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { uTop: { value: cTop }, uHor: { value: cHor }, uSunCol: { value: cSun }, uGlow: { value: cGlow },
        uSun: { value: new T.Vector3(-0.62, 0.20, 0.76).normalize() }, uTime: { value: 0 }, uDay: { value: X.preset === 'day' ? 1 : 0 } },
      vertexShader: 'varying vec3 vDir;\nvoid main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunCol; uniform vec3 uGlow; uniform vec3 uSun; uniform float uTime; uniform float uDay;',
        'varying vec3 vDir;',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float up = pow(clamp(d.y, 0.0, 1.0), 0.62);',
        '  vec3 col = mix(uHor, uTop, up);',
        '  float band = exp(-abs(d.y + 0.015) * (uDay > 0.5 ? 6.5 : 9.5));',
        '  float az = 0.55 + 0.45 * sin(atan(d.z, d.x) * 3.0 + uTime * 0.05);',
        '  col += uGlow * band * (0.14 + 0.10 * uDay) * az;',
        '  float sd = max(dot(d, normalize(uSun)), 0.0);',
        '  col += uSunCol * (pow(sd, 10.0) * (0.20 + 0.22 * uDay) + pow(sd, 48.0) * 0.24) * band;',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }
  function t3FxParticleMat(T, pal, pix) {
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uPix: { value: pix },
        uColBubble: { value: new T.Color(pal.waterEm != null ? pal.waterEm : 0x23C99A) },
        uColSpark: { value: new T.Color(0xe8fff8) }, uOp: { value: X.preset === 'day' ? 0.82 : 0.92 }
      },
      vertexShader: [
        'uniform float uTime; uniform float uPix;',
        'attribute float aSeed; attribute float aSize; attribute float aRise; attribute float aKind;',
        'varying float vA; varying float vK;',
        'void main(){',
        '  vec3 p = position;',
        '  float t = fract(aSeed + uTime * (aKind < 0.5 ? (0.20 + 0.14 * fract(aSeed * 7.1)) : (0.30 + 0.22 * fract(aSeed * 9.3))));',
        '  if (aKind < 0.5) {',
        '    p.y += t * aRise;',
        '    p.x += sin(t * 12.566 + aSeed * 30.0) * (0.05 + 0.05 * fract(aSeed * 5.3)) * t;',
        '    p.z += cos(t * 10.472 + aSeed * 21.0) * (0.04 + 0.04 * fract(aSeed * 3.7)) * t;',
        '  } else {',
        '    p.y += 0.035 * sin(uTime * 2.1 + aSeed * 40.0);',
        '    p.x += 0.045 * sin(uTime * 0.65 + aSeed * 17.0);',
        '  }',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  float sizeK = aKind < 0.5 ? (0.55 + 0.65 * t) : (0.62 + 0.50 * (0.5 + 0.5 * sin(uTime * 3.2 + aSeed * 50.0)));',
        '  gl_PointSize = clamp(aSize * sizeK * uPix / max(1.0, -mv.z), 1.0, 26.0);',
        '  vA = aKind < 0.5 ? smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.72, 1.0, t)) : (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 4.0 + aSeed * 60.0)));',
        '  vK = aKind;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColBubble; uniform vec3 uColSpark; uniform float uOp;',
        'varying float vA; varying float vK;',
        'void main(){',
        '  vec2 c = gl_PointCoord - 0.5;',
        '  float d = length(c);',
        '  if (d > 0.5) discard;',
        '  float core = smoothstep(0.5, 0.06, d);',
        '  float rim = smoothstep(0.44, 0.30, d) * smoothstep(0.14, 0.30, d);',
        '  float a = (vK < 0.5 ? core * 0.50 + rim * 0.50 : core) * vA * uOp;',
        '  vec3 col = mix(uColBubble, uColSpark, vK);',
        '  gl_FragColor = vec4(col * (0.85 + 0.40 * core), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }
  /* High 전용 FX 그룹 생성 — t3Mount 에서 t3Sync 이후(수위 계산 후) 1회 호출 */
  function t3BuildFx(ctx) {
    if (!ctx || ctx.lowLod || ctx.forceLow || !window.THREE) return null;
    var T = window.THREE;
    var fx = { grp: new T.Group(), mats: [], geos: [] };
    fx.grp.name = 'TW_FX_HIGH';
    ctx.scene.add(fx.grp);
    /* ① 평면 반사 셰이더 — 딥 포레스트 & 틸 바닥 위 은은한 Fresnel/습윤 광택(가산 · 저강도) */
    try {
      var fgeo = new T.PlaneGeometry(110, 74, 1, 1); fgeo.rotateX(-Math.PI / 2);
      var fmat = t3FxFloorMat(T, ctx.pal);
      var fmesh = new T.Mesh(fgeo, fmat); fmesh.position.set(2.4, 0.046, 0.6); fmesh.renderOrder = 1; fmesh.name = 'TW_FX_FLOOR_REFLECT'; fmesh.frustumCulled = false;
      fx.grp.add(fmesh); fx.floor = fmat; fx.mats.push(fmat); fx.geos.push(fgeo);
    } catch (e1) {}
    /* ② 대기 산란(Sky Haze) — 부드러운 수평선 광채 셰이더 돔 */
    try {
      var sgeo = new T.SphereGeometry(430, 32, 16);
      var smat = t3FxSkyMat(T, ctx.pal);
      var smesh = new T.Mesh(sgeo, smat); smesh.position.set(2.4, 0, 0.6); smesh.renderOrder = -10; smesh.name = 'TW_FX_SKY_HAZE'; smesh.frustumCulled = false;
      fx.grp.add(smesh); fx.sky = smat; fx.mats.push(smat); fx.geos.push(sgeo);
    } catch (e2) {}
    /* ③ 미세 기포(폭기조 S-1103 · S-1104) + 수면 반짝임(방류수조 S-1401) — 단일 THREE.Points(1 DC) */
    try {
      var rnd = t3FxRng(20270102);
      var pos = [], aSeed = [], aSize = [], aRise = [], aKind = [];
      function pushP(x, y, z, seed, size, rise, kind) { pos.push(x, y, z); aSeed.push(seed); aSize.push(size); aRise.push(rise); aKind.push(kind); }
      [{ id: 'S-1103', n: 110, kind: 0 }, { id: 'S-1104', n: 110, kind: 0 }, { id: 'S-1401', n: 90, kind: 1 }].forEach(function (sp) {
        var u = ctx.units && ctx.units[sp.id]; if (!u || !u.def) return;
        var d = u.def, wy = (u.waterTargetY != null) ? u.waterTargetY : (d.h || 3) * 0.55;
        var hw = (d.w || 3) * 0.36, hd = (d.d || 3) * 0.36;
        for (var i = 0; i < sp.n; i++) {
          var x = d.x + (rnd() * 2 - 1) * hw, z = d.z + (rnd() * 2 - 1) * hd;
          if (sp.kind === 0) pushP(x, wy - 0.92 + rnd() * 0.15, z, rnd(), 0.85 + rnd() * 0.85, 0.95 + rnd() * 0.38, 0);
          else pushP(x, wy + 0.025 + rnd() * 0.03, z, rnd(), 0.80 + rnd() * 1.05, 0, 1);
        }
      });
      if (pos.length) {
        var pgeo = new T.BufferGeometry();
        pgeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        pgeo.setAttribute('aSeed', new T.Float32BufferAttribute(aSeed, 1));
        pgeo.setAttribute('aSize', new T.Float32BufferAttribute(aSize, 1));
        pgeo.setAttribute('aRise', new T.Float32BufferAttribute(aRise, 1));
        pgeo.setAttribute('aKind', new T.Float32BufferAttribute(aKind, 1));
        var pix = Math.max(200, (X.H || 700) * ((ctx.dpr || window.devicePixelRatio || 1)) * 0.62);
        var pmat = t3FxParticleMat(T, ctx.pal, pix);
        var pts = new T.Points(pgeo, pmat); pts.name = 'TW_FX_WATER_PARTICLES'; pts.renderOrder = 2; pts.frustumCulled = false;
        fx.grp.add(pts); fx.pts = pmat; fx.points = pts; fx.mats.push(pmat); fx.geos.push(pgeo);
      }
    } catch (e3) {}
    ctx.fx = fx;
    return fx;
  }

  /* ═══════════ [2027-01-02] 위험 히트맵 — 설비별 위험등급을 바닥 패드 색상으로 1클릭 표시(추가 드로우콜 0 · 기존 유닛 패드 재질만 전환) ═══════════ */
  var T3_HEAT_COL = { normal: 0x1f9e86, success: 0x1f9e86, caution: 0xf2c230, warning: 0xff8c2e, danger: 0xf2453a, unknown: 0x7b8b9a, nodata: 0x7b8b9a, stop: 0x7b8b9a };
  function t3HeatPad(unit) {
    try {
      if (!unit || !unit.pad || !unit.pad.material) return;
      var mat = unit.pad.material, pal = (T3 && T3.pal) || null;
      if (X.heatmap) {
        var sev = unit.sev || 'normal';
        var col = (T3_HEAT_COL[sev] != null) ? T3_HEAT_COL[sev] : T3_HEAT_COL.normal;
        if (mat.color && mat.color.setHex) mat.color.setHex(col);
        if (mat.emissive) { mat.emissive.setHex(col); mat.emissiveIntensity = 0.55; }
        mat.opacity = 0.95; mat.needsUpdate = true;
      } else if (pal) {
        if (mat.color && mat.color.setHex) mat.color.setHex(pal.pad);
        if (mat.emissive) { mat.emissive.setHex(0x000000); mat.emissiveIntensity = 0; }
        mat.opacity = 0.92; mat.needsUpdate = true;
      }
    } catch (e) {}
  }
  function applyHeatmap() {
    if (T3 && T3.units) { for (var k in T3.units) t3HeatPad(T3.units[k]); }
    var st = document.getElementById('tw-stage'); if (st) st.setAttribute('data-heat', X.heatmap ? '1' : '0');
  }
  function setHeatmap(on) {
    X.heatmap = (on == null) ? !X.heatmap : !!on;
    applyHeatmap();
    refreshBar();
    if (X.active && X.engine !== 'three') { try { sync(); } catch (e0) {} }
  }

  function t3BuildMaterials(ctx) {
    var T = window.THREE, pal = ctx.pal;
    function std(color, o) { return new T.MeshStandardMaterial(Object.assign({ color: color, metalness: 0.3, roughness: 0.55, envMapIntensity: 0.8 }, o || {})); }
    ctx.mats = {
      concrete: std(pal.concrete, { metalness: 0.04, roughness: 0.88, envMapIntensity: 0.35 }),
      metal: std(pal.metal, { metalness: 0.62, roughness: 0.34, envMapIntensity: 1.15 }),
      accent: std(pal.accent, { metalness: 0.4, roughness: 0.32, envMapIntensity: 0.9, emissive: pal.accent, emissiveIntensity: 0.24 }),
      rail: std(pal.rail, { metalness: 0.25, roughness: 0.5, envMapIntensity: 0.6 }),
      dark: std(pal.dark, { metalness: 0.3, roughness: 0.58, envMapIntensity: 0.55 }),
      beacon: std(0x23C99A, { metalness: 0.0, roughness: 0.3, emissive: 0x23C99A, emissiveIntensity: 1.25 }),
      /* [P0 2026-12-30] 상세부 암부 메탈(0x64788e) 공용 재질 — 기존 t3AddDetail 의 md 클론과 동일 값 */
      dmetal: std(0x64788e, { metalness: 0.6, roughness: 0.42, envMapIntensity: 1.15 })
    };
    ctx.twPulse = { value: 0 };
    ctx.twMats = t3BuildTwMats(ctx);
    if (ctx.kit) { try { twApplyReality(ctx, ctx.kit); } catch (eTW) {} }
  }
  /* High 전용 — 병합 클래스 재질(twAttr)에 절차적 PBR 텍스처(콘크리트·브러시드 스테인리스·도장 강재) 부착 */
  function twApplyReality(ctx, K){
    var tw = ctx.twMats; if (!tw || !K) return;
    function setM(m, map, bump, rough, rx, ry, envI, bumpS){
      if (!m) return;
      try {
        if (map) m.map = K.cloneTex(map, rx || 1, ry || 1);
        if (bump) { m.bumpMap = K.cloneTex(bump, rx || 1, ry || 1); m.bumpScale = bumpS || 0.4; }
        if (rough) m.roughnessMap = K.cloneTex(rough, rx || 1, ry || 1);
        if (envI != null) m.envMapIntensity = envI;
        m.needsUpdate = true;
      } catch (e) {}
    }
    setM(tw.concrete, K.concrete.map, K.concrete.bump, K.concrete.rough, 2, 2, 0.50, 0.66);
    setM(tw.metal, K.steel.map, K.steel.bump, K.steel.rough, 2, 2, 1.42, 0.24);
    setM(tw.dmetal, K.steel.map, K.steel.bump, K.steel.rough, 2, 2, 1.42, 0.24);
    setM(tw.flange, K.steel.map, K.steel.bump, K.steel.rough, 1.5, 1.5, 1.48, 0.18);
    setM(tw.pipe, K.steel.map, K.steel.bump, K.steel.rough, 1.5, 1.5, 1.16, 0.2);
    setM(tw.rail, K.paint.map, K.paint.bump, K.paint.rough, 2, 2, 0.84, 0.14);
    setM(tw.dark, K.paint.map, K.paint.bump, K.paint.rough, 2, 2, 0.60, 0.12);
    setM(tw.accent, K.paint.map, K.paint.bump, K.paint.rough, 3, 3, 0.92, 0.12);
    /* P1 금속성·거칠기 밸런스 — High 전용(병합 twAttr 재질) */
    try {
      tw.concrete.roughness = 0.94; tw.metal.metalness = 0.7; tw.metal.roughness = 0.3;
      tw.dmetal.metalness = 0.66; tw.dmetal.roughness = 0.34; tw.flange.metalness = 0.72; tw.flange.roughness = 0.28;
      tw.pipe.metalness = 0.52; tw.pipe.roughness = 0.36; tw.dark.metalness = 0.34; tw.rail.metalness = 0.3;
    } catch (eTm) {}
  }

  /* ============================================================ [P0 2026-12-30] IWAP 3D 드로우콜 최적화(278 → ≤150)
     · 설비 정적 메시(몸체·상세·협잡물조)·배관(본관+이음+플랜지)·밸브를 재질 클래스별 단일 지오메트리로 병합
     · 재질은 클래스당 1개(공유) — 설비별 알람색·선택 강조·IES·점멸·투명도는 정점 속성으로 표현해 기존 동작 그대로 유지
       aTwCol(확산색) · aTwEm/aTwEmI(발광색·강도) · aTwEmA(점멸 진폭 × uTwPulse) · aTwOp(투명도) */
  var T3_TW_DEF = {
    concrete: { metalness: 0.04, roughness: 0.88, envMapIntensity: 0.35 },
    metal:    { metalness: 0.62, roughness: 0.34, envMapIntensity: 1.15 },
    accent:   { metalness: 0.40, roughness: 0.32, envMapIntensity: 0.90 },
    rail:     { metalness: 0.25, roughness: 0.50, envMapIntensity: 0.60 },
    dark:     { metalness: 0.30, roughness: 0.58, envMapIntensity: 0.55 },
    dmetal:   { metalness: 0.60, roughness: 0.42, envMapIntensity: 1.15 },
    beacon:   { metalness: 0.00, roughness: 0.30, envMapIntensity: 0.80 },
    pipe:     { metalness: 0.40, roughness: 0.42, envMapIntensity: 0.80 },
    flange:   { metalness: 0.65, roughness: 0.32, envMapIntensity: 1.15 }
  };
  function t3AttrMat(T, def, pulse) {
    var m = new T.MeshStandardMaterial({ color: 0xffffff, metalness: def.metalness, roughness: def.roughness, envMapIntensity: def.envMapIntensity });
    m.name = 'twAttr';
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uTwPulse = pulse;
      sh.vertexShader = 'attribute vec3 aTwCol;\nattribute vec3 aTwEm;\nattribute float aTwEmI;\nattribute float aTwEmA;\nattribute float aTwOp;\nvarying vec3 vTwCol;\nvarying vec3 vTwEm;\nvarying float vTwEmI;\nvarying float vTwEmA;\nvarying float vTwOp;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvTwCol = aTwCol; vTwEm = aTwEm; vTwEmI = aTwEmI; vTwEmA = aTwEmA; vTwOp = aTwOp;');
      sh.fragmentShader = 'uniform float uTwPulse;\nvarying vec3 vTwCol;\nvarying vec3 vTwEm;\nvarying float vTwEmI;\nvarying float vTwEmA;\nvarying float vTwOp;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= vTwCol;')
          .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.a *= vTwOp;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance = vTwEm * (vTwEmI + vTwEmA * uTwPulse);');
    };
    m.customProgramCacheKey = function () { return 'twAttr'; };
    return m;
  }
  function t3BuildTwMats(ctx) {
    var T = window.THREE, out = {};
    for (var k in T3_TW_DEF) out[k] = t3AttrMat(T, T3_TW_DEF[k], ctx.twPulse);
    return out;
  }
  function t3Linear(hex) { var c = new window.THREE.Color(hex); return [c.r, c.g, c.b]; }
  /* 여러 메시의 지오메트리를 하나로 병합 — 정점 속성(위치·법선·UV·aTw*)과 삼각형별 설비ID(triU) 생성 */
  function t3MergeParts(parts) {
    var T = window.THREE, i, k, j, t;
    parts = (parts || []).filter(function (p) { return p && p.geo && p.geo.attributes && p.geo.attributes.position; });
    var totalV = 0, totalI = 0;
    for (i = 0; i < parts.length; i++) { var g0 = parts[i].geo; totalV += g0.attributes.position.count; totalI += g0.index ? g0.index.count : g0.attributes.position.count; }
    var posA = new Float32Array(totalV * 3), norA = new Float32Array(totalV * 3), uvA = new Float32Array(totalV * 2);
    var colA = new Float32Array(totalV * 3), emA = new Float32Array(totalV * 3), emIA = new Float32Array(totalV), emAA = new Float32Array(totalV), opA = new Float32Array(totalV);
    var idxA = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);
    var triU = new Array(Math.floor(totalI / 3));
    var triEq = new Array(Math.floor(totalI / 3));
    var offs = [], vOff = 0, iOff = 0, v3 = new T.Vector3(), nm = new T.Matrix3();
    for (i = 0; i < parts.length; i++) {
      var p = parts[i], g = p.geo, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, mtx = p.matrix || null, n = pos.count;
      if (mtx) nm.getNormalMatrix(mtx);
      var col = p.color || [1, 1, 1], em = p.em || [0, 0, 0], emI = (p.emI == null ? 0 : p.emI), amp = (p.amp == null ? 0 : p.amp), op = (p.op == null ? 1 : p.op);
      for (k = 0; k < n; k++) {
        var o3 = (vOff + k) * 3;
        v3.fromBufferAttribute(pos, k); if (mtx) v3.applyMatrix4(mtx);
        posA[o3] = v3.x; posA[o3 + 1] = v3.y; posA[o3 + 2] = v3.z;
        if (nor) { v3.fromBufferAttribute(nor, k); if (mtx) v3.applyMatrix3(nm).normalize(); norA[o3] = v3.x; norA[o3 + 1] = v3.y; norA[o3 + 2] = v3.z; } else { norA[o3 + 1] = 1; }
        if (uv) { uvA[(vOff + k) * 2] = uv.getX(k); uvA[(vOff + k) * 2 + 1] = uv.getY(k); }
        colA[o3] = col[0]; colA[o3 + 1] = col[1]; colA[o3 + 2] = col[2];
        emA[o3] = em[0]; emA[o3 + 1] = em[1]; emA[o3 + 2] = em[2];
        emIA[vOff + k] = emI; emAA[vOff + k] = amp; opA[vOff + k] = op;
      }
      var idx = g.index ? g.index.array : null, ic = idx ? g.index.count : n;
      for (j = 0; j < ic; j++) idxA[iOff + j] = (idx ? idx[j] : j) + vOff;
      for (t = 0; t < Math.floor(ic / 3); t++) { triU[Math.floor(iOff / 3) + t] = p.unitId || null; triEq[Math.floor(iOff / 3) + t] = p.eqTag || null; }
      offs.push({ start: vOff, count: n, unitId: p.unitId || null, eqTag: p.eqTag || null });
      vOff += n; iOff += ic;
    }
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(posA, 3));
    out.setAttribute('normal', new T.BufferAttribute(norA, 3));
    out.setAttribute('uv', new T.BufferAttribute(uvA, 2));
    out.setAttribute('aTwCol', new T.BufferAttribute(colA, 3));
    out.setAttribute('aTwEm', new T.BufferAttribute(emA, 3));
    out.setAttribute('aTwEmI', new T.BufferAttribute(emIA, 1));
    out.setAttribute('aTwEmA', new T.BufferAttribute(emAA, 1));
    out.setAttribute('aTwOp', new T.BufferAttribute(opA, 1));
    out.setIndex(new T.BufferAttribute(idxA, 1));
    out.computeBoundingSphere(); out.computeBoundingBox();
    return { geo: out, triU: triU, triEq: triEq, offs: offs };
  }
  function t3WriteEmis(r, col, intensity, amp) {
    if (!r || !r.geo) return;
    var at = r.geo.attributes; if (!at || !at.aTwEm) return;
    var e = at.aTwEm.array, iI = at.aTwEmI.array, iA = at.aTwEmA.array, n = r.count, st = r.start;
    for (var k = 0; k < n; k++) { var o = (st + k) * 3; e[o] = col.r; e[o + 1] = col.g; e[o + 2] = col.b; iI[st + k] = intensity; iA[st + k] = amp; }
    at.aTwEm.needsUpdate = true; at.aTwEmI.needsUpdate = true; at.aTwEmA.needsUpdate = true;
  }
  function t3WriteCol(r, col) {
    if (!r || !r.geo) return;
    var at = r.geo.attributes; if (!at || !at.aTwCol) return;
    var c = at.aTwCol.array, n = r.count, st = r.start;
    for (var k = 0; k < n; k++) { var o = (st + k) * 3; c[o] = col.r; c[o + 1] = col.g; c[o + 2] = col.b; }
    at.aTwCol.needsUpdate = true;
  }
  function t3TwClassColor(ctx, cls) {
    if (cls === 'dmetal') return t3Linear(0x64788e);
    if (cls === 'beacon') return t3Linear(0x23C99A);
    var m = ctx.mats[cls];
    return m ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
  }
  function t3ScheduleMerge(ctx) {
    if (!ctx || ctx.merged) return;
    try { clearTimeout(ctx.mergeT); } catch (e) {}
    ctx.mergeT = setTimeout(function () { t3TryMerge(ctx); }, 50);
  }
  function t3TryMerge(ctx) {
    if (!ctx || T3 !== ctx || ctx.merged) return;
    ctx.mergeN = (ctx.mergeN || 0) + 1;
    for (var k in T3_CACHE) { var c = T3_CACHE[k]; if (c && c.ok === null && ctx.mergeN < 60) { ctx.mergeT = setTimeout(function () { t3TryMerge(ctx); }, 60); return; } }
    try { t3MergeUnits(ctx); } catch (e) { if (window.console && console.warn) console.warn('TW3 merge', e); }
  }
  function t3MergeUnits(ctx) {
    if (!ctx || ctx.merged || !window.THREE || !ctx.twMats) return;
    ctx.merged = true;
    var T = window.THREE, i, k;
    try { ctx.scene.updateMatrixWorld(true); } catch (e0) {}
    var buckets = {}, padParts = [], contactParts = [];
    for (i = 0; i < ctx.order.length; i++) {
      var unit = ctx.units[ctx.order[i]]; if (!unit || !unit.group) continue;
      var list = [];
      unit.group.traverse(function (o) { if (o.isMesh && o.userData && (o.userData.twCls || o.userData.twPad || o.userData.twContact)) list.push(o); });
      for (k = 0; k < list.length; k++) {
        var o = list[k], u = o.userData, mtx = null;
        try { mtx = o.matrixWorld.clone(); } catch (e1) { mtx = null; }
        if (u.twPad) padParts.push({ geo: o.geometry, matrix: mtx, unitId: unit.id });
        else if (u.twContact) contactParts.push({ geo: o.geometry, matrix: mtx, unitId: unit.id });
        else if (u.twCls && ctx.twMats[u.twCls]) {
          var b = buckets[u.twCls] || (buckets[u.twCls] = []);
          var _eqt = u.eqTag || null;
          b.push({ geo: o.geometry, matrix: mtx, unitId: _eqt ? null : unit.id, eqTag: _eqt, color: t3TwClassColor(ctx, u.twCls), op: 1 });
        }
        try { o.parent.remove(o); } catch (e2) {}
      }
      if (unit.pad) unit.pad = null;
    }
    /* [2026-12-31] 개별 호기 3D 메쉬(EQ3D) — 같은 클래스 버킷으로 병합하되 호기(tag)별 정점 범위를 따로 기록 */
    if (ctx.eqGroup) {
      var eqList = [];
      ctx.eqGroup.traverse(function (o) { if (o.isMesh && o.userData && o.userData.twCls && o.userData.eqTag) eqList.push(o); });
      for (k = 0; k < eqList.length; k++) {
        var eo = eqList[k], eu = eo.userData, emtx = null;
        try { emtx = eo.matrixWorld.clone(); } catch (e5) { emtx = null; }
        if (ctx.twMats[eu.twCls]) {
          var eb = buckets[eu.twCls] || (buckets[eu.twCls] = []);
          eb.push({ geo: eo.geometry, matrix: emtx, unitId: null, eqTag: eu.eqTag, color: t3TwClassColor(ctx, eu.twCls), op: 1 });
        }
        try { eo.parent.remove(eo); } catch (e6) {}
      }
    }
    /* P1 2027-01-01 Low LOD — 수면 파트를 'water' 버킷으로 병합(단일 TW_water 메시) */
    if (ctx.lowWaterParts && ctx.lowWaterParts.length && ctx.twMats && ctx.twMats.water) {
      buckets.water = (buckets.water || []).concat(ctx.lowWaterParts);
      ctx.lowWaterParts = [];
    }
    ctx.twMerged = ctx.twMerged || [];
    for (k in buckets) {
      var res = t3MergeParts(buckets[k]); if (!res.geo.attributes.position.count) continue;
      var mesh = new T.Mesh(res.geo, ctx.twMats[k]);
      mesh.name = 'TW_' + k; mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.twTriUnits = res.triU; mesh.userData.twTriEq = res.triEq;
      ctx.unitGroup.add(mesh); ctx.twMerged.push(mesh);
      ctx.eqRanges = ctx.eqRanges || {};
      for (i = 0; i < res.offs.length; i++) {
        var of = res.offs[i];
        if (of.eqTag) { (ctx.eqRanges[of.eqTag] = ctx.eqRanges[of.eqTag] || []).push({ cls: k, geo: res.geo, start: of.start, count: of.count }); continue; }
        if (!of.unitId) continue;
        var un = ctx.units[of.unitId]; if (!un) continue;
        (un.twR = un.twR || []).push({ cls: k, geo: res.geo, start: of.start, count: of.count });
      }
    }
    if (padParts.length) {
      var pn = t3MergeParts(padParts);
      if (pn.geo.attributes.position.count) {
        var pmat = new T.MeshStandardMaterial({ color: ctx.pal.pad, roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.92 });
        if (ctx.kit) { try { pmat.map = ctx.kit.cloneTex(ctx.kit.concrete.map, 1.2, 1.2); pmat.bumpMap = ctx.kit.cloneTex(ctx.kit.concrete.bump, 1.2, 1.2); pmat.bumpScale = 0.35; pmat.roughnessMap = ctx.kit.cloneTex(ctx.kit.concrete.rough, 1.2, 1.2); pmat.envMapIntensity = 0.35; } catch (ePM) {} }
        ctx.padMat = pmat;
        var pmesh = new T.Mesh(pn.geo, pmat); pmesh.name = 'TW_PADS'; pmesh.renderOrder = 0; pmesh.receiveShadow = true;
        pmesh.userData.twTriUnits = pn.triU;
        ctx.unitGroup.add(pmesh); ctx.twMerged.push(pmesh);
      }
    }
    if (contactParts.length && ctx.contactMat) {
      var cn = t3MergeParts(contactParts);
      if (cn.geo.attributes.position.count) {
        var cmesh = new T.Mesh(cn.geo, ctx.contactMat); cmesh.name = 'TW_CONTACT'; cmesh.renderOrder = -2;
        cmesh.userData.twTriUnits = cn.triU;
        ctx.unitGroup.add(cmesh); ctx.twMerged.push(cmesh);
      }
    }
    try { t3Sync(ctx.model || X.model); } catch (e3) {}
    try { applyLayers(); } catch (e4) {}
  }

  /* v3.8 — 입체감 강화: 스카이 그라디언트 배경 + 절차적 환경맵(PMREM 반사) */
  function t3SkyTexture(pal) {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 16; c.height = 256;
    var g = c.getContext('2d');
    var top = (pal.bgTop != null) ? pal.bgTop : pal.bg, bot = pal.bg;
    var hx = '#' + ('000000' + top.toString(16)).slice(-6), bx = '#' + ('000000' + bot.toString(16)).slice(-6);
    var grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, hx); grd.addColorStop(0.58, hx); grd.addColorStop(1, bx);
    g.fillStyle = grd; g.fillRect(0, 0, 16, 256);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  function t3EnvTexture(pal, holo) {
    var T = window.THREE;
    var c = document.createElement('canvas'); c.width = 512; c.height = 256;
    var g = c.getContext('2d');
    var dark = holo || (document.documentElement.getAttribute('data-theme') === 'dark');
    var grd = g.createLinearGradient(0, 0, 0, 256);
    if (holo) {
      grd.addColorStop(0, '#0d3a5c'); grd.addColorStop(0.40, '#1b6f9e'); grd.addColorStop(0.52, '#9fe8ff');
      grd.addColorStop(0.56, '#12405c'); grd.addColorStop(1, '#02101c');
    } else if (dark) {
      grd.addColorStop(0, '#1f364c'); grd.addColorStop(0.45, '#5d88aa'); grd.addColorStop(0.52, '#d8ecfa');
      grd.addColorStop(0.56, '#2c4258'); grd.addColorStop(1, '#0a141e');
    } else {
      grd.addColorStop(0, '#9cc4e4'); grd.addColorStop(0.45, '#d7ebf8'); grd.addColorStop(0.52, '#ffffff');
      grd.addColorStop(0.56, '#b7cadc'); grd.addColorStop(1, '#7d95aa');
    }
    g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
    try {
      var sx = 150, sy = 62;
      var rg = g.createRadialGradient(sx, sy, 2, sx, sy, 66);
      rg.addColorStop(0, 'rgba(255,255,250,1)'); rg.addColorStop(0.25, 'rgba(255,248,230,.85)'); rg.addColorStop(1, 'rgba(255,248,230,0)');
      g.fillStyle = rg; g.fillRect(sx - 70, sy - 70, 140, 140);
      var rx = 358, sy2 = 96;
      var rg2 = g.createRadialGradient(rx, sy2, 2, rx, sy2, 58);
      rg2.addColorStop(0, holo ? 'rgba(120,220,255,.9)' : 'rgba(190,225,255,.8)'); rg2.addColorStop(1, 'rgba(120,220,255,0)');
      g.fillStyle = rg2; g.fillRect(rx - 60, sy2 - 60, 120, 120);
    } catch (e0) {}
    var t = new T.CanvasTexture(c);
    t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function t3BuildWorld(ctx) {
    var T = window.THREE, pal = ctx.pal, sc = ctx.scene;
    if (ctx.forceLow) {
      /* lowFx: 하늘 텍스처 배경(전체 화면 텍스처 샘플) 대신 단색 배경 */
      try { var _bg = pal.bg; sc.background = new T.Color(((_bg && _bg[0] != null) ? _bg[0] : 3) / 255, ((_bg && _bg[1] != null) ? _bg[1] : 11) / 255, ((_bg && _bg[2] != null) ? _bg[2] : 22) / 255); } catch (eb0) {}
    } else {
      try { ctx.skyTex = t3SkyTexture(pal); sc.background = ctx.skyTex; } catch (eb0) { sc.background = new T.Color(pal.bg); }
    }
    sc.fog = new T.Fog(pal.bg, X.preset === 'day' ? 145 : 110, X.preset === 'day' ? 340 : 260);
    /* 환경 반사맵(PMREM) — 금속·수면의 스펙큘러/반사로 입체감·깊이감 향상
       · 소프트웨어 렌더러(SwiftShader·llvmpipe)·저사양 모드에서는 생략해 프레임 보호 */
    try {
      if (!window.__TW_NO_ENV && (!ctx.softGL || window.__TW_FORCE_ENV)) {
        if (ctx.kit && ctx.kit.envRT) { ctx.envRT = ctx.kit.envRT; ctx.envTex = ctx.envRT.texture; sc.environment = ctx.envTex; }
        else {
          var envSrc = t3EnvTexture(pal, X.style !== 'cad');
          var pm = new T.PMREMGenerator(ctx.renderer);
          if (pm.compileEquirectangularShader) pm.compileEquirectangularShader();
          ctx.envRT = pm.fromEquirectangular(envSrc);
          ctx.envTex = ctx.envRT.texture;
          sc.environment = ctx.envTex;
          try { envSrc.dispose(); } catch (eD) {}
          try { pm.dispose(); } catch (eP) {}
        }
      }
    } catch (ee) {}
    var hemiL = new T.HemisphereLight(pal.hemi, pal.hemiG, pal.hemiI); sc.add(hemiL); ctx.hemiL = hemiL;
    var dir = new T.DirectionalLight(pal.dirC, pal.dirI * (ctx.kit ? 1.06 : 1)); dir.position.set(-26, 46, 24); sc.add(dir); ctx.dirL = dir;
    /* 그림자 — 주광 방향 고정, 정적 지오메트리라 필요할 때만 갱신 (lowFx 모바일에서는 끔) */
    try {
      if (!ctx.forceLow) {
        var _sms = (X.W >= 700 && !window.__TW_SM1024 && !ctx.softGL) ? 2048 : 1024;
        dir.castShadow = true; dir.shadow.mapSize.set(_sms, _sms);
        dir.shadow.camera.left = -48; dir.shadow.camera.right = 48; dir.shadow.camera.top = 34; dir.shadow.camera.bottom = -34;
        dir.shadow.camera.near = 2; dir.shadow.camera.far = 130; dir.shadow.bias = -0.0006; dir.shadow.normalBias = 0.03;
      }
    } catch (e0) {}
    var dir2 = new T.DirectionalLight(pal.dir2C, pal.dir2I); dir2.position.set(32, 20, -26); sc.add(dir2); ctx.dir2L = dir2;
    /* 림라이트 — 뒤·측면에서 윤곽을 비춰 금속·수면에 홀로그램 광택 (lowFx에서는 생략 — 조명 수가 픽셀 비용) */
    if (!ctx.forceLow) {
      var rim = new T.DirectionalLight(pal.rimC, pal.rimI); rim.position.set(-34, 16, -30); sc.add(rim);
      var rim2 = new T.DirectionalLight(pal.rimC, pal.rimI * 0.6); rim2.position.set(28, 10, 32); sc.add(rim2);
      ctx.rimLights = [rim, rim2];
    } else { ctx.rimLights = []; }
    // ground
    var gMat = new T.MeshStandardMaterial({ color: pal.ground, roughness: 0.94, metalness: 0.02 });
    if (ctx.kit) { try { gMat.map = ctx.kit.cloneTex(ctx.kit.asphalt.map, 26, 15); gMat.bumpMap = ctx.kit.cloneTex(ctx.kit.asphalt.bump, 26, 15); gMat.bumpScale = 0.42; gMat.roughnessMap = ctx.kit.cloneTex(ctx.kit.asphalt.rough, 26, 15); gMat.envMapIntensity = 0.34; } catch (eGM) {} }
    var ground = new T.Mesh(new T.PlaneGeometry(110, 66), gMat);
    ground.rotation.x = -Math.PI / 2; ground.position.set(2.4, -0.02, 0.6); ground.receiveShadow = true; sc.add(ground);
    // plant pad
    var pdMat = new T.MeshStandardMaterial({ color: pal.pad, roughness: 0.9, metalness: 0.04 });
    if (ctx.kit) { try { pdMat.map = ctx.kit.cloneTex(ctx.kit.concrete.map, 10, 4.2); pdMat.bumpMap = ctx.kit.cloneTex(ctx.kit.concrete.bump, 10, 4.2); pdMat.bumpScale = 0.52; pdMat.roughnessMap = ctx.kit.cloneTex(ctx.kit.concrete.rough, 10, 4.2); pdMat.envMapIntensity = 0.44; } catch (ePD) {} }
    var pad = new T.Mesh(new T.PlaneGeometry(64.5, 27.5), pdMat);
    pad.rotation.x = -Math.PI / 2; pad.position.set(2.4, 0.004, 0.9); pad.receiveShadow = true; sc.add(pad);
    // grid — 깔끔하게 낮춘 불투명도
    var grid = new T.GridHelper(120, 60, pal.grid, pal.grid2);
    grid.position.set(2.4, 0.015, 0.6);
    if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.30; grid.material.depthWrite = false; }
    sc.add(grid);
    ctx.grid = grid;
    // 바닥 홀로그램 글로우 (방사형 그라디언트 평면) — lowFx에서는 전체 화면 블렌딩 비용을 줄여 생략
    try {
      if (!ctx.forceLow) {
        ctx.glowTex = t3RadialTexture();
        var glow = new T.Mesh(new T.PlaneGeometry(100, 58), new T.MeshBasicMaterial({ map: ctx.glowTex, color: pal.accent, transparent: true, opacity: 0.34 * (pal.glow == null ? 1 : pal.glow), depthWrite: false, blending: pal.holo ? T.AdditiveBlending : T.NormalBlending }));
        glow.rotation.x = -Math.PI / 2; glow.position.set(2.4, 0.022, 0.9); glow.renderOrder = -1; sc.add(glow);
        ctx.glow = glow;
      }
    } catch (eg) {}
    // pad border lines
    var bm = new T.LineBasicMaterial({ color: pal.accent, transparent: true, opacity: 0.55 });
    var bg = new T.BufferGeometry().setFromPoints([
      new T.Vector3(-29.85, 0.03, -12.85), new T.Vector3(34.65, 0.03, -12.85), new T.Vector3(34.65, 0.03, 14.65), new T.Vector3(-29.85, 0.03, 14.65), new T.Vector3(-29.85, 0.03, -12.85)
    ]);
    sc.add(new T.Line(bg, bm));
  }

  function t3Placeholder(ctx, d, round) {
    var T = window.THREE;
    var geo;
    if (round) geo = new T.CylinderGeometry(d.r * 0.96, d.r * 0.96, d.h * 0.94, 20);
    else geo = new T.BoxGeometry(d.w * 0.94, d.h * 0.94, d.d * 0.94);
    /* [P0] 공유 재질 + 병합 태그(GLB 도착 전 임시 몸체도 같은 클래스로 병합) */
    var mat, twCls;
    if (d.kind === 'chem') { mat = ctx.mats.metal; twCls = 'metal'; }
    else if (d.kind === 'blower' || d.kind === 'gate' || d.kind === 'inlet' || d.kind === 'dehyd' || d.kind === 'filter') { mat = ctx.mats.metal; twCls = 'metal'; }
    else { mat = ctx.mats.concrete; twCls = 'concrete'; }
    var m = new T.Mesh(geo, mat);
    m.position.y = d.h * (round ? 0.47 : 0.48);
    m.userData.twCls = twCls;
    return m;
  }

  function t3RingGeo() {
    if (!t3RingGeo._g) t3RingGeo._g = new window.THREE.RingGeometry(0.93, 1.0, 56);
    return t3RingGeo._g;
  }

  function t3AddWater(ctx, unit) {
    var T = window.THREE, d = unit.def, isChem = d.kind === 'chem';
    var round = (d.kind === 'clarifier' || isChem);
    var geo;
    if (round) { geo = new T.CircleGeometry(0.5, 40); geo.rotateX(-Math.PI / 2); }
    else { geo = new T.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); }
    /* P1 2027-01-01 Low LOD — 수면 17개 메시를 twAttr 'water' 버킷 1개로 병합(드로우콜 절감).
       수위는 빌드 시점 스냅샷(A.tanks / A.chemicals) 기준으로 고정. High 품질은 기존 그대로. */
    if (ctx.lowLod) {
      var _pct = null;
      try {
        if (d.tank && typeof A !== 'undefined' && A && A.tanks) { var _t = null; for (var _ti = 0; _ti < A.tanks.length; _ti++) { if (A.tanks[_ti].id === d.tank) { _t = A.tanks[_ti]; break; } } if (_t && _t.pct != null) _pct = _t.pct; }
        if (d.chem && typeof A !== 'undefined' && A && A.chemicals) { var _c = null; for (var _ci = 0; _ci < A.chemicals.length; _ci++) { if (A.chemicals[_ci].id === d.chem) { _c = A.chemicals[_ci]; break; } } if (_c && _c.level_pct != null) _pct = _c.level_pct; }
      } catch (eP) {}
      var _pv = _pct == null ? 52 : clampN(_pct, 0, 100);
      var _wy = d.h * (isChem ? (0.06 + 0.86 * _pv / 100) : (0.10 + 0.76 * _pv / 100));
      if (d.kind === 'clarifier') _wy = d.h * (0.10 + 0.72 * _pv / 100);
      var _sx = round ? (d.r * 0.84 * 2) : (d.w * 0.86), _sz = round ? (d.r * 0.84 * 2) : (d.d * 0.86);
      var _mtx = new T.Matrix4().makeTranslation(d.x, _wy, d.z).multiply(new T.Matrix4().makeScale(_sx, 1, _sz));
      ctx.lowWaterParts = ctx.lowWaterParts || [];
      ctx.lowWaterParts.push({ geo: geo, matrix: _mtx, unitId: unit.id, color: t3Linear(isChem ? ctx.pal.chem : ctx.pal.water), em: [0, 0, 0], emI: 0, op: 0.92 });
      return null;
    }
    var tex = ctx.waterTex.clone(); tex.needsUpdate = true;
    tex.repeat.set(round ? 3 : 4, round ? 3 : 4);
    tex.center.set(0.5, 0.5);
    var mat = new T.MeshStandardMaterial({
      map: tex, color: isChem ? ctx.pal.chem : ctx.pal.water, transparent: true, opacity: 0.92,
      roughness: 0.05, metalness: 0.62, envMapIntensity: 1.5, emissive: isChem ? ctx.pal.chem : ctx.pal.waterEm, emissiveIntensity: 0.32, side: T.DoubleSide
    });
    if (ctx.kit && ctx.kit.waterBump) { try { mat.bumpMap = ctx.kit.waterBump; mat.bumpScale = 1.05; mat.needsUpdate = true; } catch (eWB) {} }
    var mesh = new T.Mesh(geo, mat);
    mesh.userData.unitId = unit.id;
    if (round) { var rr = d.r * 0.84 * 2; mesh.scale.set(rr, 1, rr); }
    else mesh.scale.set(d.w * 0.86, 1, d.d * 0.86);
    mesh.position.y = d.h * 0.55;
    mesh.renderOrder = 2;
    mesh.receiveShadow = true;
    unit.group.add(mesh);
    unit.waterMat = mat; unit.waterTex = tex;
    return mesh;
  }

  /* ============================================================ [2026-12-31] 회전기계 37대 개별 호기 3D 메쉬 (마곡 DP2 실설비 기준)
     · 기존 수조·구역(unit) 색상과 분리 — 호기(tag)마다 독립 메쉬(펌프/블로워 스키드·모터, 교반기 상태링·LED)를
       해당 공정 구역에 겹침 없이 배치한다. (e-engine/assets/data.js DP2 37대 · EQUIP_MASTER 37대와 동일 태그)
     · LIVE 실시간 수신 중에만 현장 표준 4색(적색 가동 · 회색 정지 · 노란 고정 고장 · 노란 점멸 그 밖의 이상)을
       개별 호기 메쉬 단위(ctx.eqRanges[tag])로 독립 적용한다. A=적색 · B=회색 동시 표시 가능.
     · OFFLINE/스냅샷: 딥 포레스트 & 틸 원본 색상 그대로 보존(노란 점멸 0건). */
  var T3_EQ = [
    /* 블로워 (BL-1601 유닛 앞쪽) */
    {tag: 'BL-1601A', kind: 'blower', x: -8.15, z: -6.35, unit: 'BL-1601'},
    {tag: 'BL-1601B', kind: 'blower', x: -4.75, z: -6.35, unit: 'BL-1601'},
    /* 교반기 (반응조·조정조 상단 믹서 — 기존 상세 믹서 메쉬에 eqTag 부여 + 상태 링·LED) */
    {tag: 'AG-1101', kind: 'agit', x: -13.2, z: 0, y0: 3.2, unit: 'S-1102'},
    {tag: 'AG-1102', kind: 'agit', x: -8.4, z: 0, y0: 3.2, unit: 'S-1103'},
    {tag: 'AG-1103', kind: 'agit', x: -3.6, z: 0, y0: 3.2, unit: 'S-1104'},
    {tag: 'AG-1104', kind: 'agit', x: 1.2, z: 0, y0: 3.2, unit: 'S-1105'},
    {tag: 'AG-1105', kind: 'agit', x: 6.0, z: 0, y0: 3.2, unit: 'S-1106'},
    /* 감속기(상시ON) — HF 침전조 스크레이퍼 구동부 */
    {tag: 'RD-1101', kind: 'reducer', x: 12.8, z: 0, y0: 3.36, unit: 'S-1107'},
    /* 유입·집수조 펌프 (G-1101A/B · 섬프펌프 G-1601/G-1602) */
    {tag: 'G-1602', kind: 'pump', x: -21.55, z: 3.25, unit: 'S-1101'},
    {tag: 'G-1101A', kind: 'pump', x: -20.15, z: 3.25, unit: 'S-1101'},
    {tag: 'G-1101B', kind: 'pump', x: -18.65, z: 3.25, unit: 'S-1101'},
    {tag: 'G-1601', kind: 'pump', x: 0.28, z: 8.8, unit: 'S-1101'},
    /* 슬러지 이송 · 드레인 · 탈수여액 */
    {tag: 'G-1102A', kind: 'pump', x: 12.05, z: 5.95, unit: 'S-1501'},
    {tag: 'G-1102B', kind: 'pump', x: 13.55, z: 5.95, unit: 'S-1501'},
    {tag: 'G-1502A', kind: 'pump', x: 11.9, z: 11.55, unit: 'S-1501'},
    {tag: 'G-1502B', kind: 'pump', x: 13.6, z: 11.55, unit: 'S-1501'},
    {tag: 'G-1503A', kind: 'pump', x: 17.85, z: 6.3, unit: 'DH-1501'},
    {tag: 'G-1503B', kind: 'pump', x: 19.35, z: 6.3, unit: 'DH-1501'},
    /* 여과 처리수 · 역세척 */
    {tag: 'G-1103A', kind: 'pump', x: 17.8, z: -4.55, unit: 'C-1401'},
    {tag: 'G-1103B', kind: 'pump', x: 19.2, z: -4.55, unit: 'C-1401'},
    {tag: 'G-1203A', kind: 'pump', x: 17.8, z: 4.55, unit: 'C-1402'},
    {tag: 'G-1203B', kind: 'pump', x: 19.2, z: 4.55, unit: 'C-1402'},
    {tag: 'G-1402A', kind: 'pump', x: 20.55, z: 4.55, unit: 'C-1401'},
    {tag: 'G-1402B', kind: 'pump', x: 21.7, z: 4.55, unit: 'C-1402'},
    /* 방류 펌프 */
    {tag: 'G-1401A', kind: 'pump', x: 28.8, z: 2.35, unit: 'OUTLET'},
    {tag: 'G-1401B', kind: 'pump', x: 29.85, z: 2.35, unit: 'OUTLET'},
    /* 약품 주입 펌프 (황산 3대 · 가성소다·FeCl₃·CaCl₂·Polymer 각 2대) */
    {tag: 'PU-1701A', kind: 'pump', sc: 0.82, x: -13.45, z: 6.55, unit: 'D-1701'},
    {tag: 'PU-1701B', kind: 'pump', sc: 0.82, x: -12.5, z: 6.55, unit: 'D-1701'},
    {tag: 'PU-1701C', kind: 'pump', sc: 0.82, x: -11.55, z: 6.55, unit: 'D-1701'},
    {tag: 'PU-1702A', kind: 'pump', sc: 0.82, x: -7.95, z: 6.25, unit: 'D-1702'},
    {tag: 'PU-1702B', kind: 'pump', sc: 0.82, x: -6.85, z: 6.25, unit: 'D-1702'},
    {tag: 'PU-1703A', kind: 'pump', sc: 0.82, x: -2.65, z: 6.55, unit: 'D-1703'},
    {tag: 'PU-1703B', kind: 'pump', sc: 0.82, x: -1.75, z: 6.55, unit: 'D-1703'},
    {tag: 'PU-1704A', kind: 'pump', sc: 0.82, x: 2.45, z: 6.55, unit: 'D-1704'},
    {tag: 'PU-1704B', kind: 'pump', sc: 0.82, x: 3.35, z: 6.55, unit: 'D-1704'},
    {tag: 'PU-1707A', kind: 'pump', sc: 0.82, x: 5.5, z: 2.55, unit: 'S-1106'},
    {tag: 'PU-1707B', kind: 'pump', sc: 0.82, x: 6.6, z: 2.55, unit: 'S-1106'}
  ];
  /* ============================================================ [2027-01-02] Meshy GLB 실사 모델 (High 전용)
     · #1 루츠 블로워 2대(BL-1601A/B — 5.0×2.2×1.9 2대 패키지) · #2 원심 펌프 주요 공정 6대 · #7 기어드 모터·감속기(RD-1101)
     · 무손실 슬림 GLB(base64 .js) → GLTFLoader.parse → tw.metal 공유 재질 + eqTag 병합 버킷(twAttr)
       → 현장 표준 4색(EQL_HEX/EQL_EM) 정점 페인팅을 절차 모델과 똑같이 받는다.
     · Low LOD · 소프트웨어 GL · 모바일(forceLow) · GLB 미로드: 기존 절차 모델 100% 유지(폴백). */
  var T3_EQ_MESHY = {
    'BL-1601A': { key: 'blower', fit: [2.2, 1.9, 1.95], ring: [1.24, 0.055], led: [0.34, 1.34, 0.1] },
    'BL-1601B': { key: 'blower', fit: [2.2, 1.9, 1.95], ring: [1.24, 0.055], led: [0.34, 1.34, 0.1] },
    'RD-1101':  { key: 'gearmotor', fit: [1.04, 1.0, 1.08], ring: [0.66, 0.05], led: [0, 0.84, 0] },
    'G-1101A':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] },
    'G-1101B':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] },
    'G-1102A':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] },
    'G-1102B':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] },
    'G-1401A':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] },
    'G-1401B':  { key: 'pump', fit: [0.92, 0.78, 0.66], ring: [0.56, 0.04], led: [0, 0.72, 0] }
  };
  var T3_MESHY_GEO = {};
  function t3MeshyOn(ctx) { return !!(ctx && !ctx.lowLod && !ctx.forceLow && window.MESHY_GLB_B64); }
  function t3MeshyRoot(key, ok, fail) {
    var url = 'meshy://' + key;
    var c = T3_CACHE[url];
    if (c && c.ok) { ok(c.root); return; }
    if (c && c.ok === false) { if (fail) fail(); return; }
    if (!window.MESHY_GLB_B64 || !window.MESHY_GLB_B64[key]) { if (fail) fail(); return; }
    if (!c) {
      c = T3_CACHE[url] = { ok: null, root: null, waiters: [], fb: [] };
      var onLoaded = function (g) {
        var cc = T3_CACHE[url]; if (!cc) return;
        cc.ok = true; cc.root = g.scene;
        var ws = cc.waiters; cc.waiters = []; cc.fb = [];
        for (var k = 0; k < ws.length; k++) { try { ws[k](cc.root); } catch (e) {} }
        try { if (T3) t3ScheduleMerge(T3); } catch (e1) {}
      };
      var onFailed = function () {
        var cc = T3_CACHE[url]; if (!cc) return;
        cc.ok = false; cc.waiters = []; var fb = cc.fb; cc.fb = [];
        if (window.console && console.info) console.info('TW3 Meshy GLB unavailable — procedural geometry: ' + key);
        for (var k = 0; k < fb.length; k++) { try { fb[k](); } catch (e) {} }
        try { if (T3) t3ScheduleMerge(T3); } catch (e1) {}
      };
      try {
        var loader = new window.GLTFLoader();
        var buf = t3GlbArrayBuffer(url);
        if (buf) loader.parse(buf, '', onLoaded, onFailed); else onFailed();
      } catch (e) { c.ok = false; if (fail) fail(); return; }
    }
    c.waiters.push(ok); if (fail) c.fb.push(fail);
  }
  function t3MeshyPlace(ctx, parent, spec, sc, tag, fallback) {
    t3MeshyRoot(spec.key, function (root) {
      if (!ctx || T3 !== ctx || !parent || !parent.parent) return;
      var T = window.THREE;
      var src = null; root.traverse(function (o) { if (o.isMesh && o.geometry && !src) src = o.geometry; });
      if (!src) { if (fallback) fallback(); return; }
      var prepared = T3_MESHY_GEO[spec.key];
      if (!prepared) {
        var geoP = src.clone(); geoP.computeBoundingBox();
        var bbP = geoP.boundingBox, szP = new T.Vector3(); bbP.getSize(szP);
        var posP = geoP.attributes.position, norP = geoP.attributes.normal;
        var uvP = new Float32Array(posP.count * 2), vv = new T.Vector3(), nv = new T.Vector3();
        for (var i = 0; i < posP.count; i++) {   /* 박스-프로젝션 UV — tw.metal 브러시드 스틸 텍스처용(무손실 슬림에서 UV 제거됨) */
          vv.fromBufferAttribute(posP, i); nv.fromBufferAttribute(norP, i);
          var ax = Math.abs(nv.x), ay = Math.abs(nv.y), az = Math.abs(nv.z), uu, ww;
          if (ax >= ay && ax >= az) { uu = vv.z * 0.42; ww = vv.y * 0.42; }
          else if (ay >= az) { uu = vv.x * 0.42; ww = vv.z * 0.42; }
          else { uu = vv.x * 0.42; ww = vv.y * 0.42; }
          uvP[i * 2] = uu; uvP[i * 2 + 1] = ww;
        }
        geoP.setAttribute('uv', new T.BufferAttribute(uvP, 2));
        prepared = T3_MESHY_GEO[spec.key] = { geo: geoP, bb: bbP, sz: szP, ctr: bbP.getCenter(new T.Vector3()) };
      }
      var fit = spec.fit, sz = prepared.sz, bb = prepared.bb, ctr = prepared.ctr;
      var kf = Math.min(fit[0] / Math.max(sz.x, 1e-6), fit[1] / Math.max(sz.y, 1e-6), fit[2] / Math.max(sz.z, 1e-6)) * (sc || 1);
      var m = new T.Mesh(prepared.geo, ctx.mats.metal);
      m.scale.setScalar(kf);
      m.position.set(-ctr.x * kf, -bb.min.y * kf + 0.02, -ctr.z * kf);
      if (spec.yaw) m.rotation.y = spec.yaw;
      m.castShadow = true; m.receiveShadow = true;
      m.userData.twCls = 'metal'; m.userData.eqTag = tag; m.userData.unitId = tag;
      parent.add(m);
      try { t3ScheduleMerge(ctx); } catch (e) {}
    }, fallback);
  }
  /* 교반기 = 기존 반응조 상단 믹서 상세 메쉬(t3AddDetail, d.mix)에 호기 태그를 부여 */
  var EQ_AG_BY_UNIT = {'S-1102': 'AG-1101', 'S-1103': 'AG-1102', 'S-1104': 'AG-1103', 'S-1105': 'AG-1104', 'S-1106': 'AG-1105'};

  function t3EqBuild(ctx) {
    var T = window.THREE; if (!T || !ctx || !ctx.unitGroup) return;
    var g = new T.Group(); g.name = 'EQ3D';
    ctx.unitGroup.add(g); ctx.eqGroup = g; ctx.eqDefs = {}; ctx.eqRanges = {}; ctx.eqState = {};
    var GC = {};
    function box(w, h, d) { var k = 'b' + w + '_' + h + '_' + d; return GC[k] || (GC[k] = new T.BoxGeometry(w, h, d)); }
    function cyl(rt, rb, h, seg) { var k = 'c' + rt + '_' + rb + '_' + h + '_' + seg; return GC[k] || (GC[k] = new T.CylinderGeometry(rt, rb, h, seg)); }
    function tor(r, tube, rs, ts) { var k = 't' + r + '_' + tube + '_' + rs + '_' + ts; return GC[k] || (GC[k] = new T.TorusGeometry(r, tube, rs, ts)); }
    function sph(r, ws, hs) { var k = 's' + r + '_' + ws + '_' + hs; return GC[k] || (GC[k] = new T.SphereGeometry(r, ws, hs)); }
    function mk(eg, geo, cls, px, py, pz, rx, ry, rz, tag) {
      var m = new T.Mesh(geo, ctx.mats[cls] || ctx.mats.metal);
      m.position.set(px, py, pz); if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz;
      m.castShadow = true; m.receiveShadow = true;
      m.userData.twCls = cls; m.userData.eqTag = tag; m.userData.unitId = tag;
      eg.add(m); return m;
    }
    T3_EQ.forEach(function (e) {
      ctx.eqDefs[e.tag] = e;
      var eg = new T.Group(); eg.position.set(e.x, e.y0 || 0, e.z); eg.rotation.y = e.rot || 0; g.add(eg);
      var sc = e.sc || 1, tag = e.tag;
      function B(w, h, d, cls, x, y, z, rx, ry, rz) { return mk(eg, box(w, h, d), cls, x * sc, y * sc, z * sc, rx, ry, rz, tag); }
      function C(rt, rb, h, seg, cls, x, y, z, rx, ry, rz) { return mk(eg, cyl(rt, rb, h, seg), cls, x * sc, y * sc, z * sc, rx, ry, rz, tag); }
      function TO(r, tube, rs, ts, cls, x, y, z, rx, ry, rz) { return mk(eg, tor(r, tube, rs, ts), cls, x * sc, y * sc, z * sc, rx, ry, rz, tag); }
      function SP(r, ws, hs, cls, x, y, z) { return mk(eg, sph(r, ws, hs), cls, x * sc, y * sc, z * sc, 0, 0, 0, tag); }
      var ms = t3MeshyOn(ctx) ? T3_EQ_MESHY[tag] : null;   /* [2027-01-02] Meshy 실사 모델(High 전용) */
      if (e.kind === 'pump') {
        var pumpBody = function () {
          B(0.86, 0.10, 0.52, 'dmetal', 0, 0.05, 0);                                      /* 스키드 베이스 */
          C(0.145, 0.145, 0.42, 12, 'metal', -0.12, 0.33, 0, 0, 0, Math.PI / 2);          /* 구동 모터 */
          C(0.11, 0.11, 0.06, 12, 'dmetal', -0.36, 0.33, 0, 0, 0, Math.PI / 2);           /* 팬 커버 */
          C(0.19, 0.19, 0.18, 14, 'metal', 0.25, 0.30, 0);                                 /* 펌프 케이싱 */
          C(0.055, 0.055, 0.22, 8, 'metal', 0.25, 0.48, 0);                                /* 토출 노즐 */
          B(0.10, 0.12, 0.12, 'dmetal', 0.04, 0.33, 0);                                    /* 커플링 */
        };
        if (ms) {
          TO(ms.ring[0], ms.ring[1], 6, 28, 'accent', 0, 0.07, 0, Math.PI / 2, 0, 0);     /* 상태 링 */
          SP(0.075, 8, 6, 'beacon', ms.led[0], ms.led[1], ms.led[2]);                     /* 상태 LED */
          t3MeshyPlace(ctx, eg, ms, sc, tag, pumpBody);
        } else {
          pumpBody();
          TO(0.46, 0.035, 6, 24, 'accent', 0, 0.125, 0, Math.PI / 2, 0, 0);                /* 상태 링 */
          SP(0.075, 8, 6, 'beacon', -0.12, 0.54, 0);                                       /* 상태 LED */
        }
      } else if (e.kind === 'blower') {
        var blowerBody = function () {
          B(1.20, 0.12, 0.74, 'dmetal', 0, 0.06, 0);
          C(0.26, 0.26, 0.50, 16, 'metal', -0.22, 0.45, 0, 0, 0, Math.PI / 2);            /* 블로워 하우징 */
          C(0.09, 0.09, 0.26, 10, 'metal', -0.22, 0.72, 0);                                /* 토출 */
          C(0.17, 0.17, 0.42, 14, 'metal', 0.35, 0.42, 0, 0, 0, Math.PI / 2);             /* 모터 */
          B(0.34, 0.34, 0.10, 'dmetal', 0.08, 0.42, 0.24);                                 /* 벨트 가드 */
        };
        if (ms) {
          TO(ms.ring[0], ms.ring[1], 6, 32, 'accent', 0, 0.07, 0, Math.PI / 2, 0, 0);
          SP(0.09, 8, 6, 'beacon', ms.led[0], ms.led[1], ms.led[2]);
          t3MeshyPlace(ctx, eg, ms, sc, tag, blowerBody);
        } else {
          blowerBody();
          TO(0.62, 0.04, 6, 28, 'accent', 0, 0.14, 0, Math.PI / 2, 0, 0);
          SP(0.09, 8, 6, 'beacon', -0.22, 0.88, 0);
        }
      } else if (e.kind === 'agit') {
        /* 저사양 모드(forceLow)에서는 기존 상세 믹서(t3AddDetail)가 생략되므로 교반기 구동부를 직접 그린다.
           표준 모드에서는 기존 믹서 상세 메쉬에 eqTag(AG-110x)를 부여해 함께 색상이 바뀐다. */
        if (ctx.forceLow || ctx.lowLod) {
          B(0.50, 0.34, 0.50, 'dmetal', 0, 0.34, 0);
          C(0.21, 0.21, 0.62, 14, 'metal', 0, 0.86, 0);
          C(0.30, 0.30, 0.09, 14, 'metal', 0, 1.20, 0);
        }
        TO(0.36, 0.045, 6, 24, 'accent', 0, 0.86, 0, Math.PI / 2, 0, 0);                /* 모터 주위 상태 링 */
        SP(0.085, 8, 6, 'beacon', 0, 1.28, 0);
        TO(0.27, 0.03, 6, 20, 'accent', 0, 0.20, 0, Math.PI / 2, 0, 0);
      } else if (e.kind === 'reducer') {
        var reducerBody = function () {
          B(0.72, 0.20, 0.52, 'dmetal', 0, 0.07, 0);                                     /* 감속기 베이스 */
          C(0.26, 0.26, 0.52, 14, 'metal', 0, 0.32, 0);                                  /* 구동 모터 */
        };
        if (ms) {
          TO(ms.ring[0], ms.ring[1], 6, 28, 'accent', 0, 0.06, 0, Math.PI / 2, 0, 0);
          SP(0.09, 8, 6, 'beacon', ms.led[0], ms.led[1], ms.led[2]);
          t3MeshyPlace(ctx, eg, ms, sc, tag, reducerBody);
        } else {
          reducerBody();
          TO(0.58, 0.05, 6, 28, 'accent', 0, 0.13, 0, Math.PI / 2, 0, 0);
          SP(0.09, 8, 6, 'beacon', 0, 0.64, 0);
        }
      }
    });
  }

  function t3BuildUnits(ctx) {
    var T = window.THREE, m = X.model || model();
    ctx.unitGroup = new T.Group(); ctx.scene.add(ctx.unitGroup);
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], d = m.units[id].def;
      var url = T3_MODELS[d.kind] || T3_MODELS.tank;
      var nom = T3_NOM[url];
      var round = (d.kind === 'clarifier' || d.kind === 'chem');
      var sx = round ? (d.r * 2) / nom[0] : d.w / nom[0];
      var sy = d.h / nom[1];
      var sz = round ? (d.r * 2) / nom[2] : d.d / nom[2];
      var hw = round ? d.r : d.w / 2, hd = round ? d.r : d.d / 2;
      var g = new T.Group(); g.position.set(d.x, 0, d.z); g.userData.unitId = id;
      // site pad
      var pad = new T.Mesh(new T.PlaneGeometry(hw * 2 + 1.1, hd * 2 + 1.1),
        new T.MeshStandardMaterial({ color: ctx.pal.pad, roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.92 }));
      pad.rotation.x = -Math.PI / 2; pad.position.y = 0.012; pad.userData.unitId = id; pad.userData.twPad = true; pad.renderOrder = 0; g.add(pad);
      // alert / selection ring
      var ringR = Math.max(hw, hd) + 0.6;
      var ring = new T.Mesh(t3RingGeo(), new T.MeshBasicMaterial({ color: 0x23C99A, transparent: true, opacity: 0.85, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; ring.scale.set(ringR, ringR, 1); ring.visible = false; ring.renderOrder = 1;
      ring.userData.unitId = id; if (!ctx.lowLod) g.add(ring);
      /* 가동 펌프·송풍기 발광 링 (INLET / OUTLET / BL-1601) */
      var runRing = new T.Mesh(t3RingGeo(), new T.MeshBasicMaterial({ color: 0x2BB894, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }));
      runRing.rotation.x = -Math.PI / 2; runRing.position.y = 0.05; runRing.scale.set(ringR * 1.1, ringR * 1.1, 1); runRing.visible = false; runRing.renderOrder = 1;
      runRing.userData.unitId = id; if (!ctx.lowLod) g.add(runRing);
      // placeholder geometry until GLB arrives
      /* [2027-01-02] BL-1601: High Meshy 모드에서는 T3_EQ(BL-1601A/B) 루츠 블로워 2대 메시가 몸체를 대신한다 */
      var _meshyUnit = (id === 'BL-1601') && t3MeshyOn(ctx) && !!(window.MESHY_GLB_B64 && window.MESHY_GLB_B64.blower);
      var ph = null, phMats = {};
      if (!_meshyUnit) { ph = t3Placeholder(ctx, d, round); ph.userData.unitId = id; ph.castShadow = true; ph.receiveShadow = true; g.add(ph); }
      /* phMats: [P0] 임시 몸체는 공유 재질 + 병합 대상 — unit.mats 에 등록하지 않음 */
      /* 접지 그림자 (부드러운 방사형) — 설비 하부 입체감 */
      try {
        if (ctx.contactMat) {
          var csm = new T.Mesh(new T.PlaneGeometry(hw * 2 + 3.1, hd * 2 + 3.1), ctx.contactMat);
          csm.rotation.x = -Math.PI / 2; csm.position.y = 0.006; csm.renderOrder = -2; csm.userData.unitId = id; csm.userData.twContact = true; g.add(csm);
        }
      } catch (e1) {}
      ctx.unitGroup.add(g);
      var unit = { id: id, def: d, group: g, model: ph, mats: phMats, spin: null, spinName: '', ring: ring, ringR: ringR, runRing: runRing, running: false,
        water: null, waterMat: null, waterTex: null, pad: pad, sx: sx, sy: sy, sz: sz, url: url, sev: 'normal', selected: false, blink: false, etaSoon: false,
        waterTargetY: null, _wy: null, iesHit: false, iesSrc: false, gritAdded: false, grit: null, gritWaterMat: null,
        ewmaLv: '', ewmaRing: null, ewmaMark: null };
      ctx.units[id] = unit; ctx.order.push(id);
      if (!_meshyUnit && !ctx.forceLow && !ctx.lowLod && (d.kind === 'dehyd' || d.mix || d.kind === 'blower' || d.kind === 'chem')) { try { t3AddDetail(ctx, unit); } catch (ed) {} }
      if (d.tank || d.chem) unit.water = t3AddWater(ctx, unit);
      if (!_meshyUnit && !(ctx.lowLod && T3_EXT[url])) t3RequestModel(ctx, unit);   /* P1 Low LOD: 외부 고폴리 GLB 생략 → placeholder 병합 유지 */
    }
  }

  function t3GlbArrayBuffer(url) {
    /* [2027-01-02] Meshy GLB — models/meshy_*.js 가 window.MESHY_GLB_B64 에 등록 */
    var b = null;
    if (url && url.indexOf('meshy://') === 0) b = window.MESHY_GLB_B64 && window.MESHY_GLB_B64[url.slice(8)];
    else b = (window.T3_GLB_B64 && window.T3_GLB_B64[url]) || (window.MESHY_GLB_B64 && window.MESHY_GLB_B64[url]);
    if (!b) return null;
    try {
      var bin = atob(b), n = bin.length, u8 = new Uint8Array(n);
      for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
      return u8.buffer;
    } catch (e) { return null; }
  }
  function t3RequestModel(ctx, unit) {
    var c = T3_CACHE[unit.url];
    if (c && c.ok) { t3ApplyModel(ctx, unit, c.root); return; }
    if (c && c.ok === false) return;
    if (!c) {
      c = T3_CACHE[unit.url] = { ok: null, root: null, waiters: [] };
      var onLoaded = function (g) {
        var cc = T3_CACHE[unit.url]; if (!cc) return;
        cc.ok = true; cc.root = g.scene;
        var ws = cc.waiters; cc.waiters = [];
        for (var k = 0; k < ws.length; k++) { try { ws[k](); } catch (e) {} }
        try { if (T3) t3ScheduleMerge(T3); } catch (e1) {}
      };
      var onFailed = function () {
        var cc = T3_CACHE[unit.url]; if (!cc) return;
        cc.ok = false; cc.waiters = [];
        if (window.console && console.info) console.info('TW3 GLB unavailable — procedural geometry: ' + unit.url);
        try { if (T3) t3ScheduleMerge(T3); } catch (e1) {}
      };
      try {
        var loader = new window.GLTFLoader();
        var buf = t3GlbArrayBuffer(unit.url);
        if (buf) loader.parse(buf, '', onLoaded, onFailed);
        else loader.load(unit.url, onLoaded, undefined, onFailed);
      } catch (e) { c.ok = false; return; }
    }
    c.waiters.push(function () { if (T3 === ctx) t3ApplyModel(ctx, unit, T3_CACHE[unit.url].root); });
  }

  /* ---- [v2.9 2026-12-25] 설비 실사풍 디테일 레이어 — 탈수기 필터프레스 판·유압 실린더, 교반기 임펠러·모터·감속기, 송풍기 케이싱·덕트, 약품탱크 레일·사다리 ---- */
  function t3AddDetail(ctx, unit) {
    if (!unit || unit.detail || !unit.group || typeof window === 'undefined' || !window.THREE) return;
    var T = window.THREE, d = unit.def, id = unit.id, kind = d.kind;
    var g = new T.Group(); g.name = 'DETAIL_' + id;
    /* [P0] 상세부도 공유 재질(metal/dmetal/accent) + 병합 태그 — 별도 클론 재질을 만들지 않는다 */
    var mm = ctx.mats.metal, md = ctx.mats.dmetal, ma = ctx.mats.accent;
    function twTagOf(m) { return m === md ? 'dmetal' : (m === ma ? 'accent' : 'metal'); }
    function twTag(o, m) { o.castShadow = true; o.receiveShadow = true; o.userData.unitId = id; o.userData.twCls = twTagOf(m); return o; }
    function bx(w, h, dp, m, x, y, z) { var o = new T.Mesh(new T.BoxGeometry(w, h, dp), m); o.position.set(x, y, z); return twTag(o, m), g.add(o), o; }
    function cy(rt, rb, h, seg, m, x, y, z, rx, rz) { var o = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; if (rz) o.rotation.z = rz; twTag(o, m); g.add(o); return o; }
    function tor(r, tube, seg, x, y, z, rx, m) { var o = new T.Mesh(new T.TorusGeometry(r, tube, 6, seg), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; twTag(o, m); g.add(o); return o; }
    var w2 = d.w || 3, dd = d.d || 2, hh = d.h || 2;
    try {
      if (kind === 'dehyd') {
        var nP = 12, px0 = -1.15, px1 = 0.55, yP0 = 0.52, yP1 = 1.74, pz = Math.min(dd / 2 - 0.36, 0.75);
        var pgeo = new T.BoxGeometry(0.085, yP1 - yP0, pz * 2);
        for (var pi = 0; pi < nP; pi++) {
          var pm = new T.Mesh(pgeo, pi % 2 ? mm : (pi % 3 ? md : ma));
          pm.position.set(px0 + (px1 - px0) * pi / (nP - 1), (yP0 + yP1) / 2, 0);
          pm.castShadow = true; pm.receiveShadow = true; pm.userData.unitId = id; g.add(pm);
        }
        bx(0.16, yP1 - yP0 + 0.24, pz * 2 + 0.24, md, px0 - 0.14, (yP0 + yP1) / 2, 0);
        bx(0.14, yP1 - yP0 + 0.24, pz * 2 + 0.24, md, px1 + 0.14, (yP0 + yP1) / 2, 0);
        [-1, 1].forEach(function (s) { bx(2.5, 0.12, 0.12, md, -0.32, yP1 + 0.18, s * (pz + 0.06)); bx(2.5, 0.1, 0.1, md, -0.32, yP0 - 0.12, s * (pz + 0.06)); });
        [[-1.42, -0.62], [-1.42, 0.62], [0.82, -0.62], [0.82, 0.62]].forEach(function (c) { bx(0.12, 0.5, 0.12, md, c[0], 0.27, c[1]); });
        cy(0.2, 0.2, 0.62, 14, md, px1 + 0.62, 1.28, 0, 0, Math.PI / 2);
        cy(0.075, 0.075, 0.35, 10, mm, px1 + 0.24, 1.28, 0, 0, Math.PI / 2);
        bx(0.3, 0.3, 0.3, mm, px1 + 0.94, 1.28, 0);
        bx(0.55, 0.5, 0.42, md, px1 + 0.6, 0.55, 0.78); cy(0.13, 0.13, 0.42, 10, mm, px1 + 0.42, 0.92, 0.78);
        bx(2.1, 0.05, pz * 2 + 0.1, md, -0.3, 0.44, 0);
        var chute = bx(0.9, 0.06, pz * 2 - 0.2, mm, px0 - 0.72, 0.78, 0); chute.rotation.z = 0.5;
        bx(0.42, 0.86, 0.26, md, px1 + 0.3, 0.62, -0.92); bx(0.3, 0.2, 0.03, ma, px1 + 0.3, 0.92, -0.78); cy(0.035, 0.035, 0.085, 8, ma, px1 + 0.3, 1.1, -0.92);
        /* [2027-01-02] 필터프레스 고정밀 — 여과판 리브·상하 타이바 보강·유압 실린더 로드/캡·압력게이지 */
        for (var pr2 = 0; pr2 < nP; pr2++) {
          var ppx = px0 + (px1 - px0) * pr2 / (nP - 1);
          bx(0.03, (yP1 - yP0) * 0.78, pz * 1.72, mm, ppx + 0.054, (yP0 + yP1) / 2, 0);
        }
        [-1, 1].forEach(function (sgn2) {
          cy(0.045, 0.045, 2.5, 8, mm, -0.32, yP1 + 0.27, sgn2 * (pz + 0.06), 0, Math.PI / 2);
          cy(0.045, 0.045, 2.5, 8, mm, -0.32, yP0 - 0.20, sgn2 * (pz + 0.06), 0, Math.PI / 2);
        });
        cy(0.075, 0.075, 0.36, 10, mm, px1 + 0.24, 1.28, 0, 0, Math.PI / 2);      /* 유압 실린더 로드 */
        cy(0.115, 0.115, 0.10, 12, md, px1 + 0.92, 1.28, 0, 0, Math.PI / 2);     /* 실린더 로드 캡 */
        cy(0.15, 0.15, 0.06, 14, md, px1 + 0.3, 1.72, -0.35);                     /* 압력게이지 케이스 */
        cy(0.115, 0.115, 0.02, 14, ma, px1 + 0.3, 1.76, -0.35);                   /* 게이지 페이스 */
      } else if (d.mix) {
        var yT = hh;
        bx(w2 * 0.86, 0.12, 0.34, md, 0, yT + 0.16, 0.25); bx(w2 * 0.86, 0.12, 0.34, md, 0, yT + 0.16, -0.25);
        bx(0.5, 0.34, 0.5, md, 0, yT + 0.34, 0);
        cy(0.21, 0.21, 0.62, 14, mm, 0, yT + 0.86, 0);
        for (var f = 0; f < 5; f++) { var fr = new T.Mesh(new T.TorusGeometry(0.23, 0.022, 5, 14), md); fr.rotation.x = Math.PI / 2; fr.position.set(0, yT + 0.64 + f * 0.11, 0); twTag(fr, md); g.add(fr); }
        cy(0.3, 0.3, 0.09, 14, mm, 0, yT + 1.2, 0);
        cy(0.035, 0.035, hh - 0.4, 8, mm, 0, hh / 2 + 0.15, 0);
        [0.95, 1.55].forEach(function (yy) {
          if (yy > hh - 0.2) return;
          cy(0.11, 0.11, 0.16, 10, md, 0, yy, 0);
          for (var b = 0; b < 3; b++) { var bl = new T.Mesh(new T.BoxGeometry(0.95, 0.045, 0.2), mm); bl.position.set(Math.cos(b * 2.094) * 0.5, yy, Math.sin(b * 2.094) * 0.5); bl.rotation.y = -b * 2.094; twTag(bl, mm); g.add(bl); }
        });
        /* [2027-01-02] 교반기 고정밀 — 모터 냉각 핀·기어박스 리브·샤프트 플랜지·브리지 핸드레일 */
        for (var mf = 0; mf < 6; mf++) tor(0.225, 0.016, 14, 0, yT + 0.68 + mf * 0.10, 0, Math.PI / 2, md);
        cy(0.23, 0.235, 0.09, 14, mm, 0, yT + 1.29, 0);
        for (var gf = 0; gf < 4; gf++) bx(0.56, 0.035, 0.10, mm, 0, yT + 0.22 + gf * 0.055, 0);
        bx(0.60, 0.06, 0.60, md, 0, yT + 0.54, 0);
        cy(0.16, 0.16, 0.07, 12, mm, 0, yT + 0.58, 0);
        [-1, 1].forEach(function (sgn) {
          bx(w2 * 0.86, 0.05, 0.05, mm, 0, yT + 0.78, sgn * 0.25);
          bx(w2 * 0.86, 0.035, 0.035, mm, 0, yT + 0.54, sgn * 0.25);
          [-0.42, 0, 0.42].forEach(function (px2) { bx(0.05, 0.62, 0.05, md, px2 * w2, yT + 0.47, sgn * 0.25); });
        });
      } else if (kind === 'blower') {
        [-1.15, 1.15].forEach(function (cx) {
          var by = 0.56;
          bx(1.5, 0.14, 1.3, md, cx, 0.26, 0);
          [[-0.62, -0.52], [-0.62, 0.52], [0.62, -0.52], [0.62, 0.52]].forEach(function (c) { bx(0.14, 0.12, 0.14, md, cx + c[0], 0.18, c[1]); });
          cy(0.5, 0.5, 0.46, 18, mm, cx - 0.28, by + 0.06, 0, Math.PI / 2, 0);
          var ring = new T.Mesh(new T.TorusGeometry(0.52, 0.07, 8, 22), md); ring.position.set(cx - 0.28, by + 0.06, 0.24); twTag(ring, md); g.add(ring);
          var ring2 = new T.Mesh(new T.TorusGeometry(0.52, 0.07, 8, 22), md); ring2.position.set(cx - 0.28, by + 0.06, -0.24); twTag(ring2, md); g.add(ring2);
          cy(0.2, 0.2, 0.42, 12, md, cx - 0.28, by + 0.06, 0.5, Math.PI / 2, 0);
          cy(0.17, 0.17, 0.5, 12, mm, cx - 0.28, by + 0.52, 0.06);
          cy(0.09, 0.09, 0.42, 8, mm, cx - 0.28, by + 0.86, 0.06);
          cy(0.26, 0.26, 0.72, 14, md, cx + 0.5, by + 0.08, 0);
          for (var f2 = 0; f2 < 4; f2++) { var fr2 = new T.Mesh(new T.TorusGeometry(0.27, 0.025, 5, 14), mm); fr2.rotation.z = Math.PI / 2; fr2.position.set(cx + 0.25 + f2 * 0.16, by + 0.08, 0); twTag(fr2, mm); g.add(fr2); }
          bx(0.78, 0.3, 0.5, md, cx + 0.2, by + 0.34, 0);
          cy(0.3, 0.3, 0.14, 14, mm, cx - 0.28, by + 0.06, -0.42, Math.PI / 2, 0);
        });
        cy(0.19, 0.19, 2.9, 14, mm, 0, 1.62, -0.2, 0, Math.PI / 2);
        cy(0.19, 0.19, 1.2, 14, mm, 0, 1.62, -0.8, Math.PI / 2, 0);
        bx(3.2, 0.1, 0.5, md, 0, 1.42, -0.2);
      } else if (kind === 'chem') {
        var R = d.r || 1.5, hh2 = d.h || 3.8;
        cy(R + 0.06, R + 0.06, 0.1, 20, md, 0, hh2 - 0.05, 0);
        cy(0.05, 0.05, hh2 + 0.5, 6, mm, -R * 0.5, (hh2 + 0.5) / 2, R * 0.86);
        cy(0.05, 0.05, hh2 + 0.5, 6, mm, -R * 0.5 + 0.42, (hh2 + 0.5) / 2, R * 0.86);
        for (var r3 = 0; r3 < 8; r3++) bx(0.44, 0.04, 0.04, mm, -R * 0.5 + 0.21, 0.5 + r3 * (hh2 / 8), R * 0.86);
        /* [2027-01-02] 약품탱크 고정밀 — 상·하부 플랜지 링·보강 리브·맨홀 해치·배관 밸브·드레인(기존 앰버 수면·사다리·레벨게이지 보존) */
        [0.22, hh2 - 0.30].forEach(function (fy) { tor(R + 0.075, 0.055, 24, 0, fy, 0, Math.PI / 2, mm); });
        for (var cb = 0; cb < 10; cb++) { var ca = cb / 10 * Math.PI * 2; cy(0.045, 0.045, 0.07, 6, md, Math.cos(ca) * (R + 0.05), 0.19, Math.sin(ca) * (R + 0.05)); }
        for (var cr = 0; cr < 8; cr++) {
          var ra = cr / 8 * Math.PI * 2 + 0.4;
          var rv = bx(0.05, hh2 - 0.55, 0.09, mm, Math.cos(ra) * (R + 0.03), hh2 / 2 + 0.12, Math.sin(ra) * (R + 0.03));
          rv.rotation.y = -ra + Math.PI / 2;
        }
        var mhx = -R * 0.28, mhz = R * 0.3;
        cy(0.18, 0.18, 0.12, 14, md, mhx, hh2 + 0.06, mhz);
        cy(0.21, 0.21, 0.055, 14, mm, mhx, hh2 + 0.15, mhz);
        for (var mb = 0; mb < 6; mb++) { var ma2 = mb / 6 * Math.PI * 2; cy(0.025, 0.025, 0.05, 6, mm, mhx + Math.cos(ma2) * 0.155, hh2 + 0.195, mhz + Math.sin(ma2) * 0.155); }
        cy(0.075, 0.075, 0.28, 8, mm, R * 0.42, hh2 + 0.14, -R * 0.34);
        tor(0.16, 0.028, 12, R * 0.42, hh2 + 0.34, -R * 0.34, Math.PI / 2, md);
        cy(0.024, 0.024, 0.24, 6, mm, R * 0.42, hh2 + 0.25, -R * 0.34);
        cy(0.065, 0.065, 0.22, 8, mm, R * 0.72, 0.33, R * 0.45, 0, Math.PI / 2);
        cy(0.11, 0.11, 0.045, 10, md, R * 0.84, 0.33, R * 0.45, 0, Math.PI / 2);
      }
      if (d.mix && EQ_AG_BY_UNIT[id]) {
        /* [2026-12-31] 교반기 믹서 상세 메쉬 → 개별 호기(AG-110x) 메쉬로 바인딩 */
        var _agTag = EQ_AG_BY_UNIT[id];
        g.traverse(function (o) { if (o.isMesh) o.userData.eqTag = _agTag; });
      }
      if (g.children.length) {
        /* [P0] 상세부는 병합 대상(정점 속성으로 상태 표현) — unit.mats 에 등록하지 않는다 */
        unit.detail = g;
        unit.group.add(g);
      }
    } catch (e) { if (window.console && console.warn) console.warn('TW3 detail', id, e); }
  }
  function t3ApplyModel(ctx, unit, root) {
    if (!root || !unit || !unit.group) return;
    var T = window.THREE;
    var clone = root.clone(true), mats = {};
    var isExt = !!T3_EXT[unit.url];
    if (isExt && ctx.lowLod) return;   /* P1 Low LOD: 외부 GLB 생략(placeholder 유지) */
    clone.traverse(function (o) {
      if (o.isMesh) {
        var nm = (o.material && o.material.name) || 'metal';
        var cm, twCls = null;
        if (isExt && !ctx.mats[nm]) {
          /* [CC0-LIGHT] 외부 모델 고유 재질(PBR 텍스처 포함) 유지 — 투명도·강조 발광을 위해 metal 버킷에 등록 */
          cm = o.material.clone(); cm.name = (o.material && o.material.name) || 'ext'; nm = 'metal';
        } else {
          var base = ctx.mats[nm] || ctx.mats.metal;
          /* [P0] 공유 재질 + 병합 태그(클래스 재질이 있으면 클론 없이 공유, 상태 색은 정점 속성으로 표현) */
          if (ctx.twMats && ctx.twMats[nm]) { cm = base; twCls = nm; }
          else { cm = base.clone(); cm.name = (o.material && o.material.name) || nm; }
        }
        o.material = cm;
        try { if (!twCls && 'envMapIntensity' in cm) cm.envMapIntensity = 0.95; } catch (em) {}
        o.userData.unitId = unit.id;
        if (twCls) o.userData.twCls = twCls;
        o.castShadow = true; o.receiveShadow = true;
        if (!twCls) (mats[nm] = mats[nm] || []).push(cm);
      }
      if (o.name && o.name.indexOf('SPIN') === 0) { unit.spin = o; unit.spinName = o.name; }
    });
    if (isExt) {
      /* [CC0-LIGHT] 실제 바운딩 박스 기준 균일 스케일 → 설비 footprint(d.w×d.d×d.h) 안에 맞추고 바닥·중심 정렬 */
      clone.updateMatrixWorld(true);
      var bb = new T.Box3().setFromObject(clone), sz = new T.Vector3(), ctr = new T.Vector3();
      bb.getSize(sz); bb.getCenter(ctr);
      var dw = unit.def.r ? unit.def.r * 2 : unit.def.w, dd = unit.def.r ? unit.def.r * 2 : unit.def.d, dh = unit.def.h;
      var kfit = Math.min(dw / Math.max(sz.x, 1e-6), dd / Math.max(sz.z, 1e-6), dh / Math.max(sz.y, 1e-6)) * 0.96;
      clone.scale.setScalar(kfit);
      clone.position.set(-ctr.x * kfit, -bb.min.y * kfit, -ctr.z * kfit);
    } else {
      clone.scale.set(unit.sx, unit.sy, unit.sz);
    }
    if (unit.model && unit.model.parent) unit.model.parent.remove(unit.model);
    unit.mats = mats;   /* [P0] 비병합 재질(외부 모델·스핀 노드)만 등록 — 병합분은 정점 속성으로 상태 표현 */
    unit.model = clone;
    unit.group.add(clone);
    if (unit.spin && unit.spinName === 'SPIN_MIXER' && !unit.def.mix) unit.spin.visible = false;
    if (unit.spin && unit.spinName === 'SPIN_BRIDGE') unit.spin.rotation.y = ((unit.def.x * 1.7 + unit.def.z * 0.9) % 6.28);
    if (unit.id === 'INLET') { try { t3AddGrit(ctx, unit); } catch (eg) {} }
    t3ApplyOpacityUnit(ctx, unit);
    try { if (ctx.renderer && ctx.renderer.shadowMap) ctx.renderer.shadowMap.needsUpdate = true; } catch (es) {}
    var u = (X.model && X.model.units[unit.id]) || (ctx.model && ctx.model.units[unit.id]) || null;
    t3PaintUnit(ctx, unit, u);
  }

  /* ---- 유입부 스크린 보조조(협잡물 걸름) 절차적 구조물 — 유입 스크린 좌측, 벽체 두께·수면·배플 표현 ---- */
  function t3AddGrit(ctx, unit) {
    if (!unit || unit.gritAdded || !unit.group) return;
    unit.gritAdded = true;
    var T = window.THREE;
    try {
      var g = new T.Group(); g.name = 'GRIT_CHAMBER';
      /* [P0] 공유 재질 + 병합 태그 — 수면 평면(wmat)만 별도 메시로 유지 */
      var cm = ctx.mats.concrete, mm = ctx.mats.metal, wm = ctx.mats.accent;
      var wallH = 1.15, y0 = 0.02, x0 = -3.05, x1 = -1.55, z0 = -1.15, z1 = 1.15, t = 0.14;
      function bx(geo, mat, x, y, z) { var m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; m.userData.unitId = unit.id; if (mat === cm) m.userData.twCls = 'concrete'; else if (mat === mm) m.userData.twCls = 'metal'; else if (mat === wm) m.userData.twCls = 'accent'; g.add(m); return m; }
      bx(new T.BoxGeometry(x1 - x0, 0.12, z1 - z0), cm, (x0 + x1) / 2, y0 + 0.06, 0);
      bx(new T.BoxGeometry(t, wallH, z1 - z0), cm, x0 + t / 2, y0 + wallH / 2 + 0.06, 0);
      bx(new T.BoxGeometry(t, wallH, z1 - z0), cm, x1 - t / 2, y0 + wallH / 2 + 0.06, 0);
      bx(new T.BoxGeometry(x1 - x0, wallH, t), cm, (x0 + x1) / 2, y0 + wallH / 2 + 0.06, z0 + t / 2);
      bx(new T.BoxGeometry(x1 - x0, wallH, t), cm, (x0 + x1) / 2, y0 + wallH / 2 + 0.06, z1 - t / 2);
      bx(new T.BoxGeometry(0.06, wallH * 0.72, z1 - z0 - 0.3), mm, (x0 + x1) / 2 + 0.18, y0 + 0.06 + wallH * 0.36, 0);
      var wgeo = new T.PlaneGeometry(x1 - x0 - 0.34, z1 - z0 - 0.34); wgeo.rotateX(-Math.PI / 2);
      var wmat = new T.MeshStandardMaterial({ color: ctx.pal.water, transparent: true, opacity: 0.82, roughness: 0.1, metalness: 0.4, emissive: ctx.pal.waterEm, emissiveIntensity: 0.22 });
      bx(wgeo, wmat, (x0 + x1) / 2, y0 + 0.78, 0);
      bx(new T.BoxGeometry(x1 - x0 + 0.18, 0.08, 0.16), wm, (x0 + x1) / 2, y0 + wallH + 0.1, z1 - t / 2);
      unit.group.add(g);
      unit.grit = g;
      unit.gritWaterMat = wmat;
    } catch (e) { if (window.console && console.warn) console.warn('TW3 grit', e); }
  }

  /* ---- 구조물 투명도(공정별 스코프: 선택 설비 > 선택 공정 > 전체) ---- */
  function opacityScopeIds() {
    if (X.sel) return [X.sel];
    if (X.proc) { var p = procDef(X.proc); if (p) return p.units.slice(); }
    return null;
  }
  function t3ApplyOpacityUnit(ctx, unit) {
    if (!unit) return;
    var scope = opacityScopeIds();
    var inScope = (!scope || scope.indexOf(unit.id) >= 0);
    var o = inScope ? clampN((X.opacity || 0) / 100, 0, 0.92) : 0;
    if (unit.mats) {
      Object.keys(unit.mats).forEach(function (nm) {
        if (nm === 'beacon') return;
        var arr = unit.mats[nm] || [];
        for (var i = 0; i < arr.length; i++) {
          var m = arr[i]; if (!m) continue;
          if (o > 0.01) m.__twTr = true;
          if (m.__twTr && !m.transparent) { m.transparent = true; m.needsUpdate = true; }   /* 한번 투명 재질로 전환하면 유지 — 스코프 변경 시 셰이더 재컴파일 방지 */
          m.opacity = 1 - o * 0.88;
          m.depthWrite = o < 0.45;
        }
      });
    }
    if (unit.waterMat) { unit.waterMat.transparent = true; unit.waterMat.opacity = 0.92 * (1 - o * 0.45); }
    if (unit.gritWaterMat) { unit.gritWaterMat.transparent = true; unit.gritWaterMat.opacity = 0.82 * (1 - o * 0.45); }
    if (unit.pad && unit.pad.material) { unit.pad.material.transparent = true; unit.pad.material.opacity = 0.92 * (1 - o * 0.6); }
    /* [P0] 병합 지오메트리 — 정점별 aTwOp 로 같은 투명도 규칙 적용 */
    if (unit.twR) {
      var opv = 1 - o * 0.88;
      for (var r = 0; r < unit.twR.length; r++) {
        var rr = unit.twR[r], at = rr.geo && rr.geo.attributes; if (!at || !at.aTwOp) continue;
        var arr = at.aTwOp.array;
        for (var k = 0; k < rr.count; k++) arr[rr.start + k] = opv;
        at.aTwOp.needsUpdate = true;
      }
    }
  }
  function t3ApplyOpacityAll(ctx) {
    if (!ctx) return;
    if (ctx.twMats) {
      /* 병합 재질은 전역 transparent 토글 — 투명도 0이면 불투명 경로 그대로(기존과 동일) */
      var anyOp = (X.opacity || 0) > 0.01;
      for (var kk in ctx.twMats) {
        var tm = ctx.twMats[kk];
        if (anyOp) { if (!tm.transparent) { tm.transparent = true; tm.needsUpdate = true; } tm.depthWrite = false; }
        else { if (tm.transparent) { tm.transparent = false; tm.needsUpdate = true; } tm.depthWrite = true; }
      }
      if (ctx.padMat) { ctx.padMat.transparent = true; ctx.padMat.opacity = 0.92 * (1 - clampN((X.opacity || 0) / 100, 0, 0.92) * 0.6); ctx.padMat.depthWrite = !anyOp; }
    }
    for (var i = 0; i < ctx.order.length; i++) t3ApplyOpacityUnit(ctx, ctx.units[ctx.order[i]]);
  }

  function t3BuildPipes(ctx) {
    var T = window.THREE, pal = ctx.pal;
    var mm = X.model || model();
    var P = [], yP = 1.12, yC = 2.55, yS = 0.72, yA = 0.95;
    ctx.pipeGroup = new T.Group(); ctx.pipeGroup.name = 'PIPES'; ctx.scene.add(ctx.pipeGroup);
    function wAdd(pts, out) { P.push({ kind: 'water', out: !!out, r: 0.19, pts: pts }); }
    wAdd([[-29.2, yP, 0], [-26.9, yP, 0]]); wAdd([[-23.5, yP, 0], [-21.8, yP, 0]]);
    wAdd([[-17.0, yP, 0], [-14.9, yP, 0]]); wAdd([[-11.5, yP, 0], [-10.1, yP, 0]]);
    wAdd([[-6.7, yP, 0], [-5.3, yP, 0]]); wAdd([[-1.9, yP, 0], [-0.5, yP, 0]]);
    wAdd([[2.9, yP, 0], [4.3, yP, 0]]); wAdd([[7.7, yP, 0], [9.56, yP, 0]]);
    wAdd([[15.9, yP, 0], [16.9, yP, -2.4], [17.2, yP, -2.4]]); wAdd([[15.9, yP, 0], [16.9, yP, 2.4], [17.2, yP, 2.4]]);
    wAdd([[20.0, yP, -2.4], [21.4, yP, -2.4], [21.4, yP, 0], [22.1, yP, 0]]); wAdd([[20.0, yP, 2.4], [21.4, yP, 2.4], [21.4, yP, 0]]);
    wAdd([[26.7, yP, 0], [28.1, yP, 0]], true); wAdd([[30.5, yP, 0], [33.4, yP, 0]], true);
    P.push({ kind: 'chem', r: 0.1, chem: 'D-1701', pts: [[-12.5, yC, 7.2], [-12.5, yC, 3.0], [-13.2, yC, 1.7]] });
    P.push({ kind: 'chem', r: 0.1, chem: 'D-1701', pts: [[-12.5, yC + 0.35, 7.2], [-12.5, yC + 0.35, 4.3], [1.2, yC + 0.35, 4.3], [1.2, yC + 0.35, 1.7]] });
    P.push({ kind: 'chem', r: 0.1, chem: 'D-1702', pts: [[-7.4, yC, 6.8], [-7.4, yC, 3.6], [1.2, yC, 3.6], [1.2, yC, 1.7]] });
    P.push({ kind: 'chem', r: 0.1, chem: 'D-1703', pts: [[-2.2, yC, 7.2], [-2.2, yC, 5.1], [-8.4, yC, 5.1], [-8.4, yC, 1.7]] });
    P.push({ kind: 'chem', r: 0.1, chem: 'D-1704', pts: [[2.9, yC, 7.05], [2.9, yC, 5.7], [-3.6, yC, 5.7], [-3.6, yC, 1.7]] });
    P.push({ kind: 'sludge', r: 0.14, pts: [[12.8, yS, 3.1], [12.8, yS, 6.9]] });
    P.push({ kind: 'sludge', r: 0.14, pts: [[14.7, yS, 8.8], [16.9, yS, 8.8]] });
    P.push({ kind: 'sludge', r: 0.14, pts: [[20.3, yS, 8.8], [22.5, yS, 8.8]] });
    P.push({ kind: 'air', r: 0.11, pts: [[-6.4, yA, -7.05], [-6.4, yA, -4.4], [-8.4, yA, -4.4], [-8.4, yA, -1.7]] });
    P.push({ kind: 'air', r: 0.11, pts: [[-6.4, yA, -4.4], [-3.6, yA, -4.4], [-3.6, yA, -1.7]] });

    var colBase = { water: pal.pipe, chem: pal.chem, sludge: pal.pipeS, air: pal.pipe };
    var colFlow = { water: pal.pipeW, chem: pal.pipeC, sludge: pal.pipeS, air: pal.pipeA };
    /* [P0 2026-12-30] 배관 병합 — 본관+이음(파이프 1메시)·플랜지(1메시)로 합치고, 흐름 오버레이만 기존처럼 배관별 1메시 유지 */
    var pipeParts = [], flangeParts = [], pipeV = 0;
    for (var i = 0; i < P.length; i++) {
      var def = P[i];
      var pts = [];
      for (var k = 0; k < def.pts.length; k++) pts.push(new T.Vector3(def.pts[k][0], def.pts[k][1], def.pts[k][2]));
      var curve = pts.length > 2 ? new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.12) : new T.LineCurve3(pts[0], pts[1]);
      var len = curve.getLength();
      var segs = Math.max(6, Math.round(len * 1.3));
      var rad = def.r, rseg = def.kind === 'chem' || def.kind === 'air' ? 8 : 10;
      var baseCol = t3Linear(colBase[def.kind]);
      var flowStart = pipeV, tgeo = new T.TubeGeometry(curve, segs, rad, rseg, false);
      pipeParts.push({ geo: tgeo, color: baseCol, em: baseCol, emI: 0.14 });
      pipeV += tgeo.attributes.position.count;
      // bend joints — 같은 재질 클래스(파이프)로 함께 병합
      for (var j = 1; j < pts.length - 1; j++) {
        var sg = new T.SphereGeometry(rad * 1.18, 8, 6); sg.translate(pts[j].x, pts[j].y, pts[j].z);
        pipeParts.push({ geo: sg, color: baseCol, em: baseCol, emI: 0.14 });
        pipeV += sg.attributes.position.count;
      }
      /* [v2.9] 배관 플랜지 — 관 양단 + 약 2.4m 간격 중간 플랜지(곡선 접선에 수직 정렬) · lowFx에서는 생략 */
      try {
        if (!ctx.forceLow && !ctx.lowLod) {
          ctx.fgeo = ctx.fgeo || {};
          var fg = ctx.fgeo[rad] || (ctx.fgeo[rad] = new T.TorusGeometry(rad * 1.55, rad * 0.36, 6, 14));
          var nj = Math.max(1, Math.round(len / 2.4));
          var fj = [0.035, 0.965];
          for (var jj = 1; jj < nj; jj++) fj.push(jj / nj);
          var zAxis = new T.Vector3(0, 0, 1);
          for (var fi = 0; fi < fj.length; fi++) {
            var tt = Math.max(0.01, Math.min(0.99, fj[fi]));
            var fp = curve.getPointAt(tt), ftg = curve.getTangentAt(tt).normalize();
            var fq = new T.Quaternion().setFromUnitVectors(zAxis, ftg);
            flangeParts.push({ geo: fg, matrix: new T.Matrix4().compose(fp, fq, new T.Vector3(1, 1, 1)), color: baseCol, em: baseCol, emI: 0.1 });
          }
        }
      } catch (ef) {}
      /* 흐름 오버레이(가산 대시) — lowFx 에서는 생략(기존 동일) */
      var ft = null, fmat = null, fgeo = null;
      if (!ctx.forceLow && !ctx.lowLod) {
        ft = ctx.dashTex.clone(); ft.needsUpdate = true; ft.wrapS = T.RepeatWrapping;
        ft.repeat.set(Math.max(2, len / 1.6), 1);
        fmat = new T.MeshBasicMaterial({ map: ft, color: colFlow[def.kind], transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false });
        fgeo = new T.TubeGeometry(curve, segs, rad * 1.05, rseg, false);
        var flow = new T.Mesh(fgeo, fmat); flow.renderOrder = 3; ctx.pipeGroup.add(flow);
      }
      ctx.flows.push({ tex: ft, mat: fmat, mrg: null, geo: fgeo, curve: curve, segs: segs, rad: rad, rseg: rseg,
        kind: def.kind, out: def.out, chem: def.chem, len: len, speed: 1, sev: 'normal',
        colFlow: colFlow[def.kind], colBase: colBase[def.kind], links: pipeLinkUnits(def.pts, mm),
        alert: '', alertCol: 0, aura: null, auraMat: null, _s: flowStart, _c: pipeV - flowStart });
    }
    /* [2027-01-02] 블로워 BL-1601A/B 토출 헤더 접합 마감 — 분기관·플랜지·엘보·관 지지대(High 전용 · TW_PIPE_BASE 병합으로 추가 DC 0) */
    if (!ctx.lowLod && !ctx.forceLow) {
      try {
        var colAirB = t3Linear(colBase.air), colFlB = t3Linear(pal.metal), colStB = t3Linear(pal.dark);
        function _hTube(p0, p1, rad, col) {
          var cv = new T.LineCurve3(new T.Vector3(p0[0], p0[1], p0[2]), new T.Vector3(p1[0], p1[1], p1[2]));
          var tg = new T.TubeGeometry(cv, 4, rad, 8, false);
          pipeParts.push({ geo: tg, color: col, em: col, emI: 0.18 });
        }
        function _hDisc(x, y, z, rad, col, axis) {
          var dg = new T.CylinderGeometry(rad, rad, 0.07, 14);
          if (axis === 'x') dg.rotateZ(Math.PI / 2); else if (axis === 'z') dg.rotateX(Math.PI / 2);
          dg.translate(x, y, z);
          pipeParts.push({ geo: dg, color: col, em: col, emI: 0.12 });
        }
        var hx = -6.4, hy = yA;
        /* A/B 블로워 내측 토출구 → 헤더 분기관 + 양단 플랜지 + 엘보 */
        [[-7.08, 1], [-5.72, -1]].forEach(function (br) {
          _hTube([br[0], hy, -6.35], [hx, hy, -6.35], 0.085, colAirB);
          _hDisc(br[0] + br[1] * 0.02, hy, -6.35, 0.15, colFlB, 'x');
          _hDisc(hx + br[1] * 0.10, hy, -6.35, 0.13, colFlB, 'x');
          var eb = new T.SphereGeometry(0.105, 8, 6); eb.translate(hx, hy, -6.35);
          pipeParts.push({ geo: eb, color: colAirB, em: colAirB, emI: 0.16 });
        });
        /* 헤더 본관 추가 플랜지(상·하단) */
        _hDisc(hx, hy, -7.05, 0.15, colFlB, 'z'); _hDisc(hx, hy, -4.4, 0.15, colFlB, 'z');
        /* 관 지지대(스탠드) — 헤더·좌우 분기관 하부 */
        [[-6.4, -5.45], [-6.4, -4.4], [-8.4, -3.05], [-3.6, -3.05]].forEach(function (sp) {
          var post = new T.BoxGeometry(0.08, hy - 0.14, 0.08); post.translate(sp[0], (hy - 0.14) / 2, sp[1]);
          pipeParts.push({ geo: post, color: colStB, em: colStB, emI: 0.05 });
          var sad = new T.BoxGeometry(0.30, 0.05, 0.12); sad.translate(sp[0], hy - 0.13, sp[1]);
          pipeParts.push({ geo: sad, color: colFlB, em: colFlB, emI: 0.08 });
          var base2 = new T.BoxGeometry(0.24, 0.05, 0.24); base2.translate(sp[0], 0.025, sp[1]);
          pipeParts.push({ geo: base2, color: colStB, em: colStB, emI: 0.05 });
        });
      } catch (eHD) {}
    }
    if (pipeParts.length) {
      var pres = t3MergeParts(pipeParts);
      var pmesh = new T.Mesh(pres.geo, ctx.twMats.pipe); pmesh.name = 'TW_PIPE_BASE'; pmesh.castShadow = true; pmesh.receiveShadow = true;
      ctx.pipeGroup.add(pmesh); (ctx.twMerged = ctx.twMerged || []).push(pmesh);
      for (var fi2 = 0; fi2 < ctx.flows.length; fi2++) { var ff = ctx.flows[fi2]; ff.mrg = { geo: pres.geo, start: ff._s, count: ff._c }; delete ff._s; delete ff._c; }
    }
    if (flangeParts.length) {
      var fres = t3MergeParts(flangeParts);
      var fmesh = new T.Mesh(fres.geo, ctx.twMats.flange); fmesh.name = 'TW_PIPE_FLANGE'; fmesh.castShadow = true;
      ctx.pipeGroup.add(fmesh);
    }
    // valve wheels — 바퀴+스템(1메시), 밸브 본체·본네트·양측 플랜지(1메시)로 병합
    var valves = [[-22.65, yP, 0], [8.6, yP, 0], [27.4, yP, 0], [-12.5, yC, 6.4], [-7.4, yC, 6.0], [-2.2, yC, 6.4], [2.9, yC, 6.3]];
    var vgeo = new T.TorusGeometry(0.17, 0.045, 6, 14); vgeo.rotateX(Math.PI / 2);
    var sgeo = new T.CylinderGeometry(0.03, 0.03, 0.28, 6);
    var vmat = new T.MeshStandardMaterial({ color: pal.accent, metalness: 0.3, roughness: 0.35, emissive: pal.accent, emissiveIntensity: 0.25 });
    ctx.valveMat = vmat;
    /* [v2.9] 밸브 본체(게이트 밸브)·본네트·양측 플랜지 */
    var vbGeo = new T.BoxGeometry(0.42, 0.44, 0.44), bnGeo = new T.BoxGeometry(0.2, 0.26, 0.2);
    var vbMat = new T.MeshStandardMaterial({ color: pal.metal, metalness: 0.62, roughness: 0.34 });
    var flfGeo = new T.TorusGeometry(0.19 * 1.55, 0.19 * 0.36, 6, 14), xAxis = new T.Vector3(1, 0, 0), zAxis2 = new T.Vector3(0, 0, 1);
    var vWheelParts = [], vBodyParts = [], qFl = new T.Quaternion().setFromUnitVectors(zAxis2, xAxis);
    for (var v = 0; v < valves.length; v++) {
      var vx = valves[v][0], vy = valves[v][1], vz = valves[v][2];
      vWheelParts.push({ geo: vgeo, matrix: new T.Matrix4().makeTranslation(vx, vy + 0.22, vz) });
      vWheelParts.push({ geo: sgeo, matrix: new T.Matrix4().makeTranslation(vx, vy + 0.07, vz) });
      vBodyParts.push({ geo: vbGeo, matrix: new T.Matrix4().makeTranslation(vx, vy, vz) });
      vBodyParts.push({ geo: bnGeo, matrix: new T.Matrix4().makeTranslation(vx, vy + 0.32, vz) });
      [-0.34, 0.34].forEach(function (dx) { vBodyParts.push({ geo: flfGeo, matrix: new T.Matrix4().compose(new T.Vector3(vx + dx, vy, vz), qFl, new T.Vector3(1, 1, 1)) }); });
    }
    var vw = t3MergeParts(vWheelParts), vbd = t3MergeParts(vBodyParts);
    var mw = new T.Mesh(vw.geo, vmat); mw.name = 'TW_VALVE_WHEEL'; ctx.pipeGroup.add(mw);
    var mb = new T.Mesh(vbd.geo, vbMat); mb.name = 'TW_VALVE_BODY'; mb.castShadow = true; ctx.pipeGroup.add(mb);
  }

  /* ---- 이상 배관 강조용 오라 튜브(지연 생성) ---- */
  function t3FlowAura(ctx, f) {
    if (f.aura || !f.curve) return;
    var T = window.THREE;
    var geo = new T.TubeGeometry(f.curve, f.segs, f.rad * 3.4, f.rseg, false);
    var mat = new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    var mesh = new T.Mesh(geo, mat); mesh.renderOrder = 4; mesh.visible = false; mesh.name = 'FLOW_AURA_' + f.kind;
    ctx.pipeGroup.add(mesh); f.aura = mesh; f.auraMat = mat;
  }
  /* ---- 이상 설비 경고 오라: 확산 웨이브 링 + 상단 글로우 스프라이트(지연 생성, 이상 설비만) ---- */
  function t3UnitAlertFx(ctx, unit, tt, i) {
    var T = window.THREE;
    var lv = unit.alarmLv;
    var acol = lv === 'safe' ? 0x2BB894 : (lv === 'caution' ? 0xf5be18 : (lv === 'ies' ? 0xfb923c : 0xff3b30));
    if (!unit.waveRing) {
      var wgeo = t3RingGeo();
      var wmat = new T.MeshBasicMaterial({ color: acol, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, fog: false });
      var wr = new T.Mesh(wgeo, wmat); wr.name = 'ALERT_WAVE_' + unit.id; wr.rotation.x = -Math.PI / 2; wr.position.y = 0.062; wr.renderOrder = 2; wr.visible = false;
      wr.scale.set(unit.ringR, unit.ringR, 1); unit.group.add(wr); unit.waveRing = wr;
      if (ctx.glowTex) {
        var smat = new T.SpriteMaterial({ map: ctx.glowTex, color: acol, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false });
        var sp = new T.Sprite(smat); sp.name = 'ALERT_HALO_' + unit.id; sp.renderOrder = 4; sp.visible = false; unit.group.add(sp); unit.halo = sp;
      }
    }
    var wr2 = unit.waveRing; wr2.visible = true;
    var waveSpeed = lv === 'caution' ? 0.62 : 0.95;
    var frac = (tt * waveSpeed + i * 0.37) % 1;
    var ws = unit.ringR * (1.04 + 1.05 * frac);
    wr2.scale.set(ws, ws, 1);
    wr2.material.color.setHex(acol);
    wr2.material.opacity = (1 - frac) * (lv === 'caution' ? 0.66 : 0.95);
    if (unit.halo) {
      var hy = unit.def ? unit.def.h * 0.55 : 1.5;
      var hp = 0.5 + 0.5 * Math.sin(tt * (lv === 'caution' ? 5.4 : 8.6) + i * 1.3);
      unit.halo.visible = true;
      unit.halo.position.set(0, hy, 0);
      var hs = unit.ringR * (2.1 + 0.14 * Math.sin(tt * 2.6 + i));
      unit.halo.scale.set(hs, hs, 1);
      unit.halo.material.color.setHex(acol);
      unit.halo.material.opacity = (lv === 'caution' ? 0.20 : 0.28) + (lv === 'caution' ? 0.14 : 0.26) * hp;
    }
  }

  function t3UpdateIes(ctx) {
    var T = window.THREE;
    var on = (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none' && IES_SCEN[IES.id]);
    var key = on ? (IES.id + (IES.applied ? ':applied' : '')) : '';
    if (ctx.iesKey === key) return;
    ctx.iesKey = key;
    if (ctx.iesGroup) { ctx.scene.remove(ctx.iesGroup); ctx.iesGroup = null; }
    if (!on) return;
    var sc = IES_SCEN[IES.id], g = new T.Group(), iesAp = !!IES.applied, cool = [34, 211, 238];
    for (var i = 0; i < sc.zones.length; i++) {
      var z = sc.zones[i], zrgb = iesAp ? cool : z.rgb, col = new T.Color(); col.setRGB(zrgb[0] / 255, zrgb[1] / 255, zrgb[2] / 255);
      var fm = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: iesAp ? 0.10 : 0.15, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
      var fill = new T.Mesh(new T.CircleGeometry(1, 48), fm);
      fill.rotation.x = -Math.PI / 2; fill.position.set(sc.x, 0.04 + i * 0.004, sc.z); fill.scale.set(z.rx, z.rz, 1); g.add(fill);
      var rm = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: iesAp ? 0.55 : 0.75, side: T.DoubleSide, depthWrite: false });
      var ring = new T.Mesh(new T.RingGeometry(0.985, 1.0, 64), rm);
      ring.rotation.x = -Math.PI / 2; ring.position.set(sc.x, 0.045 + i * 0.004, sc.z); ring.scale.set(z.rx, z.rz, 1); g.add(ring);
    }
    ctx.iesGroup = g; ctx.scene.add(g);
  }

  /* ---- v3.7 서치라이트 광선 기둥 — 이상 설비(주의/경고/위험)·IES 발원지에만 생성(정상 설비 0) ---- */
  function t3BeamMake(ctx, key, w) {
    var T = window.THREE;
    var g = new T.Group(); g.name = 'BEAM_' + key;
    var geo = t3BeamGeo(), tex = t3BeamGradientTex();
    var glow = ctx.glowTex || t3RadialTexture();
    function cone() {
      var m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, color: BEAM_COL[w.mode] || 0xff3b30, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }));
      m.renderOrder = 6; m.frustumCulled = false; g.add(m); return m;
    }
    var b = { key: key, kind: w.kind, group: g, outer: cone(), inner: cone(), col: new T.Color(BEAM_COL[w.mode] || 0xff3b30), tCol: new T.Color(w.color) };
    b.disc = new T.Mesh(t3BeamQuadGeo(), new T.MeshBasicMaterial({ map: glow, color: w.color, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    b.disc.rotation.x = -Math.PI / 2; b.disc.position.y = 0.052; b.disc.renderOrder = 5; g.add(b.disc);
    b.top = new T.Sprite(new T.SpriteMaterial({ map: glow, color: w.color, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    b.top.renderOrder = 7; g.add(b.top);
    b.fade = 0; b.want = true; b.mode = w.mode; b.h = w.h; b.rb = w.rb;
    g.position.set(w.x, 0.04, w.z); g.visible = false;
    ctx.beams[key] = b; ctx.scene.add(g);
    return b;
  }
  function t3SyncBeams(ctx) {
    if (!ctx) return;
    if (!ctx.beams) ctx.beams = {};
    var iesOn = (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none' && typeof IES_SCEN !== 'undefined' && IES_SCEN[IES.id]);
    var ies = iesOn ? IES_SCEN[IES.id] : null;
    var ap = !!(iesOn && IES.applied), cool = BEAM_COL.safe;
    var want = {}, key, i;
    for (i = 0; i < ctx.order.length; i++) {
      var id = ctx.order[i], unit = ctx.units[id]; if (!unit) continue;
      var sev = unit.sev;
      if (sev !== 'caution' && sev !== 'warning' && sev !== 'danger') continue;
      var d = unit.def, round = (d.kind === 'clarifier' || d.kind === 'chem');
      if (ies && Math.abs(d.x - ies.x) < 0.6 && Math.abs(d.z - ies.z) < 0.6) continue;   /* 발원지와 같은 위치의 설비는 IES 기둥으로 일원화 */
      var hw = round ? d.r : d.w / 2, hd = round ? d.r : d.d / 2;
      var hit = !!(ies && ies.units && ies.units.indexOf(id) >= 0);
      var color, mode;
      if (hit && ap) { color = cool; mode = 'safe'; }
      else if (sev === 'danger' || (hit && ies)) { color = BEAM_COL.danger; mode = 'danger'; }
      else if (sev === 'warning') { color = BEAM_COL.warn; mode = 'warn'; }
      else { color = BEAM_COL.caution; mode = 'caution'; }
      want['u:' + id] = { x: d.x, z: d.z, rb: Math.max(hw, hd) * 1.16 + 0.8, h: Math.max(d.h + 5.2, 8.2), color: color, mode: mode, kind: 'unit' };
    }
    if (ies) {
      var z0 = ies.zones && ies.zones[0];
      var rb = z0 ? clampN(Math.max(z0.rx, z0.rz) * 0.58, 2.6, 4.8) : 3.2;
      want['ies'] = { x: ies.x, z: ies.z, rb: rb, h: 13.2, color: ap ? cool : BEAM_COL.ies, mode: ap ? 'safe' : 'ies', kind: 'ies' };
    }
    for (key in ctx.beams) {
      var b = ctx.beams[key], w = want[key];
      if (!w) { b.want = false; continue; }
      b.want = true; b.mode = w.mode; b.h = w.h; b.rb = w.rb;
      b.group.position.set(w.x, 0.04, w.z);
      b.tCol.setHex(w.color);
    }
    for (key in want) { if (!ctx.beams[key]) t3BeamMake(ctx, key, want[key]); }
  }
  function t3AnimateBeams(ctx, dt, tt) {
    if (!ctx || !ctx.beams) return;
    /* 첫 rAF 타임스탬프가 performance.now()보다 과거일 수 있어 dt가 음수가 될 수 있음 → 0~0.08로 보정 */
    var dti = (typeof dt === 'number' && isFinite(dt)) ? dt : 0.016;
    if (dti < 0) dti = 0; else if (dti > 0.08) dti = 0.08;
    var k = 1 - Math.exp(-(dti || 0.016) * 4.5);
    var names = Object.keys(ctx.beams);
    for (var i = 0; i < names.length; i++) {
      var b = ctx.beams[names[i]];
      if (b.fade < 0 || isNaN(b.fade)) b.fade = 0;
      if (b.want) { b.fade += dti * 3.2; if (b.fade > 1) b.fade = 1; b.group.visible = true; }
      else { b.fade -= dti * 2.4; if (b.fade <= 0) { b.fade = 0; b.group.visible = false; } }
      if (!b.group.visible) continue;
      var md = BEAM_MODE[b.mode] || BEAM_MODE.warn;
      b.col.lerp(b.tCol, k);   /* 색상 부드러운 전환(IES 현장조치 청록 등) */
      var p = 0.5 + 0.5 * Math.sin(tt * md.sp + i * 0.85);
      var op = (md.amin + (1 - md.amin) * p) * b.fade * (ctx.lowFx ? 0.8 : 1);
      b.outer.material.opacity = md.o * op;
      b.inner.material.opacity = md.i * op;
      b.disc.material.opacity = md.d * op;
      b.top.material.opacity = md.t * op;
      b.outer.material.color.copy(b.col); b.inner.material.color.copy(b.col); b.disc.material.color.copy(b.col); b.top.material.color.copy(b.col);
      var sc = 1 + 0.025 * Math.sin(tt * 2.4 + i * 1.2);
      b.outer.scale.set(b.rb * sc, b.h, b.rb * sc);
      b.outer.rotation.y = tt * 0.30 + i;
      b.inner.visible = !ctx.lowFx;
      b.inner.scale.set(b.rb * 0.55 * sc, b.h * 0.95, b.rb * 0.55 * sc);
      b.inner.rotation.y = -tt * 0.45;
      var dsz = b.rb * 2.5 * sc;
      b.disc.scale.set(dsz, dsz, 1);
      b.top.position.y = b.h + 0.1;
      var tsz = Math.max(0.8, b.rb * 0.85);
      b.top.scale.set(tsz, tsz, 1);
    }
  }
  function t3BeamState(ctx) {
    var out = [];
    if (!ctx || !ctx.beams) return out;
    var names = Object.keys(ctx.beams);
    for (var i = 0; i < names.length; i++) {
      var b = ctx.beams[names[i]];
      if (!b.want && !b.group.visible) continue;
      out.push({ key: names[i], kind: b.kind, mode: b.mode, color: '#' + b.col.getHexString(), target: '#' + b.tCol.getHexString(),
        opacity: +b.outer.material.opacity.toFixed(3), fade: +b.fade.toFixed(2), visible: !!(b.group.visible && b.want),
        x: +b.group.position.x.toFixed(2), z: +b.group.position.z.toFixed(2), h: +b.h.toFixed(1), rb: +b.rb.toFixed(2), inner: !!(b.inner && b.inner.visible) });
    }
    return out;
  }

  /* ---- 회전기계 실시간 가동 상태 색상 (현장 표준 · 2026-12-31) ----
     run 적색(정상 가동) · stop 회색(정상 정지) · fault 노란색 고정(고장) · anom/nodata 노란색 깜빡임(그 밖의 이상·통신두절)
     X.eqLive[unitId] 로 주입되며, 상태가 바뀐 설비의 재질/정점색만 부분 갱신한다(씬 재마운트 없음). */
  var EQL_COL = {run: 0xef4444, stop: 0x94a3b8, fault: 0xfacc15, anom: 0xfacc15, nodata: 0xfacc15};
  var EQL_EM = {run: 0.5, stop: 0.1, fault: 1.0, anom: 0.95, nodata: 0.7};
  function t3EqRestore(ctx, unit) {
    if (!window.THREE || !ctx || !ctx.mats) return;
    if (unit.mats) {
      var names = ['concrete', 'metal', 'accent', 'rail', 'dark'];
      for (var k = 0; k < names.length; k++) {
        var arr = unit.mats[names[k]]; if (!arr) continue;
        var baseMat = ctx.mats[names[k]];
        for (var j = 0; j < arr.length; j++) {
          var mat = arr[j];
          if (mat.color && baseMat && baseMat.color) mat.color.copy(baseMat.color);
          if (mat.emissive && baseMat && baseMat.emissive) { mat.emissive.copy(baseMat.emissive); mat.emissiveIntensity = baseMat.emissiveIntensity; }
        }
      }
    }
    if (unit.twR) for (var ri = 0; ri < unit.twR.length; ri++) { var rr = unit.twR[ri], bm = ctx.mats[rr.cls] || ctx.mats.metal; if (bm && bm.color) t3WriteCol(rr, bm.color); }
  }
  /* ---- [2026-12-31] 개별 호기 3D 상태 색상 (호기 메쉬 단위 독립 적용) ----
     run 적색(정상 가동) · stop 회색(정상 정지) · fault 노란색 고정(고장) · anom/nodata 노란색 깜빡임(그 밖의 이상)
     X.eqLive[tag] 로 주입되며(예: {'G-1101A':'run','G-1101B':'stop'}), 상태가 바뀐 호기의 정점 색상만 부분 갱신한다(재마운트 없음). */
  var EQL_RGB = {run: [239, 68, 68], stop: [148, 163, 184], fault: [250, 204, 21], anom: [250, 204, 21], nodata: [250, 204, 21]};
  var EQL_HEX = {run: 0xef4444, stop: 0x94a3b8, fault: 0xfacc15, anom: 0xfacc15, nodata: 0xfacc15};
  var EQL_EM = {run: 0.5, stop: 0.1, fault: 1.0, anom: 0.95, nodata: 0.7};
  function t3EqBaseOf(ctx, cls) {
    var T = window.THREE;
    if (cls === 'accent') return {col: ctx.mats.accent.color, em: ctx.mats.accent.emissive, emI: 0.28};
    if (cls === 'beacon') return {col: new T.Color(0x23C99A), em: new T.Color(0x23C99A), emI: 1.25};
    var c = t3TwClassColor(ctx, cls); return {col: {r: c[0], g: c[1], b: c[2]}, em: {r: 0, g: 0, b: 0}, emI: 0};
  }
  function t3EqPaintTag(ctx, tag, st) {
    if (!ctx || !ctx.eqRanges || !window.THREE) return;
    var rng = ctx.eqRanges[tag]; if (!rng || !rng.length) return;
    ctx.eqState = ctx.eqState || {};
    var key = st || '';
    if (ctx.eqState[tag] === key) return;
    ctx.eqState[tag] = key;
    var T = window.THREE, blink = (key === 'anom' || key === 'nodata');
    var c3 = key ? new T.Color(EQL_HEX[key] != null ? EQL_HEX[key] : EQL_HEX.stop) : null;
    var tint = (key === 'stop') ? 0.80 : (key === 'fault' ? 0.88 : 0.74);
    for (var i = 0; i < rng.length; i++) {
      var r = rng[i], base = t3EqBaseOf(ctx, r.cls);
      if (!c3) {
        t3WriteCol(r, base.col);
        t3WriteEmis(r, base.em, base.emI, 0);
      } else {
        var bc = new T.Color();
        bc.setRGB(base.col.r != null ? base.col.r : base.col[0], base.col.g != null ? base.col.g : base.col[1], base.col.b != null ? base.col.b : base.col[2]);
        var isLed = (r.cls === 'accent' || r.cls === 'beacon');
        bc.lerp(c3, isLed ? Math.min(0.95, tint + 0.16) : tint);
        t3WriteCol(r, bc);
        var emI, amp;
        if (blink) { emI = isLed ? 0.55 : 0.32; amp = isLed ? 0.75 : 0.5; }
        else if (key === 'stop') { emI = isLed ? 0.16 : 0.05; amp = 0; }
        else { emI = isLed ? 1.15 : EQL_EM[key]; amp = 0; }
        t3WriteEmis(r, c3, emI, amp);
      }
    }
  }
  function t3EqSelUpdate(ctx) {
    if (!ctx || !ctx.eqGroup || !window.THREE) return;
    var T = window.THREE;
    if (!ctx.eqSelRing) {
      var rg = new T.TorusGeometry(1, 0.05, 6, 40);
      var rm = new T.MeshBasicMaterial({color: ctx.pal.accent, transparent: true, opacity: 0.95, depthWrite: false, fog: false});
      var ring = new T.Mesh(rg, rm); ring.name = 'EQ_SEL_RING'; ring.visible = false; ring.renderOrder = 5;
      ctx.scene.add(ring); ctx.eqSelRing = ring;
    }
    var ring2 = ctx.eqSelRing, tag = X.eqSel, def = (tag && ctx.eqDefs) ? ctx.eqDefs[tag] : null;
    if (!def) { ring2.visible = false; return; }
    ring2.visible = true;
    ring2.rotation.set(Math.PI / 2, 0, 0);
    if (def.kind === 'agit') { ring2.position.set(def.x, (def.y0 || 0) + 0.86, def.z); ring2.scale.set(0.5, 0.5, 1); }
    else if (def.kind === 'reducer') { ring2.position.set(def.x, (def.y0 || 0) + 0.13, def.z); ring2.scale.set(0.78, 0.78, 1); }
    else { var rr = def.kind === 'blower' ? (t3MeshyOn(ctx) && T3_EQ_MESHY[def.tag] ? 1.32 : 0.86) : 0.68; ring2.position.set(def.x, 0.2, def.z); ring2.scale.set(rr, rr, 1); }
    ring2.material.color.setHex(ctx.pal.accent);
  }
  function t3EqTopY(def) {
    if (def.kind === 'agit') return (def.y0 || 0) + 1.45;
    if (def.kind === 'reducer') return (def.y0 || 0) + 0.75;
    if (def.kind === 'blower') return 1.0;
    return 0.75;
  }
  /* ---- [2026-12-31] 개별 호기(BL-1601A/B 등) EWMA ! 마커 위치 ----
     블로워(BL-1601A/B)는 뒤쪽에 있어 기본 위치(y=1.85)에서는 S-1105 유닛 마커(x=1.2, y=5.4)와
     기본 카메라 시점에서 화면상 8px 이내로 겹친다 → A/B 를 좌우 ±2.6·높이 3.2/6.0·z -1.0 로 분리해
     세 마커 최소 화면 간격 40px 이상 확보(2026-12-31 검증: overview 45px · process 45px). */
  function t3EqMarkPos(def) {
    if (def.kind === 'blower') {
      var right = /B$/.test(def.tag) ? 1 : -1;
      return [def.x + right * 2.6, right > 0 ? 6.0 : 3.2, def.z - 1.0];
    }
    return [def.x, t3EqTopY(def) + 0.85, def.z];
  }
  /* 개별 호기(BL-1601A/B 등) EWMA ! 마커 — 원인 태그가 해당 호기에 걸릴 때만 표시 */
  function t3EqEwmaSync(ctx) {
    if (!ctx || !ctx.eqDefs || !window.THREE) return;
    ctx.eqEwma = ctx.eqEwma || {};
    for (var tag in ctx.eqDefs) {
      if (!ctx.eqRanges || !ctx.eqRanges[tag]) continue;
      var lv = (X.ewma && (X.ewma[tag] === 'over' || X.ewma[tag] === 'near')) ? X.ewma[tag] : '';
      var rec = ctx.eqEwma[tag];
      if (!lv) { if (rec && rec.spr) rec.spr.visible = false; continue; }
      var def = ctx.eqDefs[tag];
      if (!rec) {
        var T = window.THREE;
        var sm = new T.SpriteMaterial({map: t3EwmaMarkTex(ctx, lv), transparent: true, depthWrite: false, depthTest: false, fog: false, sizeAttenuation: false});
        var sp = new T.Sprite(sm); sp.name = 'EQ_EWMA_MARK_' + tag; sp.renderOrder = 9; sp.scale.set(0.052, 0.052, 1);
        var _mp = t3EqMarkPos(def); sp.position.set(_mp[0], _mp[1], _mp[2]); ctx.scene.add(sp);
        rec = ctx.eqEwma[tag] = {spr: sp, def: def};
      }
      rec.spr.material.map = t3EwmaMarkTex(ctx, lv); rec.spr.material.needsUpdate = true; rec.spr.visible = true;
      var _mp2 = t3EqMarkPos(def); rec.spr.position.set(_mp2[0], _mp2[1], _mp2[2]);
    }
  }
  function t3EqSync(ctx) {
    if (!ctx || !ctx.eqRanges) return;
    var map = (X.eqLive && typeof X.eqLive === 'object') ? X.eqLive : null;
    for (var tag in ctx.eqRanges) t3EqPaintTag(ctx, tag, map ? (map[tag] || '') : '');
    try { t3EqSelUpdate(ctx); } catch (e0) {}
    try { t3EqEwmaSync(ctx); } catch (e1) {}
  }
  function t3EqLivePaint(ctx, unit, u, eql) {
    var T = window.THREE; if (!T) return;
    var col = EQL_COL[eql] != null ? EQL_COL[eql] : EQL_COL.stop;
    var em = EQL_EM[eql] != null ? EQL_EM[eql] : 0.6;
    var blink = (eql === 'anom' || eql === 'nodata');
    var c3 = new T.Color(col);
    var tint = (eql === 'stop') ? 0.78 : 0.6;
    unit.eqLive = eql; unit.sev = 'normal'; unit.blink = blink; unit.etaSoon = false;
    if (unit.mats) {
      var names = ['concrete', 'metal', 'accent', 'rail', 'dark'];
      for (var k = 0; k < names.length; k++) {
        var arr = unit.mats[names[k]]; if (!arr) continue;
        var baseMat = ctx.mats[names[k]];
        for (var j = 0; j < arr.length; j++) {
          var mat = arr[j];
          if (mat.color && baseMat && baseMat.color) mat.color.copy(baseMat.color).lerp(c3, tint);
          if (mat.emissive) { mat.emissive.setHex(col); mat.emissiveIntensity = blink ? 0.35 : em; }
        }
      }
      var bcs = unit.mats.beacon;
      if (bcs) for (var b = 0; b < bcs.length; b++) { bcs[b].color.setHex(col); bcs[b].emissive.setHex(col); bcs[b].emissiveIntensity = blink ? 1.7 : 1.25; }
    }
    if (unit.twR) {
      var cT = new T.Color(col);
      for (var ri = 0; ri < unit.twR.length; ri++) {
        var rr = unit.twR[ri];
        t3WriteCol(rr, cT); t3WriteEmis(rr, cT, blink ? 0.35 : em, blink ? 0.55 : 0);
      }
    }
    var alarm = (eql === 'fault' || eql === 'anom' || eql === 'nodata');
    unit.alarmLv = alarm ? 'caution' : '';
    unit.ring.visible = alarm || unit.selected;
    if (unit.ring.visible) { unit.ring.material.color.setHex(alarm ? col : ctx.pal.accent); unit.ring.material.opacity = alarm ? 0.85 : 0.8; }
    if (unit.runRing) unit.runRing.visible = false;
  }

  function t3PaintUnit(ctx, unit, u) {
    if (!unit) return;
    /* [2026-12-31] LIVE 4색은 수조·구역(unit) 단위가 아니라 개별 호기 메쉬(eqTag) 단위로만 적용한다 → t3EqSync() */
    if (unit.eqLive) { unit.eqLive = ''; }
    var sev = u ? u.sev : (unit.sev || 'normal');
    unit.sev = sev;
    if (X.heatmap) { try { t3HeatPad(unit); } catch (eHp) {} }
    unit.blink = u ? !!u.blink : false;
    unit.etaSoon = u ? !!u.etaSoon : false;
    var col = t3SevColor(sev);
    var ies = (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none' && typeof IES_SCEN !== 'undefined' && IES_SCEN[IES.id]) ? IES_SCEN[IES.id] : null;
    var iesHit = !!(ies && ies.units && ies.units.indexOf(unit.id) >= 0);
    var iesSrc = !!(ies && ies.src && String(ies.src).indexOf(unit.id) >= 0);
    unit.iesHit = iesHit; unit.iesSrc = iesSrc;
    var iesCol = (ies && ies.applied) ? 0x2BB894 : 0xfb923c;
    if (unit.mats) {
      var names = ['concrete', 'metal', 'accent', 'rail', 'dark'];
      for (var k = 0; k < names.length; k++) {
        var arr = unit.mats[names[k]]; if (!arr) continue;
        var baseMat = ctx.mats[names[k]];
        for (var j = 0; j < arr.length; j++) {
          var mat = arr[j];
          if (sev === 'normal' || sev === 'unknown') {
            mat.emissive.copy(baseMat.emissive);
            mat.emissiveIntensity = baseMat.emissiveIntensity;
            if (unit.selected) { mat.emissive.setHex(ctx.pal.accent); mat.emissiveIntensity = Math.max(0.22, baseMat.emissiveIntensity); }
            else if (iesHit && names[k] === 'accent') { mat.emissive.setHex(iesCol); mat.emissiveIntensity = 0.85; }
            else if (names[k] === 'accent') { mat.emissive.setHex(ctx.pal.accent); mat.emissiveIntensity = Math.max(0.24, baseMat.emissiveIntensity); }
          } else if (names[k] === 'accent') {
            mat.emissive.setHex(col); mat.emissiveIntensity = sev === 'caution' ? 0.62 : 0.85;
          } else {
            mat.emissive.setHex(col); mat.emissiveIntensity = sev === 'caution' ? 0.16 : 0.34;
          }
        }
      }
      var bcs = unit.mats.beacon;
      if (bcs) for (var b = 0; b < bcs.length; b++) {
        var bc = ((sev === 'normal' || sev === 'unknown') && iesHit) ? iesCol : col;
        bcs[b].color.setHex(bc); bcs[b].emissive.setHex(bc); bcs[b].emissiveIntensity = 1.25;
      }
    }
    /* [P0] 병합 지오메트리(설비 몸체·상세·협잡물조) — 같은 규칙을 정점 속성으로 기록 */
    if (unit.twR && window.THREE) {
      var cSev = new T3Color(col), cAcc = new T3Color(ctx.pal.accent), cIes = new T3Color(iesCol);
      var isNorm = (sev === 'normal' || sev === 'unknown');
      for (var ri = 0; ri < unit.twR.length; ri++) {
        var rr = unit.twR[ri], rnm = rr.cls;
        if (rnm === 'beacon') {
          var bch = (isNorm && iesHit) ? iesCol : col, cBc = new T3Color(bch);
          t3WriteCol(rr, cBc);
          if (unit.blink) t3WriteEmis(rr, cBc, 0.85, 2.1); else t3WriteEmis(rr, cBc, 1.25, 0);
        } else if (rnm === 'accent') {
          if (isNorm) {
            if (unit.selected) t3WriteEmis(rr, cAcc, Math.max(0.22, ctx.mats.accent.emissiveIntensity), 0);
            else if (iesHit) t3WriteEmis(rr, cIes, 0.85, 0);
            else t3WriteEmis(rr, ctx.mats.accent.emissive, Math.max(0.24, ctx.mats.accent.emissiveIntensity), 0);
          } else if (unit.blink) t3WriteEmis(rr, cSev, sev === 'caution' ? 0.5 : 0.6, sev === 'caution' ? 0.45 : 0.9);
          else t3WriteEmis(rr, cSev, sev === 'caution' ? 0.62 : 0.85, 0);
        } else {
          if (isNorm) {
            if (unit.selected) t3WriteEmis(rr, cAcc, 0.22, 0);
            else { var bmq = ctx.mats[rnm] || ctx.mats.metal; t3WriteEmis(rr, bmq.emissive, bmq.emissiveIntensity, 0); }
          } else if (unit.blink) t3WriteEmis(rr, cSev, sev === 'caution' ? 0.14 : 0.22, sev === 'caution' ? 0.24 : 0.50);
          else t3WriteEmis(rr, cSev, sev === 'caution' ? 0.16 : 0.34, 0);
        }
      }
    }
    var alarm = (sev === 'caution' || sev === 'warning' || sev === 'danger' || unit.etaSoon);
    unit.alarmLv = (sev === 'danger' || sev === 'warning') ? sev : (sev === 'caution' ? 'caution' : (iesHit ? ((ies && ies.applied) ? 'safe' : 'ies') : ''));
    unit.ring.visible = alarm || unit.selected || iesHit;
    if (unit.ring.visible) {
      var rc = (sev !== 'normal' && sev !== 'unknown') ? col : ((unit.selected) ? ctx.pal.accent : ((iesHit) ? iesCol : col));
      unit.ring.material.color.setHex(rc);
      unit.ring.material.opacity = alarm ? 0.85 : (iesHit ? 0.9 : 0.8);
    }
    if (unit.runRing && unit.runRing.material) unit.runRing.material.color.setHex((iesHit && (sev === 'normal' || sev === 'unknown')) ? iesCol : 0x2BB894);
    try { t3EwmaFx(ctx, unit, u); } catch (ee) {}
  }

  /* ---- HMI 1단계: EWMA(α 0.3, ±1.96σ) 이상 설비 3D 마커·외곽 하이라이트 (2026-12-31) ----
     · over(관리한계 초과) = Red, near(관리한계 접근) = Amber — 상태색 마커 스프라이트 + 바닥 외곽 링만 절제해 표시
     · 정상 설비·배관에는 상시 발광 없음(이상 위치를 3초 안에 식별하기 위한 표시 레이어) */
  var EWMA_COL = {near: 0xF4B74B, over: 0xF05260};
  function t3EwmaMarkTex(ctx, lv) {
    var k = lv === 'over' ? 'ewmaTexOver' : 'ewmaTexNear';
    if (ctx[k]) return ctx[k];
    if (!window.THREE) return null;
    var col = lv === 'over' ? '#F05260' : '#F4B74B';
    var c = document.createElement('canvas'); c.width = 64; c.height = 64;
    var g = c.getContext('2d');
    g.clearRect(0, 0, 64, 64);
    g.beginPath(); g.moveTo(32, 50); g.lineTo(22, 38); g.lineTo(42, 38); g.closePath(); g.fillStyle = col; g.fill();
    g.beginPath(); g.arc(32, 28, 21, 0, Math.PI * 2); g.fillStyle = col; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(6,20,17,.85)'; g.stroke();
    g.fillStyle = '#061411'; g.font = '800 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 32, 29);
    var t = new window.THREE.CanvasTexture(c); t.colorSpace = window.THREE.SRGBColorSpace;
    ctx[k] = t; return t;
  }
  function t3EwmaFx(ctx, unit, u) {
    var lv = (u && u.ewma) ? u.ewma : '';
    if (!lv) {
      if (unit.ewmaRing) unit.ewmaRing.visible = false;
      if (unit.ewmaMark) unit.ewmaMark.visible = false;
      unit.ewmaLv = '';
      return;
    }
    var T = window.THREE; if (!T) return;
    var col = EWMA_COL[lv] || EWMA_COL.near;
    if (!unit.ewmaRing) {
      var rm = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false, fog: false });
      var rg = new T.Mesh(t3RingGeo(), rm);
      rg.name = 'EWMA_RING_' + unit.id; rg.rotation.x = -Math.PI / 2; rg.position.y = 0.085;
      rg.scale.set(unit.ringR * 1.26, unit.ringR * 1.26, 1); rg.renderOrder = 3; rg.visible = false;
      unit.group.add(rg); unit.ewmaRing = rg;
    }
    if (!unit.ewmaMark) {
      var sm = new T.SpriteMaterial({ map: t3EwmaMarkTex(ctx, lv), transparent: true, depthWrite: false, depthTest: false, fog: false, sizeAttenuation: false });
      var sp = new T.Sprite(sm);
      sp.name = 'EWMA_MARK_' + unit.id; sp.renderOrder = 9; sp.scale.set(0.06, 0.06, 1);
      sp.position.set(0, unit.def.h + 2.2, 0); sp.visible = false;
      unit.group.add(sp); unit.ewmaMark = sp;
    }
    unit.ewmaLv = lv;
    unit.ewmaRing.material.color.setHex(col); unit.ewmaRing.visible = true;
    unit.ewmaMark.material.map = t3EwmaMarkTex(ctx, lv); unit.ewmaMark.material.needsUpdate = true; unit.ewmaMark.visible = true;
  }

  function t3Sync(m) {
    var ctx = T3; if (!ctx) return;
    if (!m) m = X.model || model();
    ctx.model = m;
    var r = (A && A.roles) || {};
    var inQ = r.in_q ? LV(r.in_q) : null, outQ = r.out_q ? LV(r.out_q) : null, pumpR = r.pump_run ? LV(r.pump_run) : null;
    var ratioIn = inQ && inQ.value != null ? clampN(inQ.value / (inQ.design || (inQ.limits && inQ.limits.normal && inQ.limits.normal[1]) || 40), 0, 1.8) : 0.8;
    var ratioOut = outQ && outQ.value != null ? clampN(outQ.value / (outQ.design || (outQ.limits && outQ.limits.normal && outQ.limits.normal[1]) || 40), 0, 1.8) : 0.8;
    var pumpOn = pumpR && pumpR.value != null ? Number(pumpR.value) > 0.5 : (ratioOut > 0.05);
    ctx.data = { inQ: inQ, outQ: outQ, pumpR: pumpR, ratioIn: ratioIn, ratioOut: ratioOut, pumpOn: pumpOn };
    var ti = {}, ci = {}, i, t;
    (A.tanks || []).forEach(function (x) { ti[x.id] = x; });
    (A.chemicals || []).forEach(function (x) { ci[x.id] = x; });
    ctx.tankIndex = ti; ctx.chemIndex = ci;
    var alarmIds = [];
    for (i = 0; i < ctx.order.length; i++) {
      var id = ctx.order[i], u = m.units[id], unit = ctx.units[id]; if (!unit || !u) continue;
      unit.selected = (X.sel === id);
      var d = unit.def, pct = null, isChem = d.kind === 'chem';
      if (d.tank) { t = ti[d.tank]; if (t && t.pct != null) pct = t.pct; }
      if (d.chem) { t = ci[d.chem]; if (t && t.level_pct != null) pct = t.level_pct; }
      if (unit.water) {
        var pv = pct == null ? 52 : clampN(pct, 0, 100);
        unit.water.visible = true;
        /* 수위 변화 → 수면 높이 목표값(프레임에서 부드럽게 보간 + 미세 파동) */
        unit.waterTargetY = d.h * (isChem ? (0.06 + 0.86 * pv / 100) : (0.10 + 0.76 * pv / 100));
        if (d.kind === 'clarifier') unit.waterTargetY = d.h * (0.10 + 0.72 * pv / 100);
        if (unit._wy == null) { unit._wy = unit.waterTargetY; unit.water.position.y = unit.waterTargetY; }
        unit.waterMat.map.repeat.set(isChem ? 3 : (d.kind === 'clarifier' ? 2.4 : 1.6), isChem ? 3 : (d.kind === 'clarifier' ? 2.4 : 1.6));
        unit.waterMat.emissive.setHex((u.sev === 'warning' || u.sev === 'danger') ? t3SevColor(u.sev) : (isChem ? ctx.pal.chem : ctx.pal.waterEm));
        unit.waterBaseEm = (u.sev === 'warning' || u.sev === 'danger') ? 0.55 : 0.30;
        unit.waterMat.emissiveIntensity = unit.waterBaseEm;
      }
      t3PaintUnit(ctx, unit, u);
      if (u.sev === 'warning' || u.sev === 'danger') alarmIds.push(id);
    }
    try { t3EqSync(ctx); } catch (eEqS) {}
    var bl = m.units['BL-1601'] ? m.units['BL-1601'].sev : 'normal';
    var blF = bl === 'normal' ? 1 : (bl === 'caution' ? 0.65 : (bl === 'unknown' ? 0.85 : 0.35));
    ctx.blF = blF;
    for (i = 0; i < ctx.order.length; i++) {
      var ur = ctx.units[ctx.order[i]]; if (!ur || !ur.runRing) continue;
      var run = false;
      if (ur.id === 'INLET') run = ratioIn > 0.05;
      else if (ur.id === 'OUTLET') run = pumpOn && ratioOut > 0.05;
      else if (ur.id === 'BL-1601') run = blF > 0.5;
      ur.running = run; ur.runRing.visible = run;
    }
    var iesF = (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none' && typeof IES_SCEN !== 'undefined' && IES_SCEN[IES.id]) ? IES_SCEN[IES.id] : null;
    var iesFAp = !!(iesF && IES.applied);
    var _twCol = window.THREE ? new window.THREE.Color() : null;
    for (i = 0; i < ctx.flows.length; i++) {
      var f = ctx.flows[i];
      if (f.kind === 'water') f.speed = (f.out ? (0.45 + 2.4 * ratioOut) : (0.45 + 2.6 * ratioIn)) * (f.out && !pumpOn ? 0.12 : 1);
      else if (f.kind === 'air') f.speed = 1.1 + 2.4 * blF;
      else if (f.kind === 'chem') { var cu = f.chem ? m.units[f.chem] : null; var cs = cu ? cu.sev : 'normal'; f.speed = (cs === 'normal' || cs === 'unknown') ? 1.15 : 0.45; }
      else if (f.kind === 'sludge') f.speed = 0.9;
      /* 이상 설비(주의·경고·위험)·IES 발원지와 연결된 배관 → 강조색·가속·오라 펄스 */
      var fws = linksWorstSev(f.links || [], m), fIesHit = false;
      if (iesF && iesF.units && f.links) { for (var fi = 0; fi < f.links.length; fi++) { if (iesF.units.indexOf(f.links[fi]) >= 0) { fIesHit = true; break; } } }
      var fal = '';
      if (fws === 'danger' || fws === 'warning') fal = fws;
      else if (fws === 'caution') fal = 'caution';
      else if (fIesHit) fal = iesFAp ? 'safe' : 'ies';
      if (fal) {
        var facol = fal === 'safe' ? 0x2BB894 : (fal === 'caution' ? 0xf5be18 : (fal === 'ies' ? 0xfb923c : 0xff3b30));
        f.alert = fal; f.alertCol = facol;
        if (f.mat) f.mat.color.setHex(facol);
        if (f.mrg) { _twCol.setHex(facol); t3WriteEmis(f.mrg, _twCol, fal === 'caution' ? 0.55 : 0.9, 0); }
        f.speed = Math.max(f.speed * (fal === 'caution' ? 1.5 : 2.3), fal === 'caution' ? 1.6 : 2.4);
        if (!ctx.forceLow && !ctx.lowLod) { try { t3FlowAura(ctx, f); } catch (ea) {} }
        if (f.aura) { f.aura.visible = true; f.auraMat.color.setHex(facol); }
      } else {
        f.alert = ''; f.alertCol = 0;
        if (f.mat) f.mat.color.setHex(f.colFlow);
        if (f.mrg) { _twCol.setHex(f.colBase); t3WriteEmis(f.mrg, _twCol, 0.14, 0); }
        if (f.aura) f.aura.visible = false;
      }
    }
    var vm = ctx.valveMat;
    if (vm) { var worst = 'normal'; for (i = 0; i < ctx.order.length; i++) { var us = m.units[ctx.order[i]].sev; if (us === 'danger') worst = 'danger'; else if (us === 'warning' && worst !== 'danger') worst = 'warning'; else if (us === 'caution' && worst === 'normal') worst = 'caution'; } if (worst === 'normal') { vm.color.setHex(ctx.pal.accent); vm.emissive.setHex(ctx.pal.accent); } else { vm.color.setHex(t3SevColor(worst)); vm.emissive.setHex(t3SevColor(worst)); } }
    t3UpdateIes(ctx);
    try { t3SyncBeams(ctx); } catch (eb) {}
    try { t3ApplyOpacityAll(ctx); } catch (eop) {}
    var sig = alarmIds.join(',');
    /* AI 이상예지 — 이상 징후 감지 시 해당 설비 자동 카메라 포커싱(GSAP) */
    if (ctx.lastAlarm !== undefined && sig !== ctx.lastAlarm) {
      if (alarmIds.length && ctx.autoFocus && !X.sel && !X.dragging) {
        if (ctx.alarmT) clearTimeout(ctx.alarmT);
        ctx.alarmT = setTimeout(function () {
          if (T3 === ctx && ctx.autoFocus && !X.sel && !X.dragging) {
            t3FocusUnit(alarmIds[0], true);
            X.lastFocus = {type: 'alarm', id: alarmIds[0], target: alarmIds[0], t: Date.now(), seq: ++X.focusSeq};
            try { refreshBar(); } catch (e) {}
          }
        }, 380);
      }
    } else if (ctx.lastAlarm === undefined && alarmIds.length && ctx.autoFocus && !X.sel) {
      /* 화면 진입 시점에 이미 경고 이상이 있으면 해당 설비에 포커싱 */
      ctx.alarmT = setTimeout(function () {
        if (T3 === ctx && ctx.autoFocus && !X.sel && !X.dragging) {
          t3FocusUnit(alarmIds[0], true);
          X.lastFocus = {type: 'alarm', id: alarmIds[0], target: alarmIds[0], t: Date.now(), seq: ++X.focusSeq};
          try { refreshBar(); } catch (e) {}
        }
      }, 520);
    }
    ctx.lastAlarm = sig;
  }

  function t3Frame(dt, now) {
    var ctx = T3, c = X.cam;
    ctx.clock += dt;
    var tt = ctx.clock;
    /* [2027-01-02] High 전용 FX — 시간 Uniform 갱신 · 적응형 저품질(lowFx) 전환 시 자동 OFF */
    if (ctx.fx && ctx.fx.grp) {
      var fxVis = !ctx.lowFx && !ctx.lowLod;
      if (ctx.fx.grp.visible !== fxVis) ctx.fx.grp.visible = fxVis;
      if (fxVis) {
        if (ctx.fx.floor) ctx.fx.floor.uniforms.uTime.value = tt;
        if (ctx.fx.sky) ctx.fx.sky.uniforms.uTime.value = tt;
        if (ctx.fx.pts) ctx.fx.pts.uniforms.uTime.value = tt;
      }
    }
    /* 부드러운 카메라 댐핑 — 목표(X.cam)로 지수 보간해 드래그·시점 전환이 매끄럽게 */
    if (!ctx.camCur) ctx.camCur = {yaw: c.yaw, pitch: c.pitch, zoom: c.zoom, tx: c.tx, ty: c.ty, tz: c.tz};
    var cc = ctx.camCur, kk = 1 - Math.exp(-dt * (ctx.lowFx ? 10 : 16));
    cc.yaw += (c.yaw - cc.yaw) * kk; cc.pitch += (c.pitch - cc.pitch) * kk; cc.zoom += (c.zoom - cc.zoom) * kk;
    cc.tx += (c.tx - cc.tx) * kk; cc.ty += (c.ty - cc.ty) * kk; cc.tz += (c.tz - cc.tz) * kk;
    if (Math.abs(c.yaw - cc.yaw) < 1e-4) cc.yaw = c.yaw;
    if (Math.abs(c.pitch - cc.pitch) < 1e-4) cc.pitch = c.pitch;
    if (Math.abs(c.zoom - cc.zoom) < 1e-4) cc.zoom = c.zoom;
    if (Math.abs(c.tx - cc.tx) < 1e-3) cc.tx = c.tx;
    if (Math.abs(c.ty - cc.ty) < 1e-3) cc.ty = c.ty;
    if (Math.abs(c.tz - cc.tz) < 1e-3) cc.tz = c.tz;
    /* 드래그 릴리스 관성 — 각속도를 지수 감쇠(≈0.8초 활주)로 이어 회전이 끊기지 않게 */
    if (!X.dragging && (X.vel.yaw || X.vel.pitch)) {
      var vy = X.vel.yaw * dt, vp = X.vel.pitch * dt;
      c.yaw += vy; c.pitch = clampN(c.pitch + vp, 0.12, 1.42);
      cc.yaw += vy; cc.pitch = clampN(cc.pitch + vp, 0.12, 1.42);
      var vd = Math.exp(-dt * 4.2);
      X.vel.yaw *= vd; X.vel.pitch *= vd;
      if (Math.abs(X.vel.yaw) < 0.02) X.vel.yaw = 0;
      if (Math.abs(X.vel.pitch) < 0.02) X.vel.pitch = 0;
    }
    /* 자동 회전 — 목표·현재 카메라에 동시 적용해 추격 지연·프레임 지터 없이 매끄럽게 */
    if (X.autoRot && !X.dragging) {
      X.autoBlend = Math.min(1, (X.autoBlend || 0) + dt * 1.8);
      var da = dt * 0.16 * X.autoBlend;
      c.yaw += da; cc.yaw += da;
    } else if (X.autoBlend) {
      X.autoBlend = Math.max(0, X.autoBlend - dt * 3.2);
    }
    var dist = X.fitDist / Math.max(0.35, cc.zoom);
    var cy = Math.cos(cc.yaw), sy = Math.sin(cc.yaw), cp = Math.cos(cc.pitch), sp = Math.sin(cc.pitch);
    var cam = ctx.camera;
    cam.position.set(cc.tx + dist * sy * cp, Math.max(0.5, cc.ty + dist * sp), cc.tz + dist * cy * cp);
    cam.lookAt(cc.tx, cc.ty, cc.tz);
    cam.updateMatrixWorld();
    /* [2027-01-01] 시네마틱 인트로 활성 — 실제 카메라를 월드 경로(Catmull-Rom)로 직접 구동 */
    if (X.cine && X.cine.on) { try { t3CineApply(ctx, now); } catch (eCine) { try { t3CineFinish(); } catch (eCine2) {} } }
    var data = ctx.data || { ratioIn: 0.8, ratioOut: 0.8, pumpOn: false };
    var blF = ctx.blF == null ? 1 : ctx.blF;
    var pulse = 0.5 + 0.5 * Math.sin(tt * 6.5);
    if (ctx.twPulse) ctx.twPulse.value = pulse;   /* [P0] 병합 재질 점멸(정점 aTwEmA × uTwPulse) */
    var i, j, k;
    for (i = 0; i < ctx.order.length; i++) {
      var unit = ctx.units[ctx.order[i]];
      var spn = unit.spin;
      if (spn && spn.visible) {
        var spd = 0;
        if (unit.spinName === 'SPIN_BRIDGE') spd = 0.32 * (unit.sev === 'caution' ? 0.6 : (unit.sev === 'danger' ? 0.2 : 1));
        else if (unit.spinName === 'SPIN_MIXER') spd = 1.8 * (unit.sev === 'danger' ? 0.4 : 1);
        else if (unit.spinName === 'SPIN_FAN') spd = 8.0 * blF;
        else if (unit.spinName === 'SPIN_IMPELLER') spd = unit.id === 'INLET' ? (0.3 + 9.5 * data.ratioIn) : (data.pumpOn ? (2.5 + 9 * data.ratioOut) : 0.25);
        if (spd) {
          if (unit.spinName === 'SPIN_BRIDGE' || unit.spinName === 'SPIN_MIXER') spn.rotation.y += dt * spd;
          else spn.rotation.x += dt * spd;
        }
      }
      if (unit.alarmLv) {
        try { t3UnitAlertFx(ctx, unit, tt, i); } catch (efx) {}
      } else if (unit.waveRing && unit.waveRing.visible) {
        unit.waveRing.visible = false; if (unit.halo) unit.halo.visible = false;
      }
      if (unit.ring.visible) {
        var rr = unit.ringR * (unit.blink ? (1 + 0.05 * pulse) : 1);
        unit.ring.scale.set(rr, rr, 1);
        unit.ring.material.opacity = unit.blink ? (0.32 + 0.68 * pulse) : (unit.sev === 'caution' ? 0.68 : 0.82);
      }
      if (unit.blink && unit.mats) {
        var names = ['concrete', 'metal', 'accent', 'rail', 'dark'];
        var eInt = unit.sev === 'caution' ? (0.14 + 0.24 * pulse) : (0.22 + 0.50 * pulse);
        var eAcc = unit.sev === 'caution' ? (0.5 + 0.45 * pulse) : (0.6 + 0.9 * pulse);
        for (k = 0; k < names.length; k++) {
          var arr = unit.mats[names[k]]; if (!arr) continue;
          for (j = 0; j < arr.length; j++) arr[j].emissiveIntensity = names[k] === 'accent' ? eAcc : eInt;
        }
        if (unit.mats.beacon) for (j = 0; j < unit.mats.beacon.length; j++) unit.mats.beacon[j].emissiveIntensity = 0.85 + 2.1 * pulse;
      }
      /* EWMA 이상 설비 마커 — 절제된 펄스(확산 빔·과도한 발광 없음) */
      if (unit.ewmaLv && unit.ewmaRing) {
        var ep = 0.5 + 0.5 * Math.sin(tt * 2.2 + i * 0.8);
        var ers = unit.ringR * (1.26 + 0.03 * ep);
        unit.ewmaRing.scale.set(ers, ers, 1);
        unit.ewmaRing.material.opacity = (unit.ewmaLv === 'over' ? 0.66 : 0.42) + (unit.ewmaLv === 'over' ? 0.30 : 0.26) * ep;
        if (unit.ewmaMark) unit.ewmaMark.position.y = unit.def.h + 2.2 + Math.sin(tt * 1.7 + i * 0.6) * 0.09;
      }
      /* 가동 펌프·송풍기 발광 링 — 맥동 */
      if (unit.runRing && unit.runRing.visible) {
        var rp = 0.5 + 0.5 * Math.sin(tt * 4.2 + i * 1.1);
        var rs = (unit.ringR + 0.75) * (1.03 + 0.07 * rp);
        unit.runRing.scale.set(rs, rs, 1);
        unit.runRing.material.opacity = 0.24 + 0.34 * rp;
      }
      /* 수위 보간 + 미세 파동(사인 요동) — 수조 내부 수면 높이 변화 */
      if (unit.water && unit.waterTargetY != null) {
        if (unit._wy == null) unit._wy = unit.waterTargetY;
        unit._wy += (unit.waterTargetY - unit._wy) * Math.min(1, dt * 2.6);
        unit.water.position.y = unit._wy + Math.sin(tt * 1.7 + i * 0.9) * 0.012;
      }
      /* 수면 반사·파동감 — 텍스처 흐름 + 미세 회전 + 발광 맥동 */
      if (unit.waterTex) {
        var ws = ctx.lowFx ? 0.5 : 1;
        unit.waterTex.offset.x = (tt * 0.034 * ws + i * 0.13) % 1;
        unit.waterTex.offset.y = (Math.sin(tt * 0.75 + i * 1.3) * 0.03 + tt * 0.020 * ws) % 1;
        unit.waterTex.rotation = Math.sin(tt * 0.32 + i * 0.9) * 0.07;
      }
      if (unit.waterMat && unit.waterBaseEm != null) {
        unit.waterMat.emissiveIntensity = unit.waterBaseEm + (ctx.lowFx ? 0.04 : 0.11) * (0.5 + 0.5 * Math.sin(tt * 2.2 + i * 0.7));
      }
    }
    for (i = 0; i < ctx.flows.length; i++) {
      var f = ctx.flows[i];
      if (ctx.lowFx) { f._skip = !f._skip; if (f._skip) continue; }
      if (f.tex) {
        f.tex.offset.x -= dt * f.speed * 0.5;
        if (f.tex.offset.x < -1000) f.tex.offset.x += 1000;
      }
      if (f.mat) {
        if (f.alert) {
          var fs6 = 0.5 + 0.5 * Math.sin(tt * (f.alert === 'caution' ? 6.4 : 10.2) + i * 0.9);
          f.mat.opacity = 0.72 + 0.28 * fs6;
          if (f.auraMat) f.auraMat.opacity = (f.alert === 'caution' ? 0.18 : 0.30) + (f.alert === 'caution' ? 0.20 : 0.34) * fs6;
        } else {
          /* [2027-01-02] 가동 시 유체 흐름 펄스 강조 — 흐름 속도(가동률)에 비례해 밝기·맥동 가속(추가 DC 0) */
          var fAct = Math.max(0, Math.min(1, (f.speed || 0) / 2.6));
          f.mat.opacity = 0.58 + 0.24 * fAct + (0.12 + 0.14 * fAct) * (0.5 + 0.5 * Math.sin(tt * (2.2 + 2.4 * fAct) + i * 0.8));
        }
      }
    }
    if (ctx.kit && ctx.kit.waterBump && !ctx.lowFx) { ctx.kit.waterBump.offset.x = (tt * 0.05) % 1; ctx.kit.waterBump.offset.y = (tt * -0.03) % 1; }
    if (ctx.glow && ctx.glow.material) ctx.glow.material.opacity = (ctx.pal.glow == null ? 1 : ctx.pal.glow) * (0.30 + 0.05 * Math.sin(tt * 0.9));
    if (ctx.iesGroup) {
      var ch = ctx.iesGroup.children;
      for (i = 0; i < ch.length; i++) {
        var base = (i % 2 === 0) ? 0.15 : 0.72;
        ch[i].material.opacity = base * (0.72 + 0.28 * Math.sin(tt * 2.6 + i * 0.6));
      }
    }
    try { t3AnimateBeams(ctx, dt, tt); } catch (eb) {}
    ctx.projCb = ctx.projCb || { proj: null };
    ctx.projCb.proj = function (x, y, z) {
      var v = ctx._v3; v.set(x, y, z);
      var vv = ctx._v3b; vv.copy(v).applyMatrix4(cam.matrixWorldInverse);
      var d = -vv.z;
      v.project(cam);
      var o = ctx.projArr || (ctx.projArr = [0, 0, 0]);
      o[0] = (v.x * 0.5 + 0.5) * X.W; o[1] = (-v.y * 0.5 + 0.5) * X.H; o[2] = d;
      return o;
    };
    ctx.renderer.render(ctx.scene, cam);
    // adaptive quality — FPS 저하 시 해상도·효과 자동 경량화 (모바일·저사양 GPU 무중단)
    // 프레임 dt는 애니메이션 안정을 위해 0.06s로 상한이 걸려 있으므로, 품질 판정 누적은 실제 경과 시간(now) 기준으로 계산
    var _rt = (ctx.lastNow != null && now > ctx.lastNow) ? (now - ctx.lastNow) / 1000 : dt;
    if (_rt > 0.5) _rt = 0.5;
    ctx.lastNow = now;
    ctx.fpsAcc += _rt; ctx.fpsN++;
    if (ctx.fpsAcc > 1.5) {
      var fps = ctx.fpsN / ctx.fpsAcc; ctx.fpsAcc = 0; ctx.fpsN = 0;
      if (fps < 26) {
        if (!ctx.lowFx && !ctx.qLock) { ctx.lowFx = true; try { ctx.renderer.setPixelRatio(Math.max(0.75, ctx.dpr * 0.8)); ctx.renderer.setSize(X.W, X.H, false); ctx.scene.environment = null; } catch (el) {} }
      } else if (fps < 42 && ctx.dpr > 1 && !ctx.qLock) {
        ctx.dpr = Math.max(1, Math.round((ctx.dpr - 0.25) * 100) / 100); ctx.renderer.setPixelRatio(ctx.dpr); ctx.renderer.setSize(X.W, X.H, false);
      } else if (fps > 55 && ctx.lowFx && !ctx.forceLow && !ctx.qLock) {
        ctx.lowFx = false;
        try { ctx.renderer.setPixelRatio(ctx.dpr); ctx.renderer.setSize(X.W, X.H, false); if (ctx.envTex) ctx.scene.environment = ctx.envTex; } catch (eh) {}
      }
    }
    return ctx.projCb;
  }

  function t3Resize() {
    var ctx = T3; if (!ctx) return;
    if (!X.W || !X.H) return;
    var capDpr = ctx.forceLow ? 1.0 : (X.W < 700 ? 1.5 : 1.75);
    var dpr = Math.min(window.devicePixelRatio || 1, capDpr);
    if (ctx.dpr && ctx.dpr < dpr) dpr = ctx.dpr; // keep adaptive reduction
    ctx.dpr = dpr;
    ctx.renderer.setPixelRatio(dpr);
    ctx.renderer.setSize(Math.max(1, X.W), Math.max(1, X.H), false);
    ctx.camera.aspect = Math.max(0.1, X.W / Math.max(1, X.H));
    ctx.camera.updateProjectionMatrix();
    X.fitDist = t3ComputeFit();
    try { if (X.t3 && X.t3.fx && X.t3.fx.pts) X.t3.fx.pts.uniforms.uPix.value = Math.max(200, X.H * dpr * 0.62); } catch (eFxP) {}
  }

  function t3ComputeFit() {
    var W = X.W, H = X.H; if (!W || !H) return 90;
    var narrow = W < 620;
    var yaw = narrow ? -1.2 : 0.72, pitch = narrow ? 0.56 : 0.54;
    var focal = 0.5 * H / Math.tan(FOV / 2);
    var sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    var fx = -sy * cp, fy = -sp, fz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
    var tx = X.base.tx, ty = X.base.ty, tz = X.base.tz;
    var pts = fitPoints().concat([[-29.8, -0.2, -12.8], [34.9, -0.2, -12.8], [34.9, -0.2, 14.6], [-29.8, -0.2, 14.6], [-29.8, 5.3, -12.8], [34.9, 5.3, -12.8], [34.9, 5.3, 14.6], [-29.8, 5.3, 14.6]]);
    function fits(dist) {
      var ex = tx + dist * sy * cp, ey = ty + dist * sp, ez = tz + dist * cy * cp;
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], vx = p[0] - ex, vy = p[1] - ey, vz = p[2] - ez;
        var d = vx * fx + vy * fy + vz * fz; if (d < 1) return false;
        var k = focal / d;
        var sx = (vx * rx + vz * rz) * k, sy2 = (vx * ux + vy * uy + vz * uz) * k;
        if (sx < minx) minx = sx; if (sx > maxx) maxx = sx;
        if (sy2 < miny) miny = sy2; if (sy2 > maxy) maxy = sy2;
      }
      return (maxx - minx) <= W * 0.965 && (maxy - miny) <= H * 0.945;
    }
    var lo = 10, hi = 420;
    for (var it = 0; it < 18; it++) { var mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    return hi;
  }

  function t3KillCamTween() {
    if (T3 && T3.camTween) { try { T3.camTween.kill(); } catch (e) {} T3.camTween = null; }
  }
  function t3TweenCam(to, dur) {
    var ctx = T3; if (!ctx) return;
    t3KillCamTween();
    if (window.gsap) {
      ctx.camTween = window.gsap.to(X.cam, {
        yaw: to.yaw, pitch: to.pitch, zoom: to.zoom, tx: to.tx, ty: to.ty, tz: to.tz,
        duration: dur == null ? 0.95 : dur, ease: 'power3.inOut',
        onComplete: function () { if (T3 === ctx) ctx.camTween = null; try { refreshBar(); } catch (e) {} }
      });
    } else {
      X.cam.yaw = to.yaw; X.cam.pitch = to.pitch; X.cam.zoom = to.zoom;
      X.cam.tx = to.tx; X.cam.ty = to.ty; X.cam.tz = to.tz;
      try { refreshBar(); } catch (e) {}
    }
  }
  function t3SetView(kind, animate) {
    var ctx = T3; if (!ctx) return;
    var narrow = X.W < 620;
    var to;
    if (kind && T3_VIEW_PRESETS[kind]) {
      var pv = T3_VIEW_PRESETS[kind];
      to = { yaw: (narrow && kind === 'iso') ? -1.2 : pv.yaw, pitch: pv.pitch, zoom: narrow ? pv.zoom * 0.82 : pv.zoom, tx: X.base.tx, ty: X.base.ty, tz: X.base.tz };
    } else {
      kind = 'overview';
      to = { yaw: narrow ? -1.2 : 0.72, pitch: narrow ? 0.56 : 0.54, zoom: 1, tx: X.base.tx, ty: X.base.ty, tz: X.base.tz };
    }
    if (animate === undefined) animate = true;
    ctx.view = kind;
    X.lastFocus = {type: 'view', key: kind, t: Date.now(), seq: ++X.focusSeq};
    if (animate) t3TweenCam(to, 0.95);
    else {
      t3KillCamTween();
      X.cam.yaw = to.yaw; X.cam.pitch = to.pitch; X.cam.zoom = to.zoom;
      X.cam.tx = to.tx; X.cam.ty = to.ty; X.cam.tz = to.tz;
      try { refreshBar(); } catch (e) {}
    }
  }
  function t3FocusUnit(id, animate) {
    var ctx = T3; if (!ctx || !ctx.units[id]) return;
    var d = ctx.units[id].def, narrow = X.W < 620;
    var size = Math.max(d.w || d.r * 2, d.d || d.r * 2, d.h * 1.3) + 1.2;
    var z = clampN(X.fitDist / (size * (narrow ? 3.3 : 2.5)), 1.2, 8);
    var to = { yaw: X.cam.yaw, pitch: clampN(X.cam.pitch, 0.38, 0.62), zoom: z, tx: d.x, ty: Math.max(0.8, d.h * 0.42), tz: d.z };
    ctx.view = 'unit';
    if (animate === false) { t3KillCamTween(); X.cam.yaw = to.yaw; X.cam.pitch = to.pitch; X.cam.zoom = to.zoom; X.cam.tx = to.tx; X.cam.ty = to.ty; X.cam.tz = to.tz; }
    else t3TweenCam(to, 0.85);
  }
  function t3FocusAt(ctx, cx, cz, span, yaw, pitch, animate) {
    if (!ctx) return;
    var narrow = X.W < 620;
    var z = clampN(X.fitDist / Math.max(4, span * (narrow ? 1.25 : 1.0)), 1.05, 6.5);
    var to = { yaw: (yaw == null ? X.cam.yaw : yaw), pitch: clampN(pitch == null ? 0.52 : pitch, 0.12, 1.45), zoom: z, tx: cx, ty: 1.6, tz: cz };
    if (animate === false) { t3KillCamTween(); X.cam.yaw = to.yaw; X.cam.pitch = to.pitch; X.cam.zoom = to.zoom; X.cam.tx = to.tx; X.cam.ty = to.ty; X.cam.tz = to.tz; try { refreshBar(); } catch (e) {} }
    else t3TweenCam(to, 0.95);
  }
  function t3FocusProc(key, animate) {
    var ctx = T3; var p = procDef(key); if (!ctx || !p) return;
    ctx.view = p.key;
    t3FocusAt(ctx, p.cx, p.cz, p.span, p.yaw, p.pitch, animate);
    X.lastFocus = {type: 'proc', key: p.key, t: Date.now(), seq: ++X.focusSeq};
  }
  function t3FocusIes(id, animate) {
    var ctx = T3; if (!ctx) return;
    var f = IES_FOCUS[id]; if (!f) return;
    if (f.overview) { t3SetView('overview', animate !== false); X.lastFocus = {type: 'ies', id: id, target: 'overview', t: Date.now(), seq: ++X.focusSeq}; return; }
    if (f.unit && ctx.units[f.unit]) { t3FocusUnit(f.unit, animate); X.lastFocus = {type: 'ies', id: id, target: f.unit, t: Date.now(), seq: ++X.focusSeq}; return; }
    ctx.view = 'ies';
    t3FocusAt(ctx, f.cx, f.cz, f.span || 12, 0.55, 0.55, animate);
    X.lastFocus = {type: 'ies', id: id, target: 'area', t: Date.now(), seq: ++X.focusSeq};
  }
  function t3Pan(dx, dy) {
    var ctx = T3; if (!ctx) return;
    var c = X.cam, dist = X.fitDist / Math.max(0.35, c.zoom);
    var k = (2 * dist * Math.tan(FOV / 2)) / Math.max(1, X.H);
    var cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    var rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
    c.tx = clampN(c.tx + (-dx * rx + dy * ux) * k, -40, 45);
    c.ty = clampN(c.ty + (dy * uy) * k, 0, 14);
    c.tz = clampN(c.tz + (-dx * rz + dy * uz) * k, -24, 26);
    if (ctx.view !== 'free') { ctx.view = 'free'; try { refreshBar(); } catch (e) {} }
  }
  function t3Pick(sx, sy) {
    var ctx = T3; if (!ctx) return null;
    var T = window.THREE;
    ctx.v2.set((sx / Math.max(1, X.W)) * 2 - 1, -(sy / Math.max(1, X.H)) * 2 + 1);
    ctx.ray.setFromCamera(ctx.v2, ctx.camera);
    var hits = ctx.ray.intersectObjects(ctx.unitGroup.children, true);
    for (var i = 0; i < hits.length; i++) {
      var hit = hits[i], o = hit.object, uid = null, guard = 0;
      /* [P0] 병합 메시는 삼각형별 설비ID 매핑으로 선택 */
      if (o.userData && o.userData.twTriEq && hit.faceIndex != null) { var meq = o.userData.twTriEq[hit.faceIndex]; if (meq) return '#EQ#' + meq; }
      if (o.userData && o.userData.twTriUnits && hit.faceIndex != null) { var mu = o.userData.twTriUnits[hit.faceIndex]; if (mu) return mu; }
      var _eqUp = o.userData && o.userData.eqTag; if (_eqUp) return '#EQ#' + _eqUp;
      while (o && !uid && guard < 8) { if (o.userData && o.userData.unitId) uid = o.userData.unitId; o = o.parent; guard++; }
      if (uid) return uid;
    }
    return null;
  }

  function t3Dispose() {
    var ctx = T3; if (!ctx) return;
    if (X.cine) { try { t3CineDisposePulses(ctx); } catch (eCD) {} try { t3CineDisposeRims(ctx, X.cine); } catch (eCR) {} X.cine = null; }
    T3 = null; X.t3 = null;
    try { if (ctx.m3d && window.Mini3D) Mini3D.dispose('iwap-twin3d'); } catch (eMd) {}
    try { if (ctx.canvasEl && ctx.onLost) ctx.canvasEl.removeEventListener('webglcontextlost', ctx.onLost, false); } catch (e) {}
    try { if (ctx.camTween && ctx.camTween.kill) ctx.camTween.kill(); } catch (e) {}
    try { if (ctx.alarmT) clearTimeout(ctx.alarmT); } catch (e) {}
    /* GPU 리소스 정리 — 캐시 공유 지오메트리(원본 GLB)와 모듈 공용 링 지오메트리는 보존 */
    try {
      var keep = {};
      try { if (t3RingGeo._g) keep[t3RingGeo._g.uuid] = true; } catch (e0) {}
      Object.keys(T3_CACHE).forEach(function (k) {
        var c = T3_CACHE[k];
        if (c && c.root) { try { c.root.traverse(function (o) { if (o.geometry) keep[o.geometry.uuid] = true; }); } catch (e1) {} }
      });
      if (ctx.scene) {
        ctx.scene.traverse(function (o) {
          if (o.geometry && !keep[o.geometry.uuid]) { try { o.geometry.dispose(); } catch (e2) {} }
          if (o.material) {
            var ms = Array.isArray(o.material) ? o.material : [o.material];
            ms.forEach(function (mm) {
              try {
                Object.keys(mm).forEach(function (pk) {
                  var pv = mm[pk];
                  if (pv && pv.isTexture && pv !== ctx.dashTex && pv !== ctx.waterTex && pv !== ctx.glowTex && pv !== ctx.beamTex) { try { pv.dispose(); } catch (e3) {} }
                });
                mm.dispose();
              } catch (e4) {}
            });
          }
        });
      }
      if (ctx.mats) Object.keys(ctx.mats).forEach(function (k) { try { ctx.mats[k].dispose(); } catch (e5) {} });
    } catch (e6) {}
    try { if (ctx.waterTex) ctx.waterTex.dispose(); } catch (e) {}
    try { if (ctx.dashTex) ctx.dashTex.dispose(); } catch (e) {}
    try { if (ctx.glowTex) ctx.glowTex.dispose(); } catch (e) {}
    try { if (ctx.shadowTex) ctx.shadowTex.dispose(); } catch (e) {}
    try { if (ctx.contactMat) ctx.contactMat.dispose(); } catch (e) {}
    try { if (ctx.kit && ctx.kit.dispose) ctx.kit.dispose(); } catch (eK) {}
    try { if (ctx.envRT && ctx.envRT.dispose) ctx.envRT.dispose(); } catch (eE) {}
    try { if (ctx.skyTex) ctx.skyTex.dispose(); } catch (eS) {}
    try { ctx.renderer.dispose(); } catch (e) {}
    try { if (ctx.renderer.forceContextLoss) ctx.renderer.forceContextLoss(); } catch (e) {}
    try { var gl = ctx.renderer.getContext(); var lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) {}
    try { if (ctx.scene && ctx.scene.clear) ctx.scene.clear(); } catch (e) {}
  }

  function t3Fail() {
    try { t3Dispose(); } catch (e) {}
    X.t3Blocked = true; X.engine = 'iso'; X.glr = null;
    try { mount(true); } catch (e) {}
  }

  function t3Mount(canvas) {
    var T = window.THREE;
    if (!T || !window.GLTFLoader) return false;
    if (!X.model) X.model = model();
    var pal = t3Palette();
    var renderer;
    var _lowMob = t3IsMobileLow() && !window.__TW_FORCE_HIGH;   /* QA 전용 __TW_FORCE_HIGH 로 저코어 환경에서도 High 강제 */
    try {
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: !_lowMob, alpha: false, powerPreference: _lowMob ? 'default' : 'high-performance' });
    } catch (e) { return false; }
    try { renderer.outputColorSpace = T.SRGBColorSpace; } catch (e) {}
    var _softGL = false;
    try { var _gl = renderer.getContext(); var _rx = _gl.getExtension('WEBGL_debug_renderer_info'); var _rn = _rx ? _gl.getParameter(_rx.UNMASKED_RENDERER_WEBGL) : ''; _softGL = /swiftshader|llvmpipe|software/i.test(String(_rn || '')); } catch (_es) {}
    try {
      if (_lowMob) { renderer.toneMapping = T.NoToneMapping; }
      else { renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.16; }
    } catch (e) {}
    try {
      if (_lowMob) { renderer.shadowMap.enabled = false; }
      else { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
    } catch (e) {}
    /* P1 2027-01-01 Low LOD — Low 품질이면 정적 장식(링)과 외부 고폴리 GLB 를 생략해 드로우콜·삼각형 예산(60/50K) 안에 맞춘다 */
    var _forceHi = !!window.__TW_FORCE_HIGH;   /* QA 전용: 소프트웨어 GL에서도 High 경로 강제(미설정 시 기존 동작과 동일) */
    var _hardLow = _lowMob || (_softGL && !_forceHi);   /* 모바일·소프트웨어 GL — 품질 버튼과 무관하게 Low LOD 고정 */
    var _lowLod = _hardLow;
    try { if (window.Mini3D) { if (Mini3D.init && !(Mini3D.state && Mini3D.state.ready)) Mini3D.init({ profile: 'env', fallback: '2d' }); if (!_forceHi && Mini3D.getQuality && Mini3D.getQuality() === 'low') _lowLod = true; } } catch (eLL) {}
    /* High 전용 리얼리티 — 절차적 PMREM 환경 + PBR CanvasTexture (Low 빌드에서는 생성하지 않음) */
    var _kit = null;
    if (!_lowLod) {
      try {
        _kit = envRealityKit(T, renderer);
        try { _kit.buildEnv(); } catch (eKE) {}
        try { _kit.waterBump = _kit.cloneTex(_kit.water.bump, 4, 4); } catch (eWb) {}
        try { renderer.toneMappingExposure = 1.14; } catch (eEX) {}
      } catch (eKT) { _kit = null; }
    }
    var ctx = {
      forceLow: _lowMob, lowFx: _lowMob, lowLod: _lowLod, hardLow: _hardLow, kit: _kit, _attached: false, _rb: false,
      renderer: renderer, pal: pal, view: 'overview', autoFocus: true, camTween: null,
      scene: new T.Scene(), camera: new T.PerspectiveCamera(38, (X.W || 1) / Math.max(1, X.H || 1), 0.1, 600),
      units: {}, order: [], flows: [], iesGroup: null, iesKey: '', iesTid: 0, beams: null, beamTex: null,
      ray: new T.Raycaster(), v2: new T.Vector2(), _v3: new T.Vector3(), _v3b: new T.Vector3(),
      softGL: _softGL, envTex: null, envRT: null,
      data: null, blF: 1, clock: 0, dpr: 0, fpsAcc: 0, fpsN: 0, alarmT: 0, lastAlarm: undefined,
      pipeGroup: null, shadowTex: null, contactMat: null, lastShadow: 0,
      twMats: null, twPulse: { value: 0 }, twMerged: null, padMat: null, merged: false, mergeT: 0, mergeN: 0
    };
    T3 = ctx; X.t3 = ctx;
    ctx.canvasEl = canvas;
    /* webglcontextlost — 2.5D 등각(Canvas2D)으로 자동 복구 */
    ctx.onLost = function (ev) {
      try { ev.preventDefault(); } catch (e) {}
      if (T3 !== ctx) return;
      ctx.lost = true;
      setTimeout(function () {
        if (T3 !== ctx) return;
        X.pref = 'iso'; X.t3Blocked = true;
        try { t3Dispose(); } catch (e2) {}
        try { mount(true); } catch (e3) {}
        if (typeof toast === 'function') { try { toast('WebGL 컨텍스트가 손실되어 2.5D 등각 엔진으로 자동 복구했습니다', 'err'); } catch (e4) {} }
      }, 40);
    };
    try { canvas.addEventListener('webglcontextlost', ctx.onLost, false); } catch (e) {}
    try {
      t3BuildMaterials(ctx);
      ctx.dashTex = t3DashTexture();
      ctx.waterTex = t3WaterTexture();
      ctx.beamTex = t3BeamGradientTex();
      try { ctx.dashTex = t3DashTexture(); ctx.waterTex = t3WaterTexture(); ctx.beamTex = t3BeamGradientTex(); } catch (eT) {}
      /* P1 2027-01-01 Low LOD — 수면 병합용 twAttr 'water' 재질(수면 텍스처 맵 · 반투명 · 양면) */
      try { if (ctx.lowLod && ctx.twMats) { var _wm = t3AttrMat(T, { metalness: 0.25, roughness: 0.16, envMapIntensity: 1.1 }, ctx.twPulse); _wm.map = ctx.waterTex; _wm.transparent = true; _wm.depthWrite = false; _wm.side = T.DoubleSide; ctx.twMats.water = _wm; } } catch (eWM) {}
      try { if (!ctx.forceLow) { ctx.shadowTex = t3ShadowTexture(); ctx.contactMat = new T.MeshBasicMaterial({ map: ctx.shadowTex, color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false }); } } catch (es) {}
      t3BuildWorld(ctx);
      t3BuildUnits(ctx);
      t3EqBuild(ctx);
      t3BuildPipes(ctx);
      t3ScheduleMerge(ctx);
      t3Resize();
      t3Sync(X.model);
      applyLayers();
      /* [2027-01-02] PC High 전용 FX(반사·대기산란·입자) — Low LOD·모바일에서는 t3BuildFx 내부에서 미생성 */
      try { t3BuildFx(ctx); } catch (eFx) {}
      try { if (X.heatmap) applyHeatmap(); } catch (eHm) {}
      try { ctx.renderer.shadowMap.needsUpdate = true; } catch (es2) {}
    } catch (e) {
      try { t3Dispose(); } catch (e2) {}
      if (window.console && console.warn) console.warn('TW3 build', e);
      return false;
    }
    /* Phase 1 — Mini3D Runtime(env) 부착: 품질 가드·FPS 감시·컨텍스트 복구·2.5D 등각 폴백 계약 */
    if (window.Mini3D) {
      try {
        if (!(Mini3D.state && Mini3D.state.ready)) Mini3D.init({ profile: 'env', fallback: '2d' });
        ctx.m3d = Mini3D.attach({
          id: 'iwap-twin3d', canvas: canvas, renderer: renderer, scene: ctx.scene, camera: ctx.camera,
          applyQuality: function (q, budget) {
            if (T3 !== ctx) return;
            ctx.q = q; ctx.qLock = !!(Mini3D.state && Mini3D.state.mode !== 'auto');
            var low = ((q === 'low') || ctx.forceLow) && !window.__TW_FORCE_HIGH;
            ctx.lowFx = low;
            var cap = Math.min(window.devicePixelRatio || 1, budget.dprCap);
            X.dprCap = cap;
            ctx.dpr = Math.min(ctx.dpr || cap, cap);
            try { ctx.renderer.setPixelRatio(ctx.dpr); ctx.renderer.setSize(X.W, X.H, false); } catch (e1) {}
            try { ctx.scene.environment = low ? null : (ctx.envTex || null); } catch (e2) {}
            try { if (ctx.renderer.shadowMap) { ctx.renderer.shadowMap.enabled = !low; if (!low) ctx.renderer.shadowMap.needsUpdate = true; } } catch (e3) {}
            try { refreshBar(); } catch (e4) {}
            /* High↔Low 전환 시 리얼리티 레이어 재구성(High 빌드 ↔ Low LOD 빌드) */
            if (ctx._attached && !ctx._rb && !ctx.hardLow && ((q === 'low') !== !!ctx.lowLod)) {
              ctx._rb = true;
              setTimeout(function () { if (T3 !== ctx) return; try { t3Dispose(); } catch (eR1) {} try { mount(true); } catch (eR2) {} }, 30);
            }
          },
          fallback: function (reason) {
            try { X.pref = 'iso'; X.t3Blocked = true; mount(true); if (typeof toast === 'function') toast('3D 엔진을 사용할 수 없어 2.5D 등각 엔진으로 전환했습니다', 'err'); } catch (eF) {}
          },
          onContextLost: function () {},
          /* [Phase B-1 · G-04] 기본 restore=false — webglcontextrestored 가 와도 2.5D 등각 폴백 유지(같은 세션 자동 재시도 금지) */
          restore: function () { return false; }
        });
        ctx._attached = true; ctx._rb = false;
        Mini3D.registerScene('iwap-twin3d', { type: '3d', rendererType: 'three', priority: 1, fallbackType: '2.5d' });
        Mini3D.registerScene('iwap-iso25d', { type: '2d', fallback: true });
        Mini3D.activateScene('iwap-twin3d'); Mini3D.clearFallback();
      } catch (eM) {}
    }
    return true;
  }

  /* ------------------------------------------------------------ 라벨·배지 */
  function ensureLabels() {
    var box = document.getElementById('tw-labels'); if (!box) return;
    var m = X.model, html = '';
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], u = m.units[id], d = u.def;
      html += '<button type="button" class="tw-lbl ' + u.sev + (d.major ? '' : ' minor') + '" data-act="tw-sel" data-arg="' + id + '" data-tw-lbl="' + id + '" title="' + esc(d.nm) + '"><i></i><span>' + esc(d.sh) + '</span><em></em></button>';
    }
    box.innerHTML = html;
    X.lblEls = {};
    Array.prototype.forEach.call(box.children, function (el) { X.lblEls[el.getAttribute('data-tw-lbl')] = el; });
    try { t3EnsureLeaderSvg(); } catch (eLS) {}
  }
  /* ---- [2027-01-01] LG 검토용 HMI 고도화 — 3D 리더 라인 콜아웃(꺾인 지시선 + 2줄 카드) · A안 히어로 PC 전용 ---- */
  function t3CalloutOn() {
    var now = performance.now();
    /* [2027-01-02] 히어로 A안을 벗어나면(현황 B안 등) 캐시가 남아 긴 콜아웃 이름이 유지되지 않도록 body 클래스를 먼저 확인 */
    var isHero = false; try { isHero = document.body.classList.contains('hero-idt'); } catch (e0) { isHero = false; }
    if (!isHero) { X._co = false; X._coT = now; return false; }
    if (X._coT && (now - X._coT) < 250) return !!X._co;
    X._coT = now;
    var on = false;
    try { on = !!X.stage && !!X.stage.closest('.hero-stage') && (window.innerWidth || 0) >= 1080; } catch (e) { on = false; }
    X._co = on;
    return on;
  }
  function t3TextPx(s, fs) {
    s = String(s == null ? '' : s); var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      var wide = (c >= 0x1100 && c <= 0x11FF) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7AF) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFF00 && c <= 0xFFEF);
      w += wide ? fs * 1.0 : fs * 0.6;
    }
    return w;
  }
  function t3CalloutName(id) {
    var u = (X.model && X.model.units) ? X.model.units[id] : null; if (!u) return id;
    var d = u.def || {}, sh = d.sh ? String(d.sh) : '';
    if (sh && sh !== id) return sh;
    var nm = String(d.nm || '').split('(')[0].trim();
    return nm ? (id + ' ' + nm) : id;
  }
  function t3HeroValTxt(u) {
    try {
      var tx = u.direct.length ? LV(u.direct[0]) : (u.indirect.length ? LV(u.indirect[0]) : null);
      if (tx && tx.value != null) { var un = (tx.unit === '—' ? '' : (tx.unit || '')); return fmt(tx.value, tx.decimals) + (un ? ' ' + un : ''); }
      var d = u.def;
      if (d.kind === 'chem') {
        var c = (A.chemicals || []).filter(function (x) { return x.id === d.chem; })[0];
        if (c && c.level_pct != null) return fmt(c.level_pct, 1) + ' %';
      }
    } catch (e) {}
    return '—';
  }
  function t3EnsureLeaderSvg() {
    var box = document.getElementById('tw-labels'); if (!box) return null;
    var svg = null;
    for (var i = 0; i < box.children.length; i++) { var ch = box.children[i]; if (ch && ch.tagName && String(ch.tagName).toLowerCase() === 'svg') { svg = ch; break; } }
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'tw-leaders'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      box.insertBefore(svg, box.firstChild);
    }
    return svg;
  }
  function t3CalloutAvoid() {
    var now = performance.now();
    if (X._caT && (now - X._caT) < 350) return X._ca || [];
    X._caT = now;
    var out = [];
    try {
      var box = document.getElementById('tw-labels'), fn = window.__iwapCalloutAvoid;
      if (box && typeof fn === 'function') {
        var br = box.getBoundingClientRect(), els = fn() || [];
        for (var i = 0; i < els.length; i++) {
          var el = els[i]; if (!el || !el.getBoundingClientRect) continue;
          if (el.getClientRects && el.getClientRects().length === 0) continue;
          var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
          out.push([r.left - br.left - 3, r.top - br.top - 3, r.right - br.left + 3, r.bottom - br.top + 3]);
        }
      }
    } catch (e) {}
    X._ca = out;
    return out;
  }
  function t3HeroPlace(ax, ay, w, h, placed, avoid, W, H, sidePref) {
    var dx1 = 18, gap = 9;
    var dys = [24, 68, 112, 156, -36, -76];
    var sides = [sidePref, -sidePref];
    for (var di = 0; di < dys.length; di++) {
      for (var si = 0; si < 2; si++) {
        var dy = dys[di], sd = sides[si];
        var cx0 = (sd > 0) ? (ax + dx1 + gap) : (ax - dx1 - gap - w);
        var cy0 = ay - dy - h / 2;
        if (cx0 < 2 || cy0 < 2 || cx0 + w > W - 2 || cy0 + h > H - 2) continue;
        var hit = false, k;
        for (k = 0; k < placed.length; k++) { var q = placed[k]; if (cx0 < q[2] && cx0 + w > q[0] && cy0 < q[3] && cy0 + h > q[1]) { hit = true; break; } }
        if (!hit) for (k = 0; k < avoid.length; k++) { var a = avoid[k]; if (cx0 < a[2] && cx0 + w > a[0] && cy0 < a[3] && cy0 + h > a[1]) { hit = true; break; } }
        if (hit) continue;
        return {x: cx0, y: cy0, ex: ax + sd * dx1, ey: ay - dy, edgeX: (sd > 0) ? cx0 : (cx0 + w)};
      }
    }
    return null;
  }
  function t3UpdateCalloutsHero(p) {
    var m = X.model, W = X.W, H = X.H; if (!m || !p) return;
    var svg = t3EnsureLeaderSvg(); if (!svg) return;
    if (svg._w !== W || svg._h !== H) { svg._w = W; svg._h = H; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H); }
    var avoid = t3CalloutAvoid();
    var ids = m.order.slice().sort(function (a, b) {
      if (a === X.sel) return -1; if (b === X.sel) return 1;
      return (m.units[a].def.major ? 0 : 1) - (m.units[b].def.major ? 0 : 1);
    });
    var placed = [], parts = [], maxD = 150, i;
    for (i = 0; i < ids.length; i++) {
      var id = ids[i], u = m.units[id], d = u.def, el = X.lblEls[id]; if (!el) continue;
      var isSel = id === X.sel;
      if (!d.major && !isSel) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      var q6 = p(d.x, d.h + 0.85, d.z), dist = q6[2];
      if (!(dist > 1) || q6[0] < -40 || q6[0] > W + 40 || q6[1] < -10 || q6[1] > H + 30) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      var w = Math.round(el._w || 112), h = 40;
      var ax = Math.round(q6[0] * 10) / 10, ay = Math.round(q6[1] * 10) / 10;
      var sidePref = (ax < W * 0.5) ? -1 : 1;
      var pl = t3HeroPlace(ax, ay, w, h, placed, avoid, W, H, sidePref);
      if (!pl) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      placed.push([pl.x, pl.y, pl.x + w, pl.y + h]);
      if (el._vis !== true) { el.style.display = ''; el._vis = true; }
      var px = Math.round(pl.x), py = Math.round(pl.y);
      if (el._px !== px || el._py !== py) { el._px = px; el._py = py; el.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)'; }
      var op = (dist > maxD * 0.6) ? Math.max(0.3, Math.min(1, 1 - (dist - maxD * 0.6) / (maxD * 0.85 - maxD * 0.6))) : 1;
      if (el._op !== op) { el._op = op; el.style.opacity = (op >= 0.999) ? '' : String(Math.round(op * 100) / 100); }
      var cs = (u.ewma === 'over') ? 'danger' : (u.ewma === 'near' ? 'caution' : (u.sev || 'normal'));
      if (['normal', 'caution', 'warning', 'danger', 'unknown'].indexOf(cs) < 0) cs = 'normal';
      parts.push('<path class="tw-ld' + (isSel ? ' sel' : '') + ' ld-' + cs + '" d="M' + ax + ' ' + ay + ' L' + pl.ex + ' ' + pl.ey + ' L' + pl.edgeX + ' ' + pl.ey + '"/>');
      parts.push('<circle class="tw-ld-dot ld-' + cs + (isSel ? ' sel' : '') + '" cx="' + ax + '" cy="' + ay + '" r="2.7"/>');
    }
    var sig = parts.join('');
    if (svg._sig !== sig) { svg.innerHTML = sig; svg._sig = sig; }
  }
  function unitPrimaryValue(u) {
    var tx = u.direct.length ? LV(u.direct[0]) : (u.indirect.length ? LV(u.indirect[0]) : null);
    if (tx && tx.value != null) return fmt(tx.value, tx.decimals) + (tx.unit === '—' ? '' : (tx.unit || ''));
    var d = u.def;
    if (d.kind === 'chem') {
      var c = (A.chemicals || []).filter(function (x) { return x.id === d.chem; })[0];
      if (c && c.level_pct != null) return fmt(c.level_pct, 1) + '%';
    }
    return '';
  }
  function updateLabelTexts() {
    var m = X.model; if (!m) return;
    var iesc = (typeof IES !== 'undefined' && IES.id && IES.id !== 'none' && IES_SCEN[IES.id]) ? IES_SCEN[IES.id] : null;
    var heroOn = t3CalloutOn();
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], u = m.units[id], el = X.lblEls[id]; if (!el) continue;
      var span = el.querySelector('span');
      var nmTxt = heroOn ? t3CalloutName(id) : ((u.def && u.def.sh) || id);
      if (span && span._txt !== nmTxt) { span.textContent = nmTxt; span._txt = nmTxt; }
      var showVal = (X.sel === id) || (X.style !== 'cad' && u.def.major);
      var em = el.querySelector('em');
      var emTxt;
      if (heroOn) { var hv = t3HeroValTxt(u); emTxt = showVal ? (' ' + hv) : ''; }
      else { var val = unitPrimaryValue(u); emTxt = (showVal && val) ? (' ' + val) : ''; }
      if (em && em._txt !== emTxt) { em.textContent = emTxt; em._txt = emTxt; }
      var cls = 'tw-lbl ' + u.sev + (u.def.major ? '' : ' minor') + (X.sel === id ? ' on' : '') + (u.ewma ? ' ewma-' + u.ewma : '');
      if (iesc && iesc.units && iesc.units.indexOf(id) >= 0) cls += (IES.applied ? ' iesdone' : ' ieshit');
      if (el.className !== cls) el.className = cls;
      /* 라벨 폭 캐시 — 값이 바뀔 때만 갱신(매 프레임 레이아웃 강제 제거) */
      var _ewTip = (u.ewma && X.ewmaInfo && X.ewmaInfo[id] && X.ewmaInfo[id].tip) ? X.ewmaInfo[id].tip : '';
      if (el._ewTip !== _ewTip) { el._ewTip = _ewTip; try { el.title = ((u.def && u.def.nm) || id) + (_ewTip ? ' — ' + _ewTip : ''); } catch (eTip) {} }
      var sv = emTxt || '';
      if (heroOn) {
        if (el._emRef !== em || el._shownVal !== sv || el._heroName !== nmTxt || el._heroOn !== true) {
          el._emRef = em; el._shownVal = sv; el._heroName = nmTxt; el._heroOn = true;
          el._w = Math.max(96, Math.round(Math.max(t3TextPx(nmTxt, 11), t3TextPx(sv, 10.5)) + 31));
        }
      } else if (el._emRef !== em || el._shownVal !== sv || el._heroOn !== false) {
        el._emRef = em; el._shownVal = sv; el._heroOn = false; el._heroName = '';
        el._w = Math.max(32, (el.textContent || '').length * 6.1 + 20);
        el._mDirty = true;
      }
    }
  }
  function updateLabels(cb) {
    var m = X.model; if (!m) return;
    /* [2026-12-31] EWMA ! 마커 화면 좌표(호버/탭 툴팁 판정용) — 유닛 마커 (x, h+2.2, z) · 개별 호기 마커 (x, top+0.85, z) */
    try {
      var p_ = cb && cb.proj, sc_ = {};
      if (p_ && X.ewma) {
        for (var eiS = 0; eiS < m.order.length; eiS++) {
          var eidS = m.order[eiS], elvS = X.ewma[eidS];
          if (elvS !== 'over' && elvS !== 'near') continue;
          var edS = m.units[eidS].def, qS = p_(edS.x, edS.h + 2.2, edS.z);
          if (qS && qS[2] > 0.5) sc_[eidS] = [qS[0], qS[1]];
        }
        if (typeof T3_EQ !== 'undefined' && T3_EQ) for (var qiS = 0; qiS < T3_EQ.length; qiS++) {
          var qdS = T3_EQ[qiS], qlvS = X.ewma[qdS.tag];
          if (qlvS !== 'over' && qlvS !== 'near') continue;
          var _qmS = t3EqMarkPos(qdS), qqS = p_(_qmS[0], _qmS[1], _qmS[2]);
          if (qqS && qqS[2] > 0.5) sc_[qdS.tag] = [qqS[0], qqS[1]];
        }
      }
      X.ewScr = sc_;
    } catch (eScr) {}
    /* '센서 위치' 시점 — 설비 라벨은 숨기고 계측 포인트 핀만 강조 */
    var _hide = (X.hmiView === 'sensor');
    var _lb = document.getElementById('tw-labels');
    if (_lb && _lb._hd !== _hide) { _lb._hd = _hide; _lb.style.display = _hide ? 'none' : ''; }
    if (_hide) { try { updatePins(cb); } catch (ep0) {} return; }
    if (t3CalloutOn() && cb && cb.proj) { try { t3UpdateCalloutsHero(cb.proj); } catch (eHC) {} try { updatePins(cb); } catch (epH) {} return; }
    var p = cb.proj, narrow = window.innerWidth < 900;
    var placed = [], i, k;
    var avoid = []; try { avoid = t3CalloutAvoid(); } catch (eAv) { avoid = []; }
    var ids = m.order.slice().sort(function (a, b) {
      if (a === X.sel) return -1; if (b === X.sel) return 1;
      return (m.units[a].def.major ? 0 : 1) - (m.units[b].def.major ? 0 : 1);
    });
    for (i = 0; i < ids.length; i++) {
      var id = ids[i], d = m.units[id].def, el = X.lblEls[id]; if (!el) continue;
      var isSel = id === X.sel;
      if (narrow && !d.major && !isSel) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      var q6 = p(d.x, d.h + 0.85, d.z);
      var dist = q6[2];
      /* Phase 1 — 라벨 거리 LOD·거리 페이드: Low품질·모바일에서는 major만, 원거리 minor는 숨김, 중거리는 페이드 */
      var _low = !!X.lowFx;
      var maxD = narrow ? 95 : 150;
      if (!isSel && ((_low && !d.major) || (dist > maxD && !d.major) || dist > maxD * 1.7)) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      var vis = dist > 1 && q6[0] > -60 && q6[0] < X.W + 60 && q6[1] > -10 && q6[1] < X.H + 40;
      var off = 0;
      if (vis) {
        /* [2027-01-02] 라벨 실측 크기(width·height)로 충돌 판정 — 겹치면 은폐 대신 위로 쌓아 올려 인접 라벨 겹침 0 */
        if (el._mDirty || !el._w || !el._h) {
          var _wasVis = (el._vis === true);
          el.style.display = '';
          el._w = el.offsetWidth || Math.max(32, (el.textContent || '').length * 6.1 + 20);
          el._h = el.offsetHeight || 19;
          el._mDirty = false;
          if (!_wasVis) { el.style.display = 'none'; el._vis = false; }
        }
        var w = el._w, h = el._h;
        var bx0 = q6[0] - w / 2, bx1 = q6[0] + w / 2, bBase = q6[1] - h;
        var steps = [0, -(h + 4), -(h + 4) * 2, -(h + 4) * 3, (h + 4), -(h + 4) * 4];
        var picked = false;
        for (var si = 0; si < steps.length && !picked; si++) {
          var yy0 = bBase + steps[si], yy1 = yy0 + h;
          if (yy0 < 2 || yy1 > X.H - 2 || bx0 < 2 || bx1 > X.W - 2) continue;
          var hitL = false;
          for (k = 0; k < placed.length; k++) { var pq = placed[k]; if (bx0 < pq[2] + 2 && bx1 > pq[0] - 2 && yy0 < pq[3] + 2 && yy1 > pq[1] - 2) { hitL = true; break; } }
          if (!hitL) for (k = 0; k < avoid.length; k++) { var av = avoid[k]; if (bx0 < av[2] + 2 && bx1 > av[0] - 2 && yy0 < av[3] + 2 && yy1 > av[1] - 2) { hitL = true; break; } }
          if (!hitL) { off = steps[si]; picked = true; placed.push([bx0, yy0, bx1, yy1]); }
        }
        vis = picked;
      }
      if (!vis) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      if (el._vis !== true) { el.style.display = ''; el._vis = true; }
      var _op = (dist > maxD * 0.6) ? Math.max(0.22, Math.min(1, 1 - (dist - maxD * 0.6) / (maxD * 0.85 - maxD * 0.6))) : 1;
      if (el._op !== _op) { el._op = _op; el.style.opacity = (_op >= 0.999) ? '' : String(Math.round(_op * 100) / 100); }
      var px = Math.round(q6[0] * 10) / 10, py = Math.round((q6[1] + off) * 10) / 10;
      if (el._px !== px || el._py !== py) {
        el._px = px; el._py = py;
        el.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) translate(-50%,-100%)';
      }
    }
    try { updatePins(cb); } catch (ep) {}
  }

  /* ---- HMI 1단계: 센서 위치(계측 포인트) 3D 마커 — DOM 핀을 프레임 투영(cb.proj)으로 배치 ----
     · '센서 위치' 시점에서만 표시(평상시 0개) · 계측값 있는 태그는 상태색, 값 없음은 점선 '미수신'으로 정직 표기 */
  var SENSOR_PIN_UNIT = { 'FT-1101': 'INLET', 'LT-1101': 'S-1101', 'AT-1101A': 'S-1102', 'AT-1101B': 'S-1104', 'AT-1101C': 'S-1105', 'AT-1402': 'S-1401', 'FT-1401': 'OUTLET', 'LT-1501': 'S-1501', 'LT-1701': 'D-1701', 'LT-1702': 'D-1702', 'LT-1703': 'D-1703', 'LT-1704': 'D-1704', 'AT-1401-TOC': 'S-1401', 'AT-1401-COD': 'S-1401' };
  function sensorPinList() {
    var out = [], m = X.model || model(), seen = {};
    Object.keys(SENSOR_PIN_UNIT).forEach(function (tag) {
      var s = (typeof A !== 'undefined' && A && A.sensors) ? A.sensors[tag] : null; if (!s) return;
      var uid = SENSOR_PIN_UNIT[tag], u = m.units[uid]; if (!u) return;
      var d = u.def, k = seen[uid] || 0; seen[uid] = k + 1;
      var noData = (s.value == null) || s.status === 'unknown' || !(s.series && s.series.length);
      out.push({tag: tag, uid: uid, name: s.name || tag, status: noData ? 'unknown' : (s.status || 'normal'),
        valTxt: noData ? '미수신' : (fmt(s.value, s.decimals == null ? 1 : s.decimals) + (s.unit && s.unit !== '—' ? ' ' + s.unit : '')),
        ts: s.ts || '', x: d.x, y: d.h + 0.95 + k * 1.9, z: d.z, noData: noData});
    });
    return out;
  }
  function updatePins(cb) {
    var stage = X.stage; if (!stage) return;
    var box = document.getElementById('tw-pins');
    if (X.hmiView !== 'sensor') { if (box) box.style.display = 'none'; X._pinSig = ''; return; }
    if (!box || box.parentNode !== stage) {
      box = document.createElement('div'); box.id = 'tw-pins'; box.className = 'tw-pins'; box.setAttribute('aria-label', '계측 포인트 3D 마커');
      box.setAttribute('data-testid', 'tw-pins');
      stage.appendChild(box);
    }
    box.style.display = '';
    var list = sensorPinList(), sig = list.map(function (p) { return p.tag + '|' + p.status + '|' + p.valTxt; }).join(',');
    if (X._pinSig !== sig) {
      X._pinSig = sig;
      box.innerHTML = list.map(function (p) {
        return '<button type="button" class="tw-pin ' + p.status + (p.noData ? ' nodata' : '') + '" data-act="tw-sel" data-arg="' + p.uid + '" data-tw-pin="' + esc(p.tag) + '" title="' + esc(p.tag + ' · ' + p.name + ' · ' + p.valTxt + (p.ts ? ' · ' + p.ts : '') + ' — 누르면 설비 선택') + '"><i></i><b>' + esc(p.tag) + '</b><span>' + esc(p.valTxt) + '</span></button>';
      }).join('');
      X.pinEls = {};
      Array.prototype.forEach.call(box.children, function (el) { X.pinEls[el.getAttribute('data-tw-pin')] = el; });
    }
    if (!cb || !cb.proj || !X.pinEls) return;
    var placed = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i], el = X.pinEls[p.tag]; if (!el) continue;
      var q = cb.proj(p.x, p.y, p.z);
      var vis = q[2] > 1 && q[0] > -120 && q[0] < X.W + 120 && q[1] > -20 && q[1] < X.H + 80;
      if (!vis) { if (el._vis !== false) { el.style.display = 'none'; el._vis = false; } continue; }
      if (el._vis !== true) { el.style.display = ''; el._vis = true; }
      /* 화면 밖 잘림 방지: 핀 폭 절반 안으로 x 클램프 + 겹치면 위로 올려 쌓기 */
      var ow = el.offsetWidth, oh = el.offsetHeight;
      if (ow) el._w = ow; else if (!el._w) el._w = 84;
      if (oh) el._h = oh; else if (!el._h) el._h = 18;
      var hw = el._w / 2, hh = el._h;
      var px = Math.min(Math.max(q[0], hw + 3), Math.max(hw + 3, X.W - hw - 3));
      var py = q[1];
      for (var t = 0; t < 10; t++) {
        var hit = false;
        for (var k = 0; k < placed.length; k++) {
          var r = placed[k];
          if (px - hw < r[2] + 1 && px + hw > r[0] - 1 && py - hh < r[3] + 1 && py > r[1] - 1) { hit = true; break; }
        }
        if (!hit) break;
        py -= (hh + 3);
      }
      placed.push([px - hw, py - hh, px + hw, py]);
      px = Math.round(px * 10) / 10; py = Math.round(py * 10) / 10;
      if (el._px !== px || el._py !== py) { el._px = px; el._py = py; el.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0) translate(-50%,-100%)'; }
    }
  }
  function updateBadge() {
    var b = document.getElementById('tw-badge'); if (!b) return;
    var st = document.getElementById('tw-stage'); if (!st) return;
    var e = X.engine;
    st.setAttribute('data-engine', e);
    var pres = false; try { pres = document.body.classList.contains('present'); } catch (ePr) {}
    var snap = '';
    if (pres) {
      /* [2027-01-02] 현황 모드 — 3D 좌상단을 가리던 큰 정보 박스(tw-oh-tl) 대신 이 배지 한 줄에 스냅샷 날짜까지 표시 */
      var ds = (typeof A !== 'undefined' && A && A.data_status) || {};
      var onLive = (typeof LIVE !== 'undefined' && LIVE && LIVE.on);
      snap = '<span class="tb-snap" title="IWAP · SCADA DIGITAL MAP · HF 폐수처리장 200 m³/day — 마지막 실측 데이터 시각(업로드 실측 기준)"><i class="tw-oh-live' + (onLive ? '' : ' off') + '" style="font-style:normal">' + (onLive ? 'LIVE' : '스냅샷') + '</i> 실측 최신 ' + esc(String(ds.last_ts || '—').slice(5, 16)) + '</span>';
    }
    if (e === 'three') b.innerHTML = '<b>Three.js 3D</b><span class="tb-eng">' + (X.style === 'cad' ? '표준 CAD' : '관제실 홀로그램') + '</span><span class="tb-fps" style="font-family:var(--mono)">· ' + X.fps + ' fps</span>' + snap;
    else b.innerHTML = '<b>' + (e === 'webgl' ? 'WebGL 3D' : '2.5D 등각') + '</b><span class="tb-eng">' + (X.style === 'cad' ? '표준 CAD' : (e === 'webgl' ? '관제실 홀로그램' : '홀로그램 2.5D')) + '</span><span class="tb-fps" style="font-family:var(--mono)">· ' + X.fps + ' fps</span>' + snap;
  }

  /* ------------------------------------------------------------ v3.3 SCADA HUD · 관제실 홀로그램 · IES */
  function applyStageAttrs() {
    var st = document.getElementById('tw-stage'); if (!st) return;
    st.setAttribute('data-holo', X.style === 'cad' ? '0' : '1');
    st.setAttribute('data-preset', X.preset === 'day' ? 'day' : 'night');
    st.setAttribute('data-ies', (IES && IES.id) || 'none');
    st.setAttribute('data-ies-applied', (IES && IES.applied && IES.id !== 'none') ? '1' : '0');
    st.classList.toggle('hud-off', !X.hudOn);
  }
  function setStyle(s2) {
    X.style = (s2 === 'cad') ? 'cad' : 'holo';
    try { localStorage.setItem(IDT_STYLE_KEY, X.style); } catch (e) {}
    applyStageAttrs();
    refreshBar();
    if (X.active && X.engine === 'three' && X.t3) { mount(true); return; }
    if (X.active) sync(); else updateBadge();
  }
  /* [2027-01-02] 주간/야간 관제 프리셋 — 기본(야간 관제) 유지 · 배경·조명·안개(하늘)만 경량 전환 */
  /* [2027-01-02] 주간/야간 프리셋 즉시 전환 — WebGL 컨텍스트 재생성 없이 배경·조명·안개·FX 색만 제자리 갱신(컨텍스트 소실 위험 0) */
  function t3ApplyPresetLive() {
    var ctx = T3; if (!ctx || !ctx.scene || !window.THREE) return false;
    try {
      var T = window.THREE, pal = t3Palette(), day = (X.preset === 'day');
      ctx.pal = pal;
      ctx.scene.fog = new T.Fog(pal.bg, day ? 145 : 110, day ? 340 : 260);
      try { if (ctx.skyTex) ctx.skyTex.dispose(); } catch (e1) {}
      try { ctx.skyTex = t3SkyTexture(pal); ctx.scene.background = ctx.skyTex; } catch (e2) {}
      if (ctx.hemiL) ctx.hemiL.intensity = pal.hemiI;
      if (ctx.dirL) ctx.dirL.intensity = pal.dirI * (ctx.kit ? 1.06 : 1);
      if (ctx.dir2L) ctx.dir2L.intensity = pal.dir2I;
      if (ctx.rimLights && ctx.rimLights.length) { ctx.rimLights[0].intensity = pal.rimI; if (ctx.rimLights[1]) ctx.rimLights[1].intensity = pal.rimI * 0.6; }
      if (ctx.fx) {
        if (ctx.fx.sky) {
          ctx.fx.sky.uniforms.uTop.value.setHex(pal.bgTop != null ? pal.bgTop : pal.bg);
          ctx.fx.sky.uniforms.uHor.value.setHex(pal.bg != null ? pal.bg : 0x071412);
          ctx.fx.sky.uniforms.uDay.value = day ? 1 : 0;
        }
        if (ctx.fx.floor) ctx.fx.floor.uniforms.uStrength.value = day ? 0.24 : 0.21;
        if (ctx.fx.pts) {
          ctx.fx.pts.uniforms.uOp.value = day ? 0.82 : 0.92;
          try { ctx.fx.pts.uniforms.uColBubble.value.setHex(pal.waterEm != null ? pal.waterEm : 0x23C99A); } catch (e3) {}
        }
      }
      return true;
    } catch (e) { return false; }
  }
  function setPreset(p) {
    X.preset = (p === 'day') ? 'day' : 'night';
    try { localStorage.setItem(IDT_PRESET_KEY, X.preset); } catch (e) {}
    applyStageAttrs(); refreshBar();
    if (X.active && X.engine === 'three' && X.t3) {
      if (t3ApplyPresetLive()) { try { if (X.heatmap) applyHeatmap(); } catch (eH) {} return; }
      mount(true); return;
    }
    if (X.active) sync(); else updateBadge();
  }
  function setHud(on) {
    X.hudOn = !!on;
    if (X.hudOn) X.iesHudMin = false;
    try { localStorage.setItem(IDT_HUD_KEY, X.hudOn ? '1' : '0'); } catch (e) {}
    applyStageAttrs();
    refreshBar();
    if (X.active) { updateHud(); updateIesHud(); }
    if (X.hudOn && iesHudOn()) updateIesHud();
  }
  function hudMin() { X.iesHudMin = true; updateIesHud(); }
  function hudOpen() {
    X.iesHudMin = false; X.hudOn = true;
    try { localStorage.setItem(IDT_HUD_KEY, '1'); } catch (e) {}
    applyStageAttrs(); refreshBar(); updateHud(); updateIesHud();
  }
  function setIes(id) {
    if (!IES_SCEN[id]) id = 'none';
    IES.id = id; IES.t0 = (id === 'none') ? 0 : Date.now();
    IES.applied = false;
    X.iesHudMin = false;
    applyStageAttrs();
    refreshBar();
    if (!X.active) return;
    if (X.t3) { try { t3UpdateIes(T3); } catch (e) {} }
    /* IES 시나리오 선택 → 해당 발원/영향 설비로 자동 카메라 포커싱(GSAP) */
    if (id !== 'none') {
      X.sel = null; X.proc = null;
      if (X.t3) { try { t3FocusIes(id, true); } catch (e2) {} }
      else { try { var f2 = IES_FOCUS[id]; if (f2 && f2.unit) select(f2.unit); } catch (e3) {} }
    } else if (X.t3) {
      try { t3SetView('overview', true); } catch (e4) {}
    }
    updateLabelTexts();
    updateHud();
    updateIesHud();
    sync();
    refreshBar();
  }
  function refreshIes() {
    applyStageAttrs();
    if (X.active) sync();
    refreshBar();
    updateIesHud();
  }
  function iesHudOn() { return !!(IES && IES.id && IES.id !== 'none' && IES_SCEN[IES.id]); }
  function hstData() {
    function cv(tag) {
      if (!tag || !A || !A.sensors[tag]) return null;
      var s0 = A.sensors[tag], live = LIVE.on && LIVE.vals[tag] != null;
      var v = live ? LIVE.vals[tag] : s0.value; if (v == null) return null;
      return {v: v, st: live ? (LIVE.status[tag] || s0.status) : s0.status, unit: s0.unit || '', tag: tag};
    }
    var r = (A && A.roles) || {}, topT = null;
    ((A && A.tanks) || []).forEach(function (t) { if (t.level != null && (!topT || t.level > topT.level)) topT = t; });
    return {inq: cv(r.in_q), outph: cv(r.out_ph), cod: cv(r.cod), toc: cv(r.toc), topT: topT, c: (A && A.counts) || {}, ds: (A && A.data_status) || {}};
  }
  function sparkVals(tag, limit) {
    var arr = [];
    if (!tag) return arr;
    if (LIVE.on && LIVE.hist && LIVE.hist[tag] && LIVE.hist[tag].length > 1) arr = LIVE.hist[tag].slice();
    else {
      var ser = (typeof SERIES_MAP !== 'undefined' && SERIES_MAP[tag]) || [];
      for (var i = 0; i < ser.length; i++) if (ser[i][1] != null) arr.push(Number(ser[i][1]));
    }
    return arr.slice(-(limit || 40));
  }
  function sparkSvg(vals, rgb) {
    if (!vals || vals.length < 2) return '';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), rng = (mx - mn) || 1;
    var W = 100, H = 20, d = [], i;
    for (i = 0; i < vals.length; i++) {
      var x = (i / (vals.length - 1)) * W, y = H - 2.5 - ((vals[i] - mn) / rng) * (H - 5.5);
      d.push((i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1));
    }
    var ly = H - 2.5 - ((vals[vals.length - 1] - mn) / rng) * (H - 5.5);
    return '<svg viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="' + d.join(' ') + '" fill="none" stroke="' + rgb + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/><circle cx="98.5" cy="' + ly.toFixed(1) + '" r="1.7" fill="' + rgb + '"/></svg>';
  }
  function updateHud() {
    var box = document.getElementById('tw-oshud'); if (!box) return;
    var d = hstData(), c = d.c, ds = d.ds, r = (A && A.roles) || {};
    function kp(lb, val, unit, st) {
      var cls = (st === 'caution' || st === 'warning') ? ' warn' : (st === 'danger' ? ' dan' : '');
      return '<span class="tw-oh-kpi' + cls + '"><i>' + esc(lb) + '</i><b>' + val + '</b>' + (unit ? '<i>' + esc(unit) + '</i>' : '') + '</span>';
    }
    var tl = '<div class="tw-oh-tl"><div class="tw-oh-k">IWAP · SCADA DIGITAL MAP' + (X.style === 'cad' ? ' · CAD' : ' · HOLOGRAM') + '</div>' +
      '<div class="tw-oh-t"><span>HF 폐수처리장</span><em>200 m³/day</em></div>' +
      '<div class="tw-oh-s"><span class="tw-oh-live' + (LIVE.on ? '' : ' off') + '">' + (LIVE.on ? 'LIVE 데모' : '스냅샷') + '</span>' +
      '<span title="마지막 실측 데이터 시각(업로드 실측 · 오늘 기준 최신 측정값)">실측 최신 ' + esc((ds.last_ts || '—').slice(5, 16)) + '</span></div></div>';
    var tr = '<div class="tw-oh-tr">' +
      kp('유입', d.inq ? fmt(d.inq.v, 2) : '—', d.inq ? d.inq.unit : '', d.inq && d.inq.st) +
      kp('방류 pH', d.outph ? fmt(d.outph.v, 2) : '—', '', d.outph && d.outph.st) +
      kp('TOC', d.toc ? fmt(d.toc.v, 1) : '—', d.toc ? d.toc.unit : '', d.toc && d.toc.st) +
      kp('최고수위', d.topT ? fmt(d.topT.level, 1) + '%' : '—', '', d.topT && d.topT.status) +
      '</div>';
    var lvlTag = (d.topT && d.topT.level_tag) || 'LT-1101';
    var bot = '<div class="tw-oh-bot"><div class="tw-oh-trends">' +
      '<div class="tw-oh-tr1"><span>유입유량 m³/h</span><b>' + (d.inq ? fmt(d.inq.v, 2) : '—') + '</b>' + sparkSvg(sparkVals(r.in_q), '#38bdf8') + '</div>' +
      '<div class="tw-oh-tr1"><span>방류 pH</span><b>' + (d.outph ? fmt(d.outph.v, 2) : '—') + '</b>' + sparkSvg(sparkVals(r.out_ph), '#34d399') + '</div>' +
      '<div class="tw-oh-tr1"><span>' + esc(d.topT ? d.topT.id : '수위') + ' 수위 %</span><b>' + (d.topT ? fmt(d.topT.level, 1) : '—') + '</b>' + sparkSvg(sparkVals(lvlTag), '#fbbf24') + '</div>' +
      '</div><div class="tw-oh-st">' +
      '<span><i style="background:#0D9488"></i>정상 ' + (c.normal || 0) + '</span>' +
      '<span><i style="background:#D97706"></i>주의 ' + (c.caution || 0) + '</span>' +
      '<span><i style="background:#DC2626"></i>경고 ' + (c.warning || 0) + '</span>' +
      '<span><i style="background:#991B1B"></i>위험 ' + (c.danger || 0) + '</span>' +
      '<span style="margin-left:auto" title="마지막 실측 데이터 시각(업로드 실측 · 오늘 기준 최신 측정값)">실측 최신 ' + esc((ds.last_ts || '—').slice(5, 16)) + '</span></div></div>';
    box.innerHTML = tl + tr + bot;
  }
  function iesMeasRowHtml(sc) {
    var tags = (sc && sc.tags) || [];
    if (!tags.length) return '';
    var src = dataSrcTag();
    var items = tags.slice(0, 5).map(function (t) {
      var x = LV(t); if (!x) return '';
      var dec = x.decimals == null ? 1 : x.decimals, st = x.status || 'unknown';
      return '<span class="ies-meas ' + st + '" data-ies-tag="' + esc(t) + '"><span class="st sm ' + st + '"><i></i>' + (SK[st] || st) + '</span><b>' + esc(t) + '</b> ' + (x.value == null ? '—' : fmt(x.value, dec)) + ' ' + esc(x.unit || '') + '</span>';
    }).join('');
    return '<div class="ies-measrow"><span class="ies-meas-lb">관련 계측 · ' + esc(src) + '</span>' + items + '</div>';
  }
  function updateIesHud() {
    var box = document.getElementById('tw-ieshud'); if (!box) return;
    if (!iesHudOn()) { box.className = 'tw-ieshud'; box.innerHTML = ''; box.removeAttribute('data-sig'); return; }
    var sc = IES_SCEN[IES.id];
    var el = Math.max(0, (Date.now() - IES.t0) / 1000);
    var ap = !!IES.applied;
    var manc = iesManualCount(sc), sopc = iesSopCount(IES.id);
    var sig = (X.iesHudMin ? 'min|' : 'full|') + IES.id + '|' + (ap ? '1' : '0') + '|' + manc + '|' + sopc.done + '/' + sopc.total + '|g' + (typeof window.iesKey3Html === 'function' ? '1' : '0');
    if (box.getAttribute('data-sig') === sig && box.firstChild) {
      var gtn = box.querySelector('.ies-gt'); if (gtn) gtn.textContent = '경과 ' + iesFmtMmss(el);
      return;
    }
    box.setAttribute('data-sig', sig);
    if (X.iesHudMin) {
      /* ✕ 접기 상태 — 3D 현장을 가리지 않는 1줄 배지. 누르면 다시 열림 */
      box.className = 'tw-ieshud on min';
      box.innerHTML = '<button type="button" class="ies-pill" data-act="ies-hud-open" title="IES 사고 시뮬 HUD 다시 열기 — 눌러서 펼치기" aria-label="IES 사고 시뮬 HUD 다시 열기"><i></i>⚠️ <b>' + esc(sc.label) + '</b> · 열기 ▸</button>';
      return;
    }
    var zr = sc.zones[sc.zones.length - 1];
    var z = sc.zones.map(function (zn) {
      var zc = (IES.applied ? [34, 211, 238] : zn.rgb).join(',');
      return '<span class="ies-z"><i style="background:rgb(' + zc + ')"></i>' + esc(zn.nm) + ' ' + zn.rx + '×' + zn.rz + 'm</span>';
    }).join('');
    var dets = sc.detect || [];
    var det0 = dets.length ? (dets[0].k + ' — ' + dets[0].v) : '';
    var mans = sc.manual || [];
    var manHud = mans.slice(0, 2).map(function (x) { return '<div class="ies-manmini-row"><span class="ies-eq">' + esc(x.eq || '조작') + '</span> ' + esc(x.name) + '</div>'; }).join('') +
      (manc > 2 ? '<div class="ies-manmini-more">+ ' + (manc - 2) + '건 — 하단 패널에서 전체 확인</div>' : '');
    box.className = 'tw-ieshud on';
    box.innerHTML = '<div class="ies-card' + (ap ? ' applied' : '') + '">' +
      '<div class="ies-r1"><span class="tg">⚠️ IES 사고 시뮬</span><span class="ies-grp-badge ' + t3IesGrp(IES.id) + '">[' + (t3IesGrp(IES.id) === 'emg' ? '비상 대응' : '사전 예지') + ']</span><span>' + esc(sc.label) + '</span>' +
      '<span class="ies-gt">경과 ' + iesFmtMmss(el) + '</span>' +
      '<button type="button" class="ies-big-btn" data-act="ies-big" data-arg="' + esc(IES.id) + '" title="비상조치를 큰 글씨 · 2D 도해 · 설비 사진으로 크게 보기" aria-label="비상조치 크게 보기">🔍 조치 크게 보기</button>' +
      '<button type="button" class="ies-min" data-act="ies-hud-min" title="IES HUD 접기 — 3D 현장 가리지 않음" aria-label="IES 사고 시뮬 HUD 접기">✕</button></div>' +
      (typeof window.iesKey3Html === 'function' ? window.iesKey3Html(IES.id, { hud: true }) : '') +
      (typeof window.iesDiagramSvg === 'function' ? window.iesDiagramSvg(IES.id, true) : '') +
      '<div class="ies-r2"><span>📡 예상 확산 반경 <b>' + zr.rx + ' × ' + zr.rz + ' m</b></span><span>발원 <b>' + esc(sc.src || '—') + '</b></span><span>추후 조작 <b>' + manc + '건</b></span></div>' +
      (sc.dataFlag ? '<div class="ies-dataflag" data-testid="ies-dataflag"><b>🛰 ' + esc(sc.dataFlag) + '</b><span>' + esc(sc.dataFlagNote || '값 정체·통신 두절 — 갱신 시각·변화율 0 확인, 현장 교차 측정 전까지 자동판정 보류') + '</span></div>' : '') +
      '<div class="ies-r3">' + z + '</div>' +
      iesMeasRowHtml(sc) +
      (typeof iesPhotoGalleryHtml === 'function' ? iesPhotoGalleryHtml(IES.id, 2) : '') +
      '<div class="ies-fieldhud' + (ap ? ' on' : '') + '"><b>🚨 현장조치 · 추후 조작</b><em>' + (ap ? '운전원 추후 조작 필요 · 수동 확인 대기' : '운전원 직접 조작 대기') + '</em>' +
        '<div class="ies-manmini">' + manHud + '</div>' +
        '<div class="ies-sopmini">수동 체크리스트 <b>' + sopc.done + '/' + sopc.total + '</b> 완료</div><div class="ies-nofr">🚫 자동 제어·자동 인터락 금지 · Advisory Only · 운전원 수동 조작</div></div>' +
      '<div class="ies-mech">' +
        '<div class="ies-mrow"><b>원인</b><span>' + esc(sc.mech || sc.note || '') + '</span></div>' +
        '<div class="ies-mrow"><b>② 감지</b><span>' + esc(det0) + (dets.length > 1 ? ' (+' + (dets.length - 1) + ')' : '') + '</span></div>' +
        '<div class="ies-mrow"><b>🚫 자동 금지</b><span>자동 제어·자동 인터락 없음 — Advisory Only · 운전원 수동 조작</span></div>' +
      '</div>' +
      '<div class="ies-r4"><b>영향 설비</b> ' + esc(sc.units.join(' · ')) + '</div>' +
      '<div class="ies-tags"><b>관련 태그</b> ' + esc((sc.tags || []).join(' · ')) + '</div>' +
      '<div class="ies-src">▸ ' + esc(sc.note) + '</div></div>';
  }

  /* ------------------------------------------------------------ 칩 · HUD · 뷰 */
  function procLabelNow() {
    if (X.sel) return '선택 설비 ' + X.sel;
    if (X.proc) { var p = procDef(X.proc); if (p) return p.nm; }
    return '전체 공정';
  }
  /* [2027-01-02] IES_SCEN 그룹 배지 — [사전 예지] / [비상 대응] */
  function t3IesGrp(k) { return (['chem', 'overflow', 'pipe', 'power'].indexOf(k) >= 0) ? 'emg' : 'pre'; }
  function barHtml() {
    var e = X.engine || 'iso', holo = (X.style !== 'cad');
    var curView = (X.t3 && T3) ? T3.view : (X.proc || 'overview');
    var procBtns = '<button class="btn sm' + (!X.proc ? ' on' : '') + '" data-act="tw-view" data-arg="overview" data-view="overview" title="전체 공정 보기">전체 공정</button>';
    for (var pi = 1; pi < T3_VIEW_LIST.length; pi++) {
      var pk = T3_VIEW_LIST[pi][0], pn = T3_VIEW_LIST[pi][1];
      procBtns += '<button class="btn sm' + (X.proc === pk ? ' on' : '') + '" data-act="tw-view" data-arg="' + pk + '" data-view="' + pk + '" title="' + pn + ' 공정으로 이동 · 투명도 범위 선택">' + pn + '</button>';
    }
    var qInfo = null; try { qInfo = (typeof Mini3D !== 'undefined' && Mini3D.getMetrics) ? Mini3D.getMetrics() : null; } catch (eq) {}
    var qLabel = qInfo ? ((qInfo.qualityMode === 'auto' ? '자동 ' : '수동 ') + qInfo.qualityLabel) : '—';
    var views = [['iso', '사선 Iso'], ['front', '정면 Front'], ['side', '측면 Side'], ['top', '상부 Top']];
    var vbtns = '';
    for (var vi = 0; vi < views.length; vi++) {
      var vk = views[vi][0];
      vbtns += '<button class="btn sm' + (curView === vk ? ' on' : '') + '" data-act="tw-view" data-arg="' + vk + '" data-view="' + vk + '" title="' + views[vi][1] + ' 시점으로 전환">' + views[vi][1] + '</button>';
    }
    vbtns += '<button class="btn sm' + (X.tour ? ' on' : '') + '" data-act="tw-view" data-arg="tour" data-testid="tw-tour-btn" aria-pressed="' + (X.tour ? 'true' : 'false') + '" title="시점 프리셋 투어 — 전체→유입→반응→침전→여과→방류→보조 순환">🎬 투어</button>';
    var op = Math.round(X.opacity || 0);
    var layered = '<button class="btn sm' + (X.layers.pipes ? ' on' : '') + '" data-act="tw-layer" data-arg="pipes" aria-pressed="' + (X.layers.pipes ? 'true' : 'false') + '" title="배관·밸브·유체 흐름 레이어 ON/OFF">🧵 배관 ' + (X.layers.pipes ? 'ON' : 'OFF') + '</button>' +
      '<button class="btn sm' + (X.layers.units ? ' on' : '') + '" data-act="tw-layer" data-arg="units" aria-pressed="' + (X.layers.units ? 'true' : 'false') + '" title="설비·구조물 레이어 ON/OFF">🏭 설비 ' + (X.layers.units ? 'ON' : 'OFF') + '</button>';
    var alarmN = 0; try { var mm = X.model || model(); mm.order.forEach(function (id) { var u = mm.units[id]; if (u && (u.sev === 'warning' || u.sev === 'danger')) alarmN++; }); } catch (e0) {}
    var iesOn = (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none');
    var devOn = !!(typeof S !== 'undefined' && S && S.dev);   /* IES 시연 컨트롤은 개발자 모드 전용 */
    var tools = '<div class="tw-tools" role="group" aria-label="3D 산업용 도구 — 투명도·레이어·이상 위치">' +
      '<div class="tw-grp tw-opgrp">' +
        '<label class="tw-op-lb" for="tw-opac">구조물 투명도</label>' +
        '<input type="range" id="tw-opac" class="tw-opac" min="0" max="90" step="5" value="' + op + '" data-input="tw-opac" aria-label="구조물 투명도 조절 (수면·배관 확인)">' +
        '<b id="tw-opac-v" class="tw-op-v">' + op + '%</b><span class="tw-op-sc" id="tw-opac-scope">' + esc(procLabelNow()) + '</span>' +
      '</div>' +
      '<div class="tw-grp tw-laygrp">' + layered + '</div>' +
      '<div class="tw-grp tw-alarmgrp"><button class="btn sm' + ((alarmN || iesOn) ? ' warnon' : '') + '" data-act="tw-goto-alarm" title="이상 발생 위치로 카메라 자동 이동 (AI 이상예지 · IES)">🎯 이상 위치' + (alarmN ? ' ' + alarmN : '') + '</button></div>' +
      '<div class="tw-grp tw-datagrp" aria-label="데이터 구분 표기"><span class="tw-dchip meas" id="tw-dchip-meas">' + (LIVE.on ? '테스트 데이터(LIVE)' : '실측/업로드') + '</span><span class="tw-dchip ai">AI 예측</span><span class="tw-dchip sim">시뮬레이션</span><span class="tw-dchip cur" id="tw-dchip-cur" title="현재값 — 태그 최신 수신값(스냅샷/실시간)">현재값</span><span class="tw-dchip cum" id="tw-dchip-cum" title="누적 — 운영일지·기간 집계(현재값과 단위 혼용 금지)">누적(기간)</span></div>' +
    '</div>';
    return '<div class="tw-grp tw-procgrp" role="group" aria-label="전체 공정 · 개별 공정 선택">' + procBtns + '</div>' +
      '<div class="tw-grp tw-viewgrp" role="group" aria-label="사선·정면·측면·상부 4시점 전환">' + vbtns + '</div>' +
      '<div class="tw-grp tw-zoomgrp">' +
      '<button class="btn sm' + (X.autoRot ? ' on' : '') + '" data-act="tw-view" data-arg="rot" title="자동 회전">⟳</button>' +
      '<button class="btn sm" data-act="tw-view" data-arg="in" title="확대" aria-label="확대">＋</button>' +
      '<button class="btn sm" data-act="tw-view" data-arg="out" title="축소" aria-label="축소">−</button>' +
      '<button class="btn sm" data-act="tw-view" data-arg="reset" title="시점 초기화">↺</button>' +
      '</div>' +
      '<div class="tw-grp tw-enggrp">' +
      '<button class="btn sm' + (X.pref === 'iso' ? ' on' : '') + '" data-act="tw-engine" data-arg="iso" title="Canvas2D 2.5D 등각 엔진">2.5D 등각</button>' +
      '<button class="btn sm' + (X.pref !== 'iso' ? ' on' : '') + '" data-act="tw-engine" data-arg="auto" title="WebGL 3D 엔진 (미지원 시 자동 폴백)">WebGL 3D</button>' +
      '<button class="btn sm" data-act="tw-view" data-arg="quality" data-testid="tw-quality-btn" data-quality="' + (qInfo ? qInfo.quality : '') + '" title="3D 품질 자동/High/Medium/Low 순환 (Mini3D)">품질 ' + qLabel + '</button>' +
      '<button class="btn sm" data-act="tw-view" data-arg="audio" id="tw-audio-btn" data-suviol-mute aria-pressed="' + ((typeof SuviolAudio !== 'undefined' && SuviolAudio.isMuted && SuviolAudio.isMuted()) ? 'true' : 'false') + '" title="관제 효과음·경보음 음소거">' + ((typeof SuviolAudio !== 'undefined' && SuviolAudio.isMuted && SuviolAudio.isMuted()) ? '🔇 관제음 소리 켜기' : '🔊 관제음 소리 끄기') + '</button>' +
      '</div>' +
      '<div class="tw-grp tw-stylegrp" role="group" aria-label="IDT 3D 뷰 스타일">' +
      '<button class="btn sm' + (holo ? ' on' : '') + '" data-act="tw-style" data-arg="holo" title="관제실 홀로그램 — 수비올 짙은 남색 기반 산업용 3D">🌌 홀로그램</button>' +
      '<button class="btn sm' + (!holo ? ' on' : '') + '" data-act="tw-style" data-arg="cad" title="표준 CAD — 앱 테마 기본 색상의 3D 뷰">☀️ 표준 CAD</button>' +
      '</div>' +
      '<div class="tw-grp tw-presetgrp" role="group" aria-label="주간/야간 관제 모드 (기본 야간 관제)">' +
      '<button class="btn sm' + (X.preset !== 'day' ? ' on' : '') + '" data-act="tw-preset" data-arg="night" data-testid="tw-preset-night" aria-pressed="' + (X.preset !== 'day' ? 'true' : 'false') + '" title="야간 관제 — 딥 포레스트 & 틸 기본 조명(기본값)">🌙 야간 관제</button>' +
      '<button class="btn sm' + (X.preset === 'day' ? ' on' : '') + '" data-act="tw-preset" data-arg="day" data-testid="tw-preset-day" aria-pressed="' + (X.preset === 'day' ? 'true' : 'false') + '" title="주간 밝게 — 배경·조명·안개만 밝게 경량 전환">☀ 주간 밝게</button>' +
      '</div>' +
      (devOn ? '<div class="tw-grp tw-iesgrp" role="group" aria-label="IES 사고 시뮬레이션 (개발자 모드)">' +
      '<label class="tw-ies-lb" for="tw-ies-sel">⚠️ IES</label>' +
      '<select id="tw-ies-sel" class="tw-ies-sel" data-change="tw-ies" aria-label="IES 사고 시뮬레이션 시나리오">' +
      ['none'].concat(IES_IDS).map(function (k) { return '<option value="' + k + '"' + ((IES.id || 'none') === k ? ' selected' : '') + '>' + (k === 'none' ? '' : (t3IesGrp(k) === 'emg' ? '[비상 대응] ' : '[사전 예지] ')) + esc(IES_SCEN[k].label) + '</option>'; }).join('') +
      '</select>' +
      '<button class="btn sm" data-act="ies-atlas" title="전체 IES 시나리오의 현장조치·추후 조작·수동 SOP 일람표">📋</button>' +
      '</div>' : '') +
      '<div class="tw-grp tw-hudgrp" role="group" aria-label="SCADA HUD 오버레이">' +
      '<button class="btn sm' + (X.hudOn ? ' on' : '') + '" data-act="tw-hud-toggle" title="SCADA HUD 오버레이 표시/숨김" aria-pressed="' + (X.hudOn ? 'true' : 'false') + '">🎛 HUD</button>' +
      '</div>' + tools;
  }
  function chipsHtml() {
    var m = model(), h = '';
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], u = m.units[id], d = u.def;
      var v = unitPrimaryValue(u);
      h += '<button class="tw-chip ' + u.sev + (X.sel === id ? ' on' : '') + '" data-act="tw-sel" data-arg="' + id + '"><i></i><b>' + esc(d.sh) + '</b>' +
        (v ? '<span>' + esc(v) + '</span>' : '') + '</button>';
    }
    return h;
  }
  function refreshChips() {
    var box = document.getElementById('tw-chips'); if (!box) return;
    box.innerHTML = chipsHtml();
  }
  function dataSrcLabel() {
    if (typeof LIVE !== 'undefined' && LIVE.on) return '테스트 데이터 (LIVE 데모 · 시뮬레이션 — SCADA 미연동)';
    var m = (A && A.data_status && A.data_status.data_mode) || '';
    var lab = (A && A.labels) || {};
    if (m === 'measured') return (lab.measured || '실측/업로드 데이터') + ' · 스냅샷';
    if (m === 'sim') return (lab.sim || '시뮬레이션/가상 데이터 — SCADA/PLC 미연동');
    if (m === 'api') return (lab.api || 'API 수신 데이터');
    if (m === 'mixed') return '실측+시뮬레이션 혼재';
    return '데이터 없음';
  }
  function dataSrcTag() {
    if (typeof LIVE !== 'undefined' && LIVE.on) return '테스트';
    if (typeof IDT_REPLAY !== 'undefined' && IDT_REPLAY.on) return '재생';
    var m = (A && A.data_status && A.data_status.data_mode) || '';
    if (m === 'sim') return '시뮬';
    if (m === 'api') return 'API';
    return '실측';
  }
  function hudSeriesVals(tag) {
    if (typeof LIVE !== 'undefined' && LIVE.on && LIVE.hist && LIVE.hist[tag] && LIVE.hist[tag].length > 1) return LIVE.hist[tag].slice(-30).map(Number);
    var s = (A && A.sensors && A.sensors[tag]) || null;
    if (s && s.series && s.series.length > 1) return s.series.slice(-24).map(function (p) { return Number(p[1]); }).filter(function (v) { return isFinite(v); });
    var ser = (typeof SERIES_MAP !== 'undefined' && SERIES_MAP[tag]) || [];
    var out = []; for (var i = 0; i < ser.length; i++) if (ser[i][1] != null) out.push(Number(ser[i][1]));
    return out.slice(-24);
  }
  function hudSparkSvg(tag, st, lim) {
    var vals = hudSeriesVals(tag);
    if (!vals || vals.length < 2) return '<div class="tw-hud-nochart">최근 추이 데이터 없음</div>';
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var lo = lim && lim.normal ? Number(lim.normal[0]) : null, hi = lim && lim.normal ? Number(lim.normal[1]) : null;
    if (lo != null && isFinite(lo)) mn = Math.min(mn, lo);
    if (hi != null && isFinite(hi)) mx = Math.max(mx, hi);
    if (mx - mn < 1e-9) mx = mn + 1;
    var W = 120, H = 30, pad = 3, d = [], i;
    function Y(v) { return (H - pad) - ((v - mn) / (mx - mn)) * (H - pad * 2); }
    for (i = 0; i < vals.length; i++) { var x = pad + (i / (vals.length - 1)) * (W - pad * 2); d.push((i ? 'L' : 'M') + x.toFixed(1) + ' ' + Y(vals[i]).toFixed(1)); }
    var col = { normal: '#0d9488', caution: '#d97706', warning: '#ea580c', danger: '#dc2626', unknown: '#64748b' }[st] || '#0d9488';
    var band = '';
    if (lo != null && hi != null && isFinite(lo) && isFinite(hi)) {
      var y1 = Y(hi).toFixed(1), y2 = Y(lo).toFixed(1);
      band = '<rect x="' + pad + '" y="' + y1 + '" width="' + (W - pad * 2) + '" height="' + Math.max(1, (y2 - y1)).toFixed(1) + '" fill="rgba(13,148,136,.10)"/>' +
        '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y1 + '" y2="' + y1 + '" stroke="rgba(13,148,136,.45)" stroke-dasharray="2 2" stroke-width="1"/>' +
        '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y2 + '" y2="' + y2 + '" stroke="rgba(13,148,136,.45)" stroke-dasharray="2 2" stroke-width="1"/>';
    }
    var lx = (W - pad).toFixed(1), ly = Y(vals[vals.length - 1]).toFixed(1);
    return '<svg class="tw-spark-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="최근 데이터 추이 미니 차트">' + band +
      '<path d="' + d.join(' ') + '" fill="none" stroke="' + col + '" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + lx + '" cy="' + ly + '" r="2" fill="' + col + '"/></svg>';
  }
  function rangeLabel(lim, dec, unit) {
    if (!lim || !lim.normal) return '';
    var d = (dec == null ? 1 : dec);
    return fmt(lim.normal[0], d) + '~' + fmt(lim.normal[1], d) + (unit && unit !== '—' ? ' ' + unit : '');
  }
  function riskOf(u) {
    var base = { normal: 8, unknown: 0, caution: 42, warning: 72, danger: 94 };
    var r = base[u.sev] != null ? base[u.sev] : 8;
    if (u.sev === 'unknown' || (!u.hasData && !u.findings.length && !u.watch.length)) r = 0;
    else if (u.sev === 'normal') r = 8 + (u.etaSoon ? 20 : 0);
    else {
      if (u.etaSoon) r += 8;
      if (u.findings.length) r += Math.min(8, u.findings.length * 4);
      if (u.watch.length) r += Math.min(6, u.watch.length * 2);
    }
    return Math.max(0, Math.min(100, Math.round(r)));
  }
  function riskLabel(r) { return r >= 85 ? '매우 높음' : (r >= 60 ? '높음' : (r >= 30 ? '보통' : (r > 0 ? '낮음' : '계측 없음'))); }

  function sensorRowHtml(tag) {
    var x = LV(tag); if (!x) return '';
    var dec = x.decimals == null ? 1 : x.decimals, st = x.status || 'unknown', src = dataSrcTag();
    var rng = rangeLabel(x.limits, dec, x.unit);
    var ai = [];
    if (x.ewma != null) ai.push('EWMA ' + fmt(x.ewma, dec));
    if (x.slope != null) ai.push('기울기 ' + (x.slope >= 0 ? '+' : '') + fmt(x.slope, 3) + '/h');
    if (x.forecast && x.forecast['60']) ai.push('1h 예측 ' + fmt(x.forecast['60'].pred, dec));
    if (x.eta && x.eta.minutes != null) ai.push('⏱ ' + esc(x.eta.label || '임계') + ' ' + (x.eta.passed ? '도달' : remain(x.eta.minutes) + ' 후'));
    var h = '<div class="tw-srow ' + st + '" data-tw-srow="' + esc(tag) + '">' +
      '<div class="tw-sr1"><span class="st sm ' + st + '"><i></i>' + (SK[st] || st) + '</span><span class="tg">' + esc(tag) + '</span><span class="nm">' + esc(x.name) + '</span></div>' +
      '<div class="tw-sr2"><span class="tw-srcb' + (src === '실측' ? ' meas' : (src === '테스트' ? ' test' : '')) + '">' + esc(src) + '</span><b>' + fmt(x.value, dec) + '</b><em>' + esc(x.unit || '') + '</em>' +
        (rng ? '<span class="tw-rng" title="정상 운전 범위">정상 <b>' + esc(rng) + '</b></span>' : '') + '</div>' +
      '<div class="tw-chart">' + hudSparkSvg(tag, st, x.limits) + '</div>';
    if (ai.length) h += '<div class="tw-sr-ai"><span class="tw-ai">AI 예측</span><span>' + ai.join(' · ') + '</span></div>';
    if (x.flags && x.flags.length) h += '<div class="tw-sr3">' + x.flags.map(flagChip).join('') + '</div>';
    return h + '</div>';
  }
  function findingBlock(f) {
    var h = '<div class="tw-find ' + f.level + '">';
    h += '<div class="tw-fh"><span class="st sm ' + f.level + '"><i></i>' + (SK[f.level] || f.level) + '</span><b>' + esc(f.name) + '</b>' + (f.confirmed ? ' <span class="tiny">확정 근거</span>' : '') + (f.code ? ' <span class="tiny tw-code">' + esc(f.code) + '</span>' : '') + '</div>';
    if (f.evidence && f.evidence.length) h += '<ul>' + f.evidence.slice(0, 3).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>';
    if (f.possible_causes && f.possible_causes.length) h += '<div class="tw-fl"><b>추정 원인</b> ' + esc(f.possible_causes.slice(0, 3).join(' / ')) + '</div>';
    if (f.actions && f.actions.length) h += '<div class="tw-fl"><b>권고 조치</b> ' + esc(f.actions.slice(0, 3).join(' / ')) + '</div>';
    if (f.field_checks && f.field_checks.length) h += '<div class="tw-fl"><b>현장 확인</b> ' + esc(f.field_checks.slice(0, 3).join(' / ')) + '</div>';
    if (f.note) h += '<div class="tiny" style="margin-top:3px">※ ' + esc(f.note) + '</div>';
    return h + '</div>';
  }
  function hudHtml(id) {
    var m = X.model || model(), u = m.units[id]; if (!u) return '';
    var d = u.def, h = '';
    var pdef = procDef(unitProc(id));
    var risk = riskOf(u), rlab = riskLabel(risk);
    var srcMain = dataSrcLabel();
    var stTxt = SEV_KO[u.sev] || u.sev;
    h += '<div class="tw-hud-h" role="dialog" aria-label="설비 상세정보 — ' + esc(d.id) + '"><span class="st ' + u.sev + '"><i></i>' + stTxt + '</span>' +
      '<b>' + esc(d.nm) + '</b><button class="tw-x" data-act="tw-close" aria-label="상세 팝업 닫기">✕</button></div>';
    h += '<div class="tw-hud-idrow"><span class="tw-hud-id">설비번호 <b>' + esc(d.id) + '</b></span>' +
      (pdef ? '<span class="tw-hud-proc">공정 <b>' + esc(pdef.nm) + '</b></span>' : '') +
      '<span class="tw-hud-mode" title="데이터 출처 — PLC/SCADA 실시간 연결 아님">' + esc(srcMain) + '</span></div>' +
      '<div class="tw-risk ' + u.sev + '" data-tw-risk="' + risk + '"><div class="tw-risk-k"><span>위험도</span><b>' + risk + '<em>/100</em></b><span class="tw-risk-l">' + rlab + '</span></div>' +
      '<div class="tw-risk-bar"><i style="width:' + risk + '%"></i></div></div>';
    h += '<div class="tw-hud-sub">' + esc(d.desc || '') + '</div>';
    var eqTags = (typeof window.IWAP_EQUIP_TAGS_FOR_UNIT === 'function') ? window.IWAP_EQUIP_TAGS_FOR_UNIT(id) : [];
    if (eqTags.length) {
      h += '<div class="tw-hud-sec">📋 설비이력카드 <span class="tiny">3D ↔ 설비 TAG 매칭</span></div><div class="row wrap" style="gap:6px;margin-bottom:6px">' +
        eqTags.map(function (t) { return '<button class="btn sm" data-act="equip-open" data-arg="' + esc(t) + '" title="' + esc(t) + ' 설비이력 카드 열기">📋 설비이력 보기 (' + esc(t) + ')</button>'; }).join('') + '<button class="btn sm" data-act="tw-to-pfd" data-arg="' + esc(d.id) + '" title="2D 공정도(P&ID)의 이 공정 카드로 이동">⛁ 2D 공정도에서 보기</button></div>';
      /* 설비별 최신 이력·진동(mm/s)·열화상(°C) 요약 — 통합 업로드 또는 설비이력카드 기록이 있을 때만 표시 */
      var eqSum = '';
      if (typeof window.IWAP_EQUIP_SUMMARY === 'function') {
        eqTags.forEach(function (t) {
          var sm = null; try { sm = window.IWAP_EQUIP_SUMMARY(t); } catch (eS) { sm = null; }
          if (!sm || !sm.n) return;
          eqSum += '<div class="tw-eqsum" data-tw-eqsum="' + esc(t) + '" style="font-size:11px;line-height:1.6;margin:0 0 3px">' +
            '<b>' + esc(t) + '</b> · 이력 ' + sm.n + '건' + (sm.lastDate ? ' (최근 ' + esc(sm.lastDate) + ' ' + esc(sm.lastType || '') + (sm.lastResult ? '·' + esc(sm.lastResult) : '') + ')' : '') +
            (sm.vib && typeof window._eqSigHtml === 'function' ? ' ' + window._eqSigHtml('vib', sm.vib.v, sm.vib.date) : '') +
            (sm.temp && typeof window._eqSigHtml === 'function' ? ' ' + window._eqSigHtml('temp', sm.temp.v, sm.temp.date) : '') + '</div>';
        });
      }
      if (eqSum) h += '<div class="tw-eqsums" id="tw-eqsums" style="margin:0 0 6px">' + eqSum + '</div>';
    }
    var _eqLiveH = (typeof window.IWAP_EQUIP_LIVE_HUD === 'function') ? window.IWAP_EQUIP_LIVE_HUD(id) : '';
    if (_eqLiveH) h += _eqLiveH;
    var _eqArtH = (typeof window.IWAP_EQUIP_ART_HUD === 'function') ? window.IWAP_EQUIP_ART_HUD(id) : '';
    if (_eqArtH) h += _eqArtH;
    h += '<div class="tw-hud-state"><b>현재 운전 상태</b> <span class="st sm ' + u.sev + '"><i></i>' + stTxt + '</span>' +
      (u.etaSoon ? ' <span class="tw-ai">임계 도달 임박(60분 이내)</span>' : '') +
      (u.findings.length ? ' · 경고 이상 ' + u.findings.length + '건' : (u.watch.length ? ' · 주의 관찰 ' + u.watch.length + '건' : ' · 감지된 이상 없음')) +
      (u.blink ? ' · <em class="tw-blink-t">적색 점멸 강조</em>' : '') + '</div>';
    var tags = u.direct.length ? u.direct : u.indirect;
    if (!u.direct.length) {
      h += '<div class="notice' + (u.indirect.length ? ' info' : '') + '" style="font-size:11px;padding:6px 8px;margin-bottom:6px">' +
        (u.indirect.length ? '직접 계측 태그 없음 — 인접 공정 계측(' + esc(u.indirect.join(', ')) + ') 기준으로 상태를 표시합니다.' : '계측 태그 없음 — 운전 상태는 현장 확인이 필요합니다.') + '</div>';
    }
    if (tags.length) {
      h += '<div class="tw-hud-sec">계측값 · <span class="tw-sec-src">' + esc(srcMain) + '</span></div>';
      for (var i = 0; i < tags.length; i++) h += sensorRowHtml(tags[i]);
    }
    if (d.tank) {
      var t = (A.tanks || []).filter(function (x) { return x.id === d.tank; })[0];
      if (t && t.level != null) {
        h += '<div class="tiny" style="margin:2px 0 4px">수조 ' + esc(t.id) + ' · 수위 ' + fmt(t.level, 1) + esc(t.unit || '%') + ' · 저류 ' + fmt(t.volume_est_m3, 1) + ' / ' + fmt(t.volume_m3, 1) + ' m³' +
          (t.retention_h != null ? ' · 체류 ' + fmt(t.retention_h, 2) + ' h' : '') + ' · 정상 ' + fmt(t.l_low, 0) + '~' + fmt(t.l_high, 0) + '%</div>';
      }
    }
    if (d.chem) {
      var c = (A.chemicals || []).filter(function (x) { return x.id === d.chem; })[0];
      if (c) {
        h += '<div class="tiny" style="margin:2px 0 4px">' + esc(c.chem || '') + ' 잔량 ' + fmt(c.level_pct, 1) + '% · ' + fmtInt(c.current_L) + ' / ' + fmtInt(c.capacity_L) + ' L' +
          (c.eta_empty_min != null ? ' · 고갈 예상 ' + remain(c.eta_empty_min) : '') + ' · 주입처 ' + esc((c.targets || []).join(', ')) + '</div>';
      }
    }
    h += '<div class="tw-hud-sec">AI 이상예지 결과 · 위험도 ' + risk + '/100 (' + rlab + ') <span class="tw-ai">AI 예측</span></div>';
    if (!u.findings.length && !u.watch.length) {
      h += '<div class="tw-ok">경고·주의 시나리오 없음 — 현재 계측 기준 정상 범위입니다.</div>';
    } else {
      for (var j = 0; j < u.findings.length; j++) h += findingBlock(u.findings[j]);
      for (var k = 0; k < u.watch.length; k++) h += findingBlock(u.watch[k]);
    }
    h += '<div class="tiny" style="margin-top:4px">※ AI 예측(EWMA·기울기·1h 예측·시나리오 판정)은 Advisory Only — 자동 제어·자동 인터락 없음. 측정값과 예측값을 구분 표기합니다.</div>';
    if (tags.length) {
      h += '<div class="row wrap" style="margin-top:6px"><button class="btn sm" data-act="pick-tag" data-arg="' + esc(tags[0]) + '">예측 화면에서 보기 →</button></div>';
    }
    return h;
  }
  /* ---- [2026-12-31] 개별 호기 3D 메쉬 클릭 → 호기 인스펙터(tw-hud) ---- */
  function eqHudHtml(tag) {
    var def = (T3 && T3.eqDefs) ? T3.eqDefs[tag] : null;
    var h = '<div class="tw-hud-h" role="dialog" aria-label="회전기계 호기 상세정보 — ' + esc(tag) + '"><b>⚙ ' + esc(tag) + '</b><button class="tw-x" data-act="tw-close" aria-label="상세 팝업 닫기">✕</button></div>' +
      '<div class="tw-hud-idrow"><span class="tw-hud-id">호기 <b>' + esc(tag) + '</b></span>' +
      (def && def.unit ? '<span class="tw-hud-proc">설치 구역 <b>' + esc(def.unit) + '</b></span>' : '') +
      '<span class="tw-hud-mode">3D 개별 호기 메쉬</span></div>';
    var hook = (typeof window.IWAP_EQUIP_INSPECT === 'function') ? window.IWAP_EQUIP_INSPECT(tag) : '';
    if (hook) h += hook;
    else h += '<div class="tw-hud-sub">실시간 연동 대기 — 수집기 연결 시 이 호기의 가동 상태·계측값이 표시됩니다.</div>';
    return h;
  }
  function selectEquip(tag) {
    if (!tag) { select(null); return; }
    X.sel = null; X.eqSel = tag;
    X.lastFocus = {type: 'equip', id: tag, target: tag, t: Date.now(), seq: ++X.focusSeq};
    if (X.t3 && X.engine === 'three') {
      try { t3Sync(X.model); } catch (e1) {}
    } else if (X.active) { try { sync(); } catch (e2) {} }
    try { refreshChips(); } catch (e3) {}
    refreshBar(); renderHud(null);
    try { window.dispatchEvent(new CustomEvent('iwap-tw-select', {detail: {id: null, eq: tag}})); } catch (eSel2) {}
    return tag;
  }
  function equipDebug() {
    var ctx = (X.engine === 'three' && X.t3) ? X.t3 : null; if (!ctx || !ctx.eqRanges) return null;
    var T = window.THREE, out = {tags: [], state: {}, sel: X.eqSel || null, live: X.eqLive || null, ranges: {}};
    for (var tag in ctx.eqRanges) {
      out.tags.push(tag); out.state[tag] = (ctx.eqState && ctx.eqState[tag]) || '';
      out.ranges[tag] = ctx.eqRanges[tag].map(function (r) {
        var o = r.start * 3, a = r.geo.attributes, c = new T.Color();
        c.setRGB(a.aTwCol.array[o], a.aTwCol.array[o + 1], a.aTwCol.array[o + 2]);
        var e = new T.Color(); e.setRGB(a.aTwEm.array[o], a.aTwEm.array[o + 1], a.aTwEm.array[o + 2]);
        return {cls: r.cls, col: '#' + c.getHexString(), em: '#' + e.getHexString(), emI: +(a.aTwEmI.array[r.start] || 0).toFixed(2), emA: +(a.aTwEmA.array[r.start] || 0).toFixed(2), n: r.count};
      });
    }
    return out;
  }
  function renderHud(id) {
    var box = document.getElementById('tw-hud'); if (!box) return;
    if (X.eqSel) { box.className = 'tw-hud'; box.innerHTML = eqHudHtml(X.eqSel); return; }
    if (!id) { box.className = 'tw-hud empty'; box.innerHTML = ''; return; }
    box.className = 'tw-hud';
    box.innerHTML = hudHtml(id);
  }
  function findingsSummaryHtml() {
    var m = model(), f = A.findings || [], w = A.watch || [], h = '';
    h += '<section class="sec"><div class="card"><div class="ch"><span>이상 징후 → 3D 설비</span><small>경고 이상 ' + f.length + '건 · 주의 시나리오 ' + w.length + '건</small></div>';
    if (!f.length && !w.length) {
      h += '<div class="tw-ok">현재 경고·주의 시나리오가 없습니다. 13종 시나리오 점검 결과 모두 정상 범위입니다.</div>';
    } else {
      var all = f.concat(w);
      for (var i = 0; i < all.length; i++) {
        var x = all[i], ids = unitsForFinding(x, m);
        h += '<div class="row wrap" style="gap:6px;padding:5px 0;border-bottom:1px solid var(--line)">' +
          '<span class="st sm ' + x.level + '"><i></i>' + (SK[x.level] || x.level) + '</span>' +
          '<b style="font-size:12px">' + esc(x.name) + '</b>' +
          '<span class="tiny" style="flex:1;min-width:120px">' + esc((x.evidence && x.evidence[0]) || (x.note || '')) + '</span>' +
          ids.slice(0, 3).map(function (id) { return '<button class="btn sm" data-act="tw-sel" data-arg="' + esc(id) + '">' + esc(id) + ' →</button>'; }).join('') +
          '</div>';
      }
    }
    return h + '</div></section>';
  }
  function viewHtml() {
    X.model = model();
    var _replayCard = idtReplayCardHtml();
    var h = idtHeaderHtml();
    h += '<div class="alertbar normal"><span>◈</span><span><b>IDT 3D 공정 관제 — 운영 데이터 연계형 3D 공정 모델</b> (Intelligent Digital Twin) — 실제 SCADA 공정 구성(유입·집수조 S-1101 → 1차 반응·중화 S-1102·1103 → 2차 반응·중화 S-1104·1105 → 응집·침전 S-1106·1107 → 여과시설 C-1401/1402 → 방류수조(재이용수) S-1401, 약품 D-1701~1704, 슬러지 S-1501 → DH-1501)을 입체로 표시하고 IWAP 적재 센서·EWMA/AI 예측·13종 시나리오 이상예지·IES 10종·과거 재생과 연동합니다. <b>실측/업로드 데이터와 AI 예측·시뮬레이션을 구분 표기</b>하며, <b>현재값(태그 최신값)과 누적(기간 집계)을 혼용하지 않습니다</b>.</span></div>';
    h += '<section class="sec"><div class="card tw-card">' +
      '<div class="tw-bar" id="tw-bar">' + barHtml() + '</div>' +
      '<div class="tw-stagewrap">' +
        '<div class="tw-stage" id="tw-stage" data-engine="" data-holo="' + (X.style === 'cad' ? '0' : '1') + '" data-ies="' + esc((IES && IES.id) || 'none') + '">' +
          '<canvas id="tw-canvas" class="tw-canvas"></canvas>' +
          '<div class="tw-labels" id="tw-labels"></div>' +
          '<div class="tw-oshud" id="tw-oshud" aria-hidden="true"></div>' +
          '<div class="tw-badge" id="tw-badge"><b>3D</b><span>초기화 중…</span></div>' +
          '<div class="tw-hint">드래그 회전 · 휠/핀치 확대 · 우클릭/Shift+드래그 이동 · 설비 탭 → 상세 팝업</div>' +
          '<div class="tw-grade" data-testid="iwap-3d-grade" title="현실화 등급 — L1 실측·측량 / L2 사내 도면 / L3 사진·자료 기반 개략 배치 / L4 절차 시각화"><b>L3</b> 사진·자료 기반 개략 배치 모델</div>' +
        '</div>' +
        /* IES HUD는 스테이지 밖(같은 스태킹 컨텍스트)에 두어 설비 상세팝업(tw-hud, z-index:6)보다 위(z-index:8)에 뜨고 버튼이 가려지지 않게 한다 */
        '<div class="tw-ieshud" id="tw-ieshud" aria-live="polite"></div>' +
        '<div class="tw-hud empty" id="tw-hud"></div>' +
      '</div>' +
      '<div class="tw-grade-note" data-testid="iwap-3d-notice">본 화면은 운영정보 이해를 위한 시각화 모델입니다. 별도 표기된 실측 자료가 없는 형상과 배치는 개략 표현이며, 실제 치수·시공 위치·배관 경로를 보증하지 않습니다.</div>' +
      '<div class="tw-legend"><span><i class="n"></i>정상 (청록)</span><span><i class="c"></i>주의 (황색)</span><span><i class="w"></i>경고·위험 · 임계 도달 임박 (적색 점멸)</span><span><i class="u"></i>계측 없음</span></div>' +
      '</div></section>';
    h += _replayCard;
    var _iesPanel = (typeof iesMechPanelHtml === 'function') ? iesMechPanelHtml() : '';
    if (_iesPanel) h += '<section class="sec">' + _iesPanel + '</section>';
    h += '<section class="sec"><div class="card"><div class="ch"><span>공정 설비 상태</span><small>설비를 누르면 3D에서 선택됩니다 · 계측 데이터 연동</small></div><div class="tw-chips" id="tw-chips">' + chipsHtml() + '</div></div></section>';
    h += findingsSummaryHtml();
    return h;
  }

  /* ------------------------------------------------------------ 마운트 · 루프 · 입력 */
  function resize() {
    if (!X.stage) return;
    var w = X.stage.clientWidth, h = X.stage.clientHeight;
    if (!w || !h) return;
    X.W = w; X.H = h;
    X.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    if (X.t3) t3Resize(); else updateFit();
  }
  function resetCam(kind, animate) {
    if (kind === 'reset' || kind == null) kind = 'iso';
    X.proc = null;
    if (X.engine === 'three' && X.t3) {
      t3SetView(kind, animate !== false);
      applyLayers();
      try { if (T3) t3ApplyOpacityAll(T3); } catch (e0) {}
      refreshBar();
      return;
    }
    var narrow = X.W < 620;
    if (kind === 'top') { X.cam.yaw = narrow ? -1.2 : 0.72; X.cam.pitch = 1.30; X.cam.zoom = 1; }
    else if (kind === 'front') { X.cam.yaw = 0; X.cam.pitch = 0.26; X.cam.zoom = 1; }
    else if (kind === 'side') { X.cam.yaw = Math.PI / 2; X.cam.pitch = 0.26; X.cam.zoom = 1; }
    else { X.cam.yaw = narrow ? -1.2 : 0.72; X.cam.pitch = narrow ? 0.56 : 0.54; X.cam.zoom = 1; }
    X.camInit = true;
    X.lastFocus = {type: 'view', key: kind, t: Date.now(), seq: ++X.focusSeq};
    if (X.active) { try { sync(); } catch (e1) {} }
    else updateFit();
    refreshBar();
  }
  /* HMI 1단계 — 4개 관점 시점(전체 조감 · 공정 포커스 · 설비 근접 · 센서 위치) + EWMA 설비 상태 주입 (2026-12-31) */
  function pickEquipTarget() {
    if (X.sel) return X.sel;
    var m = X.model || model(), ew = X.ewma || {}, i;
    for (i = 0; i < m.order.length; i++) if (ew[m.order[i]] === 'over') return m.order[i];
    for (i = 0; i < m.order.length; i++) if (ew[m.order[i]] === 'near') return m.order[i];
    return worstAlarmUnit(m);
  }
  function setEwma(map, info) {
    X.ewma = (map && typeof map === 'object') ? map : {};
    X.ewmaInfo = (info && typeof info === 'object') ? info : {};
    if (X.active) { try { sync(); } catch (e) {} }
  }
  function setHmiView(k) {
    if (k !== 'overall' && k !== 'process' && k !== 'equip' && k !== 'sensor') { X.hmiView = null; try { updatePins(null); } catch (e0) {} try { refreshBar(); } catch (e0b) {} return null; }
    X.hmiView = k; X.proc = null; X.tour = false;
    var ctx = (X.engine === 'three' && X.t3) ? X.t3 : null;
    if (k === 'equip') {
      var tgt = pickEquipTarget();
      if (tgt) { try { select(tgt); } catch (es) {} try { updatePins(null); } catch (e1) {} return tgt; }
      k = 'process'; X.hmiView = 'process';
    }
    if (X.sel) { try { select(null); } catch (es) {} }
    if (ctx) {
      if (k === 'overall') { t3SetView('overview', true); X.lastFocus = {type: 'view', key: 'hmi-overall', t: Date.now(), seq: ++X.focusSeq}; }
      else if (k === 'process') { ctx.view = 'hmi-process'; t3TweenCam({yaw: 0.42, pitch: 0.70, zoom: 0.86, tx: 1.8, ty: 1.6, tz: 2.4}, 0.95); X.lastFocus = {type: 'proc', key: 'hmi-process', t: Date.now(), seq: ++X.focusSeq}; }
      else if (k === 'sensor') { ctx.view = 'hmi-sensor'; t3FocusAt(ctx, 2.0, 1.0, 68, 0.50, 0.66, true); X.lastFocus = {type: 'view', key: 'hmi-sensor', t: Date.now(), seq: ++X.focusSeq}; }
    } else {
      if (k === 'overall') { X.sel = null; resetCam('iso', true); X.hmiView = 'overall'; }
      else {
        X.sel = null; X.cam.yaw = 0.55; X.cam.pitch = 0.60; X.cam.zoom = 1.18; X.cam.tx = 1.5; X.cam.ty = 1.6; X.cam.tz = 2.5; X.camInit = true;
        updateFit(); X.lastFocus = {type: 'proc', key: 'hmi-' + k, t: Date.now(), seq: ++X.focusSeq};
        try { sync(); } catch (e2) {}
      }
    }
    try { updatePins(null); } catch (e3) {}
    try { refreshBar(); } catch (e4) {}
    return X.hmiView;
  }
  /* 공정 선택(전체 공정 / 개별 공정) — 카메라 포커싱 + 투명도 스코프 */
  function setProc(k) {
    X.hmiView = null;
    if (X._pinSig) { try { updatePins(null); } catch (eP) {} }
    if (!k || k === 'overview' || k === 'all') {
      X.proc = null;
      if (X.t3) { T3.view = 'overview'; t3SetView('overview', true); }
      else { resetCam('iso', true); }
      applyState();
      return;
    }
    var p = procDef(k); if (!p) return;
    X.proc = p.key; X.sel = null;
    if (X.t3) {
      t3FocusProc(p.key, true);
    } else {
      var narrow = X.W < 620;
      X.cam.yaw = p.yaw; X.cam.pitch = p.pitch;
      X.cam.zoom = clampN(X.fitDist / Math.max(4, p.span * (narrow ? 1.25 : 1.0)), 1.05, 6.5);
      X.camInit = true; updateFit();
      X.lastFocus = {type: 'proc', key: p.key, t: Date.now(), seq: ++X.focusSeq};
    }
    applyState();
  }
  function setOpacity(v) {
    X.opacity = clampN(Number(v) || 0, 0, 90);
    var lb = document.getElementById('tw-opac-v'); if (lb) lb.textContent = Math.round(X.opacity) + '%';
    var sc = document.getElementById('tw-opac-scope'); if (sc) sc.textContent = procLabelNow();
    if (X.t3) { try { t3ApplyOpacityAll(T3); } catch (e0) {} }
    if (X.active && X.engine !== 'three') { try { sync(); } catch (e1) {} }
  }
  function setLayer(name, on) {
    if (name !== 'pipes' && name !== 'units') return;
    X.layers[name] = (on == null) ? !X.layers[name] : !!on;
    applyLayers();
    if (X.active && X.engine !== 'three') { try { sync(); } catch (e0) {} }
    refreshBar();
  }
  function toggleLayer(name) { setLayer(name, null); }
  function applyLayers() {
    if (T3) {
      if (T3.pipeGroup) T3.pipeGroup.visible = !!X.layers.pipes;
      if (T3.unitGroup) T3.unitGroup.visible = !!X.layers.units;
    }
    var st = document.getElementById('tw-stage');
    if (st) { st.setAttribute('data-lu', X.layers.units ? '1' : '0'); st.setAttribute('data-lp', X.layers.pipes ? '1' : '0'); }
  }
  function applyState() {
    applyLayers();
    if (X.t3) { try { t3ApplyOpacityAll(T3); } catch (e0) {} }
    if (X.active && X.engine !== 'three') { try { sync(); } catch (e1) {} }
    refreshBar(); updateLabelTexts();
  }
  /* 2.5D 씬 필터 — 레이어 ON/OFF · 공정별 투명도 */
  function applySceneFilters(sc) {
    if (!sc) return;
    var m = X.model || {}; var ids = {};
    (m.order || []).forEach(function (id) { ids[id] = 1; });
    var op = clampN((X.opacity || 0) / 100, 0, 0.92);
    var scope = opacityScopeIds();
    sc.faces = sc.faces.filter(function (f) {
      var u = f.uid;
      if (u === 'PIPE') return X.layers.pipes !== false;
      if (u === 'GROUND') return true;
      if (ids[u] && X.layers.units === false) return false;
      return true;
    });
    if (op > 0.005) {
      sc.faces.forEach(function (f) {
        var u = f.uid; if (u === 'PIPE' || u === 'GROUND') return;
        if (!scope || scope.indexOf(u) >= 0) f.a = f.a * (1 - op * 0.82);
      });
    }
    if (X.layers.pipes === false) { sc.flows = []; }
    if (X.layers.units === false) { sc.spinners = []; sc.halos = []; sc.beacons = []; sc.glints = []; sc.bubbles = []; }
  }
  function worstAlarmUnit(m) {
    if (!m) return null;
    var order = {danger: 4, warning: 3, caution: 2, unknown: 1, normal: 0};
    var best = null, bs = 0;
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], u = m.units[id];
      if (u.sev !== 'warning' && u.sev !== 'danger' && u.sev !== 'caution' && !u.etaSoon) continue;
      var s = (order[u.sev] || 0) + (u.findings.length ? 1.5 : 0) + (u.etaSoon ? 0.5 : 0);
      if (s > bs) { bs = s; best = id; }
    }
    return best;
  }
  /* 이상 발생 위치 자동 이동 버튼 */
  function gotoAlarm() {
    if (typeof IES !== 'undefined' && IES && IES.id && IES.id !== 'none' && IES_FOCUS[IES.id]) {
      if (X.t3) { try { t3FocusIes(IES.id, true); } catch (e0) {} }
      var f = IES_FOCUS[IES.id];
      if (f && f.unit && X.t3) { try { select(f.unit); } catch (e0b) {} }
      try { if (typeof toast === 'function') toast('IES 시나리오 위치로 이동 — ' + IES_SCEN[IES.id].label, 'ok'); } catch (e1) {}
      refreshBar();
      return IES.id;
    }
    var m = X.model || model();
    var id = worstAlarmUnit(m);
    if (id) {
      select(id);
      try { if (typeof toast === 'function') toast('이상 발생 위치로 이동 — ' + id + ' (' + (SEV_KO[m.units[id].sev] || m.units[id].sev) + ')', 'ok'); } catch (e2) {}
      return id;
    }
    X.proc = null; X.sel = null;
    if (X.t3) { T3.view = 'overview'; t3SetView('overview', true); } else resetCam('iso', true);
    try { if (typeof toast === 'function') toast('현재 경고·이상 설비가 없습니다 — 전체 공정으로 이동했습니다', ''); } catch (e3) {}
    refreshBar();
    return null;
  }
  function sync() {
    if (!X.active) return;
    var m = model(); X.model = m;
    X.pal = palette();
    if (X.engine === 'three' && X.t3) {
      try { t3Sync(m); } catch (err) { if (window.console && console.warn) console.warn('TW3 sync', err); }
    } else {
      X.scene = buildScene(m, X.pal);
      applySceneFilters(X.scene);
      X.sceneVer++;
      if (X.engine === 'webgl' && X.glr) { try { buildGLMeshes(); } catch (e) { fallbackIso(); return; } }
    }
    ensureLabels(); updateLabelTexts();
    refreshChips();
    if (X.sel || X.eqSel) renderHud(X.sel);
    updateBadge();
    updateHud();
    updateIesHud();
  }
  function frame(now) {
    if (!X.active) return;
    /* 백그라운드 탭·화면 꺼짐: 렌더·라벨 갱신 건너뜀 (CPU/GPU·배터리 절약 — 2026-12-24) */
    if (typeof document !== 'undefined' && document.hidden) { X.last = now; X.raf = requestAnimationFrame(frame); return; }
    var dt = Math.min(0.06, (now - X.last) / 1000 || 0.016); if (!(dt > 0)) dt = 0.016; X.last = now;   /* 첫 rAF 타임스탬프가 performance.now()보다 과거인 경우 음수 dt 보정 */
    X.phase += dt;
    var _isT3 = (X.engine === 'three' && X.t3);
    if (X.autoRot && !X.dragging && !_isT3) X.cam.yaw += dt * 0.16;
    /* 드래그 릴리스 관성(2.5D·2D 엔진) — three 엔진은 t3Frame에서 처리 */
    if (!_isT3 && !X.dragging && (X.vel.yaw || X.vel.pitch)) {
      X.cam.yaw += X.vel.yaw * dt;
      X.cam.pitch = clampN(X.cam.pitch + X.vel.pitch * dt, 0.12, 1.42);
      var _vd = Math.exp(-dt * 4.2);
      X.vel.yaw *= _vd; X.vel.pitch *= _vd;
      if (Math.abs(X.vel.yaw) < 0.02) X.vel.yaw = 0;
      if (Math.abs(X.vel.pitch) < 0.02) X.vel.pitch = 0;
    }
    X.frames++;
    if (now - X.fpsT > 1000) { X.fps = Math.round(X.frames * 1000 / (now - X.fpsT)); X.frames = 0; X.fpsT = now; X.lowFx = (X.t3 && X.t3.forceLow) || (X.fps > 0 && X.fps < 24); updateBadge(); }
    /* Phase 1 — 시점 프리셋 투어(전체→유입→반응→침전→여과→방류→보조 순환, 사용자 조작 시 정지) */
    if (X.tour && !X.dragging) { if (!X.tourT || now > X.tourT) tourNext(now); }
    if (X.engine === 'three' && X.t3) {
      var cb3;
      try { cb3 = t3Frame(dt, now); } catch (err) {
        if (window.console && console.warn) console.warn('TW3 render', err);
        t3Fail(); return;
      }
      var _lbi3 = (X.lowFx || X.fps < 30) ? 60 : 20;
      if (now - X.lastLblT > _lbi3) { updateLabels(cb3); X.lastLblT = now; }
      X.raf = requestAnimationFrame(frame);
      return;
    }
    if (X.lowFx && now - (X.lastDraw || 0) < 30) { X.raf = requestAnimationFrame(frame); return; }
    X.lastDraw = now;
    if (!X.dragging && now - X.fitT > 260) { updateFit(); X.fitT = now; }
    var cb = camBasis();
    try {
      if (X.engine === 'webgl' && X.glr) drawGL(cb); else draw2D(cb);
    } catch (err) {
      if (X.engine === 'webgl') { fallbackIso(); return; }
      if (window.console && console.warn) console.warn('TW render', err);
      X.raf = 0; return;
    }
    var _lbi = (X.lowFx || X.fps < 30) ? 60 : 20;
    if (now - X.lastLblT > _lbi) { updateLabels(cb); X.lastLblT = now; }
    X.raf = requestAnimationFrame(frame);
  }
  function onEv(el, type, fn, opt) { el.addEventListener(type, fn, opt || false); X.ev.push([el, type, fn, opt || false]); }
  /* ---- [2026-12-31] EWMA ! 마커 호버/선택 툴팁: 'EWMA 추세 주의 · 원인 태그명 · 현재값 / z값' 한 줄 ---- */
  function t3EwmaIsEqKey(k) { for (var i = 0; i < T3_EQ.length; i++) if (T3_EQ[i].tag === k) return true; return false; }
  function t3FindEwmaMark(sx, sy) {
    var sc = X.ewScr; if (!sc) return null;
    var best = null, bd = 30 * 30;
    for (var k in sc) {
      var q = sc[k], dx = q[0] - sx, dy = q[1] - sy, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = {key: k, x: q[0], y: q[1], isEq: t3EwmaIsEqKey(k)}; }
    }
    return best;
  }
  function t3EwmaTipText(key) {
    var inf = (X.ewmaInfo && X.ewmaInfo[key]) || null;
    if (inf && inf.tip) return inf.tip;
    var lv = (X.ewma && X.ewma[key]) || '';
    if (lv !== 'over' && lv !== 'near') return '';
    return 'EWMA 추세 ' + (lv === 'over' ? '관리한계 초과' : '주의') + ' · 원인 ' + key;
  }
  function t3EwmaTipEl() {
    var st = X.stage; if (!st) return null;
    var el = document.getElementById('tw-ewtip');
    if (!el) { el = document.createElement('div'); el.id = 'tw-ewtip'; el.className = 'tw-ewtip'; el.setAttribute('role', 'tooltip'); st.appendChild(el); }
    return el;
  }
  function t3EwmaTipShow(m, pin) {
    var el = t3EwmaTipEl(); if (!el || !m) return;
    var txt = t3EwmaTipText(m.key); if (!txt) { t3EwmaTipHide(false); return; }
    if (el.textContent !== txt) el.textContent = txt;
    el.setAttribute('data-key', m.key);
    var st = X.stage, w = (st && st.clientWidth) || 500;
    var lx = Math.max(6, Math.min(w - 300, m.x + 16)), ly = Math.max(6, m.y - 36);
    el.style.left = lx + 'px'; el.style.top = ly + 'px';
    el.className = 'tw-ewtip on' + (pin ? ' pin' : '');
    if (pin) { if (X.ewTipT) clearTimeout(X.ewTipT); X.ewTipT = setTimeout(function () { try { var e2 = document.getElementById('tw-ewtip'); if (e2 && e2.classList.contains('pin')) e2.className = 'tw-ewtip'; } catch (e) {} }, 6000); }
  }
  function t3EwmaTipHide(pinOnly) {
    var el = document.getElementById('tw-ewtip'); if (!el) return;
    if (pinOnly && el.classList.contains('pin')) return;
    el.className = 'tw-ewtip';
  }
  function bindInput() {
    var st = X.stage;
    /* EWMA ! 마커/라벨 호버 → 툴팁 (three 엔진) */
    onEv(st, 'pointermove', function (e) {
      if (!(X.engine === 'three' && X.t3)) return;
      var rc = st.getBoundingClientRect(), sx = e.clientX - rc.left, sy = e.clientY - rc.top;
      /* [2027-01-02 P2-1] EWMA ! 마커를 DOM 라벨 hit보다 먼저 검사 — D-1702 마커가 D-1701 라벨 박스와 겹쳐 있어도 정확히 D-1702 툴팁 표시 */
      if (e.pointerType !== 'touch') {
        var mm = t3FindEwmaMark(sx, sy);
        if (mm) { t3EwmaTipShow(mm, false); try { st.style.cursor = 'help'; } catch (eC) {} return; }
      }
      var lb = e.target && e.target.closest ? e.target.closest('[data-tw-lbl]') : null;
      if (lb) {
        var lid = lb.getAttribute('data-tw-lbl');
        if (X.ewma && (X.ewma[lid] === 'over' || X.ewma[lid] === 'near') && X.ewScr && X.ewScr[lid]) { t3EwmaTipShow({key: lid, x: X.ewScr[lid][0], y: X.ewScr[lid][1], isEq: false}, false); return; }
      }
      if (e.pointerType === 'touch') return;
      t3EwmaTipHide(true); try { st.style.cursor = ''; } catch (eC2) {}
    });
    onEv(st, 'pointerleave', function () { t3EwmaTipHide(true); });

    function centroid() {
      var ids = Object.keys(X.ptrs), sx = 0, sy2 = 0;
      for (var i = 0; i < ids.length; i++) { sx += X.ptrs[ids[i]].x; sy2 += X.ptrs[ids[i]].y; }
      return {x: sx / ids.length, y: sy2 / ids.length};
    }
    onEv(st, 'contextmenu', function (e) { e.preventDefault(); });
    onEv(st, 'pointerdown', function (e) {
      if (X.cine) return;
      if (e.target && e.target.closest && e.target.closest('[data-act]')) {
        /* [2026-12-31] 설비 라벨이 EWMA ! 마커와 겹쳐 있어도 마커 탭은 마커로 처리한다 */
        var _lbt = e.target.closest('[data-tw-lbl]');
        if (_lbt && X.engine === 'three' && X.t3) {
          var _rcL = st.getBoundingClientRect();
          if (t3FindEwmaMark(e.clientX - _rcL.left, e.clientY - _rcL.top)) { /* fall through → tap */ }
          else return;
        } else return;
      }
      if (X.tour) stopTour();
      try { st.setPointerCapture(e.pointerId); } catch (er) {}
      t3KillCamTween();
      X.vel.yaw = 0; X.vel.pitch = 0; X.ptrT = 0;
      X.ptrs[e.pointerId] = {x: e.clientX, y: e.clientY};
      var ids = Object.keys(X.ptrs);
      X.panning = (e.button === 2 || e.shiftKey);
      if (ids.length === 1) {
        X.dragging = true; X.tap = {x: e.clientX, y: e.clientY, t: Date.now(), moved: false, id: e.pointerId};
      } else if (ids.length === 2) {
        var a = X.ptrs[ids[0]], b = X.ptrs[ids[1]];
        X.pinch0 = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)) || 1;
        X.pinchC = centroid();
        if (X.tap) X.tap.moved = true;
      }
    });
    onEv(st, 'pointermove', function (e) {
      var p = X.ptrs[e.pointerId]; if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      var ids = Object.keys(X.ptrs);
      if (ids.length >= 2) {
        var a = X.ptrs[ids[0]], b = X.ptrs[ids[1]];
        var d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)) || 1;
        if (X.pinch0 > 0) X.cam.zoom = clampN(X.cam.zoom * (d / X.pinch0), 0.4, 8.0);
        X.pinch0 = d;
        if (X.pinchC && X.t3) { var c2 = centroid(); t3Pan(c2.x - X.pinchC.x, c2.y - X.pinchC.y); X.pinchC = c2; }
        return;
      }
      if (X.tap) {
        if (Math.abs(e.clientX - X.tap.x) + Math.abs(e.clientY - X.tap.y) > 7) X.tap.moved = true;
      }
      if (X.dragging) {
        if (X.panning) { if (X.t3) t3Pan(dx, dy); return; }
        var dyaw = -dx * 0.0085, dpitch = dy * 0.0055;
        X.cam.yaw += dyaw;
        X.cam.pitch = clampN(X.cam.pitch + dpitch, 0.12, 1.42);
        /* 3D(three) — 드래그는 즉시 1:1 추적(지연감 제거) + 릴리스 관성용 각속도 기록 */
        if (X.t3 && X.t3.camCur) {
          X.t3.camCur.yaw += dyaw; X.t3.camCur.pitch = clampN(X.t3.camCur.pitch + dpitch, 0.12, 1.42);
        }
        var _tn = (window.performance && performance.now) ? performance.now() : Date.now();
        var _mdt = X.ptrT ? Math.min(0.05, Math.max(0.008, (_tn - X.ptrT) / 1000)) : 0.016;
        X.ptrT = _tn;
        X.vel.yaw = X.vel.yaw * 0.45 + clampN(dyaw / _mdt, -7, 7) * 0.55;
        X.vel.pitch = X.vel.pitch * 0.45 + clampN(dpitch / _mdt, -4, 4) * 0.55;
      }
    });
    function up(e) {
      var wasTap = X.tap && X.tap.id === e.pointerId;
      delete X.ptrs[e.pointerId];
      var ids = Object.keys(X.ptrs);
      if (ids.length === 0) {
        var wasPan = X.panning;
        X.dragging = false; X.panning = false;
        var _tn2 = (window.performance && performance.now) ? performance.now() : Date.now();
        if (wasPan || !X.ptrT || (_tn2 - X.ptrT) > 110) { X.vel.yaw = 0; X.vel.pitch = 0; }
        else { X.vel.yaw = clampN(X.vel.yaw, -4.5, 4.5); X.vel.pitch = clampN(X.vel.pitch, -2.5, 2.5); }
        X.ptrT = 0;
      }
      X.pinch0 = 0; X.pinchC = null;
      if (wasTap) {
        var move = X.tap.moved, dt = Date.now() - X.tap.t;
        X.tap = null;
        if (!move && dt < 500) {
          var rc = st.getBoundingClientRect(), _tsx = e.clientX - rc.left, _tsy = e.clientY - rc.top;
          var _ewm = (X.engine === 'three' && X.t3) ? t3FindEwmaMark(_tsx, _tsy) : null;
          if (_ewm) {
            /* EWMA ! 마커 선택 → 툴팁 고정 + 해당 설비(유닛/개별 호기) 인스펙터 */
            t3EwmaTipShow(_ewm, true);
            if (_ewm.isEq) selectEquip(_ewm.key); else select(_ewm.key);
          } else {
            var id = pick(_tsx, _tsy);
            if (id && String(id).indexOf('#EQ#') === 0) selectEquip(String(id).slice(4));
            else if (id) select(id); else select(null);
            t3EwmaTipHide(false);
          }
        }
        X.fitT = 0;
      }
    }
    onEv(st, 'pointerup', up);
    onEv(st, 'pointercancel', up);
    onEv(st, 'wheel', function (e) {
      if (X.cine) return;
      e.preventDefault();
      X.cam.zoom = clampN(X.cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.4, 8.0);
    }, {passive: false});
    onEv(st, 'mousedown', function (e) { if (X.cine) return; if (e.detail === 2) resetCam('iso'); });
  }
  function inPoly(px, py, xs, ys, n) {
    var inside = false;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var xi = xs[i], yi = ys[i], xj = xs[j], yj = ys[j];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function pick(sx, sy) {
    if (!X.model) return null;
    if (X.engine === 'three' && X.t3) { try { return t3Pick(sx, sy); } catch (e) { return null; } }
    var cb = camBasis(), m = X.model, best = null, bestD = 1e9, p = cb.proj;
    var bx = [], by = [];
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], d = m.units[id].def, x0, x1, z0, z1, poly = [];
      if (d.kind === 'clarifier' || d.kind === 'chem') {
        x0 = d.x - d.r; x1 = d.x + d.r; z0 = d.z - d.r; z1 = d.z + d.r;
        var seg = d.kind === 'clarifier' ? 18 : 12;
        for (var s2 = 0; s2 < seg; s2++) { var a = s2 / seg * Math.PI * 2; poly.push([d.x + d.r * Math.cos(a), d.h + 0.01, d.z + d.r * Math.sin(a)]); }
      } else {
        x0 = d.x - d.w / 2; x1 = d.x + d.w / 2; z0 = d.z - d.d / 2; z1 = d.z + d.d / 2;
        poly = [[x0, d.h + 0.01, z0], [x1, d.h + 0.01, z0], [x1, d.h + 0.01, z1], [x0, d.h + 0.01, z1]];
      }
      // 1) 상면(지붕) 다각형 정밀 판정
      bx.length = 0; by.length = 0;
      var okP = true;
      for (var k = 0; k < poly.length; k++) {
        var q = p(poly[k][0], poly[k][1], poly[k][2]);
        if (q[2] < 0.5) { okP = false; break; }
        bx.push(q[0]); by.push(q[1]);
      }
      if (okP && inPoly(sx, sy, bx, by, poly.length)) {
        var qc = p(d.x, d.h, d.z), dd = qc[2] - 0.2;
        if (dd < bestD) { bestD = dd; best = id; }
      }
      // 2) 폴백: 8개 꼭짓점 바운딩 박스
      var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, ok = false;
      var cs = [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [x0, d.h, z0], [x1, d.h, z0], [x1, d.h, z1], [x0, d.h, z1]];
      for (var k2 = 0; k2 < 8; k2++) {
        var q7 = p(cs[k2][0], cs[k2][1], cs[k2][2]);
        if (q7[2] < 0.5) continue;
        ok = true;
        if (q7[0] < minx) minx = q7[0]; if (q7[0] > maxx) maxx = q7[0];
        if (q7[1] < miny) miny = q7[1]; if (q7[1] > maxy) maxy = q7[1];
      }
      if (!ok) continue;
      var pad = 3;
      if (sx >= minx - pad && sx <= maxx + pad && sy >= miny - pad && sy <= maxy + pad) {
        var q8 = p(d.x, d.h * 0.5, d.z);
        if (q8[2] + 2 < bestD) { bestD = q8[2] + 2; best = id; }
      }
    }
    return best;
  }

  function unmount() {
    if (X.t3) { try { t3Dispose(); } catch (e) {} X.t3 = null; if (X.engine === 'three') X.engine = 'iso'; }
    if (X.raf) { cancelAnimationFrame(X.raf); X.raf = 0; }
    if (X.hudTid) { clearInterval(X.hudTid); X.hudTid = 0; }
    for (var i = 0; i < X.ev.length; i++) { try { X.ev[i][0].removeEventListener(X.ev[i][1], X.ev[i][2], X.ev[i][3]); } catch (e) {} }
    X.ev = [];
    if (X.ro) { try { X.ro.disconnect(); } catch (e) {} X.ro = null; }
    if (X.glr) {
      try {
        (X.glr.groups || []).forEach(function (g) { if (g.buf) X.glr.gl.deleteBuffer(g.buf); });
        (X.glr.tgroups || []).forEach(function (g) { if (g.buf) X.glr.gl.deleteBuffer(g.buf); });
        var lose = X.glr.gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      } catch (e) {}
      X.glr = null;
    }
    X.active = false; X.ctx2d = null; X.stage = null; X.canvas = null; X.ptrs = {}; X.dragging = false; X.tap = null; X.lblEls = {};
    X.c2d = null;
  }
  function fallbackIso() {
    X.pref = 'iso';
    try { refreshBar(); } catch (e) {}
    mount(true);
  }
  /* [P1 2026-12-30] 3D 스택 지연 로드 — index.html 에서 three/gsap/GLTFLoader/models 스크립트 태그를 제거하고
     첫 3D 마운트 때 순서대로 불러온다(초기 전송량 절감 · 로컬 번들만 사용 · 외부 CDN 0) */
  var T3_VENDOR = ['vendor/three.min.js', 'vendor/gsap.min.js', 'vendor/gltfloader.bundle.js', 'models/iwap_models.js',
    /* [2027-01-02] Meshy 실사 GLB(무손실 슬림 base64) — High 3D 첫 진입 시에만 로드 */
    'models/meshy_blower.js', 'models/meshy_pump.js', 'models/meshy_gearmotor.js'];
  var T3_VENDOR_LOADING = false, T3_VENDOR_FAILED = false;
  function t3VendorReady() { return !!(window.THREE && window.GLTFLoader && window.T3_GLB_B64); }
  function t3LoadVendor(done) {
    if (t3VendorReady() || T3_VENDOR_FAILED) { done(); return; }
    if (T3_VENDOR_LOADING) { T3_VENDOR_CBS.push(done); return; }
    T3_VENDOR_LOADING = true; T3_VENDOR_CBS.push(done);
    var i = 0;
    function finish() {
      T3_VENDOR_LOADING = false;
      if (!t3VendorReady()) T3_VENDOR_FAILED = true;
      var cbs = T3_VENDOR_CBS; T3_VENDOR_CBS = [];
      for (var k = 0; k < cbs.length; k++) { try { cbs[k](); } catch (e) {} }
    }
    function next() {
      if (i >= T3_VENDOR.length) { finish(); return; }
      var src = T3_VENDOR[i++];
      var sc = document.createElement('script');
      sc.src = src; sc.async = false;
      sc.setAttribute('data-tw-vendor', src);
      sc.onload = function () { next(); };
      sc.onerror = function () { try { if (window.console && console.warn) console.warn('TW3 vendor load fail: ' + src); } catch (e) {} next(); };
      document.head.appendChild(sc);
    }
    next();
  }
  var T3_VENDOR_CBS = [];
  function mount(silent) {
    var stage = document.getElementById('tw-stage'); if (!stage) return;
    /* 3D 스택 미로드 → (WebGL 가능한 기기에서만) 지연 로드 후 다시 마운트 */
    if (X.pref !== 'iso' && !X.t3Blocked && !t3VendorReady() && !T3_VENDOR_FAILED) {
      var _canGL = false; try { _canGL = probeWebGL(); } catch (eG) { _canGL = false; }
      if (_canGL) {
        try { var _bd = document.getElementById('tw-badge'); if (_bd) _bd.innerHTML = '<b>3D</b><span>3D 엔진 불러오는 중…</span>'; } catch (eB) {}
        t3LoadVendor(function () { try { if (document.getElementById('tw-stage')) mount(silent); } catch (eR) {} });
        return;
      }
    }
    unmount();
    X.stage = stage;
    var oldCv = document.getElementById('tw-canvas');
    var fresh = document.createElement('canvas');
    fresh.id = 'tw-canvas'; fresh.className = 'tw-canvas';
    if (oldCv && oldCv.parentNode) oldCv.parentNode.replaceChild(fresh, oldCv);
    X.canvas = fresh;
    resize();
    var useGL = false;
    X.engine = 'iso';
    if (X.pref !== 'iso' && !X.t3Blocked && window.THREE && window.GLTFLoader) {
      try { if (probeWebGL() && t3Mount(fresh)) X.engine = 'three'; } catch (e) { try { t3Dispose(); } catch (e2) {} X.t3 = null; if (window.console && console.warn) console.warn('TW3 init', e); }
    }
    if (X.engine !== 'three' && X.pref !== 'iso') {
      if (probeWebGL()) { X.glr = initGL(X.canvas); useGL = !!X.glr; }
      /* WebGL 자체를 못 쓰는 기기 → 기본 'auto' 흔적을 지우고 2.5D 등각으로 자동 폴백(버튼 활성 상태 일치) */
      if (!useGL) { X.pref = 'iso'; try { refreshBar(); } catch (e0) {} }
    }
    if (useGL && X.glr) {
      var glLost = function (ev) {
        try { ev.preventDefault(); } catch (e) {}
        setTimeout(function () {
          if (!X.active) return;
          X.pref = 'iso'; X.t3Blocked = true;
          try { mount(true); } catch (e2) {}
          if (typeof toast === 'function') { try { toast('WebGL 컨텍스트가 손실되어 2D 등각 엔진으로 자동 복구했습니다', 'err'); } catch (e3) {} }
        }, 40);
      };
      try { fresh.addEventListener('webglcontextlost', glLost, false); X.ev.push([fresh, 'webglcontextlost', glLost, false]); } catch (e) {}
    }
    if (X.engine === 'three') { X.ctx2d = null; }
    else if (useGL) { X.engine = 'webgl'; X.ctx2d = null; }
    else { X.engine = 'iso'; X.glr = null; X.ctx2d = X.canvas.getContext('2d'); }
    if (!X.ctx2d && X.engine !== 'three' && !X.glr) { X.engine = 'iso'; X.ctx2d = X.canvas.getContext('2d'); }
    X.active = true;
    try { if (window.Mini3D) { if (X.engine === 'three') { Mini3D.activateScene('iwap-twin3d'); Mini3D.clearFallback(); } else Mini3D.activateScene('iwap-iso25d'); } } catch (eM) {}
    applyStageAttrs();
    if (!X.camInit) resetCam('iso', false); else if (X.engine !== 'three') updateFit();
    bindInput();
    if (window.ResizeObserver) {
      X.ro = new ResizeObserver(function () { if (!X.active) return; var w = X.stage ? X.stage.clientWidth : 0, h = X.stage ? X.stage.clientHeight : 0; if (w !== X.W || h !== X.H) { resize(); } });
      try { X.ro.observe(stage); } catch (e) {}
    }
    onEv(window, 'resize', function () { if (X.active) resize(); });
    applyLayers();
    sync();
    X.last = performance.now(); X.fpsT = X.last; X.frames = 0; X.lastLblT = 0;
    if (X.raf) cancelAnimationFrame(X.raf);
    X.raf = requestAnimationFrame(frame);
    if (X.hudTid) clearInterval(X.hudTid);
    X.hudTid = setInterval(function () { if (X.active) updateIesHud(); }, 500);
    if (!silent && X.sel) renderHud(X.sel);
  }
  function select(id) {
    if (id && (!X.model || !X.model.units[id])) return;
    X.eqSel = null;
    X.sel = id;
    if (id) { X.lastFocus = {type: 'unit', id: id, target: id, t: Date.now(), seq: ++X.focusSeq}; }
    if (X.t3 && X.engine === 'three') {
      try { t3Sync(X.model); } catch (e) {}
      if (id) { try { t3FocusUnit(id, true); } catch (e2) {} }
      try { t3ApplyOpacityAll(T3); } catch (e3) {}
    } else if (X.active && X.engine !== 'three') {
      try { sync(); } catch (e4) {}
    }
    if (X.model) updateLabelTexts();
    refreshChips();
    renderHud(id);
    refreshBar();
    try { window.dispatchEvent(new CustomEvent('iwap-tw-select', {detail: {id: id, eq: null}})); } catch (eSel) {}
  }
  function onLiveTick() { if (X.active) sync(); }
  function refreshBar() { var b = document.getElementById('tw-bar'); if (b) b.innerHTML = barHtml(); }
  function state() {
    var m = X.model || model(), out = {engine: X.engine, active: X.active, sel: X.sel, eqSel: X.eqSel || null, eqLive: X.eqLive || null, fps: X.fps, autoRot: X.autoRot, heat: !!X.heatmap,
      tour: !!X.tour, quality: (window.Mini3D && Mini3D.getMetrics ? Mini3D.getMetrics().quality : null), qualityMode: (window.Mini3D && Mini3D.getMetrics ? Mini3D.getMetrics().qualityMode : null),
      style: X.style, hudOn: X.hudOn, ies: (IES && IES.id) || 'none', iesT0: (IES && IES.t0) || 0,
      view: (X.t3 && T3) ? T3.view : (X.proc || 'overview'), three: !!(X.t3 && T3), pref: X.pref,
      proc: X.proc || null, opacity: Math.round(X.opacity || 0), layers: {units: !!X.layers.units, pipes: !!X.layers.pipes},
      focus: X.lastFocus ? {type: X.lastFocus.type, key: X.lastFocus.key || null, id: X.lastFocus.id || null, target: X.lastFocus.target || null, seq: X.lastFocus.seq || 0} : null,
      cam: {yaw: +X.cam.yaw.toFixed(3), pitch: +X.cam.pitch.toFixed(3), zoom: +X.cam.zoom.toFixed(3), tx: +X.cam.tx.toFixed(2), ty: +X.cam.ty.toFixed(2), tz: +X.cam.tz.toFixed(2), fit: +X.fitDist.toFixed(1)},
      hmiView: X.hmiView || null, ewma: X.ewma || {}, ewmaInfo: X.ewmaInfo || {}, ewScr: X.ewScr || {}, pins: (X.hmiView === 'sensor' && X.pinEls) ? Object.keys(X.pinEls).length : 0,
      W: X.W, H: X.H, dpr: X.dpr, vel: {yaw: +(X.vel.yaw || 0).toFixed(3), pitch: +(X.vel.pitch || 0).toFixed(3)}, sev: {}, blink: [], tags: {}};
    if (X.t3 && T3) {
      try {
        out.t3 = {pipeVisible: T3.pipeGroup ? !!T3.pipeGroup.visible : null, unitVisible: T3.unitGroup ? !!T3.unitGroup.visible : null,
          pipeMeshes: T3.pipeGroup ? T3.pipeGroup.children.length : 0, geom: T3.renderer.info.memory.geometries, tex: T3.renderer.info.memory.textures,
          calls: T3.renderer.info.render.calls, tris: T3.renderer.info.render.triangles,
          shadow: !!(T3.renderer.shadowMap && T3.renderer.shadowMap.enabled),
          dpr3: +((T3.dpr || 0).toFixed(2)), lowFx: !!T3.lowFx, softGL: !!T3.softGL, env: !!T3.envTex, fx: !!(T3.fx && T3.fx.grp), fxVis: !!(T3.fx && T3.fx.grp && T3.fx.grp.visible), lowLod: !!T3.lowLod, preset: X.preset, heat: !!X.heatmap,
          envOn: !!(T3.scene && T3.scene.environment)};
        var su = X.sel || (X.proc && procDef(X.proc) ? procDef(X.proc).units[0] : T3.order[0]);
        var um = su ? T3.units[su] : null;
        if (um) {
          var _sc = opacityScopeIds(), _inSc = (!_sc || _sc.indexOf(su) >= 0);
          var _oo = _inSc ? clampN((X.opacity || 0) / 100, 0, 0.92) : 0;
          out.t3.opacityMat = +(1 - _oo * 0.88).toFixed(2);
          out.t3.opacityTransparent = !!(T3.twMats && T3.twMats.concrete && T3.twMats.concrete.transparent);
          out.t3.opacityUnit = su;
        }
        out.t3.beams = t3BeamState(T3); out.t3.lowFx = !!T3.lowFx;
        out.t3.ewma = {};
        for (var ei = 0; ei < T3.order.length; ei++) { var eu = T3.units[T3.order[ei]]; if (eu && eu.ewmaLv) out.t3.ewma[T3.order[ei]] = {lv: eu.ewmaLv, ring: !!(eu.ewmaRing && eu.ewmaRing.visible), mark: !!(eu.ewmaMark && eu.ewmaMark.visible), px: (X.ewScr && X.ewScr[T3.order[ei]]) ? [Math.round(X.ewScr[T3.order[ei]][0]), Math.round(X.ewScr[T3.order[ei]][1])] : null}; }
        out.t3.eqEwma = {}; out.t3.ewmaPos = {}; out.t3.eqEwmaPos = {};
        if (T3.eqEwma) for (var ekE in T3.eqEwma) { var erE = T3.eqEwma[ekE]; out.t3.eqEwma[ekE] = {visible: !!(erE.spr && erE.spr.visible), px: (X.ewScr && X.ewScr[ekE]) ? [Math.round(X.ewScr[ekE][0]), Math.round(X.ewScr[ekE][1])] : null}; }
        for (var eiP = 0; eiP < T3.order.length; eiP++) { var idP = T3.order[eiP]; if (X.ewma && (X.ewma[idP] === 'over' || X.ewma[idP] === 'near')) { var dP = T3.units[idP].def; out.t3.ewmaPos[idP] = {x: dP.x, y: +(dP.h + 2.2).toFixed(2), z: dP.z}; } }
        if (T3.eqDefs) for (var ekP in T3.eqDefs) { if (X.ewma && (X.ewma[ekP] === 'over' || X.ewma[ekP] === 'near')) { var _mpp = t3EqMarkPos(T3.eqDefs[ekP]); out.t3.eqEwmaPos[ekP] = {x: _mpp[0], y: _mpp[1], z: _mpp[2]}; } }
      } catch (e0) {}
    }
    for (var i = 0; i < m.order.length; i++) {
      var id = m.order[i], u = m.units[id];
      out.sev[id] = u.sev;
      if (u.blink) out.blink.push(id);
      out.tags[id] = u.direct.concat(u.indirect);
    }
    return out;
  }

  function setPref(p) {
    if (p !== 'iso' && !probeWebGL()) {
      p = 'iso';
      if (typeof toast === 'function') toast('이 기기에서는 WebGL을 사용할 수 없어 2.5D 등각 엔진으로 표시합니다', 'err');
    }
    X.pref = p;
    X.t3Blocked = false;
    refreshBar();
    if (X.active) mount(false);
  }
  function zoom(k) { X.cam.zoom = clampN(X.cam.zoom * k, 0.4, 8.0); }
  function toggleRot() { X.autoRot = !X.autoRot; }
  /* Phase 1 — 시점 프리셋 투어 */
  function tourNext(now) {
    X.tourIdx = (X.tourIdx + 1) % T3_VIEW_LIST.length;
    var k = T3_VIEW_LIST[X.tourIdx][0];
    try {
      if (X.engine === 'three' && X.t3) { if (k === 'overview') t3SetView('overview', true); else t3FocusProc(k, true); }
      else { if (k === 'overview') setProc('overview'); else setProc(k); }
    } catch (e) {}
    X.tourT = now + 3200;
    try { if (window.SuviolAudio) SuviolAudio.play('transition'); } catch (e2) {}
    try { refreshBar(); } catch (e3) {}
  }
  function toggleTour() {
    X.tour = !X.tour; X.tourT = 0; X.tourIdx = -1;
    try { refreshBar(); } catch (e) {}
    try { if (window.SuviolAudio) SuviolAudio.play(X.tour ? 'confirm' : 'cancel'); } catch (e2) {}
    return X.tour;
  }
  function stopTour() {
    if (!X.tour) return;
    X.tour = false; X.tourT = 0;
    try { refreshBar(); } catch (e) {}
  }

  /* QA·디버그용: 현재 3D 강조 상태(이상 설비·연결 배관·확산 링) */
  function alertState() {
    var ctx = (X.engine === 'three' && X.t3) ? X.t3 : null; if (!ctx) return null;
    var u = {}, ids = Object.keys(ctx.units);
    for (var k = 0; k < ids.length; k++) { var un = ctx.units[ids[k]]; if (un && un.alarmLv) u[ids[k]] = un.alarmLv; }
    var fls = [];
    for (var i = 0; i < ctx.flows.length; i++) {
      var fl = ctx.flows[i];
      if (fl.alert) fls.push({kind: fl.kind, alert: fl.alert, links: (fl.links || []).slice(), speed: +fl.speed.toFixed(2), aura: !!(fl.aura && fl.aura.visible), opacity: fl.mat ? +fl.mat.opacity.toFixed(2) : null});
    }
    var wave = ids.filter(function (k) { return ctx.units[k] && ctx.units[k].waveRing && ctx.units[k].waveRing.visible; });
    var halo = ids.filter(function (k) { return ctx.units[k] && ctx.units[k].halo && ctx.units[k].halo.visible; });
    var ewma = ids.filter(function (k) { return ctx.units[k] && ctx.units[k].ewmaLv; });
    return {units: u, flows: fls, wave: wave, halo: halo, ewma: ewma, flowTotal: ctx.flows.length};
  }


  /* ══════════════════════════════════════════════════════════════════════════
     [2027-01-01 v2] IWAP CINEMATIC 3D INTRO — 실제 Three.js 씬·카메라를 직접 구동하는
     9.3초 실시간 카메라 시퀀스 (Catmull-Rom 곡선 경로 + 단조 3차 에르미트 감속).
       Act 1 (0.00–1.75s) 물의 흐름 — 유입·집수조(S-1101) 배관 라인 저고도 스윕
       Act 2 (1.75–3.30s) 공정 네트워크 — 상승·회전 조망
       Act 3 (3.30–4.80s) 설비 클로즈업 — 송풍기 BL-1601A
       Act 4 (4.40–8.50s) IWAP 워드마크 — 페이드인 0.9s(4.40→5.30) → opacity 1 로고 3.2s 풀 스테이(5.30→8.50, 미세 오빗+줌아웃 호흡)
       Act 4.5 (8.20–8.50s) 안착 직전 0.3초 미세 감속 숨 고르기
       Act 5 (8.50–9.40s) 페이드아웃/도킹 0.6s(8.50→9.10) → 기본 관제 카메라(overview)에 정확히 안착(9.40)
     · [v5] 인트로 동안만 딥 틸 림라이트(정면-좌하단 0x2dd4bf · 후면-우상단 0x6ee7b7) 가산 — 종료·스킵 시 즉시 scene.remove+dispose
     · 파이프 펄스 1그룹(Points)은 종료·스킵 시 즉시 scene.remove + dispose (상시 rAF 없음 · t3Frame 에서 구동)
     · 카메라는 월드 좌표(eye/target) 직접 제어 — 스테이지 크기·fitDist 가 바뀌어도 카메라 위치가 튀지 않는다
     ========================================================================== */
  var CINE_DUR = 9.55;
  function cineDefaultOrbit() {
    var narrow = X.W < 620;
    return {yaw: narrow ? -1.2 : 0.72, pitch: 0.54, zoom: narrow ? 0.82 : 1, tx: X.base.tx, ty: X.base.ty, tz: X.base.tz};
  }
  /* 시간(t) → 스플라인 파라미터 u(0..1) — 단조 3차 에르미트(Fritsch-Carlson): 시작·종료 속도 0, 구간별 가속·감속의 연속 */
  function cineHermite(ts, t) {
    var n = ts.length; if (t <= ts[0]) return 0; if (t >= ts[n - 1]) return 1;
    var d = [], m = [], k;
    for (k = 0; k < n - 1; k++) d[k] = (1 / (n - 1)) / (ts[k + 1] - ts[k]);
    m[0] = 0; m[n - 1] = 0;
    for (k = 1; k < n - 1; k++) {
      if (d[k - 1] * d[k] <= 0) { m[k] = 0; continue; }
      var h0 = ts[k] - ts[k - 1], h1 = ts[k + 1] - ts[k];
      var w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
    }
    var s = 0; for (s = 0; s < n - 2; s++) if (t <= ts[s + 1]) break;
    var h = ts[s + 1] - ts[s], x = (t - ts[s]) / h;
    var x2 = x * x, x3 = x2 * x;
    var h00 = 2 * x3 - 3 * x2 + 1, h10 = x3 - 2 * x2 + x, h01 = -2 * x3 + 3 * x2, h11 = x3 - x2;
    var y0 = s / (n - 1), y1 = (s + 1) / (n - 1);
    return h00 * y0 + h10 * h * m[s] + h01 * y1 + h11 * h * m[s + 1];
  }
  /* 카메라 키프레임 — 대상(x,y,z)·yaw·pitch·거리. df=기본 관제 거리(D/zoomDefault) 배수, dist=절대 월드 거리
     좌표는 실제 설비 배치(INLET -25.2 · S-1101 -19.4 · S-1104 -3.6 · BL-1601A -8.15,-6.35 · S-1401 24.4) 기준 */
  function cineKeys(narrow) {
    var K;
    if (narrow) {
      /* 모바일 390px(세로 좁은 화각) 전용 — 서쪽 저고도 스윕 → 상승 → 북측에서 BL-1601A 클로즈업 → 서쪽 기본 관제 시점 안착 */
      K = [
        {t: 0.00, tx: -26.4, ty: 1.25, tz: 0.0, yaw: -1.05, pitch: 0.17, dist: 26.8},
        {t: 0.85, tx: -20.6, ty: 1.35, tz: 0.0, yaw: -1.18, pitch: 0.19, dist: 29.5},
        {t: 1.75, tx: -14.2, ty: 1.40, tz: 0.2, yaw: -1.02, pitch: 0.27, dist: 42.0},
        {t: 2.50, tx: -4.5, ty: 1.20, tz: 0.6, yaw: -0.80, pitch: 0.44, df: 0.70},
        {t: 3.30, tx: -2.5, ty: 1.25, tz: -1.5, yaw: -1.28, pitch: 0.50, df: 0.56},
        {t: 3.95, tx: -5.5, ty: 1.30, tz: -4.2, yaw: -1.78, pitch: 0.40, dist: 34.0},
        {t: 4.60, tx: -6.95, ty: 1.15, tz: -6.6, yaw: -1.90, pitch: 0.28, dist: 15.5},
        {t: 4.92, tx: -4.3, ty: 1.25, tz: -3.2, yaw: -1.84, pitch: 0.44, dist: 30.0},
        {t: 5.45, tx: -0.50, ty: 1.21, tz: 0.10, yaw: -1.50, pitch: 0.50, df: 0.95},
        {t: 6.45, tx: 0.55, ty: 1.19, tz: 0.40, yaw: -1.41, pitch: 0.522, df: 0.985},
        {t: 7.50, tx: 1.05, ty: 1.18, tz: 0.50, yaw: -1.37, pitch: 0.53, df: 0.96},
        {t: 8.35, tx: 1.196, ty: 1.18, tz: 0.50, yaw: -1.351, pitch: 0.533, df: 0.9365},
        {t: 8.65, tx: 1.20, ty: 1.18, tz: 0.50, yaw: -1.35, pitch: 0.533, df: 0.93},
        {t: 9.25, tx: 2.00, ty: 1.15, tz: 0.64, yaw: -1.24, pitch: 0.537, df: 0.985},
        {t: 9.55, tx: 2.40, ty: 1.15, tz: 0.70, yaw: -1.20, pitch: 0.54, df: 1.00}
      ];
      return K;
    }
    /* PC — 유입·집수조(S-1101) 저고도 스윕 → 상승·회전 조망 → 송풍기 BL-1601A 클로즈업 → 관제 기본 시점 안착 */
    K = [
      {t: 0.00, tx: -26.4, ty: 1.25, tz: 0.0, yaw: -1.04, pitch: 0.17, dist: 12.2},
      {t: 0.85, tx: -20.6, ty: 1.35, tz: 0.0, yaw: -1.18, pitch: 0.19, dist: 13.4},
      {t: 1.75, tx: -14.2, ty: 1.40, tz: 0.2, yaw: -0.95, pitch: 0.26, dist: 20.0},
      {t: 2.50, tx: -4.5, ty: 1.20, tz: 0.6, yaw: -0.20, pitch: 0.44, df: 0.72},
      {t: 3.30, tx: -1.5, ty: 1.25, tz: -0.6, yaw: 0.34, pitch: 0.52, df: 0.58},
      {t: 3.95, tx: -5.5, ty: 1.30, tz: -3.8, yaw: 0.78, pitch: 0.42, dist: 22.0},
      {t: 4.60, tx: -7.45, ty: 1.15, tz: -6.6, yaw: 1.06, pitch: 0.27, dist: 6.5},
      {t: 4.92, tx: -4.4, ty: 1.27, tz: -4.0, yaw: 0.95, pitch: 0.43, dist: 21.0},
      {t: 5.45, tx: -0.50, ty: 1.24, tz: -0.25, yaw: 0.86, pitch: 0.49, df: 0.95},
      {t: 6.45, tx: 0.35, ty: 1.215, tz: 0.20, yaw: 0.815, pitch: 0.51, df: 0.985},
      {t: 7.50, tx: 0.95, ty: 1.19, tz: 0.45, yaw: 0.78, pitch: 0.527, df: 0.96},
      {t: 8.35, tx: 1.176, ty: 1.18, tz: 0.518, yaw: 0.756, pitch: 0.533, df: 0.9365},
      {t: 8.65, tx: 1.18, ty: 1.18, tz: 0.52, yaw: 0.755, pitch: 0.533, df: 0.93},
      {t: 9.25, tx: 2.00, ty: 1.15, tz: 0.64, yaw: 0.73, pitch: 0.537, df: 0.985},
      {t: 9.55, tx: 2.40, ty: 1.15, tz: 0.70, yaw: 0.72, pitch: 0.54, df: 1.00}
    ];
    return K;
  }
  function t3CineDisposePulses(ctx) {
    var C = X.cine; if (!C || !C.pulses) return;
    var P = C.pulses; C.pulses = null;
    try { if (ctx && ctx.scene && P.obj) ctx.scene.remove(P.obj); } catch (e0) {}
    try { if (P.geo) P.geo.dispose(); } catch (e1) {}
    try { if (P.mat) P.mat.dispose(); } catch (e2) {}
    try { if (P.tex) P.tex.dispose(); } catch (e3) {}
  }
  function t3CineBuildPulses(ctx, low) {
    var T = window.THREE;
    var P3 = [
      [-29.2, 1.12, 0], [-26.9, 1.12, 0], [-23.5, 1.12, 0], [-21.8, 1.12, 0], [-17.0, 1.12, 0], [-14.9, 1.12, 0],
      [-11.5, 1.12, 0], [-10.1, 1.12, 0], [-6.7, 1.12, 0], [-5.3, 1.12, 0], [-1.9, 1.12, 0], [-0.5, 1.12, 0],
      [2.9, 1.12, 0], [4.3, 1.12, 0], [7.7, 1.12, 0], [9.56, 1.12, 0], [12.8, 1.12, 0], [15.9, 1.12, 0],
      [18.6, 1.12, 0], [21.4, 1.12, 0], [24.4, 1.12, 0], [26.7, 1.12, 0], [28.1, 1.12, 0], [30.5, 1.12, 0], [33.4, 1.12, 0]
    ];
    var vp = []; for (var i = 0; i < P3.length; i++) vp.push(new T.Vector3(P3[i][0], P3[i][1], P3[i][2]));
    var path = new T.CatmullRomCurve3(vp, false, 'centripetal', 0.5);
    var N = low ? 8 : 32;
    var pos = new Float32Array(N * 3);
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    /* 64px 소프트 포인트 텍스처(절차 생성 — 종료 시 dispose) */
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var g2 = cv.getContext('2d');
    var grd = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(190,255,240,1)');
    grd.addColorStop(0.28, 'rgba(45,212,191,0.95)');
    grd.addColorStop(0.62, 'rgba(45,212,191,0.32)');
    grd.addColorStop(1, 'rgba(45,212,191,0)');
    g2.fillStyle = grd; g2.fillRect(0, 0, 64, 64);
    var tex = new T.CanvasTexture(cv); try { tex.colorSpace = T.SRGBColorSpace; } catch (eC) {}
    var mat = new T.PointsMaterial({color: 0x2dd4bf, size: low ? 1.35 : 0.95, map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, sizeAttenuation: true});
    var obj = new T.Points(geo, mat); obj.name = 'CINE_FLOW_PULSES'; obj.frustumCulled = false; obj.renderOrder = 6;
    ctx.scene.add(obj);
    var offs = []; for (i = 0; i < N; i++) offs.push((i + 0.35) / N);
    return {obj: obj, geo: geo, mat: mat, tex: tex, path: path, N: N, pos: pos, offs: offs, low: low, len: path.getLength()};
  }
  function t3CinePulses(P, t) {
    var path = P.path, i;
    var env = t < 0.4 ? (t / 0.4) : (t > 4.05 ? Math.max(0, 1 - (t - 4.05) / 0.7) : 1);
    P.mat.opacity = 0.95 * env;
    P.obj.visible = env > 0.01;
    if (!P.obj.visible) return;
    var v = P._v || (P._v = new window.THREE.Vector3());
    for (i = 0; i < P.N; i++) {
      var u = (P.offs[i] + t * 0.082) % 1; if (u < 0) u += 1;
      path.getPointAt(u, v);
      P.pos[i * 3] = v.x; P.pos[i * 3 + 1] = v.y + 0.16; P.pos[i * 3 + 2] = v.z;
    }
    P.geo.attributes.position.needsUpdate = true;
  }
  /* t3Frame 꼬리에서 호출 — 정상 궤도 카메라 계산을 덮어쓴다 (월드 좌표 직접 지정) */
  function t3CineApply(ctx, now) {
    var C = X.cine; if (!C || !C.on || !ctx) return;
    var t = (now - C.t0) / 1000;
    if (!(t >= 0)) t = 0;
    if (C.reduced) { if (t >= C.dur) t3CineFinish(); return; }
    if (t >= C.dur) { t3CineFinish(); return; }
    C.t = t;
    var T = window.THREE, narrow = X.W < 620;
    var K = cineKeys(narrow), n = K.length, ts = [], i;
    for (i = 0; i < n; i++) ts.push(K[i].t);
    var u = cineHermite(ts, t);
    var zDef = narrow ? 0.82 : 1;
    var baseD = X.fitDist / zDef;
    var epts = [], tpts = [];
    for (i = 0; i < n; i++) {
      var k = K[i];
      var dist = (k.dist != null) ? k.dist : (k.df * baseD);
      var cp = Math.cos(k.pitch), sp = Math.sin(k.pitch);
      epts.push(new T.Vector3(k.tx + dist * Math.sin(k.yaw) * cp, Math.max(0.5, k.ty + dist * sp), k.tz + dist * Math.cos(k.yaw) * cp));
      tpts.push(new T.Vector3(k.tx, k.ty, k.tz));
    }
    var eye = (new T.CatmullRomCurve3(epts, false, 'centripetal', 0.5)).getPoint(u);
    var tgt = (new T.CatmullRomCurve3(tpts, false, 'centripetal', 0.5)).getPoint(u);
    var cam = ctx.camera;
    cam.position.set(eye.x, eye.y, eye.z); cam.lookAt(tgt.x, tgt.y, tgt.z); cam.updateMatrixWorld();
    C.eye = [+eye.x.toFixed(2), +eye.y.toFixed(2), +eye.z.toFixed(2)];
    C.target = [+tgt.x.toFixed(2), +tgt.y.toFixed(2), +tgt.z.toFixed(2)];
    C.u = +u.toFixed(3);
    if (C.pulses) { try { t3CinePulses(C.pulses, t); } catch (eP) {} }
    if (C.rims) {
      try {
        var rEnv = t < 0.5 ? 0 : (t < 1.4 ? (t - 0.5) / 0.9 : (t < 8.5 ? 1 : Math.max(0, 1 - (t - 8.5) / 0.75)));
        var rAct = (t >= 4.4 && t < 8.5) ? Math.min(1, Math.max(0, (t - 4.4) / 0.9)) : 0;
        var rBr = 0.84 + 0.10 * Math.sin(t * 1.9) + 0.42 * rAct;
        if (C.rims.a) C.rims.a.intensity = 1.05 * rEnv * rBr;
        if (C.rims.b) C.rims.b.intensity = 0.55 * rEnv * rBr;
      } catch (eRim) {}
    }
  }
  /* 시네마틱 종료(자연 종료·스킵 공용) — 펄스 즉시 dispose 후 기본 관제 카메라(overview)로 정확히 인계 */
  /* [v5] 인트로 전용 딥 틸 림라이트 — 1000067750 스타일 금속·설비 윤곽 강조(종료·스킵 시 즉시 제거 → 기본 조명·LIVE/EWMA 무변경) */
  function t3CineDisposeRims(ctx, C) {
    try {
      if (!C || !C.rims) return;
      var R = C.rims; C.rims = null;
      [R.a, R.b].forEach(function (rl) {
        if (!rl) return;
        try { if (rl.target && ctx && ctx.scene) ctx.scene.remove(rl.target); } catch (e0) {}
        try { if (ctx && ctx.scene) ctx.scene.remove(rl); } catch (e1) {}
        try { if (rl.dispose) rl.dispose(); } catch (e2) {}
      });
    } catch (e) {}
  }
  function t3CineFinish() {
    var ctx = T3, C = X.cine; if (!C) return;
    t3CineDisposePulses(ctx);
    t3CineDisposeRims(ctx, C);
    X.cine = null;
    var cb = C.onDone || null;
    if (ctx) {
      t3KillCamTween();
      var def = cineDefaultOrbit();
      X.cam.yaw = def.yaw; X.cam.pitch = def.pitch; X.cam.zoom = def.zoom; X.cam.tx = def.tx; X.cam.ty = def.ty; X.cam.tz = def.tz;
      if (!ctx.camCur) ctx.camCur = {yaw: def.yaw, pitch: def.pitch, zoom: def.zoom, tx: def.tx, ty: def.ty, tz: def.tz};
      else { ctx.camCur.yaw = def.yaw; ctx.camCur.pitch = def.pitch; ctx.camCur.zoom = def.zoom; ctx.camCur.tx = def.tx; ctx.camCur.ty = def.ty; ctx.camCur.tz = def.tz; }
      ctx.view = 'overview';
      X.proc = null; X.lastFocus = {type: 'view', key: 'overview', t: Date.now(), seq: ++X.focusSeq};
      var dist = X.fitDist / Math.max(0.35, def.zoom);
      var sy = Math.sin(def.yaw), cy = Math.cos(def.yaw), sp = Math.sin(def.pitch), cp = Math.cos(def.pitch);
      ctx.camera.position.set(def.tx + dist * sy * cp, Math.max(0.5, def.ty + dist * sp), def.tz + dist * cy * cp);
      ctx.camera.lookAt(def.tx, def.ty, def.tz); ctx.camera.updateMatrixWorld();
      try { refreshBar(); } catch (eR) {}
    }
    if (cb) { try { cb(); } catch (eCb) {} }
  }
  function cineStart(opts) {
    opts = opts || {};
    var ctx = T3;
    if (!(X.engine === 'three' && ctx && ctx.camera && ctx.scene)) return false;
    if (X.cine) { try { t3CineFinish(); } catch (e0) {} }
    t3KillCamTween(); X.tour = false; X.autoRot = false; X.vel.yaw = 0; X.vel.pitch = 0; X.dragging = false;
    var reduced = !!opts.reduced;
    var low = !!(ctx.forceLow || ctx.lowFx || ctx.lowLod || X.W < 620);
    X.cine = {on: true, t0: (opts.t0 != null ? opts.t0 : (window.performance && performance.now ? performance.now() : Date.now())),
      dur: reduced ? 1.05 : CINE_DUR, reduced: reduced, t: 0, u: 0, pulses: null, onDone: opts.onDone || null, eye: null, target: null, low: low};
    if (!reduced) {
      try { X.cine.pulses = t3CineBuildPulses(ctx, low); } catch (eP) { X.cine.pulses = null; }
      /* [v5] 딥 틸 림라이트 2개(정면-좌하단 딥 틸 / 후면-우상단 민트) — 인트로 동안만 가산, 종료 시 제거 */
      try {
        var T = window.THREE, sc = ctx.scene;
        var rimA = new T.DirectionalLight(0x2dd4bf, 0); rimA.position.set(-30, 7, 22); rimA.target.position.set(2.4, 1.4, 0.6); sc.add(rimA); sc.add(rimA.target);
        var rimB = null;
        if (!ctx.forceLow) { rimB = new T.DirectionalLight(0x6ee7b7, 0); rimB.position.set(24, 9, -24); rimB.target.position.set(2.4, 1.4, 0.6); sc.add(rimB); sc.add(rimB.target); }
        X.cine.rims = {a: rimA, b: rimB};
      } catch (eRL) { try { X.cine.rims = null; } catch (eRL2) {} }
    }
    else {
      /* 모션 축소 — 카메라는 기본 관제 시점 고정, 로고 페이드만 */
      var def = cineDefaultOrbit();
      X.cam.yaw = def.yaw; X.cam.pitch = def.pitch; X.cam.zoom = def.zoom; X.cam.tx = def.tx; X.cam.ty = def.ty; X.cam.tz = def.tz;
      if (ctx.camCur) { ctx.camCur.yaw = def.yaw; ctx.camCur.pitch = def.pitch; ctx.camCur.zoom = def.zoom; ctx.camCur.tx = def.tx; ctx.camCur.ty = def.ty; ctx.camCur.tz = def.tz; }
    }
    try { refreshBar(); } catch (eB) {}
    return true;
  }
  function cineState() {
    var C = X.cine, ctx = T3;
    var out = {active: !!(C && C.on), t: 0, dur: C ? C.dur : 0, reduced: !!(C && C.reduced), pulses: (C && C.pulses) ? C.pulses.N : 0,
      rim: (C && C.rims) ? [C.rims.a ? +C.rims.a.intensity.toFixed(2) : 0, C.rims.b ? +C.rims.b.intensity.toFixed(2) : null] : null,
      low: !!(ctx && (ctx.forceLow || ctx.lowLod || ctx.lowFx)), u: C ? C.u : 0, eye: null, target: null,
      defaultOrbit: cineDefaultOrbit(), fitDist: +X.fitDist.toFixed(1), W: X.W, H: X.H, engine: X.engine};
    if (C) { out.t = +((((window.performance && performance.now ? performance.now() : Date.now()) - C.t0) / 1000)).toFixed(2); out.eye = C.eye; out.target = C.target; }
    if (ctx) { var p = ctx.camera.position; out.camPos = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; }
    return out;
  }
  function cineSupported() { return !!(X.engine === 'three' && T3 && T3.camera); }

  return {viewHtml: viewHtml, barHtml: barHtml, chipsHtml: chipsHtml, refreshChips: refreshChips,
    cineStart: cineStart, cineFinish: function () { try { t3CineFinish(); } catch (e) {} }, cineState: cineState, cineSupported: cineSupported, findingsSummaryHtml: findingsSummaryHtml, mount: function () { mount(false); }, unmount: unmount, isActive: function () { return X.active; }, unitsRaw: unitDefsRaw,
    setEwma: setEwma, setHmiView: setHmiView, hmiView: function () { return X.hmiView; }, sensorPins: sensorPinList,
    setEquipLive: function (map) { X.eqLive = (map && typeof map === 'object') ? map : null; if (X.active) { try { sync(); } catch (e) {} } try { if (X.eqSel) renderHud(null); } catch (eH) {} },
    equipDebug: equipDebug, selectEquip: selectEquip, pickAt: function (sx, sy) { try { return pick(sx, sy); } catch (e) { return null; } }, projAt: function (x, y, z) { try { var c = (X.engine === 'three' && X.t3) ? X.t3 : null; if (c && c.projCb && c.projCb.proj) { var q = c.projCb.proj(x, y, z); return [q[0], q[1], q[2]]; } var q2 = camBasis().proj(x, y, z); return [q2[0], q2[1], q2[2]]; } catch (e) { return null; } }, eqDefs: function () { return T3_EQ.map(function (e) { return {tag: e.tag, kind: e.kind, x: e.x, z: e.z, y0: e.y0 || 0, unit: e.unit}; }); },
    getEquipLive: function () { return X.eqLive || null; },
    alertState: alertState, toggleTour: toggleTour, stopTour: stopTour, metrics: function () { return (window.Mini3D && Mini3D.getMetrics) ? Mini3D.getMetrics() : null; },
    select: select, onLiveTick: onLiveTick, state: state, model: model, resetCam: resetCam, refreshBar: refreshBar,
    setView: function (k) { setProc(k); },
    focus: function (id) { if (X.engine === 'three' && X.t3) t3FocusUnit(id, true); },
    setProc: setProc, setOpacity: setOpacity, setLayer: setLayer, toggleLayer: toggleLayer, gotoAlarm: gotoAlarm,
    procs: function () { return TW_PROC.map(function (p) { return {key: p.key, nm: p.nm, units: p.units.slice()}; }); },
    iesFocus: function (id) { if (X.t3) t3FocusIes(id, true); },
    setPref: setPref, zoom: zoom, toggleRot: toggleRot,
    setStyle: setStyle, setPreset: setPreset, preset: function () { return X.preset; }, setHeatmap: setHeatmap, heatmap: function () { return !!X.heatmap; }, setHud: setHud, setIes: setIes, refreshIes: refreshIes, hudOn: function () { return X.hudOn; },
    hudMin: hudMin, hudOpen: hudOpen, isHudMin: function () { return !!X.iesHudMin; },
    camBasis: camBasis, engine: function () { return X.engine; }, scene: function () { return X.scene; }};
})();
