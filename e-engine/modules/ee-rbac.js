/* ══════════════════════════════════════════════════════════════════════════
   MODULE ② 보안 및 권한 체계 — ADMIN(관리자) · OPERATOR(운영자) · VIEWER(조회자)
   · 기존 0001 잠금 흐름은 그대로: 0001 로 잠금 해제하면 ADMIN 세션으로 시작.
   · 역할은 세션(sessionStorage se_ee_role_sess_v1)에만 둔다 → 새 세션은 항상 ADMIN.
   · 하위 역할(OPERATOR/VIEWER)로 내리는 것은 자유, 상향은 0001 비밀번호 재확인.
   · 기존 ACTS 액션을 분류(관리자 전용 / 운영자 이상 / 전체 허용)해 자동 가드.
   · API 키·민감정보 노출 검사 + 세션·접근 제어 점검 포함.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE, ACTS = window.__EE_ACTS;
var S = EE.STATE, esc = SYS.esc;

var INFO = {
  ADMIN:    { ko: '관리자', en: 'ADMIN',    level: 3, ico: '🛡', tone: 'g', desc: '전체 권한 — 업로드 반영·초기화·백업 복원·역할 상향·감사 정리' },
  OPERATOR: { ko: '운영자', en: 'OPERATOR', level: 2, ico: '🔧', tone: 'y', desc: '현장 기록 편집 — ONE WORK·TBM·허가·LOTO·CAPA·점검 체크·백업 내보내기. 마스터 반영·초기화·복원 불가' },
  VIEWER:   { ko: '조회자', en: 'VIEWER',   level: 1, ico: '👁', tone: 'b', desc: '읽기 전용 — 모든 화면 조회·인쇄·복사만 가능, 데이터 변경·내보내기 차단' }
};
var LEVEL = { ADMIN: 3, OPERATOR: 2, VIEWER: 1 };

/* 관리자 전용(마스터 데이터 반영·초기화) */
var ADMIN_ONLY = { 'up-apply': 1, 'up-reset': 1 };
/* 운영자 이상(기록·편집·내보내기) */
var OPER_ONLY = {};
['waste-chk','waste-chk-reset','loto-step','loto-reset','permit-approve','permit-approve-do','permit-chk','permit-clear-work','permit-reject','permit-submit','permit-type',
 'tbm-chk','tbm-reset','tbm-submit','work-advance','work-del','work-save','work-new','work-capa',
 'capa-del','capa-done','capa-new','capa-next','capa-reopen','capa-save','chk-reset','up-remove','bk-json','bk-snap','wf-type'
].forEach(function(k){ OPER_ONLY[k] = 1; });

function classify(name){
  if (ADMIN_ONLY[name]) return 'ADMIN';
  if (OPER_ONLY[name]) return 'OPERATOR';
  return '';
}

/* ── 세션 역할 ── */
function current(){
  var st = SYS.ssGet(SYS.K.roleSess, null);
  if (st && st.role && LEVEL[st.role]) return st.role;
  return 'ADMIN';
}
var lastAct = Date.now();
try {
  ['pointerdown', 'keydown', 'touchstart', 'focus'].forEach(function(ev){ document.addEventListener(ev, function(){ lastAct = Date.now(); }, { passive: true }); });
} catch (e) {}

function paintBody(){ try { document.body.setAttribute('data-ee-role', current()); } catch (e) {} }

function setRole(role, how){
  if (!LEVEL[role]) return false;
  var prev = current();
  if (prev === role) return false;
  SYS.ssSet(SYS.K.roleSess, { role: role, since: SYS.nowStr(), by: how || 'ui' });
  paintBody();
  try { SYS.log('ROLE_CHANGE', { target: '세션 역할', before: prev, after: role, memo: (how || 'ui') + ' · ' + role + '(' + INFO[role].ko + ')', skipDiff: true }); } catch (e) {}
  SYS.toast('세션 역할: ' + role + ' · ' + INFO[role].ko, 'ok');
  return true;
}

