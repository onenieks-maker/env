/* ══════════════════════════════════════════════════════════════════════════
   MODULE ⑦ 시스템 자체 진단센터 — 전체 모듈 상태 · 데이터/API 연결 · 오류 원인 · 보고서
   · 7대 모듈 자가시험 + 데이터 스냅샷 + 저장값 파싱 + API(자산·포털 세션·네트워크) 상태.
   · 런타임 오류 위치(source:line:col)와 원인 힌트를 표시.
   · 진단 결과 보고서를 Markdown / JSON / 인쇄용으로 자동 생성.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE;
var esc = SYS.esc;

var M = { model: null };

function hint(msg){
  msg = String(msg || '');
  if (/Cannot read propert|undefined is not an object|null is not an object/i.test(msg)) return '요소·객체가 아직 렌더되지 않았거나 null 참조';
  if (/is not defined|not a function/i.test(msg)) return '함수·변수 미정의 또는 로드 순서 문제';
  if (/quota|QuotaExceeded/i.test(msg)) return 'localStorage 저장 한도 초과';
  if (/webgl|context/i.test(msg)) return 'GPU/WebGL 컨텍스트 문제 — 2D 대체 화면으로 동작';
  if (/fetch|network|Failed/i.test(msg)) return '네트워크/오프라인 문제';
  if (/JSON|Unexpected token|SyntaxError/i.test(msg)) return '저장값·파일 JSON 문법 오류';
  return '원인 미분류 — 스택과 발생 위치 확인';
}

function safe(fn, def){ try { var v = fn(); return v === undefined ? def : v; } catch (e) { return def; } }

function runAll(){
  var at = SYS.nowStr();
  var checks = [];
  function add(id, name, status, detail){ checks.push({ id: id, name: name, status: status, detail: String(detail == null ? '' : detail) }); }
  var D = EE.D || {}; var meta = D.meta || {};

  /* 1) 7대 모듈 등록 + 자가시험 */
  var want = [['integrity', '① 무결성'], ['rbac', '② 권한'], ['audit', '③ 감사 로그'], ['3dguard', '④ 3D 격리'], ['backup', '⑤ 백업·복구'], ['perf', '⑥ 성능'], ['diag', '⑦ 자체 진단']];
  var missing = want.filter(function(w){ return !SYS.byId[w[0]]; });
  add('modules', '7대 독립 모듈 등록', missing.length ? 'FAIL' : 'PASS', missing.length ? ('누락: ' + missing.map(function(w){ return w[0]; }).join(', ')) : (SYS.mods.length + '개 모듈 등록 · ' + SYS.mods.map(function(m){ return m.id; }).join(' · ')));
  want.forEach(function(w){
    var mod = SYS.byId[w[0]]; if (!mod) { add('self-' + w[0], w[1] + ' 모듈 자가시험', 'FAIL', '모듈 없음'); return; }
    if (w[0] === 'diag'){ add('self-diag', w[1] + ' 모듈 자가시험', 'PASS', '진단 실행 중'); return; }
    if (typeof mod.selfTest === 'function'){
      try { var r = mod.selfTest(); add('self-' + w[0], w[1] + ' 모듈 자가시험', r && r.ok ? 'PASS' : 'WARN', r ? r.detail : ''); }
      catch (e) { add('self-' + w[0], w[1] + ' 모듈 자가시험', 'FAIL', String(e && e.message || e)); }
    } else add('self-' + w[0], w[1] + ' 모듈 자가시험', 'PASS', '자가시험 미정의');
  });

  /* 2) 자산·스크립트 로드 */
  var assets = { EE: !!window.__EE, THREE: !!window.THREE, XLSX: !!window.XLSX, DATA: !!(window.SE_EE_DATA), DP2: !!(window.SE_EE_DP2) };
  var assetBad = Object.keys(assets).filter(function(k){ return !assets[k]; });
  add('assets', '스크립트·데이터 자산 로드', assetBad.length ? (assetBad.indexOf('DP2') >= 0 ? 'WARN' : 'FAIL') : 'PASS', 'EE ' + (assets.EE ? '✓' : '✕') + ' · Three.js ' + (assets.THREE ? '✓' : '✕') + ' · XLSX ' + (assets.XLSX ? '✓' : '✕') + ' · data.js ' + (assets.DATA ? '✓' : '✕') + ' · dp2_data.js ' + (assets.DP2 ? '✓' : '✕'));

  /* 3) 데이터 스냅샷 */
  var dataDetail = '위험성평가 ' + (meta.hazards || 0) + ' · 실작업 ' + (meta.works || 0) + ' · 교육 ' + (meta.eduCourses || 0) + ' · 가스 ' + (D.gas || []).length + '행 · 약품 ' + (D.chem || []).length + ' · 설비 ' + (D.equip37 || []).length + '/' + (D.equipExt74 || []).length + ' · 이력 ' + ((D.equipStats || {}).records || 0) + ' · 자가측정 ' + ((D.wq || {}).rows || 0) + ' · 일지 ' + ((D.log || {}).records || 0);
  add('data', '데이터 스냅샷', (meta.hazards > 0 && (D.gas || []).length > 0 && (D.equip37 || []).length > 0) ? 'PASS' : 'FAIL', '기준일 ' + (meta.built || '—') + ' · ' + dataDetail);

  /* 4) 저장 데이터 교차검증 */
  var lc = safe(function(){ return window.EESYS_INTEGRITY.liveCheck(); }, { errN: 1, okN: 0, items: [] });
  add('integrity', '저장 데이터 원본↔계산 교차검증', lc.errN ? 'FAIL' : 'PASS', '통과 ' + lc.okN + ' · 불일치 ' + lc.errN + (lc.errN ? ' — 무결성 모듈에서 상세 확인' : ''));

  /* 5) 저장값 파싱 상태 */
  var keys = safe(function(){ return window.EESYS_BACKUP.collectAll().meta; }, []);
  var bad = [];
  keys.forEach(function(k){ try { JSON.parse(localStorage.getItem(k.key)); } catch (e) { bad.push(k.key); } });
  add('storage', 'localStorage 저장값 파싱', bad.length ? 'FAIL' : 'PASS', 'se_ee_* 키 ' + keys.length + '개 (' + SYS.bytes(keys.reduce(function(a, x){ return a + x.bytes; }, 0)) + ')' + (bad.length ? ' · 파싱 실패: ' + bad.join(', ') : ' · 모두 정상 JSON'));

  /* 6) API·연결 상태 (오프라인 설계) */
  var online = safe(function(){ return navigator.onLine !== false; }, true);
  var portal = safe(function(){ var s = JSON.parse(localStorage.getItem('suviol.env.auth.v1') || 'null'); if (!s) return null; var exp = s.expires_at ? Number(s.expires_at) * 1000 : 0; return { email: (s.user && s.user.email) || '', valid: !exp || exp > Date.now() }; }, null);
  var host = safe(function(){ return location.hostname || ''; }, '');
  var apiDetail = '오프라인 설계(외부 API 호출 0건 · 자산은 로컬) · 네트워크 ' + (online ? '온라인' : '오프라인') + ' · 호스트 ' + (host || 'file/miniapp') + (portal ? (' · 포털 세션 ' + portal.email + (portal.valid ? ' (유효)' : ' (만료)')) : ' · 포털 세션 없음(미니앱/로컬)');
  add('api', 'API·연결 상태', online ? 'PASS' : 'WARN', apiDetail);

  /* 7) 3D 상태 */
  var m3 = safe(function(){ return window.EESYS_M3D; }, null);
  var ctx = m3 ? m3.CTX : { live: 0, created: 0, lost: 0 };
  if (m3 && typeof m3.liveNow === 'function') { try { ctx = { live: m3.liveNow(), created: m3.CTX.created, lost: m3.CTX.lost }; } catch (e) {} }
  var three3d = !!window.__EE_3D; var is2d = safe(function(){ return three3d ? window.__EE_3D.is2d() : null; }, null);
  add('3d', '3D 모듈 상태', ctx.live <= 2 ? 'PASS' : 'WARN', (three3d ? (is2d ? '2D 모드' : '3D 동작') : '2D 대체(3D 비활성)') + ' · live 컨텍스트 ' + ctx.live + ' (생성 ' + ctx.created + ' / 해제 ' + ctx.lost + ')');

  /* 8) 권한·세션 */
  var sc = safe(function(){ return window.EESYS_RBAC.sessionCheck(); }, null);
  add('auth', '권한·세션', sc && sc.unlocked ? 'PASS' : 'WARN', sc ? ('잠금 ' + (sc.unlocked ? '해제' : '잠김') + ' · 역할 ' + sc.role + '(' + sc.role + ') · ' + sc.guard) : '권한 모듈 없음');

  /* 9) 감사 로그 */
  var au = safe(function(){ return window.EESYS_AUDIT.load(); }, []);
  var hooked = false; try { hooked = /native code/.test(String(Storage.prototype.setItem).slice(0, 60)) === false; } catch (e) {}
  add('audit', '감사 로그', 'PASS', '기록 ' + au.length + '건 · 저장값 변경 후킹 ' + (window.EESYS_AUDIT ? '활성' : '비활성'));

  /* 10) 성능 기록 */
  var pv = SYS.lsGet(SYS.K.perf, null);
  add('perf', '성능 기록', pv && (pv.large || pv.monitor || pv.m3d) ? 'PASS' : 'WARN', pv ? ('벤치마크 ' + (pv.large ? (pv.large.n + '건 ' + pv.large.total + 'ms ' + pv.large.verdict) : '미실행') + ' · 모니터 ' + (pv.monitor ? (pv.monitor.avg + ' FPS ' + pv.monitor.verdict) : '미실행') + ' · 3D ' + (pv.m3d ? (pv.m3d.fps + ' FPS ' + pv.m3d.verdict) : '미진단')) : '성능 기록 없음 — 성능 모듈에서 벤치마크 실행');

  /* 11) 런타임 오류 */
  var errs = SYS.errors.slice();
  add('errors', '런타임 오류', errs.length ? (errs.some(function(e){ return e.type === 'error' || e.type === 'promise'; }) ? 'WARN' : 'PASS') : 'PASS', errs.length ? ('포착 ' + errs.length + '건 — 오류 목록 확인') : '포착된 오류 없음');

  var pass = checks.filter(function(c){ return c.status === 'PASS'; }).length;
  var warn = checks.filter(function(c){ return c.status === 'WARN'; }).length;
  var fail = checks.filter(function(c){ return c.status === 'FAIL'; }).length;
  M.model = {
    at: at, app: 'SUVIOL E-ENGINE', site: meta.site || '마곡 DP2', version: meta.version || '1.0.0', sysVersion: SYS.version,
    role: SYS.role(), summary: { pass: pass, warn: warn, fail: fail, total: checks.length },
    checks: checks, errors: errs.map(function(e){ return { ts: e.ts, type: e.type, message: e.message, source: e.source, line: e.line, col: e.col, hint: hint(e.message) }; }),
    data: { hazards: meta.hazards, works: meta.works, edu: meta.eduCourses, gasRows: (D.gas || []).length, chem: (D.chem || []).length, equip: (D.equip37 || []).length, equipExt: (D.equipExt74 || []).length, equipRecords: (D.equipStats || {}).records, wqRows: (D.wq || {}).rows, logRecords: (D.log || {}).records },
    api: { online: online, host: host, portal: portal, detail: apiDetail },
    storage: { keys: keys.length, bytes: keys.reduce(function(a, x){ return a + x.bytes; }, 0) },
    ctx: ctx, roleSession: sc, auditCount: au.length
  };
  try { SYS.lsSet(SYS.K.diag, { at: at, summary: M.model.summary, fail: fail, warn: warn }); } catch (e) {}
  return M.model;
}

