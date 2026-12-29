/* ════════════════════════════════════════════════════════════════════════════
   SUVIOL E-ENGINE — 🛰 SIMOPS 4D COLLISION RADAR (독립 모듈 · 2026-12-29 신규)
   ─────────────────────────────────────────────────────────────────────────────
   정의: 동시작업의 '시간적 중복'과 '공간적 위험구역 중복'을 찾아내는 작업 간섭
         사전검토(Advisory) 시스템. 3D 좌표·거리·궤적 계산은 하지 않는다.
   원칙:
     · 독립 저장 키 eengine_simops_v1 만 쓰기 — 기존 se_ee_work_v1 · se_ee_labmaint_v1 ·
       se_ee_permit_v1 · se_ee_loto_v1 등은 '읽기 참조'만 하며 절대 변경하지 않는다.
     · 충돌은 사전 검토 경고이며 자동 작업중지·승인이 아니다(현장 담당자 확인·조치).
     · 법령 조문은 국가법령정보센터(law.go.kr) 원문 대조 완료(현행 시행 2026. 3. 2.):
       산업안전보건기준에 관한 규칙 제236조 · 제241조 · 제619조 · 제619조의2 ·
       제14조 · 제42조 · 제319조 · 제92조.
     · 시간·구역 불명확 → 임의 판정 대신 "판정 불가" 표시.
   확장 작업 모델:
     work_id, title, building, floor, zone, start_at, end_at,
     work_type(HOT_WORK/HEIGHT/CONFINED/ELECTRICAL/LOTO/OTHER),
     permit_id, equipment_id, loto_status(미확인/확인/해제), loto_scope,
     impact_zones[](고소작업 낙하물 영향구역), source_module, legacy_work_id, note
   ════════════════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
var EE = window.__EE; if (!EE) return;
var S = EE.STATE, esc = EE.esc, toast = EE.toast, ACTS = window.__EE_ACTS;
if (!ACTS) return;
function $(id){ return document.getElementById(id); }

var KEY = 'eengine_simops_v1';
var LEGACY = { lab: 'se_ee_labmaint_v1', work: 'se_ee_work_v1', permit: 'se_ee_permit_v1', loto: 'se_ee_loto_v1' };

var WORK_TYPES = {
  HOT_WORK:   { label: '화기작업',   ico: '🔥', color: '#ff7a6b', ink: '#1a0705' },
  HEIGHT:     { label: '고소작업',   ico: '🪜', color: '#ffd23f', ink: '#1b1500' },
  CONFINED:   { label: '밀폐공간',   ico: '🚪', color: '#6cabff', ink: '#04102a' },
  ELECTRICAL: { label: '전기작업',   ico: '⚡', color: '#c39bff', ink: '#14082a' },
  LOTO:       { label: 'LOTO 작업',  ico: '🔒', color: '#22e58a', ink: '#032112' },
  OTHER:      { label: '일반작업',   ico: '🧰', color: '#a9bddc', ink: '#0b1730' }
};
var WORK_TYPE_KEYS = ['HOT_WORK', 'HEIGHT', 'CONFINED', 'ELECTRICAL', 'LOTO', 'OTHER'];
var LOTO_STATES = ['미확인', '확인', '해제'];
var BUILDINGS = ['W1동', 'W2동', 'W3동', 'W4동', 'W5동', 'W6동', 'W7동', 'W8동', 'W9동', 'W10동', 'SLC동', 'RF동'];
var FLOORS = ['RF', '6F', '5F', '4F', '3F', '2F', 'B1F', 'B2F'];

/* ── 5대 충돌 규칙 + 통제 확인 항목 (법령 조문: 국가법령정보센터 원문 대조 완료) ── */
var RULES = {
  R1: { id: 'R1', rank: 1, name: '화기 × 인화성 물질', tag: '화기·인화성',
        law: '산업안전보건기준에 관한 규칙 제236조 · 제241조',
        lawDetail: '제236조(화재 위험이 있는 작업의 장소 등) · 제241조(화재위험작업 시의 준수사항)',
        advisory: '화기작업(용접·용단·연삭 등)과 인화성 물질·가연물 보관·취급 구역의 작업이 시간·구역상 겹칩니다. 인근 가연물 제거·방호, 용접불티 비산방지덮개·용접방화포, 소화기구 비치, 화재감시자 배치를 작업 전 확인하세요. (법령은 사업주의 안전조치 근거이며 일률 금지 조문이 아닙니다 — 사전 검토 경고)',
        checks: ['작업장 내 위험물 사용·보관 현황 파악', '인근 가연성물질 방호조치 및 소화기구 비치', '불꽃·불티 비산방지조치(덮개·방화포)', '화재감시자 지정 필요 여부 확인'] },
  R2: { id: 'R2', rank: 2, name: '화기 × 밀폐공간', tag: '화기·밀폐',
        law: '산업안전보건기준에 관한 규칙 제241조 · 제619조 · 제619조의2',
        lawDetail: '제241조(화재위험작업 시의 준수사항) · 제619조(밀폐공간 작업 프로그램의 수립·시행) · 제619조의2(산소 및 유해가스 농도의 측정 및 기록 등)',
        advisory: '화기작업과 밀폐공간 작업이 동일 구역 또는 영향구역에서 시간상 겹칩니다. 밀폐공간 작업 전 산소·유해가스 농도 측정, 환기, 감시인 배치, 화기·불티 유입 차단 여부를 확인하세요. (사전 검토 경고)',
        checks: ['산소·유해가스 농도 측정 결과 확인', '환기 상태 및 감시인 배치', '화기·불티의 밀폐공간 유입 차단', '작업 일시·장소·내용 출입구 게시'] },
  R3: { id: 'R3', rank: 3, name: '고소 × 하부 작업(낙하물 영향구역)', tag: '고소·하부',
        law: '산업안전보건기준에 관한 규칙 제14조 · 제42조',
        lawDetail: '제14조(낙하물에 의한 위험의 방지) · 제42조(추락의 방지)',
        advisory: '고소작업의 낙하물 영향구역으로 지정된 구역에서 같은 시간대 다른 작업이 진행됩니다. 낙하물 방지망·방호선반·출입금지구역 설정, 안전대 등 추락 방지 조치를 확인하세요. (사전 검토 경고)',
        checks: ['낙하물 영향구역 출입금지·출입통제', '낙하물 방지망·방호선반 설치 확인', '고소작업자 안전대·안전모 착용', '하부 작업 시간 분리 또는 중지 검토'] },
  R4: { id: 'R4', rank: 4, name: '전기작업 × LOTO 미확인', tag: '전기·LOTO미확인',
        law: '산업안전보건기준에 관한 규칙 제319조',
        lawDetail: '제319조(정전전로에서의 전기작업)',
        advisory: '같은 구역·설비에서 전기작업과 다른 작업이 겹치는데 전기작업의 에너지 차단·잠금(LOTO) 상태가 "확인"으로 등록되어 있지 않습니다. 작업 전 전로 차단·잠금장치·꼬리표 부착·검전 확인 여부를 확인하세요. (사전 검토 경고)',
        checks: ['해당 전로 차단 및 단로기 개방 확인', '잠금장치·꼬리표 부착 확인', '검전기로 무전압 확인', '잔류전하 방전·단락접지 확인'] },
  R5: { id: 'R5', rank: 5, name: 'LOTO 유지 중 설비 가동·시험', tag: 'LOTO·가동시험',
        law: '산업안전보건기준에 관한 규칙 제92조',
        lawDetail: '제92조(정비 등의 작업 시의 운전정지 등)',
        advisory: 'LOTO 확인(잠금 유지) 중인 설비에서 기동·시험 또는 다른 작업이 같은 시간대 겹칩니다. 기동장치 잠금·열쇠 별도 관리, 작업지휘자 배치, 정비 완료 전 운전 금지 여부를 확인하세요. (사전 검토 경고)',
        checks: ['기동장치 잠금 및 열쇠 별도 관리 확인', '작업지휘자 배치', '잠금 해제 전 기계 내부 점검·인원 확인', '시운전은 잠금 해제·인수인계 후 실시'] },
  C1: { id: 'C1', rank: 0, check: true, name: 'LOTO 대상 설비·차단 범위 연결 확인', tag: 'LOTO 연결',
        law: '산업안전보건기준에 관한 규칙 제92조',
        lawDetail: '제92조(정비 등의 작업 시의 운전정지 등)',
        advisory: 'LOTO가 "확인"으로 등록되었으나 작업 대상 설비(equipment_id) 또는 차단 범위(loto_scope)가 비어 있습니다. 정상 LOTO는 충돌이 아니라 작업 대상 설비와 차단 범위 연결 여부를 확인해야 합니다.',
        checks: ['작업 대상 설비 ID 기재', '차단 범위(밸브·차단기·단로기) 기재', '차단 범위와 대상 설비 연결 확인'] },
  C2: { id: 'C2', rank: 0, check: true, name: '화기작업 WORK PERMIT 미연결', tag: '화기 PERMIT',
        law: '산업안전보건기준에 관한 규칙 제241조',
        lawDetail: '제241조(화재위험작업 시의 준수사항)',
        advisory: '화기작업으로 등록되었으나 WORK PERMIT(permit_id)가 연결되지 않았습니다. 작업 전 화재예방 조치 확인 및 서면 게시 여부를 확인하세요.',
        checks: ['WORK PERMIT 연결', '작업내용·일시·안전점검·조치 서면 게시', '작업 전 확인 절차 이행'] }
};
var RULE_ORDER = ['R1', 'R2', 'R3', 'R4', 'R5'];

