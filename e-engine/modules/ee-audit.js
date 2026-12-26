/* ══════════════════════════════════════════════════════════════════════════
   MODULE ③ 감사 로그 — 데이터 등록·수정·삭제 이력 · before/after 비교 · 보고서/분석 이력
   · localStorage.setItem/removeItem 을 추적해 se_ee_* 저장값 변경을 자동 기록.
   · 감사 저장소는 se_ee_audit_v1 (최근 250건 · before/after 축약 보관).
   · 보고서·인쇄·복사·백업·진단·업로드 게이트·권한 이벤트는 명시적 log() 로 기록.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE, ACTS = window.__EE_ACTS;
var esc = SYS.esc;

var KEY = SYS.K.audit;
var MAX = 250, SNIP = 700;
var origSet = Storage.prototype.setItem, origRemove = Storage.prototype.removeItem;

var KEYNAME = {
  'se_ee_work_v1': 'ONE WORK', 'se_ee_tbm_v1': 'SMART TBM', 'se_ee_permit_v1': 'WORK PERMIT', 'se_ee_loto_v1': 'LOTO',
  'se_ee_capa_v1': 'CAPA', 'se_ee_override_v1': '업로드 오버라이드', 'se_ee_check_v1': '현황 점검 체크', 'se_ee_waste_v1': '지정폐기물 점검'
};
var EXCLUDE = {};
[KEY, SYS.K.diag, SYS.K.perf, SYS.K.persist, SYS.K.pref3d, SYS.K.backupMeta, SYS.K.roleSess, SYS.K.rolePersist, 'se_ee_bgm_v1'].forEach(function(k){ EXCLUDE[k] = 1; });

function catOf(action, key){
  if (action === 'SET' || action === 'DELETE') return 'DATA';
  if (action.indexOf('UPLOAD') === 0) return 'UPLOAD';
  if (action === 'REPORT' || action === 'ANALYSIS') return 'REPORT';
  if (/^(ROLE|ACCESS|SECURITY)/.test(action)) return 'SEC';
  return 'SYS';
}
var CAT_LABEL = { DATA: '데이터 수정·삭제', UPLOAD: '업로드·무결성', REPORT: '보고서·분석', SEC: '권한·보안', SYS: '시스템' };

/* ── 저장 ── */
function load(){ try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function persist(list){
  var s = JSON.stringify(list);
  try { origSet.call(localStorage, KEY, s); return; } catch (e) {}
  try { origSet.call(localStorage, KEY, JSON.stringify(list.slice(-100))); return; } catch (e2) {}
  try { origSet.call(localStorage, KEY, JSON.stringify(list.slice(-30))); } catch (e3) {}
}
var seq = 0; try { var last = load(); seq = last.length ? (last[last.length - 1].id || 0) : 0; } catch (e) {}

function push(entry){
  var list = load();
  entry.id = ++seq;
  list.push(entry);
  if (list.length > MAX) list = list.slice(list.length - MAX);
  persist(list);
}

/* ── 값 요약 ── */
function snip(s){ s = String(s == null ? '' : s); return s.length > SNIP ? s.slice(0, SNIP) + ' …(' + s.length + '자)' : s; }
function itemId(x, i){ if (x == null) return ''; if (typeof x !== 'object') return String(x); return String(x.id != null ? x.id : (x.no != null ? x.no : (x.tag != null ? x.tag : (x.title != null ? x.title : (x.name != null ? x.name : ('#' + (i + 1))))))); }
function parseMaybe(s){ if (typeof s !== 'string') return { ok: true, v: s }; try { return { ok: true, v: JSON.parse(s) }; } catch (e) { return { ok: false, v: s }; } }

function summarize(beforeRaw, afterRaw){
  var pb = beforeRaw == null ? null : parseMaybe(beforeRaw), pa = parseMaybe(afterRaw);
  if (beforeRaw == null){
    if (pa.ok && Array.isArray(pa.v)) return { summary: '신규 생성 — ' + pa.v.length + '건', before: null, after: snip(JSON.stringify(pa.v)) };
    if (pa.ok && pa.v && typeof pa.v === 'object') return { summary: '신규 생성 — ' + Object.keys(pa.v).length + '개 키', before: null, after: snip(JSON.stringify(pa.v)) };
    return { summary: '신규 생성 — ' + snip(afterRaw).slice(0, 80), before: null, after: snip(afterRaw) };
  }
  if (!pa.ok || !pb.ok) return { summary: '값 변경 (' + String(beforeRaw).length + '→' + String(afterRaw).length + '자)', before: snip(beforeRaw), after: snip(afterRaw) };
  var b = pb.v, a = pa.v;
  if (Array.isArray(a) && Array.isArray(b)){
    var bm = {}, am = {}, k, i;
    for (i = 0; i < b.length; i++) bm[itemId(b[i], i)] = JSON.stringify(b[i]);
    for (i = 0; i < a.length; i++) am[itemId(a[i], i)] = JSON.stringify(a[i]);
    var added = [], removed = [], changed = [];
    for (k in am) { if (!(k in bm)) added.push(k); else if (am[k] !== bm[k]) changed.push(k); }
    for (k in bm) if (!(k in am)) removed.push(k);
    return { summary: '총 ' + b.length + '→' + a.length + '건 · 추가 ' + added.length + ' · 삭제 ' + removed.length + ' · 변경 ' + changed.length + (changed.length ? ' (' + changed.slice(0, 4).join(', ') + ')' : ''), before: snip(JSON.stringify(b)), after: snip(JSON.stringify(a)) };
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)){
    var keys = {}, all = {}, j;
    Object.keys(b).forEach(function(k2){ all[k2] = 1; }); Object.keys(a).forEach(function(k2){ all[k2] = 1; });
    for (k in all){ if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) keys[k] = 1; }
    var kl = Object.keys(keys);
    return { summary: kl.length ? ('키 ' + kl.length + '개 변경: ' + kl.slice(0, 6).join(', ')) : '변경 없음(동일 값)', before: snip(JSON.stringify(b)), after: snip(JSON.stringify(a)) };
  }
  return { summary: '값 변경: ' + String(b).slice(0, 40) + ' → ' + String(a).slice(0, 40), before: snip(beforeRaw), after: snip(afterRaw) };
}

