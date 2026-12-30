/* ============================================================
   SUVIOL E-SUPERVISION — magok3d.js
   마곡사업소 DP2파트(E) 3D 디지털 트윈(도식) — E-ENGINE DP2 + IWAP 최신 스냅샷 매핑
   · 구역: W1동 6F~B2F · SLC동 B2F~4F · 폐수·WWT · 가스저장소·LN2·스크러버 · 대기방지시설 · UT
   · Three.js r160(로컬 번들) + Mini3D Runtime(자동 품질 하향 · webglcontextlost 2D 폴백 · 드로우콜 경량화)
   · 실측 아닌 도식(개략 배치) — 치수·시공 위치를 보증하지 않음
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};

  var STATUS_COL = { ok: '#35D9FF', caution: '#F4B74B', warn: '#F05260' };
  var STATUS_HEX = { ok: 0x35D9FF, caution: 0xF4B74B, warn: 0xF05260 };
  var STATUS_LABEL = { ok: '정상', caution: '주의', warn: '미점검·주의' };
  var STATUS_CLS = { ok: 'is-normal', caution: 'is-caution', warn: 'is-danger' };
  var ZONE_LABEL = { w1: 'W1동 6F~B2F', slc: 'SLC동 B2F~4F', ww: '폐수·WWT', gas: '가스저장소·LN2·스크러버', air: '대기방지시설', ut: 'UT' };

  function esc(s) {
    if (SE.esc) return SE.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function MD() { return (SE.MAGOK && SE.MAGOK.data) || null; }
  function DP2() { return SE.DP2 || null; }
  function latest() { var p = DP2(); return (p && p.iwap && p.iwap.latest) || {}; }
  function iwapTS() { var p = DP2(); return (p && p.iwap && p.iwap.ts) || {}; }
  function snapAt() {
    var ts = iwapTS(); var t = ts['AT-1402'] || ts['FT-1101'] || '';
    if (t) return t.slice(0, 16);
    var p = DP2(); return (p && p.meta && p.meta.iwapSnapshot) || '';
  }
  function num(v, d) { return (v == null || !isFinite(Number(v))) ? '—' : Number(v).toFixed(d == null ? 1 : d); }
  function tankPct(id) {
    var tg = { 'D-1701': 'LT-1701', 'D-1702': 'LT-1702', 'D-1703': 'LT-1703', 'D-1704': 'LT-1704' }[id];
    var l = latest();
    if (tg && l[tg] != null && isFinite(Number(l[tg]))) return Number(l[tg]);
    var m = MD(); var t = m && (m.tanks || []).filter(function (x) { return x.id === id; })[0];
    return t ? Number(t.level_pct) : null;
  }
  function psvCount(key) { var m = MD(); return (m && m.psv && m.psv.meta && m.psv.meta.counts) ? Number(m.psv.meta.counts[key] || 0) : 0; }
  function lotoCount(key) { var m = MD(); return (m && m.loto && m.loto.meta && m.loto.meta.counts) ? Number(m.loto.meta.counts[key] || 0) : 0; }

  /* ---------- 구역별 카메라 프리셋 (도식 좌표) ---------- */
  var VIEW_PRESETS = {
    overview: { label: '전체', theta: 0.34, phi: 0.95, radius: 52, tx: 0.0, ty: 2.4, tz: 2.0 },
    w1:  { label: 'W1동', theta: 0.42, phi: 1.02, radius: 22, tx: -15.5, ty: 4.0, tz: -9.5 },
    slc: { label: 'SLC동', theta: -0.42, phi: 1.02, radius: 20, tx: 14.0, ty: 3.2, tz: -9.5 },
    ww:  { label: '폐수·WWT', theta: 0.12, phi: 0.98, radius: 28, tx: -14.5, ty: 1.6, tz: 6.0 },
    gas: { label: '가스·LN2', theta: -0.18, phi: 1.0, radius: 24, tx: 12.5, ty: 2.4, tz: 7.0 },
    air: { label: '대기방지', theta: 0.28, phi: 1.02, radius: 16, tx: 7.0, ty: 1.8, tz: -2.5 },
    ut:  { label: 'UT', theta: -0.55, phi: 1.02, radius: 14, tx: 22.0, ty: 1.8, tz: -2.5 }
  };
  var PRESET_ORDER = ['overview', 'w1', 'slc', 'ww', 'gas', 'air', 'ut'];

  /* ---------- 약품탱크 4기 (D-1701~D-1704) — 폐수·WWT 구역 ---------- */
  var TANKS = [
    { id: 'D-1701', nm: '황산 탱크 (H₂SO₄)', short: 'H₂SO₄', use: 'pH 조정·중화 — PU-1701A/B/C → S-1102·S-1105', cap: '5,530 L', lt: 'LT-1701', psv: 'PSV & PRV · 천세 RV-V15A-F · 5 bar · 수량 1 (설치 2017.09)', stale: 'PU-1701A/B/C 70개월' },
    { id: 'D-1702', nm: '가성소다 탱크 (NaOH)', short: 'NaOH', use: 'pH 조정 — PU-1702A/B → S-1102~S-1105', cap: '14,400 L', lt: 'LT-1702', psv: '미설치 — 약품 순환형 · 수량 0 (참고행, 합계 제외)', stale: 'PU-1702A/B 70개월' },
    { id: 'D-1703', nm: '염화제이철 탱크 (FeCl₃)', short: 'FeCl₃', use: '응집제 — PU-1703A/B → S-1103', cap: '5,470 L', lt: 'LT-1703', psv: 'PSV & PRV · 천세 RV-V15A-F · 5 bar · 수량 1 (설치 2017.09)', stale: 'PU-1703A/B 42개월' },
    { id: 'D-1704', nm: '염화칼슘 탱크 (CaCl₂)', short: 'CaCl₂', use: '응집 보조 — PU-1704A/B → S-1104', cap: '10,720 L', lt: 'LT-1704', psv: 'PSV & PRV · 천세 RV-V15A-F · 5 bar · 수량 1 (설치 2017.09)', stale: 'PU-1704A/B 70개월' }
  ];
  var TANK_X = { 'D-1701': -26.0, 'D-1702': -22.2, 'D-1703': -18.4, 'D-1704': -14.6 };

  /* ---------- 유닛(구역·설비) 메타 — 최신 E-ENGINE DP2 · IWAP 스냅샷 매핑 ---------- */
  function buildUnits() {
    var M = MD() || {};
    var meta = M.meta || {}, air = M.air || {}, gas = M.gas || {}, ut = M.ut || {}, chem = M.chem || {},
      equip = M.equip || {}, floor = M.floor || {}, psv = M.psv || {}, loto = M.loto || {};
    var ps = (psv.meta && psv.meta.counts) || { '가스': 11, '폐수': 4, 'UT': 3, '대기': 0, '합계': 18 };
    var lt = (loto.meta && loto.meta.counts) || { '가스': 4, '폐수': 1, 'UT': 0, '대기': 1, '합계': 6 };
    var w1 = { cyl: 0, det: 0, cab: 0, cabDet: 0 }, slc = { cyl: 0, det: 0, cab: 0, cabDet: 0 };
    (gas.rows || []).forEach(function (r) {
      var b = r.bldg === 'W1동' ? w1 : (r.bldg === 'SLC동' ? slc : null); if (!b) return;
      b.cyl += r.cylN || 0; b.det += r.cylDet || 0; b.cab += r.cabN || 0; b.cabDet += r.cabDet || 0;
    });
    var lv = latest(), w = (DP2() && DP2().water) || {}, itemsW = w.items || [];
    var outs = ut.outletsByFloor || {};
    var gasTot = gas.totals || {};
    var ln2 = (gas.detail && gas.detail.ln2) || {};
    var vmb = (gas.detail && gas.detail.vmb) || {};
    var scr = (gas.detail && gas.detail.scrubber) || {};
    var kp = floor.kpTotal || 26;
    var upd = snapAt();

    var U = [];
    function add(u) { U.push(u); return u; }

    /* ===== 구역 (ZONE) ===== */
    add({ id: 'w1', zone: 'w1', name: 'W1동 6F~B2F', sub: '7개 층 · 키포인트 26 · UT/인입 158개소', status: 'caution', value: '7개 층 · KP 26 · 인입 158',
      updated: meta.built || '2026-12-25', src: 'E-ENGINE DP2 도면·키포인트·대기·UT·가스 (2026-12-25 스냅샷)', kind: '스냅샷',
      tap: [-15.5, 4.4, -6.3], ring: { x: -15.5, z: -9.5, r: 6.9 },
      rows: [
        ['설치 층수', '7개 층 — 6F · 5F · 4F · 3F · 2F · B1F · B2F'],
        ['키포인트', kp + '개 (고위험 7 · 중 19)'],
        ['UT 인입 포인트', (ut.outletsTotal || 158) + '개소 — 6F ' + (outs['6F'] || 53) + ' · 5F ' + (outs['5F'] || 24) + ' · 4F ' + (outs['4F'] || 15) + ' · 3F ' + (outs['3F'] || 43) + ' · B1F ' + (outs['B1F'] || 20) + ' · B2F ' + (outs['B2F'] || 3)],
        ['대기 후드·덕트', (air.total || 94) + '행 (가동 ' + (air.on || 88) + ' · 정지 ' + (air.off || 1) + ' · W5 ' + (air.w5 || 5) + ')'],
        ['일반배기 / 폐수 배기', (air.general || 76) + '행 / ' + (air.ww || 79) + '행 · 납땜후드 ' + (air.solder || 20) + '행'],
        ['화학물질', (chem.count || 55) + '건 · ' + (chem.types || 48) + '종 (6F 44 · 5F 10 · B1F 1) · 세안세척 ' + (chem.wash || 35) + '대'],
        ['가스(봄베·캐비닛)', '봄베 ' + w1.cyl + '개(감지 ' + w1.det + ') · 캐비닛 ' + w1.cab + '개(감지 ' + w1.cabDet + ')'],
        ['안전밸브 / LOTO', 'PSV ' + ps['대기'] + '(대기) · LOTO ' + lt['대기'] + '(대기) — 가스·폐수·UT는 각 구역 참조'],
        ['W5 B1F', '3DP실험실2 — 방-6·7 집진 5대 · 키포인트 1 (26번째)']
      ],
      note: floor.note || 'E-ENGINE DP2 W1동 6F~B2F 층별 도면·키포인트 26개 기준.' });

    add({ id: 'slc', zone: 'slc', name: 'SLC동 B2F~4F', sub: '가스 캐비닛·감지기 · LOTO 함 4개소', status: 'caution', value: '봄베 ' + slc.cyl + ' · 캐비닛 ' + slc.cab + ' · LOTO ' + lt['가스'],
      updated: meta.built || '2026-12-25', src: 'E-ENGINE DP2 가스 백자료(2026-07-06) · LOTO 현장 확정(2026-12-30)', kind: '스냅샷',
      tap: [14.0, 4.6, -6.6], ring: { x: 14.0, z: -9.5, r: 6.2 },
      rows: [
        ['층 구성', '4F FAB · 3F 연구실 · 3F 저장소 · 2F · B2F (5개 층)'],
        ['단독용기(봄베)', slc.cyl + '개 (감지기 ' + slc.det + ') — 4F 2 · 3F 연구실 21 · 3F 저장소 4 · 2F 7 · B2F 11'],
        ['가스캐비닛', slc.cab + '개 (감지기 ' + slc.cabDet + ') — 4F 3(감지 65) · 3F 저장소 11(감지 25) · 3F 연구실 감지 6 · B2F 2(감지 2)'],
        ['주요 가스', '0.12% F2 Mix · 0.14% HCl Mix · NH3 · BCl3 · Cl2 · 5% SiH4/N2 · SF6 · CF4 · He · N2'],
        ['VMB', (vmb.count || 10) + '기 — ' + (vmb.loc || 'SLC동 4F FAB VMB 블록도')],
        ['LOTO 함', lt['가스'] + '개소 — SLC_FAB_4F · SLC_FAB_3F · SLC_가스실_3F · SLC_B2F'],
        ['안전밸브(가스)', ps['가스'] + '개소 — 액화질소(LN2) 저장탱크 11개소']
      ],
      note: 'SLC동 B2F~4F 가스 백자료(2026-07-06) · LOTO 현장 확정(2026-12-30) 기준.' });

    add({ id: 'ww', zone: 'ww', name: '폐수·WWT (HF 폐수처리장)', sub: 'IWAP 기본 37대 + 확장 74대 · 약품탱크 4기 · LOTO 1개소', status: 'warn', value: (equip.base || 37) + '+' + (equip.ext || 74) + '대 · PSV ' + ps['폐수'] + ' · LOTO ' + lt['폐수'],
      updated: equip.refDate || '2026-12-15', src: 'IWAP 폐수처리장 실측(7,744값·352일) · 설비이력 773건 · E-ENGINE DP2 약품탱크', kind: '스냅샷',
      tap: [-8.6, 0.5, 10.6], ring: { x: -15.0, z: 6.2, r: 11.2 },
      rows: [
        ['설비 (IWAP 폐수처리장)', '기본 ' + (equip.base || 37) + '대 + 확장 ' + (equip.ext || 74) + '대 = ' + ((equip.base || 37) + (equip.ext || 74)) + '대'],
        ['설비이력', (equip.records || 773) + '건 (점검 ' + (equip.inspect || 685) + ' · 교체 ' + (equip.replace || 86) + ' · 고장 ' + (equip.fault || 2) + ') · 기준일 ' + (equip.refDate || '2026-12-15')],
        ['점검공백', ((equip.gap8 || []).length || 8) + '대 — ' + (equip.gap8 || []).join(' · ')],
        ['12개월↑ 미점검', ((equip.stale || []).length || 19) + '대 — 최장 ' + ((equip.stale || [])[0] ? (equip.stale[0].tag + ' ' + equip.stale[0].months + '개월') : 'PU-1701A 70개월')],
        ['약품탱크 4기', 'H₂SO₄ ' + num(tankPct('D-1701'), 2) + '% · NaOH ' + num(tankPct('D-1702'), 2) + '% · FeCl₃ ' + num(tankPct('D-1703'), 2) + '% · CaCl₂ ' + num(tankPct('D-1704'), 2) + '% (IWAP LT-1701~1704)'],
        ['안전밸브(PSV)', ps['폐수'] + '개소 — C-1601 압력탱크 · H₂SO₄ 1 · FeCl₃ 1 · CaCl₂ 1 (NaOH 0 · 약품 순환형 미설치)'],
        ['LOTO 함', lt['폐수'] + '개소 — 폐수처리시설 內'],
        ['IWAP 최신 실측', '유입 FT-1101 ' + num(lv['FT-1101'], 1) + ' m³/h · 방류 pH AT-1402 ' + num(lv['AT-1402'], 2) + ' · 집수조 LT-1101 ' + num(lv['LT-1101'], 1) + '% · 방류 FT-1401 ' + num(lv['FT-1401'], 1) + ' m³/h'],
        ['자가측정 (2026-11-15)', 'TOC ' + num(itemsW[2] && itemsW[2].v, 1) + ' / 75 · COD ' + num(w.codFromToc, 1) + ' (TOC×2.5) / 130 · SS ' + num(itemsW[3] && itemsW[3].v, 1) + ' · pH ' + num(itemsW[0] && itemsW[0].v, 1)],
        ['IWAP 이상 징후', '경고 ' + ((DP2() && DP2().iwap && DP2().iwap.findings && DP2().iwap.findings.warning) || 1) + '건 · 주의 ' + ((DP2() && DP2().iwap && DP2().iwap.findings && DP2().iwap.findings.caution) || 2) + '건 (' + upd + ')']
      ],
      note: equip.note || 'IWAP 폐수처리장 실측 · 설비이력 773건 기준.' });

    add({ id: 'gas', zone: 'gas', name: '가스저장소·LN2·스크러버', sub: 'VMB 10 · LN2 안전밸브 11 · 단독용기 62 · 캐비닛 32', status: 'caution', value: 'VMB ' + (vmb.count || 10) + ' · LN2 PSV ' + ps['가스'],
      updated: '2026-12-30', src: 'E-ENGINE DP2 가스 상세(2026-07-06) · 안전밸브 11개소 현장 확정(2026-12-30)', kind: '스냅샷',
      tap: [22.0, 0.5, 11.8], ring: { x: 12.6, z: 6.8, r: 9.4 },
      rows: [
        ['단독용기(봄베)', (gasTot.cylN || 62) + '개 — 감지기 ' + (gasTot.cylDet || 0) + ' (W1 ' + w1.cyl + ' · SLC ' + slc.cyl + ')'],
        ['가스캐비닛', (gasTot.cabN || 32) + '개 — 감지기 ' + (gasTot.cabDet || 114) + ' (W1 ' + w1.cab + ' / ' + w1.cabDet + ' · SLC ' + slc.cab + ' / ' + slc.cabDet + ')'],
        ['VMB', (vmb.count || 10) + '기 — ' + (vmb.loc || 'SLC동 4F FAB VMB 블록도') + ' · ' + (vmb.gases || []).join(' · ')],
        ['LN2 저장탱크', (ln2.cap || '40 Ton (허가 29 Ton)') + ' · 설계 ' + (ln2.design || '1.72 MPa') + ' · 운전 ' + (ln2.op || '8 bar') + ' · 재고 ' + (ln2.level || '30~90%') + ' · 기체환산 ' + (ln2.eq || '23,180 Nm³')],
        ['LN2 안전밸브', ps['가스'] + '개소 — 정상 9 · 제외 2 (No.9·10 필터 라인 오염위험) · 점검 2025-11-20'],
        ['1차 스크러버', (scr.cap || '500 SLM') + ' · ' + (scr.power || '24 kW') + ' · Auto 모드 (Supply Water Flow Error 등 알람 대응)'],
        ['가스 사용장비', ((gas.detail && gas.detail.equip && gas.detail.equip.total) || 197) + '대 — 유휴 ' + ((gas.detail && gas.detail.equip && gas.detail.equip.idle) || 32) + ' · 독성 ' + ((gas.detail && gas.detail.equip && gas.detail.equip.toxic) || 12)],
        ['용기 점검', ((gas.detail && gas.detail.cylCheck && gas.detail.cylCheck.total) || 145) + '행 (2026-06-29) — SLC 4F 53 · SLC 3F 42 · W1 50'],
        ['LOTO 함', lt['가스'] + '개소 — SLC_FAB_4F · SLC_FAB_3F · SLC_가스실_3F · SLC_B2F']
      ],
      note: gas.note || 'E-ENGINE DP2 가스 상세(2026-07-06) · 안전밸브 11개소·LOTO 4개소 현장 확정(2026-12-30).' });

    add({ id: 'air', zone: 'air', name: '대기방지시설', sub: '방지시설 5기 · 설비카드 57대 · MCC Panel LOTO 1개소', status: 'ok', value: '5기 · 카드 ' + (air.cards || 57) + '대',
      updated: meta.asofAir || '2026-07-08', src: 'E-ENGINE DP2 대기 덕트(2026-07-08) · 일반배기·폐수(2026-01-04) · 납땜후드(2026-04-16)', kind: '스냅샷',
      tap: [0.9, 0.4, -4.2], ring: { x: 7.0, z: -2.5, r: 6.2 },
      rows: [
        ['방지시설', (air.units || []).length + '기 — 방-3·4·5 (W1 옥상) · 방-6·7 (W5 B1F)'],
        ['대기방지 설비카드', (air.cards || 57) + '대 · 이력 ' + (air.hist || 638) + '건'],
        ['후드·덕트(대기)', (air.total || 94) + '행 — 가동 ' + (air.on || 88) + ' · 정지 ' + (air.off || 1) + ' · W5 ' + (air.w5 || 5)],
        ['일반배기', (air.general || 76) + '행 (가동 ' + (air.generalOn || 74) + ' · 예정 ' + (air.generalSched || 2) + ')'],
        ['폐수 배기 / 납땜후드', (air.ww || 79) + '행 / ' + (air.solder || 20) + '행 (가동 ' + (air.solderOn || 15) + ' · 정지 ' + (air.solderOff || 5) + ')'],
        ['층별 대기', 'B1F 30 · 6F 25 · 5F 16 · 3F 11 · 4F 5 · 2F 1 · B2F 1 · W5B1F 5'],
        ['안전밸브', ps['대기'] + '개소 — 대기 방지시설 57대 안전변 없음'],
        ['LOTO 함', lt['대기'] + '개소 — 대기방지시설 MCC Panel']
      ],
      note: air.note || 'E-ENGINE DP2 대기방지·일반배기·폐수 덕트 목록 기준.' });

    add({ id: 'ut', zone: 'ut', name: 'UT (CDA · PCW · 냉동기 · PV)', sub: '카드 21대 · 안전밸브 3개소 · 인입 158개소', status: 'ok', value: (ut.cards || 21) + '대 · PSV ' + ps['UT'],
      updated: '2024-06-28', src: 'E-ENGINE DP2 UT 카드 21대 · 일일점검 기준 · IWAP PSV 3개소(2024-06-28 정상)', kind: '스냅샷',
      tap: [22.0, 3.2, -2.5], ring: { x: 22.0, z: -2.5, r: 3.6 },
      rows: [
        ['UT 설비이력 카드', (ut.cards || 21) + '대 · 이력 ' + (ut.hist || 221) + '건 · SPEC ' + (ut.specCount || 4) + '행'],
        ['인입 포인트', (ut.outletsTotal || 158) + '개소 (6F 53 · 5F 24 · 4F 15 · 3F 43 · B1F 20 · B2F 3)'],
        ['안전밸브(PSV)', ps['UT'] + '개소 — AIR RECEIVER TANK 1 · 흡착드라이어 #A 1 · #B 1 (기준 9.7 · 정상 · 점검 2024-06-28)'],
        ['LOTO 함', lt['UT'] + '개소'],
        ['CDA', '오일 80 °C · 공급압 6.0~7.0 · Receiver 6.5~7(PSV 9.7) · Dew Point -90.4 °C'],
        ['PCW', 'Pump 50.3 Hz · 냉수 10~12 °C · 공급 22 °C · 탱크 77.5% · 압력 8.8~8.9'],
        ['냉동기 System', '열교환기 1~3호 출수 9~12 °C · 차압 0.4~0.5 (기준 ≤ 0.8)'],
        ['Process Vacuum', '운전 상태 대기']
      ],
      note: ut.note || 'E-ENGINE DP2 UT 설비이력 카드 21대 · W1동 인입 158개소 기준.' });

    /* ===== 폐수·WWT 공정 설비 (IWAP 실측) ===== */
    add({ id: 'ww-s1101', zone: 'ww', name: '집수조 (S-1101)', sub: 'HF 폐수 집수 · LT-1101', status: 'ok', value: '수위 ' + num(lv['LT-1101'], 1) + ' %',
      updated: upd, src: 'IWAP 운영일지 LT-1101 (스냅샷)', kind: '스냅샷', tap: [-26.0, 2.2, 4.5], ring: { x: -26.0, z: 4.5, r: 2.4 },
      rows: [
        ['수위 (LT-1101)', num(lv['LT-1101'], 1) + ' % — ' + upd],
        ['설비 구분', 'IWAP 폐수처리장 기본 37대 · 유입·이송 (G-1101A/B)'],
        ['안전밸브 / LOTO', 'PSV ' + ps['폐수'] + '개소(폐수 파트) · LOTO ' + lt['폐수'] + '개소(폐수처리시설 內)']
      ], note: 'HF 폐수 집수조 — 수위 실측 스냅샷.' });

    add({ id: 'ww-s1102', zone: 'ww', name: '1·2차 반응·중화조 (S-1102~1105)', sub: 'pH 조정·반응 · AT-1101A/B/C', status: 'ok', value: 'pH ' + num(lv['AT-1101A'], 2) + ' / ' + num(lv['AT-1101B'], 2) + ' / ' + num(lv['AT-1101C'], 2),
      updated: upd, src: 'IWAP 운영일지 AT-1101A/B/C · 교반기 AG-1101~1105', kind: '스냅샷', tap: [-21.0, 2.4, 4.5], ring: { x: -21.0, z: 4.5, r: 2.9 },
      rows: [
        ['pH (AT-1101A/B/C)', num(lv['AT-1101A'], 2) + ' / ' + num(lv['AT-1101B'], 2) + ' / ' + num(lv['AT-1101C'], 2)],
        ['법적 기준', 'pH 5.8 ~ 8.6'],
        ['교반기', 'AG-1101 · AG-1102 · AG-1103 · AG-1104 · AG-1105 (1,750 rpm)'],
        ['기준일', upd]
      ], note: '1·2차 반응·중화조 pH 실측 스냅샷.' });

    add({ id: 'ww-clar', zone: 'ww', name: '응집·침전조 (S-1106·S-1107)', sub: '고액분리 · HF 침전조', status: 'caution', value: '방류 pH ' + num(lv['AT-1402'], 2),
      updated: upd, src: 'IWAP 운영일지 AT-1402 · LT-1501 · RD-1101', kind: '스냅샷', tap: [-15.4, 2.6, 4.5], ring: { x: -15.4, z: 4.5, r: 2.8 },
      rows: [
        ['방류 pH (AT-1402)', num(lv['AT-1402'], 2) + ' (기준 5.8~8.6)'],
        ['슬러지 저류조 (LT-1501)', num(lv['LT-1501'], 1) + ' %'],
        ['스크레이퍼 / 블로워', 'RD-1101 · BL-1601A/B — 59개월↑ 미점검(점검 재개 필요)']
      ], note: '응집·침전 후 방류 pH 스냅샷 · 미점검 설비 포함.' });

    add({ id: 'ww-filt', zone: 'ww', name: '여과기 (C-1401·C-1402)', sub: '샌드 필터 · 활성탄 필터', status: 'caution', value: '점검공백 2대 (G-1402A/B)',
      updated: equip.refDate || '2026-12-15', src: 'IWAP 설비이력 773건 · 점검공백 8대', kind: '스냅샷', tap: [-10.6, 1.9, 4.5], ring: { x: -10.6, z: 4.5, r: 2.8 },
      rows: [
        ['설비', 'C-1401 SAND FILTER · C-1402 A/C FILTER'],
        ['역세척 펌프', 'G-1402A/B — 점검공백 8대 포함 (12개월 이상 점검 이력 없음)'],
        ['점검 상태', '차압·탁도 실시간 태그 미연동 — 점검 주기 관리'],
        ['설비이력 기준일', equip.refDate || '2026-12-15']
      ], note: '여과기 — 미점검 설비 상태 링(주의).' });

    add({ id: 'ww-dew', zone: 'ww', name: '탈수기 (DH-1501)', sub: '필터프레스 · 탈수여액', status: 'caution', value: '미점검 설비 포함',
      updated: equip.refDate || '2026-12-15', src: 'IWAP 설비이력 773건 · 12개월↑ 미점검 19대', kind: '스냅샷', tap: [-6.2, 2.2, 4.5], ring: { x: -6.2, z: 4.5, r: 2.6 },
      rows: [
        ['설비', 'DH-1501 필터프레스'],
        ['탈수여액 펌프', 'G-1503A/B — 62개월 미점검'],
        ['섬프펌프', 'G-1601 · G-1602 — 점검공백 8대'],
        ['운전값', '케이크 함수율 등 실시간 태그 미연동']
      ], note: '탈수기 — 미점검 설비 상태 링(주의).' });

    add({ id: 'ww-out', zone: 'ww', name: '방류수조(재이용수) (S-1401)', sub: '방류펌프 G-1401A/B · AT-1402', status: 'ok', value: 'pH ' + num(lv['AT-1402'], 2) + ' · ' + num(lv['FT-1401'], 1) + ' m³/h',
      updated: upd, src: 'IWAP AT-1402·FT-1401·FT-1101 · 자가측정 2026-11-15', kind: '스냅샷', tap: [-1.9, 2.5, 4.5], ring: { x: -1.9, z: 4.5, r: 2.6 },
      rows: [
        ['방류 pH (AT-1402)', num(lv['AT-1402'], 2) + ' (기준 5.8~8.6)'],
        ['방류유량 (FT-1401)', num(lv['FT-1401'], 1) + ' m³/h'],
        ['유입유량 (FT-1101)', num(lv['FT-1101'], 1) + ' m³/h · 설계 200 m³/d'],
        ['방류펌프', 'G-1401A/B (11 kW · 36 ㎥/hr)'],
        ['자가측정 (2026-11-15)', 'TOC ' + num(itemsW[2] && itemsW[2].v, 1) + ' / 75 · COD ' + num(w.codFromToc, 1) + ' / 130 · SS ' + num(itemsW[3] && itemsW[3].v, 1) + ' · pH ' + num(itemsW[0] && itemsW[0].v, 1)]
      ], note: '방류수조(재이용수) — IWAP 방류 pH·유량 실측 스냅샷.' });

    /* ===== 약품탱크 4기 (D-1701~D-1704) ===== */
    var tx = TANK_X;
    TANKS.forEach(function (t) {
      var pct = tankPct(t.id);
      var low = pct != null && pct < 20;
      add({ id: 'tank-' + t.id, zone: 'ww', name: t.nm, sub: t.id + ' · ' + t.cap + ' · 잔량 ' + num(pct, 2) + '%', status: low ? 'caution' : 'ok',
        value: num(pct, 2) + ' %' + (low ? ' · 보충 확인' : ''),
        updated: upd, src: 'IWAP ' + t.lt + ' 실측(2026-12-17 22:00) · E-ENGINE DP2 약품탱크', kind: '스냅샷',
        tap: [tx[t.id], 4.6, 9.2], ring: { x: tx[t.id], z: 9.2, r: 1.5 },
        rows: [
          ['잔량 (IWAP ' + t.lt + ')', num(pct, 2) + ' %' + (low ? ' — 20% 미만 · 보충 확인 필요' : '')],
          ['용량', t.cap],
          ['용도', t.use],
          ['안전밸브', t.psv],
          ['LOTO 함', '폐수처리시설 內 ' + lt['폐수'] + '개소 (약품탱크 공통)'],
          ['점검 유의', '점검공백·미점검 주입펌프 — ' + t.stale]
        ],
        note: t.id + ' 약품탱크 — IWAP 잔량 실측 스냅샷 · PSV/LOTO 현장 확정(2026-12-30).' });
    });

    /* ===== 가스저장소·LN2·스크러버 ===== */
    add({ id: 'gas-cyl', zone: 'gas', name: '가스 봄베·캐비닛', sub: '봄베 ' + (gasTot.cylN || 62) + '개(감지 ' + (gasTot.cylDet || 0) + ') · 캐비닛 ' + (gasTot.cabN || 32) + '개(감지 ' + (gasTot.cabDet || 114) + ')', status: 'caution', value: '봄베 ' + (gasTot.cylN || 62) + ' · 캐비닛 ' + (gasTot.cabN || 32),
      updated: '2026-07-06', src: 'E-ENGINE DP2 가스 백자료(2026-07-06) · 9개 층 집계', kind: '스냅샷', tap: [4.2, 3.6, 7.4], ring: { x: 4.2, z: 7.4, r: 3.0 },
      rows: [
        ['단독용기(봄베)', (gasTot.cylN || 62) + '개 — 감지기 ' + (gasTot.cylDet || 0) + ' (전 층 0)'],
        ['가스캐비닛', (gasTot.cabN || 32) + '개 — 감지기 ' + (gasTot.cabDet || 114) + '개'],
        ['W1동', '봄베 ' + w1.cyl + '(감지 ' + w1.det + ') · 캐비닛 ' + w1.cab + '(감지 ' + w1.cabDet + ')'],
        ['SLC동', '봄베 ' + slc.cyl + '(감지 ' + slc.det + ') · 캐비닛 ' + slc.cab + '(감지 ' + slc.cabDet + ')'],
        ['용기 점검', ((gas.detail && gas.detail.cylCheck && gas.detail.cylCheck.total) || 145) + '행 (2026-06-29) — SLC 4F 53 · SLC 3F 42 · W1 50'],
        ['가스 사용장비', ((gas.detail && gas.detail.equip && gas.detail.equip.total) || 197) + '대 (유휴 ' + ((gas.detail && gas.detail.equip && gas.detail.equip.idle) || 32) + ' · 독성 ' + ((gas.detail && gas.detail.equip && gas.detail.equip.toxic) || 12) + ')']
      ], note: '단독용기 감지기 0 — 작업 전 산소·유해가스 측정·강제환기 필요.' });

    add({ id: 'gas-vmb', zone: 'gas', name: 'VMB (밸브 매니폴드 박스)', sub: 'SLC동 4F FAB · ' + (vmb.count || 10) + '기', status: 'ok', value: (vmb.count || 10) + '기',
      updated: '2026-07-06', src: 'E-ENGINE DP2 가스 상세 · VMB 블록도(2026-07-06)', kind: '스냅샷', tap: [1.6, 2.8, 10.2], ring: { x: 1.6, z: 10.2, r: 1.5 },
      rows: [
        ['위치', vmb.loc || 'SLC동 4F FAB VMB 블록도'],
        ['수량', (vmb.count || 10) + '기'],
        ['가스', (vmb.gases || []).join(' · ')]
      ], note: 'VMB 10기 — SLC 4F FAB 블록도 기준.' });

    add({ id: 'gas-ln2', zone: 'gas', name: 'LN2 저장탱크', sub: '액화질소 · 안전밸브 ' + ps['가스'] + '개소', status: 'caution', value: 'PSV ' + ps['가스'] + ' · ' + (ln2.cap || '40 Ton').split(' ')[0],
      updated: '2025-11-20', src: 'E-ENGINE DP2 가스 상세 · 안전밸브 현장 확정(2026-12-30·점검 2025-11-20)', kind: '스냅샷', tap: [12.8, 6.0, 7.2], ring: { x: 12.8, z: 7.2, r: 2.3 },
      rows: [
        ['용량', (ln2.cap || '40 Ton (허가 29 Ton)') + ' · 설계 ' + (ln2.design || '1.72 MPa') + ' · 운전 ' + (ln2.op || '8 bar')],
        ['재고', (ln2.level || '30~90%') + ' · 기체환산 ' + (ln2.eq || '23,180 Nm³') + ' · 유지 ' + (ln2.hold || '10.5 h')],
        ['충전', (ln2.fillCycle || '주 2회 (화·금)') + ' · ' + (ln2.fillTeam || '2인 1조')],
        ['안전밸브 11개소', '정상 9 · 제외 2 (No.9·10 필터 라인 오염위험) · 설정압 141~283 psi · 점검 2025-11-20']
      ], note: 'LN2 저장탱크 — 안전밸브 11개소(정상 9·제외 2).' });

    add({ id: 'gas-scrubber', zone: 'gas', name: '1차 스크러버', sub: (scr.cap || '500 SLM') + ' · ' + (scr.power || '24 kW'), status: 'ok', value: (scr.cap || '500 SLM') + ' · ' + (scr.power || '24 kW'),
      updated: '2026-07-06', src: 'E-ENGINE DP2 가스 상세(2026-07-06)', kind: '스냅샷', tap: [18.6, 6.3, 7.2], ring: { x: 18.6, z: 7.2, r: 2.0 },
      rows: [
        ['처리용량', scr.cap || '500 SLM'],
        ['전력', scr.power || '24 kW'],
        ['운전', scr.note || 'Auto 모드 · Supply Water Flow Error 등 알람 대응']
      ], note: '1차 스크러버 — 가스 상세자료 기준.' });

    /* ===== 대기방지시설 5기 ===== */
    var airUnits = air.units || [];
    var air5 = [['방-3', 32, 31, 1], ['방-4', 27, 27, 0], ['방-5', 30, 30, 0], ['방-6', 5, 5, 0], ['방-7', 0, 0, 0]];
    var airX = { '방-3': 1.8, '방-4': 4.3, '방-5': 6.8, '방-6': 9.3, '방-7': 11.8 };
    airUnits.forEach(function (au, i) {
      var stats = air5[i] || null;
      var rows = [
        ['설치위치', au.loc || '—'],
        ['종류', (au.type || '—') + (au.chem ? ' · 운영 약품 ' + au.chem : '')],
        ['관리기준', au.std || '—'],
        ['가동 상태', (au.status || '—') + ' ('
          + (au.hours ? au.hours + 'h' : '—') + ') · ' + (au.cond || '—')],
        ['연결 후드·덕트', au.no === '방-6' || au.no === '방-7' ? '방-6·7 합계 5행 (가동 5 · W5 B1F)' : ((stats ? stats[1] : '—') + '행 (가동 ' + (stats ? stats[2] : '—') + ' · 정지 ' + (stats ? stats[3] : '—') + ')')]
      ];
      if (au.power) rows.push(['전력', au.power]);
      if (au.id) rows.push(['설비번호', au.id]);
      add({ id: 'air-' + au.no.replace('방-', 'b'), zone: 'air', name: au.no + ' 대기방지시설', sub: (au.type || '') + ' · ' + (au.loc || ''), status: 'ok',
        value: (au.status || '정상'), updated: meta.asofAir || '2026-07-08', src: 'E-ENGINE DP2 대기방지시설 5기 운영 현황', kind: '스냅샷',
        tap: [airX[au.no] || (1.8 + i * 2.5), 3.4, -2.5], ring: { x: airX[au.no] || (1.8 + i * 2.5), z: -2.5, r: 1.55 },
        rows: rows, note: (au.no || '') + ' — 대기방지시설 5기 운영 현황.' });
    });

    /* ===== UT (CDA · PCW) ===== */
    add({ id: 'ut-cda', zone: 'ut', name: 'CDA · AIR RECEIVER TANK', sub: '압축공기 · 안전밸브 3개소(UT)', status: 'ok', value: 'PSV ' + ps['UT'] + '개소',
      updated: '2024-06-28', src: 'E-ENGINE DP2 UT 카드 · IWAP 안전밸브 현장 확정(2024-06-28 정상)', kind: '스냅샷', tap: [20.2, 3.0, -0.4], ring: { x: 20.2, z: -0.4, r: 1.6 },
      rows: [
        ['안전밸브(PSV)', 'AIR RECEIVER TANK 1 · 흡착드라이어 #A 1 · #B 1 — 기준 9.7 · 정상 · 2024-06-28'],
        ['일일점검', '오일 80 °C · 공급압 6.0~7.0 · Receiver 6.5~7 · Dew Point -90.4 °C'],
        ['설비 카드', 'CDA-CO-001 A/B · AIR DRYER · AIR RECEIVER TANK 등 (W1 B2F UT기계실)'],
        ['LOTO 함', lt['UT'] + '개소']
      ], note: 'CDA 계통 — UT 안전밸브 3개소.' });

    add({ id: 'ut-pcw', zone: 'ut', name: 'PCW · 냉동기 · Process Vacuum', sub: '냉각수 · 냉동기 · 진공', status: 'ok', value: 'PCW 50.3 Hz',
      updated: '2024-06-28', src: 'E-ENGINE DP2 UT 일일점검 기준 · 설비 카드 21대', kind: '스냅샷', tap: [24.0, 2.8, -0.4], ring: { x: 24.0, z: -0.4, r: 1.9 },
      rows: [
        ['PCW', 'Pump 50.3 Hz · 냉수 10~12 °C · 공급 22 °C · 탱크 77.5% · 압력 8.8~8.9'],
        ['냉동기', '열교환기 1~3호 출수 9~12 °C · 차압 0.4~0.5 (기준 ≤ 0.8)'],
        ['Process Vacuum', '운전 상태 대기'],
        ['설비 카드', 'PCW-FT-001 A/B · PCW-PU-001 A/B · BWT-58 · PCW-HE-001 A/B 등']
      ], note: 'PCW·냉동기·Process Vacuum — UT 일일점검 기준.' });

    return U;
  }

  var UNITS = buildUnits();
  var UNIT_MAP = {};
  UNITS.forEach(function (u) { UNIT_MAP[u.id] = u; });

  function summaryChips() {
    var m = MD() || {}, eq = m.equip || {};
    return [
      '안전밸브 18개소',
      'LOTO 함 6개소',
      'IWAP 설비 ' + (eq.base || 37) + '+' + (eq.ext || 74) + '대',
      'IWAP 스냅샷 ' + snapAt(),
      'E-ENGINE DP2 ' + ((m.meta && m.meta.built) || '2026-12-25')
    ];
  }

  SE.Magok3D = {
    units: UNITS,
    unit: function (id) { return UNIT_MAP[id] || null; },
    summary: function () {
      var m = MD() || {}, eq = m.equip || {};
      return { psv: 18, loto: 6, base: eq.base || 37, ext: eq.ext || 74, records: eq.records || 773,
        stale: (eq.stale || []).length, gap8: (eq.gap8 || []).length, kp: (m.floor && m.floor.kpTotal) || 26,
        outlets: (m.ut && m.ut.outletsTotal) || 158, snapshot: snapAt(), built: (m.meta && m.meta.built) || '2026-12-25' };
    },
    inspectorHtml: function (uid) { return inspectorHtml(uid); }
  };

  function inspectorHtml(uid) {
    var u = UNIT_MAP[uid];
    if (!u) return '';
    var col = STATUS_COL[u.status] || STATUS_COL.ok;
    var rows = (u.rows || []).map(function (r) {
      return '<div class="m3-row"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>';
    }).join('');
    return '<div class="fi-h"><b data-testid="fi-name">' + esc(u.name) + '</b><span class="fi-sub">' + esc(u.sub) + ' · ' + esc(ZONE_LABEL[u.zone] || '') + '</span>' +
      '<span class="hud-chip is-status ' + (STATUS_CLS[u.status] || 'is-normal') + '" data-testid="fi-status" style="color:' + col + '">● ' + esc(STATUS_LABEL[u.status] || '정상') + '</span>' +
      '<button type="button" class="tool-btn fi-close" data-fi-close="1" data-testid="fi-close">✕ 닫기</button></div>' +
      '<div class="fi-grid">' +
        '<div class="fi-cell"><b data-testid="fi-value">' + esc(u.value) + '</b><span>핵심 값 (최신 스냅샷)</span></div>' +
        '<div class="fi-cell"><b>' + esc(u.updated) + '</b><span>마지막 수신(스냅샷)</span></div>' +
        '<div class="fi-cell"><b>' + esc(u.kind || '스냅샷') + '</b><span>데이터 신뢰도 · 실시간 아님</span></div>' +
        '<div class="fi-cell"><b>3D 도식 연동</b><span>구역 · 상태 링 색상 일치</span></div>' +
      '</div>' +
      '<div class="m3-rows" data-testid="fi-rows">' + rows + '</div>' +
      '<div class="m3-sum" data-testid="fi-summary">' + summaryChips().map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' +
      '<div class="fi-basis" data-testid="fi-basis">근거: ' + esc(u.src) + ' · 현재값=최신 스냅샷, 누적·추이는 기간 분석 참고 · 실측 아닌 도식(비실측) 모델 · Advisory Only</div>';
  }

  /* ============================================================
     3D 뷰 생성자 — FacilityView와 동일한 공개 API
     ============================================================ */
  SE.MagokFacilityView = function (container, opts) {
    opts = opts || {};
    var self = {};
    var state = { siteId: opts.siteId || 'E', status: 'caution', statusLabel: '주의', color: '#F4B74B', mode: '3d' };
    var mode = '2d';
    var quality = opts.quality || 'high';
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
    var curPreset = 'overview', camAnim = null;
    var focus2d = '';

    /* ---------- DOM ---------- */
    container.innerHTML = '';
    container.classList.add('fac-container');
    var canvas = document.createElement('canvas');
    canvas.className = 'fac-canvas';
    canvas.setAttribute('aria-label', '3D 마곡사업소 DP2파트 디지털 트윈 (드래그 회전, 휠 줌) — E-ENGINE DP2 · IWAP 최신 데이터 매핑 도식');
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);
    var svgWrap = document.createElement('div');
    svgWrap.className = 'fac-svg-wrap';
    svgWrap.hidden = true;
    container.appendChild(svgWrap);
    var hint = document.createElement('div');
    hint.className = 'fac-hint';
    hint.textContent = '드래그: 회전 · 휠/핀치: 확대·축소 · 클릭: 구역·설비 정보 · 도식(비실측)';
    container.appendChild(hint);

    var T = null;

    function hasWebGL() {
      try {
        var c = document.createElement('canvas');
        var ctx = global.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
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
        var c2 = document.createElement('canvas');
        c2.className = 'fac-canvas'; c2.style.touchAction = 'none';
        container.replaceChild(c2, canvas); canvas = c2;
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !low, alpha: false });
      }
      renderer.setPixelRatio(low ? 1 : Math.min(global.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      if (low) { renderer.toneMapping = THREE.NoToneMapping; }
      else { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; }
      renderer.shadowMap.enabled = !low;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      try { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = !low; } catch (eSm) {}

      var scene = new THREE.Scene();
      scene.background = new THREE.Color(0x081321);
      scene.fog = low ? null : new THREE.Fog(0x081321, 70, 135);

      var camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 260);

      var hemi = new THREE.HemisphereLight(0x9fd4ff, 0x06101f, 1.1);
      scene.add(hemi);
      var dir = new THREE.DirectionalLight(0xe6f2ff, 2.0);
      dir.position.set(22, 40, 26);
      dir.castShadow = !low;
      if (!low) {
        dir.shadow.mapSize.width = 1024; dir.shadow.mapSize.height = 1024;
        dir.shadow.camera.left = -40; dir.shadow.camera.right = 40;
        dir.shadow.camera.top = 30; dir.shadow.camera.bottom = -30;
        dir.shadow.camera.near = 1; dir.shadow.camera.far = 110;
        dir.shadow.bias = -0.0008;
      }
      scene.add(dir);
      var warm = null;
      if (!low) { warm = new THREE.PointLight(0xF05260, 120, 60, 2); warm.position.set(-18, 8, 8); scene.add(warm); }

      /* 지반 */
      var groundMat = new THREE.MeshStandardMaterial({ color: 0x0a1b33, metalness: 0.5, roughness: 0.6 });
      var ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), groundMat);
      ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, 1); ground.receiveShadow = true;
      scene.add(ground);
      var grid = new THREE.GridHelper(100, 50, 0x1f4f78, 0x112d4c);
      grid.position.set(0, 0.01, 1); grid.material.transparent = true; grid.material.opacity = 0.4;
      scene.add(grid);

      /* ---------- 지오메트리 병합 빌더 (유닛당 1 메시 → 드로우콜 경량화) ---------- */
      function Mat4(THREE, x, y, z, rx, ry, rz) {
        var m = new THREE.Matrix4();
        var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
        m.compose(new THREE.Vector3(x || 0, y || 0, z || 0), q, new THREE.Vector3(1, 1, 1));
        return m;
      }
      function Builder(THREE) { this.parts = []; }
      Builder.prototype.add = function (geo, x, y, z, color, rx, ry, rz) {
        this.parts.push({ g: geo, m: Mat4(THREE, x, y, z, rx, ry, rz), c: new THREE.Color(color) });
        return this;
      };
      Builder.prototype.box = function (w, h, d, x, y, z, color, ry) {
        return this.add(new THREE.BoxGeometry(w, h, d), x, y, z, color, 0, ry || 0, 0);
      };
      Builder.prototype.cyl = function (rt, rb, h, seg, x, y, z, color, rx, rz) {
        return this.add(new THREE.CylinderGeometry(rt, rb, h, seg || 12), x, y, z, color, rx || 0, 0, rz || 0);
      };
      Builder.prototype.sphere = function (r, x, y, z, color, sy) {
        var g = new THREE.SphereGeometry(r, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2);
        this.parts.push({ g: g, m: Mat4(THREE, x, y, z), c: new THREE.Color(color), sy: sy || 0.6 });
        return this;
      };
      Builder.prototype.build = function () {
        var pos = [], nrm = [], col = [];
        var v = new THREE.Vector3(), nv = new THREE.Vector3(), nm = new THREE.Matrix3();
        for (var i = 0; i < this.parts.length; i++) {
          var p = this.parts[i], g = p.g;
          var src = g.index ? g.toNonIndexed() : g;
          var pa = src.attributes.position, na = src.attributes.normal;
          nm.getNormalMatrix(p.m);
          var m = p.m;
          if (p.sy) { var s = new THREE.Matrix4().makeScale(1, p.sy, 1); m = p.m.clone().multiply(s); nm.getNormalMatrix(m); }
          for (var k = 0; k < pa.count; k++) {
            v.fromBufferAttribute(pa, k).applyMatrix4(m); pos.push(v.x, v.y, v.z);
            if (na) { nv.fromBufferAttribute(na, k).applyMatrix3(nm).normalize(); nrm.push(nv.x, nv.y, nv.z); } else nrm.push(0, 1, 0);
            col.push(p.c.r, p.c.g, p.c.b);
          }
          if (src !== g && src.dispose) src.dispose();
          g.dispose();
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        return geo;
      };

      var unitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.3 });
      var unitMatLow = unitMat;

      /* ---------- 구역·설비 지오메트리 ---------- */
      function buildW1(B) {
        var cx = -15.5, cz = -9.5, w = 9, d = 6, h = 1.12, y0 = 0.28;
        B.box(w + 2.8, 0.22, d + 2.8, cx, 0.11, cz, 0x12335c);                       /* 패드 */
        B.box(w, 0.34, d, cx, 0.42, cz, 0x1a3a63);
        var fl = ['B2F', 'B1F', '2F', '3F', '4F', '5F', '6F'];
        for (var i = 0; i < 7; i++) {
          var yy = y0 + i * h;
          var c = i === 6 ? 0x24528a : (i <= 1 ? 0x152f52 : 0x1d3b6d);
          B.box(w, h - 0.12, d, cx, yy + (h - 0.12) / 2, cz, c);
          B.box(w + 0.3, 0.08, d + 0.3, cx, yy, cz, 0x3d86f7);
          B.box(w + 0.08, 0.1, 0.08, cx, yy + h * 0.6, cz + d / 2 + 0.03, 0xbfe4ff);
          B.box(0.08, 0.1, d + 0.08, cx + w / 2 + 0.03, yy + h * 0.6, cz, 0xbfe4ff);
        }
        var top = y0 + 7 * h;
        B.box(w + 0.4, 0.16, d + 0.4, cx, top + 0.08, cz, 0x31558c);
        B.box(w * 0.3, 0.5, d * 0.3, cx - w * 0.18, top + 0.4, cz - d * 0.1, 0x2a4b7c);
        B.cyl(0.26, 0.3, 1.4, 10, cx + w * 0.2, top + 0.86, cz + d * 0.1, 0x8ea7c9);
        /* W5 B1F 3DP실험실2 (방-6·7 집진 5대 · 26번째 키포인트) */
        B.box(2.8, 1.35, 2.4, -8.4, 0.98, -13.2, 0x1d3b6d);
        B.box(3.0, 0.12, 2.6, -8.4, 1.72, -13.2, 0xffb54a);
      }
      function buildSlc(B) {
        var cx = 14.0, cz = -9.5, w = 8, d = 5.2, h = 1.05, y0 = 0.28;
        B.box(w + 2.8, 0.22, d + 2.8, cx, 0.11, cz, 0x12335c);
        B.box(w, 0.34, d, cx, 0.42, cz, 0x1a3a63);
        var lv = [
          { lbl: 'B2F', c: 0x152f52, half: false },
          { lbl: '2F', c: 0x1d3b6d, half: false },
          { lbl: '3F', c: 0x1d3b6d, half: true },
          { lbl: '4F', c: 0x24528a, half: false }
        ];
        for (var i = 0; i < 5; i++) {
          var yy = y0 + i * h;
          var L = lv[i < 3 ? (i === 0 ? 0 : i - 1) : 3];
          if (i === 2) {
            B.box(w / 2 - 0.12, h - 0.12, d, cx - w / 4, yy + (h - 0.12) / 2, cz, 0x1f4a7e);
            B.box(w / 2 - 0.12, h - 0.12, d, cx + w / 4, yy + (h - 0.12) / 2, cz, 0x5a4318);
          } else {
            B.box(w, h - 0.12, d, cx, yy + (h - 0.12) / 2, cz, L.c);
          }
          B.box(w + 0.3, 0.08, d + 0.3, cx, yy, cz, 0x3d86f7);
          B.box(w + 0.06, 0.1, 0.08, cx, yy + h * 0.6, cz + d / 2 + 0.03, 0xbfe4ff);
          if (i === 4 || i === 3) B.box(0.8, 0.22, 0.08, cx + w / 2 - 1.0, yy + h * 0.28, cz + d / 2 + 0.05, 0xffb54a);
        }
        var top = y0 + 5 * h;
        B.box(w + 0.4, 0.16, d + 0.4, cx, top + 0.08, cz, 0x31558c);
        B.box(w * 0.26, 0.45, d * 0.3, cx - w * 0.18, top + 0.38, cz, 0x2a4b7c);
      }
      function buildWwPad(B) {
        B.box(28.4, 0.2, 11.4, -15.0, 0.1, 6.2, 0x11294c);
        B.box(28.8, 0.1, 0.3, -15.0, 0.22, 1.05, 0x3d86f7);
        B.box(28.8, 0.1, 0.3, -15.0, 0.22, 11.35, 0x3d86f7);
      }
      function buildTankBox(cx, cz, w, d, h, col) {
        return function (B) {
          B.box(w, h, d, cx, 0.28 + h / 2, cz, col);
          B.box(w - 0.5, 0.14, d - 0.5, cx, 0.28 + h + 0.05, cz, 0x1b7f99);
          B.box(w + 0.16, 0.1, d + 0.16, cx, 0.28 + h + 0.02, cz, 0x8ea9c4);
        };
      }
      function buildClar(B) {
        var cx = -15.4, cz = 4.5;
        B.cyl(2.0, 2.0, 1.9, 24, cx, 0.28 + 0.95, cz, 0x3f6aa3);
        B.cyl(1.8, 1.8, 0.12, 24, cx, 0.28 + 1.9, cz, 0x1b7f99);
        B.cyl(0.16, 0.16, 1.2, 8, cx, 0.28 + 2.4, cz, 0xb9c8e4);
        B.box(3.9, 0.12, 0.3, cx, 0.28 + 2.1, cz, 0xb9c8e4);
      }
      function buildFilt(B) {
        var cx = -10.6, cz = 4.5;
        B.box(3.4, 0.9, 3.2, cx, 0.28 + 0.45, cz, 0x2a4468);
        B.box(0.3, 1.5, 3.2, cx - 1.5, 0.28 + 0.75, cz, 0x35557f);
        B.box(0.3, 1.5, 3.2, cx + 1.5, 0.28 + 0.75, cz, 0x35557f);
        B.cyl(0.26, 0.26, 3.2, 10, cx, 0.28 + 1.7, cz - 0.6, 0x6f9bd6, 0, Math.PI / 2);
        B.cyl(0.26, 0.26, 3.2, 10, cx, 0.28 + 1.7, cz + 0.6, 0x6f9bd6, 0, Math.PI / 2);
      }
      function buildDew(B) {
        var cx = -6.2, cz = 4.5;
        B.box(3.6, 1.5, 2.6, cx, 0.28 + 0.75, cz, 0x4a3a16);
        for (var i = 0; i < 7; i++) B.box(0.2, 1.35, 2.1, cx - 1.5 + i * 0.5, 0.28 + 0.72, cz, 0xd9b24a);
        B.box(3.8, 0.18, 0.22, cx, 0.28 + 1.62, cz + 0.8, 0xffd23f);
        B.box(3.8, 0.18, 0.22, cx, 0.28 + 1.62, cz - 0.8, 0xffd23f);
      }
      function buildOut(B) {
        var cx = -1.9, cz = 4.5;
        B.box(3.4, 1.9, 3.4, cx, 0.28 + 0.95, cz, 0x1d3b6d);
        B.box(3.5, 0.12, 3.5, cx, 0.28 + 1.95, cz, 0x8ea9c4);
        B.box(2.0, 0.16, 0.08, cx, 0.28 + 1.5, cz + 1.74, 0x9fd0ff);
        B.cyl(0.36, 0.36, 0.8, 12, cx - 0.8, 0.28 + 0.4, cz + 2.3, 0x6cabff);
        B.cyl(0.36, 0.36, 0.8, 12, cx + 0.8, 0.28 + 0.4, cz + 2.3, 0x6cabff);
      }
      function buildChemTank(t, i) {
        return function (B) {
          var x = TANK_X[t.id];
          var z = 9.2, h = 3.0, r = 1.05, cols = [0xf3b200, 0x6fd3f7, 0xc2702a, 0xaab4c0];
          var col = cols[i] || 0xf3b200;
          var pct = tankPct(t.id); pct = pct == null ? 0 : Math.max(4, Math.min(100, pct));
          B.box(2.7, 0.16, 2.7, x, 0.3, z, 0x16325a);
          B.cyl(r, r, h, 20, x, 0.3 + h / 2, z, col);
          B.sphere(r, x, 0.3 + h, z, col, 0.45);
          B.box(0.16, 2.3, 0.08, x + r + 0.12, 1.45, z, 0x0a1730);
          B.box(0.12, 2.3 * pct / 100, 0.1, x + r + 0.14, 0.3 + 2.3 * pct / 100 / 2, z, col);
        };
      }
      function buildGasPad(B) {
        B.box(25.0, 0.2, 11.6, 12.75, 0.1, 6.75, 0x11294c);
        B.box(25.4, 0.1, 0.3, 12.75, 0.22, 1.1, 0x3d86f7);
        B.box(25.4, 0.1, 0.3, 12.75, 0.22, 12.4, 0x3d86f7);
      }
      function buildGasCyl(B) {
        var x = 4.2, z = 7.4;
        B.box(4.8, 0.26, 2.8, x, 0.3, z, 0x3a2a10);
        B.box(0.16, 1.9, 2.6, x - 2.3, 1.3, z, 0x8a6a2a);
        B.box(0.16, 1.9, 2.6, x + 2.3, 1.3, z, 0x8a6a2a);
        B.box(4.7, 0.14, 2.6, x, 2.28, z, 0x8a6a2a);
        for (var rr = 0; rr < 2; rr++) for (var cc = 0; cc < 6; cc++) {
          var bx = x - 1.75 + cc * 0.7, bz = z - 0.6 + rr * 1.2;
          B.cyl(0.17, 0.17, 1.5, 8, bx, 1.18, bz, 0xffb54a);
          B.cyl(0.075, 0.075, 0.22, 6, bx, 2.04, bz, 0x9aa6b8);
        }
        B.box(1.4, 1.7, 0.95, x - 1.5, 1.35, z + 2.2, 0x27466f);
        B.box(1.4, 1.7, 0.95, x + 0.5, 1.35, z + 2.2, 0x27466f);
        B.box(1.1, 0.7, 0.06, x - 1.5, 1.55, z + 2.7, 0x9fd0ff);
        B.box(1.1, 0.7, 0.06, x + 0.5, 1.55, z + 2.7, 0x9fd0ff);
        B.box(4.7, 0.1, 0.12, x, 2.5, z + 1.35, 0xff4a5c);
      }
      function buildVmb(B) {
        var x = 1.6, z = 10.2;
        B.box(2.2, 0.2, 1.5, x, 0.3, z, 0x16325a);
        B.box(1.7, 1.9, 1.15, x, 1.35, z, 0x27466f);
        B.box(1.5, 0.5, 0.06, x, 1.7, z + 0.6, 0x9fd0ff);
        B.box(0.4, 0.4, 0.06, x - 0.5, 1.05, z + 0.6, 0xffb54a);
        B.box(0.4, 0.4, 0.06, x + 0.5, 1.05, z + 0.6, 0x5fd67a);
      }
      function buildLn2(B) {
        var x = 12.8, z = 7.2;
        B.box(4.2, 0.22, 4.2, x, 0.3, z, 0x16325a);
        B.cyl(1.5, 1.5, 4.4, 24, x, 0.3 + 2.2, z, 0xcfe0f7);
        B.sphere(1.5, x, 0.3 + 4.4, z, 0xcfe0f7, 0.5);
        B.cyl(1.65, 1.65, 0.22, 24, x, 0.42, z, 0x8ea7c9);
        B.box(0.1, 3.6, 0.5, x - 1.55, 2.1, z, 0x9fb8e0);
        B.cyl(0.14, 0.14, 1.5, 8, x + 1.0, 5.6, z, 0x4f8fe0);
      }
      function buildScrub(B) {
        var x = 18.6, z = 7.2;
        B.box(3.6, 0.22, 3.6, x, 0.3, z, 0x16325a);
        B.cyl(1.15, 1.15, 5.2, 22, x, 0.3 + 2.6, z, 0x9fb8e0);
        B.cyl(1.3, 1.3, 0.1, 22, x, 0.3 + 1.6, z, 0x3d86f7);
        B.cyl(1.3, 1.3, 0.1, 22, x, 0.3 + 2.8, z, 0x3d86f7);
        B.cyl(1.3, 1.3, 0.1, 22, x, 0.3 + 4.0, z, 0x3d86f7);
        B.cyl(0.28, 0.32, 1.4, 12, x, 0.3 + 5.2 + 0.6, z, 0x8ea7c9);
        B.box(1.1, 1.0, 1.1, x - 1.8, 0.8, z + 0.6, 0x6cabff);
      }
      function buildAirPad(B) {
        B.box(14.0, 0.2, 5.2, 7.0, 0.1, -2.5, 0x11294c);
        B.box(14.4, 0.1, 0.28, 7.0, 0.22, -5.0, 0x3d86f7);
        /* MCC Panel (LOTO 함 1개소) */
        B.box(1.0, 1.4, 0.55, 7.0, 0.9, -0.5, 0xffd23f);
        B.box(0.8, 0.4, 0.06, 7.0, 1.15, -0.2, 0x0a1730);
      }
      function buildAirUnit(x) {
        return function (B) {
          B.box(2.0, 1.5, 2.3, x, 0.28 + 0.75, -2.5, 0x1d3b6d);
          B.box(2.1, 0.12, 2.4, x, 0.28 + 1.52, -2.5, 0x8ea9c4);
          B.cyl(0.24, 0.28, 1.7, 10, x, 0.28 + 1.5 + 0.85, -2.5, 0x8ea7c9);
          B.box(1.4, 0.14, 0.06, x, 0.28 + 0.9, -1.32, 0x35D9FF);
        };
      }
      function buildUt(B) {
        var x = 22.0, z = -2.5;
        B.box(6.2, 0.22, 4.6, x, 0.11, z, 0x12335c);
        B.box(5.0, 2.2, 3.6, x, 1.4, z, 0x1d3b6d);
        B.box(5.1, 0.14, 3.7, x, 2.55, z, 0x8ea9c4);
        B.box(3.6, 0.12, 0.06, x, 1.7, z + 1.84, 0x9fd0ff);
        B.cyl(0.34, 0.4, 1.8, 12, x - 1.8, 2.6 + 0.9, z, 0x8ea7c9);
        B.box(1.2, 1.2, 1.2, x + 1.6, 3.2, z, 0x6cabff);
      }
      function buildUtCda(B) {
        var x = 20.2, z = -0.4;
        B.box(2.0, 0.2, 1.8, x, 0.3, z, 0x16325a);
        B.cyl(0.8, 0.8, 2.4, 18, x, 0.3 + 1.2, z, 0x6f9bd6);
        B.sphere(0.8, x, 0.3 + 2.4, z, 0x6f9bd6, 0.5);
        B.box(1.0, 1.2, 0.9, x + 1.7, 0.9, z, 0x27466f);
      }
      function buildUtPcw(B) {
        var x = 24.2, z = -0.4;
        B.box(3.4, 0.2, 1.8, x + 0.5, 0.3, z, 0x16325a);
        B.cyl(0.7, 0.7, 2.0, 18, x - 0.2, 0.3 + 1.0, z, 0x3f6aa3);
        B.cyl(0.7, 0.7, 2.0, 18, x + 1.4, 0.3 + 1.0, z, 0x3f6aa3);
        B.box(1.2, 1.3, 1.3, x + 3.0, 0.95, z, 0x6cabff);
      }

      var BUILDERS = {
        'w1': buildW1, 'slc': buildSlc, 'ww': buildWwPad,
        'ww-s1101': buildTankBox(-26.0, 4.5, 3.4, 3.4, 1.6, 0x3a5c8f),
        'ww-s1102': buildTankBox(-21.0, 4.5, 4.2, 3.4, 1.8, 0x3a5c8f),
        'ww-clar': buildClar, 'ww-filt': buildFilt, 'ww-dew': buildDew, 'ww-out': buildOut,
        'tank-D-1701': buildChemTank(TANKS[0], 0), 'tank-D-1702': buildChemTank(TANKS[1], 1),
        'tank-D-1703': buildChemTank(TANKS[2], 2), 'tank-D-1704': buildChemTank(TANKS[3], 3),
        'gas': buildGasPad, 'gas-cyl': buildGasCyl, 'gas-vmb': buildVmb, 'gas-ln2': buildLn2, 'gas-scrubber': buildScrub,
        'air': buildAirPad,
        'air-b3': buildAirUnit(1.8), 'air-b4': buildAirUnit(4.3), 'air-b5': buildAirUnit(6.8), 'air-b6': buildAirUnit(9.3), 'air-b7': buildAirUnit(11.8),
        'ut': buildUt, 'ut-cda': buildUtCda, 'ut-pcw': buildUtPcw
      };

      /* 유닛 메시 생성 (유닛당 1 드로우콜) */
      var unitMeshes = [];
      UNITS.forEach(function (u) {
        var fn = BUILDERS[u.id];
        if (!fn) return;
        var b = new Builder(THREE);
        fn(b);
        var geo = b.build();
        var mesh = new THREE.Mesh(geo, unitMat);
        mesh.userData.unitId = u.id;
        mesh.castShadow = !low; mesh.receiveShadow = true;
        mesh.name = 'M3-' + u.id;
        scene.add(mesh);
        unitMeshes.push(mesh);
        selectables.push(mesh);
      });

      /* 장식 도로 (1 메시) */
      var dB = new Builder(THREE);
      dB.box(80, 0.04, 1.8, 0, 0.02, 15.5, 0x10284e);
      dB.box(1.6, 0.04, 44, -0.9, 0.02, 0.0, 0x10284e);
      dB.box(1.6, 0.04, 44, 28.0, 0.02, 0.0, 0x10284e);
      var decor = new THREE.Mesh(dB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05 }));
      scene.add(decor);

      /* ---------- 라벨 스프라이트 ---------- */
      function makeLabel(text, sub, color, sx, sy) {
        var c = document.createElement('canvas'); c.width = 512; c.height = 128;
        var ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 512, 128);
        var r = 18;
        ctx.beginPath(); ctx.moveTo(r, 6); ctx.lineTo(512 - r, 6); ctx.quadraticCurveTo(506, 6, 506, 6 + r);
        ctx.lineTo(506, 122 - r); ctx.quadraticCurveTo(506, 122, 512 - r, 122);
        ctx.lineTo(r, 122); ctx.quadraticCurveTo(6, 122, 6, 122 - r);
        ctx.lineTo(6, 6 + r); ctx.quadraticCurveTo(6, 6, r, 6); ctx.closePath();
        ctx.fillStyle = 'rgba(6,17,34,0.9)'; ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = color || '#35D9FF'; ctx.stroke();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#F4F7FB'; ctx.font = '800 38px "Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
        ctx.fillText(String(text || ''), 256, sub ? 50 : 64);
        if (sub) { ctx.fillStyle = '#a9c9e6'; ctx.font = '700 21px "Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif'; ctx.fillText(String(sub), 256, 94); }
        var tex = new THREE.CanvasTexture(c);
        if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
        var sp = new THREE.Sprite(mat);
        sp.scale.set(sx || 5.4, sy || 1.35, 1);
        sp.renderOrder = 20;
        return sp;
      }
      var labelAnchors = {
        'w1': { text: 'W1동 6F~B2F', sub: '7개 층 · KP 26 · 인입 158', color: STATUS_COL.caution, pos: [-15.5, 9.9, -9.5], sx: 7.6, sy: 1.9 },
        'slc': { text: 'SLC동 B2F~4F', sub: '봄베 45 · 캐비닛 16 · LOTO 4', color: STATUS_COL.caution, pos: [14.0, 7.6, -9.5], sx: 7.4, sy: 1.85 },
        'ww': { text: '폐수·WWT', sub: '설비 37+74 · PSV 4 · LOTO 1', color: STATUS_COL.warn, pos: [-15.0, 5.6, 1.2], sx: 7.2, sy: 1.8 },
        'gas': { text: '가스저장소 · LN2 · 스크러버', sub: 'VMB 10 · LN2 PSV 11 · 봄베 62', color: STATUS_COL.caution, pos: [12.7, 8.2, 7.0], sx: 8.2, sy: 2.05 },
        'air': { text: '대기방지시설', sub: '5기 · 카드 57대 · MCC LOTO 1', color: STATUS_COL.ok, pos: [7.0, 5.7, -2.5], sx: 7.0, sy: 1.75 },
        'ut': { text: 'UT', sub: '21대 · PSV 3 · 인입 158', color: STATUS_COL.ok, pos: [22.0, 5.4, -2.5], sx: 5.8, sy: 1.45 }
      };
      var smallAnchors = [
        { id: 'tank-D-1701', text: 'H₂SO₄ ' + num(tankPct('D-1701'), 2) + '%', pos: [-26.0, 4.75, 9.2], color: tankPct('D-1701') < 20 ? STATUS_COL.caution : STATUS_COL.ok, sx: 3.6, sy: 0.9 },
        { id: 'tank-D-1702', text: 'NaOH ' + num(tankPct('D-1702'), 2) + '%', pos: [-22.2, 4.75, 9.2], color: tankPct('D-1702') < 20 ? STATUS_COL.caution : STATUS_COL.ok, sx: 3.6, sy: 0.9 },
        { id: 'tank-D-1703', text: 'FeCl₃ ' + num(tankPct('D-1703'), 2) + '%', pos: [-18.4, 4.75, 9.2], color: STATUS_COL.ok, sx: 3.6, sy: 0.9 },
        { id: 'tank-D-1704', text: 'CaCl₂ ' + num(tankPct('D-1704'), 2) + '%', pos: [-14.6, 4.75, 9.2], color: STATUS_COL.ok, sx: 3.6, sy: 0.9 },
        { id: 'air-b3', text: '방-3', pos: [1.8, 3.6, -2.5], color: STATUS_COL.ok, sx: 1.9, sy: 0.48 },
        { id: 'air-b4', text: '방-4', pos: [4.3, 3.6, -2.5], color: STATUS_COL.ok, sx: 1.9, sy: 0.48 },
        { id: 'air-b5', text: '방-5', pos: [6.8, 3.6, -2.5], color: STATUS_COL.ok, sx: 1.9, sy: 0.48 },
        { id: 'air-b6', text: '방-6', pos: [9.3, 3.6, -2.5], color: STATUS_COL.ok, sx: 1.9, sy: 0.48 },
        { id: 'air-b7', text: '방-7', pos: [11.8, 3.6, -2.5], color: STATUS_COL.ok, sx: 1.9, sy: 0.48 }
      ];
      Object.keys(labelAnchors).forEach(function (id) {
        var a = labelAnchors[id];
        var sp = makeLabel(a.text, a.sub, a.color, a.sx, a.sy);
        sp.position.set(a.pos[0], a.pos[1], a.pos[2]);
        sp.userData.unitId = id;
        scene.add(sp); selectables.push(sp);
      });
      smallAnchors.forEach(function (a) {
        var sp = makeLabel(a.text, '', a.color, a.sx, a.sy);
        sp.position.set(a.pos[0], a.pos[1], a.pos[2]);
        sp.userData.unitId = a.id;
        scene.add(sp); selectables.push(sp);
      });

      /* ---------- 상태 링 (InstancedMesh 1 드로우콜 — 미점검/주의/정상) ---------- */
      var ringDefs = UNITS.filter(function (u) { return u.ring; });
      var ringGeo = new THREE.TorusGeometry(1, 0.055, 6, 22);
      var ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 });
      var rings = new THREE.InstancedMesh(ringGeo, ringMat, ringDefs.length);
      rings.frustumCulled = false;
      var rDummy = new THREE.Object3D();
      var ringStatus = { ok: 0, caution: 0, warn: 0 };
      ringDefs.forEach(function (u, i) {
        var rg = u.ring;
        rDummy.position.set(rg.x, 0.05 + (i % 6) * 0.006, rg.z);
        rDummy.rotation.set(-Math.PI / 2, 0, 0);
        rDummy.scale.set(rg.r, rg.r, 1);
        rDummy.updateMatrix();
        rings.setMatrixAt(i, rDummy.matrix);
        var hex = STATUS_HEX[u.status] || STATUS_HEX.ok;
        rings.setColorAt(i, new THREE.Color(hex));
        if (ringStatus[u.status] != null) ringStatus[u.status]++;
      });
      rings.instanceMatrix.needsUpdate = true;
      if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      scene.add(rings);

      /* ---------- 카메라 상태 ---------- */
      var view = { theta: 0.34, phi: 0.95, radius: 52, target: new THREE.Vector3(0.0, 2.4, 2.0) };
      var viewTarget = { theta: 0.34, phi: 0.95, radius: 52 };
      var dragging = false, pointers = {}, pinchDist = 0, lastInteract = 0, downInfo = null;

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
      function focusUnit(uid, animate) {
        var u = UNIT_MAP[uid]; if (!u) return;
        if (VIEW_PRESETS[uid]) { applyPreset(uid, animate); return; }
        var p = VIEW_PRESETS[u.zone] || VIEW_PRESETS.overview;
        curPreset = VIEW_PRESETS[u.zone] ? u.zone : 'overview';
        lastInteract = performance.now();
        var to = { theta: p.theta, phi: p.phi, radius: Math.max(10, (u.ring ? u.ring.r * 5.2 : 12)), tx: u.tap[0], ty: u.tap[1], tz: u.tap[2] };
        if (animate === false) {
          camAnim = null; view.theta = to.theta; view.phi = to.phi; view.radius = to.radius; view.target.set(to.tx, to.ty, to.tz);
          viewTarget.theta = to.theta; viewTarget.phi = to.phi; viewTarget.radius = to.radius;
        } else {
          camAnim = { t0: performance.now(), dur: 620, from: { theta: view.theta, phi: view.phi, radius: view.radius, x: view.target.x, y: view.target.y, z: view.target.z }, to: to };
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
          var hits = ray.intersectObjects(selectables, false);
          if (!hits || !hits.length) return;
          var o = hits[0].object, uid = '';
          for (var g = 0; g < 8 && o; g++) { if (o.userData && o.userData.unitId) { uid = o.userData.unitId; break; } o = o.parent; }
          if (!uid) return;
          selectedUnit = uid;
          focusUnit(uid, true);
          try { onSelect(uid, UNIT_MAP[uid] || null); } catch (eS) {}
        } catch (e) {}
      }

      function applyCamera() {
        var aspect = camera.aspect || 1.6;
        var fit = SE.clamp(1.9 / Math.max(0.75, aspect), 1, 1.5);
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
          var ids = Object.keys(pointers); var a = pointers[ids[0]], b = pointers[ids[1]];
          pinchDist = Math.hypot(a.x - b.x, a.y - b.y); downInfo = null;
        }
        lastInteract = performance.now(); camAnim = null;
        e.preventDefault();
      }
      function onMove(e) {
        var p = pointers[e.pointerId]; if (!p) return;
        var dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
        var ids = Object.keys(pointers);
        if (ids.length === 2) {
          var a = pointers[ids[0]], b = pointers[ids[1]];
          var d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDist > 0 && d > 0) { view.radius = SE.clamp(view.radius * (pinchDist / d), 10, 95); viewTarget.radius = view.radius; }
          pinchDist = d;
        } else if (ids.length === 1 && dragging) {
          view.theta -= dx * 0.0075;
          view.phi = SE.clamp(view.phi - dy * 0.006, 0.28, 1.46);
          viewTarget.theta = view.theta; viewTarget.phi = view.phi;
        }
        lastInteract = performance.now();
        e.preventDefault();
      }
      function onUp(e) {
        var di = downInfo; downInfo = null;
        delete pointers[e.pointerId];
        if (!Object.keys(pointers).length) { dragging = false; pinchDist = 0; }
        if (di && di.moved < 8 && (performance.now() - di.t) < 650) { try { pickUnit(e.clientX, e.clientY); } catch (e2) {} }
        lastInteract = performance.now();
      }
      function onWheel(e) {
        e.preventDefault(); camAnim = null;
        view.radius = SE.clamp(view.radius * Math.exp(e.deltaY * 0.0011), 10, 95);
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

      var lastT = performance.now();
      var raf = null;

      function frame() {
        if (destroyed) return;
        raf = global.requestAnimationFrame(frame);
        if (mode !== '3d') return;
        if ((global.document && global.document.hidden) || !container.offsetParent || container.clientWidth < 2) { lastT = performance.now(); return; }
        var now = performance.now();
        var dt = Math.min(0.06, (now - lastT) / 1000);
        lastT = now;
        var t = now / 1000;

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
        if (autoRotate && !dragging && !camAnim && (now - lastInteract) > 2600) {
          view.theta += dt * 0.09;
          viewTarget.theta = view.theta;
        }
        applyCamera();
        /* 상태 링 은은한 펄스 */
        ringMat.opacity = 0.78 + Math.sin(t * 2.2) * 0.12;
        if (warm) warm.intensity = 100 + Math.sin(t * 1.7) * 22;
        renderer.render(scene, camera);
      }

      T = {
        THREE: THREE, renderer: renderer, scene: scene, camera: camera, view: view, viewTarget: viewTarget,
        resize: resize,
        resetView: function () { applyPreset('overview', true); },
        setPreset: function (name) { applyPreset(name, true); },
        getPreset: function () { return curPreset; },
        presets: VIEW_PRESETS,
        selectUnit: function (uid) { selectedUnit = uid || ''; if (uid) focusUnit(uid, true); },
        getSelected: function () { return selectedUnit; },
        getMetrics: function () { return (global.Mini3D && global.Mini3D.getMetrics) ? global.Mini3D.getMetrics() : null; },
        ringCounts: ringStatus,
        unitCount: unitMeshes.length,
        probe: function (clientX, clientY) {
          var rect = canvas.getBoundingClientRect();
          var ray = new THREE.Raycaster();
          var nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
          ray.setFromCamera({ x: nx, y: ny }, camera);
          var hits = ray.intersectObjects(selectables, false);
          return { n: hits.length, names: hits.slice(0, 6).map(function (h) { return (h.object.type || '') + ':' + ((h.object.userData && h.object.userData.unitId) || '') + '@' + h.distance.toFixed(1); }) };
        },
        setQuality: function (q) {
          quality = q;
          var low2 = effectiveLow();
          renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, low2 ? 1 : 2));
          renderer.shadowMap.enabled = !low2;
          if (dir) dir.castShadow = !low2;
          renderer.shadowMap.needsUpdate = !low2;
          resize();
        },
        dispose: function () {
          destroyed = true;
          try { if (T && T.m3d && global.Mini3D) Mini3D.dispose('esup3d'); } catch (eD) {}
          if (raf) global.cancelAnimationFrame(raf);
          if (ro) ro.disconnect();
          global.removeEventListener('resize', resize);
          try { if (renderer && renderer.forceContextLoss) renderer.forceContextLoss(); } catch (eL) {}
          try { renderer.dispose(); } catch (e) {}
        },
        teardown: function () {
          try { if (T && T.m3d && global.Mini3D) Mini3D.dispose('esup3d'); } catch (eD) {}
          if (raf) { try { global.cancelAnimationFrame(raf); } catch (e) {} raf = null; }
          if (ro) { try { ro.disconnect(); } catch (e) {} ro = null; }
          global.removeEventListener('resize', resize);
          try { renderer.dispose(); } catch (e) {}
        }
      };

      /* Mini3D Runtime 부착 (품질 자동 하향 · FPS 감시 · 컨텍스트 손실 → 2D 폴백) */
      if (global.Mini3D) {
        try {
          Mini3D.init({ profile: 'env', quality: 'auto', fallback: '2d' });
          T.m3d = Mini3D.attach({
            id: 'esup3d', canvas: canvas, renderer: renderer, scene: scene, camera: camera,
            applyQuality: function (q, budget) {
              quality = q;
              var low2 = effectiveLow();
              renderer.setPixelRatio(low2 ? 1 : Math.min(global.devicePixelRatio || 1, budget.dprCap));
              renderer.shadowMap.enabled = !low2;
              if (dir) dir.castShadow = !low2;
              renderer.shadowMap.needsUpdate = !low2;
              resize();
            },
            fallback: function () { try { setMode('2d'); } catch (eF) {} },
            onContextLost: function () { try { if (global.SuviolAudio && SuviolAudio.alarm) SuviolAudio.alarm(1); } catch (eA) {} },
            onContextRestored: function () { return false; },
            restore: function () { return false; }
          });
          Mini3D.registerScene('esup-3d', { type: '3d', rendererType: 'three', priority: 1, fallbackType: '2d' });
          Mini3D.registerScene('esup-2d', { type: '2d', fallback: true });
          Mini3D.activateScene('esup-3d'); Mini3D.clearFallback();
        } catch (eM) {}
      }

      canvas.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        if (destroyed) return; /* dispose() 의 forceContextLoss 로 인한 이벤트 — 폐기된 뷰는 2D 폴백을 부르지 않는다 */
        var old = T; T = null;
        try { if (old && old.teardown) old.teardown(); } catch (e2) {}
        try {
          var fresh = document.createElement('canvas');
          fresh.className = 'fac-canvas';
          fresh.setAttribute('aria-label', '3D 마곡사업소 DP2파트 디지털 트윈 (드래그 회전, 휠 줌) — E-ENGINE DP2 · IWAP 최신 데이터 매핑 도식');
          fresh.style.touchAction = 'none';
          if (canvas.parentNode) canvas.parentNode.replaceChild(fresh, canvas);
          canvas = fresh;
        } catch (e3) {}
        try { if (global.Mini3D) Mini3D.activateScene('esup-2d'); } catch (eM2) {}
        setMode('2d');
      });

      raf = global.requestAnimationFrame(frame);
      lastT = performance.now();
      return T;
    }

    /* ============================================================
       2D SVG 대체 화면 — 3D와 동일 최신 데이터 매핑 (구역 클릭 가능)
       ============================================================ */
    function svgZone(x, y, w, h, id, title, lines, status) {
      var col = STATUS_COL[status] || STATUS_COL.ok;
      var h0 = '<g class="m3z" data-unit="' + esc(id) + '" style="cursor:pointer">';
      h0 += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" fill="#0d2444" stroke="' + col + '" stroke-width="2.5"/>';
      h0 += '<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="' + (w - 2) + '" height="4" rx="2" fill="' + col + '"/>';
      h0 += '<text x="' + (x + 12) + '" y="' + (y + 26) + '" class="fg-lbl" style="font-size:15px" fill="#F4F7FB">' + esc(title) + '</text>';
      lines.forEach(function (ln, i) {
        h0 += '<text x="' + (x + 12) + '" y="' + (y + 46 + i * 17) + '" fill="#a9c9e6" style="font:600 11.5px sans-serif">' + esc(ln) + '</text>';
      });
      return h0 + '</g>';
    }
    function paint2DFocus() {
      try {
        var zones = svgWrap.querySelectorAll('.m3z');
        if (!zones.length) return;
        var any = false;
        for (var i = 0; i < zones.length; i++) {
          var on = !!focus2d && zones[i].getAttribute('data-unit') === focus2d;
          zones[i].classList.toggle('is-focus', on);
          if (on) any = true;
        }
        svgWrap.classList.toggle('has-focus', any);
      } catch (eP2) {}
    }
    function apply2DFocus(name) {
      focus2d = (name && name !== 'overview' && VIEW_PRESETS[name]) ? name : '';
      if (mode !== '2d') return;
      paint2DFocus();
    }
    function render2D() {
      var m = MD() || {}, eq = m.equip || {}, air = m.air || {}, ut = m.ut || {}, gas = m.gas || {}, chem = m.chem || {}, floor = m.floor || {};
      var ps = 18, lt = 6;
      var w1 = { cyl: 17, cab: 16, det: 16 };
      var svg = '';
      svg += '<svg class="fac-svg" viewBox="0 0 980 640" preserveAspectRatio="xMidYMid meet" role="img" aria-label="2D 마곡사업소 DP2파트 디지털 트윈 도식 — E-ENGINE DP2 · IWAP 최신 데이터 매핑">';
      svg += '<defs><linearGradient id="m3-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1a2c"/><stop offset="1" stop-color="#081321"/></linearGradient></defs>';
      svg += '<rect x="0" y="0" width="980" height="640" rx="14" fill="url(#m3-bg)"/>';
      svg += '<g transform="translate(0,40)">';
      svg += '<text x="20" y="64" fill="#F4F7FB" style="font:800 17px sans-serif">마곡사업소 DP2파트 3D 디지털 트윈 — 2D 대체 화면</text>';
      svg += '<text x="960" y="64" text-anchor="end" fill="#a9c9e6" style="font:600 11.5px sans-serif">E-ENGINE DP2 · IWAP 스냅샷 ' + esc(snapAt()) + ' 기준 도식(비실측)</text>';
      svg += svgZone(20, 82, 300, 140, 'w1', 'W1동 6F~B2F — 7개 층', ['키포인트 ' + (floor.kpTotal || 26) + '개 (고위험 7 · 중 19)', 'UT 인입 ' + (ut.outletsTotal || 158) + '개소 · 대기 카드 ' + (air.cards || 57) + '대', '봄베 ' + w1.cyl + '(감지 0) · 캐비닛 ' + w1.cab + '(감지 ' + w1.det + ')', '화학물질 ' + (chem.count || 55) + '건 · ' + (chem.types || 48) + '종 · 세안 ' + (chem.wash || 35) + '대'], 'caution');
      svg += svgZone(340, 82, 300, 140, 'slc', 'SLC동 B2F~4F — 5개 층', ['봄베 45(감지 0) · 캐비닛 16(감지 98)', 'VMB 10기 · SLC 4F FAB', 'LOTO 함 4개소 (SLC_FAB_4F·3F·가스실·B2F)', '가스 안전밸브 11개소 (LN2)'], 'caution');
      svg += svgZone(660, 82, 300, 140, 'gas', '가스저장소·LN2·스크러버', ['VMB 10 · LN2 안전밸브 11 (정상 9·제외 2)', '단독용기 62(감지 0) · 캐비닛 32(감지 114)', 'LN2 40 Ton(허가 29) · 스크러버 500 SLM 24 kW', 'LOTO 함 4개소'], 'caution');
      svg += svgZone(20, 238, 460, 180, 'ww', '폐수·WWT — HF 폐수처리장 200 m³/d', ['IWAP 설비 기본 ' + (eq.base || 37) + '대 + 확장 ' + (eq.ext || 74) + '대 · 이력 ' + (eq.records || 773) + '건', '점검공백 ' + ((eq.gap8 || []).length || 8) + '대 · 12개월↑ 미점검 ' + ((eq.stale || []).length || 19) + '대 · 고장 ' + (eq.fault || 2) + '건', '약품탱크 4기 — H₂SO₄ ' + num(tankPct('D-1701'), 2) + '% · NaOH ' + num(tankPct('D-1702'), 2) + '% · FeCl₃ ' + num(tankPct('D-1703'), 2) + '% · CaCl₂ ' + num(tankPct('D-1704'), 2) + '%', '안전밸브 ' + (m.psv ? psvCount('폐수') : 4) + '개소 · LOTO ' + lotoCount('폐수') + '개소 (NaOH 0 약품 순환형)', 'IWAP 최신 — 유입 ' + num(latest()['FT-1101'], 1) + ' m³/h · 방류 pH ' + num(latest()['AT-1402'], 2) + ' · 집수조 ' + num(latest()['LT-1101'], 1) + '%'], 'warn');
      svg += svgZone(500, 238, 220, 180, 'air', '대기방지시설 — 5기', ['방-3·4·5 (W1 옥상)', '방-6·7 (W5 B1F)', '설비카드 ' + (air.cards || 57) + '대 · 후드 ' + (air.total || 94) + '행(가동 ' + (air.on || 88) + ')', '일반배기 ' + (air.general || 76) + ' · 폐수 ' + (air.ww || 79), 'MCC Panel LOTO 1개소', 'PSV 0개소'], 'ok');
      svg += svgZone(740, 238, 220, 180, 'ut', 'UT — CDA·PCW·냉동기·PV', ['카드 ' + (ut.cards || 21) + '대 · 이력 ' + (ut.hist || 221) + '건', '인입 ' + (ut.outletsTotal || 158) + '개소', '안전밸브 3개소 (AIR RECEIVER·드라이어 #A/#B)', 'LOTO 0개소', '일일점검 4계통'], 'ok');
      svg += '<rect x="20" y="434" width="940" height="140" rx="10" fill="#0a1e3a" stroke="rgba(25,199,216,.35)" stroke-width="1.5"/>';
      svg += '<text x="34" y="460" fill="#F4F7FB" style="font:800 14px sans-serif">E-ENGINE DP2 · IWAP 최신 데이터 요약</text>';
      svg += '<text x="34" y="484" fill="#a9c9e6" style="font:600 12px sans-serif">안전밸브 18개소 (가스 11 · 폐수 4 · UT 3 · 대기 0) · LOTO 함 6개소 (가스 4 · 폐수 1 · 대기 1 · UT 0) · IWAP 설비 37+74대</text>';
      svg += '<text x="34" y="506" fill="#a9c9e6" style="font:600 12px sans-serif">IWAP 실측 — 유입 ' + num(latest()['FT-1101'], 1) + ' m³/h · 방류 pH ' + num(latest()['AT-1402'], 2) + ' · 방류유량 ' + num(latest()['FT-1401'], 1) + ' m³/h · 자가측정 TOC ' + num((DP2() && DP2().water && DP2().water.items && DP2().water.items[2] && DP2().water.items[2].v), 1) + ' / 75 · COD ' + num(DP2() && DP2().water && DP2().water.codFromToc, 1) + ' / 130 (2026-11-15)</text>';
      svg += '<text x="34" y="528" fill="#a9c9e6" style="font:600 12px sans-serif">상태 링 — ● 정상(청록) · ● 주의(주황: 약품 잔량 20% 미만 · 감지기 0 · LN2 PSV 제외 2) · ● 미점검·주의(적색: 점검공백 8·12개월↑ 미점검 19)</text>';
      svg += '<text x="34" y="554" fill="#8fb0d0" style="font:600 11px sans-serif">2D 대체 화면 — WebGL 미지원 또는 저사양/컨텍스트 손실 모드 · 실측 아닌 도식(개략 배치, 치수·시공 위치 비보증) · 구역을 누르면 3D와 같은 인스펙터가 표시됩니다.</text>';
      svg += '</g>';
      svg += '</svg>';
      svgWrap.innerHTML = svg;
      paint2DFocus();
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
              if (global.console && console.warn) console.warn('[SUVIOL E-SUPERVISION] 마곡 3D 초기화 실패, 2D로 전환:', e && e.message);
            }
          }
        }
        if (T) {
          mode = '3d';
          canvas.hidden = false; svgWrap.hidden = true; container.classList.remove('is-2d'); container.classList.add('is-3d');
          hint.hidden = false;
          T.resize();
          try { if (global.Mini3D) { Mini3D.activateScene('esup-3d'); Mini3D.clearFallback(); } } catch (eM) {}
        } else { m = '2d'; }
      }
      if (m === '2d') {
        mode = '2d';
        canvas.hidden = true; svgWrap.hidden = false; container.classList.add('is-2d'); container.classList.remove('is-3d');
        hint.hidden = true;
        focus2d = (curPreset && curPreset !== 'overview' && VIEW_PRESETS[curPreset]) ? curPreset : '';
        render2D();
        try { if (global.Mini3D) Mini3D.activateScene('esup-2d'); } catch (eM2) {}
      }
      if (!silent) onMode(mode);
      return mode;
    }

    svgWrap.addEventListener('click', function (ev) {
      var g = ev.target && ev.target.closest ? ev.target.closest('[data-unit]') : null;
      if (!g) return;
      var uid = g.getAttribute('data-unit');
      if (!uid || !UNIT_MAP[uid]) return;
      selectedUnit = uid;
      focus2d = uid;
      paint2DFocus();
      try { onSelect(uid, UNIT_MAP[uid]); } catch (eS) {}
    });

    function update(newState) {
      state = Object.assign({}, state, newState || {});
      if (mode === '2d') render2D();
    }

    self.profile = 'magok';
    self.update = update;
    self.setMode = setMode;
    self.getMode = function () { return mode; };
    self.setQuality = function (q) { quality = q; if (T) T.setQuality(q); };
    self.setAutoRotate = function (b) { autoRotate = !!b; };
    self.resetView = function () {
      if (T) T.resetView(); else curPreset = 'overview';
      curPreset = 'overview';
      if (mode === '2d') {
        selectedUnit = ''; apply2DFocus('overview');
        if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange(curPreset); } catch (eP) {} }
      }
    };
    self.setPreset = function (name) {
      if (T) T.setPreset(name);
      else {
        curPreset = VIEW_PRESETS[name] ? name : 'overview';
        if (typeof opts.onPresetChange === 'function') { try { opts.onPresetChange(curPreset); } catch (eP) {} }
      }
      if (mode === '2d') {
        /* 2D 대체 화면: 프리셋 = 해당 구역 강조 + 인스펙터 표시 (3D 카메라가 없어도 실제 반응) */
        apply2DFocus(curPreset);
        if (curPreset !== 'overview') { selectedUnit = curPreset; try { onSelect(curPreset, UNIT_MAP[curPreset] || null); } catch (eS) {} }
      }
    };
    self.getPreset = function () { return curPreset; };
    self.getPresets = function () { return PRESET_ORDER.map(function (k) { return { id: k, label: VIEW_PRESETS[k].label }; }); };
    self.selectUnit = function (uid) { selectedUnit = uid || ''; if (T) T.selectUnit(uid); if (uid) { try { onSelect(uid, UNIT_MAP[uid] || null); } catch (eS) {} } };
    self.getSelected = function () { return selectedUnit; };
    self.getInspectorHtml = function (uid) { return inspectorHtml(uid || selectedUnit); };
    self.getMetrics = function () { return (global.Mini3D && Mini3D.getMetrics) ? Mini3D.getMetrics() : null; };
    self.simulateContextLoss = function () { return (global.Mini3D && Mini3D.simulateContextLoss) ? Mini3D.simulateContextLoss('esup3d') : false; };
    self.probePick = function (x, y) { return T && T.probe ? T.probe(x, y) : null; };
    self.getState = function () { return state; };
    self.getUnitScreenPos = function (uid) {
      var u = UNIT_MAP[uid]; if (!u || !T) return null;
      var v = new T.THREE.Vector3(u.tap[0], u.tap[1], u.tap[2]).project(T.camera);
      var rect = canvas.getBoundingClientRect();
      return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height, behind: v.z > 1 };
    };
    self.getDebug = function () {
      var d = {
        profile: 'magok', siteId: state.siteId, mode: mode, quality: effectiveLow() ? 'low' : quality,
        hasThree: !!global.THREE, webgl: hasWebGL(), autoRotate: autoRotate, preset: curPreset, selected: selectedUnit, focus2d: focus2d,
        unitCount: UNITS.length, ringCounts: (T && T.ringCounts) ? T.ringCounts : null,
        summary: SE.Magok3D ? SE.Magok3D.summary() : null
      };
      if (T) {
        var c = T.camera.position;
        d.theta = T.view.theta; d.phi = T.view.phi; d.radius = T.view.radius;
        d.camera = { x: c.x, y: c.y, z: c.z };
        d.canvasSize = { w: canvas.width, h: canvas.height };
        d.shadowEnabled = T.renderer.shadowMap.enabled;
        d.unitMeshes = T.unitCount;
        d.metrics = self.getMetrics();
      }
      return d;
    };
    self.dispose = function () {
      destroyed = true;
      if (T && T.dispose) T.dispose();
      T = null;
      container.innerHTML = '';
    };

    var initial = opts.mode || '3d';
    var actual = setMode(initial, true);
    onMode(actual);
    return self;
  };

})(window);
