/* ══════════════════════════════════════════════════════════════════════════
   MODULE ① 데이터 무결성 검증
   · 업로드 데이터의 누락 · 중복 · 이상값 · 단위 오류 · 날짜 오류 검출
   · 원본 레코드 ↔ 계산(변환) 결과 교차검증
   · 오류 데이터 자동 반영 방지 — 차단(ERROR) / 확인 게이트(WARN) 후에만 반영
   · 기존 「매핑 적용하기」(ACTS['up-apply']) 앞에 게이트를 끼워 넣는 방식(독립 모듈)
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE, ACTS = window.__EE_ACTS;
var S = EE.STATE, esc = SYS.esc;

var TNAME = { risk:'위험성평가', log:'폐수 운영일지', equip:'폐수 설비이력', wq:'자가측정', gas:'가스 현황', chem:'수질 약품탱크', work:'ONE WORK 목록', capa:'CAPA 개선조치', air:'대기 운영기록부', ut:'UT 일일점검' };
var LBL = { no:'평가번호', maj:'5대 분류', task:'작업명', hazard:'위험요인', accident:'사고유형', proc:'공정', risk:'위험도', ts:'일시', tag:'태그', value:'값', date:'일자', type:'구분', result:'결과', worker:'담당', content:'내용',
  pH:'pH', BOD:'BOD', COD:'COD', TOC:'TOC', SS:'SS', 'T-N':'T-N', 'T-P':'T-P', F:'불소(F)', bldg:'건물', floor:'층', cylN:'봄베 수', cylDet:'봄베 감지기 수', cabN:'가스캐비닛 수', cabDet:'캐비닛 감지기 수',
  id:'탱크 ID', name:'명칭', level_pct:'잔량(%)', cap:'용량', title:'제목', src:'출처', owner:'담당', due:'기한', status:'상태', loc:'위치', group:'구분', item:'점검 항목', std:'기준' };

/* 숫자 규칙: hard=true → 오류(차단), false → 경고 */
var SPEC = {
  risk:  { req:['task','hazard','risk'], key:['no','task','hazard'], dup:'error', date:['ts'], num:{ risk:{min:1,max:25,hard:true,int:true} }, warnReq:['maj'] },
  log:   { req:['ts','tag','value'], key:['ts','tag'], dup:'warn', date:['ts'], num:{ value:{min:0,hard:false} } },
  equip: { req:['tag','date'], key:['tag','date','type'], dup:'error', date:['date'], enum:{ type:['점검','교체','고장'] } },
  wq:    { req:['date'], key:['date'], dup:'error', date:['date'], num:{ pH:{min:0,max:14,hard:true}, BOD:{min:0,max:2000,hard:false}, COD:{min:0,max:2000,hard:false}, TOC:{min:0,max:1000,hard:true}, SS:{min:0,max:5000,hard:false}, 'T-N':{min:0,max:500,hard:false}, 'T-P':{min:0,max:200,hard:false}, F:{min:0,max:500,hard:false} } },
  gas:   { req:['bldg','floor','cylN'], key:['bldg','floor'], dup:'error', num:{ cylN:{min:0,max:999,hard:true,int:true}, cylDet:{min:0,max:999,hard:true,int:true}, cabN:{min:0,max:999,hard:true,int:true}, cabDet:{min:0,max:999,hard:true,int:true} } },
  chem:  { req:['id','level_pct'], key:['id'], dup:'error', num:{ level_pct:{min:0,max:100,hard:true} } },
  work:  { req:['title'], key:['title'], dup:'warn', date:['date'], enum:{} },
  capa:  { req:['title'], key:['title'], dup:'warn', date:['due'] },
  air:   { req:['name'], key:['name','no'], dup:'error' },
  ut:    { req:['group','item','value'], key:['group','item'], dup:'warn' }
};
var DATE_RE = /(\d{4})[.\-\/]?\s?(\d{1,2})[.\-\/]?\s?(\d{1,2})/;
var NUM_UNIT_RE = /^[-+]?\d[\d,]*(?:\.\d+)?\s*([^\d\s.,]+)$/;
var NUM_COMMA_DEC_RE = /^[-+]?\d+,\d{1,2}$/;

function T(t){ return TNAME[t] || t; }
function L(k){ return LBL[k] || k; }
function numVal(v){ var s = String(v == null ? '' : v).replace(/[,\s]/g, ''); if (s === '') return NaN; var n = Number(s); return isFinite(n) ? n : NaN; }
function dateOk(v){ var m = String(v || '').match(DATE_RE); if (!m) return false; var mo = +m[2], d = +m[3]; return mo >= 1 && mo <= 12 && d >= 1 && d <= 31; }

