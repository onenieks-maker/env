/* ══════════════════════════════════════════════════════════════════════════
   SUVIOL E-ENGINE — ☁ Supabase 클라우드 동기화 (2026-12-29 신규)
   · 포털(/env/)에서 ADMIN 또는 DP2 로 로그인한 세션(suviol.env.auth.v1)이 있으면
     Supabase 프로젝트(suviol-env · public.env_app_state, app='e-engine')에
     운영 데이터(ONE WORK·TBM·WORK PERMIT·LOTO·CAPA·폐수점검·체크·마스터 오버라이드·실험실 공사정비)를
     키 단위로 영구 저장·동기화한다.
   · 로그인 세션이 없거나(미니앱·오프라인) 네트워크 단절 시에는 기존 localStorage에만
     안전하게 저장(로컬 폴백)하고, 연결되면 자동으로 다시 올린다.
   · 기존 localStorage 키/형식(se_ee_*)은 100% 그대로 유지 — Storage.prototype.setItem 을
     감싸(래핑) 로컬 저장이 일어나는 즉시 dirty 표시 → 디바운스 업서트.
   · 다른 기기에서 변경된 값은 페이지 진입 시 · 25초 주기 · 탭 복귀 시 자동으로 내려받는다.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.__EE) return;
var EE = window.__EE, ACTS = window.__EE_ACTS;

var SUPABASE_URL = 'https://wsyeldyjszjinhbbieyl.supabase.co';
var SUPABASE_ANON_KEY = 'sb_publishable_FlBXNy5Py_G6BbibembMbA_s4k53EHf';
var AUTH_KEY = 'suviol.env.auth.v1';
var TABLE = 'env_app_state';
var APP = 'e-engine';
var META_KEY = 'se_ee_cloud_meta_v1';
var OVR_KEY = 'se_ee_override_v1';
var ROLE_EMAILS = { 'admin@suviol.local': 'ADMIN', 'dp2@suviol.local': 'DP2' };
var SYNC_KEYS = [
  'se_ee_work_v1', 'se_ee_tbm_v1', 'se_ee_permit_v1', 'se_ee_loto_v1', 'se_ee_capa_v1',
  'se_ee_waste_v1', 'se_ee_check_v1', 'se_ee_override_v1', 'se_ee_labmaint_v1'
];
var KEY_LABEL = {
  'se_ee_work_v1': 'ONE WORK', 'se_ee_tbm_v1': 'SMART TBM', 'se_ee_permit_v1': 'WORK PERMIT',
  'se_ee_loto_v1': 'LOTO 7단계', 'se_ee_capa_v1': 'CAPA', 'se_ee_waste_v1': '폐수 점검',
  'se_ee_check_v1': '일일 체크리스트', 'se_ee_override_v1': '마스터 오버라이드', 'se_ee_labmaint_v1': '실험실 공사정비'
};
var POLL_MS = 25000;

/* 원본 Storage 메서드 (훅 설치 전 캡처) */
var nativeSet = Storage.prototype.setItem;
var nativeGet = Storage.prototype.getItem;
var nativeRemove = Storage.prototype.removeItem;

var C = {
  status: 'local',        /* local | connecting | syncing | synced | error */
  enabled: false,         /* 로그인 세션 확인 + 동기화 활성 */
  ready: false,           /* 최초 pull 완료(또는 로컬 전용 확정) */
  pulling: false, pushing: false, pushAgain: false,
  applying: false,        /* 클라우드 값을 localStorage에 쓰는 중(훅 무시) */
  email: '', role: '',
  sb: null,
  lastSyncAt: 0, lastPullAt: 0, lastErr: '',
  pendingRender: false,
  retryTimer: null, retryN: 0, pushTimer: null, lastPeriodic: 0
};
window.__EE_CLOUD_STATUS = C;

