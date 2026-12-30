/* ══════════════════════════════════════════════════════════════════════════
   SUVIOL E-ENGINE — 🔐 개발자 모드 (DEV MODE) · 히든키 (2026-12-29 신규)
   · IWAP · IRP 와 같은 방식: 버전 배지(v2.0 · 상단/하단)를 연속 2회 탭 →
     비밀번호(기본 0001 = 기존 잠금 비밀번호와 동일) 입력 모달 → DEV MODE 활성화.
   · 활성화 시: 상단 [DEV MODE] 배지 + [🔒 잠금] 버튼 표시, '데이터·시스템' 그룹에
     '개발자 편집' 화면이 나타나 마스터 데이터(위험성평가·설비 목록·가스·폐수/자가측정
     주요 수치·마스터 오버라이드 JSON)를 직접 수정·추가·삭제할 수 있다.
   · [🔒 잠금] 클릭 또는 새로고침(세션 종료) 시 즉시 숨겨진다(메모리 상태만 사용).
   · 기존 ee-rbac.js(ADMIN/OPERATOR/VIEWER)는 그대로 유지 — 개발자 모드는 별도 계층이며
     잠그면 숨김 도구만 사라지고 기존 권한·데이터는 변하지 않는다.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.__EE) return;
var EE = window.__EE, D = EE.D, S = EE.STATE, esc = EE.esc, toast = EE.toast, ACTS = window.__EE_ACTS;
var OVR_KEY = 'se_ee_override_v1';

var DEV = {
  on: false, taps: 0, tapAt: 0, fails: 0, lockUntil: 0,
  riskMaj: 'WORK', confirmReset: false,
  draft: { ovrJson: null, riskMaj: null, riskRows: null, riskMeta: null, equip37: null, equipExt: null, gas: null, wqBase: null, wqLast: null, logBase: null }
};
DEV.isOn = function(){ return !!DEV.on; };
window.__EE_DEV = DEV;

function sha(s){ try { return EE.sha256(String(s == null ? '' : s)); } catch (e) { return ''; } }
function isDevPw(v){ return !!v && sha(v) === EE.LOCK_HASH; }
function numv(v, def){ var n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : (def == null ? 0 : def); }

/* ───────── CSS ───────── */
function injectCss(){
  if (document.getElementById('ee-dev-css')) return;
  var st = document.createElement('style'); st.id = 'ee-dev-css';
  st.textContent = ''
    + 'button.ver-badge{background:transparent;cursor:pointer;font:inherit;font-family:var(--mono,ui-monospace,monospace);font-size:11px;font-weight:800;line-height:1;padding:2px 6px}'
    + '.ee-dev-chip[hidden]{display:none !important}'
    + '.ee-dev-chip{display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 5px 0 10px;border-radius:999px;border:1px solid var(--red-line);background:var(--red-bg);color:#ffd5da;font-size:12px;font-weight:800;white-space:nowrap}'
    + '.ee-dev-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:linear-gradient(180deg,#ff6272,#e53945);color:#fff;font-family:var(--mono,monospace);font-size:11px;font-weight:800;letter-spacing:.05em}'
    + '.ee-dev-lock{display:inline-flex;align-items:center;gap:3px;min-height:26px;padding:0 9px;border-radius:999px;border:1px solid var(--red-line);background:rgba(6,15,32,.7);color:#fff;font-size:11.5px;font-weight:800;cursor:pointer}'
    + '.ee-dev-lock:hover{background:rgba(255,74,92,.35)}'
    + '@media(max-width:640px){.ee-dev-chip{min-height:32px;font-size:11px}.ee-dev-lock{min-height:24px;padding:0 7px;font-size:11px}}'
    + '#devView .dev-sec{margin-top:12px}'
    + '#devView .dev-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}'
    + '#devView .dev-grid label{display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--dim);font-weight:700;min-width:0}'
    + '#devView .dev-tbl .field{min-height:32px;padding:4px 7px;font-size:12px;border-radius:8px;width:100%;min-width:70px}'
    + '#devView .dev-tbl textarea.field{min-height:210px;font-family:var(--mono,monospace);font-size:12px;line-height:1.45}'
    + '#devView .dev-tbl table{min-width:720px}'
    + '#devView .dev-tbl eq-ext-table table{min-width:640px}'
    + '#devView .dev-row-del{min-height:30px;padding:0 8px;font-size:11.5px;border-radius:8px;border:1px solid var(--red-line);background:var(--red-bg);color:#ffc0c7;font-weight:800;cursor:pointer}'
    + '@media(max-width:640px){#devView .dev-grid{grid-template-columns:1fr}}';
  (document.head || document.documentElement).appendChild(st);
}

/* ───────── 헤더 DEV MODE 칩 ───────── */
function ensureDevChip(){
  injectCss();
  var chip = document.getElementById('eeDevChip');
  if (!chip){
    var right = document.querySelector('.topbar .tb-right') || document.querySelector('.topbar .tb-in');
    if (!right) return;
    chip = document.createElement('div');
    chip.id = 'eeDevChip'; chip.className = 'ee-dev-chip'; chip.setAttribute('data-testid', 'ee-dev-chip'); chip.hidden = true;
    chip.innerHTML = '<span class="ee-dev-badge">DEV MODE</span>'
      + '<button type="button" class="ee-dev-lock" id="eeDevLockBtn" data-act="dev-lock" data-testid="ee-dev-lock" title="개발자 모드 잠금 — 직접 편집 도구를 다시 숨깁니다" aria-label="개발자 모드 잠금">🔒 잠금</button>';
    var sys = document.getElementById('btnSysCenter');
    if (sys && sys.parentNode === right) right.insertBefore(chip, sys); else right.appendChild(chip);
  }
  chip.hidden = !DEV.on;
}

