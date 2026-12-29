/* ══════════════════════════════════════════════════════════════════════════
   env 하위 페이지 인증 가드 (2026-12-27 · P0-1 위조 세션 우회 차단)
   · GitHub Pages(onenieks-maker.github.io/env/…)로 직접 URL 접속할 때
     Supabase 세션(suviol.env.auth.v1 · 대문 /env/ 로그인)을 서버에서 검증한다.
   · localStorage 의 expires_at · user.email 은 위조 가능하므로 신뢰하지 않고,
     Supabase Auth `/auth/v1/user` 에 access_token 으로 실제 사용자 조회(GET)한
     서버 응답의 email 로만 ADMIN / DP2 권한을 판정한다.
       - ADMIN: 전체 경로 허용
       - DP2  : iwap/ · irp/ · e-engine/ 세 경로만 허용 (서버 응답 이메일 기준)
   · 세션 없음 · 만료 · 토큰 위조(401/403) · 네트워크 실패 · 권한 밖 경로 →
     즉시 문서를 숨기고 /env/ 대문 로그인으로 되돌린다(fail-closed).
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
    var SUPABASE_URL = 'https://wsyeldyjszjinhbbieyl.supabase.co';
    var SUPABASE_ANON_KEY = 'sb_publishable_FlBXNy5Py_G6BbibembMbA_s4k53EHf';
    var ROLE_BY_EMAIL = { 'admin@suviol.local': 'ADMIN', 'dp2@suviol.local': 'DP2' };
    var DP2_ALLOWED = { iwap: 1, irp: 1, 'e-engine': 1 };
    var VERIFY_TIMEOUT_MS = 9000;

    var seg = path.split('/');                       /* ['', 'env', 'iwap', ...] */
    var app = String(seg[2] || '').toLowerCase();

    /* 검증 전까지 문서를 숨긴다(위조 세션으로 잠깐이라도 내용이 보이지 않게) */
    try { document.documentElement.style.visibility = 'hidden'; } catch (e0) {}

    function block() {
      try { document.documentElement.style.visibility = 'hidden'; } catch (e1) {}
      try { window.location.replace('/env/'); } catch (e2) { window.location.href = '/env/'; }
    }
    function allow() {
      try { document.documentElement.style.visibility = ''; } catch (e1) {}
      try { document.documentElement.setAttribute('data-env-verified', '1'); } catch (e2) {}
      try { document.dispatchEvent(new CustomEvent('env:auth-verified')); } catch (e3) {}
    }

    var session = null;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) session = JSON.parse(raw);
    } catch (e4) { session = null; }

    var token = (session && session.access_token) ? String(session.access_token) : '';
    var exp = (session && session.expires_at) ? Number(session.expires_at) : 0;

    /* 토큰 없음 · 만료 → 서버 요청 없이 즉시 차단 */
    if (!token || !exp || (exp * 1000) <= (Date.now() - 60000)) { block(); return; }
    if (typeof window.fetch !== 'function') { block(); return; }

    /* 서버 검증 — Supabase Auth /auth/v1/user (위조·폐기 토큰은 401/403) */
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e5) {} }, VERIFY_TIMEOUT_MS) : null;
    var opts = {
      method: 'GET', cache: 'no-store', credentials: 'omit',
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    };
    if (ctl) opts.signal = ctl.signal;

    window.fetch(SUPABASE_URL + '/auth/v1/user', opts).then(function (res) {
      if (tm) clearTimeout(tm);
      if (!res || !res.ok) { block(); return; }
      return res.json().then(function (user) {
        /* 권한은 서버가 확인한 사용자 email 로만 판정한다(localStorage user 객체 불신) */
        var email = (user && user.email) ? String(user.email).trim().toLowerCase() : '';
        var role = Object.prototype.hasOwnProperty.call(ROLE_BY_EMAIL, email) ? ROLE_BY_EMAIL[email] : null;
        var allowed = !!role && (role === 'ADMIN' || (role === 'DP2' && DP2_ALLOWED[app] === 1));
        if (allowed) allow(); else block();
      });
    }).catch(function () {
      if (tm) clearTimeout(tm);
      block();
    });
  } catch (e) { /* 가드 오류가 페이지 동작을 막지 않도록 */ }
})();