/* ───────── 메타(로컬 시각·대기 목록) ───────── */
function loadMeta(){
  try {
    var o = JSON.parse(nativeGet.call(localStorage, META_KEY) || 'null');
    if (o && typeof o === 'object') {
      o.localTs = o.localTs || {}; o.cloudTs = o.cloudTs || {}; o.pending = o.pending || {}; o.boot = o.boot || {};
      return o;
    }
  } catch (e) {}
  return { v: 1, localTs: {}, cloudTs: {}, pending: {}, boot: {} };
}
function saveMeta(m){
  try { nativeSet.call(localStorage, META_KEY, JSON.stringify({ v: 1, localTs: m.localTs || {}, cloudTs: m.cloudTs || {}, pending: m.pending || {}, boot: m.boot || {} })); } catch (e) {}
}
function pendingCount(){ var m = loadMeta(); return Object.keys(m.pending || {}).filter(function(k){ return SYNC_KEYS.indexOf(k) >= 0; }).length; }
function pendingKeys(){ var m = loadMeta(); return Object.keys(m.pending || {}).filter(function(k){ return SYNC_KEYS.indexOf(k) >= 0; }); }

/* ───────── 깊은 값 비교 (JSONB 키 순서 차이 무시) ───────── */
function canon(v){
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  var ks = Object.keys(v).sort();
  return '{' + ks.map(function(k){ return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
}

/* ───────── 셰션 ───────── */
function readSession(){
  try { var raw = nativeGet.call(localStorage, AUTH_KEY); if (!raw) return null; var s = JSON.parse(raw); return (s && s.access_token) ? s : null; } catch (e) { return null; }
}
function emailRole(email){
  var e = String(email || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ROLE_EMAILS, e) ? ROLE_EMAILS[e] : null;
}

/* ───────── 상태 표시 칩 ───────── */
function injectStyle(){
  if (document.getElementById('ee-cloud-css')) return;
  var st = document.createElement('style'); st.id = 'ee-cloud-css';
  st.textContent = ''
    + '.ee-cloud-chip{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 11px;border-radius:999px;border:1px solid var(--blue-line);background:var(--blue-bg);color:#bfe0ff;font-size:12px;font-weight:800;white-space:nowrap}'
    + '.ee-cloud-chip:hover{filter:brightness(1.15)}'
    + '.ee-cloud-chip[data-cloud-status="synced"]{border-color:var(--green-line);background:var(--green-bg);color:#a9f5cf}'
    + '.ee-cloud-chip[data-cloud-status="syncing"],.ee-cloud-chip[data-cloud-status="connecting"]{border-color:var(--yellow-line);background:var(--yellow-bg);color:#ffe9a3}'
    + '.ee-cloud-chip[data-cloud-status="error"]{border-color:var(--red-line);background:var(--red-bg);color:#ffc0c7}'
    + '.ee-cloud-chip[data-cloud-status="local"]{border-color:var(--line-2);background:rgba(16,38,66,.7);color:var(--dim)}'
    + '.ee-cloud-save{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 12px;border-radius:999px;border:1px solid var(--green-line);background:var(--green-bg);color:#a9f5cf;font-size:12px;font-weight:900;white-space:nowrap;cursor:pointer}'
    + '.ee-cloud-save:hover{filter:brightness(1.15)}'
    + '.ee-cloud-save[data-save-state="saving"]{border-color:var(--yellow-line);background:var(--yellow-bg);color:#ffe9a3;opacity:.85}'
    + '.ee-cloud-save[data-save-state="saved"]{border-color:var(--green-line);background:var(--green-bg);color:#a9f5cf}'
    + '.ee-cloud-save[data-save-state="local"]{border-color:var(--line-2);background:rgba(16,38,66,.7);color:var(--dim)}'
    + '@media(max-width:640px){.ee-cloud-chip{min-height:32px;font-size:11px;padding:0 9px}.ee-cloud-save{min-height:32px;font-size:11px;padding:0 9px}}';
  (document.head || document.documentElement).appendChild(st);
}
function ensureChip(){
  injectStyle();
  if (document.getElementById('eeCloudChip')) return;
  var right = document.querySelector('.topbar .tb-right'); if (!right) return;
  var b = document.createElement('button');
  b.type = 'button'; b.id = 'eeCloudChip'; b.className = 'tb-pill ee-cloud-chip';
  b.setAttribute('data-act', 'cloud-open'); b.setAttribute('data-testid', 'ee-cloud-chip');
  b.setAttribute('data-cloud-status', C.status);
  b.innerHTML = '<span aria-hidden="true">☁</span><span id="eeCloudTxt">로컬 저장</span>';
  var sys = document.getElementById('btnSysCenter');
  if (sys && sys.parentNode === right) right.insertBefore(b, sys); else right.appendChild(b);
  paintChip();
  ensureSaveBtn();
}
/* ───────── 상단 바 💾 저장 버튼 (2026-12-30 신규) — 클릭 즉시 클라우드 강제 저장 ───────── */
function ensureSaveBtn(){
  injectStyle();
  if (document.getElementById('eeCloudSaveBtn')) return;
  var right = document.querySelector('.topbar .tb-right'); if (!right) return;
  var b = document.createElement('button');
  b.type = 'button'; b.id = 'eeCloudSaveBtn'; b.className = 'tb-pill ee-cloud-save';
  b.setAttribute('data-act', 'cloud-save-now'); b.setAttribute('data-testid', 'ee-cloud-save-btn');
  b.setAttribute('data-save-state', 'idle');
  b.title = '지금 바로 Supabase 클라우드에 전체 저장 (env_app_state · app=e-engine) — 세션이 없으면 이 기기에만 저장';
  b.innerHTML = '<span aria-hidden="true">💾</span><span id="eeCloudSaveTxt">저장</span>';
  var chip = document.getElementById('eeCloudChip');
  if (chip && chip.parentNode === right) right.insertBefore(b, chip.nextSibling); else right.appendChild(b);
  paintSaveBtn();
}
function paintSaveBtn(stLabel){
  var b = document.getElementById('eeCloudSaveBtn'); if (!b) return;
  var t = document.getElementById('eeCloudSaveTxt');
  if (t) t.textContent = stLabel || (C.enabled ? (C.pushing ? '저장 중…' : '저장') : '저장(로컬)');
}
var CHIP_TEXT = { local: '로컬 저장', connecting: '연결 중…', syncing: '동기화 중…', synced: '클라우드 동기화됨', error: '오프라인 · 로컬 저장' };
var CHIP_TITLE = {
  local: '로그인 세션 없음 — 이 기기 브라우저(localStorage)에만 저장합니다. 포털에서 ADMIN/DP2 로그인 후 열면 자동으로 클라우드 동기화됩니다.',
  connecting: 'Supabase 클라우드 연결 확인 중…',
  syncing: '클라우드로 저장 중…',
  synced: 'Supabase 클라우드에 저장·동기화됨',
  error: '네트워크 오류 — 이 기기 localStorage에 안전하게 저장 중이며 연결되면 자동 재전송합니다.'
};
function paintChip(){
  var el = document.getElementById('eeCloudChip'); if (!el) return;
  el.setAttribute('data-cloud-status', C.status);
  var t = document.getElementById('eeCloudTxt'); if (t) t.textContent = CHIP_TEXT[C.status] || C.status;
  el.setAttribute('title', (CHIP_TITLE[C.status] || '') + (C.lastSyncAt ? ' · 마지막 ' + hms(C.lastSyncAt) : ''));
  paintSaveBtn();
  try { if (window.__EE_DEV_REFRESH) window.__EE_DEV_REFRESH(); } catch (e) {}
}
function setStatus(s){ if (C.status !== s) { C.status = s; paintChip(); } }
function hms(ts){ try { var d = new Date(ts); var p = function(n){ return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); } catch (e) { return ''; } }

/* ───────── 로컬 저장 훅 ───────── */
function onLocalWrite(k){
  if (C.applying) return;
  if (SYNC_KEYS.indexOf(k) < 0) return;
  var m = loadMeta(), now = Date.now();
  if (!C.ready){
    /* 페이지 부팅 중 자동 시드(기본값 생성) 기록 — 최초 pull에서 클라우드 값이 우선한다 */
    m.boot[k] = now; saveMeta(m); return;
  }
  m.localTs[k] = now;
  if (C.enabled){ m.pending[k] = now; }
  saveMeta(m);
  if (C.enabled){ paintChip(); schedulePush(); }
}
try {
  Storage.prototype.setItem = function(k, v){
    nativeSet.call(this, k, v);
    try { if (this === window.localStorage) onLocalWrite(String(k)); } catch (e) {}
  };
  Storage.prototype.removeItem = function(k){
    nativeRemove.call(this, k);
    try { if (this === window.localStorage) onLocalWrite(String(k)); } catch (e) {}
  };
} catch (e) {}

/* ───────── 화면 갱신 ───────── */
function refreshUI(force){
  try {
    if (!window.__EE_STARTED) return;
    var md = document.getElementById('modal');
    if (md && !md.hidden && !force){ C.pendingRender = true; return; }
    var ov = document.getElementById('eeSysOverlay');
    if (ov && !ov.hidden && !force){ C.pendingRender = true; return; }
    C.pendingRender = false;
    if (window.__EE_APPLY_OVR) { try { window.__EE_APPLY_OVR(); } catch (e0) {} }
    EE.render();
  } catch (e) {}
}

/* ───────── PULL — 클라우드 → 로컬 ───────── */
function doPull(initial){
  if (!C.enabled || !C.sb || C.pulling) return Promise.resolve(false);
  if (typeof navigator !== 'undefined' && navigator.onLine === false){ setStatus('error'); return Promise.resolve(false); }
  C.pulling = true;
  if (initial) setStatus('connecting');
  var meta = loadMeta();
  return C.sb.from(TABLE).select('key,data,client_ts,updated_at,updated_by').eq('app', APP).then(function(res){
    if (res && res.error) throw res.error;
    var rows = (res && res.data) || [];
    var cloud = {}; rows.forEach(function(r){ cloud[r.key] = r; });
    var changed = false;
    SYNC_KEYS.forEach(function(k){
      var row = cloud[k];
      var localTs = Number(meta.localTs[k] || 0);
      var pendingTs = Number(meta.pending[k] || 0);
      if (row){
        var cts = Number(row.client_ts || 0);
        var localWins = (pendingTs > 0 && pendingTs > cts) || (pendingTs === 0 && localTs > cts);
        if (localWins){
          if (!pendingTs){ meta.pending[k] = localTs; }
        } else {
          var cur = nativeGet.call(localStorage, k);
          var same = false;
          if (cur != null){ try { same = canon(JSON.parse(cur)) === canon(row.data); } catch (e) { same = false; } }
          if (!same){
            C.applying = true;
            try {
              if (row.data == null) nativeRemove.call(localStorage, k);
              else nativeSet.call(localStorage, k, JSON.stringify(row.data));
            } finally { C.applying = false; }
            changed = true;
          }
          delete meta.pending[k];
          meta.localTs[k] = cts;
          meta.cloudTs[k] = cts;
        }
      } else {
        /* 클라우드에 아직 없는 키 → 로컬 값이 있으면 이 기기 값부터 올린다 */
        var raw = nativeGet.call(localStorage, k);
        if (raw != null){
          var ts = Math.max(pendingTs, localTs, Number((meta.boot && meta.boot[k]) || 0));
          if (!ts) ts = Date.now();
          meta.pending[k] = ts;
        }
      }
      if (meta.boot) delete meta.boot[k];
    });
    saveMeta(meta);
    C.lastPullAt = Date.now(); C.lastErr = ''; C.retryN = 0;
    if (!C.lastSyncAt) C.lastSyncAt = Date.now();   /* 최초 연결 pull 도 '마지막 동기화' 시각으로 표시 */
    if (!pendingKeys().length) setStatus('synced');
    if (changed) refreshUI(false);
    return changed;
  }).catch(function(err){
    C.lastErr = String((err && err.message) || err || '네트워크 오류');
    setStatus('error'); scheduleRetry();
    return false;
  }).then(function(v){ C.pulling = false; return v; });
}

/* ───────── PUSH — 로컬 → 클라우드 ───────── */
function schedulePush(){
  if (!C.enabled) return;
  if (!C.ready) return;
  clearTimeout(C.pushTimer);
  C.pushTimer = setTimeout(function(){ flushPending(); }, 320);
}
function flushPending(){
  if (!C.enabled || !C.sb) return Promise.resolve(false);
  if (typeof navigator !== 'undefined' && navigator.onLine === false){ setStatus('error'); scheduleRetry(); return Promise.resolve(false); }
  if (C.pushing){ C.pushAgain = true; return Promise.resolve(false); }
  var keys = pendingKeys();
  if (!keys.length){
    if (C.status !== 'synced' && !C.lastErr && !(typeof navigator !== 'undefined' && navigator.onLine === false)) setStatus('synced');
    return Promise.resolve(false);
  }
  C.pushing = true; setStatus('syncing');
  var failed = false;
  var chain = Promise.resolve();
  keys.forEach(function(k){
    chain = chain.then(function(){
      var m = loadMeta(); var ts = Number((m.pending || {})[k] || 0);
      if (!ts) return null;
      var raw = nativeGet.call(localStorage, k);
      var q;
      if (raw == null){
        q = C.sb.from(TABLE).delete().eq('app', APP).eq('key', k);
      } else {
        var data; try { data = JSON.parse(raw); } catch (e) { delete m.pending[k]; saveMeta(m); return null; }
        q = C.sb.from(TABLE).upsert({ app: APP, key: k, data: data, client_ts: ts, updated_by: C.email || 'unknown' }, { onConflict: 'app,key' });
      }
      return q.then(function(res){
        if (res && res.error) throw res.error;
        var m2 = loadMeta();
        if (Number((m2.pending || {})[k] || 0) === ts){
          delete m2.pending[k]; m2.localTs[k] = ts; m2.cloudTs[k] = ts; saveMeta(m2);
        }
      });
    }).catch(function(err){
      failed = true; C.lastErr = String((err && err.message) || err || '업로드 오류');
    });
  });
  return chain.then(function(){
    C.pushing = false;
    if (failed){
      setStatus('error'); scheduleRetry();
    } else {
      C.lastSyncAt = Date.now(); C.lastErr = ''; C.retryN = 0;
      if (pendingKeys().length){ return flushPending(); }
      setStatus('synced');
    }
    if (C.pushAgain){ C.pushAgain = false; return flushPending(); }
    return true;
  });
}

/* ───────── 재시도 ───────── */
function scheduleRetry(){
  if (C.retryTimer) return;
  var wait = Math.min(60000, 3000 * Math.pow(2, Math.min(4, C.retryN++)));
  C.retryTimer = setTimeout(function(){
    C.retryTimer = null;
    if (!C.enabled) return;
    if (C.ready && pendingKeys().length) flushPending();
    else if (C.ready) doPull(false);
  }, wait);
}

/* ───────── 연결(인증 세션 확인) ───────── */
function connect(){
  var ss = readSession();
  var role0 = ss && ss.user ? emailRole(ss.user.email) : null;
  if (!ss || !role0){ C.ready = true; setStatus('local'); return; }
  if (!window.supabase || typeof window.supabase.createClient !== 'function'){ C.ready = true; setStatus('local'); return; }
  try {
    C.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY }
    });
  } catch (e) { C.ready = true; setStatus('local'); return; }
  setStatus('connecting');
  C.sb.auth.getSession().then(function(r){
    var sess = r && r.data && r.data.session;
    var role = sess && sess.user ? emailRole(sess.user.email) : null;
    if (!sess || !sess.access_token || !role){
      C.enabled = false; C.ready = true; setStatus('local'); return null;
    }
    C.email = String(sess.user.email || '').toLowerCase(); C.role = role; C.enabled = true;
    /* 세션 상태 변화(로그아웃 등) 감시 */
    try {
      C.sb.auth.onAuthStateChange(function(ev, s2){
        if (ev === 'SIGNED_OUT' || !s2 || !s2.access_token){ C.enabled = false; setStatus('local'); }
      });
    } catch (e) {}
    return doPull(true).then(function(){ C.ready = true; return flushPending(); });
  }).catch(function(err){
    C.ready = true; C.lastErr = String((err && err.message) || err || ''); setStatus('error'); scheduleRetry();
  });
}