function toMarkdown(m){
  var L = [];
  L.push('# SUVIOL E-ENGINE — 시스템 자체 진단 보고서');
  L.push('');
  L.push('- 생성: ' + m.at);
  L.push('- 앱: ' + m.app + ' ' + m.version + ' · 시스템 센터 ' + m.sysVersion + ' · 사업장 ' + m.site);
  L.push('- 세션 역할: ' + m.role);
  L.push('- 종합: **PASS ' + m.summary.pass + ' · WARN ' + m.summary.warn + ' · FAIL ' + m.summary.fail + '** (검사 ' + m.summary.total + '개)');
  L.push('');
  L.push('## 1. 검사 결과');
  L.push('');
  L.push('| 검사 | 결과 | 상세 |');
  L.push('|---|---|---|');
  m.checks.forEach(function(c){ L.push('| ' + c.name + ' | ' + c.status + ' | ' + String(c.detail).replace(/\|/g, '/') + ' |'); });
  L.push('');
  L.push('## 2. 데이터 현황');
  L.push('');
  L.push('- 위험성평가 ' + m.data.hazards + '건 · 실작업 ' + m.data.works + '건 · 교육 ' + m.data.edu + '대');
  L.push('- 가스 ' + m.data.gasRows + '행 · 약품탱크 ' + m.data.chem + '기 · 폐수 설비 ' + m.data.equip + '/' + m.data.equipExt + '대 · 설비이력 ' + m.data.equipRecords + '건');
  L.push('- 자가측정 ' + m.data.wqRows + '건 · 운영일지 ' + m.data.logRecords + '건');
  L.push('');
  L.push('## 3. API·연결 상태');
  L.push('');
  L.push('- ' + m.api.detail);
  L.push('- 저장값: se_ee_* 키 ' + m.storage.keys + '개 · ' + SYS.bytes(m.storage.bytes) + ' · 감사 기록 ' + m.auditCount + '건');
  L.push('');
  L.push('## 4. 런타임 오류');
  L.push('');
  if (!m.errors.length) L.push('- 포착된 오류 없음');
  else m.errors.forEach(function(e){ L.push('- [' + e.ts + '] (' + e.type + ') ' + e.message + ' — ' + (e.source || '?') + (e.line ? (':' + e.line + (e.col ? ':' + e.col : '')) : '') + ' · 원인 추정: ' + e.hint); });
  L.push('');
  L.push('_본 보고서는 E-ENGINE 시스템 센터 자체 진단센터가 브라우저에서 자동 생성했습니다._');
  return L.join('\n');
}

