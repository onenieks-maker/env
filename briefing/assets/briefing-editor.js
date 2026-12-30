/* ══════════════════════════════════════════════════════════════════════════
   BRIEFING 공용 편집·저장 모듈 (briefing-editor.js · v1.1 · 2026-12-30)
   · 모든 BRIEFING 슬라이드 뷰어(briefing/, e-engine-7p/, loto/, risk-2027/ …)에
     <script src=".../assets/briefing-editor.js"></script> 한 줄로 붙여 쓴다.
   · 상단 바에 ✏️ 편집 · 💾 저장 · 📥 수정본 PPTX 버튼을 스스로 추가한다.
     - 편집: 1152×798 논리 스테이지 좌표 기준 텍스트/덮어쓰기 박스 추가·이동·크기·스타일·삭제
       · 편집 모드에서 슬라이드 빈 곳을 클릭/탭 한 번 → 그 자리에 260×44 흰색 '+ 덮어쓰기' 박스 즉시 생성
         + contenteditable 포커스·전체 선택(placeholder '내용 입력'). 아무것도 입력하지 않고 포커스를 잃으면 자동 삭제.
         (다른 박스가 선택·입력 중이면 그 클릭은 선택 해제/입력 종료만 한다)
       · 빈 박스(placeholder)는 입력·확정 전까지 저장 대상(state)에 기록하지 않는다
     - 읽기 모드에서도 저장된 편집 박스를 슬라이드 이미지 위에 같은 비율로 렌더링
     - 저장: Supabase(public.env_app_state, app='briefing', key='deck_<덱ID>') + localStorage 폴백
       · 포털 로그인 세션(suviol.env.auth.v1 · ADMIN/DP2)이 있으면 클라우드 upsert + 로드 시 자동 pull
       · 세션 없으면 localStorage 저장 + 안내 토스트
     - 수정본 PPTX: 슬라이드 webp → PNG 캔버스 변환 + 편집 박스를 A4 가로(27.5×19.05cm) PPTX로 생성
       (JSZip 로컬 벤더 · 외부 CDN 없음)
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var scriptEl = document.currentScript || (function () { var ss = document.getElementsByTagName('script'); return ss[ss.length - 1]; })();
  var SCRIPT_SRC = scriptEl && scriptEl.src ? scriptEl.src : '';
  var ROOT_URL = SCRIPT_SRC ? new URL('../../', SCRIPT_SRC).href : '../';
  var VENDOR_JSZIP = ROOT_URL + 'briefing/assets/vendor/jszip.min.js';
  var VENDOR_SUPABASE = ROOT_URL + 'assets/supabase.min.js';

  var SUPABASE_URL = 'https://wsyeldyjszjinhbbieyl.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_FlBXNy5Py_G6BbibembMbA_s4k53EHf';
  var AUTH_KEY = 'suviol.env.auth.v1';
  var TABLE = 'env_app_state';
  var APP = 'briefing';
  var ROLE_EMAILS = { 'admin@suviol.local': 'ADMIN', 'dp2@suviol.local': 'DP2' };

  var PX_W = 1152, PX_H = 798;
  var EMU_W = 9906000, EMU_H = 6858000; /* A4 가로 27.5cm × 19.05cm */
  var FONT_PX_TO_PT = 780 / PX_W;       /* 9906000 EMU = 780pt */

  var COLORS = ['#111827', '#262D64', '#FFFFFF', '#DC2626'];
  var BGS = ['transparent', '#FFFFFF', '#262D64', '#F1F5F9'];
  var SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40];
  var PLACEHOLDER = '내용 입력';
  var CLICK_W = 260, CLICK_H = 44;    /* 빈 곳 클릭 시 즉시 생성되는 덮어쓰기 박스 크기(논리 px) */

  /* ── 덱 ID (경로 기준) ─────────────────────────────────────────── */
  function resolveDeckId() {
    try {
      var ov = scriptEl && scriptEl.getAttribute('data-deck');
      if (ov) return ov;
      var modPath = new URL(SCRIPT_SRC, location.href).pathname;            /* …/briefing/assets/briefing-editor.js */
      var briefBase = modPath.replace(/assets\/briefing-editor\.js$/, '');  /* …/briefing/ */
      var p = location.pathname;
      if (p.indexOf(briefBase) === 0) p = p.slice(briefBase.length);
      p = p.replace(/index\.html?$/i, '').replace(/^\/+|\/+$/g, '');
      return p ? p.split('/')[0] : 'main';
    } catch (e) { return 'main'; }
  }
  var DECK_ID = resolveDeckId();
  var LS_DATA = 'suviol.briefing.editor.v1.' + DECK_ID;
  var LS_DIRTY = LS_DATA + '.dirty';

  /* ── 상태 ─────────────────────────────────────────────────────── */
  var state = { v: 1, deck: DECK_ID, items: {}, updatedAt: 0 };
  var dirty = false;
  var editMode = false;
  var selectedId = null;
  var editing = null;         /* { id, el } */
  var lastTap = { id: null, t: 0 };
  var lastSavedAt = 0;
  var saveTimer = null;
  var toastTimer = null;
  var scale = 1;
  var layer = null, stage = null, slides = [], toolbar = null, boxBar = null;
  var editBtn = null, saveBtn = null, exportBtn = null, toastEl = null;
  var saveState = 'idle';
  var renderedIdx = -1;

  var cloud = { enabled: false, checking: false, sb: null, email: '', role: '', lastPullAt: 0, lastErr: '' };
  var sdkPromise = null, jszipPromise = null;

  /* ── 유틸 ─────────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function timeHM(ts) { var d = new Date(ts || Date.now()); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function uid() { return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function totalItems() { var n = 0; for (var k in state.items) if (state.items.hasOwnProperty(k)) n += (state.items[k] || []).length; return n; }
  function cleanEmpty() { for (var k in state.items) if (state.items.hasOwnProperty(k) && (!state.items[k] || !state.items[k].length)) delete state.items[k]; }
  function activeIdx() { for (var i = 0; i < slides.length; i++) if (slides[i].classList.contains('active')) return i; return 0; }
  function slideKey() { return String(activeIdx() + 1); }
  function currentItems() { return state.items[slideKey()] || []; }
  function findItem(id) {
    var k = slideKey(), list = state.items[k] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function findItemSlide(id) {
    for (var k in state.items) if (state.items.hasOwnProperty(k)) {
      var list = state.items[k] || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return { key: k, item: list[i], index: i };
    }
    return null;
  }
  function latestSlideKeyWithItems() {
    var keys = Object.keys(state.items).filter(function (k) { return (state.items[k] || []).length; });
    return keys.length ? keys.sort(function (a, b) { return Number(a) - Number(b); })[0] : slideKey();
  }

  function normalize(data) {
    var out = { v: 1, deck: DECK_ID, items: {}, updatedAt: 0 };
    if (!data || typeof data !== 'object') return out;
    out.updatedAt = Number(data.updatedAt || 0);
    var items = data.items;
    if (Array.isArray(items)) {
      /* 구형(배열) 호환 — 1슬라이드로 */
      out.items['1'] = items.map(normItem);
    } else if (items && typeof items === 'object') {
      Object.keys(items).forEach(function (k) {
        if (!Array.isArray(items[k])) return;
        var arr = items[k].map(normItem).filter(Boolean);
        if (arr.length) out.items[String(Number(k) || 1)] = arr;
      });
    }
    return out;
  }
  function normItem(it) {
    if (!it || typeof it !== 'object') return null;
    var type = it.type === 'cover' ? 'cover' : 'text';
    return {
      id: String(it.id || uid()),
      type: type,
      x: Number(isFinite(it.x) ? it.x : 300),
      y: Number(isFinite(it.y) ? it.y : 300),
      w: Math.max(40, Number(isFinite(it.w) ? it.w : (type === 'cover' ? 420 : 360))),
      h: Math.max(24, Number(isFinite(it.h) ? it.h : (type === 'cover' ? 110 : 56))),
      text: String(it.text == null ? '' : it.text),
      size: clamp(Number(it.size) || (type === 'cover' ? 26 : 24), 12, 40),
      bold: !!it.bold,
      color: COLORS.indexOf(it.color) >= 0 ? it.color : '#111827',
      bg: (type === 'cover' ? (BGS.indexOf(it.bg) >= 0 && it.bg !== 'transparent' ? it.bg : '#FFFFFF') : (BGS.indexOf(it.bg) >= 0 ? it.bg : 'transparent'))
    };
  }

  /* ── 로컬 저장 ─────────────────────────────────────────────────── */
  function writeLocal(mark) {
    try {
      localStorage.setItem(LS_DATA, JSON.stringify(state));
      if (mark === true) localStorage.setItem(LS_DIRTY, '1');
      else if (mark === false) localStorage.setItem(LS_DIRTY, '0');
    } catch (e) {}
  }
  function showLocal() {
    try {
      var raw = localStorage.getItem(LS_DATA);
      if (raw) { state = normalize(JSON.parse(raw)); return true; }
    } catch (e) {}
    return false;
  }

  function markDirty() {
    dirty = true;
    saveState = 'idle';
    writeLocal(true);
    updateTopButtons();
  }

  /* ── 토스트 ──────────────────────────────────────────────────── */
  function toast(msg, kind) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'bge-toast';
      toastEl.className = 'bge-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.setAttribute('data-testid', 'bge-toast');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.className = 'bge-toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (toastEl) toastEl.className = 'bge-toast' + (kind ? ' ' + kind : ''); }, 3200);
  }

  /* ── CSS 주입 ─────────────────────────────────────────────────── */
  function injectCss() {
    if ($('bge-css')) return;
    var st = document.createElement('style');
    st.id = 'bge-css';
    st.textContent = ''
      + '#topbar .bge-topbtn{position:relative}'
      + '#topbar .bge-topbtn.on{border-color:#1e6b57;background:#0f2b2a;color:#34d399}'
      + '#topbar .bge-topbtn.bge-dirty{border-color:#6b531b;background:#2a2312;color:#fbbf24;box-shadow:0 0 0 2px rgba(251,191,36,.18)}'
      + '#topbar .bge-topbtn.bge-dirty::after{content:"";position:absolute;right:2px;top:2px;width:6px;height:6px;border-radius:50%;background:#fbbf24}'
      + '#topbar .bge-topbtn.bge-saved{border-color:#1e6b57;color:#34d399}'
      + '#topbar .bge-topbtn.bge-saving{opacity:.75}'
      + '#topbar .bge-topbtn.bge-export{border-color:#1b5a73;color:#22d3ee}'
      + '#topbar .bge-topbtn[hidden]{display:none !important}'
      + '#topbar .bge-topbtn svg{display:none}'
      + '.bge-layer{position:absolute;inset:0;width:1152px;height:798px;z-index:30;pointer-events:none;overflow:hidden;outline:none}'
      + '.bge-layer.bge-edit{pointer-events:auto;cursor:default}'
      + '.bge-box{position:absolute;box-sizing:border-box;display:flex;overflow:hidden;border-radius:4px;line-height:1.28;letter-spacing:-.01em;'
      + '  cursor:move;user-select:none;-webkit-user-select:none;touch-action:none;border:1px solid transparent}'
      + '.bge-layer.bge-edit .bge-box:hover{border-color:rgba(34,211,238,.75)}'
      + '.bge-box.bge-sel{border-color:#22d3ee !important;box-shadow:0 0 0 2px rgba(34,211,238,.35)}'
      + '.bge-box .bge-txt{width:100%;padding:6px 10px;white-space:pre-wrap;word-break:break-word;overflow:hidden;outline:none;pointer-events:none}'
      + '.bge-layer.bge-edit .bge-box .bge-txt{pointer-events:auto}'
      + '.bge-type-text .bge-txt{align-self:flex-start;text-align:left}'
      + '.bge-type-cover{align-items:center;justify-content:center}'
      + '.bge-type-cover .bge-txt{text-align:center}'
      + '.bge-box.editing{cursor:text;user-select:text;-webkit-user-select:text}'
      + '.bge-box.editing .bge-txt{cursor:text;user-select:text;-webkit-user-select:text;outline:2px dashed #22d3ee;outline-offset:-2px;background:rgba(34,211,238,.08)}'
      + '.bge-txt.is-ph::before{content:attr(data-ph);color:#64748b;font-weight:500;pointer-events:none}'
      + '.bge-handle{display:none;position:absolute;right:0;bottom:0;width:var(--bge-hs,18px);height:var(--bge-hs,18px);'
      + '  background:#22d3ee;border:2px solid #061022;border-radius:4px;cursor:nwse-resize;touch-action:none;box-sizing:border-box}'
      + '.bge-box.bge-sel>.bge-handle{display:block}'
      + '.bge-toast{position:fixed;left:50%;bottom:calc(var(--botH,56px) + 18px);transform:translate(-50%,12px);z-index:95;max-width:92vw;'
      + '  padding:10px 16px;border-radius:12px;background:#101c36;border:1px solid #2a3d66;color:#f2f6ff;font-size:12.5px;font-weight:800;'
      + '  box-shadow:0 14px 40px rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;text-align:center;line-height:1.4}'
      + '.bge-toast.show{opacity:1;transform:translate(-50%,0)}'
      + '.bge-toast.ok{border-color:#1e6b57;color:#a7f3d0;background:#0d2a28}'
      + '.bge-toast.err{border-color:#7f1d1d;color:#fecaca;background:#2a1014}'
      + '.bge-toolbar{position:fixed;left:50%;transform:translateX(-50%);z-index:46;display:flex;flex-direction:column;gap:6px;align-items:center;'
      + '  max-width:calc(100vw - 16px);padding:7px 9px;border-radius:14px;background:rgba(8,14,30,.96);border:1px solid #2a3d66;'
      + '  box-shadow:0 14px 44px rgba(0,0,0,.55);backdrop-filter:blur(10px);font-family:inherit}'
      + '.bge-toolbar[hidden]{display:none !important}'
      + '.bge-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;max-width:100%}'
      + '.bge-row[hidden]{display:none !important}'
      + '.bge-tb{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 11px;border-radius:9px;border:1px solid #2a3d66;'
      + '  background:#13203c;color:#f2f6ff;font-size:11.5px;font-weight:800;cursor:pointer;white-space:nowrap;font-family:inherit}'
      + '.bge-tb:hover{background:#18294b;border-color:#3c5a92}'
      + '.bge-tb.cy{border-color:#1b5a73;color:#22d3ee}'
      + '.bge-tb.em{border-color:#1e6b57;color:#34d399}'
      + '.bge-tb.dg{border-color:#7f1d1d;color:#fecaca;background:#2a1014}'
      + '.bge-tb.on{background:#0c2533;border-color:#22d3ee;color:#22d3ee}'
      + '.bge-hint{font-size:11px;color:#a9b8d8;font-weight:700;white-space:nowrap}'
      + '.bge-sep{display:inline-block;width:1px;height:20px;background:#2a3d66;margin:0 1px}'
      + '.bge-lbl{font-size:11px;color:#a9b8d8;font-weight:800}'
      + '.bge-size{height:32px;border-radius:8px;border:1px solid #2a3d66;background:#13203c;color:#f2f6ff;font-size:11.5px;font-weight:800;padding:0 6px;font-family:inherit}'
      + '.bge-sw{width:26px;height:26px;border-radius:7px;border:2px solid #334a77;cursor:pointer;padding:0;font-size:11px;font-weight:900;line-height:1;'
      + '  color:#cbd5e1;background:#0b1730;display:inline-flex;align-items:center;justify-content:center}'
      + '.bge-sw.on{border-color:#22d3ee;box-shadow:0 0 0 2px rgba(34,211,238,.35)}'
      + '.bge-sw.sw-transparent{background:repeating-conic-gradient(#334a77 0 25%, #0b1730 0 50%) 50%/8px 8px;color:#e2e8f0}'
      + '@media (max-width: 900px){'
      + '  .bge-toolbar{top:auto !important;bottom:calc(var(--botH,52px) + 8px);width:calc(100vw - 16px);padding:6px}'
      + '  .bge-hint{display:none}'
      + '  .bge-tb{height:34px;padding:0 9px;font-size:11px}'
      + '  .bge-size{height:34px}'
      + '  .bge-sw{width:30px;height:30px}'
      + '}';
    (document.head || document.documentElement).appendChild(st);
  }

  /* ── 박스 렌더링 ───────────────────────────────────────────────── */
  function bgCss(it) {
    if (it.bg && it.bg !== 'transparent') return it.bg;
    return 'transparent';
  }
  function paintBox(el, it) {
    el.style.left = it.x + 'px';
    el.style.top = it.y + 'px';
    el.style.width = it.w + 'px';
    el.style.height = it.h + 'px';
    el.style.fontSize = it.size + 'px';
    el.style.fontWeight = it.bold ? '800' : '500';
    el.style.color = it.color;
    el.style.background = bgCss(it);
    el.style.borderRadius = (it.type === 'cover' && it.bg === '#FFFFFF') ? '6px' : '4px';
  }
  function buildBox(it) {
    var el = document.createElement('div');
    el.className = 'bge-box bge-type-' + it.type + (selectedId === it.id ? ' bge-sel' : '');
    el.setAttribute('data-id', it.id);
    el.setAttribute('data-testid', 'bge-box');
    el.setAttribute('data-type', it.type);
    paintBox(el, it);
    var t = document.createElement('div');
    t.className = 'bge-txt';
    t.setAttribute('data-ph', PLACEHOLDER);
    t.textContent = it.text || '';
    if (!it.text) t.classList.add('is-ph');
    el.appendChild(t);
    var h = document.createElement('div');
    h.className = 'bge-handle';
    h.setAttribute('data-handle', 'se');
    h.setAttribute('aria-label', '크기 조절');
    el.appendChild(h);
    attachBoxEvents(el, it);
    return el;
  }

  function syncScale() {
    if (!stage || !layer) return;
    var r = stage.getBoundingClientRect();
    scale = (r.width || PX_W) / PX_W;
    if (!isFinite(scale) || scale <= 0) scale = 1;
    layer.style.setProperty('--bge-hs', (18 / scale).toFixed(1) + 'px');
  }
  function toLogical(e) {
    var r = stage.getBoundingClientRect();
    var s = (r.width || PX_W) / PX_W || 1;
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  }

  function render() {
    if (!layer) return;
    syncScale();
    renderedIdx = activeIdx();
    layer.innerHTML = '';
    var list = currentItems();
    list.forEach(function (it) { layer.appendChild(buildBox(it)); });
    updateToolbar();
    updateTopButtons();
    paintZoomOverlay();
  }

  /* ── 슬라이드 이미지 클릭 — 편집 모드에서는 확대 대신 빈 곳 클릭 생성으로 연결 ──
     뷰어 고유 스크립트가 .slide 클릭에 확대(zoom)를 걸어도, 편집 모드에서는
     편집 레이어가 이벤트를 앞당겨(포인터 레이어가 위에 있음) 확대가 일어나지 않는다.
     다만 확대 오버레이(zoom)가 열려 있을 때의 클릭은 편집 생성 대상이 아니다. */

  /* ── 선택·편집 ────────────────────────────────────────────────── */
  function select(id) {
    if (selectedId === id) { updateToolbar(); return; }
    selectedId = id;
    if (layer) {
      Array.prototype.forEach.call(layer.querySelectorAll('.bge-box'), function (b) {
        b.classList.toggle('bge-sel', b.getAttribute('data-id') === id);
      });
    }
    updateToolbar();
  }

  function startEdit(it, el) {
    if (!editMode) return;
    if (editing && editing.id === it.id) return;
    if (editing) commitEdit();
    var box = layer.querySelector('.bge-box[data-id="' + it.id + '"]');
    if (!box) return;
    var txt = box.querySelector('.bge-txt');
    editing = { id: it.id, el: txt };
    box.classList.add('editing');
    txt.setAttribute('contenteditable', 'true');
    txt.setAttribute('spellcheck', 'false');
    txt.classList.toggle('is-ph', !String(it.text || '').trim());
    txt.addEventListener('keydown', onEditKey);
    txt.addEventListener('blur', onEditBlur);
    txt.addEventListener('input', onEditInput);
    try { txt.focus({ preventScroll: true }); } catch (e) { try { txt.focus(); } catch (e2) {} }
    try {
      var r = document.createRange();
      r.selectNodeContents(txt);
      var s = window.getSelection();
      s.removeAllRanges(); s.addRange(r);
    } catch (e) {}
  }
  function onEditKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); commitEdit(); }
  }
  var blurCleanupUntil = 0;   /* blur 직후 짧은 시간 — pointerdown 이 commit 을 재유발하지 않게 */
  function onEditBlur() {
    blurCleanupUntil = Date.now() + 350;
    commitEdit();
  }
  function onEditInput() {
    if (!editing) return;
    var el = editing.el;
    var v = String(el.innerText || el.textContent || '').replace(/\u00a0/g, ' ').trim();
    el.classList.toggle('is-ph', !v);
  }

  function commitEdit() {
    if (!editing) return;
    var ed = editing;
    editing = null;
    var txt = ed.el;
    try { txt.removeEventListener('keydown', onEditKey); } catch (e) {}
    try { txt.removeEventListener('blur', onEditBlur); } catch (e) {}
    try { txt.removeEventListener('input', onEditInput); } catch (e) {}
    txt.removeAttribute('contenteditable');
    if (txt.parentNode) txt.parentNode.classList.remove('editing');
    var loc = findItemSlide(ed.id);
    var val = String(txt.innerText || txt.textContent || '').replace(/\u00a0/g, ' ').replace(/\r/g, '').replace(/\n+$/, '');
    if (loc) {
      var hadText = !!String(loc.item.text || '').trim();
      if (!val.trim()) {
        loc.item.text = '';
        var arr = state.items[loc.key] || [];
        arr.splice(loc.index, 1);
        if (!arr.length) delete state.items[loc.key];
        if (selectedId === ed.id) selectedId = null;
        if (hadText) markDirty();   /* 빈 채로 생성돼 버려진 박스는 저장 흔적을 남기지 않는다 */
      } else if (loc.item.text !== val) {
        loc.item.text = val;
        markDirty();
      }
    }
    render();
  }

  function deleteSelected() {
    if (!selectedId) return;
    var loc = findItemSlide(selectedId);
    if (!loc) { selectedId = null; render(); return; }
    var arr = state.items[loc.key] || [];
    arr.splice(loc.index, 1);
    if (!arr.length) delete state.items[loc.key];
    selectedId = null;
    markDirty();
    render();
  }

  /* ── 추가 ─────────────────────────────────────────────────────── */
  function addBox(type) {
    if (!editMode) setEditMode(true);
    if (editing) commitEdit();
    var k = slideKey();
    if (!state.items[k]) state.items[k] = [];
    var arr = state.items[k];
    var off = (arr.length % 6) * 26;
    var it;
    if (type === 'cover') {
      it = { id: uid(), type: 'cover', x: 366 + off, y: 330 + off, w: 420, h: 110, text: '새 내용을 입력하세요', size: 26, bold: true, color: '#111827', bg: '#FFFFFF' };
    } else {
      it = { id: uid(), type: 'text', x: 372 + off, y: 352 + off, w: 380, h: 56, text: '텍스트를 입력하세요', size: 24, bold: false, color: '#111827', bg: 'transparent' };
    }
    arr.push(it);
    selectedId = it.id;
    markDirty();
    render();
    var el = layer.querySelector('.bge-box[data-id="' + it.id + '"]');
    if (el) startEdit(it, el);
    return it;
  }

  /* ── 편집 모드 · 빈 곳 클릭(탭) 한 번 → 그 자리에 바로 '+ 덮어쓰기' 글상자 ──
     · 짧은 클릭/탭(이동 8px 이내 · 800ms 이내)만 인정 — 드래그·스와이프·길게 누르기는 무시
     · 클릭 지점을 중심으로 260×44, 스테이지(1152×798) 경계 안으로 클램핑
     · 다른 박스가 선택·입력 중이면 이 클릭은 선택 해제/입력 종료만 하고 새 박스를 만들지 않는다
     · 생성 직후 contenteditable 포커스 + 전체 선택 + placeholder '내용 입력' → 바로 타이핑 가능
     · 아무것도 입력하지 않고 포커스를 잃으면 commitEdit 가 자동 삭제 */
  function createCoverAt(clientX, clientY) {
    if (!editMode) return null;
    if (Date.now() < blurCleanupUntil) return null;  /* blur 클린업 직후 첫 클릭은 삼키지 않기 */
    if (editing) commitEdit();
    var p = toLogical({ clientX: clientX, clientY: clientY });
    var x = clamp(Math.round(p.x - CLICK_W / 2), 0, PX_W - CLICK_W);
    var y = clamp(Math.round(p.y - CLICK_H / 2), 0, PX_H - CLICK_H);
    var k = slideKey();
    if (!state.items[k]) state.items[k] = [];
    var it = { id: uid(), type: 'cover', x: x, y: y, w: CLICK_W, h: CLICK_H, text: '', size: 18, bold: false, color: '#111827', bg: '#FFFFFF' };
    state.items[k].push(it);
    selectedId = it.id;
    render();
    var el = layer.querySelector('.bge-box[data-id="' + it.id + '"]');
    if (el) startEdit(it, el);
    return it;
  }

  var blankTap = null;
  function endBlankTap() {
    if (!blankTap) return;
    try {
      window.removeEventListener('pointermove', onBlankMove, true);
      window.removeEventListener('pointerup', onBlankUp, true);
      window.removeEventListener('pointercancel', onBlankCancel, true);
    } catch (e) {}
  }
  function beginBlankTap(e, hadSel) {
    endBlankTap();
    blankTap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), had: !!hadSel, moved: false };
    window.addEventListener('pointermove', onBlankMove, true);
    window.addEventListener('pointerup', onBlankUp, true);
    window.addEventListener('pointercancel', onBlankCancel, true);
  }
  function onBlankMove(ev) {
    if (!blankTap || ev.pointerId !== blankTap.id) return;
    if (Math.abs(ev.clientX - blankTap.x) > 8 || Math.abs(ev.clientY - blankTap.y) > 8) blankTap.moved = true;
  }
  function onBlankCancel(ev) {
    if (!blankTap || ev.pointerId !== blankTap.id) return;
    endBlankTap(); blankTap = null;
  }
  function onBlankUp(ev) {
    if (!blankTap || ev.pointerId !== blankTap.id) { endBlankTap(); return; }
    var tap = blankTap;
    blankTap = null;
    endBlankTap();
    if (tap.moved) return;                  /* 드래그·스와이프 */
    if (Date.now() - tap.t > 800) return;   /* 길게 누르기 */
    if (tap.had) return;                    /* 방금 선택 해제/입력 종료만 */
    if (Date.now() < blurCleanupUntil) return;  /* blur 클린업 직후 첫 클릭은 삼키지 않기 */
    if (!editMode) return;
    createCoverAt(ev.clientX, ev.clientY);
  }

  /* ── 박스 이벤트 ──────────────────────────────────────────────── */
  function attachBoxEvents(el, it) {
    el.addEventListener('pointerdown', function (e) {
      if (!editMode) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      /* 현재 편집 중인 같은 박스의 텍스트 클릭 → 캐럿 이동 허용 */
      if (editing && editing.id === it.id) {
        if (e.target && e.target.closest && e.target.closest('.bge-txt')) return;
        e.preventDefault(); return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (editing) { commitEdit(); el = layer.querySelector('.bge-box[data-id="' + it.id + '"]'); if (!el) return; }

      var now = Date.now();
      var onTxt = !!(e.target && e.target.closest && e.target.closest('.bge-txt'));
      if (onTxt && lastTap.id === it.id && now - lastTap.t < 400) {
        lastTap = { id: null, t: 0 };
        select(it.id);
        startEdit(it, el);
        return;
      }
      var handle = e.target && e.target.closest ? e.target.closest('.bge-handle') : null;
      select(it.id);
      lastTap = { id: it.id, t: now };

      var p0 = toLogical(e);
      var sx = p0.x, sy = p0.y;
      var o = { x: it.x, y: it.y, w: it.w, h: it.h };
      var mode = handle ? 'resize' : 'move';
      var moved = false;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}

      function mv(ev) {
        var p = toLogical(ev);
        var dx = p.x - sx, dy = p.y - sy;
        if (!moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) moved = true;
        if (mode === 'move') {
          it.x = clamp(Math.round(o.x + dx), 0, PX_W - it.w);
          it.y = clamp(Math.round(o.y + dy), 0, PX_H - it.h);
        } else {
          it.w = clamp(Math.round(o.w + dx), 48, PX_W - it.x);
          it.h = clamp(Math.round(o.h + dy), 28, PX_H - it.y);
        }
        paintBox(el, it);
        paintZoomOverlay();
      }
      function up() {
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        try { el.releasePointerCapture(e.pointerId); } catch (err2) {}
        if (moved) { lastTap = { id: null, t: 0 }; markDirty(); updateToolbar(); }
      }
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      updateToolbar();
    });
  }

  /* ── 상단 툴바 ────────────────────────────────────────────────── */
  function buildToolbar() {
    toolbar = document.createElement('div');
    toolbar.id = 'bge-toolbar';
    toolbar.className = 'bge-toolbar';
    toolbar.setAttribute('data-testid', 'bge-toolbar');
    toolbar.hidden = true;
    var sizeOpts = SIZES.map(function (s) { return '<option value="' + s + '">' + s + 'px</option>'; }).join('');
    var colorBtns = [
      { c: '#111827', l: '검정' }, { c: '#262D64', l: '네이비' }, { c: '#FFFFFF', l: '흰색' }, { c: '#DC2626', l: '빨강' }
    ].map(function (o) {
      return '<button type="button" class="bge-sw" data-color="' + o.c + '" data-testid="bge-color-' + o.l + '" title="글자색 ' + o.l + '" aria-label="글자색 ' + o.l + '" style="background:' + o.c + '"></button>';
    }).join('');
    var bgBtns = [
      { c: 'transparent', l: '투명' }, { c: '#FFFFFF', l: '흰색' }, { c: '#262D64', l: '네이비' }, { c: '#F1F5F9', l: '연회색' }
    ].map(function (o) {
      var cls = o.c === 'transparent' ? ' sw-transparent' : '';
      var style = o.c === 'transparent' ? '' : ' style="background:' + o.c + '"';
      return '<button type="button" class="bge-sw' + cls + '" data-bg="' + o.c + '" data-testid="bge-bg-' + o.l + '" title="배경 ' + o.l + '" aria-label="배경 ' + o.l + '"' + style + '>' + (o.c === 'transparent' ? '∅' : '') + '</button>';
    }).join('');
    toolbar.innerHTML = ''
      + '<div class="bge-row" id="bgeRow1">'
      + '  <button type="button" class="bge-tb cy" id="bgeAddText" data-testid="bge-add-text" title="투명 배경 텍스트 박스 추가">＋ 텍스트</button>'
      + '  <button type="button" class="bge-tb cy" id="bgeAddCover" data-testid="bge-add-cover" title="흰색/네이비 덮어쓰기 박스 추가 — 기존 글자를 가리고 새 글자 작성">＋ 덮어쓰기</button>'
      + '  <button type="button" class="bge-tb em" id="bgeDone" data-testid="bge-done">✅ 편집 완료</button>'
      + '  <span class="bge-hint">슬라이드 클릭 시 바로 덮어쓰기 · 드래그 이동</span>'
      + '</div>'
      + '<div class="bge-row" id="bgeRow2" data-testid="bge-box-toolbar" hidden>'
      + '  <span class="bge-lbl">크기</span><select class="bge-size" id="bgeSize" data-testid="bge-size" aria-label="글자 크기">' + sizeOpts + '</select>'
      + '  <button type="button" class="bge-tb" id="bgeBold" data-testid="bge-bold" title="굵게" aria-label="굵게"><b>B</b></button>'
      + '  <span class="bge-sep"></span><span class="bge-lbl">글자</span>' + colorBtns
      + '  <span class="bge-sep"></span><span class="bge-lbl">배경</span>' + bgBtns
      + '  <span class="bge-sep"></span>'
      + '  <button type="button" class="bge-tb dg" id="bgeDel" data-testid="bge-delete" title="선택한 박스 삭제 (Delete)" aria-label="삭제">🗑</button>'
      + '</div>';
    document.body.appendChild(toolbar);

    boxBar = $('bgeRow2');
    $('bgeAddText').addEventListener('click', function () { addBox('text'); });
    $('bgeAddCover').addEventListener('click', function () { addBox('cover'); });
    $('bgeDone').addEventListener('click', function () { setEditMode(false); });
    $('bgeDel').addEventListener('click', function () { deleteSelected(); });
    $('bgeSize').addEventListener('change', function (e) {
      var it = findItem(selectedId); if (!it) return;
      it.size = clamp(Number(e.target.value) || 24, 12, 40);
      markDirty(); render();
    });
    $('bgeBold').addEventListener('click', function () {
      var it = findItem(selectedId); if (!it) return;
      it.bold = !it.bold;
      markDirty(); render();
    });
    Array.prototype.forEach.call(toolbar.querySelectorAll('.bge-sw[data-color]'), function (b) {
      b.addEventListener('click', function () {
        var it = findItem(selectedId); if (!it) return;
        it.color = b.getAttribute('data-color');
        markDirty(); render();
      });
    });
    Array.prototype.forEach.call(toolbar.querySelectorAll('.bge-sw[data-bg]'), function (b) {
      b.addEventListener('click', function () {
        var it = findItem(selectedId); if (!it) return;
        var v = b.getAttribute('data-bg');
        it.bg = (it.type === 'cover' && v === 'transparent') ? '#FFFFFF' : v;
        markDirty(); render();
      });
    });
  }
  function positionToolbar() {
    if (!toolbar) return;
    var tb = $('topbar');
    var top = tb ? tb.getBoundingClientRect().bottom + 8 : 60;
    toolbar.style.top = Math.round(top) + 'px';
  }
  function updateToolbar() {
    if (!toolbar) return;
    toolbar.hidden = !editMode;
    if (!editMode) return;
    var it = selectedId ? findItem(selectedId) : null;
    boxBar.hidden = !it;
    if (!it) return;
    $('bgeSize').value = String(clamp(Math.round(it.size / 2) * 2, 12, 40) === it.size ? it.size : it.size);
    /* select 에 없는 값(예: 13px)이면 가장 가까운 옵션 표시 */
    var sel = $('bgeSize');
    var found = false;
    for (var i = 0; i < sel.options.length; i++) if (Number(sel.options[i].value) === it.size) { found = true; break; }
    if (!found) { sel.value = String(SIZES.reduce(function (a, b) { return Math.abs(b - it.size) < Math.abs(a - it.size) ? b : a; }, 24)); }
    $('bgeBold').classList.toggle('on', !!it.bold);
    Array.prototype.forEach.call(toolbar.querySelectorAll('.bge-sw[data-color]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-color') === it.color);
    });
    Array.prototype.forEach.call(toolbar.querySelectorAll('.bge-sw[data-bg]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-bg') === it.bg);
    });
  }

  /* ── 상단 바 버튼 ─────────────────────────────────────────────── */
  function mkTopBtn(id, testid, html, title) {
    var b = document.createElement('button');
    b.type = 'button'; b.id = id; b.className = 'tbtn bge-topbtn';
    b.setAttribute('data-testid', testid);
    b.title = title || '';
    b.innerHTML = html;
    return b;
  }
  function injectTopButtons() {
    var bar = $('topbar'); if (!bar) return;
    var ref = $('btnPptx') || bar.querySelector('a[download][href$=".pptx"]') || bar.querySelector('a[download]');
    editBtn = mkTopBtn('bgeBtnEdit', 'bge-btn-edit', '✏️ <span class="lbl">편집</span><span class="lbl-xs">편집</span>', '편집 모드 — 슬라이드 빈 곳을 클릭/탭 한 번 하면 그 자리에 바로 덮어쓰기 글상자가 생깁니다');
    saveBtn = mkTopBtn('bgeBtnSave', 'bge-btn-save', '💾 <span class="lbl">저장</span><span class="lbl-xs">저장</span>', '편집 내용을 저장 (포털 ADMIN 로그인 시 Supabase 클라우드 · 미로그인 시 이 기기)');
    exportBtn = mkTopBtn('bgeBtnPptx', 'bge-btn-pptx', '📥 <span class="lbl">수정본 PPTX</span><span class="lbl-xs">PPTX</span>', '편집 내용을 반영한 수정본 PPTX 다운로드 (A4 가로 27.5×19.05cm)');
    exportBtn.classList.add('bge-export');
    exportBtn.hidden = true;
    var after = ref;
    [editBtn, saveBtn, exportBtn].forEach(function (b) {
      if (after && after.parentNode === bar) { bar.insertBefore(b, after.nextSibling); after = b; }
      else bar.appendChild(b);
    });
    editBtn.addEventListener('click', function () { setEditMode(!editMode); });
    saveBtn.addEventListener('click', function () { saveNow(); });
    exportBtn.addEventListener('click', function () { exportPptx(); });
  }
  function updateTopButtons() {
    if (editBtn) {
      editBtn.classList.toggle('on', editMode);
      /* 편집 중 blur → commitEdit → updateTopButtons 가 버튼 innerHTML 을 매번 새로 만들면
         mousedown(옛 span) 과 mouseup(새 span) 대상이 달라져 클릭이 통째로 삼켜진다
         (편집 중 '✅ 완료' 를 눌러도 반응 없음) → 상태가 바뀔 때만 교체 */
      var wantState = editMode ? '1' : '0';
      if (editBtn.getAttribute('data-bge-mode') !== wantState) {
        editBtn.setAttribute('data-bge-mode', wantState);
        editBtn.innerHTML = editMode
          ? '✅ <span class="lbl">완료</span><span class="lbl-xs">완료</span>'
          : '✏️ <span class="lbl">편집</span><span class="lbl-xs">편집</span>';
      }
    }
    if (saveBtn) {
      saveBtn.classList.toggle('bge-dirty', !!(dirty || editMode) && saveState !== 'saving');
      saveBtn.classList.toggle('bge-saved', saveState === 'saved' && !dirty);
      saveBtn.classList.toggle('bge-saving', saveState === 'saving');
      saveBtn.setAttribute('data-save-state', saveState);
      var st = dirty ? '미저장 변경 있음' : (lastSavedAt ? '마지막 저장 ' + timeHM(lastSavedAt) : '저장됨');
      saveBtn.title = '편집 내용을 저장 — ' + st + (cloud.enabled ? ' · ☁ Supabase 클라우드(' + (cloud.email || '') + ')' : ' · 이 기기 저장(포털 로그인 시 클라우드 동기화)');
    }
    if (exportBtn) exportBtn.hidden = totalItems() === 0;
  }
  function setSaveState(s, hm) {
    saveState = s;
    if (s === 'saved') lastSavedAt = lastSavedAt || Date.now();
    updateTopButtons();
    if (saveBtn) {
      var lbl = saveBtn.querySelector('.lbl');
      if (s === 'saving') { saveBtn.setAttribute('aria-busy', 'true'); }
      else saveBtn.removeAttribute('aria-busy');
      var wantLbl = s === 'saving' ? '저장 중…' : '저장';
      if (lbl && lbl.textContent !== wantLbl) lbl.textContent = wantLbl;
      var lxs = saveBtn.querySelector('.lbl-xs');
      if (lxs && lxs.textContent !== wantLbl) lxs.textContent = wantLbl;
    }
  }

  /* ── 편집 모드 ────────────────────────────────────────────────── */
  function setEditMode(on) {
    on = !!on;
    if (editMode === on) { updateToolbar(); updateTopButtons(); return; }
    editMode = on;
    if (editMode) {
      /* 직전 편집 세션의 blur 클린업(mousedown 무시 플래그·빈 박스 자동 삭제)이
         새 세션 첫 클릭을 삼키지 않게 상태를 명시적으로 초기화한다 */
      lastTap = { id: null, t: 0 };
      blankTap = null;
      endBlankTap();
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      layer.classList.add('bge-edit');
      layer.style.pointerEvents = 'auto';
      toolbar.hidden = false;
      positionToolbar();
      try { layer.focus({ preventScroll: true }); } catch (e2) {}
    } else {
      commitEdit();
      selectedId = null;
      layer.classList.remove('bge-edit');
      layer.style.pointerEvents = 'none';
      toolbar.hidden = true;
    }
    render();
  }

  /* ── 클라우드 (Supabase) ──────────────────────────────────────── */
  function readSession() {
    try { var raw = localStorage.getItem(AUTH_KEY); if (!raw) return null; var s = JSON.parse(raw); return (s && s.access_token) ? s : null; } catch (e) { return null; }
  }
  function roleOf(email) {
    var e = String(email || '').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(ROLE_EMAILS, e) ? ROLE_EMAILS[e] : '';
  }
  function cloudKey() { return 'deck_' + DECK_ID; }
  function ensureSupabase() {
    if (window.supabase && typeof window.supabase.createClient === 'function') return Promise.resolve();
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = VENDOR_SUPABASE; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { sdkPromise = null; rej(new Error('Supabase 번들 로드 실패')); };
      document.head.appendChild(s);
    });
    return sdkPromise;
  }
  function connectCloud() {
    var sess0 = readSession();
    if (!sess0 || !roleOf(sess0.user && sess0.user.email)) return;
    cloud.checking = true;
    ensureSupabase().then(function () {
      if (!window.supabase || typeof window.supabase.createClient !== 'function') throw new Error('Supabase SDK 없음');
      cloud.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY }
      });
      return cloud.sb.auth.getSession();
    }).then(function (r) {
      var sess = r && r.data && r.data.session;
      var role = sess && sess.user ? roleOf(sess.user.email) : '';
      cloud.checking = false;
      if (!sess || !sess.access_token || !role) { cloud.enabled = false; updateTopButtons(); return; }
      cloud.email = String(sess.user.email || '').toLowerCase();
      cloud.role = role;
      cloud.enabled = true;
      updateTopButtons();
      return pullCloud();
    }).catch(function (err) {
      cloud.checking = false; cloud.enabled = false;
      cloud.lastErr = String((err && err.message) || err || '');
      updateTopButtons();
    });
  }
  function pullCloud() {
    if (!cloud.enabled || !cloud.sb) return Promise.resolve(false);
    return cloud.sb.from(TABLE).select('key,data,client_ts,updated_at,updated_by').eq('app', APP).eq('key', cloudKey())
      .then(function (res) {
        if (res && res.error) throw res.error;
        cloud.lastPullAt = Date.now();
        var row = res && res.data && res.data[0];
        if (!row || !row.data) return false;
        var ct = Number(row.client_ts || 0) || (row.updated_at ? (Date.parse(row.updated_at) || 0) : 0);
        var lt = Number(state.updatedAt || 0);
        if (dirty) return false;
        if (ct > lt) {
          state = normalize(row.data);
          state.updatedAt = ct;
          lastSavedAt = ct;
          writeLocal(false);
          render();
          toast('☁ 클라우드 최신 수정본을 불러왔습니다.', 'ok');
          return true;
        }
        return false;
      }).catch(function (err) {
        cloud.lastErr = String((err && err.message) || err || '');
        return false;
      });
  }
  function saveNow() {
    if (editing) commitEdit();
    cleanEmpty();
    var now = Date.now();
    state.updatedAt = now;
    writeLocal(dirty ? true : true);
    var hm = timeHM(now);
    if (cloud.enabled && cloud.sb) {
      setSaveState('saving');
      return cloud.sb.from(TABLE).upsert({
        app: APP, key: cloudKey(), data: state, client_ts: now, updated_by: cloud.email || 'unknown'
      }, { onConflict: 'app,key' }).then(function (res) {
        if (res && res.error) throw res.error;
        dirty = false;
        saveState = 'idle';
        lastSavedAt = now;
        writeLocal(false);
        setSaveState('saved', hm);
        toast('☁ 클라우드 저장 완료 (' + hm + ')', 'ok');
        return true;
      }).catch(function (err) {
        cloud.lastErr = String((err && err.message) || err || '');
        dirty = true;
        writeLocal(true);
        setSaveState('idle');
        toast('이 기기에 저장됨 (클라우드 전송 실패 — ' + (cloud.lastErr || '네트워크 확인') + ')', 'err');
        return false;
      });
    }
    dirty = false;
    lastSavedAt = now;
    writeLocal(false);
    setSaveState('saved', hm);
    toast('이 기기에 저장됨 (전체 동기화는 포털 로그인 필요)', 'info');
    return Promise.resolve(false);
  }

  /* ── 확대(줌) 오버레이 — 확대 화면에서도 편집 박스 표시 ──────── */
  function paintZoomOverlay() {
    try {
      var zoom = $('zoom'); if (!zoom) return;
      var zmBody = $('zmBody'), zmImg = $('zmImg');
      if (!zmBody || !zmImg) return;
      var layerZ = $('bge-zm-layer');
      if (!zoom.classList.contains('open')) { if (layerZ) layerZ.style.display = 'none'; return; }
      var list = currentItems();
      if (!list.length) { if (layerZ) layerZ.style.display = 'none'; return; }
      if (!layerZ) {
        layerZ = document.createElement('div');
        layerZ.id = 'bge-zm-layer';
        layerZ.style.cssText = 'position:absolute;pointer-events:none;z-index:5;overflow:hidden';
        zmBody.appendChild(layerZ);
        try { zmBody.style.position = 'relative'; } catch (e) {}
      }
      layerZ.style.display = 'block';
      var ib = zmImg.getBoundingClientRect();
      var bb = zmBody.getBoundingClientRect();
      if (ib.width < 10 || ib.height < 10) { layerZ.style.display = 'none'; return; }
      var sc = ib.width / PX_W;
      layerZ.style.left = (ib.left - bb.left + zmBody.scrollLeft) + 'px';
      layerZ.style.top = (ib.top - bb.top + zmBody.scrollTop) + 'px';
      layerZ.style.width = ib.width + 'px';
      layerZ.style.height = ib.height + 'px';
      var html = '';
      list.forEach(function (it) {
        var bg = (it.bg && it.bg !== 'transparent') ? it.bg : 'transparent';
        var just = it.type === 'cover' ? 'center' : 'left';
        var al = it.type === 'cover' ? 'center' : 'flex-start';
        html += '<div style="position:absolute;left:' + (it.x * sc) + 'px;top:' + (it.y * sc) + 'px;width:' + (it.w * sc) + 'px;height:' + (it.h * sc) + 'px;'
          + 'box-sizing:border-box;display:flex;align-items:' + al + ';justify-content:' + (it.type === 'cover' ? 'center' : 'flex-start') + ';overflow:hidden;'
          + 'background:' + bg + ';color:' + it.color + ';border-radius:' + (4 * sc) + 'px">'
          + '<div style="width:100%;padding:' + (6 * sc) + 'px ' + (10 * sc) + 'px;white-space:pre-wrap;word-break:break-word;'
          + 'font-size:' + (it.size * sc) + 'px;font-weight:' + (it.bold ? 800 : 500) + ';line-height:1.28;text-align:' + just + '">'
          + escHtml(it.text) + '</div></div>';
      });
      layerZ.innerHTML = html;
    } catch (e) {}
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }

  /* ══════════════════════════════════════════════════════════════
     수정본 PPTX 내보내기 (JSZip 로컬 벤더 · 순수 OOXML 직접 생성)
     ══════════════════════════════════════════════════════════════ */
  var THEME_XML = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><a:theme xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" name=\"Office Theme\"><a:themeElements><a:clrScheme name=\"Office\"><a:dk1><a:sysClr val=\"windowText\" lastClr=\"000000\"/></a:dk1><a:lt1><a:sysClr val=\"window\" lastClr=\"FFFFFF\"/></a:lt1><a:dk2><a:srgbClr val=\"1F497D\"/></a:dk2><a:lt2><a:srgbClr val=\"EEECE1\"/></a:lt2><a:accent1><a:srgbClr val=\"4F81BD\"/></a:accent1><a:accent2><a:srgbClr val=\"C0504D\"/></a:accent2><a:accent3><a:srgbClr val=\"9BBB59\"/></a:accent3><a:accent4><a:srgbClr val=\"8064A2\"/></a:accent4><a:accent5><a:srgbClr val=\"4BACC6\"/></a:accent5><a:accent6><a:srgbClr val=\"F79646\"/></a:accent6><a:hlink><a:srgbClr val=\"0000FF\"/></a:hlink><a:folHlink><a:srgbClr val=\"800080\"/></a:folHlink></a:clrScheme><a:fontScheme name=\"Office\"><a:majorFont><a:latin typeface=\"Calibri\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/><a:font script=\"Jpan\" typeface=\"ＭＳ Ｐゴシック\"/><a:font script=\"Hang\" typeface=\"맑은 고딕\"/><a:font script=\"Hans\" typeface=\"宋体\"/><a:font script=\"Hant\" typeface=\"新細明體\"/><a:font script=\"Arab\" typeface=\"Times New Roman\"/><a:font script=\"Hebr\" typeface=\"Times New Roman\"/><a:font script=\"Thai\" typeface=\"Angsana New\"/><a:font script=\"Ethi\" typeface=\"Nyala\"/><a:font script=\"Beng\" typeface=\"Vrinda\"/><a:font script=\"Gujr\" typeface=\"Shruti\"/><a:font script=\"Khmr\" typeface=\"MoolBoran\"/><a:font script=\"Knda\" typeface=\"Tunga\"/><a:font script=\"Guru\" typeface=\"Raavi\"/><a:font script=\"Cans\" typeface=\"Euphemia\"/><a:font script=\"Cher\" typeface=\"Plantagenet Cherokee\"/><a:font script=\"Yiii\" typeface=\"Microsoft Yi Baiti\"/><a:font script=\"Tibt\" typeface=\"Microsoft Himalaya\"/><a:font script=\"Thaa\" typeface=\"MV Boli\"/><a:font script=\"Deva\" typeface=\"Mangal\"/><a:font script=\"Telu\" typeface=\"Gautami\"/><a:font script=\"Taml\" typeface=\"Latha\"/><a:font script=\"Syrc\" typeface=\"Estrangelo Edessa\"/><a:font script=\"Orya\" typeface=\"Kalinga\"/><a:font script=\"Mlym\" typeface=\"Kartika\"/><a:font script=\"Laoo\" typeface=\"DokChampa\"/><a:font script=\"Sinh\" typeface=\"Iskoola Pota\"/><a:font script=\"Mong\" typeface=\"Mongolian Baiti\"/><a:font script=\"Viet\" typeface=\"Times New Roman\"/><a:font script=\"Uigh\" typeface=\"Microsoft Uighur\"/><a:font script=\"Geor\" typeface=\"Sylfaen\"/></a:majorFont><a:minorFont><a:latin typeface=\"Calibri\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/><a:font script=\"Jpan\" typeface=\"ＭＳ Ｐゴシック\"/><a:font script=\"Hang\" typeface=\"맑은 고딕\"/><a:font script=\"Hans\" typeface=\"宋体\"/><a:font script=\"Hant\" typeface=\"新細明體\"/><a:font script=\"Arab\" typeface=\"Arial\"/><a:font script=\"Hebr\" typeface=\"Arial\"/><a:font script=\"Thai\" typeface=\"Cordia New\"/><a:font script=\"Ethi\" typeface=\"Nyala\"/><a:font script=\"Beng\" typeface=\"Vrinda\"/><a:font script=\"Gujr\" typeface=\"Shruti\"/><a:font script=\"Khmr\" typeface=\"DaunPenh\"/><a:font script=\"Knda\" typeface=\"Tunga\"/><a:font script=\"Guru\" typeface=\"Raavi\"/><a:font script=\"Cans\" typeface=\"Euphemia\"/><a:font script=\"Cher\" typeface=\"Plantagenet Cherokee\"/><a:font script=\"Yiii\" typeface=\"Microsoft Yi Baiti\"/><a:font script=\"Tibt\" typeface=\"Microsoft Himalaya\"/><a:font script=\"Thaa\" typeface=\"MV Boli\"/><a:font script=\"Deva\" typeface=\"Mangal\"/><a:font script=\"Telu\" typeface=\"Gautami\"/><a:font script=\"Taml\" typeface=\"Latha\"/><a:font script=\"Syrc\" typeface=\"Estrangelo Edessa\"/><a:font script=\"Orya\" typeface=\"Kalinga\"/><a:font script=\"Mlym\" typeface=\"Kartika\"/><a:font script=\"Laoo\" typeface=\"DokChampa\"/><a:font script=\"Sinh\" typeface=\"Iskoola Pota\"/><a:font script=\"Mong\" typeface=\"Mongolian Baiti\"/><a:font script=\"Viet\" typeface=\"Arial\"/><a:font script=\"Uigh\" typeface=\"Microsoft Uighur\"/><a:font script=\"Geor\" typeface=\"Sylfaen\"/></a:minorFont></a:fontScheme><a:fmtScheme name=\"Office\"><a:fillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"50000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"35000\"><a:schemeClr val=\"phClr\"><a:tint val=\"37000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:tint val=\"15000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs></a:gsLst><a:lin ang=\"16200000\" scaled=\"1\"/></a:gradFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"100000\"/><a:shade val=\"100000\"/><a:satMod val=\"130000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:tint val=\"50000\"/><a:shade val=\"100000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs></a:gsLst><a:lin ang=\"16200000\" scaled=\"0\"/></a:gradFill></a:fillStyleLst><a:lnStyleLst><a:ln w=\"9525\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"><a:shade val=\"95000\"/><a:satMod val=\"105000\"/></a:schemeClr></a:solidFill><a:prstDash val=\"solid\"/></a:ln><a:ln w=\"25400\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln><a:ln w=\"38100\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"20000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"38000\"/></a:srgbClr></a:outerShdw></a:effectLst></a:effectStyle><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw></a:effectLst></a:effectStyle><a:effectStyle><a:effectLst><a:outerShdw blurRad=\"40000\" dist=\"23000\" dir=\"5400000\" rotWithShape=\"0\"><a:srgbClr val=\"000000\"><a:alpha val=\"35000\"/></a:srgbClr></a:outerShdw></a:effectLst><a:scene3d><a:camera prst=\"orthographicFront\"><a:rot lat=\"0\" lon=\"0\" rev=\"0\"/></a:camera><a:lightRig rig=\"threePt\" dir=\"t\"><a:rot lat=\"0\" lon=\"0\" rev=\"1200000\"/></a:lightRig></a:scene3d><a:sp3d><a:bevelT w=\"63500\" h=\"25400\"/></a:sp3d></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"40000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs><a:gs pos=\"40000\"><a:schemeClr val=\"phClr\"><a:tint val=\"45000\"/><a:shade val=\"99000\"/><a:satMod val=\"350000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"20000\"/><a:satMod val=\"255000\"/></a:schemeClr></a:gs></a:gsLst><a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"-80000\" r=\"50000\" b=\"180000\"/></a:path></a:gradFill><a:gradFill rotWithShape=\"1\"><a:gsLst><a:gs pos=\"0\"><a:schemeClr val=\"phClr\"><a:tint val=\"80000\"/><a:satMod val=\"300000\"/></a:schemeClr></a:gs><a:gs pos=\"100000\"><a:schemeClr val=\"phClr\"><a:shade val=\"30000\"/><a:satMod val=\"200000\"/></a:schemeClr></a:gs></a:gsLst><a:path path=\"circle\"><a:fillToRect l=\"50000\" t=\"50000\" r=\"50000\" b=\"50000\"/></a:path></a:gradFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults><a:spDef><a:spPr/><a:bodyPr/><a:lstStyle/><a:style><a:lnRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:lnRef><a:fillRef idx=\"3\"><a:schemeClr val=\"accent1\"/></a:fillRef><a:effectRef idx=\"2\"><a:schemeClr val=\"accent1\"/></a:effectRef><a:fontRef idx=\"minor\"><a:schemeClr val=\"lt1\"/></a:fontRef></a:style></a:spDef><a:lnDef><a:spPr/><a:bodyPr/><a:lstStyle/><a:style><a:lnRef idx=\"2\"><a:schemeClr val=\"accent1\"/></a:lnRef><a:fillRef idx=\"0\"><a:schemeClr val=\"accent1\"/></a:fillRef><a:effectRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:effectRef><a:fontRef idx=\"minor\"><a:schemeClr val=\"tx1\"/></a:fontRef></a:style></a:lnDef></a:objectDefaults><a:extraClrSchemeLst/></a:theme>";

  function escXml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]; });
  }
  function emuX(px) { return Math.round(px * EMU_W / PX_W); }
  function emuY(px) { return Math.round(px * EMU_H / PX_H); }

  function ensureJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    if (jszipPromise) return jszipPromise;
    jszipPromise = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = VENDOR_JSZIP; s.async = true;
      s.onload = function () { window.JSZip ? res(window.JSZip) : rej(new Error('JSZip 로드 실패')); };
      s.onerror = function () { jszipPromise = null; rej(new Error('JSZip 벤더 로드 실패')); };
      document.head.appendChild(s);
    });
    return jszipPromise;
  }

  function imgToPng(srcUrl) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || 1920, h = img.naturalHeight || 1330;
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          c.toBlob(function (blob) { blob ? res(blob) : rej(new Error('PNG 변환 실패')); }, 'image/png');
        } catch (e) { rej(e); }
      };
      img.onerror = function () { rej(new Error('슬라이드 이미지 로드 실패')); };
      img.src = srcUrl;
    });
  }

  function shapeXml(id, it) {
    var x = emuX(it.x), y = emuY(it.y), cx = emuX(it.w), cy = emuY(it.h);
    var sz = Math.max(100, Math.round(it.size * FONT_PX_TO_PT * 100));
    var rgb = String(it.color || '#111827').replace('#', '').toUpperCase();
    var bg = (it.bg && it.bg !== 'transparent') ? String(it.bg).replace('#', '').toUpperCase() : '';
    var isCover = it.type === 'cover';
    var fill = bg ? '<a:solidFill><a:srgbClr val="' + bg + '"/></a:solidFill>' : '<a:noFill/>';
    var lines = String(it.text == null ? '' : it.text).split(/\r?\n/);
    var paras = lines.map(function (ln) {
      var t = ln && ln.length ? escXml(ln) : ' ';
      return '<a:p><a:pPr algn="' + (isCover ? 'ctr' : 'l') + '"><a:lnSpc><a:spcPct val="118000"/></a:lnSpc></a:pPr>'
        + '<a:r><a:rPr lang="ko-KR" sz="' + sz + '" b="' + (it.bold ? '1' : '0') + '" i="0" dirty="0">'
        + '<a:solidFill><a:srgbClr val="' + rgb + '"/></a:solidFill>'
        + '<a:latin typeface="Pretendard"/><a:ea typeface="Pretendard"/><a:cs typeface="Pretendard"/></a:rPr>'
        + '<a:t>' + t + '</a:t></a:r></a:p>';
    }).join('');
    if (!paras) paras = '<a:p/>';
    return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="편집 텍스트 ' + id + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>'
      + '<p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>'
      + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + fill + '<a:ln><a:noFill/></a:ln></p:spPr>'
      + '<p:txBody><a:bodyPr wrap="square" lIns="' + emuX(10) + '" tIns="' + emuY(6) + '" rIns="' + emuX(10) + '" bIns="' + emuY(6) + '" anchor="' + (isCover ? 'ctr' : 't') + '"/>'
      + '<a:lstStyle/>' + paras + '</p:txBody></p:sp>';
  }

  function slideXml(n, items) {
    var sp = '<p:pic><p:nvPicPr><p:cNvPr id="2" name="슬라이드 ' + n + ' 배경"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'
      + '<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
      + '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + EMU_W + '" cy="' + EMU_H + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
    var id = 3;
    (items || []).forEach(function (it) { sp += shapeXml(id++, it); });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
      + '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
      + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
      + sp + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  }

  var MASTER_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
    + '<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
    + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>'
    + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
    + '<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr></a:lvl1pPr></p:titleStyle>'
    + '<p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:bodyStyle>'
    + '<p:otherStyle><a:defPPr><a:defRPr lang="ko-KR"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>';

  var LAYOUT_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">'
    + '<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
    + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>'
    + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

  var REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';

  function exportPptx() {
    if (editing) commitEdit();
    cleanEmpty();
    var nSlides = slides.length;
    if (!nSlides) { toast('슬라이드를 찾지 못했습니다.', 'err'); return Promise.resolve(false); }
    if (totalItems() === 0) { toast('편집 내용이 없습니다 — 먼저 ✏️ 편집으로 텍스트를 추가하세요.', 'info'); return Promise.resolve(false); }
    var origBtn = exportBtn ? exportBtn.innerHTML : '';
    if (exportBtn) { exportBtn.disabled = true; exportBtn.innerHTML = '⏳ 생성 중…'; }
    toast('수정본 PPTX를 만드는 중입니다…', 'info');

    var JSZipRef = null;
    return ensureJSZip().then(function (JSZipCtor) {
      JSZipRef = JSZipCtor;
      /* 각 슬라이드 이미지 webp → PNG */
      var jobs = slides.map(function (sl) {
        var img = sl.querySelector('img');
        var src = img ? (img.getAttribute('src') || '') : '';
        var abs = src ? new URL(src, location.href).href : '';
        return abs ? imgToPng(abs) : Promise.reject(new Error('슬라이드 ' + (sl.getAttribute('data-no') || '') + ' 이미지 없음'));
      });
      return Promise.all(jobs);
    }).then(function (pngBlobs) {
      var zip = new JSZipRef();
      var overrides = '';
      var presRels = '';
      var sldIds = '';
      /* [Content_Types].xml */
      overrides += '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
        + '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'
        + '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'
        + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
        + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
        + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>';
      presRels += '<Relationship Id="rId1" Type="' + REL_NS + '/slideMaster" Target="slideMasters/slideMaster1.xml"/>';
      zip.file('ppt/slideMasters/slideMaster1.xml', MASTER_XML);
      zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + PKG_REL_NS + '">'
        + '<Relationship Id="rId1" Type="' + REL_NS + '/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
        + '<Relationship Id="rId2" Type="' + REL_NS + '/theme" Target="../theme/theme1.xml"/></Relationships>');
      zip.file('ppt/slideLayouts/slideLayout1.xml', LAYOUT_XML);
      zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + PKG_REL_NS + '">'
        + '<Relationship Id="rId1" Type="' + REL_NS + '/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>');
      zip.file('ppt/theme/theme1.xml', THEME_XML);

      for (var i = 0; i < nSlides; i++) {
        var n = i + 1;
        var key = String(n);
        var items = state.items[key] || [];
        zip.file('ppt/slides/slide' + n + '.xml', slideXml(n, items));
        zip.file('ppt/slides/_rels/slide' + n + '.xml.rels',
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + PKG_REL_NS + '">'
          + '<Relationship Id="rId1" Type="' + REL_NS + '/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
          + '<Relationship Id="rId2" Type="' + REL_NS + '/image" Target="../media/slide' + n + '.png"/></Relationships>');
        zip.file('ppt/media/slide' + n + '.png', pngBlobs[i]);
        overrides += '<Override PartName="/ppt/slides/slide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>';
        presRels += '<Relationship Id="rId' + (n + 1) + '" Type="' + REL_NS + '/slide" Target="slides/slide' + n + '.xml"/>';
        sldIds += '<p:sldId id="' + (255 + n) + '" r:id="rId' + (n + 1) + '"/>';
      }
      zip.file('[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + '<Default Extension="png" ContentType="image/png"/>' + overrides + '</Types>');
      zip.file('_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + PKG_REL_NS + '">'
        + '<Relationship Id="rId1" Type="' + REL_NS + '/officeDocument" Target="ppt/presentation.xml"/>'
        + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
        + '<Relationship Id="rId3" Type="' + REL_NS + '/extended-properties" Target="docProps/app.xml"/></Relationships>');
      var title = (document.title || ('BRIEFING ' + DECK_ID)).replace(/[<>&"]/g, ' ');
      var nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      zip.file('docProps/core.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        + '<dc:title>' + escXml(title) + ' (수정본)</dc:title><dc:creator>SUVIOL BRIEFING EDITOR</dc:creator><cp:lastModifiedBy>SUVIOL BRIEFING EDITOR</cp:lastModifiedBy>'
        + '<dcterms:created xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + nowIso + '</dcterms:modified></cp:coreProperties>');
      zip.file('docProps/app.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
        + '<Application>SUVIOL E-ENGINE BRIEFING EDITOR</Application><PresentationFormat>A4 가로</PresentationFormat><Slides>' + nSlides + '</Slides></Properties>');
      zip.file('ppt/presentation.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        + '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
        + '<p:sldIdLst>' + sldIds + '</p:sldIdLst>'
        + '<p:sldSz cx="' + EMU_W + '" cy="' + EMU_H + '" type="A4"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
      zip.file('ppt/_rels/presentation.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + PKG_REL_NS + '">' + presRels + '</Relationships>');
      return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    }).then(function (blob) {
      var fname = exportFilename();
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fname; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 1500);
      if (exportBtn) { exportBtn.disabled = false; exportBtn.innerHTML = origBtn; }
      toast('📥 수정본 PPTX 저장 완료 — ' + fname, 'ok');
      window.__BGE_LAST_EXPORT = { name: fname, size: blob.size, at: Date.now() };
      return true;
    }).catch(function (err) {
      if (exportBtn) { exportBtn.disabled = false; exportBtn.innerHTML = origBtn; }
      toast('PPTX 생성 실패 — ' + ((err && err.message) || err || '알 수 없는 오류'), 'err');
      return false;
    });
  }
  function exportFilename() {
    try {
      var ref = $('btnPptx') || (document.getElementById('topbar') ? document.getElementById('topbar').querySelector('a[download][href$=".pptx"]') : null);
      var href = ref ? (ref.getAttribute('href') || '') : '';
      var base = decodeURIComponent(href.split('/').pop().split('?')[0]).replace(/\.pptx$/i, '');
      if (base) return base + '_수정본.pptx';
    } catch (e) {}
    return 'BRIEFING_' + DECK_ID + '_수정본.pptx';
  }

  /* ── 초기화 ───────────────────────────────────────────────────── */
  function boot() {
    stage = $('stage');
    if (!stage) return;
    slides = Array.prototype.slice.call(stage.querySelectorAll('.slide'));
    if (!slides.length) return;
    injectCss();

    showLocal();
    try { dirty = localStorage.getItem(LS_DIRTY) === '1'; } catch (e) { dirty = false; }

    layer = document.createElement('div');
    layer.id = 'bge-layer';
    layer.className = 'bge-layer';
    layer.tabIndex = -1;
    layer.setAttribute('aria-hidden', 'true');
    stage.appendChild(layer);

    layer.addEventListener('pointerdown', function (e) {
      if (!editMode) return;
      if (e.target !== layer) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var hadSel = !!(editing || selectedId);
      if (editing) commitEdit();
      if (selectedId) select(null);
      try { layer.focus({ preventScroll: true }); } catch (err) {}
      if (!hadSel) beginBlankTap(e, false);   /* 선택·입력 중이던 경우는 해제만 — 새 박스 없음 */
    });

    injectTopButtons();
    buildToolbar();
    positionToolbar();
    render();

    window.addEventListener('resize', function () { syncScale(); positionToolbar(); paintZoomOverlay(); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { syncScale(); positionToolbar(); paintZoomOverlay(); }, 200); });
    document.addEventListener('scroll', function () { paintZoomOverlay(); }, true);

    /* 슬라이드 이동 감지 (.slide.active 클래스 변경) */
    try {
      var mo = new MutationObserver(function () {
        var idx = activeIdx();
        if (idx !== renderedIdx) {
          if (editing) commitEdit();
          selectedId = null;
          render();
        }
        paintZoomOverlay();
      });
      mo.observe(stage, { subtree: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    /* 확대 창 열림/닫힘·100% 전환 감지 */
    try {
      var zv = $('zoom');
      if (zv && window.MutationObserver) {
        new MutationObserver(function () { setTimeout(paintZoomOverlay, 30); }).observe(zv, { attributes: true, attributeFilter: ['class'] });
      }
    } catch (e) {}

    /* 키보드: 편집 중이 아닐 때 선택 박스 삭제·해제 */
    window.addEventListener('keydown', function (e) {
      if (!editMode) return;
      var t = e.target;
      if (t && t.closest && t.closest('.bge-txt[contenteditable="true"]')) return; /* contenteditable 자체 처리 */
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (editing) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault(); e.stopImmediatePropagation();
        deleteSelected();
        return;
      }
      if (e.key === 'Escape' && selectedId) {
        e.preventDefault(); e.stopImmediatePropagation();
        select(null);
      }
    }, true);

    connectCloud();
  }

  /* 테스트·디버그용 핸들 */
  window.__BRIEFING_EDITOR = {
    version: '1.1', deckId: DECK_ID, cloudKey: cloudKey,
    get state() { return state; },
    get dirty() { return dirty; },
    get editMode() { return editMode; },
    cloud: cloud,
    setEditMode: setEditMode,
    addText: function () { return addBox('text'); },
    addCover: function () { return addBox('cover'); },
    clickCreate: createCoverAt,
    saveNow: saveNow,
    exportPptx: exportPptx,
    pullCloud: pullCloud,
    activeIdx: activeIdx
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