/* ── 단일 데이터셋 검증 ── */
function validateRecs(type, recs){
  var sp = SPEC[type]; if (!sp) return { type: type, n: recs ? recs.length : 0, issues: [], refined: null };
  recs = recs || [];
  var issues = [];
  function add(lvl, kind, title, detail, samples){ issues.push({ lvl: lvl, kind: kind, title: title, detail: detail || '', samples: (samples || []).slice(0, 6) }); }
  var n = recs.length;
  if (!n){ add('err', '누락', '데이터 행이 없습니다', '헤더만 있고 레코드가 없습니다.'); return { type: type, n: 0, issues: issues }; }

  /* 1) 누락 — 필수 필드 */
  (sp.req || []).forEach(function(f){
    var bad = [];
    for (var i = 0; i < n; i++){ var v = recs[i][f]; if (v == null || String(v).trim() === '') bad.push(i + 1); }
    if (bad.length) add('err', '누락', '필수값 누락 — ' + L(f), bad.length + ' / ' + n + '행이 비어 있습니다 (반영 시 0·빈값으로 계산됨)', bad);
  });
  (sp.warnReq || []).forEach(function(f){
    var bad = 0; for (var i = 0; i < n; i++){ var v = recs[i][f]; if (v == null || String(v).trim() === '') bad++; }
    if (bad) add('warn', '누락', '권장값 누락 — ' + L(f), bad + ' / ' + n + '행이 비어 있습니다(기본값으로 분류됨)');
  });

  /* 2) 중복 — 키 조합 + 완전 동일 행 */
  var km = {}, dup = {}, dupN = 0, ex = [];
  for (var i2 = 0; i2 < n; i2++){
    var parts = []; for (var ki = 0; ki < sp.key.length; ki++){ parts.push(String(recs[i2][sp.key[ki]] == null ? '' : recs[i2][sp.key[ki]]).trim()); }
    var kk = parts.join(' | ');
    if (kk.replace(/\s|\|/g, '') === '') continue;
    if (km[kk] != null){ if (dup[kk] == null) { dup[kk] = [km[kk]]; ex.push(kk); } dup[kk].push(i2 + 1); dupN++; }
    else km[kk] = i2 + 1;
  }
  if (dupN) add(sp.dup === 'warn' ? 'warn' : 'err', '중복', '키 중복 — ' + sp.key.map(L).join('·'), dupN + '건 중복 (' + ex.slice(0, 4).map(function(k){ return k + ' ×' + dup[k].length; }).join(' · ') + (ex.length > 4 ? ' 외 ' + (ex.length - 4) : '') + ')');
  var sm = {}, exactN = 0;
  for (var i3 = 0; i3 < n; i3++){ var sig = JSON.stringify(recs[i3]); if (sm[sig]) exactN++; else sm[sig] = 1; }
  if (exactN) add('warn', '중복', '완전히 동일한 행', exactN + '건이 다른 행과 모든 값이 같습니다.');

  /* 3) 날짜 형식 */
  (sp.date || []).forEach(function(f){
    var bad = [], cnt = 0;
    for (var i = 0; i < n; i++){ var v = recs[i][f]; if (v == null || String(v).trim() === '') continue; if (!dateOk(v)){ cnt++; if (bad.length < 6) bad.push(String(v).slice(0, 20)); } }
    if (cnt) add('err', '날짜', '날짜 해석 불가 — ' + L(f), cnt + '행이 YYYY-MM-DD 형식으로 읽히지 않습니다', bad);
  });

  /* 4) 숫자 · 범위 · 단위 */
  Object.keys(sp.num || {}).forEach(function(f){
    var rule = sp.num[f], hard = !!rule.hard;
    var nonNum = [], unitBad = [], commaBad = [], rangeBad = [], negBad = 0, outEx = [], vals = [], unitEx = [], nonEx = [];
    for (var i = 0; i < n; i++){
      var raw = recs[i][f]; if (raw == null || String(raw).trim() === '') continue;
      var s = String(raw).trim();
      var um = s.match(NUM_UNIT_RE);
      if (um){ unitBad.push(s); if (unitEx.length < 6) unitEx.push(s); continue; }
      var nv = numVal(s);
      if (!isFinite(nv) || isNaN(nv)){ nonNum.push(s); if (nonEx.length < 6) nonEx.push(s); continue; }
      if (!/\./.test(s) && NUM_COMMA_DEC_RE.test(s)){ commaBad.push(s); }
      if (rule.int && Math.floor(nv) !== nv) { outEx.push(s); rangeBad.push(s); continue; }
      if (nv < 0) negBad++;
      if ((rule.min != null && nv < rule.min) || (rule.max != null && nv > rule.max)){ rangeBad.push(s); if (outEx.length < 6) outEx.push(s); }
      vals.push(nv);
    }
    if (unitBad.length) add(unitBad.length && hard ? 'err' : 'warn', '단위', '단위 혼입 — ' + L(f), unitBad.length + '행에 숫자 뒤 단위가 붙어 있습니다 (예: ' + unitEx.join(', ') + ') — 그대로 반영하면 0으로 계산됨', unitEx);
    if (nonNum.length) add(hard ? 'err' : 'warn', '이상값', '숫자가 아닌 값 — ' + L(f), nonNum.length + '행 (' + nonEx.join(', ') + ')' + (hard ? ' — 그대로 반영하면 0으로 계산됨' : ''), nonEx);
    if (commaBad.length) add('warn', '단위', '쉼표 표기 — ' + L(f), commaBad.length + '행이 "7,12"처럼 쉼표를 씁니다 — 쉼표는 천 단위로 해석되어 값이 커질 수 있음 (예: ' + commaBad.slice(0, 4).join(', ') + ')');
    if (rangeBad.length) add(hard ? 'err' : 'warn', '이상값', '허용 범위 밖 — ' + L(f), rangeBad.length + '행 (' + outEx.join(', ') + ') · 허용 ' + (rule.min != null ? rule.min : '-∞') + '~' + (rule.max != null ? rule.max : '+∞') + (negBad ? ' · 음수 ' + negBad + '건' : ''), outEx);
  });

  /* 5) 열거형 값 */
  Object.keys(sp.enum || {}).forEach(function(f){
    var allowed = sp.enum[f], bad = {};
    for (var i = 0; i < n; i++){ var s = String(recs[i][f] == null ? '' : recs[i][f]).trim(); if (!s) continue; if (allowed.indexOf(s) < 0) bad[s] = (bad[s] || 0) + 1; }
    var keys = Object.keys(bad);
    if (keys.length) add('warn', '이상값', '정의 밖 구분값 — ' + L(f), keys.length + '종 (' + keys.slice(0, 4).map(function(k){ return k + '×' + bad[k]; }).join(', ') + ') — 변환 시 "점검" 등으로 자동 보정됨');
  });

  /* 6) 통계 이상값 (평균 ±4.5σ) */
  Object.keys(sp.num || {}).forEach(function(f){
    var vals = [];
    for (var i = 0; i < n; i++){ var v = numVal(recs[i][f]); if (isFinite(v) && recs[i][f] != null && String(recs[i][f]).trim() !== '' && !NUM_UNIT_RE.test(String(recs[i][f]).trim())) vals.push(v); }
    if (vals.length < 8) return;
    var sum = 0; for (var j = 0; j < vals.length; j++) sum += vals[j];
    var mean = sum / vals.length, sq = 0; for (var j2 = 0; j2 < vals.length; j2++) sq += (vals[j2] - mean) * (vals[j2] - mean);
    var sd = Math.sqrt(sq / vals.length); if (!(sd > 0)) return;
    var outs = vals.filter(function(x){ return Math.abs(x - mean) > 4.5 * sd && Math.abs(x - mean) > Math.max(Math.abs(mean) * 0.5, 1e-9); });
    if (outs.length) add('warn', '이상값', '통계 이상값 의심 — ' + L(f), outs.length + '건 (평균 ' + mean.toFixed(2) + ' ± ' + sd.toFixed(2) + ' · 4.5σ 초과: ' + outs.slice(0, 4).join(', ') + ')');
  });

  return { type: type, n: n, issues: issues };
}