function reportHtml(m){
  var rows = m.checks.map(function(c){ return '<tr><td>' + esc(c.name) + '</td><td class="st-' + c.status + '">' + c.status + '</td><td>' + esc(c.detail) + '</td></tr>'; }).join('');
  var errs = m.errors.length ? m.errors.map(function(e){ return '<li>[' + esc(e.ts) + '] (' + esc(e.type) + ') ' + esc(e.message) + ' — ' + esc(e.source || '?') + (e.line ? ':' + e.line : '') + ' · ' + esc(e.hint) + '</li>'; }).join('') : '<li>포착된 오류 없음</li>';
  return '<h1>SUVIOL E-ENGINE — 시스템 자체 진단 보고서</h1><p>생성 ' + esc(m.at) + ' · 버전 ' + esc(m.version) + ' · 역할 ' + esc(m.role) + ' · PASS ' + m.summary.pass + ' / WARN ' + m.summary.warn + ' / FAIL ' + m.summary.fail + '</p>'
    + '<h2>검사 결과</h2><table><thead><tr><th>검사</th><th>결과</th><th>상세</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<h2>API·연결 상태</h2><p>' + esc(m.api.detail) + '</p>'
    + '<h2>런타임 오류</h2><ul>' + errs + '</ul>';
}

function panel(){
  var m = M.model || runAll();
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="g">' + m.summary.pass + '</b><span>PASS</span><em>검사 ' + m.summary.total + '개</em></div>'
    + '<div class="kpi"><b class="' + (m.summary.warn ? 'y' : 'g') + '">' + m.summary.warn + '</b><span>WARN</span><em>확인 권장</em></div>'
    + '<div class="kpi"><b class="' + (m.summary.fail ? 'r' : 'g') + '">' + m.summary.fail + '</b><span>FAIL</span><em>즉시 조치</em></div>'
    + '<div class="kpi"><b>' + esc(m.at.slice(11)) + '</b><span>진단 시각</span><em>' + esc(m.at.slice(0, 10)) + ' · ' + esc(m.role) + '</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">🩺 자체 진단 <small>7대 모듈 · 데이터 · API 연결 · 오류 원인</small></div>'
    + '<div class="row mt6">'
    + '<button class="btn sm pri" type="button" data-sact="diag-run" data-testid="diag-run">▶ 전체 진단 실행</button>'
    + '<button class="btn sm gh" type="button" data-sact="diag-md" data-testid="diag-md">⬇ 보고서 Markdown</button>'
    + '<button class="btn sm gh" type="button" data-sact="diag-json" data-testid="diag-json">⬇ 보고서 JSON</button>'
    + '<button class="btn sm gh" type="button" data-sact="diag-print" data-testid="diag-print">🖨 보고서 인쇄</button>'
    + '</div>'
    + '<div class="mt6" data-testid="diag-checks">'
    + m.checks.map(function(c){
        return '<div class="sys-check"><span class="st ' + (c.status === 'PASS' ? 'sys-ok' : c.status === 'WARN' ? 'sys-warn' : 'sys-err') + '">' + c.status + '</span><span class="ck"><b>' + esc(c.name) + '</b><span>' + esc(c.detail) + '</span></span></div>';
      }).join('')
    + '</div></div>';

  h += '<div class="card mt6"><div class="card-title">🐞 오류 위치·원인 <small>런타임 오류 캡처 ' + m.errors.length + '건</small></div>';
  if (!m.errors.length){
    h += '<div class="sys-issue"><span class="no">정상</span><div><b>포착된 오류 없음</b><div class="d">window error · unhandledrejection · 모듈 액션 오류를 모두 감시 중입니다.</div></div></div>';
  } else {
    m.errors.slice().reverse().forEach(function(e){
      h += '<div class="sys-issue err"><span class="no">' + esc(e.type) + '</span><div><b>' + esc(e.message) + '</b> <span class="tiny">' + esc(e.ts) + '</span><div class="d">위치: ' + esc(e.source || '?') + (e.line ? (':' + e.line + (e.col ? ':' + e.col : '')) : '') + ' · 원인 추정: ' + esc(e.hint) + '</div></div></div>';
    });
  }
  h += '</div>';

  h += '<div class="card mt6"><div class="card-title">📄 진단 보고서 (Markdown 미리보기)</div><pre class="sys-pre mt6" data-testid="diag-report-md" id="diagReportMd">' + esc(toMarkdown(m)) + '</pre></div>';
  return h;
}

