/* ============================================================================
   [2027-01-01 · 시네마틱 재작] E-ENGINE · 3D 시네마틱 오프닝 (크레딧 0원 · 외부 CDN 0 · 외부 파일 0)
   · 홈 3D 마곡 토탈 뷰(start3D) 준비 완료 시 1회 자동 재생(생략 설정 시 미재생) · 상단 「▶ 오프닝」 수동 재생
   · 실제 Three.js r160 씬 카메라(T3 궤도 파라미터)를 Catmull-Rom(Hermite) 6D 곡선으로 보간 — 전체 9.2초
       Act 1  MAGOK DP2 (0.0~1.95)   → Act 2  WWT & UTILITY (1.95~3.6) → Act 3  SAFETY & GAS (3.6~4.7)
       → Act 4  시네마틱 로고 스테이 (로고 페이드인 0.9초 + 3.0초 스테이 + 0.3초 감속 숨 고르기)
       → Act 5  기본 관제 시점(focusScaled) 무중단 안착 + HUD 2단 페이드인
   · 연출: 2.39:1 시네마스코프 레터박스(인트로 동안 상/하단 바 → Act 5 스르륵 걷힘) · 딥 네이비 비네팅 · 필름 그레인
     · 로고 천천히 페이드인 + 미세 줌인 · 대각선 라이트 쉬머(background-clip:text) 2회 · 아나몰픽 플레어 1px 빔
     · 미세 스파클 4점 · 서브타이틀 0.3초 늦게 자간 조임 · 스테이 중 카메라 미세 오빗/호흡
   · 사운드: WebAudio 레이어드 시네마틱 스코어(외부 파일 0 · 기본 음량 35 · MUTE · 생략) — 따뜻한 서브 베이스 +
     미니멀 패드 코드 진행(Dm9 → B♭maj7 → Fmaj9 → Cmaj9, 로우패스 스윕) + 로고 임팩트 + 쉬머 타이밍 크리스탈 벨(리버브)
     localStorage ee_3d_intro_prefs_v1 · SKIP ✕ / Esc 즉시 정리 · 오류/2D 폴백 시 즉시 메인 진입 · Three 리소스 추가 0
   ========================================================================== */