function onSet(k, beforeRaw, afterRaw){
  var sm = summarize(beforeRaw, afterRaw);
  push({ ts: SYS.nowStr(), ms: Date.now(), actor: SYS.role(), action: 'SET', cat: 'DATA', key: k, label: KEYNAME[k] || k, summary: sm.summary, before: sm.before, after: sm.after, memo: '' });
}
function onRemove(k, beforeRaw){
  var sm = summarize(beforeRaw, null);
  push({ ts: SYS.nowStr(), ms: Date.now(), actor: SYS.role(), action: 'DELETE', cat: 'DATA', key: k, label: KEYNAME[k] || k, summary: '삭제 — ' + sm.summary, before: snip(beforeRaw), after: null, memo: '' });
}

function tracked(k){ return typeof k === 'string' && k.indexOf('se_ee_') === 0 && !EXCLUDE[k]; }

Storage.prototype.setItem = function(k, v){
  var isLocal = false; try { isLocal = (this === window.localStorage); } catch (e) {}
  if (!isLocal || !tracked(k)) return origSet.call(this, k, v);
  var before = null; try { before = this.getItem(k); } catch (e) {}
  var r = origSet.call(this, k, v);
  try { onSet(k, before, String(v)); } catch (e) {}
  return r;
};
Storage.prototype.removeItem = function(k){
  var isLocal = false; try { isLocal = (this === window.localStorage); } catch (e) {}
  if (!isLocal || !tracked(k)) return origRemove.call(this, k);
  var before = null; try { before = this.getItem(k); } catch (e) {}
  var r = origRemove.call(this, k);
  if (before != null) { try { onRemove(k, before); } catch (e) {} }
  return r;
};

/* ── 명시적 기록 ── */
function log(action, opts){
  opts = opts || {};
  var target = opts.target != null ? String(opts.target) : '';
  var summary = opts.memo || opts.summary || '';
  if (!summary && opts.skipDiff) summary = action;
  var entry = {
    ts: SYS.nowStr(), ms: Date.now(), actor: opts.actor || SYS.role(), action: action, cat: catOf(action, opts.key || ''),
    key: opts.key || '', label: opts.label || target || action, summary: summary,
    before: opts.before != null ? snip(typeof opts.before === 'string' ? opts.before : JSON.stringify(opts.before)) : null,
    after: opts.after != null ? snip(typeof opts.after === 'string' ? opts.after : JSON.stringify(opts.after)) : null,
    memo: opts.memo || ''
  };
  try { push(entry); } catch (e) {}
}