/* ── 수집(타입별 병합) ── */
function collect(items){
  var collect = {};
  (items || []).forEach(function(it){
    if (!it || !it.type) return;
    var recs = [];
    try { recs = window.__EE_UP ? window.__EE_UP.records(it) : []; } catch (e) {}
    if (!recs.length) return;
    (collect[it.type] = collect[it.type] || []).push.apply(collect[it.type], recs);
  });
  return collect;
}

/* ── 교차검증: 원본 레코드 ↔ buildOverrideDataset 결과 ── */
function crossCheck(type, recs){
  var items = [];
  function ck(name, expected, actual, tol){ var ok = (typeof expected === 'number' && typeof actual === 'number' && tol != null) ? Math.abs(expected - actual) <= tol : (String(expected) === String(actual)); items.push({ name: name, expected: expected, actual: actual, ok: ok }); }
  var ds = null;
  try { ds = window.__EE_UP ? window.__EE_UP.build(type, recs) : null; } catch (e) { items.push({ name: '변환 실행', expected: '성공', actual: '오류: ' + (e.message || e), ok: false }); return items; }
  if (ds == null){ items.push({ name: '변환 결과', expected: '데이터셋', actual: 'null', ok: false }); return items; }
  if (type === 'risk'){
    ck('위험성평가 건수', recs.length, ds.hazards);
    ck('등급 분포 합계 = 건수', ds.hazards, (ds.gradeCounts || []).reduce(function(a, b){ return a + b; }, 0));
    var sum = 0; recs.forEach(function(r){ var rk = numVal(r.risk); if (!(rk > 0)) rk = 1; sum += rk; });
    ck('평균 위험도', Number((sum / (recs.length || 1)).toFixed(1)), ds.avg, 0.051);
    var msum = 0; Object.keys(ds.maj || {}).forEach(function(k){ msum += ds.maj[k]; });
    ck('5대 분류 합계 = 건수', recs.length, msum);
  } else if (type === 'log'){
    var nonDi = recs.filter(function(r){ return !/(^|[^a-z0-9])di([^a-z0-9]|$)/i.test(String(r.tag || '')); });
    ck('운영일지 기록 수', nonDi.length, ds.records);
    ck('일수 ≤ 기록 수', true, (ds.days || 0) <= (ds.records || 0));
  } else if (type === 'equip'){
    ck('설비이력 건수', recs.length, ds.records);
    var ts = 0; Object.keys(ds.types || {}).forEach(function(k){ ts += ds.types[k]; });
    ck('구분(점검·교체·고장) 합계 = 건수', recs.length, ts);
  } else if (type === 'wq'){
    ck('자가측정 행 수', recs.length, ds.rows);
    var maxD = ''; recs.forEach(function(r){ var m = String(r.date || '').match(DATE_RE); if (m){ var d = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2); if (d > maxD) maxD = d; } });
    if (maxD) ck('최신 측정일', maxD, ds.lastDate);
    if (maxD && ds.last && ds.last.TOC){ var tv = null; recs.forEach(function(r){ var m = String(r.date || '').match(DATE_RE); if (!m) return; var d = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2); if (d === maxD && r.TOC != null && String(r.TOC).trim() !== '') tv = r.TOC; }); if (tv != null) ck('최신 TOC 값', numVal(tv), ds.last.TOC.v, 0.001); }
  } else if (type === 'gas' || type === 'chem'){
    ck((T(type)) + ' 행 수', recs.length, ds.length);
    if (type === 'gas'){
      var s1 = 0, s2 = 0; recs.forEach(function(r){ s1 += numVal(r.cylN) || 0; }); ds.forEach(function(r){ s2 += Number(r.cylN) || 0; });
      ck('봄베 수 합계', s1, s2);
    } else {
      var c1 = 0, c2 = 0, cn = 0; recs.forEach(function(r){ var v = numVal(r.level_pct); if (isFinite(v)) { c1 += v; cn++; } }); ds.forEach(function(r){ c2 += Number(r.level_pct) || 0; });
      if (cn) ck('잔량(%) 평균', c1 / cn, c2 / ds.length, 0.01);
    }
  } else {
    if (Array.isArray(ds)) ck(T(type) + ' 행 수', recs.length, ds.length);
    else ck('변환 결과', '배열', typeof ds);
  }
  return items;
}

