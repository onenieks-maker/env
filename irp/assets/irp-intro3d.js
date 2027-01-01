/* ============================================================================
   [2027-01-01] IRP · 3D 브리핑 오프닝 (크레딧 0원 · 외부 CDN 0 · Three.js r160 재사용)
   · IRP 3D 사업장 디지털 트윈(#hmiStage · M3) / 3D 위험성 히트맵(#heatStage · HEAT) 카메라를
     Catmull-Rom(Hermite) 곡선으로 보간하는 4.6초 실시간 브리핑 인트로
       01 전체 구역 → 02 폐수 약품탱크·화학물질 저장소 → 03 가스저장소·액화질소탱크(LN2 안전밸브)
       → IRP 워드마크 → 기본 3D 시점 무중단 안착
   · 실제 구역명만 사용(허구 수치 없음) · WebAudio 절제된 톤(기본 35 · MUTE · 생략)
     localStorage irp_3d_intro_prefs_v1 · SKIP ✕ / Esc · 오류/폴백 시 즉시 메인 유지
   ========================================================================== */
(function () {
  'use strict';
  if (window.__IRPIntro3D) return;

  var PREF_KEY = 'irp_3d_intro_prefs_v1';
  var DUR = 4.6, DUR_RED = 1.0;
  var CAPS = [
    { k: 'c1', n: '01', t: '전체 구역', s: '마곡 DP2 · 13개 구역 3D 위험성평가', a: 0.05, b: 0.98 },
    { k: 'c2', n: '02', t: '폐수 약품탱크 · 화학물질 저장소', s: '누출·화상 · LOTO 에너지 차단', a: 1.06, b: 1.96 },
    { k: 'c3', n: '03', t: '가스저장소 · 액화질소탱크', s: '안전밸브 · 가스 감지·차단', a: 2.06, b: 3.44 }
  ];
  var LOGO_A = 3.52, LOGO_B = 4.12;

  var ST = { on: false, kind: '', t0: 0, dur: DUR, reduced: false, raf: 0, ov: null, stage: null, audio: null,
    prefs: { mute: false, vol: 35, skip: false }, keys: null, capKey: '', autoPlayed: false, manualTry: 0,
    keyH: null, src: 'auto', pollT: 0, paused: false, pauseAt: -1, tPause: 0 };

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
      var dur = ST.reduced ? 1.05 : DUR + 0.25;
      var master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
      master.gain.setValueAtTime(0.0001, t); master.gain.linearRampToValueAtTime(v0, t + 0.42);
      master.gain.setValueAtTime(v0, t + Math.max(0.55, dur - 0.95)); master.gain.linearRampToValueAtTime(0.0001, t + dur);
      var nodes = [master];
      /* 1) 딥 틸 서브 */
      var o1 = ctx.createOscillator(), g1 = ctx.createGain(), lp = ctx.createBiquadFilter();
      o1.type = 'sine'; o1.frequency.setValueAtTime(52, t); o1.frequency.exponentialRampToValueAtTime(78, t + Math.min(1.3, dur * 0.45)); o1.frequency.exponentialRampToValueAtTime(56, t + dur);
      lp.type = 'lowpass'; lp.frequency.value = 200;
      g1.gain.setValueAtTime(0.0001, t); g1.gain.linearRampToValueAtTime(0.72, t + 0.4); g1.gain.linearRampToValueAtTime(0.42, t + Math.max(0.7, dur - 1.2)); g1.gain.linearRampToValueAtTime(0.0001, t + dur);
      o1.connect(lp); lp.connect(g1); g1.connect(master); o1.start(t); o1.stop(t + dur + 0.05); nodes.push(o1, g1, lp);
      if (!ST.reduced) {
        /* 2) 구역 전환 브리핑 펄스 */
        var o2 = ctx.createOscillator(), g2 = ctx.createGain();
        o2.type = 'triangle'; o2.frequency.setValueAtTime(240, t + 1.0); o2.frequency.exponentialRampToValueAtTime(330, t + 1.5); o2.frequency.setValueAtTime(240, t + 1.95); o2.frequency.exponentialRampToValueAtTime(360, t + 2.5);
        g2.gain.setValueAtTime(0.0001, t + 1.0); g2.gain.linearRampToValueAtTime(0.045, t + 1.2); g2.gain.linearRampToValueAtTime(0.02, t + 1.9); g2.gain.linearRampToValueAtTime(0.055, t + 2.2); g2.gain.linearRampToValueAtTime(0.0001, t + 3.35);
        o2.connect(g2); g2.connect(master); o2.start(t + 1.0); o2.stop(t + 3.4); nodes.push(o2, g2);
        /* 3) 데이터 스캔 노이즈 */
        try {
          var sr = ctx.sampleRate || 44100, len = Math.floor(sr * 1.1), buf = ctx.createBuffer(1, len, sr), ch = buf.getChannelData(0);
          for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
          var ns = ctx.createBufferSource(); ns.buffer = buf;
          var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
          bp.frequency.setValueAtTime(520, t + 2.0); bp.frequency.exponentialRampToValueAtTime(1300, t + 3.1);
          var ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t + 2.0); ng.gain.linearRampToValueAtTime(0.05, t + 2.35); ng.gain.linearRampToValueAtTime(0.0001, t + 3.15);
          ns.connect(bp); bp.connect(ng); ng.connect(master); ns.start(t + 2.0); ns.stop(t + 3.2); nodes.push(ns, bp, ng);
        } catch (eN) {}
      }
      /* 4) 워드마크 톤 */
      [587.33, 880.0, 1174.66].forEach(function (f, i) {
        var oc = ctx.createOscillator(), gc = ctx.createGain();
        oc.type = 'sine'; oc.frequency.value = f;
        var a = [0.05, 0.036, 0.024][i];
        var s0 = t + (ST.reduced ? 0.1 : 3.55) + i * 0.05;
        gc.gain.setValueAtTime(0.0001, s0); gc.gain.linearRampToValueAtTime(a, s0 + 0.3); gc.gain.linearRampToValueAtTime(0.0001, t + dur);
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
    if (document.getElementById('irp-intro3d-css')) return;
    var s = document.createElement('style'); s.id = 'irp-intro3d-css';
    s.textContent = [
      '.hmi-stage.irp-cine-on .hmi-legend,.hmi-stage.irp-cine-on .hmi-fallback,.heat-stage.irp-cine-on .heat-legend,.heat-stage.irp-cine-on .heat-ctl,.heat-stage.irp-cine-on .heat-hint,.heat-stage.irp-cine-on .heat-grade{opacity:0!important;pointer-events:none!important;transition:opacity .25s ease}',
      '.irp-cine{position:absolute;inset:0;z-index:45;overflow:hidden;color:#ecfdf5;opacity:0;transition:opacity .36s ease;background:radial-gradient(120% 100% at 50% 42%,rgba(3,16,13,.10) 0%,rgba(3,16,13,.32) 55%,rgba(2,11,9,.76) 100%);font-family:"Noto Sans KR","Malgun Gothic",system-ui,sans-serif}',
      '.irp-cine.on{opacity:1}',
      '.irp-cine.leaving{opacity:0;transition:opacity .24s ease}',
      '.irp-cine-scan{position:absolute;left:0;right:0;top:-30%;height:30%;pointer-events:none;background:linear-gradient(180deg,transparent 0%,rgba(52,211,153,.06) 55%,rgba(125,240,208,.22) 88%,rgba(52,211,153,.06) 100%);animation:irpCineScan 2.8s linear infinite}',
      '@keyframes irpCineScan{0%{transform:translateY(0)}100%{transform:translateY(440%)}}',
      '.irp-cine-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;pointer-events:none}',
      '.irp-cine-brand{display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:900;letter-spacing:.14em;color:#d9fbef;text-shadow:0 1px 8px rgba(0,0,0,.6);white-space:nowrap;min-width:0}',
      '.irp-cine-brand i{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 10px #34d399;flex:none}',
      '.irp-cine-brand span{font-weight:600;letter-spacing:.06em;font-size:10px;color:#8fd6c0;overflow:hidden;text-overflow:ellipsis}',
      '.irp-cine-ctl{display:flex;align-items:center;gap:5px;pointer-events:auto;flex:none}',
      '.irp-cine-btn{display:inline-flex;align-items:center;justify-content:center;min-height:28px !important;padding:0 9px;border-radius:8px;border:1px solid rgba(52,211,153,.45);background:rgba(4,18,15,.8);color:#d9fbef;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap}',
      '.irp-cine-btn:hover{border-color:#34d399;color:#fff}',
      '.irp-cine-btn:focus-visible{outline:2px solid #34d399;outline-offset:2px}',
      '.irp-cine-skip{border-color:rgba(245,165,36,.6);color:#ffe2ae}',
      '.irp-cine-vol{display:inline-flex;align-items:center}',
      '.irp-cine-vol input{width:74px !important;height:22px !important;min-height:0 !important;min-width:0 !important;accent-color:#34d399;cursor:pointer}',
      '.irp-cine-volv{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:10px;color:#a9e3d0;min-width:30px;text-align:right}',
      '.irp-cine-cap{position:absolute;left:14px;bottom:34px;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;max-width:calc(100% - 28px);opacity:0;transform:translateY(8px);transition:opacity .3s ease,transform .3s ease;text-shadow:0 2px 12px rgba(0,0,0,.78);pointer-events:none}',
      '.irp-cine-cap.on{opacity:1;transform:none}',
      '.irp-cine-cap .n{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:900;color:#34d399;letter-spacing:.08em}',
      '.irp-cine-cap .sep{color:#5f9e8c;font-size:11px}',
      '.irp-cine-cap .t{font-size:clamp(13px,1.6vw,17px);font-weight:900;letter-spacing:.06em;color:#f2fffa}',
      '.irp-cine-cap .s{flex-basis:100%;font-size:11px;font-weight:600;color:#a5d8c8;letter-spacing:.01em}',
      '.irp-cine-logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;opacity:0;transform:scale(.97);transition:opacity .36s ease,transform .46s ease;pointer-events:none;text-shadow:0 4px 26px rgba(0,0,0,.8);background:radial-gradient(52% 44% at 50% 50%,rgba(2,12,10,.58),rgba(2,12,10,0) 78%)}',
      '.irp-cine-logo.on{opacity:1;transform:none}',
      '.irp-cine-logo b{font-size:clamp(28px,4.6vw,50px);font-weight:900;letter-spacing:.2em;color:#f2fffa;padding-left:.2em}',
      '.irp-cine-logo i{display:block;width:64px;height:2px;background:linear-gradient(90deg,transparent,#34d399,transparent)}',
      '.irp-cine-logo span{font-size:clamp(10px,1.1vw,12.5px);font-weight:700;letter-spacing:.2em;color:#9fe0cb}',
      '.irp-cine-opt{position:absolute;right:12px;bottom:9px;display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;color:#b7e3d6;cursor:pointer;pointer-events:auto;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap}',
      '.irp-cine-opt input{accent-color:#34d399;width:14px !important;height:14px !important;min-height:0 !important;min-width:0 !important;margin:0;cursor:pointer}',
      '.irp-cine-prog{position:absolute;left:0;right:0;bottom:0;height:2px;background:rgba(52,211,153,.16);pointer-events:none}',
      '.irp-cine-prog i{display:block;height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#1f9c78,#34d399,#b8f5e0)}',
      '@media(max-width:720px){',
      ' .irp-cine-top{padding:7px 8px;gap:4px}.irp-cine-brand span{display:none}.irp-cine-brand{font-size:10.5px}',
      ' .irp-cine-ctl{gap:3px}.irp-cine-btn{min-height:26px !important;padding:0 7px;font-size:10px}.irp-cine-vol input{width:46px !important}.irp-cine-volv{display:none}',
      ' .irp-cine-cap{left:10px;bottom:auto;top:44px;max-width:calc(100% - 20px)}.irp-cine-cap .s{font-size:10px}',
      ' .irp-cine-opt{right:8px;bottom:auto;top:86px;font-size:9.5px}',
      ' .irp-cine-prog{top:0;bottom:auto}',
      '}',
      '@media(prefers-reduced-motion:reduce){.irp-cine-scan{display:none}.irp-cine,.irp-cine-cap,.irp-cine-logo{transition:none}}',
      '#hmiIntroBtn{border-color:rgba(52,211,153,.6);color:#9ff0d4;font-weight:800}',
      '#heatIntroBtn{border-color:rgba(52,211,153,.6);color:#9ff0d4;font-weight:800}',
      '@media(max-width:640px){',
      ' #hmiIntroBtn .lbl-long{display:none}',
      ' .hmi-ctl #hmiIntroBtn{flex:1.25 1 0;color:#9ff0d4;border-color:rgba(52,211,153,.6)}',
      '}',
      '@media print{.irp-cine{display:none!important}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------------------------------------------------------- overlay DOM */
  function overlayHtml() {
    var p = ST.prefs;
    return '<div class="irp-cine-scan" aria-hidden="true"></div>' +
      '<div class="irp-cine-top">' +
        '<div class="irp-cine-brand"><i></i>IRP<span>3D RISK DIGITAL TWIN · MAKOK DP2</span></div>' +
        '<div class="irp-cine-ctl">' +
          '<button type="button" class="irp-cine-btn" id="irpCineMute" data-irpintro="mute" data-testid="irp-cine-mute" aria-pressed="' + (p.mute ? 'true' : 'false') + '" title="' + (p.mute ? '소리 켜기' : '소리 끄기') + '" aria-label="' + (p.mute ? '소리 켜기' : '소리 끄기') + '">' + (p.mute ? '🔇' : '🔊') + '</button>' +
          '<label class="irp-cine-vol" title="브리핑 음량"><input type="range" id="irpCineVol" min="0" max="100" step="1" value="' + p.vol + '" data-irpintro="vol" data-testid="irp-cine-vol" aria-label="브리핑 음량"></label>' +
          '<span class="irp-cine-volv" id="irpCineVolV">' + p.vol + '%</span>' +
          '<button type="button" class="irp-cine-btn irp-cine-skip" id="irpCineSkip" data-irpintro="skip" data-testid="irp-cine-skip" title="건너뛰기 (Esc)" aria-label="브리핑 오프닝 건너뛰기">건너뛰기 ✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="irp-cine-cap" id="irpCineCap" aria-live="off"><span class="n"></span><span class="sep">·</span><span class="t"></span><span class="s"></span></div>' +
      '<div class="irp-cine-logo" id="irpCineLogo" data-testid="irp-cine-logo"><b>IRP</b><i></i><span>Identify · Assess · Prevent</span></div>' +
      '<label class="irp-cine-opt" title="다음 방문부터 이 3D 브리핑 오프닝을 생략합니다"><input type="checkbox" id="irpCineSkipChk" data-irpintro="skipnext" data-testid="irp-cine-skipnext"' + (p.skip ? ' checked' : '') + '> 다음부터 오프닝 생략</label>' +
      '<div class="irp-cine-prog" aria-hidden="true"><i id="irpCineProg"></i></div>';
  }
  function syncUi() {
    var p = ST.prefs;
    try {
      var mb = document.getElementById('irpCineMute'); if (mb) { mb.textContent = p.mute ? '🔇' : '🔊'; mb.setAttribute('aria-pressed', p.mute ? 'true' : 'false'); var tt = p.mute ? '소리 켜기' : '소리 끄기'; mb.setAttribute('title', tt); mb.setAttribute('aria-label', tt); }
      var v = document.getElementById('irpCineVol'); if (v && String(v.value) !== String(p.vol)) v.value = p.vol;
      var vv = document.getElementById('irpCineVolV'); if (vv) vv.textContent = p.vol + '%';
      var chk = document.getElementById('irpCineSkipChk'); if (chk) chk.checked = !!p.skip;
    } catch (e) {}
  }

  /* ---------------------------------------------------------- 3D 어댑터 (HMI/M3 · HEAT) */
  function hmiCamGet() {
    try {
      var H = window.__IRP_HMI; if (!H || !H.cam || !H.metrics) return null;
      var m = H.metrics(); if (!m || !m.is3d) return null;
      var cv = document.getElementById('hmiCanvas'); if (!cv || !cv.isConnected) return null;
      var c = H.cam(); if (!c || !c.target) return null;
      return { tx: c.target.x, ty: c.target.y, tz: c.target.z, dist: c.dist, yaw: c.yaw, pitch: c.pitch,
        aspect: Math.max(0.2, (cv.clientWidth || 4) / Math.max(1, cv.clientHeight || 3)) };
    } catch (e) { return null; }
  }
  function hmiCamSet(p) {
    try {
      var H = window.__IRP_HMI; if (!H || !H.cam) return;
      if (H.state && H.state.control) H.state.control.spin = false;
      var sb = document.getElementById('hmiSpinBtn'); if (sb) { sb.classList.remove('on'); sb.setAttribute('aria-pressed', 'false'); }
      H.cam({ tx: p.tx, ty: p.ty, tz: p.tz, dist: p.dist, yaw: p.yaw, pitch: p.pitch });
    } catch (e) {}
  }
  function hmiHome(c) {
    var asp = (c && c.aspect) || 1.6;
    var m = Math.max(1, 1.32 / asp);
    return { tx: 0, ty: 1.4, tz: 3.6, dist: 44 * m, yaw: 0.66, pitch: 0.72 };
  }
  function heatCamGet() {
    try {
      var H = window.__IRP_HEAT; if (!H || !H.cam || !H.is3d || !H.is3d()) return null;
      var cv = document.getElementById('heatCanvas'); if (!cv || !cv.isConnected) return null;
      var c = H.cam(); if (!c) return null;
      return { tx: c.tx, ty: c.ty, tz: c.tz, dist: c.dist, yaw: c.yaw, pitch: c.pitch,
        aspect: Math.max(0.2, (cv.clientWidth || 4) / Math.max(1, cv.clientHeight || 3)), baseDist: c.baseDist };
    } catch (e) { return null; }
  }
  function heatCamSet(p) {
    try { var H = window.__IRP_HEAT; if (H && H.cam) H.cam({ tx: p.tx, ty: p.ty, tz: p.tz, dist: p.dist, yaw: p.yaw, pitch: p.pitch }); } catch (e) {}
  }
  function heatHome(c) { return { tx: 0, ty: 1.5, tz: 4.2, yaw: 0.62, pitch: 0.78, dist: (c && c.baseDist) || 58 }; }

  function pickAdapter() {
    /* 1) 3D 위험성 히트맵(#heatStage)이 실제 표시 중이면 HEAT */
    try {
      var hs = document.getElementById('heatStage');
      if (hs && hs.isConnected && hs.clientWidth > 40) {
        var hc = heatCamGet(); if (hc) return { kind: 'heat', stage: hs, get: heatCamGet, set: heatCamSet, home: heatHome };
      }
    } catch (e) {}
    try {
      var ms = document.getElementById('hmiStage');
      if (ms && ms.isConnected && ms.clientWidth > 40) {
        var mc = hmiCamGet(); if (mc) return { kind: 'hmi', stage: ms, get: hmiCamGet, set: hmiCamSet, home: hmiHome };
      }
    } catch (e2) {}
    return null;
  }

  /* ---------------------------------------------------------- Catmull-Rom(Hermite) 6D 카메라 곡선 */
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
  /* pose = [tx, ty, tz, dist, yaw, pitch] — 연속 음수 yaw 궤도(전면 좌측 → 서측 → 남측 → 동측 → 기본 시점) */
  function buildKeys(home) {
    var yEnd = home.yaw - Math.PI * 2;
    return [
      { t: 0.00, p: [0, 2.4, 4.2, 72, -0.62, 0.48] },            /* 01 전체 구역 — 전면 좌측 상공 전경 */
      { t: 1.05, p: [-10.4, 2.6, 5.6, 20, -1.95, 0.42] },         /* 02 폐수 약품탱크 · 화학물질 저장소 (서측) */
      { t: 1.55, p: [-10.4, 2.6, 5.6, 19, -2.45, 0.40] },
      { t: 2.35, p: [4.5, 3.2, 5.6, 21, -3.95, 0.42] },           /* 03 가스저장소 · 액화질소탱크(LN2) — 남→동측 */
      { t: 2.85, p: [4.5, 3.2, 5.6, 20, -4.45, 0.40] },
      { t: 3.70, p: [0, 2.4, 4.2, 50, -5.10, 0.58] },             /* 워드마크 와이드 */
      { t: DUR, p: [home.tx, home.ty, home.tz, home.dist, yEnd, home.pitch] } /* 기본 3D 시점 무중단 안착 */
    ];
  }

  /* ---------------------------------------------------------- timeline UI */
  function updateUi(t) {
    var cap = document.getElementById('irpCineCap'), lg = document.getElementById('irpCineLogo'), pr = document.getElementById('irpCineProg');
    if (pr) pr.style.transform = 'scaleX(' + Math.max(0, Math.min(1, t / ST.dur)).toFixed(4) + ')';
    if (ST.reduced) { if (lg) lg.classList.toggle('on', t >= 0.05 && t < ST.dur - 0.3); if (cap) cap.classList.remove('on'); return; }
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
  function curAdapter() { return ST.adp || null; }
  function onTick(now) {
    if (!ST.on || ST.paused) return;
    ST.raf = requestAnimationFrame(onTick);
    try {
      var ov = ST.ov, adp = ST.adp;
      if (!ov || !ov.isConnected || !adp || !ST.stage || !ST.stage.isConnected) { abort(); return; }
      var c = adp.get(); if (!c) { abort(); return; }
      var t = (now - ST.t0) / 1000; if (!(t >= 0)) t = 0;
      if (ST.pauseAt >= 0 && t >= ST.pauseAt) {
        t = ST.pauseAt; ST.paused = true; ST.tPause = t;
        if (!ST.reduced && ST.keys) { var ph = poseAt(ST.keys, t); adp.set({ tx: ph[0], ty: ph[1], tz: ph[2], dist: ph[3], yaw: ph[4], pitch: ph[5] }); }
        updateUi(t); return;
      }
      if (!ST.reduced && ST.keys) {
        var p = poseAt(ST.keys, t);
        adp.set({ tx: p[0], ty: p[1], tz: p[2], dist: p[3], yaw: p[4], pitch: p[5] });
      }
      updateUi(t);
      if (t >= ST.dur) finish();
    } catch (e) { try { console.warn('irp-intro', e); } catch (e0) {} abort(); }
  }
  function start(src, kindWanted) {
    if (ST.on) return false;
    try {
      var adp = pickAdapter(); if (!adp) return false;
      if (kindWanted && adp.kind !== kindWanted) {
        /* 요청한 3D가 아니어도 표시 중인 3D가 있으면 그쪽으로 재생 */
      }
      ST.prefs = prefsLoad();
      injectCss();
      ST.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var c0 = adp.get(); if (!c0) return false;
      var home = adp.home(c0);
      ST.keys = ST.reduced ? null : buildKeys(home);
      ST.capKey = ''; ST.adp = adp;
      var old = document.getElementById('irpCineOv'); if (old && old.parentNode) old.parentNode.removeChild(old);
      var ov = document.createElement('div'); ov.className = 'irp-cine'; ov.id = 'irpCineOv'; ov.setAttribute('data-testid', 'irp-cine');
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'IRP 3D 브리핑 오프닝');
      ov.innerHTML = overlayHtml();
      adp.stage.appendChild(ov);
      ST.ov = ov; ST.stage = adp.stage; ST.kind = adp.kind;
      ST.dur = ST.reduced ? DUR_RED : DUR;
      ST.t0 = nowMs(); ST.on = true; ST.src = src || 'auto'; ST.paused = false;
      adp.stage.classList.add('irp-cine-on');
      ov.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-irpintro]') : null; if (!t) return;
        var k = t.getAttribute('data-irpintro');
        if (k === 'skip') { e.preventDefault(); e.stopPropagation(); skip(); }
        else if (k === 'mute') { e.preventDefault(); e.stopPropagation(); toggleMute(); }
      });
      ov.addEventListener('input', function (e) {
        var t = e.target; if (!t || t.getAttribute('data-irpintro') !== 'vol') return; setVol(t.value);
      });
      ov.addEventListener('change', function (e) {
        var t = e.target; if (!t || t.getAttribute('data-irpintro') !== 'skipnext') return;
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
  function settleHome() {
    try {
      var adp = ST.adp; if (!adp) return;
      var c = adp.get(); if (!c) return;
      var h = adp.home(c); if (h) adp.set(h);
    } catch (e) {}
  }
  function teardown(instant) {
    audioStop();
    if (ST.raf) { try { cancelAnimationFrame(ST.raf); } catch (e) {} ST.raf = 0; }
    if (ST.keyH) { try { document.removeEventListener('keydown', ST.keyH, true); } catch (e2) {} ST.keyH = null; }
    if (ST.stage) { try { ST.stage.classList.remove('irp-cine-on'); } catch (e3) {} }
    var ov = ST.ov;
    ST.ov = null; ST.stage = null; ST.keys = null; ST.adp = null; ST.on = false; ST.capKey = ''; ST.kind = '';
    if (ov) {
      if (instant || !ov.isConnected) { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e4) {} }
      else { try { ov.classList.remove('on'); ov.classList.add('leaving'); } catch (e5) {} setTimeout(function () { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e6) {} }, 240); }
    }
  }
  function finish() { if (!ST.on) return; settleHome(); teardown(false); }
  function skip() { if (!ST.on) return; settleHome(); teardown(false); }
  function abort() { if (!ST.on) { try { var o = document.getElementById('irpCineOv'); if (o && o.parentNode) o.parentNode.removeChild(o); } catch (e0) {} return; } settleHome(); teardown(true); }
  function toggleMute() { ST.prefs.mute = !ST.prefs.mute; prefsSave(); syncUi(); audioVolApply(); }
  function setVol(v) { ST.prefs.vol = Math.round(clamp(v, 0, 100)); prefsSave(); syncUi(); audioVolApply(); }

  /* ---------------------------------------------------------- 진입 1회 자동 재생 · 수동 재생 */
  function onHeatReady() {
    try {
      injectCss();
      ST.prefs = prefsLoad();
      if (ST.on) return;
      if (ST.manualTry > 0) { ST.manualTry = 0; if (start('manual', 'heat')) return; }
      if (ST.autoPlayed || ST.prefs.skip) return;
      var adp = pickAdapter(); if (!adp || adp.kind !== 'heat') return;
      ST.autoPlayed = true;
      setTimeout(function () { try { if (!ST.on) start('auto', 'heat'); } catch (e) {} }, 120);
    } catch (e) {}
  }
  function poll() {
    try {
      if (ST.on) return;
      ST.prefs = prefsLoad();
      if (ST.manualTry > 0) {
        ST.manualTry--;
        var ad = pickAdapter();
        if (ad && ad.kind === 'hmi') { ST.manualTry = 0; start('manual', 'hmi'); return; }
        if (ST.manualTry === 0) ST.manualTry = 0;
        return;
      }
      if (ST.autoPlayed || ST.prefs.skip) return;
      var v = null; try { v = (typeof S !== 'undefined' && S) ? S.view : null; } catch (eV) {}
      if (!(v === 'control' || v === 'dashboard')) return;
      var adp = pickAdapter(); if (!adp || adp.kind !== 'hmi') return;
      ST.autoPlayed = true;
      start('auto', 'hmi');
    } catch (e) {}
  }
  function playManual() {
    try {
      ST.prefs = prefsLoad();
      if (ST.on) return true;
      injectCss();
      var adp = pickAdapter();
      if (adp) { if (start('manual', adp.kind)) return true; }
      ST.autoPlayed = true; ST.manualTry = 24;   /* 3D 준비 대기(약 3.6초) */
      return true;
    } catch (e) { return false; }
  }

  function state() {
    var adp = ST.adp; var c = null; try { c = adp && adp.get ? adp.get() : null; } catch (e) {}
    var cap = document.getElementById('irpCineCap'), lg = document.getElementById('irpCineLogo');
    return { on: ST.on, t: ST.on ? +(ST.paused ? ST.tPause : ((nowMs() - ST.t0) / 1000)).toFixed(2) : 0, dur: ST.dur, reduced: ST.reduced, src: ST.src, kind: ST.kind, paused: ST.paused,
      phase: ST.capKey, capOn: !!(cap && cap.classList.contains('on')), capText: cap ? cap.textContent : '',
      logoOn: !!(lg && lg.classList.contains('on')), overlay: !!(ST.ov || document.getElementById('irpCineOv')), overlayDom: !!document.getElementById('irpCineOv'),
      audio: ST.audio ? { state: ST.audio.ctx ? ST.audio.ctx.state : null, nodes: ST.audio.nodes.length } : null,
      prefs: { mute: ST.prefs.mute, vol: ST.prefs.vol, skip: ST.prefs.skip }, autoPlayed: ST.autoPlayed, cam: c };
  }
  function reset() { try { abort(); ST.autoPlayed = false; ST.manualTry = 0; ST.paused = false; ST.pauseAt = -1; } catch (e) {} }
  /* QA/검수용 — 지정 시각에서 프레임 고정(스크린샷)·재개 */
  function hold(sec) { ST.pauseAt = (sec == null) ? -1 : Number(sec); if (ST.paused && ST.pauseAt >= 0) { ST.paused = false; ST.t0 = nowMs() - ST.pauseAt * 1000; ST.raf = requestAnimationFrame(onTick); } }
  function resume() { if (ST.paused) { ST.paused = false; ST.pauseAt = -1; ST.t0 = nowMs() - (ST.tPause || 0) * 1000; ST.raf = requestAnimationFrame(onTick); } }

  window.__IRPIntro3D = { onHeatReady: onHeatReady, start: start, skip: skip, play: playManual, state: state, reset: reset, hold: hold, resume: resume, prefs: prefsLoad };

  /* 수동 재생 버튼 — hmi-ctl · heat-ctl (문서 위임) */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-irpintro="play"]') : null; if (!t) return;
    e.preventDefault(); e.stopPropagation(); playManual();
  }, true);
  injectCss();
  clearInterval(ST.pollT); ST.pollT = setInterval(poll, 320);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { poll(); });
})();