/* ── 보고서·분석·내보내기 이력 자동 기록 (기존 액션 래핑) ── */
function wrapReportAction(name, label){
  var orig = ACTS[name]; if (typeof orig !== 'function' || orig.__eeAuditWrapped) return;
  var w = function(el, arg){ var r = orig.apply(this, arguments); if (r !== false) log('REPORT', { target: label, memo: '생성·내보내기 실행', skipDiff: true }); return r; };
  w.__eeAuditWrapped = true; ACTS[name] = w;
}
wrapReportAction('brief-print', '현황 브리핑 인쇄/PDF');
wrapReportAction('brief-copy', '현황 브리핑 요약 복사');
wrapReportAction('bk-json', '백업 JSON 내보내기');
wrapReportAction('bk-snap', '현황 스냅샷 HTML');

/* ── diff 상세(모달) ── */
function diffHtml(beforeRaw, afterRaw){
  var pb = beforeRaw == null ? null : parseMaybe(beforeRaw), pa = afterRaw == null ? null : parseMaybe(afterRaw);
  var h = '';
  function fmt(v){ var s = typeof v === 'string' ? v : JSON.stringify(v, null, 2); if (s.length > 4000) s = s.slice(0, 4000) + '\n… (' + s.length + '자 · 이하 생략)'; return esc(s); }
  if (pb && pa && pb.ok && pa.ok && Array.isArray(pb.v) && Array.isArray(pa.v)){
    var b = pb.v, a = pa.v, bm = {}, am = {}, i, k;
    for (i = 0; i < b.length; i++) bm[itemId(b[i], i)] = b[i];
    for (i = 0; i < a.length; i++) am[itemId(a[i], i)] = a[i];
    var added = [], removed = [], changed = [];
    for (k in am){ if (!(k in bm)) added.push([k, am[k]]); else if (JSON.stringify(am[k]) !== JSON.stringify(bm[k])) changed.push([k, bm[k], am[k]]); }
    for (k in bm) if (!(k in am)) removed.push([k, bm[k]]);
    h += '<div class="row"><span class="chip">이전 ' + b.length + '건</span><span class="chip g">추가 ' + added.length + '</span><span class="chip r">삭제 ' + removed.length + '</span><span class="chip y">변경 ' + changed.length + '</span></div>';
    if (added.length){ h += '<h4 class="tiny mt6">추가된 항목 (' + added.length + ')</h4><pre class="sys-pre" style="border-color:var(--green-line);background:var(--green-bg)">' + esc(added.slice(0, 30).map(function(x){ return '+ ' + x[0] + '  ' + JSON.stringify(x[1]); }).join('\n') + (added.length > 30 ? '\n… ' + (added.length - 30) + '건 더' : '')) + '</pre>'; }
    if (removed.length){ h += '<h4 class="tiny mt6">삭제된 항목 (' + removed.length + ')</h4><pre class="sys-pre" style="border-color:var(--red-line);background:var(--red-bg)">' + esc(removed.slice(0, 30).map(function(x){ return '− ' + x[0] + '  ' + JSON.stringify(x[1]); }).join('\n') + (removed.length > 30 ? '\n… ' + (removed.length - 30) + '건 더' : '')) + '</pre>'; }
    if (changed.length){
      h += '<h4 class="tiny mt6">변경된 항목 (' + changed.length + ')</h4>';
      changed.slice(0, 12).forEach(function(x){
        h += '<div class="sys-diff mt6"><div class="col"><h4>BEFORE · ' + esc(x[0]) + '</h4><pre class="removed">' + fmt(x[1]) + '</pre></div><div class="col"><h4>AFTER · ' + esc(x[0]) + '</h4><pre class="added">' + fmt(x[2]) + '</pre></div></div>';
      });
      if (changed.length > 12) h += '<div class="tiny mt6">… 변경 ' + (changed.length - 12) + '건 더</div>';
    }
    return h;
  }
  h += '<div class="sys-diff"><div class="col"><h4>BEFORE (수정 전)</h4><pre class="removed">' + (beforeRaw == null ? '(없음 — 신규)' : fmt(beforeRaw)) + '</pre></div><div class="col"><h4>AFTER (수정 후)</h4><pre class="added">' + (afterRaw == null ? '(삭제됨)' : fmt(afterRaw)) + '</pre></div></div>';
  return h;
}

