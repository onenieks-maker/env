/* ============================================================
   SUVIOL E-ENGINE — xlsx.js
   브라우저 내장 파서/작성기 (외부 라이브러리 0)
   · .xlsx  : ZIP + DecompressionStream(deflate-raw) + XML
   · .xls   : OLE2 Compound File + BIFF8 (SST/LABELSST/NUMBER/RK/MULRK/FORMULA)
   · .csv   : UTF-8 / EUC-KR 자동 판별, 구분자 자동 감지
   · .xls(HTML 표 형식) 폴백 지원
   · 내보내기: .xlsx(ZIP store + CRC32), .csv(UTF-8 BOM)
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var XLSX = SE.XLSX = {};

  /* ============================================================
     1) 공통 유틸
     ============================================================ */
  function toU8(buf) { return buf instanceof Uint8Array ? buf : new Uint8Array(buf); }
  function utf8Decode(u8) { return new TextDecoder('utf-8').decode(u8); }
  function utf8Encode(str) { return new TextEncoder().encode(str); }

  function decodeTextAuto(u8) {
    // BOM
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(u8.subarray(3));
    }
    if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8.length >= 2 && u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(u8);
    } catch (e) {
      try { return new TextDecoder('euc-kr').decode(u8); }
      catch (e2) { return new TextDecoder('utf-8').decode(u8); }
    }
  }

  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('이 브라우저는 압축 해제(DecompressionStream)를 지원하지 않아 .xlsx 파일을 열 수 없습니다. 최신 브라우저 또는 Pickle 앱 업데이트가 필요합니다.');
    }
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([data]).stream().pipeThrough(ds);
    var ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }

  /* ============================================================
     2) ZIP 읽기 (.xlsx)
     ============================================================ */
  async function unzip(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    // EOCD 찾기
    var eocd = -1;
    var minPos = Math.max(0, u8.length - 65557);
    for (var i = u8.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('ZIP 구조를 찾을 수 없습니다 (.xlsx 손상 가능).');
    var count = dv.getUint16(eocd + 10, true);
    var cdOff = dv.getUint32(eocd + 16, true);
    var entries = {};
    var p = cdOff;
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOff = dv.getUint32(p + 42, true);
      var name = utf8Decode(u8.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      var lNameLen = dv.getUint16(localOff + 26, true);
      var lExtraLen = dv.getUint16(localOff + 28, true);
      var dataStart = localOff + 30 + lNameLen + lExtraLen;
      var raw = u8.subarray(dataStart, dataStart + compSize);
      var data;
      if (method === 0) data = raw;
      else if (method === 8) data = await inflateRaw(raw);
      else continue;
      entries[name.replace(/^\//, '')] = data;
    }
    return entries;
  }

  /* ============================================================
     3) XLSX 파서
     ============================================================ */
  function parseXml(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    return doc;
  }
  function tags(node, name) {
    return node.getElementsByTagName(name);
  }
  function textOf(node) {
    if (!node) return '';
    return node.textContent || '';
  }
  function findEntry(entries, re) {
    for (var k in entries) if (re.test(k)) return k;
    return null;
  }
  function normPath(base, target) {
    if (!target) return null;
    target = target.replace(/\\/g, '/');
    if (target.charAt(0) === '/') return target.slice(1);
    var parts = (base ? base.split('/') : []).concat(target.split('/'));
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] === '..') out.pop();
      else if (parts[i] !== '.' && parts[i] !== '') out.push(parts[i]);
    }
    return out.join('/');
  }

  function isDateFormatCode(code) {
    if (!code) return false;
    var clean = String(code).replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
    if (/^(general|@)$/i.test(clean.trim())) return false;
    if (/[ymd]/i.test(clean)) return true;
    if (/h/i.test(clean) && /:/.test(clean)) return true;
    return false;
  }
  var BUILTIN_DATE_IDS = { 14: 1, 15: 1, 16: 1, 17: 1, 18: 1, 19: 1, 20: 1, 21: 1, 22: 1, 27: 1, 28: 1, 29: 1, 30: 1, 31: 1, 32: 1, 33: 1, 34: 1, 35: 1, 36: 1, 45: 1, 46: 1, 47: 1, 50: 1, 51: 1, 52: 1, 53: 1, 54: 1, 55: 1, 56: 1, 57: 1, 58: 1 };

  function colIndexFromRef(ref) {
    var m = /^([A-Za-z]+)/.exec(ref || '');
    if (!m) return -1;
    var s = m[1].toUpperCase(), n = 0;
    for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
    return n - 1;
  }

  async function parseXlsx(u8) {
    var entries = await unzip(u8);
    var wbKey = findEntry(entries, /(^|\/)workbook\.xml$/i);
    if (!wbKey) throw new Error('xlsx에서 workbook.xml을 찾을 수 없습니다.');
    var wbDir = wbKey.indexOf('/') >= 0 ? wbKey.slice(0, wbKey.lastIndexOf('/')) : '';
    var wbDoc = parseXml(utf8Decode(entries[wbKey]));
    if (!wbDoc) throw new Error('workbook.xml 해석 실패');

    // 1904 날짜 체계 여부
    var date1904 = false;
    var wbPr = tags(wbDoc, 'workbookPr');
    if (wbPr.length && /^(1|true)$/i.test(wbPr[0].getAttribute('date1904') || '')) date1904 = true;

    // rels
    var relsKey = normPath(wbDir, '_rels/' + wbKey.slice(wbKey.lastIndexOf('/') + 1) + '.rels');
    var relMap = {};
    if (entries[relsKey]) {
      var relDoc = parseXml(utf8Decode(entries[relsKey]));
      if (relDoc) {
        var rels = tags(relDoc, 'Relationship');
        for (var i = 0; i < rels.length; i++) {
          var rId = rels[i].getAttribute('Id');
          var tgt = rels[i].getAttribute('Target');
          var typ = rels[i].getAttribute('Type') || '';
          relMap[rId] = { target: normPath(wbDir, tgt), type: typ };
        }
      }
    }

    // sharedStrings
    var sst = [];
    var sstKey = null;
    for (var rid in relMap) if (/sharedStrings$/i.test(relMap[rid].type)) sstKey = relMap[rid].target;
    if (!sstKey) sstKey = findEntry(entries, /(^|\/)sharedStrings\.xml$/i);
    if (sstKey && entries[sstKey]) {
      var sstDoc = parseXml(utf8Decode(entries[sstKey]));
      if (sstDoc) {
        var sis = tags(sstDoc, 'si');
        for (var s = 0; s < sis.length; s++) {
          var ts = tags(sis[s], 't'); var str = '';
          for (var t = 0; t < ts.length; t++) str += textOf(ts[t]);
          sst.push(str);
        }
      }
    }

    // styles → cellXfs date flags
    var xfDate = [];
    var stylesKey = null;
    for (var rid2 in relMap) if (/styles$/i.test(relMap[rid2].type)) stylesKey = relMap[rid2].target;
    if (!stylesKey) stylesKey = findEntry(entries, /(^|\/)styles\.xml$/i);
    if (stylesKey && entries[stylesKey]) {
      var stDoc = parseXml(utf8Decode(entries[stylesKey]));
      if (stDoc) {
        var numFmts = {};
        var nfs = tags(stDoc, 'numFmt');
        for (var nfi = 0; nfi < nfs.length; nfi++) {
          numFmts[nfs[nfi].getAttribute('numFmtId')] = nfs[nfi].getAttribute('formatCode') || '';
        }
        var cellXfsNode = tags(stDoc, 'cellXfs')[0];
        if (cellXfsNode) {
          var xfs = cellXfsNode.getElementsByTagName('xf');
          for (var xi = 0; xi < xfs.length; xi++) {
            var fid = xfs[xi].getAttribute('numFmtId') || '0';
            var isD = !!BUILTIN_DATE_IDS[fid] || isDateFormatCode(numFmts[fid]);
            xfDate.push(isD);
          }
        }
      }
    }

    // sheets 목록
    var sheetNodes = tags(wbDoc, 'sheet');
    var sheets = [];
    for (var sn = 0; sn < sheetNodes.length; sn++) {
      var shEl = sheetNodes[sn];
      var shName = shEl.getAttribute('name') || ('시트' + (sn + 1));
      var relId = shEl.getAttribute('r:id') || shEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      var target = relMap[relId] ? relMap[relId].target : null;
      if (!target) target = wbDir + '/worksheets/sheet' + (sn + 1) + '.xml';
      var shKey = entries[target] ? target : findEntry(entries, new RegExp('worksheets/sheet' + (sn + 1) + '\\.xml$', 'i'));
      if (!shKey || !entries[shKey]) continue;
      var shDoc = parseXml(utf8Decode(entries[shKey]));
      if (!shDoc) continue;
      var rows = [];
      var rowNodes = tags(shDoc, 'row');
      var maxCol = 0;
      for (var rn = 0; rn < rowNodes.length; rn++) {
        var rowEl = rowNodes[rn];
        var rowIdx = parseInt(rowEl.getAttribute('r') || '0', 10);
        if (!rowIdx) rowIdx = rows.length + 1;
        var row = [];
        var cNodes = rowEl.getElementsByTagName('c');
        var autoCol = 0;
        for (var cn = 0; cn < cNodes.length; cn++) {
          var cEl = cNodes[cn];
          var ref = cEl.getAttribute('r');
          var ci = ref ? colIndexFromRef(ref) : autoCol;
          autoCol = ci + 1;
          if (ci < 0) continue;
          var cType = cEl.getAttribute('t') || '';
          var styleIdx = parseInt(cEl.getAttribute('s') || '-1', 10);
          var vNode = cEl.getElementsByTagName('v')[0];
          var rawV = vNode ? textOf(vNode) : null;
          var val = null;
          if (cType === 's') {
            var idx = parseInt(rawV, 10);
            val = (sst[idx] !== undefined) ? sst[idx] : '';
          } else if (cType === 'inlineStr') {
            var isNode = cEl.getElementsByTagName('is')[0];
            if (isNode) {
              var its = isNode.getElementsByTagName('t'); val = '';
              for (var it = 0; it < its.length; it++) val += textOf(its[it]);
            } else val = rawV || '';
          } else if (cType === 'str') {
            val = rawV === null ? '' : rawV;
          } else if (cType === 'b') {
            val = rawV === '1';
          } else if (cType === 'e') {
            val = null;
          } else if (rawV !== null && rawV !== '') {
            var num = Number(rawV);
            if (!isNaN(num)) {
              if (styleIdx >= 0 && xfDate[styleIdx]) val = SE.excelSerialToStr(num, date1904);
              else val = num;
            } else val = rawV;
          }
          if (val !== null && val !== undefined && val !== '') {
            row[ci] = val;
            if (ci + 1 > maxCol) maxCol = ci + 1;
          }
        }
        rows[rowIdx - 1] = row;
      }
      // 희소 배열 정리
      var dense = [];
      for (var rr = 0; rr < rows.length; rr++) {
        var r_ = rows[rr] || [];
        var line = [];
        for (var cc = 0; cc < maxCol; cc++) line.push(r_[cc] !== undefined ? r_[cc] : null);
        dense.push(line);
      }
      sheets.push(buildSheetObj(shName, dense));
    }
    return { kind: 'xlsx', sheets: sheets, warnings: [] };
  }

  /* ============================================================
     4) XLS (BIFF8, OLE2 CFB) 파서
     ============================================================ */
  function parseCFB(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0xE011CFD0) throw new Error('OLE2 헤더가 아닙니다.');
    var sectorSize = 1 << dv.getUint16(30, true);
    var miniSize = 1 << dv.getUint16(32, true);
    var firstDir = dv.getUint32(48, true);
    var miniCutoff = dv.getUint32(56, true);
    var firstMiniFat = dv.getUint32(60, true);
    var firstDifat = dv.getUint32(68, true);
    var numDifat = dv.getUint32(72, true);

    var fatSectors = [];
    for (var i = 0; i < 109; i++) {
      var fs = dv.getUint32(76 + i * 4, true);
      if (fs < 0xFFFFFFF0) fatSectors.push(fs);
    }
    var difat = firstDifat, guard = 0;
    while (difat < 0xFFFFFFF0 && guard++ < 1024) {
      var off = 512 + difat * sectorSize;
      var per = sectorSize / 4 - 1;
      for (var j = 0; j < per; j++) {
        var fs2 = dv.getUint32(off + j * 4, true);
        if (fs2 < 0xFFFFFFF0) fatSectors.push(fs2);
      }
      difat = dv.getUint32(off + sectorSize - 4, true);
    }
    var fat = [];
    for (var k = 0; k < fatSectors.length; k++) {
      var o = 512 + fatSectors[k] * sectorSize;
      for (var m = 0; m < sectorSize / 4; m++) fat.push(dv.getUint32(o + m * 4, true));
    }
    function chain(start, table) {
      var out = [], s = start, g = 0;
      while (s < 0xFFFFFFF0 && s < table.length && g++ < 200000) {
        out.push(s);
        var nx = table[s];
        if (nx === s) break;
        s = nx;
      }
      return out;
    }
    function readSectors(start, maxBytes, table) {
      table = table || fat;
      var secs = chain(start, table);
      var total = secs.length * sectorSize;
      var out = new Uint8Array(total);
      for (var q = 0; q < secs.length; q++) {
        var so = 512 + secs[q] * sectorSize;
        var chunk = u8.subarray(so, Math.min(u8.length, so + sectorSize));
        out.set(chunk, q * sectorSize);
      }
      return maxBytes ? out.subarray(0, Math.min(maxBytes, out.length)) : out;
    }

    // 디렉터리
    var dirBytes = readSectors(firstDir);
    var entries = [];
    for (var d = 0; d + 128 <= dirBytes.length; d += 128) {
      var nameLen = dirBytes[d + 64] | (dirBytes[d + 65] << 8);
      if (nameLen < 2 || nameLen > 64) nameLen = 0;
      var name = '';
      for (var c = 0; c < nameLen - 2; c += 2) name += String.fromCharCode(dirBytes[d + c] | (dirBytes[d + c + 1] << 8));
      var type = dirBytes[d + 66];
      var start = dirBytes[d + 116] | (dirBytes[d + 117] << 8) | (dirBytes[d + 118] << 16) | (dirBytes[d + 119] << 24);
      var size = (dirBytes[d + 120] | (dirBytes[d + 121] << 8) | (dirBytes[d + 122] << 16) | (dirBytes[d + 123] << 24)) >>> 0;
      if (type !== 0) entries.push({ name: name, type: type, start: start >>> 0, size: size });
    }
    var root = null, wbEntry = null;
    for (var e = 0; e < entries.length; e++) {
      var en = entries[e];
      if (en.type === 5) root = en;
      if (en.type === 2 && /^(workbook|book)$/i.test(en.name)) wbEntry = en;
    }
    if (!wbEntry) throw new Error('Workbook 스트림을 찾을 수 없습니다.');

    var miniStream = null, miniFat = [];
    if (wbEntry.size < miniCutoff && root) {
      miniStream = readSectors(root.start, root.size);
      var mfBytes = readSectors(firstMiniFat);
      for (var mi = 0; mi + 4 <= mfBytes.length; mi += 4) {
        miniFat.push(mfBytes[mi] | (mfBytes[mi + 1] << 8) | (mfBytes[mi + 2] << 16) | (mfBytes[mi + 3] << 24));
      }
    }
    var wb;
    if (miniStream) {
      var msecs = [], ms = wbEntry.start, mg = 0;
      while (ms < 0xFFFFFFF0 && ms < miniFat.length && mg++ < 200000) {
        msecs.push(ms);
        var mn = miniFat[ms]; if (mn === ms) break; ms = mn;
      }
      var mout = new Uint8Array(msecs.length * miniSize);
      for (var q2 = 0; q2 < msecs.length; q2++) {
        var mo = msecs[q2] * miniSize;
        mout.set(miniStream.subarray(mo, Math.min(miniStream.length, mo + miniSize)), q2 * miniSize);
      }
      wb = mout.subarray(0, Math.min(wbEntry.size, mout.length));
    } else {
      wb = readSectors(wbEntry.start, wbEntry.size);
    }
    return wb;
  }

  function biffUnicodeString(dv, data, off) {
    if (off + 3 > data.length) return '';
    var cch = dv.getUint16(off, true); var flags = data[off + 2]; off += 3;
    var high = flags & 1; var s = '';
    for (var i = 0; i < cch; i++) {
      if (off + (high ? 2 : 1) > data.length) break;
      if (high) { s += String.fromCharCode(dv.getUint16(off, true)); off += 2; }
      else { s += String.fromCharCode(data[off]); off += 1; }
    }
    return s;
  }

  function decodeRK(rk) {
    var isInt = rk & 2, div100 = rk & 1;
    var val;
    if (isInt) { val = (rk >> 2); }
    else {
      var buf = new ArrayBuffer(8); var dv = new DataView(buf);
      dv.setUint32(4, (rk & 0xFFFFFFFC) >>> 0, true);
      dv.setUint32(0, 0, true);
      val = dv.getFloat64(0, true);
    }
    if (div100) val = val / 100;
    return val;
  }

  function parseSSTChunks(chunks) {
    if (!chunks.length) return [];
    var first = chunks[0];
    var dv0 = new DataView(first.buffer, first.byteOffset, first.byteLength);
    if (first.length < 8) return [];
    var unique = dv0.getUint32(4, true);
    var ci = 0, pos = 8;
    function ensure() { while (ci < chunks.length && pos >= chunks[ci].length) { ci++; pos = 0; } }
    function readU8() { ensure(); if (ci >= chunks.length) return 0; return chunks[ci][pos++]; }
    function readU16() { var a = readU8(); var b = readU8(); return (a | (b << 8)) >>> 0; }
    function readU32() { var a = readU16(); var b = readU16(); return (a + b * 65536) >>> 0; }
    function skipBytes(n) {
      while (n > 0) {
        ensure(); if (ci >= chunks.length) return;
        var avail = chunks[ci].length - pos;
        var take = Math.min(n, avail);
        pos += take; n -= take;
      }
    }
    function readChars(cch, high) {
      var out = '', need = cch;
      while (need > 0) {
        if (pos >= chunks[ci].length) {
          ci++; pos = 0;
          if (ci >= chunks.length) break;
          var fl = chunks[ci][pos++];
          high = fl & 1;
        }
        var chunk = chunks[ci];
        var avail = chunk.length - pos;
        if (high) {
          var cnt = Math.min(need, Math.floor(avail / 2));
          for (var i = 0; i < cnt; i++) { out += String.fromCharCode(chunk[pos] | (chunk[pos + 1] << 8)); pos += 2; }
          need -= cnt;
          if (cnt === 0) { pos = chunk.length; }
        } else {
          var cnt2 = Math.min(need, avail);
          for (var j = 0; j < cnt2; j++) out += String.fromCharCode(chunk[pos++]);
          need -= cnt2;
        }
      }
      return out;
    }
    var strings = [];
    for (var n = 0; n < unique; n++) {
      ensure(); if (ci >= chunks.length) break;
      var cch = readU16(); var flags = readU8();
      var high = flags & 1, ext = (flags & 4) !== 0, rich = (flags & 8) !== 0;
      var cRun = rich ? readU16() : 0;
      var cbExt = ext ? readU32() : 0;
      var s = readChars(cch, high);
      if (cRun) skipBytes(cRun * 4);
      if (cbExt) skipBytes(cbExt);
      strings.push(s);
    }
    return strings;
  }

  function parseXls(u8) {
    var wb = parseCFB(u8);
    var dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
    var sst = [], xfs = [], formats = [], boundsheets = [], date1904 = false;
    var pos = 0;
    var sstChunks = [], inSst = false;

    // ---- 전역 영역 ----
    while (pos + 4 <= wb.length) {
      var type = dv.getUint16(pos, true), len = dv.getUint16(pos + 2, true);
      if (pos + 4 + len > wb.length) break;
      var data = wb.subarray(pos + 4, pos + 4 + len);
      var dvv = new DataView(wb.buffer, wb.byteOffset + pos + 4, len);
      // 워크시트 BOF를 만나면 전역 종료
      if (type === 0x0809 && len >= 4) {
        var dt = dvv.getUint16(2, true);
        if (dt === 0x0010) break;
      }
      if (type === 0x00FC) { inSst = true; sstChunks = [data]; }
      else if (type === 0x003C && inSst) { sstChunks.push(data); }
      else if (inSst && type !== 0x003C) { inSst = false; }
      if (type === 0x0085 && len >= 8) {
        var bofPos = dvv.getUint32(0, true);
        var cch = data[6], flags = data[7];
        var nm = '';
        if (flags & 1) { for (var i = 0; i < cch; i++) nm += String.fromCharCode(dvv.getUint16(8 + i * 2, true)); }
        else { for (var j = 0; j < cch; j++) nm += String.fromCharCode(data[8 + j]); }
        boundsheets.push({ name: nm || ('시트' + (boundsheets.length + 1)), offset: bofPos });
      }
      if (type === 0x00E0 && len >= 4) { xfs.push(dvv.getUint16(2, true)); }
      if (type === 0x041E && len >= 4) {
        var ifmt = dvv.getUint16(0, true);
        formats[ifmt] = biffUnicodeString(dvv, data, 2);
      }
      if (type === 0x0022 && len >= 2) date1904 = dvv.getUint16(0, true) === 1;
      pos += 4 + len;
    }
    if (sstChunks.length) {
      try { sst = parseSSTChunks(sstChunks); } catch (e) { sst = []; }
    }
    var xfDate = xfs.map(function (fmtId) {
      return !!BUILTIN_DATE_IDS[fmtId] || isDateFormatCode(formats[fmtId]);
    });
    function numVal(raw, xfIdx) {
      if (xfIdx >= 0 && xfDate[xfIdx]) {
        var ds = SE.excelSerialToStr(raw, date1904);
        return ds !== null ? ds : raw;
      }
      return raw;
    }

    var sheets = [];
    for (var bi = 0; bi < boundsheets.length; bi++) {
      var bs = boundsheets[bi];
      var cells = {}, maxRow = -1, maxCol = -1;
      var p = bs.offset;
      var guard = 0;
      while (p + 4 <= wb.length && guard++ < 2000000) {
        var t2 = dv.getUint16(p, true), l2 = dv.getUint16(p + 2, true);
        if (p + 4 + l2 > wb.length) break;
        var d = wb.subarray(p + 4, p + 4 + l2);
        var dv2 = new DataView(wb.buffer, wb.byteOffset + p + 4, l2);
        p += 4 + l2;
        if (t2 === 0x000A) break; // EOF
        var r, c, xf, v;
        if (t2 === 0x00FD && l2 >= 10) { // LABELSST
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true); var isst = dv2.getUint32(6, true);
          v = sst[isst] !== undefined ? sst[isst] : '';
        } else if (t2 === 0x0204 && l2 >= 8) { // LABEL
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true);
          v = biffUnicodeString(dv2, d, 6);
        } else if (t2 === 0x0203 && l2 >= 14) { // NUMBER
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true); xf = dv2.getUint16(4, true);
          v = numVal(dv2.getFloat64(6, true), xf);
        } else if (t2 === 0x027E && l2 >= 10) { // RK
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true); xf = dv2.getUint16(4, true);
          v = numVal(decodeRK(dv2.getUint32(6, true)), xf);
        } else if (t2 === 0x00BD && l2 >= 6) { // MULRK
          r = dv2.getUint16(0, true); var firstCol = dv2.getUint16(2, true);
          var nCells = (l2 - 6) / 6;
          for (var k = 0; k < nCells; k++) {
            var xfk = dv2.getUint16(4 + k * 6, true);
            var rk = dv2.getUint32(6 + k * 6, true);
            var val = numVal(decodeRK(rk), xfk);
            var col = firstCol + k;
            if (!cells[r]) cells[r] = {};
            cells[r][col] = val;
            if (r > maxRow) maxRow = r;
            if (col > maxCol) maxCol = col;
          }
          continue;
        } else if (t2 === 0x0006 && l2 >= 14) { // FORMULA (cached value)
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true); xf = dv2.getUint16(4, true);
          if (d[6] === 0xFF && d[7] === 0xFF) { continue; } // 문자열/불리언/오류 → 생략
          v = numVal(dv2.getFloat64(6, true), xf);
        } else if (t2 === 0x0205 && l2 >= 8) { // BOOLERR
          r = dv2.getUint16(0, true); c = dv2.getUint16(2, true);
          v = d[7] ? null : (d[6] !== 0);
          if (v === null) continue;
        } else { continue; }
        if (v === null || v === undefined || v === '') continue;
        if (!cells[r]) cells[r] = {};
        cells[r][c] = v;
        if (r > maxRow) maxRow = r;
        if (c > maxCol) maxCol = c;
      }
      var dense = [];
      for (var rr = 0; rr <= maxRow; rr++) {
        var line = [];
        for (var cc = 0; cc <= maxCol; cc++) {
          line.push(cells[rr] && cells[rr][cc] !== undefined ? cells[rr][cc] : null);
        }
        dense.push(line);
      }
      sheets.push(buildSheetObj(bs.name, dense));
    }
    return { kind: 'xls', sheets: sheets, warnings: [] };
  }

  /* ============================================================
     5) CSV 파서 + HTML 표 폴백
     ============================================================ */
  function detectDelimiter(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 8);
    var cands = [',', '\t', ';', '|'];
    var best = ',', bestScore = -1;
    for (var i = 0; i < cands.length; i++) {
      var d = cands[i], score = 0;
      for (var j = 0; j < lines.length; j++) {
        var inQ = false, cnt = 0;
        for (var k = 0; k < lines[j].length; k++) {
          var ch = lines[j][k];
          if (ch === '"') inQ = !inQ;
          else if (ch === d && !inQ) cnt++;
        }
        if (j === 0) score += cnt * 3; else score += Math.min(cnt, 12);
      }
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }
  function parseCsvText(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var delim = detectDelimiter(text);
    var rows = [], row = [], cell = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else inQ = false;
        } else cell += ch;
      } else {
        if (ch === '"') { inQ = true; }
        else if (ch === delim) { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (ch === '\r') { /* skip */ }
        else cell += ch;
      }
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    // 빈 행 제거
    var dense = [];
    for (var r = 0; r < rows.length; r++) {
      var any = false;
      var line = rows[r].map(function (v) {
        var s = (v === null || v === undefined) ? '' : String(v).trim();
        if (s !== '') any = true;
        return s === '' ? null : s;
      });
      if (any) dense.push(line);
    }
    // 자동 숫자 변환
    for (var rr = 0; rr < dense.length; rr++) {
      for (var cc = 0; cc < dense[rr].length; cc++) {
        var v = dense[rr][cc];
        if (typeof v === 'string' && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(v.replace(/,/g, '')) && !/^0\d/.test(v)) {
          var n = Number(v.replace(/,/g, ''));
          if (!isNaN(n) && isFinite(n)) dense[rr][cc] = n;
        }
      }
    }
    return dense;
  }

  function parseHtmlTables(text) {
    var doc = new DOMParser().parseFromString(text, 'text/html');
    var tables = doc.getElementsByTagName('table');
    var sheets = [];
    for (var t = 0; t < tables.length; t++) {
      var trs = tables[t].getElementsByTagName('tr');
      var rows = [];
      for (var i = 0; i < trs.length; i++) {
        var tds = trs[i].children;
        var line = [];
        for (var c = 0; c < tds.length; c++) {
          var txt = (tds[c].textContent || '').trim();
          var hdr = (tds[c].tagName || '').toLowerCase() === 'th';
          if (hdr) { line.push(txt || null); continue; }
          if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(txt.replace(/,/g, ''))) {
            var n = Number(txt.replace(/,/g, ''));
            line.push(isNaN(n) ? (txt || null) : n);
          } else line.push(txt === '' ? null : txt);
        }
        if (line.some(function (x) { return x !== null; })) rows.push(line);
      }
      if (rows.length) sheets.push(buildSheetObj('표' + (t + 1), rows));
    }
    return sheets;
  }

  /* ============================================================
     6) 시트 객체 구성 (헤더 자동 감지)
     ============================================================ */
  function cellEmpty(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }
  function isNumericCell(v) { return typeof v === 'number' && isFinite(v); }

  function buildSheetObj(name, rows) {
    // 트레일링 빈 행/열 제거
    var lastRow = -1, maxCol = 0;
    for (var r = 0; r < rows.length; r++) {
      var line = rows[r] || [];
      var has = false;
      for (var c = 0; c < line.length; c++) if (!cellEmpty(line[c])) { has = true; if (c + 1 > maxCol) maxCol = c + 1; }
      if (has) lastRow = r;
    }
    var trimmed = [];
    for (var rr = 0; rr <= lastRow; rr++) {
      var src = rows[rr] || [];
      var ln = [];
      for (var cc = 0; cc < maxCol; cc++) ln.push(src[cc] !== undefined ? src[cc] : null);
      trimmed.push(ln);
    }
    // 헤더 행 감지: 최초 10행 중 비어있지 않은 셀 2개 이상 + 문자열 포함
    var headerRow = -1;
    for (var i = 0; i < Math.min(10, trimmed.length); i++) {
      var ln2 = trimmed[i];
      var nonEmpty = 0, strCount = 0;
      for (var j = 0; j < ln2.length; j++) {
        if (!cellEmpty(ln2[j])) { nonEmpty++; if (typeof ln2[j] === 'string' && !isNumericCell(ln2[j])) strCount++; }
      }
      if (nonEmpty >= 2 && strCount >= 1) { headerRow = i; break; }
    }
    var headers = [], dataRows = [];
    if (headerRow >= 0) {
      var hraw = trimmed[headerRow];
      var used = {};
      for (var h = 0; h < maxCol; h++) {
        var htxt = cellEmpty(hraw[h]) ? '' : String(hraw[h]).trim();
        if (!htxt) htxt = '열 ' + (h + 1);
        var base = htxt, k = 2;
        while (used[htxt]) { htxt = base + ' (' + k + ')'; k++; }
        used[htxt] = true;
        headers.push(htxt);
      }
      for (var d = headerRow + 1; d < trimmed.length; d++) {
        if (trimmed[d].some(function (v) { return !cellEmpty(v); })) dataRows.push(trimmed[d]);
      }
    } else if (trimmed.length) {
      for (var h2 = 0; h2 < maxCol; h2++) headers.push('열 ' + (h2 + 1));
      dataRows = trimmed.slice();
    }
    return {
      name: name,
      headers: headers,
      dataRows: dataRows,
      rowCount: dataRows.length,
      colCount: headers.length,
      headerRowIndex: headerRow,
      empty: dataRows.length === 0,
      parsedAt: SE.nowStr()
    };
  }

  /* ============================================================
     7) 공개 파서 API
     ============================================================ */
  XLSX.parseBuffer = async function (buffer, fileName) {
    var u8 = toU8(buffer);
    var name = fileName || '파일';
    var baseName = name.replace(/\.[^.]+$/, '');
    var warnings = [];
    if (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4B && (u8[2] === 0x03 || u8[2] === 0x05 || u8[2] === 0x07)) {
      var res = await parseXlsx(u8);
      res.fileName = name;
      return res;
    }
    if (u8.length >= 8 && u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) {
      var res2 = parseXls(u8);
      res2.fileName = name;
      return res2;
    }
    // 텍스트 (CSV / HTML 표 형식 xls)
    var text = decodeTextAuto(u8);
    if (/<table[\s>]/i.test(text.slice(0, 4000)) || /^<html/i.test(text.trim().slice(0, 200))) {
      var sh = parseHtmlTables(text);
      if (sh.length) {
        warnings.push('HTML 표 형식의 파일을 표로 인식했습니다.');
        return { kind: 'html', fileName: name, sheets: sh, warnings: warnings };
      }
    }
    var rows = parseCsvText(text);
    var sheet = buildSheetObj(baseName, rows);
    return { kind: 'csv', fileName: name, sheets: [sheet], warnings: warnings };
  };

  XLSX.parseFile = function (file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        XLSX.parseBuffer(reader.result, file.name).then(resolve).catch(reject);
      };
      reader.onerror = function () { reject(new Error('파일을 읽을 수 없습니다: ' + file.name)); };
      reader.readAsArrayBuffer(file);
    });
  };

  /* ============================================================
     8) XLSX 작성기 (ZIP store + CRC32)
     ============================================================ */
  function xmlEsc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  }
  function colName(n) {
    var s = '';
    n = n + 1;
    while (n > 0) {
      var m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function dosDateTime(d) {
    d = d || new Date();
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
    var date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time & 0xFFFF, date: date & 0xFFFF };
  }
  function zipStore(files) {
    var chunks = [], central = [], offset = 0;
    var dt = dosDateTime(new Date());
    for (var i = 0; i < files.length; i++) {
      var nameBytes = utf8Encode(files[i].name);
      var data = files[i].data instanceof Uint8Array ? files[i].data : utf8Encode(files[i].data);
      var crc = SE.crc32(data);
      // local header
      var lh = new Uint8Array(30 + nameBytes.length);
      var ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(8, 0, true);
      ldv.setUint16(10, dt.time, true);
      ldv.setUint16(12, dt.date, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, data.length, true);
      ldv.setUint32(22, data.length, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      chunks.push(lh, data);
      // central
      var ch = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dt.time, true);
      cdv.setUint16(14, dt.date, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      central.push(ch);
      offset += lh.length + data.length;
    }
    var cdSize = 0;
    for (var c = 0; c < central.length; c++) cdSize += central[c].length;
    var eocd = new Uint8Array(22);
    var edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);
    var all = chunks.concat(central, [eocd]);
    var total = 0;
    for (var a = 0; a < all.length; a++) total += all[a].length;
    var out = new Uint8Array(total), p = 0;
    for (var b = 0; b < all.length; b++) { out.set(all[b], p); p += all[b].length; }
    return out;
  }

  function sheetXml(rows) {
    // 열 너비 계산
    var widths = [];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || [];
      for (var c = 0; c < row.length; c++) {
        var s = row[c] === null || row[c] === undefined ? '' : String(row[c]);
        var w = 0;
        for (var k = 0; k < s.length; k++) w += s.charCodeAt(k) > 255 ? 2 : 1;
        if (!widths[c] || w > widths[c]) widths[c] = w;
      }
    }
    var cols = '';
    if (widths.length) {
      cols = '<cols>';
      for (var ci = 0; ci < widths.length; ci++) {
        var width = Math.max(8, Math.min(44, (widths[ci] || 8) + 2));
        cols += '<col min="' + (ci + 1) + '" max="' + (ci + 1) + '" width="' + width + '" customWidth="1"/>';
      }
      cols += '</cols>';
    }
    var maxLen = 0;
    for (var ml = 0; ml < rows.length; ml++) { var rw = rows[ml] || []; if (rw.length > maxLen) maxLen = rw.length; }
    var dim = 'A1:' + colName(Math.max(0, maxLen - 1)) + Math.max(1, rows.length);
    var out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="' + dim + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      cols + '<sheetData>';
    for (var r2 = 0; r2 < rows.length; r2++) {
      var row2 = rows[r2] || [];
      out += '<row r="' + (r2 + 1) + '">';
      for (var c2 = 0; c2 < row2.length; c2++) {
        var v = row2[c2];
        if (v === null || v === undefined || v === '') continue;
        var ref = colName(c2) + (r2 + 1);
        if (typeof v === 'number' && isFinite(v)) {
          out += '<c r="' + ref + '" s="1"><v>' + v + '</v></c>';
        } else {
          var str = String(v);
          if (r2 === 0) out += '<c r="' + ref + '" s="2" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(str) + '</t></is></c>';
          else out += '<c r="' + ref + '" s="1" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(str) + '</t></is></c>';
        }
      }
      out += '</row>';
    }
    out += '</sheetData></worksheet>';
    return out;
  }

  XLSX.buildXlsx = function (sheets) {
    var used = {};
    var clean = sheets.map(function (sh, idx) {
      var nm = String(sh.name || ('Sheet' + (idx + 1))).replace(/[\[\]\*\?\/\\:]/g, ' ').slice(0, 31) || ('Sheet' + (idx + 1));
      var base = nm, n = 2;
      while (used[nm]) { nm = base.slice(0, 28) + '_' + n; n++; }
      used[nm] = true;
      return { name: nm, rows: sh.rows || [] };
    });
    var files = [];
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
    clean.forEach(function (_, i) {
      ct += '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    });
    ct += '</Types>';
    files.push({ name: '[Content_Types].xml', data: ct });
    files.push({
      name: '_rels/.rels',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
    });
    var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
    var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
    clean.forEach(function (sh, i) {
      wb += '<sheet name="' + xmlEsc(sh.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      wbRels += '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
    });
    wb += '</sheets></workbook>';
    wbRels += '<Relationship Id="rId' + (clean.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    files.push({ name: 'xl/workbook.xml', data: wb });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: wbRels });
    files.push({
      name: 'xl/styles.xml',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="10.5"/><name val="맑은 고딕"/></font><font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF0B1930"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFB8C4D6"/></left><right style="thin"><color rgb="FFB8C4D6"/></right><top style="thin"><color rgb="FFB8C4D6"/></top><bottom style="thin"><color rgb="FFB8C4D6"/></bottom><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="3">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
        '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    });
    clean.forEach(function (sh, i) {
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(sh.rows) });
    });
    return zipStore(files);
  };

  XLSX.buildCsv = function (rows) {
    var lines = rows.map(function (r) {
      return (r || []).map(function (v) { return SE.escapeCsvCell(v); }).join(',');
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  };

})(window);
