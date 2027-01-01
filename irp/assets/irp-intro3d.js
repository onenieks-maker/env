/* ============================================================================
   [2027-01-01 · 시네마틱 재작] IRP · 3D 브리핑 오프닝 (크레딧 0원 · 외부 CDN 0 · 외부 파일 0 · Three.js r160 재사용)
   · IRP 3D 사업장 디지털 트윈(#hmiStage · M3) / 3D 위험성 히트맵(#heatStage · HEAT) 두 어댑터 모두 동일 시네마틱
   · 카메라를 Catmull-Rom(Hermite) 6D 곡선으로 보간 — 전체 8.3초
       01 전체 구역 → 02 폐수 약품탱크·화학물질 저장소 → 03 가스저장소·액화질소탱크(LN2 안전밸브)
       → Act 4 시네마틱 로고 스테이(로고 페이드인 0.9초 + 3.0초 스테이 + 0.3초 감속 숨 고르기)
       → Act 5 기본 3D 시점 무중단 안착 + HUD 2단 페이드인
   · 연출: 2.39:1 시네마스코프 레터박스(딥 포레스트 & 틸) · 딥 포레스트/틸 비네팅 · 필름 그레인 · 로고 천천히 등장 +
     대각선 라이트 쉬머(background-clip:text) 2회 · 아나몰픽 플레어 1px 빔 · 미세 스파클 4점 · 서브타이틀 0.3초 늦게
     자간 조임 · 스테이 중 카메라 미세 오빗/호흡
   · 사운드: WebAudio 레이어드 시네마틱 스코어(외부 파일 0 · 기본 35 · MUTE · 생략) — Dm → B♭ → Gm → Dm (묵직한 서브 드론·딥 브라스/첼로 로우 패드·저역 브람)
     서브 베이스 + 미니멀 패드(로우패스 스윕) + 로고 임팩트 + 쉬머 타이밍 크리스탈 벨(리버브) · localStorage irp_3d_intro_prefs_v1
   · 실제 구역명만 사용(허구 수치 없음) · SKIP ✕ / Esc · 오류/폴백 시 즉시 메인 유지
   ========================================================================== */