/* ── 업로드 항목 묶음 검증 ── */
function validateItems(items){
  var at = SYS.nowStr();
  var collect = {};
  (items || []).forEach(function(it){ if (!it || !it.type) return; var recs = []; try { recs = window.__EE_UP.records(it); } catch (e) {} if (recs.length) (collect[it.type] = collect[it.type] || []).push.apply(collect[it.type], recs); });
  var per = [], errN = 0, warnN = 0, errors = [], warns = [];
  (items || []).forEach(function(it){
    if (!it || !it.type) return;
    var recs = []; try { recs = window.__EE_UP.records(it); } catch (e) {}
    var res = validateRecs(it.type, recs);
    var cc = (collect[it.type] && recs.length) ? crossCheck(it.type, collect[it.type]) : [];
    cc.forEach(function(c){ if (!c.ok) res.issues.push({ lvl: 'err', kind: '교차검증', title: '원본↔계산 불일치 — ' + c.name, detail: '원본 ' + c.expected + ' · 계산 ' + c.actual, samples: [] }); });
    var e = 0, w = 0;
    res.issues.forEach(function(is){ if (is.lvl === 'err'){ e++; errors.push(ctx(it, is)); } else { w++; warns.push(ctx(it, is)); } });
    errN += e; warnN += w;
    per.push({ id: it.id, file: it.file, sheet: it.sheet, type: it.type, n: recs.length, err: e, warn: w, issues: res.issues, cc: cc });
  });
  return { at: at, items: per, errN: errN, warnN: warnN, errors: errors, warns: warns, ok: errN === 0 };
}
function ctx(it, is){ return { file: it.file, sheet: it.sheet, type: it.type, lvl: is.lvl, kind: is.kind, title: is.title, detail: is.detail, samples: is.samples }; }

/* ── 현재 저장 데이터(원본↔계산) 교차검증 ── */
function liveCheck(){
  var D = EE.D, M = D.meta || {}, out = [];
  function ck(name, expected, actual, tol){
    var ok = (typeof expected === 'number' && typeof actual === 'number' && tol != null) ? Math.abs(expected - actual) <= tol : (String(expected) === String(actual));
    out.push({ lvl: ok ? 'ok' : 'err', kind: '교차검증', title: name, detail: '기대 ' + expected + ' · 실제 ' + actual, samples: [] });
  }
  try {
    var gc = M.gradeCounts || [];
    ck('등급 분포 합계 = 측정 건수', M.measured, gc.reduce(function(a, b){ return a + b; }, 0));
    var msum = 0; Object.keys(M.maj || {}).forEach(function(k){ msum += M.maj[k]; }); ck('5대 분류 합계 = 전체 건수', M.hazards, msum);
    var t = EE.data.gasTotals(); var s = 0; (D.gas || []).forEach(function(r){ s += Number(r.cylN) || 0; }); ck('가스 봄베 합계 = 행 합산', s, t.cylN);
    var et = D.equipStats || {}, ts = 0; Object.keys(et.types || {}).forEach(function(k){ ts += et.types[k]; }); ck('설비이력 구분 합계 = 기록 수', et.records, ts);
    ck('폐수 설비 수', 37, (D.equip37 || []).length); ck('폐수 확장 설비 수', 74, (D.equipExt74 || []).length);
    var badChem = (D.chem || []).filter(function(c){ var v = Number(c.level_pct); return !(v >= 0 && v <= 100); }); ck('약품탱크 잔량 0~100% 위반', 0, badChem.length);
    var wql = D.wq || {}; if (wql.limits && wql.last && wql.last.TOC && wql.limits.TOC) ck('최신 TOC ≤ 기준', true, wql.last.TOC.v <= wql.limits.TOC.hi);
    ck('운영일지 일수 ≤ 기록 수', true, (D.log || {}).days <= (D.log || {}).records);
    var ov = SYS.lsGet('se_ee_override_v1', null);
    if (ov && ov.datasets){
      var ds = ov.datasets;
      if (ds.risk){ var gsum = (ds.risk.gradeCounts || []).reduce(function(a, b){ return a + b; }, 0); ck('업로드 위험성평가 등급합 = 건수', ds.risk.hazards, gsum); }
      if (ds.gas) { var neg = ds.gas.filter(function(r){ return Number(r.cylN) < 0 || Number(r.cylDet) < 0; }); ck('업로드 가스 음수 건수', 0, neg.length); }
      if (ds.chem && Array.isArray(ds.chem)){ var bc = ds.chem.filter(function(c){ var v = Number(c.level_pct); return !(v >= 0 && v <= 100); }); ck('업로드 약품 잔량 범위 위반', 0, bc.length); }
      if (ds.wq) ck('업로드 자가측정 행 수 > 0', true, ds.wq.rows > 0);
      if (ds.equip){ var es = 0; Object.keys(ds.equip.types || {}).forEach(function(k){ es += ds.equip.types[k]; }); ck('업로드 설비이력 구분합 = 기록', ds.equip.records, es); }
    }
  } catch (e) { out.push({ lvl: 'err', kind: '교차검증', title: '교차검증 실행 오류', detail: String(e && e.message || e), samples: [] }); }
  return { at: SYS.nowStr(), items: out, errN: out.filter(function(x){ return x.lvl === 'err'; }).length, okN: out.filter(function(x){ return x.lvl === 'ok'; }).length };
}

