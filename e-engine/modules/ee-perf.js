/* ══════════════════════════════════════════════════════════════════════════
   MODULE ⑥ 대용량 처리 성능 — 10,000건+ 처리 · 다중 파일 파싱 · 프레임/메모리 실측
   · 합성 대용량 레코드(기본 10,000건)로 변환·검증·직렬화·적용·화면 렌더 시간을 실측.
   · 다중 파일(5 × 2,000행 CSV) 파싱·자동 판별 처리량 실측.
   · 장시간(10초) 프레임(FPS)·JS 힙·DOM 노드 추이 모니터.
   · 측정 중 임시로 쓴 오버라이드는 끝나면 원래 값으로 100% 되돌린다.
   ══════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
if (!window.EESYS || !window.__EE) return;
var SYS = window.EESYS, EE = window.__EE;
var esc = SYS.esc;
var OVR = 'se_ee_override_v1';

function ms(t){ return Math.round(t * 10) / 10; }
function pad2(n){ return (n < 10 ? '0' : '') + n; }
function dateShift(days){ var d = new Date(2026, 11, 26); d.setDate(d.getDate() - days); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

var TAGS = (function(){
  var t = []; try { (EE.D.equip37 || []).forEach(function(e){ if (e.tag) t.push(String(e.tag)); }); } catch (e) {}
  if (!t.length) t = ['G-1101A', 'G-1101B', 'PU-1701A', 'BL-1601A', 'DH-1501'];
  return t;
})();

function genRows(type, n){
  n = n || 10000; var out = new Array(n), i;
  if (type === 'equip'){
    for (i = 0; i < n; i++) out[i] = { tag: TAGS[i % TAGS.length], name: TAGS[i % TAGS.length] + ' 벤치 설비', date: dateShift(i % 700), type: (i % 13 === 0 ? '교체' : (i % 97 === 0 ? '고장' : '점검')), result: '정상', worker: '환경관리자', content: '벤치마크 이력 #' + i };
  } else if (type === 'log'){
    for (i = 0; i < n; i++) out[i] = { ts: dateShift(Math.floor(i / 24)) + ' ' + pad2(i % 24) + ':00', tag: 'SENSOR-' + (i % 24), value: String(Math.round((10 + (i % 40) * 0.37) * 100) / 100) };
  } else if (type === 'wq'){
    for (i = 0; i < n; i++){ var dd = new Date(2026, 11, 26); dd.setDate(dd.getDate() - Math.floor(i / 6)); out[i] = { date: dd.getFullYear() + '-' + pad2(dd.getMonth() + 1) + '-' + pad2(dd.getDate()), pH: '7.' + (i % 9), BOD: '7.' + (i % 7), COD: '12.' + (i % 9), TOC: String(9 + (i % 12) * 0.1), SS: '1.' + (i % 5), 'T-N': '1.' + (i % 9), 'T-P': '0.0' + (i % 9), F: '0.' + (i % 9) }; }
  } else if (type === 'risk'){
    var mj = ['PROCESS', 'EQUIPMENT', 'CHEMICAL', 'ENVIRONMENT', 'WORK'];
    for (i = 0; i < n; i++) out[i] = { no: 'BENCH-' + i, maj: mj[i % 5], task: '벤치 작업 ' + (i % 50), hazard: '벤치 위험요인 ' + (i % 30), accident: '전도', risk: String((i % 15) + 1), proc: '벤치 공정' };
  } else {
    for (i = 0; i < n; i++) out[i] = { id: 'B-' + i, name: '벤치 항목 ' + (i % 20), level_pct: String(i % 101), cap: '1,000 L', unit: 'L/h', use: '벤치' };
  }
  return out;
}

function genCsv(type, n, offset){
  offset = offset || 0;
  var head = type === 'equip' ? ['tag', 'name', 'date', 'type', 'result', 'worker', 'content'] : ['ts', 'tag', 'value'];
  var lines = [head.join(',')];
  for (var i = 0; i < n; i++){
    var k = offset + i;
    if (type === 'equip') lines.push([TAGS[k % TAGS.length], 'CSV벤치 설비', dateShift(k % 700), (k % 13 === 0 ? '교체' : '점검'), '정상', '환경관리자', '다중파일 행 ' + k].join(','));
    else lines.push([dateShift(Math.floor(k / 24)) + ' ' + pad2(k % 24) + ':00', 'SENSOR-' + (k % 24), String(10 + (k % 40) * 0.1)].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

var M = { large: null, multi: null, monitor: null, monTimer: null, running: false };

function runLarge(n, type){
  n = Math.max(10, Math.min(50000, Number(n) || 10000));
  var r = { at: SYS.nowStr(), n: n, type: type, steps: {}, ok: true, note: '' };
  var t;
  t = performance.now(); var recs = genRows(type, n); r.steps.gen = ms(performance.now() - t);
  t = performance.now(); var ds = window.__EE_UP.build(type, recs); r.steps.build = ms(performance.now() - t);
  t = performance.now(); var rep = window.EESYS_INTEGRITY ? window.EESYS_INTEGRITY.validateRecs(type, recs) : null; r.steps.validate = ms(performance.now() - t);
  r.issues = rep ? { err: rep.issues.filter(function(x){ return x.lvl === 'err'; }).length, warn: rep.issues.filter(function(x){ return x.lvl === 'warn'; }).length } : null;
  t = performance.now(); var json = JSON.stringify(ds); r.steps.stringify = ms(performance.now() - t);
  r.outBytes = json.length;
  r.outKeys = (ds && typeof ds === 'object' && !Array.isArray(ds)) ? Object.keys(ds).length : (Array.isArray(ds) ? ds.length + ' rows' : 0);

  var before = null; try { before = localStorage.getItem(OVR); } catch (e) {}
  try {
    var o = before ? JSON.parse(before) : { v: 1, datasets: {} };
    o.datasets = o.datasets || {};
    o.datasets[type] = ds; o.v = 1; o.updatedAt = SYS.nowStr();
    var saved = true;
    t = performance.now();
    try { localStorage.setItem(OVR, JSON.stringify(o)); } catch (e) { saved = false; r.note = 'localStorage 한도 초과 — 적용·렌더는 건너뜀(메모리 처리만 측정)'; }
    r.steps.save = ms(performance.now() - t);
    if (saved){
      t = performance.now(); if (window.__EE_APPLY_OVR) window.__EE_APPLY_OVR(); r.steps.apply = ms(performance.now() - t);
      /* 데이터가 반영된 콘텐츠 뷰(brief·status·ww·utility·capa)의 템플릿 생성 + HTML 파싱 시간을 실측한다.
         3D 씬 해제/재구성은 데이터와 무관한 고정 비용이라 제외(EE.render 를 쓰지 않고 뷰 함수만 직접 호출). */
      var views = ['brief', 'status', 'ww', 'utility', 'capa']; r.views = {}; var total = 0;
      views.forEach(function(v){
        var tv = performance.now(); var html = '';
        try { html = (window.__EE_VIEWS && window.__EE_VIEWS[v]) ? window.__EE_VIEWS[v]() : ''; } catch (e) {}
        try { var tmp = document.createElement('div'); tmp.innerHTML = html; tmp = null; } catch (e2) {}
        r.views[v] = ms(performance.now() - tv); total += r.views[v];
      });
      r.steps.renderTotal = ms(total);
    }
  } catch (e) { r.ok = false; r.note = '오류: ' + (e.message || e); }
  finally {
    try { if (before == null) localStorage.removeItem(OVR); else localStorage.setItem(OVR, before); } catch (e) {}
    try { if (window.__EE_APPLY_OVR) window.__EE_APPLY_OVR(); } catch (e) {}
    try { EE.render(); } catch (e) {}
  }
  r.total = ms(r.steps.gen + r.steps.build + r.steps.validate + r.steps.stringify + (r.steps.save || 0) + (r.steps.apply || 0) + (r.steps.renderTotal || 0));
  r.perSec = r.total > 0 ? Math.round(n / (r.total / 1000)) : 0;
  r.verdict = r.total < 1500 ? '양호' : (r.total < 4000 ? '보통' : '느림');
  M.large = r;
  try { var pv = SYS.lsGet(SYS.K.perf, {}) || {}; pv.large = { at: r.at, n: n, type: type, total: r.total, verdict: r.verdict }; SYS.lsSet(SYS.K.perf, pv); } catch (e) {}
  SYS.log('ANALYSIS', { target: '대용량 처리 벤치마크', memo: n + '건(' + type + ') · 총 ' + r.total + 'ms · ' + r.verdict, skipDiff: true });
  return r;
}

