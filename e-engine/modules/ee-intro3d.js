/* ============================================================================
   [2027-01-01] E-ENGINE · 3D 시네마틱 오프닝 (크레딧 0원 · 외부 CDN 0)
   · 홈 3D 마곡 토탈 뷰(start3D) 준비 완료 시 1회 자동 재생(생략 설정 시 미재생) · 상단 「▶ 오프닝」 수동 재생
   · 실제 Three.js r160 씬 카메라(T3 궤도 파라미터)를 Catmull-Rom(Hermite) 곡선으로 보간:
       01 · MAGOK DP2 (단지 전경) → 02 · WWT & UTILITY (폐수·약품탱크) → 03 · SAFETY & GAS (가스·화학·W1동·SLC동)
       → E-ENGINE 워드마크 → 기본 관제 시점(focusScaled) 무중단 안착
   · WebAudio 절제된 산업용 사운드(외부 파일 0 · 기본 음량 35 · MUTE · 생략) → localStorage ee_3d_intro_prefs_v1
   · SKIP ✕ / Esc 즉시 정리 · 오류/2D 폴백 시 즉시 메인 진입 · 임시 Three 리소스 0(추가 지오메트리 없음)
   ========================================================================== */
(function () {
  'use strict';
  if (window.__EEIntro3D) return;

  var PREF_KEY = 'ee_3d_intro_prefs_v1';
  var DUR = 5.9, DUR_RED = 1.05;
  var CAPS = [
    { k: 'c1', n: '01', t: 'MAGOK DP2', s: '마곡 DP2 사업장 · 3D 공정 트윈', a: 0.08, b: 1.40 },
    { k: 'c2', n: '02', t: 'WWT & UTILITY', s: '폐수처리장 · 수질 약품탱크 · 대기·UT', a: 1.50, b: 3.00 },
    { k: 'c3', n: '03', t: 'SAFETY & GAS', s: '가스·질소 · 화학물질 · W1동 · SLC동', a: 3.08, b: 4.24 }
  ];
  var LOGO_A = 4.36, LOGO_B = 5.16;

  var ST = { on: false, t0: 0, dur: DUR, reduced: false, raf: 0, ov: null, stage: null, audio: null,
    prefs: { mute: false, vol: 35, skip: false }, keys: null, capKey: '', autoPlayed: false, manualPending: false,
    keyH: null, src: 'auto', ends: 0, autoTimer: 0, paused: false, pauseAt: -1, tPause: 0 };

  /* ---------------------------------------------------------- helpers */
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)); }
  function prefsLoad() {
    var d = { mute: false, vol: 35, skip: false };
    try { var raw = localStorage.getItem(PREF_KEY); if (raw) { var o = JSON.parse(raw); if (o && typeof o === 'object') { d.mute = !!o.mute; d.vol = Math.round(clamp(o.vol, 0, 100)); d.skip = !!o.skip; } } } catch (e) {}
    return d;
  }
  function prefsSave() { try { localStorage.setItem(PREF_KEY, JSON.stringify({ mute: !!ST.prefs.mute, vol: Math.round(clamp(ST.prefs.vol, 0, 100)), skip: !!ST.prefs.skip })); } catch (e) {} }

  /* ---------------------------------------------------------- WebAudio (외부 파일 0) */
  function audioStart() {
    audioStop();
    if (ST.prefs.mute || ST.prefs.vol <= 0) return;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    var ctx = null; try { ctx = new AC(); } catch (e) { return; }
    try {
      if (ctx.state === 'suspended' && ctx.resume) { var pr = ctx.resume(); if (pr && pr.catch) pr.catch(function () {}); }
      var t = ctx.currentTime + 0.03, v0 = Math.max(0.0001, Math.min(1, ST.prefs.vol / 100));
      var dur = ST.reduced ? 1.1 : DUR + 0.25;
      var master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
      master.gain.setValueAtTime(0.0001, t);
      master.gain.linearRampToValueAtTime(v0, t + 0.5);
      master.gain.setValueAtTime(v0, t + Math.max(0.6, dur - 1.15));
      master.gain.linearRampToValueAtTime(0.0001, t + dur);
      var nodes = [master];
      /* 1) 저주파 서브 스윕 — 짙은 남색 산업 트윈의 묵직한 시작 */
      var o1 = ctx.createOscillator(), g1 = ctx.createGain(), lp = ctx.createBiquadFilter();
      o1.type = 'sine'; o1.frequency.setValueAtTime(44, t);
      o1.frequency.exponentialRampToValueAtTime(70, t + Math.min(1.8, dur * 0.5));
      o1.frequency.exponentialRampToValueAtTime(52, t + dur);
      lp.type = 'lowpass'; lp.frequency.value = 185;
      g1.gain.setValueAtTime(0.0001, t); g1.gain.linearRampToValueAtTime(0.8, t + 0.55);
      g1.gain.linearRampToValueAtTime(0.46, t + Math.max(0.8, dur - 1.6)); g1.gain.linearRampToValueAtTime(0.0001, t + dur);
      o1.connect(lp); lp.connect(g1); g1.connect(master); o1.start(t); o1.stop(t + dur + 0.05); nodes.push(o1, g1, lp);
      if (!ST.reduced) {
        /* 2) Act 2 상승 서브 — WWT 스윕 */
        var o2 = ctx.createOscillator(), g2 = ctx.createGain();
        o2.type = 'sine'; o2.frequency.setValueAtTime(56, t + 1.2); o2.frequency.exponentialRampToValueAtTime(88, t + 2.8);
        g2.gain.setValueAtTime(0.0001, t + 1.2); g2.gain.linearRampToValueAtTime(0.34, t + 2.2); g2.gain.linearRampToValueAtTime(0.0001, t + 3.9);
        o2.connect(g2); g2.connect(master); o2.start(t + 1.2); o2.stop(t + 4.0); nodes.push(o2, g2);
        /* 3) 절제된 데이터 스캔 노이즈 — SAFETY & GAS 구간 */
        try {
          var sr = ctx.sampleRate || 44100, len = Math.floor(sr * 1.4), buf = ctx.createBuffer(1, len, sr), ch = buf.getChannelData(0);
          for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
          var ns = ctx.createBufferSource(); ns.buffer = buf;
          var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
          bp.frequency.setValueAtTime(420, t + 2.9); bp.frequency.exponentialRampToValueAtTime(1500, t + 4.25);
          var ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t + 2.9); ng.gain.linearRampToValueAtTime(0.06, t + 3.3); ng.gain.linearRampToValueAtTime(0.0001, t + 4.3);
          ns.connect(bp); bp.connect(ng); ng.connect(master); ns.start(t + 2.9); ns.stop(t + 4.35); nodes.push(ns, bp, ng);
        } catch (eN) {}
      }
      /* 4) 워드마크 크리스탈 톤 */
      [523.25, 784.0, 1046.5].forEach(function (f, i) {
        var oc = ctx.createOscillator(), gc = ctx.createGain();
        oc.type = 'sine'; oc.frequency.value = f;
        var a = [0.055, 0.04, 0.026][i];
        var s0 = t + (ST.reduced ? 0.12 : 4.42) + i * 0.055;
        gc.gain.setValueAtTime(0.0001, s0); gc.gain.linearRampToValueAtTime(a, s0 + 0.35); gc.gain.linearRampToValueAtTime(0.0001, t + dur);
        oc.connect(gc); gc.connect(master); oc.start(s0 - 0.02); oc.stop(t + dur + 0.05); nodes.push(oc, gc);
      });
      ST.audio = { ctx: ctx, nodes: nodes, master: master };
    } catch (e) { try { ctx.close(); } catch (e2) {} ST.audio = null; }
  }
  function audioStop() {
    var a = ST.audio; ST.audio = null; if (!a) return;
    try { a.nodes.forEach(function (n) { try { if (n.stop) n.stop(0); } catch (e) {} try { if (n.disconnect) n.disconnect(); } catch (e2) {} }); } catch (e3) {}
    try { if (a.ctx && a.ctx.state !== 'closed' && a.ctx.close) { var p = a.ctx.close(); if (p && p.catch) p.catch(function () {}); } } catch (e4) {}
  }
  function audioVolApply() {
    var a = ST.audio; if (!a || !a.ctx || !a.master) return;
    try {
      var now = a.ctx.currentTime, g = ST.prefs.mute ? 0.0001 : Math.max(0.0001, ST.prefs.vol / 100);
      if (a.master.gain.cancelAndHoldAtTime) a.master.gain.cancelAndHoldAtTime(now); else a.master.gain.cancelScheduledValues(now);
      a.master.gain.setTargetAtTime(g, now, 0.05);
    } catch (e) {}
  }

  /* ---------------------------------------------------------- CSS (1회 주입) */
  function injectCss() {
    if (document.getElementById('ee-intro3d-css')) return;
    var s = document.createElement('style'); s.id = 'ee-intro3d-css';
    s.textContent = [
      '#stage3d.ee-cine-on .hud,#stage3d.ee-cine-on .ctl,#stage3d.ee-cine-on .hint3d,#stage3d.ee-cine-on .badge3d{opacity:0!important;pointer-events:none!important;transition:opacity .25s ease}',
      '.ee-cine{position:absolute;inset:0;z-index:45;overflow:hidden;color:#eaf3ff;opacity:0;transition:opacity .38s ease;background:radial-gradient(120% 100% at 50% 42%,rgba(4,10,24,.10) 0%,rgba(4,10,24,.30) 55%,rgba(3,8,18,.72) 100%);font-family:"Noto Sans KR","Malgun Gothic",system-ui,sans-serif}',
      '.ee-cine.on{opacity:1}',
      '.ee-cine.leaving{opacity:0;transition:opacity .32s ease}',
      '.ee-cine-scan{position:absolute;left:0;right:0;top:-30%;height:30%;pointer-events:none;background:linear-gradient(180deg,transparent 0%,rgba(120,190,255,.06) 55%,rgba(170,220,255,.22) 88%,rgba(120,190,255,.06) 100%);animation:eeCineScan 3.1s linear infinite}',
      '@keyframes eeCineScan{0%{transform:translateY(0)}100%{transform:translateY(440%)}}',
      '.ee-cine-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;pointer-events:none}',
      '.ee-cine-brand{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:900;letter-spacing:.14em;color:#dcecff;text-shadow:0 1px 8px rgba(0,0,0,.6);white-space:nowrap;min-width:0}',
      '.ee-cine-brand i{width:7px;height:7px;border-radius:50%;background:#7fc4ff;box-shadow:0 0 10px #7fc4ff;flex:none}',
      '.ee-cine-brand span{font-weight:600;letter-spacing:.06em;font-size:10px;color:#9fbde6;overflow:hidden;text-overflow:ellipsis}',
      '.ee-cine-ctl{display:flex;align-items:center;gap:5px;pointer-events:auto;flex:none}',
      '.ee-cine-btn{display:inline-flex;align-items:center;justify-content:center;min-height:28px !important;padding:0 9px;border-radius:8px;border:1px solid rgba(124,178,255,.4);background:rgba(6,15,32,.78);color:#dfeaff;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap}',
      '.ee-cine-btn:hover{border-color:#7fc4ff;color:#fff}',
      '.ee-cine-btn:focus-visible{outline:2px solid #7fc4ff;outline-offset:2px}',
      '.ee-cine-skip{border-color:rgba(255,210,63,.55);color:#ffe9a3}',
      '.ee-cine-vol{display:inline-flex;align-items:center}',
      '.ee-cine-vol input{width:74px !important;height:22px !important;min-height:0 !important;min-width:0 !important;accent-color:#7fc4ff;cursor:pointer}',
      '.ee-cine-volv{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10px;color:#b9d2f4;min-width:30px;text-align:right}',
      '.ee-cine-cap{position:absolute;left:14px;bottom:34px;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;max-width:calc(100% - 28px);opacity:0;transform:translateY(8px);transition:opacity .32s ease,transform .32s ease;text-shadow:0 2px 12px rgba(0,0,0,.75);pointer-events:none}',
      '.ee-cine-cap.on{opacity:1;transform:none}',
      '.ee-cine-cap .n{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:900;color:#ffd23f;letter-spacing:.08em}',
      '.ee-cine-cap .sep{color:#6f8db6;font-size:11px}',
      '.ee-cine-cap .t{font-size:clamp(13px,1.6vw,17px);font-weight:900;letter-spacing:.12em;color:#f2f8ff}',
      '.ee-cine-cap .s{flex-basis:100%;font-size:11px;font-weight:600;color:#a9c3e6;letter-spacing:.01em}',
      '.ee-cine-logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;opacity:0;transform:scale(.97);transition:opacity .4s ease,transform .5s ease;pointer-events:none;text-shadow:0 4px 26px rgba(0,0,0,.8);background:radial-gradient(52% 44% at 50% 50%,rgba(3,8,20,.55),rgba(3,8,20,0) 78%)}',
      '.ee-cine-logo.on{opacity:1;transform:none}',
      '.ee-cine-logo b{font-size:clamp(26px,4.6vw,50px);font-weight:900;letter-spacing:.18em;color:#f4f9ff;padding-left:.18em}',
      '.ee-cine-logo i{display:block;width:64px;height:2px;background:linear-gradient(90deg,transparent,#7fc4ff,transparent)}',
      '.ee-cine-logo span{font-size:clamp(10px,1.1vw,12.5px);font-weight:700;letter-spacing:.2em;color:#a9c9f2}',
      '.ee-cine-opt{position:absolute;right:12px;bottom:9px;display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;color:#b9cdea;cursor:pointer;pointer-events:auto;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap}',
      '.ee-cine-opt input{accent-color:#7fc4ff;width:14px !important;height:14px !important;min-height:0 !important;min-width:0 !important;margin:0;cursor:pointer}',
      '.ee-cine-prog{position:absolute;left:0;right:0;bottom:0;height:2px;background:rgba(120,170,255,.16);pointer-events:none}',
      '.ee-cine-prog i{display:block;height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#4f93ff,#7fc4ff,#cfe6ff)}',
      '@media(max-width:720px){',
      ' .ee-cine-top{padding:7px 8px;gap:4px}.ee-cine-brand span{display:none}.ee-cine-brand{font-size:10.5px}',
      ' .ee-cine-ctl{gap:3px}.ee-cine-btn{min-height:26px !important;padding:0 7px;font-size:10px}.ee-cine-vol input{width:46px !important}.ee-cine-volv{display:none}',
      ' .ee-cine-cap{left:10px;bottom:auto;top:44px;max-width:calc(100% - 20px)}.ee-cine-cap .s{font-size:10px}',
      ' .ee-cine-opt{right:8px;bottom:auto;top:98px;font-size:9.5px}',
      ' .ee-cine-prog{top:0;bottom:auto}',
      '}',
      '@media(prefers-reduced-motion:reduce){.ee-cine-scan{display:none}.ee-cine,.ee-cine-cap,.ee-cine-logo{transition:none}}',
      '#btnIntroTop{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 11px;border-radius:999px;border:1px solid rgba(127,196,255,.55);background:rgba(80,150,255,.14);color:#cfe6ff;font-size:12px;font-weight:800;white-space:nowrap}',
      '#btnIntroTop:hover{background:rgba(80,150,255,.26);color:#fff}',
      '@media(max-width:640px){#btnIntroTop{min-height:32px;font-size:11px;padding:0 9px}}',
      '@media print{.ee-cine{display:none!important}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------------------------------------------------------- overlay DOM */
  function overlayHtml() {
    var p = ST.prefs;
    return '<div class="ee-cine-scan" aria-hidden="true"></div>' +
      '<div class="ee-cine-top">' +
        '<div class="ee-cine-brand"><i></i>E-ENGINE<span>3D PROCESS TWIN · MAGOK DP2</span></div>' +
        '<div class="ee-cine-ctl">' +
          '<button type="button" class="ee-cine-btn" id="eeCineMute" data-eeintro="mute" data-testid="ee-cine-mute" aria-pressed="' + (p.mute ? 'true' : 'false') + '" title="' + (p.mute ? '소리 켜기' : '소리 끄기') + '" aria-label="' + (p.mute ? '소리 켜기' : '소리 끄기') + '">' + (p.mute ? '🔇' : '🔊') + '</button>' +
          '<label class="ee-cine-vol" title="오프닝 음량"><input type="range" id="eeCineVol" min="0" max="100" step="1" value="' + p.vol + '" data-eeintro="vol" data-testid="ee-cine-vol" aria-label="오프닝 음량"></label>' +
          '<span class="ee-cine-volv" id="eeCineVolV">' + p.vol + '%</span>' +
          '<button type="button" class="ee-cine-btn ee-cine-skip" id="eeCineSkip" data-eeintro="skip" data-testid="ee-cine-skip" title="건너뛰기 (Esc)" aria-label="오프닝 건너뛰기">건너뛰기 ✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="ee-cine-cap" id="eeCineCap" aria-live="off"><span class="n"></span><span class="sep">·</span><span class="t"></span><span class="s"></span></div>' +
      '<div class="ee-cine-logo" id="eeCineLogo" data-testid="ee-cine-logo"><b>E-ENGINE</b><i></i><span>MAGOK TOTAL ENGINE · 3D PROCESS TWIN</span></div>' +
      '<label class="ee-cine-opt" title="다음 방문부터 이 3D 오프닝을 생략합니다"><input type="checkbox" id="eeCineSkipChk" data-eeintro="skipnext" data-testid="ee-cine-skipnext"' + (p.skip ? ' checked' : '') + '> 다음부터 오프닝 생략</label>' +
      '<div class="ee-cine-prog" aria-hidden="true"><i id="eeCineProg"></i></div>';
  }
  function syncUi() {
    var p = ST.prefs;
    try {
      var mb = document.getElementById('eeCineMute'); if (mb) { mb.textContent = p.mute ? '🔇' : '🔊'; mb.setAttribute('aria-pressed', p.mute ? 'true' : 'false'); var tt = p.mute ? '소리 켜기' : '소리 끄기'; mb.setAttribute('title', tt); mb.setAttribute('aria-label', tt); }
      var v = document.getElementById('eeCineVol'); if (v && String(v.value) !== String(p.vol)) v.value = p.vol;
      var vv = document.getElementById('eeCineVolV'); if (vv) vv.textContent = p.vol + '%';
      var chk = document.getElementById('eeCineSkipChk'); if (chk) chk.checked = !!p.skip;
    } catch (e) {}
  }

  /* ---------------------------------------------------------- Catmull-Rom(Hermite, 비균일 knots) in 6D pose space */
  /* pose = [tx, ty, tz, dist, yaw, pitch] */
  function poseAt(keys, t) {
    var n = keys.length, i, d;
    if (t <= keys[0].t) return keys[0].p.slice();
    if (t >= keys[n - 1].t) return keys[n - 1].p.slice();
    i = 0; while (i < n - 2 && t > keys[i + 1].t) i++;
    var t0 = keys[i].t, t1 = keys[i + 1].t, h = Math.max(1e-4, t1 - t0), s = (t - t0) / h;
    var s2 = s * s, s3 = s2 * s;
    var h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    var out = [];
    for (d = 0; d < 6; d++) {
      var p0 = keys[i].p[d], p1 = keys[i + 1].p[d];
      var m0 = (i <= 0) ? 0 : ((keys[i + 1].p[d] - keys[i - 1].p[d]) / Math.max(1e-4, keys[i + 1].t - keys[i - 1].t)) * h;
      var m1 = (i + 1 >= n - 1) ? 0 : ((keys[i + 2].p[d] - keys[i].p[d]) / Math.max(1e-4, keys[i + 2].t - keys[i].t)) * h;
      out.push(h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1);
    }
    return out;
  }
  function buildKeys() {
    var api = window.__EE_3D; if (!api || !api.cam || !api.home) return null;
    var c0 = api.cam(); if (!c0) return null;
    var g = api.home(); if (!g) return null;
    var asp = c0.aspect || 1.7;
    var ds = Math.max(1, 1.75 / asp);
    return [
      { t: 0.00, p: [0, 3.0, 5.0, 82 * ds, -0.85, 0.32] },        /* 01 · MAGOK DP2 — 단지 전경 (전면 좌측 상공) */
      { t: 1.55, p: [-10.6, 2.0, -5.0, 24 * ds, -2.15, 0.30] },   /* 02 · WWT & UTILITY — 남서측에서 집수조·반응조 클로즈업 */
      { t: 2.55, p: [9, 1.9, -5.0, 23 * ds, -2.95, 0.32] },        /* 폐수처리장 남측 돌리 — 응집·침전 → 여과 → 탈수 → 방류수조 */
      { t: 3.30, p: [2, 2.6, 9.0, 21 * ds, -3.75, 0.48] },         /* 03 · SAFETY & GAS — 약품탱크·가스저장소·LN2·스크러버 */
      { t: 4.10, p: [2, 4.6, 20.5, 26 * ds, -4.65, 0.42] },        /* W1동 · SLC동 (동측 상공) */
      { t: 5.00, p: [0, 3.4, 11.0, 50 * ds, -5.25, 0.47] },        /* 워드마크 와이드 */
      { t: DUR, p: [g.tx, g.ty, g.tz, g.dist, g.yaw - Math.PI * 2, g.pitch] } /* 기본 관제 시점 무중단 안착(연속 yaw) */
    ];
  }

  /* ---------------------------------------------------------- timeline UI */
  function updateUi(t) {
    var cap = document.getElementById('eeCineCap'), lg = document.getElementById('eeCineLogo'), pr = document.getElementById('eeCineProg');
    if (pr) pr.style.transform = 'scaleX(' + Math.max(0, Math.min(1, t / ST.dur)).toFixed(4) + ')';
    if (ST.reduced) { if (lg) lg.classList.toggle('on', t >= 0.05 && t < ST.dur - 0.32); if (cap) cap.classList.remove('on'); return; }
    var cur = null;
    for (var i = 0; i < CAPS.length; i++) if (t >= CAPS[i].a && t < CAPS[i].b) { cur = CAPS[i]; break; }
    if (cur) {
      if (ST.capKey !== cur.k) {
        ST.capKey = cur.k;
        if (cap) { cap.querySelector('.n').textContent = cur.n; cap.querySelector('.t').textContent = cur.t; cap.querySelector('.s').textContent = cur.s; }
      }
      if (cap) cap.classList.add('on');
    } else if (cap) cap.classList.remove('on');
    if (lg) lg.classList.toggle('on', t >= LOGO_A && t < LOGO_B);
  }

  /* ---------------------------------------------------------- start / tick / end */
  function onTick(now) {
    if (!ST.on || ST.paused) return;
    ST.raf = requestAnimationFrame(onTick);
    try {
      var ov = ST.ov, api = window.__EE_3D;
      if (!ov || !ov.isConnected || !api || !api.cam) { abort(); return; }
      var c = api.cam(); if (!c) { abort(); return; }
      var t = (now - ST.t0) / 1000; if (!(t >= 0)) t = 0;
      if (ST.pauseAt >= 0 && t >= ST.pauseAt) {
        t = ST.pauseAt; ST.paused = true; ST.tPause = t;
        if (!ST.reduced && ST.keys) { var ph = poseAt(ST.keys, t); api.cam({ tx: ph[0], ty: ph[1], tz: ph[2], dist: ph[3], yaw: ph[4], pitch: ph[5] }); }
        updateUi(t); return;
      }
      if (!ST.reduced && ST.keys) {
        var p = poseAt(ST.keys, t);
        api.cam({ tx: p[0], ty: p[1], tz: p[2], dist: p[3], yaw: p[4], pitch: p[5] });
      }
      updateUi(t);
      if (t >= ST.dur) finish();
    } catch (e) { try { console.warn('ee-intro', e); } catch (e0) {} abort(); }
  }
  function start(src) {
    if (ST.on) return false;
    try {
      if (!window.__EE_3D || !window.__EE_3D.cam) return false;
      var stage = document.getElementById('stage3d'); if (!stage) return false;
      if (window.__EE_3D.is2d && window.__EE_3D.is2d()) return false;
      var c0 = window.__EE_3D.cam(); if (!c0) return false;
      ST.prefs = prefsLoad();
      injectCss();
      ST.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      ST.keys = ST.reduced ? null : buildKeys();
      if (!ST.reduced && !ST.keys) return false;
      ST.ov = null; ST.capKey = '';
      var old = document.getElementById('eeCineOv'); if (old && old.parentNode) old.parentNode.removeChild(old);
      var ov = document.createElement('div'); ov.className = 'ee-cine'; ov.id = 'eeCineOv'; ov.setAttribute('data-testid', 'ee-cine');
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'E-ENGINE 3D 시네마틱 오프닝');
      ov.innerHTML = overlayHtml();
      stage.appendChild(ov);
      ST.ov = ov; ST.stage = stage;
      ST.dur = ST.reduced ? DUR_RED : DUR;
      ST.t0 = nowMs(); ST.on = true; ST.src = src || 'auto'; ST.paused = false;
      stage.classList.add('ee-cine-on');
      /* 이벤트 — 오버레이 내부 위임 */
      ov.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-eeintro]') : null; if (!t) return;
        var k = t.getAttribute('data-eeintro');
        if (k === 'skip') { e.preventDefault(); e.stopPropagation(); skip(); }
        else if (k === 'mute') { e.preventDefault(); e.stopPropagation(); toggleMute(); }
      });
      ov.addEventListener('input', function (e) {
        var t = e.target; if (!t || t.getAttribute('data-eeintro') !== 'vol') return;
        setVol(t.value);
      });
      ov.addEventListener('change', function (e) {
        var t = e.target; if (!t || t.getAttribute('data-eeintro') !== 'skipnext') return;
        ST.prefs.skip = !!t.checked; prefsSave();
      });
      ST.keyH = function (e) { if (e.key === 'Escape' && ST.on) { try { e.preventDefault(); e.stopPropagation(); } catch (e0) {} skip(); } };
      document.addEventListener('keydown', ST.keyH, true);
      try { audioStart(); } catch (eA) {}
      requestAnimationFrame(function () { if (ST.ov) ST.ov.classList.add('on'); });
      ST.raf = requestAnimationFrame(onTick);
      return true;
    } catch (e) { abort(); return false; }
  }
  function teardown(instant) {
    audioStop();
    if (ST.raf) { try { cancelAnimationFrame(ST.raf); } catch (e) {} ST.raf = 0; }
    if (ST.keyH) { try { document.removeEventListener('keydown', ST.keyH, true); } catch (e2) {} ST.keyH = null; }
    if (ST.stage) { try { ST.stage.classList.remove('ee-cine-on'); } catch (e3) {} }
    var ov = ST.ov;
    ST.ov = null; ST.stage = null; ST.keys = null; ST.on = false; ST.capKey = '';
    if (ov) {
      if (instant || !ov.isConnected) { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e4) {} }
      else { try { ov.classList.remove('on'); ov.classList.add('leaving'); } catch (e5) {} setTimeout(function () { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e6) {} }, 240); }
    }
  }
  function settleHome() {
    try {
      var api = window.__EE_3D; if (!api || !api.home || !api.cam) return;
      var g = api.home(); if (g) api.cam({ tx: g.tx, ty: g.ty, tz: g.tz, dist: g.dist, yaw: g.yaw, pitch: g.pitch });
    } catch (e) {}
  }
  function finish() { if (!ST.on) return; settleHome(); teardown(false); }
  function skip() { if (!ST.on) return; settleHome(); teardown(false); }
  function abort() { if (!ST.on) { try { var o = document.getElementById('eeCineOv'); if (o && o.parentNode) o.parentNode.removeChild(o); } catch (e0) {} return; } settleHome(); teardown(true); }
  function toggleMute() { ST.prefs.mute = !ST.prefs.mute; prefsSave(); syncUi(); audioVolApply(); }
  function setVol(v) { ST.prefs.vol = Math.round(clamp(v, 0, 100)); prefsSave(); syncUi(); audioVolApply(); }

  /* 3D 준비 완료 훅(start3D 끝) + 3D 뷰 진입 1회 자동 재생 */
  function onReady() {
    try {
      injectCss();
      if (ST.on) return;
      ST.prefs = prefsLoad();
      if (ST.manualPending) {
        clearTimeout(ST.autoTimer);
        ST.autoTimer = setTimeout(function () { ST.manualPending = false; try { if (!ST.on) start('manual'); } catch (e) {} }, 60);
        return;
      }
      if (ST.autoPlayed) return;
      if (ST.prefs.skip) return;
      ST.autoPlayed = true;
      /* 3D 첫 프레임이 그려진 다음에 시작 */
      clearTimeout(ST.autoTimer);
      ST.autoTimer = setTimeout(function () {
        try { if (!ST.on && window.__EE_3D && !(window.__EE_3D.is2d && window.__EE_3D.is2d())) start('auto'); } catch (e) {}
      }, 120);
    } catch (e) {}
  }

  /* 수동 재생 — 홈이 아니면 홈으로 이동 후 3D 준비되면 재생 */
  function playManual() {
    try {
      ST.prefs = prefsLoad();
      if (ST.on) return true;
      var st = window.__EE_STATE || (window.__EE && window.__EE.STATE);
      var onHome = st && st.view === 'home' && document.getElementById('stage3d');
      if (onHome && window.__EE_3D && !(window.__EE_3D.is2d && window.__EE_3D.is2d())) {
        try { var sg = document.getElementById('stage3d'); if (sg && sg.scrollIntoView) { var r = sg.getBoundingClientRect(); if (r.top < 0 || r.bottom > (window.innerHeight || 0)) sg.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } catch (eS) {}
        if (start('manual')) return true;
      }
      ST.manualPending = true; ST.autoPlayed = true;
      if (!onHome) { try { var acts = window.__EE_ACTS; if (acts && acts['nav']) acts['nav'](null, 'home'); } catch (eN) {} }
      /* 3D가 준비되지 않았으면(2D 폴백·초기화 중) 잠시 후 재시도 */
      var tries = 0;
      var tm = setInterval(function () {
        tries++;
        if (!ST.manualPending || ST.on || tries > 24) { clearInterval(tm); ST.manualPending = false; return; }
        if (window.__EE_3D && !(window.__EE_3D.is2d && window.__EE_3D.is2d()) && document.getElementById('stage3d')) {
          ST.manualPending = false; clearInterval(tm); start('manual');
        }
      }, 150);
      return true;
    } catch (e) { return false; }
  }

  /* 상태(테스트·검증용) */
  function state() {
    var api = window.__EE_3D; var c = null; try { c = api && api.cam ? api.cam() : null; } catch (e) {}
    var cap = document.getElementById('eeCineCap'), lg = document.getElementById('eeCineLogo');
    return { on: ST.on, t: ST.on ? +(ST.paused ? ST.tPause : ((nowMs() - ST.t0) / 1000)).toFixed(2) : 0, dur: ST.dur, reduced: ST.reduced, src: ST.src, paused: ST.paused,
      phase: ST.capKey, capOn: !!(cap && cap.classList.contains('on')), capText: cap ? cap.textContent : '',
      logoOn: !!(lg && lg.classList.contains('on')), overlay: !!(ST.ov || document.getElementById('eeCineOv')), overlayDom: !!document.getElementById('eeCineOv'),
      audio: ST.audio ? { state: ST.audio.ctx ? ST.audio.ctx.state : null, nodes: ST.audio.nodes.length } : null,
      prefs: { mute: ST.prefs.mute, vol: ST.prefs.vol, skip: ST.prefs.skip }, autoPlayed: ST.autoPlayed, cam: c };
  }
  function reset() { try { abort(); ST.autoPlayed = false; ST.manualPending = false; ST.paused = false; ST.pauseAt = -1; } catch (e) {} }
  /* QA/검수용 — 지정 시각에서 프레임 고정(스크린샷)·재개 */
  function hold(sec) { ST.pauseAt = (sec == null) ? -1 : Number(sec); if (ST.paused && ST.pauseAt >= 0) { ST.paused = false; ST.t0 = nowMs() - ST.pauseAt * 1000; ST.raf = requestAnimationFrame(onTick); } }
  function resume() { if (ST.paused) { ST.paused = false; ST.pauseAt = -1; ST.t0 = nowMs() - (ST.tPause || 0) * 1000; ST.raf = requestAnimationFrame(onTick); } }

  window.__EEIntro3D = { onReady: onReady, start: start, skip: skip, play: playManual, state: state, reset: reset, hold: hold, resume: resume, prefs: prefsLoad };
  /* 상단 「▶ 오프닝」 버튼 액션 등록 */
  function regAct() {
    try { if (window.__EE_ACTS && !window.__EE_ACTS['ee-intro']) window.__EE_ACTS['ee-intro'] = function () { playManual(); }; } catch (e) {}
  }
  injectCss(); regAct();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', regAct);
})();
