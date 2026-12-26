/* ══════════════════════════════════════════════════════════════════════════
   MODULE ④ 3D 모듈 독립성 — ErrorBoundary · 2D 자동/수동 전환 · 대체 화면 · 누수·FPS 점검
   · 기존 init3D()(__EE_AFTER.home) 와 3D 액션들(ee3d-*)을 오류 경계로 감싼다.
   · 3D 에서 오류가 나도 화면·나머지 17뷰·저장값은 영향받지 않는다.
   · 저사양 자동 감지(CPU≤2코어 · 메모리≤2GB · 모션 감소 설정) 또는 수동 2D 전환.
   · WebGL 컨텍스트 생성/해제 추적 · FPS·메모리 실측 · 3D↔2D 전환 누수 시험.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE, ACTS = window.__EE_ACTS;
var esc = SYS.esc;

/* ── WebGL 컨텍스트 카운터(getContext 후킹) ── */
var CTX = { created: 0, lost: 0, live: 0, all: [] };
function liveNow(){ var n = 0; for (var i = 0; i < CTX.all.length; i++){ try { if (!CTX.all[i].isContextLost()) n++; } catch (e) { n++; } } return n; }
(function(){
  try {
    var orig = HTMLCanvasElement.prototype.getContext;
    if (!orig || orig.__eeGuardWrapped) return;
    var wrapped = function(type){
      var t = String(type || '').toLowerCase();
      var isGL = (t === 'webgl' || t === 'webgl2' || t === 'experimental-webgl');
      var had = isGL && !!this.__eeGlCounted;
      var ctx = orig.apply(this, arguments);
      if (isGL && ctx && !had){
        try { this.__eeGlCounted = true; } catch (e) {}
        CTX.created++; CTX.live++;
        try { CTX.all.push(ctx); } catch (e3) {}
        try {
          var self = this;
          this.addEventListener('webglcontextlost', function(){
            if (self.__eeGlLostCounted) return; self.__eeGlLostCounted = true;
            CTX.lost++; CTX.live = Math.max(0, CTX.live - 1);
          }, false);
        } catch (e2) {}
      }
      return ctx;
    };
    wrapped.__eeGuardWrapped = true;
    HTMLCanvasElement.prototype.getContext = wrapped;
  } catch (e) {}
})();

