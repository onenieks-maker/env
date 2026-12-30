/* ============================================================
   SUVIOL E-ENGINE — report.js
   MODULE 06. REPORT GENERATOR
   월간 분석 보고서 / 현장 비교 리포트 생성 · .xlsx · .csv · 인쇄(PDF)
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var RP = SE.Report = {};

  function e(s) { return SE.esc(s); }
  function f(v, d) { return SE.fmt(v, d === undefined ? 1 : d); }
  function fi(v) { return SE.fmtInt(v); }
  function pctTxt(v) { return (v === null || v === undefined || isNaN(v)) ? '—' : (Math.abs(v) < 0.05 ? '0.0%' : ((v > 0 ? '+' : '') + v.toFixed(1) + '%')); }
  function logoMarkup() {
    var t = document.getElementById('tpl-suviol-logo');
    if (t) return '<span class="rp-logo">' + t.innerHTML + '</span>';
    return '<span class="rp-logo-text">SUVIOL</span>';
  }
  function sourceBadge(A) {
    return A.source.type === 'upload' ? ('업로드 데이터 · ' + A.source.name) : (A.source.type === 'real' ? ('실데이터 매핑 · ' + A.source.name) : '전국 통합 관제 데모(가상 데이터)');
  }

  function kpiCards(A) {
    var dom = A.domain;
    var items = [
      { label: '유입유량 (일평균)', value: fi(dom.wastewater.inflowAvg), unit: 'm³/d', delta: dom.wastewater.momInflow },
      { label: 'COD 처리효율', value: f(A.eff.cod.pct, 1), unit: '%', delta: (A.curMonth && A.prevMonth && A.curMonth.codEff && A.prevMonth.codEff) ? (A.curMonth.codEff / A.prevMonth.codEff - 1) * 100 : null },
      { label: '방류 COD (평균)', value: f(A.fields.codOut.mean, 1), unit: 'mg/L', delta: A.fields.codOut.mom.deltaPct },
      { label: '약품 원단위', value: f(dom.chemical.unit, 4), unit: 'kg/m³', delta: dom.chemical.momUnit },
      { label: '전력 원단위', value: f(dom.energy.unit, 3), unit: 'kWh/m³', delta: dom.energy.momUnit },
      { label: '이상 징후 에피소드', value: String(A.anomalies.episodes.length), unit: '건', delta: null, danger: A.anomalies.dangerCount > 0 }
    ];
    return '<div class="rp-kpis">' + items.map(function (k) {
      return '<div class="rp-kpi' + (k.danger ? ' is-danger' : '') + '"><div class="rp-kpi-l">' + e(k.label) + '</div><div class="rp-kpi-v">' + e(k.value) + ' <small>' + e(k.unit) + '</small></div>' +
        (k.delta !== null && k.delta !== undefined ? '<div class="rp-kpi-d ' + (k.delta > 0 ? 'up' : 'down') + '">전월비 ' + pctTxt(k.delta) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  /* ---------- 월간 보고서 ---------- */
  RP.buildMonthly = function (A, opts) {
    opts = opts || {};
    var inc = Object.assign({ kpi: true, trend: true, monthly: true, anomaly: true, ai: true, gemini: true }, opts.include || {});
    var site = A.site, dom = A.domain;
    var monthKey = opts.monthKey || A.curMonthKey;
    var m = monthKey && A.monthlyIndex[monthKey] ? A.monthlyIndex[monthKey] : A.curMonth;
    var title = (m ? m.label : A.range.label) + ' ' + site.name + ' 환경처리시설 운영 분석 보고서';
    var genAt = SE.nowStr();
    var html = '';
    html += '<div class="rp-head">' +
      '<div class="rp-brand">' + logoMarkup() + '<span class="rp-brand-sub">E-ENGINE</span></div>' +
      '<div class="rp-badge">' + e(sourceBadge(A)) + '</div>' +
      '<h1 class="rp-title">' + e(title) + '</h1>' +
      '<div class="rp-meta"><span>사업장: <b>' + e(site.name) + ' (' + e(site.type) + ')</b></span><span>분석 기간: <b>' + e(A.range.label) + '</b></span><span>대상 월: <b>' + e(m ? m.label : '-') + '</b></span><span>생성: <b>' + e(genAt) + '</b></span></div>' +
      '</div>';

    if (inc.kpi) html += '<h2 class="rp-h2">1. 핵심 지표 요약</h2>' + kpiCards(A);

    if (inc.trend) {
      var months = A.monthly.slice(-12);
      var labels = months.map(function (x) { return x.key.slice(2).replace('-', '.'); });
      var chart1 = SE.Charts.line({
        theme: 'light', width: 760, height: 230, labels: labels,
        series: [
          { name: '방류 COD (mg/L)', values: months.map(function (x) { return x.codOut; }), color: '#E53945' },
          { name: '방류 TOC (mg/L)', values: months.map(function (x) { return x.tocOut; }), color: '#0e8ea0' }
        ],
        limit: { value: A.limits.codOut, label: 'COD 관리기준 ' + A.limits.codOut, color: '#A9152A' }
      });
      var chart2 = SE.Charts.line({
        theme: 'light', width: 760, height: 210, labels: labels,
        series: [{ name: 'COD 처리효율 (%)', values: months.map(function (x) { return x.codEff; }), color: '#183B5B', area: true }],
        yMin: 70, yMax: 100
      });
      html += '<h2 class="rp-h2">2. 수질 추세 및 처리효율</h2><div class="rp-charts">' + chart1 + chart2 + '</div>';
    }

    if (inc.monthly) {
      html += '<h2 class="rp-h2">3. 월별 운영 실적</h2><div class="table-wrap"><table class="rp-table"><thead><tr>' +
        '<th>월</th><th>일수</th><th>유입유량<br>(m³/d)</th><th>방류 COD<br>(mg/L)</th><th>COD 효율<br>(%)</th><th>방류 TOC<br>(mg/L)</th><th>방류 SS<br>(mg/L)</th><th>방류 T-N<br>(mg/L)</th><th>약품 원단위<br>(kg/m³)</th><th>전력 원단위<br>(kWh/m³)</th><th>기준초과</th><th>이상</th>' +
        '</tr></thead><tbody>';
      var rowsM = A.monthly.slice(-12);
      rowsM.forEach(function (x) {
        var isSel = monthKey && x.key === monthKey;
        html += '<tr' + (isSel ? ' class="is-sel"' : '') + '><td>' + e(x.key) + '</td><td class="num">' + x.days + '</td><td class="num">' + fi(x.inflowAvg) + '</td><td class="num">' + f(x.codOut, 1) + '</td><td class="num">' + f(x.codEff, 1) + '</td><td class="num">' + f(x.tocOut, 1) + '</td><td class="num">' + f(x.ssOut, 1) + '</td><td class="num">' + f(x.tnOut, 1) + '</td><td class="num">' + f(x.chemUnit, 4) + '</td><td class="num">' + f(x.powerUnit, 3) + '</td><td class="num">' + x.exceedDays + '</td><td class="num">' + x.anomalyCount + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }

    if (inc.anomaly) {
      html += '<h2 class="rp-h2">4. 이상 징후 및 관리기준 초과</h2>';
      if (!A.anomalies.groups.length) {
        html += '<p class="rp-p">선택 기간 내 통계적 이상 징후 및 관리기준 초과가 탐지되지 않았습니다.</p>';
      } else {
        html += '<div class="table-wrap"><table class="rp-table"><thead><tr><th>구분</th><th>항목</th><th>기간</th><th>일수</th><th>최대값</th><th>원인 추정</th><th>권고 조치</th></tr></thead><tbody>';
        A.anomalies.groups.slice(0, 12).forEach(function (g) {
          html += '<tr><td><span class="rp-sev ' + (g.severity === '위험' ? 'rp-danger' : 'rp-caution') + '">' + e(g.severity) + '</span></td><td>' + e(g.label) + '</td><td>' + e(g.rangeLabel) + '</td><td class="num">' + g.count + '</td><td class="num">' + f(g.maxValue, SE.FIELD_MAP[g.field].dec) + ' ' + e(g.unit) + '</td><td>' + e(g.cause) + '</td><td>' + e(RECOMMEND_TEXT(g.field)) + '</td></tr>';
        });
        html += '</tbody></table></div>';
      }
    }
    function RECOMMEND_TEXT(field) {
      var map = {
        codIn: '유입 모니터링 강화·고농도 유입원 추적', tocIn: '유입 모니터링 강화·고농도 유입원 추적',
        ssIn: '전단 스크린·침사지 점검', inflow: '유입펌프·저류조 운전 조정',
        codOut: 'DO·MLSS 확인, 송풍량·F/M비 조정', tocOut: 'DO·MLSS 및 체류시간 점검',
        ssOut: '응집제 주입·정량펌프 점검, 슬러지 인발 조정', tnOut: '내부반송비·호기조 DO 조정',
        tpOut: '응집제 주입 지점·주입량 점검', phOut: '약품 주입·중화조 점검',
        do: '송풍량 증대·산기관 점검', power: '송풍기·펌프 부하 점검',
        pac: 'PAC 정량펌프·용해조 점검', polymer: '고분자 정량펌프·용해조 점검',
        sludge: '슬러지 인발·반송 조정', odor: '악취 포집·탈취 설비 점검', mlss: '반송·배출량 조정', temp: '수온 영향 확인'
      };
      return map[field] || '운전 상태 점검';
    }

    if (inc.ai && opts.aiRule) {
      html += '<h2 class="rp-h2">5. AI 분석 의견 <small>(' + e(opts.aiRule.badge || '규칙·통계 기반') + ')</small></h2>';
      opts.aiRule.sections.forEach(function (s) {
        if (s.id === 'kpi') return; // 중복 표 생략
        html += '<div class="rp-ai-sec"><h3>' + e(s.title) + '</h3><div class="rp-ai-body">' + s.html + '</div></div>';
      });
    }
    if (inc.gemini && opts.aiGemini && opts.aiGemini.text) {
      html += '<h2 class="rp-h2">6. Gemini 심층 분석 <small>(' + e(opts.aiGemini.model || '') + ')</small></h2><div class="rp-ai-body rp-gemini">' + SE.AI.renderGeminiText(opts.aiGemini.text) + '</div>';
    }
    html += '<div class="rp-foot"><div>SUVIOL E-ENGINE — From Excel Data to Environmental Intelligence</div><div>' +
      (A.source.type === 'virtual' ? '※ 본 보고서는 전국 통합 관제 데모용 가상 시연 데이터를 기반으로 자동 생성된 예시이며 실제 현장 데이터가 아닙니다.' : (A.source.type === 'real' ? '※ 본 보고서는 마곡사업소 DP2파트 실데이터 매핑(IWAP 실측·자가측정·IRP·E-ENGINE DP2 요약)과 규칙·통계 기반 자동 분석 결과로 작성되었습니다. 자가측정은 2026-11-15 최신 실측, 방류 COD는 TOC×2.5 환산값입니다.' : '※ 본 보고서는 업로드된 데이터와 규칙·통계 기반 자동 분석 결과로 작성되었습니다. 최종 보고 전 현장 확인이 필요합니다.')) +
      '</div></div>';

    var filenameBase = 'SUVIOL_E-ENGINE_' + site.name + '_' + (m ? m.key : String(A.range.start || '').slice(0, 7)) + '_월간분석보고서';
    return { title: title, subtitle: site.name + ' · ' + (m ? m.label : A.range.label), html: html, filenameBase: filenameBase, generatedAt: genAt };
  };

  /* ---------- 현장 비교 리포트 ---------- */
  RP.buildCompare = function (comparisons, opts) {
    opts = opts || {};
    var genAt = SE.nowStr();
    var periodLabel = comparisons.length ? comparisons[0].analysis.range.label : '';
    var title = '현장별 비교 분석 리포트';
    var html = '<div class="rp-head">' +
      '<div class="rp-brand">' + logoMarkup() + '<span class="rp-brand-sub">E-ENGINE</span></div>' +
      '<div class="rp-badge">현장 간 비교 분석</div>' +
      '<h1 class="rp-title">' + e(title) + '</h1>' +
      '<div class="rp-meta"><span>비교 대상: <b>' + comparisons.map(function (c) { return c.site.name; }).join(' · ') + '</b></span><span>비교 기간: <b>' + e(periodLabel) + '</b></span><span>생성: <b>' + e(genAt) + '</b></span></div></div>';

    html += '<h2 class="rp-h2">1. 현장별 핵심 지표 비교</h2><div class="table-wrap"><table class="rp-table"><thead><tr>' +
      '<th>사업장</th><th>유형</th><th>데이터</th><th>유입유량<br>(m³/d)</th><th>COD 효율<br>(%)</th><th>방류 COD<br>(mg/L)</th><th>TOC 효율<br>(%)</th><th>약품 원단위<br>(kg/m³)</th><th>전력 원단위<br>(kWh/m³)</th><th>슬러지 원단위<br>(kg/m³)</th><th>기준초과<br>(일)</th><th>이상<br>에피소드</th></tr></thead><tbody>';
    comparisons.forEach(function (c) {
      var A = c.analysis, d = A.domain;
      html += '<tr><td><b>' + e(c.site.name) + '</b></td><td>' + e(c.site.type) + '</td><td>' + (A.source.type === 'upload' ? '업로드' : (A.source.type === 'real' ? '실측 매핑' : '가상')) + '</td>' +
        '<td class="num">' + fi(d.wastewater.inflowAvg) + '</td><td class="num">' + f(A.eff.cod.pct, 1) + '</td><td class="num">' + f(A.fields.codOut.mean, 1) + '</td><td class="num">' + f(A.eff.toc.pct, 1) + '</td>' +
        '<td class="num">' + f(d.chemical.unit, 4) + '</td><td class="num">' + f(d.energy.unit, 3) + '</td><td class="num">' + f(d.sludge.unit, 3) + '</td><td class="num">' + d.water.exceedDaysTotal + '</td><td class="num">' + A.anomalies.episodes.length + '</td></tr>';
    });
    html += '</tbody></table></div>';

    var labels = comparisons.map(function (c) { return c.site.name.replace('사업장', ''); });
    html += '<h2 class="rp-h2">2. 처리효율·원단위 비교</h2><div class="rp-charts rp-charts-2">' +
      SE.Charts.bars({ theme: 'light', width: 420, height: 210, labels: labels, showValues: true, valueDec: 1, yMin: 80, series: [{ name: 'COD 처리효율 (%)', values: comparisons.map(function (c) { return c.analysis.eff.cod.pct; }), color: '#183B5B' }] }) +
      SE.Charts.bars({ theme: 'light', width: 420, height: 210, labels: labels, showValues: true, valueDec: 3, series: [{ name: '전력 원단위 (kWh/m³)', values: comparisons.map(function (c) { return c.analysis.domain.energy.unit; }), color: '#E53945' }] }) +
      '</div>';

    html += '<h2 class="rp-h2">3. 현장별 요약 의견</h2><ul class="ai-list">';
    comparisons.forEach(function (c) {
      var A = c.analysis, d = A.domain;
      var st = SE.Analytics.assessStatus(A);
      html += '<li><b>' + e(c.site.name) + '(' + e(c.site.type) + ')</b>: COD 효율 ' + f(A.eff.cod.pct, 1) + '%, 방류 COD ' + f(A.fields.codOut.mean, 1) + ' mg/L(기준 ' + A.limits.codOut + '), 약품 원단위 ' + f(d.chemical.unit, 4) + ' kg/m³, 전력 원단위 ' + f(d.energy.unit, 3) + ' kWh/m³, 이상 에피소드 ' + A.anomalies.episodes.length + '건, 최신 상태 ' + SE.STATUS[st.status].label + '. ' +
        (A.anomalies.episodes.length ? ('주요 이상: ' + e(A.anomalies.episodes[0].rangeLabel + ' · ' + A.anomalies.episodes[0].fields.slice(0, 4).join(', ') + ' (' + A.anomalies.episodes[0].severity + ')')) : '기간 내 주요 이상 없음.') + '</li>';
    });
    html += '</ul>';
    html += '<div class="rp-foot"><div>SUVIOL E-ENGINE — From Excel Data to Environmental Intelligence</div><div>※ 본 비교 리포트는 마곡사업소 DP2파트 실데이터 매핑 · 전국 통합 관제 데모(가상) 데이터 및 업로드 데이터 기반 자동 생성 결과입니다.</div></div>';
    return { title: title, subtitle: periodLabel, html: html, filenameBase: 'SUVIOL_E-ENGINE_현장비교리포트_' + String(periodLabel).replace(/[^\d\-~]/g, '').replace(/\s/g, ''), generatedAt: genAt };
  };

  /* ---------- XLSX 내보내기 (분석 결과) ---------- */
  RP.exportXlsx = function (A, opts) {
    opts = opts || {};
    var site = A.site, dom = A.domain;
    var sheets = [];

    // 1) 요약
    var s1 = [['SUVIOL E-ENGINE — 분석 결과 요약'], []];
    s1.push(['사업장', site.name + ' (' + site.type + ')', '지역', site.region]);
    s1.push(['분석 기간', A.range.label, '데이터 일수', A.n]);
    s1.push(['데이터 출처', sourceBadge(A), '생성일시', SE.nowStr()]);
    s1.push([]);
    s1.push(['구분', '항목', '값', '단위', '전월비(%)', '전년동월비(%)']);
    var krows = [
      ['운영', '유입유량 일평균', dom.wastewater.inflowAvg, 'm³/d', A.fields.inflow.mom.deltaPct, A.fields.inflow.yoy.deltaPct],
      ['운영', '유입유량 합계', dom.wastewater.inflowSum, 'm³', null, null],
      ['운영', '설계용량 대비', dom.wastewater.capacityPct, '%', null, null],
      ['수질', 'COD 처리효율', A.eff.cod.pct, '%', (A.curMonth && A.prevMonth && A.curMonth.codEff && A.prevMonth.codEff) ? (A.curMonth.codEff / A.prevMonth.codEff - 1) * 100 : null, null],
      ['수질', '방류 COD 평균', A.fields.codOut.mean, 'mg/L', A.fields.codOut.mom.deltaPct, A.fields.codOut.yoy.deltaPct],
      ['수질', '방류 COD 최대', A.fields.codOut.max, 'mg/L', null, null],
      ['수질', '방류 TOC 평균', A.fields.tocOut.mean, 'mg/L', A.fields.tocOut.mom.deltaPct, A.fields.tocOut.yoy.deltaPct],
      ['수질', '방류 SS 평균', A.fields.ssOut.mean, 'mg/L', A.fields.ssOut.mom.deltaPct, A.fields.ssOut.yoy.deltaPct],
      ['수질', '방류 T-N 평균', A.fields.tnOut.mean, 'mg/L', A.fields.tnOut.mom.deltaPct, A.fields.tnOut.yoy.deltaPct],
      ['수질', '방류 T-P 평균', A.fields.tpOut.mean, 'mg/L', A.fields.tpOut.mom.deltaPct, A.fields.tpOut.yoy.deltaPct],
      ['수질', '방류 pH 평균', dom.water.ph.avg, 'pH', null, null],
      ['수질', '관리기준 초과 일수', dom.water.exceedDaysTotal, '일', null, null],
      ['약품', 'PAC 사용량', dom.chemical.pacSum, 'kg', null, null],
      ['약품', 'NaOH 사용량', dom.chemical.naohSum, 'kg', null, null],
      ['약품', '고분자 사용량', dom.chemical.polymerSum, 'kg', null, null],
      ['약품', '약품 원단위', dom.chemical.unit, 'kg/m³', dom.chemical.momUnit, null],
      ['약품', '추정 약품비', dom.chemical.cost, '원', null, null],
      ['슬러지', '슬러지 발생량', dom.sludge.sum, 'kg', null, null],
      ['슬러지', '슬러지 원단위', dom.sludge.unit, 'kg/m³', dom.sludge.momUnit, null],
      ['슬러지', '평균 함수율', dom.sludge.moistureAvg, '%', null, null],
      ['에너지', '전력 사용량', dom.energy.sum, 'kWh', null, null],
      ['에너지', '전력 원단위', dom.energy.unit, 'kWh/m³', dom.energy.momUnit, null],
      ['에너지', '추정 전력비', dom.energy.cost, '원', null, null],
      ['대기', '악취 평균', dom.air.odorAvg, 'ppm', dom.air.momOdor, null],
      ['대기', '악취 최대', dom.air.odorMax, 'ppm', null, null],
      ['대기', '탈취제 사용량', dom.air.deodorSum, 'kg', null, null],
      ['이상', '이상 에피소드 수', A.anomalies.episodes.length, '건', null, null],
      ['이상', '이상 항목·일 (위험/주의)', A.anomalies.dangerCount + ' / ' + A.anomalies.cautionCount, '건', null, null]
    ];
    krows.forEach(function (r) {
      s1.push([r[0], r[1], r[2] === null || r[2] === undefined ? null : SE.round(r[2], 4), r[3], r[4] === null || r[4] === undefined ? null : SE.round(r[4], 2), r[5] === null || r[5] === undefined ? null : SE.round(r[5], 2)]);
    });
    s1.push([]);
    s1.push(['* 본 파일은 SUVIOL E-ENGINE 자동 분석 결과입니다. 데이터 출처: ' + sourceBadge(A)]);
    sheets.push({ name: '요약', rows: s1 });

    // 2) 월별집계
    var s2 = [['월', '일수', '유입유량 합계(m³)', '유입유량 일평균(m³/d)', '유입 COD(mg/L)', '방류 COD(mg/L)', 'COD 처리효율(%)', '유입 TOC(mg/L)', '방류 TOC(mg/L)', 'TOC 처리효율(%)', '방류 SS(mg/L)', 'SS 처리효율(%)', '방류 T-N(mg/L)', '방류 T-P(mg/L)', '방류 pH', 'DO(mg/L)', 'MLSS(mg/L)', 'PAC(kg)', 'NaOH(kg)', '고분자(kg)', '약품 원단위(kg/m³)', '약품비(원)', '슬러지(kg)', '슬러지 원단위(kg/m³)', '전력(kWh)', '전력 원단위(kWh/m³)', '전력비(원)', '악취(ppm)', '기준초과(일)', '이상(건)']];
    A.monthly.forEach(function (m) {
      s2.push([m.key, m.days, SE.round(m.inflowSum, 0), SE.round(m.inflowAvg, 0), SE.round(m.codIn, 1), SE.round(m.codOut, 1), SE.round(m.codEff, 2), SE.round(m.tocIn, 1), SE.round(m.tocOut, 1), SE.round(m.tocEff, 2), SE.round(m.ssOut, 1), SE.round(m.ssEff, 2), SE.round(m.tnOut, 1), SE.round(m.tpOut, 2), SE.round(m.phOut, 2), SE.round(m.do, 2), SE.round(m.mlss, 0), SE.round(m.pac, 1), SE.round(m.naoh, 1), SE.round(m.polymer, 1), SE.round(m.chemUnit, 4), Math.round(m.chemCost || 0), SE.round(m.sludge, 0), SE.round(m.sludgeUnit, 4), Math.round(m.power || 0), SE.round(m.powerUnit, 4), Math.round(m.powerCost || 0), SE.round(m.odor, 0), m.exceedDays, m.anomalyCount]);
    });
    sheets.push({ name: '월별집계', rows: s2 });

    // 3) 일별데이터
    var df = SE.FIELDS.filter(function (x) { return x.id !== 'date'; });
    var s3 = [['일자'].concat(df.map(function (x) { return x.label + (x.unit ? '(' + x.unit + ')' : ''); }))];
    A.records.forEach(function (r) {
      var row = [r.date];
      df.forEach(function (x) { row.push(r[x.id] === null || r[x.id] === undefined ? null : r[x.id]); });
      s3.push(row);
    });
    sheets.push({ name: '일별데이터', rows: s3 });

    // 4) 이상징후
    var s4 = [['일자', '항목', '심각도', '유형', '값', '단위', '기준/평균', 'Z-score', '메시지', '원인 추정', '권고 조치']];
    var recMap = {
      codIn: '유입 모니터링 강화·고농도 유입원 추적', tocIn: '유입 모니터링 강화·고농도 유입원 추적', ssIn: '전단 스크린·침사지 점검', inflow: '유입펌프·저류조 운전 조정',
      codOut: 'DO·MLSS 확인, 송풍량·F/M비 조정', tocOut: 'DO·MLSS 및 체류시간 점검', ssOut: '응집제 주입·정량펌프 점검, 슬러지 인발 조정', tnOut: '내부반송비·호기조 DO 조정',
      tpOut: '응집제 주입 지점·주입량 점검', phOut: '약품 주입·중화조 점검', do: '송풍량 증대·산기관 점검', power: '송풍기·펌프 부하 점검', pac: 'PAC 정량펌프·용해조 점검',
      polymer: '고분자 정량펌프·용해조 점검', sludge: '슬러지 인발·반송 조정', odor: '악취 포집·탈취 설비 점검', mlss: '반송·배출량 조정'
    };
    A.anomalies.entries.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (an) {
      s4.push([an.date, an.label, an.severity, an.type, an.value, an.unit, an.limit !== null && an.limit !== undefined ? an.limit : (an.mean !== undefined ? SE.round(an.mean, 2) : null), an.z !== null ? SE.round(an.z, 2) : null, an.message, SE.Analytics.FIELD_CAUSE[an.field] || '', recMap[an.field] || '운전 상태 점검']);
    });
    if (s4.length === 1) s4.push(['(해당 기간 이상 징후 없음)']);
    sheets.push({ name: '이상징후', rows: s4 });

    // 5) 현장비교
    if (opts.comparisons && opts.comparisons.length) {
      var s5 = [['사업장', '유형', '데이터 출처', '유입유량 일평균(m³/d)', 'COD 처리효율(%)', '방류 COD 평균(mg/L)', 'TOC 처리효율(%)', '약품 원단위(kg/m³)', '전력 원단위(kWh/m³)', '슬러지 원단위(kg/m³)', '기준초과(일)', '이상 에피소드(건)']];
      opts.comparisons.forEach(function (c) {
        var a = c.analysis;
        s5.push([c.site.name, c.site.type, a.source.type === 'upload' ? '업로드: ' + a.source.name : (a.source.type === 'real' ? '실데이터 매핑: ' + a.source.name : '전국 통합 관제 데모(가상)'), SE.round(a.domain.wastewater.inflowAvg, 0), SE.round(a.eff.cod.pct, 2), SE.round(a.fields.codOut.mean, 1), SE.round(a.eff.toc.pct, 2), SE.round(a.domain.chemical.unit, 4), SE.round(a.domain.energy.unit, 4), SE.round(a.domain.sludge.unit, 4), a.domain.water.exceedDaysTotal, a.anomalies.episodes.length]);
      });
      sheets.push({ name: '현장비교', rows: s5 });
    }

    // 6) AI 분석
    if (opts.aiRule) {
      var lines = opts.aiRule.plain.split(/\n/).map(function (ln) { return [ln]; });
      if (opts.aiGemini && opts.aiGemini.text) {
        lines.push([]); lines.push(['=== Gemini 심층 분석 (' + (opts.aiGemini.model || '') + ') ===']); lines.push([]);
        opts.aiGemini.text.split(/\n/).forEach(function (ln) { lines.push([ln]); });
      }
      sheets.push({ name: 'AI분석', rows: [['SUVIOL E-ENGINE AI 분석 결과']].concat(lines) });
    }

    var u8 = SE.XLSX.buildXlsx(sheets);
    var blob = new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var filename = 'SUVIOL_E-ENGINE_' + site.name + '_' + String(A.range.start || '').slice(0, 7) + '_' + String(A.range.end || '').slice(0, 7) + '_분석결과.xlsx';
    return { filename: filename, blob: blob, bytes: u8.length, sheetCount: sheets.length };
  };

  /* ---------- CSV 내보내기 ---------- */
  RP.exportCsv = function (A) {
    var rows = [['월', '일수', '유입유량 합계(m³)', '유입유량 일평균(m³/d)', '유입 COD(mg/L)', '방류 COD(mg/L)', 'COD 처리효율(%)', '유입 TOC(mg/L)', '방류 TOC(mg/L)', 'TOC 처리효율(%)', '방류 SS(mg/L)', 'SS 처리효율(%)', '방류 T-N(mg/L)', '방류 T-P(mg/L)', '방류 pH', 'PAC(kg)', 'NaOH(kg)', '고분자(kg)', '약품 원단위(kg/m³)', '약품비(원)', '슬러지(kg)', '슬러지 원단위(kg/m³)', '전력(kWh)', '전력 원단위(kWh/m³)', '전력비(원)', '악취(ppm)', '기준초과(일)', '이상(건)']];
    A.monthly.forEach(function (m) {
      rows.push([m.key, m.days, SE.round(m.inflowSum, 0), SE.round(m.inflowAvg, 0), SE.round(m.codIn, 1), SE.round(m.codOut, 1), SE.round(m.codEff, 2), SE.round(m.tocIn, 1), SE.round(m.tocOut, 1), SE.round(m.tocEff, 2), SE.round(m.ssOut, 1), SE.round(m.ssEff, 2), SE.round(m.tnOut, 1), SE.round(m.tpOut, 2), SE.round(m.phOut, 2), SE.round(m.pac, 1), SE.round(m.naoh, 1), SE.round(m.polymer, 1), SE.round(m.chemUnit, 4), Math.round(m.chemCost || 0), SE.round(m.sludge, 0), SE.round(m.sludgeUnit, 4), Math.round(m.power || 0), SE.round(m.powerUnit, 4), Math.round(m.powerCost || 0), SE.round(m.odor, 0), m.exceedDays, m.anomalyCount]);
    });
    var csv = SE.XLSX.buildCsv(rows);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var filename = 'SUVIOL_E-ENGINE_' + A.site.name + '_' + String(A.range.start || '').slice(0, 7) + '_' + String(A.range.end || '').slice(0, 7) + '_월별집계.csv';
    return { filename: filename, blob: blob, bytes: csv.length };
  };

})(window);