/* ───────── 버전 배지 탭 → 히든키 ───────── */
function devTap(){
  var now = Date.now();
  if (now - DEV.tapAt > 1400) DEV.taps = 0;
  DEV.taps++; DEV.tapAt = now;
  if (DEV.taps >= 2){
    DEV.taps = 0;
    if (DEV.on){ toast('개발자 모드 — 이미 활성화되어 있습니다.', 'ok'); goDevView(); }
    else openDevLock();
  }
}
document.addEventListener('click', function(e){
  var t = e.target && e.target.closest ? e.target.closest('.ver-badge') : null;
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  devTap();
}, true);

function openDevLock(){
  DEV.pwBuf = '';
  var html = '<div data-testid="ee-dev-lock-modal">'
    + '<div style="text-align:center;font-size:26px" aria-hidden="true">🔒</div>'
    + '<h3 style="text-align:center;margin:2px 0 4px">개발자 모드 잠금 해제</h3>'
    + '<div class="tiny" style="text-align:center">엔지니어·운영자 전용 — 마스터 데이터 직접 편집·진단 도구를 엽니다. 4자리 비밀번호를 입력하세요.</div>'
    + '<input class="field mt6" id="eeDevPw" data-testid="ee-dev-pw" type="password" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="비밀번호 (기본 0001)" aria-label="개발자 모드 비밀번호" style="text-align:center;font-family:var(--mono,monospace);font-size:20px;letter-spacing:.3em">'
    + '<div class="tiny mt6" id="eeDevPwErr" data-testid="ee-dev-pw-err" role="alert" style="color:#ff8a96;min-height:18px;text-align:center"></div>'
    + '<div class="row mt6" style="justify-content:center"><button class="btn pri" type="button" data-act="dev-unlock" data-testid="ee-dev-unlock">🔓 잠금 해제</button>'
    + '<button class="btn gh" type="button" data-act="modal-close">취소</button></div>'
    + '<div class="tiny mt6" style="text-align:center">버전 배지 <span class="ver-badge">v2.0</span> 를 연속 2회 탭해도 열립니다. 기본 비밀번호는 <b>0001</b> 입니다.</div>'
    + '</div>';
  EE.openModal('🔐 개발자 모드 (DEV MODE) 잠금 해제', html);
}
document.addEventListener('keydown', function(e){
  if (e.key !== 'Enter') return;
  var t = e.target; if (!t || t.id !== 'eeDevPw') return;
  e.preventDefault();
  if (ACTS['dev-unlock']) ACTS['dev-unlock'](t, '');
});

function devUnlock(){
  var now = Date.now();
  var errEl = document.getElementById('eeDevPwErr');
  if (DEV.lockUntil > now){
    if (errEl) errEl.textContent = '시도 횟수 초과 — ' + Math.ceil((DEV.lockUntil - now) / 1000) + '초 후 다시 시도하세요.';
    return;
  }
  var inp = document.getElementById('eeDevPw'); var v = inp ? String(inp.value || '').trim() : '';
  if (isDevPw(v)){
    DEV.fails = 0; DEV.on = true;
    /* closeModal() 은 history.back() 을 소비하므로 사용하지 않는다 — 닫고 바로 개발자 화면으로 pushState 치환 */
    try { EE.closeModalRaw(); } catch (e) {}
    activate();
    toast('개발자 모드(DEV MODE)가 활성화되었습니다.', 'ok');
  } else {
    DEV.fails++;
    if (DEV.fails >= 5){ DEV.lockUntil = now + 30000; DEV.fails = 0; if (errEl) errEl.textContent = '5회 실패 — 30초 후 다시 시도하세요.'; }
    else if (errEl) errEl.textContent = '비밀번호가 일치하지 않습니다. (' + DEV.fails + '/5)';
    if (inp){ inp.value = ''; inp.classList.add('bad'); try { inp.focus(); } catch (e) {} }
  }
}

/* ───────── DEV MODE 활성/잠금 ───────── */
var devViewDef = { id: 'dev', label: '개발자 편집', en: 'DEV MODE', ico: '🛠' };
var devGroup = null;
function activate(){
  ensureDevChip();
  if (document.getElementById('eeDevChip')) document.getElementById('eeDevChip').hidden = false;
  /* VIEWS + '데이터·시스템' 그룹 하위 메뉴에 개발자 편집 추가 */
  if (!EE.VIEWS.some(function(v){ return v.id === 'dev'; })) EE.VIEWS.push(devViewDef);
  window.__EE_VIEWS.dev = devView;
  if (EE.NAV_GROUPS){
    devGroup = EE.NAV_GROUPS.filter(function(g){ return g.id === 'data'; })[0] || null;
    if (devGroup && devGroup.views.indexOf('dev') < 0) devGroup.views.push('dev');
  }
  S.navFold = false;
  goDevView();
}
function deactivate(){
  DEV.on = false; DEV.confirmReset = false;
  var chip = document.getElementById('eeDevChip'); if (chip) chip.hidden = true;
  /* EE.VIEWS 는 index.html 내부 VIEWS 와 같은 배열 참조 — 새 배열로 바꾸지 말고 splice 로 제거 */
  for (var i = EE.VIEWS.length - 1; i >= 0; i--) if (EE.VIEWS[i] && EE.VIEWS[i].id === 'dev') EE.VIEWS.splice(i, 1);
  if (devGroup){ for (var j = devGroup.views.length - 1; j >= 0; j--) if (devGroup.views[j] === 'dev') devGroup.views.splice(j, 1); }
  try { delete window.__EE_VIEWS.dev; } catch (e) {}
  if (S.view === 'dev') S.view = 'home';
  EE.render();
  toast('개발자 모드를 잠갔습니다 — 편집 도구를 숨겼습니다.', 'ok');
}
function goDevView(){
  S.view = 'dev'; S.navFold = false;
  try { var md = document.getElementById('modal'); if (md && !md.hidden) EE.closeModalRaw(); } catch (e) {}
  EE.render();
}

