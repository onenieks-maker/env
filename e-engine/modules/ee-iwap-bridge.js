/* SUVIOL E-ENGINE — 폐수(WWT) 데이터 어댑터 · IWAP 연동 브리지 훅 (2026-12-29)
   ─────────────────────────────────────────────────────────────────────────────
   목적: E-ENGINE 폐수 모듈과 향후 IWAP 단독 앱(.bat Chrome 실행) 연동을 위한 표준 경계만 먼저 정의한다.
   · IWAP 자체(../iwap/, .bat)는 수정하지 않는다. 이 파일은 E-ENGINE 쪽 어댑터/슬롯이다.
   · 현재 provider = 'local' (E-ENGINE 내장 스냅샷 데이터 D).
   · 교환 순서: 1단계 JSON 파일 내보내기/가져오기 → 2단계 localhost 브리지 → 3단계 API.
   · 데이터 계약(Data Contract): schemaVersion / source / sourceId / timestamp / unit / quality / status
   · 내부 이벤트: eengine:wastewater:updated · eengine:asset:status-changed ·
                  eengine:wastewater:analysis-ready · eengine:iwap:connection-changed
   · 새 저장 키(기존 se_ee_* 키와 분리): suviol_iwap_config_v1 · suviol_iwap_cache_v1 · suviol_iwap_sync_v1
   ───────────────────────────────────────────────────────────────────────────── */
