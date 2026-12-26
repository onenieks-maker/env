/* ══════════════════════════════════════════════════════════════════════════
   SUVIOL E-ENGINE — 시스템 센터 코어 (7대 독립 모듈 레지스트리 · 2026-12-26)
   · 기존 17뷰·저장값(se_ee_*)·디자인을 건드리지 않고, 상단 "🛡 시스템 센터"
     버튼 하나로 여는 전체화면 패널에서 7대 모듈을 독립적으로 조립한다.
   · 각 모듈 파일: ee-rbac.js · ee-audit.js · ee-integrity.js · ee-3dguard.js ·
     ee-backup.js · ee-perf.js · ee-diag.js — EESYS.register() 로 자가 등록.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (window.EESYS || !window.__EE) return;
var EE = window.__EE, ACTS = window.__EE_ACTS;

var SYS = {
  version: '2.0.0',
  bootAt: Date.now(),
  mods: [], byId: {}, currentTab: '', opened: false, el: null,
  errors: [],
  K: {
    audit: 'se_ee_audit_v1', roleSess: 'se_ee_role_sess_v1', rolePersist: 'se_ee_role_v1',
    pref3d: 'se_ee_3d_pref_v1', perf: 'se_ee_perf_v1', diag: 'se_ee_diag_v1', persist: 'se_ee_persist_v1',
    backupMeta: 'se_ee_backup_meta_v1'
  }
};
window.EESYS = SYS;

/* ───────── 공용 유틸 ───────── */
SYS.esc = EE.esc;
SYS.toast = function(msg, kind){ try{ EE.toast(msg, kind); }catch(e){} };
SYS.bytes = function(n){ n = Number(n) || 0; if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; return (n / 1048576).toFixed(2) + ' MB'; };
function p2(x){ return (x < 10 ? '0' : '') + x; }
SYS.nowStr = function(d){ d = d || new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()); };
SYS.stamp = function(){ var d = new Date(); return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '_' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()); };
SYS.sha = function(str){
  try { if (typeof EE.sha256 === 'function') return EE.sha256(String(str == null ? '' : str)); } catch (e) {}
  /* 폴백(내보내기 이식 환경) — FNV-1a 2회 결합 */
  str = String(str == null ? '' : str); var h1 = 0x811c9dc5, h2 = 0x01000193;
  for (var i = 0; i < str.length; i++){ var c = str.charCodeAt(i); h1 ^= c; h1 = (h1 * 0x01000193) >>> 0; h2 = ((h2 ^ (c + i)) * 0x811c9dc5) >>> 0; }
  return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
};
SYS.lsGet = function(k, def){ try { var v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
SYS.lsSet = function(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
SYS.ssGet = function(k, def){ try { var v = sessionStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };
SYS.ssSet = function(k, v){ try { sessionStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
SYS.download = function(name, text, mime){
  try {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function(){ try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 1600);
    return true;
  } catch (e) { SYS.toast('내보내기 실패: ' + (e && e.message || e), 'bad'); return false; }
};
SYS.printHtml = function(title, bodyHtml){
  try {
    var fr = document.createElement('iframe');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    var doc = fr.contentWindow.document; doc.open();
    doc.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + SYS.esc(title) + '</title>'
      + '<style>body{font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#111;padding:18px;font-size:12px;line-height:1.5}'
      + 'h1{font-size:18px}h2{font-size:14px;margin:14px 0 4px}table{border-collapse:collapse;width:100%;margin-top:6px}'
      + 'td,th{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top;font-size:11px}pre{white-space:pre-wrap;font-size:11px}'
      + '.st-FAIL{color:#c00;font-weight:700}.st-WARN{color:#a60;font-weight:700}.st-PASS{color:#060;font-weight:700}</style></head><body>' + bodyHtml + '</body></html>');
    doc.close();
    setTimeout(function(){ try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) {} setTimeout(function(){ try { fr.remove(); } catch (e) {} }, 1800); }, 80);
    return true;
  } catch (e) { SYS.toast('인쇄 창을 열 수 없습니다: ' + (e.message || e), 'bad'); return false; }
};
SYS.role = function(){ try { return (window.EESYS_RBAC && window.EESYS_RBAC.current) ? window.EESYS_RBAC.current() : 'ADMIN'; } catch (e) { return 'ADMIN'; } };
SYS.log = function(action, opts){ try { if (window.EESYS_AUDIT) window.EESYS_AUDIT.log(action, opts || {}); } catch (e) {} };
SYS.can = function(level){ try { return window.EESYS_RBAC ? window.EESYS_RBAC.can(level) : true; } catch (e) { return true; } };
SYS.require = function(level, what){
  if (SYS.can(level)) return true;
  try { if (window.EESYS_RBAC) window.EESYS_RBAC.deny(what || ('sys:' + level), level); } catch (e) {}
  return false;
};
SYS.guard = function(fn){
  return function(el, arg){
    try { return fn.call(this, el, arg); }
    catch (err) { console.error(err); SYS.pushError({ ts: SYS.nowStr(), type: 'action', message: String(err && err.message || err), source: el && el.getAttribute ? (el.getAttribute('data-sact') || '') : '', line: 0, col: 0, stack: err && err.stack ? String(err.stack).slice(0, 600) : '' }); SYS.toast('처리 중 오류: ' + (err && err.message || err), 'bad'); }
  };
};

/* ───────── 런타임 오류 캡처 (자체 진단센터 오류 위치·원인 표시용) ───────── */
SYS.pushError = function(e){ try { SYS.errors.push(e); if (SYS.errors.length > 30) SYS.errors.shift(); } catch (x) {} };
window.addEventListener('error', function(ev){
  if (!ev) return;
  var msg = ev.message || (ev.error && ev.error.message) || '스크립트 오류';
  SYS.pushError({ ts: SYS.nowStr(), type: 'error', message: String(msg), source: String(ev.filename || '').split('/').pop(), line: ev.lineno || 0, col: ev.colno || 0, stack: ev.error && ev.error.stack ? String(ev.error.stack).slice(0, 600) : '' });
});
window.addEventListener('unhandledrejection', function(ev){
  var r = ev && ev.reason;
  SYS.pushError({ ts: SYS.nowStr(), type: 'promise', message: String((r && r.message) || r || 'Unhandled rejection'), source: '', line: 0, col: 0, stack: r && r.stack ? String(r.stack).slice(0, 600) : '' });
});

/* ───────── 모듈 레지스트리 ───────── */
SYS.register = function(m){
  if (!m || !m.id) return;
  if (SYS.byId[m.id]) { for (var i = 0; i < SYS.mods.length; i++) if (SYS.mods[i].id === m.id) { SYS.mods[i] = m; break; } }
  else SYS.mods.push(m);
  SYS.byId[m.id] = m;
  SYS.mods.sort(function(a, b){ return (a.order || 99) - (b.order || 99); });
};

/* ───────── 오버레이 UI ───────── */
function buildOverlay(){
  if (SYS.el) return;
  var ov = document.createElement('div');
  ov.className = 'sys-ov'; ov.id = 'eeSysOverlay'; ov.hidden = true;
  ov.setAttribute('data-testid', 'sys-overlay');
  ov.innerHTML = '<div class="sys-shell" role="dialog" aria-modal="true" aria-label="SUVIOL E-ENGINE 시스템 센터 — 7대 독립 모듈">'
    + '<div class="sys-head"><div class="sys-tt"><em>SUVIOL E-ENGINE · SYSTEM CENTER · 7 INDEPENDENT MODULES</em><strong>🛡 시스템 센터 — 7대 독립 모듈</strong></div>'
    + '<div class="sys-head-r"><span class="chip g" id="sysRoleChip" data-testid="sys-role-chip">ADMIN</span>'
    + '<button class="btn xs gh" type="button" data-sact="sys-refresh" data-testid="sys-refresh">↻ 새로고침</button>'
    + '<button class="btn xs gh" type="button" data-sact="sys-close" data-testid="sys-close">✕ 닫기</button></div></div>'
    + '<div class="sys-tabs" id="sysTabs" role="tablist" aria-label="7대 모듈"></div>'
    + '<div class="sys-body" id="sysBody" data-testid="sys-body"></div></div>';
  document.body.appendChild(ov);
  SYS.el = ov;
  ov.addEventListener('click', function(e){
    var t = e.target && e.target.closest ? e.target.closest('[data-sact]') : null;
    if (!t || !ov.contains(t)) return;
    e.preventDefault();
    var act = t.getAttribute('data-sact'), arg = t.getAttribute('data-arg') || '';
    try {
      if (CORE_ACTS[act]) { CORE_ACTS[act](t, arg, e); return; }
      var m = SYS.byId[SYS.currentTab];
      if (m && m.actions && typeof m.actions[act] === 'function') { m.actions[act](t, arg, e); return; }
      SYS.toast('알 수 없는 동작: ' + act, 'bad');
    } catch (err) {
      console.error(err);
      SYS.pushError({ ts: SYS.nowStr(), type: 'action', message: String(err && err.message || err), source: act, line: 0, col: 0, stack: err && err.stack ? String(err.stack).slice(0, 600) : '' });
      SYS.toast('처리 중 오류: ' + (err && err.message || err), 'bad');
    }
  });
}

var CORE_ACTS = {
  'sys-tab': function(el, arg){ SYS.open(arg); },
  'sys-close': function(){ SYS.close(); },
  'sys-refresh': function(){ SYS.refresh(); }
};

var ORD = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
function renderTabs(){
  var tabs = document.getElementById('sysTabs'); if (!tabs) return;
  tabs.innerHTML = SYS.mods.map(function(m, i){
    var on = m.id === SYS.currentTab;
    return '<button type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" class="sys-tab' + (on ? ' on' : '') + '" data-sact="sys-tab" data-arg="' + SYS.esc(m.id) + '" data-testid="sys-tab-' + SYS.esc(m.id) + '"><span class="sn">' + (ORD[i] || (i + 1)) + '</span>' + SYS.esc(m.ico + ' ' + m.label) + '</button>';
  }).join('');
}
function renderRoleChip(){
  var c = document.getElementById('sysRoleChip'); if (!c) return;
  var r = SYS.role();
  var info = (window.EESYS_RBAC && window.EESYS_RBAC.INFO && window.EESYS_RBAC.INFO[r]) || { ko: r };
  c.textContent = r + ' · ' + info.ko;
  c.className = 'chip ' + (r === 'ADMIN' ? 'g' : (r === 'OPERATOR' ? 'y' : 'b'));
  c.setAttribute('data-role', r);
}
function renderBody(){
  var body = document.getElementById('sysBody'); if (!body) return;
  var m = SYS.byId[SYS.currentTab];
  if (!m) { body.innerHTML = '<div class="banner y"><span>ℹ️</span><div>등록된 모듈이 없습니다.</div></div>'; return; }
  var idx = SYS.mods.indexOf(m);
  var head = '<div class="sys-mod-head"><span class="k">MODULE ' + (ORD[idx] || '0' + (idx + 1)) + ' · ' + SYS.esc(m.en || '') + '</span><h2>' + SYS.esc(m.title || m.label) + '</h2><p>' + SYS.esc(m.desc || '') + '</p></div>';
  var html = '';
  try { html = (typeof m.panel === 'function') ? m.panel() : ''; }
  catch (err) { console.error(err); html = '<div class="banner r"><span>⚠</span><div><b>모듈 패널 오류 — 다른 모듈은 영향 없음</b><br>' + SYS.esc(String(err && err.message || err)) + '</div></div>'; SYS.pushError({ ts: SYS.nowStr(), type: 'panel', message: String(err && err.message || err), source: m.id, line: 0, col: 0, stack: err && err.stack ? String(err.stack).slice(0, 600) : '' }); }
  body.innerHTML = head + html;
  body.scrollTop = 0;
  renderRoleChip();
  try { if (typeof m.onShow === 'function') m.onShow(); } catch (e) { console.warn('sys onShow', e); }
}
function renderAll(){ renderTabs(); renderBody(); }

SYS.open = function(tab){
  buildOverlay();
  if (tab && SYS.byId[tab]) SYS.currentTab = tab;
  if (!SYS.currentTab || !SYS.byId[SYS.currentTab]) SYS.currentTab = SYS.mods.length ? SYS.mods[0].id : '';
  SYS.opened = true; SYS.el.hidden = false;
  document.body.classList.add('sys-open');
  renderAll();
  try { var on = SYS.el.querySelector('.sys-tab.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  SYS.log('SYSTEM_CENTER', { target: '시스템 센터', memo: '열기', skipDiff: true });
};
SYS.close = function(){
  if (!SYS.el) return;
  SYS.el.hidden = true; SYS.opened = false;
  document.body.classList.remove('sys-open');
};
SYS.refresh = function(){ if (!SYS.opened) return; var st = document.getElementById('sysBody'); var y = st ? st.scrollTop : 0; renderAll(); try { var b = document.getElementById('sysBody'); if (b) b.scrollTop = y; } catch (e) {} };
SYS.select = function(tab){ if (SYS.byId[tab]) { SYS.currentTab = tab; if (SYS.opened) renderAll(); } };

document.addEventListener('keydown', function(e){
  if (e.key !== 'Escape' && e.key !== 'Esc') return;
  if (!SYS.opened) return;
  var md = document.getElementById('modal'); if (md && !md.hidden) return;
  SYS.close();
});

/* 상단 버튼(data-act="sys-open") 연결 — 기존 ACTS 디스패처에 한 줄 추가 */
if (ACTS) ACTS['sys-open'] = function(){ SYS.open(); };
})();