/* ───────── 오버라이드 헬퍼 ───────── */
function loadOvr(){ try { var o = JSON.parse(localStorage.getItem(OVR_KEY) || 'null'); if (o && typeof o === 'object' && o.datasets) return o; } catch (e) {} return { v: 1, updatedAt: '', datasets: {} }; }
function clone(v){ try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; } }
function clearDrafts(){ DEV.draft = { ovrJson: null, riskMaj: null, riskRows: null, riskMeta: null, equip37: null, equipExt: null, gas: null, wqBase: null, wqLast: null, logBase: null }; }
function saveOvr(o, msg){
  o.v = o.v || 1; o.datasets = o.datasets || {};
  o.updatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  try { localStorage.setItem(OVR_KEY, JSON.stringify(o)); } catch (e) { toast('저장 공간이 부족합니다.', 'bad'); return false; }
  try { if (window.__EE_APPLY_OVR) window.__EE_APPLY_OVR(); } catch (e) {}
  clearDrafts();
  toast(msg || '저장·적용 완료 — 모든 화면에 즉시 반영', 'ok');
  EE.render();
  return true;
}

/* ══════════════════════════════════════════════════════════════════════════
   DEV VIEW 렌더
   ══════════════════════════════════════════════════════════════════════════ */
function inp(devKey, val, ph, extra){
  return '<input class="field" data-dev="' + esc(devKey) + '" value="' + esc(val == null ? '' : val) + '" placeholder="' + esc(ph || '') + '"' + (extra || '') + '>';
}
function numInp(devKey, val, w){
  return '<input class="field" data-dev="' + esc(devKey) + '" type="number" step="any" value="' + esc(val == null ? '' : val) + '"' + (w ? ' style="min-width:' + w + '"' : '') + '>';
}

function ovrSection(){
  var o = loadOvr();
  var cur = DEV.draft.ovrJson != null ? DEV.draft.ovrJson : JSON.stringify(o, null, 2);
  var dsKeys = Object.keys(o.datasets || {});
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-ovr"><div class="card-title">🧾 마스터 오버라이드 (se_ee_override_v1) <small>JSON 직접 편집 — 업로드 데이터·수동 보정이 여기에 저장됩니다</small></div>';
  h += '<div class="row mt6"><span class="chip ' + (dsKeys.length ? 'y' : '') + '">데이터셋 ' + dsKeys.length + '개' + (dsKeys.length ? ' · ' + esc(dsKeys.join(', ')) : '') + '</span><span class="chip">updatedAt ' + esc(o.updatedAt || '—') + '</span></div>';
  h += '<textarea class="field mt6" id="devOvrJson" data-testid="ee-dev-ovr-json" spellcheck="false" wrap="off" aria-label="마스터 오버라이드 JSON" style="min-height:220px;font-family:var(--mono,monospace);font-size:12px">' + esc(cur) + '</textarea>';
  h += '<div class="tiny mt6" id="devOvrMsg" data-testid="ee-dev-ovr-msg">형식: {"v":1,"datasets":{ ... }} — risk · log · equip · equipList · equipExt · wq · air · ut · gas · chem · work · capa</div>';
  h += '<div class="row mt6"><button class="btn sm pri" type="button" data-act="dev-ovr-save" data-testid="ee-dev-ovr-save">💾 저장 · 적용</button>'
    + '<button class="btn sm gh" type="button" data-act="dev-ovr-check" data-testid="ee-dev-ovr-check">✔ JSON 검증</button>'
    + '<button class="btn sm gh" type="button" data-act="dev-ovr-reset" data-testid="ee-dev-ovr-reset">↩ 오버라이드 전체 초기화</button></div>';
  if (DEV.confirmReset){
    h += '<div class="banner r mt6" data-testid="ee-dev-ovr-reset-confirm"><span>⚠</span><div><b>정말 초기화할까요?</b> — 마스터 오버라이드(업로드 적용값·수동 보정)가 모두 삭제되고 원본 스냅샷으로 돌아갑니다. (ONE WORK·CAPA 등 직접 등록 데이터는 유지)'
      + '<div class="row mt6"><button class="btn sm red" type="button" data-act="dev-ovr-reset-do" data-testid="ee-dev-ovr-reset-do">초기화 실행</button><button class="btn sm gh" type="button" data-act="dev-ovr-reset-cancel">취소</button></div></div></div>';
  }
  h += '</div>';
  return h;
}

