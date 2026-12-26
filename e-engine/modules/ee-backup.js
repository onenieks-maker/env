/* ══════════════════════════════════════════════════════════════════════════
   MODULE ⑤ 백업 및 복구 — 전체 백업·복원 · JSON/CSV 내보내기 · 브라우저 재접속 보존 검증
   · localStorage 의 모든 se_ee_* 저장값을 SHA-256 체크섬과 함께 JSON 한 파일로.
   · 복원: 체크섬 검증 → 미리보기(변경 목록) → 관리자 확인 → 복원 전 자동 백업 다운로드 → 적용.
   · 재접속/브라우저 초기화 보존 타임스탬프(se_ee_persist_v1)로 실제 보존 여부 검증.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE, ACTS = window.__EE_ACTS;
var esc = SYS.esc;

var PREFIX = 'se_ee_';
var LABEL = {
  'se_ee_work_v1': 'ONE WORK', 'se_ee_tbm_v1': 'SMART TBM', 'se_ee_permit_v1': 'WORK PERMIT', 'se_ee_loto_v1': 'LOTO',
  'se_ee_capa_v1': 'CAPA', 'se_ee_override_v1': '업로드 오버라이드', 'se_ee_check_v1': '현황 점검 체크', 'se_ee_waste_v1': '지정폐기물 점검',
  'se_ee_audit_v1': '감사 로그', 'se_ee_perf_v1': '성능 기록', 'se_ee_diag_v1': '진단 기록', 'se_ee_persist_v1': '보존 스탬프', 'se_ee_3d_pref_v1': '3D 표시 정책', 'se_ee_bgm_v1': 'BGM'
};

function allKeys(){
  var out = [];
  try { for (var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0) out.push(k); } } catch (e) {}
  out.sort();
  return out;
}
function lbl(k){ return LABEL[k] || k.replace('se_ee_', ''); }
function sizeOf(s){ try { return new Blob([s]).size; } catch (e) { return String(s == null ? '' : s).length; } }

function collectAll(){
  var keys = {}, checks = {}, meta = [];
  allKeys().forEach(function(k){
    var v = null; try { v = localStorage.getItem(k); } catch (e) {}
    if (v == null) return;
    keys[k] = v; checks[k] = SYS.sha(v);
    meta.push({ key: k, label: lbl(k), bytes: sizeOf(v), sha: checks[k] });
  });
  return { keys: keys, checks: checks, meta: meta };
}

function fullBackup(){
  var c = collectAll();
  return {
    app: 'SUVIOL E-ENGINE', kind: 'full-backup', v: 2, exportedAt: SYS.nowStr(), stamp: SYS.stamp(),
    site: (EE.D && EE.D.meta && EE.D.meta.site) || '마곡 DP2', role: SYS.role(),
    summary: { keyCount: c.meta.length, totalBytes: c.meta.reduce(function(a, x){ return a + x.bytes; }, 0), keys: c.meta },
    checksums: c.checks, keys: c.keys
  };
}

function validateBackup(obj){
  if (!obj || typeof obj !== 'object') return { ok: false, err: 'JSON 객체가 아닙니다.' };
  if (!obj.keys || typeof obj.keys !== 'object') return { ok: false, err: 'E-ENGINE 전체 백업 형식(keys)이 아닙니다.' };
  var keyList = Object.keys(obj.keys).filter(function(k){ return k.indexOf(PREFIX) === 0; });
  if (!keyList.length) return { ok: false, err: '복원할 se_ee_* 키가 없습니다.' };
  var rows = [], bad = 0;
  keyList.forEach(function(k){
    var v = String(obj.keys[k]); var sha = SYS.sha(v);
    var rec = obj.checksums && obj.checksums[k];
    var cur = null; try { cur = localStorage.getItem(k); } catch (e) {}
    var status = rec ? (rec === sha ? 'checksum-ok' : 'checksum-fail') : 'no-checksum';
    if (status === 'checksum-fail') bad++;
    var curSha = cur == null ? '' : SYS.sha(cur);
    rows.push({ key: k, label: lbl(k), bytes: sizeOf(v), curBytes: cur == null ? -1 : sizeOf(cur), sha: sha, status: status, same: curSha === sha, isNew: cur == null });
  });
  return { ok: bad === 0, err: bad ? ('체크섬 불일치 ' + bad + '개 — 손상된 백업입니다.') : '', rows: rows, keyList: keyList };
}

/* ── 보존 스탬프: 재접속·브라우저 초기화 후에도 localStorage 데이터가 남았는지 검증 ── */
var pinfo = SYS.lsGet(SYS.K.persist, null);
var hadStamp = !!(pinfo && pinfo.loads);
var unlockedAtLoad = false;
try { unlockedAtLoad = sessionStorage.getItem(EE.LOCK_SESSION_KEY || 'suviol_e_engine_ee_unlocked_v1') === (EE.LOCK_HASH || '\u0000'); } catch (e) {}
pinfo = (pinfo && typeof pinfo === 'object') ? pinfo : { createdAt: '' };
pinfo.loads = (Number(pinfo.loads) || 0) + 1;
pinfo.lastLoadAt = SYS.nowStr();
if (!pinfo.createdAt) pinfo.createdAt = pinfo.lastLoadAt;
if (hadStamp && !unlockedAtLoad){ pinfo.survivedReset = (Number(pinfo.survivedReset) || 0) + 1; pinfo.lastSurvivedAt = pinfo.lastLoadAt; }
SYS.lsSet(SYS.K.persist, pinfo);

