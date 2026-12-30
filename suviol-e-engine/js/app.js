/* ============================================================
   SUVIOL E-SUPERVISION (SUVIOL E-ENGINE > SUVIOL E-SUPERVISION) — app.js
   상태 관리 · 화면 렌더링 · 이벤트 연결
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE;
  if (!SE) { console.error('SE 모듈이 로드되지 않았습니다.'); return; }

  var KEYS = {
    settings: 'suviol_e.settings.v1',
    index: 'suviol_e.uploadIndex.v1',
    rules: 'suviol_e.mappingRules.v1',
    dsPrefix: 'suviol_e.ds.',
    sessionKey: 'suviol_e.geminiKey.session'
  };
  var e = SE.esc;
  var f = SE.fmt, fi = SE.fmtInt;

  /* ---------- 모듈 정의 ---------- */
  var ICONS = {
    upload: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg>',
    mapping: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><path d="M10 7.5h4"/><path d="M6.5 11v4a2 2 0 002 2H12"/><path d="M17.5 11v4a2 2 0 01-2 2H12"/><circle cx="12" cy="17" r="1.4"/></svg>',
    analytics: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></svg>',
    dashboard: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 11l2.5-2.5 2 2L15 7"/></svg>',
    ai: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3l1.7 4.3L17 9l-4.3 1.7L11 15l-1.7-4.3L5 9l4.3-1.7z"/><path d="M18.5 14l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/><path d="M5.5 16l.6 1.4 1.4.6-1.4.6L5.5 20l-.6-1.4L3.5 18l1.4-.6z"/></svg>',
    report: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7M9 8h3"/></svg>'
  };
  var MODULES = [
    { id: 'upload', no: '01', label: 'EXCEL UPLOAD', short: '업로드', sub: '업로드·이력', icon: ICONS.upload },
    { id: 'mapping', no: '02', label: 'SMART MAPPING', short: '매핑', sub: '열 자동 인식', icon: ICONS.mapping },
    { id: 'analytics', no: '03', label: 'DATA ANALYTICS', short: '분석', sub: '통계·집계·이상', icon: ICONS.analytics },
    { id: 'dashboard', no: '04', label: 'ENVIRONMENT DASHBOARD', short: '대시보드', sub: '3D 관제·7대 분야', icon: ICONS.dashboard },
    { id: 'ai', no: '05', label: 'AI ANALYSIS', short: 'AI 분석', sub: '의견·보고서 초안', icon: ICONS.ai },
    { id: 'report', no: '06', label: 'REPORT GENERATOR', short: '보고서', sub: '보고서·엑셀·PDF', icon: ICONS.report }
  ];

  function defaultSettings() {
    return {
      site: 'E', period: '12m', projectName: '마곡 통합환경 분석 프로젝트',
      quality: 'high', autoRotate: true, siteData: {},
      geminiModel: 'gemini-3.1-flash-lite', domainTab: 'wastewater',
      reportType: 'monthly', reportMonth: '',
      includeKpi: true, includeTrend: true, includeMonthly: true, includeAnomaly: true, includeAi: true
    };
  }

  var S = {
    settings: defaultSettings(),
    uploadIndex: [], rules: [], uploads: {},
    currentUploadId: null, previewOpen: {},
    analysis: null, comparison: [], status: null, facilityState: null, dataset: null,
    aiRule: null, aiGemini: null, aiStatus: { type: '', text: '' },
    geminiBusy: false, geminiKeySession: '',
    report: null, analyticsTab: 'monthly', module: 'dashboard',
    facility: null, facProfile: '', initError: null, facSel: ''
  };

  /* ============================================================
     저장소
     ============================================================ */
  function loadSettings() {
    var saved = SE.store.get(KEYS.settings, null);
    S.settings = Object.assign(defaultSettings(), saved || {});
    if (!S.settings.siteData || typeof S.settings.siteData !== 'object') S.settings.siteData = {};
    /* 2026-12-30: 중복 현장 A(마곡 DP2) 제거 → 저장된 A 선택·업로드 적용을 E(마곡사업소 DP2파트)로 자동 승계 */
    var mig = false;
    if (S.settings.site === 'A') { S.settings.site = 'E'; mig = true; }
    if (S.settings.siteData['A']) {
      if (!S.settings.siteData['E']) S.settings.siteData['E'] = S.settings.siteData['A'];
      delete S.settings.siteData['A']; mig = true;
    }
    if (!SE.SITE_MAP[S.settings.site]) { S.settings.site = 'E'; mig = true; }
    if (!SE.PERIODS.some(function (p) { return p.key === S.settings.period; })) S.settings.period = '12m';
    if (mig) saveSettings();
  }
  function saveSettings() { SE.store.set(KEYS.settings, S.settings); }
  function loadRules() { S.rules = SE.store.get(KEYS.rules, []); if (!Array.isArray(S.rules)) S.rules = []; S.rules.forEach(function (r) { if (r && r.siteId === 'A') r.siteId = 'E'; }); }
  function saveRules() { SE.store.set(KEYS.rules, S.rules); }
  function loadIndex() { S.uploadIndex = SE.store.get(KEYS.index, []); if (!Array.isArray(S.uploadIndex)) S.uploadIndex = []; S.uploadIndex.forEach(function (entry) { if (entry && entry.siteId === 'A') entry.siteId = 'E'; }); }
  function saveIndex() { SE.store.set(KEYS.index, S.uploadIndex); }

  async function saveUpload(item) {
    var ok = false;
    try { ok = await SE.idb.put('datasets', item); } catch (err) { ok = false; }
    if (ok) { item.storage = 'idb'; return 'idb'; }
    try {
      var saved = SE.store.set(KEYS.dsPrefix + item.id, item);
      if (saved) { item.storage = 'local'; return 'local'; }
    } catch (err2) { /* ignore */ }
    item.storage = 'memory';
    return 'memory';
  }
  async function deleteUploadStorage(id) {
    try { await SE.idb.del('datasets', id); } catch (err) {}
    SE.store.remove(KEYS.dsPrefix + id);
  }
  async function loadUploads() {
    var items = [];
    try { items = await SE.idb.getAll('datasets'); } catch (err) { items = []; }
    (items || []).forEach(function (it) { if (it && it.id) S.uploads[it.id] = it; });
    S.uploadIndex.forEach(function (entry) {
      if (S.uploads[entry.id]) return;
      var it = SE.store.get(KEYS.dsPrefix + entry.id, null);
      if (it && it.id) S.uploads[it.id] = it;
    });
    S.uploadIndex = S.uploadIndex.filter(function (entry) { return !!S.uploads[entry.id]; });
    Object.keys(S.uploads).forEach(function (uid) { var it = S.uploads[uid]; if (it && it.siteId === 'A') it.siteId = 'E'; });
    Object.keys(S.settings.siteData || {}).forEach(function (sid) {
      var ref = S.settings.siteData[sid];
      if (!ref || !S.uploads[ref.uploadId]) delete S.settings.siteData[sid];
    });
    saveIndex();
  }

  /* ============================================================
     데이터 파이프라인
     ============================================================ */
  function getSiteDataset(siteId) {
    var ov = S.settings.siteData[siteId];
    if (ov && ov.uploadId && S.uploads[ov.uploadId]) {
      var item = S.uploads[ov.uploadId];
      var built = SE.Mapping.buildRecords(item.headers, item.rows, item.mapping);
      return {
        records: built.records, issues: built.issues,
        source: { type: 'upload', name: item.fileName + ' · ' + item.sheetName, uploadId: item.id }
      };
    }
    if (SE.DP2 && SE.DP2.isRealSite(siteId)) {
      return { records: SE.DP2.records(), issues: null, source: { type: 'real', name: SE.DP2.meta.sourceShort } };
    }
    return { records: SE.genVirtualRecords(siteId), issues: null, source: { type: 'virtual', name: '가상 시연 데이터' } };
  }

  function computeComparison() {
    var datasets = {}, anchor = null;
    SE.SITES.forEach(function (site) {
      var ds = getSiteDataset(site.id);
      datasets[site.id] = ds;
      if (ds.records.length) {
        var last = ds.records[ds.records.length - 1].date;
        if (!anchor || last > anchor) anchor = last;
      }
    });
    if (!anchor) return [];
    return SE.SITES.map(function (site) {
      var ds = datasets[site.id];
      var A = SE.Analytics.compute(ds.records, site, { period: S.settings.period, anchor: anchor, source: ds.source, issues: ds.issues });
      return { site: site, analysis: A };
    });
  }

  function recompute() {
    var siteId = S.settings.site;
    var site = SE.SITE_MAP[siteId] || SE.SITES[0];
    var ds = getSiteDataset(site.id);
    S.dataset = ds;
    S.analysis = SE.Analytics.compute(ds.records, site, { period: S.settings.period, source: ds.source, issues: ds.issues });
    S.status = SE.Analytics.assessStatus(S.analysis);
    if (site.real && SE.DP2) {
      var bs = S.status;
      S.status = {
        status: 'caution',
        reasons: [
          'IWAP 경고 이상 1건 — 계측기/통신 이상 (' + SE.DP2.meta.iwapSnapshot + ' 기준)',
          'IWAP 주의 시나리오 2건 — 추세 확인 필요',
          '방류 TOC·COD는 자가측정 실측(' + SE.DP2.meta.wqLast + ') 기준 — 실시간 태그 미수신'
        ],
        recentAnomalies: bs.recentAnomalies || [], recentCount: (bs.recentAnomalies || []).length,
        recentDanger: 0, recentGroups: bs.recentGroups || [], latest: bs.latest
      };
      S.facilityState = SE.DP2.facilityState(S.analysis, S.status);
    } else {
      S.facilityState = SE.Analytics.facilityState(S.analysis, S.status);
    }
    S.comparison = computeComparison();
    if (!S.settings.reportMonth || S.analysis.monthKeys.indexOf(S.settings.reportMonth) < 0) {
      S.settings.reportMonth = S.analysis.curMonthKey || '';
    }
    S.aiRule = SE.AI.generateRule(S.analysis, S.status);
    S.aiGemini = null;
    S.aiStatus = { type: '', text: '' };
    S.report = null;
  }

  /* ============================================================
     공통 UI 유틸
     ============================================================ */
  function toast(msg, kind) {
    var w = document.getElementById('toastWrap');
    if (!w) return;
    var d = document.createElement('div');
    d.className = 'toast ' + (kind || 'ok');
    d.textContent = msg;
    w.appendChild(d);
    setTimeout(function () { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; setTimeout(function () { d.remove(); }, 340); }, 3800);
  }

  function showModal(opts) {
    document.getElementById('modalTitle').textContent = opts.title || '';
    document.getElementById('modalBody').innerHTML = opts.body || '';
    var foot = document.getElementById('modalFoot');
    foot.innerHTML = '';
    (opts.buttons || []).forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.label;
      if (b.testid) btn.setAttribute('data-testid', b.testid);
      btn.addEventListener('click', function () {
        var keep = b.onClick ? b.onClick() : undefined;
        if (keep !== true) closeModal();
      });
      foot.appendChild(btn);
    });
    document.getElementById('modalWrap').hidden = false;
    if (opts.onShow) opts.onShow();
    seHistSync();
  }
  function closeModalRaw() { document.getElementById('modalWrap').hidden = true; }
  function closeModal(consume) {
    var mw = document.getElementById('modalWrap');
    if (!mw || mw.hidden) return;
    if (consume !== false && seHistConsume('modal')) return;
    closeModalRaw();
    seHistSync();
  }

  function deltaChip(delta, goodUp) {
    if (delta === null || delta === undefined || isNaN(delta)) return '<span class="kpi-delta flat">전월비 —</span>';
    if (Math.abs(delta) < 0.05) return '<span class="kpi-delta flat">전월비 0.0%</span>';
    var up = delta > 0;
    var good = goodUp ? up : !up;
    var cls = good ? 'good' : 'bad';
    return '<span class="kpi-delta ' + cls + '">' + (up ? '▲' : '▼') + ' ' + (up ? '+' : '') + delta.toFixed(1) + '%</span>';
  }

  function runCountUps(root) {
    var els = root.querySelectorAll('[data-count]');
    els.forEach(function (el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
      if (!isFinite(target)) { el.textContent = '—'; return; }
      var t0 = performance.now(), dur = 620;
      function tick(now) {
        var p = Math.min(1, (now - t0) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = SE.fmt(target * eased, dec);
        if (p < 1) global.requestAnimationFrame(tick);
        else el.textContent = SE.fmt(target, dec);
      }
      global.requestAnimationFrame(tick);
    });
  }

  function fieldLabel(id) { var fd = SE.FIELD_MAP[id]; return fd ? fd.label : id; }
  function fieldUnit(id) { var fd = SE.FIELD_MAP[id]; return fd ? fd.unit : ''; }
  function fieldDec(id) { var fd = SE.FIELD_MAP[id]; return fd ? fd.dec : 1; }

  function fieldOptionsHtml(selected) {
    var out = '<option value="">— 무시 (매핑 안 함) —</option>';
    var groups = [{ id: 'key', label: '키(날짜)' }].concat(SE.GROUPS);
    groups.forEach(function (g) {
      var list = SE.FIELDS.filter(function (x) { return x.group === g.id; });
      if (!list.length) return;
      out += '<optgroup label="' + e(g.label) + '">';
      list.forEach(function (fd) {
        out += '<option value="' + fd.id + '"' + (fd.id === selected ? ' selected' : '') + '>' + e(fd.label) + (fd.unit ? ' (' + e(fd.unit) + ')' : '') + '</option>';
      });
      out += '</optgroup>';
    });
    return out;
  }

  /* ============================================================
     헤더 · 내비게이션
     ============================================================ */
  function applyLogoSlots() {
    var tpl = document.getElementById('tpl-suviol-logo');
    if (!tpl) return;
    document.querySelectorAll('.logo-slot').forEach(function (slot) {
      if (!slot.innerHTML.trim()) slot.innerHTML = '<img class="suviol-sym" src="./assets/suviol_symbol.png" alt="" aria-hidden="true">' + tpl.innerHTML;
    });
  }

  function renderHeader() {
    var pn = document.getElementById('projectNameBtn');
    if (pn) { pn.textContent = S.settings.projectName; pn.title = '프로젝트명 변경: ' + S.settings.projectName; }
    var ss = document.getElementById('siteSelect');
    if (ss) {
      ss.innerHTML = SE.SITES.map(function (site) {
        var ov = S.settings.siteData[site.id];
        var applied = ov && S.uploads[ov.uploadId] ? ' · 업로드' : '';
        return '<option value="' + site.id + '">' + e(site.name) + ' · ' + e(site.type) + (site.demo ? ' · 데모' : '') + applied + '</option>';
      }).join('');
      ss.value = S.settings.site;
    }
    var ps = document.getElementById('periodSelect');
    if (ps) {
      ps.innerHTML = SE.PERIODS.map(function (p) { return '<option value="' + p.key + '">' + e(p.label) + '</option>'; }).join('');
      ps.value = S.settings.period;
    }
    renderUserMenu();
  }

  function renderUserMenu() {
    var el = document.getElementById('userMenu');
    if (!el) return;
    el.innerHTML =
      '<div class="um-head"><b>환경관리자</b><small>SUVIOL E-ENGINE › E-SUPERVISION 시연 환경 · 로컬 실행</small></div>' +
      '<button type="button" class="um-item" data-um="project">프로젝트명 변경 <span class="um-val">' + e(S.settings.projectName.length > 12 ? S.settings.projectName.slice(0, 12) + '…' : S.settings.projectName) + '</span></button>' +
      '<button type="button" class="um-item" data-um="quality">3D 렌더링 품질 <span class="um-val">' + (S.settings.quality === 'low' ? '저사양' : '고품질') + '</span></button>' +
      '<button type="button" class="um-item" data-um="autorotate">3D 자동 회전 <span class="um-val">' + (S.settings.autoRotate ? '켜짐' : '꺼짐') + '</span></button>' +
      '<button type="button" class="um-item" data-um="help">앱 정보 · 데이터 고지 <span class="um-val">v1.0.1</span></button>' +
      '<div class="um-sep"></div>' +
      '<button type="button" class="um-item danger" data-um="reset">저장 데이터 초기화</button>';
  }

  function renderNav() {
    var side = document.getElementById('sidenav');
    if (side) {
      side.innerHTML = '<div class="nav-group-lbl">MODULES</div>' + MODULES.map(function (m) {
        return '<button type="button" class="nav-item' + (S.module === m.id ? ' is-active' : '') + '" data-module="' + m.id + '" title="' + e(m.label) + '">' +
          m.icon + '<span class="nav-txt"><b>' + e(m.short) + '</b><small>MODULE ' + m.no + ' · ' + e(m.sub) + '</small></span></button>';
      }).join('') +
        '<div class="nav-note"><b>실데이터 매핑 · 마곡사업소 DP2파트</b><br><b>마곡사업소 DP2파트</b>는 E-ENGINE DP2 6대 분야(대기·폐수·UT·가스·화학물질·폐기물)·안전밸브 18개소·LOTO 함 6개소·설비/점검/도면 현황과 IWAP·IRP·E-ENGINE DP2 실측 요약(7,744값·자가측정 282건·위험성평가 2,663건·대기 5기·UT·가스·화학)을 연계한 현장입니다. B~D 사업장은 <b>전국 통합 관제 데모(가상)</b>입니다. 엑셀을 업로드하면 현장별로 적용해 분석할 수 있습니다.</div>';
    }
    var bottom = document.getElementById('bottomnav');
    if (bottom) {
      bottom.innerHTML = MODULES.map(function (m) {
        return '<button type="button" class="bn-item' + (S.module === m.id ? ' is-active' : '') + '" data-module="' + m.id + '">' + m.icon.replace('nav-ico', 'bn-ico') + '<span>' + e(m.short) + '</span></button>';
      }).join('');
    }
  }

  /* ============================================================
     뒤로가기 히스토리 — 브라우저/안드로이드 back 을 모듈·탭·모달 단계별 복귀로 연결
     · 모듈 전환은 직전 모듈로 1단계씩 복귀 (같은 상태 중복 push 방지)
     · 7대 분야 탭·분석 하위 탭 = 1단계, 모달이 열려 있으면 back 1회 = 그것만 닫기
     · 최초 진입(base)까지 돌아온 뒤의 back 은 브라우저 기본 이동(../ 포털 등)
     ============================================================ */
  var SE_HIST = { ready: false, silent: false, t: null };
  function seHistSnap() {
    var mw = document.getElementById('modalWrap');
    return { se: 1, mod: S.module, modal: (mw && !mw.hidden) ? 1 : 0,
      dom: S.settings.domainTab || '', an: S.analyticsTab || '' };
  }
  function seHistEq(a, b) {
    return !!(a && b && a.se === 1 && b.se === 1 && a.mod === b.mod && a.modal === b.modal && a.dom === b.dom && a.an === b.an);
  }
  function seHistDo() {
    if (SE_HIST.silent) return false;
    try {
      var s = seHistSnap();
      if (!SE_HIST.ready) { history.replaceState(s, ''); SE_HIST.ready = true; return false; }
      if (seHistEq(history.state, s)) return false;
      history.pushState(s, '');
      return true;
    } catch (e) { return false; }
  }
  function seHistSync() {
    if (SE_HIST.silent) return false;
    try {
      if (!SE_HIST.ready) return seHistDo();
      var s = seHistSnap();
      if (seHistEq(history.state, s)) { if (SE_HIST.t) { clearTimeout(SE_HIST.t); SE_HIST.t = null; } return false; }
      if (SE_HIST.t) clearTimeout(SE_HIST.t);
      SE_HIST.t = setTimeout(function () { SE_HIST.t = null; seHistDo(); }, 0);
      return true;
    } catch (e) { return false; }
  }
  function seHistConsume(key) {
    if (SE_HIST.silent) return false;
    try {
      var st = history.state;
      if (!st || st.se !== 1 || !st[key]) return false;
      if (SE_HIST.t) { clearTimeout(SE_HIST.t); SE_HIST.t = null; }
      history.back(); return true;
    } catch (e) { return false; }
  }
  function seHistApply(st) {
    if (!st || st.se !== 1) return;
    SE_HIST.silent = true;
    try {
      var mw = document.getElementById('modalWrap');
      if (!st.modal && mw && !mw.hidden) closeModalRaw();
      if (st.dom && S.settings.domainTab !== st.dom) { S.settings.domainTab = st.dom; saveSettings(); if (S.analysis) renderDomain(); }
      if (st.an && S.analyticsTab !== st.an) { S.analyticsTab = st.an; renderAnalytics(); }
      if (st.mod && S.module !== st.mod) setModule(st.mod, true);
    } finally { SE_HIST.silent = false; }
  }
  window.addEventListener('popstate', function (ev) { var st = ev.state; if (!st || st.se !== 1) return; seHistApply(st); });

  function setModule(id, silent) {
    if (!MODULES.some(function (m) { return m.id === id; })) id = 'dashboard';
    S.module = id;
    document.querySelectorAll('.module').forEach(function (sec) { sec.hidden = sec.getAttribute('data-module') !== id; });
    document.querySelectorAll('.nav-item, .bn-item').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-module') === id); });
    if (id === 'report' && !S.report) generateReport(S.settings.reportType || 'monthly', true);
    if (id === 'dashboard') updateFacilityView();
    if (!silent) { try { global.scrollTo(0, 0); } catch (err) {} }
    seHistSync();
  }

  /* ============================================================
     3D 시설
     ============================================================ */
  function facilityProfile(site) {
    return (site && site.real && SE.MAGOK && SE.MagokFacilityView) ? 'magok' : 'generic';
  }

  function renderFacPresets() {
    var box = document.getElementById('facPresets');
    if (!box || !S.facility || !S.facility.getPresets) return;
    var list = S.facility.getPresets() || [];
    if (!list.length) return;
    box.innerHTML = list.map(function (p) {
      return '<button type="button" class="tool-btn" data-fac-preset="' + e(p.id) + '" data-testid="fac-preset-' + e(p.id) + '" aria-pressed="false">' + e(p.label) + '</button>';
    }).join('');
    box.setAttribute('aria-label', S.facProfile === 'magok'
      ? '3D 구역 프리셋 (전체·W1동·SLC동·폐수·WWT·가스·LN2·대기방지·UT)'
      : '3D 카메라 시점 프리셋 (개요·유입·반응·침전·방류·약품)');
  }

  function initFacility(force) {
    var mount = document.getElementById('facilityMount');
    if (!mount || !SE.FacilityView) return;
    var profile = facilityProfile(S.analysis && S.analysis.site);
    if (S.facility && S.facProfile === profile && !force) { S.facility.update(S.facilityState); return; }
    if (S.facility && S.facility.dispose) { try { S.facility.dispose(); } catch (eDis) {} }
    S.facility = null; S.facSel = '';
    var Ctor = (profile === 'magok') ? SE.MagokFacilityView : SE.FacilityView;
    try {
      S.facility = Ctor(mount, {
        quality: S.settings.quality,
        autoRotate: S.settings.autoRotate,
        siteId: S.analysis && S.analysis.site ? S.analysis.site.id : 'E',
        onModeChange: function () { updateFacilityChrome(); },
        onSelect: function (uid, info) {
          S.facSel = uid;
          renderFacilityInspector();
          try { if (window.SuviolAudio) SuviolAudio.play('confirm'); } catch (eA) {}
        },
        onPresetChange: function (name) { syncFacPreset(name); }
      });
      S.facProfile = profile;
      S.facility.update(S.facilityState);
      renderFacPresets();
      syncFacPreset(S.facility.getPreset ? S.facility.getPreset() : 'overview');
      renderFacilityInspector();
      updateFacilityChrome();
    } catch (err) {
      console.warn('[SUVIOL E-ENGINE] 시설 뷰 초기화 오류:', err);
      S.facility = null; S.facProfile = '';
    }
  }

  function syncFacPreset(name) {
    document.querySelectorAll('[data-fac-preset]').forEach(function (b) {
      var on = b.getAttribute('data-fac-preset') === name;
      b.classList.toggle('is-preset', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderFacilityInspector() {
    var el = document.getElementById('facInspector'); if (!el) return;
    var uid = S.facSel || '';
    if (!uid || !S.facilityState) { el.classList.remove('is-on'); el.innerHTML = ''; try { var sc0 = el.closest('.cc-intel-scroll'); if (sc0) sc0.scrollTop = 0; } catch (eS0) {} return; }
    /* 마곡 3D(A·E) — E-ENGINE DP2 · IWAP 최신 스냅샷 인스펙터 */
    if (S.facility && typeof S.facility.getInspectorHtml === 'function') {
      var mh = S.facility.getInspectorHtml(uid);
      if (mh) { el.innerHTML = mh; el.classList.add('is-on'); try { ccRevealInspector(el); } catch (eR) {} return; }
    }
    var info = {
      inlet: { name: '유입조', sub: 'INLET' }, bio: { name: '생물반응조', sub: 'BIOREACTOR' },
      clarifier: { name: '침전조', sub: 'CLARIFIER' }, out: { name: '방류조', sub: 'DISCHARGE' },
      pac: { name: 'PAC 약품탱크', sub: '응집제' }, naoh: { name: 'NaOH 약품탱크', sub: '가성소다' },
      polymer: { name: '고분자 약품탱크', sub: 'POLYMER' }, pump1: { name: '유입 이송펌프', sub: 'PUMP 1' }, pump2: { name: '반응조 이송펌프', sub: 'PUMP 2' }
    }[uid] || { name: uid, sub: '' };
    var fs = S.facilityState, st = S.status || { status: 'normal', label: '정상' };
    var lv = (fs.levels || {})[uid], ch = (fs.chemLevels || {})[uid];
    var valTxt = '—', valLabel = '수위';
    if (lv !== undefined) { valTxt = Math.round((lv || 0) * 100) + ' %'; valLabel = '수위(상대)'; }
    else if (ch !== undefined) { valTxt = Math.round((ch || 0) * 100) + ' %'; valLabel = '약품 잔량(상대)'; }
    else if (uid === 'pump1' || uid === 'pump2') { valTxt = (fs.flowSpeed != null ? fs.flowSpeed : 1) + ' ×'; valLabel = '유량 계수'; }
    var A = S.analysis || {};
    var snapAt = (SE.DP2 && SE.DP2.meta && SE.DP2.meta.iwapSnapshot) || (A.lastDate || '—');
    var srcTxt = (A.site && A.site.real) ? '실데이터 매핑(IWAP·IRP·E-ENGINE DP2)' : (A.source ? (A.source.type === 'upload' ? '업로드 데이터' : '전국 통합 관제 데모(가상)') : '—');
    var cls = st.status === 'danger' ? 'is-danger' : st.status === 'caution' ? 'is-caution' : 'is-normal';
    var col = st.status === 'danger' ? '#F05260' : st.status === 'caution' ? '#F4B74B' : '#23C99A';
    el.innerHTML = '<div class="fi-h"><b data-testid="fi-name">' + e(info.name) + '</b><span class="fi-sub">' + e(info.sub) + ' · 설비 핫스팟</span>'
      + '<span class="hud-chip is-status ' + cls + '" data-testid="fi-status" style="color:' + col + '">● ' + e(st.label || '정상') + '</span>'
      + '<button type="button" class="tool-btn fi-close" data-fi-close="1" data-testid="fi-close">✕ 닫기</button></div>'
      + '<div class="fi-grid">'
      + '<div class="fi-cell"><b data-testid="fi-value">' + e(valTxt) + '</b><span>' + e(valLabel) + ' (현재값)</span></div>'
      + '<div class="fi-cell"><b>' + e(snapAt) + '</b><span>마지막 수신(스냅샷)</span></div>'
      + '<div class="fi-cell"><b>스냅샷</b><span>데이터 신뢰도 · 실시간 아님</span></div>'
      + '<div class="fi-cell"><b>' + e((fs.levels && fs.levels[uid] !== undefined) ? '수위 연동' : '상태 색상 연동') + '</b><span>3D 상태 연동</span></div>'
      + '</div>'
      + '<div class="fi-basis">근거: ' + e(srcTxt) + ' · ' + e(A.range ? A.range.label : '—') + ' · 현재값=최신 스냅샷, 누적·추이는 대시보드 기간 분석 참고 · Advisory Only</div>';
    el.classList.add('is-on');
    try { ccRevealInspector(el); } catch (eR2) {}
  }

  function updateFacilityChrome() {
    if (!S.facility) return;
    var mode = S.facility.getMode();
    var badge = document.getElementById('facModeBadge');
    if (badge) {
      badge.textContent = mode === '3d' ? '3D · Three.js' : '2D 대체 화면';
      badge.classList.toggle('is-2d', mode !== '3d');
    }
    var tbtn = document.getElementById('facToggle2D');
    if (tbtn) tbtn.textContent = mode === '3d' ? '2D 보기' : '3D 보기';
    var qbtn = document.getElementById('facQuality');
    if (qbtn) { qbtn.textContent = S.settings.quality === 'low' ? '고품질 전환' : '저사양'; qbtn.classList.toggle('is-on', S.settings.quality === 'low'); }
    var abtn = document.getElementById('facAutoRotate');
    if (abtn) {
      abtn.classList.toggle('is-on', !!S.settings.autoRotate);
      abtn.setAttribute('aria-pressed', S.settings.autoRotate ? 'true' : 'false');
      abtn.title = S.settings.autoRotate ? '3D 자동 회전 켜짐 — 누르면 끔' : '3D 자동 회전 꺼짐 — 누르면 켬';
    }
    if (tbtn) tbtn.setAttribute('aria-pressed', mode === '3d' ? 'false' : 'true');
    if (qbtn) qbtn.setAttribute('aria-pressed', S.settings.quality === 'low' ? 'true' : 'false');
  }

  function renderFacilityHud() {
    var hud = document.getElementById('facHud');
    if (!hud || !S.analysis || !S.facilityState) return;
    var st = S.status, fs = S.facilityState, A = S.analysis;
    var cls = st.status === 'danger' ? 'is-danger' : st.status === 'caution' ? 'is-caution' : 'is-normal';
    if (A.site.real && SE.DP2) {
      var wD = SE.DP2.water, lD = SE.DP2.iwap.latest;
      var mag = SE.Magok3D ? SE.Magok3D.summary() : { psv: 18, loto: 6, base: 37, ext: 74 };
      hud.innerHTML =
        '<button type="button" class="hud-chip is-status is-click ' + cls + '" data-hud-act="status" title="눌러서 사업장 상태 상세 보기">● ' + SE.STATUS[st.status].label + '</button>' +
        '<button type="button" class="hud-chip is-click" data-hud-act="source" title="눌러서 데이터 출처·기준일 안내"><b>' + e(A.site.name) + '</b> 실측 매핑</button>' +
        '<button type="button" class="hud-chip hud-opt is-click" data-hud-act="iwap" title="눌러서 IWAP 최신 스냅샷 상세 보기">기준일 <b>' + e(SE.DP2.meta.iwapSnapshot.slice(0, 10)) + '</b> · 유입 <b>' + f(lD['FT-1101'], 1) + '</b> m³/h · 방류 pH <b>' + f(lD['AT-1402'], 2) + '</b> · TOC <b>' + f(wD.items[2].v, 1) + '</b> 자가측정</button>' +
        '<button type="button" class="hud-chip is-click" data-hud-act="summary" data-testid="fac-hud-sum" title="눌러서 안전밸브·LOTO·설비 상세 보기 — 최신 E-ENGINE DP2 · IWAP 현장 확정">안전밸브 <b>' + mag.psv + '</b> · LOTO <b>' + mag.loto + '</b> · 설비 <b>' + mag.base + '+' + mag.ext + '</b>대</button>' +
        '<button type="button" class="hud-chip hud-opt is-click" data-hud-act="legend" data-testid="fac-ring-legend" title="눌러서 상태 링·도식 안내 보기"><b>상태 링</b> ● 정상 · ● 주의 · ● 미점검 · 현재값=스냅샷 · 도식(비실측)</button>';
      var subD = document.getElementById('facSiteSub');
      if (subD) subD.textContent = '마곡사업소 DP2파트 · E-ENGINE DP2 연계 3D 도식 · 6대 분야 · 안전밸브 18 · LOTO 6 · W1동 7층·KP 26·UT 인입 158 · IWAP ' + SE.DP2.meta.iwapSnapshot + ' 기준';
      return;
    }
    hud.innerHTML =
      '<button type="button" class="hud-chip is-status is-click ' + cls + '" data-hud-act="status" title="눌러서 사업장 상태 상세 보기">● ' + SE.STATUS[st.status].label + '</button>' +
      '<button type="button" class="hud-chip is-click" data-hud-act="source" title="눌러서 데이터 출처 안내"><b>' + e(A.site.name) + '</b> ' + e(A.site.type) + '</button>' +
      '<span class="hud-chip">기준일 <b>' + e(A.lastDate || '—') + '</b></span>' +
      '<button type="button" class="hud-chip is-click" data-hud-act="tab" data-hud-tab="wastewater" title="폐수처리 탭으로 이동">유입 <b>' + fi(fs.values.inflow) + '</b> m³/d</button>' +
      '<button type="button" class="hud-chip is-click" data-hud-act="tab" data-hud-tab="water" title="수질 탭으로 이동">방류 COD <b>' + f(fs.values.codOut, 1) + '</b> mg/L</button>' +
      '<button type="button" class="hud-chip is-click" data-hud-act="tab" data-hud-tab="wastewater" title="폐수처리 탭으로 이동">DO <b>' + f(A.domain.wastewater.doAvg, 2) + '</b></button>' +
      '<button type="button" class="hud-chip is-click" data-hud-act="source" data-testid="fac-datasplit" title="눌러서 값 구분 안내"><b>값 구분</b> 현재값=스냅샷 · 누적=기간 분석</button>';
    var sub = document.getElementById('facSiteSub');
    if (sub) sub.textContent = A.site.name + ' · ' + A.site.type + ' · ' + (A.source.type === 'upload' ? '업로드 데이터' : (A.source.type === 'real' ? '실데이터 매핑 · IWAP·IRP·E-ENGINE DP2' : '전국 통합 관제 데모(가상)'));
  }

  function updateFacilityView() {
    if (!S.facility) return;
    S.facility.update(S.facilityState);
    updateFacilityChrome();
    renderFacilityHud();
    renderFacilityInspector();
  }

  /* ============================================================
     MODULE 04. DASHBOARD
     ============================================================ */
  /* ── 2026-12-30 · 대시보드 클릭 반응 — KPI 카드 → 탭/상세 · 운영 현황 → 상세 · HUD·미니카드·비교표·시각화 → 상세/전환 ── */
  var KPI_ACTIONS = {
    E: {
      air: { act: 'tab', target: 'air', desc: '대기 분야 탭으로 이동' },
      ww: { act: 'tab', target: 'ww', desc: '폐수 분야 탭으로 이동' },
      ut: { act: 'tab', target: 'ut', desc: 'UT 분야 탭으로 이동' },
      gas: { act: 'tab', target: 'gas', desc: '가스 분야 탭으로 이동' },
      chem: { act: 'tab', target: 'chem', desc: '화학물질 분야 탭으로 이동' },
      waste: { act: 'tab', target: 'waste', desc: '폐기물 분야 탭으로 이동' },
      psv: { act: 'tab', target: 'psv', desc: '안전밸브(PSV) 탭으로 이동' },
      loto: { act: 'tab', target: 'loto', desc: 'LOTO 함 탭으로 이동' },
      equip: { act: 'tab', target: 'equip', desc: '설비·점검 탭으로 이동' },
      stale: { act: 'tab', target: 'equip', focus: 'magok-stale-table', desc: '12개월↑ 미점검 목록으로 이동' },
      kp: { act: 'tab', target: 'floor', focus: 'magok-keypoints-table', desc: '층별 키포인트 목록으로 이동' },
      irp: { act: 'irp', desc: '위험성평가(IRP) 연계 상세 보기' }
    },
    DP2: {
      inflow: { act: 'tab', target: 'wastewater', desc: '폐수처리 탭으로 이동' },
      phOut: { act: 'tab', target: 'wastewater', desc: '폐수처리 탭으로 이동' },
      toc: { act: 'tab', target: 'water', desc: '수질 탭으로 이동' },
      cod: { act: 'tab', target: 'water', desc: '수질 탭으로 이동' },
      tank: { act: 'tab', target: 'chemical', desc: '약품 탭으로 이동' },
      iwapFinding: { act: 'tab', target: 'wastewater', desc: '폐수처리 탭으로 이동' },
      irp: { act: 'irp', desc: '위험성평가(IRP) 연계 상세 보기' },
      air: { act: 'tab', target: 'air', desc: '대기방지 탭으로 이동' },
      ut: { act: 'tab', target: 'equipment', desc: '설비 탭으로 이동' },
      gas: { act: 'tab', target: 'air', desc: '대기방지 탭으로 이동' },
      chem: { act: 'tab', target: 'chemical', desc: '약품 탭으로 이동' },
      equip: { act: 'tab', target: 'equipment', desc: '설비 탭으로 이동' }
    },
    GEN: {
      inflow: { act: 'tab', target: 'wastewater', desc: '폐수처리 탭으로 이동' },
      codEff: { act: 'tab', target: 'water', desc: '수질 탭으로 이동' },
      codOut: { act: 'tab', target: 'water', desc: '수질 탭으로 이동' },
      chemUnit: { act: 'tab', target: 'chemical', desc: '약품 탭으로 이동' },
      powerUnit: { act: 'tab', target: 'energy', desc: '에너지 탭으로 이동' },
      anomalies: { act: 'module', target: 'analytics', desc: 'DATA ANALYTICS — 이상 징후 탐지로 이동' }
    }
  };
  function kpiActAttrs(kind, id, label) {
    var a = (KPI_ACTIONS[kind] || {})[id] || {};
    if (!a.act) return '';
    return ' data-kpi-act="' + e(a.act) + '"'
      + (a.target ? ' data-kpi-target="' + e(a.target) + '"' : '')
      + (a.focus ? ' data-kpi-focus="' + e(a.focus) + '"' : '')
      + ' title="' + e(a.desc || '누르면 상세 보기') + '" aria-label="' + e(label + ' — ' + (a.desc || '상세 보기')) + '"';
  }

  function goDomainTab(tabId, focusTestid) {
    if (!tabId) return;
    var A = S.analysis;
    if (A && A.site && A.site.id === 'E' && SE.MAGOK) { if (!SE.MAGOK.hasTab(tabId)) tabId = 'air'; }
    else if (!SE.GROUPS.some(function (g) { return g.id === tabId; })) tabId = 'wastewater';
    S.settings.domainTab = tabId; saveSettings(); renderDomain(); seHistSync();
    var panel = document.querySelector('.domain-panel');
    if (panel) { try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (eS) { try { panel.scrollIntoView(); } catch (eS2) {} } }
    if (focusTestid) {
      setTimeout(function () {
        var t = document.querySelector('#domainBody [data-testid="' + focusTestid + '"]');
        if (!t) return;
        var wrap = t.closest('.table-wrap') || t;
        try { wrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (eS3) {}
        wrap.classList.remove('is-flash'); void wrap.offsetWidth; wrap.classList.add('is-flash');
        setTimeout(function () { wrap.classList.remove('is-flash'); }, 2400);
      }, 80);
    }
  }

  /* 모달에서 확인/이동 버튼: 모달을 닫고(히스토리 복귀 완료 후) fn 실행 */
  function closeModalAndRun(fn) {
    var mw = document.getElementById('modalWrap');
    var wasOpen = !!(mw && !mw.hidden);
    if (wasOpen) closeModalRaw();
    var consumed = wasOpen ? seHistConsume('modal') : false;
    if (!consumed) { try { fn(); } catch (eFn) {} return; }
    var done = false;
    function run() { if (done) return; done = true; try { global.removeEventListener('popstate', run); } catch (eR) {} try { fn(); } catch (eFn2) {} }
    global.addEventListener('popstate', run);
    setTimeout(run, 160);
  }
  function modalJump(tabId, focusTestid) {
    return function () { closeModalAndRun(function () { goDomainTab(tabId, focusTestid); }); return true; };
  }
  function modalModule(target) {
    return function () { closeModalAndRun(function () { setModule(target); }); return true; };
  }

  function openInfoModal(title, bodyHtml, buttons) {
    showModal({ title: title, body: bodyHtml, buttons: buttons || [{ label: '닫기', cls: 'btn-ghost', testid: 'dash-modal-close' }] });
  }
  function mRow(k, v) { return '<tr><td style="white-space:nowrap;color:var(--dim)">' + e(k) + '</td><td>' + v + '</td></tr>'; }

  function openSourceModal() {
    var A = S.analysis; if (!A) return;
    var body = '';
    if (A.site.id === 'E' && SE.DP2 && SE.MAGOK) {
      var m = SE.MAGOK.data.meta, d = SE.DP2.meta;
      body = '<div class="table-wrap"><table class="data-table"><tbody>' +
        mRow('현장', '<b>' + e(A.site.name) + '</b> · 실측 매핑 (E-ENGINE DP2 연계)') +
        mRow('데이터 출처', e(m.source)) +
        mRow('IWAP 스냅샷', e(d.iwapSnapshot) + ' · ' + fi(d.iwapCount) + '값 / ' + fi(d.iwapDays) + '일 (' + e(d.iwapFirst) + '~)') +
        mRow('자가측정', e(d.wqLast) + ' · ' + fi(d.wqRows) + '건') +
        mRow('기준일', '안전밸브·LOTO ' + e(m.psvAsOf || m.lotoAsOf || '') + ' · 설비이력 ' + e((SE.MAGOK.data.equip || {}).refDate || '')) +
        mRow('값 구분', '현재값 = 최신 스냅샷 · 누적·추이 = 기간 분석 · 실측 아닌 도식(비실측) · Advisory Only') +
        '</tbody></table></div>';
    } else {
      body = '<div class="table-wrap"><table class="data-table"><tbody>' +
        mRow('현장', '<b>' + e(A.site.name) + '</b> · ' + e(A.site.type)) +
        mRow('데이터', A.source.type === 'upload' ? '업로드 데이터 · ' + e(A.source.name) : '전국 통합 관제 데모(가상 데이터)') +
        mRow('분석 기간', e(A.range.label) + ' · ' + fi(A.n) + '일') +
        mRow('값 구분', '현재값 = 최신 스냅샷 · 누적·추이 = 기간 분석') +
        '</tbody></table></div>' +
        '<p class="small muted" style="margin-top:8px">B~D 사업장은 전국 통합 관제 데모(가상 데이터)이며 실제 회사·현장 데이터가 아닙니다.</p>';
    }
    openInfoModal('데이터 출처 · 기준일 안내', body, [
      { label: A.site.id === 'E' ? '설비·점검 탭 보기' : '설비·고장이력 탭 보기', cls: 'btn-ghost', onClick: modalJump(A.site.id === 'E' ? 'equip' : 'equipment') },
      { label: '닫기', cls: 'btn-cyan' }
    ]);
  }

  function openIwapModal() {
    if (!(SE.DP2 && SE.DP2.iwap)) return;
    var l = SE.DP2.iwap.latest, w = SE.DP2.water;
    var rows = [['FT-1101 유입유량', f(l['FT-1101'], 1) + ' m³/h'], ['FT-1401 방류유량', f(l['FT-1401'], 1) + ' m³/h'],
      ['AT-1101A/B/C 유입 pH', f(l['AT-1101A'], 2) + ' / ' + f(l['AT-1101B'], 2) + ' / ' + f(l['AT-1101C'], 2)],
      ['AT-1402 방류 pH', f(l['AT-1402'], 2)], ['LT-1101 집수조 수위', f(l['LT-1101'], 1) + ' %'], ['LT-1501 슬러지 저류조', f(l['LT-1501'], 1) + ' %'],
      ['LT-1701 H₂SO₄', f(l['LT-1701'], 2) + ' %'], ['LT-1702 NaOH', f(l['LT-1702'], 2) + ' %'], ['LT-1703 FeCl₃', f(l['LT-1703'], 2) + ' %'], ['LT-1704 CaCl₂', f(l['LT-1704'], 2) + ' %']]
      .map(function (r) { return mRow(r[0], r[1]); }).join('');
    var body = '<p class="small muted" style="margin-bottom:6px">' + e(SE.DP2.meta.iwapSnapshot) + ' 스냅샷 · ' + e(SE.DP2.iwap.facility) + ' · 허가기준 ' + e(SE.DP2.iwap.permit) + '</p>' +
      '<div class="table-wrap"><table class="data-table"><tbody>' + rows + '</tbody></table></div>' +
      '<div class="mini-grid" style="margin-top:8px">' +
      '<div class="mini"><div class="mini-l">IWAP 경고 이상</div><div class="mini-v is-caution">' + SE.DP2.iwap.findings.warning + '<small>건</small></div><div class="mini-s">주의 ' + SE.DP2.iwap.findings.caution + '건 · ' + e(SE.DP2.iwap.findings.note) + '</div></div>' +
      '<div class="mini"><div class="mini-l">방류 TOC 자가측정</div><div class="mini-v is-good">' + f(w.items[2].v, 1) + '<small>mg/L</small></div><div class="mini-s">허용 ' + w.items[2].hi + ' · ' + e(w.lastDate) + ' · COD 환산 ' + f(w.codFromToc, 1) + '</div></div>' +
      '</div>';
    openInfoModal('IWAP 최신 스냅샷 — ' + SE.DP2.meta.iwapSnapshot, body, [
      { label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function irpStats() {
    if (SE.DP2 && SE.DP2.irp) return SE.DP2.irp;
    var D = SE.MAGOK ? SE.MAGOK.data : null;
    if (!D) return null;
    return { hazards: D.meta.hazards, measured: 2653, avg: 3.3, grade: [1917, 666, 70, 0], measures: 9996,
      works: D.meta.works, edu: D.meta.eduCourses, zones: 12, processes: 5,
      maj: { PROCESS: 227, EQUIPMENT: 110, CHEMICAL: 603, ENVIRONMENT: 40, WORK: 1683 } };
  }
  function openIrpModal() {
    var A = S.analysis, irp = irpStats(); if (!irp) return;
    var body = '<div class="mini-grid">' +
      '<div class="mini"><div class="mini-l">전체 위험성평가</div><div class="mini-v">' + fi(irp.hazards) + '<small>건</small></div><div class="mini-s">측정 ' + fi(irp.measured) + '건 · 평균 위험도 ' + irp.avg + '</div></div>' +
      '<div class="mini"><div class="mini-l">고위험</div><div class="mini-v is-danger">' + fi(irp.grade[2]) + '<small>건</small></div><div class="mini-s">등급 분포 ' + fi(irp.grade[0]) + ' · ' + fi(irp.grade[1]) + ' · ' + fi(irp.grade[2]) + ' · ' + fi(irp.grade[3]) + '</div></div>' +
      '<div class="mini"><div class="mini-l">대책</div><div class="mini-v">' + fi(irp.measures) + '<small>건</small></div><div class="mini-s">실작업 ' + irp.works + ' · 교육 ' + irp.edu + '과정 · 구역 ' + irp.zones + ' · 공정 ' + irp.processes + '</div></div>' +
      '</div>' +
      '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
      mRow('분야 WORK', fi(irp.maj.WORK) + '건') + mRow('분야 CHEMICAL', fi(irp.maj.CHEMICAL) + '건') + mRow('분야 PROCESS', fi(irp.maj.PROCESS) + '건') +
      mRow('분야 EQUIPMENT', fi(irp.maj.EQUIPMENT) + '건') + mRow('분야 ENVIRONMENT', fi(irp.maj.ENVIRONMENT) + '건') +
      '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:8px">위험성평가 이력·대책 상세는 <a href="../irp/" target="_blank" rel="noopener" style="color:#7fd0ff;font-weight:700;text-decoration:underline">IRP 상세 화면 ↗</a>에서 확인합니다. · 출처: IRP 2,663건 · 대책 9,996건</p>';
    openInfoModal('위험성평가 (IRP) — ' + (A && A.site ? A.site.name : '') + ' 연계', body, [
      { label: '안전밸브 탭 보기', cls: 'btn-cyan', onClick: modalJump('psv') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function openHudSummaryModal() {
    var mag = (SE.Magok3D && SE.Magok3D.summary) ? SE.Magok3D.summary() : { psv: 18, loto: 6, base: 37, ext: 74 };
    var body = '<div class="mini-grid">' +
      '<div class="mini"><div class="mini-l">안전밸브(PSV)</div><div class="mini-v is-good">' + mag.psv + '<small>개소</small></div><div class="mini-s">가스 11 · 폐수 4 · UT 3 · 대기 0 · 현장 확정 2026-12-30</div></div>' +
      '<div class="mini"><div class="mini-l">LOTO 함</div><div class="mini-v is-good">' + mag.loto + '<small>개소</small></div><div class="mini-s">가스 4 · 폐수 1 · 대기 1 · UT 0 · 현장 확정 2026-12-30</div></div>' +
      '<div class="mini"><div class="mini-l">설비</div><div class="mini-v">' + mag.base + '+' + mag.ext + '<small>대</small></div><div class="mini-s">기본 37 + 확장 74 · 설비이력 773건</div></div>' +
      '</div>';
    openInfoModal('3D 요약 — 안전밸브 · LOTO · 설비', body, [
      { label: '안전밸브 탭', cls: 'btn-cyan', onClick: modalJump('psv') },
      { label: 'LOTO 함 탭', cls: 'btn-ghost', onClick: modalJump('loto') },
      { label: '설비·점검 탭', cls: 'btn-ghost', onClick: modalJump('equip') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function openLegendModal() {
    var body = '<ul class="ai-list" style="margin-top:2px">' +
      '<li><b>● 정상(청록)</b> — 스냅샷 값이 관리기준 이내</li>' +
      '<li><b>● 주의(주황)</b> — 약품 잔량 20% 미만 · 감지기 0 · LN2 PSV 제외 2 등 확인 필요</li>' +
      '<li><b>● 미점검·주의(적색)</b> — 점검공백 8대 · 12개월↑ 미점검 19대</li>' +
      '</ul>' +
      '<p class="small muted" style="margin-top:8px">현재값은 최신 스냅샷 기준이며 실시간 계측이 아닙니다. 형상·배치는 개략 표현(등급 L3 · 도식, 비실측)입니다.</p>';
    openInfoModal('3D 상태 링 · 도식 안내', body);
  }

  function openVizModal() {
    var A = S.analysis; if (!A) return;
    if (A.site.id === 'E' && SE.DP2) {
      var w = SE.DP2.water, toc = w.items[2].v, limit = w.items[2].hi;
      var margin = Math.max(0, 100 - toc / limit * 100);
      var months = A.monthly.slice(-6);
      var rows = months.map(function (m) {
        return mRow(m.label || m.key, m.tocOut === null || m.tocOut === undefined ? '—' : (f(m.tocOut, 1) + ' mg/L · 허용 ' + limit + '의 ' + f(m.tocOut / limit * 100, 1) + '%'));
      }).join('');
      var body = '<div class="mini-grid">' +
        '<div class="mini"><div class="mini-l">최신 자가측정 TOC</div><div class="mini-v is-good">' + f(toc, 1) + '<small>mg/L</small></div><div class="mini-s">허용 ' + limit + ' · 여유율 ' + f(margin, 1) + '% · ' + e(w.lastDate) + '</div></div>' +
        '<div class="mini"><div class="mini-l">방류 COD (TOC 환산)</div><div class="mini-v is-good">' + f(w.codFromToc, 1) + '<small>mg/L</small></div><div class="mini-s">허용 130 · TOC×' + w.codRatio + ' 환산</div></div>' +
        '</div>' +
        '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>월</th><th>방류 TOC (자가측정)</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="small muted" style="margin-top:8px">자가측정 ' + fi(SE.DP2.meta.wqRows) + '건 · 실시간 방류 TOC 태그 미수신으로 자가측정 실측 기준입니다.</p>';
      openInfoModal('방류 TOC 자가측정 추이 상세', body, [
        { label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') },
        { label: '닫기', cls: 'btn-ghost' }
      ]);
      return;
    }
    var eff = A.eff.cod.pct, lim = A.limits.codOut || 40;
    var months2 = A.monthly.slice(-6);
    var rows2 = months2.map(function (m) {
      return mRow(m.label || m.key, m.codOut === null || m.codOut === undefined ? '—' : (f(m.codOut, 1) + ' mg/L · 기준 ' + lim + '의 ' + f(m.codOut / lim * 100, 1) + '%'));
    }).join('');
    var body2 = '<div class="mini-grid">' +
      '<div class="mini"><div class="mini-l">기간 COD 처리효율</div><div class="mini-v">' + (eff === null ? '—' : f(eff, 1)) + '<small>%</small></div><div class="mini-s">' + e(A.range.label) + ' · ' + fi(A.n) + '일</div></div>' +
      '<div class="mini"><div class="mini-l">방류 COD 평균</div><div class="mini-v">' + f(A.fields.codOut.mean, 1) + '<small>mg/L</small></div><div class="mini-s">기준 ' + lim + ' mg/L</div></div>' +
      '</div>' +
      '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>월</th><th>방류 COD</th></tr></thead><tbody>' + rows2 + '</tbody></table></div>';
    openInfoModal('방류 COD 추이 상세', body2, [
      { label: '수질 탭 보기', cls: 'btn-cyan', onClick: modalJump('water') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function openStatusModal() {
    var A = S.analysis, st = S.status; if (!A || !st) return;
    var stInfo = SE.STATUS[st.status] || { label: st.status };
    var body = '<div class="mini-grid">' +
      '<div class="mini"><div class="mini-l">사업장 상태</div><div class="mini-v">' + e(stInfo.label) + '</div><div class="mini-s">기준일 ' + e(A.lastDate || '—') + ' · 최근 7일 이상 ' + st.recentCount + '건</div></div>' +
      '<div class="mini"><div class="mini-l">현장</div><div class="mini-v" style="font-size:14px">' + e(A.site.name) + '</div><div class="mini-s">' + e(A.site.type) + ' · ' + e(A.range.label) + ' · ' + fi(A.n) + '일</div></div>' +
      '</div>' +
      '<div class="section-title" style="margin-top:12px">판정 사유 ' + st.reasons.length + '건</div>' +
      '<ul class="ai-list">' + st.reasons.map(function (r) { return '<li>' + e(r) + '</li>'; }).join('') + '</ul>';
    openInfoModal('사업장 운영 현황 상세 — ' + A.site.name, body, [
      { label: A.site.id === 'E' ? '폐수 분야 탭 보기' : '폐수처리 탭 보기', cls: 'btn-cyan', onClick: modalJump(A.site.id === 'E' ? 'ww' : 'wastewater') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function openReasonModal(idx) {
    var A = S.analysis, st = S.status; if (!A || !st) return;
    var text = idx >= 0 && st.reasons[idx] ? st.reasons[idx] : (st.reasons[0] || '관리기준 초과 및 최근 7일 이상 징후 없음 · 안정 운전 중');
    var body = '<p style="font-size:13px;line-height:1.55"><b>' + e(text) + '</b></p>';
    var buttons = [{ label: '닫기', cls: 'btn-ghost' }];
    if (A.site.id === 'E' && SE.DP2) {
      if (/IWAP 경고/.test(text)) {
        body += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
          mRow('판정', 'IWAP ' + e(SE.DP2.iwap.findings.note)) +
          mRow('경고 이상', SE.DP2.iwap.findings.warning + '건 — 계측기/통신 이상') +
          mRow('주의 시나리오', SE.DP2.iwap.findings.caution + '건 — 추세 확인 필요') +
          mRow('대상 설비', e(SE.DP2.iwap.facility) + ' · ' + e(SE.DP2.iwap.permit)) +
          '</tbody></table></div>' +
          '<p class="small muted" style="margin-top:8px">IWAP 스냅샷 ' + e(SE.DP2.meta.iwapSnapshot) + ' 기준입니다. 실시간 태그가 없는 방류 TOC·COD는 자가측정 실측으로 대체 표시합니다.</p>';
        buttons.unshift({ label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') });
      } else if (/주의 시나리오/.test(text)) {
        body += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
          mRow('판정', 'IWAP ' + e(SE.DP2.iwap.findings.note)) +
          mRow('주의 시나리오', SE.DP2.iwap.findings.caution + '건 — 추세 확인 필요') +
          mRow('경고 이상', SE.DP2.iwap.findings.warning + '건 (계측기/통신 이상)') +
          '</tbody></table></div>' +
          '<p class="small muted" style="margin-top:8px">일별 유입유량 추세와 이상 징후는 폐수 분야 탭에서 확인합니다.</p>';
        buttons.unshift({ label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') });
      } else if (/자가측정/.test(text)) {
        var w = SE.DP2.water;
        body += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
          mRow('방류 TOC', f(w.items[2].v, 1) + ' mg/L · 허용 ' + w.items[2].hi + '의 ' + Math.round(w.items[2].v / w.items[2].hi * 100) + '%') +
          mRow('방류 COD', f(w.codFromToc, 1) + ' mg/L · 허용 130의 ' + Math.round(w.codFromToc / 130 * 100) + '% (TOC×' + w.codRatio + ' 환산)') +
          mRow('방류 pH', f(SE.DP2.iwap.latest['AT-1402'], 2) + ' · 법적기준 5.8~8.6') +
          mRow('자가측정 이력', fi(SE.DP2.meta.wqRows) + '건 · 최신 ' + e(w.lastDate)) +
          '</tbody></table></div>';
        buttons.unshift({ label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') });
      } else {
        body += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
          mRow('분석 기간', e(A.range.label) + ' · ' + fi(A.n) + '일') +
          mRow('상태', e((SE.STATUS[st.status] || {}).label || st.status)) +
          '</tbody></table></div>';
        buttons.unshift({ label: '폐수 분야 탭 보기', cls: 'btn-cyan', onClick: modalJump('ww') });
      }
    } else {
      body += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>' +
        mRow('분석 기간', e(A.range.label) + ' · ' + fi(A.n) + '일') +
        mRow('상태', e((SE.STATUS[st.status] || {}).label || st.status)) +
        '</tbody></table></div>';
      buttons.unshift({ label: 'DATA ANALYTICS 보기', cls: 'btn-cyan', onClick: modalModule('analytics') });
    }
    openInfoModal('운영 현황 사유 상세', body, buttons);
  }

  function openAnomalyModal(idx) {
    var st = S.status; if (!st) return;
    var an = (st.recentAnomalies || [])[idx]; if (!an) return;
    var body = '<div class="mini-grid">' +
      '<div class="mini"><div class="mini-l">심각도</div><div class="mini-v ' + (an.severity === '위험' ? 'is-danger' : 'is-caution') + '">' + e(an.severity) + '</div><div class="mini-s">' + e(an.date) + '</div></div>' +
      '<div class="mini"><div class="mini-l">항목</div><div class="mini-v" style="font-size:15px">' + e(an.label) + '</div><div class="mini-s">최근 7일 이상 징후</div></div>' +
      '</div>' + (an.msg ? '<p class="small muted" style="margin-top:8px">' + e(an.msg) + '</p>' : '');
    openInfoModal('이상 징후 상세', body, [
      { label: 'DATA ANALYTICS 보기', cls: 'btn-cyan', onClick: modalModule('analytics') },
      { label: '닫기', cls: 'btn-ghost' }
    ]);
  }

  function openMiniModal(el) {
    if (!el) return;
    var l = el.querySelector('.mini-l'), v = el.querySelector('.mini-v'), sub = el.querySelector('.mini-s');
    var label = l ? l.innerText.trim() : '', val = v ? v.innerText.trim() : '', s = sub ? sub.innerText.trim() : '';
    var body = '<div class="mini" style="max-width:340px"><div class="mini-l">' + e(label) + '</div><div class="mini-v">' + e(val) + '</div>' + (s ? '<div class="mini-s">' + e(s) + '</div>' : '') + '</div>' +
      '<p class="small muted" style="margin-top:8px">값은 최신 스냅샷 또는 선택 기간(' + e(S.analysis ? S.analysis.range.label : '') + ') 기준입니다. 현재값=스냅샷 · 누적·추이=기간 분석.</p>';
    openInfoModal(label || '항목 상세', body);
  }

  function activateKpi(el) {
    if (!el) return;
    var act = el.getAttribute('data-kpi-act'); if (!act) return;
    if (act === 'tab') { goDomainTab(el.getAttribute('data-kpi-target'), el.getAttribute('data-kpi-focus') || ''); }
    else if (act === 'irp') openIrpModal();
    else if (act === 'module') { setModule(el.getAttribute('data-kpi-target') || 'analytics'); }
  }

  function onHudAct(el) {
    var act = el.getAttribute('data-hud-act');
    if (act === 'status') openStatusModal();
    else if (act === 'source') openSourceModal();
    else if (act === 'iwap') openIwapModal();
    else if (act === 'summary') openHudSummaryModal();
    else if (act === 'legend') openLegendModal();
    else if (act === 'tab') goDomainTab(el.getAttribute('data-hud-tab'));
  }

  function markDomainClickables() {
    var body = document.getElementById('domainBody'); if (!body) return;
    var list = body.querySelectorAll('.mini');
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.getAttribute('role') === 'button') continue;
      m.classList.add('is-click'); m.setAttribute('role', 'button'); m.setAttribute('tabindex', '0');
      m.setAttribute('title', '눌러서 항목 상세 보기'); m.setAttribute('data-mini-click', '1');
    }
  }

  function switchSite(siteId) {
    if (!siteId || !SE.SITE_MAP[siteId]) return;
    var site = SE.SITE_MAP[siteId];
    if (S.settings.site === siteId) { toast('이미 현재 현장입니다: ' + site.name, 'info'); return; }
    S.settings.site = siteId; saveSettings(); recompute(); renderAll(); initFacility(); updateFacilityView();
    toast('현장 전환: ' + site.name + ' · ' + site.type, 'ok');
  }

  function kpiCard(id, label, tag, value, dec, unit, extraHtml, deltaHtml, stateCls) {
    var raw = (value === null || value === undefined || isNaN(value)) ? '' : String(SE.round(value, 4));
    var disp = (value === null || value === undefined || isNaN(value)) ? '—' : '0';
    return '<button type="button" class="kpi kpi-click ' + (stateCls || '') + '" data-kpi="' + id + '" data-raw="' + raw + '"' + kpiActAttrs('GEN', id, label) + '>' +
      '<div class="kpi-label"><span>' + e(label) + '</span><i>' + e(tag) + '</i></div>' +
      '<div class="kpi-value">' + (raw !== '' ? '<span data-count="' + raw + '" data-dec="' + dec + '" data-raw="' + raw + '">' + disp + '</span>' : '—') + '<small>' + e(unit) + '</small></div>' +
      '<div class="kpi-foot">' + (deltaHtml || '') + '<span>' + (extraHtml || '') + '</span></div></button>';
  }

  /* 마곡 DP2(실측 매핑) 전용 대시보드 — IWAP·IRP·E-ENGINE DP2 실데이터 요약 12 KPI */
  function renderDp2Dashboard(A) {
    var badges = document.getElementById('dashBadges');
    if (badges) {
      badges.innerHTML =
        '<span class="badge badge-cyan badge-dot is-click" role="button" tabindex="0" data-dash-info="1" title="눌러서 데이터 출처·기준일 안내">실데이터 매핑 · IWAP·IRP·E-ENGINE DP2</span>' +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" title="눌러서 데이터 출처·기준일 안내">' + e(A.site.name) + ' · 실측 매핑</span>' +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" data-testid="period-badge" title="눌러서 데이터 출처·기준일 안내">기준 ' + e(SE.DP2.meta.iwapSnapshot) + ' · 자가측정 ' + e(SE.DP2.meta.wqLast) + '</span>';
    }
    var kpis = document.getElementById('dashKpis');
    if (kpis) {
      kpis.innerHTML = SE.DP2.kpiCards().map(function (c) {
        var raw = String(SE.round(c.value, 4));
        return '<button type="button" class="kpi kpi-click ' + (c.tone || '') + '" data-kpi="' + c.id + '" data-raw="' + raw + '"' + kpiActAttrs('DP2', c.id, c.label) + '>' +
          '<div class="kpi-label"><span>' + e(c.label) + '</span><i>' + e(c.tag) + '</i></div>' +
          '<div class="kpi-value"><span data-count="' + raw + '" data-dec="' + c.dec + '" data-raw="' + raw + '">0</span><small>' + e(c.unit) + '</small></div>' +
          '<div class="kpi-foot"><span>' + e(c.extra) + '</span></div></button>';
      }).join('');
      runCountUps(kpis);
    }
    renderStatusPanel();
    renderDp2VizPanel();
    renderDomain();
    renderCompare();
    updateFacilityView();
  }

  function renderDp2VizPanel() {
    var el = document.getElementById('vizPanel');
    if (!el || !S.analysis) return;
    var A = S.analysis;
    var w = SE.DP2.water, toc = w.items[2].v, limit = w.items[2].hi;
    var margin = Math.max(0, 100 - toc / limit * 100);
    var months = A.monthly.slice(-6);
    var vals = months.map(function (m) { return m.tocOut; }).filter(function (v) { return v !== null && v !== undefined; });
    var maxV = Math.max.apply(null, [limit].concat(vals)) || 1;
    var bars = months.map(function (m) {
      if (m.tocOut === null || m.tocOut === undefined) return '<div class="b3"><div class="b3-bar" style="--h:6px"></div><span class="b3-lbl">' + e(m.key.slice(5)) + '</span></div>';
      var h = Math.max(8, Math.round(m.tocOut / maxV * 84));
      var cls = m.tocOut > limit ? '' : (m.tocOut >= limit * 0.85 ? 'is-amber' : 'is-cyan');
      return '<div class="b3"><span class="b3-val">' + f(m.tocOut, 1) + '</span><div class="b3-bar ' + cls + '" style="--h:' + h + 'px" title="' + e(m.label) + ' 방류 TOC ' + f(m.tocOut, 1) + ' mg/L"></div><span class="b3-lbl">' + e(m.key.slice(5)) + '</span></div>';
    }).join('');
    el.innerHTML =
      '<h2><span aria-hidden="true">◆</span> 자가측정 추이 · 3D 데이터 시각화</h2>' +
      '<div class="viz-grid">' +
        '<div class="viz-gauges is-click" role="button" tabindex="0" data-viz-detail="toc" aria-label="방류 TOC 허용 여유율 게이지 — 누르면 자가측정 추이 상세">' + SE.Charts.gauge({ value: margin, min: 0, max: 100, size: 128, dec: 1, display: f(margin, 1), label: '방류 TOC 허용 여유율 %', color: margin >= 50 ? '#35D9FF' : '#F4B74B' }) +
        '<div class="viz-unit">' + (margin >= 50 ? '여유' : '점검 필요') + '</div></div>' +
        '<div><div class="bars3d-title"><span>최근 ' + months.length + '개월 방류 TOC (자가측정)</span><span>허용 ' + limit + ' mg/L</span></div>' +
        '<div class="bars3d is-click" role="button" tabindex="0" data-viz-detail="toc" aria-label="월별 방류 TOC 자가측정 입체 막대그래프 — 누르면 추이 상세">' + bars + '</div></div>' +
      '</div>' +
      '<div class="viz-note">게이지: 자가측정 최신 TOC ' + f(toc, 1) + ' mg/L ÷ 허용 ' + limit + '의 여유율 · 막대: 월별 자가측정 방류 TOC(mg/L) · 방류 COD ' + f(w.codFromToc, 1) + ' mg/L(TOC×' + w.codRatio + ' 환산 · 허용 130)</div>';
  }

  /* 마곡사업소 DP2파트(E-ENGINE DP2 연계 현장) 전용 대시보드 — 6대 분야·안전밸브 18·LOTO 6·설비·도면 12 KPI */
  function renderMagokDashboard(A) {
    var badges = document.getElementById('dashBadges');
    if (badges) {
      badges.innerHTML =
        '<span class="badge badge-cyan badge-dot is-click" role="button" tabindex="0" data-dash-info="1" data-testid="source-badge" title="눌러서 데이터 출처·기준일 안내">E-ENGINE DP2 통합 현장 · 실데이터 매핑</span>' +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" title="눌러서 데이터 출처·기준일 안내">마곡사업소 DP2파트 · 실측 매핑</span>' +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" data-testid="period-badge" title="눌러서 데이터 출처·기준일 안내">6대 분야 · 안전밸브 18 · LOTO 6 · ' + e(SE.MAGOK.data.meta.built || '') + ' 스냅샷</span>';
    }
    var kpis = document.getElementById('dashKpis');
    if (kpis) {
      kpis.innerHTML = SE.MAGOK.kpiCards().map(function (c) {
        var raw = String(SE.round(c.value, 4));
        return '<button type="button" class="kpi kpi-click ' + (c.tone || '') + '" data-kpi="' + c.id + '" data-raw="' + raw + '"' + kpiActAttrs('E', c.id, c.label) + '>' +
          '<div class="kpi-label"><span>' + e(c.label) + '</span><i>' + e(c.tag) + '</i></div>' +
          '<div class="kpi-value"><span data-count="' + raw + '" data-dec="' + c.dec + '" data-raw="' + raw + '">0</span><small>' + e(c.unit) + '</small></div>' +
          '<div class="kpi-foot"><span>' + e(c.extra) + '</span></div></button>';
      }).join('');
      runCountUps(kpis);
    }
    renderStatusPanel();
    renderDp2VizPanel();
    renderDomain();
    renderCompare();
    updateFacilityView();
  }

  function renderDashboard() {
    var A = S.analysis, st = S.status, dom = A.domain;
    if (!A) return;
    if (A.site.real && SE.DP2) {
      if (A.site.id === 'E' && SE.MAGOK) { renderMagokDashboard(A); return; }
      renderDp2Dashboard(A); return;
    }
    // 배지
    var badges = document.getElementById('dashBadges');
    if (badges) {
      badges.innerHTML = (A.source.type === 'upload'
        ? '<span class="badge badge-cyan badge-dot is-click" role="button" tabindex="0" data-dash-info="1" data-testid="source-badge" title="눌러서 데이터 출처 안내">업로드 데이터 · ' + e(A.source.name) + '</span>'
        : '<span class="badge badge-amber badge-dot is-click" role="button" tabindex="0" data-dash-info="1" data-testid="source-badge" title="눌러서 데이터 출처 안내">전국 통합 관제 데모 · 가상 데이터</span>') +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" title="눌러서 데이터 출처 안내">' + e(A.site.name) + ' · ' + e(A.site.type) + '</span>' +
        '<span class="badge badge-navy is-click" role="button" tabindex="0" data-dash-info="1" data-testid="period-badge" title="눌러서 데이터 출처 안내">' + e(A.range.label) + ' · ' + A.n + '일</span>';
    }
    // KPI
    var effMoM = (A.curMonth && A.prevMonth && A.curMonth.codEff && A.prevMonth.codEff) ? (A.curMonth.codEff / A.prevMonth.codEff - 1) * 100 : null;
    var codLim = A.limits.codOut || 40;
    var codRatio = A.fields.codOut.mean !== null ? A.fields.codOut.mean / codLim * 100 : null;
    var codState = A.fields.codOut.mean !== null && A.fields.codOut.mean > codLim ? 'is-danger' : (codRatio !== null && codRatio >= 85 ? 'is-caution' : '');
    var anTotal = A.anomalies.episodes.length;
    var anState = A.anomalies.dangerCount > 0 ? 'is-danger' : (A.anomalies.cautionCount > 0 ? 'is-caution' : '');
    var kpis = document.getElementById('dashKpis');
    if (kpis) {
      kpis.innerHTML =
        kpiCard('inflow', '유입유량 (일평균)', 'FLOW', dom.wastewater.inflowAvg, 0, 'm³/d',
          '설계 ' + f(dom.wastewater.capacityPct, 1) + '% · 최대 ' + fi(dom.wastewater.inflowMax),
          deltaChip(A.fields.inflow.mom.deltaPct, true), '') +
        kpiCard('codEff', 'COD 처리효율', 'EFFICIENCY', A.eff.cod.pct, 1, '%',
          'TOC ' + f(A.eff.toc.pct, 1) + '% · SS ' + f(A.eff.ss.pct, 1) + '%',
          deltaChip(effMoM, true), (A.eff.cod.pct !== null && A.eff.cod.pct < 90) ? 'is-caution' : '') +
        kpiCard('codOut', '방류 COD (평균)', 'EFFLUENT', A.fields.codOut.mean, 1, 'mg/L',
          '기준 ' + codLim + '의 ' + (codRatio !== null ? f(codRatio, 0) : '—') + '% · 최대 ' + f(A.fields.codOut.max, 1),
          deltaChip(A.fields.codOut.mom.deltaPct, false), codState) +
        kpiCard('chemUnit', '약품 원단위', 'CHEMICAL', dom.chemical.unit, 4, 'kg/m³',
          '약품비 ' + fi(dom.chemical.cost) + '원',
          deltaChip(dom.chemical.momUnit, false), '') +
        kpiCard('powerUnit', '전력 원단위', 'ENERGY', dom.energy.unit, 3, 'kWh/m³',
          '전력 ' + fi(dom.energy.sum) + ' kWh',
          deltaChip(dom.energy.momUnit, false), '') +
        kpiCard('anomalies', '이상 징후 에피소드', 'ANOMALY', anTotal, 0, '건',
          '위험 ' + A.anomalies.dangerCount + ' · 주의 ' + A.anomalies.cautionCount + ' · 항목 ' + A.anomalies.groups.length + '구간',
          '<span class="kpi-delta ' + (A.anomalies.dangerCount ? 'bad' : A.anomalies.cautionCount ? 'flat' : 'good') + '">' + (A.anomalies.dangerCount ? '점검 필요' : A.anomalies.cautionCount ? '모니터링' : '안정') + '</span>', anState);
      runCountUps(kpis);
    }
    renderStatusPanel();
    renderVizPanel();
    renderDomain();
    renderCompare();
    updateFacilityView();
  }

  /* ── 2026-12-30 · Command Center: 상태 아이콘 · 우선 알람 레벨 · 상단 상태/경보 바 ── */
  function stIcoOf(status) { return status === 'danger' ? '⛔' : (status === 'caution' ? '▲' : '✓'); }
  function ccReasonLevel(t) {
    t = String(t || '');
    if (/경고|위험|고장|초과|누출|화재/.test(t)) return 'crit';
    if (/주의|점검|미점검|공백|미수신|확인 필요|자가측정|기준/.test(t)) return 'warn';
    return 'info';
  }
  function ccReasonTag(t) {
    var lv = ccReasonLevel(t);
    return '<em class="lv ' + lv + '" aria-hidden="true">' + (lv === 'crit' ? '경고' : lv === 'warn' ? '주의' : '정보') + '</em>';
  }
  function ccReasonHead(t) {
    t = String(t || '');
    var m = t.split(/\s+—\s+/);
    return (m[0] || t).trim();
  }
  function renderCcTop() {
    var el = document.getElementById('ccTopState'); if (!el || !S.analysis) return;
    var A = S.analysis, st = S.status || {};
    var stInfo = SE.STATUS[st.status] || { label: st.status || '—' };
    var srcTxt = A.source.type === 'upload' ? '업로드' : (A.source.type === 'real' ? '실측 매핑' : '데모(가상)');
    var openEq = (A.domain && A.domain.equipment) ? A.domain.equipment.open : 0;
    el.innerHTML =
      '<span class="cc-st-pill st-' + e(st.status || 'normal') + '" title="사업장 상태 — 하단 운영 현황에서 상세 확인"><i aria-hidden="true">' + stIcoOf(st.status) + '</i>' + e(stInfo.label) + '</span>' +
      '<span class="cc-st-meta"><b>' + e(A.site.name) + '</b> · ' + e(srcTxt) + '</span>' +
      '<span class="cc-st-sep" aria-hidden="true"></span>' +
      '<span class="cc-st-meta">기준일 <b>' + e(A.lastDate || '—') + '</b></span>' +
      '<span class="cc-st-meta">최근 7일 이상 <b>' + (st.recentCount || 0) + '</b>건' + (openEq ? ' · 설비 점검중 <b>' + openEq + '</b>건' : '') + '</span>' +
      '<span class="cc-st-sep" aria-hidden="true"></span>' +
      '<span class="cc-st-meta">분석 기간 <b>' + e(A.range.label) + '</b> · ' + A.n + '일</span>';
    var al = document.getElementById('ccTopAlerts'); if (!al) return;
    var reasons = st.reasons || [], anoms = (st.recentAnomalies || []).slice(0, 2), h = '';
    h += '<span class="cc-alert-k" aria-hidden="true">⚠ PRIORITY ALERTS</span>';
    h += '<span class="cc-alert-count">우선 알람 <b>' + (reasons.length + (st.recentAnomalies || []).length) + '</b>건</span>';
    if (reasons.length) {
      reasons.slice(0, 4).forEach(function (r, i) {
        var lv = ccReasonLevel(r);
        h += '<button type="button" class="cc-alert-chip lv-' + lv + '" data-cc-reason="' + i + '" data-testid="cc-alert-' + i + '" title="' + e(r) + ' — 눌러서 상세 보기">' + ccReasonTag(r) + '<b>' + e(ccReasonHead(r)) + '</b><span class="go" aria-hidden="true">›</span></button>';
      });
    }
    anoms.forEach(function (an, i) {
      var cl = an.severity === '위험' ? 'crit' : 'warn';
      h += '<button type="button" class="cc-alert-chip lv-' + cl + '" data-cc-anom="' + i + '" data-testid="cc-alert-anom-' + i + '" title="' + e(an.date + ' · ' + an.label) + ' — 눌러서 상세 보기"><em class="lv ' + cl + '" aria-hidden="true">이상</em><b>' + e(an.date + ' · ' + an.label) + '</b><span class="go" aria-hidden="true">›</span></button>';
    });
    if (!reasons.length && !anoms.length) {
      h += '<span class="cc-alert-chip lv-ok"><em class="lv ok" aria-hidden="true">정상</em><b>관리기준 초과 및 최근 7일 이상 징후 없음 · 안정 운전 중</b></span>';
    }
    al.innerHTML = h;
  }
  function ccRevealInspector(el) {
    try {
      if (!el || !el.closest) return;
      var sc = el.closest('.cc-intel-scroll');
      if (!sc || sc.scrollHeight <= sc.clientHeight + 4) return;
      var top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 6;
      sc.scrollTop = Math.max(0, Math.round(top));
    } catch (eR) {}
  }

  function renderStatusPanel() {
    var el = document.getElementById('statusPanel');
    if (!el || !S.analysis) return;
    var A = S.analysis, st = S.status;
    var reasonsHtml = '';
    if (st.reasons.length) {
      reasonsHtml = st.reasons.map(function (r, i) {
        return '<li class="cc-reason lv-' + ccReasonLevel(r) + '"><button type="button" class="stat-reason" data-reason-idx="' + i + '" data-testid="status-reason-' + i + '" title="눌러서 사유 상세 보기">' + ccReasonTag(r) + '<span>' + e(r) + '</span><i aria-hidden="true">›</i></button></li>';
      }).join('');
    } else {
      reasonsHtml = '<li class="is-ok"><button type="button" class="stat-reason" data-reason-idx="-1" data-testid="status-reason-ok" title="눌러서 상태 상세 보기"><em class="lv ok" aria-hidden="true">정상</em><span>관리기준 초과 및 최근 7일 이상 징후 없음 · 안정 운전 중</span><i aria-hidden="true">›</i></button></li>';
    }
    var anoms = st.recentAnomalies.slice(0, 4).map(function (an, i) {
      return '<button type="button" class="status-anom is-click" data-anom-idx="' + i + '" data-testid="status-anom-' + i + '" title="눌러서 이상 징후 상세 보기"><span class="sev ' + (an.severity === '위험' ? 'sev-danger' : 'sev-caution') + '">' + e(an.severity) + '</span><span>' + e(an.date) + ' · ' + e(an.label) + '</span><i aria-hidden="true">›</i></button>';
    }).join('');
    var openEq = A.domain.equipment.open;
    var aCount = (st.reasons ? st.reasons.length : 0) + (st.recentAnomalies ? st.recentAnomalies.length : 0);
    el.innerHTML =
      '<div class="panel-head"><div class="ph-title"><h2>사업장 운영 현황</h2></div><span class="status-date">기준일 ' + e(A.lastDate || '—') + '</span></div>' +
      '<div class="status-top"><button type="button" class="status-pill is-click st-' + st.status + '" data-testid="status-pill" data-status-detail="1" title="눌러서 사업장 상태 상세 보기"><span class="st-ico" aria-hidden="true">' + stIcoOf(st.status) + '</span>' + SE.STATUS[st.status].label + '</button>' +
      '<span class="status-date">최근 7일 이상 ' + st.recentCount + '건' + (openEq ? ' · 설비 점검중 ' + openEq + '건' : '') + '</span></div>' +
      '<div class="cc-alerts-h"><span class="cc-k">PRIORITY ALERTS</span><b>우선 알람</b><em>' + aCount + '건</em></div>' +
      '<ul class="status-reasons">' + reasonsHtml + '</ul>' +
      (anoms ? '<div class="status-anoms"><div class="status-date" style="margin-top:8px">최근 이상 징후</div>' + anoms + '</div>' : '');
    renderCcTop();
  }

  function renderVizPanel() {
    var el = document.getElementById('vizPanel');
    if (!el || !S.analysis) return;
    var A = S.analysis, dom = A.domain;
    var eff = A.eff.cod.pct;
    var gaugeColor = eff === null ? '#8199b7' : (eff >= 90 ? '#35D9FF' : eff >= 80 ? '#F4B74B' : '#F05260');
    var months = A.monthly.slice(-6);
    var vals = months.map(function (m) { return m.codOut; }).filter(function (v) { return v !== null && v !== undefined; });
    var maxV = Math.max.apply(null, [A.limits.codOut || 40].concat(vals)) || 1;
    var bars = months.map(function (m) {
      if (m.codOut === null || m.codOut === undefined) return '<div class="b3"><div class="b3-bar" style="--h:6px"></div><span class="b3-lbl">' + e(m.key.slice(5)) + '</span></div>';
      var h = Math.max(8, Math.round(m.codOut / maxV * 84));
      var cls = m.codOut > (A.limits.codOut || 40) ? '' : (m.codOut >= (A.limits.codOut || 40) * 0.85 ? 'is-amber' : 'is-cyan');
      return '<div class="b3"><span class="b3-val">' + f(m.codOut, 1) + '</span><div class="b3-bar ' + cls + '" style="--h:' + h + 'px" title="' + e(m.label) + ' 방류 COD ' + f(m.codOut, 1) + ' mg/L"></div><span class="b3-lbl">' + e(m.key.slice(5)) + '</span></div>';
    }).join('');
    el.innerHTML =
      '<h2><span aria-hidden="true">◆</span> 3D 데이터 시각화</h2>' +
      '<div class="viz-grid">' +
        '<div class="viz-gauges is-click" role="button" tabindex="0" data-viz-detail="cod" aria-label="COD 처리효율 게이지 — 누르면 방류 COD 추이 상세">' + SE.Charts.gauge({ value: eff, min: 0, max: 100, size: 128, dec: 1, display: eff === null ? '—' : f(eff, 1), label: 'COD 처리효율 %', color: gaugeColor }) +
        '<div class="viz-unit">' + (eff !== null && eff >= 90 ? '우수' : eff !== null && eff >= 80 ? '양호' : '점검 필요') + '</div></div>' +
        '<div><div class="bars3d-title"><span>최근 ' + months.length + '개월 방류 COD</span><span>기준 ' + (A.limits.codOut || '-') + ' mg/L</span></div>' +
        '<div class="bars3d is-click" role="button" tabindex="0" data-viz-detail="cod" aria-label="최근 개월 방류 COD 입체 막대그래프 — 누르면 추이 상세">' + bars + '</div></div>' +
      '</div>' +
      '<div class="viz-note">입체 막대: 월별 방류 COD(mg/L) · 게이지: 기간 COD 처리효율 · 숫자는 KPI 카드에서 카운트업</div>';
  }

  function mini(label, value, unit, cls, sub) {
    return '<div class="mini"><div class="mini-l">' + e(label) + '</div><div class="mini-v ' + (cls || '') + '">' + value + (unit ? '<small>' + e(unit) + '</small>' : '') + '</div>' + (sub ? '<div class="mini-s">' + sub + '</div>' : '') + '</div>';
  }

  function monthlyLabels(months) { return months.map(function (m) { return m.key.slice(2).replace('-', '.'); }); }

  function buildDomainHtml(group) {
    var A = S.analysis, dom = A.domain, lim = A.limits;
    var html = '';
    if (!A.n) return '<div class="empty-state">선택한 기간에 데이터가 없습니다. 다른 기간을 선택하거나 엑셀을 업로드해 보세요.</div>';
    if (A.site.real && SE.DP2) return SE.DP2.domain(group);
    if (group === 'wastewater') {
      var w = dom.wastewater;
      html += '<div class="mini-grid">' +
        mini('유입유량 합계', fi(w.inflowSum), 'm³') +
        mini('일평균 유입유량', fi(w.inflowAvg), 'm³/d', '', '설계 ' + fi(w.designFlow) + ' m³/d의 ' + f(w.capacityPct, 1) + '%') +
        mini('최대 유입유량', fi(w.inflowMax), 'm³/d', (w.inflowMax > w.designFlow ? 'is-caution' : ''), '최소 ' + fi(w.inflowMin)) +
        mini('유입 COD 부하', f(w.loadKg, 0), 'kg/d', '', '평균 유량 × 평균 농도') +
        mini('용존산소(DO)', f(w.doAvg, 2), 'mg/L', (w.doAvg !== null && w.doAvg < 1.5 ? 'is-caution' : 'is-good')) +
        mini('MLSS', fi(w.mlssAvg), 'mg/L') +
        mini('수온', f(w.tempAvg, 1), '℃') +
        mini('가동일수', fi(w.operatingDays), '일') +
        '</div>';
      var days = A.daily.map(function (d) { return d.date.slice(5); });
      html += '<div class="domain-chart"><h3>일별 유입유량 추세 (m³/d)</h3>' + SE.Charts.line({ width: 760, height: 220, labels: days, series: [{ name: '유입유량', values: A.daily.map(function (d) { return d.inflow; }), color: '#35D9FF', area: true }], ariaLabel: '일별 유입유량 추세' }) + '</div>';
      html += '<div class="domain-note">유입유량은 설계용량 대비 ' + f(w.capacityPct, 1) + '%로 운전되고 있습니다. ' + (w.capacityPct > 90 ? '설계용량에 근접하므로 고유량 시 저류 여유와 펌프 예비기를 확인하세요.' : '설계 범위 내에서 안정적으로 운영 중입니다.') + '</div>';
    } else if (group === 'water') {
      html = '<div class="mini-grid">';
      dom.water.params.forEach(function (p) {
        var cls = p.exceedDays > 0 ? 'is-danger' : (p.avgRatio !== null && p.avgRatio >= 85 ? 'is-caution' : 'is-good');
        html += mini(p.label, f(p.avg, p.dec), p.unit, cls, '기준 ' + p.limit + '의 ' + f(p.avgRatio, 0) + '% · 효율 ' + f(p.eff, 1) + '%' + (p.exceedDays ? ' · 초과 ' + p.exceedDays + '일' : ''));
      });
      html += mini('방류 pH', f(dom.water.ph.avg, 2), 'pH', dom.water.ph.exceedDays ? 'is-danger' : 'is-good', '범위 ' + f(dom.water.ph.min, 2) + '~' + f(dom.water.ph.max, 2) + ' (기준 ' + dom.water.ph.limitMin + '~' + dom.water.ph.limitMax + ')');
      html += mini('수질 준수율', f(dom.water.compliancePct, 1), '%', dom.water.exceedDaysTotal ? 'is-caution' : 'is-good', '기준 초과 ' + dom.water.exceedDaysTotal + '일');
      html += mini('기준 초과 항목', fi(dom.water.exceedEntries), '건', dom.water.exceedEntries ? 'is-danger' : 'is-good', '관리기준 초과 누적');
      html += '</div>';
      var dl = A.daily.map(function (d) { return d.date.slice(5); });
      html += '<div class="domain-chart"><h3>일별 방류 COD (mg/L) · 관리기준 ' + lim.codOut + '</h3>' +
        SE.Charts.line({ width: 760, height: 220, labels: dl, series: [{ name: '방류 COD', values: A.daily.map(function (d) { return d.codOut; }), color: '#F05260', area: true }], limit: { value: lim.codOut, label: '관리기준 ' + lim.codOut, color: '#F4B74B' }, ariaLabel: '일별 방류 COD' }) + '</div>';
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>항목</th><th class="num">평균</th><th class="num">최대</th><th class="num">관리기준</th><th class="num">기준대비</th><th class="num">처리효율</th><th class="num">초과일수</th></tr></thead><tbody>';
      dom.water.params.forEach(function (p) {
        html += '<tr><td>' + e(p.label) + '</td><td class="num">' + f(p.avg, p.dec) + '</td><td class="num">' + f(p.max, p.dec) + '</td><td class="num">' + p.limit + '</td><td class="num">' + f(p.avgRatio, 1) + '%</td><td class="num">' + f(p.eff, 1) + '%</td><td class="num">' + p.exceedDays + '</td></tr>';
      });
      html += '<tr><td>방류 pH</td><td class="num">' + f(dom.water.ph.avg, 2) + '</td><td class="num">' + f(dom.water.ph.max, 2) + '</td><td class="num">' + dom.water.ph.limitMin + '~' + dom.water.ph.limitMax + '</td><td class="num">—</td><td class="num">—</td><td class="num">' + dom.water.ph.exceedDays + '</td></tr>';
      html += '</tbody></table></div>';
      html += '<div class="domain-note">처리효율 = (유입 가중평균 − 방류 가중평균) ÷ 유입 가중평균 × 100 · 가중치: 일 유입유량 · 관리기준은 가상 시연용 기준입니다.</div>';
    } else if (group === 'chemical') {
      var c = dom.chemical;
      html += '<div class="mini-grid">' +
        mini('PAC 사용량', f(c.pacSum, 1), 'kg', '', '일평균 ' + f(c.pacAvg, 1) + ' kg/d · ' + fi(c.prices.pac) + '원/kg') +
        mini('NaOH 사용량', f(c.naohSum, 1), 'kg', '', '일평균 ' + f(c.naohAvg, 1) + ' kg/d · ' + fi(c.prices.naoh) + '원/kg') +
        mini('고분자 사용량', f(c.polymerSum, 1), 'kg', '', '일평균 ' + f(c.polymerAvg, 1) + ' kg/d · ' + fi(c.prices.polymer) + '원/kg') +
        mini('약품 원단위', f(c.unit, 4), 'kg/m³', '', f(c.unitG, 1) + ' g/m³ · 전월비 ' + (c.momUnit === null ? '—' : ((c.momUnit > 0 ? '+' : '') + c.momUnit.toFixed(1) + '%'))) +
        mini('추정 약품비', fi(c.cost), '원', '', '기간 합계 (가상 단가)') +
        '</div>';
      html += '<div class="domain-chart"><h3>월별 약품 사용량 (kg)</h3>' + SE.Charts.bars({ width: 760, height: 240, labels: monthlyLabels(A.monthly), series: [
        { name: 'PAC', values: A.monthly.map(function (m) { return m.pac; }), color: '#F4B74B' },
        { name: 'NaOH', values: A.monthly.map(function (m) { return m.naoh; }), color: '#35D9FF' },
        { name: '고분자', values: A.monthly.map(function (m) { return m.polymer; }), color: '#F05260' }
      ], ariaLabel: '월별 약품 사용량' }) + '</div>';
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>월</th><th class="num">PAC (kg)</th><th class="num">NaOH (kg)</th><th class="num">고분자 (kg)</th><th class="num">합계 (kg)</th><th class="num">원단위 (kg/m³)</th><th class="num">약품비 (원)</th></tr></thead><tbody>';
      A.monthly.slice(-12).forEach(function (m) {
        html += '<tr><td>' + e(m.key) + '</td><td class="num">' + f(m.pac, 1) + '</td><td class="num">' + f(m.naoh, 1) + '</td><td class="num">' + f(m.polymer, 1) + '</td><td class="num">' + f(m.chemTotal, 1) + '</td><td class="num">' + f(m.chemUnit, 4) + '</td><td class="num">' + fi(m.chemCost) + '</td></tr>';
      });
      html += '</tbody></table></div><div class="domain-note">약품 원단위(kg/m³) = 약품 사용량(kg) ÷ 유입유량(m³). 단가는 가상 시연용 단가(PAC 380 · NaOH 520 · 고분자 2,800원/kg)입니다.</div>';
    } else if (group === 'sludge') {
      var s = dom.sludge;
      html += '<div class="mini-grid">' +
        mini('슬러지 발생량', fi(s.sum), 'kg', '', '일평균 ' + fi(s.avg) + ' kg/d') +
        mini('일 최대 발생량', fi(s.max), 'kg/d') +
        mini('슬러지 원단위', f(s.unit, 3), 'kg/m³', '', '전월비 ' + (s.momUnit === null ? '—' : ((s.momUnit > 0 ? '+' : '') + s.momUnit.toFixed(1) + '%'))) +
        mini('평균 함수율', f(s.moistureAvg, 1), '%', (s.moistureAvg !== null && s.moistureAvg > A.site.base.sludgeMoisture + 1.5 ? 'is-caution' : 'is-good'), '기준(가상) ' + A.site.base.sludgeMoisture + '%') +
        mini('추정 처리비', fi(s.cost), '원', '', fi(A.prices.sludge) + '원/kg (가상)') +
        '</div>';
      html += '<div class="domain-chart"><h3>월별 슬러지 발생량 (kg) · 함수율 (%)</h3>' +
        SE.Charts.bars({ width: 760, height: 200, labels: monthlyLabels(A.monthly), series: [{ name: '슬러지 발생량', values: A.monthly.map(function (m) { return m.sludge; }), color: '#a8323f' }], ariaLabel: '월별 슬러지 발생량' }) +
        '<div style="height:8px"></div>' +
        SE.Charts.line({ width: 760, height: 180, labels: monthlyLabels(A.monthly), series: [{ name: '평균 함수율 (%)', values: A.monthly.map(function (m) { return m.sludgeMoisture; }), color: '#35D9FF' }], ariaLabel: '월별 슬러지 함수율' }) +
        '</div>';
    } else if (group === 'air') {
      var a = dom.air;
      html += '<div class="mini-grid">' +
        mini('악취농도 평균', f(a.odorAvg, 0), 'ppm', (a.odorAvg !== null && a.odorAvg > a.odorLimit * 0.85 ? 'is-caution' : 'is-good')) +
        mini('악취농도 최대', f(a.odorMax, 0), 'ppm', (a.odorMax !== null && a.odorMax > a.odorLimit ? 'is-danger' : ''), '관리기준 ' + a.odorLimit + ' ppm') +
        mini('기준 초과일', fi(a.exceedDays), '일', a.exceedDays ? 'is-danger' : 'is-good') +
        mini('악취 준수율', f(a.compliancePct, 1), '%') +
        mini('탈취제 사용량', f(a.deodorSum, 1), 'kg', '', '원단위 ' + f(a.deodorUnit, 4) + ' kg/m³') +
        '</div>';
      html += '<div class="domain-chart"><h3>월별 악취농도 (ppm) · 관리기준 ' + a.odorLimit + '</h3>' + SE.Charts.line({ width: 760, height: 210, labels: monthlyLabels(A.monthly), series: [
        { name: '평균', values: A.monthly.map(function (m) { return m.odor; }), color: '#F4B74B', area: true },
        { name: '최대', values: A.monthly.map(function (m) { return m.odorMax; }), color: '#F05260' }
      ], limit: { value: a.odorLimit, label: '기준 ' + a.odorLimit + ' ppm', color: '#F05260' }, ariaLabel: '월별 악취농도' }) + '</div>';
      html += '<div class="domain-note">대기방지 모듈은 악취농도(ppm)와 탈취제 사용량을 추적합니다. 기준 초과가 발생하면 포집 덕트·탈취 설비와 탈취제 주입량을 확인하세요.</div>';
    } else if (group === 'equipment') {
      var eq = dom.equipment;
      html += '<div class="mini-grid">' +
        mini('기간 내 이력', fi(eq.total), '건') +
        mini('위험 이력', fi(eq.danger), '건', eq.danger ? 'is-danger' : 'is-good') +
        mini('주의 이력', fi(eq.caution), '건', eq.caution ? 'is-caution' : '') +
        mini('점검중', fi(eq.open), '건', eq.open ? 'is-caution' : 'is-good') +
        mini('누적 정지시간', f(eq.downtimeSum, 1), 'h') +
        '</div>';
      if (!eq.events.length) html += '<div class="empty-state">선택 기간에 등록된 설비·고장 이력이 없습니다.</div>';
      else {
        html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>일자</th><th>설비</th><th>분류</th><th class="wrap">문제·증상</th><th>심각도</th><th class="num">정지(h)</th><th class="wrap">조치</th><th>상태</th></tr></thead><tbody>';
        eq.events.forEach(function (ev) {
          var sevCls = ev.severity === '위험' ? 'sev-danger' : ev.severity === '주의' ? 'sev-caution' : 'sev-caution';
          html += '<tr><td>' + e(ev.date) + '</td><td>' + e(ev.equipment) + '</td><td>' + e(ev.category) + '</td><td class="wrap">' + e(ev.issue) + '</td>' +
            '<td><span class="sev ' + sevCls + '">' + e(ev.severity) + '</span></td><td class="num">' + f(ev.downtimeH, 1) + '</td><td class="wrap">' + e(ev.action) + '</td>' +
            '<td>' + (ev.status === '점검중' ? '<span class="badge badge-amber">점검중</span>' : '<span class="badge badge-navy">조치완료</span>') + '</td></tr>';
        });
        html += '</tbody></table></div>';
      }
      html += '<div class="domain-note">' + e(eq.note) + ' 업로드 데이터의 전력·수질 이상 징후와 함께 설비 이력을 교차 확인하는 용도입니다.</div>';
    } else if (group === 'energy') {
      var en = dom.energy;
      html += '<div class="mini-grid">' +
        mini('전력 사용량', fi(en.sum), 'kWh', '', '일평균 ' + fi(en.avg) + ' kWh/d') +
        mini('일 최대 전력', fi(en.max), 'kWh/d', '', en.maxDate ? e(en.maxDate) + ' 발생' : '') +
        mini('전력 원단위', f(en.unit, 3), 'kWh/m³', '', '전월비 ' + (en.momUnit === null ? '—' : ((en.momUnit > 0 ? '+' : '') + en.momUnit.toFixed(1) + '%'))) +
        mini('추정 전력비', fi(en.cost), '원', '', e(String(A.prices.power)) + '원/kWh (가상)') +
        '</div>';
      html += '<div class="domain-chart"><h3>월별 전력 사용량 (kWh)</h3>' + SE.Charts.bars({ width: 760, height: 200, labels: monthlyLabels(A.monthly), series: [{ name: '전력 사용량', values: A.monthly.map(function (m) { return m.power; }), color: '#35D9FF' }], ariaLabel: '월별 전력 사용량' }) +
        '<div style="height:8px"></div>' + SE.Charts.line({ width: 760, height: 180, labels: monthlyLabels(A.monthly), series: [{ name: '전력 원단위 (kWh/m³)', values: A.monthly.map(function (m) { return m.powerUnit; }), color: '#F05260' }], ariaLabel: '월별 전력 원단위' }) + '</div>';
      html += '<div class="domain-note">전력 원단위(kWh/m³) = 전력 사용량(kWh) ÷ 유입유량(m³). 송풍기·펌프가 주요 소비원이며, 원단위 상승 시 DO 연동 제어와 비피크 시간대 운전을 검토하세요.</div>';
    }
    return html;
  }

  function renderDomain() {
    var tabs = document.getElementById('domainTabs');
    var body = document.getElementById('domainBody');
    var sub = document.getElementById('domainSub');
    var titleEl = document.getElementById('domainTitle');
    if (!tabs || !body || !S.analysis) return;
    var A = S.analysis;
    var cur = S.settings.domainTab;
    if (A.site.id === 'E' && SE.MAGOK) {
      if (titleEl) titleEl.textContent = '마곡사업소 DP2파트 — 6대 분야 · 안전밸브 · LOTO · 설비·도면';
      if (!SE.MAGOK.hasTab(cur)) cur = 'air';
      tabs.innerHTML = SE.MAGOK.tabs.map(function (g) {
        return '<button type="button" role="tab" aria-selected="' + (g.id === cur) + '" class="dtab' + (g.id === cur ? ' is-active' : '') + '" data-group="' + g.id + '">' + e(g.label) + '</button>';
      }).join('');
      if (sub) sub.textContent = A.site.name + ' · E-ENGINE DP2 6대 분야 · 안전밸브 18개소 · LOTO 함 6개소 · 설비·도면 · ' + A.range.label + ' · ' + A.n + '일';
      body.innerHTML = SE.MAGOK.renderTab(cur);
      markDomainClickables();
      return;
    }
    if (titleEl) titleEl.textContent = '7대 분야 운영 현황';
    if (!SE.GROUPS.some(function (g) { return g.id === cur; })) cur = 'wastewater';
    tabs.innerHTML = SE.GROUPS.map(function (g) {
      return '<button type="button" role="tab" aria-selected="' + (g.id === cur) + '" class="dtab' + (g.id === cur ? ' is-active' : '') + '" data-group="' + g.id + '">' + e(g.label) + '</button>';
    }).join('');
    if (sub) sub.textContent = A.site.name + ' · ' + A.range.label + ' · ' + A.n + '일 · ' + (A.source.type === 'upload' ? '업로드 데이터' : (A.source.type === 'real' ? '실데이터 매핑 · IWAP 7,744값' : '전국 통합 관제 데모(가상)'));
    body.innerHTML = buildDomainHtml(cur);
    markDomainClickables();
  }

  function renderCompare() {
    var el = document.getElementById('comparePanel');
    if (!el || !S.comparison || !S.comparison.length) return;
    var rangeLabel = S.comparison[0].analysis.range.label;
    var curId = S.settings.site;
    var rows = S.comparison.map(function (c) {
      var A = c.analysis, d = A.domain;
      var st = SE.Analytics.assessStatus(A);
      return '<tr data-site-pick="' + e(c.site.id) + '"' + (c.site.id === curId ? ' class="is-sel"' : '') + ' title="눌러서 ' + e(c.site.name) + ' 현장으로 전환"><td><b>' + e(c.site.name) + '</b> <span class="muted small">' + e(c.site.type) + '</span></td>' +
        '<td>' + (A.source.type === 'upload' ? '업로드' : (A.source.type === 'real' ? '실측 매핑' : '데모(가상)')) + '</td>' +
        '<td class="num">' + fi(d.wastewater.inflowAvg) + '</td>' +
        '<td class="num">' + f(A.eff.cod.pct, 1) + '</td>' +
        '<td class="num">' + f(A.fields.codOut.mean, 1) + '</td>' +
        '<td class="num">' + f(A.eff.toc.pct, 1) + '</td>' +
        '<td class="num">' + f(d.chemical.unit, 4) + '</td>' +
        '<td class="num">' + f(d.energy.unit, 3) + '</td>' +
        '<td class="num">' + d.water.exceedDaysTotal + '</td>' +
        '<td class="num">' + A.anomalies.episodes.length + '</td>' +
        '<td><span class="sev ' + (st.status === 'danger' ? 'sev-danger' : st.status === 'caution' ? 'sev-caution' : '') + '" style="' + (st.status === 'normal' ? 'color:#8feaf2;background:rgba(25,199,216,.12);border:1px solid rgba(25,199,216,.35)' : '') + '">' + SE.STATUS[st.status].label + '</span></td></tr>';
    }).join('');
    var effs = S.comparison.map(function (c) { return c.analysis.eff.cod.pct; });
    var bars = S.comparison.map(function (c) {
      var v = c.analysis.eff.cod.pct;
      var w = v === null ? 0 : SE.clamp((v - 80) / 20 * 100, 4, 100);
      return '<div class="cb-row' + (c.site.id === curId ? ' is-cur' : '') + '" data-site-pick="' + e(c.site.id) + '" title="눌러서 ' + e(c.site.name) + ' 현장으로 전환"><span class="cb-l">' + e(c.site.id) + '</span><div class="cb-track"><div class="cb-fill" style="width:' + w.toFixed(1) + '%"></div></div><span class="cb-v">' + f(v, 1) + '%</span></div>';
    }).join('');
    el.innerHTML =
      '<div class="panel-head"><div class="ph-title"><h2>현장 간 비교 분석</h2><span class="ph-sub">마곡사업소 DP2파트(실측 매핑) + 전국 통합 관제 데모 B~D(가상) · 동일 기간(' + e(rangeLabel) + ') · 표에서 현재 현장 강조</span></div>' +
      '<button type="button" class="btn btn-sm btn-cyan" data-act="compare-report" data-testid="go-compare-report">현장 비교 리포트 만들기</button></div>' +
      '<div class="compare-grid"><div class="table-wrap"><table class="data-table"><thead><tr><th>사업장</th><th>데이터</th><th class="num">유입유량<br>(m³/d)</th><th class="num">COD 효율<br>(%)</th><th class="num">방류 COD<br>(mg/L)</th><th class="num">TOC 효율<br>(%)</th><th class="num">약품 원단위<br>(kg/m³)</th><th class="num">전력 원단위<br>(kWh/m³)</th><th class="num">기준초과<br>(일)</th><th class="num">이상<br>에피소드</th><th>상태</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div><div class="bars3d-title"><span>COD 처리효율 비교 (%)</span><span>80~100% 구간</span></div><div class="compare-bars" role="img" aria-label="사업장별 COD 처리효율 비교">' + bars + '</div></div></div>';
  }

  /* ============================================================
     MODULE 01. EXCEL UPLOAD
     ============================================================ */
  function uploadSiteOptions(selected) {
    return '<option value="">현장 미지정</option>' + SE.SITES.map(function (s) {
      return '<option value="' + s.id + '"' + (selected === s.id ? ' selected' : '') + '>' + e(s.name) + '(' + e(s.type) + ')</option>';
    }).join('');
  }

  function uploadPreviewHtml(item) {
    var built = SE.Mapping.buildRecords(item.headers, item.rows, item.mapping);
    var iss = built.issues;
    var mappedCount = item.mapping.filter(function (m) { return !!m.field; }).length;
    var head = item.headers.map(function (h, i) {
      var m = item.mapping[i];
      return '<th>' + e(h) + (m && m.field ? ' <span style="color:#8feaf2">→ ' + e(fieldLabel(m.field)) + '</span>' : ' <span class="muted">→ 무시</span>') + '</th>';
    }).join('');
    var rowsHtml = '';
    var previewRows = item.rows.slice(0, 8);
    previewRows.forEach(function (r) {
      rowsHtml += '<tr>' + item.headers.map(function (_, ci) {
        var v = r[ci];
        var txt = (v === null || v === undefined) ? '' : String(v);
        if (typeof v === 'string' && txt.length > 60) txt = txt.slice(0, 60) + '…';
        return '<td>' + e(txt) + '</td>';
      }).join('') + '</tr>';
    });
    var issues = '';
    issues += '<span class="issue-chip ok">분석 가능 ' + fi(iss.usedRows) + '행</span>';
    issues += '<span class="issue-chip ' + (iss.invalidDateCount ? 'bad' : '') + '">날짜 오류 ' + iss.invalidDateCount + '건</span>';
    issues += '<span class="issue-chip ' + (iss.invalidNumberCount ? 'warn' : '') + '">숫자 오류 ' + iss.invalidNumberCount + '건</span>';
    issues += '<span class="issue-chip ' + (iss.duplicateCount ? 'warn' : '') + '">중복 날짜 ' + iss.duplicateCount + '건</span>';
    issues += '<span class="issue-chip ' + (iss.missingCells ? 'warn' : '') + '">결측 셀 ' + iss.missingCells + '개</span>';
    issues += '<span class="issue-chip">매핑 열 ' + mappedCount + '/' + item.headers.length + '</span>';
    return '<div class="preview-wrap"><div class="issue-row">' + issues + '</div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr>' + head + '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '<div class="table-note">상위 ' + previewRows.length + '행 표시 · 전체 ' + fi(item.rowCount) + '행 × ' + item.colCount + '열 · ' + (item.storage === 'idb' ? 'IndexedDB' : item.storage === 'local' ? 'localStorage' : '메모리') + ' 저장' +
      (item.ruleApplied ? ' · 저장된 매핑 규칙 “' + e(item.ruleApplied) + '” 자동 적용' : '') + '</div></div>';
  }

  function renderUploadCard(entry) {
    var item = S.uploads[entry.id];
    if (!item) return '';
    var appliedSites = Object.keys(S.settings.siteData).filter(function (sid) { return S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === entry.id; });
    var isOpen = !!S.previewOpen[entry.id];
    var siteGuess = (S.settings.siteData[S.settings.site] && S.settings.siteData[S.settings.site].uploadId === entry.id) ? S.settings.site : (item.siteId || '');
    return '<div class="up-card' + (appliedSites.length ? ' is-applied' : '') + '" data-upload-card="' + entry.id + '">' +
      '<div class="up-top"><div class="up-name"><span class="file-ico">' + e(String(item.kind || '').toUpperCase()) + '</span>' + e(item.fileName) + ' <span class="muted">›</span> ' + e(item.sheetName) +
      (appliedSites.length ? ' <span class="badge badge-cyan">' + e(appliedSites.join(',')) + '사업장 적용됨</span>' : '') + '</div>' +
      '<div class="mod-badges">' + (item.ruleApplied ? '<span class="badge badge-cyan">규칙 자동적용</span>' : '') + '<span class="badge badge-navy">' + fi(item.rowCount) + '행 × ' + item.colCount + '열</span></div></div>' +
      '<div class="up-meta"><span>업로드 ' + e(item.uploadedAt) + '</span><span>시트 ' + (item.sheetIndex + 1) + '/' + item.sheetCount + '</span>' +
      '<span>' + (item.siteId ? ('대상 ' + e(item.siteId) + '사업장') : '현장 미지정') + '</span>' +
      '<span>' + (item.storage === 'idb' ? 'IndexedDB' : item.storage === 'local' ? 'localStorage' : '메모리') + '</span></div>' +
      '<div class="up-actions">' +
      '<button type="button" class="btn btn-sm btn-ghost" data-up-act="preview" data-id="' + entry.id + '">' + (isOpen ? '미리보기 닫기' : '데이터 미리보기') + '</button>' +
      '<button type="button" class="btn btn-sm" data-up-act="map" data-id="' + entry.id + '">SMART MAPPING</button>' +
      '<select data-up-site="' + entry.id + '" aria-label="적용 현장 선택">' + uploadSiteOptions(siteGuess) + '</select>' +
      '<button type="button" class="btn btn-sm btn-cyan" data-up-act="apply" data-id="' + entry.id + '" data-testid="upload-apply">현장에 적용</button>' +
      '<button type="button" class="btn btn-sm btn-danger-ghost" data-up-act="delete" data-id="' + entry.id + '">삭제</button>' +
      '</div>' + (isOpen ? uploadPreviewHtml(item) : '') + '</div>';
  }

  function renderUpload() {
    var body = document.getElementById('uploadBody');
    if (!body) return;
    var virtualCards = SE.SITES.map(function (site) {
      var ov = S.settings.siteData[site.id];
      var applied = ov && S.uploads[ov.uploadId];
      return '<div class="vcard"><div class="vcard-top"><b>' + e(site.name) + ' · ' + e(site.type) + '</b><span class="vtype">' + (site.real ? '실측 매핑' : '전국 통합 관제 데모') + '</span></div>' +
        '<p>' + e(site.desc) + '<br>설계용량 ' + fi(site.designFlow) + ' m³/d · ' + e(site.region) + '</p>' +
        '<div class="mod-badges">' + (applied ? '<span class="badge badge-cyan">업로드 데이터 적용중</span>' : (site.real ? '<span class="badge badge-cyan badge-dot">실데이터 매핑 · ' + e(site.name + ' (E-ENGINE DP2)') + '</span>' : '<span class="badge badge-amber badge-dot">전국 통합 관제 데모 · 가상 데이터</span>')) +
        '<button type="button" class="btn btn-sm" data-goto-site="' + site.id + '">대시보드에서 보기</button></div></div>';
    }).join('');
    var entries = S.uploadIndex.slice().sort(function (a, b) { return (b.uploadedTs || 0) - (a.uploadedTs || 0); });
    var listHtml = entries.length ? '<div class="upload-list">' + entries.map(renderUploadCard).join('') + '</div>'
      : '<div class="empty-state">아직 업로드한 파일이 없습니다. 위 영역에 .xlsx · .xls · .csv 파일을 끌어다 놓거나 눌러서 선택하세요.<br>여러 시트가 있는 엑셀은 시트별로 자동 인식됩니다.</div>';
    body.innerHTML =
      '<div class="dropzone" id="uploadDrop" role="button" tabindex="0" aria-label="엑셀 또는 CSV 파일 업로드">' +
        '<div class="dz-ico"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg></div>' +
        '<div class="dz-title">엑셀 · CSV 파일을 여기에 끌어다 놓거나 클릭하세요</div>' +
        '<div class="dz-sub">.xlsx · .xls · .csv 다중 파일 업로드 · 여러 시트 자동 인식 · 한글 시트명/열 이름 · 브라우저 내장 파서(오프라인)</div>' +
        '<input type="file" id="uploadFileInput" accept=".xlsx,.xls,.csv" multiple hidden>' +
      '</div>' +
      '<div class="section-title">기본 탑재 데이터 <small>마곡사업소 DP2파트 = IWAP·IRP·E-ENGINE 실데이터 매핑 · B~D = 전국 통합 관제 데모(가상) · 실제 회사 데이터 아님</small></div>' +
      '<div class="virtual-grid">' + virtualCards + '</div>' +
      '<div class="section-title">업로드 이력 <small>' + entries.length + '개 시트 · IndexedDB/localStorage 저장 · 새로고침 후에도 유지</small></div>' + listHtml;
  }

  function guessSiteWrap(text) {
    // 더 명확한 규칙: 파일/시트명에 E/B/C/D 또는 지역명이 있으면 매핑 (A는 중복 현장 제거로 E로 승계)
    var s = String(text || '');
    if (/마곡/.test(s)) return 'E';
    if (/구미/.test(s)) return 'B';
    if (/평택/.test(s)) return 'C';
    if (/청주/.test(s)) return 'D';
    var m = s.match(/(?:^|[^A-Za-z0-9])([ABCDE])(?:[^A-Za-z0-9]|$)/i);
    if (m) { var g = m[1].toUpperCase(); return g === 'A' ? 'E' : g; }
    return null;
  }

  async function handleFiles(fileList, opts) {
    opts = opts || {};
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    var created = [];
    for (var fi2 = 0; fi2 < files.length; fi2++) {
      var file = files[fi2];
      try {
        var res = await SE.XLSX.parseFile(file);
        var sheets = res.sheets || [];
        var kept = 0;
        for (var si = 0; si < sheets.length; si++) {
          var sh = sheets[si];
          if (!sh.headers || !sh.headers.length) continue;
          if (sh.empty && sheets.length > 1) continue;
          var mapping = SE.Mapping.autoMap(sh.headers, sh.dataRows);
          var match = SE.Mapping.findMatchingRule(sh.headers, S.rules);
          var ruleName = null;
          if (match) { mapping = SE.Mapping.applyRuleToMapping(mapping, match.rule); ruleName = match.rule.name; }
          var item = {
            id: SE.uid('up'), fileName: file.name, fileSize: file.size, kind: res.kind,
            sheetName: sh.name, sheetIndex: si, sheetCount: sheets.length,
            headers: sh.headers, rows: sh.dataRows, rowCount: sh.rowCount, colCount: sh.colCount,
            uploadedAt: SE.nowStr(), uploadedTs: Date.now() + si,
            siteId: guessSiteWrap(file.name + ' ' + sh.name), mapping: mapping, ruleApplied: ruleName,
            warnings: res.warnings || [], headerRowIndex: sh.headerRowIndex
          };
          var storage = await saveUpload(item);
          S.uploads[item.id] = item;
          S.uploadIndex.push({
            id: item.id, fileName: item.fileName, sheetName: item.sheetName, sheetIndex: item.sheetIndex, sheetCount: item.sheetCount,
            rowCount: item.rowCount, colCount: item.colCount, uploadedAt: item.uploadedAt, uploadedTs: item.uploadedTs,
            siteId: item.siteId, kind: item.kind, ruleApplied: ruleName, storage: storage
          });
          created.push(item); kept++;
        }
        if (!kept) toast(file.name + ': 분석 가능한 시트가 없습니다.', 'err');
        (res.warnings || []).forEach(function (w) { toast(w, 'info'); });
      } catch (err) {
        console.warn('[SUVIOL E-ENGINE] 파일 처리 오류(사용자 입력)', err && err.message ? err.message : err);
        toast('파일 처리 실패: ' + file.name + ' — ' + (err && err.message ? err.message : String(err)), 'err');
      }
    }
    saveIndex();
    var hi = document.getElementById('headerFileInput'); if (hi) hi.value = '';
    if (created.length) {
      S.currentUploadId = created[0].id;
      S.previewOpen[created[0].id] = true;
      S.aiGemini = null;
      toast(created.length + '개 시트를 인식했습니다. SMART MAPPING에서 열 매핑을 확인하세요.', 'ok');
      if (opts.goMapping) setModule('mapping');
      renderAll();
      if (opts.goMapping) { setModule('mapping'); }
    } else {
      renderAll();
    }
  }

  function applyUploadToSite(uploadId, siteId) {
    var item = S.uploads[uploadId];
    if (!item || !siteId || !SE.SITE_MAP[siteId]) { toast('적용할 현장을 선택하세요.', 'err'); return; }
    item.siteId = siteId;
    S.settings.siteData[siteId] = { uploadId: uploadId };
    S.settings.site = siteId;
    saveSettings();
    saveUpload(item);
    recompute();
    renderAll();
    initFacility();
    updateFacilityView();
    var idxEntry = S.uploadIndex.filter(function (x) { return x.id === uploadId; })[0];
    if (idxEntry) { idxEntry.siteId = siteId; saveIndex(); }
    toast(siteId + '사업장에 “' + item.fileName + ' · ' + item.sheetName + '” 데이터를 적용했습니다.', 'ok');
  }

  function deleteUpload(id) {
    var item = S.uploads[id];
    if (!item) return;
    showModal({
      title: '업로드 데이터 삭제',
      body: '“' + e(item.fileName) + ' · ' + e(item.sheetName) + '” 데이터를 삭제할까요?<br>이 데이터를 사용 중인 사업장은 가상 시연 데이터로 되돌아갑니다.',
      buttons: [
        { label: '취소', cls: 'btn-ghost' },
        { label: '삭제', cls: 'btn-red', testid: 'modal-confirm-delete', onClick: function () {
          deleteUploadStorage(id);
          delete S.uploads[id]; delete S.previewOpen[id];
          S.uploadIndex = S.uploadIndex.filter(function (x) { return x.id !== id; });
          Object.keys(S.settings.siteData).forEach(function (sid) {
            if (S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === id) delete S.settings.siteData[sid];
          });
          if (S.currentUploadId === id) S.currentUploadId = null;
          saveIndex(); saveSettings();
          recompute(); renderAll();
          toast('삭제했습니다. 해당 현장은 가상 시연 데이터로 되돌아갔습니다.', 'ok');
        } }
      ]
    });
  }

  /* ============================================================
     MODULE 02. SMART MAPPING
     ============================================================ */
  function renderMapping() {
    var body = document.getElementById('mappingBody');
    if (!body) return;
    var ids = Object.keys(S.uploads);
    if (!ids.length) {
      body.innerHTML = '<div class="empty-state">매핑할 업로드 데이터가 없습니다.<br>먼저 엑셀·CSV 파일을 업로드하세요.<br><button type="button" class="btn btn-red" data-goto="upload">엑셀 업로드로 이동</button></div>';
      return;
    }
    if (!S.currentUploadId || !S.uploads[S.currentUploadId]) {
      ids.sort(function (a, b) { return (S.uploads[b].uploadedTs || 0) - (S.uploads[a].uploadedTs || 0); });
      S.currentUploadId = ids[0];
    }
    var item = S.uploads[S.currentUploadId];
    var built = SE.Mapping.buildRecords(item.headers, item.rows, item.mapping);
    var iss = built.issues;
    var mappedCount = item.mapping.filter(function (m) { return !!m.field; }).length;
    var hasDate = item.mapping.some(function (m) { return m.field === 'date'; });
    var hasNumeric = item.mapping.some(function (m) { return m.field && m.field !== 'date'; });
    var appliedHere = Object.keys(S.settings.siteData).filter(function (sid) { return S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === item.id; });

    var toolbar = '<div class="map-toolbar">' +
      '<label class="small muted" for="mapUploadSelect">매핑할 데이터</label>' +
      '<select id="mapUploadSelect" class="map-select" data-testid="map-upload-select">' + ids.sort(function (a, b) { return (S.uploads[b].uploadedTs || 0) - (S.uploads[a].uploadedTs || 0); }).map(function (id2) {
        var it = S.uploads[id2];
        return '<option value="' + id2 + '"' + (id2 === item.id ? ' selected' : '') + '>' + e(it.fileName) + ' › ' + e(it.sheetName) + ' (' + it.rowCount + '행)</option>';
      }).join('') + '</select>' +
      '<span class="badge badge-navy">' + mappedCount + ' / ' + item.headers.length + '열 매핑</span>' +
      (item.ruleApplied ? '<span class="badge badge-cyan">규칙 자동적용: ' + e(item.ruleApplied) + '</span>' : '') +
      (appliedHere.length ? '<span class="badge badge-cyan">' + e(appliedHere.join(',')) + '사업장 적용됨</span>' : '') +
      '</div>';

    var rowsHtml = '';
    item.mapping.forEach(function (m, idx) {
      var confCls = m.confidence >= 0.85 ? 'conf-hi' : m.confidence >= 0.6 ? 'conf-mid' : m.confidence > 0 ? 'conf-low' : 'conf-none';
      var confTxt = m.confidence >= 0.85 ? '높음' : m.confidence >= 0.6 ? '보통' : m.confidence > 0 ? '낮음' : '없음';
      var samples = [];
      for (var r = 0; r < Math.min(item.rows.length, 12) && samples.length < 3; r++) {
        var v = item.rows[r] ? item.rows[r][idx] : null;
        if (v !== null && v !== undefined && String(v).trim() !== '') samples.push(String(v));
      }
      rowsHtml += '<tr data-map-row="' + idx + '">' +
        '<td><span class="src-h">' + e(m.header) + '</span>' + (m.unit ? '<span class="src-unit">(' + e(m.unit) + ')</span>' : '') + '</td>' +
        '<td class="sample" title="' + e(samples.join(', ')) + '">' + e(samples.join(', ') || '—') + '</td>' +
        '<td><select data-map-select="' + idx + '" aria-label="' + e(m.header) + ' 표준 항목 선택">' + fieldOptionsHtml(m.field) + '</select>' +
        (m.unitNote ? '<span class="unit-warn">⚠ ' + e(m.unitNote) + '</span>' : '') + '</td>' +
        '<td><span class="conf ' + confCls + '">' + confTxt + '</span> <span class="small muted">' + e(m.reason) + '</span></td>' +
        '</tr>';
    });

    var sampleRecs = built.records.slice(0, 5);
    var mappedFields = built.fields;
    var sampleTable = '';
    if (sampleRecs.length && hasDate && hasNumeric) {
      sampleTable = '<div class="table-wrap"><table class="data-table"><thead><tr><th>날짜</th>' + mappedFields.map(function (fid) { return '<th class="num">' + e(fieldLabel(fid)) + ' <span class="muted">' + e(fieldUnit(fid)) + '</span></th>'; }).join('') + '</tr></thead><tbody>' +
        sampleRecs.map(function (r) {
          return '<tr><td>' + e(r.date) + '</td>' + mappedFields.map(function (fid) {
            var v = r[fid];
            return '<td class="num">' + (v === null || v === undefined ? '—' : f(v, fieldDec(fid))) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    }

    var issueChips = '<div class="issue-row">' +
      '<span class="issue-chip ok">분석 가능 ' + fi(iss.usedRows) + '행</span>' +
      '<span class="issue-chip ' + (iss.invalidDateCount ? 'bad' : '') + '">날짜 오류 ' + iss.invalidDateCount + '건' + (iss.invalidDateSamples.length ? ' (' + e(iss.invalidDateSamples.map(function (x) { return x.value; }).join(', ')) + ')' : '') + '</span>' +
      '<span class="issue-chip ' + (iss.invalidNumberCount ? 'warn' : '') + '">숫자 오류 ' + iss.invalidNumberCount + '건' + (iss.invalidNumberSamples.length ? ' (' + e(iss.invalidNumberSamples.slice(0, 2).map(function (x) { return x.value; }).join(', ')) + ')' : '') + '</span>' +
      '<span class="issue-chip ' + (iss.duplicateCount ? 'warn' : '') + '">중복 날짜 ' + iss.duplicateCount + '건' + (iss.duplicates.length ? ' (' + e(iss.duplicates.slice(0, 3).join(', ')) + ')' : '') + '</span>' +
      '<span class="issue-chip ' + (iss.missingCells ? 'warn' : '') + '">결측 셀 ' + iss.missingCells + '개</span>' +
      '<span class="issue-chip ' + (iss.emptyRows ? 'warn' : '') + '">값 없는 행 ' + iss.emptyRows + '행</span>' +
      '</div>';

    var warnBox = '';
    if (!hasDate) warnBox = '<div class="ai-status err">날짜(측정일자) 열이 매핑되지 않았습니다. 아래 표에서 날짜에 해당하는 열을 “측정일자”로 지정하세요.</div>';
    else if (!hasNumeric) warnBox = '<div class="ai-status err">수치 항목이 하나도 매핑되지 않았습니다. 분석할 항목을 하나 이상 지정하세요.</div>';

    var rulesHtml = S.rules.length ? S.rules.map(function (rule) {
      return '<div class="rule-item"><div><b>' + e(rule.name) + '</b><small>대상 ' + e(rule.siteId ? rule.siteId + '사업장' : '공통') + ' · ' + rule.headers.length + '열 · 저장 ' + e(rule.savedAt) +
        (rule.signature === SE.Mapping.signature(item.headers) ? ' · 현재 헤더와 일치' : '') + '</small></div>' +
        '<div class="up-actions" style="margin-top:0"><button type="button" class="btn btn-sm btn-cyan" data-rule-act="apply" data-rule-id="' + rule.id + '">현재 데이터에 적용</button>' +
        '<button type="button" class="btn btn-sm btn-danger-ghost" data-rule-act="delete" data-rule-id="' + rule.id + '">삭제</button></div></div>';
    }).join('') : '<div class="empty-state">저장된 매핑 규칙이 없습니다. 매핑을 확인한 뒤 [매핑 규칙 저장]을 눌러 같은 양식의 파일에 자동 적용하세요.</div>';

    body.innerHTML = toolbar +
      '<div class="panel" style="margin-bottom:12px"><div class="panel-head"><div class="ph-title"><h2>' + e(item.fileName) + ' › ' + e(item.sheetName) + '</h2>' +
      '<span class="ph-sub">' + fi(item.rowCount) + '행 × ' + item.colCount + '열 · ' + e(item.uploadedAt) + ' · ' + (item.storage === 'idb' ? 'IndexedDB' : 'localStorage') + '</span></div></div>' +
      '<div class="table-wrap"><table class="data-table map-table"><thead><tr><th style="width:22%">원본 열</th><th style="width:16%">샘플 값</th><th style="width:30%">표준 항목 (자동 인식 · 수동 수정)</th><th>인식 근거</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '<div class="up-actions" style="margin-top:10px">' +
      '<button type="button" class="btn btn-sm" data-map-act="auto" data-testid="mapping-auto">자동 매핑 다시 실행</button>' +
      '<input type="text" id="ruleNameInput" class="text-input" style="max-width:220px;min-height:34px;padding:6px 9px" value="' + e(item.fileName.replace(/\.[^.]+$/, '') + (item.siteId ? '_' + item.siteId : '') + '_매핑규칙') + '" aria-label="매핑 규칙 이름">' +
      '<button type="button" class="btn btn-sm btn-red" data-map-act="save-rule" data-testid="mapping-save-rule">매핑 규칙 저장</button>' +
      '<select id="mapSiteSel" class="map-select" aria-label="현장 적용 대상" data-testid="mapping-site-select">' + uploadSiteOptions(appliedHere[0] || item.siteId || S.settings.site) + '</select>' +
      '<button type="button" class="btn btn-sm btn-cyan" data-map-act="apply-site" data-testid="mapping-apply-site">현장에 적용</button>' +
      '</div>' + warnBox + '</div>' +
      '<div class="an-block"><h3>매핑 결과 미리보기 · 데이터 품질</h3>' + issueChips + sampleTable +
      '<div class="table-note">유효 행 ' + iss.usedRows + ' / 전체 ' + iss.totalRows + '행 (중복 날짜는 첫 행만 사용, 날짜 오류 행은 제외) · 결측 셀은 분석 시 해당 값만 제외하고 계산합니다.</div></div>' +
      '<div class="an-block"><h3>저장된 매핑 규칙 <small class="muted" style="font-size:11px;font-weight:500">같은 열 구조의 파일 업로드 시 자동 적용</small></h3><div class="rule-list">' + rulesHtml + '</div></div>';
  }

  async function onMappingSelectChange(sel) {
    var idx = parseInt(sel.getAttribute('data-map-select'), 10);
    var item = S.uploads[S.currentUploadId];
    if (!item || isNaN(idx)) return;
    var field = sel.value || null;
    if (field) {
      // 중복 매핑 해제
      item.mapping.forEach(function (m, i) {
        if (i !== idx && m.field === field) { m.field = null; m.confidence = 0; m.reason = '중복 해제(수동 변경)'; m.manual = true; }
      });
    }
    item.mapping[idx].field = field;
    item.mapping[idx].manual = true;
    item.mapping[idx].confidence = field ? 1 : 0;
    item.mapping[idx].reason = field ? '수동 선택' : '수동 무시';
    item.mapping[idx].unitNote = field ? SE.Mapping.unitConflict(field, item.mapping[idx].header) : '';
    item.ruleApplied = null;
    var idxEntry = S.uploadIndex.filter(function (x) { return x.id === item.id; })[0];
    if (idxEntry) idxEntry.ruleApplied = null;
    await saveUpload(item);
    saveIndex();
    // 적용 중인 현장 데이터면 재계산
    var applied = Object.keys(S.settings.siteData).some(function (sid) { return S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === item.id; });
    if (applied) recompute(); else S.report = null;
    renderAll();
    toast(field ? ('“' + item.mapping[idx].header + '” → ' + fieldLabel(field) + ' 매핑 적용') : ('“' + item.mapping[idx].header + '” 열 무시'), 'ok');
  }

  /* ============================================================
     MODULE 03. DATA ANALYTICS
     ============================================================ */
  function renderAnalytics() {
    var body = document.getElementById('analyticsBody');
    var badges = document.getElementById('analyticsBadges');
    if (!body || !S.analysis) return;
    var A = S.analysis;
    if (badges) {
      badges.innerHTML = (A.source.type === 'upload' ? '<span class="badge badge-cyan badge-dot">업로드 데이터</span>' : (A.source.type === 'real' ? '<span class="badge badge-cyan badge-dot">실데이터 매핑 · ' + e(A.site.name) + '</span>' : '<span class="badge badge-amber badge-dot">전국 통합 관제 데모 · 가상 데이터</span>')) +
        '<span class="badge badge-navy">' + e(A.site.name) + ' · ' + e(A.range.label) + '</span><span class="badge badge-navy">유효 ' + fi(A.n) + '일</span>';
    }
    var html = '';
    // 1) 기술 통계
    html += '<div class="panel an-block"><h3>기술 통계 · 전월/전년 대비 (기간: ' + e(A.range.label) + ')</h3>';
    html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>항목</th><th>단위</th><th class="num">N</th><th class="num">평균</th><th class="num">합계</th><th class="num">최대</th><th class="num">최소</th><th class="num">최근값</th><th class="num">전월비</th><th class="num">전년동월비</th></tr></thead><tbody>';
    SE.FIELDS.forEach(function (fd) {
      if (fd.id === 'date') return;
      var st = A.fields[fd.id];
      if (!st) return;
      var mom = st.mom.deltaPct, yoy = st.yoy.deltaPct;
      html += '<tr><td>' + e(fd.label) + '</td><td>' + e(fd.unit) + '</td><td class="num">' + st.n + '</td>' +
        '<td class="num">' + f(st.mean, fd.dec) + '</td><td class="num">' + f(st.sum, fd.dec) + '</td>' +
        '<td class="num">' + f(st.max, fd.dec) + '</td><td class="num">' + f(st.min, fd.dec) + '</td>' +
        '<td class="num">' + f(st.latest, fd.dec) + '</td>' +
        '<td class="num" style="color:' + (mom === null ? 'inherit' : mom > 0 ? '#ff9aa6' : '#8fe7f0') + '">' + (mom === null ? '—' : ((mom > 0 ? '+' : '') + mom.toFixed(1) + '%')) + '</td>' +
        '<td class="num" style="color:' + (yoy === null ? 'inherit' : yoy > 0 ? '#ff9aa6' : '#8fe7f0') + '">' + (yoy === null ? '—' : ((yoy > 0 ? '+' : '') + yoy.toFixed(1) + '%')) + '</td></tr>';
    });
    html += '</tbody></table></div><div class="table-note">전월비·전년동월비는 최근월(' + e(A.curMonthKey || '—') + ') vs 전월(' + e(A.prevMonthKey || '—') + ') · 전년동월(' + e(A.yoyMonthKey || '—') + ') 기준. 누적 항목(유량·약품·슬러지·전력)은 월 합계, 농도·수온 등은 월 평균(유입유량 가중)으로 비교합니다.</div></div>';

    // 2) 집계
    var tab = S.analyticsTab || 'monthly';
    html += '<div class="panel an-block"><h3>기간 집계 (일별 · 월별 · 연도별)</h3><div class="subtabs">' +
      ['monthly', 'daily', 'yearly'].map(function (t) {
        return '<button type="button" class="subtab' + (tab === t ? ' is-active' : '') + '" data-an-tab="' + t + '">' + (t === 'monthly' ? '월별 집계' : t === 'daily' ? '일별 집계' : '연도별 집계') + '</button>';
      }).join('') + '</div>';
    if (tab === 'monthly') {
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>월</th><th class="num">일수</th><th class="num">유입유량<br>(m³/d)</th><th class="num">유입 COD</th><th class="num">방류 COD</th><th class="num">COD 효율</th><th class="num">방류 TOC</th><th class="num">TOC 효율</th><th class="num">방류 SS</th><th class="num">SS 효율</th><th class="num">방류 T-N</th><th class="num">방류 T-P</th><th class="num">방류 pH</th><th class="num">약품 원단위</th><th class="num">전력 원단위</th><th class="num">슬러지 원단위</th><th class="num">기준초과</th><th class="num">이상</th></tr></thead><tbody>';
      A.monthly.forEach(function (m) {
        var isSel = m.key === A.curMonthKey;
        html += '<tr' + (isSel ? ' class="is-sel"' : '') + '><td>' + e(m.key) + '</td><td class="num">' + m.days + '</td><td class="num">' + fi(m.inflowAvg) + '</td><td class="num">' + f(m.codIn, 1) + '</td><td class="num">' + f(m.codOut, 1) + '</td><td class="num">' + f(m.codEff, 1) + '</td><td class="num">' + f(m.tocOut, 1) + '</td><td class="num">' + f(m.tocEff, 1) + '</td><td class="num">' + f(m.ssOut, 1) + '</td><td class="num">' + f(m.ssEff, 1) + '</td><td class="num">' + f(m.tnOut, 1) + '</td><td class="num">' + f(m.tpOut, 2) + '</td><td class="num">' + f(m.phOut, 2) + '</td><td class="num">' + f(m.chemUnit, 4) + '</td><td class="num">' + f(m.powerUnit, 3) + '</td><td class="num">' + f(m.sludgeUnit, 3) + '</td><td class="num">' + m.exceedDays + '</td><td class="num">' + m.anomalyCount + '</td></tr>';
      });
      html += '</tbody></table></div>';
    } else if (tab === 'daily') {
      var recent = A.daily.slice(-30).reverse();
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>일자</th><th class="num">유입유량</th><th class="num">유입 COD</th><th class="num">방류 COD</th><th class="num">COD 효율</th><th class="num">방류 TOC</th><th class="num">방류 SS</th><th class="num">방류 pH</th><th class="num">DO</th><th class="num">약품합계(kg/d)</th><th class="num">전력(kWh/d)</th></tr></thead><tbody>';
      recent.forEach(function (d) {
        var chem = (d.pac || 0) + (d.naoh || 0) + (d.polymer || 0);
        html += '<tr><td>' + e(d.date) + '</td><td class="num">' + fi(d.inflow) + '</td><td class="num">' + f(d.codIn, 1) + '</td><td class="num">' + f(d.codOut, 1) + '</td><td class="num">' + f(d.codEff, 1) + '</td><td class="num">' + f(d.tocOut, 1) + '</td><td class="num">' + f(d.ssOut, 1) + '</td><td class="num">' + f(d.phOut, 2) + '</td><td class="num">' + f(d.do, 2) + '</td><td class="num">' + f(chem, 1) + '</td><td class="num">' + fi(d.power) + '</td></tr>';
      });
      html += '</tbody></table></div><div class="table-note">최근 30일만 표시(최신순) · 전체 ' + A.n + '일 데이터는 Excel 내보내기의 “일별데이터” 시트에 포함됩니다.</div>';
    } else {
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>연도</th><th class="num">일수</th><th class="num">유입유량 합계(m³)</th><th class="num">일평균(m³/d)</th><th class="num">COD 효율</th><th class="num">TOC 효율</th><th class="num">SS 효율</th><th class="num">방류 COD</th><th class="num">약품 원단위</th><th class="num">전력 원단위</th><th class="num">기준초과</th></tr></thead><tbody>';
      A.yearly.forEach(function (y) {
        html += '<tr><td>' + e(y.year) + '</td><td class="num">' + y.days + '</td><td class="num">' + fi(y.inflowSum) + '</td><td class="num">' + fi(y.inflowAvg) + '</td><td class="num">' + f(y.codEff, 1) + '</td><td class="num">' + f(y.tocEff, 1) + '</td><td class="num">' + f(y.ssEff, 1) + '</td><td class="num">' + f(y.codOut, 1) + '</td><td class="num">' + f(y.chemUnit, 4) + '</td><td class="num">' + f(y.powerUnit, 3) + '</td><td class="num">' + y.exceedDays + '</td></tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div>';

    // 3) 처리효율 · 원단위
    var dom = A.domain;
    html += '<div class="panel an-block"><h3>처리효율 · 약품/슬러지/에너지 원단위</h3><div class="mini-grid">' +
      mini('COD 처리효율', f(A.eff.cod.pct, 1), '%', A.eff.cod.pct !== null && A.eff.cod.pct < 90 ? 'is-caution' : 'is-good', f(A.eff.cod.inW, 1) + ' → ' + f(A.eff.cod.outW, 1) + ' mg/L') +
      mini('TOC 처리효율', f(A.eff.toc.pct, 1), '%', A.eff.toc.pct !== null && A.eff.toc.pct < 90 ? 'is-caution' : 'is-good', f(A.eff.toc.inW, 1) + ' → ' + f(A.eff.toc.outW, 1) + ' mg/L') +
      mini('SS 처리효율', f(A.eff.ss.pct, 1), '%', A.eff.ss.pct !== null && A.eff.ss.pct < 90 ? 'is-caution' : 'is-good', f(A.eff.ss.inW, 1) + ' → ' + f(A.eff.ss.outW, 1) + ' mg/L') +
      mini('T-N 처리효율', f(A.eff.tn.pct, 1), '%', '', f(A.eff.tn.inW, 1) + ' → ' + f(A.eff.tn.outW, 1) + ' mg/L') +
      mini('T-P 처리효율', f(A.eff.tp.pct, 1), '%', '', f(A.eff.tp.inW, 2) + ' → ' + f(A.eff.tp.outW, 2) + ' mg/L') +
      mini('약품 원단위', f(dom.chemical.unit, 4), 'kg/m³', '', f(dom.chemical.unitG, 1) + ' g/m³ · 약품비 ' + fi(dom.chemical.cost) + '원') +
      mini('전력 원단위', f(dom.energy.unit, 3), 'kWh/m³', '', '전력비 ' + fi(dom.energy.cost) + '원') +
      mini('슬러지 원단위', f(dom.sludge.unit, 3), 'kg/m³', '', '처리비 ' + fi(dom.sludge.cost) + '원') +
      mini('탈취제 원단위', f(dom.air.deodorUnit, 4), 'kg/m³', '', '탈취제 ' + f(dom.air.deodorSum, 1) + ' kg') +
      '</div><div class="table-note">원단위 = 사용량(kg 또는 kWh) ÷ 기간 유입유량 합계(m³) · 처리효율은 유입유량 가중평균 기준입니다.</div></div>';

    // 4) 데이터 품질
    var dq = A.dataQuality;
    html += '<div class="panel an-block"><h3>결측 · 중복 · 오류 탐지 (데이터 품질)</h3><div class="mini-grid">' +
      mini('유효 데이터', fi(dq.periodRows), '일', dq.coveragePct >= 95 ? 'is-good' : 'is-caution', '기대 ' + fi(dq.expectedDays) + '일 · 커버리지 ' + f(dq.coveragePct, 1) + '%') +
      mini('결측 셀', fi(dq.missingCells), '개', dq.missingCells ? 'is-caution' : 'is-good') +
      mini('중복 날짜', fi(dq.duplicateCount), '건', dq.duplicateCount ? 'is-caution' : 'is-good') +
      mini('날짜 오류', fi(dq.invalidDateCount), '건', dq.invalidDateCount ? 'is-danger' : 'is-good') +
      mini('숫자 오류', fi(dq.invalidNumberCount), '건', dq.invalidNumberCount ? 'is-caution' : 'is-good') +
      '</div>';
    if (A.source.type === 'real') {
      html += '<div class="table-note">' + e(A.site.name) + ' 실측 매핑 — IWAP 7,744값(352일) · 자가측정 282건(방류 COD는 TOC×2.5 환산) · 실시간 태그가 없는 방류 TOC/COD는 자가측정 기준입니다. 약품 사용량·전력·슬러지 등 미매핑 항목은 결측으로 두고 통계에서 자동 제외합니다.</div>' +
        ((dq.missingByField && Object.keys(dq.missingByField).length) ? '<div class="table-note">결측 항목: ' + Object.keys(dq.missingByField).filter(function (k) { return dq.missingByField[k] > 0; }).map(function (k) { return e(fieldLabel(k)) + ' ' + dq.missingByField[k] + '일'; }).join(' · ') + '</div>' : '');
    } else if (A.source.type === 'virtual') {
      html += '<div class="table-note">전국 통합 관제 데모(가상) 데이터는 결측·중복·형식 오류가 없는 완전한 일별 데이터입니다. 엑셀 업로드 시 누락·중복·오류 행이 자동 탐지되어 여기에 표시됩니다.</div>';
    } else if (dq.missingByField && Object.keys(dq.missingByField).length) {
      var mRows = Object.keys(dq.missingByField).filter(function (k) { return dq.missingByField[k] > 0; }).map(function (k) {
        return '<tr><td>' + e(fieldLabel(k)) + '</td><td class="num">' + dq.missingByField[k] + '</td></tr>';
      }).join('');
      if (mRows) html += '<div class="table-wrap" style="margin-top:8px"><table class="data-table" style="min-width:320px"><thead><tr><th>결측 항목</th><th class="num">결측 일수</th></tr></thead><tbody>' + mRows + '</tbody></table></div>';
      if (dq.invalidNumberSamples.length) html += '<div class="issue-row">' + dq.invalidNumberSamples.map(function (x) { return '<span class="issue-chip bad">' + x.row + '행 ' + e(x.column) + ': “' + e(x.value) + '”</span>'; }).join('') + '</div>';
      if (dq.invalidDateSamples.length) html += '<div class="issue-row">' + dq.invalidDateSamples.map(function (x) { return '<span class="issue-chip bad">' + x.row + '행 날짜: “' + e(x.value) + '”</span>'; }).join('') + '</div>';
      if (dq.duplicates.length) html += '<div class="issue-row">' + dq.duplicates.map(function (dt) { return '<span class="issue-chip warn">중복: ' + e(dt) + '</span>'; }).join('') + '</div>';
    }
    html += '</div>';

    // 5) 이상 징후
    html += '<div class="panel an-block"><h3>통계적 이상 징후 탐지 <small class="muted" style="font-size:11px;font-weight:600">Z-score ±2σ/±3σ · 관리기준 초과 · 85% 도달</small></h3>';
    if (!A.anomalies.groups.length) {
      html += '<div class="empty-state">선택 기간 내 탐지된 이상 징후가 없습니다.</div>';
    } else {
      html += '<div class="mini-grid">' +
        mini('이상 에피소드', fi(A.anomalies.episodes.length), '건', A.anomalies.dangerCount ? 'is-danger' : A.anomalies.episodes.length ? 'is-caution' : 'is-good', '항목 구간 ' + A.anomalies.groups.length + '개') +
        mini('위험 항목·일', fi(A.anomalies.dangerCount), '건', A.anomalies.dangerCount ? 'is-danger' : 'is-good') +
        mini('주의 항목·일', fi(A.anomalies.cautionCount), '건', '') +
        '</div>';
      html += '<div class="table-wrap"><table class="data-table"><thead><tr><th>심각도</th><th>항목</th><th>기간</th><th class="num">일수</th><th class="num">최대값</th><th class="num">최대 Z</th><th class="wrap">원인 추정</th></tr></thead><tbody>';
      A.anomalies.groups.forEach(function (g) {
        html += '<tr><td><span class="sev ' + (g.severity === '위험' ? 'sev-danger' : 'sev-caution') + '">' + e(g.severity) + '</span></td><td>' + e(g.label) + '</td><td>' + e(g.rangeLabel) + '</td><td class="num">' + g.count + '</td><td class="num">' + f(g.maxValue, SE.FIELD_MAP[g.field].dec) + ' ' + e(g.unit) + '</td><td class="num">' + (g.peakZ !== null && g.peakZ !== undefined ? ((g.peakZ > 0 ? '+' : '') + g.peakZ.toFixed(1) + 'σ') : '—') + '</td><td class="wrap">' + e(g.cause) + '</td></tr>';
      });
      html += '</tbody></table></div>';
      var recentEntries = A.anomalies.entries.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 30);
      html += '<div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>일자</th><th>항목</th><th>심각도</th><th>유형</th><th class="num">값</th><th class="wrap">메시지</th></tr></thead><tbody>';
      recentEntries.forEach(function (an) {
        var typeTxt = an.type === 'limit' ? '기준 초과' : an.type === 'watch' ? '기준 85% 도달' : 'Z-score';
        html += '<tr><td>' + e(an.date) + '</td><td>' + e(an.label) + '</td><td><span class="sev ' + (an.severity === '위험' ? 'sev-danger' : 'sev-caution') + '">' + e(an.severity) + '</span></td><td>' + typeTxt + '</td><td class="num">' + f(an.value, SE.FIELD_MAP[an.field].dec) + ' ' + e(an.unit) + '</td><td class="wrap">' + e(an.message) + '</td></tr>';
      });
      html += '</tbody></table></div><div class="table-note">최근 ' + recentEntries.length + '건 표시 (전체 ' + A.anomalies.entries.length + '건) · 날짜·숫자 오류 행은 계산에서 제외되며 [데이터 품질]에 집계됩니다.</div>';
    }
    html += '</div>';
    body.innerHTML = html;
  }

  /* ============================================================
     MODULE 05. AI ANALYSIS
     ============================================================ */
  function aiStatusHtml() {
    var st = S.aiStatus || { type: '', text: '' };
    var txt = st.text || '오프라인(Pickle 앱 내부)에서는 네트워크가 차단되어 규칙·통계 분석이 기본으로 동작합니다. Gemini API 키를 입력하면 심층 분석을 추가로 실행할 수 있습니다.';
    return '<div class="ai-status ' + e(st.type || '') + '" id="aiGeminiStatus" data-testid="ai-status">' + e(txt) + '</div>';
  }

  function renderAI() {
    var body = document.getElementById('aiBody');
    if (!body || !S.analysis) return;
    var A = S.analysis;
    var rule = S.aiRule;
    var secHtml = rule ? rule.sections.map(function (s) {
      return '<div class="ai-sec" data-ai-sec="' + s.id + '"><h3>' + e(s.title) + '</h3>' + s.html + '</div>';
    }).join('') : '';
    var geminiPanel = '';
    if (S.aiGemini) {
      geminiPanel = '<div class="panel ai-result" style="margin-top:12px" id="aiGeminiPanel"><div class="ai-head"><div><h2 style="font-size:14.5px">Gemini 심층 분석 결과</h2>' +
        '<div class="ph-sub">' + e(S.aiGemini.model) + ' · ' + e(S.aiGemini.generatedAt) + ' · ' + (S.aiGemini.elapsedMs / 1000).toFixed(1) + '초</div></div>' +
        '<div class="mod-badges"><span class="badge badge-red">Gemini API</span><button type="button" class="btn btn-sm btn-cyan" data-ai-act="to-report">보고서에 반영</button></div></div>' +
        '<div class="rp-ai-body ai-gemini" data-testid="ai-gemini-result">' + SE.AI.renderGeminiText(S.aiGemini.text) + '</div></div>';
    }
    var keySaved = !!S.geminiKeySession;
    var masked = keySaved ? ('••••••••' + S.geminiKeySession.slice(-4)) : '';
    var gmSel = SE.AI.GEMINI_MODELS.some(function (m) { return m.id === S.settings.geminiModel; }) ? S.settings.geminiModel : SE.AI.GEMINI_MODELS[0].id;
    body.innerHTML =
      '<div class="ai-layout"><div>' +
        '<div class="panel ai-result" id="aiRulePanel"><div class="ai-head"><div><h2 style="font-size:14.5px">규칙·통계 기반 엔지니어링 분석</h2>' +
        '<div class="ph-sub">' + e(rule ? rule.badge : '') + ' · ' + e(A.site.name) + ' · ' + e(A.range.label) + ' · 생성 ' + e(rule ? rule.generatedAt : '') + '</div></div>' +
        '<div class="mod-badges"><button type="button" class="btn btn-sm" data-ai-act="regen" data-testid="ai-generate">분석 다시 생성</button>' +
        '<button type="button" class="btn btn-sm btn-cyan" data-ai-act="to-report">보고서에 반영</button></div></div>' +
        '<div data-testid="ai-rule-result">' + secHtml + '</div>' +
        '<div class="table-note" data-testid="ai-basis">분석 근거: 데이터 출처 ' + e(A.site && A.site.real ? '실데이터 매핑(IWAP·IRP·E-ENGINE DP2)' : (A.source ? (A.source.type === 'upload' ? '업로드 데이터(' + (A.source.name || '') + ')' : '전국 통합 관제 데모(가상)') : '—')) + ' · 기간 ' + e(A.range ? A.range.label : '—') + ' (' + (A.n || 0) + '일) · 통계 Z-score ±2σ/±3σ 및 관리기준 초과 · 생성 ' + e(rule ? rule.generatedAt : '—') + ' · 규칙·통계 기반(Advisory Only — 자동 제어 없음)</div></div>' + geminiPanel +
      '</div>' +
      '<div class="panel ai-side"><h2 style="font-size:14.5px;display:flex;align-items:center;gap:7px">Gemini 심층 분석 <span class="badge badge-red">선택</span></h2>' +
        '<p class="small muted">현재 분석 통계 요약을 Gemini에 전달해 더 깊은 해석과 보고서 초안을 받습니다. <b>오프라인 규칙 분석은 API 없이 항상 동작</b>합니다.</p>' +
        '<label class="field-lbl" for="geminiModel">모델</label>' +
        '<select id="geminiModel" class="map-select" style="width:100%">' + SE.AI.GEMINI_MODELS.map(function (m) {
          return '<option value="' + m.id + '"' + (m.id === gmSel ? ' selected' : '') + '>' + e(m.label) + '</option>';
        }).join('') + '</select>' +
        '<label class="field-lbl" for="geminiKey">Gemini API 키</label>' +
        '<input type="password" id="geminiKey" class="text-input" placeholder="AIza..." autocomplete="off" spellcheck="false" data-testid="gemini-key" value="' + e(keySaved ? S.geminiKeySession : '') + '">' +
        '<div class="key-state" id="keyState">' + (keySaved ? '세션에 키 보관 중 (' + e(masked) + ') · 저장소에 기록되지 않음' : '키는 이 화면 세션(sessionStorage)에만 보관되며 파일·localStorage에 저장되지 않습니다.') + '</div>' +
        '<label class="field-lbl" for="geminiExtra">추가 요청 (선택)</label>' +
        '<textarea id="geminiExtra" class="text-input" rows="2" placeholder="예: 약품비 절감 방안을 더 구체적으로"></textarea>' +
        '<button type="button" class="btn btn-red" data-ai-act="gemini" data-testid="ai-gemini-run"' + (S.geminiBusy ? ' disabled' : '') + '>' + (S.geminiBusy ? 'Gemini 분석 중…' : 'Gemini 심층 분석 실행') + '</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-ai-act="clear-key" data-testid="ai-clear-key">세션 키 삭제</button>' +
        aiStatusHtml() +
        '<p class="privacy-note">⚠ 실제 키를 사용하기 전에 회사 보안 정책을 확인하세요. Pickle 앱 내부처럼 네트워크가 차단된 환경에서는 연결 실패 안내가 표시되며, 규칙·통계 분석 결과가 그대로 유지됩니다.</p>' +
      '</div></div>';
  }

  async function runGemini() {
    if (S.geminiBusy) return;
    var keyEl = document.getElementById('geminiKey');
    var key = keyEl ? keyEl.value.trim() : '';
    if (!key) { S.aiStatus = { type: 'err', text: 'Gemini API 키를 입력해 주세요.' }; renderAI(); return; }
    S.geminiKeySession = key;
    SE.session.set(KEYS.sessionKey, key);
    var extraEl = document.getElementById('geminiExtra');
    var extra = extraEl ? extraEl.value : '';
    S.geminiBusy = true;
    S.aiStatus = { type: 'busy', text: 'Gemini 심층 분석 요청 중… (최대 30초)' };
    renderAI();
    try {
      var gmNow = SE.AI.GEMINI_MODELS.some(function (m) { return m.id === S.settings.geminiModel; }) ? S.settings.geminiModel : SE.AI.GEMINI_MODELS[0].id;
      var res = await SE.AI.geminiAnalyze({ apiKey: key, model: gmNow, analysis: S.analysis, statusInfo: S.status, extra: extra });
      S.geminiBusy = false;
      S.aiGemini = { text: res.text, model: res.model, elapsedMs: res.elapsedMs, generatedAt: SE.nowStr() };
      S.aiStatus = { type: 'ok', text: 'Gemini 분석 완료 (' + res.model + ' · ' + (res.elapsedMs / 1000).toFixed(1) + '초).' + (res.fallback ? ' 혼잡으로 ' + (res.requestedModel || '') + ' → ' + res.model + ' 자동 전환.' : '') + ' 아래 결과를 확인하세요.' };
      toast('Gemini 심층 분석을 완료했습니다.', 'ok');
      renderAI();
    } catch (err) {
      S.geminiBusy = false;
      S.aiStatus = { type: 'err', text: (err && err.message) ? err.message : 'Gemini 분석 중 오류가 발생했습니다.' };
      renderAI();
    }
  }

  /* ============================================================
     MODULE 06. REPORT GENERATOR
     ============================================================ */
  function generateReport(type, silent) {
    if (!S.analysis) return;
    type = type || S.settings.reportType || 'monthly';
    S.settings.reportType = type;
    saveSettings();
    if (type === 'compare') {
      S.report = SE.Report.buildCompare(S.comparison, {});
      S.report.type = 'compare';
    } else {
      S.report = SE.Report.buildMonthly(S.analysis, {
        monthKey: S.settings.reportMonth || S.analysis.curMonthKey,
        include: { kpi: S.settings.includeKpi, trend: S.settings.includeTrend, monthly: S.settings.includeMonthly, anomaly: S.settings.includeAnomaly, ai: S.settings.includeAi },
        aiRule: S.aiRule, aiGemini: S.aiGemini
      });
      S.report.type = 'monthly';
    }
    var sheet = document.getElementById('reportSheet');
    if (sheet) sheet.innerHTML = S.report.html;
    var st = document.getElementById('reportStatus');
    if (st) st.textContent = '보고서 생성 완료 · ' + S.report.generatedAt + ' · ' + (type === 'compare' ? '현장별 비교 리포트' : '월간 분석 보고서');
    if (!silent) toast('보고서를 생성했습니다.', 'ok');
  }

  function renderReport() {
    var body = document.getElementById('reportBody');
    if (!body || !S.analysis) return;
    var A = S.analysis;
    var type = S.settings.reportType || 'monthly';
    var months = A.monthKeys.slice().reverse();
    var monthOpts = months.map(function (k) {
      return '<option value="' + k + '"' + ((S.settings.reportMonth || A.curMonthKey) === k ? ' selected' : '') + '>' + e(SE.monthLabel(k)) + '</option>';
    }).join('');
    body.innerHTML =
      '<div class="panel"><div class="report-opts">' +
        '<label><input type="radio" name="reportType" value="monthly" data-testid="report-type-monthly"' + (type === 'monthly' ? ' checked' : '') + '> 월간 분석 보고서</label>' +
        '<label><input type="radio" name="reportType" value="compare" data-testid="report-type-compare"' + (type === 'compare' ? ' checked' : '') + '> 현장별 비교 리포트</label>' +
        '<span class="muted">|</span>' +
        '<label>대상 월 <select id="reportMonth" data-testid="report-month">' + (monthOpts || '<option value="">—</option>') + '</select></label>' +
        '<span class="badge badge-navy">' + e(A.site.name) + ' · ' + e(A.range.label) + '</span>' +
        '<span class="badge ' + (A.source.type === 'upload' || A.source.type === 'real' ? 'badge-cyan' : 'badge-amber') + '">' + (A.source.type === 'upload' ? '업로드 데이터' : (A.source.type === 'real' ? '실데이터 매핑 · ' + e(A.site.name) : '전국 통합 관제 데모 · 가상 데이터')) + '</span>' +
      '</div>' +
      '<div class="report-opts">' +
        '<label><input type="checkbox" id="incKpi" ' + (S.settings.includeKpi ? 'checked' : '') + '> KPI 요약</label>' +
        '<label><input type="checkbox" id="incTrend" ' + (S.settings.includeTrend ? 'checked' : '') + '> 추세 그래프</label>' +
        '<label><input type="checkbox" id="incMonthly" ' + (S.settings.includeMonthly ? 'checked' : '') + '> 월별 집계표</label>' +
        '<label><input type="checkbox" id="incAnomaly" ' + (S.settings.includeAnomaly ? 'checked' : '') + '> 이상 징후</label>' +
        '<label><input type="checkbox" id="incAi" ' + (S.settings.includeAi ? 'checked' : '') + '> AI 분석 의견' + (S.aiGemini ? ' + Gemini' : '') + '</label>' +
      '</div>' +
      '<div class="report-ctrl">' +
        '<button type="button" class="btn btn-red" data-report-act="generate" data-testid="report-generate">보고서 생성</button>' +
        '<button type="button" class="btn btn-cyan" data-report-act="xlsx" data-testid="report-xlsx">Excel(.xlsx) 내보내기</button>' +
        '<button type="button" class="btn" data-report-act="csv" data-testid="report-csv">CSV 내보내기</button>' +
        '<button type="button" class="btn" data-report-act="print" data-testid="report-print">인쇄 / PDF 저장 (A4)</button>' +
      '</div>' +
      '<div class="table-note" id="reportStatus">' + (S.report ? ('보고서 생성 완료 · ' + e(S.report.generatedAt)) : '보고서 유형을 선택하고 [보고서 생성]을 누르세요. Excel/CSV는 현재 분석 결과 전체를 내보냅니다.') + '</div>' +
      '</div>';
    var sheet = document.getElementById('reportSheet');
    if (sheet) {
      if (S.report) sheet.innerHTML = S.report.html;
      else if (S.module === 'report') generateReport(type, true);
    }
  }

  /* ============================================================
     렌더 전체
     ============================================================ */
  function renderAll() {
    renderHeader();
    renderNav();
    renderDashboard();
    renderUpload();
    renderMapping();
    renderAnalytics();
    renderAI();
    renderReport();
  }

  /* ============================================================
     이벤트 연결
     ============================================================ */
  function openProjectModal() {
    showModal({
      title: '프로젝트명 변경',
      body: '<label class="field-lbl" for="modalProjectInput">프로젝트명</label><input type="text" id="modalProjectInput" class="text-input" maxlength="60" value="' + e(S.settings.projectName) + '">',
      buttons: [
        { label: '취소', cls: 'btn-ghost' },
        { label: '저장', cls: 'btn-red', testid: 'modal-save-project', onClick: function () {
          var el = document.getElementById('modalProjectInput');
          var v = el ? el.value.trim() : '';
          if (v) { S.settings.projectName = v; saveSettings(); renderHeader(); toast('프로젝트명을 변경했습니다.', 'ok'); }
        } }
      ],
      onShow: function () { var el = document.getElementById('modalProjectInput'); if (el) { el.focus(); el.select(); } }
    });
  }

  function openHelpModal() {
    showModal({
      title: 'SUVIOL E-SUPERVISION v1.0.1',
      body: '<p><b>SUVIOL E-ENGINE</b> › <b>SUVIOL E-SUPERVISION</b> — 전국 통합 관제</p><p style="margin-top:4px">WWT · AIR · UTILITY Monitoring · AI Prediction · Digital Twin · Integrated Control</p><p style="margin-top:6px">“From Excel Data to Environmental Intelligence”</p>' +
        '<ul class="ai-list" style="margin-top:8px">' +
        '<li><b>마곡사업소 DP2파트</b>는 E-ENGINE DP2 통합 데이터(6대 분야 — 대기·폐수·UT·가스·화학물질·폐기물, 안전밸브 18개소, LOTO 함 6개소, 설비/점검/도면 키포인트 26개)와 IWAP(실측 7,744값·자가측정 282건)·IRP(위험성평가 2,663건)·E-ENGINE DP2(대기 5기·UT·가스·화학) <b>실데이터 요약을 연계</b>한 사업장입니다.</li>' +
        '<li>B·C·D 사업장은 <b>전국 통합 관제 데모(가상 데이터)</b>이며 실제 회사·현장 데이터가 아닙니다.</li>' +
        '<li>모든 분석은 브라우저(IndexedDB·localStorage)에서 실행되며 외부 서버로 업로드되지 않습니다.</li>' +
        '<li>엑셀 파싱·3D 렌더링(Three.js r160)은 로컬 번들로 오프라인에서 동작합니다.</li>' +
        '<li>Gemini 심층 분석은 API 키를 입력한 경우에만 동작하며, 키는 세션 메모리에만 보관됩니다.</li>' +
        '<li>인쇄 / PDF 저장은 보고서 영역만 A4 용지에 맞춰 출력됩니다.</li>' +
        '</ul>',
      buttons: [{ label: '확인', cls: 'btn-cyan' }]
    });
  }

  function openResetModal() {
    showModal({
      title: '저장 데이터 초기화',
      body: '업로드한 데이터·매핑 규칙·프로젝트 설정·세션 키를 모두 삭제하고 초기 상태로 되돌립니다.<br>이 작업은 되돌릴 수 없습니다.',
      buttons: [
        { label: '취소', cls: 'btn-ghost' },
        { label: '모두 초기화', cls: 'btn-red', testid: 'modal-confirm-reset', onClick: function () {
          try {
            var keys = Object.keys(S.uploads);
            keys.forEach(function (id) { deleteUploadStorage(id); });
            [KEYS.settings, KEYS.index, KEYS.rules].forEach(function (k) { SE.store.remove(k); });
            for (var i = 0; i < global.localStorage.length; i++) {
              var k2 = global.localStorage.key(i);
              if (k2 && k2.indexOf(KEYS.dsPrefix) === 0) { global.localStorage.removeItem(k2); i--; }
            }
            SE.session.remove(KEYS.sessionKey);
            toast('초기화했습니다. 화면을 새로고침합니다.', 'ok');
            setTimeout(function () { try { global.location.reload(); } catch (err) {} }, 500);
          } catch (err) { toast('초기화 중 오류: ' + err.message, 'err'); }
        } }
      ]
    });
  }

  function bindStaticEvents() {
    // 헤더
    document.getElementById('projectNameBtn').addEventListener('click', openProjectModal);
    document.getElementById('siteSelect').addEventListener('change', function (ev) {
      S.settings.site = ev.target.value; saveSettings(); recompute(); renderAll(); initFacility(); updateFacilityView();
    });
    document.getElementById('periodSelect').addEventListener('change', function (ev) {
      S.settings.period = ev.target.value; saveSettings(); recompute(); renderAll();
      toast('분석 기간: ' + ((SE.PERIODS.filter(function (p) { return p.key === S.settings.period; })[0] || {}).label || ''), 'ok');
    });
    document.getElementById('btnHeaderUpload').addEventListener('click', function () {
      var inp = document.getElementById('headerFileInput'); if (inp) inp.click();
    });
    document.getElementById('headerFileInput').addEventListener('change', function (ev) {
      handleFiles(ev.target.files, { goMapping: true });
    });
    // 사용자 메뉴
    var userBtn = document.getElementById('userBtn');
    var userMenu = document.getElementById('userMenu');
    userBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var open = userMenu.hidden;
      userMenu.hidden = !open;
      userBtn.setAttribute('aria-expanded', String(open));
    });
    userMenu.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-um]'); if (!btn) return;
      var act = btn.getAttribute('data-um');
      userMenu.hidden = true; userBtn.setAttribute('aria-expanded', 'false');
      if (act === 'project') openProjectModal();
      else if (act === 'quality') {
        S.settings.quality = S.settings.quality === 'low' ? 'high' : 'low';
        saveSettings();
        if (S.facility) S.facility.setQuality(S.settings.quality);
        try { if (window.Mini3D) Mini3D.setQuality(S.settings.quality === 'low' ? 'low' : 'high'); } catch (eQ) {}
        updateFacilityChrome(); renderUserMenu();
        toast('3D 렌더링 품질: ' + (S.settings.quality === 'low' ? '저사양' : '고품질'), 'ok');
      } else if (act === 'autorotate') {
        S.settings.autoRotate = !S.settings.autoRotate; saveSettings();
        if (S.facility) S.facility.setAutoRotate(S.settings.autoRotate);
        updateFacilityChrome(); renderUserMenu();
      } else if (act === 'help') openHelpModal();
      else if (act === 'reset') openResetModal();
    });
    document.addEventListener('click', function (ev) {
      if (!userMenu.hidden && !ev.target.closest('.user-menu')) { userMenu.hidden = true; userBtn.setAttribute('aria-expanded', 'false'); }
    });
    // 모달
    document.getElementById('modalClose').addEventListener('click', closeModal);
    document.getElementById('modalWrap').addEventListener('click', function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-close') === '1') closeModal();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeModal(); if (!userMenu.hidden) { userMenu.hidden = true; userBtn.setAttribute('aria-expanded', 'false'); } }
    });
    // 내비
    document.getElementById('sidenav').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-module]'); if (b) setModule(b.getAttribute('data-module'));
    });
    document.getElementById('bottomnav').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-module]'); if (b) setModule(b.getAttribute('data-module'));
    });
    // 대시보드: 3D 도구
    document.getElementById('facToggle2D').addEventListener('click', function () {
      if (!S.facility) return;
      var next = S.facility.getMode() === '3d' ? '2d' : '3d';
      var actual = S.facility.setMode(next);
      updateFacilityChrome();
      if (next === '3d' && actual !== '3d') toast('이 기기/브라우저에서는 WebGL 3D를 사용할 수 없어 2D 대체 화면을 유지합니다.', 'err');
      else toast(actual === '3d' ? '3D 시설 화면으로 전환했습니다.' : '2D 대체 화면으로 전환했습니다.', 'ok');
    });
    document.getElementById('facQuality').addEventListener('click', function () {
      S.settings.quality = S.settings.quality === 'low' ? 'high' : 'low';
      saveSettings();
      if (S.facility) S.facility.setQuality(S.settings.quality);
      try { if (window.Mini3D) Mini3D.setQuality(S.settings.quality === 'low' ? 'low' : 'high'); } catch (eQ) {}
      updateFacilityChrome(); renderUserMenu();
      toast('3D 렌더링 품질: ' + (S.settings.quality === 'low' ? '저사양 (그림자·고해상도 끄기)' : '고품질'), 'ok');
    });
    document.getElementById('facAutoRotate').addEventListener('click', function () {
      S.settings.autoRotate = !S.settings.autoRotate; saveSettings();
      if (S.facility) S.facility.setAutoRotate(S.settings.autoRotate);
      updateFacilityChrome(); renderUserMenu();
      var is2d = !!(S.facility && S.facility.getMode && S.facility.getMode() !== '3d');
      if (is2d) toast('2D 대체 화면에서는 자동 회전이 동작하지 않습니다. 3D 보기에서 사용하세요.', 'info');
      else toast('3D 자동 회전: ' + (S.settings.autoRotate ? '켜짐' : '꺼짐'), 'ok');
    });
    document.getElementById('facReset').addEventListener('click', function () {
      if (!S.facility) return;
      var is2d = !!(S.facility.getMode && S.facility.getMode() !== '3d');
      S.facility.resetView();
      if (is2d) { S.facSel = ''; renderFacilityInspector(); }
      syncFacPreset('overview');
      try { if (window.SuviolAudio) SuviolAudio.play('select'); } catch (eA) {}
      toast(is2d ? '2D 대체 화면을 전체 보기로 되돌렸습니다.' : '3D 시점을 초기화했습니다.', 'ok');
    });
    /* Phase 1 — 카메라 시점 프리셋 (일반 6종 / 마곡 3D 구역 7종) — 동적 버튼 위임 */
    var facPresetBox = document.getElementById('facPresets');
    if (facPresetBox) facPresetBox.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-fac-preset]');
      if (!btn || !S.facility) return;
      var nm = btn.getAttribute('data-fac-preset');
      S.facility.setPreset(nm);
      syncFacPreset(nm);
      if (S.facility.getMode && S.facility.getMode() !== '3d' && nm === 'overview') { S.facSel = ''; renderFacilityInspector(); }
      try { if (window.SuviolAudio) SuviolAudio.play('select'); } catch (eA) {}
    });
    var facIns = document.getElementById('facInspector');
    if (facIns) facIns.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-fi-close]'); if (!b) return;
      S.facSel = ''; renderFacilityInspector();
      if (S.facility && S.facility.setPreset) { S.facility.setPreset('overview'); syncFacPreset('overview'); }
    });
    try { if (window.SuviolAudio) { var fm = document.getElementById('facAudioMute'); if (fm) SuviolAudio.bindButton(fm); } } catch (eM) {}
    // 7대 분야 탭
    document.getElementById('domainTabs').addEventListener('click', function (ev) {
      var b = ev.target.closest('.dtab'); if (!b) return;
      S.settings.domainTab = b.getAttribute('data-group'); saveSettings(); renderDomain(); seHistSync();
    });
    // 비교 리포트 버튼
    document.getElementById('comparePanel').addEventListener('click', function (ev) {
      var pick = ev.target.closest('[data-site-pick]');
      if (pick) { switchSite(pick.getAttribute('data-site-pick')); return; }
      var b = ev.target.closest('[data-act="compare-report"]'); if (!b) return;
      S.settings.reportType = 'compare'; saveSettings();
      setModule('report');
      generateReport('compare');
    });
    // 2026-12-30 · 대시보드 클릭 반응 위임 — KPI 카드→탭/상세 · 운영 현황→상세 · HUD→상세 · 미니카드→항목 상세 · 시각화→추이 상세 · 배지→출처 안내
    var dashKpiBox = document.getElementById('dashKpis');
    if (dashKpiBox) dashKpiBox.addEventListener('click', function (ev) {
      var kb = ev.target.closest('[data-kpi-act]'); if (kb) activateKpi(kb);
    });
    var dashBadgeBox = document.getElementById('dashBadges');
    if (dashBadgeBox) dashBadgeBox.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-dash-info]')) openSourceModal();
    });
    var ccTopBox = document.getElementById('ccTop');
    if (ccTopBox) ccTopBox.addEventListener('click', function (ev) {
      var crb = ev.target.closest('[data-cc-reason]');
      if (crb) { openReasonModal(parseInt(crb.getAttribute('data-cc-reason'), 10)); return; }
      var cab = ev.target.closest('[data-cc-anom]');
      if (cab) { openAnomalyModal(parseInt(cab.getAttribute('data-cc-anom'), 10)); return; }
      if (ev.target.closest('[data-cc-status]')) openStatusModal();
    });
    var statusPanelBox = document.getElementById('statusPanel');
    if (statusPanelBox) statusPanelBox.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-status-detail]')) { openStatusModal(); return; }
      var rb = ev.target.closest('[data-reason-idx]');
      if (rb) { openReasonModal(parseInt(rb.getAttribute('data-reason-idx'), 10)); return; }
      var ab2 = ev.target.closest('[data-anom-idx]');
      if (ab2) { openAnomalyModal(parseInt(ab2.getAttribute('data-anom-idx'), 10)); return; }
    });
    var vizPanelBox = document.getElementById('vizPanel');
    if (vizPanelBox) vizPanelBox.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-viz-detail]')) openVizModal();
    });
    var facHudBox = document.getElementById('facHud');
    if (facHudBox) facHudBox.addEventListener('click', function (ev) {
      var hb = ev.target.closest('[data-hud-act]'); if (hb) onHudAct(hb);
    });
    var domainBodyBox = document.getElementById('domainBody');
    if (domainBodyBox) domainBodyBox.addEventListener('click', function (ev) {
      var mb = ev.target.closest('.mini'); if (mb && domainBodyBox.contains(mb)) openMiniModal(mb);
    });
    // role="button" 커스텀 요소(미니카드·시각화·배지) 키보드 Enter/Space 반응
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var t = ev.target; if (!t || !t.closest) return;
      if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      var rb2 = t.closest('[role="button"]'); if (!rb2) return;
      ev.preventDefault(); try { rb2.click(); } catch (eK) {}
    });
    // 업로드 영역 (위임)
    var uploadBody = document.getElementById('uploadBody');
    uploadBody.addEventListener('click', function (ev) {
      var drop = ev.target.closest('#uploadDrop');
      if (drop && ev.target.tagName !== 'INPUT') { var inp = document.getElementById('uploadFileInput'); if (inp) inp.click(); return; }
      var siteBtn = ev.target.closest('[data-goto-site]');
      if (siteBtn) { S.settings.site = siteBtn.getAttribute('data-goto-site'); saveSettings(); recompute(); renderAll(); initFacility(); updateFacilityView(); setModule('dashboard'); return; }
      var goUp = ev.target.closest('[data-goto="upload"]'); if (goUp) { setModule('upload'); return; }
      var btn = ev.target.closest('[data-up-act]'); if (!btn) return;
      var act = btn.getAttribute('data-up-act'), id = btn.getAttribute('data-id');
      if (act === 'preview') { S.previewOpen[id] = !S.previewOpen[id]; renderUpload(); }
      else if (act === 'map') { S.currentUploadId = id; setModule('mapping'); renderMapping(); }
      else if (act === 'apply') {
        var card = btn.closest('[data-upload-card]');
        var sel = card ? card.querySelector('[data-up-site]') : null;
        var siteId = sel ? sel.value : S.settings.site;
        applyUploadToSite(id, siteId);
      } else if (act === 'delete') deleteUpload(id);
    });
    uploadBody.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'uploadFileInput') handleFiles(ev.target.files, { goMapping: false });
    });
    uploadBody.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.id === 'uploadDrop') { ev.preventDefault(); var inp = document.getElementById('uploadFileInput'); if (inp) inp.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (t) {
      uploadBody.addEventListener(t, function (ev) {
        var drop = ev.target.closest('#uploadDrop'); if (!drop) return;
        ev.preventDefault(); drop.classList.add('is-drag');
      });
    });
    uploadBody.addEventListener('dragleave', function (ev) {
      var drop = ev.target.closest('#uploadDrop'); if (drop) drop.classList.remove('is-drag');
    });
    uploadBody.addEventListener('drop', function (ev) {
      var drop = ev.target.closest('#uploadDrop'); if (!drop) return;
      ev.preventDefault(); drop.classList.remove('is-drag');
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) handleFiles(ev.dataTransfer.files, { goMapping: false });
    });
    // 매핑 영역
    var mapBody = document.getElementById('mappingBody');
    mapBody.addEventListener('change', function (ev) {
      if (ev.target.id === 'mapUploadSelect') { S.currentUploadId = ev.target.value; renderMapping(); return; }
      if (ev.target.hasAttribute && ev.target.hasAttribute('data-map-select')) onMappingSelectChange(ev.target);
    });
    mapBody.addEventListener('click', async function (ev) {
      var goto = ev.target.closest('[data-goto="upload"]'); if (goto) { setModule('upload'); return; }
      var actBtn = ev.target.closest('[data-map-act]');
      if (actBtn) {
        var item = S.uploads[S.currentUploadId]; if (!item) return;
        var act = actBtn.getAttribute('data-map-act');
        if (act === 'auto') {
          item.mapping = SE.Mapping.autoMap(item.headers, item.rows);
          item.ruleApplied = null;
          await saveUpload(item);
          var applied = Object.keys(S.settings.siteData).some(function (sid) { return S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === item.id; });
          if (applied) recompute(); else S.report = null;
          renderAll();
          toast('열 이름을 다시 자동 인식했습니다.', 'ok');
        } else if (act === 'save-rule') {
          var nameEl = document.getElementById('ruleNameInput');
          var name = (nameEl ? nameEl.value.trim() : '') || (item.fileName.replace(/\.[^.]+$/, '') + '_매핑규칙');
          var siteSel = document.getElementById('mapSiteSel');
          var rule = {
            id: SE.uid('rule'), name: name, siteId: siteSel ? (siteSel.value || item.siteId || null) : (item.siteId || null),
            savedAt: SE.nowStr(), headers: item.headers.slice(), mapping: item.mapping.map(function (m) { return m.field || null; }),
            signature: SE.Mapping.signature(item.headers)
          };
          S.rules = S.rules.filter(function (r) { return !(r.name === rule.name && r.signature === rule.signature); });
          S.rules.push(rule);
          saveRules();
          renderMapping();
          toast('매핑 규칙 “' + name + '”을 저장했습니다. 같은 열 구조의 파일에 자동 적용됩니다.', 'ok');
        } else if (act === 'apply-site') {
          var siteSel2 = document.getElementById('mapSiteSel');
          applyUploadToSite(item.id, siteSel2 ? siteSel2.value : S.settings.site);
          setModule('dashboard');
        }
        return;
      }
      var ruleBtn = ev.target.closest('[data-rule-act]');
      if (ruleBtn) {
        var rid = ruleBtn.getAttribute('data-rule-id');
        var ract = ruleBtn.getAttribute('data-rule-act');
        var rule2 = S.rules.filter(function (r) { return r.id === rid; })[0];
        if (!rule2) return;
        if (ract === 'apply') {
          var item2 = S.uploads[S.currentUploadId]; if (!item2) return;
          item2.mapping = SE.Mapping.applyRuleToMapping(item2.mapping, rule2);
          item2.ruleApplied = rule2.name;
          await saveUpload(item2);
          var idxE = S.uploadIndex.filter(function (x) { return x.id === item2.id; })[0];
          if (idxE) { idxE.ruleApplied = rule2.name; saveIndex(); }
          var applied2 = Object.keys(S.settings.siteData).some(function (sid) { return S.settings.siteData[sid] && S.settings.siteData[sid].uploadId === item2.id; });
          if (applied2) recompute(); else S.report = null;
          renderAll();
          toast('규칙 “' + rule2.name + '”을 현재 데이터에 적용했습니다.', 'ok');
        } else if (ract === 'delete') {
          S.rules = S.rules.filter(function (r) { return r.id !== rid; });
          saveRules(); renderMapping();
          toast('매핑 규칙을 삭제했습니다.', 'ok');
        }
      }
    });
    // 분석 영역
    document.getElementById('analyticsBody').addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-an-tab]'); if (!t) return;
      S.analyticsTab = t.getAttribute('data-an-tab'); renderAnalytics(); seHistSync();
    });
    // AI 영역
    var aiBody = document.getElementById('aiBody');
    aiBody.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ai-act]'); if (!b) return;
      var act = b.getAttribute('data-ai-act');
      if (act === 'regen') {
        S.aiRule = SE.AI.generateRule(S.analysis, S.status);
        renderAI(); toast('규칙·통계 기반 분석을 다시 생성했습니다.', 'ok');
      } else if (act === 'to-report') {
        setModule('report'); S.settings.reportType = 'monthly'; generateReport('monthly');
      } else if (act === 'gemini') {
        runGemini();
      } else if (act === 'clear-key') {
        S.geminiKeySession = ''; SE.session.remove(KEYS.sessionKey);
        var keyEl = document.getElementById('geminiKey'); if (keyEl) keyEl.value = '';
        var ks = document.getElementById('keyState'); if (ks) ks.textContent = '세션 키를 삭제했습니다.';
        toast('세션에 보관된 Gemini 키를 삭제했습니다.', 'ok');
      }
    });
    aiBody.addEventListener('input', function (ev) {
      if (ev.target.id === 'geminiKey') {
        var v = ev.target.value.trim();
        S.geminiKeySession = v;
        if (v) SE.session.set(KEYS.sessionKey, v); else SE.session.remove(KEYS.sessionKey);
        var ks = document.getElementById('keyState');
        if (ks) ks.textContent = v ? ('세션에 키 보관 중 (끝 4자리 ••••' + v.slice(-4) + ') · 저장소에 기록되지 않음') : '키는 이 화면 세션(sessionStorage)에만 보관되며 파일·localStorage에 저장되지 않습니다.';
      }
    });
    aiBody.addEventListener('change', function (ev) {
      if (ev.target.id === 'geminiModel') { S.settings.geminiModel = ev.target.value; saveSettings(); }
    });
    // 보고서 영역
    var reportBody = document.getElementById('reportBody');
    reportBody.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-report-act]'); if (!b) return;
      var act = b.getAttribute('data-report-act');
      if (act === 'generate') { generateReport(S.settings.reportType); }
      else if (act === 'xlsx') {
        try {
          var res = SE.Report.exportXlsx(S.analysis, { comparisons: S.comparison, aiRule: S.aiRule, aiGemini: S.aiGemini });
          SE.downloadBlob(res.filename, res.blob);
          toast('Excel 내보내기: ' + res.filename + ' (' + Math.round(res.bytes / 1024) + ' KB · ' + res.sheetCount + '시트)', 'ok');
        } catch (err) { toast('Excel 내보내기 실패: ' + err.message, 'err'); }
      } else if (act === 'csv') {
        try {
          var res2 = SE.Report.exportCsv(S.analysis);
          SE.downloadBlob(res2.filename, res2.blob);
          toast('CSV 내보내기: ' + res2.filename + ' (' + Math.round(res2.bytes / 1024) + ' KB)', 'ok');
        } catch (err) { toast('CSV 내보내기 실패: ' + err.message, 'err'); }
      } else if (act === 'print') {
        if (!S.report) generateReport(S.settings.reportType, true);
        setTimeout(function () { try { global.print(); } catch (err) {} }, 60);
      }
    });
    reportBody.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.name === 'reportType') { S.settings.reportType = t.value; saveSettings(); generateReport(t.value, true); }
      else if (t.id === 'reportMonth') { S.settings.reportMonth = t.value; saveSettings(); generateReport('monthly', true); }
      else if (t.id === 'incKpi') { S.settings.includeKpi = t.checked; saveSettings(); if (S.report) generateReport('monthly', true); }
      else if (t.id === 'incTrend') { S.settings.includeTrend = t.checked; saveSettings(); if (S.report) generateReport('monthly', true); }
      else if (t.id === 'incMonthly') { S.settings.includeMonthly = t.checked; saveSettings(); if (S.report) generateReport('monthly', true); }
      else if (t.id === 'incAnomaly') { S.settings.includeAnomaly = t.checked; saveSettings(); if (S.report) generateReport('monthly', true); }
      else if (t.id === 'incAi') { S.settings.includeAi = t.checked; saveSettings(); if (S.report) generateReport('monthly', true); }
    });
  }

  /* ============================================================
     초기화
     ============================================================ */
  async function init() {
    try {
      loadSettings();
      loadRules();
      loadIndex();
      S.geminiKeySession = SE.session.get(KEYS.sessionKey, '') || '';
      await loadUploads();
      applyLogoSlots();
      bindStaticEvents();
      recompute();
      renderAll();
      initFacility();
      setModule('dashboard', true);
      renderFacilityHud();
      document.documentElement.setAttribute('data-se-ready', '1');
      global.SUVIOL_APP = {
        version: '1.0.0',
        getState: function () { return S; },
        getAnalysis: function () { return S.analysis; },
        getComparison: function () { return S.comparison; },
        getFacilityDebug: function () { return S.facility ? S.facility.getDebug() : null; },
        getFacilityView: function () { return S.facility; },
        setModule: setModule,
        recompute: recompute,
        renderAll: renderAll,
        generateReport: generateReport,
        toast: toast
      };
    } catch (err) {
      S.initError = err;
      if (global.console) console.error('[SUVIOL E-ENGINE] 초기화 오류:', err);
      var main = document.getElementById('main');
      if (main) {
        var d = document.createElement('div');
        d.className = 'panel';
        d.style.cssText = 'margin:18px;border-color:rgba(255,48,79,.5)';
        d.innerHTML = '<h2 style="font-size:15px;color:#ff9aa6">초기화 중 오류가 발생했습니다</h2><p class="small muted" style="margin-top:6px">' + e(err && err.message ? err.message : String(err)) + '</p>';
        main.prepend(d);
      }
    }
  }

  /* ============================================================
     상단 왼쪽 로고(브랜드) 클릭 뒤로가기 통일
     · 하위 모듈/모달에서는 직전 모듈로(history.back())
     · 🏠 Portal HOME(a.tb-home, #lockHome)은 클릭을 가로채지 않는다 — 항상 href="../" = env 메인 포털(/env/)로 바로 이동(2026-12-29)
     ============================================================ */
  function seAtRoot(){
    var st = history.state;
    return !!(st && st.se === 1 && st.mod === 'dashboard' && !st.modal);
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var brand = t.closest('.tb-brand');
    if (brand && !t.closest('a, button, input, select, textarea, label')) {
      if (!seAtRoot()) { ev.preventDefault(); history.back(); }
      else { try { global.scrollTo(0, 0); } catch (_) {} }
    }
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})(window);
