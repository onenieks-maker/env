/* ============================================================
   SUVIOL E-ENGINE — mapping.js
   MODULE 02. SMART MAPPING
   서로 다른 현장 엑셀 열 이름 자동 인식 · 수동 수정 · 규칙 저장/재사용
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var MP = SE.Mapping = {};

  function lowHeader(h) {
    return String(h === null || h === undefined ? '' : h).toLowerCase().trim()
      .replace(/（/g, '(').replace(/）/g, ')').replace(/㎥/g, 'm3').replace(/㎎/g, 'mg').replace(/ℓ/g, 'l').replace(/㎏/g, 'kg')
      .replace(/³/g, '3').replace(/²/g, '2');
  }
  MP.lowHeader = lowHeader;

  MP.extractUnit = function (header) {
    var s = lowHeader(header);
    var m = s.match(/[\(\[]\s*([^()\[\]]{1,14})\s*[\)\]]\s*$/);
    if (!m) return '';
    var u = m[1].trim();
    if (/^(mg\/l|mg\/d|m3\/d|m3\/h|kg\/d|kg\/h|kg|kwh\/d|kwh|ppm|℃|°c|%|ph|ntu|g\/m3|kg\/m3|ea|day|일|원)$/i.test(u)) return u;
    return '';
  };
  // 단위 비교용 정규화
  function normUnit(u) {
    if (!u) return '';
    return String(u).toLowerCase().replace(/\s/g, '')
      .replace('m³/d', 'm3/d').replace('㎥/d', 'm3/d').replace('mg/l', 'mg/l')
      .replace('kwh/d', 'kwh/d').replace('℃', '°c').replace('㎏', 'kg');
  }
  MP.unitConflict = function (fieldId, header) {
    var f = SE.FIELD_MAP[fieldId];
    if (!f || !f.unit) return '';
    var u = MP.extractUnit(header);
    if (!u) return '';
    var a = normUnit(u), b = normUnit(f.unit);
    if (!a || !b) return '';
    if (a === b) return '';
    // 허용: kg ↔ kg/d, mg/l ↔ ppm, m3/d ↔ m3/h 등은 단순 표기 차이
    if ((a === 'kg' && b === 'kg/d') || (a === 'kg/d' && b === 'kg')) return '';
    return '헤더 단위(' + u + ') ≠ 표준(' + f.unit + ')';
  };

  function baseName(header) {
    return lowHeader(header).replace(/[\(\[]\s*([^()\[\]]{1,14})\s*[\)\]]\s*$/, function (m, g) {
      return /^(mg\/l|mg\/d|m3\/d|m3\/h|kg\/d|kg\/h|kg|kwh\/d|kwh|ppm|℃|°c|%|ph|ntu|g\/m3|kg\/m3|ea|day|일|원)$/i.test(g.trim()) ? '' : m;
    }).replace(/[\s_\-]+/g, '');
  }
  MP.baseName = baseName;

  function hasIn(h) { return /(유입|원수|influent|inflow|유입수|전단|처리전|in(?![a-z]))/.test(h); }
  function hasOut(h) { return /(방류|처리수|유출|effluent|outflow|방류수|후단|처리후|out(?![a-z]))/.test(h); }
  function hasEff(h) { return /(효율|제거율|removal|efficiency)/.test(h); }

  /* ---------- 단일 열 자동 인식 ---------- */
  MP.detectField = function (header, sampleValues) {
    var low = lowHeader(header);
    var name = baseName(header);
    var h = low.replace(/\s+/g, '');
    var unit = MP.extractUnit(header);
    var r = function (field, confidence, reason) {
      return { field: field, confidence: confidence, reason: reason, unit: unit, unitNote: field ? MP.unitConflict(field, header) : '' };
    };

    // 0) 예외/메모/식별자
    if (/^(no\.?|번호|순번|연번|id|비고|메모|remark|note|구분|지점|사업장|현장)$/.test(name)) return r(null, 0, '식별자·메모 열');

    // 1) 날짜
    if (/(날짜|일자|일시|측정일|운전일|date|년월일|^일$|일별)/.test(low)) return r('date', 0.96, '날짜 키워드 일치');
    // 샘플 값이 날짜로 해석되는지
    if (sampleValues && sampleValues.length >= 3) {
      var dc = 0, n = 0;
      for (var i = 0; i < sampleValues.length; i++) {
        var sv = sampleValues[i];
        if (sv === null || sv === undefined || sv === '') continue;
        n++;
        if (SE.parseDateLoose(sv) !== null && !/^\d+(\.\d+)?$/.test(String(sv).trim())) dc++;
      }
      if (n >= 3 && dc / n >= 0.7) return r('date', 0.85, '샘플 값이 날짜 형식');
    }

    // 2) 효율/제거율 열 → 표준 항목 아님
    if (hasEff(h) && /(cod|toc|ss|tn|tp|bod|인|질소|유기)/.test(low)) return r(null, 0, '계산 항목(처리효율)은 자동 계산');

    // 3) 단일 의미 약품·설비
    if (/(고분자|polymer|pam|poly)/.test(h)) return r('polymer', 0.93, '고분자 응집제 키워드');
    if (/(naoh|가성소다|수산화나트륨|알칼리|alkali)/.test(h)) return r('naoh', 0.93, 'NaOH 키워드');
    if (/(pac|폴리염화알루미늄|응집제|alum)/.test(h)) return r('pac', 0.92, 'PAC/응집제 키워드');
    if (/(탈취|deodor)/.test(h)) return r('deodorChem', 0.9, '탈취제 키워드');
    if (/(악취|odor|냄새)/.test(h)) return r('odor', 0.92, '악취 키워드');
    if (/(함수율|moisture)/.test(h)) return r('sludgeMoisture', 0.92, '함수율 키워드');
    if (/(슬러지|sludge|케이크)/.test(h)) return r('sludge', 0.9, '슬러지 키워드');
    if (/(전력|kwh|전기사용|전기량|power)/.test(h)) return r('power', 0.93, '전력 사용량 키워드');
    if (/(mlss|미생물농도)/.test(h)) return r('mlss', 0.93, 'MLSS 키워드');
    if (/(용존산소|dissolvedoxygen|^do([\(\[]|$)|do\(mg)/.test(h) || /^do(mg\/l)?$/.test(name)) return r('do', 0.93, '용존산소(DO) 키워드');
    if (/(수온|온도|temp)/.test(h)) return r('temp', 0.88, '수온/온도 키워드');

    // 4) 유입/방류 쌍 항목
    if (/(^|[^a-z])ph([^a-z]|$)|수소이온|산도/.test(low) || name === 'ph') {
      if (hasIn(h)) return r('phIn', 0.93, 'pH + 유입 구분');
      if (hasOut(h)) return r('phOut', 0.93, 'pH + 방류 구분');
      return r('phOut', 0.5, '방류 pH로 추정 · 확인 권장');
    }
    if (/(^|[^a-z])cod([^a-z]|$)|화학적산소|산소요구량/.test(low)) {
      if (hasIn(h)) return r('codIn', 0.94, 'COD + 유입 구분');
      if (hasOut(h)) return r('codOut', 0.94, 'COD + 방류 구분');
      return r('codOut', 0.5, '방류 COD로 추정 · 확인 권장');
    }
    if (/(^|[^a-z])toc([^a-z]|$)|총유기탄소/.test(low)) {
      if (hasIn(h)) return r('tocIn', 0.94, 'TOC + 유입 구분');
      if (hasOut(h)) return r('tocOut', 0.94, 'TOC + 방류 구분');
      return r('tocOut', 0.5, '방류 TOC로 추정 · 확인 권장');
    }
    if (/(^|[^a-z])t?ss([^a-z]|$)|부유물질|suspendedsolid/.test(low)) {
      if (hasIn(h)) return r('ssIn', 0.93, 'SS + 유입 구분');
      if (hasOut(h)) return r('ssOut', 0.93, 'SS + 방류 구분');
      return r('ssOut', 0.5, '방류 SS로 추정 · 확인 권장');
    }
    if (/(^|[^a-z])t[\s\-]?n([^a-z]|$)|총질소|totalnitrogen/.test(low)) {
      if (hasIn(h)) return r('tnIn', 0.93, 'T-N + 유입 구분');
      if (hasOut(h)) return r('tnOut', 0.93, 'T-N + 방류 구분');
      return r('tnOut', 0.55, '방류 T-N으로 추정 · 확인 권장');
    }
    if (/(^|[^a-z])t[\s\-]?p([^a-z]|$)|총인|totalphosph/.test(low)) {
      if (hasIn(h)) return r('tpIn', 0.93, 'T-P + 유입 구분');
      if (hasOut(h)) return r('tpOut', 0.93, 'T-P + 방류 구분');
      return r('tpOut', 0.55, '방류 T-P로 추정 · 확인 권장');
    }

    // 5) 유량
    if (/(방류유량|유출유량|방류수량|outflow|effluentflow|방류량)/.test(h)) return r('outflow', 0.93, '방류유량 키워드');
    if (/(유입유량|유입수량|유입량|유량|inflow|influentflow|influent|^q$|^q[\(\[]|qin)/.test(h) || name === '유량') return r('inflow', 0.9, '유입유량 키워드');

    // 6) 기타
    if (/(^|[^a-z])bod([^a-z]|$)|생물학적산소/.test(low)) return r(null, 0, '표준 항목 외(BOD) — 필요 시 무시');
    return r(null, 0, '자동 인식 불가 — 수동 선택');
  };

  /* ---------- 전체 자동 매핑 ---------- */
  MP.autoMap = function (headers, dataRows) {
    var used = {};
    var out = [];
    for (var i = 0; i < headers.length; i++) {
      var samples = [];
      if (dataRows) {
        for (var k = 0; k < Math.min(dataRows.length, 8); k++) {
          if (dataRows[k] && dataRows[k][i] !== undefined) samples.push(dataRows[k][i]);
        }
      }
      var d = MP.detectField(headers[i], samples);
      // date는 1개만 허용
      if (d.field === 'date' && used['date']) { d = { field: null, confidence: 0, reason: '날짜 열 중복 — 무시', unit: d.unit, unitNote: '' }; }
      // 동일 항목 중복: 신뢰도가 낮은 쪽 무시 처리
      if (d.field && used[d.field]) {
        var prevIdx = used[d.field];
        if (out[prevIdx].confidence >= d.confidence) {
          d = { field: null, confidence: 0, reason: out[prevIdx].header + ' 열에 이미 매핑됨', unit: d.unit, unitNote: '' };
        } else {
          out[prevIdx].field = null; out[prevIdx].confidence = 0; out[prevIdx].reason = headers[i] + ' 열에 매핑됨(중복)';
          used[d.field] = i;
        }
      }
      if (d.field && !used[d.field]) used[d.field] = i;
      out.push({ header: headers[i], colIndex: i, field: d.field, confidence: d.confidence, reason: d.reason, unit: d.unit, unitNote: d.unitNote, manual: false });
    }
    return out;
  };

  MP.emptyMapping = function (headers) {
    return headers.map(function (h, i) {
      return { header: h, colIndex: i, field: null, confidence: 0, reason: '미매핑', unit: MP.extractUnit(h), unitNote: '', manual: false };
    });
  };

  /* ---------- 매핑 규칙 ---------- */
  MP.signature = function (headers) {
    return headers.map(function (h) { return baseName(h); }).join('|');
  };
  MP.ruleCoverage = function (rule, headers) {
    if (!rule || !rule.headers || !rule.mapping) return 0;
    var ruleSig = {};
    for (var i = 0; i < rule.headers.length; i++) ruleSig[baseName(rule.headers[i])] = rule.mapping[i] || null;
    var hit = 0, total = 0;
    for (var j = 0; j < headers.length; j++) {
      var key = baseName(headers[j]);
      total++;
      if (Object.prototype.hasOwnProperty.call(ruleSig, key)) hit++;
    }
    return total ? hit / total : 0;
  };
  MP.findMatchingRule = function (headers, rules) {
    if (!rules || !rules.length) return null;
    var sig = MP.signature(headers);
    var best = null;
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.signature === sig) return { rule: r, exact: true, similarity: 1 };
      var sim = MP.ruleCoverage(r, headers);
      if (sim >= 0.8 && (!best || sim > best.similarity)) best = { rule: r, exact: false, similarity: sim };
    }
    return best;
  };
  MP.applyRuleToMapping = function (mapping, rule) {
    var map = {};
    for (var i = 0; i < rule.headers.length; i++) map[baseName(rule.headers[i])] = rule.mapping[i] || null;
    var used = {};
    return mapping.map(function (m) {
      var key = baseName(m.header);
      if (Object.prototype.hasOwnProperty.call(map, key)) {
        var f = map[key];
        if (f && !SE.FIELD_MAP[f]) f = null;
        if (f && used[f]) f = null;
        if (f) used[f] = true;
        return Object.assign({}, m, { field: f, confidence: f ? 0.99 : 0, reason: f ? ('저장된 규칙 “' + rule.name + '” 적용') : '규칙: 무시', manual: true });
      }
      return Object.assign({}, m, { manual: true });
    });
  };

  /* ---------- 표준 레코드 생성 ---------- */
  MP.buildRecords = function (headers, dataRows, mapping) {
    var fieldByCol = {};
    var mappedFields = [];
    var dateCol = -1;
    (mapping || []).forEach(function (m, idx) {
      if (!m || !m.field || !SE.FIELD_MAP[m.field]) return;
      var ci = (m.colIndex !== undefined && m.colIndex !== null) ? m.colIndex : idx;
      if (m.field === 'date') { if (dateCol < 0) dateCol = ci; return; }
      if (fieldByCol[ci] === undefined) { fieldByCol[ci] = m.field; mappedFields.push(m.field); }
    });
    var issues = {
      totalRows: dataRows.length, usedRows: 0, skippedRows: 0,
      invalidDateCount: 0, invalidDateSamples: [],
      invalidNumberCount: 0, invalidNumberSamples: [],
      duplicateCount: 0, duplicates: [],
      missingByField: {}, missingCells: 0, emptyRows: 0,
      noDateColumn: dateCol < 0, noNumericColumn: mappedFields.length === 0
    };
    mappedFields.forEach(function (f) { issues.missingByField[f] = 0; });
    if (dateCol < 0) return { records: [], issues: issues, fields: mappedFields };

    var records = [];
    var seen = {};
    for (var r = 0; r < dataRows.length; r++) {
      var row = dataRows[r] || [];
      var rawDate = row[dateCol];
      if (rawDate === null || rawDate === undefined || String(rawDate).trim() === '') {
        if (row.some(function (v) { return v !== null && v !== undefined && String(v).trim() !== ''; })) {
          issues.invalidDateCount++;
          if (issues.invalidDateSamples.length < 5) issues.invalidDateSamples.push({ row: r + 1, value: '(빈값)' });
          issues.skippedRows++;
        }
        continue;
      }
      var dstr = SE.parseDateLoose(rawDate);
      if (!dstr) {
        issues.invalidDateCount++;
        if (issues.invalidDateSamples.length < 5) issues.invalidDateSamples.push({ row: r + 1, value: String(rawDate) });
        issues.skippedRows++;
        continue;
      }
      if (seen[dstr]) {
        issues.duplicateCount++;
        if (issues.duplicates.length < 10) issues.duplicates.push(dstr);
        continue;
      }
      var rec = { date: dstr };
      var hasAny = false;
      for (var ci in fieldByCol) {
        var f = fieldByCol[ci];
        var cidx = Number(ci);
        var cell = row[cidx];
        var p = SE.parseNumberLoose(cell);
        if (p.ok) { rec[f] = p.value; hasAny = true; }
        else if (p.empty) { rec[f] = null; }
        else {
          rec[f] = null;
          issues.invalidNumberCount++;
          if (issues.invalidNumberSamples.length < 8) issues.invalidNumberSamples.push({ row: r + 1, column: headers[cidx], value: String(cell) });
        }
      }
      if (!hasAny) { issues.emptyRows++; issues.skippedRows++; continue; }
      // 결측 집계
      for (var fi = 0; fi < mappedFields.length; fi++) {
        var fld = mappedFields[fi];
        if (rec[fld] === null || rec[fld] === undefined) { issues.missingByField[fld]++; issues.missingCells++; }
      }
      seen[dstr] = true;
      records.push(rec);
      issues.usedRows++;
    }
    records.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { records: records, issues: issues, fields: mappedFields };
  };

})(window);