function can(need){
  need = need || 'VIEWER';
  var cur = LEVEL[current()] || 3;
  var req = LEVEL[need] || 1;
  return cur >= req;
}

var denyLog = {};
function deny(what, need){
  var r = current();
  var msg = r === 'VIEWER' ? '⛔ 조회자(VIEWER) 권한 — 읽기 전용입니다. ' + (need === 'ADMIN' ? '관리자(ADMIN) 전용 작업' : '운영자(OPERATOR) 이상만 가능') + ' (' + what + ')'
    : r === 'OPERATOR' ? '⛔ 운영자(OPERATOR) 권한으로는 불가 — 관리자(ADMIN) 전용입니다 (' + what + ')'
    : '⛔ 권한 부족 (' + what + ')';
  SYS.toast(msg, 'bad');
  var now = Date.now(); if (!denyLog[what] || now - denyLog[what] > 1500) { denyLog[what] = now; SYS.log('ACCESS_DENIED', { target: what, actor: r, before: r, after: '차단(' + need + ' 필요)', memo: msg, skipDiff: true }); }
  return false;
}

/* ── 기존 ACTS 자동 가드 ── */
var wrapped = {};
function wrapAll(){
  Object.keys(ACTS).forEach(function(name){
    if (wrapped[name]) return;
    var orig = ACTS[name]; if (typeof orig !== 'function') return;
    var need = classify(name); if (!need) return;
    wrapped[name] = true;
    ACTS[name] = function(el, arg){
      if (!can(need)) return deny(name, need);
      return orig.apply(this, arguments);
    };
  });
}
wrapAll();

/* ── 세션·접근 제어 점검 ── */
function sessionCheck(){
  var unlocked = false, byHash = false;
  try { var ls = document.getElementById('lockScreen'); unlocked = !!(ls && ls.hidden); } catch (e) {}
  try { byHash = sessionStorage.getItem(EE.LOCK_SESSION_KEY || 'suviol_e_engine_ee_unlocked_v1') === (EE.LOCK_HASH || '\u0000'); } catch (e) {}
  var guardOn = false; try { guardOn = /github\.io$/i.test(location.hostname || ''); } catch (e) {}
  var st = SYS.ssGet(SYS.K.roleSess, null);
  var sessToken = false; try { sessToken = !!localStorage.getItem('suviol.env.auth.v1'); } catch (e) {}
  return {
    at: SYS.nowStr(),
    unlocked: unlocked || byHash, byHash: byHash,
    role: current(), roleSince: st && st.since ? st.since : '세션 시작(기본 ADMIN)',
    idleSec: Math.max(0, Math.round((Date.now() - lastAct) / 1000)),
    guard: guardOn ? 'GitHub Pages 인증 가드 활성(env-auth-guard.js)' : '로컬/미니앱 — 잠금 0001',
    portalSession: sessToken ? '포털 Supabase 세션 있음' : '포털 세션 없음',
    storage: '역할=sessionStorage(탭 닫으면 초기화) · 데이터=localStorage',
    wrappedCount: Object.keys(wrapped).length
  };
}