/* ── 차단 / 확인 게이트 ── */
var LAST = null, LAST_LIVE = null, LAST_SELF = null;
function origApplyFn(){ return window.__EE_UP_APPLY_ORIG; }

function issuesHtml(list, max){
  max = max || 30;
  return list.slice(0, max).map(function(x, i){
    var sm = (x.samples && x.samples.length) ? ' <span class="tiny">예: ' + esc(x.samples.slice(0, 4).join(', ')) + '</span>' : '';
    return '<div class="sys-issue ' + (x.lvl === 'err' ? 'err' : 'warn') + '"><span class="no">' + (x.lvl === 'err' ? '차단' : '경고') + '</span><div><b>' + esc(x.kind) + ' · ' + esc(x.title) + '</b> <span class="tiny">' + esc(x.file ? (x.file + ' · ' + x.sheet + ' · ' + (T(x.type))) : (x.name || '')) + '</span><div class="d">' + esc(x.detail || '') + sm + '</div></div></div>';
  }).join('') + (list.length > max ? '<div class="tiny mt6">… ' + (list.length - max) + '건 더 (요약 기준)</div>' : '');
}

function showGate(rep, mode){
  var block = mode === 'block';
  var admin = SYS.can('ADMIN');
  var h = '<div class="banner ' + (block ? 'r' : 'y') + '" data-testid="integrity-gate-banner"><span>' + (block ? '⛔' : '⚠️') + '</span><div>'
    + (block ? '<b>무결성 오류 ' + rep.errN + '건 — 데이터 반영이 차단되었습니다.</b> 오류를 고친 뒤 다시 올리거나, 관리자가 2단계 확인 후 강제 반영할 수 있습니다.'
             : '<b>무결성 경고 ' + rep.warnN + '건 — 확인 후 반영이 필요합니다.</b> 경고 항목을 확인하고 계속하려면 아래 「확인 후 반영」을 누르세요.')
    + '</div></div>';
  h += '<div class="row mt6">' + rep.items.map(function(x){
    return '<span class="chip ' + (x.err ? 'r' : x.warn ? 'y' : 'g') + '">' + esc(x.file) + ' · ' + esc(T(x.type)) + ' · ' + x.n + '행 · 오류 ' + x.err + ' / 경고 ' + x.warn + '</span>';
  }).join('') + '</div>';
  h += '<div class="mt6" data-testid="integrity-gate-issues">' + issuesHtml(rep.errors.concat(rep.warns), 40) + '</div>';
  h += '<div class="row mt" style="margin-top:12px">';
  if (!block){
    h += '<button class="btn pri" type="button" data-act="sys-integrity-confirm" data-testid="sys-integrity-confirm">확인 후 반영</button>';
  } else if (admin){
    h += '<button class="btn red" type="button" data-act="sys-integrity-force" data-testid="sys-integrity-force">⚠ 오류 확인 — 관리자 강제 반영 (2단계)</button>';
  } else {
    h += '<span class="chip r">관리자(ADMIN)만 강제 반영 가능</span>';
  }
  h += '<button class="btn gh" type="button" data-act="modal-close" data-testid="integrity-cancel">닫고 데이터 수정</button></div>';
  EE.openModal((block ? '⛔ 데이터 무결성 검증 — 반영 차단' : '⚠️ 데이터 무결성 검증 — 확인 게이트'), h);
}