function runMulti(files, rows){
  files = files || 5; rows = rows || 2000;
  var r = { at: SYS.nowStr(), files: files, rowsPerFile: rows, ok: true };
  var texts = []; for (var i = 0; i < files; i++) texts.push(genCsv('equip', rows, i * rows));
  var t = performance.now(); var totalRows = 0, detected = null;
  for (var j = 0; j < texts.length; j++){
    var parsed = window.__EE_UP.parseDelimited(texts[j], ',');
    var headers = parsed[0]; var dataRows = parsed.slice(1);
    totalRows += dataRows.length;
    if (j === 0 && window.__EE_UP.detect){ try { detected = window.__EE_UP.detect('CSV', headers, dataRows); } catch (e) {} }
  }
  r.parseMs = ms(performance.now() - t);
  r.totalRows = totalRows; r.bytes = texts.reduce(function(a, s){ return a + s.length; }, 0);
  r.detected = detected ? (detected.type + ' (점수 ' + detected.score + ')') : '—';
  r.perSec = r.parseMs > 0 ? Math.round(totalRows / (r.parseMs / 1000)) : 0;
  r.verdict = r.parseMs < 1500 ? '양호' : (r.parseMs < 4000 ? '보통' : '느림');
  M.multi = r;
  SYS.log('ANALYSIS', { target: '다중 파일 파싱 벤치마크', memo: files + '파일 × ' + rows + '행 = ' + totalRows + '행 · ' + r.parseMs + 'ms', skipDiff: true });
  return r;
}