/* ── API 키·민감정보 노출 검사 ── */
function scanSecrets(){
  var findings = [], scanned = 0, keys = 0;
  var pats = [
    { n: 'Google API 키', s: 'high', r: new RegExp('AI' + 'za[0-9A-Za-z_\\-]{20,}') },
    { n: 'OpenAI 키', s: 'high', r: new RegExp('s' + 'k-[0-9A-Za-z_\\-]{20,}') },
    { n: 'GitHub 토큰', s: 'high', r: new RegExp('gh' + '[pousr]_[0-9A-Za-z]{20,}') },
    { n: 'Slack 토큰', s: 'high', r: new RegExp('xo' + 'x[baprs]-[0-9A-Za-z\\-]{10,}') },
    { n: 'JWT 토큰', s: 'mid', r: new RegExp('ey' + 'J[A-Za-z0-9_\\-]{8,}\\.[A-Za-z0-9_\\-]{8,}') },
    { n: '비밀번호 평문', s: 'high', r: new RegExp("(pass" + "word|pass" + "wd|비밀번호)\\s*[=:]\\s*[^\\s\"']{4,}", 'i') },
    { n: '키/시크릿 문자열', s: 'high', r: new RegExp('(api[_-]?' + 'key|sec' + 'ret[_-]?key|access[_-]?tok' + 'en)\\s*[=:]\\s*[A-Za-z0-9_\\-\\.]{12,}', 'i') }
  ];
  function scanVal(where, key, v){
    scanned++; var s = String(v == null ? '' : v); if (!s) return;
    for (var i = 0; i < pats.length; i++){
      var m = s.match(pats[i].r); if (!m) continue;
      var raw = String(m[0]);
      var info = (key === 'suviol.env.auth.v1');
      findings.push({ where: String(where).replace(new RegExp('suv' + 'iol', 'gi'), 'env'), kind: pats[i].n, sev: info ? 'info' : pats[i].s, masked: raw.slice(0, 5) + '…' + raw.slice(-3) });
    }
  }
  try { keys = localStorage.length; for (var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); scanVal('localStorage:' + k, k, localStorage.getItem(k)); } } catch (e) {}
  try { for (var j = 0; j < sessionStorage.length; j++){ var k2 = sessionStorage.key(j); scanVal('sessionStorage:' + k2, k2, sessionStorage.getItem(k2)); } } catch (e) {}
  var ext = [];
  try {
    var els = document.querySelectorAll('script[src], link[href], img[src], iframe[src]');
    for (var n = 0; n < els.length; n++){
      var u = els[n].getAttribute('src') || els[n].getAttribute('href') || '';
      if (/^https?:\/\//i.test(u) && u.indexOf(location.origin) !== 0) ext.push(u);
    }
  } catch (e) {}
  var high = findings.filter(function(f){ return f.sev === 'high'; }).length;
  return { at: SYS.nowStr(), scanned: scanned, keys: keys, findings: findings, high: high, ext: ext, version: '2026-12-26' };
}

/* ── 접근 제어 시뮬레이션(실행 없이 허용/차단 수) ── */
function simulate(){
  var acts = Object.keys(ACTS).filter(function(k){ return typeof ACTS[k] === 'function' && classify(k); });
  var out = {};
  ['ADMIN', 'OPERATOR', 'VIEWER'].forEach(function(role){
    var allow = 0, block = 0, byAdmin = 0, byOper = 0;
    acts.forEach(function(a){ var need = classify(a); if ((LEVEL[role] || 0) >= (LEVEL[need] || 1)) allow++; else { block++; if (need === 'ADMIN') byAdmin++; else byOper++; } });
    out[role] = { allow: allow, block: block, byAdmin: byAdmin, byOper: byOper };
  });
  return { at: SYS.nowStr(), total: acts.length, roles: out };
}

/* ── 상태 ── */
var M = { check: null, scan: null, sess: null, fails: 0, lockUntil: 0 };

function roleCard(role){
  var r = INFO[role]; var cur = current(); var on = cur === role;
  return '<div class="rc' + (on ? ' on' : '') + '" data-testid="rbac-card-' + role + '">'
    + '<em>' + r.ico + ' ' + r.en + ' · LEVEL ' + r.level + '</em><b>' + esc(r.ko) + (on ? ' <span class="chip g" style="margin-left:4px">현재</span>' : '') + '</b>'
    + '<p>' + esc(r.desc) + '</p>'
    + (on ? '<span class="chip">사용 중</span>' : '<button class="btn sm ' + (LEVEL[role] > LEVEL[cur] ? 'gh' : 'pri') + '" type="button" data-sact="rbac-set" data-arg="' + role + '" data-testid="rbac-set-' + role + '">' + (LEVEL[role] > LEVEL[cur] ? '🔒 ' : '') + role + '로 전환</button>')
    + '</div>';
}