/* ── 위험성평가 직접 편집 ── */
function ensureRiskDraft(){
  if (!DEV.draft.riskMaj) DEV.draft.riskMaj = DEV.riskMaj || 'WORK';
  DEV.riskMaj = DEV.draft.riskMaj;
  if (!DEV.draft.riskRows){
    var tm = (D.topByMajor || {})[DEV.riskMaj] || [];
    DEV.draft.riskRows = clone(tm);
  }
}
function riskMetaCur(){
  if (DEV.draft.riskMeta) return DEV.draft.riskMeta;
  var m = D.meta || {}; var gc = m.gradeCounts || [0, 0, 0, 0]; var maj = m.maj || {};
  return {
    hazards: m.hazards, measured: m.measured, avg: m.avg,
    g0: gc[0], g1: gc[1], g2: gc[2], g3: gc[3],
    PROCESS: maj.PROCESS || 0, EQUIPMENT: maj.EQUIPMENT || 0, CHEMICAL: maj.CHEMICAL || 0, ENVIRONMENT: maj.ENVIRONMENT || 0, WORK: maj.WORK || 0
  };
}
function riskSection(){
  ensureRiskDraft();
  var majs = D.majCats || [];
  var rows = DEV.draft.riskRows || [];
  var meta = riskMetaCur();
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-risk"><div class="card-title">⚠ 위험성평가 직접 편집 <small>상위 위험 항목(5대 분류) 추가·수정·삭제 + 총괄 수치</small></div>';
  h += '<div class="row mt6"><label class="tiny" for="devRiskMaj">5대 분류</label><select id="devRiskMaj" class="field" data-testid="ee-dev-risk-maj" style="max-width:220px">'
    + majs.map(function(m){ return '<option value="' + esc(m.id) + '"' + (m.id === DEV.riskMaj ? ' selected' : '') + '>' + esc(m.name) + ' (' + esc(m.id) + ')</option>'; }).join('') + '</select>'
    + '<span class="chip">' + rows.length + '건</span></div>';
  h += '<div class="dev-grid mt6">'
    + ['hazards','measured','avg','g0','g1','g2','g3'].map(function(k){
        var lb = { hazards:'전체 위험성평가 건수', measured:'위험도 산정 건수', avg:'평균 위험도', g0:'등급 낮음', g1:'등급 보통', g2:'등급 높음', g3:'등급 매우 높음' }[k];
        return '<label>' + lb + numInp('riskmeta|' + k, meta[k]) + '</label>';
      }).join('')
    + ['PROCESS','EQUIPMENT','CHEMICAL','ENVIRONMENT','WORK'].map(function(k){
        var mc = majs.filter(function(m){ return m.id === k; })[0] || { name: k };
        return '<label>분류 건수 · ' + esc(mc.name) + ' (' + k + ')' + numInp('riskmeta|' + k, meta[k]) + '</label>';
      }).join('')
    + '</div>';
  h += '<div class="tw dev-tbl mt6"><table><thead><tr><th style="width:90px">번호</th><th style="width:130px">작업명</th><th>유해·위험요인</th><th style="width:100px">사고유형</th><th style="width:80px">위험도</th><th style="width:120px">공정</th><th style="width:56px">삭제</th></tr></thead><tbody>';
  rows.forEach(function(r, i){
    h += '<tr data-testid="ee-dev-risk-row-' + i + '">'
      + '<td>' + inp('risk|' + i + '|no', r.no) + '</td>'
      + '<td>' + inp('risk|' + i + '|task', r.task) + '</td>'
      + '<td>' + inp('risk|' + i + '|hazard', r.hazard) + '</td>'
      + '<td>' + inp('risk|' + i + '|accident', r.accident) + '</td>'
      + '<td>' + numInp('risk|' + i + '|risk', r.risk) + '</td>'
      + '<td>' + inp('risk|' + i + '|proc', r.proc) + '</td>'
      + '<td><button type="button" class="dev-row-del" data-act="dev-risk-del" data-arg="' + i + '" data-testid="ee-dev-risk-del-' + i + '" aria-label="행 삭제">✕</button></td></tr>';
  });
  h += '</tbody></table></div>';
  h += '<div class="row mt6"><button class="btn sm gh" type="button" data-act="dev-risk-add" data-testid="ee-dev-risk-add">＋ 항목 추가</button>'
    + '<button class="btn sm pri" type="button" data-act="dev-risk-save" data-testid="ee-dev-risk-save">💾 위험성평가 저장 · 적용</button></div>';
  h += '</div>';
  return h;
}

/* ── 설비 목록 직접 편집 ── */
function ensureEquipDraft(){
  if (!DEV.draft.equip37) DEV.draft.equip37 = clone(D.equip37 || []);
  if (!DEV.draft.equipExt) DEV.draft.equipExt = clone(D.equipExt74 || []);
}
function equipSection(){
  ensureEquipDraft();
  var a = DEV.draft.equip37 || []; var b = DEV.draft.equipExt || [];
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-equip"><div class="card-title">🏭 설비 목록 직접 편집 <small>회전설비 ' + a.length + '대 · 확장 설비 ' + b.length + '대</small></div>';
  h += '<div class="sec-h mt6"><h2>회전설비 목록 (' + a.length + '대)</h2><span class="line"></span><span class="hint">TAG · 설비명 · 구분 · 공정 · 위치 · 사양</span></div>';
  h += '<div class="tw dev-tbl mt6"><table data-testid="ee-dev-equip-table"><thead><tr><th style="width:90px">TAG</th><th style="width:170px">설비명</th><th style="width:90px">구분</th><th style="width:110px">공정</th><th>위치</th><th style="width:150px">사양</th><th style="width:56px">삭제</th></tr></thead><tbody>';
  a.forEach(function(e, i){
    h += '<tr data-testid="ee-dev-equip-row-' + i + '">'
      + '<td>' + inp('eq|' + i + '|tag', e.tag) + '</td>'
      + '<td>' + inp('eq|' + i + '|name', e.name) + '</td>'
      + '<td>' + inp('eq|' + i + '|cat', e.cat) + '</td>'
      + '<td>' + inp('eq|' + i + '|process', e.process) + '</td>'
      + '<td>' + inp('eq|' + i + '|loc', e.loc) + '</td>'
      + '<td>' + inp('eq|' + i + '|spec', e.spec) + '</td>'
      + '<td><button type="button" class="dev-row-del" data-act="dev-equip-del" data-arg="' + i + '" data-testid="ee-dev-equip-del-' + i + '" aria-label="설비 삭제">✕</button></td></tr>';
  });
  h += '</tbody></table></div>';
  h += '<div class="row mt6"><button class="btn sm gh" type="button" data-act="dev-equip-add" data-testid="ee-dev-equip-add">＋ 회전설비 추가</button>'
    + '<button class="btn sm pri" type="button" data-act="dev-equip-save" data-testid="ee-dev-equip-save">💾 회전설비 저장 · 적용</button></div>';

  h += '<details class="mt6" data-testid="ee-dev-equipext-details"><summary class="tiny" style="cursor:pointer;padding:8px 0"><b>확장 설비 목록 (' + b.length + '대) 펼치기 — 명칭 · 구분 · 용도 · 규격</b></summary>'
    + '<div class="tw dev-tbl mt6"><table data-testid="ee-dev-equipext-table"><thead><tr><th style="width:70px">키</th><th style="width:150px">명칭</th><th style="width:100px">구분</th><th>용도</th><th style="width:150px">규격</th><th style="width:56px">삭제</th></tr></thead><tbody>';
  b.forEach(function(e, i){
    h += '<tr data-testid="ee-dev-equipext-row-' + i + '">'
      + '<td>' + inp('eqx|' + i + '|k', e.k) + '</td>'
      + '<td>' + inp('eqx|' + i + '|n', e.n) + '</td>'
      + '<td>' + inp('eqx|' + i + '|c', e.c) + '</td>'
      + '<td>' + inp('eqx|' + i + '|u', e.u) + '</td>'
      + '<td>' + inp('eqx|' + i + '|std', e.std) + '</td>'
      + '<td><button type="button" class="dev-row-del" data-act="dev-equipext-del" data-arg="' + i + '" data-testid="ee-dev-equipext-del-' + i + '" aria-label="확장 설비 삭제">✕</button></td></tr>';
  });
  h += '</tbody></table></div>'
    + '<div class="row mt6"><button class="btn sm gh" type="button" data-act="dev-equipext-add" data-testid="ee-dev-equipext-add">＋ 확장 설비 추가</button>'
    + '<button class="btn sm pri" type="button" data-act="dev-equipext-save" data-testid="ee-dev-equipext-save">💾 확장 설비 저장 · 적용</button></div></details>';
  h += '</div>';
  return h;
}