/* ── 10초 프레임·메모리 모니터 ── */
function startMonitor(seconds){
  if (M.monTimer){ stopMonitor(); }
  seconds = Math.max(2, Math.min(60, Number(seconds) || 10));
  M.monitor = { at: SYS.nowStr(), seconds: seconds, samples: [], done: false };
  M.running = true;
  var t0 = performance.now(), last = t0, frames = 0, raf = 0, sec = 0;
  function heap(){ try { return (window.performance && performance.memory) ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null; } catch (e) { return null; } }
  function dom(){ try { return document.getElementsByTagName('*').length; } catch (e) { return 0; } }
  function tick(ts){
    if (!M.running || !M.monitor) return;
    frames++;
    if (ts - last >= 1000){
      sec++;
      var el = (ts - t0) / 1000;
      M.monitor.samples.push({ s: Math.round(el * 10) / 10, fps: Math.round(frames * 1000 / (ts - last) * 10) / 10, heap: heap(), dom: dom() });
      frames = 0; last = ts;
      if (SYS.opened && SYS.currentTab === 'perf') SYS.refresh();
      if (el >= seconds - 0.05){ stopMonitor(); return; }
    }
    raf = requestAnimationFrame(tick);
  }
  M._raf = raf; raf = requestAnimationFrame(tick);
  function stop(){ M.running = false; try { cancelAnimationFrame(raf); } catch (e) {} finish(); }
  M._stop = stop;
  M.monTimer = setTimeout(stop, (seconds + 1) * 1000);
  SYS.log('ANALYSIS', { target: '프레임·메모리 모니터 시작', memo: seconds + '초', skipDiff: true });
}
function finish(){
  if (!M.monitor || M.monitor.done) return;
  M.monitor.done = true; M.running = false;
  try { clearTimeout(M.monTimer); } catch (e) {} M.monTimer = null;
  var sm = M.monitor.samples || [];
  if (sm.length){
    var fps = sm.map(function(x){ return x.fps; });
    M.monitor.avg = Math.round(fps.reduce(function(a, b){ return a + b; }, 0) / fps.length * 10) / 10;
    M.monitor.min = Math.min.apply(null, fps);
    var hs = sm.filter(function(x){ return x.heap != null; }).map(function(x){ return x.heap; });
    M.monitor.heapStart = hs.length ? hs[0] : null; M.monitor.heapEnd = hs.length ? hs[hs.length - 1] : null;
    M.monitor.heapDelta = (hs.length >= 2) ? Math.round((hs[hs.length - 1] - hs[0]) * 10) / 10 : null;
    M.monitor.domStart = sm[0].dom; M.monitor.domEnd = sm[sm.length - 1].dom; M.monitor.domDelta = M.monitor.domEnd - M.monitor.domStart;
    M.monitor.verdict = (M.monitor.avg >= 30 && (M.monitor.heapDelta == null || M.monitor.heapDelta < 5)) ? '양호' : (M.monitor.avg >= 15 ? '보통' : '저하');
  } else { M.monitor.verdict = '표본 없음'; }
  try { var pv = SYS.lsGet(SYS.K.perf, {}) || {}; pv.monitor = { at: M.monitor.at, avg: M.monitor.avg, min: M.monitor.min, heapDelta: M.monitor.heapDelta, verdict: M.monitor.verdict }; SYS.lsSet(SYS.K.perf, pv); } catch (e) {}
  SYS.log('ANALYSIS', { target: '프레임·메모리 모니터 완료', memo: '평균 ' + M.monitor.avg + ' FPS · 최저 ' + M.monitor.min + ' · 힙 Δ ' + M.monitor.heapDelta + 'MB · ' + M.monitor.verdict, skipDiff: true });
}
function stopMonitor(){ M.running = false; try { if (M._stop) M._stop(); else cancelAnimationFrame(M._raf); } catch (e) { finish(); } }