/* ── CSV ── */
function csvCell(v){ var s = String(v == null ? '' : v); return /[",\n]/.test(s) ? ('"' + s.replace(/"/g, '""') + '"') : s; }
function toCsv(rows){
  if (!Array.isArray(rows)) rows = (rows && typeof rows === 'object') ? [rows] : (rows == null ? [] : [rows]);
  var keys = [];
  rows.forEach(function(r){ if (r && typeof r === 'object' && !Array.isArray(r)) Object.keys(r).forEach(function(k){ if (keys.indexOf(k) < 0) keys.push(k); }); });
  var lines = [];
  if (keys.length){
    lines.push(keys.map(csvCell).join(','));
    rows.forEach(function(r){
      if (r && typeof r === 'object') lines.push(keys.map(function(k){ var v = r[k]; return csvCell(v != null && typeof v === 'object' ? JSON.stringify(v) : v); }).join(','));
      else lines.push(csvCell(r));
    });
  } else {
    lines.push('value');
    rows.forEach(function(r){ lines.push(csvCell(r && typeof r === 'object' ? JSON.stringify(r) : r)); });
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

var CSV_TYPES = [
  { id: 'work', label: 'ONE WORK 목록' }, { id: 'capa', label: 'CAPA 목록' }, { id: 'tbm', label: 'SMART TBM' }, { id: 'permit', label: 'WORK PERMIT' },
  { id: 'ovr:risk', label: '업로드 · 위험성평가 변환' }, { id: 'ovr:log', label: '업로드 · 운영일지 변환' }, { id: 'ovr:equip', label: '업로드 · 설비이력 변환' }, { id: 'ovr:wq', label: '업로드 · 자가측정 변환' },
  { id: 'ovr:gas', label: '업로드 · 가스' }, { id: 'ovr:chem', label: '업로드 · 약품탱크' }, { id: 'ovr:air', label: '업로드 · 대기방지시설' }, { id: 'ovr:ut', label: '업로드 · UT 일지' },
  { id: 'audit', label: '감사 로그' }
];
function csvData(id){
  if (id === 'work') return EE.data.myWorks();
  if (id === 'capa') return EE.data.capaList();
  if (id === 'tbm') return EE.lget(EE.LS.tbm, []);
  if (id === 'permit') return EE.lget(EE.LS.permit, []);
  if (id === 'audit') return (window.EESYS_AUDIT ? window.EESYS_AUDIT.load() : []).map(function(e){ return { 시각: e.ts, 역할: e.actor, 동작: e.action, 분류: e.cat, 대상: e.label, 요약: e.summary }; });
  if (id.indexOf('ovr:') === 0){
    var t = id.slice(4); var o = SYS.lsGet('se_ee_override_v1', null); var ds = o && o.datasets ? o.datasets[t] : null;
    if (ds == null) return [];
    if (Array.isArray(ds)) return ds;
    var out = []; Object.keys(ds).forEach(function(k){ var v = ds[k]; out.push({ 항목: k, 값: (v != null && typeof v === 'object') ? JSON.stringify(v) : v }); }); return out;
  }
  return [];
}

var M = { persistInfo: true, pending: null, result: null, quota: null, lastRestore: null };

function persistModel(){
  var keys = allKeys(); var bytes = 0, detail = [];
  keys.forEach(function(k){ var v = null; try { v = localStorage.getItem(k); } catch (e) {} bytes += sizeOf(v || ''); detail.push({ key: k, label: lbl(k), bytes: sizeOf(v || ''), sha: SYS.sha(v || '').slice(0, 12) }); });
  var p = SYS.lsGet(SYS.K.persist, {}) || {};
  var sessKeys = []; try { for (var i = 0; i < sessionStorage.length; i++){ var sk = sessionStorage.key(i); if (sk && sk.indexOf('se_ee_') === 0 || sk === 'suviol_e_engine_ee_unlocked_v1') sessKeys.push(sk); } } catch (e) {}
  return { keys: keys, bytes: bytes, detail: detail, pinfo: p, sessKeys: sessKeys, reloads: Math.max(0, (Number(p.loads) || 1) - 1), survived: Number(p.survivedReset) || 0 };
}

function panel(){
  var pm = persistModel();
  var lastBk = SYS.lsGet(SYS.K.backupMeta, null);
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b>' + pm.keys.length + '</b><span>백업 대상 저장 키 (se_ee_*)</span><em>localStorage</em></div>'
    + '<div class="kpi"><b>' + SYS.bytes(pm.bytes) + '</b><span>현재 저장 용량</span><em>키당 평균 ' + (pm.keys.length ? SYS.bytes(Math.round(pm.bytes / pm.keys.length)) : '0 B') + '</em></div>'
    + '<div class="kpi"><b class="g">' + pm.reloads + '회</b><span>재접속 보존 검증</span><em>최초 ' + esc(pm.pinfo.createdAt || '—') + ' · 브라우저 초기화 후 ' + pm.survived + '회</em></div>'
    + '<div class="kpi"><b class="' + (lastBk ? 'y' : '') + '">' + (lastBk ? esc(String(lastBk.at || '').slice(5, 16)) : '—') + '</b><span>마지막 백업 내보내기</span><em>' + (lastBk ? esc(lastBk.kind || '') + ' · ' + esc(lastBk.bytes || '') : '없음') + '</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">💾 전체 백업 · 내보내기 <small>모든 se_ee_* 저장값 + SHA-256 체크섬</small></div>'
    + '<div class="row mt6">'
    + '<button class="btn sm pri" type="button" data-sact="bk-full-json" data-testid="bk-full-json">⬇ 전체 백업 JSON 내려받기</button>'
    + '<select id="sysBkCsvType" class="sys-inp" data-testid="bk-csv-type">' + CSV_TYPES.map(function(c){ return '<option value="' + c.id + '">' + esc(c.label) + '</option>'; }).join('') + '</select>'
    + '<button class="btn sm gh" type="button" data-sact="bk-csv" data-testid="bk-csv">⬇ CSV 내보내기</button>'
    + '</div><div class="tiny mt6">전체 백업은 se_ee_work_v1 · se_ee_capa_v1 · se_ee_override_v1 · se_ee_audit_v1 등 모든 se_ee_* 키를 원문 그대로 담습니다. CSV는 목록 데이터를 표 형태로 내보냅니다.</div></div>';

  h += '<div class="card mt6"><div class="card-title">♻️ 백업 복원 <small>체크섬 검증 → 변경 미리보기 → 관리자 확인 → 복원</small></div>'
    + '<div class="row mt6">'
    + '<input id="sysBkFile" type="file" accept=".json,application/json" hidden data-testid="bk-file">'
    + '<button class="btn sm gh" type="button" data-sact="bk-pick" data-testid="bk-pick">📂 백업 JSON 선택…</button>'
    + '<span class="tiny">선택하면 바로 복원하지 않고, 키별 변경 미리보기를 먼저 보여줍니다.</span>'
    + '</div>';
  if (M.result){
    h += '<div class="banner ' + (M.result.ok ? 'b' : 'r') + ' mt6" data-testid="bk-result"><span>' + (M.result.ok ? '✅' : '⚠') + '</span><div>' + esc(M.result.msg) + '</div></div>';
  }
  h += '</div>';

  h += '<div class="card mt6" data-testid="bk-persist"><div class="card-title">🔁 브라우저 초기화 · 재접속 보존 검증 <small>se_ee_persist_v1 스탬프</small></div>'
    + '<div class="sys-kv mt6">'
    + '<div><span>최초 기록</span><b>' + esc(pm.pinfo.createdAt || '—') + '</b></div>'
    + '<div><span>페이지 로드 누적</span><b>' + (pm.pinfo.loads || 0) + '회 (재접속 ' + pm.reloads + '회 확인)</b></div>'
    + '<div><span>세션(잠금) 없이 로드된 횟수</span><b>' + pm.survived + '회' + (pm.survived ? ' — localStorage 데이터가 세션 초기화 후에도 보존됨' : '') + '</b></div>'
    + '<div><span>마지막 로드</span><b>' + esc(pm.pinfo.lastLoadAt || '—') + '</b></div>'
    + '<div><span>sessionStorage(세션 한정)</span><b>' + (pm.sessKeys.length ? esc(pm.sessKeys.join(', ')) : '없음') + '</b></div>'
    + '<div><span>localStorage(영구)</span><b>' + pm.keys.length + '개 키 · ' + SYS.bytes(pm.bytes) + '</b></div>'
    + '</div>'
    + '<div class="row mt6"><button class="btn sm gh" type="button" data-sact="bk-quota" data-testid="bk-quota">📊 저장 공간 여유 점검</button>'
    + '<button class="btn sm gh" type="button" data-sact="bk-reload-check" data-testid="bk-reload-check">🔁 재접속 보존 점검 새로고침</button></div>';
  if (M.quota){
    h += '<div class="mt6" data-testid="bk-quota-result"><div class="row"><span class="chip">' + esc(M.quota.text) + '</span></div></div>';
  }
  h += '<div class="tw mt6"><table><thead><tr><th>저장 키</th><th>이름</th><th>크기</th><th>SHA-256(앞 12)</th></tr></thead><tbody>'
    + pm.detail.map(function(d){ return '<tr><td><code>' + esc(d.key) + '</code></td><td>' + esc(d.label) + '</td><td>' + SYS.bytes(d.bytes) + '</td><td class="tiny">' + esc(d.sha) + '…</td></tr>'; }).join('')
    + '</tbody></table></div></div>';
  return h;
}

function markExport(kind, bytes){
  SYS.lsSet(SYS.K.backupMeta, { at: SYS.nowStr(), kind: kind, bytes: bytes });
}

/* ── 복원: 파일 읽기 → 미리보기 모달 ── */
document.addEventListener('change', function(e){
  var t = e.target; if (!t || t.id !== 'sysBkFile') return;
  var f = t.files && t.files[0]; try { t.value = ''; } catch (e2) {}
  if (!f) return;
  var fr = new FileReader();
  fr.onload = function(){
    try {
      var obj = JSON.parse(String(fr.result || ''));
      var v = validateBackup(obj);
      if (v.err){ SYS.toast('복원 불가: ' + v.err, 'bad'); M.result = { ok: false, msg: '복원 불가 — ' + v.err }; if (SYS.opened) SYS.refresh(); return; }
      M.pending = { obj: obj, v: v, file: f.name };
      var changed = v.rows.filter(function(r){ return !r.same; }).length;
      var html = '<div class="banner ' + (v.ok ? 'b' : 'r') + '"><span>' + (v.ok ? '📦' : '⚠') + '</span><div><b>' + esc(f.name) + '</b> — ' + v.keyList.length + '개 키 · 변경 ' + changed + '개 · 체크섬 ' + (v.ok ? '모두 일치' : '불일치 있음') + '</div></div>'
        + '<div class="tw mt6"><table><thead><tr><th>키</th><th>현재</th><th>백업</th><th>판정</th></tr></thead><tbody>'
        + v.rows.map(function(r){
            var st = r.status === 'checksum-fail' ? '<span class="chip r">체크섬 불일치 — 제외</span>' : r.same ? '<span class="chip">동일</span>' : r.isNew ? '<span class="chip b">신규 키</span>' : '<span class="chip y">변경</span>';
            return '<tr><td><b>' + esc(r.label) + '</b><br><span class="tiny">' + esc(r.key) + '</span></td><td class="tiny">' + (r.curBytes < 0 ? '없음' : SYS.bytes(r.curBytes)) + '</td><td class="tiny">' + SYS.bytes(r.bytes) + '</td><td>' + st + '</td></tr>';
          }).join('')
        + '</tbody></table></div>'
        + '<p class="muted mt6">복원을 실행하면 현재 상태를 <b>자동 백업 JSON</b>으로 먼저 내려받은 뒤, 체크섬이 일치하는 키만 백업 값으로 바꿉니다. 되돌릴 수 없는 작업이라 관리자(ADMIN)만 실행합니다.</p>'
        + '<div class="row mt"><button class="btn red" type="button" data-act="sys-bk-restore-do" data-testid="bk-restore-do">♻️ 복원 실행</button><button class="btn gh" type="button" data-act="modal-close" data-testid="bk-restore-cancel">취소</button></div>';
      EE.openModal('♻️ 백업 복원 미리보기', html);
    } catch (err) { SYS.toast('복원 실패: ' + (err && err.message || err), 'bad'); M.result = { ok: false, msg: 'JSON 해석 실패 — ' + (err && err.message || err) }; if (SYS.opened) SYS.refresh(); }
  };
  fr.readAsText(f, 'utf-8');
});

function doRestore(){
  if (!SYS.require('ADMIN', 'bk-restore')) return;
  var p = M.pending; if (!p) { SYS.toast('복원할 백업이 없습니다.', 'bad'); return; }
  var v = p.v; var okN = 0, skipN = 0, failN = 0;
  /* 복원 전 자동 백업 다운로드 */
  try { var pre = fullBackup(); SYS.download('E-ENGINE_복원전자동백업_' + pre.stamp + '.json', JSON.stringify(pre), 'application/json;charset=utf-8'); } catch (e) {}
  v.rows.forEach(function(r){
    if (r.status === 'checksum-fail'){ skipN++; return; }
    var raw = String(p.obj.keys[r.key]);
    try { localStorage.setItem(r.key, raw); okN++; } catch (e) { failN++; }
  });
  try { if (window.__EE_APPLY_OVR) window.__EE_APPLY_OVR(); } catch (e) {}
  try { EE.render(); } catch (e) {}
  EE.closeModalRaw();
  M.result = { ok: failN === 0, msg: '복원 완료 — ' + okN + '개 키 복원' + (skipN ? ' · 체크섬 불일치 ' + skipN + '개 제외' : '') + (failN ? ' · 저장 실패 ' + failN + '개' : '') + ' (복원 전 자동 백업 JSON 자동 다운로드됨)' };
  SYS.log('RESTORE', { target: '백업 복원 — ' + p.file, memo: M.result.msg, skipDiff: true });
  M.pending = null;
  SYS.toast('백업을 복원했습니다 — ' + okN + '개 키', 'ok');
  if (SYS.opened) SYS.refresh();
}

var MOD = {
  id: 'backup', order: 5, ico: '💾', label: '백업·복구', en: 'BACKUP & RESTORE',
  title: '⑤ 백업 및 복구 — 전체 백업·복원 · JSON/CSV · 재접속 보존 검증',
  desc: '모든 se_ee_* 저장값을 체크섬과 함께 JSON으로 백업하고, 변경 미리보기·관리자 확인 후 복원합니다. 목록 데이터 CSV 내보내기와 브라우저 초기화·재접속 후 데이터 보존 검증을 포함합니다.',
  panel: panel,
  actions: {
    'bk-full-json': function(){
      if (!SYS.require('OPERATOR', 'bk-full-json')) return;
      var b = fullBackup();
      var txt = JSON.stringify(b);
      SYS.download('E-ENGINE_전체백업_' + b.stamp + '.json', txt, 'application/json;charset=utf-8');
      markExport('전체 백업 JSON', SYS.bytes(sizeOf(txt)));
      SYS.log('REPORT', { target: '전체 백업 JSON 내보내기', memo: b.summary.keyCount + '개 키 · ' + SYS.bytes(b.summary.totalBytes), skipDiff: true });
      SYS.toast('전체 백업 JSON을 내려받았습니다 (' + b.summary.keyCount + '개 키)', 'ok');
      SYS.refresh();
    },
    'bk-csv': function(){
      if (!SYS.require('OPERATOR', 'bk-csv')) return;
      var sel = document.getElementById('sysBkCsvType'); var id = sel ? sel.value : 'work';
      var rows = csvData(id);
      var txt = toCsv(rows);
      var name = 'E-ENGINE_' + id.replace(':', '_') + '_' + SYS.stamp() + '.csv';
      SYS.download(name, txt, 'text/csv;charset=utf-8');
      markExport('CSV ' + id, SYS.bytes(sizeOf(txt)));
      SYS.log('REPORT', { target: 'CSV 내보내기 — ' + id, memo: (Array.isArray(rows) ? rows.length : 0) + '행', skipDiff: true });
      SYS.toast('CSV를 내려받았습니다 — ' + (Array.isArray(rows) ? rows.length : 0) + '행', 'ok');
      SYS.refresh();
    },
    'bk-pick': function(){
      if (!SYS.require('ADMIN', 'bk-restore')) return;
      var f = document.getElementById('sysBkFile'); if (f) f.click();
    },
    'bk-quota': function(){
      var info = { text: '저장 ' + SYS.bytes(persistModel().bytes) };
      function paint(q, usage, quota){
        var pct = quota ? Math.round(usage / quota * 1000) / 10 : null;
        M.quota = { text: '사용 ' + SYS.bytes(usage) + (quota ? ' / 한도 ' + SYS.bytes(quota) + ' (' + pct + '%)' : '') + ' · 브라우저 추정치' };
        if (SYS.opened) SYS.refresh();
      }
      try {
        if (navigator.storage && navigator.storage.estimate){
          navigator.storage.estimate().then(function(q){ paint(null, q.usage || 0, q.quota || 0); }).catch(function(){ paint(null, persistModel().bytes, 0); });
        } else { M.quota = { text: '저장 ' + SYS.bytes(persistModel().bytes) + ' · 이 브라우저는 storage.estimate 미지원' }; }
      } catch (e) { M.quota = { text: '저장 ' + SYS.bytes(persistModel().bytes) + ' · 추정 불가' }; }
      if (M.quota && SYS.opened) SYS.refresh();
    },
    'bk-reload-check': function(){ M.quota = null; SYS.refresh(); }
  },
  selfTest: function(){
    var pm = persistModel();
    var lst = []; allKeys().forEach(function(k){ try { JSON.parse(localStorage.getItem(k)); } catch (e) { lst.push(k); } });
    return { ok: lst.length === 0, detail: '키 ' + pm.keys.length + '개 · ' + SYS.bytes(pm.bytes) + ' · 재접속 검증 ' + pm.reloads + '회 · 파싱 오류 키 ' + lst.length + '개' + (lst.length ? ' (' + lst.join(', ') + ')' : '') };
  }
};
SYS.register(MOD);

if (ACTS) ACTS['sys-bk-restore-do'] = function(){ doRestore(); };

window.EESYS_BACKUP = { state: M, collectAll: collectAll, fullBackup: fullBackup, validateBackup: validateBackup, toCsv: toCsv, persistModel: persistModel };
})();
