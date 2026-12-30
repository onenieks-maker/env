/* ============================================================
   SUVIOL E-ENGINE — analytics.js
   MODULE 03. DATA ANALYTICS
   집계(일/월/연) · 전월/전년 대비 · 처리효율 · 원단위 · 결측/중복 ·
   Z-score/임계값 이상 징후 · 7대 분야 요약
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var AN = SE.Analytics = {};

  var SUM_FIELDS = { inflow: 1, outflow: 1, pac: 1, naoh: 1, polymer: 1, sludge: 1, power: 1, deodorChem: 1 };
  AN.SUM_FIELDS = SUM_FIELDS;

  var ANOM_FIELDS = ['codIn', 'tocIn', 'ssIn', 'inflow', 'codOut', 'tocOut', 'ssOut', 'tnOut', 'tpOut', 'do', 'power', 'pac', 'polymer', 'sludge', 'odor'];
  AN.Z_CAUTION = 2.5; AN.Z_DANGER = 3.2;
  var LIMIT_FIELDS = ['codOut', 'tocOut', 'ssOut', 'tnOut', 'tpOut'];

  var FIELD_CAUSE = {
    codIn: '유입 유기물 부하 급증(상류 공정 이상 또는 우천 영향)',
    tocIn: '유입 유기물 부하 급증(상류 공정 이상 또는 우천 영향)',
    ssIn: '유입 부유물질 급증(강우 또는 상류 배출 변동)',
    inflow: '유입유량 급변(강우 유입 또는 펌프 운전 변화)',
    codOut: '방류 COD 상승(생물반응조 DO·MLSS 및 응집침전 상태 점검 필요)',
    tocOut: '방류 TOC 상승(생물반응조 처리효율 저하 가능)',
    ssOut: '방류 SS 상승(응집제 주입 및 침전조 슬러지 상태 점검 필요)',
    tnOut: '방류 T-N 상승(질산화 반응 및 내부반송 조건 점검 필요)',
    tpOut: '방류 T-P 상승(응집제 주입 및 혐기조 상태 점검 필요)',
    phOut: '방류 pH 이탈(약품 주입량 및 중화 상태 점검 필요)',
    do: '용존산소 변동(송풍량 및 유입 부하 변화 가능)',
    power: '전력 사용량 이상(송풍기·펌프 부하 변동 또는 전원 이상)',
    pac: 'PAC 주입량 변동(정량펌프·용해조 상태 점검 필요)',
    polymer: '고분자 주입량 저하(정량펌프 및 용해조 상태 점검 필요)',
    sludge: '슬러지 발생량 변동(유입 부하 및 응집 상태 영향)',
    odor: '악취 농도 상승(탈취 설비 효율 저하 또는 고농도 유입)',
    mlss: 'MLSS 변동(슬러지 반송·배출량 조정 필요)',
    temp: '수온 변동(계절 요인 또는 유입온도 변화)'
  };
  AN.FIELD_CAUSE = FIELD_CAUSE;
  SE.FIELD_CAUSE = FIELD_CAUSE;

  function pct(part, whole) { return (whole && isFinite(whole) && whole !== 0) ? (part / whole - 1) * 100 : null; }
  function addMonth(ym, delta) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + delta;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }
  AN.addMonth = addMonth;

  /* ---------- 분석 기간 계산 ---------- */
  AN.periodRange = function (records, key, anchor) {
    if (!records || !records.length) return { key: key, start: null, end: null, label: '데이터 없음', anchor: null };
    var end = anchor || records[records.length - 1].date;
    // anchor 이후 데이터 제한
    var minDate = records[0].date;
    if (key === 'all') return { key: 'all', start: minDate, end: end, label: minDate + ' ~ ' + end, anchor: end };
    var p = SE.PERIODS.filter(function (x) { return x.key === key; })[0] || { months: 12 };
    var ym = end.slice(0, 7);
    var startYm = addMonth(ym, -(p.months - 1));
    var start = startYm + '-01';
    if (start < minDate) start = minDate;
    return { key: key, start: start, end: end, label: start + ' ~ ' + end, anchor: end };
  };

  /* ---------- 월별 버킷 ---------- */
  function newBucket(key) {
    var b = { key: key, days: 0, exceedDays: 0, exceedAnyDays: 0, f: {} };
    return b;
  }
  function acc(b, f, v, w) {
    if (v === null || v === undefined || isNaN(v)) return;
    var a = b.f[f] || (b.f[f] = { sum: 0, n: 0, wsum: 0, wn: 0, min: Infinity, max: -Infinity });
    a.sum += v; a.n++;
    if (w > 0) { a.wsum += v * w; a.wn += w; }
    if (v < a.min) a.min = v;
    if (v > a.max) a.max = v;
  }
  function fMean(b, f) { var a = b.f[f]; return (a && a.n) ? a.sum / a.n : null; }
  function fSum(b, f) { var a = b.f[f]; return (a && a.n) ? a.sum : null; }
  function fWMean(b, f) { var a = b.f[f]; if (!a || !a.n) return null; return a.wn > 0 ? a.wsum / a.wn : a.sum / a.n; }
  function fMin(b, f) { var a = b.f[f]; return (a && a.n) ? a.min : null; }
  function fMax(b, f) { var a = b.f[f]; return (a && a.n) ? a.max : null; }
  function effPct(b, inF, outF) {
    var i = fWMean(b, inF), o = fWMean(b, outF);
    if (i === null || o === null || i <= 0) return null;
    return (1 - o / i) * 100;
  }

  function summarizeMonth(b, site) {
    var prices = site.prices || {};
    var m = {
      key: b.key, label: SE.monthLabel(b.key), days: b.days,
      inflowSum: fSum(b, 'inflow'), inflowAvg: fMean(b, 'inflow'), inflowMax: fMax(b, 'inflow'), inflowMin: fMin(b, 'inflow'),
      outflowSum: fSum(b, 'outflow'), outflowAvg: fMean(b, 'outflow'),
      codIn: fWMean(b, 'codIn'), codOut: fWMean(b, 'codOut'),
      tocIn: fWMean(b, 'tocIn'), tocOut: fWMean(b, 'tocOut'),
      ssIn: fWMean(b, 'ssIn'), ssOut: fWMean(b, 'ssOut'),
      tnIn: fWMean(b, 'tnIn'), tnOut: fWMean(b, 'tnOut'),
      tpIn: fWMean(b, 'tpIn'), tpOut: fWMean(b, 'tpOut'),
      phIn: fMean(b, 'phIn'), phOut: fMean(b, 'phOut'), phOutMin: fMin(b, 'phOut'), phOutMax: fMax(b, 'phOut'),
      do: fMean(b, 'do'), mlss: fMean(b, 'mlss'), temp: fMean(b, 'temp'),
      pac: fSum(b, 'pac'), naoh: fSum(b, 'naoh'), polymer: fSum(b, 'polymer'),
      sludge: fSum(b, 'sludge'), sludgeMoisture: fMean(b, 'sludgeMoisture'),
      power: fSum(b, 'power'), odor: fMean(b, 'odor'), odorMax: fMax(b, 'odor'),
      deodorChem: fSum(b, 'deodorChem'),
      exceedDays: b.exceedDays, anomalyCount: 0
    };
    m.codEff = effPct(b, 'codIn', 'codOut');
    m.tocEff = effPct(b, 'tocIn', 'tocOut');
    m.ssEff = effPct(b, 'ssIn', 'ssOut');
    m.tnEff = effPct(b, 'tnIn', 'tnOut');
    m.tpEff = effPct(b, 'tpIn', 'tpOut');
    var chemTotal = (m.pac || 0) + (m.naoh || 0) + (m.polymer || 0);
    var hasChemM = (m.pac !== null || m.naoh !== null || m.polymer !== null);
    var flow = m.inflowSum || 0;
    m.chemTotal = hasChemM ? chemTotal : null;
    m.chemUnit = hasChemM && flow > 0 ? chemTotal / flow : null;           // kg/m³
    m.sludgeUnit = (flow > 0 && m.sludge !== null) ? m.sludge / flow : null;
    m.powerUnit = (flow > 0 && m.power !== null) ? m.power / flow : null;  // kWh/m³
    m.deodorUnit = (flow > 0 && m.deodorChem !== null) ? m.deodorChem / flow : null;
    m.chemCost = hasChemM ? ((m.pac || 0) * (prices.pac || 0) + (m.naoh || 0) * (prices.naoh || 0) + (m.polymer || 0) * (prices.polymer || 0)) : null;
    m.sludgeCost = m.sludge !== null ? (m.sludge * (prices.sludge || 0)) : null;
    m.powerCost = m.power !== null ? (m.power * (prices.power || 0)) : null;
    m.totalCost = (hasChemM || m.sludge !== null || m.power !== null) ? ((m.chemCost || 0) + (m.sludgeCost || 0) + (m.powerCost || 0)) : null;
    return m;
  }

  /* ---------- 통계 ---------- */
  function stat(values) {
    var n = 0, sum = 0, min = Infinity, max = -Infinity;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (v === null || v === undefined || isNaN(v)) continue;
      n++; sum += v; if (v < min) min = v; if (v > max) max = v;
    }
    if (!n) return { n: 0, mean: null, sum: null, min: null, max: null, std: null };
    var mean = sum / n, sq = 0;
    for (var j = 0; j < values.length; j++) {
      var w = values[j];
      if (w === null || w === undefined || isNaN(w)) continue;
      sq += (w - mean) * (w - mean);
    }
    var std = n > 1 ? Math.sqrt(sq / (n - 1)) : 0;
    return { n: n, mean: mean, sum: sum, min: min, max: max, std: std };
  }
  AN.stat = stat;

  /* ---------- 이상 징후 탐지 ---------- */
  function fmtVal(v, dec) { return SE.fmt(v, dec); }
  function detectAnomalies(periodRecs, site, fields) {
    var limits = site.limits || {};
    var anomalies = [];
    var byDateField = {};
    // 1) 한계값(관리기준) 검사
    for (var i = 0; i < periodRecs.length; i++) {
      var r = periodRecs[i];
      var dayFlags = false;
      for (var li = 0; li < LIMIT_FIELDS.length; li++) {
        var lf = LIMIT_FIELDS[li], lim = limits[lf];
        if (lim === undefined) continue;
        var v = r[lf];
        if (v === null || v === undefined) continue;
        var f = SE.FIELD_MAP[lf];
        if (v > lim) {
          anomalies.push({
            date: r.date, field: lf, label: f.label, unit: f.unit, value: v, limit: lim, severity: '위험', type: 'limit', z: null,
            message: f.label + ' ' + fmtVal(v, f.dec) + ' ' + f.unit + ' — 관리기준 ' + fmtVal(lim, f.dec) + ' 초과'
          });
          dayFlags = true;
        } else if (v >= lim * 0.85) {
          anomalies.push({
            date: r.date, field: lf, label: f.label, unit: f.unit, value: v, limit: lim, severity: '주의', type: 'watch', z: null,
            message: f.label + ' ' + fmtVal(v, f.dec) + ' ' + f.unit + ' — 관리기준의 ' + Math.round(v / lim * 100) + '% 도달'
          });
          dayFlags = true;
        }
      }
      // pH
      if (r.phOut !== null && r.phOut !== undefined) {
        if (r.phOut < limits.phMin || r.phOut > limits.phMax) {
          anomalies.push({
            date: r.date, field: 'phOut', label: '방류 pH', unit: 'pH', value: r.phOut, limit: limits.phMin + '~' + limits.phMax, severity: '위험', type: 'limit', z: null,
            message: '방류 pH ' + SE.fmt(r.phOut, 2) + ' — 관리범위 ' + limits.phMin + '~' + limits.phMax + ' 이탈'
          });
        } else if (r.phOut < limits.phMin + 0.3 || r.phOut > limits.phMax - 0.3) {
          anomalies.push({
            date: r.date, field: 'phOut', label: '방류 pH', unit: 'pH', value: r.phOut, limit: limits.phMin + '~' + limits.phMax, severity: '주의', type: 'watch', z: null,
            message: '방류 pH ' + SE.fmt(r.phOut, 2) + ' — 관리범위 경계 도달'
          });
        }
      }
      // 악취
      if (limits.odor !== undefined && r.odor !== null && r.odor !== undefined) {
        if (r.odor > limits.odor) {
          anomalies.push({ date: r.date, field: 'odor', label: '악취농도', unit: 'ppm', value: r.odor, limit: limits.odor, severity: '위험', type: 'limit', z: null, message: '악취농도 ' + SE.fmtInt(r.odor) + ' ppm — 관리기준 ' + SE.fmtInt(limits.odor) + ' 초과' });
        } else if (r.odor >= limits.odor * 0.85) {
          anomalies.push({ date: r.date, field: 'odor', label: '악취농도', unit: 'ppm', value: r.odor, limit: limits.odor, severity: '주의', type: 'watch', z: null, message: '악취농도 ' + SE.fmtInt(r.odor) + ' ppm — 관리기준의 ' + Math.round(r.odor / limits.odor * 100) + '% 도달' });
        }
      }
    }
    // 2) Z-score 검사
    for (var fi = 0; fi < ANOM_FIELDS.length; fi++) {
      var fld = ANOM_FIELDS[fi];
      var fdef = SE.FIELD_MAP[fld];
      var vals = periodRecs.map(function (x) { return x[fld]; });
      var st = stat(vals);
      if (st.n < 10 || !st.std || st.std < 1e-9) continue;
      for (var ri = 0; ri < periodRecs.length; ri++) {
        var rec = periodRecs[ri];
        var val = rec[fld];
        if (val === null || val === undefined) continue;
        // pH·수온은 절대 임계만 사용 (계절 변동이 정상)
        if (fld === 'temp') continue;
        var z = (val - st.mean) / st.std;
        if (Math.abs(z) < AN.Z_CAUTION) continue;
        // 상대 편차가 7% 미만인 미세 변동은 이상으로 보지 않음
        if (st.mean !== 0 && Math.abs(val - st.mean) / Math.abs(st.mean) < 0.07) continue;
        var sev = Math.abs(z) >= AN.Z_DANGER ? '위험' : '주의';
        anomalies.push({
          date: rec.date, field: fld, label: fdef.label, unit: fdef.unit, value: val, limit: null, severity: sev, type: 'z', z: z, mean: st.mean,
          message: fdef.label + ' ' + fmtVal(val, fdef.dec) + ' ' + fdef.unit + ' — 기간 평균 ' + fmtVal(st.mean, fdef.dec) + ' 대비 ' + (z > 0 ? '+' : '−') + Math.abs(z).toFixed(1) + 'σ'
        });
      }
    }
    // 5) 상대 편차 7% 미만 Z-flag는 제외 (제한 임계는 유지)
    anomalies = anomalies.filter(function (an) {
      if (an.type !== 'z') return true;
      if (!an.mean) return true;
      return Math.abs(an.value - an.mean) / Math.abs(an.mean) >= 0.07;
    });
    // 3) (날짜, 항목) 중복 제거: 심각도·유형 우선순위
    var rank = { '위험': 3, '주의': 2 };
    var typeRank = { limit: 3, z: 2, watch: 1 };
    for (var a = 0; a < anomalies.length; a++) {
      var an = anomalies[a];
      var key = an.date + '|' + an.field;
      var prev = byDateField[key];
      if (!prev || rank[an.severity] > rank[prev.severity] || (rank[an.severity] === rank[prev.severity] && typeRank[an.type] > typeRank[prev.type])) {
        byDateField[key] = an;
      }
    }
    var list = [];
    for (var k in byDateField) list.push(byDateField[k]);
    list.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : (rank[y.severity] - rank[x.severity]); });
    // 4) 연속 구간 묶기 (항목별, 2일 이내 간격)
    var groups = [];
    var byField = {};
    list.forEach(function (an) { (byField[an.field] = byField[an.field] || []).push(an); });
    Object.keys(byField).forEach(function (f) {
      var arr = byField[f].slice().sort(function (p, q) { return p.date < q.date ? -1 : 1; });
      var cur = null;
      arr.forEach(function (an) {
        if (cur && SE.daysBetween(cur.end, an.date) <= 3) {
          cur.end = an.date; cur.count++;
          if (rank[an.severity] > rank[cur.severity]) cur.severity = an.severity;
          if (an.z !== null && (cur.peakZ === null || Math.abs(an.z) > Math.abs(cur.peakZ))) cur.peakZ = an.z;
          if (!cur.peak || (rank[an.severity] > rank[cur.peak.severity])) cur.peak = an;
          if (an.value > cur.maxValue) cur.maxValue = an.value;
          cur.items.push(an);
        } else {
          cur = { field: f, label: an.label, unit: an.unit, start: an.date, end: an.date, count: 1, severity: an.severity, peakZ: an.z, peak: an, maxValue: an.value, items: [an] };
          groups.push(cur);
        }
      });
    });
    groups.forEach(function (g) {
      g.rangeLabel = g.start === g.end ? g.start : (g.start + ' ~ ' + g.end);
      g.cause = FIELD_CAUSE[g.field] || '해당 항목의 운전 상태 점검 필요';
      g.message = g.label + ' ' + (g.start === g.end ? g.start : g.start + '~' + g.end) + ' (' + g.count + '일) — ' + (g.peak ? g.peak.message : '');
    });
    groups.sort(function (x, y) {
      if (rank[y.severity] !== rank[x.severity]) return rank[y.severity] - rank[x.severity];
      if (x.start !== y.start) return x.start < y.start ? 1 : -1;
      return 0;
    });
    // 5) 이상 에피소드: 날짜가 겉치거나 인접한 항목 구간을 하나의 이벤트로 묶음
    var epSorted = groups.slice().sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    var episodes = [];
    epSorted.forEach(function (g) {
      var cur = episodes.length ? episodes[episodes.length - 1] : null;
      if (cur && SE.daysBetween(cur.end, g.start) <= 2) {
        if (g.end > cur.end) cur.end = g.end;
        cur.groups.push(g);
        cur.entries += g.count;
        if (rank[g.severity] > rank[cur.severity]) cur.severity = g.severity;
        if (cur.fields.indexOf(g.label) < 0) cur.fields.push(g.label);
      } else {
        episodes.push({ start: g.start, end: g.end, groups: [g], entries: g.count, severity: g.severity, fields: [g.label] });
      }
    });
    episodes.forEach(function (ep) {
      ep.rangeLabel = ep.start === ep.end ? ep.start : (ep.start + ' ~ ' + ep.end);
      ep.days = SE.daysBetween(ep.start, ep.end);
      ep.cause = ep.groups[0].cause;
      ep.top = ep.groups.slice().sort(function (a, b) { return rank[b.severity] - rank[a.severity] || b.count - a.count; })[0];
    });
    var danger = list.filter(function (x) { return x.severity === '위험'; }).length;
    return { entries: list, groups: groups, episodes: episodes, dangerCount: danger, cautionCount: list.length - danger };
  }

  /* ---------- 메인 compute ---------- */
  AN.compute = function (records, site, opts) {
    opts = opts || {};
    var all = (records || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var range = (opts.start && opts.end) ? { key: opts.period || 'custom', start: opts.start, end: opts.end, label: opts.start + ' ~ ' + opts.end, anchor: opts.end }
      : AN.periodRange(all, opts.period || '12m', opts.anchor);
    var periodRecs = range.start ? all.filter(function (r) { return r.date >= range.start && r.date <= range.end; }) : [];
    var limits = site.limits || {};

    // 월별 버킷 전체 기간
    var buckets = {};
    var bucketOrder = [];
    for (var i = 0; i < all.length; i++) {
      var r = all[i];
      var key = r.date.slice(0, 7);
      var b = buckets[key];
      if (!b) { b = buckets[key] = newBucket(key); bucketOrder.push(key); }
      b.days++;
      var w = (typeof r.inflow === 'number' && r.inflow > 0) ? r.inflow : 0;
      for (var fi = 0; fi < SE.FIELDS.length; fi++) {
        var fid = SE.FIELDS[fi].id;
        if (fid === 'date') continue;
        acc(b, fid, r[fid], w);
      }
      // 기준 초과 일수
      var over = false;
      for (var li = 0; li < LIMIT_FIELDS.length; li++) {
        var lf = LIMIT_FIELDS[li];
        if (limits[lf] !== undefined && r[lf] !== null && r[lf] !== undefined && r[lf] > limits[lf]) { b.exceedDays++; over = true; break; }
      }
      if (!over && r.phOut !== null && r.phOut !== undefined && (r.phOut < limits.phMin || r.phOut > limits.phMax)) { b.exceedDays++; over = true; }
      if (!over && limits.odor !== undefined && r.odor !== null && r.odor !== undefined && r.odor > limits.odor) { b.exceedDays++; over = true; }
      if (over) b.exceedAnyDays++;
    }
    var monthlyIndex = {};
    bucketOrder.forEach(function (k) { monthlyIndex[k] = summarizeMonth(buckets[k], site); });
    var monthly = bucketOrder.filter(function (k) { return range.start && k >= range.start.slice(0, 7) && k <= range.end.slice(0, 7); })
      .map(function (k) { return monthlyIndex[k]; });

    // 기간 통계
    var fields = {};
    var curMonthKey = range.end ? range.end.slice(0, 7) : null;
    var prevKey = curMonthKey ? addMonth(curMonthKey, -1) : null;
    var yoyKey = curMonthKey ? addMonth(curMonthKey, -12) : null;
    var curM = curMonthKey ? monthlyIndex[curMonthKey] : null;
    var prevM = prevKey ? monthlyIndex[prevKey] : null;
    var yoyM = yoyKey ? monthlyIndex[yoyKey] : null;

    SE.FIELDS.forEach(function (f) {
      if (f.id === 'date') return;
      var vals = periodRecs.map(function (x) { return x[f.id]; });
      var st = stat(vals);
      var isSum = !!SUM_FIELDS[f.id];
      var latest = null;
      for (var k = periodRecs.length - 1; k >= 0; k--) {
        if (periodRecs[k][f.id] !== null && periodRecs[k][f.id] !== undefined) { latest = periodRecs[k][f.id]; break; }
      }
      // 월 비교 (합계 항목은 월 합계, 평균 항목은 월 평균/가중평균)
      var momCur = null, momPrev = null, yoyCur = null, yoyPrev = null;
      if (curM && prevM) {
        if (isSum) { momCur = curM[f.id + 'Sum'] !== undefined ? curM[f.id + 'Sum'] : curM[f.id]; momPrev = prevM[f.id + 'Sum'] !== undefined ? prevM[f.id + 'Sum'] : prevM[f.id]; }
        else { momCur = curM[f.id + 'Avg'] !== undefined ? curM[f.id + 'Avg'] : curM[f.id]; momPrev = prevM[f.id + 'Avg'] !== undefined ? prevM[f.id + 'Avg'] : prevM[f.id]; }
      }
      if (curM && yoyM) {
        if (isSum) { yoyCur = curM[f.id + 'Sum'] !== undefined ? curM[f.id + 'Sum'] : curM[f.id]; yoyPrev = yoyM[f.id + 'Sum'] !== undefined ? yoyM[f.id + 'Sum'] : yoyM[f.id]; }
        else { yoyCur = curM[f.id + 'Avg'] !== undefined ? curM[f.id + 'Avg'] : curM[f.id]; yoyPrev = yoyM[f.id + 'Avg'] !== undefined ? yoyM[f.id + 'Avg'] : yoyM[f.id]; }
      }
      fields[f.id] = {
        id: f.id, label: f.label, unit: f.unit, dec: f.dec, group: f.group, agg: isSum ? 'sum' : 'mean',
        n: st.n, mean: st.mean, sum: st.sum, min: st.min, max: st.max, std: st.std, latest: latest,
        mom: { cur: momCur, prev: momPrev, deltaPct: pct(momCur, momPrev), curMonth: curMonthKey, prevMonth: prevKey },
        yoy: { cur: yoyCur, prev: yoyPrev, deltaPct: pct(yoyCur, yoyPrev), curMonth: curMonthKey, yoyMonth: yoyKey }
      };
    });

    // 파생 지표 (기간 전체 가중)
    function periodWMean(f) {
      var sw = 0, wn = 0;
      periodRecs.forEach(function (x) { var v = x[f]; var ww = x.inflow; if (v !== null && v !== undefined && ww > 0) { sw += v * ww; wn += ww; } });
      return wn > 0 ? sw / wn : null;
    }
    var eff = {};
    [['cod', 'codIn', 'codOut'], ['toc', 'tocIn', 'tocOut'], ['ss', 'ssIn', 'ssOut'], ['tn', 'tnIn', 'tnOut'], ['tp', 'tpIn', 'tpOut']].forEach(function (p) {
      var inW = periodWMean(p[1]), outW = periodWMean(p[2]);
      eff[p[0]] = { inW: inW, outW: outW, pct: (inW && outW !== null) ? (1 - outW / inW) * 100 : null };
    });

    // 이상 징후
    var anomalies = detectAnomalies(periodRecs, site, fields);
    anomalies.entries.forEach(function (an) {
      var ym = an.date.slice(0, 7);
      if (monthlyIndex[ym]) monthlyIndex[ym].anomalyCount++;
    });
    anomalies.groups.forEach(function (g) {
      var days = SE.daysBetween(g.start, g.end);
      g.days = days;
      if (g.peakZ === null) {
        var zs = g.items.map(function (x) { return x.z; }).filter(function (z) { return z !== null && z !== undefined; });
        g.peakZ = zs.length ? zs.reduce(function (a, b) { return Math.abs(b) > Math.abs(a) ? b : a; }, zs[0]) : null;
      }
      // 원인 추정 문장
      g.causeText = (SE.FIELD_CAUSE[g.field] || '운전 상태 점검 필요');
    });

    // 도메인 요약 =============================================
    var fstats = fields;
    function pSum(id) { return fstats[id] ? fstats[id].sum : null; }
    function pMean(id) { return fstats[id] ? fstats[id].mean : null; }
    function pMax(id) { return fstats[id] ? fstats[id].max : null; }
    function monthlyDeltaOf(key) {
      if (!curM || !prevM) return null;
      var c = curM[key], p = prevM[key];
      if (c === null || c === undefined || p === null || p === undefined) return null;
      return pct(c, p);
    }
    var chemTotalSum = (pSum('pac') || 0) + (pSum('naoh') || 0) + (pSum('polymer') || 0);
    var flowSum = pSum('inflow') || 0;
    var prices = site.prices || {};

    // 폐수처리
    var wastewater = {
      inflowSum: flowSum, inflowAvg: pMean('inflow'), inflowMax: pMax('inflow'), inflowMin: fstats.inflow ? fstats.inflow.min : null,
      outflowSum: pSum('outflow'), outflowAvg: pMean('outflow'),
      capacityPct: pMean('inflow') !== null && site.designFlow ? pMean('inflow') / site.designFlow * 100 : null,
      designFlow: site.designFlow,
      loadKg: (pMean('inflow') !== null && pMean('codIn') !== null) ? pMean('inflow') * pMean('codIn') / 1000 : null, // kg/d
      doAvg: pMean('do'), mlssAvg: pMean('mlss'), tempAvg: pMean('temp'),
      operatingDays: periodRecs.length,
      momInflow: monthlyDeltaOf('inflowSum')
    };
    // 수질
    var waterParams = [['codOut', 'codOut', 'cod'], ['tocOut', 'tocOut', 'toc'], ['ssOut', 'ssOut', 'ss'], ['tnOut', 'tnOut', 'tn'], ['tpOut', 'tpOut', 'tp']].map(function (p) {
      var id = p[0], lim = limits[id], st = fstats[id];
      var exceed = 0, cnt = 0;
      periodRecs.forEach(function (r) { if (r[id] !== null && r[id] !== undefined) { cnt++; if (lim !== undefined && r[id] > lim) exceed++; } });
      return {
        id: id, label: st.label, unit: st.unit, dec: st.dec, avg: st.mean, max: st.max, min: st.min, limit: lim,
        exceedDays: exceed, days: cnt,
        compliancePct: cnt ? (cnt - exceed) / cnt * 100 : null,
        eff: eff[p[2]] ? eff[p[2]].pct : null,
        avgRatio: (lim && st.mean !== null) ? st.mean / lim * 100 : null
      };
    });
    var phExceed = 0, phDays = 0;
    periodRecs.forEach(function (r) { if (r.phOut !== null && r.phOut !== undefined) { phDays++; if (r.phOut < limits.phMin || r.phOut > limits.phMax) phExceed++; } });
    var anyExceedDates = {};
    anomalies.entries.forEach(function (an) { if (an.type === 'limit') anyExceedDates[an.date] = true; });
    var water = {
      params: waterParams,
      eff: eff,
      ph: { avg: pMean('phOut'), min: fstats.phOut ? fstats.phOut.min : null, max: fstats.phOut ? fstats.phOut.max : null, limitMin: limits.phMin, limitMax: limits.phMax, exceedDays: phExceed, days: phDays, compliancePct: phDays ? (phDays - phExceed) / phDays * 100 : null },
      exceedDaysTotal: Object.keys(anyExceedDates).length,
      exceedEntries: anomalies.entries.filter(function (a) { return a.type === 'limit'; }).length,
      compliancePct: periodRecs.length ? (periodRecs.length - Object.keys(anyExceedDates).length) / periodRecs.length * 100 : null
    };
    // 약품
    var hasChem = (pSum('pac') !== null || pSum('naoh') !== null || pSum('polymer') !== null);
    var chemical = {
      pacSum: pSum('pac'), naohSum: pSum('naoh'), polymerSum: pSum('polymer'), totalSum: hasChem ? chemTotalSum : null,
      pacAvg: pMean('pac'), naohAvg: pMean('naoh'), polymerAvg: pMean('polymer'), totalAvg: hasChem ? ((pMean('pac') || 0) + (pMean('naoh') || 0) + (pMean('polymer') || 0)) : null,
      unit: hasChem && flowSum > 0 ? chemTotalSum / flowSum : null,            // kg/m³
      unitG: hasChem && flowSum > 0 ? chemTotalSum / flowSum * 1000 : null,     // g/m³
      cost: hasChem ? ((pSum('pac') || 0) * (prices.pac || 0) + (pSum('naoh') || 0) * (prices.naoh || 0) + (pSum('polymer') || 0) * (prices.polymer || 0)) : null,
      prices: prices,
      momUnit: monthlyDeltaOf('chemUnit'), momCost: monthlyDeltaOf('chemCost')
    };
    // 슬러지
    var hasSludge = pSum('sludge') !== null;
    var sludge = {
      sum: pSum('sludge'), avg: pMean('sludge'), max: pMax('sludge'), moistureAvg: pMean('sludgeMoisture'),
      unit: flowSum > 0 && hasSludge ? pSum('sludge') / flowSum : null,
      cost: hasSludge ? (pSum('sludge') * (prices.sludge || 0)) : null,
      momSum: monthlyDeltaOf('sludge'), momUnit: monthlyDeltaOf('sludgeUnit')
    };
    // 대기방지
    var odorExceed = 0, odorCnt = 0;
    periodRecs.forEach(function (r) { if (r.odor !== null && r.odor !== undefined) { odorCnt++; if (limits.odor !== undefined && r.odor > limits.odor) odorExceed++; } });
    var air = {
      odorAvg: pMean('odor'), odorMax: pMax('odor'), odorLimit: limits.odor,
      exceedDays: odorExceed, days: odorCnt, compliancePct: odorCnt ? (odorCnt - odorExceed) / odorCnt * 100 : null,
      deodorSum: pSum('deodorChem'), deodorAvg: pMean('deodorChem'),
      deodorUnit: flowSum > 0 && pSum('deodorChem') !== null ? pSum('deodorChem') / flowSum : null,
      momOdor: monthlyDeltaOf('odor')
    };
    // 에너지
    var maxPower = null, maxPowerDate = null;
    periodRecs.forEach(function (r) { if (r.power !== null && r.power !== undefined && (maxPower === null || r.power > maxPower)) { maxPower = r.power; maxPowerDate = r.date; } });
    var hasPower = pSum('power') !== null;
    var energy = {
      sum: pSum('power'), avg: pMean('power'), max: maxPower, maxDate: maxPowerDate,
      unit: flowSum > 0 && hasPower ? pSum('power') / flowSum : null,
      cost: hasPower ? (pSum('power') * (prices.power || 0)) : null,
      momSum: monthlyDeltaOf('power'), momUnit: monthlyDeltaOf('powerUnit')
    };
    // 설비/고장이력 — 마곡사업소 DP2파트(실측 매핑 E)는 IWAP 실측 요약, B~D(전국 통합 관제 데모)는 가상 현장 기본 이력
    var isReal = !!(SE.DP2 && SE.DP2.isRealSite && SE.DP2.isRealSite(site.id));
    var equipAll = isReal ? SE.DP2.equipmentEvents(range.start, range.end) : SE.siteEquipment(site.id, range.start, range.end);
    var equipment = isReal ? {
      events: equipAll,
      total: SE.DP2.equip.records, danger: SE.DP2.equip.fault, caution: 0, open: 0, downtimeSum: 0,
      summary: SE.DP2.equip,
      note: site.name + ' 실측 매핑 — IWAP 설비이력 ' + SE.DP2.equip.records + '건(점검 ' + SE.DP2.equip.inspect + '·교체 ' + SE.DP2.equip.replace + '·고장 ' + SE.DP2.equip.fault + ') · 설비 ' + SE.DP2.equip.base + '+' + SE.DP2.equip.ext + '대 · 12개월↑ 미점검 ' + SE.DP2.equip.stale19 + '대 · 건별 이력은 IWAP 설비이력 탭에서 확인'
    } : {
      events: equipAll,
      total: equipAll.length,
      danger: equipAll.filter(function (e) { return e.severity === '위험'; }).length,
      caution: equipAll.filter(function (e) { return e.severity === '주의'; }).length,
      open: equipAll.filter(function (e) { return e.status === '점검중'; }).length,
      downtimeSum: equipAll.reduce(function (a, e) { return a + (e.downtimeH || 0); }, 0),
      note: '설비·고장이력은 전국 통합 관제 데모(가상) 이력 기준입니다.'
    };

    // 연도별 집계
    var years = {};
    periodRecs.forEach(function (r) {
      var y = r.date.slice(0, 4);
      var b = years[y] || (years[y] = newBucket(y));
      b.days++;
      var w = (typeof r.inflow === 'number' && r.inflow > 0) ? r.inflow : 0;
      for (var fi2 = 0; fi2 < SE.FIELDS.length; fi2++) {
        var fid2 = SE.FIELDS[fi2].id;
        if (fid2 === 'date') continue;
        acc(b, fid2, r[fid2], w);
      }
    });
    var yearly = Object.keys(years).sort().map(function (y) {
      var b = years[y];
      var s = summarizeMonth(b, site);
      return {
        year: y, days: b.days, inflowSum: s.inflowSum, inflowAvg: s.inflowAvg,
        codIn: s.codIn, codOut: s.codOut, codEff: s.codEff, tocOut: s.tocOut, tocEff: s.tocEff, ssOut: s.ssOut, ssEff: s.ssEff,
        tnOut: s.tnOut, tpOut: s.tpOut, phOut: s.phOut,
        pac: s.pac, naoh: s.naoh, polymer: s.polymer, chemUnit: s.chemUnit, chemCost: s.chemCost,
        sludge: s.sludge, sludgeUnit: s.sludgeUnit, power: s.power, powerUnit: s.powerUnit, powerCost: s.powerCost,
        odor: s.odor, deodorChem: s.deodorChem, exceedDays: s.exceedDays
      };
    });

    // 일별 시계열 (차트용)
    var daily = periodRecs.map(function (r) {
      return {
        date: r.date, inflow: r.inflow, codIn: r.codIn, codOut: r.codOut, tocIn: r.tocIn, tocOut: r.tocOut,
        ssIn: r.ssIn, ssOut: r.ssOut, tnOut: r.tnOut, tpOut: r.tpOut, phOut: r.phOut, do: r.do, mlss: r.mlss, temp: r.temp,
        pac: r.pac, naoh: r.naoh, polymer: r.polymer, sludge: r.sludge, power: r.power, odor: r.odor, deodorChem: r.deodorChem,
        codEff: (r.codIn && r.codOut !== null && r.codOut !== undefined) ? (1 - r.codOut / r.codIn) * 100 : null,
        tocEff: (r.tocIn && r.tocOut !== null && r.tocOut !== undefined) ? (1 - r.tocOut / r.tocIn) * 100 : null,
        ssEff: (r.ssIn && r.ssOut !== null && r.ssOut !== undefined) ? (1 - r.ssOut / r.ssIn) * 100 : null,
        powerUnit: (r.inflow > 0 && r.power !== null && r.power !== undefined) ? r.power / r.inflow : null,
        chemUnit: (r.inflow > 0) ? (((r.pac || 0) + (r.naoh || 0) + (r.polymer || 0)) / r.inflow) : null
      };
    });

    // 데이터 품질
    var iss = opts.issues || null;
    var expectedDays = range.start ? SE.daysBetween(range.start, range.end) : 0;
    var dataQuality = {
      totalRows: all.length, periodRows: periodRecs.length,
      expectedDays: expectedDays,
      coveragePct: expectedDays ? Math.min(100, periodRecs.length / expectedDays * 100) : 0,
      missingCells: iss ? iss.missingCells : 0,
      missingPct: (iss && iss.usedRows) ? iss.missingCells / Math.max(1, iss.usedRows * Math.max(1, Object.keys(iss.missingByField || {}).length)) * 100 : 0,
      duplicateCount: iss ? iss.duplicateCount : 0,
      invalidDateCount: iss ? iss.invalidDateCount : 0,
      invalidNumberCount: iss ? iss.invalidNumberCount : 0,
      missingByField: iss ? (iss.missingByField || {}) : {},
      invalidDateSamples: iss ? (iss.invalidDateSamples || []) : [],
      invalidNumberSamples: iss ? (iss.invalidNumberSamples || []) : [],
      duplicates: iss ? (iss.duplicates || []) : []
    };

    // 마지막 레코드
    var latest = periodRecs.length ? periodRecs[periodRecs.length - 1] : null;

    var out = {
      site: site,
      range: range,
      n: periodRecs.length,
      firstDate: periodRecs.length ? periodRecs[0].date : null,
      lastDate: latest ? latest.date : null,
      latest: latest,
      fields: fields,
      eff: eff,
      monthly: monthly,
      monthlyIndex: monthlyIndex,
      monthKeys: monthly.map(function (m) { return m.key; }),
      curMonth: curM, prevMonth: prevM, yoyMonth: yoyM,
      curMonthKey: curMonthKey, prevMonthKey: prevKey, yoyMonthKey: yoyKey,
      yearly: yearly,
      daily: daily,
      anomalies: anomalies,
      dataQuality: dataQuality,
      domain: { wastewater: wastewater, water: water, chemical: chemical, sludge: sludge, air: air, equipment: equipment, energy: energy },
      limits: limits,
      prices: prices,
      records: periodRecs,
      source: opts.source || { type: 'virtual', name: '가상 시연 데이터' }
    };
    return out;
  };

  /* ---------- 최신 상태 판정 (3D 시설 · 경고등 연동) ---------- */
  AN.assessStatus = function (A) {
    if (!A || !A.latest) return { status: 'normal', reasons: [], latest: null, recentAnomalies: [] };
    var site = A.site, lim = site.limits, latest = A.latest;
    var reasons = [];
    var status = 'normal';
    function bump(s) { var rank = { normal: 0, caution: 1, danger: 2 }; if (rank[s] > rank[status]) status = s; }
    // 최신일 기준 초과
    LIMIT_FIELDS.forEach(function (f) {
      var v = latest[f]; if (v === null || v === undefined || lim[f] === undefined) return;
      var fd = SE.FIELD_MAP[f];
      if (v > lim[f]) { bump('danger'); reasons.push(fd.label + ' ' + SE.fmt(v, fd.dec) + ' ' + fd.unit + ' 기준 초과 (기준 ' + lim[f] + ')'); }
      else if (v >= lim[f] * 0.85) { bump('caution'); reasons.push(fd.label + ' 기준의 ' + Math.round(v / lim[f] * 100) + '% 도달'); }
    });
    if (latest.phOut !== null && latest.phOut !== undefined && (latest.phOut < lim.phMin || latest.phOut > lim.phMax)) { bump('danger'); reasons.push('방류 pH 관리범위 이탈 (' + SE.fmt(latest.phOut, 2) + ')'); }
    if (latest.odor !== null && latest.odor !== undefined && lim.odor !== undefined) {
      if (latest.odor > lim.odor) { bump('danger'); reasons.push('악취농도 기준 초과 (' + SE.fmtInt(latest.odor) + ' ppm)'); }
      else if (latest.odor >= lim.odor * 0.85) { bump('caution'); reasons.push('악취농도 기준의 ' + Math.round(latest.odor / lim.odor * 100) + '% 도달'); }
    }
    if (latest.do !== null && latest.do !== undefined && latest.do < 1.2) { bump('caution'); reasons.push('용존산소 저하 (' + SE.fmt(latest.do, 2) + ' mg/L)'); }
    // 최근 7일 이상 징후
    var recentCut = SE.addDays(A.range.end, -6);
    var recent = A.anomalies.entries.filter(function (an) { return an.date >= recentCut; });
    var recentDanger = recent.filter(function (an) { return an.severity === '위험'; });
    if (recentDanger.length) bump('caution');
    if (recent.length && status === 'normal') bump('caution');
    if (recent.length && !reasons.length) reasons.push('최근 7일 이내 이상 징후 ' + recent.length + '건 감지 — 최신일 기준 관리기준 초과 없음');
    return {
      status: status,
      reasons: reasons,
      recentAnomalies: recent,
      recentCount: recent.length,
      recentDanger: recentDanger.length,
      recentGroups: A.anomalies.groups.filter(function (g) { return g.end >= recentCut; }),
      latest: latest
    };
  };

  /* ---------- 3D 시설 상태값 ---------- */
  AN.facilityState = function (A, statusInfo) {
    var site = A.site, base = site.base, latest = A.latest || {};
    var st = statusInfo || AN.assessStatus(A);
    var num = function (v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; };
    var designFlow = site.designFlow || base.inflow;
    var flowRatio = num(latest.inflow, base.inflow) / designFlow;
    var status = st.status;
    return {
      siteName: site.name + ' · ' + site.type,
      date: latest.date || A.range.end || '',
      status: status,
      statusLabel: SE.STATUS[status].label,
      color: SE.STATUS[status].color,
      levels: {
        inlet: SE.clamp(0.28 + flowRatio * 0.5, 0.22, 0.92),
        bio: SE.clamp(0.5 + (num(latest.mlss, base.mlss) / 4500) * 0.2 + (num(latest.do, base.do) / 4) * 0.18, 0.35, 0.92),
        clarifier: SE.clamp(0.42 + flowRatio * 0.36, 0.3, 0.88),
        out: SE.clamp(0.25 + (num(latest.outflow, latest.inflow || base.inflow) / Math.max(1, num(latest.inflow, base.inflow))) * 0.42, 0.2, 0.9)
      },
      chemLevels: {
        pac: SE.clamp(num(latest.pac, base.pac) / (base.pac * 1.35), 0.15, 0.95),
        naoh: SE.clamp(num(latest.naoh, base.naoh) / (base.naoh * 1.35), 0.15, 0.95),
        polymer: SE.clamp(num(latest.polymer, base.polymer) / (base.polymer * 1.35), 0.15, 0.95)
      },
      flowSpeed: SE.clamp(0.45 + flowRatio * 0.8, 0.3, 1.6),
      bubbleRate: SE.clamp(0.5 + num(latest.do, base.do) / 3, 0.3, 1.5),
      values: {
        inflow: num(latest.inflow, null), codOut: num(latest.codOut, null), tocOut: num(latest.tocOut, null),
        ssOut: num(latest.ssOut, null), phOut: num(latest.phOut, null), power: num(latest.power, null), odor: num(latest.odor, null)
      }
    };
  };

})(window);
