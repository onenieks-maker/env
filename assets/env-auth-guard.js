/* ══════════════════════════════════════════════════════════════════════════
   env 하위 페이지 인증 가드 (2026-12-26 · 기술감사 High 2 후속)
   · GitHub Pages(onenieks-maker.github.io/env/…)로 직접 URL 접속할 때
     Supabase 세션(suviol.env.auth.v1 · 대문 /env/ 로그인)이 없거나
     권한이 맞지 않으면 /env/ 대문 로그인으로 되돌린다.
   · 권한 분기 — ADMIN: 전체 / DP2: IWAP·IRP 두 경로만 허용 (대문 applyRole 과 동일)
   · Pickle 미니앱(로컬 파일·오프라인)·localhost·127.0.0.1·file: 등
     웹(GitHub Pages) 호스트가 아니면 아무것도 하지 않는다(차단 없음).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  try {
    var host = String(window.location.hostname || '').toLowerCase();
    /* 웹(GitHub Pages) 호스트에서만 동작 — 그 외(로컬·미니앱)는 통과 */
    if (!/(^|\.)github\.io$/.test(host)) return;
    var path = String(window.location.pathname || '');
    /* env 저장소 경로(/env/…)일 때만 — JuGu 저장소 등 다른 프로젝트 페이지는 건드리지 않음 */
    if (path !== '/env' && path.indexOf('/env/') !== 0) return;

    var STORAGE_KEY = 'suviol.env.auth.v1';
    var ROLE_BY_EMAIL = { 'admin@suviol.local': 'ADMIN', 'dp2@suviol.local': 'DP2' };
    var DP2_ALLOWED = { iwap: 1, irp: 1 };

    var seg = path.split('/');                       /* ['', 'env', 'iwap', ...] */
    var app = String(seg[2] || '').toLowerCase();

    var session = null;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) session = JSON.parse(raw);
    } catch (e0) { session = null; }

    var user = session && session.user ? session.user : null;
    var email = user && user.email ? String(user.email).toLowerCase() : '';
    var role = Object.prototype.hasOwnProperty.call(ROLE_BY_EMAIL, email) ? ROLE_BY_EMAIL[email] : null;
    var exp = session && session.expires_at ? Number(session.expires_at) : 0;
    var valid = !!(session && session.access_token && role && exp && (exp * 1000) > (Date.now() - 60000));
    var allowed = valid && (role === 'ADMIN' || (role === 'DP2' && DP2_ALLOWED[app] === 1));

    if (allowed) return;

    /* 세션 없음·만료·권한 밖(DP2가 IWAP·IRP 외 페이지 요청) → /env/ 대문 로그인으로 */
    try { document.documentElement.style.visibility = 'hidden'; } catch (e1) {}
    try { window.location.replace('/env/'); } catch (e2) { window.location.href = '/env/'; }
  } catch (e) { /* 가드 오류가 페이지 동작을 막지 않도록 */ }
})();