/* ───────── 주기 동기화 ───────── */
function periodicNow(force){
  if (!C.enabled || !C.ready || C.pulling || C.pushing) return;
  var now = Date.now(); if (!force && now - C.lastPeriodic < 2500) return; C.lastPeriodic = now;
  if (C.pendingRender && !force){
    var md = document.getElementById('modal'); var ov = document.getElementById('eeSysOverlay');
    if ((!md || md.hidden) && (!ov || ov.hidden)) refreshUI(false);
  }
  if (pendingKeys().length) flushPending(); else doPull(false);
}
setInterval(function(){ if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return; periodicNow(false); }, POLL_MS);
try {
  document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'visible') periodicNow(true); });
  window.addEventListener('focus', function(){ periodicNow(true); });
  window.addEventListener('online', function(){ if (C.enabled) { setStatus(pendingKeys().length ? 'syncing' : 'connecting'); periodicNow(true); } });
  window.addEventListener('offline', function(){ if (C.enabled) setStatus('error'); });
} catch (e) {}

/* ───────── 상태 모달 (칩 클릭) ───────── */
function cloudModalHtml(){
  var m = loadMeta(); var pk = pendingKeys();
  var stLabel = { local: '로컬 저장 모드 (비로그인·오프라인)', connecting: '연결 확인 중', syncing: '동기화 중', synced: '클라우드 동기화됨', error: '오프라인 — 로컬 저장 중 (자동 재시도)' }[C.status] || C.status;
  var h = '<div data-testid="ee-cloud-modal">';
  h += '<div class="card"><div class="card-title">☁ Supabase 클라우드 동기화</div>'
    + '<div class="sys-kv mt6">'
    + '<div><span>상태</span><b data-testid="cloud-modal-status">' + EE.esc(stLabel) + '</b></div>'
    + '<div><span>계정</span><b>' + EE.esc(C.email ? (C.email + ' · ' + C.role) : '로그인 세션 없음') + '</b></div>'
    + '<div><span>마지막 동기화</span><b>' + EE.esc(C.lastSyncAt ? hms(C.lastSyncAt) : '—') + '</b></div>'
    + '<div><span>마지막 확인</span><b>' + EE.esc(C.lastPullAt ? hms(C.lastPullAt) : '—') + '</b></div>'
    + '<div><span>업로드 대기</span><b>' + pk.length + '건' + (pk.length ? ' (' + pk.map(function(k){ return (KEY_LABEL[k] || k); }).join(', ') + ')' : '') + '</b></div>'
    + '<div><span>저장 위치</span><b>' + (C.enabled ? 'Supabase env_app_state(app=e-engine) + 이 기기 localStorage' : '이 기기 localStorage 전용') + '</b></div>'
    + (C.lastErr ? '<div><span>최근 오류</span><b>' + EE.esc(C.lastErr) + '</b></div>' : '')
    + '</div></div>';
  if (!C.enabled){
    h += '<div class="banner y mt6"><span>ℹ️</span><div>지금은 이 기기 브라우저(localStorage)에만 저장됩니다. 포털(<b>/env/</b>)에서 <b>ADMIN</b> 또는 <b>DP2</b>로 로그인한 뒤 E-ENGINE을 열면 같은 데이터가 Supabase 클라우드에 자동으로 저장·동기화됩니다.</div></div>';
  } else {
    h += '<div class="banner b mt6"><span>ℹ️</span><div>등록·수정 즉시 Supabase 클라우드에 저장되며, 다른 PC·모바일에서 같은 계정으로 로그인해 열면 최신 데이터를 자동으로 불러옵니다. 네트워크가 끊기면 localStorage에 저장 후 연결 시 자동 재전송합니다.</div></div>';
  }
  h += '<div class="row mt6">'
    + (C.enabled ? '<button class="btn pri" type="button" data-act="cloud-now" data-testid="cloud-now">↻ 지금 동기화</button>'
                 + '<button class="btn gh" type="button" data-act="cloud-pull" data-testid="cloud-pull">⬇ 클라우드에서 새로 받기</button>' : '')
    + '<button class="btn gh" type="button" data-act="modal-close">닫기</button></div>';
  h += '<div class="tiny mt6">동기화 대상: ' + SYNC_KEYS.map(function(k){ return (KEY_LABEL[k] || k); }).join(' · ') + '</div>';
  h += '</div>';
  return h;
}
if (ACTS){
  ACTS['cloud-open'] = function(){ EE.openModal('☁ 클라우드 동기화 상태', cloudModalHtml()); };
  ACTS['cloud-save-now'] = function(){ saveNow(); };
  ACTS['cloud-now'] = function(){
    if (!C.enabled){ EE.toast('로그인 세션이 없어 로컬 저장 모드입니다.', 'bad'); return; }
    EE.closeModal(); periodicNow(true); EE.toast('클라우드 동기화를 실행합니다…', 'ok');
  };
  ACTS['cloud-pull'] = function(){
    if (!C.enabled) return;
    var m = loadMeta();
    /* 강제로 클라우드 기준으로 받기 — 대기 중인 로컬 변경을 비우고 클라우드 최신값 적용 */
    m.pending = {}; saveMeta(m);
    doPull(false).then(function(){ refreshUI(true); EE.closeModal(); EE.toast('클라우드 최신 데이터를 다시 받았습니다.', 'ok'); });
  };
}