/* ── 가스 직접 편집 ── */
function ensureGasDraft(){ if (!DEV.draft.gas) DEV.draft.gas = clone(D.gas || []); }
function gasSection(){
  ensureGasDraft();
  var g = DEV.draft.gas || [];
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-gas"><div class="card-title">🧪 가스 (봄베·캐비닛·감지기) 직접 편집 <small>' + g.length + '개 층</small></div>';
  h += '<div class="tw dev-tbl mt6"><table data-testid="ee-dev-gas-table"><thead><tr><th style="width:80px">동</th><th style="width:64px">층</th><th style="width:76px">봄베 수</th><th style="width:76px">봄베 감지</th><th style="width:76px">캐비닛 수</th><th style="width:76px">캐비닛 감지</th><th style="width:150px">봄베 가스</th><th style="width:56px">삭제</th></tr></thead><tbody>';
  g.forEach(function(r, i){
    h += '<tr data-testid="ee-dev-gas-row-' + i + '">'
      + '<td>' + inp('gas|' + i + '|bldg', r.bldg) + '</td>'
      + '<td>' + inp('gas|' + i + '|floor', r.floor) + '</td>'
      + '<td>' + numInp('gas|' + i + '|cylN', r.cylN) + '</td>'
      + '<td>' + numInp('gas|' + i + '|cylDet', r.cylDet) + '</td>'
      + '<td>' + numInp('gas|' + i + '|cabN', r.cabN) + '</td>'
      + '<td>' + numInp('gas|' + i + '|cabDet', r.cabDet) + '</td>'
      + '<td>' + inp('gas|' + i + '|cylGas', r.cylGas) + '</td>'
      + '<td><button type="button" class="dev-row-del" data-act="dev-gas-del" data-arg="' + i + '" data-testid="ee-dev-gas-del-' + i + '" aria-label="가스 행 삭제">✕</button></td></tr>';
  });
  h += '</tbody></table></div>'
    + '<div class="row mt6"><button class="btn sm gh" type="button" data-act="dev-gas-add" data-testid="ee-dev-gas-add">＋ 행 추가</button>'
    + '<button class="btn sm pri" type="button" data-act="dev-gas-save" data-testid="ee-dev-gas-save">💾 가스 저장 · 적용</button></div>';
  h += '</div>';
  return h;
}

/* ── 폐수 · 자가측정 · 운영일지 주요 수치 ── */
function ensureWqDraft(){
  if (!DEV.draft.wqBase){
    var w = D.wq || {};
    DEV.draft.wqBase = { rows: w.rows || 0, lastDate: w.lastDate || '', limits: clone(w.limits || {}), itemOrder: clone(w.itemOrder || []) };
    DEV.draft.wqLast = clone(w.last || {});
  }
  if (!DEV.draft.logBase){
    var lg = D.log || {};
    DEV.draft.logBase = { records: lg.records || 0, days: lg.days || 0, snapshot: lg.snapshot || '' };
  }
}
function wqSection(){
  ensureWqDraft();
  var wb = DEV.draft.wqBase, wl = DEV.draft.wqLast || {}, lb = DEV.draft.logBase;
  var order = (wb.itemOrder && wb.itemOrder.length) ? wb.itemOrder : Object.keys(wl);
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-wq"><div class="card-title">💧 폐수 · 자가측정 주요 수치 <small>자가측정 최신값 · 누적 건수 · 운영일지 스냅샷</small></div>';
  h += '<div class="dev-grid mt6">'
    + '<label>자가측정 누적 건수 (rows)' + numInp('wqd|rows', wb.rows) + '</label>'
    + '<label>자가측정 최신 일자 (lastDate)' + inp('wqd|lastDate', wb.lastDate, 'YYYY-MM-DD') + '</label>'
    + '</div>';
  h += '<div class="dev-grid mt6">'
    + order.map(function(it){
        var o = wl[it] || {};
        return '<label>자가측정 최신값 · ' + esc(it) + ' (측정일 ' + esc(o.d || '—') + ')' + numInp('wq|' + it + '|v', o.v) + '</label>';
      }).join('')
    + '</div>';
  h += '<div class="row mt6"><button class="btn sm pri" type="button" data-act="dev-wq-save" data-testid="ee-dev-wq-save">💾 자가측정 수치 저장 · 적용</button></div>';

  h += '<div class="sec-h mt6"><h2>운영일지(IWAP) 주요 수치</h2><span class="line"></span><span class="hint">누적 건수 · 일수 · 최신 스냅샷 시각</span></div>';
  h += '<div class="dev-grid mt6">'
    + '<label>운영일지 누적 건수 (records)' + numInp('logd|records', lb.records) + '</label>'
    + '<label>운영일지 일수 (days)' + numInp('logd|days', lb.days) + '</label>'
    + '<label>최신 스냅샷 시각 (snapshot)' + inp('logd|snapshot', lb.snapshot, 'YYYY-MM-DD HH:MM') + '</label>'
    + '</div>';
  h += '<div class="row mt6"><button class="btn sm pri" type="button" data-act="dev-log-save" data-testid="ee-dev-log-save">💾 운영일지 수치 저장 · 적용</button></div>';
  h += '</div>';
  return h;
}