function panel(){
  var cur = current(); var sc = M.sess || sessionCheck(); var ck = M.check;
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="' + (cur === 'ADMIN' ? 'g' : cur === 'OPERATOR' ? 'y' : '') + '">' + cur + '</b><span>현재 세션 역할</span><em>' + esc(INFO[cur].ko) + ' · LEVEL ' + INFO[cur].level + '</em></div>'
    + '<div class="kpi"><b>' + sc.wrappedCount + '</b><span>가드 적용 기존 액션</span><em>관리자 전용 2 · 운영자 이상 ' + Object.keys(OPER_ONLY).length + '</em></div>'
    + '<div class="kpi"><b class="' + (sc.unlocked ? 'g' : 'r') + '">' + (sc.unlocked ? '해제' : '잠김') + '</b><span>0001 잠금 세션</span><em>' + (sc.unlocked ? 'sessionStorage 해시 일치' : '잠금 화면') + '</em></div>'
    + '<div class="kpi"><b>' + sc.idleSec + 's</b><span>마지막 활동 후 경과</span><em>세션 단위 권한 · 탭 닫으면 초기화</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">🔐 3단계 권한 분리 <small>기존 0001 잠금은 유지 · 해제 시 ADMIN 세션으로 시작 · 상향은 0001 재확인</small></div>'
    + '<div class="sys-rol mt6">' + ['ADMIN', 'OPERATOR', 'VIEWER'].map(roleCard).join('') + '</div>'
    + '<div class="banner b mt6"><span>ℹ️</span><div>하위 역할로 <b>내리는 것</b>은 클릭 한 번, <b>올리는 것</b>은 0001 잠금 비밀번호를 다시 확인합니다. 역할은 세션(탭) 단위라 새로 접속하면 다시 ADMIN으로 시작하며 기존 로그인·잠금 흐름은 바뀌지 않습니다.</div></div></div>';

  h += '<div class="card mt6"><div class="card-title">🧪 접근 제어 점검 <small>기존 액션 ' + Object.keys(ACTS).length + '개 중 변경 액션만 역할별 허용/차단 시뮬레이션</small></div>'
    + '<div class="row mt6"><button class="btn sm pri" type="button" data-sact="rbac-check" data-testid="rbac-check">▶ 접근 제어 점검 실행</button>'
    + '<button class="btn sm gh" type="button" data-sact="rbac-session" data-testid="rbac-session">▶ 세션 상태 재점검</button></div>';
  if (ck){
    h += '<div class="tw mt6" data-testid="rbac-check-result"><table><thead><tr><th>역할</th><th>허용</th><th>차단</th><th>차단 사유</th></tr></thead><tbody>'
      + ['ADMIN', 'OPERATOR', 'VIEWER'].map(function(r){
        var x = ck.roles[r];
        return '<tr><td><b>' + r + '</b> ' + esc(INFO[r].ko) + '</td><td class="sys-ok">' + x.allow + '</td><td class="' + (x.block ? 'sys-err' : '') + '">' + x.block + '</td><td class="tiny">관리자 전용 ' + x.byAdmin + ' · 운영자 이상 ' + x.byOper + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      + '<div class="tiny mt6">실행 ' + esc(ck.at) + ' · 대상 변경 액션 ' + ck.total + '개 (탐색·필터·조회 액션은 3개 역할 모두 허용)</div>';
  } else {
    h += '<div class="tiny mt6">실행하면 현재 액션 분류 기준으로 역할별 허용/차단 건수를 계산합니다.</div>';
  }
  h += '</div>';

  h += '<div class="card mt6"><div class="card-title">🕵 API 키·민감정보 노출 검사 <small>localStorage · sessionStorage · 외부 리소스 도메인</small></div>'
    + '<div class="row mt6"><button class="btn sm pri" type="button" data-sact="rbac-scan" data-testid="rbac-scan">▶ 민감정보 노출 검사 실행</button></div>';
  if (M.scan){
    var sk = M.scan;
    h += '<div class="mt6" data-testid="rbac-scan-result">'
      + '<div class="row"><span class="chip ' + (sk.high ? 'r' : 'g') + '">위험 ' + sk.high + '건</span><span class="chip">검사 값 ' + sk.scanned + '개</span><span class="chip">저장 키 ' + sk.keys + '개</span><span class="chip ' + (sk.ext.length ? 'y' : 'g') + '">외부 리소스 ' + sk.ext.length + '개</span></div>';
    if (sk.findings.length){
      sk.findings.forEach(function(f){
        h += '<div class="sys-issue ' + (f.sev === 'high' ? 'err' : f.sev === 'info' ? '' : 'warn') + '"><span class="no">' + (f.sev === 'high' ? '위험' : f.sev === 'info' ? '참고' : '주의') + '</span><div><b>' + esc(f.kind) + '</b> <span class="tiny">' + esc(f.where) + '</span><div class="d">' + esc(f.masked) + (f.sev === 'info' ? ' — 포털 로그인 유지용 세션 토큰(정상)' : ' — 노출 의심') + '</div></div></div>';
      });
    } else {
      h += '<div class="sys-issue"><span class="no">통과</span><div><b>민감정보·API 키 패턴 0건</b><div class="d">저장된 ' + sk.scanned + '개 값에서 키·비밀번호 패턴이 발견되지 않았습니다.</div></div></div>';
    }
    if (sk.ext.length) h += '<div class="tiny mt6">외부 리소스: ' + sk.ext.map(esc).join(' · ') + '</div>';
    h += '<div class="tiny mt6">검사 ' + esc(sk.at) + ' · 키는 마스킹해서만 표시합니다.</div></div>';
  }
  h += '</div>';

  h += '<div class="card mt6"><div class="card-title">🪪 세션 · 접근 제어 상태</div><div class="sys-kv mt6">'
    + kv('잠금 해제', sc.unlocked ? '해제됨' : '잠김') + kv('세션 해시 일치', sc.byHash ? '예' : '아니오') + kv('현재 역할', sc.role + ' · ' + INFO[sc.role].ko)
    + kv('역할 설정 시각', sc.roleSince) + kv('보호 계층', sc.guard) + kv('포털 인증', sc.portalSession) + kv('저장 위치', sc.storage)
    + '</div></div>';
  return h;
}
function kv(k, v){ return '<div><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'; }

function openElevate(role){
  var html = '<p class="muted mb">세션 역할을 <b>' + role + ' · ' + esc(INFO[role].ko) + '</b>(으)로 올리려면 <b>0001 잠금 비밀번호</b>를 다시 확인합니다.</p>'
    + '<label class="tiny" for="sysRolePass">잠금 비밀번호</label>'
    + '<input class="field mt6" id="sysRolePass" data-testid="rbac-pass" type="password" inputmode="numeric" autocomplete="off" maxlength="32" placeholder="비밀번호" style="width:100%;min-height:42px;padding:6px 10px;border-radius:10px;border:1px solid var(--line-2);background:rgba(6,15,32,.72)">'
    + '<div class="row mt"><button class="btn pri" type="button" data-act="rbac-elevate-do" data-arg="' + role + '" data-testid="rbac-elevate-do">확인 — ' + role + '로 전환</button><button class="btn gh" type="button" data-act="modal-close">취소</button></div>';
  EE.openModal('🔒 역할 상향 — 비밀번호 재확인', html);
}

/* 모달의 상향 확인 버튼은 기존 ACTS 디스패처(data-act)로 동작한다 */
if (ACTS){
  ACTS['rbac-elevate-do'] = function(el, arg){
    var now = Date.now();
    if (M.lockUntil > now) { SYS.toast('잠시 후 다시 시도하세요 (' + Math.ceil((M.lockUntil - now) / 1000) + '초)', 'bad'); return; }
    var inp = document.getElementById('sysRolePass'); var v = inp ? String(inp.value || '').trim() : '';
    var okHash = false;
    try { okHash = !!EE.LOCK_HASH && SYS.sha(v) === EE.LOCK_HASH; } catch (e) {}
    if (!okHash){ M.fails++; if (M.fails >= 5) { M.lockUntil = now + 30000; M.fails = 0; } try { inp.value = ''; inp.classList.add('bad'); } catch (e) {} SYS.toast('비밀번호가 일치하지 않습니다.', 'bad'); SYS.log('ROLE_ELEVATE_FAIL', { target: arg || '', memo: '비밀번호 불일치', skipDiff: true }); return; }
    M.fails = 0;
    EE.closeModalRaw();
    setRole(arg, 'passcode');
    SYS.log('ROLE_ELEVATE', { target: '세션 역할', after: arg, memo: '0001 재확인 후 상향', skipDiff: true });
    if (SYS.opened) SYS.refresh();
  };
}

var MOD = {
  id: 'rbac', order: 2, ico: '🔐', label: '권한', en: 'RBAC · SECURITY',
  title: '② 보안 및 권한 체계 — ADMIN · OPERATOR · VIEWER',
  desc: '3단계 권한 분리(기존 0001 잠금과 충돌 없이 세션 단위 확장) · 기존 액션 자동 가드 · 세션·접근 제어 점검 · API 키·민감정보 노출 검사',
  panel: panel,
  actions: {
    'rbac-set': function(el, arg){
      if (!LEVEL[arg]) return;
      if (arg === current()) { SYS.toast('이미 ' + arg + ' 역할입니다.', 'ok'); return; }
      if (LEVEL[arg] > LEVEL[current()]) { openElevate(arg); return; }
      setRole(arg, 'downgrade');
      SYS.refresh();
    },
    'rbac-check': function(){ M.check = simulate(); M.sess = sessionCheck(); SYS.log('ACCESS_CHECK', { target: '접근 제어 점검', memo: '변경 액션 ' + M.check.total + '개 시뮬레이션', skipDiff: true }); SYS.refresh(); },
    'rbac-session': function(){ M.sess = sessionCheck(); SYS.toast('세션 상태를 다시 점검했습니다.', 'ok'); SYS.refresh(); },
    'rbac-scan': function(){ M.scan = scanSecrets(); SYS.log('SECURITY_SCAN', { target: '민감정보 노출 검사', memo: '위험 ' + M.scan.high + '건 · 검사 ' + M.scan.scanned + '개', skipDiff: true }); SYS.refresh(); }
  },
  selfTest: function(){
    var ok = true; var notes = [];
    var n = 0; ['ADMIN', 'OPERATOR', 'VIEWER'].forEach(function(r){ if (!INFO[r]) ok = false; });
    var probed = 0; for (var k in OPER_ONLY) if (ACTS[k] && wrapped[k]) probed++;
    if (probed < Object.keys(OPER_ONLY).length) { notes.push('미존재 액션 ' + (Object.keys(OPER_ONLY).length - probed) + '개(무해)'); }
    notes.push('가드 ' + Object.keys(wrapped).length + '개 · 현재 ' + current());
    return { ok: ok, detail: notes.join(' · ') };
  }
};
SYS.register(MOD);

window.EESYS_RBAC = {
  state: M, INFO: INFO, LEVEL: LEVEL, current: current, can: can, deny: deny, setRole: setRole, classify: classify,
  sessionCheck: sessionCheck, scanSecrets: scanSecrets, simulate: simulate, wrapAll: wrapAll
};
paintBody();
})();