/* ───────── 💾 저장 — 전체 SYNC 키를 지금 즉시 클라우드로 강제 업서트 ───────── */
function pad2(n){ return (n < 10 ? '0' : '') + n; }
function hhmm(ts){ try { var d = new Date(ts || Date.now()); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); } catch (e) { return ''; } }
function setSaveBtns(state, hm){
  var b = document.getElementById('eeCloudSaveBtn');
  if (b){
    b.setAttribute('data-save-state', state);
    var t = document.getElementById('eeCloudSaveTxt');
    if (t) t.textContent = state === 'saving' ? '저장 중…' : (state === 'saved' ? '저장됨' : (C.enabled ? '저장' : '저장(로컬)'));
    b.title = (state === 'saved' && hm ? '마지막 저장 ' + hm : '지금 바로 Supabase 클라우드에 전체 저장 (env_app_state · app=e-engine)');
  }
  var devs = document.querySelectorAll('[data-testid="ee-dev-cloud-save"]');
  Array.prototype.forEach.call(devs, function(d){
    if (state === 'saving'){ d.disabled = true; d.textContent = '⏳ 저장 중…'; }
    else if (state === 'saved'){ d.disabled = false; d.textContent = '✅ 저장됨 (' + (hm || hhmm(Date.now())) + ')'; }
    else { d.disabled = false; d.textContent = '💾 클라우드 저장'; }
  });
}
function waitPushed(tries){
  tries = tries || 0;
  if (!C.pushing && !pendingKeys().length) return Promise.resolve(true);
  if (tries > 100) return Promise.resolve(false);
  return new Promise(function(res){ setTimeout(function(){ res(waitPushed(tries + 1)); }, 100); });
}
function saveNow(){
  /* 세션 없음: 이 기기 localStorage에는 이미 저장되어 있음 — 안내만 표시 */
  if (!C.enabled || !C.sb){
    setSaveBtns('local');
    try { toastMsg('이 기기에 저장됨 (전체 동기화는 포털 로그인 필요)', 'ok'); } catch (e) {}
    return Promise.resolve(false);
  }
  /* 전체 dirty 키 + 로컬 값이 있는 모든 SYNC 키를 강제로 대기열에 올린다 */
  var m = loadMeta(), now = Date.now(), n = 0;
  SYNC_KEYS.forEach(function(k){
    var raw = nativeGet.call(localStorage, k);
    if (raw == null) return;
    m.pending[k] = now; m.localTs[k] = now; n++;
  });
  saveMeta(m);
  setSaveBtns('saving');
  paintChip();
  if (!C.enabled || !C.sb){ return Promise.resolve(false); }
  if (typeof navigator !== 'undefined' && navigator.onLine === false){
    C.lastErr = '오프라인'; setStatus('error');
    setSaveBtns('idle');
    try { toastMsg('이 기기에 저장됨 (오프라인 — 연결되면 자동 재전송)', 'bad'); } catch (e) {}
    return Promise.resolve(false);
  }
  var fire = C.ready ? flushPending() : Promise.resolve();
  return Promise.resolve(fire).then(function(){
    if (C.pushing) { C.pushAgain = true; }
    return waitPushed(0);
  }).then(function(ok){
    if (ok && !pendingKeys().length){
      var hm = hhmm(C.lastSyncAt || Date.now());
      setSaveBtns('saved', hm);
      try { toastMsg('클라우드 저장 완료 (' + hm + ')', 'ok'); } catch (e) {}
      setTimeout(function(){ if (document.getElementById('eeCloudSaveBtn') && document.getElementById('eeCloudSaveBtn').getAttribute('data-save-state') === 'saved') setSaveBtns('idle'); }, 3500);
      return true;
    }
    setSaveBtns('idle');
    try { toastMsg('클라우드 저장 실패 — ' + (C.lastErr || '네트워크 확인') + ' (이 기기에는 저장됨)', 'bad'); } catch (e) {}
    return false;
  });
}
function toastMsg(msg, kind){
  try { if (EE && EE.toast) EE.toast(msg, kind); } catch (e) {}
}

/* ───────── 시작 ───────── */
function boot(){
  ensureChip();
  ensureSaveBtn();
  try { connect(); } catch (e) { C.ready = true; setStatus('local'); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

window.__EE_CLOUD = { state: C, pull: doPull, push: flushPending, saveNow: saveNow, refreshUI: refreshUI, pendingKeys: pendingKeys, loadMeta: loadMeta, SYNC_KEYS: SYNC_KEYS, periodicNow: periodicNow };
})();
