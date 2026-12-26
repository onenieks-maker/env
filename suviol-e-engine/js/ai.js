/* ============================================================
   SUVIOL E-ENGINE — ai.js
   MODULE 05. AI ANALYSIS
   · 오프라인 규칙+통계 기반 엔지니어링 분석 (기본 동작 · API 불필요)
   · Gemini API 키 입력 시 심층 분석 연동 (키 하드코딩 없음 · 세션 보관)
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var AI = SE.AI = {};

  var RECOMMEND = {
    codIn: '유입 유량·수질 모니터링 주기를 단축하고, 전단 분배조 운전 조정과 고농도 유입원 추적을 권장합니다.',
    tocIn: '유입 유량·수질 모니터링 주기를 단축하고, 전단 분배조 운전 조정과 고농도 유입원 추적을 권장합니다.',
    ssIn: '유입 스크린·침사지 상태와 우천 시 유입 부하를 확인하고, 전단 저류 여유를 확보하세요.',
    inflow: '유입펌프 운전 대수와 저류조 수위를 조정하여 후단 부하 변동을 완화하세요.',
    codOut: '생물반응조 DO(1.5~2.5 mg/L)와 MLSS를 확인하고, 필요 시 송풍량 증대·F/M비 조정을 검토하세요.',
    tocOut: '생물반응조 DO와 MLSS를 확인하고, 유입 부하 대비 체류시간을 점검하세요.',
    ssOut: '응집제(PAC/고분자) 주입량과 정량펌프·용해조 상태를 점검하고, 침전조 슬러지 인발 주기를 조정하세요.',
    tnOut: '내부반송비와 호기조 DO를 조정하여 질산화·탈질 효율을 확인하세요.',
    tpOut: '응집제 주입 지점과 주입량을 점검하고, 혐기조 인 방출 상태를 확인하세요.',
    phOut: '약품 주입량과 중화조 운전 상태를 점검하세요.',
    do: '송풍량을 증대하고 산기관 막힘 여부를 점검하세요.',
    power: '송풍기·펌프의 부하를 점검하고, DO 연동 제어와 비피크 시간대 운전을 검토하세요.',
    pac: 'PAC 정량펌프·체크밸브·용해조 상태를 점검하세요.',
    polymer: '고분자 정량펌프와 용해조(겔화 여부)를 점검하고, 주입률을 재설정하세요.',
    sludge: '슬러지 인발·반송 비율과 탈수기 운전 상태를 확인하세요.',
    odor: '악취 포집·탈취 설비와 탈취제 주입량을 점검하세요.',
    mlss: '슬러지 반송·배출량을 조정하여 MLSS를 적정 범위로 유지하세요.',
    temp: '수온 변화에 따른 반응속도 저하 여부를 확인하세요.'
  };

  function e(s) { return SE.esc(s); }
  function f(v, d) { return SE.fmt(v, d === undefined ? 1 : d); }
  function pctTxt(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    if (Math.abs(v) < 0.05) return '0.0%';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }
  function deltaCls(v) { return (v > 0 ? 'up' : v < 0 ? 'down' : ''); }

  function fieldVal(A, id) {
    var fs = A.fields[id];
    return fs || null;
  }
  function monthlyVal(m, key) {
    if (!m) return null;
    return (m[key] === undefined) ? null : m[key];
  }

  /* ---------- 핵심 지표 테이블 ---------- */
  function kpiRows(A) {
    var cur = A.curMonth, prev = A.prevMonth, yoy = A.yoyMonth;
    function row(label, unit, dec, curV, prevV, yoyV, periodV, note) {
      var dMom = (curV !== null && prevV !== null && prevV !== 0) ? (curV / prevV - 1) * 100 : null;
      var dYoy = (curV !== null && yoyV !== null && yoyV !== 0) ? (curV / yoyV - 1) * 100 : null;
      return { label: label, unit: unit, dec: dec, curV: curV, prevV: prevV, yoyV: yoyV, periodV: periodV, mom: dMom, yoy: dYoy, note: note };
    }
    var rows = [];
    rows.push(row('유입유량 (일평균)', 'm³/d', 0, monthlyVal(cur, 'inflowAvg'), monthlyVal(prev, 'inflowAvg'), monthlyVal(yoy, 'inflowAvg'), A.fields.inflow.mean));
    rows.push(row('방류 COD', 'mg/L', 1, monthlyVal(cur, 'codOut'), monthlyVal(prev, 'codOut'), monthlyVal(yoy, 'codOut'), A.fields.codOut.mean, '기준 ' + (A.limits.codOut || '-') + ' mg/L'));
    rows.push(row('COD 처리효율', '%', 1, monthlyVal(cur, 'codEff'), monthlyVal(prev, 'codEff'), monthlyVal(yoy, 'codEff'), A.eff.cod.pct));
    rows.push(row('방류 TOC', 'mg/L', 1, monthlyVal(cur, 'tocOut'), monthlyVal(prev, 'tocOut'), monthlyVal(yoy, 'tocOut'), A.fields.tocOut.mean, '기준 ' + (A.limits.tocOut || '-') + ' mg/L'));
    rows.push(row('방류 SS', 'mg/L', 1, monthlyVal(cur, 'ssOut'), monthlyVal(prev, 'ssOut'), monthlyVal(yoy, 'ssOut'), A.fields.ssOut.mean, '기준 ' + (A.limits.ssOut || '-') + ' mg/L'));
    rows.push(row('약품 원단위', 'kg/m³', 4, monthlyVal(cur, 'chemUnit'), monthlyVal(prev, 'chemUnit'), monthlyVal(yoy, 'chemUnit'), A.domain.chemical.unit));
    rows.push(row('전력 원단위', 'kWh/m³', 3, monthlyVal(cur, 'powerUnit'), monthlyVal(prev, 'powerUnit'), monthlyVal(yoy, 'powerUnit'), A.domain.energy.unit));
    rows.push(row('슬러지 원단위', 'kg/m³', 3, monthlyVal(cur, 'sludgeUnit'), monthlyVal(prev, 'sludgeUnit'), monthlyVal(yoy, 'sludgeUnit'), A.domain.sludge.unit));
    return rows;
  }

  function kpiTableHtml(A) {
    var rows = kpiRows(A);
    var h = '<div class="table-wrap"><table class="ai-table"><thead><tr><th>지표</th><th>기간 평균</th><th>최근월 ' + e(A.curMonthKey ? SE.monthLabel(A.curMonthKey) : '') + '</th><th>전월비</th><th>전년동월비</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr><td>' + e(r.label) + (r.note ? ' <span class="muted">(' + e(r.note) + ')</span>' : '') + '</td>' +
        '<td class="num">' + (r.periodV !== null && r.periodV !== undefined ? f(r.periodV, r.dec) + ' <span class="unit">' + e(r.unit) + '</span>' : '—') + '</td>' +
        '<td class="num">' + (r.curV !== null && r.curV !== undefined ? f(r.curV, r.dec) : '—') + '</td>' +
        '<td class="num ' + (r.mom === null ? '' : (r.mom > 0 ? 'up' : 'down')) + '">' + pctTxt(r.mom) + '</td>' +
        '<td class="num ' + (r.yoy === null ? '' : (r.yoy > 0 ? 'up' : 'down')) + '">' + pctTxt(r.yoy) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  /* ---------- 규칙·통계 기반 분석 ---------- */
  AI.generateRule = function (A, statusInfo) {
    var site = A.site, dom = A.domain, st = statusInfo || SE.Analytics.assessStatus(A);
    var genAt = SE.nowStr();
    var srcLabel = A.source.type === 'upload' ? ('업로드 데이터 · ' + A.source.name) : (A.source.type === 'real' ? ('실데이터 매핑 · ' + A.source.name) : '전국 통합 관제 데모(가상 데이터)');
    var srcBadge = A.source.type === 'upload' ? '업로드 데이터' : (A.source.type === 'real' ? '실데이터 매핑' : '전국 통합 관제 데모');
    var sections = [];

    /* ---- 핵심 요약 ---- */
    var summary = [];
    if (!A.n) {
      summary.push('선택한 기간에 분석 가능한 데이터가 없습니다. 현장·분석 기간 또는 업로드 데이터를 확인하세요.');
    } else {
      summary.push(e(site.name) + '(' + e(site.type) + ') ' + e(A.range.label) + ' 기간 ' + SE.fmtInt(A.n) + '일 데이터 분석 결과입니다. (데이터 출처: ' + e(srcLabel) + ')');
      var cap = dom.wastewater.capacityPct;
      summary.push('유입유량 일평균 ' + f(dom.wastewater.inflowAvg, 0) + ' m³/d' + (cap !== null ? ' (설계용량의 ' + f(cap, 1) + '%)' : '') + ', COD 처리효율 ' + f(A.eff.cod.pct, 1) + '% (유입 ' + f(A.eff.cod.inW, 1) + ' → 방류 ' + f(A.eff.cod.outW, 1) + ' mg/L), TOC 처리효율 ' + f(A.eff.toc.pct, 1) + '%, SS 처리효율 ' + f(A.eff.ss.pct, 1) + '%입니다.');
      var wq = dom.water;
      summary.push('방류수질은 COD 평균 ' + f(A.fields.codOut.mean, 1) + ' mg/L(기준 ' + A.limits.codOut + '의 ' + f(dom.water.params[0].avgRatio, 0) + '%), TOC ' + f(A.fields.tocOut.mean, 1) + ' mg/L, SS ' + f(A.fields.ssOut.mean, 1) + ' mg/L이며, 기간 내 관리기준 초과는 ' + dom.water.exceedDaysTotal + '일, 수질 준수율은 ' + f(dom.water.compliancePct, 1) + '%입니다.');
      summary.push('통계적 이상 징후는 이상 에피소드 ' + A.anomalies.episodes.length + '건(항목 구간 ' + A.anomalies.groups.length + '개, 위험 ' + A.anomalies.dangerCount + '건 · 주의 ' + A.anomalies.cautionCount + '건)으로 탐지되었고, 최근 7일 이내 ' + st.recentCount + '건이 확인됩니다. 현재 최신 상태는 “' + SE.STATUS[st.status].label + '”입니다.');
      var mlab = A.curMonthKey ? SE.monthLabel(A.curMonthKey) : '최근월';
      var momBits = [];
      if (A.fields.inflow.mom.deltaPct !== null) momBits.push('유입유량 ' + pctTxt(A.fields.inflow.mom.deltaPct));
      if (A.fields.codOut.mom.deltaPct !== null) momBits.push('방류 COD ' + pctTxt(A.fields.codOut.mom.deltaPct));
      if (A.domain.chemical.momUnit !== null) momBits.push('약품 원단위 ' + pctTxt(A.domain.chemical.momUnit));
      if (A.domain.energy.momUnit !== null) momBits.push('전력 원단위 ' + pctTxt(A.domain.energy.momUnit));
      summary.push(mlab + '은 전월 대비 ' + (momBits.length ? momBits.join(', ') : '비교 데이터 부족') + ' 변동이 있습니다.');
    }
    sections.push({
      id: 'summary', title: '1. 핵심 요약', html: '<ul class="ai-list">' + summary.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>',
      plain: summary.map(function (s) { return '- ' + s.replace(/<[^>]+>/g, ''); }).join('\n')
    });

    /* ---- 전월·전년 대비 ---- */
    sections.push({
      id: 'kpi', title: '2. 주요 지표 및 전월·전년 대비', html: kpiTableHtml(A),
      plain: '주요 지표 테이블은 보고서 본문을 참고하세요.'
    });

    /* ---- 수질·처리효율 해석 ---- */
    var wqLines = [];
    dom.water.params.forEach(function (p) {
      var effTxt = p.eff !== null ? f(p.eff, 1) + '%' : '—';
      var verdict = p.eff === null ? '산출 불가' : (p.eff >= 95 ? '매우 우수' : p.eff >= 90 ? '양호' : p.eff >= 80 ? '보통' : '개선 필요');
      var ratioTxt = p.avgRatio !== null ? ('관리기준의 ' + f(p.avgRatio, 0) + '% 수준') : '';
      var exceedTxt = p.limit !== undefined ? (p.exceedDays > 0 ? ('기준 초과 ' + p.exceedDays + '일') : '기준 초과 없음') : '';
      wqLines.push('<b>' + e(p.label) + '</b>: 평균 ' + f(p.avg, p.dec) + ' ' + e(p.unit) + ' (최대 ' + f(p.max, p.dec) + ', 기준 ' + (p.limit !== undefined ? p.limit : '-') + ' ' + e(p.unit) + ') — 처리효율 ' + effTxt + ' (' + verdict + '), ' + ratioTxt + ', ' + exceedTxt + '.');
    });
    var ph = dom.water.ph;
    wqLines.push('<b>방류 pH</b>: 평균 ' + f(ph.avg, 2) + ' (범위 ' + f(ph.min, 2) + '~' + f(ph.max, 2) + ', 관리범위 ' + ph.limitMin + '~' + ph.limitMax + ') — ' + (ph.exceedDays ? ('이탈 ' + ph.exceedDays + '일') : '관리범위 유지') + '.');
    wqLines.push('<b>생물반응조</b>: DO 평균 ' + f(dom.wastewater.doAvg, 2) + ' mg/L, MLSS 평균 ' + f(dom.wastewater.mlssAvg, 0) + ' mg/L, 수온 평균 ' + f(dom.wastewater.tempAvg, 1) + ' ℃. ' + (dom.wastewater.doAvg !== null && dom.wastewater.doAvg < 1.5 ? 'DO가 다소 낮아 질산화·유기물 분해 효율 저하 우려가 있으므로 송풍량 증대를 검토하세요.' : '호기조 산소 공급은 양호한 수준입니다.'));
    sections.push({
      id: 'water', title: '3. 수질 및 처리효율 해석', html: '<ul class="ai-list">' + wqLines.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>',
      plain: wqLines.map(function (s) { return '- ' + s.replace(/<[^>]+>/g, ''); }).join('\n')
    });

    /* ---- 이상 징후 ---- */
    var anHtml = '';
    var anPlain = '';
    if (!A.anomalies.groups.length) {
      anHtml = '<p>선택 기간 내 통계적 이상 징후(Z-score ±2σ 이상) 및 관리기준 초과가 탐지되지 않았습니다. 현재 운전 상태를 유지하면서 추세를 주기적으로 모니터링하세요.</p>';
      anPlain = '선택 기간 내 이상 징후 없음';
    } else {
      anHtml += '<p class="ai-lead">총 ' + A.anomalies.episodes.length + '개 이상 에피소드 · 항목 구간 ' + A.anomalies.groups.length + '개(위험 ' + A.anomalies.dangerCount + '건 · 주의 ' + A.anomalies.cautionCount + '건)가 탐지되었습니다. 에피소드 요약 → 항목별 상세 순으로 정리했습니다.</p>';
      anHtml += '<div class="issue-row">' + A.anomalies.episodes.slice(0, 8).map(function (ep) {
        return '<span class="issue-chip ' + (ep.severity === '위험' ? 'bad' : 'warn') + '">' + e(ep.rangeLabel) + ' · ' + ep.days + '일 · ' + ep.fields.length + '개 항목 (' + e(ep.severity) + ')</span>';
      }).join('') + '</div>';
      anHtml += '<ol class="ai-list ai-anoms">';
      A.anomalies.groups.slice(0, 10).forEach(function (g) {
        var sevCls = g.severity === '위험' ? 'sev-danger' : 'sev-caution';
        var peakTxt = f(g.maxValue, SE.FIELD_MAP[g.field].dec) + ' ' + g.unit;
        var zTxt = (g.peakZ !== null && g.peakZ !== undefined) ? ('최대 ' + (g.peakZ > 0 ? '+' : '−') + Math.abs(g.peakZ).toFixed(1) + 'σ') : '';
        anHtml += '<li><span class="sev ' + sevCls + '">' + e(g.severity) + '</span> <b>' + e(g.label) + '</b> · ' + e(g.rangeLabel) + ' (' + g.count + '일) — 최대 ' + peakTxt + (zTxt ? ', ' + zTxt : '') + '<br>' +
          '<span class="ai-cause">원인 추정: ' + e(g.cause) + '</span><br>' +
          '<span class="ai-rec">권고: ' + e(RECOMMEND[g.field] || '해당 설비·공정의 운전 상태를 점검하세요.') + '</span></li>';
      });
      anHtml += '</ol>';
      anPlain = '이상 에피소드: ' + A.anomalies.episodes.slice(0, 8).map(function (ep) { return ep.rangeLabel + ' (' + ep.fields.length + '개 항목, ' + ep.severity + ')'; }).join(' / ') + '\n' +
        A.anomalies.groups.slice(0, 10).map(function (g) { return '- [' + g.severity + '] ' + g.label + ' ' + g.rangeLabel + ' (' + g.count + '일) / 원인 추정: ' + g.cause + ' / 권고: ' + (RECOMMEND[g.field] || '점검 필요'); }).join('\n');
      if (st.recentAnomalies && st.recentAnomalies.length) {
        anHtml += '<p>최근 7일 이내 탐지된 항목: ' + st.recentAnomalies.slice(0, 6).map(function (a) { return e(a.date + ' ' + a.label + ' (' + a.severity + ')'); }).join(', ') + '.</p>';
      }
    }
    sections.push({ id: 'anomaly', title: '4. 이상 징후 및 구간 해석', html: anHtml, plain: anPlain });

    /* ---- 약품·슬러지·에너지 진단 ---- */
    var b = site.base;
    var targetChem = (b.pac + b.naoh + b.polymer) / b.inflow;
    var targetPower = b.power / b.inflow;
    var targetSludge = b.sludge / b.inflow;
    var chemPct = dom.chemical.unit !== null ? (dom.chemical.unit / targetChem - 1) * 100 : null;
    var powerPct = dom.energy.unit !== null ? (dom.energy.unit / targetPower - 1) * 100 : null;
    var sludgePct = dom.sludge.unit !== null ? (dom.sludge.unit / targetSludge - 1) * 100 : null;
    var opLines = [];
    opLines.push('<b>약품</b>: PAC ' + f(dom.chemical.pacSum, 1) + ' kg, NaOH ' + f(dom.chemical.naohSum, 1) + ' kg, 고분자 ' + f(dom.chemical.polymerSum, 1) + ' kg 사용(합계 ' + f(dom.chemical.totalSum, 1) + ' kg). 약품 원단위 ' + f(dom.chemical.unit, 4) + ' kg/m³ (' + f(dom.chemical.unitG, 1) + ' g/m³), 추정 약품비 ' + SE.fmtInt(dom.chemical.cost) + '원. ' +
      (chemPct !== null ? ('사업장 기준 원단위 대비 ' + pctTxt(chemPct) + ' ' + (chemPct > 8 ? '— 약품 주입 최적화 여지가 있습니다.' : chemPct < -8 ? '— 효율적으로 운영되고 있습니다.' : '— 기준 범위 내입니다.')) : ''));
    opLines.push('<b>슬러지</b>: 기간 발생량 ' + f(dom.sludge.sum, 0) + ' kg(일평균 ' + f(dom.sludge.avg, 0) + ' kg/d), 원단위 ' + f(dom.sludge.unit, 3) + ' kg/m³, 평균 함수율 ' + f(dom.sludge.moistureAvg, 1) + '%. 추정 처리비 ' + SE.fmtInt(dom.sludge.cost) + '원. ' +
      (dom.sludge.moistureAvg !== null && dom.sludge.moistureAvg > b.sludgeMoisture + 1.5 ? '함수율이 기준보다 높아 탈수기 벨트 장력·응집 상태 점검이 필요합니다.' : '함수율은 양호한 수준입니다.') +
      (sludgePct !== null ? (' 원단위는 기준 대비 ' + pctTxt(sludgePct) + '.') : ''));
    opLines.push('<b>에너지</b>: 전력 사용량 ' + f(dom.energy.sum, 0) + ' kWh(일평균 ' + f(dom.energy.avg, 0) + ' kWh/d, 최대 ' + f(dom.energy.max, 0) + ' kWh' + (dom.energy.maxDate ? ' · ' + dom.energy.maxDate : '') + '). 전력 원단위 ' + f(dom.energy.unit, 3) + ' kWh/m³, 추정 전력비 ' + SE.fmtInt(dom.energy.cost) + '원. ' +
      (powerPct !== null ? ('기준 원단위 대비 ' + pctTxt(powerPct) + ' ' + (powerPct > 8 ? '— 송풍기 제어 최적화로 절감 여지가 있습니다.' : powerPct < -8 ? '— 에너지 효율이 우수합니다.' : '— 기준 범위 내입니다.')) : ''));
    opLines.push('<b>대기방지</b>: 악취농도 평균 ' + f(dom.air.odorAvg, 0) + ' ppm(최대 ' + f(dom.air.odorMax, 0) + ' ppm, 기준 ' + dom.air.odorLimit + ' ppm), 기준 초과 ' + dom.air.exceedDays + '일. 탈취제 사용량 ' + f(dom.air.deodorSum, 1) + ' kg(원단위 ' + f(dom.air.deodorUnit, 4) + ' kg/m³).');
    sections.push({
      id: 'ops', title: '5. 약품·슬러지·에너지·대기 운영 진단', html: '<ul class="ai-list">' + opLines.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ul>',
      plain: opLines.map(function (s) { return '- ' + s.replace(/<[^>]+>/g, ''); }).join('\n')
    });

    /* ---- 운영 개선 의견 ---- */
    var recs = [];
    var topGroup = A.anomalies.groups[0];
    if (topGroup) recs.push('[' + topGroup.severity + '] ' + topGroup.label + ' ' + topGroup.rangeLabel + ' 구간을 우선 조치하세요. ' + (RECOMMEND[topGroup.field] || ''));
    if (wq.params[0].exceedDays > 0 || (wq.params[0].avgRatio !== null && wq.params[0].avgRatio > 80)) recs.push('방류 COD가 관리기준의 ' + f(wq.params[0].avgRatio, 0) + '% 수준입니다. 생물반응조 DO·MLSS 및 F/M비를 재점검하고, 필요 시 송풍량과 반송량을 조정하세요.');
    if (wq.params[2].exceedDays > 0) recs.push('방류 SS 초과가 ' + wq.params[2].exceedDays + '일 발생했습니다. 응집제 주입률(Jar test) 재설정과 침전조 슬러지 인발 주기 조정을 검토하세요.');
    if (chemPct !== null && chemPct > 8) recs.push('약품 원단위(' + f(dom.chemical.unit, 4) + ' kg/m³)가 기준 대비 ' + pctTxt(chemPct) + ' 높습니다. PAC·고분자 주입률을 비커시험으로 최적화하고 정량펌프 교정 주기를 확인하세요.');
    if (powerPct !== null && powerPct > 8) recs.push('전력 원단위(' + f(dom.energy.unit, 3) + ' kWh/m³)가 기준 대비 ' + pctTxt(powerPct) + ' 높습니다. DO 연동 송풍기 제어, 야간·비피크 시간대 탈수 운전을 검토하세요.');
    if (dom.sludge.moistureAvg !== null && dom.sludge.moistureAvg > b.sludgeMoisture + 1.5) recs.push('슬러지 함수율(' + f(dom.sludge.moistureAvg, 1) + '%)이 기준보다 높습니다. 탈수기 벨트 장력·여과포 상태와 고분자 주입량을 점검하세요.');
    if (dom.air.exceedDays > 0) recs.push('악취 기준 초과 ' + dom.air.exceedDays + '일이 발생했습니다. 악취 포집 덕트와 탈취 설비, 탈취제 주입량을 점검하세요.');
    if (dom.equipment.open > 0) recs.push('점검중 설비 ' + dom.equipment.open + '건(' + dom.equipment.events.filter(function (x) { return x.status === '점검중'; }).map(function (x) { return x.equipment; }).join(', ') + ')의 조치 완료 여부를 확인하세요.');
    var dq = A.dataQuality;
    if (dq.missingCells > 0 || dq.duplicateCount > 0 || dq.invalidDateCount > 0 || dq.invalidNumberCount > 0) {
      recs.push('데이터 품질: 결측 ' + dq.missingCells + '셀, 중복 날짜 ' + dq.duplicateCount + '건, 날짜 오류 ' + dq.invalidDateCount + '건, 숫자 오류 ' + dq.invalidNumberCount + '건이 확인되었습니다. 계측기·입력 양식을 점검하세요.');
    }
    if (!topGroup && !(chemPct > 8) && !(powerPct > 8)) recs.push('기간 내 뚜렷한 이상 없이 안정적으로 운영되고 있습니다. 현 운전 조건을 유지하고 주 1회 추세와 원단위를 모니터링하세요.');
    recs.push('3D 시설 관제에서 최신 수위·경보 상태를 확인하고, 이상 구간은 전일·전주 데이터와 함께 비교 검토하세요.');
    sections.push({
      id: 'recs', title: '6. 운영 개선 의견', html: '<ol class="ai-list">' + recs.map(function (r) { return '<li>' + e(r) + '</li>'; }).join('') + '</ol>',
      plain: recs.map(function (r, i) { return (i + 1) + '. ' + r; }).join('\n')
    });

    /* ---- 월간 보고서 초안 ---- */
    var m = A.curMonth || null;
    var mLab = m ? m.label : (A.range.label);
    var draftLines = [];
    if (m) {
      draftLines.push('[제목] ' + mLab + ' ' + site.name + '(' + site.type + ') 환경처리시설 운영 분석 보고서 (초안)');
      draftLines.push('1. 개요 — ' + mLab + '(' + m.days + '일) ' + site.name + ' 운영 데이터를 분석한 결과입니다. 데이터 출처: ' + srcLabel + '.');
      draftLines.push('2. 운영 실적 — 유입유량 일평균 ' + f(m.inflowAvg, 0) + ' m³/d, 월 합계 ' + f(m.inflowSum, 0) + ' m³ (설계용량의 ' + f(se_ratio(m.inflowAvg, site.designFlow), 1) + '%). 방류유량 일평균 ' + f(m.outflowAvg, 0) + ' m³/d.');
      draftLines.push('3. 수질 관리 — 방류 COD 평균 ' + f(m.codOut, 1) + ' mg/L (기준 ' + A.limits.codOut + ', 처리효율 ' + f(m.codEff, 1) + '%), TOC ' + f(m.tocOut, 1) + ' mg/L (효율 ' + f(m.tocEff, 1) + '%), SS ' + f(m.ssOut, 1) + ' mg/L (효율 ' + f(m.ssEff, 1) + '%), T-N ' + f(m.tnOut, 1) + ' mg/L, T-P ' + f(m.tpOut, 2) + ' mg/L, 방류 pH ' + f(m.phOut, 2) + '. 관리기준 초과 ' + (m.exceedDays || 0) + '일.');
      draftLines.push('4. 이상 징후 및 조치 — ' + (A.anomalies.groups.length ? ('해당 월 이상 구간: ' + A.anomalies.groups.filter(function (g) { return g.end >= m.key + '-01' && g.start <= m.key + '-31'; }).slice(0, 4).map(function (g) { return g.label + ' ' + g.rangeLabel + '(' + g.severity + ')'; }).join(', ') + '. ' + (topGroup ? '원인 추정: ' + topGroup.cause + '. 조치: ' + (RECOMMEND[topGroup.field] || '운전 점검') : '')) : '해당 월 통계적 이상 징후 없음.'));
      draftLines.push('5. 약품·슬러지·에너지 — 약품 사용량 ' + f(m.chemTotal, 1) + ' kg (원단위 ' + f(m.chemUnit, 4) + ' kg/m³, 약품비 ' + SE.fmtInt(m.chemCost) + '원), 슬러지 ' + f(m.sludge, 0) + ' kg (원단위 ' + f(m.sludgeUnit, 3) + ' kg/m³, 함수율 ' + f(m.sludgeMoisture, 1) + '%), 전력 ' + f(m.power, 0) + ' kWh (원단위 ' + f(m.powerUnit, 3) + ' kWh/m³, 전력비 ' + SE.fmtInt(m.powerCost) + '원).');
      draftLines.push('6. 개선 계획 — ' + recs.slice(0, 3).join(' '));
      draftLines.push('※ 본 초안은 규칙·통계 기반 자동 생성 결과이며, 현장 확인 후 최종 보고서로 확정하시기 바랍니다.');
    } else {
      draftLines.push('선택 기간에 월별 데이터가 없어 초안을 생성할 수 없습니다.');
    }
    var draftPlain = draftLines.join('\n');
    var draftHtml = draftLines.map(function (ln) {
      if (/^\[제목\]/.test(ln)) return '<h4 class="draft-title">' + e(ln.replace('[제목] ', '')) + '</h4>';
      if (/^\d\./.test(ln)) return '<p class="draft-p">' + e(ln) + '</p>';
      if (/^※/.test(ln)) return '<p class="muted small">' + e(ln) + '</p>';
      return '<p>' + e(ln) + '</p>';
    }).join('');
    sections.push({ id: 'draft', title: '7. 월간 보고서 초안', html: '<div class="ai-draft">' + draftHtml + '</div>', plain: draftPlain });

    function se_ratio(a, b) { return (a && b) ? a / b * 100 : null; }

    var plain = 'SUVIOL E-ENGINE AI 분석 (규칙·통계 기반 · 오프라인)\n' + site.name + ' · ' + A.range.label + ' · ' + srcLabel + ' · 생성 ' + genAt + '\n\n' +
      sections.map(function (s) { return '## ' + s.title + '\n' + s.plain; }).join('\n\n');

    return {
      mode: 'rule', generatedAt: genAt, title: site.name + ' ' + A.range.label + ' 분석 의견', badge: '오프라인 규칙·통계 분석',
      sourceBadge: srcBadge, sections: sections, plain: plain
    };
  };

  /* ============================================================
     Gemini 심층 분석 (선택 · 키는 세션에만 보관)
     ============================================================ */
  /* 미니앱 app.py 의 AI_MODELS 와 같은 4종·같은 순서로 맞춘다.
     (gemini-2.5-flash · 2.0-flash · 2.5-pro 는 2026-12-22 실측 404 "no longer available to new users") */
  AI.GEMINI_MODELS = [
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (권장 · 기본)' },
    { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Latest' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' }
  ];
  /* 503(high demand)·429·404 등 일시 혼잡 시 예비 모델로 자동 재시도할 HTTP 상태 */
  AI.GEMINI_RETRY_STATUS = [404, 429, 500, 502, 503, 504];

  AI.buildSummaryForPrompt = function (A, statusInfo) {
    var st = statusInfo || SE.Analytics.assessStatus(A);
    var dom = A.domain;
    var summary = {
      site: A.site.name + ' (' + A.site.type + ')',
      period: A.range.label,
      days: A.n,
      dataSource: A.source.type === 'upload' ? ('업로드: ' + A.source.name) : (A.source.type === 'real' ? ('실데이터 매핑: ' + A.source.name) : '전국 통합 관제 데모(가상 데이터)'),
      limits: A.limits,
      kpi: {
        inflowAvg_m3d: round1(dom.wastewater.inflowAvg), inflowSum_m3: round1(dom.wastewater.inflowSum),
        designFlow_m3d: A.site.designFlow, capacityPct: round1(dom.wastewater.capacityPct),
        codEff_pct: round2(A.eff.cod && A.eff.cod.pct), tocEff_pct: round2(A.eff.toc && A.eff.toc.pct), ssEff_pct: round2(A.eff.ss && A.eff.ss.pct),
        tnEff_pct: round2(A.eff.tn && A.eff.tn.pct), tpEff_pct: round2(A.eff.tp && A.eff.tp.pct),
        doAvg: round2(dom.wastewater.doAvg), mlssAvg: round1(dom.wastewater.mlssAvg), tempAvg: round1(dom.wastewater.tempAvg),
        exceedDaysTotal: dom.water.exceedDaysTotal, compliancePct: round1(dom.water.compliancePct),
        chemUnit_kg_per_m3: round4(dom.chemical.unit), chemCost_won: Math.round(dom.chemical.cost || 0),
        sludgeUnit_kg_per_m3: round4(dom.sludge.unit), sludgeMoistureAvg: round1(dom.sludge.moistureAvg),
        powerUnit_kWh_per_m3: round4(dom.energy.unit), powerCost_won: Math.round(dom.energy.cost || 0),
        odorAvg_ppm: round1(dom.air.odorAvg), odorExceedDays: dom.air.exceedDays
      },
      waterParams: dom.water.params.map(function (p) { return { name: p.label, avg: round2(p.avg), max: round2(p.max), limit: p.limit, exceedDays: p.exceedDays, efficiency_pct: round2(p.eff) }; }),
      monthly: A.monthly.slice(-12).map(function (m) {
        return { month: m.key, days: m.days, inflowAvg: round0(m.inflowAvg), codOut: round2(m.codOut), tocOut: round2(m.tocOut), ssOut: round2(m.ssOut), codEff: round2(m.codEff), chemUnit: round4(m.chemUnit), powerUnit: round4(m.powerUnit), sludgeUnit: round4(m.sludgeUnit), exceedDays: m.exceedDays, anomalyCount: m.anomalyCount };
      }),
      anomalyGroups: A.anomalies.groups.slice(0, 12).map(function (g) { return { field: g.label, severity: g.severity, start: g.start, end: g.end, days: g.count, maxValue: round2(g.maxValue), peakZ: round2(g.peakZ), assumedCause: g.cause }; }),
      recentStatus: { status: st.status, recent7dCount: st.recentCount, reasons: st.reasons },
      dataQuality: { missingCells: A.dataQuality.missingCells, duplicateDates: A.dataQuality.duplicateCount, invalidDates: A.dataQuality.invalidDateCount, invalidNumbers: A.dataQuality.invalidNumberCount }
    };
    function round0(v) { return (v === null || v === undefined) ? null : Math.round(v); }
    function round1(v) { return (v === null || v === undefined) ? null : Math.round(v * 10) / 10; }
    function round2(v) { return (v === null || v === undefined) ? null : Math.round(v * 100) / 100; }
    function round4(v) { return (v === null || v === undefined) ? null : Math.round(v * 10000) / 10000; }
    return summary;
  };

  /* 직접 호출(정적 웹) — 선택 모델이 503·429·404 등으로 막히면 예비 모델로 자동 재시도 */
  AI.geminiAnalyze = async function (opts) {
    var apiKey = (opts.apiKey || '').trim();
    if (!apiKey) throw new Error('Gemini API 키를 입력해 주세요.');
    var model0 = opts.model || AI.GEMINI_MODELS[0].id;
    if (!/^[a-z0-9.\-]+$/i.test(model0)) throw new Error('모델 이름이 올바르지 않습니다.');
    var summary = AI.buildSummaryForPrompt(opts.analysis, opts.statusInfo);
    var system = '당신은 한국의 환경처리시설(폐수처리장) 운영을 진단하는 수석 환경 엔지니어입니다. 반드시 제공된 통계 요약에 있는 수치만 근거로 삼고, 확인되지 않은 사실을 만들지 마세요. 한국어로 간결하고 실무적으로 작성하며 다음 순서의 소제목을 사용하세요: 1) 핵심 요약 2) 이상 징후 해석과 원인 추정 3) 운영 개선 의견(우선순위 3~5개, 실행 가능하게) 4) 월간 보고서 초안(제목·개요·실적·수질·이상·개선계획) 5) 추가 확인이 필요한 사항. 수치는 단위와 함께 표기하고, 가상 시연 데이터임을 필요 시 명시하세요.';
    var userPrompt = '아래 환경처리시설 통계 요약을 분석해 주세요.\n\n```json\n' + JSON.stringify(summary) + '\n```' + (opts.extra ? ('\n\n추가 요청: ' + opts.extra) : '');
    var chain = [model0];
    AI.GEMINI_MODELS.forEach(function (m) { if (chain.indexOf(m.id) < 0) chain.push(m.id); });
    var t0 = performance.now();
    var lastErr = null;
    for (var i = 0; i < chain.length; i++) {
      var model = chain[i];
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 30000);
      var res = null, netErr = null;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 3072 }
          }),
          signal: ctrl.signal
        });
      } catch (err) {
        netErr = err;
      }
      clearTimeout(timer);
      if (netErr) {
        lastErr = (netErr.name === 'AbortError')
          ? new Error('Gemini 응답 시간 초과(30초). 잠시 후 다시 시도해 주세요.')
          : new Error('네트워크 연결에 실패했습니다. Pickle 앱 내부(오프라인)에서는 Gemini API에 직접 접속할 수 없으므로, 오프라인 규칙·통계 분석 결과를 사용해 주세요.');
        if (i < chain.length - 1) continue;
        throw lastErr;
      }
      var body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      if (!res.ok) {
        var msg = body && body.error && body.error.message ? body.error.message : ('HTTP ' + res.status);
        if (res.status === 400 && /API key/i.test(msg)) throw new Error('API 키가 유효하지 않습니다. 키를 다시 확인해 주세요.');
        if (res.status === 403) throw new Error('API 키 권한 또는 API 활성화 상태를 확인해 주세요. (' + msg.slice(0, 120) + ')');
        if (AI.GEMINI_RETRY_STATUS.indexOf(res.status) >= 0) {
          lastErr = new Error(res.status === 429 ? '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.'
            : (res.status === 503 ? 'Gemini 모델이 일시 혼잡합니다(503). 잠시 후 다시 시도해 주세요.'
              : 'Gemini API 오류 (' + res.status + '): ' + String(msg).slice(0, 200)));
          if (i < chain.length - 1) continue;
          throw lastErr;
        }
        throw new Error('Gemini API 오류 (' + res.status + '): ' + String(msg).slice(0, 200));
      }
      var text = '';
      try {
        var cand = body.candidates && body.candidates[0];
        var parts = (cand && cand.content && cand.content.parts) || [];
        text = parts.map(function (p) { return p.text || ''; }).join('\n').trim();
      } catch (e2) { text = ''; }
      if (!text) {
        lastErr = new Error('Gemini 응답에서 텍스트를 받지 못했습니다.');
        if (i < chain.length - 1) continue;
        throw lastErr;
      }
      return { text: text, model: model, requestedModel: model0, fallback: model !== model0,
               elapsedMs: Math.round(performance.now() - t0) };
    }
    throw lastErr || new Error('Gemini 호출에 실패했습니다.');
  };

  /* 텍스트를 간단한 HTML로 (소제목·번호·불릿) */
  AI.renderGeminiText = function (text) {
    var lines = String(text || '').split(/\n/);
    var out = '';
    var inList = false;
    function closeList() { if (inList) { out += '</ul>'; inList = false; } }
    lines.forEach(function (ln) {
      var t = ln.trim();
      if (!t) { closeList(); return; }
      if (/^#{1,6}\s+/.test(t) || /^\*\*[^*]+\*\*$/.test(t) || /^\d\)\s*/.test(t) || /^\[\d\]/.test(t)) {
        closeList();
        out += '<h4 class="ai-g-head">' + e(t.replace(/^#{1,6}\s+/, '').replace(/^\*\*|\*\*$/g, '')) + '</h4>';
      } else if (/^[-•*]\s+/.test(t)) {
        if (!inList) { out += '<ul class="ai-list">'; inList = true; }
        out += '<li>' + e(t.replace(/^[-•*]\s+/, '')) + '</li>';
      } else {
        closeList();
        out += '<p>' + e(t) + '</p>';
      }
    });
    closeList();
    return out;
  };

})(window);
