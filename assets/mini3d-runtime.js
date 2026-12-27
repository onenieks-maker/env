/*! ══════════════════════════════════════════════════════════════════════════
   Mini3D Runtime v1.0.0 — SUVIOL ENV 공통 3D 런타임 (Phase 1)
   ──────────────────────────────────────────────────────────────────────────
   · 공통 관리 7항목: WebGL 초기화·종료 / 성능 자동 조절 / FPS 모니터링 /
     컨텍스트 손실·복구 / 리소스 생명주기(앱 콜백) / 씬 등록·전환 / 2D 폴백 계약
   · 렌더링·연출(Renderer)은 각 앱이 소유한다. 이 런타임은 기존 Three.js 렌더러·
     씬·카메라를 받아(attach) 감시·가드·복구·메트릭만 공통으로 제공한다.
   · API 계약
       Mini3D.init({ canvas, profile:'env'|'game'|'shop', quality:'auto'|'high'|'medium'|'low', fallback:'2d' })
       Mini3D.attach({ id, canvas, renderer, scene, camera, applyQuality, fallback,
                       onContextLost, onContextRestored, restore, disposeResources })
       Mini3D.dispose(id) · Mini3D.restore(id) · Mini3D.setQuality(q)
       Mini3D.registerScene(id, cfg) · Mini3D.activateScene(id)
       Mini3D.getMetrics() · Mini3D.forceFallback(reason) · Mini3D.clearFallback()
       Mini3D.simulateContextLoss(id) · Mini3D.on(ev, fn) · Mini3D.off(ev, fn)
   · 품질 예산(초기 목표치, 실기기 측정으로 조정)
       High   60fps · DPR≤2.0 · Draw 150 · Tri 30만 · Tex 2048 · 파티클 500
       Medium 45~60 · DPR≤1.5 · Draw 100 · Tri 15만 · Tex 1024 · 파티클 250
       Low    30~45 · DPR≤1.0 · Draw  60 · Tri  5만 · Tex  512 · 파티클 100
   · 자동 품질: 45fps 미만 3회 연속(약 3초) → 1단계 하향, 30fps 미만 2회 연속 → Low 강제,
     Low에서도 30fps 미만 5회 연속 → 2D 폴백. 수동 setQuality('high'|'medium'|'low')는
     자동 조절을 잠근다. setQuality('auto')로 자동 복귀.
   · WebGL 컨텍스트 생성/해제는 HTMLCanvasElement.prototype.getContext 후킹으로 집계
     (forceContextLoss() 직후 isContextLost()===true 이므로 즉시 정확히 반영).
   ══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';
  if (global.Mini3D && global.Mini3D.__mini3d) return;

  var VERSION = '1.0.0';
  var LEVELS = ['low', 'medium', 'high'];
  var BUDGETS = {
    high:   { name: 'high',   label: 'High',   dprCap: 2.0, fpsTarget: [50, 60], particles: 500, maxTexture: 2048, drawCalls: 150, triangles: 300000, shadows: 'optional', post: 'optional' },
    medium: { name: 'medium', label: 'Medium', dprCap: 1.5, fpsTarget: [45, 60], particles: 250, maxTexture: 1024, drawCalls: 100, triangles: 150000, shadows: 'limited',  post: 'minimal' },
    low:    { name: 'low',    label: 'Low',    dprCap: 1.0, fpsTarget: [30, 45], particles: 100, maxTexture: 512,  drawCalls: 60,  triangles: 50000,  shadows: 'off',      post: 'off' }
  };

  /* ── WebGL 컨텍스트 집계(전역 1회 후킹) ─────────────────────────────── */
  var glCtxs = [];
  function ctxCounts() {
    var live = 0, created = glCtxs.length;
    for (var i = 0; i < created; i++) {
      var e = glCtxs[i], lost = !!e.lostEvt;
      if (!lost) { try { lost = !!(e.ctx && e.ctx.isContextLost && e.ctx.isContextLost()); } catch (err) { lost = true; } }
      if (!lost) live++;
    }
    return { created: created, lost: created - live, live: live };
  }
  (function installCtxHook() {
    try {
      var proto = global.HTMLCanvasElement && global.HTMLCanvasElement.prototype;
      if (!proto || !proto.getContext) return;
      var orig = proto.getContext;
      if (orig.__mini3dCtxPatch) return;
      var wrapped = function (type) {
        var t = String(type || '').toLowerCase();
        var isGL = (t === 'webgl' || t === 'webgl2' || t === 'experimental-webgl');
        var ctx = orig.apply(this, arguments);
        if (isGL && ctx) {
          var known = false;
          for (var i = 0; i < glCtxs.length; i++) { if (glCtxs[i].ctx === ctx) { known = true; break; } }
          if (!known) {
            var entry = { ctx: ctx, canvas: this, at: Date.now(), lostEvt: false };
            glCtxs.push(entry);
            try {
              if (!this.__mini3dLostHooked) {
                this.__mini3dLostHooked = true;
                var self = this;
                this.addEventListener('webglcontextlost', function () {
                  for (var k = 0; k < glCtxs.length; k++) { if (glCtxs[k].canvas === self) glCtxs[k].lostEvt = true; }
                }, false);
              }
            } catch (e1) {}
          }
        }
        return ctx;
      };
      wrapped.__mini3dCtxPatch = true;
      proto.getContext = wrapped;
    } catch (e0) {}
  })();

  /* ── 상태 ──────────────────────────────────────────────────────────── */
  var S = {
    ready: false,
    profile: 'env',
    mode: 'auto',             /* auto | high | medium | low */
    quality: 'high',          /* 현재 적용 품질 */
    fallbackPref: '2d',
    device: null,
    records: {},
    scenes: {},
    activeScene: null,
    fallbackActive: false,
    fallbackReason: '',
    fallbacks: 0,
    restores: 0,
    autoDowngrades: 0,
    qualityChanges: 0,
    contextLostEvents: 0,
    lastFps: 0,
    lastFrameMs: 0,
    fpsMin: 0,
    heap: null,
    tickTimer: 0,
    visAbort: null,
    listeners: {}
  };

  function nowMs() { try { return performance.now(); } catch (e) { return Date.now(); } }
  function round1(v) { return Math.round((Number(v) || 0) * 10) / 10; }
  function heapMB() {
    try { if (global.performance && performance.memory) return Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10; } catch (e) {}
    return null;
  }
  function emit(name, payload) {
    var list = S.listeners[name];
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) { try { list[i](payload); } catch (e) {} }
  }
  function on(name, fn) { if (typeof fn !== 'function') return; (S.listeners[name] = S.listeners[name] || []).push(fn); }
  function off(name, fn) {
    var list = S.listeners[name]; if (!list) return;
    for (var i = list.length - 1; i >= 0; i--) if (list[i] === fn) list.splice(i, 1);
  }

  /* ── 장치 성능 감지 ────────────────────────────────────────────────── */
  function detectDevice(probe) {
    var d = { cores: 0, memGB: 0, touch: false, width: 0, mobile: false, reducedMotion: false, webgl: null, webgl2: null, softGL: false, gpu: '', ua: '' };
    try {
      var nav = global.navigator || {};
      d.cores = Number(nav.hardwareConcurrency) || 0;
      d.memGB = (typeof nav.deviceMemory !== 'undefined') ? Number(nav.deviceMemory) || 0 : 0;
      d.ua = String(nav.userAgent || '');
      d.touch = !!(('ontouchstart' in global) || (nav.maxTouchPoints && nav.maxTouchPoints > 0));
      d.width = Number(global.innerWidth) || 0;
      try { d.reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e0) {}
      d.mobile = d.width <= 768 || d.touch || /Mobi|Android|iPhone|iPad|iPod/i.test(d.ua);
    } catch (e) {}
    if (probe !== false) {
      try {
        var c = global.document.createElement('canvas');
        var g2 = c.getContext('webgl2');
        var g = g2 || c.getContext('webgl') || c.getContext('experimental-webgl');
        d.webgl = !!g; d.webgl2 = !!g2;
        if (g) {
          try {
            var rx = g.getExtension('WEBGL_debug_renderer_info');
            d.gpu = rx ? String(g.getParameter(rx.UNMASKED_RENDERER_WEBGL) || '') : '';
          } catch (e1) {}
          d.softGL = /swiftshader|llvmpipe|software/i.test(d.gpu);
          /* 탐지용 컨텍스트는 즉시 반납(누적 방지) */
          try { var lx = g.getExtension('WEBGL_lose_context'); if (lx) lx.loseContext(); } catch (e2) {}
        }
      } catch (e3) { d.webgl = false; d.webgl2 = false; }
    }
    d.lowEnd = !!(d.mobile || (d.cores && d.cores <= 4) || (d.memGB && d.memGB <= 4) || d.reducedMotion || d.softGL);
    return d;
  }
  function autoQuality() {
    if (!S.device) S.device = detectDevice();
    return S.device.lowEnd ? 'low' : 'high';
  }

  /* ── 초기화 ────────────────────────────────────────────────────────── */
  function init(opts) {
    opts = opts || {};
    S.profile = opts.profile || S.profile || 'env';
    S.fallbackPref = opts.fallback || S.fallbackPref || '2d';
    if (!S.ready) {
      S.ready = true;
      S.device = detectDevice();
      S.heap = heapMB();
      bindVisibility();
      startTicker();
    }
    if (opts.quality && (opts.quality === 'auto' || BUDGETS[opts.quality])) S.mode = opts.quality;
    if (opts.device && typeof opts.device === 'object') S.device = opts.device;
    S.quality = (S.mode === 'auto') ? autoQuality() : S.mode;
    emit('init', { quality: S.quality, device: S.device });
    return api;
  }

  function bindVisibility() {
    try {
      if (S.visAbort) S.visAbort.abort();
      var ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      S.visAbort = ac;
      var sig = ac ? { signal: ac.signal } : undefined;
      var doc = global.document;
      if (doc && doc.addEventListener) {
        doc.addEventListener('visibilitychange', function () {
          var t = Date.now();
          var ids = Object.keys(S.records);
          for (var i = 0; i < ids.length; i++) { S.records[ids[i]].tickAt = t; S.records[ids[i]].frames = 0; }
        }, sig);
      }
    } catch (e) {}
  }

  function startTicker() {
    if (S.tickTimer) return;
    S.tickTimer = global.setInterval(tick, 1000);
    try { if (S.tickTimer && S.tickTimer.unref) S.tickTimer.unref(); } catch (e) {}
  }

  /* ── FPS 감시·자동 품질 ─────────────────────────────────────────────── */
  function tick() {
    S.heap = heapMB();
    var t = Date.now();
    var hidden = false; try { hidden = !!(global.document && global.document.hidden); } catch (e) {}
    var ids = Object.keys(S.records);
    for (var i = 0; i < ids.length; i++) {
      var rec = S.records[ids[i]];
      if (!rec || !rec.active) continue;
      var elapsed = t - rec.tickAt;
      if (elapsed < 400) continue;
      var fps = rec.frames > 0 ? (rec.frames * 1000 / elapsed) : 0;
      rec.frames = 0; rec.tickAt = t;
      rec.idleTicks = fps > 0 ? 0 : (rec.idleTicks + 1);
      rec.fps = fps;
      if (fps > 0) {
        if (!rec.fpsMin || fps < rec.fpsMin) rec.fpsMin = fps;
        S.lastFps = fps; S.lastFrameMs = rec.frameMs;
        if (!S.fpsMin || fps < S.fpsMin) S.fpsMin = fps;
      }
      if (hidden || rec.lost) continue;
      evaluateFps(rec, fps, t);
    }
  }

  function evaluateFps(rec, fps, t) {
    if (S.mode !== 'auto') return;
    if (t - rec.attachedAt < 1800) return;          /* 워밍업(로딩·초기 셰이더 컴파일) 제외 */
    if (rec.idleTicks > 0 && fps === 0) return;      /* 이벤트 기반 렌더 유휴 — 저하로 판정하지 않음 */
    if (!(fps > 0)) return;
    if (fps < 30) {
      rec.veryLowStreak++; rec.lowStreak++;
      if (rec.veryLowStreak >= 2 && S.quality !== 'low') {
        applyGlobalQuality('low', 'auto-fps<30', rec);
      } else if (S.quality === 'low') {
        /* Low에서도 30fps 미만 지속 → lowfps 경고만 방출(자동 2D 전환은 하지 않음 — 사용자가 2D 보기를 선택하거나
           컨텍스트 손실·WebGL 미지원 시에만 2D 폴백 계약을 실행한다). */
        if (rec.veryLowStreak === 5 || (rec.veryLowStreak > 5 && rec.veryLowStreak % 10 === 0)) {
          S.lowFpsWarnAt = Date.now();
          emit('lowfps', { id: rec.id, fps: round1(fps), quality: 'low' });
        }
      }
    } else if (fps < 45) {
      rec.veryLowStreak = 0; rec.lowStreak++;
      if (rec.lowStreak >= 3 && S.quality !== 'low') {
        var idx = LEVELS.indexOf(S.quality);
        var next = LEVELS[Math.max(0, idx - 1)] || 'low';
        applyGlobalQuality(next, 'auto-fps<45', rec);
        rec.lowStreak = 0;
      }
    } else {
      rec.lowStreak = 0; rec.veryLowStreak = 0;
    }
  }

  function applyGlobalQuality(q, reason, sourceRec) {
    if (!BUDGETS[q]) return;
    var changed = S.quality !== q;
    S.quality = q;
    if (changed) {
      if (reason && reason.indexOf('auto') === 0) S.autoDowngrades++;
      S.qualityChanges++;
      S.lastChangeAt = Date.now();
    }
    var ids = Object.keys(S.records);
    for (var i = 0; i < ids.length; i++) applyRecordQuality(S.records[ids[i]], q, reason || 'apply', S.mode === 'auto');
    if (changed) emit('quality', { quality: q, mode: S.mode, reason: reason || '' });
  }

  function applyRecordQuality(rec, q, reason, keepMode) {
    if (!rec || !rec.active) return;
    var budget = BUDGETS[q] || BUDGETS.high;
    rec.quality = q;
    rec.cfg.quality = q;
    if (typeof rec.cfg.applyQuality === 'function') {
      try { rec.cfg.applyQuality(q, budget, reason || 'apply', rec); }
      catch (e) { try { console.warn('[Mini3D] applyQuality', e); } catch (e2) {} }
    } else if (rec.renderer && typeof rec.renderer.setPixelRatio === 'function') {
      try {
        var dpr = Math.min(Number(global.devicePixelRatio) || 1, budget.dprCap);
        rec.renderer.setPixelRatio(dpr);
        if (typeof rec.cfg.resize === 'function') rec.cfg.resize(q, budget, rec);
      } catch (e3) {}
    }
  }

  /* ── 부착(attach) ──────────────────────────────────────────────────── */
  function makeRecord(cfg) {
    return {
      id: cfg.id || 'default',
      cfg: cfg,
      canvas: cfg.canvas || (cfg.renderer && cfg.renderer.domElement) || null,
      renderer: cfg.renderer || null,
      scene: cfg.scene || null,
      camera: cfg.camera || null,
      attachedAt: Date.now(),
      tickAt: Date.now(),
      active: true,
      lost: false,
      frames: 0,
      lastFrameAt: 0,
      frameMs: 16,
      fps: 0,
      fpsMin: 0,
      lowStreak: 0,
      veryLowStreak: 0,
      idleTicks: 0,
      quality: S.quality,
      drawCalls: 0,
      triangles: 0,
      textures: 0,
      geometries: 0,
      restoreTimer: 0,
      ac: (typeof AbortController !== 'undefined') ? new AbortController() : null,
      origRender: null,
      _onLost: null,
      _onRestored: null
    };
  }

  function onRender(rec) {
    var t = nowMs();
    if (rec.lastFrameAt) {
      var dt = t - rec.lastFrameAt;
      if (dt > 0 && dt < 2000) rec.frameMs = rec.frameMs * 0.9 + dt * 0.1;
    }
    rec.lastFrameAt = t;
    rec.frames++;
    rec.idleTicks = 0;
    try {
      if (rec.renderer && rec.renderer.info) {
        rec.drawCalls = rec.renderer.info.render.calls || 0;
        rec.triangles = rec.renderer.info.render.triangles || 0;
        rec.textures = rec.renderer.info.memory.textures || 0;
        rec.geometries = rec.renderer.info.memory.geometries || 0;
      }
    } catch (e) {}
  }

  function attach(cfg) {
    if (!S.ready) init({});
    cfg = cfg || {};
    var id = cfg.id || 'default';
    if (S.records[id]) dispose(id);
    var rec = makeRecord(cfg);
    rec.cfg.id = id;

    /* renderer.render 후킹 — 앱 루프를 바꾸지 않고 실제 렌더 프레임을 측정 */
    if (rec.renderer && typeof rec.renderer.render === 'function') {
      var orig = rec.renderer.render;
      rec.origRender = orig;
      rec.renderer.render = function () {
        var out = orig.apply(this, arguments);
        if (rec.active) { try { onRender(rec); } catch (e) {} }
        return out;
      };
    }

    /* 컨텍스트 손실·복구 계약 */
    if (rec.canvas && rec.canvas.addEventListener) {
      rec._onLost = function (ev) {
        try { if (ev && ev.preventDefault) ev.preventDefault(); } catch (e) {}
        if (rec.lost) return;
        rec.lost = true;
        S.contextLostEvents++;
        emit('contextlost', { id: rec.id });
        try { if (typeof rec.cfg.onContextLost === 'function') rec.cfg.onContextLost(rec); } catch (e1) {}
        try { clearTimeout(rec.restoreTimer); } catch (e2) {}
        rec.restoreTimer = global.setTimeout(function () {
          if (rec.active && rec.lost) triggerFallback(rec, 'context-lost-timeout');
        }, 1600);
      };
      rec._onRestored = function () {
        if (!rec.active) return;
        try { clearTimeout(rec.restoreTimer); } catch (e) {}
        rec.lost = false;
        S.restores++;
        var ok = true;
        try { if (typeof rec.cfg.onContextRestored === 'function') ok = rec.cfg.onContextRestored(rec) !== false; } catch (e1) { ok = false; }
        if (ok && typeof rec.cfg.restore === 'function') { try { ok = rec.cfg.restore(rec) !== false; } catch (e2) { ok = false; } }
        emit('contextrestored', { id: rec.id });
        if (!ok) triggerFallback(rec, 'restore-failed');
        else { S.fallbackActive = false; S.fallbackReason = ''; emit('restored', { id: rec.id }); }
      };
      try { rec.canvas.addEventListener('webglcontextlost', rec._onLost, false); } catch (e3) {}
      try { rec.canvas.addEventListener('webglcontextrestored', rec._onRestored, false); } catch (e4) {}
    }

    S.records[id] = rec;
    applyRecordQuality(rec, S.quality, 'attach', true);
    emit('attach', { id: id });
    return {
      id: id,
      record: rec,
      dispose: function () { return dispose(id); },
      restore: function () { return restore(id); },
      isLost: function () { return !!rec.lost; }
    };
  }

  function getRecord(id) {
    if (id && S.records[id]) return S.records[id];
    var ids = Object.keys(S.records);
    return ids.length ? S.records[ids[ids.length - 1]] : null;
  }

  function dispose(id) {
    var rec = getRecord(id);
    if (!rec) return false;
    rec.active = false;
    try { clearTimeout(rec.restoreTimer); } catch (e) {}
    try { if (rec.ac) rec.ac.abort(); } catch (e1) {}
    try { if (rec.canvas && rec._onLost) rec.canvas.removeEventListener('webglcontextlost', rec._onLost, false); } catch (e2) {}
    try { if (rec.canvas && rec._onRestored) rec.canvas.removeEventListener('webglcontextrestored', rec._onRestored, false); } catch (e3) {}
    if (rec.renderer && rec.origRender) { try { rec.renderer.render = rec.origRender; } catch (e4) {} }
    if (typeof rec.cfg.disposeResources === 'function') { try { rec.cfg.disposeResources(rec); } catch (e5) {} }
    delete S.records[rec.id];
    emit('dispose', { id: rec.id });
    return true;
  }

  function restore(id) {
    var rec = getRecord(id);
    if (!rec) return false;
    if (rec.lost && rec._onRestored) { rec._onRestored(); return true; }
    var ok = true;
    if (typeof rec.cfg.restore === 'function') { try { ok = rec.cfg.restore(rec) !== false; } catch (e) { ok = false; } }
    if (!ok) triggerFallback(rec, 'restore-failed');
    return ok;
  }

  function triggerFallback(rec, reason) {
    if (!rec || !rec.active) return;
    S.fallbacks++;
    S.fallbackActive = true;
    S.fallbackReason = String(reason || 'fallback');
    emit('fallback', { id: rec.id, reason: S.fallbackReason });
    try { if (typeof rec.cfg.fallback === 'function') rec.cfg.fallback(S.fallbackReason, rec); } catch (e) {}
  }
  function forceFallback(reason) { var rec = getRecord(); if (rec) triggerFallback(rec, reason || 'manual'); return S.fallbackActive; }
  function clearFallback() { S.fallbackActive = false; S.fallbackReason = ''; }

  /* ── 품질 ──────────────────────────────────────────────────────────── */
  function setQuality(q) {
    if (q === 'auto') {
      S.mode = 'auto';
      var aq = autoQuality();
      applyGlobalQuality(aq, 'manual-auto');
      return S.quality;
    }
    if (!BUDGETS[q]) return S.quality;
    S.mode = q;
    applyGlobalQuality(q, 'manual:' + q);
    return S.quality;
  }
  function getQuality() { return S.quality; }
  function cycleQuality() {
    var seq = (S.mode === 'auto') ? ['high', 'medium', 'low', 'auto'] : (S.mode === 'high' ? ['medium', 'low', 'auto'] : (S.mode === 'medium' ? ['low', 'auto'] : ['auto']));
    return setQuality(seq[0]);
  }

  /* ── 씬 등록·전환 ───────────────────────────────────────────────────── */
  function registerScene(id, cfg) { S.scenes[id] = cfg || {}; return S.scenes[id]; }
  function activateScene(id) {
    if (!S.scenes[id]) return false;
    if (S.activeScene === id) return true;
    var prev = S.scenes[S.activeScene];
    if (prev && typeof prev.suspend === 'function') { try { prev.suspend(); } catch (e) {} }
    S.activeScene = id;
    var next = S.scenes[id];
    var isFallback = !!(next.fallback || next.type === '2d');
    S.fallbackActive = isFallback;
    if (!isFallback) S.fallbackReason = '';
    if (typeof next.activate === 'function') { try { next.activate(); } catch (e2) {} }
    emit('scene', { id: id, fallback: isFallback });
    return true;
  }

  /* ── 컨텍스트 손실 시뮬레이션(QA) ───────────────────────────────────── */
  function simulateContextLoss(id) {
    var rec = getRecord(id);
    if (!rec || !rec.renderer) return false;
    try {
      var gl = rec.renderer.getContext();
      var ext = gl && gl.getExtension('WEBGL_lose_context');
      if (!ext) return false;
      ext.loseContext();
      return true;
    } catch (e) { return false; }
  }

  /* ── 메트릭(표준 계약) ──────────────────────────────────────────────── */
  function getMetrics() {
    var ids = Object.keys(S.records);
    var rec = ids.length ? S.records[ids[ids.length - 1]] : null;
    var dpr = 0;
    try { dpr = rec && rec.renderer && rec.renderer.getPixelRatio ? rec.renderer.getPixelRatio() : 0; } catch (e) {}
    var c = ctxCounts();
    var rafActive = 0;
    for (var i = 0; i < ids.length; i++) { if (S.records[ids[i]].active) rafActive++; }
    return {
      version: VERSION,
      profile: S.profile,
      quality: S.quality,
      qualityLabel: (BUDGETS[S.quality] || BUDGETS.high).label,
      qualityMode: S.mode,
      autoDowngrades: S.autoDowngrades,
      qualityChanges: S.qualityChanges,
      fps: round1(rec ? rec.fps : S.lastFps),
      frameMs: round1(rec ? rec.frameMs : S.lastFrameMs),
      fpsMin: round1(rec ? rec.fpsMin : S.fpsMin),
      dpr: dpr,
      drawCalls: rec ? (rec.drawCalls || 0) : 0,
      triangles: rec ? (rec.triangles || 0) : 0,
      textures: rec ? (rec.textures || 0) : 0,
      geometries: rec ? (rec.geometries || 0) : 0,
      heapMB: S.heap,
      contexts: c,
      liveContexts: c.live,
      rafActive: rafActive,
      activeId: rec ? rec.id : null,
      restores: S.restores,
      fallbacks: S.fallbacks,
      fallbackActive: S.fallbackActive,
      fallbackReason: S.fallbackReason,
      contextLostEvents: S.contextLostEvents,
      lowFpsWarnAt: S.lowFpsWarnAt || 0,
      lost: !!(rec && rec.lost),
      activeScene: S.activeScene,
      scenes: Object.keys(S.scenes),
      attached: ids,
      device: S.device,
      budget: BUDGETS[S.quality] || BUDGETS.high
    };
  }

  /* ── 공개 API ──────────────────────────────────────────────────────── */
  var api = {
    __mini3d: true,
    version: VERSION,
    budgets: BUDGETS,
    init: init,
    attach: attach,
    dispose: dispose,
    restore: restore,
    setQuality: setQuality,
    getQuality: getQuality,
    cycleQuality: cycleQuality,
    registerScene: registerScene,
    activateScene: activateScene,
    getMetrics: getMetrics,
    forceFallback: forceFallback,
    clearFallback: clearFallback,
    simulateContextLoss: simulateContextLoss,
    detectDevice: detectDevice,
    on: on,
    off: off,
    get state() { return S; }
  };
  global.Mini3D = api;
})(typeof window !== 'undefined' ? window : this);
