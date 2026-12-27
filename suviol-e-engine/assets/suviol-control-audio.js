/*! ══════════════════════════════════════════════════════════════════════════
   SuviolAudio v1.0.0 — ENV 통합 관제 Web Audio 사운드 엔진 (Phase 1)
   ──────────────────────────────────────────────────────────────────────────
   · 기존 Suno 테마/인트로/BGM(<audio>)은 앱이 그대로 재생하고, 이 모듈은
     관제 시그니처·3단 경보음·이상예지 알림·전환/선택 SFX를 합성한다(외부 파일 0).
   · AudioContext는 사용자 제스처(pointerdown·keydown·touchstart) 이후에만 생성·
     resume 한다(브라우저 자동재생 정책 준수). 제스처 전 호출은 조용히 무시.
   · 경보 채널(alarmBus)을 SFX 버스와 분리해 BGM·효과음에 묻히지 않게 한다.
   · 음소거 토글 상태는 localStorage('suviol.audio.mute.v1')에 공유 저장한다.
   · API
       SuviolAudio.play('select'|'confirm'|'cancel'|'transition'|'data'|'signature'|'predict')
       SuviolAudio.alarm(1|2|3)   // 1 주의 · 2 경고 · 3 위험
       SuviolAudio.predict()      // 이상예지 알림
       SuviolAudio.signature()    // 관제 진입 시그니처
       SuviolAudio.mute(bool) · toggleMute() · isMuted() · setVolume(0~1)
       SuviolAudio.bindButton(el) // 버튼 텍스트·aria-pressed·음소거 아이콘 동기화
       SuviolAudio.unlock() · status()
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  if (global.SuviolAudio && global.SuviolAudio.__sa) return;

  var VERSION = '1.0.0';
  var K_MUTE = 'suviol.audio.mute.v1';
  var K_VOL = 'suviol.audio.volume.v1';
  var AC = null, master = null, sfxBus = null, alarmBus = null;
  var muted = false, volume = 0.85, unlocked = false, plays = 0, lastPlayAt = 0, lastName = '';
  var buttons = [];

  try { muted = global.localStorage.getItem(K_MUTE) === '1'; } catch (e) {}
  try { var v0 = Number(global.localStorage.getItem(K_VOL)); if (isFinite(v0) && v0 > 0 && v0 <= 1) volume = v0; } catch (e1) {}

  function supported() { return !!(global.AudioContext || global.webkitAudioContext); }
  function ctxState() { try { return AC ? AC.state : 'none'; } catch (e) { return 'none'; } }

  function ensure() {
    if (!supported()) return null;
    if (AC) return AC;
    try {
      var C = global.AudioContext || global.webkitAudioContext;
      AC = new C();
      master = AC.createGain();
      master.gain.value = volume;
      master.connect(AC.destination);
      sfxBus = AC.createGain(); sfxBus.gain.value = 0.6; sfxBus.connect(master);
      alarmBus = AC.createGain(); alarmBus.gain.value = 1.0; alarmBus.connect(master);
    } catch (e) { AC = null; master = null; sfxBus = null; alarmBus = null; }
    return AC;
  }

  function unlock() {
    var c = ensure();
    if (!c) return false;
    try { if (c.state === 'suspended' && typeof c.resume === 'function') c.resume(); } catch (e) {}
    unlocked = true;
    detachGestures();
    return true;
  }
  function gestureUnlock() { unlock(); }
  var GESTURES = ['pointerdown', 'keydown', 'touchstart'];
  function attachGestures() {
    try {
      var d = global.document; if (!d || !d.addEventListener) return;
      for (var i = 0; i < GESTURES.length; i++) d.addEventListener(GESTURES[i], gestureUnlock, { passive: true });
    } catch (e) {}
  }
  function detachGestures() {
    try {
      var d = global.document; if (!d || !d.removeEventListener) return;
      for (var i = 0; i < GESTURES.length; i++) d.removeEventListener(GESTURES[i], gestureUnlock, { passive: true });
    } catch (e) {}
  }

  function ready() {
    if (muted || !supported()) return null;
    var c = ensure();
    if (!c) return null;
    if (c.state === 'suspended') {
      try { c.resume(); } catch (e) {}
      /* 제스처 전이면 아직 소리를 낼 수 없음 — 무리해서 재생하지 않는다 */
      if (!unlocked) return null;
    }
    return c;
  }

  /* ── 합성 헬퍼 ─────────────────────────────────────────────────────── */
  function tone(c, t, freq, dur, type, gain, bus, glideTo, filterFreq) {
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (glideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t + dur);
      var peak = Math.max(0.0002, gain || 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.025, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var node = o;
      if (filterFreq) {
        var f = c.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.setValueAtTime(filterFreq, t);
        o.connect(f); node = f;
      }
      node.connect(g); g.connect(bus || sfxBus);
      o.start(t); o.stop(t + dur + 0.04);
    } catch (e) {}
  }

  var noiseBuf = null;
  function noise(c, t, dur, gain, freq, q, bus) {
    try {
      if (!noiseBuf) {
        var len = Math.floor(c.sampleRate * 0.5);
        noiseBuf = c.createBuffer(1, len, c.sampleRate);
        var ch = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
      var src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq || 1200, t); f.Q.value = q || 1.2;
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.08), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(bus || sfxBus);
      src.start(t); src.stop(t + dur + 0.03);
    } catch (e) {}
  }

  /* ── 사운드 정의 ───────────────────────────────────────────────────── */
  var SOUNDS = {
    select: function (c, t) { tone(c, t, 920, 0.05, 'triangle', 0.11); },
    confirm: function (c, t) { tone(c, t, 660, 0.09, 'triangle', 0.12); tone(c, t + 0.07, 990, 0.13, 'triangle', 0.12); },
    cancel: function (c, t) { tone(c, t, 520, 0.08, 'triangle', 0.1); tone(c, t + 0.06, 390, 0.11, 'triangle', 0.1); },
    data: function (c, t) { tone(c, t, 1280, 0.035, 'square', 0.05); tone(c, t + 0.05, 1600, 0.035, 'square', 0.045); },
    transition: function (c, t) {
      noise(c, t, 0.22, 0.07, 900, 0.9);
      tone(c, t, 220, 0.24, 'sine', 0.09, sfxBus, 92);
    },
    signature: function (c, t, bus) {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) tone(c, t + i * 0.1, notes[i], 0.42, 'triangle', 0.11, bus || sfxBus);
      tone(c, t, 70, 0.75, 'sine', 0.16, bus || sfxBus, 120);
      noise(c, t, 0.5, 0.03, 2600, 0.7, bus || sfxBus);
    },
    predict: function (c, t, bus) {
      var b = bus || sfxBus;
      tone(c, t, 1568, 0.16, 'sine', 0.13, b);
      tone(c, t + 0.14, 1174.7, 0.34, 'sine', 0.14, b);
      tone(c, t + 0.14, 2349.3, 0.2, 'sine', 0.05, b);
      tone(c, t + 0.02, 392, 0.3, 'triangle', 0.06, b, 294);
    }
  };

  function alarm(level) {
    var c = ready(); if (!c) return false;
    var lv = Math.max(1, Math.min(3, Number(level) || 1));
    var t = c.currentTime + 0.02;
    if (lv === 1) {              /* 1단 주의 — 2음 부드러운 알림 */
      tone(c, t, 660, 0.13, 'triangle', 0.16, alarmBus);
      tone(c, t + 0.16, 880, 0.16, 'triangle', 0.16, alarmBus);
    } else if (lv === 2) {       /* 2단 경고 — 3연 펄스 + 저역 경고 */
      for (var i = 0; i < 3; i++) tone(c, t + i * 0.19, i === 1 ? 880 : 740, 0.15, 'sawtooth', 0.16, alarmBus, null, 1900);
      tone(c, t, 110, 0.55, 'sine', 0.2, alarmBus);
    } else {                     /* 3단 위험 — 사이렌 스윕 ×3 + 서브 펄스 + 노이즈 */
      for (var k = 0; k < 3; k++) {
        var t0 = t + k * 0.3;
        tone(c, t0, 520, 0.14, 'square', 0.15, alarmBus, 1040, 2300);
        tone(c, t0 + 0.14, 1040, 0.15, 'square', 0.15, alarmBus, 520, 2300);
      }
      tone(c, t, 62, 0.95, 'sine', 0.24, alarmBus);
      noise(c, t, 0.9, 0.05, 1500, 0.8, alarmBus);
    }
    plays++; lastPlayAt = Date.now(); lastName = 'alarm-' + lv;
    return true;
  }

  function play(name) {
    var c = ready(); if (!c) return false;
    var fn = SOUNDS[name];
    if (!fn) return false;
    var t = c.currentTime + 0.015;
    try { fn(c, t, sfxBus); } catch (e) { return false; }
    plays++; lastPlayAt = Date.now(); lastName = String(name);
    return true;
  }

  function saveMute() { try { global.localStorage.setItem(K_MUTE, muted ? '1' : '0'); } catch (e) {} }
  function syncButtons() {
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i]; if (!b || !b.el) continue;
      try {
        b.el.setAttribute('aria-pressed', muted ? 'true' : 'false');
        b.el.classList.toggle('is-muted', muted);
        b.el.textContent = muted ? '🔇 관제음 소리 켜기' : '🔊 관제음 소리 끄기';
        b.el.title = muted ? '관제 효과음·경보음이 음소거됨 — 눌러서 켜기' : '관제 효과음·경보음 켜짐 — 눌러서 음소거';
      } catch (e) {}
    }
  }
  function mute(v) { muted = (v === undefined) ? true : !!v; saveMute(); syncButtons(); return muted; }
  function toggleMute() {
    muted = !muted; saveMute(); syncButtons();
    if (!muted) { var c = ensure(); if (c) { unlocked = true; try { if (c.state === 'suspended') c.resume(); } catch (e) {} } }
    return muted;
  }
  function isMuted() { return muted; }
  function setVolume(v) {
    var n = Number(v); if (!isFinite(n)) return volume;
    volume = Math.max(0, Math.min(1, n));
    try { global.localStorage.setItem(K_VOL, String(volume)); } catch (e) {}
    try { if (master) master.gain.value = volume; } catch (e1) {}
    return volume;
  }
  function bindButton(el) {
    if (!el) return null;
    var found = false;
    for (var i = 0; i < buttons.length; i++) if (buttons[i].el === el) { found = true; break; }
    if (!found) {
      buttons.push({ el: el });
      el.addEventListener('click', function (ev) {
        try { ev.preventDefault(); } catch (e) {}
        toggleMute();
        if (!muted) play('confirm');
      });
    }
    syncButtons();
    return { sync: syncButtons };
  }
  function status() {
    return { version: VERSION, supported: supported(), unlocked: unlocked, muted: muted, volume: volume, state: ctxState(), plays: plays, last: lastName, lastPlayAt: lastPlayAt };
  }

  /* 제스처 잠금 해제 리스너 — 로드 즉시 부착 */
  try {
    if (global.document && global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', attachGestures);
    else attachGestures();
  } catch (e0) {}

  global.SuviolAudio = {
    __sa: true,
    version: VERSION,
    play: play,
    alarm: alarm,
    predict: function () { return play('predict'); },
    signature: function () { return play('signature'); },
    select: function () { return play('select'); },
    confirm: function () { return play('confirm'); },
    transition: function () { return play('transition'); },
    data: function () { return play('data'); },
    unlock: unlock,
    mute: mute,
    toggleMute: toggleMute,
    isMuted: isMuted,
    setVolume: setVolume,
    bindButton: bindButton,
    supported: supported,
    status: status
  };
})(typeof window !== 'undefined' ? window : this);