/* ───────── 저장소 (독립 키 eengine_simops_v1) ───────── */
function blank(){ return { schemaVersion: 1, revision: 0, updatedAt: '', works: [], actions: [], _ok: true }; }
function load(){
  try {
    var raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    var o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || !Array.isArray(o.works)) { var b = blank(); b._ok = false; return b; }
    o.actions = Array.isArray(o.actions) ? o.actions : [];
    o._ok = true; return o;
  } catch (e) { var b2 = blank(); b2._ok = false; return b2; }
}
function save(st){
  if (!st || !st._ok) { toast('SIMOPS 저장값을 읽을 수 없어 덮어쓰지 않았습니다.', 'bad'); return false; }
  var out = { schemaVersion: 1, revision: (st.revision || 0) + 1, updatedAt: nowIso(), works: st.works || [], actions: st.actions || [] };
  try { localStorage.setItem(KEY, JSON.stringify(out)); st.revision = out.revision; st.updatedAt = out.updatedAt; return true; }
  catch (e) { toast('저장 실패 — 브라우저 저장 공간을 확인하세요.', 'bad'); return false; }
}
function nowIso(){ try { return new Date().toISOString(); } catch (e) { return ''; } }
function nextWorkId(works){
  var max = 0; (works || []).forEach(function (w) { var m = String(w.work_id || '').match(/(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
  return 'SM-' + ('0000' + (max + 1)).slice(-4);
}
function nextActionId(actions){
  var max = 0; (actions || []).forEach(function (a) { var m = String(a.id || '').match(/(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
  return 'SA-' + ('0000' + (max + 1)).slice(-4);
}

/* ───────── 기존 데이터 '읽기 참조'만 (변경 없음) ───────── */
function legacyLab(){
  try { var o = EE.lget(LEGACY.lab, null); return (o && Array.isArray(o.items)) ? o.items : []; } catch (e) { return []; }
}
function legacyWorks(){
  try { var w = EE.lget(LEGACY.work, null); if (!Array.isArray(w) && EE.data && EE.data.myWorks) w = EE.data.myWorks(); return Array.isArray(w) ? w : []; } catch (e) { return []; }
}
function legacyPermits(){ try { var p = EE.lget(LEGACY.permit, null); return Array.isArray(p) ? p : []; } catch (e) { return []; } }
function legacyLoto(){ try { var l = EE.lget(LEGACY.loto, null); return (l && typeof l === 'object') ? l : {}; } catch (e) { return {}; } }

function guessType(text){
  var t = String(text || '');
  if (/용접|용단|그라인더|절단|화기|가열|연마|불꽃|토치/.test(t)) return 'HOT_WORK';
  if (/밀폐|맨홀|집수조|내부청소|내부 청소|탱크\s*내|수조\s*내|피트|반응조\s*내|내부\s*점검/.test(t)) return 'CONFINED';
  if (/전기|배전반|분전반|차단기|케이블|누전|전동기|인버터|MCC|전로|접지/.test(t)) return 'ELECTRICAL';
  if (/고소|사다리|외벽|천장|지붕|작업대|상부\s*배관|배관\s*상부|고층/.test(t)) return 'HEIGHT';
  if (/LOTO|로토|잠금/.test(t)) return 'LOTO';
  return 'OTHER';
}
function dateOnlyToRange(d, isEnd){
  var s = String(d || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return s + (isEnd ? 'T18:00' : 'T09:00');
}

/* ───────── 규칙 엔진 ───────── */
function parseT(s){ if (!s) return NaN; var t = new Date(s).getTime(); return isFinite(t) ? t : NaN; }
function validRange(w){ var a = parseT(w.start_at), b = parseT(w.end_at); return isFinite(a) && isFinite(b) && b > a; }
function hasLoc(w){ return !!(w && w.building && (w.floor || w.zone)); }
function norm(s){ return String(s == null ? '' : s).replace(/\s+/g, '').toUpperCase(); }
function sameLoc(a, b){
  return !!(a.building && b.building && norm(a.building) === norm(b.building) && norm(a.floor || '') === norm(b.floor || '') && norm(a.zone || '') !== '' && norm(a.zone || '') === norm(b.zone || ''));
}
function locText(w){ return [w.building || '동?', w.floor || '층?', w.zone || '구역?'].join(' · '); }
/* 고소작업 낙하물 영향구역(사전 지정)과 다른 작업 위치 일치 여부 — '아래층'이라는 이유만으로는 비교하지 않는다 */
function impactMatch(h, o){
  var arr = h.impact_zones || []; if (!arr.length) return false;
  var ob = norm(o.building), of = norm(o.floor), oz = norm(o.zone);
  for (var i = 0; i < arr.length; i++) {
    var parts = String(arr[i] || '').trim().split(/\s+/).filter(Boolean); if (!parts.length) continue;
    var ib = norm(parts[0]), ifl = parts[1] ? norm(parts[1]) : '', iz = parts.length > 2 ? norm(parts.slice(2).join('')) : '';
    if (ib && ob !== ib) continue;
    if (ifl && of !== ifl) continue;
    if (iz && oz !== iz) continue;
    if (!ob && !ib) continue;
    return true;
  }
  return false;
}
var FLAM_RE = /(인화|가연|화학물질|약품|케미컬|용제|시약|탱크|가스|LN2|스크러버|보관소|저장소|유해화학)/;
function isFlammable(w){ return FLAM_RE.test(String(w.zone || '') + ' ' + String(w.title || '') + ' ' + (w.impact_zones || []).join(' ')); }
var RUN_TEST_RE = /(시운전|기동|시험|가동|테스트|trial|run)/i;
function fmtDT(s){
  if (!s) return '—'; var d = new Date(s); if (!isFinite(d.getTime())) return String(s);
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function fmtHM(s){ var d = new Date(s); if (!isFinite(d.getTime())) return ''; var p = function (n) { return (n < 10 ? '0' : '') + n; }; return p(d.getHours()) + ':' + p(d.getMinutes()); }
function overlapMs(a, b){ var as = parseT(a.start_at), ae = parseT(a.end_at), bs = parseT(b.start_at), be = parseT(b.end_at); return Math.max(0, Math.min(ae, be) - Math.max(as, bs)); }

function evaluate(works, opts){
  opts = opts || {};
  var list = [], map = {}, checks = [], undetermined = [], involved = {};
  works = (works || []).filter(function (w) { return w && w.work_id; });
  function addRule(rid, a, b, extra){
    var ids = [a.work_id, b.work_id].sort();
    var key = rid + '|' + ids[0] + '|' + ids[1];
    if (map[key]) return;
    var rec = { key: key, rule: rid, a: a, b: b, ids: ids, overlap: overlapMs(a, b), extra: extra || '' };
    map[key] = rec; list.push(rec); involved[a.work_id] = true; involved[b.work_id] = true;
  }
  function addCheck(cid, w, msg){ var key = cid + '|' + w.work_id; if (map[key]) return; var rec = { key: key, rule: cid, work: w, msg: msg || '' }; map[key] = rec; checks.push(rec); }
  /* 단일 작업 점검 */
  works.forEach(function (w) {
    var miss = [];
    if (!validRange(w)) miss.push('시간(시작~종료)');
    if (!hasLoc(w)) miss.push('동·층/구역');
    if (miss.length) { undetermined.push({ work: w, reason: miss.join(', ') + ' 미입력 — 판정 불가' }); }
    if (w.work_type === 'ELECTRICAL' && w.loto_status !== '확인') addCheck('R4', w, '전기작업 LOTO 상태 "' + (w.loto_status || '미확인') + '" — 중첩 작업 없음(작업 전 차단·잠금 확인 필요)');
    if (w.loto_status === '확인' && (!w.equipment_id || !w.loto_scope)) addCheck('C1', w, 'LOTO 확인 — 작업 대상 설비' + (!w.equipment_id ? ' 미기재' : '') + (!w.loto_scope ? (w.equipment_id ? ' / 차단 범위 미기재' : '·차단 범위 미기재') : '') + ' (대상 설비↔차단 범위 연결 확인 필요)');
    if (w.work_type === 'HOT_WORK' && !w.permit_id) addCheck('C2', w, '화기작업 — WORK PERMIT 미연결');
  });
  /* 작업 쌍 */
  for (var i = 0; i < works.length; i++) {
    for (var j = i + 1; j < works.length; j++) {
      var a = works[i], b = works[j];
      if (!validRange(a) || !validRange(b)) continue;         /* 시간 불명확 → 판정 보류 */
      if (!(parseT(a.start_at) < parseT(b.end_at) && parseT(a.end_at) > parseT(b.start_at))) continue;  /* 시간 중복 없음 */
      var loc = sameLoc(a, b);
      /* R1 화기 × 인화성 물질 / R2 화기 × 밀폐공간 */
      var pairs = [[a, b], [b, a]];
      for (var p = 0; p < 2; p++) {
        var h = pairs[p][0], o = pairs[p][1];
        if (h.work_type === 'HOT_WORK') {
          if (isFlammable(o) && (loc || impactMatch(h, o))) addRule('R1', h, o, loc ? '동일 구역(' + locText(h) + ')' : '화기작업 영향구역');
          if (o.work_type === 'CONFINED' && (loc || impactMatch(h, o))) addRule('R2', h, o, loc ? '동일 구역(' + locText(h) + ')' : '화기작업 영향구역');
        }
        /* R3 고소 × 하부(사전 지정 낙하물 영향구역만) */
        if (h.work_type === 'HEIGHT' && impactMatch(h, o) && !(o.work_type === 'HEIGHT' && sameLoc(h, o) && false)) addRule('R3', h, o, '낙하물 영향구역 지정: ' + (h.impact_zones || []).join(', '));
        /* R4 전기 × LOTO 미확인 (동일 구역 또는 동일 설비) */
        if (h.work_type === 'ELECTRICAL' && h.loto_status !== '확인' && (loc || (h.equipment_id && o.equipment_id && norm(h.equipment_id) === norm(o.equipment_id)))) addRule('R4', h, o, (loc ? '동일 구역(' + locText(h) + ')' : '동일 설비(' + h.equipment_id + ')') + ' · LOTO "' + (h.loto_status || '미확인') + '"');
        /* R5 LOTO 유지 중 설비 가동·시험 */
        if (h.loto_status === '확인' && h.equipment_id && o.equipment_id && norm(h.equipment_id) === norm(o.equipment_id) && (o.work_type === 'OTHER' || o.work_type === 'LOTO' || RUN_TEST_RE.test(o.title || ''))) addRule('R5', h, o, '설비 ' + h.equipment_id + ' · LOTO 확인 유지 중 ' + (RUN_TEST_RE.test(o.title || '') ? '기동·시험 요청' : WORK_TYPES[o.work_type].label) + ' 겹침');
      }
    }
  }
  /* 중복 제거 후 정렬: 규칙 순위 → 겹침 시간 내림차순 */
  list.sort(function (x, y) { return (RULES[x.rule].rank - RULES[y.rule].rank) || (y.overlap - x.overlap); });
  return { list: list, checks: checks, undetermined: undetermined, involved: involved, map: map };
}

/* ───────── 모듈 내부 UI 상태 (EE.STATE 위) ───────── */
function ui(){ return S.simops || (S.simops = { tab: 'reg', importOpen: 'lab', formOpen: false }); }
function findWork(st, id){ for (var i = 0; i < st.works.length; i++) if (st.works[i].work_id === id) return st.works[i]; return null; }
function findActionTarget(st, key){ return st; }

/* ───────── CSS ───────── */
function injectCss(){
  if (document.getElementById('ee-simops-css')) return;
  var st = document.createElement('style'); st.id = 'ee-simops-css';
  st.textContent = ''
    + '#simopsRoot{display:flex;flex-direction:column;gap:10px}'
    + '.sm-tabs{display:flex;gap:6px;flex-wrap:wrap}'
    + '.sm-tab{min-height:40px;padding:0 14px;border-radius:11px;border:1px solid var(--line-2);background:var(--panel-2);color:var(--ink);font-weight:800;font-size:13px;cursor:pointer}'
    + '.sm-tab.on{background:var(--yellow-bg);border-color:var(--yellow-line);color:var(--yellow)}'
    + '.sm-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}'
    + '.sm-card{border:1px solid var(--line);border-radius:13px;background:rgba(6,15,32,.55);padding:12px}'
    + '.sm-card + .sm-card{margin-top:8px}'
    + '.sm-sub{font-size:12px;color:var(--dim);line-height:1.55}'
    + '.sm-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}'
    + '.sm-kpi{border:1px solid var(--line);border-radius:12px;background:var(--panel-2);padding:10px 12px;display:flex;flex-direction:column;gap:2px;text-align:left;color:var(--ink)}'
    + '.sm-kpi b{font-size:22px;font-family:var(--mono);line-height:1.1}'
    + '.sm-kpi span{font-size:11.5px;color:var(--dim);font-weight:700}'
    + '.sm-kpi em{font-size:11px;color:var(--dim2);font-style:normal}'
    + '.sm-kpi.r b{color:var(--red)} .sm-kpi.y b{color:var(--yellow)} .sm-kpi.g b{color:var(--green)} .sm-kpi.b b{color:var(--blue)}'
    + '.sm-chip{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800;border:1px solid var(--line-2);white-space:nowrap}'
    + '.sm-chip.warn{color:#ffd7dc;border-color:var(--red-line);background:var(--red-bg)}'
    + '.sm-chip.caution{color:#ffe9a8;border-color:var(--yellow-line);background:var(--yellow-bg)}'
    + '.sm-chip.ok{color:#b9ffdc;border-color:var(--green-line);background:var(--green-bg)}'
    + '.sm-chip.info{color:#cfe4ff;border-color:var(--blue-line);background:var(--blue-bg)}'
    + '.sm-chip.dim{color:var(--dim);border-color:var(--line)}'
    + '.sm-chip.unk{color:#ffe1b0;border-color:var(--yellow-line);background:rgba(255,178,74,.12)}'
    + '.sm-type{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:8px;font-size:11.5px;font-weight:850}'
    + '.sm-wcard{border:1px solid var(--line);border-radius:12px;background:rgba(6,15,32,.55);padding:10px 12px;display:flex;flex-direction:column;gap:6px}'
    + '.sm-wcard .t{display:flex;align-items:center;gap:6px;flex-wrap:wrap}'
    + '.sm-wcard .t b{font-size:14px}'
    + '.sm-wcard .m{font-size:12px;color:var(--dim)}'
    + '.sm-wcard .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}'
    + '.sm-ht{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:rgba(4,10,24,.4)}'
    + '.sm-ht table{border-collapse:separate;border-spacing:0;min-width:640px;width:100%}'
    + '.sm-ht th{font-family:var(--mono);font-size:11px;color:var(--dim);font-weight:700;text-align:center;padding:7px 2px;border-bottom:1px solid var(--line);white-space:nowrap;background:rgba(8,20,44,.75);position:sticky;top:0}'
    + '.sm-ht th.rl{text-align:left;padding:7px 10px;min-width:132px;color:var(--yellow);font-family:var(--sans);font-size:12px;font-weight:800}'
    + '.sm-ht td{padding:3px;border-bottom:1px solid rgba(146,176,226,.09);text-align:center;vertical-align:middle;height:44px}'
    + '.sm-ht tr:last-child td{border-bottom:none}'
    + '.sm-ht td.rl{padding:6px 10px;text-align:left;border-right:1px solid var(--line);font-size:12px;font-weight:800;color:var(--ink);white-space:nowrap}'
    + '.sm-ht td.rl small{display:block;color:var(--dim);font-weight:600;font-size:11px}'
    + '.sm-cell{display:inline-flex;align-items:center;justify-content:center;gap:2px;min-width:34px;min-height:34px;border-radius:8px;border:1px solid transparent;background:transparent;font-size:14px;line-height:1;color:var(--dim);padding:0 4px}'
    + '.sm-cell.on{border-color:rgba(146,176,226,.28)}'
    + '.sm-cell.multi{border:1.5px solid var(--red);box-shadow:0 0 0 2px rgba(255,74,92,.18) inset;font-weight:900}'
    + '.sm-cell.empty{color:rgba(146,176,226,.32);font-size:11px}'
    + '.sm-ht-legend{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;font-size:11.5px;color:var(--dim);align-items:center}'
    + '.sm-dot{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;border:1px solid var(--line);background:rgba(6,15,32,.5)}'
    + '.sm-row{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;border:1px solid var(--line);border-radius:11px;background:rgba(6,15,32,.55);padding:9px 11px;color:var(--ink);cursor:pointer;min-height:46px}'
    + '.sm-row:hover{border-color:var(--red-line);background:rgba(255,74,92,.08)}'
    + '.sm-row .rl{display:flex;flex-direction:column;gap:2px;min-width:0}'
    + '.sm-row .rl b{font-size:13px}'
    + '.sm-row .rl span{font-size:11.5px;color:var(--dim)}'
    + '.sm-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}'
    + '.sm-form label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--dim);font-weight:750}'
    + '.sm-form label.wide{grid-column:1/-1}'
    + '.sm-form .field{min-height:42px}'
    + '.sm-imp{display:flex;flex-direction:column;gap:6px}'
    + '.sm-imp-row{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:rgba(4,10,24,.35)}'
    + '.sm-imp-row .x{min-width:0;font-size:12px;color:var(--dim)}'
    + '.sm-imp-row .x b{display:block;color:var(--ink);font-size:13px}'
    + '.sm-msg{min-height:16px;font-size:12px;color:#ffb6be;font-weight:700}'
    + '.sm-check{display:flex;align-items:flex-start;gap:6px;font-size:12px;color:var(--ink);line-height:1.5}'
    + '.sm-actlog{border-top:1px dashed var(--line);margin-top:8px;padding-top:8px;display:flex;flex-direction:column;gap:6px}'
    + '.sm-lead{font-size:12.5px;color:#ffd7dc;font-weight:800}'
    + '.sm-more{border:1px solid var(--line);border-radius:11px;background:rgba(4,10,24,.3);margin-top:8px}'
    + '.sm-more summary{cursor:pointer;padding:10px 12px;font-size:12.5px;font-weight:800;color:var(--dim);min-height:44px;display:flex;align-items:center;gap:6px}'
    + '.sm-more[open] summary{color:var(--yellow);border-bottom:1px dashed var(--line)}'
    + '.sm-more .sm-form{padding:10px 12px}'
    + '@media(max-width:640px){.sm-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.sm-form{grid-template-columns:1fr}.sm-tab{min-height:44px;padding:0 12px}.sm-cell{min-width:40px;min-height:40px}#simopsRoot .btn.sm,#simopsRoot .btn.xs{min-height:40px}#simopsRoot .btn{padding:0 12px}}';
  (document.head || document.documentElement).appendChild(st);
}

/* ───────── 공용 HTML 조각 ───────── */
function typeChip(t){ var d = WORK_TYPES[t] || WORK_TYPES.OTHER; return '<span class="sm-type" style="background:' + d.color + ';color:' + d.ink + '">' + d.ico + ' ' + esc(d.label) + '</span>'; }
function lotoChip(w){
  var s = w.loto_status || '미확인';
  var cls = s === '확인' ? 'ok' : (s === '해제' ? 'dim' : 'caution');
  var ico = s === '확인' ? '🔒' : (s === '해제' ? '🔓' : '❔');
  return '<span class="sm-chip ' + cls + '">' + ico + ' LOTO ' + esc(s) + '</span>';
}
function ruleChip(rid){ var r = RULES[rid]; var cls = r.check ? 'info' : 'warn'; return '<span class="sm-chip ' + cls + '">' + (r.check ? '✓ ' : '⚠ ') + esc(rid) + ' ' + esc(r.tag || r.name) + '</span>'; }

function workCardHtml(w, flags){
  var t = WORK_TYPES[w.work_type] || WORK_TYPES.OTHER;
  var und = flags && flags[w.work_id];
  return '<div class="sm-wcard" data-testid="sm-work-' + esc(w.work_id) + '">'
    + '<div class="t"><b>' + esc(w.work_id) + '</b><span>' + esc(w.title || '(제목 없음)') + '</span>' + typeChip(w.work_type) + lotoChip(w)
    + (und ? '<span class="sm-chip unk">❔ 판정 불가</span>' : '') + '</div>'
    + '<div class="m">📍 ' + esc(locText(w)) + ' · 🕒 ' + esc(fmtDT(w.start_at)) + ' ~ ' + esc(fmtHM(w.end_at)) + '</div>'
    + '<div class="m">설비 ' + esc(w.equipment_id || '—') + ' · PERMIT ' + esc(w.permit_id || '—') + ' · 출처 ' + esc(sourceLabel(w.source_module)) + (w.legacy_work_id ? ' (' + esc(w.legacy_work_id) + ')' : '') + '</div>'
    + (w.impact_zones && w.impact_zones.length ? '<div class="m">낙하물 영향구역: ' + esc(w.impact_zones.join(', ')) + '</div>' : '')
    + (w.note ? '<div class="m">메모: ' + esc(w.note) + '</div>' : '')
    + '<div class="acts"><button class="btn xs gh" type="button" data-act="sm-edit" data-arg="' + esc(w.work_id) + '" data-testid="sm-edit-' + esc(w.work_id) + '">✏ 수정</button>'
    + '<button class="btn xs gh" type="button" data-act="sm-del-ask" data-arg="' + esc(w.work_id) + '" data-testid="sm-del-' + esc(w.work_id) + '">🗑 삭제</button></div>'
    + '</div>';
}
function sourceLabel(src){
  return src === 'LAB_MAINT' ? '실험실 공사·정비' : src === 'ONE_WORK' ? 'ONE WORK' : src === 'SIMOPS' ? 'SIMOPS 직접등록' : (src || '—');
}

/* ───────── ① 작업 등록 탭 ───────── */
function importRowHtml(lab, w){
  var src = lab ? 'LAB_MAINT' : 'ONE_WORK';
  var id = lab ? lab.id : w.id;
  var title = lab ? lab.title : w.title;
  var meta = lab ? ([lab.building, lab.floor, lab.room].filter(Boolean).join(' · ') + ' · ' + (lab.startDate || '—') + '~' + (lab.endDate || '—') + ' · ' + (lab.status || '')) : ((w.proc || '') + ' · ' + (w.date || '—') + ' · ' + (w.status || '') + (w.equip ? ' · 설비 ' + w.equip : ''));
  return '<div class="sm-imp-row" data-testid="sm-imp-' + esc(src + '-' + id) + '"><span class="x"><b>' + esc(title || '(제목 없음)') + '</b>' + esc(id) + ' · ' + esc(meta) + '</span>'
    + '<button class="btn xs pri" type="button" data-act="sm-import" data-arg="' + esc(src + '|' + id) + '" data-testid="sm-import-' + esc(id) + '">⬇ 불러오기</button></div>';
}
function regTabHtml(st, ev){
  var u = ui(), h = '';
  var imported = {}; st.works.forEach(function (w) { if (w.source_module && w.legacy_work_id) imported[w.source_module + '|' + w.legacy_work_id] = true; });
  var labs = legacyLab(), ows = legacyWorks();
  /* 불러오기 패널 */
  h += '<div class="sm-card"><div class="sm-head"><div><b style="font-size:14px">📥 기존 일정 불러오기</b><div class="sm-sub">실험실 공사·정비(<code>se_ee_labmaint_v1</code>) · ONE WORK(<code>se_ee_work_v1</code>)를 <b>읽기만</b> 해서 SIMOPS 작업으로 가져옵니다. 원본 데이터는 변하지 않습니다. 가져온 뒤 동·층·구역·시간·작업유형을 보충하세요.</div></div>'
    + '<div class="sm-tabs"><button class="sm-tab' + (u.importOpen === 'lab' ? ' on' : '') + '" type="button" data-act="sm-imp-tab" data-arg="lab" data-testid="sm-imp-tab-lab">🧪 실험실 공사·정비 ' + labs.length + '</button>'
    + '<button class="sm-tab' + (u.importOpen === 'work' ? ' on' : '') + '" type="button" data-act="sm-imp-tab" data-arg="work" data-testid="sm-imp-tab-work">🧩 ONE WORK ' + ows.length + '</button></div></div>';
  h += '<div class="sm-imp">';
  if (u.importOpen === 'lab') {
    if (!labs.length) h += '<div class="empty">실험실 공사·정비에 등록된 일정이 없습니다. (E-ENGINE 실험실 공사정비 화면에서 등록하세요)</div>';
    labs.forEach(function (it) {
      var done = imported['LAB_MAINT|' + it.id];
      h += importRowHtml(it, null).replace('⬇ 불러오기</button>', (done ? '✓ 불러옴</button>' : '⬇ 불러오기</button>')).replace('class="btn xs pri"', done ? 'class="btn xs gh"' : 'class="btn xs pri"');
    });
  } else {
    if (!ows.length) h += '<div class="empty">ONE WORK에 등록된 작업이 없습니다.</div>';
    ows.forEach(function (w) {
      var done = imported['ONE_WORK|' + w.id];
      h += importRowHtml(null, w).replace('⬇ 불러오기</button>', (done ? '✓ 불러옴</button>' : '⬇ 불러오기</button>')).replace('class="btn xs pri"', done ? 'class="btn xs gh"' : 'class="btn xs pri"');
    });
  }
  h += '</div></div>';
  /* 등록 목록 */
  h += '<div class="sm-card"><div class="sm-head"><div><b style="font-size:14px">🛰 SIMOPS 작업 등록 현황</b><div class="sm-sub">시간적 중복 + 동일 구역/지정 영향구역 중복을 판정합니다. 등록 ' + st.works.length + '건 · 충돌 ' + ev.list.length + '건 · 통제 확인 ' + ev.checks.length + '건 · 판정 불가 ' + ev.undetermined.length + '건</div></div>'
    + '<button class="btn sm pri" type="button" data-act="sm-new" data-testid="sm-new-btn">＋ 신규 SIMOPS 작업 등록</button></div>';
  if (st.works.length) {
    h += '<div class="mt6" style="display:flex;flex-direction:column;gap:8px">';
    st.works.slice().sort(function (a, b) { return String(a.start_at).localeCompare(String(b.start_at)); }).forEach(function (w) {
      var und = {}; ev.undetermined.forEach(function (x) { und[x.work.work_id] = true; });
      h += workCardHtml(w, und);
    });
    h += '</div>';
  } else h += '<div class="empty">SIMOPS 작업이 없습니다. 위에서 기존 일정을 불러오거나 신규 등록으로 시작하세요.</div>';
  h += '</div>';
  return h;
}

/* ───────── ② 간섭 레이더 탭 ───────── */
function pad2(n){ return (n < 10 ? '0' : '') + n; }
function radarTabHtml(st, ev){
  var h = '';
  var nHot = ev.list.length, nChk = ev.checks.length, nUnd = ev.undetermined.length;
  h += '<div class="sm-kpis" data-testid="sm-kpis">'
    + '<div class="sm-kpi b"><b>' + st.works.length + '</b><span>SIMOPS 등록 작업</span><em>독립 키 eengine_simops_v1</em></div>'
    + '<div class="sm-kpi ' + (nHot ? 'r' : 'g') + '"><b>' + nHot + '</b><span>충돌 경고</span><em>' + (nHot ? '규칙 ' + uniqueRules(ev).join('·') : '중첩 충돌 없음') + '</em></div>'
    + '<div class="sm-kpi ' + (nChk ? 'y' : '') + '"><b>' + nChk + '</b><span>통제 확인 항목</span><em>LOTO 연결 · PERMIT 등</em></div>'
    + '<div class="sm-kpi ' + (nUnd ? 'y' : '') + '"><b>' + nUnd + '</b><span>판정 불가</span><em>시간·구역 미입력</em></div>'
    + '</div>';
  /* ── 간섭 레이더: 구역(행) × 시간대(열) 히트맵 ── */
  h += '<div class="sm-card" data-testid="sm-radar"><div class="sm-head"><div><b style="font-size:14px">📡 간섭 레이더 — 구역 × 시간대</b>'
    + '<div class="sm-sub">행 = 동·층·구역, 열 = 시간대. 칸의 아이콘은 그 시간대에 진행 중인 작업유형이며, <b style="color:#ff9aa5">붉은 테두리 ⚠</b>는 같은 시간에 2건 이상 겹친 칸입니다. 칸을 누르면 작업 상세가 열립니다.</div></div></div>';
  if (!st.works.length) { h += '<div class="empty">등록된 SIMOPS 작업이 없습니다.</div></div>'; return h + collisionsHtml(st, ev); }
  var valid = st.works.filter(validRange);
  var minT = Infinity, maxT = -Infinity;
  valid.forEach(function (w) { minT = Math.min(minT, parseT(w.start_at)); maxT = Math.max(maxT, parseT(w.end_at)); });
  var cols = [];
  if (isFinite(minT)) {
    var spanH = (maxT - minT) / 3600000;
    if (spanH <= 18) {
      var s0 = new Date(minT); s0.setMinutes(0, 0, 0);
      for (var t = s0.getTime(); t < maxT && cols.length < 24; t += 3600000) {
        cols.push({ label: pad2(new Date(t).getHours()) + '시', title: fmtDT(t), s: t, e: t + 3600000 });
      }
    } else {
      var d0 = new Date(minT); d0.setHours(0, 0, 0, 0);
      for (var d = d0.getTime(); d < maxT && cols.length < 40; d += 86400000) {
        cols.push({ label: pad2(new Date(d).getMonth() + 1) + '/' + pad2(new Date(d).getDate()), title: fmtDT(d), s: d, e: d + 86400000 });
      }
    }
  }
  var groups = {}, gorder = [];
  st.works.forEach(function (w) {
    var k = (w.building || '동?') + '|' + (w.floor || '층?') + '|' + (w.zone || '구역?');
    if (!groups[k]) { groups[k] = []; gorder.push(k); }
    groups[k].push(w);
  });
  gorder.sort();
  h += '<div class="sm-ht mt6"><table role="grid" aria-label="구역별 시간대 작업 겹침 현황" data-testid="sm-radar-table"><thead><tr><th class="rl">동 · 층 · 구역</th>';
  cols.forEach(function (c) { h += '<th title="' + esc(c.title) + '">' + esc(c.label) + '</th>'; });
  h += '</tr></thead><tbody>';
  gorder.forEach(function (k) {
    var parts = k.split('|'); var ws = groups[k];
    var validW = ws.filter(validRange), und = ws.length - validW.length;
    h += '<tr data-testid="sm-ht-row-' + esc(k) + '"><td class="rl">' + esc(parts[0] + ' · ' + parts[1] + ' · ' + parts[2]) + '<small>작업 ' + ws.length + '건' + (und ? ' · 판정 불가 ' + und : '') + '</small></td>';
    cols.forEach(function (c, ci) {
      var act = validW.filter(function (w) { return parseT(w.start_at) < c.e && parseT(w.end_at) > c.s; });
      if (!act.length) { h += '<td><span class="sm-cell empty" aria-hidden="true">·</span></td>'; return; }
      var icons = '', seen = {};
      act.forEach(function (w) { var t = WORK_TYPES[w.work_type] || WORK_TYPES.OTHER; if (!seen[w.work_type]) { seen[w.work_type] = 1; icons += t.ico; } });
      var multi = act.length >= 2;
      var tip = act.map(function (w) { return w.work_id + ' ' + (w.title || ''); }).join(' / ');
      h += '<td><button type="button" class="sm-cell on' + (multi ? ' multi' : '') + '" data-act="sm-open-work" data-arg="' + esc(act[0].work_id) + '" data-testid="sm-ht-cell-' + esc(k) + '-' + ci + '" title="' + (multi ? '⚠ 겹침 · ' : '') + esc(tip) + '" aria-label="' + (multi ? '겹침 경고: ' : '') + esc(tip) + '">' + icons + (multi ? '<span style="font-size:11px">⚠</span>' : '') + '</button></td>';
    });
    h += '</tr>';
  });
  h += '</tbody></table></div>';
  h += '<div class="sm-ht-legend" data-testid="sm-legend">' + WORK_TYPE_KEYS.map(function (k) { var d = WORK_TYPES[k]; return '<span class="sm-dot"><span style="display:inline-block;width:9px;height:9px;border-radius:3px;background:' + d.color + '"></span>' + d.ico + ' ' + esc(d.label) + '</span>'; }).join('')
    + '<span class="sm-dot" style="border-color:var(--red-line);color:#ffd7dc">⚠ 겹침 2건↑ (충돌 경고 확인)</span></div></div>';
  h += collisionsHtml(st, ev);
  return h;
}
function uniqueRules(ev){ var a = [], s = {}; ev.list.forEach(function (c) { if (!s[c.rule]) { s[c.rule] = 1; a.push(c.rule); } }); return a; }

function collisionsHtml(st, ev){
  var h = '<div class="sm-card" data-testid="sm-collisions"><div class="sm-head"><div><b style="font-size:14px">🚨 충돌 경고 목록</b><div class="sm-sub">사전 검토 경고입니다 — 자동 작업중지가 아니며, 현장 담당자가 확인·조치합니다. 항목을 누르면 상세 근거·조치 확인 창이 열립니다.</div></div></div>';
  if (!ev.list.length) h += '<div class="empty">현재 등록된 작업 기준으로 시간·구역이 겹치는 충돌 경고가 없습니다.</div>';
  ev.list.forEach(function (c) {
    var r = RULES[c.rule];
    var done = st.actions.filter(function (a) { return a.key === c.key; }).length;
    h += '<button type="button" class="sm-row mt6" data-act="sm-open" data-arg="' + esc(c.key) + '" data-testid="sm-col-' + esc(c.key) + '">'
      + '<span class="rl"><b>' + (r.check ? '✓' : '⚠') + ' [' + esc(c.rule) + '] ' + esc(r.name) + '</b><span>' + esc(c.a.work_id + ' ' + (c.a.title || '')) + ' ↔ ' + esc(c.b.work_id + ' ' + (c.b.title || '')) + ' · 겹침 ' + Math.round(c.overlap / 60000) + '분' + (c.extra ? ' · ' + esc(c.extra) : '') + '</span></span>'
      + '<span>' + ruleChip(c.rule) + (done ? ' <span class="sm-chip ok">조치 ' + done + '</span>' : '') + ' →</span></button>';
  });
  if (ev.checks.length) {
    h += '<div class="sec-h" style="margin-top:12px"><h2 style="font-size:14px">✓ 통제 확인 항목</h2><span class="line"></span></div>';
    ev.checks.forEach(function (c) {
      var r = RULES[c.rule];
      h += '<button type="button" class="sm-row mt6" data-act="sm-open" data-arg="' + esc(c.key) + '" data-testid="sm-chk-' + esc(c.key) + '">'
        + '<span class="rl"><b>✓ [' + esc(c.rule) + '] ' + esc(r.name) + ' — ' + esc(c.work.work_id) + ' ' + esc(c.work.title || '') + '</b><span>' + esc(c.msg || '') + '</span></span>'
        + '<span>' + ruleChip(c.rule) + ' →</span></button>';
    });
  }
  if (ev.undetermined.length) {
    h += '<div class="sec-h" style="margin-top:12px"><h2 style="font-size:14px">❔ 판정 불가</h2><span class="line"></span></div>';
    ev.undetermined.forEach(function (u) {
      h += '<div class="sm-row mt6" style="cursor:default" data-testid="sm-und-' + esc(u.work.work_id) + '"><span class="rl"><b>❔ ' + esc(u.work.work_id) + ' ' + esc(u.work.title || '') + '</b><span>' + esc(u.reason) + '</span></span><span class="sm-chip unk">판정 불가</span></div>';
    });
  }
  h += '</div>';
  return h;
}

/* ───────── ③ 충돌 상세·조치 모달 ───────── */
function detailHtml(st, ev, key){
  var c = ev.map[key]; if (!c) return '<div class="empty">충돌 항목을 찾을 수 없습니다. (작업이 변경되었을 수 있습니다)</div>';
  var r = RULES[c.rule];
  var h = '<div data-testid="sm-detail" data-key="' + esc(key) + '">';
  h += '<div class="sm-lead">' + (r.check ? '✓ 통제 확인 항목' : '⚠ 사전 검토 경고 (자동 작업중지 아님)') + ' · [' + esc(c.rule) + '] ' + esc(r.name) + '</div>';
  h += '<div class="banner y" style="margin-top:8px"><span>⚖</span><div><b>' + esc(r.law) + '</b><br>' + esc(r.lawDetail) + '<div class="tiny mt6">' + esc(r.advisory) + '</div></div></div>';
  if (c.work) {
    h += '<div class="sm-card"><div class="sm-head"><b>' + esc(c.work.work_id) + ' · ' + esc(c.work.title || '') + '</b>' + typeChip(c.work.work_type) + '</div><div class="sm-sub">📍 ' + esc(locText(c.work)) + ' · 🕒 ' + esc(fmtDT(c.work.start_at)) + ' ~ ' + esc(fmtDT(c.work.end_at)) + ' · 설비 ' + esc(c.work.equipment_id || '—') + ' · PERMIT ' + esc(c.work.permit_id || '—') + ' · ' + esc(c.msg || '') + '</div></div>';
  } else {
    h += '<div class="sm-card"><div class="sm-head"><b>' + esc(c.a.work_id) + ' · ' + esc(c.a.title || '') + '</b>' + typeChip(c.a.work_type) + '</div><div class="sm-sub">📍 ' + esc(locText(c.a)) + ' · 🕒 ' + esc(fmtDT(c.a.start_at)) + ' ~ ' + esc(fmtHM(c.a.end_at)) + ' · 설비 ' + esc(c.a.equipment_id || '—') + ' · ' + lotoChip(c.a) + '</div></div>';
    h += '<div class="sm-card"><div class="sm-head"><b>' + esc(c.b.work_id) + ' · ' + esc(c.b.title || '') + '</b>' + typeChip(c.b.work_type) + '</div><div class="sm-sub">📍 ' + esc(locText(c.b)) + ' · 🕒 ' + esc(fmtDT(c.b.start_at)) + ' ~ ' + esc(fmtHM(c.b.end_at)) + ' · 설비 ' + esc(c.b.equipment_id || '—') + ' · ' + lotoChip(c.b) + '</div></div>';
    if (c.extra) h += '<div class="sm-sub" style="margin-top:6px">검출 조건: ' + esc(c.extra) + ' · 시간 겹침 ' + Math.round(c.overlap / 60000) + '분</div>';
  }
  h += '<div class="mt"><b style="font-size:13px">□ 사전 확인 체크리스트</b><div class="sm-card mt6">' + r.checks.map(function (x) { return '<div class="sm-check"><span>□</span><span>' + esc(x) + '</span></div>'; }).join('') + '</div></div>';
  /* 조치 기록 */
  var acts = st.actions.filter(function (a) { return a.key === key; });
  h += '<div class="sm-actlog" data-testid="sm-actlog"><b style="font-size:13px">📝 담당자 조치 기록 (' + acts.length + ')</b>';
  if (acts.length) acts.forEach(function (a) { h += '<div class="sm-sub"><b>' + esc(a.id) + '</b> · ' + esc(a.status || '확인') + ' · ' + esc(a.by || '—') + ' · ' + esc(a.at || '') + (a.note ? '<br>' + esc(a.note) : '') + '</div>'; });
  else h += '<div class="sm-sub">기록된 조치가 없습니다.</div>';
  h += '</div>';
  h += '<div class="sm-form mt"><label>조치 상태<select class="field" id="smActStatus" data-testid="sm-act-status"><option>확인</option><option>조치중</option><option>종결</option></select></label>'
    + '<label>담당자<input class="field" id="smActBy" type="text" placeholder="예: 안전보건 담당자" data-testid="sm-act-by"></label>'
    + '<label class="wide">조치·확인 내용<textarea class="field" id="smActNote" rows="2" placeholder="예: 불티 비산방지덮개 설치 확인, 인근 가연물 제거 완료" data-testid="sm-act-note"></textarea></label></div>'
    + '<div class="row mt6"><button class="btn pri" type="button" data-act="sm-act-save" data-arg="' + esc(key) + '" data-testid="sm-act-save">💾 조치 기록 저장</button>'
    + '<button class="btn gh" type="button" data-act="modal-close">닫기</button></div>';
  h += '<div class="tiny mt6">※ 이 화면은 사전 검토·조치 기록 보조이며, 법령 적합성 판정이나 작업 중지·승인 권한을 대신하지 않습니다. 기록은 독립 키 <code>' + KEY + '</code>에만 저장됩니다.</div>';
  h += '</div>';
  return h;
}

/* ───────── 뷰 ───────── */
function simopsView(){
  injectCss();
  var st = load();
  var ev = evaluate(st.works);
  var u = ui();
  var h = '<div id="simopsRoot" data-testid="simops-root">';
  h += '<div class="page-h"><div><div class="kicker">SUVIOL E-ENGINE · SIMOPS 4D COLLISION RADAR</div><h1>🛰 SIMOPS 4D — 동시작업 간섭 사전검토</h1>'
    + '<div class="sub">동시작업의 <b>시간적 중복</b>과 <b>공간적 위험구역 중복</b>을 찾아내는 작업 간섭 <b>사전검토</b> 도구입니다. 3D 좌표·거리 계산은 하지 않으며, 충돌은 <b>자동 중지가 아닌 검토 경고</b>입니다. 기존 ONE WORK·WORK PERMIT·LOTO·실험실 공사정비 데이터는 <b>읽기 참조만</b> 합니다(별도 저장 키 <code>eengine_simops_v1</code>).</div></div>'
    + '<div class="row"><button class="btn sm gh" type="button" data-act="sm-new" data-testid="sm-new-btn-top">＋ 신규 작업</button></div></div>';
  if (!st._ok) h += '<div class="banner r"><span>⚠</span><div>저장된 SIMOPS 데이터(<code>' + KEY + '</code>)를 읽을 수 없습니다. 기존 저장값을 보존하기 위해 새로 덮어쓰지 않습니다. 필요 시 브라우저 저장소를 확인하세요.</div></div>';
  h += '<div class="sm-tabs" role="tablist" aria-label="SIMOPS 4D 화면">'
    + '<button type="button" class="sm-tab' + (u.tab === 'reg' ? ' on' : '') + '" role="tab" aria-selected="' + (u.tab === 'reg') + '" data-act="sm-tab" data-arg="reg" data-testid="sm-tab-reg">① 작업 등록 · 일정 불러오기</button>'
    + '<button type="button" class="sm-tab' + (u.tab === 'radar' ? ' on' : '') + '" role="tab" aria-selected="' + (u.tab === 'radar') + '" data-act="sm-tab" data-arg="radar" data-testid="sm-tab-radar">② 간섭 레이더 · 충돌 현황</button>'
    + '<span class="sm-chip ' + (ev.list.length ? 'warn' : 'ok') + '" data-testid="sm-head-count">' + (ev.list.length ? '⚠ 충돌 ' + ev.list.length + '건' : '✓ 충돌 없음') + '</span></div>';
  h += (u.tab === 'radar') ? radarTabHtml(st, ev) : regTabHtml(st, ev);
  h += '<div class="banner y mt"><span>ℹ</span><div><b>Advisory Only</b> — SIMOPS 4D는 등록 정보의 시간·구역 중복을 규칙(5개)으로 사전 점검하는 보조 도구입니다. 법령 조문은 사업주의 안전조치 근거(산업안전보건기준에 관한 규칙 제236·241·619·619의2·14·42·319·92조, 국가법령정보센터 원문 확인)이며 모든 동시작업을 일률 금지하는 조문이 아닙니다. 실제 작업 중지·승인·LOTO 실행은 권한 있는 담당자와 제어 시스템 절차로 진행하세요.</div></div>';
  h += '</div>';
  return h;
}
window.__EE_VIEWS.simops = simopsView;

/* ───────── 작업 폼 (모달 · 1모달 원칙) ───────── */
function openForm(workId){
  var st = load();
  var it = workId ? findWork(st, workId) : null;
  var permits = legacyPermits();
  var pOpts = '<option value="">— 연결 안 함 —</option>' + permits.map(function (p) { return '<option value="' + esc(p.id) + '"' + (it && it.permit_id === p.id ? ' selected' : '') + '>' + esc(p.id + ' · ' + (p.title || '')) + '</option>'; }).join('');
  var bOpts = '<option value="">— 선택 —</option>' + BUILDINGS.map(function (b) { return '<option' + (it && it.building === b ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('');
  var fOpts = '<option value="">— 선택 —</option>' + FLOORS.map(function (f) { return '<option' + (it && it.floor === f ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('');
  var tOpts = WORK_TYPE_KEYS.map(function (k) { return '<option value="' + k + '"' + ((it ? it.work_type : 'OTHER') === k ? ' selected' : '') + '>' + WORK_TYPES[k].ico + ' ' + WORK_TYPES[k].label + '</option>'; }).join('');
  var lOpts = LOTO_STATES.map(function (s) { return '<option' + ((it ? (it.loto_status || '미확인') : '미확인') === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('');
  var html = '<div data-testid="sm-form">'
    + '<input type="hidden" id="smFId" value="' + esc(it ? it.work_id : '') + '">'
    + '<div class="sm-form">'
    + '<label class="wide">작업명 <span style="color:#ff8f9a">*</span><input class="field" id="smFTitle" type="text" data-testid="sm-f-title" value="' + esc(it ? it.title : '') + '" placeholder="예: W1동 6F A604 배관 용접 작업"></label>'
    + '<label>동 <span style="color:#ff8f9a">*</span><select class="field" id="smFBuilding" data-testid="sm-f-building">' + bOpts + '</select></label>'
    + '<label>층 <span style="color:#ff8f9a">*</span><select class="field" id="smFFloor" data-testid="sm-f-floor">' + fOpts + '</select></label>'
    + '<label>구역(호실) <span style="color:#ff8f9a">*</span><input class="field" id="smFZone" type="text" data-testid="sm-f-zone" value="' + esc(it ? it.zone : '') + '" placeholder="예: A604"></label>'
    + '<label>작업유형 <span style="color:#ff8f9a">*</span><select class="field" id="smFType" data-testid="sm-f-type">' + tOpts + '</select></label>'
    + '<label>시작 시각 <span style="color:#ff8f9a">*</span><input class="field" id="smFStart" type="datetime-local" data-testid="sm-f-start" value="' + esc(it ? String(it.start_at || '').slice(0, 16) : '') + '"></label>'
    + '<label>종료 시각 <span style="color:#ff8f9a">*</span><input class="field" id="smFEnd" type="datetime-local" data-testid="sm-f-end" value="' + esc(it ? String(it.end_at || '').slice(0, 16) : '') + '"></label>'
    + '</div>'
    + '<details class="sm-more"><summary>＋ 추가 정보 (선택) — 설비 · LOTO · PERMIT · 낙하물 영향구역 · 메모</summary>'
    + '<div class="sm-form">'
    + '<label>설비 ID<input class="field" id="smFEquip" type="text" data-testid="sm-f-equip" value="' + esc(it ? it.equipment_id : '') + '" placeholder="예: DH-1501"></label>'
    + '<label>LOTO 상태<select class="field" id="smFLoto" data-testid="sm-f-loto">' + lOpts + '</select></label>'
    + '<label>LOTO 차단 범위<input class="field" id="smFScope" type="text" data-testid="sm-f-scope" value="' + esc(it ? it.loto_scope : '') + '" placeholder="예: MCC-6F-03 차단기"></label>'
    + '<label>WORK PERMIT<select class="field" id="smFPermit" data-testid="sm-f-permit">' + pOpts + '</select></label>'
    + '<label class="wide">낙하물 영향구역 (고소작업 전용 · 쉼표 구분, 예: "W1동 5F A501, W1동 6F A604")<input class="field" id="smFImpact" type="text" data-testid="sm-f-impact" value="' + esc(it ? (it.impact_zones || []).join(', ') : '') + '" placeholder="예: W1동 6F A604"></label>'
    + '<label class="wide">메모<input class="field" id="smFNote" type="text" data-testid="sm-f-note" value="' + esc(it ? it.note : '') + '" placeholder="작업 범위·주의사항"></label>'
    + '</div></details>'
    + '<div class="sm-msg mt6" id="smFormErr" data-testid="sm-form-err"></div>'
    + '<div class="row mt6"><button class="btn pri" type="button" data-act="sm-save" data-arg="' + esc(it ? it.work_id : '__new__') + '" data-testid="sm-save-btn">💾 저장</button>'
    + '<button class="btn gh" type="button" data-act="modal-close">취소</button></div>'
    + '<div class="tiny mt6">※ 저장은 독립 키 <code>' + KEY + '</code>에만 기록하며 기존 작업·허가·LOTO 데이터는 변경하지 않습니다. 이 등록은 사전 검토용이며 안전을 자동 보증하지 않습니다.</div></div>';
  EE.openModal(it ? ('✏ SIMOPS 작업 수정 — ' + it.work_id) : '＋ 신규 SIMOPS 작업 등록', html);
}
function formErr(msg){ var e = document.getElementById('smFormErr'); if (e) e.textContent = msg; try { toast(msg, 'bad'); } catch (er) {} }

/* ───────── ACTIONS ───────── */
ACTS['sm-tab'] = function (el, arg){ ui().tab = (arg === 'radar') ? 'radar' : 'reg'; EE.render(); try { window.scrollTo({ top: 0 }); } catch (e) {} };
ACTS['sm-imp-tab'] = function (el, arg){ ui().importOpen = (arg === 'work') ? 'work' : 'lab'; EE.render(); };
ACTS['sm-new'] = function (){ openForm(''); };
ACTS['sm-edit'] = function (el, arg){ openForm(String(arg || '')); };
ACTS['sm-import'] = function (el, arg){
  var p = String(arg || '').split('|'); var src = p.shift(), id = p.join('|');
  var st = load(); if (!st._ok) { toast('저장값을 읽을 수 없어 불러오지 않았습니다.', 'bad'); return; }
  for (var i = 0; i < st.works.length; i++) if (st.works[i].source_module === src && st.works[i].legacy_work_id === id) { toast('이미 불러온 항목입니다 — ' + st.works[i].work_id, 'bad'); return; }
  var w = null;
  if (src === 'LAB_MAINT') {
    var it = legacyLab().filter(function (x) { return x.id === id; })[0]; if (!it) { toast('실험실 공사·정비 항목을 찾을 수 없습니다.', 'bad'); return; }
    w = { work_id: nextWorkId(st.works), title: it.title || '', building: it.building || '', floor: it.floor || '', zone: it.room || '',
      start_at: dateOnlyToRange(it.startDate, false), end_at: dateOnlyToRange(it.endDate || it.startDate, true),
      work_type: guessType([it.title, it.description, it.category].join(' ')), permit_id: '', equipment_id: '', loto_status: '미확인', loto_scope: '', impact_zones: [],
      source_module: 'LAB_MAINT', legacy_work_id: it.id, note: '실험실 공사·정비에서 불러옴 · ' + (it.category || '') + ' · ' + (it.status || '') + ' · 담당 ' + (it.manager || '—') };
  } else {
    var ow = legacyWorks().filter(function (x) { return x.id === id; })[0]; if (!ow) { toast('ONE WORK 항목을 찾을 수 없습니다.', 'bad'); return; }
    var permits = legacyPermits().filter(function (pp) { return pp.workId === id; });
    var loto = legacyLoto()[id];
    var lotoAll = !!(loto && loto.done && EE.LOTO_STEPS && EE.LOTO_STEPS.every(function (_, k) { return loto.done[k]; }));
    w = { work_id: nextWorkId(st.works), title: ow.title || '', building: '', floor: '', zone: '',
      start_at: dateOnlyToRange(ow.date, false), end_at: dateOnlyToRange(ow.date, true),
      work_type: guessType([ow.title, ow.memo].join(' ')), permit_id: permits.length ? permits[permits.length - 1].id : '', equipment_id: ow.equip || '',
      loto_status: lotoAll ? '확인' : '미확인', loto_scope: '', impact_zones: [],
      source_module: 'ONE_WORK', legacy_work_id: ow.id, note: 'ONE WORK에서 불러옴 · ' + (ow.status || '') + ' · 공정 ' + (ow.proc || '—') };
  }
  w.created_at = nowIso(); w.updated_at = w.created_at;
  st.works.push(w);
  if (save(st)) { toast('불러오기 완료 — ' + w.work_id + ' · 동·층·구역·시간·작업유형을 보충하세요', 'ok'); ui().tab = 'reg'; EE.render(); }
};
ACTS['sm-save'] = function (el, arg){
  function g(id){ var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; }
  var v = { title: g('smFTitle'), building: g('smFBuilding'), floor: g('smFFloor'), zone: g('smFZone'), work_type: g('smFType'),
    start_at: g('smFStart'), end_at: g('smFEnd'), equipment_id: g('smFEquip'), loto_status: g('smFLoto') || '미확인', loto_scope: g('smFScope'), permit_id: g('smFPermit'),
    impact_zones: g('smFImpact').split(',').map(function (s) { return s.trim(); }).filter(Boolean), note: g('smFNote') };
  var miss = [];
  if (!v.title) miss.push('작업명'); if (!v.building) miss.push('동'); if (!v.floor) miss.push('층'); if (!v.zone) miss.push('구역');
  if (WORK_TYPE_KEYS.indexOf(v.work_type) < 0) miss.push('작업유형'); if (!v.start_at) miss.push('시작 시각'); if (!v.end_at) miss.push('종료 시각');
  if (LOTO_STATES.indexOf(v.loto_status) < 0) miss.push('LOTO 상태');
  if (miss.length) { formErr('필수 항목을 입력하세요: ' + miss.join(', ')); return; }
  var ts = parseT(v.start_at), te = parseT(v.end_at);
  if (!isFinite(ts) || !isFinite(te)) { formErr('시작·종료 시각 형식을 확인하세요.'); return; }
  if (te <= ts) { formErr('종료 시각이 시작 시각보다 빠르거나 같습니다. 시간을 확인하세요.'); return; }
  var st = load(); if (!st._ok) { formErr('저장된 SIMOPS 데이터를 읽을 수 없어 저장하지 않았습니다.'); return; }
  v.start_at = v.start_at.length === 16 ? v.start_at + ':00' : v.start_at;
  v.end_at = v.end_at.length === 16 ? v.end_at + ':00' : v.end_at;
  var now = nowIso();
  if (arg && arg !== '__new__') {
    var idx = -1; for (var i = 0; i < st.works.length; i++) if (st.works[i].work_id === arg) idx = i;
    if (idx < 0) { formErr('수정 대상 작업을 찾을 수 없습니다.'); return; }
    var old = st.works[idx];
    st.works[idx] = Object.assign({}, old, v, { updated_at: now });
    if (save(st)) { EE.closeModalRaw(); toast('수정 저장 완료 — ' + old.work_id, 'ok'); EE.render(); }
  } else {
    var w = Object.assign({ work_id: nextWorkId(st.works), source_module: 'SIMOPS', legacy_work_id: '', created_at: now, updated_at: now }, v);
    st.works.push(w);
    if (save(st)) { EE.closeModalRaw(); toast('SIMOPS 작업 등록 완료 — ' + w.work_id, 'ok'); EE.render(); }
  }
};
ACTS['sm-del-ask'] = function (el, arg){
  var st = load(); var w = findWork(st, arg); if (!w) return;
  var html = '<div data-testid="sm-del-confirm"><p class="muted">SIMOPS 작업 <b>' + esc(w.work_id) + ' ' + esc(w.title || '') + '</b> 을(를) 삭제할까요?</p>'
    + '<p class="tiny">SIMOPS 등록 항목만 삭제되며, 원본 기존 데이터(실험실 공사·정비·ONE WORK·WORK PERMIT·LOTO)는 그대로 유지됩니다.</p>'
    + '<div class="row mt"><button class="btn red" type="button" data-act="sm-del-do" data-arg="' + esc(w.work_id) + '" data-testid="sm-del-do">🗑 삭제</button><button class="btn gh" type="button" data-act="modal-close">취소</button></div></div>';
  EE.openModal('🗑 SIMOPS 작업 삭제 확인', html);
};
ACTS['sm-del-do'] = function (el, arg){
  var st = load(); if (!st._ok) return;
  var before = st.works.length;
  st.works = st.works.filter(function (w) { return w.work_id !== arg; });
  if (st.works.length === before) { toast('삭제 대상이 없습니다.', 'bad'); return; }
  if (save(st)) { EE.closeModalRaw(); toast('삭제 완료 — ' + arg, 'ok'); EE.render(); }
};
ACTS['sm-open'] = function (el, arg){
  var st = load(); var ev = evaluate(st.works);
  EE.openModal('🚨 SIMOPS 충돌 상세 · 조치', detailHtml(st, ev, String(arg || '')));
};
ACTS['sm-open-work'] = function (el, arg){
  var st = load(); var w = findWork(st, arg); if (!w) return;
  var ev = evaluate(st.works);
  var keys = ev.list.filter(function (c) { return c.ids.indexOf(w.work_id) >= 0; }).map(function (c) { return c.key; });
  var html = '<div data-testid="sm-work-detail"><div class="sm-lead">' + esc(w.work_id) + ' · ' + esc(w.title || '') + '</div>'
    + '<div class="sm-sub mt6">' + esc(locText(w)) + ' · ' + esc(fmtDT(w.start_at)) + ' ~ ' + esc(fmtDT(w.end_at)) + ' · 설비 ' + esc(w.equipment_id || '—') + '</div>';
  if (keys.length) { html += '<div class="mt"><b>관련 충돌 경고 ' + keys.length + '건</b></div>'; keys.forEach(function (k) { var c = ev.map[k]; html += '<div class="sm-sub">· [' + esc(k.split('|')[0]) + '] ' + esc(RULES[c.rule].name) + '</div>'; }); }
  else html += '<div class="empty">이 작업이 포함된 충돌 경고가 없습니다.</div>';
  html += '<div class="row mt"><button class="btn gh" type="button" data-act="modal-close">닫기</button></div></div>';
  EE.openModal('🛰 SIMOPS 작업 — ' + w.work_id, html);
};
ACTS['sm-act-save'] = function (el, arg){
  var key = String(arg || '');
  var st = load(); if (!st._ok) { toast('저장값을 읽을 수 없어 저장하지 않았습니다.', 'bad'); return; }
  var note = (($('smActNote') || {}).value || '').trim(); var by = (($('smActBy') || {}).value || '').trim(); var status = (($('smActStatus') || {}).value || '확인');
  if (!note) { toast('조치·확인 내용을 입력하세요.', 'bad'); return; }
  var a = { id: nextActionId(st.actions), key: key, status: status, by: by || '담당자 미기재', note: note, at: nowIso() };
  st.actions.push(a);
  if (save(st)) {
    var ev = evaluate(st.works);
    var html = detailHtml(st, ev, key);
    var mb = document.getElementById('modalBody'); if (mb) mb.innerHTML = html;
    toast('조치 기록 저장 — ' + a.id, 'ok');
  }
};

/* ───────── 내비게이션 등록 (안전·작업 그룹 하위 메뉴 🛰 SIMOPS 4D) ───────── */
(function registerNav(){
  try {
    if (!EE.VIEWS.some(function (v) { return v.id === 'simops'; })) EE.VIEWS.push({ id: 'simops', label: 'SIMOPS 4D', en: 'SIMOPS 4D', ico: '🛰' });
    var g = (EE.NAV_GROUPS || []).filter(function (x) { return x.id === 'safety'; })[0];
    if (g && g.views.indexOf('simops') < 0) g.views.push('simops');
  } catch (e) {}
})();

/* 테스트·진단용 공개 핸들 (읽기 전용 조회 + 규칙 엔진) */
window.__EE_SIMOPS = {
  KEY: KEY, RULES: RULES, WORK_TYPES: WORK_TYPES, LOTO_STATES: LOTO_STATES,
  load: load, evaluate: evaluate, guessType: guessType,
  legacy: { lab: legacyLab, work: legacyWorks, permit: legacyPermits, loto: legacyLoto },
  view: simopsView
};
})();