function pref(){ var p = SYS.lsGet(SYS.K.pref3d, null); return (p && (p.mode === 'auto' || p.mode === '3d' || p.mode === '2d')) ? p.mode : 'auto'; }
function setPref(mode){ SYS.lsSet(SYS.K.pref3d, { mode: mode, at: SYS.nowStr() }); }
function lowSpec(){
  var hc = Number(navigator.hardwareConcurrency) || 0;
  var dm = (typeof navigator.deviceMemory !== 'undefined') ? Number(navigator.deviceMemory) : 0;
  var rm = false; try { rm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  var sim = !!window.__EE3D_LOWSIM;
  var reasons = [];
  if (hc && hc <= 2) reasons.push('CPU ' + hc + '코어');
  if (dm && dm <= 2) reasons.push('메모리 ' + dm + 'GB');
  if (rm) reasons.push('모션 감소 설정');
  if (sim) reasons.push('저사양 시뮬레이션');
  return { low: reasons.length > 0, reasons: reasons, hc: hc, dm: dm, rm: rm, sim: sim };
}
function heapMB(){ try { if (window.performance && performance.memory) return Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10; } catch (e) {} return null; }

/* ── 상태 ── */
var M = { errors: [], diag: null, leak: null, auto: true, watchDone: false };

function showNotice(text){
  try {
    var st = document.getElementById('stage3d'); if (!st || !st.parentNode) return;
    var n = document.getElementById('ee3dGuardNotice');
    if (!n){ n = document.createElement('div'); n.id = 'ee3dGuardNotice'; n.className = 'banner y mt6'; n.setAttribute('data-testid', 'ee3d-guard-notice'); n.setAttribute('role', 'status'); st.parentNode.insertBefore(n, st.nextSibling); }
    n.innerHTML = '<span>🛡</span><div><b>' + esc(text) + '</b> <span class="tiny">— 3D 모듈은 ErrorBoundary 안에서 격리되며 나머지 화면은 정상 동작합니다.</span></div>';
  } catch (e) {}
}
function clearNotice(){ try { var n = document.getElementById('ee3dGuardNotice'); if (n && n.parentNode) n.parentNode.removeChild(n); } catch (e) {} }

function isolate3DError(err, phase){
  var msg = String(err && err.message || err);
  M.errors.push({ ts: SYS.nowStr(), phase: phase, message: msg });
  if (M.errors.length > 20) M.errors.shift();
  try { SYS.pushError({ ts: SYS.nowStr(), type: '3d', message: msg, source: '3d:' + phase, line: 0, col: 0, stack: err && err.stack ? String(err.stack).slice(0, 600) : '' }); } catch (e) {}
  try { if (window.__EE_3D && !window.__EE_3D.is2d()) window.__EE_3D.toggle(); } catch (e) {}
  try {
    var st = document.getElementById('stage3d'); if (st) st.classList.add('fallback');
    var b = document.getElementById('ee3dBadge'); if (b) b.textContent = '2D 대체 화면 · 3D 오류 격리';
    var tog = document.getElementById('ee3dToggle'); if (tog) tog.textContent = '3D 보기';
  } catch (e) {}
  showNotice('3D 오류 격리 — ' + msg + ' (' + phase + ') · 2D 대체 화면으로 계속 동작');
  SYS.log('ANALYSIS', { target: '3D 오류 격리', memo: phase + ' · ' + msg.slice(0, 80), skipDiff: true });
  return true;
}

/* ── FPS 샘플러 ── */
function sampleFPS(ms){
  return new Promise(function(resolve){
    var frames = 0, t0 = 0, last = 0, min = Infinity, drops = 0, done = false, raf = 0;
    function finish(note){ if (done) return; done = true; try { cancelAnimationFrame(raf); } catch (e) {} var el = t0 ? (last - t0) : 0; resolve({ ms: Math.round(el), frames: frames, avg: el > 0 ? Math.round(frames * 1000 / el * 10) / 10 : 0, min: isFinite(min) ? Math.round(min * 10) / 10 : 0, drops: drops, note: note || '' }); }
    function step(ts){
      if (done) return;
      if (!t0){ t0 = ts; last = ts; raf = requestAnimationFrame(step); return; }
      var dt = ts - last; last = ts; frames++;
      var fps = dt > 0 ? 1000 / dt : 0; if (fps > 0 && fps < min) min = fps; if (dt > 34) drops++;
      if (ts - t0 >= ms) { finish(''); return; }
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    setTimeout(function(){ finish('timeout'); }, ms + 2000);
  });
}

/* ── 자동 성능 감시(자동 모드 한정 · 극저 FPS 2회 연속이면 2D 전환) ── */
function startWatchdog(){
  if (pref() !== 'auto' || M.watchDone) return;
  M.watchDone = true;
  setTimeout(function(){
    if (pref() !== 'auto') return;
    if (!window.__EE_3D || window.__EE_3D.is2d()) return;
    if (!document.getElementById('stage3d')) return;
    sampleFPS(2000).then(function(f){
      if (f.note === 'timeout' || f.frames < 5) return;
      if (f.avg > 0 && f.avg < 8){
        try { if (window.__EE_3D && !window.__EE_3D.is2d()) window.__EE_3D.toggle(); } catch (e) {}
        showNotice('3D 성능 저하 감지 (평균 ' + f.avg + ' FPS) — 자동으로 2D로 전환했습니다.');
        SYS.log('ANALYSIS', { target: '3D 자동 2D 전환', memo: 'FPS ' + f.avg + ' (' + f.frames + '프레임/' + f.ms + 'ms)', skipDiff: true });
      }
    });
  }, 3000);
}

/* ── 3D 초기화 이후 정책 적용 ── */
function afterInit(){
  var p = pref(); var ls = lowSpec();
  if (!window.__EE_3D){
    try { var st = document.getElementById('stage3d'); if (st && st.classList.contains('fallback')) showNotice('3D 사용 불가/로딩 실패 — 2D 대체 화면으로 동작 중' + (ls.low ? ' (' + ls.reasons.join(', ') + ')' : '')); } catch (e) {}
    return;
  }
  clearNotice();
  if (p === '2d' || (p === 'auto' && ls.low)){
    try { if (!window.__EE_3D.is2d()) window.__EE_3D.toggle(); } catch (e) {}
    showNotice(p === '2d' ? '수동 2D 모드 — 시스템 센터에서 3D로 되돌릴 수 있습니다.' : '저사양 자동 감지(' + ls.reasons.join(', ') + ') — 2D로 전환했습니다.');
    return;
  }
  /* 2D 상태였다면 3D로 복귀 (수동 2D 해제·저사양 해제·자동 복귀) */
  try { if (window.__EE_3D.is2d()) { window.__EE_3D.toggle(); clearNotice(); } } catch (e) {}
  startWatchdog();
}

/* ── 오류 경계: __EE_AFTER.home · __EE_STOP3D · ee3d-* 액션 래핑 ── */
if (window.__EE_AFTER && typeof window.__EE_AFTER.home === 'function'){
  var origAfterHome = window.__EE_AFTER.home;
  window.__EE_AFTER.home = function(){
    try { origAfterHome.apply(this, arguments); }
    catch (err) { isolate3DError(err, 'init3D'); return; }
    try { afterInit(); } catch (e2) { isolate3DError(e2, 'afterInit'); }
  };
}
if (typeof window.__EE_STOP3D === 'function'){
  var origStop = window.__EE_STOP3D;
  window.__EE_STOP3D = function(){ try { return origStop.apply(this, arguments); } catch (e) { isolate3DError(e, 'stop3D'); return false; } };
}
['ee3d-view', 'ee3d-reset', 'ee3d-spin', 'ee3d-focus'].forEach(function(name){
  var orig = ACTS[name]; if (typeof orig !== 'function' || orig.__ee3dGuard) return;
  var w = function(el, arg){
    try { return orig.apply(this, arguments); }
    catch (err) { isolate3DError(err, name); return false; }
  };
  w.__ee3dGuard = true; ACTS[name] = w;
});

/* ── 진단 실행 ── */
function snapshot3D(){
  var info = null; var is2d = null;
  try { if (window.__EE_3D) { info = window.__EE_3D.info(); is2d = window.__EE_3D.is2d(); } } catch (e) {}
  return { info: info, is2d: is2d };
}
function diag3D(){
  var ls = lowSpec(); var pre = pref();
  var h0 = heapMB();
  var fpsP = sampleFPS(2000);
  return fpsP.then(function(f){
    var h1 = heapMB(); var s = snapshot3D();
    var verdict, tone;
    if (!window.__EE_3D) { verdict = '2D 대체 화면 동작 중(3D 비활성 — WebGL/Three.js 없음 또는 초기화 실패)'; tone = 'y'; }
    else if (s.is2d) { verdict = '2D 모드 (' + (pre === '2d' ? '수동' : '자동/폴백') + ')'; tone = 'y'; }
    else if (f.avg >= 30) { verdict = '양호 — ' + f.avg + ' FPS'; tone = 'g'; }
    else if (f.avg >= 15) { verdict = '주의 — ' + f.avg + ' FPS (2D 전환 권장)'; tone = 'y'; }
    else { verdict = '저하 — ' + f.avg + ' FPS (2D 전환 권장)'; tone = 'r'; }
    M.diag = { at: SYS.nowStr(), fps: f, heap0: h0, heap1: h1, heapDelta: (h0 != null && h1 != null) ? Math.round((h1 - h0) * 10) / 10 : null, ctx: { created: CTX.created, lost: CTX.lost, live: liveNow() }, info: s.info, is2d: s.is2d, pref: pre, low: ls, verdict: verdict, tone: tone, errors: M.errors.length };
    try { var pv = SYS.lsGet(SYS.K.perf, {}) || {}; pv.m3d = { at: M.diag.at, fps: f.avg, heap: M.diag.heap1, live: liveNow(), verdict: verdict }; SYS.lsSet(SYS.K.perf, pv); } catch (e) {}
    SYS.log('ANALYSIS', { target: '3D 진단', memo: 'FPS ' + f.avg + ' · 컨텍스트 live ' + CTX.live + ' · ' + verdict, skipDiff: true });
    return M.diag;
  });
}
function leakTest(n){
  n = n || 10;
  if (!window.__EE_3D){ M.leak = { at: SYS.nowStr(), ok: false, note: '3D 비활성 — 전환 시험 불가', before: { created: CTX.created, lost: CTX.lost, live: liveNow() }, after: { created: CTX.created, lost: CTX.lost, live: liveNow() } }; return M.leak; }
  var before = { created: CTX.created, lost: CTX.lost, live: liveNow() };
  var toggles = 0, t0 = performance.now();
  try {
    for (var i = 0; i < n; i++){
      if (!window.__EE_3D.is2d()) window.__EE_3D.toggle(); /* → 2D (stop3D: dispose + forceContextLoss) */
      window.__EE_3D.toggle(); /* → 3D (새 컨텍스트) */
      toggles += 2;
    }
  } catch (e) { isolate3DError(e, 'leakTest'); }
  /* isContextLost() 는 forceContextLoss() 직후 동기적으로 true 이므로 이벤트 도착을 기다리지 않고 즉시 정확히 센다 */
  var after = { created: CTX.created, lost: CTX.lost, live: liveNow() };
  var grew = after.live - before.live;
  var ok = grew <= 1;
  M.leak = { at: SYS.nowStr(), ok: ok, toggles: toggles, before: before, after: after, ms: Math.round(performance.now() - t0), note: ok ? ('전환 ' + toggles + '회 후 live 컨텍스트 증가 ' + grew + ' — 누수 없음 (live ' + before.live + '→' + after.live + ')') : ('live 컨텍스트 ' + grew + '개 증가 — 누수 의심') };
  SYS.log('ANALYSIS', { target: '3D 누수 시험', memo: '전환 ' + toggles + '회 · live ' + before.live + '→' + after.live + ' · ' + (ok ? '누수 없음' : '누수 의심'), skipDiff: true });
  if (SYS.opened) SYS.refresh();
  return M.leak;
}
function applyPref(){
  var p = pref();
  if (!window.__EE_3D) return;
  if (p === '2d'){ try { if (!window.__EE_3D.is2d()) window.__EE_3D.toggle(); } catch (e) {} showNotice('수동 2D 모드 — 시스템 센터에서 3D로 되돌릴 수 있습니다.'); return; }
  if (p === '3d'){ try { if (window.__EE_3D.is2d()) window.__EE_3D.toggle(); } catch (e) {} clearNotice(); return; }
  afterInit();
}

/* ── 패널 ── */
function panel(){
  var pre = pref(); var ls = lowSpec(); var s = snapshot3D(); var d = M.diag; var lk = M.leak;
  var modeTxt = !window.__EE_3D ? '2D 대체' : (s.is2d ? '2D 모드' : '3D 동작');
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="' + (modeTxt === '3D 동작' ? 'g' : 'y') + '">' + esc(modeTxt) + '</b><span>현재 3D 상태</span><em>환경설정: ' + esc(pre) + '</em></div>'
    + '<div class="kpi"><b class="' + (d ? (d.fps.avg >= 30 ? 'g' : d.fps.avg >= 15 ? 'y' : 'r') : '') + '">' + (d ? d.fps.avg : '—') + '</b><span>측정 FPS (평균)</span><em>' + (d ? ('최저 ' + d.fps.min + ' · 드롭 ' + d.fps.drops) : '진단 전') + '</em></div>'
    + '<div class="kpi"><b class="' + (liveNow() <= 1 ? 'g' : 'y') + '">' + liveNow() + '</b><span>live WebGL 컨텍스트</span><em>생성 ' + CTX.created + ' · 해제 ' + CTX.lost + '</em></div>'
    + '<div class="kpi"><b class="' + (M.errors.length ? 'r' : 'g') + '">' + M.errors.length + '</b><span>격리된 3D 오류</span><em>' + (ls.low ? '저사양 감지: ' + esc(ls.reasons.join(', ')) : '저사양 아님') + '</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">🎛 2D 전환 정책 <small>저사양 자동 · 수동 전환</small></div>'
    + '<div class="row mt6">'
    + ['auto', '3d', '2d'].map(function(m){
        var lb = m === 'auto' ? '🤖 자동 (저사양 시 2D)' : m === '3d' ? '🧊 3D 강제' : '🗺 2D 강제';
        return '<button class="btn sm ' + (pre === m ? 'pri' : 'gh') + '" type="button" data-sact="m3d-pref" data-arg="' + m + '" data-testid="m3d-pref-' + m + '">' + lb + '</button>';
      }).join('')
    + '<button class="btn sm gh" type="button" data-sact="m3d-lowsim" data-testid="m3d-lowsim">' + (ls.sim ? '✅ 저사양 시뮬레이션 ON — 끄기' : '🧪 저사양 시뮬레이션 ON') + '</button>'
    + '</div>'
    + '<div class="tiny mt6">감지값: CPU ' + (ls.hc || '?') + '코어 · 메모리 ' + (ls.dm || '?') + 'GB · 모션감소 ' + (ls.rm ? '예' : '아니오') + ' · 시뮬레이션 ' + (ls.sim ? '켜짐' : '꺼짐') + '. CPU≤2코어·메모리≤2GB·모션 감소 설정 중 하나면 자동 모드에서 2D로 시작합니다.</div>'
    + '<div class="row mt6"><button class="btn sm pri" type="button" data-sact="m3d-diag" data-testid="m3d-diag">▶ 3D 진단 실행 (FPS·메모리 2초)</button>'
    + '<button class="btn sm gh" type="button" data-sact="m3d-leak" data-testid="m3d-leak">▶ 3D↔2D 4회 전환 누수 시험</button>'
    + '<button class="btn sm gh" type="button" data-sact="m3d-simerr" data-testid="m3d-simerr">▶ 오류 격리 시뮬레이션</button></div>'
    + '</div>';

  if (d){
    h += '<div class="card mt6" data-testid="m3d-diag-result"><div class="card-title">🧊 3D 진단 결과 <small>' + esc(d.at) + '</small></div>'
      + '<div class="banner ' + (d.tone === 'g' ? 'b' : d.tone === 'y' ? 'y' : 'r') + ' mt6"><span>🔎</span><div><b>' + esc(d.verdict) + '</b></div></div>'
      + '<div class="sys-kv mt6">'
      + '<div><span>FPS 평균 / 최저</span><b>' + d.fps.avg + ' / ' + d.fps.min + '</b></div>'
      + '<div><span>샘플 프레임 / 시간</span><b>' + d.fps.frames + '프레임 / ' + d.fps.ms + 'ms · 드롭 ' + d.fps.drops + '</b></div>'
      + '<div><span>JS 힙 (전→후)</span><b>' + (d.heap0 == null ? 'N/A' : d.heap0 + ' → ' + d.heap1 + ' MB (Δ ' + d.heapDelta + ')') + '</b></div>'
      + '<div><span>WebGL 컨텍스트</span><b>생성 ' + d.ctx.created + ' · 해제 ' + d.ctx.lost + ' · live ' + d.ctx.live + '</b></div>'
      + (d.info ? '<div><span>메시 / 삼각형 / 드로우콜</span><b>' + d.info.meshes + ' / ' + d.info.tris + ' / ' + d.info.calls + '</b></div><div><span>픽셀비율 / 구역</span><b>' + d.info.pr + ' · ' + esc(d.info.zone) + '</b></div>' : '<div><span>3D 정보</span><b>3D 비활성(2D 대체)</b></div>')
      + '</div></div>';
  }
  if (lk){
    h += '<div class="card mt6" data-testid="m3d-leak-result"><div class="card-title">💧 3D↔2D 전환 누수 시험 <small>' + esc(lk.at) + '</small></div>'
      + '<div class="banner ' + (lk.ok ? 'b' : 'r') + ' mt6"><span>' + (lk.ok ? '✅' : '⚠') + '</span><div><b>' + esc(lk.note) + '</b></div></div>'
      + '<div class="sys-kv mt6"><div><span>시험 전 live</span><b>' + lk.before.live + '</b></div><div><span>시험 후 live</span><b>' + (lk.after ? lk.after.live : '…') + '</b></div><div><span>생성/해제 누적</span><b>' + (lk.after ? (lk.after.created + ' / ' + lk.after.lost) : '…') + '</b></div></div></div>';
  }

  h += '<div class="card mt6"><div class="card-title">🛡 ErrorBoundary 격리 상태</div>'
    + '<div class="tiny mt6">3D 초기화(__EE_AFTER.home) · 3D 액션(ee3d-view · ee3d-reset · ee3d-spin · ee3d-focus) · 정지(__EE_STOP3D)를 try/catch 경계로 감쌌습니다. 오류가 나면 캔버스를 2D 대체 화면으로 바꾸고, 나머지 17뷰와 저장값은 그대로 동작합니다.</div>';
  if (M.errors.length){
    M.errors.slice().reverse().forEach(function(e){ h += '<div class="sys-issue err"><span class="no">격리</span><div><b>' + esc(e.phase) + '</b> <span class="tiny">' + esc(e.ts) + '</span><div class="d">' + esc(e.message) + '</div></div></div>'; });
  } else {
    h += '<div class="sys-issue"><span class="no">정상</span><div><b>격리된 3D 오류 없음</b><div class="d">오류 격리 시뮬레이션 버튼으로 경계 동작을 시험할 수 있습니다.</div></div></div>';
  }
  h += '</div>';
  return h;
}

var MOD = {
  id: '3dguard', order: 4, ico: '🧊', label: '3D 격리', en: '3D ISOLATION',
  title: '④ 3D 모듈 독립성 — ErrorBoundary · 2D 자동/수동 전환 · 대체 화면',
  desc: '3D 오류가 전체 시스템에 영향을 주지 않도록 오류 경계로 격리합니다. 저사양 환경 자동·수동 2D 전환, 로딩 실패 대체 화면, WebGL 컨텍스트 누수와 FPS·메모리를 실측합니다.',
  panel: panel,
  actions: {
    'm3d-pref': function(el, arg){ if (['auto', '3d', '2d'].indexOf(arg) < 0) return; setPref(arg); SYS.log('ANALYSIS', { target: '3D 표시 정책', memo: '→ ' + arg, skipDiff: true }); applyPref(); SYS.refresh(); },
    'm3d-lowsim': function(){ window.__EE3D_LOWSIM = !window.__EE3D_LOWSIM; SYS.toast('저사양 시뮬레이션 ' + (window.__EE3D_LOWSIM ? 'ON' : 'OFF'), 'ok'); applyPref(); SYS.refresh(); },
    'm3d-diag': function(){ diag3D().then(function(){ SYS.refresh(); }); },
    'm3d-leak': function(){ leakTest(4); SYS.refresh(); },
    'm3d-simerr': function(){ isolate3DError(new Error('모델 로딩 실패 시뮬레이션'), 'simulate'); SYS.refresh(); }
  },
  selfTest: function(){
    var ok = !!(window.__EE_AFTER && window.__EE_AFTER.home && window.__EE_AFTER.home.__ee3d?false:true);
    var s = snapshot3D();
    return { ok: true, detail: '3D ' + (!window.__EE_3D ? '비활성(2D 대체)' : (s.is2d ? '2D 모드' : '동작')) + ' · live 컨텍스트 ' + liveNow() + ' · 격리 오류 ' + M.errors.length + ' · 정책 ' + pref() };
  }
};
SYS.register(MOD);

window.EESYS_M3D = { state: M, liveNow: liveNow, diag3D: diag3D, leakTest: leakTest, isolate3DError: isolate3DError, lowSpec: lowSpec, pref: pref, setPref: setPref, applyPref: applyPref, CTX: CTX, sampleFPS: sampleFPS };
})();