(function(){
'use strict';
var EE = window.__EE; if (!EE) return;
var D = EE.D || {};

var STORAGE = { config:'suviol_iwap_config_v1', cache:'suviol_iwap_cache_v1', sync:'suviol_iwap_sync_v1' };
var EVENTS = {
  updated: 'eengine:wastewater:updated',
  assetStatus: 'eengine:asset:status-changed',
  analysisReady: 'eengine:wastewater:analysis-ready',
  iwapConn: 'eengine:iwap:connection-changed'
};
var CONTRACT_VERSION = '1.0';
var provider = 'local';   /* 'local' = E-ENGINE 내장 스냅샷 · 'iwap' = IWAP 브리지(향후) */

function emit(name, detail){ try { document.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch(e){} }
function readLS(k){ try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch(e){ return null; } }
function writeLS(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch(e){ return false; } }
function snapTime(){ return (D.log && D.log.snapshot) || (D.meta && D.meta.built) || ''; }
function envelope(kind, data){
  return {
    schemaVersion: CONTRACT_VERSION,
    source: provider === 'local' ? 'E-ENGINE.local' : 'IWAP',
    sourceId: kind,
    module: 'WASTEWATER',
    site: 'MAGOK_DP2',
    generatedAt: new Date().toISOString(),
    timestamp: snapTime(),
    quality: provider === 'local' ? 'snapshot' : 'bridge',
    data: data || {}
  };
}
function rec(o){ /* 표준 레코드 메타 보강 */
  o = o || {};
  if (o.source == null) o.source = provider === 'local' ? 'E-ENGINE.local' : 'IWAP';
  if (o.timestamp == null) o.timestamp = snapTime();
  if (o.quality == null) o.quality = 'snapshot';
  if (o.unit == null) o.unit = '';
  if (o.status == null) o.status = '';
  return o;
}

var adapter = {
  GET_OVERVIEW: 'getOverview', GET_EQUIPMENT: 'getEquipment', GET_MEASUREMENTS: 'getMeasurements',
  GET_ALERTS: 'getAlerts', GET_ANALYSIS: 'getAnalysis', GET_CONNECTION_STATUS: 'getConnectionStatus',

  getOverview: function(){
    var wq = D.wq || {}, lg = D.log || {}, es = D.equipStats || {};
    return envelope('overview', {
      equipment: { rotating: (D.equip37 || []).length, operating: (D.equipExt74 || []).length, records: es.records || 0, gap8: (es.gap8 || []).slice(), stale: (es.stale || []).slice(), status: 'normal' },
      measurements: { rows: wq.rows || 0, lastDate: wq.lastDate || '', last: wq.last || {}, limits: wq.limits || {} },
      events: { logRecords: lg.records || 0, days: lg.days || 0 }
    });
  },
  getEquipment: function(){
    var rotating = (D.equip37 || []).map(function(e){ return rec(Object.assign({ sourceId: e.tag || e.id || '', status: e.st || '' }, e)); });
    var operating = (D.equipExt74 || []).map(function(e){ return rec({ sourceId: e.n || e.k || '', name: e.n || e.k || '', cat: e.c || '', use: e.u || '', std: e.std || '' }); });
    return envelope('equipment', { rotating: rotating, operating: operating });
  },
  getMeasurements: function(){
    var wq = D.wq || {};
    return envelope('measurements', { lastDate: wq.lastDate || '', rows: wq.rows || 0, last: wq.last || {}, limits: wq.limits || {}, unit: '' });
  },
  getAlerts: function(){ return envelope('alerts', { alerts: [] }); }, /* IWAP 이상예지 연동 시 채워질 슬롯 */
  getAnalysis: function(){ return envelope('analysis', { advisoryOnly: true, note: 'E-ENGINE 로컬 규칙 기반 요약 — IWAP EWMA/TOC 예측·이상예지 10종 결과는 향후 IWAP provider 교체로 수신' }); },
  getConnectionStatus: function(){
    return { provider: provider, connected: provider !== 'local', contractVersion: CONTRACT_VERSION, storage: STORAGE, config: readLS(STORAGE.config), lastSync: readLS(STORAGE.sync) };
  },
  setProvider: function(name){ if (name !== 'local' && name !== 'iwap') return false; provider = name; emit(EVENTS.iwapConn, adapter.getConnectionStatus()); return true; },
  ingest: function(payload){
    if (!payload || typeof payload !== 'object') return { ok:false, error:'payload 없음' };
    if (String(payload.schemaVersion) !== CONTRACT_VERSION) return { ok:false, error:'schemaVersion 불일치: ' + payload.schemaVersion };
    if (payload.module && payload.module !== 'WASTEWATER') return { ok:false, error:'module 불일치: ' + payload.module };
    var cache = { schemaVersion: CONTRACT_VERSION, source: payload.source || 'unknown', receivedAt: new Date().toISOString(), timestamp: payload.timestamp || payload.generatedAt || '', quality: payload.quality || 'imported', data: payload.data || {} };
    writeLS(STORAGE.cache, cache);
    writeLS(STORAGE.sync, { lastSyncAt: cache.receivedAt, source: cache.source, timestamp: cache.timestamp });
    emit(EVENTS.updated, { source: cache.source, timestamp: cache.timestamp, imported: true });
    return { ok:true, cached:true };
  },
  exportContract: function(){ return adapter.getOverview(); },
  on: function(name, fn){ document.addEventListener(name, fn); return function(){ document.removeEventListener(name, fn); }; }
};
window.EE_WW = adapter;
window.EE_EVENTS = EVENTS;

/* ── 폐수 모듈의 IWAP 연동 슬롯 UI 액션 ── */
var ACTS = window.__EE_ACTS || {};
if (ACTS){
  ACTS['ww-iwap-status'] = function(){
    var s = adapter.getConnectionStatus();
    var body = '<div data-testid="ww-iwap-status-body">'
      + '<div class="banner b"><span>🔌</span><div><b>provider ' + EE.esc(s.provider) + ' · 계약 v' + EE.esc(s.contractVersion) + ' · 연결 ' + (s.connected ? '됨' : '안 됨(로컬 스냅샷 사용)') + '</b><br>IWAP 단독 앱(.bat Chrome)은 별도 앱으로 그대로 두고, 이 슬롯은 데이터 계약으로만 연결합니다.</div></div>'
      + '<div class="sec-h"><h2>어댑터 인터페이스</h2><span class="line"></span></div>'
      + '<div class="row">' + ['getOverview()','getEquipment()','getMeasurements()','getAlerts()','getAnalysis()','getConnectionStatus()'].map(function(x){ return '<span class="chip b">' + x + '</span>'; }).join('') + '</div>'
      + '<div class="sec-h"><h2>저장 키(분리)</h2><span class="line"></span></div>'
      + '<div class="tiny"><code>' + EE.esc(s.storage.config) + '</code> (설정) · <code>' + EE.esc(s.storage.cache) + '</code> (IWAP 데이터 캐시) · <code>' + EE.esc(s.storage.sync) + '</code> (마지막 동기화)</div>'
      + '<div class="sec-h"><h2>최근 동기화</h2><span class="line"></span></div>'
      + '<div class="tiny">' + (s.lastSync ? EE.esc(JSON.stringify(s.lastSync)) : '아직 IWAP 데이터를 가져오지 않았습니다.') + '</div>'
      + '<div class="sec-h"><h2>내부 이벤트</h2><span class="line"></span></div>'
      + '<div class="row">' + Object.keys(EVENTS).map(function(k){ return '<span class="chip">' + EVENTS[k] + '</span>'; }).join('') + '</div>'
      + '</div>';
    EE.openModal('🔌 IWAP 연동 슬롯 — 상태', body);
  };
  ACTS['ww-iwap-export'] = function(){
    var txt = JSON.stringify(adapter.exportContract(), null, 2);
    var body = '<div data-testid="ww-iwap-export-body"><div class="tiny">E-ENGINE 폐수 데이터를 표준 계약(JSON)으로 내보내기 — IWAP 또는 다른 도구에서 읽을 수 있습니다.</div>'
      + '<textarea id="wwIwapOut" class="field" readonly style="width:100%;min-height:180px;margin-top:6px;font-family:var(--mono);font-size:11px">' + EE.esc(txt) + '</textarea>'
      + '<div class="row mt6"><button type="button" class="btn sm pri" data-act="ww-iwap-copy" data-testid="ww-iwap-copy">📋 복사</button></div></div>';
    EE.openModal('⬇ 폐수 계약 JSON 내보내기', body);
  };
  ACTS['ww-iwap-copy'] = function(){
    var t = document.getElementById('wwIwapOut');
    if (!t){ return; }
    try { t.select(); document.execCommand('copy'); } catch(e){}
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).catch(function(){}); } catch(e2){}
    EE.toast('복사되었습니다.', 'ok');
  };
  ACTS['ww-iwap-import'] = function(){
    var body = '<div data-testid="ww-iwap-import-body"><div class="tiny">IWAP(또는 표준 계약 JSON)이 내보낸 폐수 데이터를 붙여 넣고 가져오면 <code>' + STORAGE.cache + '</code> 에 캐시됩니다. 원본 운영 데이터는 변경하지 않습니다.</div>'
      + '<textarea id="wwIwapIn" class="field" style="width:100%;min-height:150px;margin-top:6px;font-family:var(--mono);font-size:11px" placeholder=\'{"schemaVersion":"1.0","module":"WASTEWATER","source":"IWAP","data":{...}}\'></textarea>'
      + '<div class="lab-err" id="wwIwapErr" hidden></div>'
      + '<div class="row mt6"><button type="button" class="btn sm pri" data-act="ww-iwap-ingest" data-testid="ww-iwap-ingest">⬆ 가져오기</button></div></div>';
    EE.openModal('⬆ IWAP JSON 가져오기', body);
  };
  ACTS['ww-iwap-ingest'] = function(){
    var t = document.getElementById('wwIwapIn'); var e = document.getElementById('wwIwapErr');
    var txt = t ? String(t.value || '').trim() : '';
    var msg = '', ok = false;
    if (!txt){ msg = 'JSON을 붙여 넣으세요.'; }
    else { try { var p = JSON.parse(txt); var r = adapter.ingest(p); ok = !!r.ok; msg = ok ? '가져오기 완료 — ' + STORAGE.cache + ' 에 캐시되었습니다.' : ('가져오기 실패: ' + r.error); } catch(err){ msg = 'JSON 파싱 오류: ' + err.message; } }
    if (e){ e.textContent = msg; e.hidden = false; }
    try { EE.toast(msg, ok ? 'ok' : 'bad'); } catch(err2){}
  };
}

emit(EVENTS.updated, { source:'E-ENGINE.local', boot:true });
})();