/* ── 기존 「매핑 적용하기」 앞에 게이트 삽입 ── */
if (typeof ACTS['up-apply'] === 'function'){
  var origApply = ACTS['up-apply'];
  window.__EE_UP_APPLY_ORIG = origApply;
  ACTS['up-apply'] = function(el, arg){
    if (!SYS.can('ADMIN')) return origApply.call(this, el, arg); /* RBAC 거부는 기존 래퍼가 처리 */
    var items = (S.upItems || []).filter(function(it){ return it && it.type; });
    if (!items.length) return origApply.call(this, el, arg);
    var rep = validateItems(items); LAST = rep;
    if (rep.errN > 0){
      SYS.log('UPLOAD_BLOCK', { target: '업로드 반영 차단', memo: '무결성 오류 ' + rep.errN + '건 · 경고 ' + rep.warnN + '건 — ' + rep.items.map(function(x){ return T(x.type) + ' ' + x.n + '행'; }).join(', '), skipDiff: true });
      showGate(rep, 'block'); return false;
    }
    if (rep.warnN > 0){
      SYS.log('UPLOAD_GATE_WARN', { target: '업로드 확인 게이트', memo: '무결성 경고 ' + rep.warnN + '건 — 확인 대기', skipDiff: true });
      showGate(rep, 'warn'); return false;
    }
    var r = origApply.call(this, el, arg);
    SYS.log('UPLOAD_APPLY', { target: '업로드 반영', memo: '무결성 검증 통과(오류 0·경고 0) — ' + rep.items.map(function(x){ return T(x.type) + ' ' + x.n + '행'; }).join(', '), skipDiff: true });
    return r;
  };
}

/* ── 자가시험(가상 불량 데이터 · 저장 안 함) ── */
function selfTestBad(){
  var bad = {
    wq: [{ date: '2026-12-25', pH: '99', TOC: '9.9' }, { date: '2026-12-25', pH: '7.2', TOC: '10,5' }, { date: '날짜없음', pH: '7.4', TOC: '10 mg/L' }, { date: '2026-12-20', pH: '7.5', TOC: '9.1' }],
    chem: [{ id: 'D-1701', level_pct: '22' }, { id: 'D-1702', level_pct: '150' }, { id: 'D-1702', level_pct: 'abc' }, { id: 'D-1703', level_pct: '' }],
    gas: [{ bldg: 'W1동', floor: '6F', cylN: '9', cylDet: '0' }, { bldg: 'W1동', floor: '6F', cylN: '-3', cylDet: 'x' }]
  };
  var res = [];
  Object.keys(bad).forEach(function(t){ var r = validateRecs(t, bad[t]); var e = 0, w = 0; r.issues.forEach(function(x){ if (x.lvl === 'err') e++; else w++; }); res.push({ type: t, err: e, warn: w, issues: r.issues }); });
  var kinds = {};
  res.forEach(function(r){ r.issues.forEach(function(is){ kinds[is.kind] = (kinds[is.kind] || 0) + 1; }); });
  return { at: SYS.nowStr(), res: res, kinds: kinds, errN: res.reduce(function(a, r){ return a + r.err; }, 0), warnN: res.reduce(function(a, r){ return a + r.warn; }, 0) };
}