(function () {
  'use strict';
  if (window.__EEIntro3D) return;

  var PREF_KEY = 'ee_3d_intro_prefs_v1';
  var DUR = 9.1, DUR_RED = 1.25;
  /* 타임라인 — 로고: L0 페이드인 시작 → L1 완전 표시(스테이 시작) → L2 스테이 종료(3.0초) → L3 감속 숨 고르기 종료 → DUR 안착 */
  var L0 = 4.50, L1 = 5.40, L2 = 8.50, L3 = 8.80;
  var CAPS = [
    { k: 'c1', n: '01', t: 'MAGOK DP2', s: '마곡 DP2 사업장 · 3D 공정 트윈', a: 0.22, b: 1.72 },
    { k: 'c2', n: '02', t: 'WWT & UTILITY', s: '폐수처리장 · 수질 약품탱크 · 대기·UT', a: 1.86, b: 3.42 },
    { k: 'c3', n: '03', t: 'SAFETY & GAS', s: '가스·질소 · 화학물질 · W1동 · SLC동', a: 3.54, b: 4.42 }
  ];
  /* 대각선 라이트 쉬머 2회 — 두 번째는 조금 약하게(은은) */
  var SHIMS = [{ a: L1 + 0.10, b: L1 + 1.05, k: 1.0 }, { a: L1 + 1.62, b: L1 + 2.47, k: 0.62 }];
  /* 아나몰픽 플레어 펄스 — 로고 완성 순간(메인) + 2차 쉬머(약하게) */
  var FLARES = [{ a: L1 - 0.18, d: 1.55, amp: 0.95 }, { a: L1 + 1.82, d: 1.25, amp: 0.46 }];
  /* 미세 스파클 4점 — 스테이 동안 은은하게 트윙클(가장자리) */
  var SPARKS = [
    { x: 19.5, y: 33.0, c: 5.98, d: 0.95, s: 1.0 },
    { x: 79.0, y: 30.5, c: 6.52, d: 1.00, s: 0.85 },
    { x: 16.0, y: 65.0, c: 7.20, d: 1.05, s: 0.9 },
    { x: 83.5, y: 68.5, c: 7.72, d: 0.95, s: 0.8 }
  ];
  var COL = { a: '127,196,255', w: '232,244,255' };   /* E-ENGINE 시네마틱 아이스 블루 */

  var ST = { on: false, t0: 0, dur: DUR, reduced: false, raf: 0, ov: null, stage: null, audio: null,
    prefs: { mute: false, vol: 35, skip: false }, keys: null, capKey: '', autoPlayed: false, manualPending: false,
    keyH: null, src: 'auto', ends: 0, autoTimer: 0, paused: false, pauseAt: -1, tPause: 0,
    sh: 300, sw: 720, mobile: false, wmW: 200, s1t: 0, s2t: 0, hudT: 0, sr: 0,
    el: {}, last: { act: 0, shimmer: -1, shimmerPass: 0, flare: 0, logoOp: 0, logoScale: 1, bars: 0, caption: '' } };

  /* ---------------------------------------------------------- helpers */
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)); }
  function seg(t, a, b) { if (b <= a) return t >= b ? 1 : 0; return Math.max(0, Math.min(1, (t - a) / (b - a))); }
  function eoo(x) { x = 1 - x; return 1 - x * x * x; }                                    /* easeOutCubic */
  function eio(x) { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }  /* easeInOutCubic */
  function eos(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }        /* smoothstep */
  function prefsLoad() {
    var d = { mute: false, vol: 35, skip: false };
    try { var raw = localStorage.getItem(PREF_KEY); if (raw) { var o = JSON.parse(raw); if (o && typeof o === 'object') { d.mute = !!o.mute; d.vol = Math.round(clamp(o.vol, 0, 100)); d.skip = !!o.skip; } } } catch (e) {}
    return d;
  }
  function prefsSave() { try { localStorage.setItem(PREF_KEY, JSON.stringify({ mute: !!ST.prefs.mute, vol: Math.round(clamp(ST.prefs.vol, 0, 100)), skip: !!ST.prefs.skip })); } catch (e) {} }

  /* ---------------------------------------------------------- 시네마틱 스코어 (WebAudio · 외부 파일 0)
     Dm9 → B♭maj7 → Fmaj9 → Cmaj9 · 따뜻한 서브 베이스 + 미니멀 패드(로우패스 스윕) + 로고 임팩트 + 크리스탈 벨(리버브) */
  var SCORE = {
    chords: [
      { a: 0.00, b: 2.05, sub: 73.42, sub2: 146.83, tones: [146.83, 220.00, 261.63, 329.63, 349.23] },  /* Dm9  (D2) */
      { a: 1.88, b: 3.72, sub: 58.27, sub2: 116.54, tones: [116.54, 174.61, 220.00, 293.66, 349.23] },  /* B♭maj7 (B♭1) */
      { a: 3.52, b: 5.02, sub: 87.31, sub2: 174.61, tones: [174.61, 220.00, 261.63, 329.63, 392.00] },  /* Fmaj9 (F2) */
      { a: 4.82, b: 9.30, sub: 65.41, sub2: 130.81, tones: [130.81, 196.00, 293.66, 329.63, 493.88] }   /* Cmaj9 (C2) — 로고 */
    ],
    lpf: [[0.00, 360], [1.90, 600], [3.55, 980], [4.72, 1750], [5.55, 2350], [8.45, 1300], [9.35, 520]],
    air: [{ t: 0.02, d: 1.7, f0: 260, f1: 880, g: 0.030 }, { t: 1.80, d: 1.5, f0: 420, f1: 1250, g: 0.024 }, { t: 3.45, d: 1.35, f0: 640, f1: 1700, g: 0.022 }, { t: L0, d: 1.5, f0: 900, f1: 130, g: 0.045 }, { t: 5.80, d: 1.05, f0: 4200, f1: 7600, g: 0.011 }, { t: 7.26, d: 0.95, f0: 3800, f1: 6600, g: 0.008 }],
    impact: { t: L0, g: 0.15, body: 98.0 },
    /* 크리스탈 벨 — 로고 페이드인·쉬머 피크(6.18s · 7.63s) 타이밍 */
    bells: [{ t: 4.56, f: 659.25, g: 0.1152, d: 2.9 }, { t: 4.92, f: 783.99, g: 0.1056, d: 2.7 }, { t: 5.26, f: 987.77, g: 0.1440, d: 3.1 },
      { t: 5.58, f: 1174.66, g: 0.0960, d: 2.7 }, { t: 5.96, f: 1318.51, g: 0.1392, d: 3.2 }, { t: 6.04, f: 1567.98, g: 0.0912, d: 2.9 },
      { t: 6.85, f: 987.77, g: 0.0720, d: 2.5 }, { t: 7.40, f: 1174.66, g: 0.1008, d: 2.8 }, { t: 7.48, f: 783.99, g: 0.0768, d: 2.7 }]
  };

  function makeImpulse(ctx, seconds) {
    var sr = ctx.sampleRate, len = Math.max(1, Math.floor(sr * seconds));
    var buf = ctx.createBuffer(2, len, sr), ch, i, d, sum = 0, t;
    for (ch = 0; ch < 2; ch++) {
      d = buf.getChannelData(ch);
      for (i = 0; i < len; i++) { t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * (i < sr * 0.014 ? i / (sr * 0.014) : 1); }
    }
    for (ch = 0; ch < 2; ch++) { d = buf.getChannelData(ch); for (i = 0; i < len; i++) sum += d[i] * d[i]; }
    var k = 0.56 / Math.max(1e-9, Math.sqrt(sum));                       /* 잔향 에너지 정규화(드라이 대비 ~0.56) */
    for (ch = 0; ch < 2; ch++) { d = buf.getChannelData(ch); for (i = 0; i < len; i++) d[i] *= k; }
    return buf;
  }

  /* ctx·t0(스코어 0초에 해당하는 ctx 시각)·dur 를 받아 전체 스코어를 예약한다 (라이브·오프라인 렌더 공용) */
  function scoreBuild(ctx, t0, dur, reduced) {
    var nodes = [], i, j;
    function reg() { for (var z = 0; z < arguments.length; z++) nodes.push(arguments[z]); }
    var master = ctx.createGain(); reg(master); master.connect(ctx.destination);
    master.gain.value = 1;
    var bus = ctx.createGain(); reg(bus); bus.connect(master);
    var total = dur + 0.42;
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.linearRampToValueAtTime(0.92, t0 + Math.min(0.95, total * 0.32));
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
      var o = ctx.createOscillator(), g = ctx.createGain(), o2 = ctx.createOscillator(), g2 = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f2;
      g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + atk);
      g.gain.setValueAtTime(gain, Math.max(start + atk + 0.02, end - rel)); g.gain.linearRampToValueAtTime(0.0001, end);
      g2.gain.setValueAtTime(0.0001, start); g2.gain.linearRampToValueAtTime(gain * 0.16, start + atk);
      g2.gain.setValueAtTime(gain * 0.16, Math.max(start + atk + 0.02, end - rel)); g2.gain.linearRampToValueAtTime(0.0001, end);
      o.connect(g); g.connect(bus); o2.connect(g2); g2.connect(bus);
      o.start(start); o.stop(end + 0.05); o2.start(start); o2.stop(end + 0.05); reg(o, g, o2, g2);
    }
    function padChord(a, b, tones, gain) {
      var cg = ctx.createGain(); reg(cg); cg.connect(padLP);
      cg.gain.setValueAtTime(0.0001, a);
      cg.gain.linearRampToValueAtTime(gain, a + 0.9);
      cg.gain.setValueAtTime(gain, Math.max(a + 0.95, b - 1.15));
      cg.gain.linearRampToValueAtTime(0.0001, b);
      var pans = [0, -0.34, 0.30, -0.20, 0.22, -0.26, 0.28];
      for (var k = 0; k < tones.length; k++) {
        var o = ctx.createOscillator(), og = ctx.createGain();
        o.type = (k === 0) ? 'sine' : 'triangle'; o.frequency.value = tones[k]; o.detune.value = (k % 2 ? 4 : -3.5);
        og.gain.value = (k === 0 ? 0.85 : 0.52);
        o.connect(og);
        if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pans[k % pans.length]; og.connect(pn); pn.connect(cg); reg(pn); }
        else og.connect(cg);
        o.start(a); o.stop(b + 0.06); reg(o, og);
      }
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
      o.type = 'sine'; o.frequency.setValueAtTime(64, start); o.frequency.exponentialRampToValueAtTime(35, start + 1.15);
      g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(gain, start + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, start + 1.75);
      o.connect(g); g.connect(bus); o.start(start); o.stop(start + 1.8); reg(o, g);
      if (body) {
        var o2 = ctx.createOscillator(), g2 = ctx.createGain();
        o2.type = 'triangle'; o2.frequency.setValueAtTime(body, start); o2.frequency.exponentialRampToValueAtTime(body * 0.72, start + 0.8);
        g2.gain.setValueAtTime(0.0001, start); g2.gain.linearRampToValueAtTime(gain * 0.55, start + 0.03); g2.gain.exponentialRampToValueAtTime(0.0001, start + 0.95);
        o2.connect(g2); g2.connect(bus); o2.start(start); o2.stop(start + 1.0); reg(o2, g2);
      }
    }
    var bellN = 0;
    function bell(start, f, gain, d) {
      var parts = [[1, 1, 1], [2.005, 0.24, 0.62], [3.02, 0.085, 0.42], [4.12, 0.038, 0.28]];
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
      subNote(t0 + 0.02, t0 + total, 73.42, 146.83, 0.085, 0.18, 0.5);
      padChord(t0 + 0.02, t0 + total, [146.83, 220.00, 261.63, 329.63, 349.23], 0.150);
      bell(t0 + 0.10, 659.25, 0.0990, 1.3); bell(t0 + 0.22, 987.77, 0.0880, 1.3);
    } else {
      for (i = 0; i < SCORE.chords.length; i++) {
        var c = SCORE.chords[i];
        var e = Math.min(c.b + 0.30, total);
        subNote(t0 + c.a, t0 + e, c.sub, c.sub2, 0.082, 0.75, 0.95);
        padChord(t0 + c.a, t0 + e, c.tones, 0.125);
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
      var t0 = ctx.currentTime + 0.025;
      var built = scoreBuild(ctx, t0, ST.reduced ? DUR_RED : DUR, ST.reduced);
      built.master.gain.value = v0;
      ST.audio = { ctx: ctx, nodes: built.nodes, master: built.master, bus: built.bus };
      ST.sr = ctx.sampleRate || 44100;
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

  /* ---------------------------------------------------------- 오프라인 렌더(ZIP 아님 · 데모 영상용 실제 WebAudio 스코어 → WAV) */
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
  /* 실제 라이브 스코어와 동일한 scoreBuild 를 OfflineAudioContext 에서 렌더 → 16bit 스테레오 WAV 다운로드 */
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
      var b64 = btoa(chunks.join(''));
      return { bytes: bytes.length, sr: rate, dur: total, b64: b64 };
    });
  }
  function downloadOfflineWav(volPct, sr) {
    return renderOfflineWav(volPct, sr).then(function (r) {
      var bin = atob(r.b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var blob = new Blob([arr], { type: 'audio/wav' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = 'ee_cinematic_score.wav'; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 4000);
      return { bytes: r.bytes, sr: r.sr, dur: r.dur };
    });
  }

  /* ---------------------------------------------------------- CSS (1회 주입) */
  function injectCss() {
    if (document.getElementById('ee-intro3d-css')) return;
    var grain = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'140\' height=\'140\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.92\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'.6\'/%3E%3C/svg%3E")';
    var s = document.createElement('style'); s.id = 'ee-intro3d-css';
    s.textContent = [
      /* HUD 2단 페이드인 */
      '#stage3d.ee-cine-on .hud,#stage3d.ee-cine-on .ctl,#stage3d.ee-cine-on .hint3d,#stage3d.ee-cine-on .badge3d{opacity:0!important;pointer-events:none!important;transition:opacity .22s ease}',
      '@keyframes eeHudIn{0%{opacity:0}46%{opacity:.56}100%{opacity:1}}',
      '#stage3d.ee-cine-s1 .hud{opacity:1!important;animation:eeHudIn .62s cubic-bezier(.3,.1,.3,1) both}',
      '#stage3d.ee-cine-s1 .ctl,#stage3d.ee-cine-s1 .hint3d,#stage3d.ee-cine-s1 .badge3d{opacity:0!important;pointer-events:none!important}',
      '#stage3d.ee-cine-s2 .ctl{opacity:1!important;pointer-events:auto!important;animation:eeHudIn .58s cubic-bezier(.3,.1,.3,1) both}',
      '#stage3d.ee-cine-s2 .hint3d,#stage3d.ee-cine-s2 .badge3d{opacity:1!important;animation:eeHudIn .58s cubic-bezier(.3,.1,.3,1) both}',
      /* 오버레이 루트 */
      '.ee-cine{position:absolute;inset:0;z-index:45;overflow:hidden;color:#eaf3ff;opacity:0;transition:opacity .40s ease;pointer-events:none;font-family:"Noto Sans KR","Malgun Gothic",system-ui,sans-serif}',
      '.ee-cine *{box-sizing:border-box}',
      '.ee-cine.on{opacity:1}',
      '.ee-cine.leaving{opacity:0;transition:opacity .48s ease}',
      /* 깊이감 — 비네팅 + 상하 그라디언트 + 필름 그레인 + 개막 암전 */
      '.ee-cine-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(118% 96% at 50% 46%,rgba(2,7,18,0) 44%,rgba(2,7,18,.36) 76%,rgba(1,4,11,.86) 100%),linear-gradient(180deg,rgba(2,6,15,.44) 0%,rgba(2,6,15,0) 24%,rgba(2,6,15,0) 74%,rgba(1,5,13,.52) 100%)}',
      '.ee-cine-grain{position:absolute;inset:0;pointer-events:none;opacity:.075;mix-blend-mode:soft-light;background-image:' + grain + ';background-size:140px 140px}',
      '.ee-cine-veil{position:absolute;inset:0;pointer-events:none;background:#01040a;opacity:0}',
      /* 2.39:1 시네마스코프 레터박스 */
      '.ee-cine-bar{position:absolute;left:0;right:0;height:0;pointer-events:none;background:linear-gradient(180deg,#010308,#02060e);will-change:height}',
      '.ee-cine-bar.t{top:0;box-shadow:0 1px 0 rgba(140,190,255,.10),0 12px 28px rgba(0,0,0,.42)}',
      '.ee-cine-bar.b{bottom:0;box-shadow:0 -1px 0 rgba(140,190,255,.10),0 -12px 28px rgba(0,0,0,.42)}',
      /* 상단 브랜드 + 컨트롤 (레터박스 상단 바 안에 정렬) */
      '.ee-cine-top{position:absolute;left:0;right:0;top:0;height:var(--tbh,0px);display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px;pointer-events:none}',
      '.ee-cine-brand{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:900;letter-spacing:.16em;color:#dcecff;text-shadow:0 1px 8px rgba(0,0,0,.6);white-space:nowrap;min-width:0}',
      '.ee-cine-brand i{width:6px;height:6px;border-radius:50%;background:#7fc4ff;box-shadow:0 0 10px #7fc4ff;flex:none}',
      '.ee-cine-brand span{font-weight:600;letter-spacing:.08em;font-size:9.5px;color:#8fb0dc;overflow:hidden;text-overflow:ellipsis}',
      '.ee-cine-ctl{display:flex;align-items:center;gap:5px;pointer-events:auto;flex:none}',
      '.ee-cine .ee-cine-btn{display:inline-flex;align-items:center;justify-content:center;min-height:24px !important;min-width:0 !important;padding:0 8px;border-radius:7px;border:1px solid rgba(124,178,255,.38);background:rgba(6,15,32,.72);color:#dfeaff;font-size:10.5px;font-weight:800;cursor:pointer;white-space:nowrap;line-height:1}',
      '.ee-cine .ee-cine-btn:hover{border-color:#7fc4ff;color:#fff}',
      '.ee-cine .ee-cine-btn:focus-visible{outline:2px solid #7fc4ff;outline-offset:2px}',
      '.ee-cine-skip{border-color:rgba(255,210,63,.5);color:#ffe9a3}',
      '.ee-cine-vol{display:inline-flex;align-items:center}',
      '.ee-cine .ee-cine-vol input{width:68px !important;height:20px !important;min-height:0 !important;min-width:0 !important;accent-color:#7fc4ff;cursor:pointer;margin:0}',
      '.ee-cine-volv{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:9.5px;color:#b9d2f4;min-width:28px;text-align:right}',
      /* 캡션 — 하단 바 위 */
      '.ee-cine-cap{position:absolute;left:18px;bottom:calc(var(--bbh,24px) + 12px);display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;max-width:calc(100% - 36px);opacity:0;transform:translateY(8px);transition:opacity .34s ease,transform .34s ease;text-shadow:0 2px 14px rgba(0,0,0,.85);pointer-events:none;padding-left:10px}',
      '.ee-cine-cap::before{content:"";position:absolute;left:0;top:3px;bottom:3px;width:2px;border-radius:2px;background:linear-gradient(180deg,#7fc4ff,rgba(127,196,255,.12))}',
      '.ee-cine-cap.on{opacity:1;transform:none}',
      '.ee-cine-cap .n{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;font-weight:900;color:#ffd23f;letter-spacing:.08em}',
      '.ee-cine-cap .sep{color:#6f8db6;font-size:10.5px}',
      '.ee-cine-cap .t{font-size:clamp(13px,1.5vw,16.5px);font-weight:900;letter-spacing:.13em;color:#f2f8ff}',
      '.ee-cine-cap .s{flex-basis:100%;font-size:10.5px;font-weight:600;color:#a9c3e6;letter-spacing:.01em}',
      /* 로고 — 천천히 페이드인 + 미세 줌인, 스테이 동안 미세 푸시인 */
      '.ee-cine-logo{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;opacity:0;pointer-events:none;transform-origin:50% 50%;will-change:opacity,transform;background:radial-gradient(46% 40% at 50% 50%,rgba(2,7,20,.56),rgba(2,7,20,0) 78%)}',
      '.ee-cine-wm{display:flex;flex-direction:column;align-items:center}',
      '.ee-cine-wordwrap{position:relative;display:inline-block;line-height:1}',
      '.ee-cine-wordwrap b{display:block;font-size:clamp(27px,4.35vw,50px);font-weight:900;letter-spacing:.2em;padding-left:.2em;white-space:nowrap;line-height:1.06}',
      '.ee-cine-word{color:#f4f9ff;text-shadow:0 0 30px rgba(96,162,255,.38),0 4px 30px rgba(0,0,0,.85)}',
      '.ee-cine-sh{position:absolute;left:0;top:0;right:0;bottom:0;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(104deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0) 38%,rgba(196,228,255,.55) 45%,rgba(255,255,255,.99) 50%,rgba(196,228,255,.55) 55%,rgba(255,255,255,0) 62%,rgba(255,255,255,0) 100%);background-repeat:no-repeat;background-size:50% 100%;background-position:-999px 0;opacity:0;text-shadow:none !important;pointer-events:none}',
      '.ee-cine-flare{position:absolute;left:-34%;right:-34%;top:50%;height:1px;margin-top:-.5px;pointer-events:none;transform:scaleX(0);opacity:0;will-change:transform,opacity;background:linear-gradient(90deg,rgba(' + COL.a + ',0) 0%,rgba(' + COL.a + ',0) 6%,rgba(' + COL.a + ',.5) 32%,rgba(' + COL.w + ',.96) 50%,rgba(' + COL.a + ',.5) 68%,rgba(' + COL.a + ',0) 94%,rgba(' + COL.a + ',0) 100%);box-shadow:0 0 14px 1px rgba(' + COL.a + ',.55),0 0 42px 6px rgba(88,152,255,.22)}',
      '.ee-cine-rule{display:block;width:100%;height:1px;margin-top:11px;transform:scaleX(0);transform-origin:50% 50%;opacity:.92;background:linear-gradient(90deg,rgba(' + COL.a + ',0),rgba(' + COL.a + ',.78) 22%,#e3f0ff 50%,rgba(' + COL.a + ',.78) 78%,rgba(' + COL.a + ',0))}',
      '.ee-cine-sub{display:block;margin-top:2px;font-size:clamp(9.5px,1.02vw,12.5px);font-weight:700;letter-spacing:.46em;padding-left:.46em;color:#a9c9f2;white-space:nowrap;opacity:0;text-shadow:0 2px 14px rgba(0,0,0,.85);max-width:96%;text-align:center}',
      '.ee-cine-sp{position:absolute;width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:#eef7ff;box-shadow:0 0 8px 2px rgba(150,205,255,.85),0 0 20px 4px rgba(90,160,255,.42);opacity:0;pointer-events:none;will-change:transform,opacity}',
      '.ee-cine-sp::before,.ee-cine-sp::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none}',
      '.ee-cine-sp::before{width:26px;height:1px;background:linear-gradient(90deg,rgba(190,226,255,0),rgba(236,247,255,.96),rgba(190,226,255,0))}',
      '.ee-cine-sp::after{width:1px;height:26px;background:linear-gradient(180deg,rgba(190,226,255,0),rgba(236,247,255,.96),rgba(190,226,255,0))}',
      /* 하단 우측 — 다음부터 생략 */
      '.ee-cine-opt{position:absolute;right:12px;bottom:var(--optb,4px);display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:700;color:#a9c2e6;cursor:pointer;pointer-events:auto;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap;line-height:1}',
      '.ee-cine .ee-cine-opt input{accent-color:#7fc4ff;width:13px !important;height:13px !important;min-height:0 !important;min-width:0 !important;margin:0;cursor:pointer}',
      '.ee-cine-prog{position:absolute;left:0;right:0;bottom:0;height:2px;background:rgba(120,170,255,.14);pointer-events:none}',
      '.ee-cine-prog i{display:block;height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#3e7fe0,#7fc4ff,#e6f2ff)}',
      '@media(max-width:720px){',
      ' .ee-cine-top{padding:0 6px;gap:4px}.ee-cine-brand span{display:none}.ee-cine-brand{font-size:9.5px;letter-spacing:.12em}',
      ' .ee-cine-ctl{gap:3px}.ee-cine .ee-cine-btn{min-height:23px !important;min-width:0 !important;padding:0 6px;font-size:9.5px}.ee-cine .ee-cine-vol input{width:40px !important}.ee-cine-volv{display:none}',
      ' .ee-cine-cap{left:12px;max-width:calc(100% - 24px);padding-left:8px}.ee-cine-cap .s{font-size:9.5px}',
      ' .ee-cine-opt{right:8px;font-size:9px}',
      ' .ee-cine-sub{font-size:8.6px;letter-spacing:.08em;padding-left:.08em}',
      '}',
      '@media(prefers-reduced-motion:reduce){.ee-cine-sp,.ee-cine-flare{display:none}.ee-cine,.ee-cine-cap{transition:none}}',
      '#btnIntroTop{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 11px;border-radius:999px;border:1px solid rgba(127,196,255,.55);background:rgba(80,150,255,.14);color:#cfe6ff;font-size:12px;font-weight:800;white-space:nowrap}',
      '#btnIntroTop:hover{background:rgba(80,150,255,.26);color:#fff}',
      '@media(max-width:640px){#btnIntroTop{min-height:32px;font-size:11px;padding:0 9px}}',
      '@media print{.ee-cine{display:none!important}}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---------------------------------------------------------- overlay DOM */
  function sparkHtml() {
    var h = '';
    for (var i = 0; i < SPARKS.length; i++) h += '<i class="ee-cine-sp" data-sp="' + i + '" style="left:' + SPARKS[i].x + '%;top:' + SPARKS[i].y + '%"></i>';
    return h;
  }
  function overlayHtml() {
    var p = ST.prefs;
    return '<div class="ee-cine-vig" aria-hidden="true"></div>' +
      '<div class="ee-cine-grain" aria-hidden="true"></div>' +
      '<div class="ee-cine-veil" id="eeCineVeil" aria-hidden="true"></div>' +
      '<div class="ee-cine-bar t" id="eeCineBarT" aria-hidden="true"></div>' +
      '<div class="ee-cine-bar b" id="eeCineBarB" aria-hidden="true"></div>' +
      '<div class="ee-cine-logo" id="eeCineLogo" data-testid="ee-cine-logo">' + sparkHtml() +
        '<div class="ee-cine-wm">' +
          '<span class="ee-cine-wordwrap"><b class="ee-cine-word">E-ENGINE</b><b class="ee-cine-sh" id="eeCineShine" aria-hidden="true">E-ENGINE</b><i class="ee-cine-flare" id="eeCineFlare" aria-hidden="true"></i></span>' +
          '<i class="ee-cine-rule" id="eeCineRule" aria-hidden="true"></i>' +
        '</div>' +
        '<span class="ee-cine-sub" id="eeCineSub">MAGOK TOTAL ENGINE · 3D PROCESS TWIN</span>' +
      '</div>' +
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
  function cacheEl() {
    var e = ST.el = {};
    ['eeCineVeil', 'eeCineBarT', 'eeCineBarB', 'eeCineLogo', 'eeCineShine', 'eeCineFlare', 'eeCineRule', 'eeCineSub', 'eeCineCap', 'eeCineProg', 'eeCineMute', 'eeCineVol', 'eeCineVolV', 'eeCineSkipChk'].forEach(function (id) { e[id] = document.getElementById(id); });
    e.sparks = []; var sp = ST.ov ? ST.ov.querySelectorAll('.ee-cine-sp') : []; for (var i = 0; i < sp.length; i++) e.sparks.push(sp[i]);
    try { var ww = ST.ov ? ST.ov.querySelector('.ee-cine-wordwrap') : null; ST.wmW = ww ? ww.offsetWidth : 200; } catch (eW) { ST.wmW = 200; }
    try { var r = ST.stage.getBoundingClientRect(); ST.sw = r.width; ST.sh = r.height; ST.mobile = (window.innerWidth || 1280) <= 760; } catch (eR) {}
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
      { t: 0.00, p: [0, 3.0, 5.0, 82 * ds, -0.85, 0.32] },          /* Act 1 · MAGOK DP2 — 단지 전경 (전면 좌측 상공) */
      { t: 1.05, p: [-1.5, 2.9, 2.0, 66 * ds, -1.30, 0.31] },       /* Act 1→2 느린 푸시인 */
      { t: 1.95, p: [-10.6, 2.0, -5.0, 24 * ds, -2.15, 0.30] },     /* Act 2 · WWT & UTILITY — 집수조·반응조 클로즈업 */
      { t: 3.05, p: [9, 1.9, -5.0, 23 * ds, -2.95, 0.32] },         /* 폐수처리장 남측 돌리 — 응집·침전 → 여과 → 탈수 → 방류수조 */
      { t: 3.92, p: [2, 2.6, 9.0, 21 * ds, -3.75, 0.48] },          /* Act 3 · SAFETY & GAS — 약품탱크·가스저장소·LN2·스크러버 */
      { t: 4.50, p: [2, 4.6, 20.5, 26 * ds, -4.65, 0.42] },         /* W1동 · SLC동 (동측 상공) */
      { t: 5.18, p: [0, 3.5, 11.2, 51 * ds, -5.10, 0.47] },         /* Act 4 · 워드마크 와이드 — 로고 페이드인과 함께 도착 */
      { t: 6.40, p: [0.30, 3.55, 11.3, 49.8 * ds, -5.20, 0.472] },  /* 스테이 — 미세 오빗/호흡 (좌→) */
      { t: 7.65, p: [0.46, 3.45, 11.0, 48.4 * ds, -5.31, 0.466] },  /* 스테이 — 느린 푸시인 */
      { t: 8.50, p: [0.30, 3.15, 9.8, 46.6 * ds, -5.40, 0.478] },    /* 스테이 종료 */
      { t: 8.80, p: [0.10, 2.55, 7.0, 44.2, -5.55, 0.51] },         /* 0.3초 감속 숨 고르기 */
      { t: DUR, p: [g.tx, g.ty, g.tz, g.dist, g.yaw - Math.PI * 2, g.pitch] } /* Act 5 · 기본 관제 시점 무중단 안착(연속 yaw) */
    ];
  }

  /* ---------------------------------------------------------- timeline UI (한 타임라인 t 로 전부 결정 → hold(t) 프레임 고정 정확) */
  function updateUi(t) {
    var e = ST.el; if (!ST.ov || !e.eeCineLogo) return;
    var L = ST.last;
    if (e.eeCineProg) e.eeCineProg.style.transform = 'scaleX(' + clamp(t / ST.dur, 0, 1).toFixed(4) + ')';
    var barIn = eoo(seg(t, 0.06, 0.82)), barOut = 1 - eio(seg(t, L2 + 0.04, DUR - 0.02));
    var bp = barIn * barOut;
    var lbFrac = ST.mobile ? 0.05 : 0.09, basePx = Math.round(ST.sh * lbFrac);
    var tbh = Math.max(24, basePx), bbh = Math.max(22, basePx);
    var hT = Math.round(bp * tbh), hB = Math.round(bp * bbh);
    if (e.eeCineBarT) e.eeCineBarT.style.height = hT + 'px';
    if (e.eeCineBarB) e.eeCineBarB.style.height = hB + 'px';
    ST.ov.style.setProperty('--tbh', hT + 'px');
    ST.ov.style.setProperty('--bbh', hB + 'px');
    ST.ov.style.setProperty('--optb', Math.max(2, Math.round((hB - 14) / 2)) + 'px');
    if (e.eeCineVeil) e.eeCineVeil.style.opacity = (ST.reduced ? 1 - eoo(seg(t, 0, 0.35)) : 1 - eoo(seg(t, 0, 0.68))).toFixed(3);
    L.bars = hT;

    if (ST.reduced) {
      var rIn = eoo(seg(t, 0.03, 0.34)), rOut = eio(seg(t, ST.dur - 0.42, ST.dur - 0.10));
      e.eeCineLogo.style.opacity = (rIn * (1 - rOut)).toFixed(3);
      e.eeCineLogo.style.transform = 'scale(' + (0.985 + 0.015 * rIn).toFixed(4) + ')';
      if (e.eeCineRule) e.eeCineRule.style.transform = 'scaleX(1)';
      if (e.eeCineSub) { e.eeCineSub.style.opacity = rIn.toFixed(3); e.eeCineSub.style.letterSpacing = '0.24em'; }
      if (e.eeCineCap) e.eeCineCap.classList.remove('on');
      L.act = 4; L.shimmer = -1; L.flare = 0; L.logoOp = +e.eeCineLogo.style.opacity;
      return;
    }

    /* 캡션 */
    var cur = null, i;
    for (i = 0; i < CAPS.length; i++) if (t >= CAPS[i].a && t < CAPS[i].b) { cur = CAPS[i]; break; }
    if (cur) {
      if (ST.capKey !== cur.k) { ST.capKey = cur.k; if (e.eeCineCap) { e.eeCineCap.querySelector('.n').textContent = cur.n; e.eeCineCap.querySelector('.t').textContent = cur.t; e.eeCineCap.querySelector('.s').textContent = cur.s; } }
      if (e.eeCineCap) e.eeCineCap.classList.add('on');
      L.caption = cur.k;
    } else { if (e.eeCineCap) e.eeCineCap.classList.remove('on'); L.caption = ''; }

    /* 로고 — 0.9초 천천히 페이드인 + 미세 줌인(0.955→1) → 스테이 동안 미세 푸시인(→1.02) → 0.3초 페이드아웃 */
    var pIn = seg(t, L0, L1), eIn = eoo(pIn), pOut = eio(seg(t, L2, DUR));
    var logoOp = eIn * (1 - pOut);
    var logoSc = (0.955 + 0.045 * eIn) * (1 + 0.02 * eos(seg(t, L1, L2))) + 0.025 * pOut;
    e.eeCineLogo.style.opacity = logoOp.toFixed(3);
    e.eeCineLogo.style.transform = 'scale(' + logoSc.toFixed(4) + ')';
    L.logoOp = +logoOp.toFixed(3); L.logoScale = +logoSc.toFixed(4);

    /* 룰 라인 · 서브타이틀(로고 완성 0.3초 뒤 자간이 모이며 페이드인) */
    var rp = eoo(seg(t, L0 + 0.40, L1 + 0.22));
    if (e.eeCineRule) e.eeCineRule.style.transform = 'scaleX(' + rp.toFixed(3) + ')';
    var sp = eoo(seg(t, L1 + 0.30, L1 + 1.22));
    var lsA = ST.mobile ? 0.28 : 0.46, lsB = ST.mobile ? 0.08 : 0.22, lsN = lsA + (lsB - lsA) * sp;
    if (e.eeCineSub) { e.eeCineSub.style.opacity = sp.toFixed(3); e.eeCineSub.style.letterSpacing = lsN.toFixed(4) + 'em'; e.eeCineSub.style.paddingLeft = lsN.toFixed(4) + 'em'; e.eeCineSub.style.transform = 'translateY(' + (5 * (1 - sp)).toFixed(2) + 'px)'; }

    /* 대각선 라이트 쉬머 (background-clip:text) */
    var shP = -1, shPass = 0, shK = 0;
    for (i = 0; i < SHIMS.length; i++) { var sh = SHIMS[i], sp2 = seg(t, sh.a, sh.b); if (sp2 > 0 && sp2 < 1) { shP = sp2; shPass = i + 1; shK = Math.pow(Math.sin(Math.PI * sp2), 0.8) * sh.k; break; } }
    if (e.eeCineShine) {
      if (shP >= 0) {
        e.eeCineShine.style.opacity = shK.toFixed(3);
        e.eeCineShine.style.backgroundSize = Math.round(ST.wmW * 0.5) + 'px 100%';
        e.eeCineShine.style.backgroundPosition = ((-0.5 + 1.5 * shP) * ST.wmW).toFixed(1) + 'px 0';
      } else if (L.shimmer >= 0) e.eeCineShine.style.opacity = '0';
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
    if (e.eeCineFlare) { e.eeCineFlare.style.opacity = flO.toFixed(3); e.eeCineFlare.style.transform = 'scaleX(' + flS.toFixed(3) + ')'; }
    L.flare = +flO.toFixed(3);

    /* 미세 스파클 4점 */
    for (i = 0; i < e.sparks.length && i < SPARKS.length; i++) {
      var sk = SPARKS[i], p = seg(t, sk.c - sk.d / 2, sk.c + sk.d / 2), sn = p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0;
      e.sparks[i].style.opacity = (sn * sn * 0.92).toFixed(3);
      e.sparks[i].style.transform = 'scale(' + (0.45 + 0.85 * sn * sk.s).toFixed(3) + ')';
    }

    L.act = t < 1.95 ? 1 : t < 3.54 ? 2 : t < L0 ? 3 : t < DUR - 0.3 ? 4 : 5;
  }

  /* ---------------------------------------------------------- start / tick / end */
  var HUDT = { t1: 0, t2: 0 };
  function hudStage(st, n) {
    if (!st) return;
    try {
      if (n === 1) {
        st.classList.remove('ee-cine-on'); st.classList.add('ee-cine-s1');
        HUDT.t1 = setTimeout(function () { try { st.classList.add('ee-cine-s2'); } catch (e) {} HUDT.t2 = setTimeout(function () { hudClear(st); }, 1000); }, 260);
      } else hudClear(st);
    } catch (e) {}
  }
  function hudClear(st) {
    try { if (HUDT.t1) { clearTimeout(HUDT.t1); HUDT.t1 = 0; } if (HUDT.t2) { clearTimeout(HUDT.t2); HUDT.t2 = 0; } } catch (e) {}
    try { st = st || document.getElementById('stage3d'); if (st) { st.classList.remove('ee-cine-on'); st.classList.remove('ee-cine-s1'); st.classList.remove('ee-cine-s2'); } } catch (e2) {}
  }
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
      ST.t0 = nowMs(); ST.on = true; ST.src = src || 'auto'; ST.autoPlayed = true; ST.paused = false; ST.pauseAt = -1;
      ST.last = { act: 0, shimmer: -1, shimmerPass: 0, flare: 0, logoOp: 0, logoScale: 1, bars: 0, caption: '' };
      cacheEl();
      stage.classList.remove('ee-cine-s1', 'ee-cine-s2');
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
      ST.rsH = function () { try { cacheEl(); } catch (e) {} };
      window.addEventListener('resize', ST.rsH);
      try { audioStart(); } catch (eA) {}
      updateUi(0);
      requestAnimationFrame(function () { if (ST.ov) ST.ov.classList.add('on'); });
      ST.raf = requestAnimationFrame(onTick);
      return true;
    } catch (e) { abort(); return false; }
  }
  function teardown(instant) {
    audioStop();
    if (ST.raf) { try { cancelAnimationFrame(ST.raf); } catch (e) {} ST.raf = 0; }
    if (ST.keyH) { try { document.removeEventListener('keydown', ST.keyH, true); } catch (e2) {} ST.keyH = null; }
    if (ST.rsH) { try { window.removeEventListener('resize', ST.rsH); } catch (e2b) {} ST.rsH = null; }
    var ov = ST.ov, stage = ST.stage;
    if (stage && instant) { try { stage.classList.remove('ee-cine-on'); } catch (e3) {} }
    ST.ov = null; ST.keys = null; ST.on = false; ST.capKey = ''; ST.el = {}; ST.stage = null;
    if (ov) {
      if (instant || !ov.isConnected) { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e4) {} }
      else { try { ov.classList.remove('on'); ov.classList.add('leaving'); } catch (e5) {} setTimeout(function () { try { if (ov.parentNode) ov.parentNode.removeChild(ov); } catch (e6) {} }, 540); }
    }
  }
  function settleHome() {
    try {
      var api = window.__EE_3D; if (!api || !api.home || !api.cam) return;
      var g = api.home(); if (g) api.cam({ tx: g.tx, ty: g.ty, tz: g.tz, dist: g.dist, yaw: g.yaw, pitch: g.pitch });
    } catch (e) {}
  }
  function finish() { if (!ST.on) return; var st = ST.stage; settleHome(); hudStage(st, 1); teardown(false); }
  function skip() { if (!ST.on) return; var st = ST.stage; settleHome(); hudStage(st, 0); teardown(false); }
  function abort() { if (!ST.on) { try { var o = document.getElementById('eeCineOv'); if (o && o.parentNode) o.parentNode.removeChild(o); } catch (e0) {} hudClear(); return; } var st = ST.stage; settleHome(); hudClear(st); teardown(true); }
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
      }, 140);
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
    var lg = document.getElementById('eeCineLogo'), cap = document.getElementById('eeCineCap'), L = ST.last;
    return { on: ST.on, t: ST.on ? +(ST.paused ? ST.tPause : ((nowMs() - ST.t0) / 1000)).toFixed(2) : 0, dur: ST.dur, reduced: ST.reduced, src: ST.src, paused: ST.paused,
      act: L.act, phase: ST.capKey, capOn: !!(cap && cap.classList.contains('on')), capText: cap ? cap.textContent : '',
      logoOn: !!(lg && +lg.style.opacity > 0.5), logoOp: L.logoOp, logoScale: L.logoScale, shimmer: L.shimmer, shimmerPass: L.shimmerPass, flare: L.flare, bars: L.bars,
      stage: { w: Math.round(ST.sw), h: Math.round(ST.sh), mobile: ST.mobile },
      overlay: !!(ST.ov || document.getElementById('eeCineOv')), overlayDom: !!document.getElementById('eeCineOv'),
      audio: ST.audio ? { state: ST.audio.ctx ? ST.audio.ctx.state : null, nodes: ST.audio.nodes.length } : null,
      prefs: { mute: ST.prefs.mute, vol: ST.prefs.vol, skip: ST.prefs.skip }, autoPlayed: ST.autoPlayed, cam: c };
  }
  function reset() { try { abort(); ST.autoPlayed = false; ST.manualPending = false; ST.paused = false; ST.pauseAt = -1; } catch (e) {} }
  /* QA/검수용 — 지정 시각에서 프레임 고정(스크린샷)·재개 */
  function hold(sec) { ST.pauseAt = (sec == null) ? -1 : Number(sec); if (ST.paused && ST.pauseAt >= 0) { ST.paused = false; ST.t0 = nowMs() - ST.pauseAt * 1000; ST.raf = requestAnimationFrame(onTick); } }
  function resume() { if (ST.paused) { ST.paused = false; ST.pauseAt = -1; ST.t0 = nowMs() - (ST.tPause || 0) * 1000; ST.raf = requestAnimationFrame(onTick); } }

  window.__EEIntro3D = { onReady: onReady, start: start, skip: skip, play: playManual, state: state, reset: reset, hold: hold, resume: resume, prefs: prefsLoad,
    renderOfflineWav: renderOfflineWav, downloadWav: downloadOfflineWav, timeline: { dur: DUR, L0: L0, L1: L1, L2: L2, L3: L3, shims: SHIMS } };
  /* 상단 「▶ 오프닝」 버튼 액션 등록 */
  function regAct() {
    try { if (window.__EE_ACTS && !window.__EE_ACTS['ee-intro']) window.__EE_ACTS['ee-intro'] = function () { playManual(); }; } catch (e) {}
  }
  injectCss(); regAct();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', regAct);
})();