function panel(){
  var lg = M.large, mu = M.multi, mon = M.monitor;
  var prev = SYS.lsGet(SYS.K.perf, null);
  var h = '';
  h += '<div class="sys-grid">'
    + '<div class="kpi"><b class="' + (lg ? (lg.verdict === '양호' ? 'g' : lg.verdict === '보통' ? 'y' : 'r') : '') + '">' + (lg ? lg.total + 'ms' : '—') + '</b><span>10,000건 처리 총 시간</span><em>' + (lg ? (lg.n + '건 · ' + lg.type + ' · ' + lg.perSec + '건/s') : '실행 전') + '</em></div>'
    + '<div class="kpi"><b class="' + (mu ? (mu.verdict === '양호' ? 'g' : 'y') : '') + '">' + (mu ? mu.totalRows : '—') + '</b><span>다중 파일 파싱 행 수</span><em>' + (mu ? ('5파일 × 2,000 · ' + mu.parseMs + 'ms') : '실행 전') + '</em></div>'
    + '<div class="kpi"><b class="' + (mon && mon.done ? (mon.verdict === '양호' ? 'g' : mon.verdict === '보통' ? 'y' : 'r') : '') + '">' + (mon && mon.done ? mon.avg + ' FPS' : (M.running ? '측정 중…' : '—')) + '</b><span>프레임 모니터 (10초)</span><em>' + (mon && mon.done ? ('최저 ' + mon.min + ' · 힙 Δ ' + mon.heapDelta + 'MB') : '실행 전') + '</em></div>'
    + '<div class="kpi"><b>' + (prev && prev.large ? esc(String(prev.large.at || '').slice(5, 16)) : '—') + '</b><span>마지막 벤치마크 기록</span><em>' + (prev && prev.large ? (prev.large.n + '건 · ' + prev.large.total + 'ms · ' + esc(prev.large.verdict)) : '없음') + '</em></div>'
    + '</div>';

  h += '<div class="card mt6"><div class="card-title">⚡ 대용량 처리 벤치마크 <small>10,000건 이상 · 임시 적용 후 원복</small></div>'
    + '<div class="row mt6">'
    + '<label class="sys-lbl" for="perfN" style="margin:0">건수</label><input id="perfN" class="sys-inp" type="number" min="10" max="50000" step="1000" value="10000" data-testid="perf-n" style="width:110px">'
    + '<label class="sys-lbl" for="perfType" style="margin:0">데이터</label><select id="perfType" class="sys-inp" data-testid="perf-type">'
    + '<option value="equip">폐수 설비이력 (equip)</option><option value="log">폐수 운영일지 (log)</option><option value="wq">자가측정 (wq)</option><option value="risk">위험성평가 (risk)</option><option value="chem">약품탱크 (chem)</option></select>'
    + '<button class="btn sm pri" type="button" data-sact="perf-large" data-testid="perf-large">▶ 대용량 처리 실행</button>'
    + '</div>'
    + '<div class="row mt6">'
    + '<button class="btn sm gh" type="button" data-sact="perf-multi" data-testid="perf-multi">▶ 다중 파일 5 × 2,000행 파싱</button>'
    + '<button class="btn sm gh" type="button" data-sact="perf-dl-csv" data-testid="perf-dl-csv">⬇ 10,000행 테스트 CSV 내려받기</button>'
    + '<span class="tiny">내려받은 CSV를 통합 업로드에 올리면 실제 업로드 경로로 같은 규모를 시험할 수 있습니다.</span>'
    + '</div>';
  if (lg){
    h += '<div class="mt6" data-testid="perf-large-result">'
      + '<div class="row"><span class="chip ' + (lg.verdict === '양호' ? 'g' : lg.verdict === '보통' ? 'y' : 'r') + '">' + esc(lg.verdict) + '</span><span class="chip">' + lg.n + '건 · ' + esc(lg.type) + '</span><span class="chip">총 ' + lg.total + 'ms</span><span class="chip">' + lg.perSec + '건/s</span><span class="chip">출력 ' + SYS.bytes(lg.outBytes) + '</span>' + (lg.issues ? '<span class="chip">검증 오류 ' + lg.issues.err + ' · 경고 ' + lg.issues.warn + '</span>' : '') + '</div>'
      + '<div class="sys-kv mt6">'
      + '<div><span>생성</span><b>' + lg.steps.gen + ' ms</b></div>'
      + '<div><span>변환(buildOverrideDataset)</span><b>' + lg.steps.build + ' ms</b></div>'
      + '<div><span>무결성 검증</span><b>' + lg.steps.validate + ' ms</b></div>'
      + '<div><span>직렬화</span><b>' + lg.steps.stringify + ' ms</b></div>'
      + '<div><span>저장+적용</span><b>' + (lg.steps.save != null ? (lg.steps.save + ' + ' + (lg.steps.apply == null ? '-' : lg.steps.apply)) : '-') + ' ms</b></div>'
      + '<div><span>화면 렌더 합계 (5뷰 · 3D 제외)</span><b>' + (lg.steps.renderTotal != null ? lg.steps.renderTotal + ' ms (' + Object.keys(lg.views || {}).map(function(v){ return v + ' ' + lg.views[v]; }).join(' · ') + ')' : '건너뜀') + '</b></div>'
      + '</div>'
      + (lg.note ? '<div class="banner y mt6"><span>ℹ️</span><div>' + esc(lg.note) + '</div></div>' : '')
      + '<div class="tiny mt6">측정 ' + esc(lg.at) + ' · 임시 오버라이드는 원래 값으로 되돌렸습니다.</div></div>';
  }
  h += '</div>';

  if (mu){
    h += '<div class="card mt6" data-testid="perf-multi-result"><div class="card-title">📚 다중 파일 파싱 <small>' + esc(mu.at) + '</small></div>'
      + '<div class="row mt6"><span class="chip ' + (mu.verdict === '양호' ? 'g' : 'y') + '">' + esc(mu.verdict) + '</span><span class="chip">' + mu.files + '파일 × ' + mu.rowsPerFile + '행 = ' + mu.totalRows + '행</span><span class="chip">' + mu.parseMs + 'ms</span><span class="chip">' + mu.perSec + '행/s</span><span class="chip">' + SYS.bytes(mu.bytes) + '</span><span class="chip b">자동 판별: ' + esc(mu.detected) + '</span></div></div>';
  }

  h += '<div class="card mt6"><div class="card-title">📈 장시간 실행 모니터 (프레임 · 메모리 · DOM) <small>1초 간격 10초</small></div>'
    + '<div class="row mt6"><button class="btn sm ' + (M.running ? 'red' : 'pri') + '" type="button" data-sact="perf-monitor" data-testid="perf-monitor">' + (M.running ? '■ 모니터 정지' : '▶ 10초 모니터 시작') + '</button>'
    + (mon ? '<span class="tiny">' + esc(mon.at) + ' · ' + mon.samples.length + ' / ' + mon.seconds + '초 표본</span>' : '') + '</div>';
  if (mon){
    h += '<div class="mt6" data-testid="perf-monitor-result">';
    if (mon.done) h += '<div class="row"><span class="chip ' + (mon.verdict === '양호' ? 'g' : mon.verdict === '보통' ? 'y' : 'r') + '">' + esc(mon.verdict) + '</span><span class="chip">평균 ' + mon.avg + ' FPS</span><span class="chip">최저 ' + mon.min + ' FPS</span><span class="chip">힙 ' + (mon.heapStart == null ? 'N/A' : mon.heapStart + ' → ' + mon.heapEnd + ' MB (Δ ' + mon.heapDelta + ')') + '</span><span class="chip">DOM ' + mon.domStart + ' → ' + mon.domEnd + ' (Δ ' + mon.domDelta + ')</span></div>';
    if (mon.samples.length){
      h += '<div class="tw mt6"><table><thead><tr><th>초</th><th>FPS</th><th>JS 힙(MB)</th><th>DOM 노드</th></tr></thead><tbody>'
        + mon.samples.map(function(s){ return '<tr><td>' + s.s + '</td><td>' + s.fps + '</td><td>' + (s.heap == null ? 'N/A' : s.heap) + '</td><td>' + s.dom + '</td></tr>'; }).join('')
        + '</tbody></table></div>';
    }
    h += '</div>';
  }
  h += '</div>';
  return h;
}

