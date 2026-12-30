/* ============================================================
   SUVIOL E-ENGINE — data.js
   표준 항목 정의 · 4개 가상 사업장 · 가상 시연 데이터 생성기
   ※ 모든 수치는 화면 시연용 가상 데이터이며 실제 회사/현장 데이터가 아닙니다.
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};

  /* ---------- 브랜드 색 ---------- */
  SE.BRAND = {
    navy: '#071426', navy2: '#0B1930', steel: '#183B5B', white: '#F4F7FB',
    red: '#E53945', redDeep: '#A9152A', crimson: '#FF304F', cyan: '#19C7D8', amber: '#FF9F2E'
  };

  /* ---------- 표준 항목(스마트 매핑 대상) ---------- */
  SE.FIELDS = [
    { id: 'date', label: '측정일자', unit: '', group: 'key', type: 'date', dec: 0 },
    { id: 'inflow', label: '유입유량', unit: 'm³/d', group: 'wastewater', dec: 0 },
    { id: 'outflow', label: '방류유량', unit: 'm³/d', group: 'wastewater', dec: 0 },
    { id: 'phIn', label: '유입 pH', unit: 'pH', group: 'water', dec: 2 },
    { id: 'phOut', label: '방류 pH', unit: 'pH', group: 'water', dec: 2 },
    { id: 'codIn', label: '유입 COD', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'codOut', label: '방류 COD', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'tocIn', label: '유입 TOC', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'tocOut', label: '방류 TOC', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'ssIn', label: '유입 SS', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'ssOut', label: '방류 SS', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'tnIn', label: '유입 TN', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'tnOut', label: '방류 TN', unit: 'mg/L', group: 'water', dec: 1 },
    { id: 'tpIn', label: '유입 TP', unit: 'mg/L', group: 'water', dec: 2 },
    { id: 'tpOut', label: '방류 TP', unit: 'mg/L', group: 'water', dec: 2 },
    { id: 'do', label: '용존산소(DO)', unit: 'mg/L', group: 'wastewater', dec: 2 },
    { id: 'mlss', label: 'MLSS', unit: 'mg/L', group: 'wastewater', dec: 0 },
    { id: 'temp', label: '수온', unit: '℃', group: 'wastewater', dec: 1 },
    { id: 'pac', label: 'PAC 응집제', unit: 'kg/d', group: 'chemical', dec: 1 },
    { id: 'naoh', label: 'NaOH(가성소다)', unit: 'kg/d', group: 'chemical', dec: 1 },
    { id: 'polymer', label: '고분자 응집제', unit: 'kg/d', group: 'chemical', dec: 1 },
    { id: 'sludge', label: '슬러지 발생량', unit: 'kg/d', group: 'sludge', dec: 0 },
    { id: 'sludgeMoisture', label: '슬러지 함수율', unit: '%', group: 'sludge', dec: 1 },
    { id: 'power', label: '전력사용량', unit: 'kWh/d', group: 'energy', dec: 0 },
    { id: 'odor', label: '악취농도', unit: 'ppm', group: 'air', dec: 0 },
    { id: 'deodorChem', label: '탈취제 사용량', unit: 'kg/d', group: 'air', dec: 1 }
  ];
  SE.FIELD_MAP = {};
  SE.FIELDS.forEach(function (f) { SE.FIELD_MAP[f.id] = f; });

  SE.GROUPS = [
    { id: 'wastewater', label: '폐수처리' },
    { id: 'water', label: '수질' },
    { id: 'chemical', label: '약품' },
    { id: 'sludge', label: '슬러지' },
    { id: 'air', label: '대기방지' },
    { id: 'equipment', label: '설비·고장이력' },
    { id: 'energy', label: '에너지' }
  ];

  SE.PERIODS = [
    { key: '3m', label: '최근 3개월', months: 3 },
    { key: '6m', label: '최근 6개월', months: 6 },
    { key: '12m', label: '최근 12개월', months: 12 },
    { key: '24m', label: '최근 24개월', months: 24 },
    { key: 'all', label: '전체 기간', months: 0 }
  ];

  /* ---------- 사업장 목록 (A 마곡 DP2 · E 마곡사업소 DP2파트 실측 매핑 / B~D 전국 통합 관제 데모) ---------- */
  SE.SITES = [
    {
      id: 'A', name: '마곡 DP2', type: '실측 매핑', region: '서울 마곡 LG사이언스파크', designFlow: 200, seed: 101, real: true,
      desc: '실데이터 매핑 · IWAP 폐수처리장 실측(7,744값·352일) · 자가측정 282건 · IRP 위험성평가 2,663건 · E-ENGINE DP2(대기 5기·UT·가스·화학) 요약',
      limits: { codOut: 130, tocOut: 75, ssOut: 120, tnOut: 60, tpOut: 8, phMin: 5.8, phMax: 8.6, odor: 250 },
      prices: { pac: 380, naoh: 520, polymer: 2800, power: 165, sludge: 120 },
      base: { inflow: 96, codIn: 30, codOut: 24.8, tocIn: 12, tocOut: 9.9, ssIn: 5, ssOut: 1.0, tnIn: 2.5, tnOut: 1.9, tpIn: 0.03, tpOut: 0.024, phIn: 7.25, phOut: 6.84, do: 2.1, mlss: 3200, temp: 18.5, pac: 42, naoh: 12, polymer: 4.2, sludge: 780, sludgeMoisture: 78.5, power: 5400, odor: 170, deodorChem: 8 }
    },
    {
      id: 'E', name: '마곡사업소 DP2파트', type: '실측 매핑', region: '서울 마곡 LG사이언스파크 W1동·SLC동', designFlow: 200, seed: 101, real: true, eng: true,
      desc: 'E-ENGINE DP2 통합 현장 — 대기·폐수·UT·가스·화학물질·폐기물 6대 분야 · 안전밸브 18개소 · LOTO 함 6개소 · 설비/점검/도면 현황',
      limits: { codOut: 130, tocOut: 75, ssOut: 120, tnOut: 60, tpOut: 8, phMin: 5.8, phMax: 8.6, odor: 250 },
      prices: { pac: 380, naoh: 520, polymer: 2800, power: 165, sludge: 120 },
      base: { inflow: 96, codIn: 30, codOut: 24.8, tocIn: 12, tocOut: 9.9, ssIn: 5, ssOut: 1.0, tnIn: 2.5, tnOut: 1.9, tpIn: 0.03, tpOut: 0.024, phIn: 7.25, phOut: 6.84, do: 2.1, mlss: 3200, temp: 18.5, pac: 42, naoh: 12, polymer: 4.2, sludge: 780, sludgeMoisture: 78.5, power: 5400, odor: 170, deodorChem: 8 }
    },
    {
      id: 'B', name: 'B사업장', type: '구미형', region: '경북 구미', designFlow: 8500, seed: 211, demo: true,
      desc: '산업단지형 · 고농도 유기물·질소 부하',
      limits: { codOut: 50, tocOut: 20, ssOut: 12, tnOut: 25, tpOut: 0.5, phMin: 6.0, phMax: 8.5, odor: 350 },
      prices: { pac: 380, naoh: 520, polymer: 2800, power: 165, sludge: 120 },
      base: { inflow: 8200, codIn: 255, codOut: 17.4, tocIn: 80, tocOut: 8.6, ssIn: 190, ssOut: 7.4, tnIn: 52, tnOut: 12.5, tpIn: 6.8, tpOut: 0.36, phIn: 6.9, phOut: 7.1, do: 1.9, mlss: 3500, temp: 19.2, pac: 78, naoh: 22, polymer: 8.5, sludge: 1450, sludgeMoisture: 79.2, power: 9800, odor: 250, deodorChem: 15 }
    },
    {
      id: 'C', name: 'C사업장', type: '평택형', region: '경기 평택', designFlow: 12500, seed: 307, demo: true,
      desc: '대용량 산업형 · 변동 부하와 이상 징후 빈도 높음',
      limits: { codOut: 50, tocOut: 20, ssOut: 12, tnOut: 25, tpOut: 0.5, phMin: 6.0, phMax: 8.5, odor: 400 },
      prices: { pac: 380, naoh: 520, polymer: 2800, power: 165, sludge: 120 },
      base: { inflow: 12000, codIn: 305, codOut: 21.4, tocIn: 96, tocOut: 10.8, ssIn: 225, ssOut: 9.1, tnIn: 60, tnOut: 14.2, tpIn: 7.8, tpOut: 0.44, phIn: 7.0, phOut: 7.2, do: 1.7, mlss: 3300, temp: 20.1, pac: 118, naoh: 32, polymer: 12, sludge: 2100, sludgeMoisture: 80.1, power: 15200, odor: 315, deodorChem: 21 }
    },
    {
      id: 'D', name: 'D사업장', type: '청주형', region: '충북 청주', designFlow: 3800, seed: 409, demo: true,
      desc: '소규모 친환경형 · 높은 처리효율과 낮은 원단위',
      limits: { codOut: 40, tocOut: 15, ssOut: 10, tnOut: 20, tpOut: 0.3, phMin: 6.0, phMax: 8.5, odor: 250 },
      prices: { pac: 380, naoh: 520, polymer: 2800, power: 165, sludge: 120 },
      base: { inflow: 3600, codIn: 135, codOut: 7.6, tocIn: 42, tocOut: 3.9, ssIn: 105, ssOut: 3.4, tnIn: 29, tnOut: 6.8, tpIn: 4.1, tpOut: 0.17, phIn: 7.3, phOut: 7.3, do: 2.4, mlss: 2900, temp: 18.1, pac: 28, naoh: 8, polymer: 2.8, sludge: 520, sludgeMoisture: 77.4, power: 3600, odor: 110, deodorChem: 5.5 }
    }
  ];
  SE.SITE_MAP = {};
  SE.SITES.forEach(function (s) { SE.SITE_MAP[s.id] = s; });
  /* 데이터 출처 표기 — 실측 매핑(마곡 DP2) · 업로드 · 전국 통합 관제 데모(가상 B~D) */
  SE.sourceLabel = function (src) {
    if (!src) return '가상 시연 데이터';
    if (src.type === 'upload') return '업로드 데이터 · ' + src.name;
    if (src.type === 'real') return '실데이터 매핑 · ' + (src.name || '마곡 DP2');
    return '가상 시연 데이터';
  };
  SE.sourceShort = function (src) {
    if (!src) return '가상';
    if (src.type === 'upload') return '업로드';
    if (src.type === 'real') return '실측 매핑';
    return '데모(가상)';
  };
  SE.sourceIsDemo = function (src) { return !src || src.type === 'virtual'; };

  /* ---------- 가상 데이터 기간 ---------- */
  SE.VIRTUAL_START = '2024-12-01';
  SE.VIRTUAL_END = '2026-12-23';

  /* ---------- 가상 돌발 이벤트 (시연용) ---------- */
  var EVENTS = [
    // A사업장
    { site: 'A', start: '2025-08-12', end: '2025-08-15', label: '집중호우 유입', mods: { inflow: 1.32, ssIn: 1.45, codIn: 0.92, power: 1.08 }, eff: 1.35 },
    { site: 'A', start: '2026-03-04', end: '2026-03-06', label: '고분자 주입 저하', mods: { polymer: 0.35, pac: 0.55 }, eff: 2.0 },
    { site: 'A', start: '2026-07-13', end: '2026-07-16', label: '고농도 충격부하', mods: { codIn: 1.75, tocIn: 1.7, ssIn: 1.55, inflow: 1.15, power: 1.12 }, eff: 1.5 },
    { site: 'A', start: '2026-11-24', end: '2026-11-26', label: '고분자 주입 저하(최근)', mods: { polymer: 0.5, pac: 0.8 }, eff: 1.8 },
    // B사업장
    { site: 'B', start: '2025-09-02', end: '2025-09-04', label: '고농도 충격부하', mods: { codIn: 1.65, tocIn: 1.6, ssIn: 1.45, inflow: 1.1 }, eff: 1.5 },
    { site: 'B', start: '2026-02-10', end: '2026-02-11', label: '송풍기 전원 이상', mods: { power: 0.62, do: 0.65, mlss: 1.05 }, eff: 1.75 },
    { site: 'B', start: '2026-05-18', end: '2026-05-21', label: '고농도 충격부하', mods: { codIn: 1.6, tocIn: 1.55, ssIn: 1.5, inflow: 1.12, power: 1.1 }, eff: 1.45 },
    { site: 'B', start: '2026-10-13', end: '2026-10-14', label: '집중호우 유입', mods: { inflow: 1.28, ssIn: 1.4, power: 1.06 }, eff: 1.3 },
    // C사업장
    { site: 'C', start: '2025-11-03', end: '2025-11-05', label: '고농도 충격부하', mods: { codIn: 1.7, tocIn: 1.65, ssIn: 1.5, inflow: 1.12 }, eff: 1.55 },
    { site: 'C', start: '2026-06-08', end: '2026-06-11', label: '고농도 충격부하', mods: { codIn: 1.8, tocIn: 1.7, ssIn: 1.6, inflow: 1.2, power: 1.15 }, eff: 1.65 },
    { site: 'C', start: '2026-09-21', end: '2026-09-25', label: '송풍기·약품 동시 이상', mods: { power: 0.65, do: 0.6, polymer: 0.45, pac: 0.7, codIn: 1.45, tocIn: 1.4 }, eff: 1.9 },
    // D사업장
    { site: 'D', start: '2026-04-20', end: '2026-04-21', label: '집중호우 유입', mods: { inflow: 1.25, ssIn: 1.35, power: 1.05 }, eff: 1.25 },
    { site: 'D', start: '2026-10-05', end: '2026-10-06', label: '고분자 주입 저하', mods: { polymer: 0.4 }, eff: 1.9 }
  ];

  /* ---------- 가상 설비·고장 이력 ---------- */
  SE.EQUIPMENT = [
    { site: 'A', date: '2025-05-14', equipment: '송풍기 BL-101', category: '동력', issue: '베어링 진동 상승 (6.8 mm/s)', severity: '주의', downtimeH: 2.5, action: '그리스 보충 및 정밀점검', status: '조치완료' },
    { site: 'A', date: '2025-10-02', equipment: '유입펌프 P-101', category: '펌프', issue: '임펠러 마모로 토출유량 8% 저하', severity: '주의', downtimeH: 4.0, action: '임펠러 교체', status: '조치완료' },
    { site: 'A', date: '2026-01-20', equipment: '고분자 정량펌프 DP-102', category: '약품', issue: '체크밸브 막힘으로 주입량 불안정', severity: '주의', downtimeH: 1.5, action: '밸브 세척 및 교체', status: '조치완료' },
    { site: 'A', date: '2026-03-04', equipment: '고분자 용해조 MT-101', category: '약품', issue: '용해 불량(겔화)으로 실질 주입 저하', severity: '위험', downtimeH: 3.0, action: '용해조 배출·세척, 농도 재조정', status: '조치완료' },
    { site: 'A', date: '2026-06-22', equipment: '슬러지 스크레이퍼 SC-101', category: '기계', issue: '체인 장력 이완', severity: '주의', downtimeH: 2.0, action: '장력 조정', status: '조치완료' },
    { site: 'A', date: '2026-07-14', equipment: '생물반응조 산기관', category: '공정', issue: '충격부하로 DO 저하 (1.1 mg/L)', severity: '위험', downtimeH: 0, action: '송풍량 증대, 유입 분산', status: '조치완료' },
    { site: 'A', date: '2026-09-09', equipment: '방류펌프 P-201', category: '펌프', issue: '기계시일 누수', severity: '주의', downtimeH: 2.5, action: '시일 교체', status: '조치완료' },
    { site: 'A', date: '2026-11-27', equipment: '탈수기 FP-101', category: '슬러지', issue: '벨트 장력 저하 및 케이크 함수율 상승', severity: '주의', downtimeH: 0, action: '벨트 장력 조정 및 롤러 점검 예정', status: '점검중' },

    { site: 'B', date: '2025-04-08', equipment: '송풍기 BL-201', category: '동력', issue: '모터 전류 불균형', severity: '주의', downtimeH: 3.0, action: '전기 점검·결선 조정', status: '조치완료' },
    { site: 'B', date: '2025-12-11', equipment: '침전조 슬러지 호퍼', category: '기계', issue: '호퍼 막힘', severity: '주의', downtimeH: 2.0, action: '준설 및 세척', status: '조치완료' },
    { site: 'B', date: '2026-02-10', equipment: '송풍기 BL-202', category: '동력', issue: '전원 차단(보호계전기 동작)', severity: '위험', downtimeH: 5.5, action: '보호계전기 리셋, 절연 점검', status: '조치완료' },
    { site: 'B', date: '2026-05-19', equipment: '유입 스크린', category: '기계', issue: '협잡물 과다 유입', severity: '주의', downtimeH: 1.5, action: '수동 제거 및 세척', status: '조치완료' },
    { site: 'B', date: '2026-08-04', equipment: '원심탈수기 CD-201', category: '슬러지', issue: '차동 회전수 이상', severity: '주의', downtimeH: 3.0, action: '센서 교정', status: '조치완료' },
    { site: 'B', date: '2026-11-12', equipment: '약품 탱크 T-203', category: '약품', issue: '레벨 센서 오차', severity: '주의', downtimeH: 1.0, action: '센서 교체', status: '조치완료' },

    { site: 'C', date: '2025-06-17', equipment: '유입펌프 P-301', category: '펌프', issue: '축 정렬 불량 진동', severity: '주의', downtimeH: 4.0, action: '축 정렬 조정', status: '조치완료' },
    { site: 'C', date: '2025-11-04', equipment: '포기조 산기관', category: '공정', issue: '충격부하로 일부 산기관 막힘', severity: '주의', downtimeH: 0, action: '역세척 실시', status: '조치완료' },
    { site: 'C', date: '2026-03-25', equipment: '송풍기 BL-301', category: '동력', issue: '고온 경보', severity: '주의', downtimeH: 2.0, action: '쿨러 청소', status: '조치완료' },
    { site: 'C', date: '2026-06-09', equipment: '생물반응조', category: '공정', issue: 'DO 0.9 mg/L까지 하락', severity: '위험', downtimeH: 0, action: '송풍량 증대, 유입 저감 운전', status: '조치완료' },
    { site: 'C', date: '2026-09-22', equipment: '송풍기 BL-302', category: '동력', issue: '전원 이상 및 약품펌프 연동 정지', severity: '위험', downtimeH: 6.0, action: '전원 복구, 약품펌프 재가동', status: '조치완료' },
    { site: 'C', date: '2026-10-30', equipment: '탈수기 FP-301', category: '슬러지', issue: '필터 프레스 여과포 손상', severity: '주의', downtimeH: 0, action: '여과포 주문·교체 예정', status: '점검중' },

    { site: 'D', date: '2025-07-09', equipment: '유입펌프 P-401', category: '펌프', issue: '베어링 소음', severity: '주의', downtimeH: 2.0, action: '베어링 교체', status: '조치완료' },
    { site: 'D', date: '2026-01-15', equipment: '약품 정량펌프 DP-402', category: '약품', issue: '토출압 저하', severity: '주의', downtimeH: 1.0, action: '다이아프램 교체', status: '조치완료' },
    { site: 'D', date: '2026-10-05', equipment: '고분자 용해조 MT-401', category: '약품', issue: '용해수 유량 저하', severity: '주의', downtimeH: 1.5, action: '스트레이너 청소', status: '조치완료' },
    { site: 'D', date: '2026-11-18', equipment: '방류 수질계측기', category: '계측', issue: 'pH 센서 교정 주기 도래', severity: '정상', downtimeH: 0.5, action: '교정 완료', status: '조치완료' }
  ];

  function eventMods(siteId, date) {
    var mods = {}, eff = 1;
    for (var i = 0; i < EVENTS.length; i++) {
      var ev = EVENTS[i];
      if (ev.site === siteId && date >= ev.start && date <= ev.end) {
        for (var k in ev.mods) mods[k] = (mods[k] || 1) * ev.mods[k];
        eff *= ev.eff;
      }
    }
    return { mods: mods, eff: eff };
  }

  /* ---------- 가상 일별 데이터 생성 (결정론적) ---------- */
  var _virtualCache = {};
  SE.genVirtualRecords = function (siteId) {
    if (_virtualCache[siteId]) return _virtualCache[siteId];
    var site = SE.SITE_MAP[siteId];
    if (!site) return [];
    var rnd = SE.rng(site.seed);
    var b = site.base;
    var records = [];
    var totalDays = SE.daysBetween(SE.VIRTUAL_START, SE.VIRTUAL_END);
    var noiseK = siteId === 'C' ? 1.35 : (siteId === 'B' ? 1.1 : 0.9); // C는 변동성 큼
    for (var i = 0; i < totalDays; i++) {
      var date = SE.addDays(SE.VIRTUAL_START, i);
      var p = date.split('-').map(Number);
      var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
      var doy = Math.floor((dt - Date.UTC(p[0], 0, 1)) / 86400000) + 1;
      var dow = dt.getUTCDay();
      var weekend = (dow === 0 || dow === 6);
      var season = Math.sin(2 * Math.PI * (doy - 100) / 365); // 7월경 최대
      var ev = eventMods(siteId, date);
      var M = function (k) { return ev.mods[k] || 1; };
      var g = function (k) { return SE.gauss(rnd) * (k || 1) * noiseK; };

      var flowRatio0 = (1 + 0.09 * season + (weekend ? -0.10 : 0.01));
      var inflow = b.inflow * flowRatio0 * (1 + 0.023 * g()) * M('inflow');
      var flowRatio = inflow / b.inflow;

      var codIn = b.codIn * (1 + 0.06 * season + 0.05 * g()) * M('codIn');
      var tocIn = b.tocIn * (1 + 0.06 * season + 0.05 * g()) * (M('tocIn') || Math.pow(M('codIn') || 1, 0.95));
      var ssIn = b.ssIn * (1 + 0.07 * season + 0.065 * g()) * M('ssIn');
      var tnIn = b.tnIn * (1 + 0.03 * g()) * (M('tnIn') || Math.pow(M('codIn') || 1, 0.6));
      var tpIn = b.tpIn * (1 + 0.04 * g()) * (M('tpIn') || Math.pow(M('codIn') || 1, 0.5));

      var codRatio = codIn / b.codIn, tocRatio = tocIn / b.tocIn, ssRatio = ssIn / b.ssIn;
      var effM = ev.eff * (1 + 0.025 * g());
      if (effM < 0.8) effM = 0.8;

      var codOut = Math.max(2.2, b.codOut * (1 + 0.085 * g() + 0.22 * (codRatio - 1)) * effM);
      var tocOut = Math.max(1.2, b.tocOut * (1 + 0.085 * g() + 0.22 * (tocRatio - 1)) * effM);
      var ssOut = Math.max(0.8, b.ssOut * (1 + 0.10 * g() + 0.28 * (ssRatio - 1)) * effM);
      var tnOut = Math.max(1.5, b.tnOut * (1 + 0.075 * g()) * Math.pow(effM, 0.62));
      var tpOut = Math.max(0.05, b.tpOut * (1 + 0.085 * g()) * Math.pow(effM, 0.7));

      var phIn = b.phIn + 0.09 * g() + (M('phIn') || 1) * 0.02;
      var phOut = b.phOut + 0.075 * g() - 0.05 * (effM - 1);
      var dOv = b.do * (1 + 0.06 * season + 0.05 * g()) * M('do');
      var mlss = b.mlss * (1 + 0.06 * g() + 0.02 * season) * M('mlss');
      var temp = b.temp + 6.5 * season + 0.65 * g();

      var pac = b.pac * (0.65 * flowRatio + 0.35 * codRatio) * (1 + 0.035 * g()) * M('pac');
      var naoh = b.naoh * flowRatio * (1 + 0.035 * g()) * M('naoh');
      var polymer = b.polymer * (0.6 * flowRatio + 0.4 * ssRatio) * (1 + 0.04 * g()) * M('polymer');
      var sludge = b.sludge * (0.6 * flowRatio + 0.4 * ssRatio) * (1 + 0.045 * g()) * M('sludge');

      var power = b.power * (0.7 * flowRatio + 0.3 * codRatio) * (1 + 0.04 * season + 0.03 * g()) * M('power');
      var deodorChem = b.deodorChem * (0.7 * flowRatio + 0.3 * codRatio) * (1 + 0.045 * g()) * M('deodor');
      var odor = b.odor * (1 + 0.18 * season) * (1 + 0.07 * g()) * M('odor') * (1 + 0.32 * (effM - 1)) * (b.deodorChem / Math.max(0.3, deodorChem)) * 0.92;
      var moisture = SE.clamp(b.sludgeMoisture + 0.55 * g() + 1.2 * (effM - 1), 70, 88);

      records.push({
        date: date,
        inflow: Math.round(inflow),
        outflow: Math.round(inflow * (0.965 + 0.004 * g())),
        phIn: SE.round(phIn, 2), phOut: SE.round(phOut, 2),
        codIn: SE.round(codIn, 1), codOut: SE.round(codOut, 1),
        tocIn: SE.round(tocIn, 1), tocOut: SE.round(tocOut, 1),
        ssIn: SE.round(ssIn, 1), ssOut: SE.round(ssOut, 1),
        tnIn: SE.round(tnIn, 1), tnOut: SE.round(tnOut, 1),
        tpIn: SE.round(tpIn, 2), tpOut: SE.round(tpOut, 2),
        do: SE.round(dOv, 2), mlss: Math.round(mlss), temp: SE.round(temp, 1),
        pac: SE.round(pac, 1), naoh: SE.round(naoh, 1), polymer: SE.round(polymer, 1),
        sludge: Math.round(sludge), sludgeMoisture: SE.round(moisture, 1),
        power: Math.round(power),
        odor: Math.round(odor), deodorChem: SE.round(deodorChem, 1)
      });
    }
    _virtualCache[siteId] = records;
    return records;
  };

  /* 가상 현장의 이벤트/설비 이력 조회 */
  SE.siteEquipment = function (siteId, start, end) {
    return SE.EQUIPMENT.filter(function (e) {
      return e.site === siteId && (!start || e.date >= start) && (!end || e.date <= end);
    }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  };
  SE.siteEvents = function (siteId, start, end) {
    return EVENTS.filter(function (e) {
      return e.site === siteId && (!end || e.start <= end) && (!start || e.end >= start);
    }).sort(function (a, b) { return a.start < b.start ? 1 : -1; });
  };

})(window);