/* ── 패널 ── */
function panel(){
  var items = (S.upItems || []).filter(function(it){ return it && it.type; });
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="y">' + items.length + '</b><span>검증 대기 업로드 시트</span><em>통합 업로드에 올라온 항목</em></div>'
    + '<div class="kpi"><b class="' + (LAST && LAST.errN ? 'r' : 'g') + '">' + (LAST ? LAST.errN : 0) + '</b><span>마지막 검증 오류(차단)</span><em>' + (LAST ? esc(LAST.at) : '검증 전') + '</em></div>'
    + '<div class="kpi"><b class="' + (LAST && LAST.warnN ? 'y' : 'g') + '">' + (LAST ? LAST.warnN : 0) + '</b><span>마지막 검증 경고(확인)</span><em>확인 후 반영 가능</em></div>'
    + '<div class="kpi"><b class="' + (LAST_LIVE ? (LAST_LIVE.errN ? 'r' : 'g') : '') + '">' + (LAST_LIVE ? (LAST_LIVE.errN ? LAST_LIVE.errN : LAST_LIVE.okN + ' 통과') : '—') + '</b><span>저장 데이터 교차검증</span><em>' + (LAST_LIVE ? esc(LAST_LIVE.at) : '실행 전') + '</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">🧪 무결성 검증 실행 <small>업로드 → 자동 검증 → 차단/확인 게이트 → 반영</small></div>'
    + '<div class="row mt6">'
    + '<button class="btn sm pri" type="button" data-sact="integrity-run" data-testid="integrity-run">▶ 현재 업로드 항목 검증</button>'
    + '<button class="btn sm gh" type="button" data-sact="integrity-live" data-testid="integrity-live">▶ 저장 데이터 원본↔계산 교차검증</button>'
    + '<button class="btn sm gh" type="button" data-sact="integrity-selftest" data-testid="integrity-selftest">▶ 불량 데이터 차단 자가시험</button>'
    + '</div>';
  if (LAST){
    h += '<div class="mt6" data-testid="integrity-result">'
      + '<div class="row"><span class="chip ' + (LAST.errN ? 'r' : 'g') + '">오류 ' + LAST.errN + '건 ' + (LAST.errN ? '— 반영 차단' : '') + '</span><span class="chip ' + (LAST.warnN ? 'y' : 'g') + '">경고 ' + LAST.warnN + '건</span><span class="chip">' + LAST.items.length + '개 시트 · ' + LAST.items.reduce(function(a, x){ return a + x.n; }, 0) + '행</span></div>';
    if (LAST.items.length){
      LAST.items.forEach(function(x){
        h += '<div class="sys-acc"><div class="row"><b>' + esc(x.file) + ' › ' + esc(x.sheet) + '</b><span class="chip ' + (x.err ? 'r' : x.warn ? 'y' : 'g') + '">' + esc(T(x.type)) + ' · ' + x.n + '행 · 오류 ' + x.err + ' / 경고 ' + x.warn + '</span></div>';
        if (x.issues.length) h += issuesHtml(x.issues, 12);
        if (x.cc && x.cc.length) h += '<div class="tiny mt6">교차검증: ' + x.cc.map(function(c){ return (c.ok ? '✓ ' : '✕ ') + esc(c.name) + '(' + esc(c.expected) + '→' + esc(c.actual) + ')'; }).join(' · ') + '</div>';
        h += '</div>';
      });
    }
    h += '<div class="tiny mt6">검증 시각 ' + esc(LAST.at) + '</div></div>';
  } else {
    h += '<div class="tiny mt6">통합 업로드 탭에서 파일을 올린 뒤 「매핑 적용하기」를 누르면 자동으로 검증 게이트가 실행됩니다. 아래 버튼으로 먼저 검증해 볼 수도 있습니다.</div>';
  }
  h += '</div>';

  if (LAST_LIVE){
    h += '<div class="card mt6" data-testid="integrity-live-result"><div class="card-title">🔗 저장 데이터 원본↔계산 교차검증 <small>' + esc(LAST_LIVE.at) + ' · 통과 ' + LAST_LIVE.okN + ' · 불일치 ' + LAST_LIVE.errN + '</small></div>';
    h += LAST_LIVE.items.map(function(c){ return '<div class="sys-check"><span class="st ' + (c.lvl === 'ok' ? 'sys-ok' : 'sys-err') + '">' + (c.lvl === 'ok' ? 'PASS' : 'FAIL') + '</span><span class="ck"><b>' + esc(c.title) + '</b><span>' + esc(c.detail) + '</span></span></div>'; }).join('');
    h += '</div>';
  }

  if (LAST_SELF){
    h += '<div class="card mt6" data-testid="integrity-selftest-result"><div class="card-title">🧯 불량 데이터 차단 자가시험 <small>' + esc(LAST_SELF.at) + ' · 저장 데이터 변경 없음</small></div>'
      + '<div class="row mt6"><span class="chip r">검출 오류 ' + LAST_SELF.errN + '</span><span class="chip y">검출 경고 ' + LAST_SELF.warnN + '</span>'
      + Object.keys(LAST_SELF.kinds).map(function(k){ return '<span class="chip">' + esc(k) + ' ' + LAST_SELF.kinds[k] + '</span>'; }).join('')
      + '<span class="chip g">게이트 판정: ' + (LAST_SELF.errN > 0 ? '차단 ✓' : '미흡') + '</span></div>'
      + LAST_SELF.res.map(function(r){ return '<div class="sys-acc"><div class="row"><b>' + esc(T(r.type)) + '</b><span class="chip r">오류 ' + r.err + '</span><span class="chip y">경고 ' + r.warn + '</span></div>' + issuesHtml(r.issues, 6) + '</div>'; }).join('')
      + '</div>';
  }

  h += '<div class="card mt6"><div class="card-title">📏 검증 규칙 <small>오류(차단) · 경고(확인 게이트)</small></div><div class="tw mt6"><table><thead><tr><th>검사</th><th>내용</th><th>조치</th></tr></thead><tbody>'
    + '<tr><td><b>누락</b></td><td>필수 필드 빈칸 (위험성평가 작업명·위험요인·위험도, 자가측정 일자, 약품 ID·잔량, 가스 건물·층·봄베 수 등)</td><td>오류 → 차단</td></tr>'
    + '<tr><td><b>중복</b></td><td>키 조합 중복 (TAG·일자·구분 / 탱크 ID / 자가측정 일자 등) · 완전히 같은 행</td><td>오류 차단 · 일부 경고</td></tr>'
    + '<tr><td><b>이상값</b></td><td>허용 범위 밖(pH 0~14 · 잔량 0~100% · 위험도 1~25 · 음수 개수) · 숫자 자리에 문자 · 평균±4.5σ 통계 이상값</td><td>오류 차단 · 통계는 경고</td></tr>'
    + '<tr><td><b>단위 오류</b></td><td>숫자에 단위 혼입("9.9 mg/L" · "80°C") · 쉼표 소수("7,12")</td><td>핵심 수치는 차단 · 그 외 경고</td></tr>'
    + '<tr><td><b>날짜</b></td><td>YYYY-MM-DD로 해석 불가한 일자</td><td>오류 → 차단</td></tr>'
    + '<tr><td><b>교차검증</b></td><td>원본 건수·합계·평균·최신값 ↔ 계산(변환) 결과 불일치</td><td>오류 → 차단</td></tr>'
    + '</tbody></table></div></div>';
  return h;
}