var MOD = {
  id: 'perf', order: 6, ico: '⚡', label: '성능', en: 'PERFORMANCE',
  title: '⑥ 대용량 처리 성능 — 10,000건+ 처리 · 다중 파일 · 프레임/메모리 실측',
  desc: '10,000건 이상 대용량 레코드의 변환·검증·적용·렌더 시간, 다중 파일(5 × 2,000행) 파싱 처리량, 10초 프레임·JS 힙·DOM 추이를 실측합니다.',
  panel: panel,
  actions: {
    'perf-large': function(){
      if (!SYS.require('ADMIN', 'perf-large')) return;
      var nEl = document.getElementById('perfN'); var tEl = document.getElementById('perfType');
      var n = nEl ? Number(nEl.value) : 10000; var type = tEl ? tEl.value : 'equip';
      SYS.toast('대용량 처리 측정 중… (' + n + '건)', 'ok');
      setTimeout(function(){ try { runLarge(n, type); } catch (e) { SYS.toast('벤치마크 오류: ' + (e.message || e), 'bad'); } if (SYS.opened) SYS.refresh(); }, 30);
    },
    'perf-multi': function(){ try { runMulti(5, 2000); } catch (e) { SYS.toast('오류: ' + (e.message || e), 'bad'); } SYS.refresh(); },
    'perf-dl-csv': function(){
      var nEl = document.getElementById('perfN'); var n = nEl ? Number(nEl.value) : 10000;
      var csv = genCsv('equip', Math.max(10, Math.min(50000, n)), 0);
      SYS.download('E-ENGINE_벤치마크_설비이력_' + n + '행.csv', '\uFEFF' + csv, 'text/csv;charset=utf-8');
      SYS.toast(n + '행 테스트 CSV를 내려받았습니다', 'ok');
    },
    'perf-monitor': function(){ if (M.running) stopMonitor(); else startMonitor(10); SYS.refresh(); }
  },
  selfTest: function(){
    return { ok: !!(window.__EE_UP && window.__EE_UP.build && window.__EE_UP.parseDelimited), detail: '벤치마크 ' + (M.large ? M.large.n + '건 ' + M.large.total + 'ms' : '미실행') + ' · 모니터 ' + (M.monitor && M.monitor.done ? M.monitor.avg + ' FPS' : '미실행') };
  }
};
SYS.register(MOD);

window.EESYS_PERF = { state: M, genRows: genRows, genCsv: genCsv, runLarge: runLarge, runMulti: runMulti, startMonitor: startMonitor, stopMonitor: stopMonitor };
})();