/* ── 패널 ── */
var F = { cat: '', q: '' };
function rowsHtml(list){
  var out = list.slice().reverse().slice(0, 80);
  if (!out.length) return '<div class="empty tiny mt6">기록이 없습니다.</div>';
  return out.map(function(e){
    var text = [e.label, e.action, e.summary, e.memo, e.key].join(' ').toLowerCase();
    return '<button type="button" class="ar" data-sact="audit-view" data-arg="' + e.id + '" data-cat="' + esc(e.cat) + '" data-q="' + esc(text) + '" data-testid="audit-row-' + e.id + '">'
      + '<span class="t">' + esc(e.ts.slice(5)) + '</span><span class="a">' + esc(e.action) + '</span>'
      + '<span class="s"><b style="color:#dbe7ff">' + esc(e.label) + '</b> — ' + esc(e.summary) + '</span>'
      + '<span class="chip" style="font-size:10px">' + esc(e.actor) + '</span></button>';
  }).join('');
}

function panel(){
  var list = load();
  var today = SYS.nowStr().slice(0, 10);
  var todayN = list.filter(function(e){ return String(e.ts || '').slice(0, 10) === today; }).length;
  var dataN = list.filter(function(e){ return e.cat === 'DATA'; }).length;
  var repN = list.filter(function(e){ return e.cat === 'REPORT'; }).length;
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="y">' + list.length + '</b><span>감사 기록(최근)</span><em>최대 ' + MAX + '건 보관</em></div>'
    + '<div class="kpi"><b>' + todayN + '</b><span>오늘 기록</span><em>' + esc(today) + '</em></div>'
    + '<div class="kpi"><b>' + dataN + '</b><span>데이터 등록·수정·삭제</span><em>se_ee_* 저장값 자동 추적</em></div>'
    + '<div class="kpi"><b>' + repN + '</b><span>보고서·분석 이력</span><em>인쇄·복사·백업·진단</em></div></div>';

  h += '<div class="card mt6"><div class="card-title">📜 감사 로그 <small>행을 누르면 before/after 비교</small></div>'
    + '<div class="row mt6"><label class="sys-lbl" for="auditCat" style="margin:0">분류</label>'
    + '<select id="auditCat" class="sys-inp" data-testid="audit-cat"><option value="">전체</option>'
    + Object.keys(CAT_LABEL).map(function(c){ return '<option value="' + c + '"' + (F.cat === c ? ' selected' : '') + '>' + CAT_LABEL[c] + '</option>'; }).join('') + '</select>'
    + '<input id="auditQ" class="sys-inp" type="search" placeholder="검색: 키·요약·역할" value="' + esc(F.q) + '" data-testid="audit-q" style="flex:1 1 150px">'
    + '<button class="btn xs gh" type="button" data-sact="audit-export-json" data-testid="audit-export-json">⬇ JSON</button>'
    + '<button class="btn xs gh" type="button" data-sact="audit-export-csv" data-testid="audit-export-csv">⬇ CSV</button>'
    + '<button class="btn xs red" type="button" data-sact="audit-clear" data-testid="audit-clear">🗑 기록 초기화</button></div>'
    + '<div class="sys-aud mt6" id="auditList" data-testid="audit-list">' + rowsHtml(list) + '</div>'
    + '<div class="tiny mt6">자동 기록: localStorage <code>se_ee_work_v1 · se_ee_tbm_v1 · se_ee_permit_v1 · se_ee_loto_v1 · se_ee_capa_v1 · se_ee_override_v1 · se_ee_check_v1 · se_ee_waste_v1</code> 변경(수정 전후 요약·축약본). 명시 기록: 업로드 게이트·보고서/인쇄/복사/백업/진단/권한 이벤트.</div></div>';
  return h;
}

function applyFilterDom(){
  try {
    var list = document.getElementById('auditList'); if (!list) return;
    var q = String(F.q || '').toLowerCase();
    var rows = list.querySelectorAll('.ar');
    for (var i = 0; i < rows.length; i++){
      var c = rows[i].getAttribute('data-cat') || '', t = rows[i].getAttribute('data-q') || '';
      var on = (!F.cat || F.cat === c) && (!q || t.indexOf(q) >= 0);
      rows[i].style.display = on ? '' : 'none';
    }
  } catch (e) {}
}
document.addEventListener('change', function(e){
  var t = e.target; if (!t || !t.id) return;
  if (t.id === 'auditCat') { F.cat = t.value || ''; applyFilterDom(); }
  if (t.id === 'auditQ') { F.q = t.value || ''; applyFilterDom(); }
});
document.addEventListener('input', function(e){
  var t = e.target; if (!t || t.id !== 'auditQ') return;
  F.q = t.value || ''; applyFilterDom();
});