var MOD = {
  id: 'integrity', order: 1, ico: '🧪', label: '무결성', en: 'DATA INTEGRITY',
  title: '① 데이터 무결성 검증 — 누락·중복·이상값·단위 오류 · 교차검증 · 차단 게이트',
  desc: '업로드 데이터를 반영 전에 자동 검증합니다. 오류(차단)가 있으면 반영을 막고, 경고만 있으면 확인 게이트를 거칩니다. 원본↔계산 교차검증 결과도 함께 표시합니다.',
  panel: panel,
  actions: {
    'integrity-run': function(){
      var items = (S.upItems || []).filter(function(it){ return it && it.type; });
      if (!items.length){ SYS.toast('검증할 업로드 항목이 없습니다 — 통합 업로드에서 파일을 먼저 올리세요.', 'bad'); LAST = { at: SYS.nowStr(), items: [], errN: 0, warnN: 0, errors: [], warns: [] }; SYS.refresh(); return; }
      LAST = validateItems(items);
      SYS.log('ANALYSIS', { target: '무결성 검증', memo: '오류 ' + LAST.errN + ' · 경고 ' + LAST.warnN + ' · ' + LAST.items.length + '시트', skipDiff: true });
      SYS.refresh();
    },
    'integrity-live': function(){ LAST_LIVE = liveCheck(); SYS.log('ANALYSIS', { target: '저장 데이터 교차검증', memo: '통과 ' + LAST_LIVE.okN + ' · 불일치 ' + LAST_LIVE.errN, skipDiff: true }); SYS.refresh(); },
    'integrity-selftest': function(){ LAST_SELF = selfTestBad(); SYS.log('ANALYSIS', { target: '불량 데이터 차단 자가시험', memo: '검출 오류 ' + LAST_SELF.errN + ' · 경고 ' + LAST_SELF.warnN, skipDiff: true }); SYS.refresh(); }
  },
  selfTest: function(){
    var l = liveCheck();
    return { ok: l.errN === 0, detail: '저장 데이터 항목 ' + l.items.length + '개 중 불일치 ' + l.errN + ' · 게이트 ' + (typeof window.__EE_UP_APPLY_ORIG === 'function' ? '연결됨' : '미연결') };
  }
};
SYS.register(MOD);

if (ACTS){
  /* 확인 게이트 통과(경고만 있음) → 반영 */
  ACTS['sys-integrity-confirm'] = function(){
    if (!SYS.require('ADMIN', 'up-apply')) return;
    EE.closeModalRaw();
    var f = origApplyFn(); if (typeof f !== 'function') { SYS.toast('반영 함수를 찾지 못했습니다.', 'bad'); return; }
    f(null, '');
    SYS.log('UPLOAD_CONFIRM', { target: '업로드 반영', memo: '경고 ' + (LAST ? LAST.warnN : 0) + '건 확인 후 반영', skipDiff: true });
  };
  /* 1차: 강제 반영 경고 모달 → 2차 확인 */
  ACTS['sys-integrity-force'] = function(){
    if (!SYS.require('ADMIN', 'up-apply')) return;
    var html = '<div class="banner r"><span>⚠</span><div><b>오류 ' + (LAST ? LAST.errN : 0) + '건이 있는 데이터를 강제로 반영합니다.</b> 반영하면 오류 행이 0·빈값으로 계산되어 KPI·브리핑이 왜곡될 수 있습니다.</div></div>'
      + '<p class="muted mt6">정말 강제 반영하시겠습니까? (2단계 확인)</p>'
      + '<div class="row mt"><button class="btn red" type="button" data-act="sys-integrity-force-do" data-testid="sys-integrity-force-do">⚠ 그래도 강제 반영</button><button class="btn gh" type="button" data-act="modal-close" data-testid="sys-integrity-force-cancel">취소 — 데이터 수정</button></div>';
    EE.openModal('⚠ 관리자 강제 반영 — 2단계 확인', html);
  };
  ACTS['sys-integrity-force-do'] = function(){
    if (!SYS.require('ADMIN', 'up-apply')) return;
    EE.closeModalRaw();
    var f = origApplyFn(); if (typeof f !== 'function') { SYS.toast('반영 함수를 찾지 못했습니다.', 'bad'); return; }
    f(null, '');
    SYS.log('UPLOAD_FORCE', { actor: SYS.role(), target: '업로드 반영(강제)', memo: '관리자 2단계 확인 — 오류 ' + (LAST ? LAST.errN : 0) + '건 무시하고 반영', skipDiff: true });
  };
}

window.EESYS_INTEGRITY = { last: function(){ return LAST; }, lastLive: function(){ return LAST_LIVE; }, lastSelf: function(){ return LAST_SELF; }, validateRecs: validateRecs, validateItems: validateItems, crossCheck: crossCheck, liveCheck: liveCheck, selfTestBad: selfTestBad, collect: collect, SPEC: SPEC };
})();