function toolsSection(){
  var h = '<div class="card dev-sec" data-testid="ee-dev-sec-tools"><div class="card-title">🧰 관리자 · 진단 도구 바로 열기</div>'
    + '<div class="row mt6">'
    + '<button class="btn sm" type="button" data-act="sys-open" data-testid="ee-dev-open-sys">🛡 시스템 센터 (7대 모듈)</button>'
    + '<button class="btn sm" type="button" data-act="nav" data-arg="upload" data-testid="ee-dev-open-upload">📤 통합 업로드</button>'
    + '<button class="btn sm" type="button" data-act="nav" data-arg="status" data-testid="ee-dev-open-status">✅ 현황·백업</button>'
    + '<button class="btn sm" type="button" data-act="cloud-open" data-testid="ee-dev-open-cloud">☁ 클라우드 동기화 상태</button>'
    + '<button class="btn sm" type="button" data-act="bk-json" data-testid="ee-dev-backup-json">⬇ JSON 백업 내려받기</button>'
    + '</div>'
    + '<div class="tiny mt6">개발자 모드는 세션 메모리에만 유지됩니다 — <b>🔒 잠금</b>을 누르거나 새로고침하면 직접 편집 화면이 다시 숨겨지고, 기존 ADMIN/OPERATOR/VIEWER 권한 체계(ee-rbac)는 그대로 동작합니다.</div>'
    + '</div>';
  return h;
}

function devView(){
  if (!DEV.on) return '<div class="banner y">개발자 모드가 잠겨 있습니다. 버전 배지(v2.0)를 두 번 탭하세요.</div>';
  var h = '<div id="devView" data-testid="ee-dev-view">';
  h += '<div class="page-h"><div><div class="kicker">SUVIOL E-ENGINE · DEVELOPER MODE · ENGINEER ONLY</div><h1>🛠 개발자 편집 — DEV MODE</h1>'
    + '<div class="sub">마스터 데이터(위험성평가 · 설비 목록 · 가스 · 폐수/자가측정 주요 수치 · 마스터 오버라이드)를 화면에서 <b>직접 수정·추가·삭제</b>합니다. 저장 즉시 로컬(<code>se_ee_override_v1</code>)과 클라우드에 반영되며, <b>🔒 잠금</b>을 누르면 이 화면은 숨겨집니다.</div></div>'
    + '<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">'
    + '<button class="btn pri" type="button" data-act="cloud-save-now" data-testid="ee-dev-cloud-save" title="지금 바로 Supabase 클라우드에 전체 저장 (env_app_state · app=e-engine)">💾 클라우드 저장</button>'
    + '<button class="btn red" type="button" data-act="dev-lock" data-testid="ee-dev-lock-inline">🔒 잠금</button></div></div>';
  h += '<div class="banner r" data-testid="ee-dev-active"><span>🔓</span><div><b>DEV MODE 활성</b> — 직접 편집한 값은 마스터 오버라이드로 저장되어 원본 스냅샷(<code>assets/data.js</code>)은 바뀌지 않습니다. [↩ 오버라이드 전체 초기화]로 언제든 원본으로 되돌릴 수 있습니다.</div></div>';
  h += ovrSection();
  h += riskSection();
  h += equipSection();
  h += gasSection();
  h += wqSection();
  h += toolsSection();
  h += '</div>';
  return h;
}
window.__EE_VIEWS.dev = devView;

/* ══════════════════════════════════════════════════════════════════════════
   DOM 수집 헬퍼
   ══════════════════════════════════════════════════════════════════════════ */
function collectPrefixed(prefix){
  var map = {};
  var els = document.querySelectorAll('[data-dev^="' + prefix + '|"]');
  Array.prototype.forEach.call(els, function(el){
    var p = el.getAttribute('data-dev').split('|');
    var i = p[1], f = p[2];
    if (!map[i]) map[i] = {};
    map[i][f] = el.value;
  });
  return map;
}
function collectOne(prefix){
  var out = {};
  var els = document.querySelectorAll('[data-dev^="' + prefix + '|"]');
  Array.prototype.forEach.call(els, function(el){ out[el.getAttribute('data-dev').split('|')[1]] = el.value; });
  return out;
}

