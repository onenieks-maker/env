/* ============================================================
   SUVIOL E-ENGINE — charts.js
   가벼운 SVG 차트 (추세선 · 막대 · 게이지) — 대시보드/보고서 공용
   ============================================================ */
(function (global) {
  'use strict';
  var SE = global.SE = global.SE || {};
  var C = SE.Charts = {};

  var THEMES = {
    dark: { text: '#9fb6d4', textDim: '#6f86a6', grid: 'rgba(130,165,210,.14)', axis: 'rgba(140,175,220,.32)', bg: 'transparent', tip: '#e8f1ff' },
    light: { text: '#44546b', textDim: '#6b7a90', grid: '#e2e8f1', axis: '#b8c3d4', bg: 'transparent', tip: '#16233a' }
  };

  function esc(s) { return SE.esc(s); }
  function niceRange(min, max) {
    if (min === max) { if (min === 0) return [0, 1]; min = Math.min(0, min); max = max + Math.abs(max * 0.2 || 1); }
    var span = max - min;
    var pad = span * 0.1;
    var lo = min - pad, hi = max + pad;
    if (min >= 0 && lo < 0) lo = 0;
    return [lo, hi];
  }
  function fmtAxis(v) {
    var a = Math.abs(v);
    if (a >= 1000000) return (v / 1000000).toFixed(1) + 'M';
    if (a >= 10000) return Math.round(v / 1000) + 'k';
    if (a >= 100) return v.toFixed(0);
    if (a >= 10) return v.toFixed(1);
    return v.toFixed(2);
  }

  /* ---------- 선 그래프 ---------- */
  C.line = function (o) {
    var theme = THEMES[o.theme || 'dark'];
    var W = o.width || 720, H = o.height || 240;
    var padL = 46, padR = 14, padT = 16, padB = 30;
    var labels = o.labels || [];
    var series = (o.series || []).filter(function (s) { return s && s.values && s.values.length; });
    var n = labels.length;
    if (!n || !series.length) return '<div class="chart-empty">표시할 데이터가 없습니다.</div>';
    var allVals = [];
    series.forEach(function (s) { s.values.forEach(function (v) { if (v !== null && v !== undefined && isFinite(v)) allVals.push(v); }); });
    if (!allVals.length) return '<div class="chart-empty">표시할 데이터가 없습니다.</div>';
    var dMin = Math.min.apply(null, allVals), dMax = Math.max.apply(null, allVals);
    var dSpan = Math.abs(dMax - dMin) || Math.abs(dMax) || 1;
    var limitVal = (o.limit && o.limit.value !== undefined && o.limit.value !== null) ? o.limit.value : null;
    var includeLimit = limitVal !== null && limitVal >= dMin - dSpan * 0.9 && limitVal <= dMax + dSpan * 0.9;
    var scaleVals = allVals.slice();
    if (includeLimit) scaleVals.push(limitVal);
    var min = Math.min.apply(null, scaleVals), max = Math.max.apply(null, scaleVals);
    var yr = niceRange(min, max);
    if (o.yMin !== undefined) yr[0] = o.yMin;
    if (o.yMax !== undefined) yr[1] = o.yMax;
    var lo = yr[0], hi = yr[1], span = hi - lo || 1;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    function X(i) { return padL + (n === 1 ? plotW / 2 : i * plotW / (n - 1)); }
    function Y(v) { return padT + (1 - (v - lo) / span) * plotH; }
    var out = '<svg class="se-chart se-line" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(o.ariaLabel || '추세 그래프') + '">';
    // 그리드
    var gridN = 4;
    for (var g = 0; g <= gridN; g++) {
      var gv = lo + (hi - lo) * g / gridN;
      var gy = Y(gv);
      out += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="' + theme.grid + '" stroke-width="1"/>';
      out += '<text x="' + (padL - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="' + theme.textDim + '">' + esc(fmtAxis(gv)) + '</text>';
    }
    // x 라벨
    var tickN = Math.min(6, n);
    var lastIdx = -1;
    for (var t = 0; t < tickN; t++) {
      var idx = tickN === 1 ? 0 : Math.round(t * (n - 1) / (tickN - 1));
      if (idx === lastIdx) continue; lastIdx = idx;
      var anchor = idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle';
      out += '<text x="' + X(idx).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '" font-size="10" fill="' + theme.textDim + '">' + esc(labels[idx]) + '</text>';
    }
    // 기준선 (데이터 범위 밖이면 플롯 상/하단에 안내선으로 표시)
    if (limitVal !== null) {
      var limColor = o.limit.color || '#FF304F';
      var limLabel = o.limit.label || ('기준 ' + limitVal);
      if (includeLimit) {
        var ly = Y(limitVal);
        out += '<line x1="' + padL + '" y1="' + ly.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + ly.toFixed(1) + '" stroke="' + limColor + '" stroke-width="1.3" stroke-dasharray="5 4" opacity=".85"/>';
        out += '<text x="' + (W - padR - 2) + '" y="' + (ly - 4).toFixed(1) + '" text-anchor="end" font-size="9.5" fill="' + limColor + '">' + esc(limLabel) + '</text>';
      } else {
        var edgeY = limitVal > hi ? padT + 1 : padT + plotH - 1;
        out += '<line x1="' + padL + '" y1="' + edgeY + '" x2="' + (W - padR) + '" y2="' + edgeY + '" stroke="' + limColor + '" stroke-width="1.2" stroke-dasharray="5 4" opacity=".7"/>';
        out += '<text x="' + (W - padR - 2) + '" y="' + (limitVal > hi ? edgeY + 11 : edgeY - 4) + '" text-anchor="end" font-size="9.5" fill="' + limColor + '">' + esc(limLabel + ' (화면 범위 밖)') + '</text>';
      }
    }
    // 시리즈
    series.forEach(function (s) {
      var seg = [], segs = [];
      for (var i = 0; i < n; i++) {
        var v = s.values[i];
        if (v === null || v === undefined || !isFinite(v)) { if (seg.length) { segs.push(seg); seg = []; } continue; }
        seg.push([X(i), Y(v)]);
      }
      if (seg.length) segs.push(seg);
      segs.forEach(function (sg) {
        if (sg.length === 1) {
          out += '<circle cx="' + sg[0][0].toFixed(1) + '" cy="' + sg[0][1].toFixed(1) + '" r="2.2" fill="' + s.color + '"/>';
          return;
        }
        var d = sg.map(function (p, k) { return (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
        if (s.area && sg.length > 2) {
          var areaD = d + ' L' + sg[sg.length - 1][0].toFixed(1) + ' ' + (padT + plotH) + ' L' + sg[0][0].toFixed(1) + ' ' + (padT + plotH) + ' Z';
          out += '<path d="' + areaD + '" fill="' + s.color + '" opacity=".10"/>';
        }
        out += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.width || 2.1) + '" stroke-linejoin="round" stroke-linecap="round"' + (s.dashed ? ' stroke-dasharray="4 4"' : '') + '/>';
      });
    });
    // 마커(이상일)
    if (o.markers && o.markers.length) {
      var seenIdx = {};
      o.markers.forEach(function (m) {
        var mi = m.index; if (mi < 0 || mi >= n || seenIdx[mi]) return; seenIdx[mi] = true;
        out += '<line x1="' + X(mi).toFixed(1) + '" y1="' + padT + '" x2="' + X(mi).toFixed(1) + '" y2="' + (padT + plotH) + '" stroke="' + (m.color || '#FF304F') + '" stroke-width="1.2" opacity=".55"/>';
        out += '<circle cx="' + X(mi).toFixed(1) + '" cy="' + padT + '" r="2.6" fill="' + (m.color || '#FF304F') + '"/>';
      });
    }
    out += '</svg>';
    // 범례
    if (series.length > 1 || series[0].name) {
      out += '<div class="chart-legend">' + series.map(function (s) {
        return '<span class="lg"><i style="background:' + s.color + '"></i>' + esc(s.name || '') + '</span>';
      }).join('') + '</div>';
    }
    return out;
  };

  /* ---------- 막대 그래프 (2D SVG, 비교용) ---------- */
  C.bars = function (o) {
    var theme = THEMES[o.theme || 'dark'];
    var W = o.width || 720, H = o.height || 240;
    var padL = 46, padR = 14, padT = 18, padB = 34;
    var labels = o.labels || [], series = o.series || [];
    var n = labels.length;
    if (!n || !series.length) return '<div class="chart-empty">표시할 데이터가 없습니다.</div>';
    var allVals = [];
    series.forEach(function (s) { s.values.forEach(function (v) { if (v !== null && v !== undefined && isFinite(v)) allVals.push(v); }); });
    if (!allVals.length) return '<div class="chart-empty">표시할 데이터가 없습니다.</div>';
    var hi = Math.max.apply(null, allVals) * 1.15 || 1;
    if (o.yMax !== undefined) hi = o.yMax;
    var lo = (o.yMin !== undefined) ? o.yMin : 0;
    if (hi <= lo) hi = lo + 1;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var out = '<svg class="se-chart se-bars" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(o.ariaLabel || '막대 그래프') + '">';
    for (var g = 0; g <= 4; g++) {
      var gv = lo + (hi - lo) * g / 4, gy = padT + (1 - g / 4) * plotH;
      out += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="' + theme.grid + '" stroke-width="1"/>';
      out += '<text x="' + (padL - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="' + theme.textDim + '">' + esc(fmtAxis(gv)) + '</text>';
    }
    var groupW = plotW / n;
    var barW = Math.min(26, groupW * 0.72 / series.length);
    for (var i = 0; i < n; i++) {
      var cx = padL + groupW * i + groupW / 2;
      var totalW = barW * series.length + 3 * (series.length - 1);
      series.forEach(function (s, si) {
        var v = s.values[i];
        if (v === null || v === undefined || !isFinite(v)) return;
        var bh = Math.max(1, SE.clamp((v - lo) / (hi - lo), 0, 1) * plotH);
        var bx = cx - totalW / 2 + si * (barW + 3);
        var by = padT + plotH - bh;
        out += '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2.5" fill="' + s.color + '" opacity=".92"/>';
        if (o.showValues) out += '<text x="' + (bx + barW / 2).toFixed(1) + '" y="' + (by - 3).toFixed(1) + '" text-anchor="middle" font-size="9" fill="' + theme.text + '">' + esc(SE.fmt(v, o.valueDec === undefined ? 0 : o.valueDec)) + '</text>';
      });
      out += '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="' + theme.text + '">' + esc(labels[i]) + '</text>';
    }
    out += '</svg>';
    if (series.length > 1 || series[0].name) {
      out += '<div class="chart-legend">' + series.map(function (s) { return '<span class="lg"><i style="background:' + s.color + '"></i>' + esc(s.name || '') + '</span>'; }).join('') + '</div>';
    }
    return out;
  };

  /* ---------- 게이지 ---------- */
  C.gauge = function (o) {
    var size = o.size || 150;
    var val = (o.value === null || o.value === undefined || isNaN(o.value)) ? 0 : o.value;
    var max = o.max || 100, min = o.min || 0;
    var ratio = SE.clamp((val - min) / (max - min), 0, 1);
    var color = o.color || '#19C7D8';
    var cx = size / 2, cy = size / 2, r = size / 2 - 14;
    var start = Math.PI * 0.75, sweep = Math.PI * 1.5;
    function pt(a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
    function arc(a0, a1) {
      var p0 = pt(a0), p1 = pt(a1);
      var large = (a1 - a0) > Math.PI ? 1 : 0;
      return 'M' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2);
    }
    var track = arc(start, start + sweep);
    var valueArc = arc(start, start + sweep * Math.max(0.001, ratio));
    var angle = start + sweep * ratio;
    var knob = pt(angle);
    var textCol = (o.theme === 'light') ? '#16233a' : '#F4F7FB';
    var dimCol = (o.theme === 'light') ? '#6b7a90' : '#8fa6c4';
    return '<svg class="se-chart se-gauge" width="' + size + '" height="' + (size * 0.82) + '" viewBox="0 0 ' + size + ' ' + (size * 0.86) + '" role="img" aria-label="' + esc(o.label || '게이지') + '">' +
      '<path d="' + track + '" fill="none" stroke="rgba(140,175,220,.18)" stroke-width="11" stroke-linecap="round"/>' +
      '<path d="' + valueArc + '" fill="none" stroke="' + color + '" stroke-width="11" stroke-linecap="round"/>' +
      '<circle cx="' + knob[0].toFixed(2) + '" cy="' + knob[1].toFixed(2) + '" r="5.5" fill="' + color + '" stroke="#fff" stroke-width="1.5"/>' +
      '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="' + Math.round(size * 0.19) + '" font-weight="800" fill="' + textCol + '">' + esc(o.display || SE.fmt(val, o.dec === undefined ? 1 : o.dec)) + '</text>' +
      '<text x="' + cx + '" y="' + (cy + Math.round(size * 0.19)) + '" text-anchor="middle" font-size="' + Math.round(size * 0.085) + '" fill="' + dimCol + '">' + esc(o.label || '') + '</text>' +
      '</svg>';
  };

})(window);