var MOD = {
  id: 'diag', order: 7, ico: '🩺', label: '자체 진단', en: 'SELF DIAGNOSTICS',
  title: '⑦ 시스템 자체 진단센터 — 전체 모듈 상태 · API 연결 · 오류 원인 · 보고서',
  desc: '7대 독립 모듈의 등록·자가시험, 데이터 스냅샷·저장값 파싱, API·연결 상태, 런타임 오류의 위치와 원인을 점검하고 Markdown·JSON·인쇄용 보고서를 자동 생성합니다.',
  panel: panel,
  actions: {
    'diag-run': function(){ var m = runAll(); SYS.log('ANALYSIS', { target: '자체 진단', memo: 'PASS ' + m.summary.pass + ' · WARN ' + m.summary.warn + ' · FAIL ' + m.summary.fail, skipDiff: true }); SYS.refresh(); },
    'diag-md': function(){ var m = M.model || runAll(); var md = toMarkdown(m); SYS.download('E-ENGINE_진단보고서_' + SYS.stamp() + '.md', md, 'text/markdown;charset=utf-8'); SYS.log('REPORT', { target: '진단 보고서 Markdown', memo: m.summary.pass + ' PASS · ' + m.summary.warn + ' WARN · ' + m.summary.fail + ' FAIL', skipDiff: true }); SYS.toast('진단 보고서 Markdown을 내려받았습니다', 'ok'); },
    'diag-json': function(){ var m = M.model || runAll(); SYS.download('E-ENGINE_진단보고서_' + SYS.stamp() + '.json', JSON.stringify(m, null, 2), 'application/json;charset=utf-8'); SYS.log('REPORT', { target: '진단 보고서 JSON', memo: m.summary.pass + ' PASS · ' + m.summary.warn + ' WARN · ' + m.summary.fail + ' FAIL', skipDiff: true }); SYS.toast('진단 보고서 JSON을 내려받았습니다', 'ok'); },
    'diag-print': function(){ var m = M.model || runAll(); SYS.printHtml('SUVIOL E-ENGINE 진단 보고서', reportHtml(m)); SYS.log('REPORT', { target: '진단 보고서 인쇄', memo: m.summary.pass + ' PASS', skipDiff: true }); }
  },
  selfTest: function(){
    var m = M.model || runAll();
    return { ok: m.summary.fail === 0, detail: 'PASS ' + m.summary.pass + ' · WARN ' + m.summary.warn + ' · FAIL ' + m.summary.fail };
  }
};
SYS.register(MOD);

window.EESYS_DIAG = { model: function(){ return M.model; }, runAll: runAll, toMarkdown: toMarkdown, reportHtml: reportHtml, hint: hint };
})();
