/* ============================================================
   SUVIOL E-ENGINE — util.js
   공용 유틸리티 (난수, 날짜, 숫자 포맷, 저장소, IndexedDB, ZIP CRC)
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};

  /* ---------- seeded PRNG (mulberry32) ---------- */
  SE.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // 표준정규 난수 (Box-Muller)
  SE.gauss = function (rnd) {
    var u = 1 - rnd(), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  /* ---------- 숫자 포맷 ---------- */
  SE.fmt = function (v, d) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    d = (d === undefined) ? 1 : d;
    return Number(v).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  SE.fmtInt = function (v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return Math.round(Number(v)).toLocaleString('ko-KR');
  };
  SE.fmtSigned = function (v, d) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    var s = SE.fmt(Math.abs(v), d === undefined ? 1 : d);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  };
  SE.round = function (v, d) {
    if (v === null || v === undefined || isNaN(v)) return null;
    var p = Math.pow(10, d || 0);
    return Math.round(Number(v) * p) / p;
  };
  SE.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  SE.uid = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  };
  SE.esc = function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  SE.escAttr = SE.esc;

  /* ---------- 날짜 ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  SE.pad2 = pad2;
  SE.toDateStr = function (d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  };
  SE.todayStr = function () { return SE.toDateStr(new Date()); };
  SE.nowStr = function () {
    var d = new Date();
    return SE.toDateStr(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  };
  SE.validYMD = function (y, m, d) {
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };
  SE.addDays = function (dateStr, n) {
    var p = dateStr.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  };
  SE.daysBetween = function (a, b) {
    var pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000) + 1;
  };
  SE.monthOf = function (dateStr) { return dateStr.slice(0, 7); };
  SE.prevMonthKey = function (ym) {
    var p = ym.split('-').map(Number); var y = p[0], m = p[1] - 1;
    if (m < 1) { y -= 1; m = 12; }
    return y + '-' + pad2(m);
  };
  SE.yearAgoMonthKey = function (ym) {
    return (Number(ym.slice(0, 4)) - 1) + '-' + ym.slice(5, 7);
  };
  SE.monthLabel = function (ym) {
    return ym.slice(0, 4) + '년 ' + Number(ym.slice(5, 7)) + '월';
  };
  // Excel serial date (1900 체계) → 'YYYY-MM-DD' (시간이 있으면 HH:mm 포함)
  SE.excelSerialToStr = function (v, date1904) {
    if (v === null || v === undefined || isNaN(v)) return null;
    if (v < 0 || v > 2958465) return null;
    var base = date1904 ? 24107 : 25569; // 1970-01-01 기준 일수
    var days = Math.floor(v);
    // 1900 체계의 가상 윤년(1900-02-29) 보정: serial 60 = 1900-02-28(실제) 규칙 유지
    var ms = Math.round((days - base) * 86400000);
    var dt = new Date(ms);
    if (isNaN(dt.getTime())) return null;
    var frac = v - days;
    var s = dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
    if (frac > 1e-6) {
      var mins = Math.round(frac * 1440);
      if (mins > 0 && mins < 1440) s += ' ' + pad2(Math.floor(mins / 60)) + ':' + pad2(mins % 60);
    }
    return s;
  };
  // 느슨한 날짜 파서 → 'YYYY-MM-DD' | null
  SE.parseDateLoose = function (v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) return SE.toDateStr(v);
    if (typeof v === 'number') {
      if (v >= 20000 && v <= 80000) return SE.excelSerialToStr(v, false);
      if (v >= 19000101 && v <= 22001231) {
        var s0 = String(Math.round(v));
        return SE.validYMD(+s0.slice(0, 4), +s0.slice(4, 6), +s0.slice(6, 8)) ? s0.slice(0, 4) + '-' + s0.slice(4, 6) + '-' + s0.slice(6, 8) : null;
      }
      return null;
    }
    var s = String(v).trim();
    if (!s) return null;
    // '2026-07-01 00:00', '2026.7.1', '2026/07/01', '2026년 7월 1일'
    var m = s.match(/^(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})\s*일?(?:[ T].*)?$/);
    if (m) {
      var y = +m[1], mo = +m[2], d = +m[3];
      return SE.validYMD(y, mo, d) ? y + '-' + pad2(mo) + '-' + pad2(d) : null;
    }
    // 'YYYYMMDD'
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) {
      var y2 = +m[1], mo2 = +m[2], d2 = +m[3];
      return SE.validYMD(y2, mo2, d2) ? y2 + '-' + pad2(mo2) + '-' + pad2(d2) : null;
    }
    // 'MM/DD/YYYY' 또는 'DD/MM/YYYY'
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T].*)?$/);
    if (m) {
      var a = +m[1], b = +m[2], y3 = +m[3];
      var mo3, d3;
      if (a > 12 && b <= 12) { d3 = a; mo3 = b; }
      else { mo3 = a; d3 = b; }
      return SE.validYMD(y3, mo3, d3) ? y3 + '-' + pad2(mo3) + '-' + pad2(d3) : null;
    }
    // Excel serial 문자열
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var n = parseFloat(s);
      if (n >= 20000 && n <= 80000) return SE.excelSerialToStr(n, false);
    }
    var dt = new Date(s);
    if (!isNaN(dt.getTime()) && /[a-zA-Z]/.test(s)) return SE.toDateStr(dt);
    return null;
  };
  // 느슨한 숫자 파서 → number | null (실패 시 {invalid:true} 대신 별도 판별)
  SE.parseNumberLoose = function (v) {
    if (v === null || v === undefined) return { ok: false, empty: true, value: null };
    if (typeof v === 'number') {
      if (isNaN(v) || !isFinite(v)) return { ok: false, value: null };
      return { ok: true, value: v };
    }
    var s = String(v).trim();
    if (!s) return { ok: false, empty: true, value: null };
    if (/^(결측|없음|미측정|무|-|—|--|n\/a|na|null|nan)$/i.test(s)) return { ok: false, empty: true, value: null };
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/,/g, '').replace(/\s/g, '').replace(/%$/, '').replace(/[^\d+\-.eE]/g, function (ch) { return ''; });
    // 단위가 붙은 경우: 숫자 부분만 추출 (예: '12.3mg/L')
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) {
      var m = String(v).replace(/,/g, '').match(/[-+]?(\d+\.?\d*|\.\d+)/);
      if (!m) return { ok: false, value: null };
      s = m[0];
    }
    var n = parseFloat(s);
    if (isNaN(n)) return { ok: false, value: null };
    return { ok: true, value: neg ? -n : n };
  };

  /* ---------- 저장소 (localStorage 안전 래퍼) ---------- */
  SE.store = {
    get: function (key, def) {
      try {
        var raw = global.localStorage.getItem(key);
        if (raw === null) return def;
        return JSON.parse(raw);
      } catch (e) { return def; }
    },
    set: function (key, val) {
      try { global.localStorage.setItem(key, JSON.stringify(val)); return true; }
      catch (e) { return false; }
    },
    remove: function (key) { try { global.localStorage.removeItem(key); } catch (e) {} }
  };
  SE.session = {
    get: function (key, def) {
      try { var raw = global.sessionStorage.getItem(key); return raw === null ? def : JSON.parse(raw); }
      catch (e) { return def; }
    },
    set: function (key, val) {
      try { global.sessionStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
    },
    remove: function (key) { try { global.sessionStorage.removeItem(key); } catch (e) {} }
  };

  /* ---------- IndexedDB 래퍼 (실패 시 null) ---------- */
  var _dbPromise = null;
  SE.idb = {
    open: function () {
      if (_dbPromise) return _dbPromise;
      _dbPromise = new Promise(function (resolve) {
        try {
          if (!global.indexedDB) { resolve(null); return; }
          var req = global.indexedDB.open('suviol-e-engine', 1);
          req.onupgradeneeded = function () {
            var db = req.result;
            if (!db.objectStoreNames.contains('datasets')) db.createObjectStore('datasets', { keyPath: 'id' });
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
          req.onblocked = function () { resolve(null); };
          setTimeout(function () { resolve(req.result || null); }, 2500);
        } catch (e) { resolve(null); }
      });
      return _dbPromise;
    },
    put: function (storeName, val) {
      return SE.idb.open().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).put(val);
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
            tx.onabort = function () { resolve(false); };
          } catch (e) { resolve(false); }
        });
      });
    },
    get: function (storeName, key) {
      return SE.idb.open().then(function (db) {
        if (!db) return null;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readonly');
            var req = tx.objectStore(storeName).get(key);
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      });
    },
    getAll: function (storeName) {
      return SE.idb.open().then(function (db) {
        if (!db) return [];
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readonly');
            var req = tx.objectStore(storeName).getAll();
            req.onsuccess = function () { resolve(req.result || []); };
            req.onerror = function () { resolve([]); };
          } catch (e) { resolve([]); }
        });
      });
    },
    del: function (storeName, key) {
      return SE.idb.open().then(function (db) {
        if (!db) return false;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).delete(key);
            tx.oncomplete = function () { resolve(true); };
            tx.onerror = function () { resolve(false); };
          } catch (e) { resolve(false); }
        });
      });
    }
  };

  /* ---------- CRC32 (ZIP 작성용) ---------- */
  var _crcTable = null;
  function crcTable() {
    if (_crcTable) return _crcTable;
    _crcTable = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      _crcTable[n] = c >>> 0;
    }
    return _crcTable;
  }
  SE.crc32 = function (u8) {
    var t = crcTable(), crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) crc = t[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };

  /* ---------- 파일 다운로드 ---------- */
  SE.downloadBlob = function (filename, blob) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) {}
      }, 1500);
      return true;
    } catch (e) { return false; }
  };
  SE.debounce = function (fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };
  SE.escapeCsvCell = function (v) {
    var s = (v === null || v === undefined) ? '' : String(v);
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };

  /* ---------- 상태 색상 ---------- */
  SE.STATUS = {
    normal: { label: '정상', color: '#23C99A', css: 'var(--st-normal)' },
    caution: { label: '주의', color: '#F4B74B', css: 'var(--st-warn)' },
    danger: { label: '위험', color: '#F05260', css: 'var(--st-crit)' }
  };
  SE.hexToInt = function (hex) { return parseInt(String(hex).replace('#', ''), 16); };

})(window);