/* ── 위험성평가 ── */
function syncRiskDraft(){
  ensureRiskDraft();
  var m = collectPrefixed('risk');
  Object.keys(m).forEach(function(i){
    var row = DEV.draft.riskRows[Number(i)]; if (!row) return;
    Object.keys(m[i]).forEach(function(f){
      if (f === 'risk') row.risk = numv(m[i][f], 0);
      else row[f] = m[i][f];
    });
  });
  var mm = collectOne('riskmeta');
  if (Object.keys(mm).length) DEV.draft.riskMeta = mm;
}
function saveRisk(){
  syncRiskDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  var ds = ovr.datasets.risk = ovr.datasets.risk || {};
  var tm = clone(D.topByMajor || {});
  tm[DEV.draft.riskMaj] = DEV.draft.riskRows || [];
  ds.topByMajor = tm;
  var mm = DEV.draft.riskMeta || {};
  if (mm.hazards != null) ds.hazards = numv(mm.hazards, 2663);
  if (mm.measured != null) ds.measured = numv(mm.measured, 0);
  if (mm.avg != null) ds.avg = numv(mm.avg, 0);
  ds.gradeCounts = [numv(mm.g0, 0), numv(mm.g1, 0), numv(mm.g2, 0), numv(mm.g3, 0)];
  ds.maj = { PROCESS: numv(mm.PROCESS, 0), EQUIPMENT: numv(mm.EQUIPMENT, 0), CHEMICAL: numv(mm.CHEMICAL, 0), ENVIRONMENT: numv(mm.ENVIRONMENT, 0), WORK: numv(mm.WORK, 0) };
  saveOvr(ovr, '위험성평가 ' + (tm[DEV.draft.riskMaj] || []).length + '건 저장·적용 완료');
}

/* ── 설비 ── */
function syncEquipDraft(){
  ensureEquipDraft();
  var m = collectPrefixed('eq');
  Object.keys(m).forEach(function(i){
    var row = DEV.draft.equip37[Number(i)]; if (!row) return;
    Object.keys(m[i]).forEach(function(f){ row[f] = m[i][f]; });
  });
}
function saveEquip(){
  syncEquipDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  ovr.datasets.equipList = DEV.draft.equip37 || [];
  saveOvr(ovr, '회전설비 ' + ovr.datasets.equipList.length + '대 저장·적용 완료');
}
function syncEquipExtDraft(){
  ensureEquipDraft();
  var m = collectPrefixed('eqx');
  Object.keys(m).forEach(function(i){
    var row = DEV.draft.equipExt[Number(i)]; if (!row) return;
    Object.keys(m[i]).forEach(function(f){ row[f] = m[i][f]; });
  });
}
function saveEquipExt(){
  syncEquipExtDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  ovr.datasets.equipExt = DEV.draft.equipExt || [];
  saveOvr(ovr, '확장 설비 ' + ovr.datasets.equipExt.length + '대 저장·적용 완료');
}

/* ── 가스 ── */
function syncGasDraft(){
  ensureGasDraft();
  var m = collectPrefixed('gas');
  Object.keys(m).forEach(function(i){
    var row = DEV.draft.gas[Number(i)]; if (!row) return;
    Object.keys(m[i]).forEach(function(f){
      if (f === 'cylN' || f === 'cylDet' || f === 'cabN' || f === 'cabDet') row[f] = numv(m[i][f], 0);
      else row[f] = m[i][f];
    });
  });
}
function saveGas(){
  syncGasDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  ovr.datasets.gas = DEV.draft.gas || [];
  saveOvr(ovr, '가스 ' + ovr.datasets.gas.length + '개 층 저장·적용 완료');
}

/* ── 자가측정 / 운영일지 ── */
function syncWqDraft(){
  ensureWqDraft();
  var d = collectOne('wqd');
  if (d.rows != null) DEV.draft.wqBase.rows = numv(d.rows, 0);
  if (d.lastDate != null) DEV.draft.wqBase.lastDate = d.lastDate;
  var m = collectPrefixed('wq');
  Object.keys(m).forEach(function(it){
    if (!DEV.draft.wqLast[it]) DEV.draft.wqLast[it] = {};
    if (m[it].v != null) DEV.draft.wqLast[it].v = numv(m[it].v, 0);
  });
  var l = collectOne('logd');
  if (l.records != null) DEV.draft.logBase.records = numv(l.records, 0);
  if (l.days != null) DEV.draft.logBase.days = numv(l.days, 0);
  if (l.snapshot != null) DEV.draft.logBase.snapshot = l.snapshot;
}
function saveWq(){
  syncWqDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  ovr.datasets.wq = Object.assign({}, ovr.datasets.wq || {}, { rows: DEV.draft.wqBase.rows, lastDate: DEV.draft.wqBase.lastDate, last: DEV.draft.wqLast, limits: DEV.draft.wqBase.limits });
  saveOvr(ovr, '자가측정 주요 수치 저장·적용 완료');
}
function saveLog(){
  syncWqDraft();
  var ovr = loadOvr(); ovr.datasets = ovr.datasets || {};
  ovr.datasets.log = Object.assign({}, ovr.datasets.log || {}, { records: DEV.draft.logBase.records, days: DEV.draft.logBase.days, snapshot: DEV.draft.logBase.snapshot });
  saveOvr(ovr, '운영일지 주요 수치 저장·적용 완료');
}

/* ══════════════════════════════════════════════════════════════════════════
   ACTIONS
   ══════════════════════════════════════════════════════════════════════════ */
function needDev(){ if (!DEV.on){ toast('개발자 모드(DEV MODE)에서만 사용할 수 있습니다.', 'bad'); return false; } return true; }

ACTS['dev-unlock'] = function(){ devUnlock(); };
ACTS['dev-lock'] = function(){ deactivate(); };