(function () {
  'use strict';
  if (window.__IRPIntro3D) return;

  var PREF_KEY = 'irp_3d_intro_prefs_v1';
  var DUR = 8.35, DUR_RED = 1.15;
  /* 타임라인 — 로고: L0 페이드인 시작 → L1 완전 표시(스테이 시작) → L2 스테이 종료(3.0초) → L3 감속 숨 고르기 종료 → DUR 안착 */
  var L0 = 3.75, L1 = 4.65, L2 = 7.75, L3 = 8.05;
  var CAPS = [
    { k: 'c1', n: '01', t: '전체 구역', s: '마곡 DP2 · 13개 구역 3D 위험성평가', a: 0.18, b: 1.50 },
    { k: 'c2', n: '02', t: '폐수 약품탱크 · 화학물질 저장소', s: '누출·화상 · LOTO 에너지 차단', a: 1.62, b: 2.86 },
    { k: 'c3', n: '03', t: '가스저장소 · 액화질소탱크', s: '안전밸브 · 가스 감지·차단', a: 2.96, b: 3.66 }
  ];
  var SHIMS = [{ a: L1 + 0.10, b: L1 + 1.05, k: 1.0 }, { a: L1 + 1.60, b: L1 + 2.45, k: 0.62 }];
  var FLARES = [{ a: L1 - 0.18, d: 1.55, amp: 0.95 }, { a: L1 + 1.80, d: 1.25, amp: 0.46 }];
  var SPARKS = [
    { x: 18.0, y: 34.0, c: 5.23, d: 0.95, s: 1.0 },
    { x: 81.0, y: 31.0, c: 5.79, d: 1.00, s: 0.85 },
    { x: 15.0, y: 66.0, c: 6.44, d: 1.05, s: 0.9 },
    { x: 84.5, y: 68.0, c: 6.96, d: 0.95, s: 0.8 }
  ];
  var COL = { a: '52,211,153', w: '232,255,247' };   /* IRP 딥 포레스트 & 틸 */

  var ST = { on: false, kind: '', t0: 0, dur: DUR, reduced: false, raf: 0, ov: null, stage: null, audio: null,
    prefs: { mute: false, vol: 35, skip: false }, keys: null, capKey: '', autoPlayed: false, manualTry: 0,
    keyH: null, src: 'auto', pollT: 0, paused: false, pauseAt: -1, tPause: 0,
    sh: 400, sw: 460, mobile: false, wmW: 140, s1t: 0, s2t: 0, adp: null, rsH: null,
    el: {}, last: { act: 0, shimmer: -1, shimmerPass: 0, flare: 0, logoOp: 0, logoScale: 1, bars: 0, caption: '' } };

  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)); }
  function seg(t, a, b) { if (b <= a) return t >= b ? 1 : 0; return Math.max(0, Math.min(1, (t - a) / (b - a))); }
  function eoo(x) { x = 1 - x; return 1 - x * x * x; }
  function eio(x) { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function eos(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function prefsLoad() {
    var d = { mute: false, vol: 35, skip: false };
    try { var raw = localStorage.getItem(PREF_KEY); if (raw) { var o = JSON.parse(raw); if (o && typeof o === 'object') { d.mute = !!o.mute; d.vol = Math.round(clamp(o.vol, 0, 100)); d.skip = !!o.skip; } } } catch (e) {}
    return d;
  }
  function prefsSave() { try { localStorage.setItem(PREF_KEY, JSON.stringify({ mute: !!ST.prefs.mute, vol: Math.round(clamp(ST.prefs.vol, 0, 100)), skip: !!ST.prefs.skip })); } catch (e) {} }

  /* ---------------------------------------------------------- 시네마틱 스코어 (WebAudio · 외부 파일 0)
     [2027-01-01 묵직한 안전·리스크 관제 톤] Dm → B♭ → Gm → Dm 단조 진행
     · 낮은 서브 드론(D1/F1/A1 계열) + 딥 브라스/첼로 로우 패드(소·로우패스 180→950Hz 대역) + Act 4 저역 브람 히트
     · 크리스탈 벨 아르페지오는 최소화(한 옥타브 아래 유리질 단음 2개만 아주 절제) */
  var SCORE = {
    chords: [
      { a: 0.00, b: 1.95, sub: 36.71, sub2: 73.42, tones: [73.42, 110.00, 146.83, 174.61, 220.00] },             /* Dm  (D1) */
      { a: 1.75, b: 3.50, sub: 58.27, sub2: 116.54, tones: [116.54, 146.83, 174.61, 233.08, 293.66] },           /* B♭  (B♭1) */
      { a: 3.30, b: 4.90, sub: 49.00, sub2: 98.00, tones: [98.00, 116.54, 146.83, 196.00, 233.08] },             /* Gm  (G1) */
      { a: 4.65, b: 8.62, sub: 36.71, sub2: 73.42, tones: [73.42, 110.00, 146.83, 174.61, 220.00, 293.66] }       /* Dm  (D1) — 로고 */
    ],
    /* 로우패스 컷오프 — 밝은 고역 확장 없이 180→950Hz 대역만 천천히 열고 닫는다 */
    lpf: [[0.00, 180], [1.75, 300], [3.30, 460], [4.65, 780], [5.05, 950], [7.65, 620], [8.60, 240]],
    /* 에어 — 고역 휘슬 제거, 저역 럼블·브레스 중심 */
    air: [{ t: 0.02, d: 1.55, f0: 110, f1: 300, g: 0.026 }, { t: 1.55, d: 1.35, f0: 170, f1: 420, g: 0.020 }, { t: 3.05, d: 1.25, f0: 240, f1: 560, g: 0.018 }, { t: L0, d: 1.5, f0: 420, f1: 85, g: 0.046 }, { t: 5.05, d: 1.1, f0: 760, f1: 1500, g: 0.005 }, { t: 6.30, d: 0.9, f0: 640, f1: 1100, g: 0.004 }],
    impact: { t: L0, g: 0.20, body: 73.42 },
    bells: [{ t: 4.78, f: 440.00, g: 0.024, d: 2.6 }, { t: 6.42, f: 587.33, g: 0.018, d: 2.4 }]
  };

  function makeImpulse(ctx, seconds) {
    var sr = ctx.sampleRate, len = Math.max(1, Math.floor(sr * seconds));
    var buf = ctx.createBuffer(2, len, sr), ch, i, d, sum = 0, t;
    for (ch = 0; ch < 2; ch++) {
      d = buf.getChannelData(ch);
      for (i = 0; i < len; i++) { t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * (i < sr * 0.014 ? i / (sr * 0.014) : 1); }
    }
    for (ch = 0; ch < 2; ch++) { d = buf.getChannelData(ch); for (i = 0; i < len; i++) sum += d[i] * d[i]; }
    var k = 0.56 / Math.max(1e-9, Math.sqrt(sum));
    for (ch = 0; ch < 2; ch++) { d = buf.getChannelData(ch); for (i = 0; i < len; i++) d[i] *= k; }
    return buf;
  }

  function scoreBuild(ctx, t0, dur, reduced) {
    var nodes = [], i;
    function reg() { for (var z = 0; z < arguments.length; z++) nodes.push(arguments[z]); }
    var master = ctx.createGain(); reg(master); master.connect(ctx.destination);
    master.gain.value = 1;
    var bus = ctx.createGain(); reg(bus); bus.connect(master);
    var total = dur + 0.42;
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.linearRampToValueAtTime(0.92, t0 + Math.min(0.9, total * 0.32));
    bus.gain.setValueAtTime(0.92, t0 + Math.max(0.6, total - 1.0));
    bus.gain.linearRampToValueAtTime(0.0001, t0 + total);

    var conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx, 2.9); reg(conv);
    var wet = ctx.createGain(); wet.gain.value = 0.95; reg(wet);
    conv.connect(wet); wet.connect(bus);
    var bellIn = ctx.createGain(); bellIn.gain.value = 1.0; reg(bellIn);
    bellIn.connect(bus); bellIn.connect(conv);

    var padLP = ctx.createBiquadFilter(); padLP.type = 'lowpass'; padLP.Q.value = 0.6; reg(padLP);
    padLP.connect(bus);
    if (reduced) {
      padLP.frequency.setValueAtTime(700, t0); padLP.frequency.linearRampToValueAtTime(1600, t0 + 0.5); padLP.frequency.linearRampToValueAtTime(700, t0 + total);
    } else {
      for (i = 0; i < SCORE.lpf.length; i++) {
        if (i === 0) padLP.frequency.setValueAtTime(SCORE.lpf[i][1], t0 + SCORE.lpf[i][0]);
        else padLP.frequency.linearRampToValueAtTime(SCORE.lpf[i][1], t0 + SCORE.lpf[i][0]);
      }
    }

    function subNote(start, end, f, f2, gain, atk, rel) {
      var o = ctx.createOscillator(), g = ctx.createGain(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), o3 = ctx.createOscillator(), g3 = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f2; o3.type = 'triangle'; o3.frequency.value = f2;
      g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + atk);
      g.gain.setValueAtTime(gain, Math.max(start + atk + 0.02, end - rel)); g.gain.linearRampToValueAtTime(0.0001, end);
      g2.gain.setValueAtTime(0.0001, start); g2.gain.linearRampToValueAtTime(gain * 0.30, start + atk);
      g2.gain.setValueAtTime(gain * 0.30, Math.max(start + atk + 0.02, end - rel)); g2.gain.linearRampToValueAtTime(0.0001, end);
      g3.gain.setValueAtTime(0.0001, start); g3.gain.linearRampToValueAtTime(gain * 0.10, start + atk);
      g3.gain.setValueAtTime(gain * 0.10, Math.max(start + atk + 0.02, end - rel)); g3.gain.linearRampToValueAtTime(0.0001, end);
      o.connect(g); g.connect(bus); o2.connect(g2); g2.connect(bus); o3.connect(g3); g3.connect(bus);
      o.start(start); o.stop(end + 0.05); o2.start(start); o2.stop(end + 0.05); o3.start(start); o3.stop(end + 0.05); reg(o, g, o2, g2, o3, g3);
    }
    function padChord(a, b, tones, gain) {
      var cg = ctx.createGain(); reg(cg); cg.connect(padLP);
      cg.gain.setValueAtTime(0.0001, a);
      cg.gain.linearRampToValueAtTime(gain, a + 0.95);
      cg.gain.setValueAtTime(gain, Math.max(a + 1.0, b - 1.15));
      cg.gain.linearRampToValueAtTime(0.0001, b);
      var pans = [0, -0.34, 0.30, -0.20, 0.22, -0.26, 0.28];
      for (var k = 0; k < tones.length; k++) {
        var o = ctx.createOscillator(), og = ctx.createGain();
        o.type = (k === 0) ? 'sine' : 'triangle'; o.frequency.value = tones[k]; o.detune.value = (k % 2 ? 4 : -3.5);
        og.gain.value = (k === 0 ? 0.9 : 0.5);
        o.connect(og);
        var br = null, bg = null;
        if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pans[k % pans.length]; og.connect(pn); pn.connect(cg); reg(pn); }
        else og.connect(cg);
        /* 딥 브라스/첼로 스타일 — 낮은 톱니 레이어(로우패스 뒤에서 묵직한 몸통) */
        try {
          br = ctx.createOscillator(); bg = ctx.createGain();
          br.type = 'sawtooth'; br.frequency.value = tones[k]; br.detune.value = (k % 2 ? -7 : 6);
          bg.gain.value = (k === 0 ? 0.20 : (k <= 2 ? 0.11 : 0.055));
          br.connect(bg); bg.connect(cg); br.start(a); br.stop(b + 0.06); reg(br, bg);
        } catch (ebr) {}
        o.start(a); o.stop(b + 0.06); reg(o, og);
      }
    }
    /* 서브 드론 — 곡 전체를 받치는 초저역(D1) + 저역 노이즈 럼블 */
    function droneLayer(start, end, f, gain) {
      try {
        var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f * 2;
        g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + 1.35);
        g.gain.setValueAtTime(gain, Math.max(start + 1.4, end - 1.5)); g.gain.linearRampToValueAtTime(0.0001, end);
        o.connect(g); g.connect(bus); o2.connect(g); o.start(start); o.stop(end + 0.05); o2.start(start); o2.stop(end + 0.05); reg(o, o2, g);
      } catch (edr) {}
    }
    /* 저역 브람 — Act 4 로고 등장 시 절제된 묵직한 저역 히트(클리핑 방지용 낮은 게인 + 로우패스) */
    function braam(start, gain) {
      try {
        var lp = ctx.createBiquadFilter(), g = ctx.createGain();
        lp.type = 'lowpass'; lp.Q.value = 1.05;
        lp.frequency.setValueAtTime(130, start); lp.frequency.linearRampToValueAtTime(390, start + 0.16); lp.frequency.exponentialRampToValueAtTime(105, start + 1.7);
        g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + 0.075); g.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
        lp.connect(g); g.connect(bus);
        var parts = [[36.71, 0.95], [73.42, 0.72], [73.86, 0.42], [110.0, 0.24]];
        for (var i = 0; i < parts.length; i++) {
          var o = ctx.createOscillator(), og = ctx.createGain();
          o.type = 'sawtooth'; o.frequency.value = parts[i][0]; og.gain.value = parts[i][1];
          o.connect(og); og.connect(lp); o.start(start); o.stop(start + 1.85); reg(o, og);
        }
        reg(lp, g);
      } catch (eb) {}
    }
    var nbuf = null;
    function noiseBuf() {
      if (nbuf) return nbuf;
      var sr = ctx.sampleRate, len = Math.floor(sr * 2.2); nbuf = ctx.createBuffer(2, len, sr);
      for (var c = 0; c < 2; c++) { var d = nbuf.getChannelData(c); for (var q = 0; q < len; q++) d[q] = Math.random() * 2 - 1; }
      return nbuf;
    }
    function air(start, d, f0, f1, gain) {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf(); src.loop = true;
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.75;
      bp.frequency.setValueAtTime(f0, start); bp.frequency.exponentialRampToValueAtTime(f1, start + d);
      var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + d * 0.45); g.gain.linearRampToValueAtTime(0.0001, start + d);
      src.connect(bp); bp.connect(g); g.connect(bus); src.start(start); src.stop(start + d + 0.05); reg(src, bp, g);
    }
    function impact(start, gain, body) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(58, start); o.frequency.exponentialRampToValueAtTime(32, start + 1.2);
      g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
      o.connect(g); g.connect(bus); o.start(start); o.stop(start + 1.85); reg(o, g);
      if (body) {
        var o2 = ctx.createOscillator(), g2 = ctx.createGain();
        o2.type = 'triangle'; o2.frequency.setValueAtTime(body, start); o2.frequency.exponentialRampToValueAtTime(body * 0.76, start + 0.85);
        g2.gain.setValueAtTime(0.0001, start); g2.gain.linearRampToValueAtTime(gain * 0.62, start + 0.035); g2.gain.exponentialRampToValueAtTime(0.0001, start + 1.05);
        o2.connect(g2); g2.connect(bus); o2.start(start); o2.stop(start + 1.1); reg(o2, g2);
      }
      /* 저역 노이즈 썸프(로우패스 150Hz) — 브람과 함께 묵직한 착지감 */
      try {
        var ns = ctx.createBufferSource(); ns.buffer = noiseBuf(); ns.loop = true;
        var nl = ctx.createBiquadFilter(); nl.type = 'lowpass'; nl.frequency.value = 150; nl.Q.value = 0.7;
        var ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, start); ng.gain.linearRampToValueAtTime(gain * 0.7, start + 0.04); ng.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
        ns.connect(nl); nl.connect(ng); ng.connect(bus); ns.start(start); ns.stop(start + 0.95); reg(ns, nl, ng);
      } catch (ens) {}
      braam(start, gain * 0.78);
    }
    var bellN = 0;
    function bell(start, f, gain, d) {
      var parts = [[1, 1, 1], [2.005, 0.16, 0.55], [3.02, 0.045, 0.34], [4.12, 0.014, 0.22]];
      var pn = null;
      if (ctx.createStereoPanner) { pn = ctx.createStereoPanner(); pn.pan.value = ((bellN % 2) ? 0.26 : -0.26) * (0.6 + 0.4 * ((bellN % 3) / 2)); pn.connect(bellIn); reg(pn); }
      bellN++;
      for (var p = 0; p < parts.length; p++) {
        var o = ctx.createOscillator(), g = ctx.createGain(), pp = parts[p], dd = d * pp[2];
        o.type = 'sine'; o.frequency.value = f * pp[0];
        g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain * pp[1], start + 0.018); g.gain.exponentialRampToValueAtTime(0.0001, start + dd);
        o.connect(g); if (pn) g.connect(pn); else g.connect(bellIn); o.start(start); o.stop(start + dd + 0.05); reg(o, g);
      }
    }

    if (reduced) {
      subNote(t0 + 0.02, t0 + total, 36.71, 73.42, 0.10, 0.16, 0.45);
      padChord(t0 + 0.02, t0 + total, [73.42, 110.00, 146.83, 174.61, 220.00], 0.140);
      bell(t0 + 0.12, 440.00, 0.024, 1.2);
    } else {
      droneLayer(t0 + 0.02, t0 + total, 36.71, 0.044);
      for (i = 0; i < SCORE.chords.length; i++) {
        var c = SCORE.chords[i];
        var e = Math.min(c.b + 0.32, total);
        subNote(t0 + c.a, t0 + e, c.sub, c.sub2, 0.074, 0.78, 0.95);
        padChord(t0 + c.a, t0 + e, c.tones, 0.172);
      }
      for (i = 0; i < SCORE.air.length; i++) { var a = SCORE.air[i]; air(t0 + a.t, a.d, a.f0, a.f1, a.g); }
      impact(t0 + SCORE.impact.t, SCORE.impact.g, SCORE.impact.body);
      for (i = 0; i < SCORE.bells.length; i++) { var b = SCORE.bells[i]; if (b.t + 0.1 < total) bell(t0 + b.t, b.f, b.g, Math.min(b.d, total - b.t)); }
    }
    return { master: master, bus: bus, nodes: nodes, ctx: ctx };
  }

  function audioStart() {
    audioStop();
    if (ST.prefs.mute || ST.prefs.vol <= 0) return;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    var ctx = null; try { ctx = new AC(); } catch (e) { return; }
    try {
      if (ctx.state === 'suspended' && ctx.resume) { var pr = ctx.resume(); if (pr && pr.catch) pr.catch(function () {}); }
      var v0 = Math.max(0.0001, Math.min(1, ST.prefs.vol / 100));
      var built = scoreBuild(ctx, ctx.currentTime + 0.025, ST.reduced ? DUR_RED : DUR, ST.reduced);
      built.master.gain.value = v0;
      ST.audio = { ctx: ctx, nodes: built.nodes, master: built.master, bus: built.bus };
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

  /* ---------------------------------------------------------- 오프라인 렌더(데모 영상용 실제 WebAudio 스코어 → WAV) */
  function wavBytes(buf, gain) {
    var ch = buf.numberOfChannels, sr = buf.sampleRate, len = buf.length, n = len * ch * 2, out = new DataView(new ArrayBuffer(44 + n));
    function str(o, s) { for (var i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); out.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
    out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, n, true);
    var chans = [], c, i; for (c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
    var o = 44, g = (gain == null ? 1 : gain);
    for (i = 0; i < len; i++) for (c = 0; c < ch; c++) { var v = Math.max(-1, Math.min(1, chans[c][i] * g)); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7FFF, true); o += 2; }
    return new Uint8Array(out.buffer);
  }
  function renderOfflineWav(volPct, sr) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext unavailable'));
    var rate = sr || 48000, total = DUR + 0.44;
    var octx = new OAC(2, Math.ceil(total * rate), rate);
    var built = scoreBuild(octx, 0, DUR, false);
    built.master.gain.value = Math.max(0.0001, Math.min(1, (volPct == null ? 100 : volPct) / 100));
    var p = octx.startRendering();
    return Promise.resolve(p).then(function (buf) {
      var bytes = wavBytes(buf, 1), chunks = [], step = 0x8000;
      for (var i = 0; i < bytes.length; i += step) chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + step)));
      return { bytes: bytes.length, sr: rate, dur: total, b64: btoa(chunks.join('')) };
    });
  }
  function downloadOfflineWav(volPct, sr) {
    return renderOfflineWav(volPct, sr).then(function (r) {
      var bin = atob(r.b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: 'audio/wav' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = 'irp_cinematic_score.wav'; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      return { bytes: r.bytes, sr: r.sr, dur: r.dur };
    });
  }

  /* ---------------------------------------------------------- CSS (1회 주입) */
  function injectCss() {
    if (document.getElementById('irp-intro3d-css')) return;
    var grain = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'140\' height=\'140\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.92\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'.6\'/%3E%3C/svg%3E")';
    var s = document.createElement('style'); s.id = 'irp-intro3d-css';
    s.textContent = [
      /* HUD 2단 페이드인 */
      '.hmi-stage.irp-cine-on .hmi-legend,.hmi-stage.irp-cine-on .hmi-fallback,.heat-stage.irp-cine-on .heat-legend,.heat-stage.irp-cine-on .heat-ctl,.heat-stage.irp-cine-on .heat-hint,.heat-stage.irp-cine-on .heat-grade{opacity:0!important;pointer-events:none!important;transition:opacity .22s ease}',
      '@keyframes irpHudIn{0%{opacity:0}46%{opacity:.56}100%{opacity:1}}',
      '.hmi-stage.irp-cine-s1 .hmi-legend,.heat-stage.irp-cine-s1 .heat-legend,.heat-stage.irp-cine-s1 .heat-hint,.heat-stage.irp-cine-s1 .heat-grade{opacity:1!important;animation:irpHudIn .62s cubic-bezier(.3,.1,.3,1) both}',
      '.heat-stage.irp-cine-s1 .heat-ctl{opacity:0!important;pointer-events:none!important}',
      '.heat-stage.irp-cine-s2 .heat-ctl{opacity:1!important;pointer-events:auto!important;animation:irpHudIn .58s cubic-bezier(.3,.1,.3,1) both}',
      '.hmi-stage.irp-cine-s2 .hmi-legend{opacity:1!important}',
      /* 오버레이 루트 */
      '.irp-cine{position:absolute;inset:0;z-index:45;overflow:hidden;color:#ecfdf5;opacity:0;transition:opacity .40s ease;pointer-events:none;font-family:"Noto Sans KR","Malgun Gothic",system-ui,sans-serif}',
      '.irp-cine *{box-sizing:border-box}',
      '.irp-cine.on{opacity:1}',
      '.irp-cine.leaving{opacity:0;transition:opacity .48s ease}',
      /* 딥 포레스트 & 틸 깊이감 */
      '.irp-cine-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(118% 96% at 50% 46%,rgba(2,17,13,0) 44%,rgba(2,17,13,.38) 76%,rgba(1,10,8,.86) 100%),linear-gradient(180deg,rgba(2,14,11,.44) 0%,rgba(2,14,11,0) 24%,rgba(2,14,11,0) 74%,rgba(1,10,8,.52) 100%)}',
      '.irp-cine-grain{position:absolute;inset:0;pointer-events:none;opacity:.075;mix-blend-mode:soft-light;background-image:' + grain + ';background-size:140px 140px}',
      '.irp-cine-veil{position:absolute;inset:0;pointer-events:none;background:#01100c;opacity:0}',
      /* 2.39:1 시네마스코프 레터박스 */
      '.irp-cine-bar{position:absolute;left:0;right:0;height:0;pointer-events:none;background:linear-gradient(180deg,#010807,#02100d);will-change:height}',
      '.irp-cine-bar.t{top:0;box-shadow:0 1px 0 rgba(120,240,206,.10),0 12px 28px rgba(0,0,0,.42)}',
      '.irp-cine-bar.b{bottom:0;box-shadow:0 -1px 0 rgba(120,240,206,.10),0 -12px 28px rgba(0,0,0,.42)}',
      '.irp-cine-top{position:absolute;left:0;right:0;top:0;height:var(--tbh,0px);display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px;pointer-events:none}',
      '.irp-cine-brand{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:900;letter-spacing:.16em;color:#d9fbef;text-shadow:0 1px 8px rgba(0,0,0,.6);white-space:nowrap;min-width:0}',
      '.irp-cine-brand i{width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 10px #34d399;flex:none}',
      '.irp-cine-brand span{font-weight:600;letter-spacing:.08em;font-size:9.5px;color:#86d2bd;overflow:hidden;text-overflow:ellipsis}',
      '.irp-cine-ctl{display:flex;align-items:center;gap:5px;pointer-events:auto;flex:none}',
      '.irp-cine .irp-cine-btn{display:inline-flex;align-items:center;justify-content:center;min-height:24px !important;min-width:0 !important;padding:0 8px;border-radius:7px;border:1px solid rgba(52,211,153,.42);background:rgba(4,18,15,.72);color:#d9fbef;font-size:10.5px;font-weight:800;cursor:pointer;white-space:nowrap;line-height:1}',
      '.irp-cine .irp-cine-btn:hover{border-color:#34d399;color:#fff}',
      '.irp-cine .irp-cine-btn:focus-visible{outline:2px solid #34d399;outline-offset:2px}',
      '.irp-cine-skip{border-color:rgba(245,165,36,.55);color:#ffe2ae}',
      '.irp-cine-vol{display:inline-flex;align-items:center}',
      '.irp-cine .irp-cine-vol input{width:68px !important;height:20px !important;min-height:0 !important;min-width:0 !important;accent-color:#34d399;cursor:pointer;margin:0}',
      '.irp-cine-volv{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:9.5px;color:#a9e3d0;min-width:28px;text-align:right}',
      '.irp-cine-cap{position:absolute;left:18px;bottom:calc(var(--bbh,24px) + 12px);display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;max-width:calc(100% - 36px);opacity:0;transform:translateY(8px);transition:opacity .34s ease,transform .34s ease;text-shadow:0 2px 14px rgba(0,0,0,.85);pointer-events:none;padding-left:10px}',
      '.irp-cine-cap::before{content:"";position:absolute;left:0;top:3px;bottom:3px;width:2px;border-radius:2px;background:linear-gradient(180deg,#34d399,rgba(52,211,153,.12))}',
      '.irp-cine-cap.on{opacity:1;transform:none}',
      '.irp-cine-cap .n{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;font-weight:900;color:#34d399;letter-spacing:.08em}',
      '.irp-cine-cap .sep{color:#5f9e8c;font-size:10.5px}',
      '.irp-cine-cap .t{font-size:clamp(13px,1.5vw,16.5px);font-weight:900;letter-spacing:.06em;color:#f2fffa}',
      '.irp-cine-cap .s{flex-basis:100%;font-size:10.5px;font-weight:600;color:#a5d8c8;letter-spacing:.01em}',
      /* 로고 */
      '.irp-cine-logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;opacity:0;pointer-events:none;transform-origin:50% 50%;will-change:opacity,transform;background:radial-gradient(46% 40% at 50% 50%,rgba(2,16,12,.58),rgba(2,16,12,0) 78%)}',
      '.irp-cine-wm{display:flex;flex-direction:column;align-items:center}',
      '.irp-cine-wordwrap{position:relative;display:inline-block;line-height:1}',
      '.irp-cine-wordwrap b{display:block;font-size:clamp(28px,4.6vw,52px);font-weight:900;letter-spacing:.22em;padding-left:.22em;white-space:nowrap;line-height:1.06}',
      '.irp-cine-word{color:#f2fffa;text-shadow:0 0 30px rgba(52,211,153,.40),0 4px 30px rgba(0,0,0,.85)}',
      '.irp-cine-sh{position:absolute;left:0;top:0;right:0;bottom:0;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(104deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0) 38%,rgba(196,255,236,.55) 45%,rgba(255,255,255,.99) 50%,rgba(196,255,236,.55) 55%,rgba(255,255,255,0) 62%,rgba(255,255,255,0) 100%);background-repeat:no-repeat;background-size:50% 100%;background-position:-999px 0;opacity:0;text-shadow:none !important;pointer-events:none}',
      '.irp-cine-flare{position:absolute;left:-175%;right:-175%;top:50%;height:1px;margin-top:-.5px;pointer-events:none;transform:scaleX(0);opacity:0;will-change:transform,opacity;background:linear-gradient(90deg,rgba(' + COL.a + ',0) 0%,rgba(' + COL.a + ',0) 10%,rgba(' + COL.a + ',.62) 36%,#ffffff 50%,rgba(' + COL.a + ',.62) 64%,rgba(' + COL.a + ',0) 90%,rgba(' + COL.a + ',0) 100%);box-shadow:0 0 16px 1px rgba(' + COL.a + ',.7),0 0 48px 7px rgba(30,170,130,.3)}',
      '.irp-cine-rule{display:block;width:100%;height:1px;margin-top:11px;transform:scaleX(0);transform-origin:50% 50%;opacity:.92;background:linear-gradient(90deg,rgba(' + COL.a + ',0),rgba(' + COL.a + ',.78) 22%,#e6fff7 50%,rgba(' + COL.a + ',.78) 78%,rgba(' + COL.a + ',0))}',
      '.irp-cine-sub{display:block;margin-top:2px;font-size:clamp(9.5px,1.02vw,12.5px);font-weight:700;letter-spacing:.46em;padding-left:.46em;color:#9fe0cb;white-space:nowrap;opacity:0;text-shadow:0 2px 14px rgba(0,0,0,.85);max-width:96%;text-align:center}',
      '.irp-cine-sp{position:absolute;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:#eafff8;box-shadow:0 0 8px 2px rgba(140,250,214,.85),0 0 20px 4px rgba(52,211,153,.42);opacity:0;pointer-events:none;will-change:transform,opacity}',
      '.irp-cine-sp::before,.irp-cine-sp::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none}',
      '.irp-cine-sp::before{width:26px;height:1px;background:linear-gradient(90deg,rgba(190,255,230,0),rgba(236,255,248,.96),rgba(190,255,230,0))}',
      '.irp-cine-sp::after{width:1px;height:26px;background:linear-gradient(180deg,rgba(190,255,230,0),rgba(236,255,248,.96),rgba(190,255,230,0))}',
      '.irp-cine-opt{position:absolute;right:12px;bottom:var(--optb,4px);display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:700;color:#a9dccd;cursor:pointer;pointer-events:auto;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap;line-height:1}',
      '.irp-cine .irp-cine-opt input{accent-color:#34d399;width:13px !important;height:13px !important;min-height:0 !important;min-width:0 !important;margin:0;cursor:pointer}',
      '.irp-cine-prog{position:absolute;left:0;right:0;bottom:0;height:2px;background:rgba(52,211,153,.16);pointer-events:none}',
      '.irp-cine-prog i{display:block;height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#1f9c78,#34d399,#c8fceb)}',
      '@media(max-width:720px){',
      ' .irp-cine-top{padding:0 6px;gap:4px}.irp-cine-brand span{display:none}.irp-cine-brand{font-size:9.5px;letter-spacing:.12em}',
      ' .irp-cine-ctl{gap:3px}.irp-cine .irp-cine-btn{min-height:22px !important;min-width:0 !important;padding:0 6px;font-size:9.5px}.irp-cine .irp-cine-vol input{width:40px !important}.irp-cine-volv{display:none}',
      ' .irp-cine-cap{left:12px;max-width:calc(100% - 24px);padding-left:8px}.irp-cine-cap .s{font-size:9.5px}',
      ' .irp-cine-opt{right:8px;font-size:9px}',
      ' .irp-cine-sub{font-size:8.6px;letter-spacing:.08em;padding-left:.08em}',
      '}',
      '@media(prefers-reduced-motion:reduce){.irp-cine-sp,.irp-cine-flare{display:none}.irp-cine,.irp-cine-cap{transition:none}}',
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
  function sparkHtml() {
    var h = '';
    for (var i = 0; i < SPARKS.length; i++) h += '<i class="irp-cine-sp" data-sp="' + i + '" style="left:' + SPARKS[i].x + '%;top:' + SPARKS[i].y + '%"></i>';
    return h;
  }
  function overlayHtml() {
    var p = ST.prefs;
    return '<div class="irp-cine-vig" aria-hidden="true"></div>' +
      '<div class="irp-cine-grain" aria-hidden="true"></div>' +
      '<div class="irp-cine-veil" id="irpCineVeil" aria-hidden="true"></div>' +
      '<div class="irp-cine-bar t" id="irpCineBarT" aria-hidden="true"></div>' +
      '<div class="irp-cine-bar b" id="irpCineBarB" aria-hidden="true"></div>' +
      '<div class="irp-cine-logo" id="irpCineLogo" data-testid="irp-cine-logo">' + sparkHtml() +
        '<div class="irp-cine-wm">' +
          '<span class="irp-cine-wordwrap"><b class="irp-cine-word">IRP</b><b class="irp-cine-sh" id="irpCineShine" aria-hidden="true">IRP</b><i class="irp-cine-flare" id="irpCineFlare" aria-hidden="true"></i></span>' +
          '<i class="irp-cine-rule" id="irpCineRule" aria-hidden="true"></i>' +
        '</div>' +
        '<span class="irp-cine-sub" id="irpCineSub">Identify · Assess · Prevent</span>' +
      '</div>' +
      '<div class="irp-cine-top">' +
        '<div class="irp-cine-brand"><i></i>IRP<span>3D RISK DIGITAL TWIN · MAGOK DP2</span></div>' +
        '<div class="irp-cine-ctl">' +
          '<button type="button" class="irp-cine-btn" id="irpCineMute" data-irpintro="mute" data-testid="irp-cine-mute" aria-pressed="' + (p.mute ? 'true' : 'false') + '" title="' + (p.mute ? '소리 켜기' : '소리 끄기') + '" aria-label="' + (p.mute ? '소리 켜기' : '소리 끄기') + '">' + (p.mute ? '🔇' : '🔊') + '</button>' +
          '<label class="irp-cine-vol" title="브리핑 음량"><input type="range" id="irpCineVol" min="0" max="100" step="1" value="' + p.vol + '" data-irpintro="vol" data-testid="irp-cine-vol" aria-label="브리핑 음량"></label>' +
          '<span class="irp-cine-volv" id="irpCineVolV">' + p.vol + '%</span>' +
          '<button type="button" class="irp-cine-btn irp-cine-skip" id="irpCineSkip" data-irpintro="skip" data-testid="irp-cine-skip" title="건너뛰기 (Esc)" aria-label="브리핑 오프닝 건너뛰기">건너뛰기 ✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="irp-cine-cap" id="irpCineCap" aria-live="off"><span class="n"></span><span class="sep">·</span><span class="t"></span><span class="s"></span></div>' +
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
  function cacheEl() {
    var e = ST.el = {};
    ['irpCineVeil', 'irpCineBarT', 'irpCineBarB', 'irpCineLogo', 'irpCineShine', 'irpCineFlare', 'irpCineRule', 'irpCineSub', 'irpCineCap', 'irpCineProg', 'irpCineMute', 'irpCineVol', 'irpCineVolV', 'irpCineSkipChk'].forEach(function (id) { e[id] = document.getElementById(id); });
    e.sparks = []; var sp = ST.ov ? ST.ov.querySelectorAll('.irp-cine-sp') : []; for (var i = 0; i < sp.length; i++) e.sparks.push(sp[i]);
    try { var ww = ST.ov ? ST.ov.querySelector('.irp-cine-wordwrap') : null; ST.wmW = ww ? ww.offsetWidth : 140; } catch (eW) { ST.wmW = 140; }
    try { var r = ST.stage.getBoundingClientRect(); ST.sw = r.width; ST.sh = r.height; ST.mobile = (window.innerWidth || 1280) <= 760; } catch (eR) {}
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
      { t: 0.00, p: [0, 2.4, 4.2, 72, -0.62, 0.48] },                                    /* 01 전체 구역 — 전면 좌측 상공 전경 */
      { t: 0.95, p: [0, 2.3, 4.0, 60, -1.05, 0.46] },                                    /* 느린 푸시인 */
      { t: 1.60, p: [-10.4, 2.6, 5.6, 20, -1.95, 0.42] },                                /* 02 폐수 약품탱크 · 화학물질 저장소 (서측) */
      { t: 2.05, p: [-10.4, 2.6, 5.6, 19, -2.45, 0.40] },                                /* 클로즈업 유지 · 미세 오빗 */
      { t: 2.85, p: [4.5, 3.2, 5.6, 21, -3.95, 0.42] },                                  /* 03 가스저장소 · 액화질소탱크(LN2) — 남→동측 */
      { t: 3.20, p: [4.5, 3.2, 5.6, 20, -4.45, 0.40] },                                  /* 클로즈업 유지 · 미세 오빗 */
      { t: 3.95, p: [0, 2.4, 4.2, 50, -5.05, 0.58] },                                    /* Act 4 · 워드마크 와이드 — 로고 페이드인과 함께 도착 */
      { t: 5.20, p: [0.25, 2.45, 4.3, 50.5, -5.14, 0.585] },                             /* 스테이 — 미세 오빗/호흡 */
      { t: 6.50, p: [0.40, 2.35, 4.2, 52.0, -5.24, 0.58] },                              /* 스테이 — 느린 푸시인 */
      { t: 7.75, p: [0.20, 2.10, 3.9, 54.0, -5.36, 0.63] },                              /* 스테이 종료 */
      { t: 8.08, p: [0.08, 1.70, 3.7, 57.0, -5.50, 0.69] },                              /* 0.3초 감속 숨 고르기 */
      { t: DUR, p: [home.tx, home.ty, home.tz, home.dist, yEnd, home.pitch] }            /* Act 5 · 기본 3D 시점 무중단 안착(연속 yaw) */
    ];
  }

  /* ---------------------------------------------------------- timeline UI */
  function updateUi(t) {
    var e = ST.el; if (!ST.ov || !e.irpCineLogo) return;
    var L = ST.last;
    if (e.irpCineProg) e.irpCineProg.style.transform = 'scaleX(' + clamp(t / ST.dur, 0, 1).toFixed(4) + ')';
    var barIn = eoo(seg(t, 0.06, 0.82)), barOut = 1 - eio(seg(t, L2 + 0.04, DUR - 0.02));
    var bp = barIn * barOut;
    var lbFrac = ST.mobile ? 0.05 : 0.09, basePx = Math.round(ST.sh * lbFrac);
    var tbh = Math.max(18, basePx), bbh = Math.max(16, basePx);
    var hT = Math.round(bp * tbh), hB = Math.round(bp * bbh);
    if (e.irpCineBarT) e.irpCineBarT.style.height = hT + 'px';
    if (e.irpCineBarB) e.irpCineBarB.style.height = hB + 'px';
    ST.ov.style.setProperty('--tbh', hT + 'px');
    ST.ov.style.setProperty('--bbh', hB + 'px');
    ST.ov.style.setProperty('--optb', Math.max(2, Math.round((hB - 14) / 2)) + 'px');
    if (e.irpCineVeil) e.irpCineVeil.style.opacity = (ST.reduced ? 1 - eoo(seg(t, 0, 0.33)) : 1 - eoo(seg(t, 0, 0.64))).toFixed(3);
    L.bars = hT;

    if (ST.reduced) {
      var rIn = eoo(seg(t, 0.03, 0.32)), rOut = eio(seg(t, ST.dur - 0.40, ST.dur - 0.10));
      e.irpCineLogo.style.opacity = (rIn * (1 - rOut)).toFixed(3);
      e.irpCineLogo.style.transform = 'scale(' + (0.985 + 0.015 * rIn).toFixed(4) + ')';
      if (e.irpCineRule) e.irpCineRule.style.transform = 'scaleX(1)';
      if (e.irpCineSub) { e.irpCineSub.style.opacity = rIn.toFixed(3); e.irpCineSub.style.letterSpacing = '0.24em'; e.irpCineSub.style.paddingLeft = '0.24em'; }
      if (e.irpCineCap) e.irpCineCap.classList.remove('on');
      L.act = 4; L.shimmer = -1; L.flare = 0; L.logoOp = +e.irpCineLogo.style.opacity;
      return;
    }

    /* 캡션 */
    var cur = null, i;
    for (i = 0; i < CAPS.length; i++) if (t >= CAPS[i].a && t < CAPS[i].b) { cur = CAPS[i]; break; }
    if (cur) {
      if (ST.capKey !== cur.k) { ST.capKey = cur.k; if (e.irpCineCap) { e.irpCineCap.querySelector('.n').textContent = cur.n; e.irpCineCap.querySelector('.t').textContent = cur.t; e.irpCineCap.querySelector('.s').textContent = cur.s; } }
      if (e.irpCineCap) e.irpCineCap.classList.add('on');
      L.caption = cur.k;
    } else { if (e.irpCineCap) e.irpCineCap.classList.remove('on'); L.caption = ''; }

    /* 로고 */
    var pIn = seg(t, L0, L1), eIn = eoo(pIn), pOut = eio(seg(t, L2, DUR));
    var logoOp = eIn * (1 - pOut);
    var logoSc = (0.955 + 0.045 * eIn) * (1 + 0.02 * eos(seg(t, L1, L2))) + 0.025 * pOut;
    e.irpCineLogo.style.opacity = logoOp.toFixed(3);
    e.irpCineLogo.style.transform = 'scale(' + logoSc.toFixed(4) + ')';
    L.logoOp = +logoOp.toFixed(3); L.logoScale = +logoSc.toFixed(4);

    /* 룰 라인 · 서브타이틀(로고 완성 0.3초 뒤 자간이 모이며 페이드인) */
    var rp = eoo(seg(t, L0 + 0.40, L1 + 0.22));
    if (e.irpCineRule) e.irpCineRule.style.transform = 'scaleX(' + rp.toFixed(3) + ')';
    var sp = eoo(seg(t, L1 + 0.30, L1 + 1.22));
    var lsA = ST.mobile ? 0.24 : 0.46, lsB = ST.mobile ? 0.08 : 0.22, lsN = lsA + (lsB - lsA) * sp;
    if (e.irpCineSub) { e.irpCineSub.style.opacity = sp.toFixed(3); e.irpCineSub.style.letterSpacing = lsN.toFixed(4) + 'em'; e.irpCineSub.style.paddingLeft = lsN.toFixed(4) + 'em'; e.irpCineSub.style.transform = 'translateY(' + (5 * (1 - sp)).toFixed(2) + 'px)'; }

    /* 대각선 라이트 쉬머 (background-clip:text) */
    var shP = -1, shPass = 0, shK = 0;
    for (i = 0; i < SHIMS.length; i++) { var sh = SHIMS[i], sp2 = seg(t, sh.a, sh.b); if (sp2 > 0 && sp2 < 1) { shP = sp2; shPass = i + 1; shK = Math.pow(Math.sin(Math.PI * sp2), 0.8) * sh.k; break; } }
    if (e.irpCineShine) {
      if (shP >= 0) {
        e.irpCineShine.style.opacity = shK.toFixed(3);
        e.irpCineShine.style.backgroundSize = Math.round(ST.wmW * 0.5) + 'px 100%';
        e.irpCineShine.style.backgroundPosition = ((-0.5 + 1.5 * shP) * ST.wmW).toFixed(1) + 'px 0';
      } else if (L.shimmer >= 0) e.irpCineShine.style.opacity = '0';
    }
    L.shimmer = shP < 0 ? -1 : +shP.toFixed(3); L.shimmerPass = shPass;

    /* 아나몰픽 플레어 1px 빔 */
    var flS = 0, flO = 0;
    for (i = 0; i < FLARES.length; i++) {
      var f = FLARES[i], fp = seg(t, f.a, f.a + f.d);
      if (fp > 0 && fp < 1) {
        var gs = eoo(Math.min(1, fp / 0.40)), fo = (1 - eos(Math.max(0, (fp - 0.16) / 0.84))) * f.amp;
        if (gs > flS) flS = gs; if (fo > flO) flO = fo;
      }
    }
    if (e.irpCineFlare) { e.irpCineFlare.style.opacity = flO.toFixed(3); e.irpCineFlare.style.transform = 'scaleX(' + flS.toFixed(3) + ')'; }
    L.flare = +flO.toFixed(3);

    /* 미세 스파클 4점 */
    for (i = 0; i < e.sparks.length && i < SPARKS.length; i++) {
      var sk = SPARKS[i], p = seg(t, sk.c - sk.d / 2, sk.c + sk.d / 2), sn = p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0;
      e.sparks[i].style.opacity = (sn * sn * 0.92).toFixed(3);
      e.sparks[i].style.transform = 'scale(' + (0.45 + 0.85 * sn * sk.s).toFixed(3) + ')';
    }

    L.act = t < 1.60 ? 1 : t < 2.90 ? 2 : t < L0 ? 3 : t < DUR - 0.3 ? 4 : 5;
  }

  /* ---------------------------------------------------------- start / tick / end */
  var HUDT = { t1: 0, t2: 0 };
  function hudStage(st, n) {
    if (!st) return;
    try {
      if (n === 1) {
        st.classList.remove('irp-cine-on'); st.classList.add('irp-cine-s1');
        HUDT.t1 = setTimeout(function () { try { st.classList.add('irp-cine-s2'); } catch (e) {} HUDT.t2 = setTimeout(function () { hudClear(st); }, 1000); }, 260);
      } else hudClear(st);
    } catch (e) {}
  }
  function hudClear(st) {
    try { if (HUDT.t1) { clearTimeout(HUDT.t1); HUDT.t1 = 0; } if (HUDT.t2) { clearTimeout(HUDT.t2); HUDT.t2 = 0; } } catch (e) {}
    try {
      (st ? [st] : [document.getElementById('hmiStage'), document.getElementById('heatStage')]).forEach(function (x) { if (x) { x.classList.remove('irp-cine-on'); x.classList.remove('irp-cine-s1'); x.classList.remove('irp-cine-s2'); } });
    } catch (e2) {}
  }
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
      ST.t0 = nowMs(); ST.on = true; ST.src = src || 'auto'; ST.autoPlayed = true; ST.paused = false; ST.pauseAt = -1;
      ST.last = { act: 0, shimmer: -1, shimmerPass: 0, flare: 0, logoOp: 0, logoScale: 1, bars: 0, caption: '' };
      cacheEl();
      adp.stage.classList.remove('irp-cine-s1', 'irp-cine-s2');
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
      ST.rsH = function () { try { cacheEl(); } catch (e) {} };
      window.addEventListener('resize', ST.rsH);
      try { audioStart(); } catch (eA) {}
      updateUi(0);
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
    if (ST.rsH) { try { window.removeEventListener('resize', ST.rsH); } catch (e2b) {} ST.rsH = null; }
    var ov = ST.ov;
    if (instant) { try { if (ST.stage) ST.stage.classList.remove('irp-cine-on'); } catch (e3) {} }
    ST.ov = null; ST.stage = null; ST.keys = null; ST.adp = null; ST.on = false; ST.capKey = ''; ST.kind = ''; ST.el = {};
    if (ov) {
      if (instant || !ov.isConnected) { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e4) {} }
      else { try { ov.classList.remove('on'); ov.classList.add('leaving'); } catch (e5) {} setTimeout(function () { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e6) {} }, 540); }
    }
  }
  function finish() { if (!ST.on) return; var st = ST.stage; settleHome(); hudStage(st, 1); teardown(false); }
  function skip() { if (!ST.on) return; var st = ST.stage; settleHome(); hudStage(st, 0); teardown(false); }
  function abort() { if (!ST.on) { try { var o = document.getElementById('irpCineOv'); if (o && o.parentNode) o.parentNode.removeChild(o); } catch (e0) {} hudClear(); return; } var st = ST.stage; settleHome(); hudClear(st); teardown(true); }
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
      setTimeout(function () { try { if (!ST.on) start('auto', 'heat'); } catch (e) {} }, 130);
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
    var lg = document.getElementById('irpCineLogo'), cap = document.getElementById('irpCineCap'), L = ST.last;
    return { on: ST.on, t: ST.on ? +(ST.paused ? ST.tPause : ((nowMs() - ST.t0) / 1000)).toFixed(2) : 0, dur: ST.dur, reduced: ST.reduced, src: ST.src, kind: ST.kind, paused: ST.paused,
      act: L.act, phase: ST.capKey, capOn: !!(cap && cap.classList.contains('on')), capText: cap ? cap.textContent : '',
      logoOn: !!(lg && +lg.style.opacity > 0.5), logoOp: L.logoOp, logoScale: L.logoScale, shimmer: L.shimmer, shimmerPass: L.shimmerPass, flare: L.flare, bars: L.bars,
      stage: { w: Math.round(ST.sw), h: Math.round(ST.sh), mobile: ST.mobile },
      overlay: !!(ST.ov || document.getElementById('irpCineOv')), overlayDom: !!document.getElementById('irpCineOv'),
      audio: ST.audio ? { state: ST.audio.ctx ? ST.audio.ctx.state : null, nodes: ST.audio.nodes.length } : null,
      prefs: { mute: ST.prefs.mute, vol: ST.prefs.vol, skip: ST.prefs.skip }, autoPlayed: ST.autoPlayed, cam: c };
  }
  function reset() { try { abort(); ST.autoPlayed = false; ST.manualTry = 0; ST.paused = false; ST.pauseAt = -1; } catch (e) {} }
  /* QA/검수용 — 지정 시각에서 프레임 고정(스크린샷)·재개 */
  function hold(sec) { ST.pauseAt = (sec == null) ? -1 : Number(sec); if (ST.paused && ST.pauseAt >= 0) { ST.paused = false; ST.t0 = nowMs() - ST.pauseAt * 1000; ST.raf = requestAnimationFrame(onTick); } }
  function resume() { if (ST.paused) { ST.paused = false; ST.pauseAt = -1; ST.t0 = nowMs() - (ST.tPause || 0) * 1000; ST.raf = requestAnimationFrame(onTick); } }

  window.__IRPIntro3D = { onHeatReady: onHeatReady, start: start, skip: skip, play: playManual, state: state, reset: reset, hold: hold, resume: resume, prefs: prefsLoad,
    renderOfflineWav: renderOfflineWav, downloadWav: downloadOfflineWav, timeline: { dur: DUR, L0: L0, L1: L1, L2: L2, L3: L3, shims: SHIMS } };

  /* 수동 재생 버튼 — hmi-ctl · heat-ctl (문서 위임) */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-irpintro="play"]') : null; if (!t) return;
    e.preventDefault(); e.stopPropagation(); playManual();
  }, true);
  injectCss();
  clearInterval(ST.pollT); ST.pollT = setInterval(poll, 320);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { poll(); });
})();