function csvCell(v){ var s = String(v == null ? '' : v); return /[",\n]/.test(s) ? ('"' + s.replace(/"/g, '""') + '"') : s; }
function toCsv(list){
  var head = ['시각', '역할', '동작', '분류', '대상', '요약'];
  var lines = [head.join(',')];
  list.forEach(function(e){ lines.push([e.ts, e.actor, e.action, CAT_LABEL[e.cat] || e.cat, e.label, e.summary].map(csvCell).join(',')); });
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

var MOD = {
  id: 'audit', order: 3, ico: '📜', label: '감사 로그', en: 'AUDIT LOG',
  title: '③ 감사 로그 — 등록·수정·삭제 이력 · before/after 비교',
  desc: '데이터 변경 자동 기록(localStorage 후킹) · 수정 전후 비교 뷰어 · AI 분석·보고서 생성 이력 · JSON/CSV 내보내기',
  panel: panel,
  onShow: function(){ applyFilterDom(); },
  actions: {
    'audit-view': function(el, arg){
      var list = load(); var e = null; var id = Number(arg);
      for (var i = 0; i < list.length; i++) if (list[i].id === id) { e = list[i]; break; }
      if (!e) { SYS.toast('기록을 찾을 수 없습니다.', 'bad'); return; }
      var html = '<div class="row"><span class="chip">' + esc(e.ts) + '</span><span class="chip y">' + esc(e.actor) + '</span><span class="chip b">' + esc(e.action) + '</span><span class="chip">' + esc(CAT_LABEL[e.cat] || e.cat) + '</span></div>'
        + '<p class="muted mt6"><b>' + esc(e.label) + '</b> — ' + esc(e.summary) + (e.key ? ' <span class="tiny">(' + esc(e.key) + ')</span>' : '') + '</p>'
        + (e.memo && e.memo !== e.summary ? '<p class="tiny mt6">메모: ' + esc(e.memo) + '</p>' : '')
        + '<div class="mt6" data-testid="audit-diff">' + diffHtml(e.before, e.after) + '</div>';
      EE.openModal('📜 감사 로그 상세 — before / after', html);
    },
    'audit-export-json': function(){
      var list = load();
      SYS.download('E-ENGINE_감사로그_' + SYS.stamp() + '.json', JSON.stringify({ app: 'SUVIOL E-ENGINE', kind: 'audit-log', exportedAt: SYS.nowStr(), count: list.length, entries: list }, null, 2), 'application/json;charset=utf-8');
      SYS.log('REPORT', { target: '감사 로그 JSON 내보내기', memo: list.length + '건', skipDiff: true });
      SYS.toast('감사 로그 JSON을 내려받았습니다 (' + list.length + '건)', 'ok');
    },
    'audit-export-csv': function(){
      var list = load();
      SYS.download('E-ENGINE_감사로그_' + SYS.stamp() + '.csv', toCsv(list), 'text/csv;charset=utf-8');
      SYS.log('REPORT', { target: '감사 로그 CSV 내보내기', memo: list.length + '건', skipDiff: true });
      SYS.toast('감사 로그 CSV를 내려받았습니다 (' + list.length + '건)', 'ok');
    },
    'audit-clear': function(){
      if (!SYS.require('ADMIN', 'audit-clear')) return;
      var html = '<p class="muted">감사 기록 <b>' + load().length + '건</b>을 모두 지웁니다. 이 동작은 되돌릴 수 없습니다.</p>'
        + '<div class="row mt"><button class="btn red" type="button" data-act="audit-clear-do" data-testid="audit-clear-do">🗑 기록 모두 지우기</button><button class="btn gh" type="button" data-act="modal-close">취소</button></div>';
      EE.openModal('감사 기록 초기화', html);
    }
  },
  selfTest: function(){
    var list = load();
    return { ok: true, detail: '기록 ' + list.length + '건 · 자동 추적 키 ' + Object.keys(KEYNAME).length + '종 · 최대 ' + MAX + '건' };
  }
};
SYS.register(MOD);

if (ACTS){
  ACTS['audit-clear-do'] = function(){
    if (!SYS.require('ADMIN', 'audit-clear')) return;
    try { origRemove.call(localStorage, KEY); } catch (e) {}
    seq = 0;
    EE.closeModalRaw();
    log('AUDIT_CLEAR', { target: '감사 기록', memo: '관리자가 전체 초기화', skipDiff: true });
    SYS.refresh();
  };
}

window.EESYS_AUDIT = { log: log, load: load, diffHtml: diffHtml, summarize: summarize, KEY: KEY };

/* 세션 시작 이력(페이지 로드당 1회) */
log('APP_OPEN', { target: 'E-ENGINE 세션', memo: '세션 시작 · 역할 ' + SYS.role(), skipDiff: true });
})();