ACTS['dev-ovr-check'] = function(){
  var ta = document.getElementById('devOvrJson'); var msg = document.getElementById('devOvrMsg');
  try {
    var o = JSON.parse(ta ? ta.value : '');
    if (!o || typeof o !== 'object' || Array.isArray(o) || !o.datasets || typeof o.datasets !== 'object') throw new Error('datasets 객체가 필요합니다');
    if (msg){ msg.textContent = '✅ JSON 정상 — 데이터셋: ' + (Object.keys(o.datasets).join(', ') || '없음'); msg.style.color = '#7ff0bd'; }
    toast('JSON 형식이 정상입니다.', 'ok');
  } catch (e) {
    if (msg){ msg.textContent = '❌ JSON 오류: ' + (e && e.message || e); msg.style.color = '#ff8a96'; }
    toast('JSON 오류: ' + (e && e.message || e), 'bad');
  }
};
ACTS['dev-ovr-save'] = function(){
  if (!needDev()) return;
  var ta = document.getElementById('devOvrJson'); var msg = document.getElementById('devOvrMsg');
  var o;
  try { o = JSON.parse(ta ? ta.value : ''); } catch (e) { toast('JSON 구문 오류: ' + (e && e.message || e), 'bad'); if (msg){ msg.textContent = '❌ JSON 구문 오류: ' + (e && e.message || e); msg.style.color = '#ff8a96'; } return; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || !o.datasets || typeof o.datasets !== 'object'){ toast('형식 오류 — {"v":1,"datasets":{...}} 형식이어야 합니다.', 'bad'); if (msg){ msg.textContent = '❌ datasets 객체가 필요합니다.'; msg.style.color = '#ff8a96'; } return; }
  saveOvr(o, '마스터 오버라이드 JSON 저장·적용 완료');
};
ACTS['dev-ovr-reset'] = function(){ DEV.confirmReset = true; EE.render(); };
ACTS['dev-ovr-reset-cancel'] = function(){ DEV.confirmReset = false; EE.render(); };
ACTS['dev-ovr-reset-do'] = function(){
  if (!needDev()) return;
  try { localStorage.removeItem(OVR_KEY); } catch (e) {}
  try { if (window.__EE_APPLY_OVR) window.__EE_APPLY_OVR(); } catch (e) {}
  DEV.confirmReset = false; clearDrafts();
  toast('마스터 오버라이드를 초기화했습니다 — 원본 스냅샷으로 복원', 'ok');
  EE.render();
};

ACTS['dev-risk-add'] = function(){
  if (!needDev()) return;
  syncRiskDraft();
  DEV.draft.riskRows.push({ no: 'RA-NEW-' + (DEV.draft.riskRows.length + 1), task: '', hazard: '', accident: '', risk: 0, proc: '', ms: [] });
  EE.render();
};
ACTS['dev-risk-del'] = function(el, arg){
  if (!needDev()) return;
  syncRiskDraft();
  var i = Number(arg);
  if (DEV.draft.riskRows[i]) DEV.draft.riskRows.splice(i, 1);
  EE.render();
};
ACTS['dev-risk-save'] = function(){ if (!needDev()) return; saveRisk(); };

ACTS['dev-equip-add'] = function(){
  if (!needDev()) return;
  syncEquipDraft();
  DEV.draft.equip37.push({ tag: 'NEW-' + (DEV.draft.equip37.length + 1), name: '', cat: '', process: '', loc: '', spec: '' });
  EE.render();
};
ACTS['dev-equip-del'] = function(el, arg){
  if (!needDev()) return;
  syncEquipDraft();
  var i = Number(arg);
  if (DEV.draft.equip37[i]) DEV.draft.equip37.splice(i, 1);
  EE.render();
};
ACTS['dev-equip-save'] = function(){ if (!needDev()) return; saveEquip(); };

ACTS['dev-equipext-add'] = function(){
  if (!needDev()) return;
  syncEquipExtDraft();
  DEV.draft.equipExt.push({ k: 'NEW-' + (DEV.draft.equipExt.length + 1), n: '', c: '', u: '', std: '' });
  EE.render();
};
ACTS['dev-equipext-del'] = function(el, arg){
  if (!needDev()) return;
  syncEquipExtDraft();
  var i = Number(arg);
  if (DEV.draft.equipExt[i]) DEV.draft.equipExt.splice(i, 1);
  EE.render();
};
ACTS['dev-equipext-save'] = function(){ if (!needDev()) return; saveEquipExt(); };

ACTS['dev-gas-add'] = function(){
  if (!needDev()) return;
  syncGasDraft();
  DEV.draft.gas.push({ bldg: '', floor: '', cylN: 0, cylDet: 0, cylGas: '', cabN: 0, cabDet: 0, cabDetNote: '', cabGas: '' });
  EE.render();
};
ACTS['dev-gas-del'] = function(el, arg){
  if (!needDev()) return;
  syncGasDraft();
  var i = Number(arg);
  if (DEV.draft.gas[i]) DEV.draft.gas.splice(i, 1);
  EE.render();
};
ACTS['dev-gas-save'] = function(){ if (!needDev()) return; saveGas(); };

ACTS['dev-wq-save'] = function(){ if (!needDev()) return; saveWq(); };
ACTS['dev-log-save'] = function(){ if (!needDev()) return; saveLog(); };

/* 입력 중인 오버라이드 JSON 초안 유지 */
document.addEventListener('input', function(e){
  var t = e.target;
  if (t && t.id === 'devOvrJson') DEV.draft.ovrJson = t.value;
});
document.addEventListener('change', function(e){
  var t = e.target;
  if (t && t.id === 'devRiskMaj'){
    if (DEV.on){
      try { syncRiskDraft(); } catch (e0) {}
      DEV.draft.riskMaj = t.value; DEV.draft.riskRows = null;
      EE.render();
    }
  }
});

function bootDev(){
  injectCss(); ensureDevChip();
  /* 하단 버전 배지가 없으면 푸터에 추가 */
  try {
    if (!document.getElementById('env-eengine-ver-foot')){
      var foot = document.querySelector('#app footer.foot');
      if (foot){
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'ver-badge'; b.id = 'env-eengine-ver-foot';
        b.setAttribute('title', 'SUVIOL E-ENGINE v2.0 · 버전 배지 두 번 탭 — 개발자 모드');
        b.style.cssText = 'cursor:pointer;margin-left:6px;background:transparent';
        b.textContent = 'v2.0';
        foot.appendChild(b);
      }
    }
  } catch (e) {}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootDev); else bootDev();

window.__EE_DEV_API = { tap: devTap, unlock: devUnlock, lock: deactivate, view: devView, isOn: function(){ return DEV.on; } };
})();
